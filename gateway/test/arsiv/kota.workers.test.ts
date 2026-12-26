// Harcama tavanı sayaçları (Görev 4): src/arsiv/kota.ts, workerd'de yerel D1 üzerinde (arsiv_sicak.kota).
//
// Saat hep açıkça verilir (`simdi`): gerçek saate bağlı test yoktur. Tavan D1'de değil kodda durur (`KOTA_TAVANLARI`, donmuş); testler küçük tavanlar için
// `kotaAyir`/`kotaDurumu`'nun isteğe bağlı `tavanlar` parametresini kullanır (aşağıda `ayir`/`durum` sarmalayıcıları).

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test } from "vitest";

import {
  KALICI_DONEM_BASI,
  KOTA_KALEMLERI,
  KOTA_TAVANLARI,
  donemBasi,
  kotaAyir,
  kotaDurumu,
  kotaEkle,
  kotaAkisIade,
  kotaIade,
  sonrakiDonemBasi,
  type AkisKalemi,
  type KotaKalemi,
  type StokKalemi,
} from "../../src/arsiv/kota";
import { D1_OKUMA_TAVANI_AYLIK, D1_YAZMA_TAVANI_AYLIK, GOMME_PARCA_TAVANI_AYLIK, R2_BAYT_TAVANI, VEKTOR_SORGU_TAVANI_GUNLUK, VEKTOR_TAVANI } from "../../src/arsiv/tipler";

const DB = env.ARSIV_SICAK;
const T = (iso: string): Date => new Date(iso);

/** Bu testteki tavan geçersiz kılmaları (tipler.ts sabitinin değiştiğini ya da küçük bir tavanı benzetir); `afterEach` temizler. */
let tavanlar: Partial<Record<KotaKalemi, number>> = {};
const tavanKur = (kalem: KotaKalemi, tavan: number): void => {
  tavanlar = { ...tavanlar, [kalem]: tavan };
};
const ayir = (kalem: KotaKalemi, miktar: number, simdi: Date): Promise<boolean> => kotaAyir(DB, kalem, miktar, simdi, tavanlar);
const durum = (simdi: Date): ReturnType<typeof kotaDurumu> => kotaDurumu(DB, simdi, tavanlar);

/** Sayacı `simdi`'nin dönemiyle ve verilen kullanımla elle kurar (satır `kotaAyir`'dan önce vardır). */
async function sayacKur(kalem: KotaKalemi, simdi: Date, kullanilan: number): Promise<void> {
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, ?3)").bind(kalem, donemBasi(kalem, simdi), kullanilan).run();
}

async function satir(kalem: KotaKalemi): Promise<{ donem_bas: string; kullanilan: number } | null> {
  return DB.prepare("SELECT donem_bas, kullanilan FROM kota WHERE kalem = ?1").bind(kalem).first();
}

afterEach(async () => {
  tavanlar = {};
  await DB.prepare("DELETE FROM kota").run();
});

