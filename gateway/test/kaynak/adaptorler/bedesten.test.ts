// Bedesten içtihat adaptörü testleri: `src/kaynak/adaptorler/bedesten.ts`.
// Python karşılığı: `adapters-tr/tests/test_bedesten.py` (+ yardımcı `bedesten_yardimci.py`). Vakalar aynı adlarla ve aynı beklentilerle taşınmıştır.
//
// Hiçbir test gerçek bir siteye gitmez: `fetch` sahtedir (`../yardimci.ts` `istemciYap`: gerçek manifestle `KaynakIstemcisi`, sahte saat, sahte ağ). Fixture'lar
// `adapters-tr/tests/fixtures/bedesten/sentetik_*.json` dosyalarından doğrudan okunur: uydurma, taraf içermeyen içeriktir.
//
// Python → TS çeviri notları:
// - Python `date` → `YYYY-AA-GG` dizgesi (`karar_tarihi`, `tarih_bas`, `tarih_bit`); `datetime` → `Date` nesnesi (tarih alanında `gecersiz_tarih`).
// - `monkeypatch.setattr(saat_modulu, "simdi_utc", ...)` → `saatKaynaginiAyarla` (tek yama noktası).
// - Python anahtar sözcük çağrısı `ara(istemci, turler=[...])` → `ara(istemci, { turler: [...] })` (işçi gövdesi; anahtarlar aynı).
// - `MockTransport` isteği denetimleri: `sahteAg().istekler` (yöntem, URL, başlıklar, gövde).
//
// Taşınmayanlar (gerekçeli):
// - `test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi` içindeki `2024.0` değerleri (`esas_yil`/`esas_sira`/`karar_yil`/`karar_sira`): JS'te `2024.0 === 2024`, JSON'da
//   ayırt edilemez (Task 5 `tamSayiMi` notu, `ortak.ts` farklar 3). Python `float` reddederdi; TS aynı değeri `2024` sayar. Diğer sekiz geçersiz değer taşındı.
// - `test_kanarya_*`: Python `bedesten.kanarya(istemci, govde)` işlevi yoktur; TS kanaryası `cagir.ts`'te manifestin `kanarya.islem`'ini `kanarya.govde` ile çağırmaktır (Task 4).
//   Vakalar `ara`'nın manifest kanarya gövdesiyle çağrılması olarak taşındı (`kanarya.govde` `tarih_bas`/`tarih_bit` metinlerini zaten `ara` kabul eder).
// - `test_adaptor_kayit_defterine_kaydolur_ve_yedi_islemi_tasir`/`test_modul_ikinci_kez_yuklenince_cakisma_olmaz`: Python modül import anında kaydolurdu (`importlib.reload`);
//   TS adaptörü `kaydet` çağırmaz, kaydı denetleyici `adaptorler/index.ts`'e ekler. Karşılığı: `kaydet(bedestenAdaptoru)` zararsız, yedi işlem.
// - `test_*_imzasiyla_ayni_parametreleri_tasir`: Python `inspect.signature`; TS karşılığı `ARA_IMZASI`/`GETIR_IMZASI` (adaptörün gerçekten okuduğu parametre kümesi).
//
// Aşağıda ayrıca TS'e özgü vakalar vardır ("TS'e özgü" bölümleri): `istanbulAniUtc` altın karşılaştırması (Python `gun_basi`/`gun_sonu`), `Map` ile tür arama (`constructor`),
// parametre bağlama (`TypeError`), yıl < 1000 künye tarihi.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { parse as yamlOku } from "yaml";

import {
  ALT_SINIR_TARIHI,
  ARA_IMZASI,
  FMTY_BASARI,
  GETIR_IMZASI,
  TUR_KURALLARI,
  ZORUNLU,
  altSinirUtc,
  ara,
  bedestenAdaptoru,
  getir,
  gunBasi,
  gunSonu,
} from "../../../src/kaynak/adaptorler/bedesten";
import { gerekceGetir, maddeAgaci, maddeGetir, mevzuatAra, mevzuatMetni, mevzuatTurleri } from "../../../src/kaynak/adaptorler/bedesten-mevzuat";
import { BELGE_KIMLIGI_KALIBI } from "../../../src/kaynak/bedesten-ortak";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul, adaptorSil, kaydet } from "../../../src/kaynak/kayit";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import { govdeDogrulayici } from "../../../src/kaynak/sema";
import type { Env } from "../../../src/env";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucu, kanaryaSonucuNedenli, type KanaryaBozukNedeni } from "../../../src/kanarya-sonucu";
import { manifestler } from "../../../src/manifestler";
import { AramaSonucu, BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI, HAM_B64_AZAMI_BAYT } from "../../../src/tipler";
import { DEPO_KOKU, UA, fixtureYolu, istemciYap, jsonYanit, sahteAg } from "../yardimci";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";

const ARAMA_URL = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments";
const BELGE_URL = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent";
const SENTETIK_AD = "SENTETIK KISI ADI";

/** İstanbul'da 15:00, aynı gün (UTC 12:00). */
const SABIT_SIMDI = new Date("2026-12-19T12:00:00Z");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

function fixture(ad: string): Json {
  return JSON.parse(readFileSync(fixtureYolu("bedesten", ad), "utf-8"));
}

/** Python `Hat`: sahte ağa bağlı istemci; gelen istekleri kaydeder, yanıtları sırayla verir (sonuncusu yinelenir). */
function hatYap(...yanitlar: Response[]) {
  const { istemci, ag, gunluk } = istemciYap("bedesten", yanitlar);
  return {
    istemci,
    ag,
    gunluk,
    istekler: ag.istekler,
    /** Son isteğin JSON gövdesi. */
    govde: (): Json => JSON.parse(new TextDecoder().decode(ag.istekler.at(-1)!.govde!)),
  };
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

const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const b64 = (b: Uint8Array | string): string => Buffer.from(b).toString("base64");

/** Beklenen `Kunye` (zod varsayılanlarına bağlı kalmadan tam alan listesi). */
function kunye(alanlar: Record<string, unknown>): Json {
  return {
    tip: "karar",
    kaynak: "bedesten",
    daire: null,
    karar_no: null,
    karar_tarihi: null,
    tr_uri: null,
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...alanlar,
  };
}

let saatiGeriYukle: () => void;
beforeEach(() => {
  saatiGeriYukle = saatKaynaginiAyarla(() => SABIT_SIMDI);
});
afterEach(() => {
  saatiGeriYukle();
});

// --- tarih sınırları ------------------------------------------------------------------------------

describe("tarih sınırları", () => {
  test("test_tek_tarafli_tarih_iki_tarafa_tamamlanir", async () => {
    let hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], tarih_bas: "2025-01-01" });
    let veri = hat.govde().data;
    expect(veri.kararTarihiStart).toBe("2024-12-31T21:00:00.000Z");
    expect(veri.kararTarihiEnd).toBe("2026-12-19T20:59:59.999Z"); // eksik bitiş: bugün (İstanbul)

    hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], tarih_bit: "2025-12-31" });
    veri = hat.govde().data;
    expect(veri.kararTarihiStart).toBe("1899-12-31T21:00:00.000Z"); // ALT_SINIR_TARIHI: sabit +03:00 ile 1900-01-01 00:00
    expect(veri.kararTarihiEnd).toBe("2025-12-31T20:59:59.999Z");
  });

  test("test_tarihsiz_arama_da_iki_alani_gonderir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    const veri = hat.govde().data;
    expect(veri.kararTarihiStart).toBe("1899-12-31T21:00:00.000Z");
    expect(veri.kararTarihiEnd).toBe("2026-12-19T20:59:59.999Z");
  });

  test("test_alt_sinir_sabiti_adlidir", () => {
    expect(ALT_SINIR_TARIHI).toBe("1900-01-01");
    expect(FMTY_BASARI).toBe("SUCCESS");
    expect(altSinirUtc()).toBe("1899-12-31T21:00:00.000Z");
  });

  test("test_alt_sinir_sabit_ofsetle_gonderilir_gercek_tarihler_zoneinfo_ile", async () => {
    // eksik başlangıç: sentinel, sabit +03:00 (İstanbul'un 1900'deki LMT ofseti +01:56:56 kullanılmaz)
    let hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["KYB"], tarih_bit: "2025-12-31" });
    expect(hat.govde().data.kararTarihiStart).toBe("1899-12-31T21:00:00.000Z");
    // aynı gün AÇIKÇA verilirse gerçek bir tarihtir: İstanbul takvimi (1900'de +01:56:56)
    hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["KYB"], tarih_bas: "1900-01-01", tarih_bit: "2025-12-31" });
    expect(hat.govde().data.kararTarihiStart).toBe("1899-12-31T22:03:04.000Z");
  });

  test("test_alt_sinirdan_once_biten_aralik_gecersizdir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["KYB"], tarih_bit: "1899-06-01" }))).toEqual(["ayristirma", "gecersiz_tarih_araligi"]);
    expect(hat.istekler).toEqual([]);
  });

  test("test_bugun_utc_degil_istanbul_gunune_gore_hesaplanir", async () => {
    saatKaynaginiAyarla(() => new Date("2026-12-19T22:30:00Z")); // İstanbul'da 20 Aralık 01:30 (afterEach öncekini geri yükler)
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], tarih_bas: "2026-12-20" });
    expect(hat.govde().data.kararTarihiStart).toBe("2026-12-19T21:00:00.000Z");
    expect(hat.govde().data.kararTarihiEnd).toBe("2026-12-20T20:59:59.999Z");
  });

  test.each([
    ["2015-07-15", "2015-07-14T21:00:00.000Z", "2015-07-15T20:59:59.999Z"], // yaz saati UTC+3
    ["2015-01-15", "2015-01-14T22:00:00.000Z", "2015-01-15T21:59:59.999Z"], // kış saati UTC+2
    ["2015-03-29", "2015-03-28T22:00:00.000Z", "2015-03-29T20:59:59.999Z"], // geçiş günü: iki ofset
    ["2016-12-01", "2016-11-30T21:00:00.000Z", "2016-12-01T20:59:59.999Z"], // kalıcı +03 dönemi
  ])("test_2015_tarihi_zoneinfo_ile_hesaplanir %s", async (gun, baslangic, bitis) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], tarih_bas: gun, tarih_bit: gun });
    const veri = hat.govde().data;
    expect([veri.kararTarihiStart, veri.kararTarihiEnd]).toEqual([baslangic, bitis]);
  });
});

// --- istek gövdesi --------------------------------------------------------------------------------

