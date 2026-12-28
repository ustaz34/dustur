// Fıkra ayırma: tek maddenin metninden numaralı fıkraları ve bir fıkranın harfli bentlerini ayırır. Saf modül; `mevzuat_getir` ve `kunye_dogrula` okur.
//
// Fıkra, satır başında `(1)`, `(2)` … diye ve 1'den başlayıp birer artarak gelen bölümdür; ilki madde başlığının satırında olabilir (`MADDE 9 – (1) …`). Sonraki fıkraya dek bentler ve alt satırlar onundur.
// Değişiklik notu (`(Ek fıkra: …)`, `(Değişik: …)`), `(…)` ve dipnot imi (`[12]`; yönetmelikte nota bitişik `(2)`) numaranın önünde de ardında da durabilir.
//
// İLKE: yanlış «var» ve yanlış «yok», «bilinmiyor»dan kötüdür. Numaraların fıkra numarası olduğundan kuşku varsa bütün madde `belirsiz`dir, hiçbir fıkra kesin sayılmaz:
//   - ilk fıkra `(1)` ile başlamıyor: sonraki numaralar bir listenin olabilir;
//   - sıra bozuluyor: bent içindeki, alıntıdaki ya da cetveldeki `(1)` yinelenir; numarasız ya da silinmiş fıkra boşluk bırakır; tek satır birden çok fıkranındır (`(2) – (4) (Mülga: …)`);
//   - numara açık bir tırnağın içinde, küçük harfle süren bir sözün başında ya da virgülle biten satırın ardında: alıntı, satır sonunda bölünmüş gönderme ya da liste ögesidir;
//   - sıradaki numara fıkranın içinde, ardında gönderme sözü (`numaralı`, `sayılı`, `ve`, virgül …) olmadan geçiyor ya da başka biçimde (`3)`) yazılı; fıkra numarasız eklenmiş; bir bent numaralı listeyle (`a) (1) …`) başlıyor;
//   - fıkra yeni bir metin haber veriyor (`… aşağıdaki şekilde değiştirilmiştir.`) ve ardından bir madde ya da numaralı fıkra, ya da tanınan bir tırnakla açılmamış söz geliyor: numaralar o metnin olabilir;
//   - metinde ikinci bir madde başlığı var ya da başlık birden çok maddenin.
// Maddelerinin fıkraları numarasız kanunda (6098, 213) paragraflar sayılır, ama hangi satırın fıkra, hangisinin bent ya da onun devamı olduğu yazımdan kesin anlaşılmaz: sayı bilgidir, hüküm değildir.
//
// Bent: harfin ardında gönderme sürüyorsa (`(2) (a), (b) ve (c) bentleri gereğince`) bent değildir. `z`den sonra `aa`, `bb` … `zz`, `aaa` gelir (tohumda 11 tanım maddesi, 468 bent; hepsi doğru ayrılıyor); daha önce gelen `aa)` bir bendin alt bendidir. Son bendin ardındaki cümle, bent virgülle bitiyorsa ya da kaldırılmışsa fıkranındır; öbür durumlarda bentte bırakılır, kesin olmadığı söylenir.
//
// ÖLÇÜLDÜ (28 Aralık 2026, yerel tohum: 42.458 madde; kanun, KHK, CBK, tüzük): 9.975 maddenin fıkraları numaralı ve kesin ayrılıyor, 31.451'inin numarası yok. Numarası olup kesin sayılmayan ≈ 150 madde (yarısından
// çoğunda ilk fıkra numarasız). Kanunların kendi maddelerine yaptığı «Bu Kanunun N inci maddesinin … fıkrası» göndermelerinden numaralı maddeye düşen 265'inin hepsi bulundu, hiçbirine «yok» denmedi. Bütün tohum 0,6 sn.
// Tohumda yönetmelik yok: tek bir yönetmelikte (25 madde, 71 fıkra, 72 bent) satır başlarının bağımsız sayımıyla aynı sonuç çıktı.

import { MADDE_ONEKI, MADDE_TIRESI } from "./madde-ayikla";

/** `hukumsuz`: numaranın ardında yalnız değişiklik notu var (`(4) (Mülga: …)`): fıkra kaldırılmış ya da iptal edilmiş olabilir. */
export type Fikra = { no: number; metin: string; hukumsuz: boolean };
export type FikraDizini =
  | { tur: "numarali"; fikralar: readonly Fikra[] }
  /** `numarasiz`: maddede hiç fıkra numarası yok. `paragraflar`: bentleri ve devam satırları kendilerine eklenmiş paragraflar. `numaralilar`: metinde `(N)` diye başlayan bölümler, sırasıyla. */
  | { tur: "belirsiz"; neden: string; numarasiz: boolean; paragraflar: readonly string[]; numaralilar: readonly { no: number; metin: string }[] };

// --- satırlar --------------------------------------------------------------------------------------------------------------------

