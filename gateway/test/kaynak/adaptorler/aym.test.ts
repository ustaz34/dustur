// AYM adaptörü testleri (Task 8): `src/kaynak/adaptorler/aym.ts`.
// Python karşılığı: `adapters-tr/tests/test_aym.py` (aynı vaka adları ve beklentiler; `test_xxx` adları korunur).
//
// Hiçbir test gerçek bir siteye gitmez: `fetch` her zaman enjekte edilen sahte işlevdir (`../yardimci.ts`), istemci gerçek `aym` manifestinden kurulur.
// Fixture'lar `adapters-tr/tests/fixtures/aym/sentetik_*.json` dosyalarından DOĞRUDAN okunur (kopyalanmaz): uydurma uuid'li, uydurma başvuru numaralı içerik;
// ad alanlarında yer tutucu "SENTETIK KISI ADI" vardır (gerçek kişi adı yok) ve hiçbir çıktıya sızmamalıdır.
//
// Python'dan taşınmayan / değişen vakalar (gerekçeli):
// - `test_modul_tek_basina_ice_aktarilir_dongu_yok`: Python alt süreci `import` anındaki `kayit.kaydet` yan etkisini sınar; TS adaptörü `kaydet` ÇAĞIRMAZ
//   (kaydı denetleyici `adaptorler/index.ts`'e ekler), alt süreç ya da yan etki yoktur.
// - `test_html_metne_asenkron_kullanilir_ve_hatasi_yutulmaz`: `html_metne_asenkron` yerine eşzamanlı `htmlMetne` (Workers'ta yürütücü havuzu yok); `monkeypatch`
//   karşılığı `vi.mock` ile `htmlMetne` sarılır (gerçek işlev varsayılandır). `test_asiri_buyuk_html_ayristirma_hatasidir` Python'da sabiti 1000'e indirirdi; ESM sabiti
//   yamanamaz, bu yüzden GERÇEK sınır (`HTML_AZAMI_KARAKTER`) aşılır.
// - `{"sayfa": 1.0}` (float) vakası: JSON'da `1.0 ≡ 1` (Task 5 raporu, fark 3); TS'te ayırt edilemez, `2.5` vakası kalır. `kimlik_ayni_mi(5.0, ...)` de aynı gerekçeyle yok.
// - Python imza/`inspect` vakaları (`test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir`, `test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni`):
//   TS'te çalışma zamanı imzası yoktur; beklenen parametre kümeleri bu dosyada açıkça yazılır ve şemaya (`contract/schemas/isci.schema.json`) karşı sınanır.
// - Float sabitli Python vektörleri (`test_aym.py:507` `{"sayfa": 1.0}`, `:816` `kimlik_ayni_mi(5.0, ...)`): JS'te `1.0 === 1` ve `5.0 === 5` (JSON'da ayırt edilemez) — taşınmadı; `1.5`/`2.5`/`5` vakaları kalır.
// - Yıl 0001–0999 `karar_tarihi`: Python `date` kabul eder, kapı reddeder (`isci_semasi`); TS `TARIH_KALIBI` yıl 1000+ ister: adaptör aynı sonucu `AdaptorHatasi` ile verir (yeni vaka).
// - `kanarya` işlevi yok: kanaryayı kapı (`cagir.ts`) manifestin `kanarya.islem`/`kanarya.govde`'siyle `islemler.ara` üzerinden çağırır; vakalar bunu yapar.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  ARAMA_URL,
  AD_AZAMI_KARAKTER,
  ILK_SAYFA,
  KAYNAK_SAYFA_TABANI,
  KIMLIK_KALIBI,
  NUMARA_AZAMI_KARAKTER,
  NUMARA_GIRDI_KALIBI,
  TABAN_URL,
  TIPLER,
  UUID_KALIBI,
  VARSAYILAN_BOYUT,
  aymAdaptoru,
  aymLink,
  ara,
  getir,
  kimlikAyniMi,
} from "../../../src/kaynak/adaptorler/aym";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { HTML_AZAMI_KARAKTER, htmlMetne } from "../../../src/kaynak/html";
import { adaptorBul, adaptorSil, kaydet } from "../../../src/kaynak/kayit";
import { govdeGecerliMi, semaVarMi } from "../../../src/kaynak/sema";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucu, kanaryaSonucuNedenli, type KanaryaBozukNedeni } from "../../../src/kanarya-sonucu";
import { manifestler } from "../../../src/manifestler";
import { AramaSonucu, BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI, Belge, HAM_B64_AZAMI_BAYT, Kunye } from "../../../src/tipler";
import { DEPO_KOKU, UA, fixtureYolu, html, istemciYap, jsonYanit, type SahteIstek, type TestIstemcisi } from "../yardimci";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";

// `htmlMetne` gerçek işlevi sarar (varsayılan davranış aynıdır); vakalar `mockImplementationOnce` ile tek çağrılık yama yapar (Python `monkeypatch.setattr`).
vi.mock("../../../src/kaynak/html", async (orijinal) => {
  const gercek = await orijinal<typeof import("../../../src/kaynak/html")>();
  return { ...gercek, htmlMetne: vi.fn(gercek.htmlMetne) };
});

const SENTETIK_AD = "SENTETIK KISI ADI";
const ARAMA_YOLU = "/api/core/public/search";

const UUID_B1 = "00000000-0000-4000-8000-0000000000b1";
const UUID_B2 = "00000000-0000-4000-8000-0000000000b2";
const UUID_B3 = "00000000-0000-4000-8000-0000000000b3";
const UUID_C1 = "00000000-0000-4000-8000-0000000000c1";
const UUID_X = "00000000-0000-4000-8000-0000000000ff";

const BIREYSEL = "BireyselBasvuru";
const NORM = "NormDenetimi";

const enc = new TextEncoder();
const dec = new TextDecoder();

// --- yardımcılar --------------------------------------------------------------------------------------

type Json = Record<string, any>;

function fixture(ad: string): Json {
  return JSON.parse(readFileSync(fixtureYolu("aym", ad), "utf-8"));
}

function hatYap(...yanitlar: Response[]): TestIstemcisi {
  return istemciYap("aym", yanitlar);
}

/** Herhangi bir JSON değerini (`null` dahil) gövde olarak taşıyan 200 yanıtı (Python `json_ham`). */
const jsonHam = (govde: unknown): Response => jsonYanit(govde);

function istekGovdesi(istek: SahteIstek): Json {
  return JSON.parse(dec.decode(istek.govde ?? new Uint8Array()));
}

/** Arama fixture'ının ilk öğesine `alanlar` işlenmiş tek öğeli yanıt (değeri `undefined` olan alan silinir: JSON'a yazılmaz). */
function tekOge(alanlar: Json = {}, arama = "sentetik_bireysel_arama.json"): Response {
  const govde = fixture(arama);
  govde.data = [{ ...govde.data[0], ...alanlar }];
  govde.total = 1;
  return jsonYanit(govde);
}

/** Detay fixture'ının tek öğesine `ogeAlanlari` işlenmiş yanıt (değeri `undefined` olan alan silinir). */
function detay(ogeAlanlari: Json = {}): Response {
  const govde = fixture("sentetik_detay.json");
  govde.data = [{ ...govde.data[0], ...ogeAlanlari }];
  return jsonYanit(govde);
}

async function hataAl(soz: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await soz;
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi bekleniyordu");
}

const sebepAyrinti = (h: AdaptorHatasi): [string, string | null] => [h.sebep, h.ayrinti];

/** Hiçbir doğrulama hatası kaynağa istek atmaz. */
async function hataBekle(t: TestIstemcisi, soz: Promise<unknown>): Promise<AdaptorHatasi> {
  const hata = await hataAl(soz);
  expect(t.ag.istekler).toEqual([]);
  return hata;
}

const sha256 = (b: Uint8Array | string): string => createHash("sha256").update(typeof b === "string" ? enc.encode(b) : b).digest("hex");
const b64Coz = (s: string | null): Buffer => Buffer.from(s ?? "", "base64");

/** `AdaptorHatasi`'nın hiçbir metin görünümünde `SENTETIK_AD` yok (Python `hata_sizinti_yok`). */
function hataSizintiYok(hata: AdaptorHatasi): void {
  expect(`${hata.sebep} ${hata.ayrinti} ${hata.message} ${String(hata)} ${JSON.stringify(hata)}`).not.toContain(SENTETIK_AD);
}

/** `Belge`'nin hiçbir görünümünde `SENTETIK_AD` yok (Python `belge_sizinti_yok`). */
function belgeSizintiYok(belge: Belge, t: TestIstemcisi): void {
  expect(Belge.safeParse(belge).success).toBe(true);
  expect(JSON.stringify(belge)).not.toContain(SENTETIK_AD);
  expect(belge.metin).not.toContain(SENTETIK_AD);
  if (belge.ham_b64 !== null) expect(b64Coz(belge.ham_b64).includes(enc.encode(SENTETIK_AD))).toBe(false);
  expect(JSON.stringify(t.gunluk)).not.toContain(SENTETIK_AD);
}

// Adaptör hiçbir şey yazmaz: konsol yöntemleri izlenir (istemci günlüğü `gunluk` dizisine gider, konsola değil).
const izlenenKonsol: Array<{ mockRestore: () => void; mock: { calls: unknown[][] } }> = [];
function konsolIzle(): void {
  for (const ad of ["log", "info", "warn", "error", "debug"] as const) izlenenKonsol.push(vi.spyOn(console, ad).mockImplementation(() => undefined));
}
function konsolCagrilari(): unknown[][] {
  return izlenenKonsol.flatMap((s) => s.mock.calls);
}

beforeEach(() => {
  vi.mocked(htmlMetne).mockReset(); // sayaçlar sıfırlanır, tüketilmemiş tek çağrılık yamalar atılır, varsayılan gerçek işlev geri gelir
});
afterEach(() => {
  for (const s of izlenenKonsol.splice(0)) s.mockRestore();
});

/** `test.each` argüman dizisi gibi davranan değerlere (dizi/nesne) karşı her vakayı tek argümanlı sarar. */
const tekli = <T>(degerler: readonly T[]): Array<[T]> => degerler.map((d) => [d]);