describe("kota: tavan", () => {
  test("kota_tavani_asilmaz", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    tavanKur("d1_yazilan_satir", 10);
    expect(await ayir("d1_yazilan_satir", 4, simdi)).toBe(true);
    expect(await ayir("d1_yazilan_satir", 4, simdi)).toBe(true);
    expect(await ayir("d1_yazilan_satir", 4, simdi)).toBe(false); // 8 + 4 > 10
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(8); // reddedilen ayırma hiçbir şey eklemez
    expect(await ayir("d1_yazilan_satir", 2, simdi)).toBe(true); // tavana TAM oturan ayırma geçer
    expect(await ayir("d1_yazilan_satir", 1, simdi)).toBe(false);
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(10);
  });

  test("eszamanli_20_cagrida_toplam_ayrilan_tavani_asmaz", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    // Tek birimlik 20 çağrı, tavan 10: tam 10'u geçer.
    tavanKur("vektor_saklanan", 10);
    const tek = await Promise.all(Array.from({ length: 20 }, () => ayir("vektor_saklanan", 1, simdi)));
    expect(tek.filter(Boolean)).toHaveLength(10);
    expect((await satir("vektor_saklanan"))?.kullanilan).toBe(10);

    // Üçer birimlik 20 çağrı, tavan 10: yalnız 3'ü geçer (9 ≤ 10), sayaç ayrılan toplamın ta kendisidir.
    tavanKur("r2_bayt", 10);
    const uc = await Promise.all(Array.from({ length: 20 }, () => ayir("r2_bayt", 3, simdi)));
    const ayrilan = uc.filter(Boolean).length * 3;
    expect(ayrilan).toBe(9);
    expect((await satir("r2_bayt"))?.kullanilan).toBe(ayrilan);

    // Karışık boyutlar: toplam ayrılan hiçbir zaman tavanı aşmaz, sayaçla örtüşür.
    tavanKur("d1_yazilan_satir", 10);
    const miktarlar = Array.from({ length: 20 }, (_, i) => (i % 4) + 1);
    const sonuc = await Promise.all(miktarlar.map((m) => ayir("d1_yazilan_satir", m, simdi)));
    const toplam = miktarlar.reduce((t, m, i) => t + (sonuc[i] ? m : 0), 0);
    expect(toplam).toBeLessThanOrEqual(10);
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(toplam);
  });

  test("tavan_koddan_gelir_sabit_degisince_mevcut_satirin_etkin_tavani_degisir", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    // Tabloda tavan sütunu yoktur: eskimiş tavan saklanamaz.
    const sutunlar = (await DB.prepare("SELECT name FROM pragma_table_info('kota') ORDER BY cid").all<{ name: string }>()).results.map((s) => s.name);
    expect(sutunlar).toEqual(["kalem", "donem_bas", "kullanilan"]);

    // Geçersiz kılma verilmezse (üretim yolu) satır koddaki tavanla çalışır ve kullanım yazılır.
    expect(await kotaAyir(DB, "d1_yazilan_satir", 5, simdi)).toBe(true);
    expect(await kotaAyir(DB, "d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK - 5, simdi)).toBe(true);
    expect(await kotaAyir(DB, "d1_yazilan_satir", 1, simdi)).toBe(false); // koddaki tavan: 47M
    await sayacKur("d1_yazilan_satir", simdi, 5);
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: "2027-01-18T00:00:00.000Z", kullanilan: 5 });
    expect((await kotaDurumu(DB, simdi)).d1_yazilan_satir.tavan).toBe(D1_YAZMA_TAVANI_AYLIK);

    // Sabit düşer: MEVCUT satır hemen yeni tavanla çalışır (5 + 2 > 6 reddedilir, 5 + 1 ≤ 6 geçer).
    tavanKur("d1_yazilan_satir", 6);
    expect(await ayir("d1_yazilan_satir", 2, simdi)).toBe(false);
    expect(await ayir("d1_yazilan_satir", 1, simdi)).toBe(true);
    expect((await durum(simdi)).d1_yazilan_satir).toEqual({ kullanilan: 6, tavan: 6, donem_bas: "2027-01-18T00:00:00.000Z" });

    // Sabit yükselir: aynı satır daha fazlasını alır.
    tavanKur("d1_yazilan_satir", 100);
    expect(await ayir("d1_yazilan_satir", 90, simdi)).toBe(true);
    expect(await ayir("d1_yazilan_satir", 5, simdi)).toBe(false); // 96 + 5 > 100
    expect((await durum(simdi)).d1_yazilan_satir).toEqual({ kullanilan: 96, tavan: 100, donem_bas: "2027-01-18T00:00:00.000Z" });
  });

  test("KOTA_TAVANLARI_donmustur_ve_gecersiz_kilma_dogrulanir", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    expect(Object.isFrozen(KOTA_TAVANLARI)).toBe(true);
    expect(() => {
      (KOTA_TAVANLARI as Record<KotaKalemi, number>).r2_bayt = 1;
    }).toThrow(TypeError); // ES modülleri katı kiptir: donmuş nesneye yazmak hata verir
    expect(KOTA_TAVANLARI.r2_bayt).toBe(R2_BAYT_TAVANI);
    // Geçersiz kılma doğrulanır: negatif, kesirli ya da sonsuz tavan reddedilir ve hiçbir şey yazılmaz.
    for (const t of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(kotaAyir(DB, "r2_bayt", 1, simdi, { r2_bayt: t }), String(t)).rejects.toThrow(RangeError);
      await expect(kotaDurumu(DB, simdi, { r2_bayt: t }), String(t)).rejects.toThrow(RangeError);
    }
    expect(await satir("r2_bayt")).toBeNull();
    // Geçersiz kılma yalnız verilen kalemi etkiler; diğerleri koddaki tavanla kalır.
    const d = await kotaDurumu(DB, simdi, { r2_bayt: 7 });
    expect(d.r2_bayt.tavan).toBe(7);
    expect(d.vektor_saklanan.tavan).toBe(VEKTOR_TAVANI);
  });

  test("tavandan_buyuk_ilk_ayirma_reddedilir_ve_sayaci_bozmaz", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    expect(await ayir("vektor_saklanan", VEKTOR_TAVANI + 1, simdi)).toBe(false);
    expect((await satir("vektor_saklanan"))?.kullanilan).toBe(0);
    expect(await ayir("vektor_saklanan", VEKTOR_TAVANI, simdi)).toBe(true);
  });

  test("buyuk_bayt_sayilari_kayipsiz_r2_12_GiB", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    expect(R2_BAYT_TAVANI).toBe(12_884_901_888); // 2**32'yi aşar
    expect(await ayir("r2_bayt", R2_BAYT_TAVANI - 1, simdi)).toBe(true);
    expect((await satir("r2_bayt"))?.kullanilan).toBe(R2_BAYT_TAVANI - 1);
    expect(await ayir("r2_bayt", 1, simdi)).toBe(true);
    expect(await ayir("r2_bayt", 1, simdi)).toBe(false);
  });

  test("gecersiz_miktar_RangeError_ve_hicbir_sey_yazilmaz", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    for (const m of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      await expect(ayir("d1_yazilan_satir", m, simdi), String(m)).rejects.toThrow(RangeError);
    }
    await expect(ayir("d1_yazilan_satir", 1, new Date("gecersiz"))).rejects.toThrow(RangeError);
    expect(await satir("d1_yazilan_satir")).toBeNull();
    // Sıfır miktar geçerlidir: yer varsa true, sayaç değişmez.
    expect(await ayir("d1_yazilan_satir", 0, simdi)).toBe(true);
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(0);
  });
});

