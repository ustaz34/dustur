// `kunye_dogrula`, yönetmelik atfı arşivden döndüğünde (Tur 31 d1). D1, R2 ve KV gerçek (miniflare); bekçi sahte. Metinler sentetiktir.

import { env } from "cloudflare:workers";
import { beforeEach, expect, test, vi } from "vitest";

import type { FederasyonBaglami } from "../src/federasyon";
import { kunyeDogrula } from "../src/kunye-dogrula";
import type { CagriSonucu, DogrulamaSonucu, MevzuatKunye } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";
import { DB, baglamEnv, kanun, sahteBaglam, takibiGuncelle, temizle, yazBelge } from "./arsiv/sicak-ortak";

const ab = sahteBaglam();
const METIN = "SENTETİK SİLME YÖNETMELİĞİ\nMADDE 1 – (1) Birinci madde.\nMADDE 2 – (1) Sentetik silme kuralı.\nMADDE 3 – (1) Üçüncü madde.";

const baglam = (): FederasyonBaglami => ({
  env: { ...baglamEnv(DB), KUNYE_KV: env.KUNYE_KV },
  manifestler: aktifJson as unknown as FederasyonBaglami["manifestler"],
  bekci: () => ({ cagir: async (): Promise<CagriSonucu> => ({ tamam: false, sebep: "http_503" }), durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
  arsiv: ab,
});

beforeEach(async () => {
  await temizle();
  await takibiGuncelle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

test("arşivden dönen yönetmelik sonucu arşiv diye işaretlenir: kaynak, bayat_veri, ipucu ve notlar düşmez; olmayan fıkraya «yok» denmez", async () => {
  const kunye: MevzuatKunye = { ...kanun("24038", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:9001", ad: "SENTETİK SİLME YÖNETMELİĞİ", tur: "KKY", rg_tarihi: null }), tr_uri: null };
  await yazBelge(ab, kunye, METIN, { tamlik: "tam", vektorle: false });
  const z = await kunyeDogrula(baglam(), { atiflar: [{ tur: "mevzuat", tr_uri: "tr://yonetmelik/24038/m2" }, { tur: "mevzuat", tr_uri: "tr://yonetmelik/24038/m2", fikra: 3 }] });
  const [s, t] = z.sonuclar as DogrulamaSonucu[];
  expect([s!.var, s!.dogrulama_kaynagi]).toEqual([true, "arsiv"]);
  expect([t!.kunye_eslesir, t!.hata_kodu, t!.dogrulama_kaynagi]).toEqual(["bilinmiyor", null, "arsiv"]);
  expect(z.uyari).toContain("bayat_veri");
  expect(z.agent_action_hint).toBe("proceed_with_caveat");
  const notlar = z.sorgu_yorumu.notlar.join("\n");
  expect(notlar).toContain("canlı kaynaklardan alınamadı");
  expect(notlar).toContain("aynı numarayı başka bir yönetmelik de taşıyabilir");
});
