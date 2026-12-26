// Bir kararın sayıma giren bilgisi (tasarım 2026-12-23 §6.2): sonuç türü, tarih, daire, karşı oy ve ANILAN maddeler. Saf: ağ, depo ve saat yok.
//
// - Madde «anılan»dır: kararın ona gerçekten dayanıp dayanmadığı güvenle ayrılamıyor (`olurluk.md` §3, %62).
// - `maddeler`, `usul`, `degistiren` ve `karsi_oy_maddeler` ayrıktır. Bir yerde değiştiren, başka yerde kendisi uygulanan madde `maddeler`dedir: bütün anışlarına bakılır (`degistirenler`). `suc` ve
//   `eski_kanun_olabilir` ayrı küme değil, bunların içinden işarettir.
// - Kararın kapanışından sonra yazılanlar (karşı oy, ek görüş, eklenmiş ilam, elektronik imza notu) çoğunluğun sözü değildir: yalnız orada geçen madde `karsi_oy_maddeler`dedir. Maddesi yazılmamış
//   değiştiren kanun yalnız gövdede aranır.
// - Kısa madde aralığı ("344-347") her maddesiyle sayılır; açılmayan aralığın iki ucu sayılır, kendisi `acilmayan_aralik`tadır.
// - Karar kanundan eskiyse madde hiçbir kümeye girmez, `eski_kanun_atildi`da sayılır. Ölçüt yürürlük günüdür (`yururluk-gunu.ts`, 13 kanun), orada yoksa kabul yılı (`kanun-kabul-yili.ts`). İkisinde de
//   yoksa ya da kararın tarihi okunamıyorsa madde kalır, `kabul_yili_denetlenmedi`de sayılır.
//   Bilinen sınır: yürürlükten önce yeni kanunu NUMARASIYLA anan karar da (12 Nisan 2005'te «5237 sayılı TCK'nın 7. maddesi») atılanlardadır.
// - Sayaçların birimi karar içinde tekil madde anahtarıdır; `baglanamayan_madde`de ayıklayıcının sayısı, `acilmayan_aralik`ta aralık.
//
// Süre: karar başına işin neredeyse hepsi `atiflariAyiklaDetay` ile `hukumCoz`dadır. Atıflar ikinci kez ancak açılacak aralık, kapanıştan sonra numara ya da başka yerde de geçen değiştiren madde varsa okunur.

import { atifAnahtari, atiflariAyiklaDetay, type AtifAyiklamaSonucu } from "../../atif-ayikla";
import { arsivDaireAnahtari, yargitayAlani } from "../../daire-normal";
import { kararKanundanEskiMi } from "../../dayanak/kanun-kabul-yili";
import { YURURLUK_GUNU } from "../../dayanak/yururluk-gunu";
import { hukumCoz } from "../../hukum-ozeti";
import { sonucMahkemesi, sonucTuru, type SonucMahkemesi } from "../../sonuc-turu";
import { Tarih, type SonucTuru } from "../../tipler";
import { trKucuk } from "../../turkce";
import { KAYNAK_TURU, type KorpusKaynagi } from "../soguk";
import type { SogukKunye } from "../tipler";
import { ARDI_AZAMI, degistirenMi, MADDESIZ_DEGISTIREN, sucMaddesiOlabilir, USUL_KANUNLARI, usulMu } from "./usul-maddeleri";

