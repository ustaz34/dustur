// Kapalı sözlük süzgeci (Tur 20): metin + sözlük + seçenekler → yalnız bilinen sözcükleri gösteren metin. Kurum bilmez; bölmeyi, etiketleri ve hangi bölümün verileceğini çağıran bilir
// (ilk kullanan `reklam-bulteni.ts`). Saf modül: ağ, saat, günlük yok.
//
// Metinde ad ARANMAZ; yalnız bilinen sözcük GÖSTERİLİR. Kalıpla ad arayan iki sürüm bilmediği yazımda açık kalıyordu; burada bilinmeyen her şey `[…]` olur. Eksik sözcüğün bedeli bir maskedir, sözlüğe yanlış
// giren sözcüğün bedeli açık kalan bir kişidir.
//   * küçük harfli sözcük: OLAĞAN ise görünür. BELİRSİZ ise (ad ya da soyadı da olur: `deniz`, `uzun`) ancak yanında maske, hitap, meslek ya da başka bir belirsiz sözcük, ardında kesmeli ek ya da `tarafından` yoksa. `sayın`, `dr.`, `isimli`, `hanım` gibi kesin işaretin yanındaki iki sözcük olağan da olsa gizlenir
//   * büyük harfle başlayan sözcük: ÖBEK içindeyse (kurum, mevzuat, ülke, açılış sözü), numaranın yanındaki `Ek`/`Madde` ya da ay adıysa. Cümle başında olağan sözcük de (kesmeli ek almamışsa ve ardında gizli söz ya da kişi sözü yoksa); belirsiz olan hiçbir yerde görünmez
//   * tek harf: yalnız bent işaretiyse (`7/1-a, b`, `(A)`, `a)`) ve kesmeden sonrası ekse: numaraya bağlı harfte geniş (`4/B’li`), ayraçtakinde dar liste (`(a’nın)`); `(D’Uydurmasoy)` ve `(D’tan)` gizlenir. Satır sonunda tireyle bölünen sözcük birleştirilip öyle aranır
//   * tireyle ya da eğik çizgiyle bağlı sözcükler (`ve/veya`): hepsi olağansa görünür, biri değilse bütünü gizlenir
//   * tırnak içi `[alıntı]`; adres, yol, `@`, `#`, `_` taşıyan her parça ve satır sonunda bölünmüş adresin devamı `[…]`
//   * sayı kalır; arasındaki im ne olursa olsun 7 ve daha çok haneli dizi ancak tarih, dosya numarası, yüzde, TL tutarı ya da artan madde listesiyse. Maskeden artan sayı (adres sorgusu, kapı ve sokak numarası, yarım telefon) gizlenir
//
// SÖZLÜK metnin türüne özgüdür: her tür kendi dosyasını (`*.json?raw`) kendi metinlerinden üretir. Burada yalnız Türkçenin ve mevzuat yazımının kuralları durur. Kalan açık: olağan bir sözcükle aynı yazılan, küçük
// harfli, `belirsiz` listesinde olmayan ve yanında kişiyi gösteren söz bulunmayan ad görünür.
//
// SÜRE. Bütün kalıpların yinelemesi sınırlıdır ya da tek karakter sınıfıdır; sözcüğün komşusuna bakan okuma en çok birkaç bağlaç atlar: süre metnin boyuyla orantılıdır. Ölçülen üst sınır (2026-12-26, geliştirme makinesi, Node):
// 300 bin karakterlik 88 düşmanca girdinin en uzunu 1 sn (`”` yinelemesi), çoğu 0,4 sn altında; boy iki katına çıkınca süre de iki katına çıkar. Yirmi bültenin en uzun gerekçesi 11.644 karakterdir ve 13 ms sürer. Kilidi: `test/kaynak/reklam-gerekce-inceleme.test.ts`.

import { trKucuk } from "../turkce";

/** Sözlükte olmayan sözcük, ad, adres ya da numara. Yan yana olanlar tektir. */
export const GIZLI = "[…]";
/** Tırnak içindeki söz. */
export const ALINTI = "[alıntı]";

/** Sözlük dosyasının biçimi. `olagan` ve `belirsiz`: boşlukla ayrılmış, küçük harfli, şapkasız sözcükler; `belirsiz` ad ya da soyadı da olandır (`deniz`). `obekler`: `Türk Gıda Kodeksi`; büyük harfle yazılan sözcüğü metinde de büyük harfle başlamalı, sondaki `+` son sözcüğün ek alabileceğini söyler. */
export type HamSozluk = { olagan: string; belirsiz: string; obekler: readonly string[] };

export type SuzgecSecenekleri = {
  /** Belgeyi yazanın kendi sözüyle başlayan yer (`g` bayraklı): kapanmamış tırnak orada bitmiş sayılır. Yoksa kapanmamış tırnak metnin sonuna kadar gizler. */
  kendiSozu?: RegExp;
  /** `false`: tırnak içi `[alıntı]` olmaz, sözcükleri öbürleri gibi süzülür. */
  alintiyiGizle?: boolean;
  /** Metnin türüne özgü kişi sözleri (`davacı`, `başvuran`), küçük harfle: yanındaki belirsiz sözcük ad sayılır. Genel olanlar (hitap, meslek, yakınlık) zaten bilinir. */
  kisiSozleri?: readonly string[];
  /** Metnin türüne özgü, sözlüğe bakılmadan görünecek yazımlar (`II-15.1`, `AŞ`): `sakla(yazi)` yerine konacak işareti verir. Yazımın kişiyi göstermediğini çağıran bilir. Saklanan yazım cümle bitirmez; `sakla("")` ardındaki sözcüğün cümle başı sayılmasını önler. */
  koru?: (metin: string, sakla: (yazi: string) => string) => string;
  /** Bu köklerin çekimli biçimleri (`cekimliMi`) küçük harfle ve cümle başında olağan sayılır, sözlüğe yazılmaz. `belirsiz` üstündür; kuralın hangi adları açacağını sözlüğü üreten denetler. */
  kokler?: ReadonlySet<string>;
  /** `true`: büyük harfle başlayan söz cümle başında da açılmaz; tek sözcüklü öbek ve ay adı, bilinmeyen büyük harfli sözün ya da baş harfin (`Hasan Kurulu`, `H. Kurulu`) hemen ardında gizlenir. */
  kati?: boolean;
  /** `true`: olağan sözcüğün sözlükte yazmayan çekimi (`görüşlerinde`) belirsiz sayılır: yalnız küçük harfliyken ve yanında kişiyi gösteren söz yokken görünür. Kök en az `EN_KISA_KOK` harflidir. */
  cekimler?: boolean;
  /** Bütünü uyan sözcük (`katla` biçiminde) sözlükte olmasa da, büyük harfle ya da maskenin yanında da görünür: kapalı bir kalıptır, ada benzeyen biçim yazılmaz. */
  gorunur?: RegExp;
};

