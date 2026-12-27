// Kaynaktan bağımsız adaptör yardımcıları (Python `adapters-tr/hukuk_tr/adaptorler/_ortak.py` portu). Bedesten (`bedesten-ortak.ts`) ve diğer kaynak
// adaptörleri kullanır. Burada yalnız kaynağın biçimini bilmeyen kurallar durur:
//
// - küçük yardımcılar: tamsayı, kırpılmış metin, boş değer, bir kez yazılan uyarı, güvenli kısaltma, `Europe/Istanbul` takvim günü (`saat-tr.ts`: tek saat kaynağı),
//   Kanun numarası normalleşmesi (`kanunNoNormallestir`);
// - girdi doğrulama (istek atılmadan): kimlik belirteci, sayfalama, esas/karar numaraları, ad listeleri, tarih;
// - ham baytı `Belge`'ye kurma: `ham_sha256` her zaman, `ham_b64` yalnız ≤ 2 MiB ise.
//
// Modeller (`Kunye`, `MevzuatKunye`, `RGKalemi`, `MaddeDugumu`, `AramaSonucu`, `Belge`, `Sonuc`, ...) `../tipler`'deki zod şemalarıdır; adaptörler tek yerden alsın diye
// yeniden dışa aktarılır, burada ikinci bir tanım YOKTUR.
//
// Hiçbir işlev günlük yazmaz, uyumaz, yeniden denemez ya da `AdaptorHatasi`'yı yutmaz.
//
// Python'dan farklar (çalışma zamanının doğası gereğidir; ayrıntı ilgili işlevin belgesindedir):
//
// - Python `date` TS'te `YYYY-AA-GG` DİZGESİDİR (`gunOku`, `tarihCoz` ve `saat-tr.ts` böyle döner/alır).
// - Python `ValueError`/`OverflowError` (`gunOku`) TS'te `RangeError`'dır; çağıran ikisini birlikte yakalardı, burada tek `catch` yeter.
// - JSON'da `1.0` ile `1` ayırt edilemez: `tamSayiMi(1.0)` doğrudur (Python'da `float` → yanlış). Güvenli tamsayı aralığı dışındaki değerler (|n| > 2^53−1) reddedilir
//   (Python'un sınırsız `int`'inden dar; gerçek sayfa/yıl/sıra değerlerini etkilemez).
// - `belgeKur` ASENKRONDUR (SHA-256 `crypto.subtle` ile; Workers'ta eşzamanlı özet yoktur).

import { gorunmezsiz } from "../gorunmez";
import { PYTHON_BOSLUGU, pyKirp } from "../py-bosluk";
import { Belge, HAM_B64_AZAMI_BAYT } from "../tipler";
import { AdaptorHatasi } from "./hata";
import { EN_BUYUK_UNIX_SN, EN_KUCUK_UNIX_SN, gunGecerliMi, gunMetni, istanbulYerel, takvimGunu, takvimTarihi } from "./saat-tr";

// --- dışa aktarılan modeller ve sabitler (yeniden tanım yok) ----------------------------------------------------------

export { AltMahkeme, AramaSonucu, Belge, Kunye, MaddeDugumu, MevzuatKunye, RGKalemi, Sonuc } from "../tipler";
export { HAM_B64_AZAMI_BAYT, HAM_B64_AZAMI_KARAKTER } from "../tipler";
export { KANUN_NO_AZAMI_HANE, kanunNoNormallestir } from "../tr-uri"; // Python `_ortak.kanun_no_normallestir` ve `KANUN_NO_AZAMI_HANE`: gerçekleme `tr-uri.ts`'tedir (kopya yok)

export const AYRINTI_AZAMI_KARAKTER = 200;

