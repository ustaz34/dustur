// Gizlilik damgası denetimi: belediyelerin ortak kapısı; metni açılan yeni kaynak da `isle: damgasizMetin` yazar. Kurum damgalı belgeyi kendi sitesinde yayımlamış olabilir; bu, dağıtımına izin verildiğini göstermez:
// metin verilmez, künye, resmî bağlantı ve neden verilir (`HIZMETE_OZEL`).
//
// «Hizmete özel» metnin neresinde yazarsa yazsın damgadır (üst bilgi, dipnot, cümle içi). «Gizli» ve «kişiye özel» hükümde de geçer: satır ya da hücresi yalnız damgaysa (yanında derece, kişisel veri ya da sayfa sözü
// olabilir) ya da büyük harfli damganın ardı üst bilginin başka bir alanıysa sayılır (PDF okuyucusu sütun arasını çoğu kez tek boşluğa indirir).
// Belgenin ilk ve son üç satırında ve sayfadan sayfaya yinelenen satırda büyük harfli söz tek başına yeter.
//
// KAPALI BAŞARISIZ: damganın görülemeyeceği belgenin metni verilmez (`DAMGA_GORULEMEZ`): üst bilgisi okunmayan Word belgesi (`docx.ts` yalnız gövdeyi okur) ve bir sayfası resim olan PDF.
// SINIR: iki damga gözden kaçabilir. Üst ya da alt şeritte resim olarak basılmış damga (`pdf-resim.ts` yalnız sayfanın büyük bölümünü kaplayan resmi sayar) ve ara sayfanın, okuyucunun başka yazıyla tek satıra
// sıkıştırdığı üst bilgisinde bir iki kez geçen «GİZLİ». Metin verilirken bu söylenir (`DAMGA_CEKINCESI`).

import { canliYazimlar, maskele } from "../arsiv/normal";
import { DAMGA_GORULEMEZ, HIZMETE_OZEL } from "../kurumlar";
import { trKucuk } from "../turkce";
import { AdaptorHatasi } from "./hata";

/** Metinle birlikte verilir. */
export const DAMGA_CEKINCESI = "gizlilik damgası gözden kaçmış olabilir (resim damga, sıkışık üst bilgi); şüphede resmî belgeyi açın";

/** «Hizmete Özel», tireyle, noktasız, satıra bölünmüş ya da harfleri aralıklı da yazılsa (`trKucuk` biçiminde). */
const HIZMETE = /(?<!\p{L})h\s{0,3}[iı]\s{0,3}z\s{0,3}m\s{0,3}e\s{0,3}t\s{0,3}e[\s\p{Pd}_]{0,9}[öo]\s{0,3}z\s{0,3}e\s{0,3}l(?:d[iı]r)?(?!\p{L})/u;
/** Hücrenin harfleri, bitişik ve sade (`katla`). */
const HUCRE_DAMGASI = /^(?:gizlilik|tasnif)?(?:derecesi|sinifi)?(?:(?:cok)?gizli|kisiyeozel|ozel(?=kisiselveri))(?:kisiselveriicer(?:mez|ir))?(?:sayfa)?$/;
/** Ardında satır sonu, küçük harfle süren bir ad ya da üst bilgi sözü. «GİZLİ EVRAK İŞLEMLERİ» başlıktır. */
const BUYUK_DAMGA = /(?<!\p{L})(?:G[İI]ZL[İI]|K[İI]Ş[İI]YE[\s\p{Pd}_]{0,5}ÖZEL)(?=[^\p{L}]{0,20}(?:$|\p{Lu}\p{Ll}|(?:SAYFA|DOK[ÜU]MAN|REV|TAR[İI]H|K[İI]Ş[İI]SEL|NO)(?!\p{Ll})))/u;
/** Üst ve alt bilgide tek başına duran büyük harfli söz. */
const BUYUK_SOZ = /(?<!\p{L})(?:G[İI]ZL[İI]|K[İI]Ş[İI]YE[\s\p{Pd}_]{0,5}ÖZEL)(?!\p{L})/u;
/** Belgenin başında ve sonunda üst/alt bilgi sayılan dolu satırlar; sayfadan sayfaya yinelenen satır (sayfa numarası dışında aynı). */
const UC_SATIR = 3;
const YINELEME = 3;
/** Damga hücresi kısadır; uzunu cümledir. */
const HUCRE_AZAMI = 160;