// --- brief testleri -------------------------------------------------------------------------------

test("test_link_base64url_paddingsiz", () => {
  const uuid = "85575db4-4f07-4dd1-b067-d9d8600bbba7";
  const beklenenId = "a2JiOjg1NTc1ZGI0LTRmMDctNGRkMS1iMDY3LWQ5ZDg2MDBiYmJhNw";
  const link = aymLink(BIREYSEL, uuid);
  expect(link).toBe(`${TABAN_URL}/kbb/pages/search/BireyselBasvuru?id=${beklenenId}&type=BireyselBasvuru`);
  expect(link.split("=").length - 1).toBe(2); // yalnız id= ve type=; id'de base64 padding'i (=) yok
  expect(link).not.toContain("%3D");
  expect(link).toContain("&");
  expect(Buffer.from(beklenenId, "base64url").toString("ascii")).toBe(`kbb:${uuid}`); // id, "kbb:" + uuid'nin base64url'üdür
});

test("test_getir_basvuru_adi_belgeye_ve_gunluge_girmez", async () => {
  konsolIzle();
  expect(fixture("sentetik_detay.json").data[0].basvuruAdi).toBe(SENTETIK_AD);
  const t = hatYap(jsonYanit(fixture("sentetik_detay.json")));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toContain("SENTETİK ÜST KURUL KARARI"); // içerik taşınır, ad taşınmaz
  belgeSizintiYok(belge, t);
  expect(konsolCagrilari()).toEqual([]);
});

test("test_getir_hata_yollarinda_basvuru_adi_ayrintiya_girmez", async () => {
  for (const degisim of [{ icerik: undefined }, { icerik: "" }, { id: UUID_B2 }]) {
    // içerik yok / boş / kimlik uyuşmazlığı
    const t = hatYap(detay(degisim));
    const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
    hataSizintiYok(hata);
  }
});

test("test_icerik_entityleri_cozulur", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_detay.json")));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toContain("SENTETİK ÜST KURUL KARARI"); // &Uuml; → Ü
  expect(belge.metin).not.toContain("&Uuml;");
  expect(belge.metin).not.toContain("&nbsp;");
  expect(belge.metin).not.toContain("&amp;");
  expect(belge.metin).toContain("Sentetik karar metni & gerekçesi."); // &nbsp; boşluk, &amp; &
  for (const atilan of ["gizli()", "menü", "color:red"]) expect(belge.metin).not.toContain(atilan); // script/nav/style atılır
});

test("test_kacisli_duz_metin_etikete_donusmez_cift_cozme_yok", async () => {
  // `&lt;madde 5&gt;` kararın düz metnidir: `<madde 5>` olarak korunur (çift çözme etiket sanıp düşürürdü).
  const icerik = "<p>Karar &lt;madde 5&gt; hükmü.</p><p>&lt;script&gt;x()&lt;/script&gt; &lt;b&gt;kalın&lt;/b&gt;</p><p>&amp;lt;ham&amp;gt; &amp;amp;</p>";
  const t = hatYap(detay({ icerik }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toBe("Karar <madde 5> hükmü.\n<script>x()</script> <b>kalın</b>\n&lt;ham&gt; &amp;");
  expect(belge.metin).toContain("<madde 5>"); // etiket sanılıp atılmadı
  expect(b64Coz(belge.ham_b64).toString("utf8")).toBe(icerik); // ham baytlar hiç değişmez
});

test("test_nbsp_sade_bosluk_olur", async () => {
  const t = hatYap(detay({ icerik: "<p>A&nbsp;B&nbsp;&nbsp;C&#160;D\u00a0E</p>" }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toBe("A B C D E");
  expect(belge.metin).not.toContain("\u00a0");
  expect(belge.metin).not.toContain("&nbsp;");
});

test("test_indirme_ucu_hic_cagrilmaz", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")), jsonYanit(fixture("sentetik_detay.json")), jsonYanit(fixture("sentetik_norm_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL, sorgu: "kira" });
  await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  await ara(t.istemci, { tip: NORM, esas_no: "2020/45" });
  expect(t.ag.istekler).toHaveLength(3);
  for (const istek of t.ag.istekler) {
    const adres = new URL(istek.url);
    expect([istek.yontem, adres.pathname, adres.search]).toEqual(["POST", ARAMA_YOLU, ""]); // tek uç: yalnız JSON arama ucu
    expect(istek.url).toBe(`${TABAN_URL}${ARAMA_YOLU}`);
    expect([...istek.basliklar.keys()].filter((ad) => ad.toLowerCase().startsWith("x-captcha"))).toEqual([]); // doğrulama başlığı hiç gönderilmez
  }
});

test("test_govde_utf8_bayt", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL, sorgu: "kiracı hakkı İÇİN şğü", sayfa: 2, boyut: 7 });
  const istek = t.ag.istekler[0];
  // Python `json.dumps(..., ensure_ascii=False)` ayırıcıları boşluklu yazar; TS `JSON.stringify` sıkıdır (JSON anlamı aynı). Anahtar sırası ve ham UTF-8 aynıdır.
  const beklenen = enc.encode(JSON.stringify({ kararTipi: BIREYSEL, query: "kiracı hakkı İÇİN şğü", page: 2, size: 7 }));
  expect(Buffer.from(istek.govde ?? []).equals(Buffer.from(beklenen))).toBe(true); // ham UTF-8 bayt, \uXXXX kaçışı yok, anahtar sırası sabit
  expect(Buffer.from(istek.govde ?? []).includes(enc.encode("kiracı"))).toBe(true);
  expect(dec.decode(istek.govde ?? new Uint8Array())).not.toContain("\\u");
  expect(istek.basliklar.get("content-type")).toBe("application/json; charset=utf-8");
  expect(istek.basliklar.get("user-agent")).toBe(UA);
});

test("test_bireysel_kunye_basvuru_no", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL, sorgu: "kira" });
  expect(AramaSonucu.safeParse(sonuc).success).toBe(true);
  expect([sonuc.toplam, sonuc.uyarilar, sonuc.ogeler.length]).toEqual([389, [], 3]);
  const kunye = sonuc.ogeler[0];
  expect(Kunye.safeParse(kunye).success).toBe(true);
  expect((kunye as Kunye).tr_uri).not.toBeNull(); // Python adres üretti
  expect(kunye).toEqual({
    tip: "karar",
    kaynak: "aym",
    kimlik: `aym:BireyselBasvuru:${UUID_B1}`,
    tur: "AYM_BIREYSEL",
    mahkeme: "Anayasa Mahkemesi",
    daire: "Sentetik Birinci Bölüm",
    esas_no: "2019/12345", // esas_no = basvuruNo
    karar_no: null,
    karar_tarihi: "2022-03-15",
    resmi_link: aymLink(BIREYSEL, UUID_B1),
    tr_uri: "tr://aym/bireysel/2019-12345",
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
  });
});

// --- künye: norm denetimi ve numara kuralları --------------------------------------------------------

test("test_norm_kunye_esas_ve_karar_no", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_norm_arama.json")));
  const sonuc = await ara(t.istemci, { tip: NORM });
  expect([sonuc.toplam, sonuc.uyarilar]).toEqual([5683, []]);
  const kunye: any = sonuc.ogeler[0];
  expect([kunye.kimlik, kunye.tur, kunye.mahkeme, kunye.daire]).toEqual([`aym:NormDenetimi:${UUID_C1}`, "AYM_NORM", "Anayasa Mahkemesi", "Sentetik Genel Kurul"]);
  expect([kunye.esas_no, kunye.karar_no, kunye.karar_tarihi]).toEqual(["2020/45", "2021/87", "2021-06-24"]);
  expect(kunye.tr_uri).not.toBeNull();
  expect(kunye.tr_uri).toBe("tr://aym/norm/2020-45"); // norm adresi esas numarasından üretilir (spec: tr://aym/<norm|bireysel>/<no>)
  expect(kunye.resmi_link).toBe(aymLink(NORM, UUID_C1));
  expect(kunye.ilk_derece_kaynagi).toBeNull();
  expect(kunye.alt_mahkeme).toBeNull();
});

test("test_tire_ayiricili_numaralar_yil_bolu_sira_olur", async () => {
  let t = hatYap(jsonYanit(fixture("sentetik_norm_arama.json")));
  let sonuc = await ara(t.istemci, { tip: NORM });
  const ikinci: any = sonuc.ogeler[1];
  expect(ikinci.tr_uri).not.toBeNull();
  expect([ikinci.esas_no, ikinci.karar_no, ikinci.tr_uri]).toEqual(["2019/101", "2020/33", "tr://aym/norm/2019-101"]);
  t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  sonuc = await ara(t.istemci, { tip: BIREYSEL });
  const bireysel: any = sonuc.ogeler[1];
  expect(bireysel.tr_uri).not.toBeNull();
  expect([bireysel.esas_no, bireysel.tr_uri]).toEqual(["2018/6789", "tr://aym/bireysel/2018-6789"]);
});

