// Python `str.isspace()` boşluk kümesi ve `str.strip()` karşılığı (Task 13/15; birleştirme D5'te ortak modüle taşındı).
//
// Python'un `strip()` ve `re` `\s` davranışı JS `\s` ve `trim()` ile FARKLIDIR: U+0085 ve U+001C–U+001F Python'da boşluktur, U+FEFF değildir. İki dilin üreticileri
// (`tr-uri.ts` ↔ `adapters-tr/hukuk_tr/truri.py`, `araclar/madde-ayikla.ts` ↔ `mevzuat_gov.py`) aynı girdiyi aynı kabul etsin diye küme açıkça yazılır.
// Küme tek yerde durur: `PYTHON_BOSLUGU` (regex sınıfı gövdesi) ve `pyBosluk` (kod birimi üyeliği) birbirinin aynasıdır (`py-bosluk.test.ts` bütün BMP'de karşılaştırır).
//
// `pyKirp` İKİ UÇTAN tarar (doğrusal). `^[ws]+|[ws]+$` regex'i uzun İÇ boşluk dizisinde ikinci dereceden çalışırdı: her boşluk başlangıcında diziyi sonuna dek tarar,
// `$` tutmayınca geri döner (200 bin boşlukta ~45 sn).

/** Python `str.isspace()` kümesi (`\n` dahil; regex karakter sınıfı gövdesi). */
export const PYTHON_BOSLUGU = "\\t-\\r\\u001c-\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";

/** `PYTHON_BOSLUGU` kümesinin üyeliği (kod birimi). */
export function pyBosluk(kod: number): boolean {
  return (
    (kod >= 0x09 && kod <= 0x0d) ||
    (kod >= 0x1c && kod <= 0x20) ||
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

/** Python `str.strip()`: iki uçtan tarar, iç boşluğa bakmaz. */
export function pyKirp(s: string): string {
  let bas = 0;
  let son = s.length;
  while (bas < son && pyBosluk(s.charCodeAt(bas))) bas++;
  while (son > bas && pyBosluk(s.charCodeAt(son - 1))) son--;
  return s.slice(bas, son);
}
