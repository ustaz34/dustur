// DOCX → metin. Bağımlılık yok: zip'i merkezî dizinden, XML'i akarken okuyan küçük bir okuyucu; açma işi çalışma zamanının `DecompressionStream("deflate-raw")`idir.
//
// Girdi dış siteden gelir; bozuk ya da şişirilmiş dosyada iş güvenle durur (`AdaptorHatasi`, sebep `pdf_donusturulemedi`):
//   * `zip_bicimi`: zip açılıyor ama içinde `word/document.xml` yok (başka belge taşıyan zip)
//   * `docx_bozuk`: zip ya da XML tutarsız; CRC ya da boy tutmuyor; parolalı girdi
//   * `docx_cok_buyuk`: XML 32 MiB'ı aşıyor (başlık öyle söylüyor ya da açılırken öyle çıkıyor)
//   * `metin_katmani_yok`: belgede hiç metin yok (yalnız resim); `pdfMetne` ile aynı anlam, resim uyarısı orada da hatadan önce yazılır
// Metin 4 milyon karakteri aşarsa `ayristirma`/`belge_metni_cok_buyuk`. Hata iletisi belge içeriği taşımaz.
//
// XML bütün hâlinde bellekte tutulmaz: açılan parçalar çözülür, okunur, bırakılır (isolate belleği 128 MB'tır; 32 MiB'lık XML'in dizgisi tek başına 64 MB eder).
//
// Metin: her paragraf ve satır sonu bir satırdır; boş satır yazılmaz, satırların başı ve sonu kırpılır. Aynı içeriğin iki yazımından (`mc:AlternateContent`) ilk metin veren kol okunur: önce `mc:Choice`, o metin
// vermediyse `mc:Fallback`.
// Gelmeyenler: silinmiş ve taşınmış metin, alan kodları, denklemler (`m:t`), simge yazı tipi karakterleri (`w:sym`), koşunun kendi biçiminde gizli yazılmış metin (`w:vanish`); ayrı dosyalarda duran üst/alt
// bilgi, dipnot ve OTOMATİK SIRA NUMARALARI (Word'de görünen «1)» `document.xml`de yazmaz).
// Bilinen sınır: gizlilik biçemden (`word/styles.xml`) geliyorsa görülmez, o metin çıktıya girer.
//
// RESİM. Resimde kalan yazı okunmaz; büyük bir resim varsa `uyarilar`a `govde_resim_olabilir` yazılır. Ölçütün sayıları PDF'inkidir (`pdf-resim.ts`: `resimBuyukMu`), sayfa eni resmin bölümünün `w:pgSz`idir. Word'de
// sayfa sınırı yazmaz: resmin sayfadaki yeri ve o sayfanın yazısı bilinmez, bu yüzden yazısı bol belgedeki ve sayfanın üstündeki büyük resim de sayılır. PDF'in sayfa başına topladığı küçük resimler burada aralarındaki
// yazıya göre toplanır (`ResimKumesi`): parçalı tarama ve yan yana görseller de büyük resimdir.
//   * Resim: `w:drawing` (resim, grafik, SmartArt; yazı kutusu ve şekil ancak içine resim konmuşsa) ve eski `w:pict`/`w:object` içindeki `v:imagedata`. Grup tek resimdir, eni grubun enidir.
//   * Metin kuralı burada da geçer: silinmiş, taşınmış ve gizli yerdeki resim sayılmaz; aynı içeriğin iki yazımından ilk resim veren kol sayılır.
//   * Okunamayan ölçü bütün sayfa sayılır. Üst/alt bilgi okunmadığı için oradaki logo uyarı vermez.
//   * Gömülü belge (`w:altChunk`, `w:subDoc`) ayrı dosyadadır, okunmaz: varsa aynı uyarı verilir.
//   * Görülmeyen: resimle doldurulmuş eski şekil (`v:fill`), eski WordArt yazısı (`v:textpath`), dar resim, aralarında çok yazı olan küçük resimler.

import { GOVDE_RESIM_UYARISI } from "../govde-resim";
import { gorunmezsiz } from "../gorunmez";
import { AdaptorHatasi } from "./hata";
import { ResimKumesi, resimPayi } from "./pdf-resim";

/** `word/document.xml`in açılmış hâlinin üst sınırı. Başlığa güvenilmez: açılırken sayılır. */
export const DOCX_XML_AZAMI_BAYT = 32 * 1024 * 1024;
/** Bir belgeden çıkan metnin üst sınırı (PDF ve DOCX; `belge-metni.ts` de bunu kullanır). */
export const BELGE_METIN_AZAMI_KARAKTER = 4 * 1024 * 1024;

const bozuk = (): AdaptorHatasi => new AdaptorHatasi("pdf_donusturulemedi", "docx_bozuk");
const cokBuyuk = (): AdaptorHatasi => new AdaptorHatasi("pdf_donusturulemedi", "docx_cok_buyuk");
export const metinCokBuyuk = (): AdaptorHatasi => new AdaptorHatasi("ayristirma", "belge_metni_cok_buyuk");

// --- zip -------------------------------------------------------------------------------------------------------
// Biçim: PKWARE APPNOTE 6.3.x. `DataView` dosyanın dışını okutmaz (`RangeError`); `docxMetne` bunu `docx_bozuk`a çevirir.

const BELGE_ADI = new TextEncoder().encode("word/document.xml");
const YEREL_BASLIK = 0x04034b50;
const MERKEZ_KAYDI = 0x02014b50;
const DIZIN_SONU = 0x06054b50;
const ZIP64_DIZIN_SONU = 0x06064b50;
const ZIP64_YER_BULUCU = 0x07064b50;
const DIZIN_SONU_BOYU = 22;
const ZIP64_YER_BULUCU_BOYU = 20;
const NOT_AZAMI = 0xffff;
/** Bu değerdeki alanın gerçeği zip64 kaydındadır. */
const Z16 = 0xffff;
const Z32 = 0xffffffff;