describe("kota: dönem (akış kalemleri)", () => {
  test("kota_donemi_18inde_sifirlanir", async () => {
    const once = T("2027-01-17T23:59:00.000Z");
    const sonra = T("2027-01-18T00:00:00.000Z");
    tavanKur("d1_yazilan_satir", 10);
    expect(await ayir("d1_yazilan_satir", 10, once)).toBe(true);
    expect(await ayir("d1_yazilan_satir", 1, once)).toBe(false); // dönem dolu
    expect((await satir("d1_yazilan_satir"))?.donem_bas).toBe("2026-12-18T00:00:00.000Z");

    // 18'i 00:00 UTC: yeni dönem, sayaç sıfırlandı.
    expect(await ayir("d1_yazilan_satir", 10, sonra)).toBe(true);
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: "2027-01-18T00:00:00.000Z", kullanilan: 10 });
    expect(await ayir("d1_yazilan_satir", 1, sonra)).toBe(false);

    // 2027-02-17 hâlâ aynı dönemdedir (sıfırlanmaz); 2027-02-18 yeni dönemdir.
    expect(await ayir("d1_yazilan_satir", 1, T("2027-02-17T23:59:59.999Z"))).toBe(false);
    expect((await satir("d1_yazilan_satir"))?.donem_bas).toBe("2027-01-18T00:00:00.000Z");
    expect(await ayir("d1_yazilan_satir", 10, T("2027-02-18T00:00:00.000Z"))).toBe(true);
    expect((await satir("d1_yazilan_satir"))?.donem_bas).toBe("2027-02-18T00:00:00.000Z");
  });

  test("d1_yazilan_satir_gece_yarisi_sifirlanmaz_yalniz_fatura_gunu", async () => {
    const gece = [T("2027-02-10T23:59:59.999Z"), T("2027-02-11T00:00:00.000Z")] as const;
    tavanKur("d1_yazilan_satir", 5);
    expect(await ayir("d1_yazilan_satir", 5, gece[0])).toBe(true);
    expect(await ayir("d1_yazilan_satir", 1, gece[1])).toBe(false);
    expect(await ayir("d1_yazilan_satir", 5, T("2027-02-18T00:00:00.000Z"))).toBe(true);
  });

  test("vektor_sorgu_gunluk_UTC_gece_yarisi_sifirlanir", async () => {
    const once = T("2027-02-10T23:59:59.999Z");
    const sonra = T("2027-02-11T00:00:00.000Z");
    tavanKur("vektor_sorgu_gunluk", 3);
    expect(await ayir("vektor_sorgu_gunluk", 3, once)).toBe(true);
    expect(await ayir("vektor_sorgu_gunluk", 1, once)).toBe(false);
    expect((await satir("vektor_sorgu_gunluk"))?.donem_bas).toBe("2027-02-10T00:00:00.000Z");
    // Ertesi gün 00:00 UTC: sıfırlandı (fatura gününü beklemez).
    expect(await ayir("vektor_sorgu_gunluk", 3, sonra)).toBe(true);
    expect(await satir("vektor_sorgu_gunluk")).toEqual({ donem_bas: "2027-02-11T00:00:00.000Z", kullanilan: 3 });
    expect(await ayir("vektor_sorgu_gunluk", 1, sonra)).toBe(false);
    // Aynı günün ilerisi aynı dönemdir.
    expect(await ayir("vektor_sorgu_gunluk", 1, T("2027-02-11T23:59:59.999Z"))).toBe(false);
  });

  test("saat_geriye_giderse_sayac_sifirlanmaz_ve_donem_geri_alinmaz", async () => {
    tavanKur("d1_yazilan_satir", 10);
    await sayacKur("d1_yazilan_satir", T("2027-02-20T00:00:00.000Z"), 7);
    // Başka bir izolenin saati geride (saat kayması): sayaç korunur, dönem eski tarihe dönmez.
    expect(await ayir("d1_yazilan_satir", 4, T("2027-01-20T00:00:00.000Z"))).toBe(false);
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 7 });
  });

  test("donemBasi_ve_sonrakiDonemBasi", () => {
    const aylik = (iso: string): string => donemBasi("d1_yazilan_satir", T(iso));
    expect(aylik("2027-01-17T23:59:59.999Z")).toBe("2026-12-18T00:00:00.000Z"); // yıl sınırı
    expect(aylik("2027-01-18T00:00:00.000Z")).toBe("2027-01-18T00:00:00.000Z");
    expect(aylik("2027-02-17T12:00:00.000Z")).toBe("2027-01-18T00:00:00.000Z");
    expect(aylik("2028-03-01T00:00:00.000Z")).toBe("2028-02-18T00:00:00.000Z"); // artık yıl şubatı
    expect(donemBasi("vektor_sorgu_gunluk", T("2027-02-11T23:59:59.999Z"))).toBe("2027-02-11T00:00:00.000Z");
    expect(sonrakiDonemBasi("d1_yazilan_satir", T("2027-01-17T23:59:00.000Z")).toISOString()).toBe("2027-01-18T00:00:00.000Z");
    expect(sonrakiDonemBasi("d1_yazilan_satir", T("2027-01-18T00:00:00.000Z")).toISOString()).toBe("2027-02-18T00:00:00.000Z");
    expect(sonrakiDonemBasi("d1_yazilan_satir", T("2027-12-20T00:00:00.000Z")).toISOString()).toBe("2028-01-18T00:00:00.000Z");
    expect(sonrakiDonemBasi("vektor_sorgu_gunluk", T("2027-02-28T10:00:00.000Z")).toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(() => donemBasi("d1_yazilan_satir", new Date("gecersiz"))).toThrow(RangeError);
    expect(() => donemBasi("r2_bayt", new Date("gecersiz"))).toThrow(RangeError);
  });
});

