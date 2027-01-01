// Mevzuat adı: ad, numara ve madde atfının ifadeden okunması (`adOku`), belgenin adıyla eşleştirilmesi (`adiTutuyor`, `adiAyni`, `kendiNosuTutuyor`, `numarayiDenetle`), şapkalı yazım (`ikinciArama`) ve
// bulunamayan adın yazımı (`yazimOnerisi`). Saf modül: ağ, saat ve bağlama yok; istekleri `araclar/mevzuat.ts` yapar.
//
// ŞAPKA. Bedesten mevzuat araması `â î û`yu ayrı harf sayar (docs/olcum/2026-12-22-kaynak-sorgu-dili.md §2a): `CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU` diye kayıtlı 6706 şapkasız ifadeyle, `ADLİ SİCİL KANUNU`
// diye kayıtlı 5352 şapkalı ifadeyle gelmez. Şapka taşıyabilecek sözcükler ifadeden çıkarılınca belge iki yönde de geliyor, ölçülen 17 adın hepsi ilk sırada. `mevzuat_ara` belge metninde önce şapkasız
// arar; adı tutan belge gelmezse bu ifadeyle bir kez daha arar ve yalnız adı tutanları alır.
//
// ŞAPKA TAŞIYABİLECEK SÖZCÜK: ajanın şapkalı yazdığı ya da kendisi veya gövdesi sözlükte (`uretilen/sapka-sozlugu.json`) olan sözcük.
//
// ADI TUTAN BELGE: (1) ifadede aranan bütün sözcükler adında geçer. Sayı ve `sayılı` aranmaz (kanunun numarası adında yazmaz), belgenin kendi seri numarası aranır (`Sıra No: 538`). (2) Adında
// ifadedekinden çok tür sözcüğü yoktur: `ADLİ SİCİL KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN` ile `ADLİ SİCİL KANUNU UYGULAMA YÖNETMELİĞİ` «Adli Sicil Kanunu» değildir. İfade tür adıyla bitmiyorsa
// (`adli sicil`) adın kendi türü fazlalık sayılmaz. Yanlış eşleme ilk sonuçta ikinci aramayı engeller, ikincide ilgisiz belgeyi başa koyar.

import { adYazimi, aramaIfadesi, arananSozcukler, ifadeTerimleri, islecleri } from "./arama-ifadesi";
import { gomuluJson } from "./gomulu-json";
import { KANUN_ADLARI, KISALTMASI_ORTAK_KANUNLAR, kucukKanunNolari, ONCEKI_KANUNLAR, ORTAK_KISALTMALAR, type KanunAdi } from "./kanun-adlari";
import { BEDESTEN_TUR_ID, bedestenTurId, mulgaAsilTuru, turOkunamadi, type MulgaAsilTuru } from "./mevzuat-turleri";
import { KURULLAR, OBUR_KURUMLAR, type KurumAdi } from "./kurum-adlari";
import { kanunSirasi } from "./ortak-numarali-kanunlar";
import type { MevzuatKunye } from "./tipler";
import { trBuyuk, trKucuk } from "./turkce";
import sapkaSozlugu from "./uretilen/sapka-sozlugu.json?raw";

/** Mevzuatın türünü söyleyen sözcük, her çekimiyle; `kanuni`, `kararları` ve `karargah` değil. */
const TUR_ADI = /^(?:kanun(?!i)|kararname|yönetmeli[kğ]|tüzü[kğ]|tebliğ|nizamname|yönerge|genelge|karar(?:[ıa]|da|ın(?:da|a|ın)?)?$)/u;
/** Tür adıyla birlikte tek başına belge ayırt etmeyen sözcükler. */
const GENEL = /^(?:hükmünde|hakkında|dair|ilişkin|ilgili|ve|ile|veya|bazı|sayılı|tarihli|esas(?:lar.*)?|madde(?:si(?:n[ie]n?)?|nin)?)$/u;
const SAYI = /^\p{Nd}/u;

/** Türkçe karaktersiz, şapkasız, küçük harf: `Türk Borçlar` ~ `Turk Borclar`. */
const sade = (s: string): string => trKucuk(s).replaceAll("ı", "i").normalize("NFKD").replace(/\p{M}/gu, "");

const ayirtEder = (sozcuk: string): boolean => {
  const s = trKucuk(sozcuk);
  return s.length > 1 && !SAYI.test(s) && !TUR_ADI.test(s) && !GENEL.test(s);
};

/** Belgenin adında yazan kendi seri numarası: `sıra no 538`, `tebliğ no 2012 4`, `kararname numarası 3`, `538 sıra no`, `538 no`. */
const SERI_NO = /(?<=(?:^| )(?:no|numarası) )\p{Nd}+(?: \p{Nd}+)*|(?<=^| )\p{Nd}+(?= (?:(?:sıra|seri) )?no(?: |$))/gu;

/** Belge adının sözcükleri: ifadeyle aynı yazımdan geçer (şapkasız, kesme eksiz), küçük harflidir. */
const adSozcukleri = (ad: string): string[] => (/[\p{L}\p{Nd}]/u.test(ad) ? arananSozcukler(aramaIfadesi(ad, { kip: "temizle", islecsiz: true }).ifade).map(trKucuk) : []);

// --- ek kuralı -----------------------------------------------------------------------------------------------------------------
// Adın ve ifadenin sözcüğü ancak çoğul, iyelik ve tamlayan ekiyle ayrılabilir: `hakim` ~ `hakimler`, `kanunu` ~ `kanun`. Küme bilerek dardır: yönelme eki yoktur (`adli` ≠ `adliye`, `dair` ≠ `daire`) ve ünlü
// uyumu aranır (`kanun` ≠ `kanuni`, `hukuk` ≠ `hukuki`).

const UNSUZDEN_SONRA = /^(?:[ıiuü](?:n[ıiuü])?n?|l[ae]r(?:[ıi](?:n[ıi])?n?)?)$/u;
const UNLUDEN_SONRA = /^(?:n[ıiuü]n|s[ıiuü](?:n[ıiuü]n?)?|l[ae]r(?:[ıi](?:n[ıi])?n?)?)$/u;
/** Son ünlüden sonra gelebilecek ünlüler. `l` ile biten alıntı sözcük kalın ünlüden sonra ince ek de alır (`usulü`, `ihlali`). */
const UYUM: Readonly<Record<string, string>> = { a: "aı", ı: "aı", o: "au", u: "au", e: "ei", i: "ei", ö: "eü", ü: "eü" };
const L_UYUMU: Readonly<Record<string, string>> = { a: "ei", ı: "ei", o: "eü", u: "eü" };
const SERT: Readonly<Record<string, string>> = { b: "p", c: "ç", d: "t", ğ: "k" };
const EN_KISA_GOVDE = 4;

const sertlestir = (s: string): string => (s.length < EN_KISA_GOVDE ? s : s.replace(/[bcdğ]$/u, (h) => SERT[h]!)); // `yönetmeliğ` → `yönetmelik`

function ekMi(govde: string, ek: string): boolean {
  const sonUnlu = /[aeıioöuü](?=[^aeıioöuü]*$)/u.exec(govde)?.[0];
  if (sonUnlu === undefined) return false;
  const uyan = UYUM[sonUnlu]! + (govde.endsWith("l") ? (L_UYUMU[sonUnlu] ?? "") : "");
  return uyan.includes(/[aeıioöuü]/u.exec(ek)?.[0] ?? "-") && (/[aeıioöuü]$/u.test(govde) ? UNLUDEN_SONRA : UNSUZDEN_SONRA).test(ek);
}

/** Sözcüğün kendisi ve bir ek kümesi atılmış gövdeleri. */
function govdeler(sozcuk: string): string[] {
  const cikti = [sertlestir(sozcuk)];
  for (let i = EN_KISA_GOVDE; i < sozcuk.length; i++) if (ekMi(sozcuk.slice(0, i), sozcuk.slice(i))) cikti.push(sertlestir(sozcuk.slice(0, i)));
  return cikti;
}

/** Sözlük şapkayı harf harf kaldırır (`hükumeti`), ifade bu aileyi `hükümet` diye taşır (`arama-ifadesi.ts`). Ailenin yalın biçimi sözlükte yok, eklenir. */
const sozluk = gomuluJson(sapkaSozlugu, ({ sozcukler }: { sozcukler: readonly string[] }): ReadonlySet<string> => new Set([...sozcukler.map((s) => sertlestir(s.replace(/^hükumet/u, "hükümet"))), "hükümet"]));

// --- ad eşlemesi ve ikinci ifade ------------------------------------------------------------------------------------------------

/** Tür sözcüklerinin yerleri; `kanun hükmünde kararname` tek türdür. */
const turKonumlari = (sozcukler: readonly string[]): number[] => sozcukler.flatMap((s, i) => (TUR_ADI.test(s) && sozcukler[i + 1] !== "hükmünde" ? [i] : []));
const turSayisi = (sozcukler: readonly string[]): number => turKonumlari(sozcukler).length;
/** `… KARARNAMESİ (KARARNAME NUMARASI: 3)` tek türdür. */
const adinTurSayisi = (belgeAdi: string): number => turSayisi(adSozcukleri(belgeAdi.replace(/\([^)]*\)/gu, " ")));

/** Belge, `ifade`de (`aramaIfadesi` çıktısı) adı aranan mevzuat mı (kural dosya başında)? */
export function adiTutuyor(ad: string, ifade: string): boolean {
  const hepsi = arananSozcukler(ifade).map(trKucuk);
  const seriNo = hepsi.join(" ").match(SERI_NO)?.flatMap((s) => s.split(" ")) ?? [];
  const aranan = hepsi.filter((s) => !SAYI.test(s) && s !== "sayılı");
  const adinTuru = TUR_ADI.test(aranan.at(-1) ?? "") ? 0 : 1;
  if (adinTurSayisi(ad) > turSayisi(aranan) + adinTuru) return false;
  return addaVar(ad, [...aranan, ...seriNo]);
}

/** İfadede yalnız sayı mı var (`5237/141`, `5651 8/A`)? */
export const yalnizSayi = (ifade: string): boolean => arananSozcukler(ifade).every((s) => SAYI.test(s));

/** Sözcüklerin hepsi belgenin adında geçiyor mu? */
function addaVar(ad: string, sozcukler: readonly string[]): boolean {
  const adda = new Set(adSozcukleri(ad).flatMap(govdeler));
  return sozcukler.every((s) => govdeler(s).some((g) => adda.has(g)));
}

/**
 * Belge, kendi numarası `no` olan tebliğ ya da karar mı? `ifade`: numarasız ad (`aramaIfadesi` çıktısı). Belgenin numarası adındaki son sayıdır: `KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)'NDE DEĞİŞİKLİK … TEBLİĞ
 * (SERİ NO: 23)` 23 numaralıdır. Öbür sayılar anılan mevzuatındır; ad fazlasız tutuyorsa ona da bakılır (`… 32 SAYILI KARARA İLİŞKİN TEBLİĞ (TEBLİĞ NO: 2018-32/45)`).
 */
export function kendiNosuTutuyor(ad: string, no: string, ifade: string): boolean {
  const sayilar = ` ${adSozcukleri(ad).filter((s) => SAYI.test(s)).join(" ")}`;
  const aranan = ` ${no.match(/[0-9]+/gu)!.join(" ")}`; // `2018-32/48`
  if (!sayilar.endsWith(aranan)) return `${sayilar} `.includes(`${aranan} `) && adiTutuyor(ad, ifade);
  return addaVar(ad, arananSozcukler(ifade).map(trKucuk).filter((s) => !SAYI.test(s) && s !== "sayılı"));
}

export type IkinciArama = {
  /** İfadede aranan, şapka taşıyabilecek sözcükler (kaynağa giden yazımla, yinelenmeden). */
  cikan: string[];
  /** Onlar olmadan aynı ifade (dışlananlar kalır); geriye belge ayırt eden sözcük kalmıyorsa `null`. */
  ifade: string | null;
};

/** `metin` ajanın yazdığı, `ifade` onun `aramaIfadesi` çıktısıdır. Şapka taşıyabilecek aranan sözcük yoksa `null`. */
export function ikinciArama(metin: string, ifade: string): IkinciArama | null {
  const sapkaliYazilan = new Set(adSozcukleri((metin.normalize("NFC").match(/[\p{L}\p{Nd}]*[âîû][\p{L}\p{Nd}]*/giu) ?? []).join(" ")));
  const tasiyabilir = (sozcuk: string): boolean => {
    const s = trKucuk(sozcuk);
    return sapkaliYazilan.has(s) || govdeler(s).some((g) => sozluk().has(g));
  };
  const cikan = arananSozcukler(ifade).filter((s, i, hepsi) => tasiyabilir(s) && hepsi.findIndex((x) => trKucuk(x) === trKucuk(s)) === i);
  if (cikan.length === 0) return null;

  const kalan = ifadeTerimleri(ifade).flatMap(({ isaret, sozcukler }) => {
    if (isaret === "-") return [{ isaret, sozcukler }];
    const parcalar: string[][] = [[]]; // tam ifade çıkan sözcükte bölünür
    for (const s of sozcukler) {
      if (tasiyabilir(s)) parcalar.push([]);
      else parcalar.at(-1)!.push(s);
    }
    return parcalar.filter((p) => p.length > 0).map((p) => ({ isaret, sozcukler: p }));
  });
  const aranir = kalan.some((t) => t.isaret !== "-" && t.sozcukler.some(ayirtEder));
  return { cikan, ifade: aranir ? kalan.map((t) => `${t.isaret}${t.sozcukler.length > 1 ? `"${t.sozcukler.join(" ")}"` : t.sozcukler[0]!}`).join(" ") : null };
}

// --- ifadenin okunması: numara, ad, tür -------------------------------------------------------------------------------------------
// `mevzuat_ara` önce numarayla, sonra adla, en son belge metninde arar (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md: `phrase` kanunun kendisini değil onu anan belgeleri getiriyor).

/** `6098 sayılı`, `6098 numaralı`, `6098 no'lu`, `310 Seri No.lu`, `2012/3305 sayılı`; önünde tarih olabilir (`4/12/2004 tarihli ve 5271 sayılı`). Yalnız sayıdan oluşan metin de numaradır. */
const NUMARA = String.raw`\s*(?:\d{1,2}[./]\d{1,2}[./]\d{4}\s+tarih(?:li)?(?:\s+ve)?\s+)?(\d{1,12}(?:\s?[/-]\s?\d{1,6}){0,2})(?:\s+(say[ıiIİ]l[ıiIİ]|(?:s[ıiIİ]ra\s+|ser[ıiIİ]\s+)?(?:numaral[ıiIİ]|no(?:[.'’]?\s?lu)?))(?![\p{L}\p{Nd}])|\s*$)`;
const NUMARALI = new RegExp(`^${NUMARA}`, "iu");
/** Numaranın ardından başka numaralı kanunlar sayılıyor: `5510 sayılı ve 506 sayılı Kanunlar`, `657 sayılı, 8.6.1949 tarihli ve 5434 sayılı …`. */
const SAYMA = new RegExp(String.raw`^\s*(?:,|(?:ve|[iİ]le|veya)\s)${NUMARA}`, "iu");

/**
 * Ajan ifadeyi kaynağın diliyle mi yazmış (`+`, `-`, tam ifade)? Numarasıyla anılan mevzuatın adındaki tırnak işleç değil adın yazımıdır (`2779 sayılı Bazı Kanunlardaki "Devlet Başkanı" Unvanının … Kanun`); son tür
 * sözcüğünden sonraki işleçtir (`6098 sayılı Kanun "kira sözleşmesi"`). Tek başına tırnaklanmış kısaltma da addır (`5237 sayılı "TCK"`).
 */
export function islecli(metin: string): boolean {
  const { isaret, tirnaktan } = islecleri(metin);
  if (isaret || tirnaktan === null || (turSayisi(tirnaktan.map(trKucuk)) === 0 && !KISALTMA.test(tirnaktan.join(" ")))) return isaret || tirnaktan !== null;
  return !(NUMARALI.test(metin) || adOku(metin).numaralar.some((n) => n.karsilik === undefined && n.olasi === undefined));
}