type ZipVerisi = { yontem: number; crc: number; boy: number; veri: Uint8Array };

/** 64 bitlik alan. 2^53'ü aşan değer yuvarlanır; zaten her sınır denetiminden döner. */
const oku64 = (v: DataView, o: number): number => Number(v.getBigUint64(o, true));

/** Merkezî dizinin dosyadaki aralığı. Birden çok diske bölünmüş arşiv okunmaz. */
function merkezDizini(v: DataView): { bas: number; son: number } {
  let o = v.byteLength - DIZIN_SONU_BOYU;
  const enErken = Math.max(0, o - NOT_AZAMI);
  // Kayıt sondadır; ardında yalnız uzunluğunu kendisinin söylediği arşiv notu bulunabilir.
  while (o >= enErken && !(v.getUint32(o, true) === DIZIN_SONU && o + DIZIN_SONU_BOYU + v.getUint16(o + 20, true) <= v.byteLength)) o--;
  if (o < enErken) throw bozuk();

  let disk = v.getUint16(o + 4, true);
  let dizinDiski = v.getUint16(o + 6, true);
  let buDiskteki = v.getUint16(o + 8, true);
  let adet = v.getUint16(o + 10, true);
  let boy = v.getUint32(o + 12, true);
  let bas = v.getUint32(o + 16, true);
  if (buDiskteki === Z16 || adet === Z16 || boy === Z32 || bas === Z32) {
    const y = o - ZIP64_YER_BULUCU_BOYU;
    if (v.getUint32(y, true) !== ZIP64_YER_BULUCU) throw bozuk();
    const z = oku64(v, y + 8);
    if (v.getUint32(z, true) !== ZIP64_DIZIN_SONU) throw bozuk();
    disk = v.getUint32(z + 16, true);
    dizinDiski = v.getUint32(z + 20, true);
    buDiskteki = oku64(v, z + 24);
    adet = oku64(v, z + 32);
    boy = oku64(v, z + 40);
    bas = oku64(v, z + 48);
  }
  if (disk !== 0 || dizinDiski !== 0 || buDiskteki !== adet || bas + boy > o) throw bozuk();
  return { bas, son: bas + boy };
}

const belgeAdiMi = (b: Uint8Array, o: number, boy: number): boolean => boy === BELGE_ADI.length && BELGE_ADI.every((x, i) => b[o + i] === x);

/** Merkezî dizindeki kaydın gösterdiği veri. Boylar ve CRC yalnız dizinden alınır: yerel başlık onları boş (veri tanımlayıcısı) ya da yanlış taşıyabilir. */
function veriyiBul(b: Uint8Array, v: DataView, kayit: number, dizinBasi: number): ZipVerisi {
  const bayrak = v.getUint16(kayit + 8, true);
  const yontem = v.getUint16(kayit + 10, true);
  const crc = v.getUint32(kayit + 16, true);
  let sikisikBoy = v.getUint32(kayit + 20, true);
  let boy = v.getUint32(kayit + 24, true);
  let yer = v.getUint32(kayit + 42, true);
  if (boy === Z32 || sikisikBoy === Z32 || yer === Z32) {
    // zip64 ek alanı (kimlik 1): yalnız 0xFFFFFFFF yazılmış alanlar, bu sırayla ve sekizer bayt.
    let e = kayit + 46 + v.getUint16(kayit + 28, true);
    const ekSonu = e + v.getUint16(kayit + 30, true);
    while (e + 4 <= ekSonu && v.getUint16(e, true) !== 1) e += 4 + v.getUint16(e + 2, true);
    const alanSonu = e + 4 <= ekSonu ? Math.min(ekSonu, e + 4 + v.getUint16(e + 2, true)) : 0;
    e += 4;
    const sonraki = (): number => {
      if (e + 8 > alanSonu) throw bozuk();
      e += 8;
      return oku64(v, e - 8);
    };
    if (boy === Z32) boy = sonraki();
    if (sikisikBoy === Z32) sikisikBoy = sonraki();
    if (yer === Z32) yer = sonraki();
  }
  if ((bayrak & 1) !== 0 || v.getUint16(kayit + 34, true) !== 0 || (yontem !== 0 && yontem !== 8)) throw bozuk(); // parolalı; başka diskte; bilinmeyen yöntem

  if (v.getUint32(yer, true) !== YEREL_BASLIK) throw bozuk();
  const adBoyu = v.getUint16(yer + 26, true);
  if (!belgeAdiMi(b, yer + 30, adBoyu)) throw bozuk();
  const bas = yer + 30 + adBoyu + v.getUint16(yer + 28, true); // ek alan yerelde ve merkezde farklı boyda olabilir
  if (bas + sikisikBoy > dizinBasi) throw bozuk();
  return { yontem, crc, boy, veri: b.subarray(bas, bas + sikisikBoy) };
}

function belgeXmliniBul(b: Uint8Array): ZipVerisi {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const { bas, son } = merkezDizini(v);
  let kayit = -1;
  for (let o = bas; o < son; ) {
    if (o + 46 > son || v.getUint32(o, true) !== MERKEZ_KAYDI) throw bozuk();
    const adBoyu = v.getUint16(o + 28, true);
    const sonraki = o + 46 + adBoyu + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
    if (sonraki > son) throw bozuk();
    if (belgeAdiMi(b, o + 46, adBoyu)) {
      if (kayit >= 0) throw bozuk(); // aynı ad iki kez: hangisinin belge olduğu bilinemez
      kayit = o;
    }
    o = sonraki;
  }
  if (kayit < 0) throw new AdaptorHatasi("pdf_donusturulemedi", "zip_bicimi");
  return veriyiBul(b, v, kayit, bas);
}

