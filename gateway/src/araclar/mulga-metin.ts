// Yürürlükten kaldırılmış (mülga) belgeden bir maddenin BÜTÜN eski metinleri (F5).
//
// Yürürlükteki kanunda bir maddenin tek metni vardır (`madde-ayikla.ts`); mülga belgede birkaç metni olabilir ve ilkini vermek yanlış sürümü vermektir (765 m.448: 1926, 1936 ve 1953 metinleri).
// Belgenin biçimi ÖLÇÜLDÜ (docs/olcum/2026-12-22-bedesten-madde-agaci.md; 22 belge):
//   - Üstte künye, sonra sırayla BÖLÜMLER: `2 – 4/5/1988 tarih ve 3444 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri (Madde numaraları: 49)`. Tamamen
//     kaldırılmış kanunda son bölüm kanunun tam metnidir. Bazı belgelerde bölüm yoktur, doğrudan tam metindir (4077, 6762, 1412); 1086'da tam metnin sonunda bir bölüm vardır.
//   - Bölümler çoğunlukla ama her zaman değil tarih sırasındadır (657'de 1971 tarihli iptal kararı 1987'den sonra gelir): metinler kaldırılma tarihine göre sıralanır.
//   - Başlık metnin hangi düzenlemeden geldiğini parantezinde söyler: `Madde 448 – (11/6/1936 tarih ve 3038 sayılı Kanunun hükmüdür.)`. Değişen yalnız bir fıkra ya da bentse başlık onu da söyler:
//     `Madde 126 bent (3) – (…)`. Bu kısmî başlıklar da maddenin metnidir ve öncekini bitirir.
//   - Bölüm başlığının parantezi o bölümdeki maddeleri sayar. 657'nin belgesi, kanuna işlenemeyen KHK'lerin kaldırılmış maddelerini de aynı biçimde taşır: bir bölümü `… Kanununa İşlenemeyen …
//     Yürürlükten Kaldırılmış Hükümleri` satırının altında, bir bölümü yalnız parantezinden anlaşılır (`… 281 sayılı KHK'nin 6. md.si`). Metnin kendi parantezi ayırt ettirmez.
//   - Kaynağın kusurları: tam metinde 71, 171, 271 … numaraları bozuktur (818, 765: `Madde – …`, `Madde 1 – …`); 743 başlığı iki kez yazar (`Madde 73– (… hükmüdür.)`, kenar başlığı,
//     `Madde 73 – Tesis, …`); 765'in bir bölümünün sonunda başka bir kanunun kendi maddeleri durur. Tarih de yanlış yazılmış olabilir (657'nin 79. bölümünde 1998 yerine 1988).
//
// Kural:
//   - Madde metindeki BAŞLIĞIYLA tanınır, ağaçtaki düğümle değil (1412'de 394 ile 394/a aynı numarayla gelir). Başlıkları `maddeDizini` bulur, tanımadığı kısmî başlıkları bu modül ekler.
//   - `kesin` metin: başlık bölümünün madde sırasına oturuyor ya da kaynağın kendi parantezini taşıyor. Sırası uymayan parantezsiz başlık (numarası bozuk 171) ve başka kanuna ait olduğu yazılan bölge
//     (`YABANCI_*`) şüphelidir: kesin metin varken verilmez, sayısı söylenir; yalnız o varsa `supheli` ile verilir. Önekli maddenin sırası yoktur; bölümünün yürütme maddesinden sonra gelen parantezsizi
//     şüphelidir (22 belgede 37 başlık, 37'si de başka kanunun).
//   - Bulunamayan madde yok demek değildir. Yerinde numarası bozuk bir başlık duruyorsa o başlık söylenir, numarası tahmin edilmez. Eski metinleri bulunan maddede de söylenir: 765 m.171, 271, 471 ve
//     571'in son hâli tam metinde `Madde 1 –`, `Madde 2 –` … başlığı altındadır, bulunanlar ondan eskidir.
//   - Başka düzenlemenin maddesi olduğu bölümünden anlaşılan metin (`baskasinin`) atılmaz, söylenir. Parantezin sayıp da bölümde başlığı bulunmayan madde de söylenir (`eksik`): 318 bölümde 10 madde.
//   - Metin, parantezine göre onu kaldıran düzenlemeden yeniyse tarihlerden biri yanlıştır; hangisi olduğu bilinmez, sıra düzeltilmez, söylenir (`celiskili`): 820 çok metinli maddenin 4'ü.
//   - Metnin sonunda kalan kenar başlığı kesin ayırt edilemez: metinden atılmaz, `sondaki` ile ayrıca verilir.

import { PYTHON_BOSLUGU } from "../py-bosluk";
import { trKucuk } from "../turkce";
import {
  MADDE_HARFI,
  MADDE_METIN_AZAMI_KARAKTER,
  MADDE_ONEKI,
  MADDE_TIRESI,
  kapsar,
  maddeDizini,
  maddeNoAyni,
  maddeNoCoz,
  maddeNoTam,
  oburYazimi,
  onekAdi,
  pyKirp,
  type MaddeAraligi,
  type MaddeNo,
} from "./madde-ayikla";

