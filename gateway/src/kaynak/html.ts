// HTML → metin ve bağlantı çıkarıcısı (Python `adapters-tr/hukuk_tr/kodlama.py` 200–992. satırlarının portu; Cloudflare çıkışı, Task 2).
//
// DAVRANIŞ KAYNAĞI PYTHON'DUR. Bu modül kodlama.py'nin "HTML → metin ve bağlantı çıkarımı" bölümünü satır satır taşır; sabitler, hata `sebep`/`ayrinti`
// dizgeleri ve durum makinesi aynıdır. `HTMLRewriter` KULLANILMAZ: ağaç kurma kuralları farklıdır (örtük kapanış, foster parenting, biçim penceresi).
// Doğruluk ölçütü: `gateway/test/kaynak/altin/html.json` (Python'dan üretilen altın kayıtlar; `adapters-tr/tools/altin_html.py`) %100 eşleşmelidir.
//
// Tasarım (kodlama.py modül notunun özeti):
// - Ağaç YOK. Standart kütüphanenin `html.parser.HTMLParser` AKIŞ belirteçleyicisi (CPython 3.12.12, `convert_charrefs=True`) aşağıda `AkisAyristirici`
//   olarak birebir taşınır; üstüne `Ayrisici` yalnız açık öğelerin AD yığınını (`yigin`) ve ad başına açık sayısını (`sayac`) tutan, her başlangıç/bitiş
//   etiketinde amortize O(1) çalışan olay işleyicisini koyar. Örtük kapanışlar ve biçim öğesi kapanışları yığının en üstündeki sabit sayıda öğeye bakar
//   (`ORTUK_PENCERE`, `BICIM_PENCERESI`): pencere yalnız yığının doğruluğunu etkiler, maliyeti sınırlar.
// - Doğrusallık: girdi `HTML_BESLEME_PARCASI` (64 KiB) parçalarla beslenir ve her beslemeden sonra ayrıştırıcının TAMAMLAYAMADIĞI tamponuna bakılır;
//   tek bir yapı (etiket, yorum, bildirim, CDATA, bitiş etiketi) `HTML_YAPI_AZAMI_KARAKTER`'i (1 MiB) aşarsa `ayristirma`/`html_yapi_cok_buyuk`.
//   Düzenli ifadelere hiçbir zaman ≈ `HTML_YAPI_AZAMI_KARAKTER + HTML_BESLEME_PARCASI` karakterden uzun pencere verilmez.
// - Boyut tavanı `HTML_AZAMI_KARAKTER` (8 000 000): aşılırsa `ayristirma`/`html_cok_buyuk`, ayrıştırıcıya gidilmez.
// - Boyutlar KOD NOKTASI (Python `len(str)`) olarak sayılır, UTF-16 birimi olarak değil: yıldız-düzlem karakterler Python'daki gibi tek karakterdir.
//
// Taşınmayanlar (görev tanımı): Python'daki asenkron ve yürütücü sarmalayıcıları (`html_metne_asenkron`, `HTML_YURUTUCU`...): tek iş parçacıklı
// Worker'da senkron çağrılır. İptal işaretçisi (`iptal`) ve `HtmlIptal` yine de korunur (Python `_Iptal`; testlerde ve ileride bir zaman denetimi için).
//
// Sapma notu (tek, bilinçli): `htmlBaglantilari*` çiftleri Python'daki gibi `[href, metin]` sırasındadır (görev şablonundaki `[metin, href]` etiketi
// Python davranışıyla çelişir; Python davranış kaynağıdır). `htmlBaglantilariSinirli` görev arayüzündeki imzayı (`(html, azami)` → liste) verir; Python'un
// `(bağlantılar, kesildi)` dönüşü ve `kabul` süzgeci `htmlBaglantilariSinirliAyrintili`'dedir (Resmî Gazete fihristi `kesildi` bayrağına ihtiyaç duyar).

import { gomuluJson } from "../gomulu-json";
import varliklarJson from "../uretilen/html-varliklari.json?raw";
import { gorunmezsiz } from "../gorunmez";
import { AdaptorHatasi } from "./hata";

// --- sabitler (kodlama.py 291–303) ------------------------------------------------------------------

/** HTML5 adlandırılmış karakter başvuruları (`amp;`, noktalı virgülsüz eski adlarla `copy`) → karşılığı; Python'un tablosudur (üreten: `adapters-tr/tools/altin_html_varliklari.py`). */
const varliklar = gomuluJson(varliklarJson, (ham: { varliklar: Record<string, string> }): ReadonlyMap<string, string> => new Map(Object.entries(ham.varliklar)));

/** `htmlMetne` ve `htmlBaglantilari*`nın kabul ettiği en uzun HTML (karakter); aşılırsa `ayristirma`/`html_cok_buyuk`, ayrıştırıcıya gidilmez. */
export const HTML_AZAMI_KARAKTER = 8_000_000;
/** Ayrıştırıcıya tek seferde verilen en çok karakter: her beslemeden sonra ayrıştırıcının tükenmemiş tamponuna bakılır. */
export const HTML_BESLEME_PARCASI = 65_536;
/**
 * Ayrıştırıcının BİR yapıyı (başlangıç/bitiş etiketi, yorum, bildirim, işlem yönergesi, CDATA) tamamlayamayıp elinde tuttuğu en uzun tampon; aşılırsa
 * `ayristirma`/`html_yapi_cok_buyuk`.
 */
export const HTML_YAPI_AZAMI_KARAKTER = 1_048_576;
/** Ayrıştırıcı her `NABIZ_MASKESI + 1` olayda iptal işaretçisine bakar. */
const NABIZ_MASKESI = 0xfff;

/**
 * Sınırların geçersiz kılınması (Python testlerinde `monkeypatch.setattr(kodlama, ...)` ile yapılan küçültmenin karşılığı) ve iptal işaretçisi.
 *
 * @internal TEST DİKİŞİDİR: adaptörler ve üretim kodu bu seçenekleri GEÇMEZ (`secenek` parametrelerini boş bırakır). Sınırlar `HTML_*` sabitleridir;
 * çağıranın verdiği büyük bir `azamiKarakter`/`yapiAzamiKarakter` Workers izolatının belleğini (128 MB) ve doğrusallık güvencesini aşar. `iptal` bir
 * zaman denetimi için ileride adaptör katmanından geçirilebilir; karar o göreve aittir.
 */
export interface HtmlSecenekleri {
  azamiKarakter?: number;
  beslemeParcasi?: number;
  yapiAzamiKarakter?: number;
  /** `true` dönerse ayrıştırma `HtmlIptal` ile kesilir (Python `_Iptal`). */
  iptal?: () => boolean;
  /** Yalnız test gözlemi: ayrıştırıcıya verilen her parçanın uzunluğu (kod noktası; Python testinde `feed` sarmalayıcısının karşılığı). */
  besleIzle?: (uzunluk: number) => void;
}

/** Çağıran iptal etti (Python `_Iptal`; `AdaptorHatasi`'ya ÇEVRİLMEZ). */
export class HtmlIptal extends Error {
  constructor() {
    super("html ayrıştırma iptal edildi");
    this.name = "HtmlIptal";
  }
}

/** `htmlBaglantilariSinirli`: üst sınır aşıldı; kalan girdi ayrıştırılmaz (Python `_Yeter`; dışarı sızmaz). */
class Yeter extends Error {}

// --- Python `str` anlambilimi yardımcıları -------------------------------------------------------------

// Python `str.isspace()` / `re` `\s` / `str.strip()` / `str.split()`: Unicode boşluğu (29 karakter). JS `\s` ve `trim()` ile FARKLIDIR (JS: U+FEFF var; U+001C–001F ve U+0085 yok).
const PY_BOSLUK = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_YATAY_BOSLUK = "\\t\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000"; // `[^\S\n]`
const BOSLUK_DIZGESI = new RegExp(`[${PY_BOSLUK}]+`, "g");
const YATAY_BOSLUK_DIZGESI = new RegExp(`[${PY_YATAY_BOSLUK}]+`, "g");
const BOSLUK_DISI_DIZGESI = new RegExp(`[^${PY_BOSLUK}]+`, "g");

/** Python `str.isspace()` (tek UTF-16 birimi için). */
export function pyBoslukMu(kod: number): boolean {
  if (kod <= 0x20) return (kod >= 0x09 && kod <= 0x0d) || (kod >= 0x1c && kod <= 0x20);
  if (kod < 0x85) return false;
  return (
    kod === 0x85 ||
    kod === 0xa0 ||
    kod === 0x1680 ||
    (kod >= 0x2000 && kod <= 0x200a) ||
    kod === 0x2028 ||
    kod === 0x2029 ||
    kod === 0x202f ||
    kod === 0x205f ||
    kod === 0x3000
  );
}

/** Python `str.strip()` (doğrusal; düzenli ifade değil: boşluk yığınında ikinci dereceden olmaz). */
function pyKirp(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && pyBoslukMu(s.charCodeAt(a))) a++;
  while (b > a && pyBoslukMu(s.charCodeAt(b - 1))) b--;
  return a === 0 && b === s.length ? s : s.slice(a, b);
}

/** Python `" ".join(s.split())`: boşluk dizilerini tek boşluğa indirir, uçları atar. */
function pyBoslukBirlestir(s: string): string {
  const parcalar = s.match(BOSLUK_DISI_DIZGESI);
  return parcalar === null ? "" : parcalar.join(" ");
}

/** `data.strip(" \t\n\f\r") == ""` (yalnız bu beş boşluk). */
function yalnizTemelBosluk(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    if (k !== 0x20 && k !== 0x09 && k !== 0x0a && k !== 0x0c && k !== 0x0d) return false;
  }
  return true;
}

const yuksekVekilMi = (k: number): boolean => k >= 0xd800 && k <= 0xdbff;
const dusukVekilMi = (k: number): boolean => k >= 0xdc00 && k <= 0xdfff;
const VEKIL_VAR = /[\ud800-\udfff]/;

