// Tanıtım filminin görüntüsü: `ciz(ctx, t)`. Yalnız zamana bağlıdır; aynı `t` her çağrıda aynı kareyi verir (rastgelelik yok, birikmiş durum yok).
// Yer 1920×1080 birimdir; tuvalin ölçeği dönüşümden okunur. Zamanın tamamı `cizelge.mjs`tedir.
import { ACILAN, BOY, CIKIS, CILTLER, EN, GUNLER, HAREKET, ilerleme, KAMERA, KARARLAR, KAYNAKLAR, LISTE, SURE, YAPRAKLAR, YAZI } from "./cizelge.mjs";
import { kivrim, serit, sirala } from "./kitap.mjs";

const RENK = { gece: "#1F1A5C", bez: "#4A42B8", bezAcik: "#463EAE", bezKoyu: "#2B2578", yaldiz: "#F6CB52", pembe: "#F49DB4", murekkep: "#2B2578", beyaz: "#FFFFFF" };
const BASLIK = '"Big Shoulders"', METIN = '"Instrument Sans"';

const kar = (a, b, p) => a + (b - a) * p;
const sinirla = (p) => Math.min(1, Math.max(0, p));
const il = ilerleme;

// ---------------------------------------------------------------- raf (logonun ölçüleri; birim: logonun kendi birimi)
const RAF = {}; // harf → { x, en, no, madde }
{ let x = 0; for (const [c, no, en, madde] of [["D", "5237", 132], ["Ü", "6098", 140, "m. 344"], ["S", "6102", 124], ["T", "6502", 118, "m. 48"], ["U", "6698", 134, "m. 10"], ["R", "4857", 130]]) { RAF[c] = { x, en, no, madde }; x += en + 4; } }
const RAF_EN = RAF.R.x + RAF.R.en, TABAN = 318, CIKINTI = 62;
const merkez = (c) => RAF[c].x + RAF[c].en / 2;

/** Kameranın durakları: raf biriminde bakılan nokta, büyütme, rafın çizgisi yanlara uzuyor mu (`uzan`), yanda adsız ciltler var mı (`komsu`). */
const on = (c) => ({ x: merkez(c), y: 99, oom: 2.3, uzan: 1, komsu: 1 });
const HAYALET = { x: RAF_EN + 6, en: 132 };
const KADRAJ = {
  genel: { x: RAF_EN / 2, y: 254.7, oom: 1.9, uzan: 0, komsu: 0 }, sorun: { x: HAYALET.x + HAYALET.en / 2 - 126, y: 99, oom: 2.3, uzan: 1, komsu: 0 }, cizim: { x: RAF_EN / 2 + 216, y: 163, oom: 0.74, uzan: 0, komsu: 0 },
  T: on("T"), S: on("S"), Ü: on("Ü"), U: on("U"), liste: { x: RAF_EN / 2, y: 7, oom: 2, uzan: 1, komsu: 1 },
};
export function kamera(t) {
  let k = KADRAJ.genel;
  for (const [ad, hedef] of KAMERA) { const p = il(ad, t), h = KADRAJ[hedef]; if (p > 0) k = { x: kar(k.x, h.x, p), y: kar(k.y, h.y, p), oom: k.oom * (h.oom / k.oom) ** p, uzan: kar(k.uzan, h.uzan, p), komsu: kar(k.komsu, h.komsu, p) }; }
  return k;
}

// ---------------------------------------------------------------- yazı yardımcıları
function yaziTipi(ctx, aile, boy, kalin = 700, aralik = 0) { ctx.font = `${kalin} ${boy}px ${aile}`; ctx.letterSpacing = aralik + "px"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fontKerning = "normal"; ctx.textRendering = "geometricPrecision"; }
/** Harfin mürekkebini ortalar (ilerleme kutusunu değil), logodaki gibi. */
function ortala(ctx, s, boy, cx, y, renk, aralik = 0) {
  yaziTipi(ctx, BASLIK, boy, 700, aralik);
  const m = ctx.measureText(s); ctx.fillStyle = renk;
  ctx.fillText(s, cx - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, y);
}
function yaz(ctx, s, x, y, aile, boy, renk, kalin = 700) { yaziTipi(ctx, aile, boy, kalin); ctx.fillStyle = renk; ctx.fillText(s, x, y); return ctx.measureText(s).width; }
const saydam = (ctx, a, is) => { const e = ctx.globalAlpha; ctx.globalAlpha = e * sinirla(a); is(); ctx.globalAlpha = e; };
/** Sözcükleri `en` genişliğine sarar; [{ s, x, satir, i }] döner. */
function sar(ctx, metin, en) {
  const bosluk = ctx.measureText(" ").width, c = []; let x = 0, satir = 0;
  metin.split(" ").forEach((s, i) => { const w = ctx.measureText(s).width; if (x > 0 && x + w > en) { x = 0; satir++; } c.push({ s, x, w, satir, i }); x += w + bosluk; });
  return c;
}

