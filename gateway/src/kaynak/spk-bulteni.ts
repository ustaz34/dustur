// SPK bülteni → kararlara bölünmüş, kapalı sözlükten geçmiş metin (Tur 22). Saf modül: ağ, saat, günlük yok.
//
// BÖLÜM. Bülten harfli bölümlere (`C. SUÇ DUYURUSU, …`), bölüm numaralı kararlara, karar da ayrı kararlar sayıyorsa `a)`, `b)` altlarına ayrılır. Her biri ayrı bölümdür; başlığı kapınındır: yeri (`C.1.a`), bölümün adı ve
// kararda geçen konular, hepsi kapalı listeden. Harfli bölümü bulunmayan bülten tek bölüm olarak süzülür.
//
// METİN. Ad aranmaz, yalnız bilinen sözcük gösterilir (`kapali-sozluk.ts`; sözlük Reklam ve karar sözlükleri ile `spk-sozluk.json`, üreten `scripts/spk-sozluk.mjs`). Buraya özgü olan: tebliğ numarası, binlik ayraçlı tutar, şirket
// eki ve ekiyle biten unvanın içindeki türü söyleyen sözler görünür (`[…] Yatırım Menkul Değerler AŞ`), ardında ek olmayan unvan görünmez. Büyük harfle başlayan söz cümle başında da açılmaz, yalnız bilinen öbeğin içinde
// görünür; bilinmeyen büyük harfli sözün ya da baş harfin ardındaki tek söz soyadı sayılır (`kati`). Kararın yönünü söyleyen sözün (`olumlu`) ardı gizliyse o da gizlenir. Tırnak içi ancak mevzuat ya da belge sözüyse okunur: rumuz, hesap ve kanal adı gizlidir.
//
// TABLO. PDF'ten tablo hücre hücre, satırları kırılarak çıkar. Paragraf olmayan satırlar tablodur ve ancak şirketlerin ya da fonların listesi olduğu anlaşılıyorsa verilir. Tek kişi işareti (`Ad SOYAD`, 11 haneli kimlik, «kişi» başlığı)
// tablonun bütününü kapatır; ne olduğu anlaşılmayan tablo da kapalıdır. Verilmeyenin yerine türü, sayılabiliyorsa sayısı, anılan mevzuatın numarası ve suçun kanundaki adı yazar.
//
// YAPTIRIM TABLOSU. Yaptırımlar bölümünde hiçbir satır, öbür bölümlerde yaptırım sözü geçen kararın satırları verilmez (söz listesi kapalıdır, bilinmeyen sözle yazılan yaptırım kaçabilir): satırın kişinin mi şirketin mi olduğu tahmin edilmez. Yerine sahibini söylemeyen özet yazar: tabloda geçen farklı tutarlar ve süreler (küçükten büyüğe, bir kez), anılan maddeler.
// Okunamayan süre ya da tutar varsa söylenir. Yaptırım kararında yüklemi olmayan her paragraf tablodur (dipnot ve giriş dışında); yüklemi olan cümlede tutar görünür, ad ve ardındaki unvan görünmez. Kararın yaptırım
// kararı olduğunu bölümü söyler; duyuruda, harfsiz ve başlığı tanınmayan bölümde sözleri. Tanınan öbür bölümde sözü geçen ya da kararsız kalınan tablonun satırı yine verilmez, ama adı «Tablo verilmedi»dir.
//
// RESİM SAYFA. Bir sayfası resim olabilen bültende (`eksik`) tablonun başlığı resimde kalmış olabilir: hiçbir tablo verilmez.

import { inflateRawSync } from "node:zlib";

import { maskele } from "../arsiv/normal";
import { gomuluJson } from "../gomulu-json";
import { tekSatir } from "../metin-kesimi";
import { trKucuk } from "../turkce";
import { bultenMetni, type BultenBolumu } from "./bulten";
import { AdaptorHatasi } from "./hata";
import { AYLAR, BAS_HARF, cekimliMi, GIZLI, metniDuzenle, suzgecKur, type HamSozluk } from "./kapali-sozluk";
import { sayilariSuz } from "./karar-sayilari";
import kararSozlugu from "./karar-sozluk.json?raw";
import { NUMARA_DOGRULANMADI } from "./reklam-bulteni";
import reklamSozlugu from "./reklam-sozluk.json?raw";
import spkSozlugu from "./spk-sozluk.json?raw";

// --- süzgeç --------------------------------------------------------------------------------------------------------------

type KararSozlugu = HamSozluk & { tekler: string; muaf: string };
type SpkSozlugu = { sikisik: string };
/** Sıkıştırılmış listeler, `suzgec`te açıldıkları sırayla, her biri bir satır. Her söz, öncekiyle ortak başının boyu (büyük harf: `A` 0, `B` 1) ve kalanıyla yazılıdır; `çğıöşü` yerine `!"#$%&` durur (`spk-sozluk.mjs: sikistir`). */
const listeleriAc = (sikisik: string): string[][] =>
  new TextDecoder()
    .decode(inflateRawSync(Uint8Array.from(atob(sikisik), (h) => h.charCodeAt(0))))
    .replace(/[!-&]/g, (h) => "çğıöşü"[h.charCodeAt(0) - 33]!)
    .split("\n")
    .map((liste) => {
      let onceki = "";
      return Array.from(liste.matchAll(/([A-Z])([^A-Z]*)/g), (e) => (onceki = onceki.slice(0, e[1]!.charCodeAt(0) - 65) + e[2]!));
    });

/** Yanındaki belirsiz sözcüğü ad yapan sözler. */
const KISI_SOZLERI = "üye başkan vekil denetçi şüpheli sanık hissedar murahhas komiser memur tanık şikayetçi".split(" ");
/** Bu boya kadar olan olağan sözcük, `muaf` dışında belirsizdir (`karar-suzgeci.ts`). */
const KISA = 5;
/** Ünlüsü `a`, `ı` ile yazılır. İlk ikisi köktür: `karşılanma` + `sına`, `karşılanmama` + `sına`. */
const EYLEM_EKLERI = "ma mama mıştır maktadır mamıştır mamaktadır mayacaktır maksızın madan".split(" ");
/** Kararın yönünü taşıyan eylemlerin olumlu ve olumsuz çekimleri birlikte bilinir: olumsuzu bilinmeyen eylem `olumlu […] karar verilmiştir` diye okunur. */
const eylemBicimleri = (eylemler: readonly string[]): string[] =>
  eylemler.flatMap((kok) => {
    const unlu = /([aeıioöuü])[^aeıioöuü]*$/.exec(kok)![1]!;
    const dar = "aı".includes(unlu) ? "ı" : "ou".includes(unlu) ? "u" : "ei".includes(unlu) ? "i" : "ü";
    return EYLEM_EKLERI.map((ek) => kok + ("aıou".includes(unlu) ? ek : ek.replaceAll("a", "e").replaceAll("ı", "i")).replace(/^m[ıi]şt[ıi]r$/, `m${dar}şt${dar}r`));
  });
/** Süzgecin gizleyeceği, hiçbir dilde olmayan söz: gizlenecek parçanın yerine yazılır. */
const GIZLENECEK = "Xq";
/** Gizlenecek sayının ya da ardı ad olmayan sözün yerine yazılan: küçük harflidir, ardındaki söz (`36******37 Şirket’in`, `… adlı grup`) bir adın devamı sayılmaz. */
const GIZLENECEK_SAYI = "xq";
/** Saklanan yazımların işaretleri (tamamlayıcı özel alan): sözlükten ve sayı süzgecinden olduğu gibi geçer, en sonda yazısına döner. */
const [SAKLI_BAS, SAKLI_SON] = [0xf0000, 0xffffd];
const SAKLI = /[\u{F0000}-\u{FFFFD}]/gu;
type Sakla = (yazi: string) => string;

