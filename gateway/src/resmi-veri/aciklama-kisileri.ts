// Veri kümesi açıklamasındaki kişi adları (Tur 18): açıklama serbest metindir, «Veri sorumlusu: Ad Soyad» gibi satırlar taşıyabilir. Saf modül: ağ, KV ve manifest yok.
//
// KURAL. Süzgeç CÜMLEYE uygulanır: kişi etiketi taşıyan ve ardında ad biçiminde söz olan cümle atılır, paragrafın kalanı durur. Ad biçimi: büyük harfle başlayan söz dizisi; kurum adıyla biten dizi («Ulaşım Dairesi») ad değildir, ama önünde üç söz varsa ad da taşıyor olabilir.
// Kişi etiketinin iki noktasından sonra cümle sonuna kadar yalnız iki üç söz varsa küçük harfle yazılmış olsa da addır.
// Ardı boş etiketin («İlgili kişi:») altındaki satırlar belirgin bir sınıra kadar atılır: yeni bir veri etiketi, olağan bir cümle ya da en az bir addan sonra gelen boş satır. Sınır yoksa kalanı verilmez.
// Kişi görevi («veri sorumlusu», «hazırlayan», «iletişim») ile en az iki sözlük ad aynı cümledeyse ayraç ve sıra aranmaz; soyadı görev sözü olabilir («Ayşe Danışman»). Bir kişi etiketinden sonra adla başlayan satır her yerde atılır. Ne kadarının verilmediği yazılır: verilmeyen açıklamaya «yazmıyor» denmez.
//
// AYIKLANAMAZ. Kişi görevi yazmayan cümlenin içindeki ad, tanınmayan etiketin («Şef:», «Uzman:») ardındaki ad, ayraçsız tek sözlük ad, küçük harfle yazılmış ve ardında başka söz olan ad. İzin belgeleri bunları sayar.
//
// SÜRE. Bütün nicelikler sınırlıdır, her cümle bir kez okunur: kötü girdide de boyla doğru orantılıdır (`test/kaynak/veri/acik-veri.test.ts`).

import { maskele } from "../arsiv/normal";
import { htmlBaglantilari, htmlMetne } from "../kaynak/html";
import { trKucuk } from "../turkce";

// --- e-posta bağlantısı ------------------------------------------------------------------------------------------------------

/** En uzun `<a …>` etiketi ve en uzun bağlantı içi; aşan bağlantının sınırı bilinmiyor sayılır. */
const AZAMI_BAGLANTI = 2_000;
/** `<a …>`nin bittiği yer (tırnak içindeki `>` sayılmaz); `AZAMI_BAGLANTI` içinde bitmiyorsa `-1`. */
function etiketSonu(html: string, bas: number): number {
  const sinir = Math.min(html.length, bas + AZAMI_BAGLANTI);
  let tirnak = "";
  for (let i = bas; i < sinir; i++) {
    const c = html[i]!;
    if (tirnak !== "") tirnak = c === tirnak ? "" : tirnak;
    else if (c === '"' || c === "'") tirnak = c;
    else if (c === ">") return i + 1;
  }
  return -1;
}
/** Adresi `mailto:` mu? Harfleri `&#109;` gibi kodlanmış olabilir. */
const epostaMi = (etiket: string): boolean => /mailto/i.test(etiket) || (etiket.includes("&#") && /^\s*mailto:/i.test(htmlBaglantilari(`${etiket}</a>`)[0]?.[0] ?? ""));
/**
 * E-posta bağlantıları yazılarıyla birlikte atılmış HTML: yazı çoğu kez kişinin adıdır. Bağlantının nerede bittiği belli değilse (etiketi ya da kendisi kapanmıyor, içinde başka bağlantı ya da yorum var) HTML orada kesilir.
 * Doğrusaldır: her etiket ve her bağlantı içi bir kez, en çok `AZAMI_BAGLANTI` karakter okunur; bitmeyen etiket döngüyü bitirir.
 */
