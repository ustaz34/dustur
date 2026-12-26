// Adalet Bakanlığı birimlerinin belgeleri (Tur 17): genelge ve arabuluculuk tarifesi. Metin olduğu gibi verilir (`duzMetin`); tek ek kural, açılan belgenin listede yazan belge olduğudur.
//
// Belgenin kendi numarası okunup istenenden FARKLIYSA metin verilmez. Okunamıyorsa `kimlik_dogrulanamadi` uyarısıyla verilir: eski genelgelerin düzeni bilinmiyor (24 Aralık 2026'da yalnız biri okundu), hepsini
// reddetmek doğru belgeyi de kapatırdı; uyarısız vermek yanlış belgeyi doğrulanmış gösterirdi.
// Saf işlevler; `adaptorler/{cigm,higm,bilirkisilik,arabuluculuk}.ts` bunları ortak uyarlayıcıya (`KurumEki.isle`) bağlar.

import { sayiAnahtari } from "../kurumlar";
import { duzMetin } from "./adaptorler/liste-belge";
import { AdaptorHatasi } from "./hata";

type Islenen = { metin: string; uyarilar: string[] };

/** Belge kendini ilk satırlarında tanıtır; ilerideki numara anılan bir belgenin ya da ekindir. */
const BAS_KARAKTER = 3000;
/** Aranan kısım. Pay, sınırdan hemen önce başlayan satırın yarım okunmaması içindir. */
const basi = (metin: string): string => metin.slice(0, BAS_KARAKTER + 500);
/** `GENELGE` başlığının altındaki numara en çok bu kadar uzaktadır; ilerisi metindir, orada başka genelge anılır. */
const BASLIK_ALTI = 200;
/** Satırın içindeki boşluk; sınırlıdır (`rekabet-karari.ts`teki nedenle). */
const B = "[^\\S\\r\\n\\u2028\\u2029]{0,20}";
const NUMARA = `[0-9]{1,4}(?:${B}[/\\-\\u2010-\\u2015\\u2212]${B}[0-9]{1,3})?`;
/** Numaranın ardında durabilenler: satır sonu, tarih, `Konu:` ya da `Tarih:`. */
const ARDI = `${B}(?:\\)|\\.?${B}$)|[^\\S\\r\\n]{1,20}(?:[0-9]{1,2}[./][0-9]{1,2}[./][0-9]{4}|(?:KONU|TAR[ıiIİ]H[ıiIİ]?)${B}:)`;
/**
 * Genelgenin numara satırı, iki yazımıyla: `No: 2026/2`, `No : 2`, `GENELGE NO: 169`, `(No: 5-2)`, `No: 180 Tarih: …`; listenin yazdığı gibi `180 Nolu Genelge` (`No'lu`, `Sayılı`). Satırda başka söz varsa numara
 * belgenin değildir: anılan genelge (`Genelge No: 9 ile …`, `9 Nolu Genelge yürürlükten …`), antetteki adres (`No: 22 06000 …`, `No: 22/A`).
 */
const NUMARA_SATIRI = new RegExp(
  `^${B}(?:(?:GENELGE${B})?\\(?${B}(?:NO|NUMARAS[ıiIİ])${B}[.:]{0,2}${B}(${NUMARA})(?:${ARDI})|\\(?${B}(${NUMARA})${B}(?:NO['’.]?LU|SAY[ıiIİ]L[ıiIİ])${B}GENELGE(?:S[ıiIİ])?${B}\\)?${B}$)`,
  "gimu",
);
/** Başlık büyük harflidir: cümlenin satır başına düşen «Genelge» sözü başlık sayılmaz. */
const GENELGE_BASLIGI = new RegExp(`^${B}GENELGE(?!\\p{L})`, "mu");
/** `12.01.2026`, `12 Ocak 2026`: yalnız yılı alınır. */
const TARIH_YILI = /(?<![0-9])[0-9]{1,2}(?:[./][0-9]{1,2}[./]| \p{L}{4,7} )((?:19|20)[0-9]{2})(?![0-9])/u;
const YILLI_SAYI = /^((?:19|20)[0-9]{2})-([0-9]+)$/;
/** `2026 YILI ARABULUCULUK …`, `2026 YILI İÇİN ARABULUCULUK …`, `2026 YILINDA UYGULANACAK ARABULUCULUK …`, `ARABULUCULUK ASGARİ ÜCRET TARİFESİ (2026)`. */
const TARIFE_YILI =
  /(?<![0-9])([0-9]{4})\s{1,5}Y[ıiIİ]L[ıiIİ](?:\s{1,5}[ıiIİ]Ç[ıiIİ]N|NDA\s{1,5}UYGULANACAK)?\s{1,5}ARABULUCULUK(?!\p{L})|(?<!\p{L})ARABULUCULUK\s{1,5}ASGAR[ıiIİ]\s{1,5}ÜCRET\s{1,5}TAR[ıiIİ]FES[ıiIİ]\s{0,5}\(\s{0,5}([0-9]{4})\s{0,5}\)/iu;

