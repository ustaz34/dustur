// Madde metnindeki ve dipnotlarındaki değişiklik notları (tasarım 2026-12-23 §6.3): hangi gün, hangi kanunla, maddenin bütünü mü bir parçası mı değişmiş.
//
// Notun biçimi (yerel tohumun 35.386 kanun ve KHK maddesi, 23 Aralık 2026):
//   - `(Değişik: 1/2/2010-6000/1 md.)`, `(Ek fıkra:…)`, `(Son fıkra mülga: …)`, `(Yeniden düzenleme: …)`, `(Başlığı ile birlikte değişik: …)`. Gün, değiştiren kanunun KABUL günüdür.
//   - `(İptal: Anayasa Mahkemesinin 5/7/2018 tarihli ve E.: …, K.: … sayılı Kararı ile.)`: gün kararın günüdür.
//   - Bir ayraçta birden çok değişiklik olabilir: `(Ek: …; Mülga: …)`. KHK'yi sonradan onaylayan kanun da böyle yazılır (`Aynen kabul: …`); metni değiştirmez, not sayılmaz.
//   - `(26/9/2004 tarihli ve 5237 sayılı … ile ilgili olup yerine işlenmiştir.)` ve `(… md. ile gelen ek 3 üncü madde hükmü olup teselsül ettirilmiştir)` bu maddenin değişikliğini bildirmez.
//   - Madde metni hep kendi başlığıyla başlar; 238'inde ardından komşu maddenin metni de gelir (`Madde 95/A – …`), onun notları alınmaz.
//   - Dipnot değişikliği cümleyle anlatır: `20/7/2017 tarihli ve 7035 sayılı Kanunun 31 inci maddesiyle, … ibaresi … şeklinde değiştirilmiştir.`
//
// Bulunmayan not maddenin aynı kaldığını göstermez: tarihsiz not, ayraçsız not ve tanımı arşivde olmayan dipnot atlanır.
// Metin dış kaynaktan gelir: her nicelik sınırlıdır, süre uzunlukla doğrusaldır (testi var).

import { dipnotlariBul } from "../araclar/dipnot";
import { gunMu } from "../gun";
import type { DegisiklikKapsami, DegisiklikNotu, DegisiklikTuru } from "../tipler";
import { trKucuk } from "../turkce";

const AZAMI_METIN = 200;
/** Kapanışı bu kadar karakterde bulunmayan ayraç kapanmamış sayılır. */
const AZAMI_AYRAC = 1500;
/** Yazım hatası olan yıl (`17/8/1883`) not sayılmaz. */
export const ILK_YIL = 1923;
const SON_YIL = 2099;

// Kalıplar Türkçe küçültülmüş metinde aranır.
export const TIRELER = "\\-–—‒―−‐‑";
export const TIRE = `[${TIRELER}]`;
export const GUN = "(?<!\\d)(\\d{1,2})\\s?[./-]\\s?(\\d{1,2})\\s?[./-]\\s?(\\d{4})(?!\\d)";
export const TUR_SOZU = "yeniden düzenle|de[ğg]işi|değiştir|mülga|iptal|(?<!\\p{L})ek(?!\\p{L})";

