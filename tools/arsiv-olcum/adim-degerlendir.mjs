// Adım: 50 soruyu Worker'dan geçirir (kelime + vektör kolları), hibrit/RRF ve reranker sıralamalarını kurar; recall@10 ve MRR'yi kategori başına, kavram alt kümesi için ve
// toplu hesaplar; yöntem çiftleri için soru bazında eşli kazanç/kayıp tablosu üretir.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cagir } from "./lib/istemci.mjs";
import { DEPO_KOKU, durumOku, durumVar, durumYaz } from "./lib/dosyalar.mjs";
import { parcalariOku, belgeleriOku } from "./lib/parcalar.mjs";
import { belgeListesi, rrf, altinSirasi, ozetle, eslilik, K } from "./lib/metrik.mjs";

const SET = () => JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "arsiv-degerlendirme.json"), "utf8"));
const KAVRAM = ["q05", "q06", "q08", "q11", "q13", "q14", "q15", "q16", "q17", "q19", "q21", "q22", "q23", "q24", "q25", "q27", "q28", "q34", "q35", "q36", "q37", "q38", "q39", "q40"];
const KATEGORI = (q) => (Number(q.slice(1)) <= 26 ? "mevzuat" : Number(q.slice(1)) <= 40 ? "aym" : "karar_kunyesi");

export async function araCalistir() {
  const set = SET();
  const sonuc = durumVar("ara-ham.json") ? durumOku("ara-ham.json") : { sonuclar: [] };
  const yapilan = new Set(sonuc.sonuclar.map((s) => s.kimlik));
  const kalan = set.filter((q) => !yapilan.has(q.kimlik));
  for (let i = 0; i < kalan.length; i += 5) {
    const grup = kalan.slice(i, i + 5);
    const r = await cagir("/ara", { sorular: grup.map((q) => ({ kimlik: q.kimlik, soru: q.soru })) });
    sonuc.sonuclar.push(...r.sonuclar);
    durumYaz("ara-ham.json", sonuc);
    console.log(`[ara] ${sonuc.sonuclar.length}/${set.length}`);
  }
}

function baglam() {
  const parcalar = parcalariOku();
  const belgeler = belgeleriOku();
  const parcaBelge = parcalar.map((p) => p.belge);
  const set = SET();
  const beklenen = new Map(set.map((q) => [q.kimlik, new Set(q.beklenen)]));
  const eslesir = (qid) => (b) => belgeler[b].altin === qid || (belgeler[b].tr_uri !== null && beklenen.get(qid).has(belgeler[b].tr_uri));
  return { parcalar, belgeler, parcaBelge, set, eslesir };
}

/** Bütün yöntemlerin belge sıralamaları: { yontem: { qid: [{belge, parca}] } } */
export function siralamalar(ham, { parcaBelge }) {
  const out = {};
  const ekle = (ad, qid, liste) => ((out[ad] ??= {})[qid] = liste);
  const kolAdlari = ["snowball", "hafif", "yok"];
  for (const s of ham.sonuclar) {
    for (const [ad, k] of Object.entries(s.kelime)) ekle(`kelime:${ad}`, s.kimlik, belgeListesi(k.sonuc, parcaBelge));
    for (const [ad, k] of Object.entries(s.vektor)) ekle(`vektor:${ad}`, s.kimlik, belgeListesi(k.sonuc, parcaBelge));
    for (const kol of [...kolAdlari, ...kolAdlari.map((x) => x + "_veya")]) {
      for (const v of ["g768", "g256", "b1024"]) {
        ekle(`hibrit:${kol}+${v}`, s.kimlik, rrf([belgeListesi(s.kelime[kol].sonuc, parcaBelge), belgeListesi(s.vektor[v].sonuc, parcaBelge)]));
      }
    }
  }
  return out;
}

export function puanla(sir, ctx) {
  // sir: { yontem: { qid: liste } } → { yontem: { qid: sıra|null } }
  const out = {};
  for (const [y, per] of Object.entries(sir)) {
    out[y] = {};
    for (const [qid, liste] of Object.entries(per)) out[y][qid] = altinSirasi(liste, ctx.eslesir(qid));
  }
  return out;
}

