// Bayt → metin çözme (Python `adapters-tr/hukuk_tr/kodlama.py` 1–200. satırların portu: `beyan_bul`, `baytlari_coz`, mojibake denetimi).
// HTML → metin çıkarımı bu dosyada DEĞİLDİR (Task 2).
//
// Kodlama kuralı (Global Constraints, spec §5.7.6/5): kodlama bayttan ölçülür, beyana körü körüne güvenilmez.
//
// 1. Önce sıkı UTF-8 (BOM'lu olabilir) denenir; geçerliyse sonuç budur. Sayfa `windows-1254` beyan etse bile
//    baytlar geçerli UTF-8 ise UTF-8'dir (yanlış etiketli sayfalar yaygındır).
// 2. UTF-8 geçersizse windows-1254 kullanılır; tanımsız baytlar `\uFFFD` olur. Başlıkta charset olmasa da (Resmî Gazete fihristi:
//    `Content-Type: text/html`, kodlama yalnız `<meta>`'da) sonuç aynıdır: karar bayttandır, başlıktan değil.
// 3. Sonuç ≥200 harfse ve bozuk kodlama kalıpları (`Ã`, `Ä±`, `Å`, `\uFFFD`) harflerin %0,5'inden fazlaysa
//    `AdaptorHatasi("ayristirma", "kodlama")`: sessizce bozuk metin verilmez.
//
// Geçerli UTF-8 içindeki `\uFFFD` (kaynak metnin kendisinde kayıplı karakter) UTF-8'i geçersiz kılmaz: o metni
// windows-1254 sanmak her Türkçe harfi bozardı. Böyle metin 3. adımdaki orana göre kabul ya da reddedilir.
//
// windows-1254 çözümü elle yazılmış tablodur (Workers `TextDecoder` etiket desteğine ve WHATWG'nin 0x81, 0x8D, 0x8E, 0x8F, 0x90, 0x9D,
// 0x9E baytlarını U+0081… denetim karakterine eşlemesine güvenilmez): Python `cp1254` ile birebir, tanımsız yedi bayt `\uFFFD`
// (`test/kaynak/kodlama.test.ts` 256 baytın hepsini Python'dan üretilmiş altınla karşılaştırır).

import { AdaptorHatasi } from "./hata";

export const MOJIBAKE_KALIPLARI: readonly string[] = ["Ã", "Ä±", "Å", "\ufffd"];
export const MOJIBAKE_ESIK_HARF = 200;
export const MOJIBAKE_ESIK_ORAN = 0.005;

/** `beyanBul`un `<meta>` için baktığı en çok bayt (belgenin başı). */
export const META_TARAMA_BAYT = 16384;
/** Bir `<meta` başlangıcından sonra `charset` aranan en çok bayt (gerçek `<meta>` etiketleri yüz baytı geçmez). */
export const META_PENCERE_BAYT = 1024;

// Boşluk sınıfı Python bayt desenindeki `\s` gibi YALNIZ ASCII'dir (JS `\s` 0xA0 baytını da kapsar).
const BS = "[ \\t\\n\\r\\f\\v]";
// Python deseni sahiplenici niceleyicilerle yazılmıştı (`\s*+`, `["']?+`, `[...]++`): geri izleme yok. JS'de sahiplenici yok; aynı dizgi
// kümesini ve doğrusal çalışmayı korumak için belirsizliksiz yazılır: `ws* (tırnak ws*)? değer`.
const META_CHARSET_DEGERI = new RegExp(`charset${BS}*=${BS}*(?:["']${BS}*)?([A-Za-z0-9_.:\\-]+)`, "gi");
const META_BASLANGIC = /<meta/gi;
const BASLIK_CHARSET = /charset\s*=\s*["']?([^\s;"']+)/i;

/** Baytları ISO-8859-1 olarak (bayt = kod birimi) dizgiye çevirir. Yalnız ASCII işaret/desen taraması içindir. */
export function latin1Coz(bayt: Uint8Array): string {
  const PARCA = 8192;
  if (bayt.length <= PARCA) return String.fromCharCode.apply(null, bayt as unknown as number[]);
  const parcalar: string[] = [];
  for (let i = 0; i < bayt.length; i += PARCA) {
    parcalar.push(String.fromCharCode.apply(null, bayt.subarray(i, i + PARCA) as unknown as number[]));
  }
  return parcalar.join("");
}

/** Beyan edilen kodlama: önce `Content-Type` başlığı, yoksa HTML `<meta>` (ilk 16 KiB). Küçük harfli ad ya da `null`. */
export function beyanBul(icerikTuru: string | null, bayt: Uint8Array): string | null {
  if (icerikTuru) {
    const e = BASLIK_CHARSET.exec(icerikTuru);
    if (e) return e[1].toLowerCase();
  }
  const ad = metaCharset(bayt.subarray(0, META_TARAMA_BAYT));
  return ad === null ? null : ad.toLowerCase();
}

/**
 * İlk `<meta ... charset=<ad>` etiketinin kodlama adı. Doğrusal ve sınırlı: her `<meta` için en çok `META_PENCERE_BAYT` bayta bakılır.
 *
 * Etiketin sonu (`>`) pencere içindeyse yalnız o kadarına bakılır ve sonraki arama etiketin ardından sürer (içindeki öteki `<meta`
 * başlangıçları aynı pencerede zaten görülmüştür); `>` yoksa bir sonraki `<meta` başlangıcına geçilir. `<meta` ile `charset` arasında
 * en az bir bayt bulunmalıdır (eski desenle aynı: `<metacharset=x` eşleşmez).
 */
export function metaCharset(bayt: Uint8Array): string | null {
  const metin = latin1Coz(bayt);
  let konum = 0;
  for (;;) {
    META_BASLANGIC.lastIndex = konum;
    const e = META_BASLANGIC.exec(metin);
    if (e === null) return null;
    const bas = e.index + e[0].length;
    let pencere = metin.slice(bas, bas + META_PENCERE_BAYT);
    const son = pencere.indexOf(">");
    if (son >= 0) pencere = pencere.slice(0, son);
    META_CHARSET_DEGERI.lastIndex = 1;
    const c = META_CHARSET_DEGERI.exec(pencere);
    if (c !== null) return c[1];
    konum = son >= 0 ? bas + son + 1 : bas;
  }
}

// --- windows-1254 -----------------------------------------------------------------------------------

/** Python `bytes([i]).decode("cp1254", errors="replace")` ile özdeşlikten FARKLI olan baytlar (altın: `kodlama.test.ts`). */
const CP1254_FARKLARI: Readonly<Record<number, number>> = {
  0x80: 0x20ac, 0x81: 0xfffd, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8d: 0xfffd, 0x8e: 0xfffd, 0x8f: 0xfffd,
  0x90: 0xfffd, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9d: 0xfffd, 0x9e: 0xfffd, 0x9f: 0x0178,
  0xd0: 0x011e, 0xdd: 0x0130, 0xde: 0x015e, 0xf0: 0x011f, 0xfd: 0x0131, 0xfe: 0x015f,
}; // prettier-ignore

/** 256 baytın windows-1254 kod birimi tablosu. */
export const CP1254_TABLOSU: Uint16Array = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i += 1) t[i] = CP1254_FARKLARI[i] ?? i;
  return t;
})();

