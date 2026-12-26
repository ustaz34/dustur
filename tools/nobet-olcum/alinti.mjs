// Kaynak nöbetinin ölçümü (`gateway/src/uyum/nobet.ts`): kuralların alıntıları gerçek kanun metninde bulunuyor mu, dipnot kayması ve sayı değişikliği doğru ayrılıyor mu, en uzun kanun ne kadar sürüyor?
// Ağa çıkmaz; kanun metni yazdırmaz, yalnız kural kimliği, madde ve sayı yazar. Kanunun tam metni yerel görüntünün maddelerinden kurulur (kenar başlığı `MADDE N` satırının üstüne konur, kaynaktaki gibi).
//
//   node tools/nobet-olcum/alinti.mjs --durum <mutlak tools/arsiv-olcum/.durum yolu>
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { DURUM, GATEWAY_SRC, modul, veriYok } from "../ozet-olcum/lib.mjs";

const { values: arg } = parseArgs({ options: { durum: { type: "string", default: DURUM } } });
const dosya = join(arg.durum, "maddeler.json");
if (!existsSync(dosya)) veriYok(dosya);

const { dayanilanKanunlar, kanunuKarsilastir } = await modul(GATEWAY_SRC, "uyum/nobet.ts");
const katalog = JSON.parse(readFileSync(join(GATEWAY_SRC, "uretilen", "kurallar.json"), "utf8"));
const hedefler = dayanilanKanunlar(katalog);

/** Kanun numarası → maddeleri, belge sırasıyla. */
const kanunlar = new Map();
for (const m of JSON.parse(readFileSync(dosya, "utf8"))) {
  if (m.tur !== "KANUN" || typeof m.metin !== "string") continue;
  if (!kanunlar.has(m.mevzuat_no)) kanunlar.set(m.mevzuat_no, []);
  kanunlar.get(m.mevzuat_no).push(m);
}
const tamMetin = (no) => kanunlar.get(no).flatMap((m) => [...(m.madde_baslik ? [m.madde_baslik] : []), m.metin]).join("\n");
/** Bütün dipnotlar bir kaymış metin; ayraçsız numara (`belirlenir.13`) da kayar. */
const kaydir = (metin) => metin.replace(/\[(\d{1,3})\]/g, (_, n) => `[${Number(n) + 1}]`).replace(/(?<=\p{Ll}{4}\.)[1-9]\d{0,2}(?=(?: *\[\d{1,3}\])* *(?:\n|$))/gu, (n) => String(Number(n) + 1));
let hata = false;

// 1. alıntılar
let [alinti, bulunan, madde] = [0, 0, 0];
for (const [no, maddeler] of hedefler) {
  const metin = tamMetin(no);
  madde += maddeler.length;
  for (const m of maddeler) {
    for (const a of m.alintilar) {
      alinti++;
      const s = await kanunuKarsilastir(metin, [{ madde: m.madde, alintilar: [a] }], {});
      if (s !== null && s.bulgular.length === 0) bulunan++;
      else console.log(`  bulunamadı: ${a.kimlik} (${no} m.${m.madde}): ${s === null ? "madde_yok" : s.bulgular[0].neden}`);
    }
  }
}
console.log(`alıntı: ${bulunan}/${alinti} (${hedefler.size} kanun, ${madde} madde)`);
hata ||= bulunan !== alinti;

// 2. dipnot kayması: hiçbir madde değişmiş görünmemeli
let [izli, kayan] = [0, 0];
for (const [no, maddeler] of hedefler) {
  const temel = (await kanunuKarsilastir(tamMetin(no), maddeler, {})).yeni;
  const kaymis = (await kanunuKarsilastir(kaydir(tamMetin(no)), maddeler, temel)).yeni;
  for (const { madde: m } of maddeler) {
    izli++;
    if (kaymis[m].iz !== temel[m].iz) {
      kayan++;
      console.log(`  dipnot kayınca değişmiş göründü: ${no} m.${m}`);
    }
  }
}
console.log(`dipnot kayması: ${izli} maddede ${kayan} yanlış değişiklik`);
hata ||= kayan > 0;

// 3. sayı değişikliği: maddedeki her sayı tek tek bir artırılır, her biri görülmeli (dipnot numaraları dışında)
let [sayi, kacan] = [0, 0];
for (const [no, maddeler] of hedefler) {
  for (const { madde: m } of maddeler) {
    const govde = kanunlar.get(no).find((x) => x.madde_no === m).metin;
    const olc = async (metin) => (await kanunuKarsilastir(`${metin}\nMADDE 9999- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`, [{ madde: m, alintilar: [] }], {}))?.yeni[m].iz; // yürütme maddesi olmayan metin yarım sayılır
    const temel = await olc(govde);
    const dipnotlar = new Set(Array.from(govde.matchAll(/\[(\d{1,3})\]/g), (e) => e[1]));
    for (const e of govde.matchAll(/(?<![\d[])\d+(?![\d\]])/g)) {
      if (e.index < 20 && /^\s*MADDE\s*$/iu.test(govde.slice(0, e.index))) continue; // maddenin kendi numarası
      if (dipnotlar.has(e[0]) && /\p{Ll}\.$/u.test(govde.slice(0, e.index)) && /^ *(?:\n|$)/.test(govde.slice(e.index + e[0].length))) continue; // ayraçsız dipnot
      sayi++;
      if ((await olc(`${govde.slice(0, e.index)}${BigInt(e[0]) + 1n}${govde.slice(e.index + e[0].length)}`)) === temel) {
        kacan++;
        console.log(`  görülmeyen sayı değişikliği: ${no} m.${m}, ${e.index}. karakter`);
      }
    }
  }
}
console.log(`sayı değişikliği: ${sayi} değişikliğin ${sayi - kacan} tanesi görüldü`);
hata ||= kacan > 0;

// 4. süre
const sure = async (no, maddeler) => {
  const metin = tamMetin(no);
  const s = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    await kanunuKarsilastir(metin, maddeler, {});
    s.push(performance.now() - t);
  }
  console.log(`süre: ${no}, ${metin.length} karakter, ${maddeler.length} madde: ortanca ${s.sort((a, b) => a - b)[2].toFixed(0)} ms, en uzun ${s[4].toFixed(0)} ms`);
};
for (const [no, maddeler] of hedefler) await sure(no, maddeler);
const uzun = [...kanunlar].filter(([, m]) => m.length > 0).reduce((a, b) => (b[1].reduce((n, m) => n + m.metin.length, 0) > a[1].reduce((n, m) => n + m.metin.length, 0) ? b : a))[0];
for (const n of [4, 14]) for (const no of new Set(["6102", uzun])) await sure(no, kanunlar.get(no).filter((m) => /^\d+$/.test(m.madde_no)).filter((_, i, l) => i % Math.floor(l.length / n) === 0).slice(0, n).map((m) => ({ madde: m.madde_no, alintilar: [] })));

process.exitCode = hata ? 1 : 0;