/** `YYYY-AA-GG` biçimi (tam eşleşme; takvim denetimi yapmaz). Python `TARIH_KALIBI` (`fullmatch`) karşılığı: demirlidir. NOT: `tipler.ts` `TARIH_KALIBI`'ndan farklıdır (o ay/gün aralığını da sınar). */
export const TARIH_KALIBI = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
/** `GG.AA.YYYY` biçimi (tam eşleşme). */
export const TARIH_TR_KALIBI = /^[0-9]{2}\.[0-9]{2}\.[0-9]{4}$/;
/** C0 denetim karakterleri ve DEL (art arda dizi). `g` bayrağı YOK: `lastIndex` durumu taşımasın; `temizMetin` kendi genel kopyasını kurar. */
export const DENETIM_KARAKTERLERI = /[\x00-\x1f\x7f]+/;
const DENETIM_GENEL = new RegExp(DENETIM_KARAKTERLERI.source, "g");
const SAYI_KALIBI = /^[0-9]{1,9}$/;
const BOSLUK_DIZISI = new RegExp(`[${PYTHON_BOSLUGU}]+`);

// --- küçük yardımcılar --------------------------------------------------------------------------------------------------

/** Python `isinstance(deger, int) and not isinstance(deger, bool)`: güvenli tamsayı. */
export function tamSayiMi(deger: unknown): deger is number {
  return typeof deger === "number" && Number.isSafeInteger(deger);
}

/** Python `isinstance(deger, dict)`: JSON nesnesi (dizi, `null` ve ilkel değil). */
export function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === "object" && deger !== null && !Array.isArray(deger);
}

/** Pozitif tamsayı ya da en çok 9 haneli ASCII rakam metni → sayı; başka her şey (bool, 0, negatif, kesirli) `null`. */
export function pozitifSayi(deger: unknown): number | null {
  if (typeof deger === "number") return Number.isSafeInteger(deger) && deger > 0 ? deger : null;
  if (typeof deger === "string") {
    const k = pyKirp(deger);
    if (SAYI_KALIBI.test(k)) {
      const sayi = Number(k);
      return sayi > 0 ? sayi : null;
    }
  }
  return null;
}

/** Görünmez karakterleri atılmış, kırpılmış metin; metin değilse ya da boşluktan ibaretse `null`. */
export function metinYaDaNone(deger: unknown): string | null {
  if (typeof deger !== "string") return null;
  const k = pyKirp(gorunmezsiz(deger));
  return k === "" ? null : k;
}

/** Yok (`null`/`undefined`) ya da boşluktan ibaret metin: alan "yanıtta yok" sayılır, uyarı gerektirmez. */
export function bosMu(deger: unknown): boolean {
  return deger === null || deger === undefined || (typeof deger === "string" && pyKirp(deger) === "");
}

/** Uyarıyı yalnız henüz yoksa ekler (aynı uyarı bir kez yazılır). */
export function ekle(uyarilar: string[], uyari: string): void {
  if (!uyarilar.includes(uyari)) uyarilar.push(uyari);
}

/** Python `s[:n]` (kod noktası sayar, UTF-16 kod birimi değil): vekil çifti ortadan kesilmez. */
function kodNoktasiKirp(metin: string, azami: number): string {
  if (azami < 0) return Array.from(metin).slice(0, azami).join("");
  if (metin.length <= azami) return metin; // kod noktası sayısı ≤ kod birimi sayısı
  let i = 0;
  for (let n = 0; n < azami && i < metin.length; n += 1) {
    const kod = metin.charCodeAt(i);
    i += kod >= 0xd800 && kod <= 0xdbff && i + 1 < metin.length && (metin.charCodeAt(i + 1) & 0xfc00) === 0xdc00 ? 2 : 1;
  }
  return metin.slice(0, i);
}

/** Kaynağın serbest metnini güvenli kısaltır: görünmez karakterler atılır, denetim karakterleri boşluk olur, boşluklar teke iner, `azami` kod noktasına kırpılır. */
export function temizMetin(deger: string, azami: number | null = null): string {
  const metin = gorunmezsiz(deger)
    .replace(DENETIM_GENEL, " ")
    .split(BOSLUK_DIZISI)
    .filter((p) => p !== "")
    .join(" ");
  return azami === null ? metin : kodNoktasiKirp(metin, azami);
}

// Python `str(deger)` (JSON'dan gelen değerler için): `None`/`True`/`False`, tek tırnaklı dize `repr`'i, `[a, b]`, `{'k': v}`.
const YAZDIRILAMAZ = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;