const katla = (kucuk: string): string => (kucuk.match(/\p{L}+/gu) ?? []).join("").replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
const hucreDamgaliMi = (hucre: string): boolean => hucre.length <= HUCRE_AZAMI && HUCRE_DAMGASI.test(katla(trKucuk(hucre)));

export const gizlilikDamgali = (metin: string): boolean => HIZMETE.test(trKucuk(metin)) || gizliDamgali(metin); // `trKucuk` ayrık yazılmış harfi de birleştirir

/** «Hizmete Özel» dışındaki damgalar: «GİZLİ», «KİŞİYE ÖZEL». */
export function gizliDamgali(metin: string): boolean {
  const satirlar = metin.normalize("NFC").split("\n").filter((s) => s.trim() !== "");
  if (satirlar.some((satir) => hucreDamgaliMi(satir) || BUYUK_DAMGA.test(satir) || satir.split(/[ \u00a0]{2,}|[\t|]/).some(hucreDamgaliMi))) return true;
  if ([...satirlar.slice(0, UC_SATIR), ...satirlar.slice(-UC_SATIR)].some((s) => BUYUK_SOZ.test(s))) return true;
  const kez = new Map<string, number>();
  return satirlar.some((s) => {
    if (!BUYUK_SOZ.test(s)) return false;
    const anahtar = s.replace(/[0-9]+/g, "#").trim();
    kez.set(anahtar, (kez.get(anahtar) ?? 0) + 1);
    return kez.get(anahtar) === YINELEME;
  });
}

/**
 * Başında sıfır olmayan cep numarası: `5xx xxx xx xx`, `5xx-xxx-xx-xx`, `(5xx) xxx xx xx`. Yan yana numaralar tek dizidir: yanında başka sayı olan tablo satırıdır, bu koruma dizinin iki ucundadır.
 * Telefon sözünün ardında ayırıcı nerede olursa olsun on hane numaradır; sözsüz bitişik on hane değildir (dosya ve sicil numarası da on hanedir).
 * Ortak maskede (`maskele`) DEĞİLDİR: onun kuralı değişirse `ISLEME_SURUMU` artar, arşiv yeniden işlenir.
 */
