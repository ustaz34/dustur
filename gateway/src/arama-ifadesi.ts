// Kaynağa giden arama ifadesi (saf modül: ağ, saat ve bağlama yok).
//
// NEDEN. Canlı ölçüm (22 Aralık 2026): Bedesten içtihat ve AYM aramasında düz sözcükler VEYA ile bağlanır, `+` zorunlu kılar, `"…"` tam ifadedir; `-` yalnız Bedesten'de dışlar (AYM yok sayar: `federasyon.ts`
// ona göndermez). Bedesten sonuçları ilgiye göre değil karar tarihine göre sıralar: `itirazın iptali` 4,5 milyon ilgisiz karar, `"itirazın iptali"` 234.564 isabetli karar döndürür. Bu yüzden içtihatta her terim
// zorunlu kılınır (`zorunlu`); 2–5 sözcüklü konuda önce tam ifadesi denenir (`konuIfadeleri`). Mevzuat adı araması her sözcüğü zaten zorunlu tutar (`İskan Kanunu` = `+İskan +Kanunu` = 274), `-` orada da dışlar (`İskan Kanunu -yönetmelik` 46) ve belge metnine de bakılır:
// `+` eklenmez, yalnız yazım temizlenir (`temizle`).
//
// OKUMA KURALLARI
// - Terim: tırnaklı ifade ya da harf/rakam dizisi. Öbek: boşluksuz yazılmış tırnaksız terimler (`kira/tahliye`).
// - `+`/`-` önceki sözcüğe yapışık değilken işleçtir: `kira-tahliye` ve `Madde 5-(1)` dışlama değildir, `"işe iade"-sendika` dışlar. Terimden boşlukla ayrılan işaret noktalamadır (`kira - tahliye`). İkisi
//   birlikte yazılmışsa (`-+a`) dışlama geçerlidir. İşaretin hemen ardındaki tek tırnak çifti tam ifadedir (`-'işe iade'`).
// - DIŞLAMA YİTMEZ, TERSİNE DÖNMEZ. Dışlanan öbek tek ifadedir: `-alt-kira` → `-"alt kira"` (`-alt +kira` dışlananı zorunlu tutardı); yalnız `/` ile ayrılan sözcükler ayrı ayrı dışlanır (`-tahliye/temerrüt`).
//   Neyi kapsadığı okunamayan dışlama `GirdiHatasi`dir (`dislamaOkunamiyor`): sessiz yanlış sonuç açık hatadan kötüdür. SINIR: tümü büyük harfli metinde `NOT` sözcük sayılır (`KİRA NOT TAHLİYE` →
//   `+KİRA +NOT +TAHLİYE`), işleç olduğu yazımdan anlaşılmaz.
// - Noktalamanın böldüğü öbekte üç şey tek terim kalır: yıl/sıra numarası (`2021/6946` → `"2021 6946"`), noktalı kısaltma (`T.C.K.` → `TCK`) ve tireyle bağlı tek harf (`e-ticaret` → `"e ticaret"`;
//   tek harf atılsaydı arama `ticaret`e genişlerdi). `temizle`de işaretsiz `e-ticaret` tırnaksız `e ticaret` olur: tam ifade, «Elektronik Ticaret» başlıklarını elerdi.
// - Tırnak içinde yalnız noktalama ve ek atılır; durak sözcük ve tek harf kalır (sıra bozulmasın).
//
// KAYNAĞIN YAZIMI (`kaynakYazimlari`; ölçüldü). Bedesten harf, rakam ve üç işaret dışındaki karakteri «Sadece harf ve rakam içeren aramalar yapılabilir» diye reddeder; içtihatta şapkalı harfi (`kâğıt`) ve Türkçe dışı Latin
// harfini de (`Nestlé`; `Nestle` 36 karar). Mevzuat adında `Hâkimler ve Savcılar Kanunu` 2802'yi getirmez, `Hakimler…` getirir (adı şapkalı kayıtlı mevzuat için ikinci arama: `mevzuat-adi.ts`); AYM'de `hakim` 552, `hâkim`
// 353 karar. Bu harfler her yerde temel harfine iner; iki yazım birlikte gönderilmez (ikisini de zorunlu tutar: 342). Öbür alfabeler olduğu gibi gider: kaynağın açık hatası, başka sözcük aramaktan iyidir.
// `hükûmet` ailesi `hükumet`e değil yaygın yazımına iner (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md §4). Mevzuatta `hükumet` hiçbir şey getirmez, o da `hükümet` olur; kararlarda ayrı bir küme getirir
// (4.304 ~ 13.126), ajan yazdıysa kalır. Öbür yazımı not söyler (`hukumetNotu`).
// Dışlanan şapkalı sözcük kaynağın ayrı aradığı iki yazımla da gider (`-millî -milli`): tek yazım, adı öbür yazımla kayıtlı belgeyi bırakırdı.
// Büyük `I`yı kaynak hep `ı` okur: `KISMI DAVA` «kısmı dava» arar. Tümü büyük harfli ve `İ` geçmeyen metinde (`İ`yi yazamayan klavye ya da program) `i` okunacak `I` `İ` yazılır (`buyukIYaz`). Kaynakta VEYA grubu olmadığından
// sözcük başına tek okunuş gider; iki okunuşu da sözcük olanda hangisinin gittiğini not söyler (`okunusNotu`). Arşiv araması bütün okunuşları birlikte arar (`arsiv/normal.ts`, `okunuslar`).
// Kesme eki atılır: kaynak da atıyor (`"Kanun 347 maddesi"` = `"Kanunun 347 maddesi"` = 17.249). Tek istisna `re'sen`: `"re sen"` 8 milyon anlamsız, `resen` 130.607 karar.

