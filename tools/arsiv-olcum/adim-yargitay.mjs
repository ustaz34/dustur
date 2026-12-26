// Adım: Yargıtay Genel Kurul (q41–q50) altın kararlarının VARLIĞINI künye sütunlarıyla denetler. Dosyalar karar tarihine göre sıralıdır; satır grubu
// istatistiği (karar_tarihi min/max, altbilgiden) yalnız 2024–2025'i kapsayan grupları seçer. Metin sütunu okunmaz.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { altbilgi, KORPUS, sayac } from "./lib/hf.mjs";
import { DEPO_KOKU, KORPUS_DOSYALARI, durumYaz, durumVar, durumOku } from "./lib/dosyalar.mjs";
import { gatewayYerel } from "./lib/derle.mjs";

const SUTUNLAR = ["id", "source", "document_id", "court", "esas_no", "karar_no", "karar_tarihi", "year", "text_len"];

export async function yargitayVarlik() {
  const g = await gatewayYerel();
  const set = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "arsiv-degerlendirme.json"), "utf8"));
  const hedef = set.filter((q) => q.beklenen[0].startsWith("tr://yargitay/"));
  const aranan = new Map(hedef.map((q) => [q.beklenen[0], q.kimlik]));
  let bulunanlar = durumVar("yargitay-genel-kurul.json") ? durumOku("yargitay-genel-kurul.json") : null;
  if (!bulunanlar) {
    bulunanlar = [];
    const tumGK = [];
    for (const d of KORPUS_DOSYALARI.filter((x) => x.kaynak === "yargitay")) {
      const { dosya, metadata } = await altbilgi(KORPUS.depo, KORPUS.commit, d.yol, d.bayt);
      let satir = 0;
      for (const [grup, gr] of metadata.row_groups.entries()) {
        const n = Number(gr.num_rows);
        const tarih = gr.columns.find((c) => c.meta_data.path_in_schema.join(".") === "karar_tarihi").meta_data.statistics;
        const min = String(tarih.min_value ?? tarih.min);
        const max = String(tarih.max_value ?? tarih.max);
        if (max >= "2024-01-01" && min <= "2025-12-31") {
          const veri = await parquetReadObjects({ file: dosya, metadata, compressors, columns: SUTUNLAR, rowStart: satir, rowEnd: satir + n });
          for (const [i, r] of veri.entries()) {
            if (r.court !== "Ceza Genel Kurulu" && r.court !== "Hukuk Genel Kurulu") continue;
            tumGK.push(r.court);
            const uri = g.kararUri("yargitay", r.court, r.esas_no, r.karar_no);
            if (uri !== null && aranan.has(uri)) bulunanlar.push({ ...r, uri, kimlik: aranan.get(uri), dosya: d.yol, grup, grup_ici: i, satir_grubu_baslangic: satir });
          }
          console.log(d.yol, "grup", grup, min, max, "okundu; GK toplam", tumGK.length, "bulunan", bulunanlar.length, "istek", sayac.istek, "bayt", sayac.bayt);
        }
        satir += n;
      }
    }
    durumYaz("yargitay-genel-kurul.json", bulunanlar);
  }
  const rapor = hedef.map((q) => {
    const b = bulunanlar.filter((x) => x.uri === q.beklenen[0]);
    return { kimlik: q.kimlik, beklenen: q.beklenen[0], bulunan: b.length, satirlar: b.map((x) => ({ id: x.id, document_id: x.document_id, esas_no: x.esas_no, karar_no: x.karar_no, karar_tarihi: x.karar_tarihi, text_len: x.text_len })) };
  });
  durumYaz("altin-yargitay.json", rapor);
  for (const r of rapor) console.log(r.kimlik, r.beklenen, "bulunan:", r.bulunan, JSON.stringify(r.satirlar));
  return rapor;
}
