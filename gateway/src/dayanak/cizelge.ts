// Kanunun sonundaki «… sayılı Kanuna ek ve değişiklik getiren mevzuatın yürürlüğe giriş tarihini gösterir liste» çizelgesi: hangi kanunun getirdiği değişiklik hangi gün yürürlüğe girmiş.
//
// Çizelge metinde hücre hücre, her hücre bir satırdır (tohumun 46 kanun ve KHK'sinde bakıldı, 26 Aralık 2026): numara, değişen maddeler, yürürlük. Bir kanunun birden çok satırı olabilir (`2588`: üç madde kümesi, üç
// gün); bölünmüş hücrede önce bütün madde satırları, sonra bütün günler gelir, hangi günün hangi maddenin olduğu yazmaz: o zaman gün verilmez, hücrelerin metni verilir.
// Eski düzende (4857'nin canlı metni; tohumda yok) satırın başında sıra numarası, kanundan sonra iki gün sütunu vardır, maddeler sondadır: `2. | 5378 | 7/7/2005 | 7/7/2005 | 108`.
// Yürürlük hücresi yalnız günse ya da sonunda ayraç içinde gün varsa (`11/6/2015 tarihinden başlayarak bir yıl sonra (11/6/2016)`) gün okunur; `7/7/2021 tarihinden geçerli olmak üzere 28/7/2021` gibi hücrede iki gün
// vardır, hangisinin arandığı okuyana kalır: gün null, metin tam.
// Boş hücre metinde iz bırakmaz; hücrelerin sırası iki türlü okunabiliyorsa gün hiçbir maddeye yazılmaz. Düzenlemesi okunamayan satır düşürülmez: `kanun_no`, `diger` ve `aym` üçü de null döner, çağıran sayar.
// Hücreleri boş mahkeme kararı (7083) `aym` ile, `maddeler` ve `metin` null döner.

import { trBuyuk, trKucuk } from "../turkce";
import { gunMu } from "../gun";
import { ILK_YIL } from "./degisiklik-notu";

export type CizelgeSatiri = {
  /** `6552`, `KHK-700`; Anayasa Mahkemesi kararında ve `diger`de null. */
  kanun_no: string | null;
  /** Kanun ya da KHK olmayan düzenleme, yazıldığı gibi: `1314 sayılı Cumhurbaşkanı Kararı`, `10382` (o sayıda kanun yoktur). */
  diger: string | null;
  /** `gun`: hücrede yazan karar günü. */
  aym: { esas: string; karar: string; gun: string | null } | null;
  /** Değişen maddeler hücresi; boşsa (`—`) null. */
  maddeler: string | null;
  gun: string | null;
  /** Yürürlük hücresi; okunamadıysa null. */
  metin: string | null;
};

