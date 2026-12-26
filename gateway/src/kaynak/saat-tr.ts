// Tek saat kaynağı: `Europe/Istanbul` takvimi (Python `adapters-tr/hukuk_tr/saat.py` portu; Bedesten, AYM, mevzuat.gov.tr ve Resmî Gazete adaptörleri "bugün" ve
// "şimdi"yi YALNIZ buradan alır).
//
// Python'dan farklar (hepsi çalışma zamanının doğası gereğidir):
//
// - Python `date` TS'te `YYYY-AA-GG` DİZGESİDİR (`tipler.ts` `Tarih` ile aynı gösterim; künye ve zarf alanları da böyledir). `bugun()` böyle bir dizge döner.
// - Python `datetime` (UTC, saat dilimli) TS'te `Date`'tir (mutlak an). `simdiUtc()` bir `Date` döner.
// - `ISTANBUL` bir IANA adıdır (`Intl.DateTimeFormat` için), `ZoneInfo` nesnesi değildir. Dilim, Python'daki gibi SABİT +03 DEĞİLDİR: `Intl` tz veri tabanından
//   okunur, bu yüzden 2016 öncesi (ör. 2011 kışı +02:00) ve yaz saati dönemleri doğru hesaplanır. (`tipler.ts` `istanbulZamani` sabit +03:00 yazar: bugünün anı için aynıdır,
//   geçmiş anlar için değildir; kaynak adaptörlerinde `simdiIso` kullanılır.)
// - "Testler `simdi_utc`'yi yamar" (Python `monkeypatch.setattr`) yerine ESM'de yamanamayan dışa aktarımlar için tek bir ayar noktası vardır:
//   `saatKaynaginiAyarla`. `bugun` ve `simdiIso` her çağrıda `simdiUtc`'yi, o da ayarlı kaynağı çağırır; tek ayar noktası bütün adaptörlerin "bugün"ünü sabitler.
//
// Hiçbir işlev günlük yazmaz.

/** Türkiye takvimi (IANA adı). */
export const ISTANBUL = "Europe/Istanbul";

type SaatKaynagi = () => Date;

let kaynak: SaatKaynagi = () => new Date();

/**
 * Testler için tek yama noktası: `simdiUtc`'nin döndüreceği anı belirler (`null`: gerçek saat). Önceki ayarı geri yükleyen işlev döner
 * (`const geri = saatKaynaginiAyarla(() => new Date(...)); try { ... } finally { geri(); }`).
 */
export function saatKaynaginiAyarla(yeni: SaatKaynagi | null): () => void {
  const onceki = kaynak;
  kaynak = yeni ?? (() => new Date());
  return () => {
    kaynak = onceki;
  };
}

/** Şimdiki an. Testler `saatKaynaginiAyarla` ile "bugün"ü ve günlük zamanını belirler. */
export function simdiUtc(): Date {
  return kaynak();
}

// --- takvim (proleptik Gregoryen; Python `datetime.date` aralığı 0001–9999) ---------------------------------------------

export const EN_KUCUK_YIL = 1;
export const EN_BUYUK_YIL = 9999;

function artikYilMi(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Ayın gün sayısı (`ay` 1–12). */
export function aydaKacGun(yil: number, ay: number): number {
  return [31, artikYilMi(yil) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][ay - 1]!;
}

/** Python `date(yil, ay, gun)` kurulabilir mi? (Yıl 1–9999, takvimde var olan gün; `date.fromisoformat` ve `datetime(...)` denetimleri.) */
export function gunGecerliMi(yil: number, ay: number, gun: number): boolean {
  return (
    Number.isInteger(yil) &&
    Number.isInteger(ay) &&
    Number.isInteger(gun) &&
    yil >= EN_KUCUK_YIL &&
    yil <= EN_BUYUK_YIL &&
    ay >= 1 &&
    ay <= 12 &&
    gun >= 1 &&
    gun <= aydaKacGun(yil, ay)
  );
}

/** 1970-01-01'den bu yana gün sayısı (negatif olabilir); `gunGecerliMi` olmayan girdi için sonuç anlamsızdır. */
export function takvimGunu(yil: number, ay: number, gun: number): number {
  const y = ay <= 2 ? yil - 1 : yil;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (ay + (ay > 2 ? -3 : 9)) + 2) / 5) + gun - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** `takvimGunu`'nün tersi: `[yıl, ay, gün]`. */
