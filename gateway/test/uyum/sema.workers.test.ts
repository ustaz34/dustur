// `semaTara` Workers çalışma zamanında (workerd/V8, Node değil) aynı sonucu verir: Unicode özellik kaçışları, geriye bakan (lookbehind) desenler,
// TextEncoder/TextDecoder ve Türkçe büyük/küçük harf yardımcıları orada da çalışmalıdır. Ağ yok; Node testlerinin (`sema.test.ts`) küçük bir alt kümesi.

import { describe, expect, test } from "vitest";

import { SEMA_AZAMI_BAYT, semaTara } from "../../src/uyum/sema";
import { SOZLUK, tara, yerler } from "./sema-ortak";

describe("sema_tara (Workers çalışma zamanı)", () => {
  test("turkce_ad_katlama_ve_siniflama", () => {
    const sonuc = tara(`CREATE TABLE Kisi (TCKN varchar(11), "İletişim_Telefonu" text, DOĞUM_TARİHİ date, ip_adresi inet, saglik_raporu text, urun_adi text, fiyat int);`);
    expect(sonuc.isaretler.map((i) => [i.yer, i.sinif, i.ozel_nitelikli])).toEqual([
      ["Kisi.TCKN", "kimlik", false],
      ["Kisi.İletişim_Telefonu", "iletisim", false],
      ["Kisi.DOĞUM_TARİHİ", "dogum_tarihi", false],
      ["Kisi.ip_adresi", "cevrimici_kimlik", false],
      ["Kisi.saglik_raporu", "saglik", true],
    ]);
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true });
  });

  test("paket_ve_boyut", () => {
    expect(semaTara({ paketler: ["@sentry/node@7", "stripe==7.0", "iyzipay"] }, SOZLUK).profil_katkisi).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
    const buyuk = "CREATE TABLE a (email text);\n-- " + "ş".repeat(SEMA_AZAMI_BAYT / 2) + "\nCREATE TABLE b (tckn text);";
    const sonuc = tara(buyuk);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(yerler(sonuc)).toEqual(["a.email"]);
  });
});