const HUCRE_AZAMI = 600;
/** Başlık satırlara bölünmüş olabilir: `… EK VE DEĞİŞİKLİK GETİREN` / `MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ` / `GÖSTERİR LİSTE`. */
const BASLIK = /DEĞİŞİKLİK\s+(?:GETİREN|YAPAN)[^]{0,200}?YÜRÜRLÜĞE\s+GİRİŞ\s+TARİH[^]{0,60}?(?:LİSTE|ÇİZELGE|TABLO|CETVEL)[^\n]*/u;
/** Başlığı olmayan çizelge sütun adlarıyla başlar (7082–7090, 244). */
const SUTUN_ADLARI = /(?:^|\n)\s{0,3}Değiştiren\s{1,3}(?:Kanun|KHK)[^]{0,150}?Numarası\s{0,3}\n[^]{0,150}?Yürürlüğe\s{1,3}Giriş\s{1,3}Tarihi/u;
const NUMARA = /^(?:(khk)\s?[/\-–—. ]\s?)?(\d{1,5})(?: sayılı (?:kanun|khk))?(?:\s?\(.{1,60}\))?$/u;
/** Kanun numaraları bugün 7.600'ün altındadır; bundan büyük sayı Cumhurbaşkanı kararınındır. */
const KANUN_NO_SINIRI = 8000;
const BASKA_DUZENLEME = /^(?:\d{1,4}\/)?\d{1,5} sayılı (?:cumhurbaşkan|bakanlar kurulu|tebliğ|karar)/u;
/** Hücreleri birleşmiş bozuk satır: `7491 13, 59 28/12/2023 98, 102`. */
const BOZUK_SATIR = /^(\d{3,5}) .*\d{1,2}\/\d{1,2}\/\d{4}/u;
/** Yürürlük hücresinin alt satıra düşen devamı: `dokuz ay sonra`, `(6/7/2023)`. */
const DEVAM = /^(?:\((?!\d{1,3}\))|(?:tarihinden?|itibaren|geçerli|üzere|sonra|başlayarak|\p{L}{2,7} (?:ay|yıl|gün|hafta)|\d{1,3} (?:ay|yıl|gün))(?!\p{L}))/u;
const MAHKEME = /^(?:iptal ?:? ?)?(?:ana(?:yasa)?[\s.]{0,3}mah|aym(?!\p{L}))/u;
/** Yürürlük günü; kararın kendi günü (`29/1/2012 tarihli ve …`) değil. */
const yururlukGunu = (h: string): boolean => GUNLU.test(h) && !h.includes("tarihli");
const ESAS_KARAR = /(\d{4}\/\d{1,4})[^\d]{1,20}(\d{4}\/\d{1,4})/u;
const GUN = "(\\d{1,2})\\s?[./]\\s?(\\d{1,2})\\s?[./]\\s?(\\d{4})";
const YALNIZ_GUN = new RegExp(`^\\(?${GUN}\\)?\\.?$`, "u");
const SONDAKI_GUN = new RegExp(`\\(${GUN}\\)\\.?$`, "u");
const GUNLU = new RegExp(`^\\(?${GUN}|${GUN}\\)?(?: tarihinde)?\\.?$`, "u");
const TARIHLI = new RegExp(GUN, "u");
const KARAR_GUNU = new RegExp(`${GUN}\\s{1,3}tarih`, "u");
const TARIHSIZ_YURURLUK = /(?:tarihinde|tarihte|yayımında|başında|başlayarak|itibaren|(?:ay|yıl|gün) sonra)\.?$/u;
/** Eski düzenin sıra numarası; noktasızı yalnız öncekini izliyor ve ardında kanun numarası varsa sayılır. */
const SIRA_NO = /^(\d{1,3})(\.?)$/u;
/** Büyük harfle yazılmış madde hücresinin sözleri (`EK MADDE 6, GEÇİCİ MADDE 13`, `EK (I) SAYILI CETVEL`): başka söz taşımayan hücre, yalnız rakamsa da, başlık değildir. */
const MADDE_SOZU = /(?<!\p{L})(?:EK|GEÇİCİ|MUVAKKAT|MÜKERRER|MADDE(?:LER)?|VE|İLA|SAYILI|CETVEL|TARİFE|TABLO|LİSTE|[IVX]+|\p{L})(?!\p{L})/gu;
const BOS = /^[\s\-–—.]*$/u;
/** Ayraçlı günü maddenin parçası olan hücre: `Geçici Madde 5 (1/7/2012)`. */
const GUNLU_MADDE = new RegExp(`^(?:(?:ek|geçici|muvakkat|mükerrer) ){0,2}madde \\d[^()]{0,40}\\(${GUN}\\)$`, "u");
/** Çizelgeden sonra gelen cetvelin başlığı: `EK (I) SAYILI CETVEL VE (II) SAYILI LİSTE`. */
const EK_CETVEL = /^EK(?!\p{L}).{0,80}(?:CETVEL|LİSTE)/u;

function gunYaz(g: string | undefined, a: string | undefined, y: string | undefined): string | null {
  if (g === undefined || a === undefined || y === undefined) return null;
  const t = `${y}-${a.padStart(2, "0")}-${g.padStart(2, "0")}`;
  return gunMu(t) && Number(y) >= ILK_YIL ? t : null; // `1/3/1875`: yazım hatası
}

const gunTasir = (h: string | undefined): boolean => h !== undefined && (TARIHLI.test(h) || TARIHSIZ_YURURLUK.test(trKucuk(h)));