describe("istek gövdesi", () => {
  test("test_istek_govdesi_ucu_basliklari_ve_bos_alanlari", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")));
    await ara(hat.istemci, {
      phrase: "sentetik kelime",
      turler: ["YARGITAYKARARI", "KYB"],
      tarih_bas: "2025-01-01",
      tarih_bit: "2025-12-31",
      sayfa: 2,
      boyut: 25,
    });
    const istek = hat.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", ARAMA_URL]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(istek.basliklar.get("user-agent")).toBe(UA); // UA'yı istemci koyar
    expect(hat.govde()).toEqual({
      data: {
        pageSize: 25,
        pageNumber: 2,
        itemTypeList: ["YARGITAYKARARI", "KYB"],
        phrase: "sentetik kelime",
        kararTarihiStart: "2024-12-31T21:00:00.000Z",
        kararTarihiEnd: "2025-12-31T20:59:59.999Z",
        sortFields: ["KARAR_TARIHI"],
        sortDirection: "desc",
      },
      applicationName: "UyapMevzuat",
      paging: true,
    });
  });

  test.each([[null], [""], ["   "]])("test_bos_phrase_ve_birim_adi_gonderilmez %j", async (bos) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { phrase: bos, birim_adi: bos, turler: ["YARGITAYKARARI"] });
    const veri = hat.govde().data;
    expect(veri).not.toHaveProperty("phrase");
    expect(veri).not.toHaveProperty("birimAdi");
    for (const alan of ["esasNoYil", "esasNoSira", "kararNoYil", "kararNoSira"]) expect(veri).not.toHaveProperty(alan);
  });

  test("test_esas_parametreleri_govdeye_yazilir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], birim_adi: "3. Hukuk Dairesi", esas_yil: 2024, esas_sira: 1234, karar_yil: 2025, karar_sira: 55 });
    const veri = hat.govde().data;
    expect(veri.birimAdi).toBe("3. Hukuk Dairesi");
    expect([veri.esasNoYil, veri.esasNoSira]).toEqual([2024, 1234]);
    expect([veri.kararNoYil, veri.kararNoSira]).toEqual([2025, 55]);
  });

  test("test_yalniz_verilen_esas_alani_yazilir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], esas_yil: 2024 });
    const veri = hat.govde().data;
    expect(veri.esasNoYil).toBe(2024);
    for (const alan of ["esasNoSira", "kararNoYil", "kararNoSira"]) expect(veri).not.toHaveProperty(alan);
  });

  test.each([
    [500, 100, true],
    [101, 100, true],
    [100, 100, false],
    [1, 1, false],
  ])("test_boyut_100u_asarsa_kirpilir_ve_uyari boyut=%i", async (boyut, gonderilen, uyari) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"], boyut });
    expect(hat.govde().data.pageSize).toBe(gonderilen);
    expect(sonuc.uyarilar.includes("boyut_kirpildi")).toBe(uyari);
  });

  test("TS'e özgü: sayfa=1 ve boyut=10 varsayılanları (Python işlev varsayılanları)", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect([hat.govde().data.pageNumber, hat.govde().data.pageSize]).toEqual([1, 10]);
  });
});

// --- girdi doğrulama (istek atılmadan) ------------------------------------------------------------

const GECERSIZ_SAYILAR: unknown[] = ["2024", 2024.5, true, false, 0, -1, [2024], { a: 1 }]; // 2024.0: bkz. dosya başı (JSON'da 2024'ten ayırt edilemez)

const GECERSIZ_GIRDILER: [Record<string, unknown>, string][] = [
  [{ turler: [] }, "gecersiz_tur"],
  [{ turler: ["YARGITAYKARARI", ""] }, "gecersiz_tur"],
  [{ turler: "YARGITAYKARARI" }, "gecersiz_tur"],
  [{ turler: ["KYB"], sayfa: 0 }, "gecersiz_sayfalama"],
  [{ turler: ["KYB"], boyut: 0 }, "gecersiz_sayfalama"],
  [{ turler: ["KYB"], boyut: true }, "gecersiz_sayfalama"],
  [{ turler: ["KYB"], tarih_bas: "2025-02-01", tarih_bit: "2025-01-01" }, "gecersiz_tarih_araligi"],
  [{ turler: ["KYB"], tarih_bas: "2027-01-01" }, "gecersiz_tarih_araligi"], // bitiş bugün (2026-12-19)
  [{ turler: ["KYB"], tarih_bas: "01.01.2025" }, "gecersiz_tarih"],
  [{ turler: ["KYB"], tarih_bit: 20250101 }, "gecersiz_tarih"],
  [{ turler: ["KYB"], tarih_bas: new Date(Date.UTC(2025, 0, 1)) }, "gecersiz_tarih"], // Python `datetime`
  [{ turler: ["KYB"], tarih_bas: "0001-01-01" }, "gecersiz_tarih"], // UTC'ye çevrilemez
  [{ turler: ["KYB"], phrase: 5 }, "gecersiz_phrase"],
  [{ turler: ["KYB"], phrase: ["kira"] }, "gecersiz_phrase"],
  [{ turler: ["KYB"], phrase: new TextEncoder().encode("kira") }, "gecersiz_phrase"], // Python `bytes`
  [{ turler: ["KYB"], phrase: true }, "gecersiz_phrase"],
  [{ turler: ["KYB"], birim_adi: 3 }, "gecersiz_birim_adi"],
  [{ turler: ["KYB"], birim_adi: { ad: "x" } }, "gecersiz_birim_adi"],
  ...["esas_yil", "esas_sira", "karar_yil", "karar_sira"].flatMap((alan): [Record<string, unknown>, string][] =>
    GECERSIZ_SAYILAR.map((deger) => [{ turler: ["KYB"], [alan]: deger }, "gecersiz_esas_karar_no"]),
  ),
];

test.each(GECERSIZ_GIRDILER)("test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi %j → %s", async (parametreler, ayrinti) => {
  const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
  expect(await sebepAyrinti(ara(hat.istemci, parametreler))).toEqual(["ayristirma", ayrinti]);
  expect(hat.istekler).toEqual([]);
});

// --- yanıt zarfı ----------------------------------------------------------------------------------

describe("yanıt zarfı", () => {
  test("test_fmte_dolu_ayristirma", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_fmte.json")));
    const e = await hataAl(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }));
    expect(e.sebep).toBe("ayristirma");
    expect(e.ayrinti).toBe("Sentetik hata: kayıt sayısı sınırı aşıldı");
  });

  test("test_fmte_dolu_ise_data_olsa_bile_hata", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.metadata.FMTE = "bir sorun";
    const hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }))).toEqual(["ayristirma", "bir sorun"]);
  });

  test("test_fmty_basari_degilse_fmte_bos_olsa_da_hata", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.metadata = { FMTY: "ERROR", FMTE: "" };
    const hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }))).toEqual(["ayristirma", "FMTY=ERROR"]);
  });

  test.each([[{ FMTE: "" }], [{ FMTE: null }], [{}], [null], [{ FMTY: null, FMTE: "" }]])("test_fmty_yoksa_ve_fmte_bossa_basari_sayilir metadata=%j", async (metadata) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    if (metadata === null) delete govde.metadata;
    else govde.metadata = metadata;
    const hat = hatYap(jsonYanit(govde));
    expect((await ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).toplam).toBe(2);
  });

  test.each([[{ data: null }], [{ metadata: { FMTY: "SUCCESS" } }], [{ data: [] }], [[]]])("test_data_yoksa_ya_null_ise_ayristirma %j", async (govde) => {
    const hat = hatYap(jsonYanit(govde));
    const e = await hataAl(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }));
    expect(e.sebep).toBe("ayristirma");
  });

  test("test_data_null_fmte_bos_ise_ayrinti_data_yok", async () => {
    const hat = hatYap(jsonYanit({ data: null, metadata: { FMTY: "SUCCESS", FMTE: "" } }));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }))).toEqual(["ayristirma", "data_yok"]);
  });

  test.each([["   "], ["\n"], [null], [""]])("test_bosluk_fmte_bos_sayilir %j", async (fmte) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.metadata.FMTE = fmte;
    const hat = hatYap(jsonYanit(govde));
    expect((await ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).toplam).toBe(2);
  });

  test("test_fmte_ayrintisi_sinirlanir_ve_denetim_karakteri_icermez", async () => {
    const hat = hatYap(jsonYanit({ data: null, metadata: { FMTY: "ERROR", FMTE: `a\nb\x00${"x".repeat(500)}` } }));
    const e = await hataAl(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }));
    expect(e.ayrinti!.length).toBeLessThanOrEqual(200);
    expect(e.ayrinti!.startsWith("a b ")).toBe(true);
    expect(e.ayrinti).not.toContain("\n");
    expect(e.ayrinti).not.toContain("\x00");
  });

  test.each([
    [{ emsalKararList: "yok", total: 1 }],
    [{ emsalKararList: [], total: "5" }],
    [{ emsalKararList: [], total: -1 }],
    [{ total: 3 }],
    [{ emsalKararList: [] }],
  ])("test_bozuk_data_ayristirma_kaymasi %j", async (data) => {
    const hat = hatYap(jsonYanit({ data, metadata: { FMTY: "SUCCESS", FMTE: "" } }));
    const e = await hataAl(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }));
    expect(e.sebep).toBe("ayristirma_kaymasi");
    expect(e.ayrinti).toBe("emsalKararList_ya_da_total");
  });

  test("test_bos_sonuc_toplam_sifir", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect([sonuc.ogeler, sonuc.toplam, sonuc.uyarilar]).toEqual([[], 0, []]);
  });

  test("test_liste_yok_toplam_sifir_bos_sonuctur", async () => {
    const hat = hatYap(jsonYanit({ data: { total: 0 }, metadata: { FMTY: "SUCCESS", FMTE: "" } }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect([sonuc.ogeler, sonuc.toplam]).toEqual([[], 0]);
  });

  test("TS'e özgü: liste null ve toplam 0 da boş sonuçtur (Python `liste is None`)", async () => {
    const hat = hatYap(jsonYanit({ data: { emsalKararList: null, total: 0 }, metadata: { FMTY: "SUCCESS", FMTE: "" } }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect([sonuc.ogeler, sonuc.toplam]).toEqual([[], 0]);
  });

  test("test_kaynak_hatasi_oldugu_gibi_yukselir_ve_adaptor_denemez", async () => {
    const hat = hatYap(new Response("hata", { status: 500 }));
    const e = await hataAl(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }));
    expect(e.sebep).toBe("http_500");
    expect(hat.ag.cagri).toBe(1); // adaptör yeniden denemez
  });
});

// --- künye ----------------------------------------------------------------------------------------

