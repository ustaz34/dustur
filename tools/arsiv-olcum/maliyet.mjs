// Maliyet ve sabitler hesabı (spec §8 biçimi): ölçülen sayıları üretim ölçeğine çarpar. Girdi: .durum/* ölçüm çıktıları. Çıktı: .durum/maliyet.json + konsol.
// Fiyatlar Cloudflare belgelerinden (2026-12-20 okundu): Vectorize 0,01 $/M sorgulanan boyut, 0,05 $/100M saklanan boyut (dahil: 50M / 10M);
// Workers AI embeddinggemma-2 0,0017 $/M token, bge-m3 0,0118 $/M, bge-reranker-base 0,00311 $/M; D1 depolama 0,75 $/GB-ay (5 GB dahil),
// D1 yazma 1 $/M satır (50M/ay dahil), R2 0,015 $/GB-ay (10 GB dahil).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DURUM, durumOku, durumVar, durumYaz } from "./lib/dosyalar.mjs";
import { belgeleriOku, parcalariOku } from "./lib/parcalar.mjs";

const FIYAT = { vektor_sorgu_m: 0.01, vektor_depo_100m: 0.05, dahil_sorgu: 50e6, dahil_depo: 10e6, gemma_m: 0.0017, bge_m: 0.0118, rerank_m: 0.00311, d1_gb: 0.75, d1_dahil_gb: 5, d1_yazma_m: 1, d1_yazma_dahil: 50e6, r2_gb: 0.015, r2_dahil_gb: 10 };

export const vektorAylik = (boyut, vektor, sorgu, dahil = true) => {
  const sorgulanan = (sorgu + vektor) * boyut;
  const saklanan = vektor * boyut;
  const ucretliS = dahil ? Math.max(0, sorgulanan - FIYAT.dahil_sorgu) : sorgulanan;
  const ucretliD = dahil ? Math.max(0, saklanan - FIYAT.dahil_depo) : saklanan;
  return { sorgulanan_boyut: sorgulanan, saklanan_boyut: saklanan, usd: (ucretliS * FIYAT.vektor_sorgu_m) / 1e6 + (ucretliD * FIYAT.vektor_depo_100m) / 1e8 };
};

