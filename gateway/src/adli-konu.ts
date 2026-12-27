// Kanunun adıyla birlikte yazılan konu: `TBK kira bedelinin tespiti`, `İş Kanununa göre kıdem tazminatı`, `4857 kıdem tazminatı`, `kira tespiti (TBK)`. `mevzuat_ara` kanunu numarasıyla ya da adıyla, konuyu arşivin madde
// aramasında arar (`araclar/mevzuat.ts`). Saf modül.
//
// Yalnız TEK kanun ve bir konu okunur, kuşkuda `null` döner ve arama bugünkü yolundan gider: iki kanun, kalkmış kanun (`eski Borçlar Kanunu`), çok anlamlı kısaltma (`BK`), yanında yalnız madde ya da genel söz olan kanun
// (`TBK 344`, `KVKK metni`) ve adında kanun geçen başka belge (`Vergi Usul Kanunu Genel Tebliği`). Ayrı sözlük yoktur: adlar, kısaltmalar ve numaralar `kanun-adlari.ts`tendir. Tabloda olmayan kanunun adı `… Kanunu`
// (`… Hakkında Kanun`) diye bitişinden okunur; nerede başladığını ifadenin başı, ayraç ya da büyük harf söyler, söylemiyorsa okunmaz.

import { KANUN_ADLARI, ONCEKI_KANUNLAR, ORTAK_KISALTMALAR, type KanunAdi } from "./kanun-adlari";
import { adOku, aranmayanNumaralar, islecli, kanunNosuOlabilir, numarasiylaKanun } from "./mevzuat-adi";
import { KAYNAKTA_ORTAK_NOLAR } from "./ortak-numarali-kanunlar";
import { katla } from "./tr-uri";

/**
 * İfadenin andığı kanun ve kalan konu. `no`: tablodan ya da ifadeden kesin biliniyorsa; `ad`: tablodaki ya da ifadedeki adı, numara bilinmiyorsa kaynakta aranacak ad. Madde de yazılmışsa konunun başındadır (`madde 344 …`).
 * `obur`: kanun yalnız kısaltmasıyla anılmış ve kısaltma yürürlükteki başka adlı bir kanunu da gösteriyor (`TMK`: 4721 ve 3713 Terörle Mücadele Kanunu). `no` tablodakidir; hangisinin arandığını konu söyler.
 * `adOlabilir`: ifade başka bir belgenin adının parçası da olabilir (`Türk Medeni Kanunu Hükümlerine Göre Kurulan Vakıfların Tescil ve İlanı`); kaynakta önce bütünü ad olarak denenir.
 * `yalinNo`: `no`, tabloda olmayan tam adın yanında yalın yazılmış (`Emlak Vergisi Kanunu 1319`); `ad`ın numarası olduğu bilinmiyor (`İş Mahkemeleri Kanunu 1475`), belgesinin adı söyler.
 */
export type AdliKonu = { no: string | null; ad: string | null; konu: string; obur?: OburKanun; adOlabilir?: true; yalinNo?: true };
export type OburKanun = { no: string; kisaltma: string };

/** `s`: Türkçe karaktersiz, küçük harf, kesme eki atılmış; `bit`: ekiyle birlikte bittiği yer. */
type Soz = { s: string; ham: string; bas: number; bit: number };
const KESME = "['’‘‛`´ʼ′＇]";
const SOZ = new RegExp(String.raw`([\p{L}\p{Nd}]+)(?:${KESME}\p{L}+)?`, "gu");
const sozcukle = (metin: string): Soz[] => [...metin.matchAll(SOZ)].map((m) => ({ s: katla(m[1]!), ham: m[1]!, bas: m.index, bit: m.index + m[0].length }));

// --- tablo -------------------------------------------------------------------------------------------------------------------------

const TABLODAKI_ADLAR = KANUN_ADLARI.flatMap((girdi) => [girdi.ad, ...(girdi.digerAdlar ?? [])].map((ad) => ({ sozler: sozcukle(ad).map((x) => x.s), girdi }))).sort((a, b) => b.sozler.length - a.sozler.length);
const KISALTMALAR: ReadonlyMap<string, KanunAdi> = new Map(KANUN_ADLARI.flatMap((girdi) => girdi.kisaltmalar.map((k) => [sozcukle(k).map((x) => x.s).join(" "), girdi] as const)));
/** Birden çok kanunun kısaltması (`SPK`). */
const ORTAKLAR: ReadonlyMap<string, readonly { no: string | null; ad: string }[]> = new Map([...ORTAK_KISALTMALAR].map(([k, kanunlar]) => [katla(k), kanunlar]));
/** Tablodaki `digerNolar`ın yürürlükte olmayanları: önceki kanunlar ve 5718'in kaldırdığı 2675 (m. 64). */
const ESKI_NOLAR: ReadonlySet<string> = new Set([...[...ONCEKI_KANUNLAR.values()].map((k) => k.no), "2675"]);
/** Yazılı numaranın adı. Aynı kısaltmayı taşıyan başka adlı kanunun (3713 ~ TMK) adı tablodan söylenmez. */
const numaraninAdi = (no: string): string | null => (KANUN_ADLARI.find((g) => g.no === no) ?? [...ONCEKI_KANUNLAR.values(), ...[...ORTAK_KISALTMALAR.values()].flat()].find((k) => k.no === no))?.ad ?? null;

// --- sözcükler (`katla` yazımıyla) ---------------------------------------------------------------------------------------------------

