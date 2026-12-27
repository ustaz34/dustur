// kural-dogrula (Task 5) testleri. Ağ YOK: tohum bellekte kurulan sahte satırlardır (`tohumDizini`), kapı ya sahte istemci + sahte saattir ya da 127.0.0.1'de
// koşan gerçek SDK sunucusudur. Kaynak sitelere ve Hugging Face'e hiçbir istek yapılmaz.
//
// Betikler `.mjs`'tir ve tip bildirimi yoktur; dinamik `import(url)` ile (tip: any) yüklenir.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { gercekMevzuatGetir } from "./kapi-ortak";
import { geciciDizin, geciciTemizle, GATEWAY } from "./yardimci";

const betikUrl = (ad: string): string => pathToFileURL(join(GATEWAY, "scripts", ...ad.split("/"))).href;
const betik: any = await import(/* @vite-ignore */ betikUrl("kural-dogrula.mjs"));
const tohum: any = await import(/* @vite-ignore */ betikUrl("kural-dogrula/tohum.mjs"));
const dogrulama: any = await import(/* @vite-ignore */ betikUrl("kural-dogrula/dogrulama.mjs"));
const kapi: any = await import(/* @vite-ignore */ betikUrl("kural-dogrula/kapi.mjs"));
const yaml_yama: any = await import(/* @vite-ignore */ betikUrl("kural-dogrula/yaml-yama.mjs"));
const gateway: any = await (await import(/* @vite-ignore */ betikUrl("kural-dogrula/gateway.mjs"))).gatewayIslevleri();

afterEach(geciciTemizle);

// --- sahte tohum ----------------------------------------------------------------------------------------------------------
// Uydurma "9999 sayılı" kanun: gerçek hukuki içerik iddiası yok.

const MADDE_3 = [
  "MADDE 3- (1) Deneme Kanunu kapsamındaki veri sorumluları, işlemeye başlamadan önce sicile kaydolur.",
  "(2) (Değişik: 1/1/2020-9998/1 md.) Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir. Bildirim yazılı yapılır.",
  "a) Yazılı bildirim imzalıdır,",
  "b) Bildirimin bir örneği saklanır.",
  "(3) Kayıt süresi on beş gündür.",
].join("\n");
const MADDE_4A = "MADDE 4/A- Eşik, yirmi beş çalışanı ve 1.000 lirayı aşan işyerleri için geçerlidir. Bir yıl içinde bildirilir.";
const ESKI_MADDE = "Madde 7 – Numarasız fıkralı eski metin. Süre otuz gündür.\nİkinci fıkra: kayıt tutulur.";

const satir = (tur: string, no: string, madde: string, metin: string, id = "1") => ({ mevzuat_id: id, tur, mevzuat_no: no, madde_no: madde, metin });
const SATIRLAR = [
  satir("KANUN", "9999", "3", MADDE_3),
  satir("KANUN", "9999", "4/A", MADDE_4A),
  satir("KANUN", "9999", "7", ESKI_MADDE),
  satir("KANUN", "9999", "ek 1", "Ek madde: adreslenemez."),
  satir("KANUN", "7777", "1", "MADDE 1- (1) Birinci metin.", "10"),
  satir("KANUN", "7777", "1", "MADDE 1- (1) Tamamen başka ikinci metin.", "11"), // aynı (tür, no, madde), farklı metin: belirsiz
  satir("KHK", "888", "2", "MADDE 2- (1) Kararname metni: otuz gün içinde başvurulur."),
  satir("CB_KARARNAME", "4", "5", "MADDE 5- (1) Cumhurbaşkanlığı kararname metni: yedi gün içinde yanıt verilir."),
];
const sahteTohum = async () => tohum.tohumDizini(SATIRLAR);

// --- yardımcılar -----------------------------------------------------------------------------------------------------------

const BUGUN = "2026-12-20";
/** Tohumun görüntü tarihi (`TOHUM.goruntuTarihi`): tohumdan doğrulanan/yenilenen hiçbir dayanağın `dogrulama_tarihi`'si bugünü değil bunu taşır (N-I1: kanıt tarihi). */
const TOHUM_KANIT = "2026-12-15";
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const normal = (s: string): string => gateway.normalMetin(s);

type KuralSecenek = {
  kimlik?: string;
  durum?: string;
  trUri?: string;
  alinti?: string;
  parametreler?: string; // YAML metni (örn. "[]" ya da çok satırlı liste)
  ekDayanak?: string; // ikinci dayanak blok metni
  sha?: string;
  tarih?: string;
  kaynak?: string;
  istisnalar?: string; // dosya sonuna eklenen `istisnalar:` bloğu (bkz. `istisnaBlogu`)
};

/** Yorum, katlanmış blok (`>`) ve satır içi yorum içeren örnek kural dosyası. */
function kuralMetni(o: KuralSecenek = {}): string {
  const durum = o.durum ?? "taslak";
  const dolu = durum !== "taslak";
  return `# TEST KURALI: yorum satırı korunmalı
kimlik: ${o.kimlik ?? "kvkk.test.deneme"}
surum: 3   # satır içi yorum
baslik: "[TEST] Deneme"
alan: kvkk
tetik:
  tum:
    - kisisel_veri: true   # tetik yorumu
    - { alan: sunucu_ulkeleri, icinde: [US, CN] }
yukumluluk: >
  TEST: birinci satır,
  ikinci satır (katlanmış blok).
parametreler: ${o.parametreler ?? "[]"}
dayanaklar:
  - tr_uri: ${o.trUri ?? "tr://kanun/9999/m3/f2"}
    alinti: "${o.alinti ?? "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir."}"
    metin_sha256: ${dolu ? `"${o.sha ?? "0".repeat(64)}"` : "null"}
    dogrulama_tarihi: ${dolu ? (o.tarih ?? "2026-01-01") : "null"}
    dogrulama_kaynagi: ${dolu ? (o.kaynak ?? "arsiv_tohum") : "null"}${o.ekDayanak ?? ""}
durum: ${durum}   # durum yorumu
ilgili: []
veri_yeri_etkisi: null
lisans_gerektirir: false
celiski_taramasi: yapilmadi
celiski_notu: null
${o.istisnalar ?? ""}`;
}

/** Tek istisnalı `istisnalar:` bloğu; damga alanları `sha` verilmedikçe `null` (taslak). */
function istisnaBlogu(trUri: string, alinti: string, damga?: { sha: string; tarih?: string; kaynak?: string }): string {
  return `istisnalar:   # istisna yorumu
  - dayanak:
      tr_uri: ${trUri}
      alinti: "${alinti}"
      metin_sha256: ${damga === undefined ? "null" : `"${damga.sha}"`}
      dogrulama_tarihi: ${damga === undefined ? "null" : (damga.tarih ?? "2026-01-01")}
      dogrulama_kaynagi: ${damga === undefined ? "null" : (damga.kaynak ?? "arsiv_tohum")}
    ozet: "TEST: istisnanın kısa özeti"
`;
}

const ekDayanak = (trUri: string, alinti: string) => `
  - tr_uri: ${trUri}
    alinti: "${alinti}"
    metin_sha256: null
    dogrulama_tarihi: null
    dogrulama_kaynagi: null`;

function dosyaYaz(dizin: string, ad: string, icerik: string): string {
  const yol = join(dizin, ad);
  writeFileSync(yol, icerik, "utf8");
  return yol;
}

function kos(argv: string[], ek: Record<string, unknown> = {}) {
  const cikti = { yaz: [] as string[], hata: [] as string[] };
  const sonuc = betik.main(argv, {
    ortam: {},
    cikti: { yaz: (s: string) => cikti.yaz.push(s), hata: (s: string) => cikti.hata.push(s) },
    tohumYukle: sahteTohum,
    bugun: () => BUGUN,
    ...ek,
  }) as Promise<number>;
  return sonuc.then((kod) => ({ kod, yaz: cikti.yaz, hata: cikti.hata, hepsi: [...cikti.yaz, ...cikti.hata].join("\n") }));
}

const oku = (yol: string) => readFileSync(yol, "utf8");
const satirlar = (s: string) => s.split("\n");

// --- 1. tohum ---------------------------------------------------------------------------------------------------------------