test.each(tekli(["2019 / 12345", " 2019-12345 ", "2019 -12345"]))("test_numara_bosluklari_tolere_edilir %j", async (ham) => {
  const t = hatYap(tekOge({ basvuruNo: ham }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  const kunye: any = sonuc.ogeler[0];
  expect(kunye.tr_uri).not.toBeNull();
  expect([kunye.esas_no, kunye.tr_uri, sonuc.uyarilar]).toEqual(["2019/12345", "tr://aym/bireysel/2019-12345", []]);
});

test.each(tekli<unknown>([null, "", "   ", 201912345, undefined]))("test_eksik_basvuru_no_oge_atlanir %j", async (deger) => {
  const t = hatYap(tekOge({ basvuruNo: deger })); // undefined: alan hiç yok
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([sonuc.ogeler, sonuc.uyarilar, sonuc.toplam]).toEqual([[], ["eksik_esas_no"], 1]);
});

test("test_eksik_esas_no_norm_ogesi_atlanir", async () => {
  const t = hatYap(tekOge({ esasNo: undefined }, "sentetik_norm_arama.json"));
  const sonuc = await ara(t.istemci, { tip: NORM });
  expect([sonuc.ogeler, sonuc.uyarilar]).toEqual([[], ["eksik_esas_no"]]);
});

test("test_alan_adlari_varliga_ozeldir_genel_yedek_yok", async () => {
  // Bireysel öğe `esasNo`'ya, norm öğesi `basvuruNo`'ya düşmez; ölçülmemiş genel adlar denenmez.
  let t = hatYap(tekOge({ basvuruNo: undefined, esasNo: "2019/12345", esas_no: "2019/12345", numara: "2019/12345" }));
  let sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([sonuc.ogeler, sonuc.uyarilar]).toEqual([[], ["eksik_esas_no"]]);
  t = hatYap(tekOge({ esasNo: undefined, basvuruNo: "2020/45" }, "sentetik_norm_arama.json"));
  sonuc = await ara(t.istemci, { tip: NORM });
  expect([sonuc.ogeler, sonuc.uyarilar]).toEqual([[], ["eksik_esas_no"]]);
  t = hatYap(tekOge({ kararNo: "2020/9" })); // bireyselde kararNo okunmaz
  expect(((await ara(t.istemci, { tip: BIREYSEL })).ogeler[0] as any).karar_no).toBeNull();
});

test("test_norm_karar_no_yoksa_none_ve_uyari_yok", async () => {
  const t = hatYap(tekOge({ kararNo: undefined }, "sentetik_norm_arama.json"));
  const sonuc = await ara(t.istemci, { tip: NORM });
  expect([(sonuc.ogeler[0] as any).karar_no, sonuc.uyarilar]).toEqual([null, []]);
});

test.each(tekli(["2019-1x", "12345", "19/45", "abc", "2019/", "2019/45/1"]))("test_bicimi_bozuk_numara_oge_kalir_adres_uretilmez %j", async (ham) => {
  const t = hatYap(tekOge({ basvuruNo: ham }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  const kunye: any = sonuc.ogeler[0];
  expect([kunye.esas_no, kunye.tr_uri, sonuc.uyarilar]).toEqual([ham, null, ["esas_no_bicimi"]]);
});

test("test_bozuk_norm_karar_no_oge_kalir", async () => {
  const t = hatYap(tekOge({ kararNo: "yok" }, "sentetik_norm_arama.json"));
  const sonuc = await ara(t.istemci, { tip: NORM });
  const kunye: any = sonuc.ogeler[0];
  expect(kunye.tr_uri).not.toBeNull();
  expect([kunye.esas_no, kunye.karar_no, kunye.tr_uri]).toEqual(["2020/45", "yok", "tr://aym/norm/2020-45"]);
  expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
});

test("test_bozuk_numara_temizlenir_ve_64_kod_noktasina_kirpilir", async () => {
  // Python `_numara_oku`: biçim tutmayan değer denetim karakterleri boşluk, boşluklar teke, en çok `NUMARA_AZAMI_KARAKTER` kod noktası olarak geçer.
  let t = hatYap(tekOge({ basvuruNo: "ab\n\n  cd\x00ef" }));
  let sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).esas_no, (sonuc.ogeler[0] as any).tr_uri, sonuc.uyarilar]).toEqual(["ab cd ef", null, ["esas_no_bicimi"]]);
  t = hatYap(tekOge({ basvuruNo: "x".repeat(100) }));
  sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect((sonuc.ogeler[0] as any).esas_no).toBe("x".repeat(NUMARA_AZAMI_KARAKTER));
  t = hatYap(tekOge({ basvuruNo: "😀".repeat(100) }));
  sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect(Array.from((sonuc.ogeler[0] as any).esas_no)).toHaveLength(NUMARA_AZAMI_KARAKTER); // kod noktası sayar, UTF-16 kod birimi değil
  expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
});

// --- künye: tarih, kimlik, daire ---------------------------------------------------------------------

test.each<[unknown, string | null]>([
  ["2022-03-15", "2022-03-15"],
  ["2021-11-30T00:00:00", "2021-11-30"], // tarih-saat: gün kısmı
  ["2021-11-30T10:20:30.123", "2021-11-30"],
  ["2020-12-31T21:00:00.000Z", "2021-01-01"], // saat dilimli: ortak gün ayrıştırıcı İstanbul gününe çevirir
  ["15.03.2022", "2022-03-15"],
  [null, null],
  ["", null],
])("test_karar_tarihi_ortak_gun_ayristiricisiyla_okunur %j", async (ham, beklenen) => {
  const t = hatYap(tekOge({ kararTarihi: ham }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).karar_tarihi, sonuc.uyarilar]).toEqual([beklenen, []]);
});

test.each<[string, string]>([
  ["2020-12-31T21:00:00Z", "2021-01-01"], // UTC 21:00 = İstanbul gece yarısı: ertesi gün
  ["2020-12-31T21:00:00.000Z", "2021-01-01"],
  ["2021-03-14T21:00:00.000Z", "2021-03-15"],
  ["2021-03-15T00:00:00+03:00", "2021-03-15"], // İstanbul yerel gece yarısı: aynı gün
  ["2021-03-15T10:00:00Z", "2021-03-15"], // gün içi: aynı gün
  ["2021-03-15T20:59:59.999Z", "2021-03-15"], // İstanbul 23:59:59: hâlâ aynı gün
  ["2021-03-15", "2021-03-15"], // düz tarih hiç dönüştürülmez
  ["2020-12-31", "2020-12-31"],
])("test_saat_dilimli_tarih_istanbul_gunune_cevrilir_duz_tarih_degismez %s", async (ham, beklenen) => {
  const t = hatYap(tekOge({ kararTarihi: ham }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).karar_tarihi, sonuc.uyarilar]).toEqual([beklenen, []]);
});

test.each(tekli(["0500-01-01", "0999-12-31T10:00:00", "01.01.0999"]))("test_yil_1000_alti_karar_tarihi_python_sonucu_isci_semasi %j", async (ham) => {
  // Python: `date(500, 1, 1)` geçerli bir `date`'tir, künye kurulur ve `"0500-01-01"` olarak serileştirilir; kapı (`TARIH_KALIBI` yıl 1000+) bu yanıtı `isci_semasi`
  // diye reddeder. TS `Kunye.parse` aynı tarihte `ZodError` fırlatırdı (`ic_hata`); sonuç Python'unkiyle aynı olsun diye adaptör bunu açıkça `AdaptorHatasi` yapar.
  const t = hatYap(tekOge({ kararTarihi: ham }));
  const hata = await hataAl(ara(t.istemci, { tip: BIREYSEL }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "isci_semasi"]);
});

test("test_yil_1000_karar_tarihi_gecerli", async () => {
  const t = hatYap(tekOge({ kararTarihi: "1000-01-01" }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).karar_tarihi, sonuc.uyarilar]).toEqual(["1000-01-01", []]);
});

test("test_karar_tarihi_alani_yoksa_none", async () => {
  const t = hatYap(tekOge({ kararTarihi: undefined }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).karar_tarihi, sonuc.uyarilar]).toEqual([null, []]);
});

test.each(tekli<unknown>(["yarın", "2022-13-45", "2022-02-30", 20220315, ["2022-03-15"]]))("test_okunamayan_karar_tarihi_oge_kalir_ve_kayma_uyarisi %j", async (ham) => {
  const t = hatYap(tekOge({ kararTarihi: ham }));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect([(sonuc.ogeler[0] as any).karar_tarihi, sonuc.uyarilar]).toEqual([null, ["ayristirma_kaymasi_olasi"]]); // kaynağın metni uyarıya girmez
});

test.each(tekli<unknown>([null, "", "a b", "a/b", "../x", "a?b=1", "x".repeat(65), "ğ", 123, ["a"], { a: 1 }]))("test_guvensiz_kimlikli_oge_atlanir %j", async (kimlik) => {
  const govde = fixture("sentetik_bireysel_arama.json");
  govde.data[0].id = kimlik;
  const t = hatYap(jsonYanit(govde));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect(sonuc.ogeler.map((k: any) => k.kimlik)).toEqual([`aym:BireyselBasvuru:${UUID_B2}`, `aym:BireyselBasvuru:${UUID_B3}`]);
  expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
});

test("test_nesne_olmayan_oge_atlanir", async () => {
  const govde = fixture("sentetik_bireysel_arama.json");
  const ikinci = govde.data[1];
  govde.data.splice(1, govde.data.length - 1, "metin", null, 5, [], ikinci);
  const t = hatYap(jsonYanit(govde));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL });
  expect(sonuc.ogeler.map((k: any) => k.kimlik)).toEqual([`aym:BireyselBasvuru:${UUID_B1}`, `aym:BireyselBasvuru:${UUID_B2}`]);
  expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
});

test("test_daire_kararverenbirim_temizlenir_bos_ise_none", async () => {
  let t = hatYap(tekOge({ kararVerenBirim: "  Birinci\n Bölüm\x00  " }));
  expect(((await ara(t.istemci, { tip: BIREYSEL })).ogeler[0] as any).daire).toBe("Birinci Bölüm");
  for (const bos of [null, "", "   ", 5]) {
    t = hatYap(tekOge({ kararVerenBirim: bos }));
    expect(((await ara(t.istemci, { tip: BIREYSEL })).ogeler[0] as any).daire).toBeNull();
  }
  t = hatYap(tekOge({ kararVerenBirim: "x".repeat(500) }));
  expect(((await ara(t.istemci, { tip: BIREYSEL })).ogeler[0] as any).daire).toHaveLength(AD_AZAMI_KARAKTER);
});

// --- daire: gerçek kayıtta `kararVerenBirim` bir UUID'dir; okunabilir ad `kararVerenBirimLabel`'dadır (2026-12-20 gerçek yanıt) ----------------------------------

