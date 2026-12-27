// Kenar başlıklarının sıkıştırılmış kopyası workerd'de de açılır (`node:zlib`, `nodejs_compat`) ve okunur dosyadakini verir. Kural ve dosyanın kendisi: test/kenar-basliklari.test.ts. Ağ yok.

import { expect, test } from "vitest";

import { hukmuKalmamis, kenarBasligi } from "../src/kenar-basliklari";
import okunur from "../src/uretilen/kenar-basliklari.json?raw";

test("ayni_sonuc: her kanunun her maddesinde okunur dosyadaki başlık ve hüküm bilgisi", () => {
  const { kanunlar } = JSON.parse(okunur as string) as { kanunlar: Record<string, { b: Record<string, string>; y?: string[] }> };
  const farklar: string[] = [];
  let bakilan = 0;
  for (const [id, { b, y = [] }] of Object.entries(kanunlar)) {
    const kimlik = `bedesten_mevzuat:${id}`;
    for (const madde of new Set([...Object.keys(b), ...y, "0"])) {
      bakilan++;
      if (kenarBasligi(kimlik, madde) !== (b[madde] ?? null) || hukmuKalmamis(kimlik, madde) !== y.includes(madde)) farklar.push(`${id} m. ${madde}`);
    }
  }
  expect(farklar).toEqual([]);
  expect(bakilan).toBeGreaterThan(25_000);
  expect(kenarBasligi("bedesten_mevzuat:103273", "344")).toBe("Kira bedeli / Belirlenmesi");
});