/** `yasa`nın çekim eki (`sade` yazımıyla: `yasasi` da okunur) → `kanun`unki. Listede olmayan biçim (`yasal`, `yasama`, `yasak`) başka sözcüktür. */
const YASA_EKLERI: ReadonlyMap<string, string> = new Map([
  ["", ""], ["nin", "un"], ["ya", "a"], ["yi", "u"], ["da", "da"], ["dan", "dan"], ["lar", "lar"], ["lari", "ları"], ["larin", "ların"],
  ["si", "u"], ["sinin", "unun"], ["sina", "una"], ["sini", "unu"], ["sinda", "unda"], ["sindan", "undan"],
]);

/** Resmî adda geçen yazım: `Yasası` → `Kanunu`, `KHK` → `Kanun Hükmünde Kararname`, `CBK` → `Cumhurbaşkanlığı Kararnamesi`. */
const resmiYazim = (metin: string): string =>
  metin.replace(/(?<![\p{L}\p{Nd}])(?:khk|cbk|yasa(\p{L}*))(?![\p{L}\p{Nd}])/giu, (tam, ek?: string) => {
    if (ek === undefined) return trKucuk(tam) === "khk" ? "Kanun Hükmünde Kararname" : "Cumhurbaşkanlığı Kararnamesi";
    const karsilik = YASA_EKLERI.get(sade(ek));
    if (karsilik === undefined) return tam;
    if (tam === trBuyuk(tam)) return trBuyuk(`kanun${karsilik}`);
    return `${tam.startsWith("Y") ? "K" : "k"}anun${karsilik}`;
  });

/** `mevzuat_no`suyla anılan türler. Öbürlerinin numarası için: `KendiNo`. */
type NumaraliTur = { ad: string; kodlar: readonly string[] };
const KANUN: NumaraliTur = { ad: "Kanun", kodlar: ["KANUN"] };
function numaraliTur(sozcukler: readonly string[], i: number): NumaraliTur | null {
  if (sozcukler[i]!.startsWith("kanun")) return KANUN;
  if (!sozcukler[i]!.startsWith("kararname")) return null;
  if (sozcukler[i - 1] === "hükmünde") return { ad: "Kanun Hükmünde Kararname", kodlar: ["KHK"] };
  return sozcukler[i - 1]?.startsWith("cumhurbaşkan") === true ? { ad: "Cumhurbaşkanlığı Kararnamesi", kodlar: ["CB_KARARNAME"] } : { ad: "Kararname", kodlar: ["KHK", "CB_KARARNAME"] };
}

/** Öbür türler, notlardaki adlarıyla. */
type OburTur = "tebliğ" | "karar" | "belge";
const oburTuru = (sozcuk: string): OburTur => (sozcuk.startsWith("tebliğ") ? "tebliğ" : sozcuk.startsWith("karar") ? "karar" : "belge");

/** Tür adının parçası olan makam: `Cumhurbaşkanlığı Kararnamesi`, `Cumhurbaşkanı Kararı`, `Bakanlar Kurulu Kararı`. */
const MAKAM = String.raw`(?:cumhurbaşkan\p{L}*|cb|bakanlar kurulu)`;
const MAKAMLI_TUR = new RegExp(`^${MAKAM} karar`, "u");
/** `i`. sözcük belgeyi ayırt ediyor mu? */
const adSozcuguMu = (sozcukler: readonly string[], i: number): boolean => ayirtEder(sozcukler[i]!) && ![i - 1, i].some((bas) => bas >= 0 && MAKAMLI_TUR.test(sozcukler.slice(bas, bas + 3).join(" ")));
/** Tür adının ilk sözcüğü: makam ya da türün kendisi. */
const turBasi = (sozcukler: readonly string[], tur: number): number => [tur - 2, tur - 1].find((bas) => bas >= 0 && MAKAMLI_TUR.test(sozcukler.slice(bas, tur + 1).join(" "))) ?? tur;

/** Kısaltma olabilecek sözcük; Romen rakamı değil. */
const KISALTMA = /^(?![IVXLCDM]+$)\p{Lu}{2,}$/u;
/** `metin`deki kısaltma: tümü büyük yazılmış metinde yalnız ünlüsüz sözcük kısaltmadır. */
const kisaltmaMi = (sozcuk: string, metin: string): boolean => KISALTMA.test(sozcuk) && (/\p{Ll}/u.test(metin) || !/[AEIİOÖUÜ]/u.test(sozcuk));

type TabloKaydi = { girdi: KanunAdi; resmiAd: boolean };
/** Boşluk, noktalama, şapka ve Türkçe karakter ayrımı olmadan: `T.C.K.`, `E-Ticaret Kanunu`, `IIK`, `Turk Borclar Kanunu`. Tablodaki adlar böyle de çakışmaz (test). */
const tabloAnahtari = (ad: string): string => sade(adYazimi(ad)).replaceAll(" ", "");
const TABLO: ReadonlyMap<string, TabloKaydi> = new Map(
  KANUN_ADLARI.flatMap((girdi) => [
    ...[...(girdi.digerAdlar ?? []), ...girdi.kisaltmalar].map((ad): [string, TabloKaydi] => [tabloAnahtari(ad), { girdi, resmiAd: false }]),
    [tabloAnahtari(girdi.ad), { girdi, resmiAd: true }] as [string, TabloKaydi],
  ]),
);
/** Yalnız kanunun adı ya da kısaltması yazan metnin gösterdiği tek kanun (`TBK`, `T.B.K.`, `İş Kanunu`); tabloda yoksa ya da çok anlamlıysa (`BK`, `KVK`: `ortakKisaltmalar`) `undefined`. `obur`: yazılan kısaltma yürürlükteki başka adlı bir kanunun da kısaltmasıdır (`TMK`: 3713). */
export function adiylaKanun(ad: string): { no: string; ad: string; obur?: { no: string; ad: string } } | undefined {
  const anahtar = tabloAnahtari(ad);
  const girdi = TABLO.get(anahtar)?.girdi;
  if (girdi === undefined || girdi.no === null) return undefined;
  const oburNo = girdi.kisaltmalar.some((k) => tabloAnahtari(k) === anahtar) ? girdi.digerNolar?.find((no) => KISALTMASI_ORTAK_KANUNLAR.has(no)) : undefined;
  return { no: girdi.no, ad: girdi.ad, ...(oburNo === undefined ? {} : { obur: { no: oburNo, ad: KISALTMASI_ORTAK_KANUNLAR.get(oburNo)! } }) };
}
/** Kanun numarası alanının reddinde sıradaki adım. */
export const KANUN_NOSU_COZUMU = "kanunun adını biliyorsanız numarayı mevzuat_ara(ifade:…) ile bulun";
/** Numara alanına yazılan tek bir kanunun kısaltması ya da adı numaraya çevrilir; iki kanunun kısaltması (`TMK`) ve tanınmayan söz olduğu gibi kalır: sessizce biri seçilmez. */
export function kisaltmadanNo(yazilan: string): string {
  const k = adiylaKanun(yazilan);
  return k === undefined || k.obur !== undefined ? yazilan : k.no;
}
/** Reddedilen kanun numarasının iletisi: ne beklendiği, sıradaki adım ve yazılan çok anlamlı kısaltmanın karşılıkları. */
export function kanunNosuHatasi(alan: string, yazilan: unknown): string {
  const k = adiylaKanun(String(yazilan));
  const obur = k?.obur === undefined ? [] : [`bu kısaltma iki kanunundur: ${k.no} (${k.ad}) ve ${k.obur.no} (${k.obur.ad}); numarasını yazın`];
  return [`${alan} 1–12 haneli rakam dizisi ya da tek bir kanunun kısaltması olmalı (örn. 6698, TBK)`, KANUN_NOSU_COZUMU, ...obur, ...ortakKisaltmalar(String(yazilan))].join("; ");
}
const tablodakiNolar = (girdi: KanunAdi): (string | null)[] => [girdi.no, ...(girdi.digerNolar ?? [])];
/** Kısaltmanın ne olabileceği; `no: null` kurumdur. `KIK` de bulunur. */
type CokAnlamli = { kisaltma: string; olabilen: readonly { no: string | null; ad: string }[] };
const COK_ANLAMLI: ReadonlyMap<string, CokAnlamli> = new Map([...ORTAK_KISALTMALAR].map(([kisaltma, olabilen]) => [tabloAnahtari(kisaltma), { kisaltma, olabilen }]));
/** Ad tablodaki bir kanunun resmî adıyla başlıyor: `Vergi Usul Kanunu Genel Tebliği`, `Türk Ceza Kanununun Yürürlük …`. */
const anilanKanunlar = (ad: string): KanunAdi[] => KANUN_ADLARI.filter((g) => tabloAnahtari(ad).startsWith(tabloAnahtari(g.ad)));

export type Numara = {
  no: string;
  /** Adda birden çok tür sözcüğü var: numara içte anılan kanunun da olabilir, belge ancak adı ifadeyi tam karşılıyorsa odur. */
  tamAd: boolean;
  /**
   * Çıplak sayı başka şey de olabilir. Belgenin adı tutmuyorsa numara değildir: `madde` (`Gelir Vergisi Kanunu 40`), `adda` (`1994 Ara Seçim Kanunu`). `eski`: tabloda aynı adı taşıyan eski kanunun numarasıdır, ama
   * madde de olabilir (`TMK 743`). `karar`: karar sayısıdır, ama adında yazan numara da olabilir (`… HAKKINDA 32 SAYILI KARAR`). `arada`: adla konunun arasındadır (`noterlik 1512 sorumluluk`), konunun parçası da
   * olabilir (`hırsızlık 141 şikayet`): belgenin adı `onunde`yi tutmuyorsa numara değildir.
   */
  olasi?: "madde" | "adda" | "eski" | "karar" | "arada";
  /** Adla konunun arasındaki numaranın önünde yazan ad: numara ile ad birbirini doğrular (`avukatlık 1136 vekalet ücreti`). */
  onunde?: string;
  /** Numara ifadede yazmıyor: kısaltmanın, yaygın adın ya da Türkçe karaktersiz yazılmış resmî adın tablodaki karşılığıdır. */
  karsilik?: {
    yazilan: string;
    ad: string;
    /** Yazılan ad kalkmış kanununsa (`eski Borçlar Kanunu`) onun yerini alan yürürlükteki kanunun numarası. */
    guncel?: string;
  };
};

/**
 * Tebliğin ya da kararın kendi numarası. Tebliğinki `mevzuat_no` değildir, adında yazar (`(SERİ NO:310)`). Kararınki adında yazabilir (`… HAKKINDA 32 SAYILI KARAR`) ya da Cumhurbaşkanı kararının `mevzuat_no`sudur
 * (`6833`). `ad`: numarasız ad.
 */
export type KendiNo = {
  /** Yazıldığı gibi: `310`, `2012/3305`. */
  no: string;
  ad: string;
  /** `ad` belgeyi ayırt ediyor; değilse yalnız türdür (`Cumhurbaşkanı Kararı`). */
  adli: boolean;
  /** İfadede addaki yerinde yazılmış (`… Tebliği (Seri No: 310)`, `… Hakkında 32 sayılı Karar`): önce yazıldığı gibi aranır. */
  yerinde: boolean;
};

/** Tebliğin `phrase`te aranacak yazımları, en çok `azami` karakter. `sapkasiz`: şapka taşıyabilecek sözcükler olmadan; belgeyi ayırt eden sözcük kalmıyorsa (`Tahsilat Genel Tebliği`) `null`. */
export function seriIfadeleri({ no, ad }: KendiNo, azami: number): { tam: string; sapkasiz: string | null } {
  const metin = `${no} no ${ad}`;
  const tam = aramaIfadesi(metin, { kip: "temizle", islecsiz: true, azami }).ifade;
  const kalan = ikinciArama(metin, tam)?.ifade ?? null;
  return { tam, sapkasiz: kalan !== null && arananSozcukler(kalan).some((s) => ayirtEder(s) && !/^(?:no|genel)$/u.test(trKucuk(s))) ? kalan : null };
}

export type AdOkumasi = {
  /** Denenecek `mevzuat_no`lar: ajanın verdiği, ifadenin kendi numarası, kısaltmanın karşılığı. */
  numaralar: Numara[];
  /** `mevzuatAdi`ya gidecek ad (resmî yazımla); ifadede ad yoksa `null` (`6098 sayılı Kanun`). */
  ad: string | null;
  /** Aynı ad ajanın sözcükleriyle: belge metninde bu aranır. */
  metin: string;
  /** Adın son tür sözcüğü; `null`: yok ya da numarayla anılan bir tür değil (`oburTur`). */
  tur: NumaraliTur | null;
  oburTur: OburTur | null;
  kendi: KendiNo | null;
  turSayisi: number;
  /** Numaranın hemen ardında ad yazıyor. Yazmıyorsa önce yalın tür vardır: `6098 sayılı Kanun`, `6098 sayılı Kanun, Türk Borçlar Kanunu`. */
  adiVar: boolean;
  /** Belgenin adında aranacak ayırt edici sözcükler; tabloda olmayan kısaltma denetlenemez, girmez. */
  aranan: string[];
  tablo: TabloKaydi | undefined;
  /** İfadenin başındaki, hiçbir istekle gitmeyen numara: adı geçen ya da dayanak kanunun sayıldı (`4077 sayılı … Tebliğ`, `5393 sayılı … Yönetmeliği`). */
  atlanan: string | null;
  /** `ad` bulunamazsa aranacak, numarasız ad: başındaki sayı yanlış numaraydı (`194 Gelir Vergisi Kanunu`) ya da belge kendi numarasıyla bulunamadı. */
  yedekAd: string | null;
  /** Hiçbir istekle gitmeyen madde atfı; `madde` diye işaretli numaranın belgesi bulunursa o sayı atıf değildir. */
  atif: Atif | null;
  /** İlk numaranın yanında yazılan tarihin yılı: `2/12/1999 tarihli ve 4483 sayılı Kanun`. Rumi yılda (`16 Nisan 1340`) `null`. */
  yil: number | null;
  /** Kalkmış bir mevzuatı anlatan yazım (`mülga Kurumlar Vergisi Kanunu`): aynı adı taşıyan yürürlükteki kanun aranan değildir. */
  kalkmis: string | null;
  /** Baştaki niteleyici gerçek adın parçası da olabildiği için atılmadıysa niteleyicisiz okuma: ad yazıldığı gibi bulunamazsa geçerlidir (`yeni Rekabetin Korunması Hakkında Kanun`). */
  niteliksiz: AdOkumasi | null;
};
type Okuma = Omit<AdOkumasi, "yil" | "kalkmis" | "niteliksiz">;
type OkumaSecenegi = {
  mevzuatNo?: string | undefined;
  /** `false`: `tur` süzgeci numarayla anılan türleri dışlıyor, ifadedeki numara belgenin olamaz. */
  numaraYolu?: boolean;
  /** `false`: `tur` süzgeci Cumhurbaşkanı kararlarını dışlıyor. */
  kararYolu?: boolean;
};

/** İfadenin adı: `ham` resmî yazımıyla, `sozcukler` küçük harfli. `adiVar`: numaranın ardında belgeyi ayırt eden ad var. */
type Ad = { ham: readonly string[]; sozcukler: readonly string[]; turler: readonly number[]; oburTur: OburTur | null; adiVar: boolean };
/** `ad`, `metin`, `yedekAd`: `AdOkumasi`ndakiler. `bastaki`: numara ifadenin başındaydı. */
type KendiOkumasi = { kendi: KendiNo; bastaki: boolean; ad: string; metin: string; yedekAd: string | null };

/** Yıllı numara: `2012/3305`, `2018-32/48`. Kanun onu taşımaz. */
const yilliMi = (no: string): boolean => /\D/u.test(no);
/** Yıllı karar sayısı kaynağın `mevzuat_no`sunda bitişiktir: `89/14391` → `8914391`. */
export const rakamlari = (no: string): string => no.replace(/\D/gu, "");

