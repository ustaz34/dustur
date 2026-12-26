// Arşiv ortak sabitleri (Görev 4): src/arsiv/tipler.ts. Değerler Görev 0 ölçüm raporundan (docs/olcum/arsiv-gorev0-2026-12.md §11) ve kullanıcı kararından gelir;
// bir sabit değişirse maliyet değişir ve kullanıcıya sorulur: bu test değişikliği görünür kılar.

import { describe, expect, test } from "vitest";

import { SECILEN_KOKLEYICI } from "../../src/arsiv/normal";
import {
  ARSIV_BUTCESI_MS,
  D1_DEPOLAMA_TAVANI_BAYT,
  D1_YAZMA_TAVANI_AYLIK,
  EMBED_MODELI,
  INDEKS_DURUMLARI,
  KAYNAK_KOLLARI,
  KOKLEYICI,
  KORPUS_YAZMA_TAVANI,
  KOTA_DONEM_GUNU,
  R2_BAYT_TAVANI,
  RERANKER_ACIK,
  RRF_K,
  TAMLIKLAR,
  VEKTOR_BOYUTU,
  VEKTOR_SORGU_TAVANI_GUNLUK,
  VEKTOR_TAVANI,
  type ArsivIsabeti,
  type ArsivMesaji,
  type SogukKunye,
} from "../../src/arsiv/tipler";
import type { Sonuc } from "../../src/tipler";

describe("arşiv sabitleri", () => {
  test("olcum_raporu_ve_kullanici_karari_degerleri", () => {
    expect(KOKLEYICI).toBe("snowball");
    expect(EMBED_MODELI).toBe("@cf/google/embeddinggemma-2");
    expect(VEKTOR_BOYUTU).toBe(256);
    expect(RERANKER_ACIK).toBe(false);
    expect(VEKTOR_TAVANI).toBe(290_000);
    expect(D1_YAZMA_TAVANI_AYLIK).toBe(47_000_000); // raporda 45M; kapıya pay kalsın diye 2026-12-22'de yükseltildi
    expect(KORPUS_YAZMA_TAVANI).toBe(45_000_000); // toplu yüklemenin alt tavanı
    expect(VEKTOR_SORGU_TAVANI_GUNLUK).toBe(9_600);
    expect(R2_BAYT_TAVANI).toBe(12 * 2 ** 30);
    expect(D1_DEPOLAMA_TAVANI_BAYT).toBe(8_053_063_680); // 7,5 GiB (kullanıcı onayı 2026-12-22)
    expect(KOTA_DONEM_GUNU).toBe(18);
    expect(ARSIV_BUTCESI_MS).toBe(5000);
    expect(RRF_K).toBe(60);
  });

  test("kokleyici_normal_ts_ile_ayni", () => {
    expect(KOKLEYICI).toBe(SECILEN_KOKLEYICI);
  });

  test("tavanlar_spec_8_1_zarfinda", () => {
    // Günlük sorgu tavanı en uzun ayda (31 gün) ayda ≤ 300 bin; aylık D1 yazma tavanı dahil kotanın (50M) altında; 18. gün her ayda vardır.
    expect(VEKTOR_SORGU_TAVANI_GUNLUK * 31).toBeLessThanOrEqual(300_000);
    expect(D1_YAZMA_TAVANI_AYLIK).toBeLessThan(50_000_000);
    expect(KORPUS_YAZMA_TAVANI).toBeLessThan(D1_YAZMA_TAVANI_AYLIK); // aradaki pay kapının ve mevzuat tohumunundur
    expect(KOTA_DONEM_GUNU).toBeGreaterThanOrEqual(1);
    expect(KOTA_DONEM_GUNU).toBeLessThanOrEqual(28);
  });

  test("enum_kumeleri", () => {
    expect([...KAYNAK_KOLLARI]).toEqual(["canli", "arsiv_sicak", "arsiv_soguk", "arsiv_tohum"]);
    expect([...TAMLIKLAR]).toEqual(["tam", "kismi"]);
    expect([...INDEKS_DURUMLARI]).toEqual(["vektor_bekliyor", "tamam", "yalniz_fts"]);
  });

  test("tip_sekilleri_derlenir", () => {
    // Derleme zamanı denetimi: alanlar ve null'lanabilirlik plan Görev 4'teki tiplerle aynıdır.
    // Okuma iletisinde `kunye` zorunludur (Görev 10 düzeltme turu 1, M-8): künyesiz ileti tipte de geçersizdir. Yalnız şekil denetimi: değer bir `Sonuc` ayrıştırması değildir.
    const mesaj: ArsivMesaji = { kaynak: "bedesten", kimlik: "tr://x", ham_sha256: "0".repeat(64), kunye: { tip: "karar" } as unknown as Sonuc };
    // @ts-expect-error künyesiz okuma iletisi derlenmemeli
    const kunyesiz: ArsivMesaji = { kaynak: "bedesten", kimlik: "tr://x", ham_sha256: "0".repeat(64) };
    const isabet: ArsivIsabeti = { belge_kimlik: "b", skor: 0.5, kaynak_kolu: "arsiv_sicak", parca_sira: null, madde_no: null, alinti: "" };
    const kunye: SogukKunye = {
      corpus_id: "c",
      source: "yargitay",
      daire: "d",
      esas_no: "e",
      karar_no: null,
      karar_tarihi: null, // şemada NULL olabilir (tarihi okunamayan karar)
      metin_uzunlugu: 1,
      maskeli_sayisi: 0,
      paket: "p",
      ofset: 0,
      uzunluk: 1,
      raw_sha256: "h",
    };
    expect([Object.keys(mesaj).length, Object.keys(isabet).length, Object.keys(kunye).length]).toEqual([4, 6, 12]);
    expect(kunyesiz.kimlik).toBe("tr://x");
  });
});