// ---------------------------------------------------------------- cilt sırtı
/** Çekilen cildin sırtında, o anda açılan madde yazar: U iki sahnede açık kalır, önce m. 9, sonra m. 10. */
const sirtMaddesi = (c, t) => (c === "U" && t < HAREKET["U.cevir"].bas ? "m. 9" : RAF[c].madde);
/** Sırtı çizer: sol kenar 0, tepe `CIKINTI·(1−q)`, taban `TABAN`. `q`: raftan çıkma (0–1), `pembe`: tepeden inen renk (0–1). */
function sirt(ctx, c, q, pembe, madde = RAF[c].madde) {
  // Ü'nün noktaları raftayken üst kuşağa değmesin: harf biraz küçük ve aşağıda durur, cilt kalkınca logodaki boyuna gelir.
  const { en, no } = RAF[c], ust = CIKINTI * (1 - q), b = en * 0.035, nokta = c === "Ü" ? 1 - q : 0, harf = ust + 178 + 18 * q + 5 * nokta, sayi = ust + 222 + 18 * q;
  const govde = (zemin, yazi) => {
    ctx.fillStyle = zemin; ctx.beginPath(); ctx.moveTo(0, TABAN); ctx.lineTo(0, ust + b); ctx.quadraticCurveTo(en / 2, ust - b, en, ust + b); ctx.lineTo(en, TABAN); ctx.closePath(); ctx.fill();
    ctx.fillStyle = yazi; ctx.fillRect(0, ust + 16, en, 3); ctx.fillRect(0, TABAN - 19, en, 3);
    ortala(ctx, c, 176 - 10 * nokta, en / 2, harf, yazi); ortala(ctx, no, 34, en / 2, sayi, yazi, 1.2);
    if (madde && q > 0) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, en, TABAN - 21); ctx.clip(); saydam(ctx, (q - 0.45) / 0.45, () => ortala(ctx, madde, madde.length > 5 ? 34 : 38, en / 2, sayi + 40, yazi, 1)); ctx.restore(); }
  };
  if (pembe < 1) govde(RENK.bez, RENK.yaldiz);
  if (pembe > 0) { ctx.save(); ctx.beginPath(); ctx.rect(-2, ust - 8, en + 4, pembe * (TABAN - ust + 10)); ctx.clip(); govde(RENK.pembe, RENK.murekkep); ctx.restore(); }
}

const iner = (p) => sinirla((1 - p) * 1.1 - 0.1);
/** Damga değince cilt aşağı itilir ve kısacık titrer (piksel). */
const sarsinti = (t) => ["Ü.var", "Ü.yok"].reduce((n, ad) => { const s = t - HAREKET[ad].son; return s >= 0 && s < 0.4 ? n + 10 * Math.exp(-15 * s) * Math.cos(46 * s) : n; }, 0);
/** Cildin o andaki hâli: raftan çıkma, öne gelme, açılma. */
function hal(c, t) {
  if (!HAREKET[`${c}.cek`]) return { q: 0, on: 0, ac: 0, don: 0, pembe: 0 };
  const cek = il(`${c}.cek`, t), otur = il(`${c}.otur`, t), git = il(`${c}.git`, t), kapat = il(`${c}.kapat`, t);
  let q = cek * (1 - otur), pembe = sinirla(cek * 1.15) * iner(otur); // yerine otururken sekse de pembe geri gelmez
  if (c === "Ü") { const s = il("son.cek", t); const ilk = 1 - il("kur.Ü", t); q = Math.max(q, s, ilk); pembe = Math.max(pembe, sinirla(s * 1.15), iner(1 - ilk)); } // film logoyla başlar ve logoyla biter
  return { q, pembe, on: il(`${c}.gel`, t) * (1 - git), don: il(`${c}.don`, t) * (1 - git), ac: 1 - kapat };
}

/** Rafın iki yanında adsız ciltler: yalnız yakın görünümde, soluk. Logoda yoktur. */
const KOMSU = [];
{ let sol = -6, sag = RAF_EN + 6; for (let i = 0; i < 9; i++) { const e = 84 + ((i * 53) % 47), y = 62 + ((i * 29) % 41); sol -= e; KOMSU.push([sol, e, y]); sol -= 4; const e2 = 88 + ((i * 41 + 13) % 49), y2 = 60 + ((i * 37 + 11) % 43); KOMSU.push([sag, e2, y2]); sag += e2 + 4; } }

function rafCiz(ctx, t, k) {
  ctx.save();
  ctx.translate(EN / 2, BOY / 2); ctx.scale(k.oom, k.oom); ctx.translate(-k.x, -k.y);
  if (k.komsu > 0) saydam(ctx, k.komsu * 0.62, () => { for (const [x, e, y] of KOMSU) { ctx.fillStyle = RENK.bezKoyu; const b = e * 0.035; ctx.beginPath(); ctx.moveTo(x, TABAN); ctx.lineTo(x, y + b); ctx.quadraticCurveTo(x + e / 2, y - b, x + e, y + b); ctx.lineTo(x + e, TABAN); ctx.fill(); ctx.fillStyle = RENK.bezAcik; ctx.fillRect(x, y + 16, e, 3); ctx.fillRect(x, TABAN - 19, e, 3); } });
  const uzan = k.uzan * 900; ctx.fillStyle = RENK.yaldiz; ctx.fillRect(-uzan, TABAN + 4, RAF_EN + 2 * uzan, 6);
  hayaletCiz(ctx, t);
  CILTLER.forEach((c, i) => {
    const h = hal(c, t); if (h.on > 0) return;
    ctx.save(); ctx.translate(RAF[c].x, 0);
    const l = LISTE.find((a) => a[1] === c), kalk = l ? il(`liste.${l[0]}`, t) * (1 - il(`liste.${l[0]}.in`, t)) : 0; if (kalk > 0) ctx.translate(0, -36 * kalk);
    if (c !== "Ü") ctx.translate(0, -(18 + 3 * i) * il(`kalk.${c}`, t) * (1 - il(`kur.${c}`, t)));
    // Yanındaki cilt çekilirken sürtünmeyle azıcık kalkar, sonra yerine düşer.
    for (const [d, b] of [[-1, i + 1], [1, i - 1]]) { const kom = CILTLER[b]; if (kom && HAREKET[`${kom}.cek`]) { const x = HAREKET[`${kom}.cek`], p = (t - x.bas) / (x.son - x.bas); if (p > 0 && p < 1) ctx.translate(0, -4.5 * Math.sin(Math.PI * Math.min(1, p / 0.8)) ** 2); const s = t - (HAREKET[`${kom}.otur`].bas + (HAREKET[`${kom}.otur`].son - HAREKET[`${kom}.otur`].bas) * 0.66); if (s > 0 && s < 0.4) ctx.translate(-d * -1.6 * Math.exp(-11 * s) * Math.sin(38 * s), 0); } }
    sirt(ctx, c, h.q, Math.max(h.pembe, sinirla(kalk * 1.1 - 0.1)), sirtMaddesi(c, t));
    ctx.restore();
  });
  ctx.restore();
}
/** Olmayan cilt: rafta gerçekmiş gibi durur, ama yalnız kesik çizgidir. */
function hayaletCiz(ctx, t) {
  const p = il("hayalet.in", t), c = il("hayalet.cik", t); if (p <= 0 || c >= 1) return;
  const { x, en } = HAYALET, b = en * 0.035, ust = CIKINTI;
  ctx.save(); ctx.translate(x, -70 * (1 - p) - 26 * c);
  saydam(ctx, sinirla(p * 3) * (1 - c), () => {
    ctx.beginPath(); ctx.moveTo(1, TABAN - 1); ctx.lineTo(1, ust + b); ctx.quadraticCurveTo(en / 2, ust - b, en - 1, ust + b); ctx.lineTo(en - 1, TABAN - 1); ctx.closePath();
    ctx.fillStyle = RENK.bez; saydam(ctx, 0.22, () => ctx.fill());
    ctx.strokeStyle = RENK.beyaz; ctx.lineWidth = 2.6; ctx.setLineDash([9, 6]); ctx.stroke();
    ctx.beginPath(); for (const y of [ust + 17.5, TABAN - 17.5]) { ctx.moveTo(4, y); ctx.lineTo(en - 4, y); } ctx.stroke(); ctx.setLineDash([]);
  });
  ctx.restore();
}