function pyDizeTemsili(s: string): string {
  const tirnak = s.includes("'") && !s.includes('"') ? '"' : "'";
  let cikti = tirnak;
  for (const c of s) {
    const kod = c.codePointAt(0)!;
    if (c === tirnak || c === "\\") cikti += `\\${c}`;
    else if (c === "\n") cikti += "\\n";
    else if (c === "\r") cikti += "\\r";
    else if (c === "\t") cikti += "\\t";
    else if (c !== " " && YAZDIRILAMAZ.test(c)) {
      cikti += kod < 0x100 ? `\\x${kod.toString(16).padStart(2, "0")}` : kod < 0x10000 ? `\\u${kod.toString(16).padStart(4, "0")}` : `\\U${kod.toString(16).padStart(8, "0")}`;
    } else cikti += c;
  }
  return cikti + tirnak;
}

function pyTemsil(deger: unknown): string {
  if (deger === null || deger === undefined) return "None";
  if (deger === true) return "True";
  if (deger === false) return "False";
  if (typeof deger === "number") return Number.isInteger(deger) && Math.abs(deger) < 1e21 ? BigInt(deger).toString() : String(deger);
  if (typeof deger === "string") return pyDizeTemsili(deger);
  if (Array.isArray(deger)) return `[${deger.map(pyTemsil).join(", ")}]`;
  if (typeof deger === "object") return `{${Object.entries(deger).map(([k, v]) => `${pyDizeTemsili(k)}: ${pyTemsil(v)}`).join(", ")}}`;
  return String(deger);
}

/** Python `str(deger)`: dize olduğu gibi; `null` → `None`, `true` → `True`; liste/nesne Python gösterimiyle. */
export function pythonMetni(deger: unknown): string {
  return typeof deger === "string" ? deger : pyTemsil(deger);
}

/** Kaynağın hata metnini `ayrinti` için güvenli kısaltır (`temizMetin`, en çok `AYRINTI_AZAMI_KARAKTER`). */
export function ayrintiMetni(deger: unknown): string {
  return temizMetin(pythonMetni(deger), AYRINTI_AZAMI_KARAKTER);
}

// --- tarih: Python `datetime.fromisoformat` (3.12) ----------------------------------------------------------------------
//
// `gunOku`, Python'un `datetime.fromisoformat`'ını (C gerçeklemesi, 3.11+ biçimleri: `YYYY-AA-GG`/`YYYYAAGG`, ISO hafta tarihleri, herhangi tek karakterlik ayırıcı, `SS[:DD[:SS[.f]]]`,
// `Z`/`±SS[:DD[:SS]]`) aynı şekilde kabul/ret eder: UTF-8 baytları üzerinde, C kodunun satır satır portudur (NUL sonlandırıcısı `bayt()` ile taklit edilir).

const kodlayici = new TextEncoder();
const YETIM_VEKIL = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const bayt = (b: Uint8Array, i: number): number => (i >= 0 && i < b.length ? b[i]! : 0);
const rakamMi = (c: number): boolean => c >= 0x30 && c <= 0x39;

/** C `parse_digits`: `adet` rakam okur; `[yeniKonum, değer]` ya da `null`. */
function rakamOku(b: Uint8Array, konum: number, adet: number): [number, number] | null {
  let deger = 0;
  let i = konum;
  for (let n = 0; n < adet; n += 1) {
    const t = bayt(b, i) - 0x30;
    i += 1;
    if (t < 0 || t > 9) return null;
    deger = deger * 10 + t;
  }
  return [i, deger];
}

function haftaGunu(yil: number, ay: number, gun: number): number {
  return (((takvimGunu(yil, ay, gun) + 3) % 7) + 7) % 7; // Pazartesi = 0
}

/** C `iso_to_ymd`: `[yıl, ay, gün]` ya da `null`. */
function isoHaftadanTarih(yil: number, hafta: number, gun: number): [number, number, number] | null {
  if (yil < 1 || yil > 9999) return null;
  if (hafta <= 0 || hafta >= 53) {
    let disinda = true;
    if (hafta === 53) {
      const ilk = haftaGunu(yil, 1, 1);
      if (ilk === 3 || (ilk === 2 && ((yil % 4 === 0 && yil % 100 !== 0) || yil % 400 === 0))) disinda = false;
    }
    if (disinda) return null;
  }
  if (gun <= 0 || gun >= 8) return null;
  const ilkGun = takvimGunu(yil, 1, 1);
  const ilkHaftaGunu = haftaGunu(yil, 1, 1);
  let hafta1Pazartesi = ilkGun - ilkHaftaGunu;
  if (ilkHaftaGunu > 3) hafta1Pazartesi += 7;
  return takvimTarihi(hafta1Pazartesi + (hafta - 1) * 7 + gun - 1);
}

