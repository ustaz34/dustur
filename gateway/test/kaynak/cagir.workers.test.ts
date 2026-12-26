// Süreç içi kaynak çağırıcısı — Workers çalışma zamanı (workerd) duman testi (Task 4).
//
// `cagir.test.ts` (düz Node) asıl davranış testidir; bu dosya aynı kodun workerd'de de çalıştığını doğrular. Asıl risk: Workers `eval` ve `new Function`
// yasaklar; Ajv'nin olağan `compile()` yolu ikisini de kullanır. Gövde doğrulayıcıları bu yüzden derleme zamanında üretilir (`scripts/isci-sema.mjs`) ve
// burada ilk kez gerçek bir Workers izolesinde çalışır. Ayrıca `setTimeout` tabanlı 45 sn yarışı, `Headers`/`Response` ile istemci ve zod doğrulaması.
// Kendi kendine yeter (Node modülü içe aktarmaz); `fetch` sahte işlevdir, canlı kaynağa istek atılmaz.

import { afterEach, describe, expect, test } from "vitest";

import type { Env } from "../../src/env";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { adaptorBul, adaptorSil, kaydet, type AdaptorIslemi } from "../../src/kaynak/kayit";
import { govdeGecerliMi, semaVarMi } from "../../src/kaynak/sema";
import testManifestleri from "../manifestler/aktif.json";

const ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
const AKTIF: CagirManifestleri = testManifestleri;
const ARAMA = { ogeler: [], toplam: 0, uyarilar: [] };
const AYM_ARA = { tip: "BireyselBasvuru", sorgu: "kira" };

const geri: Array<() => void> = [];
afterEach(() => {
  while (geri.length > 0) geri.pop()!();
});

function kur(kimlik: string, islemler: Record<string, AdaptorIslemi>): void {
  const onceki = adaptorBul(kimlik);
  adaptorSil(kimlik);
  kaydet({ kimlik, islemler });
  geri.push(() => {
    adaptorSil(kimlik);
    if (onceki !== undefined) kaydet(onceki);
  });
}

const cagir = (kaynak: string, islem: string, govde: unknown, ek: Parameters<typeof kaynakCagirAyrintili>[4] = {}) =>
  kaynakCagirAyrintili(ENV, kaynak, islem, govde, { manifestler: AKTIF, gunluk: () => undefined, ...ek });

describe("üretilmiş gövde doğrulayıcıları (eval yok)", () => {
  test("dogrulayicilar_workerd_icinde_calisir", () => {
    expect(semaVarMi("aym", "ara")).toBe(true);
    expect(govdeGecerliMi("aym", "ara", AYM_ARA)).toBe(true);
    expect(govdeGecerliMi("aym", "ara", { tip: "Yanlis" })).toBe(false);
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", fazladan: 1 })).toBe(false);
    expect(govdeGecerliMi("aym", "ara", { tip: "NormDenetimi", esas_no: "2026/1\n" })).toBe(false); // `$` yalnız girdi sonu
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: "\ufeff" })).toBe(false); // ECMA boşluğu
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: "\u0085" })).toBe(true);
  });

  test("format_date_takvimi_denetler", () => {
    const tarih = (gun: string) => govdeGecerliMi("bedesten", "ara", { turler: ["YARGITAYKARARI"], tarih_bas: gun });
    expect(tarih("2024-02-29")).toBe(true);
    expect(tarih("2025-02-29")).toBe(false);
    expect(tarih("2026-04-31")).toBe(false);
  });

  test("buyuk_gorunmez_sinif_kume_workerd_ile_ayni", () => {
    // `\S` deseni: tek karakterlik sorgu ECMA boşluğu değilse geçerli (Unicode Zs dahil).
    for (const bosluk of [" ", "\t", "\n", "\u00a0", "\u1680", "\u2003", "\u2028", "\u2029", "\u202f", "\u3000", "\ufeff"]) {
      expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: bosluk }), JSON.stringify(bosluk)).toBe(false);
    }
    for (const degil of ["a", "\u0085", "\u180e", "\u200b"]) {
      expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: degil }), JSON.stringify(degil)).toBe(true);
    }
  });
});

