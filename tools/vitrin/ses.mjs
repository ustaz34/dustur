// Filmin sesi: hazır kayıt yok, her örnek burada hesaplanır. Efektlerin zamanı `cizelge.mjs`teki olaylardan gelir; ezgi vuruşla yazılıdır.
// Kanun tınısı Karplus–Strong: kısa bir gürültü, telin boyu kadar gecikmeyle kendi üstüne döner ve her turda biraz yumuşar.
import { SAHNE, VURUS } from "./cizelge.mjs";

export const FS = 48000;
const rasgele = (tohum) => { let s = (tohum * 7919 + 17) % 2147483647; return () => { s = (s * 48271) % 2147483647; return (s / 2147483647) * 2 - 1; }; };
const uret = (sn, f) => { const n = Math.round(sn * FS), y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = f(i / FS, i); return y; };
const ekle = (a, b, k = 1, bas = 0) => { const o = Math.round(bas * FS); for (let i = 0; i < b.length && i + o < a.length; i++) a[i + o] += b[i] * k; return a; };
const tepe = (y, h = 1) => { let m = 0; for (const v of y) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < y.length; i++) y[i] *= h / m; return y; };

/** İkinci dereceden süzgeç (RBJ): "alcak", "yuksek", "bant". `f` sayı ya da zamana bağlı işlev. */
function suz(x, tur, f, q = 0.707) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (typeof f === "function" && i % 32 === 0)) {
      const w = (2 * Math.PI * (typeof f === "function" ? f(i / FS) : f)) / FS, c = Math.cos(w), a = Math.sin(w) / (2 * q), a0 = 1 + a;
      [b0, b1, b2] = tur === "alcak" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : tur === "yuksek" ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [a, 0, -a];
      b0 /= a0; b1 /= a0; b2 /= a0; a1 = (-2 * c) / a0; a2 = (1 - a) / a0;
    }
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const gurultu = (sn, tohum) => { const r = rasgele(tohum); return uret(sn, () => r()); };
const zarf = (y, f) => { for (let i = 0; i < y.length; i++) y[i] *= f(i / FS); return y; };
/** Frekansı inen vuruş gövdesi (gümleme). */
const gum = (sn, f0, f1, sonum) => { let faz = 0; return uret(sn, (t) => { faz += (2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t * 38))) / FS; return Math.sin(faz) * Math.exp(-t * sonum) * Math.min(1, t * 900); }); };

// ---------------------------------------------------------------- kanun
/** Tek tel. `sn`: 60 dB sönüm süresi, `parlak`: 0–1. */
function tel(f, sn, parlak, tohum) {
  const n = Math.round(FS * Math.min(3.6, sn * 1.05)), y = new Float32Array(n), s = 0.5 * (1 - parlak * 0.75), P = FS / f - s, N = Math.floor(P - 0.3), d = P - N, c = (1 - d) / (1 + d), g = 10 ** (-3 / (f * sn));
  const r = rasgele(tohum), it = new Float32Array(N); let e = 0; for (let i = 0; i < N; i++) { e += (r() - e) * (0.35 + 0.55 * parlak); it[i] = e; }
  const m = Math.max(1, Math.round(N * 0.12)); // mızrap eşiğe yakın vurur: bazı doğuşkanlar eksilir
  let ap = 0, ax = 0;
  for (let i = 0; i < n; i++) {
    const u = i < N ? it[i] - (i >= m ? it[i - m] : 0) : 0, a = i >= N ? y[i - N] : 0, b = i > N ? y[i - N - 1] : 0, v = g * ((1 - s) * a + s * b);
    ap = c * v + ax - c * ap; ax = v; y[i] = u + ap;
  }
  return y;
}
/** Kanunda her ses üç teldir: çok az akortsuz, mızrap üçüne sırayla değer. Gövde: deri kapağın kısa tınlaması. */
export function kanun(f, guc, tohum) {
  const sn = Math.min(3.4, 2.7 * (220 / f) ** 0.42), parlak = 0.42 + 0.4 * guc, y = new Float32Array(Math.round(FS * (Math.min(3.6, sn * 1.05) + 0.02)));
  [[-1.3, 0], [0.2, 0.0032], [1.5, 0.0066]].forEach(([sent, g], i) => ekle(y, tel(f * 2 ** (sent / 1200), sn * (1 - i * 0.06), parlak, tohum + i * 101), 1, g));
  const govde = suz(y, "bant", 310, 1.1), vurus = zarf(suz(gurultu(0.03, tohum + 5), "bant", 2600, 0.8), (t) => Math.exp(-t * 260));
  ekle(y, govde, 0.55); tepe(y); ekle(y, vurus, 0.35);
  return tepe(suz(y, "yuksek", 70), guc);
}
/** Rast dizisi, 53 komalık bölünmeyle; durak Sol (196 Hz). Derece 1 duraktır, 8 sekizlisi. */
const KOMA = [0, 9, 17, 22, 31, 40, 48];
export const perde = (d) => { const i = d - 1, s = Math.floor(i / 7); return 196 * 2 ** (s + KOMA[i - s * 7] / 53); };

