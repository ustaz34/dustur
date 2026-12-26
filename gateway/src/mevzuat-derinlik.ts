// Mevzuatın kademeli okuması (Tur 6, Şerit G): `extract` madde seçer, `skeleton` içindekiler satırını kurar. `derinlik.ts` kullanır; saf ve eşzamanlıdır.
//
// Maddeleri ve kenar başlıklarını `araclar/madde-ayikla.ts` ile `araclar/kenar-basligi.ts` tanır (tek madde isteğiyle aynı sınırlar), sözcükleri arşivin kökleyicisi eşler (`arsiv/normal.ts`): burada ikinci bir kural yoktur.
//
// Madde seçimi (`maddeOzutu`)
//   Puan BM25'tir: az maddede geçen sözcük değerlidir, uzun madde hafifçe geri düşer. Kenar başlığında (üst başlıkları dahil) geçen sözcük `BASLIK_AGIRLIGI` kat sayılır, sorguda komşu iki sözcüğün art arda geçmesi ek puandır, puan sorgunun
//   ne kadarının karşılandığıyla çarpılır. Mevzuatın kendi adındaki sözcük az sayılır: «İş Kanunu fazla mesai» sorgusunda aranan fazla mesaidir.
//   ÖLÇÜLDÜ (23 Aralık 2026; 164 konu, doğru maddenin kanununda, yerel tohum metni), paragraf penceresine göre: doğru madde en başta %34,1 → %70,7, metni ya da adı çıktıda %57,3 → %90,2. Kaçanlar eş anlamlılardır
//   («maaş haczi», «mobbing»): madde o sözcükleri taşımaz. Sabitler oynatılınca sonuç ±3 konu değişir: hiçbiri tek bir örneğe göre seçilmedi.
//   Kanunun sırasına oturmayan (alıntı, eklenmiş başka düzenleme) ve yürütme maddesinden sonra gelen madde seçilmez: adı bu kanunun maddesiymiş gibi okunurdu. Yürütme maddesinden sonrası (cetvel, tarife) ayrı bölümde
//   verilir (`ekOzeti`), yer yoksa çağırana bildirilir.

import { ftsSorgusu, kokMetin, normalMetin, SORGU_DURAK_SOZCUKLERI } from "./arsiv/normal";
import { dipnotBlogu } from "./araclar/dipnot";
import { baslikliOfset, kenarBasligi, sonrakiBasliklariAt } from "./araclar/kenar-basligi";
import { MADDE_METIN_AZAMI_KARAKTER, maddeAyiklaDetay, maddeDizini, maddeNoTam, maddeNoYaz, maddeSiniri, pyKirp, type MaddeBasligi, type MaddeDizini } from "./araclar/madde-ayikla";
import { kirp, pencere, tekSatir } from "./metin-kesimi";
import { trBuyuk, trKucuk } from "./turkce";

// --- ortak: maddeler ------------------------------------------------------------------------------------------------------------

/** Kanunun kendi maddeleri `basliklar`daki sıralarıyla; dizin eksikse (tarama sınırda durdu) ya da madde yoksa `null`. */
type Maddeler = { dizin: MaddeDizini; sira: number[] };
function kendiMaddeleri(metin: string): Maddeler | null {
  if (metin.length > MADDE_METIN_AZAMI_KARAKTER) return null;
  const dizin = maddeDizini(metin);
  const sira = dizin.basliklar.flatMap((b, i) => (b.siraDisi || b.araliklar.length === 0 || (dizin.kanunSonu !== null && b.ofset >= dizin.kanunSonu) ? [] : [i]));
  return dizin.taramaSonu !== null || sira.length === 0 ? null : { dizin, sira };
}

/** Kenar başlığı, yoksa `""`. Tek maddelik metin (`madde` ile istenmiş) başlığıyla başlar: karşılaştıracak komşu madde yoktur, üstteki satırlar onundur. */
const baslikMetni = (metin: string, basliklar: readonly MaddeBasligi[], i: number): string => (basliklar.length === 1 ? pyKirp(metin.slice(0, basliklar[0]!.ofset)) : (kenarBasligi(metin, basliklar, i) ?? ""));

/** Maddenin metni, `mevzuat_getir`in tek maddede verdiği sınırlarla: kendi kenar başlığıyla başlar, sonrakinin başlıkları ve kanunun kuyruğu (cetvel, dipnot tanımları) alınmaz. */
function maddeMetni(metin: string, dizin: MaddeDizini, i: number): { baslik: string; govde: string } {
  const { basliklar } = dizin;
  const { bas, son, bitis } = maddeSiniri(metin, dizin, i);
  const ardindaMadde = i + 1 < basliklar.length;
  let govde = pyKirp(metin.slice(bas, son < bitis || !ardindaMadde ? son : baslikliOfset(metin, basliklar, i + 1)));
  if (son === bitis && ardindaMadde) govde = sonrakiBasliklariAt(govde);
  if (!ardindaMadde) govde = pyKirp(govde.slice(0, dipnotBlogu(govde)[0]?.bas));
  return { baslik: baslikMetni(metin, basliklar, i), govde };
}

/** Maddenin metninin bittiği, kanunun kuyruğunun (cetvel, dipnot tanımları) başladığı yer; ardında madde olanın kuyruğu yoktur. */
function kuyrukBasi(metin: string, dizin: MaddeDizini, i: number): number {
  const { son, bitis } = maddeSiniri(metin, dizin, i);
  return son < bitis || i + 1 < dizin.basliklar.length ? son : dizin.basliklar[i]!.ofset + maddeMetni(metin, dizin, i).govde.length;
}

/** `m. 344`, `m. 6–11`, `geçici m. 6`; `sonBaslik` verilirse iki maddenin arası: `m. 207–649`. */
function maddeAdi(baslik: MaddeBasligi, sonBaslik = baslik): string {
  const { ilk } = baslik.araliklar[0]!;
  const { son } = sonBaslik.araliklar.at(-1)!;
  const no = (n: typeof ilk): string => maddeNoYaz({ ...n, onek: "" });
  return `${ilk.onek === "" ? "" : `${ilk.onek} `}m. ${no(ilk)}${no(ilk) === no(son) ? "" : `–${no(son)}`}`;
}

const BASLIK_NUMARASI = /^(?:[IVXLC]{1,6}|[A-ZÇĞİÖŞÜ]|[0-9]{1,2}|([a-zçğıöşü])\1?) ?[.)–-]+ */;
const DIPNOT_IMLERI = /(?<=\p{L}|:|\))[0-9]{0,3}(?: *\[[0-9]{1,3}\])*$|(?: *\[[0-9]{1,3}\])+$/u;
const imsiz = (satir: string): string => tekSatir(satir).replace(DIPNOT_IMLERI, "");
/** Başlık satırı numarasız, dipnot imsiz ve son iki noktasız: `II. Belirlenmesi2[3][4]` → `Belirlenmesi`. */
const yalinBaslik = (satir: string): string => imsiz(satir).replace(BASLIK_NUMARASI, "").replace(/\s*:$/, "");
/** Üst düzey başlıklarıyla: `Kira bedeli / Genel olarak`. */
const baslikAdi = (kenar: string, azami: number): string => kirp(kenar.split("\n").map(yalinBaslik).filter((s) => s !== "").join(" / "), azami);

// --- extract: madde seçimi --------------------------------------------------------------------------------------------------------