function epostaBaglantisiz(html: string): { kalan: string; kesildi: boolean } {
  const parcalar: string[] = [];
  const ac = /<a(?=[\s/>])/gi;
  let bas = 0;
  for (let e = ac.exec(html); e !== null; e = ac.exec(html)) {
    const son = etiketSonu(html, e.index);
    if (son >= 0 && !epostaMi(html.slice(e.index, son))) {
      ac.lastIndex = son;
      continue;
    }
    parcalar.push(html.slice(bas, e.index));
    const kapanis = son < 0 ? null : /<(?:\/a[^<>]{0,20}>|a(?=[\s/>])|!)/i.exec(html.slice(son, son + AZAMI_BAGLANTI));
    if (kapanis === null || !kapanis[0].startsWith("</")) return { kalan: parcalar.join(""), kesildi: true };
    parcalar.push("[EPOSTA]");
    bas = ac.lastIndex = son + kapanis.index + kapanis[0].length;
  }
  return { kalan: parcalar.join("") + html.slice(bas), kesildi: false };
}

// --- telefon ve e-posta ------------------------------------------------------------------------------------------------------

/** Ortak maskenin (`maskele`) tanımadığı yazımlar: `0232/293 12 34`, `(232) 293 12 34`. */
const TELEFON_EK = /(?<![0-9+])(?:0\s?[2-58][0-9]{2}\s?\/|(?:0\s?)?\(0?[2-58][0-9]{2}\)\s?\/?)\s?[0-9]{3}[ .-]?[0-9]{2}[ .-]?[0-9]{2}(?![0-9])/g;
/** `ad @ alan.adi`, `ad[at]alan.adi`. */
const EPOSTA_EK = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}\s{0,3}(?:@|\[at\]|\(at\))\s{0,3}[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,5}/giu;
const gizle = (metin: string): string => maskele(metin).metin.replace(TELEFON_EK, "[TELEFON]").replace(EPOSTA_EK, "[EPOSTA]");

// --- ad biçimi ---------------------------------------------------------------------------------------------------------------

/** Kurum adının son sözü: `Dairesi`, `Müdürlüğü`; kişinin görevi olan «müdürü» ve «başkanı» değildir. */
const KURUM =
  /^(?:daire|başkanlı[kğ]|müdürlü[kğ]|şube|birim|merkez|belediye|kurum|kurul|servis|ofis|komisyon|bakanlı[kğ]|şirket|departman|amirli[kğ]|şefli[kğ]|eki[pb]|koordinatörlü[kğ]|sekreterli[kğ]|müşavirli[kğ]|kütüphane|üniversite|vakıf|vakf|derne[kğ]|valili[kğ]|kaymakamlı[kğ]|izsu|eshot|izban|izbb|koski|a\.?ş)(?!oğlu)\p{L}{0,7}$/u;
