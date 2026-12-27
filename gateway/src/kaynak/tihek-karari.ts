// TİHEK Kurul kararı → verilen bölümler (Tur 22). Saf modül: ağ, saat, günlük yok.
//
// VERİLEN: başvurunun konusu, inceleme süreci, ilgili mevzuat, değerlendirme, karar ve ayrılabiliyorsa karşı oy; hepsi kapalı sözlükten geçer (`karar-suzgeci.ts`). VERİLMEYEN: kararın başındaki künye (başvuran, vekil,
// muhatap, adres), heyet, imza ve sayfa altlığı. Gerekçesi ya da kararı tanınmayan belgenin metni hiç verilmez: neyin taraf satırı, neyin gerekçe olduğu bilinmez. Ayrılamayan öbür bölümü metin söyler.
//
// Kararlar sağlık, engellilik, tutukluluk bilgisi taşır; kurumun başvuranı baş harfle yazmasına güvenilmez. Paragrafın satırları süzgeçten önce birleşir: satır sonunda bölünen adın ikinci yarısı yeni bir söz sanılmasın.

import { trKucuk } from "../turkce";
import { AdaptorHatasi } from "./hata";
import { GIZLI, metniDuzenle } from "./kapali-sozluk";
import { sayilariSuz } from "./karar-sayilari";
import { ekSayilariGizle, tihekSozcukleri, yonuGizle } from "./karar-suzgeci";
import { gunGecerliMi } from "./saat-tr";

/** Paragraf ya da bent. `no`: kaynaktaki numarası ve ardındaki boşluk (`12. `, `a) `, `- `); yoksa boş. */
export type Birim = { no: string; metin: string };
export type Bolum = { baslik: string; birimler: Birim[] };

type Tur = "konu" | "surec" | "mevzuat" | "gerekce" | "karar" | "karsiOy";
const BASLIKLAR: Readonly<Record<Tur, string>> = { konu: "Başvurunun konusu", surec: "İnceleme süreci", mevzuat: "İlgili mevzuat", gerekce: "Değerlendirme ve gerekçe", karar: "Karar", karsiOy: "Karşı oy" };

// --- satırlar ---------------------------------------------------------------------------------------------------------------

/** Künyenin son satırlarından; bölümler ondan sonra aranır. */
const KARAR_NO = /^Karar (?:No|Numaras[ıi])(?!\p{L})/iu;
/** Her sayfanın altında yinelenen imza ve iletişim satırının BÜTÜNÜ; küçük harfe çevrilmiş satırda aranır. Etiketin ardında iki nokta aranır: `internet sitesinde yer alan …` cümlenin satırıdır, silinmez. */
const ALTLIK =
  /^(?:bu belge,? (?:güvenli elektronik imza|5070)[^.]{0,160}imzalan(?:mıştır|dı)\.?|(?:(?:belge )?doğrulama (?:kodu|adresi)|(?:kep|internet|web|elektronik ağ)(?: adresi| sitesi)?|e-? ?posta|(?:telefon|tel|faks?|belgegeçer)\.?(?: no)?|ayrıntılı bilgi için|adres) ?:.*)$/u;
