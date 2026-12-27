// Bedesten ortak yardımcıları testleri: `src/kaynak/bedesten-ortak.ts`.
// Python karşılığı: `adapters-tr/hukuk_tr/adaptorler/_bedesten_ortak.py` (ayrı test dosyası yoktur; davranışı `test_bedesten.py` ve `test_bedesten_mevzuat.py` adaptör
// testleri dolaylı sınar). Aşağıdaki vakalar o testlerin YARDIMCI düzeyine denk gelen bölümlerinin (zarf denetimi, belge çözme, kimlik/tür denetimi, 404+`cm-service`) aynı
// adlarla ve aynı beklentilerle taşınmasıdır; adaptör düzeyindekiler (istek gövdesi kurma, künye, sayfalama ...) Task 6/7'de taşınır.
//
// Fixture'lar `adapters-tr/tests/fixtures/bedesten/` altından doğrudan okunur. Canlı kaynağa HİÇ istek atılmaz (`fetch` sahtedir).
//
// Python'dan taşınmayan: `pdf_donusturulemedi` `ayrinti`'sinin Python'daki istisna sınıf adı (`PdfStreamError`...): Task 3 bunu sabit `"bozuk"` yapmıştır (`pdf.ts` başlığı);
// burada yalnız `sebep` sınanır.

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { KAYNAK_ARIZASI } from "../../src/kaynak/sabitler";
import {
  BELGE_KIMLIGI_KALIBI,
  BELGE_SERVISI_ISARETLERI,
  FMTY_BASARI,
  KAYNAK,
  UYGULAMA_ADI,
  b64KatiCoz,
  belgeCoz,
  belgeIstegi,
  kimlikDenetle,
  turleriDenetle,
  veriyiAyikla,
} from "../../src/kaynak/bedesten-ortak";
import { HAM_B64_AZAMI_BAYT } from "../../src/tipler";
import { govdesiResimPdf } from "./pdf-kur";
import { BEDESTEN_BELGE, DEPO_KOKU, fixtureYolu, html, istemciYap, jsonYanit } from "./yardimci";

const SENTETIK_AD = "SENTETIK KISI ADI";
const enc = new TextEncoder();
const b64 = (b: Uint8Array | string): string => Buffer.from(typeof b === "string" ? enc.encode(b) : b).toString("base64");

function fixture(ad: string): { data: Record<string, any>; metadata: Record<string, any> } {
  return JSON.parse(readFileSync(fixtureYolu("bedesten", ad), "utf-8"));
}

