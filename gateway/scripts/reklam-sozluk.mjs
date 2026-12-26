// Reklam Kurulu gerekçesinin kapalı sözlüğü: `src/kaynak/reklam-sozluk.json` (okuyan: `src/kaynak/reklam-bulteni.ts`). Sözlükte olmayan sözcük kapıda gösterilmez.
//
//   node scripts/reklam-sozluk.mjs --kume <dizin> [--onbellek <dizin>] [--cikti <dosya>] [--liste]
//
//   --kume       geliştirme kümesi: `kurum_karari_getir` yanıtlarının kayıtları (`yanit-*.json`). Kişi adı taşır, git dışındadır; bu yüzden CI'da üretilemez, eşlik denetimi yoktur.
//   --onbellek   mevzuat tohumunun dizini (varsayılan `.tohum-onbellek`); tohum indirilmez
//   --liste      yazmaz, sözlüğe girenleri kümelere ayırıp basar: her üretimden sonra elle okunur
//
// OLAĞAN SÖZCÜK. İki kapıdan biri: (1) gerekçe bölümünde, tırnak ve adres dışında, en az 3 bültenin en az 5 kararında küçük harfle geçiyor; (2) ilgili mevzuatın metninde küçük harfle en az 8 kez geçiyor.
// Yalnız ad olarak kullanılan sözcük (`reklam/adlar.txt`, ilk küme) hiçbir yoldan girmez.
// BELİRSİZ. Olağan sözcüklerden ad ya da soyadı da olanlar (`adlar.txt`, öbür kümeler; ön adlarda durum eki almış yazım da): kapıda ayrı kurala bağlıdır.
// ÖBEK. `reklam/obekler.txt`: elle seçilmiş kurum, mevzuat, ülke ve açılış sözleri. Burada denetlenir: yalnız ad olan sözcük ve tek başına belirsiz sözcük taşıyan öbek hatadır.
//
// Yazım: Türkçe küçük harf, şapkasız (`hâkim` → `hakim`); kapı metni de öyle karşılaştırır.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ONBELLEK_DIZINI, TOHUM, tohumYukle } from "./kural-dogrula/tohum.mjs";

const BURASI = dirname(fileURLToPath(import.meta.url));
const VARSAYILAN_CIKTI = join(BURASI, "..", "src", "kaynak", "reklam-sozluk.json");
/** Boy sınırı: paketin toplamına girer. */
const AZAMI_BAYT = 80 * 1024;

const EN_AZ_BULTEN = 3;
const EN_AZ_KARAR = 5;
const EN_AZ_MEVZUAT = 8;

/** Reklam Kurulu kararlarının dayandığı ya da andığı mevzuat: tüketici, elektronik ticaret, sağlık, gıda, tütün ve alkol, yayın, banka, turizm, öğretim, meslek kuralları. */
const ILGILI_MEVZUAT = new Set(
  "6502 6563 6585 5651 7223 5326 4054 6769 5846 6698 1219 3359 5324 1262 5193 6197 2219 3224 6023 412578 663 2238 5996 6343 5199 5262 5977 4207 4250 4733 6112 5809 5464 5411 5684 7258 5602 1618 2634 7464 5580 1136 5627".split(" "),
);

/** İki harfli olağan sözcükler. Öbür iki harfliler ek kırıntısıdır (`Kanun’ un`) ya da kısaltmadır, girmez. */
export const IKI_HARFLI = new Set("ad ağ ay az da de ek el en ev iş ki mi ne on ya ye ve vb md su".split(" "));
/** Olağan sözcük ama gösterilmez: ek kırıntısı ve adres sözü. */
export const GIRMEZ = new Set("nca ncı nci ndan nde nın nin nün nun lardan mes cadde caddesi sokak sokağı mahalle mahallesi bulvarı apartmanı".split(" "));