export function takvimTarihi(gunSayisi: number): [yil: number, ay: number, gun: number] {
  const z = gunSayisi + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const gun = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const ay = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (ay <= 2 ? 1 : 0), ay, gun];
}

/** `YYYY-AA-GG` (yıl en az dört haneli, sıfır dolgulu; Python `date.isoformat()`). */
export function gunMetni(yil: number, ay: number, gun: number): string {
  return `${String(yil).padStart(4, "0")}-${String(ay).padStart(2, "0")}-${String(gun).padStart(2, "0")}`;
}

// --- İstanbul yerel zamanı ---------------------------------------------------------------------------------------------

/** Python `datetime.min` / `datetime.max` (UTC saniye cinsinden): bunların dışına çıkan çeviri `OverflowError` verirdi. */
export const EN_KUCUK_UNIX_SN = takvimGunu(EN_KUCUK_YIL, 1, 1) * 86400;
export const EN_BUYUK_UNIX_SN = takvimGunu(EN_BUYUK_YIL, 12, 31) * 86400 + 86399;

export type IstanbulAlanlari = {
  yil: number;
  ay: number;
  gun: number;
  saat: number;
  dakika: number;
  saniye: number;
  /** UTC'ye göre yerel fark, saniye (+03:00 → 10800; 2011 kışı → 7200; 1880 öncesi LMT'de saniyeli olabilir). */
  ofsetSn: number;
};

let bicimleyici: Intl.DateTimeFormat | null = null;

