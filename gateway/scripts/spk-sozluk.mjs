// SPK bülteninin kapalı sözlüğü: `src/kaynak/spk-sozluk.json` (okuyan: `src/kaynak/spk-bulteni.ts`). Reklam ve karar sözlüklerine EKTİR: yalnız ikisinde de olmayanı taşır, kapıda üçü birleşir.
//
//   node scripts/spk-sozluk.mjs --kararlar <dizin> [--onbellek <dizin>] [--cikti <dosya>] [--liste]
//
//   --kararlar   yayımlanmış yargı kararlarının yerel önbelleği (`karar-sozluk.mjs`teki gibi; git dışında). Yalnız kişi sözünün ardından büyük harfle yazılan sözcükleri «belirsiz» yapmak için okunur.
//   --onbellek   mevzuat tohumunun dizini (varsayılan `.tohum-onbellek`); tohum indirilmez
//   --liste      yazmaz, sözlüğe girenleri basar: her üretimden sonra elle okunur
//
// OLAĞAN SÖZCÜK: 6362 sayılı Kanun'da küçük harfle geçiyor; ya da sermaye piyasasını çevreleyen kanunlarda en az `EN_AZ_CEVRE` kez; ya da mevzuatın tamamında en az `EN_AZ_MEVZUAT` kez. SPK bülteninden sözcük alınmaz: eksik sözcüğün bedeli bir maskedir.
// Tohumda tebliğ yoktur; yalnız tebliğlerde geçen terim ancak öbekle görünür (`spk/obekler.txt`).
// ÇEKİMLİ BİÇİM: bilinen bir kökün çekimi olan sözcük yazılmaz, kapı kökünden tanır (`kapali-sozluk.ts: cekimliMi`; buradaki eşi aynıdır, `test/kaynak/spk-sozluk.test.ts` kilitler). Kuralın açacağı her ad `belirsiz`e yazılır.
// BELİRSİZ: ad ya da soyadı da olan (`reklam/adlar.txt`, `karar/adlar-ek.txt`) ya da kararlarda kişi sözünün ardından yazılmış sözcük. Yalnız ad olarak kullanılan sözcük hiçbir yoldan girmez.
// SOYADI: `spk/adlar-ek.txt`; olağan anlamıyla açık olan ama soyadı da olabilen sözler. Küçük harfle ve uzun öbeğin içinde görünür, büyük harfle tek başına hiçbir yerde görünmez.
// UNVAN: yalnız şirket ya da fon ekiyle biten unvanın içinde görünen sözler.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

import { kararSozcukleri } from "./karar-sozluk.mjs";
import { ONBELLEK_DIZINI, TOHUM, tohumYukle } from "./kural-dogrula/tohum.mjs";
import { AD_DEGIL, adlar, DURUM, GIRMEZ, IKI_HARFLI, katla, KUCUK_SOZCUK, sade } from "./reklam-sozluk.mjs";

const BURASI = dirname(fileURLToPath(import.meta.url));
const KAYNAK = join(BURASI, "..", "src", "kaynak");
const VARSAYILAN_CIKTI = join(KAYNAK, "spk-sozluk.json");
/** Boy sınırı: paketin toplamına girer. */
const AZAMI_BAYT = 15 * 1024;

const SERMAYE_PIYASASI = "6362";
/** Bültende anılan ya da dili bültende geçen kanunlar: ticaret, bankacılık, finansal kiralama, ödeme, bireysel emeklilik, aklama, denetim, kooperatif, sigorta, borç yönetimi, vergi, elektrik piyasası, borçlar. */
const CEVRE = new Set("6362 6102 5411 6361 6493 4632 5549 3568 1163 5684 4059 4749 1567 5941 5520 6446 6098".split(" "));
const [EN_AZ_CEVRE, EN_AZ_MEVZUAT] = [6, 80];
/** Mevzuatta bundan çok geçen sözcük kişi sözünün ardında yazıldı diye belirsiz sayılmaz (`karar-sozluk.mjs`). */
const GENEL_MEVZUAT = 300;