const CEP_NO = "(?:90[ \\u00a0-])?(?:5[0-9]{2}[ \\u00a0-]|\\(5[0-9]{2}\\)[ \\u00a0]?)[0-9]{3}[ \\u00a0-][0-9]{2}[ \\u00a0-][0-9]{2}";
const CEP_ARASI = "(?:\\s{0,3}(?:[,;/]|\\p{Pd})\\s{0,3}|\\s{1,3}ve(?:ya)?\\s{1,3}|[ \\u00a0]{1,3})";
const CEP = new RegExp(`(?<![\\p{L}0-9]|[0-9][ \\u00a0.,/-])${CEP_NO}(?:${CEP_ARASI}${CEP_NO}){0,29}(?![0-9]|[ \\u00a0.,/-][0-9]|[ \\u00a0]?(?:TL|₺))`, "gu");
const TEL = "(?:tel(?:efon(?:u|lar[ıiİ]?)?)?|gsm|cep)";
/** On hane; gün (`5.3.2021`) ve tutar değildir. */
const SOZLU_NO = "(?:(?:\\+|00)?90[ \\u00a0.()/\\p{Pd}]{0,3}|0[ \\u00a0.()/\\p{Pd}]{0,3})?\\(?(?!5[ ./-][0-9]{1,2}[ ./-](?:19|20)[0-9]{2}(?![0-9]))5(?:[ \\u00a0.()/\\p{Pd}]{0,3}[0-9]){9}(?![0-9]|(?:,[0-9]{1,2})?[ \\u00a0]?(?:TL|₺))";
const SOZLU_CEP = new RegExp(
  `(?<!\\p{L})(${TEL}(?:[ \\u00a0./-]{0,3}(?:${TEL}|no(?:['’]?su)?|numara(?:lar[ıiİ]?|s[ıiİ])?)){0,3}[\\s.:;=/()+\\p{Pd}]{0,6})((?:\\[TELEFON\\]|${SOZLU_NO})(?:${CEP_ARASI}(?:\\[TELEFON\\]|${SOZLU_NO})){0,29})`,
  "giu",
);
const CEP_TEK = new RegExp(CEP_NO, "gu");
const SOZLU_TEK = new RegExp(SOZLU_NO, "giu");
/** Yanıtta kişisel numaralar: ortak maske, yan yana cep numaraları, telefon sözünün ardındaki numara ve canlı belgenin ek yazımları (`canliYazimlar`). */
export const numaralariGizle = (metin: string): string =>
  canliYazimlar(
    maskele(metin)
      .metin.replace(CEP, (dizi) => dizi.replace(CEP_TEK, "[TELEFON]"))
      .replace(SOZLU_CEP, (_, soz: string, dizi: string) => soz + dizi.replace(SOZLU_TEK, "[TELEFON]")),
  );

/**
 * Belgenin verilecek metni: damgalıysa ya da damgası görülemeyecekse verilmez, değilse kişisel numaralar maskelenir (`numaralariGizle`). Kişi adı MASKELENMEZ. Biçimi ve eksiği çağıran seçmez, `getir` verir: yeni kaynak unutamaz.
 *
 * @throws {AdaptorHatasi} `pdf_donusturulemedi` / `hizmete_ozel`, `damga_gorulemez`.
 */
export function damgasizMetin(metin: string, { mime, eksik }: { mime: string; eksik: boolean }): string {
  if (gizlilikDamgali(metin)) throw new AdaptorHatasi("pdf_donusturulemedi", HIZMETE_OZEL);
  if (mime !== "application/pdf" || eksik) throw new AdaptorHatasi("pdf_donusturulemedi", DAMGA_GORULEMEZ);
  return tablodakiCebiGizle(numaralariGizle(metin));
}

const TELEFON_SOZU = /(?<!\p{L})(?:telefon|(?:tel|gsm|cep)(?!\p{L}{4}))/giu;
const TABLO_CEBI = /(?<![\p{L}0-9])(?:(?:90|0)[ \u00a0]?)?\(?5[0-9]{2}\)?[ \u00a0/.\p{Pd}]?[0-9]{3}[ \u00a0/.\p{Pd}]?[0-9]{2}[ \u00a0/.\p{Pd}]?[0-9]{2}(?![0-9])/gu;
const TABLO_PENCERESI = 3_000;
/**
 * Kişi tablosunda telefon sözü sütun başlığındadır, numara adın ve görevin ardında yalın durur: sözden (ya da gizlenen son numaradan) sonraki `TABLO_PENCERESI` karakterde cep biçimli on hane gizlenir.
 * Yalnız belediye metninde: öbür kaynaklarda on haneli dosya ve sicil numarası telefon sözüne yakın durabilir. Söz ve numara birer kez taranır, süre boyla doğru orantılıdır.
 */
function tablodakiCebiGizle(metin: string): string {
  const sozler = Array.from(metin.matchAll(TELEFON_SOZU), (m) => m.index);
  let i = 0;
  let son = -Infinity;
  return metin.replace(TABLO_CEBI, (no, yer: number) => {
    while (i < sozler.length && sozler[i]! < yer) son = sozler[i++]!;
    if (yer - son > TABLO_PENCERESI) return no;
    son = yer;
    return "[TELEFON]";
  });
}