/** Verilen mutlak anın (saniye, UNIX) İstanbul yerel alanları. Yalnız Python `datetime` aralığındaki (yıl 1–9999) anlar için anlamlıdır. */
export function istanbulYerel(unixSn: number): IstanbulAlanlari {
  bicimleyici ??= new Intl.DateTimeFormat("en-US", {
    timeZone: ISTANBUL,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const alanlar: Record<string, number> = {};
  for (const p of bicimleyici.formatToParts(new Date(unixSn * 1000))) {
    if (p.type !== "literal") alanlar[p.type] = Number(p.value);
  }
  const yil = alanlar.year!;
  const ay = alanlar.month!;
  const gun = alanlar.day!;
  const saat = alanlar.hour! % 24; // bazı çalışma zamanları gece yarısını `24` yazar
  const dakika = alanlar.minute!;
  const saniye = alanlar.second!;
  const yerelSn = takvimGunu(yil, ay, gun) * 86400 + saat * 3600 + dakika * 60 + saniye;
  return { yil, ay, gun, saat, dakika, saniye, ofsetSn: yerelSn - unixSn };
}

/** Python `an.astimezone(ISTANBUL).date()`: mutlak anın İstanbul takvim günü (`YYYY-AA-GG`). */
export function istanbulGunu(an: Date): string {
  const y = istanbulYerel(Math.floor(an.getTime() / 1000));
  return gunMetni(y.yil, y.ay, y.gun);
}

/**
 * İstanbul DUVAR saatinin mutlak karşılığı: Python `datetime(y, a, g, sa, dk, sn, µs, tzinfo=ZoneInfo("Europe/Istanbul")).astimezone(UTC)` (zoneinfo `fold=0` anlamıyla).
 *
 * - Yaz saati geçişinin BOŞLUĞUNA düşen duvar saati (ör. 2015-03-29 03:30) geçişten ÖNCEKİ ofsetle çevrilir.
 * - Geri alma geçişinin ÇAKIŞAN saati (ör. 1986'da iki kez yaşanan saat) İLK oluşuyla (geçişten önceki ofset) çevrilir.
 * - Tarih öncesi ofsetler de tz veri tabanından gelir (1900-01-01 00:00 → `1899-12-31T22:03:04Z`, LMT +01:56:56).
 *
 * `bedesten.py` `gun_basi`/`gun_sonu` (`00:00:00.000`, `23:59:59.999`) bunu kullanır. Milisaniye hassasiyetlidir (Python mikrosaniye; JS `Date` milisaniye).
 *
 * @throws {RangeError} takvimde olmayan gün ya da saat alanı (Python `ValueError`), ya da sonuç Python `datetime` aralığının (yıl 1–9999 UTC) dışında (Python `OverflowError`).
 */
export function istanbulAniUtc(yil: number, ay: number, gun: number, saat = 0, dakika = 0, saniye = 0, ms = 0): Date {
  const tam = (n: number, alt: number, ust: number): boolean => Number.isInteger(n) && n >= alt && n <= ust;
  if (!gunGecerliMi(yil, ay, gun) || !tam(saat, 0, 23) || !tam(dakika, 0, 59) || !tam(saniye, 0, 59) || !tam(ms, 0, 999)) throw new RangeError("geçersiz tarih ya da saat");
  const yerelSn = takvimGunu(yil, ay, gun) * 86400 + saat * 3600 + dakika * 60 + saniye; // duvar saati, "UTC gibi" saniye
  // Geçiş günün içinde olabilir: önceki gün, o an ve sonraki günden örnekle. Birden çok aday ofset olabilir; sırayla (geçişten önce → sonra) ilk GEÇERLİ olan seçilir.
  const adaylar: number[] = [];
  for (const kayma of [-86400, 0, 86400]) {
    const o = ofsetSn(yerelSn + kayma - 3 * 3600); // duvar saati ile mutlak an arası en çok ±3 saat (tarih öncesi LMT dahil); örnek noktası yeter
    if (!adaylar.includes(o)) adaylar.push(o);
  }
  let secilen = adaylar[0]!; // boşluk: geçişten ÖNCEKİ ofset (adayların en erkeni)
  for (const o of adaylar) {
    if (ofsetSn(yerelSn - o) === o) {
      secilen = o;
      break;
    }
  }
  const utcSn = yerelSn - secilen;
  if (utcSn < EN_KUCUK_UNIX_SN || utcSn > EN_BUYUK_UNIX_SN) throw new RangeError("tarih aralık dışı");
  return new Date(utcSn * 1000 + ms);
}

/** Verilen mutlak anda (UNIX saniye) İstanbul'un UTC'den farkı, saniye. Python `datetime` aralığının (yıl 1–9999) dışındaki anlar en yakın uca sıkıştırılır (`Intl` yıl 0'ı yazamaz). */
function ofsetSn(unixSn: number): number {
  return istanbulYerel(Math.min(Math.max(unixSn, EN_KUCUK_UNIX_SN), EN_BUYUK_UNIX_SN)).ofsetSn;
}

/** Bugünün tarihi (`YYYY-AA-GG`), `Europe/Istanbul` takvimine göre (UTC gününe göre değil). */
export function bugun(): string {
  return istanbulGunu(simdiUtc());
}

function ofsetMetni(ofsetSn: number): string {
  const isaret = ofsetSn < 0 ? "-" : "+";
  const mutlak = Math.abs(ofsetSn);
  const sa = Math.floor(mutlak / 3600);
  const dk = Math.floor((mutlak % 3600) / 60);
  const sn = mutlak % 60;
  const iki = (n: number): string => String(n).padStart(2, "0");
  return `${isaret}${iki(sa)}:${iki(dk)}${sn === 0 ? "" : `:${iki(sn)}`}`;
}

/** Günlük satırlarının zamanı: İstanbul saatiyle ISO 8601, milisaniye hassasiyetli (`2026-12-19T15:00:00.000+03:00`). */
export function simdiIso(): string {
  const an = simdiUtc();
  const ms = ((an.getTime() % 1000) + 1000) % 1000;
  const y = istanbulYerel(Math.floor(an.getTime() / 1000));
  const iki = (n: number): string => String(n).padStart(2, "0");
  return `${gunMetni(y.yil, y.ay, y.gun)}T${iki(y.saat)}:${iki(y.dakika)}:${iki(y.saniye)}.${String(ms).padStart(3, "0")}${ofsetMetni(y.ofsetSn)}`;
}
