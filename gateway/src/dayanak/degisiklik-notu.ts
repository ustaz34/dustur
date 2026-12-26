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
import { Tarih, type DegisiklikKapsami, type DegisiklikNotu, type DegisiklikTuru } from "../tipler";
import { trKucuk } from "../turkce";

const AZAMI_METIN = 200;
/** Kapanışı bu kadar karakterde bulunmayan ayraç kapanmamış sayılır. */
const AZAMI_AYRAC = 1500;
/** Yazım hatası olan yıl (`17/8/1883`) not sayılmaz. */
const ILK_YIL = 1923;
const SON_YIL = 2099;

// Kalıplar Türkçe küçültülmüş metinde aranır.
const TIRELER = "\\-–—‒―−‐‑";
const TIRE = `[${TIRELER}]`;
const GUN = "(?<!\\d)(\\d{1,2})\\s?[./-]\\s?(\\d{1,2})\\s?[./-]\\s?(\\d{4})(?!\\d)";
const TUR_SOZU = "yeniden düzenle|de[ğg]işi|değiştir|mülga|iptal|(?<!\\p{L})ek(?!\\p{L})";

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
const PARCA_SOZU = /fıkra|cümle|ben[td]|ibare|paragraf|satır|sütun|sıra(?!s)|tablo|cetvel|başlı[kğ](?!ı ile birlikte|ıyla birlikte)/u;
/** Dipnotta `bu hüküm` maddenin bütünü de olabilir: yalnız ayraçlı notun sözünde aranır. */
const HUKUM_SOZU = /hüküm|hükmü/u;
const IKI_NOKTASIZ = new RegExp(`^\\s{0,5}(?:${TUR_SOZU})[^:\\d]{0,30}${GUN}(?!\\s{0,3}tarih)`, "u");
const RG = new RegExp(`^\\s{0,5}rg\\s{0,3}${TIRE}?`, "u");
const GOVDE_BASI = new RegExp(`^\\s{0,5}${GUN}(?!\\s{0,3}tarihin|\\s{0,3}tarihten)`, "u");
/** `Anayasa Mahkemesinin`, `Ana.Mah.nin`. */
const MAHKEME = /ana(?:yasa)?[\s.]{0,5}mah/u;
const ILK_GUN = new RegExp(GUN, "u");
/** Günün ardından gelen numara: `-7499/33 md.`, `-KHK-676/29`, ` – KHK/703/1`, ` tarihli ve 6592 sayılı Kanun`. Üçüncü grup madde ayracıdır: `RG-31/12/2024-32769` notunda yoktur, sayı gazetenindir. */
const NUMARA = new RegExp(`^\\s{0,3}(?:tarih(?:li)?\\s{1,3}ve|${TIRE}|/)?\\s{0,3}(khk)?\\s{0,3}(?:${TIRE}|[/.])?\\s{0,3}(\\d{1,5})(?!\\d)(?!\\s{1,3}sayılı\\s{1,3}(?!kanun(?!\\shük)))(\\s{0,3}/)?`, "u");

/** Notun hemen önündeki fıkra ya da bent imi: `(3)`, `a)`, `1.`, `1 –`, `A)`, `XIII-`. */
const IM = new RegExp(`(?:^|[\\s\\])${TIRELER}])(?:\\(\\s?[\\p{L}\\d]{1,3}\\s?\\)|(?:\\p{L}{1,2}|\\d{1,3})\\s?\\)|(?:\\p{L}|\\d{1,3}|[ıivx]{1,5})\\s?(?:\\.|${TIRE}))\\s{0,5}$`, "u");
const DIPNOT_IMI = /(?:\s{0,9}\[\d{1,3}\]){1,5}\s{0,9}$/u;
/** Başlık ile not arasında yalnız bunlar varsa not başlıktan hemen sonradır. */
const YALNIZ_IM = new RegExp(`^(?:\\s|\\[\\d{1,3}\\]|${TIRE}|[.:])*$`, "u");
const YALNIZ_DIPNOT = /^(?:\s|\[\d{1,3}\])*$/u;

