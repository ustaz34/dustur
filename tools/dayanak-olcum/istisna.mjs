// İstisna cümlelerinin isabeti (`gateway/src/karsi-tez/istisna.ts`; tasarım 2026-12-23 §6.4). İstisna cümlesi çıkan rastgele maddeleri basar; bakan kişi her alıntı için üç şeye bakar:
//   1. Cümle bir istisna bildiriyor mu (kuralın kapsamından bir hâli ayırıyor, kuralı sınırlıyor ya da başka bir hükmü saklı tutuyor)? «Yalnız» anlamındaki «ancak» ve yer bildiren «dışında» yanlıştır.
//   2. Alıntı bütün mü (başı ve sonu eksik değil, değişiklik notu taşımıyor)?
//   3. Fıkra numarası doğru mu? «-» (bilinmiyor) yanlış sayılmaz, sayısı ayrıca yazılır.
// Madde ancak bütün alıntıları doğruysa doğrudur. İki sayı ayrı yazılır: dar okumada tartışmalı alıntı yanlış, geniş okumada doğru sayılır. Tartışmalı: hesaptan ya da süreden düşülen «hariç», maddenin tek kuralı olan
// «uygulanmaz», yasağı yineleyen ya da kapsam tanımlayan «dışında», önceki kurala sınır değil ek getiren «ancak» ve «şu kadar ki». Eşik dar sayıya uygulanır: 100 maddenin en az 85'i; tutmazsa `ISTISNA_ACIK` false kalır. Kuralı geliştirirken ölçüm tohumunun ilk 3.000 maddesine bakmayın; kural değişince yeni tohum kullanın.
//
// Ağa çıkmaz, dosya yazmaz. Mevzuat metni kamuya açıktır, ekrana basılır. Okumayı ajan yapar; hukukçu onayı değildir.
//   node tools/dayanak-olcum/istisna.mjs --durum <tools/arsiv-olcum/.durum dizininin mutlak yolu> --tohum 20261226 [--adet 100]
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { parseArgs } from "node:util";

import { GATEWAY_SRC, modul, veriYok } from "../ozet-olcum/lib.mjs";

const { values: a } = parseArgs({ options: { durum: { type: "string" }, tohum: { type: "string" }, adet: { type: "string", default: "100" } } });
if (a.durum === undefined || !isAbsolute(a.durum) || !/^\d+$/.test(a.tohum ?? "") || !/^[1-9]\d*$/.test(a.adet)) {
  console.error("kullanım: node tools/dayanak-olcum/istisna.mjs --durum <.durum dizininin mutlak yolu> --tohum <tam sayı> [--adet 100]");
  process.exit(2);
}
const dosya = join(a.durum, "maddeler.json");
if (!existsSync(dosya)) veriYok(dosya);
const { istisnaCumleleri } = await modul(GATEWAY_SRC, "karsi-tez/istisna.ts");

/** Sabit tohumlu rastgele (mulberry32). */
function rastgele(s) {
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const zar = rastgele(Number(a.tohum));
/** Sıra kuraldan bağımsızdır: kural değişince aynı maddeler aynı sırada kalır. */
const maddeler = JSON.parse(readFileSync(dosya, "utf8"))
  .filter((m) => m.tur === "KANUN" || m.tur === "KHK")
  .map((m) => [zar(), m])
  .sort((x, y) => x[0] - y[0])
  .map(([, m]) => m);

const tek = (s) => s.replace(/\s*\n\s*/g, " ⏎ ").replace(/[^\S\n]+/g, " ");
let secilen = 0;
let bakilan = 0;
let cumle = 0;
let numarasiz = 0;
for (const m of maddeler) {
  if (secilen === Number(a.adet)) break;
  bakilan++;
  const l = istisnaCumleleri(m.metin);
  if (l.length === 0) continue;
  console.log(`\n${++secilen}. ${m.mevzuat_no} m.${m.madde_no}`);
  let ara = 0;
  for (const { fikra, alinti } of l) {
    const yer = m.metin.indexOf(alinti, ara);
    if (yer < 0) throw new Error(`alıntı metinde birebir geçmiyor: ${m.mevzuat_no} m.${m.madde_no}`);
    ara = yer + alinti.length;
    cumle++;
    if (fikra === null) numarasiz++;
    // Fıkra numarasını denetlemek için alıntıya kadarki satır başları; anlamı denetlemek için alıntının önündeki ve ardındaki metin.
    const satirlar = m.metin.slice(0, ara).split("\n").filter((s) => s.trim() !== "");
    console.log(`   satırlar: ${satirlar.map((s) => tek(s).slice(0, 28)).join(" | ")}`);
    console.log(`   [${fikra ?? "-"}] …${tek(m.metin.slice(Math.max(0, yer - 170), yer))}◆${tek(alinti)}◆${tek(m.metin.slice(ara, ara + 30))}`);
  }
}
console.log(`\ntohum ${a.tohum}: ${bakilan} maddeye bakıldı, ${secilen} maddede ${cumle} cümle; fıkrası yazılmayan ${numarasiz}`);