export type MulgaMetni = {
  /** Metnin durduğu bölümün başlığı, madde listesi olmadan: hangi düzenlemeyle, ne zaman kaldırıldı. Bölüm dışındaki ana metinde künyenin kaldırma cümlesi. */
  bolum: string;
  metin: string;
  /** Başlık maddenin yalnız bir parçasını (fıkra, bent, cümle) adlandırıyor: metin maddenin bütünü değildir. */
  kismi: boolean;
  /** Metnin sonundaki kısa, noktalanmamış satırlar: çoğunlukla sonraki maddenin kenar başlığı. */
  sondaki: string[];
  /** Kanunun yürütme maddesinden sonra gelip metne alınmayan bölümün (işlenemeyen hüküm, cetvel) karakter sayısı. */
  ayrilan: number;
  /** Başlık birden çok maddenin ortak başlığıysa numaraları (`Madde 6 – 9 – (Mülga: …)`). */
  ortak: readonly MaddeAraligi[] | null;
  /** Bölümüne göre bu kanunun değil, ona işlenemeyen başka bir düzenlemenin aynı numaralı maddesi (657 m.39). */
  baskasinin: boolean;
  /** Parantezindeki tarih bölümününkinden yeni: kaynak birini yanlış yazmış, metnin sıradaki yeri güvenilir değil (657 m.178). */
  celiskili: boolean;
};

/**
 * `bulundu`: `metinler` en yenisi önce. `yazim`: maddenin belgedeki numarası (41/I istendi, 41/İ bulundu); `oburYazim`: belgede o numaranın muvakkat/geçici eşi de varsa numarası. `supheli`: metinlerin bu kanunun maddesi olduğu kesin değil. `verilmeyen`: aynı numarayı
 * taşıyan ama şüpheli olduğu için verilmeyen başlıkların satırları.
 * `bulunamadi`: `baslikVar` belgede düz madde başlığı tanındı mı.
 * `yerindeki`: bir bölümde maddenin durması gereken yerdeki, numarası bozuk başlığın satırı; bulunan maddede en yeni metin onun altında olabilir.
 * `eksik`: maddeyi parantezinde sayan ama başlığı içinde bulunmayan bölümler.
 */
export type MulgaMaddesi =
  | { tur: "bulundu"; metinler: MulgaMetni[]; yazim: MaddeNo; oburYazim: MaddeNo | null; supheli: boolean; verilmeyen: string[]; yerindeki: string | null; eksik: string[] }
  | { tur: "bulunamadi"; baslikVar: boolean; yerindeki: string | null; eksik: string[] }
  | { tur: "gecersiz" }
  | { tur: "sinir_asildi"; sinir: "metin" | "baslik" };

const Y = `(?!\\n)[${PYTHON_BOSLUGU}]`;
const TARIH = "[0-9]{1,2}[/.][0-9]{1,2}[/.][0-9]{4}";

// --- bölümler ----------------------------------------------------------------------------------------------------------------

/** `2 –`, `34/A –`, `9)`, `7 8 –`, `5-11/1/2011`. */
const ETIKET = new RegExp(`^(?:${Y})*[0-9]{1,3}(?:${Y}[0-9])?(?:/[A-ZÇ])?(?:${Y})*(?:${MADDE_TIRESI}|[.)])`);
/** Etiketten sonra tarih (`(24/8/2000 tarih ve …`, `Anayasa Mahkemesinin 26/10/2000 tarihli …`). Bentteki değişiklik notu (`1. (Değişik: 26/2/1985 - 3156/1 md.)`) bölüm açmaz. */
const TARIHLI = new RegExp(`^[^\\n]{0,60}?${TARIH}(?:${Y})*[Tt]arih`);
const KALDIRMA = /kald[ıi]r|değiş|iptal|getiril/;
const HUKUM_METNI = new RegExp(`hükümlerin(?:${Y})*met[a-zçğıöşü]+`);
const BOLUM_ADI = new RegExp(`(?:hükümlerin|hükmün|hüküm)(?:${Y})*met[a-zçğıöşü]+|maddelerin(?:${Y})+hükümleri|hüküm(?:ler)?(?=(?:${Y})*(?:[:.(]|$))|(?:tam|tüm)(?:${Y})+metni`);
/** Bir bölüm başlığı satırının okunan en uzun kısmı. */
const BOLUM_BAKIS = 600;

/** Satır bölüm başlığıysa madde listesi atılmış hâli (`ad`) ve onun satırda bittiği yer, değilse `null`. */
function bolumBasligi(satir: string): { ad: string; son: number } | null {
  const etiket = ETIKET.exec(satir);
  if (etiket === null) return null;
  const kalan = satir.slice(etiket[0].length, BOLUM_BAKIS);
  if (!TARIHLI.test(kalan) && !HUKUM_METNI.test(kalan)) return null;
  const kaldirma = kalan.search(KALDIRMA);
  const ad = kaldirma < 0 ? null : BOLUM_ADI.exec(kalan.slice(kaldirma));
  if (ad === null) return null;
  const son = etiket[0].length + kaldirma + ad.index + ad[0].length;
  return { ad: pyKirp(satir.slice(0, son)), son };
}

/** Bölüm başlığının parantezi. `araliklar`: sayılan maddeler; `duzenlemeler`: anılan kanun ve KHK'lerin numaraları. */
type Liste = { araliklar: readonly MaddeAraligi[]; duzenlemeler: readonly string[] };
const LISTESIZ: Liste = { araliklar: [], duzenlemeler: [] };
/** Parantezin okunan en uzun kısmı; ölçülen en uzunu 570 karakter (2004). */
const LISTE_AZAMI = 2000;
/** Başlığın addan sonrası, kapanan paranteze kadar; alt satırda sürebilir. Açan parantez yazılmamış olabilir (`: Madde numarası: 50.)`). */
const LISTE = /^[^()\n]*(?:\((?:[^()]|\([^()]*\))*)?/;
/** Düz maddeler baştadır: `36, 77 ek geçici 4, 657 sayılı Kanuna işlenemeyen …`. */
const DUZ_SONU = /(?<!\p{L})ek(?!\p{L})|geçici|[0-9]+\)? (?:sayılı|numaralı)/u;
const LISTE_NO = "[1-9][0-9]{0,3}(?:/[a-zçğıöşü](?!\\p{L}))?";
const LISTE_ARALIK = new RegExp(`(${LISTE_NO})(?:\\s*(?:[-–]|il[aâ])\\s*(${LISTE_NO}))?`, "gu");
/** `ek geçici 4`, `Ek Madde13`; önekin yalnız ilk numarası okunur. */
const LISTE_ONEKLI = /(?<!\p{L})(ek geçici|ek|geçici|muvakkat|mükerrer)(?: madde)? ?([1-9][0-9]{0,3}(?:\/[a-zçğıöşü](?!\p{L}))?)(?![0-9]|\)? (?:sayılı|numaralı))/gu;
const DUZENLEME = /([0-9]+) sayılı ?(?:kanun|khk)/g;

