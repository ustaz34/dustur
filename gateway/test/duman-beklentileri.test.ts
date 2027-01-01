// `tools/yayin/duman.mjs` beklentileri gerçek araçlarla tutarlı mı: girdiler araç şemalarına uyar, ağsız iki araç (`hesapla`, `uyum_kontrol`) ve künye dışı kalanların girdisi burada sınanır.
// Yayından sonra «DÜŞTÜ» yayının bozuk olduğunu söylemeli, beklentinin eskidiğini değil. Ağsız.

import { describe, expect, test } from "vitest";

import { CAGRILAR } from "../../tools/yayin/duman.mjs";
import { hesaplaZarfi, HesaplaGirdisi } from "../src/araclar/hesapla";
import { KararGetirGirdisi } from "../src/araclar/karar";
import { KaynakSaglikGirdisi } from "../src/araclar/kaynak-saglik";
import { KurumKarariGetirGirdisi } from "../src/araclar/kurum-karari";
import { MevzuatAraGirdisi, MevzuatGetirGirdisi } from "../src/araclar/mevzuat";
import { uyumKontrolZarfi, UyumKontrolGirdisi } from "../src/araclar/uyum";
import type { FederasyonBaglami } from "../src/federasyon";
import { KunyeDogrulaGirdisi } from "../src/kunye-dogrula";
import { ayristir } from "../src/tr-uri";

const SEMALAR = {
  kaynak_saglik: KaynakSaglikGirdisi,
  mevzuat_getir: MevzuatGetirGirdisi,
  mevzuat_ara: MevzuatAraGirdisi,
  karar_getir: KararGetirGirdisi,
  kunye_dogrula: KunyeDogrulaGirdisi,
  hesapla: HesaplaGirdisi,
  uyum_kontrol: UyumKontrolGirdisi,
  kurum_karari_getir: KurumKarariGetirGirdisi,
} as const;

const cagri = (arac: string) => CAGRILAR.find((c) => c.arac === arac)!;
const icerik = (z: { sonuclar: unknown; belgeler: unknown }) => JSON.stringify([z.sonuclar, z.belgeler]).toLocaleLowerCase("tr");
// Bu iki araç kaynağa gitmez: bağlamdan yalnız saat okunur.
const BAGLAM = { env: {}, simdi: () => new Date("2026-12-29T09:00:00Z") } as unknown as FederasyonBaglami;

describe("duman beklentileri", () => {
  test.each(CAGRILAR.map((c) => [c.arac, c.girdi] as const))("%s girdisi araç şemasına uyar", (arac, girdi) => {
    expect(SEMALAR[arac as keyof typeof SEMALAR].safeParse(girdi).success).toBe(true);
  });

  test("karar_getir adresi geçerlidir", () => {
    expect(ayristir(String(cagri("karar_getir").girdi.tr_uri))?.tur).toBe("aym");
  });

  test.each([
    ["hesapla", hesaplaZarfi],
    ["uyum_kontrol", uyumKontrolZarfi],
  ] as const)("%s bugünkü kodda beklentiyi karşılar", async (arac, zarfi) => {
    const c = cagri(arac);
    const zarf = await zarfi(BAGLAM, c.girdi);
    expect(c.durumlar).toContain(zarf.durum);
    expect(icerik(zarf)).toContain(c.gecmeli.toLocaleLowerCase("tr"));
  });
});