const TARIH_SONU = / [0-9]{1,2} [0-9]{1,2} [0-9]{4} tarih(?:li)?(?: ve)?$/u;
const KARARIN_ONUNDE = new RegExp(String.raw`^(.*\p{L}) ([0-9]+(?: [0-9]+)?) (?:sayılı|numaralı|no(?:lu)?) (?:${MAKAM} )?karar(?:ı)?$`, "u");
/** Yalın sayı numara sayılmaz (`Karar 6833`); yıllısı sayılır. */
const KARARIN_ARDINDA = /^(.*?karar(?:ı)?) (?=.*(?:sayısı|no|numarası|sayılı|[0-9] [0-9]))(?:(?:karar )?(?:sayısı|no|numarası) )?([0-9]+(?: [0-9]+)?)(?: sayılı)?$/u;
/** Kararın numarası addaki yerinde: `… HAKKINDA 32 SAYILI KARAR`. */
function yerineYaz(ad: readonly string[], no: string): string {
  const yer = turBasi(ad.map(trKucuk), ad.length - 1);
  return [...ad.slice(0, yer), no, "sayılı", ...ad.slice(yer)].join(" ");
}

/** `… Hakkında 32 sayılı Karar`, `… Hakkında Karar (Karar Sayısı: 6833)`. */
function sondakiKararNosu({ ham, sozcukler }: Ad): KendiOkumasi | null {
  const uzunluk = (s: string): number => s.split(" ").length;
  const onunde = KARARIN_ONUNDE.exec(sozcukler.join(" "));
  const m = onunde ?? KARARIN_ARDINDA.exec(sozcukler.join(" "));
  if (m === null) return null;
  const no = m[2]!.replace(" ", "/");
  const ad = [...ham.slice(0, uzunluk(m[1]!.replace(TARIH_SONU, ""))), ...(onunde === null ? [] : ham.slice(uzunluk(m[1]!) + uzunluk(m[2]!) + 1))];
  const kucuk = ad.map(trKucuk);
  const adli = kucuk.some((_, i) => adSozcuguMu(kucuk, i));
  const numarasiz = ad.join(" ");
  const yazilan = onunde === null ? ham.join(" ") : yerineYaz(ad, no);
  const yerinde = adli && !yilliMi(no); // yıllı numara adda pek yazmaz
  return { kendi: { no, ad: numarasiz, adli, yerinde }, bastaki: false, ad: yerinde || !adli ? yazilan : numarasiz, metin: adli ? numarasiz : yazilan, yedekAd: null };
}

/** `… Genel Tebliği (Seri No: 310)`. Harfli seri (`Seri: B Sıra No: 16`) ve yıllı numara yazıldığı gibi aranır: `null`. */
function sondakiTebligNosu({ ham, sozcukler, turler }: Ad): KendiOkumasi | null {
  for (const i of turler) {
    const no = sozcukler[i]!.startsWith("tebliğ") ? /^(?:(?:seri|sıra|tebliğ) )?no ([0-9]+)$/u.exec(sozcukler.slice(i + 1).join(" "))?.[1] : undefined;
    if (no === undefined || !sozcukler.slice(0, i).some((_, j) => adSozcuguMu(sozcukler, j))) continue;
    const ad = ham.slice(0, i + 1).join(" ");
    return { kendi: { no, ad, adli: true, yerinde: true }, bastaki: false, ad: ham.join(" "), metin: ham.join(" "), yedekAd: ad };
  }
  return null;
}

/**
 * Tebliğin ya da kararın kendi numarası. Baştaki `no'lu` hep belgenindir. `sayılı` da onundur, meğerki tablodaki bir kanunun numarası olsun ya da adda numarası bilinmeyen bir kanun anılsın (`193 sayılı Gelir Vergisi
 * Kanunu Genel Tebliği`); yönetmelikte ve öbür türlerde dayanak kanunundur.
 */
function kendiNumarasi(metin: string, bas: RegExpExecArray | null, a: Ad, { mevzuatNo, kararYolu = true }: OkumaSecenegi): KendiOkumasi | null {
  const { ham, sozcukler, turler, oburTur, adiVar } = a;
  if (oburTur === null || (oburTur === "karar" && !kararYolu)) return null;
  const verilmis = (no: string): boolean => oburTur === "karar" && rakamlari(no) === mevzuatNo;
  if (bas !== null) {
    const no = bas[1]!.replace(/\s/gu, "");
    const kalan = metin.slice(bas[0].length);
    const ad = ham.join(" ");
    const kanunAnilir = turler.slice(0, -1).some((i) => numaraliTur(sozcukler, i) !== null) && !NUMARALI.test(kalan) && anilanKanunlar(ad).length === 0;
    const adinBasinda = yilliMi(no) || (!kanunAnilir && !KANUN_ADLARI.some((g) => tablodakiNolar(g).includes(no)));
    const sayiliyla = oburTur !== "belge" && (adiVar ? adinBasinda : turler.length === 1); // adsız: `6833 sayılı Cumhurbaşkanı Kararı`
    // `4458 sayılı Gümrük Genel Tebliği 200`: tebliğin numarası sonda yazıyor, baştaki dayanak kanunundur.
    const sondaNo = oburTur === "tebliğ" && /(?:^| )tebliği? [0-9]{1,3}$/u.test(sozcukler.join(" "));
    if ((!/^say/iu.test(bas[2]!) || (sayiliyla && !sondaNo)) && !verilmis(no)) {
      const kendi = { no, ad, adli: adiVar, yerinde: false };
      if (!adiVar) return { kendi, bastaki: true, ad: resmiYazim(adYazimi(metin)), metin, yedekAd: null };
      // Kararın numarası adında da yazabilir. Adda başka tür ya da addan sonra konu varsa yeri belirsizdir: ad numarasız aranır.
      const yerinde = oburTur === "karar" && !yilliMi(no) && turler.length === 1 && turler[0] === ham.length - 1;
      return { kendi, bastaki: true, ad: yerinde ? yerineYaz(ham, no) : ad, metin: kalan.trim(), yedekAd: null };
    }
  }
  const sonda = oburTur === "karar" ? sondakiKararNosu(a) : sondakiTebligNosu(a);
  return sonda === null || verilmis(sonda.kendi.no) ? null : sonda;
}

/** Yıllı numara ancak ardındaki ad karar ya da tebliğse okunur. */
function yilliBelge(kalan: string): boolean {
  const sozcukler = trKucuk(resmiYazim(adYazimi(kalan))).split(" ");
  const son = turKonumlari(sozcukler).at(-1);
  return son !== undefined && numaraliTur(sozcukler, son) === null && oburTuru(sozcukler[son]!) !== "belge";
}

/** `N sayılı <ad>` kalıbını okur; öbür yazımları bu kalıba `adOku` getirir. */
function oku(metin: string, secenek: OkumaSecenegi): Okuma {
  const { mevzuatNo, numaraYolu = true } = secenek;
  const bas = NUMARALI.exec(metin);
  const ardi = bas === null ? "" : metin.slice(bas[0].length);
  const m = bas === null || SAYMA.test(ardi) || (yilliMi(bas[1]!) && !yilliBelge(ardi)) ? null : bas; // sayılanların ilki belgenin numarası değildir
  const kalan = m === null ? metin : metin.slice(m[0].length);
  const kalanAd = resmiYazim(adYazimi(kalan));
  const ham = kalanAd === "" ? [] : kalanAd.split(" ");
  const sozcukler = ham.map(trKucuk);
  const turler = turKonumlari(sozcukler);
  const sonTur = turler.at(-1);
  const tur = sonTur === undefined ? null : numaraliTur(sozcukler, sonTur);
  const adSozcugu = (_: string, i: number): boolean => adSozcuguMu(sozcukler, i);
  /** Numaranın ardında kanunun adı var mı? Yoksa (`6502 sayılı Kanun Kapsamında … Yönetmelik`) numara adın parçasıdır. Ad başka bir numarayla da başlar (`6624 sayılı 107 sayılı Kanuna Göre … Tüzük`). */
  const adiVar = sozcukler.slice(0, turler[0]).some((s, i) => adSozcugu(s, i) || s === "bazı") || (m !== null && NUMARALI.test(kalan));
  const tamAd = turler.length > 1;
  const oburTur = sonTur === undefined || tur !== null ? null : oburTuru(sozcukler[sonTur]!);

  const numaralar: Numara[] = [];
  const ekle = (n: Numara): void => void (numaralar.some((x) => x.no === n.no) || numaralar.push(n));
  if (mevzuatNo !== undefined) ekle({ no: mevzuatNo, tamAd: false });
  if (m !== null && numaraYolu && oburTur === null) {
    // Ardından tablodaki sahibinin adı geliyor ve ad sürüyorsa başka bir belge aranıyordur: `5237 sayılı Türk Ceza Kanununun Yürürlük … Hakkında Kanun`.
    const sahibininAdiyla = tamAd && anilanKanunlar(kalanAd).some((g) => tablodakiNolar(g).includes(m[1]!));
    if (!sahibininAdiyla) ekle({ no: m[1]!, tamAd });
  }
  const yalnizNumara = numaralar.some((n) => n.no === m?.[1] && !n.tamAd) && !adiVar;
  const tamami = TABLO.get(tabloAnahtari(kalanAd));
  /** Resmî ad kaynakta adıyla bulunur; Türkçe karaktersiz ya da şapkalı yazılmışsa bulunmaz. */
  const adiylaBulunur = tamami?.resmiAd === true && trKucuk(kalanAd) === trKucuk(adYazimi(tamami.girdi.ad));
  if (numaraYolu && tamami !== undefined && !adiylaBulunur && tamami.girdi.no !== null) ekle({ no: tamami.girdi.no, tamAd: false, karsilik: { yazilan: kalan.trim(), ad: tamami.girdi.ad } });

  const k = kendiNumarasi(metin, m, { ham, sozcukler, turler, oburTur, adiVar }, secenek);

  // Ad son tür sözcüğünde biter; ardındaki madde numarası ve konu ad değildir.
  const adBolumu = sonTur === undefined ? ham : ham.slice(0, sonTur + 1);
  const ayirtEdenler = adBolumu.filter(adSozcugu);
  const tablo = TABLO.get(tabloAnahtari((sonTur === undefined ? ayirtEdenler : adBolumu).join(" ")));
  const kisaltma = (s: string): boolean => /^\p{Lu}{2,}$/u.test(s) && (ham.length === 1 || /\p{Ll}/u.test(kalanAd)); // tümü büyük yazılmış adda sözcüktür
  return {
    numaralar,
    ad: yalnizNumara ? null : (k?.ad ?? (adiVar ? kalanAd : resmiYazim(adYazimi(metin)))) || null,
    metin: k?.metin ?? (adiVar ? kalan : metin),
    tur: tur ?? (tablo !== undefined || (m !== null && KISALTMA.test(kalanAd)) ? KANUN : null), // `6362 sayılı SPK` da kanundur: aynı numaralı Cumhurbaşkanı kararı onun yerine geçmez
    oburTur,
    kendi: k?.kendi ?? null,
    turSayisi: k === null ? turler.length : turKonumlari(trKucuk(k.kendi.ad).split(" ")).length, // `… Karar (Karar Sayısı: 6833)` tek türdür
    adiVar,
    aranan: tablo !== undefined && !tablo.resmiAd ? tablo.girdi.ad.split(" ").filter(ayirtEder) : ayirtEdenler.filter((s) => !kisaltma(s)),
    tablo,
    atlanan: m !== null && adiVar && k?.bastaki !== true && !numaralar.some((n) => n.no === rakamlari(m[1]!)) ? m[1]! : null,
    yedekAd: k?.yedekAd ?? null,
    atif: null,
  };
}

// --- madde atfı ve numaranın yeri ---------------------------------------------------------------------------------------------------
// ATIF. `TCK 141/2`, `İş Kanunu madde 17`, `Türk Borçlar Kanununun 344. maddesi`: madde mevzuatın adında yazmaz, kaynağa giderse belge düşer. Adın ardında YALNIZ atıf varsa ayrılır; başka sözcük de varsa
// (`İş Kanunu madde 17 ihbar süresi`) konu aranıyordur, ifade bölünmez. Tebliğ, yönetmelik ve kararda atıf ancak «madde» yazılmışsa okunur: yalın sayı (`… Genel Tebliği 538`) belgenin kendi numarası olabilir.
//
// NUMARA adın önünde, ardında ya da ayraçta olabilir: `6362 Sermaye Piyasası Kanunu`, `… Kanunu (6362 sayılı Kanun)`, `… Kanunu No: 6362`. Çıplak ve küçük sayı başka şey de olabilir (madde, yıl, adın parçası);
// `olasi` işaretiyle denenir. Tablodaki kanunun numarası bellidir: ardındaki başka küçük sayı maddedir.

/** İfadeden ayrılan madde atfı. */
export type Atif = {
  yazilan: string;
  /** Tek ve adresi yazılabilen madde (`141`, `8/A`). Ek, geçici, mükerrer ya da birden çok maddede ve yıl olabilecek sayıda `null`. */
  madde: string | null;
};

