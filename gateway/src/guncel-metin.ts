// Yönetmelik ve tebliğin iki metninden hangisi okunacak? Bedesten bu türleri güncel tutmuyor; mevzuat.gov.tr aynı koordinatla (tür, tertip, numara) birleştirilmiş metni veriyor.
//
// ÖLÇÜLDÜ (28 Aralık 2026, Cloudflare çıkışı, tek istek; `MevzuatFihristDetayIframe?MevzuatTur=7&MevzuatNo=20237&MevzuatTertip=5`): Mesafeli Sözleşmeler Yönetmeliği mevzuat.gov.tr'de 24/5/2025-32909
// değişikliğini taşıyor (altı not), Bedesten'in metni 10/8/2024-32628'de bitiyor. Yanıt 200, `text/html`, 64 KB; sayfa yönetmeliğin adıyla başlıyor.
//
// Sayfa künye ve numara taşımaz: yanlış belge kendini belli etmez. Metin ancak başlığı aranan mevzuatın adıysa kullanılır (`ayniMevzuatMi`), eldekinden eski ya da belirgin biçimde kısaysa kullanılmaz.
// Saf modüldür (düz Node'da yüklenir): araç, gece takibi ve sınama aynı kuralı okur. İstek atmaz.

import { sonDegisiklik, type SonDegisiklik } from "./araclar/metin-tarihi";
import { sapkasiz } from "./gazete/baslik";
import { bedestenTurId, hedefTuruMu } from "./mevzuat-turleri";
import type { MevzuatKunye } from "./tipler";
import { trKucuk } from "./turkce";

/** mevzuat.gov.tr `metin` işleminin gövdesi. */
export type GovMetinGovdesi = { tur: number; no: string; tertip: string };

/** Adaptörün `metin` sözleşmesinin sınırı (`isci.schema.json` `metin.no`); ölçülen en uzun yönetmelik numarası 9 hanelidir (200915478). */
const NO_KALIBI = /^[0-9]{1,9}$/;

/** Kaynağın güncel tutmadığı türler: bunlarda ikinci metin istenir. */
export const guncelTutulmuyorMu = (kunye: Pick<MevzuatKunye, "tur">): boolean => hedefTuruMu(kunye.tur, "yonetmelik") || hedefTuruMu(kunye.tur, "teblig");

/** Bedesten künyesinden mevzuat.gov.tr koordinatı; tür tanınmıyorsa, tertip ya da numara sözleşmeye sığmıyorsa `null`. */
export function govMetinGovdesi({ tur, tertip, mevzuat_no }: Pick<MevzuatKunye, "tur" | "tertip" | "mevzuat_no">): GovMetinGovdesi | null {
  const turId = bedestenTurId(tur);
  const no = mevzuat_no.replace(/^0+(?=[0-9])/, "");
  if (turId === undefined || typeof tertip !== "string" || !/^[0-9]{1,2}$/.test(tertip) || !NO_KALIBI.test(no)) return null;
  return { tur: turId, no, tertip };
}

/** Ad bu kadar kod biriminin içinde aranır: başlık metnin başındadır, gövdede geçen başka mevzuat adı kanıt değildir. */
const AD_BOLGESI = 1_500;

/** Metnin ilk maddesinden öncesi, en çok `AD_BOLGESI`. */
function basi(metin: string): string {
  const bas = metin.slice(0, AD_BOLGESI);
  const ilkMadde = /^[^\S\n]*madde[^\S\n]+[0-9]/imu.exec(bas);
  return ilkMadde === null ? bas : bas.slice(0, ilkMadde.index);
}

/** Karşılaştırılacak yazım: küçük harf, şapkasız, görünmeyen imler ve üst simge dipnotlar atılmış. Parantezin içi yerinde kalır. */
const duzYazim = (s: string): string =>
  sapkasiz(trKucuk(s))
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u00B2\u00B3\u00B9\u2070-\u2079*]/g, " ")
    .replace(/\( ?mülga ?\)/g, " ");
/** Belge türünün adı: dipnot numarası ada ayraçsız ancak bunun ardında yapışır (`YÖNETMELİĞİ1`); `COVID19`, `KATEGORİ3` adın kendisidir. */
const TUR_ADI = /^(?:yönetmeli(?:k|ği)|tebliği?|tüzü(?:k|ğü)|kararname(?:si)?|kararı?|kanunu?|esasları?|yönerge(?:si)?|genelge(?:si)?)$/u;
const YAPISIK_NUMARA = /(?<![\p{L}\p{N}])(\p{L}{5,12})([1-9][0-9]?|[\u00B2\u00B3\u00B9\u2070-\u2079]{1,2})(?![\p{L}\p{N}\u00B2\u00B3\u00B9\u2070-\u2079]|[/.,–-]\s?\p{N})/gu;
const yapisikNumaralar = (ad: string): string[] => Array.from(ad.matchAll(YAPISIK_NUMARA)).flatMap((m) => (TUR_ADI.test(trKucuk(m[1]!)) ? [m[2]!] : []));
/** Mevzuatın adı, ayraçsız yapışmış dipnot numarası olmadan. Adın kendi numarası (`2026/1`, `No: 5`, `(4)`, `TEBLİĞ2026/1`) kalır. */
export const imsizAd = (ad: string): string => ad.replace(YAPISIK_NUMARA, (hepsi: string, soz: string) => (TUR_ADI.test(trKucuk(soz)) ? soz : hepsi));

