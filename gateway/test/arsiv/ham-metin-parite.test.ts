// Ham baytlardan metin: canlı adaptör metni = arşiv kuyruğu tüketicisinin metni (Görev 10 düzeltme turu 1, I-2) — düz Node.
//
// Tüketici (`arsiv/kuyruk.ts`) belge metnini R2'deki ham baytlardan `arsiv/ham-metin.ts` kaydıyla yeniden çıkarır. Bu dosya her kaydedilmiş kaynak için AYNI ham veriyi (a) CANLI adaptörden
// (sahte `fetch` ile gerçek `getir`/`metinGetir`/`kalemGetir`) ve (b) tüketicinin çıkarıcısından geçirir ve `Belge.metin`in birebir eşit olduğunu doğrular: adaptörün metin üretme biçimi
// değişirse (ya da tüketici ondan ayrılırsa) test düşer. PDF (workerd gerektirir) için `ham-metin-parite.workers.test.ts`. Fixture'lar `adapters-tr/tests/fixtures/` altındaki sentetik dosyalardır.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { hamMetinCikaricisiVarMi, hamdanMetin } from "../../src/arsiv/ham-metin";
import { getir as aymGetir } from "../../src/kaynak/adaptorler/aym";
import { getir as bedestenGetir } from "../../src/kaynak/adaptorler/bedesten";
import { metinGetir as mevzuatMetinGetir } from "../../src/kaynak/adaptorler/mevzuat-gov";
import { kalemGetir } from "../../src/kaynak/adaptorler/resmi-gazete";
import { baytlariCoz } from "../../src/kaynak/kodlama";
import { saatKaynaginiAyarla } from "../../src/kaynak/saat-tr";
import { Belge } from "../../src/tipler";
import { bayt, fixtureOku, fixtureYolu, istemciYap, jsonYanit } from "../kaynak/yardimci";

const enc = new TextEncoder();
const UUID_B1 = "00000000-0000-4000-8000-0000000000b1";

function b64Coz(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function b64Kodla(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}
function jsonFixture(kaynak: string, ad: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fixtureYolu(kaynak, ad), "utf-8")) as Record<string, unknown>;
}
/** Python `str.encode("cp1254")` (yalnız testlerde geçen Türkçe harfler + ASCII). */
function cp1254(metin: string): Uint8Array {
  const tablo: Record<string, number> = { Ç: 0xc7, ç: 0xe7, Ğ: 0xd0, ğ: 0xf0, İ: 0xdd, ı: 0xfd, Ö: 0xd6, ö: 0xf6, Ş: 0xde, ş: 0xfe, Ü: 0xdc, ü: 0xfc, î: 0xee };
  return Uint8Array.from(Array.from(metin), (c) => {
    const kod = c.codePointAt(0)!;
    if (kod < 0x80) return kod;
    const b = tablo[c];
    if (b === undefined) throw new Error(`cp1254 tablosunda yok: ${c}`);
    return b;
  });
}

/** Canlı adaptörün `Belge`si → tüketicinin (R2'den okuduğu) baytlar ve içerik türüyle çıkardığı metin. */
async function tuketiciMetni(kaynak: string, belge: Belge): Promise<string | null> {
  expect(belge.ham_b64).not.toBeNull();
  return hamdanMetin(kaynak, b64Coz(belge.ham_b64!), belge.mime, []);
}

describe("kayıt", () => {
  test("yalniz_ham_yazilip_kuyruga_giren_kaynaklar_kayitlidir", () => {
    for (const k of ["bedesten", "aym", "mevzuat_gov", "resmi_gazete"]) expect(hamMetinCikaricisiVarMi(k), k).toBe(true);
    // KVKK: `ham_saklama: false` (ham kopya yok); yargitay: kapalı kaynak, TS adaptörü yok; Object.prototype anahtarları kayıt değildir.
    for (const k of ["kvkk", "yargitay", "bilinmeyen", "constructor", "__proto__", "toString", "hasOwnProperty", ""]) expect(hamMetinCikaricisiVarMi(k), k).toBe(false);
  });

  test("kayitsiz_kaynak_icin_metin_uydurulmaz_null_doner", async () => {
    expect(await hamdanMetin("yargitay", enc.encode("<p>x</p>"), "text/html", [])).toBeNull();
    expect(await hamdanMetin("kvkk", enc.encode("<p>x</p>"), "text/html", [])).toBeNull();
    expect(await hamdanMetin("constructor", enc.encode("<p>x</p>"), "text/html", [])).toBeNull();
  });

  test("mime_parametresi_ve_buyuk_harf_normallestirilir", async () => {
    expect(await hamdanMetin("bedesten", enc.encode("<p>Sentetik metin</p>"), "Text/HTML; charset=utf-8", [])).toBe("Sentetik metin");
  });
});