describe("kural-dogrula: tohum", () => {
  test("tohumda_bulunan_alinti_dogrulanir", async () => {
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kuralMetni());
    const r = await kos([yol]);
    expect(r.kod).toBe(0);
    const yeni = oku(yol);
    const beklenenSha = sha256(normal(MADDE_3));
    expect(yeni).toContain(`metin_sha256: "${beklenenSha}"`);
    expect(yeni).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`); // tohum donuk görüntüdür: tarih bugünü değil görüntü tarihini taşır (N-I1)
    expect(yeni).toContain("dogrulama_kaynagi: arsiv_tohum");
    expect(yeni).toContain("durum: kaynak_dogrulandi   # durum yorumu");
    expect(r.yaz.join("\n")).toContain("kvkk.test.deneme: DOĞRULANDI");
    // sha madde metninin normalleştirilmiş hâlinin parmak izidir (fıkra değil)
    expect(beklenenSha).not.toBe(sha256(normal("(2) Sözleşme")));
  });

  test("madde_duzeyi_adres_ve_harfli_madde_ve_khk_cbk", async () => {
    const d = geciciDizin();
    const a = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/9999/m4-a", alinti: "Eşik, yirmi beş çalışanı ve 1.000 lirayı aşan işyerleri için geçerlidir." }));
    const b = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", trUri: "tr://khk/888/m2", alinti: "Kararname metni: otuz gün içinde başvurulur." }));
    const c = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", trUri: "tr://cbk/4/m5", alinti: "Cumhurbaşkanlığı kararname metni: yedi gün içinde yanıt verilir." }));
    const r = await kos([a, b, c]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(oku(a)).toContain(`"${sha256(normal(MADDE_4A))}"`);
  });

  test("dizin_verilirse_yalniz_yaml_dosyalari_ve_sozluk_dizinleri_atlanir: siniflandirma/, kart/ ve saklama/ kural değildir; atlandıkları bir satırla söylenir", async () => {
    const d = geciciDizin();
    for (const ad of ["kvkk", "siniflandirma", "kart", "saklama"]) mkdirSync(join(d, ad));
    dosyaYaz(join(d, "kvkk"), "kvkk.test.deneme.yaml", kuralMetni());
    dosyaYaz(join(d, "kvkk"), "kvkk.test.deneme.inceleme.md", "# not\n");
    dosyaYaz(join(d, "siniflandirma"), "sutunlar.yaml", "kimlik: yok\n");
    dosyaYaz(join(d, "kart"), "sorular.yaml", "sorular: {}\n");
    dosyaYaz(join(d, "saklama"), "kayitlar.yaml", "kayitlar: []\n");
    const r = await kos([d]);
    expect(r.kod).toBe(0);
    expect(r.yaz.join("\n")).toContain("Özet: 1 kural");
    expect(r.yaz.filter((s) => s.startsWith("atlandı:"))).toEqual(["atlandı: kart/, saklama/, siniflandirma/ (kural değil, sözlük; içeriğini derleyici denetler: npm run kurallar)"]);
    expect((await kos([join(d, "kvkk")])).yaz.join("\n")).not.toContain("atlandı:");
  });

  test("tohum_adreslenemeyen_ve_olmayan_maddeler", () => {
    const dizin = tohum.tohumDizini(SATIRLAR);
    const al = (u: string) => tohum.tohumMetni(dizin, gateway.ayristir(u));
    expect(al("tr://kanun/9999/m4-a").durum).toBe("bulundu"); // 4-a ↔ 4/A
    expect(al("tr://kanun/9999/m3/f2/b-a").durum).toBe("bulundu"); // fıkra ve bent madde metnini değiştirmez
    expect(al("tr://kanun/9999").durum).toBe("yok"); // madde numarasız
    expect(al("tr://kanun/9999/m99").durum).toBe("yok");
    expect(al("tr://kanun/1234/m1").durum).toBe("yok");
    expect(al("tr://yonetmelik/1234/m1").durum).toBe("yok"); // tohumda yönetmelik yok
    expect(al("tr://kanun/7777/m1").durum).toBe("belirsiz"); // aynı adrese iki farklı metin
    expect(tohum.tohumdaAranir(gateway.ayristir("tr://yonetmelik/1234/m1"))).toBe(false);
    expect(tohum.tohumdaAranir(gateway.ayristir("tr://kanun/9999"))).toBe(false);
  });

  test("belirsiz_madde_kapi_yoksa_basarisiz", async () => {
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kuralMetni({ trUri: "tr://kanun/7777/m1", alinti: "Birinci metin ve devamı gelir burada." }));
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("tohum_belirsiz_kapi_yok");
    expect(oku(yol)).toBe(kuralMetni({ trUri: "tr://kanun/7777/m1", alinti: "Birinci metin ve devamı gelir burada." }));
  });

  test("ozdes_kayitlar_belirsizlik_sayilmaz", () => {
    const dizin = tohum.tohumDizini([satir("KANUN", "5", "1", "MADDE 1- aynı", "1"), satir("KANUN", "5", "1", "MADDE 1- aynı", "1")]);
    expect(tohum.tohumMetni(dizin, gateway.ayristir("tr://kanun/5/m1")).durum).toBe("bulundu");
  });
});

// --- 2. alıntı ve parametre --------------------------------------------------------------------------------------------------

describe("kural-dogrula: alıntı ve parametre", () => {
  test("parametre_alintida_yoksa_taslak_kalir", async () => {
    const kaynak = kuralMetni({ parametreler: "\n  - { ad: bildirim_suresi, deger: 10, birim: is_gunu, olcum_baslangici: sozlesme_imza_tarihi }" });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(oku(yol)).toBe(kaynak); // bayt bayt aynı
    expect(r.hepsi).toContain("kvkk.test.deneme");
    expect(r.hepsi).toContain("parametreler[0]: parametre_alintida_yok");
    expect(r.hepsi).not.toContain("beş iş günü"); // alıntı metni yazılmaz
    expect(r.hepsi).not.toContain("Sözleşme");
  });

  test("alinti_maddede_yoksa_taslak_kalir_ve_metin_yazilmaz", async () => {
    const kaynak = kuralMetni({ alinti: "Bu cümle maddede hiçbir yerde geçmemektedir elbette." });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(oku(yol)).toBe(kaynak);
    expect(r.hata.join("\n")).toContain("dayanaklar[0]: alinti_bulunamadi");
    expect(r.hepsi).not.toContain("geçmemektedir");
  });

  test("alinti_belirtec_sinirinda_eslesir_kelime_ortasindan_degil", async () => {
    // "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuru" (kelime ortasında kesik) maddede alt dizge olarak geçer ama belirteç dizisi değildir
    const kaynak = kuralMetni({ alinti: "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuru" });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("alinti_bulunamadi");
  });

  test("alinti_300_asiyor_ve_cok_kisa", async () => {
    const uzun = "beş iş günü ".repeat(30);
    const d = geciciDizin();
    const a = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", alinti: uzun }));
    const b = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", alinti: "beş iş" }));
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("alinti_300_asiyor");
    expect(r.hata.join("\n")).toContain("alinti_cok_kisa");
  });

  test("yaziyla_sayi_eslesir", async () => {
    const d = geciciDizin();
    // beş ↔ 5 ve "yirmi beş" ↔ 25 (yazıyla) ve 1.000 ↔ 1000 (rakamla)
    const a = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", parametreler: "\n  - { ad: s, deger: 5, birim: is_gunu, olcum_baslangici: null }" }));
    const b = dosyaYaz(
      d,
      "b.yaml",
      kuralMetni({
        kimlik: "kvkk.test.b",
        trUri: "tr://kanun/9999/m4-a",
        alinti: "Eşik, yirmi beş çalışanı ve 1.000 lirayı aşan işyerleri için geçerlidir.",
        parametreler: "\n  - { ad: calisan, deger: 25, birim: kisi, olcum_baslangici: null }\n  - { ad: lira, deger: 1000, birim: tl, olcum_baslangici: null }",
      }),
    );
    const r = await kos([a, b]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
  });

  test("sayi_eslesmesi_birimleri_ve_sinirlari", () => {
    const n = (q: string) => normal(q);
    const var_ = (deger: unknown, ...alintilar: string[]) =>
      dogrulama.parametreAlintida(
        deger,
        alintilar.map((ham) => ({ ham, normal: n(ham) })),
        gateway.normalMetin,
      );
    // yazıyla sayı sözlüğü 1–100
    expect([1, 5, 10, 11, 20, 25, 49, 50, 70, 99, 100].map((x) => dogrulama.sayiYazisi(x))).toEqual(["bir", "beş", "on", "on bir", "yirmi", "yirmi beş", "kırk dokuz", "elli", "yetmiş", "doksan dokuz", "yüz"]);
    expect(dogrulama.sayiYazisi(0)).toBeNull();
    expect(dogrulama.sayiYazisi(101)).toBeNull();
    expect(dogrulama.sayiYazisi(2.5)).toBeNull();
    for (let i = 1; i <= 100; i++) expect(var_(i, `süre ${dogrulama.sayiYazisi(i)} gündür`)).toBe("var");
    // rakam ve yazı
    expect(var_(5, "süre 5 gündür")).toBe("var");
    expect(var_(5, "süre beş (5) gündür")).toBe("var");
    expect(var_(30, "otuz gün")).toBe("var");
    // yanlış eşleşmeler
    expect(var_(5, "süre 15 gündür")).toBe("yok"); // 15 içindeki 5
    expect(var_(5, "süre on beş gündür")).toBe("yok"); // on beş ≠ beş
    expect(var_(7, "süre sekiz gündür")).toBe("yok");
    // yazıyla bileşik sayının parçası kanıt değildir
    expect(var_(5, "yirmi beş gün")).toBe("yok");
    expect(var_(20, "yirmi beş gün")).toBe("yok");
    expect(var_(25, "yirmi beş gün")).toBe("var");
    expect(var_(5, "beş yüz lira")).toBe("yok");
    expect(var_(5, "beş bin lira")).toBe("yok");
    expect(var_(100, "yüz elli gün")).toBe("yok");
    expect(var_(50, "iki yüz elli gün")).toBe("yok");
    expect(var_(100, "yüz gün")).toBe("var");
    expect(var_(1, "on bir gün")).toBe("yok");
    expect(var_(10, "on bir gün")).toBe("yok");
    // rakam başka bir sayının parçası değildir: tarih, ondalık, bin ayraçlı; madde/fıkra göndermeleri süre değildir
    expect(var_(2, "2/3/2024 tarihinden")).toBe("yok");
    expect(var_(1, "1,5 kat")).toBe("yok");
    expect(var_(5, "1,5 kat")).toBe("yok");
    expect(var_(5, "5.000 lira")).toBe("yok");
    expect(var_(5, "beş (5) iş günü")).toBe("var"); // sözcüğün ardındaki parantezli rakam sayının kendisidir
    expect(var_(5, "iş günüdür: 5.")).toBe("var");
    expect(var_(5, "5, 6 ve 7")).toBe("var");
    expect(var_(5, "5 inci ve 6 ncı maddelerde belirtilen şartlar")).toBe("yok");
    expect(var_(6, "5 inci ve 6 ncı maddelerde belirtilen şartlar")).toBe("yok");
    expect(var_(5, "5'inci maddeye göre beş iş günü")).toBe("var");
    expect(var_(5, "madde 5/A uyarınca")).toBe("yok");
    expect(var_(6698, "6698 sayılı Kanun uyarınca")).toBe("yok");
    // bin ayraçlı ve ondalık
    expect(var_(1000, "1.000 lira")).toBe("var");
    expect(var_(1000, "1000 lira")).toBe("var");
    expect(var_(1000000, "1.000.000 lira")).toBe("var");
    expect(var_(0.5, "0,5 oranında")).toBe("var");
    // aralık dışı sayılar yalnız rakamla
    expect(var_(150, "yüz elli gün")).toBe("yok");
    expect(var_(150, "150 gün")).toBe("var");
    // `bir` yalnız ölçü sözcüğüyle 1'in kanıtıdır
    expect(var_(1, "bir sicil tutulur")).toBe("yok");
    expect(var_(1, "bir yıl içinde")).toBe("var");
    expect(var_(1, "bir yıldan az")).toBe("var");
    expect(var_(1, "bir iş günü")).toBe("var");
    expect(var_(1, "1 gün")).toBe("var");
    // alıntılar birleştirilmez: değer iki ayrı alıntıdan birinde tam geçmeli
    expect(var_(25, "yirmi", "beş gün")).toBe("yok");
    expect(var_(25, "yirmi beş gün", "başka")).toBe("var");
    // dizge değerler belirteç dizisi olarak aranır
    expect(var_("yazılı", "Bildirim yazılı yapılır")).toBe("var");
    expect(var_("sözlü", "Bildirim yazılı yapılır")).toBe("yok");
    expect(var_("is_gunu", "beş iş günü")).toBe("yok");
    expect(var_("", "beş iş günü")).toBe("gecersiz");
    // mantıksal değer metinde aranamaz; geçersiz türler
    expect(var_(true, "beş iş günü")).toBe("atlandi");
    expect(var_(-3, "3 gün")).toBe("gecersiz");
    expect(var_(null, "3 gün")).toBe("gecersiz");
  });

  test("mantiksal_parametre_atlanir_ve_bilgi_yazilir", async () => {
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kuralMetni({ parametreler: "\n  - { ad: kayit_zorunlu, deger: true, birim: null, olcum_baslangici: null }" }));
    const r = await kos([yol]);
    expect(r.kod).toBe(0);
    expect(r.yaz.join("\n")).toContain("parametreler[0]: mantiksal_deger_metinde_aranamaz");
  });

  test("fikra_atfi_denetlenir", async () => {
    const d = geciciDizin();
    const f2 = "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.";
    const baska = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/9999/m3/f3", alinti: f2 })); // 2. fıkrada, 3. fıkra denmiş
    const yok = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", trUri: "tr://kanun/9999/m3/f9", alinti: f2 })); // 9. fıkra yok
    const bent = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", trUri: "tr://kanun/9999/m3/f2/b-b", alinti: "Bildirimin bir örneği saklanır." })); // bentler fıkraya dahil
    const ilk = dosyaYaz(d, "d.yaml", kuralMetni({ kimlik: "kvkk.test.d", trUri: "tr://kanun/9999/m3/f1", alinti: "Deneme Kanunu kapsamındaki veri sorumluları, işlemeye başlamadan önce sicile kaydolur." })); // başlıkla aynı satırdaki (1)
    const eski = dosyaYaz(d, "e.yaml", kuralMetni({ kimlik: "kvkk.test.e", trUri: "tr://kanun/9999/m7/f2", alinti: "Numarasız fıkralı eski metin. Süre otuz gündür." })); // numarasız metin: madde düzeyinde aranır
    const r = await kos([baska, yok, bent, ilk, eski]);
    const hata = r.hata.join("\n");
    expect(hata).toContain("kvkk.test.a: BAŞARISIZ (taslak kalır) — dayanaklar[0]: alinti_baska_fikrada");
    expect(hata).toContain("kvkk.test.b: BAŞARISIZ (taslak kalır) — dayanaklar[0]: fikra_bulunamadi");
    expect(hata).not.toContain("kvkk.test.c");
    expect(hata).not.toContain("kvkk.test.d");
    expect(hata).not.toContain("kvkk.test.e");
    // numaralı fıkrası olmayan metinde fıkra daraltılamadı: bilgi satırı (yalnız o kural için)
    expect(r.yaz.join("\n")).toContain("kvkk.test.e: bilgi dayanaklar[0]: fikra_daraltilamadi");
    expect(r.yaz.join("\n")).not.toContain("kvkk.test.c: bilgi dayanaklar[0]: fikra_daraltilamadi");
    expect(r.yaz.join("\n")).not.toContain("kvkk.test.d: bilgi dayanaklar[0]: fikra_daraltilamadi");
    expect(r.kod).toBe(1);
    expect(oku(bent)).toContain("durum: kaynak_dogrulandi");
    expect(oku(ilk)).toContain("durum: kaynak_dogrulandi");
    expect(oku(eski)).toContain("durum: kaynak_dogrulandi");
  });

  test("fikra_metni_bolme", () => {
    expect(dogrulama.fikraMetni(MADDE_3, 1).metin).toContain("sicile kaydolur");
    expect(dogrulama.fikraMetni(MADDE_3, 1).metin).not.toContain("Sözleşme");
    expect(dogrulama.fikraMetni(MADDE_3, 2).metin).toContain("Bildirimin bir örneği saklanır"); // bentler fıkraya aittir
    expect(dogrulama.fikraMetni(MADDE_3, 2).metin).not.toContain("Kayıt süresi");
    expect(dogrulama.fikraMetni(MADDE_3, 3).metin).toContain("Kayıt süresi");
    expect(dogrulama.fikraMetni(MADDE_3, 4).durum).toBe("yok");
    expect(dogrulama.fikraMetni(ESKI_MADDE, 1).durum).toBe("numarasiz");
    // metin içinde geçen "(1)" gönderme fıkra işareti değildir
    expect(dogrulama.fikraMetni("MADDE 1- (1) A.\n(2) B, (3) bendine göre.\n(3) C.", 3).metin).toBe("(3) C.");
  });

  test("bir_dayanak_basarisizsa_hicbiri_yazilmaz", async () => {
    const kaynak = kuralMetni({ ekDayanak: ekDayanak("tr://kanun/9999/m4-a", "Bu cümle o maddede hiç geçmemektedir elbette.") });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("dayanaklar[1]: alinti_bulunamadi");
    expect(oku(yol)).toBe(kaynak);
  });

  test("birden_cok_dayanak_ayri_sha_yazilir_parametre_herhangi_birinde", async () => {
    const yol = dosyaYaz(
      geciciDizin(),
      "kvkk.test.deneme.yaml",
      kuralMetni({
        parametreler: "\n  - { ad: s, deger: 25, birim: kisi, olcum_baslangici: null }", // yalnız ikinci alıntıda
        ekDayanak: ekDayanak("tr://kanun/9999/m4-a", "Eşik, yirmi beş çalışanı ve 1.000 lirayı aşan işyerleri için geçerlidir."),
      }),
    );
    const r = await kos([yol]);
    expect(r.hata).toEqual([]);
    const yeni = oku(yol);
    expect(yeni).toContain(`"${sha256(normal(MADDE_3))}"`);
    expect(yeni).toContain(`"${sha256(normal(MADDE_4A))}"`);
    expect(yeni.match(new RegExp(`dogrulama_tarihi: ${TOHUM_KANIT}`, "g"))).toHaveLength(2);
  });
});

// --- 3. taslak olmayan kurallar ----------------------------------------------------------------------------------------------

describe("kural-dogrula: taslak olmayan kurallar salt okunur", () => {
  test("parmak_izi_guncelse_degismedi_degilse_hata_ve_dosya_degismez", async () => {
    const d = geciciDizin();
    const dogru = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: sha256(normal(MADDE_3)) });
    const eski = kuralMetni({ kimlik: "kvkk.test.b", durum: "kaynak_dogrulandi", sha: sha256("eski metin") });
    const a = dosyaYaz(d, "a.yaml", dogru);
    const b = dosyaYaz(d, "b.yaml", eski);
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: DEĞİŞMEDİ (ajan_incelemeli");
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: metin_parmak_izi_farkli");
    expect(oku(a)).toBe(dogru);
    expect(oku(b)).toBe(eski);
  });
});

// --- 3b. son inceleme: terfi kilidi (R2 I-4) ve tarih yenileme `--yenile` (R2 M-2) --------------------------------------------------

// zaman aşımı: katalog derleyen/süreç başlatan testler tam koşuda (paralel dosyalar) 5 sn varsayılanını aşabilir
describe("kural-dogrula: terfi_kilidi (R2 I-4)", { timeout: 300_000 }, () => {
  test("kilitli_taslak_dayanagi_dogrulansa_bile_terfi_etmez_ve_dosyaya_dokunulmaz; kilitsiz_taslak_terfi_eder", async () => {
    const d = geciciDizin();
    const kilitsiz = kuralMetni({ kimlik: "kvkk.test.a" });
    const kilitli = kuralMetni({ kimlik: "kvkk.test.b" }).replace("durum: taslak   # durum yorumu\n", "durum: taslak   # durum yorumu\nterfi_kilidi: true\n");
    expect(kilitli).toContain("terfi_kilidi: true");
    const a = dosyaYaz(d, "a.yaml", kilitsiz);
    const b = dosyaYaz(d, "b.yaml", kilitli);
    const r = await kos([a, b]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(oku(a)).toContain("durum: kaynak_dogrulandi");
    // alıntısı tohumda BİREBİR bulunan kilitli kural bile taslak kalır; dosya bayt bayt aynıdır
    expect(oku(b)).toBe(kilitli);
    expect(r.yaz.join("\n")).toContain("kvkk.test.b: KİLİTLİ (terfi_kilidi: true; taslak kalır, sınanmadı)");
    expect(r.yaz.join("\n")).toContain("Özet: 2 kural: 1 doğrulandı, 0 değişmedi, 0 başarısız. 1 kural terfi kilitli (taslak kalır).");
    // ikinci çalıştırma da aynı: kilit kalıcı
    const r2 = await kos([b]);
    expect(r2.kod).toBe(0);
    expect(oku(b)).toBe(kilitli);
  });

  test("gercek_katalogdaki_taslaklar_kilitlidir_ve_kural_dogrula_hicbirini_terfi_ettirmez (tohum ağsız sahte; dosyalar geçici kopya)", async () => {
    const d = geciciDizin();
    const kok = join(GATEWAY, "..", "kurallar");
    const yollar: string[] = [];
    for (const alan of readdirSync(kok, { withFileTypes: true }).filter((e) => e.isDirectory() && !["siniflandirma", "kart"].includes(e.name))) {
      for (const ad of readdirSync(join(kok, alan.name)).filter((x) => x.endsWith(".yaml"))) {
        const metin = oku(join(kok, alan.name, ad));
        if (/^durum: taslak\s*$/m.test(metin)) yollar.push(dosyaYaz(d, ad, metin));
      }
    }
    expect(yollar).toHaveLength(8); // kaynak bekliyor
    const onceki = yollar.map(oku);
    const r = await kos(yollar);
    expect(r.kod).toBe(0);
    expect(yollar.map(oku)).toEqual(onceki); // hiçbiri değişmedi
    expect(r.yaz.filter((s) => s.includes("KİLİTLİ"))).toHaveLength(8);
    expect(r.yaz.join("\n")).toContain("8 kural terfi kilitli (taslak kalır).");
  });
});

describe("kural-dogrula --yenile: tazelik yenileme (R2 M-2)", { timeout: 300_000 }, () => {
  const ESKI_TARIH = "2026-05-01";
  const dogruSha = sha256(normal(MADDE_3));

  test("parmak_izi_ayniysa_yalniz_dogrulama_tarihi_bugune_cekilir_digerleri_bayt_bayt_ayni; seceneksiz_degismez", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: ESKI_TARIH });
    const yol = dosyaYaz(d, "a.yaml", kaynak);
    // seçeneksiz: salt okunur (eski davranış)
    const r0 = await kos([yol]);
    expect(r0.yaz.join("\n")).toContain("kvkk.test.a: DEĞİŞMEDİ");
    expect(oku(yol)).toBe(kaynak);
    // --yenile: yalnız tarih
    const r = await kos([yol, "--yenile"]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    // tohum donuk görüntüdür (N-I1): tarih bugüne değil tohum görüntü tarihine (kanıt tarihi) çekilir
    expect(r.yaz.join("\n")).toContain(`kvkk.test.a: YENİLENDİ (ajan_incelemeli; parmak izi aynı, dogrulama_tarihi → ${TOHUM_KANIT})`);
    expect(r.yaz.join("\n")).toContain("1 yenilendi");
    expect(oku(yol)).toBe(kaynak.replace(`dogrulama_tarihi: ${ESKI_TARIH}`, `dogrulama_tarihi: ${TOHUM_KANIT}`));
    // durum, sha, kaynak ve yorumlar aynı
    expect(oku(yol)).toContain("durum: ajan_incelemeli   # durum yorumu");
    expect(oku(yol)).toContain(`metin_sha256: "${dogruSha}"`);
    // ikinci çalıştırma: zaten güncel → değişmedi, dosya aynı
    const onceki = oku(yol);
    const r2 = await kos([yol, "--yenile"]);
    expect(r2.yaz.join("\n")).toContain("kvkk.test.a: DEĞİŞMEDİ");
    expect(r2.yaz.join("\n")).not.toContain("YENİLENDİ");
    expect(oku(yol)).toBe(onceki);
  });

  test("Kural-ozeti_degismez: yenileme verilmiş incelemeyi bozmaz (dogrulama_tarihi özete girmez)", async () => {
    const d = geciciDizin();
    const yol = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", durum: "kaynak_dogrulandi", sha: dogruSha, tarih: ESKI_TARIH }));
    const onceOzet = spawnSync(process.execPath, [join(GATEWAY, "scripts", "kurallar.mjs"), "--ozet", yol], { encoding: "utf-8" }).stdout.trim();
    await kos([yol, "--yenile"]);
    const sonraOzet = spawnSync(process.execPath, [join(GATEWAY, "scripts", "kurallar.mjs"), "--ozet", yol], { encoding: "utf-8" }).stdout.trim();
    expect(onceOzet).toMatch(/^[0-9a-f]{64}$/);
    expect(sonraOzet).toBe(onceOzet);
    expect(oku(yol)).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`);
  });

  test("parmak_izi_farkliysa_BASARISIZ_ve_dosya_degismez (--yenile incelenmiş kuralın izini sessizce yenilemez)", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.b", durum: "ajan_incelemeli", sha: sha256("eski metin"), tarih: ESKI_TARIH });
    const yol = dosyaYaz(d, "b.yaml", kaynak);
    const r = await kos([yol, "--yenile"]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: metin_parmak_izi_farkli");
    expect(oku(yol)).toBe(kaynak);
  });

  test("kayitli_kaynak_farkliysa_kismi_yenileme_yok: karşılaştırılamayan kuralın tarihi değişmez, bilgi satırı söyler", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.k", durum: "kaynak_dogrulandi", kaynak: "bedesten", sha: sha256("kapı metni"), tarih: ESKI_TARIH });
    const yol = dosyaYaz(d, "k.yaml", kaynak);
    const r = await kos([yol, "--yenile"]);
    expect(r.kod).toBe(0);
    expect(r.hepsi).toContain("kvkk.test.k: bilgi yenileme_atlandi");
    expect(r.hepsi).toContain("PARMAK İZİ KARŞILAŞTIRILMADI");
    expect(oku(yol)).toBe(kaynak);
  });

  test("taslak_kural_--yenile_ile_degismez_davranis: taslak yine normal terfi yolundan (yenile bayrağı taslağı etkilemez)", async () => {
    const d = geciciDizin();
    const yol = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
    const r = await kos([yol, "--yenile"]);
    expect(r.kod).toBe(0);
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: DOĞRULANDI → kaynak_dogrulandi");
    expect(r.yaz.join("\n")).not.toContain("YENİLENDİ");
  });

  test("istisna_dayanagi_da_yenilenir: tüm dayanaklar eşitse hepsinin tarihi güncellenir; biri farklıysa hiçbiri", async () => {
    const d = geciciDizin();
    const istisnaAlinti = "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.";
    const okAlinti = kuralMetni({ kimlik: "kvkk.test.i", durum: "ajan_incelemeli", sha: dogruSha, tarih: ESKI_TARIH, istisnalar: istisnaBlogu("tr://kanun/9999/m3/f2", istisnaAlinti, { sha: dogruSha, tarih: ESKI_TARIH }) });
    const yol = dosyaYaz(d, "i.yaml", okAlinti);
    const r = await kos([yol, "--yenile"]);
    expect(r.hata).toEqual([]);
    expect(oku(yol).match(new RegExp(`dogrulama_tarihi: ${TOHUM_KANIT}`, "g"))).toHaveLength(2);
    expect(oku(yol)).not.toContain(ESKI_TARIH);

    const yanlis = kuralMetni({ kimlik: "kvkk.test.j", durum: "ajan_incelemeli", sha: dogruSha, tarih: ESKI_TARIH, istisnalar: istisnaBlogu("tr://kanun/9999/m3/f2", istisnaAlinti, { sha: sha256("eski"), tarih: ESKI_TARIH }) });
    const yol2 = dosyaYaz(d, "j.yaml", yanlis);
    const r2 = await kos([yol2, "--yenile"]);
    expect(r2.kod).toBe(1);
    expect(oku(yol2)).toBe(yanlis); // ana dayanağın tarihi bile değişmedi (hepsi ya da hiçbiri)
  });

  test("yenilenen_tarih_kanit_tarihidir: 2025'ten kalan eski tarih tohum görüntü tarihine çekilir (bugüne DEĞİL)", async () => {
    const d = geciciDizin();
    const yol = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: "2025-01-01" }));
    await kos([yol, "--yenile"]);
    expect(oku(yol)).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`);
    expect(oku(yol)).not.toContain("2025-01-01");
  });

  test("kullanim_iletisi_yenile_secenegini_soyler ve --yenile bilinen seçenektir (bilinmeyen seçenek hâlâ reddedilir)", async () => {
    expect(betik.argumanlariAyir(["a.yaml", "--yenile"])).toMatchObject({ yollar: ["a.yaml"], yenile: true, siki: false, kapi: null });
    expect(betik.argumanlariAyir(["a.yaml"])).toMatchObject({ yenile: false });
    const r = await kos([]);
    expect(r.hepsi).toContain("[--yenile]");
    const r2 = await kos(["a.yaml", "--yenilee"]);
    expect(r2.hepsi).toContain("bilinmeyen seçenek: --yenilee");
  });
});

// --- 3c. düzeltme dalgası 2: N-I1 — tohum güncel mevzuatı KANITLAMAZ -------------------------------------------------------------------

const KAPI_ADRESI = "https://hukuk.ornek.test/mcp";
const KAPI_ORTAM = { HUKUK_MCP_TOKEN: "test-anahtari" };
/** Kapının "güncel" metni: ikinci fıkra değişmiş (süre on iş günü); tohumdaki eski alıntı artık bu metinde YOKTUR. */
const MADDE_3_GUNCEL = MADDE_3.replace("beş iş günü", "on iş günü");
const GUNCEL_ALINTI = "Sözleşme, imzalanmasından itibaren on iş günü içinde Kuruma bildirilir.";
const ESKI_ALINTI = "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.";
const kapiMadde3 = (metin: string) => (_ad: string, arg: any) => zarfSonucu(arg.tr_uri === "tr://kanun/9999/m3" ? metin : "MADDE 99- yok");

describe("kural-dogrula N-I1: tarih kanıt tarihini aşamaz (tohum görüntü tarihi)", { timeout: 60_000 }, () => {
  const dogruSha = sha256(normal(MADDE_3));

  test("tohum_goruntu_tarihi_TS_sabitiyle_ayni_ve_kanitTarihi_tohumda_sinirlar", () => {
    expect(tohum.TOHUM.goruntuTarihi).toBe(TOHUM_KANIT);
    // arşiv tarafının sabitiyle birlikte güncellenir (modül `cloudflare:workers` içe aktardığından Node'da yüklenemez: kaynak metninden okunur)
    const arsiv = /\n  deniz1923: \{([\s\S]*?)\n  \},/.exec(readFileSync(join(GATEWAY, "src", "arsiv", "ice-aktarma", "mevzuat-tohum.ts"), "utf8"))![1]!;
    expect(/\n\s*commit: "([0-9a-f]{40})"/.exec(arsiv)![1]).toBe(tohum.TOHUM.commit);
    expect(/\n\s*goruntuTarihi: "([0-9-]{10})"/.exec(arsiv)![1]).toBe(tohum.TOHUM.goruntuTarihi);
    expect(TOHUM_KANIT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(tohum.kanitTarihi("arsiv_tohum", "2027-06-20")).toBe(TOHUM_KANIT);
    expect(tohum.kanitTarihi("arsiv_tohum", "2026-12-15")).toBe("2026-12-15");
    expect(tohum.kanitTarihi("arsiv_tohum", "2026-12-10")).toBe("2026-12-10"); // bugünden ileri bir kanıt tarihi olmaz
    for (const canli of ["bedesten", "mevzuat_gov", "kvkk"]) expect(tohum.kanitTarihi(canli, "2027-06-20")).toBe("2027-06-20");
  });

  test("tazelik_turu_senaryosu: 2027-06'da --yenile (tohum) tarihi SİLMEZ; 'tohum güncel mevzuatı doğrulamaz' der; --siki ile çıkış 2", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: "2026-12-21" });
    const yol = dosyaYaz(d, "a.yaml", kaynak);
    const r = await kos([yol, "--yenile"], { bugun: () => "2027-06-20" });
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(oku(yol)).toBe(kaynak); // tarih bugüne ÇEKİLMEDİ (önceki davranış: 2027-06-20'ye çekiyordu)
    expect(r.yaz.join("\n")).not.toContain("YENİLENDİ");
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: bilgi tohum_sinirli");
    expect(r.yaz.join("\n")).toContain(`görüntü tarihi ${TOHUM_KANIT}`);
    expect(r.yaz.join("\n")).toContain("güncel mevzuatı DOĞRULAMAZ");
    expect(r.yaz.join("\n")).toContain("--kapi <url> --taze");
    expect(r.yaz.join("\n")).toContain("1 kuralın dogrulama_tarihi bugüne çekilemedi");
    const siki = await kos([yol, "--yenile", "--siki"], { bugun: () => "2027-06-20" });
    expect(siki.kod).toBe(2);
    expect(siki.hata.join("\n")).toContain("--siki: 1 kuralın dogrulama_tarihi bugüne çekilemedi");
    expect(oku(yol)).toBe(kaynak);
  });

  test("tarih_kayitli_tarih_kanit_tarihinden_eskiyse_kanit_tarihine_cekilir_BUGUNE_degil; bilgi satırı sınırı söyler", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: "2026-05-01" }));
    const r = await kos([yol, "--yenile"]); // BUGUN = 2026-12-20 > tohum görüntü tarihi
    expect(r.hata).toEqual([]);
    expect(oku(yol)).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`);
    expect(oku(yol)).not.toContain(`dogrulama_tarihi: ${BUGUN}`);
    expect(r.yaz.join("\n")).toContain(`kvkk.test.a: YENİLENDİ (ajan_incelemeli; parmak izi aynı, dogrulama_tarihi → ${TOHUM_KANIT})`);
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: bilgi tohum_sinirli");
  });

  test("tarih_zaten_kanit_tarihinden_yeniyse_dokunulmaz; bugune_esitse_tazelenemedi_sayilmaz", async () => {
    const d = geciciDizin();
    const ara = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: "2026-12-19" });
    const bugun = kuralMetni({ kimlik: "kvkk.test.b", durum: "ajan_incelemeli", sha: dogruSha, tarih: BUGUN });
    const a = dosyaYaz(d, "a.yaml", ara);
    const b = dosyaYaz(d, "b.yaml", bugun);
    const r = await kos([a, b, "--yenile", "--siki"]);
    expect(oku(a)).toBe(ara);
    expect(oku(b)).toBe(bugun);
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: bilgi tohum_sinirli"); // 2026-12-19 < bugün 2026-12-20: çekilemedi
    expect(r.yaz.join("\n")).not.toContain("kvkk.test.b: bilgi tohum_sinirli"); // zaten bugün: söylenecek bir şey yok
    expect(r.yaz.join("\n")).toContain("1 kuralın dogrulama_tarihi bugüne çekilemedi");
    expect(r.kod).toBe(2);
    expect((await kos([b, "--yenile", "--siki"])).kod).toBe(0);
  });

  test("terfi_tohumdan: dogrulama_tarihi tohum görüntü tarihine sabitlenir (bugüne değil) ve bilgi satırı söyler; kapıdan (tohumda olmayan) bugüne", async () => {
    const d = geciciDizin();
    const t = dosyaYaz(d, "t.yaml", kuralMetni({ kimlik: "kvkk.test.t" }));
    const r = await kos([t]);
    expect(r.kod).toBe(0);
    expect(oku(t)).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`);
    expect(oku(t)).not.toContain(`dogrulama_tarihi: ${BUGUN}`);
    expect(r.yaz.join("\n")).toContain("kvkk.test.t: bilgi tohum_sinirli");

    const saat = sahteSaat();
    const ist = sahteIstemci(saat, maddeyeGore);
    const k = dosyaYaz(d, "k.yaml", kuralMetni({ kimlik: "kvkk.test.k", trUri: "tr://yonetmelik/5555/m1", alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." }));
    const r2 = await kos([k, "--kapi", KAPI_ADRESI], { ortam: KAPI_ORTAM, saat, istemciKur: ist.istemciKur });
    expect(r2.hata).toEqual([]);
    expect(oku(k)).toContain("dogrulama_kaynagi: bedesten");
    expect(oku(k)).toContain(`dogrulama_tarihi: ${BUGUN}`); // canlı kaynak: kanıt tarihi bugündür
    expect(r2.yaz.join("\n")).not.toContain("bilgi tohum_sinirli");
  });
});

describe("kural-dogrula N-I1: --taze (güncel kaynak: tohum HİÇ kullanılmaz)", { timeout: 60_000 }, () => {
  const dogruSha = sha256(normal(MADDE_3));
  const guncelSha = sha256(normal(MADDE_3_GUNCEL));
  const taze = async (argv: string[], yanit: (ad: string, arg: any) => any, ek: Record<string, unknown> = {}) => {
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, yanit);
    let tohumYuklendi = 0;
    const r = await kos([...argv, "--kapi", KAPI_ADRESI, "--taze"], { ortam: KAPI_ORTAM, saat, istemciKur: ist.istemciKur, tohumYukle: async () => (tohumYuklendi++, sahteTohum()), ...ek });
    return { ...r, ist, tohumYuklendi: () => tohumYuklendi };
  };

  test("--taze_kapisiz_kullanim_hatasi_ve_bilinen_secenek: kapı olmadan güncel kaynak olamaz", async () => {
    expect(betik.argumanlariAyir(["a.yaml", "--kapi", KAPI_ADRESI, "--taze"])).toMatchObject({ taze: true, kapi: KAPI_ADRESI });
    expect(betik.argumanlariAyir(["a.yaml"])).toMatchObject({ taze: false });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni());
    const r = await kos([yol, "--taze"]);
    expect(r.kod).toBe(2);
    expect(r.hata.join("\n")).toBe("HATA: --taze için --kapi gerekli (güncel kaynak = yayındaki kapı; tohum güncel mevzuatı kanıtlamaz)");
    expect(oku(yol)).toBe(kuralMetni());
    expect((await kos([])).hepsi).toContain("[--taze]");
  });

  test("taslak_terfi: metin YALNIZ kapıdan (tohumda olan madde bile); kaynak bedesten, tarih BUGÜN; tohum yüklenmez", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
    const r = await taze([yol], kapiMadde3(MADDE_3));
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(r.tohumYuklendi()).toBe(0);
    expect(oku(yol)).toContain("dogrulama_kaynagi: bedesten");
    expect(oku(yol)).toContain(`dogrulama_tarihi: ${BUGUN}`);
    expect(oku(yol)).toContain(`metin_sha256: "${dogruSha}"`);
    expect(r.ist.cagrilar).toHaveLength(1);
  });

  test("kenar_basligi_ize_girmez: kapı maddeyi kenar başlığıyla verir, iz madde satırından alınır (kaynak nöbeti ve hesapla öyle karşılaştırır)", async () => {
    for (const metin of [`Sözleşmenin süresi\n${MADDE_3}`, `${MADDE_3}\nİKİNCİ FASIL\nGenel Esaslar`]) {
      const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
      const r = await taze([yol], kapiMadde3(metin));
      expect(r.hata).toEqual([]);
      expect(oku(yol)).toContain(`metin_sha256: "${dogruSha}"`);
    }
  });

  test("tohum_yedek_DEĞİLDİR: kapı güncel metinde eski alıntıyı bulamazsa (tohumda var) kural BAŞARISIZ, tohuma düşülmez", async () => {
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a" }); // alıntı: ESKİ (beş iş günü)
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r = await taze([yol], kapiMadde3(MADDE_3_GUNCEL));
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("alinti_bulunamadi");
    expect(r.tohumYuklendi()).toBe(0);
    expect(oku(yol)).toBe(kaynak);
    // aynı kural --taze OLMADAN tohumdan (eski metinden) 'doğrulanır': güncel mevzuat sınanmadı (N-I1'in kendisi)
    const eski = await kos([yol]);
    expect(eski.kod).toBe(0);
    // güncel alıntı --taze ile geçer
    const yol2 = dosyaYaz(geciciDizin(), "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", alinti: GUNCEL_ALINTI }));
    const r2 = await taze([yol2], kapiMadde3(MADDE_3_GUNCEL));
    expect(r2.hata).toEqual([]);
    expect(oku(yol2)).toContain(`metin_sha256: "${guncelSha}"`);
  });

  test("kapı_hatasi: --taze iken kapı yanıt vermezse kural BAŞARISIZ olur (tohuma sessiz düşüş yok), dosya aynı", async () => {
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, tarih: "2026-05-01" });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r = await taze([yol, "--yenile"], () => ({ isError: true, content: [{ type: "text", text: "hata" }] }));
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("kapi_arac_hatasi");
    expect(r.tohumYuklendi()).toBe(0);
    expect(oku(yol)).toBe(kaynak);
  });

  test("arsiv_kopyasi_guncel_kaynak_DEGILDIR: canlı kaynak düşükken kapının arşivden (tohumdan) sunduğu metin (`bayat_veri`, künye `kaynak: bedesten`) reddedilir; tarih bugüne çekilmez", async () => {
    const kunye = { tip: "mevzuat", kaynak: "bedesten", kimlik: "bedesten_mevzuat:1" }; // tohum künyesi canlı Bedesten kaydıyla aynı kaynak adını taşır
    const yanitlar: Array<[string, () => any]> = [
      ["bayat_veri uyarısı", () => zarfSonucu(MADDE_3, { uyari: ["bayat_veri"] })],
      ...["arsiv_tohum", "arsiv_sicak", "arsiv_soguk"].map((kol): [string, () => any] => [`kaynak_kolu ${kol}`, () => zarfSonucu(MADDE_3, {}, { kunye: { ...kunye, kaynak_kolu: kol } })]),
    ];
    for (const [ad, yanit] of yanitlar) {
      for (const kaynakAdi of ["arsiv_tohum", "bedesten"]) {
        const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak: kaynakAdi, sha: dogruSha, tarih: "2026-05-01" });
        const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
        const r = await taze([yol, "--yenile"], yanit);
        expect(r.kod, `${ad}/${kaynakAdi}`).toBe(1);
        expect(r.hata.join("\n"), ad).toContain("kapi_arsiv_kopyasi");
        expect(oku(yol), ad).toBe(kaynak);
      }
    }
    const canli = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
    expect((await taze([canli], () => zarfSonucu(MADDE_3, {}, { kunye: { ...kunye, kaynak_kolu: "canli" } }))).kod).toBe(0);
  });

  test("--yenile --taze, aynı kaynak (bedesten ↔ bedesten): parmak izi aynıysa tarih BUGÜNE çekilir; farklıysa BAŞARISIZ", async () => {
    const d = geciciDizin();
    const ok = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak: "bedesten", sha: dogruSha, tarih: "2026-05-01" });
    const yol = dosyaYaz(d, "a.yaml", ok);
    const r = await taze([yol, "--yenile", "--siki"], kapiMadde3(MADDE_3));
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0); // bugüne çekilebildi: tazelenemeyen yok
    expect(oku(yol)).toBe(ok.replace("dogrulama_tarihi: 2026-05-01", `dogrulama_tarihi: ${BUGUN}`));
    expect(r.yaz.join("\n")).toContain(`kvkk.test.a: YENİLENDİ (ajan_incelemeli; parmak izi aynı, dogrulama_tarihi → ${BUGUN})`);
    expect(r.yaz.join("\n")).not.toContain("tohum_sinirli");

    const degisti = kuralMetni({ kimlik: "kvkk.test.b", durum: "ajan_incelemeli", kaynak: "bedesten", sha: dogruSha, tarih: "2026-05-01", alinti: GUNCEL_ALINTI });
    const yol2 = dosyaYaz(d, "b.yaml", degisti);
    const r2 = await taze([yol2, "--yenile"], kapiMadde3(MADDE_3_GUNCEL)); // metin değişti: kayıtlı parmak izi eski
    expect(r2.kod).toBe(1);
    expect(r2.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: metin_parmak_izi_farkli");
    expect(oku(yol2)).toBe(degisti);
  });

  test("--yenile --taze, tohum-kayıtlı kural: alıntı güncel kapı metninde doğrulanırsa taban kapıya TAŞINIR (sha+kaynak+tarih), bilgi satırı söyler; Kural-ozeti değişmez; sonraki tur aynı kaynak", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak: "arsiv_tohum", sha: sha256("tohum donuk metin"), tarih: "2026-12-10" });
    const yol = dosyaYaz(d, "a.yaml", kaynak);
    const ozet = () => spawnSync(process.execPath, [join(GATEWAY, "scripts", "kurallar.mjs"), "--ozet", yol], { encoding: "utf-8" }).stdout.trim();
    const onceOzet = ozet();
    const r = await taze([yol, "--yenile"], kapiMadde3(MADDE_3));
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(r.tohumYuklendi()).toBe(0);
    const yeni = oku(yol);
    expect(yeni).toContain("dogrulama_kaynagi: bedesten");
    expect(yeni).toContain(`dogrulama_tarihi: ${BUGUN}`);
    expect(yeni).toContain(`metin_sha256: "${dogruSha}"`);
    expect(yeni).toContain("durum: ajan_incelemeli   # durum yorumu");
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: bilgi dayanaklar[0]: kaynak_tasindi: arsiv_tohum → bedesten");
    expect(r.yaz.join("\n")).toContain("alıntı güncel kaynakta doğrulandı");
    expect(r.yaz.join("\n")).toContain("1 dayanağın kaydı kapıya taşındı");
    expect(ozet()).toBe(onceOzet); // sha/kaynak/tarih Kural-ozeti'ne girmez: verilmiş inceleme geçerli kalır
    // ikinci tur: kayıtlı kaynak artık kapı → aynı kaynak karşılaştırması (taşıma yok)
    const r2 = await taze([yol, "--yenile"], kapiMadde3(MADDE_3));
    expect(r2.yaz.join("\n")).toContain("kvkk.test.a: DEĞİŞMEDİ");
    expect(r2.hepsi).not.toContain("kaynak_tasindi");
    expect(oku(yol)).toBe(yeni);
  });

  test("--yenile --taze: alıntı güncel metinde YOKSA (iptal/değişiklik) tohum-kayıtlı kural BAŞARISIZ; dosya aynı (hiçbir şey taşınmaz)", async () => {
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak: "arsiv_tohum", sha: dogruSha, tarih: "2026-12-10" });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r = await taze([yol, "--yenile"], kapiMadde3(MADDE_3_GUNCEL));
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("kvkk.test.a: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: alinti_bulunamadi");
    expect(oku(yol)).toBe(kaynak);
  });

  test("--yenile (--taze YOK) kapı verilse bile kayıt kaynağı tohumsa tohum önce: taşıma yok, tohum_sinirli söylenir (güncel kaynak için --taze)", async () => {
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak: "arsiv_tohum", sha: dogruSha, tarih: "2026-12-10" });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, kapiMadde3(MADDE_3));
    const r = await kos([yol, "--yenile", "--kapi", KAPI_ADRESI], { ortam: KAPI_ORTAM, saat, istemciKur: ist.istemciKur });
    expect(ist.cagrilar).toHaveLength(0); // tohum bulundu: kapıya gidilmedi (eski davranış korunur)
    expect(oku(yol)).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}`);
    expect(oku(yol)).toContain("dogrulama_kaynagi: arsiv_tohum");
    expect(r.yaz.join("\n")).toContain("bilgi tohum_sinirli");
  });
});

