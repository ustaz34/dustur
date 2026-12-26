// Özet ölçümünün ortak yardımcıları. Ağa çıkmaz; belge metni yazdırmaz.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Ölçülen kodun varsayılan yeri. */
export const GATEWAY_SRC = join(DEPO, "gateway", "src");
/** Git dışı yerel veri (`tools/arsiv-olcum` üretir); worktree'de yoktur, `--durum` ile verilir. */
export const DURUM = join(DEPO, "tools", "arsiv-olcum", ".durum");

/** Gateway modülünü Node için paketler ve yükler (esbuild `gateway/node_modules` içindedir). Geçici dosya hemen silinir. */
export async function modul(src, dosya) {
  const esbuild = createRequire(join(DEPO, "gateway", "package.json"))("esbuild");
  const gecici = mkdtempSync(join(tmpdir(), "ozet-olcum-"));
  try {
    const cikis = join(gecici, `${basename(dosya, ".ts")}.mjs`);
    await esbuild.build({ entryPoints: [join(resolve(src), dosya)], bundle: true, format: "esm", platform: "node", target: "node22", outfile: cikis, logLevel: "error" });
    return await import(pathToFileURL(cikis).href);
  } finally {
    rmSync(gecici, { recursive: true, force: true });
  }
}

export function veriYok(yol) {
  console.error(`yerel veri yok: ${basename(yol)} (--durum <tools/arsiv-olcum/.durum dizini>)`);
  process.exit(2);
}

/** Karar korpusu: `grup-onbellek/<kaynak>_*.json` → kaynak adına göre kararlar. */
export function kararlar(durum) {
  const dizin = join(durum, "grup-onbellek");
  if (!existsSync(dizin)) veriYok(dizin);
  const c = new Map();
  for (const f of readdirSync(dizin).sort()) {
    const kaynak = f.split("_")[0];
    if (!c.has(kaynak)) c.set(kaynak, []);
    for (const o of JSON.parse(readFileSync(join(dizin, f), "utf8"))) c.get(kaynak).push({ metin: o.text, tarih: o.karar_tarihi ?? null });
  }
  return c;
}

/** AYM kararları ölçüm indeksinin parçalarından birleştirilir (parçalar örtüşür); dosyalar yoksa boş dizi. */
export function aymKararlari(durum) {
  const [belge, parca] = [join(durum, "belgeler.jsonl"), join(durum, "parcalar.jsonl")];
  if (!existsSync(belge) || !existsSync(parca)) return [];
  const satirlar = (yol) => readFileSync(yol, "utf8").split("\n").filter((x) => x !== "");
  const belgeler = satirlar(belge).map((x) => JSON.parse(x));
  const parcalar = new Map();
  for (const satir of satirlar(parca)) {
    const o = JSON.parse(satir);
    if (!/^aym/.test(belgeler[o.b]?.kaynak ?? "")) continue;
    if (!parcalar.has(o.b)) parcalar.set(o.b, []);
    parcalar.get(o.b).push(o);
  }
  return [...parcalar].map(([b, l]) => {
    l.sort((x, y) => x.sira - y.sira);
    let metin = l[0].ham;
    for (const { ham } of l.slice(1)) {
      let k = Math.min(1200, ham.length, metin.length);
      while (k > 20 && !metin.endsWith(ham.slice(0, k))) k--;
      metin += k > 20 ? ham.slice(k) : `\n${ham}`;
    }
    return { metin, tarih: belgeler[b].tarih ?? null };
  });
}

/** Türkçe küçük harf, aynı uzunlukta. */
export const kucult = (s) => s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
export const yuzde = (n, toplam) => (toplam === 0 ? "-" : `%${((100 * n) / toplam).toFixed(2)}`);

/** `f`nin `n` koşuluk ortanca süresi (ms). */
export function ortanca(f, n = 7) {
  const s = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    f();
    s.push(performance.now() - t);
  }
  return s.sort((x, y) => x - y)[n >> 1];
}