/** Madde başlığı: satır başında `Madde 5 –`, `Ek Madde 5/A[12] –`, `Geçici Madde –`; satırda yalnız başlık da olabilir. `Madde 96 hükmü uyarınca` başlık değildir. */
const BOSLUK = "[^\\S\\n]";
const BASLIK = new RegExp(
  `^${BOSLUK}{0,9}(?:(?:ek|geçici|mükerrer|muvakkat)${BOSLUK}{1,5}){0,3}madde${BOSLUK}{0,5}(?:${TIRE}|\\d{1,4}(?:${BOSLUK}{0,3}/${BOSLUK}{0,3}\\p{L}{1,3})?(?:${BOSLUK}{1,3}il[aâ]${BOSLUK}{1,3}\\d{1,4})?(?:${BOSLUK}{0,3}\\[\\d{1,3}\\]){0,3}${BOSLUK}{0,5}(?:${TIRE}|[:.(]|$))`,
  "gmu",
);
/** Topluca başlığın ikinci numarası: `Madde 6 – 7 - (Mülga: …)`. */
const BASLIK_SONU = new RegExp(`\\s{0,3}(\\d{1,4})\\s{0,3}${TIRE}?\\s{0,3}(?=\\()`, "yu");
/** Not olabilecek ayracın başı: `(`, tür sözü, ardından iki nokta ya da gün. */
const NOT_BASI = new RegExp(`\\(\\s{0,5}[^():;]{0,60}?(?:${TUR_SOZU})[^():;\\d]{0,60}[:\\d]`, "yu");
const TUR = new RegExp(TUR_SOZU, "gu");
export const PARCA_SOZU = /fıkra|cümle|ben[td]|ibare|paragraf|satır|sütun|sıra(?!s)|tablo|cetvel|başlı[kğ](?!ı ile birlikte|ıyla birlikte)/u;
/** Dipnotta `bu hüküm` maddenin bütünü de olabilir: yalnız ayraçlı notun sözünde aranır. */
export const HUKUM_SOZU = /hüküm|hükmü/u;
const IKI_NOKTASIZ = new RegExp(`^\\s{0,5}(?:${TUR_SOZU})[^:\\d]{0,30}${GUN}(?!\\s{0,3}tarih)`, "u");
const RG = new RegExp(`^\\s{0,5}rg\\s{0,3}${TIRE}?`, "u");
const GOVDE_BASI = new RegExp(`^\\s{0,5}${GUN}(?!\\s{0,3}tarihin|\\s{0,3}tarihten)`, "u");
/** `Anayasa Mahkemesinin`, `Ana.Mah.nin`. */
const MAHKEME = /ana(?:yasa)?[\s.]{0,5}mah/u;
const ILK_GUN = new RegExp(GUN, "u");
/** Günün ardından gelen numara: `-7499/33 md.`, `-KHK-676/29`, ` – KHK/703/1`, ` tarihli ve 6592 sayılı Kanun`. Üçüncü grup madde ayracıdır: `RG-31/12/2024-32769` notunda yoktur, sayı gazetenindir. */
const NUMARA = new RegExp(`^\\s{0,3}(?:tarih(?:li)?\\s{1,3}ve|${TIRE}|/)?\\s{0,3}(khk)?\\s{0,3}(?:${TIRE}|[/.])?\\s{0,3}(\\d{1,5})(?!\\d)(?!\\s{1,3}sayılı\\s{1,3}(?!kanun(?!\\shük)))(\\s{0,3}/)?`, "u");

/** Notun hemen önündeki fıkra ya da bent imi: `(3)`, `a)`, `1.`, `1 –`, `A)`, `XIII-`. */
export const IM = new RegExp(`(?:^|[\\s\\])${TIRELER}])(?:\\(\\s?[\\p{L}\\d]{1,3}\\s?\\)|(?:\\p{L}{1,2}|\\d{1,3})\\s?\\)|(?:\\p{L}|\\d{1,3}|[ıivx]{1,5})\\s?(?:\\.|${TIRE}))\\s{0,5}$`, "u");
export const DIPNOT_IMI = /(?:\s{0,9}\[\d{1,3}\]){1,5}\s{0,9}$/u;
/** Başlık ile not arasında yalnız bunlar varsa not başlıktan hemen sonradır. */
const YALNIZ_IM = new RegExp(`^(?:\\s|\\[\\d{1,3}\\]|${TIRE}|[.:])*$`, "u");
const YALNIZ_DIPNOT = /^(?:\s|\[\d{1,3}\])*$/u;

/**
 * `yer`: değişen parça, notun kendi sözüyle (`ikinci fıkra`) ya da önündeki imle (`(3)`, `a)`); okunamadıysa null. `mahkeme`: değişikliği Anayasa Mahkemesi yapmış; `aym`: kararının sayısı. `rg`: gün Resmî Gazete'nindir.
 * `tanim`: notu taşıyan dipnotun bütünü ve bu değişikliğin oradaki yeri; `tek`: dipnotun andığı tek düzenleme budur. `karar`: mahkeme kararının yayımı ve yürürlüğü.
 */