/** `metin`: bölüm başlığının adından sonrası. */
function listeOku(metin: string): Liste {
  const liste = trKucuk(LISTE.exec(metin)![0]);
  if (liste.includes("hariç")) return LISTESIZ; // `… 142 ve 143 üncü … maddeleri hariç diğer tüm maddeleri` (506)
  const duz = [...liste.split(DUZ_SONU, 1)[0]!.matchAll(LISTE_ARALIK)].map(([, ilk, son]) => ({ ilk: maddeNoCoz(ilk)!, son: maddeNoCoz(son ?? ilk)! }));
  const onekli = [...liste.matchAll(LISTE_ONEKLI)].map(([, onek, no]) => maddeNoCoz(`${onek} ${no}`)!);
  return {
    araliklar: [...duz, ...onekli.map((no) => ({ ilk: no, son: no }))],
    duzenlemeler: [...liste.matchAll(DUZENLEME)].map((m) => m[1]!),
  };
}

/** Başka kanunun maddeleri başlıyor (`trKucuk` satırda): `… 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:`, `… 1086 SAYILI ANA KANUNA İŞLENEMEYEN`, `7- 31/3/2011 tarihli ve 6217 sayılı Kanunun 29 uncu maddesi:`. */
const YABANCI_BASLIK = new RegExp(`^(?:${TARIH} tarih(?:li)? ve )?(?:[0-9]+ sayılı )?(?:kanunun müstakil hükümleri|(?:ana )?(?:kanuna |kararnameye |khk[^ ]{0,4} )?işlenemeyen(?: geçici)?(?: maddeler| hükümler)?) ?:?$`);
const YABANCI_MADDE = new RegExp(`^[0-9ivx]{1,4} ?(?:${MADDE_TIRESI}|[.)]) ?[0-9o]{1,2}/[0-9]{1,2}/[0-9]{4} ?tarih(?:li)? ve [0-9]+ sayılı (?:kanun|khk)[^\\n]{0,80}(?:(?:maddesi|maddeleri|hükümleri) ?:|geçici[^\\n]{0,20} maddesi|geçici maddeleri)$`);
/** Belge düzeyinde: ardından gelen bölümler kanuna işlenemeyen düzenlemelerindir (657). */
const ISLENEMEYEN_BOLUMLER = /işlenemeyen [^\n]{0,80} yürürlükten kaldırılmış hükümleri\.?$/;
const BOSLUKLAR = new RegExp(`[${PYTHON_BOSLUGU}]+`, "g");
/** Yabancı bölge başlığı kısa bir satırdır; daha uzunu madde metnidir. */
const YABANCI_AZAMI = 200;

/** Satır başka düzenlemelerin hükümlerini mi başlatıyor? `bolum`: bölümün kalanında; `belge`: sonraki bölümlerde de. */
function yabanciBolge(satir: string): "bolum" | "belge" | null {
  if (satir.length > YABANCI_AZAMI) return null;
  const s = pyKirp(trKucuk(satir).replace(BOSLUKLAR, " "));
  if (ISLENEMEYEN_BOLUMLER.test(s)) return "belge";
  return YABANCI_BASLIK.test(s) || YABANCI_MADDE.test(s) ? "bolum" : null;
}

// --- başlıklar ---------------------------------------------------------------------------------------------------------------

