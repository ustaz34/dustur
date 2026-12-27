// Bedesten mevzuat işlemleri testleri: `src/kaynak/adaptorler/bedesten-mevzuat.ts`.
// Python karşılığı: `adapters-tr/tests/test_bedesten_mevzuat.py` (aynı vaka adları ve beklentiler; Python `bedesten.mevzuat_ara(...)` çağrıları burada doğrudan bu modülün
// işlevleridir ve anahtar sözcük parametreleri tek `govde` nesnesidir).
//
// Fixture'lar `adapters-tr/tests/fixtures/bedesten/sentetik_mevzuat_*.json` (uydurma içerik) doğrudan okunur. Canlı kaynağa HİÇ istek atılmaz: `fetch` sahtedir
// (Python `httpx.MockTransport` + `gercek_ag_yok`); sahte işleyici Python `Hat` gibi sıradaki hazır yanıtı döner (tek yanıt kalınca yinelenir) ve her isteği kaydeder.
// Arama yanıtı alan adları Task 6'da ölçüldü (`olculen/bedesten-mevzuat-turleri.json`, aşağıdaki "ölçülen yanıtlar" bloğu), madde ağacı ve belge uçları 2026-12-22'de
// (`olculen/bedesten-madde-agaci.json`, "yalnız güncel baskı" bloğu). `sentetik_*` fixture'ları ölçümden öncedir: düğümleri alanların yalnız bir kısmını taşır.
//
// Taşınmayan ya da değişen Python vakaları (gerekçeleriyle):
// - `kovalar.acik_mi("bedesten") is None` (404 devre açmaz): kova/devre kesici bekçi DO'sundadır (`bekci.ts`; `istemci.ts` başlığı). Karşılığı: hatanın `retryAfterSn`'i `null`
//   (devre açan sebepler bekçiye süre bildirir; 404 bildirmez).
// - `test_kanun_olmayan_turlerde_tr_uri_none` parametresi `1.0` (float sabit): JSON'da `1.0` ≡ `1` (Task 5 raporu, fark 3); Python'da `float` okunamayan türdür, burada Kanun
//   kodudur. Taşınamaz, atlandı (`"1.0"` metni taşındı; gerçek kesirli `1.5` vektörü eklendi).
// - `GECERSIZ_KIMLIKLER` içindeki `b"abc"` (bayt): JSON'da bayt dizisi yoktur; metin olmayan başka tipler (sayı, bool, liste) aynı yolu sınar.
// - `test_adaptor_yedi_islemi_ve_kanaryayi_tasir`, `test_modul_yeniden_yuklenince_kayit_cakismaz...`, `test_moduller_tek_basina_ice_aktarilir_dongu_yok`: `bedesten` adaptör nesnesi
//   (yedi işlem, kayıt) Task 6'nındır; Python modül yeniden yükleme/alt süreç içe aktarma TS'te yoktur. Burada yalnız beş işlevin asenkron ve manifestte var olduğu sınanır.
// - `test_islem_govde_semalari_gecerli_json_schemadir`: üretilmiş Ajv doğrulayıcısı `sema.test.ts`'te güncellik/derleme olarak sınanır; burada her işlemin şemasının
//   var olduğu denetlenir.
// - `test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir` (`inspect.signature`): TS'te çalışma zamanı imzası yoktur; şema özellikleri açık beklenen listeyle
//   karşılaştırılır ve adaptörün tam o anahtarları okuduğu istek gövdesinden sınanır.
// - `MevzuatKunye.rg_tarihi` yılı 0001–0999: Python UÇTAN UCA sonucu yansıtılır. Python `date` kabul eder, künye kurulur, kapı serileştirilmiş yanıtı `isci_semasi` diye reddeder;
//   TS künye şeması (`tipler.ts` `Tarih`) yıl 1000+ ister (`MevzuatKunye.parse` ZodError/`ic_hata` atardı), bu yüzden adaptör açıkça `ayristirma`/`isci_semasi` fırlatır
//   (`test_rg_tarihi_yil_1000_alti_isci_semasi`; Python'da doğrudan test yoktur, uçtan uca davranış vakasıdır).

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import * as modul from "../../../src/kaynak/adaptorler/bedesten-mevzuat";
import {
  AD_ANAHTARLARI,
  AGAC_AZAMI_DERINLIK,
  AGAC_AZAMI_DUGUM,
  AD_AZAMI_KARAKTER,
  AZAMI_BOYUT,
  GEREKCE_URL,
  MADDE_AGACI_URL,
  MEVZUAT_ARAMA_URL,
  MEVZUAT_BELGE_URL,
  MEVZUAT_NO_KALIBI,
  MEVZUAT_RESMI_LINK_SABLONU,
  TUR_ANAHTARLARI,
  TUR_NESNE_AD_ANAHTARI,
  TUR_NESNE_KOD_ANAHTARI,
  gerekceGetir,
  maddeAgaci,
  maddeGetir,
  mevzuatAra,
  mevzuatMetni,
  mevzuatTurleri,
  MEVZUAT_TURLERI_URL,
  turkceKucuk,
} from "../../../src/kaynak/adaptorler/bedesten-mevzuat";
import { BELGE_KIMLIGI_KALIBI } from "../../../src/kaynak/bedesten-ortak";
import { BEDESTEN_MEVZUAT_TURLERI, HEDEF_TUR_KODLARI } from "../../../src/mevzuat-turleri";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import type { KaynakIstemcisi } from "../../../src/kaynak/istemci";
import { govdeGecerliMi, semaVarMi } from "../../../src/kaynak/sema";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { manifestler } from "../../../src/manifestler";
import { BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI } from "../../../src/tipler";
import { DEPO_KOKU, UA, fixtureYolu, istemciYap, jsonYanit, type SahteIstek } from "../yardimci";

const ARAMA_URL = "https://bedesten.adalet.gov.tr/mevzuat/searchDocuments";
const AGAC_URL = "https://bedesten.adalet.gov.tr/mevzuat/mevzuatMaddeTree";
const BELGE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getDocumentContent";
const GEREKCE_ADRESI = "https://bedesten.adalet.gov.tr/mevzuat/getGerekceContent";

const BASARI = { FMTY: "SUCCESS", FMTE: "" };
const MEVZUAT_ISLEMLERI = ["mevzuat_ara", "madde_agaci", "madde_getir", "mevzuat_metni", "gerekce_getir"] as const;

type Govde = Record<string, any>;

// --- yardımcılar (Python `bedesten_yardimci.py` ve test dosyası başındaki yardımcılar) --------------------------------------

function fixture(ad: string): Govde {
  return JSON.parse(readFileSync(fixtureYolu("bedesten", ad), "utf-8"));
}

const dec = new TextDecoder();

/** Python `Hat`: istemci + kaydedilen istekler; `govde` son isteğin JSON gövdesidir. */
type Hat = { istemci: KaynakIstemcisi; istekler: SahteIstek[]; readonly govde: Govde };

function hatYap(...yanitlar: Response[]): Hat {
  const { istemci, ag } = istemciYap("bedesten", yanitlar);
  return {
    istemci,
    istekler: ag.istekler,
    get govde(): Govde {
      return JSON.parse(dec.decode(ag.istekler[ag.istekler.length - 1]!.govde!));
    },
  };
}

/** `_oge(alan=_YOK)`: alan yanıtta hiç bulunmaz (`undefined` JSON'a yazılmaz). */
const YOK = undefined;

/** Tek mevzuat arama satırı (varsayılan: geçerli bir Kanun); `YOK` değeri alanı siler. */
function oge(alanlar: Govde = {}): Govde {
  // `mevzuatTertip: 5` gerçek biçimdir (canlıda ölçüldü: sayı): `tr_uri` yalnız tertip 4/5 iken üretilir (kanun serisi koruması, Görev 12b ek 1).
  return { mevzuatId: "m1", mevzuatNo: "6698", mevzuatAdi: "Sentetik Kanun", mevzuatTur: "KANUN", mevzuatTertip: 5, ...alanlar };
}

function arama(ogeler: unknown[], toplam?: number): Response {
  return jsonYanit({ data: { mevzuatList: ogeler, total: toplam ?? ogeler.length }, metadata: BASARI });
}

/** Kökün de düğümün de tarihi vardır: tarihi okunamayan ağaç uyarı taşır (aşağıda ayrıca sınanır). */
const AGAC_TARIHI = "2026-07-01T06:30:31.000+00:00";
function agac(...dugumler: unknown[]): Response {
  return jsonYanit({ data: { children: dugumler, guncellemeTarihi: AGAC_TARIHI }, metadata: BASARI });
}

function dugum(maddeId: unknown = "m1", maddeNo: unknown = "1", baslik: unknown = "Başlık", cocuklar: unknown = null, ek: Govde = {}): Govde {
  return { maddeId, maddeNo, maddeBaslik: baslik, children: cocuklar || [], guncellemeTarihi: AGAC_TARIHI, ...ek };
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

async function sebepAyrinti(soz: Promise<unknown>): Promise<[string, string | null]> {
  const e = await hataAl(soz);
  return [e.sebep, e.ayrinti];
}

/** Python adres ürettiyse (`tr://kanun/<no>`) TS de üretmeli: `null` sessizce geçmesin. */
function adresVar(o: Govde | undefined, beklenen: string): void {
  expect(o!.tr_uri).not.toBeNull();
  expect(o!.tr_uri).toBe(beklenen);
}

const ISLEVLER = { mevzuat_ara: mevzuatAra, madde_agaci: maddeAgaci, madde_getir: maddeGetir, mevzuat_metni: mevzuatMetni, gerekce_getir: gerekceGetir } as const;

// --- mevzuat_ara: istek ---------------------------------------------------------------------------------------------------

describe("mevzuat_ara: istek", () => {
  test("test_istek_govdesi_ucu_basliklari", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    const sonuc = await mevzuatAra(hat.istemci, { phrase: "kişisel veri", mevzuat_no: "6698", turler: ["KANUN"], sayfa: 2, boyut: 10 });
    expect(Array.isArray(sonuc.ogeler)).toBe(true);
    const istek = hat.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", ARAMA_URL]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(istek.basliklar.get("user-agent")).toBe(UA); // UA'yı istemci koyar
    expect(hat.govde).toEqual({
      data: { pageSize: 10, pageNumber: 2, phrase: "kişisel veri", mevzuatNo: "6698", mevzuatTurList: ["KANUN"] },
      applicationName: "UyapMevzuat",
      paging: true,
    });
    expect(hat.istekler).toHaveLength(1);
  });

  test("test_hicbir_suzgec_yoksa_hepsini_listeler_bos_alanlar_gonderilmez", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, {});
    expect(hat.govde).toEqual({ data: { pageSize: 20, pageNumber: 1 }, applicationName: "UyapMevzuat", paging: true });
  });

  test.each([null, "", "   ", "\t\n"])("test_bos_phrase_gonderilmez %j", async (bos) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { phrase: bos });
    expect(hat.govde.data).not.toHaveProperty("phrase");
  });

  test("test_phrase_kirpilarak_gonderilir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { phrase: "  kira  " });
    expect(hat.govde.data.phrase).toBe("kira");
  });

  test("test_ad_mevzuatAdi_alanina_kirpilarak_yazilir: yalnız adda arar, phrase gönderilmez", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { ad: "  İş Kanunu  ", turler: ["KANUN"] });
    expect(hat.govde.data).toEqual({ pageSize: 20, pageNumber: 1, mevzuatAdi: "İş Kanunu", mevzuatTurList: ["KANUN"] });
  });

  test.each([null, "", "   "])("test_bos_ad_gonderilmez %j", async (bos) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { ad: bos });
    expect(hat.govde.data).not.toHaveProperty("mevzuatAdi");
  });

  test.each<[number, number, boolean]>([
    [21, 20, true],
    [100, 20, true],
    [500, 20, true],
    [20, 20, false],
    [1, 1, false],
  ])("test_boyut_20yi_asarsa_kirpilir: boyut=%j → %j, uyarı=%j", async (boyut, gonderilen, uyari) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    const sonuc = await mevzuatAra(hat.istemci, { boyut });
    expect(hat.govde.data.pageSize).toBe(gonderilen);
    expect(sonuc.uyarilar.includes("boyut_kirpildi")).toBe(uyari);
    expect(AZAMI_BOYUT).toBe(20);
  });

  test("test_boyut_kirpildi_uyarisi_ogelerin_onunde", async () => {
    const hat = hatYap(arama([oge(), oge({ mevzuatId: YOK })])); // ikinci öğe atlanır
    const sonuc = await mevzuatAra(hat.istemci, { boyut: 21 });
    expect(sonuc.uyarilar).toEqual(["boyut_kirpildi", "ayristirma_kaymasi_olasi"]);
  });

  test("test_21_fmte_ayristirma: kaynak 21 gönderilince HTTP 200 ama FMTE döner; adaptör zaten 20'ye kırpar, yine de zarf hatası ayristirma olur", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_fmte.json")));
    expect(await sebepAyrinti(mevzuatAra(hat.istemci, { boyut: 21 }))).toEqual(["ayristirma", "Kayıt sayısı 20'den fazla olamaz"]);
    expect(hat.govde.data.pageSize).toBe(20); // 21 kaynağa hiç gitmez
    expect(hat.istekler).toHaveLength(1);
  });
});

// --- mevzuat_ara: girdi doğrulama (istek atılmaz) ---------------------------------------------------------------------------

