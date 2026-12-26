// AB Başkanlığı ortaklık belgeleri (Tur 18): bozuk kodlanmış PDF metninin onarımı, liste ve araç uçtan uca. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; adlar ve metinler uydurmadır.

import { describe, expect, test } from "vitest";

import { bozukHarfSayisi, macRomanOnar } from "../../../src/kaynak/bozuk-kodlama";
import { docxYap } from "../../yardimci/docx-yap";
import { pdfKur } from "../pdf-kur";
import { bayt, html } from "../yardimci";
import { aracDuzeni, cagir, notlar } from "./duzen";

const ONCE = "T¸rkiye ile ˆrnek topluluğun ˆn¸nde duran ¸lkelerin Áalışma g¸c¸, iÁinde bulunulan yıl iÁin gˆr¸ş¸lm¸şt¸r. ‹ye devletler ÷rnek «alışma Kurulunu toplar; h‚kim gˆr¸ş 1980íde yazıldı ñ s¸rmektedir.";
const SONRA = "Türkiye ile örnek topluluğun önünde duran ülkelerin çalışma gücü, içinde bulunulan yıl için görüşülmüştür. Üye devletler Örnek Çalışma Kurulunu toplar; hâkim görüş 1980’de yazıldı – sürmektedir.";

describe("macRomanOnar", () => {
  test("bozuk_kodlama_onarilir", () => {
    expect(macRomanOnar(ONCE)).toEqual({ metin: SONRA, onarildi: true, kalan: 0 });
  });

  test("noktalama da onarılır; cümle sonundaki üç nokta `Ö` diye gelir ve onarımı durdurmaz", () => {
    expect(macRomanOnar(`${ONCE} ìAlıntıî, ëiÁ alıntıí ó ß 5, 3∞, res˚l, resmÓ, ´ekª, vb.Ö\n÷nceÖ`)).toEqual({
      metin: `${SONRA} “Alıntı”, ‘iç alıntı’ — § 5, 3°, resûl, resmî, «ek», vb.…\nÖnce…`,
      onarildi: true,
      kalan: 0,
    });
  });

  // Tablonun her satırı aynı baytın iki okunuşudur.
  test("tablo iki kod sayfasından doğrulanır", () => {
    const [mac, win] = ["macintosh", "windows-1254"].map((ad) => new TextDecoder(ad)) as [TextDecoder, TextDecoder];
    const okunus = new Map(Array.from({ length: 128 }, (_, i) => [mac.decode(new Uint8Array([128 + i])), win.decode(new Uint8Array([128 + i])).replace("\u00a0", " ")]));
    const onek = `${ONCE} `;
    const KENDISI = "’‘“”–—…•§°€»âûÂı\u00a0"; // onarımın da ürettiği karakterler, `ı` ve boşluk: şüphe doğurmaz
    let denenen = 0;
    let soylenen = 0;
    for (const [bozuk, asil] of okunus) {
      const { metin, onarildi, kalan } = macRomanOnar(`${onek}${bozuk} `);
      if (!onarildi) continue; // gerçek Türkçe harf (`ü`, `ö`, `ç`): onarım yapılmaz
      const son = metin.slice(SONRA.length + 1, -1);
      if (son === bozuk) {
        expect(kalan, `tabloda yok: ${bozuk}`).toBe(KENDISI.includes(bozuk) ? 0 : 1);
        soylenen += kalan;
        continue;
      }
      denenen += 1;
      expect([son, kalan], bozuk).toEqual([asil, 0]);
    }
    expect([denenen, soylenen]).toEqual([24, 128 - 24 - KENDISI.length - 5]); // beşi gerçek `ü ö ç Ü Ç`: onarım yapılmaz
  });

  test.each([
    ["gerçek ü", `${ONCE} gün`],
    ["gerçek ö", `${ONCE} söz`],
    ["gerçek ç", `${ONCE} uç`],
    ["gerçek Ö, sözcük başında", `${ONCE} Önce`],
  ])("saglam_metin_degismez: %s", (_ad, metin) => {
    const s = macRomanOnar(metin);
    expect([s.metin, s.onarildi]).toEqual([metin, false]);
    expect(s.kalan, "bozuk harf duruyor: söylenir").toBeGreaterThan(10);
  });

  test.each([
    ["Fransızca", "Les Parties ont déjà signé «l'accord» à Genève, où l'été fut très doux; ÉTAT, Áge, ñ, í, naïve, cœur."],
    ["Türkçe", "Taraflar «ortaklık» için görüştü; üye ülkeler Çalışma Kurulunu topladı… Önce • sonra."],
    ["İngilizce", "The Association Council's decision – “Article 6” – applies from 1 December 1980; 5÷2, x ≠ y, 20°, †note."],
    ["Lehçe, Macarca, İspanyolca büyük harf", "ŁÓDŹ, MÁRTA, SÁNDOR, GÁBOR, ÁRPÁD, MÁTYÁS, TAMÁS, BALÁZS, MIHÁLY, KÁROLY, LÁSZLÓ, IVÁN, BÁLINT"],
    ["madde imi", "\uf0b7 Birinci madde\n\uf0b7 İkinci madde"],
    ["boş", ""],
  ])("saglam_metin_degismez: %s", (_ad, metin) => expect(macRomanOnar(metin)).toEqual({ metin, onarildi: false, kalan: 0 }));

  test("dokuz bozuk harf onarımı başlatmaz ama sayılır", () => {
    const dokuz = Array(9).fill("g¸n").join(" ");
    expect(macRomanOnar(dokuz)).toEqual({ metin: dokuz, onarildi: false, kalan: 9 });
    expect(macRomanOnar(`${dokuz} g¸n`)).toEqual({ metin: Array(10).fill("gün").join(" "), onarildi: true, kalan: 0 });
  });

  test("onarilamayan_harf: tablo dışı harf kalırsa sayılır", () => {
    expect(macRomanOnar(`${ONCE} AndrÈas dÈj‡vu ba\ufffdka`)).toMatchObject({ onarildi: true, kalan: 4 });
    expect(bozukHarfSayisi("d\uf8ffnya ve ba\ufffd")).toBe(2);
  });

  test.each(["250 m≤", "250 m≥", "%2Ω", "3 ◊ 4", "CommunautÈ", "≠", "x ∑ y", "∂", "∏", "π", "∫", "√2", "ba\ufffd", "3 \ufffd 4", "\uf8ff"])("onarilamayan_isaret: %s", (iz) => {
    expect(macRomanOnar(`${ONCE} ${iz}`)).toEqual({ metin: `${SONRA} ${iz}`, onarildi: true, kalan: 1 });
  });

  // `≤ 5 ton` satırının aslı `² 5 ton` olabilir; tablo hücresinde `½` yalnız `Ω` kalır.
  test.each(["≤ 5 ton", "≥ 5 ton", "Ω", "π", "º", "æ", "◊ 4", "≠", "√"])("onarilamayan_isaret: satırın başında tek başına %s", (iz) => {
    expect(macRomanOnar(`${ONCE}\n${iz}\n`)).toEqual({ metin: `${SONRA}\n${iz}\n`, onarildi: true, kalan: 1 });
  });

  test("onarılan metinde madde imi ve ayrık yazılmış Türkçe harf şüphe doğurmaz", () => {
    const ek = "\n\uf0b7 Birinci madde\n\ufffd Ikinci madde\n∑ Ucuncu madde\n▪ Dorduncu madde\nag\u0306ac\u0327, İı Şş Ğğ";
    expect(macRomanOnar(`${ONCE}${ek}`)).toEqual({ metin: `${SONRA}${ek}`, onarildi: true, kalan: 0 });
  });

  test("onarılmayan metinde sözcüğün sonunda kalan bozuk harf de sayılır", () => {
    expect(macRomanOnar("La CommunautÈ, le marchÈ commun")).toMatchObject({ onarildi: false, kalan: 2 });
  });

  test("süre boyla doğru orantılıdır", () => {
    const uzun = "¸ˆÁ÷ g¸n ≤ ".repeat(400_000);
    const bas = performance.now();
    macRomanOnar(uzun);
    expect(performance.now() - bas).toBeLessThan(3_000);
  });
});

