// Okunan metnin soruyla ilgisi (plan Görev 8). Saf: ağ, depo ve saat yok; metin günlüğe yazılmaz.
//
// Neden: sıcak arşiv sözcükleri VEYA ile arar. «Türk Borçlar Kanunu 53» araması, TBK'yı hiç anmayan ama başka bir kanunun 53. maddesini anan kararı da getirir (ölçüldü: 20 sonucun 20'si). Bu kararlar sayılsaydı
// «metni okunan N karar» sözü yanlış olurdu. Canlı kaynak bütün sözcükleri zorunlu arar ama sayının hangi kanunun maddesi olduğuna o da bakmaz.
//
// Konunun sözcükleri uzun kararda birbirinden kopuk yerlerde de bulunur: «imar para cezası» araması imar planını, başka bir para alacağını ve hapis cezasını anan kurul kararını getirir. Canlıda gösterilen 58
// kararın 28'i konuyla ilgisizdi (ölçüm 2026-12-25); bu yüzden sözcükler bir arada aranır. Bu, yeni konularda ilgisizi azaltmadı (`KONU_PENCERESI`): süzgeçten geçen karar «konuyla ilgili» demek değildir.
//
// Elenen karar «ilgisizdir» demek değildir: istenen madde metinde kanunuyla birlikte okunamamış olabilir («anılan Kanunun 53. maddesi»), konu eş anlamlı sözle ya da sözcükleri dağınık yazılmış olabilir. Yürütücü kaç
// kararın elendiğini yanıtta yazar.

import { maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import { aramaIfadesi, ifadeTerimleri, tekSozcukYazimlari, TIRNAK } from "../arama-ifadesi";
import { ftsSorgusu, kokMetin, normalMetin, SORGU_DURAK_SOZCUKLERI } from "../arsiv/normal";
import { acilmaz, ARALIK } from "../arsiv/sayim/aralik";
import { atiflariAyiklaDetay } from "../atif-ayikla";
import { kararKanundanEskiMi } from "../dayanak/kanun-kabul-yili";
import { YURURLUK_GUNU } from "../dayanak/yururluk-gunu";
import { trBuyuk, trKucuk } from "../turkce";

// --- madde ------------------------------------------------------------------------------------------------------------

export type Madde = { kanun_no: string; madde: string };

/** Karşılaştırılacak yazım: kanun numarası baştaki sıfırsız, madde `atif-ayikla.ts`teki gibi (`geç. 6` → `geçici 6`). */
export function maddeYazimi({ kanun_no, madde }: Madde): Madde {
  const no = maddeNoCoz(madde);
  return { kanun_no: kanun_no.replace(/^0+(?=[0-9])/, ""), madde: no === null ? madde : maddeNoYaz(no) };
}

/** Karar, kanunun yürürlük gününden (bilinmiyorsa kabul yılından) eskiyse o adla eski kanunu anıyordur (`dayanak/durum.ts` ile aynı ölçüt). */
const kanundanEski = (kanun_no: string, tarih: string | null): boolean => tarih !== null && (kararKanundanEskiMi(kanun_no, tarih) === true || tarih < (YURURLUK_GUNU.get(kanun_no) ?? ""));

/** Kısa aralıklara, içinde kalan maddeleri de yazar: "49-56" → "49-53-56". Hangi kanunun maddesi olduğuna yine ayıklayıcı karar verir. Yazılacak yer yoksa `null`. `maddeler` sıralıdır. */
function araligaYaz(metin: string, maddeler: readonly number[]): string | null {
  let acik = "";
  let son = 0;
  for (const m of metin.matchAll(ARALIK)) {
    const ic = maddeler.filter((n) => Number(m[1]) < n && n < Number(m[4]));
    if (ic.length === 0 || acilmaz(metin, m)) continue;
    acik += `${metin.slice(son, m.index)}${[m[1], ...ic].join("-")}-`;
    son = m.index + m[0].length;
  }
  return son === 0 ? null : acik + metin.slice(son);
}

/**
 * Metin, istenen maddelerden en az birini KENDİ kanunuyla birlikte anıyor mu? «Aynı Kanun'un 53. maddesi» son anılan kanunundur; kısa aralığın («49-56. maddeleri») içindeki madde de anılmıştır. Atıf ayıklama
 * pahalıdır (100 bin karakterde ≈ 130 ms): madde numarası metinde geçmiyorsa ve bir aralığın içinde olamıyorsa başlamaz.
 */
export function maddeSuzgeci(maddeler: readonly Madde[]): (metin: string, karar_tarihi: string | null) => boolean {
  const istenen = maddeler.map(maddeYazimi).map((m) => ({ ...m, sayi: new RegExp(`(?<!\\d)${/\d+/.exec(m.madde)?.[0] ?? "\\d"}(?!\\d)`) }));
  const duzler = [...new Set(istenen.map((m) => Number(m.madde)).filter(Number.isInteger))].sort((a, b) => a - b); // «geçici 3» düz aralığın içinde değildir
  return (metin, karar_tarihi) => {
    const aranan = istenen.filter((m) => !kanundanEski(m.kanun_no, karar_tarihi));
    if (aranan.length === 0) return false;
    const anilir = (t: string): boolean => atiflariAyiklaDetay(t, false, true).atiflar.some((a) => a.tur === "kanun" && aranan.some((m) => m.kanun_no === a.no && m.madde === a.madde));
    if (aranan.some((m) => m.sayi.test(metin)) && anilir(metin)) return true;
    const acik = araligaYaz(metin, duzler);
    return acik !== null && anilir(acik);
  };
}

// --- konu -------------------------------------------------------------------------------------------------------------

/** Konunun bir sözcüğü: metinde köklerinden ya da biçimlerinden biri geçmelidir. */
type Sozcuk = { kokler: ReadonlySet<string>; bicimler: ReadonlySet<string>; basi: string };

/** Sözcüğün çekimleri arşiv aramasındaki kuraldan (`ftsSorgusu`) alınır: kökleyici `taahhüdü` ile `taahhüt`ü tek köke indirmez. */
function sozcukKur(sozcuk: string): Sozcuk {
  const ifade = ftsSorgusu(sozcuk).ifade ?? "";
  const sutundakiler = (sutun: "kok" | "normal"): Set<string> => new Set([...ifade.matchAll(new RegExp(`${sutun}:"([^"]+)"`, "g"))].map((m) => m[1]!));
  return { kokler: sutundakiler("kok"), bicimler: sutundakiler("normal"), basi: normalMetin(sozcuk).slice(0, 2) };
}

/** Metnin ve konunun ortak yazımı. Ardından sayı gelince `normalMetin`in çevirmediği «53. maddesinin 3. fıkrası» da burada `madde_53` olur; dizinin yazımı değişmez. */
const metinYazimi = (metin: string): string => normalMetin(tekSozcukYazimlari(metin)).replace(/(?<![^ ])([0-9]+) madde\p{L}+/gu, "madde_$1");
/** `madde_347` → `madde 347`: konudaki numara orada da bulunsun. */
const belirtecle = (metin: string): string[] => metinYazimi(metin).replaceAll("_", " ").split(" ");
/** `normalMetin` bu sözleri numaranın önüne alır. */
const ONE_ALINAN = new Set(["madde", "kanun"]);
const oneAlinan = (belirtecler: readonly string[], i: number): boolean => ONE_ALINAN.has(belirtecler[i]!) && /^[0-9]/.test(belirtecler[i + 1] ?? "");

const GONDERIM = /^(?:madde|kanun)_/;
/** En uzunu `6098 S. K.`, `49 uncu madde`. */
const GONDERIM_AZAMI_SOZCUK = 3;
/** Eksi ve artının `aramaIfadesi`ndeki yazımları. */
const EKSI = "\\-‐‑−﹣－";
const DISLANAN = new RegExp(`[${EKSI}][^\\s\\p{L}\\p{N}]*$`, "u");
/** İşaretli sözcüğün başı: `53. madde -62. madde` tek parça okunsaydı metin yazımı `53 madde_62` olur, eksi yiterdi. */
const ISARETLI = new RegExp(`(?<=\\s)(?=[^\\s\\p{L}\\p{N}]*[${EKSI}+＋﹢][^\\s\\p{L}\\p{N}]*[\\p{L}\\p{N}])`, "u");

/**
 * Konudaki madde ve kanun gönderimleri metindeki yazımıyla. Metin `normalMetin`den geçerken `6183 sayılı` `kanun 6183`, `352. maddesi` `madde 352` olur; konu yazıldığı gibi kalsaydı bu sözü aynen içeren karar elenirdi.
 * Neyin gönderim olduğuna metnin yazımı (`metinYazimi`) karar verir: burada ikinci bir kalıp yoktur.
 *
 * - Tırnak içinde metindeki sıra: `"352. madde"` → `"MADDE 352"`.
 * - Tırnaksızda numara: «sayılı», «m.» ve «md.» aranmaz (karar `HMK 353` de yazar), açık yazılmış «madde» aranır.
 * - Dışlanan gönderimde yalnız numara: `-352. madde` ardındaki «madde»yi aranan söze çevirmesin.
 *
 * Eklenen sözler büyük yazılır: `aramaIfadesi` tümü büyük konuda (`44. MADDE NOT ORTALAMASI`) `NOT`u sözcük, küçük harf görürse işleç sayar.
 */
function gonderimleriYaz(konu: string): string {
  const parcalar = konu.split(TIRNAK); // tek sıralılar tırnak içindedir; kapanmayan tırnak tırnak değildir
  return parcalar
    .map((parca, i) =>
      i % 2 === 1 && i < parcalar.length - 1
        ? parcadakiler(parca, true)
        : parca
            .split(ISARETLI)
            .map((p) => parcadakiler(p, false))
            .join(""),
    )
    .join('"');
}

/** Gönderimler soldan sağa, en kısa yazımlarıyla okunur: `53. madde 5237 sayılı` içinde «madde 5237» yoktur. */
function parcadakiler(parca: string, tirnakta: boolean): string {
  const sozler = parca.split(/(\s+)/u); // çift sıralılar sözcük, tek sıralılar boşluk
  const metindekiler = new Set(metinYazimi(parca).split(" "));
  /** Aralıktaki gönderimler; tırnaklı söz metinde yan yana durduğundan orada yalnız metnin de okuduğu gönderim sayılır (`"53. madde 1. fıkra"` → `53 madde_1 fıkra`). */
  const gonderimler = (a: number, b: number): string[] => metinYazimi(sozler.slice(a, b).join("")).split(" ").filter((s) => GONDERIM.test(s) && (!tirnakta || metindekiler.has(s)));
  let cikti = "";
  for (let i = 0; i < sozler.length; ) {
    let bit = i + 1;
    const azami = Math.min(sozler.length, i + 2 * GONDERIM_AZAMI_SOZCUK - 1);
    /** Gönderim baştaki sözcükle mi kuruluyor? `kira 53. madde` kurulmaz, `geçici 6. madde` kurulur. */
    const kurulur = (): boolean => gonderimler(i, bit).some((s) => !gonderimler(i + 2, bit).includes(s));
    while (bit <= azami && !kurulur()) bit += 2;
    if (bit > azami) {
      cikti += sozler.slice(i, i + 2).join("");
      i += 2;
      continue;
    }
    const ozgun = sozler.slice(i, bit).join("");
    const belirtecler = metinYazimi(ozgun).split(" ");
    const [, bas, son] = /^([^\p{L}\p{N}]*).*?([^\p{L}\p{N}]*)$/su.exec(ozgun)!;
    const yazim = tirnakta
      ? trBuyuk(belirtecler.join(" ").replaceAll("_", " "))
      : belirtecler.map((b) => b.replace(GONDERIM, "").replaceAll("_", "/")).join("/") + (!DISLANAN.test(bas!) && trKucuk(ozgun).includes("madde") ? " MADDE" : "");
    cikti += `${bas}${yazim}${son}${sozler[bit] ?? ""}`;
    i = bit + 1;
  }
  return cikti;
}

/**
 * Konunun aranan sözcükleri metinde bu kadar belirteçlik bir aralıkta birlikte geçmelidir: uzunca bir cümle. Etiketli 58 kararda (2026-12-25) 35 ile 83 arasındaki her değer aynı kararları tutar: ilgili 30'un 28'i,
 * ilgisiz 28'in 9'u.
 *
 * Bu sonuç GENELLENMEDİ: kural o kümeye bakılarak seçildi. Aynı gün, hiç görülmemiş 20 konunun canlı sınavında gösterilen 159 karardan örnek olarak okunan 56'sının 28'i ilgisizdi (%50; bir arada arama yokken
 * 58'de 28, %48). Yanıt bunu söyler (`metinler.ts`, `soylenemeyenCumleleri`).
 */
export const KONU_PENCERESI = 60;

/**
 * Konunun terimleri, metnin yazımıyla.
 * @throws GirdiHatasi aranan terim yoksa (`-352. maddesi`) ya da dışlama okunamıyorsa.
 */
export const konuTerimleri = (konu: string): { isaret: string; sozcukler: string[] }[] => ifadeTerimleri(aramaIfadesi(gonderimleriYaz(konu), { kip: "zorunlu", alan: "konu" }).ifade);

/** `tekSoz`: aranan tek sözcük ya da tek tırnaklı söz var. `konuKisa`: en çok iki söz aranıyor, kısaltılamaz. `konuTirnakli`: aranan sözlerden biri tırnaklı. */
export function konuBicimi(konu: string): { tekSoz: boolean; konuKisa: boolean; konuTirnakli: boolean } {
  const aranan = konuTerimleri(konu).filter((t) => t.isaret !== "-");
  return { tekSoz: aranan.length === 1, konuKisa: aranan.length < 3, konuTirnakli: konu.split(TIRNAK).length > 2 && aranan.some((t) => t.sozcukler.length > 1) };
}

/** Konunun sözcüklerini birbirine bağlayan sözler. Aranır ama ayırt etmez. */
const BAGLAYAN: ReadonlySet<string> = new Set("nedeniyle sebebiyle dolayı kaynaklanan doğan ilişkin hakkında".split(" "));
/** Bununla biten söz öbeği yarıdır: «imar para», «işçinin haklı», «anonim şirket», tamlayan ekli «iş sözleşmesinin» önerilmez. */
const YARIM_KALAN = /^(?:para|maddi|manevi|haksız|haklı|idari|fazla|yıllık|iş|genel|şirket|ziynet)$|[ıiuü]n$/u;

/** `atilan`: önerinin düşürdüğü sözcükler. Konunun hukuki sorununu onlar taşıyabilir («haksız fiil zamanaşımı»): öneriyle birlikte yazılır. */
export type KisaKonu = { konu: string; atilan: string[] };

/**
 * Uzun konunun ayırt eden ilk iki sözcüğü: ad öbeğinde ayırt eden söz baştadır («psikolojik taciz nedeniyle tazminat», «meslek hastalığı tazminatı»). Yalnız öneridir, arama yazılan konuyla yapılır. Konunun bütün
 * sözcükleri gerekçenin tek cümlesinde arandığı için uzun konu boş döner. Üçüncü canlı sınavda boş kalan beş Yargıtay konusu için yazılan 10 uydurma gerekçenin tam konuyla 3'ü, kısa sözle 7'si alıntı verdi (27 Aralık
 * 2026); canlıda ölçülmedi.
 * `null`: konu zaten kısa, tırnak ya da sayı taşıyor ya da söz öbeği yarıda kalıyor. Dışlanan söz öneride kalır.
 */
export function kisaKonu(konu: string): KisaKonu | null {
  const terimler = konuTerimleri(konu);
  const aranan = terimler.filter((t) => t.isaret !== "-");
  if (aranan.length < 3 || aranan.some((t) => t.sozcukler.length > 1 || /\p{N}/u.test(t.sozcukler[0]!))) return null;
  const [ilk, ikinci, ...atilan] = aranan.map((t) => t.sozcukler[0]!).filter((s) => !BAGLAYAN.has(trKucuk(s)));
  if (ikinci === undefined || YARIM_KALAN.test(trKucuk(ikinci))) return null;
  const dislanan = terimler.filter((t) => t.isaret === "-").map(({ sozcukler: l }) => (l.length > 1 ? `-"${l.join(" ")}"` : `-${l[0]}`));
  return { konu: [ilk, ikinci, ...dislanan].join(" "), atilan };
}

/** Konunun terimleri ve belirteçlerde nerede geçtikleri. */
function sozBulucu(konu: string): { aranir: boolean[]; baslayan: (belirtec: string) => readonly number[]; bitis: (t: number, belirtecler: readonly string[], i: number) => number; tekSozcuk: (t: number) => boolean } {
  const terimler = konuTerimleri(konu).map((t) => ({ aranir: t.isaret !== "-", sozcukler: t.sozcukler.map(sozcukKur) }));
  const kokler = new Map<string, string>(); // köklemek pahalıdır: her sözcük bir kez, o da baş harfleri tutuyorsa köklenir
  const kokle = (s: string): string => {
    let k = kokler.get(s);
    if (k === undefined) kokler.set(s, (k = kokMetin(s)));
    return k;
  };
  const uyar = (s: Sozcuk, belirtec: string | undefined): boolean => belirtec !== undefined && (s.bicimler.has(belirtec) || s.kokler.has(belirtec) || (belirtec.startsWith(s.basi) && s.kokler.has(kokle(belirtec))));
  const baslayanlar = new Map<string, readonly number[]>();
  return {
    aranir: terimler.map((t) => t.aranir),
    tekSozcuk: (t) => terimler[t]!.sozcukler.length === 1,
    /** Belirtecin ilk sözcüğü olabileceği terimlerin sıraları. */
    baslayan: (belirtec) => {
      let sira = baslayanlar.get(belirtec);
      if (sira === undefined) baslayanlar.set(belirtec, (sira = terimler.flatMap((t, i) => (uyar(t.sozcukler[0]!, belirtec) ? [i] : []))));
      return sira;
    },
    /** Terim `i`den başlayarak yan yana geçiyorsa ardındaki yer, geçmiyorsa -1. «TCK'nın 53. maddesi» `tck madde 53`, «53/1. maddesi» `53 madde 1` olmuştur: öne alınan sözcük sözü bölmez. */
    bitis: (t, belirtecler, i) => {
      let k = i;
      const gecer = terimler[t]!.sozcukler.every((s) => {
        if (k > i && !uyar(s, belirtecler[k]) && oneAlinan(belirtecler, k)) k++;
        return uyar(s, belirtecler[k++]);
      });
      return gecer ? k : -1;
    },
  };
}

/**
 * Metnin bir yerinde konunun aranan sözcüklerinin HEPSİ bir arada (`KONU_PENCERESI`) geçiyor ve metnin hiçbir yerinde dışlanan (`-`) geçmiyor mu? Tırnaklı söz yan yana aranır ve pencereye ilk sözcüğüyle girer; durak
 * sözcüğe bakılmaz. Tek sözcük ya da tek söz metnin her yerinde aranır. Metin bir kez taranır.
 * @throws GirdiHatasi konuda aranacak sözcük yoksa (`aramaIstegi` aynı hatayı daha önce verir).
 */
export function konuSuzgeci(konu: string): (metin: string) => boolean {
  const { aranir, baslayan, bitis } = sozBulucu(konu);
  const dislananVar = aranir.includes(false);
  return (metin) => {
    const belirtecler = belirtecle(metin);
    const sonYer = aranir.map((a) => (a ? -Infinity : Infinity)); // terimin son geçtiği yer; dışlanan pencereyi daraltmaz
    let birArada = false;
    for (let i = 0; i < belirtecler.length; i++) {
      for (const t of baslayan(belirtecler[i]!)) {
        if (bitis(t, belirtecler, i) < 0) continue;
        if (!aranir[t]) return false;
        sonYer[t] = i;
        birArada ||= i - Math.min(...sonYer) < KONU_PENCERESI;
      }
      if (birArada && !dislananVar) return true;
    }
    return birArada;
  };
}

const DURAK: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);