/** C `_find_isoformat_datetime_separator`: ayırıcının konumu; `-1` = tarih parçası yetersiz (her durumda ayrıştırma başarısız olur). */
function ayiriciKonumu(b: Uint8Array): number {
  const len = b.length;
  if (len === 7) return 7;
  if (bayt(b, 4) === 0x2d) {
    if (bayt(b, 5) === 0x57) {
      if (len < 8) return -1;
      if (len > 8 && bayt(b, 8) === 0x2d) {
        if (len === 9) return -1;
        if (len > 10 && rakamMi(bayt(b, 10))) return 8;
        return 10;
      }
      return 8;
    }
    return 10;
  }
  if (bayt(b, 4) === 0x57) {
    let idx = 7;
    for (; idx < len; idx += 1) if (!rakamMi(b[idx]!)) break;
    if (idx < 9) return idx;
    return idx % 2 === 0 ? 7 : 8;
  }
  return 8;
}

/** C `parse_isoformat_date`: `[yıl, ay, gün]` ya da `null`. `uzunluk`, hafta biçiminde gün rakamı aranıp aranmayacağını belirler. */
function isoTarihiOku(b: Uint8Array, uzunluk: number): [number, number, number] | null {
  const y = rakamOku(b, 0, 4);
  if (y === null) return null;
  let p = y[0];
  const yil = y[1];
  const ayiriciVar = bayt(b, p) === 0x2d;
  if (ayiriciVar) p += 1;

  if (bayt(b, p) === 0x57) {
    p += 1;
    const h = rakamOku(b, p, 2);
    if (h === null) return null;
    p = h[0];
    let isoGun = 1;
    if (p < uzunluk) {
      if (ayiriciVar) {
        const c = bayt(b, p);
        p += 1;
        if (c !== 0x2d) return null;
      }
      const g = rakamOku(b, p, 1);
      if (g === null) return null;
      p = g[0];
      isoGun = g[1];
    }
    return isoHaftadanTarih(yil, h[1], isoGun);
  }

  const a = rakamOku(b, p, 2);
  if (a === null) return null;
  p = a[0];
  if (ayiriciVar) {
    const c = bayt(b, p);
    p += 1;
    if (c !== 0x2d) return null;
  }
  const g = rakamOku(b, p, 2);
  if (g === null) return null;
  return [yil, a[1], g[1]];
}

type SaatAlanlari = { saat: number; dakika: number; saniye: number; mikro: number; kod: number };

/** C `parse_hh_mm_ss_ff`: `kod` < 0 hata; 0 tam tüketildi; 1 sonda artık karakter var. */
function saatOku(b: Uint8Array, bas: number, son: number): SaatAlanlari {
  const deg = [0, 0, 0];
  let mikro = 0;
  let p = bas;
  let ayiriciVar = true;
  const hata = (kod: number): SaatAlanlari => ({ saat: deg[0]!, dakika: deg[1]!, saniye: deg[2]!, mikro, kod });
  for (let i = 0; i < 3; i += 1) {
    const r = rakamOku(b, p, 2);
    if (r === null) return hata(-3);
    deg[i] = r[1];
    p = r[0];
    const c = bayt(b, p);
    p += 1;
    if (i === 0) ayiriciVar = c === 0x3a;
    if (p >= son) return { saat: deg[0]!, dakika: deg[1]!, saniye: deg[2]!, mikro, kod: c !== 0 ? 1 : 0 };
    if (ayiriciVar && c === 0x3a) continue;
    if (c === 0x2e || c === 0x2c) {
      break;
    }
    if (!ayiriciVar) p -= 1;
    else return hata(-4);
  }

  // kesirli saniye: en çok 6 hane okunur, fazlası atlanır
  const kalan = son - p;
  const oku = kalan >= 6 ? 6 : kalan;
  const k = rakamOku(b, p, oku);
  if (k === null) return hata(-3);
  p = k[0];
  mikro = k[1];
  if (oku < 6) mikro *= [100000, 10000, 1000, 100, 10][oku - 1]!;
  while (rakamMi(bayt(b, p))) p += 1;
  return { saat: deg[0]!, dakika: deg[1]!, saniye: deg[2]!, mikro, kod: bayt(b, p) !== 0 ? 1 : 0 };
}

