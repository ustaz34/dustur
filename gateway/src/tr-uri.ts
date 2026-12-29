// `tr://` adresleri (Task 13). Tek kaynak `contract/tr-uri.md` belgesidir; Python karşılığı `adapters-tr/hukuk_tr/truri.py`.
// İki dilin ortak örnekleri `contract/fixtures/tr-uri/ornekler.json` dosyasındadır; her iki test paketi de onu okur.
//
// Burada hem ayrıştırıcı (`ayristir`/`uret`) hem de Python üreticilerinin karşılıkları (`kararUri`, `kanunUri`, `rgUri`,
// `aymUri`, `slug`) bulunur. Üreticiler Python'un davranışını harfi harfine izler; fark yalnız şudur: Python'un çağıran hatası
// olarak `ValueError` fırlattığı yerlerde (`kanun_uri` numarası rakam dizisi değil, `rg_uri` mükerrer < 1 ya da sıra < 0) TS
// `null` döner. Hiçbir üretici adres UYDURMAZ: üretilemiyorsa `null`.
//
// `parcalar` anahtarları (tek biçim; `uret` ve `ayristir` aynı anahtarları kullanır):
//
//   kanun                            no, [[onek], madde, [fikra, [bent]]]   onek: "ek" | "gecici" | "muvakkat" | "mukerrer" | "ek-gecici"; madde: "5" | "53-a"; bent: slug ("f", "a-1")
//   rg                               tarih, [mukerrer], sira, [bolum]  tarih: "YYYY-AA-GG"; mukerrer: "1", "2" ...; bolum: "2", "3" ... (uzun kalemin okuma bölümü)
//   yargitay danistay yerel istinaf  birim, esas, karar                birim: slug; esas/karar: "YYYY-N"
//   aym                              tip, no                           tip: "norm" | "bireysel"; no: "YYYY-N"
//   yonetmelik teblig cbk khk mulga  no, [[onek], madde]               önek ve madde: kanundaki gibi; fıkra ve bent yok (Task 6; mulga: F5)
//   kurul (Aşama 2)                  kurul, karar_no                   ikisi de slug
//
// Python'la ortak kararlar (`contract/tr-uri.md` "Tanımsız noktalar"): düz sayılı (`5`), harf ekli (`53/A`) ve KANONİK yazılmış
// önekli (`ek 4`, `geçici 3`, `mükerrer 20/B`) madde yazılır; başka her madde biçimi (`Ek Madde 1`, `gecici 3`, `5 mükerrer`,
// `5/A/2` ...) için madde düzeyi YAZILMAZ ve adres kanun düzeyine iner (`tr://kanun/<no>`); `null` dönmez. Kullanıcının yazdığını
// kanonik yazıma `araclar/madde-ayikla.ts` (`maddeNoCoz`, `maddeNoYaz`) çevirir.

import { genelKurulEsasi } from "./daire-normal";
import { PYTHON_BOSLUGU, pyKirp } from "./py-bosluk";
import type { Sonuc } from "./tipler";
import { trKucuk } from "./turkce";

export const ASAMA1_TURLERI = ["kanun", "rg", "yargitay", "danistay", "aym", "yerel", "istinaf"] as const;
/**
 * Kanun dışı mevzuat türleri (Task 6): `tr://<tur>/<mevzuat_no>[/[<onek>-]m<madde>]`; `mevzuat_getir` bunları çözer. Bedesten tür kodlarıyla eşlemesi `mevzuat-turleri.ts`'tedir
 * (`yonetmelik` dört Bedesten türünü kapsar; `teblig`, `cbk`, `khk` birer türdür). `mulga` (F5) yürürlükten kaldırılmış mevzuattır: asıl türü (kanun, KHK, CBK) adreste yoktur.
 */
export const DIGER_MEVZUAT_TURLERI = ["yonetmelik", "teblig", "cbk", "khk", "mulga"] as const;
export type DigerMevzuatTuru = (typeof DIGER_MEVZUAT_TURLERI)[number];
/** Aşama 2 türleri ayrıştırılır; çözücü, kaynağı bağlı olmayanlar için `kaynak_aktif_degil` döner (Task 14). `kurul` için `kvkk` (`kurul-kvkk.ts`), `reklam`, `rekabet` ve `spk` (`kurumlar.ts`) bağlıdır. */
export const ASAMA2_TURLERI = ["kurul"] as const;
export type TrUriTuru = (typeof ASAMA1_TURLERI)[number] | DigerMevzuatTuru | (typeof ASAMA2_TURLERI)[number];