/**
 * Cümlede konunun aranan her sözcüğü, konuda ardından gelen ya da önündeki sözcükle o sırada yan yana geçiyor mu? Durak sözcük komşuluğu bozmaz («tapu iptali ve tescil»). Tırnaklı söz kendi başına yeter.
 *
 * Pencere (`KONU_PENCERESI`) bir kararı elemek için geniştir; konunun mahkemenin sözünde geçtiğini söylemek için değil. Açık sınavın 100 kararında (2026-12-26) yanlış etiketlerin çoğunda sözcükler aynı cümledeydi ama
 * ayrıktı: söz öbeği bölününce başka anlama gelir («hizmetin … tespit edildiği»). Uzun konuda öbekler cümlenin ayrı yerlerinde olabilir, sözcükler öbeklerinden ayrı olamaz.
 */
export function konuYanYana(konu: string): (cumle: string) => boolean {
  const { aranir, baslayan, bitis, tekSozcuk } = sozBulucu(konu);
  const arananlar = aranir.flatMap((a, t) => (a ? [t] : []));
  return (cumle) => {
    const belirtecler = belirtecle(cumle);
    const bagli = new Set<number>();
    for (let i = 0; i < belirtecler.length; i++) {
      for (const t of baslayan(belirtecler[i]!)) {
        let j = aranir[t] ? bitis(t, belirtecler, i) : -1;
        if (j < 0) continue;
        if (arananlar.length === 1 || !tekSozcuk(t)) bagli.add(t);
        const sonraki = arananlar[arananlar.indexOf(t) + 1];
        if (sonraki === undefined) continue;
        while (j < belirtecler.length && bitis(sonraki, belirtecler, j) < 0 && (DURAK.has(belirtecler[j]!) || oneAlinan(belirtecler, j))) j++;
        if (bitis(sonraki, belirtecler, j) >= 0) bagli.add(t).add(sonraki);
      }
    }
    return bagli.size === arananlar.length;
  };
}
