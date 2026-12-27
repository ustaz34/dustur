// Resmî Gazete ve mevzuat.gov.tr adaptörleri KAYDEDİLMİŞ GERÇEK yanıtla (Tur 7 O; 23 Aralık 2026, Cloudflare çıkışı, istek başına tek GET/POST).
//
// - `olculen/mevzuat-gov-ara.json`: `ara` yanıtının tamamı («Türk Borçlar Kanunu», tür 1, uzunluk 10).
// - `olculen/rg-fihrist-20261218.htm`: 18 Aralık 2026 fihristinden altı kalem bağlantısı ve bir ilan bağlantısı, özgün windows-1254 baytlarıyla. Kişi adı yoktur.
//
// - `olculen/mevzuat-gov-metin-6698.htm`, `olculen/rg-kalem-20261218-1.htm`: iki metin sayfasının başı (ilk iki madde; stil ve yorum blokları çıkarıldı).
//
// Kanaryanın beklediği alanlar da burada sınanır: manifestlerdeki `elle_dogrulandi` bu iki kayda dayanır.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { rgBolumBaslari } from "../../../src/araclar/resmi-gazete";
import { fihrist, kalemGetir, kanaryaAlanlari as rgAlanlari } from "../../../src/kaynak/adaptorler/resmi-gazete";
import { ara, kanaryaAlanlari as govAlanlari, metinGetir } from "../../../src/kaynak/adaptorler/mevzuat-gov";
import type { Belge, MevzuatKunye, RGKalemi } from "../../../src/kaynak/ortak";
import { alanDoluMu, kanaryaSonucu } from "../../../src/kanarya-sonucu";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import type { KaynakIstemcisi } from "../../../src/kaynak/istemci";
import { DEPO_KOKU, istemciYap } from "../yardimci";

const oku = (ad: string): Uint8Array<ArrayBuffer> => new Uint8Array(readFileSync(join(DEPO_KOKU, "gateway", "test", "kaynak", "olculen", ad)));
const yanit = (ad: string, tur: string): Response => new Response(oku(ad), { status: 200, headers: { "content-type": tur } });
const bosAlanlar = (kayit: object, alanlar: readonly string[]): string[] => alanlar.filter((a) => !alanDoluMu((kayit as Record<string, unknown>)[a]));

const KALEM_URL = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm";
const govMetin = (y: Response, tur = 1) => metinGetir(istemciYap("mevzuat_gov", [y]).istemci, { tur, no: "6698", tertip: "5" });
const kalem = (y: Response, url = KALEM_URL) => kalemGetir(istemciYap("resmi_gazete", [y]).istemci, { url }) as Promise<Belge>;
const sayfa = (govde: string, tur = "text/html; charset=utf-8"): Response => new Response(govde, { status: 200, headers: { "content-type": tur } });
const sebebi = async (soz: Promise<unknown>): Promise<string> => soz.then(() => "metin döndü", (e: unknown) => (e instanceof AdaptorHatasi ? e.sebep : String(e)));

/** Bilinen engel cümlesi (F5) ve cümlesi tanınmayan engel sayfası. */
const TANINAN_ENGEL = "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Please consult with your administrator.<br>Your support ID is: 1234567890</body></html>";
const TANINMAYAN_ENGEL = "<html><head><title>Bilgi</title></head><body><p>İşleminiz güvenlik nedeniyle durduruldu.</p><p>Referans: 1234567890</p></body></html>";