const BASLIK_SOZU = `(?:(?:${MADDE_ONEKI})\\s+){0,2}(?:MADDE|Madde|madde)`;
/** Başlığın bakılan en uzun kısmı (karakter). Ölçülen en uzun ortak başlık 11 numara, 40 karakterdir. */
const BASLIK_AZAMI = 300;
/** Maddenin başlık satırı; kenar başlığı onun üstünde durur. */
const BASLIK_SATIRI = new RegExp(`^\\s*${BASLIK_SOZU}\\s*(?:[0-9]|l(?!\\p{L})|${MADDE_TIRESI})`, "u");
/**
 * Madde numarası. Kaynak 1'in yerine `l` yazabiliyor (213 `Madde 4l7`, 4059 `MADDE l/A`): `l` rakam sayılır, bitişik harf eki (`25a`) olamaz. İkisi de olsaydı `5l` iki türlü okunur, aşağıdaki yineleme üstel
 * sürerdi. Numara sonuna dek okunur (sondaki bakış): her yerde tek okunuşu vardır.
 */
const MADDE_NUMARASI = "[0-9l]{1,6}(?:\\s?/\\s?\\p{L}{1,3}|(?!l)\\p{L})?(?![0-9\\p{L}])(?:\\s?\\[[0-9]{1,3}\\]){0,4}";
/** Başlığın sözü, numarası ve tiresi. */
const BASLIK = new RegExp(`^\\s*${BASLIK_SOZU}\\s*(?:${MADDE_NUMARASI}\\s*)?(?:\\.\\s*)?(?:${MADDE_TIRESI}\\s*){0,2}`, "u");
/** `Madde 6 ilâ 11 – (Mülga: …)`, `MADDE 5 - 6 - (… yerine işlenmiştir.)`: aynı metin birden çok maddenin. */
const ORTAK_BASLIK = new RegExp(`^\\s*${BASLIK_SOZU}\\s*${MADDE_NUMARASI}(?:\\s*(?:${MADDE_TIRESI}|,|ve|il[aâ])\\s*${MADDE_NUMARASI}){1,10}\\s*(?:${MADDE_TIRESI}\\s*)?\\(`, "u");

