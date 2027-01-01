// Gazete olayı ile proje aboneliğinin eşleşmesi (tasarım 2026-12-27 proje aboneliği §6.3, §7.3). Saf kod: ağ, depo, saat yok.
//
// SESSİZ DÜŞME YOK. `esles`in null'u «ilgisiz» demektir. Olayın okunamayan yanı (maddesi, adresi, metni) izlenen bir satıra değebiliyorsa sonuç en az «olası»dır ve satırın türü nedenini söyler.
// Hiçbir satıra bağlanamayan okunamamış olay da null döner: çağıran onu `okunamadiMi` ile ayırıp haftalık «okunamayanlar» haberine yazar. Okunamayan ABONELİK satırı `aboneligiDenetle`nin işidir; `esles`
// onu yalnız adıyla (varsa) eşleştirir.

import { adresMaddesi, maddeNoAyni, maddeNoCoz, maddeNoYaz, type MaddeNo } from "../../../src/araclar/madde-ayikla";
import { hafifKok } from "../../../src/arsiv/normal";
import { baslikAnahtari, mevzuatGrubu } from "../../../src/gazete/baslik";
import { EK_CETVEL, type Etkilenen, type Olay } from "../../../src/gazete/tipler";
import { adUyusmazligi } from "../../../src/kanun-adi-uyumu";
import { KANUN_ADLARI, ONCEKI_KANUNLAR } from "../../../src/kanun-adlari";
import { ayristir, kanunNoNormallestir, katla } from "../../../src/tr-uri";
import { trKucuk } from "../../../src/turkce";
import { benzerKurul, kurulTani } from "./kurullar";

/** Sunucuya yollanan abonelik (`contract/schemas/proje-aboneligi.schema.json`). `yerler` ve `neden` projede kalır. */
export type SunucuAboneligi = { surum: 1; proje: string; takip: { adres?: string; ad?: string }[]; konular: string[]; kurullar: string[] };

/**
 * Güçlüden zayıfa. İlk altısı kesin, son üçü olasıdır.
 *   - `madde_belirsiz`: düzenleme değişti, en az bir değişikliğin maddesi anlaşılamadı; `maddeler` anlaşılanlardır.
 *   - `konu`: bir konu sözü başlıkta geçiyor. `takip` doluysa: izlenen düzenleme olabilir, aynısı olduğu anlaşılamadı.
 */
export const SATIR_TURLERI = ["butunuyle", "madde", "madde_belirsiz", "kanun", "ad", "kurul", "baska_madde", "dayanak", "konu"] as const;
export type SatirTuru = (typeof SATIR_TURLERI)[number];
export const KESIN_TURLER: ReadonlySet<SatirTuru> = new Set(["butunuyle", "madde", "madde_belirsiz", "kanun", "ad", "kurul"]);

export type EslesmeSatiri = {
  /** Aboneliğin `takip` dizisindeki sıra; kurul ve konu sözü eşleşmesinde null. */
  takip: number | null;
  /** Aboneliğin o satırdaki adresi; adres yoksa adı (boşlukları teke iner, en çok `IZLENEN_AZAMI` karakter). Kurul ve konu sözü eşleşmesinde yoktur. Liste sonradan değişse de satır bununla bulunur. */
  izlenen?: string;
  tur: SatirTuru;
  maddeler: string[] | null;
  /** Satırın dayandığı kayıtların `olay.etkilenenler`deki sırası; başlıkla eşleştiyse boş. */
  etkilenen: number[];
};
export type Eslesme = {
  kesinlik: "kesin" | "olasi";
  satirlar: EslesmeSatiri[];
  /** Yalnız `esles`e yeni satırlar verildiyse: içlerinden bu olayla eşleşenlerin anahtarları, sıralı. Haberin kimliğine girer, haberin kendisine yazılmaz. */
  yeniler?: string[];
};

const BASLIK_AZAMI = 2_000;
const AD_AZAMI = 700;
const IZLENEN_AZAMI = 200;
/** Bütün `takip` adlarının toplamı: denetimin ve eşlemenin süresi bununla sınırlıdır. */
const AD_TOPLAM_AZAMI = 100_000;
const SOZ_AZAMI = 200;
const ADRES_AZAMI = 200;
const PROJE_AZAMI = 100;
const TAKIP_AZAMI = 500;
const LISTE_AZAMI = 50;

// --- düzenlemenin kimliği ---------------------------------------------------------------------------------------------

const IZLENEN_TURLER: ReadonlySet<string> = new Set(["kanun", "khk", "cbk", "yonetmelik", "teblig"]);

