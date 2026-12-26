// parcalar.jsonl okuyucu: rowid = satır numarası (1 tabanlı). Parça: { b: belge indeksi, sira, madde_no, ham }.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DURUM } from "./dosyalar.mjs";

let onbellek;
export function parcalariOku() {
  if (!onbellek) {
    const satirlar = readFileSync(join(DURUM, "parcalar.jsonl"), "utf8").split("\n").filter(Boolean);
    onbellek = satirlar.map((s, i) => {
      const p = JSON.parse(s);
      return { rowid: i + 1, belge: p.b, sira: p.sira, madde_no: p.madde_no, ham: p.ham };
    });
  }
  return onbellek;
}
export function belgeleriOku() {
  return readFileSync(join(DURUM, "belgeler.jsonl"), "utf8").split("\n").filter(Boolean).map((s) => JSON.parse(s));
}