import { SORGU_DURAK_SOZCUKLERI } from "./arsiv/normal";
import { GirdiHatasi } from "./girdi-hatasi";
import { gomuluJson } from "./gomulu-json";
import iKokleriJson from "./i-kokleri.json?raw";
import { trBuyuk, trKucuk } from "./turkce";

/** `zorunlu`: Bedesten içtihat ve AYM (her terim `+`). `temizle`: mevzuat adı (yalnız yazım temizliği). */
export type IfadeKipi = "zorunlu" | "temizle";

export type IfadeSecenegi = {
  kip: IfadeKipi;
  /** Kaynağın kabul ettiği en çok kod noktası (AYM: 250). */
  azami?: number;
  /** `GirdiHatasi` iletisinde geçen girdi alanı (varsayılan `metin`). */
  alan?: string;
  /** Metin sorgu değil belge adıdır (Resmî Gazete başlığı): işleç taşımaz, `+` ve `-` noktalamadır, dışlama denetimi çalışmaz. */
  islecsiz?: boolean;
};

export type AramaIfadesi = {
  /** Kaynağa gidecek ifade. */
  ifade: string;
  /** İfade kullanıcının yazdığından farklı mı? Aranan tek terime eklenen `+` anlamı değiştirmez, fark sayılmaz. */
  degisti: boolean;
  /** `azami` yüzünden sondan düşen terim sayısı. */
  dusen: number;
};

type Isaret = "+" | "-" | "";
type Terim = {
  isaret: Isaret;
  tirnakli: boolean;
  /** Birden çoksa kaynağa tek ifade (`"a b"`) gider. */
  sozcukler: string[];
  /** Çok parçalı bir öbekte mi (`m.347`)? */
  parca: boolean;
  /** Metinde ekiyle ve ardındaki noktalamayla birlikte bittiği yer (`dislananlarsiz`). */
  bit: number;
};

/** Arşivin durak sözcükleri; `not` burada aranır: Türkçede addır (`not ortalaması`) ve kaynak onu dizinler. */
const DURAK_KUMESI: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI.filter((s) => s !== "not"));

const KISALTMA = String.raw`(?<![\p{L}\p{Nd}])(?:\p{Lu}\.){2,}\p{Lu}(?![\p{L}\p{Nd}])`;
/** Yıl/sıra numarası | noktalı kısaltma | tireyle bağlı tek harf | sözcük. */
const SOZCUK = String.raw`(?<![\p{L}\p{Nd}/])(?<yil>(?:19|20)[0-9]{2})/(?<sira>[0-9]{1,9})(?!\p{Nd}|/\p{Nd})|(?<kisaltma>${KISALTMA})|(?<![\p{L}\p{Nd}])(?<harf>\p{L})-(?<ardi>\p{L}[\p{L}\p{Nd}]+)|[\p{L}\p{Nd}]+`;
const SOZCUK_RE = new RegExp(SOZCUK, "gu");
const TERIM_RE = new RegExp(`"(?<tirnak>[^"]*)"|${SOZCUK}`, "gu");

const DISLAMA_OKUNAMADI =
  'dışlama (-) okunamadı; dışlanan her terimi boşluktan sonra ayrı yazın: -sözcük ya da -"tam ifade" (NOT, uzun tire, ünlem ve parantezli grup işleç değildir). Dışlama istemiyorsanız işareti kaldırın; «not» sözcüğünü arıyorsanız küçük harfle ya da tırnak içinde yazın';