/** İki satıra bölünmüş imza satırı. */
const ALTLIK_BASI = /^bu belge,? (?:güvenli elektronik imza|5070)[^.]*$/u;
const ALTLIK_SONU = /^[^.]{0,80}imzalan(?:mıştır|dı)\.?$/u;
/** Ancak altlığa bitişikse altlıktır: tek başına satıra düşmüş `15` cümlenin sayısı olabilir. */
const SAYFA_NO = /^(?:sayfa ?:? ?)?(?:[-–] ?)?[0-9]{1,3}(?: ?\/ ?[0-9]{1,3})?(?: ?[-–])?$/u;
/** Altlıksız sayfa numarası `3 / 4`: aynı toplam en az iki satırda yineleniyorsa. */
const KACTA_KAC = /^[0-9]{1,2} ?\/ ?([0-9]{1,2})$/;
/** Sayfanın son sözüne yapışan sayfa numarası: `koruma altına3 / 4`. */
const YAPISIK_SAYFA = /(?<=\p{Ll}{2})[0-9]{1,2} \/ [0-9]{1,2}$/u;
/** Kişiyi ya da yerini yazan etiketli satır; bölümlerin içinde yinelenirse de verilmez. Etiketten başka sözü olan satır (`Başvuran, dilekçesinde özetle:`) değildir. `Adres` tek yoldan okunur: `Ad` + `res` de olsa süre her yinelemede katlanırdı. */
const TARAF = /^(?:(?:Başvuran|Başvurucu|Başvuru Sahibi|Mağdur|Şik[aâ]yetçi|Muhatap|Vek[iİ]l|Temsilci|Raportör|Adres)(?:\p{Ll}{1,6})?(?: ?[/,] ?| ve | |$)(?:(?:Kurum|Kişi|Vekil|Temsilci|Kuruluş|Adres|Unvan|Ad(?!res)|Soyad)(?:\p{Ll}{1,6})?(?: ?[/,] ?| ve | |$))*):/iu;
/** Karşı oy sayfasının başında yinelenen künye satırı; yalın gün ancak ondan hemen sonraysa öyledir. */
const YINELENEN = /^(?:Başvuru|Karar|Toplantı) [^:]{2,30}: ?[0-9][ 0-9./-]*$/iu;
const YALIN_GUN = /^[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{4}$/;
/** Bölümün içindeki taraf satırının yerine geçer: sözlükte olmayan söz, verilen metinde `[…]` olur. */
const TARAF_YERINE = "Qx";
/** Yalnız büyük harfle başlayan sözler: imzadaki ad ya da adlar. */
const AD_SATIRI = /^(?:\p{Lu}[\p{L}.]*(?: |$)){1,40}$/u;
/** Hükmün son sözü (`REDDİNE`, `TEBLİĞİNE`): böyle biten satır ad sayılmaz. */
const HUKUM_SONU = /(?:[ıiuü]n[ae]|m[ae]s[ıi])$/u;
const UNVAN = String.raw`(?:(?:kurul )?(?:(?:[ıi]{2}\.?|ikinci|2\.) )?başkan[ıi]?(?: v\.?| vekili| yardımcısı)?|(?:kurul )?üyes?i?|raportör|uzman)`;
/** Yalnız unvandan oluşan imza satırı, küçük harfli; ad önceki ya da sonraki satırdadır. */
const IMZA = new RegExp(`^(?:${UNVAN}(?: ?\\([^)]{0,30}\\))?(?: |$)){1,12}$`, "u");
const imzaMi = (x: string): boolean => IMZA.test(trKucuk(x));
/** Karardan sonraki yazının, bölüm sayılmayan başlığı: `AYRIK OY`, `EK GEREKÇE`. */
const EK_BASLIK = /^(?:ayrık|ayrışık|farklı|ek|değişik|azınlık|azlık|muhalif|katılma|karşı) ?(?:oy|gerekçe|görüş|şerh)\p{L}*(?: yazısı| gerekçesi)?$/u;
const ekBaslikMi = (x: string): boolean => /^\p{Lu}/u.test(x) && EK_BASLIK.test(trKucuk(x));
/** Cümlesi ya da bendi süren satır; imzadaki ad böyle bitmez. */
const CUMLE_SONU = /[.,;:!?”")]$/u;

const ONEK = /^(?:(?:[IVX]{1,5}|[0-9]{1,2}|[A-H]) ?[.)\-–]{1,2} ?)?/u;
const HARF_HARF = /^(?:\p{Lu} )+\p{Lu}$/u;
/** Numarasız ve küçük harfli yazılsa da başlık olan satırın bütünü. */
const TAM_BASLIK =
  /^(?:başvuru(?:nun)? (?:konusu|özeti|süreci)|(?:başvuru )?inceleme süreci|ilgili (?:mevzuat|hukuk)|değerlendirme(?: ve gerekçe)?|gerekçe|(?:kurul )?karar[ıi]?|sonuç(?: ve karar)?|hüküm|karşı ?oy(?: gerekçesi| yazısı)?|muhalefet şerhi)$/u;
const BASLIK_YAZIMI = /^\p{Lu}\p{L}+(?:[ ,/]+(?:\p{Lu}\p{L}+|ve|ile|\([^)]{0,30}\)))*$/u;
/** Metni başlığıyla aynı satırda: `I. BAŞVURU KONUSU: Başvuru, …`. */
const SATIR_ICI = /^([^:]{4,60}?) ?: ?(\S.*)$/u;
const BASLIK_AZAMI = 90;

/**
 * Başlık satırının türü; başlık değilse `null`. Başlık bütünüyle büyük harflidir; ya da önceki söz bitmiş, sonraki satır cümleyi sürdürmüyorken `TAM_BASLIK`tır ya da Roma rakamlı/harflidir ve her sözcüğü büyük harfle başlar.
 * Numarasız ve `TAM_BASLIK` olmayan konu, süreç ve mevzuat başlığının ardında paragraf numarası durmalıdır: künyedeki `… SAVUNMA SANAYİİ BAŞKANLIĞI` başlık değildir. `onceki`: önceki satır, o da başlıksa boş.
 */