export const katla = (s) => s.normalize("NFC").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/i\u0307/g, "i").replace(/[âîû]/g, (h) => ({ â: "a", î: "i", û: "u" })[h]);
export const sade = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");
const satirlar = (ad) => readFileSync(join(BURASI, "reklam", ad), "utf-8").split(/\r?\n/).map((s) => s.trim());
export const KUCUK_SOZCUK = /(?<![\p{L}\p{M}\p{N}'’])\p{Ll}[\p{Ll}\p{M}]+(?![\p{L}\p{M}\p{N}])/gu;
/** Ön adın aldığı durum ekleri (`sade`): `eserin`, `onura`. */
export const DURUM = /^(?:n?[iu]n|[yn]?[iu]|[yn]?[ae]|n?[dt][ae]n?)$/;
/** Durum eki almış ön ada benzeyen ama ad olarak kullanılmayan sözcükler. */
export const AD_DEGIL = new Set("göre altına altında ekinde ekinin bilginin hakkına hakkında hakkındaki hakkından hakkını hakkının eylemi alımı onaya onayı uyarı beşte kara".split(" "));

/** `# ` ile başlayan satırlar açıklamadır; `# yalnız ad` kümesi ile öbürleri ayrı döner. */
export function adlar() {
  const kumeler = [];
  for (const s of satirlar("adlar.txt")) {
    if (s.startsWith("#")) kumeler.push(new Set());
    else for (const w of s.split(/\s+/).filter(Boolean)) kumeler.at(-1).add(w);
  }
  const [yalniz, onAd, soyadi] = kumeler.filter((k) => k.size > 0);
  return { yalniz, onAd, soyadi };
}

/** Kayıtlardaki bültenler: sayı → bütün metin. Sayfalar devam imleciyle bağlanır; zinciri kopan bültenin okunan başı alınır. */
function bultenler(dizin) {
  const sayfalar = new Map();
  for (const dosya of readdirSync(dizin).filter((d) => /^yanit-.*\.json$/.test(d))) {
    const { arac, girdi, zarf } = JSON.parse(readFileSync(join(dizin, dosya), "utf-8"));
    if (arac !== "kurum_karari_getir" || girdi.kurum !== "reklam" || girdi.sorgu || girdi.max_tokens || zarf?.belgeler?.length !== 1) continue;
    const [b] = zarf.belgeler;
    if (!sayfalar.has(b.kunye.sayi)) sayfalar.set(b.kunye.sayi, new Map());
    sayfalar.get(b.kunye.sayi).set(girdi.devam_imleci ?? "", { metin: b.metin, sonraki: b.devam_imleci ?? null });
  }
  return new Map(
    [...sayfalar].map(([sayi, s]) => {
      let metin = "";
      for (let p = s.get(""); p !== undefined; p = p.sonraki === null ? undefined : s.get(p.sonraki)) metin += p.metin;
      return [sayi, metin];
    }),
  );
}

/** Kararların gerekçe bölümleri; tırnak içi, maske ve adres atılmıştır. */
const gerekceler = (bulten) =>
  bulten
    .split(/^## /m)
    .flatMap((k) => k.split(/^Değerlendirme\/Karar ?: ?/m).slice(1, 2))
    .map((g) => g.replace(/[“”"][^“”"]*[“”"]/g, " ").replace(/\[[^\]]{2,20}\]/g, " ").replace(/\S*(?:[@#_]|:\/\/|www\.|\p{L}\.\p{Ll}{2})\S*/gu, " "));

function gerekceSozcukleri(kume) {
  const gecis = new Map();
  for (const [sayi, metin] of kume)
    for (const g of gerekceler(metin))
      for (const w of new Set([...g.matchAll(KUCUK_SOZCUK)].map((m) => katla(m[0])))) {
        const s = gecis.get(w) ?? { karar: 0, bulten: new Set() };
        s.karar++;
        gecis.set(w, { ...s, bulten: s.bulten.add(sayi) });
      }
  return [...gecis].filter(([, s]) => s.karar >= EN_AZ_KARAR && s.bulten.size >= EN_AZ_BULTEN).map(([w]) => w);
}

async function mevzuatSozcukleri(onbellek) {
  const sayi = new Map();
  for (const [anahtar, metinler] of await tohumYukle({ onbellek, indir: false }))
    if (ILGILI_MEVZUAT.has(anahtar.split("|")[1]))
      for (const m of metinler.join("\n").matchAll(KUCUK_SOZCUK)) sayi.set(katla(m[0]), (sayi.get(katla(m[0])) ?? 0) + 1);
  return [...sayi].filter(([, n]) => n >= EN_AZ_MEVZUAT).map(([w]) => w);
}

const sirala = (s) => [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

export async function uret({ kume, onbellek = ONBELLEK_DIZINI }) {
  const ad = adlar();
  const adMi = (w) => ad.onAd.has(sade(w)) || ad.soyadi.has(sade(w));
  const ekliAd = (w) => {
    const s = sade(w);
    return !AD_DEGIL.has(w) && [1, 2, 3, 4].some((n) => s.length - n > 2 && DURUM.test(s.slice(-n)) && ad.onAd.has(s.slice(0, -n)));
  };
  const bulten = bultenler(kume);
  if (bulten.size < 10) throw new Error(`${kume}: ${bulten.size} bülten okundu, en az 10 beklenir`);
  const olagan = new Set([...gerekceSozcukleri(bulten), ...(await mevzuatSozcukleri(onbellek))].filter((w) => !ad.yalniz.has(sade(w)) && !GIRMEZ.has(w) && (w.length > 2 || IKI_HARFLI.has(w))));
  const belirsiz = new Set([...olagan].filter((w) => adMi(w) || ekliAd(w)));
  const obekler = satirlar("obekler.txt").filter((s) => s !== "" && !s.startsWith("#"));
  for (const o of obekler) {
    const w = o.replace(/[+,]/g, "").split(/\s+/);
    if (w.some((s) => ad.yalniz.has(sade(s))) || (w.length === 1 && adMi(w[0]))) throw new Error(`obekler.txt: «${o}» kişi adı da olabilir`);
  }
  if (new Set(obekler).size !== obekler.length) throw new Error("obekler.txt: yinelenen öbek var");
  return { bulten: bulten.size, sozluk: { tohum_sha256: TOHUM.sha256, olagan: sirala([...olagan].filter((w) => !belirsiz.has(w))).join(" "), belirsiz: sirala(belirsiz).join(" "), obekler: sirala(obekler) } };
}

async function main(argumanlar) {
  const secim = { onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--liste") secim.liste = true;
    else if (["--kume", "--onbellek", "--cikti"].includes(a) && argumanlar[i + 1] !== undefined) secim[a.slice(2)] = resolve(argumanlar[++i]);
    else throw new Error(`bilinmeyen seçenek: ${a}`);
  }
  if (secim.kume === undefined || !existsSync(secim.kume)) throw new Error("--kume <dizin> gerekir (geliştirme kümesi git dışındadır)");
  const { sozluk, bulten } = await uret(secim);
  const metin = `${JSON.stringify(sozluk, null, 1)}\n`;
  const boy = Buffer.byteLength(metin);
  if (secim.liste) console.log(`BELİRSİZ\n${sozluk.belirsiz}\n\nOLAĞAN\n${sozluk.olagan}`);
  console.log(`${bulten} bülten · olağan ${sozluk.olagan.split(" ").length} · belirsiz ${sozluk.belirsiz.split(" ").length} · öbek ${sozluk.obekler.length} · ${boy} bayt`);
  if (boy > AZAMI_BAYT) throw new Error(`sözlük ${boy} bayt, sınır ${AZAMI_BAYT}`);
  if (!secim.liste) writeFileSync(secim.cikti, metin);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