describe("kota: stok kalemleri (sıfırlanmaz) ve iade", () => {
  const STOKLAR: StokKalemi[] = ["vektor_saklanan", "r2_bayt"];

  test("stok_kalemleri_18inde_ve_sonraki_donemlerde_sifirlanmaz", async () => {
    for (const kalem of STOKLAR) {
      tavanKur(kalem, 10);
      expect(await ayir(kalem, 10, T("2027-01-17T23:59:00.000Z")), kalem).toBe(true);
      // 18'i 00:00 UTC: akış kalemi sıfırlanırdı, stok kalemi DEĞİL: değer korunur, yeni ayırma reddedilir.
      expect(await ayir(kalem, 1, T("2027-01-18T00:00:00.000Z")), `${kalem} 18'i`).toBe(false);
      expect(await ayir(kalem, 1, T("2027-02-18T00:00:00.000Z")), `${kalem} sonraki dönem`).toBe(false);
      expect(await ayir(kalem, 1, T("2028-07-18T12:00:00.000Z")), `${kalem} bir yıl sonra`).toBe(false);
      expect(await satir(kalem)).toEqual({ donem_bas: KALICI_DONEM_BASI, kullanilan: 10 });
      // Gece yarısı da sıfırlamaz.
      expect(await ayir(kalem, 1, T("2027-02-11T00:00:00.000Z"))).toBe(false);
      // kotaDurumu da ilerleyen zamanda aynı kullanımı gösterir.
      const d = await durum(T("2027-03-18T00:00:00.000Z"));
      expect(d[kalem], kalem).toEqual({ kullanilan: 10, tavan: 10, donem_bas: KALICI_DONEM_BASI });
    }
    // Aynı anda akış kalemi (d1_yazilan_satir) 18'inde sıfırlanmaya devam eder.
    tavanKur("d1_yazilan_satir", 10);
    expect(await ayir("d1_yazilan_satir", 10, T("2027-01-17T23:59:00.000Z"))).toBe(true);
    expect(await ayir("d1_yazilan_satir", 10, T("2027-01-18T00:00:00.000Z"))).toBe(true);
  });

  test("kotaIade_yer_acar_ve_sifirin_altina_inmez", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    for (const kalem of STOKLAR) {
      tavanKur(kalem, 10);
      expect(await ayir(kalem, 10, simdi), kalem).toBe(true);
      expect(await ayir(kalem, 1, simdi)).toBe(false); // dolu
      await kotaIade(DB, kalem, 4); // silinen 4 birimin yeri geri verildi
      expect((await satir(kalem))?.kullanilan).toBe(6);
      expect(await ayir(kalem, 4, simdi)).toBe(true); // yer açıldı
      expect(await ayir(kalem, 1, simdi)).toBe(false);
      await kotaIade(DB, kalem, 3);
      await kotaIade(DB, kalem, 1000); // sayaçtan çok iade: 0'da durur
      expect((await satir(kalem))?.kullanilan, kalem).toBe(0);
      await kotaIade(DB, kalem, 5);
      expect((await satir(kalem))?.kullanilan).toBe(0); // eksiye inmedi
      expect((await durum(simdi))[kalem].kullanilan).toBe(0);
      expect(await ayir(kalem, 10, simdi)).toBe(true); // tam kapasite yeniden kullanılabilir
    }
  });

  test("kotaIade_satir_yoksa_hicbir_sey_yapmaz_ve_satir_olusturmaz", async () => {
    await kotaIade(DB, "vektor_saklanan", 5);
    expect(await satir("vektor_saklanan")).toBeNull();
    await kotaIade(DB, "r2_bayt", 0);
    expect(await satir("r2_bayt")).toBeNull();
  });

  test("kotaIade_eszamanli_ayirmayla_tavani_asmaz_ve_eksiye_inmez", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    tavanKur("vektor_saklanan", 10);
    expect(await ayir("vektor_saklanan", 10, simdi)).toBe(true);
    // 10 tek birimlik iade ve 10 tek birimlik ayırma birlikte: sayaç her an [0, tavan] aralığında kalır.
    const iadeler = Array.from({ length: 10 }, () => kotaIade(DB, "vektor_saklanan", 1));
    const ayirmalar = Array.from({ length: 10 }, () => ayir("vektor_saklanan", 1, simdi));
    const [, sonuclar] = await Promise.all([Promise.all(iadeler), Promise.all(ayirmalar)]);
    const son = (await satir("vektor_saklanan"))?.kullanilan ?? -1;
    expect(son).toBeGreaterThanOrEqual(0);
    expect(son).toBeLessThanOrEqual(10);
    // Sıra ne olursa olsun: son değer = 10 - 10 (iade) + kabul edilen ayırma sayısı (hiç eksiye inmeden).
    expect(son).toBe(sonuclar.filter(Boolean).length);
  });

  test("kotaIade_gecersiz_miktar_ve_akis_kalemi_RangeError", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    await ayir("vektor_saklanan", 5, simdi);
    for (const m of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      await expect(kotaIade(DB, "vektor_saklanan", m), String(m)).rejects.toThrow(RangeError);
    }
    // Akış kalemlerine iade yoktur (başka bir dönemin sayacından düşerdi); tür sistemi de izin vermez.
    await ayir("d1_yazilan_satir", 5, simdi);
    await expect(kotaIade(DB, "d1_yazilan_satir" as unknown as StokKalemi, 1)).rejects.toThrow(RangeError);
    await expect(kotaIade(DB, "vektor_sorgu_gunluk" as unknown as StokKalemi, 1)).rejects.toThrow(RangeError);
    expect((await satir("vektor_saklanan"))?.kullanilan).toBe(5);
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(5);
  });
});