/** Madde anahtarı `"6098/352"`, `"6100/geçici 3"`, `"5510/7/A"` (kanun ilk `/`dan öncesidir); hepsi karar başına tekil, metindeki sırayla. */
export type KararKaydi = {
  tur: SonucTuru;
  /** `YYYY-AA-GG`; künyedeki tarih takvimde yoksa `null`. */
  tarih: string | null;
  /** `diger`: ilk derece. Sonuç dağılımına girmez (kabulünün türü yoktur), ayrı sayılır. `taninmadi`: künyenin kaynağı beş korpus kaynağından biri değil; türü okunmaz. */
  mahkeme: SonucMahkemesi | "taninmadi";
  /** `arsivDaireAnahtari`; adı yazılmamış birimde (AYM norm denetimi) mahkemenin adı. */
  daire: string;
  /** `null`: okunamadı, «yok» demek değildir. */
  karsi_oy: boolean | null;
  /** Gövdede anılan, usul ve değiştiren kanun dışındaki maddeler. */
  maddeler: string[];
  usul: string[];
  /** Değiştiren kanunun maddesi; maddesi yazılmamışsa yalnız numarası (`"7499"`). */
  degistiren: string[];
  /** Yalnız kararın kapanışından sonra geçen maddeler (usul kanunları dahil). */
  karsi_oy_maddeler: string[];
  /** Ceza kararının künyesindeki suç maddeleri; `maddeler`in içindendir. Künyedeki hüküm satırından gelir: alt mahkemenin uyguladığı maddedir. */
  suc: string[];
  /** `maddeler` ve `usul`den, kararda kanun numarası yazmayan ve kanunun ilk beş yılına düşenler: aynı adlı eski kanun anılıyor olabilir. */
  eski_kanun_olabilir: string[];
  eski_kanun_atildi: number;
  kabul_yili_denetlenmedi: number;
  /** Kanunu anlaşılmayan madde anışı. */
  baglanamayan_madde: number;
  /** Değiştiren kanun mu diye bakılamayan madde: sözü metinde yeniden bulunamadı. `maddeler`de kalır. */
  yeri_bulunamayan: number;
  /** Ortası sayılmayan madde aralığı: 10 maddeden uzun, önekli ya da harfli, ikinci ucu fıkralı ("3-5/1"), tireli listeye benzeyen. */
  acilmayan_aralik: number;
  /** Atıfların hepsi okunmadı (200 bin karakterden uzun metin ya da 100'den çok atıf). */
  atif_kesildi: boolean;
};

// --- atıflar ve madde aralıkları -----------------------------------------------------------------------------------------

type Okuma = { a: AtifAyiklamaSonucu; metin: string; acilmayan: number };
/** Madde anahtarı → kanunu, maddesi ve sözleri (her fıkranın ayrı atıfı vardır). */
type Anilanlar = Map<string, { no: string; madde: string; sozler: string[] }>;

function anilanlar({ atiflar, yerler }: AtifAyiklamaSonucu): Anilanlar {
  const c: Anilanlar = new Map();
  for (const a of atiflar) {
    if (a.tur !== "kanun") continue;
    const anahtar = `${a.no}/${a.madde}`;
    const soz = yerler.get(atifAnahtari(a)) ?? "";
    const onceki = c.get(anahtar);
    if (onceki === undefined) c.set(anahtar, { no: a.no, madde: a.madde, sozler: [soz] });
    else onceki.sozler.push(soz);
  }
  return c;
}

/** Aralık en çok bu kadar maddeyse (iki uç dahil) açılır. */
export const ARALIK_AZAMI = 10;
/**
 * "344-347", "344. ila 347.", "344'üncü ilâ 347'nci", "49 ile 52. maddeleri arasında". İkinci uç ileri bakışta okunur: "50-51-53"te 51 iki çifte de girer. "49/2-3" (fıkra), "2015/2-5" ve "12-15.05.2015"
 * tutmaz. Gruplar: uç, harfi, «ile», uç, harfi.
 */
const ARALIK =
  /(?<![\d/]|\d\.)(\d{1,4})(\/\p{L}(?!\p{L}))?(?:['’]?\s?[ıiuü]?nc[ıiuü])?\.?\s?(?:[-–—]\s?|il[aâ]\s|(ile)\s(?=\d{1,4}\.?\s?(?:['’]?\p{L}{2,4}\s)?maddeler\p{L}{0,6}\saras))(?=(\d{1,4})(?!\d|\.\d)(\/\p{L}(?!\p{L}))?)/gu;
