// Adım: Worker içinde bir Parquet satır grubunu (metin sütunu, pencere pencere) okur: Workflow mu Container mı kararı için bellek/CPU/süre denemesi.
import { cagir } from "./lib/istemci.mjs";
import { durumOku, durumYaz } from "./lib/dosyalar.mjs";
import { KORPUS } from "./lib/hf.mjs";

export async function bellekDene() {
  const sg = durumOku("satir-gruplari.json").dosyalar;
  const adaylar = [];
  for (const f of sg) for (const [gi, g] of f.gruplar.entries()) adaylar.push({ yol: f.yol, bayt: f.bayt, grup: gi, ...g });
  const enBuyuk = adaylar.reduce((a, b) => (b.metin_sikistirilmamis > a.metin_sikistirilmamis ? b : a));
  const enBuyukSikismis = adaylar.reduce((a, b) => (b.metin_sikistirilmis > a.metin_sikistirilmis ? b : a));
  const sonuc = [];
  for (const [etiket, h] of [["en_buyuk_sikistirilmamis", enBuyuk], ["en_buyuk_sikistirilmis", enBuyukSikismis]]) {
    if (sonuc.some((s) => s.yol === h.yol && s.grup === h.grup)) continue;
    console.log(`[bellek] ${etiket}: ${h.yol} grup ${h.grup} (satır ${h.satir}, metin sıkıştırılmamış ${(h.metin_sikistirilmamis / 1e6).toFixed(0)} MB, sıkıştırılmış ${(h.metin_sikistirilmis / 1e6).toFixed(1)} MB)`);
    let r;
    const basla = Date.now();
    try {
      r = await cagir("/bellek", { commit: KORPUS.commit, yol: h.yol, bayt: h.bayt, grup: h.grup, pencere: 2000 }, { deneme: 1, zamanAsimi: 590_000 });
    } catch (e) {
      r = { tamam: false, hata: String(e.message).slice(0, 300) };
    }
    // Workers'ta Date.now() yalnız G/Ç sonrası ilerler (Spectre önlemi): CPU süresi Worker içinde ölçülemez; istemci duvar saati tek güvenilir toplam süredir.
    r.istemci_ms = Date.now() - basla;
    // Worker'ın gzip oranı paydası (tüm satırların karakteri) örneklenen satırlara göre büyüktü: düzeltilmiş oran = bildirilen × satır / örnek satır.
    if (r.tamam && r.gzip?.sikisma_orani) r.gzip.sikisma_orani_duzeltilmis = r.gzip.sikisma_orani * (r.satir / r.gzip.ornek_satir);
    console.log(JSON.stringify(r));
    sonuc.push({ etiket, yol: h.yol, grup: h.grup, satir: h.satir, metin_sikistirilmamis: h.metin_sikistirilmamis, metin_sikistirilmis: h.metin_sikistirilmis, sonuc: r });
  }
  durumYaz("bellek-denemesi.json", sonuc);
}