/** Ezgi ve pes sesler: sahne → [sahnenin başından vuruş, derece, güç]. Bu film için yazıldı. Daktilo, sayım ve boş sayfada seyrelir; sahne kayarsa bölümü de kayar. */
const supur = (bas, ilk) => Array.from({ length: 7 }, (_, i) => [bas + i * 0.055, ilk + i, 0.155 + i * 0.025]);
const EZGI = {
  // Raf dolar, son ciltle birlikte yukarı süpürme
  acilis: [...supur(3.72, 5), [4.1, 12, 0.72]],
  // Sorun: soru gibi havada kalan söz. Çizimde kaynakların notaları öne çıkar, yanıt dönünce çözülür
  nedir: [[0.5, 13, 0.46], [1, 12, 0.48], [1.5, 11, 0.42], [2.5, 9, 0.44], [3.5, 10, 0.34], [4, 9, 0.4], [5.5, 5, 0.32], [6.5, 6, 0.3], [11.5, 13, 0.4], [12, 12, 0.42], [13.5, 11, 0.4], [14, 10, 0.4]],
  // Soru, cilt, alıntı; günler sayılırken ezgi basamak basamak çıkar, iki tarih iki sesle birlikte gelir
  sure: [[0, 8, 0.5], [1.5, 9, 0.32], [2.25, 10, 0.36], [4, 11, 0.5], [5.5, 10, 0.4], [6, 9, 0.42], [7, 12, 0.56], [9, 13, 0.4], [9.5, 12, 0.36], [10, 11, 0.42], [11, 10, 0.44], [12, 11, 0.32], [12.5, 10, 0.32], [13.75, 9, 0.48], [15, 8, 0.4], [16.75, 8, 0.34], [17.5, 9, 0.38], [18.25, 10, 0.42], [18.75, 11, 0.44], [19, 12, 0.74], [19, 15, 0.6], [20, 13, 0.46], [20.5, 12, 0.42], [21, 11, 0.48], [22, 10, 0.4], [22.5, 9, 0.42], [23.5, 10, 0.36], [24, 11, 0.42], [25, 10, 0.44], [26, 9, 0.38]],
  // Kararlar: aynı söz bir basamak yukarıdan; yaprakların notaları arasına girer
  karar: [[0, 8, 0.46], [1.5, 10, 0.32], [2.25, 11, 0.36], [3, 12, 0.44], [6.5, 13, 0.4], [7, 12, 0.42], [8, 11, 0.42], [9, 10, 0.44], [9.5, 11, 0.34], [10.5, 13, 0.46], [11, 12, 0.42], [12, 10, 0.44], [13, 9, 0.42], [13.5, 10, 0.36], [14, 11, 0.42], [15, 9, 0.44], [16, 8, 0.42], [16.5, 9, 0.34], [17, 10, 0.4], [18, 12, 0.46], [18.5, 11, 0.38], [19, 10, 0.42], [19.5, 9, 0.38]],
  // Taslak, damgalar; boş sayfada susar, sonra çözülür
  uydurma: [[0, 8, 0.46], [1, 10, 0.36], [2, 9, 0.32], [3, 10, 0.36], [3.5, 8, 0.4], [4.5, 9, 0.4], [6, 8, 0.5], [6, 10, 0.5], [6, 12, 0.62], [7.5, 12, 0.36], [8, 11, 0.32], [8.5, 10, 0.4], [9.5, 9, 0.38], [13, 10, 0.4], [13.5, 11, 0.42], [14, 12, 0.5], [15, 11, 0.38]],
  degisim: [[0, 10, 0.44], [1, 9, 0.36], [2.5, 8, 0.4], [3.5, 9, 0.34], [4, 10, 0.38], [5, 9, 0.42], [5.5, 8, 0.36], [6, 10, 0.42], [7.5, 11, 0.36], [8.5, 13, 0.42], [9, 12, 0.44], [10, 11, 0.4], [10.5, 10, 0.38], [11, 9, 0.44], [12, 10, 0.38], [12.5, 11, 0.38]],
  kod: [[0, 8, 0.44], [1.5, 12, 0.34], [2.25, 11, 0.3], [3, 12, 0.34], [4, 10, 0.42], [5, 9, 0.38], [8.5, 13, 0.4], [9, 12, 0.44], [10, 11, 0.38], [10.5, 10, 0.36], [11, 9, 0.44], [12, 8, 0.4]],
  bunlar: [[0, 5, 0.4], [1, 8, 0.36], [1.5, 9, 0.36], [3.25, 10, 0.34], [5, 11, 0.36], [5.5, 10, 0.38], [6, 9, 0.38], [8, 11, 0.36], [10, 12, 0.42], [10.5, 11, 0.38], [11, 10, 0.42], [12, 9, 0.42], [12.5, 10, 0.38]],
  // Raf tamamlanır: açılıştaki söz geri gelir ve durakta biter
  son: [...supur(1.62, 8), [2, 15, 0.74], [2, 12, 0.5], [3, 13, 0.5], [3.5, 12, 0.5], [4, 10, 0.5], [4.5, 9, 0.46], [5.25, 8, 0.7], [5.25, 5, 0.4]],
};
/** Pes ses: kök ve üstüne hafif bir tel, iki vuruşta bir. */
const pes = (kokler, bas = 0) => kokler.flatMap((d, i) => (d === null ? [] : [[bas + i * 2, d, 0.46], [bas + i * 2 + 1, d === -6 ? -2 : 1, 0.29]]));
const PES = {
  acilis: [[1, 1, 0.34], [2, 5, 0.34], [3, 1, 0.38], [4, -6, 0.62]],
  nedir: pes([-3, -2, null, -6, -3, -2, -6]),
  sure: [...pes([-6, -3, -6, -2, -6, -3, -2]), [14, -6, 0.44], [19, -6, 0.7], [19, -2, 0.44], [20, 1, 0.32], [21, -3, 0.44], [22, -2, 0.4], [23, 1, 0.28], [24, -6, 0.48], [25, -2, 0.42]],
  karar: pes([-6, -3, -2, -6, -3, -6, -3, -2, -6, -2]),
  uydurma: [...pes([-6, -3, -2]), [6, -6, 0.56], [8, -3, 0.36], [9.5, -2, 0.4], [13, -3, 0.42], [14, 1, 0.28], [15, -2, 0.42]],
  degisim: pes([-6, -3, -2, -6, -3, -6, -2]),
  kod: pes([-6, -3, -2, -6, -3, -2]),
  bunlar: pes([-6, -3, -6, -2, -3, -2]),
  son: [[0, -2, 0.44], [2, -6, 0.7], [2, -2, 0.44], [3, -3, 0.44], [4, -2, 0.42], [5.25, -6, 0.7]],
};
const duzlestir = (bolum) => Object.entries(bolum).flatMap(([ad, l]) => l.map(([v, d, g]) => [SAHNE[ad].vurus + v, d, g]));