// --- 3d. düzeltme dalgası 3: S2-M1 — metnin ASIL kaynağı ve canlı kaynak değişimi -------------------------------------------------------

describe("kural-dogrula S2-M1: metnin asıl kaynağı (kapının GERÇEK mevzuat_getir zarfıyla; ağ yok)", { timeout: 60_000 }, () => {
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => undefined)); // kapının kendi günlük satırları (parça süreleri)
  afterEach(() => void vi.restoreAllMocks());

  const kanun = (madde3: string) => ["DENEME KANUNU", "MADDE 2- (1) Önceki madde.", madde3, "MADDE 4- (1) Sonraki madde."].join("\n");
  /** Bedesten metin servisi çalışmıyor (404): kapı metni mevzuat.gov.tr'den alır, künye yine Bedesten'indir. */
  const yedekten = (madde3 = MADDE_3) => gercekMevzuatGetir({ no: "9999", govMetni: kanun(madde3) });
  const bedestenden = (madde3 = MADDE_3) => gercekMevzuatGetir({ no: "9999", bedestenMadde: madde3 });
  /** Yürürlüğe sonradan giren fıkra: alıntı (2. fıkra) hâlâ doğrulanır, değişikliği yalnız parmak izi yakalayabilir. */
  const EKLI_FIKRA = `${MADDE_3}\n(4) (Ek: 1/12/2026-9997/2 md.) Eklenmiş fıkra: bildirim artık elektronik ortamda yapılır.`;
  const ESKI_TARIH = "2026-05-01";
  const dogruSha = sha256(normal(MADDE_3));
  const canliKural = (kaynak: string, ek: KuralSecenek = {}) => kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", kaynak, sha: dogruSha, tarih: ESKI_TARIH, ...ek });
  const degistiSatiri = (eski: string, yeni: string) =>
    `kvkk.test.a: bilgi yenileme_atlandi: canlı kaynak değişti (${eski} → ${yeni}); parmak izleri karşılaştırılamaz, kayıt kendiliğinden taşınmaz: maddenin metnini elle karşılaştırın`;

  const kapiyla = async (argv: string[], yanit: (ad: string, arg: any) => any) => {
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, yanit);
    return { ...(await kos([...argv, "--kapi", KAPI_ADRESI], { ortam: KAPI_ORTAM, saat, istemciKur: ist.istemciKur })), cagrilar: ist.cagrilar };
  };
  const kapidanGetir = async (yanit: (ad: string, arg: any) => any, trUri = "tr://kanun/9999/m3") => {
    const saat = sahteSaat();
    const k = kapi.kapiKur({ url: new URL(KAPI_ADRESI), anahtar: "x", uret: gateway.uret, saat, istemciKur: sahteIstemci(saat, yanit).istemciKur });
    return k.getir(gateway.ayristir(trUri));
  };

  test("yedekten_gelen_metin_mevzuat_gov_diye_kaydedilir: künye Bedesten'indir, asıl kaynağı bedesten_metin_servisi_yok uyarısı söyler", async () => {
    const zarf: any = (await yedekten()("mevzuat_getir", { tr_uri: "tr://kanun/9999/m3", depth: "full", max_tokens: 20000 })).structuredContent;
    expect(zarf).toMatchObject({ durum: "sonuc_var", uyari: ["bedesten_metin_servisi_yok"] });
    expect(zarf.belgeler[0]).toMatchObject({ metin: MADDE_3, kunye: { kaynak: "bedesten", kimlik: "bedesten_mevzuat:104383" } }); // kapının gerçek künyesi: metin mevzuat.gov.tr'den geldiği hâlde
    expect(await kapidanGetir(yedekten())).toEqual({ durum: "bulundu", metin: MADDE_3, kaynak: "mevzuat_gov" });
    expect(await kapidanGetir(bedestenden())).toEqual({ durum: "bulundu", metin: MADDE_3, kaynak: "bedesten" });

    for (const [yanit, kaynak] of [[yedekten(), "mevzuat_gov"], [bedestenden(), "bedesten"]] as const) {
      const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
      const r = await kapiyla([yol, "--taze"], yanit);
      expect(r.hata).toEqual([]);
      expect(r.kod).toBe(0);
      expect(oku(yol)).toContain(`dogrulama_kaynagi: ${kaynak}`);
      expect(oku(yol)).toContain(`metin_sha256: "${dogruSha}"`);
      expect(oku(yol)).toContain(`dogrulama_tarihi: ${BUGUN}`);
    }
  });

  // Dipnot, değişen maddenin eski ibaresini anar: alıntı orada bulunsaydı yürürlükten kalkmış bir süre doğrulanmış olurdu.
  test("kapinin_ekledigi_dipnotlar_madde_metni_sayilmaz: alıntı dipnotta aranmaz, parmak izine dipnot girmez", async () => {
    const imli = `${MADDE_3}[1]`;
    const dipnot = "[1] 1/1/2020 tarihli ve 9998 sayılı Kanunun 1 inci maddesiyle, ikinci fıkrada yer alan “otuz gün içinde Kuruma” ibaresi “beş iş günü içinde Kuruma” şeklinde değiştirilmiştir.";
    const yanit = gercekMevzuatGetir({ no: "9999", govMetni: `${kanun(imli)}\n${dipnot}` });
    const zarf: any = (await yanit("mevzuat_getir", { tr_uri: "tr://kanun/9999/m3", depth: "full", max_tokens: 20000 })).structuredContent;
    expect(zarf.belgeler[0].metin).toBe(`${imli}\n\nDipnotlar:\n${dipnot}`); // kapı dipnotu gerçekten ekliyor
    expect(await kapidanGetir(yanit)).toEqual({ durum: "bulundu", metin: imli, kaynak: "mevzuat_gov" });

    const eskiIbare = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/9999/m3", alinti: "otuz gün içinde Kuruma" }));
    const r = await kapiyla([eskiIbare, "--taze"], yanit);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("dayanaklar[0]: alinti_bulunamadi");
  });

  test("arsiv_kopyasi_yedek_uyarisi_tasisa_da_canli_sayilmaz: mevzuat.gov.tr metni alınıp madde ayıklanamazsa kapı arşivden sunar ve uyarı zarfta kalır", async () => {
    const arsivMetni = kanun(MADDE_3);
    // (1) ayıklayıcının başlık sınırı aşıldı → canlı zincir düştü → arşiv kopyası; (2) madde mevzuat.gov.tr metninde yok (yokluğu kanıtsız) → arşiv kopyası
    const sinirAsan = gercekMevzuatGetir({ no: "9999", govMetni: "MADDE 1- x\n".repeat(100_001) + kanun(MADDE_3), arsivMetni });
    const maddesiz = gercekMevzuatGetir({ no: "9999", govMetni: "MADDE 1- (1) Başka madde.", arsivMetni });
    for (const [yanit, uyarilar, kod] of [
      [sinirAsan, ["bedesten_metin_servisi_yok", "bayat_veri"], "kapi_arsiv_kopyasi"],
      [maddesiz, ["bedesten_metin_servisi_yok", "eslesme_belirsiz", "bayat_veri"], "kapi_eslesme_belirsiz"],
    ] as const) {
      const zarf: any = (await yanit("mevzuat_getir", { tr_uri: "tr://kanun/9999/m3", depth: "full", max_tokens: 20000 })).structuredContent;
      expect(zarf).toMatchObject({ durum: "sonuc_var", uyari: uyarilar });
      expect(zarf.belgeler[0]).toMatchObject({ metin: MADDE_3, kunye: { kaynak_kolu: "arsiv_tohum" } });
      expect(await kapidanGetir(yanit)).toEqual({ durum: "basarisiz", kod });
    }
  });

  test("ayni_canli_kaynak_yedekten_de_karsilastirilir (mevzuat_gov ↔ mevzuat_gov): parmak izi aynıysa YENİLENDİ, eklenmiş fıkra varsa BAŞARISIZ", async () => {
    const kaynak = canliKural("mevzuat_gov");
    const ayni = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r = await kapiyla([ayni, "--yenile", "--taze", "--siki"], yedekten());
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(oku(ayni)).toBe(kaynak.replace(`dogrulama_tarihi: ${ESKI_TARIH}`, `dogrulama_tarihi: ${BUGUN}`));

    const farkli = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r2 = await kapiyla([farkli, "--yenile", "--taze"], yedekten(EKLI_FIKRA));
    expect(r2.kod).toBe(1);
    expect(r2.hata.join("\n")).toContain("kvkk.test.a: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: metin_parmak_izi_farkli");
    expect(oku(farkli)).toBe(kaynak);
  });

  test("canli_kaynak_degisince_kayit_tasinmaz (mevzuat_gov ↔ bedesten): eklenmiş fıkra sessizce tabana alınmaz; dosya aynı, yenileme_atlandi, --siki çıkış 2", async () => {
    for (const [eski, yeni, yanit] of [
      ["mevzuat_gov", "bedesten", bedestenden(EKLI_FIKRA)],
      ["bedesten", "mevzuat_gov", yedekten(EKLI_FIKRA)],
      ["mevzuat_gov", "bedesten", bedestenden()], // metin aynı görünse de karar aynı: canlı kaynak değiştiyse kayıt kendiliğinden taşınmaz
    ] as const) {
      const kaynak = canliKural(eski);
      const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
      const r = await kapiyla([yol, "--yenile", "--taze"], yanit);
      expect(r.kod, `${eski} → ${yeni}`).toBe(0); // `--siki` yokken bilgidir
      expect(r.hata).toEqual([]);
      expect(oku(yol)).toBe(kaynak);
      expect(r.yaz).toContain(degistiSatiri(eski, yeni));
      expect(r.hepsi).not.toMatch(/kaynak_tasindi|YENİLENDİ|DEĞİŞMEDİ/);
      expect(r.hepsi).not.toMatch(/--taze|--kapi/); // ikisi de zaten verildi: yeniden önermek yanıltıcıdır
      expect(r.yaz).toContain("kvkk.test.a: PARMAK İZİ KARŞILAŞTIRILMADI (ajan_incelemeli; canlı kaynak değişti: maddenin metnini elle karşılaştırın)");
      expect(r.yaz.at(-1)).toContain("1 kuralın canlı kaynağı değişti (kayıt taşınmadı: maddenin metnini elle karşılaştırın).");

      const siki = await kapiyla([yol, "--yenile", "--taze", "--siki"], yanit);
      expect(siki.kod).toBe(2);
      expect(siki.hata).toEqual(["HATA: --siki: 1 kuralın canlı kaynağı değişti (parmak izi karşılaştırılamadı, kayıt taşınmadı); maddenin metnini elle karşılaştırın"]);
      expect(oku(yol)).toBe(kaynak);
    }
  });

  test("canli_kaynak_degisimi_--taze_olmadan_da_dogru_soylenir: '--taze ile taşınır' denmez (taşınmaz)", async () => {
    const kaynak = canliKural("mevzuat_gov");
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const r = await kapiyla([yol, "--yenile"], bedestenden(EKLI_FIKRA)); // kayıtlı kaynak canlıysa metin --taze olmadan da önce kapıdan istenir
    expect(r.cagrilar).toHaveLength(1);
    expect(r.kod).toBe(0);
    expect(r.yaz).toContain(degistiSatiri("mevzuat_gov", "bedesten"));
    expect(r.hepsi).not.toMatch(/--taze|--kapi/);
    expect(oku(yol)).toBe(kaynak);
  });

  test("tek_dayanagin_canli_kaynagi_degisse_kuralin_tamami_atlanir (kısmi yenileme yok): tohum-kayıtlı öbür dayanak da taşınmaz; tarihler bugün olsa bile --siki 2", async () => {
    const ikinci = (tarih: string) => `
  - tr_uri: tr://kanun/9999/m3
    alinti: "Bildirim yazılı yapılır. a) Yazılı bildirim imzalıdır,"
    metin_sha256: "${dogruSha}"
    dogrulama_tarihi: ${tarih}
    dogrulama_kaynagi: arsiv_tohum`;
    for (const tarih of [ESKI_TARIH, BUGUN]) {
      const kaynak = canliKural("mevzuat_gov", { tarih, ekDayanak: ikinci(tarih) });
      const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
      const r = await kapiyla([yol, "--yenile", "--taze", "--siki"], bedestenden(EKLI_FIKRA));
      expect(r.kod, tarih).toBe(2);
      expect(r.yaz.filter((s) => s.includes("yenileme_atlandi"))).toEqual([degistiSatiri("mevzuat_gov", "bedesten")]);
      expect(r.hepsi).not.toContain("kaynak_tasindi");
      expect(oku(yol)).toBe(kaynak);
    }
  });

  test("bir_dayanagin_canli_kaynagi_degisse_kural_DEGISMEDI_sayilmaz: öbür dayanağın parmak izi aynı kaynakta aynı çıksa bile; hiçbir kipte", async () => {
    const ikinci = `
  - tr_uri: tr://kanun/9999/m3
    alinti: "Bildirim yazılı yapılır. a) Yazılı bildirim imzalıdır,"
    metin_sha256: "${dogruSha}"
    dogrulama_tarihi: ${ESKI_TARIH}
    dogrulama_kaynagi: bedesten`;
    const kaynak = canliKural("mevzuat_gov", { ekDayanak: ikinci });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    for (const kip of [[], ["--yenile"], ["--yenile", "--taze"]]) {
      const r = await kapiyla([yol, ...kip], bedestenden());
      expect(r.kod, kip.join(" ")).toBe(0);
      expect(r.yaz, kip.join(" ")).toContain("kvkk.test.a: bilgi dayanaklar[0]: kaynak_farkli_parmak_izi_karsilastirilmadi");
      expect(r.hepsi, kip.join(" ")).not.toContain("dayanaklar[1]");
      expect(r.yaz, kip.join(" ")).toContain("kvkk.test.a: PARMAK İZİ KARŞILAŞTIRILMADI (ajan_incelemeli; canlı kaynak değişti: maddenin metnini elle karşılaştırın)");
      expect(r.hepsi, kip.join(" ")).not.toMatch(/DEĞİŞMEDİ|YENİLENDİ/);
      expect(oku(yol), kip.join(" ")).toBe(kaynak);
    }
  });

  test("tohumdan_canliya_tasima_degismedi: tohum-kayıtlı kural metnin ASIL kaynağına taşınır (bedesten ya da mevzuat_gov)", async () => {
    for (const [yeni, yanit] of [["bedesten", bedestenden()], ["mevzuat_gov", yedekten()]] as const) {
      const kaynak = canliKural("arsiv_tohum", { sha: sha256("tohum donuk metin") });
      const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
      const r = await kapiyla([yol, "--yenile", "--taze", "--siki"], yanit);
      expect(r.hata).toEqual([]);
      expect(r.kod).toBe(0);
      expect(oku(yol)).toBe(
        kaynak
          .replace(sha256("tohum donuk metin"), dogruSha)
          .replace(`dogrulama_tarihi: ${ESKI_TARIH}`, `dogrulama_tarihi: ${BUGUN}`)
          .replace("dogrulama_kaynagi: arsiv_tohum", `dogrulama_kaynagi: ${yeni}`),
      );
      expect(r.yaz.join("\n")).toContain(`kvkk.test.a: bilgi dayanaklar[0]: kaynak_tasindi: arsiv_tohum → ${yeni}`);
      expect(r.yaz.join("\n")).toContain("1 dayanağın kaydı kapıya taşındı");
      expect(r.hepsi).not.toContain("yenileme_atlandi");
    }
  });
});

