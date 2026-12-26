// Mevzuat metnindeki dipnotlar. Madde metninde yalnız `[40]` imi durur, tanımı kanunun en sonundadır: tek madde isteğinde tanım düşerdi. HMK m.326/2'nin bir bölümü Anayasa Mahkemesince iptal
// edildi, metin olduğu gibi duruyor ve bunu yalnız dipnot söylüyor.
//
// ÖLÇÜLDÜ (Bedesten'in 21 tam metni ve 19 madde düğümü, 22 Aralık 2026):
//   - Tam metin: 1.058 tanımın hepsi satır başında `[n] ` ile başlar, metnin sonunda tek bloktur, 1'den artarak gider; her imin tanımı vardır. İm gövdede bir kez geçer, satır başına düştüğü görülmedi.
//   - Düğüm: tanımların bir bölümü kuyruktadır (5651 m.9: 41–43, 45–47) ya da hiç yoktur; kuyrukta imi o düğümde geçmeyen tanım da olabilir. Düğüm ile tam metnin numaraları farklı olabilir (213 m.353: 122–125 ve
//     123–126): madde ile tanımlar AYNI belgeden alınır.
//   - Yerel tohum (1.140 mevzuat): 7.971 im var, tanım yok.
// ÖLÇÜLMEDİ: mevzuat.gov.tr'nin dipnotlu metni (yedek kaynak). O da `htmlMetne`den geçer, satır başında boşluk kalmaz; tanımı `[n] ` ile başlamıyorsa im `bulunamayan`a düşer.

import { trKucuk } from "../turkce";

export interface Dipnot {
  no: number;
  metin: string;
  /** Tanım bir Anayasa Mahkemesi iptal (ya da yürürlüğü durdurma) kararını anıyor; iptal sonradan giderilmiş de olabilir. */
  aymIptali: boolean;
}
export interface DipnotSonucu {
  /** İmlerin metindeki sırasıyla, her numara bir kez. */
  dipnotlar: Dipnot[];
  /** Tanımı bulunamayan ya da hangi tanımın onun olduğu anlaşılmayan imler. */
  bulunamayan: number[];
}

/** 1: numara (kaynakta en büyüğü 365; `[2019]` im değildir); 2: aynı satırda ardından metin geliyorsa aradaki boşluk. */
const AYRAC = /\[([1-9][0-9]{0,2})\]([^\S\n]+(?=\S))?/g;
/** Numara en çok 999'dur; satır başındaki im sayısı bu sınırı aşan metinde dipnot bloğu aranmaz (bozuk metinde bellek sınırı). */
const AZAMI_TANIM_SATIRI = 10_000;

// Kalıplar Türkçe küçültülmüş tanımda aranır (`trKucuk`); `[iı]`: büyük harfli yazımda `I` ile `İ` karışabilir.
const MAHKEME = /anayasa\s+mahkemes[iı]|aym(?!\p{L})/u;
const IPTAL = /[iı]pt[aâ]l/;
/** «yürürlüğü», «yürürlüğünün» …; «yürürlüğe» değil. */
const YURURLUGU = /yürürlüğ(?!e)/;

/** Bilerek geniştir: kaçan iptal, fazladan uyarıdan kötüdür. */
function aymIptaliMi(tanim: string): boolean {
  const t = trKucuk(tanim);
  const yururluk = t.search(YURURLUGU);
  return MAHKEME.test(t) && (IPTAL.test(t) || (yururluk >= 0 && t.includes("durdur", yururluk)));
}

/** `bas`: satırın başı. `imli`: numarası metinde daha önce de geçiyor. `tanim`: bu metindeki bir imin tanımı ve nerede bittiği belli. */
type Satir = { no: number; bas: number; metin: string; imli: boolean; tanim: boolean };

/**
 * Metnin sonundaki dipnot bloğunun satırları. Blok, numarası sonradan bir satırın başında da geçen son satır içi imden sonraki ilk `[n] …` satırıyla başlar: gövdede satır başına düşmüş im (`[12] (2) …`) böylece
 * dışarıda kalır. Numaralar atlayabilir. Tanım sonraki satıra ya da metnin sonuna dek sürer. Numarası ilk kez geçen satır (`[25]`, 5651 m.8 düğümü) ile `[n] …` biçiminde olmayan satır (`[2]Anayasa …`) yalnız
 * öncekinin sınırıdır; ardından daha büyük numara gelmeyen satırın bittiği yer belirsizdir.
 */
export function dipnotBlogu(metin: string): Satir[] {
  const ilk = new Map<number, { yer: number; satirIci: boolean }>();
  const satirlar: { no: number; bas: number; govde: number; bicimli: boolean }[] = [];
  let sonIm = -1;
  for (const m of metin.matchAll(AYRAC)) {
    const no = Number(m[1]);
    const satirBasi = metin[m.index - 1] === "\n";
    const bicimli = satirBasi && m[2] !== undefined;
    const im = ilk.get(no);
    if (im === undefined) ilk.set(no, { yer: m.index, satirIci: !bicimli });
    if (!satirBasi) continue;
    if (satirlar.push({ no, bas: m.index, govde: m.index + m[0].length, bicimli }) > AZAMI_TANIM_SATIRI) return [];
    if (im?.satirIci) sonIm = Math.max(sonIm, im.yer);
  }
  const blokBasi = satirlar.find((s) => s.bicimli && s.bas > sonIm)?.bas ?? Infinity;
  const blok = satirlar.filter((s) => s.bas >= blokBasi);
  return blok.map(({ no, bas, govde, bicimli }, i) => {
    const sonraki = blok[i + 1];
    const imli = ilk.get(no)!.yer !== bas;
    return { no, bas, metin: metin.slice(govde, sonraki?.bas).trimEnd(), imli, tanim: imli && bicimli && (sonraki === undefined || sonraki.no > no) };
  });
}