function baslikTuru(satir: string, onceki: string, sonraki: string, ilk: boolean): Tur | null {
  if (satir.length > BASLIK_AZAMI) return null;
  const onek = ONEK.exec(satir)![0];
  const ham = satir.slice(onek.length).replace(/[ :.–-]+$/u, "");
  const s = HARF_HARF.test(ham) ? ham.replaceAll(" ", "") : ham;
  const buyuk = /^\p{Lu}{2}/u.test(s) && !/\p{Ll}/u.test(s);
  const k = trKucuk(s).replace(/â/g, "a").replace(/î/g, "i");
  const tam = TAM_BASLIK.test(k);
  if (!buyuk) {
    const ayri = (ilk || onceki === "" || CUMLE_SONU.test(onceki) || imzaMi(onceki) || (AD_SATIRI.test(onceki) && turu(k) === "karsiOy")) && !/^\p{Ll}{2}/u.test(sonraki);
    return ayri && BASLIK_YAZIMI.test(s) && (tam || /^[A-Z]/.test(onek)) ? turu(k) : null;
  }
  const tur = turu(k);
  if (onek !== "" || tam || tur === null || !/^(?:konu|surec|mevzuat)$/.test(tur)) return tur;
  const no = /^([0-9]{1,3})[.)]/.exec(sonraki)?.[1];
  return no !== undefined && (!ilk || no === "1") ? tur : null;
}

/** Metniyle aynı satırda duran başlık → ikisi; değilse `null`. Paragraf numarası (`5. Talep: …`) başlık öneki değildir; öneksiz başlık bütünüyle büyük harfli bir `TAM_BASLIK`tır. */
function satirIci(x: string, onceki: string): [string, string] | null {
  const e = SATIR_ICI.exec(x);
  if (e === null) return null;
  const onek = ONEK.exec(e[1]!)![0];
  const ham = e[1]!.slice(onek.length);
  if (/^[0-9]/.test(onek) || !(TAM_BASLIK.test(trKucuk(ham)) ? onek !== "" || !/\p{Ll}/u.test(ham) : onek !== "" && !/\p{Ll}/u.test(ham))) return null;
  return baslikTuru(e[1]!, onceki, e[2]!, false) === null ? null : [e[1]!, e[2]!];
}

const SOZDE = (sozler: string): RegExp => new RegExp(`(?<!\\p{L})(?:${sozler})(?!\\p{L})`, "u");
const SUREC = SOZDE("süre[cç]\\p{L}{0,3}|inceleme\\p{L}{0,4}|görüş(?:ü|ler|leri)?|savunma(?:s[ıi]|lar|lar[ıi])?|tespit(?:i|ler|leri)?");
const KONU = SOZDE("konu(?:su|lar|lar[ıi])?|iddia(?:s[ıi]|lar|lar[ıi])?|olay(?:[ıi]|lar|lar[ıi])?|olgu(?:su|lar|lar[ıi])?|şikayet(?:i|ler|leri)?|tale(?:p|bi|pler|pleri)|özet[ıi]?");

function turu(k: string): Tur | null {
  if (/^(?:karşı ?oy|muhalefet|azlık oyu)(?!\p{L}*\s(?:ve|ile)(?!\p{L}))/u.test(k)) return "karsiOy";
  if (/^(?:(?:nihai |kurul )?karar[ıi]?|(?:sonuç|hüküm|karar)(?: ve (?:karar|sonuç|kanaat|hüküm))?)$/u.test(k)) return "karar";
  if (/(?<!\p{L})(?:değerlendir|gerekçe)|^(?:esas[ıi]n )?incele(?:me|nmesi)$/u.test(k)) return "gerekce";
  if (/(?<!\p{L})mevzuat|ilgili hukuk|hukuki (?:çerçeve|dayanak)/u.test(k)) return "mevzuat";
  return SUREC.test(k) ? "surec" : KONU.test(k) ? "konu" : null;
}

// --- paragraflar --------------------------------------------------------------------------------------------------------------