/** Python `len(str)`: kod noktası sayısı (geçerli vekil çifti tek karakter; tek başına vekil de tek karakter). */
export function kodNoktasiUzunlugu(s: string): number {
  let n = s.length;
  if (!VEKIL_VAR.test(s)) return n;
  for (let i = 1; i < s.length; i++) {
    if (dusukVekilMi(s.charCodeAt(i)) && yuksekVekilMi(s.charCodeAt(i - 1))) {
      n--;
    }
  }
  return n;
}

/** `s`'nin `bas` UTF-16 konumundan başlayarak `adet` kod noktası ilerletilmiş UTF-16 konumu (sona kırpılır). */
function kodNoktasiIlerle(s: string, bas: number, adet: number): number {
  let p = bas;
  for (let c = 0; c < adet && p < s.length; c++) {
    p += yuksekVekilMi(s.charCodeAt(p)) && p + 1 < s.length && dusukVekilMi(s.charCodeAt(p + 1)) ? 2 : 1;
  }
  return p;
}

/** `s`'nin son `adet` kod noktasının başladığı UTF-16 konumu (Python `n - adet`, kod noktası biriminde). */
function sonKodNoktalariBasi(s: string, adet: number): number {
  let p = s.length;
  for (let c = 0; c < adet && p > 0; c++) {
    p--;
    if (p > 0 && dusukVekilMi(s.charCodeAt(p)) && yuksekVekilMi(s.charCodeAt(p - 1))) p--;
  }
  return p;
}

function son<T>(liste: readonly T[]): T {
  if (liste.length === 0) throw new Error("boş listeden okuma"); // Python IndexError: `ayristir` bunu `html_ayristirilamadi` yapar
  return liste[liste.length - 1] as T;
}

// --- karakter başvuruları (Python `html.unescape` ve kodlama.py 314–336) -------------------------------

const GECERSIZ_KARAKTER_BASVURULARI: ReadonlyMap<number, string> = new Map<number, string>([
  [0x00, "\ufffd"], [0x0d, "\r"], [0x80, "\u20ac"], [0x81, "\x81"], [0x82, "\u201a"], [0x83, "\u0192"], [0x84, "\u201e"], [0x85, "\u2026"],
  [0x86, "\u2020"], [0x87, "\u2021"], [0x88, "\u02c6"], [0x89, "\u2030"], [0x8a, "\u0160"], [0x8b, "\u2039"], [0x8c, "\u0152"], [0x8d, "\x8d"],
  [0x8e, "\u017d"], [0x8f, "\x8f"], [0x90, "\x90"], [0x91, "\u2018"], [0x92, "\u2019"], [0x93, "\u201c"], [0x94, "\u201d"], [0x95, "\u2022"],
  [0x96, "\u2013"], [0x97, "\u2014"], [0x98, "\u02dc"], [0x99, "\u2122"], [0x9a, "\u0161"], [0x9b, "\u203a"], [0x9c, "\u0153"], [0x9d, "\x9d"],
  [0x9e, "\u017e"], [0x9f, "\u0178"],
]); // prettier-ignore

function gecersizKodNoktasiMi(num: number): boolean {
  // Python `_invalid_codepoints`
  if ((num >= 0x1 && num <= 0x8) || num === 0xb) return true;
  if (num >= 0xe && num <= 0x1f) return true;
  if (num >= 0x7f && num <= 0x9f) return true;
  if (num >= 0xfdd0 && num <= 0xfdef) return true;
  // 0xFFFE, 0xFFFF, 0x1FFFE, 0x1FFFF, ... 0x10FFFE, 0x10FFFF
  return (num & 0xfffe) === 0xfffe && num <= 0x10ffff;
}

/** Python `html._replace_charref`. `s`: `&`'den sonraki eşleşme (`#...` ya da ad). */
function karakterBasvurusuIkamesi(s: string): string {
  if (s[0] === "#") {
    // sayısal başvuru
    const num = s[1] === "x" || s[1] === "X" ? parseInt(s.slice(2).replace(/;$/, ""), 16) : parseInt(s.slice(1).replace(/;$/, ""), 10);
    const ozel = GECERSIZ_KARAKTER_BASVURULARI.get(num);
    if (ozel !== undefined) return ozel;
    if ((num >= 0xd800 && num <= 0xdfff) || num > 0x10ffff) return "\ufffd";
    if (gecersizKodNoktasiMi(num)) return "";
    return String.fromCodePoint(num);
  }
  // adlandırılmış başvuru
  const dogrudan = varliklar().get(s);
  if (dogrudan !== undefined) return dogrudan;
  // standardın tanımladığı en uzun eşleşen ad
  for (let x = s.length - 1; x > 1; x--) {
    const onek = varliklar().get(s.slice(0, x));
    if (onek !== undefined) return onek + s.slice(x);
  }
  return `&${s}`;
}

const CHARREF = /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/gu; // `u`: `{1,32}` Python gibi KOD NOKTASI sayar

/** Python `html.unescape`. */
function unescape(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(CHARREF, (_eslesme, g1: string) => karakterBasvurusuIkamesi(g1));
}

function oznitelikKacisiDegistir(s: string): string {
  if (s[0] === "#") return unescape(`&${s}`); // sayısal başvuru: metin ve öznitelikte aynı kural
  const dogrudan = varliklar().get(s);
  if (dogrudan !== undefined) return dogrudan;
  for (let x = s.length - 1; x > 1; x--) {
    const onek = varliklar().get(s.slice(0, x));
    if (onek !== undefined) {
      const sonraki = s.charAt(x);
      if (sonraki === "=" || /^[A-Za-z0-9]$/.test(sonraki)) return `&${s}`; // HTML5 öznitelik kuralı: noktalı virgülsüz eski ad `=`/harf/rakam öncesinde çözülmez
      return onek + s.slice(x);
    }
  }
  return `&${s}`;
}

/**
 * Öznitelik değerinde karakter başvurularını HTML5 kurallarıyla çözer (`unescape`'ten tek farkla: noktalı virgülsüz eski ad, ardından `=` ya da ASCII
 * harf/rakam gelirse çözülmez; ör. `?a=1&copy=2` olduğu gibi kalır, URL'ler bozulmaz).
 */
function oznitelikKacisi(ham: string): string {
  return ham.includes("&") ? ham.replace(CHARREF, (_eslesme, g1: string) => oznitelikKacisiDegistir(g1)) : ham;
}

const UZUN_ONDALIK = /&#([0-9]{32,});?/g;

/**
 * 32+ basamaklı ondalık başvuruları önceden çözer (U+FFFD ya da kısa başvuru). Python'da `html.unescape`'in `int()` basamak sınırına takılmamak için gerekliydi;
 * JS'te sınır yoktur ama ÇIKTI davranışı (ham metin öğelerinde de U+FFFD, baştaki sıfırlı başvurunun kısa başvuruya dönmesi) aynı kalsın diye aynen uygulanır.
 */
function ondalikBasvurulariSinirla(html: string): string {
  if (!html.includes("&#")) return html;
  return html.replace(UZUN_ONDALIK, (_eslesme, rakamlar: string) => {
    const anlamli = rakamlar.replace(/^0+/, "");
    if (anlamli.length > 0 && anlamli.length <= 7) return `&#${anlamli};`; // baştaki sıfırlar atılınca değer küçük kalabilir: olağan yoldan çözülsün
    return "\ufffd"; // değer 0 ya da 0x10FFFF'i aşıyor
  });
}

// --- belirteçleyici: CPython 3.12.12 `html.parser` (convert_charrefs=True) birebir portu --------------------

// Düzenli ifadeler Python'dakilerle aynı dizgidir (sahiplenici/özel durum yok); `y` (yapışkan) bayrağı `re.match(dizge, konum)`, `g` bayrağı `re.search(dizge, konum)` karşılığıdır.
const TAGFIND_TOLERANT = /([a-zA-Z][^\t\n\r\f />]*)(?:[\t\n\r\f ]|\/(?!>))*/y;
const ATTRFIND_TOLERANT =
  /((?<=['"\t\n\r\f /])[^\t\n\r\f />][^\t\n\r\f /=>]*)([\t\n\r\f ]*=[\t\n\r\f ]*('[^']*'|"[^"]*"|(?!['"])[^>\t\n\r\f ]*))?(?:[\t\n\r\f ]|\/(?!>))*/y;
const LOCATETAGEND =
  /[a-zA-Z][^\t\n\r\f />]*[\t\n\r\f /]*(?:(?<=['"\t\n\r\f /])[^\t\n\r\f />][^\t\n\r\f /=>]*(?:[\t\n\r\f ]*=[\t\n\r\f ]*(?:'[^']*'|"[^"]*"|(?!['"])[^>\t\n\r\f ]*))?[\t\n\r\f /]*)*>?/y;
const COMMENTCLOSE = /--!?>/g;
const COMMENTABRUPTCLOSE = /-?>/y;
const AMP_SONRASI_BOSLUK = /[\t\n\r\f ;]/;

/** Python: `deger[:1] == "'" == deger[-1:]` ya da çift tırnak karşılığı (boş değer tırnaklı değildir). */
function tirnakliMi(deger: string): boolean {
  if (deger.length === 0) return false;
  const ilk = deger[0];
  return (ilk === "'" || ilk === '"') && deger[deger.length - 1] === ilk;
}

const harfMi = (k: number): boolean => (k >= 0x41 && k <= 0x5a) || (k >= 0x61 && k <= 0x7a);

type Oznitelikler = Array<[string, string | null]>;

interface CdataKalibi {
  ara: RegExp; // `re.search`: kapanış etiketi başlangıcı (genel)
  basta: RegExp; // `re.match`: tampon kapanış etiketi başlangıcıyla BAŞLIYOR mu (yapışkan)
}
const cdataOnbellek = new Map<string, CdataKalibi>();

