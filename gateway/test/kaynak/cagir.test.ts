// Süreç içi kaynak çağırıcısı ve adaptör kaydı (Task 4): `src/kaynak/cagir.ts`, `src/kaynak/kayit.ts`.
//
// Python `adapters-tr/tests/test_servis.py` çağrı mantığı vakalarının ve `test_kayit.py`'nin taşıması. Taşınmayanlar (HTTP katmanı: Bearer/401/405/404 yönlendirme,
// 64 KiB gövde sınırı/413, ham bayt/BOM/geçersiz UTF-8 gövde, `/v1/saglik`, başlangıç denetimleri, uvicorn/günlük ayarları, `bozma`) HTTP işçisiyle birlikte kalktı.
// Sonuç tipi denetimi (`AramaSonucu`/`Belge`/`dict[str, str]` dönüş tipine uyum) ve Yargıtay `sozluk` sarmalama Python ek açıklamalarına dayanıyordu; TS'te yalnız
// `IsciCevabi` üst biçimi doğrulanır (bkz. cagir.ts başlık notu). Her adaptörün dönüş biçimi kendi görev testlerindedir (Task 6–10).
//
// Adaptörler sahtedir (`kaydet` ile eklenir); canlı kaynağa HİÇ istek atılmaz (global `fetch` her testte patlatılır).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Env } from "../../src/env";
import {
  ISLEM_ZAMAN_ASIMI_MS,
  istemcileriKapat,
  kaynakCagirAyrintili,
  type CagirManifestleri,
  type CagirSecenekleri,
  type TrIsciYaniti,
} from "../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { ASIL_ISTEMCI, ZAMAN_ASIMI_MS, type KaynakIstemcisi } from "../../src/kaynak/istemci";
import { adaptorBul, adaptorSil, kaydet, type Adaptor, type AdaptorIslemi } from "../../src/kaynak/kayit";
import { saatKaynaginiAyarla } from "../../src/kaynak/saat-tr";
import { IsciCevabi, ZAMAN_KALIBI } from "../../src/tipler";
import { manifestler as paketliManifestler } from "../../src/manifestler";
import testManifestleri from "../manifestler/aktif.json";
import { jsonYanit, sahteAg } from "./yardimci";

// `constructor` adlı işlemin gövde şeması yoktur (`sema_yok` ona asla ulaştırmaz); `tarihAlanlari` aramasının prototip zincirine düşmediğini sınamak için
// YALNIZ bu ad için şema var sayılır. Başka her ad gerçek doğrulayıcıya gider. (`toString` gibi büyük harfli prototip adları tanımlayıcı kalıbında zaten elenir.)
const PROTOTIP_ADLARI = vi.hoisted(() => new Set(["constructor"]));
vi.mock("../../src/kaynak/sema", async (ice) => {
  const gercek = await ice<typeof import("../../src/kaynak/sema")>();
  return {
    ...gercek,
    semaVarMi: (kaynak: string, islem: string) => PROTOTIP_ADLARI.has(islem) || gercek.semaVarMi(kaynak, islem),
    govdeGecerliMi: (kaynak: string, islem: string, govde: unknown) => PROTOTIP_ADLARI.has(islem) || gercek.govdeGecerliMi(kaynak, islem, govde),
  };
});

const ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
const AKTIF: CagirManifestleri = testManifestleri;
const ARAMA = { ogeler: [], toplam: 0, uyarilar: [] };
const AYM_ARA = { tip: "BireyselBasvuru", sorgu: "kira" };

/** `{tamam:false, sebep[, ayrinti]}` + `retryAfterSn` (`ayrinti` yoksa anahtar hiç yok). */
const hata = (sebep: string, ayrinti?: string, retryAfterSn: number | null = null): TrIsciYaniti =>
  ({ sonuc: ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti }, retryAfterSn }) as TrIsciYaniti;
const ayristirma = (ayrinti: string) => hata("ayristirma", ayrinti);

function durumlu(kaynak: string, durum: string): CagirManifestleri {
  const kopya = structuredClone(testManifestleri) as { kaynaklar: Record<string, { durum: string; islemler: string[] }> };
  kopya.kaynaklar[kaynak]!.durum = durum;
  return kopya as unknown as CagirManifestleri;
}

// --- düzen: sahte adaptör kaydı, günlük, ağ yasağı -------------------------------------------------

const geriAlinacaklar: Array<() => void> = [];
let gunlukler: Record<string, unknown>[];
let global_fetch: ReturnType<typeof vi.spyOn>;

/** Gerçek kayıt defterine sahte adaptör koyar (Python testlerinin `monkeypatch.setattr(kayit, "ADAPTORLER", ...)` karşılığı); test bitince eskisini geri koyar. */
function kur(kimlik: string, islemler: Record<string, AdaptorIslemi>, tarihAlanlari?: Record<string, readonly string[]>): Adaptor {
  const onceki = adaptorBul(kimlik);
  adaptorSil(kimlik);
  const adaptor: Adaptor = { kimlik, islemler, ...(tarihAlanlari === undefined ? {} : { tarihAlanlari }) };
  kaydet(adaptor);
  geriAlinacaklar.push(() => {
    adaptorSil(kimlik);
    if (onceki !== undefined) kaydet(onceki);
  });
  return adaptor;
}

/** Gerçek kaydı (ör. `adaptorler/index.ts`'in kaydettiği `aym`) test süresince kaldırır; test bitince geri koyar. */
function kaydiKaldir(kimlik: string): void {
  const onceki = adaptorBul(kimlik);
  adaptorSil(kimlik);
  geriAlinacaklar.push(() => {
    adaptorSil(kimlik);
    if (onceki !== undefined) kaydet(onceki);
  });
}

