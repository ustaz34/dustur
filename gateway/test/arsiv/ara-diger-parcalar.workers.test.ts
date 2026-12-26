// `arsivAra`nın `digerParcalar`ı (tur 6, şerit K): mevzuat aramasında, dönen kanunların aynı sorguda gelen öbür parçaları. Öbür aramalarda alan yoktur; `isabetler`, uyarılar ve D1 deyimleri değişmez.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { arsivAra } from "../../src/arsiv/ara";
import { baglamEnv, DB, kanun, karar, sahteBaglam, temizle, yazBelge } from "./sicak-ortak";

beforeEach(async () => {
  await temizle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

/** `n` maddenin hepsinde «zürafa» geçer; sonraki madde daha uzundur, bm25'i düşüktür. */
const maddeler = (n: number, ek = ""): string => Array.from({ length: n }, (_, i) => `MADDE ${i + 1} – Zürafa ${"dolgu sözcüğü ".repeat(4 * i + 1)}${ek}.`).join("\n");
const yalniz = { vektorle: false };

test("mevzuatta dönen kanunun öbür parçaları FTS sırasıyla gelir; isabetler belge başına bir parçadır", async () => {
  const ab = sahteBaglam();
  await yazBelge(ab, kanun("6098"), maddeler(3), yalniz);
  await yazBelge(ab, kanun("4857"), maddeler(2, "uzun kuyruk"), yalniz);
  const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat" });
  expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no])).toEqual([["tr://kanun/6098", "1"], ["tr://kanun/4857", "1"]]);
  expect(s.digerParcalar!.map((i) => [i.belge_kimlik, i.madde_no])).toEqual([["tr://kanun/6098", "2"], ["tr://kanun/4857", "2"], ["tr://kanun/6098", "3"]]);
  // Skor RRF ölçeğindedir (parçanın sırası): kanunun `isabetler`deki skorundan küçüktür, sırayla azalır.
  const skorlar = s.digerParcalar!.map((i) => i.skor);
  expect(skorlar).toEqual([1 / 63, 1 / 64, 1 / 65]);
  expect(Math.min(...s.isabetler.map((i) => i.skor))).toBeGreaterThan(skorlar[0]!);
});

test("dönmeyen kanunun parçası da, dönen parçanın kendisi de listede yoktur; başka parça yoksa alan hiç yoktur", async () => {
  const ab = sahteBaglam();
  for (let no = 3001; no <= 3022; no++) await yazBelge(ab, kanun(`${no}`), maddeler(no === 3022 ? 2 : 1), yalniz);
  const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat" });
  expect(s.isabetler).toHaveLength(20);
  expect(s).not.toHaveProperty("digerParcalar"); // ikinci parçası olan tek kanun (3022) sınırın dışında kaldı
});

test("karar aramasında ve türsüz aramada alan yoktur; hiçbirinde D1 deyimi artmaz", async () => {
  let deyim = 0;
  const sayan = new Proxy(DB, {
    get(hedef, ad) {
      const v = Reflect.get(hedef, ad, hedef);
      if (ad === "prepare") return (sql: string) => (/parca_fts MATCH/.test(sql) && deyim++, hedef.prepare(sql));
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  const ab = sahteBaglam({ env: baglamEnv(sayan) });
  await yazBelge(ab, kanun("6098"), maddeler(3), yalniz);
  await yazBelge(ab, karar(), Array.from({ length: 60 }, (_, i) => `${i + 1}. Zürafa hakkında ${"uzun gerekçe ".repeat(40)}`).join("\n\n"), yalniz);
  for (const g of [{ metin: "zürafa", tur: "karar" as const }, { metin: "zürafa" }]) {
    deyim = 0;
    const s = await arsivAra(ab, g);
    expect(s.isabetler.length, JSON.stringify(g)).toBeGreaterThan(0);
    expect(Object.keys(s).sort(), JSON.stringify(g)).toEqual(["isabetler", "sogukKunyeler", "uyarilar"]);
    expect(deyim, JSON.stringify(g)).toBe(1);
  }
  deyim = 0;
  expect((await arsivAra(ab, { metin: "zürafa", tur: "mevzuat" })).digerParcalar).toHaveLength(2);
  expect(deyim).toBe(1);
});