/** Numara rakama bitişikse (`6.20/4/2016 tarihli`, `7.6701 sayılı`) ardında tarih ya da dört haneli kanun numarası durmalıdır; satırın kendisi tarihse (`TARIHLE`) numara değildir. */
const SAYILI = /^([0-9]{1,3})(?:[.)]|\.?[-–])(?: ?(?=[\p{Lu}“"‘'(«])| (?=[0-9])|(?=[0-9]{1,2} ?[./-] ?[0-9]{1,2} ?[./-] ?[0-9]{4}(?![0-9])|[0-9]{4} ))/u;
const TARIHLE = /^[0-9]{1,2} ?[./-] ?[0-9]{1,2} ?[./-] ?[0-9]{4}(?![0-9])/u;
const HARFLI = /^(\p{L})([.)]) ?(?=\S)/u;
const MADDE_IMI = /^[-–•*▪·] ?(?=\S)/u;
const ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz";
/** Satır başına düşmüş `3. Asliye …`, `7. Maddesi` paragraf numarası değildir. */
const SIRALI_SOZ = /^(?:asliye|sulh|ağır|idare|vergi|iş |icra|aile|tüketici|çocuk|bölge|hukuk|ceza|daire|noter|madde|fıkra|bent|bend|bölüm|kısım|genel|yarg[ıi]|sınıf|derece|sokak|cadde|kat |numara|protokol|gün|ay |yıl|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)/u;

/** Kararın bentlerden sonraki son cümlesi: `4/3/2026 tarihinde … karar verildi.` */
const KAPANIS = /^[0-9]{1,2}(?: ?[./-] ?[0-9]{1,2} ?[./-] ?| \p{L}{4,7} )[0-9]{4} (?:tarih|gün)/u;

/** Satırlar → paragraf ve bentler. Numara ancak sıradakiyse numaradır: bölünmüş cümlenin satır başına düşen sayısı ya da adın baş harfi sayılmaz. */
function birimler(satirlar: readonly string[], sayac: { ana: number }, kararMi: boolean): Birim[] {
  const cikti: Birim[] = [];
  let alt = 0;
  let harf = -1;
  for (const [s, satir] of satirlar.entries()) {
    const sayi = SAYILI.exec(satir);
    const harfli = HARFLI.exec(satir);
    let no: string | null = null;
    let ham = satir;
    if (kararMi && KAPANIS.test(satir)) no = "";
    else if (sayi !== null && !TARIHLE.test(satir) && !SIRALI_SOZ.test(trKucuk(satir.slice(sayi[0].length)))) {
      const n = Number(sayi[1]);
      // Numarası atlanmış ya da okunamamış paragraftan sonra bölme durmasın: ondan önceki söz bitmişse en çok üç ileri gidilir.
      // Konusu ayrılamamış kararın ilk bölümü ilk numarayla başlamaz.
      if (n === sayac.ana + 1 || (sayac.ana === 0 && s === 0 && n < 10) || (sayac.ana > 0 && n > sayac.ana && n <= sayac.ana + 3 && CUMLE_SONU.test(satirlar[s - 1] ?? ""))) [sayac.ana, no] = [n, `${n}. `];
      else if (/^\p{Lu}/u.test(satir.slice(sayi[0].length)) && (n === 1 || (alt > 0 && n === alt + 1))) [alt, no] = [n, `${n}. `];
      if (no !== null) ham = satir.slice(sayi[0].length);
    } else if (harfli !== null && (/\p{Ll}/u.test(harfli[1]!) || (kararMi && harfli[2] === "."))) {
      const i = ALFABE.indexOf(trKucuk(harfli[1]!));
      if (i === 0 || (harf >= 0 && i > harf && i <= harf + 2)) {
        [harf, no, ham] = [i, `${harfli[1]}${harfli[2]} `, satir.slice(harfli[0].length)];
      }
    } else if (MADDE_IMI.test(satir)) [no, ham] = ["- ", satir.replace(MADDE_IMI, "")];
    const son = cikti.at(-1);
    if (no !== null || son === undefined) cikti.push({ no: no ?? "", metin: ham });
    else son.metin += ` ${ham}`;
  }
  return cikti;
}

// --- bölümler -----------------------------------------------------------------------------------------------------------------

/** `oy birliğiyle`, `oyçokluğu`, `oyların çoğunluğuyla`. */
const OY = "oy(?:lar[ıi]n)?\\s?(?:birli|çoklu|çoğunlu)[kğ]";
const OYLA = new RegExp(OY, "u");
const GUNUNDE = /[0-9]{4}\s(?:tarihinde|gününde|günü)(?!\p{L})/u;
/** Karardan sonra durup söylenmesi gerekmeyen satır: imzadaki şerh, sonraki sayfanın başı, ek listesi. */
const SESSIZ = /^(?:\(?(?:karşı ?oy(?: yazısı| gerekçesi| şerhi)?(?: ektedir| eklidir)?|muhalif(?: üye)?|çekimser|izinli|raporlu|katılmadı)\)?\.?|ek(?:ler)? ?:.*(?:karşı ?oy|sayfa|adet)[^,;]*|t\. ?c\.?|türkiye insan hakları ve eşitlik kurumu(?: başkanlığı)?|kurul kararı|(?:\p{L}+ ){0,4}:? ?https?:\S*)$/u;

/** İmzadaki ad: her sözü büyük harfle başlar, sözlükte hiçbiri yoktur, hüküm gibi bitmez. */
const adMi = (x: string): boolean => AD_SATIRI.test(x) && !/[.,;:]$/.test(x) && !ekBaslikMi(x) && !HUKUM_SONU.test(trKucuk(x)) && !/\p{L}/u.test(tihekSozcukleri(x));

/**
 * İmza bloğunun satırları: unvanlar ve onlara bitişik adlar. Ardındaki satır cümleyi sürdüren `Başkanı` imza değildir; önündeki satırın cümlesi bitmemişken (ad da unvan da değilken) gün ve oy taşıyan «karar
 * verildi» daha ilerideyse de değildir: imza oylamadan önce gelmez. Unvana bitişik olmayan ad satırında en az iki söz aranır.
 */
function imzalar(satirlar: readonly string[]): Set<number> {
  const at = new Set<number>();
  const unvanlar = satirlar.map(imzaMi);
  const oylama = unvanlar.includes(true) ? oylamaSonu(satirlar.join("\n")) : -1;
  let ardi = 0; // satırdan sonraki satırın birleşik metindeki yeri
  satirlar.forEach((x, i) => {
    ardi += x.length + 1;
    if (!unvanlar[i] || /^\p{Ll}/u.test(satirlar[i + 1] ?? "")) return;
    const once = satirlar[i - 1] ?? "";
    if (ardi < oylama && once !== "" && !CUMLE_SONU.test(once) && !unvanlar[i - 1] && !adMi(once)) return;
    at.add(i);
    for (const yon of [-1, 1]) for (let j = i + yon; satirlar[j] !== undefined && (yon === -1 && j === i - 1 ? true : satirlar[j]!.includes(" ")) && adMi(satirlar[j]!); j += yon) at.add(j);
  });
  return at;
}
const imzasiz = (satirlar: readonly string[]): string[] => {
  const at = imzalar(satirlar);
  return satirlar.filter((_, i) => !at.has(i));
};

/** Gün ve oy taşıyan son «karar verildi»nin bittiği yer; yoksa -1. */
function oylamaSonu(m: string): number {
  const kucuk = trKucuk(m);
  return [...kucuk.matchAll(/karar\sveril(?:di|miştir)(?!\p{L})\.?/gu)].reduce((son, e) => {
    const once = kucuk.slice(Math.max(0, e.index - 250), e.index);
    return GUNUNDE.test(once) && OYLA.test(once) ? e.index + e[0].length : son;
  }, -1);
}

/**
 * Kararın satırları: ilk imzadan (o yoksa ek yazının başlığından) önceki, gün ve oy taşıyan SON «karar verildi»de biter. İlki değil: hüküm eski bir kararı anabilir, iki ayrı oylama yazabilir. Ardında iki nokta varsa bentler ondan sonradır, imzaya kadar sürer. Öyle bir söz yoksa yine imzaya kadardır; imza da yoksa son «karar verildi»de biter.
 * `artan`: kesilen yerden sonra imzadan başka söz kaldı mı? Kalan her satır söylenir: hüküm bendi sessizce düşmez. `bitti`: oylama ve ardından imza ya da ek başlık var.
 */
function kararSatirlari(satirlar: readonly string[]): { govde: string[]; artan: boolean; bitti: boolean } {
  const imza = imzalar(satirlar);
  const ilk = satirlar.findIndex((x, i) => i > 0 && (imza.has(i) || ekBaslikMi(x)));
  const sinir = ilk === -1 ? satirlar.length : ilk;
  const m = satirlar.slice(0, sinir).join("\n");
  const oylama = oylamaSonu(m);
  const verildi = [...m.matchAll(/karar\sveril(?:di|miştir)(?!\p{L})\.?/giu)].at(-1);
  const verildiSonu = verildi === undefined ? m.length : verildi.index + verildi[0].length;
  const son = oylama !== -1 ? (ilk !== -1 && /^ ?:/.test(m.slice(oylama)) ? m.length : oylama) : ilk === -1 || m.slice(verildiSonu).split("\n").every((x) => x === "" || adMi(x)) ? verildiSonu : m.length;
  const kalan = imzasiz([...m.slice(son).split("\n"), ...satirlar.slice(sinir)]);
  const artan = kalan.some((x, i) => /\p{L}/u.test(x) && !SESSIZ.test(trKucuk(x)) && !(x.includes(" ") && adMi(x)) && !(/^Ek(?:ler)? ?:/u.test(kalan[i - 1] ?? "") && !HUKUM_SONU.test(trKucuk(x)) && !/\p{L}/u.test(tihekSozcukleri(x))));
  // Oylama cümlesi yoksa imzaya bitişik gizli satır ad değil hüküm olabilir: `… HAVALESİ`.
  const hukumsu = oylama === -1 && satirlar.some((x, i) => imza.has(i) && !imzaMi(x) && /s[ıi]$/u.test(trKucuk(x)));
  return { govde: m.slice(0, son).split("\n"), artan: artan || hukumsu, bitti: oylama !== -1 && ilk !== -1 };
}

/** Künyeden sonraki satırlar: altlık ve yinelenen künye satırı çıkarılmış, başlıkla aynı satırdaki metin ayrılmış. Yalnız bütün satır çıkar. */
function govdeSatirlari(metin: string): string[] {
  const hepsi = metniDuzenle(metin).split("\n").map((x) => x.replace(YAPISIK_SAYFA, "")).filter((x) => x !== "");
  const s = hepsi.slice(hepsi.findIndex((x) => KARAR_NO.test(x)) + 1);
  const kucuk = s.map(trKucuk);
  const altlik = kucuk.map((x, i) => ALTLIK.test(x) || (ALTLIK_BASI.test(x) && ALTLIK_SONU.test(kucuk[i + 1] ?? "")) || (ALTLIK_SONU.test(x) && ALTLIK_BASI.test(kucuk[i - 1] ?? "")));
  const toplamlar = s.flatMap((x) => KACTA_KAC.exec(x)?.[1] ?? []);
  const cikar: boolean[] = [];
  s.forEach((x, i) => {
    const kac = KACTA_KAC.exec(x)?.[1];
    const sayfa = SAYFA_NO.test(trKucuk(x)) && (altlik[i + 1] === true || altlik[i - 1] === true || (cikar[i - 1] === true && SAYFA_NO.test(trKucuk(s[i - 1]!))) || toplamlar.filter((n) => n === kac).length > 1);
    cikar.push(altlik[i]! || sayfa || YINELENEN.test(x) || (YALIN_GUN.test(x) && (YINELENEN.test(s[i - 1] ?? "") || TARAF.test(s[i - 1] ?? ""))));
  });
  return s.filter((_, i) => !cikar[i]).flatMap((x, i, l) => (TARAF.test(x) ? [TARAF_YERINE] : (satirIci(x, l[i - 1] ?? "") ?? [x])));
}

type Cozulen = { bolumler: Bolum[]; konusuz: boolean; ekYazi: boolean };
/** `konusuz`: ilk bölüm başvurunun konusu değil ya da ilk paragrafla başlamıyor. `ekYazi`: kararın bittiği yerden sonra imzadan başka bir söz var. */
function coz(metin: string): Cozulen {
  const s = govdeSatirlari(metin);
  const basliklar: { i: number; tur: Tur }[] = [];
  s.forEach((x, i) => {
    const tur = baslikTuru(x, basliklar.at(-1)?.i === i - 1 ? "" : (s[i - 1] ?? ""), s[i + 1] ?? "", basliklar.length === 0);
    if (tur !== null) basliklar.push({ i, tur });
  });
  const okunamadi = new AdaptorHatasi("ayristirma_kaymasi", "bolumler_okunamadi");
  const gerekce = basliklar.find((b) => b.tur === "gerekce");
  const bas = basliklar.find((b) => b.tur !== "karar" && b.tur !== "karsiOy");
  const karsiOylar = (karar: number): number[] => basliklar.filter((b) => b.tur === "karsiOy" && b.i > karar).map((b) => b.i);
  const kararlar = basliklar.filter((b) => b.tur === "karar" && gerekce !== undefined && b.i > gerekce.i);
  const ilkKarsiOy = kararlar.length === 0 ? Infinity : (karsiOylar(kararlar[0]!.i)[0] ?? Infinity);
  // Oylaması ve imzası bitmiş kararın ardındaki «SONUÇ» başka bir yazınındır.
  let karar: { i: number } | undefined;
  for (const b of kararlar.filter((x) => x.i < ilkKarsiOy)) {
    if (karar !== undefined && kararSatirlari(s.slice(karar.i + 1, b.i)).bitti) break;
    karar = b;
  }
  if (gerekce === undefined || karar === undefined || bas === undefined) throw okunamadi;
  // Gerekçede alıntılanan karar da başlık, oylama ve imza taşıyabilir: seçilenden sonraki başlığın altında da hüküm varsa hangisinin Kurulun kararı olduğu bilinmez.
  const secilen = karar.i;
  const belirsiz = kararlar.some((b, n) => {
    const x = s.slice(b.i + 1, Math.min(kararlar[n + 1]?.i ?? s.length, karsiOylar(b.i)[0] ?? s.length));
    const bentli = x.some((y) => /[iİıuü]n[ae],$/iu.test(y));
    return b.i > secilen && (b.i < ilkKarsiOy ? bentli || oylamaSonu(x.join("\n")) !== -1 : bentli && kararSatirlari(x).bitti);
  });
  if (belirsiz) throw okunamadi;

  const bolumler: Bolum[] = [];
  const sayac = { ana: 0 };
  const ekle = (tur: Tur, satirlar: readonly string[]): void => {
    const b = birimler(satirlar, tur === "karsiOy" ? { ana: 0 } : sayac, tur === "karar");
    if (b.length === 0) return;
    const var_ = bolumler.find((x) => x.baslik === BASLIKLAR[tur]);
    if (var_ === undefined) bolumler.push({ baslik: BASLIKLAR[tur], birimler: b });
    else var_.birimler.push(...b);
  };
  const govde = basliklar.filter((b) => b.i >= bas.i && b.i < karar.i && b.tur !== "karar" && b.tur !== "karsiOy");
  govde.forEach((b, n) => ekle(b.tur, s.slice(b.i + 1, govde[n + 1]?.i ?? karar.i)));
  const { govde: kararin, artan } = kararSatirlari(s.slice(karar.i + 1, Math.min(ilkKarsiOy, s.length)));
  ekle("karar", kararin.filter((x) => x !== ""));
  const oylar = karsiOylar(karar.i);
  oylar.forEach((i, n) => ekle("karsiOy", imzasiz(s.slice(i + 1, oylar[n + 1] ?? s.length))));
  if (!bolumler.some((b) => b.baslik === BASLIKLAR.karar)) throw okunamadi;
  const ilkNo = /^[0-9]+/.exec(bolumler[0]!.birimler[0]!.no)?.[0] ?? "1";
  return { bolumler, konusuz: bas.tur !== "konu" || ilkNo !== "1", ekYazi: artan };
}

/**
 * Süzülmemiş bölümler. Verilecek metin `tihekKararMetni`dir.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`bolumler_okunamadi`: gerekçenin ya da kararın yeri bulunamadı.
 */
export const tihekBolumleri = (metin: string): Bolum[] => coz(metin).bolumler;

// --- karar tarihi ----------------------------------------------------------------------------------------------------------------

const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
const TARIH = String.raw`([0-9]{1,2})(?: ?[./-] ?([0-9]{1,2}) ?[./-] ?| (\p{L}{4,7}) )((?:19|20)[0-9]{2})(?![0-9])`;
const KARAR_TARIHI = new RegExp(`(?<![0-9])${TARIH} (?:tarihinde|gününde|günü)(?!\\p{L})((?:(?!${TARIH}).){0,200}?)karar veril(?:di|miştir)`, "giu");
/** Günün ile «karar verildi»nin arasında durabilenler. Başka söz varsa gün kararın değil, anılan işlemin olabilir: `… tarihinde yapılan başvurunun reddine`. */
const ARADAKI = new RegExp(`(?:(?!başvuru|karar|işlem|yapılan|verilen)[^.;]){0,160}?(?:karşı ?oy|muhalefet)\\p{L}*(?: ile)?|(?:(?:yapılan|gerçekleştirilen) )?(?:kurul )?toplantı(?:da|s[ıi]nda)|kurul(?:umuz)?ca|(?:mevcudun )?${OY}\\p{L}*(?: ile)?|[\\s,]`, "gu");
const TOPLANTI = new RegExp(`^Toplantı Tarihi[^:]{0,12}: ?${TARIH}`, "imu");

/** Eşleşen gün → `gg.aa.yyyy`; takvimde yoksa `null`. */
function gunYaz(e: RegExpExecArray): string | null {
  const [gun, ay, yil] = [Number(e[1]), e[2] === undefined ? AYLAR.indexOf(trKucuk(e[3]!)) + 1 : Number(e[2]), Number(e[4])];
  return gunGecerliMi(yil, ay, gun) ? `${String(gun).padStart(2, "0")}.${String(ay).padStart(2, "0")}.${yil}` : null;
}

/** Kararın son cümlesinde yazan gün (`4/3/2026 tarihinde … karar verildi`). Yazmıyorsa, takvimde yoksa, birbirinden farklı iki gün yazıyorsa, günün ardında başka söz varsa ya da künyedeki toplantı gününü tutmuyorsa `null`: hangisinin doğru olduğu bilinmez. */
function kararTarihi(metin: string, karar: string): string | null {
  const adaylar = [...karar.matchAll(KARAR_TARIHI)];
  const gunler = new Set(adaylar.map(gunYaz));
  const gun = gunler.size === 1 && adaylar.some((e) => trKucuk(e[5]!).replace(ARADAKI, "") === "") ? [...gunler][0]! : null;
  const t = TOPLANTI.exec(metniDuzenle(metin));
  return gun !== null && t !== null && gunYaz(t) !== gun ? null : gun;
}

// --- verilen metin -----------------------------------------------------------------------------------------------------------------

/** Tek paragraf → yalnız kapalı sözlükteki sözcükler ve tanınan türden sayılar. */
export const tihekSuz = (metin: string): string => yonuGizle(ekSayilariGizle(sayilariSuz(tihekSozcukleri(metin)), metin));

/** Kısaltılan özetin sonu (`adaptorler/tihek.ts: kisaOzet`). */
export const KISALTILDI = " [kısaltıldı]";
/** Kurumun yazdığı karar türleri; ardında özet ya da hiçbir şey durur. Bilinmeyen tür süzgeçten geçer: kısa ya da iki noktalı olması bir sözü tür yapmaz, ad da öyle yazılabilir. */
const KARAR_TURU = /^(?:İhlal Yapıl(?:dığ|madığ)ına|İncelenemezlik|Karar Verilmesine Yer Olmadığına)(?:: |$)/u;
/**
 * Künyenin `daire`si (`karar türü: özet`) süzgeçten geçer; süzülmüş olan değişmez. Listeden gelen tür de, özeti süzülmeden saklanmış kayıt da (30 gün durur) buradan geçer. Yalnız `KARAR_TURU` olduğu gibi kalır: sözlük
 * «İhlal» sözünü de gizlerdi.
 */
export function tihekKunyesiniSuz(daire: string): string {
  const tur = KARAR_TURU.exec(daire)?.[0] ?? "";
  const ozet = daire.slice(tur.length);
  const son = ozet.endsWith(KISALTILDI) ? KISALTILDI : "";
  return tur + tihekSuz(ozet.slice(0, ozet.length - son.length)).replaceAll(`[${GIZLI}]`, GIZLI) + son; // maskelenmiş e-posta (`[EPOSTA]`) çift ayraçla kalmasın
}

const KARSI_OY_YOK = `## ${BASLIKLAR.karsiOy}\nKarar oy çokluğuyla alınmış; karşı oy yazısı belgede ayrılamadı, verilmedi.`;

const KONU_YOK = String.raw`Başvurunun konusu ayrılamadı, verilmedi.`;
const EK_YAZI_YOK = String.raw`Kararın tarih ve oy yazan son cümlesinden sonraki yazı (ek gerekçe, görüş ya da başka bir hüküm) ayrılamadı, verilmedi.`;

/** Kararın verilecek metni: varsa ilk satırda karar tarihi, ardından bölümler kapalı sözlükten geçmiş hâliyle. Her paragraf ayrı süzülür, numarası kaynaktakidir. Ayrılamayan konu (en başta), karardan sonraki yazı ve oy çokluğuyla alınan karardaki karşı oy söylenir. */
export function tihekKararMetni(metin: string): string {
  const { bolumler, konusuz, ekYazi } = coz(metin);
  const karar = bolumler.find((b) => b.baslik === BASLIKLAR.karar)!.birimler.map((b) => b.metin).join(" ");
  const tarih = kararTarihi(metin, karar);
  const yazilan = bolumler.flatMap(({ baslik, birimler: b }) => {
    const govde = yonuGizle(ekSayilariGizle(sayilariSuz(b.map((x) => x.no + tihekSozcukleri(x.metin).trim()).join("\n")), b.map((x) => x.metin).join("\n")));
    return /\p{L}/u.test(govde) ? [`## ${baslik}\n${govde}`] : [];
  });
  const karsiOysuz = /oy(?:lar[ıi]n)? ?(?:çoklu|çoğunlu)[kğ]/u.test(trKucuk(karar)) && !yazilan.some((x) => x.startsWith(`## ${BASLIKLAR.karsiOy}\n`));
  return [...(konusuz ? [KONU_YOK] : []), ...(tarih === null ? [] : [`Karar tarihi: ${tarih}`]), ...yazilan, ...(karsiOysuz ? [KARSI_OY_YOK] : []), ...(ekYazi ? [EK_YAZI_YOK] : [])].join("\n\n");
}