const ONEK = /(?<!\p{L})(ek|geçici|mükerrer|muvakkat)\s(?:madde(?:ler)?\s)?$/u;

/**
 * Atıfları okur; kısa aralıkların ortadaki maddelerini de. Aralık metinde "344-345-346-347" diye açılıp yeniden okutulur: hangi kanunun maddeleri olduğuna yine ayıklayıcı karar verir. Yalnız iki ucu aynı
 * kanunun maddesi olarak okunmuş aralığa bakılır.
 */
function atiflariOku(metin: string): Okuma {
  const a = atiflariAyiklaDetay(metin);
  const ciftler = [...metin.matchAll(ARALIK)].filter((m) => Number(m[4]) - Number(m[1]) > 1); // bitişik iki maddenin ortası, ters aralığın kendisi yoktur
  if (ciftler.length === 0) return { a, metin, acilmayan: 0 };
  const okunan = anilanlar(a);
  const kanunlar = new Set([...okunan.values()].map((x) => x.no));

  const acilmayan = new Set<string>();
  const acilan: { bas: number; son: number; ilk: number; son_madde: number; nolar: string[] }[] = [];
  for (const m of ciftler) {
    const [soz, ilk, ilkHarf, ile, son, sonHarf] = m as unknown as [string, string, string | undefined, string | undefined, string, string | undefined];
    const onek = ONEK.exec(trKucuk(metin.slice(Math.max(0, m.index - 24), m.index)))?.[1];
    const uc = (n: string, harf: string | undefined): string[] => (onek !== undefined ? [`${onek} ${n}`] : harf === undefined ? [n] : [n, `${n}${harf.toUpperCase()}`]);
    const nolar = [...kanunlar].filter((no) => [uc(ilk, ilkHarf), uc(son, sonHarf)].every((l) => l.some((x) => okunan.has(`${no}/${x}`))));
    if (nolar.length === 0) continue;
    const [x, y] = [Number(ilk), Number(son)];
    const ardi = metin.slice(m.index + soz.length + son.length);
    const liste = /\d\s?[-–—]\s?$/u.test(metin.slice(Math.max(0, m.index - 4), m.index)) || /^\s?[-–—]\s?\d/u.test(ardi); // "50-52-53"
    const fikrali = /^\/\d/u.test(ardi); // "3-5/1": 3 ile 5/1 de olabilir
    if (onek !== undefined || ilkHarf !== undefined || sonHarf !== undefined || ile !== undefined || liste || fikrali || y - x >= ARALIK_AZAMI) acilmayan.add(`${ilk}-${son}`);
    else acilan.push({ bas: m.index, son: m.index + soz.length, ilk: x, son_madde: y, nolar });
  }
  if (acilan.length === 0) return { a, metin, acilmayan: acilmayan.size };

  let acik = "";
  let yazilan = 0;
  const ortasi = (x: { ilk: number; son_madde: number }): number[] => Array.from({ length: x.son_madde - x.ilk - 1 }, (_, i) => x.ilk + 1 + i);
  for (const x of acilan) {
    acik += `${metin.slice(yazilan, x.bas)}${[x.ilk, ...ortasi(x)].join("-")}-`;
    yazilan = x.son;
  }
  acik += metin.slice(yazilan);
  const yeni = atiflariAyiklaDetay(acik);
  const yeniOkunan = anilanlar(yeni);
  for (const x of acilan) if (!x.nolar.some((no) => ortasi(x).every((n) => yeniOkunan.has(`${no}/${n}`)))) acilmayan.add(`${x.ilk}-${x.son_madde}`);
  return { a: yeni, metin: acik, acilmayan: acilmayan.size };
}

// --- kanunun yaşı --------------------------------------------------------------------------------------------------------

/** `dayanak/durum.ts` `ESKI_AD_YILI` ile aynıdır. */
export const ESKI_AD_YILI = 5;
/** Yürürlük günü bilinen kanunların metindeki numarası; esas ve karar numarasının parçası (`2012/6102`) sayılmaz. */
const NUMARASI: ReadonlyMap<string, RegExp> = new Map([...YURURLUK_GUNU.keys()].map((no) => [no, new RegExp(`(?<![\\d/])${no}(?!\\d)`)]));