type IsoAn = {
  yil: number;
  ay: number;
  gun: number;
  saat: number;
  dakika: number;
  saniye: number;
  mikro: number;
  /** Saat dilimi: yok (`null`) ya da UTC'den fark (`sn` işaretli saniye, `mikro` işaretli mikrosaniye; Python `timezone`). */
  tz: { sn: number; mikro: number } | null;
};

/** C `parse_isoformat_time`: `[kod, saat alanları, tz]`; `kod` < 0 hata, 0 yerel, 1 saat dilimli. */
function isoSaatiOku(b: Uint8Array, bas: number): { kod: number; s: SaatAlanlari; tz: { sn: number; mikro: number } } {
  const son = b.length;
  let tzKonum = bas;
  do {
    const c = bayt(b, tzKonum);
    if (c === 0x5a || c === 0x2b || c === 0x2d) break; // Z + -
    tzKonum += 1;
  } while (tzKonum < son);

  const s = saatOku(b, bas, tzKonum);
  const tz = { sn: 0, mikro: 0 };
  if (s.kod < 0) return { kod: s.kod, s, tz };
  if (tzKonum === son) return { kod: s.kod === 1 ? -5 : 0, s, tz };

  if (bayt(b, tzKonum) === 0x5a) {
    return { kod: bayt(b, tzKonum + 1) !== 0 ? -5 : 1, s, tz };
  }
  const isaret = bayt(b, tzKonum) === 0x2d ? -1 : 1;
  const t = saatOku(b, tzKonum + 1, son);
  tz.sn = isaret * (t.saat * 3600 + t.dakika * 60 + t.saniye);
  tz.mikro = isaret * t.mikro;
  return { kod: t.kod !== 0 ? -5 : 1, s, tz };
}

/** Python `datetime.fromisoformat(metin)`; kabul etmediği her girdide `RangeError`. */
function isoAnOku(metin: string): IsoAn {
  if (YETIM_VEKIL.test(metin)) throw new RangeError("geçersiz tarih");
  const b = kodlayici.encode(metin);
  const ayirici = ayiriciKonumu(b);
  if (ayirici < 0) throw new RangeError("geçersiz tarih");

  const t = isoTarihiOku(b, ayirici);
  if (t === null) throw new RangeError("geçersiz tarih");
  let s: SaatAlanlari = { saat: 0, dakika: 0, saniye: 0, mikro: 0, kod: 0 };
  let tz: { sn: number; mikro: number } | null = null;
  if (b.length > ayirici) {
    let p = ayirici;
    const ilk = bayt(b, p);
    if ((ilk & 0x80) === 0) p += 1;
    else if ((ilk & 0xf0) === 0xe0) p += 3;
    else if ((ilk & 0xf0) === 0xf0) p += 4;
    else p += 2;
    const r = isoSaatiOku(b, p);
    if (r.kod < 0) throw new RangeError("geçersiz tarih");
    s = r.s;
    if (r.kod === 1) tz = r.tz;
  }

  const [yil, ay, gun] = t;
  if (!gunGecerliMi(yil, ay, gun) || s.saat > 23 || s.dakika > 59 || s.saniye > 59) throw new RangeError("geçersiz tarih");
  let tzSon: { sn: number; mikro: number } | null = null;
  if (tz !== null) {
    if (tz.sn === 0) tzSon = { sn: 0, mikro: 0 }; // Python: tzoffset == 0 → UTC (mikrosaniye yok sayılır)
    else {
      const toplamMikro = tz.sn * 1_000_000 + tz.mikro;
      if (!(toplamMikro > -86_400_000_000 && toplamMikro < 86_400_000_000)) throw new RangeError("geçersiz tarih"); // timezone(): |fark| < 24 saat
      tzSon = tz;
    }
  }
  return { yil, ay, gun, saat: s.saat, dakika: s.dakika, saniye: s.saniye, mikro: s.mikro, tz: tzSon };
}