beforeEach(() => {
  gunlukler = [];
  global_fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(async () => {
  while (geriAlinacaklar.length > 0) geriAlinacaklar.pop()!();
  await istemcileriKapat();
  expect(global_fetch).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function cagir(kaynak: string, islem: string, govde: unknown, ek: CagirSecenekleri = {}, env: Env = ENV): Promise<TrIsciYaniti> {
  return kaynakCagirAyrintili(env, kaynak, islem, govde, { manifestler: AKTIF, gunluk: (satir) => void gunlukler.push({ ...satir }), ...ek });
}

/** Çağrıları sayan sahte `ara`/`getir`. */
function sayacli(sonuc: unknown = ARAMA) {
  const cagrilar: Array<{ istemci: unknown; govde: Record<string, unknown> }> = [];
  const islem: AdaptorIslemi = async (istemci, govde) => {
    cagrilar.push({ istemci, govde });
    return sonuc;
  };
  return { cagrilar, islem };
}

// ========================================================================================
// Kayıt (test_kayit.py)
// ========================================================================================

describe("kayıt", () => {
  const sahte = (kimlik = "sahte"): Adaptor => ({ kimlik, islemler: { ara: async () => ARAMA } });

  afterEach(() => {
    adaptorSil("sahte");
    adaptorSil("x");
  });

  test("kaydet_adaptoru_kimligiyle_saklar_ve_tekrari_zararsizdir", () => {
    const a = sahte();
    kaydet(a);
    kaydet(a); // aynı nesne: idempotent
    expect(adaptorBul("sahte")).toBe(a);
    expect(adaptorBul("yok_boyle_bir_adaptor")).toBeUndefined();
    expect(adaptorBul("constructor")).toBeUndefined();
    expect(adaptorBul("__proto__")).toBeUndefined();
  });

  test("kaydet_ayni_kimlik_baska_nesne_reddedilir", () => {
    const ilk = sahte();
    kaydet(ilk);
    expect(() => kaydet(sahte())).toThrow(/sahte/);
    expect(adaptorBul("sahte")).toBe(ilk); // eskisi bozulmaz
  });

  test.each([
    ["nesne_degil", null],
    ["kimliksiz", { islemler: {} }],
    ["bozuk_kimlik", { kimlik: "Büyük Harf", islemler: {} }],
    ["rakamla_baslayan_kimlik", { kimlik: "1x", islemler: {} }],
    ["islemsiz", { kimlik: "x" }],
    ["islemler_dizi", { kimlik: "x", islemler: [] }],
    ["bozuk_islem", { kimlik: "x", islemler: { ara: 5 } }],
    ["tarih_alanlari_dizi_degil", { kimlik: "x", islemler: { ara: async () => 1 }, tarihAlanlari: { ara: "tarih" } }],
    ["tarih_alanlari_bilinmeyen_islem", { kimlik: "x", islemler: { ara: async () => 1 }, tarihAlanlari: { getir: ["gun"] } }],
  ])("kaydet_gecersiz_adaptoru_reddeder %s", (_ad, bozuk) => {
    expect(() => kaydet(bozuk as unknown as Adaptor)).toThrow(Error);
    expect(adaptorBul("x")).toBeUndefined();
  });

  test("kaydet_kanarya_alanlari_islev_degilse_reddeder; islev ise kabul eder", () => {
    // `Adaptor.kanaryaAlanlari` (kanarya künye alanı denetimi, `kanarya-alanlari.ts`): isteğe bağlı, ama verilirse işlev olmalı.
    expect(() => kaydet({ kimlik: "x", islemler: { ara: async () => 1 }, kanaryaAlanlari: ["daire"] } as unknown as Adaptor)).toThrow(Error);
    expect(adaptorBul("x")).toBeUndefined();
    const adaptor: Adaptor = { kimlik: "x", islemler: { ara: async () => 1 }, kanaryaAlanlari: () => ["daire"] };
    kaydet(adaptor);
    expect(adaptorBul("x")).toBe(adaptor);
  });
});

// ========================================================================================
// Önkoşullar: tanımlayıcı, manifest, durum
// ========================================================================================

describe("işlem ve durum", () => {
  test.each([
    ["aym", "yok_islem"],
    ["yok_kaynak", "ara"],
    ["aym", "getir_degil"],
    ["aym", "KANARYA"],
    ["aym", "madde_agaci"], // başka kaynağın işlemi
    ["constructor", "ara"],
    ["__proto__", "ara"],
    ["toString", "ara"],
    ["aym", "__proto__"],
    ["aym", "constructor"],
    ["AYM", "ara"],
    ["aym", "ARA"],
    ["aym", ""],
    ["", "ara"],
    ["aym/ara", "x"],
    ["aym", "ara "],
    ["aym", "ara\n"],
    ["a".repeat(2000), "ara"],
  ])("bilinmeyen_islem_ayristirma_adaptor_ve_ag_yok %s/%s", async (kaynak, islem) => {
    const { cagrilar, islem: ara } = sayacli();
    kur("aym", { ara, getir: ara });
    expect(await cagir(kaynak, islem, AYM_ARA)).toStrictEqual(ayristirma("bilinmeyen_islem"));
    expect(cagrilar).toHaveLength(0);
  });

  test.each([
    ["olculecek", "kaynak_aktif_degil"],
    ["izin_bekliyor", "izin_bekliyor"],
    ["kapali", "kaynak_aktif_degil"],
  ])("aktif_olmayan_kaynak_durum_sebebi_ag_yok %s", async (durum, sebep) => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem, getir: islem });
    const manifestler = durumlu("aym", durum);
    const bos = {} as unknown as Env; // UA bile gerekmez: kapalı kaynak hiçbir şey kurmaz
    for (const [ad, govde] of [
      ["ara", AYM_ARA],
      ["getir", { tip: "BireyselBasvuru", uuid: "abc" }],
      ["kanarya", {}],
    ] as const) {
      expect(await cagir("aym", ad, govde, { manifestler }, bos), ad).toStrictEqual(hata(sebep));
    }
    expect(cagrilar).toHaveLength(0);
    // Başka kaynaklar etkilenmez.
    kur("bedesten", { ara: islem });
    const bedesten = await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"] }, { manifestler });
    expect(bedesten.sonuc.tamam).toBe(true);
  });

  test("metni_kapali_kaynakta_getir_adaptore_gitmez_ara_ve_kanarya_calisir", async () => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem, getir: islem });
    const manifestler = durumlu("aym", "aktif");
    const { aym } = manifestler.kaynaklar as unknown as Record<string, { metin?: string | null }>;
    aym!.metin = "yok";
    const bos = {} as unknown as Env; // hiçbir şey kurulmaz
    expect(await cagir("aym", "getir", { tip: "BireyselBasvuru", uuid: "abc" }, { manifestler }, bos)).toStrictEqual(ayristirma("metin_verilmiyor"));
    expect(cagrilar).toHaveLength(0);
    for (const [ad, govde] of [["ara", AYM_ARA], ["kanarya", {}]] as const) expect((await cagir("aym", ad, govde, { manifestler })).sonuc.tamam, ad).toBe(true);
    aym!.metin = null;
    await cagir("aym", "getir", { tip: "BireyselBasvuru", uuid: "abc" }, { manifestler });
    expect(cagrilar).toHaveLength(3);
  });

  test("aktif_olmayan_kaynakta_gecersiz_govde_kaynak_durumunu_degistirmez", async () => {
    kur("aym", { ara: sayacli().islem });
    for (const govde of [null, "{bozuk", [], { fazladan: 1 }]) {
      expect(await cagir("aym", "ara", govde, { manifestler: durumlu("aym", "olculecek") })).toStrictEqual(hata("kaynak_aktif_degil"));
    }
  });

  test("aktif_olmayan_kaynakta_bile_bilinmeyen_islem_once_gelir", async () => {
    // `islem_ucu`: manifest/işlem denetimi (404) durum denetiminden ÖNCEDİR.
    expect(await cagir("aym", "yok_islem", {}, { manifestler: durumlu("aym", "olculecek") })).toStrictEqual(ayristirma("bilinmeyen_islem"));
  });

  test("adaptor_islem_sema_eksikleri_yapilandirma_hatasidir", async () => {
    // Python açılışta `[adaptor_yok]`/`[islem_yok]`/`[sema_yok]` ile durdururdu; TS'te çağrı başına sabit `ayristirma` ayrıntısı olur.
    kaydiKaldir("aym");
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("adaptor_yok")); // kayıtta yok
    kur("aym", { getir: async () => ARAMA });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("islem_yok")); // adaptörde `ara` yok

    const ozel = structuredClone(testManifestleri) as { kaynaklar: Record<string, { islemler: string[] }> };
    ozel.kaynaklar.aym!.islemler.push("sema_olmayan_islem");
    kur("bedesten", { ara: sayacli().islem });
    kur("aym", { ara: sayacli().islem, sema_olmayan_islem: sayacli().islem });
    expect(await cagir("aym", "sema_olmayan_islem", {}, { manifestler: ozel as unknown as CagirManifestleri })).toStrictEqual(ayristirma("sema_yok"));
  });

  test("miras_adlar_adaptor_islemi_sayilmaz", async () => {
    // `adaptor.islemler` düz nesnedir; `constructor`/`toString` manifestte olsa bile kalıtılmış işlev çağrılmaz.
    const ozel = structuredClone(testManifestleri) as { kaynaklar: Record<string, { islemler: string[] }> };
    ozel.kaynaklar.aym!.islemler.push("constructor");
    kur("aym", { ara: sayacli().islem });
    expect(await cagir("aym", "constructor", {}, { manifestler: ozel as unknown as CagirManifestleri })).toStrictEqual(ayristirma("islem_yok"));
  });
});

// ========================================================================================
// Gövde
// ========================================================================================