function cdataKalibi(oge: string): CdataKalibi {
  let k = cdataOnbellek.get(oge);
  if (k === undefined) {
    // `oge` yalnız sabit küçük harfli ASCII ad listelerinden gelir (script, style, textarea, title, xmp, iframe, noembed, noframes)
    const kaynak = `</${oge}(?=[\\t\\n\\r\\f />])`;
    k = { ara: new RegExp(kaynak, "gi"), basta: new RegExp(kaynak, "iy") }; // `i` + `u`suz: ASCII dışı karakterler ASCII'ye katlanmaz (Python `re.ASCII|re.IGNORECASE`)
    cdataOnbellek.set(oge, k);
  }
  return k;
}

abstract class AkisAyristirici {
  /** Python `rawdata`: ayrıştırıcının henüz tamamlayamadığı tampon. */
  rawdata = "";
  /** Python `cdata_elem`. */
  cdataOge: string | null = null;
  private kacisli = true; // Python `_escapable`
  private cdataDestegi = true; // Python `_support_cdata`
  private baslangicMetni: string | null = null; // Python `__starttag_text`

  protected abstract handleStarttag(tag: string, attrs: Oznitelikler): void;
  protected abstract handleStartendtag(tag: string, attrs: Oznitelikler): void;
  protected abstract handleEndtag(tag: string): void;
  protected abstract handleData(data: string): void;
  protected abstract handleComment(data: string): void;
  protected abstract handlePi(data: string): void;
  protected abstract handleDecl(decl: string): void;
  protected abstract unknownDecl(data: string): void;

  /** Python `get_starttag_text`. */
  protected getStarttagText(): string | null {
    return this.baslangicMetni;
  }

  protected setCdataMode(oge: string, kacisli = false): void {
    this.cdataOge = oge;
    this.kacisli = kacisli;
  }

  protected clearCdataMode(): void {
    this.cdataOge = null;
    this.kacisli = true;
  }

  protected setSupportCdata(bayrak: boolean): void {
    this.cdataDestegi = bayrak;
  }

  /** `interesting.match(tampon)` (cdata kipinde): tampon kapanış etiketinin başlangıcıyla başlıyor mu. */
  cdataBastaMi(): boolean {
    const k = cdataKalibi(this.cdataOge as string);
    k.basta.lastIndex = 0;
    return k.basta.test(this.rawdata);
  }

  feed(data: string): void {
    this.rawdata += data;
    this.goahead(false);
  }

  close(): void {
    this.goahead(true);
  }

  private goahead(end: boolean): void {
    const rawdata = this.rawdata;
    let i = 0;
    const n = rawdata.length;
    while (i < n) {
      let j: number;
      if (this.cdataOge === null) {
        j = rawdata.indexOf("<", i);
        if (j < 0) {
          // Sonraki `<` yok: ya girdi bitti ya da metin sürüyor. Sonda yarım kalmış karakter başvurusu olabilir: son 34 karakterde `&` var ve ardından
          // boşluk/`;` yoksa metni yayımlamadan bekle.
          const amppos = rawdata.lastIndexOf("&");
          if (amppos >= Math.max(i, sonKodNoktalariBasi(rawdata, 34)) && !AMP_SONRASI_BOSLUK.test(rawdata.slice(amppos))) break;
          j = n;
        }
      } else {
        const kal = cdataKalibi(this.cdataOge);
        kal.ara.lastIndex = i;
        const eslesme = kal.ara.exec(rawdata);
        if (eslesme === null) break; // kapanış etiketine kadar tamponda bekle
        j = eslesme.index;
      }
      if (i < j) {
        const parca = rawdata.slice(i, j);
        this.handleData(this.kacisli ? unescape(parca) : parca);
      }
      i = j;
      if (i === n) break;
      if (rawdata.charCodeAt(i) !== 0x3c /* < */) {
        // Python: `startswith("&#")`/`startswith("&")` dalları `convert_charrefs=False` içindir; burada erişilemez (`assert 0, "interesting.search() lied"`)
        throw new Error("interesting.search() lied");
      }
      let k: number;
      const c1 = rawdata.charCodeAt(i + 1);
      if (harfMi(c1)) {
        k = this.parseStarttag(i);
      } else if (c1 === 0x2f /* / */) {
        k = this.parseEndtag(i);
      } else if (rawdata.startsWith("<!--", i)) {
        k = this.parseComment(i);
      } else if (c1 === 0x3f /* ? */) {
        k = this.parsePi(i);
      } else if (c1 === 0x21 /* ! */) {
        k = this.parseHtmlDeclaration(i);
      } else if (i + 1 < n || end) {
        this.handleData("<");
        k = i + 1;
      } else {
        break;
      }
      if (k < 0) {
        if (!end) break;
        if (harfMi(c1)) {
          // < + harf: tamamlanmamış başlangıç etiketi atılır
        } else if (c1 === 0x2f) {
          if (i + 2 === n) this.handleData("</");
          else if (harfMi(rawdata.charCodeAt(i + 2))) {
            // </ + harf: tamamlanmamış bitiş etiketi atılır
          } else {
            this.handleComment(rawdata.slice(i + 2)); // sahte yorum
          }
        } else if (rawdata.startsWith("<!--", i)) {
          let jj = n;
          for (const sonek of ["--!", "--", "-"]) {
            if (n - (i + 4) >= sonek.length && rawdata.endsWith(sonek)) {
              jj -= sonek.length;
              break;
            }
          }
          this.handleComment(rawdata.slice(i + 4, jj));
        } else if (rawdata.startsWith("<![CDATA[", i) && this.cdataDestegi) {
          this.unknownDecl(rawdata.slice(i + 3));
        } else if (rawdata.slice(i, i + 9).toLowerCase() === "<!doctype") {
          this.handleDecl(rawdata.slice(i + 2));
        } else if (c1 === 0x21) {
          this.handleComment(rawdata.slice(i + 2)); // sahte yorum
        } else if (c1 === 0x3f) {
          this.handlePi(rawdata.slice(i + 2));
        } else {
          throw new Error("we should not get here!");
        }
        k = n;
      }
      i = k;
    }
    if (end && i < n) {
      const parca = rawdata.slice(i, n);
      this.handleData(this.kacisli ? unescape(parca) : parca);
      i = n;
    }
    this.rawdata = rawdata.slice(i);
  }

  /** Bildirim ayrıştırması: yoksa -1 (tamamlanmamış). */
  private parseHtmlDeclaration(i: number): number {
    const rawdata = this.rawdata;
    if (rawdata.startsWith("<!--", i)) return this.parseComment(i); // goahead zaten ele alır
    if (rawdata.startsWith("<![CDATA[", i) && this.cdataDestegi) {
      const j = rawdata.indexOf("]]>", i + 9);
      if (j < 0) return -1;
      this.unknownDecl(rawdata.slice(i + 3, j));
      return j + 3;
    }
    if (rawdata.slice(i, i + 9).toLowerCase() === "<!doctype") {
      const gtpos = rawdata.indexOf(">", i + 9);
      if (gtpos === -1) return -1;
      this.handleDecl(rawdata.slice(i + 2, gtpos));
      return gtpos + 1;
    }
    if (rawdata.startsWith("<![", i)) {
      const j = rawdata.indexOf(">", i + 3);
      if (j < 0) return -1;
      if (rawdata.charAt(j - 1) === "]") this.unknownDecl(rawdata.slice(i + 3, j - 1));
      else this.handleComment(rawdata.slice(i + 2, j));
      return j + 1;
    }
    return this.parseBogusComment(i);
  }

  private parseComment(i: number): number {
    const rawdata = this.rawdata;
    COMMENTCLOSE.lastIndex = i + 4;
    let eslesme = COMMENTCLOSE.exec(rawdata);
    if (eslesme === null) {
      COMMENTABRUPTCLOSE.lastIndex = i + 4;
      eslesme = COMMENTABRUPTCLOSE.exec(rawdata);
      if (eslesme === null) return -1;
    }
    this.handleComment(rawdata.slice(i + 4, eslesme.index));
    return eslesme.index + eslesme[0].length;
  }

  private parseBogusComment(i: number): number {
    const rawdata = this.rawdata;
    const pos = rawdata.indexOf(">", i + 2);
    if (pos === -1) return -1;
    this.handleComment(rawdata.slice(i + 2, pos));
    return pos + 1;
  }

  private parsePi(i: number): number {
    const rawdata = this.rawdata;
    const j = rawdata.indexOf(">", i + 2);
    if (j < 0) return -1;
    this.handlePi(rawdata.slice(i + 2, j));
    return j + 1;
  }

  private parseStarttag(i: number): number {
    this.baslangicMetni = null;
    const rawdata = this.rawdata;
    // check_for_whole_start_tag
    LOCATETAGEND.lastIndex = i + 1;
    const bitis = LOCATETAGEND.exec(rawdata);
    if (bitis === null) throw new Error("locatetagend eşleşmedi"); // Python `assert match`
    const endpos = i + 1 + bitis[0].length;
    if (rawdata.charAt(endpos - 1) !== ">") return -1;
    this.baslangicMetni = rawdata.slice(i, endpos);

    const attrs: Oznitelikler = [];
    TAGFIND_TOLERANT.lastIndex = i + 1;
    const ad = TAGFIND_TOLERANT.exec(rawdata);
    if (ad === null) throw new Error("tagfind eşleşmedi");
    let k = i + 1 + ad[0].length;
    const tag = (ad[1] as string).toLowerCase();
    while (k < endpos) {
      ATTRFIND_TOLERANT.lastIndex = k;
      const m = ATTRFIND_TOLERANT.exec(rawdata);
      if (m === null) break;
      const adi = m[1] as string;
      let deger: string | null = null;
      if (m[2]) {
        deger = m[3] ?? "";
        if (tirnakliMi(deger)) deger = deger.slice(1, -1);
      }
      if (deger) deger = unescape(deger);
      attrs.push([adi.toLowerCase(), deger]);
      k += m[0].length;
    }

    const kalan = pyKirp(rawdata.slice(k, endpos));
    if (kalan !== ">" && kalan !== "/>") {
      this.handleData(rawdata.slice(i, endpos));
      return endpos;
    }
    if (kalan.endsWith("/>")) {
      this.handleStartendtag(tag, attrs); // XHTML tarzı boş etiket: <span attr="değer" />
    } else {
      this.handleStarttag(tag, attrs);
      if (tag === "script" || tag === "style") this.setCdataMode(tag);
      else if (tag === "textarea" || tag === "title") this.setCdataMode(tag, true);
    }
    return endpos;
  }

