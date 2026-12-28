// Anayasa Mahkemesi kararının iptal ettiği kurallar (tasarım 2026-12-27 proje aboneliği §6.3): hangi düzenlemenin hangi maddesi. Saf ve eşzamanlıdır.
//
// Yol
//   1. HÜKÜM bölümü: numaralı `VI. HÜKÜM` (eskiden `V- SONUÇ`) başlığından «karar verildi»ye kadar. Başvuru gerekçesi, atıf yapılan eski kararlar, başvuran mahkemenin kendi hükmü ve karşı oylar dışarıda kalır.
//   2. Tırnak içi örtülür (uzunluk korunur): iptal edilen ibarenin metnindeki madde numarası kuralın yeri değildir.
//   3. Bentler (`A.` → `1.` → `a.`) bir ağaçtır: alt bent, üstünde yazan düzenlemeyi ve maddeyi devralır; kardeş bent ötekinin maddesini almaz.
//   4. Her sonuç sözü (İPTALİNE, REDDİNE, YER OLMADIĞINA …) önündeki parçayı kapatır. Yalnız mahkemenin kendi «İPTALİNE» sözü iptaldir; `iptaline ilişkin talebin REDDİNE` değildir.
//   5. Parçada anılan her madde aynı işi görmez: `7035 sayılı Kanun’un 41. maddesiyle değiştirilen` değiştireni, `… 43. maddesi gereğince` dayanağı, `… 86. maddesi yönünden` iptalin sınırını söyler. Bunlar atılır, kalan
//      kuralın yeridir.
//
// Bilinmeyen sessiz kalmaz. `iptaller`de:
//   - `maddeler: null`, `butunuyle: false`: düzenleme belli, madde anlaşılamadı (ya da iptal edilen bir cetvel);
//   - `adres`, `ad` ve `maddeler` birlikte null: iptal var ama hangi düzenleme olduğu okunamadı, ya da metin kararın sonucunu göstermiyor (hükümden önce ya da hükmün ortasında bitiyor).
// Değişmez kural: `iptaller` yalnız hükümde BİLİNEN bir sonuç (ret, yer olmadığı, ilk inceleme …) okunduysa, tanınmayan sonuç sözü yoksa VE bütün metinde mahkemenin hükmü olabilecek bir «İPTALİNE» geçmiyorsa boştur
// (`iptalYok`). Okuyucu bunu kendi çıktısına güvenerek değil, «İPTALİNE»leri tırnak ve bent çözümünden bağımsız sayarak denetler (`iptalSozu`); kuşkuda üçü birden null olan kayıt eklenir. Karşı oydaki ya da aktarılan
// karardaki söz ayırt edilmeye çalışılmaz: yanlış alarm, kaçan iptalden ucuzdur. Metnin kesik olduğunu bilen çağıran `tam: false` verir.
//
// Süre: metin dış kaynaktan gelir. Her nicelik sınırlıdır, geçişler doğrusaldır (testi var).

import { maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import { trBuyuk } from "../turkce";
import { type Anma, anmalariBul, duzle, EK, ekHali, type Hal, HARF, kucult } from "./dayanak";
import { ALINTI_AZAMI, type Etkilenen } from "./tipler";

// --- metin ------------------------------------------------------------------------------------------------------------------

/** PDF'te her sayfanın başında ve sonunda yinelenen satır: hükmün ortasına girebilir. */
const SAYFA_SATIRI = /^(?:(?:(?:esas|karar)\ssayısı\s?:\s?\d{4}\/\d{1,5}\s?){1,2}|\d{1,3}|[-–]\s?\d{1,3}\s?[-–])$/u;
/** Aynı satırların satır sonu korunmamış hâli: `… 9. 12 Esas Sayısı : … Karar Sayısı : … maddesinin`. 1: sayfa numarası olabilecek sayı. */
const SAYFA_BASLIGI = /(\s\d{1,3})?\sEsas\sSayısı\s?:\s?\d{4}\/\d{1,5}\sKarar\sSayısı\s?:\s?\d{4}\/\d{1,5}(?=\s(\S{0,12}))/gu;
function sayfaSatirlariniAt(ham: string): string {
  // Numaranın ardı `sayılı` ya da `inci` diye sürüyorsa sayı sayfanın değil metnindir. Madde numarası noktalıdır (`9.`), noktasız sayı sayfanındır.
  const metin = ham.replace(SAYFA_BASLIGI, (_, sayi: string | undefined, ardi: string) => (sayi !== undefined && /^(?:sayılı|numaralı|[ıiuü]?nc[ıiuü])/u.test(ardi) ? sayi : ""));
  const satirlar = metin.split("\n");
  const kalan = satirlar.filter((s) => s.length > 60 || !SAYFA_SATIRI.test(kucult(s)));
  return kalan.length === satirlar.length && metin === ham ? ham : duzle(kalan.join("\n"));
}

/** Künye metnin en çok bu kadar başında aranır. */
const KUNYE_AZAMI = 20_000;
const ESAS_KARAR = /esas\ssayısı\s?:?\s?(\d{4}\/\d{1,5})[^\d]{1,60}?karar\ssayısı\s?:?\s?(\d{4}\/\d{1,5})(?:\s?\([^()\d]{1,60}\))?/u;

/** Karar türü metnin bu kadar başında, künyede ya da başlıkta yazar. */
const TUR_AZAMI = 3_000;
/** `Esas Sayısı : 2024/12 (Siyasi Parti Mali Denetimi)`. */
const PARTI_KUNYESI = /\([^()]{0,30}(?:siyas[iî]\sparti|parti\skapat|mal[iî]\sdenetim)/u;
/** Kendi satırında duran ya da büyük harfli başlık: `SİYASİ PARTİ KAPATMA DAVASI`, `I. MALİ DENETİMİN KONUSU`. */
const PARTI_BASLIGI = /(?:^|\n)(?:[ıivx]{1,5}\s?[.\-–—)]\s?)?(?:siyas[iî]\sparti\s(?:mal[iî]\sdenetim|kapatma)[^\n.]{0,30}|mal[iî]\sdenetimin\skonusu\s?:?)(?=\n|$)/u;
const PARTI_BUYUK_BASLIK = /(?<!\p{L})(?:S[İI]YAS[İÎI]\sPART[İI]\s(?:MAL[İÎI]\sDENET[İI]M|KAPATMA)|MAL[İÎI]\sDENET[İI]M[İI]N\sKONUSU)/u;
const NORM_DENETIMI = /iptal\sdavas[ıi]|iptal[iı]\sistenen|itiraz\syoluna\sbaşvuran|itirazın\skonusu/u;
/** Siyasi partinin mali denetimi ya da kapatılması: kanun iptal etmez, hükmündeki sözler de ret sözü değildir. Yalnız karar türü sözüne bakılır; hükümde ya da gerekçede partiden söz edilmesi yetmez. */
function partiKarariMi(metin: string, kunye: string | undefined): boolean {
  if (kunye !== undefined && PARTI_KUNYESI.test(kunye)) return true;
  const bas = metin.slice(0, TUR_AZAMI);
  const k = kucult(bas);
  return !NORM_DENETIMI.test(k) && (PARTI_BASLIGI.test(k) || PARTI_BUYUK_BASLIK.test(bas));
}

/** Tırnağın ardında bunlardan biri varsa tırnak kapanıştır, biçimi ne olursa olsun. */
const ALINTI_ADI = /\s?(?:ibare|cümle|tümce|sözcü|sözü|sözler|kelime|ifade|rakam|deyim|terim|bölüm|şeklinde|biçiminde)/uy;
const TIRNAK = /[“”„"«»]|(?<=[\s(])['‘’](?=\S)|['‘’](?=\s?(?:ibare|cümle|tümce|sözcü|sözü|sözler|kelime|ifade|rakam|deyim|terim|bölüm|şeklinde|biçiminde))/gu;
/** Alıntı mahkemenin sonuç sözünü ve HÜKÜM başlığını aşamaz: aşıyorsa kapanışı düşmüştür, örtülmez (iptal kaçırılmaz). */
const ALINTI_SINIRI = /[İI]PTAL[İIE]|REDD?[İI]NE|OY\s?(?:B[İI]RL[İI]|ÇOKLU)|(?:[\n]|[IVXL]\s?[.\-–—)]\s?)(?:HÜKÜM|SONUÇ)/gu;
const TEK_TIRNAK_AZAMI = 2_000;

/** Tırnak içlerini aynı uzunlukta `·` ile örter. */
function alintilariOrt(t: string): string {
  const k = kucult(t);
  const adli = (yer: number): boolean => ((ALINTI_ADI.lastIndex = yer), ALINTI_ADI.test(k));
  const sinirlar = ALINTI_SINIRI[Symbol.matchAll](t);
  let sinir = sinirlar.next();
  let sonSinir = -1;
  /** Açık çift tırnaklar. Kapanış en içtekini kapatır: kapanışı düşmüş bir tırnak sonrakileri yutmaz. */
  let acik: number[] = [];
  let tekAcilis = -1;
  const ortuler: [bas: number, son: number][] = [];
  const ort = (bas: number, son: number): void => {
    while (ortuler.length > 0 && ortuler.at(-1)![0] >= bas) ortuler.pop(); // iç içe tırnağın içteki parçası
    ortuler.push([Math.max(bas, ortuler.at(-1)?.[1] ?? 0), son]);
  };
  for (const m of t.matchAll(TIRNAK)) {
    const i = m.index;
    while (!sinir.done && sinir.value.index < i) {
      sonSinir = sinir.value.index;
      sinir = sinirlar.next();
    }
    const c = m[0];
    const adi = adli(i + 1);
    if (/['‘’]/.test(c)) {
      if (tekAcilis >= 0 && (sonSinir > tekAcilis || i - tekAcilis > TEK_TIRNAK_AZAMI)) tekAcilis = -1;
      if (!adi) tekAcilis = tekAcilis < 0 ? i : tekAcilis;
      else if (tekAcilis >= 0) {
        ort(tekAcilis + 1, i);
        tekAcilis = -1;
      }
      continue;
    }
    if (acik.length > 0 && sonSinir > acik.at(-1)!) acik = [];
    const once = i === 0 ? " " : t[i - 1]!;
    const sonra = t[i + 1] ?? " ";
    const acarBicim = /[\s(]/.test(once) && /\S/.test(sonra);
    // Biçim (“ ”) yalnız ipucudur: kaynak bazen aynı işareti iki uçta da kullanır.
    const kapanir = adi || (c === "“" || c === "„" || c === "«" ? /\S/.test(once) && /[\s,;)]/.test(sonra) : !acarBicim && (c !== '"' || acik.length > 0));
    if (!kapanir) {
      if (c === '"' && acik.length > 0 && t[acik.at(-1)!] === '"') acik.pop();
      acik.push(i);
    } else if (acik.length > 0 && acik.at(-1)! > sonSinir) ort(acik.pop()! + 1, i);
  }
  let sonuc = "";
  let yer = 0;
  for (const [bas, son] of ortuler) {
    sonuc += t.slice(yer, bas) + "·".repeat(son - bas);
    yer = son;
  }
  return sonuc + t.slice(yer);
}

// --- hüküm bölümü -----------------------------------------------------------------------------------------------------------

/** Başlık adayı. 1: numara, 2: söz. Ardı `BASLIK_SATIRI` ve `BASLIK_ARDI` ile sınanır. */
const BASLIK = /(?:^|\s)(?:([IVXL]{1,6}|\d{1,2})\s?[.\-–—)]{1,2}\s?)?(H\s?Ü\s?K\s?Ü\s?M|Hüküm|S\s?O\s?N\s?U\s?Ç|Sonuç)(?:\sVE\s(?:HÜKÜM|SONUÇ))?(?=[\s:.\-–—]|$)/gu;
/** Başlık satırı burada bitiyor: `V. HÜKÜM`, `V. HÜKÜM.`, `SONUÇ:`. */
const BASLIK_SATIRI = /^\s?[.:\-–—]?(?:\n|$)/;
/** Hüküm aynı satırda büyük harfle ya da sayıyla başlıyor. `8. Sonuç olarak, kural …` ve `12. Hüküm, …` karşı oyun ya da gerekçenin cümlesidir. */
const BASLIK_ARDI = /^\s?[.:\-–—]?\s(?!(?:VE\s)?(?:İSTEM|TALEP|İstem|Talep))[\p{Lu}\d“"(…]/u;
/** 1: «verilmiştir»: ara karar ya da anlatılan karar. */
const KAPANIS = new RegExp(`karar\\s?ver[iı]l(?:d[iı]|(miştir))(?![${HARF}])`, "gu");
const TARIH = String.raw`(\d{1,2})\s?[./]\s?(\d{1,2})\s?[./]\s?(\d{4})`;
/** Mahkemenin kapanışı tarihlidir: `16/7/2026 tarihinde OYBİRLİĞİYLE karar verildi`. */
const KAPANIS_TARIHI = new RegExp(`${TARIH}\\s(?:tarihinde|gününde|günü)[^.;]{0,120}$`, "u");
const KUNYE_TARIHI = new RegExp(`karar\\s(?:tarihi|günü)\\s?:?\\s?${TARIH}`, "u");
const IMZA = /\s(?:Başkan(?:\s?vekili)?|Üye)\s(?=\p{Lu})/gu;
/** İmza satırı: «karar verildi»si okunamayan hükmün sonu. Oylamada anılan üye satırı değildir (`Üye Can DENEME’nin karşıoyu`). */
const IMZA_SATIRI = /\n(?:Başkan(?:\s?vekili)?|Üye)(?=\n|\s\p{Lu}[^\n’'‘,]{2,40}(?:\n|$))/gu;
/** `karar verildi. B. …`: kapanıştan hemen sonra gelen bent imi. 1: harf ya da sayı. */
const DEVAM = /^\S{5}\s?\S{7}[.;,]?\s(\p{Lu}|\d{1,3})\s?[.)\-–—]\s/u;
const TEK_IM = /(?<!\S)(\p{Lu}|\d{1,3})\s?[.)\-–—](?=\s)/gu;
/** `B` → `A`; `D` → `Ç`, `C`; `3` → `2`; listenin ilk imiyse boş. */
function oncekiImler(im: string): string[] {
  if (/^\d/.test(im)) return Number(im) > 1 ? [String(Number(im) - 1)] : [];
  const sira = ALFABE.indexOf(im);
  return sira < 1 ? [] : [ALFABE[sira - 1]!, ...(sira > 1 && ATLANABILIR.test(ALFABE[sira - 1]!) ? [ALFABE[sira - 2]!] : [])];
}
/** Tarihsiz «karar verildi»nin ardında, bu uzaklıkta (arada imza ve karşı oy yoksa) tarihli kapanış aranır. */
const KAPANIS_ARASI = 4_000;

const SERH_SOZLERI: ReadonlySet<string> = new Set(
  "karşı karşıoy karşıoylar oy oyu farklı değişik ek ayrışık ayrı kısmi kısmî azlık muhalefet gerekçe gerekçesi gerekçeler gerekçeleri görüş görüşü yazısı şerh şerhi metni düşünce düşüncesi ve ile".split(" "),
);
/**
 * Karşı oy, farklı gerekçe başlığı mı? Başlık satırın bütünüdür ve sözleri büyük harfle başlar: `Karşı Oy`, `FARKLI GEREKÇE VE KARŞIOY GEREKÇESİ`, `KARŞIOY GEREKÇESİ (107. madde yönünden)`. Hükümde satır başına düşen
 * `KARŞIOYU VE OYÇOKLUĞUYLA` ya da `farklı gerekçesi ve` başlık değildir.
 */
function serhBasligiMi(satir: string): boolean {
  if (satir.length > 120) return false;
  const sozler = satir
    .replace(/^[^\p{L}]{0,8}/u, "")
    .replace(/(?:\s?\([^()]{0,90}\)|\s\d{1,2}|\s?[:.*])$/u, "")
    .split(/[\s/]+/);
  if (!sozler.every((x) => SERH_SOZLERI.has(kucult(x)) && (/^\p{Lu}/u.test(x) || x === "ve" || x === "ile"))) return false;
  const k = kucult(sozler.join(" "));
  return /karşı\s?(?:oy|görüş|düşünce)|muhalefet|azlık|gerekçe/u.test(k) && !/\s(?:ve|ile)$/u.test(k);
}
function serhYerleri(o: string): number[] {
  const sonuc: number[] = [];
  for (let bas = 0; bas <= o.length; ) {
    const son = o.indexOf("\n", bas) < 0 ? o.length : o.indexOf("\n", bas);
    if (son - bas >= 5 && serhBasligiMi(o.slice(bas, Math.min(son, bas + 121)))) sonuc.push(bas);
    bas = son + 1;
  }
  return sonuc;
}

/** `baslikli`: hüküm başlığı bulundu; değilse aralık bütün karardır. `kapandi`: hüküm «karar verildi» ya da imzayla bitiyor. */
type Bolum = { bas: number; son: number; baslikli: boolean; kapandi: boolean };

const yerler = (kalip: RegExp, metin: string): number[] => Array.from(metin.matchAll(kalip), (m) => m.index);
/** Sıralı dizide `x`ten küçük olmayan ilk öğe; yoksa `undefined`. */
function sonraki(dizi: readonly number[], x: number): number | undefined {
  let a = 0;
  let b = dizi.length;
  while (a < b) {
    const o = (a + b) >> 1;
    if (dizi[o]! < x) a = o + 1;
    else b = o;
  }
  return dizi[a];
}
const gunYaz = (m: RegExpExecArray | null): string | null => (m === null ? null : `${Number(m[1])}/${Number(m[2])}/${m[3]}`);

function hukumBolumu(o: string, k: string): Bolum {
  const kapanislar = yerler(KAPANIS, k);
  const kararGunu = gunYaz(KUNYE_TARIHI.exec(k.slice(0, KUNYE_AZAMI)));
  /** Tarihli kapanışlar ve günleri; kararın kendi günü başka hiçbir bölümü kapatmaz. */
  const gunler = new Map<number, string>();
  for (const c of kapanislar) {
    const gun = k.startsWith("miştir", c + "karar veril".length) ? null : gunYaz(KAPANIS_TARIHI.exec(k.slice(Math.max(0, c - 160), c)));
    if (gun !== null) gunler.set(c, gun);
  }
  const tarihliler = [...gunler.keys()];
  const imzalar = yerler(IMZA, o);
  const serhler = serhYerleri(o);
  const imzaSatirlari = yerler(IMZA_SATIRI, o);
  const kendiGunu = (c: number | undefined): boolean => c !== undefined && kararGunu !== null && gunler.get(c) === kararGunu;

  const devamImi = (c: number): string | undefined => DEVAM.exec(o.slice(c, c + 40))?.[1];
  let imYerleri: Map<string, number[]> | undefined;
  /** `im`, `[bas, son)` içinde bent imi olarak geçiyor mu? */
  const imVar = (im: string, bas: number, son: number): boolean => {
    if (imYerleri === undefined) {
      imYerleri = new Map();
      for (const m of o.matchAll(TEK_IM)) {
        const yerleri = imYerleri.get(m[1]!);
        if (yerleri === undefined) imYerleri.set(m[1]!, [m.index]);
        else yerleri.push(m.index);
      }
    }
    return (sonraki(imYerleri.get(im) ?? [], bas) ?? son) < son;
  };
  /** `A. … karar verildi. B. … karar verildi.`: hükmün her bendi ayrı kapanabilir. `c` kapanışının ardında sıradaki bent geliyorsa onun kapanışı (sonuncusu), değilse `c`. */
  const surenKapanis = new Map<number, number>();
  const surdur = (bas: number, c: number): number => {
    let im = devamImi(c);
    if (im === undefined || !oncekiImler(im).some((x) => imVar(x, bas, c))) return c;
    const yol: number[] = [];
    let son = surenKapanis.get(c);
    while (son === undefined) {
      yol.push(c);
      const kapanis = sonraki(kapanislar, c + 1);
      if (kapanis === undefined || (sonraki(serhler, c) ?? o.length) < kapanis || (sonraki(imzaSatirlari, c) ?? o.length) < kapanis) son = c;
      else {
        const siradaki = devamImi(kapanis);
        if (siradaki === undefined || !oncekiImler(siradaki).includes(im!)) son = kapanis;
        else {
          im = siradaki;
          c = kapanis;
          son = surenKapanis.get(c);
        }
      }
    }
    for (const x of yol) surenKapanis.set(x, son);
    return son;
  };

  const bitir = (bas: number): Bolum & { puan: number } => {
    const serh = sonraki(serhler, bas) ?? o.length;
    const ilk = sonraki(kapanislar, bas);
    const tarihli = sonraki(tarihliler, bas);
    if (tarihli !== undefined && tarihli < serh) {
      const son = surdur(bas, tarihli);
      if (kendiGunu(tarihli) || kendiGunu(son)) return { bas, son, baslikli: true, kapandi: true, puan: 22 };
      if (tarihli === ilk && son !== tarihli) return { bas, son, baslikli: true, kapandi: true, puan: 6 };
    } else if (kendiGunu(tarihli)) return { bas, son: tarihli!, baslikli: true, kapandi: true, puan: 22 };
    if (ilk === undefined || serh < ilk) {
      const imza = Math.min(sonraki(imzaSatirlari, bas) ?? o.length, serh);
      return { bas, son: imza, baslikli: true, kapandi: imza < o.length, puan: imza < o.length ? 2 : 0 };
    }
    const bagli = tarihli !== undefined && (tarihli === ilk || (tarihli - ilk <= KAPANIS_ARASI && (sonraki(imzalar, ilk) ?? o.length) > tarihli && serh > tarihli));
    return { bas, son: bagli ? tarihli : ilk, baslikli: true, kapandi: true, puan: bagli ? 6 : 2 };
  };

  // Sıra: kararın kendi gününde kapanan bölüm (22), numaralı `VI. HÜKÜM` (9), tarihli kapanış (6), kapanmış bölüm (2), numara (1); eşitlikte son yazılan. Başvuran mahkemenin aktarılan `HÜKÜM:` bölümü
  // numarasızdır ve başka gün taşır, karşı oyun `V. SONUÇ`u kapanmaz.
  let secilen: (Bolum & { puan: number }) | null = null;
  for (const m of o.matchAll(BASLIK)) {
    const numarali = m[1] !== undefined;
    const bas = m.index + m[0].length;
    const satirda = (m.index === 0 && !/^\s/.test(m[0])) || m[0].startsWith("\n");
    const ardi = o.slice(bas, bas + 12);
    // Kendi satırında duran başlığın altındaki hüküm küçük harfle başlayabilir (`V. HÜKÜM\nanılan nedenlerle`).
    const satirBitti = BASLIK_SATIRI.test(ardi) && (satirda || !/^\s?[.:\-–—]?\n\p{Ll}/u.test(ardi));
    if (!satirBitti && !BASLIK_ARDI.test(ardi)) continue;
    const ayri = satirBitti || /^\s?:/.test(ardi);
    if ((!numarali && !(satirda && ayri)) || (/\p{Ll}/u.test(m[2]!) && !ayri)) continue;
    const bolum = bitir(bas);
    if (numarali) bolum.puan += /^H\P{Ll}+$/u.test(m[2]!) ? 9 : 1;
    if (bolum.puan > 0 && (secilen === null || bolum.puan >= secilen.puan)) secilen = bolum;
  }
  if (secilen !== null) return secilen;

  // Başlıksız: kararın kendi gününde ya da imzayla kapanan yer, yoksa bütün metin.
  const kapanis = tarihliler.find(kendiGunu) ?? kapanislar.find((c) => (sonraki(imzalar, c) ?? Infinity) - c <= 400);
  return { bas: 0, son: kapanis ?? o.length, baslikli: false, kapandi: kapanis !== undefined };
}

// --- düzenleme ve madde -------------------------------------------------------------------------------------------------------

/** Etkilenen düzenleme; numarası okunamayanın adresi yoktur. */
type Hedef = { adres: string | null; ad: string | null };
/** `zayif`: `24. maddesiyle;` girişi. Altındaki bent değişen düzenlemeyi yazıyorsa kural oradadır, yazmıyorsa bu maddedir. */
type Kural = { hedef: Hedef | null; maddeler: string[] | null; butunuyle: boolean; zayif?: boolean };
/** Bir bendin altındakilere bıraktığı: son anılan düzenleme ve (yazılmışsa) kuralın yeri. */
type Durum = { kanun: Hedef | null; /** `7326 sayılı Kanun’un;`: altındaki listenin düzenlemesi. */ kok: Hedef | null; kurallar: Kural[]; /** Girişte yer yazıyor ama madde okunamadı (`5. m@ddesinin (1) numaralı fıkrasının;`). */ okunamadi?: boolean; /** Madde üst bentten değil, aynı bentte sonucu yazılmış sınırsız bir parçadan geliyor: `4. maddesinin REDDİNE, …`. */ parcadan?: boolean; /** Sınırın daralttığı kuralların daralmadan önceki hâli (bkz. `daralt`): aynı bentteki sonraki hüküm öbür maddeyi anlatabilir. Yalnız «aykırı olduğuna»dan sonra taşınır, ardından aynı hükmün «İPTALİNE»si gelebilir. */ genis?: Kural[]; /** Parçadaki yerin konu mu sınır mı olduğu anlaşılmadı: `madde` kanunu belli, `kanun` o da belli değil (kayıt yazılır, kanun yazılmaz). */ kusku?: "madde" | "kanun" };
const maddeliMi = ({ kurallar }: Durum): boolean => kurallar.some((x) => x.maddeler !== null && x.zayif !== true);
const BOS: Durum = { kanun: null, kok: null, kurallar: [] };

type Belirtec =
  | { tur: "kanun"; hedef: Hedef | null; /** Numarasız «Kanun’un»: yeni düzenleme değil, süren düzenleme. */ ayni: boolean; hal: Hal; bas: number; son: number }
  | { tur: "madde"; nolar: string[]; /** İlk numaranın yeri: `3. ve 4. maddeleri`. */ ilk: number; hal: Hal; bas: number; son: number }
  | { tur: "birim"; hal: Hal; bas: number; son: number }
  | { tur: "anayasa" | "aykiri" | "sifat" | "butun" | "ek"; bas: number; son: number };

const BELIRTEC = new RegExp(
  [
    `(?<![${HARF}])(?:(?<onEk>ek\\sgeçici|geçici|ek|mükerrer|muvakkat)\\s)?madde\\s(?<ardSayi>\\d{1,4})(?!\\d|\\s?[/.]\\s?\\d|\\s?\\.|\\s(?:sayılı|numaralı))(?:\\s?/\\s?(?<ardHarf>[a-zçğıöşü]{1,3})(?![${HARF}]))?(?:\\s?’\\s?(?<ardEk>${EK})(?![${HARF}]))?`,
    `(?:(?<![${HARF}])(?<onek>ek\\sgeçici|geçici|ek|mükerrer|muvakkat)\\s)?(?<![\\d/]|\\d[.,])(?<sayi>\\d{1,4})(?!\\d)(?:\\s?/\\s?(?:(?<harf>[a-zçğıöşü]{1,3})(?![${HARF}])|\\d{1,3}(?!\\d)))?(?:\\s?\\.|\\s?’?\\s?[ıiuü]?nc[ıiuü](?![${HARF}]))?`,
    `(?<![${HARF}])(?<madde>madde[${HARF}]{0,16})`,
    `(?<![${HARF}])(?<birim>(?:fıkra|ben[dt]|cümle|tümce|paragraf)[${HARF}]{0,16})`,
    `(?<![${HARF}])(?<anayasa>anayasa(?:sı)?\\s?’?\\s?n[ıi]n)(?![${HARF}])`,
    `(?<![${HARF}])(?<ictuzuk>içtüzü(?:ğü|k))(?:\\s?’)?\\s?(?<ictuzukEki>${EK})(?![${HARF}])`,
    `(?<![${HARF}])(?<kanun>kanunu?|yasa(?:sı)?|kararname(?:si)?|khk|cbk)(?:\\s?’\\s?)?(?<kanunEki>${EK})(?![${HARF}])`,
    `(?<aykiri>aykırı)`,
    `(?<![${HARF}])(?<sifat>değiştiril|değişik|eklen|düzenlen|getirilen|ilave\\sedil|ihdas|kaldırıl|çıkarıl|ilga|mülga|konulan|teselsül)[${HARF}]{0,12}`,
    `(?<![${HARF}])(?<butun>(?:tümü|tamamı|bütünü)n[ıü]n|tümüyle|bütünüyle)(?![${HARF}])`,
    `(?<![${HARF}])(?<ek>ekli|cetvel|liste|tarife)[${HARF}]{0,10}`,
  ].join("|"),
  "gu",
);

/** `maddesinin` → in, `fıkrasına` → e, `bendiyle` → le. */
function sozHali(s: string): Hal {
  if (/^(?:madde|fıkra|cümle|tümce|ben[dt]|paragraf)(?:l[ea]r)?$/u.test(s)) return "yalin";
  if (/[ıiuü]n$/u.test(s)) return "in";
  if (/[dt][ea]n$/u.test(s)) return "den";
  if (/[dt][ea](?:ki)?$/u.test(s)) return "de";
  if (/l[ea]$/u.test(s)) return "le";
  return /[ea]$/u.test(s) ? "e" : "yalin";
}

const SAYMA = /^(?:\s?,\s?(?:ve\s)?|\s(?:ve|veya|ile)\s)$/u;
const ARALIK = /^(?:\sil[aâ]\s|\s?[-–]\s?)$/u;
const ARALIK_AZAMI = 300;
/** `1 ila 300. maddeler` açılımlarının bir karardaki toplam üst sınırı; aşılırsa yalnız uçlar yazılır. */
const ACILIM_AZAMI = 5_000;

/** Kararın bütününden bilinenler ve okurken biriken. */
type Ortam = {
  /** Metin, küçük harflisi; tırnak içi örtülü metin, küçük harflisi. Dördü aynı uzunluktadır. */
  t: string;
  tk: string;
  o: string;
  k: string;
  anmalar: Anma[];
  adlar: Map<string, string>;
  adresler: Map<string, Hedef>;
  /** Bölümde son anılan düzenleme: `B. Kanun’un 5. maddesinin`. */
  sonKanun: Hedef | null;
  /** Açık bent yok. */
  imsiz: boolean;
  acilim: number;
};

const anmaHedefi = ({ duzenleme: { tur, no, ad } }: Anma, adlar: ReadonlyMap<string, string>): Hedef => {
  const adres = `tr://${tur}/${no}`;
  return { adres, ad: ad ?? adlar.get(adres) ?? null };
};

/** Numarasız anılan özel ad (`Ceza Muhakemesi Kanunu’nun`): `son` adın sonudur. Ad yoksa null («Kanun’un»). */
function adiyla({ t, adresler }: Ortam, enAz: number, son: number): Hedef | null {
  const sozler = t.slice(Math.max(enAz, son - 200), son).split(/\s/);
  let i = sozler.length - 1;
  while (i > 0 && /^(?:\p{Lu}[\p{L}]*|ve|ile)$/u.test(sozler[i - 1]!)) i--;
  while (/^(?:ve|ile)$/.test(sozler[i] ?? "")) i++;
  if (sozler.length - i < 2) return null;
  for (let j = i; j < sozler.length - 1; j++) {
    const bilinen = adresler.get(kucult(sozler.slice(j).join(" ")));
    if (bilinen !== undefined) return bilinen;
  }
  return { adres: null, ad: sozler.slice(i).join(" ") };
}

function belirtecler(ortam: Ortam, bas: number, son: number): Belirtec[] {
  const { o, k, anmalar } = ortam;
  const p = k.slice(bas, son);
  const sonuc: Belirtec[] = [];
  let a = 0;
  let b = anmalar.length;
  while (a < b) {
    const orta = (a + b) >> 1;
    if (anmalar[orta]!.bas < bas) a = orta + 1;
    else b = orta;
  }
  let liste: { onek: string; no: string; sayi: number; duz: boolean }[] = [];
  let listeBasi = 0;
  let listeSonu = -1;
  const anmaEkle = (x: Anma): void => {
    sonuc.push({ tur: "kanun", hedef: anmaHedefi(x, ortam.adlar), ayni: false, hal: x.hal, bas: x.bas - bas, son: x.son - bas });
    BELIRTEC.lastIndex = x.son - bas;
    a++;
  };
  BELIRTEC.lastIndex = 0;
  for (;;) {
    const m = BELIRTEC.exec(p);
    const sira = m === null ? p.length : m.index;
    if (a < anmalar.length && anmalar[a]!.bas - bas <= sira && anmalar[a]!.bas < son) {
      anmaEkle(anmalar[a]!);
      continue;
    }
    if (m === null) break;
    const g = m.groups!;
    const yer = { bas: m.index, son: m.index + m[0].length };
    if (g["sayi"] !== undefined) {
      const ara = liste.length > 0 && m.index - listeSonu <= 8 ? p.slice(listeSonu, m.index) : "?";
      const onceki = liste.at(-1);
      const aralik = ARALIK.test(ara);
      if (!aralik && !SAYMA.test(ara)) liste = [];
      const bagli = liste.length > 0;
      if (!bagli) listeBasi = yer.bas;
      const onek = (g["onek"] ?? (bagli ? onceki!.onek : "")).replace(/\s/g, " ");
      const cozulen = maddeNoCoz(`${onek} ${g["sayi"]}${g["harf"] === undefined ? "" : `/${trBuyuk(o.slice(bas + yer.bas, bas + yer.son).match(/\/\s?(\p{L}+)/u)?.[1] ?? g["harf"])}`}`);
      listeSonu = yer.son;
      if (cozulen === null) {
        liste = [];
        continue;
      }
      const sayi = Number(cozulen.sayi);
      const duz = cozulen.harf === "";
      if (aralik && bagli && duz && onceki!.duz && onceki!.onek === onek && sayi - onceki!.sayi <= ARALIK_AZAMI && ortam.acilim + sayi - onceki!.sayi <= ACILIM_AZAMI)
        for (let n = onceki!.sayi + 1; n < sayi; n++, ortam.acilim++) liste.push({ onek, no: maddeNoYaz({ onek: cozulen.onek, sayi: String(n), harf: "" }), sayi: n, duz });
      liste.push({ onek, no: maddeNoYaz(cozulen), sayi, duz });
      continue;
    }
    if (g["ardSayi"] !== undefined) {
      const cozulen = maddeNoCoz(`${(g["onEk"] ?? "").replace(/\s/g, " ")} ${g["ardSayi"]}${g["ardHarf"] === undefined ? "" : `/${g["ardHarf"]}`}`);
      if (cozulen !== null) sonuc.push({ tur: "madde", nolar: [maddeNoYaz(cozulen)], ilk: yer.bas, hal: ekHali(g["ardEk"] ?? ""), ...yer });
      liste = [];
      continue;
    }
    const ile = (hal: Hal): Hal => (hal === "yalin" && /^\sile\s/.test(p.slice(yer.son, yer.son + 5)) ? "le" : hal);
    if (g["madde"] !== undefined) {
      // `5 maddesi` rakamsız olabilir (`anılan maddenin`): yer söylemez, yazılmaz.
      if (liste.length > 0 && m.index - listeSonu <= 1) sonuc.push({ tur: "madde", nolar: liste.map((x) => x.no), ilk: listeBasi, hal: ile(sozHali(g["madde"])), ...yer });
      liste = [];
    } else if (g["birim"] !== undefined) sonuc.push({ tur: "birim", hal: ile(sozHali(g["birim"])), ...yer });
    else if (g["anayasa"] !== undefined) sonuc.push({ tur: "anayasa", ...yer });
    else if (g["ictuzuk"] !== undefined) {
      const mahkeme = /mahkemesi\s$/u.test(p.slice(Math.max(0, m.index - 12), m.index));
      sonuc.push({ tur: "kanun", hedef: { adres: null, ad: `${mahkeme ? "Anayasa Mahkemesi" : "Türkiye Büyük Millet Meclisi"} İçtüzüğü` }, ayni: false, hal: ekHali(g["ictuzukEki"]!), ...yer });
    } else if (g["kanun"] !== undefined) {
      if (!/\p{Lu}/u.test(o[bas + m.index]!)) continue; // «kanunun» cins addır
      const ozel = /^(?:kanunu|yasası)$/u.test(g["kanun"]) ? adiyla(ortam, bas, bas + m.index + g["kanun"].length) : null;
      sonuc.push({ tur: "kanun", hedef: ozel, ayni: ozel === null, hal: ekHali(g["kanunEki"]!), ...yer });
    } else {
      const tur = g["aykiri"] !== undefined ? "aykiri" : g["sifat"] !== undefined ? "sifat" : g["butun"] !== undefined ? "butun" : "ek";
      sonuc.push({ tur, ...yer });
    }
  }
  return sonuc;
}

// --- iptalin sınırı -------------------------------------------------------------------------------------------------------------

/** Sınır tamlamasını bitiren söz. `şekil yönünden`, `konu bakımından yetki yönünden` denetimin ölçütüdür, sınır değil. */
const SINIR_SOZU = /(?<!(?:şekil|konu|yetki|esas|içerik|usul)\s)(?<![a-zçğıöşü])(?:(?:yönünden|bakımından|açısından|kapsamında|bağlamında|için)(?![a-zçğıöşü])|(?<=l[ea]\s)sınırlı\s(?:olarak|olmak|kalmak))/gu;
/** Kuralın yerini ya da parçasını söyleyen adlar, büyükten küçüğe; sırası olmayan her düzeyde bulunur. */
const YER_SOZU = new RegExp(`(?<![${HARF}])(?:(?<s5>madde)|(?<s4>fıkra)|(?<s2>alt\\sben[dt])|(?<s3>ben[dt])|(?<s1>cümle|tümce)|(?<s0>ibare|sözcü|kelime|ifade|rakam)|paragraf|hüküm|hükm|kural|kısım|kısm|bölüm|düzenleme|liste|cetvel|tarife)[${HARF}]{0,16}`, "gu");
const BAGLAC = /,|\s(?:ve|veya|ya\sda|ile)(?=\s)/gu;
/** İlgi hâli (`satırının`), ekinin bir harfi bozuk olanı da (`cbaresinib`, `cbaresinrn`). */
const ILGI = /[ıiuü]n(?:[ıiuü][a-zçğıöşü]|[a-zçğıöşü]n)?$/u;
/** Öyle biten ama ilgi hâli olmayan: ortaç (`yasaklılığı bulunan`, `hakkında tedbir alınan`) ve yalın ad (`kadın`). */
const ILGI_DEGIL = new RegExp(`[ıiuü]n[ea]n$|(?<![${HARF}])(?:kadın|yayın|basın|yakın|altın|yığın|salgın|baskın|yangın|yaygın|aydın|metin|gelin|zengin|etkin|yetkin|yetişkin|kesin|derin|yemin|zemin|tahmin|ürün|bütün|gün|uygun|yoğun|olgun|sorun|uzun|sürgün|tütün|için)$`, "u");
const ilgiMi = (s: string): boolean => ILGI.test(s) && !ILGI_DEGIL.test(s);
/** İyelik eki almış söz (`işlenmesi`, `failleriyle`, `işlendiği`): önündeki ilgi hâlini yönetebilir. */
const IYELIK = new RegExp(`(?<![${HARF}])(?!tabi(?![${HARF}]))[${HARF}]*[ıiuü](?:n[ıiuü]n|n?[dt][ea]n?|n[ea]|yl[ea])?(?![${HARF}])`, "u");
/** İptal edilemeyen şeyin ilgi hâli (`suçların`, `kişilerin`, `mağdurlarının`): konu olamaz. Listede olmayan ad konu sayılabilir, o zaman kanun yazılmaz. */
const KURAL_OLAMAZ = /^(?:suç|fiil|eylem|kişi|kimse|görevli|memur|personel|işçi|fail|mağdur|sanık|şüpheli|hükümlü|tutuklu)(?:l[ea]r)?(?:s?[ıiuü])?n?[ıiuü]n$/u;
/**
 * Son yerden sınır sözüne kadarki `ara`da ilgi hâli açıkta mı? `sürenin tutuklular yönünden`: süre konudur. `suçların işlenmesi yönünden`, `suçların kasten işlenmesi yönünden`: ilgi hâlinin adı var, sınırdır.
 * `görevine` gibi yönelme hâli ve sondaki `görevlileri` ad sayılmaz: tamlama oldukları belli değildir. Suç ve kişi iptal edilemeyeceğinden sondaki iyelikli ad onları yönetir: `suçların kovuşturma evresi`.
 */
function ilgisiAcik(ara: string): boolean {
  const sozler = ara.trim().split(/\s+/);
  const n = sozler.findLastIndex(ilgiMi);
  if (n < 0 || n === sozler.length - 1 || (IYELIK.test(sozler[n + 1]!) && !/n[ea]$/u.test(sozler[n + 1]!))) return false;
  return !/(?:m[ae]s[ıi]|h[aâ]l[ıi]|h[aâ]ller|durumu)$/u.test(sozler.at(-1)!) && !(KURAL_OLAMAZ.test(sozler[n]!) && IYELIK.test(sozler.at(-1)!));
}
/**
 * Bir yerden sonraki yere kadarki `ara` ikisini bağlıyor mu? Bağlaçtan önceki ya da sonraki yere bitişik sözcük ilgi hâlindeyse arada adı tanınmayan konu vardır: `bendinde yer alan “…” cbaresinin, Anayasa’nın`.
 * Değilse ikisi de sınırdır: `53. maddesinde sayılan suçlar ile 5271 sayılı`.
 * Bağlaçlı arada ilgi hâli tek başına yetmez: `53. maddesinde öngörülen sürenin, 5271 sayılı` konu, `53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi yönünden` sınırdır. Kuralın sözü
 * («yer alan», tırnak) yoksa «kuşku» döner. Bağlaçtan sonra ilgi hâli geliyorsa bağlaç konunun kendi içindedir: `5. maddesinde öngörülen süre ve şartların 5271 sayılı`.
 */
function bagliMi(ara: string, hal: Hal): boolean | "kusku" {
  const metin = tarihsiz(ara);
  const baglac = [...metin.matchAll(BAGLAC)].at(-1);
  const ardi = (baglac === undefined ? metin : metin.slice(baglac.index + baglac[0].length)).trimEnd();
  if (baglac === undefined) return !ilgiMi(ardi) && (hal === "le" || /l[ea]$/u.test(ardi));
  if (ilgiMi(ardi)) return false;
  if (!ilgiMi(metin.slice(0, baglac.index).trimEnd())) return true;
  return (hal === "de" || hal === "e" || hal === "den") && !/yer\salan|[“”"]/u.test(metin) ? "kusku" : false;
}
/** Yer adının geçerli çekimi; uymayanın eki bozuktur (`ibaresinib`, `ibaresinia`). */
const YER_CEKIMI = /^(?:alt\s)?(?:madde|fıkra|cümle|tümce|ibare|kelime|ifade|düzenleme|liste|tarife|paragraf|rakam|cetvel|ben[dt]|hüküm|hükm|kural|kısım|kısm|bölüm|sözcü[kğ]?)(?:l[ea]r)?(?:s?[ıiuü])?(?:n?[ıiuü]n|[ny]?[ea]|n?[dt][ea](?:n|ki)?|y?l[ea]|n?c[ea]|n?[ıiuü])?$/u;
type Yer = { sira: number | null; hal: Hal; bozuk: boolean; bas: number; son: number };

/** İkinci yerin künyesi aradan çıkar: `26/9/2004 tarihli ve 5237 sayılı`daki «ve» bağlaç değildir. */
const tarihsiz = (ara: string): string => ara.replace(/\S{1,12}\starihli\s(?:ve\s)?$/u, "");

/** `b[bas, …)` sınırdır. `kuskulu`: ondan önce, konu da olabilen yerlerin ilk belirteçleri, soldan sağa (bkz. `bagliMi`); her yer bir sonrakine, sonuncusu `bas`a kadardır. `acik`: sınırın kendisi de konu olabilir (bkz. `ilgisiAcik`). */
type SinirYeri = { bas: number; kuskulu: number[]; acik: boolean };
/**
 * `b[alt, ust)` belirteçleri ile `yerler[y0, y1)` adlarının ardından `soz`da bir sınır sözü geliyor: sınır tamlamasının ilk belirteci; tamlamada düzenleme ya da madde yoksa `ust`.
 * `kanunlar[i]`: `b[i]`den önceki son düzenlemenin sırası, yoksa -1. Tamlamanın adı yalındır (`… ibaresi ile ikinci cümlesi yönünden`); «-in» ile biten yer konudur (`5. maddesinin yabancılar yönünden`), orada durulur.
 */
function sinirBasi(p: string, b: readonly Belirtec[], kanunlar: readonly number[], alt: number, ust: number, yerler: readonly Yer[], y0: number, y1: number, soz: number): SinirYeri {
  const yok: SinirYeri = { bas: ust, kuskulu: [], acik: false };
  /** `b[i]`den önceki son yer adı ya da düzenleme. */
  const onceki = (i: number, y: number): { hal: Hal; bozuk?: boolean; son: number } | null => {
    const d = kanunlar[i]!;
    const kanun = d >= alt ? (b[d] as Belirtec & { tur: "kanun" }) : null;
    const yer = y > y0 ? yerler[y - 1]! : null;
    return yer !== null && (kanun === null || yer.bas > kanun.bas) ? yer : kanun;
  };
  const ad = onceki(ust, y1);
  if (ad === null) return yok;
  const ara = p.slice(ad.son, soz);
  const bitisik = /^(?:\sile)?\s$/.test(ara);
  // `102. maddesinde belirtilen suçlar yönünden`, `8. maddesine tabi olanlar yönünden`, `2. maddesinin uygulanması yönünden`.
  if (bitisik ? ad.hal !== "yalin" && ad.hal !== "le" : ara.length > 200 || !(["de", "e", "den"].includes(ad.hal) || /^\suygulan/.test(ara))) return yok;

  let bas = ust;
  /** Kuşkulu bağların ardındaki yerler, sondan başa; ilkine kadarki kesin sınırdır. */
  const duraklar: number[] = [];
  const acik = !bitisik && ilgisiAcik(ara);
  /** `100. maddesi yönünden`, `100. maddesinde sayılan suçlar yönünden`: önceki yerin ilgi hâlini yönetecek ad yok, o yer konudur. */
  const adsiz = bitisik || !IYELIK.test(ara);
  const bitir = (): SinirYeri => (duraklar.length === 0 ? { bas, kuskulu: [], acik } : { bas: duraklar[0]!, kuskulu: [bas, ...duraklar.slice(1).reverse()], acik });
  /** Anlatılan yer sınır değil, konudur; kuşkulu bağın ötesindeyse yalnız ötesi. */
  const konudur = (): SinirYeri => (duraklar.length === 0 ? yok : { bas: duraklar[0]!, kuskulu: [], acik });
  let y = y1;
  for (let m = ust - 1; ; m = bas - 1) {
    while (m >= alt && b[m]!.tur !== "madde" && b[m]!.tur !== "kanun") m--;
    if (m < alt) return bitir();
    const degisen = bas === ust && b.slice(m + 1, ust).some((x) => x.tur === "sifat");
    if (b[m]!.tur === "kanun" && (bas !== ust || !bitisik || degisen)) return bitir();
    // `5. maddesinin “…” ibaresinin (2) numaralı fıkrası`, `… ibaresinin aynı maddenin`: küçük yerin ardından büyüğü geliyorsa baştaki konudur.
    let kucuk: number | null = null;
    let ilkYer = y;
    for (let j = y - 1; j >= y0 && yerler[j]!.bas >= b[m]!.bas; j--) ilkYer = j;
    for (let j = ilkYer; j < y; j++) {
      const { sira, hal, bozuk, son } = yerler[j]!;
      if (sira === null) continue;
      if (kucuk !== null && sira >= kucuk) return bitir();
      kucuk = (hal === "in" || bozuk) && !/^\sve/.test(p.slice(son, son + 4)) ? sira : null;
    }
    bas = m;
    y = ilkYer;
    // Maddenin düzenlemesi ve onu değiştiren: `668 sayılı KHK’nin 6755 sayılı Kanun’un 4. maddesiyle değiştirilen 2. maddesi`.
    let kanunlu = b[m]!.tur === "kanun";
    for (let g = m - 1; g >= alt; g = bas - 1) {
      const x = b[g]!;
      if ((x.tur === "kanun" || x.tur === "anayasa") && !kanunlu) {
        kanunlu = true;
        bas = g;
      } else if (x.tur === "sifat") {
        const degistiren = b[g - 1];
        if (g - 1 < alt || degistiren === undefined || !("hal" in degistiren) || degistiren.hal !== "le") break;
        let d = g - 1;
        while (d > alt && b[d]!.tur === "birim") d--;
        if (b[d]!.tur === "birim") return konudur(); // `(a) bendiyle değiştirilen`: değiştiren üst maddenin bendidir, anlatılan konudur
        if (b[d]!.tur === "madde" && d > alt && b[d - 1]!.tur === "kanun") d--;
        bas = d;
      } else break;
    }
    while (y > y0 && yerler[y - 1]!.bas >= b[bas]!.bas) y--;
    // `86. maddesinin üçüncü fıkrası ile 5271 sayılı Kanun’un 100. maddesi yönünden`: bağlı yerler birlikte sınırdır.
    const bagli = onceki(bas, y);
    // `(a) bendiyle 3289 sayılı Kanun’un 5. maddesine eklenen fıkra yönünden`: üst maddenin değiştirdiği yerdir, konudur.
    if (degisen && bagli?.hal === "le") return konudur();
    if (bagli === null || bagli.bozuk === true || bagli.hal === "in") return bitir();
    const bastaki = b[bas]!;
    const bag = bagliMi(p.slice(bagli.son, bastaki.tur === "madde" ? bastaki.ilk : bastaki.bas), bagli.hal);
    if (bag === false || (bag === "kusku" && adsiz)) return bitir();
    if (bag === "kusku") duraklar.push(bas);
  }
}

/** Adı düzenleme olarak okunmayan metin: `Avrupa İnsan Hakları Sözleşmesi’nin`, `… Konvansiyon’un`. */
const METIN_ADI = "sözleşme|protokol|antlaşma|anlaşma(?!z)|bildirge|şart[ıi]|tüzü[kğ]|yönetmeli|direktif|tebliğ";
const YABANCI = new RegExp(`anayasa(?!\\s?’\\s?ya\\saykırı)|${METIN_ADI}|’\\s?n?[ıiuü]n(?![${HARF}])`, "u");
/** Metin adı maddenin numarasına bitişik: `Sözleşmesi’nin 6.`, `Sözleşmesi’nin “…” başlıklı 6.` */
const BITISIK_METIN = new RegExp(`(?:(?:${METIN_ADI})[${HARF}]{0,12}(?:\\s?’\\s?[${HARF}]{1,4})?|’\\s?n?[ıiuü]n)(?:\\s“[^”]{0,200}”\\s(?:kenar\\s)?başlıklı)?\\s?$`, "u");
/** Bir metnin adı olmayan sözler, metnin kendi harfleriyle: cins ad (`yönetmelik çıkarılmasını öngören 21. maddesi`, `iş sözleşmesinin feshini düzenleyen 18. maddesi`, `kıdem şartını`) ve makam (`Cumhurbaşkanı’nın yetkisini düzenleyen 21. maddesi`). */
const METIN_OLMAYAN =
  /(?<!\p{L})(?:sözleşme|protokol|antlaşma|anlaşma|bildirge|tüzük|yönetmelik|direktif|tebliğ|şartı\p{Ll}*|(?:[İi]ş|[Hh]izmet|[Kk]ira)\ssözleşme\p{Ll}+)(?!\p{L}|\s?’)|(?:[Bb]aşkanı|[Bb]akanı|[Bb]aşkanlığı|[Bb]akanlığı|[Kk]urulu|[Kk]urumu|[Mm]ahkemesi|[Mm]eclisi|Danıştay|Yargıtay|Sayıştay)\s?’\s?n?[ıiuü]n(?!\p{L})/gu;
/**
 * Anayasa’nın ya da tanınmayan bir metnin maddeleri; ardından düzenleme anılıncaya kadar sürer (`Anayasa’nın 13. maddesi ile 20. maddesi`). `kusku`: arada bir metnin adı geçiyor ama madde onun mu, belli değil
 * (`Sözleşme’nin … hakkını düzenleyen 6. maddesi`). `o`: aynı parça, metnin kendi harfleriyle.
 */
function yabanciMaddeler(p: string, o: string, b: readonly Belirtec[]): Map<Belirtec, "anayasa" | "metin" | "kusku"> {
  const sonuc = new Map<Belirtec, "anayasa" | "metin" | "kusku">();
  let yabanci: "anayasa" | "metin" | "kusku" | null = null;
  let son = 0;
  for (const x of b) {
    const [bas, bitis] = [son, Math.max(son, x.tur === "madde" ? x.ilk : x.bas)];
    son = x.son;
    if (x.tur === "kanun") yabanci = null;
    else if (x.tur === "anayasa") yabanci = "anayasa";
    else if (YABANCI.test(p.slice(bas, bitis))) {
      if ((x.tur === "madde" || x.tur === "birim") && BITISIK_METIN.test(p.slice(Math.max(bas, bitis - 300), bitis))) yabanci = "metin";
      else if (yabanci === null && YABANCI.test(kucult(o.slice(bas, bitis).replace(METIN_OLMAYAN, " ")))) yabanci = "kusku";
    }
    if (yabanci !== null && x.tur === "madde") sonuc.set(x, yabanci);
  }
  return sonuc;
}

/** İkinci yere bitişik bağlaç: `fıkrasının ve 6. maddesinde`; `“…” ve “…” ibarelerinin 5237 sayılı`daki «ve» konunun içindedir. */
const BITISIK_BAGLAC = /(?:^|[\s,])(?:ve|veya|ya\sda|ile)\s(?:(?:anılan|aynı)\s)?$/u;
const yerBasi = (x: Belirtec): number => (x.tur === "madde" ? x.ilk : x.bas);
const ilgiler = (ara: string): string[] => ara.split(/[\s,]+/).filter(ilgiMi);
/** Konu da olabilen yer (`5237 sayılı Kanun’un 53. maddesinde sayılan suçların, 5275 …`): `b[bas, son)`. `ilk`: sınırının ilk yeri. `kuyruk`: sınırın son yerinden «yönünden»e kadarki söz. */
type KuskuluYer = { bas: number; son: number; ilk: boolean; kuyruk: string };
/**
 * Kuşkulu yerleri soldan sağa çözer; sınır olanları `sinirda`ya ekler, konu olanlara dokunmaz. Konudan sonra gelen yer bağlaçla ya da aynı kanunun içinde virgülle sıralanmışsa konu, bağsızsa sınırdır. Virgülden sonra
 * başka kanun geliyorsa ve sayılan şey kuyruktakiyle aynı değilse (`suçların, … suçların işlenmesi` sınırdır) belli olmaz: yazılmaz, `ek` döner («başka bir düzenleme de olabilir»). Dayanak ve Anayasa’nın maddesi konu değildir.
 * `dayanak`: konu bir kanunun maddesine göre anlatılmış (`5. maddesine göre alınan harcın`).
 * Parçada konu yokken üst bendin maddesinden başka bir yer yazıyorsa hiçbir şey belli değildir: üst bendin kanunundansa `madde`, başka kanundansa `kanun` okunamadı.
 */
function supheliyiCoz(ortam: Ortam, p: string, o: string, b: readonly Belirtec[], yerler: readonly Yer[], sinirda: Set<Belirtec>, supheli: readonly KuskuluYer[], durum: Durum): "madde" | "kanun" | { ek: boolean; dayanak: boolean } {
  const yabanci = yabanciMaddeler(p, o, b);
  const adresi = (x: Hedef | null): string | null => x?.adres ?? null;
  /** `b[bas, son)`un yazdığı kurallar, parçayı okuyanın kendi çözümüyle; `ortam` kopyadır, okuma iz bırakmaz. */
  const oku = (bas: number, son: number, kanun: Hedef | null): { kurallar: Kural[]; kanun: Hedef | null } => {
    const sonuc = parcaCoz({ ...ortam }, p.slice(0, yerBasi(b[son]!)), b.slice(bas, son).filter((x) => !sinirda.has(x) && yabanci.get(x) !== "metin"), { ...BOS, kanun }, true);
    return { kurallar: sonuc.kurallar.filter((x) => x.maddeler !== null), kanun: sonuc.kanun ?? kanun };
  };
  const ustte = maddeliMi(durum) || durum.okunamadi === true;
  let { kanun } = durum;
  let konusu: Kural | undefined;
  let okunan = 0;
  let birakildi = false;
  let ek = false;
  let dayanak = false;
  for (const { bas, son, ilk, kuyruk } of supheli) {
    if (ilk) {
      birakildi = false;
      const onceki = oku(okunan, bas, kanun);
      konusu = onceki.kurallar.at(-1) ?? konusu;
      kanun = onceki.kanun;
    }
    okunan = son;
    const yer = yerBasi(b[bas]!);
    const yazili = birakildi ? null : oku(bas, son, kanun);
    let konu = false;
    if (yazili?.kurallar.length === 0) dayanak ||= b.slice(bas, son).some((x) => x.tur === "madde" && !yabanci.has(x));
    if (yazili !== null && yazili.kurallar.length > 0) {
      const ayniKanun = (x: Hedef | null): boolean => yazili.kurallar.every((y) => adresi(y.hedef) === adresi(x));
      if (konusu !== undefined) {
        const ara = tarihsiz(p.slice(b[bas - 1]!.son, yer));
        const virgullu = /,\s?$/.test(ara);
        konu = BITISIK_BAGLAC.test(ara) || (virgullu && ayniKanun(konusu.hedef));
        const kuyrukta = ilgiler(kuyruk);
        if (!konu && virgullu && !ilgiler(p.slice(b[son - 1]!.son, yerBasi(b[son]!))).some((x) => kuyrukta.includes(x))) ek = true;
      } else if (!ustte) {
        // `5. maddesine göre alınan harcın 5237 sayılı Kanun’un 103. maddesinde sayılan suçların ve …`: konu dayanağıyla yazılıdır, bu yer sınırdır.
        const ara = bas === 0 ? "" : p.slice(b[bas - 1]!.son, yer);
        konu = !(GORE.test(ara) && ilgiMi(ara.trimEnd()));
      } else {
        // `5. maddesinin;` altında `İkinci cümlesinin 5237 sayılı Kanun’un`: konunun yeri burada, maddesi üst benttedir.
        const kuralYeri = yerler.findLast((x) => x.bas < yer);
        if (!(kuralYeri?.hal === "in" && tarihsiz(p.slice(kuralYeri.son, yer)).trim() === "")) {
          konu = yazili.kurallar.every((x) => x.maddeler!.every((no) => durum.kurallar.some((y) => adresi(y.hedef) === adresi(x.hedef) && y.maddeler?.includes(no) === true)));
          // Aynı bentteki önceki hükümden sonra aynı kanunun başka maddesi yeni konudur.
          if (!konu && !(durum.parcadan === true && ayniKanun(durum.kanun))) return durum.kanun !== null && ayniKanun(durum.kanun) ? "madde" : "kanun";
          konu = true;
        }
      }
      if (konu) {
        konusu = yazili.kurallar.at(-1);
        kanun = yazili.kanun;
      }
    }
    if (!konu) {
      birakildi = true;
      for (const x of b.slice(bas, son)) sinirda.add(x);
    }
  }
  return { ek, dayanak };
}

/**
 * «… yönünden» iptalin konusunu değil sınırını söyler: `İkinci cümlesinin; i. 668 sayılı KHK’nin 2. maddesinde yer alan “…” ibaresi yönünden`. Konu başka yerde yazılıysa (aynı parçada ya da üst bentte) sınırın
 * düzenlemesi ve maddesi okunmaz. Aynı bentte sınırsız bir hükümden sonra aynı kanunun başka maddesi yeni konudur: `4. maddesinin REDDİNE, 5. maddesinde yer alan “…” ibaresi yönünden İPTALİNE`. Başka konu yoksa (`5. maddesinin (2) numaralı fıkrası yönünden`) yazılı tek yer kuralın kendisidir, belirteçler olduğu gibi döner.
 * Yazılı yerin konu mu sınır mı, bu düzenlemenin mi başka bir metnin mi olduğu anlaşılmıyorsa madde yakıştırılmaz: yalnız `kanun` döner. İki kanundan hangisi olduğu da anlaşılmıyorsa o da null’dır (`kusku: "kanun"`).
 * `ek`: konu okundu ama yanındaki bir yerin de konu olup olmadığı belli değil.
 */
function sinirsiz(ortam: Ortam, p: string, o: string, b: Belirtec[], durum: Durum): { kalan: Belirtec[]; ek: boolean } | { kanun: Hedef | null; kusku: "madde" | "kanun" } {
  const sozler = [...p.matchAll(SINIR_SOZU)];
  if (sozler.length === 0) return { kalan: b, ek: false };
  const yerler = Array.from(p.matchAll(YER_SOZU), (m): Yer => {
    const sira = Object.entries(m.groups!).find(([, v]) => v !== undefined)?.[0];
    return { sira: sira === undefined ? null : Number(sira.slice(1)), hal: sozHali(m[0].replace(/^alt\s/, "")), bozuk: !YER_CEKIMI.test(m[0]), bas: m.index, son: m.index + m[0].length };
  });
  const kanunlar = [-1];
  for (const [n, x] of b.entries()) kanunlar.push(x.tur === "kanun" ? n : kanunlar[n]!);
  const sinirda = new Set<Belirtec>();
  const supheli: KuskuluYer[] = [];
  let acik = false;
  let i = 0;
  let y = 0;
  for (const soz of sozler) {
    const [alt, y0] = [i, y];
    while (i < b.length && b[i]!.bas < soz.index) i++;
    while (y < yerler.length && yerler[y]!.bas < soz.index) y++;
    const yer = sinirBasi(p, b, kanunlar, alt, i, yerler, y0, y, soz.index);
    acik ||= yer.acik;
    for (let j = yer.bas; j < i; j++) sinirda.add(b[j]!);
    if (yer.kuskulu.length > 0) {
      const kuyruk = p.slice(b[i - 1]!.son, soz.index);
      yer.kuskulu.forEach((bas, n) => supheli.push({ bas, son: yer.kuskulu[n + 1] ?? yer.bas, ilk: n === 0, kuyruk }));
    }
  }
  let ek = false;
  let dayanak = false;
  if (supheli.length > 0) {
    const karar = supheliyiCoz(ortam, p, o, b, yerler, sinirda, supheli, durum);
    if (typeof karar === "string") return { kanun: karar === "madde" ? durum.kanun : null, kusku: karar };
    ({ ek, dayanak } = karar);
  }
  const ilk = b.find((x) => sinirda.has(x));
  if (ilk === undefined) return { kalan: b, ek };
  const kalan = b.filter((x) => !sinirda.has(x));
  const madde = kalan.find((x) => x.tur === "madde");
  if (madde === undefined) {
    const yabanci = yabanciMaddeler(p, o, b);
    const adiyla = b.some((x) => sinirda.has(x) && x.tur === "kanun" && !x.ayni && x.hedef?.adres !== durum.kanun?.adres);
    const baskaKanun = adiyla || b.some((x) => sinirda.has(x) && (yabanci.get(x) === "anayasa" || yabanci.get(x) === "metin"));
    const ustte = durum.okunamadi === true || (maddeliMi(durum) && (durum.parcadan !== true || baskaKanun));
    if (yerler.some((x) => x.hal === "in" && x.bas < ilk.bas)) return { kalan, ek };
    // `4. maddesinin REDDİNE, 7082 sayılı Kanun’un 5. maddesinde öngörülen sürenin tutuklular yönünden`: konu büyük olasılıkla yeni kanundur, önceki madde yazılmaz. Dayanakla anlatılan konu da önceki hükmün maddesi değildir.
    if (ustte) return (acik || (dayanak && durum.parcadan === true)) && adiyla ? { kanun: null, kusku: "kanun" } : { kalan, ek };
    // `5. maddesine göre alınan harcın, 5237 sayılı Kanun’un 53. maddesinde sayılan suçların failleri yönünden`: konu yazılı ama maddesi belli değil, sınırın kanunu yazılmaz.
    if (dayanak) return { kanun: durum.kanun, kusku: "madde" };
    // Anayasa’nın maddesini `parcaCoz` zaten atlar.
    if (!b.some((x) => sinirda.has(x) && (yabanci.get(x) === "metin" || yabanci.get(x) === "kusku"))) return { kalan: b, ek };
    // Kanunun ardından kendi maddesi geliyorsa sınırdır: `5271 sayılı Kanun’un 100. maddesi ile Sözleşme’nin 6. maddesi yönünden`; `6100 sayılı Kanun’un Sözleşme’nin 6. maddesi yönünden` konudur.
    const maddesiz = (x: Belirtec, j: number): boolean => {
      const madde = b.slice(j + 1).find((z) => z.tur === "madde" || z.tur === "kanun");
      return madde?.tur !== "madde" || yabanci.has(madde);
    };
    const adi = b.findLast((x, j) => x.tur === "kanun" && !x.ayni && (!sinirda.has(x) || maddesiz(x, j)));
    return { kanun: (adi?.tur === "kanun" ? adi.hedef : null) ?? durum.kanun, kusku: "madde" };
  }
  // `7082 sayılı Kanun’un 3. maddesi yönünden 5. maddesinin`: düzenleme iki yerin de düzenlemesidir.
  return { kalan: durum.kanun !== null || madde.bas < ilk.bas || kalan.some((x) => x.tur === "kanun") ? kalan : b.filter((x) => !sinirda.has(x) || x.tur === "kanun"), ek };
}

// --- parçanın kuralı ----------------------------------------------------------------------------------------------------------

/** `… 43. maddesinin (4) numaralı fıkrası gereğince`, `… 86. maddesi yönünden`, `… kapsamındaki suçlar`. */
const DISLAYAN = /^\s(?:hükm[üı]\s|hükümleri\s)?(?:gere[ğg]i|uyarınca|yönünden|bakımından|açısından|kapsamında|çerçevesinde|karşısında|mucibince|hükmünce|nedeniyle|dolayısıyla)/u;
/** `… 5. maddesinin iptali nedeniyle uygulanma olanağı kalmayan`. */
const NEDEN = /^\s(?:iptal[iı](?!n[ea])|iptal\sedil)/u;
const GORE = /^\s(?:göre|istinaden|dayanılarak|dayanan)/u;
/** `657 sayılı Kanun’a tabi personel yönünden`, `… Kanun’un uygulanmasına ilişkin;`: düzenleme kuralın sınırıdır. «İlişkin» yalnız parçayı bitiriyorsa (`… Kanun’un temyize ilişkin 5. maddesinin` değil). */
const KANUN_SINIRI =
  /^(?:\s(?!“|"|‘|’|ibare|sözcü|cümle|tümce|kural|hüküm|hükm|fıkra|ben[dt]|bölüm|kısm|kelime|ifade|paragraf|madde|düzenleme|rakam|değiş|eklen|ekli|cetvel|liste|(?:şekil|konu|yetki|esas|içerik|usul)\s(?:bakım|yön))\S{1,40}){0,12}?\s(?:(?:yönünden|bakımından|açısından)(?![a-zçğıöşü])|(?:ilişkin|dair|kapsamında)(?:\solarak|\s?[;:,]|\s?$)|sınırlı\s(?:olarak|olmak|kalmak))/u;
/** `b[i]` düzenlemesi, ardından gelen maddeye kadar «yönünden» gibi bir sözle mi bitiyor? `6100 sayılı Kanun’un tutuklular yönünden 107. maddesinin`: tamlama maddeye bağlıdır, sınır değildir. */
function sinirMi(p: string, b: readonly Belirtec[], i: number): boolean {
  const x = b[i]!;
  let son = Math.min(p.length, x.son + 600);
  for (let j = i + 1; j < b.length && b[j]!.bas < son; j++) {
    if (b[j]!.tur !== "madde") continue;
    if ("hal" in x && x.hal === "in") return false;
    son = b[j]!.bas;
  }
  return KANUN_SINIRI.test(p.slice(x.son, son));
}
/** `5. maddesinin “…” ibaresinin aynı maddenin üçüncü fıkrası yönünden`: araya giren söz zinciri keser, fıkra o maddenin sayılmaz. */
const ZINCIR_KESEN = /[“"]|ibare|sözcü|aynı|anılan|söz\skonusu|yer\salan|kural|hüküm/u;
const YONUNDEN = /yönünden|bakımından|açısından/u;
/** Maddesi okunamayan girişte yer sözü ya da sıra sayısı: `5. m@ddesinin;`, `İkinci cümlesinin;`, `İtiraz konusu kuralın;`. */
const OKUNMAYAN_YER = /(?<![\d/.])\d{1,4}\s?\.\s|madde|fıkra|ben[dt]|cümle|tümce|ibare|sözcü|kural/u;
const OBUR_MADDE = /diğer|öbür|öteki|kalan/u;
/** Üst bent `5. ve 6. maddelerinin;`, alt bent `5. maddesi yönünden`: sınırın bütün maddeleri üst bendin maddelerindense kural yalnız onlardır; değilse (`Anayasa’nın 5. maddesi yönünden`) null. */
function daralt(p: string, o: string, b: readonly Belirtec[], suzulen: readonly Belirtec[], kurallar: readonly Kural[]): Kural[] | null {
  if (OBUR_MADDE.test(p)) return null; // `5. maddesi yönünden OYBİRLİĞİYLE, diğer madde yönünden OYÇOKLUĞUYLA İPTALLERİNE`
  const kalan = new Set(suzulen);
  const yabanci = yabanciMaddeler(p, o, b);
  const yerler = new Set<string>();
  let adres = "";
  for (const x of b) {
    if (kalan.has(x)) continue;
    if (yabanci.has(x)) return null;
    if (x.tur === "kanun" && !x.ayni) adres = x.hedef?.adres ?? "?";
    else if (x.tur === "madde") for (const no of x.nolar) yerler.add(`${adres}|${no}`);
  }
  const bulunan = new Set<string>();
  const secilen = kurallar.flatMap((x) => {
    const maddeler = (x.maddeler ?? []).filter((no) => {
      const uyan = [`|${no}`, `${x.hedef?.adres ?? ""}|${no}`].filter((a) => yerler.has(a));
      for (const a of uyan) bulunan.add(a);
      return uyan.length > 0;
    });
    return maddeler.length > 0 ? [{ ...x, maddeler }] : [];
  });
  return yerler.size > 0 && bulunan.size === yerler.size ? secilen : null;
}
/** Aynı bentteki sonraki hüküm yeni bir şey anlatıyor: `diğer madde yönünden`. */
const BASKA_KONU = /yönünden|bakımından|açısından|kapsamında|bağlamında|için|sınırlı|diğer|öbür|öteki|kalan/u;
const genislet = ({ genis, ...durum }: Durum): Durum => (genis === undefined ? durum : { ...durum, kurallar: genis });
/** Düzenlemenin adından sonuç sözüne kadar başka bir yer yazılmamış: tümü iptaldir. */
const DOGRUDAN = /^[\s,]*(?:(?:şekil|konu|yetki|esas|içerik|usul)\s(?:bakımından|yönünden)[\s,]*){0,4}(?:anayasa\s?’\s?ya\s?(?:aykırı\s(?:olduğuna|bulunduğuna)\s?(?:ve\s?)?)?)?$/u;

/**
 * `[bas, son)` parçasının anlattığı kurallar ve ardındakilere bıraktığı durum. `bitti`: parça bir sonuç sözüyle bitiyor; değilse alt bentleri olan bir giriştir (`A. 5. maddesinin;`).
 * Parçada yer yazmıyorsa üst bendin ya da aynı bentteki önceki parçanın kuralı sürer.
 */
function parcaOku(ortam: Ortam, bas: number, son: number, onceki: Durum, bitti: boolean): Durum {
  const p = ortam.k.slice(bas, son);
  const durum = onceki.genis !== undefined && BASKA_KONU.test(p) ? genislet(onceki) : onceki;
  const b = belirtecler(ortam, bas, son);
  const o = ortam.o.slice(bas, son);
  const sinir = sinirsiz(ortam, p, o, b, durum);
  if ("kusku" in sinir) {
    if (sinir.kusku === "kanun" || sinir.kanun !== null) ortam.sonKanun = sinir.kanun;
    return { ...sinir, kok: durum.kok, kurallar: [], okunamadi: true };
  }
  const { kalan: suzulen, ek } = sinir;
  const sonuc = parcaCoz(ortam, p, suzulen, durum, bitti);
  // Önceki hükmün kanunu anlaşılmadıysa kanunsuz yazılan yer iki kanunun da olabilir.
  if (durum.kusku === "kanun" && sonuc.kanun === null) return durum;
  if (ek) return { ...sonuc, kurallar: [...sonuc.kurallar, BILINMEYEN], parcadan: false };
  if (sonuc.kurallar === durum.kurallar && suzulen !== b) {
    const dar = daralt(p, o, b, suzulen, durum.kurallar);
    if (dar !== null) return { ...durum, kurallar: dar, genis: durum.kurallar };
  }
  if (sonuc.kurallar.length > 0) return { ...sonuc, parcadan: bitti && (sonuc.kurallar === durum.kurallar ? durum.parcadan === true : suzulen === b) };
  const ad = b.findLast((x) => x.tur === "kanun");
  return { ...sonuc, okunamadi: (durum.okunamadi === true && sonuc.kanun === durum.kanun) || (!bitti && OKUNMAYAN_YER.test(p.slice(ad?.son ?? 0))) };
}

function parcaCoz(ortam: Ortam, p: string, b: readonly Belirtec[], durum: Durum, bitti: boolean): Durum {
  let sonSifat = -1;
  for (let i = b.length - 1; i >= 0 && sonSifat < 0; i--) if (b[i]!.tur === "sifat") sonSifat = i;

  // Bent imi olmayan listede her satır baştaki düzenlemeye döner; imli bentte önceki parçanın düzenlemesi sürer.
  let kanun = ortam.imsiz ? (durum.kok ?? durum.kanun) : durum.kanun;
  let kok = durum.kok;
  const surenMadde = maddeliMi(durum);
  /** Bu parçada adı yeni geçen düzenleme. Ardından gelen madde onu «değiştiren» ya da «dayanak» yaparsa öncekine dönülür. */
  type Yeni = {
    onceki: Hedef | null;
    /** Önce anılan yeni düzenleme: `(2) numaralı CBK’nın eki cetvele … 6216 sayılı Kanun’un 43. maddesi gereğince`. */
    oncekiYeni: Yeni | null;
    /** Öncekinin yeri burada ya da üstte yazılı. */
    oncekiYerli: boolean;
    hedef: Hedef | null;
    kullanildi: boolean;
    /** Değiştirilen düzenleme olduğu kendi sözünden belli: `… (a) bendiyle 3289 sayılı Kanun’a eklenen`. */
    degisen: boolean;
  };
  let yeni: Yeni | null = null;
  /** Önünde değiştirenin yeri yazıldı: `(a) bendiyle`, `5. maddesiyle`. */
  let ileYazildi = false;
  let kanunBurada = false;
  /** `son`: zincirin son belirteci; `bagli`: `5. maddesi ve …` diye sürüyor. */
  const bulunan: { hedef: Hedef | null; maddeler: string[]; son: number; bagli: boolean; zayif?: true }[] = [];
  /** «Yönünden» diye ayrılan ilk yer: parçada ve üstte başka yer yoksa kural odur. */
  let sinir: Kural | null = null;
  let anayasa = false;
  let butun = false;
  let ek = false;
  let anildi = -1;
  const geriDon = (): void => {
    if (yeni !== null && !yeni.kullanildi) {
      kanun = yeni.onceki;
      yeni = yeni.oncekiYeni;
    }
  };

  for (let i = 0; i < b.length; i++) {
    const x = b[i]!;
    if (x.tur === "birim" && x.hal === "le") ileYazildi = true;
    if (x.tur === "anayasa") anayasa = true;
    else if (x.tur === "aykiri") anayasa = false;
    else if (x.tur === "butun") butun = true;
    else if (x.tur === "ek") ek = true;
    else if (x.tur === "kanun") {
      anayasa = false;
      const ardindaMadde = b[i + 1]?.tur === "madde" && b[i + 1]!.bas - x.son <= 24;
      if (x.hal === "le" || x.hal === "den" || (x.hal === "yalin" && !ardindaMadde && (bitti || i < b.length - 1))) continue;
      if (kanun !== null && sinirMi(p, b, i)) continue;
      anildi = x.son;
      if (x.ayni) kanun ??= ortam.sonKanun;
      else {
        const eklenen = x.hal === "e" && b[i + 1]?.tur === "sifat" && b[i + 1]!.bas - x.son <= 24;
        yeni = { onceki: kanun, oncekiYeni: yeni, oncekiYerli: kanun !== null && (kanunBurada || surenMadde), hedef: x.hedef, kullanildi: false, degisen: ileYazildi || eklenen };
        kanun = x.hedef;
        kanunBurada = true;
      }
      if (/^\s?[;:]/.test(p.slice(x.son, x.son + 2))) kok = kanun;
    } else if (x.tur === "madde") {
      const ilk = i;
      let z: Belirtec = x;
      while ("hal" in z && z.hal === "in" && b[i + 1]?.tur === "birim" && b[i + 1]!.bas - z.son <= 200 && !ZINCIR_KESEN.test(p.slice(z.son, b[i + 1]!.bas))) z = b[++i]!;
      if (anayasa || !("hal" in z)) continue;
      const ardi = p.slice(z.son, z.son + 400);
      if (z.hal === "den" && z === x) continue; // `8. maddesinden sonra gelmek üzere eklenen 8/A maddesi`; `8. maddesinin ikinci fıkrasından sonra` maddenin kendisidir
      if ((z.hal === "yalin" && DISLAYAN.test(ardi)) || (z.hal === "in" && NEDEN.test(ardi)) || (z.hal === "e" && GORE.test(ardi))) {
        if (z.hal !== "in" && z.hal !== "e" && (yeni === null || yeni.onceki === null) && YONUNDEN.test(ardi.slice(0, 200))) sinir ??= { hedef: kanun, maddeler: x.nolar, butunuyle: false };
        // `6216 sayılı Kanun’un 43. maddesi ile 66. maddesi gereğince`: bağlı olan da dayanaktır.
        while (bulunan.length > 0 && bulunan.at(-1)!.bagli && bulunan.at(-1)!.son === ilk - 1) {
          bulunan.pop();
          if (yeni !== null) yeni.kullanildi = bulunan.some((y) => y.hedef === yeni!.hedef);
        }
        geriDon();
        continue;
      }
      if (z.hal === "le") {
        // `41. maddesiyle değiştirilen` değiştirendir; `5. maddesi ile 6. maddesinin` iki kuraldır.
        let j = i + 1;
        while (j < b.length && (b[j]!.tur === "butun" || b[j]!.tur === "ek")) j++;
        const sonra = b[j]?.tur;
        const sifatVar = sonSifat > i;
        // `7035 sayılı Kanun’un 41. maddesiyle (2) numaralı fıkrası değiştirilen 5271 sayılı Kanun’un`.
        let s = j;
        while (s < b.length && s - j < 4 && b[s]!.tur === "birim") s++;
        const ardindaKanun = b[s]?.tur === "sifat" && b[s + 1]?.tur === "kanun" && b[s + 1]!.bas - b[s]!.son <= 40;
        const degistiren =
          sonra === "sifat" ||
          ardindaKanun ||
          (sonra === "kanun" && (sifatVar || !bitti)) ||
          ((sonra === "madde" || sonra === "birim") && sifatVar && yeni !== null && !yeni.kullanildi && yeni.oncekiYerli);
        if (degistiren) {
          ileYazildi = true;
          geriDon();
          continue;
        }
        // Parça `24. maddesiyle;` diye bitiyor.
        if (!bitti && sonra === undefined) {
          bulunan.push({ hedef: kanun, maddeler: x.nolar, son: i, bagli: false, zayif: true });
          continue;
        }
      }
      bulunan.push({ hedef: kanun, maddeler: x.nolar, son: i, bagli: z.hal === "le" || (z.hal === "yalin" && /^\s?(?:,|ve\s)/.test(ardi)) });
      if (yeni !== null) yeni.kullanildi = true;
    }
  }

  if (kanun !== null) ortam.sonKanun = kanun;
  if (bulunan.length > 0) return { kanun, kok, kurallar: bulunan.map(({ hedef, maddeler, zayif }) => ({ hedef: hedef ?? ortam.sonKanun, maddeler, butunuyle: false, ...(zayif ? { zayif } : {}) })) };
  const sonYeni = yeni as Yeni | null;
  const adiGecti = anildi >= 0 && (sonYeni !== null || kanun !== null);
  if (butun && kanun !== null && (adiGecti || !surenMadde)) return { kanun, kok, kurallar: [{ hedef: kanun, maddeler: null, butunuyle: true }] };
  if (sinir !== null && (!surenMadde || durum.parcadan === true)) return { kanun: sinir.hedef, kok, kurallar: [sinir] };
  if (adiGecti && bitti && DOGRUDAN.test(p.slice(anildi))) return { kanun, kok, kurallar: [{ hedef: kanun, maddeler: null, butunuyle: true }] };
  // Yeni düzenlemenin maddesi yazılmamış. Girişte (`1. (a) bendiyle 3289 sayılı Kanun’a eklenen;`) her zaman geçerlidir: altındaki bentler onun maddeleridir, üst bendin maddesi sürmez. Sonuçla biten parçada
  // değiştirildiği ya da eki (cetvel, liste) iptal edildiği yazıyorsa geçerlidir; değilse geçerken anılmıştır.
  if (sonYeni !== null && (!bitti || ek || sonYeni.degisen || !surenMadde)) return { kanun, kok, kurallar: [] };
  return durum.kurallar.some((x) => x.maddeler !== null) ? durum : { kanun: durum.kanun ?? kanun, kok, kurallar: durum.kurallar };
}

// --- bentler ------------------------------------------------------------------------------------------------------------------

const ALFABE = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ";
const ATLANABILIR = /^[ÇĞIİÖŞÜ]*$/u;
const ROMEN: ReadonlyMap<string, number> = new Map(["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"].map((r, i) => [r, i + 1]));
const BENT = /(?:^|\s)([A-ZÇĞİÖŞÜ]{1,5}|[a-zçğıöşü]{1,5}|\d{1,3})\s?([.)]|[-–])(?=\s|[“"(\p{L}\d])/gu;
/** `5. maddesinin`, `2. ve 3. maddelerinin`: bent numarası değil, sıra sayısı. */
const SIRA_SAYISI = /^\s(?:madde|fıkra|cümle|tümce|ben[dt]|paragraf|alt\s|sıra|satır|sütun|ve\s|veya\s|ile\s|il[aâ]\s)/u;
/** `M. Can DENEME’nin`: ad kısaltması. */
const AD_KISALTMASI = /^\s\p{Lu}\p{Ll}+\s(?!MADDE)\p{Lu}{2}/u;
const DERINLIK_AZAMI = 10;

/** `ilk`: hem harf hem Romen 1 olan `i.` yeni bir listenin ilk bendidir (bkz. `romenleriAyir`). */
type Im = { bas: number; son: number; adaylar: { tur: string; deger: number }[]; satirBasi: boolean; ilk: boolean };

function bentImleri(o: string, k: string, bas: number, son: number): Im[] {
  const parca = o.slice(bas, son);
  const imler: Im[] = [];
  for (const m of parca.matchAll(BENT)) {
    const [tam, deger, ayrac] = m as unknown as [string, string, string];
    const bosluklu = /^\s/.test(tam);
    const imBasi = m.index + (bosluklu ? 1 : 0);
    const imSonu = m.index + tam.length;
    const satirBasi = !bosluklu || tam[0] === "\n";
    if (!satirBasi && !/[;:,.)”"]$|(?:yle|YLE|yla|YLA)$/.test(parca.slice(Math.max(0, m.index - 3), m.index))) continue;
    if (ayrac === "." && !/^\s/.test(parca.slice(imSonu, imSonu + 1))) continue;
    const ardi = parca.slice(imSonu, imSonu + 40);
    const kapali = ayrac === ")" ? ")" : ".";
    const adaylar: Im["adaylar"] = [];
    if (/^\d/.test(deger)) {
      if (SIRA_SAYISI.test(k.slice(bas + imSonu, bas + imSonu + 12))) continue;
      adaylar.push({ tur: `1${kapali}`, deger: Number(deger) });
    } else {
      const buyuk = /^\p{Lu}/u.test(deger);
      if (buyuk && AD_KISALTMASI.test(ardi)) continue;
      const b = trBuyuk(deger);
      const kucukBuyuk = buyuk ? "B" : "k";
      // Z'den sonra `AA.`, `BB.` gelir.
      const harf = deger.length === 1 ? ALFABE.indexOf(b) : deger.length === 2 && deger[0] === deger[1] ? ALFABE.indexOf(b[0]!) + ALFABE.length : -1;
      if (harf >= 0) adaylar.push({ tur: `${kucukBuyuk}${kapali}`, deger: harf + 1 });
      const romen = ROMEN.get(b.replace(/İ/g, "I"));
      if (romen !== undefined) adaylar.push({ tur: `${kucukBuyuk}r${kapali}`, deger: romen });
      if (adaylar.length === 0) continue;
    }
    imler.push({ bas: bas + imBasi, son: bas + imSonu, adaylar, satirBasi, ilk: false });
  }
  romenleriAyir(imler);
  return imler;
}

/**
 * `i.` hem harftir (`ı.`dan sonra) hem Romen 1. Ardından, araya başka bir `i.` ya da `j.` girmeden `ii.` geliyorsa Romen listesinin ilk bendidir: `g. … 53. maddesinin; i. … ii. …`. Büyük harfte `I.` … `II.`.
 * Sondan başa tek geçiş: her türün ardında önce hangi imin geldiği taşınır.
 */
function romenleriAyir(imler: Im[]): void {
  const siradaki = new Map<string, "ii" | "obur">();
  for (let n = imler.length - 1; n >= 0; n--) {
    const { adaylar } = imler[n]!;
    for (const { tur, deger } of adaylar) {
      const dizi = tur.replace("r", "");
      if (tur.includes("r") && deger === 1) {
        imler[n]!.ilk = siradaki.get(dizi) === "ii";
        siradaki.set(dizi, "obur");
      } else if (tur.includes("r") && deger === 2) siradaki.set(dizi, "ii");
      else if (!tur.includes("r") && deger === ALFABE.indexOf("J") + 1) siradaki.set(dizi, "obur");
    }
  }
}

/** `sonra`, `once`den sonra gelen im mi? Türkçe harfler atlanabilir (`C` → `D`); satır başındaki imde kaynakta düşmüş bentler de. */
function ardisik(tur: string, once: number, sonra: number, satirBasi: boolean): boolean {
  const fark = sonra - once;
  if (fark < 1) return false;
  if (fark === 1 || (satirBasi && fark <= 4)) return true;
  return /^[Bk][.)]$/.test(tur) && fark <= 3 && ATLANABILIR.test(ALFABE.slice(once, sonra - 1));
}

// --- sonuç sözleri --------------------------------------------------------------------------------------------------------------

const IPTAL = "[iı]\\s?p\\s?t\\s?[aâ]\\s?l(?:\\s?[iı]\\s?n\\s?[ea]|ler[iı]n[ea]|\\s?ed[iı]lme(?:s|ler)[iı]ne)";
/** 1: iptal, 2: `aykırı olduğuna`, 3: `girmesine`, 4: adı sayılmayan sonuç (yalnız büyük harfle: `ERTELENMESİNE`); hepsi parçayı kapatır. */
const SONUC = new RegExp(
  `(?<![${HARF}])(?:(${IPTAL})|(aykırı\\s(?:olduğuna|olduklarına|bulunduğuna))|redd?[iı]ne|yer\\solmadığına|(girmes[iı]ne)|incelenmes[iı]ne|durdurulmasına|birleştirilmes[iı]ne|düşmes[iı]ne|([${HARF}]{3,20}m[ae]s[ıi]n[ae]))(?:(?![${HARF}])|(?=oy\\s?(?:bir|çok)))`,
  "gu",
);
/** Sonuç sözü mahkemenin hükmü değil, bir talebin ya da görüşün içeriğidir: `iptaline ilişkin talebin`, `iptaline karar verilmesi`. */
const ICERIK = /\s?(?:dair|ilişkin|yönelik|yönünde|yolunda|gerek|hükmed|hükmol|yer\solma|karar\sver(?!ild[iı](?![a-zçğıöşü])|ilmiştir))/uy;
/**
 * Bağlaçla süren talep: `iptaline ve yürürlüğünün durdurulmasına ilişkin taleplerin REDDİNE`, `iptaline veya … karar verilmesi isteminin`. Araya başka bir kural giriyorsa (`5. maddesinin İPTALİNE ve 6. maddesinin
 * yürürlüğünün durdurulmasına ilişkin talebin REDDİNE`) talep onundur.
 */
const TALEP_ZINCIRI =
  /\s?(?:ve|veya|ya\sda|ile)\s(?:[^,;]{0,160}?m[ae]s[ıi]n[ae]\skarar\sver(?!ild[iı](?![a-zçğıöşü])|ilmiştir)|(?:(?!madde|fıkra|cümle|ibare|ben[dt])[^,;]){0,160}?m[ae]s[ıi]n[ae]\s(?:ilişkin|dair|yönelik|yönünde|yolunda))/uy;
/** `iptaline ve 6. maddesinin iptaline ilişkin taleplerin REDDİNE`: çoğul söz ikisini birden kapsar. Büyük harfle yazılmışsa (`İPTALİNE ve kalan kısmına ilişkin taleplerin REDDİNE`) kuşkuludur: kural yazılmaz, «okunamadı» denir. */
const COGUL_TALEP = /\s?(?:ve|veya|ya\sda|ile)\s[^,;]{0,200}?\s(?:ilişkin|dair|yönelik|yönündeki|yolundaki)\s[^,;]{0,40}?(?:talep|istem|başvuru|itiraz)l[ae]r[ıi]n(?![a-zçğıöşü])/uy;
/** Mahkemenin kendi tespiti: ardındaki «İPTALİNE» bağlaçla sürse de talep değildir. */
const TESPIT = /aykırı\s(?:olduğuna|olduklarına|bulunduğuna)\sve\s$/u;
/** Başlıksız metinde «iptaline (oybirliğiyle) karar verilmiştir» eski bir kararı anlatır. */
const ANLATI = /\s?(?:oy\s?(?:birliği|çokluğu)yla\s|oy\s?birliğiyle\s)?karar\sver(?!ild[iı](?![a-zçğıöşü]))/uy;
/** `“…İPTALİNE…” ibaresinin`: söz iptal edilmesi istenen metnin parçasıdır. */
const IBARE_SONU = /(?:…|\.{3})?[”"]\s?(?:ibare|sözcü|kelime|ifade)/uy;
const OYLAMA = /oy\s?-?\s?(?:b[iı]rl[iı][ğg][iı]|çokluğu)[a-zçğıöşü]{0,4}/gu;
const CUMLE_SONU = /(?<=[a-zçğıöşü]{2}|[”"’)])\.\s(?=[\p{Lu}\d“"])/gu;
const RET = /REDD?İNE|OLMADIĞINA|İHLAL\sED|KABUL\sEDİLEMEZ/gu;

const tuttu = (kalip: RegExp, metin: string, yer: number): boolean => {
  kalip.lastIndex = yer;
  return kalip.test(metin);
};

/** `iptal`: `acik` mahkemenin «İPTALİNE» sözü, `ortuk` sonuç sözü okunamayan «aykırı olduğuna». */
type Olgu = { yer: number; son: number } & ({ tur: "im"; im: Im } | { tur: "cumle" } | { tur: "sonuc"; iptal: "acik" | "ortuk" | null; giris: boolean });

/** Büyük harfle yazılmış iptal sözü; harfleri aralıklı ya da şapkalı olabilir (`İ P T A L İ N E`, `İPTÂLİNE`). */
const BUYUK_IPTAL = /P\s?T\s?[AÂ]\s?L/;
/** `[yer, bitis)`deki iptal sözü mahkemenin kendi hükmü mü? Başlıksız metinde yalnız büyük harfli ya da «aykırı olduğuna ve iptaline» yazılmış söz hükümdür. `kusku`: iki yoruma açık söz de sayılır (öz denetim). */
function kendiIptali(o: string, k: string, yer: number, bitis: number, baslikli: boolean, kusku = false): boolean {
  if (tuttu(ICERIK, k, bitis) || tuttu(IBARE_SONU, k, bitis)) return false;
  const tespit = TESPIT.test(k.slice(Math.max(0, yer - 28), yer));
  const buyuk = BUYUK_IPTAL.test(o.slice(yer, bitis));
  if (!tespit && (tuttu(TALEP_ZINCIRI, k, bitis) || (!(kusku && buyuk) && tuttu(COGUL_TALEP, k, bitis)))) return false;
  return baslikli || (!tuttu(ANLATI, k, bitis) && (tespit || buyuk));
}

/** Bölümdeki imler ve sonuç sözleri, sırayla. */
function olgular({ o, k }: Ortam, { bas, son, baslikli }: Bolum): Olgu[] {
  const liste: Olgu[] = bentImleri(o, k, bas, son).map((im) => ({ tur: "im", yer: im.bas, son: im.son, im }));
  if (!baslikli) for (const m of o.slice(bas, son).matchAll(CUMLE_SONU)) liste.push({ tur: "cumle", yer: bas + m.index, son: bas + m.index + m[0].length });
  const sozler = [...k.slice(bas, son).matchAll(SONUC)];
  sozler.forEach((m, i) => {
    const yer = bas + m.index;
    const bitis = yer + m[0].length;
    let iptal: "acik" | "ortuk" | null = null;
    if (m[1] !== undefined) {
      if (!kendiIptali(o, k, yer, bitis, baslikli)) return; // `iptaline ilişkin talebin REDDİNE`: parça sürüyor
      iptal = "acik";
    } else if (m[2] !== undefined) {
      // Sonuç sözü bozuk okunmuş olabilir (`İPT@L1NE`): mahkeme «Anayasa’ya aykırı olduğuna» dedikten sonra iptal eder.
      const siradaki = sozler[i + 1];
      if (!baslikli || (siradaki !== undefined && bas + siradaki.index - bitis <= 120) || tuttu(ICERIK, k, bitis)) return;
      iptal = "ortuk";
    } else if (m[4] !== undefined && !/^\p{Lu}+$/u.test(o.slice(yer, bitis))) return;
    liste.push({ tur: "sonuc", yer, son: bitis, iptal, giris: m[3] !== undefined });
  });
  return liste.sort((x, y) => x.yer - y.yer);
}

/** `iptal hükmünün … dokuz ay sonra yürürlüğe girmesine` hükmünün alıntısı; ertelemeyi bildirmiyorsa null. */
function ertelemeOku({ t, k }: Ortam, bas: number, son: number): string | null {
  const p = k.slice(bas, son);
  if (!/yürürlüğe\sgirmes[iı]ne$/u.test(p) || !/(?:gün|hafta|ay|yıl)\ssonra|\d{4}\starihinde/u.test(p) || /^\s(?:yer|gerek|ilişkin|dair|yönelik)/u.test(k.slice(son, son + 10))) return null;
  const oylama = [...p.matchAll(OYLAMA)].at(-1);
  const alinti = t
    .slice(bas + (oylama === undefined ? 0 : oylama.index + oylama[0].length), son)
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;…]+/, "")
    .replace(/^ve /, "");
  return alinti.length > ALINTI_AZAMI ? `…${alinti.slice(1 - ALINTI_AZAMI)}` : alinti;
}

// --- başvurunun konusu -----------------------------------------------------------------------------------------------------------

const KONU = /(?:itirazın|davasının|davanın|başvurunun)\skonusu\s?:/u;
const KONU_AZAMI = 4_000;
/** `itiraz konusu kuralın İPTALİNE`: kural başvurunun konusunda yazar. Orada tek düzenleme ve tek madde varsa odur; birden çoksa hangisi olduğu bilinmez. */
function konuKurali(ortam: Ortam): Kural | null {
  const m = KONU.exec(ortam.k);
  if (m === null) return null;
  const bas = m.index + m[0].length;
  const dilim = ortam.k.slice(bas, bas + KONU_AZAMI);
  const iptal = /iptal(?:ine|lerine)/u.exec(dilim);
  const { kurallar, kanun } = parcaOku({ ...ortam, sonKanun: null }, bas, bas + (iptal?.index ?? dilim.length), BOS, true);
  const hedefler = new Map(kurallar.map((x) => [x.hedef?.adres ?? null, x.hedef]));
  if (hedefler.size > 1) return null;
  const hedef = hedefler.size === 1 ? [...hedefler.values()][0]! : kanun;
  const maddeler = new Set(kurallar.flatMap((x) => x.maddeler ?? []));
  return hedef === null ? null : { hedef, maddeler: maddeler.size === 1 ? [...maddeler] : null, butunuyle: kurallar.some((x) => x.butunuyle) };
}

// --- bütün -------------------------------------------------------------------------------------------------------------------------

/** Aynı düzenlemenin maddelerini tek kayıtta toplar; «madde anlaşılamadı» ve «tümü» ayrı kayıttır. */
function topla(kurallar: readonly Kural[]): Etkilenen[] {
  const kayitlar = new Map<string, Etkilenen & { kume: Set<string> }>();
  for (const { hedef, maddeler, butunuyle } of kurallar) {
    const bilinen = maddeler !== null && maddeler.length > 0;
    const anahtar = `${hedef?.adres ?? ""}|${hedef?.ad !== undefined && hedef.adres === null ? hedef.ad : ""}|${butunuyle ? "b" : bilinen ? "m" : "?"}`;
    let kayit = kayitlar.get(anahtar);
    if (kayit === undefined) {
      kayit = { adres: hedef?.adres ?? null, ad: hedef?.ad ?? null, maddeler: null, islem: "iptal", butunuyle, iliski: "degisen", simdi: null, kume: new Set() };
      kayitlar.set(anahtar, kayit);
    }
    if (bilinen && !butunuyle) for (const m of maddeler) kayit.kume.add(m);
  }
  return Array.from(kayitlar.values(), ({ kume, ...e }) => ({ ...e, maddeler: kume.size > 0 ? [...kume] : null }));
}

const ASKI_AZAMI = 500;
/** Sonuç bildirebilecek herhangi bir söz, büyük ya da küçük harfle. */
const SONUC_VAR = new RegExp(`(?<![${HARF}])(?:${IPTAL}|redd?[iı]ne|kabul[uü]ne|[${HARF}]+(?:m[ae]s[ıi]|[dt][ıiuü][ğg][ıiuü]|[dt][ıiuü]klar[ıi])n[ae])(?![${HARF}])`, "u");
const OYLANDI = /oy\s?-?\s?(?:b[iı]rl[iı][ğg][iı]|çokluğu)/u;
const BILINMEYEN: Kural = { hedef: null, maddeler: null, butunuyle: false };

export type AymSonucu = {
  /** Künyeden, başlıktaki yazımla (`E: 2025/254, K: 2026/178`); künye yoksa null. */
  esasKarar: string | null;
  /** Ret, «karar verilmesine yer olmadığına» ve yürürlüğü durdurma hükümleri girmez. Okunamayanlar için dosya başına bakın. */
  iptaller: Etkilenen[];
  /** İptalin ileri bir günde yürürlüğe gireceğini söyleyen hüküm, kararın sözüyle; birden çoksa satır satır. */
  erteleme: string | null;
  /** Erteleme iptallerin yalnız bir bölümü için ya da hangileri için olduğu okunamadı: öbür iptaller yayım günü yürürlüğe girer. */
  ertelemeKismi: boolean;
};

/** Okunan bir iptal sözü. `yol`: içinde durduğu bentlerin kimlikleri, dıştan içe. */
type Iptal = { yol: readonly number[]; kurallar: readonly Kural[]; ortuk: boolean; /** «İPTALLERİNE»: tek söz, birkaç kural. */ cogul: boolean; ertelendi: boolean };
const yoldaMi = (yol: readonly number[], ust: readonly number[]): boolean => ust.every((x, i) => yol[i] === x);
const kuralAnahtarlari = ({ hedef, maddeler }: Kural): string[] => (maddeler ?? []).map((m) => `${hedef?.adres ?? ""}|${m}`);

/**
 * Ertelemeleri iptallere bağlar. Süre doğrusaldır: her iptal bir kez ertelenir ve o anda bekleyenlerden düşer; bir bendin altındaki iptaller bekleyenlerin sonunda bitişiktir (bent açıkken okunan her iptal onun altındadır).
 */
class ErtelemeDefteri {
  /** Henüz ertelenmemiş iptaller, metindeki sırayla (arada adıyla ertelenmiş olan kalabilir). */
  private bekleyenler: Iptal[] = [];
  private son: Iptal | undefined;
  private readonly adlilar = new Map<string, { ilk: Iptal; birden: boolean; bekleyenler: Iptal[] }>();

  ekle(iptal: Iptal): void {
    this.son = iptal;
    this.bekleyenler.push(iptal);
    for (const ad of new Set(iptal.kurallar.flatMap(kuralAnahtarlari))) {
      const kayit = this.adlilar.get(ad);
      if (kayit === undefined) this.adlilar.set(ad, { ilk: iptal, birden: false, bekleyenler: [iptal] });
      else {
        kayit.birden = true;
        kayit.bekleyenler.push(iptal);
      }
    }
  }

  /**
   * `yol`daki bentte yazılan ertelemenin iptallerini işaretler; hangileri olduğu belli değilse false döner. Sırasıyla: hükümde adı yazılan madde (`9. maddeye ilişkin iptal hükmünün`), aynı bentteki iptal, üst bendin
   * altındaki iptaller. Birden çok iptalden yalnız «iptal hükümlerinin» hepsini kapsar; tek «İPTALİNE»den sonra yazılmışsa (listenin altındaki ortak cümle) üst bendin iptallerini de kapsar.
   */
  ertele(yol: readonly number[], adli: readonly Kural[], cogul: boolean): boolean {
    const adlar = new Set(adli.flatMap(kuralAnahtarlari));
    if (adlar.size > 0) return this.adiylaErtele(adlar, cogul);
    const { son } = this;
    if (!cogul && son !== undefined && !son.ertelendi && son.yol.length === yol.length && yoldaMi(son.yol, yol)) {
      son.ertelendi = true;
      this.bekleyenler.pop();
      return true;
    }
    const secilen: Iptal[] = [];
    let i = this.bekleyenler.length;
    for (let n = yol.length; n >= 0; n--) {
      const ust = yol.slice(0, n);
      for (; i > 0 && (cogul || secilen.length < 2) && yoldaMi(this.bekleyenler[i - 1]!.yol, ust); i--) if (!this.bekleyenler[i - 1]!.ertelendi) secilen.push(this.bekleyenler[i - 1]!);
      if (secilen.length > 1 || (secilen.length === 1 && (!cogul || secilen[0]!.cogul))) break;
    }
    this.bekleyenler.length = i;
    if (secilen.length === 0) return false;
    if (secilen.length > 1 && !cogul) {
      this.bekleyenler.push(...secilen.reverse());
      return false;
    }
    for (const x of secilen) x.ertelendi = true;
    return true;
  }

  private adiylaErtele(adlar: ReadonlySet<string>, cogul: boolean): boolean {
    const kayitlar = [...adlar].flatMap((ad) => this.adlilar.get(ad) ?? []);
    if (kayitlar.length === 0 || (!cogul && kayitlar.some((x) => x.birden || x.ilk !== kayitlar[0]!.ilk))) return false;
    for (const kayit of kayitlar) {
      for (const x of kayit.bekleyenler) x.ertelendi = true;
      kayit.bekleyenler = [];
    }
    return true;
  }
}

/**
 * Anayasa Mahkemesi kararının iptal ettiği kurallar.
 *
 * Boş `iptaller` «iptal yok» demektir (koşulu dosya başında); öbür her durumda en az bir kayıt vardır.
 * Siyasi partinin mali denetimi ve kapatılması norm denetimi değildir: türü künyede ya da başlıkta yazan karar, kesik de olsa boş döner.
 * @param secenek `tam: false`: metnin kesik olduğu biliniyor. Okunanlara ek olarak hep «okunamadı» kaydı da döner: kesilen yerde başka iptal olabilir.
 */
export function iptalleriBul(metin: string, { tam = true }: { tam?: boolean } = {}): AymSonucu {
  const duz = duzle(metin);
  const kunye = ESAS_KARAR.exec(kucult(duz.slice(0, KUNYE_AZAMI)));
  const esasKarar = kunye === null ? null : `E: ${kunye[1]}, K: ${kunye[2]}`;

  const t = sayfaSatirlariniAt(duz);
  const o = alintilariOrt(t);
  const k = kucult(o);
  const anmalar = anmalariBul(o, k);
  const adlar = new Map<string, string>();
  const adresler = new Map<string, Hedef>();
  for (const { duzenleme } of anmalar) {
    if (duzenleme.ad === null) continue;
    const adres = `tr://${duzenleme.tur}/${duzenleme.no}`;
    if (!adlar.has(adres)) adlar.set(adres, duzenleme.ad);
    const ad = kucult(duzenleme.ad);
    if (!adresler.has(ad)) adresler.set(ad, { adres, ad: duzenleme.ad });
  }
  const ortam: Ortam = { t, tk: kucult(t), o, k, anmalar, adlar, adresler, sonKanun: null, imsiz: true, acilim: 0 };
  const bolum = hukumBolumu(o, k);
  if (partiKarariMi(duz, kunye?.[0]) && iptalSozu(ortam, bolum) + iptalSozu(ortam, { bas: 0, son: t.length, baslikli: false }) === 0) return { esasKarar, iptaller: [], erteleme: null, ertelemeKismi: false };

  const kurallar: Kural[] = [];
  const iptaller: Iptal[] = [];
  const defter = new ErtelemeDefteri();
  /** Deftere yazılmış iptal sayısı: örtük iptal, ardından gelen açık sözle değişebilir; erteleme okununcaya kadar yazılmaz. */
  let yazilan = 0;
  const ertelemeler = new Set<string>();
  let ertelemeBelirsiz = false;
  /** `askida`: sonucu yazılmadan biten kardeş bentlerin kuralları (`A. 3. maddesinin, B. 5. maddesinin, Anayasa’ya aykırı olduklarına ve İPTALLERİNE`); `sonuclu`: açık bentte sonuç yazıldı. */
  const duzeyler: { tur: string; deger: number; kimlik: number; ust: Durum; askida: Kural[]; sonuclu: boolean }[] = [];
  let kimlik = 0;
  let konu: Kural | null | undefined;
  const konuOku = (): Kural | null => (konu === undefined ? (konu = konuKurali(ortam)) : konu); // bir kez aranır: kararda konu satırı olmayabilir
  let durum = BOS;
  let bekleyen = bolum.bas;
  /** Oylaması olup sonuç sözü okunamayan bent: `B. 109. maddesinin İPT@L1NE OYBİRLİĞİYLE`. */
  let sonucsuzBent = false;
  const bentBitti = (son: number): void => {
    const p = k.slice(bekleyen, son);
    if (duzeyler.length > 0 && !duzeyler.at(-1)!.sonuclu && OYLANDI.test(p) && /madde/u.test(p) && !SONUC_VAR.test(p)) sonucsuzBent = true;
  };
  for (const x of olgular(ortam, bolum)) {
    if (x.yer < bekleyen) continue;
    ortam.imsiz = duzeyler.length === 0;
    if (x.tur === "cumle") {
      durum = BOS;
      ortam.sonKanun = null;
      duzeyler.length = 0;
    } else if (x.tur === "im") {
      const { adaylar, satirBasi, ilk } = x.im;
      let duzey = -1;
      let yeniAday: (typeof adaylar)[number] | undefined;
      for (let i = duzeyler.length - 1; i >= 0 && duzey < 0; i--) {
        // Hem harf hem 1 olabilen im yalnız sırası tam geldiyse kardeştir (`h.`, `ı.`, `i.`).
        yeniAday = ilk ? undefined : adaylar.find((a) => a.tur === duzeyler[i]!.tur && ardisik(a.tur, duzeyler[i]!.deger, a.deger, satirBasi && !adaylar.some((z) => z.deger === 1)));
        if (yeniAday !== undefined) duzey = i;
      }
      if (duzey < 0) {
        yeniAday = adaylar.find((a) => a.deger === 1);
        if (yeniAday === undefined || duzeyler.length >= DERINLIK_AZAMI) continue;
      }
      const giris = parcaOku(ortam, bekleyen, x.yer, durum, false);
      if (duzey < 0) {
        durum = giris;
        duzeyler.push({ ...yeniAday!, kimlik: ++kimlik, ust: durum, askida: [], sonuclu: false });
      } else {
        const acik = duzeyler[duzey]!;
        bentBitti(x.yer);
        for (const alt of duzeyler.slice(duzey + 1)) if (acik.askida.length < ASKI_AZAMI) acik.askida.push(...alt.askida);
        if (!duzeyler.at(-1)!.sonuclu && acik.askida.length < ASKI_AZAMI && !OYLANDI.test(k.slice(bekleyen, x.yer)))
          acik.askida.push(...(giris.kusku === "kanun" ? [BILINMEYEN] : giris.kurallar.length > 0 || (giris.kusku === undefined && giris.kanun === acik.ust.kanun) ? giris.kurallar : [{ hedef: giris.kanun, maddeler: null, butunuyle: false }]));
        duzeyler.length = duzey + 1;
        acik.deger = yeniAday!.deger;
        acik.kimlik = ++kimlik;
        acik.sonuclu = false;
        durum = acik.ust;
      }
    } else {
      const yol = duzeyler.map((d) => d.kimlik);
      const parca = parcaOku(ortam, bekleyen, x.yer, durum, true);
      const askida = duzeyler.flatMap((d) => d.askida);
      for (const d of duzeyler) {
        d.sonuclu = true;
        d.askida = [];
      }
      if (x.iptal !== null) {
        const bunlar =
          parca.kurallar.length > 0
            ? parca.kurallar
            : parca.kusku === "kanun"
              ? [BILINMEYEN]
              : [parca.kanun !== null ? { hedef: parca.kanun, maddeler: null, butunuyle: false } : (konuOku() ?? (ortam.sonKanun === null || parca.okunamadi === true ? BILINMEYEN : { ...BILINMEYEN, hedef: ortam.sonKanun }))];
        // `aykırı olduğuna, [üyeler] karşıoyları ve OYÇOKLUĞUYLA, İPTALİNE`: iki söz, tek iptal.
        if (iptaller.at(-1)?.ortuk === true && yoldaMi(iptaller.at(-1)!.yol, yol) && yazilan < iptaller.length) iptaller.pop();
        kurallar.push(...askida, ...bunlar);
        iptaller.push({ yol, kurallar: [...askida, ...bunlar], ortuk: x.iptal === "ortuk", cogul: /ler/.test(k.slice(x.yer, x.son)), ertelendi: false });
      } else if (x.giris) {
        const erteleme = ertelemeOku(ortam, bekleyen, x.son);
        if (erteleme !== null) {
          ertelemeler.add(erteleme);
          const adli = parcaOku({ ...ortam }, bekleyen, x.yer, { ...BOS, kanun: durum.kanun }, true).kurallar;
          for (; yazilan < iptaller.length; yazilan++) defter.ekle(iptaller[yazilan]!);
          if (!defter.ertele(yol, adli, /iptal\sh[üu]k[üu]mleri/u.test(k.slice(bekleyen, x.yer)))) ertelemeBelirsiz = true;
        }
      }
      durum = x.iptal === "ortuk" ? parca : genislet(parca);
    }
    bekleyen = x.son;
  }
  bentBitti(bolum.son);
  for (const y of kurallar) if (y !== BILINMEYEN && y.hedef === null) y.hedef = konuOku()?.hedef ?? null;

  // Okuyucu kendi çıktısını denetler: hükümdeki her «İPTALİNE» bir kayda dönüşmüş, hiç yoksa başka bir sonuç okunmuş olmalıdır.
  const okunan = iptaller.filter((x) => !x.ortuk).length;
  const eksik = !tam || iptalSozu(ortam, bolum) > okunan || sonucsuzBent || !sonucOkundu(ortam, bolum, bekleyen, kunye !== null, kurallar.length > 0) || (kurallar.length === 0 && !iptalYok(ortam, bolum));
  if (eksik) kurallar.push(BILINMEYEN);

  const erteleme = kurallar.length === 0 || ertelemeler.size === 0 ? null : [...ertelemeler].join("\n").slice(0, ALINTI_AZAMI);
  return { esasKarar, iptaller: topla(kurallar), erteleme, ertelemeKismi: erteleme !== null && (eksik || ertelemeBelirsiz || iptaller.some((x) => !x.ertelendi)) };
}

/** İptalsiz bir kararı tek başına açıklayan sonuç: ret, yer olmadığı, ilk inceleme, düşme; bireysel başvuruda kabul edilebilirlik ve ihlal. */
const BILINEN_SONUC = /(?<![a-zçğıöşü])(?:redd?[iı]ne|yer\solmadığına|incelenmes[iı]ne|birleştirilmes[iı]ne|düşmes[iı]ne|kabul\sed[iı]lemez|kabul\sed[iı]leb[iı]l[iı]r|[iı]hlal\sed[iı]l)/u;
/** Bir bendi bitiren büyük harfli söz, önündeki en çok iki sözcükle: ardından noktalama, oylama, gün ya da üye adı gelir. */
const BITIREN_SOZ = /(?<!\p{L})((?:\p{Lu}{2,40}\s){0,2}\p{Lu}{2,40}N[AE])(?=\s?[,;.](?![.”"])|\s?$|\s(?:\d|OY|\p{Lu}\p{Ll}))/gu;
/** İptal anlamına gelmeyen bitiren sözler; küçük harfli ve her ı, i yazılmış (`yayimlanmasina`). Burada olmayanı, `KABULÜNE` ya da `YOK HÜKMÜNDE OLDUĞUNA`, okuyucu tanımıyordur. */
const ZARARSIZ_SOZ =
  /(?:redd?i|(?:incelenme|birleştirilme|düşme|ertelenme|gönderilme|çevrilme|verilme|tebliğ\sedilme|iade\sedilme)si|iadesi|tebliği)ne$|(?:(?:durdurulma|yayimlanma|ayrilma|birakilma)si|olmadi(?:ği|klari)|kabul\sedile(?:mez|bilir)\solduğu)na$|ihlal\sedil(?:me)?diğine$/u;
const YOK_HUKMUNDE = /YOK\sHÜKMÜNDE/u;

/** Kayıt çıkmayan karar gerçekten iptalsiz mi? Hükümde bilinen bir sonuç okunmuş, tanınmayan sonuç yok ve metnin geri kalanında mahkemenin hükmü olabilecek bir «İPTALİNE» yok. Kuşku «iptal yok» sayılmaz. */
function iptalYok(ortam: Ortam, bolum: Bolum): boolean {
  const { bas, son, baslikli } = bolum;
  const k = ortam.k.slice(bas, son);
  if (!BILINEN_SONUC.test(k)) return false;
  const o = ortam.o.slice(bas, son);
  if (YOK_HUKMUNDE.test(o) || (baslikli && /yok\shükmünde/u.test(k))) return false;
  // Başlıksız metinde gerekçe de aralığın içindedir: orada büyük harfli her söz sonuç değildir.
  if (baslikli) for (const m of o.matchAll(BITIREN_SOZ)) if (!ZARARSIZ_SOZ.test(kucult(m[1]!).replace(/ı/g, "i"))) return false;
  return iptalSozu(ortam, { bas: 0, son: bas, baslikli: false }) + iptalSozu(ortam, { bas: son, son: ortam.t.length, baslikli: false }) === 0;
}

/** Hükümdeki, tırnak örtüsüne ve bent ağacına bakmadan sayılan «İPTALİNE» sözleri. */
const IPTAL_SOZU = new RegExp(`(?<![${HARF}])${IPTAL}(?:(?![${HARF}])|(?=oy\\s?(?:bir|çok)))`, "gu");
function iptalSozu({ t, tk: k }: Ortam, { bas, son, baslikli }: Omit<Bolum, "kapandi">): number {
  let n = 0;
  for (const m of k.slice(bas, son).matchAll(IPTAL_SOZU)) {
    const yer = bas + m.index;
    const bitis = yer + m[0].length;
    if ((!baslikli || BUYUK_IPTAL.test(t.slice(yer, bitis))) && kendiIptali(t, k, yer, bitis, baslikli, true)) n++;
  }
  return n;
}

/** Metin kararın sonucunu baştan sona gösteriyor mu? `kalan`: son sonuç sözünün bittiği yer. `kunyeli`: metin bir alıntı değil, kararın kendisidir; o zaman hükmün kapanışı da görünmelidir. */
function sonucOkundu({ o, k }: Ortam, { bas, son, baslikli, kapandi }: Bolum, kalan: number, kunyeli: boolean, iptalVar: boolean): boolean {
  if (kunyeli && !kapandi) return false;
  if (!baslikli) {
    // İlk incelemede verilmiş ret (`… REDDİNE, … karar verilmiştir`) kararın sonucu değildir.
    if (iptalVar) return true;
    const araKararlar = Array.from(k.matchAll(KAPANIS)).map((m) => ({ yer: m.index, ara: m[1] !== undefined }));
    let i = 0;
    for (const m of o.slice(0, son).matchAll(RET)) {
      while (i < araKararlar.length && araKararlar[i]!.yer < m.index) i++;
      if (araKararlar[i]?.ara !== true) return true;
    }
    return false;
  }
  if (kapandi) return true;
  // Kapanışı olmayan hüküm: son sonuçtan sonra yarım bir bent duruyorsa ya da liste virgülle bitiyorsa metin kesiktir.
  if (kalan === bas) return false;
  const artik = k.slice(kalan, son);
  const oylama = [...artik.matchAll(OYLAMA)].at(-1);
  const kuyruk = artik.slice(oylama === undefined ? 0 : oylama.index + oylama[0].length).trim();
  return !/[a-zçğıöşü]{3}|[,;]$/u.test(kuyruk);
}
