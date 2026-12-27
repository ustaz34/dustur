// En küçük MP4 birleştirici: H.264 (avc1) ve AAC (mp4a) tek dosyada, `moov` başta. Üst veri yazmaz: araç adı, tarih ve başlık kutusu yoktur.
const u8 = (...a) => Uint8Array.from(a), u16 = (v) => u8((v >> 8) & 255, v & 255), u32 = (v) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const metin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const bitistir = (...p) => { const d = p.flat(Infinity), y = new Uint8Array(d.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of d) { y.set(a, o); o += a.length; } return y; };
const kutu = (ad, ...ic) => { const g = bitistir(...ic); return bitistir(u32(g.length + 8), metin(ad), g); };
const tam = (ad, surum, bayrak, ...ic) => kutu(ad, u32(((surum << 24) | bayrak) >>> 0), ...ic);
const MATRIS = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32), sifir = (n) => new Uint8Array(n);
const FILM_HIZI = 48000;

/** Aynı değerleri [adet, değer] olarak toplar (stts). */
const topla = (a) => { const y = []; for (const v of a) { if (y.at(-1)?.[1] === v) y.at(-1)[0]++; else y.push([1, v]); } return y; };
/** Betimleyici (esds içindeki ISO 14496-1 alanları). */
const betim = (etiket, ...ic) => { const g = bitistir(...ic); return bitistir(u8(etiket, 0x80, 0x80, 0x80, g.length), g); };

function iz({ no, tur, hiz, sureler, boylar, anahtar, giris, en = 0, boy = 0, on = 0, filmSuresi, parcaDuzeni, konumlar }) {
  const toplam = sureler.reduce((a, b) => a + b, 0), stts = topla(sureler), stsc = [];
  parcaDuzeni.forEach((n, i) => { if (stsc.at(-1)?.[1] !== n) stsc.push([i + 1, n]); });
  const stbl = kutu("stbl", tam("stsd", 0, 0, u32(1), giris), tam("stts", 0, 0, u32(stts.length), stts.map(([a, b]) => [u32(a), u32(b)])),
    anahtar ? tam("stss", 0, 0, u32(anahtar.length), anahtar.map(u32)) : [], tam("stsc", 0, 0, u32(stsc.length), stsc.map(([a, b]) => [u32(a), u32(b), u32(1)])),
    tam("stsz", 0, 0, u32(0), u32(boylar.length), boylar.map(u32)), tam("stco", 0, 0, u32(konumlar.length), konumlar.map(u32)));
  const minf = kutu("minf", tur === "vide" ? tam("vmhd", 0, 1, sifir(8)) : tam("smhd", 0, 0, sifir(4)), kutu("dinf", tam("dref", 0, 0, u32(1), tam("url ", 0, 1))), stbl);
  return kutu("trak",
    tam("tkhd", 0, 3, u32(0), u32(0), u32(no), u32(0), u32(filmSuresi), sifir(8), u16(0), u16(0), u16(tur === "soun" ? 0x100 : 0), u16(0), MATRIS, u32(en << 16), u32(boy << 16)),
    kutu("edts", tam("elst", 0, 0, u32(1), u32(filmSuresi), u32(on), u16(1), u16(0))),
    kutu("mdia", tam("mdhd", 0, 0, u32(0), u32(0), u32(hiz), u32(toplam), u16(0x55c4), u16(0)), tam("hdlr", 0, 0, u32(0), metin(tur), sifir(12), u8(0)), minf));
}

/**
 * `video`: { parca: [{ b, anahtar }], w, h, fps, ayar }, `ses`: { parca: [{ b }], hiz, kanal, on, uzunluk, ayar }; `ayar.description` avcC ve AudioSpecificConfig'tir.
 * `ses.on`: kodlayıcının başa eklediği örnek sayısı; düzenleme listesi bunu atlatır. `ses.uzunluk`: asıl sesin örnek sayısı.
 */