async function hataAl(soz: Promise<unknown> | (() => unknown)): Promise<AdaptorHatasi> {
  try {
    await (typeof soz === "function" ? soz() : soz);
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi bekleniyordu");
}

async function sebepAyrinti(soz: Promise<unknown> | (() => unknown)): Promise<[string, string | null]> {
  const e = await hataAl(soz);
  return [e.sebep, e.ayrinti];
}

// --- sabitler ---------------------------------------------------------------------------------------------------------

test("sabitler: kaynak kimliği, uygulama adı, başarı değeri, belge servisi işareti", () => {
  expect(KAYNAK).toBe("bedesten");
  expect(UYGULAMA_ADI).toBe("UyapMevzuat");
  expect(FMTY_BASARI).toBe("SUCCESS");
  expect(BELGE_SERVISI_ISARETLERI).toEqual({ 404: { "cm-service": "belge_servisi" } });
});

test("BELGE_KIMLIGI_KALIBI işçi şemasındaki pattern ile aynıdır (^<kalıp>$)", () => {
  const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8"));
  const desenler = new Set<string>();
  const gez = (d: unknown): void => {
    if (Array.isArray(d)) d.forEach(gez);
    else if (d !== null && typeof d === "object") {
      for (const [k, v] of Object.entries(d)) {
        if (k === "pattern" && typeof v === "string" && v.includes("A-Za-z0-9_-")) desenler.add(v);
        else gez(v);
      }
    }
  };
  gez(sema);
  expect([...desenler]).toEqual([`^${BELGE_KIMLIGI_KALIBI.source}$`]);
});

// --- kimlik ve tür denetimi -----------------------------------------------------------------------------------------

describe("kimlikDenetle (Bedesten kalıbı)", () => {
  test.each(["a", "A-b_9", "104383", "sentetik-madde-1", "1".repeat(64), "sentetik-yargitay-1"])("geçerli kimlikler kabul edilir: %j", (k) => {
    expect(kimlikDenetle(k)).toBe(k);
  });

  test.each(["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "x".repeat(65), "ğ", "1;2", null, undefined, 123, 4.5, true, ["a"], new Uint8Array([97, 98, 99])])(
    "test_gecersiz_document_id_istek_atmadan_reddedilir %j",
    async (k) => {
      expect(await sebepAyrinti(() => kimlikDenetle(k))).toEqual(["ayristirma", "gecersiz_kimlik"]);
    },
  );
});

describe("turleriDenetle", () => {
  test("geçerli liste kopya olarak döner", () => {
    const girdi = ["YARGITAYKARARI", "KYB"];
    const sonuc = turleriDenetle(girdi);
    expect(sonuc).toEqual(girdi);
    expect(sonuc).not.toBe(girdi);
  });

  test.each([[[]], [["YARGITAYKARARI", ""]], [["KYB", "  "]], ["YARGITAYKARARI"], [null], [[1]], [["KANUN", null]], [{}], [5]])("gecersiz_tur: %j", async (t) => {
    expect(await sebepAyrinti(() => turleriDenetle(t))).toEqual(["ayristirma", "gecersiz_tur"]);
  });
});

// --- yanıt zarfı ----------------------------------------------------------------------------------------------------

describe("veriyiAyikla", () => {
  const veri = { total: 2, items: [1, 2] };

  test("test_fmty_basari_ve_fmte_bos: veri nesnesi döner", () => {
    expect(veriyiAyikla({ data: veri, metadata: { FMTY: "SUCCESS", FMTE: "" } })).toBe(veri);
  });

  // ÖLÇÜLDÜ (Task 6): canlı başarılı mevzuat yanıtları FMTE'de başarı iletisini taşır.
  test("fmte_basari_iletisi: FMTY=SUCCESS ile gelen ölçülen başarı iletisi hata sayılmaz", () => {
    const olculen = { FMTY: "SUCCESS", FMC: "ADALET_SUCCESS", FMTE: "İşlem başarıyla gerçekleştirildi!", FMU: "İşlem başarıyla gerçekleştirildi!", PTID: null };
    expect(veriyiAyikla({ data: veri, metadata: olculen })).toBe(veri);
    expect(veriyiAyikla({ data: veri, metadata: { ...olculen, FMTE: " İşlem başarıyla gerçekleştirildi! " } })).toBe(veri); // kenar boşluğu atılır
  });

  test.each([
    [{ FMTY: "ERROR", FMTE: "İşlem başarıyla gerçekleştirildi!" }, "İşlem başarıyla gerçekleştirildi!"], // başarı iletisi ama FMTY başarı değil
    [{ FMTE: "İşlem başarıyla gerçekleştirildi!" }, "İşlem başarıyla gerçekleştirildi!"], // FMTY yok: ileti tek başına başarı kanıtı değil
    [{ FMTY: "SUCCESS", FMTE: "Kayıt sayısı 20'den fazla olamaz" }, "Kayıt sayısı 20'den fazla olamaz"], // başka her dolu FMTE hata
    [{ FMTY: "SUCCESS", FMTE: "İşlem başarıyla gerçekleştirildi! (kısmi)" }, "İşlem başarıyla gerçekleştirildi! (kısmi)"], // tam metin değil
  ])("fmte_basari_iletisi_dar_istisna: metadata=%j hâlâ hatadır", async (metadata, ayrinti) => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata }))).toEqual(["ayristirma", ayrinti]);
  });

  test.each([{ FMTE: "" }, { FMTE: null }, {}, null, undefined, { FMTY: null, FMTE: "" }, [], "x"])(
    "test_fmty_yoksa_ve_fmte_bossa_basari_sayilir: metadata=%j",
    (metadata) => {
      expect(veriyiAyikla({ data: veri, ...(metadata === undefined ? {} : { metadata }) })).toBe(veri);
    },
  );

  test.each(["   ", "\n", null, "", "\u00a0", "\u3000"])("test_bosluk_fmte_bos_sayilir %j", (fmte) => {
    expect(veriyiAyikla({ data: veri, metadata: { FMTE: fmte } })).toBe(veri);
  });

  test("test_fmte_dolu_ayristirma (kaynak mesajı Türkçe karakterlerle aynen)", async () => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: null, metadata: { FMTY: "ERROR", FMTE: "Sentetik hata: kayıt sayısı sınırı aşıldı" } }))).toEqual([
      "ayristirma",
      "Sentetik hata: kayıt sayısı sınırı aşıldı",
    ]);
  });

  // Canlıda görüldü (27 Aralık 2026): Bedesten kendi iç servisi düşünce 200 koduyla bu iletileri verdi. Bizim okuma hatamız değildir.
  test.each(["Gerçekleştirdiğiniz işlemde Hata Oluştu !:emsal-karar-service null", "Gerçekleştirdiğiniz işlemde Hata Oluştu !:mevzuat-service null", " …:mevzuat-service  null\n"])("kaynagin_kendi_servis_arizasi_ayristirma_degildir %j", async (FMTE) => {
    for (const FMTY of ["ERROR", "SUCCESS", null]) expect(await sebepAyrinti(() => veriyiAyikla({ data: null, metadata: { FMTY, FMTE } }))).toEqual(["http_503", KAYNAK_ARIZASI]);
  });

  // Sorguya bağlı ileti ve servis adını yalnız anan ileti olduğu gibi kalır.
  test.each(["Kayıt sayısı 20'den fazla olamaz", "mevzuat-service null değer kabul etmez", "emsal-karar-service: geçersiz sorgu", "service null"])("sorguya_bagli_fmte_degismez %j", async (FMTE) => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: null, metadata: { FMTY: "ERROR", FMTE } }))).toEqual(["ayristirma", FMTE]);
  });

  test("test_fmte_dolu_ise_data_olsa_bile_hata", async () => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTE: "bir sorun" } }))).toEqual(["ayristirma", "bir sorun"]);
  });

  test("test_fmty_basari_degilse_fmte_bos_olsa_da_hata", async () => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTY: "ERROR", FMTE: "" } }))).toEqual(["ayristirma", "FMTY=ERROR"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTY: 1 } }))).toEqual(["ayristirma", "FMTY=1"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTY: false } }))).toEqual(["ayristirma", "FMTY=False"]); // Python `f"{False}"`
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTY: "ERROR\n", FMTE: null } }))).toEqual(["ayristirma", "FMTY=ERROR"]); // denetim karakteri boşluk, kenar atılır
  });

  test("FMTE metin dışı değerler Python str() ile yazılır (0 → '0' doludur, FMTE=0 hata)", async () => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTE: 0 } }))).toEqual(["ayristirma", "0"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTE: false } }))).toEqual(["ayristirma", "False"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTE: ["a"] } }))).toEqual(["ayristirma", "['a']"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: veri, metadata: { FMTE: { k: "v" } } }))).toEqual(["ayristirma", "{'k': 'v'}"]);
  });

  test("test_data_yoksa_ya_null_ise_ayristirma", async () => {
    for (const govde of [{ data: null }, { metadata: { FMTY: "SUCCESS" } }, { data: [] }, { data: "x" }, { data: 5 }]) {
      expect((await hataAl(() => veriyiAyikla(govde))).sebep, JSON.stringify(govde)).toBe("ayristirma");
    }
    expect(await sebepAyrinti(() => veriyiAyikla({ data: [] }))).toEqual(["ayristirma", "data_yok"]);
  });

  test("test_data_null_fmte_bos_ise_ayrinti_data_yok", async () => {
    expect(await sebepAyrinti(() => veriyiAyikla({ data: null, metadata: { FMTY: "SUCCESS", FMTE: "" } }))).toEqual(["ayristirma", "data_yok"]);
  });

  test("zarf nesne değilse govde_nesne_degil", async () => {
    for (const govde of [[], null, undefined, "x", 5, true]) {
      expect(await sebepAyrinti(() => veriyiAyikla(govde)), JSON.stringify(govde)).toEqual(["ayristirma", "govde_nesne_degil"]);
    }
  });

  test("listeOlabilir: data listesi de kabul edilir (varsayılan: edilmez)", async () => {
    const liste = [1, 2];
    expect(veriyiAyikla({ data: liste }, true)).toBe(liste);
    expect(veriyiAyikla({ data: [] }, true)).toEqual([]);
    expect(veriyiAyikla({ data: veri }, true)).toBe(veri);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: liste }))).toEqual(["ayristirma", "data_yok"]);
    expect(await sebepAyrinti(() => veriyiAyikla({ data: "x" }, true))).toEqual(["ayristirma", "data_yok"]);
  });

  test("test_fmte_ayrintisi_sinirlanir_ve_denetim_karakteri_icermez", async () => {
    const e = await hataAl(() => veriyiAyikla({ data: null, metadata: { FMTY: "ERROR", FMTE: "a\nb\x00" + "x".repeat(500) } }));
    expect(e.ayrinti!.length).toBeLessThanOrEqual(200);
    expect(e.ayrinti!.startsWith("a b ")).toBe(true);
    expect(e.ayrinti).not.toMatch(/[\n\x00]/);
  });

  test("ayrıntı kod noktasına göre kısaltılır (vekil çift kesilmez)", async () => {
    const e = await hataAl(() => veriyiAyikla({ data: null, metadata: { FMTE: "😀".repeat(500) } }));
    expect(Array.from(e.ayrinti!)).toHaveLength(200);
  });

  test("prototip anahtarları veri sayılmaz (JSON'daki __proto__ ayrı bir alandır)", () => {
    const govde = JSON.parse('{"data": {"a": 1}, "metadata": {"__proto__": {"FMTE": "x"}}}');
    expect(veriyiAyikla(govde)).toEqual({ a: 1 }); // `metadata.__proto__` FMTE'yi miras vermez
  });
});