  private parseEndtag(i: number): number {
    const rawdata = this.rawdata;
    if (rawdata.indexOf(">", i + 2) < 0) return -1; // hızlı denetim
    if (!harfMi(rawdata.charCodeAt(i + 2))) {
      // </ + harf değil
      if (rawdata.charAt(i + 2) === ">") return i + 3; // `</>` yok sayılır
      return this.parseBogusComment(i);
    }
    LOCATETAGEND.lastIndex = i + 2;
    const bitis = LOCATETAGEND.exec(rawdata);
    if (bitis === null) throw new Error("locatetagend eşleşmedi");
    const j = i + 2 + bitis[0].length;
    if (rawdata.charAt(j - 1) !== ">") return -1;
    TAGFIND_TOLERANT.lastIndex = i + 2;
    const ad = TAGFIND_TOLERANT.exec(rawdata);
    if (ad === null) throw new Error("tagfind eşleşmedi");
    this.handleEndtag((ad[1] as string).toLowerCase());
    this.clearCdataMode();
    return j;
  }
}

// --- kodlama.py 202–290: öğe kümeleri ------------------------------------------------------------------

const kume = (liste: string): ReadonlySet<string> => new Set(liste.split(" "));

const ATILAN_METIN = kume("script style nav template");
const ATILAN_BAGLANTI = kume("template");
const BLOK = kume(
  "address article aside blockquote body br caption dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main ol p pre section summary table tbody tfoot thead tr ul",
);
const HUCRE = kume("td th");
const BOS = kume("area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr");
const TABLO_PARCALARI = kume("caption col colgroup tbody td tfoot th thead tr");
const BASLIK_ETIKETLERI = kume("html head title meta link base basefont bgsound script style noscript template noframes");
const TABLO_BAGLAMI = kume("table tbody thead tfoot tr");
const FOSTER_DISI = new Set<string>([...TABLO_PARCALARI, ...kume("table form style script template input")]);
const TABLO_BASLANGICLARI = kume("table tr td th");
const GOVDE_PARCALARI = kume("tbody thead tfoot");
const BICIM = kume("a b big code em font i nobr s small strike strong tt u");
const BICIM_PENCERESI = 8;
const YABANCI = kume("svg math");
const TEKIL_ETIKETLER = kume("html head body form");
const BITIS_OZEL = kume("br body html form");
const HAM_METIN = kume("script style xmp iframe noembed noframes");
const KACIS_METNI = kume("title textarea");
const P_KAPATAN = kume(
  "address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form header hgroup hr listing main menu nav ol p pre search section summary table ul xmp",
);
const KAPSAM_SINIRI = kume("applet button caption html marquee object table td template th");
const LISTE_SINIRI = kume(
  "applet area article aside base basefont bgsound blockquote body br button caption center col colgroup details dir dl embed fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input keygen link listing main marquee menu meta nav noembed noframes noscript object ol param plaintext pre script search section select source style summary table tbody td template textarea tfoot th thead title tr track ul wbr xmp",
);
const BASLIKLAR = kume("h1 h2 h3 h4 h5 h6");
const TABLO_SINIRI = kume("table");
const ORTUK_PENCERE = 4;

type OrtukKural = readonly [kapanir: ReadonlySet<string>, sinir: ReadonlySet<string>, pencere: number];
const P_KURALI: OrtukKural = [kume("p"), KAPSAM_SINIRI, ORTUK_PENCERE];
const ORTUK_KAPANIS: ReadonlyMap<string, readonly OrtukKural[]> = (() => {
  const harita = new Map<string, readonly OrtukKural[]>();
  for (const ad of P_KAPATAN) harita.set(ad, [P_KURALI]);
  harita.set("li", [[kume("li"), LISTE_SINIRI, ORTUK_PENCERE], P_KURALI]);
  harita.set("dd", [[kume("dd dt"), LISTE_SINIRI, ORTUK_PENCERE], P_KURALI]);
  harita.set("dt", [[kume("dd dt"), LISTE_SINIRI, ORTUK_PENCERE], P_KURALI]);
  for (const ad of BASLIKLAR) harita.set(ad, [[BASLIKLAR, new Set<string>(), 1], P_KURALI]);
  harita.set("option", [[kume("option"), kume("select datalist optgroup"), ORTUK_PENCERE]]);
  harita.set("optgroup", [[kume("optgroup"), kume("select"), ORTUK_PENCERE]]);
  harita.set("td", [[kume("td th"), TABLO_SINIRI, ORTUK_PENCERE]]);
  harita.set("th", [[kume("td th"), TABLO_SINIRI, ORTUK_PENCERE]]);
  harita.set("tr", [[kume("tr"), kume("table tbody thead tfoot"), ORTUK_PENCERE]]);
  for (const ad of ["tbody", "thead", "tfoot"]) harita.set(ad, [[kume("tbody thead tfoot"), TABLO_SINIRI, ORTUK_PENCERE]]);
  harita.set("rb", [[kume("rb rp rt rtc"), kume("ruby"), ORTUK_PENCERE]]);
  harita.set("rtc", [[kume("rb rp rt rtc"), kume("ruby"), ORTUK_PENCERE]]);
  harita.set("rp", [[kume("rb rp rt"), kume("ruby rtc"), ORTUK_PENCERE]]);
  harita.set("rt", [[kume("rb rp rt"), kume("ruby rtc"), ORTUK_PENCERE]]);
  return harita;
})();

/** Python sabitleriyle (`adapters-tr/tools/altin_html.py` → `altin/html-sabitler.json`) karşılaştırılan kümeler ve pencereler (yazım hatası denetimi; testten başka kullanılmaz). */
export const HTML_SABITLERI = {
  ATILAN_METIN,
  ATILAN_BAGLANTI,
  BLOK,
  HUCRE,
  BOS,
  TABLO_PARCALARI,
  BASLIK_ETIKETLERI,
  TABLO_BAGLAMI,
  FOSTER_DISI,
  TABLO_BASLANGICLARI,
  GOVDE_PARCALARI,
  BICIM,
  YABANCI,
  TEKIL_ETIKETLER,
  BITIS_OZEL,
  HAM_METIN,
  KACIS_METNI,
  P_KAPATAN,
  KAPSAM_SINIRI,
  LISTE_SINIRI,
  BASLIKLAR,
  TABLO_SINIRI,
  BICIM_PENCERESI,
  ORTUK_PENCERE,
  ORTUK_KAPANIS,
} as const;

// --- kodlama.py 361–616: ağaçsız, doğrusal tek geçişli olay işleyicisi ----------------------------------

type Parca = string | Parca[];

abstract class Ayrisici extends AkisAyristirici {
  protected abstract readonly atilanKume: ReadonlySet<string>;
  protected abstract readonly ozelKume: ReadonlySet<string>;

  private readonly iptal: (() => boolean) | null;
  protected olay = 0;
  protected readonly yigin: string[] = [];
  protected readonly sayac = new Map<string, number>();
  protected atla = 0;
  protected yabanci = 0;
  protected govde = false; // gövde başladı mı (başlık etiketleri dışındaki ilk etiket ya da boşluk dışı metin başlatır)
  private html = false; // ilk `<html>`/`<head>` görüldü (HTML5: sonrakiler yok sayılır)
  private head = false;
  private form = false; // HTML5 "form öğesi işaretçisi": kapanışı görülmemiş bir `<form>` varken yeni `<form>` yok sayılır
  protected aKonum = -1; // açık `<a>`nın yığındaki dizini (aynı anda en çok bir tane açık tutulur)
  protected readonly foster: Array<[derinlik: number, hedef: Parca[], tabloSayisi: number]> = []; // yalnız `htmlMetne`
  protected bekleyen: string[] = []; // yalnız `htmlMetne`: tablo bağlamında henüz yerleştirilmemiş metin parçaları

  constructor(iptal: (() => boolean) | null) {
    super();
    this.setSupportCdata(false); // `<![CDATA[` yalnız yabancı içerikte (svg/math) bölümdür; HTML'de sahte yorumdur
    this.iptal = iptal;
  }

  // -- yığın --

  /** İptal yoklaması: her `NABIZ_MASKESI + 1` olayda bir. */
  protected nabiz(): void {
    if (this.iptal !== null && this.iptal()) throw new HtmlIptal();
  }

  protected olayVar(): void {
    this.olay++;
    if ((this.olay & NABIZ_MASKESI) === 0) this.nabiz();
    if (this.bekleyen.length > 0) this.bekleyeniYaz();
  }

  private ozelIt(tag: string): void {
    if (tag === "a") {
      this.aKonum = this.yigin.length - 1;
    } else if (this.atilanKume.has(tag)) {
      this.atla++;
    } else if (YABANCI.has(tag)) {
      this.yabanci++;
      this.setSupportCdata(true);
    }
  }

  private ozelCik(tag: string): void {
    if (tag === "a") {
      this.aKonum = -1;
    } else if (this.atilanKume.has(tag)) {
      this.atla--;
    } else if (YABANCI.has(tag)) {
      this.yabanci--;
      if (!this.yabanci) this.setSupportCdata(false);
    }
    this.kapandi(tag);
  }