export function birlestir({ video, ses }) {
  const bayt = (d) => (d instanceof Uint8Array ? d : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
  if (!video.ayar?.description || !ses.ayar?.description) throw new Error("kodlayıcı tanımı (avcC ya da AudioSpecificConfig) gelmedi");
  const avcC = bayt(video.ayar.description), asc = bayt(ses.ayar.description), VH = video.fps * 512;
  const r = video.ayar.colorSpace, renk = { bt709: 1, bt470bg: 5, smpte170m: 6, "iec61966-2-1": 13 }, matris = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
  const colr = r ? kutu("colr", metin("nclx"), u16(renk[r.primaries] ?? 2), u16(renk[r.transfer] ?? 2), u16(matris[r.matrix] ?? 2), u8(r.fullRange ? 128 : 0)) : [];
  const avc1 = kutu("avc1", sifir(6), u16(1), sifir(16), u16(video.w), u16(video.h), u32(0x480000), u32(0x480000), u32(0), u16(1), sifir(32), u16(24), u16(0xffff), kutu("avcC", avcC), colr, kutu("pasp", u32(1), u32(1)));
  const sesBayt = ses.parca.reduce((n, p) => n + p.b.length, 0), oran = Math.round((sesBayt * 8 * ses.hiz) / (ses.parca.length * 1024)), enCok = Math.round((Math.max(...ses.parca.map((p) => p.b.length)) * 8 * ses.hiz) / 1024);
  const esds = tam("esds", 0, 0, betim(3, u16(2), u8(0), betim(4, u8(0x40, 0x15), sifir(3), u32(enCok), u32(oran), betim(5, asc)), betim(6, u8(2))));
  const mp4a = kutu("mp4a", sifir(6), u16(1), sifir(8), u16(ses.kanal), u16(16), sifir(4), u32(ses.hiz << 16 >>> 0), esds);
  // Yarım saniyelik öbekler sırayla: oynatıcı baştan okurken ikisini de bulur.
  const vo = Math.round(video.fps / 2), so = Math.round(ses.hiz / 2 / 1024), obek = [], vd = [], sd = [];
  for (let v = 0, s = 0; v < video.parca.length || s < ses.parca.length; v += vo, s += so) { const a = video.parca.slice(v, v + vo), b = ses.parca.slice(s, s + so); if (a.length) { obek.push([0, a]); vd.push(a.length); } if (b.length) { obek.push([1, b]); sd.push(b.length); } }
  const filmSuresi = Math.round((ses.uzunluk * FILM_HIZI) / ses.hiz), ftyp = kutu("ftyp", metin("isom"), u32(512), metin("isomiso2avc1mp41"));
  const moov = (vk, sk) => kutu("moov", tam("mvhd", 0, 0, u32(0), u32(0), u32(FILM_HIZI), u32(filmSuresi), u32(0x10000), u16(0x100), sifir(10), MATRIS, sifir(24), u32(3)),
    iz({ no: 1, tur: "vide", hiz: VH, sureler: video.parca.map(() => 512), boylar: video.parca.map((p) => p.b.length), anahtar: video.parca.flatMap((p, i) => (p.anahtar ? [i + 1] : [])), giris: avc1, en: video.w, boy: video.h, filmSuresi, parcaDuzeni: vd, konumlar: vk }),
    iz({ no: 2, tur: "soun", hiz: ses.hiz, sureler: ses.parca.map(() => 1024), boylar: ses.parca.map((p) => p.b.length), giris: mp4a, on: ses.on, filmSuresi, parcaDuzeni: sd, konumlar: sk }));
  let o = ftyp.length + moov(vd.map(() => 0), sd.map(() => 0)).length + 8; const vk = [], sk = [], veri = [];
  for (const [t, p] of obek) { (t ? sk : vk).push(o); for (const a of p) { veri.push(a.b); o += a.b.length; } }
  return bitistir(ftyp, moov(vk, sk), kutu("mdat", veri));
}

/** Kutu ağacı (denetim için): [{ ad, bas, boy, ic }]. */
export function kutular(b, bas = 0, son = b.length) {
  const y = [], KAP = new Set(["moov", "trak", "edts", "mdia", "minf", "dinf", "stbl"]), d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (bas + 8 <= son) { const n = d.getUint32(bas), ad = String.fromCharCode(...b.subarray(bas + 4, bas + 8)); if (n < 8 || bas + n > son) throw new Error("bozuk kutu: " + ad); y.push({ ad, bas, boy: n, ic: KAP.has(ad) ? kutular(b, bas + 8, bas + n) : [] }); bas += n; }
  return y;
}
