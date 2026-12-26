// Korpus dosya listesi (HF ağacı, sabit commit e9062174; boyutlar HF `tree` API çıktısındandır) ve ara durum dizini.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const KOK = dirname(dirname(fileURLToPath(import.meta.url)));
export const DURUM = join(KOK, ".durum"); // git dışı: ara dosyalar, yerel yapılandırma
export const DEPO_KOKU = dirname(dirname(KOK));
mkdirSync(DURUM, { recursive: true });

export const KORPUS_DOSYALARI = [
  ["data/aym_bb/train-00000-of-00001.parquet", 77436980],
  ["data/aym_norm/train-00000-of-00001.parquet", 26693675],
  ["data/danistay/train-00000-of-00002.parquet", 193086316],
  ["data/danistay/train-00001-of-00002.parquet", 179788970],
  ["data/emsal/train-00000-of-00009.parquet", 203380874],
  ["data/emsal/train-00001-of-00009.parquet", 208049328],
  ["data/emsal/train-00002-of-00009.parquet", 198603569],
  ["data/emsal/train-00003-of-00009.parquet", 208474732],
  ["data/emsal/train-00004-of-00009.parquet", 214842970],
  ["data/emsal/train-00005-of-00009.parquet", 213510220],
  ["data/emsal/train-00006-of-00009.parquet", 208903469],
  ["data/emsal/train-00007-of-00009.parquet", 200325404],
  ["data/emsal/train-00008-of-00009.parquet", 94882609],
  ...Array.from({ length: 17 }, (_, i) => [
    `data/yargitay/train-${String(i).padStart(5, "0")}-of-00017.parquet`,
    [203262814, 212822247, 197307530, 204007228, 208620752, 207822181, 200246321, 209990435, 210041383, 194213547, 203451140, 192455102, 190238895, 195441702, 195320269, 187952620, 57477144][i],
  ]),
].map(([yol, bayt]) => ({ yol, bayt, kaynak: yol.split("/")[1] }));

export const durumYaz = (ad, veri) => writeFileSync(join(DURUM, ad), typeof veri === "string" ? veri : JSON.stringify(veri));
export const durumOku = (ad) => JSON.parse(readFileSync(join(DURUM, ad), "utf8"));
export const durumVar = (ad) => existsSync(join(DURUM, ad));
export const uyku = (ms) => new Promise((r) => setTimeout(r, ms));
