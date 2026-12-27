// Chrome'un içinde çalışan taraf: kare çizer, kodlar, birleştirir ve sonucu yerel sunucuya gönderir.
import { BOY, EN, FPS, KARE_SAYISI, olaylar, SURE, yaziSureleri } from "./cizelge.mjs";
import { birlestir } from "./mp4.mjs";
import { ciz, yaziOlcumu } from "./sahne.mjs";
import { karistir, olc } from "./ses.mjs";

const gonder = (ad, govde) => fetch("/" + ad, { method: "POST", body: govde });
/** `islemci`: ekran kartı yerine işlemcide çizer; yavaştır, ama yuvarlaması kare okunduktan sonra bile değişmez. */
function tuval(olcek, islemci = false) {
  const w = Math.round((EN * olcek) / 2) * 2, h = Math.round((BOY * olcek) / 2) * 2, c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: islemci });
  return { c, g, w, h, kare: (t) => { g.setTransform(w / EN, 0, 0, w / EN, 0, 0); ciz(g, t); } };
}
const firlat = (e) => { throw new Error(String(e?.message ?? e)); };

/**
 * Bit hızı yerine nitelik sabitlenir: duran görüntü neredeyse bedavadır, bitler harekete gider. `kalite` hareketli karenin niceleyicisidir (küçük = iyi).
 * Hareket durunca bir iki kare ince işlenir, sonrası yalnız «değişmedi» der. Durduğu, küçültülmüş karenin öncekiyle aynı olmasından anlaşılır.
 */
async function videoKodla(olcek, kalite) {
  const { c, w, h, kare } = tuval(olcek), parca = []; let ayar = null, hata = null;
  const k = new VideoEncoder({ output: (p, m) => { const b = new Uint8Array(p.byteLength); p.copyTo(b); parca.push({ b, anahtar: p.type === "key", t: p.timestamp }); if (m?.decoderConfig) ayar = m.decoderConfig; }, error: (e) => { hata = e; } });
  const ayarlar = { codec: "avc1.640028", width: w, height: h, bitrateMode: "quantizer", framerate: FPS, latencyMode: "quality", avc: { format: "avc" } };
  if (!(await VideoEncoder.isConfigSupported(ayarlar)).supported) throw new Error("Bu Chrome H.264'ü sabit nitelikle kodlayamıyor (bitrateMode: quantizer)");
  k.configure(ayarlar);
  const kucuk = new OffscreenCanvas(64, 36).getContext("2d", { willReadFrequently: true }); let once = null, durgun = 0;
  const t0 = performance.now();
  for (let i = 0; i < KARE_SAYISI; i++) {
    kare(i / FPS);
    const f = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS), alpha: "discard" }), anahtar = i % (FPS * 5) === 0;
    kucuk.drawImage(c, 0, 0, 64, 36); const d = kucuk.getImageData(0, 0, 64, 36).data; durgun = once?.every((v, j) => v === d[j]) ? durgun + 1 : 0; once = d;
    k.encode(f, { keyFrame: anahtar, avc: { quantizer: anahtar ? kalite - 9 : durgun === 0 ? kalite : durgun <= 2 ? kalite - 8 : kalite + 18 } }); f.close();
    while (k.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 4));
    if (hata) firlat(hata);
    if (i % 150 === 149) console.log(`kare ${i + 1}/${KARE_SAYISI}, ${((performance.now() - t0) / 1000).toFixed(0)} sn`);
  }
  await k.flush(); k.close(); if (hata) firlat(hata);
  if (parca.length !== KARE_SAYISI) throw new Error(`kodlayıcı ${KARE_SAYISI} kare yerine ${parca.length} kare verdi`);
  if (parca.some((p, i) => i && p.t <= parca[i - 1].t)) throw new Error("kareler sırasız geldi (B karesi); birleştirici bunu yazmaz");
  return { parca, w, h, ayar };
}