/**
 * Kaynak tarihi (Türkiye takvim günü; `YYYY-AA-GG`). Kaynak gece yarısını UTC anı olarak verebilir (`2024-12-31T21:00:00.000Z` = 1 Ocak 2025).
 *
 * Saat dilimli değerler İstanbul gününe çevrilir; saat dilimsiz tarihler olduğu gibi okunur. Kabul edilen biçimler: `YYYY-AA-GG`, `GG.AA.YYYY` ve Python 3.12
 * `datetime.fromisoformat`'ın kabul ettiği her ISO 8601 biçimi (kesirli saniye, `Z`, `±SS:DD`, ISO hafta tarihi ...).
 *
 * @returns boş değer (`null`, `undefined`, `""`) için `null`.
 * @throws {RangeError} değer dolu ama okunamıyorsa (Python `ValueError`) ya da İstanbul'a çevrilemeyen uç yıllardaysa (Python `OverflowError`; ör. `9999-12-31T22:59:59Z`).
 */
export function gunOku(deger: unknown): string | null {
  if (deger === null || deger === undefined || deger === "") return null;
  if (typeof deger !== "string") throw new RangeError("tarih metin değil");
  const metin = pyKirp(deger);
  if (TARIH_KALIBI.test(metin)) {
    const yil = Number(metin.slice(0, 4));
    const ay = Number(metin.slice(5, 7));
    const gun = Number(metin.slice(8, 10));
    if (!gunGecerliMi(yil, ay, gun)) throw new RangeError("geçersiz tarih");
    return metin;
  }
  if (TARIH_TR_KALIBI.test(metin)) {
    const gun = Number(metin.slice(0, 2));
    const ay = Number(metin.slice(3, 5));
    const yil = Number(metin.slice(6, 10));
    if (!gunGecerliMi(yil, ay, gun)) throw new RangeError("geçersiz tarih");
    return gunMetni(yil, ay, gun);
  }
  const an = isoAnOku(metin);
  if (an.tz === null) return gunMetni(an.yil, an.ay, an.gun);

  // `an.astimezone(ISTANBUL).date()`: önce UTC'ye (`self - offset`), sonra İstanbul'a (`fromutc`); ikisi de `datetime` aralığını aşarsa OverflowError
  const toplamMikro = an.mikro - an.tz.mikro;
  const tasma = Math.floor(toplamMikro / 1_000_000);
  const utcSn = takvimGunu(an.yil, an.ay, an.gun) * 86400 + an.saat * 3600 + an.dakika * 60 + an.saniye - an.tz.sn + tasma;
  if (utcSn < EN_KUCUK_UNIX_SN || utcSn > EN_BUYUK_UNIX_SN) throw new RangeError("tarih aralık dışı");
  const yerel = istanbulYerel(utcSn);
  if (yerel.yil < 1 || yerel.yil > 9999) throw new RangeError("tarih aralık dışı");
  return gunMetni(yerel.yil, yerel.ay, yerel.gun);
}

// --- girdi doğrulama (istek atılmadan) ---------------------------------------------------------------------------------

/**
 * `YYYY-AA-GG` metni (işçi gövdesinde tarihler metindir) ya da `null`/`undefined` kabul eder; aynı dizgeyi döner. Python'daki `date` nesnesi TS'te zaten dizgedir;
 * `Date` (Python `datetime` gibi) kabul edilmez. Takvimde olmayan gün (`2025-02-30`) ve yıl 0000 de reddedilir.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_tarih`.
 */
export function tarihCoz(deger: unknown): string | null {
  if (deger === null || deger === undefined) return null;
  if (typeof deger === "string" && TARIH_KALIBI.test(deger) && gunGecerliMi(Number(deger.slice(0, 4)), Number(deger.slice(5, 7)), Number(deger.slice(8, 10)))) return deger;
  throw new AdaptorHatasi("ayristirma", "gecersiz_tarih");
}

const demirliKalipOnbellegi = new WeakMap<RegExp, RegExp>();