describe("parite: Bedesten", () => {
  test("html_fixture", async () => {
    const t = istemciYap("bedesten", jsonYanit(jsonFixture("bedesten", "sentetik_belge_html.json")));
    const belge = await bedestenGetir(t.istemci, { document_id: "sentetik-yargitay-1" });
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("SENTETİK KARAR METNİ");
    expect(await tuketiciMetni("bedesten", belge)).toBe(belge.metin);
  });

  test("html_windows_1254_baytlari", async () => {
    const ham = Uint8Array.from([...enc.encode("<p>Sentetik karar "), ...cp1254("ığüşöç İĞÜŞÖÇ"), ...enc.encode(" gerekçe metni.</p>")]);
    const t = istemciYap("bedesten", jsonYanit({ data: { content: b64Kodla(ham), mimeType: "text/html" }, metadata: {} }));
    const belge = await bedestenGetir(t.istemci, { document_id: "sentetik-yargitay-1" });
    expect(belge.metin).toContain("ığüşöç İĞÜŞÖÇ");
    expect(await tuketiciMetni("bedesten", belge)).toBe(belge.metin);
  });

  test("html_mime_beyansiz_baytlardan_sezilir", async () => {
    const t = istemciYap("bedesten", jsonYanit({ data: { content: b64Kodla(enc.encode("\ufeff<p>BOM'lu sentetik karar metni.</p>")) }, metadata: {} }));
    const belge = await bedestenGetir(t.istemci, { document_id: "sentetik-yargitay-1" });
    expect(belge.mime).toBe("text/html");
    expect(await tuketiciMetni("bedesten", belge)).toBe(belge.metin);
  });

  test("desteklenmeyen_mime_tuketicide_de_reddedilir", async () => {
    await expect(hamdanMetin("bedesten", enc.encode("ikili"), "application/octet-stream", [])).rejects.toMatchObject({ name: "AdaptorHatasi", sebep: "ayristirma" });
    await expect(hamdanMetin("bedesten", enc.encode("düz"), "text/plain", [])).rejects.toMatchObject({ name: "AdaptorHatasi" });
  });
});