// ---------------------------------------------------------------- sayfalar (800×880, sol üst köşe 0,0)
const SW = 800, SH = 880, PAY = 16;
/** Okunmayan satırlar: metin uydurulmaz, yalnız sayfanın dokusu gösterilir. */
function griSatir(ctx, x, y, en, adet, tohum, adim = 42) {
  ctx.fillStyle = RENK.murekkep;
  saydam(ctx, 0.13, () => { for (let i = 0; i < adet; i++) { const s = (tohum * 31 + i * 17) % 23, son = i % 5 === 4; ctx.fillRect(x, y + i * adim, en * (son ? 0.38 + s / 60 : 0.93 + s / 330), 13); } });
}
const HAFTA = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
/** Aralık 2026'nın ilk üç haftası (1 Aralık salı). `ilk`: birinci gün sayılan tarih. */
function takvim(ctx, t, ilk) {
  const X = 70, Y = 262, W = 94, H = 76;
  HAFTA.forEach((g, i) => yaz(ctx, g, X + i * W + 11, Y - 15, METIN, 35, RENK.murekkep, 400));
  const sayilan = GUNLER.filter((g) => t >= g).length;
  for (let gun = 1; gun <= 20; gun++) {
    const s = gun % 7, hafta = Math.floor(gun / 7), x = X + s * W, y = Y + hafta * H, sira = gun - ilk;
    if (sira >= 0 && sira < sayilan) {
      const p = sinirla((t - GUNLER[sira]) / 0.12), son = sira === 13;
      ctx.fillStyle = son ? RENK.murekkep : RENK.yaldiz; const b = son ? kar(1.18, 1, p) : kar(0.7, 1, p), g = (W - 4) * b, u = (H - 4) * b;
      ctx.fillRect(x + (W - 4 - g) / 2, y + (H - 4 - u) / 2, g, u);
      gunYaz(ctx, gun, x, y, W, H, son ? RENK.yaldiz : RENK.murekkep, 1);
    } else gunYaz(ctx, gun, x, y, W, H, RENK.murekkep, gun <= 15 ? 0.75 : 0.28);
    if (gun === 1 && ilk === 2) { ctx.strokeStyle = RENK.murekkep; ctx.lineWidth = 3; ctx.setLineDash([9, 7]); ctx.strokeRect(x + 2, y + 2, W - 8, H - 8); ctx.setLineDash([]); }
  }
  return sayilan;
}
function gunYaz(ctx, gun, x, y, W, H, renk, alfa) { yaziTipi(ctx, METIN, 44); const w = ctx.measureText(String(gun)).width; saydam(ctx, alfa, () => { ctx.fillStyle = renk; ctx.fillText(String(gun), x + (W - 4 - w) / 2, y + H / 2 + 14); }); }
function okuma(ctx, t, ad, ilk, tarihAd) {
  const [b, a] = YAZI[ad].metin.split("\n"), [tarih, gun] = YAZI[tarihAd].metin.split("\n");
  yaz(ctx, b, 70, 104, BASLIK, 100, RENK.murekkep); yaz(ctx, a, 72, 172, METIN, 50, RENK.murekkep);
  const n = takvim(ctx, t, ilk), p = il("T.tarih", t);
  if (p < 1 && n > 0) saydam(ctx, 1 - p * 2, () => yaz(ctx, `${n}. gün`, 70, 624, BASLIK, 118, RENK.murekkep));
  if (p > 0) saydam(ctx, p, () => { ctx.save(); ctx.translate(70, 624); const s = kar(1.1, 1, p); ctx.scale(s, s); yaz(ctx, tarih, 0, 0, BASLIK, 118, RENK.murekkep); yaz(ctx, gun, 2, 76, METIN, 62, RENK.murekkep); ctx.restore(); });
}
/** Damga: hızla iner, değdiği karede tam boydadır. */
function damga(ctx, t, ad, x, y, w, h, renk, egim) {
  const p = il(ad, t); if (p <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(egim); const s = kar(1.9, 1, p); ctx.scale(s, s);
  saydam(ctx, p < 1 ? 0.25 + 0.6 * p : 1, () => {
    ctx.fillStyle = renk; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = RENK.murekkep; ctx.lineWidth = 6; ctx.strokeRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28);
    ortala(ctx, YAZI[ad.split(".")[1]].metin, h * 0.76, 0, h * 0.272, RENK.murekkep, 3);
  });
  ctx.restore();
}
const satirlar = (ctx, t) => ["m10", "m7", "m12"].forEach((ad, i) => {
  const p = il(`U.${ad}`, t); if (p <= 0) return;
  const [no, s] = YAZI[ad].metin.split("\n"), y = 158 + i * 116;
  saydam(ctx, p, () => { ctx.save(); ctx.translate(kar(26, 0, p), 0); yaz(ctx, no, 44, y, BASLIK, 72, RENK.murekkep); yaz(ctx, s, 276, y, METIN, 35, RENK.murekkep); ctx.fillStyle = RENK.murekkep; saydam(ctx, 0.2, () => ctx.fillRect(44, y + 26, 700 * p, 2)); ctx.restore(); });
});