describe("daire adı: kararVerenBirimLabel (kararVerenBirim gerçek kayıtta UUID'dir)", () => {
  const GERCEK_YAPI = "sentetik_arama_gercek_yapi.json";
  const BIRIM_UUID = "00000000-0000-4000-8000-0000000000e2"; // fixture'daki `kararVerenBirim`
  const daireAl = async (alanlar: Json, arama = GERCEK_YAPI): Promise<unknown> => {
    const t = hatYap(tekOge(alanlar, arama));
    return ((await ara(t.istemci, { tip: BIREYSEL })).ogeler[0] as any).daire;
  };

  test("gerçek yapılı kayıt: daire okunabilir etiketten gelir (UUID değil), uyarı yok", async () => {
    const ham = fixture(GERCEK_YAPI);
    expect(ham.data[0].kararVerenBirim).toBe(BIRIM_UUID); // fixture gerçek yapıyı taşır: birim bir UUID
    const t = hatYap(jsonYanit(ham));
    const sonuc = await ara(t.istemci, { tip: BIREYSEL, sorgu: "kira", boyut: 1 });
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.ogeler).toHaveLength(1);
    const kunye = sonuc.ogeler[0] as any;
    expect(kunye.daire).toBe("Sentetik Birinci Bölüm");
    expect(kunye.esas_no).toBe("2000/00001");
    expect(JSON.stringify(sonuc)).not.toContain(BIRIM_UUID); // UUID hiçbir künye alanına (kimlik dahil) sızmaz
    expect(UUID_KALIBI.test(kunye.daire)).toBe(false);
  });

  test("etiket temizlenir ve kırpılır; etiket düz metin birimden önce gelir", async () => {
    expect(await daireAl({ kararVerenBirimLabel: "  Birinci\n Bölüm\x00  " })).toBe("Birinci Bölüm");
    expect(await daireAl({ kararVerenBirimLabel: "x".repeat(500) })).toHaveLength(AD_AZAMI_KARAKTER);
    expect(await daireAl({ kararVerenBirim: "Sentetik Düz Birim", kararVerenBirimLabel: "Sentetik Etiket" })).toBe("Sentetik Etiket");
  });

  test("etiket yoksa/boşsa/geçersizse ve birim UUID ise daire null olur: UUID daire diye sunulmaz", async () => {
    for (const etiket of [undefined, null, "", "   ", "\x00", 5, true, { ad: "x" }, BIRIM_UUID, BIRIM_UUID.toUpperCase(), `  ${BIRIM_UUID} `]) {
      expect(await daireAl({ kararVerenBirimLabel: etiket })).toBeNull();
    }
    expect(await daireAl({ kararVerenBirimLabel: undefined, kararVerenBirim: BIRIM_UUID.toUpperCase() })).toBeNull();
  });

  test("etiket yoksa düz metin birim (eski sentetik biçim) yedek olur; UUID olan birim yedek olmaz", async () => {
    expect(await daireAl({ kararVerenBirimLabel: undefined, kararVerenBirim: "Sentetik İkinci Bölüm" })).toBe("Sentetik İkinci Bölüm");
    expect(await daireAl({ kararVerenBirimLabel: BIRIM_UUID, kararVerenBirim: "Sentetik İkinci Bölüm" })).toBe("Sentetik İkinci Bölüm"); // etiket UUID: sıradaki aday
    expect(await daireAl({ kararVerenBirimLabel: undefined, kararVerenBirim: undefined })).toBeNull();
    expect(await daireAl({ kararVerenBirimLabel: undefined }, "sentetik_bireysel_arama.json")).toBe("Sentetik Birinci Bölüm"); // eski fixture: yalnız düz metin `kararVerenBirim`
  });
});

test("test_bos_sonuc", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL, sorgu: "olmayan" });
  expect([sonuc.ogeler, sonuc.toplam, sonuc.uyarilar]).toEqual([[], 0, []]);
});

// --- kişisel veri ---------------------------------------------------------------------------------

test.each([
  ["sentetik_bireysel_arama.json", BIREYSEL],
  ["sentetik_norm_arama.json", NORM],
])("test_basvuru_adi_hicbir_ciktiya_girmez %s", async (arama, tip) => {
  konsolIzle();
  const govde = fixture(arama);
  expect(govde.data.every((oge: Json) => oge.basvuruAdi === SENTETIK_AD)).toBe(true);
  govde.data.push({ id: UUID_X, basvuruAdi: SENTETIK_AD }); // eksik_esas_no: öğe atlanır, ad yine de sızmaz
  govde.data.push({ id: "güvensiz id", basvuruAdi: SENTETIK_AD }); // ayristirma_kaymasi_olasi
  const t = hatYap(jsonYanit(govde));
  const sonuc = await ara(t.istemci, { tip, sorgu: "kira" });
  expect(sonuc.ogeler).toHaveLength(govde.data.length - 2);
  expect(new Set(sonuc.uyarilar)).toEqual(new Set(["eksik_esas_no", "ayristirma_kaymasi_olasi"]));
  const seri = JSON.stringify(sonuc);
  expect(seri).not.toContain(SENTETIK_AD); // AramaSonucu'nun serileştirilmiş hâlinde hiçbir yerde yok
  expect(seri).not.toContain("basvuruAdi");
  expect(seri).not.toContain("basvuru_adi");
  expect(JSON.stringify(t.gunluk)).not.toContain(SENTETIK_AD);
  expect(konsolCagrilari()).toEqual([]);
});

test("test_basvuru_adi_hata_ayrintisina_sizmaz", async () => {
  for (const govde of [
    { data: "x", basvuruAdi: SENTETIK_AD, total: 1 },
    { basvuruAdi: SENTETIK_AD },
    { data: [], total: SENTETIK_AD, basvuruAdi: SENTETIK_AD },
  ]) {
    const t = hatYap(jsonYanit(govde));
    hataSizintiYok(await hataAl(ara(t.istemci, { tip: BIREYSEL })));
  }
  const t = hatYap(detay({ id: UUID_B2, basvuruAdi: SENTETIK_AD })); // kimlik_uyusmazligi: ad hata ayrıntısına girmez
  hataSizintiYok(await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 })));
});

// --- arama: gövde, sayfalama ------------------------------------------------------------------------

test("test_govde_yalniz_verilen_alanlari_tasir", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")), jsonYanit(fixture("sentetik_norm_arama.json")), jsonYanit(fixture("sentetik_norm_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL });
  expect(istekGovdesi(t.ag.istekler[0])).toEqual({ kararTipi: "BireyselBasvuru", page: 1, size: 20 }); // varsayılanlar: sayfa 1, boyut 20
  await ara(t.istemci, { tip: NORM, esas_no: "2020-45", karar_no: "2021/87", sorgu: "  anayasa  " });
  const govde = istekGovdesi(t.ag.istekler[1]);
  expect(govde).toEqual({ kararTipi: "NormDenetimi", query: "anayasa", esasNo: "2020/45", kararNo: "2021/87", page: 1, size: 20 });
  expect(Object.keys(govde)).toEqual(["kararTipi", "query", "esasNo", "kararNo", "page", "size"]);
  await ara(t.istemci, { tip: NORM, karar_no: "2021-87" });
  expect(istekGovdesi(t.ag.istekler[2])).toEqual({ kararTipi: "NormDenetimi", kararNo: "2021/87", page: 1, size: 20 });
});

test("test_bireysel_basvuru_no_govdede_normallesir", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL, basvuru_no: "2019-12345" });
  expect(istekGovdesi(t.ag.istekler[0])).toEqual({ kararTipi: "BireyselBasvuru", basvuruNo: "2019/12345", page: 1, size: 20 });
});

test("test_sayfa_1_tabanlidir_ve_aynen_gonderilir", async () => {
  expect(ILK_SAYFA).toBe(1);
  expect(VARSAYILAN_BOYUT).toBe(20);
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL, sayfa: 3, boyut: 50 });
  expect([istekGovdesi(t.ag.istekler[0]).page, istekGovdesi(t.ag.istekler[0]).size]).toEqual([3, 50]);
});

test("test_kaynak_sayfa_tabani_degisirse_yalniz_sabit_degisir", async () => {
  // Çağıranın `sayfa`'sı 1 tabanlı kalır; kaynağın tabanı ölçülünce yalnız `KAYNAK_SAYFA_TABANI` değişir. ESM sabiti yamanamaz: aynı sabitin kullanıldığı
  // üçüncü (isteğe bağlı) parametre Python `monkeypatch.setattr(aym, "KAYNAK_SAYFA_TABANI", 0)` karşılığıdır; varsayılanı sabittir.
  expect(KAYNAK_SAYFA_TABANI).toBe(1);
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")), jsonYanit(fixture("sentetik_bireysel_arama.json")), detay());
  await ara(t.istemci, { tip: BIREYSEL }, 0);
  await ara(t.istemci, { tip: BIREYSEL, sayfa: 3 }, 0);
  await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }, 0);
  expect(t.ag.istekler.map((istek) => istekGovdesi(istek).page)).toEqual([0, 2, 0]);
});

test("test_boyut_100u_asarsa_kirpilir_ve_uyarilir", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL, boyut: 500 });
  expect(istekGovdesi(t.ag.istekler[0]).size).toBe(100);
  expect(sonuc.uyarilar).toEqual(["boyut_kirpildi"]);
});

test("test_boyut_100_kirpilmaz", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL, boyut: 100 });
  expect(istekGovdesi(t.ag.istekler[0]).size).toBe(100);
  expect(sonuc.uyarilar).not.toContain("boyut_kirpildi");
});

// --- arama: girdi doğrulama (istek atılmadan) ----------------------------------------------------------