/** Karar, numaranın ya da adın gösterdiği kanundan eski mi? `null`: denetlenemedi. */
function kanundanEskiMi(no: string, tarih: string | null): boolean | null {
  if (tarih === null) return null;
  const gun = YURURLUK_GUNU.get(no);
  return gun === undefined ? kararKanundanEskiMi(no, tarih) : tarih < gun;
}

function eskiKanunOlabilir(no: string, tarih: string | null, metin: string): boolean {
  const gun = YURURLUK_GUNU.get(no);
  return gun !== undefined && tarih !== null && tarih < `${Number(gun.slice(0, 4)) + ESKI_AD_YILI}${gun.slice(4)}` && !NUMARASI.get(no)!.test(metin);
}

// --- değiştiren kanun ------------------------------------------------------------------------------------------------------

/** Kısaltılmış sözün iki ucu arasında bakılan karakter. */
export const KISALTILAN_AZAMI = 600;
/** Aynı madde bu kadar ayrı yazımla hep değiştiren olarak geçtiyse daha fazlasına bakılmaz. */
export const YAZIM_AZAMI = 5;

/** Sözün değiştiren kanun olarak geçtiği yerler. `false`: bir geçişi öyle değil; `null`: sözü metinde bulunamadı. `duz`: boşlukları teklenmiş metin. */
function degistirenYerleri(soz: string, duz: string): [number, number][] | false | null {
  const [ilk = "", ...kalan] = soz.split(" … "); // uzun sözün ortası kısaltılmıştır
  const sonu = kalan.at(-1) ?? "";
  if (ilk === "") return null;
  const yerler: [number, number][] = [];
  for (let i = duz.indexOf(ilk); i >= 0; i = duz.indexOf(ilk, i + ilk.length)) {
    let son = i + ilk.length;
    if (sonu !== "") {
      const j = duz.slice(son, son + KISALTILAN_AZAMI).indexOf(sonu);
      if (j < 0) continue;
      son += j + sonu.length;
    }
    if (!degistirenMi(trKucuk(duz.slice(duz.lastIndexOf(" ", son - 1) + 1, son + ARDI_AZAMI)))) return false;
    yerler.push([i, son]);
  }
  return yerler.length === 0 ? null : yerler;
}

/** Yerlerdeki madde numarasını okunmaz kılar; metnin geri kalanı ve uzunluğu değişmez. */
function numarayiSil(duz: string, silinecek: readonly { numara: RegExp; yer: readonly [number, number] }[]): string {
  const uzunluklar = new Map<number, number>(); // başı → uzunluğu; metin bir kez kurulur (geçiş sayısı binleri bulabilir)
  for (const { numara, yer } of silinecek) for (const m of duz.slice(yer[0], yer[1]).matchAll(numara)) uzunluklar.set(yer[0] + m.index, m[0].length);
  let c = "";
  let yazilan = 0;
  for (const [bas, uzunluk] of [...uzunluklar].sort((a, b) => a[0] - b[0])) {
    c += duz.slice(yazilan, bas) + "ø".repeat(uzunluk);
    yazilan = bas + uzunluk;
  }
  return c + duz.slice(yazilan);
}

/**
 * Her anışı değiştiren kanun olan maddeler. Ayıklayıcı madde ve fıkra başına tek söz verir; başka yazımla anılmış olabilir. Bulunan anışların numarası silinir ve metin yeniden okunur: madde hâlâ çıkıyorsa
 * o anışa da bakılır. Numarası başka yerde geçmeyen madde için yeniden okunmaz (olağan durum).
 */