/** Sayfaya sonradan gelen yazı: çizelgedeki `gir`–`tam` arasında belirir. */
const gelen = (ctx, t, ad, is) => { const y = YAZI[ad], p = sinirla((t - y.gir) / (y.tam - y.gir)); if (p > 0) saydam(ctx, p, is); };

const SAYFA = {
  gri: (ctx) => griSatir(ctx, 70, 90, 660, 19, 3),
  griSol: (ctx) => griSatir(ctx, 70, 90, 660, 19, 8),
  "T.baslik": (ctx) => { yaz(ctx, YAZI.alintiBasligi.metin, 66, 232, BASLIK, 200, RENK.murekkep); griSatir(ctx, 72, 316, 650, 13, 5); },
  "T.alinti": (ctx, t) => {
    yaziTipi(ctx, METIN, 55, 400); const c = sar(ctx, YAZI.alinti.metin, 664), v = il("T.vurgu", t), X = 66, Y = 112, S = 76;
    if (v > 0) { // «on dört gün»ün altı boyanır: sayım buradan başlar
      const s = c.filter((a) => a.i >= 1 && a.i <= 3), ayni = s.filter((a) => a.satir === s[0].satir), bas = ayni[0].x - 8, son = ayni.at(-1).x + ayni.at(-1).w + 8;
      if (ayni.length !== 3) throw new Error("«on dört gün» satır sonunda bölündü");
      ctx.fillStyle = RENK.yaldiz; ctx.fillRect(X + bas, Y + s[0].satir * S - 47, (son - bas) * v, 62);
    }
    ctx.fillStyle = RENK.murekkep; for (const a of c) ctx.fillText(a.s, X + a.x, Y + a.satir * S);
    griSatir(ctx, 66, Y + (c.at(-1).satir + 1) * S, 660, 8, 11);
  },
  "T.erken": (ctx, t) => okuma(ctx, t, "erken", 1, "tarihErken"),
  "T.gec": (ctx, t) => okuma(ctx, t, "gec", 2, "tarihGec"),
  "Ü.344": (ctx, t) => { yaz(ctx, YAZI.madde344.metin, 66, 232, BASLIK, 200, RENK.murekkep); griSatir(ctx, 70, 300, 650, 14, 6); damga(ctx, t, "Ü.var", 470, 520, 400, 250, RENK.yaldiz, -0.12); },
  "Ü.649": (ctx) => { griSatir(ctx, 70, 90, 650, 5, 9); yaz(ctx, YAZI.madde649.metin, 66, 450, BASLIK, 200, RENK.murekkep); griSatir(ctx, 70, 510, 650, 3, 4); ctx.fillStyle = RENK.murekkep; ctx.fillRect(70, 664, 170, 5); },
  "Ü.999": (ctx, t) => {
    yaziTipi(ctx, BASLIK, 200); ctx.fillStyle = RENK.murekkep; saydam(ctx, 0.14, () => ctx.fillText(YAZI.madde999.metin, 66, 232)); ctx.strokeStyle = RENK.murekkep; ctx.lineWidth = 4; ctx.setLineDash([12, 8]); saydam(ctx, 0.75, () => ctx.strokeText(YAZI.madde999.metin, 66, 232)); ctx.setLineDash([]);
    damga(ctx, t, "Ü.yok", 400, 430, 440, 264, RENK.pembe, 0.09);
    const s = YAZI.sonMadde, p = sinirla((t - s.gir) / (s.tam - s.gir)); if (p > 0) saydam(ctx, p, () => yaz(ctx, s.metin, 70, 690, METIN, 52, RENK.murekkep));
  },
  "U.baslik": (ctx) => griSatir(ctx, 70, 90, 660, 19, 8),
  "U.degisim": (ctx, t) => {
    const p = il("U.kurdele", t), w = 46, x = 700, b = 190 * p; if (p > 0) { ctx.fillStyle = RENK.yaldiz; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + w, 0); ctx.lineTo(x + w, b); ctx.lineTo(x + w / 2, b - 18 * p); ctx.lineTo(x, b); ctx.fill(); }
    yaz(ctx, YAZI.kanun9.metin, 45, 64, METIN, 33, RENK.murekkep, 400);
    yaz(ctx, YAZI.madde9.metin, 44, 188, BASLIK, 124, RENK.murekkep);
    gelen(ctx, t, "degisim", () => YAZI.degisim.metin.split("\n").forEach((s, i) => yaz(ctx, s, 46, 254 + i * 49, METIN, 39, RENK.murekkep)));
    gelen(ctx, t, "yururluk", () => { yaziTipi(ctx, METIN, 39); const w = ctx.measureText(YAZI.yururluk.metin).width; ctx.fillStyle = RENK.yaldiz; ctx.fillRect(34, 340, w + 24, 58); yaz(ctx, YAZI.yururluk.metin, 46, 383, METIN, 39, RENK.murekkep); });
  },
  "U.maddeler": (ctx, t) => { gelen(ctx, t, "kanun6698", () => yaz(ctx, YAZI.kanun6698.metin, 45, 64, METIN, 33, RENK.murekkep, 400)); satirlar(ctx, t); },
};
const DURGUN = new Set(["gri", "griSol", "U.baslik", "T.baslik", "Ü.649"]);

function sayfaZemini(ctx, sol) {
  ctx.fillStyle = RENK.beyaz; ctx.fillRect(0, 0, SW, SH);
  const g = sol ? ctx.createLinearGradient(SW, 0, SW - 90, 0) : ctx.createLinearGradient(0, 0, 90, 0); // cildin ortasına doğru hafif gölge
  g.addColorStop(0, "rgba(43,37,120,0.30)"); g.addColorStop(0.35, "rgba(43,37,120,0.10)"); g.addColorStop(1, "rgba(43,37,120,0)");
  ctx.fillStyle = g; ctx.fillRect(sol ? SW - 90 : 0, 0, 90, SH);
}
function sayfaCiz(ctx, ad, t, sol) { ctx.save(); sayfaZemini(ctx, sol); ctx.beginPath(); ctx.rect(0, 0, SW, SH); ctx.clip(); SAYFA[ad](ctx, t); ctx.restore(); }