describe("kural-dogrula N-I1: 'DEĞİŞMEDİ' satırı tohumu güncel diye sunmaz", () => {
  test("tohumla karşılaştırılan kuralda görüntü tarihi ve sınır söylenir; 'parmak izi güncel' denmez (--kapi verilse de)", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: sha256(normal(MADDE_3)), tarih: TOHUM_KANIT }));
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, kapiMadde3(MADDE_3_GUNCEL));
    for (const r of [await kos([yol]), await kos([yol, "--kapi", KAPI_ADRESI], { ortam: KAPI_ORTAM, saat, istemciKur: ist.istemciKur })]) {
      expect(r.kod).toBe(0);
      expect(r.yaz.join("\n")).toContain(`kvkk.test.a: DEĞİŞMEDİ (ajan_incelemeli; parmak izi kayıtlıyla aynı; tohum görüntüsü ${TOHUM_KANIT}, güncel mevzuatı doğrulamaz)`);
      expect(r.hepsi).not.toContain("parmak izi güncel");
    }
  });
});

describe("kural-dogrula N-M8: başarısızlık satırı kuralın durumuna göre söyler", () => {
  test("taslak_kural: '(taslak kalır)'; taslak olmayan: '(dosya değişmedi)'", async () => {
    const d = geciciDizin();
    const taslak = dosyaYaz(d, "t.yaml", kuralMetni({ kimlik: "kvkk.test.t", alinti: "Metinde hiç geçmeyen dört belirteç" }));
    const dolu = dosyaYaz(d, "d.yaml", kuralMetni({ kimlik: "kvkk.test.d", durum: "ajan_incelemeli", sha: sha256("eski") }));
    const r = await kos([taslak, dolu]);
    expect(r.hata.join("\n")).toContain("kvkk.test.t: BAŞARISIZ (taslak kalır) — dayanaklar[0]: alinti_bulunamadi");
    expect(r.hata.join("\n")).toContain("kvkk.test.d: BAŞARISIZ (dosya değişmedi) — dayanaklar[0]: metin_parmak_izi_farkli");
    expect(r.hata.join("\n")).not.toContain("kvkk.test.d: BAŞARISIZ (taslak kalır)");
  });
});

// --- 4. tohumda yok, kapı yok -------------------------------------------------------------------------------------------------

describe("kural-dogrula: kaynak bulunamazsa", () => {
  test("tohumda_yok_kapi_yok_basarisiz", async () => {
    const d = geciciDizin();
    const a = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/1234/m1" })); // tohumda yok
    const b = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", trUri: "tr://yonetmelik/5555/m1" })); // tohum türü değil
    const c = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", trUri: "tr://kanun/9999/m99" })); // kanun var, madde yok
    const onceki = [a, b, c].map(oku);
    let tohumYuklendi = 0;
    const r = await kos([a, b, c], { tohumYukle: async () => (tohumYuklendi++, sahteTohum()) });
    expect(r.kod).toBe(1);
    expect(r.hata.filter((s) => s.includes("tohumda_yok_kapi_yok"))).toHaveLength(3);
    expect([a, b, c].map(oku)).toEqual(onceki);
    expect(tohumYuklendi).toBe(1); // tohum bir kez ve yalnız gerektiğinde yüklenir
    expect(r.yaz.join("\n")).toContain("0 doğrulandı, 0 değişmedi, 3 başarısız");
  });

  test("tohum_gerekmiyorsa_yuklenmez", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ trUri: "tr://yonetmelik/5555/m1" }));
    let yuklendi = false;
    await kos([yol], { tohumYukle: async () => ((yuklendi = true), sahteTohum()) });
    expect(yuklendi).toBe(false);
  });

  test("bozuk_kural_dosyasi_basarisiz_sayilir", async () => {
    const d = geciciDizin();
    const a = dosyaYaz(d, "a.yaml", "kimlik: [bozuk\n");
    const b = dosyaYaz(d, "b.yaml", "kimlik: kvkk.test.b\ndurum: taslak\n");
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("yaml_gecersiz");
    expect(r.hata.join("\n")).toContain("kural_bicimi_gecersiz");
  });
});