function degistirenler(anilan: Anilanlar, ilkDuz: string): { degistiren: ReadonlySet<string>; yeri_bulunamayan: number } {
  const degistiren = new Set<string>();
  let yeri_bulunamayan = 0;
  let duz = ilkDuz;
  let aday = new Map([...anilan].filter(([, { no, madde }]) => !usulMu(no, madde)));
  for (let yazim = 1; ; yazim++) {
    const silinecek: { madde: string; numara: RegExp; yer: [number, number] }[] = [];
    for (const [anahtar, { madde, sozler }] of aday) {
      const yerler = sozler.map((s) => degistirenYerleri(s, duz));
      if (yerler.includes(false) || yerler.includes(null)) {
        if (!yerler.includes(false)) yeri_bulunamayan++;
        degistiren.delete(anahtar);
        continue;
      }
      degistiren.add(anahtar);
      const numara = new RegExp(`(?<!\\d)${/\d+/.exec(madde)?.[0] ?? madde}(?!\\d)`, "g");
      for (const y of yerler) for (const yer of y as [number, number][]) silinecek.push({ madde: anahtar, numara, yer });
    }
    if (silinecek.length === 0) break;
    duz = numarayiSil(duz, silinecek);
    const numaralar = new Map(silinecek.map((x) => [x.madde, x.numara])); // madde başına bir arama
    const kalan = new Set([...numaralar].filter(([, numara]) => duz.search(numara) >= 0).map(([anahtar]) => anahtar));
    if (kalan.size === 0) break;
    const yeni = anilanlar(atiflariAyiklaDetay(duz));
    aday = new Map([...yeni].filter(([anahtar]) => kalan.has(anahtar)));
    if (yazim === YAZIM_AZAMI) {
      for (const anahtar of aday.keys()) degistiren.delete(anahtar);
      yeri_bulunamayan += aday.size;
      break;
    }
  }
  return { degistiren, yeri_bulunamayan };
}

// --- kayıt ---------------------------------------------------------------------------------------------------------------

type Kumeler = Omit<KararKaydi, "tur" | "tarih" | "mahkeme" | "daire" | "karsi_oy" | "suc">;

/** Kapanıştan sonraki yazıda madde numarası olabilecek sayı var mı? "12.11.2024" ve "2024/71" atıfları yeniden okutmaz; "362/1" okutur. */
const NUMARA_IZI = /(?<![\d/]|\d\.)(?!\d{4}\/\d)\d{1,4}(?!\d|\.\d)/u;

/** Kapanıştan sonraki yazı atıf taşıyor mu? Önce yalnız o yazı okunur: çoğu imza satırıdır ve bütün metni yeniden okutmaya değmez. Kanunu gövdede tanımlanmış kısaltma ("ÖEK'nin 70. maddesi") çözülemeyen sayılır. */
function atifTasir(ardi: string): boolean {
  if (!NUMARA_IZI.test(ardi)) return false;
  const a = atiflariAyiklaDetay(ardi);
  return a.cozulemeyenKanunMaddesi > 0 || a.atiflar.some((x) => x.tur === "kanun");
}