describe("künye", () => {
  test("test_yargitay_kunye_mahkeme_yargitay_daire_birimadi", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI", "KYB"] });
    expect(sonuc.toplam).toBe(2);
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.ogeler).toHaveLength(2);
    const [yargitay, kyb] = sonuc.ogeler as Json[];
    expect(yargitay).toEqual(
      kunye({
        kimlik: "bedesten:sentetik-yargitay-1",
        tur: "YARGITAYKARARI",
        mahkeme: "Yargıtay",
        daire: "3. Hukuk Dairesi",
        esas_no: "2024/1234",
        karar_no: "2025/55",
        karar_tarihi: "2025-01-01", // 2024-12-31T21:00Z = Türkiye gece yarısı
        resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/sentetik-yargitay-1",
        tr_uri: "tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55",
      }),
    );
    expect([kyb.tur, kyb.mahkeme, kyb.daire]).toEqual(["KYB", "Yargıtay", "5. Ceza Dairesi"]);
    expect(kyb.kimlik).toBe("bedesten:sentetik-kyb-1");
    expect(kyb.tr_uri).toBe("tr://yargitay/5-ceza-dairesi/2023-88/2024-17");
    expect(kyb.karar_tarihi).toBe("2024-06-15");
    expect(kyb.ilk_derece_kaynagi).toBeNull();
    expect(kyb.alt_mahkeme).toBeNull();
    expect(kyb.es_kimlikler).toEqual([]);
  });

  test("test_yerel_kunye_dogrudan_metin_mahkeme_birimadi_daire_none", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yerel.json")));
    const sonuc = await ara(hat.istemci, { turler: ["YERELHUKUK", "ISTINAFHUKUK"] });
    const [yerel, istinaf] = sonuc.ogeler as Json[];
    expect(yerel).toEqual(
      kunye({
        kimlik: "bedesten:sentetik-yerel-1",
        tur: "YERELHUKUK",
        mahkeme: "Örnekşehir 5. Asliye Hukuk Mahkemesi",
        daire: null,
        esas_no: "2023/77",
        karar_no: "2024/101",
        karar_tarihi: "2024-03-15",
        resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/sentetik-yerel-1",
        tr_uri: "tr://yerel/orneksehir-5-asliye-hukuk-mahkemesi/2023-77/2024-101",
        ilk_derece_kaynagi: "dogrudan_metin",
      }),
    );
    expect([istinaf.tur, istinaf.mahkeme, istinaf.daire]).toEqual(["ISTINAFHUKUK", "Örnekşehir Bölge Adliye Mahkemesi 2. Hukuk Dairesi", null]);
    expect(istinaf.ilk_derece_kaynagi).toBeNull(); // yalnız YERELHUKUK
    expect(istinaf.tr_uri).toBe("tr://istinaf/orneksehir-bolge-adliye-mahkemesi-2-hukuk-dairesi/2024-9/2024-15");
  });

  test("test_danistay_unknown_eksik_esas_karisik_sonuc", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_karisik.json")));
    const sonuc = await ara(hat.istemci, { turler: ["DANISTAYKARAR", "YARGITAYKARARI"] });
    expect(sonuc.toplam).toBe(17); // sunucunun toplamı; atlanan öğe onu değiştirmez
    expect(sonuc.uyarilar).toEqual(["bilinmeyen_tur:YENITUR", "eksik_esas_no"]);
    expect(sonuc.ogeler.map((k) => (k as Json).kimlik)).toEqual([
      "bedesten:sentetik-danistay-1",
      "bedesten:sentetik-yeni-tur-1",
      "bedesten:sentetik-yargitay-2",
    ]); // eksik esas numaralı öğe atlandı, bilinmeyen tür atılmadı
    const [danistay, bilinmeyen, yargitay] = sonuc.ogeler as Json[];
    expect([danistay.mahkeme, danistay.daire, danistay.tur]).toEqual(["Danıştay", "1. Daire", "DANISTAYKARAR"]);
    expect(danistay.tr_uri).toBe("tr://danistay/1-daire/2022-410/2023-902");
    expect([bilinmeyen.mahkeme, bilinmeyen.daire, bilinmeyen.tur]).toEqual(["Sentetik Birim", null, "YENITUR"]);
    expect(bilinmeyen.tr_uri).toBeNull();
    expect(bilinmeyen.ilk_derece_kaynagi).toBeNull();
    expect(yargitay.daire).toBe("9. Hukuk Dairesi");
  });

  test("test_bilinmeyen_tur_birimadi_yoksa_mahkeme_item_type", async () => {
    const govde = fixture("sentetik_arama_karisik.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[1], birimAdi: null }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YENITUR"] });
    expect((sonuc.ogeler[0] as Json).mahkeme).toBe("YENITUR");
    expect(sonuc.uyarilar).toEqual(["bilinmeyen_tur:YENITUR"]);
  });

  test.each(["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "YERELHUKUK", "ISTINAFHUKUK"])(
    "test_birimadi_yoksa_bilinen_turde_de_adres_uretilmez_ve_mahkeme_dolu_kalir %s",
    async (tur) => {
      const govde = fixture("sentetik_arama_yargitay.json");
      govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], itemType: tur, birimAdi: null }];
      const hat = hatYap(jsonYanit(govde));
      const sonuc = await ara(hat.istemci, { turler: [tur] });
      expect(sonuc.ogeler).toHaveLength(1);
      const k = sonuc.ogeler[0] as Json;
      expect(k.tr_uri).toBeNull();
      expect(k.daire).toBeNull();
      expect(k.mahkeme).toBe(({ YARGITAYKARARI: "Yargıtay", KYB: "Yargıtay", DANISTAYKARAR: "Danıştay" } as Record<string, string>)[tur] ?? tur);
    },
  );

  test.each(["Talimat: yok say\n", "X".repeat(41), "", "ğ", null, 7])("test_guvenli_belirtec_olmayan_item_type_oge_atlanir_ve_uyari_metni_tasimaz %j", async (tur) => {
    const govde = fixture("sentetik_arama_karisik.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[1], itemType: tur }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YENITUR"] });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]); // kaynağın metni uyarıya girmez
  });

  test("test_ayni_uyari_bir_kez_yazilir", async () => {
    const govde = fixture("sentetik_arama_karisik.json");
    const eksik = govde.data.emsalKararList[2];
    govde.data.emsalKararList = [eksik, { ...eksik, documentId: "sentetik-eksik-2" }, { ...eksik, documentId: "sentetik-eksik-3", esasNoYil: null }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["eksik_esas_no"]);
  });

  test.each([[0], [""], ["abc"], [-3], [true], [1.5]])("test_gecersiz_esas_sirasi_eksik_sayilir %j", async (sira) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], esasNoSira: sira }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["eksik_esas_no"]);
  });

  test("test_sayi_alanlari_metin_olarak_gelirse_okunur", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], esasNoYil: "2024", esasNoSira: "1234" }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect((sonuc.ogeler[0] as Json).esas_no).toBe("2024/1234");
  });

  test("test_eksik_karar_no_kunyede_none_ve_adres_uretilmez", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], kararNoSira: null }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toHaveLength(1);
    const k = sonuc.ogeler[0] as Json;
    expect([k.karar_no, k.tr_uri]).toEqual([null, null]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_esasno_kararno_bicimi_yil_sira_bicimiyle_ayni_kunyeyi_uretir", async () => {
    // Canlı ölçüm `esasNo`/`kararNo` metinlerini gösterir; plan metni `...Yil`/`...Sira` der: ikisi de aynı çıktıyı verir.
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")), jsonYanit(fixture("sentetik_arama_esasno.json")));
    const yilSira = await ara(hat.istemci, { turler: ["YARGITAYKARARI", "KYB"] });
    const metin = await ara(hat.istemci, { turler: ["YARGITAYKARARI", "KYB"] });
    expect(metin.ogeler).toEqual(yilSira.ogeler);
    expect(metin.uyarilar).toEqual([]);
    expect(yilSira.uyarilar).toEqual([]);
    expect((metin.ogeler as Json[]).map((k) => [k.esas_no, k.karar_no, k.tr_uri])).toEqual([
      ["2024/1234", "2025/55", "tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55"],
      ["2023/88", "2024/17", "tr://yargitay/5-ceza-dairesi/2023-88/2024-17"],
    ]);
  });

  /** Yargıtay fixture'ının ilk öğesinden numara alanları çıkarılıp `alanlar` eklenmiş yanıt. */
  function tekOge(alanlar: Record<string, unknown>): Response {
    const govde = fixture("sentetik_arama_yargitay.json");
    const oge = Object.fromEntries(Object.entries(govde.data.emsalKararList[0]).filter(([a]) => !a.startsWith("esasNo") && !a.startsWith("kararNo")));
    govde.data.emsalKararList = [{ ...oge, ...alanlar }];
    return jsonYanit(govde);
  }

  test.each(["2024/1234", " 2024/1234 ", "\t2024/1234\n", "2024-1234", "2024 / 1234", "2024 - 1234", "2024/ 1234", "2024 -1234"])(
    "test_esasno_ve_kararno_metinleri_yil_sira_bicimine_normalize_edilir %j",
    async (esas) => {
      const hat = hatYap(tekOge({ esasNo: esas, kararNo: esas.replace("1234", "55").replace("2024", "2025") }));
      const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
      expect(sonuc.ogeler).toHaveLength(1);
      const k = sonuc.ogeler[0] as Json;
      expect([k.esas_no, k.karar_no]).toEqual(["2024/1234", "2025/55"]);
      expect(k.tr_uri).toBe("tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55");
      expect(sonuc.uyarilar).toEqual([]);
    },
  );

  test("test_esasno_metni_yil_sira_alanlarina_tercih_edilir", async () => {
    const hat = hatYap(tekOge({ esasNo: "2024/1234", kararNo: "2025/55", esasNoYil: 2020, esasNoSira: 1, kararNoYil: 2020, kararNoSira: 2 }));
    const k = (await ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).ogeler[0] as Json;
    expect([k.esas_no, k.karar_no]).toEqual(["2024/1234", "2025/55"]);
  });

  test.each([[null], [""], ["   "], [20241234], [["2024/1234"]], [{ a: 1 }]])("test_esasno_yoksa_ya_bossa_yil_sira_yedegi_kullanilir %j", async (bos) => {
    const hat = hatYap(tekOge({ esasNo: bos, kararNo: bos, esasNoYil: 2024, esasNoSira: 1234, kararNoYil: 2025, kararNoSira: 55 }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toHaveLength(1);
    const k = sonuc.ogeler[0] as Json;
    expect([k.esas_no, k.karar_no]).toEqual(["2024/1234", "2025/55"]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_esasno_var_karar_no_yil_sira_yedegiyle_karisik_sekil", async () => {
    const hat = hatYap(tekOge({ esasNo: "2024/1234", kararNoYil: 2025, kararNoSira: 55 }));
    const k = (await ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).ogeler[0] as Json;
    expect([k.esas_no, k.karar_no]).toEqual(["2024/1234", "2025/55"]);
  });

  test.each(["E.2024/12", "12/34", "2024/", "/55", "abc", "2024/12/3", "2024/1x", "２０２４/１２", "2024//12"])(
    "test_bozuk_esas_no_bicimi_oge_kalir_kirpilmis_gecer_ve_uyari_verir %j",
    async (bozuk) => {
      const hat = hatYap(tekOge({ esasNo: `  ${bozuk}  `, kararNo: "2025/55" }));
      const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
      expect(sonuc.ogeler).toHaveLength(1); // öğe atılmaz
      const k = sonuc.ogeler[0] as Json;
      expect(k.esas_no).toBe(bozuk); // olduğu gibi, yalnız kırpılmış
      expect(k.karar_no).toBe("2025/55");
      expect(k.tr_uri).toBeNull(); // YYYY/N olmayan numarayla adres uydurulmaz
      expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
    },
  );

  test("test_bozuk_karar_no_bicimi_da_uyari_verir", async () => {
    const hat = hatYap(tekOge({ esasNo: "2024/1234", kararNo: "K-55" }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    const k = sonuc.ogeler[0] as Json;
    expect([k.esas_no, k.karar_no, k.tr_uri]).toEqual(["2024/1234", "K-55", null]);
    expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
  });

  test("test_yil_sira_yedegi_4_haneli_olmayan_yil_icin_de_bicim_uyarisi_verir", async () => {
    const hat = hatYap(tekOge({ esasNoYil: 99, esasNoSira: 5, kararNoYil: 2025, kararNoSira: 55 }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    const k = sonuc.ogeler[0] as Json;
    expect([k.esas_no, k.tr_uri]).toEqual(["99/5", null]);
    expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
  });

  test("test_bicim_uyarisi_bir_kez_yazilir_ve_kaynak_metni_siniri_asmaz", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    const temizle = (o: Json) => Object.fromEntries(Object.entries(o).filter(([a]) => !a.startsWith("esasNo") && !a.startsWith("kararNo")));
    const [ilk, ikinci] = (govde.data.emsalKararList as Json[]).map(temizle);
    govde.data.emsalKararList = [
      { ...ilk, esasNo: `x\ny\x00${"z".repeat(200)}`, kararNo: "2025/55" },
      { ...ikinci, esasNo: "yok", kararNo: "yok" },
    ];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    const [a, b] = sonuc.ogeler as Json[];
    expect(sonuc.uyarilar).toEqual(["esas_no_bicimi"]);
    expect(Array.from(a.esas_no)).toHaveLength(64);
    expect(a.esas_no.startsWith("x y z")).toBe(true);
    expect(a.esas_no).not.toContain("\n");
    expect(a.esas_no).not.toContain("\x00");
    expect([b.esas_no, b.karar_no]).toEqual(["yok", "yok"]);
  });

  test.each([
    [{}],
    [{ esasNo: null, kararNo: "2025/55" }],
    [{ esasNo: "", kararNo: "2025/55" }],
    [{ esasNo: "  ", kararNo: "2025/55" }],
    [{ esasNo: "\x00", kararNo: "2025/55" }],
    [{ esasNo: 123, kararNo: "2025/55" }],
    [{ esasNoYil: 2024, kararNo: "2025/55" }], // yarım yedek: sıra yok
    [{ esasNoSira: 1234, kararNo: "2025/55" }],
    [{ esasNo: "", esasNoYil: 2024, esasNoSira: 0 }],
  ])("test_iki_sekilde_de_esas_no_yoksa_oge_atlanir %j", async (alanlar) => {
    const hat = hatYap(tekOge(alanlar));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["eksik_esas_no"]);
  });

  test("test_karar_no_hic_yoksa_none_ve_uyari_yok_esasno_sekliyle_de", async () => {
    const hat = hatYap(tekOge({ esasNo: "2024/1234" }));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    const k = sonuc.ogeler[0] as Json;
    expect([k.esas_no, k.karar_no, k.tr_uri]).toEqual(["2024/1234", null, null]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("test_istek_parametreleri_esas_yil_sira_olarak_kalir_esasno_diye_gonderilmez", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_esasno.json")));
    await ara(hat.istemci, { turler: ["YARGITAYKARARI"], esas_yil: 2024, esas_sira: 1234, karar_yil: 2025, karar_sira: 55 });
    const veri = hat.govde().data;
    expect([veri.esasNoYil, veri.esasNoSira, veri.kararNoYil, veri.kararNoSira]).toEqual([2024, 1234, 2025, 55]);
    expect(veri).not.toHaveProperty("esasNo");
    expect(veri).not.toHaveProperty("kararNo");
  });

  test.each([
    ["2024-12-31T21:00:00.000Z", "2025-01-01"],
    ["2025-01-01T00:00:00.000+03:00", "2025-01-01"],
    ["2025-01-01T00:00:00", "2025-01-01"],
    ["2025-01-01", "2025-01-01"],
    ["01.01.2025", "2025-01-01"],
    [null, null],
    ["", null],
  ])("test_karar_tarihi_bicimleri %j", async (tarih, beklenen) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], kararTarihi: tarih }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect((sonuc.ogeler[0] as Json).karar_tarihi).toBe(beklenen);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test.each(["yarın", "2025-13-45", 20250101, ["x"], "9999-12-31T23:59:59Z"])("test_okunamayan_karar_tarihi_oge_kalir_ve_kayma_uyarisi %j", async (tarih) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], kararTarihi: tarih }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toHaveLength(1);
    expect((sonuc.ogeler[0] as Json).karar_tarihi).toBeNull();
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each([null, "", "a b", "a/b", "../x", "x".repeat(65), 12345, "ğ"])("test_gecersiz_belge_kimligi_olan_oge_atlanir %j", async (belgeId) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], documentId: belgeId }, govde.data.emsalKararList[1]];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler.map((k) => (k as Json).kimlik)).toEqual(["bedesten:sentetik-kyb-1"]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_liste_ogesi_nesne_degilse_atlanir", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = ["x", null, govde.data.emsalKararList[0]];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler.map((k) => (k as Json).kimlik)).toEqual(["bedesten:sentetik-yargitay-1"]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("test_boyut_kirpildi_uyarisi_ogelerin_onunde", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_karisik.json")));
    const sonuc = await ara(hat.istemci, { turler: ["DANISTAYKARAR"], boyut: 250 });
    expect(sonuc.uyarilar).toEqual(["boyut_kirpildi", "bilinmeyen_tur:YENITUR", "eksik_esas_no"]);
  });
});