/** Belgenin yazdığı numara; `yil`: belgenin tarihindeki yıl, tarih okunamadıysa `null`. */
type BelgeNumarasi = { sayi: string; yil: string | null };

/** Belgenin başındaki numara satırı. Antette kapı numarası, ilgide başka genelge yazabilir: `GENELGE` başlığının hemen altındaki numara ilkinden üstündür. */
function numaraOku(belge: string): BelgeNumarasi | null {
  const metin = basi(belge);
  const satirlar: RegExpExecArray[] = [];
  for (const e of metin.matchAll(NUMARA_SATIRI)) {
    if (e.index >= BAS_KARAKTER) break;
    satirlar.push(e);
  }
  const baslik = GENELGE_BASLIGI.exec(metin)?.index ?? Infinity;
  const satir = satirlar.find((e) => e.index >= baslik && e.index - baslik <= BASLIK_ALTI) ?? satirlar[0];
  if (satir === undefined) return null;
  // Numaranın yanındaki tarih genelgenindir; yoksa belgenin ilk tarihi. Sonrakiler ilgi yazısının olabilir.
  const satirSonu = metin.indexOf("\n", satir.index + satir[0].length);
  const yaninda = metin.slice(satir.index, satirSonu < 0 ? undefined : satirSonu);
  const tarih = TARIH_YILI.exec(yaninda) ?? TARIH_YILI.exec(metin.slice(0, satir.index));
  return { sayi: sayiAnahtari((satir[1] ?? satir[2])!), yil: tarih?.[1] ?? null };
}

/**
 * Belge istenen genelge mi; `null`: anlaşılmıyor. `20/1`, 20'nin yeni hâlidir: ayrı belgedir. Listenin yılla yazdığı numarayı (`2026/2`) belge yılsız yazabilir (`No : 2`): sıra tutmalı, belgenin tarihi de o yıldan
 * olmalıdır; tarih okunamadıysa yıl doğrulanmamıştır. Tersi (liste `2`, belge `2026/2`) kabul edilmez: liste yılı olan genelgede yazıyor.
 */
function istenenGenelgeMi(istenen: string, belgenin: BelgeNumarasi | null): boolean | null {
  if (belgenin === null) return null;
  if (istenen === belgenin.sayi) return true;
  const [, yil, sira] = YILLI_SAYI.exec(istenen) ?? [];
  if (yil === undefined || sira !== belgenin.sayi) return false;
  return belgenin.yil === null ? null : belgenin.yil === yil;
}

/** `ayni`: belge istenen belge mi; `null`: doğrulanamadı. */
function ver(metin: string, ayni: boolean | null): Islenen {
  if (ayni === false) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  return { metin: duzMetin(metin), uyarilar: ayni === null ? ["kimlik_dogrulanamadi"] : [] };
}

/**
 * Genelgenin verilecek metni. `b.sayi` `null` ise (listede numarası yazmayan genelge) denetlenecek numara yoktur, uyarı da düşmez.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: belge başka bir genelge.
 */
export function genelgeMetni(metin: string, b: { sayi: string | null }): Islenen {
  return ver(metin, b.sayi === null || istenenGenelgeMi(sayiAnahtari(b.sayi), numaraOku(metin)));
}

/**
 * Arabuluculuk tarifesinin verilecek metni; `b.sayi` tarifenin yılıdır, belgede başlıkta yazar (`2026 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ`).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: belge başka yılın tarifesi.
 */
export function tarifeMetni(metin: string, b: { sayi: string | null }): Islenen {
  const baslik = TARIFE_YILI.exec(basi(metin));
  const yil = baslik !== null && baslik.index < BAS_KARAKTER ? (baslik[1] ?? baslik[2]) : null;
  return ver(metin, b.sayi === null || (yil === null ? null : yil === b.sayi));
}