/** Başlığın kaynağı söyleyen parantezi: `(22/4/1926 tarih ve 818 sayılı Kanunun hükmüdür.)`; açan parantez ya da tire yerine öbürü yazılmış olabilir. */
const KAYNAK = new RegExp(`(?:\\(|${MADDE_TIRESI})(?:${Y})*${TARIH}[^\\n]{0,160}?[hH]ük(?:[a-zçğıöşü]*d[iü]r|mü(?:${Y})+(?:dür|olup))`);
/** `Made`: kaynağın yazım hatası (657 m.57, 506 m.73). */
const SOZ = new RegExp(`^(?:${Y})*((?:(?:${MADDE_ONEKI})(?:${Y})+){0,2})(MADDE|Madde|madde|Made)(?![${MADDE_HARFI}])`);
/** Sözden sonraki numara; tireden ya da önekten sonra da yazılmış olabilir (`Madde – 151 –`, `Madde Ek 24,`). 1: önek, 2: sayı, 3: harf. */
const NUMARA = new RegExp(`^(?:(?:${Y})*${MADDE_TIRESI})?(?:${Y})*(?:(${MADDE_ONEKI})(?:${Y})+)?([0-9]{1,6})(?:(?:${Y})*/(?:${Y})*([${MADDE_HARFI}]{1,3}))?(?![0-9${MADDE_HARFI}])`);
/** Numaradan sonra maddenin hangi parçası olduğu, ardında tire: `, fıkra iki –`, `– birinci fıkra –`, `(5) numaralı bent-`. */
const PARCA_ADI = `[fF]ıkra|[bB]en[dt]|[aA]lt|[sS]on|[iİ]lk|[bB]aşlı[kğ]|[bB]asamak|[cC]ümle|[pP]aragraf|[bB]irinci|[iİ]kinci|[üÜ]çüncü|[dD]ördüncü|[bB]eşinci|[aA]ltıncı|[yY]edinci|[sS]ekizinci|[dD]okuzuncu|[oO]nuncu`;
const KISMI = new RegExp(`^(?:(?:${Y})*${MADDE_TIRESI})?(?:${Y})*,?(?:${Y})*(?:(?:${PARCA_ADI})(?![${MADDE_HARFI}])|\\([^()\\n]{1,12}\\)(?:${Y})*(?:numaralı|[bB]en[dt]|[fF]ıkra))[^\\n.;:]{0,160}?${MADDE_TIRESI}`);
const HARF = new RegExp(`[${MADDE_HARFI}]`);
/** `Madde – 635 : …`: numara iki işaretin arasında. */
const ARADA = new RegExp(`^(?:${Y})*(?:${MADDE_TIRESI}|:)`);
const TIRE_BASTA = new RegExp(`^(?:${Y})*${MADDE_TIRESI}`);
/** Numarasız ek maddenin adıyla ya da yeriyle yazılan başlığı (657): `"Zam ve Tazminatlar" başlıklı Ek Madde II …`, `213 numaralı Maddeden sonra gelen Ek Madde, fıkra (a)`. Ardından küçük harf geliyorsa cümledir. */
const ADLI_EK = /^[^\n.;:]{1,60} (?:[Bb]aşlıklı|[Mm]addeden sonra gelen) [Ee]k [Mm]adde(?! ?\p{Ll})/u;
/** Başlık satırının okunan en uzun kısmı. */
const BASLIK_BAKIS = 400;

/** `onek`: başlıktaki adıyla (`"Ek Geçici"`); `araliklar`daki numaralar kanoniğini taşır. */
type Numara = { onek: string; araliklar: readonly MaddeAraligi[] };

/** `maddeDizini`nin tanımadığı başlık (kısmî, tiresiz ya da numarası bozuk); başlık değilse `null`. `araliklar` boşsa numarası yoktur: yalnız önceki maddeyi bitirir. */
function ekBaslik(satir: string): Numara | null {
  if (ADLI_EK.test(satir)) return { onek: "Ek", araliklar: [] };
  const soz = SOZ.exec(satir);
  if (soz === null) return null;
  const kalan = satir.slice(soz[0].length);
  const n = NUMARA.exec(kalan);
  const onek = onekAdi(soz[1]! + (n?.[1] ?? ""));
  if (onek === "" && soz[2] === "madde") return null;
  if (n === null) {
    // Önekli başlığın numarası hiç yazılmamış olabilir: `Ek Madde (Zam ve tazminatlar başlıklı) – (… hükmüdür.)` (657).
    const baslik = onek === "" ? TIRE_BASTA.test(kalan) : soz[2] !== "madde" && KAYNAK.test(kalan);
    return baslik ? { onek, araliklar: [] } : null;
  }
  const son = kalan.slice(n[0].length);
  const tireli = soz[2] === "Made" ? TIRE_BASTA.test(son) : TIRE_BASTA.test(kalan) && ARADA.test(son);
  if (!KAYNAK.test(son) && !KISMI.test(son) && !tireli) return null;
  const duz = maddeNoCoz(n[3] === undefined ? n[2] : `${n[2]}/${n[3]}`);
  if (duz === null) return null;
  const no = { ...duz, onek: trKucuk(onek) };
  return { onek, araliklar: [{ ilk: no, son: no }] };
}

/** Tek maddenin başlığı onun yalnız bir parçasını mı adlandırıyor? Kaynağın parantezinden önce numara ile tireden başka söz varsa parçanın adıdır. */
function kismiMi(satir: string): boolean {
  const soz = SOZ.exec(satir);
  const kalan = soz === null ? "" : satir.slice(soz[0].length);
  const n = NUMARA.exec(kalan);
  if (n === null) return false;
  const son = kalan.slice(n[0].length);
  const kaynak = KAYNAK.exec(son);
  return kaynak === null ? KISMI.test(son) : HARF.test(son.slice(0, kaynak.index));
}

/** `kesin`: bkz. dosya başı. `kaynakli`: parantezinde kaynağı yazılı. */
type Baslik = Numara & { ofset: number; satir: string; kaynakli: boolean; kesin: boolean };
/** `tarih`: başlığında okunan kaldırılma tarihi (bkz. `tarihSirasi`); ana metnin yoktur. `sira`: metinlerin sırası ondan gelir. `islenemeyen`: kanuna işlenemeyen düzenlemelerin bölümü. */
type Bolum = { ad: string; tarih: number | null; sira: number; bas: number; son: number; kanunSonu: number | null; basliklar: Baslik[]; liste: Liste; islenemeyen: boolean };

const tasiyor = ({ araliklar }: Pick<Numara, "araliklar">, hedef: MaddeNo, ayni: typeof maddeNoTam): boolean => araliklar.some((a) => kapsar(a, hedef, ayni));
const ortakMi = ({ araliklar: [ilk, ...oteki] }: Numara): boolean => oteki.length > 0 || (ilk !== undefined && !maddeNoTam(ilk.ilk, ilk.son));
const ayniNumara = (a: Numara, b: Numara): boolean => a.araliklar.length === 1 && b.araliklar.length === 1 && maddeNoTam(a.araliklar[0]!.ilk, b.araliklar[0]!.ilk);