/** Çift tırnağın yazımları. */
export const TIRNAK = /[“”„‟«»‹›″〝〞＂"]/gu;

/** Yazım çeşitlerini tek biçime indirir (NFC; tırnak, kesme, artı ve eksi çeşitleri); görünmez karakter ve ayrışık işaret sözcüğü bölmeden atılır, denetim karakteri boşluk olur. */
function tekBicim(metin: string): string {
  return metin
    .normalize("NFC")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/\p{Cc}/gu, " ")
    .replace(TIRNAK, '"')
    .replace(/[’‘‛`´ʼ′＇]/gu, "'")
    .replace(/[‐‑−﹣－]/gu, "-")
    .replace(/[＋﹢]/gu, "+");
}

/** İşareti atılınca temel harfe inmeyen Latin harfleri. */
const OZEL_LATIN: Readonly<Record<string, string>> = { ß: "ss", ẞ: "SS", ø: "o", Ø: "O", æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", ł: "l", Ł: "L", đ: "d", Đ: "D" };

/** `â` → `a`, `é` → `e`, `ß` → `ss`. İşaretli `I` `İ` olur (`Î` → `İ`): büyük ve küçük yazım aynı sözcüğü arasın. */
function temelHarf(harf: string): string {
  const temel = harf.normalize("NFKD").replace(/[^\p{Script=Latin}]/gu, "").replace(/I/gu, "İ");
  return [...temel].map((h) => OZEL_LATIN[h] ?? h).join("");
}

/** `re'sen` tek sözcüktür, `'sen` ek değildir. */
const RESEN = /(?<![\p{L}\p{Nd}])(re)['’‘`´ʼ](sen)(?![\p{L}\p{Nd}])/giu;
const KISALTMA_RE = new RegExp(`${KISALTMA}(?:\\.(?=['’‘\`´ʼ]))?`, "gu");
/** Karar metninin tek sözcük sayılan yazımları aramadaki gibi yazılır: `K.D.V.'nin` → `KDV'nin`, `re'sen` → `resen`. İki harfli kısaltma (`T.C.`, `A.Ş.`) ve ad baş harfleri (`A.B.`) birleşmez. */
export const tekSozcukYazimlari = (metin: string): string => metin.replace(KISALTMA_RE, (k) => k.replaceAll(".", "")).replace(RESEN, "$1$2");
/** Kaynağın alfabesi dışındaki Latin harfleri; ikincisi şapkalıları alfabeden sayar (mevzuat araması onları tanır). */
const ALFABE_DISI = /(?![\p{ASCII}çğıöşüÇĞİÖŞÜ])(?=\p{L})\p{Script=Latin}/gu;
const SAPKALI_ALFABE_DISI = /(?![\p{ASCII}çğıöşüâîûÇĞİÖŞÜÂÎÛ])(?=\p{L})\p{Script=Latin}/gu;

const HUKUMET = /(?<![\p{L}\p{Nd}])(h[üÜ]k)([uüû])(?=met)/giu;
/** `hükümet` ailesinin dördüncü harfi `eski`lerden biriyse `yeni` olur; büyük yazılmışsa büyük kalır. */
const hukumetYaz = (metin: string, eski: string, yeni: string): string =>
  metin.replace(HUKUMET, (tam, bas: string, harf: string) => (eski.includes(trKucuk(harf)) ? bas + (harf === trKucuk(harf) ? yeni : trBuyuk(yeni)) : tam));

/** Terimin kaynağın tanıdığı yazımı (dosya başı); dışlanan şapkalı sözcükte öbür yazımı da. Arşive giden metin ve künye eşleştirmesi bundan GEÇMEZ. */
function kaynakYazimlari(t: Terim, kip: IfadeKipi): Terim[] {
  const yaz = (cevir: (sozcuk: string) => string): Terim => ({ ...t, sozcukler: t.sozcukler.map(cevir) });
  const giden = yaz((s) => hukumetYaz(s, kip === "temizle" ? "uû" : "û", "ü").replace(ALFABE_DISI, temelHarf));
  if (t.isaret !== "-" || !/[âîû]/iu.test(t.sozcukler.join(" "))) return [giden];
  const obur = yaz((s) => s.replace(kip === "temizle" ? SAPKALI_ALFABE_DISI : ALFABE_DISI, temelHarf)); // kararlarda kaynak şapkalı harfi reddeder: geriye yalnız `hükumet` ~ `hükümet` kalır
  return obur.sozcukler.join(" ") === giden.sozcukler.join(" ") ? [giden] : [obur, giden];
}

const iSiz = (s: string): string => trBuyuk(s).replace(/İ/gu, "I");
/**
 * Büyük `I`sı ünlü uyumuyla okunamayan sözcük başları, doğru yazımlarıyla; `$`: yalnız sözcüğün kendisi. `ı` ile başlayanlar da buradadır: uyumun tutunacağı ünlü yokken `I` `i` okunur. Kısaltmalar (`ılo`, `ıban`) kaynağın
 * dizinlediği gibidir. Gerçek kararların 120 bin sözcüğünden seçildi: uyum tek başına geçişlerin %88'ini, tabloyla %99'unu doğru okuyor (bugün hepsi `ı`: %36).
 * Liste `i-kokleri.json`dadır.
 */
const iKokleri = gomuluJson(
  iKokleriJson,
  (satirlar: readonly string[]): ReadonlyMap<string, string> => new Map(satirlar.flatMap((s) => s.split(" ")).map((o) => [iSiz(o), trBuyuk(o).replace("$", "")])),
);
/**
 * `İ`siz büyük yazılınca iki okunuşu da sözcük olanlar: `i`li okunuş ve onu gösteren sonraki sözcüklerin başları (`$`: sözcüğün kendisi). Listeler yerel kararlardan (6,9 milyon geçiş): ardında bunlar varken `ı`lı okunuş
 * en çok %8. Başka her yerde kaynağın okuduğu `ı` kalır: emin olunamayan okunuş değiştirilmez, `yazim:` notu söyler.
 */
const CIFT_OKUNANLAR: readonly (readonly [i: string, sonraki: string])[] = [
  ["adi", "ALACA KEFA KEFI KIRA KOMA KONK ORTAK SENE ŞEKI ŞIRK TAKI TASF YAZILI"],
  ["adli", "ARAM EMAN GÖRE HATA IDAR KOLL KONT KURU MAKA MERC MUAY MÜŞA PARA RAPO SICI SORU SÜRE TATI TIP TRAF VE$ VEYA$ YARD YARG"],
  ["ahlaki", "ÇÖKÜ DEĞE DURU GELI NEDE REDA"],
  ["ani", "BIR$ FREN GELI MÜDA ÖLÜM"],
  ["asil", ""], // «davacı asıl» yazımı «davacı asil»den sık
  ["asli", "CEZA DERE DÜZE EDIM FAIL GÖRE IŞLE IŞTI KURU KUSU MÜDA NEDE NÜSH SÜRÜ TALE UNSU ÜYE ZAMA ZILY"],
  ["ayni", "EDIM HAKKI HAKLAR HAK$ SERMAYE TAAHHÜT TAZMIN TEMINAT YARDIM"],
  ["cevabi", ""],
  ["diş", "HEKIM IMPLANT PROTEZ TABIB TABIP TEDAVI"],
  ["hali", "(?!DOKU|FABR|KILI|SAHA|TICA|YIKA)"], // «hâli» çok daha sıktır
  ["hayati", "BÖLG FONK ÖNEM RISK TEHL"],
  ["ihtiyati", "HACI HACZ TAHA TEDB"],
  ["insani", "IKAM MUAM TÜKE YARD"],
  ["itibari", "DEĞE HIZM"],
  ["kasti", "EYLE FIIL HARE SUÇ"],
  ["kati", "MÜHLET SÜRE TEMINAT"],
  ["kaydi", "DEĞE ENVA PARA SERM SIST"],
  ["kısmi", "ALAC ARAM BERA BILD BOZM DAVA(?!CI|LI) DIRE EDA EMEK FERA FESI IADE IBRA IFA IKRA ILAN IPTA ITIR KABU ONAM ÖDEM RED RET STAT SÜRE TAHL TEMI TEML TESL ZAMAN"],
  ["lafzi", "IÇER YORU"],
  ["mali", "DENE DURU GÜC GÜÇ HAK HIZM KAYN KURU KÜLF MESU MÜŞA SORU SUÇ TABL TATI VE$ YAPI YIL YÖND YÖNE YÜKÜ"],
  ["nizami", "ŞEKI"],
  ["sinir", "HASTA KRIZ SISTEM"],
  ["şahsi", "BORÇ CEZA DAVA DEFI DOSY HAK HALL HESA HUKU HÜRR ILIŞ KEFA KUSU SEBE SICI SORU"],
  ["tip", "IMAR PROJE SÖZLEŞME"],
  ["vicdani", "ANLA DELI KANA KANI RET SORU"],
];
const CIFT_OKUNAN: ReadonlyMap<string, { i: string; ı: string; sonraki: RegExp }> = new Map(
  CIFT_OKUNANLAR.map(([i, sonraki]) => [
    iSiz(i),
    { i: trBuyuk(i), ı: trBuyuk(i.endsWith("i") ? i.replace(/i$/u, "ı") : i.replaceAll("i", "ı")), sonraki: sonraki === "" ? /(?!)/u : new RegExp(`^(?:${sonraki.replaceAll(" ", "|")})`, "u") },
  ]),
);

/** Son ünlüsü kalın. */
const KALIN_UNLU = /[AIOU][^AEIİOÖUÜ]*$/u;
/** Sözcüğün okunuşu, `i` okunan `I` `İ` yazılarak; `onceki`, `sonraki`: metindeki komşu sözcükler (yoksa boş). */
function buyukIOku(sozcuk: string, onceki: string, sonraki: string): string {
  const cift = CIFT_OKUNAN.get(sozcuk);
  if (cift !== undefined) return cift.sonraki.test(sonraki) ? cift.i : cift.ı;
  if (sozcuk === "MI" && onceki !== "") return KALIN_UNLU.test(buyukIOku(onceki, "", "")) ? sozcuk : "Mİ"; // soru eki öndeki sözcüğe uyar
  if (!sozcuk.includes("I") || /^[IVX]+$/u.test(sozcuk)) return sozcuk; // Roma rakamı
  const duz = sozcuk.replace(/Â/gu, "A").replace(/Û/gu, "U").replace(/Î/gu, "İ");
  const kokler = iKokleri();
  let okunan = kokler.get(`${duz}$`) ?? "";
  for (let n = duz.length; okunan === "" && n > 1; n--) okunan = kokler.get(duz.slice(0, n)) ?? "";
  for (let i = okunan.length; i < duz.length; i++) {
    const kalan = duz.slice(i);
    const uyumsuz = kalan.startsWith("IYE") || (/[AE]B$/u.test(okunan) && kalan.startsWith("IL")) || (okunan.length > 4 && /[DT]AK$/u.test(okunan) && /^I(?:N|LER|$)/u.test(kalan)); // `-iyet`, `-abil`, `-daki`
    okunan += duz[i] === "I" && (uyumsuz || !KALIN_UNLU.test(okunan)) ? "İ" : duz[i]!;
  }
  return sozcuk.replace(/I/gu, (_, i: number) => okunan[i]!);
}

/** `İ`yi yazamayan klavyenin ya da programın büyük harfli metni mi? */
const iSizBuyuk = (metin: string): boolean => metin.includes("I") && !/[\p{Ll}İ]/u.test(metin);
/** `İ`siz büyük metnin `I`larını okur (dosya başı); uzunluk değişmez, öbür metinler aynen döner. */
function buyukIYaz(metin: string): string {
  if (!iSizBuyuk(metin)) return metin;
  const sozcukler = metin.match(/\p{L}+/gu)!;
  let i = 0;
  return metin.replace(/\p{L}+/gu, (s) => buyukIOku(s, sozcukler[i - 1] ?? "", sozcukler[++i] ?? ""));
}

/**
 * Kesme işaretiyle gelen eki ve kapanmayan son tırnağı AYNI UZUNLUKTA noktalamayla, işaretli tek tırnak çiftini çift tırnakla değiştirir: konumlar metinle birebir kalır (`dislananlarsiz` buna dayanır).
 * Kesme ancak aynı dizideki bir harf, rakam ya da birimin (`₺`, `%`) ardında, araya ayraç ve işaret girmeden ek getirir (`A.Ş.'nin`, `m²'lik`): `-'sendika'` ve `kira,'fesih'` ek değildir. Tek harften sonraki
 * dört ve daha çok harf de ek değildir (`L'Oréal`; `A'nın` ektir). Adın yerine yazılmış noktalar da ek alır (`davacı ...'nın`; ölçüldü: `+nın` zorunlu terim olunca 316.240 yerine 24.733 karar).
 */
function taramaKopyasi(bicim: string, islecsiz: boolean): string {
  const tirnakli = islecsiz ? bicim : bicim.replace(/(?<=[+-])'([^'"]+)'(?![\p{L}\p{Nd}])/gu, '"$1"');
  const eksiz = tirnakli.replace(/(?<=[\p{L}\p{N}\p{Sc}%][^\s\p{L}\p{N}\p{Pd}+,;:/|&=<>!([{]*)'\p{L}+|(?<=(?:^|[\s(])[.…]{1,9})'\p{L}{1,4}(?![\p{L}'])/gu, (ek, konum: number) =>
    ek.length > 4 && /(?<![\p{L}\p{Nd}])\p{L}$/u.test(bicim.slice(0, konum)) ? ek : "'".repeat(ek.length),
  );
  if (eksiz.split('"').length % 2 === 1) return eksiz;
  const son = eksiz.lastIndexOf('"');
  return `${eksiz.slice(0, son)}'${eksiz.slice(son + 1)}`;
}

function sozcuk({ 0: tam, groups }: RegExpExecArray): string[] {
  const { yil, sira, kisaltma, harf, ardi } = groups!;
  if (yil !== undefined) return [yil, sira!];
  if (kisaltma !== undefined) return [kisaltma.replaceAll(".", "")];
  return harf !== undefined ? [harf, ardi!] : [tam];
}

/**
 * Dışlama niyeti belli ama neyi kapsadığı okunamıyor mu? `ara`: önceki terimle bu terim arasındaki noktalama; `uc`: onun terime bitişik, işleç olabilen bölümü; `grupta`: terim, önceki terimin `-(` grubunun içinde.
 */
function dislamaOkunamiyor(onceki: Terim | undefined, t: Terim, ara: string, uc: string, grupta: boolean, kucukHarfli: boolean): boolean {
  if (/[!⁻]|(?!-)\p{Pd}/u.test(uc)) return true; // `fesih –sendika`, `fesih !sendika`
  if (/-.*'/u.test(uc)) return true; // `-'işe iade`: tırnak kapanmıyor
  if (onceki === undefined) return false;
  if (grupta && !t.parca) return true; // `-(sendika grev)`
  if (kucukHarfli && onceki.isaret === "" && !onceki.tirnakli && onceki.sozcukler[0] === "NOT" && !/[,;:.…/)\]}]/u.test(ara)) return true; // `fesih NOT sendika`; `NOT: …` ve `(NOT) …` sözcüktür
  if (/\s/u.test(ara)) return false;
  // Boşluksuz yazılmış iki terim.
  if (/[,;:/|&([{].*[!⁻\p{Pd}]/u.test(ara)) return true; // `fesih,-sendika`, `fesih(-sendika)`
  if (!t.parca && t.tirnakli && !onceki.tirnakli && /[⁻\p{Pd}]/u.test(ara)) return true; // `fesih-"işe iade"`
  if (!t.parca) return onceki.isaret === "-" && t.isaret === ""; // `-"işe iade",grev`
  if (t.isaret !== "-") return false;
  if (/[^']'$/u.test(ara)) return true; // `-sendika/'işe iade'`
  return /[,;:&+()[\]{}]/u.test(ara) && /\p{L}$/u.test(onceki.sozcukler.at(-1)!) && /^\p{L}/u.test(t.sozcukler[0]!); // `-sendika,grev`; `-1,5` sayıdır
}

const say = (s: string, re: RegExp): number => s.match(re)?.length ?? 0;

/**
 * Metnin terimleri, metin sırasıyla.
 *
 * @throws GirdiHatasi dışlamanın neyi kapsadığı okunamıyorsa (`islecsiz` metinde işleç aranmaz)
 */
function terimler(bicim: string, alan: string, islecsiz: boolean): Terim[] {
  const kopya = taramaKopyasi(bicim, islecsiz);
  const kucukHarfli = /\p{Ll}/u.test(bicim);
  const cikti: Terim[] = [];
  let son = 0; // önceki terimin bittiği yer
  let grup = 0; // kapanmamış `-(` parantezi
  for (const m of kopya.matchAll(TERIM_RE)) {
    const tirnak = m.groups!.tirnak;
    const sozcukler = tirnak === undefined ? sozcuk(m) : [...tirnak.matchAll(SOZCUK_RE)].flatMap(sozcuk);
    if (sozcukler.length === 0) {
      if (!islecsiz && (/\s-$/u.test(tirnak!) || /(?:^|\s)-$/u.test(kopya.slice(0, m.index)))) throw new GirdiHatasi([`${alan}: ${DISLAMA_OKUNAMADI}`]); // `-""işe iade""`, `fesih" -"sendika"`: tırnak kaymış
      continue; // `""`, `"…"`
    }
    const onceki = cikti.at(-1);
    const ara = kopya.slice(son, m.index).replace(/"[^"]*"/gu, " ").replace(/(?<=[([{])\s+/gu, ""); // boş ifade boşluktur; `-( sendika )` = `-(sendika)`
    const uc = islecsiz ? "" : /\S*$/u.exec(onceki === undefined || onceki.tirnakli ? ara : ara.replace(/^\S+/u, ""))![0]; // önceki sözcüğe yapışık işaret işleç değildir
    son = m.index + m[0].length;
    const parca = onceki !== undefined && !onceki.tirnakli && tirnak === undefined && !/\s/u.test(ara);
    const t: Terim = {
      isaret: parca ? onceki.isaret : uc.includes("-") ? "-" : uc.includes("+") ? "+" : "",
      tirnakli: tirnak !== undefined,
      sozcukler,
      parca,
      bit: son + /^[^\s"\p{L}\p{Nd}+-]*/u.exec(kopya.slice(son))![0].length, // işaret sonraki terimindir: `"a"-(b) c`
    };
    grup = Math.max(0, grup - say(ara, /[)\]}]/gu));
    if (!islecsiz && (/(?:^|\s)-$/u.test(tirnak ?? "") || dislamaOkunamiyor(onceki, t, ara, uc, grup > 0, kucukHarfli))) throw new GirdiHatasi([`${alan}: ${DISLAMA_OKUNAMADI}`]); // tırnağın sonundaki `-`: `"fesih -"işe iade""`
    if (grup === 0) grup = say(/-.*/u.exec(uc)?.[0] ?? "", /[([{]/gu);
    if (parca) onceki.parca = true;
    const ayriSozcukler = /[/|]/u.test(ara) && [onceki?.sozcukler.at(-1) ?? "", sozcukler.join("")].every((s) => /^\p{L}[\p{L}\p{Nd}]/u.test(s)); // `-tahliye/temerrüt`; `-md.4/1-a` ve `-657/B` tek ifadedir
    if (parca && t.isaret === "-" && !ayriSozcukler) {
      onceki.sozcukler.push(...sozcukler);
      onceki.bit = t.bit;
    } else cikti.push(t);
  }
  return cikti;
}

/**
 * Aranmayacak yazım artığı mı: tek harf (`m.347` → `m`; kaynak tek harfi dizinlemez) ya da aranan sayının yanındaki madde kısaltması (`md. 344`, `344. md.`: karar «344. maddesi» yazar, `+md` onu elerdi). İşaretlenip
 * tek başına yazılan (`+k`, `+md 344`) artık değildir.
 */
function artik(t: Terim, onceki: Terim | undefined, sonraki: Terim | undefined): boolean {
  if (t.tirnakli || t.isaret === "-" || t.sozcukler.length > 1 || (t.isaret === "+" && !t.parca)) return false;
  const s = t.sozcukler[0]!;
  const arananSayi = (k: Terim | undefined): boolean => k !== undefined && k.isaret !== "-" && /^\p{Nd}/u.test(k.sozcukler[0]!);
  return /^\p{L}$/u.test(s) || (/^ma?d$/iu.test(s) && (arananSayi(onceki) || arananSayi(sonraki)));
}
/** Sayıya bitişik madde kısaltması (`md344`, `m344`); `m2` metrekaredir, `M16` silah adıdır. */
const BITISIK_MADDE = /^(?:[mM][aA]?[dD]|m(?=\p{Nd}{2}))(?=\p{Nd}+$)/u;
const durak = (t: Terim): boolean => !t.tirnakli && t.isaret === "" && t.sozcukler.length === 1 && DURAK_KUMESI.has(trKucuk(t.sozcukler[0]!));

function yazim({ isaret, tirnakli, sozcukler }: Terim, kip: IfadeKipi): string {
  if (!tirnakli && sozcukler.length === 1) return isaret === "-" ? sozcukler[0]! : sozcukler[0]!.replace(BITISIK_MADDE, "");
  const birlesik = sozcukler.join(" ");
  return kip === "temizle" && !tirnakli && isaret === "" && /^\p{L}$/u.test(sozcukler[0]!) ? birlesik : `"${birlesik}"`; // `e-ticaret`
}

const araniyor = (t: Terim): boolean => t.isaret !== "-";
const uzunluk = (s: string): number => [...s].length;

/**
 * Kullanıcının arama metnini kaynağın diline çevirir (kurallar dosya başında).
 *
 * @throws GirdiHatasi metinde harf ya da rakam yoksa; yalnız dışlanan (`-`) terim varsa; dışlama okunamıyorsa.
 */
export function aramaIfadesi(metin: string, { kip, azami = Infinity, alan = "metin", islecsiz = false }: IfadeSecenegi): AramaIfadesi {
  const bicim = tekBicim(metin).replace(RESEN, "$1$2");
  const hepsi = terimler(kip === "zorunlu" ? buyukIYaz(bicim) : bicim, alan, islecsiz).flatMap((t) => kaynakYazimlari(t, kip));
  if (hepsi.length === 0) throw new GirdiHatasi([`${alan}: harf ya da rakam içermeli`]);
  if (!hepsi.some(araniyor)) throw new GirdiHatasi([`${alan}: yalnız dışlanan (-) terimlerden oluşamaz; aranacak en az bir sözcük yazın`]);

  // Yazım artığı ve işaretsiz durak sözcük yalnız aranacak başka terim varken düşer.
  const anlamli = hepsi.filter((t, i) => !artik(t, hepsi[i - 1], hepsi[i + 1]) && !(kip === "zorunlu" && durak(t)));
  const kalan = anlamli.some(araniyor) ? anlamli : hepsi;

  const yaz = (arti: boolean): string => kalan.map((t) => `${t.isaret === "" && arti ? "+" : t.isaret}${yazim(t, kip)}`).join(" ");
  let arti = kip === "zorunlu";
  let dusen = 0;
  while (uzunluk(yaz(arti)) > azami && kalan.length > 1) {
    const son = kalan.length - 1;
    const tekAranan = araniyor(kalan[son]!) && !kalan.slice(0, son).some(araniyor); // düşerse geriye yalnız dışlama kalırdı
    kalan.splice(tekAranan ? son - 1 : son, 1);
    dusen++;
  }
  if (uzunluk(yaz(arti)) > azami) arti = false; // tek terimde `+` anlamı değiştirmez

  const ozgun = metin.normalize("NFC").replace(/\s+/gu, " ").trim();
  return {
    ifade: yaz(arti),
    degisti: yaz(arti && kalan.filter(araniyor).length > 1) !== ozgun,
    dusen,
  };
}

/** Kaynağa giden ifade kullanıcının yazdığından farklıysa `sorgu_yorumu.notlar`a düşen satır; değilse `null`. `adiyla`: aynı yanıtta başka kaynağa başka ifade gidiyor, kaynağın adı yazılır. */
export function ifadeNotu(r: AramaIfadesi, kaynak: string, adiyla = false): string | null {
  if (r.dusen > 0) return `sorgu_dili: ${kaynak} karakter sınırı: sondan ${r.dusen} terim gönderilmedi; kaynağa giden ifade: ${r.ifade}`;
  return r.degisti ? `sorgu_dili: ${adiyla ? `${kaynak} kaynağına` : "kaynağa"} giden ifade: ${r.ifade}` : null;
}

/** `aramaIfadesi` çıktısının terimleri: `sözcük` ya da `"sözcük sözcük"`, önünde `+` ya da `-` olabilir. */
export const ifadeTerimleri = (ifade: string): { isaret: string; sozcukler: string[] }[] =>
  [...ifade.matchAll(/([+-]?)(?:"([^"]+)"|([^\s"]+))/gu)].map(([, isaret, tirnakli, duz]) => ({ isaret: isaret!, sozcukler: (tirnakli ?? duz!).split(" ") }));
/** `aramaIfadesi` çıktısında aranan (dışlanmayan) sözcükler. */
export const arananSozcukler = (ifade: string): string[] => ifadeTerimleri(ifade).flatMap((t) => (t.isaret === "-" ? [] : t.sozcukler));

/** Aranan terimlerde `hükümet` ailesi varsa kaynağın ayrı aradığı öbür yazımı söyleyen satır. `obur`: o yazımın harfi (ölçüldü: kararlarda `hükumet`, mevzuatta `hükûmet`). */
export function hukumetNotu(ifade: string, obur: "u" | "û"): string | null {
  const giden = arananSozcukler(ifade).find((s) => s.search(HUKUMET) === 0);
  if (giden === undefined) return null;
  const oburu = hukumetYaz(giden, "ü", obur);
  return `yazim: kaynak «${giden}» ile «${oburu === giden ? hukumetYaz(giden, "uû", "ü") : oburu}» yazımını ayrı arar; aradığınız çıkmadıysa öbür yazımla da arayın`;
}

/** Kesme eki alabilen, yalnız harften oluşan ve yalnız boşlukla ayrılan 2–5 sözcük. */
const KONU_RE = /^\p{L}+(?:'\p{L}+)?(?:\s+\p{L}+(?:'\p{L}+)?){1,4}$/u;
/**
 * Konu, işleçsiz ve tırnaksız 2–5 sözcüktür (rakam, noktalama ve atıf taşımaz); değilse `null`. `tam`: konunun tam ifadesi. `ikili`: yalnız ilk iki sözcüğü tırnaklı ifade (Türkçede tamlama soldan kurulur:
 * `+"kıdem tazminatı" +zamanaşımı`); konu iki sözcükse, ikiliyi durak sözcük bölüyorsa ya da `azami`ye sığmıyorsa bütün sözcükler (`aramaIfadesi`nin çıktısı). Neyin ne zaman gittiği: `federasyon.ts`, `konuAra`.
 */
export function konuIfadeleri(metin: string, azami = Infinity): { tam: string; ikili: string } | null {
  const konu = tekBicim(metin).trim().replace(/\s*[.?!…]+$/u, "");
  if (!KONU_RE.test(konu)) return null;
  const ifade = (m: string): string => aramaIfadesi(m, { kip: "zorunlu", azami }).ifade;
  const hepsi = ifade(konu);
  const tam = ifade(`"${konu}"`);
  const sozcukler = arananSozcukler(hepsi);
  if (sozcukler.length < 2 || uzunluk(tam) > azami) return null;
  const [ilk, ikinci, ...kalan] = sozcukler;
  const ikili = [`+"${ilk} ${ikinci}"`, ...kalan.map((s) => `+${s}`)].join(" ");
  return { tam, ikili: kalan.length > 0 && sozcukler.length === konu.split(/\s+/u).length && uzunluk(ikili) <= azami ? ikili : hepsi };
}

/** `İ`siz büyük yazılmış `metin`de iki okunuşu da sözcük olanların hangisinin kaynağa gittiğini (`ifade`: `aramaIfadesi` çıktısı) söyleyen satır; yoksa `null`. */
export function okunusNotu(metin: string, ifade: string): string | null {
  if (!iSizBuyuk(tekBicim(metin))) return null;
  const giden = new Set(arananSozcukler(ifade).filter((s) => CIFT_OKUNAN.has(iSiz(s))));
  const secilen = [...giden].flatMap((s) => {
    const { i, ı } = CIFT_OKUNAN.get(iSiz(s))!;
    const oburu = s === i ? ı : i;
    return giden.has(oburu) ? [] : [`«${iSiz(s)}» → «${trKucuk(s)}» («${trKucuk(oburu)}» aranmadı)`];
  });
  return secilen.length === 0 ? null : `yazim: kaynağa giden okunuş: ${secilen.join(", ")}; öbürünü arıyorsanız küçük harfle yazın`;
}

/** Metindeki `+`, `-` ve tırnak; `aramaIfadesi` gibi okur: sözcük içindeki tire işleç değildir (`e-ticaret`). `tirnaktan`: son tırnaklı terim ve ardındaki sözcükler, tırnak yoksa `null`. */
export function islecleri(metin: string): { isaret: boolean; tirnaktan: string[] | null } {
  const hepsi = terimler(tekBicim(metin), "metin", false);
  const son = hepsi.findLastIndex((t) => t.tirnakli);
  return { isaret: hepsi.some((t) => t.isaret !== ""), tirnaktan: son < 0 ? null : hepsi.slice(son).flatMap((t) => t.sozcukler) };
}

/**
 * Mevzuat adının `mevzuatAdi` alanına giden yazımı (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md §2): alan sözcükleri yan yana ve sırayla arar, işleç dili yoktur. Bu yüzden hiçbir sözcük düşmez (bağlaç ve tek
 * harf dahil); kesme eki atılır, öbür noktalama boşluk olur. Alan şapkayı ayrı harf sayar: ajanın yazdığı şapka kalır. Hiçbir adda geçmeyen `hükumet` yazımı `hükümet` olur.
 */
export function adYazimi(metin: string): string {
  return hukumetYaz(taramaKopyasi(tekBicim(metin), true).replace(/[^\p{L}\p{Nd}]+/gu, " ").trim(), "u", "ü");
}

/**
 * Metin, dışlanan (`-`) terimleri çıkarılmış olarak; dışlama yoksa AYNEN döner. Arşiv araması içindir: `ftsSorgusu` işaretleri bilmez, `-tahliye` yazan ajana «tahliye» kararları getirirdi; metnin
 * geri kalanı ise özgün kalmalıdır (`m.347`, `6098 sayılı` biçimleri arşivde madde ve kanun belirtecine çevrilir).
 *
 * @throws GirdiHatasi dışlama okunamıyorsa: kaynağa giden ifadeyle aynı okuma, dışlanan sözcük arşivde de aranmaz.
 */
export function dislananlarsiz(metin: string): string {
  const bicim = tekBicim(metin);
  const hepsi = terimler(bicim, "metin", false);
  if (hepsi.every(araniyor)) return metin;
  let cikti = "";
  let son = 0;
  for (const t of hepsi) {
    cikti += araniyor(t) ? bicim.slice(son, t.bit) : " "; // dışlananın önündeki işaret de gider: kalan parantez yeni bir dışlama doğurmasın
    son = t.bit;
  }
  return cikti + bicim.slice(son);
}