/** Python `kalip.fullmatch(metin)`: kalıbın TÜM metne uyup uymadığı (`^(?:kalıp)$`; `$` yalnız en sonda eşleşir). */
export function tamEslesir(kalip: RegExp, metin: string): boolean {
  let tam = demirliKalipOnbellegi.get(kalip);
  if (tam === undefined) {
    tam = new RegExp(`^(?:${kalip.source})$`, kalip.flags.replace(/[gy]/g, ""));
    demirliKalipOnbellegi.set(kalip, tam);
  }
  return tam.test(metin);
}

/**
 * Kaynaktan gelen bir kimliğin `kalip`a tam uyan güvenli belirteç olduğunu denetler.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_kimlik`.
 */
export function kimlikDenetle(deger: unknown, kalip: RegExp): string {
  if (typeof deger !== "string" || !tamEslesir(kalip, deger)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  return deger;
}

/** Yok (`null`/`undefined`) ya da metin olmalı; başka tip `ayristirma`/`ayrinti`. (Boşluktan ibaret metin gövdede yok sayılır.) */
export function metniDenetle(deger: unknown, ayrinti: string): void {
  if (deger !== null && deger !== undefined && typeof deger !== "string") throw new AdaptorHatasi("ayristirma", ayrinti);
}

/** `sayfa` ≥ `ilkSayfa` ve `boyut` ≥ 1 tamsayı olmalı (bool, kesirli, metin değil); aksi halde `ayristirma`/`gecersiz_sayfalama`. */
export function sayfalamaDenetle(sayfa: unknown, boyut: unknown, ilkSayfa = 1): void {
  if (!(tamSayiMi(sayfa) && sayfa >= ilkSayfa && tamSayiMi(boyut) && boyut >= 1)) throw new AdaptorHatasi("ayristirma", "gecersiz_sayfalama");
}

/** Esas/karar yıl ve sıra parametreleri yok (`null`/`undefined`) ya da ≥ 1 tamsayı olmalı (bool, kesirli, metin değil); aksi halde `ayristirma`/`gecersiz_esas_karar_no`. */
export function numaralariDenetle(numaralar: Readonly<Record<string, unknown>>): void {
  for (const deger of Object.values(numaralar)) {
    if (deger !== null && deger !== undefined && !(tamSayiMi(deger) && deger >= 1)) throw new AdaptorHatasi("ayristirma", "gecersiz_esas_karar_no");
  }
}

/** Boş olmayan, her öğesi boşluktan ibaret olmayan metin listesi (en çok `azami` öğe); aksi halde `ayristirma`/`ayrinti`. Dönen liste kopyadır. */
export function metinListesiDenetle(deger: unknown, ayrinti: string, azami: number | null = null): string[] {
  if (
    !Array.isArray(deger) ||
    deger.length === 0 ||
    !deger.every((m) => typeof m === "string" && pyKirp(m) !== "") ||
    (azami !== null && deger.length > azami)
  ) {
    throw new AdaptorHatasi("ayristirma", ayrinti);
  }
  return [...(deger as string[])];
}

// --- belge -------------------------------------------------------------------------------------------------------------

async function sha256Hex(b: Uint8Array): Promise<string> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", b));
  return Array.from(ozet, (x) => x.toString(16).padStart(2, "0")).join("");
}

function b64Kodla(b: Uint8Array): string {
  const PARCA = 0x8000;
  const parcalar: string[] = [];
  for (let i = 0; i < b.length; i += PARCA) parcalar.push(String.fromCharCode.apply(null, b.subarray(i, i + PARCA) as unknown as number[]));
  return btoa(parcalar.join(""));
}

/** Künyesiz `Belge`: ham baytın SHA-256'sı her zaman, base64'ü yalnız ≤ `HAM_B64_AZAMI_BAYT` ise taşınır. */
export async function belgeKur(ham: Uint8Array, mime: string, metin: string): Promise<Belge> {
  return Belge.parse({
    kunye: null,
    mime,
    metin,
    ham_sha256: await sha256Hex(ham),
    ham_b64: ham.length <= HAM_B64_AZAMI_BAYT ? b64Kodla(ham) : null,
  });
}