function cp1254Coz(bayt: Uint8Array): string {
  const PARCA = 8192;
  const parcalar: string[] = [];
  const kod = new Uint16Array(Math.min(PARCA, bayt.length));
  for (let i = 0; i < bayt.length; i += PARCA) {
    const son = Math.min(i + PARCA, bayt.length);
    const n = son - i;
    for (let j = 0; j < n; j += 1) kod[j] = CP1254_TABLOSU[bayt[i + j]];
    parcalar.push(String.fromCharCode.apply(null, (n === kod.length ? kod : kod.subarray(0, n)) as unknown as number[]));
  }
  return parcalar.join("");
}

/**
 * `[metin, kodlama]` döner; `kodlama` `"utf-8"` ya da `"windows-1254"`.
 *
 * `beyan` (başlık/meta'dan gelen kodlama adı) yalnız ipucudur ve kararı etkilemez: bayt kanıtı beyanı geçer
 * (UTF-8 baytlı sayfa `windows-1254` beyan edebilir), geri dönüş her zaman windows-1254'tür (kaynaklar Türkçedir).
 *
 * @throws AdaptorHatasi `ayristirma`/`kodlama`: sonuç bozuk kodlama kalıplarıyla dolu.
 */
export function baytlariCoz(b: Uint8Array, beyan: string | null): [metin: string, kodlama: string] {
  void beyan; // arayüzde var, kararda yok (yukarıdaki açıklamaya bakın)
  let metin: string;
  let kodlama: string;
  try {
    // `ignoreBOM: false` (varsayılan): baştaki tek BOM atılır (Python `utf-8-sig`).
    metin = new TextDecoder("utf-8", { fatal: true }).decode(b);
    kodlama = "utf-8";
  } catch {
    metin = cp1254Coz(b);
    kodlama = "windows-1254";
  }
  mojibakeDenetle(metin);
  return [metin, kodlama];
}

/** Python `str.count`: çakışmasız kalıp sayısı. */
function kalipSay(metin: string, kalip: string): number {
  let n = 0;
  let i = metin.indexOf(kalip);
  while (i !== -1) {
    n += 1;
    i = metin.indexOf(kalip, i + kalip.length);
  }
  return n;
}

const HARF = /\p{L}/gu;
const HARF_PARCASI = 65536;

/** Python `sum(1 for c in metin if c.isalpha())`: Unicode harf (`L*`) sayısı, kod noktası başına. Parçalar vekil çiftini bölmez. */
function harfSay(metin: string): number {
  let toplam = 0;
  let bas = 0;
  while (bas < metin.length) {
    let son = Math.min(bas + HARF_PARCASI, metin.length);
    if (son < metin.length) {
      const k = metin.charCodeAt(son - 1);
      if (k >= 0xd800 && k <= 0xdbff) son += 1; // yüksek vekil parça sonunda kaldı: çifti tamamla
    }
    toplam += metin.slice(bas, son).match(HARF)?.length ?? 0;
    bas = son;
  }
  return toplam;
}

/**
 * Önce bozuk kalıplar sayılır (dört `indexOf` döngüsü): hiç yoksa oran sıfırdır ve harfler SAYILMAZ.
 * Hata ⇔ harf ≥ eşik ve bozuk/harf > oran.
 */
export function mojibakeDenetle(metin: string): void {
  let bozuk = 0;
  for (const kalip of MOJIBAKE_KALIPLARI) bozuk += kalipSay(metin, kalip);
  if (bozuk === 0) return;
  const harf = harfSay(metin);
  if (harf >= MOJIBAKE_ESIK_HARF && bozuk / harf > MOJIBAKE_ESIK_ORAN) throw new AdaptorHatasi("ayristirma", "kodlama");
}