/** Yalın `kanun`: ancak `N sayılı`nın ya da `hakkında`nın ardında addır; `kanun yolu`, `lehe kanun`, `kanuna karşı hile` konunun sözüdür. */
const YALIN_KANUN = /^(?:kanun(?:un|a|da|dan|la)?|yasa(?:nin|ya|yi|da|dan|yla)?)$/;
const IYELIKLI_KANUN = /^(?:kanunu(?:n[au]|nda|ndan|nun|yla)?|yasasi(?:n[ai]|nda|ndan|nin|yla)?)$/;
const ANAYASA = /^anayasa(?:si)?(?:n?a|ya|yi|ni|n?da|n?dan|nin|yla)?$/;
/** Anayasa'nın kendisini değil kurumu, dalı ya da aykırılığı anlatan ardındaki söz. */
/** `1982 Anayasası`, `Türk Anayasası`. `Anayasası`nın önünde başka bir söz varsa başka bir anayasadır: `Alman Anayasası`, `1961 Anayasası`. */
const ANAYASANIN_ONU = /^(?:1982|tc|turk|turkiye)$/;
const ANAYASADAN_SONRA = /^(?:mahkeme|hukuk|degisi|yargi|sikayet|komisyon|aykiri|taslag|taslak)/;
/** Bunlardan ibaret bir şey kanunu ayırt etmez: `bu kanunu`, `özel kanunu`. */
const AYIRT_ETMEYEN = /^(?:bu|su|o|ayni|anilan|diger|bazi|ilgili|hangi|her|bir|ozel|genel|yabanci|torba|yeni|eski|soz|konusu|ve|ile|hakkinda|dair|iliskin)$/;
const ADIN_BAGI = /^(?:ve|ile|veya|hakkinda|dair|iliskin)$/;
const KALKMIS = /^(?:eski|mulga|onceki|kalkan|kalkmis|kaldirilan|kaldirilmis)$/;
/** Kanunun önünde, konuya girmeyen gönderme sözleri. */
const BELIRTEC = ["soz konusu", "sozu edilen", "adi gecen", "yeni", "mevcut", "yururlukteki", "anilan", "mezkur", "isbu", "ilgili"].map((x) => x.split(" "));
/** Kanunla konuyu bağlayan söz: `İş Kanununa göre`, `KVKK kapsamında`. */
const BAG = /^(?:gore|uyarinca|geregi(?:nce)?|kapsaminda(?:ki)?|cercevesinde(?:ki)?|bakimindan|acisindan|yonunden|dogrultusunda|anlaminda|hakkinda|iliskin|hukumleri(?:ne|nce)?|hukmu(?:ne|nce)?)$/;
/** Konu sayılmayan genel söz; tümü bunlardansa aranan kanunun kendisidir, sondakiler konudan düşer. */
const GENEL_SOZ = /^(?:hukum(?:ler(?:i(?:ne|nin)?)?)?|hukmu|met(?:in|ni)|tam|guncel|hali|son|madde(?:ler)?(?:i|si|sine|sinin|ine|inin)?|ilgili|iliskin|ile|dair|hakkinda|icin|nedir|ne|pdf|oku|indir|ozeti?|genel|uyarinca|geregince|gore)$/;
const ATIF_SOZU = /^(?:[0-9]{1,4}[a-z]?|[a-z]|m|md|mad|madde[a-z]*|ek|gecici|muk|mukerrer|fikra[a-z]*|ben[dt][a-z]*|cumle[a-z]*|[iu]?nc[iu]|[ivx]{2,4}|son|vd|ve|veya|ile|ila)$/;
/** Konuda geçen `kanun` ikinci bir kanunu anlatır (`… Bildiren Kanun`, `Hakkındaki Kanuna Ek`); ardında ya da önünde bunlar varsa konunun sözüdür: `kanun yararına bozma`, `kanuna aykırı delil`, `lehe kanun`. */
const KANUN_SOZU = /^(?:kanun(?:$|u|a$|da|la$|lar)|yasa(?:$|si|y[ai]$|da|nin$|lar))/; // `kanuni`, `yasal`, `yasak` değil
const KANUNLA_KONU = /^(?:yol|yarar|hukm[ue]|hukum|koyucu|karsi|aykiri|ihtilaf|catisma|onunde|bosluk)/;
const KONUDA_KANUN = /^(?:lehe|aleyhe|sonraki|uygulanacak|emredici|yabanci)$/;
/** Kanunu değiştiren ya da yürürlüğünü düzenleyen başka kanunun adı: `Türk Borçlar Kanununun Yürürlüğü ve Uygulama Şekli`, `… Kanununda Değişiklik Yapılması`. */
const DEGISTIREN = /^(?:yururlukten )?kaldiril|(?:^| )(?:yururlu(?:k|gu) ve uygulama|degisik(?:lik)? (?:lik )?yapil|(?:madde|fikra|bent|cumle|ibare) (?:eklen|ilave)|(?:madde|hukum|hukm)[a-z]* (?:degistiril|yururlukten|kaldiril))/;
/** `N sayılı Kanun`u anan, türü yazılmamış başka bir kanunun adı böyle biter: `… İstisna Edilmesine`; anılan kanun tarihiyle yazılmışsa `… Devri Hakkında`, `… Muaddil` diye de. */
const BASKA_AD = /(?:m[ae]sin[ae]|tesmiline)$/;
/** Tamlayan ya da yönelme eki almış `Kanun`: `Kanununun`, `Kanuna`, `Kanunu'na`. Ardından bir belgenin adı sürebilir. */
const EKLI_KANUN = new RegExp(`^(?:kanunu?|yasa(?:si)?)${KESME}?(?:[ny]?[iu]n|[ny]?[ae])$`, "u");
/** Ekli kanun adının ardında bunlar varsa ifade, türü yazılmamış başka bir belgenin adıdır: `Türk Ticaret Kanununun yürürlüğü` (6103), `Tebligat Kanununun Uygulanmasına Dair`, `İş Kanununa İlişkin Fazla Çalışma …`. */
const EKLININ_ARDI = /^(?:yururlu(?:k|gu)(?! (?:tarih|gir))|uygulan(?:ma|i)si|tatbik|(?:iliskin|dair)(?: |$))|(?:^| )(?:esas(?:lar)? ve usul|usul ve esas|hukumlerinin uygulanma)/;
/** Bu kadar sözcüklü konu, kanunun ekli adıyla başlayan bir belge adı da olabilir. */
const UZUN_KONU = 4;
const TARIHLI_BASKA_AD = /^(?:hakkinda|dair|iliskin|mutedair|muaddil|buyuran|bildiren|.*[iu]n[ae])$/;
/** Kanundan başka türde belge. `tebliğ` ve `karar` sıradan sözcük de olur: `usulsüz tebliğ`, `tutuklama kararı`. */
const OBUR_TUR = /^(?:kararname|yonetmeli[kg]|tuzu[kg]|nizamname|yonerge|genelge|khk$|cbk$|esaslar$)/;
/** Sayıyı miktar yapan birim, yalın ya da çekimli: `2 hafta`, `15 günlük`, `3 yılda`. Birime benzeyen söz (`aydınlatma`, `yasak`, `senet`) girmez. */
const BIRIM =
  /^(?:(?:gun|ay|yil|hafta|saat|dakika|sene)(?:l[iu](?:k|g[iu]n?)|[dt][ae](?:n|ki)?|y?[ae]|n?[iu]n|y?[iu])?|yas(?:in[a-z]*|lik)?|tl|try|lira[a-z]*|euro[a-z]*|avro[a-z]*|dolar[a-z]*|bin|milyon[a-z]*|milyar[a-z]*|metre[a-z]*|km|kg|ton|adet[a-z]*|kez|defa|taksit(?:te)?|puan(?:a|i|lik)?)$/;