test.each(tekli<unknown>([null, "", "normdenetimi", "NORMDENETIMI", "Norm", "bireysel", "BireyselBasvuru ", " NormDenetimi", "constructor", "__proto__", "toString", 1, ["NormDenetimi"], enc.encode("NormDenetimi")]))(
  "test_gecersiz_tip %j",
  async (tip) => {
    let t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
    let hata = await hataBekle(t, ara(t.istemci, { tip }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_tip"]);
    t = hatYap(jsonYanit(fixture("sentetik_detay.json")));
    hata = await hataBekle(t, getir(t.istemci, { tip, uuid: UUID_B1 }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_tip"]);
  },
);

test.each(tekli<unknown>(["", " ", "\n\t ", "x".repeat(251), " " + "x".repeat(251), 5, ["kira"], enc.encode("kira"), true]))("test_gecersiz_sorgu %j", async (sorgu) => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const hata = await hataBekle(t, ara(t.istemci, { tip: BIREYSEL, sorgu }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_sorgu"]);
});

test.each(tekli(["\ud800", "kira\udc00", "a\ud83dx"]))("test_yetim_vekilli_sorgu_gecersiz_sorgu %#", async (sorgu) => {
  // Python: `sorgu.encode("utf-8")` `UnicodeEncodeError` (yalnız vekil karakter): gövde UTF-8 baytı olarak kurulamaz.
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const hata = await hataBekle(t, ara(t.istemci, { tip: BIREYSEL, sorgu }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_sorgu"]);
});

test.each(tekli(["x", "x".repeat(250), "  " + "x".repeat(250) + "  ", "kiracı Üİ", "😀".repeat(250)]))("test_gecerli_sorgu_kabul_edilir %#", async (sorgu) => {
  // 250 kod noktası (😀 iki UTF-16 kod birimidir): sınır kod noktası sayar (Python `len`).
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  await ara(t.istemci, { tip: BIREYSEL, sorgu });
  expect(istekGovdesi(t.ag.istekler[0]).query).toBe(sorgu.trim());
});

test("test_sorgu_251_kod_noktasi_gecersiz", async () => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const hata = await hataBekle(t, ara(t.istemci, { tip: BIREYSEL, sorgu: "😀".repeat(251) }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_sorgu"]);
});

const GECERSIZ_NUMARALAR: unknown[] = [
  "",
  " ",
  "2019",
  "2019/",
  "/12345",
  "19/12345",
  "20199/1",
  "2019//1",
  "2019/1/2",
  "2019/x",
  "2019 /1",
  " 2019/1",
  "2019/1 ",
  "2019/1\n",
  "٢٠١٩/١",
  "2019/" + "1".repeat(10),
  20191,
  ["2019/1"],
  enc.encode("2019/1"),
  true,
];
const NUMARA_ALANLARI: Array<[string, string]> = [
  ["basvuru_no", BIREYSEL],
  ["esas_no", NORM],
  ["karar_no", NORM],
];

describe.each(NUMARA_ALANLARI)("test_gecersiz_numara_bicimi %s", (alan, tip) => {
  test.each(tekli(GECERSIZ_NUMARALAR))("%j", async (deger) => {
    const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
    const hata = await hataBekle(t, ara(t.istemci, { tip, [alan]: deger }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma", `gecersiz_${alan}`]);
  });
});

test.each<[string, string]>([
  [NORM, "basvuru_no"],
  [BIREYSEL, "esas_no"],
  [BIREYSEL, "karar_no"],
])("test_tip_numara_uyumsuzlugu_gecersiz_parametre %s %s", async (tip, alan) => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const hata = await hataBekle(t, ara(t.istemci, { tip, [alan]: "2019/12345" }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_parametre"]);
});

test.each(
  tekli<Json>([
    { sayfa: 0 },
    { sayfa: -1 },
    { sayfa: "1" },
    { sayfa: true },
    { sayfa: null },
    { sayfa: 1.5 },
    { boyut: 0 },
    { boyut: -5 },
    { boyut: "20" },
    { boyut: 2.5 },
    { boyut: true },
    { boyut: null },
  ]),
)("test_gecersiz_sayfalama %j", async (alanlar) => {
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const hata = await hataBekle(t, ara(t.istemci, { tip: BIREYSEL, ...alanlar }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_sayfalama"]);
});

test.each(tekli<unknown>(["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "a_b", "x".repeat(65), "ğ", "1;2", null, 123, enc.encode("abc"), [UUID_B1]]))(
  "test_gecersiz_uuid_istek_atmadan_reddedilir %j",
  async (kimlik) => {
    const t = hatYap(jsonYanit(fixture("sentetik_detay.json")));
    const hata = await hataBekle(t, getir(t.istemci, { tip: BIREYSEL, uuid: kimlik }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma", "gecersiz_kimlik"]);
  },
);

test.each(tekli(["a", "A-b-9", UUID_B1, "85575db4-4f07-4dd1-b067-d9d8600bbba7", "1".repeat(64)]))("test_gecerli_uuid_kabul_edilir %j", async (kimlik) => {
  const t = hatYap(detay({ id: kimlik }));
  await getir(t.istemci, { tip: NORM, uuid: kimlik });
  expect(istekGovdesi(t.ag.istekler[0]).id).toBe(kimlik);
});

test("test_aym_link_guvensiz_girdiyi_reddeder", () => {
  // Python `ValueError` (çağıran hatası) ⇒ TS `RangeError` (Task 5 kuralı).
  const cagrilar: Array<[unknown, unknown]> = [
    ["norm", UUID_B1],
    ["", UUID_B1],
    [null, UUID_B1],
    [BIREYSEL, ""],
    [BIREYSEL, "a/b"],
    [BIREYSEL, "a b"],
    [BIREYSEL, null],
    [BIREYSEL, "x".repeat(65)],
  ];
  for (const [tip, uuid] of cagrilar) expect(() => aymLink(tip as string, uuid as string)).toThrow(RangeError);
  expect(aymLink(NORM, UUID_C1).endsWith("&type=NormDenetimi")).toBe(true);
  expect(aymLink(NORM, UUID_C1)).toContain("/search/NormDenetimi?id=");
});

// --- arama: yanıt biçimi -------------------------------------------------------------------------

test.each(tekli<unknown>([null, [], "metin", 5]))("test_govde_nesne_degilse_ayristirma %j", async (govde) => {
  const t = hatYap(jsonHam(govde));
  const hata = await hataAl(ara(t.istemci, { tip: BIREYSEL }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "govde_nesne_degil"]); // Yargıtay ile aynı
});

test.each(
  tekli<Json>([
    {}, // sarmalayıcı yok
    { total: 3 },
    { items: [], total: 0 }, // ölçülmemiş genel adlara düşülmez
    { content: [], total: 0 },
    { results: [], total: 0 },
    { data: null, total: 0 },
    { data: "x", total: 0 },
    { data: { id: UUID_B1 }, total: 1 },
  ]),
)("test_liste_sarmalayicisi_bulunamazsa_ayristirma_kaymasi %j", async (govde) => {
  const t = hatYap(jsonHam(govde));
  const hata = await hataAl(ara(t.istemci, { tip: BIREYSEL }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma_kaymasi", "data_ya_da_total"]); // tahmin edilmez; kanarya bu sebebe bakar
  expect(t.ag.istekler).toHaveLength(1);
});

test.each(tekli<unknown>([null, "389", -1, 1.5, true, [], {}]))("test_toplam_yoksa_ya_da_gecersizse_ayristirma_kaymasi %j", async (toplam) => {
  const govde = fixture("sentetik_bireysel_arama.json");
  govde.total = toplam;
  let t = hatYap(jsonHam(govde));
  let hata = await hataAl(ara(t.istemci, { tip: BIREYSEL }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma_kaymasi", "data_ya_da_total"]);
  delete govde.total;
  t = hatYap(jsonHam(govde));
  hata = await hataAl(ara(t.istemci, { tip: BIREYSEL }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma_kaymasi", "data_ya_da_total"]);
});

describe.each(["ara", "getir"] as const)("test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez %s", (islem) => {
  test.each<[number, string]>([
    [429, "hiz_siniri"],
    [500, "http_500"],
    [403, "http_403"],
    [404, "http_404"],
  ])("%i → %s", async (kod, sebep) => {
    const t = hatYap(html("hata", kod));
    const soz = islem === "ara" ? ara(t.istemci, { tip: BIREYSEL, sorgu: "kira" }) : getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
    const hata = await hataAl(soz);
    expect(hata.sebep).toBe(sebep);
    expect(t.ag.istekler).toHaveLength(1); // adaptör yeniden denemez
  });
});

test("test_adaptor_gunluk_yazmaz_sorgu_ve_numara_gunluge_girmez", async () => {
  konsolIzle();
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")), jsonYanit(fixture("sentetik_detay.json")));
  await ara(t.istemci, { tip: BIREYSEL, sorgu: "gizlisorguifadesi", basvuru_no: "2019/12345" });
  await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  const gunluk = JSON.stringify(t.gunluk);
  expect(gunluk).not.toContain("gizlisorguifadesi");
  expect(gunluk).not.toContain("12345");
  expect(gunluk).not.toContain(SENTETIK_AD);
  expect(t.gunluk.length).toBeGreaterThan(0); // istek günlüğünü istemci tutar (adaptör değil)
  expect(konsolCagrilari()).toEqual([]);
});

// --- belge ----------------------------------------------------------------------------------------

test("test_sentetik_basarili_getir", async () => {
  const kayit = fixture("sentetik_detay.json");
  const t = hatYap(jsonYanit(kayit));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  const istek = t.ag.istekler[0];
  expect([istek.yontem, istek.url]).toEqual(["POST", `${TABAN_URL}${ARAMA_YOLU}`]);
  expect(istek.basliklar.get("user-agent")).toBe(UA);
  expect(istek.basliklar.get("content-type")).toBe("application/json; charset=utf-8");
  expect(istekGovdesi(istek)).toEqual({ kararTipi: "BireyselBasvuru", id: UUID_B1, page: 1, size: 1 });
  expect(Object.keys(istekGovdesi(istek))).toEqual(["kararTipi", "id", "page", "size"]);
  expect(Belge.safeParse(belge).success).toBe(true);
  expect(belge.mime).toBe("text/html");
  expect(belge.kunye).toBeNull(); // künyeyi kapı önbellekten doldurur
  expect(belge.metin).toBe("SENTETİK ÜST KURUL KARARI\nSentetik karar metni & gerekçesi.\nBaşvurucu sentetik bir istemde bulunmuştur.");
  expect(belge.uyarilar).toEqual([]);
  const ham = enc.encode(kayit.data[0].icerik); // ham baytlar: entity'li özgün içerik (çözülmemiş)
  expect(belge.ham_sha256).toBe(sha256(ham));
  expect(b64Coz(belge.ham_b64).equals(Buffer.from(ham))).toBe(true);
  expect(b64Coz(belge.ham_b64).includes(enc.encode("&Uuml;"))).toBe(true);
});

test("test_norm_detayi_karar_tipi_norm", async () => {
  const t = hatYap(detay({ id: UUID_C1 }));
  const belge = await getir(t.istemci, { tip: NORM, uuid: UUID_C1 });
  expect(istekGovdesi(t.ag.istekler[0])).toEqual({ kararTipi: "NormDenetimi", id: UUID_C1, page: 1, size: 1 });
  expect(belge.kunye).toBeNull();
  expect(belge.mime).toBe("text/html");
});

test("test_ham_baytlar_icerigin_utf8_baytlaridir", async () => {
  const icerik = "<p>ıİşŞğĞüÜöÖçÇ &Ouml;rnek</p>";
  const t = hatYap(detay({ icerik }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.ham_sha256).toBe(sha256(icerik));
  expect(b64Coz(belge.ham_b64).toString("utf8")).toBe(icerik);
  expect(belge.metin).toBe("ıİşŞğĞüÜöÖçÇ Örnek");
});

test("test_buyuk_icerik_ayni_sonucu_verir", async () => {
  const icerik = "<p>" + "&Uuml;".repeat(40_000) + "</p>";
  const t = hatYap(detay({ icerik }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toBe("Ü".repeat(40_000));
  expect(belge.ham_sha256).toBe(sha256(icerik));
});

test("test_ham_b64_2_mibi_asarsa_none", async () => {
  const metin = "a".repeat(HAM_B64_AZAMI_BAYT + 1);
  const t = hatYap(detay({ icerik: `<p>${metin}</p>` }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.ham_b64).toBeNull();
  expect(belge.ham_sha256).toHaveLength(64);
  expect(belge.metin).toBe(metin);
});

test("test_html_metne_kullanilir_ve_hatasi_yutulmaz", async () => {
  const cagrilar: string[] = [];
  vi.mocked(htmlMetne).mockImplementationOnce((h: string) => {
    cagrilar.push(h);
    return "çevrilmiş metin";
  });
  let t = hatYap(detay({ icerik: "<p>A&Uuml;B</p>" }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toBe("çevrilmiş metin");
  expect(cagrilar).toEqual(["<p>A&Uuml;B</p>"]); // özgün içerik olduğu gibi gider: html.unescape uygulanmaz
  expect(vi.mocked(htmlMetne)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(htmlMetne).mock.calls[0]).toEqual(["<p>A&Uuml;B</p>"]); // yalnız metin (test seam'i verilmez)

  vi.mocked(htmlMetne).mockImplementationOnce(() => {
    throw new AdaptorHatasi("ayristirma", "html_cok_buyuk");
  });
  t = hatYap(detay());
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "html_cok_buyuk"]);
});

test("test_cok_derin_html_hata_degildir_metin_okunur", async () => {
  // Doğrusal ayrıştırıcı derinlikten etkilenmez.
  const t = hatYap(detay({ icerik: "<div>".repeat(50_000) + "x" }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 });
  expect(belge.metin).toBe("x");
});

test("test_asiri_buyuk_html_ayristirma_hatasidir", async () => {
  const t = hatYap(detay({ icerik: "<p>" + "a".repeat(HTML_AZAMI_KARAKTER) + "</p>" }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "html_cok_buyuk"]);
});

test.each(tekli<unknown>([undefined, null, "", "   ", "\n\t"]))("test_icerik_yok_ya_da_bos_metin_yok %j", async (icerik) => {
  const t = hatYap(detay({ icerik })); // undefined: alan hiç yok
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "metin_yok"]);
});

test.each(tekli<unknown>([5, ["<p>x</p>"], { a: 1 }, true]))("test_icerik_metin_degilse_ayristirma %j", async (icerik) => {
  const t = hatYap(detay({ icerik }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "icerik_tipi"]);
});

test("test_vekil_karakterli_icerik_kodlanamaz", async () => {
  const govde = fixture("sentetik_detay.json");
  govde.data[0].icerik = "<p>a\ud800b</p>"; // JSON'da `\ud800` kaçışı olarak gider; ayrıştırılınca yalnız vekil karakter
  const t = hatYap(jsonYanit(govde));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "icerik_kodlama"]);
});

test("test_html_isaretlerinden_metin_cikmazsa_bos_metin", async () => {
  const t = hatYap(detay({ icerik: "<script>x()</script><style>.a{}</style>" }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "bos_metin"]);
});

test.each(tekli<unknown>([null, [], "x", 5]))("test_detay_govdesi_nesne_degilse_ayristirma %j", async (govde) => {
  const t = hatYap(jsonHam(govde));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "govde_nesne_degil"]);
});

test.each(tekli<Json>([{}, { data: null }, { data: "x" }, { items: [{ id: UUID_B1, icerik: "<p>x</p>" }] }, { data: { id: UUID_B1, icerik: "<p>x</p>" } }]))(
  "test_detay_liste_sarmalayicisi_yoksa_ayristirma_kaymasi %j",
  async (govde) => {
    const t = hatYap(jsonHam(govde));
    const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma_kaymasi", "data_anahtari"]);
  },
);

test.each(tekli<unknown[]>([[], [null], ["metin"], [5], [[]]]))("test_detay_listesi_bos_ya_da_oge_nesne_degilse_metin_yok %j", async (data) => {
  const t = hatYap(jsonYanit({ data, total: data.length }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "metin_yok"]);
});

test("test_detay_listesi_tek_oge_degilse_baska_kararin_metni_dondurulmez", async () => {
  const govde = fixture("sentetik_detay.json");
  const baska = { ...govde.data[0], id: UUID_B2, icerik: "<p>BAŞKA KARARIN METNİ</p>" };
  for (const liste of [
    [baska, govde.data[0]],
    [govde.data[0], baska],
  ]) {
    // istenen kimlik listede olsa da liste tek öğe değil
    const t = hatYap(jsonYanit({ data: liste, total: liste.length }));
    const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
    expect(sebepAyrinti(hata)).toEqual(["ayristirma", "metin_yok"]);
  }
});

test.each(tekli<unknown>([UUID_B2, "", null, 5, UUID_B1 + "0", UUID_B1.slice(0, -1)]))("test_donen_kimlik_istenenden_farkliysa_kimlik_uyusmazligi %j", async (kimlik) => {
  const t = hatYap(detay({ id: kimlik, icerik: "<p>BAŞKA KARARIN METNİ</p>" }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
  expect(`${hata.sebep} ${hata.ayrinti} ${String(hata)}`).not.toContain("BAŞKA");
});

test("test_donen_oge_kimliksizse_dogrulanamaz_kimlik_uyusmazligi", async () => {
  const t = hatYap(detay({ id: undefined }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
});

test("test_donen_uuid_buyuk_kucuk_harf_farkiyla_eslesir", async () => {
  // UUID onaltılık rakamları harf duyarsızdır (RFC 9562): iki taraf da kanonik UUID ise harf büyüklüğü fark etmez.
  const B1_BUYUK = UUID_B1.toUpperCase();
  for (const [donen, istenen] of [
    [B1_BUYUK, UUID_B1],
    [UUID_B1, B1_BUYUK],
    [B1_BUYUK, B1_BUYUK],
  ]) {
    const t = hatYap(detay({ id: donen }));
    const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: istenen });
    expect(belge.metin.startsWith("SENTETİK")).toBe(true);
  }
});

test.each<[string, string]>([
  ["AbC123", "abc123"], // UUID olmayan belirteç: harf farkı iki ayrı kayıt olabilir
  ["abc123", "ABC123"],
  ["Norm-7Aa", "norm-7aa"],
  [UUID_B1.toUpperCase() + "x", UUID_B1], // UUID biçimi bozuk: yalnız tam eşitlik
  [UUID_B1.replaceAll("-", ""), UUID_B1],
])("test_uuid_olmayan_kimlik_harf_duyarli_tam_esitlikle_karsilastirilir %s ~ %s", async (donen, istenen) => {
  const t = hatYap(detay({ id: donen, icerik: "<p>BAŞKA KARARIN METNİ</p>" }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: istenen }));
  expect(sebepAyrinti(hata)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
});

test.each(tekli(["AbC123", "norm-7aa", "NORM-7AA", "1"]))("test_uuid_olmayan_kimlik_tam_esitse_eslesir %s", async (belirtec) => {
  const t = hatYap(detay({ id: belirtec }));
  const belge = await getir(t.istemci, { tip: BIREYSEL, uuid: belirtec });
  expect(belge.metin.startsWith("SENTETİK")).toBe(true);
});

test("test_kimlik_ayni_mi_birim", () => {
  expect(kimlikAyniMi("abc", "abc")).toBe(true);
  expect(kimlikAyniMi("abc", "ABC")).toBe(false);
  expect(kimlikAyniMi(UUID_B1, UUID_B1.toUpperCase())).toBe(true);
  expect(kimlikAyniMi(UUID_B1, UUID_B2)).toBe(false);
  for (const donen of [null, undefined, 5, true, ["abc"], { id: "abc" }, enc.encode("abc")]) expect(kimlikAyniMi(donen, "abc")).toBe(false);
  expect(kimlikAyniMi("ａｂｃ", "abc")).toBe(false); // tam genişlikli harfler katlanmaz
});

test("test_kimlik_denetimi_metinden_once_yapilir", async () => {
  vi.mocked(htmlMetne).mockImplementationOnce(() => {
    throw new Error("başka kararın metni çevrilmemeli");
  });
  const t = hatYap(detay({ id: UUID_B2 }));
  const hata = await hataAl(getir(t.istemci, { tip: BIREYSEL, uuid: UUID_B1 }));
  expect(hata.ayrinti).toBe("kimlik_uyusmazligi");
  expect(vi.mocked(htmlMetne)).not.toHaveBeenCalled();
});

// --- kanarya ve kayıt -----------------------------------------------------------------------------

test("test_kanarya_ara_cagirir", async () => {
  // Kanaryayı kapı çağırır: manifestin `kanarya.islem` işlemi `kanarya.govde` ile (Python `aym.kanarya(istemci, manifest.kanarya.govde)`).
  const manifest = manifestler.kaynaklar.aym;
  expect(manifest.kanarya.islem).toBe("ara");
  const t = hatYap(jsonYanit(fixture("sentetik_bireysel_arama.json")));
  const sonuc = (await aymAdaptoru.islemler[manifest.kanarya.islem](t.istemci, manifest.kanarya.govde as Json)) as AramaSonucu;
  expect(AramaSonucu.safeParse(sonuc).success).toBe(true);
  expect(sonuc.toplam).toBe(389);
  // Sağlık ölçütü (`kanarya-sonucu.ts`): toplam VE dönen öğe sayısı ≥ beklenen_en_az, kayma uyarısı yok ve adaptörün bildirdiği künye alanları dolu → gerçek adaptör çıktısı "saglikli" sayılır.
  const alanlar = kanaryaBeklenenAlanlar("aym", manifest.kanarya.govde);
  expect(kanaryaSonucu("aym", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0, alanlar).durum).toBe("saglikli");
  expect(istekGovdesi(t.ag.istekler[0])).toEqual({ kararTipi: "BireyselBasvuru", query: "kira", page: 1, size: 3 }); // R-M1: kanarya 3 kayıt örnekler (kayıtlı gerçek yanıt `size: 1` ile alındı)
});

// --- kanarya: beklenen künye alanları ve kaynak yanıtı bozulması (inceleme B-I1) -----------------------------------------------------------------------------

describe("kanarya künye alanları", () => {
  const manifest = manifestler.kaynaklar.aym;

  /** Kanarya gövdesiyle `ara` + kanarya değerlendirmesi (beklenen alanlar adaptörden). */
  async function degerlendir(yanit: Response, govde: Json = manifest.kanarya.govde as Json, alanlar?: readonly string[]) {
    const t = hatYap(yanit);
    const veri = (await aymAdaptoru.islemler.ara(t.istemci, govde)) as AramaSonucu;
    const beklenen = alanlar ?? kanaryaBeklenenAlanlar("aym", govde);
    return { veri, ...kanaryaSonucuNedenli("aym", manifest.kanarya.beklenen_en_az, { tamam: true, veri }, 0, beklenen) };
  }

  test.each([
    ["bireysel başvuru (manifest kanaryası)", "sentetik_bireysel_arama.json", { tip: BIREYSEL, sorgu: "kira", boyut: 3 }],
    ["gerçek yapılı kayıt (kararVerenBirim UUID, ad kararVerenBirimLabel'de)", "sentetik_arama_gercek_yapi.json", { tip: BIREYSEL, sorgu: "kira", boyut: 3 }],
    ["norm denetimi", "sentetik_norm_arama.json", { tip: NORM, sorgu: "kira", boyut: 3 }],
  ])("bildirilen alan kümesi kayıtlı yanıtın künyesinden türetilenle eşittir: %s", async (_ad, dosya, govde) => {
    const { veri, sonuc, neden } = await degerlendir(jsonYanit(fixture(dosya)), govde);
    expect(kanaryaBeklenenAlanlar("aym", govde)).toEqual(turetilenAlanlar(veri));
    expect([sonuc.durum, neden]).toEqual(["saglikli", null]);
  });

  test("bireysel başvuruda karar numarası beklenmez (kaynakta yok), normde beklenir", () => {
    expect(kanaryaBeklenenAlanlar("aym", { tip: BIREYSEL })).not.toContain("karar_no");
    expect(kanaryaBeklenenAlanlar("aym", { tip: NORM })).toContain("karar_no");
  });

  // Kaynak yanıtında TEK alan bozulur (bireysel başvuru fixture'ının öğesi); `alanDenetimiGerekli`: uyarı yazılmaz, alan listesi olmadan kanarya `saglikli` derdi.
  const BOZMALAR: [ad: string, alanlar: Json, neden: KanaryaBozukNedeni, alanDenetimiGerekli: boolean][] = [
    ["kararVerenBirim alanı yeniden adlandırıldı (daire boşalır)", { kararVerenBirim: undefined, birim: "Sentetik Birinci Bölüm" }, "alan_kaybi", true],
    ["kararTarihi alanı yok", { kararTarihi: undefined }, "alan_kaybi", true],
    ["kararTarihi okunamaz (metin)", { kararTarihi: "tarih-degil" }, "kayma_uyarisi", false],
    ["basvuruNo biçimi kaymış (harfli): tr_uri düşer", { basvuruNo: "B-12" }, "kayma_uyarisi", false],
    ["basvuruNo alanı yok (öğe atlanır)", { basvuruNo: undefined }, "kayma_uyarisi", false],
    ["id güvenli belirteç değil (öğe atlanır)", { id: "../x" }, "kayma_uyarisi", false],
  ];

  test.each(BOZMALAR)("kaynak yanıtı bozulunca kanarya bozuk olur: %s", async (_ad, alanlar, beklenenNeden, alanDenetimiGerekli) => {
    const govde = manifest.kanarya.govde as Json;
    const { sonuc, neden } = await degerlendir(tekOge(alanlar), govde);
    expect([sonuc.durum, neden]).toEqual(["bozuk", beklenenNeden]);
    expect((await degerlendir(tekOge(alanlar), govde, [])).sonuc.durum).toBe(alanDenetimiGerekli ? "saglikli" : "bozuk");
  });

  // Gerçek yapıda daire `kararVerenBirimLabel`'dendir: etiket alanı yeniden adlandırılırsa (UUID'li `kararVerenBirim` kalsa bile) daire boşalır ve kanarya bozuk olur.
  test("gerçek yapıda kararVerenBirimLabel yeniden adlandırılırsa kanarya alan_kaybi ile bozuk olur (UUID daire sayılmaz)", async () => {
    const govde = manifest.kanarya.govde as Json;
    const bozuk = tekOge({ kararVerenBirimLabel: undefined, kararVerenBirimAdi: "Sentetik Birinci Bölüm" }, "sentetik_arama_gercek_yapi.json");
    const { veri, sonuc, neden } = await degerlendir(bozuk, govde);
    expect((veri.ogeler[0] as any).daire).toBeNull();
    expect(veri.uyarilar).toEqual([]); // uyarı yok: yalnız alan denetimi yakalar
    expect([sonuc.durum, neden]).toEqual(["bozuk", "alan_kaybi"]);
    expect((await degerlendir(tekOge({ kararVerenBirimLabel: undefined }, "sentetik_arama_gercek_yapi.json"), govde, [])).sonuc.durum).toBe("saglikli");
  });

  // R-M1: kanarya tek öğeye bakarsa meşru ama boş tek alan (ör. etiketi olmayan tek karar) kaynağı bozuk gösterirdi. Manifest `boyut`'u 3'tür: alan kaybı yalnız örneklenen
  // kayıtların YARISINDAN FAZLASINDA (n=3'te 2) eksikse bozuk sayılır; tek seyrek kayıt tolere edilir (durumsuz: bekçi DO'su ve cron kanaryası aynı kuralı yeniden değerlendirir).
  describe("boyut 3: tek seyrek kayıt kanaryayı bozmaz (R-M1)", () => {
    function uc(etiketsiz: number): Response {
      const govde = fixture("sentetik_arama_gercek_yapi.json");
      const sablon = govde.data[0];
      govde.data = [1, 2, 3].map((n) => {
        const oge: Json = { ...sablon, id: `00000000-0000-4000-8000-0000000001a${n}`, basvuruNo: `2001/0000${n}` };
        if (n <= etiketsiz) delete oge.kararVerenBirimLabel;
        return oge;
      });
      govde.total = 389;
      govde.page_size = 3;
      return jsonYanit(govde);
    }

    test("manifest kanarya boyutu 3'tür ve istek size=3 gönderir", async () => {
      expect(manifest.kanarya.govde).toMatchObject({ boyut: 3 });
      const t = hatYap(uc(0));
      await aymAdaptoru.islemler.ara(t.istemci, manifest.kanarya.govde as Json);
      expect(istekGovdesi(t.ag.istekler[0])).toEqual({ kararTipi: "BireyselBasvuru", query: "kira", page: 1, size: 3 });
    });

    test.each([
      [0, "saglikli", null],
      [1, "saglikli", null], // 3 öğeden 1'inde etiket yok: tolere edilir
      [2, "bozuk", "alan_kaybi"], // 3 öğeden 2'sinde yok: kayıp
      [3, "bozuk", "alan_kaybi"],
    ] as const)("3 öğeden %i'inde etiket yok → %s", async (etiketsiz, durum, neden) => {
      const { veri, sonuc, neden: n } = await degerlendir(uc(etiketsiz));
      expect(veri.ogeler).toHaveLength(3);
      expect([sonuc.durum, n]).toEqual([durum, neden]);
    });
  });
});

test("test_kanarya_govdeyi_degistirmez", async () => {
  const govde = { tip: NORM, sorgu: "kira", boyut: 1, esas_no: "2020/45" };
  const kopya = JSON.parse(JSON.stringify(govde));
  const t = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
  await aymAdaptoru.islemler.ara(t.istemci, govde);
  expect(govde).toEqual(kopya);
  expect(istekGovdesi(t.ag.istekler[0]).esasNo).toBe("2020/45");
});

test("test_adaptor_kayit_defterine_kaydolur_ve_iki_islemi_tasir", () => {
  expect(aymAdaptoru.kimlik).toBe("aym");
  expect(Object.keys(aymAdaptoru.islemler).sort()).toEqual(["ara", "getir"]);
  for (const islem of Object.values(aymAdaptoru.islemler)) expect(typeof islem).toBe("function");
  expect(aymAdaptoru.tarihAlanlari).toBeUndefined(); // AYM gövdelerinde takvim tarihi alanı yok
  kaydet(aymAdaptoru); // `Adaptor` yapısına uyar (kimlik kalıbı, işlem işlevleri)
  try {
    expect(adaptorBul("aym")).toBe(aymAdaptoru);
  } finally {
    adaptorSil("aym");
  }
});

test("test_modul_ikinci_kez_yuklenince_cakisma_olmaz", () => {
  try {
    kaydet(aymAdaptoru);
    kaydet(aymAdaptoru); // aynı nesneyi yeniden kaydetmek zararsızdır
    expect(adaptorBul("aym")).toBe(aymAdaptoru);
    expect(() => kaydet({ ...aymAdaptoru })).toThrow(/zaten kayıtlı/); // aynı kimlikle başka nesne çakışır
  } finally {
    adaptorSil("aym");
  }
});

test("test_adaptor_manifestle_uyumludur", () => {
  const manifest = manifestler.kaynaklar.aym;
  expect(manifest.kimlik).toBe(aymAdaptoru.kimlik);
  expect(new Set(Object.keys(aymAdaptoru.islemler))).toEqual(new Set(manifest.islemler));
  expect(Object.keys(aymAdaptoru.islemler)).toContain(manifest.kanarya.islem);
  expect(manifest.izinli_hostlar).toContain(new URL(ARAMA_URL).host);
  expect(manifest.izinli_hostlar).toContain(new URL(aymLink(BIREYSEL, UUID_B1)).host);
  expect(manifest.kova).toBe("aym");
});

// --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.aym.*) ------------------------------

const isciSema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8"));
const aymSemasi = isciSema.islemler.aym as Record<string, Json>;
const dogrula = (islem: string, govde: unknown): boolean => govdeGecerliMi("aym", islem, govde);

test("test_islem_govde_semalari_gecerli_json_schemadir", () => {
  expect(new Set(Object.keys(aymSemasi))).toEqual(new Set(Object.keys(aymAdaptoru.islemler))); // her işlemin şeması var
  for (const islem of Object.keys(aymAdaptoru.islemler)) expect(semaVarMi("aym", islem)).toBe(true); // üretilmiş doğrulayıcı derlenmiş
});

// Python `inspect.signature` karşılığı: adaptörün okuduğu gövde alanları (ad → zorunlu mu).
const BEKLENEN_PARAMETRELER: Record<string, Record<string, boolean>> = {
  ara: { tip: true, sorgu: false, basvuru_no: false, esas_no: false, karar_no: false, sayfa: false, boyut: false },
  getir: { tip: true, uuid: true },
};

test.each(["ara", "getir"])("test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir %s", (islem) => {
  const beklenen = BEKLENEN_PARAMETRELER[islem];
  const sema = aymSemasi[islem];
  expect(new Set(Object.keys(sema.properties))).toEqual(new Set(Object.keys(beklenen)));
  expect(new Set(sema.required ?? [])).toEqual(new Set(Object.entries(beklenen).filter(([, zorunlu]) => zorunlu).map(([ad]) => ad)));
  expect(sema.additionalProperties).toBe(false);
});

test("test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni", () => {
  expect(aymSemasi.getir.properties.uuid.pattern).toBe(`^${KIMLIK_KALIBI.source}$`);
  for (const islem of ["ara", "getir"]) expect(new Set(aymSemasi[islem].properties.tip.enum)).toEqual(new Set(TIPLER));
  const araAlanlari = aymSemasi.ara.properties;
  for (const alan of ["basvuru_no", "esas_no", "karar_no"]) expect(araAlanlari[alan].pattern).toBe(`^${NUMARA_GIRDI_KALIBI.source}$`);
  expect(VARSAYILAN_BOYUT).toBe(20);
  expect(ILK_SAYFA).toBe(1);
  expect(araAlanlari.sayfa.minimum).toBe(ILK_SAYFA); // sayfa 1 tabanlı
  expect(araAlanlari.boyut.minimum).toBe(1);
});

const TAM_ARA_GOVDESI = { tip: NORM, sorgu: "anayasa", esas_no: "2020/45", karar_no: "2021-87", sayfa: 2, boyut: 25 };

test.each(
  tekli<Json>([
    { tip: BIREYSEL },
    { tip: NORM },
    { tip: BIREYSEL, sorgu: "kira" },
    TAM_ARA_GOVDESI,
    { tip: BIREYSEL, basvuru_no: "2019/12345" },
    { tip: BIREYSEL, basvuru_no: "2019-12345", sayfa: 1, boyut: 1 },
    { tip: NORM, esas_no: "2020-45" },
    { tip: BIREYSEL, boyut: 250 }, // 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
    { tip: BIREYSEL, sorgu: "k".repeat(300) }, // üst sınırı adaptör denetler (gecersiz_sorgu)
  ]),
)("test_ara_govde_semasi_gecerli_govdeleri_kabul_eder %j", (govde) => {
  expect(dogrula("ara", govde)).toBe(true);
});

test.each(
  tekli<Json>([
    {}, // tip zorunlu
    { sorgu: "kira" },
    { tip: null },
    { tip: "normdenetimi" },
    { tip: "Norm" },
    { tip: "bireysel" },
    { tip: 1 },
    { tip: BIREYSEL, sorgu: "" },
    { tip: BIREYSEL, sorgu: "   " },
    { tip: BIREYSEL, sorgu: 5 },
    { tip: BIREYSEL, sorgu: null },
    { tip: BIREYSEL, basvuru_no: "2019" },
    { tip: BIREYSEL, basvuru_no: "19/12345" },
    { tip: BIREYSEL, basvuru_no: " 2019/1" },
    { tip: BIREYSEL, basvuru_no: 20191 },
    { tip: BIREYSEL, basvuru_no: null },
    { tip: NORM, esas_no: "x" },
    { tip: NORM, karar_no: "2021//1" },
    { tip: NORM, basvuru_no: "2019/12345" }, // tip–numara uyumsuzluğu
    { tip: BIREYSEL, esas_no: "2020/45" },
    { tip: BIREYSEL, karar_no: "2021/87" },
    { tip: BIREYSEL, esas_no: "2020/45", karar_no: "2021/87" },
    ...["sayfa", "boyut"].flatMap((alan) => ["1", 0, -1, true, 1.5, null].map((deger) => ({ tip: BIREYSEL, [alan]: deger }))),
    { tip: BIREYSEL, kararTipi: BIREYSEL }, // kaynak alan adları değil
    { tip: BIREYSEL, query: "kira" },
    { tip: BIREYSEL, page: 1 },
    { tip: BIREYSEL, size: 1 },
    { tip: BIREYSEL, bilinmeyen: 1 },
  ]),
)("test_ara_govde_semasi_bozuk_govdeleri_reddeder %j", (govde) => {
  expect(dogrula("ara", govde)).toBe(false);
});

describe.each([BIREYSEL, NORM])("test_getir_govde_semasi_gecerli_govdeleri_kabul_eder %s", (tip) => {
  test.each(tekli(["a", "A-b-9", UUID_B1, "85575db4-4f07-4dd1-b067-d9d8600bbba7", "1".repeat(64)]))("%s", (kimlik) => {
    expect(dogrula("getir", { tip, uuid: kimlik })).toBe(true);
  });
});

test.each(
  tekli<Json>([
    {},
    { uuid: UUID_B1 }, // tip zorunlu
    { tip: BIREYSEL },
    { tip: "bireysel", uuid: UUID_B1 },
    { tip: null, uuid: UUID_B1 },
    { tip: BIREYSEL, uuid: "" },
    { tip: BIREYSEL, uuid: "a b" },
    { tip: BIREYSEL, uuid: "a/b" },
    { tip: BIREYSEL, uuid: "../x" },
    { tip: BIREYSEL, uuid: "a?b=1" },
    { tip: BIREYSEL, uuid: "a_b" },
    { tip: BIREYSEL, uuid: "x".repeat(65) },
    { tip: BIREYSEL, uuid: "ğ" },
    { tip: BIREYSEL, uuid: 123 },
    { tip: BIREYSEL, uuid: null },
    { tip: BIREYSEL, uuid: UUID_B1, ek: 1 },
    { tip: BIREYSEL, id: UUID_B1 },
    { tip: BIREYSEL, uuid: UUID_B1, sayfa: 1 },
  ]),
)("test_getir_govde_semasi_bozuk_govdeleri_reddeder %j", (govde) => {
  expect(dogrula("getir", govde)).toBe(false);
});

test("test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar", () => {
  const manifest = manifestler.kaynaklar.aym;
  expect(manifest.kanarya.islem).toBe("ara");
  expect(dogrula("ara", manifest.kanarya.govde)).toBe(true);
});

// --- uyarı kaydı ----------------------------------------------------------------------------------

test("test_adaptorun_urettigi_butun_uyarilar_kayitli", async () => {
  const govde = fixture("sentetik_bireysel_arama.json");
  const ek = govde.data[0];
  govde.data.push(
    { ...ek, id: "00000000-0000-4000-8000-0000000000d1", basvuruNo: null }, // eksik_esas_no
    { ...ek, id: "00000000-0000-4000-8000-0000000000d2", basvuruNo: "bozuk" }, // esas_no_bicimi
    { ...ek, id: "00000000-0000-4000-8000-0000000000d3", kararTarihi: "yarın" }, // ayristirma_kaymasi_olasi
  );
  const t = hatYap(jsonYanit(govde));
  const sonuc = await ara(t.istemci, { tip: BIREYSEL, boyut: 250 }); // boyut_kirpildi
  expect(new Set(sonuc.uyarilar)).toEqual(new Set(["boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"]));
  expect(sonuc.uyarilar).toHaveLength(new Set(sonuc.uyarilar).size); // her uyarı bir kez
  for (const uyari of sonuc.uyarilar) {
    expect((BILINEN_UYARILAR as readonly string[]).includes(uyari) || BILINEN_UYARI_ONEKLERI.some((onek) => uyari.startsWith(onek))).toBe(true);
  }
});

test("test_adaptorun_kullandigi_uyarilar_uc_tarafta_kayitli", () => {
  // Yeni uyarı eklenmedi: kullanılan her uyarı Python, TS ve şema örneklerinde zaten kayıtlıdır.
  const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "zarf.schema.json"), "utf-8"));
  const tipler = readFileSync(join(DEPO_KOKU, "gateway", "src", "tipler.ts"), "utf-8");
  for (const uyari of ["boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"]) {
    expect((BILINEN_UYARILAR as readonly string[]).includes(uyari)).toBe(true);
    expect(sema.$defs.Uyarilar.examples[0]).toContain(uyari);
    expect(tipler).toContain(`"${uyari}"`);
  }
});