const dokular = new Map();
/** Dönen yüzün dokusu. Durgun sayfalar bir kez, ötekiler her karede çizilir; önbellek yalnız hız içindir, sonucu değiştirmez. */
function doku(anahtar, w, h, olcek, cizim, durgun) {
  const W = Math.max(1, Math.round(w * olcek)), H = Math.max(1, Math.round(h * olcek)), k = `${anahtar}|${W}x${H}`;
  let d = dokular.get(k);
  if (d && durgun) return d;
  if (!d) { if (dokular.size > 40) dokular.clear(); d = new OffscreenCanvas(W, H); dokular.set(k, d); }
  const c = d.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.scale(W / w, H / h); cizim(c); return d;
}
const sayfaDoku = (ad, t, sol, olcek) => doku(ad + (sol ? "<" : ">"), SW, SH, olcek, (c) => sayfaCiz(c, ad, t, sol), DURGUN.has(ad));

// ---------------------------------------------------------------- açık cilt
/** Her cildin öndeki yeri: açıkken orta çizgi `x`, sayfanın üst kenarı `ust`, ölçek; ve hangi yaprakta ne yazdığı. */
const UST = 318;
const ONDE = {
  T: (t) => { const c = il("T.cevir", t); return { x: kar(896, 960, c), ust: UST, olcek: kar(1.1, 1, c), sag: t < HAREKET["T.cevir"].bas ? "T.alinti" : "T.gec", ilk: "T.baslik", cevrilen: t >= HAREKET["T.cevir"].bas ? [{ p: c, on: "T.alinti", arka: "T.erken" }] : [] }; },
  Ü: (t) => ({ x: 960, ust: UST, olcek: 1, sag: t < HAREKET["Ü.hizli0"].bas ? "Ü.344" : "Ü.999", ilk: "griSol", cevrilen: t >= HAREKET["Ü.hizli0"].bas ? YAPRAKLAR.map((ad, i) => ({ p: il(ad, t), on: i === 0 ? "Ü.344" : "gri", arka: i === YAPRAKLAR.length - 1 ? "Ü.649" : "griSol" })) : [] }),
  U: (t) => ({ x: 420, ust: UST + 14, olcek: 1.66, sag: t < HAREKET["U.cevir"].bas ? "U.degisim" : "U.maddeler", ilk: "U.baslik", cevrilen: t >= HAREKET["U.cevir"].bas ? [{ p: il("U.cevir", t), on: "U.degisim", arka: "griSol" }] : [] }),
};

function kapakYuzu(c, w, h) {
  return (x) => { x.fillStyle = RENK.pembe; x.fillRect(0, 0, w, h); x.fillStyle = RENK.murekkep; x.fillRect(0, h * 0.045, w, h * 0.011); x.fillRect(0, h * 0.944, w, h * 0.011); ortala(x, c, h * 0.56, w / 2, h * 0.63, RENK.murekkep); ortala(x, RAF[c].no, h * 0.115, w / 2, h * 0.79, RENK.murekkep, 4); };
}