// --- liste -------------------------------------------------------------------------------------------------------------------

const KOK = "https://www.ab.gov.tr/files/ardb/evt/2_turkiye_ab_iliskileri";
const KARARLAR = "2_1_ortaklik_iliskileri/2_1_3_ortaklik_konseyi_kararlari_2000e_kadar";
const satir = (yol: string, ad: string): string => `<li><a target="_blank" href='files/ardb/evt/2_turkiye_ab_iliskileri/${yol}'>&nbsp;&nbsp;&middot;&nbsp;${ad}</a></li>`;
const sayfa = (...satirlar: string[]): Response => html(`<html><body><ul>${satirlar.join("")}</ul></body></html>`);

describe("liste", () => {
  test("ayni_numarali_iki_karar: ayrı kimlik alır, belirsiz sayılmaz; başlığın başındaki nokta atılır", async () => {
    const s = await cagir("ab_baskanligi", sayfa(satir(`${KARARLAR}/1964_9_64_okk_tavsiye_tr.pdf`, "9/64 Sayılı Örnek Tavsiye Kararı"), satir(`${KARARLAR}/1964_9_64_okk_tr.pdf`, "9/64 Sayılı Örnek Kararı"))).ara();
    expect(s.ogeler).toEqual(
      [
        ["ab_baskanligi:1964-9-64-okk-tavsiye-tr", "9/64 Sayılı Örnek Tavsiye Kararı", "1964_9_64_okk_tavsiye_tr.pdf"],
        ["ab_baskanligi:1964-9-64-okk-tr", "9/64 Sayılı Örnek Kararı", "1964_9_64_okk_tr.pdf"],
      ].map(([kimlik, baslik, dosya]) => ({
        tip: "resmi_veri",
        kaynak: "ab_baskanligi",
        kimlik,
        kurum: "Avrupa Birliği Başkanlığı",
        veri_turu: "uluslararasi_belge",
        tarih: null,
        baslik,
        metin_durumu: "acilabilir",
        resmi_link: `${KOK}/${KARARLAR}/${dosya}`,
        bilgi: {},
      })),
    );
    expect([s.toplam, s.uyarilar]).toEqual([2, []]);
  });

  test("ingilizce_belge: dosya adının sonundan ya da İngilizce başlıktan anlaşılır", async () => {
    const adlar = ["ornek_rapor_1998_eng", "ornek_bildirge_en", "Ornek_Rapor_1999_ENG", "ornek_rapor_1998_tr", "ornek_gelisen", "ornek_eng_2000"].map((ad) => [ad, `Örnek ${ad}`]);
    const basliklar = [["sample_action_plan", "Sample Union Action Plan"], ["sample_regulation", "Regulation Regarding The Sample Measures"], ["ornek_belge_2001", "Türkiye İçin Örnek Belge 2001"]];
    const s = await cagir("ab_baskanligi", sayfa(...[...adlar, ...basliklar].map(([ad, baslik]) => satir(`2_1_ortaklik_iliskileri/2_1_4_diger/${ad}.pdf`, baslik!)))).ara();
    expect(s.ogeler.map((o) => o.bilgi["dil"] ?? "")).toEqual(["İngilizce", "İngilizce", "İngilizce", "", "", "", "İngilizce", "İngilizce", ""]);
  });

  test("dosya_adindaki_numara: yalnız başlıktakinden ayrıysa yazılır", async () => {
    const satirlar = [
      ["8_76_okk_tr", "9/76 Sayılı Örnek Kararı", "8/76"],
      ["1964_8_64_okk_tavsiye_tr", "9/64 Sayılı Örnek Tavsiye Kararı", "8/64"],
      ["2001_8_2001_sayili_okk_eng", "9/2001 Sayılı Örnek Kararı", "8/2001"],
      ["1964_9_64_okk_tr", "9/64 Sayılı Örnek Kararı", undefined],
      ["9_2000_okk_tr", "9/2000 Sayılı Örnek Kararı", undefined],
      ["2000_9_00_okk_tr", "9/2000 Sayılı Örnek Kararı", undefined],
      ["8_77_okk_tr", "Örnek Karar", undefined],
      ["ornek_karari_06_03_1995_tr", "06.03.1995 Tarihli Örnek Kararı", undefined],
      ["ornek_karari_07_03_1995_tr", "9/95 Sayılı Örnek Kararı", undefined], // gün ve ay numara değildir
    ] as const;
    const s = await cagir("ab_baskanligi", sayfa(...satirlar.map(([ad, baslik]) => satir(`${KARARLAR}/${ad}.pdf`, baslik)))).ara();
    expect(s.ogeler.map((o) => o.bilgi["dosya_adindaki_numara"])).toEqual(satirlar.map(([, , n]) => n));
  });
});