export type NotEki = { yer: string | null; mahkeme: boolean; aym: { esas: string; karar: string } | null; rg: boolean; tanim: { metin: string; bas: number; son: number; tek: boolean } | null; karar: KararEki | null };
/** Notta yazan Resmî Gazete ve yürürlük sözü (kanunda yalnız `itibar`ınki); `yururluk.gun` yalnız gün yazılıysa doludur (`altı ay sonra (13/9/2015)`), hesaplanmaz. */
export type KararEki = { gazete: { gun: string; sayi: string | null } | null; yururluk: { gun: string | null; metin: string } | null };
export type Aday = DegisiklikNotu & { ek: NotEki };
/** Ekleri ve okunamayan notları toplayan okuyucu (`not-eki.ts`). Yalnız tarihçe verir: kalıpları kapının betiğine girmez. */
export type EkOkuyucu = {
  okunamayan: string[];
  aym: (k: string) => NotEki["aym"];
  yer: (soz: string) => string | null;
  im: (k: string, ham: string, basSonu: number | null, bas: number) => string | null;
  /** `bas`taki ayraç tarihi yazılmamış bir değişiklikse uzunluğu, değilse 0. */
  tarihsiz: (k: string, bas: number) => number;
  /** Not sözüyle başlamayan ayraçta okunacak işlem var: `(Anayasa Mahkemesinin … Kararı ile İptal; …)`, `(… teselsül ettirilmiştir. Mülga: …)`. */
  gomulu: (k: string, bas: number) => boolean;
  /** Ayracın içini işlemlerine böler; parçalar yan yanadır, yalnız aradaki `;` atılır. */
  parcala: (ic: string) => string[];
  /** Ayraçta en az kaç işlem yazılı; okunandan çoksa ayraç okunamayan sayılır. */
  beklenen: (ic: string) => number;
  /** `TUR_SOZU`nde olmayan tür sözü: `yeniden yürürlük`, `ihya`, `düzenleme`. */
  tur: (soz: string) => DegisiklikTuru | null;
  /** `Mülga: 31/12/1989 tarih itibarı ile; 25/3/1987 - 3332/Geçici 1 md.`: ilk gün yürürlüğündür. `k`: o söz atılmış not. */
  itibar: (k: string, ham: string) => { k: string; karar: KararEki } | null;
  /** Mahkemenin adı önde: `Anayasa Mahkemesinin … Kararı ile İptal`. */
  ters: (k: string) => boolean;
  /** `7/5225 sayılı Bakanlar Kurulu Kararı`: sayı kanunun değildir. */
  kararSayisi: (gundenSonra: string) => boolean;
  /** `bas`taki ayraç not yazımında ama günü okunamıyor. */
  bicimsiz: (k: string, bas: number) => boolean;
  /** `DIPNOT_GUNU` ve mahkeme kararının öbür yazımları; ilk yedi grup aynıdır. */
  dipnotGunleri: (ortulu: string) => RegExpExecArray[];
  /** `yürürlükten kaldırılmış ve madde metninden`: ardındaki «çıkarılmıştır» ayrı işlem değildir. */
  kaldirilip: RegExp;
  /** Değişikliği yapan düzenleme: `… maddesiyle`, `… Kanunla`, `… Kararı ile`. */
  yapan: RegExp;
  /** `… sayılı Kanunla eklenen bu fıkra`: değişikliği yapan değil, hükmün eski kaynağıdır. */
  eskiKaynak: RegExp;
  /** Kararı anan sözün başı: `İptal: Anayasa Mahkemesinin`, `Anayasa Mahkemesinin E.: …, K.: … sayılı ve`; yoksa günün yeri. */
  kararBasi: (ortulu: string, gun: number) => number;
  /** Ayraçta kararın günü; Resmî Gazete'nin günü değil. */
  kararGunu: RegExp;
  /** `tarih`: kararın günü. */
  kararEki: (ham: string, tarih: string) => KararEki;
};

/** Eşleşmenin verilen üç grubu gün, ay, yıldır; takvimde olmayan gün `null`. */
export function gunOku(gun: string, ay: string, yil: string): string | null {
  const tarih = `${yil}-${ay.padStart(2, "0")}-${gun.padStart(2, "0")}`;
  return Number(yil) >= ILK_YIL && Number(yil) <= SON_YIL && gunMu(tarih) ? tarih : null;
}

/** «Ek» en zayıf sözdür: `ek fıkra mülga` mülgadır. */
function turOku(soz: string): DegisiklikTuru {
  const sozler = [...soz.matchAll(TUR)].map((m) => m[0]);
  const s = sozler.find((x) => x !== "ek") ?? "ek";
  if (s.startsWith("yeniden")) return "yeniden_duzenleme";
  return s === "mülga" ? "mulga" : s === "iptal" || s === "ek" ? s : "degisik";
}