/** Kaynağın ayrı alanda verdiği çizelge (`kaynak_veri.degisiklik_tablosu`) satır, `|` ya da sekme ile, belki JSON olarak bölünmüştür: biçimi hücre satırlarına indirilir. */
function hucreler(ham: string): string[] {
  let metin = ham;
  if (/^\s*[[{]/.test(ham)) {
    try {
      const yapraklar: string[] = [];
      const gez = (v: unknown): void => {
        if (typeof v === "string" || typeof v === "number") yapraklar.push(String(v));
        else if (v !== null && typeof v === "object") Object.values(v).forEach(gez);
      };
      gez(JSON.parse(ham));
      metin = yapraklar.join("\n");
    } catch {
      // JSON değil: düz metin
    }
  }
  return metin.split(/[\n|\t]/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s !== "" && !/^:?-{3,}:?$/.test(s));
}

/** `tamMetin`in içindeki çizelge (başlığından sonrası); yoksa null. */
export function cizelgeyiBul(tamMetin: string): string | null {
  // Büyük harf dönüşümü `ß` dışında uzunluğu değiştirmez; başlık yalnız büyük harfli yazılır, dönüşüme gerek yoktur.
  const m = BASLIK.exec(tamMetin) ?? SUTUN_ADLARI.exec(tamMetin);
  return m === null ? null : tamMetin.slice(m.index + m[0].length);
}

/** Düzenlemesi okunamayan satır. */
const ADSIZ = { kanun_no: null, diger: null, aym: null } as const;

/** `supheli`: madde sayılan ama başka bir kanunun numarası da olabilecek sayı. */
type Hucre = { gun: boolean; h: string; supheli?: boolean };
type Oge = Pick<CizelgeSatiri, "maddeler" | "gun" | "metin">;
const birlestir = (h: readonly string[]): string | null => (h.length === 0 ? null : h.join(" | ").slice(0, HUCRE_AZAMI));

/**
 * Hücreler hangi düzende: `madde` önde (olağan), `gun` önde (eski düzen: `5378 | 7/7/2005 | 7/7/2005 | 108`) ya da `belirsiz`. Günle başlayan satır eski düzende de olabilir, ilk madde hücresi boş da: eski düzen
 * sayılması için her maddenin önünde iki gün hücresi bulunmalı ve satır maddeyle bitmelidir; günle biten satır ise sıra numarası ya da yinelenen günü yoksa olağandır.
 */
function duzen(icerik: readonly Hucre[], numarali: boolean): "madde" | "gun" | "belirsiz" {
  if (icerik[0]?.gun !== true || icerik.every((x) => x.gun)) return "madde";
  if (icerik.at(-1)!.gun) return icerik[1]!.gun && (numarali || icerik[0].h === icerik[1]!.h) ? "belirsiz" : "madde";
  return icerik.every((x, i) => !x.gun || icerik[i - 1]?.gun === true || icerik[i + 1]?.gun === true) ? "gun" : "belirsiz";
}

/** Bir kanunun hücrelerini satırlarına böler. İki gün sütunu aynı günü taşıyorsa gün odur; ayrıysa hangisinin yürürlük olduğu bilinmez, null kalır. Düzeni belirsizse madde ile gün ayrı satırlarda, gün null verilir. */
function obekle(icerik: readonly Hucre[], numarali: boolean): Oge[] {
  const d = duzen(icerik, numarali);
  const obekler: Hucre[][] = [];
  for (const [i, x] of icerik.entries()) {
    const once = icerik[i - 1];
    if (once === undefined || (x.gun !== once.gun && (d === "belirsiz" || x.gun === (d === "gun")))) obekler.push([x]);
    else obekler.at(-1)!.push(x);
  }
  const supheli = icerik.findIndex((x) => x.supheli === true);
  let okunan = 0;
  return obekler.map((o) => {
    okunan += o.length;
    const gunler = [...new Set(o.filter((x) => x.gun).map((x) => x.h))];
    const kesin = gunler.length === 1 && d !== "belirsiz" && (supheli === -1 || okunan <= supheli);
    const g = kesin ? (YALNIZ_GUN.exec(gunler[0]!) ?? SONDAKI_GUN.exec(gunler[0]!)) : null;
    return { maddeler: birlestir(o.filter((x) => !x.gun && !BOS.test(x.h)).map((x) => x.h)), gun: g === null ? null : gunYaz(g[1], g[2], g[3]), metin: birlestir(gunler) };
  });
}

/**
 * Çizelgenin satırları, yazıldığı sırayla. `bilinenler`: kanunun notlarında geçen değiştiren kanun numaraları; `sonMadde`: kanunun en büyük madde numarası. İkisi, tek başına duran sayının yeni bir kanun mu yoksa madde
 * numarası mı olduğunu ayırır (`4444` satırında `85` maddedir): ayırt edilemeyen sayı madde sayılır.
 */
export function cizelgeOku(ham: string, bilinenler: ReadonlySet<string>, sonMadde: number): CizelgeSatiri[] {
  const satirlar: CizelgeSatiri[] = [];
  let acik: Pick<CizelgeSatiri, "kanun_no" | "aym" | "diger"> | null = null;
  /** Açık kanunun hücreleri, yazıldığı sırayla. */
  let icerik: Hucre[] = [];
  /** Son madde ile gün öbeğinde ne var: sıradaki sayının madde mi yeni kanun mu olduğu buna bakılarak seçilir. */
  let obek = { madde: false, gun: false };
  /** Satır sıra numarasıyla açıldı: günü öndedir. `sira`: son görülen sıra numarası. */
  let numarali = false;
  let sira = 0;
  const kapat = (): void => {
    const ad = acik === null ? null : (acik.kanun_no ?? acik.diger ?? acik.aym?.karar ?? null);
    if (acik !== null && ad !== null && icerik.length > 0) for (const o of obekle(icerik, numarali)) satirlar.push({ ...acik, ...o });
    else if (acik !== null && acik.aym !== null) satirlar.push({ ...acik, maddeler: null, gun: null, metin: null });
    // Düzenlemesi ya da hücresi okunamayan satır.
    else if (acik !== null || numarali) {
      const yazilan = (gun: boolean): string[] => [...new Set(icerik.filter((x) => x.gun === gun && !BOS.test(x.h)).map((x) => x.h))];
      satirlar.push({ ...ADSIZ, maddeler: birlestir([...(ad === null ? [] : [ad]), ...yazilan(false)]), gun: null, metin: birlestir(yazilan(true)) });
    }
    acik = null;
    numarali = false;
    icerik = [];
    obek = { madde: false, gun: false };
  };
  const ac = (yeni: NonNullable<typeof acik>): void => {
    const siradan = acik === null && numarali;
    if (siradan) numarali = false;
    kapat();
    acik = yeni;
    numarali = siradan;
  };
  const kanunGibi = (h: string | undefined): boolean => {
    if (h === undefined) return false;
    const no = NUMARA.exec(trKucuk(h));
    return no === null ? BASKA_DUZENLEME.test(trKucuk(h)) || MAHKEME.test(trKucuk(h)) : no[1] !== undefined || bilinenler.has(no[2]!) || Number(no[2]) > sonMadde;
  };
  const hepsi = hucreler(ham);
  /** Eski düzenin sıra numarası mı (`3.`): ardında kanun numarası vardır ya da öncekini izler. Günü henüz gelmemiş satırda aynı yazım madde numarası olabilir (`6111 | 6. | 25/2/2011`). */
  const siraMi = (no: RegExpExecArray, i: number): boolean => {
    const n = Number(no[1]);
    const kanunOnunde = kanunGibi(hepsi[i + 1]);
    const izler = n === sira + 1 && (sira > 0 || acik === null);
    if (n === 0 || (no[2] === "" && !(kanunOnunde && izler))) return false;
    if (acik === null) return kanunOnunde || izler;
    // Hiç sıra numarası görülmediyse sayı satırın kendi hücresidir.
    if (icerik.some((x) => x.gun)) return (sira > 0 || n === 1) && (kanunOnunde || izler);
    return numarali && (icerik.length > 0 ? kanunOnunde || izler : kanunOnunde && izler);
  };
  /** Önceki hücrenin devamı olarak okunan son hücre. */
  let atlanan = -1;
  for (const [i, h] of hepsi.entries()) {
    if (i <= atlanan) continue;
    const k = trKucuk(h);
    const siraNo = SIRA_NO.exec(h);
    if (siraNo !== null && siraMi(siraNo, i)) {
      kapat();
      numarali = true;
      sira = Number(siraNo[1]);
      continue;
    }
    const no = NUMARA.exec(k);
    const kanunNo = no === null ? null : `${no[1] === undefined ? "" : "KHK-"}${no[2]}`;
    const buyuk = Number(no?.[2]) > sonMadde;
    // `KHK/700` ve `5838 sayılı Kanun` madde olamaz. Yürürlüğü okunamayan satırdan sonra çıplak sayı yalnız dört haneliyse ve madde olamayacaksa yeni satır açar.
    const kanunOlabilir = no !== null && (bilinenler.has(no[2]!) || buyuk);
    if (no !== null && (no[1] !== undefined || k.includes("sayılı") || (acik === null || obek.gun ? kanunOlabilir : buyuk && no[2]!.length >= 4))) {
      ac(no[1] === undefined && Number(no[2]) > KANUN_NO_SINIRI ? { kanun_no: null, aym: null, diger: h } : { kanun_no: kanunNo, aym: null, diger: null });
      continue;
    }
    if (BASKA_DUZENLEME.test(k)) {
      ac({ kanun_no: null, aym: null, diger: h.slice(0, 80) });
      continue;
    }
    const bozuk = BOZUK_SATIR.exec(k);
    if (bozuk !== null && (bilinenler.has(bozuk[1]!) || Number(bozuk[1]) > sonMadde)) {
      // Sonraki numaraya dek hangi hücrenin kimin olduğu bilinmez.
      ac({ ...ADSIZ });
      icerik = [{ gun: false, h }];
      obek = { madde: true, gun: true };
      continue;
    }
    if (MAHKEME.test(k)) {
      // Kararın sayısı alt satırlara düşmüş olabilir: `Anayasa Mahkemesinin` / `29/1/2012 tarihli ve E:2011/106,` / `K:2012/192 sayılı … kararı`; başka satırın hücresine gelince aranmaz.
      let yazi = k;
      let e = ESAS_KARAR.exec(yazi);
      for (let j = i + 1; e === null && j <= i + 2 && j < hepsi.length && !kanunGibi(hepsi[j]) && !yururlukGunu(trKucuk(hepsi[j]!)); j++) {
        yazi += ` ${trKucuk(hepsi[j]!)}`;
        e = ESAS_KARAR.exec(yazi);
        if (e !== null) atlanan = j;
      }
      const g = KARAR_GUNU.exec(yazi);
      // İlk satırdan önce sayısı da rakamı da olmayan hücre sütun adıdır; sonra sayısı okunamayan karardır.
      if (e !== null || /\d/.test(k) || satirlar.length > 0 || acik !== null || numarali) ac({ kanun_no: null, aym: e === null ? null : { esas: e[1]!, karar: e[2]!, gun: g === null ? null : gunYaz(g[1], g[2], g[3]) }, diger: null });
      continue;
    }
    // Sıra numarasının ardındaki düzenleme tanınmadı ya da numarası okunamayan satırın gününe gelindi.
    if (acik === null && numarali) acik = { ...ADSIZ };
    else if (acik === null && yururlukGunu(k)) {
      acik = { ...ADSIZ };
      if (i > 0) icerik = [{ gun: false, h: hepsi[i - 1]! }];
    }
    if (acik === null) continue; // sütun adları
    // Dipnot bloğu ya da başka bir başlık çizelgeyi bitirir.
    if (obek.gun && EK_CETVEL.test(h) && !gunTasir(hepsi[i + 1])) break;
    if (/^\[\d{1,3}\] /.test(h) || (h.length > 25 && h === trBuyuk(h) && !TARIHLI.test(h) && /\p{L}/u.test(h.replace(MADDE_SOZU, "")))) break;
    const son = icerik.at(-1);
    if (obek.gun && son?.gun === true && DEVAM.test(k)) {
      son.h += ` ${h}`;
      continue;
    }
    // Günü cümle içinde geçen hücre (`Yayımı olan 30/12/1988 tarihini takip eden aybaşı`) yürürlüktür: madde sayılırsa sonraki günler bu satıra yapışır.
    const gunluMadde = !obek.madde && GUNLU_MADDE.test(k);
    const gun = (!gunluMadde && (GUNLU.test(k) || (!obek.gun && TARIHLI.test(k)))) || ((obek.madde || (numarali && son === undefined)) && !obek.gun && TARIHSIZ_YURURLUK.test(k));
    if (!gun && obek.gun && !numarali) obek = { madde: false, gun: false };
    // Günü boş satırdan sonra gelen üç haneli sayı (`108 | 903 | 5`) sonraki kanun olabilir.
    const sonraki = !numarali && son?.gun === false && /^\d{3,}$/.test(h);
    icerik.push({ gun, h, supheli: !gun && (sonraki || (kanunOlabilir && (icerik.length > 0 || (buyuk && no[2]!.length >= 3)))) });
    obek = gun ? { ...obek, gun } : { ...obek, madde: true };
  }
  kapat();
  return satirlar;
}
