// `doktrinAra`nın konu sözcüğünü `ftsSorgusu`nun yazımından okuyan yeri. Düz Node'da koşar: `workers` projesinde `doktrin/ara.ts` ana modül grafiğindedir (yürütücü onu içe aktarır), `vi.mock` ona yetişmez.

import { gzipSync } from "node:zlib";
import { expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { ftsSorgusu, KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { doktrinAra } from "../../src/doktrin/ara";
import { DEPO_ONEKI } from "../../src/doktrin/depo-tipi";

// Gerçek işlev çalışır; test yalnız bir çağrının çıktısını değiştirir.
vi.mock("../../src/arsiv/normal", async (asil) => {
  const m = await asil<typeof import("../../src/arsiv/normal")>();
  return { ...m, ftsSorgusu: vi.fn(m.ftsSorgusu) };
});

const kayit = (baslik: string, i: number) => ({ baslik, yazarlar: ["Deneme1 Yazar1"], dergi: "Deneme Hukuk Dergisi", yil: 2015, cilt: "1", sayi: "2", doi: `10.99999/deneme.${i}`, link: `https://doi.org/10.99999/deneme.${i}`, lisans: null, kaynak: "crossref", kok: kokMetin(normalMetin(baslik)) });
const DEPO = gzipSync(JSON.stringify({ surum: 1, ay: "2026-12", toplanma_tarihi: "2026-12-01", kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler: [], kayitlar: ["Tahliye Taahhüdünün Geçerliliği", "Vergi Mahremiyeti"].map(kayit) }));
const anahtar = `${DEPO_ONEKI}2026-12.json.gz`;
const baglam = {
  env: { ARSIV_PAKET: { list: async () => ({ objects: [{ key: anahtar }] }), get: async () => ({ body: new Response(DEPO).body }) } },
  saat: () => new Date("2026-12-23T09:00:00.000Z"),
} as unknown as ArsivBaglami;

test("sorgu_bicimi_degisirse_hata_der", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect((await doktrinAra(baglam, "vergi mahremiyeti")).makaleler).toHaveLength(1); // dizin ve yaygın sözcükler hazır
  vi.mocked(ftsSorgusu).mockReturnValueOnce({ ifade: 'govde:"tahli"', kesilen: 0 });
  expect((await doktrinAra(baglam, "tahliye taahhüdü")).basarisiz).toBe("hata");
  expect((await doktrinAra(baglam, "tahliye taahhüdü")).makaleler).toHaveLength(1);
});
