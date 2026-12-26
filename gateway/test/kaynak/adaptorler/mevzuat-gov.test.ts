// mevzuat.gov.tr adaptörü testleri (Task 9): `src/kaynak/adaptorler/mevzuat-gov.ts`.
//
// Python karşılığı `adapters-tr/tests/test_mevzuat_gov.py`; vakalar aynı adlarla ve aynı beklentilerle taşınmıştır. Hiçbir test gerçek bir siteye gitmez:
// HTTP katmanı enjekte edilen sahte `fetch` ile taklit edilir (`yardimci.ts` `istemciYap`: gerçek manifest, sahte saat); fixture'lar
// `adapters-tr/tests/fixtures/mevzuat_gov/sentetik_*` dosyalarından doğrudan okunur (uydurma içerik; iframe sayfası UTF-8 BAYTLARIYLA, `<meta charset=windows-1254>`).
//
// Yanıt alan adları (`data`, `recordsFiltered`, `mevzuatNo`, `mevzuatAdi` ...) henüz canlı kaynakta doğrulanmadı (Task 3 Step 7): testler adları adaptörün adlandırılmış
// sabitlerinden okur.
//
// Taşınmayan Python vakaları (gerekçeleriyle):
// - `test_arama_sonucu_alanlari_olay_dongusunde_degil_ayristirma_yurutucusunde_cevrilir`: Python `HTML_YURUTUCU` iş parçacığı havuzunu sınar; Workers'ta havuz yoktur
//   (`duzMetin` eşzamanlı, süreç içi). Sınırlı/doğrusal çalışma `test_vurgu_temizleme_dogrusal_ve_kotu_girdiye_dayanikli` ile korunur.
// - Float sabitli vektörler (`tur 1.0`, `sayfa 0.0`, `boyut 10.0`, `mevzuatNo 6698.0`, `mevzuatTertip 5.0`, `mevzuatTur 1.0`): JS'te `1.0 === 1` (Task 5 notu 3); bkz.
//   `test_json_float_sabitleri_tamsayi_sayilir` (bilinen fark belgelenir).
// - `test_captcha_isareti_..._ortak_kova_devresi` devre kesici yarısı: kova/devre kesici bekçi DO'sundadır (`bekci.ts`), istemcide değildir; burada `insan_dogrulamasi` ve
//   `retryAfterSn` (devre süresi) sınanır.
// - `test_modul_ikinci_kez_yuklenince_cakisma_olmaz`, `test_modul_tek_basina_ice_aktarilir_dongu_yok`: Python entry-point/import kaydı; TS'te adaptör `kaydet` çağırmaz
//   (kaydı `adaptorler/index.ts` yapar); `kayit.ts` ile kaydolabilirliği `test_adaptor_kayit_defterine_kaydolur...` sınar.
// - `GERCEK_MANIFEST` / `TEST_MANIFESTI` ikilisi: TS'te tek (üretilmiş) manifest vardır (`src/uretilen/manifestler.json`, `sources/mevzuat_gov.yaml`'den üretilir).
// - `Draft202012Validator.check_schema` ve imza `inspect`'i: şema üretilmiş Ajv doğrulayıcısıdır (derleme başarısı yeterli); parametre kümesi/zorunlulukları doğrudan şemadan sınanır.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { HTML_AZAMI_KARAKTER } from "../../../src/kaynak/html";
import { CP1254_TABLOSU } from "../../../src/kaynak/kodlama";
import { adaptorBul, adaptorSil, kaydet } from "../../../src/kaynak/kayit";
import {
  AD_AZAMI_KARAKTER,
  ALAN_AZAMI_KARAKTER,
  ARAMA_URL as ARAMA_ADRESI,
  AZAMI_BOYUT,
  KAYNAK,
  METIN_NO_KALIBI,
  METIN_URL as METIN_ADRESI,
  NO_KALIBI,
  OGE_AD_ALANI,
  OGE_NO_ALANI,
  OGE_RG_SAYISI_ALANI,
  OGE_RG_TARIHI_ALANI,
  OGE_TERTIP_ALANI,
  OGE_TUR_ALANI,
  LISTE_ANAHTARI,
  TERTIP_KALIBI,
  TOPLAM_ANAHTARI,
  TUR_EN_AZ,
  TUR_EN_COK,
  VARSAYILAN_BOYUT,
  VARSAYILAN_SAYFA,
  VURGU_ACILISI,
  VURGU_SARMALAYICI,
  YERLER,
  ara,
  duzMetin,
  maddeAyikla,
  MADDE_AZAMI_BASLIK,
  MADDE_METIN_AZAMI_KARAKTER,
  MADDE_NO_AZAMI_KARAKTER,
  metinGetir,
  mevzuatGovAdaptoru,
  resmiLink,
} from "../../../src/kaynak/adaptorler/mevzuat-gov";
import { semaVarMi, govdeGecerliMi } from "../../../src/kaynak/sema";
import { AramaSonucu, Belge, MevzuatKunye } from "../../../src/kaynak/ortak";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucu, kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { manifestler } from "../../../src/manifestler";
import { BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI, HAM_B64_AZAMI_BAYT, IsciCevabi } from "../../../src/tipler";
import type { Env } from "../../../src/env";
import testManifestleri from "../../manifestler/aktif.json";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { DEPO_KOKU, fixtureOku, fixtureYolu, istemciYap, jsonYanit, sahteAg, type SahteIstek, UA } from "../yardimci";

const TABAN = "https://www.mevzuat.gov.tr";
const ARAMA_URL = `${TABAN}/Anasayfa/MevzuatDatatable`;
const METIN_URL = `${TABAN}/anasayfa/MevzuatFihristDetayIframe?MevzuatTur=1&MevzuatNo=9001&MevzuatTertip=5`;
const vurgu = (ic: string): string => `<span style='background-color:yellow'>${ic}</span>`;

const YOK = Symbol("yok"); // `oge({alan: YOK})`: alan yanıtta hiç bulunmaz
const kodla = new TextEncoder();
const coz = new TextDecoder();

function fixture(ad: string): unknown {
  return JSON.parse(readFileSync(fixtureYolu("mevzuat_gov", ad), "utf-8"));
}

const fixtureBayt = (ad: string): Uint8Array => fixtureOku("mevzuat_gov", ad);

/** Herhangi bir JSON değerini (`null`, liste dahil) gövde olarak taşıyan 200 yanıtı. */
const jsonHam = (govde: unknown): Response => jsonYanit(govde);

/** `text/html` (charset yok) gövdeli yanıt; metin UTF-8 baytlanır. */
function htmlYanit(icerik: Uint8Array | string, kod = 200): Response {
  return new Response((typeof icerik === "string" ? kodla.encode(icerik) : icerik) as BodyInit, { status: kod, headers: { "content-type": "text/html" } });
}

/** Tek arama satırı (varsayılan: geçerli bir Kanun); `YOK` değeri alanı siler. Anahtarlar adaptörün sabitlerinden gelir. */
function oge(alanlar: Record<string, unknown> = {}): Record<string, unknown> {
  const temel: Record<string, unknown> = {
    [OGE_NO_ALANI]: 9001,
    [OGE_AD_ALANI]: "Sentetik Kanun",
    [OGE_TERTIP_ALANI]: 5,
    [OGE_TUR_ALANI]: 1,
  };
  return Object.fromEntries(Object.entries({ ...temel, ...alanlar }).filter(([, deger]) => deger !== YOK));
}

function arama(ogeler: readonly unknown[] = [], toplam?: number): Response {
  return jsonYanit({ draw: 1, recordsTotal: 852, [TOPLAM_ANAHTARI]: toplam ?? ogeler.length, [LISTE_ANAHTARI]: [...ogeler] });
}

/** `[etiket, değer]` satırları (vitest adı okunur olsun; `YOK` sembolü JSON'a girmez). */
function etiketli<T>(deger: T): [string, T] {
  const yaz = (d: unknown): string => (d === YOK ? "YOK" : typeof d === "object" && d !== null ? `{${Object.entries(d).map(([k, v]) => `${k}:${yaz(v)}`).join(",")}}` : JSON.stringify(d) ?? String(d));
  return [yaz(deger).slice(0, 70), deger];
}

function hatYap(...yanitlar: Response[]) {
  return istemciYap("mevzuat_gov", yanitlar);
}

function istekGovdesi(istek: SahteIstek): any {
  expect(istek.govde).not.toBeNull();
  return JSON.parse(coz.decode(istek.govde!));
}

async function hataAl(soz: Promise<unknown> | (() => unknown)): Promise<unknown> {
  try {
    await (typeof soz === "function" ? soz() : soz);
  } catch (e) {
    return e;
  }
  throw new Error("hata bekleniyordu");
}

async function sebepAyrinti(soz: Promise<unknown> | (() => unknown)): Promise<[string, string | null]> {
  const e = await hataAl(soz);
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
}

/** Python `str.encode("cp1254")`: `CP1254_TABLOSU` (bayt → kod noktası) tersi. */
function cp1254Kodla(metin: string): Uint8Array {
  const ters = new Map<number, number>();
  for (let b = 255; b >= 0; b -= 1) ters.set(CP1254_TABLOSU[b], b);
  return Uint8Array.from(Array.from(metin, (c) => {
    const bayt = ters.get(c.codePointAt(0)!);
    if (bayt === undefined) throw new Error(`cp1254'te yok: ${c}`);
    return bayt;
  }));
}

// --- brief testleri: arama ---------------------------------------------------------------------------

describe("arama: istek gövdesi ve ifade", () => {
  test("test_ifade_base64_gonderilir", async () => {
    const { istemci, ag } = hatYap(jsonYanit(fixture("sentetik_arama.json")));
    await ara(istemci, { ifade: "  Türk Borçlar Kanunu  ", tur: 1 }); // kırpılır, sonra Base64(UTF-8)
    const istek = ag.istekler[0];
    expect([istek.yontem, istek.url]).toEqual(["POST", ARAMA_URL]);
    expect(istek.basliklar.get("content-type")).toBe("application/json"); // ölçülen çağrı JSON'dı
    expect(istek.basliklar.get("user-agent")).toBe(UA);
    const govde = istekGovdesi(istek);
    expect(govde).toEqual({
      draw: 1,
      start: 0,
      length: 10,
      parameters: { MevzuatTur: 1, AranacakIfade: "VMO8cmsgQm9yw6dsYXIgS2FudW51", AranacakYer: "Baslik", GenelArama: true },
    }); // ölçülen çağrıdaki Base64 (tools/olcum/hedefler.yaml `mevzuat_gov_ara`)
    expect(Buffer.from(govde.parameters.AranacakIfade, "base64").toString("utf-8")).toBe("Türk Borçlar Kanunu");
    const ham = coz.decode(istek.govde!);
    expect(ham).not.toContain("Türk");
    expect(ham).not.toContain("Borçlar"); // düz metin gitmez
    expect(Number.isInteger(govde.parameters.MevzuatTur) && govde.parameters.GenelArama === true).toBe(true);
  });

  test.each(["???", "ab", "a", "çğış", "şşşşş", "x".repeat(250), "Kanun\u00a0Adı"])("test_ifade_standart_base64_dolgulu[%s]", async (ifade) => {
    const { istemci, ag } = hatYap(arama());
    const kullanilan = ifade.length >= 2 ? ifade : `${ifade}b`;
    await ara(istemci, { ifade: kullanilan, tur: 1 });
    const gonderilen: string = istekGovdesi(ag.istekler[0]).parameters.AranacakIfade;
    expect(gonderilen).toBe(Buffer.from(kullanilan.trim(), "utf-8").toString("base64")); // standart alfabe (`+`, `/`) ve `=` dolgusu; urlsafe değil
    expect(gonderilen.length % 4).toBe(0);
  });

  test("test_ifade_urlsafe_olmayan_alfabe_kullanilir", async () => {
    const { istemci, ag } = hatYap(arama());
    await ara(istemci, { ifade: "???", tur: 1 });
    expect(istekGovdesi(ag.istekler[0]).parameters.AranacakIfade).toBe("Pz8/"); // `_` değil `/`
  });
});

describe("arama: filtre_yok_sayildi", () => {
  test("test_vurgu_yoksa_filtre_yok_sayildi_uyarisi", async () => {
    const { istemci } = hatYap(arama([oge(), oge({ [OGE_NO_ALANI]: 9002, [OGE_AD_ALANI]: "İkinci Kanun" })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect([sonuc.toplam, sonuc.ogeler.length]).toEqual([2, 2]);
    expect(sonuc.uyarilar).toEqual(["filtre_yok_sayildi"]);
    expect(BILINEN_UYARILAR).toContain("filtre_yok_sayildi");
  });

  test("test_vurgu_varsa_filtre_yok_sayildi_uyarisi_yok", async () => {
    const { istemci } = hatYap(arama([oge({ [OGE_AD_ALANI]: `${vurgu("Kira")} Kanunu` }), oge({ [OGE_NO_ALANI]: 9002 })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 }); // tek bir başlıkta vurgu yeter
    expect(sonuc.uyarilar).toEqual([]);
  });

  test.each([
    ["sonuc_yok", () => arama(), []],
    ["bos_sayfa", () => arama([], 40), []], // sayfa sınırı aşıldı: boş sayfa "vurgu yok" kanıtı değildir
    ["basliksiz_oge", () => arama([oge({ [OGE_AD_ALANI]: null })], 3), ["ayristirma_kaymasi_olasi"]], // başlıksız öğe: kanıt yok, yalnız kayma
    ["vurgusuz_baslik", () => arama([oge()], 3), ["filtre_yok_sayildi"]], // tek başlık ve vurgu yok: toplam kaynağınkidir (3) ama sayfada kanıt var
  ])("test_filtre_yok_sayildi_yalniz_sonuc_ve_baslik_varken[%s]", async (_ad, yanit, uyarilar) => {
    const { istemci } = hatYap(yanit());
    expect((await ara(istemci, { ifade: "kira", tur: 1, sayfa: 9 })).uyarilar).toEqual(uyarilar);
  });
});

describe("arama: vurgu ve başlık düz metne indirme", () => {
  test("test_vurgu_spanlari_temizlenir", async () => {
    const { istemci } = hatYap(jsonYanit(fixture("sentetik_arama.json")));
    const sonuc = await ara(istemci, { ifade: "sentetik", tur: 1 });
    expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).ad)).toEqual(["SENTETİK ÖRNEK KANUN", "SENTETİK İKİNCİ KANUN", "SENTETİK ÜÇÜNCÜ & DÖRDÜNCÜ KANUN"]);
    const seri = JSON.stringify(sonuc).toLowerCase();
    for (const yasak of ["<span", "</span", "background", "yellow"]) expect(seri).not.toContain(yasak);
    expect(sonuc.uyarilar).toEqual([]); // vurgu var: süzgeç uygulanmış
  });

  const ACILISLAR = [
    "<span style='background-color:yellow'>",
    '<span style="background-color:yellow">',
    "<span style=background-color:yellow>",
    "<span style='background-color: yellow'>",
    "<span style = 'background-color : yellow' >",
    "<span  style='background-color:yellow;'>",
    "<span style='background-color:yellow ; '>",
    "<SPAN STYLE='BACKGROUND-COLOR:YELLOW'>",
    "<Span Style='Background-Color:Yellow'>",
    "<span\tstyle='background-color:yellow'\n>",
  ];
  const KAPANISLAR = ["</span>", "</SPAN>", "</span >", "</Span\n>"];
  test.each(ACILISLAR.flatMap((a) => KAPANISLAR.map((k) => [JSON.stringify(a), JSON.stringify(k), a, k] as const)))(
    "test_vurgu_bicimleri_tolere_edilir[%s,%s]",
    async (_a, _k, acilis, kapanis) => {
      const ad = `${acilis}Kira${kapanis} Kanunu ${acilis}Şirket${kapanis}`;
      const { istemci } = hatYap(arama([oge({ [OGE_AD_ALANI]: ad })]));
      const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
      expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).ad)).toEqual(["Kira Kanunu Şirket"]);
      expect(sonuc.uyarilar).toEqual([]); // her biçim vurgu sayılır
    },
  );

  test.each([
    ["Düz Başlık", "Düz Başlık"],
    ["<b>Kalın</b> <i>eğik</i> başlık", "Kalın eğik başlık"],
    [`${vurgu("<b>İç</b>")} etiket`, "İç etiket"], // iç içe etiket: sarmalayıcı kalmaz
    ["<span class='x'>Başka</span> span", "Başka span"],
    ["<span style='color:red'>Kırmızı</span> yazı", "Kırmızı yazı"],
    ["Kanun &amp; Yönetmelik &lt;A&gt;", "Kanun & Yönetmelik <A>"],
    ["A&nbsp;&nbsp;B\u00a0C", "A B C"],
    ["Gizli<script>kotu()</script> görünür", "Gizli görünür"],
    ["  Çok\t\n boşluk  ", "Çok boşluk"],
    ["Kanun <5 madde", "Kanun <5 madde"], // etiket başlatmayan `<` düz metindir
    [vurgu("A") + vurgu("B"), "AB"],
    ["<span style='background-color:yellow'>kapanmayan", "kapanmayan"],
  ])("test_baslik_duz_metne_indirilir[%j]", async (ham, beklenen) => {
    const { istemci } = hatYap(arama([oge({ [OGE_AD_ALANI]: ham })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).ad)).toEqual([beklenen]);
  });

  test("test_vurgu_her_metin_alanindan_temizlenir", async () => {
    const satir = oge({
      [OGE_AD_ALANI]: vurgu("Ad"),
      [OGE_NO_ALANI]: vurgu("9001"),
      [OGE_TERTIP_ALANI]: vurgu("5"),
      [OGE_TUR_ALANI]: vurgu("Kanun"),
      [OGE_RG_SAYISI_ALANI]: vurgu("27836"),
      [OGE_RG_TARIHI_ALANI]: vurgu("04.02.2011"),
    });
    const { istemci } = hatYap(arama([satir]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler).toHaveLength(1);
    const k = sonuc.ogeler[0] as MevzuatKunye;
    expect([k.ad, k.mevzuat_no, k.tertip, k.tur, k.rg_sayisi, k.rg_tarihi]).toEqual(["Ad", "9001", "5", "Kanun", "27836", "2011-02-04"]);
    expect(JSON.stringify(sonuc).toLowerCase()).not.toContain("<span");
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_cok_oznitelikli_etiketli_alan_okunur_arama_dusmez", async () => {
    // Çok öznitelikli (300) etiket hata değildir: ayrıştırıcı ağaç kurmaz, öznitelik sayısı sınırlanmaz; alanın metni okunur (P3 düzeltme turu 1).
    const kotu = `<span ${Array.from({ length: 300 }, (_, i) => `a${i}=1`).join(" ")}>Ad`;
    const eksikBosluk = `<span ${Array.from({ length: 300 }, (_, i) => `a${i}="1"`).join("")}>Ad`;
    const { istemci } = hatYap(
      arama(
        [
          oge({ [OGE_NO_ALANI]: 9001, [OGE_AD_ALANI]: kotu }),
          oge({ [OGE_NO_ALANI]: 9002, [OGE_AD_ALANI]: eksikBosluk }),
          oge({ [OGE_NO_ALANI]: 9003, [OGE_AD_ALANI]: "Sağlam <b>Ad</b>" }),
        ],
        3,
      ),
    );
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => [(k as MevzuatKunye).mevzuat_no, (k as MevzuatKunye).ad])).toEqual([
      ["9001", "Ad"],
      ["9002", "Ad"],
      ["9003", "Sağlam Ad"],
    ]);
    expect(sonuc.uyarilar).toEqual(["filtre_yok_sayildi"]); // yalnız vurgu yokluğu uyarısı: hiçbir öğe `ayristirma_kaymasi_olasi` ile atlanmadı
  });

  /** Vurgu açılış etiketinin her boşluk aralığında `n` boşlukla biten (kapanmayan) girdiler; tırnak (yok, `'`, `"`), `;` var/yok, boşluk türü ve tekrarlı ön ek dahil. */
  function boslukAilesi(n: number): string[] {
    const girdiler: string[] = [];
    for (const tirnak of ["", "'", '"']) {
      for (const noktalivirgul of ["", ";"]) {
        const govde = `<span style=${tirnak}background-color:yellow${noktalivirgul}`;
        girdiler.push(govde + " ".repeat(n), govde + " ".repeat(n) + tirnak, govde + " ;".repeat(Math.floor(n / 2)));
      }
      for (const sonek of [" ", "\t\n", "\r \f"]) girdiler.push(`<span style=${tirnak}background-color:yellow${sonek.repeat(n).slice(0, n)}`);
      // her aralıkta bitenler (tırnak ve değerler arasında)
      for (const onek of [
        "<span",
        "<span style",
        "<span style=",
        `<span style=${tirnak}`,
        `<span style=${tirnak}background-color`,
        `<span style=${tirnak}background-color:`,
        `<span style=${tirnak}background-color:yellow`,
        `<span style=${tirnak}background-color:yellow;`,
      ]) {
        girdiler.push(onek + " ".repeat(n));
      }
    }
    girdiler.push(`<span style=background-color:yellow${" ".repeat(30)}`.repeat(Math.floor(n / 60))); // tekrarlı ön ek: toplam yine doğrusal
    girdiler.push(`</span${" ".repeat(n)}`); // kapanış etiketinin boşluk dizisi
    girdiler.push(`<span style=background-color:yellow>${"x".repeat(n)}`); // kapanışsız uzun iç metin
    return girdiler;
  }

  test("test_vurgu_temizleme_dogrusal_ve_kotu_girdiye_dayanikli", async () => {
    const acilis = vurgu("").split("</span>")[0];
    const kotu = acilis.repeat(50_000); // hiç kapanmayan 50 bin açılış etiketi (alan 4096 karakterle sınırlıdır)
    const { istemci } = hatYap(
      arama(
        [
          oge({ [OGE_AD_ALANI]: kotu }), // temizlenince ad kalmaz: öğe atlanır
          oge({ [OGE_NO_ALANI]: 9002, [OGE_AD_ALANI]: `Ad ${kotu}` }), // ad korunur
          oge({ [OGE_NO_ALANI]: 9003, [OGE_AD_ALANI]: `${"<".repeat(100_000)} Ad` }),
          oge({ [OGE_NO_ALANI]: 9004, [OGE_AD_ALANI]: `${"<span ".repeat(20_000)} Ad` }),
        ],
        4,
      ),
    );
    let bas = performance.now();
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(performance.now() - bas).toBeLessThan(5000);
    const kunyeler = new Map(sonuc.ogeler.map((k) => [(k as MevzuatKunye).mevzuat_no, (k as MevzuatKunye).ad]));
    expect(kunyeler.get("9002")).toBe("Ad");
    expect(kunyeler.has("9001")).toBe(false);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
    expect([...kunyeler.values()].every((ad) => Array.from(ad).length <= AD_AZAMI_KARAKTER)).toBe(true);

    // Boşluk dizisi ailesi (ReDoS): açılış etiketinin her boşluk aralığında biten, `>` içermeyen girdi. Bitişik isteğe bağlı `\s*` kümeleri küp (O(n³)) geri izleme üretirdi.
    // Süre sınırı bilerek cömert (< 1 sn).
    for (const n of [4096, 1_000_000]) {
      for (const girdi of boslukAilesi(n)) {
        bas = performance.now();
        const duz = duzMetin(girdi);
        const gecen = performance.now() - bas;
        expect(gecen, `${n} ${JSON.stringify(girdi.slice(0, 80))}`).toBeLessThan(1000);
        expect(Array.from(duz).length).toBeLessThanOrEqual(ALAN_AZAMI_KARAKTER);
      }
    }
    // `ara` içinde de (vurgu denetimi `baslik[:ALAN_AZAMI_KARAKTER]` üzerinde, künye kurma `duzMetin` ile): her kötü girdi bir öğenin adı
    const kotuler = boslukAilesi(ALAN_AZAMI_KARAKTER).filter((_, i) => i % 5 === 0);
    const ikinci = hatYap(arama(kotuler.map((ad, i) => oge({ [OGE_NO_ALANI]: 9100 + i, [OGE_AD_ALANI]: `${ad} x` })), kotuler.length));
    bas = performance.now();
    await ara(ikinci.istemci, { ifade: "kira", tur: 1 });
    expect(performance.now() - bas).toBeLessThan(1000);
  });

  test.each([4096, 1_000_000])("test_vurgu_desenleri_buyuk_girdide_dogrusal[%i]", (n) => {
    // Desenin kendisi (alan kırpılmadan) 1 MB'lık boşluk dizisinde bile doğrusaldır: kırpma tek savunma hattı olmasın.
    for (const girdi of boslukAilesi(n)) {
      for (const [ad, islem] of [
        ["search", () => VURGU_ACILISI.test(girdi)],
        ["sub", () => girdi.replace(VURGU_SARMALAYICI, "$<ic>")],
      ] as const) {
        const bas = performance.now();
        islem();
        expect(performance.now() - bas, `${ad} ${n} ${JSON.stringify(girdi.slice(0, 80))}`).toBeLessThan(1000);
      }
    }
  });

  test("vurgu desenleri: Python re.IGNORECASE Unicode eşlemesi (ſ ≡ s, Kelvin işareti ≡ k) ve sahiplenici anlamı", () => {
    expect(VURGU_ACILISI.test("<ſpan ſtyle='background-color:yellow'>")).toBe(true);
    expect(VURGU_ACILISI.test("<span style='bac\u212Aground-color:yellow'>")).toBe(true);
    expect(VURGU_ACILISI.test("<span style='background-color:yellow\">")).toBe(false); // tırnak çifti tutmaz
    expect(VURGU_ACILISI.test("<spanstyle='background-color:yellow'>")).toBe(false); // `span` ile `style` arası en az bir boşluk
    expect(duzMetin(`${vurgu("A")}<b>B</b>`)).toBe("AB");
  });
});