describe("gövde", () => {
  const dongu: Record<string, unknown> = { tip: "BireyselBasvuru" };
  dongu.kendisi = dongu;
  let cokDerin: unknown = "x";
  for (let i = 0; i < 200_000; i++) cokDerin = [cokDerin];

  test.each([
    ["null", null],
    ["undefined", undefined],
    ["dizi", []],
    ["sayi_dizisi", [1, 2]],
    ["metin", "metin"],
    ["sayi", 5],
    ["mantiksal", true],
    ["bigint", 5n],
    ["islev", () => 1],
    ["dongusel", dongu],
    ["asiri_ic_ice", { tip: "BireyselBasvuru", sorgu: cokDerin }],
    ["nan_degeri", { tip: "BireyselBasvuru", boyut: Number.NaN }], // JSON'da `null`
    ["sonsuz_degeri", { tip: "BireyselBasvuru", boyut: Number.POSITIVE_INFINITY }],
    ["toJSON_firlatir", { tip: "BireyselBasvuru", toJSON() { throw new Error("gizli-toJSON"); } }],
  ])("json_nesnesi_olmayan_govde_gecersiz_govde %s", async (_ad, govde) => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem });
    const yanit = await cagir("aym", "ara", govde);
    expect(yanit).toStrictEqual(ayristirma("gecersiz_govde"));
    expect(JSON.stringify(yanit)).not.toContain("gizli");
    expect(cagrilar).toHaveLength(0);
  });

  test.each([
    ["zorunlu_tip_yok", {}],
    ["bilinmeyen_tip", { tip: "BilinmeyenTip", sorgu: "kira" }],
    ["sorgu_sayi", { tip: "BireyselBasvuru", sorgu: 5 }],
    ["fazladan_alan", { tip: "BireyselBasvuru", sorgu: "kira", fazladan: 1 }],
    ["boyut_metin", { tip: "BireyselBasvuru", boyut: "5" }],
    ["sayfa_sifir", { tip: "BireyselBasvuru", sayfa: 0 }],
    ["tip_dizi", { tip: ["BireyselBasvuru"] }],
    ["sorgu_bosluk", { tip: "BireyselBasvuru", sorgu: " \u00a0\ufeff" }],
  ])("sema_disi_govde_gecersiz_govde_adaptore_ulasmaz %s", async (_ad, govde) => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem });
    expect(await cagir("aym", "ara", govde)).toStrictEqual(ayristirma("gecersiz_govde"));
    expect(cagrilar).toHaveLength(0);
  });

  test("gecersiz_govdenin_degerleri_sonuca_ve_gunluge_sizmaz", async () => {
    // `test_jsonschema_hatasi_nonce_sizdirmaz`: şema hatası iletisi geçersiz değeri taşırdı; burada doğrulayıcı yalnız `boolean` döner.
    const nonce = "zq" + Math.random().toString(16).slice(2, 10);
    kur("aym", { ara: sayacli().islem });
    const yanit = await cagir("aym", "ara", { tip: nonce, sorgu: nonce, [nonce]: nonce });
    expect(yanit).toStrictEqual(ayristirma("gecersiz_govde"));
    expect(JSON.stringify([yanit, gunlukler])).not.toContain(nonce);
  });

  test.each(["2026/1\n", "2026-1\r\n"])("desende_sondaki_satir_sonu_adaptore_gitmez %j", async (deger) => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem });
    expect(await cagir("aym", "ara", { tip: "NormDenetimi", esas_no: deger })).toStrictEqual(ayristirma("gecersiz_govde"));
    expect(cagrilar).toHaveLength(0);
    expect((await cagir("aym", "ara", { tip: "NormDenetimi", esas_no: deger.trim() })).sonuc.tamam).toBe(true);
    expect(cagrilar).toHaveLength(1);
  });

  test("adaptor_temiz_json_kopyasi_alir_cagiranin_govdesi_degismez", async () => {
    const alinan: Array<Record<string, unknown>> = [];
    kur("aym", {
      ara: async (_i, govde) => {
        alinan.push(govde);
        govde.kirlet = "kalici"; // adaptör kendi kopyasını değiştirebilir
        return ARAMA;
      },
    });
    const govde = { tip: "BireyselBasvuru", sorgu: "kira", boyut: undefined, sayfa: 2 };
    expect((await cagir("aym", "ara", govde)).sonuc.tamam).toBe(true);
    expect(Object.keys(govde).sort()).toEqual(["boyut", "sayfa", "sorgu", "tip"]); // çağıranın nesnesi değişmedi
    expect(alinan[0]).toEqual({ tip: "BireyselBasvuru", sorgu: "kira", sayfa: 2, kirlet: "kalici" }); // `undefined` alan telde yoktur
    expect(alinan[0]).not.toBe(govde);
  });
});

// ========================================================================================
// Kanarya
// ========================================================================================