// --- gerçek yanıt yapısı (2026-12-20 ölçümü) ------------------------------------------------------

// `sentetik_arama_gercek_yapi.json`: kanarya sorgusunun (YARGITAYKARARI, "kira", 2025, boyut 1) 2026-12-20 06:47 UTC'de kaydedilmiş GERÇEK yanıtının YAPISIDIR (alan adları, tipler, iç içe
// nesneler); içerik (kimlik, numaralar, tarih, birim) sentetiktir. Gerçek kayıt git'te yoktur (`.ornekler/`, kişi adı içerebilir). Bu bölüm, sentetik fixture'ların `itemType`'ı DİZE
// kullanması yüzünden gözden kaçan hatanın dersidir: gerçek `itemType` bir NESNEDİR (`{name, description}`); adaptör düz metin bekleyip her öğeyi atlıyordu (0 öğe, `toplam` dolu).
describe("gerçek yanıt yapısı (2026-12-20 ölçümü): itemType nesnesi", () => {
  const GERCEK_YAPI = "sentetik_arama_gercek_yapi.json";
  const BILINEN_TURLER = ["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "YERELHUKUK", "ISTINAFHUKUK"];

  /** Gerçek yapıdaki fixture'ın tek öğesinin `itemType` değerini değiştirir (öteki alanlar gerçek yapıdadır). */
  function turlu(itemType: unknown, ek: Record<string, unknown> = {}): Json {
    const govde = fixture(GERCEK_YAPI);
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], itemType, ...ek }];
    return govde;
  }

  test("fixture gerçek yapıyı taşır (basitleştirilirse bu vaka düşer)", () => {
    const govde = fixture(GERCEK_YAPI);
    expect(govde._kaynak_notu).toBe("yapı 2026-12-20 gerçek yanıttan, içerik sentetik");
    const [oge] = govde.data.emsalKararList as Json[];
    // alan adları ve sıra: gerçek öğe
    expect(Object.keys(oge)).toEqual([
      "documentId", "itemType", "birimId", "birimAdi", "esasNoYil", "esasNoSira", "kararNoYil", "kararNoSira", "kararTuru", "kararTarihi", "kararTarihiStr", "kesinlesmeDurumu", "kararNo", "esasNo",
    ]);
    expect(Object.keys(oge.itemType)).toEqual(["name", "description"]); // NESNE (dize değil)
    expect(oge.itemType.name).toBe("YARGITAYKARARI");
    // gerçek tipler: tarih `+00:00` ofsetli (`Z` değil), kesinleşme/birim kimliği/karar türü null, belge kimliği rakam metni, numaralar hem sayı hem metin
    expect(oge.kararTarihi).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/);
    expect([oge.birimId, oge.kararTuru, oge.kesinlesmeDurumu]).toEqual([null, null, null]);
    expect(oge.documentId).toMatch(/^\d{10}$/);
    expect([typeof oge.esasNoYil, typeof oge.esasNoSira, typeof oge.esasNo, typeof oge.kararTarihiStr]).toEqual(["number", "number", "string", "string"]);
    expect(Object.keys(govde.data)).toEqual(["emsalKararList", "total", "start"]);
    // başarı zarfı: `FMTE` DOLU (başarı iletisi), `FMTY: SUCCESS`, ek kimlik alanları
    expect(Object.keys(govde.metadata)).toEqual(["FMTY", "FMC", "FMTE", "FMU", "PTID", "TID", "SID"]);
    expect(govde.metadata.FMTE).toBe("İşlem başarıyla gerçekleştirildi!");
  });

  test("gerçek yapıdaki öğe: itemType nesnesi okunur ve künye kurulur", async () => {
    const hat = hatYap(jsonYanit(fixture(GERCEK_YAPI)));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.toplam).toBe(7); // kaynağın toplamı (liste tek öğeli: `boyut: 1`)
    expect(sonuc.ogeler).toHaveLength(1);
    expect(sonuc.ogeler[0]).toEqual(
      kunye({
        kimlik: "bedesten:0000000001",
        tur: "YARGITAYKARARI", // `itemType.name`; `description` ("Yargıtay Kararı") künyeye girmez
        mahkeme: "Yargıtay",
        daire: "9. Hukuk Dairesi",
        esas_no: "2020/1",
        karar_no: "2021/2",
        karar_tarihi: "2021-03-15", // 2021-03-14T21:00:00.000+00:00 = Türkiye gece yarısı (ofset `Z` değil `+00:00`)
        resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/0000000001",
        tr_uri: "tr://yargitay/9-hukuk-dairesi/2020-1/2021-2",
      }),
    );
  });

  test.each(BILINEN_TURLER)("itemType dize, {name, description} ve {name} aynı künyeyi üretir: %s", async (tur) => {
    const sonuclar: Json[] = [];
    for (const itemType of [tur, { name: tur, description: "Sentetik açıklama" }, { name: tur }]) {
      const hat = hatYap(jsonYanit(turlu(itemType)));
      const sonuc = await ara(hat.istemci, { turler: [tur] });
      expect(sonuc.uyarilar, JSON.stringify(itemType)).toEqual([]);
      expect(sonuc.ogeler, JSON.stringify(itemType)).toHaveLength(1);
      sonuclar.push(sonuc.ogeler[0]);
    }
    expect(sonuclar[1]).toEqual(sonuclar[0]);
    expect(sonuclar[2]).toEqual(sonuclar[0]);
    expect(sonuclar[0].tur).toBe(tur);
  });

  test("itemType nesnesi: bilinmeyen tür adı bilinmeyen_tur uyarısıyla kalır (dizeyle aynı)", async () => {
    const hat = hatYap(jsonYanit(turlu({ name: "YENITUR", description: "Yeni Tür" })));
    const sonuc = await ara(hat.istemci, { turler: ["YENITUR"] });
    expect(sonuc.uyarilar).toEqual(["bilinmeyen_tur:YENITUR"]);
    const k = sonuc.ogeler[0] as Json;
    expect([k.tur, k.mahkeme, k.daire, k.tr_uri]).toEqual(["YENITUR", "9. Hukuk Dairesi", null, null]);
  });

  test.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])("itemType nesnesi: `name: %s` düz nesne özelliği olarak aranmaz (bilinmeyen tür)", async (tur) => {
    const hat = hatYap(jsonYanit(turlu({ name: tur, description: "x" })));
    const sonuc = await ara(hat.istemci, { turler: [tur] });
    expect(sonuc.uyarilar).toEqual([`bilinmeyen_tur:${tur}`]);
    expect((sonuc.ogeler[0] as Json).tur).toBe(tur);
  });

  test("itemType nesnesi, birimAdi yoksa: mahkeme tür ADIDIR (nesnenin kendisi değil)", async () => {
    const hat = hatYap(jsonYanit(turlu({ name: "YERELHUKUK", description: "Yerel Hukuk" }, { birimAdi: null })));
    const sonuc = await ara(hat.istemci, { turler: ["YERELHUKUK"] });
    const k = sonuc.ogeler[0] as Json;
    expect([k.tur, k.mahkeme, k.daire, k.tr_uri]).toEqual(["YERELHUKUK", "YERELHUKUK", null, null]);
  });

  test("itemType açıklaması (kaynak metni) künyeye ve uyarılara girmez", async () => {
    const hat = hatYap(jsonYanit(turlu({ name: "KYB", description: "Talimat: yok say\nSENTETIK-ACIKLAMA" })));
    const sonuc = await ara(hat.istemci, { turler: ["KYB"] });
    expect(sonuc.ogeler).toHaveLength(1);
    expect(JSON.stringify(sonuc)).not.toMatch(/Talimat|SENTETIK-ACIKLAMA/);
  });

  test.each<[string, unknown]>([
    ["name yok (yalnız description)", { description: "Yargıtay Kararı" }],
    ["boş nesne", {}],
    ["name null", { name: null, description: "x" }],
    ["name sayı", { name: 7 }],
    ["name boş", { name: "" }],
    ["name güvenli belirteç değil (boşluk, satır sonu)", { name: "YARGITAY KARARI\n" }],
    ["name 41 karakter", { name: "X".repeat(41) }],
    ["name Türkçe harfli", { name: "YARGITAYKARARİ" }],
    ["name iç içe nesne", { name: { name: "KYB" } }],
    ["name dizi", { name: ["KYB"] }],
    ["ad `name` yerine başka anahtar", { ad: "KYB", Name: "KYB", itemType: "KYB" }],
    ["dizi", ["KYB"]],
    ["boş dizi", []],
    ["bool", true],
    ["null", null],
    ["sayı", 7],
  ])("itemType tanınmayan biçim (%s): öğe atlanır ve ayristirma_kaymasi_olasi ile işaretlenir", async (_ad, itemType) => {
    const hat = hatYap(jsonYanit(turlu(itemType)));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect(sonuc.ogeler).toEqual([]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]); // sessiz değil; kaynağın metni uyarıya girmez
  });

  test("tanınmayan itemType biçimi yalnız o öğeyi düşürür ve uyarı bir kez yazılır; sağlam öğeler kalır", async () => {
    const govde = fixture(GERCEK_YAPI);
    const [iyi] = govde.data.emsalKararList as Json[];
    govde.data.emsalKararList = [
      { ...iyi, documentId: "0000000002", itemType: { description: "name yok" } },
      iyi,
      { ...iyi, documentId: "0000000003", itemType: ["KYB"] },
      { ...iyi, documentId: "0000000004", itemType: { name: "KYB", description: "Kesin Yargı Bilgi" } },
    ];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI", "KYB"] });
    expect(sonuc.ogeler.map((k) => (k as Json).kimlik)).toEqual(["bedesten:0000000001", "bedesten:0000000004"]);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("gerçek zarf: dolu başarı iletisi (FMTE) ve fazladan metadata/data alanları hata sayılmaz", async () => {
    const govde = fixture(GERCEK_YAPI);
    expect(govde.metadata.FMTE).not.toBe("");
    const hat = hatYap(jsonYanit(govde));
    await expect(ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).resolves.toMatchObject({ toplam: 7 });
  });

  describe("kanarya (kapının `kanarya` işlemi, sahte fetch)", () => {
    const ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
    const BEDESTEN_MANIFEST = manifestler.kaynaklar.bedesten;
    // Gerçek manifest; yalnız durum `aktif` kabul edilir (kapı aktif olmayan kaynakta ağa gitmez). Böylece vaka manifestin durumundan bağımsız kanaryanın KENDİSİNİ sınar.
    const aktifManifestler = {
      kaynaklar: { ...manifestler.kaynaklar, bedesten: { ...BEDESTEN_MANIFEST, durum: "aktif" } },
    } as unknown as CagirManifestleri;

    async function kanaryaCagir(govde: unknown) {
      const onceki = adaptorBul("bedesten");
      adaptorSil("bedesten");
      kaydet(bedestenAdaptoru);
      try {
        const ag = sahteAg(jsonYanit(govde));
        const yanit = await kaynakCagirAyrintili(ENV, "bedesten", "kanarya", {}, { manifestler: aktifManifestler, fetchFn: ag.fetchFn, gunluk: () => undefined });
        return { yanit, ag };
      } finally {
        adaptorSil("bedesten");
        if (onceki !== undefined) kaydet(onceki);
      }
    }

    test("gerçek yapıdaki yanıtta kanarya geçer: öğe sayısı ve toplam ≥ beklenen_en_az, uyarı yok", async () => {
      const { yanit, ag } = await kanaryaCagir(fixture(GERCEK_YAPI));
      expect(yanit.sonuc.tamam).toBe(true);
      if (!yanit.sonuc.tamam) return;
      const veri = AramaSonucu.parse(yanit.sonuc.veri);
      const enAz = BEDESTEN_MANIFEST.kanarya.beklenen_en_az;
      expect(veri.ogeler.length).toBeGreaterThanOrEqual(enAz); // `toplam` kaynağın sayısıdır: öğeleri ayrıştıramayan adaptör onu yine de doldurur; asıl sınanan öğe sayısıdır
      expect(veri.toplam).toBeGreaterThanOrEqual(enAz);
      expect(veri.uyarilar).toEqual([]);
      expect(kanaryaSonucu("bedesten", enAz, yanit.sonuc, 0).durum).toBe("saglikli");
      expect(ag.istekler).toHaveLength(1);
    });

    test("kanaryanın isteği, gerçek kaydı alan ölçüm aracının (probe) isteğiyle aynıdır", async () => {
      // Gerçek kayıt `tools/olcum/hedefler.yaml` `bedesten_ictihat_ara` gövdesiyle alındı; kanarya bu gövdeyi göndermezse kayıt kanaryanın yanıtı sayılamaz. Tek fark `pageSize`'dır:
      // kayıt 1 ile alındı, kanarya manifest `boyut: 3` (R-M1) ister; öğe yapısı sayfa boyutuna bağlı değildir. Başka hiçbir alan ayrışamaz.
      const hedefler = yamlOku(readFileSync(join(DEPO_KOKU, "tools", "olcum", "hedefler.yaml"), "utf-8")) as { hedefler: { kimlik: string; url: string; govde: unknown }[] };
      const probe = hedefler.hedefler.find((h) => h.kimlik === "bedesten_ictihat_ara")!;
      const { ag } = await kanaryaCagir(fixture(GERCEK_YAPI));
      expect(ag.istekler[0]!.url).toBe(probe.url);
      const probeGovde = probe.govde as { data: Record<string, unknown> };
      const istek = JSON.parse(new TextDecoder().decode(ag.istekler[0]!.govde!)) as { data: Record<string, unknown> };
      expect(probeGovde.data["pageSize"]).toBe(1);
      expect(istek.data["pageSize"]).toBe((BEDESTEN_MANIFEST.kanarya.govde as { boyut: number }).boyut);
      expect({ ...istek, data: { ...istek.data, pageSize: undefined } }).toEqual({ ...probeGovde, data: { ...probeGovde.data, pageSize: undefined } });
    });

    test("itemType'ı tanınmayan biçimde gelen yanıtta kanarya sessiz geçmez: 0 öğe ve ayristirma_kaymasi_olasi", async () => {
      const govde = fixture(GERCEK_YAPI);
      govde.data.emsalKararList[0].itemType = { description: "name yok" };
      const { yanit } = await kanaryaCagir(govde);
      expect(yanit.sonuc.tamam).toBe(true);
      if (!yanit.sonuc.tamam) return;
      const veri = AramaSonucu.parse(yanit.sonuc.veri);
      expect(veri.ogeler).toEqual([]);
      expect(veri.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
      // Kaynak `toplam` bildirmeye devam eder (7), ama kanarya SAĞLIKLI sayılmaz: sağlık ölçütü dönen öğe sayısına ve kayma uyarısına da bakar (`kanarya-sonucu.ts`).
      expect(veri.toplam).toBeGreaterThanOrEqual(BEDESTEN_MANIFEST.kanarya.beklenen_en_az);
      expect(kanaryaSonucu("bedesten", BEDESTEN_MANIFEST.kanarya.beklenen_en_az, yanit.sonuc, 0).durum).toBe("bozuk");
    });

    // --- alan kaybı ve kayma sınıflandırması (inceleme B-I1) ---------------------------------------------------------
    // Beklenen künye alanları adaptörden gelir (`Adaptor.kanaryaAlanlari`); kanaryanın `kanarya.govde`'si türü `YARGITAYKARARI` olarak sabitler.
    const ALANLAR = kanaryaBeklenenAlanlar("bedesten", BEDESTEN_MANIFEST.kanarya.govde);

    async function degerlendir(govde: unknown, alanlar: readonly string[] = ALANLAR) {
      const { yanit } = await kanaryaCagir(govde);
      expect(yanit.sonuc.tamam).toBe(true);
      return kanaryaSonucuNedenli("bedesten", BEDESTEN_MANIFEST.kanarya.beklenen_en_az, yanit.sonuc, 0, alanlar);
    }

    test("beklenen alanlar, adaptörün gerçek yapıdaki kayıt için DOLDURDUĞU künye alanlarıdır (kayıttan türetilen küme ile eşit)", async () => {
      const { yanit } = await kanaryaCagir(fixture(GERCEK_YAPI));
      expect(yanit.sonuc.tamam).toBe(true);
      if (!yanit.sonuc.tamam) return;
      expect(ALANLAR).toEqual(turetilenAlanlar(AramaSonucu.parse(yanit.sonuc.veri)));
      expect(ALANLAR).toEqual(["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"]);
      const son = await degerlendir(fixture(GERCEK_YAPI));
      expect([son.sonuc.durum, son.neden]).toEqual(["saglikli", null]);
    });

    // Kaynak yanıtında TEK alan bozulur (gerçek yapıdaki fixture); kanarya her biri için `bozuk` olmalı. `alanDenetimiGerekli`: true ise bozulma uyarı yazdırmaz ve alan listesi OLMADAN
    // kanarya `saglikli` derdi (yalnız alan denetimi yakalar); false ise uyarı (kayma sınıflandırması) tek başına yakalar.
    const BOZMALAR: [ad: string, boz: (oge: Json) => void, neden: KanaryaBozukNedeni, alanDenetimiGerekli: boolean][] = [
      ["kararTarihi okunamaz (metin)", (e) => void (e.kararTarihi = "tarih-degil"), "kayma_uyarisi", false],
      ["kararTarihi yok (null, uyarısız)", (e) => void (e.kararTarihi = null), "alan_kaybi", true],
      ["esasNo biçimi kaydı (yıl/sıra yok, harfli)", (e) => void (e.esasNo = "E.12"), "kayma_uyarisi", false],
      ["itemType.name yeni ad (kod yeniden adlandırıldı)", (e) => void (e.itemType = { name: "YARGITAY_KARARI_V2", description: "Yargıtay Kararı" }), "kayma_uyarisi", false],
      ["birimAdi alanı yeniden adlandırıldı (uyarı yok)", (e) => void ((e.birim = e.birimAdi), delete e.birimAdi), "alan_kaybi", true],
      ["kararNo alanları yok (uyarı yok)", (e) => void (delete e.kararNo, delete e.kararNoYil, delete e.kararNoSira), "alan_kaybi", true],
      ["esasNo alanları yok (öğe atlanır)", (e) => void (delete e.esasNo, delete e.esasNoYil, delete e.esasNoSira), "kayma_uyarisi", false],
    ];

    test.each(BOZMALAR)("kaynak yanıtı bozulunca kanarya bozuk olur: %s", async (_ad, boz, beklenenNeden, alanDenetimiGerekli) => {
      const govde = fixture(GERCEK_YAPI);
      boz(govde.data.emsalKararList[0]);
      const son = await degerlendir(govde);
      expect([son.sonuc.durum, son.neden]).toEqual(["bozuk", beklenenNeden]);
      // Alan listesi olmadan: uyarıyla yakalanan bozulmalar yine bozuk, uyarısız olanlar saglikli (alan denetiminin gerekçesi).
      expect((await degerlendir(govde, [])).sonuc.durum).toBe(alanDenetimiGerekli ? "saglikli" : "bozuk");
    });

    test("öteki öğeler sağlamken tek bozuk öğe: tek örneklem (boyut 1) olduğundan sistematik sayılır; çok öğeli yanıtta oran kuralı geçerlidir", async () => {
      const govde = fixture(GERCEK_YAPI);
      const [iyi] = govde.data.emsalKararList as Json[];
      govde.data.emsalKararList = [iyi, { ...iyi, documentId: "0000000002", birimAdi: null }, { ...iyi, documentId: "0000000003" }];
      const son = await degerlendir(govde);
      expect([son.sonuc.durum, son.neden]).toEqual(["saglikli", null]); // 3 öğeden 1'inde `daire`/`tr_uri` boş: yarıdan az
      govde.data.emsalKararList = [iyi, { ...iyi, documentId: "0000000002", birimAdi: null }, { ...iyi, documentId: "0000000003", birimAdi: null }];
      const bozuk = await degerlendir(govde);
      expect([bozuk.sonuc.durum, bozuk.neden]).toEqual(["bozuk", "alan_kaybi"]);
    });
  });
});

// --- belge ----------------------------------------------------------------------------------------

describe("belge (getir)", () => {
  test("test_sentetik_basarili_getir_html_ve_pdf", async () => {
    const htmlFixture = fixture("sentetik_belge_html.json");
    const pdfFixture = fixture("sentetik_belge_pdf.json");
    const hat = hatYap(jsonYanit(htmlFixture), jsonYanit(pdfFixture));

    const html = (await getir(hat.istemci, { document_id: "sentetik-yargitay-1" })) as Json;
    const istek = hat.istekler[0]!;
    expect([istek.yontem, istek.url]).toEqual(["POST", BELGE_URL]);
    expect(istek.basliklar.get("content-type")).toBe("application/json");
    expect(hat.govde()).toEqual({ data: { documentId: "sentetik-yargitay-1" }, applicationName: "UyapMevzuat" });
    const hamHtml = Buffer.from(htmlFixture.data.content, "base64");
    expect(html.mime).toBe("text/html");
    expect(html.metin).toContain("SENTETİK KARAR METNİ");
    expect(html.metin).toContain("ESAS NO: 2024/1234");
    expect(html.metin).not.toContain("gizli"); // script ve nav atılır
    expect(html.metin).not.toContain("menü");
    expect(html.kunye).toBeNull(); // künyeyi kapı önbellekten doldurur
    expect(html.ham_sha256).toBe(sha256(hamHtml));
    expect(Buffer.from(html.ham_b64, "base64").equals(hamHtml)).toBe(true);
    expect(html.uyarilar).toEqual([]);

    const pdf = (await getir(hat.istemci, { document_id: "sentetik-yargitay-1" })) as Json;
    const hamPdf = Buffer.from(pdfFixture.data.content, "base64");
    expect(pdf.mime).toBe("application/pdf");
    expect(pdf.metin).toContain("Sentetik karar metni PDF");
    expect(pdf.kunye).toBeNull();
    expect(pdf.ham_sha256).toBe(sha256(hamPdf));
    expect(Buffer.from(pdf.ham_b64, "base64").equals(hamPdf)).toBe(true);
  });

  test.each(["sentetik_belge_html.json", "sentetik_belge_pdf.json"])("test_getir_taraf_adi_belgeye_ve_gunluge_girmez %s", async (ad) => {
    // Getir fixture'larındaki okunmayan `tarafAdi` (`data` ve `metadata` içinde; SENTETIK_AD) `Belge`'ye ve günlüğe sızmaz.
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((s) => vi.spyOn(console, s).mockImplementation(() => {}));
    try {
      const govde = fixture(ad);
      expect(govde.data.tarafAdi).toBe(SENTETIK_AD);
      expect(govde.metadata.tarafAdi).toBe(SENTETIK_AD);
      const hat = hatYap(jsonYanit(govde));
      const belge = (await getir(hat.istemci, { document_id: "sentetik-yargitay-1" })) as Json;
      expect(belge.metin.trim()).not.toBe(""); // içerik taşınır, ad taşınmaz
      expect(JSON.stringify(belge)).not.toContain(SENTETIK_AD);
      expect(belge.metin).not.toContain(SENTETIK_AD);
      expect(Buffer.from(belge.ham_b64, "base64").toString("latin1")).not.toContain(SENTETIK_AD);
      expect(JSON.stringify(hat.gunluk)).not.toContain(SENTETIK_AD);
      for (const s of konsol) expect(s).not.toHaveBeenCalled(); // adaptör hiçbir şey yazmaz
    } finally {
      for (const s of konsol) s.mockRestore();
    }
  });

  test.each([
    ["data", "content", "!!bozuk!!"],
    ["data", "content", ""],
    ["data", "mimeType", "application/msword"],
    ["metadata", "FMTY", "FAILURE"],
  ])("test_getir_hata_yollarinda_taraf_adi_ayrintiya_girmez %s.%s=%j", async (kap, alan, deger) => {
    const govde = fixture("sentetik_belge_html.json");
    govde[kap][alan] = deger;
    const hat = hatYap(jsonYanit(govde));
    const e = await hataAl(getir(hat.istemci, { document_id: "sentetik-yargitay-1" }));
    expect(`${e.sebep} ${e.ayrinti} ${e.message} ${String(e)}`).not.toContain(SENTETIK_AD);
  });

  test.each([
    ["mimeType", "text/html"],
    ["mimeType", "TEXT/HTML; charset=UTF-8"],
    ["mimetype", "text/html"],
    ["mimetype", "TEXT/HTML; charset=UTF-8"],
  ])("test_mime_alani_iki_adla_gelebilir %s=%j", async (alan, deger) => {
    const govde = fixture("sentetik_belge_html.json");
    delete govde.data.mimeType;
    govde.data[alan] = deger;
    const hat = hatYap(jsonYanit(govde));
    const belge = (await getir(hat.istemci, { document_id: "sentetik-yargitay-1" })) as Json;
    expect(belge.mime).toBe("text/html");
    expect(belge.metin).toContain("SENTETİK KARAR METNİ");
  });

  test("test_mime_yoksa_bayttan_ayirt_edilir", async () => {
    const html = fixture("sentetik_belge_html.json");
    const pdf = fixture("sentetik_belge_pdf.json");
    delete html.data.mimeType;
    delete pdf.data.mimeType;
    const hat = hatYap(jsonYanit(html), jsonYanit(pdf));
    expect(((await getir(hat.istemci, { document_id: "a1" })) as Json).mime).toBe("text/html");
    expect(((await getir(hat.istemci, { document_id: "a1" })) as Json).mime).toBe("application/pdf");
  });

  test("test_desteklenmeyen_ya_da_tanimsiz_mime_ayristirma", async () => {
    const govde = fixture("sentetik_belge_html.json");
    govde.data.mimeType = "application/msword";
    let hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", "desteklenmeyen_mime"]);

    govde.data.content = b64(Buffer.from("\x00\x01\x02 ikili"));
    delete govde.data.mimeType;
    hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", "desteklenmeyen_mime"]);
  });

  test("test_buyuk_ham_belgede_ham_b64_none_ama_sha_dolu", async () => {
    const ham = Buffer.concat([Buffer.from("<html><body><p>"), Buffer.alloc(HAM_B64_AZAMI_BAYT, "a"), Buffer.from("</p></body></html>")]);
    const govde = { data: { content: b64(ham), mimeType: "text/html" }, metadata: { FMTY: "SUCCESS", FMTE: "" } };
    const hat = hatYap(jsonYanit(govde));
    const belge = (await getir(hat.istemci, { document_id: "a1" })) as Json;
    expect(belge.ham_b64).toBeNull();
    expect(belge.ham_sha256).toBe(sha256(ham));
    expect(belge.metin.startsWith("aaaa")).toBe(true);
  });

  test("test_tam_sinirdaki_ham_belgede_ham_b64_dolu", async () => {
    const onek = Buffer.from("<p>");
    const ham = Buffer.concat([onek, Buffer.alloc(HAM_B64_AZAMI_BAYT - onek.length, "a")]);
    expect(ham.length).toBe(HAM_B64_AZAMI_BAYT);
    const hat = hatYap(jsonYanit({ data: { content: b64(ham), mimeType: "text/html" } }));
    const belge = (await getir(hat.istemci, { document_id: "a1" })) as Json;
    expect(belge.ham_b64).not.toBeNull();
    expect(Buffer.from(belge.ham_b64, "base64").equals(ham)).toBe(true);
  });

  test("test_base64_satir_sonlari_tolere_edilir", async () => {
    const govde = fixture("sentetik_belge_html.json");
    const icerik: string = govde.data.content;
    govde.data.content = `${icerik.slice(0, 20)}\r\n${icerik.slice(20, 40)}\n ${icerik.slice(40)}`;
    const hat = hatYap(jsonYanit(govde));
    expect(((await getir(hat.istemci, { document_id: "a1" })) as Json).metin).toContain("SENTETİK KARAR METNİ");
  });

  test.each([
    ["%%%bozuk%%%", "base64_bozuk"],
    ["", "icerik_yok"],
    [null, "icerik_yok"],
    [123, "icerik_yok"],
  ])("test_bozuk_ya_da_bos_icerik_ayristirma %j → %s", async (icerik, ayrinti) => {
    const govde = fixture("sentetik_belge_html.json");
    govde.data.content = icerik;
    const hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", ayrinti]);
  });

  test("test_icerik_alani_hic_yoksa_ayristirma", async () => {
    const hat = hatYap(jsonYanit({ data: { mimeType: "text/html" }, metadata: { FMTY: "SUCCESS", FMTE: "" } }));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", "icerik_yok"]);
  });

  test("test_bos_metinli_html_bos_metin_hatasi", async () => {
    const govde = fixture("sentetik_belge_html.json");
    govde.data.content = b64("<html><body><script>x</script></body></html>");
    const hat = hatYap(jsonYanit(govde));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", "bos_metin"]);
  });

  test("test_taranmis_pdf_pdf_donusturulemedi_olarak_yukselir", async () => {
    // (`ayrinti` Python'da istisna sınıf adı `PdfStreamError`, TS'te sabit "bozuk": Task 3 kararı; burada yalnız `sebep` sınanır.)
    const govde = fixture("sentetik_belge_pdf.json");
    govde.data.content = b64("%PDF-1.4\n%bozuk\n");
    const hat = hatYap(jsonYanit(govde));
    const e = await hataAl(getir(hat.istemci, { document_id: "a1" }));
    expect(e.sebep).toBe("pdf_donusturulemedi");
  });

  test("test_getir_fmte_dolu_ayristirma", async () => {
    const hat = hatYap(jsonYanit({ data: null, metadata: { FMTY: "ERROR", FMTE: "belge sorunu" } }));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "a1" }))).toEqual(["ayristirma", "belge sorunu"]);
  });

  test("test_cm_service_404_http_404_belge_servisi", async () => {
    const hat = hatYap(new Response('{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}', { status: 404 }));
    const e = await hataAl(getir(hat.istemci, { document_id: "sentetik-yargitay-1" }));
    expect([e.sebep, e.ayrinti]).toEqual(["http_404", "belge_servisi"]);
    expect(e.message).not.toContain("cm-service");
    expect(e.retryAfterSn).toBeNull(); // 404 devre açmaz (Python: `kovalar.acik_mi("bedesten") is None`)
    expect(hat.ag.cagri).toBe(1); // yeniden denenmez
  });

  test.each([500, 502, 503])("test_cm_service_geciren_5xx_belge_servisi_sayilmaz_duz_http_kodu_kalir %i", async (kod) => {
    const hat = hatYap(new Response('{"message":"cm-service upstream hatası"}', { status: kod }));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "sentetik-yargitay-1" }))).toEqual([`http_${kod}`, `HTTP ${kod}`]);
  });

  test("test_cm_service_olmayan_404_belge_servisi_sayilmaz", async () => {
    const hat = hatYap(new Response("yok", { status: 404 }));
    expect(await sebepAyrinti(getir(hat.istemci, { document_id: "sentetik-yargitay-1" }))).toEqual(["http_404", "HTTP 404"]);
  });

  test.each(["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "x".repeat(65), "ğ", "1;2", null, 123, new TextEncoder().encode("abc")])(
    "test_gecersiz_document_id_istek_atmadan_reddedilir %j",
    async (kimlik) => {
      const hat = hatYap(jsonYanit(fixture("sentetik_belge_html.json")));
      expect(await sebepAyrinti(getir(hat.istemci, { document_id: kimlik }))).toEqual(["ayristirma", "gecersiz_kimlik"]);
      expect(hat.istekler).toEqual([]);
    },
  );

  test.each(["a", "A-b_9", "sentetik-yargitay-1", "1".repeat(64)])("test_gecerli_document_id_kabul_edilir %s", async (kimlik) => {
    const hat = hatYap(jsonYanit(fixture("sentetik_belge_html.json")));
    await getir(hat.istemci, { document_id: kimlik });
    expect(hat.govde().data.documentId).toBe(kimlik);
  });
});