// --- araç, uçtan uca ---------------------------------------------------------------------------------------------------------

/** Kayıtlı belgenin yazı tipi: baytlar windows-1254, tanıtılan kodlama MacRoman; yalnız altı Türkçe harfin adı yazılı. */
const bozukPdf = (satirlar: readonly string[]): Uint8Array => {
  const win1254 = new Map(Array.from({ length: 128 }, (_, i) => [new TextDecoder("windows-1254").decode(new Uint8Array([128 + i])), 128 + i]));
  const kodla = (s: string): string => s.replace(/[\\()]/g, "\\$&").replace(/[^\0-\x7f]/g, (h) => `\\${win1254.get(h)!.toString(8)}`);
  const pdf = pdfKur([{ ham: satirlar.map((s, i) => `BT /F1 10 Tf 50 ${780 - 14 * i} Td (${kodla(s)}) Tj ET`).join("\n") }]);
  return new TextEncoder().encode(new TextDecoder().decode(pdf).replace("/BaseFont /Helvetica", "/BaseFont /Helvetica /Encoding << /BaseEncoding /MacRomanEncoding /Differences [208 /Gbreve 221 /Idotaccent /Scedilla 240 /gbreve 253 /dotlessi /scedilla] >>"));
};
const DOSYA = `${KARARLAR}/1980_9_80_okk_tr.pdf`;
const KIMLIK = "ab_baskanligi:1980-9-80-okk-tr";
const HARF_NOTU = "belgenin bazı harfleri okunamadı; alıntıyı resmî belgeden doğrulayın";
const duzen = (belge: Uint8Array, ad = "9/80 Sayılı Örnek Karar", dosya = DOSYA) => aracDuzeni("ab_baskanligi", (istek) => (istek.url.endsWith(".html") ? sayfa(satir(dosya, ad)) : bayt(belge)));
const METIN = ["9/80 Sayılı Örnek Karar", "Türk vatandaşı üç yıl çalışırsa önünde engel kalmaz.", "Üye ülke görüşünü dört gün içinde “gecikmeksizin” bildirir.", "Örnek hüküm: süre bütün işçiler için aynı günde işler."];

