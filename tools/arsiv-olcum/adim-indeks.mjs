// Adım: parçaları D1'e (FTS5 üç kol) yazar, sonra gömer ve Vectorize'a yükler. Her aşama kesilirse kaldığı yerden sürer (ilerleme .durum/ilerleme.json).
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { cagir } from "./lib/istemci.mjs";
import { DURUM, durumOku, durumVar, durumYaz, uyku } from "./lib/dosyalar.mjs";
import { parcalariOku } from "./lib/parcalar.mjs";

const ILERLEME = join(DURUM, "ilerleme.json");
const oku = () => (existsSync(ILERLEME) ? JSON.parse(readFileSync(ILERLEME, "utf8")) : {});
const yaz = (o) => writeFileSync(ILERLEME, JSON.stringify({ ...oku(), ...o }));

async function havuz(isler, esZamanli, f) {
  let i = 0;
  const calis = async () => {
    for (;;) {
      const k = i++;
      if (k >= isler.length) return;
      await f(isler[k], k);
    }
  };
  await Promise.all(Array.from({ length: esZamanli }, calis));
}

export async function d1Yaz() {
  const parcalar = parcalariOku();
  const BOY = 50;
  const parti = [];
  for (let i = 0; i < parcalar.length; i += BOY) parti.push(parcalar.slice(i, i + BOY));
  const bitenler = new Set(oku().d1_biten ?? []);
  const kalan = parti.map((p, i) => [i, p]).filter(([i]) => !bitenler.has(i));
  let satirYazilan = 0;
  let tamam = 0;
  const t0 = Date.now();
  await havuz(kalan, 4, async ([i, p]) => {
    const r = await cagir("/ice-al", { parcalar: p });
    satirYazilan += r.rows_written;
    bitenler.add(i);
    tamam++;
    if (tamam % 25 === 0 || tamam === kalan.length) {
      yaz({ d1_biten: [...bitenler], d1_rows_written: (oku().d1_rows_written ?? 0) + 0 });
      console.log(`[d1] ${bitenler.size}/${parti.length} istek, rows_written(bu oturum)=${satirYazilan}, ${((Date.now() - t0) / 1000).toFixed(0)} sn`);
    }
  });
  const onceki = oku().d1_rows_written_toplam ?? 0;
  yaz({ d1_biten: [...bitenler], d1_rows_written_toplam: onceki + satirYazilan });
  console.log("[d1] bitti; bu oturumda rows_written =", satirYazilan);
}

// --- gömme -------------------------------------------------------------------------------------------------------------

const TOKEN_TAVANI = 40_000_000; // model başına gömülen token (denetleyici kararı)

/** Tahmini token (karakter / 3,5): gateway `tokenTahmini` ile aynı oran. */
const tahmin = (p) => Math.ceil(p.ham.length / 3.5);

export async function gommeKalibrasyon(adet = "300") {
  const parcalar = parcalariOku();
  // Düzgün aralıklı örnek (her tür parçadan): rowid'ler D1'de zaten var.
  const adim = Math.floor(parcalar.length / Number(adet));
  const secilen = Array.from({ length: Number(adet) }, (_, i) => parcalar[i * adim]);
  let tahminToplam = 0;
  let gercek = 0;
  for (let i = 0; i < secilen.length; i += 16) {
    const kesit = secilen.slice(i, i + 16);
    const r = await cagir("/gomme-kalibre", { rowidler: kesit.map((p) => p.rowid) });
    gercek += r.token;
    tahminToplam += kesit.reduce((t, p) => t + tahmin(p), 0);
  }
  const oran = gercek / tahminToplam;
  console.log(`kalibrasyon: ${secilen.length} parça, tahmin=${tahminToplam}, gerçek(gemma)=${gercek}, oran=${oran.toFixed(3)}`);
  const toplamTahmin = parcalar.reduce((t, p) => t + tahmin(p), 0);
  console.log(`tüm dizin: tahmin=${toplamTahmin}; öngörülen gerçek=${Math.round(toplamTahmin * oran)} (tavan ${TOKEN_TAVANI})`);
  yaz({ token_orani_gemma: oran, tahmin_toplam: toplamTahmin });
}

export async function vektorYaz(model) {
  if (model !== "gemma" && model !== "bge") throw new Error("model: gemma | bge");
  const parcalar = parcalariOku();
  const ilerleme = oku();
  const oran = ilerleme.token_orani_gemma;
  if (!oran) throw new Error("önce `gomme-kalibrasyon` çalıştırın");
  const toplamTahmin = parcalar.reduce((t, p) => t + tahmin(p), 0);
  const ongorulen = toplamTahmin * oran;
  if (ongorulen > TOKEN_TAVANI) throw new Error(`öngörülen ${Math.round(ongorulen)} token > ${TOKEN_TAVANI}: örneklemi küçültün`);
  console.log(`[${model}] öngörülen token=${Math.round(ongorulen)} (tavan ${TOKEN_TAVANI})`);
  const BOY = 48;
  const parti = [];
  for (let i = 0; i < parcalar.length; i += BOY) parti.push([i, parcalar.slice(i, i + BOY)]);
  // Aşamalar paralel çalışabilsin diye model başına ayrı ilerleme dosyası (gemma ilk çalıştırmada ana dosyayı kullandı: geriye uyum).
  const dosya = model === "gemma" ? ILERLEME : join(DURUM, `ilerleme-${model}.json`);
  const okuM = () => (existsSync(dosya) ? JSON.parse(readFileSync(dosya, "utf8")) : {});
  const yazM = (o) => writeFileSync(dosya, JSON.stringify({ ...okuM(), ...o }));
  const anahtar = `vektor_biten_${model}`;
  const biten = new Set(okuM()[anahtar] ?? []);
  let gercekToplam = okuM()[`token_${model}`] ?? 0;
  let tamam = 0;
  const kalan = parti.filter(([i]) => !biten.has(i));
  const t0 = Date.now();
  await havuz(kalan, 3, async ([i, p]) => {
    const r = await cagir("/vektor-ekle", { model, bas: p[0].rowid, son: p[p.length - 1].rowid });
    const sayilan = r.token ?? Math.round(p.reduce((t, x) => t + tahmin(x), 0) * oran);
    gercekToplam += sayilan;
    if (gercekToplam > TOKEN_TAVANI) throw new Error(`token tavanı aşıldı: ${gercekToplam}`);
    biten.add(i);
    tamam++;
    if (tamam % 20 === 0 || tamam === kalan.length) {
      yazM({ [anahtar]: [...biten], [`token_${model}`]: gercekToplam });
      console.log(`[${model}] ${biten.size}/${parti.length} parti, token=${gercekToplam}, ${((Date.now() - t0) / 1000).toFixed(0)} sn`);
    }
  });
  yazM({ [anahtar]: [...biten], [`token_${model}`]: gercekToplam });
  console.log(`[${model}] bitti; token=${gercekToplam}`);
}

export async function vektorBekle(beklenen) {
  for (let i = 0; i < 120; i++) {
    const d = await cagir("/vektor-durum");
    const sayilar = { v256: d.v256.vectorCount, v768: d.v768.vectorCount, v1024: d.v1024.vectorCount };
    console.log(JSON.stringify(sayilar));
    if (Object.values(sayilar).every((n) => n >= Number(beklenen))) return;
    await uyku(15_000);
  }
}