/** `II-15.1`, `III-35/A.2`, `VII-128.8`. */
const TEBLIG_NO = /(?<![\p{L}\p{N}/-])(?:I{1,3}|IV|VI{0,3}|IX|X) ?- ?[0-9]{1,3}(?:\/[A-Z])?\.[0-9]{1,2}(?:\.[a-zA-Z0-9])?(?![\p{L}\p{N}])/gu;
const ILKE_NO = /(?<![\p{L}\p{N}])i-SPK[ .]{0,2}[0-9]{1,3}(?:\.[0-9]{1,3}){0,3}(?:\.[a-z](?![\p{L}\p{N}]))?/gu;
const SERI_NO = /(?<!\p{L})Seri ?: ?[IVX]{1,5} ?,? ?No ?: ?[0-9]{1,3}(?![0-9])/gu;
const PAY_GRUBU = /(?<![\p{L}\p{N}])\(?[A-E]\)? [Gg]rubu(?!\p{L})/gu;
/** `96/2261 s.k.`: karar numarası. */
const KISA_KARAR_NO = /(?<![0-9/])[0-9]{1,3}\/[0-9]{1,5} s\. ?k\./g;
/** Adı kısaltmayla yazılan kanunun numarası; sayı süzgeci yalnız `Kanun` sözünü tanır. */
const KANUN_NO = /(?<![0-9/.,-])[1-9][0-9]{3}(?=\ssayılı\s(?:SPKn|TTK|TCK)(?!\p{L}))/gu;
/** 6362 sayılı Kanun'un kurduğu ya da adıyla andığı kurumlar; unvanları öbür şirketlerinki gibi gizlenmez. */
const KANUNI_KURUM = /(?<![\p{L}\p{N}])(?:Borsa İstanbul|Merkezi Kayıt Kuruluşu|İstanbul Takas ve Saklama Bankası)(?=\sA\.? ?Ş)/gu;
/** Binlik ayraçlı sayı. Dört öbeği de 255'i aşmayan sayı internet adresi olabilir (`185.125.190.201`). */
const TUTAR = /(?<![\p{L}\p{N}.,/-])[1-9][0-9]{0,2}(?:\.[0-9]{3}){1,5}(?:,[0-9]{1,2})?(?![0-9]|[.,/-][0-9])/gu;
const ipMi = (sayi: string): boolean => sayi.split(".").length === 4 && !sayi.endsWith(".000") && sayi.split(".").every((x) => Number(x) <= 255);
/** Sayıyı numara yapan sözler: önündeki ya da ardındaki birkaç sözde. */
const NUMARA_ONU = /(?:kimlik|t\. ?c\.|(?<!\p{L})(?:tc|tckn|vkn|ykn)(?!\p{L})|vergi|sicil|pasaport|telefon|(?<!\p{L})(?:tel|gsm|cep|faks|no|numara\p{L}*)(?!\p{L})|hesa[bp]|iban|müşteri|abone|referans|barkod)[^.;]{0,24}[.:]?[^.;]{0,6}$/u;
const NUMARA_ARDI = /^[^.;]{0,12}(?:numara|nolu|no['’]?lu|hesa[bp]|sicil|iban)/u;
const PARA_ARDI = /^[-,\s)]{0,3}(?:TL|₺|TRY|Türk [Ll]irası|ABD|USD|Avro|AVRO|Euro|EUR|GBP|İngiliz|adet|pay|lot|birim|nominal)(?!\p{Ll}{4})/u;
/** Tablo hücresinde para sözü sütun başlığındadır; komşu hücre tutar, boş sütun ya da satış türü olmalıdır. */
const HUCRE_ARDI = /^\s(?:-(?=\s|$)|[0-9]{1,3}(?:\.[0-9]{3})+|Nitelikli|Tahsisli|Halka|Yurt)/;
const HUCRE_ONU = /(?:[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{1,2})?|\s-)\s$/;
/** Tutar mı? Yanında numara sözü varsa ya da on–on bir haneliyse (kimlik, vergi, telefon) para olduğu görülmedikçe hayır: olağan süzgece kalır, o da gizler. */
function tutarMi(m: string, i: number, sayi: string, hucre: boolean): boolean {
  const [once, ard] = [m.slice(Math.max(0, i - 40), i), m.slice(i + sayi.length, i + sayi.length + 24)];
  if (ipMi(sayi)) return false;
  if (PARA_ARDI.test(ard)) return true;
  if (NUMARA_ONU.test(trKucuk(once)) || NUMARA_ARDI.test(trKucuk(ard))) return false;
  const hane = sayi.replace(/,.*$|\./g, "").length;
  return (hane !== 10 && hane !== 11) || sayi.includes(",") || (hucre && (HUCRE_ARDI.test(ard) || HUCRE_ONU.test(once)));
}
/** `Tahvil/Finansman Bonosu`: iki yanı da süzülsün diye ayrılır. */
const BAGLI_SOZLER = /(?<=(?:^|[\s(/])\p{Lu}\p{L}{2,20})\/(?=\p{Lu}\p{L}{2,20}(?:$|[\s),/]))/gu;
/** Nokta, üç nokta, çizgi ya da harfle örtülmüş numara (`12.......34`, `12…34`) yıldızla yazılmış sayılır; kaç hane örttüğü yazmayan `…` kişi kimliğinin yedi hanesidir. */
const ortuyuYaz = (m: string): string =>
  m
    .replace(/(?<=[0-9])(?:\.{3,}|…+|[xX]{3,}|[-–—]{3,}|_{3,})(?=[0-9])/g, (o) => "*".repeat(o.startsWith("…") ? 7 * o.length : o.length))
    .replace(/(?<![\p{L}0-9./])([0-9]{2,10})(\.{4,}|…+|[xX]{3,})(?![\p{L}0-9])/gu, (_, sayi: string, o: string) => sayi + "*".repeat(Math.max(3, o.length)));
/** Yıldızla örtülmüş kimlik ya da vergi numarası. */
const ORTULU_NO = /(?<![\p{L}\p{N}])[0-9][0-9*•]{0,14}[*•]{2}[0-9*•]{0,14}/gu;
/** Dört haneye kadar onaltılık öbekleri iki noktayla ayrılan adres; ilk öbeği yıl sanılabilir. */
const IPV6 = /(?<![\p{L}\p{N}:])[0-9a-f]{1,4}(?::{1,2}[0-9a-f]{1,4}){3,7}(?![\p{L}\p{N}])/giu;

/** Doğum tarihi ya da yılı: `12/03/1975 doğumlu`, `doğum tarihi: 12 Mart 1975`. */
const TARIH = `(?<![0-9])(?:[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{4}|(?:[0-9]{1,2} )?(?:${AYLAR}) [0-9]{4}|[0-9]{4})(?![0-9])`;
const DOGUM = new RegExp(`${TARIH}(?=(?:['’]?\\s?[dt][ae])?(?:\\s(?:yılı|yılında|tarihinde|tarihli))?\\s?\\(?(?:doğumlu|doğan|doğmuş))|(?<=(?:doğum\\s(?:tarihi|yılı|günü)|(?<!\\p{L})d\\. ?t(?:arihi)?\\.?)\\s?[:(]?\\s?)${TARIH}`, "giu");
/** Kanal, hesap ya da grubun adı tırnaksız da yazılır: platformun adıyla bu söz arasında yalnız bilinen bağ sözleri görünür. */
const KANAL_ADI = /(?<!\p{L})(?:telegram|whats ?app|twitter|instagram|youtube|facebook|tiktok|discord|linkedin|sosyal medya)\p{L}*(?:['’]\p{L}+)?((?:[\s,()"“”'’]+[\p{L}\p{M}\p{N}-]+){1,8}?)(?=[\s,()"“”'’]+(?:kanal|hesa[bp]|gru[bp]|sayfa)\p{L}*)/giu;
const kanalAdiniGizle = (m: string): string => m.replace(KANAL_ADI, (tam: string, ara: string) => tam.slice(0, tam.length - ara.length) + ara.replace(/[\p{L}\p{M}\p{N}-]+/gu, (w) => (suzgec().kanalBagi.has(trKucuk(w)) ? w : GIZLENECEK)));
/** Platform yazmasa da `… adlı grup`, `… isimli kapalı kanal` sözünün önündeki en çok altı söz addır; `ile` ya da `üzerinden` gibi bir bağ sözü adı keser. */
const ADLI_KANAL = /(?<!\p{L})(?:adlı|isimli|rumuzlu)(?=\s(?:\p{L}+\s){0,3}?(?:kanal|hesa[bp]|gru[bp]|sayfa)\p{L}*)/giu;
const ADI_KESEN = /^(?:ile|üzerinden|üzerindeki|tarafından|olan|bulunan|platform\p{L}*|uygulama\p{L}*|mecra\p{L}*)$/u;
function adliyiGizle(m: string): string {
  let [cikti, son] = ["", 0];
  for (const { index } of m.matchAll(ADLI_KANAL)) {
    const onu = /(?:[^\s.;:,]+\s+){1,6}$/.exec(m.slice(Math.max(son, index - 120), index))?.[0] ?? "";
    const sozler = onu.match(/\S+\s+/g) ?? [];
    const kesen = sozler.findLastIndex((w) => ADI_KESEN.test(trKucuk(w.trim())));
    cikti += m.slice(son, index - onu.length) + sozler.map((w, n) => (n > kesen ? w.replace(/\S+/, GIZLENECEK_SAYI) : w)).join("");
    son = index;
  }
  return cikti + m.slice(son);
}
/** Yalnız baş harfleri büyük sözlerden kurulu mevzuat adının son sözü: ad bilinmese de `… Tebliği` görünür. */
const MEVZUAT_SONU = /(\ssayılı\s(?:(?!Karar|Tebli[ğg]|Kanun|Yönetmeli[kğ]|Tüzü[kğ])\p{Lu}[\p{L}\p{M}]*,?\s|(?:ve|veya)\s){1,20})((?:Tebli[ğg]|Kanun|Yönetmeli[kğ]|Tüzü[kğ]|Kararname)\p{Ll}{0,4}(?!\p{L})(?:['’]\p{Ll}{1,6}(?!\p{L}))?)/gu;

const EK = "(?:['’‘`´]\\p{Ll}{1,6}(?!\\p{L}))?";
/** Unvanın sonu: şirket eki ya da fon. */
const SIRKET_EKI = `(?:T\\. ?)?(?:A\\. ?Ş\\.?|AŞ)${EK}|(?:T\\. ?A\\. ?O\\.?|T?AO)${EK}|(?:Ltd|LTD)\\.? ?(?:Şti|ŞTİ)\\.?${EK}`;
const UNVAN_PARCASI = new RegExp(`(?<![\\p{L}\\p{N}])(?:${SIRKET_EKI})(?![\\p{L}\\p{N}])|[\\p{L}\\p{M}]+${EK}|[0-9]+`, "gu");
const SIRKET_EKI_MI = new RegExp(`^(?:${SIRKET_EKI})$`, "u");
const FON_MU = /^fon(?:u|un|una|unu|unun)?$/;
/** Unvanın parçaları arasında olabilenler; satır sonu da olabilir. */
const UNVAN_ARASI = /^[\s,()&/-]{1,4}$/;
const UNVAN_AZAMI = 16;
/** Soyadı da olan sıra sözü (`Birinci`) yalnız fon adında, hemen önünde unvan sözü ya da şirket eki varken görünür. */
const SIRA_ADI = /nc[ıiuü]$/;
/** Ayraç sayılmayan `ve`: `Sanayi ve Ticaret`, `Sanayi ve Dış Ticaret`. */
const SANAYI = /^(?:sanayii?(?:si)?|ticareti?)$/;
const govdesi = (soz: string): string => trKucuk(soz.replace(/['’‘`´].*$/u, ""));
/** Ön ad ya da baş harfle biten parça: `Hasan `, `H. `, `A.B. `. */
const ADLA_BITER = /(?:(?<![\p{L}\p{M}'’])|(?<=\p{Ll}))(?:\p{Lu}[\p{L}\p{M}]*[\s-]{1,3}|(?:\p{Lu}\.){0,3}\p{Lu}[\p{L}\p{M}]{0,2}\.[\s-]{0,2})$/u;

/** Soyadı olmayan, unvanı açan sözler; ve önündeki sözü unvana bağlayanlar: `Yatırım Menkul Değerler`, `Gıda Sanayi`. */
const UNVANI_ACAR = new Set("portföy gayrimenkul girişim emeklilik borçlanma menkul kitle para serbest değişken katılım kredi varlık kira bağımsız".split(" "));
const UNVANI_SURDURUR = new Set("menkul senedi sanayi sanayii ve".split(" "));
const BAS_HARFLE_BITER = /(?<!\p{Lu}\p{L}*)\p{Lu}\.[\s-]{0,2}$/u;

/** `acilis`: unvandan önce cümleyi açabilen sözler (`Kurulumuzca Örnek AŞ`). */
type Unvanlar = { unvan: ReadonlySet<string>; acilis: ReadonlySet<string> };
/**
 * Şirket eki ve ekiyle biten unvanın türünü söyleyen sözler saklanır: `Ad Soyad Gıda Sanayi AŞ` → `Gıda`, `Sanayi`, `AŞ`. Unvan, ekinden geriye doğru kesintisiz bilinen sözlerdir; ilk bilinmeyen sözün ötesi unvandan sayılmaz.
 * Unvan sözü soyadı da olur: arada virgül, ayraç, `ve` varsa ve hemen önünde bilinmeyen büyük harfli söz ya da baş harf duruyorsa o söz öbeği gizlenir (`Hasan Maden, Enerji Holding AŞ`).
 */
function unvanlariSakla(m: string, { unvan, acilis }: Unvanlar, sakla: Sakla): string {
  const p = Array.from(m.matchAll(UNVAN_PARCASI), (e) => ({ yazi: e[0], w: govdesi(e[0]), bas: e.index, son: e.index + e[0].length, sirket: SIRKET_EKI_MI.test(e[0]), buyuk: /^\p{Lu}/u.test(e[0]) }));
  const fonMu = (i: number): boolean => p[i]!.buyuk && FON_MU.test(p[i]!.w);
  const ara = (i: number): string => m.slice(p[i]!.son, p[i + 1]!.bas);
  /** Hemen önünde ad olabilecek söz var mı? */
  const adArdi = (i: number): boolean => {
    const once = p[i - 1];
    return ADLA_BITER.test(m.slice(Math.max(0, p[i]!.bas - 40), p[i]!.bas)) && !(once !== undefined && /^[\s-]+$/.test(ara(i - 1)) && (once.sirket || acilis.has(once.w)));
  };
  /** Hemen önünde unvan sözü ya da şirket eki var mı? */
  const turArdi = (i: number): boolean => {
    const once = p[i - 1];
    return once !== undefined && /^[\s-]+$/.test(ara(i - 1)) && (once.sirket || (once.buyuk && unvan.has(once.w) && !SIRA_ADI.test(once.w)));
  };
  const [sakli, gizli] = [new Set<number>(), new Set<number>()];
  p.forEach((x, i) => {
    if (!x.sirket && !fonMu(i)) return;
    // Unvanın sözleri, ayraçlardan bölünmüş; `kapanan`: geriye yürürken açılışı henüz görülmemiş ayraçlar.
    const obekler: number[][] = [[i]];
    let kapanan = 0;
    let j = i - 1;
    for (; j >= 0 && j > i - UNVAN_AZAMI; j--) {
      const [y, bosluk] = [p[j]!, ara(j)];
      if (!UNVAN_ARASI.test(bosluk) || y.sirket || fonMu(j)) break;
      kapanan += bosluk.split(")").length - 1;
      const acilan = bosluk.split("(").length - 1;
      if ((kapanan === 0 && /[,&/-]/.test(bosluk)) || acilan > kapanan) obekler.push([]);
      kapanan = Math.max(0, kapanan - acilan);
      if (/^(?:ve|ile)$/.test(y.yazi)) {
        const [once, ard] = [p[j - 1]?.w ?? "", p[j + 1]!.w === "dış" || p[j + 1]!.w === "iç" ? (p[j + 2]?.w ?? "") : p[j + 1]!.w];
        if (!(SANAYI.test(once) && SANAYI.test(ard))) obekler.push([]);
      } else if (!/^(?:[0-9]|(?:TL|TRY|USD|EUR|GBP|ABD|Avro|Euro|Doları?)$)/.test(y.yazi)) {
        const sirali = SIRA_ADI.test(y.w);
        // Ek almış ya da baştan sona büyük yazılıp ardı öyle sürmeyen söz unvanın içinde değildir: `Hasan Maden’in Serbest Fon`, `Hasan MADEN Enerji AŞ`.
        const ayri = /['’‘`´]/.test(y.yazi) || (/^\p{Lu}{4,}$/u.test(y.yazi) && /\p{Ll}/u.test(p[j + 1]!.yazi));
        const bilinen = y.buyuk && !ayri && (unvan.has(`${y.w}_${p[j + 1]!.w}`) || (unvan.has(y.w) && (!sirali || (!x.sirket && turArdi(j)))));
        if (!bilinen) break;
        obekler.at(-1)!.push(j);
      }
    }
    const [ilk, tek] = [obekler.at(-1)!, obekler.length === 1];
    const bas = ilk.at(-1);
    // Fonun türü adından önce de yazılır: `Örnek Portföy Altın Katılım Fonu`.
    let k = j;
    while (!x.sirket && k > 0 && k > i - UNVAN_AZAMI && p[k]!.buyuk && !p[k]!.sirket && !fonMu(k) && p[k]!.w !== "portföy" && /^\s+$/.test(ara(k)) && /^\s+$/.test(ara(k - 1))) k--;
    const portfoy = tek && kapanan === 0 && k >= 0 && k <= j && p[k]?.w === "portföy" && p[k]!.buyuk && /^\s+$/.test(ara(k)) && !obekler.flat().some((n) => p[n]!.w === "portföy");
    if (portfoy) sakli.add(k);
    const soyadli = bas !== undefined && adArdi(bas) && (!tek || kapanan > 0 || (ilk.length === 1 && !x.sirket && !portfoy));
    for (const n of obekler.flat()) (soyadli && ilk.includes(n) && !p[n]!.sirket ? gizli : sakli).add(n);
    // Unvanın bilinmeyen başı bir öbeğin sözleriyle yazılmış olabilir.
    for (let n = j; n >= 0 && n > i - UNVAN_AZAMI && p[n]!.buyuk && !p[n]!.sirket && !fonMu(n) && !acilis.has(p[n]!.w) && /^[\s-]+$/.test(ara(n)); n--) {
      const sira = !x.sirket && SIRA_ADI.test(p[n]!.w) && unvan.has(p[n]!.w) && p[n - 1]?.sirket === true && /^\s+$/.test(ara(n - 1)); // `… Portföy Yönetimi AŞ Birinci Örnek Yatırım Fonu`
      if (n !== k || !portfoy) (sira ? sakli : gizli).add(n);
    }
    if (bas === undefined || p[bas]!.sirket) return;
    // Ayraçsız da olsa: baş harfin ardındaki söz, ya da ardı kendi başına unvan olabilen söz (`Hasan Maden Enerji Yatırım Holding AŞ`).
    const kalan = obekler.flat().filter((n) => n !== i && n !== bas).length;
    const ayrilir = tek && kalan >= 2 && !UNVANI_ACAR.has(p[bas]!.w) && !UNVANI_SURDURUR.has(p[bas + 1]!.w) && adArdi(bas);
    if (ayrilir || BAS_HARFLE_BITER.test(m.slice(Math.max(0, p[bas]!.bas - 12), p[bas]!.bas))) gizli.add(bas);
  });
  let cikti = "";
  let son = 0;
  for (const i of [...new Set([...sakli, ...gizli])].sort((a, b) => a - b)) {
    cikti += m.slice(son, p[i]!.bas) + (gizli.has(i) ? GIZLENECEK : sakla(p[i]!.yazi));
    son = p[i]!.son;
  }
  return cikti + m.slice(son);
}

/** Tırnak içi ancak ardından gelen söz onu mevzuatın, belgenin ya da kararın sözü yapıyorsa ve çevresinde hesap sözü yoksa okunur. */
const SOZUN_ARDI = /^[\s'’]{0,2}(?:\p{L}{1,3}\s)?(?:başlık|ibare|ifade|şart|koşul|şekl|hükm|hüküm|madde|fıkra|bend|bent|cümle|ilke|esas|konulu|kenar)/u;
const HESAP_SOZU = /hesa[bp]|kanal|grub|grup|site|rumuz|kullanıcı|twitter|telegram|whatsapp|instagram|youtube|facebook|tiktok|sosyal|isimli|adlı|[uü]nvanlı|platformundaki/u;
const TIRNAK_AZAMI = 1_500;
type TirnakTuru = { tirnak: RegExp; kapar: string; tek: boolean };
const CIFT: TirnakTuru = { tirnak: /["“”„«»]/g, kapar: "”»", tek: false };
const TEK: TirnakTuru = { tirnak: /['‘’`´]/g, kapar: "", tek: true };
/** Kesmeden ayrı düşmüş çekim eki: `TL ’ye`, `Şirket’ in`. */
const AYRI_EK = /^\s?(?:[yn]?[ae]|[yns]?[ıiuü]|n?[ıiuü]n|n?[dt][ae]n?|[yn]?l[ae])(?!\p{L})/u;
/** Kapanmayan tırnak sona, açılışı kayıp olan cümlenin başına kadar, `TIRNAK_AZAMI`dan uzunu bütünüyle gizler. İki yanı harf ya da rakam olan tek tırnak kesme işaretidir. */
function tirnaklariSuz(m: string, { tirnak, kapar, tek }: TirnakTuru): string {
  let cikti = "";
  let [son, acik, ekli] = [0, -1, -1]; // `ekli`: açıkken görülen, eki bitişik kapanış (`'…'nin`)
  const kapat = (bas: number, bit: number): void => {
    const ic = m.slice(bas + 1, bit - 1);
    const okunur = ic.length <= TIRNAK_AZAMI && SOZUN_ARDI.test(trKucuk(m.slice(bit, bit + 60))) && !HESAP_SOZU.test(trKucuk(m.slice(bit, bit + 30))) && !HESAP_SOZU.test(trKucuk(m.slice(Math.max(0, bas - 40), bas)));
    cikti += m.slice(son, bas) + (okunur ? m.slice(bas, bit) : `${m[bas]!}${GIZLENECEK}${m[bit - 1]!}`);
    [son, acik, ekli] = [bit, -1, -1];
  };
  for (const e of m.matchAll(tirnak)) {
    const i = e.index;
    if (i < son) continue;
    const [once, ard] = [m.slice(Math.max(0, i - 1), i), m.slice(i + 1, i + 2)];
    const acar = /^(?:$|[\s([{/–—"“-])$/.test(once) && /^\S/.test(ard);
    const kapatir = once.trim() !== "" && (kapar.includes(e[0]) || !/[\p{L}\p{N}]/u.test(ard));
    if (tek && /[\p{L}\p{N}.)]/u.test(once) && /\p{L}/u.test(ard)) {
      if (acik !== -1 && ekli === -1) ekli = i;
      continue;
    }
    if (acik !== -1) {
      if (kapatir || (!tek && !acar)) kapat(acik, i + 1);
    } else if (tek && AYRI_EK.test(m.slice(i + 1, i + 8))) continue;
    else if (acar && !kapar.includes(e[0])) acik = i;
    else if (kapatir || !tek) {
      const cumle = Math.max(0, ...Array.from(m.slice(son, i).matchAll(/[.!?;:]\s/g), (x) => x.index + 2)) + son;
      cikti += `${m.slice(son, cumle)}${GIZLENECEK} `;
      son = i + 1;
    }
  }
  if (acik !== -1 && ekli !== -1) {
    const [bas, bit] = [acik, ekli + 1];
    kapat(bas, bit);
    return cikti + tirnaklariSuz(m.slice(son), { tirnak: new RegExp(tirnak.source, "g"), kapar, tek });
  }
  return acik === -1 ? cikti + m.slice(son) : `${cikti}${m.slice(son, acik)}${GIZLENECEK}`;
}

const suzgec = gomuluJson(spkSozlugu, (s: SpkSozlugu) => {
  const [r, k] = [gomuluJson<HamSozluk>(reklamSozlugu)(), gomuluJson<KararSozlugu>(kararSozlugu)()];
  const [ek, unvanSozleri, spkObekleri, soyadlari, spkBelirsizi, spkTekleri, spkMuafi, sutun, kanalBagi, eylemler, baslikSonu] = listeleriAc(s.sikisik) as [string[], string[], string[], string[], string[], string[], string[], string[], string[], string[], string[]];
  const muaf = new Set([...k.muaf.split(" "), ...spkMuafi]);
  // Soyadı da olan söz tek başına öbek sayılmaz: yalnız küçük harfle ve uzun öbeğin içinde görünür.
  const soyadi = new Set(soyadlari);
  const butunObekler = [...r.obekler, ...k.obekler, ...spkObekleri, ...k.tekler.split(" "), ...spkTekleri];
  const obekler = butunObekler.filter((o) => o.includes(" ") || !soyadi.has(trKucuk(o.replace("+", ""))));
  for (const o of butunObekler) if (!o.includes(" ") && soyadi.has(trKucuk(o.replace("+", "")))) muaf.add(trKucuk(o.replace("+", "")));
  const olagan = [...new Set(`${r.olagan} ${k.olagan}`.split(" ")), ...ek, ...muaf, ...eylemBicimleri(eylemler)];
  const adli = [...`${r.belirsiz} ${k.belirsiz}`.split(" "), ...spkBelirsizi].filter((w) => !muaf.has(w));
  const belirsiz = new Set([...adli, ...olagan.filter((w) => w.length <= KISA && !muaf.has(w))]);
  const kokler = new Set(olagan);
  for (const w of adli) kokler.delete(w);
  const suz = suzgecKur(
    { olagan: olagan.filter((w) => !belirsiz.has(w)).join(" "), belirsiz: [...belirsiz].join(" "), obekler },
    { alintiyiGizle: false, kisiSozleri: KISI_SOZLERI, kokler, kati: true, koru: (metin, sakla) => metin.replace(SAKLI, sakla) },
  );
  const unvan = new Set(unvanSozleri.flatMap((w) => w.split("_")));
  const obekSozleri = new Set(obekler.flatMap((o) => o.replace(/[+,]/g, "").split(" ").map(trKucuk)));
  const adlar = new Set(adli);
  const bilinir = (w: string): boolean => !adlar.has(w) && ((kokler.has(w) && !soyadi.has(w)) || obekSozleri.has(w) || unvan.has(w) || cekimliMi(w, kokler) || cekimliMi(w, obekSozleri));
  return { suz, bilinir, sutun: new Set(sutun), kanalBagi: new Set(kanalBagi), baslikSonu: new Set(baslikSonu), unvanlar: { unvan: new Set(unvanSozleri), acilis: new Set(obekler.filter((o) => !o.includes(" ")).map((o) => trKucuk(o.replace("+", "")))) } };
});

const BUYUK_DIZI = /(?<![\p{L}\p{N}'’])\p{Lu}[\p{L}\p{M}]*(?:['’]\p{Ll}{1,6})?(?:[\s,()&/-]{1,4}(?:%?[0-9]{1,3}\s|(?:ve|ile)\s)?\p{Lu}[\p{L}\p{M}]*(?:['’]\p{Ll}{1,6})?)+/gu;
/** Yan yana iki büyük harfli ve bilinmeyen söz var mı? Şirket ekiyle ya da fonla biten unvanın içi sayılmaz. */
function adaBenzer(t: string): boolean {
  const { bilinir } = suzgec();
  for (const [dizi] of t.matchAll(BUYUK_DIZI)) {
    const p = Array.from(dizi.matchAll(UNVAN_PARCASI), (e) => e[0]).filter((w) => !/^[0-9]/.test(w));
    const son = p.findLastIndex((w) => SIRKET_EKI_MI.test(w) || FON_MU.test(govdesi(w)));
    let onceki = false;
    for (const w of p.slice(son + 1)) {
      const yabanci = !bilinir(govdesi(w));
      if (yabanci && onceki) return true;
      onceki = yabanci;
    }
  }
  return false;
}

/** Sözlerin küçük, baş harfi büyük ve büyük yazımı: `i` bayrağı `ı` ile `I`yı eşlemez. */
const yazimlari = (sozler: string): string => sozler.split(" ").map((w) => `${w}|${w[0]!.toLocaleUpperCase("tr")}${w.slice(1)}|${w.toLocaleUpperCase("tr")}`).join("|");
/** Kararın yönünü söyleyen sözün ardı gizliyse söz de gizlenir: gizlenen, olumsuz bir eylem olabilir. */
const YON_SOZU = yazimlari("olumlu olumsuz uygun kabul ret izin onay");
const YONU_GIZLI = new RegExp(`(?:\\[…\\] )?(?<!\\p{L})(?:(?:${YON_SOZU}) )+\\[…\\]`, "gu");

/**
 * Bir paragraf ya da tablo kaydı → tek satırda, yalnız kapalı sözlükteki sözcükler ve tanınan türden sayılar. `hucre`: metin tablonun hücreleridir, para sözü komşu hücrede aranır.
 */
export function spkMetniniSuz(metin: string, hucre = false): string {
  const { suz, unvanlar } = suzgec();
  const sakli: string[] = [];
  const sakla: Sakla = (yazi) => (sakli.length > SAKLI_SON - SAKLI_BAS ? yazi : String.fromCodePoint(SAKLI_BAS + sakli.push(yazi) - 1));
  const hazir = adliyiGizle(kanalAdiniGizle(tirnaklariSuz(tirnaklariSuz(ortuyuYaz(metniDuzenle(metin).replace(/[\u{F0000}-\u{10FFFF}]/gu, "")), CIFT), TEK)))
    .replace(ORTULU_NO, GIZLENECEK_SAYI)
    .replace(IPV6, GIZLENECEK_SAYI)
    .replace(DOGUM, GIZLENECEK_SAYI)
    .replace(BAGLI_SOZLER, " / ");
  const unvanli = unvanlariSakla(hazir.replace(KANUNI_KURUM, sakla).replace(MEVZUAT_SONU, (tam, ad: string, son: string) => (suz(tam).endsWith(son) ? tam : ad + sakla(son))), unvanlar, sakla);
  const m = [TEBLIG_NO, KANUN_NO, ILKE_NO, SERI_NO, PAY_GRUBU, KISA_KARAR_NO].reduce((t, kalip) => t.replace(kalip, (x) => sakla(x)), unvanli).replace(TUTAR, (x, i: number, t: string) => (tutarMi(t, i, x, hucre) ? sakla(x) : x));
  return sayilariSuz(tekSatir(suz(m))).replace(YONU_GIZLI, GIZLI).replace(SAKLI, (x) => sakli[x.codePointAt(0)! - SAKLI_BAS]!);
}
// --- satırlar --------------------------------------------------------------------------------------------------------------

/** Her sayfada yinelenen çizgi ve adres satırları. */
const ALTLIK = /^_{10,}$|Tel ?:.{0,60}Faks ?:/;
const SAYFA_NO = /^[0-9]{1,3}$/;
function altliksiz(satirlar: readonly string[]): string[] {
  const altlik = satirlar.map((s) => ALTLIK.test(s));
  return satirlar.filter((s, i) => s !== "" && !altlik[i] && !(SAYFA_NO.test(s) && (altlik[i - 1] === true || altlik[i + 1] === true)));
}

const kucukSozSayisi = (s: string): number => s.match(/(?<![\p{L}\p{N}'’])\p{Ll}\p{L}+/gu)?.length ?? 0;
const BITMIS = /[.:;]["”)]{0,2}$/;
/** Tek baş harfle biten satır (`üyesi olan H.`). Bitişik kısaltma (`A.Ş.`, `S.A.`, `T.C.`) ve `A. Ş.` cümleyi bitirebilir. */
const HARFLE_BITER = /(?:^|[\s(])(?!(?<=A\. )[ŞO]\.)\p{L}\.$/u;
/** Yaptırım kararının yüklemi: çekimli fiil ya da cümleyi bitiren `uygulanmasına`. Ölçü yazan ve ardında yüklem olmayan blok, noktayla bitse de tablodur. */
const KARAR_YUKLEMI = /(?:m[ıiuü]şt[ıiuü]r|m[ae]kt[ae]d[ıi]r)(?!\p{L})|(?:(?:[ıiuü]l|[ae]n)m[ae]s|iptal|redd)[ıi]n[ae](?=\s+karar|;|[.,:]?["”)]{0,2}$)/gu;
const YUKLEM = /(?:m[ıiuü]şt[ıiuü]r|m[ae]kt[ae]d[ıi]r|[dt][ıiuü]r)\.?$/u;
/** Paragrafı açan işaret: `(*)`, `(1)`, `NOT :`, `a)`, `b. `, `2)`. Çıktıda aynen durur, süzgece girmez. */
const ISARET = /^(?:\((?:\*{1,3}|[0-9]{1,2})\)|NOT ?:|[a-zçğıöşü]\)|(?:[a-zçğıöşü]|[IVX]{1,4})\.(?= \p{Lu})|[0-9]{1,2}[)-]|[-•–])(?: |$)/u;

/** Paragraf satırının en kısası: bültenin geniş satırlarına göre. */
const genislik = (satirlar: readonly string[]): number => {
  const boylar = satirlar.map((s) => s.length).sort((a, b) => a - b);
  return Math.max(60, Math.min(100, Math.floor(0.72 * (boylar[Math.floor(boylar.length * 0.95)] ?? 0))));
};

type Blok = { tur: "metin" | "tablo"; satirlar: string[] };
/** Satırlar → paragraflar ve tablolar. Paragraf geniş satırla ya da işaretle başlar; biten cümleyle, kısa satırdan sonra ya da sütun başlığıyla kapanır, yarım kalmışsa küçük harfle başlayan satırla sürer. Öbür her satır tablonundur. */
function bloklar(satirlar: readonly string[], genis: number, yaptirim: Yaptirim): Blok[] {
  const cikti: Blok[] = [];
  const ilkSatir = (s: string | undefined): boolean => ilkSatirMi(s, genis) && !(yaptirim !== null && olculu(s!)); // cezanın yazdığı satır paragrafa katılmaz
  // Yaptırım kararında baş harf cümleyi bitirmez, ardı soyadıdır. Öbür kararda ardındaki satır kişi listesinin ilk satırı olabilir: paragrafa katılmaz.
  const bitti = (s: string): boolean => BITMIS.test(s) && !((yaptirim === "yaptırım" || yaptirim === "ceza") && HARFLE_BITER.test(s));
  let acik = false; // son paragraf sürüyor mu
  for (const s of satirlar) {
    const son = cikti.at(-1);
    const [uzun, soz] = [s.length >= genis, kucukSozSayisi(s)];
    const isaretli = ISARET.test(s) && !(son?.tur === "tablo" && /^[-•–]/.test(s)); // tablonun hücresi de tireyle başlar
    const kesik = son?.tur === "metin" && yaptirim !== null && satirSonuMu(son.satirlar.at(-1)!, s, genis, yaptirim === "belirsiz" ? undefined : cikti.at(-2), yaptirim !== "belirsiz" && SIRALI.test(son.satirlar[0]!));
    const devam: boolean = !kesik && son?.tur === "metin" && !isaretli && (acik ? !sutunMu(s) : /^\p{Ll}/u.test(s) && !bitti(son.satirlar.at(-1)!));
    if (devam) son!.satirlar.push(s);
    else if (!tabloSatiriMi(s, son, yaptirim !== null) && ((/^\p{Ll}/u.test(s) && YUKLEM.test(s) && son?.tur === "tablo" && ilkSatir(son.satirlar.at(-1))) || (uzun && soz >= 4) || (isaretli && soz >= 3) || (soz >= (son === undefined && YUKLEM.test(s) ? 3 : 4) && s.length >= (YUKLEM.test(s) ? 40 : 60) && BITMIS.test(s)))) {
      // Adla ya da unvanla dolu ilk satır (`Örnek Holding AŞ ile Deneme Gıda AŞ'nin`) tabloya düşmüştür: ardı küçük harfle ya da ayraçla sürüyorsa, ya da önünde başka satır yoksa paragrafın başına döner.
      const bas: string[] = [];
      const surer = /^[\p{Ll}(]/u.test(s) || (cikti.length === 1 && son!.satirlar.every(ilkSatir));
      while (!isaretli && surer && son?.tur === "tablo" && ilkSatir(son.satirlar.at(-1))) bas.unshift(son.satirlar.pop()!);
      if (son?.satirlar.length === 0) cikti.pop();
      cikti.push({ tur: "metin", satirlar: [...bas, s] });
    } else if (son?.tur === "tablo") son.satirlar.push(s);
    else cikti.push({ tur: "tablo", satirlar: [s] });
    acik = cikti.at(-1)!.tur === "metin" && !bitti(s) && (uzun || (isaretli && !devam));
  }
  return yaptirim === null ? cikti : yaptirimBloklari(cikti, yaptirim !== "belirsiz");
}
const DIPNOT = /^(?:\((?:\*{1,3}|[0-9]{1,2})\)|NOT ?:)/;
/** Tablonun satırı gibi başlar: büyük harfle, sıra numarasıyla ya da işaretle (`a)`). */
const SATIR_BASI = new RegExp(`^(?:[0-9]{1,3}(?:[.)-]\\s?|\\s))?\\p{Lu}|${ISARET.source}`, "u");
/** Yüklemi olmayan, dipnot ve giriş (`:`, `;`) da olmayan paragraf. */
const satirGibiMi = (t: string): boolean => SATIR_BASI.test(t) && !DIPNOT.test(t) && !/[:;]["”)]{0,2}$/.test(t) && !cumleMi(t);
/** Yaptırım kararında yüklemi olmayan paragraf cümle değil, tablonun geniş satırıdır: tutar ya da süre yazıyorsa, bir tablonun ardındaysa ya da giriş gibi (`:`, `;`, `,`) bitmeden tablodan önce geliyorsa. `olcusuz` ise ölçü de aranmaz. */
function yaptirimBloklari(ham: readonly Blok[], olcusuz: boolean): Blok[] {
  const cikti: Blok[] = [];
  let ilkSatir = false; // son paragraf, ardından tablo gelirse onun ilk satırı mı
  for (const { tur, satirlar } of ham) {
    const [t, son] = [satirlar.join("\n"), cikti.at(-1)];
    const yuklemsiz = tur === "metin" && !cumleMi(t);
    const tablo = tur === "tablo" || (yuklemsiz && (olculu(t) || son?.tur === "tablo" || (olcusuz && satirGibiMi(t))));
    if (tablo && son !== undefined && (son.tur === "tablo" || ilkSatir)) {
      son.tur = "tablo";
      son.satirlar.push(...satirlar);
    } else cikti.push({ tur: tablo ? "tablo" : "metin", satirlar: [...satirlar] });
    ilkSatir = yuklemsiz && !/[:;,]["”)]{0,2}$/.test(t);
  }
  return cikti;
}
const ilkSatirMi = (s: string | undefined, genis: number): boolean => s !== undefined && s.length >= genis && !BITMIS.test(s) && !KAYIT_SONU.test(s) && !sutunMu(s) && !NUMARALI.test(s);
/** Uzun da olsa tablonun satırı: numara taşır, bir tablonun içinde tutarla biter ya da yaptırım tablosunun içinde, yüklemsiz tutar ya da süre yazar. */
const tabloSatiriMi = (s: string, son: Blok | undefined, yaptirim: boolean): boolean => NUMARALI.test(s) || (son?.tur === "tablo" && (KAYIT_SONU.test(s) || (yaptirim && olculu(s) && !cumleMi(s))));
const olculu = (s: string): boolean => s.search(OLCU) !== -1;
/** Yaptırım kararının cümlesi mi: son tutarının ya da süresinin ardında yüklem var mı? Büyük harfle başlayan söz yüklem değildir. */
function cumleMi(t: string): boolean {
  let son = 0;
  for (const e of t.matchAll(OLCU)) son = e.index;
  return Array.from(t.slice(son).matchAll(KARAR_YUKLEMI)).some((e) => !/(?<!\p{L})\p{Lu}\p{L}*$/u.test(t.slice(Math.max(0, son + e.index - 30), son + e.index)));
}
/** Cezanın nedeniyle kalan satır: `… verilmemesi`. */
const NEDENLE_BITER = /(?<!\p{L})\p{Ll}+m[ae]s[ıi]$/u;
/** Sıra numarasıyla başlayan satır; tarih (`15 Ocak`) değil. */
const SIRALI = /^[0-9]{1,3}(?:[.)-]\s?|\s(?!(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)(?!\p{L})))\p{Lu}/u;
/** Tutar ya da süre yazan, `… verilmemesi` ile kalan, sıra numarasıyla başlayan ya da tablonun, yüklemsiz bir satırın ardından gelen geniş satır burada biter mi? Ardındaki satır büyük harfle başlıyor ve satırda ona yer kalmış ya da yeni bir cümle açıyor: paragraf sürmez. */
const satirSonuMu = (son: string, s: string, genis: number, onceki: Blok | undefined, sirali: boolean): boolean =>
  /^\p{Lu}/u.test(s) && !KAYIT_SURER.test(s) && (/^(?:Kurul(?:umuz|un|ca)?|Yukarıda|Aşağıda|Ayrıca|Anılan|Söz konusu|Bu (?:kapsam|çerçeve|neden)|Öte yandan|Diğer taraftan)(?!\p{Lu})/u.test(s) || son.length + s.split(" ")[0]!.length < 1.2 * genis) &&
  (sirali || olculu(son) || NEDENLE_BITER.test(son) || (onceki !== undefined && !BITMIS.test(son) && (onceki.tur === "tablo" || satirGibiMi(onceki.satirlar.join("\n")))));

// --- tablo ------------------------------------------------------------------------------------------------------------------

const kumele = (s: string): ReadonlySet<string> => new Set(s.split(" "));
const KISI_SUTUNU = kumele("ad adı soyad soyadı soyadları kişi kişiler kişinin kişilerin şahıs şahıslar şahsın gerçek tüzel t c tc tckn uyruğu görevi yatırımcı yatırımcının");
const SIRKET_SUTUNU = /(?<!\p{L})(?:ortaklık|ortaklığın|ihraççı|ihraççının|şirket|şirketin|fon|fonun|fonların|platform|platformun)(?!\p{L})/u;
/** Sütunlarının hepsi tanınmayan başlıkta aranan sözler. */
const UNVAN_SUTUNU = /(?<!\p{L})(?:İhraççı|Fon(?:un)? (?:Türü|Ünvanı|Unvanı|Kurucu)|Kurucu|Ortaklık|Şirket|Kuruluş)(?!\p{L})/u;
const KISI_SOZU = /(?<!\p{L})(?:Ad[ıi]|Soyad\p{L}*|Kişi\p{L}*|Şahıs\p{L}*|T\. ?C\.|TCKN|Yöneticisi|Yetkilisi|Devreden|Devralan|Ortak(?:lar[ıi]?)?|Ortağ[ıi]|Hissedar\p{L}*|Pay Sahib\p{L}*)(?!\p{L})/u;
/** Kişinin de yazılabildiği sütun; yanında şirketi söyleyen söz yoksa. */
const KISI_OLABILIR = /(?<!\p{L})(?:yöneticisi|(?:devreden|devralan)(?! (?:kurucu|fon|şirket|ortaklık|portföy|kuruluş)))(?!\p{L})/u;
/** Yaptırım kararının sözleri. Geniş olanı (`payların iptali`, `alınması yasak varlık`) tek başına yaptırım demek değildir. */
const CEZA_SOZU = /(?<!\p{L})(?:ipc(?!\p{L})|para ceza|işlem (?:yapma )?yasa[ğk]|suç (?:duyuru|ihbar)|ceza\p{L}{0,8}\s(?:ver|kes|uygula)|(?:verilen|kesilen|uygulanan) ceza|ceza (?:tutar|miktar))/u;
/** Aynı cümlenin içi: `1. fıkra`, `md. 96`, `III-37.1` cümleyi bitirmez. Üç seçenek ayrıktır: bir nokta ikisine birden uysaydı süre her noktada ikiye katlanırdı. */
const ARASI = "(?:[^.]|\\.(?=[\\p{L}\\p{N}])|(?<=(?<![\\p{L}\\p{N}])[\\p{L}\\p{N}]{1,3})\\.(?![\\p{L}\\p{N}])){0,300}";
const YETKI = "(?:yetki|lisans|izin|izn)\\p{L}*";
const ETKINLIK = "(?:faaliyet|işlem|satış|hizmet|görev)\\p{L}*";
/** Yaptırım değil, sermaye işlemi: `yönetim kurulunun yetkilendirilmesi ve geri alınan payların iptali`. Yalnız iptal edilenin kendisi sorulur; araya giren söz tabloyu açmaz. */
const PAY_DEGIL = "(?<!(?<!\\p{L})(?:pay(?:lar\\p{L}*|[ıi]\\p{L}*)?|hisse\\p{L}*|ihraç belge\\p{L}*|izahname\\p{L}*)(?:\\s[^\\s.]+)?\\s)";
/** `Yeni pay alma haklarının kısmen veya tamamen kısıtlanması`, `işlemden kaldırılması`, `ilke kararının yürürlükten kaldırılması`; `Kurul kararıyla yürürlükten` değil: kaldırılan, kararın kendisi olmalı. */
const HAK_DEGIL = "(?<!(?:(?<!\\p{L})(?:hak(?:lar|k)|imtiyaz)\\p{L}*(?:\\s[^\\s.]+){0,3}|işlemden|(?<!\\p{L})(?:karar|ilke|madde|fıkra|hük[mü]|tebliğ|yönetmeli)[^\\s.]*[ıiuü]n?\\syürürlükten)\\s)";
const YETKI_IPTALI = new RegExp(`(?<!\\p{L})(?:${YETKI}${ARASI}${PAY_DEGIL}iptal|iptal edil(?:en|miş)\\s(?:(?!pay|hisse|ihraç|izahname)[^\\s.]+\\s){0,3}${YETKI})`, "u");
/** Ceza sayılmayan ama kişiye ya da kuruluşa karşı alınan önlemler. `gerekli tedbirlerin alınması` bir başvurunun koşuludur; şirketin kendi başvurusuyla da olan `Kurul kaydından çıkarma`, kottan çıkma ve olağan tasfiye burada yoktur. */
const ONLEM_SOZU = new RegExp(
  [
    `${ETKINLIK}${ARASI}(?:durdurul|askıya al|yasakla|${HAK_DEGIL}kısıtlan|kapatıl|son veril|\\smen edil)`,
    `${YETKI}${ARASI}(?:${HAK_DEGIL}(?:kaldırıl|sınırlandır|kısıtlan|daraltıl)|askıya al|${PAY_DEGIL}geri alın(?!an))`,
    `(?:durdurul|askıya alın|geri alın|kısıtlan|sınırlandırıl|kaldırıl)(?:an|mış)\\s(?:(?!pay|hisse|hak|imtiyaz)[^\\s.]+\\s){0,3}(?:${YETKI}|${ETKINLIK})`,
    `(?:liste|sicil)\\p{L}*[dt][ae]n\\s${ARASI}(?:çıkarıl(?!mış sermaye)|silin)`,
    "görev\\p{L}*[dt][ae]n\\s(?:[^\\s.]+\\s){0,3}(?:alınma|uzaklaştır)",
    `erişim\\p{L}*${ARASI}(?:engel|kapat)`,
    `izinsiz${ARASI}faaliyet`,
    "(?<!(?:gerekli(?! gör)|her türlü)(?:\\s\\p{L}+){0,3}\\s)tedbir",
    "yaptırım|uyarıl|uyarı yazı|kınan|cezalandır|cezai işlem|(?:uyarı|disiplin|hapis|adli) ceza|haksız kazan[çc]|(?:baş)?savcılı|dondurulma|tedrici tasfiye|kayy[ıu]m|irat kayd",
    `teminat\\p{L}*${ARASI}gelir kayd`,
  ].map((k) => `(?<!\\p{L})(?:${k})`).join("|"),
  "u",
);
const YAPTIRIM_SOZU = /(?<!\p{L})(?:ipc|ceza|yasa[ğk]|tedbir|suç(?!lar)|iptal)/u;
/** Kişi ya da şirket sütununun sözleri. */
const OZNE = kumele("kişi kişiler kişinin kişilerin şahıs şahıslar gerçek tüzel şirket şirketin ortaklık ortaklığın kuruluş kuruluşun unvanı ünvanı unvan ünvan");
const BASKA_OZNE = kumele("ad adı soyad soyadı soyadları ortaklıklar ortakların ihraççı ihraççının fon fonun fonların kurucu kurucusu kurucunun yöneticisi devreden devralan kullanıcı kullanıcısı yatırımcı yatırımcının platform platformun şahsın görevi");
const sozler = (s: string): string[] => trKucuk(s).match(/[\p{L}\p{M}]+/gu) ?? [];
/** Bütün sözleri sütun başlığı sözü olan satır başlıktır ve kapının listesinden yazılır. */
const sutunMu = (s: string): boolean => /^\p{Lu}/u.test(s) && !/[0-9]/.test(s) && sozler(s).every((w) => suzgec().sutun.has(w) || KISI_SUTUNU.has(w));

/** Tamamı büyük yazılan ve soyadı olmayan kısaltmalar. */
const KISALTMA = kumele("aş tl abd usd eur gbp try ytl kap spk bist bıst mkk gyo gsyo gyf gsyf byf vkş pyş ipc bddk epdk tcmb masak mkyo vdmk idmk isin viop tefas tc tckn vkn ao tao ii iii iv vi vii viii ix");
const BUYUK_SOZ = /(?<![\p{L}\p{N}'’])\p{Lu}[\p{L}\p{M}]+/gu;
/** Baştan sona büyük yazılmış ve önünde büyük harfle başlayan söz duran sözcük soyadıdır; ardından şirket eki gelen unvanın içindeki sayılmaz. */
function kisiAdlari(t: string): number {
  const p = Array.from(t.matchAll(BUYUK_SOZ), (e) => ({ yazi: e[0], w: trKucuk(e[0]), bas: e.index, son: e.index + e[0].length }));
  const { sutun } = suzgec();
  let [n, son] = [0, -2];
  p.forEach((x, i) => {
    const onceki = p[i - 1];
    if (onceki === undefined || x.yazi.length < 2 || !/^[\p{Lu}\p{M}]+$/u.test(x.yazi) || KISALTMA.has(x.w) || sutun.has(x.w) || KISALTMA.has(onceki.w) || !/^[\s-]{1,2}$/.test(t.slice(onceki.son, x.bas))) return;
    if (/^[^.;:0-9]{0,90}?(?<![\p{L}\p{N}])(?:A\. ?Ş|AŞ|T?AO|Ltd|LTD|Fonu?|FONU?|Ortaklığı|Bankası)(?!\p{L})/u.test(t.slice(x.son, x.son + 100))) return;
    if (son !== i - 1) n++; // `Ad SOYAD SOYAD` tek kişidir
    son = i;
  });
  return n;
}

const TCKN = /(?<![0-9*•])(?=[0-9*•]{11}(?![0-9*•]))[0-9][0-9*•]{9}[0-9*•]/g;
const VKN = /(?<![0-9*•])(?=[0-9*•]{10}(?![0-9*•]))(?=[0-9]*[*•]{2})[0-9*•]{10}/g;
/** Kimliğin ya da numaranın bütünü ya da maskeli parçası, boyu ne olursa olsun. */
const NUMARALI = /[0-9][*•]{2}|[*•]{2}[0-9]|(?<![0-9.,])[0-9]{10,11}(?![0-9.,])/;
const MASKELI = /(?<![0-9*•])[0-9*•]*(?:[0-9][*•]{2}|[*•]{2}[0-9])[0-9*•]*/g;
const ALAN_ADI = /(?<![\p{L}\p{N}@-])(?:https?:\/\/)?(?:[\p{L}\p{N}-]{1,63}\.){1,4}(?:com|net|org|info|biz|io|co|me|tr|site|online|xyz|pro|app|live|club|trade|vip|shop|store|link|cc|tv|ltd|group|finance|money|global|world|space|website|fx)(?![\p{L}\p{N}])/giu;
const say = (kalip: RegExp, t: string): number => t.match(kalip)?.length ?? 0; // kalıplar `g` bayraklıdır; `search` bayrağa bakmaz
const SIRKET_YA_DA_FON = /(?<![\p{L}\p{N}])(?:A\. ?Ş|AŞ|T\. ?A\. ?O|T?AO|Şti|ŞTİ|Fonu?|Ortaklığı|Bankası|Kooperatifi)(?!\p{L})/gu;

/** Satırın sıra numarası: `1.`, `2)`, `3`. Ardından küçük harf gelen çıplak sayı (`2 nci fıkrası`, `1 yıl`) numara değildir. */
const SIRA_NO = /^([0-9]{1,3})(?:[.)-] ?(?=\p{L}|https?:)|\s(?=\p{Lu}|https?:))/u;
/** `SIRA_NO` ile başlayan ve birden artan satırların sayısı; sıra bozuksa 0. */
function siraSayisi(satirlar: readonly string[]): number {
  const nolar = satirlar.flatMap((s) => SIRA_NO.exec(s)?.[1] ?? []).map(Number);
  return nolar.every((n, i) => n === i + 1) ? nolar.length : 0;
}

const SIRA_SOZU = "birinci ikinci üçüncü dördüncü beşinci altıncı yedinci sekizinci dokuzuncu onuncu".split(" ");
const MEVZUAT_ADI = /((?:I{1,3}|IV|VI{0,3}|IX|X)-[0-9]{1,3}(?:\/[A-Z])?\.[0-9]{1,2}(?:\.[a-z0-9](?![\p{L}\p{N}]))?|Seri ?: ?[IVX]{1,5} ?,? ?No ?: ?[0-9]{1,3})\ssayılı(?:[^0-9;]{1,160}?Tebli[ğg]i?(?!\p{L}))?|(?<![0-9/.])([1-9][0-9]{3})\ssayılı\s(?:[^0-9;.]{0,80}?(?:Kanunu?|SPKn)(?!\p{L}))|(?<!\p{L})SPKn(?!\p{L})/gu;
const MADDE = /^([0-9]{1,3})(?![0-9]|\.[0-9])(?:\/([0-9]{1,2}))?(?:[/-]?\(?[a-zçğıöşü]\)?(?!\p{L}))?(?:\s?['’]?n?c[ıiuü](?!\p{L})|\s?['’]?[ıiuü]nc[ıiuü](?!\p{L}))?/u;
const FIKRA = `(?:${SIRA_SOZU.join("|")}|[0-9]{1,2}\\s?['’]?(?:n?c[ıiuü]|[ıiuü]nc[ıiuü]))(?!\\p{L})`;
/** Numaranın ardındaki `maddesinin ikinci ve üçüncü fıkralarının (a) bendi`. */
const MADDE_SOZU = new RegExp(`^ ?madde\\p{L}{0,8}(?: (${FIKRA}(?:(?:, ?| ve | veya | ile )${FIKRA}){0,5}) fıkra\\p{L}{0,8})?(?: \\(?[a-zçğıöşü]\\)?(?:(?:, ?| ve )\\(?[a-zçğıöşü]\\)?){0,5} ben[dt]\\p{L}{0,8})?`, "u");
const MADDE_BAGI = /^(?:, ?| ve | veya | ile )(?=[0-9])/;
/** Mevzuatın adından sonra maddelerin arandığı uzunluk. */
const MADDE_PENCERESI = 260;
/** Önündeki sayıyı madde olmaktan çıkaran söz: `23 kişi`. */
const SAYILAN = /^ (?:sayılı|adet|kişi|gün|hafta|ay|yıl|tl|lira|pay|şirket|ortaklık|bin|milyon)/;
/** `…’nun 109 uncu maddesinin ikinci fıkrası ile 110 uncu maddesi` → `109/2`, `110`; `md. 21/1 ve 23`; `7 ve 25 inci maddeleri`. Madde sözü (`md.` da olur) yoksa yalnız eğik çizgili numara maddedir. */
function maddeler(ard: string): string[] {
  let t = trKucuk(ard).replace(/^(?: ?\([^()]{1,30}\))?(?:['’]\p{Ll}{1,4})? ?/u, "");
  const onek = /^(?:md?\.?|madde) ?(?=[0-9])/.exec(t)?.[0] ?? "";
  t = t.slice(onek.length);
  const cikti: string[] = [];
  for (let tur = 0; tur < 6; tur++) {
    const nolar: string[] = [];
    for (let e = MADDE.exec(t); e !== null && nolar.length < 6 && !SAYILAN.test(t.slice(e[0].length)); e = MADDE.exec(t)) {
      nolar.push(e[2] === undefined ? e[1]! : `${e[1]!}/${e[2]}`);
      t = t.slice(e[0].length);
      const bag = MADDE_BAGI.exec(t);
      if (bag === null) break;
      t = t.slice(bag[0].length);
    }
    const madde = MADDE_SOZU.exec(t);
    if (nolar.length === 0 || madde === null) return [...cikti, ...(onek === "" ? nolar.filter((n) => n.includes("/")) : nolar)];
    const fikralar = (madde[1] ?? "").match(/\p{L}{4,}|[0-9]+/gu)?.map((f) => SIRA_SOZU.indexOf(f) + 1 || Number(f)).filter((n) => n > 0) ?? [];
    cikti.push(...(nolar.length === 1 && !nolar[0]!.includes("/") && fikralar.length > 0 ? fikralar.map((f) => `${nolar[0]!}/${f}`) : nolar));
    t = t.slice(madde[0].length);
    const bag = MADDE_BAGI.exec(t);
    if (bag === null) return cikti;
    t = t.slice(bag[0].length);
  }
  return cikti;
}
/** Suçun ve aykırılığın 6362 sayılı Kanun'daki ve Türk Ceza Kanunu'ndaki adı; tebliğin adında geçen sayılmaz. */
const KONU_ADLARI: readonly (readonly [string, RegExp])[] = [
  ["izinsiz sermaye piyasası faaliyeti", /izinsiz (?:olarak )?sermaye piyasası faaliyet/],
  ["bilgi suistimali", /bilgi suistimali(?! ve piyasa)/],
  ["piyasa dolandırıcılığı", /piyasa dolandırıcılığı(?! inceleme)/],
  ["piyasa bozucu eylem", /piyasa bozucu eylem(?!ler tebli)/],
  ["güveni kötüye kullanma", /güveni kötüye kullan/],
  ["örtülü kazanç aktarımı", /örtülü (?:olarak )?kazanç/],
  ["gerçeğe aykırı bilgi", /gerçeğe aykırı|yanıltıcı/],
  ["bilgi ve belge vermeme", /belge\p{L}{0,12}(?: \p{L}+){0,3} (?:verilmeme|ibraz edilmeme|sunulmama)/u],
  ["sosyal medya paylaşımı", /sosyal medya/],
  ["dolandırıcılık", /hileli davranış|nitelikli dolandırıcılık/],
  ["suça iştirak", /suç(?:a|una|larına) iştirak/],
];
/** Verilmeyen tablodan yazılan: anılan mevzuatın numaraları ve konu, kişiyle ilişkisi kurulmadan. */
function anilan(tablo: string, etiket = "Listede anılan dayanak"): string {
  const t = tekSatir(tablo);
  const dayanak = new Map<string, Set<string>>();
  for (const e of t.matchAll(MEVZUAT_ADI)) {
    const ad = e[1] !== undefined ? `${e[1]} sayılı Tebliğ` : `${e[2] ?? "6362"} sayılı Kanun`;
    const nolar = dayanak.get(ad) ?? new Set();
    const ard = t.slice(e.index + e[0].length, e.index + e[0].length + MADDE_PENCERESI);
    for (const no of maddeler(ard.length < MADDE_PENCERESI ? ard : ard.replace(/\S*$/, ""))) nolar.add(no); // yarım kalan sayı okunmaz
    dayanak.set(ad, nolar);
  }
  const konular = KONU_ADLARI.filter(([, kalip]) => kalip.test(trKucuk(t))).map(([ad]) => ad);
  return (
    (dayanak.size === 0 ? "" : `. ${etiket}: ${[...dayanak].map(([ad, nolar]) => (nolar.size === 0 ? ad : `${ad} m. ${[...nolar].join(", ")}`)).join("; ")}`) +
    (konular.length === 0 ? "" : `. Geçen konu: ${konular.join(", ")}`)
  );
}

/** Kaydın bittiği satır: tutar, satış türü, boş sütun ya da fon adı. Tutarın yalnız son öbeğine bakılır: bütün zincir aransa süre uzun zincirde kareyle büyürdü. */
const KAYIT_SONU = /(?:[0-9]\.[0-9]{3}(?:,[0-9]{1,2})?|- -|[Yy]atırımcı|Arz|Dışı|[Ss]atış|Tahsisli|Fonu?\)?)$/;
const SONU_TUTAR = /(?<![0-9.,])[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{1,2})?$/;
const BIRLER = "bir iki üç dört beş altı yedi sekiz dokuz".split(" ");
const ONLAR = "on yirmi otuz kırk elli altmış yetmiş seksen doksan".split(" ");
/** Sürenin sayısı: `6`, `6 (Altı)`, `on sekiz`, `altı (6)`. */
const SURE_SAYISI = `(?:[1-9][0-9]{0,2}(?:\\s?\\([\\p{L}\\s]{2,16}\\))?\\s?|(?:(?:${yazimlari(ONLAR.join(" "))})(?:\\s?(?:${yazimlari(BIRLER.join(" "))}))?|(?:${yazimlari(BIRLER.join(" "))}))(?:\\s\\([0-9]{1,3}\\))?\\s)`;
const sureBirimi = (birim: string): string => `(?:${yazimlari(birim)})(?:l[ıiuü][kğ]\\p{Ll}{0,4}|L[IİUÜ][KĞ]\\p{Lu}{0,4}|y?[ae]|[dt][ae]n?|[ıiuü]n?)?(?!\\p{L})`;
const ARDINDAKI = (birimler: string): string => `(?:\\s(?:ve\\s)?${SURE_SAYISI}${sureBirimi(birimler)})?`;
/** `6 ay`, `3 aylık`, `2 yıla kadar`, `süresiz`; birimi küçülerek süren (`1 yıl 6 ay`) tek süredir. */
const SURE_YAZIMI = `${SURE_SAYISI}(?:${sureBirimi("yıl")}${ARDINDAKI("ay")}${ARDINDAKI("gün")}|${sureBirimi("ay")}${ARDINDAKI("gün")}|${sureBirimi("hafta gün")})|(?:${yazimlari("süresiz")})(?!\\p{L})`;
/** Binlik ayraçlı tutar ya da önünde ne varsa olsun para sözüyle biten sayı. Boşlukla ayrılan binlik (`1 250 000 TL`) ancak para sözüyle okunur. */
const TUTAR_YAZIMI = "[1-9][0-9]{0,2}(?:\\.[0-9]{3})+(?:,[0-9]{1,2})?(?:\\s?(?:TL|TRY|₺))?|(?<!(?<!\\p{L})m(?:d|adde)?\\.? )[1-9][0-9]{0,2}(?: [0-9]{3})+(?:,[0-9]{1,2})?\\s?(?:TL|TRY|₺)|[1-9][0-9]{0,8}(?:,[0-9]{1,2})?\\s?(?:TL|TRY|₺)";
const olcuKalibi = (yazim: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}*•.,/-])(?:${yazim})(?![\\p{L}\\p{N}]|[.,/-][0-9])`, "gu");
const [SURE, TUTARLAR] = [olcuKalibi(SURE_YAZIMI), olcuKalibi(TUTAR_YAZIMI)];
/** Cezanın ölçüsü: tutar ya da süre. */
const OLCU = olcuKalibi(`${TUTAR_YAZIMI}|${SURE_YAZIMI}`);
const KAYIT_SURER = /^(?:[0-9]{1,3}(?:\.[0-9]{3})+|ABD|Amerikan|Avro|Euro|EUR|USD|GBP|TL|TRY|\(|- |ve |Yurt|Tahvil|Finansman|Sepeti)/;
function kayitlaraBol(satirlar: readonly string[]): string[] {
  const kayitlar: string[] = [];
  satirlar.forEach((s, i) => {
    if (i === 0 || (KAYIT_SONU.test(satirlar[i - 1]!) && !KAYIT_SURER.test(s))) kayitlar.push(s);
    else kayitlar[kayitlar.length - 1] += `\n${s}`;
  });
  return kayitlar;
}
const kayitYaz = (k: string): string => spkMetniniSuz(k, true).trim();

/** Kimlik numarası yazan kişiler; numarası yazmayan kişi de varsa sayı söylenmez. Aynı maske iki kişinin de olabilir. */
const kimlikliSayisi = (t: string): string => {
  const kimlik = t.match(TCKN) ?? [];
  const ayri = new Set(kimlik).size;
  return kimlik.length > 0 && kimlik.length >= kisiAdlari(t) ? `: kimlik numarası yazan ${ayri < kimlik.length ? "en az " : ""}${ayri} kişi` : "";
};

/** Küçük harfli sözü çok, tutarı olmayan satırlar cümledir: biten her cümle ayrı satır. `onceki`: önlerindeki metin. */
function cumleler(satirlar: readonly string[], onceki: string): string {
  const cikti: string[][] = [[]];
  for (const s of satirlar) {
    cikti.at(-1)!.push(s);
    if (BITMIS.test(s)) cikti.push([]);
  }
  return cikti.filter((x) => x.length > 0).map((x, i, hepsi) => metinYaz(x, i === 0 ? onceki : hepsi[i - 1]!.at(-1))).join("\n");
}
const KUCUK_PAYI = 0.6;
const duzYaziMi = (t: string): boolean => {
  const hepsi = t.match(/(?<![\p{L}\p{M}])[\p{L}\p{M}]{2,}/gu) ?? [];
  return hepsi.length >= 6 && t.search(TUTAR) === -1 && !NUMARALI.test(t) && !adaBenzer(t) && hepsi.filter((w) => /^\p{Ll}/u.test(w)).length >= KUCUK_PAYI * hepsi.length;
};

/** Kişi ya da şirket sütunu taşıyan en az iki satırlık başlık. */
const tabloBasiMi = (satirlar: readonly string[]): boolean => satirlar.length > 1 && satirlar.every(sutunMu) && satirlar.flatMap(sozler).some((w) => OZNE.has(w) || BASKA_OZNE.has(w) || w === "uygulanan" || w === "bulunulan");
/** Verinin ardından gelen `tabloBasiMi` yeni bir tabloyu açar; sayfa başında yinelenen başlık açmaz. */
function tablolaraBol(satirlar: readonly string[]): string[][] {
  const [cikti, ilkVeri]: [string[][], number] = [[[]], satirlar.findIndex((s) => !sutunMu(s))];
  let sonBaslik = new Set(satirlar.slice(0, Math.max(0, ilkVeri)));
  satirlar.forEach((s, i) => {
    if (i > ilkVeri && ilkVeri !== -1 && sutunMu(s) && !sutunMu(satirlar[i - 1]!)) {
      const son = satirlar.findIndex((x, n) => n > i && !sutunMu(x));
      const baslik = satirlar.slice(i, son === -1 ? undefined : son);
      if (!baslik.every((x) => sonBaslik.has(x)) && tabloBasiMi(baslik)) {
        cikti.push([]);
        sonBaslik = new Set(baslik);
      }
    }
    cikti.at(-1)!.push(s);
  });
  return cikti;
}

const GUNLER: Readonly<Record<string, number>> = { gün: 1, hafta: 7, ay: 30, yıl: 365 };
const SURE_PARCASI = new RegExp(`(${SURE_SAYISI})(${yazimlari("yıl ay hafta gün")})`, "gu");
/** Bulunan süre → hep aynı yazım ve gün olarak boyu: `6 (Altı) Ay` → `6 ay`. */
function sureyiOku(sure: string): readonly [string, number] {
  const parcalar = Array.from(sure.matchAll(SURE_PARCASI), (e) => {
    const sozler = trKucuk(e[1]!).match(/\p{L}+/gu) ?? [];
    const sayi = Number(/[0-9]+/.exec(e[1]!)?.[0] ?? sozler.reduce((n, w) => n + 10 * (ONLAR.indexOf(w) + 1) + BIRLER.indexOf(w) + 1, 0));
    return [sayi, trKucuk(e[2]!)] as const;
  });
  return parcalar.length === 0 ? ["süresiz", Infinity] : [parcalar.map(([n, birim]) => `${n} ${birim}`).join(" "), parcalar.reduce((n, [sayi, birim]) => n + sayi * GUNLER[birim]!, 0)];
}
/** Sayısı okunamayan süre: `bir buçuk yıl`, `1,5 yıl`. */
const OKUNMAYAN_SURE = /(?:[0-9][.,][0-9]{1,2}|(?<!\p{L})(?:buçuk|yarım))\s?(?:yıl|ay|hafta|gün)(?:l[ıiuü][kğ]|[ae]|[dt][ae]n?)?(?!\p{L})/u;
/** Okunmayan tutar: sözle yazılan (`2,5 milyon TL`) ya da satırı bitiren, ayracı alışılmadık ya da hiç olmayan sayı (`950,00`, `1,250,000.00`, `1 250 000`). Ayraçsız düz sayı (`1250000`) ayrıca sorulur: sicil ya da üye numarası da olabilir, yıl değildir. */
const SOZLE_TUTAR = /(?:milyon|milyar|bin)\s?(?:tl(?!\p{L})|try(?!\p{L})|₺|türk lira|lira)/u;
const OKUNMAYAN_TUTAR = /(?<![\p{L}\p{N}*•.,/%-])(?!(?:19|20)[0-9]{2}(?![0-9]))(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?|[1-9][0-9]{0,2}(?: [0-9]{3})+|[0-9]{1,9},[0-9]{1,2}|([0-9]{4,9}))(?=[.,;]?$)/gmu;
/** Süre sütununda iki tarih: `05.11.2026-05.05.2027`. */
const TARIH_ARALIGI = /[0-9]{1,2}[./][0-9]{1,2}[./][0-9]{4}\s?(?:[-–—]|il[ea])\s?[0-9]{1,2}[./][0-9]{1,2}[./]/;
/** Tutarın Türk lirası olmadığını düşündüren sözler. */
const YABANCI_PARA = /(?<!\p{L})(?:(?:abd|usd|eur|gbp|chf|jpy|yen|frank|ruble)(?!\p{L})|avro|euro|dolar|sterlin|ingiliz)|[€$£]/u;
/** Küçükten büyüğe, yinelenen bir kez: hangi satırın olduğu çıkarılamaz. */
const siraliYaz = (olculer: ReadonlyMap<string, number>): string => [...olculer].sort((a, b) => a[1] - b[1]).map(([yazi]) => yazi).join(", ");
const SATIR_SONU = "(?:\\s(?:ABD Doları|Avro|Euro|EUR|USD|GBP))?[.,;]?$";
/** Ölçüyle biten satır. */
const OLCUYLE_BITER = new RegExp(`${OLCU.source}${SATIR_SONU}`, "u");

const SATIR_BITTI = /^[.,;]? *(?:\n|$)/;
type OzetBilgisi = { baslik: string; onceki: string; kesin: boolean };
/** Yaptırım tablosunun yerine yazılan: hiçbir satır verilmez, ölçülerin kime ait olduğu söylenmez. `kesin` değilse tablonun yaptırım tablosu olduğu da söylenmez. */
function yaptirimOzeti(satirlar: readonly string[], { baslik, onceki, kesin }: OzetBilgisi): string {
  const t = satirlar.join("\n");
  const [ham, sutunlar] = [trKucuk(t), trKucuk(baslik)];
  const [yazilar, sureler] = [new Map<number, string>(), new Map<string, number>()];
  let eksikTutar = SOZLE_TUTAR.test(ham);
  for (const [yazi] of t.matchAll(SURE)) sureler.set(...sureyiOku(yazi));
  for (const e of t.matchAll(TUTARLAR)) {
    const sayi = e[0].replace(/\s?(?:TL|TRY|₺)$/, "").replaceAll(" ", ".");
    const ard = t.slice(e.index + e[0].length);
    if (sayi === e[0] && !ozetinTutariMi(t, e.index, sayi, sutunlar)) {
      eksikTutar ||= sayi.length > 12 && (!ipMi(sayi) || SATIR_BITTI.test(ard)); // on ve daha çok hane: numara ya da internet adresi de olabilir
      continue;
    }
    const deger = Number(sayi.replaceAll(".", "").replace(",", "."));
    if (!/^(?:\s?adet| ?(?:pay|lot|birim))(?! sahib)/.test(ard) && !yazilar.get(deger)?.includes(".")) yazilar.set(deger, sayi); // aynı değer bir kez, ayraçlı yazımıyla
  }
  const tutarlar = new Map(Array.from(yazilar, ([deger, yazi]) => [yazi, deger] as const));
  const tutarBeklenir = tutarlar.size > 0 || /tutar|ceza|ipc|miktar/.test(`${trKucuk(onceki)} ${sutunlar}`);
  eksikTutar ||= Array.from(t.matchAll(OKUNMAYAN_TUTAR)).some((e) => (e[1] === undefined || tutarBeklenir) && !NUMARA_ONU.test(trKucuk(t.slice(Math.max(0, e.index - 40), e.index))));
  // Süre sütunu varsa ya da yasak, süresi önündeki metinde de yazmadan geçiyorsa okunamayan süre söylenir. Tutar yazan tabloda yalnız sütuna bakılır: `işlem yasağına aykırılık` cezanın nedenidir.
  const sureli = /(?<!\p{L})süre(?!kli)/u.test(sutunlar) || (/yasa[ğk]/.test(sutunlar) && onceki.search(SURE) === -1) || (tutarlar.size === 0 && /(?<!\p{L})(?:süreyle|süre ile|süresince|işlem (?:yapma )?yasa[ğk])/u.test(ham));
  const okunmayanSure = OKUNMAYAN_SURE.test(ham) || ((/(?<!\p{L})süre(?!kli)|yasa[ğk]/u.test(sutunlar) || (tutarlar.size === 0 && sureler.size > 0)) && TARIH_ARALIGI.test(t));
  return (
    `[${kesin ? "Yaptırım tablosu" : "Tablo verilmedi"}` +
    (tutarlar.size === 0 ? "" : `. Tabloda geçen farklı tutarlar: ${siraliYaz(tutarlar)}${YABANCI_PARA.test(`${trKucuk(onceki)} ${ham}`) || /(?<!\p{L})(?:adedi|pay sayısı)(?!\p{L})/u.test(`${sutunlar} ${ham}`) ? "" : " TL"}`) +
    (eksikTutar ? ". Kimi tutar okunamadı" : "") +
    (sureler.size === 0 ? (sureli || okunmayanSure ? ". Süre okunamadı" : "") : `. Tabloda geçen farklı süreler: ${siraliYaz(sureler)}${okunmayanSure ? ". Kimi süre okunamadı" : ""}`) +
    `${anilan(t, "Anılan maddeler")}. Satırlar ${kesin ? "verilmedi: kişi mi şirket mi oldukları gösterilmez" : "kişi ya da şirket olabilir"}, resmî bağlantıdan açın]`
  );
}
/** Para sözü olmayan sayı tutar mı? Satırı bitiren de tutardır; on–on bir haneliyse numara sözü, numara sütunu ya da geçerli bir kimlik numarası olmadıkça. */
function ozetinTutariMi(t: string, i: number, sayi: string, sutunlar: string): boolean {
  if (tutarMi(t, i, sayi, false)) return true;
  if (ipMi(sayi) || !SATIR_BITTI.test(t.slice(i + sayi.length))) return false;
  const hane = sayi.replace(/,.*$|\./g, "");
  return hane.length < 10 || (!NUMARA_ONU.test(trKucuk(t.slice(Math.max(0, i - 40), i))) && !/(?:no|numarası)$/.test(sutunlar) && maskele(hane).metin === hane);
}

/** Baş harfiyle yazılmış ad: `H. MADEN`. Kaydın son şirket ekinden sonrasında aranır; unvanın kendisi de baş harfle başlayabilir. */
const BAS_HARFLI_AD = /(?<![\p{L}\p{N}.])(?:\p{Lu}\. ?){1,3}(?!Tertip|Gru[bp]|Tip|Dilim|Seri)\p{Lu}[\p{L}\p{M}]+/u;
/** `onceki`: tablonun önündeki metin. */
function tabloYaz(satirlar: readonly string[], onceki: string, eksik: boolean, yaptirim: Yaptirim): string {
  const t = satirlar.join("\n");
  const adresler = say(ALAN_ADI, t);
  if (adresler * 2 >= satirlar.length) return `[İnternet adresi listesi verilmedi${satirlar.every((s) => say(ALAN_ADI, s) === 1) ? `: ${adresler} adres` : ""}]`;
  const ilkVeri = satirlar.findIndex((s) => !sutunMu(s));
  const basliklar = satirlar.slice(0, ilkVeri === -1 ? satirlar.length : ilkVeri);
  const govde = satirlar.slice(basliklar.length).filter((s) => !basliklar.includes(s));
  const g = govde.join("\n");
  const baslik = basliklar.flatMap(sozler);
  const [kimlik, vergi, adlar, sira, ekler] = [new Set(g.match(TCKN)).size, say(VKN, g), kisiAdlari(g), siraSayisi(govde), say(SIRKET_YA_DA_FON, g)];
  const adBasligi = baslik.some((w) => w.startsWith("soyad"));
  const kisiBasligi = adBasligi || baslik.some((w) => KISI_SUTUNU.has(w)) || /(?<!\p{L})(?:kişi(?:ler|lere|lerin|nin)?|şahıs\p{L}*|ad(?:ı|ları)? (?:ve )?soyad\p{L}*)(?!\p{L})[^.]{0,120}[.:]?$/u.test(trKucuk(onceki).slice(-220));
  const sutunlar = baslik.length === 0 ? [] : [`Sütunlar: ${baslik.join(" ")}`];
  const kayitlar = kayitlaraBol(govde);
  const ilkSatirlar = kayitlar[0]?.split("\n").slice(0, 4).join(" ") ?? "";
  // Satırın kişinin mi şirketin mi olduğu tahmin edilmez. Yalnız belirsiz kararda, başlıksız, ölçüsüz ve unvansız satırlar düz yazı olabilir: aşağıda bakılır.
  const duz = yaptirim === "belirsiz" && baslik.length + ekler === 0 && !olculu(g);
  if (yaptirim !== null && !duz) return yaptirimOzeti(govde, { baslik: basliklar.join(" "), onceki, kesin: yaptirim === "yaptırım" });
  if (kimlik > 0 || adlar > 0 || kisiBasligi) {
    const sayilar = [kimlik, adlar, sira].filter((n) => n > 0);
    const kesin = sira > 0 && new Set(sayilar).size === 1 && vergi === 0 && ekler === 0;
    return `[Kişi listesi verilmedi${kesin ? `: ${sayilar[0]!} kişi` : kimlikliSayisi(g)}${anilan(g)}]`;
  }
  if (eksik) return `[Tablo verilmedi: kişi listesi olabilir${anilan(g)}]`;
  // Şirketlerin ya da fonların tablosu: başlığı onları anar, içinde numara ve ada benzeyen dizi yoktur, her kaydında şirket ya da fon eki vardır; eki olmayanda gizli söz de yoktur (öncekinin ikinci satırı).
  // Tanınmayan başlıkta da kişi sütunu aranır.
  const anar = !KISI_SOZU.test(ilkSatirlar) && !KISI_OLABILIR.test(baslik.join(" ")) && (SIRKET_SUTUNU.test(baslik.join(" ")) || UNVAN_SUTUNU.test(ilkSatirlar));
  const sirketler = anar && ekler > 0 && !NUMARALI.test(g) && !adaBenzer(g) && kayitlar.every((k) => !BAS_HARFLI_AD.test(k.split(SIRKET_YA_DA_FON).at(-1)!) && (k.search(SIRKET_YA_DA_FON) !== -1 || !kayitYaz(k).includes(GIZLI)));
  if (!sirketler) return baslik.length === 0 && duzYaziMi(g) ? cumleler(govde, onceki) : `[Tablo verilmedi: kişi listesi olabilir${anilan(g)}]`;
  // Son sütunu da şirket olan tabloda satırın nerede bittiği okunamaz.
  if (baslik.some((w) => w.startsWith("kullanıcı"))) return [`Sütunlar (satır sınırları belirsiz): ${baslik.join(" ")}`, kayitlar.map(kayitYaz).join(" ")].join("\n");
  return [...sutunlar, ...kayitlar.map((k) => `- ${kayitYaz(k)}`)].join("\n");
}

/** Metnin son sözü ad olabilir mi: gizli, büyük harfli bir söz ya da baş harf? Ardındaki satırın ilk sözü o zaman soyadıdır. */
function adlaBiter(metin: string): boolean {
  const satir = metin.slice(-200);
  const e = /([\p{L}\p{M}\p{N}]+)(\.?)$/u.exec(satir);
  return e !== null && /\p{Lu}/u.test(e[1]!) && (e[2] === "" || BAS_HARF.test(e[1]!)) && spkMetniniSuz(satir).replace(/\.$/, "").endsWith(GIZLI);
}
/** Roma rakamı sanılabilen baş harf: `V. Demirbaş`. */
const ROMA = /^[IVX]\.$/;
/** `onceki`: paragrafın önündeki metin. */
function metinYaz(satirlar: readonly string[], onceki = ""): string {
  const isaret = ISARET.exec(satirlar[0]!)?.[0] ?? "";
  const govde = [satirlar[0]!.slice(isaret.length), ...satirlar.slice(1)].join("\n");
  const im = isaret.replace(" :", ":");
  const roma = ROMA.test(isaret.trim());
  if (!roma && !(isaret === "" && /^\p{Lu}/u.test(govde) && adlaBiter(onceki))) return `${im}${spkMetniniSuz(govde)}`;
  // İlk söz soyadı olabilir: bilinmeyen bir adın ardındaymış gibi süzülür. Yine görünüyorsa bilinen bir öbektir, eklenen maske kalkar.
  const m = spkMetniniSuz(`${GIZLENECEK} ${govde}`);
  const ilk = /^[^\p{L}]*[\p{L}\p{M}]+/u.exec(govde)?.[0] ?? "";
  return m.startsWith(`${GIZLI} ${ilk}`) ? `${im}${m.slice(GIZLI.length + 1)}` : m;
}

// --- bölüm ve kararlar ------------------------------------------------------------------------------------------------------

const BOLUM_BASI = /^([A-ZÇĞİÖŞÜ]) ?[.)–-] ?(\p{Lu}[^\p{Ll}]{7,})$/u;
/** Baş harfleri büyük yazılmış bölüm başlığı: `B. Suç Duyurusu, İdari Para Cezası ile`. Ancak harfi sıradaki olunca bölüm açar. */
const KUCUK_BASLIK = /^([A-ZÇĞİÖŞÜ]) ?[.)–-] ?((?:\p{Lu}[\p{L}\p{M}]*|\/)(?:[\s,/]+(?:\p{Lu}[\p{L}\p{M}]*|ve|ile|veya)){1,20})$/u;
const BASLIK_DEVAMI = /^(?:VE )?(?:TEDBİRLER|ARAÇLARI|SERMAYE PİYASASI ARAÇLARI|PİYASASI ARAÇLARI|KARARLARI|SONUÇLARI|DURUMLAR|İZİNLERİ|YAPTIRIM VE TEDBİRLER|DİĞER YAPTIRIM VE TEDBİRLER)$/;
const DUYURU = "Duyuru ve ilke kararları";
/** Bölümün adı kapınındır; aranan sözle her bölüm eşleşmesin diye kısadır. */
const BOLUMLER: readonly (readonly [RegExp, string])[] = [
  [/İHRAÇ BELGESİ|İZAHNAME|HALKA ARZ/, "İzahname ve ihraç belgesi onayları"],
  [/FAALİYET İZ/, "Faaliyet izinleri"],
  [/ORTAKLIK YAPI/, "Ortaklık yapısı değişiklikleri"],
  [/SUÇ DUYURU|PARA CEZA|YAPTIRIM|TEDBİR/, "Yaptırımlar"],
  [/BAŞVURU SONU/, "Diğer başvuru sonuçları"],
  [/DUYURU|İLKE KARAR/, DUYURU],
  [/ÖZEL DURUM/, "Diğer özel durumlar"],
];
const TANINMAYAN = "Başlığı tanınmayan bölüm";
/** Kararda geçen konular; başlığa en çok `KONU_AZAMI`si yazar. */
const KONULAR: readonly (readonly [string, RegExp])[] = [
  ["idari para cezası", /idari para ceza/],
  ["suç duyurusu", /suç duyuru/],
  ["işlem yasağı", /işlem (?:yapma )?yasa[ğk]/],
  ["erişim engeli", /erişim\p{L}{0,12} engel/u],
  ["yetki iptali", /yetki[^.]{0,88}iptal|faaliyet[^.]{0,48}durdur/u],
  ["yönetim kurulu üyeliği", /yönetim kurulu üyeli[ğk]/],
  ["ilke kararı", /ilke karar/],
  ["halka arz", /halka arz/],
  ["borçlanma aracı", /borçlanma arac|borçlanma araç|finansman bonosu/],
  ["kira sertifikası", /kira sertifika/],
  ["menkul kıymetleştirme", /varlığa dayalı|ipoteğe dayalı/],
  ["sermaye artırımı", /sermaye(?:[^.;]|\.(?=[0-9])){0,128}art[ıi]r/u],
  ["sermaye azaltımı", /sermaye\p{L}{0,12} azalt/u],
  ["birleşme", /birleşme/],
  ["bölünme", /bölünme/],
  ["pay alım teklifi", /pay alım teklif/],
  ["pay devri", /pay\p{L}{0,12} devr/u],
  ["esas sözleşme değişikliği", /esas\s(?:sözleşme)/],
  ["ihraç belgesi", /ihraç belgesi/],
  ["kitle fonlaması", /kitle fon/],
  ["kripto varlık", /kripto/],
  ["fon", /(?<!\p{L})fon(?:un|ların|u|lar)?(?!\p{L})/u],
  ["dönüşüm", /dönüşüm/],
  ["tasfiye", /tasfiye/],
];
const KONU_AZAMI = 3;

type Bolum = { harf: string | null; ad: string; satirlar: string[] };
/** İlk başlıktan önceki satırlar ve tanınmayan başlığın bölümü `TANINMAYAN` adıyla yazılır: karar ne kaybolur ne de önceki bölüme bağlanır. */
function bolumleriBul(satirlar: readonly string[]): Bolum[] {
  const cikti: Bolum[] = [];
  const bastaki: string[] = [];
  let baslikMi = false; // önceki satır bölüm başlığı mı
  for (const s of satirlar) {
    const sonraki = cikti.length === 0 ? "A" : String.fromCharCode(cikti.at(-1)!.harf!.charCodeAt(0) + 1);
    const [buyuk, kucuk] = [BOLUM_BASI.exec(s), KUCUK_BASLIK.exec(s)];
    const e = buyuk ?? (kucuk?.[1] === sonraki ? kucuk : null);
    const yazi = (e?.[2] ?? "").toLocaleUpperCase("tr");
    const ad = BOLUMLER.find(([kalip]) => kalip.test(yazi))?.[1];
    if (e !== null && (ad !== undefined || (e[1] === sonraki && (buyuk === null || (yazi.trim().split(" ").length >= 3 && !/^\p{Lu}\.|[0-9]/u.test(yazi)))))) {
      // Tanınmayan küçük harfli başlık bir ad da olabilir: satır süzülüp yazılır.
      cikti.push({ harf: e[1]!, ad: ad ?? TANINMAYAN, satirlar: ad === undefined && buyuk === null ? [s] : [] });
      baslikMi = true;
      continue;
    }
    if (!(baslikMi && BASLIK_DEVAMI.test(s.toLocaleUpperCase("tr")))) (cikti.at(-1)?.satirlar ?? bastaki).push(s);
    baslikMi = false;
  }
  return cikti.length > 0 && bastaki.length > 0 ? [{ harf: null, ad: TANINMAYAN, satirlar: bastaki }, ...cikti] : cikti;
}

/** `yaptırım`: yaptırım kararı. `ceza`: yaptırım olmayan bölümde ceza, yetki iptali ya da önlem sözü geçen karar; duyuruda ve harfsiz bültende yalnız önlem sözü geçen. `belirsiz`: ancak geniş sözler geçiyor. Üçünde de tablonun satırı verilmez; yalnız ilkinde yaptırım tablosu denir. */
type Yaptirim = "yaptırım" | "ceza" | "belirsiz" | null;
/** `kopuk`: bu karar ya da ardındaki, başlıklı kararların arasında başlıksız açılıyor; önceki tablonun satırı olabilir. Türü öncekininkidir, ilk satırı başlık sayılmaz. */
type Karar = { yer: string; satirlar: string[]; ust?: number; yaptirim?: Yaptirim; kopuk?: boolean };
/** Bölümü tanınan kararı bölümü söyler. Duyuruda, harfsiz ve başlığı tanınmayan bölümde kararın sözlerine bakılır. */
function yaptirimTuru(b: Bolum, k: Karar): Yaptirim {
  if (k.yaptirim !== undefined) return k.yaptirim;
  if (b.ad === "Yaptırımlar") return "yaptırım";
  const ham = k.satirlar.join("\n");
  const birlesik = ham.replace(/(?<=\p{L})[-‐\u00AD]\n(?=\p{L})/gu, ""); // satır sonunda bölünen söz (`ip-` / `taline`) iki hâliyle de aranır
  const t = trKucuk((birlesik === ham ? ham : `${ham}. ${birlesik}`).replaceAll("\n", " "));
  if (b.harf !== null && b.ad !== DUYURU && b.ad !== TANINMAYAN) return CEZA_SOZU.test(t) || YETKI_IPTALI.test(t) || ONLEM_SOZU.test(t) ? "ceza" : null;
  return CEZA_SOZU.test(t) || YETKI_IPTALI.test(t) ? "yaptırım" : ONLEM_SOZU.test(t) ? "ceza" : YAPTIRIM_SOZU.test(t) ? "belirsiz" : null;
}
const UNVAN_EKI = `${SIRKET_YA_DA_FON.source}\\.?`;
/** Unvanın sözleri ve eki. Şirket ekinin ardındaki `ve` unvanın içinde değildir: yeni bir özneyi bağlar. */
const UNVANIN_KALANI = `(?:\\s\\p{Lu}[\\p{L}\\p{M}]*\\.?|(?<!${UNVAN_EKI})\\sve(?!\\p{L})){0,14}\\s${UNVAN_EKI}`;
const BAGLI_UNVAN = `\\sve\\s\\p{Lu}[\\p{L}\\p{M}]*\\.?${UNVANIN_KALANI}`;
/** Gizlenen adın ardındaki unvan (`[…] Enerji AŞ`) ve ona `ve` ile bağlananlar. Arada başka ayraç varsa durur. */
const ADIN_ARDINDAKI_UNVAN = new RegExp(`\\[…\\](${UNVANIN_KALANI})((?:${BAGLI_UNVAN})*)`, "gu");
const BAGLI_UNVANLAR = new RegExp(BAGLI_UNVAN, "gu");
/** Yaptırım kararının cümlesi: cezanın kişiye mi şirkete mi verildiği unvandan okunmasın diye adın ardındaki unvan da gizlenir. İki özne iki `[…]` olarak kalır; `[…] ve Ticaret AŞ` tek unvandır. */
const unvaniGizle = (m: string): string =>
  m.replace(ADIN_ARDINDAKI_UNVAN, (_, ilk: string, bagli: string) => GIZLI + ` ve ${GIZLI}`.repeat((/^ ve (?!Ticaret|Tic\.|Sanayi|San\.|Pazarlama|Paz\.)/.test(ilk) ? 1 : 0) + say(BAGLI_UNVANLAR, bagli)));
const KARAR_NO = /^([0-9]{1,2})\. ?(?=\p{L}|["“])/u;
/** Kısa ve küçük harfli sözü az satır; karar başlığının sözüyle bitmiyorsa addır. `-ler` ile biten soyadı (`Güler`) başlık sayılmasın diye başlık sözleri kapalı listedir. */
const adListesiSatiri = (s: string): boolean => s.length < 60 && kucukSozSayisi(s) < 2 && !suzgec().baslikSonu.has(sozler(s).at(-1) ?? "");

/** Numaralı satıra gelindiğinde kararın türü bu kadar satırından okunur: uzun listede her satırda baştan okumak süreyi karesiyle büyütür. */
const TUR_SATIRI = 60;
const baslikSatiriMi = (s: string): boolean => suzgec().baslikSonu.has(sozler(s).at(-1) ?? "");
/** Numaralı kararlar. Kararın içindeki `1.`den başlayan liste yeni karar açmaz: ad listesine benzeyen satır, sırası uysa da listenindir. Yaptırım kararında kimlik taşıyan ya da ölçüyle biten numaralı satır da, başlıklı kararın listesinde başlık olmayan satır da tablonundur. */
function kararlaraBol(b: Bolum): Karar[] {
  const { satirlar } = b;
  const cikti: Karar[] = [];
  let liste = 0;
  for (const [i, s] of satirlar.entries()) {
    const no = Number(KARAR_NO.exec(s)?.[1] ?? 0);
    const beklenen = Number(cikti.at(-1)?.yer || 0) + 1;
    const son = cikti.at(-1);
    const tur = no === beklenen && son !== undefined ? yaptirimTuru(b, { ...son, satirlar: son.satirlar.slice(0, TUR_SATIRI) }) : null;
    const yaptirim = tur !== null;
    // Başlığı tanınmasa da cümleyle bitmeyen karar tablodadır.
    const [baslik, bitmedi] = [baslikSatiriMi(s) && !/^[0-9]+\. ?\p{Ll}/u.test(s), yaptirim && !YUKLEM.test(son!.satirlar.at(-1)!)];
    const tabloda = yaptirim && !baslik && (baslikSatiriMi(son!.satirlar[0]!) || bitmedi);
    const satirMi = yaptirim && (NUMARALI.test(s) || (OLCUYLE_BITER.test(s) && !/^(?:\p{Ll}|TL|TRY|₺)/u.test(satirlar[i + 1] ?? "")) || (BITMIS.test(s) && olculu(s) && satirGibiMi(s)) || NEDENLE_BITER.test(s));
    if ((no === 1 && beklenen > 1) || satirMi) liste = no;
    const listeden = liste > 0 && (no === liste || no === liste + 1) && (no !== beklenen || satirMi || adListesiSatiri(s) || tabloda);
    if (listeden) liste = no;
    if (no === beklenen && !listeden) {
      // Soyadı başlık sözüyle aynı olabilir (`2. Hasan Payları`): sürmekte olan numaralı tablonun sıradaki satırıysa tür yine öncekinindir.
      const kopuk = yaptirim && ((!baslik && (adListesiSatiri(s) || son!.kopuk === true || tabloda)) || (bitmedi && no === liste + 1 && liste > 0));
      if (kopuk) son!.kopuk = true;
      cikti.push({ yer: String(no), satirlar: [s.replace(KARAR_NO, "")], ...(kopuk ? { kopuk, yaptirim: tur } : {}) });
      liste = 0;
    } else if (cikti.length === 0) cikti.push({ yer: "", satirlar: [s] });
    else cikti.at(-1)!.satirlar.push(s);
  }
  return cikti;
}

const ALT_NO = /^([a-zçğıöşü])\) ?/u;
const ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz";
/** `a)`, `b)` altlarının her biri kendi yüklemiyle biten ayrı bir karardır; tek kararın koşullarıysa bölünmez. Üst satırlar (tarih, karar numarası) her altta yinelenir. */
function altlaraBol(b: Bolum, k: Karar, genis: number): Karar[] {
  const yerler: number[] = [];
  k.satirlar.forEach((s, i) => {
    const harf = ALT_NO.exec(s)?.[1];
    if (harf === undefined) return;
    const onceki = yerler.length === 0 ? null : ALT_NO.exec(k.satirlar[yerler.at(-1)!]!)![1]!;
    const fark = onceki === null ? (harf === "a" ? 1 : 0) : ALFABE.indexOf(harf) - ALFABE.indexOf(onceki);
    if (fark === 1 || (fark === 2 && onceki !== null)) yerler.push(i);
  });
  const altlar = yerler.map((bas, n) => k.satirlar.slice(bas, yerler[n + 1]));
  const [ust, yaptirim] = [k.satirlar.slice(0, yerler[0]), yaptirimTuru(b, k)];
  // Üstte tablo varsa bölünmez: yinelenen üst satırlar düz yazı gibi okunur, kişinin cezası görünürdü.
  // Yaptırım kararında başlık ve giriş (`:`, `;`, `,`) dışındaki her tablo satırı yeter.
  const tablolu = (x: Blok): boolean => x.tur === "tablo" && ((yaptirim !== null && x.satirlar.some((s) => s !== ust[0] && !/[:;,]["”)]{0,2}$/.test(s))) || x.satirlar.some((s, i) => NUMARALI.test(s) || SONU_TUTAR.test(s) || tabloBasiMi(x.satirlar.slice(i, i + 2))) || olculu(x.satirlar.join("\n")) || adaBenzer(x.satirlar.join("\n")));
  if (altlar.length < 2 || bloklar(ust, genis, yaptirim).some(tablolu) || !altlar.every((a) => /(?:m[ıiuü]şt[ıiuü]r|m[ae]kt[ae]d[ıi]r)(?!\p{L})/u.test(a.join(" ")))) return [k];
  return altlar.map(([ilk, ...kalan]) => ({ yer: `${k.yer}.${ALT_NO.exec(ilk!)![1]!}`, satirlar: [...ust, ilk!.replace(ALT_NO, ""), ...kalan], ust: ust.length, yaptirim, kopuk: k.kopuk === true }));
}

function kararYaz(b: Bolum, k: Karar, genis: number, eksik: boolean): BultenBolumu {
  // Başlık satırı (`İdari Para Cezaları`) paragraf değildir ama tablo da değildir. Tutar, süre ya da numara yazan satır başlık değildir.
  const ilk = k.satirlar[0]!;
  const ust = k.ust ?? (!(k.kopuk === true && !baslikSatiriMi(ilk)) && /^\p{Lu}/u.test(ilk) && k.satirlar.length > 1 && !NUMARALI.test(ilk) && !olculu(ilk) && !tabloBasiMi(k.satirlar.slice(0, 2)) && (ilk.endsWith(":") || (ilk.length < genis && !BITMIS.test(ilk))) ? 1 : 0);
  const parcalar: string[] = [];
  const ham = trKucuk(k.satirlar.join(" "));
  const yaptirim = yaptirimTuru(b, k);
  if (ust > 0) parcalar.push(yaptirim === null ? spkMetniniSuz(k.satirlar.slice(0, ust).join("\n")) : unvaniGizle(spkMetniniSuz(k.satirlar.slice(0, ust).join("\n"))));
  let onceki = k.satirlar.slice(0, ust);
  for (const blok of bloklar(k.satirlar.slice(ust), genis, yaptirim)) {
    if (blok.tur === "tablo") parcalar.push(tablolaraBol(blok.satirlar).map((t) => tabloYaz(t, onceki.join(" "), eksik, yaptirim)).join("\n"));
    else {
      const metin = metinYaz(blok.satirlar, onceki.at(-1));
      parcalar.push(yaptirim !== null && olculu(blok.satirlar.join("\n")) ? unvaniGizle(metin) : metin);
    }
    onceki = blok.satirlar;
  }
  const konular = KONULAR.filter(([, kalip]) => kalip.test(ham)).slice(0, KONU_AZAMI).map(([ad]) => ad);
  const yer = b.harf === null ? "" : `${[b.harf, k.yer].filter(Boolean).join(".")} · `;
  const govde = parcalar.filter((p) => p !== "").join("\n");
  return { baslik: `${yer}${b.ad}${konular.length === 0 ? "" : `: ${konular.join(", ")}`}`, govde: /\p{L}/u.test(govde) ? govde : "metni verilmedi, bültene bakın" };
}

// --- bülten --------------------------------------------------------------------------------------------------------------------

/** Bültenin numarası ilk satırlarda, tarihiyle yazar: `2026/92 22/12/2026`. */
const BULTEN_NO = /^(?:Bülten No ?:? ?)?((?:19|20)[0-9]{2}) ?\/ ?([0-9]{1,3})(?![0-9/])(?! ?sayılı)/iu;
const BAS_SATIRI = 14;
const noAnahtari = (yil: string, sira: string): string => `${yil}/${Number(sira)}`;

/**
 * Bültenin metni → `bulten.ts` biçiminde kararlar; `KurumEki.isle` olarak bağlanır. `b.eksik`: bir sayfası resim olabilir (yukarıda RESİM SAYFA). Numarası okunamayan bültenin ilk bölümü bunu söyleyen uyarıdır.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: belge başka bir bülten; `ayristirma_kaymasi`/`bolumler_okunamadi`: başlığından başka metni yok.
 */
export function spkBulteni(metin: string, b: { sayi: string | null; eksik: boolean }): string {
  const satirlar = altliksiz(ortuyuYaz(metniDuzenle(metin)).split("\n").map((s) => s.trim()));
  const noSatiri = satirlar.slice(0, BAS_SATIRI).findIndex((s) => BULTEN_NO.test(s));
  const no = noSatiri === -1 ? null : BULTEN_NO.exec(satirlar[noSatiri]!)!;
  const istenen = b.sayi === null ? null : /^([0-9]{4})\/([0-9]{1,3})$/.exec(b.sayi);
  if (no !== null && istenen !== null && noAnahtari(no[1]!, no[2]!) !== noAnahtari(istenen[1]!, istenen[2]!)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  const govde = satirlar.slice(noSatiri + 1).filter((s) => !/^(?:SERMAYE PİYASASI KURULU|(?:HAFTALIK )?BÜLTENİ?)$/.test(s));
  if (govde.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "bolumler_okunamadi");
  const genis = genislik(govde);
  const bulunan = bolumleriBul(govde);
  const bolumler: Bolum[] = bulunan.length > 0 ? bulunan : [{ harf: null, ad: "Bülten metni", satirlar: govde }];
  const cikti = bolumler.flatMap((x) => kararlaraBol(x).flatMap((k) => altlaraBol(x, k, genis)).map((k) => kararYaz(x, k, genis, b.eksik)));
  if (no === null && b.sayi !== null) cikti.unshift({ baslik: NUMARA_DOGRULANMADI, govde: `Bu bültenin numarası metinde okunamadı; istenen numarayla (${b.sayi}) eşleştiği doğrulanmadı, resmî belgeden denetleyin.` });
  return maskele(bultenMetni(cikti)).metin;
}