function ciltCiz(ctx, c, t, k, olcek) {
  const h = hal(c, t); if (h.on <= 0) return;
  const o = ONDE[c](t), r = RAF[c], ustRaf = (CIKINTI * (1 - h.q) - k.y) * k.oom + BOY / 2, yukRaf = (TABAN - CIKINTI * (1 - h.q)) * k.oom, enRaf = r.en * k.oom, menRaf = (r.x + r.en - k.x) * k.oom + EN / 2;
  const kapak = il(`${c}.kapak`, t) * h.ac, wOn = SW * o.olcek, p = h.on;
  const yuk = kar(yukRaf, (SH + 2 * PAY) * o.olcek, p), s = yuk / (SH + 2 * PAY), W = SW * s, pay = PAY * s;
  const ust = kar(ustRaf, o.ust - PAY * o.olcek, p) + (c === "Ü" ? sarsinti(t) : 0), kalinlik = kar(enRaf, 150, p), hx = kar(menRaf, kar(EN / 2 - wOn / 2, o.x, kapak), p);
  const donus = h.don * Math.PI / 2, tabanAci = donus - Math.PI / 2; // 0: sırt karşıda, π/2: kapak karşıda
  // Yapraklar: kapak en üstte, altında birlikte açılan iki yaprak, sonra çevrilenler.
  const ic = [{ ad: "kapak", p: kapak, kat: 0 }, { p: il(`${c}.y1`, t) * h.ac, on: "gri", arka: "griSol", kat: 1 }, { p: il(`${c}.y2`, t) * h.ac, on: "gri", arka: o.ilk, kat: 2 }, ...o.cevrilen.map((y, i) => ({ ...y, p: y.p * h.ac, kat: 3 + i }))].map((y) => ({ ...y, a: tabanAci + y.p * Math.PI }));
  const duz = tabanAci > -1e-4;
  // Sayfa kalınlığı ve arka kapak
  if (kapak > 0) {
    if (duz) {
      ctx.fillStyle = RENK.pembe; ctx.fillRect(hx - 1, ust, W + pay + 1, yuk); // bir piksel sola taşar: iki kapağın arasında ek yeri görünmesin
      for (let i = 3; i > 0; i--) { ctx.fillStyle = RENK.beyaz; ctx.fillRect(hx, ust + pay, W + i * 2.6 * s, SH * s); saydam(ctx, 0.28, () => { ctx.fillStyle = RENK.murekkep; ctx.fillRect(hx + W + i * 2.6 * s - 1, ust + pay, 1, SH * s); }); }
      ctx.save(); ctx.translate(hx, ust + pay); ctx.scale(s, s); sayfaCiz(ctx, o.sag, t, false); ctx.restore();
    } else { serit(ctx, { hx, ust, yuk, en: W + pay, aci: () => tabanAci, renk: RENK.pembe }); serit(ctx, { hx, ust: ust + pay, yuk: SH * s, en: W, aci: () => tabanAci, on: sayfaDoku(o.sag, t, false, s * olcek) }); }
  }
  // Tamamı yatmış yaprakların altta kalanı görünmez: yalnız en üstteki çizilir.
  const sirali = sirala(ic), sonDuzSol = sirali.filter((y) => y.a >= Math.PI - 1e-4 && y.ad !== "kapak").at(-1), sonDuzSag = sirali.filter((y) => y.a <= 1e-4 && y.a > -1e-4).at(-1);
  for (const y of sirali) {
    const solda = y.a >= Math.PI - 1e-4, sagda = Math.abs(y.a) <= 1e-4;
    if (y.ad === "kapak") {
      if (solda) { ctx.fillStyle = RENK.pembe; ctx.fillRect(hx - W - pay, ust, W + pay, yuk); for (let i = 3; i > 0; i--) { ctx.fillStyle = RENK.beyaz; ctx.fillRect(hx - W - i * 2.6 * s, ust + pay, W, SH * s); saydam(ctx, 0.28, () => { ctx.fillStyle = RENK.murekkep; ctx.fillRect(hx - W - i * 2.6 * s, ust + pay, 1, SH * s); }); } }
      else serit(ctx, { hx, ust, yuk, en: W + pay, aci: () => y.a, on: doku("kapak" + c, W + pay, yuk, olcek, kapakYuzu(c, W + pay, yuk), false), renk: RENK.pembe, koyuluk: 0.38 });
      continue;
    }
    if ((solda && y !== sonDuzSol) || (sagda && y !== sonDuzSag)) continue;
    if (solda || (sagda && duz)) { ctx.save(); ctx.translate(solda ? hx - W : hx, ust + pay); ctx.scale(s, s); sayfaCiz(ctx, solda ? y.arka : y.on, t, solda); ctx.restore(); continue; }
    if (tabanAci < -1e-4 && y.p <= 0) continue; // kapağın altında, daha görünmez
    serit(ctx, { hx, ust: ust + pay, yuk: SH * s, en: W, aci: duz ? kivrim(y.a) : () => y.a, on: sayfaDoku(y.on, t, false, s * olcek), arka: sayfaDoku(y.arka, t, true, s * olcek) });
  }
  // İki sayfanın birleştiği çizgi: kesirli konumda alttaki pembe sızmasın diye sayfanın kendi gölge tonuyla kapatılır.
  if (duz && kapak > 0.98) { ctx.fillStyle = RENK.beyaz; ctx.fillRect(hx - 1.2, ust + pay, 2.4, SH * s); saydam(ctx, 0.3, () => { ctx.fillStyle = RENK.murekkep; ctx.fillRect(hx - 1.2, ust + pay, 2.4, SH * s); }); }
  // Sırt: kapak karşıya dönene kadar görünür
  if (h.don < 1) serit(ctx, { hx, ust, yuk, en: kalinlik, aci: () => Math.PI + donus, arka: doku("sirt" + c, enRaf, yukRaf, Math.max(1, yuk / yukRaf) * olcek, (x) => { x.scale(k.oom, k.oom); x.translate(0, -CIKINTI * (1 - h.q)); sirt(x, c, h.q, h.pembe, sirtMaddesi(c, t)); }, false), koyuluk: 0.45, dilim: 60 });
}

// ---------------------------------------------------------------- «Bu ne?» çizimi
/** `ad` durağında ekran biriminde çizilen her şey kamera yürüdükçe rafla birlikte yürür. */
function kadrajda(ctx, k, ad, is) { const h = KADRAJ[ad], r = k.oom / h.oom; ctx.save(); ctx.translate(EN / 2 + (h.x - k.x) * k.oom, BOY / 2 + (h.y - k.y) * k.oom); ctx.scale(r, r); ctx.translate(-EN / 2, -BOY / 2); is(); ctx.restore(); }
const AJAN = { x: 84, y: 455, en: 290, yuk: 200 }, ORTA = 560, KAYNAK_X = 1262, kaynakY = (i) => 345 + i * 105;
/** Raftan kaynağa giden yolun p noktası. */
const yol = (i, p) => { const q = 1 - p, y = kaynakY(i), b = (a, c, d, e) => q ** 3 * a + 3 * q * q * p * c + 3 * q * p * p * d + p ** 3 * e; return [b(1108, 1176, 1166, 1238), b(ORTA, ORTA, y, y)]; };
function yaprak(ctx, x, y) { ctx.fillStyle = RENK.beyaz; ctx.fillRect(x - 19, y - 25, 38, 50); ctx.fillStyle = RENK.pembe; ctx.fillRect(x - 19, y - 25, 9, 50); }
function cizimCiz(ctx, t, k) {
  const gir = il("cizim.ajan", t), cik = sinirla((t - YAZI.ajan.cik) / CIKIS); if (gir <= 0 || cik >= 1) return;
  kadrajda(ctx, k, "cizim", () => saydam(ctx, gir * (1 - cik), () => {
    const soru = il("cizim.soru", t), y1 = il("cizim.yanit1", t), y2 = il("cizim.yanit2", t), oku = il("cizim.oku", t), { x, y, en, yuk } = AJAN;
    // Ajan: imleci yanıp sönen bir ekran; yanıt gelince dolar
    ctx.strokeStyle = RENK.bez; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + en, ORTA); ctx.lineTo(kar(x + en, 492, sinirla(soru * 1.2)), ORTA); ctx.stroke();
    ctx.fillStyle = RENK.bezKoyu; ctx.fillRect(x, y, en, yuk); ctx.strokeStyle = RENK.yaldiz; ctx.strokeRect(x, y, en, yuk);
    if (soru <= 0 || oku <= 0) { if (soru > 0 || (t - YAZI.ajan.gir) % 0.8 < 0.5) { ctx.fillStyle = RENK.yaldiz; ctx.fillRect(x + 32, y + 36, 9, 46); } }
    if (oku > 0) { yaprak(ctx, x + 50, y + 61); ctx.fillStyle = RENK.beyaz; [170, 226, 196, 120].forEach((w, i) => ctx.fillRect(x + (i === 0 ? 84 : 32), y + 44 + i * 38, w * sinirla(oku * 4 - i * 0.8), 12)); }
    KAYNAKLAR.forEach((ad, i) => {
      const p = il(`cizim.${ad}`, t); if (p <= 0) return;
      ctx.strokeStyle = RENK.bez; ctx.lineWidth = 5; ctx.beginPath(); for (let j = 0; j <= 24; j++) { const n = yol(i, (j / 24) * p); if (j) ctx.lineTo(...n); else ctx.moveTo(...n); } ctx.stroke();
      const [ux, uy] = yol(i, p); ctx.fillStyle = RENK.yaldiz; ctx.fillRect(ux - 9, uy - 9, 18, 18);
      saydam(ctx, p, () => yaz(ctx, YAZI[ad].metin, KAYNAK_X, kaynakY(i) + 18, METIN, 54, RENK.beyaz));
      if (y1 > 0 && y1 < 1) yaprak(ctx, ...yol(i, 1 - y1));
    });
    if (soru > 0 && soru < 1) { ctx.fillStyle = RENK.yaldiz; ctx.fillRect(kar(x + en, 505, soru) - 14, ORTA - 14, 28, 28); }
    if (y2 > 0 && y2 < 1) yaprak(ctx, kar(492, x + en, y2), ORTA);
    YAZI.ajan.metin.split("\n").forEach((s, i) => yaz(ctx, s, x, 726 + i * 62, METIN, 54, RENK.beyaz));
    yaziTipi(ctx, METIN, 54); yaz(ctx, YAZI.dustur.metin, 800 - ctx.measureText(YAZI.dustur.metin).width / 2, 736, METIN, 54, RENK.beyaz);
  }));
}

