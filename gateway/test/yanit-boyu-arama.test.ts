// Kırpılan arama yanıtının önerisine uyan ajan bütün kararlara ulaşır (Tur 33, düzeltme turu 1). Düz Node; iki sahte canlı kaynak ve sahte arşiv kolu, ağ yok.

import { describe, expect, test, vi } from "vitest";

import { kararAra } from "../src/araclar/karar";
import { ictihatAra } from "../src/araclar/v1-takma-adlar";
import type { CagriIstegi } from "../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import type { CagriSonucu, Sonuc } from "../src/tipler";
import { ARAC_YANITI_AZAMI, aramayiSigdir, listeSayfasi, listeyiSigdir } from "../src/yanit-boyu";
import { zarfKur } from "../src/araclar/ortak";
import { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

/** Sahte arşivin 1. sayfaya eklediği kararlar (testler doldurur). */
let arsivdekiler: Sonuc[] = [];
vi.mock("../src/arsiv/karar-kolu", async (orijinal) => ({
  ...(await orijinal<typeof import("../src/arsiv/karar-kolu")>()),
  arsivKararAra: async (_ab: unknown, g: { sayfa?: number }) => ({ ogeler: (g.sayfa ?? 1) === 1 ? arsivdekiler : [], uyarilar: [], notlar: [], basarisiz: null }),
}));

const UZUN = "Sentetik ve uzun bir daire adı sözü ".repeat(9);
const kunye = (kaynak: "bedesten" | "yargitay", i: number): Sonuc => ({
  tip: "karar", kaynak, kimlik: `${kaynak}:K${i}`, tur: "YARGITAY", mahkeme: "Yargıtay", daire: `9. Hukuk Dairesi ${UZUN}`, esas_no: `${kaynak === "bedesten" ? 2024 : 2023}/${i + 1}`,
  karar_no: `2025/${i + 1}`, karar_tarihi: "2025-06-03", resmi_link: `https://ornek.invalid/${kaynak}/${i}`, tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [],
  validity_signal: null, bayatlik: null, consensus_signal: null,
}) as Sonuc;

const NUFUS = 100;
/** Kaynağın `sayfa` tabanı: Bedesten 1, Yargıtay 0. */
function baglam(arsivli: boolean): FederasyonBaglami {
  return {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } as unknown as KVNamespace, HAM: { head: async () => ({}), put: async () => ({}) } as unknown as R2Bucket },
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    arsiv: arsivli ? ({ env: {}, saat: () => new Date("2026-12-19T09:00:00Z") } as never) : null,
    bekci: () => ({
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
        if (istek.islem !== "ara" || (istek.kaynak !== "bedesten" && istek.kaynak !== "yargitay")) return { tamam: false, sebep: "http_404" };
        const { sayfa, boyut } = istek.govde as { sayfa: number; boyut: number };
        const bas = (sayfa - (istek.kaynak === "bedesten" ? 1 : 0)) * boyut;
        const kaynak = istek.kaynak;
        return { tamam: true, veri: { ogeler: Array.from({ length: Math.max(0, Math.min(boyut, NUFUS - bas)) }, (_, i) => kunye(kaynak, bas + i)), toplam: NUFUS, uyarilar: [] } };
      },
      durum: async () => ({ devre: "kapali", son_kanarya: {} }),
    }),
  };
}

type Arac = (girdi: unknown, ctx: FederasyonBaglami) => Promise<{ content: unknown[]; isError?: boolean }>;
const oku = async (arac: Arac, girdi: Record<string, unknown>, ctx: FederasyonBaglami): Promise<Zarf> => {
  const s = await arac(girdi, ctx);
  const metin = (s.content[0] as { text: string }).text;
  expect(s.isError, `${JSON.stringify(girdi)} → ${metin.slice(0, 300)}`).toBeUndefined();
  expect(metin.length).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
  return Zarf.parse(JSON.parse(metin));
};
const ONERI = /boyut=(\d+), sayfa=(\d+) ile yineleyin/;

describe.each([
  ["karar_ara", kararAra as Arac, { metin: "kira" }],
  ["ictihat_ara", ictihatAra as Arac, { metin: "kira", mahkeme: "yargitay" }],
] as const)("%s: öneriye uyan ajan", (_ad, arac, temel) => {
  test.each([
    [50, 1, false],
    [100, 1, false],
    [50, 1, true],
    [40, 2, false],
  ])("boyut %i, sayfa %i, arşivli %s: birkaç çağrıda o dilimdeki bütün kararlar gelir, öneri hep geçerli ve küçülen boyutludur", async (boyut, sayfa, arsivli) => {
    arsivdekiler = arsivli ? Array.from({ length: 20 }, (_, i) => kunye("yargitay", 500 + i)) : [];
    const ctx = baglam(arsivli);
    const beklenen = new Set([
      ...(["bedesten", "yargitay"] as const).flatMap((k) => Array.from({ length: Math.min(boyut, NUFUS - (sayfa - 1) * boyut) }, (_, i) => `${k}:K${(sayfa - 1) * boyut + i}`)),
      ...(arsivli ? arsivdekiler.map((o) => (o as { kimlik: string }).kimlik) : []),
    ]);
    const gorulen = new Set<string>();
    let [b, s, cagri] = [boyut, sayfa, 0];
    while ([...beklenen].some((k) => !gorulen.has(k))) {
      expect(++cagri, `görülmeyen: ${[...beklenen].filter((k) => !gorulen.has(k)).length}`).toBeLessThanOrEqual(8);
      const z = await oku(arac, { ...temel, boyut: b, sayfa: s }, ctx);
      for (const o of z.sonuclar) gorulen.add((o as { kimlik: string }).kimlik);
      const oneri = ONERI.exec(z.sorgu_yorumu.notlar.join("\n"));
      if (oneri === null) s++;
      else {
        expect(Number(oneri[1])).toBeLessThan(b);
        [b, s] = [Number(oneri[1]), Number(oneri[2])];
      }
    }
    expect(cagri).toBeGreaterThan(1);
  });
});

const listeZarfi = (adet: number, dolgu: number): Zarf =>
  zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "bedesten", durum: "tamam" }], sorgu: { boyut: 1 }, toplam: adet, sonuclar: Array.from({ length: adet }, (_, i) => ({ ...(kunye("bedesten", i) as object), daire: "d".repeat(dolgu) }) as Sonuc), simdi: 0 });

test.each([
  ["kira tespiti", true],
  ['"kira tespiti"', false],
  ["kira", false],
])("küçük boyut aramanın yolunu değiştirebilir: %s → uyarı %s", (metin, uyarir) => {
  const zarf = { ...listeZarfi(30, 4_200), sorgu: { metin, boyut: 50 } };
  const not = aramayiSigdir(zarf, "daire").sorgu_yorumu.notlar.at(-1)!;
  expect(not).toMatch(ONERI);
  expect(not.includes("yalnız tam ifadeyi taşıyan kararlar gelebilir")).toBe(uyarir);
});

test("sınırın altındaki liste (45.001–48.000) kırpılmaz", () => {
  const zarf = listeZarfi(10, 4_200);
  const n = JSON.stringify(zarf).length;
  expect(n).toBeGreaterThan(45_000);
  expect(n).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
  expect(listeyiSigdir(zarf, () => "")).toBe(zarf);
  expect(listeSayfasi(zarf, 1)).toBe(zarf);
  expect(listeSayfasi(zarf, 2)).toBeNull();
});