/** Bundan küçük olmayan sayı madde (en uzun kanunun, 6102'nin 1.535 maddesi var) ya da yıl olamaz: adın yanında kanun numarasıdır. */
const KESIN_NUMARA = 2100;
const yilMi = (no: string): boolean => /^(?:19|20)[0-9]{2}$/u.test(no);
const KESME = "['’‘‛`´ʼ′＇]";
const KESME_EKI = new RegExp(String.raw`(?<=[\p{L}\p{Nd})])${KESME}\p{L}+`, "gu");
const SONDAKI_KESME_EKI = new RegExp(`${KESME_EKI.source}\\s*$`, "u");
const SAYILI = "(?:say[ıi]l[ıi]|numaral[ıi])";
/** Numarayla anılan türlerin yazımları. */
const TURU = "(?:kanun h[üu]km[üu]nde kararname|cumhurba[şs]kanl[ıi][ğg][ıi] kararname(?:s[iİ])?|kararname|kanun|yasa|khk|cbk)";
const BASTAKI = /^\s*\(?([0-9]{1,5})\)?(?:\s*[:,–-]\s*(?=["“(]?\p{L})|\s+(?=["“(]?[\p{L}\p{Nd}]))/u;
const BAGLAC = /^(?:ve|veya|ile|ila)$/u;
/** Baştaki küçük sayı ile ardındaki sözcük. Sayı gün, yıl, yaş ya da adettir, numara diye denenmez: `23 Nisan 1999 Tarihine Kadar …`, `2006 Yılı Programı …`, `65 Yaşını Doldurmuş …`, `130 İlçe Kurulması …`.
 * Yaş iki hanelidir: `552 Yaş Sebze ve Meyve … KHK`. */
const SAYILAN = /^(?:[0-9]+ (?:yil.*|tarih.*|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik|il|ilce.*)|[0-9]{1,2} yas(?!a).*)$/u;
const SONDAKI = new RegExp(String.raw`(?:[\s,;:–-]+|(?<=\p{L})/)(no\s*[.:]?\s*)?([0-9]{1,5})(?:\s+(${SAYILI})(?:\s+${TURU})?)?\s*\.?\s*$`, "iu");
const AYRACTAKI = new RegExp(String.raw`\s*\(\s*(?:${TURU}\s+)?(no\s*[.:]?\s*)?([0-9]{1,5})(?:\s+(${SAYILI})(?:\s+${TURU})?)?\s*\)\s*$`, "iu");
/** `Amme Alacaklarının Tahsil Usulü Hakkında 6183 sayılı Kanun`: numara adın içine girmiş. */
const ADIN_ICINDE = new RegExp(String.raw`^(.*(?:hakk[ıi]nda|da[iİ]r|[iİ]l[iİ][şs]k[iİ]n))\s+([0-9]{1,5})\s+${SAYILI}\s+(${TURU})\s*$`, "iu");

/** Numara ile türden sonra ayrıca yazılmış ad: `(İş Kanunu)`, `: İş Kanunu`, `- İş Kanunu`. */
const AYRI_AD = new RegExp(String.raw`^\s*${TURU}(?:${KESME}?\p{L}{1,4})?\s*(?:\(([^()]*)\)|[:–-]\s*)`, "iu");
const NUMARA_ANAR = new RegExp(String.raw`[0-9]\s+${SAYILI}`, "iu");
/** `4857 sayılı Kanun (İş Kanunu) madde 17` → `4857 sayılı İş Kanunu madde 17`. Ayraçta numarasıyla başka bir mevzuat yazıyorsa (`(1086 sayılı Hukuk Usulü …)`) ad değildir. */
function adiYerineKoy(metin: string): string {
  const bas = NUMARALI.exec(metin)?.[0] ?? "";
  const m = bas === "" ? null : AYRI_AD.exec(metin.slice(bas.length));
  if (m === null) return metin;
  const kalan = metin.slice(bas.length + m[0].length);
  const { sinif } = adSinifi(m[1] ?? kalan);
  return (sinif === "ad" || sinif === "tablo") && !NUMARA_ANAR.test(metin.slice(bas.length)) ? `${bas} ${m[1] ?? ""}${kalan}` : metin;
}

/** `ad`: numarasız kalan. `acik`: `sayılı` ya da `No:` yazılmış. */
type Yan = { no: string; ad: string; acik: boolean; ayracta: boolean };
function sondakiNumara(yazilan: string): Yan | null {
  const metin = yazilan.replace(SONDAKI_KESME_EKI, ""); // `… Hakkında 6183 sayılı Kanun'un`
  const icinde = ADIN_ICINDE.exec(metin);
  if (icinde !== null) return { no: icinde[2]!, ad: `${icinde[1]} ${icinde[3]}`, acik: true, ayracta: false };
  const ayracta = AYRACTAKI.exec(metin);
  const m = ayracta ?? SONDAKI.exec(metin);
  if (m === null || m.index === 0) return null;
  return { no: m[2]!, ad: metin.slice(0, m.index), acik: m[1] !== undefined || m[3] !== undefined, ayracta: ayracta !== null };
}
function bastakiNumara(metin: string): Yan | null {
  const m = BASTAKI.exec(metin);
  if (m === null) return null;
  const ardi = sade(/^["“(]?(\p{L}+)/u.exec(metin.slice(m[0].length))?.[1] ?? "");
  if (BAGLAC.test(ardi) || (Number(m[1]) < KESIN_NUMARA && SAYILAN.test(`${m[1]} ${ardi}`))) return null; // `5 ve 6 sayılı Kanun`
  return { no: m[1]!, ad: metin.slice(m[0].length), acik: false, ayracta: false };
}

/** `KHK` ve `Yasası` da tür sözcüğüdür. */
const turSozcugu = (sozcuk: string): boolean => TUR_ADI.test(trKucuk(resmiYazim(sozcuk)).split(" ").at(-1)!);

/** Tamlayan eki ayrılmış ad: `Türk Ticaret Kanununun` → `… Kanunu`, `… Hakkında Yönetmeliğin` → `… Yönetmelik`. Kaynak `KANUNUNUN`u ayrı sayar: ekli ad `… KANUNUNUN YÜRÜRLÜĞÜ …` belgelerini getirir. */
function cekimsiz(ad: string): string {
  const son = /\p{L}+(?=\s*$)/u.exec(ad);
  const m = /^(?:(kanun|karar|tebliğ)[ıiuü]n|(yönetmeli|tüzü)ğ[iü]n|(.*[aeıiuü])n[ıiuü]n)$/u.exec(trKucuk(son?.[0] ?? ""));
  if (m === null) return ad;
  const yalin = m[1] ?? (m[2] === undefined ? m[3]! : `${m[2]}k`);
  if (!turSozcugu(yalin) && !/^anayasa(?:s[ıi])?$/u.test(yalin)) return ad;
  const kok = son![0].slice(0, yalin.length - (m[2] === undefined ? 0 : 1));
  return `${ad.slice(0, son!.index)}${kok}${m[2] === undefined ? "" : kok === trBuyuk(kok) ? "K" : "k"}`;
}

/** `ad`: türüyle yazılmış bir ad. `tur`: yalnız tür (`KHK`, `Kanun`). `obur`: tebliğ, yönetmelik, karar; yanındaki sayı numara sayılmaz. */
type AdSinifi = { sinif: "tablo" | "ad" | "tur" | "obur" | "kisaltma" | null; girdi: KanunAdi | undefined; turSayisi: number; turdeBiter: boolean };
function adSinifi(yazilan: string): AdSinifi {
  const ad = resmiYazim(adYazimi(cekimsiz(yazilan)));
  const girdi = TABLO.get(tabloAnahtari(ad))?.girdi;
  const sozcukler = trKucuk(ad).split(" ");
  const turler = turKonumlari(sozcukler);
  const son = turler.at(-1);
  const ortak = { girdi, turSayisi: turler.length, turdeBiter: son === sozcukler.length - 1 };
  if (girdi !== undefined) return { sinif: "tablo", ...ortak };
  if (son === undefined) return { sinif: KISALTMA.test(ad) ? "kisaltma" : null, ...ortak };
  if (numaraliTur(sozcukler, son) === null) return { sinif: "obur", ...ortak };
  return { sinif: sozcukler.slice(0, turler[0]).some((_, i) => adSozcuguMu(sozcukler, i)) || turler.length > 1 ? "ad" : "tur", ...ortak };
}

/** `141/2`, `5/2-f`, `8/A` tek sözcüktür. `s`: Türkçe karaktersiz; `sirali`: ardında nokta ya da kesme eki var (`344.`, `344'üncü`). */
type Sozcuk = { ham: string; s: string; bas: number; bit: number; sirali: boolean };
const SOZCUK = /\p{Nd}+(?:\p{L}(?![\p{L}\p{Nd}]))?(?:\s?\/\s?(?:\p{Nd}+|\p{L}|son|[ivx]{2,4})(?![\p{L}\p{Nd}])|[-–](?:\p{Nd}+|\p{L})(?![\p{L}\p{Nd}]))*|[\p{L}\p{Nd}]+/giu;
const SIRALI = new RegExp(`^(?:[.]|${KESME})`, "u");
function sozcukle(metin: string): Sozcuk[] {
  const eksiz = metin.replace(KESME_EKI, (ek) => " ".repeat(ek.length)); // yerler metinle birebir kalır
  return [...eksiz.matchAll(SOZCUK)].map(({ 0: ham, index: bas }) => ({ ham, s: sade(ham), bas, bit: bas + ham.length, sirali: SIRALI.test(metin.slice(bas + ham.length)) }));
}

// Atıf sözcükleri `sade` yazımıyla.
const SAYILI_ATIF = /^[0-9]{1,4}(?![0-9])/u;
const MADDE = /^(?:md?|mad|madde[a-z]*)(?:[0-9]{1,4})?$/u;
const EK_MADDE = /^(?:ek|gecici|muk|mukerrer)$/u;
const ALT_BOLUM = /^(?:f|fikra[a-z]*|ben[dt][a-z]*|cumle[a-z]*)$/u;
const SIRA_EKI = /^[iu]?nc[iu]$/u;
const OBUR_ATIF = /^(?:[a-z]|[ivx]{2,4}|son|vd|numarali|(?:birin|ikin|ucun|dordun|besin|altin|yedin|sekizin|dokuzun|onun)c[iu])$/u;
const atifSozcugu = ({ s }: Sozcuk): boolean => [SAYILI_ATIF, MADDE, EK_MADDE, ALT_BOLUM, SIRA_EKI, BAGLAC, OBUR_ATIF].some((k) => k.test(s));
const rakamli = (x: Sozcuk | undefined): boolean => x !== undefined && /[0-9]/u.test(x.s);

/** Atfın gösterdiği tek madde; kuralı `Atif.madde`de. */
function atiftakiMadde(metin: string, atif: readonly Sozcuk[]): string | null {
  const i = atif.findIndex(rakamli);
  const ilk = atif[i]!;
  if (atif.slice(0, i).some((x) => !MADDE.test(x.s)) || atif.filter((x) => MADDE.test(x.s)).length > 1 || atif.some((x) => EK_MADDE.test(x.s) || /^(?:vd|maddeler.*)$/u.test(x.s))) return null;
  const [, no, harf, kalan] = /([0-9]+)(?:\s?[/-]?\s?(?![IVX])(\p{Lu})(?!\p{L}))?(.*)$/u.exec(ilk.ham)!; // `8/A` maddenin adıdır; `25/I`, `25/II` fıkra
  if (/^[-–][0-9]{2}/u.test(kalan!)) return null; // `141-142`
  const cok = atif.some((x, j) => {
    if (j <= i || !SAYILI_ATIF.test(x.s) || ALT_BOLUM.test(atif[j + 1]?.s ?? "")) return false;
    const bagli = BAGLAC.test(atif[j - 1]!.s) || metin.slice(atif[j - 1]!.bit, x.bas).includes(",");
    return bagli && (/^[0-9]{2}/u.test(x.s) || (kalan === "" && j - i <= 2)); // `141 ve 142`, `5, 6`; `141/2 ve 3` aynı maddenin fıkralarıdır
  });
  return cok ? null : `${no}${harf === undefined ? "" : `/${harf}`}`;
}

/** Türü yazılmamış ad ile yanındaki tek numara tablodaki aynı kanunun mu: `vergi usul 213`, `2004 icra iflas`? */
export function numarasiylaKanun(metin: string): KanunAdi | undefined {
  const sozcukler = adSozcukleri(metin);
  const nolar = sozcukler.filter((s) => SAYI.test(s));
  const adi = sozcukler.filter((s) => !SAYI.test(s));
  if (nolar.length !== 1 || !adi.some(ayirtEder) || turSayisi(adi) > 0) return undefined;
  return KANUN_ADLARI.find((g) => tablodakiNolar(g).includes(nolar[0]!) && addaVar(g.ad, adi));
}

/** Atfın önündeki ad: son tür sözcüğünde, yoksa tablodaki ya da tanınmayan kısaltmada biter. `son`: son sözcüğünün sırası; ad yoksa -1 (`5237 m. 141`). */
function onundekiAd(metin: string, hepsi: readonly Sozcuk[]): Pick<AdSinifi, "sinif" | "girdi"> & { son: number } {
  const ilk = hepsi.findIndex((x) => !/^(?:[0-9].*|sayili|numarali|no|tarih(?:li)?|ve)$/u.test(x.s)); // baştaki numara adın önündedir
  const parca = (son: number): string => metin.slice(hepsi[ilk]!.bas, hepsi[son]!.bit);
  const sonTur = hepsi.findLastIndex((x) => turSozcugu(x.ham));
  if (sonTur >= 0) return { ...adSinifi(parca(sonTur)), son: sonTur };
  for (let i = Math.min(hepsi.length, ilk + 8) - 1; ilk >= 0 && i >= ilk; i--) {
    const { sinif, girdi } = adSinifi(parca(i));
    if (sinif === "tablo") return { sinif, girdi, son: i }; // `T.C.K. 141`, `İş K. 17`, `Anayasanın 90. maddesi`
    const numarali = hepsi[i]!.ham.length > 1 ? numarasiylaKanun(metin.slice(0, hepsi[i]!.bit)) : undefined; // tek harf atfındır (`m.`), ad okunurken düşer
    if (numarali !== undefined) return { sinif: "tablo", girdi: numarali, son: rakamli(hepsi[i]) ? i - 1 : i }; // `vergi usul 213 359`: numara ada değil ardına aittir, yoksa 359 tek sayı sanılır
  }
  const adi = hepsi[ilk];
  // `4734 KİK 10`, `4734 İHALE 10`: numara kesinse tümü büyük yazılmış sözcük de onun adıdır; `4734 EK 2`de atıftır
  const kisaltma = adi !== undefined && (kisaltmaMi(adi.ham, metin) || (KISALTMA.test(adi.ham) && !atifSozcugu(adi) && Number(bastakiNumara(metin)?.no) >= KESIN_NUMARA));
  return { sinif: kisaltma ? "kisaltma" : null, girdi: undefined, son: kisaltma ? ilk : -1 };
}

/** Adın ardındaki madde atfını ayırır. Adla atıf arasındaki numara adla kalır (`CBK 1 m. 5`, `TCK (5237) madde 141/2`); numara mı madde mi olduğu belirsiz tek sayıyı `adOku` dener. */
function atifAyir(metin: string, mevzuatNo: string | undefined): { ad: string; atif: Atif | null } {
  const ayrilmadi = { ad: metin, atif: null };
  const hepsi = sozcukle(metin);
  const { sinif, girdi, son } = onundekiAd(metin, hepsi);
  const kuyruk = hepsi.slice(son + 1);
  if (kuyruk.length === 0) return ayrilmadi;
  // `375 KHK 28`: numara türün önünde, ardındaki maddedir. Öndeki yıl da olabilir (`2018 KHK 703`, `1965 Kanun 657`); `2004 Kanun 72`de olamaz: 1980'den sonra çıkan kanunların numarası 2100'den büyüktür.
  const onde = sinif === "tur" ? bastakiNumara(metin)?.no : undefined;
  const ondeki = onde !== undefined && (!yilMi(onde) || (Number(onde) >= 1980 && /^(?:kanun|yasa)/u.test(hepsi[son]!.s)));
  const numarasiBelli = mevzuatNo !== undefined || NUMARALI.test(metin) || ondeki;
  const kendiNosu = (no: string): boolean => Number(no) >= KESIN_NUMARA || no === mevzuatNo || (girdi !== undefined && tablodakiNolar(girdi).includes(no)) || (sinif === "tur" && !numarasiBelli);

  let bas = 0;
  const isaret = kuyruk.findIndex((x, i) => MADDE.test(x.s) || (EK_MADDE.test(x.s) && (sinif !== "obur" || MADDE.test(kuyruk[i + 1]?.s ?? ""))));
  if (isaret >= 0) {
    // Sayı işaretin önünde mi (`344. md.`, `5 inci maddesi`), ardında mı (`m. 344`)? Ardındaysa öndeki sayı mevzuatın numarasıdır.
    const onceki = SIRA_EKI.test(kuyruk[isaret - 1]?.s ?? "") ? isaret - 2 : isaret - 1;
    const sonraki = kuyruk.findIndex((x, i) => i > isaret && !MADDE.test(x.s));
    const fikrasi = ALT_BOLUM.test(kuyruk[sonraki + 1]?.s ?? "") && !rakamli(kuyruk[sonraki + 2]); // `141 madde 2. fıkra`
    const onde = rakamli(kuyruk[onceki]) && !kendiNosu(kuyruk[onceki]!.s) && !rakamli(kuyruk[isaret]) && (/^madde[a-z]/u.test(kuyruk[isaret]!.s) || onceki < isaret - 1 || kuyruk[onceki]!.sirali || !rakamli(kuyruk[sonraki]) || fikrasi);
    bas = onde ? onceki : isaret;
    const oncesi = kuyruk.slice(0, bas);
    const yazim = oncesi.map((x) => x.s).join(" ");
    const liste = onde && /^[0-9]+$/u.test(yazim) && metin.slice(0, kuyruk[bas]!.bas).trimEnd().endsWith(",") && !kendiNosu(yazim); // `5, 6. maddeleri`
    const numara = !liste && (sinif === "obur" ? oncesi.every((x) => /^(?:[0-9].*|[a-z]|sira|seri|no|sayili|numarali)$/u.test(x.s)) : /^(?:(?:no )?[0-9]{1,5}(?: (?:sayili|numarali))?)?$/u.test(yazim));
    if (!numara) bas = 0;
    if (son < 0 && bas === 0 && mevzuatNo === undefined) return ayrilmadi; // `madde 141`: hangi mevzuatın?
  } else if (sinif === "obur" || (son < 0 && mevzuatNo === undefined)) return ayrilmadi;

  const ilk = kuyruk[bas]!;
  const no = /^[0-9]*/u.exec(ilk.s)![0];
  if (isaret < 0 && no !== "") {
    const tekSayi = kuyruk.length === 1 && no === ilk.s;
    const ayracta = metin.slice(0, ilk.bas).trimEnd().endsWith("(");
    if (tekSayi && (kendiNosu(no) || ayracta || !(numarasiBelli || (sinif === "kisaltma" && !yilMi(no))))) return ayrilmadi;
    const kes = no.length + /^[\s/–-]*/u.exec(ilk.s.slice(no.length))![0].length;
    if (!tekSayi && kendiNosu(no)) {
      // İlk sayı numara, kalanı atıf: `TCK 5237 141/2`, `İş Kanunu 1475/14`
      if (no === ilk.s) bas = 1;
      else kuyruk[0] = { ...ilk, ham: ilk.ham.slice(kes), s: ilk.s.slice(kes), bas: ilk.bas + kes };
    } else if (yilMi(no) && no !== ilk.s) return ayrilmadi; // `2012/3305`: karar sayısı
  }
  const atif = kuyruk.slice(bas);
  if (atif.length === 0 || !atif.every(atifSozcugu) || !atif.some(rakamli) || BAGLAC.test(atif[0]!.s)) return ayrilmadi;
  const yazilan = metin.slice(atif[0]!.bas).replace(/[\s),;.:]+$/u, "");
  return { ad: metin.slice(0, atif[0]!.bas).replace(/[\s(/,;:–-]+$/u, ""), atif: { yazilan, madde: yilMi(yazilan) ? null : atiftakiMadde(metin, atif) } };
}

/** Adın yanındaki sayının ne olduğu: `kesin` numara, `eski` kanunun numarası, denenecek (`zayif`), ada ait olmayan (`atif`) ya da okunmayan (`null`). */
type Karar = "kesin" | "eski" | "zayif" | "atif" | null;
function sondakiKarari({ no, ad, acik, ayracta }: Yan, atifVar: boolean): Karar {
  if (numarasiylaKanun(`${no} ${ad}`) !== undefined) return "kesin";
  const { sinif, girdi = numarasiylaKanun(ad), turdeBiter } = adSinifi(bastakiNumara(ad)?.ad ?? ad);
  const buyuk = acik || Number(no) >= KESIN_NUMARA;
  if (girdi !== undefined) {
    if (buyuk || no === girdi.no) return "kesin";
    if (!tablodakiNolar(girdi).includes(no)) return "atif"; // tablodaki kanunun numarası belli: başka küçük sayı madde ya da yıldır
    return ayracta || atifVar ? "kesin" : "eski";
  }
  if (sinif === "tur" && turdeBiter) return "kesin"; // `KHK ve 5271 sayılı Kanun`: iki mevzuat
  if (sinif === "ad" && turdeBiter) return buyuk || atifVar || (ayracta && !yilMi(no)) ? "kesin" : "zayif"; // maddesi ayrıca yazılmışsa yanındaki sayı numaradır
  if (sinif === "kisaltma") return buyuk || atifVar ? "kesin" : null;
  return sinif === null && ayracta && acik ? "kesin" : null; // `Sermaye Piyasası (6362 sayılı Kanun)`
}
function bastakiKarari({ no, ad }: Yan): Karar {
  if (numarasiylaKanun(`${no} ${ad}`) !== undefined) return "kesin";
  const { sinif, girdi } = adSinifi(ad);
  if (girdi !== undefined) return !yilMi(no) || tablodakiNolar(girdi).includes(no) ? "kesin" : "atif"; // `6098 Türk Ceza Kanunu`: numara ile ad çelişiyor, `6098 sayılı …` gibi okunur
  if (sinif === "tur") return "kesin";
  if (sinif !== "ad" && sinif !== "kisaltma") return null;
  return Number(no) >= KESIN_NUMARA ? "kesin" : sinif === "ad" ? "zayif" : null;
}

/**
 * Adla konunun arasındaki sayı. Türüyle yazılmış adın ardında kesinse (`İş Kanunu 4857 ihbar`), kısa adla birlikte tablodaki bir kanunu gösteriyorsa (`avukatlık 1136 vekalet ücreti`) numaradır. Değilse, tablodaki bir
 * kanun anılmıyorsa (`TCK hırsızlık 141 şikayet`: madde) ve gerçek bir kanunun numarasıysa denenir (`denenir`). Ardında ölçü birimi varsa numara değildir (`İş Kanunu 7200 gün prim`).
 */
function ortadakiNumara(metin: string): (Yan & { denenir: boolean; onunde: string | undefined }) | null {
  for (const m of metin.matchAll(/(?<=\p{L})[\s,]+\(?([0-9]{1,5})\)?(?:\s+(?=[\p{L}\p{Nd}])|\s*$)/gu)) {
    const once = cekimsiz(metin.slice(0, m.index));
    const ardi = metin.slice(m.index + m[0].length);
    const { sinif, girdi } = adSinifi(once);
    const no = m[1]!;
    const turuyle = (sinif === "ad" || sinif === "tablo") && YALIN_TUR.test(trKucuk(resmiYazim(adYazimi(once))));
    const kesin = turuyle ? Number(no) >= KESIN_NUMARA || (girdi !== undefined && tablodakiNolar(girdi).includes(no)) : (sinif === null || sinif === "kisaltma") && numarasiylaKanun(`${once} ${no}`) !== undefined;
    const sozcuk = sinif === null || (sinif === "kisaltma" && !kisaltmaMi(once.trim(), metin)); // `NOTERLİK 1512 SORUMLULUK`
    const kisaAd = sozcuk && adSozcukleri(once).some(ayirtEder) && !atifSozcugu(sozcukle(once).at(-1)!) && anilanKisaltmalar(once).length === 0;
    const denenir = !kesin && girdi === undefined && (turuyle || kisaAd) && kucukKanunNolari().has(no);
    if ((!kesin && !denenir) || (ardi === "" && !(denenir && kisaAd))) continue; // sondakini `sondakiKarari` okur; o, kısa adı tanımaz (`noterlik 1512`)
    if (adSinifi(ardi).turSayisi > 0 || new RegExp(`^${SAYILI}`, "iu").test(ardi) || MIKTAR.test(sade(ardi))) return null;
    return { no, ad: `${once} ${ardi}`.trim(), acik: false, ayracta: false, denenir, onunde: turuyle && kesin ? undefined : once.trim() };
  }
  return null;
}

/** Baştaki tarih: `22 Mayıs 2003 tarihli ve`, `22/5/2003 TARİHLİ,`, `22.05.2003 gün ve`, `22/5/2003 T. ve`, `2003 tarihli`. Küçük harfli `22/5/2003 tarihli ve`yi `NUMARALI` kendisi tanır. */
const BASTAKI_TARIH = /^\s*(?:\d{1,2}(?:[./-]\d{1,2}[./-]|\s+\p{L}+\s+))?(\d{4})\s+(?:tar[iİ]h(?:l[iİ])?|gün(?:lü)?|t\.)(?:\s+ve|\s*,)?\s+/iu;
/** Kanunun yanındaki tarihi atar. Adı tarihle ve başka bir kanunun numarasıyla başlayan belgeler de var (`3 MART 1340 TARİHLİ VE 431 SAYILI KANUNLA HAZİNEYE KALAN … KANUN`):
 * tarih ancak ardında tek bir `N sayılı` ile tek türlü ve türüyle biten bir ad varsa atılır. */
function tarihsiz(metin: string): string {
  const kalan = metin.replace(BASTAKI_TARIH, "");
  const bas = NUMARALI.exec(kalan)?.[0];
  if (NUMARALI.test(metin) || bas === undefined || NUMARA_ANAR.test(kalan.slice(bas.length))) return metin;
  const { sinif, turSayisi, turdeBiter } = adSinifi(atifAyir(adiYerineKoy(kalan), undefined).ad);
  return sinif !== "obur" && turSayisi === 1 && turdeBiter ? kalan : metin; // "21 Aralık 2023 tarihli ve 10747 sayılı BDDK Kararı": sayı kanunun değil, kurumun kararının
}

/** İfadenin başındaki `<tarih> N sayılı`daki yıl. */
function bastakiYil(metin: string): number | null {
  const m = BASTAKI_TARIH.exec(metin);
  return m !== null && Number(m[1]) >= 1900 && NUMARALI.test(metin.slice(m[0].length)) ? Number(m[1]) : null;
}

const KANUN_NOSU = /(?<![\p{L}\p{Nd}])kanun\s+(?:no|numaras[ıi])\s*[.:]*\s*([0-9]{1,5})(?![0-9])/iu;
const KABUL_TARIHI = /kabul tar[iİ]h[iİ]\s*[.:]*\s*([0-9]{1,2}(?:[./-][0-9]{1,2}[./-]|\s+\p{L}+\s+)[0-9]{4})/iu;
/**
 * Resmî metnin başlığı `N sayılı <ad>` olur: `Kanun No: 6098 Türk Borçlar Kanunu`, `TÜRK CEZA KANUNU Kanun No. 5237 Kabul Tarihi: 26.9.2004` (tarihten sonrası ad değildir). `dayanak`: numara yönetmelik ya da tebliğ
 * adının yanında yazılmış; belgenin değil, dayanağı olan kanunundur.
 */
function basligiCoz(metin: string): { metin: string; dayanak: string | null } {
  const m = KANUN_NOSU.exec(metin);
  if (m === null) return { metin, dayanak: null };
  const once = metin.slice(0, m.index).replace(/[\s,;:(–-]+$/u, "");
  const onceki = adSinifi(once);
  if (NUMARA_ANAR.test(once) || (once !== "" && !onceki.turdeBiter && onceki.girdi === undefined && onceki.sinif !== "kisaltma")) return { metin, dayanak: null };
  const kalan = metin.slice(m.index + m[0].length);
  const sonrakiler = /^(?:(?:\s*,\s*|\s+(?:ve|veya|[iİ]le)\s+)[0-9]{1,5}(?![0-9]|\s+say))+/iu.exec(kalan)?.[0] ?? "";
  const kanunlar = /\p{L}/u.test(sonrakiler) || sonrakiler.trim() === kalan.trim() || sonrakiler.split(/[^0-9]+/u).some((no) => Number(no) >= KESIN_NUMARA); // `Kanun No: 4857, 17. madde`de 17 maddedir
  if (sonrakiler !== "" && kanunlar) return { metin: `${once} ${m[1]}${sonrakiler} sayılı Kanunlar${kalan.slice(sonrakiler.length)}`.trim(), dayanak: null }; // `Kanun No: 6098 ve 6102`
  const tarih = KABUL_TARIHI.exec(kalan);
  const ardi = kalan.slice(0, tarih?.index).replace(/^\s*\/\s*(?=[0-9])/u, "madde ").replace(/^[\s,;:.()–-]+|[\s,;:(–-]+$/gu, ""); // `Kanun No: 4857/17`
  const { sinif } = once === "" ? adSinifi(atifAyir(ardi, undefined).ad) : onceki;
  const ad = [once, once === "" && sinif === null ? "Kanun" : "", ardi].filter(Boolean).join(" ");
  return sinif === "obur" ? { metin: ad, dayanak: m[1]! } : { metin: `${tarih === null ? "" : `${tarih[1]} tarihli ve `}${m[1]} sayılı ${ad}`, dayanak: null };
}

/** Mevzuatın hangisi olduğunu anlatan, adından olmayan sözler; kapalı liste. `Eski Eserler Kanunu` (1710) bir kanunun adıdır, `eski hükümlü` bir kişi. */
const KALKMIS_SOZ = String.raw`m[üu]lga|esk[iİ](?!\s+(?:eser|h[üu]k[üu]ml[üu]))|[öo]ncek[iİ]|y[üu]r[üu]rl[üu]kten\s+(?:kalkan|kalkm[ıi][şs]|kald[ıi]r[ıi]l(?:an|m[ıi][şs]))`;
const GUNCEL_SOZ = String.raw`yen[iİ]|mevcut|mer${KESME}?[iİî]|y[üu]r[üu]rl[üu]ktek[iİ]`;
const NITELE = String.raw`(?:${KALKMIS_SOZ}|${GUNCEL_SOZ}|[iİ]lg[iİ]l[iİ]|an[ıi]lan|s[öo]z\s+konusu|ad[ıi]\s+ge[çc]en)`;
const KALKMIS = new RegExp(KALKMIS_SOZ, "iu");
const GUNCEL = new RegExp(GUNCEL_SOZ, "iu");
/** Baştaki bir ya da birkaç niteleyici: `mülga`, `(mülga)`, `eski, yürürlükten kaldırılan`, `eski ve yeni`. */
const NITELEYICI = new RegExp(String.raw`^\s*(?:(?:\(\s*${NITELE}\s*\)|${NITELE})(?:[\s,]+|\s+(?:ve|veya|[iİ]le)\s+(?=${NITELE}\s)))+(?!(?:ve|veya|[iİ]le)\s)(?=["“(]?[\p{L}\p{Nd}])`, "iu");
const AYRACTA_NITELEYICI = new RegExp(String.raw`(?<=\()\s*${NITELE}[\s,]+(?=[0-9]{1,5}\s+${SAYILI})`, "giu");
/**
 * Numaranın önündeki niteleyici atılır: `mülga 1475 sayılı İş Kanunu`, `eski 818 BK`. Ardındaki sayı mevzuatın numarası değilse kalır: `yeni 100 okul yapımı`. `MÜLGA 2613 VE 766 SAYILI KANUNLARLA HAZİNE ADINA …`
 * bir kanunun adıdır; `mülga 506 ve 1479 sayılı Kanunlar` ise iki kanun.
 *
 * Numarasız adın önündeki de atılır: tablodaki ad ya da kısaltma (`eski TCK 125`) ve türüyle biten ad (`mülga Kurumlar Vergisi Kanunu`). `eski` ve `yeni` gerçek adın başında da olur (`Yeni Bitki Çeşitlerine Ait … İlişkin
 * Kanun`): tabloda olmayan adda ancak ad `… Kanunu` diye bitiyorsa atılır, öbür adlar önce yazıldığı gibi aranır (`AdOkumasi.niteliksiz`).
 */
function niteleyicisiz(yazilan: string): string {
  const metin = yazilan.replace(AYRACTA_NITELEYICI, "");
  const kalan = metin.replace(NITELEYICI, "");
  if (kalan !== metin && !/\p{L}/u.test(kalan)) return kanunNosuOlabilir(kalan.trim()) ? `${kalan.trim()} sayılı Kanun` : metin; // `mülga 1475`; `eski 5` kalır
  if (kalan === metin || NUMARALI.test(kalan) || bastakiYil(kalan) !== null || ORTAK_TURLU.test(kalan)) return kalan;
  const { ad } = atifAyir(kalan, undefined);
  const bas = bastakiNumara(ad);
  if (bas !== null) return ["kesin", "zayif"].includes(bastakiKarari(bas) ?? "") ? kalan : metin;
  const yalin = (sondakiNumara(ad)?.ad ?? ad).trim();
  const { sinif, girdi, turSayisi, turdeBiter } = adSinifi(yalin);
  const kanunu = sinif === "ad" && turSayisi === 1 && turdeBiter && (!/^\s*\(?\s*(?:esk|yen)/iu.test(metin) || /kanunu$/u.test(trKucuk(resmiYazim(adYazimi(cekimsiz(yalin))))));
  return girdi !== undefined || kanunu || (sinif === "kisaltma" && kisaltmaMi(yalin, metin.slice(0, -kalan.length))) ? kalan : metin; // `İLGİLİ KİŞİ madde 11`de `KİŞİ` kısaltma değildir
}

const ARDINDAKI_NITELEYICI = new RegExp(String.raw`^(.*\S)\s*\(\s*(${NITELE})\s*\)(.*)$`, "iu");
/**
 * Niteleyici adın ya da numaranın ardına, tarihle numaranın arasına da yazılır: `Türk Ceza Kanunu (eski)`, `765 sayılı mülga TCK`, `11/5/1953 tarihli mülga 6085 sayılı Kanun`, `6102 sayılı yeni TTK`. Başa alınır, kural tek kalır. Gerçek adın
 * parçası yerinde kalır: `4912 sayılı Eski Yugoslavya'da …`, `5042 sayılı Yeni Bitki Çeşitlerine …`.
 */
function niteleyiciyiBasaAl(yazilan: string): string {
  const metin = yazilan.normalize("NFC");
  const ardinda = ARDINDAKI_NITELEYICI.exec(metin);
  if (ardinda !== null) return `${ardinda[2]} ${ardinda[1]}${ardinda[3]}`;
  for (const onu of [BASTAKI_TARIH.exec(metin)?.[0], NUMARALI.exec(metin)?.[0]]) {
    const ardi = onu === undefined ? "" : metin.slice(onu.length);
    const nitelik = NITELEYICI.exec(ardi)?.[0];
    if (nitelik === undefined) continue;
    const kalan = ardi.slice(nitelik.length);
    const kanunu = NUMARALI.test(kalan) || niteleyicisiz(ardi) === kalan || adSinifi(atifAyir(kalan, undefined).ad).sinif === "tur";
    if (kanunu) return `${nitelik.trim()} ${onu!.trim()} ${kalan}`;
  }
  return metin;
}

/** Numaranın ve adın yazım farklarını `N sayılı <ad>` kalıbına indirir; yinelenmesi bir şey değiştirmez. */
const duzle = (yazilan: string): string =>
  niteleyicisiz(
    basligiCoz(yazilan.normalize("NFC"))
      .metin
      .replace(/(?<=[0-9])\s*s\.\s*(?:(k)(?:\.|(?![\p{L}\p{Nd}]))|(?=\p{L}|\s*(?:\)|$)))/giu, (_, k?: string) => (k === undefined ? " sayılı " : " sayılı Kanun ")) // `6098 s.K.`
      .replace(/(\p{L}+)\s*\(\s*(\p{Lu}[\p{Lu}.]*\p{Lu})\.?\s*\)/gu, (tam, onceki: string, k: string) => (turSozcugu(onceki) && (/\p{Ll}/u.test(yazilan) || TABLO.has(tabloAnahtari(k))) ? onceki : tam)), // `Türk Ceza Kanunu (TCK)`
  );

const niteligi = (s: string): string => (NITELEYICI.exec(s)?.[0] ?? "").trim();
/** `duzle`nin `yazilan`ın başından attığı niteleyici. */
const atilanNitelik = (yazilan: string, metin: string): string => (niteligi(metin) === "" ? niteligi(yazilan.normalize("NFC")) : "");

/**
 * İfadeden numarayı, adı, tarihi ve madde atfını okur (kurallar bu bölümün başında). Tek kanunun ardındaki bitiriş adın parçası değildir (`İcra ve İflas Kanunu hükümleri`). `metin` ondan etkilenmez: önünde konu yazıyorsa
 * (`zamanaşımı İcra ve İflas Kanunu gereğince`) o ad bulunmaz, belge metni ifadenin aslıyla aranır.
 */
export function adOku(ifade: string, secenek: OkumaSecenegi = {}): AdOkumasi {
  const tam = tamamini(ifade, secenek);
  const kalan = bitirissiz(ifade);
  const kanun = kalan === null ? null : tekKanun(kalan, secenek);
  if (kanun === null || !belli(kanun)) return tam;
  const o = adOku(kalan!, secenek);
  return { ...o, metin: tam.metin, niteliksiz: o.niteliksiz === null ? null : { ...o.niteliksiz, metin: tam.metin } };
}

function tamamini(ifade: string, secenek: OkumaSecenegi): AdOkumasi {
  const yazilan = niteleyiciyiBasaAl(ifade);
  const metin = duzle(yazilan);
  const nitelenen = (kalan: string, nitelik: string): AdOkumasi => {
    const o = duzgununuOku(kalan, secenek);
    const adi = `${nitelik} ${o.metin.trim()}`;
    return {
      ...(nitelik === "" ? o : niteleneninNosu(o, nitelik, adi, secenek)),
      atlanan: o.atlanan ?? basligiCoz(yazilan.normalize("NFC")).dayanak,
      yil: bastakiYil(kalan),
      kalkmis: KALKMIS.test(nitelik) ? adi : null,
      niteliksiz: null,
    };
  };
  const kalmis = niteligi(metin); // atılmamış niteleyici
  if (kalmis === "") return nitelenen(metin, atilanNitelik(yazilan, metin));
  const yalin = metin.replace(NITELEYICI, "");
  const niteliksiz = adSinifi(atifAyir(yalin, undefined).ad).turdeBiter ? nitelenen(yalin, kalmis) : null;
  return { ...nitelenen(metin, ""), niteliksiz: niteliksiz !== null && niteliksiz.aranan.length > 0 ? niteliksiz : null }; // `yeni yönetmelik` yalnız türdür
}

/** Adı iki kanun taşıyorsa niteleyici hangisi olduğunu söyler: `eski Borçlar Kanunu`, `mülga TCK` kalkmış olandır (`ONCEKI_KANUNLAR`), `yeni BK` yürürlükteki. Numarası da yazılmışsa o geçerlidir. */
function niteleneninNosu(o: Okuma, nitelik: string, yazilan: string, { mevzuatNo, numaraYolu = true }: OkumaSecenegi): Okuma {
  const girdi = o.tablo?.girdi;
  if (girdi === undefined || mevzuatNo !== undefined || !numaraYolu) return o;
  const kalkmis = KALKMIS.test(nitelik);
  const yazili = o.numaralar.find((n) => n.karsilik === undefined && n.olasi !== "madde");
  if (yazili !== undefined) return kalkmis && yazili.olasi === "eski" ? { ...o, numaralar: [{ no: yazili.no, tamAd: yazili.tamAd }], atif: null } : o; // `eski TCK 765`: 765 madde değildir
  const guncel = girdi.no ?? girdi.digerNolar?.find((no) => ONCEKI_KANUNLAR.has(no));
  const onceki = guncel === undefined ? undefined : ONCEKI_KANUNLAR.get(guncel);
  if (guncel === undefined || onceki === undefined) return o;
  if (kalkmis) return { ...o, numaralar: [{ no: onceki.no, tamAd: false, karsilik: { yazilan, ad: onceki.ad, guncel } }] };
  if (girdi.no !== null || !GUNCEL.test(nitelik)) return o;
  return { ...o, numaralar: [{ no: guncel, tamAd: false, karsilik: { yazilan, ad: KANUN_ADLARI.find((g) => g.no === guncel)!.ad } }] };
}

function duzgununuOku(metin: string, secenek: OkumaSecenegi): Okuma {
  const { ad: atifsiz, atif } = atifAyir(adiYerineKoy(tarihsiz(metin)), secenek.mevzuatNo);
  const kalan = cekimsiz(atifsiz);
  const kalip = ({ no, ad: ham }: Yan): Okuma => {
    const ad = cekimsiz(ham).trim();
    const o = oku(`${no} sayılı ${ad}`, secenek);
    return { ...o, ...(o.ad === null ? {} : { ad: resmiYazim(adYazimi(ad)), metin: ad }), atif };
  };
  const numarasiz = (ad: string): Okuma => ({ ...oku(cekimsiz(ad), secenek), atif });
  /** Numara olmayan sayı atfa eklenir. */
  const atfaEkle = (no: string): Atif => (atif === null ? { yazilan: no, madde: yilMi(no) ? null : no } : { yazilan: `${no} ${atif.yazilan}`, madde: null });

  let son = sondakiNumara(kalan);
  const acik = NUMARALI.exec(kalan);
  if (acik !== null) {
    // `477 sayılı Kanun ile … Değişiklik Yapılması Hakkında KHK (698)`: baştaki numara adın parçasıdır.
    if (son === null || son.ad.length < acik[0].length) return numarasiz(kalan); // sondaki, baştakinin kendisi: `22/5/2003 tarihli ve 4857 sayılı Kanun`
    if (son.no === acik[1]) return numarasiz(son.ad);
    return adSinifi(son.ad).turSayisi > 1 && sondakiKarari(son, atif !== null) === "kesin" ? kalip(son) : numarasiz(kalan);
  }

  // `2022 Kat Mülkiyeti Kanunu 634 aidat`: yıl atılınca ad ile numara aynı kanunsa odur. Değilse baştaki sayı numara olabilir: 2022 sayılı Kanun da var
  const yil = bastakiNumara(kalan);
  const yilsiz = yil !== null && yilMi(yil.no) ? ortadakiNumara(yil.ad) : null;
  const orta = yilsiz !== null && !yilsiz.denenir ? yilsiz : ortadakiNumara(kalan);
  const aradaki = (o: Okuma, no: string, ek: Partial<Numara>): Numara[] => o.numaralar.map((n) => (n.no === no ? { ...n, ...ek } : n));
  if (orta !== null && !orta.denenir) {
    const o = kalip(orta);
    return orta.onunde === undefined ? o : { ...o, numaralar: aradaki(o, orta.no, { onunde: orta.onunde }) };
  }
  const sonda = son === null ? null : son.no === secenek.mevzuatNo ? "kesin" : sondakiKarari(son, atif !== null);
  if (sonda === null) son = null;
  const bas = bastakiNumara(son?.ad ?? kalan);
  const basta = bas === null ? null : bas.no === secenek.mevzuatNo ? "kesin" : bastakiKarari(bas);
  const numaraDenenir = (o: Okuma, no: string): boolean => secenek.mevzuatNo === undefined && o.numaralar.some((n) => n.no === no);
  const isaretle = (o: Okuma, no: string, olasi: Numara["olasi"]): Numara[] => o.numaralar.map((n) => (n.no === no ? { ...n, olasi } : n));

  // `213 Vergi Usul Kanunu 193 disiplin`, `2935 olağanüstü hal 121`, `sayıştay 6085 disiplin 832`: belli olan öndekidir
  if (orta !== null && sonda !== "kesin" && basta === null && !sayilariOku(orta.onunde!).some(({ no, aday }) => aday && kanunNosuOlabilir(no))) {
    const o = kalip(orta);
    if (numaraDenenir(o, orta.no)) return { ...o, numaralar: aradaki(o, orta.no, { olasi: "arada", onunde: orta.onunde! }), ad: resmiYazim(adYazimi(kalan)), metin: kalan };
  }
  if (son !== null && sonda === "kesin") return kalip(bas?.no === son.no ? { ...son, ad: bas.ad } : son);
  if (son !== null && sonda === "eski" && basta !== "kesin") {
    const o = kalip(son);
    return { ...o, numaralar: isaretle(o, son.no, "eski"), atif: atfaEkle(son.no) };
  }
  if (son !== null && sonda === "zayif" && basta !== "kesin" && !(basta === "zayif" && Number(bas!.no) >= Number(son.no))) {
    const o = kalip(son);
    return numaraDenenir(o, son.no) ? { ...o, numaralar: isaretle(o, son.no, "madde"), atif: atfaEkle(son.no) } : { ...numarasiz(son.ad), atif: atfaEkle(son.no) };
  }
  const yeniAtif = son === null ? atif : atfaEkle(son.no);
  if (bas === null || basta === null) return { ...numarasiz(son?.ad ?? kalan), atif: yeniAtif };
  if (basta === "atif") return { ...numarasiz(bas.ad), atif: yeniAtif ?? { yazilan: bas.no, madde: null } }; // `2024 Türk Ceza Kanunu`
  if (basta === "kesin") return { ...kalip(bas), atif: yeniAtif };
  const tam = son?.ad ?? kalan; // sayı adın parçası da olabilir
  const o = kalip(bas);
  if (!numaraDenenir(o, bas.no)) return { ...(secenek.numaraYolu === false || secenek.mevzuatNo !== undefined ? numarasiz(tam) : o), atif: yeniAtif };
  return { ...o, numaralar: isaretle(o, bas.no, "adda"), ad: resmiYazim(adYazimi(tam)), yedekAd: yilMi(bas.no) ? null : o.ad, metin: tam, atif: yeniAtif };
}

// --- birden çok kanun ----------------------------------------------------------------------------------------------------------------
// `6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu` iki kanundur; `657 sayılı Devlet Memurları Kanunu ile 926 sayılı … Kanununda Değişiklik … Kanun` ise tek kanunun adıdır, `İcra ve İflas Kanunu`
// da. İfade bu yüzden ancak her parçası tek başına bir kanunun anılışıysa bölünür.

const BAGLACLAR = "(?:veya|ve|[iİ]le|ya da)";
/** İki kanunun arası; ardında `N sayılı` varsa bağlaç da gerekmez. */
const ARASI = new RegExp(String.raw`\s*[,;]\s*(?:${BAGLACLAR}\s+)?|\s+(?:${BAGLACLAR}|[/+&–-])\s+|\s+(?=[0-9]{1,5}\s+${SAYILI})`, "giu");
const NUMARALAR = String.raw`[0-9]{1,5}(?:(?:\s+${SAYILI})?(?:\s*,\s*|\s+${BAGLACLAR}\s+)[0-9]{1,5})*`;
/** Tür sözcüğü ortak: `4857 ve 5510 sayılı Kanunlar`. */
const ORTAK_TURLU = new RegExp(String.raw`^\s*(${NUMARALAR})\s+${SAYILI}\s+(kanun|yasa|khk)(?:${KESME}?l[ae]r)?[\s.]*$`, "iu");
/** `sayılı` diye anılan numaralar; `(I) sayılı liste`, `2 sayılı cetvel` mevzuat değildir. */
const SAYILILAR = new RegExp(String.raw`(?<![0-9./-])(${NUMARALAR})\s+${SAYILI}(?!\s+(?:cetvel|l[iİ]ste|tar[iİ]fe|tablo|ek|form|örnek))`, "giu");

/** Adın sonundaki yalın tür. Çekimlisi (`… Kanununda`, `… Kanunla`) adın süreceğini gösterir: `… Kanununda Değişiklik …`. */
const YALIN_TUR = /(?:^| )(?:kanunu?|kararname(?:si)?)$/u;
/** İfadedeki bağlaç ve virgüller bundan çoksa bölünmez: deneme sayısı karesiyle artar. */
const AZAMI_ARA = 20;

/** Parça tek başına bir kanunun (KHK'nin, kararnamenin) anılışı mı: tek türlü, türüyle biten ad ya da kısaltma, önünde numarası, ardında en çok madde atfı. */
function tekKanun(parca: string, secenek: OkumaSecenegi): AdOkumasi | null {
  const o = adOku(parca, secenek);
  const ad = o.ad ?? resmiYazim(adYazimi(o.metin.replace(NUMARALI, ""))); // `6098 sayılı Kanun`: ad yok, yalnız tür
  const { sinif, girdi, turSayisi } = adSinifi(ad);
  const turuyle = turSayisi === 1 && YALIN_TUR.test(trKucuk(ad));
  const kisaltma = sinif === "kisaltma" && !/[AEIİOÖUÜ]/u.test(ad); // `2004 sayılı İCRA VE İFLAS KANUNU`nda `İCRA` kısaltma değildir
  if (!turuyle && sinif !== "tablo" && !kisaltma) return null;
  const [yazili] = o.numaralar;
  if (yazili !== undefined) return yazili.olasi === undefined ? o : null;
  if (girdi !== undefined && girdi.no !== null) return { ...o, numaralar: [{ no: girdi.no, tamAd: false, karsilik: { yazilan: o.metin.trim(), ad: girdi.ad } }] };
  return turuyle && sinif !== "tur" && !NUMARA_ANAR.test(ad) ? o : null; // adıyla aranır
}

/** `eski ve yeni Türk Ceza Kanunu`: biri kalkmış, biri yürürlükteki iki kanun. Öyle değilse boş. */
const IKI_NITELEYICI = new RegExp(String.raw`^\s*(${NITELE})\s+${BAGLACLAR}\s+(${NITELE})\s+(?=["“(]?[\p{L}\p{Nd}])`, "iu");
function eskiVeYeni(metin: string, secenek: OkumaSecenegi): AdOkumasi[] {
  const m = IKI_NITELEYICI.exec(metin);
  const nitelikler = m === null ? [] : [m[1]!, m[2]!];
  if (!nitelikler.some((n) => KALKMIS.test(n)) || !nitelikler.some((n) => GUNCEL.test(n))) return [];
  const kanunlar = nitelikler.flatMap((n) => tekKanun(`${n} ${metin.slice(m![0].length)}`, secenek) ?? []);
  return kanunlar.length === 2 ? kanunlar : [];
}

/** Kanunun ardına yazılan, aranacak bir şey söylemeyen bitiriş: `… ve TBK hükümleri uyarınca`, `… ile TBK arasındaki ilişki`; `5 ve 6. maddeleri` atıftır. `sade` yazımıyla. */
const BITIRIS = String.raw`(?:ilgili\s+)?(?:hukum|(?<![0-9]\S*\s+)madde)ler[a-z]*|ile\s+ilgili|uyarinca|geregi(?:nce)?|kapsaminda|cercevesinde|bakimindan|acisindan|yonunden|gore|birlikte|arasindaki\s+(?:iliski|fark(?:lar)?)|iliskisi|fark(?:i|lari)|karsilastirma(?:si)?`;
const SONDAKI_BITIRIS = new RegExp(String.raw`(?:\s+(?:${BITIRIS}))+[\s.?]*$`, "u");
/** Bitirişi atılmış ifade; bitiriş yoksa `null`. */
function bitirissiz(yazilan: string): string | null {
  const metin = yazilan.normalize("NFC"), yalin = sade(metin);
  const bitiris = yalin.length === metin.length ? SONDAKI_BITIRIS.exec(yalin) : null;
  return bitiris === null ? null : metin.slice(0, bitiris.index);
}

/** Başka bir kanunu gösteren, adı olmayan anma: `bu Kanun`, `diğer bazı kanun`. */
const ANMA = /^(?:(?:bu|aynı|anılan|diğer|bazı|ilgili) )+kanun/u;
/** Anılış belli bir kanunu mu gösteriyor: numarası ya da türünden başka bir adı var. `eski kanun`, `yürürlükteki KHK`, `bu Kanun` göstermez. */
const belli = (o: AdOkumasi): boolean => o.numaralar.length > 0 || (!ANMA.test(trKucuk(o.ad!)) && adSinifi(o.ad!.replace(NITELEYICI, "")).sinif !== "tur");

/**
 * İfadede ayrı ayrı anılan kanunlar, yazıldıkları sırayla: ilk numarasıyla, numarası yoksa adıyla aranır. Biri belliyse öbürü `eski kanun`, `diğer kanun` da olabilir. İfade tek mevzuatı anlatıyorsa, bitirişten başka söz de taşıyorsa ya da
 * hiçbir parçası belli değilse (`eski ve yeni kanun`) boş.
 */
export function ayriKanunlar(yazilan: string, secenek: OkumaSecenegi = {}): AdOkumasi[] {
  const kanunlar = bolunen(yazilan, secenek);
  const kalan = kanunlar.length > 0 ? null : bitirissiz(yazilan);
  const anilan = kalan === null ? kanunlar : bolunen(kalan, secenek);
  return anilan.some(belli) ? anilan : [];
}
function bolunen(yazilan: string, secenek: OkumaSecenegi): AdOkumasi[] {
  const metin = duzle(yazilan);
  const atilan = atilanNitelik(yazilan, metin);
  const nitelenen = (parca: string): string => (atilan === "" ? parca : `${atilan} ${parca}`); // baştaki niteleyici ilk kanunundur, tür sözcüğü ortaksa hepsinin: `mülga 506 ve 1479 sayılı Kanunlar`
  const ortak = ORTAK_TURLU.exec(metin);
  const aralar = ortak === null ? [...metin.matchAll(ARASI)] : [];
  const bakilan = new Map<number, AdOkumasi[] | null>();
  const bol = (bas: number): AdOkumasi[] | null => {
    if (bakilan.has(bas)) return bakilan.get(bas)!;
    let kanunlar: AdOkumasi[] | null = null;
    for (const { index, 0: ara } of aralar) {
      const parca = metin.slice(bas, index);
      const kanun = index > bas ? tekKanun(bas === 0 ? nitelenen(parca) : parca, secenek) : null;
      const kalan = kanun === null ? null : bol(index + ara.length);
      const sonraki = kalan?.[0];
      const baskaKanun = sonraki?.tablo !== undefined && !kanun!.numaralar.some((n) => tablodakiNolar(sonraki.tablo!.girdi).includes(n.no)); // `4857 sayılı Kanun, TMK`
      const numaraninAdi = kanun?.ad === null && !/\p{L}/u.test(ara) && !baskaKanun && sonraki?.numaralar.every((n) => n.karsilik !== undefined) === true; // `4857 sayılı Kanun, İş Kanunu`: tek kanun
      if (kalan !== null && !numaraninAdi) kanunlar = [kanun!, ...kalan];
      if (kanunlar !== null) break;
    }
    const son = kanunlar === null ? tekKanun(metin.slice(bas), secenek) : null;
    if (son !== null) kanunlar = [son];
    bakilan.set(bas, kanunlar);
    return kanunlar;
  };
  const kanunlar = ortak !== null ? ortak[1]!.match(/[0-9]+/gu)!.map((no) => adOku(nitelenen(`${no} sayılı ${ortak[2]!}`), secenek)) : aralar.length > 0 && aralar.length <= AZAMI_ARA ? bol(0) : null;
  return kanunlar !== null && kanunlar.length > 1 ? kanunlar : eskiVeYeni(yazilan.normalize("NFC"), secenek); // `eski ve yeni TCK ile Türk Medeni Kanunu`: önce ikinci kanun ayrılır
}

/** Kısaltmanın ardında bunlar yazıyorsa anılan kanun değil kurumdur: `SPK tebliği`, `KVKK kararı`; `VUK tebligat`, `TTK kuruluş` konudur. `sade` yazımıyla. */
const KURUMUN = /^(?:kurul(?!us)|kurum|karar|teblig(?!at)|rehber|baskan|duyuru)/u;
/** `belirsiz`: olabileceklerden hangisi olduğu bilinmez. */
type AnilanKisaltma = CokAnlamli & { belirsiz: boolean };
/** İfadedeki, tabloda kısaltma olan sözcükler, gösterebilecekleriyle. İki harflisi ancak büyük yazılmışsa (`3 ay` Anayasa değildir), numaraya bitişiği hiç: `6802 sayılı GVK` o numaranın adıdır. */
function anilanKisaltmalar(metin: string): AnilanKisaltma[] {
  const ad = adYazimi(metin);
  return ad.split(" ").flatMap((s, i, sozcukler): AnilanKisaltma[] => {
    if ((s.length < 3 && !kisaltmaMi(s, ad)) || KURUMUN.test(sade(sozcukler[i + 1] ?? "")) || /^(?:sayili|numarali|no(?:lu)?)$/u.test(sade(sozcukler[i - 1] ?? ""))) return [];
    const girdi = KANUN_ADLARI.find((g) => g.kisaltmalar.some((k) => !k.includes(" ") && tabloAnahtari(k) === tabloAnahtari(s)));
    if (girdi !== undefined) return [{ kisaltma: trBuyuk(s), olabilen: tablodakiNolar(girdi).flatMap((no) => (no === null ? [] : [{ no, ad: girdi.ad }])), belirsiz: girdi.no === null }];
    const cokAnlamli = COK_ANLAMLI.get(tabloAnahtari(s));
    return cokAnlamli === undefined ? [] : [{ ...cokAnlamli, belirsiz: true }];
  });
}

/**
 * Ayrılamayan ifadede anılan birden çok kanun: `sayılı` diye yazılmış numaralar (`4857`) ve kısaltmalar (`TBK = 6098`, `BK = 818 ya da 6098`, `KİK = 4734 ya da Kamu İhale Kurumu`). İlk sonuç hepsini karşılıyorsa (numarası o ya da adında yazıyor) boş.
 */
export function karsilanmayanKanunlar(yazilan: string, ilkSonuc: Pick<MevzuatKunye, "ad" | "mevzuat_no">): string[] {
  const metin = duzle(yazilan);
  const adda = adSozcukleri(ilkSonuc.ad);
  const anilan: { yazim: string; nolar: readonly string[]; karsilandi: boolean }[] = [];
  for (const no of new Set([...metin.matchAll(SAYILILAR)].flatMap((m) => m[1]!.match(/[0-9]+/gu)!))) anilan.push({ yazim: no, nolar: [no], karsilandi: no === ilkSonuc.mevzuat_no || adda.includes(no) });
  for (const { kisaltma, olabilen, belirsiz } of anilanKisaltmalar(metin)) {
    const nolar = olabilen.flatMap((k) => k.no ?? []);
    if (anilan.some((a) => a.nolar.some((no) => nolar.includes(no)))) continue; // `6098 sayılı Kanun, TBK` tek kanundur
    const ne = belirsiz ? olabilen.map((k) => k.no ?? k.ad).join(" ya da ") : nolar[0]!;
    anilan.push({ yazim: `${kisaltma} = ${ne}`, nolar, karsilandi: nolar.includes(ilkSonuc.mevzuat_no) || olabilen.some((k) => tabloAnahtari(ilkSonuc.ad).includes(tabloAnahtari(k.ad))) });
  }
  return anilan.length > 1 && anilan.some((a) => !a.karsilandi) ? anilan.map((a) => a.yazim) : [];
}

// --- bulunamayan adın yazımı ---------------------------------------------------------------------------------------------------------

const TURKCE_HARF = /[çğıöşüâîûÇĞİÖŞÜÂÎÛ]/u;

/**
 * İfadedeki çok anlamlı kısaltmalar ne olabilir: `birden çok kanunun kısaltması: KVK (5520 Kurumlar Vergisi Kanunu, 6698 Kişisel Verilerin Korunması Kanunu); numarasını yazın`, `… BK (818, 6098); …`. Biri kurumsa (`KİK`, `SPK`) o da
 * söylenir. Birinin numarası ya da adı da yazılmışsa (`4734 kik 10`, `Kamu İhale Kanunu (KİK)`) belirsizlik yoktur.
 */
export function ortakKisaltmalar(metin: string): string[] {
  const sozcukler = new Set(adYazimi(metin).split(" "));
  const bulunan = [...sozcukler].flatMap((s) => {
    const cokAnlamli = COK_ANLAMLI.get(tabloAnahtari(s));
    const kisaltma = cokAnlamli?.kisaltma ?? trBuyuk(s);
    const ortak = cokAnlamli?.olabilen ?? (KISALTMA.test(s) ? KANUN_ADLARI.find((g) => g.no === null && g.kisaltmalar.includes(kisaltma))?.digerNolar?.map((no) => ({ no, ad: "" })) : undefined);
    const olabilen = ortak?.map((k) => `${k.no ?? ""} ${k.ad}`.trim());
    const yazili = ortak?.some((k) => (k.no !== null && sozcukler.has(k.no)) || (k.ad !== "" && tabloAnahtari(metin).includes(tabloAnahtari(k.ad))));
    return olabilen === undefined || yazili ? [] : [{ yazim: `${kisaltma} (${olabilen.join(", ")})`, kurum: ortak?.some((k) => k.no === null) === true }];
  });
  const [kanunlar, kurumlular] = [false, true].map((kurum) => bulunan.filter((b) => b.kurum === kurum).map((b) => b.yazim));
  return [
    ...(kanunlar!.length === 0 ? [] : [`birden çok kanunun kısaltması: ${kanunlar!.join(", ")}; numarasını yazın`]),
    ...(kurumlular!.length === 0 ? [] : [`kanunun da kurumun da kısaltması: ${kurumlular!.join(", ")}; kanunsa numarasını yazın`]),
  ];
}

/** `I` ile `İ` bir sayılır (`KIK`, `GIB`); öbür Türkçe harfler sayılmaz: `yok` YÖK değildir. */
const kurumAnahtari = (s: string): string => trBuyuk(s).replaceAll("İ", "I");
/** `kanunun`: kısaltma bir kanunun da kısaltmasıdır. */
const KURUMLAR: ReadonlyMap<string, KurumAdi & { kanunun: boolean }> = new Map(
  [...KURULLAR, ...OBUR_KURUMLAR].map((k) => [kurumAnahtari(k.kisaltma), { ...k, kanunun: TABLO.has(tabloAnahtari(k.kisaltma)) || COK_ANLAMLI.has(tabloAnahtari(k.kisaltma)) }]),
);
/** Sözcük, kesme işaretli eki ve ardındaki `Kurulu` ya da `Kurumu` (`KVKK Kurulu`: adın kendisindedir). */
const KURUM_SOZU = /(?<![\p{L}\p{N}])(\p{L}{3,5})(?:['’]\p{L}+)?(?![\p{L}\p{N}])(?: +(kuru[lm]u?)(?![\p{L}\p{N}]))?/giu;

/** `ifade`: kısaltmaları açılmış yazım. `kalan`: kısaltmalar çıkarılmış yazım. `acilan`: `«MASAK» = Mali Suçları Araştırma Kurulu`. */
export type KurumAcilimi = { ifade: string; kalan: string; acilan: string };

/**
 * İfadedeki kurum kısaltmaları açık adıyla; yoksa `null`. Kaynağın adlarında kurum açık adıyla yazar (`Mali Suçları Araştırma Kurulu Genel Tebliği`), ad araması kısaltmayı onunla eşlemez. Kanunun da kısaltması olan (`KVKK`, `SPK`,
 * `KİK`) ancak ardında kurum sözü varsa kurumdur (`KURUMUN`). Açık ad ifadede zaten yazılıysa kısaltma yalnız çıkar: `Mali Suçları Araştırma Kurulu (MASAK) Genel Tebliği`.
 */
export function kurumAcilimi(yazilan: string): KurumAcilimi | null {
  const metin = yazilan.normalize("NFC");
  const duz = sade(metin);
  const yazili = new Set([...KURUMLAR.values()].filter((k) => [k.ad, k.kurum ?? k.ad].some((a) => duz.includes(sade(a)))));
  const acilan = new Set<string>();
  const cevir = (yaz: (k: KurumAdi & { kanunun: boolean }, soz: string | undefined) => string): string =>
    metin
      .replace(KURUM_SOZU, (eslesen: string, kisaltma: string, soz: string | undefined, yer: number) => {
        const kurum = KURUMLAR.get(kurumAnahtari(kisaltma));
        if (kurum === undefined) return eslesen;
        if (kurum.kanunun && soz === undefined && !KURUMUN.test(sade(/^[^\p{L}\p{N}]*(\p{L}+)/u.exec(metin.slice(yer + eslesen.length, yer + eslesen.length + 40))?.[1] ?? ""))) return eslesen;
        return yaz(kurum, soz);
      })
      .replace(/\(\s*\)/gu, " ")
      .replace(/ {2,}/gu, " ")
      .trim();
  const ifade = cevir((k, soz) => {
    const ad = soz !== undefined && /^kurul/iu.test(soz) ? k.ad : (k.kurum ?? k.ad);
    acilan.add(`«${k.kisaltma}» = ${ad}`);
    if (yazili.has(k)) return "";
    return soz === undefined || /Kuru[lm]u$/u.test(ad) ? ad : `${ad} ${soz}`;
  });
  return acilan.size === 0 ? null : { ifade, kalan: cevir(() => ""), acilan: [...acilan].join(", ") };
}

/** İfade adlarda ya da belge metinlerinde bulunamadıysa ne yazılacağı. `numarayla`: aranan tür `mevzuat_no`suyla anılır. Boş: ifadenin yazımında kaynağın tanımayacağı bir şey yok. */
export function yazimOnerisi(metin: string, numarayla: boolean): string[] {
  const ad = adYazimi(metin);
  const hepsi = ad.split(" ");
  const sozcukler = hepsi.filter((s) => ayirtEder(s) && resmiYazim(s) === s); // `KHK` ve `CBK` açılmış arandı
  const tekSozcuk = hepsi.filter((s) => /^\p{L}{2}/u.test(s)).length === 1; // `KİK`, `KİK 22/D`
  const ortak = (s: string): boolean => COK_ANLAMLI.has(tabloAnahtari(s));
  const kisaltma = (s: string): boolean => kisaltmaMi(s, ad) || (tekSozcuk && KISALTMA.test(s)) || ortak(s);
  const kisaltmalar = [...new Set(sozcukler.filter(kisaltma))].map((s) => ({ s, girdi: TABLO.get(tabloAnahtari(s))?.girdi }));
  const taninmayan = kisaltmalar.flatMap(({ s, girdi }) => (girdi === undefined && !ortak(s) ? [s] : []));
  const acilmayan = kisaltmalar.flatMap(({ s, girdi }) => (girdi?.no ? [`${s} = ${girdi.ad}`] : []));
  return [
    ...(taninmayan.length === 0 ? [] : [`tanınmayan kısaltma: ${taninmayan.join(", ")}; ${numarayla ? "kanunun adını ya da numarasını" : "açık adını"} yazın`]),
    ...(acilmayan.length === 0 ? [] : [`kısaltma açılmadan arandı, açık adıyla yazın: ${acilmayan.join(", ")}`]),
    ...ortakKisaltmalar(metin),
    ...(TURKCE_HARF.test(ad) || sozcukler.every(kisaltma) ? [] : ["ifadede Türkçe karakter (ç, ğ, ı, İ, ö, ş, ü) yok, kaynak onları ayrı harf sayar; adda varsa Türkçe karakterlerle yazın"]),
  ];
}

/** Yanlış yazılmış ya da başka ek almış aynı sözcük mü (`tüketiciyi` ~ `tüketicinin`, `Turk` ~ `Türk`, `banka` ~ `bankacılık`)? `adiTutuyor`dan gevşektir: uymayan ad uyarı doğurur, yazım farkı doğurmamalı. */
function yakin(a: string, b: string): boolean {
  const [kisa, uzun] = [sade(a), sade(b)].sort((x, y) => x.length - y.length) as [string, string];
  let ortak = 0;
  while (ortak < kisa.length && kisa[ortak] === uzun[ortak]) ortak++;
  return ortak === uzun.length || (ortak >= 5 && (ortak === kisa.length || ortak * 3 >= uzun.length * 2)) || govdeler(trKucuk(a)).some((g) => govdeler(trKucuk(b)).includes(g));
}

/** Belge, ifadenin söylediği türde mi? Tür söylenmemişse her belge. */
export function turuTutuyor(k: MevzuatKunye, { tur }: AdOkumasi): boolean {
  const id = bedestenTurId(k.tur);
  return tur === null || tur.kodlar.some((kod) => BEDESTEN_TUR_ID.get(kod) === id);
}

const ASIL_KODU: Readonly<Record<Exclude<MulgaAsilTuru, "diger">, string>> = { kanun: "KANUN", khk: "KHK", cbk: "CB_KARARNAME" };
/**
 * İfadenin sözünü ettiği türden kalkmış kayıt mı? Türü kaynağın kodu değil asıl türü söyler (`mulgaAsilTuru`): `mülga 634 sayılı Kanun` 634 sayılı kalkmış KHK, `mülga 34 sayılı Kanun` `MULGA` kodlu 34 sayılı
 * kararname, `mülga 124 sayılı KHK` 124 sayılı kalkmış kararname değildir.
 */
export function kalkmisKaydi(k: MevzuatKunye, { tur }: AdOkumasi): boolean {
  const asil = mulgaAsilTuru(k);
  return asil !== null && (tur === null || (asil === "diger" ? tur !== KANUN : tur.kodlar.includes(ASIL_KODU[asil])));
}

/** Kalkmış kaydın adına kaynağın eklediği söz: `TÜRK CEZA KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ` (124 `MULGA` kaydının 70'i). */
const KALDIRILMIS_HUKUMLER = /\s+yürürlükten\s+kaldırıl(?:mış|an)\s+hükümleri\s*$/iu;
/** Belgenin adındaki ayırt edici sözcükler ve sayılar; ayraç içi adın parçası sayılmaz (`(KARARNAME NUMARASI: 7)`). `… YASASI` diye kayıtlı kanun da var. */
function belgeAdinda(ad: string): { sozcukler: string[]; sayilar: string[] } {
  const hepsi = adSozcukleri(resmiYazim(trKucuk(ad.replace(/\([^)]*\)/gu, " ")).replace(KALDIRILMIS_HUKUMLER, "")));
  return { sozcukler: hepsi.filter((_, i) => adSozcuguMu(hepsi, i)), sayilar: hepsi.filter((s) => SAYI.test(s)) };
}

/** Belgenin adında o numara da yazıyor mu? `477 SAYILI KANUN İLE BAZI KANUNLARDA …`: numara belgenin değil, içte anılan kanunundur. */
export const numaraAdinda = (belgeAdi: string, no: string): boolean => belgeAdinda(belgeAdi).sayilar.includes(no);

/** Sayının ardında ölçü birimi var: `7200 gün`, `5000 TL`, `3600 ek gösterge`. Sözcük tam eşleşir: `5490 nüfus hizmetleri`, `6698 kişisel veriler` kanun adıdır. */
const MIKTAR = /^(?:(?:gun(?:u|luk)?|ay(?:lik)?|hafta(?:lik)?|saat(?:lik)?|tl|try|lira(?:lik)?|euro|avro|eur|dolar|usd|metre(?:kare)?|m2?|km|kg|ton|litre|hektar|donum|dekar|kisi(?:lik)?|abone(?:li)?|adet|puan)(?![a-z0-9])|ek gosterge|prim gun)/u;

/** Başka bir kanunu değiştiren, ona ekleyen ya da onu kaldıran kanunun adındaki söz (`sade` yazımıyla). */
const DEGISIKLIK = /^(?:degis|ek(?:le|$)|kaldir|muaddil|tadil|zeyl|yururl|uygula)/u;
/**
 * İfade, adında o sayı yazan belgenin kendisini mi anlatıyor? `4734 ihale değişiklik` ↔ `4734 SAYILI KAMU İHALE KANUNUNDA DEĞİŞİKLİK …`: evet. `2820 siyasi partiler` ↔ `… 2820 SAYILI SİYASİ PARTİLER KANUNUNDA DEĞİŞİKLİK …`:
 * hayır, aranan içte anılan kanundur. Adının sözcükleri numaradan önce de gelebilir (`UMURU BELEDİYEYE … 486 NUMARALI KANUNUN …`): ayıran, ifadedeki değişiklik sözüdür.
 */
function sayisiylaAnlatiliyor(belgeAdi: string, no: string, aranan: readonly string[]): boolean {
  if (!numaraAdinda(belgeAdi, no)) return false;
  const hepsi = adSozcukleri(resmiYazim(belgeAdi));
  if (!hepsi.some((s, i) => s === no && /^(?:sayılı|numaralı)$/u.test(hepsi[i + 1] ?? ""))) return true; // sayı anılan bir kanunun değil, adın kendisinin: `130 OKUL KURULMASI …`
  return aranan.some((a) => DEGISIKLIK.test(sade(a)) && hepsi.some((x) => yakin(a, x)));
}

/**
 * İfadedeki sayılar. `aday`: türü yazılmamış adın yanında kanun numarası olabilir (`4734 kamu ihale`, `kamu ihale 4734`, `193 değer artışı`). Yıl (1900–2100) ve miktar olamaz; tablodaki numara (2004) olur. Yıldan küçük sayı
 * ancak adın önünde ve en az üç haneliyse olur: ardındaki maddedir (`yükseköğretim 5`).
 */
function sayilariOku(yazilan: string): { no: string; aday: boolean }[] {
  const hepsi = sozcukle(yazilan.normalize("NFC"));
  return hepsi.flatMap(({ s, sirali }, i) => {
    const no = /^[0-9]+(?![a-z0-9])/u.exec(s)?.[0];
    if (no === undefined) return [];
    const [sonraki, ikinci] = [hepsi[i + 1], hepsi[i + 2]];
    const yil = Number(no) >= 1900 && Number(no) <= KESIN_NUMARA && !KANUN_ADLARI.some((g) => g.no === no);
    const onunde = i === 0 && no === s && !sirali && no.length > 2 && sonraki !== undefined && !atifSozcugu(sonraki) && !SAYILAN.test(`${no} ${sonraki.s}`);
    return [{ no, aday: no.length <= 5 && !yil && !MIKTAR.test(`${sonraki?.s ?? ""} ${ikinci?.s ?? ""}`) && (Number(no) > KESIN_NUMARA || onunde) }];
  });
}

/** Numarayla aranmadığı söylenecek sayılar. İlk sonuç yazılan numaralardan birinin belgesiyse ya da ifade onu anlatıyorsa söylenecek bir şey yoktur. */
export function aranmayanNumaralar(yazilan: string, o: AdOkumasi, ilkSonuc: Pick<MevzuatKunye, "ad" | "mevzuat_no"> | undefined): string[] {
  const sayilar = sayilariOku(yazilan);
  if (o.turSayisi > 0 || sayilar.some(({ no }) => no === ilkSonuc?.mevzuat_no)) return [];
  const nolar = [...new Set(sayilar.filter(({ aday }) => aday).map(({ no }) => no))];
  return nolar.filter((no) => !o.numaralar.some((n) => n.no === no) && !(ilkSonuc !== undefined && sayisiylaAnlatiliyor(ilkSonuc.ad, no, o.aranan)));
}

/** Tohumdaki en büyük kanun numarası 7598 (2026); 7163'ten (18/1/2019) beri yılda 55 kadar arttı. Bundan büyük sayı (`10000 nüfus`) kanun numarası değildir. */
const KANUN_NOSU_SINIRI = 8000;
/** Sayı bir kanunun numarası olabilir mi? Küçük sayı çoğu kez maddedir ya da başka bir şeydir (`158 nitelikli dolandırıcılık`, `112 acil çağrı`): ancak gerçek bir kanunun numarasıysa olabilir. */
export const kanunNosuOlabilir = (no: string): boolean => (Number(no) >= 1900 && Number(no) < KANUN_NOSU_SINIRI) || kucukKanunNolari().has(no);

/** Belgenin adında en az ifadedeki kadar tür sözcüğü var mı? `4857 sayılı Kanun, İş Mahkemeleri Kanunu` iki, `İŞ MAHKEMELERİ KANUNU` bir taşır: 4857 onun adında anılan kanun değildir, düşmez. */
export const turuYeter = (belgeAdi: string, { turSayisi: ifadedeki }: AdOkumasi): boolean => adinTurSayisi(belgeAdi) >= ifadedeki;

/** Numaranın belgesi ifadenin andığı bir kanun olabilir mi? `3194 sayılı İmar Kanununda Değişiklik …`: adındaki her sözcük ifadede de var. */
export const adiGecen = (belgeAdi: string, { aranan }: AdOkumasi): boolean => belgeAdinda(belgeAdi).sozcukler.every((a) => aranan.some((s) => yakin(a, s)));

/** İfadedeki adın bütün sözleri belgenin adında var mı? Ayırt eden söz yoksa (`477 Sayılı Kanun ile Bazı Kanunlarda …`) tür sayısına bakılır; yalnız tür yazılmışsa (`698 sayılı Kanun`) hayır. */
export const adiniTasiyor = (belgeAdi: string, o: AdOkumasi): boolean =>
  (o.aranan.length > 0 || o.turSayisi > 1) && turuYeter(belgeAdi, o) && o.aranan.every((s) => belgeAdinda(belgeAdi).sozcukler.some((a) => yakin(a, s)));

/**
 * `arada` sayının belgesi, önünde yazan ad mı: oradaki bütün sözler adında (`Emlak Vergisi Kanunu 1319 ihbar`, `türk parası 1567 kur`) ya da tür yazılmamışsa adının bütün sözleri orada (`3 ay ihbar noterlik 1512`).
 * Türüyle yazılmış ad tamdır: `İş Mahkemeleri Kanunu 1475` İş Kanunu değildir.
 */
export function onundekiAdi(belgeAdi: string, onunde: string): boolean {
  const yazili = adSozcukleri(onunde).filter(ayirtEder);
  const { sozcukler } = belgeAdinda(belgeAdi);
  const icinde = (a: readonly string[], b: readonly string[]): boolean => a.length > 0 && a.every((x) => b.some((y) => yakin(x, y)));
  return icinde(yazili, sozcukler) || (turSayisi(adSozcukleri(onunde)) === 0 && icinde(sozcukler, yazili));
}

/** Adın baş harfleri: `GİDER VERGİLERİ KANUNU` → `GVK`. */
const basHarfleri = (belgeAdi: string): string => adSozcukleri(belgeAdi.replace(/\([^)]*\)/gu, " ")).filter((s) => !GENEL.test(s)).map((s) => trBuyuk(s[0]!)).join("");
/** İfadede ad olarak belgenin baş harfleri yazıyor: `7338 VİVK`, Veraset ve İntikal Vergisi Kanunu. */
export const basHarfleriyle = (belgeAdi: string, { ad }: AdOkumasi): boolean => ad !== null && sade(basHarfleri(belgeAdi)) === sade(ad);

/** İfadedeki ad belgenin adından bir söz taşıyor mu? `aranan`a girmeyen, kısaltma sanılan sözcük de sayılır: `5602 ŞANS OYUNLARI madde 5`. */
export const adindanSozVar = (belgeAdi: string, { ad }: AdOkumasi): boolean => belgeAdinda(ad ?? "").sozcukler.some((s) => belgeAdinda(belgeAdi).sozcukler.some((a) => yakin(a, s)));

/** Belgenin adı `ad`ın (ifadeden okunan ad) kendisi mi? Sözcükler iki yönde de tutar: `KAMU İHALE SÖZLEŞMELERİ KANUNU` «Kamu İhale Kanunu» değildir. `103 İlçe …` ile `130 İLÇE …` de ayrıdır. */
export function adiAyni(belgeAdi: string, ad: string, o: AdOkumasi): boolean {
  const { sozcukler, sayilar } = belgeAdinda(belgeAdi);
  return o.aranan.every((s) => sozcukler.some((a) => yakin(a, s))) && adiGecen(belgeAdi, o) && (ad.match(/\p{Nd}+/gu) ?? []).every((s) => sayilar.includes(s));
}

export type NumaraDenetimi = {
  /** Belgeler: önce adı tutan, sonra ifadenin söylediği tür, sonra mülgası; aynı numaralı kanunlarda `kanunSirasi`, öbür eşitlikte kaynağın sırası. */
  ogeler: MevzuatKunye[];
  /** `kismi`: ifadenin bazı sözcükleri (`eksik`) belgenin adında yok. `tur_yok`: ifade yalnız tür söylüyor, o türde belge yok. */
  uyum: "tutuyor" | "kismi" | "tutmuyor" | "tur_yok";
  eksik: string[];
  /** İfade kanun diyor, ilk belge başka türden. Kalkmış kanunda ve türü okunamayan belgede `false`. */
  kanunDegil: boolean;
};

/** Numarasıyla bulunan belgeler ifadede aranan mevzuat mı? */
export function numarayiDenetle(ogeler: readonly MevzuatKunye[], numara: Numara, o: AdOkumasi): NumaraDenetimi {
  const turDerecesi = (k: MevzuatKunye): number => {
    const kalkmis = kalkmisKaydi(k, o);
    if (o.kalkmis !== null && kalkmis) return 0; // `mülga 6570 sayılı Kanun`: aynı numaralı yürürlükteki kanundan önce
    if (turuTutuyor(k, o)) return o.kalkmis === null ? 0 : 1;
    return kalkmis || turOkunamadi(k.tur) ? 1 : 2; // `551 sayılı KHK`nın kaynakta yalnız kalkmış kaydı var
  };
  const belgeler = kanunSirasi(ogeler, o.yil)
    .map((k) => {
      const adda = adSozcukleri(k.ad);
      const eksik = o.aranan.filter((s) => !adda.some((a) => yakin(a, s)));
      const tam = eksik.length === 0 && (!numara.tamAd || turSayisi(adda) >= o.turSayisi || (!o.adiVar && adiGecen(k.ad, o))); // içteki kanunun adında tür sözcüğü daha azdır; `6098 sayılı Kanun, <6098'in adı>`nda aranan odur
      return { k, eksik, derece: tam ? 0 : eksik.length < o.aranan.length && !numara.tamAd ? 1 : 2, tur: turDerecesi(k) };
    })
    .sort((a, b) => a.derece - b.derece || a.tur - b.tur);
  const ilk = belgeler[0];
  const tabloda = numara.karsilik !== undefined || (o.tablo !== undefined && tablodakiNolar(o.tablo.girdi).includes(numara.no));

  let uyum: NumaraDenetimi["uyum"] = ilk === undefined || ilk.derece === 2 ? "tutmuyor" : ilk.derece === 1 ? "kismi" : "tutuyor";
  if (tabloda && ilk !== undefined && (numara.karsilik !== undefined || o.tablo?.resmiAd === false)) uyum = ilk.tur < 2 ? "tutuyor" : "tutmuyor"; // başka türden belge kısaltmanın kanunu olamaz
  else if (o.tablo !== undefined && !tabloda) uyum = ilk !== undefined && ilk.tur < 2 && basHarfleriyle(ilk.k.ad, o) ? "tutuyor" : "tutmuyor"; // `6802 GVK`: Gider Vergileri Kanunu, tablodaki GVK (193) değil
  else if (o.aranan.length === 0 && !numara.tamAd && belgeler.every((b) => b.tur === 2)) uyum = "tur_yok";
  return { ogeler: belgeler.map((b) => b.k), uyum, eksik: uyum === "kismi" ? ilk!.eksik : [], kanunDegil: o.tur === KANUN && ilk?.tur === 2 };
}