/** Sayılan şey yalnız sonda ya da ardında miktarı süren bir sözle birimdir: `30 işçi`, `30 işçi çalıştıran`, `3 kat artırım`; `KMK 19 kat malikleri`, `TMK 24 kişilik hakkı` konudur. */
const SAYILAN = /^(?:isci|kisi|ortak|uye|abone|nufus|kat)(?:[dt][ae]n|li)?$|^kisilik$/;
const SAYILANIN_ARDI = /^(?:$|calistir|calisan|istihdam|olma|olan|sart|sinir|gerek|fazla|az$|uzeri|alti$|bulun|artir|bina|olarak|kadar|basina|yeter|toplanti|is ?yeri|sirket)/;
/** Birimle başlayan konu: `İş Kanunu 53 yıllık izin`, `46 hafta tatili`, `63 haftalık çalışma süresi`. */
const BIRIMLI_KONU = /^(?:yillik (?:ucretli )?izin|hafta tatil|(?:hafta|gun)l[iu]k calis)/;
/** `sozler`in `i`. sözü önündeki sayıyı miktar yapıyor mu? */
function birimMi(sozler: readonly Soz[], i: number): boolean {
  const [s = "", sonra = "", ucuncu = ""] = sozler.slice(i, i + 3).map((x) => x.s);
  return !BIRIMLI_KONU.test(`${s} ${sonra} ${ucuncu}`) && (BIRIM.test(s) || (SAYILAN.test(s) && SAYILANIN_ARDI.test(sonra)));
}
/** Tablodaki numaranın ardında bunlar varsa kanun değil miktardır (`213 gün`, `4857 TL`); `4857 hafta tatili` ve `657 yıllık izin` konudur. */
const MIKTAR = /^(?:tl|try|lira[a-z]*|euro|avro|dolar[a-z]*|metre[a-z]*|km|kg|adet|kisi|abone)$/;
const SURE = /^(?:gun|ay|yil|saat|dakika|sene|yas)$/;

/** Kanun numarası olamayacak yalın sayı: yıl. */
const yilMi = (no: string): boolean => Number(no) >= 1900 && Number(no) <= 2100;

// --- kanunun anılışı ------------------------------------------------------------------------------------------------------------------

/** `ilk`–`son`: sözcük sırası. `nolar`: anılışın gösterebileceği kanunlar; `null` her kanun (adı tabloda yok). `obur`: `AdliKonu.obur`; ad ya da numarayla birleşen kısaltmada yoktur. */
type Anilis = { ilk: number; son: number; no: string | null; ad: string | null; nolar: readonly (string | null)[] | null; obur?: OburKanun | undefined };
const tablodan = (ilk: number, son: number, girdi: KanunAdi): Anilis => ({ ilk, son, no: girdi.no, ad: girdi.ad, nolar: [girdi.no, ...(girdi.digerNolar ?? [])] });

const SAYILI = /^(?:sayili|numarali|nolu|no)$/;
/** `657 sayılı Kanun 1 sayılı cetvel`: ikincisi mevzuat değildir. */
const EK_BELGE = /^(?:cetvel|liste|tarife|tablo|form|ornek)/;
const TARIH = /(?:[0-9]{1,2}[./-][0-9]{1,2}[./-])?(?:[0-9]{1,2}\s+\p{L}+\s+)?[0-9]{4}\s+(?:tar[iİ]h(?:l[iİ])?|gün(?:lü)?)(?:\s+ve|\s*,)?\s*$/iu;
/** `Kanun No: 5237`, `Kanun Numarası: 5237`: başlık yazımı. */
const BASLIK = /(?<!\p{L})(?:kanun|yasa)\s*(?:no|numaras[ıi])(?!\p{L})/iu;

