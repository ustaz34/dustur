// adaptorler/index.ts kaydı ile manifestlerin işlem listesi aynı olmalı: manifestte olup adaptörde olmayan işlem çağrıldığında
// `islem_yok`, adaptörde olup manifestte olmayan işlem ise ölü kod olur. Bu test ikisini de yakalar.
import { describe, expect, test } from "vitest";
import "../../../src/kaynak/adaptorler/index";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { manifestler } from "../../../src/manifestler";

const KAYITLI = ["bedesten", "aym", "mevzuat_gov", "resmi_gazete", "kvkk", "reklam", "rekabet", "spk", "rtuk", "tbb", "hsk", "csgb", "cigm", "higm", "arabuluculuk", "bilirkisilik", "yuksekogretim", "uyusmazlik", "tihek", "kgk", "bedk", "bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye", "sanliurfavalilik", "mersinvalilik", "giresunvalilik", "ab_baskanligi", "disisleri_arsiv", "cte_istatistik", "cellar", "clout", "hcch", "tbmm", "untc", "btk", "sayistay", "tufe"] as const;

describe("adaptör kaydı bütünlüğü", () => {
  test.each(KAYITLI)("%s_kayitli_ve_islemleri_manifestle_ayni", (kimlik) => {
    const adaptor = adaptorBul(kimlik);
    expect(adaptor).toBeDefined();
    const manifest = (manifestler.kaynaklar as Record<string, { islemler: readonly string[] }>)[kimlik];
    expect(manifest).toBeDefined();
    expect(Object.keys(adaptor!.islemler).sort()).toStrictEqual([...manifest!.islemler].sort());
  });

  test("kayitsiz_kaynaklar_bilerek_kayitsiz", () => {
    // Cloudflare çıkışından erişilemeyen kaynakların adaptörü yok (yargitay, kaysis, seddk…); manifestte aktif olamazlar.
    const kaynaklar = manifestler.kaynaklar as Record<string, { durum: string }>;
    for (const [kimlik, m] of Object.entries(kaynaklar)) {
      if (adaptorBul(kimlik) === undefined) expect(m.durum, kimlik).not.toBe("aktif");
    }
  });
});