async function sesKodla(ses, bit) {
  const parca = []; let ayar = null, hata = null;
  const k = new AudioEncoder({ output: (p, m) => { const b = new Uint8Array(p.byteLength); p.copyTo(b); parca.push({ b }); if (m?.decoderConfig) ayar = m.decoderConfig; }, error: (e) => { hata = e; } });
  k.configure({ codec: "mp4a.40.2", sampleRate: ses.sampleRate, numberOfChannels: 2, bitrate: bit });
  // Sona sessiz pay eklenir: kodlayıcının gecikmesi son çerçeveyi yutmasın.
  const n = ses.length, uz = n + 4096, sol = new Float32Array(uz), sag = new Float32Array(uz); sol.set(ses.getChannelData(0)); sag.set(ses.getChannelData(1));
  for (let i = 0; i < uz; i += 4800) { const m = Math.min(4800, uz - i), d = new Float32Array(2 * m); d.set(sol.subarray(i, i + m)); d.set(sag.subarray(i, i + m), m); const a = new AudioData({ format: "f32-planar", sampleRate: ses.sampleRate, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round((i * 1e6) / ses.sampleRate), data: d }); k.encode(a); a.close(); }
  await k.flush(); k.close(); if (hata) firlat(hata);
  return { parca, ayar };
}