export function tablo(puan) {
  const sonuc = {};
  const altKume = (siralar, qs) => Object.fromEntries(qs.filter((q) => q in siralar).map((q) => [q, siralar[q]]));
  for (const [y, siralar] of Object.entries(puan)) {
    const qs = Object.keys(siralar);
    sonuc[y] = {
      toplu: ozetle(siralar),
      mevzuat: ozetle(altKume(siralar, qs.filter((q) => KATEGORI(q) === "mevzuat"))),
      aym: ozetle(altKume(siralar, qs.filter((q) => KATEGORI(q) === "aym"))),
      karar_kunyesi: ozetle(altKume(siralar, qs.filter((q) => KATEGORI(q) === "karar_kunyesi"))),
      kavram: ozetle(altKume(siralar, qs.filter((q) => KAVRAM.includes(q)))),
    };
  }
  return sonuc;
}

/** Hibrit sıralamaların ilk ADAY belgesini (belgenin en iyi parçasıyla) reranker'dan geçirir; kalan belgeler özgün sırada arkaya eklenir. */
const ADAY = 20;
export async function rerankCalistir(adlar) {
  const ctx = baglam();
  const ham = durumOku("ara-ham.json");
  const sir = siralamalar(ham, ctx);
  if (!adlar.length) {
    // varsayılan: toplu recall@10 (sonra MRR) en yüksek 3 hibrit yapılandırma
    const puan = puanla(sir, ctx);
    const t = tablo(puan);
    adlar = Object.keys(t)
      .filter((y) => y.startsWith("hibrit:"))
      .sort((a, b) => t[b].toplu.recall10 - t[a].toplu.recall10 || t[b].toplu.mrr - t[a].toplu.mrr)
      .slice(0, 3);
  }
  const sonuc = durumVar("rerank-ham.json") ? durumOku("rerank-ham.json") : {};
  const meta = durumVar("rerank-meta.json") ? durumOku("rerank-meta.json") : { istek: 0, token_tahmini: 0, ms: [] };
  for (const ad of adlar) {
    const hedef = `hibrit+rerank:${ad.replace(/^hibrit:/, "")}`;
    sonuc[hedef] ??= {};
    for (const q of ctx.set) {
      if (sonuc[hedef][q.kimlik]) continue;
      const liste = sir[ad][q.kimlik];
      const adaylar = liste.slice(0, ADAY);
      let r;
      for (let deneme = 0; ; deneme++) {
        try {
          r = await cagir("/rerank", { soru: q.soru, rowidler: adaylar.map((x) => x.parca) });
          break;
        } catch (e) {
          if (deneme >= 3) throw e;
          await new Promise((res) => setTimeout(res, 2000 * (deneme + 1)));
        }
      }
      meta.istek += 1;
      meta.token_tahmini += r.token_tahmini;
      meta.ms.push(r.ms);
      const parcaBelge = ctx.parcaBelge;
      const yeni = r.sira.map(([rowid]) => ({ belge: parcaBelge[rowid - 1], parca: rowid }));
      const gorulen = new Set(yeni.map((x) => x.belge));
      sonuc[hedef][q.kimlik] = [...yeni, ...liste.filter((x) => !gorulen.has(x.belge))];
      durumYaz("rerank-ham.json", sonuc);
      durumYaz("rerank-meta.json", meta);
    }
    console.log(`[rerank] ${hedef} tamam (istek=${meta.istek}, token~${meta.token_tahmini})`);
  }
}

const nokta = (x) => Math.round(x * 1000) / 10; // oran → yüzde puan (1 ondalık)