// ---------------------------------------------------------------- karar yaprakları
const KARAR = { x: 144, y: 306, en: 1632, yuk: 196, adim: 214 }, CILT_TEPE = 458;
/** Yaprağın iki aşaması: `cik` rafın arkasından yükselme, `gel` öne gelme. Giderken aynı yolu tersten yürür. */
function kararHali(ad, t) { const g = il(`${ad}.git`, t); return { cik: il(`${ad}.cik`, t) * (1 - sinirla((g - 0.6) / 0.4)), gel: il(`${ad}.gel`, t) * (1 - sinirla(g / 0.7)) }; }
function kararCiz(ctx, t) {
  // Son yaprak en altta: ikinciyle üçüncü, öndekinin arkasından aşağı kayar, onun yazısını örtmez.
  [...KARARLAR.entries()].reverse().forEach(([i, ad]) => {
    const { cik, gel } = kararHali(ad, t); if (cik <= 0) return;
    const [ust, alt] = YAZI[ad].metin.split("\n"), s = kar(0.5, 1, gel), { en, yuk } = KARAR;
    ctx.save();
    if (gel <= 0) { ctx.beginPath(); ctx.rect(0, 0, EN, CILT_TEPE); ctx.clip(); } // daha ciltlerin arkasında
    ctx.translate(kar(EN / 2 - en / 4, KARAR.x, gel), kar(kar(CILT_TEPE + 12, 340, cik), KARAR.y + i * KARAR.adim, gel)); ctx.scale(s, s);
    const kat = 44; ctx.fillStyle = RENK.beyaz; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(en - kat, 0); ctx.lineTo(en, kat); ctx.lineTo(en, yuk); ctx.lineTo(0, yuk); ctx.fill();
    ctx.fillStyle = RENK.murekkep; saydam(ctx, 0.28, () => { ctx.beginPath(); ctx.moveTo(en - kat, 0); ctx.lineTo(en, kat); ctx.lineTo(en - kat, kat); ctx.fill(); });
    ctx.fillStyle = RENK.pembe; ctx.fillRect(0, 0, 26, yuk);
    yaz(ctx, ust, 72, 84, METIN, 66, RENK.murekkep); const w = yaz(ctx, alt, 72, 156, METIN, 56, RENK.murekkep, 400);
    const p = sinirla(il("karar.bag", t) * 1.6 - i * 0.3); if (p > 0) { ctx.fillStyle = RENK.yaldiz; ctx.fillRect(72, 168, w * p, 8); } // bağlantı çizgisi
    ctx.restore();
  });
}

// ---------------------------------------------------------------- rafın üstündeki yazılar
/** Özellik sahnelerinin düzeni sabittir: adı (yaldız, büyük), altında sorulan söz (beyaz, tırnak içinde). */
const ADI = { x: 144, y: 112, boy: 100, aile: BASLIK, renk: RENK.yaldiz }, SORU = { x: 146, y: 190, boy: 60, adim: 70 }, satir = (i) => ({ x: 146, y: 236 + i * 96, boy: 62 });
export const YERI = {
  acilis: { x: 202, y: 806, boy: 78, adim: 96 }, sorun: { x: 144, y: 134, boy: 84, adim: 104 }, cozum: { x: 84, y: 190, boy: 74 },
  ...Object.fromEntries(Object.values(YAZI).filter((y) => y.baslik).map((y) => [y.ad, ADI])),
  soru: SORU, dayanak: { x: 146, y: 214, boy: 66 }, kararSorusu: SORU, baglanti: { x: 146, y: 1024, boy: 60 }, taslak: SORU, degisimSorusu: SORU, kod: { x: 146, y: 180, boy: 50, adim: 53 },
  gazete: satir(0), celiski: satir(1), kurullar: satir(2), plan: satir(3),
  son: { x: 202, y: 772, boy: 62, adim: 74 }, adres: { x: 202, y: 938, boy: 64, renk: RENK.yaldiz }, uyari: { x: 202, y: 1020, boy: 54 },
};
/** Rafla birlikte yürüyen yazılar; ötekiler ekranda sabittir. */
const KADRAJLI = { acilis: "genel", sorun: "sorun", son: "genel", adres: "genel", uyari: "genel" };
/** Yanıt gelince geri çekilen sorular: göz yanıta gitsin. */
const SOLAN = { soru: "T.kapak", kararSorusu: "karar1.gel", degisimSorusu: "U.kapak" };
/** Yazının içinde ayrı renkle yazılan parçalar. */
const RENKLI = { kod: [["telefon", RENK.yaldiz], ["dogum_tarihi", RENK.yaldiz]] };