/** Sözün eki ve noktası atılmış, küçük harfli hâli: `Dairesi'nden` → `dairesi`. */
const sade = (soz: string): string => trKucuk(soz.replace(/['’].*$/u, "").replace(/\.+$/, ""));
const kurumSozuMu = (soz: string): boolean => KURUM.test(sade(soz));
/** Eksiz görev sözü soyadı da olabilir: «Hazırlayan Ayşe Danışman». Ekli olan («danışmanı», «sorumlusu») olamaz. */
const YALIN_GOREV = /^(?:sorumlu|yetkili|danışman|müdür|bakımcı)$/u;
const yalinGorevMi = (soz: string): boolean => YALIN_GOREV.test(sade(soz));

/** Dizide yan yana duran, kurum sözü olmayan en çok söz: «Ayşe Örnek Ulaşım Dairesi»nde 3, «İzmir Büyükşehir Belediyesi Ulaşım Dairesi»nde 2. */
const kurumOlmayan = (sozler: readonly string[]): number => sozler.reduce(([n, enCok], s) => (kurumSozuMu(s) ? [0, enCok] : [n + 1, Math.max(enCok, n + 1)]) as [number, number], [0, 0] as [number, number])[1];
/** Yan yana, büyük harfle başlayan sözler. `bas`: metindeki yeri; `ardi`: ardından gelen söz ya da noktalama, yoksa boş. */
type Dizi = { sozler: string[]; bas: number; ardi: string };
function adDizileri(metin: string): Dizi[] {
  const diziler: Dizi[] = [];
  let dizi: Dizi | null = null;
  for (const e of metin.matchAll(/\[EPOSTA\]|\p{L}[\p{L}\p{M}\p{N}'’.]*|[^\p{L}\s]+/gu)) {
    const soz = e[0];
    if (/^\p{Lu}[^\p{N}]*$/u.test(soz)) {
      if (dizi === null) diziler.push((dizi = { sozler: [], bas: e.index, ardi: "" }));
      dizi.sozler.push(soz);
    } else if (dizi !== null) {
      dizi.ardi = soz;
      dizi = null;
    }
  }
  return diziler.filter((d) => !kurumSozuMu(d.sozler.at(-1)!) || kurumOlmayan(d.sozler) > 2);
}
/** Kurum adı olmayan en uzun dizinin söz sayısı. */
const enUzunAd = (metin: string): number => adDizileri(metin).reduce((n, d) => Math.max(n, d.sozler.length), 0);
const HITAP = /^(?:hanım|bey|hoca)/u;
/** Satır ya da cümle en az iki sözlük bir adla başlıyor ve ad orada bitiyor mu («Ayşe Örnek, şube müdürü»)? «Bisiklet Yolları haritada …» gibi süren cümle ve «Sorumlu Müdür» değildir. */
function adlaBasliyorMu(cumle: string): boolean {
  const ilk = adDizileri(cumle)[0];
  return ilk !== undefined && ilk.sozler.length > 1 && !ilk.sozler.every(yalinGorevMi) && !/\p{L}/u.test(cumle.slice(0, ilk.bas)) && (!/^\p{L}/u.test(ilk.ardi) || HITAP.test(trKucuk(ilk.ardi)));
}

// --- kişi etiketi ------------------------------------------------------------------------------------------------------------

const TIRE = "[-\\u2010-\\u2015\\u2212]";
/** «Müdüroğlu», «Yazaroğlu»: soyadıdır, görev değildir. */
const SOYADI_DEGIL = "(?!\\p{L}{1,20}o[ğg]lu(?!\\p{L}))";
const KISI = `(?<!\\p{L})${SOYADI_DEGIL}(?:(?:sorumlu(?!lu[kğ])|yetkili|yazar(?!kasa)|yazan|hazırlayan|düzenleyen|oluşturan|bakımcı|danışman(?!lı[kğ])|müdür(?!lü[kğ])|iletişim|irtibat|e[-;]?posta)\\p{L}{0,8}|ilgili(?:ler)?(?=\\s{1,3}kişi|\\s{0,3}(?:[:;=]|${TIRE}))|kaynak(?=\\skişi)|bilgi(?=\\siçin)|ad[ıi]?\\s(?:ve\\s)?soyad\\p{L}{0,8})(?!\\p{L})`;
/** Etiketin kişi sözünden sonra taşıyabileceği sözler: «sorumlusu birim», «iletişim bilgileri». Başka söz geliyorsa etiket büyük olasılıkla kişi değildir («yetkili servis sayısı»). */
const KUYRUK = "(?:[\\s,/]{1,3}(?:kişi|personel|memur|uzman|mühendis|müdür|ad|soyad|isim|ismi|unvan|bilgi|adres|telefon|numara|birim|kurum|için|ve|veya)\\p{L}{0,8}){0,4}\\s{0,3}(?:\\([^()]{0,30}\\)\\s{0,3})?";
const ETIKETLER = new RegExp(`${KISI}([^:;=]{0,40}?)(?:[:;=]|\\s${TIRE}|${TIRE}(?=\\s|$))`, "gu");
const SON_KISI = new RegExp(`^.{0,40}${KISI}`, "u");
const BELLI_KUYRUK = new RegExp(`^${KUYRUK}$`, "u");
/** Satır yalnız etikettir: «Veri Sorumlusu». Sütun adı da olabilir («Yazar»), bu yüzden kendisi durur, altındaki ad atılır. */
const YALNIZ_ETIKET = new RegExp(`^(?:\\p{L}{1,20}\\s){0,3}${KISI}${KUYRUK}$`, "u");
/** Bitişik tire ayraçtır: «Sorumlusu-Ayşe». */
const BITISIK_TIRE = new RegExp(`${TIRE}(?=\\p{Lu})`, "gu");
/** Adın arandığı yer: etiketin ardından en çok bu kadar, önünden üçte biri kadar karakter. */
const AZAMI_DEGER = 300;
/** Etiketi kişiyi değil başka şeyi söyleyen sözler: «sorumlu birim», «iletişim bilgileri», kitabın «yazar»ı. */
const KISI_OLMAYAN = /(?<!\p{L})(?:yazar|e[-;]?posta|bilgi(?!\siçin)|adres|telefon|numara|birim|kurum)/u;
const SOZ = "\\p{L}[\\p{L}\\p{M}'’-]{0,30}";
/** Cümle sonuna kadar yalnız iki ya da üç söz; son söz yakalanır. */
const KISA_DEGER = new RegExp(`^\\s{0,3}(?:${SOZ}\\.?\\s{1,3}){1,2}(${SOZ})\\s{0,3}(?:[.!?…]|$)`, "u");
/** «veri sorumlusu: ad soyad»: iki noktanın ardı yalnız iki üç sözse, kurum sözüyle bitmiyorsa harflerin büyüklüğüne bakılmadan addır. */
function kisaAdMi(etiket: string, deger: string): boolean {
  const son = etiket.endsWith(":") && !KISI_OLMAYAN.test(etiket) ? KISA_DEGER.exec(deger)?.[1] : undefined;
  return son !== undefined && !kurumSozuMu(son);
}

/** Kişi görevi: yanında ad varsa ayraca ve sıraya bakılmaz («Ayşe Örnek (veri sorumlusu)»). «İletişim merkezi» ve «yetkili servis» görev değildir; «yazar», «yazan», «oluşturan» ve «e-posta» olağan cümlede de geçer, onlarda ayraç aranır. */
const GOREV = new RegExp(
  `(?<!\\p{L})${SOYADI_DEGIL}(?:(?:sorumlu(?!lu[kğ])|yetkili(?!\\p{L}{0,8}\\s{1,3}servis)|hazırlayan|düzenleyen|bakımcı|danışman(?!lı[kğ])|müdür(?!lü[kğ])|iletişim(?!\\p{L}{0,8}\\s{1,3}merkez)|irtibat)\\p{L}{0,8}|(?:ilgili|kaynak)\\skişi\\p{L}{0,8}|ad[ıi]?\\s(?:ve\\s)?soyad\\p{L}{0,8})(?!\\p{L})`,
  "gu",
);
type Gorevler = { metin: string; ekli: number; yalin: number };
/** Cümlenin görev sözlerinin sayısı ve cümlenin, soyadı olamayacak görev sözleri çıkarılmış hâli (yerleri dizileri böler). */
function gorevleriAyir(cumle: string): Gorevler {
  let metin = "";
  let bas = 0;
  let yalin = 0;
  let ekli = 0;
  for (const e of trKucuk(cumle).matchAll(GOREV)) {
    if (YALIN_GOREV.test(e[0])) {
      yalin++;
      continue;
    }
    ekli++;
    metin += `${cumle.slice(bas, e.index)}_`;
    bas = e.index + e[0].length;
  }
  return { metin: metin + cumle.slice(bas), ekli, yalin };
}
/**
 * Cümlede bir kişi görevi ile ondan başka, en az iki sözlük bir ad var mı? Her görev için yalnız o görevin sözü addan sayılmaz: «Danışman Ayşe Sorumlu»da «Danışman» görevdir, «Ayşe Sorumlu» addır.
 * Cümle bir kez okunur; görev sayısı süreyi artırmaz.
 */
function gorevleAdVarMi({ metin, ekli, yalin }: Gorevler): boolean {
  if (ekli + yalin === 0) return false;
  /** `parca`: dizinin kurum sözleri ve cümle sonları arasındaki parçası; `true`, eksiz görev sözü. */
  const adMi = (parca: readonly boolean[]): boolean => {
    const icteki = parca.filter(Boolean).length;
    if (parca.length < 2 || icteki === parca.length) return false; // «Sorumlu Müdür» ad değildir
    if (ekli + yalin > icteki) return true; // görev bu parçanın dışında: içindeki «Danışman» soyadıdır
    return parca.some((gorev, i) => gorev && (i > 1 || (parca.length - i > 2 && !parca[i + 1]))); // «Sorumlu Müdür Yardımcısı» ad değildir
  };
  return adDizileri(metin).some(({ sozler }) => {
    let parca: boolean[] = [];
    for (const soz of sozler) {
      const kurum = kurumSozuMu(soz);
      const gorev = yalinGorevMi(soz);
      if (!kurum) parca.push(gorev);
      if (!kurum && !(gorev && soz.endsWith("."))) continue; // «Müdür. Her yıl …»: kısaltma sanılıp bölünmemiş iki cümle
      if (adMi(parca)) return true;
      parca = [];
    }
    return adMi(parca);
  });
}

/** `ad`: etiketin ardında ya da önünde ad var; `ciplak`: etiketin ardı boş; `etiket`: kişi etiketi var, yanındaki söz ad değil; `null`: kişi etiketi yok. */
function kisiEtiketi(cumle: string): "ad" | "ciplak" | "etiket" | null {
  const kucuk = trKucuk(cumle.replace(BITISIK_TIRE, ";"));
  if (gorevleAdVarMi(gorevleriAyir(cumle))) return "ad";
  let bulunan: "etiket" | null = YALNIZ_ETIKET.test(kucuk.replace(/[.!?…]{1,5}$/, "")) ? "etiket" : null;
  for (const e of kucuk.matchAll(ETIKETLER)) {
    const belli = BELLI_KUYRUK.test(e[1]!.replace(SON_KISI, ""));
    if (enUzunAd(cumle.slice(Math.max(0, e.index - AZAMI_DEGER / 3), e.index)) > 1) return "ad"; // «Ayşe Örnek iletişim: 0232 …»
    const deger = cumle.slice(e.index + e[0].length, e.index + e[0].length + AZAMI_DEGER);
    if (!/[\p{L}\p{N}]/u.test(deger)) {
      if (belli) return "ciplak";
    } else if (enUzunAd(deger) >= (belli ? 1 : 2) || (belli && kisaAdMi(e[0], deger))) return "ad";
    bulunan = "etiket";
  }
  return bulunan;
}

// --- ardı boş etiketin altı --------------------------------------------------------------------------------------------------

const ETIKET = /^[^:]{1,60}:(?=\s|$)/u;
/** Kişinin kendi alanı olan etiket: «Ad Soyad», «Unvan», «Telefon». */
const KISI_ALANI = /(?<!\p{L})(?:ad[ıi]?|soyad[ıi]?|isim|ismi|[uü]nvan[ıi]?|görevi?|tel|telefon[ıu]?|gsm|cep|dahili|faks|e-?mail|mail|kişi|personel|müdürü?|şefi?|uzman[ıi]?|mühendisi?|dr|prof)(?!\p{L})/u;
const VERI_ALANI = /veri|güncelle|sıklı|kapsam|kaynak|tarih|dönem|lisans|biçim|format|açıklama|içeri[kğ]|yöntem|ölç|konum|sütun|not(?!\p{L})/u;
/** Kişi bloğunu bitiren yeni etiket mi? Kişinin alanı, telefon ya da e-posta taşıyan satır ve ad olabilecek etiket (her sözü büyük harfle başlayan: «Ayşe Örnek: müdür») bitirmez. */
function yeniEtiketMi(cumle: string): boolean {
  const etiket = ETIKET.exec(cumle)?.[0];
  if (etiket === undefined || KISI_ALANI.test(trKucuk(etiket)) || gizle(cumle) !== cumle) return false;
  return VERI_ALANI.test(trKucuk(etiket)) || etiket.split(/\s+/).some((soz) => /^\p{Ll}/u.test(soz));
}
/** Ardı boş etiketin altındaki cümle: `sinir` bloğu bitirir, `durur` ad taşımaz ama bitirmez de (kurum adı, kurum telefonu), `atilir` ad olabilir. */
function bloktaki(cumle: string): "sinir" | "durur" | "atilir" {
  if (yeniEtiketMi(cumle)) return "sinir";
  const adlar = adDizileri(cumle);
  const kucukler = cumle.match(/(?<![\p{L}\p{N}'’])\p{Ll}\p{L}*/gu) ?? [];
  if (adlar.length === 0) return kucukler.length > 2 || !/\p{L}/u.test(cumle) || /\p{Lu}/u.test(cumle) ? "durur" : "atilir";
  const [ilk] = adlar;
  const yalnizCumleBasi = adlar.length === 1 && ilk!.bas === 0 && ilk!.sozler.length === 1 && !/['’]/.test(ilk!.sozler[0]!);
  return yalnizCumleBasi && kucukler.length > 2 && !/^(?:hanım|bey|hoca|ile$|ve$)/u.test(kucukler[0]!) && gizle(cumle) === cumle ? "sinir" : "atilir";
}

// --- cümle -------------------------------------------------------------------------------------------------------------------

/** Ardındaki nokta cümleyi bitirmeyebilir: unvan, adın ilk harfi, kısa ad, sıra sayısı. Kuşkuda cümle bölünmez: «Veri sorumlusu: Dr. Ayşe Örnek» tek parça kalmalıdır. */
const KISALTMA = /(?:^|[^\p{L}\p{N}])(?:\p{Lu}\p{L}{0,4}|\p{N}{1,2}|dr|av|sn|prof|doç|uzm|müh)$/u;
/** Satırın cümleleri, aralarındaki boşlukla: birleştirilince satırın kendisidir. */
function cumleler(satir: string): string[] {
  const parcalar: string[] = [];
  let bas = 0;
  for (const e of satir.matchAll(/[.!?…]{1,5}["'”’)\]]{0,3}\s{1,20}/g)) {
    const son = e.index + e[0].length;
    if (/^\p{Ll}/u.test(satir.slice(son, son + 2)) || KISALTMA.test(satir.slice(Math.max(0, e.index - 12), e.index))) continue;
    parcalar.push(satir.slice(bas, son));
    bas = son;
  }
  return [...parcalar, satir.slice(bas)];
}

/** HTML'deki boş satırın (`<br><br>`, boş paragraf) metindeki imi: `htmlMetne` boş satır bırakmaz. */
const BOS_SATIR = "\uE000";
const bosSatirlariImle = (html: string): string =>
  html
    .replaceAll(BOS_SATIR, "")
    .replace(/<br\s{0,9}\/?>(?=(?:\s|&nbsp;){0,50}<br\s{0,9}\/?>)/gi, `<br>${BOS_SATIR}`)
    .replace(/<p\b[^<>]{0,500}>(?:\s|&nbsp;|<br\s{0,9}\/?>){0,50}<\/p>/gi, `<p>${BOS_SATIR}</p>`);

/** Açıklamanın yanıta yazılacak metni: kişi cümleleri ve e-posta bağlantıları atılmış, e-posta ve telefon maskelenmiş, verilmeyen kısım söylenmiş. */
export function aciklamaOku(html: string | null): string {
  const { kalan: okunan, kesildi } = epostaBaglantisiz(html ?? "");
  const kalan: string[] = [];
  let atilan = 0;
  let etiketGoruldu = false;
  let blok: number | null = null; // ardı boş etiketin altındaysak o ana dek atılan cümle sayısı
  /** Cümle atılır mı? */
  const atilirMi = (cumle: string): boolean => {
    const etiket = kisiEtiketi(cumle);
    const altta = etiketGoruldu; // önceki bir cümlede kişi etiketi vardı
    if (etiket !== null) etiketGoruldu = true;
    if (etiket === "ad") return true;
    if (etiket === "ciplak") {
      blok = -1; // etiketin kendisi ad sayılmaz
      return true;
    }
    if (blok === null) {
      if (!altta || yeniEtiketMi(cumle)) return false;
      const { metin, yalin } = gorevleriAyir(cumle);
      return (etiket === null || yalin > 0) && adlaBasliyorMu(metin); // «Ayşe Danışman» da addır, «Veri Sorumlusu» değildir
    }
    const karar = bloktaki(cumle);
    if (karar === "sinir") blok = null;
    return karar === "atilir";
  };
  // Görünmeyen imler (yumuşak tire, sıfır genişlik) silinir: sözün içinde durup etiketi saklarlar. Harf ile ayrı yazılmış noktası (`i̇`) birleştirilir: küçük harfe çevrilen cümlenin boyu değişmez, bulunan yer iki yazımda da aynıdır.
  for (const satir of htmlMetne(bosSatirlariImle(okunan)).replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, "").normalize("NFC").replace(/i\u0307/g, "i").split("\n")) {
    if (satir.trim() === "" || satir.trim() === BOS_SATIR) {
      if (blok !== null && blok > 0) blok = null;
      continue;
    }
    const verilen: string[] = [];
    for (const cumle of cumleler(satir)) {
      if (!atilirMi(cumle.trim())) {
        verilen.push(cumle);
        continue;
      }
      atilan++;
      if (blok !== null) blok++;
    }
    if (verilen.length > 0) kalan.push(verilen.join("").trimEnd());
  }
  const metin = gizle(kalan.join("\n")).trim();
  if (atilan === 0 && !kesildi) return metin || "Sayfada açıklama yazmıyor.";
  return metin === "" ? "Açıklama kişi bilgisi taşıyabildiği için verilmedi; resmî sayfaya bakın." : `${metin}\nAçıklamanın ${kesildi ? "kalanı" : `${atilan} cümlesi`} kişi bilgisi taşıyabildiği için verilmedi; resmî sayfaya bakın.`;
}
