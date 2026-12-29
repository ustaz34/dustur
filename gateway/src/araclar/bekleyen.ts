// İleride yürürlüğe girecek değişiklik (tur 33): kaynak (Bedesten, mevzuat.gov.tr) onu o gün gelene dek metne İŞLEMEZ, maddeye yalnız dipnot düşer: «… 1/1/2027 tarihinde yürürlüğe girmek üzere … Söz konusu düzenleme,
// yürürlüğe girdiği tarihte Mevzuat Bilgi Sistemine işlenecek olup …». Ölçüt «işlenecek» sözüdür: «aynen kabul edilerek … yürürlüğe girmek üzere kanunlaşmıştır» diyen eski dipnotlar bekleyen değildir.
// Günü geçtiği hâlde dipnot hâlâ «işlenecek» diyorsa metin eskidir. Saf modüldür: saat çağırandan gelir, kanun adı, gün ve sayı yalnız metinden okunur.

import { takvimdeVarMi } from "../gun";
import { dipnotBlogu, type Dipnot } from "./dipnot";
import { kenarBasligi } from "./kenar-basligi";
import { maddeDizini, maddeNoCoz, maddeNoYaz, type MaddeBasligi } from "./madde-ayikla";
import { gunYaz } from "./metin-tarihi";

export interface Bekleyen {
  /** Dipnotun numarası. */
  no: number;
  /** En erken yürürlük günü; dipnottan okunamıyorsa `null`. */
  gun: string | null;
  /** Aynı olayın sonraki yürürlük günleri. */
  obur?: string[];
  /** Yürürlük cümlesinde okunamayan bir gün sözü de var (`gun` doluyken). */
  eksik?: true;
  /** `7574 sayılı Kanun m. 28`. */
  degistiren: string | null;
  /** Değişikliği yayımlayan Resmî Gazete. */
  rg: { gun: string; sayi: string } | null;
}
export type MaddeliBekleyen = Bekleyen & { madde: string | null };

/** `[iİ]`: cümle başında büyük yazılabilir. «işlenemeyen» bu kalıba uymaz. */
const ISLENECEK = /[iİ]şlenecek/u;
/** Yalnız ileriye dönük söz: «yürürlüğe giren», «girdiği», «girmiştir» geçmiştir. */
const ILERI_SOZ = /(?:yürürlüğe\s{1,3}gir(?:mek\s{1,3}üzere|ecek)|uygulanmak\s{1,3}üzere)/gu;
/** Bir dipnotta en çok bu kadar olay okunur. */
const AZAMI_OLAY = 50;
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
/** `1/1/2027`, `1.1.2027`, `1 Ocak 2027`; ardındaki «tarihinde» sözü de eşleşmeye girer. */
const GUN = new RegExp(`(?<![\\d./])(?:(\\d{1,2})([/.])(\\d{1,2})\\2(\\d{4})|(\\d{1,2})\\s{1,3}(${AYLAR.join("|")})\\s{1,3}(\\d{4}))(?![\\d/])(\\)?\\s{0,3}(?:tarihinde|tarihlerinde|tarihinden\\s{1,3}itibaren|tarihlerinden\\s{1,3}itibaren)(?!\\p{L}))?`, "gu");
/** İki günü birbirine bağlayan söz. */
const BAG = /^\s{0,3}(?:,|ve|ile)\s{1,3}$/u;
/** Okunan günler atıldıktan sonra kalan gün sözü. */
const OKUNAMAYAN = /tarih(?!li)|aybaşı|yılbaşı|(?:gün|ay|yıl|sene)\s{1,3}sonra/u;
const CUMLE_SONU = /(?<=[\p{Ll})”"’'])(?<!(?<!\p{L})(?:m|md|bkz|No|s))\.\s{1,3}(?=[\p{Lu}\d])/gu;
const DEGISTIREN = /(?<!\d)(\d{1,5}) sayılı (Kanun Hükmünde Kararname|Cumhurbaşkanlığı Kararnamesi|KHK|Kanun)[’']?\p{L}{0,12}(?:\s{1,3}(\d{1,4})\s{1,3}\p{L}{1,4}\s{1,3}maddesi)?/gu;
const RESMI_GAZETE = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4}) tarihli ve (\d{4,6})(?: (?:\d\. )?[Mm]ükerrer)? sayılı Resm[iî] Gazete/gu;
/** Tırnak içi değiştirilen ibaredir: oradaki gün ve kanun değişikliğin değildir. */
const TIRNAK_ICI = /“[^“”]*”|"[^"]*"/gu;