const CRC_TABLOSU = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crcIlerlet(crc: number, b: Uint8Array): number {
  let c = crc;
  for (let i = 0; i < b.length; i++) c = CRC_TABLOSU[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return c;
}

// --- açma ------------------------------------------------------------------------------------------------------

/** Açma akışına bir kerede verilen girdi. Deflate en çok ≈ 1.032 kat açılır: tek parçanın çıktısı 17 MiB'ı geçemez. */
const GIRDI_PARCASI = 16 * 1024;
const SAKLANAN_PARCA = 64 * 1024;

const SOLUK = Symbol("soluk");
const solukAl = (): Promise<typeof SOLUK> => new Promise((coz) => setTimeout(() => coz(SOLUK), 0));
const yut = (): undefined => undefined;

function* saklananParcalar(veri: Uint8Array): Generator<Uint8Array> {
  for (let i = 0; i < veri.length; i += SAKLANAN_PARCA) yield veri.subarray(i, i + SAKLANAN_PARCA);
}

/**
 * Deflate verisini parça parça açar. Çıktıyı saymak tek başına yetmez: workerd'in `DecompressionStream`'inde geri basınç yoktur, yazılan her bayt okuyan olmasa da açılıp iç tamponda birikir. Bu yüzden girdi
 * küçük parçalarla ve ancak önceki parçanın çıktısı okununca verilir. Ölçüldü (workerd, 2 GiB'a açılan girdi, 32 MiB'ta duran okuyan): okuyan arada bir olay döngüsüne dönerse beklemesiz yazımda 2 GiB'ın hepsi
 * açılıyor, beklemeyle en çok 16 MiB; girdi tek parça verilirse okuyan ne yaparsa yapsın hepsi açılıyor.
 *
 * Çağıran döngüyü erken bırakırsa (sınır, bozuk XML) akış iptal edilir; girdinin kalanı açılmaz. Yalnız test için dışa açıktır.
 */
export async function* acilanParcalar(veri: Uint8Array): AsyncGenerator<Uint8Array> {
  const akis = new DecompressionStream("deflate-raw");
  const yazici = akis.writable.getWriter();
  const okuyucu = akis.readable.getReader();
  yazici.closed.catch(yut); // akış hatası okumadan da gelir; buradaki kopyası sahipsiz kalmasın
  const oku = (): ReturnType<typeof okuyucu.read> => {
    const okuma = okuyucu.read();
    okuma.catch(yut);
    return okuma;
  };
  try {
    let okuma = oku();
    for (let i = 0; i < veri.length; i += GIRDI_PARCASI) {
      yazici.write(veri.slice(i, i + GIRDI_PARCASI)).catch(yut);
      for (;;) {
        const sonuc = await Promise.race([okuma, solukAl()]);
        if (sonuc === SOLUK) break; // okunacak çıktı kalmadı: sıradaki parça verilebilir
        if (sonuc.done) return;
        yield sonuc.value;
        okuma = oku();
      }
    }
    yazici.close().catch(yut);
    for (let sonuc = await okuma; !sonuc.done; sonuc = await oku()) yield sonuc.value;
  } finally {
    yazici.abort().catch(yut);
    okuyucu.cancel().catch(yut);
  }
}

// --- XML -------------------------------------------------------------------------------------------------------

const VARLIKLAR: ReadonlyMap<string, string> = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);
/** `&` ile `;` arasının (ikisi dâhil) üst sınırı; en uzun olağan başvuru `&#x10FFFF;` 10 karakterdir. */
const VARLIK_AZAMI = 16;
const OGE_ADI_AZAMI = 256;
/** Öznitelikleri okunan ögeler (öneksiz); bunlara `w:pict` ve `w:object`in çocukları eklenir (`style`). Başka etiketin öznitelikleri saklanmaz, uzunluğu sınırsızdır. */
const OZNITELIKLI = new Set(["vanish", "extent", "pgSz"]);
/** Okunan etiketin öznitelikleri. Aşan `w:vanish` belgeyi bozuk yapar (metnin gizli olup olmadığı bilinemez); aşan resmin ölçüsü ilk 16 KiB'ta aranır, orada yoksa okunamamış sayılır. */
const OZNITELIK_AZAMI = 16 * 1024;
const DERINLIK_AZAMI = 1000;

/** Beş temel varlık ve sayısal karakter başvurusu. Başkası (HTML varlığı, DOCTYPE'ın tanımladığı varlık) genişletilmez: belge bozuk sayılır, metin sessizce eksilmez. */
function varlikDegeri(ad: string): string {
  const temel = VARLIKLAR.get(ad);
  if (temel !== undefined) return temel;
  const m = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(ad);
  if (!m) throw bozuk();
  const kod = m[1] !== undefined ? parseInt(m[1], 16) : parseInt(m[2]!, 10);
  // XML 1.0 `Char`
  const gecerli = kod === 0x9 || kod === 0xa || kod === 0xd || (kod >= 0x20 && kod <= 0xd7ff) || (kod >= 0xe000 && kod <= 0xfffd) || (kod >= 0x10000 && kod <= 0x10ffff);
  if (!gecerli) throw bozuk();
  return String.fromCodePoint(kod);
}