describe("kota: kotaEkle (tavansız, yalnız akış kalemleri)", () => {
  const simdi = T("2027-01-20T12:00:00.000Z");
  const DONEM_AYLIK = "2027-01-18T00:00:00.000Z";
  const DONEM_GUNLUK = "2027-01-20T00:00:00.000Z";

  test("akis_sayacini_tavana_bakmadan_artirir_tavan_asilinca_sonraki_ayirma_reddedilir", async () => {
    tavanKur("d1_yazilan_satir", 10);
    expect(await ayir("d1_yazilan_satir", 8, simdi)).toBe(true);
    await kotaEkle(DB, "d1_yazilan_satir", 5, simdi); // 8 + 5 = 13 > 10: reddedilmez
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: DONEM_AYLIK, kullanilan: 13 });
    expect(await ayir("d1_yazilan_satir", 1, simdi)).toBe(false); // sayaç tavanın üstünde: yeni ayırma yok
    expect((await durum(simdi)).d1_yazilan_satir).toEqual({ kullanilan: 13, tavan: 10, donem_bas: DONEM_AYLIK });
    // Gerçek (donmuş) tavanla: tam dolu sayaç tavanı AŞABİLİR; `kotaAyir` dönem sonuna dek reddeder, ay değişince yenilenir.
    await sayacKur("d1_yazilan_satir", simdi, D1_YAZMA_TAVANI_AYLIK);
    await kotaEkle(DB, "d1_yazilan_satir", 7, simdi);
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(D1_YAZMA_TAVANI_AYLIK + 7);
    expect(await kotaAyir(DB, "d1_yazilan_satir", 1, simdi)).toBe(false);
    expect(await kotaAyir(DB, "d1_yazilan_satir", 1, T("2027-02-18T00:00:00.000Z"))).toBe(true);
  });

  test("gunluk_sorgu_sayaci_da_eklenir_satir_yoksa_donemiyle_olusturulur", async () => {
    expect(await satir("vektor_sorgu_gunluk")).toBeNull();
    await kotaEkle(DB, "vektor_sorgu_gunluk", 3, simdi);
    expect(await satir("vektor_sorgu_gunluk")).toEqual({ donem_bas: DONEM_GUNLUK, kullanilan: 3 });
    await kotaEkle(DB, "d1_yazilan_satir", 4, simdi);
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: DONEM_AYLIK, kullanilan: 4 }); // aylık dönem 18'i
    await kotaEkle(DB, "vektor_sorgu_gunluk", 2, simdi);
    expect((await satir("vektor_sorgu_gunluk"))?.kullanilan).toBe(5);
  });

  test("donemi_gecmis_sayac_once_yeni_doneme_alinir_sonra_eklenir", async () => {
    // Eski dönemin 500'ü yeni döneme taşınmaz; ekleme yeni dönemin sayacına yazılır.
    await sayacKur("d1_yazilan_satir", T("2027-01-10T00:00:00.000Z"), 500); // dönem 2026-12-18
    await kotaEkle(DB, "d1_yazilan_satir", 5, simdi);
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: DONEM_AYLIK, kullanilan: 5 });
    await sayacKur("vektor_sorgu_gunluk", T("2027-01-19T10:00:00.000Z"), 9000);
    await kotaEkle(DB, "vektor_sorgu_gunluk", 2, simdi);
    expect(await satir("vektor_sorgu_gunluk")).toEqual({ donem_bas: DONEM_GUNLUK, kullanilan: 2 });
  });

  test("ayni_donemde_sayac_korunur_saat_geriye_giderse_donem_geri_alinmaz", async () => {
    await sayacKur("d1_yazilan_satir", T("2027-02-20T00:00:00.000Z"), 7);
    await kotaEkle(DB, "d1_yazilan_satir", 3, T("2027-01-20T00:00:00.000Z")); // saat geride: sayaç sıfırlanmaz, dönem eski tarihe dönmez
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 10 });
  });

  test("eszamanli_eklemeler_kayipsiz_toplanir", async () => {
    await Promise.all(Array.from({ length: 20 }, () => kotaEkle(DB, "d1_yazilan_satir", 1, simdi)));
    expect((await satir("d1_yazilan_satir"))?.kullanilan).toBe(20);
  });

  test("stok_kalemlerinde_RangeError_ve_hicbir_sey_yazilmaz", async () => {
    await ayir("vektor_saklanan", 5, simdi);
    for (const kalem of ["vektor_saklanan", "r2_bayt"] as const) {
      await expect(kotaEkle(DB, kalem as unknown as AkisKalemi, 1, simdi), kalem).rejects.toThrow(RangeError);
    }
    expect((await satir("vektor_saklanan"))?.kullanilan).toBe(5); // stok, ayırma olmadan artmadı
    expect(await satir("r2_bayt")).toBeNull(); // satır bile açılmadı
  });

  test("izin_listesi_bilinmeyen_ya_da_yanlis_tipli_kalem_RangeError_hicbir_satir_acilmaz", async () => {
    // Tür sistemini aşan çağıranlar (`as never`): yalnız `d1_yazilan_satir` ve `vektor_sorgu_gunluk` geçer; her başka ad `RangeError` verir ve `kota`ya satır eklemez.
    const kotuler: unknown[] = ["uydurma", "", " d1_yazilan_satir", "D1_YAZILAN_SATIR", "constructor", "__proto__", "toString", "hasOwnProperty", undefined, null, 5, {}, ["d1_yazilan_satir"]];
    for (const kalem of kotuler) {
      await expect(kotaEkle(DB, kalem as never, 1, simdi), String(kalem)).rejects.toThrow(RangeError);
    }
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM kota").first<{ n: number }>()).toEqual({ n: 0 });
    // Geçerli iki ad hâlâ geçer.
    await kotaEkle(DB, "d1_yazilan_satir", 1, simdi);
    await kotaEkle(DB, "vektor_sorgu_gunluk", 1, simdi);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM kota").first<{ n: number }>()).toEqual({ n: 2 });
  });

  test("gecersiz_miktar_ya_da_zaman_RangeError_hicbir_sey_yazilmaz_sifir_gecerlidir", async () => {
    for (const m of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      await expect(kotaEkle(DB, "d1_yazilan_satir", m, simdi), String(m)).rejects.toThrow(RangeError);
    }
    await expect(kotaEkle(DB, "d1_yazilan_satir", 1, new Date("gecersiz"))).rejects.toThrow(RangeError);
    expect(await satir("d1_yazilan_satir")).toBeNull();
    await kotaEkle(DB, "d1_yazilan_satir", 0, simdi); // sıfır geçerli: sayaç değişmez, dönem satırı açılır
    expect(await satir("d1_yazilan_satir")).toEqual({ donem_bas: DONEM_AYLIK, kullanilan: 0 });
  });
});