export type TrUri = { tur: TrUriTuru; parcalar: Record<string, string> };

// --- Python ile aynı boşluk kümesi --------------------------------------------------------------------------------

// Python `str.isspace()` kümesi ve `strip()` karşılığı `py-bosluk.ts`'tedir (JS `\s` ve `trim()` ile FARKLIDIR; ayrıntı orada). `pyKirp` iki uçtan tarar:
// `^[ws]+|[ws]+$` regex'i uzun iç boşluk dizisinde ikinci dereceden çalışırdı.
const BOSLUK = PYTHON_BOSLUGU;

// --- slug ------------------------------------------------------------------------------------------------------------

/** 1. adım: Türkçe harf katlaması. `I` da `i` olur (Türkçe `ı` gibi). */
const KATLAMA: ReadonlyMap<string, string> = new Map([
  ["I", "i"],
  ["ı", "i"],
  ["İ", "i"],
  ["Ş", "s"],
  ["ş", "s"],
  ["Ğ", "g"],
  ["ğ", "g"],
  ["Ü", "u"],
  ["ü", "u"],
  ["Ö", "o"],
  ["ö", "o"],
  ["Ç", "c"],
  ["ç", "c"],
  ["Â", "a"],
  ["â", "a"],
  ["Î", "i"],
  ["î", "i"],
  ["Û", "u"],
  ["û", "u"],
]);
const KAPATILAN_ONEKI = "(kapatilan)";
const ONEK_BOSLUGU = new RegExp(`^[${BOSLUK}]+`);

/** Slug kuralının 1. adımı: NFC, Türkçe harf katlaması, küçük harf, birleşik nokta (U+0307) atımı. Tablo dışı karakterlere dokunmaz. */
export function katla(s: string): string {
  return Array.from(s.normalize("NFC"), (c) => KATLAMA.get(c) ?? c)
    .join("")
    .toLowerCase()
    .replace(/\u0307/g, "");
}

/**
 * Mahkeme ve daire adını adrese uygun ASCII dizgiye çevirir (belgedeki "Slug kuralı", 4 adım). Önce NFC'ye normalleştirilir
 * (ayrışık `S` + çengel `Ş` olur; belge bunu 1. adımda açıkça söyler). Sonuç boş kalabilir; boş slug ile adres üretilmez.
 */