  /**
   * Yığının ORTASINDAN tek bir öğeyi çıkarır; üstündeki öğeler açık kalır (HTML5 biçimlendirme öğesi kapanışı: `<b><p>x</b>y` içinde `p` açık kalır,
   * `y` onun içindedir).
   */
  private ortadanSil(indeks: number): void {
    const [tag] = this.yigin.splice(indeks, 1) as [string];
    this.sayacAzalt(tag);
    if (this.aKonum > indeks) this.aKonum--;
    if (this.ozelKume.has(tag)) this.ozelCik(tag);
    this.bitti(tag);
  }

  private sayacAzalt(tag: string): void {
    const s = this.sayac.get(tag);
    if (s === undefined) throw new Error("sayaç yok"); // Python KeyError
    this.sayac.set(tag, s - 1);
  }

  /** Biçim öğesi (`a`, `b`, `font`...) kapanışı: öğe en üstteyse ya da ara öğe/pencere/foster durumlarında olağan çıkış; aksi halde yalnız o öğe çıkar. */
  protected bicimKapat(tag: string): void {
    const yigin = this.yigin;
    let indeks: number;
    if (tag === "a") {
      indeks = this.aKonum;
    } else {
      indeks = -1;
      const ust = Math.min(yigin.length, BICIM_PENCERESI);
      for (let derinlik = 1; derinlik <= ust; derinlik++) {
        if (yigin[yigin.length - derinlik] === tag) {
          indeks = yigin.length - derinlik;
          break;
        }
      }
    }
    if (indeks < 0 || indeks === yigin.length - 1 || this.foster.length > 0) {
      for (;;) {
        const kapanan = this.cik();
        this.bitti(kapanan); // örtük kapanan öğelerin de bitiş ayırıcısı vardır
        if (kapanan === tag) return;
      }
    }
    this.ortadanSil(indeks);
  }

  protected cik(): string {
    const tag = this.yigin.pop();
    if (tag === undefined) throw new Error("boş listeden çıkarma"); // Python IndexError
    this.sayacAzalt(tag);
    if (this.ozelKume.has(tag)) this.ozelCik(tag);
    return tag;
  }

  // -- olaylar --

  private ortukKapat(tag: string): void {
    const yigin = this.yigin;
    for (const [kapanir, sinir, pencere] of ORTUK_KAPANIS.get(tag) as readonly OrtukKural[]) {
      const ust = Math.min(yigin.length, pencere);
      for (let derinlik = 1; derinlik <= ust; derinlik++) {
        const ad = yigin[yigin.length - derinlik] as string;
        if (kapanir.has(ad)) {
          for (let c = 0; c < derinlik; c++) this.bitti(this.cik()); // örtük kapanan öğenin de bitiş ayırıcısı vardır (ağaçta kapanmıştır)
          break;
        }
        if (sinir.has(ad)) break;
      }
    }
  }

  /**
   * HTML5 "in table" kipi, yığının en üstü tablo bağlamındayken (`table`/`tbody`/`thead`/`tfoot`/`tr`): `<table>` dış tabloyu kapatır;
   * `<td>`/`<th>` örtük `tbody` ve `tr`, `<tr>` örtük `tbody` açar (yığına yalnız AD girer).
   */
  private tabloBaslangici(tag: string): void {
    const ust = son(this.yigin);
    if (tag === "table") {
      if (TABLO_BAGLAMI.has(ust)) {
        for (;;) {
          const kapanan = this.cik();
          this.bitti(kapanan);
          if (kapanan === "table") break;
        }
      }
    } else if (ust === "table") {
      if (tag === "tr" || HUCRE.has(tag)) this.ortukAc("tbody");
      if (HUCRE.has(tag)) this.ortukAc("tr");
    } else if (GOVDE_PARCALARI.has(ust) && HUCRE.has(tag)) {
      this.ortukAc("tr");
    }
  }

  private ortukAc(ad: string): void {
    this.baslat(ad, []);
    this.yigin.push(ad);
    this.sayac.set(ad, (this.sayac.get(ad) ?? 0) + 1);
  }

  protected handleStarttag(tag: string, attrs: Oznitelikler): void {
    this.olayVar();
    const sayac = this.sayac;
    if (TABLO_PARCALARI.has(tag) && !sayac.get("table")) return; // tablo dışında HTML5 yok sayar
    if (TEKIL_ETIKETLER.has(tag)) {
      if (tag === "html") {
        if (this.html || this.govde) return; // ikinci `<html>` (ya da gövdeden sonraki) yok sayılır
        this.html = true;
      } else if (tag === "head") {
        if (this.head || this.govde) return;
        this.head = true;
      } else if (tag === "body") {
        if (this.govde) return; // gövde zaten başladı (örtük ya da açık)
      } else if (this.form) {
        return; // form
      } else {
        this.form = true;
      }
    }
    const yigin = this.yigin;
    if (yigin.length > 0 && TABLO_BASLANGICLARI.has(tag)) this.tabloBaslangici(tag);
    if (yigin.length > 0 && ORTUK_KAPANIS.has(tag)) this.ortukKapat(tag);
    if (tag === "a" && sayac.get("a")) this.bicimKapat("a"); // `<a>` içinde `<a>`: ilki kapanır (HTML5 biçimlendirme kuralı)
    if (!this.govde && !BASLIK_ETIKETLERI.has(tag)) this.govde = true;
    this.baslat(tag, attrs);
    if (!BOS.has(tag)) {
      yigin.push(tag);
      sayac.set(tag, (sayac.get(tag) ?? 0) + 1);
      if (this.ozelKume.has(tag)) this.ozelIt(tag);
    }
    if (!this.yabanci) {
      if (HAM_METIN.has(tag)) this.setCdataMode(tag);
      else if (KACIS_METNI.has(tag)) this.setCdataMode(tag, true);
    }
  }

  protected handleStartendtag(tag: string, attrs: Oznitelikler): void {
    // HTML5 `/>`yi HTML öğelerinde yok sayar (öğe açık kalır); yalnız yabancı içerikte (svg/math) kendiliğinden kapanır.
    this.handleStarttag(tag, attrs);
    if (this.yabanci && !BOS.has(tag)) this.handleEndtag(tag);
  }

  protected handleEndtag(tag: string): void {
    this.olayVar();
    if (BITIS_OZEL.has(tag)) {
      if (tag === "br") {
        this.handleStarttag("br", []); // HTML5: `</br>` bir `<br>` başlangıcıdır
        return;
      }
      if (tag === "body" || tag === "html") return; // HTML5: öğeyi kapatmaz; sonraki içerik gövdeye eklenmeyi sürdürür
      if (tag === "form") this.form = false;
    }
    if (!this.sayac.get(tag)) {
      if (tag === "p") this.bosP(); // eşi olmayan `</p>` boş bir `<p></p>` yaratır
      return; // eşi açık olmayan kapanış etiketi yok sayılır
    }
    if (BICIM.has(tag)) {
      this.bicimKapat(tag);
      return;
    }
    for (;;) {
      const kapanan = this.cik();
      this.bitti(kapanan); // örtük kapanan öğelerin de bitiş ayırıcısı vardır (ör. `</td>` ile kapanan `<p>`)
      if (kapanan === tag) break;
    }
  }

  protected handleComment(_data: string): void {
    this.olayVar();
    this.dugumKes();
  }

  protected handlePi(data: string): void {
    this.handleComment(data);
  }

  protected handleDecl(_decl: string): void {
    this.olayVar(); // gövdedeki `<!DOCTYPE>` yok sayılır
  }

  protected unknownDecl(data: string): void {
    this.handleComment(data);
    if (this.yabanci && data.startsWith("CDATA[")) this.handleData(data.slice(6)); // yabancı içerikte CDATA bölümü metindir
  }

  // -- alt sınıf kancaları --

  protected abstract baslat(tag: string, attrs: Oznitelikler): void;
  protected abstract bitti(tag: string): void;
  protected abstract bosP(): void;
  /** Bekleyen tablo metnini yerleştirir (yalnız `htmlMetne`; her metin dışı olayın başında çağrılır). */
  protected bekleyeniYaz(): void {}
  /** Bir metin düğümünün bittiği olay (yorum, öğe sınırı...). */
  protected dugumKes(): void {}
  /** Yığından bir `ozelKume` öğesi çıktı. */
  protected kapandi(_tag: string): void {}
}

/** `ParcaYazici`: bir listeye yazılmadan önce birleştirilen en çok parça sayısı. */
const BIRLESTIR_PARCA = 1024;
/** `ParcaYazici`: bir listeye yazılmadan önce birleştirilen en çok karakter (aşıldığı anda yazılır; tek parça bundan büyük olabilir). */
const BIRLESTIR_KARAKTER = 8192;
/** `satirlariBirlestir`: biten satırlar bu uzunluğa (karakter) varınca tek bir düz blok dizgesine birleştirilir. */
const BLOK_KARAKTER = 65_536;

/**
 * `dizi`nin sonundaki `kuyruk` parçayı tek düz dizgeye birleştirir: sonu açık bir parça listesinin (tablo bağlamı metni, bağlantı metni) girdi sayısını
 * sınırlar. Doğrusaldır: birleştirilmiş parça bir daha birleştirilmez (`kuyruk` yalnız sonrasında eklenenleri sayar).
 */
function kuyrugaBirlestir(dizi: string[], kuyruk: number): void {
  const taban = dizi.length - kuyruk;
  const birlesik = dizi.slice(taban).join("");
  dizi.length = taban;
  dizi.push(birlesik);
}

