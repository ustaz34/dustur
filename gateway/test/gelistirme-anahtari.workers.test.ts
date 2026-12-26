// Geliştirme Bearer anahtarı: asgari uzunluk sınırı (Zero Trust'sız geçici yayın, docs/kurulum.md §A.10).
//
// Kısa anahtar sessizce kabul edilmez: kapıyı KAPALI tutan yönde bozulur. Burada yalnız `gelistirmeAnahtariGecerliMi` doğrudan sınanır;
// uçtan uca red `iskelet.workers.test.ts` içindedir. Sır yok: tüm anahtarlar bu dosyada üretilen sahte değerlerdir.

import { describe, expect, test } from "vitest";

import type { Env } from "../src/env";
import { GELISTIRME_ANAHTARI_ASGARI_UZUNLUK, gelistirmeAnahtariGecerliMi } from "../src/erisim";

const ortam = (ek: Partial<Env>): Env => ({ ORTAM: "gelistirme", ...ek }) as Env;
const anahtarUret = (uzunluk: number): string => "k".repeat(uzunluk);

describe("gelistirmeAnahtariGecerliMi: asgari anahtar uzunluğu", () => {
  test("test_asgari_uzunluk_32_karakter", () => {
    expect(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK).toBe(32);
  });

  test("test_tam_sinirdaki_anahtar_kabul_edilir", async () => {
    const anahtar = anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: anahtar }), anahtar)).toBe(true);
  });

  test("test_siniri_asan_anahtar_kabul_edilir", async () => {
    const anahtar = anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK + 32);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: anahtar }), anahtar)).toBe(true);
  });

  test.each([1, 8, 16, GELISTIRME_ANAHTARI_ASGARI_UZUNLUK - 1])(
    "test_%i_karakterlik_kisa_anahtar_dogru_sunulsa_da_reddedilir",
    async (uzunluk) => {
      const anahtar = anahtarUret(uzunluk);
      expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: anahtar }), anahtar)).toBe(false);
    },
  );

  test("test_kisa_anahtar_icin_uzun_belirtec_de_gecmez", async () => {
    const kisa = anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK - 1);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: kisa }), `${kisa}k`)).toBe(false);
  });

  test("test_bos_ya_da_tanimsiz_anahtar_reddedilir", async () => {
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: "" }), "")).toBe(false);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: undefined }), "x")).toBe(false);
  });

  test("test_yanlis_belirtec_uzun_anahtarda_yine_reddedilir", async () => {
    const anahtar = anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: anahtar }), anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK - 1))).toBe(false);
    expect(await gelistirmeAnahtariGecerliMi(ortam({ GELISTIRME_API_ANAHTARI: anahtar }), `${anahtar}k`)).toBe(false);
  });

  test.each(["uretim", "", "Gelistirme", undefined])("test_ortam_%s_iken_uzun_anahtar_da_reddedilir", async (ortamDegeri) => {
    const anahtar = anahtarUret(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK + 16);
    const env = { ORTAM: ortamDegeri, GELISTIRME_API_ANAHTARI: anahtar } as Env;
    expect(await gelistirmeAnahtariGecerliMi(env, anahtar)).toBe(false);
  });
});