/** Görünmez karakter, kesme ve tırnak atılır (`Bankası'nın` = `Bankasının`), `e-` açılır, boşluklar teke iner. `gorunmez.ts` başka dalda geliyor; birleşince ilk süzgeç oradan alınabilir. */
const temizle = (s: string): string => s.normalize("NFC").replace(/[\p{Cf}'’‘`´“”"«»]/gu, "").replace(/\s+/gu, " ").replace(/(?<![\p{L}\p{N}])e[-–—](?=\p{L})/giu, "elektronik ");
const ayracsiz = (s: string): string => s.replace(/\([^)]*\)?/gu, " ");
/** Küçük harfli, şapkasız sözcükler; ayraç içindekiler de sayılır. */
const sozcukler = (metin: string): string[] => trKucuk(metin).replaceAll("â", "a").replaceAll("î", "i").replaceAll("û", "u").split(/[^\p{L}\p{N}]+/u).filter((s) => s !== "");
/** Sözcüklerin Türkçe harfsizi. Bir kerede: `katla`nın sözcük başına bedeli kısa sözcüklü uzun metinde ağırdır. */
const katliHali = (sozler: readonly string[]): string[] => (sozler.length === 0 ? [] : katla(sozler.join(" ")).split(" "));

/**
 * Düzenlemenin adı, karşılaştırılacak biçimde. `temel`: Türkçe harfsiz, numarasız, tür sözü eksiz (`… hakkında yönetmelik` ile `… hakkında yönetmeliği` birdir). `nolar`: adaşları ayıran numara; etiketi sayılmaz
 * (`Sıra No: 509` = `Seri No: 509` = `509 Sıra No.lu`). Kararın iki numarası olabilir: `32 Sayılı Karar (Karar Sayısı: 89/14391)`. `anilan`: yönetmeliğin adının başında andığı kanunun ya da kanunun kendi numarası; bir yanda
 * eksik olabilir. `yalin`: tür ve numara, ad yok (`9903 sayılı Cumhurbaşkanı Kararı`). `sozler`: `temel`in sözcükleri, Türkçe harfli.
 */
type Ad = { temel: string; sozler: readonly string[]; nolar: readonly string[]; anilan: string | null; yalin: boolean };
type Kimlik = { tur: string | null; no: string | null; ad: string | null; adlar: readonly Ad[] };

const SAYILI = /^\s*(\d+)\s+sayılı\s/u;
const TURLER = "kanun|yonetmeli|teblig|kararname|karar|(?:ic)?tuzu|genelge|esaslar|tarife|statu|program|ilkeler";
const TUR_SOZU = new RegExp(`(^| )(${TURLER}|anayasa)[kg]?(?:s?[iu])?$`, "u");
/** Türü söyler, düzenlemeyi söylemez. */
const YALIN_AD = new RegExp(`^(?:(?:kanun hukmunde|cumhurbaskanligi|cumhurbaskani|bakanlar kurulu) )?(?:${TURLER})$`, "u");
const ETIKET = /^(?:teblig|karar|kararname|sira|seri|no|nolu|lu|numarasi|numarali|sayi|sayisi|sayili)$/u;
const etiketsiz = (s: string): string | null => katliHali(sozcukler(s)).filter((x) => !ETIKET.test(x)).join(" ") || null;

/** Adı yazılmadan anılan belge: `Karara İlişkin …`, `Cumhurbaşkanı Kararının Uygulanmasına …`. */
const ANILAN_BELGE = /^(?:(?:cumhurbaskani|cumhurbaskanligi|bakanlar kurulu) )?(?:kanun|karar|teblig|yonetmeli)\S* \S/u;

type Cozum = { ad: Ad | null; kimlik: { tur: string; no: string } | null };

// Numara kalıpları sözcük sözcük okunur, düzenli ifadeyle değil: aboneliğin adını başkası yazar, süre adın boyuyla doğru orantılı kalmalıdır (`mevzuat-adi.ts`in okuması kalmaz). Sözcükler Türkçe harfsizdir.

type Numara = { no: string; bas: number; boy: number };
const RAKAM = /^\d+$/u;
/** `6833`, `2012/3305`, `26-40/980`: numara en çok bu kadar sayıdır. */
const NUMARA_AZAMI = 4;
/** `son`dan (hariç) geriye doğru okunan numara. */
function geriyeNumara(k: readonly string[], son: number): { no: string; bas: number } | null {
  let bas = son;
  while (bas > 0 && son - bas < NUMARA_AZAMI && RAKAM.test(k[bas - 1]!)) bas--;
  return bas === son ? null : { no: k.slice(bas, son).join(" "), bas };
}
/** `29/5/2025 tarihli [ve]` kaç sözcük; o yerde yoksa 0. */
const tarihBoyu = (k: readonly string[], i: number): number => (k[i + 3]?.startsWith("tarih") === true && [0, 1, 2].every((d) => RAKAM.test(k[i + d]!)) ? (k[i + 4] === "ve" ? 5 : 4) : 0);

/** Baştaki: `29/5/2025 tarihli ve 9903 sayılı`, `2012/3305 sayılı`, `509 Sıra No.lu`, `Kanun No: 7601`. */
function bastakiNumara(k: readonly string[]): (Numara & { sayili: boolean }) | null {
  if (k[0] === "kanun" && (k[1] === "no" || k[1] === "numarasi") && RAKAM.test(k[2] ?? "")) return { no: k[2]!, bas: 0, boy: 3, sayili: false };
  const bas = tarihBoyu(k, 0);
  let i = bas;
  while (i - bas < NUMARA_AZAMI && RAKAM.test(k[i] ?? "")) i++;
  if (i === bas) return null;
  const no = k.slice(bas, i).join(" ");
  if (k[i] === "sayili") return { no, bas: 0, boy: i + 1, sayili: true };
  if (k[i] === "sira" || k[i] === "seri") i++;
  if (!/^(?:no|nolu|numarali)$/u.test(k[i] ?? "")) return null;
  return { no, bas: 0, boy: i + (k[i + 1] === "lu" ? 2 : 1), sayili: false };
}
/** Sondaki, ayraçsız: `… Tebliği Sıra No: 509`, `… Karar Karar Sayısı: 6833`. Etiketsiz sayı numara sayılmaz. */
function sondakiNumara(k: readonly string[]): Numara | null {
  const n = geriyeNumara(k, k.length);
  if (n === null || !/^(?:no|nolu|numarasi|sayisi)$/u.test(k[n.bas - 1] ?? "")) return null;
  let bas = n.bas - 1;
  if (k[bas - 1] === "sira" || k[bas - 1] === "seri" || TUR_SOZU.test(k[bas - 2] ?? "")) bas--;
  return TUR_SOZU.test(k[bas - 1] ?? "") ? { no: n.no, bas, boy: k.length - bas } : null;
}
/** Kararın adının içindeki: `… Hakkında 32 sayılı Karar`, `… Hakkında 9903 sayılı Cumhurbaşkanı Kararı`. */
function aradakiNumara(k: readonly string[]): Numara | null {
  if (!/^karari?$/u.test(k.at(-1) ?? "")) return null;
  let son = k.length - 1;
  if (k[son - 1] === "cumhurbaskani") son--;
  else if (k[son - 1] === "kurulu" && k[son - 2] === "bakanlar") son -= 2;
  const n = /^(?:sayili|nolu|numarali)$/u.test(k[son - 1] ?? "") ? geriyeNumara(k, son - 1) : null;
  if (n === null || n.bas === 0) return null;
  const tarih = [5, 4].find((boy) => n.bas > boy && tarihBoyu(k, n.bas - boy) === boy) ?? 0;
  return { no: n.no, bas: n.bas - tarih, boy: son - n.bas + tarih };
}
/** Sondaki madde atfı kaç sözcük: `… Yönetmeliği m. 9`, `… Yönetmeliğinin 9 uncu maddesi`; yoksa 0. */
function maddeAtfi(k: readonly string[]): number {
  let i = k.length;
  while (i > 1 && /^(?:\d+|[a-z]|md|madde(?:si)?|[iu]?nc[iu]|fikra(?:si)?|bendi?)$/u.test(k[i - 1]!)) i--;
  const son = k.slice(i);
  return son.some((x) => /^(?:md?|madde(?:si)?)$/u.test(x)) && son.some((x) => RAKAM.test(x)) ? son.length : 0;
}

/** Adın başındaki kanun adının anahtarı: ilk kanun sözüne kadar, o sözün eki atılmış. `yer`: kanun sözünün sırası, yoksa -1. */
function bastakiKanun(k: readonly string[]): { yer: number; anahtar: string } {
  const yer = k.findIndex((x) => x.startsWith("kanun"));
  return { yer, anahtar: yer < 0 ? "" : [...k.slice(0, yer), "kanun"].join(" ") };
}
/** Bilinen kanunların adları (`bastakiKanun` anahtarıyla) → numaraları. */
const KANUN_NOLARI: ReadonlyMap<string, readonly string[]> = new Map(
  KANUN_ADLARI.flatMap(({ no, ad, digerAdlar = [], digerNolar = [] }) =>
    [ad, ...digerAdlar].flatMap((a): [string, string[]][] => {
      const k = katliHali(sozcukler(a));
      const { yer, anahtar } = bastakiKanun(k);
      return yer === k.length - 1 ? [[anahtar, [...(no === null ? [] : [no]), ...digerNolar]]] : [];
    }),
  ),
);
/** Önünde söz olan numara: `söz konusu 4857 sayılı Kanun`, `anılan 2547 sayılı Yükseköğretim Kanunu`. Adda iki numara varsa ya da sayı gazeteninse belgenin olduğu belli değildir. */
function aradakiKanunNosu(k: readonly string[]): string | null {
  const i = k.indexOf("sayili");
  if (i < 1 || i !== k.lastIndexOf("sayili") || !RAKAM.test(k[i - 1]!) || k[i - 2]?.startsWith("gazete") === true) return null;
  const ardi = k.slice(i + 1);
  return bastakiKanun(ardi).yer === ardi.length - 1 || YALIN_AD.test(ardi.join(" ").replace(TUR_SOZU, "$1$2")) ? k[i - 1]! : null;
}
const BILINEN_NOLAR: ReadonlySet<string> = new Set(KANUN_ADLARI.flatMap(({ no, digerNolar = [] }) => [...(no === null ? [] : [no]), ...digerNolar]));
const KANUN_KISALTMALARI: ReadonlySet<string> = new Set(KANUN_ADLARI.flatMap((g) => g.kisaltmalar.map(katla)));

/** Numarasıyla anılan tür: adın kendisinden, kısaltmasından (`375 sayılı KHK`) ya da `6362 sayılı SPK`dan. */
function numaraliTur(s: readonly string[], k: readonly string[], numarasiBasta: boolean): "kanun" | "khk" | "cbk" | null {
  const son = k.at(-1) ?? "";
  if (son.startsWith("kararname") && k.at(-2) === "cumhurbaskanligi") return "cbk"; // adında KHK da geçebilir
  const grup = mevzuatGrubu(s.join(" "));
  if (grup === "kanun" || grup === "khk" || grup === "cbk") return grup;
  if (son === "khk" || son === "cbk") return son;
  return numarasiBasta && (/^yasa(?:si)?$/u.test(son) || (k.length === 1 && (KANUN_KISALTMALARI.has(son) || /^[^aeiou\d]{2,6}$/u.test(son)))) ? "kanun" : null;
}

/**
 * Baştaki `N sayılı`, numaralı olmayan türdeki belgenin kendi numarası mı; değilse dayanak kanunun ya da anılan belgenindir (`no'lu` hep belgenindir). `k`, `temel`: numaradan sonrası.
 * Yıllı numara (`2012/3305`) kanunun olamaz. Tebliğin ve kararın numarası, bilinen bir kanunun numarasıysa ya da adda numarası bilinmeyen bir kanun anılıyorsa (`4734 sayılı Sentetik İhale Kanununa Göre … Tebliği`)
 * o kanunundur.
 */
function sayiliKendisinin(no: string, k: readonly string[], temel: string): boolean {
  const yilli = no.includes(" ");
  if (YALIN_AD.test(temel)) return yilli || /(?:teblig|karar|genelge)$/u.test(temel);
  if (ANILAN_BELGE.test(temel)) return false; // `32 sayılı Karara İlişkin Tebliğ`
  if (yilli) return true;
  if (!/ (?:teblig|karar)$/u.test(temel) || BILINEN_NOLAR.has(no)) return false;
  const { yer, anahtar } = bastakiKanun(k);
  return yer < 0 || KANUN_NOLARI.has(anahtar) || (RAKAM.test(k[0]!) && k[1] === "sayili"); // `12 sayılı 6183 sayılı Kanuna İlişkin … Tebliği`
}

/** `ham` küçük harflidir: başlıktan çıkan ad da öyledir. */
function coz(ham: string): Cozum {
  const anahtar = baslikAnahtari(ham);
  const ayrac = anahtar.indexOf(" (");
  const ayractaki = ayrac < 0 ? null : etiketsiz(anahtar.slice(ayrac));
  let s = (ayrac < 0 ? anahtar : anahtar.slice(0, ayrac)).split(" ").filter((x) => x !== "");
  let k = katliHali(s);
  const cikar = (n: Numara | null): void => {
    if (n === null) return;
    s = [...s.slice(0, n.bas), ...s.slice(n.bas + n.boy)];
    k = [...k.slice(0, n.bas), ...k.slice(n.bas + n.boy)];
  };
  const sayiliNo = SAYILI.exec(ayracsiz(ham))?.[1]; // anahtardan düşmüştür
  let bastaki = sayiliNo === undefined ? bastakiNumara(k) : { no: sayiliNo, bas: 0, boy: 0, sayili: true };
  // Gazete kanunun numarasını etiketsiz yazar: `7601 Sentetik Depolama Kanunu`. `2026 Yılı … Kanunu`ndaki sayı adın, `1965 tarihli …`deki tarihindir.
  if (bastaki === null && /^\d{3,5}$/u.test(k[0] ?? "") && k.length > 2 && !/^(?:yil|tarih|\d)/u.test(k[1]!) && numaraliTur(s, k, false) !== null) bastaki = { no: k[0]!, bas: 0, boy: 1, sayili: false };
  cikar(bastaki);
  const sondaki = sondakiNumara(k);
  cikar(sondaki);
  const aradaki = aradakiNumara(k);
  cikar(aradaki);
  const temel = k.join(" ").replace(TUR_SOZU, "$1$2");
  const anilan = bastakiKanun(k);

  // Kanunun, KHK'nin, CBK'nin numarası düzenlemenin kendisini gösterir.
  const boy = k.length - maddeAtfi(k);
  const tur = numaraliTur(s.slice(0, boy), k.slice(0, boy), bastaki !== null);
  if (tur !== null) {
    const kendiEtiketi = /\((?:kanun|kararname) (?:no|numarası|sayısı) ?:? ?(\d+) ?\)/u.exec(ham)?.[1]; // baştaki numara değiştirdiği kanununki olabilir
    // `5510 sayılı ve 506 sayılı Kanunlar`, `657 sayılı, 5434 sayılı …`: ikisi de belgenin değildir. Virgülsüz ikinci sayı adındır: `4500 sayılı 657 sayılı Kanunda Değişiklik … Kanun`.
    const sayilan = bastaki !== null && (/^(?:ve|ile|veya)$/u.test(k[0] ?? "") || (sayiliNo === undefined && RAKAM.test(k[0] ?? "")));
    // Baştaki numara gazetenin sayısı ya da adı anılan kanunun numarası olabilir: `5237 sayılı Türk Ceza Kanununun Yürürlük … Hakkında Kanun`.
    const gazetenin = k[0] === "resmi" && k[1]?.startsWith("gazete") === true;
    const anilanin = anilan.yer < boy - 1 && bastaki !== null && KANUN_NOLARI.get(anilan.anahtar)?.includes(bastaki.no) === true;
    const ilki = bastaki !== null && !gazetenin ? (anilanin ? null : bastaki.no) : aradakiKanunNosu(k.slice(0, boy));
    const adaylar = [kendiEtiketi, sayilan ? null : ilki, sondaki?.no, ayractaki?.replace(/ kanun$/u, "")]; // `(6362 sayılı Kanun)`
    const no = adaylar.map((x) => (x == null ? null : kanunNoNormallestir(x))).find((x) => x !== null) ?? null;
    return { ad: temel === "" || YALIN_AD.test(temel) ? null : { temel, sozler: s, nolar: [], anilan: no, yalin: false }, kimlik: no === null ? null : { tur, no } };
  }
  if (k.length === 2 && (k[0] === "khk" || k[0] === "cbk") && RAKAM.test(k[1]!)) return { ad: null, kimlik: { tur: k[0], no: k[1]! } }; // `KHK/375`

  const yalin = YALIN_AD.test(temel);
  const kendiNosu = bastaki !== null && (!bastaki.sayili || sayiliKendisinin(bastaki.no, k, temel)) ? bastaki.no : null;
  const nolar = [...new Set([kendiNosu, sondaki?.no, ayractaki, aradaki?.no].filter((x) => x != null))];
  if (temel === "" || (yalin && nolar.length === 0)) return { ad: null, kimlik: null };
  return { ad: { temel, sozler: s, nolar, anilan: bastaki === null || nolar.includes(bastaki.no) ? null : bastaki.no, yalin }, kimlik: null };
}

/** Abonelik satırları her kalemde yeniden çözülmesin diye tutulur; yalnız adın kendisine bağlıdır. */
const cozulenler = new Map<string, Cozum>();
const COZULEN_AZAMI = 5_000;
function adCoz(ham: string): Cozum {
  const bilinen = cozulenler.get(ham);
  if (bilinen !== undefined) return bilinen;
  if (cozulenler.size >= COZULEN_AZAMI) cozulenler.clear();
  const kucuk = trKucuk(ham);
  const c = cozulenler.get(kucuk) ?? coz(kucuk); // başlıktan çıkan ad küçük harflidir: aynı ad ikinci kez çözülmez
  cozulenler.set(ham, c).set(kucuk, c);
  return c;
}

const adlariCoz = (adlar: readonly string[]): Ad[] => adlar.map((a) => adCoz(a).ad).filter((a) => a !== null);
const numaralilar = KANUN_ADLARI.flatMap((k) => (k.no === null ? [] : [{ ...k, no: k.no }]));
/** Bilinen kanunların adları: gazete yalnız ad, abonelik yalnız numara yazabilir (ya da tersi). */
const BILINEN_ADLAR: ReadonlyMap<string, { ham: string[]; adlar: Ad[] }> = new Map(
  numaralilar.map(({ no, ad, digerAdlar = [], kisaltmalar }) => [no, { ham: [ad, ...digerAdlar], adlar: adlariCoz([ad, ...digerAdlar, ...kisaltmalar]) }]),
);
const ADIN_SAHIBI: ReadonlyMap<string, string> = new Map(numaralilar.flatMap(({ no }) => BILINEN_ADLAR.get(no)!.adlar.map((a): [string, string] => [a.temel, no])));

function kimlikKur(adres: string | null, hamAd: string | null): Kimlik {
  const temiz = temizle((hamAd ?? "").slice(0, BASLIK_AZAMI)); // aboneliğinki daha kısadır, olayınki başlıktan gelir
  const ad = temiz.trim() === "" ? null : temiz;
  const a = adres === null ? null : ayristir(adres);
  const adresten = a !== null && IZLENEN_TURLER.has(a.tur) ? { tur: a.tur as string, no: kanunNoNormallestir(a.parcalar.no!) } : null;
  const addan = ad === null ? null : adCoz(ad);
  const { tur, no } = (adresten?.no != null ? adresten : addan?.kimlik) ?? { tur: null, no: null };
  const bilinen = tur === "kanun" && no !== null ? BILINEN_ADLAR.get(no) : undefined;
  return { tur, no, ad, adlar: [...(addan?.ad == null ? [] : [addan.ad]), ...(bilinen?.adlar ?? [])] };
}

const kimliksiz = (k: Kimlik): boolean => k.no === null && k.adlar.length === 0;

const sonSoz = (a: Ad): string => a.temel.slice(a.temel.lastIndexOf(" ") + 1);

function adlariKarsilastir(x: Ad, y: Ad): "ad" | "belirsiz" | null {
  const ortakNo = x.nolar.some((n) => y.nolar.includes(n));
  if (x.temel === y.temel) {
    if (x.anilan !== null && y.anilan !== null && x.anilan !== y.anilan) return null;
    if (ortakNo || x.nolar.length + y.nolar.length === 0) return "ad";
    return x.nolar.length === 0 || y.nolar.length === 0 ? "belirsiz" : null;
  }
  // Gazete kararı çoğu kez yalnız numarasıyla anar. Karar sayısı tektir; tebliğin sıra numarası yalnız kendi dizisinde.
  if (!(x.yalin || y.yalin) || !ortakNo || sonSoz(x) !== sonSoz(y)) return null;
  return sonSoz(x) === "karar" ? "ad" : "belirsiz";
}

/** `no`, `ad`: aynı düzenleme (numarasından, adından). `belirsiz`: aynı olabilir. null: başka düzenleme. */
function karsilastir(a: Kimlik, b: Kimlik): "no" | "ad" | "belirsiz" | null {
  if (a.no !== null && b.no !== null) return a.tur === b.tur && a.no === b.no ? "no" : null;
  let belirsiz = false;
  for (const x of a.adlar) {
    for (const y of b.adlar) {
      const bag = adlariKarsilastir(x, y);
      if (bag === "ad") return "ad";
      belirsiz ||= bag === "belirsiz";
    }
  }
  if (belirsiz) return "belirsiz";
  // Kanunun bir yanda yalnız numarası, öbüründe yalnız adı var ve ad tablodaki adlarından biri değil.
  const [numarali, adli] = a.no !== null ? [a, b] : [b, a];
  if (numarali.tur !== "kanun" || numarali.no === null || adli.ad === null || mevzuatGrubu(adli.ad) !== "kanun") return null;
  const sahibi = ADIN_SAHIBI.get(adCoz(adli.ad).ad?.temel ?? "");
  if (sahibi !== undefined && ONCEKI_KANUNLAR.get(sahibi)?.no !== numarali.no) return null;
  const adlari = [...(numarali.ad === null ? [] : [numarali.ad]), ...(BILINEN_ADLAR.get(numarali.no)?.ham ?? [])];
  return adUyusmazligi(adli.ad, numarali.no, adlari) === null ? "belirsiz" : null;
}

// --- başlık -----------------------------------------------------------------------------------------------------------

const DEGISTIRME = /\s(?:değişiklik\s+yapıl|değiştiril|yürürlükten\s+kaldırıl)/gu;
/** Değişikliğin kendisi değişiyor: `… Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelikte Değişiklik …`. */
const DEGISIKLIK_ADI = /\sdeğişiklik\s+yapıl\S*\s+(?:dair|ilişkin|hakkında)\s+\S+$/u;
/** Tür sözü ya da kapanan ayraç, ardından `-de` ya da `-in`: `Kararında`, `Yönetmeliğin`, `(Sıra No: 509)nde`. Çoğul söz (`Kanunlarda`) uymaz: tek düzenleme değildir. */
const EKLI_AD = /(?:(kanun|yönetmeli|tebli|kararname|karar|tüzü|genelge|anayasa|esaslar|tarife|statü|program|ilkeler)([kğ]?)(s?[iıuü])?|\)\s*)(?:n?[dt][ea]|n?[iıuü]n)$/u;