describe("200 kodlu engel sayfası metin sayılmaz (Tur 7 O, I-1)", () => {
  test("gerçek kanun ve kalem sayfası yanlış alarm vermez", async () => {
    const m = await govMetin(yanit("mevzuat-gov-metin-6698.htm", "text/html"));
    expect(m.metin).toMatch(/^[\s\S]*MADDE 1-[\s\S]*MADDE 2-/u);
    const k = await kalem(yanit("rg-kalem-20261218-1.htm", "text/html"));
    expect(k.metin).toMatch(/Resmî Gazete[\s\S]*Sayı : 33464[\s\S]*MADDE 1-/u);
  });

  test.each([["bilinen cümle", TANINAN_ENGEL, "insan_dogrulamasi"], ["tanınmayan cümle", TANINMAYAN_ENGEL, "ayristirma_kaymasi"]])("%s: kanun metni ve kalem metni hata verir", async (_ad, govde, sebep) => {
    expect(await sebebi(govMetin(sayfa(govde)))).toBe(sebep);
    expect(await sebebi(kalem(sayfa(govde)))).toBe(sebep);
  });

  test("fihrist ve arama: engel sayfası sonuç sayılmaz", async () => {
    for (const [govde, sebepler] of [[TANINAN_ENGEL, ["insan_dogrulamasi"]], [TANINMAYAN_ENGEL, ["ayristirma", "ayristirma_kaymasi"]]] as const) {
      expect(sebepler).toContain(await sebebi(fihrist(istemciYap("resmi_gazete", [sayfa(govde)]).istemci, { gun: "2026-12-18" })));
      expect(sebepler).toContain(await sebebi(ara(istemciYap("mevzuat_gov", [sayfa(govde)]).istemci, { ifade: "Türk Borçlar Kanunu", tur: 1, boyut: 3 })));
    }
  });

  test("PDF kaleminin yerine gelen HTML metin sayılmaz", async () => {
    const url = KALEM_URL.replace("-1.htm", "-12.pdf");
    expect(await sebebi(kalem(sayfa(TANINAN_ENGEL), url))).toBe("insan_dogrulamasi");
    expect(await sebebi(kalem(sayfa(TANINMAYAN_ENGEL, "application/pdf"), url))).toBe("pdf_donusturulemedi");
  });

  test("kanun dışı tür: kısa ve maddesiz sayfa reddedilir; uzun maddesiz tebliğ ve kısa maddeli yönetmelik metindir (düzeltme 2, Y-1)", async () => {
    for (const tur of [2, 4, 7, 9, 21]) expect(await sebebi(govMetin(sayfa(TANINMAYAN_ENGEL), tur)), String(tur)).toBe("ayristirma_kaymasi");
    // Bedeli: 1000 karakterden kısa ve maddesiz GERÇEK bir tebliğ de reddedilir (engel sayfasından ayırt edilemez); yanlış metin yerine «erişilemedi» ve nedeni döner.
    await expect(govMetin(sayfa("<p>Tebliğin amacı açıklamaktır.</p>"), 9)).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "maddesiz_kisa_metin" });
    expect(await sebebi(govMetin(sayfa(`<p>${"a".repeat(999)}</p>`), 9))).toBe("ayristirma_kaymasi");
    expect(await sebebi(govMetin(sayfa(`<p>${"a".repeat(1000)}</p>`), 9))).toBe("metin döndü");
    expect(await sebebi(govMetin(sayfa("<p>YÖNETMELİK</p><p>MADDE 1 – Hüküm.</p>"), 7))).toBe("metin döndü");
    await expect(govMetin(sayfa(`<p>${"a".repeat(5000)}</p>`), 1)).rejects.toMatchObject({ ayrinti: "maddesiz_kanun" }); // kanunda uzunluğa bakılmaz
  });

  test("tek maddeli kanun ve «Resmî Gazete» satırı olmayan eski kalem reddedilmez", async () => {
    for (const bas of ["Tek madde –", "Geçici Madde 1 –", "Madde 1 –", "MADDE 1-"]) expect(await sebebi(govMetin(sayfa(`<p>ESKİ KANUN</p><p>${bas} Hüküm.</p>`))), bas).toBe("metin döndü");
    expect(await sebebi(kalem(sayfa(`<p>TEBLİĞ</p><p>${"Eski sayının uzun metni. ".repeat(60)}</p>`)))).toBe("metin döndü");
    expect(await sebebi(kalem(sayfa("<p>T.C. RESMÎ GAZETE</p><p>Kısa ilan.</p>")))).toBe("metin döndü");
  });
});

describe("yönlendirme izlenmez: bir çağrı tek HTTP isteğidir (Tur 7 O, düzeltme 1, M-3)", () => {
  test.each([
    ["fihrist", "resmi_gazete", (i: KaynakIstemcisi) => fihrist(i, { gun: "2026-12-18" })],
    ["kalem_getir htm", "resmi_gazete", (i: KaynakIstemcisi) => kalemGetir(i, { url: KALEM_URL })],
    ["kalem_getir pdf", "resmi_gazete", (i: KaynakIstemcisi) => kalemGetir(i, { url: KALEM_URL.replace("-1.htm", "-12.pdf") })],
    ["ara", "mevzuat_gov", (i: KaynakIstemcisi) => ara(i, { ifade: "Türk Borçlar Kanunu", tur: 1, boyut: 3 })],
    ["metin", "mevzuat_gov", (i: KaynakIstemcisi) => metinGetir(i, { tur: 1, no: "6698", tertip: "5" })],
  ] as const)("%s", async (_ad, kaynak, cagir) => {
    const { istemci, ag } = istemciYap(kaynak, () => new Response(null, { status: 302, headers: { location: "/baska-sayfa" } })); // aynı, izinli host
    expect(await sebebi(cagir(istemci))).toBe("ayristirma");
    expect(ag.istekler).toHaveLength(1);
  });
});