describe("parite: mevzuat.gov.tr", () => {
  test("utf8_baytli_sayfa_windows_1254_meta_fixture", async () => {
    const ham = fixtureOku("mevzuat_gov", "sentetik_iframe_9001.htm");
    const t = istemciYap("mevzuat_gov", bayt(ham, 200, { "content-type": "text/html" }));
    const belge = await mevzuatMetinGetir(t.istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("ığdır şehri örneği"); // UTF-8 doğru çözüldü (meta beyanı yok sayıldı)
    expect(await tuketiciMetni("mevzuat_gov", belge)).toBe(belge.metin);
  });

  test("gercek_windows_1254_baytli_sayfa", async () => {
    const ham = Uint8Array.from([
      ...enc.encode('<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1254"></head><body><p>MADDE 1- '),
      ...cp1254("Şirket İşlemleri Çağrısı ığüşöç"),
      ...enc.encode(" hükmü.</p></body></html>"),
    ]);
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(ham)).toThrow(); // gerçekten UTF-8 değil
    const t = istemciYap("mevzuat_gov", bayt(ham, 200, { "content-type": "text/html" }));
    const belge = await mevzuatMetinGetir(t.istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(belge.metin).toContain("Şirket İşlemleri Çağrısı ığüşöç");
    expect(await tuketiciMetni("mevzuat_gov", belge)).toBe(belge.metin);
  });

  test("yalniz_text_html_kabul_edilir", async () => {
    await expect(hamdanMetin("mevzuat_gov", enc.encode("<p>x</p>"), "application/pdf", [])).rejects.toMatchObject({ name: "AdaptorHatasi" });
  });
});

describe("parite: AYM", () => {
  test("fixture_entity_ve_etiketli_icerik", async () => {
    const t = istemciYap("aym", jsonYanit(jsonFixture("aym", "sentetik_detay.json")));
    const belge = await aymGetir(t.istemci, { tip: "BireyselBasvuru", uuid: UUID_B1 });
    expect(belge.metin).toContain("SENTETİK ÜST KURUL KARARI");
    expect(await tuketiciMetni("aym", belge)).toBe(belge.metin);
  });

  test("mojibake_benzeri_metin_canli_yolda_gecer_tuketicide_de_gecer", async () => {
    // ≥ 200 harf ve %0,5'ten çok `Ã` içeren `icerik`: `baytlariCoz` onu `kodlama` hatasıyla reddederdi. Canlı AYM yolunda mojibake denetimi taşıma katmanında JSON GÖVDESİNE uygulanır (`istemci.ts`);
    // `icerik` ayrıştırıldıktan sonra yeniden denetlenmez. Sunucu `Ã`'yı JSON kaçışıyla (\\u00c3) gönderdiğinde gövde denetimini geçer ve `icerik` metni mojibake benzeri olur: tüketici o belgeyi
    // reddedip DLQ'ya düşürmemeli (canlı yolun kabul ettiği belge arşivde de kabul edilir).
    const icerik = `<p>${"Ã".repeat(9)} ${"sentetik gerekçe metni ".repeat(40)}</p>`;
    expect(() => baytlariCoz(enc.encode(icerik), null)).toThrow();
    const govdeMetni = `{"data":[{"id":"${UUID_B1}","icerik":${JSON.stringify(icerik).replace(/Ã/g, "\\u00c3")}}],"total":1}`;
    expect(govdeMetni).toContain("\\u00c3");
    const t = istemciYap("aym", new Response(govdeMetni, { status: 200, headers: { "content-type": "application/json" } }));
    const belge = await aymGetir(t.istemci, { tip: "BireyselBasvuru", uuid: UUID_B1 });
    expect(belge.metin).toContain("ÃÃÃÃÃÃÃÃÃ");
    expect(await tuketiciMetni("aym", belge)).toBe(belge.metin);
  });

  test("bastaki_bom_ve_astral_karakterler_korunur", async () => {
    const icerik = "\ufeff<p>BOM'lu sentetik karar 😀 gerekçesi.</p>";
    const t = istemciYap("aym", jsonYanit({ data: [{ id: UUID_B1, icerik }], total: 1 }));
    const belge = await aymGetir(t.istemci, { tip: "BireyselBasvuru", uuid: UUID_B1 });
    expect(await tuketiciMetni("aym", belge)).toBe(belge.metin);
    expect(belge.metin).toContain("😀");
  });

  test("yalniz_text_html_kabul_edilir", async () => {
    await expect(hamdanMetin("aym", enc.encode("<p>x</p>"), "text/plain", [])).rejects.toMatchObject({ name: "AdaptorHatasi" });
  });
});

describe("parite: Resmî Gazete (HTM)", () => {
  test("windows_1254_htm_kalemi", async () => {
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-19T06:00:00Z")); // `urlDenetle` gün aralığı: bugün 2026-12-19
    try {
      const ham = Uint8Array.from([...enc.encode("<p>"), ...cp1254("Resmî Gazete: Şirket İşlemleri Çağrısı ığüşöç"), ...enc.encode("</p>")]);
      const t = istemciYap("resmi_gazete", bayt(ham, 200, { "content-type": "text/html" }));
      const belge = Belge.parse(await kalemGetir(t.istemci, { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm" }));
      expect(belge.metin).toBe("Resmî Gazete: Şirket İşlemleri Çağrısı ığüşöç");
      expect(await tuketiciMetni("resmi_gazete", belge)).toBe(belge.metin);
    } finally {
      geri();
    }
  });

  test("desteklenmeyen_mime_reddedilir", async () => {
    await expect(hamdanMetin("resmi_gazete", enc.encode("x"), "application/octet-stream", [])).rejects.toMatchObject({ name: "AdaptorHatasi" });
  });
});