/** Başlığın değiştirdiği ya da kaldırdığı tek düzenlemenin adı (`degisen`); tek düzenleme değilse adı null. Öyle bir başlık değilse kendi adı. */
function basliktakiAd(baslik: string): { ad: string | null; degisen: boolean } {
  const adlar = [...baslik.matchAll(DEGISTIRME)].map(({ index }) => {
    const once = baslik.slice(0, index).trimEnd();
    const m = EKLI_AD.exec(once);
    if (m === null) return null;
    const [, tur, harf = "", iyelik] = m;
    const soz = tur === undefined ? ")" : iyelik !== undefined ? `${tur}${harf}${iyelik}` : `${tur}${harf === "" ? "" : tur === "tebli" ? "ğ" : "k"}`;
    return `${once.slice(0, m.index)}${soz}`;
  });
  if (adlar.length === 0) return { ad: baslik, degisen: false };
  const son = adlar.at(-1)!;
  return { ad: son !== null && DEGISIKLIK_ADI.test(son) ? son : adlar[0]!, degisen: true };
}

/** @param okunmadi kalemin metni okunamadı. Adı tablomuzda olmayan kanun yalnız adıyla değişmişse numaraya abone olan bunu metinden öğrenir; metin yokken aynı kanun olabilir (`karsilastir`, `belirsiz`). */
function baslikKimligi(baslik: string, okunmadi: boolean): Kimlik {
  const kucuk = trKucuk(baslik).replace(/^[\s–—-]+/u, "");
  // Baştaki çıplak sayı ya kalemin numarasıdır (`7599 …`) ya da adın sözü (`2026 Yılı …`): ikisine de bakılır.
  const [ilk, ...oteki] = new Set([kucuk.replace(/^\d{1,5}\s+(?!\s*sayılı)/u, ""), kucuk]);
  const { ad, degisen } = basliktakiAd(ilk!);
  const k = kimlikKur(null, ad);
  return { ...k, ad: degisen && okunmadi ? k.ad : null, adlar: [...k.adlar, ...oteki.flatMap((b) => kimlikKur(null, basliktakiAd(b).ad).adlar)] };
}