describe("araç", () => {
  test("onarılan metinde Türkçe söz bulunur: «üye»", async () => {
    const d = duzen(bozukPdf(METIN));
    const tam = await d.sor({ kimlik: KIMLIK });
    expect(tam.belgeler[0]!.metin).toBe(METIN.join("\n"));
    expect(tam).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" });
    expect(notlar(tam)).not.toContain(HARF_NOTU);
    const uye = await d.sor({ kimlik: KIMLIK, sorgu: "üye" });
    expect(uye.uyari).not.toContain("extract_eslesme_yok");
    expect(uye.belgeler[0]!.metin).toContain("Üye ülke görüşünü");
  });

  test("onarilamayan_harf_soylenir: metin yine verilir", async () => {
    for (const metin of [`${ONCE} AndrÈas`, `${ONCE} gün`]) {
      const z = await duzen(docxYap(["9/80 Sayılı Karar", metin])).sor({ kimlik: KIMLIK });
      expect(z.belgeler[0]!.metin).toContain("9/80 Sayılı Karar");
      expect(notlar(z)).toContain(HARF_NOTU);
      expect(z).toMatchObject({ uyari: ["ayristirma_kaymasi_olasi"], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("onarılamayan işaret de söylenir: ölçü sessizce değişmez", async () => {
    const z = await duzen(docxYap(["9/80 Sayılı Karar", `${ONCE} Alan 250 m≤ olur.`])).sor({ kimlik: KIMLIK });
    expect(z.belgeler[0]!.metin).toContain("250 m≤");
    expect(notlar(z)).toContain(HARF_NOTU);
    expect(z).toMatchObject({ uyari: ["ayristirma_kaymasi_olasi"], agent_action_hint: "proceed_with_caveat" });
  });

  test("sağlam belgede ölçü ve formül işareti şüphe doğurmaz", async () => {
    const z = await duzen(docxYap(["9/80 Sayılı Karar", "Süre ≤ 5 gün, alan 250 m², görüş × 2."])).sor({ kimlik: KIMLIK });
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
  });

  test.each([
    ["Türkçe belge", ["Örnek derleme, Cilt 1", "8/80 SAYILI ÖRNEK KARAR", "Madde 1"]],
    ["İngilizce belge", ["DECISION No 8/80 OF THE COUNCIL", "Madde 1"]],
  ])("baslikla_belge_uyusmuyor: metin verilir, iki numara da yazılır: %s", async (_ad, metin) => {
    const z = await duzen(docxYap(metin)).sor({ kimlik: KIMLIK });
    expect(z.belgeler[0]!.metin).toContain("Madde 1");
    expect(notlar(z)).toContain("başlık 9/80, belgenin başı 8/80 numarasını yazıyor");
    expect(z).toMatchObject({ uyari: ["kimlik_dogrulanamadi"], agent_action_hint: "proceed_with_caveat" });
  });

  test.each([
    ["aynı numara", "9/80 Sayılı Örnek Karar", ["9 / 80 sayılı Karar", "7/76 sayılı Karar ile"]],
    ["önce başka karar anılıyor", "9/80 Sayılı Örnek Karar", ["7/76 sayılı Karar yerine", "9/80 sayılı Karar"]],
    ["yıl dört haneli", "9/2001 Sayılı Örnek Karar", ["DECISION No 9/2001 OF THE COUNCIL", "Regulation No 390/99"], "2001_9_2001"],
    ["yılın iki yazımı", "9/2000 Sayılı Örnek Karar", ["9/00 sayılı Karar"], "2000_9_2000"],
    ["belgenin başında numara yok", "9/80 Sayılı Örnek Karar", ["Örnek Karar", `${"uzun giriş ".repeat(60)}8/80 sayılı Karar`]],
    ["başlıkta numara yok", "Örnek Protokol", ["8/80 sayılı Karar"]],
    ["yalnız değiştirilen karar anılıyor", "9/80 Sayılı Örnek Karar", ["8/80 SAYILI ORTAKLIK KONSEYİ KARARINI DEĞİŞTİREN KARAR"]],
    ["anılan kararın maddesi", "9/80 Sayılı Örnek Karar", ["8/80 sayılı Kararın 3. maddesine ek"]],
  ])("numara uyuşuyorsa ya da okunamıyorsa söylenmez: %s", async (_ad, baslik, metin, dosya = "1980_9_80") => {
    const z = await duzen(docxYap(metin), baslik, `${KARARLAR}/${dosya}_okk_tr.pdf`).sor({ kimlik: `${dosya.replaceAll("_", "-")}-okk-tr` });
    expect(notlar(z)).not.toContain("belgenin başı");
    expect(z.uyari).toEqual([]);
  });
});

describe("dosya adında başka numara", () => {
  const CELISKILI = "ab_baskanligi:8-76-okk-tr";
  const NOT = `${CELISKILI}: başlık 9/76, dosya adı 8/76 numarasını yazıyor; hangisi olduğunu belgeden doğrulayın`;
  const kur = (belge = docxYap(["Örnek"])) => aracDuzeni("ab_baskanligi", (istek) => (istek.url.endsWith(".html") ? sayfa(satir(`${KARARLAR}/8_76_okk_tr.pdf`, "9/76 Sayılı Ortaklık Örnek Kararı"), satir(DOSYA, "9/80 Sayılı Ortaklık Örnek Kararı")) : bayt(belge)));

  test("aranan belgede çelişki listede söylenir", async () => {
    const z = await kur().sor({ sorgu: "9/76" });
    expect(z.sonuclar).toMatchObject([{ kimlik: CELISKILI, baslik: "9/76 Sayılı Ortaklık Örnek Kararı", bilgi: { dosya_adindaki_numara: "8/76" } }]);
    expect(z.sorgu_yorumu.notlar).toContain(NOT);
    expect(z).toMatchObject({ uyari: ["kimlik_dogrulanamadi"], agent_action_hint: "proceed_with_caveat" });
  });

  test("sorgusuz listede de söylenir; öbür belgenin yanıtında söylenmez", async () => {
    const d = kur();
    expect((await d.sor()).sorgu_yorumu.notlar).toContain(NOT);
    const z = await d.sor({ sorgu: "9/80" });
    expect([z.toplam, z.uyari, z.agent_action_hint]).toEqual([1, [], "auto_proceed"]);
    expect(notlar(z)).not.toContain("dosya adı");
  });

  test("belge açılınca: numarasını yazmayan belgede de söylenir", async () => {
    const z = await kur().sor({ kimlik: CELISKILI });
    expect(z.belgeler).toHaveLength(1);
    expect(z.sorgu_yorumu.notlar).toContain(NOT);
    expect(z).toMatchObject({ uyari: ["kimlik_dogrulanamadi"], agent_action_hint: "proceed_with_caveat" });
  });

  test("belge açılınca: başı dosya adının numarasını yazıyorsa kuşku başlıktadır", async () => {
    const z = await kur(docxYap(["8/76 SAYILI ORTAKLIK ÖRNEK KARARI", "Madde 1"])).sor({ kimlik: CELISKILI });
    expect(z.belgeler[0]!.metin).toContain("Madde 1");
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([NOT, "belgenin başı da 8/76 numarasını yazıyor: başlıktaki 9/76 yanlış olabilir"]));
    expect(notlar(z)).not.toContain("başka bir belgenin olabilir");
    expect(z).toMatchObject({ uyari: ["kimlik_dogrulanamadi"], agent_action_hint: "proceed_with_caveat" });
  });
});