describe("mevzuat.gov.tr araması (gerçek yanıt)", () => {
  const cagir = () => ara(istemciYap("mevzuat_gov", [yanit("mevzuat-gov-ara.json", "application/json; charset=utf-8")]).istemci, { ifade: "Türk Borçlar Kanunu", tur: 1, boyut: 10 });

  test("iki kanun da künyelenir: ad vurgusuz, tertip 5, RG tarihi ve sayısı, tr:// adresi", async () => {
    const s = await cagir();
    expect(s.uyarilar).toEqual([]);
    expect(s.toplam).toBe(2);
    expect((s.ogeler as MevzuatKunye[]).map((k) => [k.mevzuat_no, k.ad, k.tertip, k.rg_tarihi, k.rg_sayisi, k.tr_uri, k.kimlik])).toEqual([
      ["6101", "TÜRK BORÇLAR KANUNUNUN YÜRÜRLÜĞÜ VE UYGULAMA ŞEKLİ HAKKINDA KANUN", "5", "2011-02-04", "27836", "tr://kanun/6101", "mevzuat_gov:1.5.6101"],
      ["6098", "TÜRK BORÇLAR KANUNU", "5", "2011-02-04", "27836", "tr://kanun/6098", "mevzuat_gov:1.5.6098"],
    ]);
  });

  test("kanaryanın beklediği her alan iki kayıtta da dolu", async () => {
    const { ogeler } = await cagir();
    expect(ogeler).toHaveLength(2);
    for (const k of ogeler) expect(bosAlanlar(k, govAlanlari({}))).toEqual([]);
  });
});

test("gerçek kalem metni bölünürse her bölüm satır başında başlar ve bütçeyi aşmaz", async () => {
  const { metin } = await kalem(yanit("rg-kalem-20261218-1.htm", "text/html"));
  const butce = 250; // kayıt kısa: gerçek bütçe (28.000 karakter) onu bölmezdi
  const baslar = rgBolumBaslari(metin, butce);
  expect(baslar.length).toBeGreaterThan(2);
  for (const [i, bas] of baslar.entries()) {
    if (i > 0) expect(metin[bas - 1], metin.slice(bas - 20, bas + 20)).toBe("\n");
    expect((baslar[i + 1] ?? metin.trimEnd().length) - bas).toBeLessThanOrEqual(butce);
  }
});

describe("Resmî Gazete fihristi (gerçek yanıt)", () => {
  const cagir = () => fihrist(istemciYap("resmi_gazete", [yanit("rg-fihrist-20261218.htm", "text/html")]).istemci, { gun: "2026-12-18" });

  test("PDF olarak yayımlanan kalemler (kurul ve yargı kararları) de listede; başlığın önündeki çizgi atılır; ilan kalem değildir", async () => {
    const s = await cagir();
    expect(s.uyarilar).toEqual([]);
    expect((s.ogeler as RGKalemi[]).map((k) => [k.sira, k.bicim, k.baslik])).toEqual([
      [0, "pdf", "Resmî Gazete 2026-12-18 PDF"],
      [1, "htm", "Defterdarlıkların Kuruluş ve Görev Yönetmeliği"],
      [2, "htm", "Tahıl Tohumu Sertifikasyonu ve Pazarlaması Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
      [11, "htm", "7381 Sayılı Nükleer Düzenleme Kanununun 25 inci Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezalarına İlişkin Tebliğ"],
      [12, "pdf", "Tasarruf Mevduatı Sigorta Fonu Fon Kurulunun 03/12/2026 Tarihli ve 2026/880 Sayılı Kararı"],
      [13, "pdf", "Yargıtay 9. Hukuk Dairesine Ait Kararlar"],
    ]);
    const kurul = (s.ogeler as RGKalemi[])[4]!;
    expect([kurul.url, kurul.kimlik, kurul.tr_uri]).toEqual(["https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-12.pdf", "rg:20261218-12", "tr://rg/2026-12-18/12"]);
  });

  test.each(["20261218-2.html", "20261218-2.docx", "20261218-2-1.htm", "20261218_2.htm"])("bir kalemin adı tanınmayan biçime dönerse (%s) eksik olduğu söylenir, kanarya da bozuk sayar", async (yeniAd) => {
    const govde = Buffer.from(oku("rg-fihrist-20261218.htm")).toString("latin1").replace('"20261218-2.htm"', `"${yeniAd}"`);
    const s = await fihrist(istemciYap("resmi_gazete", [new Response(Buffer.from(govde, "latin1"), { headers: { "content-type": "text/html" } })]).istemci, { gun: "2026-12-18" });
    expect([s.toplam, s.uyarilar, s.okunamayan_satir, s.okunamayan_adlar]).toEqual([5, ["ayristirma_kaymasi_olasi"], 1, [yeniAd]]);
    expect(kanaryaSonucu("resmi_gazete", 2, { tamam: true, veri: s }, Date.UTC(2026, 11, 18, 6), rgAlanlari({})).durum).toBe("bozuk");
  });

  test("kanaryanın beklediği her alan her kalemde dolu", async () => {
    for (const k of (await cagir()).ogeler) expect(bosAlanlar(k, rgAlanlari({}))).toEqual([]);
  });
});