describe("kanarya", () => {
  test("kanarya_manifest_govdesiyle_manifestin_kanarya_islemini_cagirir", async () => {
    const alinan: Array<{ istemci: unknown; govde: Record<string, unknown> }> = [];
    kur("aym", {
      ara: async (istemci, govde) => {
        alinan.push({ istemci, govde: structuredClone(govde) }); // girişteki hal
        govde.kirlet = ["kalici"]; // manifestin kendi nesnesi değişmemeli
        return ARAMA;
      },
      getir: async () => {
        throw new Error("kanarya `getir`'i çağırmamalı");
      },
    });
    const manifestGovde = structuredClone(testManifestleri.kaynaklar.aym.kanarya.govde);
    for (let i = 0; i < 2; i++) {
      expect(await cagir("aym", "kanarya", { sizinti: "x".repeat(1000) }), `çağrı ${i}`).toStrictEqual({ sonuc: { tamam: true, veri: ARAMA }, retryAfterSn: null });
    }
    expect(alinan).toHaveLength(2);
    expect(alinan.map((a) => a.govde)).toEqual([manifestGovde, manifestGovde]); // her çağrıda manifestin temiz kopyası (arayanın gövdesi yok sayıldı)
    // Adaptöre çağrı-özel iptal görünümü verilir (R3 M-1: her çağrıda ayrı); altındaki istemci kaynak başına tek örnektir.
    const [ilk, ikinci] = alinan.map((a) => a.istemci as KaynakIstemcisi);
    expect(ilk).not.toBe(ikinci);
    expect((ilk as unknown as Record<symbol, unknown>)[ASIL_ISTEMCI]).toBe((ikinci as unknown as Record<symbol, unknown>)[ASIL_ISTEMCI]);
    expect(testManifestleri.kaynaklar.aym.kanarya.govde).toEqual(manifestGovde); // manifest bozulmadı
  });

  test("kanarya_arayanin_govdesine_bakmaz", async () => {
    kur("aym", { ara: sayacli().islem });
    for (const govde of [undefined, null, "çöp", 5, [], { tip: "yanlis" }]) {
      expect((await cagir("aym", "kanarya", govde)).sonuc.tamam, JSON.stringify(govde)).toBe(true);
    }
  });

  test("kanarya_tarih_alanlari_denetlenir_ve_manifestteki_metin_adaptore_gecer", async () => {
    // Python'da `kanarya` tarih metinlerini adaptörün kendisi çevirirdi; burada ortak hat (`tarihAlanlari`) aynı denetimi yapar.
    const { cagrilar, islem } = sayacli();
    kur("bedesten", { ara: islem }, { ara: ["tarih_bas", "tarih_bit"] });
    expect((await cagir("bedesten", "kanarya", {})).sonuc.tamam).toBe(true);
    expect(cagrilar[0]!.govde).toMatchObject({ tarih_bas: "2025-01-01", tarih_bit: "2025-12-31", phrase: "kira" });
  });

  test("kanarya_manifest_govdesi_sema_disiysa_gecersiz_govde", async () => {
    const bozuk = structuredClone(testManifestleri) as { kaynaklar: Record<string, { kanarya: { govde: Record<string, unknown> } }> };
    bozuk.kaynaklar.aym!.kanarya.govde = { tip: "BilinmeyenTip" };
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem });
    expect(await cagir("aym", "kanarya", {}, { manifestler: bozuk as unknown as CagirManifestleri })).toStrictEqual(ayristirma("gecersiz_govde"));
    expect(cagrilar).toHaveLength(0);
  });

  // Sabit günün sayfası hiç değişmez: kaynağın yeni sayfaları bozulsa da kanarya sağlıklı görünürdü.
  describe("göreli gün (`gun: dun`)", () => {
    const DUNLU = structuredClone(testManifestleri) as { kaynaklar: Record<string, { kanarya: { govde: Record<string, unknown> } }> };
    DUNLU.kaynaklar.resmi_gazete!.kanarya.govde = { gun: "dun" };
    const ek = { manifestler: DUNLU as unknown as CagirManifestleri };
    /** `yanitlar`: sırayla her isteğin sonucu; hata verilirse fırlatılır. */
    const duzen = (an: string, ...yanitlar: unknown[]): unknown[] => {
      const gunler: unknown[] = [];
      kur("resmi_gazete", { fihrist: async (_i, govde) => {
        const y = yanitlar[gunler.push(govde.gun) - 1];
        if (y instanceof Error) throw y;
        return y;
      } }, { fihrist: ["gun"] });
      geriAlinacaklar.push(saatKaynaginiAyarla(() => new Date(an)));
      return gunler;
    };
    const YOK = (): AdaptorHatasi => new AdaptorHatasi("http_404");

    test("dünü sorar, Türkiye takvimiyle; gazete varsa tek istek", async () => {
      const gunler = duzen("2026-12-31T21:30:00Z", ARAMA); // Türkiye'de 1 Ocak 2027
      expect((await cagir("resmi_gazete", "kanarya", {}, ek)).sonuc.tamam).toBe(true);
      expect(gunler).toEqual(["2026-12-31"]);
    });

    test("gazete çıkmayan günde geriye bakar: en çok dört gün, en çok iki ek istek", async () => {
      const uc = duzen("2027-03-13T03:17:00Z", YOK(), new AdaptorHatasi("ayristirma", "yalniz_mukerrer_fihristi:1"), ARAMA);
      expect((await cagir("resmi_gazete", "kanarya", {}, ek)).sonuc.tamam).toBe(true);
      expect(uc).toEqual(["2027-03-12", "2027-03-11", "2027-03-08"]);
      const hic = duzen("2027-03-13T03:17:00Z", YOK(), YOK(), YOK(), ARAMA);
      expect((await cagir("resmi_gazete", "kanarya", {}, ek)).sonuc).toMatchObject({ tamam: false, sebep: "http_404" });
      expect(hic).toHaveLength(3);
    });

    // Bayram arifesinden önceki gün son sayıdır; tatilin her sabahında ve ertesinde bir gazete bulunur.
    test.each([
      ["bir günlük tatil", 1],
      ["üç günlük bayram", 3],
      ["dört günlük bayram", 4],
    ])("%s: ertesi sabaha kadar her gün gazeteye ulaşır", async (_ad, tatil) => {
      const gunMs = 86_400_000;
      const sonSayi = Date.parse("2027-05-15T06:17:00Z");
      for (let gecen = 1; gecen <= tatil + 1; gecen++) {
        const gunler: string[] = [];
        kur("resmi_gazete", { fihrist: async (_i, govde) => {
          gunler.push(govde.gun as string);
          const fark = (Date.parse(`${govde.gun as string}T06:17:00Z`) - sonSayi) / gunMs;
          if (fark > 0 && fark <= tatil) throw YOK();
          return ARAMA;
        } }, { fihrist: ["gun"] });
        geriAlinacaklar.push(saatKaynaginiAyarla(() => new Date(sonSayi + gecen * gunMs)));
        expect((await cagir("resmi_gazete", "kanarya", {}, ek)).sonuc.tamam, `${gecen}. gün: ${gunler.join(" ")}`).toBe(true);
      }
    });

    test("geçici hatada düşen günün sırası döner; yeniden denemede ondan önceki günler sorulmaz, toplam istek üçü aşmaz", async () => {
      const DUSTU = (): AdaptorHatasi => new AdaptorHatasi("http_503");
      const sorulan = async (govde: unknown, ...yanitlar: unknown[]): Promise<[unknown[], unknown]> => {
        const gunler = duzen("2027-03-13T03:17:00Z", ...yanitlar);
        const { sonuc } = await cagir("resmi_gazete", "kanarya", govde, ek);
        return [gunler, sonuc.tamam ? "tamam" : sonuc.kanaryaSirasi];
      };
      const [DUN, ONCEKI, DORT] = ["2027-03-12", "2027-03-11", "2027-03-08"];
      expect(await sorulan({}, DUSTU())).toEqual([[DUN], 0]);
      expect(await sorulan({ sira: 0 }, YOK(), ARAMA)).toEqual([[DUN, ONCEKI], "tamam"]);
      expect((await sorulan({ sira: 0 }, YOK(), YOK(), ARAMA))[0]).toEqual([DUN, ONCEKI]);
      expect(await sorulan({}, YOK(), DUSTU())).toEqual([[DUN, ONCEKI], 1]);
      expect(await sorulan({ sira: 1 }, ARAMA)).toEqual([[ONCEKI], "tamam"]);
      expect(await sorulan({}, YOK(), YOK(), DUSTU())).toEqual([[DUN, ONCEKI, DORT], null]); // istek hakkı bitti
      for (const sira of [-1, 2, 3, 0.5, "1", null]) expect((await sorulan({ sira }, ARAMA))[0], String(sira)).toEqual([DUN]);
    });

    test("tek günlü kanarya ve kanarya olmayan çağrı sıra taşımaz", async () => {
      kur("aym", { ara: async () => { throw new AdaptorHatasi("http_503"); } });
      for (const [islem, govde] of [["kanarya", {}], ["ara", AYM_ARA]] as const) expect(await cagir("aym", islem, govde)).toStrictEqual(hata("http_503"));
    });

    // Resmî Gazete ile mevzuat.gov.tr'nin ortak kovası: üç saniyede birden sık istek siteyi bize kapatabilir.
    test("kanaryanın günleri arasında da kova aralığı (3 sn) korunur", async () => {
      vi.useFakeTimers({ now: Date.parse("2027-03-13T03:17:00Z") });
      const anlar: number[] = [];
      const m = structuredClone(paketliManifestler) as unknown as CagirManifestleri;
      const bekleyen = cagir("resmi_gazete", "kanarya", {}, { manifestler: m, fetchFn: async () => {
        anlar.push(Date.now());
        return new Response("yok", { status: 404 });
      } });
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(40_000);
      expect((await bekleyen).sonuc).toMatchObject({ tamam: false, sebep: "http_404" });
      expect(anlar).toHaveLength(3);
      for (const [i, an] of anlar.entries()) if (i > 0) expect(an - anlar[i - 1]!).toBeGreaterThanOrEqual(3000);
    });

    test("başka hata alarmdır: sonraki güne geçilmez", async () => {
      const gunler = duzen("2027-03-13T03:17:00Z", new AdaptorHatasi("ayristirma_kaymasi", "fihrist_kalemi_yok"), ARAMA);
      expect(await cagir("resmi_gazete", "kanarya", {}, ek)).toStrictEqual({ sonuc: { ...hata("ayristirma_kaymasi", "fihrist_kalemi_yok").sonuc, kanaryaSirasi: 0 }, retryAfterSn: null });
      expect(gunler).toHaveLength(1);
    });

    test("yalnız kanaryanın sözüdür: aracın gövdesinde geçersizdir", async () => {
      const gunler = duzen("2027-03-13T03:17:00Z", ARAMA);
      expect(await cagir("resmi_gazete", "fihrist", { gun: "dun" }, ek)).toStrictEqual(ayristirma("gecersiz_govde"));
      expect(gunler).toEqual([]);
    });
  });

  test("kanarya_da_sure_sinirina_tabidir", async () => {
    const bekleyen = bekleyenAdaptor();
    kur("aym", { ara: bekleyen.islem });
    expect(await cagir("aym", "kanarya", {}, { zamanAsimiMs: 30 })).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
  });
});

// ========================================================================================
// Tarih
// ========================================================================================