const EN_KISA_KOK = 4;

// --- sözlük -------------------------------------------------------------------------------------------------------------

/** Öbeğin sözcükleri; `buyuk`: metinde de büyük harfle başlamalı. `ekli`: son sözcük ek alabilir. */
type Obek = { sozler: { w: string; buyuk: boolean }[]; ekli: boolean };

const kumele = (s: string): Set<string> => new Set(s.split(" "));
const BUYUK_BAS = /^\p{Lu}/u;

/** Karşılaştırma biçimi: Türkçe küçük harf, şapkasız (`HÂKİM` → `hakim`). */
const katla = (s: string): string => trKucuk(s).replace(/[âîû]/g, (h) => (h === "â" ? "a" : h === "î" ? "i" : "u"));

type Sozluk = { olagan: Set<string>; belirsiz: Set<string>; obekler: Map<string, Obek[]>; kisiSozu: RegExp; kokler: ReadonlySet<string>; kati: boolean; cekimler: boolean; gorunur?: RegExp };

function sozlukKur(ham: HamSozluk, kisiSozleri: readonly string[], kokler: ReadonlySet<string>, kati: boolean, cekimler: boolean, gorunur?: RegExp): Sozluk {
  const obekler = new Map<string, Obek[]>();
  for (const o of ham.obekler) {
    const sozler = o.replace(/[+,]/g, "").split(" ").map((w) => ({ w: katla(w), buyuk: BUYUK_BAS.test(w) }));
    const ilk = sozler[0]!.w;
    // Tek sözcüklü ekli öbek (`Yönetmelik+`) yumuşamış biçimiyle de başlar; anahtar ilk dört harftir.
    obekler.set(ilk.slice(0, 4), [...(obekler.get(ilk.slice(0, 4)) ?? []), { sozler, ekli: o.endsWith("+") }]);
  }
  for (const l of obekler.values()) l.sort((a, b) => b.sozler.length - a.sozler.length); // uzunu önce
  return { olagan: kumele(ham.olagan), belirsiz: kumele(ham.belirsiz), obekler, kisiSozu: kisiSozuKur(kisiSozleri), kokler, kati, cekimler, gorunur };
}

/** Çekim eki (`katla` biçiminde): kesmeden sonra ve öbeğin son sözcüğünde. */
export const EK = /^(?:l[ıiuü][kğ])?(?:l[ae]r)?(?:[ıiuü]m[ıiuü]z)?(?:[ns]?[ıiuü])?(?:n?[ıiuü]?n|n[ıiuü]|[ny]?[ae]|n?[dt][ae]n?|[yn]?l[ae]|n?c[ae]|[dt][ae]ki)?$/;
/** `-ma` ile biten eylem adının ardından gelen: `açıklama` + `mış`, `dığı`, `yan`. Ardı ad gibi çekilir. */
const EYLEM_EKI = /^(?:m[ıi]ş|y[ae]n|d[ıi][kğ]|y[ae]c[ae][kğ])/;
const [CEKIMLI_EN_AZ, KOK_EN_AZ, EK_EN_COK] = [7, 4, 12];
/** `w` (`katla` biçiminde) köklerden birinin çekimli biçimi mi? Yedi harften kısa sözcükte hiç: kısa adlar da köke benzer. */
export function cekimliMi(w: string, kokler: ReadonlySet<string>): boolean {
  if (w.length < CEKIMLI_EN_AZ) return false;
  for (let i = Math.max(KOK_EN_AZ, w.length - EK_EN_COK); i < w.length; i++) {
    const [kok, ek] = [w.slice(0, i), w.slice(i)];
    const eylem = /m[ae]$/.test(kok) && (kokler.has(kok) || kokler.has(kok + (kok.endsWith("a") ? "sı" : "si"))) && EYLEM_EKI.test(ek) && EK.test(ek.replace(EYLEM_EKI, ""));
    if (eylem || (kokler.has(kok) ? EK.test(ek) : kok.endsWith("ğ") && EK.test(ek) && kokler.has(`${kok.slice(0, -1)}k`))) return true;
  }
  return false;
}
/** Sayıya bitişik yazılan: sıra ve durum ekleri, ölçü. */
const SAYI_EKI = /^(?:[ıiuü]?nc[ıiuü](?:s[ıiuü])?|[yns]?[ıiuüae]|n?[ıiuü]n|[dt][ae]n?|l[ıiu]k|l[ae]r|er|şer|ve|tl|gr|kg|mg|ml|lt|cm|mm|cc|gb|mb|saat|gün|ay|yıl|adet)$/;
/** Sayıdan ayrı yazılan sıra eki ve ölçü: `61 inci`, `500 gr`. */
const SAYI_ARDI = /^(?:[ıiuü]?nc[ıiuü]|tl|gr|kg|mg|ml|lt|cm|mm|cc|gb|mb)$/;
export const AYLAR = "ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık";
const AY = kumele(AYLAR.replaceAll("|", " "));
/** Büyük harfle yazılınca yalnız bir numaranın (ya da birbirinin) yanında görünenler: `Ek Madde 1`, `Geçici 2`. */
const NUMARALI = kumele("ek geçici madde maddesi maddesinin maddenin kısım bölüm bölümü bölümünün bent bendi bendinin fıkra fıkrası tablo");
/** Komşu aranırken atlananlar: `deniz ve […]`, `hekim olan deniz`. */
const BAGLAC = kumele("ve ile veya ya da hem olan");
/** Kesin işaretin yanındaki ad burada biter. */
const AD_BITIREN = kumele("ve ile veya ya da hem olan olarak için bu bir tarafından hakkında");
/** Ardından ad gelen ve önünden ad geçen kesin işaretler: yanlarındaki sözcük olağan da olsa addır. */
const ADDAN_ONCE = kumele("sayın dr prof doç op opr uzm dt dyt ecz psk fzt av vet");
const ADDAN_SONRA = /^(?:isimli|adlı|rumuzlu|lakaplı|(?:adında|isminde)(?:ki)?|(?:hanım|bey)(?:efendi)?(?:[ıiae]|[ıi]n|den|dan|l[ae]|nin|ye|yi)?)$/;
/** Kişiyi gösteren söz: yanındaki belirsiz sözcük addır (`deniz hanım`, `kaya isimli`). */
const kisiSozuKur = (ek: readonly string[]): RegExp => new RegExp(
  "^(?:isimli|adlı|adında(?:ki)?|isminde(?:ki)?|(?:adı|ismi)(?:n[ıiae]|n[ıi]n|yl[ae])?|rumuzlu|lakaplı|sayın|(?:hanım|bey|hanımefendi|beyefendi|bay|bayan|kişi|şahıs|şahs|kullanıcı|vatandaş|çalışan|yönetici|temsilci|danışman|müdür|başkan|kurucu|ortağı|başvurucu|veteriner|kimyager|mühendis|hemşire|ebe|terapist|kuaför|berber|astrolog|antrenör|aktör|hoca|abla|abi|ağabey|usta|kardeş|teyze|amca|dayı|hala|anne|baba|oğlu|kızı|eşi|doktor|dr|prof|doç|uzm|op|dt|av|uzman|hekim|tabip|diyetisyen|psikolog|" +
    "fizyoterapist|avukat|eczacı|estetisyen|influencer|fenomen|sanatçı|şarkıcı|sunucu|sporcu|futbolcu|öğretmen|antrenör|eğitmen|gazeteci|yazar|youtuber|manken|oyuncu|ünlü|danışan|müşteri|hasta|öğrenci|sahibi|kurucusu|müdürü|yetkilisi" + ek.map((k) => `|${katla(k)}`).join("") + ")" +
    "(?:m|mız|miz|muz|müz|ımız|imiz|umuz|ümüz|s[ıiuü])?(?:[ıiuü]|[ıiuü]n|[yn][ıiuüae]|[ae]|n[ıiuü]n|[dt][ae]n?|l[ae])?)$",
);