function kumele(metin: string, govdeSonu: number, tarih: string | null): Kumeler {
  const govde = atiflariOku(metin.slice(0, govdeSonu));
  const ardi = metin.slice(govdeSonu);
  const butun = atifTasir(ardi) ? atiflariOku(govde.metin + ardi) : govde; // gövdeyle birlikte: kısaltma gövdede tanımlanmış olabilir
  const c: Kumeler = {
    maddeler: [],
    usul: [],
    degistiren: [],
    karsi_oy_maddeler: [],
    eski_kanun_olabilir: [],
    eski_kanun_atildi: 0,
    kabul_yili_denetlenmedi: 0,
    baglanamayan_madde: butun.a.cozulemeyenKanunMaddesi,
    yeri_bulunamayan: 0,
    acilmayan_aralik: butun.acilmayan,
    atif_kesildi: [govde.a, butun.a].some((a) => a.metinKesildi || a.atifTavaniAsildi),
  };
  /** Kanunun yaşına bakar; madde kalıyorsa `true`. */
  const kalirMi = (no: string): boolean => {
    const eski = kanundanEskiMi(no, tarih);
    if (eski === true) c.eski_kanun_atildi++;
    else if (eski === null) c.kabul_yili_denetlenmedi++;
    return eski !== true;
  };
  const anilan = anilanlar(govde.a);
  const duz = govde.metin.replace(/\s+/g, " ");
  const { degistiren, yeri_bulunamayan } = degistirenler(anilan, duz);
  c.yeri_bulunamayan = yeri_bulunamayan;
  const eskiOlabilir = new Map<string, boolean>(); // metin kanun başına bir kez taranır
  for (const [anahtar, { no, madde }] of anilan) {
    if (!kalirMi(no)) continue;
    if (degistiren.has(anahtar)) {
      c.degistiren.push(anahtar);
      continue;
    }
    (usulMu(no, madde) ? c.usul : c.maddeler).push(anahtar);
    let supheli = eskiOlabilir.get(no);
    if (supheli === undefined) eskiOlabilir.set(no, (supheli = eskiKanunOlabilir(no, tarih, metin)));
    if (supheli) c.eski_kanun_olabilir.push(anahtar);
  }
  const maddeli = new Set([...anilan.values()].map((x) => x.no));
  for (const no of new Set([...trKucuk(duz).matchAll(MADDESIZ_DEGISTIREN)].map((m) => m[1]!))) if (!maddeli.has(no) && !USUL_KANUNLARI.has(no) && kalirMi(no)) c.degistiren.push(no);
  if (butun !== govde) for (const [anahtar, { no }] of anilanlar(butun.a)) if (!anilan.has(anahtar) && kalirMi(no)) c.karsi_oy_maddeler.push(anahtar);
  return c;
}

/** Künyede yazılı suç maddeleri. Künye ayrıca okunur (aynı madde gövdede de anılmış olabilir, atıfın yeri tek başına yetmez); ama ancak suç maddesi olabilecek bir maddenin numarası orada geçiyorsa. */
function sucMaddeleri(kunyeMetni: string, maddeler: readonly string[]): string[] {
  const olasi = maddeler.filter((m) => {
    const [no, madde] = [m.slice(0, m.indexOf("/")), m.slice(m.indexOf("/") + 1)];
    return sucMaddesiOlabilir(no, madde) && kunyeMetni.includes(/\d+/.exec(madde)?.[0] ?? madde);
  });
  if (olasi.length === 0) return [];
  const kunyedeki = anilanlar(atiflariAyiklaDetay(kunyeMetni));
  return olasi.filter((m) => kunyedeki.has(m));
}

export function kararKaydi(k: SogukKunye, hamMetin: string): KararKaydi {
  const tarih = k.karar_tarihi !== null && Tarih.safeParse(k.karar_tarihi).success ? k.karar_tarihi : null;
  const ozet = hukumCoz(hamMetin, { tarih });
  const mahkeme = Object.hasOwn(KAYNAK_TURU, k.source) ? sonucMahkemesi({ kaynak: "korpus", tur: KAYNAK_TURU[k.source as KorpusKaynagi], mahkeme: k.daire }) : "taninmadi";
  const kumeler = kumele(ozet.metin, ozet.govdeSonu, tarih);
  return {
    tur: mahkeme === "taninmadi" ? "okunamadi" : sonucTuru(ozet, mahkeme), // etiket kuralları mahkemeye göredir
    tarih,
    mahkeme,
    daire: arsivDaireAnahtari(k.daire) || mahkeme,
    karsi_oy: ozet.birdenCok ? null : ozet.karsiOy || (ozet.bulundu ? false : null), // `karsi-tez/grupla.ts` `karariOku` ile aynı kural
    ...kumeler,
    suc: ozet.kunyeSonu > 0 && yargitayAlani(k.daire) === "ceza" ? sucMaddeleri(ozet.metin.slice(0, ozet.kunyeSonu), kumeler.maddeler) : [],
  };
}
