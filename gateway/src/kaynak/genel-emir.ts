// Valiliğin genel emri (Tur 18): sayfadaki yazının bütün olup olmadığı, hangi emrin olduğu ve metinde yazan geçerlilik süresi.
//
// BÜTÜNLÜK. Emrin bir parçası tam metin gibi verilmez. Yazı kutusunun ardı kayıtlı on sayfadaki gibi değilse kutu yazının ortasında kapanmış ya da taşmıştır: metin verilmez. Kutuda resim, gömülü sayfa ya da belge
// bağlantısı varsa metin uyarıyla, yazı bir emir için çok kısaysa yalnız künye verilir.
//
// SÜRE. Liste sayfası süreyi yazmaz: süresi dolmuş emir de orada durur. Süre yalnız emrin KENDİSİ için ve AÇIKÇA yazılıysa söylenir: cümle «Bu (Genel) Emir» diye başlar, ardından en çok yürürlüğe giriş sözü gelir
// ve yüklem tanınan bir yazımdadır. «… geçerli olan 2025/3 sayılı emir», alıntı, değişiklik hükmü, koşula bağlı bitiş ve emrin içindeki bir yükümlülüğün son günü süre sayılmaz; kuşkuda okur metne gönderilir.
// Süre dolmuş mu, hesaplanmaz.
//
// Saf işlevler; denetimleri `adaptorler/valilikler.ts` uyarlayıcıya bağlar, notları `federasyon.ts: kurumMetniGetir` yazar.

import { GOVDE_RESIM_UYARISI, METIN_RESIMDE } from "../govde-resim";
import { sayiAnahtari } from "../kurumlar";
import { trKucuk } from "../turkce";
import { duzMetin, trTarihOku } from "./adaptorler/liste-belge";
import { AdaptorHatasi } from "./hata";
import { htmlBaglantilari } from "./html";

const GORUNMEZ = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;

// --- bütünlük --------------------------------------------------------------------------------------------------------

