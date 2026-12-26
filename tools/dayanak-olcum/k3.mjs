// K3: değişiklik notlarının okunuşu. Rastgele maddelerden birer not basar; bakan kişi tarih, tür ve kapsamı metnin çevresiyle ya da dipnotun kendisiyle karşılaştırır. Ağa çıkmaz. Mevzuat metni kamuya
// açıktır, basılır.
//   node tools/dayanak-olcum/k3.mjs --durum <tools/arsiv-olcum/.durum> --tohum <sayı> [--adet 40] [--dipnotlar <json>]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { DURUM, GATEWAY_SRC, modul } from "../ozet-olcum/lib.mjs";

const { values: s } = parseArgs({ options: { durum: { type: "string", default: DURUM }, tohum: { type: "string" }, adet: { type: "string", default: "40" }, dipnotlar: { type: "string" } } });
const tohum = Number(s.tohum);
if (!Number.isInteger(tohum) || s.tohum === undefined) {
  console.error("kullanım: node tools/dayanak-olcum/k3.mjs --tohum <tam sayı> [--durum <dizin>] [--adet 40] [--dipnotlar <json>]");
  process.exit(2);
}
const adet = Number(s.adet);
const { degisiklikNotlari } = await modul(GATEWAY_SRC, "dayanak/degisiklik-notu.ts");
const maddeler = JSON.parse(readFileSync(join(s.durum, "maddeler.json"), "utf8")).filter((m) => m.tur === "KANUN" || m.tur === "KHK");
/** `mevzuat_id` → dipnot tanımları. Tohumun madde dosyasında tanım yoktur; `[{mevzuat_id, dipnotlar}]` ya da `wrangler d1 execute --json` çıktısı ayrıca verilir. */
const ham = s.dipnotlar === undefined ? [] : JSON.parse(readFileSync(s.dipnotlar, "utf8"));
const dipnotlar = new Map(ham.flatMap((x) => x.results ?? [x]).map((x) => [String(x.mevzuat_id), x.dipnotlar ?? ""]));

/** Sabit tohumlu rastgele (mulberry32). */
function rastgele(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const zar = rastgele(tohum);
const tek = (metin) => metin.replace(/\s*\n\s*/g, " ⏎ ").replace(/[^\S\n]+/g, " ");
/** Listeden yinelemesiz `n` kayıt, her birinden bir not. */
function sec(liste, n) {
  const yerler = new Set();
  while (yerler.size < Math.min(n, liste.length)) yerler.add(Math.floor(zar() * liste.length));
  return [...yerler].map((i) => ({ m: liste[i].m, notlar: liste[i].notlar, n: liste[i].notlar[Math.floor(zar() * liste[i].notlar.length)] }));
}
let sira = 0;
const baslik = ({ m, notlar, n }) => console.log(`${++sira}. ${m.mevzuat_no} m.${m.madde_no} (${notlar.length} not) → ${n.tarih} | ${n.tur} | ${n.kapsam} | ${n.kanun_no ?? "-"}`);

const notlu = maddeler.map((m) => ({ m, notlar: degisiklikNotlari(m.metin) })).filter((x) => x.notlar.length > 0);
console.log("== Metindeki notlar");
for (const x of sec(notlu, adet)) {
  baslik(x);
  const metin = tek(x.m.metin);
  // Kısaltılmış notun sonundaki «…» metinde yoktur.
  const yer = metin.indexOf(tek(x.n.metin).slice(0, 60).replace(/…$/, ""));
  console.log(`   ${metin.slice(0, 30)} … ${metin.slice(Math.max(0, yer - 110), yer)}◆${metin.slice(yer, yer + 170)}`);
}

const IM = /\[([1-9]\d{0,2})\]/g;
const imli = maddeler.filter((m) => m.metin.search(IM) >= 0);
const tanimli = imli.filter((m) => dipnotlar.has(String(m.mevzuat_id)));
/** `ilk`: metninde not yok, ilk notunu dipnottan alıyor. `ek`: metninde not var, dipnottan yenisi ekleniyor. */
const kazanan = { ilk: [], ek: [] };
for (const m of tanimli) {
  const hepsi = degisiklikNotlari(m.metin, dipnotlar.get(String(m.mevzuat_id)));
  const notlar = hepsi.filter((n) => n.kaynak === "dipnot");
  if (notlar.length > 0) kazanan[notlar.length === hepsi.length ? "ilk" : "ek"].push({ m, notlar });
}
if (dipnotlar.size > 0) {
  console.log("\n== Dipnottaki notlar (yarısı ilk notunu dipnottan alan maddelerden)");
  for (const x of [...sec(kazanan.ilk, Math.ceil(adet / 2)), ...sec(kazanan.ek, Math.floor(adet / 2))]) {
    baslik(x);
    // Notun metni tanımın başıdır; aynı metin birçok dipnotta olabilir, maddenin kendi imleri arasından bulunur.
    const tanimlar = dipnotlar.get(String(x.m.mevzuat_id)).split(/\n(?=\[\d+\] )/).map((t) => t.replace(/\s+/g, " "));
    const bas = x.n.metin.replace(/…$/, "");
    const no = [...x.m.metin.matchAll(IM)].map((i) => i[1]).find((i) => tanimlar.some((t) => t.startsWith(`[${i}] ${bas}`)));
    const yer = x.m.metin.indexOf(`[${no}]`);
    console.log(`   ${tek(x.m.metin.slice(0, 40))} … ${tek(x.m.metin.slice(Math.max(0, yer - 160), yer))}◆[${no}]`);
    console.log(`   ${tanimlar.find((t) => t.startsWith(`[${no}] ${bas}`)) ?? x.n.metin}`);
  }
}

const metindeNotuOlmayan = imli.filter((m) => degisiklikNotlari(m.metin).length === 0).length;
console.log(`\nmadde ${maddeler.length}, tarihli notu olan ${notlu.length}; dipnot imi olan ${imli.length}, bunlardan metninde notu olmayan ${metindeNotuOlmayan}`);
console.log(
  dipnotlar.size === 0
    ? "dipnot kazancı ÖLÇÜLMEDİ: tanım verilmedi (--dipnotlar)"
    : `dipnot tanımı verilen imli madde ${tanimli.length}: ilk notunu dipnottan alan ${kazanan.ilk.length}, metnindeki nota ek not alan ${kazanan.ek.length}`,
);