// --- süzgeç --------------------------------------------------------------------------------------------------------------

/** İşlem sırasında maskenin yerini tutan özel alan karakterleri; girdidekiler baştan atılır. `A`: alıntı, `M`: gizli, `D`: gizli adres. */
const A = "\uE000";
const M = "\uE001";
const D = "\uE002";
/** Numara aranırken tutarın yerini tutar. */
const T = "\uE003";
/** Saklanan yazımların (`koru`) işaretleri: her yazım kendi işaretini taşır, adresin içinde yutulan işaret öbürlerinin yerini kaydırmaz. İşaret biterse yazım saklanmaz, süzülür. */
const [SAKLI_BAS, SAKLI_SON] = [0xe100, 0xf8ff];
const SAKLI = /[\uE100-\uF8FF]/g;
const SAKLI_MI = /^[\uE100-\uF8FF]$/;

/** Tırnak içi → `A`. Tırnağın yönü komşusundan okunur: bir bültende açan da kapayan da `“` ya da `"` olabilir. Kapanmayan tırnak `kendiSozu`ne ya da sona kadar, açanı kayıp tırnak cümlenin başına kadar gizler. */
function alintilariGizle(m: string, kendiSozu: RegExp | undefined): string {
  let cikti = "";
  let son = 0;
  let acik = -1;
  const sinirlar = kendiSozu === undefined ? [] : [...m.matchAll(kendiSozu)].map((e) => e.index);
  let s = 0;
  const kapat = (bas: number, bit: number): void => {
    cikti += m.slice(son, bas) + A;
    son = bit;
    acik = -1;
  };
  for (const e of m.matchAll(/["“”„«»]/g)) {
    const i = e.index;
    while (s < sinirlar.length && sinirlar[s]! < i) {
      if (acik !== -1 && sinirlar[s]! > acik) kapat(acik, sinirlar[s]!);
      s++;
    }
    const acar = /^(?:$|[\s([{/–—-])/.test(m.slice(Math.max(0, i - 1), i)) && /^\S/.test(m.slice(i + 1, i + 2));
    if (acik === -1) {
      if (e[0] === "»" || (!acar && (e[0] === "”" || /^(?:$|[\s.,;:!?)\]'’])/.test(m.slice(i + 1, i + 2))))) {
        const once = m.slice(son, i);
        kapat(son + Math.max(0, ...[...once.matchAll(/[.!?;:]\s|\n- /g)].slice(-1).map((x) => x.index + x[0].length)), i + 1);
      } else acik = i;
    } else if (!acar || e[0] === "”" || e[0] === "»") kapat(acik, i + 1);
  }
  if (acik !== -1) kapat(acik, sinirlar.find((x) => x > acik) ?? m.length);
  return (cikti + m.slice(son)).replace(/(?<![\p{L}\p{N}])['‘’`´](?=[^\s'‘’`´])[^'‘’`´\n]{1,200}['’`´](?![\p{L}\p{N}])/gu, A);
}

/** Madde numarası ve bentleri: içindeki eğik çizgi yol değildir. */
const BENTLI = /^\(?[0-9]{1,3}\/[0-9]{1,2}(?:[-/,]\p{Ll}(?!\p{L}))+[.,;:)]*$/u; // `7/3-a/b`
const ADRES = /[@#_\\~]|:\/\/|(?:^|[^\p{L}\p{N})])\/\p{L}|\p{L}\/[^\s/]*\/\p{L}|\p{L}\.(?:\p{Ll}{2}|\p{Lu}{2})/u;
const ALAN_ADI = /www|https?:|[\p{L}\p{N}-]\.(?:com|net|org|gov|edu|bel|tr|info|biz|shop|store|online|site|app|me|be|co|io|tv|ee|gl|gen|av|dr|k12)(?![\p{L}\p{N}])/iu;
/** Adresin altındaki satırın başında durup adresin devamı olmayan sözcükler. */
const DEVAM_DEGIL = kumele("adresli adresinde adresindeki adresinden adresi isimli adlı uzantılı internet web sitesi sitesinde sitesindeki sitesinin üzerinden üzerinde ve ile veya");
/** Uzun dizide sayılmayan yazımlar: tarih, dosya numarası, yıl aralığı, yüzde. */
const TANINAN_SAYI = /(?<![0-9/])(?:[0-9]{1,2}[./-][0-9]{1,2}[./ -](?:19|20)[0-9]{2}|(?:19|20)[0-9]{2} ?\/ ?[0-9]{1,6}|(?:19|20)[0-9]{2} ?[-–—] ?(?:19|20)[0-9]{2})(?![0-9])|% ?(?:100|[0-9]{1,2})(?![0-9])/g;
/** `77/12`: yanında başka sayı yoksa tanınır, `532 12/34 56/7` bir numaradır. */
const MADDE_NO = /(?<![0-9/])[0-9]{1,3}\/[0-9]{1,2}(?![0-9/])/g;
const TUTAR = /₺ ?[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{1,2})?(?![0-9])|(?<![0-9.,])[0-9]{1,3}(?:[.,][0-9]{3})+(?:,[0-9]{1,2})?(?=(?:[.,]-)?[ \n]?-?[ \n]?(?:TL|₺|Türk [Ll]irası|lira))/g;
/** Aradaki im ne olursa olsun tek dizi: numara `-`, `*`, `—`, ` -- `, ` ... ` ile de bölünür. */
const DIZI = /[0-9](?:[^\p{L}\p{N}\uE000-\uF8FF]{0,6}[0-9])*/gu;

const haneler = (s: string): number => s.replace(/[^0-9]/g, "").length;

/** Yedi ve daha çok haneli dizi telefon, kimlik ya da hesap numarası olabilir mi? Tanınan yazımlar düşülür; kalan ancak kanun numarası ya da madde listesiyse (`61, 62, 63`; tek başına artan, `7/1`in yanında her sırada) numara sayılmaz. */
function numaraMi(dizi: string): boolean {
  if (haneler(dizi) < 7) return false;
  const parcalar = dizi
    .split(/[,;]/)
    .map((p) => p.replace(TANINAN_SAYI, " "))
    .filter((p) => haneler(p) > 0);
  const kalan = parcalar
    .filter((p) => haneler(p.replace(MADDE_NO, " ")) > 0)
    .map((p) => p.replace(/[^0-9]{1,8}$|^[^0-9]{1,8}/g, ""));
  if (kalan.reduce((n, p) => n + haneler(p), 0) < 7) return false;
  if (kalan.length < parcalar.length && kalan.every((p) => /^[1-9][0-9]?$/.test(p))) return false; // `7/1, 7/2; 9, 28; 26`
  const [dortlu, artan] = [kalan.every((p) => /^[1-9][0-9]{3}$/.test(p)), kalan.every((p, i) => /^[1-9][0-9]{0,2}$/.test(p) && (i === 0 || Number(p) > Number(kalan[i - 1])))];
  return !dortlu && !artan;
}

/** Sözcüğe bakmadan gizlenenler: adres, yol, uzun numara. Tireyle bölünmüş sözcük burada birleşir. */
function parcalariGizle({ olagan }: Sozluk, m: string): string {
  const tutarlar: string[] = [];
  return m
    .replace(/ ?[([{] ?at ?[)\]}] ?/g, "@")
    .replace(/ ?[([{] ?(?:nokta|dot) ?[)\]}] ?/g, ".")
    .replace(/ ?\. ?(?=(?:com|net|org|gov|edu|bel|info|biz)(?![\p{L}\p{N}]))/gu, ".") // `ornek . com`
    .replace(/([@#]) (?=\S)/g, "$1")
    .replace(/(\p{L})-[ \n]{1,2}(?=\p{Ll})/gu, "$1")
    .replace(/\S+/gu, (p) => {
      if (BENTLI.test(p)) return p;
      if (ADRES.test(p) || ALAN_ADI.test(p)) return D;
      if (!/\p{L}[/-]\p{L}/u.test(p)) return p;
      let [bas, son] = [0, p.length]; // sondan sayılır: `[…]+$` kalıbı uzun noktalamada kareseldir
      while (bas < son && "(\"'’[".includes(p[bas]!)) bas++;
      while (son > bas && ".,;:!?)\"'’]".includes(p[son - 1]!)) son--;
      return p.slice(bas, son).split(/[/-]/).every((w) => olagan.has(katla(w)) && !BUYUK_BAS.test(w)) ? p : p.slice(0, bas) + M + p.slice(son);
    })
    .replace(TUTAR, (t) => {
      tutarlar.push(t);
      return T;
    })
    .replace(DIZI, (dizi) => (numaraMi(dizi) ? M : dizi))
    .replace(/\uE003/g, () => tutarlar.shift()!);
}

/** `G` görünür, `M` gizli, `A` alıntı. Komşularına bakılana dek: `B` belirsiz küçük harfli sözcük, `C` cümle başındaki büyük harfli olağan sözcük. */
type Hal = "G" | "M" | "A" | "B" | "C";
/** `w`: kesmeden önceki kısım, `ek`: kesmeden sonrası (`katla` biçiminde). `ara`: önceki sözle arasındaki metin. */
type Soz = { ham: string; oz: string; w: string; ek: string; ara: string; buyuk: boolean; hal: Hal | null; obekte: boolean };
const SOZ = /[\uE000-\uE002\uE100-\uF8FF]|([\p{L}\p{M}\p{N}]+)(?:['’‘`´]([\p{L}\p{M}]+))?/gu;

/** Öbeğin son sözcüğü: kök + çekim eki; `k` ile biten kök yumuşar (`Yönetmelik` → `Yönetmeliği`). */
const ekliUyar = (w: string, kok: string): boolean => (w.startsWith(kok) || (kok.endsWith("k") && w.startsWith(`${kok.slice(0, -1)}ğ`))) && EK.test(w.slice(kok.length));

/** Baş harf ya da üç harfe kadar kısaltma; önceki söze bitişik ya da soyadıyla birlikte büyük yazılmış da olabilir. */
export const BAS_HARF = /(?:^|[\p{Ll}\p{N}])\p{Lu}\p{L}{0,2}$|^\p{Lu}+$/u;
/** Önceki söz bir ön ad ya da baş harf olabilir mi (`Hasan `, `H. `; bitişik yazılmış `üyesiHasan `, `üyesiH. `)? Uzun sözün ardındaki nokta cümle bitirir. */
function adinArdi(onceki: Soz | undefined, ara: string): boolean {
  if (onceki === undefined || onceki.obekte || onceki.hal === "G") return false;
  const parca = onceki.oz === M || onceki.oz === D; // sözcüğe bakılmadan gizlenen: `Kaya-M.`
  return (parca || /\p{Lu}/u.test(onceki.ham)) && (/^[\s-]+$/.test(ara) || ((parca || BAS_HARF.test(onceki.ham)) && /^\.[\s-]*$/.test(ara)));
}

/** Olağan bir sözcüğün çekimi mi (`görüşlerinde`, `niteliğe`)? */
function cekimMi(olagan: ReadonlySet<string>, w: string): boolean {
  for (let n = w.length - 1; n >= EN_KISA_KOK; n--) {
    const kok = w.slice(0, n);
    if ((olagan.has(kok) || (kok.endsWith("ğ") && olagan.has(`${kok.slice(0, -1)}k`))) && EK.test(w.slice(n))) return true;
  }
  return false;
}

/** `i`de başlayan öbeğin sözcük sayısı, yoksa 0. */
function obekBoyu({ obekler, olagan, kati }: Sozluk, s: readonly Soz[], bas: number): number {
  const bul = (i: number): Obek | undefined => (s[i] === undefined ? undefined : obekler.get(s[i]!.w.slice(0, 4))?.find(({ sozler, ekli }) =>
    sozler.every(({ w, buyuk }, n) => {
      const x = s[i + n];
      if (x === undefined || (buyuk && !x.buyuk) || (kati && /\p{Ll}\p{Lu}/u.test(x.ham)) || (n > 0 && !/^,?\s+$/.test(x.ara))) return false;
      return n < sozler.length - 1 ? x.w === w && x.ek === "" : EK.test(x.ek) && (x.w === w || (ekli && ekliUyar(x.w, w)));
    }),
  ));
  const [i, uyan] = [bas, bul(bas)];
  const boy = uyan?.sozler.length ?? 0;
  // Öbeğin ilk sözü soyadı olabilir: `Hasan Uygun olarak`, `Hasan Yeşil Tahvil`.
  if (kati && boy > 1 && s[i]!.buyuk && (!s[i + 1]!.buyuk || bul(i + 1) !== undefined) && adinArdi(s[i - 1], s[i]!.ara)) return 0;
  if (boy !== 1 || i === 0) return boy;
  // Tek sözcük (`Kanun`, `Bir`) soyadı da olabilir: gizli bir sözün hemen ardında öbek sayılmaz. Ek almış ya da ardından sayı gelen mevzuat sözü (`… Tebliği`, `… Kanun’un 5`) soyadı değildir.
  // Kısaltma noktası (`Dr. Bir`) cümle bitirmez.
  const onceki = s[i - 1]!;
  const { ara, w } = s[i]!;
  if (kati && adinArdi(onceki, ara)) return 0;
  if (uyan!.ekli && (w !== uyan!.sozler[0]!.w || !onceki.buyuk || /^[0-9]{1,3}(?![0-9])/.test(s[i + 1]?.w ?? ""))) return 1;
  return onceki.hal === "G" || /^[0-9]/.test(onceki.w) || olagan.has(onceki.w) || /[!?:;…)\n]/.test(ara) || (ara.includes(".") && onceki.w.length > 3) ? 1 : 0;
}

const RAKAM = /^[0-9]+$/;

const ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz";

/** Tek harf bent ya da numara işareti mi? `ard`: harften sonraki metin. `bagli`: numaranın (`4/B`) ya da numarayla başlayan bent dizisinin (`7/1-a, b`) harfi; `yalin`: ayraçtaki (`(A)`) ya da numaranın önündeki. */
function bentTuru(s: readonly Soz[], i: number, ard: string): "bagli" | "yalin" | null {
  const { ara, oz } = s[i]!;
  const [onceki, ikiOnceki, sonraki] = [s[i - 1], s[i - 2], s[i + 1]];
  const kucuk = /^\p{Ll}$/u.test(oz);
  if (ard.startsWith(")(") || ara.endsWith(")(")) return null; // harf harf ad: `(d)(e)(n)`
  if (RAKAM.test(onceki?.oz ?? "") && /^\s?[-/]\s?$/.test(ara)) return "bagli"; // `7/1-a`, `5/A`
  const bent = (x: Soz | undefined): boolean => x?.hal === "G" && /^\p{Ll}$/u.test(x.oz) && ALFABE.indexOf(x.oz) < ALFABE.indexOf(oz); // bentler artar, addaki harfler artmaz
  if (kucuk && ((bent(onceki) && /^\s?[,/]\s?$/.test(ara)) || (onceki?.w === "ve" && bent(ikiOnceki) && /^\s+$/.test(ara + onceki.ara)))) return "bagli"; // `7/1-a, b ve c`
  if (ard.startsWith(")") && (ara.endsWith("(") || (kucuk && /(?:^|\s)$/.test(ara)))) return "yalin"; // `(A)`, `a)`
  return /^[0-9]/.test(sonraki?.oz ?? "") && (/^[-/]$/.test(ard) || (/^[mEK]$/.test(oz) && /^\. ?$/.test(ard))) ? "yalin" : null; // `A/9`, `m. 61`, `E. 2020/1`
}

/** Yalın harfin çekim eki (`katla` biçiminde): `(a’nın)`, `(b’den)`. `EK`ten dardır: `lara`, `ina` gibi kısa soyadı da ona uyar. */
const YALIN_BENT_EKI = /^(?:n?[ıiuü]n|d[ae](?:n|ki)?|y?[ae]|y?[ıiuü]|yl[ae]|d[ıiuü]r)$/;
/**
 * Numaraya bağlı harfin yapım ve çekim ekleri: `4/B’li`, `4/a’lılar`, `50/d’ye`, `5/A’sındaki`, `7/1-c’nci`. Önündeki sayı onun bent olduğunu gösterir, liste bu yüzden geniştir. ÖLÇÜLDÜ (28 Aralık 2026): 20.896 yerel karar ve
 * 91.344 mevzuat metninde bağlı bende gelen 10 ek (31 yer) ile ünlüyle biten sayılara gelenler (2.581 yer; üleştirme eki `şer` ve yazım yanlışı dışında).
 */
const BAGLI_BENT_EKI = /^(?:l[ıiuü][kğ]?)?(?:[ıiuü]?nc[ıiuü])?(?:l[ae]r)?(?:[sn]?[ıiuü])?(?:n?[ıiuü]n|n?[dt][ae](?:n|ki(?:l[ae]r)?(?:n?[ıiuü]n|n?[ae]|n?[ıiuü]|n?d[ae]n?)?)?|[yn]?[ae]|[yn]?[ıiuü]|[yn]?l[ae]|[ıiuü]?nc[ae])?(?:y?d[ıiuü]r?|ys[ae]|ym[ıiuü]ş)?$/;
/** Ek harfin adına uyuyor mu? Harf adları ünlüyle biter (`de`, `ka`): ek `t` ile başlamaz ve ilk ünlüsü ona uyar. `D’tan`, `D’un` ek değil, kısa soyadıdır. `h` ve `k` iki türlü okunur; büyük harfte `I` ile `İ` karışır, ayrılmaz. */
function harfeUyarMi(harf: string, ek: string): boolean {
  const unlu = /[aeıioöuü]/.exec(ek)?.[0] ?? "";
  if (/[ae]/.test(unlu) && !/[hk]/.test(harf) && (unlu === "a") !== /[aıou]/.test(harf)) return false;
  return !ek.startsWith("t") && (!/[ıiuü]/.test(unlu) || /[uü]/.test(unlu) === /[oöuüq]/.test(harf));
}
/**
 * Tek harfin kesmeden sonrası ek mi? Değilse söz kesmeli bir soyadıdır (`(D’Uydurmasoy)`). Bağlı harfte küçük harfli ek yeter; ek büyük harfle (`5/A’NIN`) ya da harf numaradan boşluklu tireyle ayrı (`5 - a’nın`) yazıldıysa söz
 * sıra numaralı bir ad da olabilir (`5 - D’TAN`, `5 - D’SILA`): ek harfe de uymalıdır, boşluklu tirede yalnız çekim eki sayılır. Yalın harfte ikisi de küçük olmalı ve uymalıdır.
 */
function bentEkiMi({ ham, oz, w, ek, ara }: Soz, tur: "bagli" | "yalin"): boolean {
  if (ek === "") return true;
  const yazilan = ham.slice(oz.length + 1);
  const kucuk = /^\p{Ll}+$/u.test(yazilan);
  if (tur === "yalin") return kucuk && /^\p{Ll}$/u.test(oz) && YALIN_BENT_EKI.test(ek) && harfeUyarMi(w, ek);
  const ayri = /\s-|-\s/.test(ara);
  return (ayri ? YALIN_BENT_EKI : BAGLI_BENT_EKI).test(ek) && ((kucuk && !ayri) || ((kucuk || /^\p{Lu}{2,}$/u.test(yazilan)) && harfeUyarMi(w, ek)));
}

/** Sözcük kesin olarak cümle başında mı? Noktadan önceki söz görünür olmalıdır: gizlenmiş kısaltmanın (`Dr. Ad`) noktası cümle bitirmez. */
function cumleBasiMi(s: readonly Soz[], i: number): boolean {
  if (i === 0 || /\n[-–•*] ?$/.test(s[i]!.ara)) return true;
  const { hal, w } = s[i - 1]!;
  return hal === "G" && w.length > 2 && !/^[0-9]/.test(w) && /^["')\]]*[.!?…]["')\]]*\s+$/.test(s[i]!.ara);
}

function sozcukHali({ olagan, belirsiz, kokler, kati, cekimler, gorunur }: Sozluk, s: readonly Soz[], i: number, ard: string): Hal {
  const { oz, w, ek, ara, buyuk } = s[i]!;
  const [onceki, sonraki] = [s[i - 1], s[i + 1]];
  if (oz === A) return "A";
  if (oz === M || oz === D) return "M";
  if (onceki?.oz === A && /^['’]?$/.test(ara) && EK.test(w)) return "A"; // `“…”nın`: alıntının eki
  if (ara === "" && onceki !== undefined) return "M";
  const sayi = /^(?:ve)?[0-9]+(.*)$/u.exec(w); // `ve77/12`, `7/1ve`: arası açılmamış
  if (/^[0-9]{1,2}\p{Ll}$/u.test(oz) && ek === "" && ara === "/" && RAKAM.test(onceki?.oz ?? "")) return "G"; // `7/3a`
  if (sayi !== null) return [sayi[1]!, ek].every((e) => EK.test(e) || SAYI_EKI.test(e)) ? "G" : "M";
  if (/^\p{L}$/u.test(oz)) {
    const tur = bentTuru(s, i, ard);
    return tur !== null && bentEkiMi(s[i]!, tur) ? "G" : "M";
  }
  if (!/^\p{L}+$/u.test(w) || !EK.test(ek)) return "M";
  if (onceki?.oz === D && /^\s*\n\s*$/.test(ara) && !DEVAM_DEGIL.has(w)) return "M"; // satır sonunda bölünmüş adresin kalanı
  if (SAYI_ARDI.test(w) && RAKAM.test(onceki?.w ?? "") && /^\s$/.test(ara)) return "G";
  if (ek === "" && gorunur?.test(w)) return "G";
  if (!buyuk) return /\p{Lu}/u.test(oz) ? "M" : olagan.has(w) ? "G" : belirsiz.has(w) ? (ek === "" ? "B" : "M") : ek === "" && cekimliMi(w, kokler) ? "G" : ek === "" && cekimler && cekimMi(olagan, w) ? "B" : "M";
  const yanlar = [[onceki, ara], [sonraki, ard]].flatMap(([x, bosluk]) => (typeof x === "object" && /^[\s-]+$/.test(bosluk as string) ? [x] : []));
  const adArdi = kati ? adinArdi(onceki, ara) : onceki?.hal === "M" && onceki.buyuk && /^\s+$/.test(ara); // `Örnekad Ekim 2026`
  if (AY.has(w) && !adArdi && yanlar.some((x) => (x === onceki ? /^(?:[1-9]|[12][0-9]|3[01])$/ : /^(?:19|20)[0-9]{2}$/).test(x.w))) return "G";
  if (NUMARALI.has(w) && !(kati && adArdi) && yanlar.some((x) => /^[0-9]/.test(x.w) || NUMARALI.has(x.w))) return "G";
  return !kati && ek === "" && (olagan.has(w) || (!belirsiz.has(w) && cekimliMi(w, kokler))) && cumleBasiMi(s, i) ? "C" : "M";
}

/** `i`nin o yöndeki komşusu, en çok üç bağlaç atlanarak: `deniz ve […]`. */
function komsu(s: readonly Soz[], i: number, yon: 1 | -1): Soz | undefined {
  let j = i + yon;
  for (let n = 0; n < 3 && BAGLAC.has(s[j]?.w ?? ""); n++) j += yon;
  return s[j];
}

/** Kesin işaretin (`dr.`, `isimli`) yanındaki en çok iki sözcük, sözlükte olağan olsa da gizlenir. Gizli söze, alıntıya, öbeğe ya da adı bitiren sözcüğe varınca durur. */
function kesinIsaretler(s: readonly Soz[]): void {
  const gizle = (i: number, yon: 1 | -1): void => {
    for (let n = 1; n <= 2; n++) {
      const x = s[i + n * yon];
      const ara = (yon === 1 ? x : s[i + (n - 1) * yon])?.ara ?? "";
      if (x === undefined || !(yon === 1 && n === 1 ? /^\.?\s{0,2}$/ : /^\s+$/).test(ara) || x.obekte || !/^[GBC]$/.test(x.hal!) || !/^\p{L}{2,}$/u.test(x.w) || AD_BITIREN.has(x.w)) return;
      x.hal = "M";
    }
  };
  s.forEach((x, i) => {
    if (ADDAN_ONCE.has(x.w)) gizle(i, 1);
    if (ADDAN_SONRA.test(x.w)) gizle(i, -1);
  });
}

/** `m`: alıntıları ve parçaları gizlenmiş metin. */
function suz(z: Sozluk, m: string): string {
  const s: Soz[] = [];
  let son = 0;
  for (const e of m.matchAll(SOZ)) {
    const oz = e[1] ?? e[0];
    s.push({ ham: e[0], oz, w: katla(oz), ek: katla(e[2] ?? ""), ara: m.slice(son, e.index), buyuk: BUYUK_BAS.test(oz), hal: SAKLI_MI.test(oz) ? "G" : null, obekte: false });
    son = e.index + e[0].length;
  }
  for (let i = 0; i < s.length; ) {
    const n = obekBoyu(z, s, i);
    for (const x of s.slice(i, i + n)) Object.assign(x, { hal: "G", obekte: true });
    i += n || 1;
  }
  s.forEach((x, i) => (x.hal ??= sozcukHali(z, s, i, s[i + 1]?.ara ?? m.slice(son))));
  kesinIsaretler(s);
  const gosterir = (x: Soz | undefined): boolean => x !== undefined && (x.hal === "G" ? z.kisiSozu.test(x.w) : x.hal !== "C"); // yanındaki belirsiz sözcüğün ad olduğunu
  const gizliMi = (x: Soz, i: number): boolean => {
    const sonraki = s[i + 1];
    if (x.hal === "B") return gosterir(komsu(s, i, -1)) || gosterir(komsu(s, i, 1)) || /^taraf[ıi]n(?:dan|ca)$/.test(sonraki?.w ?? "");
    return x.hal === "M" || (x.hal === "C" && sonraki !== undefined && /^[\s,-]+$/.test(sonraki.ara) && (sonraki.hal === "M" || (sonraki.hal === "G" && z.kisiSozu.test(sonraki.w)))); // `Berber […]`, `Berber isimli`: cümle başındaki soyadı
  };
  /** Bilinmeyen im atılır; iki sözü bitiştirecekse yerine boşluk konur (`3☆5` → `3 5`). */
  const temiz = (ara: string): string => {
    const t = ara.replace(/[^\s.,;:!?…()[\]{}%‰/\-–—•*+=&°₺$€'’"“”„«»×→±≤≥<>]/gu, "");
    return t === "" && ara !== "" ? " " : t;
  };
  let cikti = "";
  let onceki = "";
  s.forEach((x, i) => {
    const yazi = x.hal === "A" ? ALINTI : gizliMi(x, i) ? GIZLI : x.ham;
    const maske = yazi === ALINTI || yazi === GIZLI;
    if (maske && yazi === onceki && !(/\n[-–•*]/.test(x.ara) || (/[.!?;:]\s/.test(x.ara) && s[i - 1]!.w.length > 3))) return; // yan yana maskeler tektir
    // Gizlenen unvanın kısaltma noktası (`A.Ş. hakkında`) da gider: kişi mi şirket mi olduğu anlaşılmasın.
    cikti += temiz(onceki === GIZLI && !x.buyuk ? x.ara.replace(/^\./, "") : x.ara) + yazi;
    onceki = maske ? yazi : "";
  });
  return cikti + temiz(m.slice(son));
}

// Maskeden artan sayılar. Süzülmüş metinde çalışır ve sayıyı `[…]` yapmaktan başka bir şey yapmaz: adresin, sokağın ya da numaranın adı gizlenmiş, sayısı kalmış olabilir.
/** Bir sayı: `76/A`, `50-54`, `11-A`, `224355`. */
const SAYI = /[0-9]+(?:[.,/-][0-9]+)*(?:[/-]?\p{L}(?!\p{L}))?/gu;
const TARIH_YA_DA_SAYILI = /^(?:[0-9]{1,2}[./-][0-9]{1,2}[./-](?:19|20)[0-9]{2}|(?:19|20)[0-9]{2}\/[0-9]+)$/;
const OLCULU = /^[.,]?-?[ \n]?(?:TL|₺|%|[GMK]B(?!\p{L}))/u;
/** `?` cümle de bitirir: ancak ardı ya da önü bitişikse sorgudur. */
const SORGU_ONU = /(?:[=&]\n?|\?)$/;
const SORGU_ARDI = /^\n?(?:[=&]|\?(?:[\p{L}\p{N}]|\n?\[…\](?:\n?[=&]|[^\s])))/u;
/** Kapı numarasından adres sözüne kadar: yalnız maske ve im (`DAR`), ya da araya giren en çok dört sözcük (`GENIS`). Yeni maddeye geçmez. */
const DAR = /^(?:(?!\n[-–•*])[^\p{L}]){0,80}(?:adres|faaliyet)/u;
const GENIS = /^(?:(?:(?!\n[-–•*])[^\p{L}]){1,40}\p{L}{1,20}){0,4}(?:(?!\n[-–•*])[^\p{L}]){1,40}(?:adres|faaliyet)/u;
const KAPI_NO = /^[0-9]{1,5}(?:-[0-9]{1,5})?(?:[/-]?\p{L})?$/u;
/** Sokak numarasının ardında kapı numarası: `325. […]:11-A`. */
const KAPI_ARDI = /^[^\p{L}:;]{0,60}:(?<=\[…\] ?:)[ \n]?[0-9]/u;
const YILDIZ_ONU = /\*[ *]{0,2}\*[ (-]{0,2}$/;
const YILDIZ_ARDI = /^[ )-]{0,2}\*[ *]{0,2}\*/;
/** Cep, çağrı merkezi ya da sıfırla başlayan alan kodu; ardında numaranın gizlenmiş kalanı durur. */
const TELEFON_ONU = /^(?:0?(?:5(?:0[15-7]|[34][0-9]|5[1-59]|61)|444|850)|0[2-5][0-9]{2})$/;

/** `i`, `j`: sayının başı ve sonu. Önce bitişiğindeki birkaç karaktere, ancak gerekirse adres sözüne kadar bakılır. */
function artikMi(m: string, i: number, j: number): boolean {
  const [sayi, once, ard] = [m.slice(i, j), m.slice(Math.max(0, i - 12), i), m.slice(j, j + 12)];
  if (TARIH_YA_DA_SAYILI.test(sayi) || OLCULU.test(ard) || /[%₺] ?$/.test(once)) return false;
  if (SORGU_ONU.test(once) || SORGU_ARDI.test(ard)) return true;
  if (YILDIZ_ONU.test(once) || YILDIZ_ARDI.test(ard)) return true;
  if (TELEFON_ONU.test(sayi) && /^[ )./-]{0,3}(?:\[…\]|\*)/.test(ard)) return true;
  if (/^[2-5][0-9]{2}$/.test(sayi) && once.endsWith("(") && /^\)[ .-]{0,2}(?:\[…\]|\*)/.test(ard)) return true;
  if (/\[…\] ?:[ \n]?$/.test(once) && /(?<!\p{L})adres\p{L}*[^\p{L}]{0,60}$/u.test(m.slice(Math.max(0, i - 80), i))) return true; // `adresi […]:76/A`
  const kalan = m.slice(j, j + 260);
  if (!/adres|faaliyet/.test(kalan)) return false;
  const dar = DAR.exec(kalan)?.[0].includes(GIZLI) ?? false;
  if (/(?:\[…\] ?:|(?<!\p{L})(?:[Nn][Oo]|[Nn]umara) ?[:.]?)[ \n]?$/u.test(once) && GENIS.test(kalan)) return true;
  if (dar && /(?:(?<![0-9]):|\[…\][.,]?)[ \n]?$/.test(once)) return true;
  return KAPI_NO.test(sayi) && KAPI_ARDI.test(kalan) && GENIS.test(kalan);
}

const artiklariGizle = (m: string): string => m.replace(SAYI, (sayi, i: number) => (artikMi(m, i, i + sayi.length) ? GIZLI : sayi));

/** Benzer imler tekleşir (`‑` → `-`, `∕` → `/`, `＠` → `@`), görünmeyen karakterler atılır, satır sonları ve boşluklar tekleşir: sonraki kalıplar yan yana iki boşluk görmez. Metni bölmeden önce de çağrılabilir, ikinci kez çağrılması bir şey değiştirmez. */
export function metniDuzenle(metin: string): string {
  return metin
    .normalize("NFC")
    .replace(/[\uFE50-\uFE6B\uFF01-\uFF20\uFF3B-\uFF40\uFF5B-\uFF5E]/g, (im) => im.normalize("NFKC"))
    .replace(/[\u2010-\u2012\u2043\u2212]/g, "-")
    .replace(/[\u2044\u2215\u29F8]/g, "/")
    .replace(/[\u2024\u3002]/g, ".")
    .replace(/[\u00AD\u061C\u200B-\u200F\u2060-\u2064\uFEFF\uE000-\uF8FF]/g, "")
    .replace(/\r\n?|[\f\v\u0085\u2028\u2029]/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/''|’’|‘‘/g, '"')
    .replace(/\n{3,}/g, "\n\n");
}

/** Süzgeci kurar; sözlük bir kez açılır. Büyük sözlük `gomuluJson(json, (ham) => suzgecKur(ham, …))` ile ilk kullanımda kurulur. */
export function suzgecKur(ham: HamSozluk, { kendiSozu, alintiyiGizle = true, kisiSozleri = [], koru, kokler = new Set(), kati = false, cekimler = false, gorunur }: SuzgecSecenekleri = {}): (metin: string) => string {
  const z = sozlukKur(ham, kisiSozleri, kokler, kati, cekimler, gorunur);
  return (metin) => {
    const saklanan: string[] = [];
    const sakla = (yazi: string): string => (saklanan.length > SAKLI_SON - SAKLI_BAS ? yazi : String.fromCharCode(SAKLI_BAS + saklanan.push(yazi) - 1));
    const duz = metniDuzenle(metin); // belgenin kendi özel alan karakterleri burada atılır
    const m = koru?.(duz, sakla) ?? duz;
    const s = artiklariGizle(suz(z, parcalariGizle(z, alintiyiGizle ? alintilariGizle(m, kendiSozu) : m)));
    return saklanan.length === 0 ? s : s.replace(SAKLI, (isaret) => saklanan[isaret.charCodeAt(0) - SAKLI_BAS]!);
  };
}
