// Tanıtım filmini üretir.
//
//   node tools/vitrin/film.mjs --yazi <dizin> --cikti <film.mp4> [--olcek 0.33] [--kalite 29]
//   node tools/vitrin/film.mjs --yazi <dizin> --kare <sn> <kare.png> [--kare …] [--olcek 0.33]
//   node tools/vitrin/film.mjs --yazi <dizin> --levha <bas> <son> <adım> <levha.png> [--sutun 4] [--olcek 0.33]
//   node tools/vitrin/film.mjs --ses <ses.wav>
//
// `--yazi`: BigShoulders-Bold.ttf, InstrumentSans-Bold.ttf ve InstrumentSans-Regular.ttf'nin bulunduğu dizin (ikisi de SIL OFL; depoya girmez).
// `--kalite`: 20–36 arası; küçüldükçe görüntü iyileşir, dosya büyür (sınır 9 MB).
// Görüntüyü ve sesi kurulu Chrome kodlar (WebCodecs); indirme, paket ve dış ağ yok. Chrome ayrı profille, başsız açılır: `--profil <dizin>` (yoksa çıktının yanında `profil`).
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromeIle, yaziDizini } from "./chrome.mjs";

const a = process.argv.slice(2), s = { olcek: 1, kalite: 29, sesBit: 128_000, sutun: 4, kare: [], levha: [] };
const al = (ad) => { const v = a.shift(); if (v === undefined) throw new Error(`${ad} için değer eksik`); return v; }, sayi = (ad) => { const v = Number(al(ad)); if (!Number.isFinite(v)) throw new Error(`${ad} sayı ister`); return v; };
try {
  while (a.length) {
    const k = a.shift();
    if (k === "--yazi") s.yazi = al(k); else if (k === "--cikti") s.cikti = resolve(al(k)); else if (k === "--profil") s.profil = resolve(al(k)); else if (k === "--ses") s.ses = resolve(al(k));
    else if (["--olcek", "--kalite", "--sutun"].includes(k)) s[k.slice(2)] = sayi(k);
    else if (k === "--kare") s.kare.push([sayi(k), resolve(al(k))]); else if (k === "--levha") s.levha.push([sayi(k), sayi(k), sayi(k), resolve(al(k))]);
    else throw new Error("bilinmeyen seçenek: " + k);
  }
  const ilk = s.cikti ?? s.kare[0]?.[1] ?? s.levha[0]?.[3] ?? s.ses; if (!ilk) throw new Error("--cikti, --kare, --levha ya da --ses gerekli");
  const yazi = s.ses && !s.cikti && !s.kare.length && !s.levha.length ? null : yaziDizini(s.yazi);
  await chromeIle({ yazi, profil: s.profil ?? join(dirname(ilk), "profil") }, async ({ cagir, al: gelen }) => {
    for (const [i, [t, yol]] of s.kare.entries()) { const b = await cagir(`film.kare(${t}, ${s.olcek}, "kare${i}")`); writeFileSync(yol, gelen("kare" + i)); console.log("kare", t, b.join("×")); }
    for (const [i, [b, z, d, yol]] of s.levha.entries()) { const t = []; for (let x = b; x <= z + 1e-9; x += d) t.push(+x.toFixed(4)); const o = await cagir(`film.levha(${JSON.stringify(t)}, ${s.sutun}, ${s.olcek}, "levha${i}")`); writeFileSync(yol, gelen("levha" + i)); console.log("levha", t.length, "kare", o.join("×")); }
    if (s.ses) { console.log(JSON.stringify(await cagir('film.sesDosyasi("ses")'))); writeFileSync(s.ses, gelen("ses")); }
    if (s.cikti) { const y = await cagir(`film.uret(${JSON.stringify({ olcek: s.olcek, kalite: s.kalite, sesBit: s.sesBit, ad: "film" })})`); writeFileSync(s.cikti, gelen("film")); console.log(JSON.stringify(y, null, 1)); if (y.bayt > 9e6) throw new Error(`dosya 9 MB'ı aşıyor (${(y.bayt / 1e6).toFixed(2)} MB); --kalite değerini büyütün`); }
  });
} catch (e) { console.error("Hata: " + e.message); process.exitCode = 1; }