type Soz = { soz: string; kat: string; kok: string };
/** Kök her sözcükte bütün ek tablosunu tarar: aynı sözcük ikinci kez taranmaz. */
const kokler = new Map<string, string>();
const KOK_AZAMI = 20_000;
function kokBul(soz: string): string {
  let kok = kokler.get(soz);
  if (kok === undefined) {
    if (kokler.size >= KOK_AZAMI) kokler.clear();
    kokler.set(soz, (kok = hafifKok(soz)));
  }
  return kok;
}
const cozumle = (sozler: readonly string[]): Soz[] => katliHali(sozler).map((kat, i) => ({ soz: sozler[i]!, kat, kok: kokBul(sozler[i]!) }));

/** Başlığın hangi sözcükleri uyuyor: j. basamak, j. sözcük. */
function maskele(baslik: readonly Soz[], uyar: (b: Soz) => boolean): bigint {
  let basamaklar = "0b0";
  for (let j = baslik.length - 1; j >= 0; j--) basamaklar += uyar(baslik[j]!) ? "1" : "0";
  return BigInt(basamaklar);
}
/** Aranan sözcükler (`maskeler`) başlıkta sırayla, aralarında en çok `aralik` sözcükle geçiyor. Bir adım başlığın bütün yerlerine birden bakar: süre tutan yerlerin sayısıyla artmaz. */
function sirayla(maskeler: readonly bigint[], aralik: number): boolean {
  let yerler = 0n;
  for (const [i, maske] of maskeler.entries()) {
    let sonrasi = 0n;
    for (let d = 1; d <= aralik + 1; d++) sonrasi |= yerler << BigInt(d);
    yerler = i === 0 ? maske : sonrasi & maske;
    if (yerler === 0n) return false;
  }
  return maskeler.length > 0;
}