/** `(1)`, `[2]`. Künyenin adında yalnız sözcüğe bitişik olanı dipnottur: «GENEL TEBLİĞİ (4)» seri numarası olabilir. */
const DIPNOT_IMI = /[([] ?[0-9]{1,2} ?[)\]]/g;
const BITISIK_DIPNOT = /(?<=[\p{L})\]])[([] ?[0-9]{1,2} ?[)\]]/gu;

/** Harf ve rakam öbekleri aynı sırada geçmelidir. Aradaki imler ve satır sonları sayılmaz; iki sayının arasında ise im şarttır: `15.1`, `151` değildir. */
function adKalibi(ad: string): RegExp {
  const obekler = ad.match(/\p{L}+|\p{N}+/gu) ?? [];
  const rakam = (s: string | undefined): boolean => s !== undefined && /^\p{N}/u.test(s);
  return new RegExp(`(?<![\\p{L}\\p{N}])${obekler.map((o, i) => (i === 0 ? "" : `[^\\p{L}\\p{N}]${rakam(o) && rakam(obekler[i - 1]) ? "+" : "*"}`) + o).join("")}(?![\\p{L}\\p{N}])`, "u");
}

const CIKARAN_KURUM = /^[^\n:]{1,200}(?:dan|den) ?:/gmu;
const KUNYE_SOZU =
  /(?<!\p{L})(?:(?:resmi|r\.) ?gazete(?:nin)?|(?:bakanlar kurulu|cumhurbaşkanı) kararının|dayandığı kanunun|yayımlandığı|düsturun|tertibi|cildi?|tarihi?(?: ve sayı(?:sı)?)?|(?:karar )?sayı(?:sı)?|no|mükerrer|yönetmelik|tebliğ|mülga|t\. ?c\.|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar)(?!\p{L})/gu;
/** Künyeden başka bir şey yok mu: Resmî Gazete ve karar tarihi ve sayısı, «… Bakanlığından:», tek başına belge türü. Sözler mevzuat metinlerinin künye tablosundandır; bu sayfalarda ölçülmedi. */
const yalnizKunyeMi = (s: string): boolean => !/\p{L}/u.test(s.replace(CIKARAN_KURUM, " ").replace(KUNYE_SOZU, " "));

/** Aynı adlı belgeleri ayıran numara: `(sıra no: 510)`, `(tebliğ no: 2026/10)`. */
const SERI_NO = /(?<!\p{L})(?:no|seri|sıra|numarası)(?!\p{L})[^0-9]*[0-9]/u;
const EK_PARANTEZ = /^\s*\(([^()]{0,300})\)/u;
const BAGLAYAN = /^(?:ile|ve|veya|uyarınca|gereğince|kapsamında|hakkında|ilişkin|dair|değişiklik)(?!\p{L})/u;
/** Alt satır başlığın devamı mı: bağlaçla başlıyor ya da belge türüyle bitiyor («… Uygulama Tebliği»). */
function baslikSuruyorMu(kalan: string): boolean {
  const satir = kalan.split("\n", 1)[0]!.replace(/\([^()]*\)/g, " ").trim();
  return BAGLAYAN.test(satir) || (/(?<!\p{L})(?:yönetmeli(?:k|ği)|tebliği?)$/u.test(satir) && !satir.startsWith("bu "));
}
const GOVDE_BASI = /^(?:(?:birinci |[1i]\. ?)?(?:bölüm|kısım)|amaç|giriş|madde)(?!\p{L})/u;