// --- base64 -----------------------------------------------------------------------------------------------------------

describe("b64KatiCoz (Python b64decode(validate=True), 3.12)", () => {
  // [girdi, bayt (hex)]: Python `base64.b64decode(s, validate=True)` ile üretilmiştir; `null` = binascii.Error/ValueError.
  const vakalar: [string, string | null][] = [
    ["", ""],
    ["YQ==", "61"],
    ["YWJj", "616263"],
    ["YWJjZA==", "61626364"],
    ["YWJjZGU=", "6162636465"],
    ["YQ=", null],
    ["YQ", null],
    ["Y", null],
    ["YWJj=", null],
    ["YWJjZA=", null],
    ["=", null],
    ["==", null],
    ["YQ===", null],
    ["YQ==YQ==", null],
    ["=YQ=", null],
    ["YR==", "61"], // kullanılmayan alt bitler denetlenmez
    ["YWJj\nZGVm", null], // boşluk temizliği çağıranındır
    ["-_", null],
    ["é", null],
    ["AAAA=", null],
    ["AAA==", null],
    ["AAA=", "0000"],
    ["AA==", "00"],
    ["A===", null],
    ["////", "ffffff"],
    ["+/+/", "fbffbf"],
    ["YWJjZGVmZ2g=", "6162636465666768"],
  ];
  test.each(vakalar)("%j", (girdi, beklenen) => {
    const r = b64KatiCoz(girdi);
    expect(r === null ? null : Buffer.from(r).toString("hex")).toBe(beklenen);
  });

  test("büyük girdide Buffer ile aynı baytları verir", () => {
    const ham = new Uint8Array(3_000_001).map((_, i) => (i * 7 + 3) % 256);
    const r = b64KatiCoz(Buffer.from(ham).toString("base64"));
    expect(r).not.toBeNull();
    expect(Buffer.from(r!).equals(Buffer.from(ham))).toBe(true);
  });
});