describe("çağırıcı (workerd)", () => {
  test("sonuc_ve_hata_eslemesi", async () => {
    kur("aym", { ara: async () => ARAMA, getir: async () => ({ mime: "text/html", metin: "x", ham_sha256: "0".repeat(64) }) });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual({ sonuc: { tamam: true, veri: ARAMA }, retryAfterSn: null });
    const belge = await cagir("aym", "getir", { tip: "BireyselBasvuru", uuid: "abc" });
    expect(belge.sonuc).toMatchObject({ tamam: true, veri: { mime: "text/html", kunye: null, ham_b64: null, uyarilar: [] } });
    expect(await cagir("aym", "ara", { tip: "Yanlis" })).toStrictEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_govde" }, retryAfterSn: null });
    expect(await cagir("yok", "ara", {})).toStrictEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "bilinmeyen_islem" }, retryAfterSn: null });
  });

  test("sonuc_json_e_normallestirilir_ve_serilestirilemeyen_sonuc_ic_hata", async () => {
    class Sinif {
      a = 1;
    }
    kur("aym", { ara: async () => ({ ogeler: [], toplam: Number.NaN, ornek: new Sinif(), islev: () => 1, yok: undefined }) });
    const yanit = await cagir("aym", "ara", AYM_ARA);
    expect(yanit).toStrictEqual({ sonuc: { tamam: true, veri: { ogeler: [], toplam: null, ornek: { a: 1 } } }, retryAfterSn: null });
    expect(Object.getPrototypeOf((yanit.sonuc as { veri: { ornek: object } }).veri.ornek)).toBe(Object.prototype);

    kur("aym", { ara: async () => ({ ogeler: [], toplam: 1n }) });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "ic_hata" }, retryAfterSn: null });
  });

  test("kapali_kaynak_ve_hata_zarfi", async () => {
    const olculecek = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, { durum: string }> };
    olculecek.kaynaklar.aym!.durum = "olculecek";
    expect(await cagir("aym", "ara", AYM_ARA, { manifestler: olculecek as unknown as CagirManifestleri })).toStrictEqual({
      sonuc: { tamam: false, sebep: "kaynak_aktif_degil" },
      retryAfterSn: null,
    });
    kur("aym", {
      ara: async () => {
        throw new AdaptorHatasi("hiz_siniri", "HTTP 429", 300);
      },
    });
    expect(await cagir("aym", "ara", AYM_ARA)).toStrictEqual({ sonuc: { tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" }, retryAfterSn: 300 });
  });

  test("zaman_asimi_ve_beklenmedik_istisna_workerd_icinde", async () => {
    let zamanlayici: ReturnType<typeof setTimeout> | undefined;
    kur("aym", { ara: () => new Promise((coz) => void (zamanlayici = setTimeout(() => coz(ARAMA), 46_000))) });
    const asim = await cagir("aym", "ara", AYM_ARA, { zamanAsimiMs: 50 });
    clearTimeout(zamanlayici);
    expect(asim).toStrictEqual({ sonuc: { tamam: false, sebep: "zaman_asimi", ayrinti: "islem_suresi" }, retryAfterSn: null });

    kur("bedesten", {
      ara: async () => {
        throw new TypeError("gizli");
      },
    });
    const ic = await cagir("bedesten", "ara", { turler: ["YARGITAYKARARI"] });
    expect(ic).toStrictEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "ic_hata" }, retryAfterSn: null });
    expect(JSON.stringify(ic)).not.toContain("gizli");
  });

  test("istemci_enjekte_fetch_ile_ua_basligi_gonderir", async () => {
    const istekler: Array<{ url: string; ua: string | null }> = [];
    const fetchFn = (async (girdi: unknown, init: RequestInit = {}): Promise<Response> => {
      istekler.push({ url: String(girdi), ua: new Headers(init.headers).get("user-agent") });
      return new Response(JSON.stringify({ toplam: 5 }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    kur("aym", {
      ara: async (istemci) => {
        const { json } = await istemci.jsonAl<{ toplam: number }>("GET", "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search");
        return { ogeler: [], toplam: json.toplam, uyarilar: [] };
      },
    });
    const yanit = await cagir("aym", "ara", AYM_ARA, { fetchFn });
    expect(yanit.sonuc).toMatchObject({ tamam: true, veri: { toplam: 5 } });
    expect(istekler).toEqual([{ url: "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search", ua: "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)" }]);
    // UA yoksa istek hiç çıkmaz.
    const yapilandirmasiz = await kaynakCagirAyrintili({} as unknown as Env, "aym", "ara", AYM_ARA, { manifestler: AKTIF, fetchFn, gunluk: () => undefined });
    expect(yapilandirmasiz.sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "yapilandirma" });
    expect(istekler).toHaveLength(1);
  });
});
