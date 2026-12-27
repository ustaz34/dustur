// Bitmiş filmi oynatıcının gözüyle denetler: dosyanın yapısı, süresi, sesi, ses–görüntü kayması ve istenen saniyelerdeki kareler.
//
//   node tools/vitrin/denetle.mjs --film <film.mp4> --kareler <dizin> [--sn 0,5,10.2,…] [--profil <dizin>]
//
// Kayma iki bağımsız ölçümden çıkar: damganın bitmiş videoda göründüğü kare ile çözülmüş seste vurduğu an.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromeIle } from "./chrome.mjs";
import { FPS, HAREKET, KARE_SAYISI, SURE } from "./cizelge.mjs";
import { kutular } from "./mp4.mjs";

const a = process.argv.slice(2), s = { sn: "0,5,10.2,18.5,27,39.5,47,50,59,66,74.4,80" };
while (a.length) { const k = a.shift(); if (!["--film", "--kareler", "--sn", "--profil"].includes(k) || !a.length) { console.error("Kullanım: node tools/vitrin/denetle.mjs --film <film.mp4> --kareler <dizin> [--sn 0,3,…] [--profil <dizin>]"); process.exit(2); } s[k.slice(2)] = a.shift(); }
if (!s.film || !s.kareler) { console.error("--film ve --kareler gerekli"); process.exit(2); }
const film = resolve(s.film), dizin = resolve(s.kareler), sn = s.sn.split(",").map(Number); mkdirSync(dizin, { recursive: true });

const b = new Uint8Array(readFileSync(film)), agac = kutular(b), bul = (l, ad) => l.flatMap((k) => (k.ad === ad ? [k] : []).concat(bul(k.ic, ad)));
const yapi = { bayt: b.length, mb: +(b.length / 1e6).toFixed(2), kutular: agac.map((k) => k.ad), moovBasta: agac.findIndex((k) => k.ad === "moov") < agac.findIndex((k) => k.ad === "mdat"), ustVeriKutusu: ["udta", "meta", "uuid"].filter((ad) => bul(agac, ad).length) };
// Kodlayıcının akışa yazdığı okunur metin (araç adı, yol) var mı?
const yazi = Buffer.from(b).toString("latin1"); yapi.izler = ["x264", "Lavc", "Lavf", "OpenH264", "Chrome", "Google", "Users", "AppData", "Microsoft", "http"].filter((m) => yazi.includes(m));

const damgalar = [["Ü.var", [1277, 876, 16, 16]], ["Ü.yok", [1180, 764, 14, 14]]]; // damganın yazısız köşesi (1920×1080)
await chromeIle({ profil: resolve(s.profil ?? join(dirname(film), "profil")), ek: { "/film.mp4": film } }, async ({ cagir, al }) => {
  const video = await cagir(`film.oku("/film.mp4", ${JSON.stringify(sn)}, "k")`); sn.forEach((t, i) => writeFileSync(join(dizin, `kare-${String(t).replace(".", "_")}.png`), al("k" + i)));
  const anlar = damgalar.map(([ad]) => HAREKET[ad].son), ses = await cagir(`film.sesOku("/film.mp4", ${JSON.stringify(anlar)})`), kayma = [];
  for (const [i, [ad, yer]] of damgalar.entries()) {
    const orta = Math.round(anlar[i] * FPS), n = await cagir(`film.bolge("/film.mp4", ${JSON.stringify(Array.from({ length: 13 }, (_, j) => orta - 6 + j))}, ${JSON.stringify(yer)})`);
    const son = n.at(-1).renk, ilk = n.find((k) => k.renk.every((v, j) => Math.abs(v - son[j]) < 14)).kare; // damganın son rengine ulaştığı ilk kare
    kayma.push({ damga: ad, cizelge: +anlar[i].toFixed(4), goruntu: +(ilk / FPS).toFixed(4), ses: ses.baslangic[i], kaymaMs: Math.round((ses.baslangic[i] - ilk / FPS) * 1000), renkler: n.map((k) => k.renk.join("/")).join(" ") });
  }
  console.log(JSON.stringify({ yapi, beklenen: { sure: SURE, kare: KARE_SAYISI }, video, ses, kayma }, null, 1));
});
