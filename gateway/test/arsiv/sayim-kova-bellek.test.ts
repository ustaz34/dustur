// Kova adımının belleği (tam sayım planı, Görev 3): açılan bölümden saklanan dizgiler bölümün metnini bellekte tutmamalı. V8'de uzun dizginin dilimi bütün dizgiyi yaşatır; en ağır kovada bu yüzlerce MB eder.
// Node'da koşar (çöp toplama elle çağrılır); süre ölçmez. Kayıtlar sentetiktir.

import v8 from "node:v8";
import vm from "node:vm";
import { expect, test, vi } from "vitest";

vi.mock("cloudflare:workflows", () => ({ NonRetryableError: class extends Error {} }));

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { kovaAdimi } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { PaketYazici } from "../../src/arsiv/paket";
import { KOVA_SAYISI, kovaNo, satirCoz } from "../../src/arsiv/sayim/surum";

const PARCA = 60;
/** Bölümün çoğu bu maddenin tek satırıdır; geçişi en sondadır. */
const DOLGU = "5237/53";
const KOVA = kovaNo(DOLGU);
/** Her bölümde bir kısa satırı olan madde. Sırada önce gelir: ilk listeleri okuyan geçiş yalnız bunundur. */
const AZ = Array.from({ length: 2_000 }, (_, i) => `2004/${i + 1}`).find((m) => kovaNo(m) === KOVA)!;
const DAIRE = (p: number): string => `${p}-hukuk-dairesi`;

function bolum(p: number): string {
  const kayit = (i: number, daire = "1-ceza-dairesi"): string => `["2021-05-04","onama","${daire}",false,"yargitay:${(p + 1) * 1_000_000 + i}"]`;
  return [
    `["liste","${AZ}",2021,1,[${kayit(0, DAIRE(p))}]]`,
    `["liste","${DOLGU}",2021,2500,[${Array.from({ length: 2_500 }, (_, i) => kayit(i + 1)).join(",")}]]`,
    `["madde","${AZ}","yargitay","${DAIRE(p)}",2021,"onama",1]`,
    `["madde","${DOLGU}","yargitay","1-ceza-dairesi",2021,"onama",2500]`,
  ].map((x) => `${x}\n`).join("");
}

test("saklanan_dizgiler_bolumun_metnini_tutmaz", { timeout: 60_000 }, async () => {
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc") as () => void;
  const yigin = (): number => {
    gc();
    gc();
    return process.memoryUsage().heapUsed;
  };

  const parcalar = new Map<string, Uint8Array>();
  const dizin: { bas: number; bolum: number[] }[] = [];
  let ham = 0;
  for (let p = 0; p < PARCA; p++) {
    const yazici = new PaketYazici();
    await yazici.ekle(bolum(p));
    ham += bolum(p).length;
    const bayt = yazici.bitir();
    parcalar.set(`sayim/tam/2027-01/parca/${String(p + 1).padStart(9, "0")}.bin`, bayt);
    dizin.push({ bas: p + 1, bolum: Array.from({ length: KOVA_SAYISI }, (_, k) => (k === KOVA ? bayt.byteLength : 0)) });
  }

  // Okumalar 6'şar gelir: geçişin son altısı istenirken önceki 54 bölüm işlenmiştir.
  const once = yigin();
  const buyume = { ilkGecis: Infinity, listeler: Infinity };
  let okuma = 0;
  const get = async (anahtar: string): Promise<unknown> => {
    if (anahtar.endsWith("parcalar.json")) return { text: async () => JSON.stringify(dizin) };
    okuma++;
    if (okuma === PARCA) buyume.ilkGecis = yigin() - once;
    if (okuma === 2 * PARCA) buyume.listeler = yigin() - once;
    return { arrayBuffer: async () => parcalar.get(anahtar)!.slice().buffer };
  };
  const sonuc = await kovaAdimi({ env: { ARSIV_PAKET: { get } } } as unknown as ArsivBaglami, { surum: "2027-01", taban: null, kova: KOVA }, { bellekBayt: 0, gecisSatiri: 1_000, yaz: async (_anahtar, bayt) => bayt.byteLength });
  expect(sonuc).toMatchObject({ madde: 2, cift: PARCA * 2_501 });
  expect(okuma).toBe(3 * PARCA);

  // Kontrol: aynı satırların kopyalanmamış dilimleri metnin hepsini tutar. Ölçüm sızıntıyı görüyor.
  const tutulan: unknown[] = [];
  const kontrol = yigin();
  for (let p = 0; p < PARCA; p++) {
    const s = satirCoz(new TextDecoder().decode(new TextEncoder().encode(bolum(p))).split("\n")[2]!);
    if (s.tur === "dagilim") tutulan.push(s.anahtar);
  }
  const sizinti = yigin() - kontrol;
  expect(tutulan).toHaveLength(PARCA);

  const mb = (n: number): string => `${(n / 1e6).toFixed(1)} MB (ham metin ${(ham / 1e6).toFixed(1)} MB)`;
  expect(sizinti, `kontrol ${mb(sizinti)}`).toBeGreaterThan(ham * 0.8);
  expect(buyume.ilkGecis, `ilk geçiş ${mb(buyume.ilkGecis)}`).toBeLessThan(ham * 0.4);
  expect(buyume.listeler, `listeler ${mb(buyume.listeler)}`).toBeLessThan(ham * 0.4);
});
