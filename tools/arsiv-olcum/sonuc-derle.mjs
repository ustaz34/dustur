// Adım: .durum/ ara çıktılarından depoya girecek SONUÇ dosyasını (metin, sorgu, belge adı, kimlik içermez) derler: docs/olcum/arsiv-gorev0-2026-12-sonuclar.json
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEPO_KOKU, durumOku, durumVar } from "./lib/dosyalar.mjs";
import { KORPUS, ENDEKS } from "./lib/hf.mjs";

const q = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

export function sonucDerle() {
  const { tablo, karar } = durumOku("sonuc-tablo.json");
  const eslilik = durumOku("sonuc-eslilik.json");
  const ham = durumOku("ara-ham.json");
  const gecikme = {};
  for (const s of ham.sonuclar) {
    for (const [k, v] of Object.entries(s.kelime)) (gecikme[`kelime:${k}`] ??= []).push(v.ms);
    for (const [k, v] of Object.entries(s.vektor)) (gecikme[`vektor:${k}`] ??= []).push(v.ms);
  }
  const gecikmeOzet = Object.fromEntries(Object.entries(gecikme).map(([k, a]) => [k, { n: a.length, p50_ms: q(a, 0.5), p95_ms: q(a, 0.95), max_ms: Math.max(...a) }]));
  // Altın belgenin sırası (yalnız soru kimliği → sıra; metin yok)
  const sg = durumOku("satir-gruplari.json").dosyalar;
  let u = 0;
  let c = 0;
  let grup = 0;
  let satir = 0;
  for (const f of sg) for (const g of f.gruplar) (u += g.metin_sikistirilmamis, c += g.metin_sikistirilmis, grup++, (satir += g.satir));
  const cikti = {
    olcum_tarihi: "2026-12-20",
    sabitlenen_surumler: { korpus: KORPUS, tohum_endeks: ENDEKS },
    indeks: { ...durumOku("veri-ozet.json"), vektor_sayisi_indeks_basina: 48933, gomme: durumOku("ilerleme.json") && { token_gemma_gercek: durumOku("ilerleme.json").token_gemma, token_bge_tahmini: durumOku("ilerleme-bge.json").token_bge, gemma_token_orani: durumOku("ilerleme.json").token_orani_gemma } },
    degerlendirme: { soru_sayisi: 50, tablo, karar_kurali: karar, eslilik },
    gecikme: gecikmeOzet,
    rerank: durumOku("rerank-meta.json"),
    maliyet: durumOku("maliyet.json"),
    d1_yazma: durumOku("yazma-olcumu.json"),
    d1_ana: { parca: 48933, rows_written: 195732, rows_written_24h: 195740, boyut_bayt: 370262016, not: "3 içeriksiz FTS5 + parca(ham); FTS INSERT'i 1 satır sayılır, gölge tablo yazımları sayılmaz" },
    parquet: {
      dosya: sg.length,
      satir_grubu: grup,
      satir,
      metin_sikistirilmamis_bayt: u,
      metin_sikistirilmis_bayt: c,
      bellek_denemesi: durumVar("bellek-denemesi.json") ? durumOku("bellek-denemesi.json") : null,
    },
    temizlik: durumVar("temizlik-kaniti.txt") ? "bkz. rapor §10" : null,
  };
  writeFileSync(join(DEPO_KOKU, "docs", "olcum", "arsiv-gorev0-2026-12-sonuclar.json"), "{\n" + Object.entries(cikti).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
  console.log("yazıldı: docs/olcum/arsiv-gorev0-2026-12-sonuclar.json");
}