// ---------------------------------------------------------------- efektler (her biri bir örnek dizisi)
const EFEKT = {
  tus(o, no) { const y = zarf(suz(gurultu(0.075, 900 + (no % 9)), "bant", 2300 + ((no * 389) % 900), 0.9), (t) => Math.exp(-t * 330) + 0.28 * Math.exp(-Math.abs(t - 0.046) * 700)); ekle(y, gum(0.06, 330, 205 + ((no * 53) % 50), 95), 0.5); return [tepe(y, 0.15 * o.siddet), 0.12 * Math.sin(no * 2.1)]; },
  tik(o) { const f = 880 * 2 ** (((o.sira ?? 0) / 13) * (7 / 12)), son = o.sira === 13; const y = uret(0.16, (t) => (Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 62) + 0.4 * Math.sin(2 * Math.PI * f * 2.72 * t) * Math.exp(-t * 120)) * Math.min(1, t * 2500)); ekle(y, zarf(suz(gurultu(0.012, 40), "yuksek", 2500), (t) => Math.exp(-t * 500)), 0.3); return [tepe(y, (son ? 0.32 : 0.2) * o.siddet), 0]; },
  otur(o, no) { const y = gum(0.34, 175, 82, 19); ekle(y, uret(0.12, (t) => Math.sin(2 * Math.PI * 410 * t) * Math.exp(-t * 58)), 0.5); ekle(y, zarf(suz(gurultu(0.1, 60 + (no % 7)), "alcak", 1500), (t) => Math.exp(-t * 62)), 1.1); return [tepe(y, 0.3 * o.siddet), 0]; },
  surtunme(o, no) { const r = rasgele(300 + no), y = suz(gurultu(0.52, 200 + no), "bant", (t) => 620 + 1500 * t, 1.3); let tut = 1, h = 1; zarf(y, (t) => { if (r() > 0.9965) h = 0.45 + 0.55 * Math.abs(r()); tut += (h - tut) * 0.004; return Math.sin(Math.PI * Math.min(1, t / 0.52)) ** 1.4 * tut; }); return [tepe(y, 0.15 * o.siddet), 0]; },
  kapak(o) { const y = zarf(suz(gurultu(0.6, 71), "alcak", (t) => 380 + 900 * t), (t) => Math.sin(Math.PI * Math.min(1, t / 0.6)) ** 1.5); ekle(y, gum(0.2, 150, 90, 26), 0.8, 0.36); return [tepe(y, 0.14 * o.siddet), -0.1]; },
  kapan(o) { const y = gum(0.26, 210, 105, 26); ekle(y, zarf(suz(gurultu(0.12, 88), "bant", 1100, 0.7), (t) => Math.exp(-t * 48)), 1.6); return [tepe(y, 0.2 * o.siddet), 0]; },
  sayfa(o, no) { const r = rasgele(500 + no), y = suz(suz(gurultu(0.46, 400 + no), "yuksek", 1500), "bant", (t) => 2600 + 2400 * Math.sin(Math.PI * Math.min(1, t / 0.4)), 0.6); let a = 1, h = 1; zarf(y, (t) => { if (r() > 0.997) h = 0.25 + 0.75 * Math.abs(r()); a += (h - a) * 0.012; const e = Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.05) * 7) + 0.7 * Math.exp(-(((t - 0.31) / 0.022) ** 2)); return e * a; }); return [tepe(y, 0.17 * o.siddet), 0.18 * (no % 2 ? 1 : -1)]; },
  damga(o) { const y = gum(0.46, 240, 66, 12); ekle(y, zarf(suz(gurultu(0.09, 21), "bant", 1500, 0.6), (t) => Math.exp(-t * 75)), 2.4); ekle(y, uret(0.14, (t) => Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t * 42)), 0.6); return [tepe(y, 0.85 * o.siddet), 0]; },
  isaret(o) { return [tepe(zarf(suz(gurultu(0.6, 33), "bant", (t) => 1900 + 900 * t, 2.2), (t) => Math.sin(Math.PI * Math.min(1, t / 0.6)) ** 1.2), 0.075 * o.siddet), 0.2]; },
  bosNota() { const y = kanun(perde(-6), 0.9, 3); ekle(y, kanun(perde(-6) * 2 ** (5 / 53), 0.35, 9), 0.5); return [tepe(y, 0.6), 0]; },
  nota(o) { return [kanun(perde(o.derece), 0.7 * o.siddet + 0.12, 610 + o.derece * 10), 0.12 * ((o.derece - 11) / 4)]; },
};