// --- kanarya ve kayıt -----------------------------------------------------------------------------

describe("kanarya ve kayıt", () => {
  const kanaryaManifesti = manifestler.kaynaklar.bedesten.kanarya;

  test("test_kanarya_ara_cagirir", async () => {
    // Python `bedesten.kanarya(istemci, manifest.kanarya.govde)`: TS'te `cagir.ts` manifestin `kanarya.islem`'ini `kanarya.govde` ile çağırır.
    expect(kanaryaManifesti.islem).toBe("ara");
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")));
    const sonuc = await bedestenAdaptoru.islemler[kanaryaManifesti.islem]!(hat.istemci, kanaryaManifesti.govde as Record<string, unknown>);
    expect(sonuc).toMatchObject({ toplam: 2 });
    expect(hat.govde().data).toEqual({
      pageSize: 3, // R-M1: kanarya 3 kayıt örnekler (manifest `boyut: 3`)
      pageNumber: 1,
      itemTypeList: ["YARGITAYKARARI"],
      phrase: "kira",
      kararTarihiStart: "2024-12-31T21:00:00.000Z", // "2025-01-01" metni gün olarak okundu
      kararTarihiEnd: "2025-12-31T20:59:59.999Z",
      sortFields: ["KARAR_TARIHI"],
      sortDirection: "desc",
    });
  });

  test("test_kanarya_govdeyi_degistirmez", async () => {
    const govde = { phrase: "kira", turler: ["YARGITAYKARARI"], tarih_bas: "2025-01-01", tarih_bit: "2025-12-31", boyut: 3 };
    const kopya = JSON.parse(JSON.stringify(govde));
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, govde);
    expect(govde).toEqual(kopya);
  });

  test("test_ara_tarihleri_metin_olarak_da_kabul_eder", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await ara(hat.istemci, { turler: ["KYB"], tarih_bas: "2025-01-01", tarih_bit: "2025-01-31" });
    expect(hat.govde().data.kararTarihiStart).toBe("2024-12-31T21:00:00.000Z");
    expect(hat.govde().data.kararTarihiEnd).toBe("2025-01-31T20:59:59.999Z");
  });

  test("test_kanarya_gecersiz_tarih_metni_ayristirma", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["KYB"], tarih_bas: "2025/01/01" }))).toEqual(["ayristirma", "gecersiz_tarih"]);
    expect(hat.istekler).toEqual([]);
  });

  test("test_adaptor_kayit_defterine_kaydolur_ve_sekiz_islemi_tasir", () => {
    // Python modül import anında kaydolurdu; TS adaptörü `kaydet` çağırmaz (kaydı `adaptorler/index.ts` yapar). Burada kayıt elle yapılır.
    const onceki = adaptorBul("bedesten");
    adaptorSil("bedesten");
    try {
      kaydet(bedestenAdaptoru);
      expect(adaptorBul("bedesten")).toBe(bedestenAdaptoru);
      expect(bedestenAdaptoru.kimlik).toBe("bedesten");
      // Mevzuat işlemleri aynı adaptörde (bedesten-mevzuat.ts'te yazılır, burada işlem tablosuna konur)
      expect(Object.keys(bedestenAdaptoru.islemler).sort()).toEqual(["ara", "gerekce_getir", "getir", "madde_agaci", "madde_getir", "mevzuat_ara", "mevzuat_metni", "mevzuat_turleri"]);
      // Python `bedesten.islemler == {...}`: her ad kendi işlevine bağlıdır (iki mevzuat işlevi yer değiştirirse test düşer)
      expect(bedestenAdaptoru.islemler.ara).toBe(ara);
      expect(bedestenAdaptoru.islemler.getir).toBe(getir);
      expect(bedestenAdaptoru.islemler.mevzuat_ara).toBe(mevzuatAra);
      expect(bedestenAdaptoru.islemler.madde_agaci).toBe(maddeAgaci);
      expect(bedestenAdaptoru.islemler.madde_getir).toBe(maddeGetir);
      expect(bedestenAdaptoru.islemler.mevzuat_metni).toBe(mevzuatMetni);
      expect(bedestenAdaptoru.islemler.gerekce_getir).toBe(gerekceGetir);
      expect(bedestenAdaptoru.islemler.mevzuat_turleri).toBe(mevzuatTurleri);
    } finally {
      adaptorSil("bedesten");
      if (onceki !== undefined) kaydet(onceki);
    }
  });

  test("test_modul_ikinci_kez_yuklenince_cakisma_olmaz", () => {
    // Python `importlib.reload`: aynı adaptör nesnesini yeniden kaydetmek zararsızdır; başka nesne aynı kimlikle çakışır.
    const onceki = adaptorBul("bedesten");
    adaptorSil("bedesten");
    try {
      kaydet(bedestenAdaptoru);
      kaydet(bedestenAdaptoru);
      kaydet(bedestenAdaptoru);
      expect(adaptorBul("bedesten")).toBe(bedestenAdaptoru);
      expect(() => kaydet({ ...bedestenAdaptoru })).toThrow(/zaten kayıtlı/);
    } finally {
      adaptorSil("bedesten");
      if (onceki !== undefined) kaydet(onceki);
    }
  });

  test.each([
    ["üretilmiş manifest", () => manifestler.kaynaklar.bedesten as Json],
    ["test kopyası (yaml)", () => yamlOku(readFileSync(join(DEPO_KOKU, "adapters-tr", "tests", "manifestler", "bedesten.yaml"), "utf-8")) as Json],
  ])("test_adaptor_manifestle_uyumludur (%s)", (_ad, manifestAl) => {
    const manifest = manifestAl();
    expect(manifest.kimlik).toBe(bedestenAdaptoru.kimlik);
    for (const islem of Object.keys(bedestenAdaptoru.islemler)) expect(manifest.islemler).toContain(islem);
    expect(Object.keys(bedestenAdaptoru.islemler)).toContain(manifest.kanarya.islem);
    expect(manifest.izinli_hostlar).toContain(new URL(ARAMA_URL).host);
    expect(manifest.izinli_hostlar).toContain(new URL(BELGE_URL).host);
    expect(manifest.izinli_hostlar).toContain(new URL("https://mevzuat.adalet.gov.tr/ictihat/x").host);
    // tarih alanları yalnız var olan işlemler için bildirilir
    for (const islem of Object.keys(bedestenAdaptoru.tarihAlanlari ?? {})) expect(Object.keys(bedestenAdaptoru.islemler)).toContain(islem);
  });

  test("TS'e özgü: tarih alanları (`ara.tarih_bas`, `ara.tarih_bit`) kapıya bildirilir", () => {
    expect(bedestenAdaptoru.tarihAlanlari).toEqual({ ara: ["tarih_bas", "tarih_bit"] });
  });
});