function gunOku(g: string, a: string, y: string): string | null {
  const gun = `${y}-${a.padStart(2, "0")}-${g.padStart(2, "0")}`;
  return takvimdeVarMi(gun) ? gun : null;
}

/**
 * Yürürlük cümlesinin günleri. «… tarihli» (ve ona «, / ve» ile bağlı) gün bir düzenlemenin günüdür. Resmî Gazete günü (`rg`) okunduysa ondan önceki gün yürürlük günü değildir (kabul günü, geçmiş yürürlük);
 * okunmadıysa yalnız ileriye dönük söze bağlı gün (ve ona bağlı gün sırası) sayılır. `ilk`: sayılan ilk günün yeri; `dustu`: cümlede gün vardı ama hiçbiri sayılmadı.
 */
function gunleriOku(cumle: string, rg: string | undefined): { gunler: string[]; eksik: boolean; ilk: number; dustu: boolean } {
  const gunler: string[] = [];
  let kalan = cumle;
  let ilk = cumle.length;
  let bozuk = false;
  let gunVar = false;
  let sonraki: { bas: number; tarihli: boolean; bagli: boolean } | undefined;
  // Sondan başa: bağ, ardındaki güne ya da cümlenin sonundaki söze bakılarak kurulur.
  for (const m of [...cumle.matchAll(GUN)].reverse()) {
    const bitis = m.index + m[0].length;
    const ara = cumle.slice(bitis, sonraki?.bas);
    const zincir = sonraki !== undefined && BAG.test(ara);
    const tarihli: boolean = /^\s{1,3}tarihli/u.test(cumle.slice(bitis, bitis + 12)) || (zincir && sonraki!.tarihli);
    const bagli: boolean = sonraki === undefined ? /^[\s)]{0,4}$/u.test(ara) : zincir && sonraki.bagli;
    sonraki = { bas: m.index, tarihli, bagli };
    if (tarihli) continue;
    gunVar = true;
    const gun = m[1] !== undefined ? gunOku(m[1], m[3]!, m[4]!) : gunOku(m[5]!, String(AYLAR.indexOf(m[6]!) + 1), m[7]!);
    if (rg === undefined && !bagli) continue;
    kalan = kalan.slice(0, m.index) + kalan.slice(bitis);
    if (gun === null) bozuk = true;
    else if (rg === undefined || gun >= rg) {
      gunler.push(gun);
      ilk = m.index;
    }
  }
  return { gunler, eksik: bozuk || OKUNAMAYAN.test(kalan), ilk, dustu: gunVar && gunler.length === 0 && !bozuk };
}

type Olay = { gunler: string[]; eksik: boolean; dustu?: boolean; degistiren: string | null; rg: Bekleyen["rg"] };

const degistirenYaz = (d: RegExpMatchArray | undefined): string | null => (d === undefined ? null : `${d[1]} sayılı ${d[2]}${d[3] === undefined ? "" : ` m. ${d[3]}`}`);

/**
 * Dipnotun anlattığı bekleyen değişiklikler; bekleyen yoksa boş. Gün, değiştiren ve Resmî Gazete aynı olaydan okunur: ileriye dönük her söz bir olaydır, cümlesi o sözden geriye cümle başına (ya da önceki söze)
 * kadardır. Resmî Gazete'si olayın ardından anılan, başka olayın almadığı ilk gazetedir (yoksa sonuncusu). Günlerinin hepsi düşen olay, başka olay varken işlenmiş eski bir değişikliktir.
 */
