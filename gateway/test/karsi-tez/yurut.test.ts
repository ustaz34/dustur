// `karsi_tez_tara` yürütücüsünün arşivsiz yolları. İstisna bölümü burada kapatılır: `workers` projesinde yürütücü ana modül grafiğindedir, `vi.mock` ona yetişmez.

import { expect, test, vi } from "vitest";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { FederasyonBaglami } from "../../src/federasyon";
import { karsiTezTara } from "../../src/karsi-tez/yurut";
import { KarsiTezSonucu } from "../../src/tipler";
import aktifJson from "../manifestler/aktif.json";
import { yasakSozBul } from "../yardimci/yasak-sozler";

vi.mock("../../src/karsi-tez/istisna", async (asil) => ({ ...(await asil<typeof import("../../src/karsi-tez/istisna")>()), ISTISNA_ACIK: false }));

test("istisna_bolumu_kapaliysa_yapilamadi_der", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  // Arşive ve bekçiye dokunan her çağrı fırlatır: kapalı bölüm hiçbirine gitmez.
  const ctx = { env: {}, manifestler: aktifJson, arsiv: {} as ArsivBaglami } as unknown as FederasyonBaglami;
  const zarf = await karsiTezTara(ctx, KarsiTezGirdisi.parse({ maddeler: [{ kanun_no: "6098", madde: "352" }], bolumler: ["istisna"] }));
  const s = KarsiTezSonucu.parse(zarf.sonuclar[0]);
  expect(zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["karsi_tez"]); // sorulmayan arşive «tamam» denmez
  expect(s.istisnalar).toMatchObject({ durum: "yapilamadi", veri: null });
  expect(s.istisnalar.neden).toContain("kapalı");
  expect(yasakSozBul(s.istisnalar.neden!)).toEqual([]);
  expect(s.soylenemeyen.join(" ")).not.toContain("burada yazmayan istisna"); // maddeye bakılmadı
});