/**
 * Çıktı listelerine ARDIŞIK yazılan küçük parçaları sınırlı büyüklükte DÜZ dizgelere birleştirir.
 *
 * Neden: belge başına milyonlarca küçük parça (ör. etiket başlatmayan `<` karakterleri, her biri ayrı bir `handleData` olayıdır) bir listede parça başına
 * bir dizi girdisi (8 bayt, büyürken eski+yeni kopya) ve çoğu zaman bir dizge nesnesi tutar; sekiz milyon karakterlik kötü niyetli bir belge Workers'ın
 * 128 MB'lık izolatını V8 bellek yetersizliğiyle (yakalanamaz) öldürür. Birleştirme yalnız BİTİŞİK parçalara uygulanır (sıra ve çıktı aynıdır: dizge
 * birleştirmesi birleşmelidir); `+=` ile bağ-dizge zinciri kurulmaz (parça başına ~40 bayt), parçalar `Array.join` ile düz kopyalanır.
 *
 * Değişmezler: aynı anda en çok BİR listenin bekleyen parçası vardır; başka bir listeye yazılırken ya da listeye alt liste eklenirken önce boşaltılır, böylece
 * her listenin içindeki sıra korunur. Listeler arası sıra yapıdan (iç içe yer tutucular) gelir, yazma sırasından değil.
 */
class ParcaYazici {
  private liste: Parca[] | null = null;
  private readonly bekleyen: string[] = [];
  private karakter = 0;

  yaz(liste: Parca[], parca: string): void {
    if (liste !== this.liste) {
      this.bosalt();
      this.liste = liste;
    }
    this.bekleyen.push(parca);
    this.karakter += parca.length;
    if (this.bekleyen.length >= BIRLESTIR_PARCA || this.karakter >= BIRLESTIR_KARAKTER) this.bosalt();
  }

  /** `liste`ye bir yer tutucu alt liste ekler (önce bekleyen parçalar yazılır: sıra korunur). */
  listeEkle(liste: Parca[], alt: Parca[]): void {
    this.bosalt();
    liste.push(alt);
  }

  bosalt(): void {
    const bekleyen = this.bekleyen;
    if (bekleyen.length === 0) return;
    (this.liste as Parca[]).push(bekleyen.length === 1 ? (bekleyen[0] as string) : bekleyen.join(""));
    bekleyen.length = 0;
    this.karakter = 0;
  }
}

/**
 * `htmlMetne`: metin parçalarını ve blok/hücre ayırıcılarını toplar.
 *
 * Tablo bağlamında (geçerli düğüm `table`/`tbody`/`thead`/`tfoot`/`tr`) gelen METİN ve tablo yapısı olmayan ÖĞELER HTML5'te tablonun ÖNÜNE yerleştirilir
 * ("foster parenting"): her `<table>` çıktıya yerinde bir yer tutucu liste koyar (`tablolar`), bu içerik ve ayırıcıları oraya yazılır. Çıktı iç içe
 * listelerden oluşur ve sonda yinelemesiz düzleştirilir; hiçbir yerde ekleme/kaydırma (O(n)) yoktur.
 */
class MetinAyrisici extends Ayrisici {
  protected readonly atilanKume = ATILAN_METIN;
  protected readonly ozelKume: ReadonlySet<string> = new Set<string>([...ATILAN_METIN, ...YABANCI, "a", "table"]);
  private readonly parcalar: Parca[] = []; // köken çıktı; iç içe yer tutucu listeler içerebilir
  private hedef: Parca[] = this.parcalar; // şimdiki çıktı hedefi
  private readonly tablolar: Parca[][] = []; // açık her `<table>`ın yer tutucusu
  private readonly yazici = new ParcaYazici(); // çıktıya ARDIŞIK küçük parçalar birleştirilerek yazılır (bkz. `ParcaYazici`)
  private bekleyenKuyruk = 0; // `bekleyen`in sonundaki henüz birleştirilmemiş parça sayısı

  /** Tablo parçası etiketi (`td`, `tr`...) tablonun önüne alınmış öğelerin içinde gelirse HTML5 yığını tablo bağlamına temizler (öğeler kapanır). */
  private tabloBaglaminaDon(): void {
    const [indeks, , derinlik] = son(this.foster);
    if (derinlik === this.tablolar.length) {
      // daha derin bir tablo açıksa etiket o tablonundur
      const yigin = this.yigin;
      while (yigin.length > indeks) this.bitti(this.cik());
    }
  }

  protected baslat(tag: string, _attrs: Oznitelikler): void {
    if (this.foster.length > 0 && TABLO_PARCALARI.has(tag)) this.tabloBaglaminaDon();
    if (tag === "table") {
      const onune: Parca[] = []; // tablonun HTML5 ağacında ÖNÜNE yerleşecek içerik buraya toplanır
      this.tablolar.push(onune);
      if (!this.atla && this.govde) this.yazici.listeEkle(this.hedef, onune);
    }
    if (this.atla || !this.govde) return;
    let hedef = this.hedef;
    const yigin = this.yigin;
    if (yigin.length > 0 && TABLO_BAGLAMI.has(son(yigin)) && !FOSTER_DISI.has(tag)) {
      const onune = son(this.tablolar); // tablo bağlamında yapı-dışı öğe: tablonun önüne
      if (BOS.has(tag)) {
        hedef = onune;
      } else {
        this.foster.push([yigin.length, hedef, this.tablolar.length]);
        this.hedef = hedef = onune;
      }
    }
    if (BLOK.has(tag)) this.yazici.yaz(hedef, "\n");
    else if (HUCRE.has(tag)) this.yazici.yaz(hedef, " ");
  }

  protected bitti(tag: string): void {
    if (!this.atla && this.govde) {
      if (BLOK.has(tag)) this.yazici.yaz(this.hedef, "\n");
      else if (HUCRE.has(tag)) this.yazici.yaz(this.hedef, " ");
    }
    if (this.foster.length > 0 && this.yigin.length === son(this.foster)[0]) {
      // tablonun önüne alınan öğe kapandı
      this.hedef = (this.foster.pop() as [number, Parca[], number])[1];
    }
  }

  protected bosP(): void {
    this.govde = true;
    if (!this.atla) {
      const yigin = this.yigin;
      const hedef = yigin.length > 0 && TABLO_BAGLAMI.has(son(yigin)) ? son(this.tablolar) : this.hedef;
      this.yazici.yaz(hedef, "\n\n");
    }
  }

  protected handleData(data: string): void {
    this.olay++;
    if ((this.olay & NABIZ_MASKESI) === 0) this.nabiz();
    if (this.atla) return;
    const yigin = this.yigin;
    if (!this.govde) {
      if (yigin.length > 0) {
        const ust = son(yigin);
        if (ust === "title" || ust === "noframes") return; // başlık ve `noframes` içeriği gövde değildir
      }
      if (yalnizTemelBosluk(data)) return;
      this.govde = true; // boşluk dışı metin gövdeyi örtük başlatır
    }
    let veri: string;
    if (data.length === 1) {
      // sıcak yol (ör. etiket başlatmayan `<`): tek karakter için düzenli ifade gerekmez
      if (data === "\x00") return;
      veri = pyBoslukMu(data.charCodeAt(0)) ? " " : data;
    } else {
      veri = (data.includes("\x00") ? data.replaceAll("\x00", "") : data).replace(BOSLUK_DIZGESI, " ");
    }
    if (yigin.length > 0 && TABLO_BAGLAMI.has(son(yigin))) {
      this.bekleyen.push(veri); // tablo bağlamı: yer, ardışık metin parçalarının BÜTÜNÜNE bakılarak bir sonraki olayda belirlenir
      if (++this.bekleyenKuyruk >= BIRLESTIR_PARCA) {
        kuyrugaBirlestir(this.bekleyen, this.bekleyenKuyruk);
        this.bekleyenKuyruk = 0;
      }
    } else {
      this.yazici.yaz(this.hedef, veri);
    }
  }

  /**
   * HTML5 "in table text": tablo bağlamındaki ardışık metin parçalarında boşluk dışı karakter varsa HEPSİ tablonun önüne, yoksa olduğu yerde yazılır.
   * Karar parça sınırından bağımsızdır (ayrıştırıcıya girdi `HTML_BESLEME_PARCASI`'lık parçalarla verilir; metin parçalara bölünebilir).
   */
  protected override bekleyeniYaz(): void {
    const parcalar = this.bekleyen;
    this.bekleyen = [];
    this.bekleyenKuyruk = 0;
    const hedef = parcalar.some((parca) => pyKirp(parca) !== "") ? son(this.tablolar) : this.hedef;
    for (const p of parcalar) this.yazici.yaz(hedef, p);
  }

  protected override kapandi(tag: string): void {
    if (tag === "table") this.tablolar.pop();
  }

  /** Çıktı: satırlar belge sırasıyla, her satırda yatay boşluk dizileri teke inmiş ve uçlar kırpılmış; boş satırlar atılmış. Çağrıdan sonra ayrıştırıcı kullanılamaz (parçalar tüketilirken serbest bırakılır). */
  sonuc(): string {
    if (this.bekleyen.length > 0) this.bekleyeniYaz();
    this.yazici.bosalt();
    return satirlariBirlestir(this.parcalar);
  }
}

/** `htmlBaglantilariSinirli`: `<a href>` bağlantıları ve metinleri (kabul edilenlerin metni toplanır). */
class BaglantiAyrisici extends Ayrisici {
  protected readonly atilanKume = ATILAN_BAGLANTI;
  protected readonly ozelKume: ReadonlySet<string> = new Set<string>([...ATILAN_BAGLANTI, ...YABANCI, "a"]);
  readonly baglantilar: Array<[string, string]> = [];
  private acik: string | null = null; // metni toplanmakta olan bağlantının href'i
  private dugumler: string[] = []; // biten metin düğümleri (ağaçtaki metin düğümleri; boşlukla birleştirilir)
  private readonly parca: string[] = []; // sürmekte olan düğümün veri parçaları (ardışık `handleData` aynı düğümdür)
  private parcaKuyrugu = 0; // `parca`nın sonundaki henüz birleştirilmemiş parça sayısı

  constructor(
    private readonly kabul: ((href: string) => boolean) | null,
    private readonly azami: number | null,
    iptal: (() => boolean) | null,
  ) {
    super(iptal);
  }

  protected override dugumKes(): void {
    if (this.parca.length > 0) {
      this.dugumler.push(this.parca.join(""));
      this.parca.length = 0;
      this.parcaKuyrugu = 0;
    }
  }