export function bekleyenleriOku({ no, metin }: Pick<Dipnot, "no" | "metin">): Bekleyen[] {
  if (!ISLENECEK.test(metin)) return [];
  const sade = metin.replace(TIRNAK_ICI, " ");
  const gazeteler = [...sade.matchAll(RESMI_GAZETE)].flatMap((m) => {
    const gun = gunOku(m[1]!, m[2]!, m[3]!);
    return gun === null ? [] : [{ yer: m.index, rg: { gun, sayi: m[4]! } }];
  });
  const cumleBaslari = [...sade.matchAll(CUMLE_SONU)].map((m) => m.index + m[0].length);
  const olaylar: Olay[] = [];
  let onceki = 0;
  let c = 0;
  let g = 0;
  let fazlasi = false;
  for (const soz of sade.matchAll(ILERI_SOZ)) {
    if (olaylar.length === AZAMI_OLAY) {
      fazlasi = true;
      break;
    }
    let bas = onceki;
    for (; c < cumleBaslari.length && cumleBaslari[c]! <= soz.index; c++) bas = Math.max(bas, cumleBaslari[c]!);
    onceki = soz.index + soz[0].length;
    const cumle = sade.slice(bas, soz.index);
    while (g < gazeteler.length && gazeteler[g]!.yer < soz.index) g++;
    const rg = (gazeteler[g++] ?? gazeteler.at(-1))?.rg ?? null;
    const { gunler, eksik, ilk, dustu } = gunleriOku(cumle, rg?.gun);
    const degistirenler = [...cumle.matchAll(DEGISTIREN)];
    olaylar.push({ gunler, eksik, dustu, degistiren: degistirenYaz(degistirenler.findLast((d) => d.index < ilk) ?? degistirenler.at(-1)), rg });
  }
  if (olaylar.length === 0) olaylar.push({ gunler: [], eksik: true, degistiren: degistirenYaz([...sade.matchAll(DEGISTIREN)][0]), rg: gazeteler.at(-1)?.rg ?? null });
  const yeniler = olaylar.filter((o) => !o.dustu);
  // Aynı kanunun aynı Resmî Gazete'deki cümleleri tek değişikliktir.
  const tekil = new Map<string, Olay>();
  for (const o of yeniler.length > 0 ? yeniler : olaylar) {
    const anahtar = JSON.stringify([o.degistiren, o.rg]);
    const var_ = tekil.get(anahtar);
    if (var_ === undefined) tekil.set(anahtar, { ...o });
    else {
      var_.gunler.push(...o.gunler);
      var_.eksik ||= o.eksik || o.gunler.length === 0;
    }
  }
  return [...tekil.values()].map(({ gunler, eksik, degistiren, rg }) => {
    const [gun, ...obur] = [...new Set(gunler)].sort();
    return { no, gun: gun ?? null, ...(obur.length > 0 ? { obur } : {}), ...((eksik && gun !== undefined) || fazlasi ? { eksik: true as const } : {}), degistiren, rg };
  });
}

/** Dipnotun ilk bekleyen değişikliği; yoksa `null`. */
export const bekleyenOku = (dipnot: Pick<Dipnot, "no" | "metin">): Bekleyen | null => bekleyenleriOku(dipnot)[0] ?? null;

/** Maddenin yanıttaki adı, not için: `madde 51`, `ek madde 7`. */
export function bekleyenMaddeAdi(ad: string): string {
  const no = maddeNoCoz(ad);
  return no === null ? `madde ${ad}` : [no.onek, "madde", maddeNoYaz({ ...no, onek: "" })].filter((x) => x !== "").join(" ");
}

/** İmin durduğu madde: imden önceki son başlık; im sonraki maddenin kenar başlığındaysa o madde. */
function iminMaddesi(govde: string, basliklar: readonly MaddeBasligi[], yer: number): MaddeBasligi | undefined {
  let i = basliklar.length - 1;
  while (i >= 0 && basliklar[i]!.ofset > yer) i--;
  const sonraki = basliklar[i + 1];
  if (sonraki !== undefined) {
    let bas = sonraki.ofset;
    for (let n = kenarBasligi(govde, basliklar, i + 1)?.split("\n").length ?? 0; n > 0 && bas > 0; n--) bas = govde.lastIndexOf("\n", bas - 2) + 1;
    if (yer >= bas && bas < sonraki.ofset) return sonraki;
  }
  return basliklar[i];
}

/** Mevzuatın tam metnindeki bekleyen değişikliklerin hepsi, maddesiyle (`ad`: başlığın yazılışı; maddesi bulunamayanda `null`). */
export function tamMetinBekleyenleri(metin: string, ad: (b: MaddeBasligi) => string): MaddeliBekleyen[] {
  if (!ISLENECEK.test(metin)) return [];
  const blok = dipnotBlogu(metin);
  const bekleyenler = blok.flatMap(bekleyenleriOku);
  if (bekleyenler.length === 0) return [];
  const govde = metin.slice(0, blok[0]!.bas);
  const { basliklar } = maddeDizini(govde);
  return bekleyenler.map((b) => {
    const yer = govde.indexOf(`[${b.no}]`);
    const baslik = yer < 0 ? undefined : iminMaddesi(govde, basliklar, yer);
    const madde = baslik === undefined ? null : ad(baslik);
    return { ...b, madde: madde === null ? null : madde.charAt(0).toLocaleLowerCase("tr") + madde.slice(1) };
  });
}

/** Sayılanların en çoğu; kalanı yalnız sayıyla yazılır. */
const AZAMI_NOT = 10;

/** Göreli günlü («yayımı tarihinden altı ay sonra») değişiklik, Resmî Gazete'den bu kadar yıl geçince bekleyen sayılmaz. */
const GORELI_GUN_YILI = 2;

