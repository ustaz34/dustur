// Kaynak nöbetinin ölçümü (`gateway/src/uyum/nobet.ts`): kuralların ve süre dosyalarının alıntıları gerçek kanun metninde bulunuyor mu, metin `metin_sha256`yı tutuyor mu, dipnot kayması ve sayı değişikliği doğru
// ayrılıyor mu, D1 satırı kaç bayt,
// en uzun kanun ne kadar sürüyor?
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
const { maddeAyiklaDetay } = await modul(GATEWAY_SRC, "araclar/madde-ayikla.ts");
const [katalog, sureler] = ["kurallar.json", "sureler.json"].map((ad) => JSON.parse(readFileSync(join(GATEWAY_SRC, "uretilen", ad), "utf8")));
const hedefler = dayanilanKanunlar(katalog, sureler);

const belgeler = new Map();
for (const m of JSON.parse(readFileSync(dosya, "utf8"))) {
  if (m.tur !== "KANUN" || typeof m.metin !== "string") continue;
  if (!belgeler.has(m.mevzuat_id)) belgeler.set(m.mevzuat_id, []);
  belgeler.get(m.mevzuat_id).push(m);
}
const birlestir = (maddeler) => maddeler.flatMap((m) => [...(m.madde_baslik ? [m.madde_baslik] : []), m.metin]).join("\n");
/** Kanun numarası → maddeleri, belge sırasıyla. Numara 1960'ta yeniden başladı (iki ayrı 657 var): dayanılan maddelerin hepsini taşıyan belge alınır. */
const kanunlar = new Map();
for (const maddeler of belgeler.values()) {
  const no = maddeler[0].mevzuat_no;
  const aranan = hedefler.get(no) ?? [];
  if (aranan.length > 0 && !aranan.every(({ madde }) => maddeAyiklaDetay(birlestir(maddeler), madde).tur === "bulundu")) continue;
  if (aranan.length > 0 && kanunlar.has(no)) throw new Error(`${no} sayılı iki belge de dayanılan maddeleri taşıyor`);
  kanunlar.set(no, maddeler);
}
for (const no of hedefler.keys()) if (!kanunlar.has(no)) throw new Error(`${no} sayılı kanun görüntüde yok ya da dayanılan maddesi eksik`);
const tamMetin = (no) => birlestir(kanunlar.get(no));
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
      const s = await kanunuKarsilastir(metin, [{ madde: m.madde, alintilar: [{ ...a, metin_sha256: null }] }], {}); // iz yok: yalnız alıntıya bakılır
      if (s !== null && s.bulgular.length === 0) bulunan++;
      else console.log(`  bulunamadı: ${a.kimlik} (${no} m.${m.madde}): ${s === null ? "madde_yok" : s.bulgular[0].neden}`);
    }
  }
}
console.log(`alıntı: ${bulunan}/${alinti} (${hedefler.size} kanun, ${madde} madde)`);
hata ||= bulunan !== alinti;

// 2. ilk okuma: her madde `metin_sha256`yı tutmalı. Bütün dipnotlar kayınca sonraki okumada hiçbiri değişmiş görünmemeli; ilk okumadan önce kaymışsa yerinde sayı durabilecek imler tanınmaz (`izTutuyor`), sayılır, hata değildir
const izli = [...hedefler.values()].flat().length;
/** `onceki`den sonra `metin`i okuyan nöbetin işaretleyeceği maddeler. */
const farkli = async (metin, onceki) => {
  const adlar = new Set();
  for (const [no, maddeler] of hedefler) for (const b of (await kanunuKarsilastir(metin(no), maddeler, onceki[no] ?? {})).bulgular) adlar.add(`${no} m.${b.madde}: ${b.neden}`);
  return [...adlar];
};
const ilkOkuma = {};
for (const [no, maddeler] of hedefler) ilkOkuma[no] = (await kanunuKarsilastir(tamMetin(no), maddeler, {})).yeni;
const kaymis = (no) => kaydir(tamMetin(no));
for (const [ad, metin, onceki, hepsiTutmali] of [["ilk okuma", tamMetin, {}, true], ["ilk okuma, dipnotlar kaymış", kaymis, {}, false], ["sonraki okuma, dipnotlar kaymış", kaymis, ilkOkuma, true]]) {
  const f = await farkli(metin, onceki);
  console.log(`${ad}: ${izli} maddenin ${izli - f.length} tanesi doğrulanmış metin`);
  for (const x of f) console.log(`  farklı göründü: ${x}`);
  hata ||= hepsiTutmali && f.length > 0;
}

// 3. sayı değişikliği: maddedeki her sayı tek tek bir artırılır, her biri görülmeli (dipnot numaraları dışında)
let [sayi, kacan] = [0, 0];
for (const [no, maddeler] of hedefler) {
  for (const { madde: m } of maddeler) {
    const govde = kanunlar.get(no).find((x) => x.madde_no === m)?.metin ?? maddeAyiklaDetay(tamMetin(no), m).metin; // 7201 m.7/A görüntüde 7. maddenin içindedir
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

// 4. D1 satırı: ilk okumadan sonraki kayıtlar, işaretsiz ve her kural her maddesiyle işaretli
const satir = { surum: 1, kanunlar: {}, degisenler: {} };
for (const no of hedefler.keys()) satir.kanunlar[no] = { mevzuat_id: "100000", kunye_gunu: "2027-01-01", son_okuma: "2027-01-01", bicim: null, engel: null, maddeler: ilkOkuma[no] };
const bayt = () => Buffer.byteLength(JSON.stringify(satir));
const isaretsiz = bayt();
for (const [no, maddeler] of hedefler) {
  for (const { madde: m, alintilar } of maddeler) for (const a of alintilar) (satir.degisenler[a.kimlik] ??= { maddeler: {}, ilk_gorulme: "2027-01-01" }).maddeler[`${no} m.${m}`] = { neden: "metin_degisti", metin: a.metin_sha256.slice(0, 16) };
}
console.log(`satır: işaretsiz ${isaretsiz} bayt, hepsi işaretliyken ${bayt()} bayt`);

// 5. süre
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