/** Kök ya da baş ortaklığı ancak bu boydaki sözcükte aranır: `iş` ↔ `işleri`, `işletme` değil. */
const KOKLENEN_ENAZ = 4;

/**
 * Bir başlığın bütün satırlarla karşılaştırılan yanı; olay başına bir kez kurulur. `ayracsizi`: ayraç içleri atılmış sözcükler (`Ad.temel`de de yokturlar). `numaralar`: numarasıyla andığı kanun, KHK ve CBK'ler,
 * `kanun/4760`. `maskeler`: sorulmuş sözcüğün `sozler` ve `ayracsizi`ndeki yerleri.
 */
type Baslik = { sozler: readonly Soz[]; ayracsizi: readonly Soz[]; numaralar: ReadonlySet<string>; maskeler: Map<string, readonly [bigint, bigint]> };
const baslikCoz = (baslik: string): Baslik => {
  const sozler = cozumle(sozcukler(baslik));
  return { sozler, ayracsizi: cozumle(sozcukler(ayracsiz(baslik))), numaralar: baslikNumaralari(sozler), maskeler: new Map() };
};

/** `4760 Sayılı … Kanununa Ekli`. Türü `sayılı`dan sonraki ilk tür sözü söyler. */
function baslikNumaralari(baslik: readonly Soz[]): ReadonlySet<string> {
  const numaralar = new Set<string>();
  let tur: string | null = null; // sondan başa: i'den sonraki ilk tür sözünün türü
  for (let i = baslik.length - 1; i > 0; i--) {
    const { kat } = baslik[i]!;
    if (kat === "sayili" && tur !== null && RAKAM.test(baslik[i - 1]!.kat)) numaralar.add(`${tur}/${baslik[i - 1]!.kat}`);
    if (/^(?:kanun|kararname|karar|yonetmeli|teblig)/u.test(kat)) {
      tur = kat.startsWith("kararname") && baslik[i - 1]!.kat === "cumhurbaskanligi" ? "cbk" : !kat.startsWith("kanun") ? null : baslik[i + 1]?.kat === "hukmunde" ? "khk" : "kanun";
    }
  }
  return numaralar;
}
const numarasiGeciyorMu = ({ tur, no }: Kimlik, baslik: Baslik): boolean => baslik.numaralar.has(`${tur}/${no}`);

/** İzlenen ad (numarası varsa numarası da) başlıkta geçiyor. Yalnız son sözcük, tür sözü, ek alır. */
function adGeciyorMu({ temel, sozler, nolar }: Ad, baslik: Baslik): boolean {
  const a = temel.split(" ");
  if (a.length < 2) return false;
  const maskeler: (readonly [bigint, bigint])[] = [];
  for (const [i, kat] of a.entries()) {
    const kok = i < a.length - 1 && kat.length >= KOKLENEN_ENAZ ? kokBul(sozler[i]!) : null;
    const anahtar = `${kat} ${kok ?? ""}`;
    let maske = baslik.maskeler.get(anahtar);
    if (maske === undefined) {
      const uyar = (b: Soz): boolean => kat === b.kat || (kat.length >= KOKLENEN_ENAZ && (b.kat.startsWith(kat) || kok === b.kok));
      baslik.maskeler.set(anahtar, (maske = [maskele(baslik.sozler, uyar), maskele(baslik.ayracsizi, uyar)]));
    }
    if (maske[0] === 0n) return false; // çoğu ad burada elenir: sözcüğü başlıkta hiç yoktur
    maskeler.push(maske);
  }
  if (!([1, 0] as const).some((hangi) => sirayla(maskeler.map((m) => m[hangi]), 0))) return false;
  return nolar.length === 0 || nolar.some((n) => sirayla(n.split(" ").map((x) => maskele(baslik.sozler, (b) => b.kat === x)), 0));
}

/** Konu sözcüklerinin arasına girebilecek sözcük: `kişisel veri` ↔ `Kişisel Sağlık Verileri`. */
const KONU_ARALIGI = 2;
/** Düzenleme türü ve başlıkların değişmez sözleri: tek başlarına her başlığı tutarlar. */
const DOLGU = /^(?:kanun|yonetmeli|teblig|kararname|karar(?:i|lar|lari)?$|(?:ic)?tuzu|genelge|yonerge|mevzuat|duzenleme|degisikli|yapil|hakkinda|dair|iliskin|yururlu|kaldiril|uygula|usul(?:u|ler|leri)?$|esas|sayili|madde|resmi$|gazete|bazi$|ve$|ile$|veya$|hukmunde)/u;
/** Konunun sözcükleri (ayraç içi sayılmaz: `yapay zekâ (AI)`); bir konu olmayacak kadar genelse null (`veri` her on başlıktan birinde geçer). */
function konuCoz(konu: string): Soz[] | null {
  const s = cozumle(sozcukler(ayracsiz(temizle(konu.slice(0, SOZ_AZAMI)))));
  return s.some(({ kat }) => !DOLGU.test(kat)) && (s.length >= 2 || s[0]!.soz.length >= 6) ? s : null;
}
/** `veri` ↔ `verilerin`, `kartı` ↔ `kartları`, `reklam` ↔ `reklamcılık`, `kiralama` ↔ `kiralanması`; Türkçe harfsiz yazılmış konu da tutar. */
const konuGeciyorMu = (konu: readonly Soz[], baslik: readonly Soz[]): boolean =>
  sirayla(
    konu.map((a) => {
      const govde = a.kat.replace(/(?:m[ae]k?|[iu]m)$/u, "");
      return maskele(
        baslik,
        (b) => a.kok === b.kok || a.kat === b.kat || (a.kat.length >= KOKLENEN_ENAZ && b.kat.startsWith(a.kat)) || (govde.length > KOKLENEN_ENAZ && !DOLGU.test(b.kat) && b.kat.startsWith(govde)),
      );
    }),
    KONU_ARALIGI,
  );

const KURUL_SOZU = /^kuru[lm]/u;
/** Kurulun adının sözcükleri: tanınan kurulda resmî adınınkiler. Tek sözcük (`Kurul`) kurulu ayırt etmez: null. */
function kurulCoz(kurul: string): Soz[] | null {
  const yazilan = temizle(kurul.slice(0, SOZ_AZAMI));
  const s = cozumle(sozcukler(ayracsiz(kurulTani(yazilan)?.ad ?? yazilan)));
  return s.length >= 2 ? s : null;
}
/** Başlık kurulu ekli (`Kurulunun`) ya da kurumuyla (`Kurumundan`) anabilir. */
const kurulGeciyorMu = (kurul: readonly Soz[], baslik: readonly Soz[]): boolean =>
  sirayla(
    kurul.map(({ kat }, i) => maskele(baslik, (b) => kat === b.kat || (KURUL_SOZU.test(kat) && KURUL_SOZU.test(b.kat)) || (i === kurul.length - 1 && b.kat.startsWith(kat)))),
    0,
  );

// --- aboneliğe eklenen satırlar ---------------------------------------------------------------------------------------