/** Küçük bir odanın yankısı: sönen gürültü. */
function oda(ctx) { const b = ctx.createBuffer(2, Math.round(1.5 * FS), FS); for (let k = 0; k < 2; k++) b.copyToChannel(tepe(suz(zarf(gurultu(1.5, 1000 + k), (t) => Math.exp(-t * 4.6) * Math.min(1, t * 90)), "alcak", 4200), 1), k); return b; }

/** Tepe tavanı −1,5 dBFS: AAC çözülürken tepe 0,3 dB kadar taşıyor, bitmiş dosya −1 dBFS'yi geçmesin. Kazanç tavana bağlıdır: düzey değişince karışımın dengesi değişmez. */
const TAVAN = 10 ** (-1.5 / 20), YUKSELT = 4.52 * TAVAN;
/** Önden bakan sınırlayıcı: damga gibi ani tepeleri 4 ms önceden kısar, 140 ms'de bırakır; dalga hiç kırpılmaz. */
function sinirlayici(sol, sag, k, tavan) {
  const n = sol.length, on = Math.round(0.004 * FS), g = new Float32Array(n), birak = Math.exp(-1 / (0.14 * FS));
  for (let i = 0; i < n; i++) g[i] = Math.min(1, tavan / (k * Math.max(Math.abs(sol[i]), Math.abs(sag[i]), 1e-9)));
  // Her örnek için önündeki pencerenin en küçük kazancı (tek geçiş, kuyrukla)
  const m = new Float32Array(n), kuy = new Int32Array(n); let a = 0, z = 0;
  for (let i = n - 1; i >= 0; i--) { while (z > a && g[kuy[z - 1]] >= g[i]) z--; kuy[z++] = i; while (kuy[a] > i + on) a++; m[i] = g[kuy[a]]; }
  let d = 1; for (let i = 0; i < n; i++) { d = Math.min(m[i], 1 - (1 - d) * birak); m[i] = d; }
  // Kısılma basamak olmasın: pencere boyunca ortalama; sonuç yine tavanı aşmaz çünkü her değer önündeki en küçükten büyük değildir.
  let t = 0; const o = new Float32Array(n); for (let i = 0; i < n; i++) { t += m[i] - (i >= on ? m[i - on] : 0); o[i] = i >= on ? t / on : m[i]; }
  for (let i = 0; i < n; i++) { const q = k * Math.min(o[i], g[i]); sol[i] *= q; sag[i] *= q; }
}