/** Satır başında duran ve fıkranın sözü olmayan bir parça: değişiklik notu, `(…)`, dipnot imi. İptal notunun sözü ayracın dışında da kalabiliyor: `İptal: (Anayasa Mahkemesinin 11/6/2009 …)` (5402 m. 2). */
const ON_PARCA = /(?:\(\s?(?:mülga|değişik|ek|yeniden|başlığı|[İi]ptal|mükerrer|son|ilk|\p{L}{2,9}nc[iıuü])(?!\p{L})[^()]{0,400}(?:\([^()]{0,200}\)[^()]{0,200}){0,3}\)|(?:[İi]ptal|mülga)\s?:\s?\([^()0-9]{0,200}[0-9][^()]{0,400}\)|\((?:…|\.{3})\)|\[[0-9]{1,3}\])\s*/iuy;
const NUMARA = /\(\s?([1-9][0-9]?)\s?\)/y;
/** Fıkrayı anan not: numarasız eklenmiş ya da numarası silinmiş fıkranın yerinde durur. */
const FIKRA_NOTU = /^\([^()]{0,60}fıkra/iu;
/** Neyin eklendiğini ya da değiştiğini söylemeyen not: `(Ek: 1/2/2020-7000/1 md.) Kurum ayrıca …`. Satır başındaysa fıkranın notu olabilir. */
const ADSIZ_NOT = /^\(\s?(?:ek|değişik|yeniden|mülga|[İi]ptal)(?!\p{L})(?![^()]{0,60}(?:cümle|paragraf|ibare|ben[dt]|cetvel|liste|tablo|bölüm|kısım|başlı[kğ]))/iu;
/** `a)`, `(a)`, `aa)`, `aaa)`, `1)`, `1.`, `I -`, `-`, `•`: fıkranın içindeki öge. */
const OGE = /^(?:\(?(?:\p{L}{1,2}|[0-9]{1,2}|[IVX]{1,5})\s?[).]|\(?(\p{Ll})\1\1\s?\)|[IVX]{1,5}\s?[-–—]|[0-9]{1,2}\s?[-–—]|\p{L}\s?[-–—]\s|[-–—•*])/u;

type Satir = {
  metin: string;
  /** Baştaki notlar ve imler. */
  on: string;
  /** Satır başındaki `(N)`; yoksa `null`. */
  no: number | null;
  /** Numara bir nota bitişik: dipnot imi de olabilir. */
  imOlabilir: boolean;
  /** Notların ve numaranın ardında kalan söz. */
  kalan: string;
};

/**
 * Nota bitişik ayraçlı sayı dipnot imidir: yönetmelikler imi böyle yazar (`(Ek:RG-1/2/2020-31000)(2)`), kanunda da örneği var (197 m. 6, 5369 m. 6). Tohumda nota bitişik yazılmış fıkra numarası yok. Ardında yeni bir
 * numara, not ya da satır sonu varsa kesin imdir; söz varsa numara da olabilir.
 */
const NOT_IMI = /\([1-9][0-9]?\)\s*/y;
const IMIN_ARDI = /$|\([1-9][0-9]?\)|\((?:mülga|değişik|ek|yeniden|[İi]ptal)(?!\p{L})/iuy;

/** `numarali`: metin fıkranın ya da bendin numarasından sonrası; orada nota bitişik sayı ancak dipnot imidir. */
function satirOku(metin: string, numarali = false): Satir {
  let yer = 0;
  let imOlabilir = false;
  while (!imOlabilir) {
    ON_PARCA.lastIndex = yer;
    const m = ON_PARCA.exec(metin);
    if (m === null) break;
    yer = NOT_IMI.lastIndex = ON_PARCA.lastIndex;
    if (!m[0].endsWith(")") || !NOT_IMI.test(metin)) continue;
    IMIN_ARDI.lastIndex = NOT_IMI.lastIndex;
    if (numarali || IMIN_ARDI.test(metin) || !(FIKRA_NOTU.test(m[0]) || ADSIZ_NOT.test(m[0]))) yer = NOT_IMI.lastIndex;
    else imOlabilir = true;
  }
  const on = metin.slice(0, yer);
  NUMARA.lastIndex = yer;
  const n = NUMARA.exec(metin);
  return { metin, on, no: n === null ? null : Number(n[1]), imOlabilir, kalan: metin.slice(n === null ? yer : NUMARA.lastIndex).trim() };
}

/** Sözü kalmamış mı: yalnız değişiklik notu, `(…)` ve dipnot imi. */
const yalnizNotMu = (s: string): boolean => {
  const { on, no, kalan } = satirOku(s.trim(), true);
  return on !== "" && no === null && /^[\s.0-9]*$/u.test(kalan);
};

/** Metin boyunca açık tırnakları izler. Kesme imi (`’`) tırnak sayılmaz. Düz tırnağın açanı ile kapayanı aynıdır, sırayla sayılır. */
function tirnakIzle(): (s: string) => boolean {
  let egri = 0;
  let duz = false;
  return (s) => {
    for (const [im] of s.matchAll(/[“”«»"]/gu)) {
      if (im === '"') duz = !duz;
      else if (im === "“" || im === "«") egri++;
      else if (egri > 0) egri--;
    }
    return egri > 0 || duz;
  };
}

/** Ardından yeni bir metin geleceğini söyleyen değişiklik cümlesi: `… maddesine aşağıdaki fıkra eklenmiştir.` 1: kesin değişiklik sözü; yoksa söz bir tabloyu da haber veriyor olabilir (`… aşağıdaki şekilde düzenlenmiştir.`). */
const YENI_METIN_SOZU = /[Aa]şağıda\p{Ll}{0,3}(?!\p{L})(?:[^.]|\.(?!\s)){0,300}?(?:(değiştirilmiş|eklenmiş|il[aâ]ve edilmiş|yeniden düzenlenmiş)|düzenlenmiş|getirilmiş)(?:tir)?(?!\p{L})/gu;
/** Değişiklik cümlesinin kalanı ve dipnot imleri: `… ve diğer fıkralar buna göre teselsül ettirilmiştir.[2]` */
const CUMLE_KALANI = /^(?:[^.:;]|\.(?=\p{N})){0,400}[.:;]?(?:\s?\[[0-9]{1,3}\]){0,4}\s*/u;
/** Tırnağı ne olursa olsun bir maddenin ya da numaralı fıkranın başı mı: `“(2) …`, `''Madde 7 – …`. */
function maddeBasiMi(s: string): boolean {
  const soz = s.slice(0, 2 * BASLIK_AZAMI).replace(/^[^\p{L}\p{N}([]{1,10}/u, "");
  return BASLIK_SATIRI.test(soz) || satirOku(soz).no !== null;
}
/**
 * Satır yeni bir metin haber veriyor ve ardından o metnin geldiği ya da nerede bittiği kesin değil mi? Gelen metin bir maddenin ya da numaralı fıkranın başıysa numaralar karışabilir. Numarasızsa yalnız tanınan bir
 * tırnakla (`“`, `«`, `"`) açılmışsa sınırı bellidir: `''…''`, `‘…’` ve tırnaksız alıntı izlenemez. `sonraki`: alttaki satır, yoksa `null`.
 */
function yeniMetinKusku(satir: string, sonraki: string | null): boolean {
  for (const m of satir.matchAll(YENI_METIN_SOZU)) {
    const kalan = satir.slice(m.index + m[0].length, m.index + m[0].length + 2 * BASLIK_AZAMI).replace(CUMLE_KALANI, "");
    if (maddeBasiMi(kalan) || /^['‘’”]/u.test(kalan)) return true;
    if (kalan === "" && sonraki !== null && (maddeBasiMi(sonraki) || (m[1] !== undefined && !/^[“«"]/u.test(sonraki) && !ogeMi(sonraki)))) return true;
  }
  return false;
}

// --- fıkralar --------------------------------------------------------------------------------------------------------------------

/** Maddenin başlığından sonraki satırları; başlık yoksa, ortaksa ya da ikinci bir başlık varsa `neden`. */
function govdeyiAl(madde: string): { satirlar: Satir[]; neden: string | null } {
  const ham = madde.split("\n");
  const baslikMi = (s: string): boolean => BASLIK_SATIRI.test(s.slice(0, BASLIK_AZAMI));
  const i = ham.findIndex(baslikMi);
  if (i < 0) return { satirlar: [], neden: "maddenin başlığı metinde bulunamadı" };
  const basi = ham[i]!.slice(0, BASLIK_AZAMI);
  const [baslik] = BASLIK.exec(basi)!;
  const satirlar = [ham[i]!.slice(baslik.length), ...ham.slice(i + 1)].map((s) => s.trim()).filter((s) => s !== "").map((s) => satirOku(s));
  const neden = ORTAK_BASLIK.test(basi) ? "metin birden çok maddenin ortak başlığını taşıyor" : ham.slice(i + 1).some(baslikMi) ? "metinde birden çok madde başlığı var" : null;
  return { satirlar, neden };
}

/** Numaranın ardındaki söz bir göndermenin devamı: `(1) sayılı tarifede`, `(2) SAYILI LİSTE`, `(3) numaralı bendi`, `(2) ve (3) …`. Harfli bentle başlayan fıkra (`(2) a) …`) değildir. */
const gondermeMi = (kalan: string): boolean => /^(?!\p{Ll}\s?[).])\p{Ll}/u.test(kalan) || /^(?:[,;)]|(?:say[ıi]l|numaral)[ıi](?!\p{L}))/iu.test(kalan);

/** Satır içindeki numarayı bir göndermeye bağlayan söz: `(2) numaralı`, `(2) sayılı`, `(2) ve (3)`, `(2), (3)`, `(2)’nci`. */
const GONDERME_SOZU = /^(?:[,;)]|['’]\p{Ll}|(?:[Nn]umaral[ıi]|NUMARALI|[Ss]ay[ıi]l[ıi]|SAYILI|nolu|no['’]?lu|\p{Ll}{0,2}nc[iıuü]|ve|veya|ya da|ile|il[aâ]|(?:alt )?ben[dt]\p{Ll}*|fıkra\p{Ll}*|madde\p{Ll}*|sıra\p{Ll}*)(?!\p{L}))/u;

const NOT_SONU = /\(\s?(?:mülga|değişik|ek|yeniden|[İi]ptal|\p{L}{2,9}nc[iıuü])(?!\p{L})[^()]{0,250}\)$/iu;
/** Satır içindeki numara dipnot imi mi: nota ya da virgüle bitişik, ya da sözün sonuna bitişik ve satır orada bitiyor. Ardındaki satır numarasız bir cümleyse bölünmüş bir fıkra olabilir, im sayılmaz. */
const dipnotImiMi = (once: string, kalan: string): boolean => /[,;]$/u.test(once) || NOT_SONU.test(once) || (/\S$/u.test(once) && /^\s*$|^\n(?:\p{Ll}|\(\p{L})/u.test(kalan));

/**
 * Sıradaki fıkranın numarası fıkranın içinde, gönderme olmadan geçiyor mu: o fıkra satır içinde kalmış olabilir. Tohumda kesin ayrılan maddelerdeki 87 geçişin 86'sının ardında gönderme sözü var. Cümlenin ortasında
 * küçük harfle süren söz de göndermedir (`iki (2) yıl`); cümle sonunun ardındaki değildir (`… yapılır. (2) e-Devlet üzerinden`).
 */
function satirIcindeMi(metin: string, no: number): boolean {
  for (const m of metin.matchAll(new RegExp(`\\(\\s?${no}\\s?\\)`, "gu"))) {
    const once = metin.slice(Math.max(0, m.index - 300), m.index);
    const kalan = metin.slice(m.index + m[0].length, m.index + m[0].length + 60);
    const ardi = kalan.trimStart();
    if (GONDERME_SOZU.test(ardi) || dipnotImiMi(once, kalan)) continue;
    const cumleSonu = /[^\p{L}\p{N},%]$/u.test(once.trimEnd());
    if (cumleSonu || !/^(?!\p{Ll}\s?[).])\p{Ll}/u.test(ardi)) return true;
  }
  return false;
}

/** Numaradan sonra bir im ve ikinci bir numara: `(2) – (4) (Mülga: …)`, `(2)/(3)`. Satır aradaki fıkraların hepsinindir. */
const ARALIK = /^[^\p{L}\p{N}\s(),;“”"«»‘’']{1,3}\s?\(\s?[1-9][0-9]?\s?\)/u;

/** `sira`: beklenen numara. Bu satırdaki numaranın fıkra numarası olduğundan kuşku duyuran neden, yoksa `null`. */
function satirKuskusu(s: Satir, sira: number, onceki: string, tirnakta: boolean): string | null {
  if (tirnakta) return "numaralı bir satır tırnak içinde";
  if (ARALIK.test(s.kalan)) return `(${s.no}) ile başlayan satır birden çok fıkranın`;
  if (gondermeMi(s.kalan)) return `(${s.no}) numarası bir göndermenin ya da ekli listenin olabilir`;
  if (s.no !== sira) return sira === 1 ? "ilk fıkra (1) ile başlamıyor" : `fıkra numaraları sırayla gitmiyor: (${sira - 1}) numaradan sonra (${s.no}) geliyor`;
  if (/[,(]$/u.test(onceki)) return `(${s.no}) numarasından önceki satır virgülle bitiyor: liste ögesi olabilir`;
  return null;
}

/** Fıkranın içinde, sıradaki fıkranın ya da numaralı bir listenin başka biçimde yazıldığını gösteren iz. `satirlar`: fıkranın satırları; `sonraki`: sıradaki fıkranın numarası. */
function icKusku(satirlar: readonly Satir[], sonraki: number): string | null {
  if (satirIcindeMi(birlestir(satirlar), sonraki)) return `(${sonraki}) numarası satır içinde geçiyor`;
  const bozuk = new RegExp(`^(?:${sonraki}\\s?\\)|\\(\\s?${sonraki}(?![0-9])[^)])`, "u");
  const oncekiOge = new RegExp(`^\\(?\\s?${sonraki - 1}\\s?\\)`, "u");
  let ogeVar = false;
  for (const [i, s] of satirlar.entries()) {
    const govde = i === 0 ? s.kalan : s.metin.slice(s.on.length);
    if (i > 0 && bozuk.test(govde) && !ogeVar) return `(${sonraki}) numarası başka biçimde yazılmış olabilir`;
    if (i > 0 && oncekiOge.test(govde)) ogeVar = true;
    if (/^\(?(?:\p{L}{1,2}|[0-9]{1,2})\s?[).]\s*\(1\)/u.test(govde) || /[:;]\s*\(1\)\s/u.test(govde)) return "fıkranın içinde (1) diye başlayan bir liste var";
    // Notun ardında bent yoksa burada numarasız bir fıkra başlıyor ya da numarası silinmiş. Neyi eklediğini söylemeyen not, ardından (aynı satırda ya da altında) söz geliyorsa kuşkuludur; büyük harfli satır ekli cetvelin başlığıdır.
    const notluSoz = s.kalan !== "" ? s.kalan : (satirlar[i + 1]?.metin ?? "");
    if (i > 0 && ((FIKRA_NOTU.test(s.on) && !ogeMi(s.kalan)) || (ADSIZ_NOT.test(s.on) && /\p{Ll}/u.test(notluSoz) && !ogeMi(notluSoz)))) return "numarasız eklenmiş ya da kaldırılmış bir fıkra var";
  }
  return null;
}

const birlestir = (satirlar: readonly Satir[]): string => satirlar.map((s) => s.metin).join("\n");

/** Numarasız maddenin paragrafları: ögeler ve küçük harfle süren satırlar öncekine eklenir. */
function paragraflaraAyir(satirlar: readonly Satir[]): string[] {
  const cikti: string[] = [];
  for (const [i, s] of satirlar.entries()) {
    const soz = s.metin.slice(s.on.length);
    if (soz === "" && cikti.length === 0 && i + 1 < satirlar.length) continue; // başlığın notu maddenindir
    if (cikti.length > 0 && (ogeMi(soz) || /^\p{Ll}/u.test(soz) || soz === "")) cikti[cikti.length - 1] += `\n${s.metin}`;
    else cikti.push(s.metin);
  }
  return cikti;
}

/** Maddenin fıkraları. `madde`: başlığıyla, tercihen dipnot tanımları eklenmemiş metin; üstünde kenar başlığı olabilir. Saf ve doğrusaldır. */
export function fikraDizini(madde: string): FikraDizini {
  const { satirlar: okunan, neden: govdeNedeni } = govdeyiAl(madde);
  // Maddede nota bitişik sayıdan başka numara yoksa sayı dipnot imidir, madde numarasızdır.
  const satirlar = okunan.some((s) => s.no !== null && !s.imOlabilir) ? okunan : okunan.map((s) => ({ ...s, no: null }));
  // Başlığın notları ayrı satırda olabilir: `MADDE 9- (Değişik: …)` ve altında `(1) …`.
  const ilk = satirlar.findIndex((s) => s.no !== null || !/^[\s.]*$/u.test(s.kalan));
  const bolumler: { no: number; satirlar: Satir[] }[] = [];
  let neden = govdeNedeni;
  let yeniMetin = false;
  let tirnakta = false;
  const izle = tirnakIzle();
  for (const [i, s] of satirlar.entries()) {
    if (s.no !== null) {
      const son = bolumler.at(-1);
      // `(1) (Değişik: …)` ve altında `(1) Soruşturmanın …` (5237 m. 285): numara notun ardında yinelenmiş, fıkra tektir.
      if (son?.no === s.no && son.satirlar.length === 1 && yalnizNotMu(son.satirlar[0]!.kalan)) son.satirlar.push(s);
      else {
        neden ??= son === undefined && i !== ilk ? "ilk fıkra (1) ile başlamıyor" : (s.imOlabilir && son !== undefined ? `(${s.no}) numarası dipnot imi de olabilir` : null) ?? satirKuskusu(s, (son?.no ?? 0) + 1, son === undefined ? "" : satirlar[i - 1]!.metin, tirnakta);
        // Başlık satırındaki not maddenindir ("MADDE 3- (Ek: …) (1) …"), fıkrayı anıyorsa ilk fıkranın.
        bolumler.push({ no: s.no, satirlar: [son === undefined && !FIKRA_NOTU.test(s.on) ? { ...s, metin: s.metin.slice(s.on.length), on: "" } : s] });
      }
    } else bolumler.at(-1)?.satirlar.push(s);
    yeniMetin ||= bolumler.length > 0 && yeniMetinKusku(s.metin, satirlar[i + 1]?.metin ?? null);
    tirnakta = izle(s.metin);
  }
  if (yeniMetin) neden ??= "fıkra yeni bir madde ya da fıkra metni haber veriyor, sonraki numaralar o metnin olabilir";
  if (bolumler.length > 0) for (const b of bolumler) neden ??= icKusku(b.satirlar, b.no + 1);
  const numarasiz = bolumler.length === 0;
  if (numarasiz) neden ??= "maddenin fıkraları numaralı değil";
  if (neden !== null) return { tur: "belirsiz", neden, numarasiz, paragraflar: paragraflaraAyir(satirlar), numaralilar: bolumler.map((b) => ({ no: b.no, metin: birlestir(b.satirlar) })) };
  return { tur: "numarali", fikralar: bolumler.map((b) => ({ no: b.no, metin: birlestir(b.satirlar), hukumsuz: b.satirlar.length === 1 && yalnizNotMu(b.satirlar[0]!.kalan) })) };
}

// --- arama -----------------------------------------------------------------------------------------------------------------------

/** `yok`: numaralama kesin ve aranan onda yok; `son`: sonuncusu (hiç yoksa `null`). `belirsiz`: kesin ayrılamadı; `aday`: numarasına ya da sırasına göre o olabilecek bölüm. `paragraf`: numarasız maddenin paragraf sayısı.
 * `sonuKesinDegil`: metnin son sözü bendin mi, bentlerden sonra süren fıkranın mı kesin değil (yalnız bentte). */
export type Bulgu<T> = { tur: "var"; metin: string; hukumsuz: boolean; sonuKesinDegil?: true } | { tur: "yok"; son: T | null } | { tur: "belirsiz"; neden: string; aday: string | null; paragraf: number | null };

export function fikraBul(madde: string, no: number): Bulgu<number> {
  const d = fikraDizini(madde);
  if (d.tur === "belirsiz") {
    const adaylar = d.numaralilar.filter((f) => f.no === no);
    return { tur: "belirsiz", neden: d.neden, aday: d.numarasiz ? (d.paragraflar[no - 1] ?? null) : adaylar.length === 1 ? adaylar[0]!.metin : null, paragraf: d.numarasiz ? d.paragraflar.length : null };
  }
  const f = d.fikralar[no - 1];
  return f === undefined ? { tur: "yok", son: d.fikralar.length } : { tur: "var", metin: f.metin, hukumsuz: f.hukumsuz };
}

const ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz";
/**
 * Harfler `a`dan başlayıp artıyor mu? Kanunların çoğu Türkçe harflerin bir bölümünü atlar (`c`den sonra `d`, `h`den sonra `i`); başka harf atlanmışsa sıra bozuktur. `z`den sonra harfler ikilenir, `zz`den sonra
 * üçlenir (6446 m. 3: `z`, `aa`, `bb` … `zz`, `aaa`); başka düzen (`aa`, `ab`) tanınmaz.
 */
function sirali(harfler: readonly string[]): boolean {
  let beklenen = 0;
  for (const harf of harfler) {
    const yer = (harf.length - 1) * ALFABE.length + ALFABE.indexOf(harf[0]!);
    if (harf !== harf[0]!.repeat(harf.length) || yer < beklenen || /[^çğıiöşü]/u.test(ALFABE.repeat(3).slice(beklenen, yer))) return false;
    beklenen = yer + 1;
  }
  return true;
}
const BENT = /^\(?(\p{Ll}{1,3})\s?\)/u;
/** Harfin ardındaki söz bir göndermenin devamı: `(a), (b) ve (c) bentleri`, `(e) bendi`, `a) ve b) bentleri`. */
const BENT_GONDERMESI = /^\s?(?:[,;]|['’]\p{Ll}|(?:alt\s)?ben[dt]|fıkra|(?:ve|veya|ya da|ile|il[aâ])\s\(?\p{Ll}{1,3}\s?\))/u;
/** Satır başındaki bent harfi. `onceki`: önceki bendin harfi; iki ve üç harfli yazım ancak `z`den sonra benttir, öncesinde bir bendin alt ögesidir (7020 m. 3/3: `ç) … aa) … bb) …`). `fikraBasi`: söz fıkranın numarasının ardında; orada `(a)` küçük harfle sürüyorsa göndermedir (`(2) (a) grubu belgeler`): bent başı olsaydı ardından `(b)` gelir, sıra bozulur, sonuç kesin sayılmazdı. */
function bentHarfi(govde: string, fikraBasi: boolean, onceki = ""): string | null {
  const m = BENT.exec(govde);
  if (m === null || (m[1]!.length > 1 && onceki !== "z" && onceki.length < 2)) return null;
  const ardi = govde.slice(m[0].length);
  return BENT_GONDERMESI.test(ardi) || (fikraBasi && govde.startsWith("(") && /^\s?\p{Ll}/u.test(ardi)) ? null : m[1]!;
}
/** Fıkranın içindeki öge mi; göndermeyle başlayan söz (`(a) ve (b) bentleri …`) değildir. */
const ogeMi = (govde: string): boolean => OGE.test(govde) && !(BENT.test(govde) && bentHarfi(govde, false, "z") === null);
/** Harfli bent olmayan ya da başka biçimde yazılmış öge: `A)`, `1)`, `1.`, `a.`, `a -`. */
const BASKA_OGE = /^(?:\(?(?:\p{Lu}|[0-9]{1,2}|[IVX]{1,5})\s?[).]|\p{L}\s?[.–—-]\s)/u;
/** `tr://` adresindeki harf: `ç` ile `c`, `ı` ile `i` aynı yazılır. */
const adresHarfi = (harf: string): string => harf.replace(/[çğıöşü]/gu, (h) => "cgiosu"["çğıöşü".indexOf(h)]!);

const sozu = (s: Satir): string => s.metin.slice(s.on.length);
/** Notların sonuncusu kaldırma ya da iptal mi: `(Ek: …) (İptal: …)`. `(Mülga: …; Yeniden düzenleme: …)` ve `(Değişik: …)` değildir: sözü alt satıra düşmüş olabilir. */
const kaldirilmisMi = (soz: string): boolean => yalnizNotMu(soz) && /^(?:mülga|[İi]ptal)$/iu.test([...soz.matchAll(/(?:^|[(;])\s?(mülga|[İi]ptal|değişik|ek|yeniden)(?!\p{L})/giu)].at(-1)?.[1] ?? "");
const VIRGULLE_BITEN = /[,;](?:\s?(?:\[[0-9]{1,3}\]|\([0-9]{1,3}\))){0,5}$/u;

/**
 * Son bendin kaç satırı kendisinin. Bentlerin ardından fıkranın kendi cümlesi sürebilir (`… icra etmekten,\nyoksun bırakılır.`, `… süreleri,\nGösterilir.`): son bent virgülle bitiyorsa ya da sözü kalmamışsa
 * (`f) (Mülga: …)\nİşlenmesi hâlinde …`) ardındaki söz onun değildir. Öbür durumlarda (noktayla biten bent, alt ögelerin ardından süren cümle, cetvel) hangisinin olduğu yazımdan anlaşılmaz: söz bentte kalır, `kesin` düşer.
 */
function sonBendinSatirlari(satirlar: readonly Satir[], soz: string): { adet: number; kesin: boolean } {
  const i = satirlar.findIndex((s, i) => i > 0 && sozu(s) !== "" && !ogeMi(sozu(s)));
  if (i < 0) return { adet: satirlar.length, kesin: true };
  const altOge = satirlar.slice(1, i).some((s) => sozu(s) !== "");
  if (!altOge && (kaldirilmisMi(soz) || (VIRGULLE_BITEN.test(satirlar[i - 1]!.metin.slice(-60)) && /^\p{L}/u.test(sozu(satirlar[i]!))))) return { adet: i, kesin: true };
  return { adet: satirlar.length, kesin: false };
}

/** Fıkranın harfli bendi. `bent`: adresteki yazımı (`c`, `a-1`). Harfler `a`dan başlayıp sırayla gitmiyorsa, satır içindeyse ya da tırnağın içindeyse kesin sayılmaz; alt bent (`1)`, `z`den önceki `aa)`) hiç ayrılmaz. */
export function bentBul(fikra: string, bent: string): Bulgu<string> {
  const [aranan, ...alt] = bent.split("-");
  const satirlar = fikra.split("\n").map((s) => satirOku(s.trim()));
  const bentler: { harf: string; soz: string; satirlar: Satir[] }[] = [];
  let neden: string | null = null;
  let baskaOge = false;
  let altBent = false;
  let tirnakta = false;
  const izle = tirnakIzle();
  for (const [i, s] of satirlar.entries()) {
    const govde = i === 0 ? s.kalan.slice(satirOku(s.kalan, true).on.length) : sozu(s);
    const onceki = bentler.at(-1);
    const harf = bentHarfi(govde, i === 0, onceki?.harf);
    if (harf !== null) {
      if (tirnakta) neden ??= "bir bent tırnak içinde";
      if (harf.length > 1 && onceki?.harf === "z" && onceki.satirlar.at(-1)!.metin.endsWith(":")) neden ??= `(${harf}) z bendinin alt bendi de olabilir`;
      bentler.push({ harf, soz: govde.replace(BENT, "").trim(), satirlar: [s] });
    } else {
      baskaOge ||= BASKA_OGE.test(govde);
      altBent ||= aranan!.length > 1 && ogeMi(govde) && adresHarfi(BENT.exec(govde)?.[1] ?? "") === aranan;
      bentler.at(-1)?.satirlar.push(s);
    }
    if (/[:;,.]\s*\p{Ll}\)\s/u.test(govde)) neden ??= "bentler satır içinde yazılmış";
    tirnakta = izle(s.metin);
  }
  if (!sirali(bentler.map((b) => b.harf))) neden ??= "bent harfleri sırayla gitmiyor";
  if (bentler.length === 0 && baskaOge) neden ??= "fıkranın ögeleri küçük harfli bent değil";
  const bulunan = bentler.filter((b) => adresHarfi(b.harf) === aranan);
  if (bulunan.length > 1) neden ??= `adres (${bulunan.map((b) => b.harf).join(") ile (")}) bentlerini ayırmaz`;
  const b = bulunan.length === 1 ? bulunan[0]! : null;
  const { adet, kesin } = b !== null && b === bentler.at(-1) ? sonBendinSatirlari(b.satirlar, b.soz) : { adet: b?.satirlar.length ?? 0, kesin: true };
  const metin = b === null ? null : birlestir(b.satirlar.slice(0, adet));
  if (metin !== null && alt.length > 0) neden ??= "alt bentler ayrılmaz";
  if (b === null && altBent) neden ??= `(${aranan}) başka bir bendin alt bendi, alt bentler ayrılmaz`;
  if (neden !== null) return { tur: "belirsiz", neden, aday: metin, paragraf: null };
  if (b === null || metin === null) return { tur: "yok", son: bentler.at(-1)?.harf ?? null };
  return { tur: "var", metin, hukumsuz: yalnizNotMu(b.soz) && b.satirlar.slice(1, adet).every((s) => yalnizNotMu(s.metin)), ...(kesin ? {} : { sonuKesinDegil: true as const }) };
}

// --- `mevzuat_getir`in notu ----------------------------------------------------------------------------------------------------------

/** Notta yazılan bölümün en uzun hâli (karakter): maddenin tamamı zaten döner. */
const NOT_AZAMI = 600;
function alintila(metin: string): string {
  const harfler = [...metin.replace(/\s+/gu, " ").trim()];
  return harfler.length <= NOT_AZAMI ? `«${harfler.join("")}»` : `«${harfler.slice(0, NOT_AZAMI).join("").replace(/\s+\S*$/u, "")} …» (kısaltıldı: ${harfler.length} karakter, tamamı madde metnindedir)`;
}

const SONU_KESIN_DEGIL = "; bendin ardından gelen sözün bendin mi, fıkranın mı olduğu kesin değil";
const HUKUMSUZ = "; yerinde yalnız değişiklik notu var: kaldırılmış ya da iptal edilmiş olabilir";

/**
 * İstenen fıkranın (ve bendin) notu ve uyarısı; maddenin tamamı her durumda döner. `metin`: maddenin dipnotları eklenmemiş metni. `kusku`: metnin fıkraları baştan kesin sayılamıyorsa nedeni (kaldırılmış mevzuatın
 * belgesi). `eski`: metin güncel olmayabilir; olmayan fıkra sonradan eklenmiş olabilir.
 */
export function fikraNotu(metin: string, istek: { madde: string; fikra: number; bent?: string }, { kusku = null, eski = false }: { kusku?: string | null; eski?: boolean } = {}): { uyari: "fikra_yok" | "fikra_duzeyi_desteklenmiyor" | null; not: string } {
  const { madde, fikra, bent } = istek;
  const eskiSozu = eski ? "; dönen metin güncel olmayabilir, sonradan eklenmiş olabilir" : "";
  const s: Bulgu<number> = kusku === null ? fikraBul(metin, fikra) : { tur: "belirsiz", neden: kusku, aday: null, paragraf: null };
  if (s.tur === "yok") return { uyari: "fikra_yok", not: `madde ${madde} metninde fıkra ${fikra} yok: maddenin son fıkrası ${s.son}${eskiSozu}` };
  if (s.tur === "belirsiz") {
    const sayim = s.paragraf === null ? "" : `, maddede ${s.paragraf} paragraf var`;
    const aday = s.aday === null ? "" : `; sayım kesin değil${sayim}, ${s.paragraf === null ? `(${fikra}) diye başlayan bölüm` : `${fikra}. paragraf`}: ${alintila(s.aday)}`;
    return { uyari: "fikra_duzeyi_desteklenmiyor", not: `fıkra ${fikra} kesin gösterilemiyor (${s.neden}): madde ${madde} metninin tamamı döndü${aday === "" && sayim !== "" ? `; sayım kesin değil${sayim}` : aday}` };
  }
  const fikraSozu = `fıkra ${fikra}: ${alintila(s.metin)}${s.hukumsuz ? HUKUMSUZ : ""}`;
  if (bent === undefined) return { uyari: null, not: fikraSozu };
  const b = bentBul(s.metin, bent);
  if (b.tur === "yok") return { uyari: "fikra_yok", not: `madde ${madde}, fıkra ${fikra} içinde (${bent}) bendi yok: ${b.son === null ? "fıkranın harfli bendi yok" : `son bent (${b.son})`}${eskiSozu}; ${fikraSozu}` };
  if (b.tur === "var") return { uyari: null, not: `fıkra ${fikra}, bent ${bent}: ${alintila(b.metin)}${b.hukumsuz ? HUKUMSUZ : ""}${b.sonuKesinDegil ? SONU_KESIN_DEGIL : ""}` };
  return { uyari: "fikra_duzeyi_desteklenmiyor", not: `fıkra ${fikra}, bent ${bent} kesin gösterilemiyor (${b.neden})${b.aday === null ? "" : `; o olabilecek bent: ${alintila(b.aday)}`}; ${fikraSozu}` };
}