export function kisalt(metin: string, azami = AZAMI_METIN): string {
  const m = metin.replace(/\s+/g, " ").trim();
  return m.length <= azami ? m : `${m.slice(0, azami - 1).trimEnd()}…`;
}

/** `bas`taki ayracın kapandığı yer. Kapanmıyorsa satırın sonu. */
function kapanis(k: string, bas: number): number {
  const sinir = Math.min(k.length, bas + AZAMI_AYRAC);
  let derinlik = 0;
  for (let i = bas; i < sinir; i++) {
    if (k[i] === "(") derinlik++;
    else if (k[i] === ")" && --derinlik === 0) return i;
  }
  const satir = k.slice(bas, sinir).indexOf("\n");
  return satir < 0 ? sinir : bas + satir;
}

/** `basSonu`: maddenin kendi başlığının sonu (yoksa `null`); `bas`: notun ayracı. Başlıktan önceki not kenar başlığınındır, başlıktan sonra sayılmaz. */
function konumKapsami(k: string, basSonu: number | null, bas: number): DegisiklikKapsami {
  const sonra = basSonu !== null && bas >= basSonu;
  if (sonra && bas - basSonu < 60 && YALNIZ_IM.test(k.slice(basSonu, bas))) return "butun";
  const hamOnce = k.slice(Math.max(sonra ? basSonu : 0, bas - 60), bas);
  const once = hamOnce.replace(DIPNOT_IMI, " ");
  if (IM.test(once)) return "parca";
  // Eski kanunların fıkraları numarasızdır: önünde noktalanmış metin olan satır başı fıkra başıdır. Noktasız ilk satır kenar başlığı olabilir.
  return /\n\s*$/u.test(hamOnce) && /[.:;,)\]]\s*$/u.test(once) ? "parca" : "belirsiz";
}

/** `(…)` içindeki bir değişiklik; not değilse `null`. `ham`, `k` ile aynı uzunluktadır. `im`: notun önündeki fıkra ya da bent imi. */
function parcaOku(k: string, ham: string, konum: DegisiklikKapsami, im: string | null, o?: EkOkuyucu): Aday | null {
  const itibar = o?.itibar(k, ham) ?? null;
  if (itibar !== null) k = itibar.k;
  if (o?.ters(k)) k = `iptal: ${k}`;
  const gun = ILK_GUN.exec(k);
  if (gun === null) return null;
  const nokta = k.indexOf(":");
  const sozSonu = nokta >= 0 && nokta < gun.index ? nokta : gun.index;
  const soz = k.slice(0, sozSonu);
  const ekTur = o?.tur(soz) ?? null;
  if (soz.length > 130 || (ekTur === null && soz.search(TUR) < 0)) return null;
  // İki noktasız yazım yalnız `(Değişik 1/2/2010-6000/1 md.)` biçiminde nottur: `(mülga 22/4/1926 tarihli ve 818 sayılı Kanun)` başka kanunu anar.
  if (sozSonu !== nokta && !IKI_NOKTASIZ.test(k)) return null;
  const tur = ekTur ?? turOku(soz);
  let govde = k.slice(sozSonu === nokta ? nokta + 1 : sozSonu);
  const mahkeme = tur === "iptal" ? govde.search(MAHKEME) : -1;
  const rg = RG.exec(govde);
  if (mahkeme >= 0) govde = govde.slice(mahkeme);
  else if (rg !== null) govde = govde.slice(rg[0].length);
  const e = (mahkeme >= 0 ? (o?.kararGunu ?? ILK_GUN) : GOVDE_BASI).exec(govde);
  const tarih = e === null ? null : gunOku(e[1]!, e[2]!, e[3]!);
  if (e === null || tarih === null) return null;
  const gundenSonra = govde.slice(e.index + e[0].length, e.index + e[0].length + 40);
  const no = mahkeme >= 0 || o?.kararSayisi(gundenSonra) ? null : NUMARA.exec(gundenSonra);
  const kanun_no = no === null || (rg !== null && no[3] === undefined) ? null : `${no[1] === undefined ? "" : "KHK-"}${no[2]}`;
  const kapsam = PARCA_SOZU.test(soz) || HUKUM_SOZU.test(soz) ? "parca" : konum;
  const ek: NotEki = { yer: kapsam === "butun" ? null : (o?.yer(soz) ?? im), mahkeme: mahkeme >= 0, aym: (mahkeme >= 0 && o?.aym(govde)) || null, rg: rg !== null && mahkeme < 0 && kanun_no === null, tanim: null, karar: mahkeme >= 0 ? (o?.kararEki(ham, tarih) ?? null) : (itibar?.karar ?? null) };
  return { tarih, tur, kapsam, metin: kisalt(ham), kanun_no, kaynak: "metin", ek };
}