  protected override kapandi(tag: string): void {
    if (tag === "a") this.baglantiKapat();
  }

  private baglantiKapat(): void {
    if (this.acik === null) return;
    this.dugumKes();
    this.baglantilar.push([this.acik, pyBoslukBirlestir(gorunmezsiz(this.dugumler.join(" ")))]);
    this.acik = null;
    this.dugumler = [];
  }

  protected baslat(tag: string, attrs: Oznitelikler): void {
    if (this.atla) return;
    if (tag !== "a") {
      this.dugumKes();
      return;
    }
    const href = baglantiHrefi(attrs, this.getStarttagText() ?? "");
    if (!href || (this.kabul !== null && !this.kabul(href))) return;
    if (this.azami !== null && this.baglantilar.length >= this.azami) throw new Yeter();
    this.acik = href;
  }

  protected bitti(_tag: string): void {
    this.dugumKes();
  }

  protected bosP(): void {
    this.dugumKes();
  }

  protected handleData(data: string): void {
    this.olay++;
    if ((this.olay & NABIZ_MASKESI) === 0) this.nabiz();
    if (this.acik !== null && !this.atla) {
      this.parca.push(data);
      if (++this.parcaKuyrugu >= BIRLESTIR_PARCA) {
        kuyrugaBirlestir(this.parca, this.parcaKuyrugu);
        this.parcaKuyrugu = 0;
      }
    }
  }

  /** Girdi bitti: kapanmamış bağlantı varsa metni şimdiye kadar toplananla kapatılır. */
  bitir(): void {
    this.baglantiKapat();
  }
}

/** `<a>`nın kırpılmış `href`i (karakter başvuruları HTML5 öznitelik kuralıyla çözülür); yoksa ya da boşsa `""`. `etiketMetni`: `getStarttagText`. */
function baglantiHrefi(attrs: Oznitelikler, etiketMetni: string): string {
  let href = attrs.find(([ad]) => ad === "href")?.[1];
  if (!href) return "";
  if (etiketMetni.includes("&")) {
    const ham = hamOznitelik(etiketMetni, "href");
    if (ham) href = oznitelikKacisi(ham);
  }
  return pyKirp(href);
}

/** Başlangıç etiketi metninden (`getStarttagText`) ilk `ad` özniteliğinin HAM değeri (karakter başvuruları çözülmemiş); değersiz ya da yoksa `null`. */
function hamOznitelik(etiketMetni: string, ad: string): string | null {
  TAGFIND_TOLERANT.lastIndex = 1;
  const eslesme = TAGFIND_TOLERANT.exec(etiketMetni);
  if (eslesme === null) return null;
  let k = eslesme[0].length + 1;
  const sonKonum = etiketMetni.length;
  while (k < sonKonum) {
    ATTRFIND_TOLERANT.lastIndex = k;
    const m = ATTRFIND_TOLERANT.exec(etiketMetni);
    if (m === null) return null;
    const adi = m[1] as string;
    const esittir = m[2];
    if (adi.toLowerCase() === ad) {
      if (!esittir) return null;
      const deger = m[3] ?? "";
      return tirnakliMi(deger) ? deger.slice(1, -1) : deger;
    }
    k += m[0].length;
  }
  return null;
}

/**
 * İç içe yer tutucu listeleri belge sırasıyla gezer, metni TEK GEÇİŞTE satırlara böler ve her satırı işler: yatay boşluk dizileri teke iner, uçlar kırpılır,
 * boş satırlar atılır, kalanlar `\n` ile birleştirilir. Sonuç, listelerin düz birleşiminin `split("\n")`'i üzerinde satır satır aynı işlemin sonucuyla
 * AYNIDIR; ama birleşik metin, satır dizisi ve işlenmiş satırların ikinci bir kopyası birlikte bellekte bulunmaz: tüketilen parçalar listeden hemen silinir
 * (çıktı ~64 KiB'lık düz bloklarda birikir) ve doruk bellek ≈ girdi + (kalan parçalar + biten bloklar ≈ çıktı) + son birleştirme olur.
 * Yinelemesizdir: iç içe tablo derinliği çağrı yığını sınırına takılmaz.
 */
function satirlariBirlestir(kok: Parca[]): string {
  const bloklar: string[] = [];
  const satirlar: string[] = []; // blok olmamış biten satırlar (hepsi boş olmayan)
  let satirlarKarakter = 0;
  const bitir = (ham: string): void => {
    const temiz = pyKirp(gorunmezsiz(ham).replace(YATAY_BOSLUK_DIZGESI, " "));
    if (temiz === "") return;
    satirlar.push(temiz);
    satirlarKarakter += temiz.length;
    if (satirlarKarakter >= BLOK_KARAKTER) {
      bloklar.push(satirlar.join("\n"));
      satirlar.length = 0;
      satirlarKarakter = 0;
    }
  };
  let satir = ""; // süren (henüz `\n` ile bitmemiş) satır
  const yigin: Array<[liste: Parca[], konum: number]> = [[kok, 0]];
  while (yigin.length > 0) {
    const ust = yigin[yigin.length - 1] as [Parca[], number];
    const liste = ust[0];
    let alt: Parca[] | null = null;
    while (ust[1] < liste.length) {
      const konum = ust[1]++;
      const oge = liste[konum] as Parca;
      liste[konum] = ""; // tüketildi: çöp toplayıcı parçayı hemen geri alabilir
      if (typeof oge !== "string") {
        alt = oge;
        break;
      }
      let bas = 0;
      for (;;) {
        const sonu = oge.indexOf("\n", bas);
        if (sonu === -1) {
          satir += bas === 0 ? oge : oge.slice(bas);
          break;
        }
        bitir(satir + oge.slice(bas, sonu));
        satir = "";
        bas = sonu + 1;
      }
    }
    if (alt !== null) {
      yigin.push([alt, 0]);
    } else {
      yigin.pop();
      liste.length = 0;
    }
  }
  bitir(satir);
  if (satirlar.length > 0) bloklar.push(satirlar.join("\n"));
  return bloklar.length === 1 ? (bloklar[0] as string) : bloklar.join("\n");
}

// --- besleme, sınırlar, genel işlevler (kodlama.py 809–973) ---------------------------------------------

interface Sinirlar {
  azamiKarakter: number;
  beslemeParcasi: number;
  yapiAzamiKarakter: number;
  iptal: (() => boolean) | null;
  besleIzle: ((uzunluk: number) => void) | null;
}

function sinirlariCoz(secenek: HtmlSecenekleri | undefined): Sinirlar {
  return {
    azamiKarakter: secenek?.azamiKarakter ?? HTML_AZAMI_KARAKTER,
    beslemeParcasi: secenek?.beslemeParcasi ?? HTML_BESLEME_PARCASI,
    yapiAzamiKarakter: secenek?.yapiAzamiKarakter ?? HTML_YAPI_AZAMI_KARAKTER,
    iptal: secenek?.iptal ?? null,
    besleIzle: secenek?.besleIzle ?? null,
  };
}

/** `azamiKarakter`'i aşan girdiyi hiçbir işlem yapmadan reddeder (`ayristirma`/`html_cok_buyuk`). */
function boyutDenetle(html: string, azami: number): void {
  if (html.length > azami && kodNoktasiUzunlugu(html) > azami) throw new AdaptorHatasi("ayristirma", "html_cok_buyuk");
}

/**
 * Ayrıştırıcının tamponu TAMAMLAYAMADIĞI bir yapı mı (etiket, yorum, bildirim, CDATA, bitiş etiketi), yoksa bekleyen düz METİN mi?
 *
 * Düz metin: tampon `<` ile başlamaz (`&nbsp&nbsp...`: ayrıştırıcı `&` sonrası `;`/boşluk görmeden metni yayımlamaz) ya da ham metin kipindedir ve tampon
 * kapanış etiketinin başlangıcıyla (`</script` + ayırıcı) BAŞLAMAZ. Kapanış etiketinin başlangıcıyla başlayan tampon yarım kalmış bir BİTİŞ ETİKETİdir.
 */
function bekleyenYapiMi(ay: AkisAyristirici): boolean {
  const ham = ay.rawdata;
  if (ham.length === 0) return false;
  if (ay.cdataOge !== null) return ay.cdataBastaMi();
  return ham.charCodeAt(0) === 0x3c;
}

/** `html`'i `beslemeParcasi`'lık parçalarla besler ve ayrıştırıcıyı kapatır (kodlama.py `_besle`). */
function besle(ay: AkisAyristirici, html: string, s: Sinirlar): void {
  const vekilli = VEKIL_VAR.test(html);
  const n = vekilli ? kodNoktasiUzunlugu(html) : html.length; // kod noktası
  let parca = s.beslemeParcasi;
  let konum = 0; // kod noktası
  let birim = 0; // UTF-16 konumu (vekilsiz girdide `konum`a eşit)
  while (konum < n) {
    if (s.iptal !== null && s.iptal()) throw new HtmlIptal();
    const bitis = vekilli ? kodNoktasiIlerle(html, birim, parca) : Math.min(birim + parca, html.length);
    const dilim = html.slice(birim, bitis);
    if (s.besleIzle !== null) s.besleIzle(vekilli ? kodNoktasiUzunlugu(dilim) : dilim.length);
    ay.feed(dilim);
    birim = bitis;
    konum += parca;
    const tampon = vekilli ? kodNoktasiUzunlugu(ay.rawdata) : ay.rawdata.length;
    if (!bekleyenYapiMi(ay)) {
      // Tampon yok ya da düz METİN: düzenli ifade geri-izleme yığını yok, sınırdan muaftır. Parça tamponla birlikte büyür AMA en çok `yapiAzamiKarakter`.
      parca = Math.max(s.beslemeParcasi, Math.min(tampon, s.yapiAzamiKarakter));
    } else {
      if (tampon > s.yapiAzamiKarakter) throw new AdaptorHatasi("ayristirma", "html_yapi_cok_buyuk");
      // Tamamlanmamış yapı varsa parça tamponla birlikte BÜYÜR ama tampon + parça `yapiAzamiKarakter + beslemeParcasi`'nı aşmaz.
      parca = Math.max(s.beslemeParcasi, Math.min(tampon, s.yapiAzamiKarakter + s.beslemeParcasi - tampon));
    }
  }
  ay.close();
}