/** BM25'in sözcük doygunluğu ve uzunluk payı. */
const K1 = 1.2;
const B = 0.5;
/** Sözcüğün kenar başlığında geçmesinin puanı, gövdede bir kez geçmesininkine göre. */
const BASLIK_AGIRLIGI = 3;
/** Sorguda komşu iki sözcüğün metinde de art arda geçmesinin puanı, tek sözcüğünküne göre. */
const KOMSU_AGIRLIGI = 0.5;
/** Mevzuatın kendi adında geçen sorgu sözcüğünün ağırlığı. */
const AD_AGIRLIGI = 0.3;
/** Metni ya da adı verilen en çok madde ve en iyisine göre en düşük puanları. */
const ILGILI_AZAMI = 10;
const ILGILI_ORANI = 0.25;
/** Sığmayan maddelerin adları için ayrılan yer. */
const AD_PAYI = 300;
const AD_BASLIK_AZAMI = 60;
/** Bütçeden uzun maddenin seçilmeyen ilk satırından gösterilen kısım. */
const GIRIS_AZAMI = 160;

type Terim = { kokler: ReadonlySet<string>; bicimler: ReadonlySet<string>; agirlik: number };
type Isabet = { bas: number; son: number; terim: number };
/** `baslik`, `govde`: maddenin başlıklarında (kenar başlığı, bölümün ilk maddesinde bölümün adı, `ustBasliklariEkle`den sonra üst başlıklar) ve `MADDE N` satırından sonra geçen sözcükler. */
type Aday = { i: number; baslik: Isabet[]; govde: Isabet[]; puan: number };