/** Künyedeki kaldırma cümlesinin en çok bu kadarı yazılır; ölçülen en uzunu 1.009 karakter (1086). */
const KUNYE_AZAMI = 1200;
const KALDIRMA_CUMLESI = /yürürlükten kal|iptal edil/;
/** Küçük harfle başlayan satır yukarıdaki cümlenin devamıdır: `… 6502 sayılı Kanunun 86 ncı maddesiyle`, `yürürlükten kaldırılan kanunun tam metni` (4077). */
const CUMLENIN_DEVAMI = /^\p{Ll}/u;
const NUMARALI_SATIR = /^\([0-9]{1,2}\)/;
const ANA_METIN = "belgenin ana metni";

function* satirlar(metin: string): Generator<{ ofset: number; satir: string }> {
  for (let bas = 0; bas <= metin.length; ) {
    const n = metin.indexOf("\n", bas);
    const son = n < 0 ? metin.length : n;
    yield { ofset: bas, satir: metin.slice(bas, son) };
    bas = son + 1;
  }
}

/** Kaldırılma tarihi (`yyyymmdd`); yoksa `null`. */
function tarihSirasi(ad: string): number | null {
  const m = /([0-9]{1,2})[/.]([0-9]{1,2})[/.]([0-9]{4})/.exec(ad);
  return m === null ? null : Number(m[3]) * 10_000 + Number(m[2]) * 100 + Number(m[1]);
}

/** Başlığın parantezinde yazan düzenlemenin tarihi: metin ondan gelir. */
function kaynakTarihi(satir: string): number | null {
  const kaynak = KAYNAK.exec(satir);
  return kaynak === null ? null : tarihSirasi(kaynak[0]);
}

/** Belgenin bölümleri ve her birinin madde başlıkları; bir bölümün taraması boyut sınırında durduysa `null`. */
function bolumleriOku(metin: string): Bolum[] | null {
  const baslar: { ofset: number; ad: string; adSonu: number }[] = [{ ofset: 0, ad: "", adSonu: 0 }];
  const adaylar: { ofset: number; satir: string; ek: Numara | null }[] = [];
  let islenemeyenler = Infinity; // `ISLENEMEYEN_BOLUMLER` satırının yeri
  for (const { ofset, satir } of satirlar(metin)) {
    const bas = satir.slice(0, BOLUM_BAKIS);
    const bolum = bolumBasligi(bas);
    if (bolum !== null) baslar.push({ ofset, ad: bolum.ad, adSonu: ofset + bolum.son });
    else {
      const ek = ekBaslik(bas.slice(0, BASLIK_BAKIS));
      const yabanci = ek === null ? yabanciBolge(satir) : null;
      if (yabanci === "belge") islenemeyenler = ofset;
      if (ek !== null || yabanci !== null) adaylar.push({ ofset, satir: bas, ek });
    }
  }
  const bolumler: Bolum[] = [];
  let sira = Infinity; // bölüm dışındaki ana metin kanunun son hâlidir
  let aday = 0;
  // İşlenemeyen hükümlerin bölümleri kendi içinde baştan sıralanır; belgenin tarih sırası kaldığı yeri geçince kanunun kendi hükümleri sürer (657: 4/3/1987'den sonrası).
  let islenemeyen = false;
  let enYeni = 0;
  for (const [i, { ofset: bas, ad, adSonu }] of baslar.entries()) {
    const son = baslar[i + 1]?.ofset ?? metin.length;
    const bolum = metin.slice(bas, son);
    const dizin = maddeDizini(bolum);
    if (dizin.taramaSonu !== null) return null;
    const tarih = tarihSirasi(ad);
    if (i > 0) sira = tarih ?? (i > 1 ? sira : 0); // tarihi okunamayan bölüm öncekinin hemen ardında kalır
    if (sira > enYeni) islenemeyen = false;
    if (i > 0 && !islenemeyen) enYeni = Math.max(enYeni, sira);

    const satirAl = (ofset: number): string => bolum.slice(ofset, ofset + BASLIK_BAKIS).split("\n", 1)[0]!;
    const dizinden = new Map(dizin.basliklar.map((b) => [bas + b.ofset, b]));
    const yerler: { ofset: number; satir: string; numara: Numara; sirali: boolean }[] = dizin.basliklar.map((b) => ({
      ofset: bas + b.ofset,
      satir: satirAl(b.ofset),
      numara: b,
      sirali: !b.siraDisi && (b.onek === "" || dizin.kanunSonu === null || b.ofset < dizin.kanunSonu),
    }));
    const yabancilar: number[] = [];
    for (; aday < adaylar.length && adaylar[aday]!.ofset < son; aday++) {
      const a = adaylar[aday]!;
      if (a.ek === null) yabancilar.push(a.ofset);
      else if (!dizinden.has(a.ofset)) yerler.push({ ofset: a.ofset, satir: a.satir, numara: a.ek, sirali: true });
    }
    yerler.sort((a, b) => a.ofset - b.ofset);

    const yabanciBasi = yabancilar[0] ?? Infinity;
    const basliklar: Baslik[] = [];
    for (const { ofset, satir, numara, sirali } of yerler) {
      const onceki = basliklar[basliklar.length - 1];
      const kaynakli = KAYNAK.test(satir);
      const kesin = ofset < yabanciBasi && (sirali || kaynakli || (onceki !== undefined && onceki.kesin && ayniNumara(onceki, numara)));
      basliklar.push({ ofset, satir, onek: numara.onek, araliklar: numara.araliklar, kaynakli, kesin });
    }
    const kanunSonu = dizin.kanunSonu === null ? null : bas + dizin.kanunSonu;
    const ilk = basliklar[0]?.ofset;
    if (i === 0) bolumler.push({ ad: anaMetinAdi(metin.slice(0, ilk ?? 0)), tarih, sira, bas, son, kanunSonu, basliklar, liste: LISTESIZ, islenemeyen });
    else bolumler.push({ ad, tarih, sira, bas, son, kanunSonu, basliklar, liste: listeOku(metin.slice(adSonu, Math.min(ilk ?? son, adSonu + LISTE_AZAMI))), islenemeyen });
    if (bas < islenemeyenler && islenemeyenler < son) islenemeyen = true;
  }
  return bolumler;
}