class Okuyucu {
  readonly sozler: readonly Soz[];
  /** Ne olduğu okunamayan bir mevzuat da anılıyor: ifade tek kanun değildir. */
  belirsiz = false;

  constructor(readonly metin: string) {
    this.sozler = sozcukle(metin);
  }

  private arasi = (i: number): string => this.metin.slice(this.sozler[i]!.bit, this.sozler[i + 1]?.bas); // `i` ile sonraki sözcük arası
  private kanun = (i: number): boolean => i >= 0 && i < this.sozler.length && (YALIN_KANUN.test(this.sozler[i]!.s) || IYELIKLI_KANUN.test(this.sozler[i]!.s)) && this.sozler[i + 1]?.s !== "hukmunde"; // `Kanun Hükmünde Kararname` kanun değildir
  /** Adın son sözcüğü: `… Kanunu`, `… Hakkında Kanun`. */
  private adBiter = (i: number): boolean => this.kanun(i) && (IYELIKLI_KANUN.test(this.sozler[i]!.s) || /^(?:hakkinda|dair|iliskin|medeni)$/.test(this.sozler[i - 1]?.s ?? ""));

  /** Son sözcüğü `son` olan tablodaki ad; en uzunu. `Deniz İş Kanunu` ile `Basın İş Kanunu` İş Kanunu değildir. */
  private tablodakiAd(son: number): Anilis | null {
    const { s } = this.sozler[son]!;
    const anayasa = ANAYASA.test(s);
    if (!anayasa && !this.kanun(son)) return null;
    if (anayasa && ANAYASADAN_SONRA.test(this.sozler[son + 1]?.s ?? "")) return null;
    const bulunan = TABLODAKI_ADLAR.find(({ sozler: ad }) => ANAYASA.test(ad.at(-1)!) === anayasa && ad.length <= son + 1 && ad.slice(0, -1).every((x, i) => x === this.sozler[son - ad.length + 1 + i]!.s));
    if (bulunan === undefined) return null;
    const ilk = son - bulunan.sozler.length + 1;
    const once = this.sozler[ilk - 1]?.s ?? "";
    if (anayasa && ilk === son && once !== "") {
      if (ANAYASANIN_ONU.test(once)) return tablodan(ilk - 1, son, bulunan.girdi);
      if (yilMi(once) || s.startsWith("anayasasi")) return this.okunamadi();
    }
    return bulunan.girdi.no === "4857" && /^(?:deniz|basin)$/.test(this.sozler[ilk - 1]?.s ?? "") ? null : tablodan(ilk, son, bulunan.girdi);
  }

  /** Tabloda olmayan `… Kanunu`; `en`: adın başlayabileceği ilk sözcük. Başı belirlenemiyorsa `null`. */
  private bilinmeyenAd(en: number, son: number): Anilis | null {
    const { sozler, metin } = this;
    if (sozler[son + 1]?.s.startsWith("medenisi")) return null; // `Türk Kanunu Medenisi`
    let ilk = en;
    const oncesi = metin.slice(sozler[en]!.bas, sozler[son]!.bas);
    const ayrac = oncesi.lastIndexOf("(");
    const birlesik = (i: number): number => (i > en && /^[^\s()]+$/u.test(this.arasi(i - 1)) ? birlesik(i - 1) : i); // `Yap-işlet`, `Elektrik,tramvay` tek sözcüktür
    const buyukle = (i: number): boolean => i >= en && /^\p{Lu}/u.test(sozler[birlesik(i)]!.ham);
    let i = son - 1;
    while (i > en && ADIN_BAGI.test(sozler[i]!.s)) i--; // `Yapı Denetimi hakkında Kanun`
    if (ayrac > oncesi.lastIndexOf(")")) ilk = sozler.findIndex((x) => x.bas > sozler[en]!.bas + ayrac);
    else if (/\p{Ll}/u.test(metin) && buyukle(i)) {
      while (i > en && (buyukle(i - 1) || ADIN_BAGI.test(sozler[i - 1]!.s))) i--;
      ilk = birlesik(i);
      const sayi = sozler[ilk - 1]?.s ?? "";
      if (/^[0-9]/.test(sayi) && (buyukle(ilk - 2) || !/^[0-9]{4}$/.test(sayi) || yilMi(sayi))) return null; // `Expo 2016 Antalya Kanunu`, `4 İl ve 5 İlçe Kurulması Hakkında Kanun`: ad sayıdan önce başlıyor
    } else if (son === sozler.length - 1) return null; // `sendikal tazminat sendikalar kanunu`
    while (ilk < son && ADIN_BAGI.test(sozler[ilk]!.s)) ilk++; // ad bağlaçla başlamaz
    if (sozler.slice(ilk, son).some((x) => KANUN_SOZU.test(x.s))) return null; // `Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun`, `… İlgili Kanun ile Askeri Ceza Kanunu`
    if (sozler[ilk]?.s === "deniz" || sozler[ilk]?.s === "basin" || sozler.slice(ilk, son).some((x) => x.s.length > 1 && !AYIRT_ETMEYEN.test(x.s) && !/^[0-9]/.test(x.s))) return { ilk, son, no: null, ad: this.resmiAd(ilk, son), nolar: null };
    return null;
  }