describe("mevzuat_ara: girdi doğrulama", () => {
  const GECERSIZ: [Govde, string][] = [
    [{ phrase: 5 }, "gecersiz_phrase"],
    [{ phrase: ["kira"] }, "gecersiz_phrase"],
    [{ ad: 5 }, "gecersiz_ad"],
    [{ ad: ["İş Kanunu"] }, "gecersiz_ad"],
    [{ mevzuat_no: 6698 }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "" }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "  " }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "6698a" }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "66 98" }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "-1" }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "١٢٣" }, "gecersiz_mevzuat_no"], // Unicode rakamlar
    [{ mevzuat_no: "1".repeat(13) }, "gecersiz_mevzuat_no"],
    [{ mevzuat_no: "6698\n" }, "gecersiz_mevzuat_no"], // `$` sondaki satır sonuna uymaz (Python fullmatch)
    [{ turler: [] }, "gecersiz_tur"],
    [{ turler: "KANUN" }, "gecersiz_tur"],
    [{ turler: [""] }, "gecersiz_tur"],
    [{ turler: ["  "] }, "gecersiz_tur"],
    [{ turler: [1] }, "gecersiz_tur"],
    [{ turler: ["KANUN", null] }, "gecersiz_tur"],
    ...(["sayfa", "boyut"] as const).flatMap((alan) => ["1", 0, -1, true, 1.5, null].map((deger): [Govde, string] => [{ [alan]: deger }, "gecersiz_sayfalama"])),
  ];

  test.each(GECERSIZ)("test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi %j → %s", async (govde, ayrinti) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    expect(await sebepAyrinti(mevzuatAra(hat.istemci, govde))).toEqual(["ayristirma", ayrinti]);
    expect(hat.istekler).toEqual([]);
  });

  test("test_gecerli_mevzuat_no_ve_turler_kabul_edilir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { mevzuat_no: "1".repeat(12), turler: ["KANUN", "YONETMELIK"] });
    expect(hat.govde.data.mevzuatNo).toBe("1".repeat(12));
    expect(hat.govde.data.mevzuatTurList).toEqual(["KANUN", "YONETMELIK"]);
  });
});

// --- mevzuat_ara: yanıt -----------------------------------------------------------------------------------------------------