function baslikSonu(k: string, baslik: RegExpExecArray): number {
  // Başlık `(` ile bitiyorsa o ayraç notundur.
  const son = baslik.index + baslik[0].length - (baslik[0].endsWith("(") ? 1 : 0);
  BASLIK_SONU.lastIndex = son;
  const ikinci = BASLIK_SONU.exec(k);
  // Büyük değilse fıkra imidir: `Madde 5 – 1 – (Ek: …)`.
  return ikinci !== null && Number(ikinci[1]) > Number(/\d+/.exec(baslik[0])?.[0] ?? Infinity) ? son + ikinci[0].length : son;
}

/** `k`, `ham`ın küçültülmüşüdür; yerler ikisinde aynıdır (`trKucuk` atılan çift dışında uzunluğu değiştirmez). */
export function kucult(metin: string): { ham: string; k: string } {
  const ham = metin.normalize("NFC").replace(/i\u0307/g, "i");
  return { ham, k: trKucuk(ham) };
}

type Madde = { ham: string; k: string; basSonu: number | null };

/** Maddenin kendi metni: ardına düşmüş komşu maddenin (`Madde 111/a – …`) notları da dipnot imleri de bu maddenin değildir. */
export function kendiMaddesi(metin: string): Madde {
  const { ham, k } = kucult(metin);
  BASLIK.lastIndex = 0;
  const baslik = BASLIK.exec(k);
  const komsu = baslik === null ? null : BASLIK.exec(k);
  const son = komsu?.index ?? k.length;
  return { ham: ham.slice(0, son), k: k.slice(0, son), basSonu: baslik === null ? null : baslikSonu(k, baslik) };
}

export function metinNotlari({ ham, k, basSonu }: Madde, o?: EkOkuyucu): Aday[] {
  const notlar: Aday[] = [];
  let onceki: { bas: number; son: number; konum: DegisiklikKapsami } | null = null;
  for (let bas = k.indexOf("("); bas >= 0; bas = k.indexOf("(", bas + 1)) {
    NOT_BASI.lastIndex = bas;
    if (!NOT_BASI.test(k) && !o?.gomulu(k, bas)) {
      if (o === undefined) continue;
      const boy = o.tarihsiz(k, bas) || (o.beklenen(k.slice(bas + 1, kapanis(k, bas))) > 0 ? kapanis(k, bas) + 1 - bas : 0);
      if (boy > 0) o.okunamayan.push(kisalt(ham.slice(bas, bas + boy)));
      continue;
    }
    const son = kapanis(k, bas);
    // Bitişik not öncekinin yerindedir: `Madde 5 – (Ek: …) [7] (Değişik: …)`. Başlıktaki nottan sonra yeni satırda gelen not ilk fıkranındır (İİK m.193).
    const ara: string | null = onceki !== null && bas - onceki.son < 30 ? k.slice(onceki.son, bas) : null;
    const bitisik: boolean = ara !== null && YALNIZ_DIPNOT.test(ara);
    const konum: DegisiklikKapsami = !bitisik ? konumKapsami(k, basSonu, bas) : onceki!.konum === "butun" && ara!.includes("\n") ? "parca" : onceki!.konum;
    // Aynı ayraçtaki sonraki değişiklik öncekinin değiştirdiği yeri anlatır: `(Ek cümle: …; Değişik: …)`.
    let yer = konum;
    const im = o?.im(k, ham, basSonu, bitisik ? onceki!.bas : bas) ?? null;
    const onceSayi = notlar.length;
    let i = bas + 1;
    const ic = k.slice(i, son);
    for (const parca of o?.parcala(ic) ?? ic.split(";")) {
      const n = parcaOku(parca, ham.slice(i, i + parca.length), yer, im, o);
      if (n !== null) {
        // Kararın sayısı noktalı virgülle bölünmüş olabilir: `E.:2019/74; K.:2020/29`.
        if (n.tur === "iptal" && n.kanun_no === null) n.ek.aym ??= o?.aym(k.slice(i, son)) ?? null;
        notlar.push(n);
        yer = n.kapsam;
      }
      i += parca.length + (k[i + parca.length] === ";" ? 1 : 0);
    }
    if (o !== undefined && (notlar.length - onceSayi < o.beklenen(ic) || (notlar.length === onceSayi && o.bicimsiz(k, bas)))) o.okunamayan.push(kisalt(ham.slice(bas, son + 1)));
    onceki = { bas: bitisik ? onceki!.bas : bas, son: son + 1, konum };
    bas = Math.max(bas, son - 1);
  }
  return notlar;
}