/** `besle` + beklenmeyen ayrıştırma istisnalarının sabit kodlu `AdaptorHatasi`'ya çevrilmesi (içerik taşımaz, günlüğe girdi sızmaz). */
function ayristir(ay: AkisAyristirici, html: string, s: Sinirlar): void {
  try {
    besle(ay, ondalikBasvurulariSinirla(html), s);
  } catch (e) {
    if (e instanceof HtmlIptal || e instanceof Yeter || e instanceof AdaptorHatasi) throw e;
    // stdlib portu/`unescape`/düzenli ifade motoru kaynak kontrollü girdide çok çeşitli istisna atabilir (RangeError dahil)
    throw new AdaptorHatasi("ayristirma", "html_ayristirilamadi");
  }
}

/**
 * HTML'i düz metne çevirir.
 *
 * `script`, `style`, `nav` ve `template` alt ağaçlarıyla yorumlar atılır; blok öğeler (`p`, `div`, `li`, `tr`, `br`, `h1`...) satır sonuna çevrilir;
 * tablo hücreleri aynı satırda boşlukla ayrılır; art arda boşluklar (NBSP dahil) teke iner ve boş satırlar atılır. Yalnız `body` içeriği alınır
 * (`title` gibi `head` metni alınmaz).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`html_cok_buyuk` (girdi `HTML_AZAMI_KARAKTER`'i aşıyor), `ayristirma`/`html_yapi_cok_buyuk`
 *   (tek yapı `HTML_YAPI_AZAMI_KARAKTER`'i aşıyor), `ayristirma`/`html_ayristirilamadi` (beklenmeyen ayrıştırma istisnası).
 * @param secenek @internal test dikişi: adaptörler GEÇMEZ (bkz. `HtmlSecenekleri`).
 */
export function htmlMetne(html: string, secenek?: HtmlSecenekleri): string {
  const s = sinirlariCoz(secenek);
  boyutDenetle(html, s.azamiKarakter);
  const ay = new MetinAyrisici(s.iptal);
  ayristir(ay, html, s);
  return ay.sonuc();
}

/** `htmlBaglantilariSinirli`'nin Python dönüşü: `(bağlantılar, kesildi)`. */
export interface BaglantiSonucu {
  baglantilar: Array<[href: string, metin: string]>;
  kesildi: boolean;
}

/**
 * `htmlBaglantilari` + süzgeç + üst sınır (Python `html_baglantilari_sinirli`): `{baglantilar, kesildi}`.
 *
 * `kabul(href)` (kırpılmış `href` üzerinde, yalın bir işlev; `null` ise hepsi kabul) `true` dönmeyen bağlantılar atlanır ve metinleri hiç çıkarılmaz.
 * `azami` verilirse (≥ 0) en çok o kadar KABUL EDİLEN bağlantı döner; sınırı aşan ilk kabul edilen bağlantı görüldüğü anda ayrıştırma biter ve
 * `kesildi = true` olur (sonrakilere bakılmaz): belgede `azami`'den çok kabul edilen bağlantı varsa `true`, tam `azami` ya da daha azı varsa `false`.
 * @param secenek @internal test dikişi: adaptörler GEÇMEZ (bkz. `HtmlSecenekleri`).
 */
export function htmlBaglantilariSinirliAyrintili(
  html: string,
  kabul: ((href: string) => boolean) | null = null,
  azami: number | null = null,
  secenek?: HtmlSecenekleri,
): BaglantiSonucu {
  const s = sinirlariCoz(secenek);
  boyutDenetle(html, s.azamiKarakter);
  const ay = new BaglantiAyrisici(kabul, azami, s.iptal);
  try {
    ayristir(ay, html, s);
  } catch (e) {
    if (e instanceof Yeter) return { baglantilar: ay.baglantilar, kesildi: true };
    throw e;
  }
  ay.bitir();
  return { baglantilar: ay.baglantilar, kesildi: false };
}

/**
 * Görev arayüzündeki biçim: en çok `azami` KABUL EDİLEN bağlantı, belge sırasıyla `[href, metin]` (kesilip kesilmediği `htmlBaglantilariSinirliAyrintili`'de).
 * @param secenek @internal test dikişi: adaptörler GEÇMEZ (bkz. `HtmlSecenekleri`).
 */
export function htmlBaglantilariSinirli(
  html: string,
  azami: number | null,
  kabul: ((href: string) => boolean) | null = null,
  secenek?: HtmlSecenekleri,
): Array<[href: string, metin: string]> {
  return htmlBaglantilariSinirliAyrintili(html, kabul, azami, secenek).baglantilar;
}

/**
 * Belgedeki `href` taşıyan her `<a>` için `[href, bağlantı metni]`, belge sırasıyla.
 *
 * `href` özniteliğin kırpılmış değeridir (boş ya da değersiz `href` atlanır); bağlantı metni iç öğelerin metnidir ve boşlukları teke indirilmiştir
 * (yalnız görsel içeren bağlantıda `""`). Adres çözme, şema/host süzme ve metin kısaltma çağıranındır. `script`/`style` içindeki ve yorumdaki `<a ...>`
 * metinleri etiket değil ham metin/yorumdur: görünmez.
 * @param secenek @internal test dikişi: adaptörler GEÇMEZ (bkz. `HtmlSecenekleri`).
 */
export function htmlBaglantilari(html: string, secenek?: HtmlSecenekleri): Array<[href: string, metin: string]> {
  return htmlBaglantilariSinirliAyrintili(html, null, null, secenek).baglantilar;
}

// --- bağlantı satırları: liste sayfası okuyan adaptörler için (kodlama.py'de karşılığı yoktur) ------------------------------

/** Kabul edilen bağlantı ve önündeki metin. İki metinde de boşluklar teke inmiş, uçlar kırpılmıştır. */
export interface BaglantiSatiri {
  href: string;
  metin: string;
  /** Bir önceki KABUL EDİLEN bağlantının sonundan (ilkinde sayfanın başından) bu bağlantıya kadarki metin; aradaki reddedilen bağlantıların metni içindedir. */
  onceki: string;
}

const ATILAN_SATIR = kume("script style template");
/** Metni bölmeyen öğeler: `37<b>4</b>` tek sayıdır ("374"). Başka her öğe sınırı boşluktur: komşu iki alan birbirine yapışmaz. */
const SATIR_ICI = kume("b big em font i s small span strike strong tt u");

class SatirAyrisici extends Ayrisici {
  protected readonly atilanKume = ATILAN_SATIR;
  protected readonly ozelKume: ReadonlySet<string> = new Set<string>([...ATILAN_SATIR, ...YABANCI, "a"]);
  readonly satirlar: BaglantiSatiri[] = [];
  private acik: { href: string; onceki: string } | null = null;
  private readonly parcalar: string[] = []; // son sınırdan (kabul edilen bağlantının başı ya da sonu) bu yana gelen metin
  private readonly yazici = new ParcaYazici();

  constructor(
    private readonly kabul: (href: string) => boolean,
    iptal: (() => boolean) | null,
  ) {
    super(iptal);
  }

  /** Biriken metni verir ve sıfırlar. */
  private metniAl(): string {
    this.yazici.bosalt();
    const metin = pyBoslukBirlestir(gorunmezsiz(this.parcalar.join("")));
    this.parcalar.length = 0;
    return metin;
  }

  private ayir(tag: string): void {
    if (!this.atla && !SATIR_ICI.has(tag)) this.yazici.yaz(this.parcalar, " ");
  }

  protected override kapandi(tag: string): void {
    if (tag !== "a" || this.acik === null) return;
    this.satirlar.push({ href: this.acik.href, metin: this.metniAl(), onceki: this.acik.onceki });
    this.acik = null;
  }

  protected baslat(tag: string, attrs: Oznitelikler): void {
    this.ayir(tag);
    if (this.atla || tag !== "a") return;
    const href = baglantiHrefi(attrs, this.getStarttagText() ?? "");
    if (href && this.kabul(href)) this.acik = { href, onceki: this.metniAl() };
  }

  protected bitti(tag: string): void {
    this.ayir(tag);
  }

  protected bosP(): void {
    this.ayir("p");
  }

  protected handleData(data: string): void {
    this.olay++;
    if ((this.olay & NABIZ_MASKESI) === 0) this.nabiz();
    if (!this.atla) this.yazici.yaz(this.parcalar, data);
  }

  /** Girdi bitti: kapanmamış bağlantı eldeki metinle kapanır. */
  bitir(): void {
    this.kapandi("a");
  }
}

/**
 * `kabul(href)` (kırpılmış, varlıkları çözülmüş, göreli olabilen `href`) `true` dönen bağlantılar, belge sırasıyla; her biri önündeki metinle. Numarası ve tarihi bağlantının içinde ya da önünde yazan liste
 * sayfaları içindir. `script`, `style` ve `template` metni alınmaz; `nav`, `head` ve form metni alınır.
 *
 * @throws {AdaptorHatasi} `htmlMetne` ile aynı.
 * @param secenek @internal test dikişi: adaptörler GEÇMEZ (bkz. `HtmlSecenekleri`).
 */
export function htmlBaglantiSatirlari(html: string, kabul: (href: string) => boolean, secenek?: HtmlSecenekleri): BaglantiSatiri[] {
  const s = sinirlariCoz(secenek);
  boyutDenetle(html, s.azamiKarakter);
  const ay = new SatirAyrisici(kabul, s.iptal);
  ayristir(ay, html, s);
  ay.bitir();
  return ay.satirlar;
}