/** Beş harfe kadar olan sözcük kapıda belirsiz sayılır; bunlar sayılmaz: bültenin her cümlesinde olağan anlamıyla geçen, soyadı olarak kullanılmayan terimler. `karar-sozluk.json`un `muaf`ına ektir. */
const MUAF =
  "pay payı payın paya payda paylı paylar fon fonu fona fonun borsa ihraç kurul kurum izin izni satış satım alım bedel oran oranı tutar tutarı fiyat fiyatı hisse nakit yurt içi dışı halka arz arzı yeni sahip tavan tavanı değer değeri kâr zarar süre süreli aylık yıllık türü usul esas uygun tescil ilişkin olumlu bağlı içsel " +
  "bir iki üç dört beş altı yedi sekiz dokuz on gün günü ay yıl birinci ikinci üçüncü dördüncü beşinci altıncı yedinci sekizinci dokuzuncu onuncu";

/** Ad listelerinde olup köküyle çekim eki gibi görünen adların yazımı. Listeye yeni ad girince eksik kalanı `uret` söyler. */
const CEKIMLI_ADLAR = "gündemi gündelik yaşayan";

// `kapali-sozluk.ts`teki `EK`, `EYLEM_EKI` ve `cekimliMi`nin eşi.
export const EK = /^(?:l[ıiuü][kğ])?(?:l[ae]r)?(?:[ıiuü]m[ıiuü]z)?(?:[ns]?[ıiuü])?(?:n?[ıiuü]?n|n[ıiuü]|[ny]?[ae]|n?[dt][ae]n?|[yn]?l[ae]|n?c[ae]|[dt][ae]ki)?$/;
export const EYLEM_EKI = /^(?:m[ıi]ş|y[ae]n|d[ıi][kğ]|y[ae]c[ae][kğ])/;
/** `e`: ekleri okuyan kalıplar; ad listeleri `sade` yazıldığından onlar için sadeleştirilmiş eşi verilir. */
export function cekimliMi(w, kokler, e = [EK, EYLEM_EKI, "ğ"]) {
  if (w.length < 7) return false;
  for (let i = Math.max(4, w.length - 12); i < w.length; i++) {
    const [kok, ek] = [w.slice(0, i), w.slice(i)];
    const eylem = /m[ae]$/.test(kok) && (kokler.has(kok) || ["sı", "si"].some((x) => kokler.has(kok + x))) && e[1].test(ek) && e[0].test(ek.replace(e[1], ""));
    if (eylem || (kokler.has(kok) ? e[0].test(ek) : kok.endsWith(e[2]) && e[0].test(ek) && kokler.has(`${kok.slice(0, -1)}k`))) return true;
  }
  return false;
}
const SADE_EKLER = [new RegExp(EK.source.replace("[ıiuü][kğ]", "[iu][kg]").replaceAll("ıiuü", "iu")), new RegExp(EYLEM_EKI.source.replace("ş", "s").replaceAll("ğ", "g").replaceAll("[ıi]", "i")), "g"];

