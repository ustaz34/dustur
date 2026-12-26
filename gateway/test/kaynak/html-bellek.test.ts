// HTML çıkarıcısı BELLEK kapısı (Task 2, düzeltme turu 1) ve parça birleştirme sınır testleri.
//
// Neden kapı: Workers izolatının belleği 128 MB'tır ve V8 bellek yetersizliği (OOM) YAKALANAMAZ; bekçi Durable Object'i `AdaptorHatasi` bile veremeden
// ölür. Sınırlı ama büyük (8 000 000 karakter) belgelerde çıkarıcının zirve belleği bu yüzden ölçülür: `src/kaynak/html.ts` esbuild ile paketlenir ve
// alt süreçte `node --max-old-space-size=96` (128 MB'a karşı pay) altında ayrıştırılır; süreç çökerse test başarısız olur. Alt süreç ayrıca çıktının
// doğruluğunu denetler (`test/kaynak/html-bellek-cocuk.mjs`).
//
// Tek başına koşturma:   npx vitest run test/kaynak/html-bellek.test.ts
// Elle ölçüm (sınır küçülterek en küçük geçen değeri bulmak için):
//   npx esbuild src/kaynak/html.ts --bundle --platform=node --format=esm --outfile=/tmp/html.mjs
//   node --max-old-space-size=64 test/kaynak/html-bellek-cocuk.mjs /tmp/html.mjs turkce_paragraf_8m
//
// Ölçümler (Node 24, Windows; en küçük geçen `--max-old-space-size`, MB; düzeltmeden ÖNCE → SONRA):
//   turkce_paragraf_8m 160 → 40 · turkce_tablo_3m 40 → ≤24 · tek_tablo_3m 48 → ≤24 · ciplak_8m 192 → 28 · tablo_bekleyen_8m 192 → 32 · baglanti_tek_8m 96 → 28.
//   Kapı 96'dadır (Workers izolatı 128 MB): dorukla arasındaki pay, Node temel yükü, çöp toplayıcı dalgalanması ve makineler arası farklar içindir.
//
// BİLİNEN KALAN KÖTÜ NİYETLİ ŞEKİLLER (kapıda DEĞİL; yalnız bu belgeler 96 MB'ı aşar; HTML_AZAMI_KARAKTER'i düşürmek ya da kaynak başına tavan koymak
// çağıranın/denetleyicinin kararıdır): etiketsiz TEK metin bloğu (8 milyon karakter, boşluklu: ~256 MB; `&amp;` dizisi: ~160 MB). Bunlar ayrıştırıcının
// tek `handleData` olayında tüm metni (rawdata, `unescape`, boşluk daraltma) tam boyutlu kopyalarla işlemesinden gelir; olağan belgelerde görülmez.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { htmlBaglantilari, htmlMetne } from "../../src/kaynak/html";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const COCUK = join(GATEWAY, "test", "kaynak", "html-bellek-cocuk.mjs");

/** Workers izolatı 128 MB; kapı payla 96 MB'ta koşar. */
const BELLEK_SINIRI_MB = 96;
/** Alt süreç zaman aşımı (ms): boştaki makinede her belge ~1–2 sn; yük altında pay. */
const ALT_SUREC_ZAMAN_ASIMI_MS = 120_000;