const yalin = (s: string): string => trKucuk(s).replace(/\s+/gu, " ").trim();
/** Kanunda numara yeter: adı kapı sonradan yazınca satır yeni olmaz. Kanun dışında gazeteyi ad tutar: düzeltilen ad yeni satırdır. */
const takipAnahtari = ({ adres, ad }: SunucuAboneligi["takip"][number]): string =>
  adres === undefined ? `ad:${yalin(ad ?? "")}` : adres.startsWith("tr://kanun/") ? `adres:${adres}` : `adres:${adres} ${yalin(ad ?? "")}`;
const konuAnahtari = (konu: string): string => `konu:${yalin(konu)}`;
const kurulAnahtari = (kurul: string): string => `kurul:${yalin(kurul)}`;
const anahtarlar = (a: SunucuAboneligi): string[] => [...a.takip.map(takipAnahtari), ...a.konular.map(konuAnahtari), ...a.kurullar.map(kurulAnahtari)];

/**
 * `onceki` abonelikte olmayıp `simdiki`nde olan satırların anahtarları; ilk abonelikte (`onceki` null) hepsi. Satırın yeri değişince yeni olmaz. Eklemenin 30 günlük taraması bunu `esles`e verir ve çıkan eşleşmeleri
 * `haberleriKur`a `abonelikten_once: true` ile geçirir.
 */
export function yeniSatirlar(onceki: SunucuAboneligi | null, simdiki: SunucuAboneligi): ReadonlySet<string> {
  const eski = new Set(onceki === null ? [] : anahtarlar(onceki));
  return new Set(anahtarlar(simdiki).filter((k) => !eski.has(k)));
}

// --- eşleştirme -------------------------------------------------------------------------------------------------------

/** Bir satırın bir kayıtla ilişkisi. `eksik`: kaydın maddeleri bütünüyle okunamadı. */
type Isabet = { tur: SatirTuru; maddeler: string[]; eksik: boolean; etkilenen: number | null };

/** `no`: karşılaştırılacak numara; ek cetvelde null. `tr://` adresi harfi katlanmış yazar (`8/Ç` maddesinin adresi `m8-c`dir), karşılaştırma da öyle yapılır. */
type OkunanMadde = { yazim: string; no: MaddeNo | null };
const katli = (m: MaddeNo): MaddeNo => ({ ...m, harf: katla(m.harf) });
const maddeleriOku = (maddeler: readonly string[] | null): OkunanMadde[] =>
  (maddeler ?? []).flatMap((m): OkunanMadde[] => {
    if (m === EK_CETVEL) return [{ yazim: m, no: null }];
    const no = maddeNoCoz(m);
    return no === null ? [] : [{ yazim: maddeNoYaz(no), no: katli(no) }];
  });
/** Okunabilen maddeler. Çözücünün tanımadığı numara (`8 ila 10`) hangi madde olduğunu söylemez; habere de yazılmaz. */
export const okunanMaddeler = (maddeler: readonly string[] | null): string[] => maddeleriOku(maddeler).map((m) => m.yazim);

/** Bir kaydın değiştirdiği. `eksik`: maddelerinin hepsi okunamadı. */
type Degisen = { butunuyle: boolean; maddeler: readonly OkunanMadde[]; eksik: boolean };
const degiseni = ({ maddeler, butunuyle }: Pick<Etkilenen, "maddeler" | "butunuyle">): Degisen => {
  const okunan = maddeleriOku(maddeler);
  return { butunuyle, maddeler: okunan, eksik: okunan.length === 0 || okunan.length < maddeler!.length };
};
/** Başlık değişen düzenlemeyi söyler, maddesini söylemez. */
const BASLIKTAN = degiseni({ maddeler: null, butunuyle: false });

/** Değişen düzenleme izlenen düzenlemedir. `madde`: izlenen madde, harfi katlı. */
function degisenIsabeti(bag: "no" | "ad", madde: MaddeNo | null, { butunuyle, maddeler, eksik }: Degisen, etkilenen: number | null): Isabet {
  if (butunuyle) return { tur: "butunuyle", maddeler: [], eksik: false, etkilenen };
  const ayni = madde === null ? [] : maddeler.filter(({ no }) => no !== null && maddeNoAyni(no, madde));
  if (ayni.length > 0) return { tur: "madde", maddeler: ayni.map((m) => m.yazim), eksik: false, etkilenen };
  const tur = madde !== null ? (eksik ? "madde_belirsiz" : "baska_madde") : bag === "ad" ? "ad" : eksik ? "madde_belirsiz" : "kanun";
  return { tur, maddeler: maddeler.map((m) => m.yazim), eksik, etkilenen };
}

const izleneni = ({ adres, ad = "" }: SunucuAboneligi["takip"][number]): string =>
  adres ?? ad.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, IZLENEN_AZAMI).replace(/[\ud800-\udbff]$/, "");

/** En güçlü ilişki kazanır; aynı satırın kayıtları birleşir. */
function birlestir(takip: number, izlenen: string, isabetler: readonly Isabet[]): EslesmeSatiri {
  const tur = SATIR_TURLERI.find((t) => isabetler.some((i) => i.tur === t))!;
  const ayni = isabetler.filter((i) => i.tur === tur);
  // Maddesi anlaşılamayan kaydın yanında anlaşılanlar da varsa ikisi de görünür.
  const maddeler = new Set((tur === "madde_belirsiz" ? isabetler : ayni).flatMap((i) => i.maddeler));
  const yaz = maddeler.size > 0 && !(tur === "ad" && ayni.some((i) => i.eksik));
  return { takip, izlenen, tur, maddeler: yaz ? [...maddeler] : null, etkilenen: ayni.flatMap((i) => (i.etkilenen === null ? [] : [i.etkilenen])) };
}

const metniEksik = (olay: Olay): boolean => olay.bilinmeyenler.some((b) => b === "metin" || b === "duzenleme");

/** @param yeni verilirse (`yeniSatirlar`) yalnız o satırlara bakılır; `satirlar[].takip` yine bütün aboneliğin sırasıdır. */
export function esles(olay: Olay, a: SunucuAboneligi, yeni?: ReadonlySet<string>): Eslesme | null {
  const bakilir = (anahtar: string): boolean => yeni === undefined || yeni.has(anahtar);
  const eslesenler = new Set<string>();
  const baslik = temizle(olay.rg.baslik.slice(0, BASLIK_AZAMI));
  const basligi = baslikKimligi(baslik, metniEksik(olay));
  const cozulmus = baslikCoz(baslik);
  const etkilenenler = olay.etkilenenler.map((e) => ({ dayanak: e.iliski === "dayanak", degisen: degiseni(e), kimlik: kimlikKur(e.adres, e.ad) }));
  const kendisi = olay.degistiren;

  const satirlar = a.takip.flatMap((satir, sira): EslesmeSatiri[] => {
    if (!bakilir(takipAnahtari(satir))) return [];
    const { adres, ad } = satir;
    const izlenen = kimlikKur(adres ?? null, ad ?? null);
    const parcalar = adres === undefined ? undefined : ayristir(adres)?.parcalar;
    const maddesi = parcalar === undefined ? null : maddeNoCoz(adresMaddesi(parcalar));
    const madde = maddesi === null ? null : katli(maddesi);
    const isabetler: Isabet[] = [];
    const olabilir = (etkilenen: number | null): Isabet => ({ tur: "konu", maddeler: [], eksik: true, etkilenen });

    etkilenenler.forEach(({ dayanak, degisen, kimlik }, i) => {
      const bag = karsilastir(izlenen, kimlik);
      if (bag === null) return;
      if (bag === "belirsiz") isabetler.push(olabilir(i));
      else if (dayanak) isabetler.push({ tur: "dayanak", maddeler: [], eksik: false, etkilenen: i });
      else isabetler.push(degisenIsabeti(bag, madde, degisen, i));
    });
    if (kendisi !== null && kendisi.tur === izlenen.tur && izlenen.no !== null && kanunNoNormallestir(kendisi.no) === izlenen.no) {
      isabetler.push({ tur: "kanun", maddeler: [], eksik: false, etkilenen: null });
    }
    // Başlık maddeyi söylemez: metinden okunmuş değişiklik varsa ona bakılmaz.
    if (!isabetler.some((i) => i.tur !== "dayanak" && i.tur !== "konu")) {
      const bag = karsilastir(izlenen, basligi);
      if (bag === "belirsiz") isabetler.push(olabilir(null));
      else if (bag !== null) isabetler.push(degisenIsabeti(bag, madde, BASLIKTAN, null));
    }
    // Metin okunmuş olsa da: üretici izlenen düzenlemeyi görmemiş ya da başka adla yazmış olabilir.
    if (isabetler.length === 0 && (numarasiGeciyorMu(izlenen, cozulmus) || izlenen.adlar.some((x) => adGeciyorMu(x, cozulmus)))) isabetler.push(olabilir(null));
    if (isabetler.length === 0) return [];
    eslesenler.add(takipAnahtari(satir));
    return [birlestir(sira, izleneni(satir), isabetler)];
  });

  /** Kaç söz tutarsa tutsun tek satırdır. */
  const sozler = (tur: "kurul" | "konu", tutanlar: string[]): void => {
    const k = tutanlar.map(tur === "kurul" ? kurulAnahtari : konuAnahtari).filter(bakilir);
    if (k.length > 0) satirlar.push({ takip: null, tur, maddeler: null, etkilenen: [] });
    k.forEach((x) => eslesenler.add(x));
  };
  if (olay.tur === "kurul_karari") sozler("kurul", a.kurullar.filter((k) => kurulGeciyorMu(kurulCoz(k) ?? [], cozulmus.sozler)));
  sozler("konu", a.konular.filter((k) => konuGeciyorMu(konuCoz(k) ?? [], cozulmus.sozler)));

  if (satirlar.length === 0) return null;
  return { kesinlik: satirlar.some((s) => KESIN_TURLER.has(s.tur)) ? "kesin" : "olasi", satirlar, ...(yeni !== undefined && { yeniler: [...eslesenler].sort() }) };
}