describe("kota: durum", () => {
  test("kotaDurumu_bos_veritabaninda_varsayilanlari_verir_ve_satir_yazmaz", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    const d = await durum(simdi);
    expect(Object.keys(d).sort()).toEqual([...KOTA_KALEMLERI].sort());
    expect(d).toEqual({
      vektor_saklanan: { kullanilan: 0, tavan: VEKTOR_TAVANI, donem_bas: KALICI_DONEM_BASI },
      d1_yazilan_satir: { kullanilan: 0, tavan: D1_YAZMA_TAVANI_AYLIK, donem_bas: "2027-01-18T00:00:00.000Z" },
      vektor_sorgu_gunluk: { kullanilan: 0, tavan: VEKTOR_SORGU_TAVANI_GUNLUK, donem_bas: "2027-01-20T00:00:00.000Z" },
      r2_bayt: { kullanilan: 0, tavan: R2_BAYT_TAVANI, donem_bas: KALICI_DONEM_BASI },
      d1_okunan_satir: { kullanilan: 0, tavan: D1_OKUMA_TAVANI_AYLIK, donem_bas: "2027-01-18T00:00:00.000Z" },
      gomme_parca_aylik: { kullanilan: 0, tavan: GOMME_PARCA_TAVANI_AYLIK, donem_bas: "2027-01-18T00:00:00.000Z" },
    });
    expect((await DB.prepare("SELECT count(*) AS n FROM kota").first<{ n: number }>())?.n).toBe(0); // salt okuma
  });

  test("kotaDurumu_kullanimi_gosterir_donemi_gecmis_akis_kalemini_sifir_gosterir_stoku_korur", async () => {
    const simdi = T("2027-01-20T12:00:00.000Z");
    await ayir("vektor_saklanan", 1234, simdi);
    await ayir("vektor_sorgu_gunluk", 7, simdi);
    await ayir("d1_yazilan_satir", 99, simdi);
    let d = await durum(simdi);
    expect(d.vektor_saklanan).toEqual({ kullanilan: 1234, tavan: VEKTOR_TAVANI, donem_bas: KALICI_DONEM_BASI });
    expect(d.vektor_sorgu_gunluk.kullanilan).toBe(7);
    expect(d.r2_bayt.kullanilan).toBe(0);

    // Ertesi gün: günlük kalem sıfır görünür (satır henüz yazılmadı), diğerleri durur.
    d = await durum(T("2027-01-21T00:00:00.000Z"));
    expect(d.vektor_sorgu_gunluk).toEqual({ kullanilan: 0, tavan: VEKTOR_SORGU_TAVANI_GUNLUK, donem_bas: "2027-01-21T00:00:00.000Z" });
    expect(d.vektor_saklanan.kullanilan).toBe(1234);
    expect(d.d1_yazilan_satir.kullanilan).toBe(99);
    expect((await satir("vektor_sorgu_gunluk"))?.kullanilan).toBe(7);

    // Fatura gününde yalnız aylık akış kalemi sıfır görünür; stok korunur.
    d = await durum(T("2027-02-18T00:00:00.000Z"));
    expect(d.d1_yazilan_satir).toEqual({ kullanilan: 0, tavan: D1_YAZMA_TAVANI_AYLIK, donem_bas: "2027-02-18T00:00:00.000Z" });
    expect(d.vektor_saklanan.kullanilan).toBe(1234);

    // Tavan koddan gelir: sabit değişince durum da değişir.
    tavanKur("vektor_saklanan", 99);
    expect((await durum(simdi)).vektor_saklanan).toEqual({ kullanilan: 1234, tavan: 99, donem_bas: KALICI_DONEM_BASI });
  });

  test("kod_tavanlari_olcum_raporundaki_sabitlerdir", () => {
    expect(KOTA_TAVANLARI).toEqual({
      vektor_saklanan: 290_000,
      d1_yazilan_satir: 47_000_000,
      vektor_sorgu_gunluk: 9_600,
      r2_bayt: 12 * 2 ** 30,
      d1_okunan_satir: 20_000_000_000,
      gomme_parca_aylik: 1_000_000,
    });
  });
});

