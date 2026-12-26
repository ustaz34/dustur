// Rekabet Kurulu kararı (Tur 13): listenin satırından künye, listenin yazdığı toplam, kararın metni. Saf işlevler; `adaptorler/rekabet.ts` bunları ortak uyarlayıcıya (`KurumEki`) bağlar.
//
// Metinden atılan tek şey her sayfanın başında yinelenen karar sayısı ve sayfa numarasıdır. Üye, raportör ve taraf adları Kurumun yayımladığı kararın parçasıdır, kalır.
// T.C. kimlik no, telefon ve e-posta `numaralariGizle`den geçer. Onun tanımadığı yazımlar metinde kalır: başında 0, 90 ya da ayraç olmayan sabit hat, yanında kimlik numarası olduğu yazmayan öbekli sayı.

import { sayiAnahtari as anahtar, sayiKimligi, type ListeBelgeAyari } from "../kurumlar";
import { kirp, tekSatir } from "../metin-kesimi";
import { Kunye } from "../tipler";
import type { ListeSatiri } from "./adaptorler/liste-belge";
import { numaralariGizle } from "./gizlilik";
import { AdaptorHatasi } from "./hata";

/** Künyede konu alanı yoktur; KVKK'da olduğu gibi `daire`ye yazılır. */
export const REKABET_DAIRE_AZAMI = 400;

function konuMetni(s: ListeSatiri): string | null {
  const konu = [s.konu, s.metin].map((x) => tekSatir(x ?? "")).filter((x) => x !== "").join(": ");
  if (konu === "") return null;
  return konu.length <= REKABET_DAIRE_AZAMI ? konu : kirp(konu, REKABET_DAIRE_AZAMI - 1); // `kirp` sona "…" ekler
}

/** Adres `kararId` ile biter (`baglanti` kalıbı). */
const KARAR_ID_BOYU = 36;

/** Numarası okunamayan kararın kimliği `kararId`sidir: karar listeden düşmez, bu kimlikle yeniden açılır (`kurumKimligiCoz`). */
export function rekabetKunyesi(s: ListeSatiri, ayar: ListeBelgeAyari): Kunye {
  const kimlik = s.sayi === null ? null : sayiKimligi("rekabet", s.sayi);
  return Kunye.parse({
    tip: "karar",
    kaynak: "rekabet",
    kimlik: kimlik?.kimlik ?? `rekabet:k${s.adres.slice(-KARAR_ID_BOYU).toLowerCase()}`,
    tur: ayar.belge_turu,
    mahkeme: ayar.kurum,
    daire: konuMetni(s),
    esas_no: "",
    karar_no: kimlik === null ? null : s.sayi,
    karar_tarihi: s.tarih,
    resmi_link: s.adres,
    tr_uri: kimlik?.tr_uri ?? null,
  });
}

const TOPLAM = /Toplam\s*:\s*([0-9]{1,3}(?:\.[0-9]{3})+|[0-9]+)(?![.,]?[0-9])/g;

/** Listenin altındaki `Toplam : 10585`; yoksa ya da okunamıyorsa `null`. Karar başlığında da geçebileceğinden sonuncusu okunur. */
export function rekabetToplami(html: string): number | null {
  const son = [...html.matchAll(TOPLAM)].at(-1);
  return son === undefined ? null : Number(son[1]!.replaceAll(".", ""));
}

// --- metin -----------------------------------------------------------------------------------------------------------

const TIRE = "[-\\u2010-\\u2015\\u2212]";
/** Karar sayısının kalıbı (`26-40/1108-475`, `26-40-1108-475`). `b`: parçaların arasında olabilecek boşluk. */
const sayiKalibi = (b: string): string => `(?<![0-9])[0-9]{2}${b}${TIRE}${b}[0-9]{1,3}${b}(?:/|${TIRE})${b}[0-9]{1,5}${b}${TIRE}${b}[0-9]{1,5}(?![0-9])`;
/** Satır, numaranın içinde kırılabilir (`26-` ↵ `40/1108-475`). */
const SAYI = sayiKalibi("\\s{0,4}");
const SAYILAR = new RegExp(SAYI, "g");
const ETIKET = `Karar\\s+(?:Say[ıiIİ]s[ıiIİ]|No|Numaras[ıiIİ])\\s{0,4}[.:]{0,2}\\s{0,4}(${SAYI})`;
const ETIKETLI_SAYI = new RegExp(ETIKET, "i");
/** Karar kendi numarasını ilk satırlarında söyler; ilerideki `Karar Sayısı` anılan başka bir kararındır. */
const BAS_KARAKTER = 3000;