/**
 * Bölüm dışındaki ana metnin adı: ilk madde başlığından önceki kısmın (`kunye`) kaldırma cümlesi, bütünüyle. İki noktayla biten cümle altındaki numaralı satırlarla sürer: 1086'nın 427–454. maddelerinde geçiş döneminde
 * değişiklikten önceki metnin uygulandığını yalnız onlar söyler.
 */
function anaMetinAdi(kunye: string): string {
  const satirlari = kunye.split("\n").map(pyKirp).filter((s) => s !== "");
  const yer = satirlari.findIndex((s) => KALDIRMA_CUMLESI.test(trKucuk(s)));
  if (yer < 0) return ANA_METIN;
  let bas = yer;
  while (bas > 0 && CUMLENIN_DEVAMI.test(satirlari[bas]!)) bas--;
  let son = yer + 1;
  if (satirlari[yer]!.endsWith(":")) while (son < satirlari.length && NUMARALI_SATIR.test(satirlari[son]!)) son++;
  const ad = satirlari.slice(bas, son).join(" ");
  return ad.length <= KUNYE_AZAMI ? ad : `${pyKirp(ad.slice(0, KUNYE_AZAMI))}…`;
}

// --- metnin sonundaki kenar başlığı ----------------------------------------------------------------------------------------------

const SAYFA_NUMARASI = /^[0-9]+(?:[/-][0-9]+)*$/;
/** Cümle, bent ya da parantez sonu. İki nokta sayılmaz: maddenin son satırı iki noktayla bitmez, kenar başlığı biter. */
const NOKTALI = /[.;,!?…)\]”"’'»*–—_-]$/;
/** Satır sonundaki dipnot işaretleri noktalama değildir: `… bitiş tarihi(1)`, `Tesis edilen sınıflar:[24][25]`. */
const DIPNOT_ISARETLERI = /(?: *(?:\((?:[0-9]{1,2}|\*{1,3})\)|\[[0-9]{1,3}\]))+$/;
/** Ölçülen kenar başlıkları bundan kısadır; bundan uzun noktasız 14 satırın hepsi maddenin cümlesidir. */
const KENAR_BASLIGI_AZAMI = 120;
/** Bundan çok noktalanmamış satır kenar başlığı değil cetveldir. */
const SONDAKI_AZAMI = 8;
/** Metni alt satırda başlayan başlık satırı (`Madde 448 – (… hükmüdür.)`, `Madde 13 son fıkra-`); kaldırılmış maddenin metni hiç yoktur. */
const METNI_ALTTA = new RegExp(`(?:\\)|${MADDE_TIRESI})$`);
const METNI_YOK = /[Mm]ülga|[İi]ptal/;

/** `bos`: boş satır, sayfa numarası; `kenar`: kısa ve noktasız, sonraki maddenin kenar başlığı olabilir. */
function satirTuru(satir: string): "bos" | "kenar" | "metin" {
  if (satir.length > KENAR_BASLIGI_AZAMI) return "metin";
  const yalin = satir.replace(DIPNOT_ISARETLERI, "");
  if (yalin === "" || SAYFA_NUMARASI.test(yalin)) return "bos";
  return NOKTALI.test(yalin) ? "metin" : "kenar";
}

/** `madde`: maddenin son başlık satırından sonuna. */
function sondakiSatirlar(madde: string): string[] {
  const [baslik, ...satirlari] = madde.split("\n").map(pyKirp);
  const sondaki: string[] = [];
  while (satirlari.length > 0) {
    const satir = satirlari.pop()!;
    const tur = satirTuru(satir);
    if (tur === "metin") return sondaki;
    if (tur === "kenar" && sondaki.unshift(satir) > SONDAKI_AZAMI) return [];
  }
  // Başlığın altındaki bütün satırlar noktasız: metin alt satırda başlıyorsa ilki maddenin kendisidir.
  if (baslik!.length <= BASLIK_BAKIS && METNI_ALTTA.test(baslik!.replace(DIPNOT_ISARETLERI, "")) && !METNI_YOK.test(baslik!)) sondaki.shift();
  return sondaki;
}

// --- madde -------------------------------------------------------------------------------------------------------------------

/** Not için başlık satırı; uzunu kısaltılır. */
const SATIR_AZAMI = 160;
const kisaSatir = (satir: string): string => {
  const s = pyKirp(satir);
  return s.length <= SATIR_AZAMI ? s : `${s.slice(0, SATIR_AZAMI)}…`;
};

/** `bitis`: sonraki başlık ya da bölüm sonu; `son` yürütme maddesinde ondan öncedir. `ardi`: metnin hemen ardından başka bir madde geliyor. */
type Parca = { bolum: Bolum; bas: number; son: number; bitis: number; ardi: boolean; baslik: Baslik };