  /** Hâl eki atılmış, `Yasası` yerine `Kanunu` yazılmış ad. */
  private resmiAd(ilk: number, son: number): string {
    const { ham, s } = this.sozler[son]!;
    const yalin = YALIN_KANUN.test(s) ? "kanun" : "kanunu";
    const yazim = ham === ham.toLocaleUpperCase("tr") ? yalin.toUpperCase() : /^\p{Lu}/u.test(ham) ? `K${yalin.slice(1)}` : yalin;
    return `${this.metin.slice(this.sozler[ilk]!.bas, this.sozler[son]!.bas)}${yazim}`.replace(/\s+/gu, " ");
  }

  private kisaltma(i: number): Anilis | null {
    const { sozler } = this;
    const { s, ham } = sozler[i]!;
    if (s === "is" && sozler[i + 1]?.s === "k") return tablodan(i, i + 1, KISALTMALAR.get("is k")!);
    if (/^(?:deniz|basin)$/.test(s) && sozler[i + 1]?.s === "is" && sozler[i + 2]?.s === "k") return { ilk: i, son: i + 2, no: null, ad: `${ham} İş Kanunu`, nolar: null }; // `Deniz İş K.` 4857 değildir
    if (ham.length < 3 && !(/^\p{Lu}+$/u.test(ham) && /\p{Ll}/u.test(this.metin) && i === 0)) return null; // `3 ay`, `İKİ AY İÇİNDE`: `AY` Anayasa'dır, `ay` değil
    const girdi = KISALTMALAR.get(s);
    if (girdi !== undefined) {
      const no = girdi.no === null ? undefined : girdi.digerNolar?.find((x) => !ESKI_NOLAR.has(x));
      return { ...tablodan(i, IYELIKLI_KANUN.test(sozler[i + 1]?.s ?? "") ? i + 1 : i, girdi), obur: no === undefined ? undefined : { no, kisaltma: ham } }; // `TBK kanunu`
    }
    const ortak = ORTAKLAR.get(s);
    return ortak === undefined ? null : { ilk: i, son: i, no: null, ad: null, nolar: ortak.map((k) => k.no) };
  }

  /** `6098 sayılı Kanun`, `6331 sayılı İş Sağlığı ve Güvenliği Kanunu`, `6098 sayılı TBK`; önündeki tarih de anılışa girer. */
  private numarali(i: number): Anilis | null {
    const { sozler } = this;
    const no = sozler[i]!.s;
    if (!/^[0-9]{1,5}$/.test(no) || !SAYILI.test(sozler[i + 1]?.s ?? "") || EK_BELGE.test(sozler[i + 2]?.s ?? "")) return null;
    const kendi = (son: number, ad: string | null = numaraninAdi(no)): Anilis => ({ ilk: this.tarihliBas(i), son, no, ad, nolar: [no] });
    if (this.kanun(i + 2)) return kendi(i + 2);
    const son = /^(?:kanun|yasa)|^(?:ve|ile|veya)$/.test(sozler[i + 2]?.s ?? "") ? -1 : sozler.findIndex((_, j) => j > i + 2 && this.adBiter(j)); // `2613 ve 766 sayılı kanunlarla`
    const anayasa = [i + 2, i + 4].find((j) => ANAYASA.test(sozler[j]?.s ?? "")); // `2709 sayılı (Türkiye Cumhuriyeti) Anayasa(sı)`
    const adli = [i + 2 < sozler.length ? this.kisaltma(i + 2) : null, ...[son, anayasa ?? -1].map((j) => (j < 0 ? null : this.tablodakiAd(j)))].find((a) => a?.ilk === i + 2);
    if (adli) {
      if (adli.nolar?.includes(no)) return kendi(adli.son);
    } else if (son >= 0) {
      // Numarayı iki kanun taşıyorsa tablodaki ad ancak yazılan ad onun bir parçasıysa: `4760 sayılı Toprak Bayramı Kanunu` Özel Tüketim Vergisi Kanunu değildir.
      const [ad, yazilan] = [numaraninAdi(no), this.resmiAd(i + 2, son)];
      return kendi(son, ad !== null && (!KAYNAKTA_ORTAK_NOLAR.has(no) || adindan(no, ad, yazilan)) ? ad : yazilan);
    }
    this.belirsiz = true; // `9903 sayılı Karar`, `6098 sayılı Türk Ceza Kanunu`
    return null;
  }
  private tarihliBas(i: number): number {
    const tarih = TARIH.exec(this.metin.slice(0, this.sozler[i]!.bas));
    return tarih === null ? i : this.sozler.findIndex((x) => x.bas >= tarih.index);
  }