/** Çözülmüş ses, kaynağa göre kaç örnek geride? İlk saniyelerdeki çapraz ilinti (tam örnek). */
function gecikme(kaynak, cozulen, azami = 6000) {
  const n = 48000, bas = 24000; let en = -Infinity, yer = 0;
  for (let d = -azami; d <= azami; d++) { let s = 0; for (let i = 0; i < n; i += 3) s += kaynak[bas + i] * (cozulen[bas + i + d] ?? 0); if (s > en) { en = s; yer = d; } }
  return yer;
}
const coz = async (b) => new OfflineAudioContext(2, 48000, 48000).decodeAudioData(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

globalThis.film = {
  async hazirla(tipler) { for (const [ad, kalin, dosya] of tipler) { const f = new FontFace(ad, `url(/yazi/${dosya})`, { weight: String(kalin) }); await f.load(); document.fonts.add(f); } },
  async kare(t, olcek, ad) { const a = tuval(olcek); a.kare(t); await gonder(ad, await a.c.convertToBlob({ type: "image/png" })); return [a.w, a.h]; },
  /** Zaman levhası: `zamanlar`daki kareler `sutun` sütunla yan yana. */
  async levha(zamanlar, sutun, olcek, ad) {
    const a = tuval(olcek), s = new OffscreenCanvas(a.w * sutun, a.h * Math.ceil(zamanlar.length / sutun)), g = s.getContext("2d");
    zamanlar.forEach((t, i) => { a.kare(t); const x = (i % sutun) * a.w, y = Math.floor(i / sutun) * a.h; g.drawImage(a.c, x, y); g.fillStyle = "#fff"; g.font = "12px monospace"; g.fillText(t.toFixed(2), x + 6, y + a.h - 6); });
    await gonder(ad, await s.convertToBlob({ type: "image/png" })); return [s.width, s.height];
  },
  /** Aynı an iki kez, araya başka kareler girerek çizilir; baytı baytına aynı olmalı. */
  async ayniKare(zamanlar, olcek) { const a = tuval(olcek, true), ozet = async (t) => { a.kare(t); const d = a.g.getImageData(0, 0, a.w, a.h).data; return [...new Uint8Array(await crypto.subtle.digest("SHA-256", d))].join(","); }; const ilk = []; for (const t of zamanlar) ilk.push(await ozet(t)); const son = []; for (const t of [...zamanlar].reverse()) son.unshift(await ozet(t)); return ilk.every((o, i) => o === son[i]); },
  yazilar() { const { g } = tuval(1); g.setTransform(1, 0, 0, 1, 0, 0); return { sure: yaziSureleri(), yer: yaziOlcumu(g) }; },
  async sesDosyasi(ad) { const s = await karistir(olaylar(), SURE); await gonder(ad, dalga(s)); return olc(s.getChannelData(0), s.getChannelData(1), s.sampleRate); },
  async uret({ olcek, kalite, sesBit, ad }) {
    const ses = await karistir(olaylar(), SURE), kaynakOlcu = olc(ses.getChannelData(0), ses.getChannelData(1), ses.sampleRate); console.log("ses hazır", JSON.stringify(kaynakOlcu));
    const s = await sesKodla(ses, sesBit), v = await videoKodla(olcek, kalite);
    const yaz = (on) => birlestir({ video: { ...v, fps: FPS }, ses: { ...s, hiz: ses.sampleRate, kanal: 2, on, uzunluk: ses.length } });
    // Kodlayıcının başa eklediği sessizlik ölçülür ve düzenleme listesiyle (elst) atlatılır.
    const on = gecikme(ses.getChannelData(0), (await coz(yaz(0))).getChannelData(0)); if (on < 0) throw new Error("ses öne kaymış: " + on);
    const m = yaz(on), c = await coz(m), kalan = gecikme(ses.getChannelData(0), c.getChannelData(0), 3000);
    await gonder(ad, m); return { bayt: m.byteLength, en: v.w, boy: v.h, kare: v.parca.length, on, kalan, kaynakOlcu, cozulen: olc(c.getChannelData(0), c.getChannelData(1), c.sampleRate), renk: v.ayar?.colorSpace ?? null };
  },
  /** Bitmiş dosyayı oynatıcının gözüyle okur: süre, boy, istenen saniyelerdeki kareler. */
  async oku(adres, saniyeler, on, en = 960) {
    const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.src = adres; document.body.append(v);
    await new Promise((r, h) => { v.onloadeddata = r; v.onerror = () => h(new Error("video açılmadı: " + v.error?.message)); });
    const c = new OffscreenCanvas(en, Math.round((en * v.videoHeight) / v.videoWidth)), g = c.getContext("2d"), gidilen = [];
    for (const [i, s] of saniyeler.entries()) { await new Promise((r) => { v.onseeked = r; v.currentTime = s; }); await new Promise((r) => setTimeout(r, 120)); g.drawImage(v, 0, 0, c.width, c.height); gidilen.push(+v.currentTime.toFixed(3)); await gonder(`${on}${i}`, await c.convertToBlob({ type: "image/png" })); }
    const y = { sure: v.duration, en: v.videoWidth, boy: v.videoHeight, gidilen }; v.remove(); return y;
  },
  /** Bir bölgenin kare kare ortalama rengi: damganın hangi karede indiğini bitmiş dosyadan bulmak için. */
  async bolge(adres, kareler, [x, y, w, h]) {
    const v = document.createElement("video"); v.muted = true; v.src = adres; document.body.append(v); await new Promise((r) => { v.onloadeddata = r; });
    const c = new OffscreenCanvas(16, 16), g = c.getContext("2d", { willReadFrequently: true }), o = v.videoWidth / EN, sonuc = [];
    for (const n of kareler) { await new Promise((r) => { v.onseeked = r; v.currentTime = (n + 0.5) / FPS; }); await new Promise((r) => setTimeout(r, 60)); g.drawImage(v, x * o, y * o, w * o, h * o, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += d[i + j] / 256; sonuc.push({ kare: n, renk: s.map(Math.round) }); }
    v.remove(); return sonuc;
  },
  /** Bitmiş dosyanın sesi: tepe, kırpılma, kaynakla kayma ve verilen anların çevresinde yüksek sesin başladığı yer. */
  async sesOku(adres, anlar) {
    const b = new Uint8Array(await (await fetch(adres)).arrayBuffer()), c = await coz(b), k = await karistir(olaylar(), SURE), sol = c.getChannelData(0), fs = c.sampleRate;
    const baslangic = anlar.map((t) => { const a = Math.round((t - 0.08) * fs), p = []; for (let i = 0; i < 0.16 * fs; i += 24) { let e = 0; for (let j = 0; j < 48; j++) { const q = sol[a + i + j] - sol[a + i + j - 1]; e += q * q; } p.push(e); } const enc = Math.max(...p), j = p.findIndex((e) => e > enc * 0.12); return +(t - 0.08 + (j * 24) / fs).toFixed(4); });
    return { ...olc(sol, c.getChannelData(1), fs), kanal: c.numberOfChannels, sure: c.duration, kaymaOrnek: gecikme(k.getChannelData(0), sol, 3000), baslangic };
  },
};

function dalga(s) {
  const n = s.length, b = new DataView(new ArrayBuffer(44 + n * 4)), yaz = (o, m) => [...m].forEach((h, i) => b.setUint8(o + i, h.charCodeAt(0)));
  yaz(0, "RIFF"); b.setUint32(4, 36 + n * 4, true); yaz(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, s.sampleRate, true); b.setUint32(28, s.sampleRate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); yaz(36, "data"); b.setUint32(40, n * 4, true);
  const l = s.getChannelData(0), r = s.getChannelData(1); for (let i = 0; i < n; i++) { b.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true); b.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true); }
  return b.buffer;
}