/** Bir bölümde maddenin metinleri, belge sırasıyla. */
function parcalar(bolum: Bolum, hedef: MaddeNo, ayni: typeof maddeNoTam): Parca[] {
  const { basliklar, kanunSonu } = bolum;
  const bulunan: Parca[] = [];
  for (const [i, b] of basliklar.entries()) {
    if (!tasiyor(b, hedef, ayni)) continue;
    const onceki = basliklar[i - 1];
    const sonraki = basliklar[i + 1];
    // `Madde 12 ilâ 14 – (Mülga: …)` satırının hemen ardındaki `Madde 14 – …` maddenin kendisidir.
    if (ortakMi(b) && sonraki !== undefined && !ortakMi(sonraki) && tasiyor(sonraki, hedef, ayni)) continue;
    const bitis = sonraki?.ofset ?? bolum.son;
    const son = kanunSonu !== null && b.ofset < kanunSonu && kanunSonu < bitis ? kanunSonu : bitis;
    const ardi = sonraki !== undefined && son === bitis;
    // Kaynağın ikinci kez yazdığı başlık yeni bir metin değildir (743 m.73).
    const sonuncu = bulunan[bulunan.length - 1];
    if (sonuncu !== undefined && onceki === sonuncu.baslik && ayniNumara(onceki, b) && !b.kaynakli && !kismiMi(b.satir)) {
      bulunan[bulunan.length - 1] = { ...sonuncu, son, bitis, ardi, baslik: b };
      continue;
    }
    bulunan.push({ bolum, bas: b.ofset, son, bitis, ardi, baslik: b });
  }
  return bulunan;
}

/** İstenen numaranın durması gereken yerdeki (`no - 1` ile `no`dan büyük ilk madde arasındaki) numarası bozuk başlık. */
function yerindekiBaslik(bolumler: readonly Bolum[], no: MaddeNo): string | null {
  if (no.harf !== "" || no.onek !== "") return null;
  for (const { basliklar } of bolumler) {
    const duz = basliklar.filter((b) => b.onek === "");
    for (const [i, b] of duz.entries()) {
      const bozuk = duz[i + 1];
      const sonraki = duz[i + 2];
      if (!b.kesin || bozuk === undefined || sonraki === undefined || !sonraki.kesin || (bozuk.kesin && bozuk.araliklar.length > 0)) continue;
      if (Number(b.araliklar.at(-1)?.son.sayi) === Number(no.sayi) - 1 && Number(sonraki.araliklar[0]?.ilk.sayi) > Number(no.sayi)) return kisaSatir(bozuk.satir);
    }
  }
  return null;
}

/** Mülga belgeden bir maddenin bütün metinleri (bkz. dosya başı). `belgeNo`: kanunun kendi numarası; bölüm parantezinde geçerse başka düzenleme sayılmaz. Saf ve eşzamanlıdır; iş metnin boyuyla doğrusaldır. */
export function mulgaMaddesi(metin: unknown, maddeNo: unknown, belgeNo?: string): MulgaMaddesi {
  const hedef = maddeNoCoz(maddeNo);
  if (hedef === null || typeof metin !== "string") return { tur: "gecersiz" };
  if (metin.length > MADDE_METIN_AZAMI_KARAKTER) return { tur: "sinir_asildi", sinir: "metin" };
  const bolumler = bolumleriOku(metin);
  if (bolumler === null) return { tur: "sinir_asildi", sinir: "baslik" };

  const bul = (ayni: typeof maddeNoTam): Parca[] => bolumler.flatMap((b) => parcalar(b, hedef, ayni));
  const tam = bul(maddeNoTam);
  const hepsi = tam.length > 0 ? tam : bul(maddeNoAyni);
  const yerindeki = yerindekiBaslik(bolumler, hedef);
  const sayiyor = ({ liste }: Bolum): boolean => tasiyor(liste, hedef, maddeNoAyni);
  // Kaynak önekini yazmamış olabilir: 2709'un bir bölümü `19` der, içinde yalnız `Geçici Madde 19` vardır.
  const oneksiz = ({ araliklar }: Baslik): Pick<Numara, "araliklar"> => ({ araliklar: araliklar.map((a) => ({ ilk: { ...a.ilk, onek: "" }, son: { ...a.son, onek: "" } })) });
  const eksik = bolumler.filter((b) => sayiyor(b) && !b.basliklar.some((x) => tasiyor(x, hedef, maddeNoAyni) || tasiyor(oneksiz(x), hedef, maddeNoAyni))).map((b) => b.ad);
  if (hepsi.length === 0) return { tur: "bulunamadi", baslikVar: bolumler.some((b) => b.basliklar.some((x) => x.onek === "" && x.araliklar.length > 0)), yerindeki, eksik };

  const kesinler = hepsi.filter((p) => p.baslik.kesin);
  const verilen = kesinler.length > 0 ? kesinler : hepsi;
  // En yenisi önce: son kaldırılan. Aynı tarihte belgede sonra gelen bölüm; bölümün içinde belge sırası.
  const sirali = verilen.toSorted((a, b) => (a.bolum === b.bolum ? 0 : b.bolum.sira === a.bolum.sira ? b.bolum.bas - a.bolum.bas : b.bolum.sira > a.bolum.sira ? 1 : -1));
  // Eskisinden yenisine: başka düzenlemenin maddesinin yerine gelen metin de onundur (kaynağı, öncekini kaldıran düzenlemedir: 657 m.39).
  const baskalari = new Set<Parca>();
  const kaldiranlar = new Set<number | null>();
  for (const p of sirali.toReversed()) {
    const onun = p.bolum.islenemeyen || (p.bolum.liste.duzenlemeler.some((no) => no !== belgeNo) && !sayiyor(p.bolum));
    if (!p.baslik.kesin || (!onun && !kaldiranlar.has(kaynakTarihi(p.baslik.satir)))) continue;
    baskalari.add(p);
    kaldiranlar.add(p.bolum.sira);
  }
  const yazim = sirali[0]!.baslik.araliklar.flatMap((a) => [a.ilk, a.son]).find((n) => maddeNoAyni(n, hedef)) ?? hedef;
  const obur = oburYazimi(hedef);
  return {
    tur: "bulundu",
    metinler: sirali.map((p) => ({
      bolum: p.bolum.ad,
      metin: pyKirp(metin.slice(p.bas, p.son)),
      kismi: !ortakMi(p.baslik) && kismiMi(p.baslik.satir),
      sondaki: p.ardi ? sondakiSatirlar(metin.slice(p.baslik.ofset, p.son)) : [],
      ayrilan: pyKirp(metin.slice(p.son, p.bitis)).length,
      ortak: ortakMi(p.baslik) ? p.baslik.araliklar : null,
      baskasinin: baskalari.has(p),
      celiskili: (kaynakTarihi(p.baslik.satir) ?? 0) > (p.bolum.tarih ?? Infinity),
    })),
    yazim,
    oburYazim: tam.length > 0 && obur !== null && bolumler.some((b) => b.basliklar.some((x) => tasiyor(x, obur, maddeNoTam))) ? obur : null,
    supheli: kesinler.length === 0,
    verilmeyen: kesinler.length === 0 ? [] : hepsi.filter((p) => !p.baslik.kesin).map((p) => kisaSatir(p.baslik.satir)),
    yerindeki,
    eksik,
  };
}