/** Satırın içindeki boşluk. Sınırlıdır: yan yana iki `B` uzun bir boşluk dizisini her biçimde böler, süre karesel olurdu. U+2028 ve U+2029'dan sonra `^` yeniden eşleşir. */
const B = "[^\\S\\r\\n\\u2028\\u2029]{0,20}";
/** Başlığın numara satırı: etiket satırın başındadır; önünde yalnız dosya sayısı ve bir ayraç olabilir (`Dosya Sayısı : 2026-1-009 (Önaraştırma) Karar Sayısı : …`). Cümle ya da ayraç içinde anılan karar uymaz. */
const DOSYA_SAYISI = `Dosya\\s+(?:Say[ıiIİ]s[ıiIİ]|No)\\s{0,4}[.:]{0,2}\\s{0,4}[0-9-]{1,20}${B}(?:\\([^()\\r\\n]{0,40}\\)${B})?`;
const NUMARA_SATIRI = new RegExp(`^${B}(?:${DOSYA_SAYISI})?${ETIKET}`, "im");
/** Sayfa başı: tek başına karar sayısı, alt satırda `2/11` ya da `Sayfa 2/11`. */
const SAYFA_BASI = new RegExp(`^${B}(${sayiKalibi(B)})${B}\\r?\\n${B}(?:Sayfa${B}:?${B})?[0-9]{1,4}${B}/${B}[0-9]{1,4}${B}(?:\\r?\\n|$)`, "gim");

/**
 * Belgenin kendi numarası, güçlüden zayıfa: başlığın numara satırı; sayfa başlarındaki tek numara (birden çoksa hangisinin belgenin olduğu bilinmez); ilk satırlarda etiketiyle geçen numara.
 * Sayfa başları ekteki başka bir kararın, cümle içindeki etiket anılan bir kararın olabilir. Bilinen iki sınır:
 *
 * - Satır başında numara satırı bulunmayan belgenin ekinde başka karar varsa ekin numarası belgenin sanılır: belgenin kendi kararı reddedilir, ekinki istenirse bu belge verilir.
 * - Anılan kararın etiketi, belgenin numara satırından önce ya da o hiç yokken, satır kırığıyla satır başına düşerse anılan belgenin sanılır: belgenin kendi kararı reddedilir, anılan
 *   istenirse bu belge verilir.
 */
function belgeninSayisi(metin: string): string | null {
  const bas = metin.slice(0, BAS_KARAKTER);
  const sayfaBaslari = new Set(Array.from(metin.matchAll(SAYFA_BASI), (e) => anahtar(e[1]!)));
  const sayi = NUMARA_SATIRI.exec(bas)?.[1] ?? (sayfaBaslari.size === 1 ? [...sayfaBaslari][0] : undefined) ?? ETIKETLI_SAYI.exec(bas)?.[1];
  return sayi === undefined ? null : anahtar(sayi);
}

/**
 * Kararın verilecek metni. `b.sayi` `null` ise (kimliği `kararId` olan karar) denetlenecek numara yoktur.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: belge başka bir karar. `ayristirma_kaymasi`/`kimlik_dogrulanamadi`: belgenin numarası okunamadı ve istenen numara metinde hiç
 *   geçmiyor (belgenin biçimi değişmiş olabilir); `ayristirma_kaymasi`/`karar_metni_bos`: sayfa başlarından başka metin yok.
 */
export function rekabetMetni(metin: string, b: { sayi: string | null }): string {
  const istenen = b.sayi === null ? null : anahtar(b.sayi);
  const belgenin = belgeninSayisi(metin);
  if (istenen !== null && belgenin !== null && belgenin !== istenen) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  if (istenen !== null && belgenin === null && !metin.match(SAYILAR)?.some((x) => anahtar(x) === istenen)) throw new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");

  const sayi = belgenin ?? istenen;
  const govde = metin.replace(SAYFA_BASI, (satirlar, no: string) => (anahtar(no) === sayi ? "" : satirlar)).trim();
  if (govde === "") throw new AdaptorHatasi("ayristirma_kaymasi", "karar_metni_bos");
  return numaralariGizle(govde);
}