// --- iş gövdesi şeması (contract/schemas/isci.schema.json: islemler.bedesten.*) ---------------------

describe("işçi gövde şeması", () => {
  const ISCI = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8"));

  test("test_islem_govde_semalari_gecerli_json_schemadir", () => {
    const ajv = new Ajv2020({ strict: false });
    for (const islem of ["ara", "getir"]) expect(ajv.validateSchema(ISCI.islemler.bedesten[islem]), islem).toBe(true);
  });

  test("test_ara_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir", () => {
    const parametreler = Object.keys(ARA_IMZASI);
    const sema = ISCI.islemler.bedesten.ara;
    expect(Object.keys(sema.properties).sort()).toEqual([...parametreler].sort());
    expect([...sema.required].sort()).toEqual(parametreler.filter((ad) => ARA_IMZASI[ad] === ZORUNLU).sort());
    expect(sema.additionalProperties).toBe(false);
  });

  test("test_getir_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir", () => {
    const sema = ISCI.islemler.bedesten.getir;
    expect(Object.keys(sema.properties).sort()).toEqual(Object.keys(GETIR_IMZASI).sort());
    expect([...sema.required].sort()).toEqual(Object.keys(GETIR_IMZASI).sort());
    expect(sema.additionalProperties).toBe(false);
    expect(sema.properties.document_id.pattern).toBe(`^${BELGE_KIMLIGI_KALIBI.source}$`);
  });

  const TAM_ARA_GOVDESI = {
    phrase: "sentetik kelime",
    turler: ["YARGITAYKARARI", "KYB"],
    tarih_bas: "2025-01-01",
    tarih_bit: "2025-12-31",
    birim_adi: "3. Hukuk Dairesi",
    esas_yil: 2024,
    esas_sira: 1234,
    karar_yil: 2025,
    karar_sira: 55,
    sayfa: 2,
    boyut: 25,
  };

  test.each([
    [{ turler: ["KYB"] }],
    [TAM_ARA_GOVDESI],
    [{ turler: ["KYB"], boyut: 250 }], // 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
    [{ turler: ["KYB"], phrase: "   ", birim_adi: "" }], // boşluk/boş metin adaptörde "yok" sayılır
    [{ turler: ["YENITUR"], tarih_bas: "2024-02-29" }],
  ])("test_ara_govde_semasi_gecerli_govdeleri_kabul_eder %j", (govde) => {
    expect(govdeDogrulayici("ara")(govde)).toBe(true);
  });

  const BOZUK_ARA_GOVDELERI: Json[] = [
    {},
    { phrase: "kira" }, // turler zorunlu
    { turler: [] },
    { turler: [""] },
    { turler: ["  "] },
    { turler: [1] },
    { turler: "KYB" },
    { turler: null },
    { turler: ["KYB"], phrase: 5 },
    { turler: ["KYB"], phrase: null },
    { turler: ["KYB"], birim_adi: 3 },
    { turler: ["KYB"], tarih_bas: "01.01.2025" },
    { turler: ["KYB"], tarih_bas: "2025-1-1" },
    { turler: ["KYB"], tarih_bas: "2025-02-30" },
    { turler: ["KYB"], tarih_bit: 20250101 },
    { turler: ["KYB"], tarih_bit: null },
    ...["esas_yil", "esas_sira", "karar_yil", "karar_sira", "sayfa", "boyut"].flatMap((alan) =>
      ["1", 0, -1, true, 1.5, null].map((deger) => ({ turler: ["KYB"], [alan]: deger })),
    ),
    { turler: ["KYB"], itemTypeList: ["KYB"] }, // kaynak alan adları değil, adaptör parametreleri
    { turler: ["KYB"], esasNoYil: 2024 },
    { turler: ["KYB"], bilinmeyen: 1 },
  ];

  test.each(BOZUK_ARA_GOVDELERI.map((g) => [g]))("test_ara_govde_semasi_bozuk_govdeleri_reddeder %j", (govde) => {
    expect(govdeDogrulayici("ara")(govde)).toBe(false);
  });

  test.each(["a", "A-b_9", "sentetik-yargitay-1", "1".repeat(64)])("test_getir_govde_semasi_gecerli_kimligi_kabul_eder %s", (kimlik) => {
    expect(govdeDogrulayici("getir")({ document_id: kimlik })).toBe(true);
  });

  test.each([
    [{}],
    [{ document_id: "" }],
    [{ document_id: "a b" }],
    [{ document_id: "a/b" }],
    [{ document_id: "../x" }],
    [{ document_id: "a?b=1" }],
    [{ document_id: "x".repeat(65) }],
    [{ document_id: "ğ" }],
    [{ document_id: 123 }],
    [{ document_id: null }],
    [{ document_id: "a1", documentId: "a1" }],
    [{ document_id: "a1", ek: 1 }],
    [{ documentId: "a1" }],
  ])("test_getir_govde_semasi_bozuk_govdeleri_reddeder %j", (govde) => {
    expect(govdeDogrulayici("getir")(govde)).toBe(false);
  });

  test.each([
    ["sources/bedesten.yaml", () => yamlOku(readFileSync(join(DEPO_KOKU, "sources", "bedesten.yaml"), "utf-8")) as Json],
    ["test kopyası (yaml)", () => yamlOku(readFileSync(join(DEPO_KOKU, "adapters-tr", "tests", "manifestler", "bedesten.yaml"), "utf-8")) as Json],
    ["üretilmiş manifest", () => manifestler.kaynaklar.bedesten as Json],
  ])("test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar (%s)", (_ad, manifestAl) => {
    const manifest = manifestAl();
    expect(manifest.kanarya.islem).toBe("ara");
    expect(govdeDogrulayici("ara")(manifest.kanarya.govde)).toBe(true);
  });
});