describe("bellek kapısı: sınırlı en büyük belgeler --max-old-space-size=96 altında ayrıştırılır", () => {
  let dizin = "";
  let paket = "";

  beforeAll(async () => {
    dizin = mkdtempSync(join(tmpdir(), "html-bellek-"));
    paket = join(dizin, "html.mjs");
    await build({
      entryPoints: [join(GATEWAY, "src", "kaynak", "html.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      outfile: paket,
      logLevel: "silent",
    });
  }, 60_000);

  afterAll(() => {
    if (dizin) rmSync(dizin, { recursive: true, force: true });
  });

  const BELGELER: Array<[ad: string, aciklama: string]> = [
    ["turkce_paragraf_8m", "8 000 000 karakterlik Türkçe paragraf belgesi (HTML_AZAMI_KARAKTER'in tam sınırı)"],
    ["turkce_tablo_3m", "3 MB tablo belgesi (42 bin küçük tablo)"],
    ["tek_tablo_3m", "3 MB tek büyük tablo (53 bin satır)"],
    ["ciplak_8m", "8 milyon etiket başlatmayan `<` (parça başına bir olay)"],
    ["tablo_bekleyen_8m", "tablo bağlamında 8 milyon `<` (bekleyen metin parçaları)"],
    ["baglanti_tek_8m", "tek bağlantının metni 8 milyon parça"],
  ];

  test.each(BELGELER)("%s (%s)", (ad) => {
    const sonuc = spawnSync(process.execPath, [`--max-old-space-size=${BELLEK_SINIRI_MB}`, COCUK, paket, ad], {
      cwd: GATEWAY,
      encoding: "utf-8",
      timeout: ALT_SUREC_ZAMAN_ASIMI_MS,
      maxBuffer: 1 << 20,
    });
    const ayrinti = `${ad}: alt süreç çıkış kodu ${String(sonuc.status)} (sinyal ${String(sonuc.signal)}); stderr: ${sonuc.stderr.slice(-600)}`;
    expect(sonuc.status, ayrinti).toBe(0);
    const olcum = JSON.parse(sonuc.stdout.trim().split("\n").pop() as string) as { ad: string; girdi: number; cikti: number; dogru: boolean; sn: number; maxRssMB: number };
    expect(olcum.ad).toBe(ad);
    expect(olcum.dogru, `${ad}: çıktı beklenenden farklı`).toBe(true);
    console.log(`html-bellek ${ad}: girdi ${olcum.girdi}, çıktı ${olcum.cikti}, ${olcum.sn} sn, tepe RSS ${olcum.maxRssMB} MB (V8 yığın sınırı ${BELLEK_SINIRI_MB} MB)`);
  }, ALT_SUREC_ZAMAN_ASIMI_MS + 10_000);
});

// Çıkarıcı bitişik küçük parçaları sınırlı büyüklükte dizgelere birleştirir (`ParcaYazici`: 1024 parça ya da 8192 karakterde; `kuyrugaBirlestir`: 1024 parçada).
// Birleştirme çıktıyı DEĞİŞTİRMEMELİDİR: eşiklerin iki yanında beklenen çıktı parça sayısından bağımsız, kapalı biçimli formüldür.
describe("parça birleştirme sınırları çıktıyı değiştirmez", () => {
  const SAYILAR = [1, 2, 3, 511, 512, 1022, 1023, 1024, 1025, 1026, 2047, 2048, 2049, 3072, 5000];

  test.each(SAYILAR)("paragrafta %i adet etiket başlatmayan `<`", (n) => {
    expect(htmlMetne(`<p>${"<".repeat(n)}</p>`)).toBe("<".repeat(n));
    expect(htmlMetne(`<p>${"< ".repeat(n)}</p>`)).toBe("< ".repeat(n).trimEnd());
  });

  // 8192 karakter eşiği: 102 karakterlik (üç olaylık: metin, `<`, boşluk-metin) tekrar ~80 tekrarda eşiği aşar. (`<` + harf etiket başlatır: ayırıcı `< `.)
  test.each([1, 79, 80, 81, 82, 83, 160, 161, 162, 163, 1000])("%i adet 100 karakterlik metin + `< ` (karakter eşiği)", (m) => {
    const birim = `${"x".repeat(100)}< `;
    expect(htmlMetne(`<p>${birim.repeat(m)}</p>`)).toBe(birim.repeat(m).trimEnd());
  });

  test.each([1, 2, 80, 81, 82, 700, 1200])("%i adet `a < b ` (boşluk dizisi parça sınırından geçer)", (m) => {
    expect(htmlMetne(`<p>${"a < b ".repeat(m)}</p>`)).toBe("a < b ".repeat(m).trim());
  });

  // Satır sonları birleşik parçaların İÇİNDE kalır; satırlar her parça uzunluğunda doğru bölünmelidir.
  test.each([0, 1, 7, 100, 1000, 8190, 8191, 8192, 8193, 20_000])("her biri %i karakterlik 4 paragraf (satır bölme)", (k) => {
    const satir = `${"x".repeat(k)}<`;
    expect(htmlMetne(`<p>${satir}</p>`.repeat(4))).toBe(`${satir}\n${satir}\n${satir}\n${satir}`);
  });

  test.each([1, 1023, 1024, 1025, 2048, 2049])("tablo bağlamında %i adet `<` tablonun önüne yerleşir", (n) => {
    expect(htmlMetne(`<table>${"<".repeat(n)}<tr><td>a</td></tr></table>`)).toBe(`${"<".repeat(n)}\na`);
    expect(htmlMetne(`<table>${"< ".repeat(n)}<tr><td>a</td></tr></table>b`)).toBe(`${"< ".repeat(n).trimEnd()}\na\nb`);
    expect(htmlMetne(`<table>${"<".repeat(n)}</table>`)).toBe("<".repeat(n));
  });

  // Tablo bekleyen sayacı her yazımda sıfırlanmalı: iki ayrı bekleyen dizi (araya yorum girer) toplamda eşiği aşar ama tek tek aşmaz.
  test.each([[600, 600], [1023, 2], [1024, 1024], [1, 2049]])("tablo bağlamında %i + %i `<` (yorumla ayrılmış; sayaç sıfırlanır)", (a, b) => {
    expect(htmlMetne(`<table>${"<".repeat(a)}<!--c-->${"<".repeat(b)}</table>`)).toBe("<".repeat(a + b));
  });

  test.each([1, 1023, 1024, 1025, 2048, 2049])("bağlantı metni %i adet `<` parçasından oluşur; sayaç bağlantılar arasında sıfırlanır", (n) => {
    expect(htmlBaglantilari(`<a href="/x">${"<".repeat(n)}</a>`)).toEqual([["/x", "<".repeat(n)]]);
    expect(htmlBaglantilari(`<a href="/x">${"< ".repeat(n)}</a><a href="/y">${"<".repeat(n)}</a><a href="/z">k</a>`)).toEqual([
      ["/x", "< ".repeat(n).trimEnd()],
      ["/y", "<".repeat(n)],
      ["/z", "k"],
    ]);
  });
});