/**
 * Gövdede birden çok kez im olarak geçen numaralar. Kaynakta her im bir kez geçer: yineleniyorsa metnin ardına kendi dipnotları olan başka bir metin eklenmiş olabilir, tanımın hangisinin olduğu anlaşılmaz. Tanımın
 * içindeki im sayılmaz, başka dipnota göndermedir. Ardından daha büyük numaralı tanım gelmeyen ilk satırdan sonrası ise yeniden gövde olabilir.
 */
function yinelenenImler(metin: string, blok: readonly Satir[]): Set<number> {
  const gecen = new Set<number>();
  const yinelenen = new Set<number>();
  const blokBasi = blok[0]?.bas ?? Infinity;
  const sonTanim = blok.find((s, i) => !(blok[i + 1]?.imli && blok[i + 1]!.no > s.no));
  const satirSonu = metin.indexOf("\n", sonTanim?.bas);
  const tanimlarSonu = satirSonu < 0 ? Infinity : satirSonu;
  for (const m of metin.matchAll(AYRAC)) {
    if (m.index >= blokBasi && (m.index < tanimlarSonu || metin[m.index - 1] === "\n")) continue;
    const no = Number(m[1]);
    (gecen.has(no) ? yinelenen : gecen).add(no);
  }
  return yinelenen;
}

/**
 * `maddeMetni`ndeki `[n]` imlerinin tanımları, `kaynak` metninin (tam metin ya da düğümün ham metni) dipnot bloğundan. İm yoksa iki liste de boş. İki girdi aynı belgeden gelmelidir: düğüm ile tam metnin numaraları farklı
 * olabilir (213 m.353), karıştırılırsa başka dipnotun tanımı döner.
 */
export function dipnotlariBul(maddeMetni: string, kaynak: string): DipnotSonucu {
  const sonuc: DipnotSonucu = { dipnotlar: [], bulunamayan: [] };
  if (maddeMetni.search(AYRAC) < 0) return sonuc;
  const blok = dipnotBlogu(kaynak);
  const yinelenen = yinelenenImler(kaynak, blok);
  // Belgenin son maddesi kaynağın dipnot bloğunu da içinde taşır: ilk tanımdan sonrası maddenin imi değildir. Düğümün kuyruğunda ondan önce gelen, imi metinde geçmeyen satır (`[25]`) im sayılır ve bulunamaz: kimin olduğu
  // düğümden anlaşılmaz (5651 m.8 düğümünde maddenin kenar başlığının; aynı düğümdeki 8/A için komşu maddenin).
  const ilkTanim = blok.find((s) => s.tanim);
  const blokBasi = dipnotBlogu(maddeMetni).find((s) => s.no === ilkTanim?.no && s.metin === ilkTanim.metin)?.bas;
  const imler = new Set<number>();
  for (const m of maddeMetni.slice(0, blokBasi).matchAll(AYRAC)) imler.add(Number(m[1]));
  for (const no of imler) {
    const satirlar = blok.filter((s) => s.imli && s.no === no);
    const tanim = satirlar.find((s) => s.tanim);
    // Yinelenen imin ya da birbirinden farklı iki satırın hangisinin bu maddenin olduğu anlaşılmaz: tahmin edilmez.
    if (tanim === undefined || yinelenen.has(no) || satirlar.some((s) => s.metin !== tanim.metin)) sonuc.bulunamayan.push(no);
    else sonuc.dipnotlar.push({ no, metin: tanim.metin, aymIptali: aymIptaliMi(tanim.metin) });
  }
  return sonuc;
}

/**
 * Madde metninin sonuna `Dipnotlar:` başlığıyla eklenmiş hâli; dipnot yoksa metin aynen döner. Düğüm metni kendi tanımlarını sonunda taşıyabilir (HMK m.326: `[39]`): hepsi aşağıda birebir
 * yineleniyorsa iki kez yazılmaz, başlığın altına geçer.
 */
export function dipnotluMetin(maddeMetni: string, sonuc: DipnotSonucu): string {
  if (sonuc.dipnotlar.length === 0) return maddeMetni;
  const kuyruk = dipnotBlogu(maddeMetni);
  const yineleniyor = kuyruk.length > 0 && kuyruk.every((s) => sonuc.dipnotlar.some((d) => d.no === s.no && d.metin === s.metin));
  const govde = yineleniyor ? maddeMetni.slice(0, kuyruk[0]!.bas).trimEnd() : maddeMetni;
  return `${govde}\n\nDipnotlar:\n${sonuc.dipnotlar.map((d) => `[${d.no}] ${d.metin}`).join("\n")}`;
}