type Aday = Omit<DegisiklikNotu, "metin"> & { metin: string };

/** Eşleşmenin verilen üç grubu gün, ay, yıldır; takvimde olmayan gün `null`. */
function gunOku(gun: string, ay: string, yil: string): string | null {
  const tarih = `${yil}-${ay.padStart(2, "0")}-${gun.padStart(2, "0")}`;
  return Number(yil) >= ILK_YIL && Number(yil) <= SON_YIL && Tarih.safeParse(tarih).success ? tarih : null;
}

/** «Ek» en zayıf sözdür: `ek fıkra mülga` mülgadır. */
function turOku(soz: string): DegisiklikTuru {
  const sozler = [...soz.matchAll(TUR)].map((m) => m[0]);
  const s = sozler.find((x) => x !== "ek") ?? "ek";
  if (s.startsWith("yeniden")) return "yeniden_duzenleme";
  return s === "mülga" ? "mulga" : s === "iptal" || s === "ek" ? s : "degisik";
}

function kisalt(metin: string): string {
  const m = metin.replace(/\s+/g, " ").trim();
  return m.length <= AZAMI_METIN ? m : `${m.slice(0, AZAMI_METIN - 1).trimEnd()}…`;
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

/** `(…)` içindeki bir değişiklik; not değilse `null`. `ham`, `k` ile aynı uzunluktadır. */
function parcaOku(k: string, ham: string, konum: DegisiklikKapsami): Aday | null {
  const gun = ILK_GUN.exec(k);
  if (gun === null) return null;
  const nokta = k.indexOf(":");
  const sozSonu = nokta >= 0 && nokta < gun.index ? nokta : gun.index;
  const soz = k.slice(0, sozSonu);
  if (soz.length > 130 || soz.search(TUR) < 0) return null;
  // İki noktasız yazım yalnız `(Değişik 1/2/2010-6000/1 md.)` biçiminde nottur: `(mülga 22/4/1926 tarihli ve 818 sayılı Kanun)` başka kanunu anar.
  if (sozSonu !== nokta && !IKI_NOKTASIZ.test(k)) return null;
  const tur = turOku(soz);
  let govde = k.slice(sozSonu === nokta ? nokta + 1 : sozSonu);
  const mahkeme = tur === "iptal" ? govde.search(MAHKEME) : -1;
  const rg = RG.exec(govde);
  if (mahkeme >= 0) govde = govde.slice(mahkeme);
  else if (rg !== null) govde = govde.slice(rg[0].length);
  const e = (mahkeme >= 0 ? ILK_GUN : GOVDE_BASI).exec(govde);
  const tarih = e === null ? null : gunOku(e[1]!, e[2]!, e[3]!);
  if (e === null || tarih === null) return null;
  const no = mahkeme >= 0 ? null : NUMARA.exec(govde.slice(e.index + e[0].length, e.index + e[0].length + 40));
  const kanun_no = no === null || (rg !== null && no[3] === undefined) ? null : `${no[1] === undefined ? "" : "KHK-"}${no[2]}`;
  return { tarih, tur, kapsam: PARCA_SOZU.test(soz) || HUKUM_SOZU.test(soz) ? "parca" : konum, metin: kisalt(ham), kanun_no, kaynak: "metin" };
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
function kucult(metin: string): { ham: string; k: string } {
  const ham = metin.normalize("NFC").replace(/i\u0307/g, "i");
  return { ham, k: trKucuk(ham) };
}

type Madde = { ham: string; k: string; basSonu: number | null };

/** Maddenin kendi metni: ardına düşmüş komşu maddenin (`Madde 111/a – …`) notları da dipnot imleri de bu maddenin değildir. */
function kendiMaddesi(metin: string): Madde {
  const { ham, k } = kucult(metin);
  BASLIK.lastIndex = 0;
  const baslik = BASLIK.exec(k);
  const komsu = baslik === null ? null : BASLIK.exec(k);
  const son = komsu?.index ?? k.length;
  return { ham: ham.slice(0, son), k: k.slice(0, son), basSonu: baslik === null ? null : baslikSonu(k, baslik) };
}

function metinNotlari({ ham, k, basSonu }: Madde): Aday[] {
  const notlar: Aday[] = [];
  let onceki: { son: number; konum: DegisiklikKapsami } | null = null;
  for (let bas = k.indexOf("("); bas >= 0; bas = k.indexOf("(", bas + 1)) {
    NOT_BASI.lastIndex = bas;
    if (!NOT_BASI.test(k)) continue;
    const son = kapanis(k, bas);
    // Bitişik not öncekinin yerindedir: `Madde 5 – (Ek: …) [7] (Değişik: …)`. Başlıktaki nottan sonra yeni satırda gelen not ilk fıkranındır (İİK m.193).
    const ara: string | null = onceki !== null && bas - onceki.son < 30 ? k.slice(onceki.son, bas) : null;
    const bitisik: boolean = ara !== null && YALNIZ_DIPNOT.test(ara);
    const konum: DegisiklikKapsami = !bitisik ? konumKapsami(k, basSonu, bas) : onceki!.konum === "butun" && ara!.includes("\n") ? "parca" : onceki!.konum;
    // Aynı ayraçtaki sonraki değişiklik öncekinin değiştirdiği yeri anlatır: `(Ek cümle: …; Değişik: …)`.
    let yer = konum;
    let i = bas + 1;
    for (const parca of k.slice(i, son).split(";")) {
      const n = parcaOku(parca, ham.slice(i, i + parca.length), yer);
      if (n !== null) {
        notlar.push(n);
        yer = n.kapsam;
      }
      i += parca.length + 1;
    }
    onceki = { son: son + 1, konum };
    bas = Math.max(bas, son - 1);
  }
  return notlar;
}

/**
 * Dipnotun andığı düzenleme ya da karar: `G/A/Y tarihli ve N sayılı Kanun`, `… sayılı Resmî Gazete’de yayımlanan N sayılı Kanun`, `… E.: …`. Dördüncü grup boşsa gün mahkeme kararınındır; son iki
 * grup gazetede yayımlanan düzenlemenin numarası ve türüdür.
 */
const SAYILI = "(\\d{1,5})\\s{1,3}sayılı\\s{1,3}";
const CINS = "kanun hükmünde|khk|kanun";
const DIPNOT_GUNU = new RegExp(
  `${GUN}\\s{1,3}tarih(?:li)?\\s{1,3}(?:ve\\s{1,3})?(?:${SAYILI}(${CINS}|resm[iî] gazete)(?:[’'‘]?\\s?[dt]e\\s{1,3}yayımlanan\\s{1,3}${SAYILI}(${CINS}))?|e(?:sas)?(?!\\p{L}))`,
  "gu",
);
/** Tırnak içi, dipnotun anlattığı ibaredir: orada geçen gün ve fiil değişikliğin değildir (2802 ek m.1). Kaynakta kapanış da `“` olabilir (4684 geçici m.3).
 * Açılış karakterlerinin hepsi gövdede dışlanır: biri kalsa kapanmayan her açılış metnin sonuna dek taranır, süre karesel olur. */
const TIRNAK = /[„“”"][^„“”"]*[“”"]/g;
/** Yalnız yapılmış değişikliği bildiren biçimler: `kaldırılmak üzere`, `çıkarılanlara`, `eklenen` gibi sözler başka bir işi anlatır. */
const DIPNOT_FIILI = /(yeniden düzenlen|değiştiril|eklen|(?<!kaldırılmış (?:olup,?|ve) (?:madde )?metinden )çıkart?ıl|yürürlükten kaldır(?:ıl|l)?)(?:m[iı]ş(?!\s(?:olduğ|olduk|olmakla))|[ea]r[ea]k|mek suretiyle|mesi hüküm alt)/gu;
/** Fiili sonrakiyle ortak: `… maddesiyle “31/12/2020” şeklinde ve daha sonra …` (3065 geçici m.23). */
const FIILI_SONRAKIYLE = /(?:madde(?:siyle|si ile)|kanunla|şeklinde),?\sve(?:\sdaha\ssonra)?\s*$/u;
const IPTAL = /iptal(?!\s{1,3}(?:istem|dava|başvuru|talep))/u;
/** `… 213 sayılı Kanunun 368 inci maddesine eklenmiş`, `… sayılı Kanuna uymayan`, `… maddesinde yeniden düzenlenmiştir`: anılan kanun değiştiren değil, değiştirilendir. */
const DEGISTIRILEN_KANUN = /^[^,;]{0,40}?sayılı\s{1,3}kanun(?:lar)?(?:a|un\s[^,;.]{0,40}madde(?:sine(?!\s{1,3}(?:göre|istinaden))|sinde\s{1,3}yeniden))(?!\p{L})/u;
const BUTUN_MADDE = /(?:^|[\s,])bu madde(?:nin yürürlükten kaldırılması|,?\s(?:başlığı\S{0,3}\s(?:ile\s)?birlikte\s)?(?:değiştiril|yürürlükten|iptal|yeniden))/u;

function fiilTuru(kok: string): DegisiklikTuru {
  if (kok.startsWith("yeniden")) return "yeniden_duzenleme";
  if (kok === "eklen") return "ek";
  return kok.startsWith("yürürlükten") ? "mulga" : "degisik";
}

function dipnotNotlari(tanim: string): Aday[] {
  const { ham, k } = kucult(tanim);
  const ortulu = k.replace(TIRNAK, (x) => " ".repeat(x.length));
  const gunler = [...ortulu.matchAll(DIPNOT_GUNU)];
  const kapsam: DegisiklikKapsami = BUTUN_MADDE.test(k) ? "butun" : PARCA_SOZU.test(k) ? "parca" : "belirsiz";
  const metin = kisalt(ham);
  const notlar: Aday[] = [];
  let kararSonu = ortulu.length;
  let sonraki = ortulu.length;
  let sonrakiTur: DegisiklikTuru | null = null;
  // Sondan başa: fiil günden sonradır ve bir sonraki düzenlemenin gününe dek aranır. Fiilsiz anılan düzenleme (`… ile düzenlenen bu hüküm`) değişiklik değildir.
  for (const g of gunler.reverse()) {
    const parca = ortulu.slice(g.index, sonraki);
    const fiil = [...parca.matchAll(DIPNOT_FIILI)].at(-1);
    let tur: DegisiklikTuru | null = null;
    if (g[4] === undefined) {
      // Yalnız mahkeme iptal eder. Araya iptal edilen kanunun günü girebilir (6009 m.62); sınır bir sonraki karardır.
      if (fiil !== undefined || IPTAL.test(ortulu.slice(g.index, kararSonu))) tur = "iptal";
      kararSonu = g.index;
    } else if (!DEGISTIRILEN_KANUN.test(parca)) {
      tur = fiil !== undefined ? fiilTuru(fiil[1]!) : FIILI_SONRAKIYLE.test(parca) ? sonrakiTur : null;
    }
    [sonraki, sonrakiTur] = [g.index, tur];
    const tarih = gunOku(g[1]!, g[2]!, g[3]!);
    if (tur === null || tarih === null) continue;
    const [no, cins] = g[5]?.startsWith("resm") ? [g[6], g[7]] : [g[4], g[5]];
    notlar.push({ tarih, tur, kapsam, metin, kanun_no: no === undefined ? null : cins === "kanun" ? no : `KHK-${no}`, kaynak: "dipnot" });
  }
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
  return [...tek.values()].sort((a, b) => (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : 0));
}