// --- belge çözme ---------------------------------------------------------------------------------------------------

describe("belgeCoz", () => {
  const htmlFixture = () => fixture("sentetik_belge_html.json");
  const pdfFixture = () => fixture("sentetik_belge_pdf.json");

  test("HTML: metin, mime, künyesiz, ham sha256 ve base64 (script ve nav atılır)", async () => {
    const f = htmlFixture();
    const belge = await belgeCoz(f.data);
    const ham = Buffer.from(f.data.content, "base64");
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("SENTETİK KARAR METNİ");
    expect(belge.metin).toContain("ÖRNEK MAHKEMESİ");
    expect(belge.metin).not.toContain("gizli");
    expect(belge.metin).not.toContain("menü");
    expect(belge.kunye).toBeNull(); // künyeyi kapı önbellekten doldurur
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
    expect(Buffer.from(belge.ham_b64!, "base64").equals(ham)).toBe(true);
    expect(belge.uyarilar).toEqual([]);
    // Python (`belge_coz`) ile aynı çıktı: ÖRNEK MAHKEMESİ / ESAS NO / KARAR satırları
    expect(belge.metin).toBe("ÖRNEK MAHKEMESİ\nESAS NO: 2024/1234\nSENTETİK KARAR METNİ: Bu metin yalnız testler içindir; gerçek bir karar ya da kişi içermez.");
  });

  test("PDF fixture'ı ve mime baytlardan anlaşılır (test_belge_pdf_ve_mime_sezgisi)", async () => {
    const f = pdfFixture();
    expect((await belgeCoz(f.data)).mime).toBe("application/pdf"); // beyanlı
    delete f.data.mimeType; // ortak belge çözücü: mime baytlardan anlaşılır
    const belge = await belgeCoz(f.data);
    expect(belge.mime).toBe("application/pdf");
    expect(belge.metin).toContain("Sentetik karar metni PDF");
  });

  test("gövdesi resim olan PDF: okunan satırlar uyarıyla döner; olağan PDF'te uyarı yoktur", async () => {
    const belge = await belgeCoz({ content: b64(govdesiResimPdf()), mimeType: "application/pdf" });
    expect(belge.uyarilar).toEqual([GOVDE_RESIM_UYARISI]);
    expect(belge.metin).toContain("CUMHURBASKANI KARARI");
    expect((await belgeCoz(pdfFixture().data)).uyarilar).toEqual([]);
  });

  test.each(["mimeType", "mimetype"])("test_mime_alani_iki_adla_gelebilir: %s", async (alan) => {
    for (const deger of ["text/html", "TEXT/HTML; charset=UTF-8"]) {
      const f = htmlFixture();
      delete f.data.mimeType;
      f.data[alan] = deger;
      const belge = await belgeCoz(f.data);
      expect(belge.mime).toBe("text/html");
      expect(belge.metin).toContain("SENTETİK KARAR METNİ");
    }
  });

  test("test_mime_yoksa_bayttan_ayirt_edilir (HTML ve PDF)", async () => {
    const h = htmlFixture();
    const p = pdfFixture();
    delete h.data.mimeType;
    delete p.data.mimeType;
    expect((await belgeCoz(h.data)).mime).toBe("text/html");
    expect((await belgeCoz(p.data)).mime).toBe("application/pdf");
  });

  test("mime sezgisi: baştaki BOM ve boşluk baytları atılır; yalnız ilk 1024 bayta bakılır", async () => {
    expect((await belgeCoz({ content: b64(enc.encode("\ufeff \t\r\n<p>x</p>")) })).mime).toBe("text/html");
    expect((await belgeCoz({ content: b64("<p>x</p>") })).metin).toBe("x");
    // %PDF- ile başlıyorsa PDF yolu seçilir (içerik bozuk: pdf_donusturulemedi)
    expect((await hataAl(belgeCoz({ content: b64(enc.encode("\ufeff %PDF-1.4\nxx")) }))).sebep).toBe("pdf_donusturulemedi");
    // 1024 baytlık boşluktan sonra gelen '<' görülmez → mime tanımsız
    const uzun = b64(" ".repeat(1030) + "<p>x</p>");
    expect(await sebepAyrinti(belgeCoz({ content: uzun }))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
    // tam 1024 baytlık boşluk + '<' → 1025. bayt görülmez
    expect(await sebepAyrinti(belgeCoz({ content: b64(" ".repeat(1024) + "<p>x</p>") }))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
    expect((await belgeCoz({ content: b64(" ".repeat(1023) + "<p>x</p>") })).mime).toBe("text/html");
  });

  test("mimeType Python `or` zinciri: boş/yanlış değer mimetype'a düşer; metin olmayan doğru değer düşmez", async () => {
    const html = b64("<p>merhaba</p>");
    for (const mimeType of ["", null, 0, false, []]) {
      // `mimetype` kullanıldığı, xhtml adının Belge.mime'a geçmesinden anlaşılır
      expect((await belgeCoz({ content: html, mimeType, mimetype: "application/xhtml+xml" })).mime, JSON.stringify(mimeType)).toBe("application/xhtml+xml");
    }
    // `mimeType` doğru ama metin değil → mimetype'a düşülmez, mime baytlardan: HTML
    expect((await belgeCoz({ content: html, mimeType: 5, mimetype: "application/pdf" })).mime).toBe("text/html");
    expect((await belgeCoz({ content: html, mimeType: ["x"], mimetype: "application/pdf" })).mime).toBe("text/html");
    // parametreli ve karışık harfli
    expect((await belgeCoz({ content: html, mimeType: "Text/HTML ; charset=x" })).mime).toBe("text/html");
    // `;` ile başlayan mime boştur → baytlardan
    expect((await belgeCoz({ content: html, mimeType: ";x" })).mime).toBe("text/html");
    // xhtml mime adı olduğu gibi kalır (Python)
    expect((await belgeCoz({ content: html, mimeType: "application/xhtml+xml" })).mime).toBe("application/xhtml+xml");
  });

  test("test_desteklenmeyen_ya_da_tanimsiz_mime_ayristirma", async () => {
    const f = htmlFixture();
    f.data.mimeType = "application/msword";
    expect(await sebepAyrinti(belgeCoz(f.data))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
    f.data.content = b64(new Uint8Array([0, 1, 2, 32, 105, 107, 105, 108, 105])); // "\x00\x01\x02 ikili"
    delete f.data.mimeType;
    expect(await sebepAyrinti(belgeCoz(f.data))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
    expect(await sebepAyrinti(belgeCoz({ content: b64("düz metin") }))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
  });

  test("test_buyuk_ham_belgede_ham_b64_none_ama_sha_dolu", async () => {
    const ham = Buffer.concat([enc.encode("<html><body><p>"), Buffer.alloc(HAM_B64_AZAMI_BAYT, 0x61), enc.encode("</p></body></html>")]);
    const belge = await belgeCoz({ content: ham.toString("base64"), mimeType: "text/html" });
    expect(belge.ham_b64).toBeNull();
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
    expect(belge.metin.startsWith("aaaa")).toBe(true);
  });

  test("test_tam_sinirdaki_ham_belgede_ham_b64_dolu", async () => {
    const ham = Buffer.concat([enc.encode("<p>"), Buffer.alloc(HAM_B64_AZAMI_BAYT - 3, 0x61)]);
    expect(ham.length).toBe(HAM_B64_AZAMI_BAYT);
    const belge = await belgeCoz({ content: ham.toString("base64"), mimeType: "text/html" });
    expect(belge.ham_b64).not.toBeNull();
    expect(Buffer.from(belge.ham_b64!, "base64").equals(ham)).toBe(true);
  });

  test("test_base64_satir_sonlari_tolere_edilir (CRLF, boşluk, NBSP ve Python boşluğu sayılan her karakter)", async () => {
    const f = htmlFixture();
    const icerik: string = f.data.content;
    for (const ara of ["\r\n", "\n ", "\u00a0", "\u3000", "\t", "\u001c", "\u0085"]) {
      const g = { ...f.data, content: icerik.slice(0, 20) + ara + icerik.slice(20, 40) + ara + icerik.slice(40) };
      expect((await belgeCoz(g)).metin, JSON.stringify(ara)).toContain("SENTETİK KARAR METNİ");
    }
    // JS `trim()` boşluğu ama Python boşluğu olmayan U+FEFF base64'ü bozar
    expect(await sebepAyrinti(belgeCoz({ ...f.data, content: icerik.slice(0, 20) + "\ufeff" + icerik.slice(20) }))).toEqual(["ayristirma", "base64_bozuk"]);
  });

  test.each([
    ["%%%bozuk%%%", "base64_bozuk"],
    ["!!bozuk!!", "base64_bozuk"],
    ["YQ=", "base64_bozuk"],
    ["", "icerik_yok"],
    ["  \n ", "icerik_yok"],
    [null, "icerik_yok"],
    [undefined, "icerik_yok"],
    [123, "icerik_yok"],
    [["a"], "icerik_yok"],
  ])("test_bozuk_ya_da_bos_icerik_ayristirma %j", async (icerik, ayrinti) => {
    const f = htmlFixture();
    f.data.content = icerik as never;
    expect(await sebepAyrinti(belgeCoz(f.data))).toEqual(["ayristirma", ayrinti]);
  });

  test("test_icerik_alani_hic_yoksa_ayristirma", async () => {
    expect(await sebepAyrinti(belgeCoz({ mimeType: "text/html" }))).toEqual(["ayristirma", "icerik_yok"]);
    expect(await sebepAyrinti(belgeCoz({}))).toEqual(["ayristirma", "icerik_yok"]);
  });

  test("yalnız dolgudan oluşan base64 bozuk sayılır; boş bayta çözülen içerik yok sayılır", async () => {
    expect(await sebepAyrinti(belgeCoz({ content: "====" }))).toEqual(["ayristirma", "base64_bozuk"]);
  });

  test("test_bos_metinli_html_bos_metin_hatasi", async () => {
    const f = htmlFixture();
    f.data.content = b64("<html><body><script>x</script></body></html>");
    expect(await sebepAyrinti(belgeCoz(f.data))).toEqual(["ayristirma", "bos_metin"]);
    expect(await sebepAyrinti(belgeCoz({ content: b64("<br>") }))).toEqual(["ayristirma", "bos_metin"]);
  });

  test("test_taranmis_pdf_pdf_donusturulemedi_olarak_yukselir", async () => {
    const f = pdfFixture();
    f.data.content = b64("%PDF-1.4\n%bozuk\n");
    expect((await hataAl(belgeCoz(f.data))).sebep).toBe("pdf_donusturulemedi");
  });

  test("HTML baytları baytlariCoz ile çözülür: windows-1254 beyanlı sayfa (Türkçe harfler bozulmaz)", async () => {
    // "<html><head><meta charset=\"windows-1254\"></head><body><p>Şğİ ışık ÇÖÜ</p></body></html>" cp1254 baytları
    const cp1254 = new Map<string, number>([
      ["Ş", 0xde],
      ["ğ", 0xf0],
      ["İ", 0xdd],
      ["ı", 0xfd],
      ["ş", 0xfe],
      ["Ç", 0xc7],
      ["Ö", 0xd6],
      ["Ü", 0xdc],
    ]);
    const govde = '<html><head><meta charset="windows-1254"></head><body><p>Şğİ ışık ÇÖÜ</p></body></html>';
    const bayt = Uint8Array.from(Array.from(govde, (c) => cp1254.get(c) ?? c.charCodeAt(0)));
    const belge = await belgeCoz({ content: b64(bayt) });
    expect(belge.metin).toBe("Şğİ ışık ÇÖÜ"); // Python `belge_coz` ile aynı
    expect(belge.mime).toBe("text/html");
  });

  test("UTF-8 BOM'lu HTML ve XHTML", async () => {
    expect((await belgeCoz({ content: b64("\ufeff   \n<p>BOM'lu</p>") })).metin).toBe("BOM'lu");
    const x = await belgeCoz({ content: b64("<?xml version='1.0'?><html xmlns='http://www.w3.org/1999/xhtml'><body><p>XHTML</p></body></html>") });
    expect(x.metin).toBe("XHTML");
    expect(x.mime).toBe("text/html");
  });

  test("taraf adı (okunmayan alan) belgede ve hata ayrıntısında görünmez", async () => {
    const f = htmlFixture();
    expect(JSON.stringify(f)).toContain(SENTETIK_AD); // fixture işaretçiyi gerçekten taşır
    const belge = await belgeCoz(f.data);
    expect(JSON.stringify(belge)).not.toContain(SENTETIK_AD);
    expect(Buffer.from(belge.ham_b64!, "base64").toString("utf-8")).not.toContain(SENTETIK_AD);
    for (const degisim of [
      ["content", "!!bozuk!!"],
      ["content", ""],
      ["mimeType", "application/msword"],
    ] as const) {
      const g = htmlFixture();
      g.data[degisim[0]] = degisim[1];
      const e = await hataAl(belgeCoz(g.data));
      expect(`${e.sebep} ${e.ayrinti} ${e.message}`).not.toContain(SENTETIK_AD);
    }
    const bozukZarf = htmlFixture();
    bozukZarf.metadata.FMTY = "FAILURE";
    const ze = await hataAl(() => veriyiAyikla(bozukZarf));
    expect(`${ze.sebep} ${ze.ayrinti} ${ze.message}`).not.toContain(SENTETIK_AD);
  });
});

// --- belge isteği ------------------------------------------------------------------------------------------------------

describe("belgeIstegi", () => {
  const govde = { data: { documentId: "sentetik-yargitay-1" }, applicationName: UYGULAMA_ADI };

  test("POST, JSON gövde ve belge: istek yöntemi, URL, içerik türü ve gövde birebir; belge çözülür", async () => {
    const f = fixture("sentetik_belge_html.json");
    const { istemci, ag } = istemciYap("bedesten", jsonYanit(f));
    const belge = await belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir");
    expect(ag.istekler).toHaveLength(1);
    const istek = ag.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", BEDESTEN_BELGE]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(JSON.parse(new TextDecoder().decode(istek.govde!))).toEqual(govde);
    const ham = Buffer.from(f.data.content, "base64");
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("SENTETİK KARAR METNİ");
    expect(belge.kunye).toBeNull();
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
    expect(Buffer.from(belge.ham_b64!, "base64").equals(ham)).toBe(true);
    expect(JSON.stringify(belge)).not.toContain(SENTETIK_AD);
  });

  test("zarf hatası (FMTE) 200 koduyla gelir: ayristirma", async () => {
    const { istemci } = istemciYap("bedesten", jsonYanit({ data: null, metadata: { FMTY: "ERROR", FMTE: "belge sorunu" } }));
    expect(await sebepAyrinti(belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir"))).toEqual(["ayristirma", "belge sorunu"]);
  });

  test("bozuk base64 ve eksik içerik", async () => {
    const f = fixture("sentetik_belge_html.json");
    f.data.content = "!!!bozuk!!!";
    expect(await sebepAyrinti(belgeIstegi(istemciYap("bedesten", jsonYanit(f)).istemci, BEDESTEN_BELGE, govde, "getir"))).toEqual(["ayristirma", "base64_bozuk"]);
    delete f.data.content;
    expect(await sebepAyrinti(belgeIstegi(istemciYap("bedesten", jsonYanit(f)).istemci, BEDESTEN_BELGE, govde, "getir"))).toEqual(["ayristirma", "icerik_yok"]);
  });

  test("test_cm_service_404_http_404_belge_servisi: yeniden denenmez, iletide cm-service yok", async () => {
    const { istemci, ag } = istemciYap("bedesten", new Response('{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}', { status: 404 }));
    const e = await hataAl(belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir"));
    expect([e.sebep, e.ayrinti]).toEqual(["http_404", "belge_servisi"]);
    expect(String(e)).not.toContain("cm-service");
    expect(ag.cagri).toBe(1); // yeniden denenmez
  });

  test("test_cm_service_olmayan_404_belge_servisi_sayilmaz", async () => {
    const { istemci } = istemciYap("bedesten", new Response("yok", { status: 404 }));
    expect(await sebepAyrinti(belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir"))).toEqual(["http_404", "HTTP 404"]);
  });

  test.each([500, 502, 503])("test_cm_service_geciren_5xx_belge_servisi_sayilmaz_duz_http_kodu_kalir %s", async (kod) => {
    const { istemci } = istemciYap("bedesten", () => new Response('{"message":"cm-service upstream hatası"}', { status: kod }));
    expect(await sebepAyrinti(belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir"))).toEqual([`http_${kod}`, `HTTP ${kod}`]);
  });

  test("HTML döndüren (JSON beklenirken) yanıt sahte başarıdır: ayristirma", async () => {
    const { istemci } = istemciYap("bedesten", html("<html><body>bakım</body></html>"));
    expect((await hataAl(belgeIstegi(istemci, BEDESTEN_BELGE, govde, "getir"))).sebep).toBe("ayristirma");
  });
});