/**
 * Dipnotun andığı düzenleme ya da karar: `G/A/Y tarihli ve N sayılı Kanun`, `… sayılı Resmî Gazete’de yayımlanan N sayılı Kanun`, `… E.: …`. Dördüncü grup boşsa gün mahkeme kararınındır; son iki
 * grup gazetede yayımlanan düzenlemenin numarası ve türüdür.
 */
export const SAYILI = "(\\d{1,5})\\s{1,3}sayılı\\s{1,3}";
export const CINS = "kanun hükmünde|khk|kanun";
const DIPNOT_GUNU = new RegExp(
  `${GUN}\\s{1,3}tarih(?:li)?\\s{1,3}(?:ve\\s{1,3})?(?:${SAYILI}(${CINS}|resm[iî] gazete)(?:[’'‘]?\\s?[dt]e\\s{1,3}yayımlanan\\s{1,3}${SAYILI}(${CINS}))?|e(?:sas)?(?!\\p{L}))`,
  "gu",
);
/** Tırnak içi, dipnotun anlattığı ibaredir: orada geçen gün ve fiil değişikliğin değildir (2802 ek m.1). Kaynakta kapanış da `“` olabilir (4684 geçici m.3).
 * Açılış karakterlerinin hepsi gövdede dışlanır: biri kalsa kapanmayan her açılış metnin sonuna dek taranır, süre karesel olur. */