/** Bütün sesi karıştırır, tepeyi sınırlar, başı ve sonu yumuşatır. */
export async function karistir(olaylar, sure, kazanc = { muzik: 1, efekt: 1 }) {
  const n = Math.round(sure * FS), ctx = new OfflineAudioContext(2, n, FS), cikis = ctx.createGain(); cikis.connect(ctx.destination);
  const yol = (kuru, yas) => { const g = ctx.createGain(), k = ctx.createGain(), y = ctx.createGain(), c = ctx.createConvolver(); c.normalize = true; c.buffer = oda(ctx); k.gain.value = kuru; y.gain.value = yas; g.connect(k).connect(cikis); g.connect(c).connect(y).connect(cikis); return g; };
  const muzik = yol(0.37 * kazanc.muzik, 0.32 * kazanc.muzik), efekt = yol(0.95 * kazanc.efekt, 0.16 * kazanc.efekt);
  const cal = (y, t, pan, hat, guc = 1) => { if (t >= sure) return; const b = ctx.createBuffer(1, y.length, FS); b.copyToChannel(y, 0); const s = ctx.createBufferSource(), p = ctx.createStereoPanner(), g = ctx.createGain(); s.buffer = b; p.pan.value = pan; g.gain.value = guc; s.connect(g).connect(p).connect(hat); s.start(Math.max(0, t)); };
  duzlestir(EZGI).forEach(([v, d, g], i) => cal(kanun(perde(d), g, 1 + i * 7), v * VURUS, 0.22 * ((d - 10) / 6), muzik, 0.9));
  duzlestir(PES).forEach(([v, d, g], i) => cal(kanun(perde(d), g, 4001 + i * 7), v * VURUS, -0.18, muzik, 0.85));
  olaylar.forEach((o, i) => { const e = EFEKT[o.tur]; if (!e) throw new Error("efekti yok: " + o.tur); const [y, pan] = e(o, i); cal(y, o.t, pan, /ota/.test(o.tur) ? muzik : efekt); });
  const s = await ctx.startRendering(), sol = s.getChannelData(0), sag = s.getChannelData(1);
  sinirlayici(sol, sag, YUKSELT, TAVAN);
  const bas = 0.02 * FS, son = 1.35 * FS;
  for (let i = 0; i < n; i++) { const z = Math.min(1, i / bas) * Math.sin((Math.PI / 2) * Math.min(1, (n - 1 - i) / son)); sol[i] *= z; sag[i] *= z; }
  return s;
}

/** Ölçüm: tepe (dBFS), kırpılan örnek sayısı, yaklaşık gürlük (BS.1770 K ağırlığı, kapılı), kanal ayrımı. */
export function olc(sol, sag, fs) {
  let t = 0, kirpik = 0, fark = 0; for (let i = 0; i < sol.length; i++) { const a = Math.abs(sol[i]), b = Math.abs(sag[i]); t = Math.max(t, a, b); if (a >= 0.9999 || b >= 0.9999) kirpik++; fark = Math.max(fark, Math.abs(sol[i] - sag[i])); }
  const k = [sol, sag].map((x) => { const y = suz(x, "yuksek", 38, 0.5), u = suz(x, "yuksek", 1500, 0.707); return y.map((v, i) => v + 0.585 * u[i]); }), p = [], b = Math.round(0.4 * fs);
  for (let i = 0; i + b <= sol.length; i += b / 4) { let e = 0; for (let j = 0; j < b; j++) e += k[0][i + j] ** 2 + k[1][i + j] ** 2; p.push(e / b); }
  const L = (e) => -0.691 + 10 * Math.log10(e), ort = (a) => a.reduce((x, y) => x + y, 0) / a.length, i1 = p.filter((e) => L(e) > -70), i2 = i1.filter((e) => L(e) > L(ort(i1)) - 10);
  return { tepeDb: +(20 * Math.log10(t)).toFixed(2), kirpilan: kirpik, lufs: i2.length ? +L(ort(i2)).toFixed(1) : null, kanalFarki: +fark.toFixed(3) };
}