function yaziCiz(ctx, ad, t, k) {
  const y = YAZI[ad], b = YERI[ad];
  const cikis = y.cik >= SURE ? 0 : sinirla((t - y.cik) / CIKIS); if (t < y.gir || cikis >= 1) return;
  const gir = y.hiz || y.tam === y.gir ? 1 : EGRI_CIKIS((t - y.gir) / (y.tam - y.gir));
  const alfa = gir * (1 - cikis) * (SOLAN[ad] ? kar(1, 0.62, il(SOLAN[ad], t)) : 1);
  const bas = () => { ctx.save(); ctx.translate(0, (1 - gir) * 22); saydam(ctx, alfa, () => satirlariYaz(ctx, y, b, t)); ctx.restore(); };
  if (KADRAJLI[ad]) kadrajda(ctx, k, KADRAJLI[ad], bas); else bas();
}
function satirlariYaz(ctx, y, b, t) {
  let bas = 0, imlec = null; const renkler = RENKLI[y.ad] ?? [];
  y.metin.split("\n").forEach((satir, i) => {
    const n = y.harfler ? y.harfler.slice(bas, bas + satir.length).filter((z) => z <= t).length : satir.length, Y = b.y + i * (b.adim ?? 0);
    yaziTipi(ctx, b.aile ?? METIN, b.boy); const govde = satir.trimStart(), girinti = (satir.length - govde.length) * b.boy * 0.27;
    const gorunen = govde.slice(0, Math.max(0, n - (satir.length - govde.length)));
    // Renkli parça ayrı basılır; yeri, önündeki yazıyla birlikte ölçülür ki harf arası bozulmasın.
    const renkli = renkler.find(([s]) => govde.includes(s)), kes = renkli ? [govde.indexOf(renkli[0]), govde.indexOf(renkli[0]) + renkli[0].length] : [govde.length, govde.length];
    for (const [p, z, renk] of [[0, kes[0], b.renk ?? RENK.beyaz], [kes[0], kes[1], renkli?.[1]], [kes[1], govde.length, b.renk ?? RENK.beyaz]]) { const parca = gorunen.slice(p, z); if (parca) { ctx.fillStyle = renk; ctx.fillText(parca, b.x + girinti + ctx.measureText(gorunen.slice(0, z)).width - ctx.measureText(parca).width, Y); } }
    if (y.harfler && (n > 0 || i === 0)) imlec = [b.x + girinti + ctx.measureText(gorunen).width + 8, Y];
    if (y.ad === "taslak") maddeIzi(ctx, satir, i, b, Y, t);
    bas += satir.length + 1;
  });
  if (imlec) { const s = t - y.tam; if (s < 0 || (s < 1.6 && s % 0.8 < 0.45)) { ctx.fillStyle = RENK.yaldiz; ctx.fillRect(imlec[0], imlec[1] - b.boy * 0.76, b.boy * 0.09, b.boy * 0.94); } }
}
const EGRI_CIKIS = (p) => 1 - (1 - sinirla(p)) ** 3;

/** Taslaktaki madde: bulunanın altı çizilir, olmayanın üstü. İkisi de damgayla aynı anda. */
function maddeIzi(ctx, satir, i, b, Y, t) {
  const [s, an, renk, dy] = i === 0 ? ["TBK m. 344", "Ü.var", RENK.yaldiz, 11] : ["TBK m. 999", "Ü.yok", RENK.pembe, -b.boy * 0.27];
  const p = EGRI_CIKIS((t - HAREKET[an].son) / 0.25); if (p <= 0) return;
  const x = b.x + ctx.measureText(satir.slice(0, satir.indexOf(s))).width; ctx.fillStyle = renk; ctx.fillRect(x, Y + dy, ctx.measureText(s).width * p, 7);
}

// ---------------------------------------------------------------- kare
const EVREN = Object.keys(YERI);
export function ciz(ctx, t) {
  const olcek = ctx.getTransform().a, k = kamera(t);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = RENK.gece; ctx.fillRect(0, 0, EN, BOY);
  rafCiz(ctx, t, k);
  // Öne bir şey geldiğinde raf bütünüyle kararır: göz tek yerde kalsın, kenarda yarım harf durmasın.
  const acik = ACILAN.filter((c) => hal(c, t).on > 0), perde = Math.max(0, ...acik.map((c) => hal(c, t).on), ...KARARLAR.map((ad) => kararHali(ad, t).gel));
  if (perde > 0) saydam(ctx, perde, () => { ctx.fillStyle = RENK.gece; ctx.fillRect(0, 0, EN, BOY); });
  cizimCiz(ctx, t, k);
  for (const ad of EVREN) yaziCiz(ctx, ad, t, k);
  kararCiz(ctx, t);
  for (const c of acik) ciltCiz(ctx, c, t, k, olcek);
}

/** Taşma denetimi: rafın üstündeki yazıların sağ kenarı (ekran 1920; güvenli sınır 1840) ve 480 piksellik ekranda harf boyu. */
export function yaziOlcumu(ctx) {
  return EVREN.map((ad) => { const b = YERI[ad]; yaziTipi(ctx, b.aile ?? METIN, b.boy); const sag = Math.max(...YAZI[ad].metin.split("\n").map((s) => b.x + (s.length - s.trimStart().length) * b.boy * 0.27 + ctx.measureText(s.trimStart()).width)); return { ad, sag: Math.round(sag), boy480: +(b.boy / 4).toFixed(1) }; });
}