export const TIRNAK = /[„“”"][^„“”"]*[“”"]/g;
/** Yalnız yapılmış değişikliği bildiren biçimler: `kaldırılmak üzere`, `çıkarılanlara`, `eklenen` gibi sözler başka bir işi anlatır. */
const DIPNOT_FIILI = /(yeniden düzenlen|değiştiril|eklen|(?<!kaldırılmış (?:olup,?|ve) (?:madde )?metinden )çıkart?ıl|yürürlükten kaldır(?:ıl|l)?)(?:m[iı]ş(?!\s(?:olduğ|olduk|olmakla))|[ea]r[ea]k|mek suretiyle|mesi hüküm alt)/gu;
/** Fiili sonrakiyle ortak: `… maddesiyle “31/12/2020” şeklinde ve daha sonra …` (3065 geçici m.23), `… “2012” şeklinde, 3/3/2013 tarihli …`. Virgüllüsü örtülmüş tırnağın hemen ardındadır: `usule uygun olarak, …` değildir. */
const FIILI_SONRAKIYLE = /(?:(?:madde(?:siyle|si ile)|kanunla|şeklinde),?\sve|(?<=\s{2})(?:şeklinde|biçiminde|olarak)[,;])(?:\sdaha\ssonra)?\s*$/u;
/** İptal eden söz; istemi ya da davayı anan (`iptali istemi`, `iptaline ilişkin talep`) değil: istem reddedilmiş olabilir. */
export const IPTAL_SOZU = "iptal(?!(?:i|ine|inin)?(?:\\s{1,3}edilmesi(?:ne|nin)?)?\\s{1,3}(?:(?:için|ilişkin|yönelik|yönündeki|yolundaki|hakkındaki)\\s{1,3}(?:(?:yapılan|açılan)\\s{1,3})?)?(?:iste[mnkğ]|dava|başvur|tale[pb]))";
const IPTAL = new RegExp(IPTAL_SOZU, "u");
/** Sonraki düzenlemenin sözü de başlamış: `… “bir yıl” şeklinde, “üç yıl” ibaresi 3/3/2013 tarihli …`. */
const SEKLINDE_SONRAKI = /(?<=\s{2})(?:şeklinde|biçiminde|olarak)(?:[,;]|,?\sve(?!\p{L}))[^.;]{0,300}$/u;
/** `… 213 sayılı Kanunun 368 inci maddesine eklenmiş`, `… sayılı Kanuna uymayan`, `… maddesinde yeniden düzenlenmiştir`: anılan kanun değiştiren değil, değiştirilendir. */
const DEGISTIRILEN_KANUN = /^[^,;]{0,40}?sayılı\s{1,3}kanun(?:lar)?(?:a|un\s[^,;.]{0,40}madde(?:sine(?!\s{1,3}(?:göre|istinaden))|sinde\s{1,3}yeniden))(?!\p{L})/u;
const BUTUN_MADDE = /(?:^|[\s,])bu madde(?:nin yürürlükten kaldırılması|,?\s(?:başlığı\S{0,3}\s(?:ile\s)?birlikte\s)?(?:değiştiril|yürürlükten|iptal|yeniden))/u;

function fiilTuru(kok: string): DegisiklikTuru {
  if (kok.startsWith("yeniden")) return "yeniden_duzenleme";
  if (kok === "eklen") return "ek";
  return kok.startsWith("yürürlükten") ? "mulga" : "degisik";
}

export function dipnotNotlari(tanim: string, o?: EkOkuyucu): Aday[] {
  const { ham, k } = kucult(tanim);
  const ortulu = k.replace(TIRNAK, (x) => " ".repeat(x.length));
  const gunler = o?.dipnotGunleri(ortulu) ?? [...ortulu.matchAll(DIPNOT_GUNU)];
  const kapsam: DegisiklikKapsami = BUTUN_MADDE.test(k) ? "butun" : PARCA_SOZU.test(k) ? "parca" : "belirsiz";
  const metin = kisalt(ham);
  const notlar: Aday[] = [];
  let kararSonu = ortulu.length;
  let sonraki = ortulu.length;
  let sonrakiTur: DegisiklikTuru | null = null;
  // Kararın ya da kanunun yayımlandığı gazete ayrı düzenleme değildir.
  const tek = gunler.filter((g) => !g[5]?.startsWith("resm") || g[6] !== undefined).length === 1;
  let eksik = false;
  // Sondan başa: fiil günden sonradır ve bir sonraki düzenlemenin gününe dek aranır. Fiilsiz anılan düzenleme (`… ile düzenlenen bu hüküm`) değişiklik değildir.
  for (const [i, g] of gunler.reverse().entries()) {
    const parca = ortulu.slice(g.index, sonraki);
    const eskiKaynak: boolean = g[4] !== undefined && o?.eskiKaynak.test(parca) === true;
    if (eskiKaynak && gunler[i + 1] !== undefined) {
      const arasi = ortulu.slice(gunler[i + 1]!.index, g.index);
      if (arasi.search(DIPNOT_FIILI) < 0 && !IPTAL.test(arasi)) continue; // fiil öncekinindir
    }
    const fiiller = [...parca.matchAll(DIPNOT_FIILI)].filter((f) => !f[1]!.startsWith("çıkar") || !o?.kaldirilip.test(parca.slice(Math.max(0, f.index - 60), f.index)));
    const fiil = fiiller.at(-1);
    let tur: DegisiklikTuru | null = null;
    const kararBasi = o?.kararBasi(ortulu, g.index) ?? g.index;
    if (g[4] === undefined) {
      // Yalnız mahkeme iptal eder. Araya iptal edilen kanunun günü girebilir (6009 m.62); sınır bir sonraki karardır.
      if (fiil !== undefined || IPTAL.test(ortulu.slice(kararBasi, kararSonu))) tur = "iptal";
      kararSonu = g.index;
    } else if (!DEGISTIRILEN_KANUN.test(parca) && !eskiKaynak) {
      tur = fiil !== undefined ? fiilTuru(fiil[1]!) : FIILI_SONRAKIYLE.test(parca) || (sonrakiTur === "degisik" && SEKLINDE_SONRAKI.test(parca)) ? sonrakiTur : null;
    }
    // Ne yaptığı okunamayan düzenleme sessiz kalmaz: `birinci fıkrası … 6000 sayılı Kanunla, ikinci fıkrası ise …`, `… 6000 sayılı Kanunla eklenen haliyle “A” şeklinde, …`.
    if (tur === null && (eskiKaynak ? fiil !== undefined || FIILI_SONRAKIYLE.test(parca) || SEKLINDE_SONRAKI.test(parca) : sonraki < ortulu.length && !DEGISTIRILEN_KANUN.test(parca) && o?.yapan.test(parca) === true)) eksik = true;
    // Tarihçe her fiili ayrı işlem sayar: `… şeklinde değiştirilmiş ve ikinci fıkrasına … eklenmiştir`.
    const cokFiilli: boolean = o !== undefined && g[4] !== undefined && tur !== null && fiiller.length > 1;
    [sonraki, sonrakiTur] = [g.index, cokFiilli ? fiilTuru(fiiller[0]![1]!) : tur];
    const tarih = gunOku(g[1]!, g[2]!, g[3]!);
    if (tur === null || tarih === null) continue;
    const [no, cins] = g[5]?.startsWith("resm") ? [g[6], g[7]] : [g[4], g[5]];
    const aym = (g[4] === undefined && (o?.aym(ortulu.slice(g.index, g.index + 120)) ?? o?.aym(ortulu.slice(kararBasi, g.index)))) || null;
    const ekle = (tur: DegisiklikTuru, kapsam: DegisiklikKapsami, bas: number, son: number): void => {
      const ek: NotEki = { yer: null, mahkeme: g[4] === undefined, aym, rg: g[5]?.startsWith("resm") === true, tanim: { metin: ham, bas, son, tek }, karar: g[4] === undefined ? (o?.kararEki(ham.slice(bas, son), tarih) ?? null) : null };
      notlar.push({ tarih, tur, kapsam, metin, kanun_no: no === undefined ? null : cins === "kanun" ? no : `KHK-${no}`, kaynak: "dipnot", ek });
    };
    // Dipnotun ilk düzenlemesinden önceki söz de onundur: `Bu fıkrada yer alan “x” ibaresi, 1/2/2010 tarihli …`.
    const bas = g === gunler.at(-1) ? 0 : g.index;
    if (!cokFiilli) ekle(tur, kapsam, bas, g.index + parca.length);
    else for (let i = fiiller.length - 1; i >= 0; i--) {
      const f = fiiller[i]!;
      const oncekiFiil = fiiller[i - 1];
      const [ilk, son] = [oncekiFiil === undefined ? bas : g.index + oncekiFiil.index + oncekiFiil[0].length, i === fiiller.length - 1 ? g.index + parca.length : g.index + f.index + f[0].length];
      ekle(fiilTuru(f[1]!), BUTUN_MADDE.test(k.slice(ilk, son)) ? "butun" : PARCA_SOZU.test(k.slice(ilk, son)) ? "parca" : "belirsiz", ilk, son);
    }
  }
  if (eksik) o?.okunamayan.push(metin);
  return notlar.reverse();
}

function dipnotTanimlari(maddeMetni: string, kaynak: string): string[] {
  const s = dipnotlariBul(maddeMetni, kaynak);
  // `kaynak_veri.dipnotlar` yalnız tanımları taşır; `dipnotlariBul` ise tanımı, imi metinde önce geçen satırda tanır.
  const { dipnotlar } = s.dipnotlar.length === 0 && s.bulunamayan.length > 0 ? dipnotlariBul(maddeMetni, `${maddeMetni}\n${kaynak}`) : s;
  return dipnotlar.map((d) => d.metin);
}

const KAPSAM_SIRASI: readonly DegisiklikKapsami[] = ["butun", "parca", "belirsiz"];

/**
 * Maddenin tarihli değişiklik notları, yeni tarih önce. `dipnotKaynagi`: maddenin alındığı belgenin tam metni ya da dipnot tanımları; `[n]` imlerinin tanımı oradan okunur.
 * Aynı gün aynı kanunla yapılan değişiklik bir kez döner: kapsamı en geniş olan, eşitse metinde önce gelen.
 */
export function degisiklikNotlari(maddeMetni: string, dipnotKaynagi?: string | null): DegisiklikNotu[] {
  const madde = kendiMaddesi(maddeMetni);
  const adaylar = metinNotlari(madde);
  if (dipnotKaynagi) for (const t of dipnotTanimlari(madde.ham, dipnotKaynagi)) adaylar.push(...dipnotNotlari(t));
  const tek = new Map<string, Aday>();
  for (const a of adaylar) {
    const anahtar = `${a.tarih}|${a.kanun_no ?? a.tur}`;
    const var_ = tek.get(anahtar);
    if (var_ === undefined || (a.kaynak === var_.kaynak && KAPSAM_SIRASI.indexOf(a.kapsam) < KAPSAM_SIRASI.indexOf(var_.kapsam))) tek.set(anahtar, a);
  }
  return [...tek.values()].map(({ ek: _, ...n }) => n).sort((a, b) => (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : 0));
}
