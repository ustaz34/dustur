// `toplu_sorgu`da köprülü kaynak (KVKK) uzun süre almaz: işler 45 sn'de kesilir ve 30 sn bekleyen yanıtsız bir arama aynı çağrının başka işini düşürür. Aşağıdaki iki sayı o ölçümdür (sahte saat, ağ yok).
// Sahte bekçi kaynağın yerine bekler: `kisa_sure` istenmişse 20 sn'de, istenmemişse 30 sn'de vazgeçer (`kaynak/kopru-suresi.test.ts` gerçek süreleri sınar).

import { describe, expect, test } from "vitest";

import { KOPRU_ISTEK_SINIRI_MS } from "../../src/kaynak/kopru";
import { ZAMAN_ASIMI_MS } from "../../src/kaynak/istemci";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arama, BAS, belge, duzen, durul, hata, type Duzen } from "./duzen";

/**
 * İlk KVKK araması hiç yanıtlanmaz (soğuk köprü, yavaş site); sonrakiler `sonrakiMs` sürer. `uzun`: istenen süre yok sayılır, kaynak hep 30 sn beklenir (kararın öbür seçeneği).
 * Bekçi gibi: aynı kovadaki iki gönderimin başı arasında en az 5 sn.
 */
function yavasKvkk(uzun: boolean, sonrakiMs: number): Duzen {
  const d = duzen();
  let kez = 0;
  d.bekci.yanit("kvkk/ara", ({ kisa_sure }) => {
    const sinir = uzun || kisa_sure !== true ? KOPRU_ISTEK_SINIRI_MS : ZAMAN_ASIMI_MS;
    const sure = kez++ === 0 ? Infinity : sonrakiMs;
    return d.saat.bekle(Math.min(sure, sinir)).then(() => (sure > sinir ? hata("zaman_asimi", "TimeoutError") : arama([])));
  });
  d.bekci.yanit("bedesten/getir", async () => d.saat.bekle(18_000).then(async () => belge("Sentetik karar metni.")));
  return d;
}

async function kos(d: Duzen, g: Parameters<typeof topluYurut>[1]): Promise<Zarf> {
  let biten: Zarf | undefined;
  const soz = topluYurut(d.ctx, g).then((z) => (biten = z));
  for (let i = 0; i < 60 && biten === undefined; i++) {
    await durul();
    await d.saat.ilerle(1_000);
  }
  return soz;
}

const kvkk = (ad: string, sorgu: string) => ({ ad, arac: "kurum_karari_ara" as const, girdi: { kurum: "kvkk", sorgu } });

describe.each([
  ["ikinci KVKK araması", { aramalar: [kvkk("a", "kamera"), kvkk("b", "biyometri")] }],
  ["aramalardan sonra koşan karar metni", { aramalar: [kvkk("a", "kamera")], belgeler: [{ ad: "b", kimlik: "bedesten:1" }] }],
])("yanitsiz KVKK aramasinin ardindan %s", (_, g) => {
  test("kisa_sureyle_kaybolmaz", async () => {
    const d = yavasKvkk(false, 18_000);
    const z = await kos(d, g);
    expect(d.bekci.giden.find((c) => c.istek.kaynak === "kvkk")?.istek.kisa_sure).toBe(true);
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 1 });
    expect(d.saat.now - BAS).toBeLessThan(45_000);
  });

  test("uzun_sure_verilseydi_kaybolurdu", async () => {
    const z = await kos(yavasKvkk(true, 18_000), g);
    expect(z.dokum).toMatchObject({ tam: 0 });
  });
});
