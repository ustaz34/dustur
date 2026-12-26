// Adım: Deniz1923 maddeler.parquet (sabit commit) → .durum/maddeler.json; altın mevzuat maddelerinin VARLIĞINI denetler (arama sonucuna bakılmaz).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { altbilgi, ENDEKS, sayac } from "./lib/hf.mjs";
import { DEPO_KOKU, durumYaz, durumVar, durumOku } from "./lib/dosyalar.mjs";
import { gatewayYerel } from "./lib/derle.mjs";

export async function maddeleriIndir() {
  if (durumVar("maddeler.json")) return durumOku("maddeler.json");
  const { dosya, metadata } = await altbilgi(ENDEKS.depo, ENDEKS.commit, "mevzuat/maddeler.parquet", 9282924);
  const satirlar = await parquetReadObjects({ file: dosya, metadata, compressors, columns: ["mevzuat_id", "tur", "mevzuat_no", "mevzuat_adi", "madde_no", "madde_baslik", "metin"] });
  durumYaz("maddeler.json", satirlar);
  console.log("maddeler:", satirlar.length, "istek", sayac.istek, "bayt", sayac.bayt);
  return satirlar;
}

export async function mevzuatVarlik() {
  const g = await gatewayYerel();
  const maddeler = await maddeleriIndir();
  const set = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "arsiv-degerlendirme.json"), "utf8"));
  const uriIndeks = new Map();
  for (const [i, m] of maddeler.entries()) {
    if (m.tur !== "KANUN") continue;
    const u = g.kanunUri(String(m.mevzuat_no), String(m.madde_no));
    if (u === null) continue;
    if (!uriIndeks.has(u)) uriIndeks.set(u, []);
    uriIndeks.get(u).push(i);
  }
  const rapor = [];
  for (const q of set) {
    if (!q.beklenen[0].startsWith("tr://kanun/")) continue;
    const idx = uriIndeks.get(q.beklenen[0]) ?? [];
    rapor.push({ kimlik: q.kimlik, beklenen: q.beklenen[0], bulunan: idx.length, satirlar: idx });
  }
  durumYaz("altin-mevzuat.json", rapor);
  const eksik = rapor.filter((r) => r.bulunan !== 1);
  console.log("mevzuat altın:", rapor.length, "tam 1 eşleşme:", rapor.length - eksik.length, "sorunlu:", JSON.stringify(eksik));
  return rapor;
}