// --- 5. kapı (yedek) ---------------------------------------------------------------------------------------------------------

type CagriKaydi = { ad: string; argumanlar: any; basla: number; bitis: number };

function sahteIstemci(saat: { simdi(): number; ilerlet(ms: number): void }, yanit: (ad: string, arg: any) => any, sureMs = 200) {
  const cagrilar: CagriKaydi[] = [];
  const kurulan: { url: string; anahtar: string }[] = [];
  const istemciKur = (url: URL, anahtar: string) => {
    kurulan.push({ url: url.href, anahtar });
    return {
      async cagir(ad: string, argumanlar: any) {
        const basla = saat.simdi();
        saat.ilerlet(sureMs);
        cagrilar.push({ ad, argumanlar, basla, bitis: saat.simdi() });
        return yanit(ad, argumanlar);
      },
      async kapat() {},
    };
  };
  return { istemciKur, cagrilar, kurulan };
}

function sahteSaat() {
  let t = 1_000_000;
  const beklemeler: number[] = [];
  return {
    simdi: () => t,
    ilerlet: (ms: number) => void (t += ms),
    bekle: async (ms: number) => {
      beklemeler.push(ms);
      t += ms;
    },
    beklemeler,
  };
}

const zarfSonucu = (metin: string, ek: Record<string, unknown> = {}, belgeEk: Record<string, unknown> = {}) => {
  const zarf = {
    durum: "sonuc_var",
    sebep: null,
    uyari: [],
    kaynak: "bedesten",
    kaynaklar_durumu: [{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: null }],
    belgeler: [{ kunye: { tip: "mevzuat", kaynak: "bedesten", kimlik: "bedesten_mevzuat:1" }, mime: "text/plain", metin, token_tahmini: 50, devam_imleci: null, rol: "ana", ...belgeEk }],
    ...ek,
  };
  return { content: [{ type: "text", text: JSON.stringify(zarf) }], structuredContent: zarf };
};

/** Kapının döndürdüğü madde metni: başlığı İSTENEN maddeyle aynıdır (kapı yolu başlığı denetler). */
const yonetmelikMetni = (madde: string | number) => `MADDE ${madde}- (1) Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir.`;
const maddeNo = (trUri: string): string => trUri.replace(/^.*\/m/, "");
const maddeyeGore = (_ad: string, arg: any) => zarfSonucu(yonetmelikMetni(maddeNo(arg.tr_uri)));

describe("kural-dogrula: kapı (yedek)", () => {
  test("kapi_cagrilari_araliklidir", async () => {
    const d = geciciDizin();
    const yollar = [1, 2, 3].map((i) =>
      dosyaYaz(d, `k${i}.yaml`, kuralMetni({ kimlik: `kvkk.test.k${i}`, trUri: `tr://yonetmelik/5555/m${i}`, alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." })),
    );
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, maddeyeGore);
    // --kapi verilmedi: anahtar ortamda olsa da kapı hiç kullanılmaz
    const r = await kos(yollar, { ortam: { HUKUK_MCP_TOKEN: "test-anahtari" }, saat, istemciKur: ist.istemciKur });
    expect(ist.cagrilar).toHaveLength(0);
    expect(r.kod).toBe(1);

    const r2 = await kos([...yollar, "--kapi", "https://hukuk.ornek.test/mcp"], { ortam: { HUKUK_MCP_TOKEN: "test-anahtari" }, saat, istemciKur: ist.istemciKur });
    expect(r2.hata).toEqual([]);
    expect(r2.kod).toBe(0);
    expect(ist.cagrilar).toHaveLength(3);
    for (let i = 1; i < ist.cagrilar.length; i++) expect(ist.cagrilar[i]!.basla - ist.cagrilar[i - 1]!.bitis).toBeGreaterThanOrEqual(3500);
    expect(saat.beklemeler.every((m) => m <= 3500)).toBe(true);
    expect(ist.cagrilar[0]!.ad).toBe("mevzuat_getir");
    expect(ist.cagrilar[0]!.argumanlar).toEqual({ tr_uri: "tr://yonetmelik/5555/m1", depth: "full", max_tokens: 20000 });
    expect(oku(yollar[0]!)).toContain("dogrulama_kaynagi: bedesten");
    expect(oku(yollar[0]!)).toContain(`"${sha256(normal(yonetmelikMetni(1)))}"`);
    expect(ist.kurulan).toEqual([{ url: "https://hukuk.ornek.test/mcp", anahtar: "test-anahtari" }]); // tek istemci, bir kez
  });

  test("onekli_madde_tohumda_ve_kapida_da_hata_verir: iki okuyucu da ek-m3'ü Madde 3 sanmaz, koruma tek satıra bağlı değildir (Tur 5 H1)", async () => {
    const dizin = tohum.tohumDizini(SATIRLAR);
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, maddeyeGore);
    const k = kapi.kapiKur({ url: new URL("https://hukuk.ornek.test/mcp"), anahtar: "x", uret: gateway.uret, saat, istemciKur: ist.istemciKur });
    for (const adres of ["tr://kanun/9999/ek-m3", "tr://kanun/9999/gecici-m4-a"]) {
      expect(() => tohum.tohumMetni(dizin, gateway.ayristir(adres)), adres).toThrow("onekli_madde_desteklenmiyor");
      expect(await k.getir(gateway.ayristir(adres)), adres).toEqual({ durum: "basarisiz", kod: "onekli_madde_desteklenmiyor" });
    }
    expect(ist.cagrilar).toEqual([]);
  });

  test("ilk_cagridan_once_beklenmez_sonrakiler_bitisten_itibaren_3500_ms", async () => {
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, maddeyeGore, 4000); // süre uzun olsa da aralık çağrının BİTİŞİNDEN sayılır
    const k = kapi.kapiKur({ url: new URL("https://hukuk.ornek.test/mcp"), anahtar: "x", uret: gateway.uret, saat, istemciKur: ist.istemciKur });
    await k.getir(gateway.ayristir("tr://yonetmelik/5555/m1"));
    expect(saat.beklemeler).toEqual([]);
    await k.getir(gateway.ayristir("tr://yonetmelik/5555/m2"));
    await k.getir(gateway.ayristir("tr://yonetmelik/5555/m3"));
    expect(saat.beklemeler).toEqual([3500, 3500]);
    expect(ist.cagrilar).toHaveLength(3);
    // sahte saat dışarıdan ilerletilirse (araya başka iş girerse) yalnız kalan süre beklenir
    saat.ilerlet(1000);
    await k.getir(gateway.ayristir("tr://yonetmelik/5555/m4"));
    expect(saat.beklemeler).toEqual([3500, 3500, 2500]);
  });

  test("kapi_en_cok_50_cagri_yapar_ve_ayni_madde_bir_kez_istenir", async () => {
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, maddeyeGore);
    const k = kapi.kapiKur({ url: new URL("https://hukuk.ornek.test/mcp"), anahtar: "x", uret: gateway.uret, saat, istemciKur: ist.istemciKur });
    const sonuclar: any[] = [];
    for (let i = 1; i <= 55; i++) sonuclar.push(await k.getir(gateway.ayristir(`tr://kanun/5555/m${i}`)));
    expect(ist.cagrilar).toHaveLength(50);
    expect(k.cagriSayisi()).toBe(50);
    expect(sonuclar.slice(0, 50).every((s) => s.durum === "bulundu")).toBe(true);
    expect(sonuclar.slice(50)).toEqual(Array(5).fill({ durum: "basarisiz", kod: "kapi_cagri_siniri" }));
    // aynı madde yeniden istenmez (sonuç hatırlanır)
    expect(await k.getir(gateway.ayristir("tr://kanun/5555/m1/f1"))).toMatchObject({ durum: "bulundu" });
    expect(ist.cagrilar).toHaveLength(50);
    for (let i = 1; i < ist.cagrilar.length; i++) expect(ist.cagrilar[i]!.basla - ist.cagrilar[i - 1]!.bitis).toBeGreaterThanOrEqual(3500);
  });

  test("kapi_yaniti_guvensizse_dogrulama_dayanagi_olmaz", async () => {
    const saat = sahteSaat();
    const yanitlar: Record<string, any> = {
      "5555/m1": zarfSonucu(yonetmelikMetni(1), { uyari: ["eslesme_belirsiz"] }),
      "5555/m2": zarfSonucu(yonetmelikMetni(2), {}, { devam_imleci: "imlec" }),
      "5555/m3": zarfSonucu("", { durum: "kaynak_erisilemedi", sebep: "kaynak_erisilemedi", belgeler: [] }),
      "5555/m4": zarfSonucu("", { durum: "sonuc_yok", belgeler: [] }),
      "5555/m5": { content: [{ type: "text", text: "Geçersiz girdi" }], isError: true },
      "5555/m6": zarfSonucu(yonetmelikMetni(6), {}, { kunye: null }), // kaynak belirsiz
      "5555/m7": zarfSonucu(yonetmelikMetni(99)), // başka maddenin metni
      "5555/m8": zarfSonucu("Başlıksız bir metin: yedi gün içinde bildirilir."), // madde başlığı yok
      "5555/m9": zarfSonucu(yonetmelikMetni(9), { uyari: ["mulga_mevzuat"] }), // F5: dayanağın mevzuatı yürürlükten kalkmış; kapı eski metni verir
    };
    const ist = sahteIstemci(saat, (_ad, arg) => yanitlar[arg.tr_uri.replace("tr://yonetmelik/", "")]);
    const k = kapi.kapiKur({ url: new URL("https://hukuk.ornek.test/mcp"), anahtar: "x", uret: gateway.uret, saat, istemciKur: ist.istemciKur });
    const kodlar: string[] = [];
    for (let i = 1; i <= 9; i++) kodlar.push((await k.getir(gateway.ayristir(`tr://yonetmelik/5555/m${i}`))).kod);
    expect(kodlar).toEqual(["kapi_eslesme_belirsiz", "kapi_metin_kesik", "kapi_kaynak_erisilemedi", "kapi_sonuc_yok", "kapi_arac_hatasi", "kapi_kaynak_belirsiz", "madde_eslesmedi", "madde_eslesmedi", "kapi_mulga_mevzuat"]);
    // desteklenmeyen tür ve madde numarasız adres çağrı yapmaz
    const once = ist.cagrilar.length;
    expect((await k.getir(gateway.ayristir("tr://aym/norm/2020-1"))).kod).toBe("kapi_tur_desteklenmiyor");
    expect((await k.getir(gateway.ayristir("tr://mulga/818/m125"))).kod).toBe("kapi_tur_desteklenmiyor"); // mülga mevzuat kural dayanağı olamaz
    expect((await k.getir(gateway.ayristir("tr://yonetmelik/5555"))).kod).toBe("madde_yok");
    expect(ist.cagrilar).toHaveLength(once);
  });

  test("kurul_adresi_kurum_karari_getir_ile_istenir", async () => {
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, () => zarfSonucu("Kurul kararı metni burada yer alır.", {}, { kunye: { tip: "kunye", kaynak: "kvkk", kimlik: "kvkk:2024-1" } }));
    const k = kapi.kapiKur({ url: new URL("https://hukuk.ornek.test/mcp"), anahtar: "x", uret: gateway.uret, saat, istemciKur: ist.istemciKur });
    const s = await k.getir(gateway.ayristir("tr://kurul/kvkk/2024-1"));
    expect(s).toEqual({ durum: "bulundu", metin: "Kurul kararı metni burada yer alır.", kaynak: "kvkk" });
    expect(ist.cagrilar[0]).toMatchObject({ ad: "kurum_karari_getir", argumanlar: { kurum: "kvkk", karar_id: "2024-1" } });
    expect((await k.getir(gateway.ayristir("tr://kurul/rekabet/2024-2"))).kod).toBe("kapi_kaynak_belirsiz"); // şemada rekabet kaynağı yok
  });

  test("tohumda_olan_madde_icin_kapi_cagrilmaz", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni());
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, () => zarfSonucu("YANLIŞ"));
    const r = await kos([yol, "--kapi", "https://hukuk.ornek.test/mcp"], { ortam: { HUKUK_MCP_TOKEN: "t" }, saat, istemciKur: ist.istemciKur });
    expect(r.kod).toBe(0);
    expect(ist.cagrilar).toHaveLength(0);
    expect(oku(yol)).toContain("dogrulama_kaynagi: arsiv_tohum");
  });

  test("tohumda_belirsiz_madde_kapidan_cozulur", async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ trUri: "tr://kanun/7777/m1", alinti: "Kapının getirdiği metin bu cümleyi içerir elbette." }));
    const saat = sahteSaat();
    // zarfı kapının gerçek aracı üretir (S2-M1): metin mevzuat.gov.tr'den gelir ama künye Bedesten'indir
    const ist = sahteIstemci(saat, gercekMevzuatGetir({ no: "7777", govMetni: "MADDE 1- (1) Kapının getirdiği metin bu cümleyi içerir elbette.\nMADDE 2- (1) Komşu madde." }));
    const r = await kos([yol, "--kapi", "https://hukuk.ornek.test/mcp"], { ortam: { HUKUK_MCP_TOKEN: "t" }, saat, istemciKur: ist.istemciKur });
    expect(r.kod).toBe(0);
    expect(ist.cagrilar[0]!.argumanlar.tr_uri).toBe("tr://kanun/7777/m1");
    expect(oku(yol)).toContain("dogrulama_kaynagi: mevzuat_gov");
  });
});

// --- 6. anahtar ve adres güvenliği ---------------------------------------------------------------------------------------------

const GIZLI = "GIZLI-ANAHTAR-0123456789-abcdef";

function cli(argumanlar: string[], ortam: Record<string, string> = {}) {
  const s = spawnSync(process.execPath, [join(GATEWAY, "scripts", "kural-dogrula.mjs"), ...argumanlar], {
    cwd: GATEWAY,
    encoding: "utf-8",
    timeout: 50_000,
    env: { ...process.env, HUKUK_MCP_TOKEN: "", ...ortam },
  });
  return { kod: s.status, cikti: `${s.stdout}\n${s.stderr}` };
}

describe("kural-dogrula: anahtar komut satırından alınmaz", () => {
  test("anahtar_komut_satirindan_alinmaz", { timeout: 300_000 }, async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni());
    for (const bayrak of [["--token", GIZLI], [`--token=${GIZLI}`], ["--anahtar", GIZLI], [`--api-key=${GIZLI}`], ["--kapi", "https://hukuk.ornek.test/mcp", "--bearer", GIZLI]]) {
      const r = cli([yol, ...bayrak]);
      expect(r.kod).toBe(2);
      expect(r.cikti).toContain("bilinmeyen seçenek");
      expect(r.cikti).not.toContain(GIZLI);
    }
    // iletide anahtarın ortam değişkeninden geleceği söylenir
    expect(cli([yol, `--token=${GIZLI}`]).cikti).toContain("HUKUK_MCP_TOKEN");
    expect(oku(yol)).toBe(kuralMetni()); // hiçbir şey çalışmadı

    // --kapi anahtarsız çalışmaz; adres anahtar taşıyamaz
    const anahtarsiz = cli([yol, "--kapi", "https://hukuk.ornek.test/mcp"]);
    expect(anahtarsiz.kod).toBe(2);
    expect(anahtarsiz.cikti).toContain("HUKUK_MCP_TOKEN");
    for (const adres of [`https://hukuk.ornek.test/mcp?token=${GIZLI}`, `https://kullanici:${GIZLI}@hukuk.ornek.test/mcp`, `http://hukuk.ornek.test/mcp#${GIZLI}`, `http://hukuk.ornek.test/mcp/${GIZLI}`, `ftp://hukuk.ornek.test/${GIZLI}`, GIZLI]) {
      const r = cli([yol, "--kapi", adres], { HUKUK_MCP_TOKEN: GIZLI });
      expect(r.kod).toBe(2);
      expect(r.cikti).not.toContain(GIZLI);
    }
    expect(oku(yol)).toBe(kuralMetni());
  });

  test("kapi_adresi_dogrulamasi", () => {
    expect(() => kapi.kapiAdresi("https://hukuk.ornek.test/mcp")).not.toThrow();
    expect(() => kapi.kapiAdresi("http://127.0.0.1:8787/mcp")).not.toThrow();
    expect(() => kapi.kapiAdresi("http://localhost:8787/mcp")).not.toThrow();
    for (const kotu of ["http://hukuk.ornek.test/mcp", "ftp://x/mcp", "https://x/mcp?a=b", "https://u:p@x/mcp", "https://x/mcp#a", "not a url", ""]) {
      expect(() => kapi.kapiAdresi(kotu), kotu).toThrow();
    }
  });

  test("komut_satiri_hatalari", { timeout: 300_000 }, () => {
    expect(cli([]).kod).toBe(2);
    expect(cli(["--kapi"]).kod).toBe(2);
    expect(cli(["--kapi", "--x"]).kod).toBe(2);
    expect(cli(["yok-boyle-bir-yol.yaml"]).kod).toBe(2);
    expect(cli(["yok-boyle-bir-yol.yaml"]).cikti).toContain("yol bulunamadı");
    expect(cli(["yok-boyle-bir-yol.yaml"]).cikti).not.toContain("yok-boyle"); // yol yankılanmaz
    expect(cli([join(GATEWAY, "package.json")]).cikti).not.toContain("package.json");
  });

  test("anahtar_yalniz_authorization_basliginda_gider_ve_hicbir_yere_yazilmaz", { timeout: 300_000 }, async () => {
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kuralMetni({ trUri: "tr://yonetmelik/5555/m1", alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." }));
    const sunucu = await sahteKapiSunucusu(GIZLI, (uri) => zarfSonucu(yonetmelikMetni(maddeNo(uri))).structuredContent);
    try {
      const saat = sahteSaat();
      const r = await kos([yol, "--kapi", sunucu.url], { ortam: { HUKUK_MCP_TOKEN: GIZLI }, saat });
      expect(r.hata).toEqual([]);
      expect(r.kod).toBe(0);
      expect(r.hepsi).not.toContain(GIZLI);
      expect(oku(yol)).not.toContain(GIZLI);
      // sunucu anahtarı yalnız Authorization başlığında gördü; araç çağrısı kuralına uygun
      expect(sunucu.istekler.length).toBeGreaterThan(0);
      expect(sunucu.istekler.every((i) => i.yetki === `Bearer ${GIZLI}`)).toBe(true);
      expect(sunucu.araclar).toEqual([{ tr_uri: "tr://yonetmelik/5555/m1", depth: "full", max_tokens: 20000 }]);
      expect(oku(yol)).toContain("dogrulama_kaynagi: bedesten");

      // yanlış anahtar: kapı 401 döner; kural taslak kalır, çıktıda anahtar yok, ikinci çağrı denenmez
      const yol2 = dosyaYaz(geciciDizin(), "b.yaml", kuralMetni({ trUri: "tr://yonetmelik/5555/m1", alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." }));
      const yanlis = await kos([yol2, "--kapi", sunucu.url], { ortam: { HUKUK_MCP_TOKEN: "yanlis-anahtar" }, saat });
      expect(yanlis.kod).toBe(1);
      expect(yanlis.hata.join("\n")).toContain("kapi_yetkisiz");
      expect(yanlis.hepsi).not.toContain("yanlis-anahtar");
      expect(oku(yol2)).toBe(kuralMetni({ trUri: "tr://yonetmelik/5555/m1", alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." }));
    } finally {
      await sunucu.kapat();
    }
  });
});

// --- gerçek SDK sunucusu (127.0.0.1) ------------------------------------------------------------------------------------------

const govdeOku = (req: IncomingMessage): Promise<string> =>
  new Promise((coz, red) => {
    const parcalar: Buffer[] = [];
    req.on("data", (p: Buffer) => parcalar.push(p));
    req.on("end", () => coz(Buffer.concat(parcalar).toString("utf8")));
    req.on("error", red);
  });

/** Gerçek MCP SDK sunucusu (durumsuz Streamable HTTP, JSON yanıt); `mevzuat_getir` aracını sunar. */
async function sahteKapiSunucusu(anahtar: string, zarfUret: (trUri: string) => unknown) {
  const istekler: { yetki: string | undefined; yontem: string | undefined }[] = [];
  const araclar: any[] = [];
  const sunucu: Server = createServer(async (req, res) => {
    istekler.push({ yetki: req.headers.authorization, yontem: req.method });
    if (req.headers.authorization !== `Bearer ${anahtar}`) {
      res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "yetkisiz" }, id: null }));
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { allow: "POST" }).end();
      return;
    }
    const govde = JSON.parse(await govdeOku(req));
    const mcp = new McpServer({ name: "sahte-kapi", version: "0.0.0" });
    mcp.registerTool("mevzuat_getir", { description: "sahte", inputSchema: { tr_uri: z.string(), depth: z.string().optional(), max_tokens: z.number().optional() } }, async (girdi) => {
      araclar.push(girdi);
      const zarf = zarfUret(girdi.tr_uri);
      return { content: [{ type: "text" as const, text: JSON.stringify(zarf) }], structuredContent: zarf as Record<string, unknown> };
    });
    const tasima = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void tasima.close();
      void mcp.close();
    });
    await mcp.connect(tasima);
    await tasima.handleRequest(req, res, govde);
  });
  await new Promise<void>((coz) => sunucu.listen(0, "127.0.0.1", coz));
  const { port } = sunucu.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    istekler,
    araclar,
    kapat: () =>
      new Promise<void>((coz) => {
        sunucu.closeAllConnections();
        sunucu.close(() => coz());
      }),
  };
}

