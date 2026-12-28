// Aynı makalenin iki künyesini tek kayda indirir; toplama (`topla.ts`) ve arama dizini (`ara.ts`) aynı ölçüyü kullanır.
//
// İKİ AYRI makaleyi birleştirmek, bir makaleyi iki kez göstermekten kötüdür: emin olunamayan çift ayrı kalır. Eşikler 28 Aralık 2026 deposunda (11.068 künye) aday çiftler okunarak seçildi.

import type { DoktrinKunyesi } from "../tipler";
import { sozcukler } from "./crossref";

/** Kesme işareti yerine boşluk yazan kaynakta («Kanun un») ek ayrı sözcük gibi durur; önceki sözcüğe eklenir. İki yana da aynen uygulanır. Tek `i` ek sayılmaz: «Sorunu I» serinin birinci kısmıdır. */
const EKLER: ReadonlySet<string> = new Set(["a", "e", "u", "in", "un", "nin", "nun", "da", "de", "ta", "te", "na", "ne", "ya", "ye", "yi", "yu", "nda", "nde", "dan", "den"]);

/** Başlığın karşılaştırılan sözcükleri: küçük harfli, şapkasız ve noktasız, kesme işaretsiz. */
function baslikSozleri(baslik: string): string[] {
  const cikti: string[] = [];
  for (const s of sozcukler(baslik.normalize("NFD").replace(/[\p{M}'’‘`´]+/gu, ""))) {
    if (cikti.length > 0 && EKLER.has(s)) cikti[cikti.length - 1] += s;
    else cikti.push(s);
  }
  return cikti;
}

const ROMA_YA_DA_SAYI = /^(?:[ivxl]+|.*\p{N}.*)$/u;
const KISIM_SOZU = /^(?:bölüm|kısım|part|teil|partie)$/u;

/** `tam`: bütün başlık; `asil`: ` / ` ile eklenen çevirisinden önceki kısım. */
type Kayit = { k: DoktrinKunyesi; tam: string; asil: string; soz: string[]; ikizli: boolean };

function kayitKur(k: DoktrinKunyesi): Kayit {
  const cizgi = k.baslik.indexOf(" / ");
  const bol = cizgi >= 0 && sozcukler(k.baslik.slice(cizgi + 3)).every((s) => ROMA_YA_DA_SAYI.test(s) || KISIM_SOZU.test(s)) ? -1 : cizgi; // «… / II» çeviri değil, kısım numarasıdır
  const soz = baslikSozleri(bol < 0 ? k.baslik : k.baslik.slice(0, bol));
  const asil = soz.join(" ");
  return { k, soz, asil, tam: bol < 0 ? asil : baslikSozleri(k.baslik).join(" "), ikizli: false };
}

/** Genel başlık («Kitap İncelemesi», «Güncel Yargı Kararları») tek başına kimlik değildir. */
const AYIRICI_SOZ = 4;
/** Başlığın biri yalnız öbüründe olmayan çeviriyi taşıyorsa da aynıdır. */
const ayniBaslik = (a: Kayit, b: Kayit): boolean => a.soz.length >= AYIRICI_SOZ && a.asil === b.asil && (a.tam === b.tam || a.tam === a.asil || b.tam === b.asil);

const adKumeleri = (adlar: readonly string[]): Set<string>[] => adlar.map((ad) => new Set(sozcukler(ad.normalize("NFD").replace(/\p{M}+/gu, ""))));
const kapsar = (buyuk: Set<string>, kucuk: Set<string>): boolean => [...kucuk].every((s) => buyuk.has(s));
const adUyar = (x: Set<string>, y: Set<string>): boolean => kapsar(x, y) || kapsar(y, x);

/**
 * Yazar listeleri aynı makalenin olabilir mi: biri boşsa ya da bir addaki bütün sözcükler öbür listedeki bir adda geçiyorsa evet. Ad sırası, orta ad ve Türkçe harf farkı ayrım sayılmaz.
 * Kısaltılmış ad («A. Yazar») örtüşmez: yinelenen kayıt, kaybolan makaleden iyidir.
 */
function yazarlarOrtusur(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  const bler = adKumeleri(b);
  return adKumeleri(a).some((x) => bler.some((y) => adUyar(x, y)));
}
const yazariVeOrtusur = (a: DoktrinKunyesi, b: DoktrinKunyesi): boolean => a.yazarlar.length > 0 && b.yazarlar.length > 0 && yazarlarOrtusur(a.yazarlar, b.yazarlar);
function ayniYazarlar(a: DoktrinKunyesi, b: DoktrinKunyesi): boolean {
  if (a.yazarlar.length === 0 || a.yazarlar.length !== b.yazarlar.length) return false;
  const [x, y] = [adKumeleri(a.yazarlar), adKumeleri(b.yazarlar)];
  return x.every((ad) => y.some((o) => adUyar(ad, o))) && y.every((ad) => x.some((o) => adUyar(ad, o)));
}

/** Boş ve «0» (erken görünümde yazılır) yer bildirmez. */
const dolu = (v: string | null): v is string => v !== null && v !== "0";
const yersiz = (k: DoktrinKunyesi): boolean => !dolu(k.cilt) && !dolu(k.sayi);

/** Aynı kaynağın iki kaydı: ikisinin de bildirdiği alan aynıysa ya da biri hiç yer bildirmiyorsa. Başka sayıdaki aynı başlık seri yazıdır. */
const yerCelismez = (a: DoktrinKunyesi, b: DoktrinKunyesi): boolean =>
  yersiz(a) || yersiz(b) || ((!dolu(a.cilt) || !dolu(b.cilt) || a.cilt === b.cilt) && (!dolu(a.sayi) || !dolu(b.sayi) || a.sayi === b.sayi));
/** İki ayrı kaynak: bir dergide cilt ile sayı yer değiştirmiş yazılıyor (2/4 ile 4/2), o yüzden hangisinin cilt olduğuna bakılmaz. */
function yerUyar(a: DoktrinKunyesi, b: DoktrinKunyesi): boolean {
  const [az, cok] = [a, b].map((k) => [k.cilt, k.sayi].filter(dolu)).sort((x, y) => x.length - y.length) as [string[], string[]];
  return az.every((v) => {
    const i = cok.indexOf(v);
    if (i >= 0) cok.splice(i, 1);
    return i >= 0;
  });
}

/** Kısa biçimin üstüne gelen çekim eki. `lı`, `cı`, `me`, `m` sayılmaz: «sigorta» ile «sigortalı», «işlet» ile «işletme» ayrı sözcüktür. */
const CEKIM_EKI = /^(?:[aeıiouüns]|[ıiuü]n|e[ns])$/u;
/**
 * Yazım hatası ya da çekim farkı: yalnız sona gelen kısa çekim eki ya da art arda iki kez yazılmış bir iki harf («hukukukunda»). Harf değiştirme sayılmaz: «sigortacının» ile «sigortalının», «ihtiyati» ile «ihtiyari» ayrı sözcüktür.
 * ÖLÇÜLDÜ (28 Aralık 2026): depodaki gerçek yazım farklarının hepsi bu iki biçimdedir.
 */
function yazimFarki(a: string, b: string): boolean {
  const [kisa, uzun] = a.length <= b.length ? [a, b] : [b, a];
  if (kisa.length < 5 || /\p{N}/u.test(a + b)) return false;
  let p = 0;
  while (p < kisa.length && kisa[p] === uzun[p]) p++;
  if (p === kisa.length && CEKIM_EKI.test(uzun.slice(p))) return true;
  const n = uzun.length - kisa.length;
  return (n === 1 || n === 2) && p >= n && uzun.slice(p, p + n) === uzun.slice(p - n, p) && uzun.slice(p + n) === kisa.slice(p);
}

const BENZER_SOZ = 8;
const DEGISEN_SONEK_SOZ = 12;

/**
 * DOI'li ile DOI'siz kaydın başlığı birebir değil ama aynı makalenin mi: sözcük sayısı eşit ve en çok iki sözcükte yazım farkı; ya da uzun başlığın yalnız SON sözcüğü başka
 * («… Getirdiği Değişiklikler» / «… Yenilikler») ve DOI'li kayıt henüz cilt ve sayı almamış.
 */
function benzerBaslik(doili: Kayit, obur: Kayit): boolean {
  const [a, b] = [doili.soz, obur.soz];
  if (a.length !== b.length || a.length < BENZER_SOZ) return false;
  const farkli = a.flatMap((s, i) => (s === b[i] ? [] : [i]));
  if (farkli.length > 2) return false;
  if (farkli.every((i) => yazimFarki(a[i]!, b[i]!))) return true;
  const son = a.length - 1;
  return farkli.length === 1 && farkli[0] === son && a.length >= DEGISEN_SONEK_SOZ && yersiz(doili.k) && !ROMA_YA_DA_SAYI.test(a[son]!) && !ROMA_YA_DA_SAYI.test(b[son]!);
}

/** `ikinci`nin bilgisiyle tamamlanmış künye: DOI'li, o yoksa yeri belli olan kalır. Cilt ile sayı iki kaynakta yer değiştirmiş olabileceği için karışık alınmaz. */
function birlestir<T extends DoktrinKunyesi>(ilk: T, ikinci: T): T {
  const sira = (k: DoktrinKunyesi): number => (k.doi === null ? 0 : 2) + (yersiz(k) ? 0 : 1);
  const [kalan, giden] = sira(ikinci) > sira(ilk) ? [ikinci, ilk] : [ilk, ikinci];
  const yeni: T = { ...kalan, lisans: kalan.lisans ?? giden.lisans };
  if (yersiz(kalan) && !yersiz(giden)) [yeni.cilt, yeni.sayi] = [giden.cilt, giden.sayi];
  else if (dolu(kalan.cilt) && kalan.cilt === giden.cilt) yeni.sayi ??= giden.sayi;
  else if (dolu(kalan.sayi) && kalan.sayi === giden.sayi) yeni.cilt ??= giden.cilt;
  return yeni;
}

/** `kunye`: kümenin tek künyesi; `sira`: girdide onu oluşturanların yerleri. */
export type MakaleKumesi<T> = { kunye: T; sira: number[] };

/**
 * Aynı makalenin künyelerini birleştirir; kümeler ilk üyesinin sırasıyla gelir, girdiler değiştirilmez. Aynı DOI'yi çağıran kendisi ayıklar.
 *   - DOI'siz kayıt: aynı derginin aynı cilt ve sayısındaki aynı başlık, örtüşen yazar; ya da aynı dergi ve yılda, yeri çelişmeyen, örtüşen yazarlı aynı başlık (en az dört sözcük).
 *   - İki DOI (erken görünüm ve basılı kayıt, iki kez kayıt): aynı dergi, yıl, başlık ve yazar listesi; yer çelişmez.
 *   - DOI'li ile DOI'siz, başlık yalnız benzer (`benzerBaslik`): DOI'li kaydın henüz DOI'siz ikizi yoksa.
 * Birden çok aday varsa hangisi olduğu bilinemez, kayıt ayrı kalır.
 */
export function ayniMakaleKumeleri<T extends DoktrinKunyesi>(kunyeler: readonly T[]): MakaleKumesi<T>[] {
  const cikti: (Kayit & { k: T })[] = [];
  const yerdekiler = new Map<string, (Kayit & { k: T })[]>();
  const yildakiler = new Map<string, (Kayit & { k: T })[]>();
  const ekle = <V>(harita: Map<string, V[]>, anahtar: string, deger: V): void => {
    const sira = harita.get(anahtar);
    if (sira === undefined) harita.set(anahtar, [deger]);
    else sira.push(deger);
  };
  const yerAnahtari = (r: Kayit): string | null => (r.k.cilt === null || r.k.sayi === null ? null : JSON.stringify([r.k.dergi, r.k.cilt, r.k.sayi, r.tam]));
  const yilAnahtari = (r: Kayit): string => JSON.stringify([r.k.dergi, r.k.yil, r.asil]);
  const kat = (hedef: Kayit & { k: T }, k: T): void => {
    if (hedef.k.doi === null || k.doi === null) hedef.ikizli = true;
    hedef.k = birlestir(hedef.k, k);
  };

  // DOI'liler önce: DOI'siz kayıt eşini sıra ne olursa olsun bulsun.
  const sirali = kunyeler.map((k, i) => ({ k, i })).sort((a, b) => Number(a.k.doi === null) - Number(b.k.doi === null) || a.i - b.i);
  const uyeler = new Map<Kayit, number[]>();
  for (const { k, i } of sirali) {
    const r = kayitKur(k) as Kayit & { k: T };
    const yer = yerAnahtari(r);
    let ayni = k.doi === null && yer !== null ? yerdekiler.get(yer)?.find((x) => yazarlarOrtusur(x.k.yazarlar, k.yazarlar)) : undefined;
    if (ayni === undefined && k.yil !== null) {
      const adaylar = (yildakiler.get(yilAnahtari(r)) ?? []).filter(
        (x) =>
          ayniBaslik(x, r) &&
          (x.k.doi !== null && k.doi !== null ? ayniYazarlar(x.k, k) && yerCelismez(x.k, k) : (x.k.doi !== null || k.doi !== null) && yazariVeOrtusur(x.k, k) && yerUyar(x.k, k)),
      );
      if (adaylar.length === 1) ayni = adaylar[0]; // birden çok aday (birbirinden ayrı sayılardaki aynı başlık): hangisi olduğu bilinemez
    }
    if (ayni !== undefined) {
      kat(ayni, k);
      uyeler.get(ayni)!.push(i);
      continue;
    }
    cikti.push(r);
    uyeler.set(r, [i]);
    if (yer !== null) ekle(yerdekiler, yer, r);
    ekle(yildakiler, yilAnahtari(r), r);
  }

  // Benzer başlık en sona: birebir eşler yerini bulduktan sonra.
  const dergiYili = (r: Kayit): string => JSON.stringify([r.k.dergi, r.k.yil]);
  const doililer = new Map<string, (Kayit & { k: T })[]>();
  for (const r of cikti) if (r.k.doi !== null && r.k.yil !== null) ekle(doililer, dergiYili(r), r);
  const katilan = new Set<Kayit>();
  for (const r of cikti) {
    if (r.k.doi !== null) continue;
    const adaylar = (doililer.get(dergiYili(r)) ?? []).filter((x) => !x.ikizli && benzerBaslik(x, r) && yazariVeOrtusur(x.k, r.k) && yerUyar(x.k, r.k));
    if (adaylar.length !== 1) continue;
    kat(adaylar[0]!, r.k);
    uyeler.get(adaylar[0]!)!.push(...uyeler.get(r)!);
    katilan.add(r);
  }
  return cikti
    .filter((r) => !katilan.has(r))
    .map((r) => ({ kunye: r.k, sira: uyeler.get(r)!.sort((a, b) => a - b) }))
    .sort((a, b) => a.sira[0]! - b.sira[0]!);
}

export const ayniMakaleleriBirlestir = <T extends DoktrinKunyesi>(kunyeler: readonly T[]): T[] => ayniMakaleKumeleri(kunyeler).map((k) => k.kunye);