/** Karar kuralı: hibrit − kelime (recall@10, yüzde puan) toplu ve yalnız kavram alt kümesinde; kelime kolu başına × vektör kolu başına. */
export function kararKurali(t) {
  const kelimeler = Object.keys(t).filter((y) => y.startsWith("kelime:"));
  const hibritler = Object.keys(t).filter((y) => y.startsWith("hibrit:"));
  const satirlar = [];
  for (const h of hibritler) {
    const [kol, vek] = h.replace("hibrit:", "").split("+");
    const kelime = `kelime:${kol}`;
    satirlar.push({
      hibrit: h,
      kelime,
      toplu: { hibrit: nokta(t[h].toplu.recall10), kelime: nokta(t[kelime].toplu.recall10), fark: nokta(t[h].toplu.recall10 - t[kelime].toplu.recall10) },
      kavram: { hibrit: nokta(t[h].kavram.recall10), kelime: nokta(t[kelime].kavram.recall10), fark: nokta(t[h].kavram.recall10 - t[kelime].kavram.recall10) },
      vektor: vek,
    });
  }
  const enIyi = (liste, alan, kume) => liste.reduce((a, b) => (t[b][kume].recall10 > t[a][kume].recall10 || (t[b][kume].recall10 === t[a][kume].recall10 && t[b][kume].mrr > t[a][kume].mrr) ? b : a));
  const enIyiKelime = { toplu: enIyi(kelimeler, null, "toplu"), kavram: enIyi(kelimeler, null, "kavram") };
  const enIyiHibrit = { toplu: enIyi(hibritler, null, "toplu"), kavram: enIyi(hibritler, null, "kavram") };
  const enIyiKarsilastirma = {};
  for (const kume of ["toplu", "kavram"]) {
    const k = enIyiKelime[kume];
    const h = enIyiHibrit[kume];
    enIyiKarsilastirma[kume] = { en_iyi_kelime: k, en_iyi_hibrit: h, kelime_recall10: nokta(t[k][kume].recall10), hibrit_recall10: nokta(t[h][kume].recall10), fark: nokta(t[h][kume].recall10 - t[k][kume].recall10) };
  }
  const gomulu = "kelime:snowball"; // gateway'in mevcut (AND, snowball) davranışı
  const gomuluKarsilastirma = {};
  for (const kume of ["toplu", "kavram"]) {
    const h = enIyiHibrit[kume];
    gomuluKarsilastirma[kume] = { kelime: gomulu, kelime_recall10: nokta(t[gomulu][kume].recall10), hibrit: h, hibrit_recall10: nokta(t[h][kume].recall10), fark: nokta(t[h][kume].recall10 - t[gomulu][kume].recall10) };
  }
  return { satirlar, en_iyi_kelimeye_karsi: enIyiKarsilastirma, gomulu_kelimeye_karsi: gomuluKarsilastirma, esik_puan: 5 };
}

/** Bütün yöntem çiftleri için soru bazında eşli kazanç/kayıp (recall@10 anlamında). */
export async function eslilikYaz() {
  const { tablo: t, puan } = durumOku("sonuc-tablo.json");
  // Bütün yöntemler (kelime, vektör, hibrit, rerank'lı hibrit) çift çift karşılaştırılır.
  const anahtar = Object.keys(puan);
  const benzersiz = [...new Set(anahtar)];
  const ciftler = [];
  for (let i = 0; i < benzersiz.length; i++) {
    for (let j = i + 1; j < benzersiz.length; j++) {
      const a = benzersiz[i];
      const b = benzersiz[j];
      const e = eslilik(puan[a], puan[b]);
      const kavramA = e.yalniz_a.filter((q) => KAVRAM.includes(q)).length;
      const kavramB = e.yalniz_b.filter((q) => KAVRAM.includes(q)).length;
      ciftler.push({ a, b, yalniz_a: e.yalniz_a, yalniz_b: e.yalniz_b, ikisi: e.ikisi, hicbiri: e.hicbiri, kavram_yalniz_a: kavramA, kavram_yalniz_b: kavramB });
    }
  }
  durumYaz("sonuc-eslilik.json", { yontemler: benzersiz, ciftler });
  console.log(`[eslilik] ${benzersiz.length} yöntem, ${ciftler.length} çift → .durum/sonuc-eslilik.json`);
}

export async function hesapla() {
  const ctx = baglam();
  const ham = durumOku("ara-ham.json");
  const sir = siralamalar(ham, ctx);
  if (durumVar("rerank-ham.json")) {
    const rr = durumOku("rerank-ham.json");
    for (const [ad, per] of Object.entries(rr)) for (const [qid, liste] of Object.entries(per)) (sir[ad] ??= {})[qid] = liste;
  }
  const puan = puanla(sir, ctx);
  const t = tablo(puan);
  const karar = kararKurali(t);
  durumYaz("sonuc-tablo.json", { tablo: t, puan, karar });
  const goster = (y) => {
    const x = t[y];
    const f = (o) => `${(o.recall10 * 100).toFixed(0).padStart(3)}% / ${o.mrr.toFixed(3)}`;
    console.log(`${y.padEnd(30)} toplu ${f(x.toplu)} | mevz ${f(x.mevzuat)} | aym ${f(x.aym)} | künye ${f(x.karar_kunyesi)} | kavram ${f(x.kavram)}`);
  };
  Object.keys(t).filter((y) => !y.startsWith("hibrit:")).forEach(goster);
  console.log("--- hibrit ---");
  Object.keys(t).filter((y) => y.startsWith("hibrit:")).forEach(goster);
  console.log("--- karar kuralı (recall@10, puan) ---");
  for (const kume of ["toplu", "kavram"]) {
    console.log(kume, "en iyi kelime", JSON.stringify(karar.en_iyi_kelimeye_karsi[kume]));
    console.log(kume, "gömülü kelime", JSON.stringify(karar.gomulu_kelimeye_karsi[kume]));
  }
}