// --- 7. yazma güvenliği ------------------------------------------------------------------------------------------------------

describe("kural-dogrula: yazma", () => {
  test("yalniz_kendi_dosyasini_yazar", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.deneme", parametreler: "\n  - { ad: bildirim_suresi, deger: 5, birim: is_gunu, olcum_baslangici: sozlesme_imza_tarihi }" });
    const yol = dosyaYaz(d, "kvkk.test.deneme.yaml", kaynak);
    const kardes = kuralMetni({ kimlik: "kvkk.test.kardes" }); // doğrulanabilir ama ARGÜMANDA YOK
    const kardesYol = dosyaYaz(d, "kvkk.test.kardes.yaml", kardes);
    const inceleme = dosyaYaz(d, "kvkk.test.deneme.inceleme.md", "# İnceleme\n## Karar: onay\n");
    const notlar = dosyaYaz(d, "NOT.txt", "dokunma");

    const r = await kos([yol]);
    expect(r.kod).toBe(0);

    // başkasının dosyaları aynen
    expect(oku(kardesYol)).toBe(kardes);
    expect(oku(inceleme)).toBe("# İnceleme\n## Karar: onay\n");
    expect(oku(notlar)).toBe("dokunma");

    // yalnız dört değer değişti: durum + dayanağın üç alanı; yorumlar, sıra, katlanmış blok, satır içi yorumlar aynen
    const eski = satirlar(kaynak);
    const yeni = satirlar(oku(yol));
    expect(yeni).toHaveLength(eski.length);
    const farkli = eski.map((s, i) => [s, yeni[i]!] as const).filter(([a, b]) => a !== b);
    expect(farkli.map(([a]) => a.trim().split(":")[0])).toEqual(["metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi", "durum"]);
    expect(yeni[0]).toBe("# TEST KURALI: yorum satırı korunmalı");
    expect(yeni).toContain("surum: 3   # satır içi yorum");
    expect(yeni).toContain("    - kisisel_veri: true   # tetik yorumu");
    expect(yeni).toContain("  TEST: birinci satır,");
    expect(yeni).toContain("  ikinci satır (katlanmış blok).");
    expect(yeni.findIndex((s) => s.startsWith("tetik:"))).toBe(eski.findIndex((s) => s.startsWith("tetik:")));
    expect(yeni.findIndex((s) => s.startsWith("durum:"))).toBe(eski.findIndex((s) => s.startsWith("durum:")));
  });

  test("yazilan_deger_kural_semasina_uyar_ve_ikinci_calistirma_degismedi", async () => {
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kuralMetni());
    expect((await kos([yol])).kod).toBe(0);
    const bir = oku(yol);
    const { parse } = await import("yaml");
    const kural = parse(bir);
    expect(kural.durum).toBe("kaynak_dogrulandi");
    expect(kural.dayanaklar[0].metin_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(kural.dayanaklar[0].dogrulama_tarihi).toBe(TOHUM_KANIT);
    expect(typeof kural.dayanaklar[0].dogrulama_tarihi).toBe("string");
    expect(kural.dayanaklar[0].dogrulama_kaynagi).toBe("arsiv_tohum");
    const r2 = await kos([yol]);
    expect(r2.kod).toBe(0);
    expect(r2.yaz.join("\n")).toContain("DEĞİŞMEDİ");
    expect(oku(yol)).toBe(bir);
  });

  test("crlf_bom_ve_bos_degerler_korunur", async () => {
    const d = geciciDizin();
    const crlf = kuralMetni({ kimlik: "kvkk.test.a" }).replace(/\n/g, "\r\n");
    const a = dosyaYaz(d, "a.yaml", crlf);
    const bom = "\uFEFF" + kuralMetni({ kimlik: "kvkk.test.b" });
    const b = dosyaYaz(d, "b.yaml", bom);
    // boş değerler (`anahtar:` ve altında değer yok) ve alıntı önceden doldurulmuş eski değerler
    const bos = kuralMetni({ kimlik: "kvkk.test.c" })
      .replace("metin_sha256: null", "metin_sha256:")
      .replace("dogrulama_tarihi: null", "dogrulama_tarihi:   # yorum")
      .replace("dogrulama_kaynagi: null", "dogrulama_kaynagi:");
    const c = dosyaYaz(d, "c.yaml", bos);
    const eskiDeger = kuralMetni({ kimlik: "kvkk.test.d" })
      .replace("metin_sha256: null", `metin_sha256: '${"a".repeat(64)}'`)
      .replace("dogrulama_tarihi: null", "dogrulama_tarihi: 2025-01-01 # eski")
      .replace("dogrulama_kaynagi: null", "dogrulama_kaynagi: mevzuat_gov");
    const e = dosyaYaz(d, "d.yaml", eskiDeger);
    const r = await kos([a, b, c, e]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);

    const a2 = oku(a);
    expect(a2.includes("\r\n")).toBe(true);
    expect(a2.replace(/\r\n/g, "").includes("\n")).toBe(false); // tek bir çıplak LF yok
    expect(a2).toContain("durum: kaynak_dogrulandi   # durum yorumu\r\n");
    expect(oku(b).startsWith("\uFEFF# TEST KURALI")).toBe(true);
    expect(oku(b)).toContain("durum: kaynak_dogrulandi");
    const c2 = oku(c);
    expect(c2).toMatch(/metin_sha256: "[0-9a-f]{64}"\n/);
    expect(c2).toContain(`dogrulama_tarihi: ${TOHUM_KANIT}   # yorum`);
    expect(c2).toContain("dogrulama_kaynagi: arsiv_tohum\n");
    const e2 = oku(e);
    expect(e2).toContain(`dogrulama_tarihi: ${TOHUM_KANIT} # eski`);
    expect(e2).toContain("dogrulama_kaynagi: arsiv_tohum");
    expect(e2).not.toContain("a".repeat(64));
  });

  test("yama_gecersizse_ya_da_tutarsizsa_yazilmaz", () => {
    expect(() => yaml_yama.yamala("a: [1, 2\n", [])).toThrow(); // geçersiz yaml
    expect(() => yaml_yama.yamala("a: {x: 1}\n", [{ yol: ["a"], deger: "z", yazim: "z" }])).toThrow(); // skaler değil
    expect(() => yaml_yama.yamala("a: 1\n", [{ yol: ["b"], deger: "z", yazim: "z" }])).toThrow(); // düğüm yok
    expect(() => yaml_yama.yamala("a: 1\n", [{ yol: ["a"], deger: "x", yazim: "x\ny: 2" }])).toThrow(); // çok satırlı yama
    expect(() => yaml_yama.yamala("a: 1\n", [{ yol: ["a"], deger: "x", yazim: "{y: 1}" }])).toThrow(); // yazılan değer beklenenden farklı okunur
    expect(yaml_yama.yamala("a: 1   # yorum\nb: 2\n", [{ yol: ["a"], deger: 5, yazim: "5" }])).toBe("a: 5   # yorum\nb: 2\n");
    expect(yaml_yama.yamala("a:\nb: 2\n", [{ yol: ["a"], deger: "x", yazim: "x" }])).toBe("a: x\nb: 2\n");
  });
});

// --- 8. tohum indirme (sahte fetch) --------------------------------------------------------------------------------------------