const DURAK: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);
const SORGU_SOZCUGU = /[\p{L}\p{N}\p{M}]+(?:['’]\p{L}+)?/gu;
/** İfadedeki `kok:"…"` ya da `normal:"…"` terimleri. Tek harflisi de alınır: kökleyici `gündür` ile `günden`i `g`ye indirir. */
const terimleri = (ifade: string, sutun: string): Set<string> => new Set(Array.from(ifade.matchAll(new RegExp(`${sutun}:"([^" ]+)"`, "g")), (m) => m[1]!));

/** Sorgunun sözcükleri, arşiv aramasındaki kökleri ve biçimleriyle (`ftsSorgusu`): `feshi` yazan `fesih`i de bulur. Durak sözcükler başka sözcük varsa atılır. */
function sorguyuCoz(sorgu: string, ad: string): Terim[] {
  const sozcukler = [...new Set((sorgu.normalize("NFC").match(SORGU_SOZCUGU) ?? []).filter((s) => [...s].length > 1))];
  const icerik = sozcukler.filter((s) => !DURAK.has(trKucuk(s)));
  const adKokleri = new Set(kokMetin(normalMetin(ad)).split(" "));
  const terimler: Terim[] = [];
  for (const s of icerik.length > 0 ? icerik : sozcukler) {
    const ifade = ftsSorgusu(s).ifade ?? "";
    const kokler = terimleri(ifade, "kok");
    if (kokler.size === 0 || terimler.some((t) => [...kokler].some((k) => t.kokler.has(k)))) continue; // aynı sözcüğün öbür çekimi
    terimler.push({ kokler, bicimler: terimleri(ifade, "normal"), agirlik: [...kokler].some((k) => adKokleri.has(k)) ? AD_AGIRLIGI : 1 });
  }
  return terimler.every((t) => t.agirlik === AD_AGIRLIGI) ? terimler.map((t) => ({ ...t, agirlik: 1 })) : terimler;
}

const SAPKASIZ: Readonly<Record<string, string>> = { â: "a", î: "i", û: "u", ê: "e", ô: "o" };
const HARF_RAKAM = /[\p{L}\p{N}]/u;
/** Latin harflerinde (U+024F'ye dek) kalıp yerine tablo: uzun kanunda karakter başına kalıp denemek pahalıdır. */
const LATIN_HARF_RAKAM = Array.from({ length: 0x250 }, (_, kod) => HARF_RAKAM.test(String.fromCharCode(kod)));
const harfRakamMi = (s: string, i: number): boolean => LATIN_HARF_RAKAM[s.charCodeAt(i)] ?? HARF_RAKAM.test(s[i]!);

/** Terimlerin katlanmış metinde geçtiği yerler, sırayla. Bütün metni köklemek pahalıdır (TTK: 1,4 sn): yalnız bir terimin başıyla başlayan sözcük köklenir, her sözcük bir kez. */
function isabetleriBul(katlanmis: string, terimler: readonly Terim[]): Isabet[] {
  const k = katlanmis.replace(/[âîûêô]/g, (c) => SAPKASIZ[c]!);
  // Kökleyici sondan keser ve en çok son harfi değiştirir ya da bir ünlü ekler: kökün son harfsiz hâli, kökü o olan her sözcüğün başıdır.
  const baslar = new Map<number, string[]>(); // ilk harfine göre
  for (const b of new Set(terimler.flatMap((t) => [...Array.from(t.kokler, (kok) => (kok.length > 2 ? kok.slice(0, -1) : kok)), ...t.bicimler]))) baslar.set(b.charCodeAt(0), [...(baslar.get(b.charCodeAt(0)) ?? []), b]);
  const isabetler: Isabet[] = [];
  const bilinen = new Map<string, number[]>();
  for (let son = 0; son < k.length; son++) {
    const bas = son;
    while (son < k.length && harfRakamMi(k, son)) son++;
    if (son === bas || !baslar.get(k.charCodeAt(bas))?.some((b) => k.startsWith(b, bas))) continue;
    const sozcuk = k.slice(bas, son);
    let bulunan = bilinen.get(sozcuk);
    if (bulunan === undefined) {
      const kok = kokMetin(sozcuk);
      bulunan = terimler.flatMap((t, j) => (t.kokler.has(kok) || t.bicimler.has(sozcuk) ? [j] : []));
      bilinen.set(sozcuk, bulunan);
    }
    for (const terim of bulunan) isabetler.push({ bas, son, terim });
  }
  return isabetler;
}

/** Maddenin başlıklarının yeri: `kenar` kenar başlığının, `bas` varsa üstündeki bölüm satırının başı (`ALTINCI AYIRIM` / `Vekâletsiz İşgörme` / `A. İşgörenin hakları`). Başlık yoksa ikisi de `MADDE N` satırınınki. */
type BaslikYeri = { bas: number; kenar: number };
function baslikYeri(metin: string, basliklar: readonly MaddeBasligi[], i: number): BaslikYeri {
  const kenar = baslikliOfset(metin, basliklar, i);
  // Noktayla biten satır başlık olamaz: bölüm satırı önceki maddenin ilk satırından ve son cümlesinden sonra aranır.
  const cumle = metin.lastIndexOf(".\n", basliklar[i]!.ofset);
  let bas = Math.max(cumle < 0 ? 0 : cumle + 2, i === 0 ? 0 : metin.indexOf("\n", basliklar[i - 1]!.ofset) + 1);
  for (const satir of metin.slice(bas, kenar).split("\n")) {
    if (BOLUM_SATIRI.test(pyKirp(satir))) return { bas, kenar };
    bas += satir.length + 1;
  }
  return { bas: kenar, kenar };
}

/**
 * İsabetler maddelere dağıtılır. Kaynak bölüm ve kenar başlıklarını önceki maddenin sonuna yazar: orada geçen sözcük sonraki maddenindir. Kanunun kuyruğunda geçen hiçbir maddenin değildir.
 * Bölümün adı önceki maddenin metninde gösterilmez (`maddeMetni`); ona sayılsa, adı aranan bölümün yerine ondan önceki madde öne gelirdi. ÖLÇÜLDÜ (23 Aralık 2026, 57 canlı metnin 1.061 bölüm adı): öyle 237'sinde
 * bölümden önceki madde ilk sıradaydı. Ad yalnız bölümün ilk maddesinindir: bütün maddelerine sayılınca 56 konuda beklenen madde 31 yerine 17 kez ilk sırada.
 */
function maddelereDagit(metin: string, dizin: MaddeDizini, yerler: readonly BaslikYeri[], isabetler: readonly Isabet[]): Map<number, Aday> {
  const { basliklar } = dizin;
  const adaylar = new Map<number, Aday>();
  const aday = (i: number): Aday => {
    const a = adaylar.get(i) ?? { i, baslik: [], govde: [], puan: 0 };
    adaylar.set(i, a);
    return a;
  };
  let i = -1;
  let son = -1; // `i`nin metninin sonu; ancak gerekince hesaplanır
  for (const h of isabetler) {
    while (i + 1 < basliklar.length && h.bas >= basliklar[i + 1]!.ofset) {
      i++;
      son = -1;
    }
    if (i + 1 < basliklar.length && h.bas >= yerler[i + 1]!.bas) {
      aday(i + 1).baslik.push(h);
      continue;
    }
    if (i < 0) continue;
    if (son < 0) son = kuyrukBasi(metin, dizin, i);
    if (h.bas < son) aday(i).govde.push(h);
  }
  return adaylar;
}

/** Başlık numarasının biçimi, biçimin ilk numarasıyla: `IV.` → `I`, `E.` → `A`, `2)` → `1`, `b.` → `a`, `bb.` → `aa`. */
function numaraBicimi(satir: string): { no: string; bicim: string } | null {
  const no = BASLIK_NUMARASI.exec(satir)?.[0].replace(/[^\p{L}0-9]/gu, "");
  return no === undefined ? null : { no, bicim: /^[IVX]+$/.test(no) ? "I" : /^\p{Lu}/u.test(no) ? "A" : /^[0-9]/.test(no) ? "1" : no.length === 2 ? "aa" : "a" };
}

/**
 * Kaynak üst başlığı yalnız ilk maddesine yazar: `E. Kira bedeli` TBK m. 343'ün üstündedir, m. 344'te yalnız `II. Belirlenmesi` durur. Üst başlıkta geçen sözcük altındaki öbür maddelerin de başlığında sayılır.
 * Aynı biçimde numara kardeşi kapatır, yeni biçimin ilk numarası bir alt düzey açar; hangi biçimin üstte olduğu kanuna göre değişir. Numarasız başlığın üstü yoktur; yeni bölüm ve üstü bilinmeyen numara (`II.` gelmiş, `I.` görülmemiş)
 * yığını boşaltır.
 */
function ustBasliklariEkle(metin: string, { basliklar }: MaddeDizini, yerler: readonly BaslikYeri[], sira: readonly number[], adaylar: ReadonlyMap<number, Aday>): void {
  let yigin: { bicim: string; i: number; isabetler: Isabet[] }[] = [];
  for (const i of sira) {
    const a = adaylar.get(i);
    let bas = yerler[i]!.kenar;
    if (yerler[i]!.bas < bas) yigin = [];
    for (const satir of metin.slice(bas, basliklar[i]!.ofset).split("\n")) {
      const son = bas + satir.length;
      const n = numaraBicimi(satir.trim());
      if (satir.trim() !== "") {
        const kardes = yigin.findIndex((y) => y.bicim === n?.bicim);
        const ilk = n?.no === n?.bicim;
        yigin = n === null || ilk === kardes >= 0 ? [] : ilk ? yigin : yigin.slice(0, kardes);
        if (n !== null) yigin.push({ bicim: n.bicim, i, isabetler: a?.baslik.filter((h) => h.bas >= bas && h.bas < son) ?? [] });
      }
      bas = son + 1;
    }
    a?.baslik.unshift(...yigin.flatMap((y) => (y.i === i ? [] : y.isabetler)));
  }
}

/** Sorguda komşu iki terim metinde de art arda mı: aralarında yalnız boşluk var. */
function komsular(metin: string, isabetler: readonly Isabet[]): Set<number> {
  const bulunan = new Set<number>();
  for (let j = 1; j < isabetler.length; j++) {
    const [a, b] = [isabetler[j - 1]!, isabetler[j]!];
    if (Math.abs(a.terim - b.terim) === 1 && /^[ \n]?$/.test(metin.slice(a.son, b.bas))) bulunan.add(Math.min(a.terim, b.terim));
  }
  return bulunan;
}

/** Sorguyla ilgili maddeler, en ilgilisi önce. */
function maddeleriSirala(metin: string, dizin: MaddeDizini, sira: readonly number[], terimler: readonly Terim[], isabetler: readonly Isabet[]): { adaylar: Aday[]; degerler: number[] } {
  const yerler = dizin.basliklar.map((_, i) => baslikYeri(metin, dizin.basliklar, i));
  const dagilim = maddelereDagit(metin, dizin, yerler, isabetler);
  ustBasliklariEkle(metin, dizin, yerler, sira, dagilim);
  const adaylar = sira.flatMap((i) => dagilim.get(i) ?? []);
  const kezler = (isabet: readonly Isabet[]): number[] => {
    const kez = terimler.map(() => 0);
    for (const h of isabet) kez[h.terim]!++;
    return kez;
  };
  const sayimlar = new Map(adaylar.map((a) => [a, { baslikta: kezler(a.baslik), govdede: kezler(a.govde) }] as const));
  const degerler = terimler.map((t, j) => {
    let gecen = 0;
    for (const s of sayimlar.values()) if (s.baslikta[j]! + s.govdede[j]! > 0) gecen++;
    return gecen === 0 ? 0 : t.agirlik * Math.log(1 + (sira.length - gecen + 0.5) / (gecen + 0.5));
  });
  const uzunluk = (i: number): number => (dizin.basliklar[i + 1]?.ofset ?? metin.length) - dizin.basliklar[i]!.ofset;
  const ortalama = sira.reduce((t, i) => t + uzunluk(i), 0) / sira.length;
  const hepsi = degerler.reduce((t, d) => t + d, 0);
  for (const [a, { baslikta, govdede }] of sayimlar) {
    const pay = K1 * (1 - B + (B * uzunluk(a.i)) / ortalama);
    let puan = 0;
    let karsilanan = 0;
    for (const [j, deger] of degerler.entries()) {
      const kez = govdede[j]!;
      if (kez + baslikta[j]! === 0) continue;
      puan += deger * ((kez * (K1 + 1)) / (kez + pay) + (baslikta[j]! > 0 ? BASLIK_AGIRLIGI : 0));
      karsilanan += deger;
    }
    for (const isabet of [a.baslik, a.govde]) for (const j of komsular(metin, isabet)) puan += KOMSU_AGIRLIGI * ((degerler[j]! + degerler[j + 1]!) / 2) * (isabet === a.baslik ? BASLIK_AGIRLIGI : 1);
    a.puan = hepsi === 0 ? 0 : puan * (karsilanan / hepsi);
  }
  return { adaylar: adaylar.sort((a, b) => b.puan - a.puan || a.i - b.i), degerler };
}

/** Tek başına bütçeyi aşan madde: başı, sorgunun geçtiği satırlar sırayla, atlanan yerde "…". O satırların hiçbiri sığmıyorsa en ilgilisinden pencere. */
function uzunMadde(baslik: string, govde: string, govdeBasi: number, aday: Aday, degerler: readonly number[], butce: number): string {
  const satirlar: { metin: string; bas: number; deger: number }[] = [];
  let yer = 0;
  for (const ham of govde.split("\n")) {
    const [bas, son] = [govdeBasi + yer, govdeBasi + yer + ham.length];
    const terimler = new Set(aday.govde.filter((h) => h.bas >= bas && h.bas < son).map((h) => h.terim));
    if (ham.trim() !== "") satirlar.push({ metin: ham, bas, deger: [...terimler].reduce((t, j) => t + degerler[j]!, 0) });
    yer += ham.length + 1;
  }
  const kunye = baslik === "" ? "" : `${baslik}\n`;
  const giris = kirp(satirlar[0]!.metin, GIRIS_AZAMI);
  let kalan = butce - kunye.length - giris.length;
  const secilen = new Set<number>();
  const degerli = satirlar.map((s, i) => ({ ...s, i })).filter((s) => s.deger > 0).sort((a, b) => b.deger - a.deger || a.i - b.i);
  for (const s of degerli) {
    const ek = s.metin.length + 4; // satır sonu ve olası "…" satırı
    if (ek > kalan) continue;
    secilen.add(s.i);
    kalan -= ek;
  }
  const enIyi = degerli[0];
  if (enIyi !== undefined && !secilen.has(enIyi.i)) {
    // En ilgili satır bütçeye sığmıyor: yanına başka satır konmaz, yer onundur. Eşleşme satırın başındaysa pencere zaten maddenin başıdır. Pencere o uçta kesik değilse atlanan satırları ayrı bir "…" gösterir.
    const ilk = aday.govde.find((h) => h.bas >= enIyi.bas)!;
    const [once, sonra] = [enIyi.i > 1 ? "…\n" : "", enIyi.i < satirlar.length - 1 ? "\n…" : ""];
    const al = (azami: number): string => {
      const p = pencere(enIyi.metin, { i: ilk.bas - enIyi.bas, uzunluk: ilk.son - ilk.bas }, azami - once.length - sonra.length);
      return (p.startsWith("…") ? "" : once) + p + (p.endsWith("…") ? "" : sonra);
    };
    const bastan = al(butce - kunye.length);
    return kunye + (enIyi.i === 0 && !bastan.startsWith("…") ? bastan : `${giris}\n${al(butce - kunye.length - giris.length - 1)}`);
  }
  const parcalar: string[] = [];
  let onceki = -1;
  for (const [i, s] of satirlar.entries()) {
    if (i > 0 && !secilen.has(i)) continue;
    if (i > onceki + 1) parcalar.push("…");
    parcalar.push(secilen.has(i) ? s.metin : giris);
    onceki = i;
  }
  if (onceki < satirlar.length - 1) parcalar.push("…");
  return kunye + parcalar.join("\n");
}

/** Maddelerden sonraki metnin çıktıdaki başlığı. Yalnız cetvel değildir: TBK'nın ekinde yürürlükteki bir geçici madde durur. */
export const EK_BASLIGI = "Maddelerden sonraki ek (cetvel, tarife, işlenemeyen hüküm):";
/** Ekin bütçedeki en büyük payı; `EK_ASGARI`den dar yere konmaz: satır, altındaki tutardan kopuk kalırdı. */
const EK_PAYI = 1 / 3;
const EK_ASGARI = 300;
/** Verilmeyen ekin anılması için en ilgili maddeninkine göre en düşük kapsaması: «tapu harcı oranı»nın cevabı tarifededir, `oran` orada geçmez. */
const EK_NOT_ORANI = 0.6;

const CETVEL = "(?:TABLO|TARİFE|CETVEL|LİSTE)(?:S?[İU])?";
/** Büyük harfe çevrilmiş satırda: `(2) SAYILI TABLO`, `EK – VIII/A SAYILI CETVEL`. */
export const NUMARALI_CETVEL = new RegExp(`^(?:EK ?[–-]? ?)?\\(?(?:[0-9]{1,2}|[IVX]{1,5})(?:/[A-Z])?\\)? ?SAYILI (?:[^,.;]{1,80} )?${CETVEL}$`, "u");
/** Büyük harfe çevrilmiş satırda, kanunun değişiklik listesi: `… YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE`, `… YAPILAN DEĞİŞİKLİKLER CETVELİ`. */
const LISTE_BASLIGI = new RegExp(`^(?:.{0,150} )?(?:GÖSTERİR|DEĞİŞİKLİKLER) ${CETVEL}$`, "u");
/** O başlık çoğu kez iki–dört satıra bölünür; ilk satırı budur: `6098 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN`. */
const LISTE_BASLIGI_ILK = /SAYILI|EK VE DEĞİŞİKLİK/;
const LISTE_BASLIGI_SATIRI = 4;
/** Numarasız başlığın bütünü büyük harflidir: `A CETVELİ`, `KADRO LİSTESİ`. */
const BUYUK_CETVEL = new RegExp(`^(?:[^\\p{Ll}]{1,150} )?${CETVEL}$`, "u");
/** `… SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜMLER`; metin çoğu kez aynı satırda sürer. Değişiklik listesinin `İşlenemeyen Hüküm` hücresi başlık değildir. */
export const ISLENEMEYEN = /^(?:[^\p{Ll}]{0,150}İŞLENEM[Eİ]YEN|.{1,150}(?:Kanuna|Kanununa|Kararnameye|Tüzüğe) İşlenem[ei]yen)(?: (?:GEÇİCİ |Geçici )?(?:HÜKÜM|MADDE|Hüküm|Madde)(?:LER|ler)?(?!\p{L})(?: ?:)?)?/u;
/** Başlığın satırındaki değişiklik notu: `IV SAYILI CETVEL (Ek: 9/4/1990 – KHK – 418/17 md.; İptal …`. */
const SONDAKI_NOT = / ?\((?:Ek|Değişik|Mülga|İptal|Yeniden)\P{L}.*$/u;
type BaslikTuru = "numarali" | "numarasiz" | "liste" | "islenemeyen";
/** Satırın başlık olan kısmı (`uzunluk` karakter) ve türü; başlık değilse `null`. */
function ekBasligi(satir: string): { tur: BaslikTuru; uzunluk: number } | null {
  const islenemeyen = ISLENEMEYEN.exec(satir);
  if (islenemeyen !== null) return { tur: "islenemeyen", uzunluk: islenemeyen[0].length };
  const notsuz = satir.replace(SONDAKI_NOT, "");
  if (notsuz.length > 160) return null;
  const s = imsiz(notsuz).replace(/ ?:$/, "");
  const buyuk = trBuyuk(s);
  const tur = LISTE_BASLIGI.test(buyuk) ? "liste" : NUMARALI_CETVEL.test(buyuk) ? "numarali" : BUYUK_CETVEL.test(s) ? "numarasiz" : null;
  return tur === null ? null : { tur, uzunluk: satir.length <= CETVEL_ADI_AZAMI ? satir.length : notsuz.length };
}
/** Kanunun değişiklik listesi de cetvel adı sayar (`(1) sayılı Tarife`): orada adın altındaki hücre tarihtir. */
const TARIH_BASI = /^[0-9]{1,2}\/[0-9]{1,2}\/[0-9]{4}/;
const DEGISIKLIK_NOTU = /^\([^)0-9]{2,30}:/;
/** Cetvelin başlığı, varsa altındaki değişiklik notu ve adı (`Damga vergisinden istisna edilen kağıtlar:`): birlikte en çok bu kadar yer tutar. */
const CETVEL_ADI_AZAMI = 200;

/**
 * `[bas, son)` arasındaki cetvellerin ve işlenemeyen hükümlerin başlıkları, sırayla. Numaralının altındaki numarasız başlık onun adıdır (`(1) SAYILI LİSTE` / `SERMAYE PİYASASI KURULU` / `KADRO LİSTESİ`). İlk satırı
 * (`1. Taahhütnameler`) ya da bir hücresi (`KURUMU : …`) ad sayılmaz. Cetvelden sonra gelen madde (`maddeler`: dizindeki başlıkların yeri) onu kapatır, adsız girdidir (`bas === son`): yanlış ad, adsız kalmaktan kötüdür.
 * İşlenemeyen hükümlerin başlığını kapatmaz: altındaki geçici maddeler onundur.
 */
function ekBasliklari(metin: string, bas: number, son: number, maddeler: ReadonlySet<number>): { bas: number; son: number }[] {
  const satirlar: { metin: string; bas: number; ilk: number; son: number; madde: boolean }[] = [];
  let yer = bas;
  for (const s of metin.slice(bas, son).split("\n")) {
    const ilk = yer + s.length - s.trimStart().length;
    if (s.trim() !== "") satirlar.push({ metin: tekSatir(s), bas: yer, ilk, son: yer + s.length, madde: maddeler.has(ilk) });
    yer += s.length + 1;
  }
  const basliklar: { bas: number; son: number }[] = [];
  let cetvelAcik = false;
  for (let i = 0; i < satirlar.length; i++) {
    const s = satirlar[i]!;
    if (s.madde) {
      if (cetvelAcik) basliklar.push({ bas: s.bas, son: s.bas });
      cetvelAcik = false;
      continue;
    }
    const b = ekBasligi(s.metin);
    if (b === null || (b.tur !== "islenemeyen" && TARIH_BASI.test(satirlar[i + 1]?.metin ?? ""))) continue;
    cetvelAcik = b.tur !== "islenemeyen";
    if (b.uzunluk < s.metin.length) {
      basliklar.push({ bas: s.bas, son: Math.min(s.son, s.ilk + b.uzunluk) });
      continue;
    }
    let altta = satirlar.slice(i + 1, i + 4);
    const uymayan = altta.findIndex((x) => x.madde || x.son - s.bas > CETVEL_ADI_AZAMI);
    if (uymayan >= 0) altta = altta.slice(0, uymayan);
    let ad = b.tur === "numarali" ? altta.findIndex((x) => ekBasligi(x.metin)?.tur === "numarasiz") + 1 : 0;
    const adiTam = b.tur === "liste" || (b.tur === "islenemeyen" && !/YEN$/i.test(s.metin)); // `… ANA KANUNA İŞLENEMEYEN` / `HÜKÜMLER`
    if (ad === 0 && !adiTam) {
      if (DEGISIKLIK_NOTU.test(altta[0]?.metin ?? "")) ad = 1;
      const x = altta[ad]?.metin;
      if (x !== undefined && ekBasligi(x) === null && !BASLIK_NUMARASI.test(x) && !/^[0-9(]|:\s*\S/.test(x)) ad++;
    }
    let ilkSatir = i;
    if (b.tur === "liste" && !LISTE_BASLIGI_ILK.test(s.metin)) {
      const ustteki = satirlar.slice(Math.max(0, i - LISTE_BASLIGI_SATIRI + 1), i);
      const kesen = ustteki.findLastIndex((x) => x.madde || /\p{Ll}{2}/u.test(x.metin) || ekBasligi(x.metin) !== null);
      const uzaklik = ustteki.slice(kesen + 1).reverse().findIndex((x) => LISTE_BASLIGI_ILK.test(x.metin)) + 1;
      if (s.son - satirlar[i - uzaklik]!.bas <= CETVEL_ADI_AZAMI) ilkSatir -= uzaklik;
    }
    basliklar.push({ bas: satirlar[ilkSatir]!.bas, son: satirlar[i + ad]!.son });
    i += ad;
  }
  return basliklar;
}

/**
 * Yürütme maddesinden sonraki metinde (dipnot tanımları hariç) sorgunun sözcüklerini en çok toplayan bitişik satırlar, başlığıyla en çok `azami` karakter; sözcüklerin hiçbiri geçmiyorsa `null`. Orada da az satırda geçen sözcük daha değerlidir;
 * eşit olanlardan sözcükleri birbirine en yakın olan, sonra ilki seçilir. Yer kaldıkça satır satır genişler, önce aşağı: cetvelde tutar, adın altındaki satırdadır. `kapsama`: bulunan sözcüklerin `agirliklar` toplamı.
 * Parçanın cetveli başlığıyla ve adıyla üstüne yazılır: Damga Vergisi Kanunu'nda aynı kâğıt (1) sayılı tabloda vergiye tâbi, (2) sayılıda istisnadır.
 */
function ekOzeti(metin: string, { kanunSonu, basliklar }: MaddeDizini, isabetler: readonly Isabet[], agirliklar: readonly number[], azami: number): { metin: string; kapsama: number } | null {
  if (kanunSonu === null) return null;
  const ekSonu = kanunSonu + (dipnotBlogu(metin.slice(kanunSonu))[0]?.bas ?? metin.length - kanunSonu);
  const yer = azami - EK_BASLIGI.length - 5; // satır sonu, iki uçta "…" satırı
  const satiri = (i: number): { bas: number; son: number } => {
    const son = metin.indexOf("\n", i);
    return { bas: Math.max(kanunSonu, metin.lastIndexOf("\n", i - 1) + 1), son: son < 0 ? ekSonu : Math.min(son, ekSonu) };
  };
  const cetveller = ekBasliklari(metin, kanunSonu, ekSonu, new Set(basliklar.map((b) => b.ofset)));
  /** `bas`ta başlayan parçanın üstüne yazılacak başlık: cetvelinin başlığından parçanın üstünde kalan satırlar. `bas` uzun bir satırın ortasıysa o satırdaki başlık da üstündedir. */
  const ustu = (bas: number): { ust: string; ustSonu: number } => {
    const c = cetveller.findLast((x) => x.bas <= bas);
    if (c === undefined) return { ust: "", ustSonu: kanunSonu };
    const ustSonu = bas >= c.son ? c.son : satiri(bas).bas;
    return { ust: metin.slice(c.bas, ustSonu).trimEnd(), ustSonu };
  };
  const boy = (bas: number, son: number): number => {
    const { ust } = ustu(bas);
    return son - bas + (ust === "" ? 0 : ust.length + 1);
  };
  // Satırı `yer`e sığmayan isabetin (tek satıra birleşmiş cetvel) sınırı satırın değil sözcüğün kendisidir.
  const ekte: (Isabet & { satir: { bas: number; son: number } })[] = [];
  for (const h of isabetler) {
    if (h.bas < kanunSonu || h.bas >= ekSonu) continue;
    const onceki = ekte.at(-1)?.satir;
    ekte.push({ ...h, satir: onceki !== undefined && h.bas < onceki.son ? onceki : satiri(h.bas) });
  }
  const sinir = (h: (typeof ekte)[number]): { bas: number; son: number } => (boy(h.satir.bas, h.satir.son) > yer ? h : h.satir);

  const satirSayisi = metin.slice(kanunSonu, ekSonu).split("\n").length;
  const degerler = agirliklar.map((a, terim) => {
    const gecen = new Set(ekte.filter((h) => h.terim === terim).map((h) => h.satir.bas)).size;
    return a * Math.log(1 + (satirSayisi - gecen + 0.5) / (gecen + 0.5));
  });
  const kez = agirliklar.map(() => 0);
  const topla = (l: readonly number[]): number => l.reduce((t, x, terim) => t + (kez[terim]! > 0 ? x : 0), 0);
  let enIyi: { deger: number; kapsama: number; ilk: number; son: number; aralik: number } | null = null;
  let ilk = 0;
  for (const [j, h] of ekte.entries()) {
    kez[h.terim]!++;
    while (ilk < j && (boy(sinir(ekte[ilk]!).bas, sinir(h).son) > yer || kez[ekte[ilk]!.terim]! > 1)) kez[ekte[ilk++]!.terim]!--;
    const deger = topla(degerler);
    const aralik = h.son - ekte[ilk]!.bas;
    if (enIyi === null || deger > enIyi.deger || (deger === enIyi.deger && aralik < enIyi.aralik)) enIyi = { deger, kapsama: topla(agirliklar), ilk, son: j, aralik };
  }
  if (enIyi === null) return null;

  const [a, z] = [ekte[enIyi.ilk]!, ekte[enIyi.son]!];
  let { bas } = a.satir;
  let { son } = z.satir;
  const dolu = (parca: string): string[] => parca.split("\n").filter((s) => s.trim() !== "");
  const kesik = (parca: string): string[] => (parca.trim() === "" ? [] : ["…"]);
  if (boy(bas, son) > yer) {
    const ilk = sinir(a).bas;
    const p = pencere(metin.slice(bas, son), { i: a.bas - bas, uzunluk: z.son - a.bas }, yer - boy(ilk, ilk));
    const { ust, ustSonu } = ustu(p.startsWith("…") ? ilk : bas); // pencere satırın başındaysa oradaki başlık zaten görünür
    return { metin: [EK_BASLIGI, ...dolu(ust), ...(ust === "" || p.startsWith("…") ? [] : kesik(metin.slice(ustSonu, bas))), p].join("\n"), kapsama: enIyi.kapsama };
  }
  for (let genisledi = true; genisledi; ) {
    genisledi = false;
    const alt = son < ekSonu ? satiri(son + 1).son : son;
    if (alt > son && boy(bas, alt) <= yer) [son, genisledi] = [alt, true];
    const ust = bas > kanunSonu && !cetveller.some((c) => c.bas === bas) ? satiri(bas - 1).bas : bas; // önceki cetvele taşmaz
    if (ust < bas && boy(ust, son) <= yer) [bas, genisledi] = [ust, true];
  }
  const { ust, ustSonu } = ustu(bas);
  return { metin: [EK_BASLIGI, ...dolu(ust), ...kesik(metin.slice(ust === "" ? kanunSonu : ustSonu, bas)), ...dolu(metin.slice(bas, son)), ...kesik(metin.slice(son, ekSonu))].join("\n"), kapsama: enIyi.kapsama };
}

/** Seçilen maddenin adını (`geçici 1`) taşıyan öbür başlıkların sayısı, kanunun sırasına oturmayanlar ve yürütme maddesinden sonrakiler dahil. `belirsiz`: numarayla istenen madde seçilen olmayabilir (`maddeAyiklaDetay`ın kuralı). */
export type AyniAdli = { sayi: number; belirsiz: boolean };
function ayniAdlilar(metin: string, { basliklar }: MaddeDizini, i: number): AyniAdli | null {
  const { ofset, araliklar } = basliklar[i]!;
  const no = araliklar[0]!.ilk;
  const sayi = basliklar.filter((b, j) => j !== i && b.araliklar[0] !== undefined && maddeNoTam(b.araliklar[0].ilk, no)).length;
  if (sayi === 0) return null;
  const acilan = maddeAyiklaDetay(metin, maddeNoYaz(no));
  return { sayi, belirsiz: acilan.tur !== "bulundu" || acilan.belirsiz || acilan.baslik.ofset !== ofset };
}

/** `madde`: en ilgili maddenin kanonik numarası (`345`, `geçici 6`). `kirpildi`: o madde bütçeye sığmadı, bir bölümü verildi. `ekte`: maddelerden sonraki ek de sorguyu o maddeye yakın karşılıyor (`EK_NOT_ORANI`) ama verilmedi. */
export type MaddeOzutu = { metin: string; madde: string; kirpildi: boolean; ekte: boolean; ayniAdli: AyniAdli | null };

/**
 * `sorgu`nun en ilgili maddeleri: en ilgilisi baştan ve bütün, yer kaldıkça sonrakiler, sığmayanlar tek satırda adıyla; en çok `tavan` karakter. `n`, `k`: metnin aynı uzunlukta normal ve katlanmış hâli (`derinlik.ts`).
 * Maddelerden sonraki ek (`ekOzeti`) sorguyu en ilgili maddeden iyi karşılıyorsa önce, onun kadar karşılıyorsa yer kaldıysa sonda gelir; verilmediyse ve ona yakın karşılıyorsa yalnız bildirilir, daha azı anılmaz (ÖLÇÜLDÜ,
 * 23 Aralık 2026: tek sözcüğü geçen ek de anılsaydı canlı metinde 57 konunun 31'inde çıkardı, çoğu ilgisiz).
 * Metinde madde yoksa ya da sözcüklerin hiçbiri bir maddede geçmiyorsa `null`: çağıran paragraf kuralına döner.
 */
export function maddeOzutu(n: string, k: string, sorgu: string, ad: string, tavan: number): MaddeOzutu | null {
  const maddeler = kendiMaddeleri(n);
  if (maddeler === null) return null;
  const { dizin, sira } = maddeler;
  const terimler = sorguyuCoz(sorgu, ad);
  const isabetler = isabetleriBul(k, terimler);
  const { adaylar, degerler } = maddeleriSirala(n, dizin, sira, terimler, isabetler);
  const enIyi = adaylar[0];
  if (enIyi === undefined || enIyi.puan === 0) return null;
  const ilgili = adaylar.filter((a) => a.puan >= ILGILI_ORANI * enIyi.puan).slice(0, ILGILI_AZAMI);

  // Hiçbir maddede geçmeyen sözcüğün sıralamada değeri yoktur (0); ekle karşılaştırırken en değerlisi odur.
  const agirliklar = terimler.map((t, j) => degerler[j]! || t.agirlik * Math.log(1 + (sira.length + 0.5) / 0.5));
  const maddede = new Set([...enIyi.baslik, ...enIyi.govde].map((h) => h.terim));
  const ekAzami = Math.floor(tavan * EK_PAYI);
  const kapsama = agirliklar.reduce((t, a, j) => t + (maddede.has(j) ? a : 0), 0);
  const bulunan = ekOzeti(n, dizin, isabetler, agirliklar, ekAzami);
  const ek = bulunan !== null && bulunan.kapsama >= kapsama ? bulunan : null;
  const ekOnce = ek !== null && ek.kapsama > kapsama;

  const parcalar: string[] = [];
  const adlar: string[] = [];
  const butce = ekOnce ? tavan - ek.metin.length - 2 : tavan;
  let kalan = butce;
  let kirpildi = false;
  for (const a of ilgili) {
    const { baslik, govde } = maddeMetni(n, dizin, a.i);
    const metin = baslik === "" ? govde : `${baslik}\n${govde}`;
    const adPayi = a === ilgili.at(-1) && adlar.length === 0 ? 0 : AD_PAYI;
    if (a === enIyi) {
      kirpildi = metin.length > butce;
      parcalar.push(kirpildi ? uzunMadde(baslik, govde, dizin.basliklar[a.i]!.ofset, a, degerler, butce - adPayi) : metin);
      kalan -= parcalar[0]!.length;
    } else if (metin.length + 2 <= kalan - adPayi) {
      parcalar.push(metin);
      kalan -= metin.length + 2;
    } else {
      const b = baslikAdi(baslik, AD_BASLIK_AZAMI);
      adlar.push(maddeAdi(dizin.basliklar[a.i]!) + (b === "" ? "" : ` (${b})`));
    }
  }
  let satir = "";
  for (const x of adlar) {
    const yeni = satir === "" ? `Öbür ilgili maddeler: ${x}` : `${satir}, ${x}`;
    if (yeni.length + 2 > kalan) break;
    satir = yeni;
  }
  if (satir !== "") {
    parcalar.push(satir);
    kalan -= satir.length + 2;
  }
  if (ekOnce) parcalar.unshift(ek.metin);
  const sonda = ek === null || ekOnce || kalan - 2 < EK_ASGARI ? null : ekOzeti(n, dizin, isabetler, agirliklar, Math.min(ekAzami, kalan - 2));
  const sigdi = sonda !== null && sonda.kapsama === ek?.kapsama; // yer azaldıkça daha az sözcük toplayan pencere kalır: öylesi verilmez
  if (sigdi) parcalar.push(sonda.metin);
  return { metin: parcalar.join("\n\n"), madde: maddeNoYaz(dizin.basliklar[enIyi.i]!.araliklar[0]!.ilk), kirpildi, ekte: bulunan !== null && bulunan.kapsama >= EK_NOT_ORANI * kapsama && !ekOnce && !sigdi, ayniAdli: ayniAdlilar(n, dizin, enIyi.i) };
}

// --- skeleton: içindekiler ----------------------------------------------------------------------------------------------------------
//
// Bölüm satırı altındaki adla birleşir, aralığı dizindeki maddelerden gelir. ÖLÇÜLDÜ (23 Aralık 2026): 17 canlı tam metnin bölüm satırları tek başına durur ve biri dışında eksiksizdir (5434'ün İKİNCİ KISIM'ı
// kaynakta yok); tohum metinlerinin 101'inde bölüm satırı var, hiçbirinde tam değil (satırı düşmüş ya da adı ve altındaki başlıkla tek satırda birleşmiş). Bu yüzden aralık ancak bölümün nerede bittiği biliniyorsa
// yazılır (`araliklariYaz`), okunamayan tek bölüm satırı da bütün yapıyı düşürür: o zaman madde başlıkları yazılır.

/** Bölüm düzeyleri, üstten alta. */
const DUZEYLER = ["KİTAP", "KISIM", "BAP", "BÖLÜM", "FASIL", "AYIRIM"];
const DUZEY = `(?:${DUZEYLER.join("|")})(?!\\p{L})`;
const DUZEY_SOZU = new RegExp(`(?<!\\p{L})${DUZEY}`, "gu");
const BOLUM_NO = "[0-9]{1,3}|[IVXLC]{1,7}";
/** 1: etiketi; sırası düzeyden önce (2, 3: `ON BİRİNCİ KISIM`, `VII. BÖLÜM`) ya da sonra (4, 5: `KISIM - II`, `BÖLÜM: 6[176]`); 6: aynı satırdaki büyük harfli adı (`BÖLÜM III - SARI HUMMA`). */
const BOLUM_SATIRI = new RegExp(`^((\\p{Lu}[\\p{Lu} ]*(?= )|${BOLUM_NO}) ?[.–-]? ?(${DUZEY})|(${DUZEY}) ?[:–-]? ?(${BOLUM_NO})(?!\\p{L}))(?: ?\\[[0-9]{1,3}\\])*(?: +[–-]? ?((?:(?!${DUZEY})[^\\p{Ll}])+))?$`, "u");
/**
 * Sonuncu bölümün ardından gelen numarasız başlık (TTK ve TMK `SON HÜKÜMLER`, 657 `EK MADDELER`) üst düzeyde ayrı bölümdür: maddeleri sonuncu bölümün değildir. 1: yalnız önekli maddeleri olanın öneki.
 * TTK ile TMK'nın canlı metni elde yoktu; kural onlarda sınanmadı.
 */
const KAPANIS = /^(?:SON HÜKÜMLER|(EK GEÇİCİ|GEÇİCİ|EK) (?:HÜKÜMLER|MADDELER))(?=(?: *\[[0-9]{1,3}\])* *$)/gmu;
/** Bölümü anan ya da alıntılayan satır: bent, fıkra, madde, dipnot, tırnak; ek almış söz (`ÜÇÜNCÜ KISIM'daki`). */
const ANAN_SATIR = new RegExp(`^(?:[“"«([]|[a-zçğıöşü0-9]{1,2}\\)|(?:\\p{L}+ ){0,2}(?:MADDE|Madde) )|${DUZEY}['’]`, "u");
/** `(Ek:22/7/2020-7251/19 md.)`: bölümün adı değil, notu. */
const NOT_SATIRI = /^\(.*\)(?: *\[[0-9]{1,3}\])*$/;
/** Bölüm satırı ile maddenin kenar başlığı arasında ölçülen en çok satır 2'dir; daha çoğu, satırın bölüm başlığı olmadığını gösterir. */
const AD_AZAMI_SATIR = 3;

const BIRLER = ["BİRİNCİ", "İKİNCİ", "ÜÇÜNCÜ", "DÖRDÜNCÜ", "BEŞİNCİ", "ALTINCI", "YEDİNCİ", "SEKİZİNCİ", "DOKUZUNCU"];
const ONLAR = [["ON", "ONUNCU"], ["YİRMİ", "YİRMİNCİ"], ["OTUZ", "OTUZUNCU"], ["KIRK", "KIRKINCI"], ["ELLİ", "ELLİNCİ"]] as const;
/** Sıra sözcükleri boşluksuz: `ONBİRİNCİ` → 11. */
const SIRALAR: ReadonlyMap<string, number> = new Map([...BIRLER.map((b, j) => [b, j + 1] as const), ...ONLAR.flatMap(([on, onuncu], i) => [[onuncu, 10 * (i + 1)] as const, ...BIRLER.map((b, j) => [on + b, 10 * (i + 1) + j + 1] as const)])]);
const ROMEN: Readonly<Record<string, number>> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
/** `ON BİRİNCİ`, `XI`, `11` → 11; okunamıyorsa `undefined`. */
function siraNo(yazim: string): number | undefined {
  const s = yazim.replace(/ /g, "");
  if (/^[0-9]+$/.test(s)) return Number(s);
  if (!/^[IVXLC]+$/.test(s)) return SIRALAR.get(s);
  return Array.from(s, (h, i) => (ROMEN[h]! < (ROMEN[s[i + 1]!] ?? 0) ? -ROMEN[h]! : ROMEN[h]!)).reduce((t, d) => t + d, 0);
}

/** `no`: sırası, numarasız kapanış başlığında `null`; `ilk`: bölüm satırından sonraki ilk maddenin `Maddeler.sira`daki yeri; `onek`: aralığı yalnız bu önekli maddelerden (`EK MADDELER`). */
type Bolum = { duzey: number; no: number | null; yazim: string; ilk: number; onek?: string };

/** Kaynağın iki satıra böldüğü ad: ilk satırı virgülle ya da bağlaçla biter ya da uzundur (ölçülen beş örnekte en kısası 62 karakter). */
const BOLUNMUS_AD = /(?:,| ve| veya| ile)$|^.{55,}$/;
/** Bölüm satırının altındaki ad: hemen altındaki satır her zaman odur, ikincisi ad bölünmüşse ve maddenin kenar başlığı değilse. Altındaki metin başlık değilse `null`. */
function bolumAdi(metin: string, bas: number, son: number, baslikBasi: number): string | null {
  const satirlar: { satir: string; bas: number }[] = [];
  let yer = bas;
  for (const ham of metin.slice(bas, son).split("\n")) {
    const satir = pyKirp(ham);
    if (satir !== "" && !NOT_SATIRI.test(satir)) satirlar.push({ satir, bas: yer });
    yer += ham.length + 1;
  }
  const [ilk, ikinci] = satirlar;
  if (satirlar.filter((x) => x.bas < baslikBasi).length > AD_AZAMI_SATIR) return null;
  const devam = ilk !== undefined && BOLUNMUS_AD.test(ilk.satir) && ikinci !== undefined && ikinci.bas < baslikBasi && !BASLIK_NUMARASI.test(ikinci.satir) && !ikinci.satir.endsWith(":");
  return [ilk, ...(devam ? [ikinci] : [])].map((x) => imsiz(x?.satir ?? "")).join(" ");
}

/** Kanunun bölümleri metin sırasıyla; okunamayan bir bölüm satırı varsa `null`. */
function bolumleriBul(metin: string, { dizin: { basliklar, kanunSonu }, sira }: Maddeler): Bolum[] | null {
  const govde = metin.slice(0, kanunSonu ?? metin.length);
  const satirlar: { bas: number; son: number; m: RegExpExecArray }[] = [];
  let okunan = 0;
  for (const { index } of govde.matchAll(DUZEY_SOZU)) {
    if (index < okunan) continue; // aynı satırda
    const bas = govde.lastIndexOf("\n", index) + 1;
    const n = govde.indexOf("\n", index);
    okunan = n < 0 ? govde.length : n;
    const satir = pyKirp(govde.slice(bas, okunan));
    if (ANAN_SATIR.test(satir)) continue;
    const m = BOLUM_SATIRI.exec(satir);
    if (m === null) return null;
    satirlar.push({ bas, son: okunan, m });
  }

  /** `[son, …)`dan sonraki ilk madde ve araya giren ad; araya metin giriyorsa ya da madde kanunun değilse (alıntı) `null`. */
  const altindaki = (son: number): { ilk: number; ad: string } | null => {
    const sonraki = basliklar.findIndex((b) => b.ofset >= son);
    const ilk = sonraki < 0 ? sira.length : sira.indexOf(sonraki);
    const uc = Math.min(satirlar.find((s) => s.bas >= son)?.bas ?? govde.length, basliklar[sonraki]?.ofset ?? govde.length);
    const ad = bolumAdi(metin, son, uc, sonraki < 0 ? uc : Math.min(uc, baslikliOfset(metin, basliklar, sonraki)));
    return ilk < 0 || ad === null ? null : { ilk, ad };
  };
  const bolumler: (Bolum & { bas: number })[] = [];
  for (const { bas, son, m } of satirlar) {
    const no = siraNo(m[2] ?? m[5]!);
    const alt = altindaki(son);
    if (no === undefined || alt === null) return null;
    bolumler.push({ bas, duzey: DUZEYLER.indexOf(m[3] ?? m[4]!), no, yazim: `${m[1]!} ${m[6] === undefined ? alt.ad : imsiz(m[6])}`.trimEnd(), ilk: alt.ilk });
  }

  const duzey = Math.min(...bolumler.map((b) => b.duzey));
  const sonUst = bolumler.findLast((b) => b.duzey === duzey);
  for (const { index, 0: yazim, 1: onek } of sonUst === undefined ? [] : govde.matchAll(KAPANIS)) {
    if (index < sonUst!.bas || satirlar.some((s) => s.son < index && pyKirp(govde.slice(s.son, index)) === "")) continue; // ikincisi: hemen üstündeki bölümün adı
    const alt = altindaki(govde.indexOf("\n", index));
    if (alt !== null) bolumler.push({ bas: index, duzey, no: null, yazim, ilk: alt.ilk, ...(onek === undefined ? {} : { onek: trKucuk(onek) }) });
  }
  return bolumler.sort((a, b) => a.bas - b.bas);
}

const onekiNe = (b: MaddeBasligi): string => b.araliklar[0]!.ilk.onek;
/** `sira`nın `[ilk, son)` arasındaki maddeleri: `m. 207–649`; düz maddesi yoksa öneklileri (`geçici m. 1–3`), hiç yoksa `""`. `onek` verilirse yalnız o öneklilerinki. */
function maddeAraligi({ dizin, sira }: Maddeler, ilk: number, son: number, onek?: string): string {
  const hepsi = sira.slice(ilk, son).map((i) => dizin.basliklar[i]!);
  const secilen = hepsi.filter((b) => onekiNe(b) === (onek ?? ""));
  const [a, z] = secilen.length > 0 || onek !== undefined ? [secilen[0], secilen.at(-1)] : [hepsi[0], hepsi.at(-1)];
  return a === undefined || z === undefined || onekiNe(a) !== onekiNe(z) ? "" : maddeAdi(a, z);
}

/** `saglam`: numaralı ve nerede bittiği belli bölüm. */
type Girdi = { duzey: number; metin: string; saglam: boolean };
/**
 * Bölümler ağaç sırasıyla: `BİRİNCİ KISIM Genel Hükümler (m. 1–206)`. `[ilk, son)`: üst bölümün maddeleri. Aralık ancak bölümün nerede bittiği belliyse yazılır: ardından sırada bir sonraki kardeşi geliyorsa ya da
 * sonuncu kardeşse, kardeşlerin hepsi metindeyse (arada eksik yok) ve üst bölümün sonu belliyse. Yoksa satırı düşmüş bölümün maddeleri öncekinin sanılırdı.
 */
function araliklariYaz(maddeler: Maddeler, bolumler: readonly Bolum[], ilk: number, son: number, sonuBelli: boolean): Girdi[] {
  if (bolumler.length === 0) return [];
  const duzey = Math.min(...bolumler.map((b) => b.duzey));
  const yerler = bolumler.flatMap((b, i) => (b.duzey === duzey ? [i] : []));
  const bas = bolumler[yerler[0]!]!;
  const eksiksiz = (bas.no === 1 || bas.ilk === ilk) && yerler.every((y, k) => k === 0 || bolumler[y]!.no === null || bolumler[y]!.no === bolumler[yerler[k - 1]!]!.no! + 1);
  return [
    ...araliklariYaz(maddeler, bolumler.slice(0, yerler[0]), ilk, bas.ilk, bas.no === 1),
    ...yerler.flatMap((y, k) => {
      const b = bolumler[y]!;
      const sonraki = bolumler[yerler[k + 1]!];
      const bitis = sonraki?.ilk ?? son;
      const belli = typeof sonraki?.no === "number" ? sonraki.no === b.no! + 1 : (b.no === null || eksiksiz) && (sonraki !== undefined || sonuBelli);
      const aralik = belli ? maddeAraligi(maddeler, b.ilk, bitis, b.onek) : "";
      return [{ duzey, metin: b.yazim + (aralik === "" ? "" : ` (${aralik})`), saglam: belli && b.no !== null }, ...araliklariYaz(maddeler, bolumler.slice(y + 1, yerler[k + 1]), b.ilk, bitis, belli)];
    }),
  ];
}

/** Üst düzeyden başlayarak, sığdığı kadar; `"; "` ile birleşince `azami` karakteri aşmaz. Yazılmayan varsa sonda "…". */
function sigdir(girdiler: readonly Pick<Girdi, "duzey" | "metin">[], azami: number): string[] {
  const hepsi = girdiler.map((g) => g.metin);
  if (hepsi.join("; ").length <= azami) return hepsi;
  const secilen = new Set<number>();
  let kalan = azami - 1; // sondaki "…"
  for (const i of [...girdiler.keys()].sort((a, b) => girdiler[a]!.duzey - girdiler[b]!.duzey || a - b)) {
    kalan -= hepsi[i]!.length + 2;
    if (kalan < 0) break;
    secilen.add(i);
  }
  return secilen.size === 0 ? [] : [...hepsi.filter((_, i) => secilen.has(i)), "…"];
}

/**
 * Mevzuatın içindekiler girdileri: bölümleri adı ve madde aralığıyla; bölümü yoksa ya da yapısı okunamıyorsa madde başlıkları (`m. 1 Amaç`), o da yoksa madde aralıkları (`m. 1–45; geçici m. 1–3`). `"; "` ile birleşince en çok `azami` karakter.
 * Metinde madde yoksa `null`: çağıran genel başlık kuralına döner. Yürütme maddesinden sonrası (cetvel) okunmaz.
 */
export function mevzuatIcindekiler(metin: string, azami: number): string[] | null {
  const maddeler = kendiMaddeleri(metin);
  if (maddeler === null) return null;
  const { dizin, sira } = maddeler;
  const bolumler = araliklariYaz(maddeler, bolumleriBul(metin, maddeler) ?? [], 0, sira.length, true);
  const ustDuzey = Math.min(...bolumler.map((b) => b.duzey));
  if (bolumler.filter((b) => b.duzey === ustDuzey && b.saglam).length >= 2) return sigdir(bolumler, azami);

  const basliklar: { duzey: number; metin: string }[] = [];
  for (let i = 0, uzunluk = 0; i < sira.length && uzunluk <= azami; i++) {
    const ad = baslikAdi(baslikMetni(metin, dizin.basliklar, sira[i]!), AD_BASLIK_AZAMI);
    if (ad === "") continue;
    basliklar.push({ duzey: 0, metin: `${maddeAdi(dizin.basliklar[sira[i]!]!)} ${ad}` });
    uzunluk += basliklar.at(-1)!.metin.length + 2;
  }
  if (basliklar.length > 0) return sigdir(basliklar, azami);
  const onekler = new Set(["", ...sira.map((i) => onekiNe(dizin.basliklar[i]!))]);
  return sigdir(Array.from(onekler, (o) => ({ duzey: 0, metin: maddeAraligi(maddeler, 0, sira.length, o) })).filter((g) => g.metin !== ""), azami);
}
