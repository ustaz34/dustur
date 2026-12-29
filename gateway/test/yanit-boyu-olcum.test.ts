// Liste döndürmeyen ya da kendi bütçesi olan araçların en büyük yanıtı: en büyük girdiyle 48.000 karakterin altında (Tur 33). Düz Node, gömülü kurallar, ağ yok.

import { describe, expect, test } from "vitest";

import { cezaTutariAraci } from "../src/araclar/ceza-tutari";
import { hesaplaAraci } from "../src/araclar/hesapla";
import { kaynakSaglik } from "../src/araclar/kaynak-saglik";
import { PAKET_AD_AZAMI, PAKET_ADEDI_AZAMI, SEMA_AD_AZAMI, semaTaraAraci, uyumKontrol } from "../src/araclar/uyum";
import { yetenekGetir, YETENEKLER } from "../src/araclar/yetenek";
import type { FederasyonBaglami } from "../src/federasyon";
import { manifestler } from "../src/manifestler";
import { ARAC_YANITI_AZAMI } from "../src/yanit-boyu";
import { ULKE_KODLARI } from "../src/uyum/tipler";

const ctx: FederasyonBaglami = {
  env: {} as FederasyonBaglami["env"],
  manifestler: manifestler as unknown as FederasyonBaglami["manifestler"],
  bekci: () => ({ cagir: async () => ({ tamam: false, sebep: "http_404" }), durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
};

const boy = (s: { content: unknown[]; isError?: boolean }): number => {
  const metin = (s.content[0] as { text: string }).text;
  expect(s.isError, metin.slice(0, 500)).toBeUndefined();
  expect(metin).not.toContain("yanit_hedefi_asildi: bu yanıt");
  return metin.length;
};

const PROFIL = { kisisel_veri: true, kullanici_ulkeleri: [...ULKE_KODLARI], sunucu_ulkeleri: [...ULKE_KODLARI] };

describe("en büyük girdiyle yanıt sınırın altında", () => {
  test.each([
    ["uyum_kontrol", () => uyumKontrol({ profil: PROFIL, sorular: ["veri_nerede_durabilir", "ne_kadar_saklanir"], isaretci: false }, ctx)],
    [
      "sema_tara",
      () =>
        semaTaraAraci(
          {
            profil: PROFIL,
            sema: Array.from({ length: 100 }, (_, t) => ({ tablo: `kullanici_${t}_${"a".repeat(SEMA_AD_AZAMI - 16)}`, sutunlar: ["tc_kimlik_no", "saglik_raporu", "eposta", "telefon", "parmak_izi"].map((ad) => ({ ad })) })),
            paketler: Array.from({ length: PAKET_ADEDI_AZAMI }, (_, i) => `@ornek/${i}${"p".repeat(PAKET_AD_AZAMI - 12)}`),
            isaretci: false,
          },
          ctx,
        ),
    ],
    ["kaynak_saglik", () => kaynakSaglik({ kaynak: "hepsi" }, ctx as never)],
    ["yetenek_getir (liste)", () => yetenekGetir({}, undefined)],
    ...YETENEKLER.map((y) => [`yetenek_getir ${y.ad}`, () => yetenekGetir({ ad: y.ad }, undefined)] as const),
    ["hesapla", () => hesaplaAraci({ sure: "idari_dava", mahkeme: "idare", baslangic: "2026-01-02" }, ctx)],
    ["ceza_tutari", () => cezaTutariAraci({ kanun_no: "6698", yil: 2027 }, ctx)],
  ] as const)("%s", async (ad, cagir) => {
    const n = boy((await cagir()) as never);
    expect(n).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
  });
});