describe("kota: d1_okunan_satir (aylık akış; son inceleme R1 I-1)", () => {
  const simdi = T("2027-01-20T12:00:00.000Z");
  const DONEM = "2027-01-18T00:00:00.000Z";

  test("kalem_kayitli_fatura_donemli_ve_tavani_20_milyar", async () => {
    expect(KOTA_KALEMLERI).toContain("d1_okunan_satir");
    expect(D1_OKUMA_TAVANI_AYLIK).toBe(20_000_000_000);
    expect(KOTA_TAVANLARI.d1_okunan_satir).toBe(D1_OKUMA_TAVANI_AYLIK);
    expect(donemBasi("d1_okunan_satir", simdi)).toBe(DONEM); // `d1_yazilan_satir` ile aynı fatura günü (18)
    expect(sonrakiDonemBasi("d1_okunan_satir", simdi).toISOString()).toBe("2027-02-18T00:00:00.000Z");
    expect(Number.isSafeInteger(D1_OKUMA_TAVANI_AYLIK)).toBe(true);
  });

  test("tavan_asilmaz_ve_donem_18inde_sifirlanir_gece_yarisi_degil", async () => {
    tavanKur("d1_okunan_satir", 100);
    expect(await ayir("d1_okunan_satir", 60, simdi)).toBe(true);
    expect(await ayir("d1_okunan_satir", 41, simdi)).toBe(false); // 60 + 41 > 100
    expect(await ayir("d1_okunan_satir", 40, simdi)).toBe(true);
    expect(await ayir("d1_okunan_satir", 1, T("2027-02-10T23:59:59.999Z"))).toBe(false); // gece yarısı sıfırlamaz
    expect(await ayir("d1_okunan_satir", 100, T("2027-02-18T00:00:00.000Z"))).toBe(true); // fatura günü yeni dönem
    expect(await satir("d1_okunan_satir")).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 100 });
  });

  test("kotaEkle_akis_kalemi_olarak_tavana_bakmadan_ekler", async () => {
    tavanKur("d1_okunan_satir", 10);
    expect(await ayir("d1_okunan_satir", 8, simdi)).toBe(true);
    await kotaEkle(DB, "d1_okunan_satir", 5, simdi);
    expect(await satir("d1_okunan_satir")).toEqual({ donem_bas: DONEM, kullanilan: 13 });
    expect(await ayir("d1_okunan_satir", 1, simdi)).toBe(false);
  });

  test("kotaIade_stok_kalemi_olarak_kalir_okuma_kalemi_icin_RangeError", async () => {
    await ayir("d1_okunan_satir", 5, simdi);
    await expect(kotaIade(DB, "d1_okunan_satir" as unknown as StokKalemi, 1)).rejects.toThrow(RangeError);
    expect((await satir("d1_okunan_satir"))?.kullanilan).toBe(5);
  });
});

