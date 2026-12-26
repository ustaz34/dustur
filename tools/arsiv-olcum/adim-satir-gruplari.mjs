// Adım: 30 korpus dosyasının Parquet altbilgisini aralık okumasıyla okuyup satır grubu boyutlarını çıkarır.
import { altbilgi, KORPUS, sayac } from "./lib/hf.mjs";
import { KORPUS_DOSYALARI, durumYaz } from "./lib/dosyalar.mjs";

export async function satirGruplari() {
  const cikti = [];
  for (const d of KORPUS_DOSYALARI) {
    const { metadata: m } = await altbilgi(KORPUS.depo, KORPUS.commit, d.yol, d.bayt);
    const gruplar = m.row_groups.map((g) => {
      const metin = g.columns.find((c) => c.meta_data.path_in_schema.join(".") === "text");
      return {
        satir: Number(g.num_rows),
        toplam_sikistirilmamis: Number(g.total_byte_size),
        toplam_sikistirilmis: Number(g.total_compressed_size ?? g.columns.reduce((a, c) => a + Number(c.meta_data.total_compressed_size), 0)),
        metin_sikistirilmis: Number(metin.meta_data.total_compressed_size),
        metin_sikistirilmamis: Number(metin.meta_data.total_uncompressed_size),
        metin_sayfa_dizini: metin.offset_index_offset !== undefined && metin.offset_index_offset !== null,
        metin_kodek: metin.meta_data.codec,
        sutun_sikistirilmis: Object.fromEntries(g.columns.map((c) => [c.meta_data.path_in_schema.join("."), Number(c.meta_data.total_compressed_size)])),
        baslangic_satiri: 0,
      };
    });
    let ilk = 0;
    for (const g of gruplar) {
      g.baslangic_satiri = ilk;
      ilk += g.satir;
    }
    cikti.push({ yol: d.yol, kaynak: d.kaynak, bayt: d.bayt, satir: Number(m.num_rows), satir_grubu: gruplar.length, olusturan: m.created_by, gruplar });
    console.log(`${d.yol} satır=${Number(m.num_rows)} grup=${gruplar.length} enBüyükMetinSıkışmamış=${Math.max(...gruplar.map((g) => g.metin_sikistirilmamis))}`);
  }
  durumYaz("satir-gruplari.json", { korpus_commit: KORPUS.commit, istek: sayac.istek, bayt: sayac.bayt, dosyalar: cikti });
  console.log("istek", sayac.istek, "bayt", sayac.bayt);
}