describe("tarih alanları", () => {
  test("tarih_metinleri_gecerliyse_adaptore_metin_olarak_gecer", async () => {
    const { cagrilar, islem } = sayacli();
    kur("bedesten", { ara: islem }, { ara: ["tarih_bas", "tarih_bit"] });
    const govde = { phrase: "kira", turler: ["YARGITAYKARARI"], tarih_bas: "2025-01-31", tarih_bit: "2025-12-31", boyut: 5 };
    expect((await cagir("bedesten", "ara", govde)).sonuc.tamam).toBe(true);
    expect(cagrilar[0]!.govde).toEqual(govde);
    expect(typeof cagrilar[0]!.govde.tarih_bas).toBe("string");
  });

  test("tarih_alani_gercek_takvim_gunu_degilse_gecersiz_tarih_adaptor_cagrilmaz", async () => {
    // Şema `format: date` bu alanlarda zaten takvimi denetler; ortak hat savunma derinliğidir. `phrase` şemada serbest metindir.
    const { cagrilar, islem } = sayacli();
    kur("bedesten", { ara: islem }, { ara: ["phrase"] });
    for (const phrase of ["kira", "2026-02-30", "2025-13-01", "0000-01-01", "2026-1-5"]) {
      expect(await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"], phrase }), phrase).toStrictEqual(ayristirma("gecersiz_tarih"));
    }
    expect(cagrilar).toHaveLength(0);
    expect((await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"], phrase: "2024-02-29" })).sonuc.tamam).toBe(true); // artık yıl
    expect((await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"] })).sonuc.tamam).toBe(true); // alan yok: atlanır
    expect(cagrilar).toHaveLength(2);
  });

  test("tarih_alanlari_arama_prototip_zincirine_dusmez", async () => {
    // `adaptor.tarihAlanlari["constructor"]` düz nesne araması `Object` işlevini bulur (yinelenemez → `ic_hata`); `hasOwn` ile bulunmaz sayılır.
    const islemAdi = "constructor";
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem, [islemAdi]: islem }, { ara: ["sorgu"] });
    const ozel = structuredClone(testManifestleri) as { kaynaklar: Record<string, { islemler: string[] }> };
    ozel.kaynaklar.aym!.islemler.push(islemAdi);
    const yanit = await cagir("aym", islemAdi, {}, { manifestler: ozel as unknown as CagirManifestleri });
    expect(yanit).toStrictEqual({ sonuc: { tamam: true, veri: ARAMA }, retryAfterSn: null });
    expect(cagrilar).toHaveLength(1);
    // `tarihAlanlari` hiç yokken de aynı.
    const bos = sayacli();
    kur("aym", { [islemAdi]: bos.islem });
    expect((await cagir("aym", islemAdi, {}, { manifestler: ozel as unknown as CagirManifestleri })).sonuc.tamam).toBe(true);
    // Kendi alanı olan işlem yine denetlenir (`ara` → `sorgu` tarih değil).
    kur("aym", { ara: islem, [islemAdi]: islem }, { ara: ["sorgu"] });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("gecersiz_tarih"));
  });

  test("tarih_alanlari_bildirilmeyen_alanlar_denetlenmez", async () => {
    const { cagrilar, islem } = sayacli();
    kur("bedesten", { ara: islem }); // tarihAlanlari yok
    expect((await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"], phrase: "kira" })).sonuc.tamam).toBe(true);
    expect(cagrilar).toHaveLength(1);
  });

  test("sema_gecen_gelecek_tarihi_adaptor_reddeder", async () => {
    // `test_adaptorun_kendi_dogrulamasi_da_hata_zarfi_olarak_doner`: şemayı geçer (2999-01-01), adaptör `AdaptorHatasi` fırlatır.
    kur("resmi_gazete", {
      fihrist: async () => {
        throw new AdaptorHatasi("ayristirma", "gecersiz_tarih");
      },
    });
    expect(await cagir("resmi_gazete", "fihrist", { gun: "2999-01-01" })).toStrictEqual(ayristirma("gecersiz_tarih"));
  });
});

// ========================================================================================
// Sonuç ve hata eşleme
// ========================================================================================

describe("sonuç", () => {
  const BELGE_ISCI = { mime: "text/html", metin: "SENTETİK ÜST KURUL KARARI", ham_sha256: "0".repeat(64) };

  test("arama_sonucu_tamam_true_veri_ve_isci_cevabina_uyar", async () => {
    kur("aym", { ara: async () => ({ ogeler: [], toplam: 3, uyarilar: ["boyut_kirpildi"] }) });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual({ sonuc: { tamam: true, veri: { ogeler: [], toplam: 3, uyarilar: ["boyut_kirpildi"] } }, retryAfterSn: null });
    expect(IsciCevabi.safeParse({ sonuc: yanit.sonuc.tamam ? yanit.sonuc.veri : null }).success).toBe(true);
  });

  test("belge_sonucu_zod_varsayilanlariyla_doner", async () => {
    kur("aym", { getir: async () => BELGE_ISCI });
    const yanit = await cagir("aym", "getir", { tip: "BireyselBasvuru", uuid: "00000000-0000-4000-8000-0000000000b1" });
    expect(yanit.sonuc).toStrictEqual({ tamam: true, veri: { ...BELGE_ISCI, kunye: null, ham_b64: null, uyarilar: [] } }); // eski yoldaki (`tamYaniti`) ayrıştırılmış çıktı
  });

  test("serbest_nesne_sonucu_gecer_kanarya_ve_sozluk_gibi", async () => {
    kur("yargitay", { sozluk: async () => ({ sozluk: { "İş Mahkemesi": "00000000-0000-4000-8000-0000000000e1" } }) });
    const yanit = await cagir("yargitay", "sozluk", { ad: "mahkeme-turleri" });
    expect(yanit.sonuc).toStrictEqual({ tamam: true, veri: { sozluk: { "İş Mahkemesi": "00000000-0000-4000-8000-0000000000e1" } } });
  });

  test("sonuc_json_e_normallestirilir_nan_null_sinif_ornegi_duz_nesne_islev_alani_duser", async () => {
    // Python `model_dump(mode="json")` paritesi: bekçiden DO RPC'siyle çıkan değerde NaN/undefined/işlev/sınıf örneği kalmaz.
    class Sinif {
      a = 1;
      get hesap() {
        return 2;
      }
      yontem() {
        return 3;
      }
    }
    kur("aym", {
      ara: async () => ({ ogeler: [], toplam: Number.NaN, sonsuz: Number.POSITIVE_INFINITY, ornek: new Sinif(), islev: () => 1, yok: undefined, tarih: new Date(0), ic: { x: undefined, y: [undefined, () => 1, 2] } }),
    });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit.sonuc.tamam).toBe(true);
    const veri = (yanit.sonuc as { veri: Record<string, unknown> }).veri;
    expect(veri).toStrictEqual({ ogeler: [], toplam: null, sonsuz: null, ornek: { a: 1 }, tarih: "1970-01-01T00:00:00.000Z", ic: { y: [null, null, 2] } });
    expect(Object.getPrototypeOf(veri.ornek)).toBe(Object.prototype); // düz nesne, sınıf örneği değil
    expect("islev" in veri || "yok" in veri).toBe(false);
  });

  test.each([
    ["dongusel", () => { const d: Record<string, unknown> = {}; d.kendisi = d; return d; }],
    ["bigint_alan", () => ({ ogeler: [], toplam: 1n })],
    ["bigint", () => 5n],
    ["toJSON_firlatir", () => ({ toJSON() { throw new Error("gizli-toJSON"); } })],
    ["asiri_derin", () => { let d: unknown = "x"; for (let i = 0; i < 200_000; i++) d = [d]; return { derin: d }; }],
  ])("serilestirilemeyen_sonuc_ic_hata %s", async (_ad, uret) => {
    kur("aym", { ara: async () => uret() });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual(ayristirma("ic_hata"));
    expect(JSON.stringify([yanit, gunlukler])).not.toContain("gizli");
    expect(gunlukler.at(-1)).toMatchObject({ durum: "hata", sebep: "ayristirma" });
  });

  test("normallestirme_belge_varsayilanlarini_bozmaz", async () => {
    kur("aym", { getir: async () => ({ ...BELGE_ISCI, kunye: undefined, ham_b64: undefined }) });
    const yanit = await cagir("aym", "getir", { tip: "BireyselBasvuru", uuid: "abc" });
    expect(yanit.sonuc).toStrictEqual({ tamam: true, veri: { ...BELGE_ISCI, kunye: null, ham_b64: null, uyarilar: [] } }); // `undefined` alan düşer, zod varsayılanı dolar
  });

  test.each([
    ["null", null],
    ["undefined", undefined],
    ["metin", "metin"],
    ["sayi", 5],
    ["mantiksal", true],
    ["dizi", []],
    ["islev", () => 1],
    ["sembol", Symbol("x")],
  ])("nesne_olmayan_sonuc_isci_semasi %s", async (_ad, sonuc) => {
    kur("aym", { ara: async () => sonuc });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("isci_semasi"));
  });

  test("adaptor_hatasi_hata_govdesi_ve_retry_after_sn_tasir", async () => {
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("hiz_siniri", "HTTP 429", 300);
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual({ sonuc: { tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" }, retryAfterSn: 300 });
  });

  test.each([30, 0, 604_800])("kaynagin_ham_retry_after_suresi_sonucun_DISINDA_ayri_alanda_tasinir %i", async (ham) => {
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("hiz_siniri", "HTTP 429", 120, ham);
      },
    });
    // `sonuc` (`CagriSonucu`) değişmez: ham süre yalnız bekçinin günlük satırı içindir. Kaynak süre vermediyse anahtar hiç yoktur (yukarıdaki test).
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual({ sonuc: { tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" }, retryAfterSn: 120, kaynakRetryAfterSn: ham });
    expect(JSON.stringify(gunlukler)).not.toMatch(/retry/i); // çağrı başına `cevap` satırı değişmez
  });

  test.each([
    ["insan_dogrulamasi", "captcha"],
    ["http_500", "HTTP 500"],
    ["ayristirma", "json_degil"],
    ["tls", null],
    ["baglanti_kesildi", "dns"],
    ["zaman_asimi", null],
    ["pdf_donusturulemedi", "bozuk"],
    ["indeks_yok", null],
  ] as const)("kaynak_hatalari_hata_zarfi_olur_sonuc_yok %s", async (sebep, ayrinti) => {
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi(sebep, ayrinti);
      },
    });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual(ayrinti === null ? hata(sebep) : hata(sebep, ayrinti)); // `ayrinti` yoksa anahtar hiç yazılmaz
    expect(yanit.sonuc.tamam).toBe(false);
  });

  test("tel_bicimine_uymayan_retry_after_sn_isci_semasi_olur", async () => {
    // `HataGovdesi.retry_after_sn` negatif olmayan tamsayıdır; istemci hep tamsayı üretir, ama adaptör kendi hatasını kurabilir.
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("hiz_siniri", "x", 1.5);
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("isci_semasi"));
  });

  test("adaptor_hatasi_olmayan_hata_nesneleri_ic_hata_olur", async () => {
    // Yapısal olarak `AdaptorHatasi`'na benzeyen ama onun örneği olmayan nesne güvenilmez: iç hata.
    kur("aym", {
      ara: async () => {
        throw Object.assign(new Error("x"), { sebep: "hiz_siniri", ayrinti: "taklit", retryAfterSn: 999 });
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("ic_hata"));
  });
});

// ========================================================================================
// Review Focus 5: 45 sn'yi aşan adaptör ya da beklenmedik istisna
// ========================================================================================

/** `ms` sonra çözülen (varsayılan 46 sn) adaptör; zamanlayıcı test sonunda temizlenir (vitest süreci tutmasın). */
function bekleyenAdaptor(ms = 46_000, deger: unknown = ARAMA) {
  const zamanlayicilar: ReturnType<typeof setTimeout>[] = [];
  const durum = { basladi: 0, bitti: 0 };
  const islem: AdaptorIslemi = () =>
    new Promise((coz) => {
      durum.basladi++;
      zamanlayicilar.push(
        setTimeout(() => {
          durum.bitti++;
          coz(deger);
        }, ms),
      );
    });
  geriAlinacaklar.push(() => zamanlayicilar.forEach(clearTimeout));
  return { islem, durum };
}

describe("zaman_asimi_ve_beklenmedik_istisna", () => {
  test("zaman_asimi_ve_beklenmedik_istisna", async () => {
    // 1) 46 sn bekleyen adaptör, 50 ms'lik sınır: `zaman_asimi`.
    const bekleyen = bekleyenAdaptor(46_000);
    kur("aym", { ara: bekleyen.islem });
    const baslangic = performance.now();
    const asim = await cagir("aym", "ara", { ...AYM_ARA, sorgu: "gizlisorguifadesi" }, { zamanAsimiMs: 50 });
    expect(performance.now() - baslangic).toBeLessThan(5_000);
    expect(asim.sonuc).toMatchObject({ tamam: false, sebep: "zaman_asimi" });
    expect(asim).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
    expect(bekleyen.durum).toEqual({ basladi: 1, bitti: 0 });
    expect(JSON.stringify(asim)).not.toContain("gizlisorguifadesi");

    // 2) Beklenmedik istisna: `{tamam:false, sebep:"ayristirma", ayrinti:"ic_hata"}`; iletisi (sorgudan parça) sonuçta geçmez.
    kur("bedesten", {
      ara: async () => {
        throw new TypeError("gizli");
      },
    });
    const ic = await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"] });
    expect(ic.sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "ic_hata" });
    expect(ic).toStrictEqual(ayristirma("ic_hata"));
    expect(JSON.stringify(ic)).not.toContain("gizli");
    // Günlükte yalnız sınıf adı vardır, ileti değil.
    expect(JSON.stringify(gunlukler)).not.toContain("gizli");
    expect(gunlukler.at(-1)).toMatchObject({ olay: "cevap", kaynak: "bedesten", islem: "ara", durum: "hata", sebep: "ayristirma", istisna: "TypeError" });
  });

  test.each([
    ["RangeError", () => new RangeError("Maximum call stack size exceeded"), "RangeError"],
    ["SyntaxError_JSON", () => new SyntaxError("Unexpected token <"), "SyntaxError"],
    ["TimeoutError_adaptorun_kendisi", () => new DOMException("adaptörün kendi hatası", "TimeoutError"), "DOMException"],
    ["Error", () => new Error("gizli-ileti"), "Error"],
    ["ozel_sinif", () => new (class OzelHata extends Error {})("gizli-ileti"), "OzelHata"],
  ])("beklenmedik_istisna_ic_hata_sinif_adi_yalniz_gunlukte %s", async (_ad, uret, sinif) => {
    // Adaptörün kendi `TimeoutError`'ı da `zaman_asimi` değil `ic_hata`dır (yalnız çağırıcının kendi sınırı çevrilir).
    kur("aym", {
      ara: async () => {
        throw uret();
      },
    });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual(ayristirma("ic_hata"));
    expect(JSON.stringify([yanit, gunlukler])).not.toContain("gizli");
    expect(gunlukler.at(-1)).toMatchObject({ durum: "hata", istisna: sinif });
  });

  test.each([
    ["metin", () => "gizli-metin"],
    ["null", () => null],
    ["undefined", () => undefined],
    ["sayi", () => 42],
    ["nesne", () => ({ mesaj: "gizli-nesne" })],
    ["sembol", () => Symbol("gizli")],
    ["prototipsiz", () => Object.create(null)],
  ])("error_olmayan_firlatma_ic_hata %s", async (_ad, uret) => {
    kur("aym", {
      ara: async () => {
        throw uret();
      },
    });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual(ayristirma("ic_hata"));
    expect(JSON.stringify(gunlukler)).not.toContain("gizli");
    expect(gunlukler.at(-1)).toMatchObject({ durum: "hata", sebep: "ayristirma" });
  });

  test("eszamanli_firlatan_adaptor_da_ic_hata_olur", async () => {
    kur("aym", {
      ara: (() => {
        throw new TypeError("gizli");
      }) as unknown as AdaptorIslemi, // `async` olmayan, doğrudan fırlatan işlev
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("ic_hata"));
  });

  test("adaptorun_beklenmedik_hatasi_sonraki_istekleri_bozmaz", async () => {
    let n = 0;
    kur("aym", {
      ara: async () => {
        if (++n === 1) throw new TypeError("kirildi");
        return ARAMA;
      },
    });
    expect((await cagir("aym", "ara", AYM_ARA)).sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "ic_hata" });
    expect((await cagir("aym", "ara", AYM_ARA)).sonuc.tamam).toBe(true);
  });

  test("zaman_asimindan_sonra_cagirici_calismaya_devam_eder", async () => {
    let n = 0;
    const bekleyen = bekleyenAdaptor(60);
    kur("aym", {
      ara: async (istemci, govde) => {
        if (++n === 1) return bekleyen.islem(istemci, govde);
        return ARAMA;
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA, { zamanAsimiMs: 10 })).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
    expect((await cagir("aym", "ara", AYM_ARA)).sonuc.tamam).toBe(true); // varsayılan sınır
    await new Promise((coz) => setTimeout(coz, 120)); // yarışı kaybeden adaptör sonradan biter: sonucu atılır
    expect(bekleyen.durum.bitti).toBe(1);
  });

  test("zaman_asimindan_sonra_terk_edilen_adaptor_YENI_ISTEK_baslatamaz (R3 M-1)", async () => {
    const AYM_ADRES = "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search";
    const ag = sahteAg(() => jsonYanit({ toplam: 1 }));
    let sonradanHata: unknown = "calismadi";
    let bitti!: () => void;
    const sonradanBitti = new Promise<void>((coz) => (bitti = coz));
    kur("aym", {
      ara: async (istemci) => {
        await istemci.jsonAl("GET", AYM_ADRES); // süre içinde: normal istek
        await new Promise((coz) => setTimeout(coz, 60)); // süre dolar (10 ms), adaptör terk edilir
        try {
          await istemci.jsonAl("GET", AYM_ADRES); // terk edildikten SONRA: ağa çıkmamalı
          sonradanHata = null;
        } catch (hata) {
          sonradanHata = hata;
        }
        bitti();
        return ARAMA;
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA, { zamanAsimiMs: 25, fetchFn: ag.fetchFn })).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
    await sonradanBitti;
    expect(sonradanHata).toBeInstanceOf(AdaptorHatasi);
    expect([(sonradanHata as AdaptorHatasi).sebep, (sonradanHata as AdaptorHatasi).ayrinti]).toEqual(["zaman_asimi", "islem_suresi"]);
    expect(ag.istekler).toHaveLength(1); // yalnız süre içindeki istek çıktı
  });

  test("yarisi_kaybeden_adaptorun_sonradan_reddi_islenmemis_ret_olusturmaz", async () => {
    const islenmemis: unknown[] = [];
    const dinle = (neden: unknown) => void islenmemis.push(neden);
    process.on("unhandledRejection", dinle);
    try {
      kur("aym", {
        ara: () =>
          new Promise((_, reddet) => {
            setTimeout(() => reddet(new TypeError("gizli-gec-ret")), 40);
          }),
      });
      expect(await cagir("aym", "ara", AYM_ARA, { zamanAsimiMs: 5 })).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
      await new Promise((coz) => setTimeout(coz, 120));
      expect(islenmemis).toEqual([]);
    } finally {
      process.off("unhandledRejection", dinle);
    }
  });

  test("sure_sinirindan_once_biten_cagri_etkilenmez_ve_zamanlayici_kalmaz", async () => {
    vi.useFakeTimers();
    kur("aym", { ara: sayacli().islem });
    const yanit = await cagir("aym", "ara", AYM_ARA); // varsayılan 45 sn
    expect(yanit.sonuc.tamam).toBe(true);
    expect(vi.getTimerCount()).toBe(0); // 45 sn'lik zamanlayıcı temizlendi (sızmaz)
  });

  test("zaman_asimi_zamanlayicisi_adaptor_hata_verince_de_temizlenir", async () => {
    vi.useFakeTimers();
    kur("aym", {
      ara: async () => {
        throw new TypeError("x");
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual(ayristirma("ic_hata"));
    expect(vi.getTimerCount()).toBe(0);
  });

  test("islem_suresi_kaynak_istek_sinirindan_uzundur", () => {
    expect(ISLEM_ZAMAN_ASIMI_MS).toBe(45_000);
    expect(ISLEM_ZAMAN_ASIMI_MS).toBeGreaterThan(ZAMAN_ASIMI_MS); // tek istek 20 sn; çok istekli işlem ve kova beklemesi için pay
  });

  test("varsayilan_sinir_45_sn", async () => {
    vi.useFakeTimers();
    const bekleyen = bekleyenAdaptor(46_000);
    kur("aym", { ara: bekleyen.islem });
    let sonuc: TrIsciYaniti | undefined;
    const bekleme = cagir("aym", "ara", AYM_ARA).then((s) => (sonuc = s));
    await vi.advanceTimersByTimeAsync(44_999);
    expect(sonuc).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await bekleme;
    expect(sonuc).toStrictEqual(hata("zaman_asimi", "islem_suresi"));
  });
});

// ========================================================================================
// İstemci (kaynak başına tek örnek, UA, fetch enjeksiyonu)
// ========================================================================================

describe("istemci", () => {
  function istemciYakala(kimlik: string) {
    const istemciler: unknown[] = [];
    kur(kimlik, {
      ara: async (istemci) => {
        istemciler.push((istemci as unknown as Record<symbol, unknown>)[ASIL_ISTEMCI]); // çağrı-özel görünümün altındaki kaynak başına tek istemci
        return ARAMA;
      },
    });
    return istemciler;
  }

  test("istemci_kaynak_basina_surec_boyunca_tek_ornek", async () => {
    const aym = istemciYakala("aym");
    const bedesten = istemciYakala("bedesten");
    await cagir("aym", "ara", AYM_ARA);
    await cagir("aym", "ara", AYM_ARA);
    await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"] });
    expect(aym[0]).toBe(aym[1]);
    expect(aym[0]).not.toBe(bedesten[0]);
    expect((aym[0] as { manifest: { kimlik: string } }).manifest.kimlik).toBe("aym");
  });

  test("istemci_ua_iletisimle_kurulur", async () => {
    const aym = istemciYakala("aym");
    await cagir("aym", "ara", AYM_ARA);
    expect((aym[0] as { ua: string }).ua).toBe("loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)");
  });

  test.each([
    ["yok", undefined],
    ["bos", ""],
    ["bosluk", "   "],
    ["satir_sonu", "a@b.test\nX-Enjekte: 1"],
    ["parantez", "a@b.test) (+baska"],
  ])("ua_iletisimi_gecersizse_istek_cikmaz_yapilandirma %s", async (_ad, deger) => {
    const { cagrilar, islem } = sayacli();
    kur("aym", { ara: islem });
    const env = (deger === undefined ? {} : { UA_ILETISIM: deger }) as unknown as Env;
    expect(await cagir("aym", "ara", AYM_ARA, {}, env)).toStrictEqual(ayristirma("yapilandirma"));
    expect(cagrilar).toHaveLength(0);
  });

  test("ua_degisince_yeni_istemci_kurulur_ve_eskisi_atilir", async () => {
    const aym = istemciYakala("aym");
    await cagir("aym", "ara", AYM_ARA);
    await cagir("aym", "ara", AYM_ARA, {}, { UA_ILETISIM: "baska@ornek.test" } as unknown as Env);
    expect(aym[0]).not.toBe(aym[1]);
    expect((aym[1] as { ua: string }).ua).toBe("loop-hukuk-altyapi/0.1.0 (+baska@ornek.test)");
  });

  test("istemcileri_kapat_onbellegi_bosaltir", async () => {
    const aym = istemciYakala("aym");
    await cagir("aym", "ara", AYM_ARA);
    await istemcileriKapat();
    await cagir("aym", "ara", AYM_ARA);
    expect(aym[0]).not.toBe(aym[1]);
  });

  test("enjekte_fetch_istemciye_ulasir_ve_ua_basligiyla_cikar_her_fetch_kendi_istemcisini_alir", async () => {
    kur("aym", {
      ara: async (istemci) => {
        const { json } = await istemci.jsonAl<{ toplam: number }>("GET", "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search");
        return { ogeler: [], toplam: json.toplam, uyarilar: [] };
      },
    });
    const ag1 = sahteAg(() => jsonYanit({ toplam: 7 }));
    const ag2 = sahteAg(() => jsonYanit({ toplam: 9 }));
    const bir = await cagir("aym", "ara", AYM_ARA, { fetchFn: ag1.fetchFn });
    const iki = await cagir("aym", "ara", AYM_ARA, { fetchFn: ag2.fetchFn });
    expect(bir.sonuc).toMatchObject({ tamam: true, veri: { toplam: 7 } });
    expect(iki.sonuc).toMatchObject({ tamam: true, veri: { toplam: 9 } });
    expect(ag1.istekler).toHaveLength(1);
    expect(ag2.istekler).toHaveLength(1);
    expect(ag1.istekler[0]!.basliklar.get("user-agent")).toBe("loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)");
  });

  test("kaynak_hatalari_adaptor_hatasi_olarak_doner_izinsiz_host", async () => {
    kur("aym", {
      ara: async (istemci) => {
        await istemci.jsonAl("GET", "https://evil.example.com/x");
        return ARAMA;
      },
    });
    const ag = sahteAg(() => jsonYanit({}));
    expect(await cagir("aym", "ara", AYM_ARA, { fetchFn: ag.fetchFn })).toStrictEqual(ayristirma("izinsiz_host"));
    expect(ag.istekler).toHaveLength(0);
  });
});

// ========================================================================================
// Günlük
// ========================================================================================

describe("günlük", () => {
  test("her_cagri_icin_tek_cevap_satiri_ve_alanlari", async () => {
    kur("aym", { ara: sayacli().islem });
    await cagir("aym", "ara", { ...AYM_ARA, sorgu: "gizlisorguifadesi" });
    expect(gunlukler).toHaveLength(1);
    const satir = gunlukler[0]!;
    expect(Object.keys(satir)).toEqual(["zaman", "kova", "kaynak", "islem", "olay", "durum", "sure_ms"]);
    expect(satir).toMatchObject({ kova: "aym", kaynak: "aym", islem: "ara", olay: "cevap", durum: "ok" });
    expect(satir.zaman).toMatch(ZAMAN_KALIBI);
    expect(typeof satir.sure_ms).toBe("number");
    expect(satir.sure_ms as number).toBeGreaterThanOrEqual(0);
  });

  test("kaynak_hatasi_gunlukte_sebep_olarak_yazilir_ayrinti_yazilmaz", async () => {
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("hiz_siniri", "HTTP 429-gizli-ayrinti", 300);
      },
    });
    await cagir("aym", "ara", AYM_ARA);
    expect(gunlukler[0]).toMatchObject({ durum: "hata", sebep: "hiz_siniri" });
    expect(gunlukler[0]).not.toHaveProperty("istisna");
    expect(JSON.stringify(gunlukler)).not.toContain("gizli-ayrinti");
  });

  test("aktif_olmayan_kaynak_ve_bilinmeyen_islem_satirlari", async () => {
    await cagir("aym", "ara", AYM_ARA, { manifestler: durumlu("aym", "olculecek") });
    expect(gunlukler.at(-1)).toMatchObject({ kova: "aym", kaynak: "aym", islem: "ara", durum: "hata", sebep: "kaynak_aktif_degil" });
    // Bilinmeyen kaynak/işlem adları (kullanıcı girdisi) günlüğe girmez.
    await cagir("kullanici-girdisi-gizli", "x", {});
    expect(gunlukler.at(-1)).toMatchObject({ kova: null, kaynak: null, islem: null, durum: "hata", sebep: "ayristirma" });
    expect(JSON.stringify(gunlukler)).not.toContain("gizli");
  });

  test("sorgu_metni_gunluge_ve_sonuca_girmez", async () => {
    const gizli = "zq" + Math.random().toString(16).slice(2, 10);
    kur("aym", {
      ara: async (_i, govde) => {
        throw new RangeError(`sorgu metni: ${String(govde.sorgu)}`);
      },
    });
    const yanit = await cagir("aym", "ara", { ...AYM_ARA, sorgu: gizli });
    expect(JSON.stringify([yanit, gunlukler])).not.toContain(gizli);
    expect(JSON.stringify(gunlukler)).not.toContain("ornek@ornek.test"); // UA iletişimi de yazılmaz
  });

  test("varsayilan_alici_console_log_tek_json_satiri", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void satirlar.push(String(s)));
    kur("aym", { ara: sayacli().islem });
    await kaynakCagirAyrintili(ENV, "aym", "ara", AYM_ARA, { manifestler: AKTIF });
    expect(satirlar).toHaveLength(1);
    expect(JSON.parse(satirlar[0]!)).toMatchObject({ olay: "cevap", kaynak: "aym", durum: "ok" });
  });

  test("gunluk_alicisi_firlatirsa_cagri_dusmez", async () => {
    kur("aym", { ara: sayacli().islem });
    const yanit = await cagir("aym", "ara", AYM_ARA, {
      gunluk: () => {
        throw new Error("günlük kapalı");
      },
    });
    expect(yanit.sonuc.tamam).toBe(true);
  });
});

// ========================================================================================
// Hiçbir yolda istisna fırlatmaz
// ========================================================================================

// R3 M-7: kaynaktan gelen (FMTE vb.) hata metni zarf notlarına (`ayrinti.<kaynak>: ...`) girer; Markdown/HTML/denetim/biçim karakterleri süzülür.
describe("ayrıntı süzgeci (kaynak metni notlara girer)", () => {
  const ayrintiyla = async (ayrinti: string | null) => {
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("ayristirma", ayrinti);
      },
    });
    const y = await cagir("aym", "ara", AYM_ARA);
    return y.sonuc.tamam ? undefined : (y.sonuc as { ayrinti?: string }).ayrinti;
  };

  test("Markdown/HTML/tablo/başlık/bağlantı karakterleri ve denetim + biçim (Cf) karakterleri süzülür; kelimeler kalır", async () => {
    const kotu = "**Kalın** [tıkla](https://x.example/a) <img src=x onerror=1> `kod` | tablo\n# başlık ~~üstü~~ {{şablon}} \\kaçış \u202esağdan\u200bsola\u0007\u0000 &lt;b&gt;";
    const sonuc = await ayrintiyla(kotu);
    expect(sonuc).toBeDefined();
    expect(sonuc).not.toMatch(/[`*\[\]<>|\\~#{}&]/);
    expect(sonuc).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    // Kelimeler ve güvenli noktalama korunur; yalnız süzülen karakterler gider (boşluklar tek boşluğa iner).
    for (const kelime of ["Kalın", "tıkla", "https://x.example/a", "kod", "tablo", "başlık", "şablon", "kaçış", "sağdan", "sola"]) expect(sonuc, kelime).toContain(kelime);
    expect(sonuc).not.toMatch(/ {2}/);
  });

  test.each([
    ["sabit kod", "belge_servisi"],
    ["kopru kodu", "kopru_ua_ascii_degil"],
    ["http kodu", "http_404"],
    ["FMTY", "FMTY=ERROR"],
    ["Türkçe FMTE metni", "Kayıt sayısı 20'den fazla olamaz"],
    ["noktalama (_ . : / ; = -)", "a_b.c:d/e;f=g-h"],
  ])("güvenli ayrıntı DEĞİŞMEZ: %s", async (_ad, ayrinti) => {
    expect(await ayrintiyla(ayrinti)).toBe(ayrinti);
  });

  test("yalnız süzülen karakterlerden oluşan ayrıntı yok sayılır (ayrinti alanı hiç yazılmaz)", async () => {
    const y = await (async () => {
      kur("aym", {
        ara: async () => {
          throw new AdaptorHatasi("ayristirma", "<>**``||\u200b");
        },
      });
      return cagir("aym", "ara", AYM_ARA);
    })();
    expect(y.sonuc).toStrictEqual({ tamam: false, sebep: "ayristirma" });
  });

  test("ayrıntı yokken (null) davranış değişmez", async () => {
    expect(await ayrintiyla(null)).toBeUndefined();
  });
});

describe("asla firlatmaz", () => {
  test.each([
    ["env_undefined", undefined],
    ["env_null", null],
  ])("bozuk_env_ic_hata_ya_da_yapilandirma_%s", async (_ad, env) => {
    kur("aym", { ara: sayacli().islem });
    const yanit = await kaynakCagirAyrintili(env as unknown as Env, "aym", "ara", AYM_ARA, { manifestler: AKTIF, gunluk: () => undefined });
    expect(yanit.sonuc.tamam).toBe(false);
    expect(yanit.sonuc).toMatchObject({ sebep: "ayristirma" });
  });

  test("bozuk_tipli_ad_argumanlari_firlatmaz", async () => {
    for (const [kaynak, islem] of [[undefined, undefined], [null, 5], [{}, []], [Symbol.iterator, "ara"]] as const) {
      const yanit = await kaynakCagirAyrintili(ENV, kaynak as unknown as string, islem as unknown as string, {}, { manifestler: AKTIF, gunluk: () => undefined });
      expect(yanit.sonuc.tamam).toBe(false);
    }
  });

  test("manifestler_olmayan_kaynak_ayristirma", async () => {
    const yanit = await kaynakCagirAyrintili(ENV, "aym", "ara", AYM_ARA, { manifestler: { kaynaklar: {} }, gunluk: () => undefined });
    expect(yanit).toStrictEqual(ayristirma("bilinmeyen_islem"));
  });
});