/** Yazı kutusundan sonra sayfada kalanın başı: iki üst öğenin kapanışı ve sayfanın betiği (25 Aralık 2026'da kaydedilen on sayfanın onunda). Sayısı da denetlenir: içte eksik bir kapanış kutuyu üst öğeye uzatır. */
const KUTU_ARDI = /^\s*<\/div>\s*<\/div>\s*<script[\s>]/i;
const GOMULU = /<(?:iframe|object|embed|svg)[\s/>]/i;
const RESIM = /<img(?=[\s/>])[^>]*>/gi;
const NOKTA_BOYU = [/(?<![-\w])width\s*[:=]\s*["']?\s*[01](?:px)?(?![0-9.%])/i, /(?<![-\w])height\s*[:=]\s*["']?\s*[01](?:px)?(?![0-9.%])/i];
/** Belge dosyası; valiliğin dosyaları `/kurumlar` ve `/ortak_icerik` altındadır (yolları yasaktır, istenmez). */
const DOSYA = /\.(?:pdf|docx?|xlsx?|rtf|odt|zip|rar|7z|tiff?|jpe?g|png)(?:[?#]|$)|\/(?:kurumlar|ortak_icerik)\//i;

/**
 * Yazı kutusunun (`govde`) ve ardından gelen sayfanın (`ardi`) denetimi; dönen uyarı metnin eksik olabileceğini söyler. 1×1 piksellik resim izleme noktasıdır, sayılmaz.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`belge_govdesi_kesik`: kutunun sınırı yazının sınırı değil.
 */
export function emirKutusu(govde: string, ardi: string): string[] {
  if (!KUTU_ARDI.test(ardi)) throw new AdaptorHatasi("ayristirma_kaymasi", "belge_govdesi_kesik");
  const resimli = (govde.match(RESIM) ?? []).some((etiket) => !NOKTA_BOYU.every((boy) => boy.test(etiket)));
  return resimli || GOMULU.test(govde) || htmlBaglantilari(govde).some(([href]) => DOSYA.test(href)) ? [GOVDE_RESIM_UYARISI] : [];
}

/** Bundan kısa yazı emrin kendisi sayılmaz (başlık, «tıklayınız»). Kayıtlı on emrin en kısası 3.775 karakterdir. */
const EN_KISA_EMIR = 1_000;
/** Emrin başlığındaki numara, kendi satırında: `2026-6` («GENEL EMİR»in altında), `GENEL EMİR (2024-3)`. */
const NUMARA_SATIRI = /^(?:genel em[iı]r(?: karar[ıi])? ?[:–-]? ?)?(?:(?:karar |em[iı]r )?(?:no|numaras[ıi]|say[ıi](?:s[ıi])?) ?[.:]? ?)?\(?((?:19|20)[0-9]{2} ?[/–-] ?[0-9]{1,3})\)?$/u;
const BASLIK_SATIRI = 4;

function basliktakiNumara(metin: string): string | null {
  const satirlar = metin.slice(0, EN_KISA_EMIR).replace(GORUNMEZ, "").split("\n").map((s) => trKucuk(s.replace(/\s+/g, " ").trim())).filter((s) => s !== "");
  for (const s of satirlar.slice(0, BASLIK_SATIRI)) {
    const e = NUMARA_SATIRI.exec(s);
    if (e !== null) return sayiAnahtari(e[1]!);
  }
  return null;
}

/**
 * Emrin verilecek metni. `b.sayi` `null` ise (listede numarası yazmayan emir) denetlenecek numara yoktur.
 *
 * @throws {AdaptorHatasi} `pdf_donusturulemedi`/`metin_resimde_olabilir`: yazı çok kısa, emir resimde ya da ekte; `ayristirma`/`kimlik_uyusmazligi`: sayfa başka bir emrin.
 */
export function emirMetni(metin: string, b: { sayi: string | null }): { metin: string; uyarilar: string[] } {
  if (metin.length < EN_KISA_EMIR) throw new AdaptorHatasi("pdf_donusturulemedi", METIN_RESIMDE);
  const yazan = basliktakiNumara(metin);
  if (b.sayi !== null && yazan !== null && yazan !== sayiAnahtari(b.sayi)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  return { metin: duzMetin(metin), uyarilar: b.sayi !== null && yazan === null ? ["kimlik_dogrulanamadi"] : [] };
}

// --- süre ------------------------------------------------------------------------------------------------------------

// Kalıplar `trKucuk` cümleye uygulanır.
const YIL = "(?:19|20)[0-9]{2}";
const AY = "(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)";
const GUN = `[0-9]{1,2}(?:\\.[0-9]{1,2}\\.| ${AY} |/[0-9]{1,2}/)${YIL}`;
/** Aralığın ilk günü; ayı ve yılı ikincisininkiyle ortak olabilir. */
const ILK_GUN = `[0-9]{1,2}(?:[./][0-9]{1,2}(?:[./]${YIL})?| ${AY}(?: ${YIL})?)?`;
/** Cümlenin önündeki madde numarası: `12.`, `MADDE 9 – (1)`, `b)`. */
const MADDE_NO = "(?:(?:madde )?[0-9]{1,3} ?[.):–-]{1,2} ?|\\([0-9]{1,2}\\) ?|\\p{L}[.)] ?|[-•*–] ?){0,3}";
/** `08 Ağustos 2026 tarihinde yürürlüğe girer ve`, `yayımı tarihinden itibaren`. */
const GIRIS = `(?:(?:${GUN}|\\p{L}{3,20}(?: \\p{L}{3,20})?) tarih(?:i|inde|inden)(?: itibar\\p{L}{1,5})?(?: yürürlüğe gir(?:er|ecektir|ecek|miştir|miş|mekte))?(?:,| ve| olup)? )?`;
// Yüklemin yalnız tanınan biçimleri: «geçerli olan», «yürürlükte bulunan», «yürürlükten kaldırılan» başka bir emri niteler.
const GECERLI = "(?:geçerli(?:dir| olup| olmak üzere| olacaktır| kalacaktır)|yürürlükte(?:dir| olup| olacaktır| kalır| kalacaktır))";
const KALKAR = "yürürlükten (?:kalk(?:ar|acaktır|mıştır)|kaldırıl(?:ır|acaktır|mıştır))";
const SURE = new RegExp(
  `^${MADDE_NO}(?:iş ?)?bu (?:genel )?em[iı]r,? ${GIRIS}(?:yalnız(?:ca)? |sadece )?(?:` +
    `(?:${ILK_GUN} ?(?:[-–]|ile|ila) ?)(?<aralik>${GUN}) tarihleri arasında ${GECERLI}|` +
    `(?<gun>${GUN}) (?:tarihine kadar ${GECERLI}|tarih(?:i|inde|inden)(?: itibar\\p{L}{1,5})? ${KALKAR})|` +
    `(?<yil>${YIL} yılı (?:için|boyunca|sonuna kadar)) ${GECERLI})(?!\\p{L})`,
  "u",
);
/** Cümlenin kalanında başka bir emir ya da değişiklik hükmü. */
const BASKA_HUKUM = /[0-9] ?[/-] ?[0-9]{1,3} say[ıi]l[ıi]|(?<!\p{L})(?:ibare|şeklinde|cümle|fıkra|değiştir|eklen|çıkar|kaldır|denil)/u;
/** `… 9. maddesi aşağıdaki şekilde değiştirilmiştir.`: ardından başka emrin yeni metni gelir. */
const DEGISIKLIK = /aşağıdaki (?:şekil|gibi|biçim|cümle|fıkra|bent|madde|hüküm|ibare)\p{L}* .{0,40}?(?:değiştiril|(?:ek|düzen|güncel)len)/u;
/** Boşluğu tek karaktere inmiş metinde cümle sınırı; satır sonu, ardı büyük harf ya da madde numarasıysa sınırdır. */
const CUMLE_SINIRI = /(?<=[.;!?…]["”»]?)[ \n](?=[\p{Lu}\p{N}(])|\n(?=[\p{Lu}(“"«]|[0-9]{1,3} ?[.)–-])/u;
const TIRNAKLAR = /["“”„«»]/g;

/** Alıntının içi: önündeki en yakın tırnak açar, ardındaki en yakın tırnak kapatır. Kapanmamış tırnak (kayıtlı emirlerin birinde var) metnin kalanını alıntı yapmaz. `duz`: önündeki `"` sayısı, ikisi de `"` ise yönü o söyler. */
function alintida(onceki: string | undefined, sonraki: string | undefined, duz: number): boolean {
  if (onceki === undefined || sonraki === undefined) return false;
  return onceki === '"' && sonraki === '"' ? duz % 2 === 1 : '"“„«'.includes(onceki) && '"”»'.includes(sonraki);
}

/** `31.10.2026 tarihine kadar`, `2025 yılı için`; açıkça yazmıyorsa, okunamıyorsa ya da iki ayrı bitiş yazıyorsa `null`. */
function emrinSuresi(metin: string): string | null {
  const duz = metin.replace(GORUNMEZ, "").replace(/\s+/g, (b) => (b.includes("\n") ? "\n" : " "));
  const tirnaklar = Array.from(duz.matchAll(TIRNAKLAR), (e) => ({ t: e[0], yer: e.index }));
  const sureler = new Set<string | null>();
  let [yer, sira, duzTirnak, onceki, degisen] = [0, 0, 0, "", false];
  for (const cumle of duz.split(CUMLE_SINIRI)) {
    for (; sira < tirnaklar.length && tirnaklar[sira]!.yer < yer; sira++) if (tirnaklar[sira]!.t === '"') duzTirnak++;
    const kucuk = trKucuk(cumle.replaceAll("\n", " "));
    const e = SURE.exec(kucuk);
    degisen ||= DEGISIKLIK.test(onceki) && !/^["“„«]/.test(kucuk); // tırnaksız yeni metnin nerede bittiği bilinmez
    const aktarma = degisen || onceki.endsWith(":") || alintida(tirnaklar[sira - 1]?.t, tirnaklar[sira]?.t, duzTirnak); // `… maddesi şöyledir:`
    if (e !== null && !aktarma && !BASKA_HUKUM.test(kucuk.slice(e[0].length))) {
      const gun = e.groups!["aralik"] ?? e.groups!["gun"];
      const tarih = gun === undefined ? null : trTarihOku(gun.replaceAll("/", "."));
      sureler.add(e.groups!["yil"] ?? (tarih === null ? null : `${tarih.split("-").reverse().join(".")} tarihine kadar`));
    }
    yer += cumle.length + 1;
    onceki = kucuk;
  }
  return sureler.size === 1 ? [...sureler][0]! : null;
}

/** Metni verilen emrin süre notu. `eksik`: emrin bir bölümü resimde ya da ekte olabilir, süre orada yazıyor olabilir. */
export function sureNotu(metin: string, eksik = false): string {
  const sure = emrinSuresi(metin);
  if (sure !== null) return `emir ${sure} geçerli yazıyor; bugün geçmiş olabilir`;
  return `geçerlilik süresini ${eksik ? "resmî sayfadan" : "metinden"} okuyun`;
}

/** Metni verilen emrin notları. */
export const emirNotlari = (metin: string, eksik: boolean): string[] => [...(eksik ? ["emrin bir bölümü resimde ya da ekte olabilir; resmî sayfaya bakın"] : []), sureNotu(metin, eksik)];