/** Olayın hangi düzenlemeye değdiği (bütünüyle) okunamadı mı. `esles` null döndüyse bu olay haftalık «okunamayanlar» haberine yazılır: sessizce düşmez. */
export function okunamadiMi(olay: Olay): boolean {
  const degisen = olay.etkilenenler.some((e) => e.iliski === "degisen");
  return metniEksik(olay) || olay.etkilenenler.some((e) => kimliksiz(kimlikKur(e.adres, e.ad))) || (!degisen && (olay.tur === "kanun_degisikligi" || olay.tur === "aym_iptal"));
}

// --- abonelik denetimi ------------------------------------------------------------------------------------------------

/** Çağıran, adı kapıdan alıp yeniden deneyebilsin diye sabittir. */
export const AD_GEREKLI = "kanun dışı düzenlemede ad gerekli: Resmî Gazete numara değil ad yazar";

/** `satir`: hatanın yeri (`takip[2].adres`, `konular[0]`). Değerin kendisi yazılmaz: yanlışlıkla yollanan dosya yolu yanıtta ve kayıtta yinelenmesin. */
export type AbonelikHatasi = { satir: string; neden: string };
/** `uyarilar`: kabul edilen ama projenin doğrulaması gereken satırlar. */
export type AbonelikDenetimi = { gecerli: boolean; hatalar: AbonelikHatasi[]; uyarilar: AbonelikHatasi[] };

const nesneMi = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const sozMu = (x: unknown, azami: number): x is string => typeof x === "string" && x.trim() !== "" && x.length <= azami;

function adresHatasi(adres: unknown): string | null {
  const a = typeof adres === "string" && adres.length <= ADRES_AZAMI ? ayristir(adres) : null;
  if (a === null) return "adres tanınmadı: `tr://kanun/6698` ya da `tr://kanun/6698/m9` biçiminde olmalı";
  if (a.tur === "mulga") return "yürürlükten kaldırılmış düzenleme izlenmez";
  if (!IZLENEN_TURLER.has(a.tur)) return "yalnız kanun, KHK, Cumhurbaşkanlığı kararnamesi, yönetmelik ve tebliğ izlenir";
  if (kanunNoNormallestir(a.parcalar.no!) === null) return "düzenleme numarası geçersiz";
  const madde = adresMaddesi(a.parcalar);
  return madde !== undefined && maddeNoCoz(madde) === null ? "madde numarası geçersiz" : null;
}

/** Resmî ad çoğu kez düzenlemenin türüyle biter; sonunda ayraç olabilir (`(Sıra No: 509)`). */
const TURLE_BITEN = /(?:^|\s)(?:kanunu?|yönetmeli(?:k|ği)|tebliği?|kararname(?:si)?|kararı?|(?:iç)?tüzü(?:k|ğü)|genelge(?:si)?|anayasa(?:sı)?|esasları?|tarife(?:si)?|statü(?:sü)?|programı?|ilkeleri?)\s*$/u;
const KURUL_ADI_SONU = /(?:^| )(?:kuru[lm]u?|komisyonu?|bakanli(?:k|gi)|banka(?:si)?)$/u;

/** Adresi yazılmamış kanunun numarası; kanun değilse null, numarası bilinmiyorsa "". */
function adresIstenenKanun(ad: string): string | null {
  const k = kimlikKur(null, ad);
  if (k.tur !== null) return k.tur === "kanun" ? k.no : null;
  return ADIN_SAHIBI.get(k.adlar[0]?.temel ?? "") ?? (mevzuatGrubu(k.ad ?? "") === "kanun" ? "" : null);
}

const KENDINI_TUTMAYAN = "bu satır hiçbir Resmî Gazete başlığıyla eşleşmez: resmî adı ya da daha belirli bir söz yazılmalı";
/** Tek satıra yazılmış birkaç konu ya da kurul bir bütün olarak aranır ve çoğu kez hiçbir başlıkta geçmez. Baştaki ve sondaki ayraç sayılmaz; virgül de sayılmaz: resmî adlarda geçer. */
const birkacSozMu = (s: string): boolean => /[;\n]/u.test(s.replace(/^[;\s]+/u, "").trimEnd().replace(/;$/u, ""));
const AYRI_YAZIN = "bir satırda tek söz olmalı: `;` ile ya da alt alta yazılanların her birini listenin ayrı öğesi yapın";
const basligiKur = (baslik: string): Baslik => baslikCoz(temizle(baslik));

function adHatasi(ad: string): string | null {
  const izlenen = kimlikKur(null, ad);
  if (kimliksiz(izlenen)) return "ad düzenlemeyi ayırt etmiyor: resmî adı bütünüyle yazılmalı";
  const sade = trKucuk(ayracsiz(izlenen.ad!)).trim();
  if (maddeAtfi(katliHali(sozcukler(sade))) > 0) return "ad maddeyle bitmemeli: madde adrese yazılır (`tr://…/m9`)";
  if (!TURLE_BITEN.test(sade) && TUR_SOZU.test(katla(sade))) return "ad Türkçe harflerle yazılmalı: Resmî Gazete başlığı öyle yazar";
  // Yukarıdakilerin gözden kaçırdığı: hiçbir başlıkla eşleşemeyen satır izleniyor sanılmasın. Ad, değiştirildiği başlıkta (`…de Değişiklik Yapılmasına Dair Karar`) aranır.
  const ekli = `${trKucuk(izlenen.ad!).trimEnd()}de değişiklik yapılmasına dair karar`;
  if (karsilastir(izlenen, kimlikKur(null, basliktakiAd(ekli).ad)) !== null || izlenen.adlar.some((x) => adGeciyorMu(x, basligiKur(ekli)))) return null;
  return KENDINI_TUTMAYAN;
}
const TANINMAYAN_TUR = "adın son sözü bildiğimiz bir düzenleme türü değil: resmî adı bütünüyle yazdığınızı doğrulayın. Başlıkta değiştiği bu adla yazsa da çoğu kez yalnız olası haber gider";

