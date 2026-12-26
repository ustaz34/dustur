// recall@10, MRR, RRF ve eşli (soru bazında) kazanç/kayıp hesapları. Her sorunun tek altın belgesi vardır (KAYNAK.md): recall@10 = altın ilk 10 BELGEDE mi.
export const K = 10;
export const RRF_K = 60;

/** [[rowid, skor]] parça listesi → belge sıralı liste (ilk görülen parça belgenin sırasıdır): [{belge, parca, sira}] */
export function belgeListesi(parcaListesi, parcaBelge) {
  const gorulen = new Set();
  const out = [];
  for (const [rowid] of parcaListesi) {
    const b = parcaBelge[rowid - 1];
    if (gorulen.has(b)) continue;
    gorulen.add(b);
    out.push({ belge: b, parca: rowid });
  }
  return out;
}

/** Belge düzeyi RRF (k=60): listelerden gelen {belge,parca} sıralarını birleştirir. Eşitlikte en iyi liste sırası, sonra belge indeksi. */
export function rrf(listeler) {
  const puan = new Map();
  for (const liste of listeler) {
    for (const [i, { belge, parca }] of liste.entries()) {
      const o = puan.get(belge) ?? { belge, parca, skor: 0, enIyi: Infinity };
      o.skor += 1 / (RRF_K + i + 1);
      if (i < o.enIyi) {
        o.enIyi = i;
        o.parca = parca;
      }
      puan.set(belge, o);
    }
  }
  return [...puan.values()].sort((a, b) => b.skor - a.skor || a.enIyi - b.enIyi || a.belge - b.belge).map(({ belge, parca }) => ({ belge, parca }));
}

export function altinSirasi(liste, esles) {
  const i = liste.findIndex((x) => esles(x.belge));
  return i < 0 ? null : i + 1;
}

export function ozetle(siralar) {
  // siralar: { qid: sıra | null }
  const q = Object.keys(siralar);
  const bulan = q.filter((k) => siralar[k] !== null && siralar[k] <= K);
  const mrr = q.reduce((t, k) => t + (siralar[k] === null ? 0 : 1 / siralar[k]), 0) / (q.length || 1);
  return { n: q.length, bulunan: bulan.length, recall10: q.length ? bulan.length / q.length : 0, mrr };
}

export function eslilik(a, b) {
  const qs = Object.keys(a);
  const bul = (s, k) => s[k] !== null && s[k] <= K;
  const yalnizA = qs.filter((k) => bul(a, k) && !bul(b, k));
  const yalnizB = qs.filter((k) => !bul(a, k) && bul(b, k));
  const ikisi = qs.filter((k) => bul(a, k) && bul(b, k)).length;
  return { yalniz_a: yalnizA, yalniz_b: yalnizB, ikisi, hicbiri: qs.length - yalnizA.length - yalnizB.length - ikisi };
}