describe("kota: gomme_parca_aylik (aylık akış; son inceleme R1 M-1)", () => {
  const simdi = T("2027-01-20T12:00:00.000Z");
  const DONEM = "2027-01-18T00:00:00.000Z";

  test("kalem_kayitli_fatura_donemli_ve_tavani_1_milyon_parca", async () => {
    expect(KOTA_KALEMLERI).toContain("gomme_parca_aylik");
    expect(GOMME_PARCA_TAVANI_AYLIK).toBe(1_000_000);
    expect(KOTA_TAVANLARI.gomme_parca_aylik).toBe(GOMME_PARCA_TAVANI_AYLIK);
    expect(donemBasi("gomme_parca_aylik", simdi)).toBe(DONEM); // `d1_yazilan_satir` ile aynı fatura günü (18)
    expect(sonrakiDonemBasi("gomme_parca_aylik", simdi).toISOString()).toBe("2027-02-18T00:00:00.000Z");
    // Tavan, stok tavanının (tüm arşivin bir kez gömülmesi) birkaç katıdır: ilk yükleme + yeniden gömmeler sığar; sınırsız yeniden gömme sığmaz.
    expect(GOMME_PARCA_TAVANI_AYLIK).toBeGreaterThan(3 * VEKTOR_TAVANI);
    expect(GOMME_PARCA_TAVANI_AYLIK).toBeLessThanOrEqual(4 * VEKTOR_TAVANI);
  });

  test("tavan_asilmaz_ve_donem_18inde_sifirlanir_gece_yarisi_degil", async () => {
    tavanKur("gomme_parca_aylik", 100);
    expect(await ayir("gomme_parca_aylik", 60, simdi)).toBe(true);
    expect(await ayir("gomme_parca_aylik", 41, simdi)).toBe(false); // 60 + 41 > 100
    expect(await ayir("gomme_parca_aylik", 40, simdi)).toBe(true);
    expect(await ayir("gomme_parca_aylik", 1, T("2027-02-10T23:59:59.999Z"))).toBe(false); // gece yarısı sıfırlamaz
    expect(await ayir("gomme_parca_aylik", 100, T("2027-02-18T00:00:00.000Z"))).toBe(true); // fatura günü yeni dönem
    expect(await satir("gomme_parca_aylik")).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 100 });
  });

  test("akis_kalemidir_kotaEkle_ve_kotaAkisIade_calisir_kotaIade_RangeError", async () => {
    tavanKur("gomme_parca_aylik", 10);
    expect(await ayir("gomme_parca_aylik", 8, simdi)).toBe(true);
    await kotaEkle(DB, "gomme_parca_aylik", 5, simdi);
    expect(await satir("gomme_parca_aylik")).toEqual({ donem_bas: DONEM, kullanilan: 13 });
    await kotaAkisIade(DB, "gomme_parca_aylik", 3, simdi);
    expect((await satir("gomme_parca_aylik"))?.kullanilan).toBe(10);
    await expect(kotaIade(DB, "gomme_parca_aylik" as unknown as StokKalemi, 1)).rejects.toThrow(RangeError); // stok değil
    expect((await satir("gomme_parca_aylik"))?.kullanilan).toBe(10);
  });
});

describe("kota: kotaAkisIade (dönem korumalı iade; yalnız akış kalemleri)", () => {
  const simdi = T("2027-01-20T12:00:00.000Z");
  const DONEM = "2027-01-18T00:00:00.000Z";

  test("ayni_donemde_iade_eder_ve_sifirin_altina_inmez", async () => {
    await ayir("d1_okunan_satir", 100, simdi);
    await kotaAkisIade(DB, "d1_okunan_satir", 30, simdi);
    expect(await satir("d1_okunan_satir")).toEqual({ donem_bas: DONEM, kullanilan: 70 });
    await kotaAkisIade(DB, "d1_okunan_satir", 1000, simdi);
    expect(await satir("d1_okunan_satir")).toEqual({ donem_bas: DONEM, kullanilan: 0 });
  });

  test("ayirma_donemi_gectiyse_hicbir_sey_yapmaz_yeni_donemin_sayaci_korunur", async () => {
    // Ayırma 2027-01-20'de (dönem 01-18) yapıldı; sayaç sonra yeni döneme (02-18) alındı ve orada 40 kullanıldı: eski dönemin iadesi YENİ dönemden düşemez.
    await ayir("d1_okunan_satir", 100, simdi);
    await ayir("d1_okunan_satir", 40, T("2027-02-19T00:00:00.000Z"));
    await kotaAkisIade(DB, "d1_okunan_satir", 30, simdi);
    expect(await satir("d1_okunan_satir")).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 40 });
  });

  test("satir_yoksa_satir_olusturmaz_gunluk_kalem_de_calisir", async () => {
    await kotaAkisIade(DB, "d1_okunan_satir", 5, simdi);
    expect(await satir("d1_okunan_satir")).toBeNull();
    await ayir("vektor_sorgu_gunluk", 3, simdi);
    await kotaAkisIade(DB, "vektor_sorgu_gunluk", 1, simdi);
    expect((await satir("vektor_sorgu_gunluk"))?.kullanilan).toBe(2);
  });

  test("stok_ve_bilinmeyen_kalem_ile_gecersiz_miktar_RangeError", async () => {
    await ayir("vektor_saklanan", 5, simdi);
    await expect(kotaAkisIade(DB, "vektor_saklanan" as unknown as AkisKalemi, 1, simdi)).rejects.toThrow(RangeError);
    await expect(kotaAkisIade(DB, "r2_bayt" as unknown as AkisKalemi, 1, simdi)).rejects.toThrow(RangeError);
    await expect(kotaAkisIade(DB, "yok" as unknown as AkisKalemi, 1, simdi)).rejects.toThrow(RangeError);
    for (const m of [-1, 1.5, Number.NaN, 2 ** 53]) await expect(kotaAkisIade(DB, "d1_okunan_satir", m, simdi), String(m)).rejects.toThrow(RangeError);
    await expect(kotaAkisIade(DB, "d1_okunan_satir", 1, new Date("gecersiz"))).rejects.toThrow(RangeError);
    expect((await satir("vektor_saklanan"))?.kullanilan).toBe(5);
  });
});