/** Adın ardında başlık bitiyor mu? Ek (`…'nde değişiklik`), uzayan numara (`(II-15.1.a)`), adda olmayan seri numarası ya da süren başlık başka belgedir. */
function baslikBitiyorMu(ardi: string, parantezde: boolean): boolean {
  let s = ardi;
  if (parantezde) {
    const kapanis = /^[^\p{L}\p{N}\n)]*(?:\)|(?=\n)|$)/u.exec(s);
    if (kapanis === null) return false;
    s = s.slice(kapanis[0].length);
  }
  for (let p = EK_PARANTEZ.exec(s); p !== null; p = EK_PARANTEZ.exec(s)) {
    if (SERI_NO.test(p[1]!)) return false;
    s = s.slice(p[0].length);
  }
  if (/^\s*['’‘`´]\s*\p{L}/u.test(s)) return false;
  const ara = /^[^\p{L}\p{N}]*/u.exec(s)![0];
  const kalan = s.slice(ara.length);
  if (ara.includes("\n")) return !baslikSuruyorMu(kalan);
  return GOVDE_BASI.test(kalan) || yalnizKunyeMi(kalan.split("\n", 1)[0]!);
}

/**
 * Metin bu adı taşıyan mevzuatın metni mi? Metnin başlığı (en çok `AD_BOLGESI`, ilk maddeden önce) adın kendisi olmalıdır: önünde künyeden başka söz yoktur, ardında başlık sürmez. Adı içeren başka belge
 * («Özel Hastaneler Yönetmeliği», «… Yönetmeliğinde Değişiklik …», girişte anılan seri) o belge değildir. Addaki numara sayfada yoksa da kanıt yoktur: seriyi yalnız numara ayırır. Ayraçsız yapışan dipnot numarası
 * (`imsizAd`) sayılmaz; iki yanda ayrıysa seri numarası da olabilir, kanıt yoktur.
 */
export function ayniMevzuatMi(ad: string, metin: string): boolean {
  const adinki = duzYazim(ad);
  const aranan = imsizAd(adinki).replace(BITISIK_DIPNOT, " ");
  if (aranan.replace(/[^\p{L}\p{N}]+/gu, "").length < 8) return false; // «TEBLİĞ» gibi ad hiçbir şeyi ayırmaz
  const numarasiDipnotGibi = aranan.search(DIPNOT_IMI) >= 0;
  const bas = duzYazim(basi(metin));
  const [addaki, sayfadaki] = [yapisikNumaralar(adinki), yapisikNumaralar(bas)];
  if (addaki.length > 0 && sayfadaki.length > 0 && addaki.join() !== sayfadaki.join()) return false;
  const baslik = imsizAd(numarasiDipnotGibi ? bas : bas.replace(DIPNOT_IMI, " "));
  const yer = adKalibi(aranan).exec(baslik);
  if (yer === null) return false;
  return yalnizKunyeMi(baslik.slice(0, yer.index)) && baslikBitiyorMu(baslik.slice(yer.index + yer[0].length), /\)[^\p{L}\p{N}]*$/u.test(aranan));
}

const KALDIRILMA_SOZU_AZAMI = 240;
/** Metnin başında (ilk maddeden önce) «yürürlükten kaldırılmıştır» diyen satır, uzunsa sonu; yoksa `null`. Söz yorumlanmaz: neyin kaldırıldığını satırın kendisi söyler. */
export function kaldirilmaSozu(metin: string): string | null {
  const satir = basi(metin).split("\n").find((s) => /yürürlükten\s+kaldırılmıştır/u.test(trKucuk(s)));
  if (satir === undefined) return null;
  const harfler = [...satir.replace(/\s+/gu, " ").trim()];
  return harfler.length <= KALDIRILMA_SOZU_AZAMI ? harfler.join("") : `… ${harfler.slice(-KALDIRILMA_SOZU_AZAMI).join("").replace(/^\S*\s/u, "")}`;
}

/** mevzuat.gov.tr metni bundan kısaysa (eldekinin oranı) sayfa eksik gelmiş sayılır. */
const EN_AZ_ORAN = 0.5;

export type MetinSecimi = {
  secilen: "mevzuat_gov" | "bedesten";
  /**
   * `dogrulanamadi`: sayfanın başlığı bu ad değil. `gunsuz`: eldeki metin değişiklik günü taşıyor, sayfa taşımıyor: hangisinin yeni olduğu bilinemez. `kisa`: sayfa eksik görünüyor. `eski`: eldeki metin daha
   * yeni. `yeni`: mevzuat.gov.tr'de eldekinde olmayan değişiklik var. `ayni`: son değişiklikleri aynı.
   */
  neden: "yeni" | "ayni" | "eski" | "kisa" | "gunsuz" | "dogrulanamadi";
  gov: SonDegisiklik | null;
  bedesten: SonDegisiklik | null;
};

/** İki metinden okunacak olanı seçer. Kuşkuda eldeki metin kalır. `bugun`: `YYYY-AA-GG`. */
export function metinSec(ad: string, bedestenMetni: string, govMetni: string, bugun: string): MetinSecimi {
  const gov = sonDegisiklik(govMetni, bugun);
  const bedesten = sonDegisiklik(bedestenMetni, bugun);
  const kalan = (neden: MetinSecimi["neden"]): MetinSecimi => ({ secilen: "bedesten", neden, gov, bedesten });
  if (!ayniMevzuatMi(ad, govMetni)) return kalan("dogrulanamadi");
  if (gov === null && bedesten !== null) return kalan("gunsuz");
  if (gov !== null && bedesten !== null && gov.tarih < bedesten.tarih) return kalan("eski");
  if (govMetni.length < bedestenMetni.length * EN_AZ_ORAN) return kalan("kisa");
  return { secilen: "mevzuat_gov", neden: (gov?.tarih ?? "") > (bedesten?.tarih ?? "") ? "yeni" : "ayni", gov, bedesten };
}
