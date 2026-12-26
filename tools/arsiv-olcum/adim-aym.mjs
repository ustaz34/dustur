// Adım: AYM (aym_norm + aym_bb) künye sütunlarını okur (metinsiz), altın AYM belgelerinin VARLIĞINI denetler ve tr:// adreslerini künyeden yeniden üretir.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { altbilgi, KORPUS, sayac } from "./lib/hf.mjs";
import { DEPO_KOKU, KORPUS_DOSYALARI, durumYaz, durumVar, durumOku } from "./lib/dosyalar.mjs";
import { gatewayYerel } from "./lib/derle.mjs";

export const KUNYE_SUTUNLARI = ["id", "source", "document_id", "court", "esas_no", "karar_no", "karar_tarihi", "year", "month", "text_len", "masked_count"];

export async function aymKunye() {
  if (durumVar("aym-kunye.json")) return durumOku("aym-kunye.json");
  const hepsi = [];
  for (const d of KORPUS_DOSYALARI.filter((x) => x.kaynak.startsWith("aym_"))) {
    const { dosya, metadata } = await altbilgi(KORPUS.depo, KORPUS.commit, d.yol, d.bayt);
    let satir = 0;
    for (const [grup, g] of metadata.row_groups.entries()) {
      const n = Number(g.num_rows);
      const veri = await parquetReadObjects({ file: dosya, metadata, compressors, columns: KUNYE_SUTUNLARI, rowStart: satir, rowEnd: satir + n });
      for (const [i, r] of veri.entries()) hepsi.push({ ...r, dosya: d.yol, grup, grup_ici: i });
      satir += n;
    }
  }
  console.log("AYM künye satırı:", hepsi.length, "istek", sayac.istek, "bayt", sayac.bayt);
  durumYaz("aym-kunye.json", hepsi);
  return hepsi;
}

/** Korpus AYM satırından tr:// adresi: norm → esas_no; bireysel → başvuru no (esas_no sütunu). */
export function aymSatiriUri(g, r) {
  return g.aymUri(r.source === "aym_norm" ? "norm" : "bireysel", r.esas_no);
}

export async function aymVarlik() {
  const g = await gatewayYerel();
  const satirlar = await aymKunye();
  const set = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "arsiv-degerlendirme.json"), "utf8"));
  const indeks = new Map();
  for (const [i, r] of satirlar.entries()) {
    const u = aymSatiriUri(g, r);
    if (u === null) continue;
    if (!indeks.has(u)) indeks.set(u, []);
    indeks.get(u).push(i);
  }
  const rapor = [];
  for (const q of set) {
    if (!q.beklenen[0].startsWith("tr://aym/")) continue;
    const idx = indeks.get(q.beklenen[0]) ?? [];
    rapor.push({ kimlik: q.kimlik, beklenen: q.beklenen[0], bulunan: idx.length, satirlar: idx.map((i) => ({ id: satirlar[i].id, source: satirlar[i].source, esas_no: satirlar[i].esas_no, karar_no: satirlar[i].karar_no, karar_tarihi: satirlar[i].karar_tarihi, text_len: satirlar[i].text_len })) });
  }
  durumYaz("altin-aym.json", rapor);
  for (const r of rapor) console.log(r.kimlik, r.beklenen, "bulunan:", r.bulunan, JSON.stringify(r.satirlar.slice(0, 2)));
  const uriYok = satirlar.filter((r) => aymSatiriUri(g, r) === null).length;
  console.log("tr:// adresi üretilemeyen AYM satırı:", uriYok, "/", satirlar.length);
  return rapor;
}