const LISTEDE_YOK = "Bu ad listemizde yok. Kurul satırı yalnız kurul kararını yakalar; tebliğ ve yönetmelik için `takip` ya da `konular` yazın.";
/** @returns kurul adının hatası ve uyarısı; ikisi birden dolmaz. */
function kurulDenetle(kurul: string): { hata?: string; uyari?: string } {
  const temiz = temizle(kurul);
  const taninan = kurulTani(temiz);
  if (taninan?.resmi === true) return {};
  const benzer = taninan === null ? benzerKurul(temiz) : { ad: taninan.ad, fazlasiVar: false };
  const kurulMu = kurulCoz(kurul) !== null && KURUL_ADI_SONU.test(katla(ayracsiz(temiz)).trim());
  // Bilinen adın bütün sözlerini taşıyıp fazlası olan ad başka bir kurulun olabilir: `Yükseköğretim Kalite Kurulu`.
  if (benzer !== null && !(benzer.fazlasiVar && kurulMu)) return { hata: `kurulun resmî adı değil; en yakını: «${benzer.ad}»` };
  if (!kurulMu) return { hata: "kurulun açık adı gerekli: `… Kurulu`, `… Kurumu`, `… Komisyonu`, `… Bakanlığı` ya da `… Bankası`" };
  if (!kurulGeciyorMu(kurulCoz(kurul)!, basligiKur(`${ayracsiz(kurul).trim()}nun 1/1/2027 Tarihli ve 1 Sayılı Kararı`).sozler)) return { hata: KENDINI_TUTMAYAN };
  return { uyari: benzer === null ? LISTEDE_YOK : `${LISTEDE_YOK} Listedeki benzeri: «${benzer.ad}»; onu izlemek istiyorsanız öyle yazın.` };
}

/**
 * Sunucuya gelen aboneliğin denetimi. Eşleşmeye hiç giremeyecek satır da hatadır: kabul edilseydi izleniyor sanılırdı. Tanınmayan alan (`yerler`, `neden` dahil) reddedilir.
 * @returns `gecerli` yalnız `hatalar` boşsa true; o zaman belge `SunucuAboneligi`dir. `uyarilar` geçerliliği değiştirmez.
 */
export function aboneligiDenetle(a: unknown): AbonelikDenetimi {
  const uyarilar: AbonelikHatasi[] = [];
  const hatalar: AbonelikHatasi[] = [];
  const hata = (satir: string, neden: string): void => void hatalar.push({ satir, neden });
  const tanimsiz = (o: Record<string, unknown>, alanlar: readonly string[], yer: string): void => {
    for (const k of Object.keys(o)) if (!alanlar.includes(k)) hata(`${yer}${k.length > 40 ? `${k.slice(0, 40)}…` : k}`, "tanınmayan alan: sunucuya yalnız adres, ad, konu ve kurul yollanır");
  };
  const liste = (ad: string, azami: number): unknown[] => {
    const l = (a as Record<string, unknown>)[ad];
    if (!Array.isArray(l)) hata(ad, "liste gerekli (boş olabilir)");
    else if (l.length > azami) hata(ad, `en çok ${azami} satır olabilir`);
    else return l;
    return [];
  };

  if (!nesneMi(a)) return { gecerli: false, hatalar: [{ satir: "abonelik", neden: "nesne gerekli" }], uyarilar };
  tanimsiz(a, ["surum", "proje", "takip", "konular", "kurullar"], "");
  if (a.surum !== 1) hata("surum", "1 olmalı");
  if (!sozMu(a.proje, PROJE_AZAMI)) hata("proje", `proje adı gerekli (en çok ${PROJE_AZAMI} karakter)`);

  const takip = liste("takip", TAKIP_AZAMI);
  // Sınırı aşan belgede hiçbir ad çözülmez.
  const boylar = takip.map((s) => (nesneMi(s) && typeof s.ad === "string" ? s.ad.length : 0));
  const uzunlar = boylar.flatMap((boy, i) => (boy > AD_AZAMI ? [i] : []));
  const toplamAsti = boylar.reduce((x, y) => x + y, 0) > AD_TOPLAM_AZAMI;
  uzunlar.forEach((i) => hata(`takip[${i}].ad`, `ad en çok ${AD_AZAMI} karakter olabilir`));
  if (toplamAsti) hata("takip", "adların toplamı en çok 100.000 karakter olabilir: aboneliği bölün ya da kanunları yalnız adresiyle yazın");
  (uzunlar.length > 0 || toplamAsti ? [] : takip).forEach((s, i) => {
    const yer = `takip[${i}]`;
    if (!nesneMi(s)) return hata(yer, "nesne gerekli");
    tanimsiz(s, ["adres", "ad"], `${yer}.`);
    const { adres, ad } = s;
    if (adres === undefined && ad === undefined) return hata(yer, "adres ya da ad gerekli");
    const adresSorunu = adres === undefined ? null : adresHatasi(adres);
    if (adresSorunu !== null) hata(`${yer}.adres`, adresSorunu);
    if (ad === undefined) {
      if (adresSorunu === null && !(adres as string).startsWith("tr://kanun/")) hata(`${yer}.ad`, AD_GEREKLI);
      return;
    }
    if (!sozMu(ad, AD_AZAMI)) return hata(`${yer}.ad`, "ad boş olmayan bir metin olmalı");
    const kanun = adres === undefined ? adresIstenenKanun(ad) : null;
    if (kanun !== null) return hata(`${yer}.adres`, kanun === "" ? "bu kanunun numarası bilinmiyor: `tr://kanun/<numara>` adresi gerekli" : `kanun adıyla değil adresiyle izlenir: \`tr://kanun/${kanun}\``);
    if (typeof adres === "string" && adres.startsWith("tr://kanun/")) return; // numara yeter
    const adSorunu = adHatasi(ad);
    if (adSorunu !== null) hata(`${yer}.ad`, adSorunu);
    else if (!TURLE_BITEN.test(trKucuk(ayracsiz(temizle(ad))))) uyarilar.push({ satir: `${yer}.ad`, neden: TANINMAYAN_TUR });
  });
  liste("konular", LISTE_AZAMI).forEach((k, i) => {
    if (sozMu(k, SOZ_AZAMI) && birkacSozMu(k)) return hata(`konular[${i}]`, AYRI_YAZIN);
    if (!sozMu(k, SOZ_AZAMI) || konuCoz(k) === null) hata(`konular[${i}]`, `konu en az iki sözcük ya da 6 harf olmalı (en çok ${SOZ_AZAMI} karakter), yalnız tür ve dolgu sözünden (\`yönetmelik\`, \`hakkında\`) oluşmamalı`);
    else if (!konuGeciyorMu(konuCoz(k)!, basligiKur(`${ayracsiz(k)} Hakkında Yönetmelik`).sozler)) hata(`konular[${i}]`, KENDINI_TUTMAYAN);
  });
  liste("kurullar", LISTE_AZAMI).forEach((k, i) => {
    const yer = `kurullar[${i}]`;
    if (!sozMu(k, SOZ_AZAMI)) return hata(yer, `kurulun açık adı gerekli (en çok ${SOZ_AZAMI} karakter)`);
    if (birkacSozMu(k)) return hata(yer, AYRI_YAZIN);
    const { hata: neden, uyari } = kurulDenetle(k);
    if (neden !== undefined) hata(yer, neden);
    if (uyari !== undefined) uyarilar.push({ satir: yer, neden: uyari });
  });
  if (hatalar.length === 0 && [a.takip, a.konular, a.kurullar].every((l) => (l as unknown[]).length === 0)) hata("takip", "abonelik boş: izlenecek satır, konu ya da kurul yok");
  return { gecerli: hatalar.length === 0, hatalar, uyarilar };
}
