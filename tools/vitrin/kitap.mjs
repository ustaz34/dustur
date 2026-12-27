// Cildin üç boyutu: düşey eksende dönen şeritler. Dönen her düzlem ince düşey dilimlere bölünür; düşey eksende dönüşte her dilim kendi derinliğinde
// yalnız büyür ya da küçülür, bu yüzden dilimleme perspektifin kendisidir, yaklaştırması değil. Kıvrılan yaprak da aynı yolla çizilir: açı dilim dilim değişir.
import { BOY, EN } from "./cizelge.mjs";

const UZAKLIK = 4200, GOZ_X = EN / 2, GOZ_Y = BOY / 2;
const yansit = (x, y, z) => { const k = UZAKLIK / (UZAKLIK + z); return [GOZ_X + (x - GOZ_X) * k, GOZ_Y + (y - GOZ_Y) * k]; };

/** Işık kâğıdın boyunca (u) hesaplanıp dokuya işlenir; dilim dilim saydam boya sürülseydi dilimlerin bindiği yerler çizgi çizgi görünürdü. */
const yuzeyler = [null, null];
function isikli(sira, doku, renk, golge, alfa, ters) {
  const w = doku?.width ?? 64, h = doku?.height ?? 4; let y = yuzeyler[sira];
  if (!y || y.width !== w || y.height !== h) y = yuzeyler[sira] = new OffscreenCanvas(w, h);
  const c = y.getContext("2d"); c.globalAlpha = 1;
  if (doku) { c.clearRect(0, 0, w, h); c.drawImage(doku, 0, 0); } else { c.fillStyle = renk; c.fillRect(0, 0, w, h); }
  const g = c.createLinearGradient(0, 0, w, 0), [r, ye, m] = [1, 3, 5].map((i) => parseInt(golge.slice(i, i + 2), 16)), n = alfa.length;
  alfa.forEach((a, i) => { const o = (i + 0.5) / n; g.addColorStop(ters ? 1 - o : o, `rgba(${r},${ye},${m},${a.toFixed(4)})`); });
  c.fillStyle = g; c.globalCompositeOperation = "source-atop"; c.fillRect(0, 0, w, h); c.globalCompositeOperation = "source-over"; return y;
}

/**
 * Menteşeden (`hx`) başlayan bir şerit. `aci(u)`: menteşeden uca u∈[0,1] için yön; 0 sağa, π/2 izleyiciye, π sola.
 * `on`: sağa bakarken görünen yüzün dokusu, `arka`: sola devrilince görünen yüz. Doku yoksa `renk` ile boyanır.
 */
export function serit(ctx, { hx, ust, yuk, en, aci, on, arka, renk = "#fff", golge = "#1F1A5C", koyuluk = 0.3, dilim = 110 }) {
  const n = dilim, X = new Float64Array(n + 1), Z = new Float64Array(n + 1), A = new Float64Array(n);
  X[0] = hx;
  for (let i = 0; i < n; i++) { A[i] = aci((i + 0.5) / n); X[i + 1] = X[i] + (Math.cos(A[i]) * en) / n; Z[i + 1] = Z[i] - (Math.sin(A[i]) * en) / n; }
  const alfa = Array.from({ length: 24 }, (_, i) => koyuluk * Math.abs(Math.sin(A[Math.floor(((i + 0.5) / 24) * n)])) ** 1.3), saga = A.some((a) => Math.cos(a) >= 0), sola = A.some((a) => Math.cos(a) < 0);
  const onYuz = saga ? isikli(0, on, renk, golge, alfa, false) : null, arkaYuz = sola ? isikli(1, arka, renk, golge, alfa, true) : null;
  const ustler = [], altlar = [];
  for (let i = 0; i <= n; i++) { ustler.push(yansit(X[i], ust, Z[i])); altlar.push(yansit(X[i], ust + yuk, Z[i])); }
  ctx.save();
  ctx.beginPath();
  ustler.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = n; i >= 0; i--) ctx.lineTo(altlar[i][0], altlar[i][1]);
  ctx.closePath();
  // Dar açıda şerit bir çizgiye iner; dilimler taşmasın diye dış çizgisiyle kırpılır.
  ctx.clip();
  for (let i = 0; i < n; i++) {
    const [xa, ya] = ustler[i], [xb, yb] = ustler[i + 1], sol = Math.min(xa, xb), g = Math.abs(xb - xa) + 0.7;
    const y0 = Math.min(ya, yb), y1 = Math.max(altlar[i][1], altlar[i + 1][1]);
    const one = Math.cos(A[i]) >= 0, yuz = one ? onYuz : arkaYuz, w = yuz.width / n;
    ctx.drawImage(yuz, (one ? i : n - 1 - i) * w, 0, w, yuz.height, sol - 0.35, y0, g, y1 - y0);
  }
  ctx.restore();
}

/** Çevrilen yaprağın kıvrımı: el önce ucu kaldırır (uç önde), inerken uç geride kalır. */
export const kivrim = (a, guc = 0.85) => { const b = guc * Math.sin(2 * a); return (u) => Math.min(Math.PI, Math.max(0, a + b * (u - 0.3))); };

/** Üst üste duran yaprakların çizim sırası: sağda açısı küçük olan alttadır, solda büyük olan. */
export const sirala = (yapraklar) => [...yapraklar.filter((y) => y.a <= Math.PI / 2).sort((p, q) => p.a - q.a || q.kat - p.kat), ...yapraklar.filter((y) => y.a > Math.PI / 2).sort((p, q) => q.a - p.a || p.kat - q.kat)];