describe("kural-dogrula: tohum indirme", () => {
  const govde = (bayt: Uint8Array, durum = 200, ek: Record<string, string> = {}) => async () => new Response(bayt as BodyInit, { status: durum, headers: ek });

  test("sha_uyusmuyorsa_dosya_yazilmaz", async () => {
    const onbellek = join(geciciDizin(), "onbellek");
    const sahte = new Uint8Array(tohum.TOHUM.bayt).fill(7); // doğru boyut, yanlış içerik
    await expect(tohum.tohumIndir({ onbellek, fetchIslevi: govde(sahte) })).rejects.toMatchObject({ kod: "tohum_sha_uyusmuyor" });
    await expect(tohum.tohumYukle({ onbellek, indir: false })).rejects.toMatchObject({ kod: "tohum_onbellekte_yok" });
    expect(() => readFileSync(join(onbellek, `maddeler-${tohum.TOHUM.commit.slice(0, 12)}.parquet`))).toThrow();
  });

  test("boyut_uyusmuyorsa_ve_hata_durumunda_reddedilir", async () => {
    const onbellek = join(geciciDizin(), "onbellek");
    await expect(tohum.tohumIndir({ onbellek, fetchIslevi: govde(new Uint8Array(10)) })).rejects.toMatchObject({ kod: "tohum_boyut_uyusmuyor" });
    await expect(tohum.tohumIndir({ onbellek, fetchIslevi: govde(new Uint8Array(tohum.TOHUM.bayt + 5)) })).rejects.toMatchObject({ kod: "tohum_boyut_uyusmuyor" });
    await expect(tohum.tohumIndir({ onbellek, fetchIslevi: govde(new Uint8Array(1), 503) })).rejects.toMatchObject({ kod: "tohum_indirilemedi" });
    await expect(
      tohum.tohumIndir({
        onbellek,
        fetchIslevi: async () => {
          throw new Error("ağ yok");
        },
      }),
    ).rejects.toMatchObject({ kod: "tohum_indirilemedi" });
  });

  test("indirme_adresi_sabit_commit_ve_tek_istek", async () => {
    const istekler: string[] = [];
    await tohum.tohumIndir({
      onbellek: join(geciciDizin(), "o"),
      fetchIslevi: async (url: string) => {
        istekler.push(url);
        return new Response(new Uint8Array(3), { status: 200 });
      },
    }).catch(() => undefined);
    expect(istekler).toEqual(["https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi/resolve/2dc6169aeac1fa82ed39763c928c92f166ce2233/mevzuat/maddeler.parquet"]);
    expect(tohum.TOHUM.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

// --- 9. düzeltme turu 1 ------------------------------------------------------------------------------------------------------

const parametre = (deger: unknown, ...alintilar: string[]) =>
  dogrulama.parametreAlintida(
    deger,
    alintilar.map((ham) => ({ ham, normal: normal(ham) })),
    gateway.normalMetin,
  );

describe("kural-dogrula: düzeltme turu 1 (yanlış eşleşmeler)", () => {
  test("I1_sayi_gibi_dizge_deger_sayi_yolundan_gecer", () => {
    // "5" dizgesi 1,5 ve tarih içindeki 5'i kanıt saymaz
    expect(parametre("5", "1,5 milyon lira")).toBe("yok");
    expect(parametre("5", "2/5/2024 tarihinde")).toBe("yok");
    expect(parametre("2", "12 ay içinde")).toBe("yok");
    expect(parametre("2", "2/5/2024 tarihinde")).toBe("yok");
    expect(parametre("5", "süre 5 gündür")).toBe("var");
    expect(parametre("5", "süre beş gündür")).toBe("var"); // dizge de sayıdır: yazıyla da geçebilir
    // "beş" dizgesi bileşik sayının parçası değildir
    expect(parametre("beş", "on beş gün")).toBe("yok");
    expect(parametre("beş", "yirmi beş gün")).toBe("yok");
    expect(parametre("beş", "iki bin beş lira")).toBe("yok");
    expect(parametre("beş", "beş yüz lira")).toBe("yok");
    expect(parametre("beş", "beş gün")).toBe("var");
    expect(parametre("beş", "süre 5 gündür")).toBe("var");
    expect(parametre("yirmi beş", "25 çalışan")).toBe("var");
    expect(parametre("yirmi beş", "yüz yirmi beş çalışan")).toBe("yok");
    // bin ayraçlı ve ondalık dizgeler
    expect(parametre("1.000", "1.000 lirayı aşan")).toBe("var");
    expect(parametre("1.000", "11.000 lirayı aşan")).toBe("yok");
    expect(parametre("0,5", "0,5 oranında")).toBe("var");
    expect(parametre("0,5", "10,5 oranında")).toBe("yok");
    // sayı sözcüğü içeren çok belirteçli dizge aynı sınırla aranır; rakam içeren karışık dizge ham metinde sayı sınırlarıyla
    expect(parametre("beş iş günü", "on beş iş günü içinde")).toBe("yok");
    expect(parametre("beş iş günü", "beş iş günü içinde")).toBe("var");
    expect(parametre("5 iş günü", "1,5 iş günü")).toBe("yok");
    expect(parametre("5 iş günü", "süre 5 iş günü içinde")).toBe("var");
    expect(parametre("5 iş günü", "süre 25 iş günü içinde")).toBe("yok");
    // sayı olmayan dizgeler eskisi gibi
    expect(parametre("yazılı", "Bildirim yazılı yapılır")).toBe("var");
    expect(parametre("is_gunu", "beş iş günü")).toBe("yok");
  });

  test("I1_dizge_deger_kuralda_sahte_dogrulama_uretmez", async () => {
    const kaynak = kuralMetni({ parametreler: "\n  - { ad: s, deger: \"5\", birim: is_gunu, olcum_baslangici: null }", alinti: "Sözleşme, imzalanmasından itibaren on beş iş günü içinde Kuruma bildirilir." });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const sahte = tohum.tohumDizini([satir("KANUN", "9999", "3", "MADDE 3- (1) Deneme.\n(2) Sözleşme, imzalanmasından itibaren on beş iş günü içinde Kuruma bildirilir.")]);
    const r = await kos([yol], { tohumYukle: async () => sahte });
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("parametreler[0]: parametre_alintida_yok");
    expect(oku(yol)).toBe(kaynak);
  });

  test("I2_sayi_olmayan_rakamlar_sayilmaz", () => {
    // fıkra ve bent işaretleri
    expect(parametre(5, "(5) Standart sözleşme, imzalanır ve bildirilir.")).toBe("yok");
    expect(parametre(1, "a) 1) Standart sözleşme imzalanır")).toBe("yok");
    expect(parametre(5, "Sözleşme imzalanır. (5) Standart sözleşme bildirilir")).toBe("yok");
    expect(parametre(5, "Sözleşme imzalanır;\n5) Standart sözleşme bildirilir")).toBe("yok");
    expect(parametre(3, "bildirilir: (3) Kayıt tutulur")).toBe("yok");
    // sözcükle yazılmış tarihler
    expect(parametre(2, "2 Mart 2024 tarihinde")).toBe("yok");
    expect(parametre(2024, "2 Mart 2024 tarihinde")).toBe("yok");
    expect(parametre(5, "5 Mart tarihinde")).toBe("yok");
    expect(parametre(15, "15 Eylül 2023 tarihli Kurul kararı")).toBe("yok");
    expect(parametre(12, "12 Ağustos 2020 tarihli")).toBe("yok");
    expect(parametre(3, "3 KASIM 2020 tarihli")).toBe("yok");
    // harf ekli madde numarası
    expect(parametre(5, "5/A maddesi uyarınca")).toBe("yok");
    expect(parametre(5, "5/a maddesi uyarınca")).toBe("yok");
    // gerçek nicelikler korunur: sözcüğün ardındaki parantezli rakam, tarih sözcüğünün yanındaki başka sayı
    expect(parametre(5, "beş (5) iş günü içinde")).toBe("var");
    expect(parametre(120, "yüz yirmi (120) gün içinde")).toBe("var");
    expect(parametre(30, "2 Mart 2024 tarihinden itibaren 30 gün içinde")).toBe("var");
    expect(parametre(5, "Bildirilir. Süre 5 gündür")).toBe("var");
  });

  test("I3_bin_ve_uzeri_bilesik_sayilar_yazi_yolundan_sizmaz", () => {
    expect(parametre(5, "iki bin beş lira")).toBe("yok");
    expect(parametre(20, "bin yirmi lira")).toBe("yok");
    expect(parametre(1, "bin bir gün")).toBe("yok");
    expect(parametre(100, "bin yüz lira")).toBe("yok");
    expect(parametre(1, "iki bin bir yıl")).toBe("yok");
    expect(parametre(5, "bir milyon beş yüz bin lira")).toBe("yok");
    expect(parametre(10, "bir milyar on lira")).toBe("yok");
    expect(parametre(5, "beş lira")).toBe("var");
    expect(parametre(20, "yirmi lira")).toBe("var");
    expect(parametre(100, "yüz lira")).toBe("var");
    expect(parametre(1, "bir yıl içinde")).toBe("var");
  });

  test("M1_numarasiz_maddede_fikra_istenirse_bilgi_satiri", async () => {
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kuralMetni({ trUri: "tr://kanun/9999/m7/f2", alinti: "Numarasız fıkralı eski metin. Süre otuz gündür." }));
    const r = await kos([yol]);
    expect(r.kod).toBe(0);
    expect(r.yaz).toContain("kvkk.test.deneme: bilgi dayanaklar[0]: fikra_daraltilamadi");
  });

  test("M2_tohum_satirina_sizan_ikinci_madde_basligindan_kesilir", async () => {
    const sizan = "MADDE 3- (1) Birinci madde metni yedi gün içinde bildirilir.\nSızan başlık:\nMadde 3/a – (Ek: 1/1/2020-1 md.)\nKomşu madde metni otuz gün içinde yapılır.";
    const kesik = "MADDE 3- (1) Birinci madde metni yedi gün içinde bildirilir.\nSızan başlık:";
    expect(dogrulama.maddeyiKes(sizan)).toBe(kesik);
    const seed = tohum.tohumDizini([satir("KANUN", "6666", "3", sizan)]);
    const d = geciciDizin();
    const kendi = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/6666/m3", alinti: "Birinci madde metni yedi gün içinde bildirilir." }));
    const komsu = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", trUri: "tr://kanun/6666/m3", alinti: "Komşu madde metni otuz gün içinde yapılır." }));
    const komsuParametre = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", trUri: "tr://kanun/6666/m3", alinti: "Birinci madde metni yedi gün içinde bildirilir.", parametreler: "\n  - { ad: s, deger: 30, birim: gun, olcum_baslangici: null }" }));
    const r = await kos([kendi, komsu, komsuParametre], { tohumYukle: async () => seed });
    expect(r.kod).toBe(1);
    expect(oku(kendi)).toContain(`"${sha256(normal(kesik))}"`); // parmak izi kesilmiş metinden
    expect(oku(kendi)).not.toContain(sha256(normal(sizan)));
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (taslak kalır) — dayanaklar[0]: alinti_bulunamadi"); // komşu maddenin cümlesi bu maddenin alıntısı olamaz
    expect(r.hata.join("\n")).toContain("kvkk.test.c: BAŞARISIZ (taslak kalır) — parametreler[0]: parametre_alintida_yok");
  });

  test("M2_madde_kesme_kurallari", () => {
    const kes = dogrulama.maddeyiKes;
    expect(kes(MADDE_3)).toBe(MADDE_3); // ikinci başlık yok
    expect(kes("MADDE 4- (1) A.\n(2) 5 inci maddeye göre\nMadde 5 uyarınca B.")).toBe("MADDE 4- (1) A.\n(2) 5 inci maddeye göre\nMadde 5 uyarınca B."); // dizgi başlık değil (tire yok)
    expect(kes("MADDE 4- A.\r\nMADDE 5- B.")).toBe("MADDE 4- A."); // CRLF
    expect(kes("MADDE 4/A- A.\nmadde 4/b – B.".replace("madde", "Madde"))).toBe("MADDE 4/A- A.");
    expect(kes("Başlıksız metin.\nMADDE 9- Komşu.")).toBe("Başlıksız metin."); // baştaki başlık eksikse ilk başlıkta kesilir
    expect(dogrulama.baslikMaddeNo("MADDE 4/A- X")).toBe("4-a");
    expect(dogrulama.baslikMaddeNo("Kanun adı\nMadde 53 – X")).toBe("53");
    expect(dogrulama.baslikMaddeNo("başlıksız")).toBeNull();
  });

  test("M4_yazma_atomik_gecici_dosya_kalmaz_ve_basarisizlikta_ozgun_durur", async () => {
    const d = geciciDizin();
    const yol = dosyaYaz(d, "kvkk.test.deneme.yaml", kuralMetni());
    const r = await kos([yol]);
    expect(r.kod).toBe(0);
    expect(readdirSync(d)).toEqual(["kvkk.test.deneme.yaml"]); // geçici dosya kalmadı

    // geçici dosya yolu kullanılamıyorsa (dizin) yazma başarısız olur; özgün dosya bozulmaz
    const d2 = geciciDizin();
    const kaynak = kuralMetni();
    const yol2 = dosyaYaz(d2, "kvkk.test.deneme.yaml", kaynak);
    mkdirSync(`${yol2}.${process.pid}.tmp`);
    const r2 = await kos([yol2]);
    expect(r2.kod).toBe(1);
    expect(r2.hata.join("\n")).toContain("dosya_yazilamadi");
    expect(oku(yol2)).toBe(kaynak);
  });

  test("M7_kapi_baska_maddenin_metnini_dondururse_taslak_kalir", async () => {
    const kaynak = kuralMetni({ trUri: "tr://yonetmelik/5555/m1", alinti: "Veri sorumlusu, ihlali öğrendiği tarihten itibaren yetmiş iki saat içinde Kurula bildirir." });
    const yol = dosyaYaz(geciciDizin(), "a.yaml", kaynak);
    const saat = sahteSaat();
    const ist = sahteIstemci(saat, () => zarfSonucu(yonetmelikMetni(2))); // m1 istendi, m2 geldi
    const r = await kos([yol, "--kapi", "https://hukuk.ornek.test/mcp"], { ortam: { HUKUK_MCP_TOKEN: "t" }, saat, istemciKur: ist.istemciKur });
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("dayanaklar[0]: madde_eslesmedi");
    expect(oku(yol)).toBe(kaynak);
  });

  test("M7_parmak_izi_yalniz_ayni_kaynakta_karsilastirilir", async () => {
    const kapiMetni = "MADDE 3- (1) Kapının getirdiği madde metni, tohumdakinden biraz farklıdır. Süre yedi gündür.";
    const kapiAlinti = "Kapının getirdiği madde metni, tohumdakinden biraz farklıdır.";
    const saat = sahteSaat();
    const kapiyaGit = (metin: string) => sahteIstemci(saat, () => zarfSonucu(metin, {}, { kunye: { tip: "mevzuat", kaynak: "bedesten", kimlik: "bedesten_mevzuat:1" } }));
    const argumanlar = ["--kapi", "https://hukuk.ornek.test/mcp"];
    const ortam = { HUKUK_MCP_TOKEN: "t" };

    // kapıdan doğrulanmış kural (bedesten), tohumda aynı madde var ama metni farklı: --kapi YOK → tohumla karşılaştırılmaz, sahte hata yok
    const d = geciciDizin();
    const kural = kuralMetni({ kimlik: "kvkk.test.k", durum: "kaynak_dogrulandi", kaynak: "bedesten", trUri: "tr://kanun/9999/m3", alinti: "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.", sha: sha256(normal(kapiMetni)) });
    const yol = dosyaYaz(d, "k.yaml", kural);
    const r1 = await kos([yol]);
    expect(r1.kod).toBe(0);
    expect(r1.hata).toEqual([]);
    expect(r1.hepsi).toContain("kvkk.test.k: bilgi dayanaklar[0]: kaynak_farkli_parmak_izi_karsilastirilmadi");
    expect(r1.hepsi).toContain("PARMAK İZİ KARŞILAŞTIRILMADI");
    expect(r1.hepsi).not.toContain("metin_parmak_izi_farkli");
    expect(oku(yol)).toBe(kural);

    // --kapi VARSA metin önce kapıdan (kayıtlı kaynakla aynı) istenir ve onunla karşılaştırılır
    const yol2 = dosyaYaz(d, "k2.yaml", kuralMetni({ kimlik: "kvkk.test.k2", durum: "ajan_incelemeli", kaynak: "bedesten", trUri: "tr://kanun/9999/m3", alinti: kapiAlinti, sha: sha256(normal(kapiMetni)) }));
    const ist = kapiyaGit(kapiMetni);
    const r2 = await kos([yol2, ...argumanlar], { ortam, saat, istemciKur: ist.istemciKur });
    expect(r2.hata).toEqual([]);
    expect(ist.cagrilar).toHaveLength(1);
    expect(r2.yaz.join("\n")).toContain("kvkk.test.k2: DEĞİŞMEDİ");

    // aynı kaynakta parmak izi gerçekten farklıysa hata
    const yol3 = dosyaYaz(d, "k3.yaml", kuralMetni({ kimlik: "kvkk.test.k3", durum: "kaynak_dogrulandi", kaynak: "bedesten", trUri: "tr://kanun/9999/m3", alinti: kapiAlinti, sha: sha256("eski metin") }));
    const r3 = await kos([yol3, ...argumanlar], { ortam, saat, istemciKur: kapiyaGit(kapiMetni).istemciKur });
    expect(r3.kod).toBe(1);
    expect(r3.hata.join("\n")).toContain("dayanaklar[0]: metin_parmak_izi_farkli");
  });
});

describe("kural-dogrula: düzeltme turu 2", () => {
  test("R1_cumle_ortasindaki_parantezli_rakam_gonderme_sayilir", () => {
    expect(parametre(5, "Aşağıdaki (5) numaralı bentte belirtilen yükümlülük yerine getirilir")).toBe("yok");
    expect(parametre(3, "birinci fıkranın (b) bendi ile (3) numaralı alt bendi uyarınca işlem yapılır")).toBe("yok");
    expect(parametre(5, "Kurul kararlarını bildirir, (5) kayıt altına alınır")).toBe("yok");
    expect(parametre(5, "(Değişik: 1/1/2020-7000/3 md.) (5) Kayıt altına alınır")).toBe("yok");
    expect(parametre(5, "Veri sorumlusu “bildirir.” (5) Kayıt altına alınır")).toBe("yok");
    expect(parametre(1, "MADDE 1 – (1) Bu Kanunun amacı kişisel verilerin korunmasıdır")).toBe("yok");
    expect(parametre(1, "birinci fıkrasının (a) bendinin (1) numaralı alt bendine uymayan işlemler")).toBe("yok");
    expect(parametre(1, "Ekli (1) sayılı listede yer alan mallar")).toBe("yok");
    expect(parametre(11, "(A) fıkrasının (11) numaralı bendinde sayılan haller")).toBe("yok");
    expect(parametre(2, "yüzde 50’sini, (2) numaralı bentte belirtilen tutarı")).toBe("yok");
    // sayı sözcüğü başka sözcüğün parçasıysa (birinci, son) parantezli rakam yine gönderme
    expect(parametre(3, "birinci (3) fıkra ile son (3) bent")).toBe("yok");
  });

  test("R1_sayi_sozcugunu_izleyen_parantezli_rakam_nicelik_kalir", () => {
    expect(parametre(5, "beş (5) iş günü içinde")).toBe("var");
    expect(parametre(120, "yüz yirmi (120) gün içinde")).toBe("var");
    expect(parametre(30, "otuz (30) gün içinde")).toBe("var");
    expect(parametre(10, "bedelin on (10) misline")).toBe("var");
    expect(parametre(1, "bir (1) olarak")).toBe("var");
    expect(parametre(5, "BEŞ (5) İŞ GÜNÜ içinde")).toBe("var"); // Türkçe büyük harf
    expect(parametre(6, "ALTI (6) ay")).toBe("var"); // ı ↔ I
    expect(parametre(70, "YETMİŞ (70) gün")).toBe("var"); // İ ↔ i
  });

  test("m1_rakamli_dizgede_sag_sinir_ve_yinelenen_rakam", () => {
    expect(parametre("5 kat", "bedelin 5 katılımcı için")).toBe("yok");
    expect(parametre("5 kat", "bedelin 5 kat fazlası")).toBe("var");
    expect(parametre("5 iş günü", "5 iş günündeki")).toBe("yok");
    expect(parametre("5 iş günü", "beş (5) iş günü içinde")).toBe("var"); // yinelenen rakam: alıntıdaki sayı + birim
    expect(parametre("5 iş günü", "5 İŞ GÜNÜ içinde")).toBe("var");
    expect(parametre("5 İŞ GÜNÜ", "5 iş günü içinde")).toBe("var");
    expect(parametre("iş günü", "beş iş günüdür")).toBe("yok"); // harfle biten uçta da sözcük sınırı
    expect(parametre("gün 5", "bir gün 5 lira")).toBe("var");
    expect(parametre("gün 5", "bugün 5 lira")).toBe("yok"); // harfle başlayan uçta sözcük sınırı
    expect(parametre("5 iş günü", "ek (5) iş günü verilir")).toBe("yok"); // sayı sözcüğü izlemeyen (5) gönderme
  });

  test("m2_ay_adli_tarihler_buyuk_kucuk_harf_ve_nokta_duyarsiz", () => {
    expect(parametre(5, "5 NİSAN 2024 tarihinde")).toBe("yok");
    expect(parametre(1, "1 HAZİRAN 2024")).toBe("yok");
    expect(parametre(2, "2 EKİM 2023")).toBe("yok");
    expect(parametre(5, "5. Nisan 2024")).toBe("yok");
    expect(parametre(5, "5. Nisan")).toBe("yok");
    expect(parametre(7, "7 NISAN tarihinde")).toBe("yok"); // ASCII yazım da silinir
    expect(parametre(3, "3 ARALIK 2020 tarihli")).toBe("yok");
    expect(parametre(7, "7 Nisan'dan sonra 7 gün içinde")).toBe("var"); // tarihin dışındaki gerçek nicelik
    expect(parametre(2024, "5 NİSAN 2024 tarihinde")).toBe("yok");
  });

  test("m3_carpan_ve_bucuk_rakami_kanitlamaz", () => {
    expect(parametre(5, "5 bin lira")).toBe("yok");
    expect(parametre(5, "5 milyon lira")).toBe("yok");
    expect(parametre(5, "5 milyar lira")).toBe("yok");
    expect(parametre(5, "5 BİN lira")).toBe("yok");
    expect(parametre(5, "5 yüz lira")).toBe("yok");
    expect(parametre(5, "beş buçuk")).toBe("yok");
    expect(parametre(2, "iki buçuk kat")).toBe("yok");
    expect(parametre(2, "2 buçuk kat")).toBe("yok");
    expect(parametre(15, "on beş buçuk")).toBe("yok");
    // çarpanın kendisi yazılan sayıyla kanıtlanır; çarpan olmayan sözcük engel değildir
    expect(parametre("5 milyon", "5 milyon lira")).toBe("var");
    expect(parametre(5000, "5.000 lira")).toBe("var");
    expect(parametre(5, "5 bina")).toBe("var");
    expect(parametre(5, "5 iş günü")).toBe("var");
    expect(parametre(5, "beş iş günü")).toBe("var");
  });

  test("m4_baslik_kesme_yazim_cesitleri", () => {
    const kes = dogrulama.maddeyiKes;
    const ilk = "MADDE 9- (1) Birinci madde metni.";
    const kesik = `${ilk}\nSon cümle:`;
    for (const baslik of [
      "Madde 142/a- (Ek: 1/1/2020-1 md.)",
      "Madde 5 /A – (Ek: 1/1/2020-1 md.)",
      "Madde 165 /A – (Ek : 1/1/2020-1 md.)",
      "Madde 16/A ‒ (Ek: 1/1/2020-1 md.)", // U+2012
      "Madde 14 /A(Ek: 1/1/2020-1 md.)", // tiresiz: harf eki + parantez
      "Madde 308/ç- Komşu", // Türkçe harf eki
      "Madde 150/b – Ek: 1/1/2020",
      "MADDE 22 ila 24- (1/1/2020 tarihli ve 1 sayılı Kanunla yürürlükten kaldırılmıştır.)",
      "MADDE 2 ilâ 8 -(Mülga: 1/1/2020)",
      "Madde 7[10] – Komşu",
      "MADDE 80[1] (1) Cumhurbaşkanı;",
      "Mükerrer Madde 115 – (Ek: 1/1/2020-1 md.)",
      "Ek Madde 1 ‒ (Ek: 1/1/2020-1 md.)",
      "EK MADDE 1 ‒(Ek: 1/1/2020-1 md.)",
      "Geçici Madde 3 – Komşu",
      "GEÇİCİ MADDE 1[5] – (1) İlgili",
      "Geçici Madde – Bu Kanunun yürürlüğe girdiği tarihte",
      "MADDE 362/a –",
      "Madde\u00A05\u00A0–\u00A0Komşu", // NBSP
    ]) {
      expect(kes(`${ilk}\nSon cümle:\n${baslik}\nKomşunun metni.`), baslik).toBe(kesik);
    }
  });

  test("m4_baslik_olmayan_satirlar_kesilmez", () => {
    const kes = dogrulama.maddeyiKes;
    for (const satir_ of [
      "Geçici Madde 3", // değişiklik künyesi (sonraki satır tarih): tiresiz çıplak satır başlık değil
      "Ek Madde 1",
      "EK MADDE 2",
      "GEÇİCİ MADDE 10",
      "Ek Madde 14, Geçici Madde 12",
      "EK MADDE 6, GEÇİCİ MADDE 13, 7 nci madde",
      "Madde 11 ve Geçici Madde 7",
      "Madde hükmünden yararlanılır.",
      "Madde 5 uyarınca bildirim yapılır.",
      "Madde 7 (a) bendi uygulanır.",
      "madde 12 – küçük harf, başlık değil",
      "Maddesi:",
    ]) {
      const metin = `MADDE 9- (1) Birinci madde metni.\n${satir_}\n12/3/2020\nDevam eder.`;
      expect(kes(metin), satir_).toBe(metin);
    }
  });

  test("m5_baslik_madde_no_gevsek_basliklar", () => {
    const no = dogrulama.baslikMaddeNo;
    expect(no("MADDE 05- X")).toBe("5");
    expect(no("MADDE 005 – X")).toBe("5");
    expect(no("Madde\u00A05\u00A0–\u00A0X")).toBe("5"); // NBSP
    expect(no("MADDE 5 / A – X")).toBe("5-a");
    expect(no("MADDE 5/A- X")).toBe("5-a");
    expect(no("Madde 308/ç- X")).toBe("308-ç");
    expect(no("MADDE 1\nBu Kanunun amacı")).toBe("1"); // başlık kendi satırında, tiresiz (HTML <h1> çıkarımı)
    expect(no("Kanun adı\r\nMADDE 12\r\nMetin")).toBe("12");
    expect(no("MADDE 1")).toBe("1"); // satır sonu
    expect(no("\uFEFFMADDE 7- X")).toBe("7"); // BOM
    expect(no("MADDE 7[3] – X")).toBe("7");
    expect(no("MADDE 7 (1) X")).toBe("7");
    expect(no("Madde 5 uyarınca işlem yapılır")).toBeNull(); // gönderme başlık değildir
    expect(no("başlıksız")).toBeNull();
  });

  describe("S2-M7: maddenin KENDİ başlığı ikinci başlık sayılmaz (beklenen madde numarası verilir)", () => {
    const kes = dogrulama.maddeyiKes;
    const UST = "Kişisel verilerin işlenme şartları";
    const BESINCI = "MADDE 5- (1) Kişisel veriler, ilgili kişinin açık rızası olmaksızın işlenemez.\n(2) Kanunlarda açıkça öngörülmesi hâlinde rıza aranmaz.";
    const ALTINCI = "MADDE 6- (1) Komşu maddenin metni.";

    test("ust_satirla_baslayan_metinde_beklenen_madde_tam_kalir_sonraki_baslikta_kesilir", () => {
      expect(kes(`${UST}\n${BESINCI}\n${ALTINCI}`, "5")).toBe(`${UST}\n${BESINCI}`);
      expect(kes(`${UST}\n${BESINCI}`, "5")).toBe(`${UST}\n${BESINCI}`); // sonraki madde yok
      expect(kes(`${UST}\r\n${BESINCI}\r\n${ALTINCI}`, "5")).toBe(`${UST}\r\n${BESINCI}`); // CRLF
      expect(kes(`BİRİNCİ BÖLÜM\n${UST}\n${BESINCI}\nÖzel nitelikli veriler\n${ALTINCI}`, "5")).toBe(`BİRİNCİ BÖLÜM\n${UST}\n${BESINCI}\nÖzel nitelikli veriler`);
    });

    test("ilk_baslik_baska_maddeninse_ya_da_beklenen_verilmezse_bugunku_gibi_orada_kesilir", () => {
      expect(kes(`${UST}\n${ALTINCI}\n${BESINCI}`, "5")).toBe(UST); // ilk başlık 6: 5 daha sonra gelse de orada kesilir
      expect(kes(`${UST}\n${BESINCI}\n${ALTINCI}`, "6")).toBe(UST);
      expect(kes(`${UST}\n${BESINCI}\n${ALTINCI}`)).toBe(UST);
      // metin başlıkla başlıyorsa beklenen numara sonucu değiştirmez
      for (const beklenen of [undefined, "5", "6", "5-a"]) expect(kes(`${BESINCI}\n${ALTINCI}`, beklenen)).toBe(BESINCI);
    });

    test("numara_baslikMaddeNo_ile_ayni_kanonik_bicimde_karsilastirilir", () => {
      for (const [baslik, beklenen] of [
        ["MADDE 5/A- (1)", "5-a"],
        ["Madde 5 /A – (Ek: 1/1/2020-1 md.)", "5-a"],
        ["MADDE 5 / A – (1)", "5/A"], // beklenen numara da aynı biçime çevrilir
        ["MADDE 005 – (1)", "5"],
        ["MADDE 5- (1)", "05"],
        ["Madde 14 /A(Ek: 1/1/2020-1 md.)", "14-a"], // tiresiz: harf eki + parantez
        ["Madde 7[10] – (1)", "7"],
        ["MADDE 80[1] (1)", "80"],
        ["Madde\u00A05\u00A0–\u00A0(1)", "5"], // NBSP
        ["   MADDE 5- (1)", "5"],
      ] as const) {
        const madde = `${UST}\n${baslik} Beklenen maddenin metni.\nSon cümle.`;
        expect(kes(`${madde}\nMADDE 99- Komşu.`, beklenen), `${baslik} / ${beklenen}`).toBe(madde);
      }
      for (const [baslik, beklenen] of [
        ["Ek Madde 5 – (1)", "5"], // ayrı başlıktır: düz 5. madde değildir
        ["Geçici Madde 5 – (1)", "5"],
        ["Mükerrer Madde 5 – (1)", "5"],
        ["Geçici Madde – Bu Kanunun yürürlüğe girdiği tarihte", "5"],
        ["MADDE 5/A- (1)", "5"],
        ["MADDE 5- (1)", "5-a"],
        ["MADDE 55- (1)", "5"],
        ["MADDE 5 ila 8- (Mülga)", "5"],
      ] as const) {
        expect(kes(`${UST}\n${baslik} Başka maddenin metni.\nMADDE 5- (1) Beşinci madde.`, beklenen), `${baslik} / ${beklenen}`).toBe(UST);
      }
    });

    test("tiresiz_gevsek_baslik_birinci_basliktir: \"MADDE 5\" kendi satırındaysa kesme sonraki maddenin tireli başlığında", () => {
      const govde = "(1) Beşinci maddenin metni.\n(2) İkinci fıkra.";
      for (const bas of ["MADDE 5\n", `${UST}\nMADDE 5\n`, `MADDE 05\r\n`]) expect(kes(`${bas}${govde}\n${ALTINCI}`, "5"), JSON.stringify(bas)).toBe(`${bas}${govde}`);
      // tiresiz başlık birinciyse aynı numaralı tireli başlık da "sonraki" başlıktır (LF ve CRLF'te aynı)
      for (const s of ["\n", "\r\n"]) expect(kes(`MADDE 5${s}(1) Önceki metin.${s}MADDE 5- (Değişik: 1/1/2020-1 md.) Sonraki metin.`, "5")).toBe(`MADDE 5${s}(1) Önceki metin.`);
      for (const s of ["\n", "\r\n"]) expect(kes(`MADDE 5${s}MADDE 5- (1) Metin.`, "5")).toBe("MADDE 5");
      // gönderme satırı ("Madde 7 (a) bendi ...") başlık değildir: beklenen maddenin tireli başlığını gölgelemez
      const gonderme = `Madde 7 (a) bendi uygulanır.\n${BESINCI}`;
      expect(kes(`${gonderme}\n${ALTINCI}`, "5")).toBe(gonderme);
    });

    test("kapidan_gelen_ust_satirli_metin_haksiz_yere_BASARISIZ_olmaz; komşu maddenin cümlesi yine doğrulanmaz", async () => {
      vi.spyOn(console, "log").mockImplementation(() => undefined);
      const ustlu = `Sicile kayıt\n${MADDE_3}`;
      const yanit = gercekMevzuatGetir({ no: "9999", bedestenMadde: `${ustlu}\nMADDE 4- (1) Komşu maddenin cümlesi otuz gün içinde uygulanır.` });
      const d = geciciDizin();
      const kendi = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
      const komsu = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", trUri: "tr://kanun/9999/m3", alinti: "Komşu maddenin cümlesi otuz gün içinde uygulanır." }));
      const saat = sahteSaat();
      const r = await kos([kendi, komsu, "--kapi", KAPI_ADRESI, "--taze"], { ortam: KAPI_ORTAM, saat, istemciKur: sahteIstemci(saat, yanit).istemciKur });
      vi.restoreAllMocks();
      expect(r.hata).toEqual(["kvkk.test.b: BAŞARISIZ (taslak kalır) — dayanaklar[0]: alinti_bulunamadi"]);
      expect(oku(kendi)).toContain(`metin_sha256: "${sha256(normal(MADDE_3))}"`); // üst satır ize girmez
    });
  });

  test("m6_siki_karsilastirilamayan_kural_cikis_kodu_2", async () => {
    const kapiMetni = "MADDE 3- (1) Kapının getirdiği madde metni, tohumdakinden biraz farklıdır. Süre yedi gündür.";
    const d = geciciDizin();
    const kural = kuralMetni({ kimlik: "kvkk.test.k", durum: "kaynak_dogrulandi", kaynak: "bedesten", trUri: "tr://kanun/9999/m3", alinti: "Sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.", sha: sha256(normal(kapiMetni)) });
    const yol = dosyaYaz(d, "k.yaml", kural);

    const gevsek = await kos([yol]); // seçeneksiz: bilgi, çıkış 0
    expect(gevsek.kod).toBe(0);
    expect(gevsek.yaz.join("\n")).toContain("1 kuralın parmak izi karşılaştırılmadı");

    const siki = await kos([yol, "--siki"]);
    expect(siki.kod).toBe(2);
    expect(siki.hata.join("\n")).toContain("--siki: 1 kuralın parmak izi karşılaştırılamadı");
    expect(siki.hepsi).toContain("PARMAK İZİ KARŞILAŞTIRILMADI");
    expect(oku(yol)).toBe(kural); // dosyaya dokunulmaz

    // seçenek sırası serbest; değer almaz
    expect((await kos(["--siki", yol])).kod).toBe(2);
    const deger = await kos([yol, "--siki=1"]);
    expect(deger.kod).toBe(2);
    expect(deger.hata.join("\n")).toBe("HATA: bilinmeyen seçenek: --siki");
    expect(betik.argumanlariAyir([yol, "--siki"])).toEqual({ yollar: [yol], kapi: null, siki: true, yenile: false, taze: false });
    expect(betik.argumanlariAyir([yol]).siki).toBe(false);
  });

  test("m6_siki_karsilastirilan_ve_basarisiz_kurallar", async () => {
    const d = geciciDizin();
    // parmak izi karşılaştırılabilen (aynı kaynak) kural: --siki çıkışı etkilemez
    const taslak = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
    expect((await kos([taslak, "--siki"])).kod).toBe(0);
    const ayni = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", durum: "kaynak_dogrulandi", kaynak: "arsiv_tohum", sha: sha256(normal(MADDE_3)) }));
    const r = await kos([ayni, "--siki"]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    // başarısızlık (1) --siki uyarısından (2) önce gelir
    const bozuk = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", alinti: "Metinde hiç geçmeyen dört belirteç" }));
    const kapsam = dosyaYaz(d, "d.yaml", kuralMetni({ kimlik: "kvkk.test.d", durum: "kaynak_dogrulandi", kaynak: "bedesten", sha: "1".repeat(64) }));
    expect((await kos([bozuk, kapsam, "--siki"])).kod).toBe(1);
  });
});

// --- istisna dayanakları (düzeltme turu 2) -----------------------------------------------------------------------------------

describe("kural-dogrula: istisnalar[].dayanak da dayanaklar gibi sınanır ve damgalanır (düzeltme turu 2)", () => {
  const IST_ALINTI = "Eşik, yirmi beş çalışanı ve 1.000 lirayı aşan işyerleri için geçerlidir.";
  const IST_URI = "tr://kanun/9999/m4-a";

  test("taslak_kuralda_istisna_dayanagi_da_damgalanir_ve_yorumlar_korunur", async () => {
    const kaynak = kuralMetni({ istisnalar: istisnaBlogu(IST_URI, IST_ALINTI) });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    const yeni = oku(yol);
    // ana dayanak MADDE 3, istisna dayanağı MADDE 4/A parmak iziyle damgalanır (iki ayrı madde)
    expect(yeni).toContain(`metin_sha256: "${sha256(normal(MADDE_3))}"`);
    expect(yeni).toContain(`      metin_sha256: "${sha256(normal(MADDE_4A))}"`);
    expect(yeni).toContain(`      dogrulama_tarihi: ${TOHUM_KANIT}`);
    expect(yeni).toContain("      dogrulama_kaynagi: arsiv_tohum");
    expect(yeni).toContain("durum: kaynak_dogrulandi   # durum yorumu");
    expect(yeni).toContain("istisnalar:   # istisna yorumu");
    expect(yeni).toContain('ozet: "TEST: istisnanın kısa özeti"');
    expect(yeni.split("metin_sha256: null")).toHaveLength(1); // hiçbir dayanak damgasız kalmaz
    // yama yüzeyseldir: yalnız damga alanları ve durum değişir
    const kalan = (m: string) => m.replace(/metin_sha256: .*/g, "").replace(/dogrulama_tarihi: .*/g, "").replace(/dogrulama_kaynagi: .*/g, "").replace(/^durum: .*/m, "");
    expect(kalan(yeni)).toBe(kalan(kaynak));
    expect(r.yaz.join("\n")).toContain("kvkk.test.deneme: DOĞRULANDI");
  });

  test("istisna_dayanagi_dogrulanamazsa_hicbir_sey_yazilmaz_ve_etiket_istisnayi_gosterir", async () => {
    const kaynak = kuralMetni({ istisnalar: istisnaBlogu(IST_URI, "Metinde hiç geçmeyen dört belirteç dizisi burada") });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(oku(yol)).toBe(kaynak); // ana dayanak geçse bile hepsi ya da hiçbiri
    expect(r.hata.join("\n")).toContain("kvkk.test.deneme: BAŞARISIZ (taslak kalır) — istisnalar[0].dayanak: alinti_bulunamadi");
    expect(r.hepsi).not.toContain("dayanaklar[0]");
    expect(r.hepsi).not.toContain("Eşik"); // metin yazılmaz
    expect(r.hepsi).not.toContain("belirteç dizisi");
  });

  test("istisna_adresi_gecersizse_ve_madde_yoksa_ayri_kodlarla_basarisiz", async () => {
    const d = geciciDizin();
    const a = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a", istisnalar: istisnaBlogu("tr://kanun/9999/m99", IST_ALINTI) }));
    const b = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", istisnalar: istisnaBlogu("bu-bir-adres-degil", IST_ALINTI) }));
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("kvkk.test.a: BAŞARISIZ (taslak kalır) — istisnalar[0].dayanak: tohumda_yok_kapi_yok");
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (taslak kalır) — istisnalar[0].dayanak: tr_uri_gecersiz");
  });

  test("onekli_madde_adresi_duz_madde_sanilmaz: ek-m3 dayanağı Madde 3'ün metniyle doğrulanmaz (Tur 5 H1)", async () => {
    const d = geciciDizin();
    const kaynak = kuralMetni({ kimlik: "kvkk.test.a", trUri: "tr://kanun/9999/ek-m3" });
    const a = dosyaYaz(d, "a.yaml", kaynak);
    const b = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", istisnalar: istisnaBlogu("tr://kanun/9999/gecici-m4-a", IST_ALINTI) }));
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(oku(a)).toBe(kaynak);
    expect(r.hata.join("\n")).toContain("kvkk.test.a: BAŞARISIZ (taslak kalır) — dayanaklar[0]: onekli_madde_desteklenmiyor");
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (taslak kalır) — istisnalar[0].dayanak: onekli_madde_desteklenmiyor");
  });

  test("taslak_olmayan_kuralda_istisna_parmak_izi_salt_okunur_karsilastirilir", async () => {
    const d = geciciDizin();
    const dogruSha = sha256(normal(MADDE_3));
    const dogru = kuralMetni({ kimlik: "kvkk.test.a", durum: "ajan_incelemeli", sha: dogruSha, istisnalar: istisnaBlogu(IST_URI, IST_ALINTI, { sha: sha256(normal(MADDE_4A)) }) });
    const eski = kuralMetni({ kimlik: "kvkk.test.b", durum: "kaynak_dogrulandi", sha: dogruSha, istisnalar: istisnaBlogu(IST_URI, IST_ALINTI, { sha: sha256("eski metin") }) });
    const a = dosyaYaz(d, "a.yaml", dogru);
    const b = dosyaYaz(d, "b.yaml", eski);
    const r = await kos([a, b]);
    expect(r.kod).toBe(1);
    expect(r.yaz.join("\n")).toContain("kvkk.test.a: DEĞİŞMEDİ (ajan_incelemeli");
    expect(r.hata.join("\n")).toContain("kvkk.test.b: BAŞARISIZ (dosya değişmedi) — istisnalar[0].dayanak: metin_parmak_izi_farkli");
    expect(r.hata.join("\n")).not.toContain("dayanaklar[0]: metin_parmak_izi_farkli"); // ana dayanak güncel
    expect(oku(a)).toBe(dogru);
    expect(oku(b)).toBe(eski);
  });

  test("istisna_kaynagi_farkliysa_karsilastirilmadi_bilgisi_istisna_etiketiyle", async () => {
    const dogruSha = sha256(normal(MADDE_3));
    const kaynak = kuralMetni({ durum: "kaynak_dogrulandi", sha: dogruSha, istisnalar: istisnaBlogu(IST_URI, IST_ALINTI, { sha: "1".repeat(64), kaynak: "bedesten" }) });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(0);
    expect(r.yaz.join("\n")).toContain("kvkk.test.deneme: bilgi istisnalar[0].dayanak: kaynak_farkli_parmak_izi_karsilastirilmadi");
    expect(r.yaz.join("\n")).toContain("DEĞİŞMEDİ");
    expect(oku(yol)).toBe(kaynak);
  });

  test("istisna_alintisindaki_sayi_yukumlulugun_parametresini_dogrulamaz", async () => {
    // "yirmi beş" yalnız istisna alıntısında; ana dayanak alıntısında yok → parametre bulunamaz
    const kaynak = kuralMetni({
      parametreler: "\n  - { ad: esik, deger: 25, birim: calisan, olcum_baslangici: yok }",
      istisnalar: istisnaBlogu(IST_URI, IST_ALINTI),
    });
    const yol = dosyaYaz(geciciDizin(), "kvkk.test.deneme.yaml", kaynak);
    const r = await kos([yol]);
    expect(r.kod).toBe(1);
    expect(r.hata.join("\n")).toContain("parametreler[0]: parametre_alintida_yok");
    expect(oku(yol)).toBe(kaynak);
  });

  test("bozuk_istisna_bicimi_kural_bicimi_gecersiz", async () => {
    const d = geciciDizin();
    const govdeler = {
      "dayaksiz": "istisnalar:\n  - ozet: \"x\"\n",
      "dayanak_eksik_alanli": "istisnalar:\n  - dayanak: { tr_uri: tr://kanun/9999/m3 }\n    ozet: \"x\"\n",
      "dizi_degil": "istisnalar: bozuk\n",
      "oge_dizge": "istisnalar:\n  - bozuk\n",
    } as const;
    for (const [ad, blok] of Object.entries(govdeler)) {
      const kaynak = kuralMetni({ kimlik: `kvkk.test.${ad}`, istisnalar: blok });
      const yol = dosyaYaz(d, `${ad}.yaml`, kaynak);
      const r = await kos([yol]);
      expect(r.kod, ad).toBe(1);
      expect(r.hata.join("\n"), ad).toContain("kural_bicimi_gecersiz");
      expect(oku(yol), ad).toBe(kaynak);
    }
  });

  test("istisnalar_bos_ya_da_yok_onceki_davranisi_degistirmez", async () => {
    const d = geciciDizin();
    const yok = dosyaYaz(d, "a.yaml", kuralMetni({ kimlik: "kvkk.test.a" }));
    const bos = dosyaYaz(d, "b.yaml", kuralMetni({ kimlik: "kvkk.test.b", istisnalar: "istisnalar: []\n" }));
    const bosDeger = dosyaYaz(d, "c.yaml", kuralMetni({ kimlik: "kvkk.test.c", istisnalar: "istisnalar: null\n" }));
    const r = await kos([yok, bos, bosDeger]);
    expect(r.hata).toEqual([]);
    expect(r.kod).toBe(0);
    expect(oku(bos)).toContain("istisnalar: []");
    expect(r.yaz.join("\n")).toContain("Özet: 3 kural: 3 doğrulandı");
  });
});

afterAll(geciciTemizle);