// --- brief testleri: metin ------------------------------------------------------------------------------

describe("metin", () => {
  test("test_iframe_utf8_bayt_1254_meta", async () => {
    const bayt = fixtureBayt("sentetik_iframe_9001.htm");
    expect(Buffer.from(bayt).includes("charset=windows-1254")).toBe(true); // meta windows-1254 der ...
    coz.decode(bayt); // ... ama baytlar UTF-8'dir (geçersizse TextDecoder fatal olmasa da aşağıda bozuk karakter çıkar)
    expect(new TextDecoder("utf-8", { fatal: true }).decode(bayt)).toContain("ı");
    expect(Buffer.from(bayt).includes(0xfd)).toBe(false); // windows-1254 `ı` baytı (0xFD) yok
    const { istemci, ag } = hatYap(htmlYanit(bayt));
    const belge = await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });

    expect(Belge.safeParse(belge).success).toBe(true);
    expect([belge.kunye, belge.mime, belge.uyarilar]).toEqual([null, "text/html", []]);
    expect(belge.metin).toContain("SENTETİK ÖRNEK KANUN"); // UTF-8 doğru çözüldü (windows-1254 sanılsaydı bozulurdu)
    expect(belge.metin).toContain("Sentetik üç yüz kırk dördüncü madde, birinci fıkra.");
    expect(belge.metin).toContain("ığdır şehri örneği");
    expect(belge.metin).toContain("çağrı, şirket, öğrenci");
    for (const bozuk of ["Ã", "Ä±", "Å", "\ufffd", "Ã¼"]) expect(belge.metin).not.toContain(bozuk);
    for (const gizli of ["gizli", "menü", "font-weight"]) expect(belge.metin).not.toContain(gizli); // betik ve stil atılır
    expect(belge.ham_sha256).toBe(createHash("sha256").update(bayt).digest("hex")); // ham bayt özgün yanıttır
    expect(Buffer.from(belge.ham_b64!, "base64").equals(Buffer.from(bayt))).toBe(true);
    expect([ag.istekler[0].yontem, ag.istekler[0].url]).toEqual(["GET", METIN_URL]);
    expect(ag.istekler).toHaveLength(1);
    expect(ag.istekler[0].basliklar.get("user-agent")).toBe(UA);
  });

  test("test_iframe_ters_beyan_ve_dogru_beyan_ayni_sonuc", async () => {
    // Beyan yalnız ipucudur: aynı UTF-8 baytlar `windows-1254` ya da `utf-8` beyanıyla aynı metni verir.
    const govde = (meta: string): string => `<html><head>${meta}</head><body><p>MADDE 1- Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç.</p></body></html>`;
    const metinler = new Set<string>();
    for (const meta of ["<meta charset=windows-1254>", '<meta http-equiv="Content-Type" content="text/html; charset=windows-1254">', "<meta charset=utf-8>", ""]) {
      for (const baslik of [{ "content-type": "text/html" }, { "content-type": "text/html; charset=windows-1254" }, { "content-type": "text/html; charset=utf-8" }]) {
        const { istemci } = hatYap(new Response(kodla.encode(govde(meta)), { status: 200, headers: baslik }));
        metinler.add((await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" })).metin);
      }
    }
    expect([...metinler]).toEqual(["MADDE 1- Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç."]);
  });

  test("test_iframe_gercek_1254_bayt_da_cozulur", async () => {
    const metin = "<html><head><meta charset=windows-1254></head><body><p>MADDE 1- Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.</p></body></html>";
    const { istemci } = hatYap(htmlYanit(cp1254Kodla(metin)));
    const belge = await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(belge.metin).toBe("MADDE 1- Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.");
  });

  test("test_metin_adres_sorgusu_dogru_kodlanir", async () => {
    const { istemci, ag } = hatYap(htmlYanit("<p>MADDE 1- x</p>"));
    await metinGetir(istemci, { tur: 7, no: "06698", tertip: "5" }); // baştaki sıfırlar atılır
    const istek = ag.istekler[0];
    expect([istek.yontem, istek.url]).toEqual(["GET", `${TABAN}/anasayfa/MevzuatFihristDetayIframe?MevzuatTur=7&MevzuatNo=6698&MevzuatTertip=5`]);
    expect(Object.fromEntries(new URL(istek.url).searchParams)).toEqual({ MevzuatTur: "7", MevzuatNo: "6698", MevzuatTertip: "5" });
    expect(istek.govde).toBeNull();
    expect(istek.basliklar.has("cookie")).toBe(false);
  });

  test("test_metin_bos_sayfa_bos_metin", async () => {
    const { istemci } = hatYap(htmlYanit("<html><head><script>x()</script><style>p{}</style></head><body> </body></html>"));
    expect(await sebepAyrinti(metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" }))).toEqual(["ayristirma", "bos_metin"]);
  });

  test("test_metin_asiri_buyuk_html_ayristirma_hatasi", async () => {
    // Python `kodlama.HTML_AZAMI_KARAKTER`'i 1000'e indirir; TS'te `secenek` yamasi kullanılmaz: gerçek sınırın bir ötesi gönderilir (gövde 20 MiB tavanının altında).
    const { istemci } = hatYap(htmlYanit("x".repeat(HTML_AZAMI_KARAKTER + 1)));
    expect(await sebepAyrinti(metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" }))).toEqual(["ayristirma", "html_cok_buyuk"]);
  });

  test("test_metin_buyuk_sayfa_ayni_sonucu_verir_ve_ham_b64_sinirli", async () => {
    const ham = kodla.encode(`<p>MADDE 1- ${"a ".repeat(Math.floor(HAM_B64_AZAMI_BAYT / 2) + 10)}</p>`);
    expect(ham.length).toBeGreaterThan(HAM_B64_AZAMI_BAYT);
    const { istemci } = hatYap(htmlYanit(ham));
    const belge = await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(belge.ham_b64).toBeNull();
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
    expect(belge.metin.startsWith("MADDE 1- a a a")).toBe(true);
  });

  test("test_doc_yolu_hic_kullanilmaz", async () => {
    const { istemci, ag } = hatYap(jsonYanit(fixture("sentetik_arama.json")), htmlYanit(fixtureBayt("sentetik_iframe_9001.htm")));
    await ara(istemci, { ifade: "sentetik", tur: 1 });
    await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(ag.istekler.map((i) => new URL(i.url).pathname)).toEqual(["/Anasayfa/MevzuatDatatable", "/anasayfa/MevzuatFihristDetayIframe"]);
    expect(ag.istekler.some((i) => i.url.includes(".doc") || i.url.includes("MevzuatMetin"))).toBe(false);
  });
});

// --- brief testleri: madde_ayikla --------------------------------------------------------------------------

const KANUN_METNI = `BİRİNCİ BÖLÜM
MADDE 343- (1) Üç yüz kırk üçüncü madde.
MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.
(2) İkinci fıkra.
Ek Madde 344- (1) Ek madde metni.
GEÇİCİ MADDE 344- (1) Geçici madde metni.
MADDE 345- (1) Üç yüz kırk beşinci madde.
Madde 346 – (1) Üç yüz kırk altıncı madde.
EK MADDE 1- (1) Birinci ek madde.
Geçici Madde 1 — (1) Birinci geçici madde.
MADDE 5/A- (1) Harfli madde.
MADDE 5- (1) Beşinci madde.
MADDE 6- (1) Altıncı madde.`;

describe("madde_ayikla", () => {
  test("test_madde_ayikla_m344_ve_gecici_madde_karismaz", () => {
    const m344 = maddeAyikla(KANUN_METNI, "344")!;
    expect(m344).toBe("MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."); // Ek Madde 344'e kadar
    for (const olmamali of ["Ek madde metni", "Geçici madde metni", "343", "345"]) expect(m344).not.toContain(olmamali);
    // Ek Madde ve Geçici Madde kendi başlarına ayrı başlıklardır: düz MADDE 344 sanılmaz
    expect(maddeAyikla("Ek Madde 344- (1) yalnız ek.\nMADDE 345- x", "344")).toBeNull();
    expect(maddeAyikla("GEÇİCİ MADDE 344- (1) yalnız geçici.\nMADDE 345- x", "344")).toBeNull();
    expect(maddeAyikla("Geçici Madde 344- (1) yalnız geçici.\nMADDE 345- x", "344")).toBeNull();
    expect(maddeAyikla("EK MADDE 344- (1) yalnız ek.\nMADDE 345- x", "344")).toBeNull();
    // düz madde, sonraki Ek/Geçici başlıkta biter; Ek/Geçici metinler maddenin parçası değildir
    expect(maddeAyikla("MADDE 344- a\nb\nEk Madde 1- c", "344")).toBe("MADDE 344- a\nb");
    expect(maddeAyikla("MADDE 344- a\nb\nGEÇİCİ MADDE 1- c", "344")).toBe("MADDE 344- a\nb");
    expect(maddeAyikla(KANUN_METNI, "345")).toBe("MADDE 345- (1) Üç yüz kırk beşinci madde.");
  });

  test.each([
    ["343", "MADDE 343- (1) Üç yüz kırk üçüncü madde."],
    ["346", "Madde 346 – (1) Üç yüz kırk altıncı madde."], // `Madde`, boşluk ve uzun tire
    ["5/A", "MADDE 5/A- (1) Harfli madde."],
    ["5-A", "MADDE 5/A- (1) Harfli madde."], // `5-A` ≡ `5/A`
    ["5-a", "MADDE 5/A- (1) Harfli madde."],
    [" 5 / A ", "MADDE 5/A- (1) Harfli madde."],
    ["5", "MADDE 5- (1) Beşinci madde."], // `5/A` ayrı maddedir
    ["0344", "MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."],
    ["6", "MADDE 6- (1) Altıncı madde."], // son madde: metnin sonuna kadar
  ])("test_madde_ayikla_numaralar_ve_bicimler[%j]", (maddeNo, beklenen) => {
    expect(maddeAyikla(KANUN_METNI, maddeNo)).toBe(beklenen);
  });

  test.each(["1", "34", "3440", "34", "7", "5/B", "5/AB", "1/A", "344/A", "99999", "100000"])("test_madde_ayikla_bulunamazsa_none[%s]", (maddeNo) => {
    // "1": yalnız `EK MADDE 1` ve `Geçici Madde 1` var; "34", "3440": numara öneki eşleşmez; "344/A": `344` başlığı harfsizdir
    expect(maddeAyikla(KANUN_METNI, maddeNo)).toBeNull();
  });

  test.each([
    null, 344, 5, true, "", " ", "x", "A", "5/", "/A", "5//A", "5-", "5/1", "-5", "5/é", "5/ABCD", "1234567", "0", "00", "5\n/A", "5/A/2", "３４４", "Madde 5",
  ])("test_madde_ayikla_gecersiz_madde_no_none_doner[%j]", (maddeNo) => {
    expect(maddeAyikla(KANUN_METNI, maddeNo)).toBeNull();
  });

  const cokMaddeli = (adet: number): string => Array.from({ length: adet }, (_, i) => `MADDE ${i + 1}- x${i + 1}\n`).join("");

  test("test_madde_ayikla_sinirlari_belgelenmis_degerlerde", () => {
    expect([MADDE_METIN_AZAMI_KARAKTER, MADDE_AZAMI_BASLIK, MADDE_NO_AZAMI_KARAKTER]).toEqual([8_000_000, 100_000, 32]);
  });

  test("test_madde_ayikla_asiri_uzun_metin_aranamadi_hatasi_sinirdaki_metin_islenir", async () => {
    // Sınır aşımı "madde yok" (`null`) DEĞİLDİR: `AdaptorHatasi` (aranamadı); kapı bunu `yok` diye göstermemeli (P3 düzeltme turu 1, M2).
    const sinir = MADDE_METIN_AZAMI_KARAKTER;
    const ustte = "MADDE 1- a\nMADDE 2- b\n";
    const tam = ustte + "z".repeat(sinir - ustte.length);
    expect(tam.length).toBe(sinir);
    expect(maddeAyikla(tam, "1")).toBe("MADDE 1- a"); // tam sınırda işlenir
    expect(maddeAyikla(tam, "3")).toBeNull(); // tam sınırda taranır: madde gerçekten yok
    for (const uzun of [`${tam}z`, `MADDE 1- a\n${"z".repeat(sinir)}`]) {
      expect(await sebepAyrinti(() => maddeAyikla(uzun, "1"))).toEqual(["ayristirma", "madde_metni_cok_buyuk"]);
    }
    expect(maddeAyikla(`${tam}z`, "bozuk madde no")).toBeNull(); // geçersiz girdi her zaman önce: hata değil null
  });

  test("test_madde_ayikla_asiri_uzun_madde_no_none_doner", () => {
    expect(maddeAyikla(KANUN_METNI, `${" ".repeat(33)}344`)).toBeNull();
    expect(maddeAyikla(KANUN_METNI, `344${" ".repeat(1_000_000)}`)).toBeNull();
    expect(maddeAyikla(KANUN_METNI, `344${" ".repeat(20)}`)).toBe(maddeAyikla(KANUN_METNI, "344")); // kısa boşluk kırpılır
  });

  test("test_madde_ayikla_en_cok_azami_baslik_taranir", async () => {
    const metin = cokMaddeli(MADDE_AZAMI_BASLIK + 10);
    expect(maddeAyikla(metin, "10")).toBe("MADDE 10- x10");
    expect(maddeAyikla(metin, String(MADDE_AZAMI_BASLIK))).toBe(`MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}`); // son taranan: sonraki başlık bitirir
    for (const ote of [MADDE_AZAMI_BASLIK + 1, MADDE_AZAMI_BASLIK + 10]) {
      // sınırın ötesi taranmaz: "yok" değil, "aranamadı"
      expect(await sebepAyrinti(() => maddeAyikla(metin, String(ote)))).toEqual(["ayristirma", "madde_basligi_siniri"]);
    }
  });

  test("test_madde_ayikla_tam_azami_baslik_kadar_baslikta_eksik_madde_yok_sayilir", () => {
    // Tarama TAMAMLANIRSA (başlık sayısı sınırı aşmıyorsa) olmayan madde `null`'dır: hata yalnız yarım tarama içindir.
    expect(maddeAyikla(cokMaddeli(MADDE_AZAMI_BASLIK), String(MADDE_AZAMI_BASLIK + 1))).toBeNull();
  });

  test("test_madde_ayikla_tam_sinirdaki_son_madde_metnin_sonuna_kadar", () => {
    const metin = cokMaddeli(MADDE_AZAMI_BASLIK);
    expect(maddeAyikla(metin, String(MADDE_AZAMI_BASLIK))).toBe(`MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}`);
    expect(maddeAyikla(metin, "1")).toBe("MADDE 1- x1");
  });

  test("test_madde_ayikla_baslik_dolu_en_buyuk_metinde_sinirli_surede_biter", async () => {
    // Sınırdaki metin `MADDE 1-` satırlarıyla doludur (≈ 900 bin başlık): tarama `MADDE_AZAMI_BASLIK` ile kesilir.
    const satir = "MADDE 1-\n";
    const metin = satir.repeat(Math.floor(MADDE_METIN_AZAMI_KARAKTER / satir.length));
    expect(metin.length).toBeLessThanOrEqual(MADDE_METIN_AZAMI_KARAKTER);
    const baslangic = performance.now();
    // hedef ilk MADDE_AZAMI_BASLIK başlıkta yok, daha çok başlık var: "aranamadı"
    expect(await sebepAyrinti(() => maddeAyikla(metin, "2"))).toEqual(["ayristirma", "madde_basligi_siniri"]);
    expect(maddeAyikla(metin, "1")).toBe("MADDE 1-");
    expect(performance.now() - baslangic).toBeLessThan(10_000); // ölçülen ≈ 0,1 sn; sınır bol (CPU'dan bağımsız)
  });

  test.each([null, 5, new Uint8Array([77]), ["MADDE 1- x"], "", "   ", "MADDE sayısı yok"])("test_madde_ayikla_gecersiz_metin_none_doner[%j]", (metin) => {
    expect(maddeAyikla(metin, "1")).toBeNull();
  });

  test.each([
    "MADDE 344 -(1) boşluklu tire",
    "MADDE 344–(1) en dash",
    "MADDE 344—(1) em dash",
    "Madde   344\t-\t(1) çok boşluk",
    "   MADDE 344- (1) başta boşluk",
    "\tMadde 344- (1) başta sekme",
    "\u00a0MADDE 344- (1) başta NBSP",
    "önceki satır\nMADDE 344- (1) ikinci satırda\n",
    "önceki satır\r\nMADDE 344- (1) CRLF\r\nMADDE 345- x",
  ])("test_madde_ayikla_baslik_bicimleri[%j]", (metin) => {
    const sonuc = maddeAyikla(metin, "344");
    expect(sonuc).not.toBeNull();
    expect(/^(MADDE 344|Madde {3}344|Madde 344)/.test(sonuc!.trim())).toBe(true);
    expect(sonuc).not.toContain("345");
  });

  test.each([
    "MADDE 344 (1) tire yok",
    "MADDE344- bitişik",
    "MADDELER 344- x",
    "madde 344- küçük harf",
    "Maddesi 344- x",
    "Bu MADDE 344- satır ortasında",
    "bkz. Madde 344- satır ortasında",
    "MADDE ３４４- x", // tam genişlikli rakam
    "MADDE 3 44- x",
    "Ek Madde 344- x",
    "EK  MADDE 344- x", // çift boşluk: yine `Ek` önekli başlıktır, düz madde değil
    "GEÇİCİ MADDE 344- x",
    "MADDE\n344- satır bölünmüş",
    "MADDE 1344- x",
    "MADDE 3440- x",
  ])("test_madde_ayikla_baslik_olmayan_ya_da_ek_gecici_eslesmez[%j]", (metin) => {
    expect(maddeAyikla(metin, "344")).toBeNull();
  });

  test("test_madde_ayikla_gorunmez_yumusak_tire_basligi_gizlemez", () => {
    // 6098: 464 ile tire arasında U+00AD vardır; başlık tanınmayınca m.463, m.464'ün metnini de taşıyordu.
    const metin = "MADDE 463- a\n2. Malzeme ve iş araçları\nMADDE 464\u00ad- b\nMADDE 465- c";
    expect(maddeAyikla(metin, "463")).toBe("MADDE 463- a\n2. Malzeme ve iş araçları");
    expect(maddeAyikla(metin, "464")).toBe("MADDE 464\u00ad- b");
    expect(maddeAyikla(metin, "465")).toBe("MADDE 465- c");
  });

  test("test_madde_ayikla_ilk_eslesme_alinir_ve_son_madde_sonuna_kadar", () => {
    expect(maddeAyikla("MADDE 7- ilk\nMADDE 8- x\nMADDE 7- ikinci", "7")).toBe("MADDE 7- ilk");
    expect(maddeAyikla("MADDE 9- a\nsatır\n\nson satır\n\n", "9")).toBe("MADDE 9- a\nsatır\n\nson satır");
  });

  test("test_madde_ayikla_bolum_basligi_sonraki_madde_basligina_kadar_maddeye_dahil", () => {
    // Kural: bir sonraki MADDE başlığına kadar (bölüm/kısım başlıkları madde başlığı değildir; bu bilinen bir sınırdır).
    const metin = "MADDE 10- a\nİKİNCİ BÖLÜM\nÖrnek Başlık\nMADDE 11- b";
    expect(maddeAyikla(metin, "10")).toBe("MADDE 10- a\nİKİNCİ BÖLÜM\nÖrnek Başlık");
  });

  // --- B5: maddeyi bitiren başlık ile istenebilen başlık aynı şey değildir ------------------------------------------------
  // Tanınmayan her başlık önceki maddeye yapışıyordu: gerçek mevzuatta "m.60" isteği m.61'in, "m.53/C" isteği m.53/Ç'nin metnini de veriyordu.

  test.each([
    "Mükerrer Madde 60 – b",
    "MÜKERRER MADDE 60- b",
    "Geçici Madde – b",
    "Ek Madde - b",
    "GEÇİCİ MADDE— b",
    "Geçici Madde -– b",
    "Muvakkat Madde 1 – b",
    "Ek Geçici Madde 5 – b",
    "Madde 60/Ç- b",
    "Madde 60/ğ – b",
    "Madde 60 /A(Ek: 16/7/2008-5787/11 md.)",
    "Madde 61[10] – b",
    "Madde 61 [2]– b",
    "Madde 61[14][15] – b",
    "MADDE 61. - (1) b",
    "MADDE 61.- (1) b",
    "MADDE 61 ‒ (1) b",
    "MADDE 61 − (1) b",
    "Madde 61 ilâ 70 – (Mülga: x)",
    "MADDE 61 ila 70- 4/4/2013 tarihli",
    "MADDE 61 ilâ70 – b",
    "Madde 61-70 - (Mülga: x)",
    "Madde (61 - 62) – (x)",
    "Madde 61, 62 ve 63 – (x)",
    "MADDE 61-62- 31/1/2018 tarihli ve 7068 sayılı",
    "Madde 61 (Mülga: 20/6/2012-6331/37 md.)",
    "Geçici Madde 2 (Mülga : 2/7/2018)",
    "Ek madde 1 – b",
    "Geçici madde 1 – b",
    "Gecici Madde 1- b",
    "Medde 61 – b",
    "Madda 61 – b",
    "Maddde 61 – b",
    "Madde: 61 – b",
    "MADDE 6l – b",
    "GEÇİCİ MADDE l8 – b",
  ])("test_madde_ayikla_taninan_her_baslik_onceki_maddeyi_bitirir[%s]", (sonraki) => {
    expect(maddeAyikla(`MADDE 60- a\n${sonraki}\nc`, "60")).toBe("MADDE 60- a");
  });

  test.each(["Madde 61", "Madde 61[1]", "Madde 61:", "MADDE 61 İşyerinin tamamı", "MADDE 61[1] (1) b"])("test_madde_ayikla_tiresiz_baslik_yalniz_sirasi_gelen_numarada_baslik[%s]", (sonraki) => {
    expect(maddeAyikla(`MADDE 60- a\n${sonraki}\nc`, "60")).toBe("MADDE 60- a");
    expect(maddeAyikla(`MADDE 60- a\n${sonraki}\nc`, "61")).toBe(`${sonraki}\nc`);
    expect(maddeAyikla(`MADDE 58- a\n${sonraki}\nc`, "58")).toBe(`MADDE 58- a\n${sonraki}\nc`); // sırası değil: değişiklik cetveli satırı ya da bölünmüş atıf
  });

  test.each([
    "Madde 62 uyarınca yapılan işlem",
    "Madde 5 ve 6 ncı maddeler saklıdır",
    "Madde 61 inci fıkra",
    "Madde 75",
    "Madde 62",
    "Ek Madde 2",
    "Geçici Madde 3",
    "Madde 5, 7, 9",
    "Mükerrer Madde 69, 132",
    "Ek Madde 1, 8 Sayılı Tarife",
    "Ek Madde 2 (birinci fıkrası hükmü)",
    "Madde kenar başlıkları, konuyu gösterir",
    "madde 61 – küçük harf",
    "Maddeler 61 – b",
    "“MADDE 61 – alıntı”",
    "Madde 61nci",
    "MADDE61- bitişik",
    "Madde ve Fıkrası",
    "Madde – numarasız",
    "MADDE 0 – sıfır",
    "Madde 1234567 – uzun",
    "MADDE 61/ABCD- b",
    "Ek 5 – b",
  ])("test_madde_ayikla_baslik_olmayan_satir_maddeyi_bitirmez[%s]", (satir) => {
    expect(maddeAyikla(`MADDE 60- a\n${satir}\nc`, "60")).toBe(`MADDE 60- a\n${satir}\nc`);
  });

  test.each([
    ["Madde 6 ilâ 11 – (Mülga: x)", ["6", "8", "11"], ["5", "12", "8/A"]],
    ["Madde 25-54 - (3194 sayılı Kanun ile ilgilidir.)", ["25", "30", "54"], ["24", "55"]],
    ["MADDE 39- 40- (x)", ["39", "40"], ["41"]],
    ["Madde 95 – 99 – (Mülga: x)", ["95", "97", "99"], ["100"]],
    ["Madde 57 -– 65 – (Mülga: x)", ["57", "60", "65"], ["66"]],
    ["Madde (7 - 8) – (x)", ["7", "8"], ["9"]],
    ["Madde 4, 5 ve 8 – (Mülga: x)", ["4", "5", "8"], ["6", "7"]],
    ["MADDE 6 – 7- 8- 9-(3/5/1985 tarihli)", ["6", "7", "9"], ["10"]],
    ["Madde 1 – 27 (Mülga : 25/10/1984)", ["1", "14", "27"], ["28"]],
    ["Madde 26-27- 2.7.1964 tarihli ve 492 sayılı", ["26", "27"], ["28"]],
    ["Madde 66 - 69 - Mülga: 7.9.1973", ["66", "68"], ["70"]],
    ["Madde 1-13/E- (Mülga: x)", ["1", "5", "13", "13/A", "13/D", "13/E"], ["5/A", "13/F", "13/AA", "14"]], // 1475: üst uç harfli
  ] as [string, string[], string[]][])("test_madde_ayikla_aralik_basligi_icindeki_her_maddeye_ayni_metni_verir[%s]", (baslik, icinde, disinda) => {
    for (const no of icinde) expect(maddeAyikla(`${baslik}\nsürer\nMADDE 900- x`, no), no).toBe(`${baslik}\nsürer`);
    for (const no of disinda) expect(maddeAyikla(`${baslik}\nsürer\nMADDE 900- x`, no), no).toBeNull();
  });

  test.each([
    ["Madde 1 – 18-19 Haziran 1986 tarihinde", "1", ["18", "19"]],
    ["Madde 3- 2003-2004 öğretim yılında", "3", ["2003", "2004"]],
    ["Madde 5 – 12-3-1986 tarihli", "5", ["12"]],
    ["Madde 7 – 1 – Kurul en yüksek organdır", "7", ["1"]],
    ["Madde 187 – 201 inci madde ile 277", "187", ["201"]],
    ["Madde 26 - 24 ve 25 inci maddelerde", "26", ["24", "25"]],
    ["Madde 18 – 1. (Değişik: x) İşlemleri yapanlar", "18", ["1"]],
    ["Madde 1 – 1992 - 1993 eğitim yılı", "1", ["1992"]],
    ["Madde 309- 4(Ek: 12/2/2004)", "309", ["4"]],
  ] as [string, string, string[]][])("test_madde_ayikla_tireden_sonraki_sayi_aralik_sayilmaz[%s]", (satir, no, degil) => {
    expect(maddeAyikla(satir, no)).toBe(satir);
    for (const d of degil) expect(maddeAyikla(satir, d), d).toBeNull();
  });

  // 4447, 5838, 5015: aralığın ardından tire ya da değişiklik notu değil, düz parantez gelir. Satırın kalanı yalnız o parantezse ve sıradaki düz başlık aralığı geçiyorsa aralıktır.
  test("test_madde_ayikla_parantezle_biten_aralik_siradaki_basligin_numarasiyla_taninir", () => {
    const not = "(17/7/1964 tarih ve 506 sayılı Kanunun çeşitli maddelerinde değişiklik yapmakta olup yerine işlenmiştir.)";
    const satirlar = [`Madde 1 – 17 ${not}`, `Madde 18-22${not}`, `Madde 23 – 26 ( ${not}`, "Ek Madde 1 – (Ek: 27/4/2006-5493/3 md.)", "Geçici Madde 1 – geçici", "Madde 27 – son"];
    const metin = satirlar.join("\n");
    for (const [no, i] of [["1", 0], ["2", 0], ["17", 0], ["18", 1], ["22", 1], ["23", 2], ["26", 2], ["27", 5]] as const) expect(maddeAyikla(metin, no), no).toBe(satirlar[i]);
    for (const no of ["28", "2/A"]) expect(maddeAyikla(metin, no), no).toBeNull();
  });

  test.each([
    ["Madde 3-6 (193 sayılı Kanun ile ilgili olup yerine işlenmiştir.)", "Madde 8- b"], // m.7 yok: sıradaki numara bitişin hemen ardındaki olmayabilir
    ["Madde 3-6 (193 sayılı Kanunun 5 inci maddesinin (A) ve (B) bentleri ile ilgili olup yerine işlenmiştir.)", "Madde 7- b"],
    ["Madde 3-6 (yerine işlenmiştir.).[4] (2) ", "Madde 7- b"], // dipnot imi
    ["Madde 3-6 (yerine işlenmiştir.)", "Geçici Madde 1- b"], // sonra düz başlık yok
    ["Madde 3-6 (yerine işlenmiştir.)\nMadde 4 Amaç", "Madde 7- b"], // tiresiz satır sıradaki başlık sayılmaz
  ])("test_madde_ayikla_satirin_kalani_parantezse_ve_siradaki_baslik_geciyorsa_araliktir[%s | %s]", (satir, sonraki) => {
    const metin = `MADDE 2- a\n${satir}\n${sonraki}`;
    for (const no of ["3", "4", "6"]) expect(maddeAyikla(metin, no), no).toBe(satir.trim());
    expect(maddeAyikla(metin, "7")).toBe(sonraki === "Madde 7- b" ? sonraki : null);
  });

  test.each([
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 8 – b", "15"],
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 17 – b", "15"],
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Geçici Madde 16 – b", "15"], // önekli başlık kanunun düz sırasını göstermez
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 16 uyarınca işlem yapılır.", "15"], // metindeki atıf
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 16\nMadde 16 Kapsam\nMadde 8 – b", "15"], // tiresiz satır kanıt değildir
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "madde 16 – b", "15"], // küçük harfli söz başlık değildir
    ["Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "", "15"], // sonraki başlık yok
    ["Madde 102 – 213 sayılı Kanunun (x) bendi", "Madde 214 – b", "213"], // parantez numaranın hemen ardında değil
    ["Madde 61 – 17/6/1964 tarihli ve 506 sayılı", "Madde 62 – b", "17"],
    ["Madde 6- 2 nci maddenin birinci fıkrasının (16), (18)", "Madde 7- b", "2"],
    ["MADDE 2- 6 (altı) ay içinde yönetmelik çıkarılır.", "MADDE 7- yabancı", "3"], // sıradaki başlık başka kanunun olabilir: parantezden sonra metin sürüyor
    ["MADDE 2- 6 (altı) ay içinde yönetmelik çıkarılır.(1)", "MADDE 7- yabancı", "3"], // satırın sonundaki parantez dipnot imi
    ["MADDE 2- 6 (altı", "MADDE 7- b", "3"], // kapanmıyor
    ["MADDE 2- 6 (altı)", "MADDE 3- b", "4"], // sıradaki başlık aralığın içinde
  ])("test_madde_ayikla_parantezle_biten_sayi_siradaki_baslik_tutmuyorsa_aralik_degildir[%s | %s]", (satir, sonraki, degil) => {
    const metin = `${satir}\n${sonraki}`;
    expect(maddeAyikla(metin, degil)).toBeNull();
    expect(maddeAyikla(metin, /[0-9]+/.exec(satir)![0])!.startsWith(satir)).toBe(true);
  });

  test.each([
    ["MADDE 5- 10 (on) yıl geçerlidir. Bu Kanuna aşağıdaki madde eklenmiştir.\nMADDE 11- alıntı\nMADDE 6- b", "6", "MADDE 6- b"], // alıntının numarası bitiş + 1
    ["MADDE 9- 10 (on)\nEk Madde 1- x\nMADDE 10- b", "10", "MADDE 10- b"], // sıradaki başlık bitişin kendisi
  ])("test_madde_ayikla_tireden_sonraki_sayi_kanunun_kendi_maddesini_ortmez[%s]", (metin, no, beklenen) => {
    expect(maddeAyikla(metin, no)).toBe(beklenen);
  });

  test("test_madde_ayikla_ortak_basligin_hemen_ardindaki_acik_baslik_maddenin_kendisidir", () => {
    const metin = "Madde 1 ilâ 13 - (5018 ile ilgilidir.)\nMadde 13- a) b\nMadde 14- c";
    expect(maddeAyikla(metin, "13")).toBe("Madde 13- a) b");
    expect(maddeAyikla(metin, "12")).toBe("Madde 1 ilâ 13 - (5018 ile ilgilidir.)");
    // Araya başka madde girdiyse aynı numara başka kanundan alıntıdır: ilk eşleşme (ortak başlık) kalır.
    expect(maddeAyikla("Madde 30-35-(5422 ile ilgilidir.)\nMadde 36- y\nMadde 35. - alıntı", "35")).toBe("Madde 30-35-(5422 ile ilgilidir.)");
  });

  test("test_madde_ayikla_basliklari_tiresiz_yazan_mevzuatta_atlanan_numara_sirayi_bozmaz", () => {
    const metin = "Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 4 - 6 - (Mülga: x)\nMadde 9\nd\nMadde 10\ne";
    expect(maddeAyikla(metin, "5")).toBe("Madde 4 - 6 - (Mülga: x)");
    expect(maddeAyikla(metin, "9")).toBe("Madde 9\nd");
    expect(maddeAyikla(metin, "10")).toBe("Madde 10\ne");
    expect(maddeAyikla("Madde 1\na\nMadde 2\nb\nMadde 5\nc", "2")).toBe("Madde 2\nb\nMadde 5\nc"); // iki örnek yetmez
    expect(maddeAyikla("Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 14\nd", "3")).toBe("Madde 3\nc\nMadde 14\nd"); // en çok 10
    expect(maddeAyikla("Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 2\nd", "3")).toBe("Madde 3\nc\nMadde 2\nd"); // geri gitmez
  });

  // --- B5 düzeltme turu: metinde geçen her başlık bu mevzuatın maddesi değildir --------------------------------------------

  // 3520 sayılı Kanun'un sonu: altı maddeden sonra yalnız başlık hücrelerinden oluşan bir değişiklik cetveli gelir (I1).
  const CETVELLI = "Madde 5 – e\n\nMadde 6 – f\n\nEk Madde 2\n\nMadde 3\n\nMadde 7\n\nEk Madde 7\n\nMadde 8\n\nEk Madde 8\n\nMadde 9\nEk Madde 9\n\nMadde 10[1]:\n \nMadde 11\n(fıkra üç)";

  test("test_madde_ayikla_cetvel_satiri_madde_sayilmaz", () => {
    for (const no of ["7", "8", "9", "10", "11"]) expect(maddeAyikla(CETVELLI, no), no).toBeNull();
    expect(maddeAyikla(CETVELLI, "6")).toBe(CETVELLI.slice(CETVELLI.indexOf("Madde 6")));
  });

  test("test_madde_ayikla_tiresiz_baslik_ardindan_metin_gelince_yine_baslik", () => {
    // Cetvel hücresini ayıran, ardından gelen satırın da YALNIZ başlık olmasıdır; metinli ya da tireli sonraki başlık bunu yapmaz.
    const metin = "Madde 1\na\nMadde 2\n\nMadde 3 – c\nMadde 4\nMadde 5 İşyerinin d\nMadde 6";
    for (const [no, beklenen] of [["1", "Madde 1\na"], ["2", "Madde 2"], ["3", "Madde 3 – c"], ["4", "Madde 4"], ["5", "Madde 5 İşyerinin d"], ["6", "Madde 6"]]) expect(maddeAyikla(metin, no), no).toBe(beklenen);
  });

  test.each([
    ["Madde 45- 2918 sayılı Kanunun 35 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "Madde 35. - Araçların muayeneleri yapılır.", "45", "35"], // 5228
    ["Madde 2- Deniz İş Kanununa aşağıdaki madde eklenmiştir.", "EK MADDE 1. - 51 inci maddenin son fıkrası", "2", null], // 4854
    ["MADDE 21- 4708 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.", "GEÇİCİ MADDE 4- (1) b", "21", null], // 7143
    ["MADDE 23- 5651 sayılı Kanuna aşağıdaki ek madde eklenmiştir.[2]", "EK MADDE 5- (1) b", "23", null], // 7578: cümlenin ardında dipnot
    ["MADDE 23- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.(1) (2)", "MADDE 5- (1) b", "23", "5"], // yönetmelikte dipnot yuvarlak ayraçlıdır
    ["Madde 7 – (1) a\n(2) 21 inci maddesi başlığı ile birlikte aşağıdaki şekilde yeniden düzenlenmiştir:", "Madde 21 – b", "7", "21"], // 4629
    ["Madde 3 – 4 üncü maddesine aşağıdaki hüküm getirilmiştir. ", "Madde 4/A – b", "3", "4/A"],
    ["MADDE 3- 193 sayılı Kanunun 69 uncu maddesi aşağıdaki şekilde yeniden düzenlenmiştir.\n“Ticari kazançlarda hasılat tespiti:", "MADDE 69- b", "3", "69"], // 7524: alıntının kendi kenar başlığı araya girer
  ])("test_madde_ayikla_alintilanan_baslik_maddeyi_bitirmez[%s]", (giris, alinti, no, alintiNo) => {
    const sonraki = `MADDE ${Number(no) + 1}- kendi maddesi`;
    const metin = `${giris}\n\n${alinti}\nalıntı sürer\n${sonraki}`;
    expect(maddeAyikla(metin, no)).toBe(`${giris}\n\n${alinti}\nalıntı sürer`);
    if (alintiNo !== null) expect(maddeAyikla(metin, alintiNo), alintiNo).toBeNull();
    expect(maddeAyikla(metin, String(Number(no) + 1))).toBe(sonraki);
  });

  // Kanun numara atladıysa (m.8 yok) giriş cümlesinden sonra gelen başlık kendi maddesi de olabilir: numarası, kanunun önceki ve sonraki maddesinin arasındaysa öyledir.
  test.each([
    ["MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- c\nMADDE 10- d", { 7: "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", 8: null, 9: "MADDE 9- c", 10: "MADDE 10- d" }],
    // Çok maddeli alıntı: 20'den sonraki başlık (21) da alıntıdır, kanunun sıradaki maddesi 9'dur.
    ["MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x\nMADDE 21- y\nMADDE 9- c\nMADDE 10- d", { 7: "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x", 20: null, 9: "MADDE 9- c", 10: "MADDE 10- d" }],
    // Kanunun sırası yürütme maddesiyle biter: ondan büyük numaralı 21 ve 22 sıraya girip m.20'yi kanunun maddesi yapamaz.
    [
      "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x\nMADDE 21- y\nMADDE 22- z\nMADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
      { 7: "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x", 20: null, 21: "MADDE 21- y", 8: "MADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür." },
    ],
    // Kanun bittikten sonra gelenler (daha uzun bir dizi kursalar da) sıraya girmez, aralarındaki alıntı da kanunun maddesi olmaz.
    [
      "MADDE 5- 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 7- b\nMADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMADDE 1- x\nMADDE 2- y\nMADDE 3- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 10- z\nMADDE 12- t",
      { 5: "MADDE 5- 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.", 7: "MADDE 7- b", 10: null, 12: "MADDE 12- t" },
    ],
    // İlk maddeden önce giriş cümlesi: kanunun önceki maddesi olmadığından m.3'ün onun olduğuna kanıt yoktur.
    ["1 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 3- x\nMADDE 5- y", { 3: null, 5: "MADDE 5- y" }],
    // Yürütme maddesi yoksa metnin son başlığı kanunun son maddesi sayılmaz.
    ["MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- c\nMADDE 10- d\nMADDE 3- yabancı", { 7: "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", 9: "MADDE 9- c", 10: "MADDE 10- d" }],
    // Başlıklarını tiresiz yazan kanun: alıntı sırayı ilerletmez, m.4 ve m.6 tanınır.
    [
      "Madde 1\na\nMadde 2\nb\nMadde 3\n35 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 35 – x\nMadde 4\nd\nMadde 5\n40 ıncı maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 40 – y\nMadde 6\nf",
      { 3: "Madde 3\n35 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 35 – x", 4: "Madde 4\nd", 6: "Madde 6\nf", 35: null, 40: null },
    ],
    // Ardından kanunun maddesi gelmiyorsa kanıt yoktur: alıntı sayılır.
    ["MADDE 7- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- x", { 7: "MADDE 7- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- x", 9: null }],
    // Önekli alıntının numarası düz sırada aranmaz.
    ["MADDE 3- Aynı Kanuna aşağıdaki ek madde eklenmiştir.\nEK MADDE 4- x\nMADDE 5- y", { 3: "MADDE 3- Aynı Kanuna aşağıdaki ek madde eklenmiştir.\nEK MADDE 4- x", 4: null, 5: "MADDE 5- y" }],
    // Alıntılanan yürütme maddesi kanunu bitirmez.
    [
      "MADDE 5- 12 nci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 12- Bu Kanunu Bakanlar Kurulu yürütür.\nMADDE 6- b\nMADDE 7- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nCETVEL",
      { 6: "MADDE 6- b", 7: "MADDE 7- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", 12: null },
    ],
  ] as [string, Record<string, string | null>][])("test_madde_ayikla_giris_cumlesinden_sonra_araya_dusen_numara_kanunun_maddesidir[%s]", (metin, beklenen) => {
    for (const [no, madde] of Object.entries(beklenen)) expect(maddeAyikla(metin, no), no).toBe(madde);
  });

  test.each([
    ["Madde 28- son cümlesi aşağıdaki şekilde değiştirilmiştir.", "Madde 29- b"], // 5615: sıradaki numara kanunun kendi maddesidir
    ["MADDE 28- 5 inci maddesine aşağıdaki fıkra eklenmiştir.", "MADDE 28/A- b"],
    ["Madde 28- ek gösterge rakamları, aşağıda gösterildiği şekilde değiştirilmiştir.", "Geçici Madde 4- b"], // 657
    ["Madde 28- Aşağıdaki hükümler uygulanır. 5 inci maddesine “x” ibaresi eklenmiştir.", "Geçici Madde 4- b"],
    ["Madde 28- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“(3) Yeni fıkra.”", "Geçici Madde 4- b"], // alıntı kapandı
  ])("test_madde_ayikla_giris_cumlesi_olmadan_ya_da_sirasi_gelen_baslik_maddeyi_bitirir[%s]", (madde28, sonraki) => {
    expect(maddeAyikla(`${madde28}\n${sonraki}`, "28")).toBe(madde28);
  });

  test.each([
    ["14", "MADDE 14 - (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "(1) SAYILI LİSTE[67]\nİHDAS EDİLEN KADROLAR"], // 5651
    ["64", "Madde 64 – Bu kanunun hükümlerini icraya İcra Vekilleri Heyeti memurdur.", "7201 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN"],
    ["33", "Madde 33 – Bu kanunu Bakanlar Kurulu yürütür.", "(1) SAYILI TABLO[19][20]"], // 488
    ["65", "Madde 65 – Bu Kanun Hükmünde Kararnameyi Bakanlar Kurulu yürütür.[5]", "8/6/1984 TARİH VE 233 SAYILI K.H.K.'YE İŞLENEMİYEN HÜKÜMLER"],
    ["41", "Madde 41 – (Değişik: 19/4/1983 - KHK - 66/11 md.)\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.", "6235 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN"],
    ["28", "MADDE 28- (1) Bu Kanunun;\na) 26 ncı maddesini Türkiye Büyük Millet Meclisi Başkanı,\nb) Diğer hükümlerini Bakanlar Kurulu,\nyürütür.", "CETVEL"], // 7143
    ["110", "Madde 110 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.4", "Ek - 1 Sayılı Liste:"], // 2876: köşeli ayracı düşmüş dipnot imi
    ["239", "Madde 239 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.[123]", "(1) SAYILI CETVEL"], // üç basamaklı dipnot imi
    ["32", "MADDE 32- (1) Bu Yönetmelik hükümlerini Cumhurbaşkanı yürütür.(1)", "(1) Bu maddede geçen ibare değiştirilmiştir."], // 2014/6459: yönetmelikte dipnot imi yuvarlak ayraçlıdır
    ["40", "Madde 40 – Bu kanun hükümlerini Adliye, Dahiliye, Maliye Bakanları yerine getirir.", "22/12/1934 TARİHLİ VE 2644 SAYILI ANA KANUNA İŞLENEMEYEN GEÇİCİ MADDE:"],
    ["17", "MADDE 17 – (1) Bu Cumhurbaşkanlığı Kararnamesi hükümlerini Cumhurbaşkanı yürütür.", "2 SAYILI CUMHURBAŞKANLIĞI KARARNAMESİNE İŞLENEMEYEN HÜKÜMLER[11]"],
  ])("test_madde_ayikla_yurutme_maddesinden_sonraki_cetvel_maddeye_yapismaz[%s: %s]", (no, madde, kuyruk) => {
    expect(maddeAyikla(`MADDE 2- b\n${madde}\n\n${kuyruk}\nx`, no)).toBe(madde);
    expect(maddeAyikla(`MADDE 2- b\n${madde}\n\n${kuyruk}\nGeçici Madde 1 – c\nMADDE 3- yabancı`, no)).toBe(madde);
  });

  test.each([
    "Madde 5 – Bu Kanun kapsamındaki görevleri Bakanlık yürütür.\nCetvel", // yürütülen, kanunun kendisi değil
    "Madde 5 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür. Ancak istisnalar saklıdır.\nCetvel",
    "MADDE 5- (1) Bu Karar hükümlerini Cumhurbaşkanı yürütür.\nEk", // kararın ekindeki yönetmelik bu maddeden SONRA başlar
  ])("test_madde_ayikla_yurutme_cumlesi_olmayan_maddenin_sonu_kesilmez[%s]", (madde) => {
    expect(maddeAyikla(`MADDE 4- a\n${madde}`, "5")).toBe(madde);
  });

  test("test_madde_ayikla_kanun_suruyorsa_yurutme_maddesi_kesilmez", () => {
    // 66 sayılı Kanun: yürütme maddesi sondan bir öncekidir; kalan satır sonraki maddenin kenar başlığıdır, cetvel değil.
    const metin = "Madde 11 – İşbu kanunun icrayı ahkamına Büyük Millet Meclisi memurdur.\nYürürlük\nMadde 12 – b";
    expect(maddeAyikla(metin, "11")).toBe("Madde 11 – İşbu kanunun icrayı ahkamına Büyük Millet Meclisi memurdur.\nYürürlük");
    // Başlıklarını tiresiz yazan kanunda sıradaki tiresiz madde de kanunu sürdürür.
    const tiresiz = "Madde 1\na\nMadde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nYürürlük\nMadde 3\nc";
    expect(maddeAyikla(tiresiz, "2")).toBe("Madde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nYürürlük");
    expect(maddeAyikla(tiresiz, "3")).toBe("Madde 3\nc");
  });

  // Kanunu yalnız HEMEN sonraki numara sürdürür: işlenemeyen hükmün numarası da yürütme maddesininkinden büyük olabilir.
  test.each(["10", "18", "893"])("test_madde_ayikla_yurutme_maddesinden_sonraki_yabanci_madde_kanunu_surdurmez[%s]", (no) => {
    const yurutme = "MADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.";
    const yabanci = `MADDE ${no} – İşlenemeyen hüküm.`;
    const metin = `MADDE 7- a\n${yurutme}\n5/6/2003 TARİHLİ VE 4875 SAYILI KANUNUN HÜKMÜDÜR:\n${yabanci}`;
    expect(maddeAyikla(metin, "8")).toBe(yurutme);
    expect(maddeAyikla(metin, no)).toBe(yabanci);
  });

  test("test_madde_ayikla_kanun_bittikten_sonra_tiresiz_satir_madde_degildir", () => {
    // 506, 1219, 3520: cetvelin `Madde 4` satırı sırası gelen numaradır ve ardından metin gelir.
    const metin = "MADDE 2- b\nMADDE 3- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMadde 4\n1/1/1985\nMadde 5 İle eklenen";
    expect(maddeAyikla(metin, "3")).toBe("MADDE 3- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.");
    for (const no of ["4", "5"]) expect(maddeAyikla(metin, no), no).toBeNull();
  });

  // Gövdeyi açan tireli `Madde 1 –`den önceki tiresiz satırlar, çoğu hüküm taşımıyorsa ve kanun maddelerini tireli yazıyorsa içindekiler listesidir.
  test.each([
    ["MADDE 1- a\nMADDE 2- b\nMADDE 3- c\nMADDE 4- d", { 1: "MADDE 1- a", 2: "MADDE 2- b", 3: "MADDE 3- c", 4: "MADDE 4- d" }],
    ["Madde 1- a\nMadde 2 ilâ 4 – (Mülga: x)", { 1: "Madde 1- a", 2: "Madde 2 ilâ 4 – (Mülga: x)", 3: "Madde 2 ilâ 4 – (Mülga: x)", 4: "Madde 2 ilâ 4 – (Mülga: x)" }],
    ["Madde 1 ilâ 3 – (Mülga: x)\nMadde 4- d", { 1: "Madde 1 ilâ 3 – (Mülga: x)", 3: "Madde 1 ilâ 3 – (Mülga: x)", 4: "Madde 4- d" }], // gövdeyi ortak başlık açıyor
    ["MADDE 1- a\nMADDE 2\nb\nMADDE 3- c\nMADDE 4- d", { 1: "MADDE 1- a", 2: "MADDE 2\nb", 3: "MADDE 3- c" }], // gövdede tek tiresiz başlık (6098 m.428)
    // Numara atlayan kanun (m.3 yok): liste satırı kanunun sırasına girmez, m.4 alıntı sanılmaz.
    ["MADDE 1- a\nMADDE 2- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 4- d\nMADDE 5- e", { 2: "MADDE 2- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", 4: "MADDE 4- d", 5: "MADDE 5- e" }],
  ] as [string, Record<string, string>][])("test_madde_ayikla_icindekiler_listesi_madde_sayilmaz[%s]", (govde, beklenen) => {
    const metin = `İÇİNDEKİLER\nMadde 1 Amaç\nMadde 2 Kapsam ......\nMadde 3\nMadde 4 Süre vb. işler\nBİRİNCİ BÖLÜM\nAmaç:\n${govde}`;
    for (const [no, madde] of Object.entries(beklenen)) expect(maddeAyikla(metin, no), no).toBe(madde);
  });

  test.each([
    ["Madde 1 Amaç\nMadde 2 Kapsam\nMadde 3 Kalkınma Bankası A.Ş.\nMadde 4 Yürütme\nMADDE 1- a\nMADDE 2- b\nMADDE 3- c\nMADDE 4- d", { 1: "MADDE 1- a", 2: "MADDE 2- b", 3: "MADDE 3- c", 4: "MADDE 4- d" }],
    // Ön söz son satırın ardındadır; o satır tartıya girmez.
    ["Madde 1 Amaç\nMadde 2 Yürütme\nBu Yönetmelik, 5411 sayılı Kanunun 93 üncü maddesine dayanılarak hazırlanmıştır.\nMADDE 1- a\nMADDE 2- b", { 1: "MADDE 1- a", 2: "MADDE 2- b" }],
    // Gövdedeki iki tireli başlık beş madde taşıyor.
    ["Madde 1 Amaç\nMadde 2 Kapsam.\nMadde 3 Tanımlar\nMadde 4 Süre\nMadde 5 Yürütme\nMadde 1 ilâ 4 – (Mülga: x)\nMADDE 5- e", { 1: "Madde 1 ilâ 4 – (Mülga: x)", 3: "Madde 1 ilâ 4 – (Mülga: x)", 5: "MADDE 5- e" }],
    // Aralıklı noktalı dolgu cümle değildir.
    ["Madde 1 Amaç . . . .\nMadde 2 Kapsam . . . .\nMadde 3 Yürütme . . . .\nMADDE 1- a\nMADDE 2- b\nMADDE 3- c", { 1: "MADDE 1- a", 2: "MADDE 2- b", 3: "MADDE 3- c" }],
  ] as [string, Record<string, string>][])("test_madde_ayikla_icindekiler_listesinde_noktali_satir_ve_on_soz_olabilir[%s]", (metin, beklenen) => {
    for (const [no, madde] of Object.entries(beklenen)) expect(maddeAyikla(metin, no), no).toBe(madde);
  });

  test.each([
    ["Madde 1\na.\nMadde 2\nb.\nMadde 3\nc.\nMadde 4\nŞu hüküm uygulanır:\nMadde 2 – yabancı\nMadde 5\ne.", { 1: "Madde 1\na.", 2: "Madde 2\nb.", 4: "Madde 4\nŞu hüküm uygulanır:", 5: "Madde 5\ne." }],
    ["Madde 1\na\nMadde 2\nb.[1] (2)\nMadde 3\nc\nMadde 4\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 5\ne", { 1: "Madde 1\na", 2: "Madde 2\nb.[1] (2)", 3: "Madde 3\nc", 5: "Madde 5\ne" }], // tek cümle yeter; ardında dipnot imi
    ["Madde 1\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 2\nb.", { 1: "Madde 1\nŞu hüküm uygulanır:", 2: "Madde 2\nb." }], // tek başlık liste değildir
    ["Madde 1\na.\nMadde 2\nb.\nMadde 1 ilâ 2 – (x)", { 1: "Madde 1\na.", 2: "Madde 2\nb." }],
    ["Madde 1\na\nMadde 2\n1 inci maddesi aşağıdaki şekilde değiştirilmiştir:\nMADDE 1- x\nMadde 3\nc", { 1: "Madde 1\na", 3: "Madde 3\nc" }], // giriş cümlesinin ardındaki `Madde 1 –` gövdeyi açmaz
    ["Madde 1\na\nMadde 2\nb\nMadde 1/A – (Ek: x)", { 1: "Madde 1\na", 2: "Madde 2\nb", "1/A": "Madde 1/A – (Ek: x)" }], // gövdeyi m.1 açar, m.1/A değil
    ["Madde 1\na\nMadde 2\nb\nGeçici Madde 1 – x", { 1: "Madde 1\na", 2: "Madde 2\nb" }],
    ["Madde 1\na\nMadde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMADDE 1- yabancı", { 1: "Madde 1\na" }], // kanun bittikten sonra
    ["Madde 1\na\nMadde 2\nb\nMadde 3\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", { 1: "Madde 1\na", 2: "Madde 2\nb", 3: "Madde 3\nBu Kanun hükümlerini Bakanlar Kurulu yürütür." }],
    // Yürütme maddesi olmayan metne bütün bir kanun eklenmiş: maddelerin hiçbiri ya da yalnız yarısı hüküm taşımıyor.
    ["Madde 1\na.\nMadde 2\nb.\nMadde 3\nc.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", { 1: "Madde 1\na.", 2: "Madde 2\nb.", 3: "Madde 3\nc." }],
    ["Madde 1\na\nMadde 2\nb.\nMadde 3\nc\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", { 1: "Madde 1\na", 2: "Madde 2\nb.", 3: "Madde 3\nc" }],
    ["Madde 1\na. \nMadde 2\nb.\u00a0\nMadde 3\nc.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", { 1: "Madde 1\na.", 2: "Madde 2\nb." }], // cümlenin ardında boşluk
    // Hiçbir madde cümleyle bitmiyor ama kanun maddelerini tiresiz yazıyor: tireli başlık yalnız alıntıda; önekli başlık sayılmaz.
    ["Madde 1\na\nMadde 2\nŞu hüküm uygulanır:\nMadde 1 – yabancı", { 1: "Madde 1\na", 2: "Madde 2\nŞu hüküm uygulanır:" }],
    ["Madde 1\na\nMadde 2\nb\nMadde 3\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 4\nd\nEk Madde 1 – e\nGeçici Madde 1 – f\nGeçici Madde 2 – g", { 1: "Madde 1\na", 2: "Madde 2\nb", 4: "Madde 4\nd" }],
  ] as [string, Record<string, string>][])("test_madde_ayikla_basliklari_tiresiz_yazan_kanunun_maddeleri_icindekiler_sayilmaz[%s]", (metin, beklenen) => {
    for (const [no, madde] of Object.entries(beklenen)) expect(maddeAyikla(metin, no), no).toBe(madde);
  });

  test("test_madde_ayikla_genis_aralik_ve_atlamali_tiresiz_metin_baslik_sayilmaz", () => {
    const genis = "Madde 1-600- (Mülga: x)"; // aralık en çok 500 numara: bu, 1 inci maddedir
    expect(maddeAyikla(genis, "1")).toBe(genis);
    for (const no of ["300", "600"]) expect(maddeAyikla(genis, no), no).toBeNull();
    // Mülga madde atlama izni yalnız tek başına duran satırındır; `Madde 6 İşyerinin …` cümle başı olabilir.
    const tiresiz = "Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 6 İşyerinin d";
    expect(maddeAyikla(tiresiz, "3")).toBe("Madde 3\nc\nMadde 6 İşyerinin d");
    expect(maddeAyikla(tiresiz, "6")).toBeNull();
    // Ortak başlıktan sonra sıra SON numaradan sürer.
    expect(maddeAyikla("MADDE 1- a\nMadde 2-4 - (Mülga: x)\nMadde 5\nb", "5")).toBe("Madde 5\nb");
  });

  test("test_madde_ayikla_turkce_harfli_madde_kendi_metnini_verir", () => {
    const metin = "MADDE 8/C- c\nMADDE 8/Ç- ç\nMADDE 8/G- g\nMADDE 8/Ğ- ğ\nMADDE 8/I- ı\nMADDE 8/İ- i\nMADDE 8/ÇÇ- çç\nMADDE 9- x";
    for (const [no, beklenen] of [
      ["8/C", "MADDE 8/C- c"], ["8/c", "MADDE 8/C- c"], ["8/Ç", "MADDE 8/Ç- ç"], ["8-ç", "MADDE 8/Ç- ç"], ["8/G", "MADDE 8/G- g"], ["8/ğ", "MADDE 8/Ğ- ğ"], ["8/çç", "MADDE 8/ÇÇ- çç"],
      ["8/I", "MADDE 8/I- ı"], ["8/ı", "MADDE 8/I- ı"], ["8/İ", "MADDE 8/İ- i"], ["8/i", "MADDE 8/İ- i"], // Türkçe harf çiftleri: ı ↔ I, i ↔ İ
    ]) expect(maddeAyikla(metin, no), no).toBe(beklenen);
    // Çift yoksa ASCII yazım (tr:// adresi harfi katlar) tek adayı bulur; C/Ç gibi başka harfler hiçbir zaman birbirinin yerine geçmez.
    expect(maddeAyikla("MADDE 3/H- h\nMADDE 3/I- ı\nMADDE 4- x", "3-i")).toBe("MADDE 3/I- ı");
    expect(maddeAyikla("MADDE 41/H- h\nMADDE 41/İ- i\nMADDE 42- x", "41/I")).toBe("MADDE 41/İ- i");
    expect(maddeAyikla("MADDE 5/C- c\nMADDE 6- x", "5/Ç")).toBeNull();
    expect(maddeAyikla("MADDE 5/Ç- ç\nMADDE 6- x", "5/C")).toBeNull();
  });

  test("test_madde_ayikla_metin_ciktisiyla_birlikte_calisir", async () => {
    const { istemci, ag } = hatYap(htmlYanit(fixtureBayt("sentetik_iframe_9001.htm")));
    const belge = await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });
    expect(maddeAyikla(belge.metin, "344")).toBe("MADDE 344- (1) Sentetik üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra: ığdır şehri örneği.");
    expect(maddeAyikla(belge.metin, "344/A")).toBe("MADDE 344/A- (1) Harfli madde metni.");
    expect(maddeAyikla(belge.metin, "345")).toBe("MADDE 345- (1) Sentetik üç yüz kırk beşinci madde.");
    expect(maddeAyikla(belge.metin, "346")!.startsWith("MADDE 346 – (1) Sentetik üç yüz kırk altıncı madde")).toBe(true);
    expect(maddeAyikla(belge.metin, "999")).toBeNull();
    expect(ag.istekler).toHaveLength(1); // madde_ayikla istek atmaz
  });

  test("test_madde_ayikla_saf_islevdir_islem_degildir", () => {
    expect(Object.keys(mevzuatGovAdaptoru.islemler)).not.toContain("madde_ayikla");
    expect(Object.keys(mevzuatGovAdaptoru.islemler)).not.toContain("maddeAyikla");
    const sonuc = maddeAyikla(KANUN_METNI, "344");
    expect(typeof sonuc).toBe("string"); // eşzamanlı (Promise değil)
    expect(sonuc).toBe(maddeAyikla(KANUN_METNI, "344"));
  });

  // --- madde_ayikla: büyük girdide doğrusal ---------------------------------------------------------------

  const BUYUK_BAYT = 1_000_000;

  /** Süreyi ölçer; sınır aşımı hatası ("madde yok" değil "aranamadı") kabul edilir ve süre yine ölçülür (M2). */
  function sureli(maddeNo: string, metin: string): { sure: number; sonuc: string | null | AdaptorHatasi } {
    const bas = performance.now();
    let sonuc: string | null | AdaptorHatasi;
    try {
      sonuc = maddeAyikla(metin, maddeNo);
    } catch (e) {
      if (!(e instanceof AdaptorHatasi)) throw e;
      expect(e.sebep).toBe("ayristirma");
      expect(["madde_basligi_siniri", "madde_metni_cok_buyuk"]).toContain(e.ayrinti);
      sonuc = e;
    }
    return { sure: performance.now() - bas, sonuc };
  }

  test("test_madde_ayikla_1_mb_gercekci_metin_doğrusal", () => {
    const parcalar = Array.from({ length: 2999 }, (_, i) => `MADDE ${i + 1}- (1) Sentetik madde metni, satır dolgusu. ${"Lorem ipsum dolor sit amet. ".repeat(8)}`);
    const metin = parcalar.join("\n");
    expect(metin.length).toBeGreaterThan(BUYUK_BAYT * 0.8);
    let { sure, sonuc } = sureli("2999", metin);
    expect(typeof sonuc === "string" && sonuc.startsWith("MADDE 2999- ") && !sonuc.includes("MADDE 3000")).toBe(true);
    expect(sure).toBeLessThan(5000);
    ({ sure, sonuc } = sureli("9999", metin));
    expect(sonuc).toBeNull();
    expect(sure).toBeLessThan(5000);
  });

  test.each([
    ["satir_sonlari", () => "\n".repeat(BUYUK_BAYT)],
    ["yatay_bosluk", () => `${" ".repeat(BUYUK_BAYT)}MADDE 1-`],
    ["bosluk_satirlari", () => "  \n".repeat(Math.floor(BUYUK_BAYT / 3))],
    ["tek_satir_madde_yigini", () => "MADDE 1- ".repeat(Math.floor(BUYUK_BAYT / 9))],
    ["baslik_yigini", () => "MADDE 1-\n".repeat(Math.floor(BUYUK_BAYT / 9))],
    ["bitmeyen_rakam", () => `MADDE ${"1".repeat(BUYUK_BAYT)}`],
    ["bitmeyen_harf", () => `MADDE 1/${"A".repeat(BUYUK_BAYT)}`],
    ["bitmeyen_onek", () => "Ek ".repeat(Math.floor(BUYUK_BAYT / 3))],
    ["madde_bosluk_yigini", () => `MADDE${" ".repeat(BUYUK_BAYT)}x`],
    ["sekme_ve_satirlar", () => "MADDE \t".repeat(Math.floor(BUYUK_BAYT / 7))],
    ["karisik", () => "MADDE 12   \nEk Madde\t5 \n  Geçici   Madde 7  \n".repeat(Math.floor(BUYUK_BAYT / 45))],
    ["bitmeyen_aralik", () => `Madde 1${" - 2".repeat(Math.floor(BUYUK_BAYT / 4))}`],
    ["aralik_yigini", () => `Madde 1${" ve 2".repeat(30)} \n`.repeat(Math.floor(BUYUK_BAYT / 160))],
    ["dipnot_yigini", () => `Madde 1${"[1]".repeat(Math.floor(BUYUK_BAYT / 3))}`],
    ["bagsiz_bosluk", () => `Madde 1${" ".repeat(BUYUK_BAYT)}ve${" ".repeat(BUYUK_BAYT)}x`],
    ["noktali_bosluk", () => `Madde 1${" ".repeat(BUYUK_BAYT)}.${" ".repeat(BUYUK_BAYT)}x`],
    ["tireli_bosluk", () => `Madde 1 - 2${" ".repeat(BUYUK_BAYT)}-${" ".repeat(BUYUK_BAYT)}x`],
    ["cift_onek", () => `Ek${" ".repeat(BUYUK_BAYT)}Geçici${" ".repeat(BUYUK_BAYT)}Madde${" ".repeat(BUYUK_BAYT)}x`],
    ["ciplak_satirlar", () => "Madde 1\nMadde 2\n".repeat(Math.floor(BUYUK_BAYT / 16))],
    ["parantezli_aralik", () => "Madde 1 - 9 (x)\n".repeat(Math.floor(BUYUK_BAYT / 32)) + "Ek Madde 5 - x\nMadde 5 uyarınca\n".repeat(Math.floor(BUYUK_BAYT / 64))],
    // Aralığı sıradaki düz başlık onaylar; her satırda baştan aranırsa süre kareseldir (100 KB'ta 49 sn, 1 MB'ta saatler): iki aile bu yüzden 100 KB.
    ["parantezli_numara", () => "Madde (1 - 9) (x)\n".repeat(Math.floor(BUYUK_BAYT / 180))],
    ["parantezli_numara_sonda_baslik", () => `${"Madde (1 - 9) (x)\n".repeat(Math.floor(BUYUK_BAYT / 180))}Madde 10 – `],
    ["parantezli_kalan", () => `Madde 1 - 9 (${"a(b)c) ".repeat(Math.floor(BUYUK_BAYT / 7))}x`],
    ["icindekiler_bosluk", () => `Madde 1 Amaç\nMadde 2 Kapsam. (1) [2]${" ".repeat(BUYUK_BAYT)}x\nMadde 3 Süre\nMadde 1 – a`],
    ["alinti_adaylari", () => `MADDE 1- a\n${"aşağıdaki madde eklenmiştir.\nMADDE 9- b\n".repeat(Math.floor(BUYUK_BAYT / 40))}MADDE 10- c`],
  ])("test_madde_ayikla_kotu_girdide_dogrusal[%s]", (ad, uret) => {
    // Her aile 1 MB: geri izlemeli bir kalıp dakikalarca sürerdi; burada saniyeler içinde (çok bol sınır) biter.
    const metin = uret();
    expect(sureli("5/A", metin).sure, `${ad} 5/A`).toBeLessThan(5000);
    expect(sureli("1", metin).sure, `${ad} 1`).toBeLessThan(5000);
  });

  test.each([
    ["rakam_bosluk", () => `1${" ".repeat(BUYUK_BAYT)}x`],
    ["sekme_yigini", () => `111111${"\t".repeat(BUYUK_BAYT)}/`],
    ["iki_bosluk_yigini", () => `1${" ".repeat(BUYUK_BAYT)}/${" ".repeat(BUYUK_BAYT)}ABCD`],
    ["uzun_harf", () => `1/${"A".repeat(BUYUK_BAYT)}`],
    ["uzun_rakam", () => "9".repeat(BUYUK_BAYT)],
  ])("test_madde_no_girdisi_buyuk_girdide_dogrusal_ve_gecersiz[%s]", (_ad, uret) => {
    // `madde_no` girdisi uzun boşluk/harf/rakam dizisinde de doğrusaldır; biçim bozuk olduğundan `null` döner.
    const { sure, sonuc } = sureli(uret(), "MADDE 1- metin");
    expect(sonuc).toBeNull();
    expect(sure).toBeLessThan(1000);
  });

  test("test_madde_ayikla_cok_sayida_baslikta_sonuc_dogru", () => {
    const metin = Array.from({ length: 100_000 }, (_, i) => `MADDE ${i + 1}- x${i + 1}`).join("\n");
    const { sure, sonuc } = sureli("77777", metin);
    expect(sonuc).toBe("MADDE 77777- x77777");
    expect(sure).toBeLessThan(5000);
  });
});

// --- arama: künye ---------------------------------------------------------------------------------------------

describe("arama: künye", () => {
  test("test_sentetik_arama_kunyeleri", async () => {
    const { istemci } = hatYap(jsonYanit(fixture("sentetik_arama.json")));
    const sonuc = await ara(istemci, { ifade: "sentetik", tur: 1 });
    expect(AramaSonucu.safeParse(sonuc).success).toBe(true);
    expect(sonuc.toplam).toBe(3); // süzgeçli toplam (recordsFiltered), recordsTotal (852) değil
    expect(sonuc.ogeler.every((k) => MevzuatKunye.safeParse(k).success)).toBe(true);
    expect(sonuc.ogeler).toHaveLength(3);
    const [bir, iki, uc] = sonuc.ogeler as MevzuatKunye[];
    expect(bir).toEqual({
      tip: "mevzuat",
      kaynak: "mevzuat_gov",
      kimlik: "mevzuat_gov:1.5.9001",
      mevzuat_no: "9001",
      ad: "SENTETİK ÖRNEK KANUN",
      tur: "1",
      tertip: "5",
      rg_tarihi: "2011-02-04",
      rg_sayisi: "27836",
      gerekce_id: null,
      resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=9001&MevzuatTur=1&MevzuatTertip=5",
      tr_uri: "tr://kanun/9001",
      validity_signal: null,
      bayatlik: null,
      consensus_signal: null,
    });
    expect(bir.tr_uri).not.toBeNull();
    expect([iki.kimlik, iki.mevzuat_no, iki.tertip, iki.rg_tarihi, iki.rg_sayisi, iki.tr_uri]).toEqual([
      "mevzuat_gov:1.5.9002", "9002", "5", "2012-07-01", "28000", "tr://kanun/9002",
    ]); // "09002" → "9002"; ISO tarih-saat → gün; sayı → metin
    expect([uc.ad, uc.rg_tarihi, uc.rg_sayisi]).toEqual(["SENTETİK ÜÇÜNCÜ & DÖRDÜNCÜ KANUN", null, null]); // alanı olmayan/boş RG bilgisi: null, uyarı yok
    expect(sonuc.uyarilar).toEqual([]);
    expect(new Set(sonuc.ogeler.map((k) => (k as MevzuatKunye).kimlik)).size).toBe(3);
    expect(sonuc.ogeler.every((k) => (k as MevzuatKunye).resmi_link.startsWith("https://www.mevzuat.gov.tr/"))).toBe(true);
  });

  test("test_kimlik_metin_girdisine_olduğu_gibi_verilir", async () => {
    // Künyedeki kimlik `mevzuat_gov:<tur>.<tertip>.<no>`; parçaları `metin`'e aynen verilebilir.
    const { istemci, ag } = hatYap(arama([oge({ [OGE_NO_ALANI]: "0006698" })]), htmlYanit("<p>MADDE 1- x</p>"));
    const sonuc = await ara(istemci, { ifade: "kvkk", tur: 1 });
    expect(sonuc.ogeler).toHaveLength(1);
    const kunye = sonuc.ogeler[0] as MevzuatKunye;
    expect([kunye.kimlik, kunye.mevzuat_no]).toEqual(["mevzuat_gov:1.5.6698", "6698"]);
    const [tur, tertip, no] = kunye.kimlik.slice("mevzuat_gov:".length).split(".");
    await metinGetir(istemci, { tur: Number(tur), no, tertip });
    expect(Object.fromEntries(new URL(ag.istekler[1].url).searchParams)).toEqual({ MevzuatTur: "1", MevzuatNo: "6698", MevzuatTertip: "5" });
  });

  test.each([
    [1, "tr://kanun/6698"],
    [2, null],
    [5, "tr://mulga/6698"], // mülga mevzuat (F5): Bedesten'deki kaydıyla aynı adres
    [7, null],
    [99, null],
  ])("test_tr_uri_yalniz_kanun_ve_mulga_icin[%i]", async (tur, trUri) => {
    // (varsayılan satır tertip 5: Kanun için adres üretilir)
    const { istemci } = hatYap(arama([oge({ [OGE_NO_ALANI]: 6698, [OGE_TUR_ALANI]: tur })]));
    const sonuc = await ara(istemci, { ifade: "kvkk", tur });
    expect(sonuc.ogeler).toHaveLength(1);
    const kunye = sonuc.ogeler[0] as MevzuatKunye;
    expect(kunye.tr_uri).toBe(trUri);
    if (tur === 1) expect(kunye.tr_uri).not.toBeNull(); // Python `kanun_uri` adres üretti
    expect(kunye.kimlik).toBe(`mevzuat_gov:${tur}.5.6698`);
    expect(kunye.resmi_link).toBe(`https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=${tur}&MevzuatTertip=5`);
  });

  test.each([
    ["3", null, false],
    ["4", "tr://kanun/6698", false],
    ["5", "tr://kanun/6698", false],
    ["2", null, false],
    ["1", null, false],
    ["6", null, true], // Düstur'da böyle bir tertip yok: tanınmıyor
    ["35", null, true],
    ["0", null, true],
  ])("test_kanun_serisi_korumasi_tr_uri_yalniz_tertip_4_ya_da_5[%s]", async (tertip, trUri, uyariVar) => {
    // Görev 12b ek 1: tertip 3 = 1960 öncesi seri (aynı numara başka kanun): künye kalır, `tr_uri` üretilmez, uyarı yazılmaz.
    // 12b inceleme I-1: tertip Düstur'un 1–5 tertibi dışındaysa `tertip_bilinmiyor` uyarısı yazılır (eski seri 1–3 sessiz).
    const { istemci } = hatYap(arama([oge({ [OGE_NO_ALANI]: 6698, [OGE_TERTIP_ALANI]: tertip })]));
    const sonuc = await ara(istemci, { ifade: "kvkk", tur: 1 });
    expect(sonuc.ogeler).toHaveLength(1);
    const kunye = sonuc.ogeler[0] as MevzuatKunye;
    expect([kunye.kimlik, kunye.tertip, kunye.tr_uri]).toEqual([`mevzuat_gov:1.${tertip}.6698`, tertip, trUri]);
    expect(sonuc.uyarilar).not.toContain("tr_uri_uretilemedi"); // eski seri bir veri kalitesi sorunu değildir
    expect(sonuc.uyarilar.includes("tertip_bilinmiyor")).toBe(uyariVar);
  });

  test.each([4, 7, 9])("tertip_bilinmiyor uyarısı yalnız Kanun türünde yazılır: tür %i künyesi Düstur dışı tertipte de uyarısızdır", async (tur) => {
    // 12b inceleme I-1: KHK/CBK/yönetmelik/tebliğ künyesi zaten `tr_uri: null`dur; tertip beklentisi Kanun serisine özgüdür.
    const { istemci } = hatYap(arama([oge({ [OGE_NO_ALANI]: 375, [OGE_TERTIP_ALANI]: "35", [OGE_TUR_ALANI]: YOK })]));
    const sonuc = await ara(istemci, { ifade: "khk", tur });
    expect(sonuc.ogeler).toHaveLength(1);
    expect((sonuc.ogeler[0] as MevzuatKunye).tr_uri).toBeNull();
    expect(sonuc.uyarilar).not.toContain("tertip_bilinmiyor");
  });

  test("test_mulga_kunye_adresi_tertibe_bakmaz (818: tertip 3)", async () => {
    const { istemci } = hatYap(arama([oge({ [OGE_NO_ALANI]: 818, [OGE_TERTIP_ALANI]: "3", [OGE_TUR_ALANI]: YOK })]));
    const kunye = (await ara(istemci, { ifade: "borçlar", tur: 5 })).ogeler[0] as MevzuatKunye;
    expect([kunye.kimlik, kunye.tur, kunye.tr_uri]).toEqual(["mevzuat_gov:5.3.818", "5", "tr://mulga/818"]);
  });

  test("test_resmi_link_istekteki_turu_tasir", async () => {
    const { istemci } = hatYap(arama([oge({ [OGE_TUR_ALANI]: YOK, [OGE_TERTIP_ALANI]: "3", [OGE_NO_ALANI]: "375" })]));
    const sonuc = await ara(istemci, { ifade: "khk", tur: 4 });
    expect(sonuc.ogeler).toHaveLength(1);
    const kunye = sonuc.ogeler[0] as MevzuatKunye;
    expect([kunye.kimlik, kunye.tur, kunye.tertip, kunye.tr_uri]).toEqual(["mevzuat_gov:4.3.375", "4", "3", null]); // tür alanı yok: istekteki kod
    expect(kunye.resmi_link).toBe("https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=375&MevzuatTur=4&MevzuatTertip=3");
    expect(resmiLink(4, "375", "3")).toBe(kunye.resmi_link);
  });

  test.each([
    ["Kanun", "Kanun"],
    ["  Cumhurbaşkanlığı Kararnamesi  ", "Cumhurbaşkanlığı Kararnamesi"],
    [1, "1"],
    ["1", "1"],
    [YOK, "1"],
    [null, "1"],
    ["", "1"],
    ["  ", "1"],
  ])("test_tur_alani_yazilir_yoksa_istekteki_kod[%j]", async (hamTur, beklenen) => {
    const { istemci } = hatYap(arama([oge({ [OGE_TUR_ALANI]: hamTur })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).tur)).toEqual([beklenen]);
    expect(sonuc.uyarilar).not.toContain("ayristirma_kaymasi_olasi");
  });

  test.each([2, "2", "02", 99, "07"])("test_baska_turun_ogesi_yanlis_kunyeye_donusmez[%j]", async (hamTur) => {
    // Kaynak türü süzmemişse (öğenin sayısal türü istenenle farklı) yanlış türün künyesi üretilmez: öğe atlanır.
    const { istemci } = hatYap(arama([oge({ [OGE_TUR_ALANI]: hamTur }), oge({ [OGE_NO_ALANI]: 9002 })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).mevzuat_no)).toEqual(["9002"]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
    expect(sonuc.toplam).toBe(2); // toplam kaynağınkidir
  });

  // `1.0` (float) vektörü taşınmadı: JS'te 1.0 === 1 (dosya başı notu).
  test.each([{ id: 1, ad: "Kanun" }, ["Kanun"], true, false])("test_okunamayan_tur_ogeyi_tutar_uyari_verir[%j]", async (hamTur) => {
    const { istemci } = hatYap(arama([oge({ [OGE_TUR_ALANI]: hamTur })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => [(k as MevzuatKunye).tur, (k as MevzuatKunye).tr_uri])).toEqual([["1", "tr://kanun/9001"]]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  // `mevzuatNo 6698.0`, `mevzuatTertip 5.0` (float) vektörleri taşınmadı (dosya başı notu).
  const BOZUK_ALANLAR: Record<string, unknown>[] = [
    { [OGE_NO_ALANI]: YOK },
    { [OGE_NO_ALANI]: null },
    { [OGE_NO_ALANI]: "" },
    { [OGE_NO_ALANI]: "   " },
    { [OGE_AD_ALANI]: YOK },
    { [OGE_AD_ALANI]: null },
    { [OGE_AD_ALANI]: "" },
    { [OGE_AD_ALANI]: "   " },
    { [OGE_AD_ALANI]: vurgu("") }, // temizlenince boş
    { [OGE_AD_ALANI]: "<b></b>" },
    { [OGE_AD_ALANI]: 123 },
    { [OGE_AD_ALANI]: ["Ad"] },
    { [OGE_TERTIP_ALANI]: YOK },
    { [OGE_TERTIP_ALANI]: null },
    { [OGE_TERTIP_ALANI]: "" },
    { [OGE_TERTIP_ALANI]: "  " },
    // numara okunamıyor / kalıba uymuyor
    { [OGE_NO_ALANI]: "6698/A" },
    { [OGE_NO_ALANI]: "12a" },
    { [OGE_NO_ALANI]: "-5" },
    { [OGE_NO_ALANI]: 0 },
    { [OGE_NO_ALANI]: "000" },
    { [OGE_NO_ALANI]: -5 },
    { [OGE_NO_ALANI]: 1234567 }, // 7 hane: künye numarası en çok 6 hane (`NO_KALIBI`; `metin` girdisi 9 haneye kadar kabul eder: `METIN_NO_KALIBI`)
    { [OGE_NO_ALANI]: "٦٦٩٨" }, // Arap-Hint rakamları
    { [OGE_NO_ALANI]: true },
    { [OGE_NO_ALANI]: [6698] },
    { [OGE_NO_ALANI]: { no: 6698 } },
    // tertip okunamıyor / kalıba uymuyor
    { [OGE_TERTIP_ALANI]: "x" },
    { [OGE_TERTIP_ALANI]: 123 },
    { [OGE_TERTIP_ALANI]: -1 },
    { [OGE_TERTIP_ALANI]: true },
    { [OGE_TERTIP_ALANI]: "5.0" },
    { [OGE_TERTIP_ALANI]: ["5"] },
  ];
  test.each(BOZUK_ALANLAR.map(etiketli))("test_eksik_ya_da_okunamayan_no_ad_tertip_ogeyi_atar[%s]", async (_ad, alanlar) => {
    const { istemci } = hatYap(arama([oge(alanlar), oge({ [OGE_NO_ALANI]: 9002 })], 2));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => (k as MevzuatKunye).mevzuat_no)).toEqual(["9002"]); // bozuk öğe atlanır, kalanlar sürer; çökmez
    expect(sonuc.toplam).toBe(2); // toplam kaynağınkidir
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test.each([null, 5, "metin", ["mevzuatNo"], true])("test_nesne_olmayan_oge_atlanir[%j]", async (nesneOlmayan) => {
    const { istemci } = hatYap(arama([nesneOlmayan, oge()], 2));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler).toHaveLength(1);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test.each([
    { no: 9001, ad: "Ad", tertip: 5, tur: 1 },
    { no: 9001, adi: "Ad", tertip: 5 },
    { kanunNo: 9001, mevzuatAd: "Ad", tertip: 5 }, // bedesten adları, burada aday değil
    { MevzuatNo: 9001, MevzuatAdi: "Ad", MevzuatTertip: 5 },
    { mevzuat_no: 9001, mevzuat_adi: "Ad", mevzuat_tertip: 5 },
    { id: 9001, name: "Ad", title: "Ad", baslik: "Ad", tur: 1 },
  ].map(etiketli))("test_alan_adlari_varliga_ozeldir_genel_yedek_yok[%s]", async (_ad, genel) => {
    const { istemci } = hatYap(arama([genel]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test("öğe alanı okuma prototip adlarından etkilenmez (constructor / __proto__ anahtarları)", async () => {
    const { istemci } = hatYap(jsonHam({ [TOPLAM_ANAHTARI]: 1, [LISTE_ANAHTARI]: JSON.parse('[{"constructor": 1, "__proto__": {"mevzuatNo": 5}, "toString": "x"}]') }));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test.each(
    ["yarın", "31.02.2011", "2011-13-01", "04/02/2011", 1296777600000, { gun: 4 }, ["04.02.2011"], true, 1.5, "9999-12-31T23:59:59-12:00"].map(etiketli),
  )("test_okunamayan_rg_tarihi_oge_kalir_ve_kayma_uyarisi[%s]", async (_ad, ham) => {
    const { istemci } = hatYap(arama([oge({ [OGE_RG_TARIHI_ALANI]: ham })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => [(k as MevzuatKunye).mevzuat_no, (k as MevzuatKunye).rg_tarihi])).toEqual([["9001", null]]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test.each(["0001-01-01", "0001-01-01T00:00:00", "0999-12-31", "01.01.0001"])(
    "yıl 0001–0999 tarihi sözleşme Tarih'inde yok: Python uçtan uca sonucu ayristirma/isci_semasi (ZodError/ic_hata ve null değil)[%s]",
    async (ham) => {
      const { istemci, ag } = hatYap(arama([oge({ [OGE_RG_TARIHI_ALANI]: ham })]));
      expect(await sebepAyrinti(ara(istemci, { ifade: "kira", tur: 1 }))).toEqual(["ayristirma", "isci_semasi"]);
      expect(ag.istekler).toHaveLength(1);
    },
  );

  test("yıl 1000 ve sonrası tarih kabul edilir; yıl<1000 tarihli öğe kapıda ayristirma/isci_semasi olur", async () => {
    const { istemci } = hatYap(arama([oge({ [OGE_RG_TARIHI_ALANI]: "1000-01-01" })]));
    expect(((await ara(istemci, { ifade: "kira", tur: 1 })).ogeler[0] as MevzuatKunye).rg_tarihi).toBe("1000-01-01");
    adaptorSil(KAYNAK);
    kaydet(mevzuatGovAdaptoru);
    try {
      const ag = sahteAg(arama([oge({ [OGE_RG_TARIHI_ALANI]: "0001-01-01" })]));
      const r = await kaynakCagirAyrintili(ENV, KAYNAK, "ara", { ifade: "kira", tur: 1 }, { manifestler: AKTIF, fetchFn: ag.fetchFn, gunluk: () => undefined });
      expect(r.sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "isci_semasi" });
    } finally {
      adaptorSil(KAYNAK);
      await istemcileriKapat();
    }
  });

  test.each([{ sayi: 1 }, ["27836"], 1.5, true, "x".repeat(65)].map(etiketli))("test_okunamayan_rg_sayisi_oge_kalir_ve_kayma_uyarisi[%s]", async (_ad, ham) => {
    const { istemci } = hatYap(arama([oge({ [OGE_RG_SAYISI_ALANI]: ham })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect(sonuc.ogeler.map((k) => [(k as MevzuatKunye).mevzuat_no, (k as MevzuatKunye).rg_sayisi])).toEqual([["9001", null]]);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
  });

  test.each([
    ["04.02.2011", "2011-02-04"],
    ["2011-02-04", "2011-02-04"],
    ["2011-02-03T22:00:00.000Z", "2011-02-04"],
    ["2011-02-03T21:00:00.000Z", "2011-02-03"],
    ["2012-07-01T21:00:00Z", "2012-07-02"],
    [null, null],
    ["", null],
    ["  ", null],
    [YOK, null],
  ])("test_rg_tarihi_bicimleri[%j]", async (ham, beklenen) => {
    const { istemci } = hatYap(arama([oge({ [OGE_RG_TARIHI_ALANI]: ham })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    expect((sonuc.ogeler[0] as MevzuatKunye).rg_tarihi).toBe(beklenen);
    expect(sonuc.uyarilar).not.toContain("ayristirma_kaymasi_olasi");
  });

  test("test_ad_ve_rg_sayisi_kisaltilir_ve_temizlenir", async () => {
    const { istemci } = hatYap(arama([oge({ [OGE_AD_ALANI]: "Ü".repeat(5000), [OGE_RG_SAYISI_ALANI]: "  28050\n(Mükerrer) " })]));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1 });
    const kunye = sonuc.ogeler[0] as MevzuatKunye;
    expect(kunye.ad).toBe("Ü".repeat(AD_AZAMI_KARAKTER));
    expect(kunye.rg_sayisi).toBe("28050 (Mükerrer)");
  });

  test("test_bos_sonuc", async () => {
    const { istemci } = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    const sonuc = await ara(istemci, { ifade: "olmayan", tur: 1 });
    expect([sonuc.ogeler, sonuc.toplam, sonuc.uyarilar]).toEqual([[], 0, []]);
  });

  test("test_json_float_sabitleri_tamsayi_sayilir (bilinen fark, Task 5 notu 3)", async () => {
    // Python'da `1.0` float'tır ve reddedilir; JSON'da `1.0` ≡ `1` olduğundan JS ayırt edemez. Float vektörleri bu yüzden taşınmadı.
    expect(1.0 === 1 && Number.isInteger(JSON.parse("1.0"))).toBe(true);
    const { istemci } = hatYap(arama());
    await expect(ara(istemci, { ifade: "kira", tur: JSON.parse("1.0") })).resolves.toBeDefined();
  });
});

// --- arama: istek gövdesi, sayfalama ---------------------------------------------------------------------------

describe("arama: sayfalama ve istek biçimi", () => {
  test.each([
    [0, 10, 0, 10],
    [1, 10, 10, 10],
    [2, 25, 50, 25],
    [0, 1, 0, 1],
    [7, 1, 7, 1],
    [3, 100, 300, 100],
    [1_000_000, 100, 100_000_000, 100],
  ])("test_sayfa_0_tabanli_start_sayfa_carpi_boyut[%i,%i]", async (sayfa, boyut, start, length) => {
    const { istemci, ag } = hatYap(arama());
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1, sayfa, boyut });
    const govde = istekGovdesi(ag.istekler[0]);
    expect([govde.start, govde.length]).toEqual([start, length]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_varsayilanlar_sayfa_0_boyut_10_yer_baslik", async () => {
    expect([VARSAYILAN_SAYFA, VARSAYILAN_BOYUT]).toEqual([0, 10]);
    const { istemci, ag } = hatYap(arama());
    await ara(istemci, { ifade: "kira", tur: 1 });
    const govde = istekGovdesi(ag.istekler[0]);
    expect([govde.start, govde.length, govde.parameters.AranacakYer]).toEqual([0, 10, "Baslik"]);
  });

  test.each([101, 250, 10_000])("test_boyut_100u_asarsa_kirpilir_ve_uyarilir[%i]", async (boyut) => {
    const { istemci, ag } = hatYap(arama());
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1, sayfa: 3, boyut });
    const govde = istekGovdesi(ag.istekler[0]);
    expect([govde.start, govde.length]).toEqual([300, 100]); // start kırpılmış boyuta göre
    expect(sonuc.uyarilar).toEqual(["boyut_kirpildi"]);
    expect(BILINEN_UYARILAR).toContain("boyut_kirpildi");
  });

  test("test_boyut_100_kirpilmaz", async () => {
    const { istemci, ag } = hatYap(arama());
    expect(AZAMI_BOYUT).toBe(100);
    expect((await ara(istemci, { ifade: "kira", tur: 1, boyut: 100 })).uyarilar).toEqual([]);
    expect(istekGovdesi(ag.istekler[0]).length).toBe(100);
  });

  test("sayfa*boyut güvenli tamsayıyı aşarsa istek atılmaz (Python sınırsız int; bilinen fark)", async () => {
    const { istemci, ag } = hatYap(arama());
    expect(await sebepAyrinti(ara(istemci, { ifade: "kira", tur: 1, sayfa: Number.MAX_SAFE_INTEGER, boyut: 100 }))).toEqual(["ayristirma", "gecersiz_sayfalama"]);
    expect(ag.istekler).toEqual([]);
  });

  test.each(YERLER.flatMap((yer) => [1, 2, 99].map((tur) => [yer, tur] as const)))("test_yer_ve_tur_govdeye_aynen_gider[%s,%i]", async (yer, tur) => {
    const { istemci, ag } = hatYap(arama());
    await ara(istemci, { ifade: "kira", tur, yer });
    const parametreler = istekGovdesi(ag.istekler[0]).parameters;
    expect([parametreler.AranacakYer, parametreler.MevzuatTur]).toEqual([yer, tur]);
  });

  test.each(["ab", "x".repeat(250), " ab ", `  ${"x".repeat(250)}  `, "İ".repeat(250), "a b", "😀".repeat(250)])("test_gecerli_ifade_kabul_edilir[%#]", async (ifade) => {
    const { istemci, ag } = hatYap(arama());
    await ara(istemci, { ifade, tur: 1 });
    expect(ag.istekler).toHaveLength(1);
  });

  test("test_istek_basliklari_antiforgery_uydurmaz", async () => {
    // Antiforgery/çerez ölçülmedi: adaptör belirteç kazımaz ya da uydurmaz; başlık eklemez.
    const { istemci, ag } = hatYap(arama());
    await ara(istemci, { ifade: "kira", tur: 1 });
    const basliklar = new Set([...ag.istekler[0].basliklar.keys()].map((a) => a.toLowerCase()));
    expect([...basliklar].filter((b) => !["user-agent", "content-type"].includes(b))).toEqual([]);
    expect(coz.decode(ag.istekler[0].govde!)).not.toContain("RequestVerificationToken");
    expect(ag.istekler).toHaveLength(1);
  });

  test.each([
    ["400", () => new Response("Bad Request", { status: 400 }), "http_400"],
    ["403", () => new Response("forbidden", { status: 403 }), "http_403"],
    ["200_html", () => htmlYanit("<html>The required antiforgery token was not supplied</html>"), "ayristirma"],
  ])("test_antiforgery_reddi_yuzeye_cikar_belirtec_aranmaz[%s]", async (_ad, yanit, sebep) => {
    const { istemci, ag } = hatYap(yanit());
    const hata = (await hataAl(ara(istemci, { ifade: "kira", tur: 1 }))) as AdaptorHatasi;
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect(hata.sebep).toBe(sebep);
    expect(ag.istekler).toHaveLength(1); // ikinci bir istek (belirteç için sayfa çekme) atılmaz
  });
});

// --- arama: girdi doğrulama (istek atılmadan) ------------------------------------------------------------------

// Float vektörleri (`tur 1.0`, `sayfa 0.0`, `boyut 10.0`) taşınmadı (dosya başı notu).
const GECERSIZ_ARAMA: Array<[Record<string, unknown>, string]> = [
  [{ ifade: null }, "gecersiz_ifade"],
  [{ ifade: 123 }, "gecersiz_ifade"],
  [{ ifade: ["kira"] }, "gecersiz_ifade"],
  [{ ifade: new Uint8Array([107, 105, 114, 97]) }, "gecersiz_ifade"], // Python `b"kira"`
  [{ ifade: "" }, "gecersiz_ifade"],
  [{ ifade: "   " }, "gecersiz_ifade"],
  [{ ifade: "a" }, "gecersiz_ifade"],
  [{ ifade: "  a  " }, "gecersiz_ifade"],
  [{ ifade: "x".repeat(251) }, "gecersiz_ifade"],
  [{ ifade: ` ${"x".repeat(251)}` }, "gecersiz_ifade"],
  [{ ifade: "😀".repeat(251) }, "gecersiz_ifade"], // 251 kod noktası (502 UTF-16 birimi): sınır kod noktasıyla sayılır
  [{ ifade: "\ud800ab" }, "gecersiz_ifade"], // yalnız vekil karakter: UTF-8'e kodlanamaz
  [{ ifade: "ab\udc00" }, "gecersiz_ifade"],
  [{ tur: null }, "gecersiz_tur"],
  [{ tur: "1" }, "gecersiz_tur"],
  [{ tur: "Kanun" }, "gecersiz_tur"],
  [{ tur: true }, "gecersiz_tur"],
  [{ tur: 0 }, "gecersiz_tur"],
  [{ tur: -1 }, "gecersiz_tur"],
  [{ tur: 100 }, "gecersiz_tur"],
  [{ tur: [1] }, "gecersiz_tur"],
  [{ yer: "baslik" }, "gecersiz_yer"],
  [{ yer: "BASLIK" }, "gecersiz_yer"],
  [{ yer: "" }, "gecersiz_yer"],
  [{ yer: null }, "gecersiz_yer"],
  [{ yer: "Hepsi" }, "gecersiz_yer"],
  [{ yer: "Baslik " }, "gecersiz_yer"],
  [{ yer: 1 }, "gecersiz_yer"],
  [{ yer: ["Baslik"] }, "gecersiz_yer"],
  [{ yer: "constructor" }, "gecersiz_yer"],
  [{ sayfa: -1 }, "gecersiz_sayfalama"],
  [{ sayfa: "0" }, "gecersiz_sayfalama"],
  [{ sayfa: true }, "gecersiz_sayfalama"],
  [{ sayfa: 1.5 }, "gecersiz_sayfalama"],
  [{ sayfa: null }, "gecersiz_sayfalama"],
  [{ boyut: 0 }, "gecersiz_sayfalama"],
  [{ boyut: -1 }, "gecersiz_sayfalama"],
  [{ boyut: "10" }, "gecersiz_sayfalama"],
  [{ boyut: true }, "gecersiz_sayfalama"],
  [{ boyut: null }, "gecersiz_sayfalama"],
];

describe("arama: girdi doğrulama", () => {
  test.each(GECERSIZ_ARAMA.map(([alanlar, ayrinti]) => [...etiketli(alanlar), ayrinti] as const))(
    "test_gecersiz_arama_girdisi_istek_atmadan_reddedilir[%s]",
    async (_ad, alanlar, ayrinti) => {
      const { istemci, ag } = hatYap(arama());
      expect(await sebepAyrinti(ara(istemci, { ifade: "kira", tur: 1, ...alanlar }))).toEqual(["ayristirma", ayrinti]);
      expect(ag.istekler).toEqual([]);
    },
  );

  test("test_zorunlu_alanlar_olmadan_cagri_olmaz", async () => {
    const { istemci, ag } = hatYap(arama());
    await expect(ara(istemci, { tur: 1 })).rejects.toThrow(TypeError);
    await expect(ara(istemci, { ifade: "kira" })).rejects.toThrow(TypeError);
    await expect(ara(istemci, { ifade: "kira", tur: 1, bilinmeyen: 1 })).rejects.toThrow(TypeError); // Python beklenmeyen anahtar sözcük
    await expect(ara(istemci, { ifade: "kira", tur: 1, MevzuatTur: 1 })).rejects.toThrow(TypeError);
    expect(ag.istekler).toEqual([]);
  });
});

// --- arama: yanıt biçimi ---------------------------------------------------------------------------------------

describe("arama: yanıt biçimi ve hatalar", () => {
  test.each([[], "metin", 5, null, true].map(etiketli))("test_govde_nesne_degilse_ayristirma[%s]", async (_ad, govde) => {
    const { istemci } = hatYap(jsonHam(govde));
    expect(await sebepAyrinti(ara(istemci, { ifade: "kira", tur: 1 }))).toEqual(["ayristirma", "govde_nesne_degil"]);
  });

  // Float vektörü (`recordsFiltered 1.5` kalır: JS'te de tamsayı değildir) — `0.0` türü yoktur.
  test.each(
    [
      {},
      { [TOPLAM_ANAHTARI]: 3 }, // `data` yok
      { [LISTE_ANAHTARI]: [], recordsTotal: 0 }, // süzgeçli toplam yok: `recordsTotal` bilerek okunmaz
      { [LISTE_ANAHTARI]: [oge()], recordsTotal: 852 },
      { items: [oge()], [TOPLAM_ANAHTARI]: 1 }, // genel yedek anahtar yok
      { results: [oge()], total: 1 },
      { rows: [oge()], total: 1 },
      { content: [oge()], totalElements: 1 },
      { mevzuatList: [oge()], total: 1 },
      { aaData: [oge()], iTotalRecords: 1 },
      { [LISTE_ANAHTARI]: { liste: [] }, [TOPLAM_ANAHTARI]: 0 },
      { [LISTE_ANAHTARI]: "yok", [TOPLAM_ANAHTARI]: 0 },
      { [LISTE_ANAHTARI]: null, [TOPLAM_ANAHTARI]: 0 },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: null },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: "0" },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: -1 },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: 1.5 },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: true },
      { [LISTE_ANAHTARI]: [], [TOPLAM_ANAHTARI]: [0] },
    ].map(etiketli),
  )("test_sarmalayici_ya_da_toplam_yoksa_ayristirma_kaymasi[%s]", async (_ad, govde) => {
    const { istemci } = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(ara(istemci, { ifade: "kira", tur: 1 }))).toEqual(["ayristirma_kaymasi", `${LISTE_ANAHTARI}_ya_da_${TOPLAM_ANAHTARI}`]);
  });

  test.each(
    ["ara", "metin"].flatMap((islem) =>
      (
        [
          [429, "hiz_siniri"],
          [500, "http_500"],
          [403, "http_403"],
          [404, "http_404"],
          [418, "http_418"],
        ] as const
      ).map(([kod, sebep]) => [islem, kod, sebep] as const),
    ),
  )("test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez[%s,%i]", async (islem, kod, sebep) => {
    const { istemci, ag } = hatYap(new Response("hata", { status: kod }));
    const hata = (await hataAl(() =>
      islem === "ara" ? ara(istemci, { ifade: "kira", tur: 1 }) : metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" }),
    )) as AdaptorHatasi;
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect(hata.sebep).toBe(sebep);
    expect(ag.istekler).toHaveLength(1); // adaptör yeniden denemez
  });

  test("test_captcha_isareti_insan_dogrulamasi_ve_ortak_kova_devresi (devre kesici bekçide: yalnız insan_dogrulamasi + retryAfterSn sınanır)", async () => {
    // CAPTCHA/WAF aşılmaz. Devre kesici kovası bekçi DO'sundadır (dosya başı notu); istemci yalnız `insan_dogrulamasi` ve devre süresini bildirir.
    const { istemci, ag } = hatYap(new Response('<div data-sitekey="x"></div>', { status: 403 }), arama());
    const hata = (await hataAl(ara(istemci, { ifade: "kira", tur: 1 }))) as AdaptorHatasi;
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect(hata.sebep).toBe("insan_dogrulamasi");
    expect(hata.retryAfterSn).toBeGreaterThanOrEqual(120);
    expect(ag.istekler).toHaveLength(1);
  });

  test("test_adaptor_gunluk_yazmaz_ifade_ve_metin_gunluge_girmez", async () => {
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((ad) => vi.spyOn(console, ad).mockImplementation(() => undefined));
    try {
      const { istemci, gunluk } = hatYap(jsonYanit(fixture("sentetik_arama.json")), htmlYanit(fixtureBayt("sentetik_iframe_9001.htm")));
      await ara(istemci, { ifade: "gizlisorguifadesi", tur: 1 });
      await metinGetir(istemci, { tur: 1, no: "9001", tertip: "5" });
      const kucuk = JSON.stringify(gunluk).toLowerCase();
      for (const yasak of ["gizlisorguifadesi", "9001", "sentetik", "mevzuatfihristdetay"]) expect(kucuk).not.toContain(yasak);
      expect(gunluk.map((s) => s.olay)).toEqual(["istek", "istek"]); // yalnız istemcinin istek satırları; adaptör kendisi günlük yazmaz
      for (const spy of konsol) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of konsol) spy.mockRestore();
    }
  });
});

// --- metin: girdi doğrulama ---------------------------------------------------------------------------------------

// Float vektörü (`tur 1.0`) taşınmadı (dosya başı notu).
const GECERSIZ_METIN: Array<[Record<string, unknown>, string]> = [
  [{ tur: null }, "gecersiz_tur"],
  [{ tur: "1" }, "gecersiz_tur"],
  [{ tur: true }, "gecersiz_tur"],
  [{ tur: 0 }, "gecersiz_tur"],
  [{ tur: 100 }, "gecersiz_tur"],
  [{ no: null }, "gecersiz_no"],
  [{ no: 9001 }, "gecersiz_no"],
  [{ no: "" }, "gecersiz_no"],
  [{ no: " " }, "gecersiz_no"],
  [{ no: "0" }, "gecersiz_no"], // yalnız sıfır
  [{ no: "000000" }, "gecersiz_no"],
  [{ no: "000000000" }, "gecersiz_no"], // 9 sıfır: yalnız sıfır
  [{ no: "1234567890" }, "gecersiz_no"], // 10 hane: `metin` sınırı 9
  [{ no: "0000000001" }, "gecersiz_no"], // 10 hane (sıfırlar dahil)
  [{ no: "12a" }, "gecersiz_no"],
  [{ no: "6698/A" }, "gecersiz_no"],
  [{ no: "-1" }, "gecersiz_no"],
  [{ no: "1.5" }, "gecersiz_no"],
  [{ no: " 6698" }, "gecersiz_no"],
  [{ no: "6698 " }, "gecersiz_no"],
  [{ no: "6698\n" }, "gecersiz_no"], // `$` kalıbı satır sonuna hoşgörülüdür; adaptör tam eşleşme ister
  [{ no: "66\n98" }, "gecersiz_no"],
  [{ no: "٦٦٩٨" }, "gecersiz_no"], // Arap-Hint rakamları
  [{ no: "６６９８" }, "gecersiz_no"], // tam genişlikli rakamlar
  [{ no: ["6698"] }, "gecersiz_no"],
  [{ no: "6698&MevzuatTur=2" }, "gecersiz_no"], // sorgu enjeksiyonu
  [{ tertip: null }, "gecersiz_tertip"],
  [{ tertip: 5 }, "gecersiz_tertip"],
  [{ tertip: "" }, "gecersiz_tertip"],
  [{ tertip: " " }, "gecersiz_tertip"],
  [{ tertip: "123" }, "gecersiz_tertip"],
  [{ tertip: "x" }, "gecersiz_tertip"],
  [{ tertip: "5\n" }, "gecersiz_tertip"],
  [{ tertip: " 5" }, "gecersiz_tertip"],
  [{ tertip: "-1" }, "gecersiz_tertip"],
  [{ tertip: "٥" }, "gecersiz_tertip"],
  [{ tertip: "5&MevzuatNo=1" }, "gecersiz_tertip"],
];

describe("metin: girdi doğrulama", () => {
  test.each(GECERSIZ_METIN.map(([alanlar, ayrinti]) => [...etiketli(alanlar), ayrinti] as const))(
    "test_gecersiz_metin_girdisi_istek_atmadan_reddedilir[%s]",
    async (_ad, alanlar, ayrinti) => {
      const { istemci, ag } = hatYap(htmlYanit("<p>MADDE 1- x</p>"));
      expect(await sebepAyrinti(metinGetir(istemci, { tur: 1, no: "9001", tertip: "5", ...alanlar }))).toEqual(["ayristirma", ayrinti]);
      expect(ag.istekler).toEqual([]);
    },
  );

  test("test_kunye_no_siniri_6_metin_girdisi_siniri_9", () => {
    // İki sınır AYRIDIR: künye (`ara` sonucu) 6 hane; `metin` girdisi kanun dışı türlerin 8–9 haneli numaralarını da taşır (ölçülen 20112226, 200915478).
    expect(NO_KALIBI.source).toBe("[0-9]{1,6}");
    expect(METIN_NO_KALIBI.source).toBe("[0-9]{1,9}");
  });

  const NO_CIFTLERI: Array<[string, string]> = [
    ["9001", "9001"],
    ["1", "1"],
    ["999999", "999999"],
    ["06698", "6698"],
    ["000001", "1"],
    ["00123", "123"],
    ["1234567", "1234567"], // 7 hane: `metin` sınırı 9 (künye `mevzuat_no` sınırı 6'da kalır)
    ["20112226", "20112226"], // ölçülen Bakanlar Kurulu yönetmeliği
    ["200915478", "200915478"], // en uzun (9 hane)
    ["000000001", "1"],
  ];
  test.each(NO_CIFTLERI.flatMap(([no, gonderilen]) => ["0", "1", "5", "05", "12", "99"].map((tertip) => [no, gonderilen, tertip] as const)))(
    "test_gecerli_metin_girdisi_kabul_edilir[%s→%s,%s]",
    async (no, gonderilen, tertip) => {
      const { istemci, ag } = hatYap(htmlYanit("<p>MADDE 1- x</p>"));
      await metinGetir(istemci, { tur: 1, no, tertip });
      expect(Object.fromEntries(new URL(ag.istekler[0].url).searchParams)).toEqual({ MevzuatTur: "1", MevzuatNo: gonderilen, MevzuatTertip: tertip });
    },
  );

  test("test_tertip_ve_ogeler_zorunlu_hicbiri_varsayilanli_degil / test_tertip_olmadan_cagri_olmaz", async () => {
    const { istemci, ag } = hatYap(htmlYanit("<p>MADDE 1- x</p>"));
    for (const eksik of ["tur", "no", "tertip"]) {
      const govde: Record<string, unknown> = { tur: 1, no: "9001", tertip: "5" };
      delete govde[eksik];
      await expect(metinGetir(istemci, govde), eksik).rejects.toThrow(TypeError); // tertip ASLA varsayılmaz
    }
    await expect(metinGetir(istemci, { tur: 1, no: "9001", tertip: "5", ek: 1 })).rejects.toThrow(TypeError);
    expect(ag.istekler).toEqual([]);
  });
});

// --- kanarya ve kayıt -----------------------------------------------------------------------------------------------

const ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
const AKTIF: CagirManifestleri = testManifestleri;

describe("kanarya, kayıt ve manifest", () => {
  afterEach(async () => {
    adaptorSil(KAYNAK);
    await istemcileriKapat();
  });

  test("Resmî Gazete tarih alanı yeniden adlandırılırsa (uyarı yok, öğeler yerinde) kanarya bozuk olur: alan kaybı", async () => {
    const manifest = manifestler.kaynaklar.mevzuat_gov;
    const yanit = fixture("sentetik_arama.json") as { data: Record<string, unknown>[] };
    yanit.data = yanit.data.map((o) => {
      const { resmiGazeteTarihi, ...geri } = o;
      return { ...geri, rgTarihi: resmiGazeteTarihi };
    });
    const { istemci } = hatYap(jsonYanit(yanit));
    const sonuc = (await mevzuatGovAdaptoru.islemler.ara(istemci, { ...manifest.kanarya.govde })) as AramaSonucu;
    expect(sonuc.uyarilar).toEqual([]);
    const alanlar = kanaryaBeklenenAlanlar("mevzuat_gov", manifest.kanarya.govde);
    const bozuk = kanaryaSonucuNedenli("mevzuat_gov", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0, alanlar);
    expect([bozuk.sonuc.durum, bozuk.neden]).toEqual(["bozuk", "alan_kaybi"]);
    expect(kanaryaSonucu("mevzuat_gov", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0).durum).toBe("saglikli"); // alan listesi olmadan görünmezdi
  });

  // Koordinatör eki (12b c355279 sonrası): kanarya sorgusu güncel bir kanun (tertip 5) döndürür; Kanun künyesinde Düstur tertibi 1–5 dışına çıkarsa adaptör `tertip_bilinmiyor` yazar, `tr_uri` düşer.
  // Bu bir kayma uyarısıdır: kanarya bozuk olur (alan listesi olmadan da: `KAYMA_UYARILARI`), neden `kayma_uyarisi` (`alan_kaybi` değil: uyarı önce değerlendirilir).
  test.each([
    ["Düstur'da olmayan tertip", "9", true],
    ["tertip sıfır", "0", true],
    ["güncel seri (5): sağlıklı", "5", false],
  ])("kanarya: Kanun künyesinde tertip bilinmiyorsa bozuk olur: %s", async (_ad, tertip, bozukMu) => {
    const manifest = manifestler.kaynaklar.mevzuat_gov;
    const yanit = fixture("sentetik_arama.json") as { data: Record<string, unknown>[] };
    yanit.data = yanit.data.map((o) => ({ ...o, [OGE_TERTIP_ALANI]: tertip }));
    const { istemci } = hatYap(jsonYanit(yanit));
    const sonuc = (await mevzuatGovAdaptoru.islemler.ara(istemci, { ...manifest.kanarya.govde })) as AramaSonucu;
    expect(sonuc.uyarilar.includes("tertip_bilinmiyor")).toBe(bozukMu);
    const alanlar = kanaryaBeklenenAlanlar("mevzuat_gov", manifest.kanarya.govde);
    const sonucu = kanaryaSonucuNedenli("mevzuat_gov", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0, alanlar);
    expect([sonucu.sonuc.durum, sonucu.neden]).toEqual(bozukMu ? ["bozuk", "kayma_uyarisi"] : ["saglikli", null]);
    expect(kanaryaSonucu("mevzuat_gov", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0).durum).toBe(bozukMu ? "bozuk" : "saglikli"); // alan listesi olmadan da
  });

  test("test_kanarya_ara_cagirir_ve_govdeyi_degistirmez", async () => {
    // TS'te `kanarya` işlevi yoktur: çağırıcı manifestin `kanarya.islem` işlemini `kanarya.govde` ile çağırır (`cagir.ts`); adaptör tarafı budur.
    const manifest = manifestler.kaynaklar.mevzuat_gov;
    expect(manifest.kanarya.islem).toBe("ara");
    const govde = { ...manifest.kanarya.govde };
    const kopya = structuredClone(govde);
    const { istemci, ag } = hatYap(jsonYanit(fixture("sentetik_arama.json")));
    const sonuc = await mevzuatGovAdaptoru.islemler[manifest.kanarya.islem](istemci, govde);
    expect(AramaSonucu.safeParse(sonuc).success).toBe(true);
    expect((sonuc as AramaSonucu).toplam).toBe(3);
    expect((sonuc as AramaSonucu).toplam).toBeGreaterThanOrEqual(manifest.kanarya.beklenen_en_az);
    // Sağlık ölçütü (`kanarya-sonucu.ts`): toplam VE dönen öğe sayısı ≥ beklenen_en_az, kayma uyarısı yok ve adaptörün bildirdiği künye alanları dolu → "saglikli".
    const alanlar = kanaryaBeklenenAlanlar("mevzuat_gov", manifest.kanarya.govde);
    expect(kanaryaSonucu("mevzuat_gov", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0, alanlar).durum).toBe("saglikli");
    // Küme adaptörün kayıtlı yanıttan DOLDURDUĞU alanlardır (öğelerin çoğunda dolu olanlar: 3 öğeden birinin Resmî Gazete bilgisi boş olabilir).
    expect(alanlar).toEqual(turetilenAlanlar(sonuc as AramaSonucu));
    expect(govde).toEqual(kopya);
    expect(govde).toEqual({ ifade: "Türk Borçlar Kanunu", tur: 1, boyut: 3 });
    expect(istekGovdesi(ag.istekler[0])).toEqual({
      draw: 1,
      start: 0,
      length: 3,
      parameters: { MevzuatTur: 1, AranacakIfade: "VMO8cmsgQm9yw6dsYXIgS2FudW51", AranacakYer: "Baslik", GenelArama: true },
    });
    expect(ag.istekler).toHaveLength(1);
  });

  test("test_adaptor_kayit_defterine_kaydolur_ve_iki_islemi_tasir", () => {
    // Adaptör `kaydet` ÇAĞIRMAZ (kaydı `adaptorler/index.ts` yapar); `kayit.ts` ile kaydolabilir ve aynı nesne olarak bulunur.
    const onceki = adaptorBul(KAYNAK);
    adaptorSil(KAYNAK);
    kaydet(mevzuatGovAdaptoru);
    kaydet(mevzuatGovAdaptoru); // aynı nesne: zararsız
    expect(adaptorBul(KAYNAK)).toBe(mevzuatGovAdaptoru);
    expect(mevzuatGovAdaptoru.kimlik).toBe("mevzuat_gov");
    expect(Object.keys(mevzuatGovAdaptoru.islemler).sort()).toEqual(["ara", "metin"]);
    expect(mevzuatGovAdaptoru.islemler.ara).toBe(ara);
    expect(mevzuatGovAdaptoru.islemler.metin).toBe(metinGetir);
    expect(mevzuatGovAdaptoru.tarihAlanlari).toBeUndefined(); // tarih alanı yok
    adaptorSil(KAYNAK);
    if (onceki !== undefined) kaydet(onceki);
  });

  test("test_adaptor_manifestle_uyumludur", () => {
    const manifest = manifestler.kaynaklar.mevzuat_gov;
    expect(manifest.kimlik).toBe(mevzuatGovAdaptoru.kimlik);
    expect(new Set(Object.keys(mevzuatGovAdaptoru.islemler))).toEqual(new Set(manifest.islemler));
    expect(Object.keys(mevzuatGovAdaptoru.islemler)).toContain(manifest.kanarya.islem);
    const hostlar = new Set([ARAMA_ADRESI, METIN_ADRESI, resmiLink(1, "9001", "5")].map((u) => new URL(u).host));
    expect(hostlar).toEqual(new Set(["www.mevzuat.gov.tr"]));
    for (const host of hostlar) expect(manifest.izinli_hostlar).toContain(host);
    expect(manifest.kova).toBe("cumhurbaskanligi"); // Resmî Gazete ile ortak WAF kovası
    expect([manifest.hiz.istek, manifest.hiz.saniye, manifest.hiz.eszamanli]).toEqual([1, 3, 1]);
  });

  describe("kapı içi çağrı (kaynakCagirAyrintili): gövde şeması + dönüş biçimi", () => {
    function cagir(islem: string, govde: unknown, yanit: Response) {
      adaptorSil(KAYNAK);
      kaydet(mevzuatGovAdaptoru);
      const ag = sahteAg(yanit);
      return { ag, yanit: kaynakCagirAyrintili(ENV, KAYNAK, islem, govde, { manifestler: AKTIF, fetchFn: ag.fetchFn, gunluk: () => undefined }) };
    }

    test("ara: sonuç IsciCevabi'ni ve AramaSonucu biçimini sağlar", async () => {
      const { yanit, ag } = cagir("ara", { ifade: "sentetik", tur: 1 }, jsonYanit(fixture("sentetik_arama.json")));
      const r = await yanit;
      expect(r.retryAfterSn).toBeNull();
      expect(r.sonuc.tamam).toBe(true);
      if (!r.sonuc.tamam) throw new Error("tamam bekleniyordu");
      expect(IsciCevabi.safeParse({ sonuc: r.sonuc.veri }).success).toBe(true);
      const veri = AramaSonucu.parse(r.sonuc.veri);
      expect(veri.toplam).toBe(3);
      expect(veri.ogeler).toHaveLength(3);
      expect(ag.cagri).toBe(1);
    });

    test("metin: sonuç Belge biçimini sağlar", async () => {
      const { yanit } = cagir("metin", { tur: 1, no: "9001", tertip: "5" }, htmlYanit(fixtureBayt("sentetik_iframe_9001.htm")));
      const r = await yanit;
      expect(r.sonuc.tamam).toBe(true);
      if (!r.sonuc.tamam) throw new Error("tamam bekleniyordu");
      const belge = Belge.parse(r.sonuc.veri);
      expect([belge.kunye, belge.mime]).toEqual([null, "text/html"]);
      expect(belge.metin).toContain("SENTETİK ÖRNEK KANUN");
    });

    test("kanarya: manifest gövdesiyle ara çağrılır", async () => {
      const { yanit, ag } = cagir("kanarya", {}, jsonYanit(fixture("sentetik_arama.json")));
      const r = await yanit;
      expect(r.sonuc.tamam).toBe(true);
      expect(istekGovdesi(ag.istekler[0])).toMatchObject({ length: 1, parameters: { MevzuatTur: 1, AranacakIfade: "VMO8cmsgQm9yw6dsYXIgS2FudW51" } });
    });

    test("şemaya uymayan gövde adaptöre ulaşmaz (gecersiz_govde, ağ yok)", async () => {
      const { yanit, ag } = cagir("ara", { ifade: "a", tur: 1 }, arama());
      expect((await yanit).sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_govde" });
      expect(ag.cagri).toBe(0);
    });

    test("adaptör hatası eşlenir: captcha → insan_dogrulamasi + retryAfterSn", async () => {
      const { yanit } = cagir("ara", { ifade: "kira", tur: 1 }, new Response('<div data-sitekey="x"></div>', { status: 403 }));
      const r = await yanit;
      expect(r.sonuc).toMatchObject({ tamam: false, sebep: "insan_dogrulamasi" });
      expect(r.retryAfterSn).toBeGreaterThanOrEqual(120);
    });

    test("geçersiz adaptör girdisi istek atmadan ayristirma/gecersiz_* döner (sema geçer: ifade ≤ 250 sınırı adaptörde)", async () => {
      const { yanit, ag } = cagir("ara", { ifade: "k".repeat(300), tur: 1 }, arama());
      expect((await yanit).sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_ifade" });
      expect(ag.cagri).toBe(0);
    });
  });
});

// --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.mevzuat_gov.*) -------------------------------------

const ISCI_SEMA = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8")).islemler.mevzuat_gov as Record<string, any>;
const dogrula = (islem: string, govde: unknown): boolean => govdeGecerliMi("mevzuat_gov", islem, govde);

describe("işçi gövde şemaları", () => {
  test("test_islem_govde_semalari_gecerli_json_schemadir", () => {
    expect(new Set(Object.keys(ISCI_SEMA))).toEqual(new Set(Object.keys(mevzuatGovAdaptoru.islemler))); // her işlemin şeması var
    for (const islem of Object.keys(mevzuatGovAdaptoru.islemler)) expect(semaVarMi("mevzuat_gov", islem), islem).toBe(true); // üretilmiş doğrulayıcı mevcut
  });

  test.each([
    ["ara", ["ifade", "tur", "yer", "sayfa", "boyut"], ["ifade", "tur"]],
    ["metin", ["tur", "no", "tertip"], ["tur", "no", "tertip"]],
  ] as const)("test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir[%s]", (islem, parametreler, zorunlu) => {
    const sema = ISCI_SEMA[islem];
    expect(new Set(Object.keys(sema.properties))).toEqual(new Set(parametreler));
    expect(new Set(sema.required ?? [])).toEqual(new Set(zorunlu)); // Python: varsayılanı olmayan parametreler
    expect(sema.additionalProperties).toBe(false);
  });

  test("test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni", () => {
    expect(ISCI_SEMA.metin.properties.no.pattern).toBe(`^${METIN_NO_KALIBI.source}(?![\\s\\S])`); // `$` değil: satır sonuna hoşgörü yok
    expect(ISCI_SEMA.metin.properties.tertip.pattern).toBe(`^${TERTIP_KALIBI.source}(?![\\s\\S])`);
    expect(ISCI_SEMA.metin.properties.no.allOf).toEqual([{ pattern: "[1-9]" }]); // yalnız sıfır numara geçersiz
    for (const islem of ["ara", "metin"]) {
      const tur = ISCI_SEMA[islem].properties.tur;
      expect([tur.type, tur.minimum, tur.maximum]).toEqual(["integer", TUR_EN_AZ, TUR_EN_COK]);
      expect([TUR_EN_AZ, TUR_EN_COK]).toEqual([1, 99]);
    }
    const aramaAlanlari = ISCI_SEMA.ara.properties;
    expect(new Set(aramaAlanlari.yer.enum)).toEqual(new Set(YERLER));
    expect([...YERLER]).toEqual(["Baslik", "Icerik", "Tumu"]);
    expect([aramaAlanlari.sayfa.minimum, aramaAlanlari.boyut.minimum]).toEqual([0, 1]); // sayfa 0 tabanlı
  });

  test.each([
    { ifade: "kira", tur: 1 },
    { ifade: "Türk Borçlar Kanunu", tur: 1, boyut: 1 },
    { ifade: "ab", tur: 99, yer: "Tumu", sayfa: 0, boyut: 100 },
    { ifade: "kira", tur: 2, yer: "Icerik", sayfa: 5, boyut: 10 },
    { ifade: "k".repeat(300), tur: 1 }, // üst sınırı adaptör denetler (gecersiz_ifade)
    { ifade: "kira", tur: 1, boyut: 250 }, // 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
    { ifade: " a b ", tur: 1 },
  ].map(etiketli))("test_ara_govde_semasi_gecerli_govdeleri_kabul_eder[%s]", (_ad, govde) => {
    expect(dogrula("ara", govde)).toBe(true);
  });

  // Float vektörleri (`tur 1.5` kalır: tamsayı değil) — `1.0` türü yoktur.
  test.each(
    [
      {},
      { ifade: "kira" }, // tur zorunlu
      { tur: 1 }, // ifade zorunlu
      { ifade: null, tur: 1 },
      { ifade: "", tur: 1 },
      { ifade: "   ", tur: 1 },
      { ifade: "a", tur: 1 },
      { ifade: "  a  ", tur: 1 },
      { ifade: 5, tur: 1 },
      { ifade: "kira", tur: null },
      { ifade: "kira", tur: "1" },
      { ifade: "kira", tur: "Kanun" },
      { ifade: "kira", tur: 1.5 },
      { ifade: "kira", tur: true },
      { ifade: "kira", tur: 0 },
      { ifade: "kira", tur: 100 },
      { ifade: "kira", tur: -1 },
      { ifade: "kira", tur: 1, yer: "baslik" },
      { ifade: "kira", tur: 1, yer: "" },
      { ifade: "kira", tur: 1, yer: null },
      ...([["sayfa", -1], ["sayfa", "0"], ["sayfa", true], ["sayfa", 1.5], ["sayfa", null]] as const).map(([alan, deger]) => ({ ifade: "kira", tur: 1, [alan]: deger })),
      ...([["boyut", 0], ["boyut", -1], ["boyut", "10"], ["boyut", true], ["boyut", 1.5], ["boyut", null]] as const).map(([alan, deger]) => ({ ifade: "kira", tur: 1, [alan]: deger })),
      { ifade: "kira", tur: 1, AranacakIfade: "a2lyYQ==" }, // kaynak alan adları değil
      { ifade: "kira", tur: 1, MevzuatTur: 1 },
      { ifade: "kira", tur: 1, start: 0 },
      { ifade: "kira", tur: 1, length: 1 },
      { ifade: "kira", tur: 1, bilinmeyen: 1 },
    ].map(etiketli),
  )("test_ara_govde_semasi_bozuk_govdeleri_reddeder[%s]", (_ad, govde) => {
    expect(dogrula("ara", govde)).toBe(false);
  });

  test.each([
    { tur: 1, no: "9001", tertip: "5" },
    { tur: 99, no: "1", tertip: "0" },
    { tur: 2, no: "999999", tertip: "99" },
    { tur: 7, no: "1234567", tertip: "5" }, // 7 hane: kanun dışı türlerin numaraları 6 haneyi aşar
    { tur: 3, no: "20112226", tertip: "5" }, // ölçülen Bakanlar Kurulu yönetmeliği (8 hane)
    { tur: 3, no: "200915478", tertip: "5" }, // Bedesten'de görülen en uzun numara (9 hane)
    { tur: 3, no: "000000001", tertip: "5" }, // 9 hane (baştaki sıfırlar atılır)
    { tur: 1, no: "06698", tertip: "05" }, // baştaki sıfırları adaptör atar
  ].map(etiketli))("test_metin_govde_semasi_gecerli_govdeleri_kabul_eder[%s]", (_ad, govde) => {
    expect(dogrula("metin", govde)).toBe(true);
  });

  test.each(
    [
      {},
      { tur: 1, no: "9001" }, // tertip zorunlu: ASLA varsayılmaz
      { tur: 1, tertip: "5" },
      { no: "9001", tertip: "5" },
      { tur: null, no: "9001", tertip: "5" },
      { tur: "1", no: "9001", tertip: "5" },
      { tur: 0, no: "9001", tertip: "5" },
      { tur: 100, no: "9001", tertip: "5" },
      { tur: true, no: "9001", tertip: "5" },
      { tur: 1.5, no: "9001", tertip: "5" },
      { tur: 1, no: 9001, tertip: "5" },
      { tur: 1, no: "", tertip: "5" },
      { tur: 1, no: "0", tertip: "5" }, // yalnız sıfır
      { tur: 1, no: "000", tertip: "5" },
      { tur: 1, no: "1234567890", tertip: "5" }, // 10 hane
      { tur: 1, no: "0000000001", tertip: "5" }, // 10 hane (sıfırlar dahil)
      { tur: 1, no: "12a", tertip: "5" },
      { tur: 1, no: "9001\n", tertip: "5" }, // satır sonu
      { tur: 1, no: "\n9001", tertip: "5" },
      { tur: 1, no: " 9001", tertip: "5" },
      { tur: 1, no: "٦٦٩٨", tertip: "5" },
      { tur: 1, no: "9001", tertip: 5 },
      { tur: 1, no: "9001", tertip: "" },
      { tur: 1, no: "9001", tertip: "123" },
      { tur: 1, no: "9001", tertip: "5\n" },
      { tur: 1, no: "9001", tertip: " 5" },
      { tur: 1, no: "9001", tertip: null },
      { tur: 1, no: "9001", tertip: "5", ek: 1 },
      { tur: 1, no: "9001", tertip: "5", MevzuatNo: "9001" },
    ].map(etiketli),
  )("test_metin_govde_semasi_bozuk_govdeleri_reddeder[%s]", (_ad, govde) => {
    expect(dogrula("metin", govde)).toBe(false);
  });

  test("test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar", () => {
    const manifest = manifestler.kaynaklar.mevzuat_gov;
    expect(manifest.kanarya.islem).toBe("ara");
    expect(dogrula("ara", manifest.kanarya.govde)).toBe(true);
  });
});

// --- uyarı kaydı ----------------------------------------------------------------------------------------------------

describe("uyarı kaydı", () => {
  test("test_adaptorun_urettigi_butun_uyarilar_kayitli", async () => {
    // filtre_yok_sayildi: hiçbir başlıkta vurgu yok; boyut_kirpildi; ayristirma_kaymasi_olasi: numarasız öğe
    const { istemci } = hatYap(arama([oge(), oge({ [OGE_NO_ALANI]: YOK })], 2));
    const sonuc = await ara(istemci, { ifade: "kira", tur: 1, boyut: 250 });
    expect(new Set(sonuc.uyarilar)).toEqual(new Set(["boyut_kirpildi", "filtre_yok_sayildi", "ayristirma_kaymasi_olasi"]));
    expect(sonuc.uyarilar).toHaveLength(new Set(sonuc.uyarilar).size); // her uyarı bir kez
    for (const uyari of sonuc.uyarilar) {
      expect((BILINEN_UYARILAR as readonly string[]).includes(uyari) || BILINEN_UYARI_ONEKLERI.some((onek) => uyari.startsWith(onek)), uyari).toBe(true);
    }
  });

  test("test_adaptorun_kullandigi_uyarilar_uc_tarafta_kayitli", () => {
    // Yeni uyarı eklenmedi: kullanılan her uyarı Python, TS ve şema örneklerinde zaten kayıtlıdır (Python tarafı `BILINEN_UYARILAR` = TS `tipler.ts` listesi, sözleşme testiyle eşit).
    const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "zarf.schema.json"), "utf-8"));
    const tipler = readFileSync(join(DEPO_KOKU, "gateway", "src", "tipler.ts"), "utf-8");
    for (const uyari of ["boyut_kirpildi", "filtre_yok_sayildi", "ayristirma_kaymasi_olasi"]) {
      expect(BILINEN_UYARILAR as readonly string[]).toContain(uyari);
      expect(sema.$defs.Uyarilar.examples[0]).toContain(uyari);
      expect(tipler).toContain(`"${uyari}"`);
    }
  });
});