const satirlar = (ad) => readFileSync(join(BURASI, "spk", ad), "utf-8").split(/\r?\n/).map((s) => s.trim());
/** Sıralı sözler; öncekiyle ortak başı bir büyük harfle yazılır (`A` 0, `B` 1): `ihraç ihraççı ihraçtan` → `AihraçFçıFtan`. */
const kisalt = (sozler) => sozler.map((w, i) => { const o = sozler[i - 1] ?? ""; let n = 0; while (n < 25 && n < o.length && o[n] === w[n]) n++; return String.fromCharCode(65 + n) + w.slice(n); }).join("");
/** Listeler paketin payını aşmasın diye sıkıştırılır; açan `spk-bulteni.ts: listeleriAc`. Okunur hâlleri: `spk/obekler.txt`, soyadı da olanlar `spk/adlar-ek.txt`, sözcükler `--liste` çıktısı. Türkçe harfler tek baytlık imlerle yazılır. */
function sikistir(listeler) {
  const metin = listeler.map(kisalt).join("\n");
  if (/[!-&]/.test(metin) || /[^\x00-\x7Fçğıöşü]/.test(metin)) throw new Error("listelerde kodlanamayan karakter var");
  return deflateRawSync(metin.replace(/[çğıöşü]/g, (h) => String.fromCharCode(33 + "çğıöşü".indexOf(h))), { level: 9 }).toString("base64");
}
const sirala = (s) => [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const oku = (ad) => JSON.parse(readFileSync(join(KAYNAK, ad), "utf-8"));

/** `# ==` satırları dosyayı böler: öbekler, tek sözcükler, unvan sözleri, sütun başlığı sözleri, kanal adının bağ sözleri, eylem kökleri, başlık sonları. */
function obekleriOku() {
  const parcalar = [[]];
  for (const s of satirlar("obekler.txt").slice(1)) {
    if (s.startsWith("# ==")) parcalar.push([]);
    else if (s !== "" && !s.startsWith("#")) parcalar.at(-1).push(s);
  }
  const [obekler, ...sozler] = parcalar.filter((p) => p.length > 0);
  const [tekler, unvan, sutun, kanalBagi, eylemler, baslikSonu] = sozler.map((p) => p.flatMap((s) => s.split(/\s+/)));
  return { obekler, tekler, unvan, sutun, kanalBagi, eylemler, baslikSonu };
}

async function mevzuatSozcukleri(onbellek) {
  const [hepsi, cevre, spk] = [new Map(), new Map(), new Map()];
  const ekle = (sayi, w) => sayi.set(w, (sayi.get(w) ?? 0) + 1);
  for (const [anahtar, metinler] of await tohumYukle({ onbellek, indir: false })) {
    const no = anahtar.split("|")[1];
    for (const m of metinler.join("\n").matchAll(KUCUK_SOZCUK)) {
      const w = katla(m[0]);
      ekle(hepsi, w);
      if (CEVRE.has(no)) ekle(cevre, w);
      if (no === SERMAYE_PIYASASI) ekle(spk, w);
    }
  }
  return { hepsi, cevre, spk };
}

export async function uret({ kararlar, onbellek = ONBELLEK_DIZINI }) {
  const [reklam, karar] = [oku("reklam-sozluk.json"), oku("karar-sozluk.json")];
  const bilinen = new Set([reklam.olagan, reklam.belirsiz, karar.olagan, karar.belirsiz].flatMap((s) => s.split(" ")));
  const ad = adlar();
  const ek = new Set(readFileSync(join(BURASI, "karar", "adlar-ek.txt"), "utf-8").split(/\r?\n/).filter((s) => !s.startsWith("#")).flatMap((s) => s.trim().split(/\s+/)).filter(Boolean));
  const adMi = (w) => [ad.onAd, ad.soyadi, ek].some((k) => k.has(sade(w)));
  const ekliAd = (w) => !AD_DEGIL.has(w) && [1, 2, 3, 4].some((n) => sade(w).length - n > 2 && DURUM.test(sade(w).slice(-n)) && ad.onAd.has(sade(w).slice(0, -n)));
  const { karar: kararSayisi, kisi } = kararSozcukleri(kararlar);
  if (kararSayisi < 1_000) throw new Error(`${kararlar}: ${kararSayisi} karar okundu, en az 1.000 beklenir`);
  const { hepsi, cevre, spk } = await mevzuatSozcukleri(onbellek);
  if (spk.size < 1_000) throw new Error(`tohumda ${SERMAYE_PIYASASI} sayılı Kanun okunamadı`);
  const kullanilabilir = (w) => !ad.yalniz.has(sade(w)) && !GIRMEZ.has(w) && (w.length > 2 || IKI_HARFLI.has(w)) && !bilinen.has(w);
  const secilen = [...hepsi].filter(([w, n]) => (spk.has(w) || (cevre.get(w) ?? 0) >= EN_AZ_CEVRE || n >= EN_AZ_MEVZUAT) && kullanilabilir(w)).map(([w]) => w);
  const kisiMi = (w) => adMi(w) || ekliAd(w) || (kisi.has(w) && (hepsi.get(w) ?? 0) < GENEL_MEVZUAT);
  const muaf = new Set(`${karar.muaf} ${MUAF}`.split(" "));
  const adli = new Set([reklam.belirsiz, karar.belirsiz].flatMap((s) => s.split(" ")).filter((w) => !muaf.has(w)));
  // Kapının bildiği kökler; ek sözcükler kısadan uzuna eklenir: kök her zaman daha kısadır.
  const kokler = new Set([...muaf, ...[reklam.olagan, karar.olagan].flatMap((s) => s.split(" ")).filter((w) => !adli.has(w))]);
  const olagan = [];
  for (const w of secilen.filter((s) => !kisiMi(s)).sort((a, b) => a.length - b.length)) {
    if (cekimliMi(w, kokler)) continue;
    olagan.push(w);
    kokler.add(w);
  }
  // Kökünden türediği için açılacak olan, ama ad da olan sözcükler.
  const turemis = [...new Set([...hepsi.keys(), ...kisi])].filter((w) => !bilinen.has(w) && kisiMi(w) && cekimliMi(w, kokler));
  const belirsiz = [...new Set([...secilen.filter(kisiMi), ...turemis, ...CEKIMLI_ADLAR.split(" ")])];
  const [sadeKokler, kapali] = [new Set([...kokler].map(sade)), new Set([...adli, ...belirsiz].map(sade))];
  const acilan = [...ad.yalniz, ...ad.onAd, ...ad.soyadi, ...ek].map(sade).filter((w) => !kapali.has(w) && cekimliMi(w, sadeKokler, SADE_EKLER));
  if (acilan.length > 0) throw new Error(`çekim kuralı şu adları açıyor, CEKIMLI_ADLAR'a yazımını ekleyin: ${[...new Set(acilan)].join(", ")}`);

  const { obekler, tekler, unvan, sutun, kanalBagi, eylemler, baslikSonu } = obekleriOku();
  const adOlan = [
    ...[...obekler, ...tekler].filter((o) => {
      const w = o.replace(/[+,]/g, "").split(/\s+/).map(katla);
      return w.some((s) => ad.yalniz.has(sade(s))) || (w.length === 1 && adMi(w[0]));
    }),
    ...unvan.filter((w) => ad.yalniz.has(sade(w))),
  ];
  if (adOlan.length > 0) throw new Error(`spk/obekler.txt: kişi adı da olabilir: ${adOlan.join(", ")}`);
  for (const [adi, liste] of Object.entries({ obekler, tekler, unvan, sutun, kanalBagi, eylemler, baslikSonu })) {
    const yinelenen = liste.filter((o, i) => liste.indexOf(o) !== i);
    if (yinelenen.length > 0) throw new Error(`spk/obekler.txt: yinelenen (${adi}): ${yinelenen.join(", ")}`);
  }
  const oncekiler = new Set([...reklam.obekler, ...karar.obekler, ...karar.tekler.split(" ")].map(katla));
  const yeni = (liste) => sirala(liste.filter((o) => !oncekiler.has(katla(o))));
  const soyadlari = sirala(satirlar("adlar-ek.txt").filter((s) => !s.startsWith("#")).flatMap((s) => s.split(/\s+/)).filter(Boolean));
  if (new Set(soyadlari).size !== soyadlari.length || soyadlari.some((w) => w !== katla(w))) throw new Error("spk/adlar-ek.txt: yinelenen ya da küçük harfle yazılmamış söz");
  // Sıra kapıdakiyle aynıdır (`spk-bulteni.ts: suzgec`).
  const listeler = [sirala(olagan), sirala(unvan), yeni(obekler), soyadlari, sirala(belirsiz), yeni(tekler), sirala(new Set(MUAF.split(" ").map(katla))), sirala(sutun), sirala(kanalBagi), sirala(eylemler), sirala(baslikSonu)];
  return { karar: kararSayisi, listeler, sozluk: { tohum_sha256: TOHUM.sha256, sikisik: sikistir(listeler) } };
}

async function main(argumanlar) {
  const secim = { onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--liste") secim.liste = true;
    else if (["--kararlar", "--onbellek", "--cikti"].includes(a) && argumanlar[i + 1] !== undefined) secim[a.slice(2)] = resolve(argumanlar[++i]);
    else throw new Error(`bilinmeyen seçenek: ${a}`);
  }
  if (secim.kararlar === undefined || !existsSync(secim.kararlar)) throw new Error("--kararlar <dizin> gerekir (karar önbelleği git dışındadır)");
  const { sozluk, listeler: [olagan, unvan, obekler, , belirsiz, tekler], karar } = await uret(secim);
  const metin = `${JSON.stringify(sozluk, null, 1)}\n`;
  const boy = Buffer.byteLength(metin);
  if (secim.liste) console.log(`BELİRSİZ\n${belirsiz.join(" ")}\n\nOLAĞAN\n${olagan.join(" ")}`);
  console.log(`${karar} karar · olağan ${olagan.length} · belirsiz ${belirsiz.length} · tek söz ${tekler.length} · unvan ${unvan.length} · öbek ${obekler.length} · ${boy} bayt`);
  if (boy > AZAMI_BAYT) throw new Error(`sözlük ${boy} bayt, sınır ${AZAMI_BAYT}`);
  if (!secim.liste) writeFileSync(secim.cikti, metin);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