export function slug(s: string): string {
  let t = katla(s);
  if (t.startsWith(KAPATILAN_ONEKI)) t = t.slice(KAPATILAN_ONEKI.length).replace(ONEK_BOSLUGU, "");
  return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// --- tarih -----------------------------------------------------------------------------------------------------------

function artikYilMi(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Proleptik Gregoryen takvimde var olan gün mü? Yıl 0001–9999 (Python `date` aralığı; `0000` yok). */
function takvimdeVar(y: number, a: number, g: number): boolean {
  if (y < 1 || y > 9999 || a < 1 || a > 12 || g < 1) return false;
  const gunler = [31, artikYilMi(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return g <= gunler[a - 1]!;
}

function tarihGecerliMi(tarih: string): boolean {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(tarih);
  return m !== null && takvimdeVar(Number(m[1]), Number(m[2]), Number(m[3]));
}

// --- ayrıştırıcı -----------------------------------------------------------------------------------------------------

const SAYI = "[0-9]+";
const YIL = "[0-9]{4}";
const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const NUMARA = `${YIL}-${SAYI}`;
/** 1: önek, 2: madde. */
const MADDE = `(?:(ek|gecici|muvakkat|mukerrer|ek-gecici)-)?m(${SAYI}(?:-[a-z]+)?)`;

const KANUN_RE = new RegExp(`^kanun/(${SAYI})(?:/${MADDE}(?:/f(${SAYI})(?:/b-(${SLUG}))?)?)?$`);
const RG_RE = new RegExp(`^rg/(${YIL}-[0-9]{2}-[0-9]{2})(?:/M(${SAYI}))?/(${SAYI})(?:/ek([1-9][0-9]{0,2}))?(?:/b([2-9]|[1-9][0-9]+))?$`);
const KARAR_RE = new RegExp(`^(yargitay|danistay|yerel|istinaf)/(${SLUG})/(${NUMARA})/(${NUMARA})$`);
const AYM_RE = new RegExp(`^aym/(norm|bireysel)/(${NUMARA})$`);
const DIGER_MEVZUAT_RE = new RegExp(`^(${DIGER_MEVZUAT_TURLERI.join("|")})/(${SAYI})(?:/${MADDE})?$`);
const KURUL_RE = new RegExp(`^kurul/(${SLUG})/(${SLUG})$`);

function tanimli<T extends Record<string, string | undefined>>(o: T): Record<string, string> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<string, string>;
}

/**
 * `tr://` adresini ayrıştırır; kanonik değilse (büyük/küçük harf, sondaki `/`, sorgu, parça, boşluk, geçersiz tarih ...) `null`.
 * Aşama 1 ve Aşama 2 türleri tanınır. Her `ayristir(a) != null` için `uret(ayristir(a)) === a`.
 */
export function ayristir(uri: string): TrUri | null {
  if (typeof uri !== "string" || !uri.startsWith("tr://")) return null;
  const g = uri.slice("tr://".length);
  let m: RegExpExecArray | null;
  if ((m = KANUN_RE.exec(g))) {
    return { tur: "kanun", parcalar: tanimli({ no: m[1], onek: m[2], madde: m[3], fikra: m[4], bent: m[5] }) };
  }
  if ((m = RG_RE.exec(g))) {
    if (!tarihGecerliMi(m[1]!)) return null;
    if (m[2] !== undefined && /^0+$/.test(m[2])) return null; // mükerrer n >= 1
    return { tur: "rg", parcalar: tanimli({ tarih: m[1], mukerrer: m[2], sira: m[3], ek: m[4], bolum: m[5] }) };
  }
  if ((m = KARAR_RE.exec(g))) {
    return { tur: m[1] as TrUri["tur"], parcalar: { birim: m[2]!, esas: m[3]!, karar: m[4]! } };
  }
  if ((m = AYM_RE.exec(g))) return { tur: "aym", parcalar: { tip: m[1]!, no: m[2]! } };
  if ((m = DIGER_MEVZUAT_RE.exec(g))) return { tur: m[1] as DigerMevzuatTuru, parcalar: tanimli({ no: m[2], onek: m[3], madde: m[4] }) };
  if ((m = KURUL_RE.exec(g))) return { tur: "kurul", parcalar: { kurul: m[1]!, karar_no: m[2]! } };
  return null;
}

function aday(k: TrUri): string | null {
  const p = k.parcalar;
  const al = (ad: string): string | undefined => (typeof p?.[ad] === "string" ? p[ad] : undefined);
  const maddeParcasi = (madde: string): string => `/${al("onek") === undefined ? "" : `${al("onek")}-`}m${madde}`;
  switch (k.tur) {
    case "kanun": {
      let s = `tr://kanun/${al("no") ?? ""}`;
      const madde = al("madde");
      if (madde === undefined) return s;
      s += maddeParcasi(madde);
      const fikra = al("fikra");
      if (fikra === undefined) return s;
      s += `/f${fikra}`;
      const bent = al("bent");
      return bent === undefined ? s : `${s}/b-${bent}`;
    }
    case "rg": {
      const mukerrer = al("mukerrer");
      const bolum = al("bolum");
      const ek = al("ek");
      return `tr://rg/${al("tarih") ?? ""}${mukerrer === undefined ? "" : `/M${mukerrer}`}/${al("sira") ?? ""}${ek === undefined ? "" : `/ek${ek}`}${bolum === undefined ? "" : `/b${bolum}`}`;
    }
    case "yargitay":
    case "danistay":
    case "yerel":
    case "istinaf":
      return `tr://${k.tur}/${al("birim") ?? ""}/${al("esas") ?? ""}/${al("karar") ?? ""}`;
    case "aym":
      return `tr://aym/${al("tip") ?? ""}/${al("no") ?? ""}`;
    case "yonetmelik":
    case "teblig":
    case "cbk":
    case "khk":
    case "mulga": {
      const temel = `tr://${k.tur}/${al("no") ?? ""}`;
      const madde = al("madde");
      return madde === undefined ? temel : `${temel}${maddeParcasi(madde)}`;
    }
    case "kurul":
      return `tr://kurul/${al("kurul") ?? ""}/${al("karar_no") ?? ""}`;
    default:
      return null;
  }
}

/**
 * `TrUri`'den kanonik adres. Parçalar dilbilgisine uymuyorsa (ya da fazladan/eksik parça varsa) `RangeError` fırlatır:
 * tahmini adres üretilmez. Üretilen dize `ayristir` ile geri okunup parçaların aynı olduğu doğrulanır.
 */
export function uret(k: TrUri): string {
  const s = aday(k);
  const geri = s === null ? null : ayristir(s);
  if (s !== null && geri !== null && geri.tur === k.tur && parcalarEsit(geri.parcalar, k.parcalar)) return s;
  throw new RangeError(`tr:// adresi üretilemedi: ${JSON.stringify(k)}`);
}

function parcalarEsit(a: Record<string, string>, b: Record<string, string>): boolean {
  const ak = Object.keys(a);
  return ak.length === Object.keys(b).length && ak.every((ad) => Object.hasOwn(b, ad) && a[ad] === b[ad]);
}

// --- üreticiler (Python truri.py karşılıkları) -----------------------------------------------------------------------

const KARAR_TURLERI: ReadonlySet<string> = new Set(["yargitay", "danistay", "yerel", "istinaf"]);
const AYM_TIPLERI: ReadonlySet<string> = new Set(["norm", "bireysel"]);
const ESAS_KARAR_RE = new RegExp(`^([0-9]{4})[${BOSLUK}]*/[${BOSLUK}]*([0-9]+)$`);
/** 1: kanonik önek (`madde-ayikla.ts` `MADDE_ONEKLERI`), 2: sayı, 3: harf. */
const MADDE_GIRDI_RE = new RegExp(`^(?:(ek geçici|ek|geçici|muvakkat|mükerrer) )?([0-9]+)(?:[${BOSLUK}]*/[${BOSLUK}]*([\\p{L}\\p{Nl}\\p{No}]+))?$`, "u");

/** `"2026/6327"` → `"2026-6327"`; biçim bozuksa `null`. Çevredeki boşluk ve `/` çevresindeki boşluk tolere edilir (Python gibi). */
function numara(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const m = ESAS_KARAR_RE.exec(pyKirp(s));
  return m ? `${m[1]}-${m[2]}` : null;
}

/** `tr://<tur>/<slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>`; tür bilinmiyorsa, slug boşsa ya da numaralar `YYYY/N` değilse `null`. */
export function kararUri(tur: string, birim: string | null | undefined, esasNo: string | null | undefined, kararNo: string | null | undefined): string | null {
  if (typeof tur !== "string" || !KARAR_TURLERI.has(tur) || typeof birim !== "string") return null;
  const b = slug(birim);
  const e = numara(esasNo);
  const k = numara(kararNo);
  return b === "" || e === null || k === null ? null : `tr://${tur}/${b}/${e}/${k}`;
}

/**
 * Normalleşmiş (baştaki sıfırları atılmış) kanun numarasının en çok hane sayısı. `contract/tr-uri.md` dilbilgisinde `sayi = 1*DIGIT`
 * sınırsızdır; bu üst sınır onun bir alt kümesidir (üretilen her adres geçerli kalır) ve kaynaktan gelen sınırsız rakam dizisinin sınırsız uzunlukta bir adres
 * ve künye alanı olmasını önler. Gerçek kanun numaraları 5 haneyi geçmez; 9 hane güvenli tamsayı sınırıdır.
 *
 * Bu sınır TS tarafındadır. Python'da (emekli ikiz) `truri.py` `kanun_uri` numarayı SINIRLAMAZ (yalnız rakam dizisi arar); aynı değerli `KANUN_NO_AZAMI_HANE = 9` yalnız
 * `adaptorler/_ortak.py`'de (`kanun_no_normallestir`) vardır ve Python adaptörleri adresi önce bu normalleşmiş numarayla kurduğundan Python'da fazla haneli numara adrese hiç ulaşmaz.
 * (R4 M-8: eski yorum sınırı "Python `KANUN_NO_AZAMI_HANE`"ye atfediyordu.)
 */
export const KANUN_NO_AZAMI_HANE = 9;

/** Rakam dizisinin baştaki sıfırları atılmış uzunluğu (`"06698"` → 4; yalnız sıfırlardan oluşuyorsa 0). */
const normalUzunluk = (rakamlar: string): number => rakamlar.replace(/^0+/, "").length;

/**
 * `tr://kanun/<no>[/[<onek>-]m<madde>]`. Tanımsız madde biçimi için kanun düzeyine iner (modül belgesine bakın). Kanun numarası rakam
 * dizisi değilse ya da baştaki sıfırlar atıldıktan sonra `KANUN_NO_AZAMI_HANE` (9) haneyi aşıyorsa `null` (çağıranlar `tr_uri_uretilemedi` der; Python `kanun_uri` yalnız rakam
 * dizisi olmayana `ValueError` verir, hane sınırı Python'da bu işlevde yoktur). Numara olduğu gibi yazılır (`"06698"` → `tr://kanun/06698`); normalleştirme çağırana aittir.
 */
export function kanunUri(no: string, madde?: string | null): string | null {
  return mevzuatUriKur("kanun", no, madde);
}

/**
 * `tr://<tur>/<no>[/[<onek>-]m<madde>]` (`tur`: `DIGER_MEVZUAT_TURLERI`). Numara ve madde kuralları `kanunUri` ile AYNIDIR (rakam dizisi, en çok
 * `KANUN_NO_AZAMI_HANE` hane, tanımsız madde biçiminde madde düzeyi yazılmaz). `tur` bu türlerden biri değilse `null`. Yönetmelik, tebliğ, CBK ve KHK adresleri künyeden ÜRETİLMEZ
 * (Python adaptörleri bu türler için `tr_uri: null` verir): çağıran türü ve numarayı kendisi bilir. `mulga` künyeden de üretilir (`kunyedenUri`; Python `mulga_uri`).
 */
export function mevzuatUri(tur: string, no: string, madde?: string | null): string | null {
  return (DIGER_MEVZUAT_TURLERI as readonly string[]).includes(tur) ? mevzuatUriKur(tur, no, madde) : null;
}

function mevzuatUriKur(tur: string, no: string, madde?: string | null): string | null {
  if (typeof no !== "string") return null;
  const n = pyKirp(no);
  if (!/^[0-9]+$/.test(n) || normalUzunluk(n) > KANUN_NO_AZAMI_HANE) return null;
  const temel = `tr://${tur}/${n}`;
  if (typeof madde !== "string") return temel;
  const m = MADDE_GIRDI_RE.exec(pyKirp(madde.normalize("NFC")));
  if (m === null) return temel;
  const [, onek, sayi, harf] = m;
  const maddeli = `${temel}/${onek === undefined ? "" : `${slug(onek)}-`}m${sayi}`;
  if (harf === undefined) return maddeli;
  const harfKati = katla(harf); // yalnız 1. adım: tablo dışı karakter ayırıcı sayılıp atılmaz (`aé` → `a` olmaz)
  return /^[a-z]+$/.test(harfKati) ? `${maddeli}-${harfKati}` : temel; // katlanamayan harf: madde biçimi tanımsız
}

/**
 * `tr://rg/<YYYY-AA-GG>[/M<n>]/<sira>[/ek<e>][/b<k>]` (`ek`: kalemin ek dosyası, 1–999). `tarih` `YYYY-AA-GG` ve takvimde var olan gün olmalı. PDF kaleminde `sira = 0`; mükerrer
 * değilse `mukerrer` `null`. `bolum` uzun kalemin okunacak bölümüdür (2 ya da büyük); verilmezse kalemin kanonik adresi üretilir (ilk bölüm odur).
 * `mukerrer < 1`, `sira < 0`, `bolum < 2` ya da tamsayı olmayan (güvenli tamsayı aralığı dışı) değerler `null` (Python: `ValueError`).
 */
export function rgUri(tarih: string, mukerrer: number | null | undefined, sira: number, bolum?: number | null, ek?: number | null): string | null {
  if (typeof tarih !== "string" || !tarihGecerliMi(tarih)) return null;
  if (mukerrer !== null && mukerrer !== undefined && (typeof mukerrer !== "number" || !Number.isSafeInteger(mukerrer) || mukerrer < 1)) return null;
  if (typeof sira !== "number" || !Number.isSafeInteger(sira) || sira < 0) return null;
  if (bolum !== null && bolum !== undefined && (typeof bolum !== "number" || !Number.isSafeInteger(bolum) || bolum < 2)) return null;
  if (ek !== null && ek !== undefined && (typeof ek !== "number" || !Number.isInteger(ek) || ek < 1 || ek > 999)) return null;
  const parca = mukerrer === null || mukerrer === undefined ? "" : `/M${mukerrer}`;
  return `tr://rg/${tarih}${parca}/${sira}${ek === null || ek === undefined ? "" : `/ek${ek}`}${bolum === null || bolum === undefined ? "" : `/b${bolum}`}`;
}

/** `tr://kurul/<kurul>/<karar_no>` (Görev 7: `tr://kurul/kvkk/2024-2196`). İkisi de slug'a katlanır; boş slug ya da üretilemeyen adres için `null`. */
export function kurulUri(kurul: string, kararNo: string): string | null {
  if (typeof kurul !== "string" || typeof kararNo !== "string") return null;
  const k = slug(kurul);
  const n = slug(kararNo);
  if (k === "" || n === "") return null;
  try {
    return uret({ tur: "kurul", parcalar: { kurul: k, karar_no: n } });
  } catch {
    return null;
  }
}

/** `tr://aym/<norm|bireysel>/<yil>-<no>`; `no` `"2019/12345"` biçimindedir. Üretilemezse `null`. */
export function aymUri(tip: string, no: string | null | undefined): string | null {
  const n = numara(no);
  return typeof tip === "string" && AYM_TIPLERI.has(tip) && n !== null ? `tr://aym/${tip}/${n}` : null;
}

// --- künyeden adres --------------------------------------------------------------------------------------------------

type KararKurali = { uri: "yargitay" | "danistay" | "yerel" | "istinaf"; birim: "daire" | "mahkeme" };

/**
 * `Kunye.tur` → adres türü ve adrese giren birim. Python adaptörlerinin yaptığının tersi: yüksek yargıda birim `daire`,
 * ilk derece ve istinafta `mahkeme`dir (Bedesten `birimAdi`). AYM türleri ayrı işlenir.
 */
const KARAR_KURALLARI: ReadonlyMap<string, KararKurali> = new Map<string, KararKurali>([
  ["YARGITAY", { uri: "yargitay", birim: "daire" }],
  ["YARGITAYKARARI", { uri: "yargitay", birim: "daire" }],
  ["KYB", { uri: "yargitay", birim: "daire" }],
  ["DANISTAYKARAR", { uri: "danistay", birim: "daire" }],
  ["YERELHUKUK", { uri: "yerel", birim: "mahkeme" }],
  ["ISTINAFHUKUK", { uri: "istinaf", birim: "mahkeme" }],
]);

// Map: `constructor`, `__proto__` gibi kaynağın verebileceği tür dizgileri prototip zincirinden kural olarak çıkmaz.
const AYM_TURLERI: ReadonlyMap<string, "norm" | "bireysel"> = new Map<string, "norm" | "bireysel">([
  ["AYM_NORM", "norm"],
  ["AYM_BIREYSEL", "bireysel"],
]);

const MULGA_TURU = /^(?:MULGA(?:_[A-Z0-9_]+)?|5)$/i;

/**
 * Künyenin türü (`MevzuatKunye.tur`) yürürlükten kaldırılmış mevzuat mı? Bedesten'in türleri ÖLÇÜLDÜ (2026-12-22, canlı): `MULGA` (124 kayıt), `MULGA_KHK` (21), `MULGA_CBK` (23); sayısal kod
 * `5`. Önekle tanınır: kaynak yeni bir `MULGA_<TÜR>` eklerse o kayıt da yürürlükte sanılmaz. Python eşi `mulga_turu_mu`.
 */
export function mulgaTuruMu(tur: string): boolean {
  return MULGA_TURU.test(tur.trim());
}

/** Python `kanun_no_normallestir`: rakam dizisi → baştaki sıfırları atılmış hâli; rakam dizisi değilse, yalnız sıfırsa ya da `KANUN_NO_AZAMI_HANE`'yi aşıyorsa `null`. */
export function kanunNoNormallestir(no: string): string | null {
  if (!/^[0-9]+$/.test(no)) return null;
  const s = no.replace(/^0+/, "");
  return s === "" || s.length > KANUN_NO_AZAMI_HANE ? null : s;
}

/**
 * Bir künyeden kanonik `tr://` adresini YENİDEN üretir (künyenin kendi `tr_uri` alanına bakmaz). Üretilemiyorsa `null`; adres tahmin edilmez:
 *
 * - `karar`: `tur` bilinen bir Bedesten/Yargıtay/Danıştay/AYM türü olmalı; yüksek yargıda `daire`, ilk derece/istinafta `mahkeme` slug'a girer
 *   (`mahkeme` türün kendisiyse birim adı yoktur: `null`); `karar_no` zorunludur (AYM bireysel başvuru hariç: adres esas numarasından kurulur).
 * - `mevzuat`: yalnız Kanun (`tur` Türkçe küçük harfe katlanınca `kanun` ya da kaynağın tür kodu `"1"`) ve numarası rakam dizisi (baştaki sıfırlar atılır, yalnız sıfırdan oluşamaz,
 *   atıldıktan sonra en çok `KANUN_NO_AZAMI_HANE` hane) ve mülga mevzuat (`mulgaTuruMu`: `tr://mulga/<no>`, aynı numara kuralı). Yönetmelik, tebliğ, CBK ve KHK künyeleri için `null`
 *   (adresleri `mevzuatUri` ile kurulur ama künyeden üretilmez: Python adaptörleriyle eşlik, `contract/fixtures/tr-uri/kunyeler.json`).
 * - `rg`: tarih, mükerrer ve sıra.
 * - `madde_dugumu`, `dogrulama`, `saglik`: `null` (künye kanun numarası ya da kaynak taşımaz).
 */
export function kunyedenUri(k: Sonuc): string | null {
  if (k === null || typeof k !== "object") return null;
  switch (k.tip) {
    case "karar": {
      const aym = AYM_TURLERI.get(k.tur);
      if (aym !== undefined) return aymUri(aym, k.esas_no);
      const kural = KARAR_KURALLARI.get(k.tur);
      if (kural === undefined) return null;
      const birim = kural.birim === "daire" ? k.daire : k.mahkeme === k.tur ? null : k.mahkeme; // mahkeme = tur: Bedesten `birimAdi` yoktu
      // Adaptörler adı kırpılmış verir; baştaki boşluk "(Kapatılan)" önekinin atılmasını engellerdi (slug: dizgi önekle BAŞLAMALI).
      // Genel kurul esasının ortasına daireyi de yazan kayıt düz yazımlı kayıtla aynı adresi taşır (dilbilgisi değişmez).
      const esas = genelKurulEsasi(k.esas_no, k.daire ?? "");
      return kararUri(kural.uri, birim === null ? null : pyKirp(birim), esas, k.karar_no);
    }
    case "mevzuat": {
      const tur = k.tur.trim();
      const mulga = mulgaTuruMu(tur);
      if (!mulga && trKucuk(tur) !== "kanun" && tur !== "1") return null;
      const no = kanunNoNormallestir(k.mevzuat_no);
      return no === null ? null : mulga ? mevzuatUri("mulga", no) : kanunUri(no);
    }
    case "rg":
      return rgUri(k.tarih, k.mukerrer, k.sira);
    default:
      return null;
  }
}