export function maliyetHesapla() {
  const belgeler = belgeleriOku();
  const parcalar = parcalariOku();
  const kaynakIst = {};
  for (const b of belgeler) {
    const k = (kaynakIst[b.kaynak] ??= { belge: 0, parca: 0, karakter: 0 });
    k.belge += 1;
    k.parca += b.parca_sayisi;
    k.karakter += b.karakter;
  }
  // Üretim sıcak katmanı: bütün AYM (aym_bb 17.067 + aym_norm 5.563) + 42.458 mevzuat maddesi (Deniz1923). Parça/belge ve karakter/parça oranı ölçüm örnekleminden.
  const URETIM = { aym_bb: 17067, aym_norm: 5563, "deniz1923-maddeler": 42458 };
  const uretim = {};
  let uretimParca = 0;
  let uretimKarakter = 0;
  for (const [k, n] of Object.entries(URETIM)) {
    const o = kaynakIst[k];
    const parca = Math.round((o.parca / o.belge) * n);
    const karakter = Math.round((o.karakter / o.belge) * n);
    uretim[k] = { belge: n, parca, karakter, parca_belge: o.parca / o.belge };
    uretimParca += parca;
    uretimKarakter += karakter;
  }
  const gemmaOran = durumVar("ilerleme.json") ? (durumOku("ilerleme.json").token_orani_gemma ?? 1.121) : 1.121;
  const uretimTokenTahmin = Math.ceil(uretimKarakter / 3.5);
  const uretimTokenGemma = Math.round(uretimTokenTahmin * gemmaOran);
  const ilerleme = durumVar("ilerleme.json") ? durumOku("ilerleme.json") : {};
  const ilerlemeBge = durumVar("ilerleme-bge.json") ? durumOku("ilerleme-bge.json") : {};
  const deney = {
    belge: belgeler.length,
    parca: parcalar.length,
    gemma_token: ilerleme.token_gemma ?? null,
    bge_token_tahmin: ilerlemeBge.token_bge ?? null,
  };
  const ozet = { kaynak: kaynakIst, uretim: { kaynaklar: uretim, parca: uretimParca, karakter: uretimKarakter, token_tahmin: uretimTokenTahmin, token_gemma_oranli: uretimTokenGemma, gemma_oran: gemmaOran }, deney };

  // --- Vectorize aylık (dahil kotanın üstü) ---
  const senaryolar = [];
  for (const [ad, P] of [["sıcak (AYM+mevzuat)", uretimParca], ["tavan 450k", 450_000], ["tavan 1M", 1_000_000]]) {
    for (const boyut of [256, 768, 1024]) {
      for (const sorgu of [30_000, 300_000]) {
        const dahil = vektorAylik(boyut, P, sorgu, true);
        const dahilDegil = vektorAylik(boyut, P, sorgu, false);
        senaryolar.push({ vektor_sayisi: ad, P, boyut, sorgu_ay: sorgu, usd_dahil_sonrasi: Number(dahil.usd.toFixed(2)), usd_dahil_yok: Number(dahilDegil.usd.toFixed(2)), sorgulanan_milyon_boyut: Math.round(dahil.sorgulanan_boyut / 1e6), saklanan_milyon_boyut: Math.round(dahil.saklanan_boyut / 1e6) });
      }
    }
  }
  ozet.vektorize_senaryolar = senaryolar;

  // --- Gömme (bir kez) ---
  ozet.gomme_bir_kez = {
    gemma_usd: Number(((uretimTokenGemma / 1e6) * FIYAT.gemma_m).toFixed(3)),
    bge_usd: Number(((uretimTokenGemma / 1e6) * FIYAT.bge_m).toFixed(3)),
    not: "Üretim sıcak katman token'ı = ölçüm örnekleminden karakter/parça oranı × bütün AYM + 42.458 madde; bge-m3 token'ı gemma oranıyla varsayıldı (API usage vermiyor).",
  };

  // --- D1 yazma ve depolama (planlanan şema) ---
  if (durumVar("yazma-olcumu.json")) {
    const y = durumOku("yazma-olcumu.json");
    const parcaSatir = y.parca.parca_rows_written / y.parca.adet;
    const belgeSatir = y.parca.belge_rows_written / y.parca.belge_adet;
    const kunyeSatir = y.kunye.rows_written / y.kunye.adet;
    const KUNYE = 11_045_085;
    const sicakBelge = URETIM.aym_bb + URETIM.aym_norm + URETIM["deniz1923-maddeler"];
    const sicakYazma = uretimParca * parcaSatir + sicakBelge * belgeSatir;
    const kunyeYazma = KUNYE * kunyeSatir;
    const bayt = (a, b) => (a != null && b != null ? b - a : null);
    const parcaBayt = bayt(y.baslangic?.database_size, y.parca_sonrasi?.database_size);
    const kunyeBayt = bayt(y.parca_sonrasi?.database_size, y.bitis?.database_size);
    ozet.d1 = {
      satir_parca: parcaSatir,
      satir_belge: belgeSatir,
      satir_kunye: kunyeSatir,
      kunye_11m_yazma: kunyeYazma,
      sicak_yazma: sicakYazma,
      toplam_yazma_ilk_yukleme: kunyeYazma + sicakYazma,
      yazma_usd_bolunmezse: Number((Math.max(0, kunyeYazma + sicakYazma - FIYAT.d1_yazma_dahil) / 1e6 * FIYAT.d1_yazma_m).toFixed(2)),
      bayt_parca_artisi: parcaBayt,
      bayt_kunye_artisi: kunyeBayt,
      bayt_parca_basina: parcaBayt != null ? parcaBayt / y.parca.adet : null,
      bayt_kunye_basina: kunyeBayt != null ? kunyeBayt / y.kunye.adet : null,
    };
    if (parcaBayt != null && kunyeBayt != null) {
      const sicakGB = (uretimParca * (parcaBayt / y.parca.adet)) / 1e9;
      const kunyeGB = (KUNYE * (kunyeBayt / y.kunye.adet)) / 1e9;
      ozet.d1.sicak_gb = Number(sicakGB.toFixed(2));
      ozet.d1.kunye_gb = Number(kunyeGB.toFixed(2));
      ozet.d1.toplam_gb = Number((sicakGB + kunyeGB).toFixed(2));
      ozet.d1.depolama_usd = Number((Math.max(0, sicakGB + kunyeGB - FIYAT.d1_dahil_gb) * FIYAT.d1_gb).toFixed(2));
    }
  }

  // --- Reranker ---
  if (durumVar("rerank-meta.json")) {
    const m = durumOku("rerank-meta.json");
    const sorguBasi = m.token_tahmini / m.istek;
    ozet.rerank = { istek: m.istek, token_tahmini_toplam: m.token_tahmini, sorgu_basi_token: Math.round(sorguBasi), ms_ortalama: Math.round(m.ms.reduce((a, b) => a + b, 0) / m.ms.length) };
    ozet.rerank.aylik_usd = Object.fromEntries([30_000, 300_000].map((q) => [q, Number(((q * sorguBasi) / 1e6 * FIYAT.rerank_m).toFixed(2))]));
  }
  durumYaz("maliyet.json", ozet);
  return ozet;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  console.log(JSON.stringify(maliyetHesapla(), null, 1));
}