function varliklariCoz(s: string): string {
  let cikti = "";
  let i = 0;
  for (let a = s.indexOf("&"); a >= 0; a = s.indexOf("&", i)) {
    const n = s.indexOf(";", a);
    if (n < 0 || n - a >= VARLIK_AZAMI) throw bozuk();
    cikti += s.slice(i, a) + varlikDegeri(s.slice(a + 1, n));
    i = n + 1;
  }
  return i === 0 ? s : cikti + s.slice(i);
}

/**
 * Sıradaki öznitelik (XML 1.0 `S Name Eq AttValue`). Yapışkandır: yalnız bir öncekinin bittiği yerden dener. İleri konumlardan yeniden başlayan bir kalıp (`g`) eşittir taşımayan uzun parçada kareseldi: böyle
 * 30.000 etiketli belge ≈ 45 sn sürüyordu.
 */
const OZNITELIK = /[ \t\r\n]+([^ \t\r\n="'/]+)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/y;

const yerelAd = (ad: string): string => ad.slice(ad.indexOf(":") + 1);

/**
 * Öneksiz ad → değer; ad alanı bildirimleri dışında. `ham`, etiketin adından sonrası ve kapanıştan öncesidir; baştan sona öznitelik değilse belge bozuktur. `kesik`: sınırda kesildi, sonu yarım olabilir.
 */
function oznitelikler(ham: string, kesik: boolean): Map<string, string> {
  const bulunan = new Map<string, string>();
  let okunan = 0;
  OZNITELIK.lastIndex = 0;
  for (let m = OZNITELIK.exec(ham); m !== null; m = OZNITELIK.exec(ham)) {
    okunan = OZNITELIK.lastIndex;
    if (!m[1]!.startsWith("xmlns")) bulunan.set(yerelAd(m[1]!), m[2] ?? m[3]!);
  }
  if (!kesik && /[^ \t\r\n]/.test(ham.slice(okunan))) throw bozuk();
  return bulunan;
}

/** Açma/kapama ögesi (`<w:vanish/>`, `<w:vanish w:val="0"/>`): değer yoksa açıktır. */
const acikMi = (deger = "1"): boolean => !["0", "false", "off"].includes(deger.trim());

// --- resim ölçüleri: hepsi EMU'ya çevrilir

/** 1 birim kaç EMU? */
const EMU: Readonly<Record<string, number>> = { pt: 12_700, px: 9_525, in: 914_400, cm: 360_000, mm: 36_000, pc: 152_400, pi: 152_400 };
/** `w:pgSz`in birimi: noktanın yirmide biri. */
const TWIP = 635;
const A4 = { en: 210 * 36_000, boy: 297 * 36_000 };
/** Word'ün en büyük sayfası (22 inç). Ondan büyük ölçü okunamamış sayılır: akıl dışı bir sayfada her resim küçük görünürdü. */
const SAYFA_AZAMI = 31_680 * TWIP;

/** Ölçü, EMU; okunamıyorsa ya da sıfırsa `NaN`. `birimsiz`: birimi yazılmamış sayının birimi. */
function olcu(deger: string | undefined, birimsiz: number): number {
  const m = /^([0-9]+(?:\.[0-9]*)?|\.[0-9]+) ?([a-z]{2})?$/i.exec((deger ?? "").trim());
  const emu = m === null ? NaN : Number(m[1]) * (m[2] === undefined ? birimsiz : (EMU[m[2].toLowerCase()] ?? NaN));
  return emu > 0 ? emu : NaN;
}

/** `w:pgSz` ölçüsü; okunamıyorsa A4'ünki. */
function sayfaOlcusu(deger: string | undefined, a4: number): number {
  const o = olcu(deger, TWIP);
  return o <= SAYFA_AZAMI ? o : a4;
}

/** VML `style`ındaki en ve boy; birimsiz sayı pikseldir. */
function stilOlculeri(stil: string | undefined): [en: number, boy: number] {
  const alanlar = new Map((stil ?? "").split(";").map((s) => [s.slice(0, s.indexOf(":")).trim().toLowerCase(), s.slice(s.indexOf(":") + 1)]));
  return [olcu(alanlar.get("width"), EMU["px"]!), olcu(alanlar.get("height"), EMU["px"]!)];
}

/**
 * Açık `w:drawing` ya da (`vml`) `w:pict`, `w:object`; ölçü ve işaretler okunmakta olan çocuğunundur, her çocuk ayrı çizimdir. `sekil`: içinde şekil ya da yazı kutusu var; o hâlde ancak `resim` de varsa resimdir.
 * Ölçü 0: daha okunmadı. `NaN`: okunamadı.
 */
type Cizim = { derinlik: number; vml: boolean; cocuk: number; en: number; boy: number; sekil: boolean; resim: boolean };
/**
 * Büyük resmin (`adet` 1) ya da büyük eden kümenin ölçüsü, EMU; kümenin en ve boyu yoktur, okunamayan ölçü gibi `NaN`dır. `pay`: sayfada kapladığı pay. `yer`: metinde kendisinden önce gelen karakter sayısı.
 */
export type BuyukResim = { adet: number; pay: number; en: number; boy: number; yer: number };
/** Yeri saklanan büyük resim sayısı: yalnız ölçüm içindir (`tools/olcum/reklam-docx-olc.mjs`). */
const YER_AZAMI = 50;
/** Bir bölümde ölçülen resim sayısı. Fazlası ölçülmez, büyük sayılır: 32 MiB XML'e milyonlarca resim sığar, hepsinin ölçüsü bellekte tutulamaz. */
const BEKLEYEN_AZAMI = 10_000;
/** Şeklin ya da grubun içindeki resim; grafik, SmartArt ve el yazısının yazısı da ayrı dosyadadır. */
const RESIMLER = new Set(["blip", "chart", "relIds", "contentPart"]);

/**
 * Dizginin kendi başına duran kopyası. V8'de uzun dizginin dilimi (`slice`; değişiklik yapmayan `trim` ve `replace` de) bütün dizgiyi yaşatır: XML parçasından saklanan her metin buradan geçmezse
 * okunan XML'in hepsi bellekte kalır (`docx-bellek.test.ts`).
 */
const duzKopya = (s: string): string => ` ${s}`.slice(1);

type Durum = "metin" | "etiket" | "yorum" | "komut" | "cdata" | "doctype";

/**
 * `word/document.xml`i parça parça okuyup metnini çıkarır. Parça sınırı her yere düşebilir: yarım kalan kısa yapı (`#kalan`, en çok `VARLIK_AZAMI` karakter) sonraki parçanın başına eklenir, uzun yapılar
 * (`#durum`) kaldığı yerden sürer; hiçbir karakter ikinci kez taranmaz. Yalnız test için dışa açıktır.
 */
export class BelgeXmlOkuyucu {
  #durum: Durum = "metin";
  #kalan = "";
  /** Açık ögelerin adları. */
  readonly #yigin: string[] = [];
  /** Kökün (`w:document`) öneki; Word `w:` yazar, başka araçlar `ns0:` ya da öneksiz yazabilir. Kök görülmeden `null`. */
  #onek: string | null = null;
  /** Atlanan alt ağacın kökünün derinliği; atlanmıyorsa 0. */
  #atlanan = 0;
  /** Açık `mc:AlternateContent` ögelerinin her biri için, açıldığı andaki `#yazilan` ve `resim`. */
  readonly #secenekler: { yazilan: number; resim: number }[] = [];
  /** Şimdiye kadar yazılan metnin boşluk dışındaki karakter sayısı. */
  #yazilan = 0;

  // Resimler
  /** Belgedeki resim sayısı. */
  resim = 0;
  /** Büyük resim ve büyük eden küme sayısı; `bitir`den sonra tamdır. */
  buyukResim = 0;
  /** Okunmayan gömülü belge sayısı. */
  gomulu = 0;
  /** Büyüklerin ilk `YER_AZAMI` tanesi. */
  readonly yerler: BuyukResim[] = [];
  /** Açık çizimler, içteki sonda. */
  readonly #cizimler: Cizim[] = [];
  /** Yalnız metni okunan seçenek kolunun derinliği (önceki kol resim verdi); yoksa 0. */
  #resimsiz = 0;
  /** Okunmakta olan bölümün resimleri; sayfa eni bölümün sonunda yazılır. En çok `BEKLEYEN_AZAMI`. `harf`: önündeki yazı, boşluksuz. */
  #bekleyen: { en: number; boy: number; harf: number; yer: number }[] = [];
  readonly #kume = new ResimKumesi();
  #sayfa = A4;
  /** Bölüm ayarını taşıyan paragrafın derinliği: bölüm o paragrafla biter. Yoksa 0. */
  #sonParagraf = 0;
  /** İçinde bölüm ayarı olamayacak en dıştaki ögenin derinliği; yoksa 0. */
  #bolumsuz = 0;

  // Okunmakta olan etiket ya da DOCTYPE
  #ad = "";
  #adBitti = false;
  #kapanis = false;
  #egik = false;
  #tirnak = "";
  #acilar = 0;
  /** Öznitelikleri okunan etikette (`#okunurMu`) adın ardından gelen her şey (kendini kapatan ögede `/` dâhil); başka etiketlerde boş. */
  #ham = "";
  /** `#ham`, `OZNITELIK_AZAMI`de kesildi mi? */
  #kesik = false;

  // Çıktı. `#taze` ve `#satirlar` okunmakta olan parçanın dilimlerini taşıyabilir; parça bitince düz kopyaları `#satir` ve `#bloklar`a geçer.
  /** Bitmemiş satırın önceki parçalardan gelen başı. */
  #satir = "";
  /** Bitmemiş satırın bu parçadan gelen devamı. */
  #taze = "";
  /** Bu parçada biten satırlar. */
  #satirlar: string[] = [];
  /** Önceki parçalarda biten satırlar; blok başına bir ya da çok satır. */
  readonly #bloklar: string[] = [];
  /** Biten satırların karakter sayısı, satır sonlarıyla. */
  #boy = 0;

  besle(parca: string): void {
    const s = this.#kalan + parca;
    this.#kalan = "";
    let i = 0;
    while (i < s.length) {
      if (this.#durum === "metin") i = s[i] === "<" ? this.#isaret(s, i) : this.#metin(s, i);
      else if (this.#durum === "etiket") i = this.#etiket(s, i);
      else if (this.#durum === "yorum") i = this.#sonaKadar(s, i, "-->");
      else if (this.#durum === "komut") i = this.#sonaKadar(s, i, "?>");
      else if (this.#durum === "cdata") i = this.#sonaKadar(s, i, "]]>");
      else i = this.#doctype(s, i);
    }
    this.#duzlestir();
  }

  /** Belgenin metni; hiç metin yoksa boş dizgi. */
  bitir(): string {
    if (this.#durum !== "metin" || this.#kalan !== "" || this.#onek === null || this.#yigin.length > 0) throw bozuk();
    this.#satirBitir();
    this.#duzlestir();
    this.#bolumBitir();
    return this.#bloklar.join("\n");
  }

  /** Parçadan kalan bütün metni düz kopyaya çevirir. Uzun bir satırın önceki parçalardan gelen başı yeniden kopyalanmaz (tek paragraflık belgede iş ikinci dereceden olurdu). */
  #duzlestir(): void {
    if (this.#satirlar.length > 0) {
      this.#bloklar.push(duzKopya(this.#satirlar.join("\n")));
      this.#satirlar = [];
    }
    if (this.#taze !== "") {
      this.#satir += duzKopya(this.#taze);
      this.#taze = "";
    }
  }

  #sakla(s: string, i: number): number {
    this.#kalan = s.slice(i);
    return s.length;
  }

  /** Sıradaki `<`e kadar metin. */
  #metin(s: string, i: number): number {
    const son = s.indexOf("<", i);
    if (son >= 0) {
      this.#metinAl(s.slice(i, son), true);
      return son;
    }
    const a = s.lastIndexOf("&");
    const yarimVarlik = a >= i && s.length - a < VARLIK_AZAMI && !s.includes(";", a);
    this.#metinAl(s.slice(i, yarimVarlik ? a : s.length), true);
    return yarimVarlik ? this.#sakla(s, a) : s.length;
  }

  /** `<` ile başlayan yapının türü. */
  #isaret(s: string, i: number): number {
    const c = s[i + 1];
    if (c === undefined) return this.#sakla(s, i);
    if (c === "?") {
      this.#durum = "komut";
      return i + 2;
    }
    if (c !== "!") {
      this.#durum = "etiket";
      this.#ad = "";
      this.#ham = "";
      this.#kesik = false;
      this.#adBitti = false;
      this.#egik = false;
      this.#kapanis = c === "/";
      return i + (this.#kapanis ? 2 : 1);
    }
    for (const [imza, durum] of [
      ["<!--", "yorum"],
      ["<![CDATA[", "cdata"],
      ["<!DOCTYPE", "doctype"],
    ] as const) {
      if (s.startsWith(imza, i)) {
        if (durum === "doctype" && this.#onek !== null) throw bozuk(); // yalnız kökten önce durabilir
        this.#durum = durum;
        this.#acilar = 1;
        return i + imza.length;
      }
      if (s.length - i < imza.length && imza.startsWith(s.slice(i))) return this.#sakla(s, i);
    }
    throw bozuk();
  }

  /** Yorum, işlem yönergesi ya da CDATA: `son`a kadar ilerler. Yalnız CDATA metindir. */
  #sonaKadar(s: string, i: number, son: string): number {
    const j = s.indexOf(son, i);
    const kesim = j >= 0 ? j : Math.max(i, s.length - (son.length - 1)); // `son`un ilk karakterleri bu parçada kalmış olabilir
    if (this.#durum === "cdata") this.#metinAl(s.slice(i, kesim), false);
    if (j < 0) return this.#sakla(s, kesim);
    this.#durum = "metin";
    return j + son.length;
  }

  /** Tırnak içindeysek kapanış tırnağının ardına geçer (`>` ve `/` öznitelik değerinde anlamsızdır); tırnak bu parçada kapanmıyorsa parçanın sonu. */
  #tirnagiGec(s: string, i: number): number {
    const j = s.indexOf(this.#tirnak, i);
    if (j < 0) return s.length;
    this.#tirnak = "";
    return j + 1;
  }

  #etiket(s: string, i: number): number {
    let bas = i; // özniteliklerin bu parçadaki başı
    while (i < s.length) {
      if (this.#tirnak !== "") {
        i = this.#tirnagiGec(s, i);
        continue;
      }
      const c = s[i++]!;
      if (c === ">") {
        this.#durum = "metin";
        this.#hamAl(s, bas, i - 1);
        this.#etiketBitti();
        return i;
      }
      if (c === "<") throw bozuk();
      if (c === '"' || c === "'") this.#tirnak = c;
      this.#egik = c === "/";
      if (this.#egik || c === " " || c === "\t" || c === "\n" || c === "\r") {
        if (!this.#adBitti) bas = i - 1;
        this.#adBitti = true;
      } else if (!this.#adBitti) {
        this.#ad += c;
        if (this.#ad.length > OGE_ADI_AZAMI) throw bozuk();
      }
    }
    this.#hamAl(s, bas, i);
    return i;
  }

  #okunurMu(): boolean {
    const cizim = this.#cizimler.at(-1);
    return OZNITELIKLI.has(yerelAd(this.#ad)) || (cizim !== undefined && cizim.vml && cizim.derinlik === this.#yigin.length);
  }

  #hamAl(s: string, bas: number, son: number): void {
    if (!this.#adBitti || this.#kesik || !this.#okunurMu()) return;
    this.#ham += s.slice(bas, son);
    if (this.#ham.length <= OZNITELIK_AZAMI) return;
    if (yerelAd(this.#ad) === "vanish") throw bozuk();
    this.#kesik = true;
    this.#ham = this.#ham.slice(0, OZNITELIK_AZAMI); // sonuç, etiketin kaç parçada geldiğine bağlı olmasın
  }

  #oznitelikler(): Map<string, string> {
    return oznitelikler(this.#egik && !this.#kesik ? this.#ham.slice(0, -1) : this.#ham, this.#kesik);
  }

  /** DOCTYPE bütünüyle atlanır: içindeki bildirimler okunmaz, dış varlık istenmez. */
  #doctype(s: string, i: number): number {
    while (i < s.length) {
      if (this.#tirnak !== "") {
        i = this.#tirnagiGec(s, i);
        continue;
      }
      const c = s[i++]!;
      if (c === '"' || c === "'") this.#tirnak = c;
      else if (c === "<") this.#acilar++;
      else if (c === ">" && --this.#acilar === 0) {
        this.#durum = "metin";
        return i;
      }
    }
    return i;
  }

  #etiketBitti(): void {
    if (this.#ad === "") throw bozuk();
    if (!this.#kapanis) this.#ac(this.#ad);
    if (this.#kapanis || this.#egik) this.#kapat(this.#ad);
  }

  #ac(ad: string): void {
    const ust = this.#yigin.at(-1);
    if (ust === undefined) {
      if (this.#onek !== null || !/^(?:[^:]+:)?document$/.test(ad)) throw bozuk(); // ikinci kök ya da başka belge
      this.#onek = ad.slice(0, -"document".length);
    }
    if (this.#yigin.push(ad) > DERINLIK_AZAMI) throw bozuk();
    if (this.#atlanan > 0) return;
    const onek = this.#onek!;
    if (ust?.endsWith(":AlternateContent")) {
      const once = this.#secenekler.at(-1)!;
      if (this.#yazilan > once.yazilan) this.#atlanan = this.#yigin.length; // önceki kol metin verdi: bu, aynı içeriğin öbür yazımı
      else if (this.resim > once.resim && this.#resimsiz === 0) this.#resimsiz = this.#yigin.length; // önceki kol resim verdi
    } else if (ad.endsWith(":AlternateContent")) this.#secenekler.push({ yazilan: this.#yazilan, resim: this.resim });
    this.#cizimIci(ad);
    if (!ad.startsWith(onek)) return;
    switch (ad.slice(onek.length)) {
      case "p": // paragrafın içindeki metin kutusu da yeni satırda başlar
      case "br":
      case "cr":
        this.#satirBitir();
        break;
      case "tab": // `w:tabs` içindeki aynı adlı öge sekme durağının tanımıdır, metin değildir
        if (ust === `${onek}r`) this.#ekle(" ");
        break;
      case "ptab":
        this.#ekle(" ");
        break;
      case "noBreakHyphen":
        this.#ekle("-");
        break;
      case "del":
      case "moveFrom":
        this.#atlanan = this.#yigin.length;
        break;
      case "vanish": // koşunun kalanı atlanır. `w:rPr` paragraf işaretininse (`w:pPr`) hiçbir şey atlanmaz: metin gizli değildir, ardından bölümün ayarı (`w:sectPr`) gelebilir
        if (ust === `${onek}rPr` && this.#yigin.at(-3) === `${onek}r` && acikMi(this.#oznitelikler().get("val"))) this.#atlanan = this.#yigin.length - 2;
        break;
      case "drawing":
      case "pict":
      case "object":
        if (this.#resimsiz === 0) this.#cizimler.push({ derinlik: this.#yigin.length, vml: !ad.endsWith("drawing"), cocuk: 0, en: 0, boy: 0, sekil: false, resim: false });
        break;
      case "sectPrChange": // bölümün izlenen değişiklikten önceki ayarları
        this.#atlanan = this.#yigin.length;
        break;
      case "tbl":
      case "txbxContent":
      case "pPrChange":
        if (this.#bolumsuz === 0) this.#bolumsuz = this.#yigin.length;
        break;
      case "sectPr": // bölümü yalnız gövde ve gövdedeki paragraf taşır
        if (this.#bolumsuz > 0 || (ust !== `${onek}body` && ust !== `${onek}pPr`)) this.#atlanan = this.#yigin.length;
        break;
      case "pgSz":
        if (ust === `${onek}sectPr`) {
          const o = this.#oznitelikler();
          this.#sayfa = { en: sayfaOlcusu(o.get("w"), A4.en), boy: sayfaOlcusu(o.get("h"), A4.boy) };
        }
        break;
      case "altChunk":
      case "subDoc":
        this.gomulu++;
        break;
    }
  }

  #kapat(ad: string): void {
    if (this.#yigin.pop() !== ad) throw bozuk();
    const derinlik = this.#yigin.length;
    if (this.#atlanan > 0) {
      if (derinlik < this.#atlanan) this.#atlanan = 0;
      return;
    }
    if (derinlik < this.#resimsiz) this.#resimsiz = 0;
    if (derinlik < this.#bolumsuz) this.#bolumsuz = 0;
    const cizim = this.#cizimler.at(-1);
    if (cizim !== undefined && cizim.derinlik > derinlik) {
      this.#cizimler.pop();
      this.#cizimBitti(cizim);
    }
    if (ad === `${this.#onek}p`) {
      this.#satirBitir();
      if (derinlik < this.#sonParagraf) this.#bolumBitir();
    } else if (ad === `${this.#onek}sectPr`) {
      if (this.#yigin.at(-1) === `${this.#onek}pPr`) this.#sonParagraf = derinlik - 1;
      else this.#bolumBitir();
    } else if (ad.endsWith(":AlternateContent")) this.#secenekler.pop();
  }

  /** En içteki açık çizimin içinde açılan öge: ölçü ya da resim olduğunu gösteren işaret. */
  #cizimIci(ad: string): void {
    const cizim = this.#cizimler.at(-1);
    if (cizim === undefined || this.#resimsiz > 0) return;
    const yerel = yerelAd(ad);
    if (cizim.derinlik === this.#yigin.length - 1) {
      if (cizim.cocuk++ > 0) this.#cizimBitti(cizim);
      // VML'de ölçü `w:pict`in kendi çocuğundadır: grubun içindeki şeklinki grubun koordinatlarıyladır, birimi yoktur.
      const [en, boy] = cizim.vml ? stilOlculeri(this.#oznitelikler().get("style")) : [0, 0];
      Object.assign(cizim, { en, boy, sekil: false, resim: false });
    }
    if (cizim.vml) {
      if (yerel === "imagedata" && !cizim.resim) {
        cizim.resim = true;
        this.#resimEkle(cizim);
      }
    } else if (yerel === "extent") {
      const o = this.#oznitelikler();
      cizim.en = Math.max(cizim.en, olcu(o.get("cx"), 1)); // iki kez yazılmışsa büyüğü; `NaN` kalıcıdır
      cizim.boy = Math.max(cizim.boy, olcu(o.get("cy"), 1));
    } else if (yerel === "wsp") cizim.sekil = true;
    else if (RESIMLER.has(yerel)) cizim.resim = true;
  }

  /** `w:drawing`in çocuğu bitti. VML resmi `v:imagedata` görülünce eklenmiştir. */
  #cizimBitti(cizim: Cizim): void {
    if (!cizim.vml && (cizim.resim || !cizim.sekil)) this.#resimEkle(cizim);
  }

  #resimEkle({ en, boy }: Cizim): void {
    this.resim++;
    if (this.#bekleyen.length === BEKLEYEN_AZAMI) this.buyukResim++;
    else this.#bekleyen.push({ en: en || NaN, boy: boy || NaN, harf: this.#yazilan, yer: this.#boy + this.#satir.length + this.#taze.length });
  }

  #bolumBitir(): void {
    for (const { en, boy, harf, yer } of this.#bekleyen) {
      const { buyuk, pay } = resimPayi(en, boy, this.#sayfa.en, this.#sayfa.boy);
      const bulunan = buyuk ? { adet: 1, pay, en, boy } : this.#kume.ekle(pay, harf);
      if (bulunan === null) continue;
      this.buyukResim++;
      if (this.yerler.length < YER_AZAMI) this.yerler.push({ en: NaN, boy: NaN, ...bulunan, yer });
    }
    this.#bekleyen = [];
    this.#sayfa = A4;
    this.#sonParagraf = 0;
  }

  /** Metin düğümü (ya da bir parçası). Yalnız `w:t`nin içi metindir: `w:delText` ve `w:instrText` ayrı ögelerdir. */
  #metinAl(ham: string, varlikli: boolean): void {
    const oge = this.#yigin.at(-1);
    if (oge === undefined) {
      if (ham.trim() !== "") throw bozuk(); // kökün dışında metin
    } else if (this.#atlanan === 0 && oge === `${this.#onek}t`) {
      // Satırı yalnız `w:p` ve `w:br` böler: metnin içindeki satır sonu Word'de de boşluktur.
      this.#ekle((varlikli ? varliklariCoz(ham) : ham).replace(/[\u0000-\u001f]/g, " "));
    }
  }

  #ekle(metin: string): void {
    this.#taze += metin;
    this.#yazilan += metin.replace(/\s+/g, "").length;
    if (this.#boy + this.#satir.length + this.#taze.length > BELGE_METIN_AZAMI_KARAKTER) throw metinCokBuyuk();
  }

  #satirBitir(): void {
    const satir = (this.#satir + this.#taze).trim();
    this.#satir = "";
    this.#taze = "";
    if (satir === "") return;
    this.#satirlar.push(satir);
    this.#boy += satir.length + 1;
  }
}

// --- dışa açılan -------------------------------------------------------------------------------------------------

/**
 * DOCX baytlarından (`word/document.xml`) metin (yoksa boş dizgi), resim ve gömülü belge sayıları, büyük resimlerin yerleri.
 *
 * @throws {AdaptorHatasi} `docxMetne` ile aynı; `metin_katmani_yok` dışında.
 */
export async function docxOku(b: Uint8Array): Promise<{ metin: string; resim: number; buyukResim: number; gomulu: number; yerler: readonly BuyukResim[] }> {
  try {
    const girdi = belgeXmliniBul(b);
    if (girdi.boy > DOCX_XML_AZAMI_BAYT) throw cokBuyuk();
    const cozucu = new TextDecoder("utf-8", { fatal: true });
    const okuyucu = new BelgeXmlOkuyucu();
    let boy = 0;
    let crc = -1;
    for await (const parca of girdi.yontem === 0 ? saklananParcalar(girdi.veri) : acilanParcalar(girdi.veri)) {
      boy += parca.length;
      if (boy > DOCX_XML_AZAMI_BAYT) throw cokBuyuk(); // başlık küçük söylemiş olabilir
      crc = crcIlerlet(crc, parca);
      okuyucu.besle(cozucu.decode(parca, { stream: true }));
    }
    okuyucu.besle(cozucu.decode());
    if (boy !== girdi.boy || ~crc >>> 0 !== girdi.crc) throw bozuk();
    const metin = okuyucu.bitir();
    return { metin, resim: okuyucu.resim, buyukResim: okuyucu.buyukResim, gomulu: okuyucu.gomulu, yerler: okuyucu.yerler };
  } catch (hata) {
    // Dosyanın dışını gösteren ofset (`RangeError`), bozuk deflate, geçersiz UTF-8: hepsi bozuk dosyadır.
    throw hata instanceof AdaptorHatasi ? hata : bozuk();
  }
}

/**
 * DOCX'in metni. Büyük resim ya da okunmayan gömülü belge varsa `uyarilar`a `govde_resim_olabilir` eklenir: dönen metin belgenin tamamı olmayabilir. Liste `pdfMetne`deki gibi zorunludur.
 *
 * @throws {AdaptorHatasi} `pdf_donusturulemedi` / `zip_bicimi`, `docx_bozuk`, `docx_cok_buyuk`, `metin_katmani_yok`; `ayristirma` / `belge_metni_cok_buyuk`.
 *   Metni olmayan belgede büyük resim bulunduysa uyarı hatadan önce yazılmıştır.
 */
export async function docxMetne(b: Uint8Array, uyarilar: string[]): Promise<string> {
  const { metin: ham, buyukResim, gomulu } = await docxOku(b);
  const metin = gorunmezsiz(ham);
  if (buyukResim + gomulu > 0) uyarilar.push(GOVDE_RESIM_UYARISI);
  if (metin === "") throw new AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok");
  return metin;
}