/**
 * Söylenecekler. `bugun`: İstanbul günü; yürürlük günlerinden biri bugün ya da önceyse metin eskidir. `sonGecen`: metne işlenmemiş değişikliklerin en yeni günü (bayat kopya bununla anlaşılır).
 * `ihtiyat`: bugünkü söz kesin değil (bir günü geçmiş ya da okunamamış).
 */
export function bekleyenNotlari(liste: readonly MaddeliBekleyen[], bugun: string): { notlar: string[]; uyarilar: string[]; sonGecen: string | null; ihtiyat: boolean } {
  const gunleri = (b: Bekleyen): string[] => (b.gun === null ? [] : [b.gun, ...(b.obur ?? [])]);
  const gecti = (b: Bekleyen): boolean => b.gun !== null && b.gun <= bugun;
  /** Günü göreli olup 24 ayı geçen. */
  const eskimis = (b: Bekleyen): boolean => b.gun === null && b.rg !== null && `${Number(b.rg.gun.slice(0, 4)) + GORELI_GUN_YILI}${b.rg.gun.slice(4)}` <= bugun;
  const eski = (b: Bekleyen): boolean => gecti(b) || eskimis(b);
  const tekil = [...new Map(liste.map((b) => [JSON.stringify([b.madde, gunleri(b), b.eksik, b.degistiren, b.rg]), b])).values()];
  const sirali = [...tekil.filter(eski), ...tekil.filter((b) => !eski(b))];
  const notlar = sirali.slice(0, AZAMI_NOT).map((b) => {
    const nerede = b.madde ?? `dipnot [${b.no}], maddesi belirlenemedi`;
    const kim = b.degistiren ?? "dipnotta yazan düzenleme";
    const rg = b.rg === null ? "Resmî Gazete günü dipnottan okunamadı: dipnotu okuyun" : `Resmî Gazete ${gunYaz(b.rg.gun)}, sayı ${b.rg.sayi}: resmi_gazete_ara ile o güne bakın (tarih: ${b.rg.gun})`;
    const gunler = gunleri(b);
    const hangi = `${gunler.map(gunYaz).join(" ve ")} ${gunler.length > 1 ? "günlerinde" : "günü"}`;
    const eksik = b.eksik ? "günlerin hepsi okunamadı, dipnotu okuyun" : null;
    if (gecti(b)) {
      if (gunler.length === 1 && eksik === null) return `METİN ESKİ (${nerede}): ${kim} ile yapılan değişiklik ${hangi} yürürlüğe girdi ama bu metne işlenmemiş; buradaki söz o günden öncekidir. ${rg}`;
      return `METİN ESKİ (${nerede}): ${kim} ile yapılan değişikliğin yürürlük günü ${hangi}; günü geçen bölümü bu metne işlenmemiş. ${eksik === null ? "" : `${eksik}. `}${rg}`;
    }
    if (eskimis(b)) return `METİN ESKİ OLABİLİR (${nerede}): ${kim} ile yapılan değişikliğin yürürlük günü dipnottan okunamadı; Resmî Gazete'de yayımından bu yana ${GORELI_GUN_YILI * 12} ay geçti, yürürlüğe girmiş olabilir ama bu metne işlenmemiş. ${rg}`;
    if (b.gun === null) return `bekleyen değişiklik (${nerede}): ${kim} ile değişecek, yürürlük günü dipnottan okunamadı: yürürlüğe girip girmediği bilinmiyor. Değişikliğin metni bu metinde yok. ${rg}`;
    return `bekleyen değişiklik (${nerede}): ${kim} ile ${hangi} yürürlüğe girecek. Değişikliğin metni bu metinde yok; ${eksik === null ? "buradaki söz bugün yürürlükte olandır" : eksik}. ${rg}`;
  });
  if (sirali.length > AZAMI_NOT) notlar.push(`${sirali.length - AZAMI_NOT} bekleyen değişiklik daha var (dipnotlarda «işlenecek» diyenler): maddeyi tek tek isteyin`);
  return {
    notlar,
    uyarilar: [...(tekil.some(eski) ? ["metin_eski_olabilir"] : []), ...(tekil.some((b) => !eski(b) || gunleri(b).some((g) => g > bugun)) ? ["bekleyen_degisiklik"] : [])],
    ihtiyat: tekil.some((b) => eski(b) || b.gun === null || b.eksik === true),
    sonGecen: tekil.flatMap(gunleri).filter((g) => g <= bugun).sort().at(-1) ?? null,
  };
}