describe("mevzuat_ara: yanıt", () => {
  test("test_6698_kanun_uri", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    const sonuc = await mevzuatAra(hat.istemci, { mevzuat_no: "6698" });
    expect(sonuc.toplam).toBe(3);
    expect(sonuc.uyarilar).toEqual([]);
    const kanun = sonuc.ogeler[0]!;
    expect(kanun).toEqual({
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: "bedesten_mevzuat:104383",
      mevzuat_no: "6698",
      ad: "Kişisel Verilerin Korunması Kanunu",
      tur: "KANUN",
      tertip: "5",
      rg_tarihi: "2016-04-07", // 2016-04-06T21:00Z = Türkiye gece yarısı
      rg_sayisi: "29677",
      gerekce_id: null,
      resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/104383",
      tr_uri: "tr://kanun/6698",
      validity_signal: null,
      bayatlik: null,
      consensus_signal: null,
    });
    adresVar(kanun as Govde, "tr://kanun/6698");
  });

  test("test_gerekce_id_ve_kanun_olmayan_tur", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [, ikinci, yonetmelik] = sonuc.ogeler as Govde[];
    expect([ikinci!.kimlik, ikinci!.tur, ikinci!.gerekce_id, ikinci!.tr_uri]).toEqual(["bedesten_mevzuat:sentetik-kanun-2", "Kanun", "sentetik-gerekce-1", "tr://kanun/9001"]);
    adresVar(ikinci, "tr://kanun/9001");
    expect(yonetmelik!.tur).toBe("YONETMELIK");
    expect(yonetmelik!.mevzuat_no).toBe("20190001");
    expect(yonetmelik!.tr_uri).toBeNull(); // Kanun dışı türlerde adres yok (Aşama 2)
    expect(yonetmelik!.resmi_link).toBe("https://mevzuat.adalet.gov.tr/mevzuat/sentetik-yonetmelik-1");
  });

  test.each(["KANUN", "Kanun", "kanun", "  KANUN  ", 1, "1", " 1 "])("test_kanun_turu_bicimleri_tr_uri_uretir %j", async (tur) => {
    const hat = hatYap(arama([oge({ mevzuatTur: tur })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    adresVar(o, "tr://kanun/6698");
  });

  // `1.0` bilinçli yok (dosya başı notu).
  test.each(["KANUN HÜKMÜNDE KARARNAME", "YONETMELIK", "Cumhurbaşkanlığı Kararnamesi", "Kanunlar", "KANUNİ", "", 2, 0, true, "2", "10", "11", "0", "1.0", "1a", 1.5])(
    "test_kanun_olmayan_turlerde_tr_uri_none %j",
    async (tur) => {
      const hat = hatYap(arama([oge({ mevzuatTur: tur })]));
      const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
      expect(o!.tr_uri).toBeNull();
    },
  );

  test("test_turkce_kucuk_harf_katlamasi_nfc_ve_i_harfleri", () => {
    expect(turkceKucuk("KANUN")).toBe("kanun");
    expect(turkceKucuk("Kanun")).toBe("kanun");
    expect(turkceKucuk("kanun")).toBe("kanun");
    expect(turkceKucuk("KANUNİ")).toBe("kanuni"); // İ → i
    expect(turkceKucuk("ISPARTA")).toBe("ısparta"); // I → ı
    expect(turkceKucuk("KANUNI\u0307")).toBe("kanuni"); // ayrışık I + nokta, NFC ile İ olur
    expect(turkceKucuk("ŞÜĞÖÇ")).toBe("şüğöç");
    expect(turkceKucuk("\u212AANUN")).toBe("kanun"); // Kelvin işareti NFC ile K olur (Python casefold ile aynı)
  });

  test("test_sayisal_tur_kodu_ve_sayisal_alanlar_okunur", async () => {
    const hat = hatYap(arama([oge({ mevzuatId: 104383, mevzuatNo: 6698, mevzuatTur: 1, mevzuatTertip: 5, resmiGazeteSayisi: 29677, gerekceId: 77 })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.kimlik, o!.mevzuat_no, o!.tur, o!.tertip, o!.rg_sayisi, o!.gerekce_id]).toEqual(["bedesten_mevzuat:104383", "6698", "1", "5", "29677", "77"]);
    adresVar(o, "tr://kanun/6698");
  });

  test.each<Govde>([
    { id: 7, name: "YONETMELIK" }, // ölçülen sözlükte YONETMELIK = 3: çelişen ad ve kod, hiçbiri güvenilmez
    { id: 1, name: "YONETMELIK" },
    { id: 3, name: "KANUN" },
    { id: 21, name: "KKY" },
    { id: "1", name: "KANUN" }, // kod tamsayı değil
    { id: 1, name: "" },
    { id: 1, name: ["KANUN"] },
    { id: 1 },
    { name: "KANUN" },
  ])("test_tur_nesnesi_eksik_ya_da_celisikse_okunmaz_kanun_sayilmaz_uyari_verir %j (tur='', tr_uri=null)", async (tur) => {
    const hat = hatYap(arama([oge({ mevzuatTur: tur })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.tur, o!.tr_uri]).toEqual(["", null]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each<[Govde, [string, string | null]]>([
    [{ id: 1, name: "KANUN", description: "Kanunlar" }, ["KANUN", "tr://kanun/6698"]], // ölçülen nesne biçimi (açıklama alanı sentetik)
    [{ id: 1, name: "Kanun" }, ["Kanun", "tr://kanun/6698"]],
    [{ id: 3, name: "YONETMELIK", description: "Yönetmelikler", maddeSonuRegex: ".*" }, ["YONETMELIK", null]],
    [{ id: 7, name: "KKY" }, ["KKY", null]],
    [{ id: 9, name: "TEBLIGLER" }, ["TEBLIGLER", null]],
    [{ id: 99, name: "YENI_TUR" }, ["YENI_TUR", null]], // sözlükte olmayan ad ve kod: Kanun sayılmaz, okunur
  ])("test_tur_nesnesi_okunur_ad_kodu_tur_metni_olur %j", async (tur, beklenen) => {
    const hat = hatYap(arama([oge({ mevzuatTur: tur })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.tur, o!.tr_uri]).toEqual(beklenen);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("tur nesnesi anahtar adları sabitleri ölçülen biçimdir", () => {
    expect([TUR_NESNE_AD_ANAHTARI, TUR_NESNE_KOD_ANAHTARI]).toEqual(["name", "id"]);
  });

  test.each<[Govde, string]>([
    [{ mevzuatNo: YOK, kanunNo: "6698" }, "6698"], // aday anahtarlar
    [{ mevzuatNo: null, kanunNo: 6698 }, "6698"], // ilk adayın değeri null ise bir sonrakine bakılır
    [{ mevzuatNo: "", kanunNo: "6698" }, "6698"], // boş metin de "yok" sayılır
    [{ mevzuatNo: "   ", kanunNo: "6698" }, "6698"],
    [{ mevzuatNo: "6698", kanunNo: "6698" }, "6698"], // aynı değeri söyleyen iki aday çelişmez
  ])("test_mevzuat_no_aday_anahtarlardan_okunur %j", async (alanlar, beklenen) => {
    const hat = hatYap(arama([oge(alanlar)]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect(o!.mevzuat_no).toBe(beklenen);
  });

  test.each([...AD_ANAHTARLARI])("test_ad_aday_anahtarlardan_okunur %s", async (adAnahtari) => {
    const hat = hatYap(arama([oge({ mevzuatAdi: YOK, [adAnahtari]: "Sentetik Ad" })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect(o!.ad).toBe("Sentetik Ad");
  });

  test.each([...TUR_ANAHTARLARI])("test_tur_aday_anahtarlardan_okunur %s", async (turAnahtari) => {
    const hat = hatYap(arama([oge({ mevzuatTur: YOK, [turAnahtari]: "KANUN" })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect(o!.tur).toBe("KANUN");
    adresVar(o, "tr://kanun/6698");
  });

  test("test_kanun_numarasi_rakam_degilse_tr_uri_none_ve_uyari_oge_atilmaz", async () => {
    const hat = hatYap(arama([oge({ mevzuatNo: "6698/A" })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual(["6698/A", "KANUN", null]);
    expect(sonuc.uyarilar).toEqual(["tr_uri_uretilemedi"]);
  });
});

// --- genel (çıplak) anahtarlar aday değildir: yanlış atıf üretilmez ---------------------------------------------------------

describe("çıplak ve genel anahtarlar", () => {
  test.each<Govde>([
    // değerlendirmede denenen örnek: numara adı beklenenden farklı, çıplak `no` başka bir şeydir
    { mevzuatId: 104383, mevzuatNumarasi: "6698", no: 3, mevzuatTur: "KANUN" },
    { mevzuatId: 104383, mevzuatNumarasi: "6698", no: 3, mevzuatAdi: "Sentetik Kanun", mevzuatTur: "KANUN" },
    { mevzuatId: 104383, no: 3, mevzuatAdi: "Sentetik Kanun", mevzuatTur: "KANUN" },
    { mevzuatId: 104383, mevzuatNo: null, no: "3", mevzuatAdi: "Sentetik Kanun", mevzuatTur: "KANUN" },
    { mevzuatId: 104383, mevzuatNo: "", no: 3, mevzuatAdi: "Sentetik Kanun", mevzuatTur: "KANUN" },
  ])("test_cipak_no_anahtari_numara_sayilmaz_oge_atlanir_yanlis_atif_uretilmez %j", async (ogeninAlanlari) => {
    const hat = hatYap(arama([ogeninAlanlari]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.ogeler).toEqual([]); // `mevzuat_no="3"` ve `tr://kanun/3` hiçbir koşulda üretilmez
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(sonuc.toplam).toBe(1);
  });

  test.each(["no", "adi", "tur", "tertip", "baslik", "name", "description", "id", "kod", "numara"])("test_aday_anahtar_kumelerinde_cipak_ya_da_genel_ad_yok %s", (genel) => {
    const kumeler = Object.entries(modul).filter(([ad]) => ad.endsWith("_ANAHTARLARI") || ad === "LISTE_ANAHTARI");
    expect(kumeler.length).toBeGreaterThan(0); // sabitler bulundu
    for (const [, kume] of kumeler) {
      expect(typeof kume === "string" ? [kume] : kume).not.toContain(genel);
    }
    expect("TUR_AD_ANAHTARLARI" in modul).toBe(false);
  });

  test("test_cipak_adi_ve_tur_anahtarlari_okunmaz", async () => {
    const govde = { mevzuatId: "m1", mevzuatNo: "6698", adi: "Başka Alan", tur: "KANUN", tertip: "5" };
    const hat = hatYap(arama([govde, { ...govde, mevzuatId: "m2", mevzuatAdi: "Sentetik Kanun" }]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[]; // ilkinde ad yok: atlanır
    expect(sonuc.ogeler).toHaveLength(1);
    expect(o!.kimlik).toBe("bedesten_mevzuat:m2");
    expect([o!.ad, o!.tur, o!.tertip, o!.tr_uri]).toEqual(["Sentetik Kanun", "", null, null]); // çıplak `tur` ve `tertip` yok sayılır
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_cipak_baslik_anahtari_okunmaz", async () => {
    const hat = hatYap(agac({ maddeId: "m1", maddeNo: "1", baslik: "Başka Alan", children: [] }));
    expect(((await maddeAgaci(hat.istemci, { mevzuat_id: "1" })).ogeler[0] as Govde).baslik).toBe("");
  });

  // Kaynağın verdiği anahtar adları tabloda aranmaz (sabit anahtar okuma); yine de prototip anahtarları değer sayılmaz.
  test.each(["constructor", "__proto__", "toString", "hasOwnProperty"])("kaynak satırındaki prototip anahtarı %s numara/ad/tür sayılmaz", async (anahtar) => {
    const ham = JSON.parse(`{"mevzuatId": "m1", "mevzuatNo": "6698", "mevzuatAdi": "Sentetik Kanun", ${JSON.stringify(anahtar)}: "KANUN"}`);
    const hat = hatYap(arama([ham]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.tur, o!.tr_uri]).toEqual(["", null]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });
});

// --- aday anahtarlar: boş metin "yok" sayılır, çelişen adaylar okunamamış sayılır -----------------------------------------------

describe("aday anahtarlar", () => {
  test("test_bos_metin_adaylari_atlanir_sonraki_dolu_aday_kullanilir", async () => {
    const hat = hatYap(arama([oge({ mevzuatAdi: "  ", mevzuatAd: "Sentetik Ad", mevzuatTur: "", mevzuatTuru: "KANUN", mevzuatNo: "", kanunNo: "6698" })], 1));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.ad, o!.tur, o!.mevzuat_no]).toEqual(["Sentetik Ad", "KANUN", "6698"]);
    adresVar(o, "tr://kanun/6698");
  });

  test.each<[Govde, boolean]>([
    [{ mevzuatNo: "6698", kanunNo: "1234" }, true], // numara çelişir: hangisi doğru bilinmez
    [{ mevzuatNo: "6698", kanunNo: ["6698"] }, true], // biri okunamıyor
    [{ mevzuatAdi: "Sentetik Kanun", mevzuatAd: "Başka Ad" }, true],
    [{ mevzuatAdi: "Sentetik Kanun", mevzuatAd: "  Sentetik\tKanun " }, false], // temizlenince aynı
  ])("test_celisen_adaylar_okunamamis_sayilir %j → atlanır=%j", async (alanlar, atlanir) => {
    const hat = hatYap(arama([oge(alanlar)]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.ogeler.length === 0).toBe(atlanir);
    expect(sonuc.uyarilar).toEqual(atlanir ? ["ayristirma_kaymasi_olasi"] : []);
  });

  test("test_celisen_tur_adaylari_kanun_sayilmaz_oge_kalir", async () => {
    const hat = hatYap(arama([oge({ mevzuatTur: "KANUN", mevzuatTuru: "YONETMELIK" })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.tur, o!.tr_uri]).toEqual(["", null]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });
});

// --- Kanun numarası normalleştirme -------------------------------------------------------------------------------------------

describe("Kanun numarası", () => {
  test.each<[string | number, string]>([
    ["06698", "6698"],
    ["006698", "6698"],
    ["6698", "6698"],
    [" 06698 ", "6698"],
    ["10", "10"],
    ["100", "100"],
    [6698, "6698"],
  ])("test_kanun_numarasinin_basindaki_sifirlar_atilir_kunye_ve_adres_ayni_numarayi_tasir %j → %s", async (ham, numara) => {
    const hat = hatYap(arama([oge({ mevzuatNo: ham })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect(o!.mevzuat_no).toBe(numara);
    adresVar(o, `tr://kanun/${numara}`);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test.each(["0", "00", "0000"])("test_yalniz_sifirlardan_olusan_kanun_numarasi_adres_uretmez_oge_kalir %j", async (ham) => {
    const hat = hatYap(arama([oge({ mevzuatNo: ham })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual([ham, "KANUN", null]); // numara kaynaktaki hâliyle kalır
    expect(sonuc.uyarilar).toEqual(["tr_uri_uretilemedi"]);
  });

  test.each(["6698/A", "66 98", "6698a", "٦٦٩٨", "-6698", "6698.0"])("test_rakam_dizisi_olmayan_kanun_numarasi_adres_uretmez_oge_kalir %j", async (ham) => {
    const hat = hatYap(arama([oge({ mevzuatNo: ham })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect(o!.tr_uri).toBeNull();
    expect(sonuc.uyarilar).toEqual(["tr_uri_uretilemedi"]);
  });

  test.each(["1".repeat(10), "9".repeat(30), `0${"1".repeat(10)}`, "7".repeat(64)])(
    "test_cok_haneli_kanun_numarasi_adres_uretmez_oge_kalir %j (sınırsız rakam dizisi tr://kanun/<sayi> adresine dönüşmez: KANUN_NO_AZAMI_HANE)",
    async (ham) => {
      const hat = hatYap(arama([oge({ mevzuatNo: ham })]));
      const sonuc = await mevzuatAra(hat.istemci, {});
      const [o] = sonuc.ogeler as Govde[];
      expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual([ham, "KANUN", null]); // numara kaynaktaki hâliyle kalır
      expect(sonuc.uyarilar).toEqual(["tr_uri_uretilemedi"]);
    },
  );

  test.each(["1".repeat(9), `0${"1".repeat(9)}`, `000000${"6698"}`])("test_azami_hanedeki_kanun_numarasi_adres_uretir %j", async (ham) => {
    const hat = hatYap(arama([oge({ mevzuatNo: ham })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    const beklenen = ham.replace(/^0+/, "");
    expect(o!.mevzuat_no).toBe(beklenen);
    adresVar(o, `tr://kanun/${beklenen}`);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test.each([
    [5, "tr://kanun/6698", false],
    [4, "tr://kanun/6698", false],
    ["5", "tr://kanun/6698", false],
    [3, null, false], // 1960 öncesi seri: tr_uri yok ama uyarı da yok (beklenen durum)
    ["3", null, false],
    [2, null, false],
    [1, null, false],
    [6, null, true], // Düstur'da böyle bir tertip yok: tanınmıyor
    [35, null, true],
    [0, null, true],
    ["", null, true],
    ["x", null, true],
    [" 5 ", "tr://kanun/6698", false], // adaptör tertibi kırpar
    [null, null, true],
    [YOK, null, true], // alan hiç yok (Bedesten biçimi değişmiş olabilir)
  ])("test_kanun_serisi_korumasi_tr_uri_yalniz_tertip_4_ya_da_5 %j", async (tertip, trUri, uyariVar) => {
    // Görev 12b ek 1: tertip 3 (1960 öncesi seri: aynı numara başka kanun) ve bilinmeyen tertipte `tr_uri` üretilmez; künye kalır.
    // 12b inceleme I-1: tertip BİLİNMİYORSA (yok/boş/okunamayan/tanınmayan) `tertip_bilinmiyor` uyarısı yazılır; eski seri (1–3) sessizdir. `tr_uri_uretilemedi` bu durumda kullanılmaz.
    const hat = hatYap(arama([oge({ mevzuatTertip: tertip })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual(["6698", "KANUN", trUri]);
    expect(sonuc.uyarilar).not.toContain("tr_uri_uretilemedi");
    expect(sonuc.uyarilar.includes("tertip_bilinmiyor")).toBe(uyariVar);
  });

  // Koordinatör eki (c355279 sonrası): `tertip_bilinmiyor` kanarya sınıflandırmasında KAYMA uyarısıdır. Bedesten'in manifest kanaryası içtihat `ara`'sıdır (mevzuat kolu için ayrı kanarya yok:
  // `kanarya-sonucu.ts` B-M2 notu); bu test mevzuat kolunun çıktısı bir kanaryaya girerse (ör. ayrı kanarya eklenirse) tertipsiz Kanun künyesinin sessiz geçmeyeceğini sabitler.
  test.each([
    ["tertip alanı yok (Bedesten biçimi değişmiş olabilir)", YOK, true],
    ["tertip okunamıyor", "x", true],
    ["Düstur'da olmayan tertip", "9", true],
    ["güncel seri (5)", "5", false],
  ])("kanarya sınıflandırması: Kanun künyesinde tertip bilinmiyorsa kayma uyarısı bozuk yapar: %s", async (_ad, tertip, bozukMu) => {
    const hat = hatYap(arama([oge({ mevzuatTertip: tertip })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.uyarilar.includes("tertip_bilinmiyor")).toBe(bozukMu);
    const { sonuc: kanarya, neden } = kanaryaSonucuNedenli("bedesten", 1, { tamam: true, veri: sonuc }, 0);
    expect([kanarya.durum, neden]).toEqual(bozukMu ? ["bozuk", "kayma_uyarisi"] : ["saglikli", null]);
  });

  test("tertip_bilinmiyor uyarısı yalnız Kanun türü künyesinde yazılır (KHK/CBK/yönetmelik/tebliğde tertip beklenmez) ve kayıtlı bir uyarıdır", async () => {
    const turler = ["KHK", "CUMHURBASKANLIGI_KARARNAMESI", "YONETMELIK", "TEBLIGLER"];
    const hat = hatYap(arama(turler.map((tur, i) => oge({ mevzuatId: `m${i}`, mevzuatNo: `${100 + i}`, mevzuatTur: tur, mevzuatTertip: YOK }))));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.ogeler).toHaveLength(4);
    expect(sonuc.uyarilar).not.toContain("tertip_bilinmiyor");
    // Kanun + tertipsiz: bir kez (tekrarsız) yazılır ve uyarı kaydındadır
    const kanunlar = hatYap(arama([oge({ mevzuatId: "a", mevzuatTertip: YOK }), oge({ mevzuatId: "b", mevzuatNo: "6100", mevzuatTertip: YOK })]));
    const s2 = await mevzuatAra(kanunlar.istemci, {});
    expect(s2.uyarilar.filter((u) => u === "tertip_bilinmiyor")).toHaveLength(1);
    expect(BILINEN_UYARILAR as readonly string[]).toContain("tertip_bilinmiyor");
  });

  test.each(["KHK", "CUMHURBASKANLIGI_KARARNAMESI", "KANUN HÜKMÜNDE KARARNAME"])("test_kanun_serisi_korumasi_khk_cbk_tertip_5_olsa_da_adres_yok %j", async (tur) => {
    const hat = hatYap(arama([oge({ mevzuatTur: tur, mevzuatTertip: 5 })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect(o!.tr_uri).toBeNull();
  });

  // F5. ÖLÇÜLDÜ (2026-12-22, canlı; 168 mülga kayıt): türler `MULGA` (124), `MULGA_KHK` (21), `MULGA_CBK` (23); aralarında yinelenen numara yok. 818, 765 ve 743'ün tertibi 3'tür.
  test.each([
    ["MULGA", 3],
    ["MULGA", 5],
    ["MULGA", YOK],
    ["MULGA_KHK", 5],
    ["MULGA_CBK", 5],
    [{ id: 5, name: "MULGA", description: "Mülga Mevzuat" }, 3],
  ])("test_mulga_kunye_tr_mulga_adresi_tasir_tertibe_bakilmaz_uyarisiz %j tertip %j", async (tur, tertip) => {
    const hat = hatYap(arama([oge({ mevzuatNo: 818, mevzuatTur: tur, mevzuatTertip: tertip })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual(["818", typeof tur === "string" ? tur : tur.name, "tr://mulga/818"]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_mulga_numarasi_normallesir_uretilemeyen_adres_uyari_verir", async () => {
    const hat = hatYap(arama([oge({ mevzuatNo: "0818", mevzuatTur: "MULGA" }), oge({ mevzuatId: "m2", mevzuatNo: "818/A", mevzuatTur: "MULGA" })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => [o.mevzuat_no, o.tr_uri])).toEqual([
      ["818", "tr://mulga/818"],
      ["818/A", null],
    ]);
    expect(sonuc.uyarilar).toEqual(["tr_uri_uretilemedi"]);
  });

  test("test_ayni_numarali_kanun_ve_mulga_kaydi_ayri_adres_tasir (506: yürürlükteki kanun ile kaldırılmış hükümleri iki ayrı kayıttır)", async () => {
    const hat = hatYap(arama([oge({ mevzuatNo: 506 }), oge({ mevzuatId: "m2", mevzuatNo: 506, mevzuatTur: "MULGA" }), oge({ mevzuatId: "m3", mevzuatNo: 506, mevzuatTur: "CB_KARAR" })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => o.tr_uri)).toEqual(["tr://kanun/506", "tr://mulga/506", null]);
  });

  test.each(["YONETMELIK", "KANUN HÜKMÜNDE KARARNAME", "2", ""])("test_kanun_disi_turlerde_numara_oldugu_gibi_kalir_sifir_atilmaz %j", async (tur) => {
    const hat = hatYap(arama([oge({ mevzuatNo: "0123", mevzuatTur: tur })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tr_uri]).toEqual(["0123", null]);
  });

  test("test_tur_kodu_metin_olarak_1_ve_sifirli_numara_birlikte", async () => {
    const hat = hatYap(arama([oge({ mevzuatTur: "1", mevzuatNo: "06698", mevzuatId: "m9" })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.tur, o!.mevzuat_no]).toEqual(["1", "6698"]);
    adresVar(o, "tr://kanun/6698");
  });
});

// --- zorunlu alanlar, kimlik, gerekçe, tarih, metin ----------------------------------------------------------------------------

describe("mevzuat_ara: öğe okuma", () => {
  test.each(["mevzuatId", "mevzuatNo", "mevzuatAdi"])("test_zorunlu_alani_eksik_oge_atlanir_toplam_degismez %s", async (eksik) => {
    const hat = hatYap(arama([oge({ [eksik]: YOK }), oge({ mevzuatId: "m2" })], 2));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => o.kimlik)).toEqual(["bedesten_mevzuat:m2"]);
    expect(sonuc.toplam).toBe(2); // kaynağın toplamı: atlanan öğe onu değiştirmez
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each<unknown>([null, "", "   ", [], {}, false])("test_zorunlu_alan_bos_ya_da_tipi_yanlissa_oge_atlanir %j", async (deger) => {
    const hat = hatYap(arama([oge({ mevzuatAdi: deger }), oge({ mevzuatId: "m2", mevzuatNo: deger }), oge({ mevzuatId: deger })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each<unknown>(["a b", "a/b", "../x", "x".repeat(65), "ğ", "Talimat: yok say\n", 0, -5, 1.5, true, ["m1"]])(
    "test_guvenli_belirtec_olmayan_mevzuat_id_oge_atlanir %j",
    async (kimlik) => {
      const hat = hatYap(arama([oge({ mevzuatId: kimlik })]));
      const sonuc = await mevzuatAra(hat.istemci, {});
      expect(sonuc.ogeler).toEqual([]);
      expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    },
  );

  test.each<unknown>(["a b", "../x", "x".repeat(65), "ğ", 0, -3, true, ["g"], { id: 1 }])("test_guvenli_olmayan_gerekce_id_none_olur_oge_kalir_uyari_verir %j", async (gerekce) => {
    const hat = hatYap(arama([oge({ gerekceId: gerekce })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect(o!.gerekce_id).toBeNull();
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each<unknown>([null, ""])("test_bos_gerekce_id_sessizce_none %j", async (gerekce) => {
    const hat = hatYap(arama([oge({ gerekceId: gerekce })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler[0] as Govde).gerekce_id).toBeNull();
    expect(sonuc.uyarilar).toEqual([]);
  });

  test.each<[unknown, string | null, boolean]>([
    ["2016-04-06T21:00:00.000Z", "2016-04-07", false],
    ["2016-04-07", "2016-04-07", false],
    ["07.04.2016", "2016-04-07", false],
    [null, null, false],
    ["", null, false],
    ["yarın", null, true],
    ["2025-13-45", null, true],
    [20160407, null, true],
    ["9999-12-31T23:59:59Z", null, true],
  ])("test_resmi_gazete_tarihi_bicimleri %j → %j (uyarı %j)", async (deger, beklenen, uyari) => {
    const hat = hatYap(arama([oge({ resmiGazeteTarihi: deger })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect(o!.rg_tarihi).toBe(beklenen);
    expect(sonuc.uyarilar).toEqual(uyari ? ["ayristirma_kaymasi_olasi"] : []);
  });

  test.each(["0999-01-01", "0001-01-01", "01.01.0500", "0999-06-15T12:00:00Z"])(
    "test_rg_tarihi_yil_1000_alti_isci_semasi %j: Python künyeyi kurar, kapı yanıtı isci_semasi diye reddederdi; ZodError/ic_hata değil, aramanın tamamı ayristirma/isci_semasi olur",
    async (deger) => {
      const hat = hatYap(arama([oge({ resmiGazeteTarihi: deger })]));
      expect(await sebepAyrinti(mevzuatAra(hat.istemci, {}))).toEqual(["ayristirma", "isci_semasi"]);
      expect(hat.istekler).toHaveLength(1);
    },
  );

  test("test_rg_tarihi_yil_1000_alti_gecerli_ilk_ogeyi_de_dusurur: ilk öğe geçerli, ikincisi 0999 → arama bütünüyle isci_semasi (kısmi sonuç yok)", async () => {
    const hat = hatYap(arama([oge(), oge({ mevzuatId: "m2", resmiGazeteTarihi: "0999-01-01" })]));
    expect(await sebepAyrinti(mevzuatAra(hat.istemci, {}))).toEqual(["ayristirma", "isci_semasi"]);
  });

  test.each<Govde>([
    { resmiGazeteTarihi: "0999-01-01", rgTarihi: "2016-04-07" },
    { resmiGazeteTarihi: "2016-04-07", rgTarihi: "0999-01-01" },
  ])("test_rg_tarihi_yil_1000_alti_celisen_adaylar_oge_kalir %j: aday dizgeleri Python tarihleri gibi karşılaştırılır; çelişki → null + uyarı, künyeye 0999 yazılmaz", async (alanlar) => {
    const hat = hatYap(arama([oge(alanlar)]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.rg_tarihi, o!.mevzuat_no]).toEqual([null, "6698"]);
    adresVar(o, "tr://kanun/6698");
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_rg_tarihi_yil_1000_alti_ayni_degeri_soyleyen_adaylar_isci_semasi: iki aday da 0999-01-01 (biçimler farklı) → tutarlı → künyeye yazılır → isci_semasi", async () => {
    const hat = hatYap(arama([oge({ resmiGazeteTarihi: "0999-01-01", rgTarihi: "01.01.0999" })]));
    expect(await sebepAyrinti(mevzuatAra(hat.istemci, {}))).toEqual(["ayristirma", "isci_semasi"]);
  });

  test("test_rg_tarihi_yil_1000_ve_ustu_sinir: 1000-01-01 künye şemasında geçerlidir", async () => {
    const hat = hatYap(arama([oge({ resmiGazeteTarihi: "1000-01-01" })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect(o!.rg_tarihi).toBe("1000-01-01");
  });

  test.each<[Govde, string | null, string | null, boolean]>([
    // aday anahtarlar: yalnız ikincisi dolu
    [{ rgTarihi: "2016-04-07", rgSayisi: 29677 }, "2016-04-07", "29677", false],
    // iki aday aynı değeri söylüyor (biçimler farklı olabilir): tutarlı
    [{ resmiGazeteTarihi: "2016-04-06T21:00:00.000Z", rgTarihi: "07.04.2016", resmiGazeteSayisi: 29677, rgSayisi: "29677" }, "2016-04-07", "29677", false],
    // biri null/boş: "yok" sayılır, kalan aday kullanılır
    [{ resmiGazeteTarihi: null, rgTarihi: "2016-04-07", resmiGazeteSayisi: "  ", rgSayisi: 29677 }, "2016-04-07", "29677", false],
    // adaylar çelişiyor: hangisinin doğru olduğu bilinemez, ilk dolu aday KAZANMAZ
    [{ resmiGazeteTarihi: "2016-04-07", rgTarihi: "2016-04-08" }, null, null, true],
    [{ resmiGazeteSayisi: 29677, rgSayisi: 29678 }, null, null, true],
    // biri okunamıyor: yine tutarsız
    [{ resmiGazeteTarihi: "2016-04-07", rgTarihi: "yarın" }, null, null, true],
    [{ resmiGazeteSayisi: 29677, rgSayisi: ["29677"] }, null, null, true],
    // tek aday dolu ama okunamıyor: önceki davranış (uyarı)
    [{ rgTarihi: "yarın", rgSayisi: ["x"] }, null, null, true],
  ])("test_rg_tarihi_ve_sayisi_adaylari_tutarli_okunur_celisirse_uretilmez %j", async (alanlar, tarih, sayi, uyari) => {
    const hat = hatYap(arama([oge(alanlar)]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    const [o] = sonuc.ogeler as Govde[];
    expect([o!.rg_tarihi, o!.rg_sayisi]).toEqual([tarih, sayi]);
    expect(sonuc.uyarilar).toEqual(uyari ? ["ayristirma_kaymasi_olasi"] : []);
  });

  test("test_celisen_rg_adaylari_ogeyi_atmaz_ve_diger_alanlari_bozmaz", async () => {
    const hat = hatYap(arama([oge({ resmiGazeteTarihi: "2016-04-07", rgTarihi: "2016-04-08", mevzuatTertip: 5 })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tertip, o!.rg_tarihi]).toEqual(["6698", "5", null]);
  });

  test("test_okunamayan_tur_bos_metin_olur_oge_kalir_uyari_verir", async () => {
    const hat = hatYap(arama([oge({ mevzuatTur: YOK }), oge({ mevzuatId: "m2", mevzuatTur: ["KANUN"] })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => [o.tur, o.tr_uri])).toEqual([
      ["", null],
      ["", null],
    ]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_serbest_metin_alanlari_denetim_karakterlerinden_arindirilir", async () => {
    const hat = hatYap(arama([oge({ mevzuatAdi: "Sentetik\n\tKanun\u0000  Adı", mevzuatTertip: "5\n", resmiGazeteSayisi: " 29677 \t(Mükerrer)" })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.ad, o!.tertip, o!.rg_sayisi]).toEqual(["Sentetik Kanun Adı", "5", "29677 (Mükerrer)"]);
  });

  test("test_asiri_uzun_ad_kirpilir_asiri_uzun_numara_oge_atlanir", async () => {
    const hat = hatYap(arama([oge({ mevzuatAdi: "a".repeat(5000) }), oge({ mevzuatId: "m2", mevzuatNo: "9".repeat(65) })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => o.ad.length)).toEqual([AD_AZAMI_KARAKTER]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("numara sınırı kod noktası sayar (vekil çiftli karakterler 2 kod birimi, 1 kod noktası)", async () => {
    const sinirda = "😀".repeat(64); // 64 kod noktası = 128 kod birimi
    const asan = "😀".repeat(65); // 65 kod noktası = 130 kod birimi
    const hat = hatYap(arama([oge({ mevzuatTertip: sinirda }), oge({ mevzuatId: "m2", mevzuatTertip: asan })]));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect((sonuc.ogeler as Govde[]).map((o) => o.tertip)).toEqual([sinirda, null]);
    // `ayristirma_kaymasi_olasi`: aşan tertip okunamadı. `tertip_bilinmiyor` (12b I-1): Kanun künyesinde tertip Düstur'un 1–5 tertibi değil (ikisinde de).
    expect(sonuc.uyarilar).toEqual(["tertip_bilinmiyor", "ayristirma_kaymasi_olasi"]);
  });

  test("test_liste_ogesi_nesne_degilse_atlanir", async () => {
    const hat = hatYap(arama([oge(), null, "metin", 5, []], 5));
    const sonuc = await mevzuatAra(hat.istemci, {});
    expect(sonuc.ogeler).toHaveLength(1);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_bos_sonuc_toplam_sifir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama_bos.json")));
    const sonuc = await mevzuatAra(hat.istemci, { phrase: "olmayan" });
    expect(sonuc).toEqual({ ogeler: [], toplam: 0, uyarilar: [] });
  });

  test("test_liste_yok_toplam_sifir_bos_sonuctur", async () => {
    const hat = hatYap(jsonYanit({ data: { total: 0 }, metadata: BASARI }));
    expect((await mevzuatAra(hat.istemci, {})).toplam).toBe(0);
  });

  test.each<Govde>([
    { mevzuatList: "x", total: 1 },
    { mevzuatList: [], total: "0" },
    { mevzuatList: [], total: -1 },
    { mevzuatList: [], total: true },
    { mevzuatList: [] },
    { total: 2 },
    { mevzuatList: {}, total: 0 },
  ])("test_bozuk_data_ayristirma_kaymasi %j", async (data) => {
    const hat = hatYap(jsonYanit({ data, metadata: BASARI }));
    expect((await hataAl(mevzuatAra(hat.istemci, {}))).sebep).toBe("ayristirma_kaymasi");
  });

  test.each<Govde>([{ data: null }, { metadata: BASARI }, { data: [] }, { data: [1] }])("test_data_yoksa_ya_nesne_degilse_ayristirma %j", async (govde) => {
    const hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(mevzuatAra(hat.istemci, {}))).toEqual(["ayristirma", "data_yok"]);
  });

  test("test_kaynak_hatasi_oldugu_gibi_yukselir_ve_adaptor_denemez", async () => {
    const hat = hatYap(new Response("çok hızlı", { status: 429, headers: { "retry-after": "7" } }));
    expect((await hataAl(mevzuatAra(hat.istemci, {}))).sebep).toBe("hiz_siniri");
    expect(hat.istekler).toHaveLength(1);
  });
});

// --- madde_agaci ---------------------------------------------------------------------------------------------------------------

describe("madde_agaci", () => {
  test("test_madde_agaci_istegi", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_agaci.json")));
    await maddeAgaci(hat.istemci, { mevzuat_id: "104383" });
    const istek = hat.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", AGAC_URL]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(hat.govde).toEqual({ data: { mevzuatId: "104383" }, applicationName: "UyapMevzuat" });
  });

  test("test_bolum_dugumu_madde_no_none", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_agaci.json")));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "104383" });
    expect(sonuc.ogeler.every((d) => d.tip === "madde_dugumu")).toBe(true);
    expect(sonuc.toplam).toBe(3); // üst düzey düğüm sayısı
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]); // fixture ölçümden öncedir: hiçbir düğümünde tarih yok
    const [bolum1, bolum2, madde9] = sonuc.ogeler as Govde[];
    expect([bolum1!.madde_id, bolum1!.madde_no, bolum1!.baslik]).toEqual(["sentetik-bolum-1", null, "BİRİNCİ BÖLÜM - Amaç ve Kapsam"]);
    expect((bolum1!.cocuklar as Govde[]).map((c) => [c.madde_id, c.madde_no, c.baslik, c.cocuklar])).toEqual([
      ["sentetik-madde-1", "1", "Amaç", []],
      ["sentetik-madde-2", "2", "Kapsam", []],
    ]);
    expect(bolum2!.cocuklar).toHaveLength(1);
    const ayirim = bolum2!.cocuklar[0] as Govde;
    expect([ayirim.madde_no, ayirim.baslik]).toEqual([null, "Birinci Ayırım"]);
    expect((ayirim.cocuklar as Govde[]).map((c) => [c.madde_id, c.madde_no])).toEqual([
      ["sentetik-madde-3", "3"],
      ["sentetik-madde-3a", "3/A"],
    ]);
    expect([madde9!.madde_no, madde9!.cocuklar]).toEqual(["9", []]);
    expect([bolum1!.tip, bolum1!.validity_signal]).toEqual(["madde_dugumu", null]);
  });

  test("test_agac_veri_dogrudan_liste_olarak_da_gelebilir", async () => {
    const govde = fixture("sentetik_mevzuat_agaci.json");
    govde.data = govde.data.children;
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "104383" });
    expect(sonuc.toplam).toBe(3);
    expect((sonuc.ogeler[0] as Govde).madde_no).toBeNull();
  });

  test("test_bos_agac_toplam_sifir", async () => {
    const hat = hatYap(agac());
    expect(await maddeAgaci(hat.istemci, { mevzuat_id: "1" })).toEqual({ ogeler: [], toplam: 0, uyarilar: [], guncelleme_tarihi: AGAC_TARIHI.slice(0, 10) }); // kökün tarihi düğüm olmasa da verilir
  });

  test.each<[unknown, string | null, boolean]>([
    ["5", "5", false],
    [5, "5", false],
    ["5/A", "5/A", false],
    [null, null, false],
    ["", null, false],
    ["  ", null, false],
    [0, null, true],
    [-2, null, true],
    [true, null, true],
    [1.5, null, true],
    [["5"], null, true],
    ["9".repeat(65), null, true],
  ])("test_madde_no_bicimleri %j → %j (uyarı %j)", async (maddeNo, beklenen, uyari) => {
    const hat = hatYap(agac(dugum("m1", maddeNo)));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    expect((sonuc.ogeler[0] as Govde).madde_no).toBe(beklenen);
    expect(sonuc.uyarilar).toEqual(uyari ? ["ayristirma_kaymasi_olasi"] : []);
  });

  test.each<unknown>([null, "", 5, ["x"]])("test_baslik_yoksa_bos_metin_olur_dugum_kalir %j", async (baslik) => {
    const hat = hatYap(agac(dugum("m1", "1", baslik)));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    expect((sonuc.ogeler[0] as Govde).baslik).toBe("");
  });

  test("test_baslik_temizlenir", async () => {
    const hat = hatYap(agac({ maddeId: "m1", maddeNo: "1", maddeBaslik: "Genel\n\tilkeler\u0000  (kısa)", children: [] }));
    expect(((await maddeAgaci(hat.istemci, { mevzuat_id: "1" })).ogeler[0] as Govde).baslik).toBe("Genel ilkeler (kısa)");
  });

  test.each<unknown>([YOK, null, "", "a b", "../x", "x".repeat(65), 0, true, ["m"]])("test_kimligi_olmayan_ya_da_guvensiz_dugum_alt_agaciyla_atlanir %j", async (maddeId) => {
    const bozuk = dugum("m1", "1", "Başlık", [dugum("alt", "2")]);
    if (maddeId === YOK) delete bozuk.maddeId;
    else bozuk.maddeId = maddeId;
    const hat = hatYap(agac(bozuk, dugum("iyi", "3")));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    expect((sonuc.ogeler as Govde[]).map((d) => d.madde_id)).toEqual(["iyi"]);
    expect(sonuc.toplam).toBe(1);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_sayisal_madde_id_okunur", async () => {
    const hat = hatYap(agac(dugum(4521, 7)));
    expect(((await maddeAgaci(hat.istemci, { mevzuat_id: "1" })).ogeler[0] as Govde).madde_id).toBe("4521");
  });

  test("test_dugum_listesi_nesne_degilse_atlanir_cocuklar_liste_degilse_bos", async () => {
    const hat = hatYap(agac("x", 5, null, dugum("m1", "1", "Başlık", "x"), dugum("m2", "2", "Başlık", [null, dugum("m3", "3")])));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    const ogeler = sonuc.ogeler as Govde[];
    expect(ogeler.map((d) => d.madde_id)).toEqual(["m1", "m2"]);
    expect(ogeler[0]!.cocuklar).toEqual([]);
    expect((ogeler[1]!.cocuklar as Govde[]).map((c) => c.madde_id)).toEqual(["m3"]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each<Govde>([{ mevzuatId: "1" }, { children: "x" }, { children: {} }, {}])("test_agac_kok_listesi_yoksa_ayristirma_kaymasi %j", async (data) => {
    const hat = hatYap(jsonYanit({ data, metadata: BASARI }));
    expect((await hataAl(maddeAgaci(hat.istemci, { mevzuat_id: "1" }))).sebep).toBe("ayristirma_kaymasi");
  });

  function zincir(derinlik: number): Govde {
    let d = dugum(`d${derinlik}`, String(derinlik));
    for (let i = derinlik - 1; i >= 1; i -= 1) d = dugum(`d${i}`, String(i), "Başlık", [d]);
    return d;
  }

  test("test_agac_derinlik_siniri", async () => {
    expect(AGAC_AZAMI_DERINLIK).toBe(50);
    let hat = hatYap(agac(zincir(50)));
    const sonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    let derinlik = 1;
    let d = sonuc.ogeler[0] as Govde;
    while (d.cocuklar.length > 0) {
      d = d.cocuklar[0];
      derinlik += 1;
    }
    expect(derinlik).toBe(50);

    hat = hatYap(agac(zincir(51)));
    expect(await sebepAyrinti(maddeAgaci(hat.istemci, { mevzuat_id: "1" }))).toEqual(["ayristirma", "madde_agaci_cok_derin"]);
  });

  test("test_agac_dugum_sayisi_siniri", async () => {
    expect(AGAC_AZAMI_DUGUM).toBe(10_000);
    const sinir = Array.from({ length: 10_000 }, (_, i) => ({ maddeId: `m${i}`, maddeNo: String(i), maddeBaslik: "b", children: [] }));
    let hat = hatYap(agac(...sinir));
    expect((await maddeAgaci(hat.istemci, { mevzuat_id: "1" })).toplam).toBe(10_000);

    hat = hatYap(agac(...sinir, dugum("fazla")));
    expect(await sebepAyrinti(maddeAgaci(hat.istemci, { mevzuat_id: "1" }))).toEqual(["ayristirma", "madde_agaci_cok_buyuk"]);
  });

  test("test_agac_dugum_siniri_atlanan_ve_cocuk_dugumleri_de_sayar", async () => {
    const cop = new Array(10_001).fill(null); // nesne olmayan öğeler de ziyaret edilir
    const hat = hatYap(agac(dugum("m1", "1", "Başlık", cop)));
    expect((await hataAl(maddeAgaci(hat.istemci, { mevzuat_id: "1" }))).ayrinti).toBe("madde_agaci_cok_buyuk");
  });

  test("test_madde_agaci_fmte_ayristirma", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_fmte.json")));
    expect(await sebepAyrinti(maddeAgaci(hat.istemci, { mevzuat_id: "104383" }))).toEqual(["ayristirma", "Kayıt sayısı 20'den fazla olamaz"]);
  });
});

// --- madde_agaci: yalnız güncel baskı (ölçülen düğüm biçimi; docs/olcum/2026-12-22-bedesten-madde-agaci.md) ----------------------------

/** 213'ün ölçülen kesiti: m.116 üç, m.344 beş kez (m.116'da en yenisi ortada ve en büyük kimlik değil). */
const OLCULEN_AGAC = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "olculen", "bedesten-madde-agaci.json"), "utf-8")) as { guncel: Record<string, string>; yanit: Govde };
const KOK_TARIHI = OLCULEN_AGAC.yanit.data.guncellemeTarihi as string;

/** Ölçülen düğüm: on bir alanın tamamı. `no: null` bölümdür. */
function tamDugum(no: unknown, maddeId: string, tarih: unknown, cocuklar: Govde[] = []): Govde {
  const baslik = no === null ? "BÖLÜM" : `Madde No: ${no} - Başlık`;
  return { children: cocuklar, maddeId, maddeNo: no, title: "Başlık", description: null, maddeBaslik: baslik, gerekceId: null, guncellemeTarihi: tarih, parentMaddeId: "1277987", mevzuatId: "103006", content: null };
}

/** Kök de aynı alanları taşır; tarihi ağacın son baskısınınkidir. */
const tamAgac = (kokTarihi: unknown, ...dugumler: Govde[]): Response => jsonYanit({ data: tamDugum(null, "1277987", kokTarihi, dugumler), metadata: BASARI });

/** Ağaçtaki düğümler, belge sırasıyla: `<madde_no ya da §>:<madde_id>`. */
const duz = (ogeler: Govde[]): string[] => ogeler.flatMap((d) => [`${d.madde_no ?? "§"}:${d.madde_id}`, ...duz(d.cocuklar)]);

async function agacOku(yanit: Response): Promise<{ dugumler: string[]; toplam: number; uyarilar: string[] }> {
  const s = await maddeAgaci(hatYap(yanit).istemci, { mevzuat_id: "103006" });
  return { dugumler: duz(s.ogeler as Govde[]), toplam: s.toplam, uyarilar: s.uyarilar };
}

// Kökün tarihi, kaynağın metni son yazdığı andır (ÖLÇÜLDÜ: 6698'de kaydın kendi yazımından 36 saniye sonra; saat dilimi gerçekten UTC).
describe("madde_agaci: kaynağın metni son yazdığı gün (F7)", () => {
  const kokten = async (kokTarihi: unknown, ...dugumler: Govde[]) => maddeAgaci(hatYap(tamAgac(kokTarihi, ...dugumler)).istemci, { mevzuat_id: "1" });

  test.each<[string, string, string]>([
    ["20237 (KKY)", "2025-05-13T06:52:30.000+00:00", "2025-05-13"],
    ["200713012 (CB yönetmeliği)", "2026-05-07T08:17:10.000+00:00", "2026-05-07"],
    ["11679 (KKY, gece yüklenmiş)", "2023-03-02T22:31:09.000+00:00", "2023-03-02"], // İstanbul'da 3 Mart 01:31: gün UTC'dir, erken gün «o günden sonrası» aramasında gün atlatmaz
    ["dilimli yazım", "2026-07-01T02:59:59.000+03:00", "2026-06-30"],
  ])("%s: kök %s → %s", async (_ad, kok, gun) => {
    const s = await kokten(kok, tamDugum(1, "m1", kok));
    expect(s.guncelleme_tarihi).toBe(gun);
    expect(s.uyarilar).toEqual([]);
  });

  test("ölçülen ağaç: 213'ün son baskısı 1 Temmuz 2026", async () => {
    expect((await maddeAgaci(hatYap(jsonYanit(OLCULEN_AGAC.yanit)).istemci, { mevzuat_id: "103006" })).guncelleme_tarihi).toBe("2026-07-01");
  });

  test.each<[string, unknown]>([
    ["tarih yok (24038'in boş ağacı)", null],
    ["okunamayan tarih", "dün"],
    ["takvimde var ama yıl anlamsız (boş tarihin karşılığı)", "0001-01-01T00:00:00.000+00:00"],
  ])("%s: alan yazılmaz, ağaç düşmez", async (_ad, kok) => {
    const s = await kokten(kok, tamDugum(1, "m1", "2026-07-01T06:30:31.000+00:00"));
    expect(s).not.toHaveProperty("guncelleme_tarihi");
    expect(s.toplam).toBe(1);
  });
});

describe("madde_agaci: yalnız güncel baskı", () => {
  test("ölçülen ağaç: 213 m.116 ve m.344'ün yalnız en yeni düğümü kalır; bölümler (boşalanlar dahil) durur, uyarı yok", async () => {
    const s = await agacOku(jsonYanit(OLCULEN_AGAC.yanit));
    expect(s.dugumler.filter((d) => !d.startsWith("§"))).toEqual([`116:${OLCULEN_AGAC.guncel["116"]}`, `344:${OLCULEN_AGAC.guncel["344"]}`]);
    expect(s.dugumler.filter((d) => d.startsWith("§"))).toHaveLength(3 + 3 + 5);
    expect([s.toplam, s.uyarilar]).toEqual([3, []]);
  });

  // Kimlikler tarihle ters sıralıdır: ne ilk/son sıra ne en büyük kimlik ölçüttür.
  test.each<[string, string[], string]>([
    ["tek düğüm", ["30"], "a0"],
    ["iki kez, en yenisi önde", ["30", "10"], "a0"],
    ["iki kez, en yenisi sonda", ["10", "30"], "a1"],
    ["altı kez, en yenisi ortada", ["01", "05", "30", "12", "20", "09"], "a2"],
  ])("aynı numara: %s", async (_ad, gunler, kalan) => {
    const s = await agacOku(tamAgac("2026-06-30T10:00:00.000+00:00", ...gunler.map((g, i) => tamDugum(344, `a${i}`, `2026-06-${g}T10:00:00.000+00:00`))));
    expect(s).toEqual({ dugumler: [`344:${kalan}`], toplam: 1, uyarilar: [] });
  });

  // ÖLÇÜLDÜ (22 Aralık 2026; 44 kanunun 4'ü): aynı baskıda aynı numarayı taşıyan iki düğüm. İkincisi harfli maddedir (183/A, 35/A, 165/A, 71/A) ya da metnin sonuna eklenmiş değişiklik
  // kanununun maddesi (Anayasa m.35: «Bu Kanun yayımı tarihinde yürürlüğe girer …»).
  test.each<[string, string, [number, string][], string]>([
    ["2709 Anayasa", "2025-05-12T21:33:45.000+00:00", [[16, "1281584"], [35, "1281772"], [16, "1283293"], [35, "1283303"]], "2025-05-12T21:33:45.000+00:00"],
    ["6100 HMK", "2026-07-31T11:57:35.000+00:00", [[183, "1658270"], [183, "1658276"]], "2026-07-31T11:57:37.000+00:00"],
    ["4458 Gümrük", "2026-06-02T10:24:14.000+00:00", [[35, "2770506"], [35, "2770508"], [165, "2770654"], [165, "2770656"]], "2026-06-02T10:24:15.000+00:00"],
    ["1512 Noterlik", "2023-05-10T14:46:47.000+00:00", [[71, "1664295"], [71, "1664301"]], "2023-05-10T14:47:09.000+00:00"],
  ])("aynı baskıdaki ikizlerden biri seçilmez, ikisi de verilir; yalnız eski baskı düşer: %s", async (_ad, kok, ikizler, tarih) => {
    const s = await agacOku(tamAgac(kok, tamDugum(ikizler[0]![0], "eski", "2008-01-01T00:00:00.000+00:00"), ...ikizler.map(([no, id]) => tamDugum(no, id, tarih))));
    expect(s).toEqual({ dugumler: ikizler.map(([no, id]) => `${no}:${id}`), toplam: ikizler.length, uyarilar: [] });
  });

  test("tarih an olarak karşılaştırılır: 24 saat sınırı saat dilimine bakılarak ölçülür", async () => {
    const s = await agacOku(
      tamAgac(
        "2026-07-02T00:00:00.000+00:00",
        tamDugum(1, "sinirda", "2026-07-01T03:00:00.000+03:00"), // 1 Temmuz 00:00 UTC: tam 24 saat
        tamDugum(2, "eski", "2026-07-01T02:59:59.999+03:00"), // metin olarak 1 Temmuz, an olarak 30 Haziran
        tamDugum(3, "gec", "2026-07-01T17:00:00.000+00:00"),
        tamDugum("3", "erken", "2026-07-01T09:00:00.000+00:00"), // sayı ve metin aynı numaradır; ikisi de son baskıda
      ),
    );
    expect(s).toEqual({ dugumler: ["1:sinirda", "3:gec", "3:erken"], toplam: 3, uyarilar: [] });
  });

  test.each(["2008-01-01T00:00:00.000Z", "2008-01-01T00:00:00Z", "2008-01-01T00:00:00+00:00", "2008-01-01T00:00:00.123456789+00:00"])("tarih yazımı %s okunur: eski düğüm uyarısız düşer", async (tarih) => {
    expect(await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "eski", tarih), tamDugum(1, "yeni", KOK_TARIHI)))).toEqual({ dugumler: ["1:yeni"], toplam: 1, uyarilar: [] });
  });

  // Dolu ama okunamayan tarih biçim kaymasıdır (dosyanın isteğe bağlı alan kuralı); tarihin olmaması sessizdir.
  test.each<[unknown, string[]]>([
    ["dün", ["ayristirma_kaymasi_olasi"]],
    ["2026-07-01", ["ayristirma_kaymasi_olasi"]],
    ["2026-07-01T06:30:31", ["ayristirma_kaymasi_olasi"]], // saat dilimi yok: an belirsiz
    ["2026-06-31T06:30:31.000+00:00", ["ayristirma_kaymasi_olasi"]], // takvimde yok (`Date.parse` 1 Temmuz sayardı)
    ["2026-07-01T25:00:00.000+00:00", ["ayristirma_kaymasi_olasi"]],
    [1_782_887_431_000, ["ayristirma_kaymasi_olasi"]],
    [null, []],
    ["", []],
    [YOK, []],
  ])("okunamayan tarih %j: yinelenen numaranın hiçbir düğümü düşmez (hangisinin eski olduğu bilinemez), tek başına duran kalır", async (tarih, uyarilar) => {
    const yinelenen = await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "eski", "2024-04-19T15:57:11.000+00:00"), tamDugum(1, "bozuk", tarih), tamDugum(1, "yeni", KOK_TARIHI), tamDugum(2, "iki", KOK_TARIHI)));
    expect(yinelenen).toEqual({ dugumler: ["1:eski", "1:bozuk", "1:yeni", "2:iki"], toplam: 4, uyarilar });
    const tek = await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "tek", tarih), tamDugum(2, "iki", KOK_TARIHI)));
    expect(tek).toEqual({ dugumler: ["1:tek", "2:iki"], toplam: 2, uyarilar });
  });

  // Kaynak alanın adını değiştirirse eski baskı elemesi sessizce devre dışı kalırdı.
  test.each<[unknown]>([[YOK], [null], [""]])("numaralı düğümlerin hiçbirinde tarih yoksa (%j) uyarı yazılır, düğümler kalır; numaralı düğümü olmayan ağaç sessizdir", async (tarih) => {
    expect(await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "bir", tarih), tamDugum(null, "bolum", KOK_TARIHI, [tamDugum(2, "iki", tarih)])))).toEqual({
      dugumler: ["1:bir", "§:bolum", "2:iki"],
      toplam: 2,
      uyarilar: ["ayristirma_kaymasi_olasi"],
    });
    expect((await agacOku(tamAgac(KOK_TARIHI, tamDugum(null, "bolum", tarih)))).uyarilar).toEqual([]);
  });

  test("kökün tarihinden 24 saatten çok eski düğüm son baskıda yoktur: tek de olsa, en yenisi de olsa düşer", async () => {
    const s = await agacOku(
      tamAgac(
        "2026-07-02T00:00:00.000+00:00",
        tamDugum(1, "tam-24-saat", "2026-07-01T00:00:00.000+00:00"),
        tamDugum(2, "bayat", "2026-06-30T23:59:59.999+00:00"),
        tamDugum(3, "eski", "2024-04-19T15:57:11.000+00:00"),
        tamDugum(3, "eskilerin-yenisi", "2026-05-07T08:02:37.000+00:00"),
        tamDugum(4, "kokten-yeni", "2026-07-04T00:00:00.000+00:00"),
      ),
    );
    expect(s).toEqual({ dugumler: ["1:tam-24-saat", "4:kokten-yeni"], toplam: 2, uyarilar: [] });
  });

  // Kökün tarihi tek başına ilerlemiş: kaynağın listesi boş değildir, onu biz boşaltmış olurduk.
  test("numaralı düğümlerin hepsi eski görünüyorsa hiçbiri düşmez, uyarı yazılır, kökün tarihi baskı günü diye verilmez", async () => {
    const ileri = structuredClone(OLCULEN_AGAC.yanit);
    ileri.data.guncellemeTarihi = "2026-09-01T06:30:31.000+00:00";
    const s = await maddeAgaci(hatYap(jsonYanit(ileri)).istemci, { mevzuat_id: "103006" });
    const numarali = duz(s.ogeler as Govde[]).filter((d) => !d.startsWith("§"));
    expect(numarali).toHaveLength(3 + 5); // m.116 üç, m.344 beş baskı
    expect(numarali).toContain(`116:${OLCULEN_AGAC.guncel["116"]}`);
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(s).not.toHaveProperty("guncelleme_tarihi");
    // Tek düğüm bile son baskıdaysa eleme eskisi gibidir.
    expect(await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "eski", "2008-01-01T00:00:00.000+00:00"), tamDugum(2, "yeni", KOK_TARIHI)))).toEqual({ dugumler: ["2:yeni"], toplam: 1, uyarilar: [] });
  });

  // Son baskının tarihi bilinmezse eski baskı elenemez: tek kalan düğüm (2) güncel sanılmasın diye uyarı yazılır.
  test.each<[unknown]>([[YOK], [null], [""], ["dün"]])("kökün tarihi %j: son baskı bilinmez, hiçbir düğüm düşmez, uyarı yazılır; numaralı düğümü olmayan ağaçta eksik tarih sessizdir", async (kokTarihi) => {
    const s = await agacOku(tamAgac(kokTarihi, tamDugum(1, "eski", "2008-01-01T00:00:00.000+00:00"), tamDugum(1, "yeni", "2024-01-01T00:00:00.000+00:00"), tamDugum(2, "tek", "2008-01-01T00:00:00.000+00:00")));
    expect(s).toEqual({ dugumler: ["1:eski", "1:yeni", "2:tek"], toplam: 3, uyarilar: ["ayristirma_kaymasi_olasi"] });
    const numarasiz = await agacOku(tamAgac(kokTarihi, tamDugum(null, "bolum", KOK_TARIHI)));
    expect(numarasiz.uyarilar).toEqual(kokTarihi === "dün" ? ["ayristirma_kaymasi_olasi"] : []);
  });

  test("`data` doğrudan listeyse kök yoktur: hiçbir düğüm düşmez, son baskı bilinmediği için uyarı yazılır", async () => {
    const s = await agacOku(jsonYanit({ data: [tamDugum(1, "yeni", "2024-01-01T00:00:00.000+00:00"), tamDugum(1, "eski", "2008-01-01T00:00:00.000+00:00")], metadata: BASARI }));
    expect(s).toEqual({ dugumler: ["1:yeni", "1:eski"], toplam: 2, uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("bölümler dokunulmaz: tarihi eski ya da okunamayan bölüm, boşalan bölüm ve düşen düğümün altındaki güncel madde durur", async () => {
    const s = await agacOku(
      tamAgac(
        KOK_TARIHI,
        tamDugum(null, "eski-bolum", "2008-01-01T00:00:00.000+00:00", [tamDugum(5, "eski", "2008-01-01T00:00:00.000+00:00")]),
        tamDugum(null, "tarihsiz-bolum", "dün", [tamDugum(5, "yeni", KOK_TARIHI)]),
        tamDugum(6, "bayat-ust", "2008-01-01T00:00:00.000+00:00", [tamDugum(7, "alttaki", KOK_TARIHI)]),
      ),
    );
    expect(s).toEqual({ dugumler: ["§:eski-bolum", "§:tarihsiz-bolum", "5:yeni", "7:alttaki"], toplam: 3, uyarilar: [] });
  });

  test("`children` alanı hiç olmayan düğüm biçim kaymasıdır; düğüm kalır (boş dizi ve null sessizdir)", async () => {
    const { children: _yok, ...alansiz } = tamDugum(1, "alansiz", KOK_TARIHI);
    expect(await agacOku(tamAgac(KOK_TARIHI, alansiz))).toEqual({ dugumler: ["1:alansiz"], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect((await agacOku(tamAgac(KOK_TARIHI, tamDugum(1, "bos", KOK_TARIHI), { ...tamDugum(2, "null", KOK_TARIHI), children: null }))).uyarilar).toEqual([]);
  });
});

// --- belge işlemleri: madde_getir, mevzuat_metni, gerekce_getir ---------------------------------------------------------------------

type BelgeIslemi = [islem: "madde_getir" | "mevzuat_metni" | "gerekce_getir", parametre: string, url: string, fixtureAdi: string, veri: Govde];

const BELGE_ISLEMLERI: BelgeIslemi[] = [
  ["madde_getir", "madde_id", BELGE_URL, "sentetik_mevzuat_madde.json", { documentType: "MADDE", id: "sentetik-madde-1" }],
  ["mevzuat_metni", "mevzuat_id", BELGE_URL, "sentetik_mevzuat_metin.json", { documentType: "MEVZUAT", id: "104383" }],
  ["gerekce_getir", "gerekce_id", GEREKCE_ADRESI, "sentetik_mevzuat_gerekce.json", { gerekceId: "sentetik-gerekce-1" }],
];

function kimlikDegeri(veri: Govde): string {
  return veri.id ?? veri.gerekceId;
}

describe("belge işlemleri", () => {
  test.each(BELGE_ISLEMLERI)("test_belge_istegi_ve_belge %s", async (islem, parametre, url, fixtureAdi, veri) => {
    const yanit = fixture(fixtureAdi);
    const hat = hatYap(jsonYanit(yanit));
    const belge = await ISLEVLER[islem](hat.istemci, { [parametre]: kimlikDegeri(veri) });
    const istek = hat.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", url]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(hat.govde).toEqual({ data: veri, applicationName: "UyapMevzuat" });
    const ham = Buffer.from(yanit.data.content, "base64");
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("SENTETİK");
    expect(belge.metin).not.toContain("gizli");
    expect(belge.metin).not.toContain("menü"); // script ve nav atılır
    expect(belge.kunye).toBeNull(); // künyeyi kapı önbellekten doldurur
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
    expect(Buffer.from(belge.ham_b64!, "base64").equals(ham)).toBe(true);
    expect(belge.uyarilar).toEqual([]);
    expect(hat.istekler).toHaveLength(1);
  });

  test.each(BELGE_ISLEMLERI)("test_belge_pdf_ve_mime_sezgisi %s", async (islem, parametre, _url, _fixtureAdi, veri) => {
    const pdf = fixture("sentetik_belge_pdf.json");
    delete pdf.data.mimeType; // ortak belge çözücü: mime baytlardan anlaşılır
    const hat = hatYap(jsonYanit(pdf));
    const belge = await ISLEVLER[islem](hat.istemci, { [parametre]: kimlikDegeri(veri) });
    expect(belge.mime).toBe("application/pdf");
    expect(belge.metin).toContain("Sentetik karar metni PDF");
  });

  test.each(BELGE_ISLEMLERI)("test_belge_bozuk_icerik_ve_zarf_hatalari_ayristirma %s", async (islem, parametre, _url, fixtureAdi, veri) => {
    const kimlik = kimlikDegeri(veri);
    let hat = hatYap(jsonYanit({ data: null, metadata: { FMTY: "ERROR", FMTE: "belge sorunu" } }));
    expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlik }))).toEqual(["ayristirma", "belge sorunu"]);

    const bozuk = fixture(fixtureAdi);
    bozuk.data.content = "!!!bozuk!!!";
    hat = hatYap(jsonYanit(bozuk));
    expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlik }))).toEqual(["ayristirma", "base64_bozuk"]);

    delete bozuk.data.content;
    hat = hatYap(jsonYanit(bozuk));
    expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlik }))).toEqual(["ayristirma", "icerik_yok"]);
  });

  const CM_SERVICE_404 = '{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}';

  test("test_madde_getir_cm_service_404", async () => {
    const hat = hatYap(new Response(CM_SERVICE_404, { status: 404 }));
    const e = await hataAl(maddeGetir(hat.istemci, { madde_id: "sentetik-madde-1" }));
    expect([e.sebep, e.ayrinti]).toEqual(["http_404", "belge_servisi"]);
    expect(String(e)).not.toContain("cm-service");
    expect(e.retryAfterSn).toBeNull(); // 404 devre açmaz (kova/devre bekçidedir; hata süre bildirmez)
    expect(hat.istekler).toHaveLength(1); // yeniden denenmez
  });

  test("test_gerekce_getir_cm_service_404", async () => {
    const hat = hatYap(new Response(CM_SERVICE_404, { status: 404 }));
    const e = await hataAl(gerekceGetir(hat.istemci, { gerekce_id: "sentetik-gerekce-1" }));
    expect([e.sebep, e.ayrinti]).toEqual(["http_404", "belge_servisi"]);
    expect(String(e)).not.toContain("cm-service");
    expect(e.retryAfterSn).toBeNull();
    expect(hat.istekler).toHaveLength(1);
  });

  test.each(BELGE_ISLEMLERI)("test_cm_service_404_her_belge_isleminde_belge_servisi %s", async (islem, parametre, _url, _fixtureAdi, veri) => {
    const hat = hatYap(new Response("cm-service 404", { status: 404 }));
    expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlikDegeri(veri) }))).toEqual(["http_404", "belge_servisi"]);
  });

  const KOD_GOVDE: [number, string][] = [
    [404, "yok"],
    [500, "cm-service upstream hatası"],
    [502, "cm-service"],
    [503, "cm-service"],
  ];

  describe.each(BELGE_ISLEMLERI)("test_cm_service_olmayan_404_ya_da_5xx_belge_servisi_sayilmaz %s", (islem, parametre, _url, _fixtureAdi, veri) => {
    test.each(KOD_GOVDE)("%j %j", async (kod, govde) => {
      const hat = hatYap(new Response(govde, { status: kod }));
      expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlikDegeri(veri) }))).toEqual([`http_${kod}`, `HTTP ${kod}`]);
    });
  });

  test.each<unknown>([null, "", " ", "\n\t "])("test_gerekce_id_bos_ayristirma_gerekce_yok %j", async (bos) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_gerekce.json")));
    expect(await sebepAyrinti(gerekceGetir(hat.istemci, { gerekce_id: bos }))).toEqual(["ayristirma", "gerekce_yok"]);
    expect(hat.istekler).toEqual([]); // kaynağa hiç gidilmez
  });

  test("gerekce_id gövdede hiç yoksa da gerekce_yok (Python: zorunlu parametre; kapı şeması zaten reddeder)", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_gerekce.json")));
    expect(await sebepAyrinti(gerekceGetir(hat.istemci, {}))).toEqual(["ayristirma", "gerekce_yok"]);
    expect(hat.istekler).toEqual([]);
  });
});

// --- kimlik doğrulama ------------------------------------------------------------------------------------------------------------

const GECERSIZ_KIMLIKLER: unknown[] = ["a b", "a/b", "../x", "a?b=1", "a\n", "x".repeat(65), "ğ", "1;2", 123, 4.5, true, ["a"]];

describe("kimlik doğrulama", () => {
  const ISLEMLER: [string, string, string][] = [
    ...BELGE_ISLEMLERI.map(([islem, parametre, , fixtureAdi]): [string, string, string] => [islem, parametre, fixtureAdi]),
    ["madde_agaci", "mevzuat_id", "sentetik_mevzuat_agaci.json"],
  ];

  describe.each(ISLEMLER)("test_gecersiz_kimlik_istek_atmadan_reddedilir %s", (islem, parametre, fixtureAdi) => {
    test.each(GECERSIZ_KIMLIKLER)("%j", async (kimlik) => {
      const hat = hatYap(jsonYanit(fixture(fixtureAdi)));
      expect(await sebepAyrinti(ISLEVLER[islem as keyof typeof ISLEVLER](hat.istemci, { [parametre]: kimlik }))).toEqual(["ayristirma", "gecersiz_kimlik"]);
      expect(hat.istekler).toEqual([]);
    });
  });

  describe.each(["madde_agaci", "madde_getir", "mevzuat_metni"] as const)("test_bos_kimlik_gecersiz_kimlik_yalniz_gerekce_icin_ozel_hata %s", (islem) => {
    test.each<unknown>(["", " ", null])("%j", async (kimlik) => {
      const parametre = islem === "madde_getir" ? "madde_id" : "mevzuat_id";
      const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_agaci.json")));
      expect(await sebepAyrinti(ISLEVLER[islem](hat.istemci, { [parametre]: kimlik }))).toEqual(["ayristirma", "gecersiz_kimlik"]);
      expect(hat.istekler).toEqual([]);
    });
  });

  test.each(["a", "A-b_9", "104383", "sentetik-madde-1", "1".repeat(64)])("test_gecerli_kimlikler_kabul_edilir %s", async (kimlik) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_madde.json")));
    await maddeGetir(hat.istemci, { madde_id: kimlik });
    expect(hat.govde.data).toEqual({ documentType: "MADDE", id: kimlik });
  });
});

// --- adaptör, kayıt, manifest ------------------------------------------------------------------------------------------------------

describe("adaptör, manifest", () => {
  test("beş işlev dışa aktarılır, hepsi asenkron (`AdaptorIslemi` imzası: istemci, govde)", () => {
    for (const [ad, islev] of Object.entries(ISLEVLER)) {
      expect(typeof islev, ad).toBe("function");
      expect(islev.length, ad).toBe(2);
      expect(Object.getPrototypeOf(islev).constructor.name, ad).toBe("AsyncFunction");
    }
    expect("bedestenMevzuatAdaptoru" in modul).toBe(false); // Adaptor nesnesi dışa aktarılmaz (Task 6 bedesten adaptörüne bağlar)
  });

  test("test_adaptor_manifestle_uyumludur_ve_butun_islemler_manifestte", () => {
    const manifest = manifestler.kaynaklar.bedesten;
    for (const islem of MEVZUAT_ISLEMLERI) expect(manifest.islemler).toContain(islem);
    for (const url of [MEVZUAT_ARAMA_URL, MADDE_AGACI_URL, MEVZUAT_BELGE_URL, GEREKCE_URL]) expect(manifest.izinli_hostlar).toContain(url.split("/")[2]);
    expect(manifest.izinli_hostlar).toContain(MEVZUAT_RESMI_LINK_SABLONU.split("/")[2]);
    expect(manifest.kanarya.islem).toBe("ara"); // yeni kanarya yok
  });

  test("test_url_ve_istek_alani_sabitleri", () => {
    expect(MEVZUAT_ARAMA_URL).toBe(ARAMA_URL);
    expect(MADDE_AGACI_URL).toBe(AGAC_URL);
    expect(MEVZUAT_BELGE_URL).toBe(BELGE_URL);
    expect(GEREKCE_URL).toBe(GEREKCE_ADRESI);
    expect(MEVZUAT_RESMI_LINK_SABLONU).toBe("https://mevzuat.adalet.gov.tr/mevzuat/{mevzuat_id}");
  });
});

// --- işçi gövde şemaları (contract/schemas/isci.schema.json: islemler.bedesten.*) --------------------------------------------------------

const ISCI_SEMA = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8"));
const bedestenSemalari = (): Govde => ISCI_SEMA.islemler.bedesten;
const gecerliMi = (islem: string, govde: unknown): boolean => govdeGecerliMi("bedesten", islem, govde);

describe("işçi gövde şemaları", () => {
  test("test_islem_govde_semalari_gecerli_json_schemadir: her işlemin şeması var (üretilmiş doğrulayıcı + sözleşme dosyası)", () => {
    for (const islem of MEVZUAT_ISLEMLERI) {
      expect(semaVarMi("bedesten", islem), islem).toBe(true);
      expect(typeof bedestenSemalari()[islem], islem).toBe("object");
    }
  });

  // Python `inspect.signature` karşılığı: işlevlerin okuduğu gövde anahtarları (aşağıdaki istek testleri adaptörün tam bu anahtarları okuduğunu sınar).
  const PARAMETRELER: Record<(typeof MEVZUAT_ISLEMLERI)[number], { parametreler: string[]; zorunlu: string[] }> = {
    mevzuat_ara: { parametreler: ["phrase", "ad", "mevzuat_no", "turler", "sayfa", "boyut"], zorunlu: [] },
    madde_agaci: { parametreler: ["mevzuat_id"], zorunlu: ["mevzuat_id"] },
    madde_getir: { parametreler: ["madde_id"], zorunlu: ["madde_id"] },
    mevzuat_metni: { parametreler: ["mevzuat_id"], zorunlu: ["mevzuat_id"] },
    gerekce_getir: { parametreler: ["gerekce_id"], zorunlu: ["gerekce_id"] },
  };

  test.each(MEVZUAT_ISLEMLERI)("test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir %s", (islem) => {
    const sema = bedestenSemalari()[islem];
    expect(Object.keys(sema.properties).sort()).toEqual([...PARAMETRELER[islem].parametreler].sort());
    expect([...(sema.required ?? [])].sort()).toEqual([...PARAMETRELER[islem].zorunlu].sort());
    expect(sema.additionalProperties).toBe(false);
  });

  test("şemadaki bütün mevzuat_ara anahtarları adaptörün okuduğu gövde alanlarıdır (istek gövdesine yansır)", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_mevzuat_arama.json")));
    await mevzuatAra(hat.istemci, { phrase: "p", ad: "a", mevzuat_no: "1", turler: ["T"], sayfa: 3, boyut: 4 });
    expect(hat.govde.data).toEqual({ pageSize: 4, pageNumber: 3, phrase: "p", mevzuatAdi: "a", mevzuatNo: "1", mevzuatTurList: ["T"] });
  });

  test("test_sema_kalip_ve_varsayilanlar_adaptorle_ayni", () => {
    const sema = bedestenSemalari();
    for (const [islem, ad] of [["madde_agaci", "mevzuat_id"], ["madde_getir", "madde_id"], ["mevzuat_metni", "mevzuat_id"], ["gerekce_getir", "gerekce_id"]] as const) {
      expect(sema[islem].properties[ad].pattern).toBe(`^${BELGE_KIMLIGI_KALIBI.source}$`);
    }
    expect(sema.mevzuat_ara.properties.mevzuat_no.pattern).toBe(`^${MEVZUAT_NO_KALIBI.source}$`);
    // varsayılanlar (`sayfa` = 1, `boyut` = AZAMI_BOYUT) `test_hicbir_suzgec_yoksa_hepsini_listeler_bos_alanlar_gonderilmez` ile istek gövdesinden de sınanır
    expect(AZAMI_BOYUT).toBe(20);
  });

  test.each<Govde>([
    {},
    { phrase: "kira" },
    { ad: "İş Kanunu" },
    { mevzuat_no: "6698" },
    { turler: ["KANUN"] },
    { phrase: "   ", turler: ["YENITUR"], mevzuat_no: "1", sayfa: 3, boyut: 20 },
    { boyut: 250 }, // 20'yi aşan boyut reddedilmez: adaptör kırpar ve uyarır
  ])("test_mevzuat_ara_govde_semasi_gecerli_govdeleri_kabul_eder %j", (govde) => {
    expect(gecerliMi("mevzuat_ara", govde)).toBe(true);
  });

  test.each<Govde>([
    { phrase: 5 },
    { phrase: null },
    { ad: 5 },
    { ad: null },
    { mevzuat_no: 6698 },
    { mevzuat_no: "" },
    { mevzuat_no: "6698a" },
    { mevzuat_no: null },
    { mevzuat_no: "1".repeat(13) },
    { turler: [] },
    { turler: [""] },
    { turler: ["  "] },
    { turler: [1] },
    { turler: "KANUN" },
    { turler: null },
    ...(["sayfa", "boyut"] as const).flatMap((alan) => ["1", 0, -1, true, 1.5, null].map((deger): Govde => ({ [alan]: deger }))),
    { mevzuatNo: "6698" }, // kaynak alan adları değil, adaptör parametreleri
    { mevzuatAdi: "İş Kanunu" },
    { pageSize: 10 },
    { bilinmeyen: 1 },
  ])("test_mevzuat_ara_govde_semasi_bozuk_govdeleri_reddeder %j", (govde) => {
    expect(gecerliMi("mevzuat_ara", govde)).toBe(false);
  });

  describe.each([["madde_agaci", "mevzuat_id"], ["madde_getir", "madde_id"], ["mevzuat_metni", "mevzuat_id"], ["gerekce_getir", "gerekce_id"]] as const)("TestKimlikGovdeleri %s", (islem, ad) => {
    test.each(["a", "A-b_9", "104383", "1".repeat(64)])("test_gecerli_kimlik_kabul_edilir %s", (kimlik) => {
      expect(gecerliMi(islem, { [ad]: kimlik })).toBe(true);
    });

    test.each<unknown>(["", " ", "a b", "a/b", "../x", "a?b=1", "x".repeat(65), "ğ", 123, null, true, ["a"]])("test_gecersiz_kimlik_reddedilir %j", (kimlik) => {
      expect(gecerliMi(islem, { [ad]: kimlik })).toBe(false);
    });

    test("test_eksik_ya_da_fazla_alan_reddedilir", () => {
      expect(gecerliMi(islem, {})).toBe(false);
      expect(gecerliMi(islem, { [ad]: "a1", ek: 1 })).toBe(false);
      expect(gecerliMi(islem, { id: "a1" })).toBe(false);
      expect(gecerliMi(islem, { documentId: "a1" })).toBe(false);
    });
  });
});

// --- uyarı kaydı --------------------------------------------------------------------------------------------------------------------

describe("uyarı kaydı", () => {
  test("test_adaptorun_urettigi_butun_uyarilar_kayitli", async () => {
    const aramaYaniti = arama([
      oge({ mevzuatNo: "6698/A" }), // tr_uri_uretilemedi
      oge({ mevzuatId: "m2", resmiGazeteTarihi: "yarın" }), // ayristirma_kaymasi_olasi
      oge({ mevzuatId: YOK }),
    ]);
    const hat = hatYap(aramaYaniti, agac(dugum("m1", 0), "bozuk"));
    const sonuc = await mevzuatAra(hat.istemci, { boyut: 250 }); // boyut_kirpildi
    const agacSonuc = await maddeAgaci(hat.istemci, { mevzuat_id: "1" });
    expect(new Set(sonuc.uyarilar)).toEqual(new Set(["boyut_kirpildi", "tr_uri_uretilemedi", "ayristirma_kaymasi_olasi"]));
    expect(new Set(agacSonuc.uyarilar)).toEqual(new Set(["ayristirma_kaymasi_olasi"]));
    for (const uyari of [...sonuc.uyarilar, ...agacSonuc.uyarilar]) {
      expect((BILINEN_UYARILAR as readonly string[]).includes(uyari) || BILINEN_UYARI_ONEKLERI.some((onek) => uyari.startsWith(onek)), uyari).toBe(true);
    }
  });

  test("test_yeni_uyari_kayitli", () => {
    expect(BILINEN_UYARILAR).toContain("tr_uri_uretilemedi");
    expect([...BILINEN_UYARI_ONEKLERI]).toEqual(["bilinmeyen_tur:", "mukerrer_sayi_var:", "bayat_kural:", "veri_yeri_filtre_disi:", "yurt_disi_dogrulanmadi:", "profil_sema_celisiyor:", "profil_celiskisi:", "kaynagi_degisti:", "arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/", "kota_yuzde_80:", "okunamayan_satir/", "takip_geride:", "arsiv_is_dustu:", "arsiv_olu_ileti:", "kota_dolu:"]); // tam kayıt; bu modül yeni önek eklemedi (`mukerrer_sayi_var:` Resmî Gazete'nindir; `bayat_kural:` … `profil_sema_celisiyor:` dördü uyum katmanınındır; arşiv kolunun üç öneki (Görev 12a) ve `kota_yuzde_80:` (`kaynak_saglik` arşiv bölümü, Görev 13) son dörttür)
  });
});

// --- ölçülen yanıtlar (Task 6) ---------------------------------------------------------------------------------------------------

type Olculen = { tur_listesi: { data: { mevzuatTurId: number; mevzuatTur: string; mevzuatTurAdi: string }[] }; arama: Record<string, Govde> };
const OLCULEN = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "olculen", "bedesten-mevzuat-turleri.json"), "utf-8")) as Olculen;

describe("ölçülen yanıtlar (Task 6; Cloudflare çıkışı; docs/olcum/2026-12-mevzuat-turleri.json)", () => {
  test("tür sözlüğü ölçülen tür listesiyle aynıdır (kod, sayısal kod, ad)", () => {
    const olculen = OLCULEN.tur_listesi.data.map((t) => ({ kod: t.mevzuatTur, id: t.mevzuatTurId, ad: t.mevzuatTurAdi }));
    const sirala = <T extends { id: number }>(l: readonly T[]): T[] => [...l].sort((a, b) => a.id - b.id);
    expect(sirala(BEDESTEN_MEVZUAT_TURLERI)).toEqual(sirala(olculen));
  });

  test("tr:// türlerinin bağlandığı bütün kodlar ölçülen sözlükte vardır", () => {
    const kodlar = new Set(BEDESTEN_MEVZUAT_TURLERI.map((t) => t.kod));
    for (const [tur, liste] of Object.entries(HEDEF_TUR_KODLARI)) for (const kod of liste) expect(kodlar.has(kod), `${tur}: ${kod}`).toBe(true);
  });

  test.each(Object.keys(OLCULEN.arama))("%s yanıtı künyeye çevrilir (tür kodu, numara, tertip, RG alanları; uyarı yok; tr_uri yalnız Kanun'da)", async (kod) => {
    const yanit = OLCULEN.arama[kod]!;
    const ham = yanit.data.mevzuatList[0] as Govde;
    const hat = hatYap(jsonYanit(yanit));
    const sonuc = await mevzuatAra(hat.istemci, { turler: [kod] });
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.toplam).toBe(yanit.data.total);
    expect(sonuc.ogeler).toHaveLength(1);
    const o = sonuc.ogeler[0] as Govde;
    expect(o.tur).toBe(kod);
    expect(o.mevzuat_no).toBe(String(ham.mevzuatNo)); // ölçüldü: mevzuatNo SAYI, künyede metin; Kanun dışı türde olduğu gibi
    expect(o.kimlik).toBe(`bedesten_mevzuat:${ham.mevzuatId}`);
    expect(o.ad).toBe(ham.mevzuatAdi.trim());
    expect(o.tertip).toBe(String(ham.mevzuatTertip));
    expect(o.rg_sayisi).toBe(ham.resmiGazeteSayisi);
    expect(o.rg_tarihi).toBe(ham.resmiGazeteTarihi === null ? null : (ham.resmiGazeteTarihi as string).slice(0, 10)); // ISO tarih-saat (saat dilimsiz) → gün
    expect(o.gerekce_id).toBeNull();
    expect(o.resmi_link).toBe(MEVZUAT_RESMI_LINK_SABLONU.replace("{mevzuat_id}", ham.mevzuatId));
    expect(o.tr_uri).toBeNull();
  });

  test("ölçülen CB_KARARNAME + mevzuatNo=1 isteği: gövde aynen ölçülen gibi, tek kayıt", async () => {
    const hat = hatYap(jsonYanit(OLCULEN.arama["CB_KARARNAME"]));
    const sonuc = await mevzuatAra(hat.istemci, { mevzuat_no: "1", turler: ["CB_KARARNAME"], boyut: 3 });
    expect(hat.govde.data).toEqual({ pageSize: 3, pageNumber: 1, mevzuatNo: "1", mevzuatTurList: ["CB_KARARNAME"] });
    expect(sonuc.toplam).toBe(1);
    expect((sonuc.ogeler[0] as Govde).mevzuat_no).toBe("1");
  });

  test("dört yönetmelik kodu tek istekte ve mevzuatNo ile birlikte gönderilir", async () => {
    const hat = hatYap(arama([]));
    await mevzuatAra(hat.istemci, { mevzuat_no: "46293", turler: [...HEDEF_TUR_KODLARI.yonetmelik] });
    expect(hat.govde.data.mevzuatTurList).toEqual(["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"]);
    expect(hat.govde.data.mevzuatNo).toBe("46293");
  });

  test("sayısal mevzuatNo 9 haneye kadar okunur (ölçüldü: 200915478)", async () => {
    const hat = hatYap(arama([oge({ mevzuatNo: 200915478, mevzuatTur: { id: 3, name: "YONETMELIK" } })]));
    const [o] = (await mevzuatAra(hat.istemci, {})).ogeler as Govde[];
    expect([o!.mevzuat_no, o!.tur, o!.tr_uri]).toEqual(["200915478", "YONETMELIK", null]);
  });
});

// --- mevzuat_turleri (Görev 11: günlük değişiklik takibi) ---------------------------------------------------------------------------
//
// `POST /mevzuat/mevzuatTypes`, gövde `{applicationName}` (ÖLÇÜLDÜ: docs/olcum/2026-12-mevzuat-turleri.json). Ölçülen yanıt `data` DİZİSİdir ve her öğe `mevzuatTurId`, `mevzuatTur`,
// `mevzuatTurAdi`, `siraNo`, `count` taşır; `lastOperationDate` ölçülen yanıtta YOKTUR (spec §5.5c onu bekler, doğrulanmadı): adaptör varsa okur, yoksa `null` verir.

describe("mevzuat_turleri", () => {
  const turYanit = (data: unknown): Response => jsonYanit({ data, metadata: BASARI });

  test("istek: POST mevzuatTypes, gövde yalnız {applicationName} (ölçülen biçim), tek istek", async () => {
    const hat = hatYap(jsonYanit(OLCULEN.tur_listesi));
    await mevzuatTurleri(hat.istemci, {});
    expect(hat.istekler).toHaveLength(1);
    expect(hat.istekler[0]!.url).toBe(MEVZUAT_TURLERI_URL);
    expect(MEVZUAT_TURLERI_URL).toBe("https://bedesten.adalet.gov.tr/mevzuat/mevzuatTypes");
    expect(hat.istekler[0]!.yontem).toBe("POST");
    expect(hat.govde).toEqual({ applicationName: "UyapMevzuat" });
  });

  test("ÖLÇÜLEN yanıt: 12 tür, kod ve count okunur; lastOperationDate yok → null; uyarı yok", async () => {
    const hat = hatYap(jsonYanit(OLCULEN.tur_listesi));
    const sonuc = (await mevzuatTurleri(hat.istemci, {})) as Govde;
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.turler).toHaveLength(12);
    expect(sonuc.turler[0]).toEqual({ kod: "KANUN", count: 917, last_operation_date: null });
    expect(sonuc.turler.map((t: Govde) => t.kod)).toEqual(OLCULEN.tur_listesi.data.map((t) => t.mevzuatTur)); // yanıt sırası korunur
    expect(Object.keys(sonuc).sort()).toEqual(["turler", "uyarilar"]);
  });

  test("lastOperationDate (metin ya da sayı) opak belirteç olarak okunur", async () => {
    const hat = hatYap(
      turYanit([
        { mevzuatTur: "KANUN", count: 917, lastOperationDate: " 2026-12-18T10:00:00 " },
        { mevzuatTur: "KHK", count: 63, lastOperationDate: 1766000000000 },
        { mevzuatTur: "KKY", count: 4047, lastOperationDate: null },
      ]),
    );
    const sonuc = (await mevzuatTurleri(hat.istemci, {})) as Govde;
    expect(sonuc.turler).toEqual([
      { kod: "KANUN", count: 917, last_operation_date: "2026-12-18T10:00:00" },
      { kod: "KHK", count: 63, last_operation_date: "1766000000000" },
      { kod: "KKY", count: 4047, last_operation_date: null },
    ]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("okunamayan count ya da tarih null olur ve ayristirma_kaymasi_olasi yazılır; öğe kalır", async () => {
    const hat = hatYap(
      turYanit([
        { mevzuatTur: "KANUN", count: -1, lastOperationDate: { x: 1 } },
        { mevzuatTur: "KHK", count: "63", lastOperationDate: true },
        { mevzuatTur: "TUZUK", count: 1.5 },
      ]),
    );
    const sonuc = (await mevzuatTurleri(hat.istemci, {})) as Govde;
    expect(sonuc.turler).toEqual([
      { kod: "KANUN", count: null, last_operation_date: null },
      { kod: "KHK", count: null, last_operation_date: null },
      { kod: "TUZUK", count: null, last_operation_date: null },
    ]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("tür kodu: nesne ({name}) da okunur; güvenli belirteç değilse öğe atlanır", async () => {
    const hat = hatYap(
      turYanit([
        { mevzuatTur: { id: 1, name: "KANUN" }, count: 1 },
        { mevzuatTur: "KOD DEĞİL", count: 2 },
        { mevzuatTur: "a/b", count: 3 },
        { mevzuatTur: "", count: 4 },
        { count: 5 },
        "metin",
        null,
      ]),
    );
    const sonuc = (await mevzuatTurleri(hat.istemci, {})) as Govde;
    expect(sonuc.turler).toEqual([{ kod: "KANUN", count: 1, last_operation_date: null }]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("aynı kod iki kez gelirse ilki kalır ve uyarı yazılır", async () => {
    const hat = hatYap(turYanit([{ mevzuatTur: "KANUN", count: 1 }, { mevzuatTur: "KANUN", count: 2 }]));
    const sonuc = (await mevzuatTurleri(hat.istemci, {})) as Govde;
    expect(sonuc.turler).toEqual([{ kod: "KANUN", count: 1, last_operation_date: null }]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("data tek bir liste özelliği taşıyan nesne olabilir; birden çok ya da hiç liste varsa kayma", async () => {
    const tek = hatYap(turYanit({ mevzuatTypes: [{ mevzuatTur: "KANUN", count: 7 }], toplam: 1 }));
    expect(((await mevzuatTurleri(tek.istemci, {})) as Govde).turler).toEqual([{ kod: "KANUN", count: 7, last_operation_date: null }]);
    for (const data of [{ a: [{ mevzuatTur: "KANUN" }], b: [{ mevzuatTur: "KHK" }] }, { toplam: 3 }, {}]) {
      expect(await sebepAyrinti(mevzuatTurleri(hatYap(turYanit(data)).istemci, {})), JSON.stringify(data)).toEqual(["ayristirma_kaymasi", "mevzuat_turleri"]);
    }
  });

  test("hiç okunabilir tür yoksa (boş liste, hepsi bozuk) ayristirma_kaymasi/mevzuat_turleri; çok büyük liste de kayma sayılır", async () => {
    for (const data of [[], [{}], ["x"], [{ mevzuatTur: "a b" }]]) {
      expect(await sebepAyrinti(mevzuatTurleri(hatYap(turYanit(data)).istemci, {})), JSON.stringify(data)).toEqual(["ayristirma_kaymasi", "mevzuat_turleri"]);
    }
    const cok = Array.from({ length: 201 }, (_, i) => ({ mevzuatTur: `T${i}`, count: i }));
    expect(await sebepAyrinti(mevzuatTurleri(hatYap(turYanit(cok)).istemci, {}))).toEqual(["ayristirma_kaymasi", "mevzuat_turleri"]);
  });

  test("zarf hatası (FMTE/FMTY) ayristirma olarak yükselir; HTTP hatası olduğu gibi geçer", async () => {
    const fmte = jsonYanit({ data: [{ mevzuatTur: "KANUN" }], metadata: { FMTY: "ERROR", FMTE: "hata" } });
    expect((await hataAl(mevzuatTurleri(hatYap(fmte).istemci, {}))).sebep).toBe("ayristirma");
    expect((await hataAl(mevzuatTurleri(hatYap(jsonYanit({}, 503)).istemci, {}))).sebep).toBe("http_503");
  });

  test("gövde boş nesne olmalı: işçi şemasında parametre yoktur; manifestte listelenir ve şeması vardır", () => {
    expect(manifestler.kaynaklar.bedesten.islemler).toContain("mevzuat_turleri");
    expect(semaVarMi("bedesten", "mevzuat_turleri")).toBe(true);
    expect(gecerliMi("mevzuat_turleri", {})).toBe(true);
    for (const kotu of [{ x: 1 }, { applicationName: "UyapMevzuat" }, null, [], "x"]) expect(gecerliMi("mevzuat_turleri", kotu), JSON.stringify(kotu)).toBe(false);
    const sema = bedestenSemalari().mevzuat_turleri;
    expect(sema.properties ?? {}).toEqual({});
    expect(sema.additionalProperties).toBe(false);
  });

  test("istek adresinin ana bilgisayarı manifestin izinli hostlarındadır", () => {
    expect(manifestler.kaynaklar.bedesten.izinli_hostlar).toContain(MEVZUAT_TURLERI_URL.split("/")[2]);
  });
});