  /** İfadedeki bütün anılışlar, bitişik yazılmış aynı kanunlar (`Türk Borçlar Kanunu (TBK)`, `4857 İş Kanunu`) birleşmiş olarak. */
  anilislar(): Anilis[] {
    const { sozler } = this;
    const bulunan: Anilis[] = [];
    const adlar = sozler.map((_, i) => this.tablodakiAd(i)); // sonuna göre
    for (let i = 0; i < sozler.length; i++) {
      const bas = (bulunan.at(-1)?.son ?? -1) + 1;
      if (i < bas) continue;
      const a =
        this.numarali(i) ??
        adlar.find((x) => x?.ilk === i) ??
        this.kisaltma(i) ??
        (i > bas && this.adBiter(i) ? (this.bilinmeyenAd(bas, i) ?? this.okunamadi()) : null);
      if (a) bulunan.push(a);
    }
    return bulunan.reduce<Anilis[]>((l, a) => {
      const onceki = l.at(-1);
      const ara = onceki !== undefined && a.ilk === onceki.son + 1 ? this.arasi(onceki.son) : "ayrı";
      const ayni = onceki !== undefined && (onceki.nolar !== null && a.nolar !== null ? /^[\s(,/–-]*$/u : /^\s*[(,–-]\s*$/u).test(ara) ? this.ayniKanun(onceki, a) : null; // tabloda olmayan ad ancak ayraçla ya da virgülle aynı kanundur
      return ayni === null ? [...l, a] : [...l.slice(0, -1), ayni];
    }, []);
  }
  private okunamadi(): null {
    this.belirsiz = true;
    return null;
  }

  private ayniKanun(a: Anilis, b: Anilis): Anilis | null {
    const nolar = a.nolar === null ? b.nolar : b.nolar === null ? a.nolar : a.nolar.filter((no) => b.nolar!.includes(no));
    if (nolar === null || nolar.length === 0) return null;
    const no = nolar.length === 1 ? nolar[0]! : (a.no ?? b.no);
    return { ilk: a.ilk, son: b.son, no, ad: a.ad ?? b.ad, nolar };
  }
}

// --- madde ve konu ----------------------------------------------------------------------------------------------------------------------

/** Kanunun ardındaki tek madde: `344`, `m. 344/2`, `305/A`, `344. maddesine`. Sonraki sözcük başka bir maddeyse (`344 ve 345`) ya da sayı en uzun kanunun son maddesinden (TTK 1535) büyükse okunmaz. */
const MADDE = new RegExp(String.raw`^(?:\s*\)${KESME}\p{L}+)?[\s,:()]*((?:[mM]|[mM][dD]|[mM][aA][dD](?:[dD][eE])?)[\s.:]*)?([0-9]{1,4})(?:\s?/\s?([A-HJ-UYZÇĞÖŞÜ])(?![\p{L}\p{Nd}]))?(?:(?:\s?/\s?(?:[0-9]{1,3}|\p{L}|son|SON)|-\p{L})(?![\p{L}\p{Nd}]))*(?![\p{L}\p{Nd}/])(\.|${KESME}\p{L}+)?(?:\s*[ıiuüIİUÜ]?[nN][cC][ıiuüIİUÜ](?!\p{L}))?(\s*[mM][aA][dD][dD][eE]\p{L}*)?\s*\)?`, "u");
/** Numarası madde numarası olmayan bölüm: `2. kitap`, `1. kısım`, `2. fıkra`; `344 fıkra 2`de 344 maddedir. */
const KANUN_BOLUMU = /^(?:kitap|kitab|kisim|kism|bolum|ayirim|ayrim)|^fikra[a-z]*(?! [0-9])/;
function maddeOku(ardi: string): { madde: string | null; kalan: string } {
  const m = MADDE.exec(ardi);
  const kalan = m === null ? ardi : ardi.slice(m[0].length);
  if (m === null || Number(m[2]) > 1535 || /^\s*(?:ve|veya|ile|ila|[,–-])\s*[0-9]/u.test(katla(kalan))) return { madde: null, kalan: ardi };
  const sozler = sozcukle(kalan);
  const yazili = m[1] !== undefined || m[5] !== undefined; // `m.`, `maddesi`
  if (!yazili && ((m[4] === undefined && birimMi(sozler, 0)) || KANUN_BOLUMU.test(sozler.slice(0, 2).map((x) => x.s).join(" ")))) return { madde: null, kalan: ardi };
  return { madde: `madde ${m[2]}${m[3] === undefined ? "" : `/${m[3]}`}`, kalan };
}

const maddeli = (madde: string | null, konu: string): string => (madde === null ? konu : `${madde} ${konu}`);
/** Maddenin ardında yalnız sözcük, boşluk, `/` ve `-` kalıyor. İç içe yineleme yoktur: harfler birden çok yoldan bölünebilse süre her harfte katlanırdı. */
const SONDA_MADDE = /(?:(?<!\p{L})(?:m|md|mad|madde)[\s.:]*[0-9]{1,4}|\s[0-9]{1,4}\s?\/)(?:[\s/\p{L}\p{Nd}-]*[\p{L}\p{Nd}])?\s*$/iu;

/** Baştaki bağlar (`göre`, `kapsamında`, `ile ilgili`, `ve`) atılmış metin. */
function bagsiz(metin: string): string {
  const sozler = sozcukle(metin);
  let i = 0;
  while (i < sozler.length && (BAG.test(sozler[i]!.s) || (i === 0 && sozler[i]!.s === "ve") || (sozler[i]!.s === "ile" && sozler[i + 1]?.s === "ilgili") || (i > 0 && sozler[i]!.s === "ilgili" && sozler[i - 1]!.s === "ile"))) i++;
  return i === 0 ? metin : i === sozler.length ? "" : metin.slice(sozler[i]!.bas);
}

/** Konunun sözleri; konu değilse (yalnız genel söz ya da madde, başka tür belge) `null`. */
function konuOku(parcalar: readonly string[]): string | null {
  const metin = parcalar.map((p) => p.replace(/^[\s,;:.)\]–—-]+|[\s,;:([–—-]+$/gu, "")).filter((p) => p !== "").join(" ").replace(/\s+/gu, " ");
  const sozler = sozcukle(metin);
  let son = sozler.length;
  while (son > 0 && GENEL_SOZ.test(sozler[son - 1]!.s)) son--;
  const konu = sozler.slice(0, son);
  if (konu.every((x) => GENEL_SOZ.test(x.s) || ATIF_SOZU.test(x.s)) || DEGISTIREN.test(sozler.map((x) => x.s).join(" "))) return null;
  const obur = konu.some(({ s, ham }, i) => {
    const [once, sonra] = [konu[i - 1]?.s ?? "", konu[i + 1]?.s ?? ""];
    if (/^(?:sayili|tarihli|numarali)$/.test(s)) return !EK_BELGE.test(sonra);
    if (/^[0-9]{4}$/.test(s)) return kanunNosuOlabilir(s) && !yilMi(s) && !s.endsWith("00") && !birimMi(konu, i + 1); // `İş Kanunu 4447 işsizlik sigortası`: ikinci kanun; `3600 ek gösterge` değil
    if (KANUN_SOZU.test(s)) return !KANUNLA_KONU.test(sonra) && !KONUDA_KANUN.test(once);
    if (/^tebligi/.test(s)) return !/[iu]n$/.test(once); // `Genel Tebliği` belgedir, `kararın tebliği` değil
    if (s.length === 2 && KISALTMALAR.has(s) && (s !== "ay" || (ham === "AY" && /\p{Ll}/u.test(metin)))) return true; // `… ve BK hükümleri`
    return OBUR_TUR.test(s) || (ORTAKLAR.has(s) && /^\p{Lu}+$/u.test(ham)) || (/^(?:teblig|karar)/.test(s) && /^(?:hakkinda|dair|iliskin|cumhurbaskan.*|kurulu)$/.test(once));
  });
  return obur ? null : metin.slice(0, konu.at(-1)!.bit);
}

// --- yalın numara -------------------------------------------------------------------------------------------------------------------------

/** Sözlerin hepsi kanunun adından ya da onun kısaltması. */
function adindan(no: string, ad: string, sozler: string): boolean {
  const adi = sozcukle(ad).map((x) => x.s);
  return sozcukle(sozler).every(({ s }) => adi.includes(s) || kisaltmasi(no, s));
}
const kisaltmasi = (no: string, s: string): boolean => KISALTMALAR.get(s)?.no === no || (ORTAKLAR.get(s) ?? []).some((k) => k.no === no);

/** Konu kanunun adının kendisi mi: `4734 kamu ihale`, `5393 belediye`, `4734 kik`? Adın bir parçası konu da olur: `6356 toplu iş sözleşmesi`. */
export function kanununAdiMi(no: string, ad: string, konu: string): boolean {
  const sozler = sozcukle(konu).map((x) => x.s);
  const gerekli = sozcukle(ad).filter(({ s }) => s !== "turk" && !ADIN_BAGI.test(s) && !YALIN_KANUN.test(s) && !IYELIKLI_KANUN.test(s) && !kisaltmasi(no, s));
  return adindan(no, ad, konu) && (gerekli.every(({ s }) => sozler.includes(s)) || sozler.some((s) => kisaltmasi(no, s)));
}
/** Adın yanında bunlar varsa aranan, kanunun maddesi ya da onu değiştiren kanundur: `4734 kamu ihale 10`, `4734 ihale değişiklik`. */
const ADIN_EKI = /^(?:[0-9]+|madde|degisikli[kg].*)$/;

/** `4857 kıdem tazminatı`, `kıdem tazminatı 1475`. Yıl, miktar ve küçük sayı kanun numarası sayılmaz; tablodaki numara her zaman, başkası ancak başta ve dört haneliyse. */
function yalinNumara(metin: string, sozler: readonly Soz[]): AdliKonu | null {
  if (sozler.length < 2 || numarasiylaKanun(metin) !== undefined) return null; // `vergi usul 213`: konu değil, adın kendisi
  if (sozler.some((x) => x.s === "mulga")) return null; // `mülga 634`
  const tabloda = (no: string): boolean => numaraninAdi(no) !== null && !yilMi(no);
  const [bas, son, ikinci] = [sozler[0]!, sozler.at(-1)!, sozler[1]!.s];
  const baskaNo = (no: string): boolean => // `5000 abone`, `3500 işçi`
    Number(no) > 2100 && !no.endsWith("00") && kanunNosuOlabilir(no) && !birimMi(sozler, 1) && aranmayanNumaralar(metin, { ...adOku(metin), turSayisi: 0, numaralar: [] }, undefined).includes(no);
  if (/^[0-9]{3,4}$/.test(bas.s) && /^\s/u.test(metin.slice(bas.bit)) && !MIKTAR.test(ikinci) && !SURE.test(ikinci) && (tabloda(bas.s) || baskaNo(bas.s))) return konulu(bas.s, metin.slice(bas.bit));
  if (/^[0-9]{3,4}$/.test(son.s) && tabloda(son.s) && !ATIF_SOZU.test(sozler.at(-2)!.s) && !/^no$/.test(sozler.at(-2)!.s) && !KALKMIS.test(sozler.at(-2)!.s)) return konulu(son.s, metin.slice(0, son.bas));
  return null;
}
function konulu(no: string, metin: string): AdliKonu | null {
  const { madde, kalan } = maddeOku(metin);
  const konu = konuOku([bagsiz(kalan)]);
  if (konu === null || /^\p{Lu}{2,7}$/u.test(konu) || SONDA_MADDE.test(konu)) return null; // `7338 VİVK`, `4483 memurlar m. 5`: numara ile adın kendisi
  const ad = numaraninAdi(no);
  const eksiz = sozcukle(konu).filter((x) => !ADIN_EKI.test(x.s)).map((x) => x.ham).join(" ");
  if (eksiz === "" || (ad !== null && eksiz !== sozcukle(konu).map((x) => x.ham).join(" ") && adindan(no, ad, eksiz))) return null;
  return { no, ad, konu: maddeli(madde, konu) };
}

/** `TBK kira bedelinin tespiti` → { no: "6098", ad: "Türk Borçlar Kanunu", konu: "kira bedelinin tespiti" }; ifade tek kanun + konu değilse `null`. */
export function adliKonu(ifade: string): AdliKonu | null {
  const metin = ifade.normalize("NFC").replace(/(?<![\p{L}\p{Nd}])(?:\p{Lu}\.){2,}(?:\p{Lu}(?![\p{L}\p{Nd}]))?/gu, (k) => k.replaceAll(".", "")).trim(); // `T.B.K.`
  if (!/\p{L}/u.test(metin) || islecli(metin) || BASLIK.test(metin)) return null;
  const o = new Okuyucu(metin);
  const { sozler } = o;
  const anilislar = o.anilislar();
  if (o.belirsiz || anilislar.length > 1) return null;
  const a = anilislar[0];
  if (a === undefined) return yalinNumara(metin, sozler);

  let { ilk, son, no, ad, obur } = a;
  // Yanındaki yalın sayı kanunun numarasıysa anılışa girer (`4857 İş Kanunu`, `İş Kanunu 1475`); başka bir kanunun numarasıysa ifade çelişkilidir.
  const kendiNosu = (i: number): boolean => /^[0-9]{3,4}$/.test(sozler[i]?.s ?? "") && (a.nolar === null ? kanunNosuOlabilir(sozler[i]!.s) && !yilMi(sozler[i]!.s) : a.nolar.includes(sozler[i]!.s));
  if (kendiNosu(ilk - 1)) [no, obur] = [sozler[--ilk]!.s, undefined];
  else if (kendiNosu(son + 1) && (a.nolar !== null || (sozler[son + 1]!.s.length === 4 && !birimMi(sozler, son + 2)))) [no, obur] = [sozler[++son]!.s, undefined]; // tabloda olmayan kanunun ardındaki üç haneli sayı maddesi de olabilir
  else if (ilk === 1 && /^[0-9]{4}$/.test(sozler[0]!.s) && !yilMi(sozler[0]!.s)) return null; // `4857 TBK`
  const yalinNo = no !== null && a.no === null && a.nolar === null;
  if (no === null && a.nolar !== null) {
    if (ad === null || !KANUN_ADLARI.some((g) => g.ad === ad && g.no === null)) return null; // `SPK`
    if (sozler[ilk]!.ham.length < 3) return null; // `BK`, `MK`
  }
  const adinNosu = KANUN_ADLARI.find((g) => g.ad === ad)?.no; // tabloda olmayan ad ifadenin kendi yazdığıdır, kalır
  if (no !== null && a.nolar !== null && (ad === null || adinNosu !== undefined) && no !== adinNosu) ad = numaraninAdi(no) ?? (a.nolar.length === 1 ? ad : null);

  const onceki = (i: number): string => sozler[i]?.s ?? "";
  for (let b; (b = BELIRTEC.find((x) => x.every((s, i) => s === onceki(ilk - x.length + i)))) !== undefined; ) ilk -= b.length;
  const kalkmisMi = KALKMIS.test(onceki(ilk - 1)) || (/^(?:ve|ile|veya)$/.test(onceki(ilk - 1)) && KALKMIS.test(onceki(ilk - 2))); // `eski ve yeni Türk Ceza Kanunu`
  if (kalkmisMi || sozler.some((x) => x.s === "mulga") || sozler.slice(ilk, son + 1).some((x) => KALKMIS.test(x.s)) || (KALKMIS.test(onceki(son + 1)) && /\(\s*$/u.test(metin.slice(sozler[son]!.bit, sozler[son + 1]!.bas)))) return null;

  const sayili = sozler.slice(ilk, son).findIndex((x) => SAYILI.test(x.s)); // 1: `6098 sayılı`, 1'den büyük: `11/1/2011 tarihli ve 6098 sayılı`
  const [sonSoz, ondanOnce = ""] = [sozler.at(-1)!.s, sozler.at(-2)?.s];
  if (sayili > 0 && (BASKA_AD.test(/^(?:dair|iliskin|hakkinda)$/.test(sonSoz) ? ondanOnce : sonSoz) || (sayili > 1 && TARIHLI_BASKA_AD.test(sonSoz)))) return null;

  const ekli = EKLI_KANUN.test(katla(metin.slice(sozler[son]!.bas, sozler[son]!.bit)));
  if (ekli && EKLININ_ARDI.test(sozler.slice(son + 1).map((x) => x.s).join(" "))) return null;

  const ardi = metin.slice(sozler[son]!.bit);
  const { madde, kalan } = maddeOku(/^(?:kanun|yasa|anayasa|[0-9])/.test(sozler[son]!.s) ? ardi : ardi.replace(/^\./u, "")); // `İş K. 17`, `TBK. 344`: kısaltmanın noktası
  const konu = konuOku([metin.slice(0, sozler[ilk]!.bas), bagsiz(kalan)]);
  if (konu === null) return null;
  const sonraki = onceki(son + 1);
  const adOlabilir = madde === null && ((ekli && (!BAG.test(sonraki) || sozcukle(konu).length >= UZUN_KONU)) || (/^kanunu/.test(sozler[son]!.s) && /^hukumlerin/.test(sonraki)));
  return { no, ad, konu: maddeli(madde, konu), ...(obur === undefined ? {} : { obur }), ...(adOlabilir ? { adOlabilir } : {}), ...(yalinNo ? { yalinNo } : {}) };
}