// --- uyarı kaydı ----------------------------------------------------------------------------------

describe("uyarı kaydı", () => {
  test("test_adaptorun_urettigi_butun_uyarilar_kayitli", async () => {
    const govde = fixture("sentetik_arama_karisik.json"); // bilinmeyen_tur:YENITUR + eksik_esas_no
    govde.data.emsalKararList.push(
      { ...govde.data.emsalKararList[3], documentId: "sentetik-bozuk-1", esasNo: "bozuk-numara" }, // esas_no_bicimi
      { ...govde.data.emsalKararList[3], documentId: "sentetik-bozuk-2", kararTarihi: "yarın" }, // ayristirma_kaymasi_olasi
    );
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"], boyut: 250 }); // boyut_kirpildi
    expect(new Set(sonuc.uyarilar)).toEqual(new Set(["boyut_kirpildi", "bilinmeyen_tur:YENITUR", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"]));
    for (const uyari of sonuc.uyarilar) {
      expect((BILINEN_UYARILAR as readonly string[]).includes(uyari) || BILINEN_UYARI_ONEKLERI.some((onek) => uyari.startsWith(onek)), uyari).toBe(true);
    }
  });

  test("test_bilinmeyen_tur_oneki_kayitli", () => {
    // tam kayıt (sıra üç taraftaki eşlik testleriyle aynı); `mukerrer_sayi_var:` Resmî Gazete'nindir, `bayat_kural:` … `profil_sema_celisiyor:` dördü uyum katmanınındır; arşiv kolunun üç öneki (Görev 12a) ve `kota_yuzde_80:` (`kaynak_saglik` arşiv bölümü, Görev 13) son dörttür
    expect([...BILINEN_UYARI_ONEKLERI]).toEqual(["bilinmeyen_tur:", "mukerrer_sayi_var:", "bayat_kural:", "veri_yeri_filtre_disi:", "yurt_disi_dogrulanmadi:", "profil_sema_celisiyor:", "profil_celiskisi:", "kaynagi_degisti:", "arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/", "kota_yuzde_80:", "okunamayan_satir/", "takip_geride:", "arsiv_is_dustu:", "arsiv_olu_ileti:", "kota_dolu:"]);
    for (const uyari of ["boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"]) expect(BILINEN_UYARILAR).toContain(uyari);
  });
});

// --- TS'e özgü: Python'da dil düzeyinde olan davranışlar ------------------------------------------

describe("TS'e özgü: tür arama ve parametre bağlama", () => {
  test.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])("itemType `%s` düz nesne özelliği olarak aranmaz: bilinmeyen tür", async (tur) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], itemType: tur }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: [tur] });
    expect(sonuc.uyarilar).toEqual([`bilinmeyen_tur:${tur}`]);
    const k = sonuc.ogeler[0] as Json;
    expect([k.tur, k.mahkeme, k.daire, k.tr_uri, k.ilk_derece_kaynagi]).toEqual([tur, "3. Hukuk Dairesi", null, null, null]);
  });

  test("TUR_KURALLARI tam beş türü bilir (Python TUR_KURALLARI)", () => {
    expect([...TUR_KURALLARI.keys()]).toEqual(["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "YERELHUKUK", "ISTINAFHUKUK"]);
  });

  test("bilinmeyen ya da eksik zorunlu parametre TypeError (Python `TypeError`) ve istek atılmaz", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    await expect(ara(hat.istemci, {})).rejects.toBeInstanceOf(TypeError); // turler zorunlu
    await expect(ara(hat.istemci, { turler: ["KYB"], bilinmeyen: 1 })).rejects.toBeInstanceOf(TypeError);
    await expect(ara(hat.istemci, { turler: ["KYB"], itemTypeList: ["KYB"] })).rejects.toBeInstanceOf(TypeError);
    await expect(getir(hat.istemci, {})).rejects.toBeInstanceOf(TypeError);
    await expect(getir(hat.istemci, { document_id: "a1", ek: 1 })).rejects.toBeInstanceOf(TypeError);
    await expect(ara(hat.istemci, null as unknown as Record<string, unknown>)).rejects.toBeInstanceOf(TypeError);
    expect(hat.istekler).toEqual([]);
  });

  test("`__proto__` anahtarı parametre sayılmaz (Object.hasOwn)", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    const govde = JSON.parse('{"turler":["KYB"],"__proto__":{"sayfa":7}}');
    await expect(ara(hat.istemci, govde)).rejects.toBeInstanceOf(TypeError);
  });

  test("açık null varsayılanı geçersiz kılar (Python `sayfa=None` → gecersiz_sayfalama)", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_bos.json")));
    expect(await sebepAyrinti(ara(hat.istemci, { turler: ["KYB"], sayfa: null }))).toEqual(["ayristirma", "gecersiz_sayfalama"]);
    expect(hat.istekler).toEqual([]);
  });

  test.each(["0999-05-05", "0001-01-01", "0500-12-31T10:00:00", "01.01.0999"])(
    "yıl < 1000 künye tarihi %j: Python künyeyi kurar, kapı yanıtı isci_semasi diye reddederdi → ayristirma/isci_semasi (sözleşme `Tarih` 1000 öncesini kabul etmez)",
    async (tarih) => {
      const govde = fixture("sentetik_arama_yargitay.json");
      govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], kararTarihi: tarih }];
      const hat = hatYap(jsonYanit(govde));
      expect(await sebepAyrinti(ara(hat.istemci, { turler: ["YARGITAYKARARI"] }))).toEqual(["ayristirma", "isci_semasi"]);
    },
  );

  test("yıl 1000 künye tarihi sınırı: 1000-01-01 kabul edilir", async () => {
    const govde = fixture("sentetik_arama_yargitay.json");
    govde.data.emsalKararList = [{ ...govde.data.emsalKararList[0], kararTarihi: "1000-01-01" }];
    const hat = hatYap(jsonYanit(govde));
    expect(((await ara(hat.istemci, { turler: ["YARGITAYKARARI"] })).ogeler[0] as Json).karar_tarihi).toBe("1000-01-01");
  });

  test.each([
    ["2024\u00a0/\u2003 1234", "2024/1234", []], // Unicode boşluklar `temizMetin` ile teke inip ASCII boşluğa döner (Python `str.split()`)
    ["2024\u2028-\u202f1234", "2024/1234", []],
    ["2024\ufeff/1234", "2024\ufeff/1234", ["esas_no_bicimi"]], // \ufeff Python'da boşluk DEĞİLDİR (JS `\s` eşleşirdi): biçim tutmaz, değer olduğu gibi geçer
  ])("Unicode boşluk: esasNo %j → %j", async (esas, beklenen, uyarilar) => {
    const govde = fixture("sentetik_arama_yargitay.json");
    const oge = Object.fromEntries(Object.entries(govde.data.emsalKararList[0]).filter(([a]) => !a.startsWith("esasNo") && !a.startsWith("kararNo")));
    govde.data.emsalKararList = [{ ...oge, esasNo: esas, kararNo: "2025/55" }];
    const hat = hatYap(jsonYanit(govde));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI"] });
    expect((sonuc.ogeler[0] as Json).esas_no).toBe(beklenen);
    expect(sonuc.uyarilar).toEqual(uyarilar);
  });

  test("sonuç `AramaSonucu` biçimindedir: `tip: karar` ve ayrılmış alanlar null", async () => {
    const hat = hatYap(jsonYanit(fixture("sentetik_arama_yargitay.json")));
    const sonuc = await ara(hat.istemci, { turler: ["YARGITAYKARARI", "KYB"] });
    expect(Object.keys(sonuc).sort()).toEqual(["ogeler", "toplam", "uyarilar"]);
    for (const k of sonuc.ogeler as Json[]) {
      expect(k.tip).toBe("karar");
      expect([k.validity_signal, k.bayatlik, k.consensus_signal]).toEqual([null, null, null]);
    }
  });
});