/**
 * Belgede bulunan maddenin bu kanunun olduğu kesin değilse nedeni (`madde N kaldırılmış hükümlerin belgesinde …`), kesinse ve madde hiç yoksa `null`. `mevzuat_getir` aynı durumlarda uyarır, `kunye_dogrula` hüküm vermez.
 * Bir metni kanunun kendisininse yeter: öbürleri başka düzenlemenin olsa da madde vardır (657 geçici m.1–4).
 */
export function mulgaKuskusu(sonuc: MulgaMaddesi): string | null {
  const bolumler = (adlar: readonly string[]): string => adlar.map((ad) => `«${ad.split(" ile ", 1)[0]}»`).join("; ");
  if (sonuc.tur === "bulunamadi" && sonuc.eksik.length > 0) return `bir bölümün listesinde sayılıyor ama başlığı orada bulunamadı (${bolumler(sonuc.eksik)})`;
  if (sonuc.tur !== "bulundu") return null;
  if (sonuc.supheli) return "madde sırasına oturmuyor ya da başka bir kanunun maddeleri arasında duruyor: istenen madde olmayabilir";
  if (sonuc.metinler.every((m) => m.baskasinin)) return `yalnız kanuna işlenemeyen başka bir düzenlemenin bölümünde duruyor (${bolumler(sonuc.metinler.map((m) => m.bolum))}): istenen madde olmayabilir`;
  return null;
}

// --- yürürlükteki metinde kaldırılmış madde --------------------------------------------------------------------------------------

/** Notlardan önce yalnız başlığın kendisi: `Madde 1 ilâ 96 –`, `Madde 1-13/E-`. */
const YALIN_BASLIK = new RegExp(`[0-9](?:(?:${Y})*/(?:${Y})*[${MADDE_HARFI}]{1,3})?(?:${Y})*(?:${MADDE_TIRESI})?(?:${Y})*$`);
/** Parantezli not; içinde bir kat daha parantez olabilir. */
const PARANTEZ = /\([^()]*(?:\([^()]*\)[^()]*)*\)/g;
/** Notlardaki değişiklik olaylarının adları: `(Değişik: …; Mülga: …)`. */
const OLAY = new RegExp(`[(;](?:${Y})*([^:;()]{1,60}?)(?:${Y})*:`, "g");
const metniVar = (satir: string): boolean => /[\p{L}\p{N}]/u.test(satir.replace(DIPNOT_ISARETLERI, "").replace(PARANTEZ, ""));

/**
 * Yürürlükteki kanunun maddesinde hüküm kalmamış, yalnız kaldırıldığı mı yazıyor (`Madde 26 – (Mülga: …)`, `Madde 1 ilâ 96 – (Mülga: …)`)? `madde` kenar başlıklarıyla birlikte verilebilir. Son olaya bakılır:
 * `(Mülga: …; Yeniden düzenleme: …)` yürürlüktedir; KHK'nın `Aynen kabul`ü sayılmaz. Yalnız bir fıkrası kaldırılmış madde (`(Mülga birinci fıkra: …)`) sayılmaz.
 */
export function yalnizMulga(madde: string): boolean {
  const [baslik] = maddeDizini(madde).basliklar;
  if (baslik === undefined) return false;
  const [ilk, ...kalan] = madde.slice(baslik.ofset).split("\n").map(pyKirp).filter((s) => s !== "");
  const notlar = ilk!.indexOf("(");
  if (ilk!.length > BASLIK_BAKIS || notlar < 0 || !YALIN_BASLIK.test(ilk!.slice(0, notlar)) || metniVar(ilk!.slice(notlar))) return false;
  const olaylar = [...ilk!.matchAll(OLAY)].map((m) => trKucuk(m[1]!)).filter((ad) => ad !== "aynen kabul");
  return olaylar.at(-1) === "mülga" && kalan.every((s) => s.length <= BASLIK_BAKIS && (!metniVar(s) || (!s.startsWith("(") && satirTuru(s) !== "metin")));
}