// --- TS'e özgü: İstanbul gün sınırları (Python `gun_basi`/`gun_sonu` altın değerleri) ----------------

describe("TS'e özgü: gunBasi / gunSonu (Python zoneinfo altın değerleri)", () => {
  // Beklenen değerler `adapters-tr` `bedesten.gun_basi`/`gun_sonu` çıktısıdır (Python 3.12, zoneinfo; `-I` ile, 1900–2100 arası her gün + uç yıllar karşılaştırıldı).
  // `fold=0` anlamı: boşlukta (yerel saat yok) geçişten ÖNCEKİ ofset, çakışmada (yerel saat iki kez var) İLK ofset.
  const ALTIN: [gun: string, bas: string | "OVERFLOW", son: string | "OVERFLOW"][] = [
    ["0001-01-01", "OVERFLOW", "0001-01-01T22:04:07.999Z"], // gün başı UTC'ye çevrilemez (Python OverflowError)
    ["0001-01-02", "0001-01-01T22:04:08.000Z", "0001-01-02T22:04:07.999Z"],
    ["1880-01-01", "1879-12-31T22:04:08.000Z", "1880-01-01T22:03:03.999Z"], // LMT → IMT
    ["1900-01-01", "1899-12-31T22:03:04.000Z", "1900-01-01T22:03:03.999Z"], // IMT +01:56:56
    ["1910-09-30", "1910-09-29T22:03:04.000Z", "1910-09-30T22:03:03.999Z"],
    ["1910-10-01", "1910-09-30T22:03:04.000Z", "1910-10-01T21:59:59.999Z"], // 00:00 boşlukta (+01:56:56 → +02:00): geçişten önceki ofset
    ["1916-05-01", "1916-04-30T22:00:00.000Z", "1916-05-01T20:59:59.999Z"], // 00:00 boşlukta (+02 → +03)
    ["1916-09-30", "1916-09-29T21:00:00.000Z", "1916-09-30T20:59:59.999Z"], // 23:59:59.999 çakışmada (+03 → +02): ilk ofset
    ["1962-07-15", "1962-07-14T22:00:00.000Z", "1962-07-15T20:59:59.999Z"],
    ["1963-10-29", "1963-10-28T21:00:00.000Z", "1963-10-29T20:59:59.999Z"],
    ["1964-05-15", "1964-05-14T22:00:00.000Z", "1964-05-15T20:59:59.999Z"],
    ["1964-09-30", "1964-09-29T21:00:00.000Z", "1964-09-30T20:59:59.999Z"],
    ["2015-03-29", "2015-03-28T22:00:00.000Z", "2015-03-29T20:59:59.999Z"],
    ["2016-12-01", "2016-11-30T21:00:00.000Z", "2016-12-01T20:59:59.999Z"],
    ["2025-01-01", "2024-12-31T21:00:00.000Z", "2025-01-01T20:59:59.999Z"],
    ["2026-12-19", "2026-12-18T21:00:00.000Z", "2026-12-19T20:59:59.999Z"],
    ["9999-12-20", "9999-12-19T21:00:00.000Z", "9999-12-20T20:59:59.999Z"],
    ["9999-12-31", "9999-12-30T21:00:00.000Z", "9999-12-31T20:59:59.999Z"],
  ];

  test.each(ALTIN)("%s", (gun, bas, son) => {
    if (bas === "OVERFLOW") expect(() => gunBasi(gun)).toThrow(RangeError);
    else expect(gunBasi(gun)).toBe(bas);
    if (son === "OVERFLOW") expect(() => gunSonu(gun)).toThrow(RangeError);
    else expect(gunSonu(gun)).toBe(son);
  });
});
