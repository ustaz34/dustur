// Karar kayıtlarının madde başına toplanması (tasarım 2026-12-23 §6.2, çıktı A ve B). Saf: depo ve saat yok.
//
// Paketler ayrı adımlarda sayılır, sonra birleştirilir: `sayimBirlestir` sıradan ve gruplamadan bağımsızdır, girdilerini değiştirmez. `sayimYaz` aynı kararlar için hep aynı baytları verir; sıra UTF-16 kod
// birimi sırasıdır, yerel ayara bağlı değildir. `sayimOku` onu geri okur.
//
// Satırlar (her satır bir JSON dizisi):
//   dagilim  [küme, madde, mahkeme, daire, yıl | null, tür, sayı]            küme: madde, usul, degistiren, karsi_oy, suc, eski_kanun_olabilir
//   genel    [mahkeme, daire, yıl | null, tür, sayı]                         maddesiz kararlar ve ilk derece dahil; toplamı `islenen`dir
//   liste    [madde, [[tarih | null, tür, daire, karşı oy | null, kimlik], …]]   yalnız `madde` kümesi, tarih sırasıyla
//   ozet     tek JSON nesnesi: islenen, sayaclar, tür toplamları (ilk derece ayrı), satır sayıları
//
// İlk derece kararı (`mahkeme` = `diger`) ve kaynağı tanınmayan karar (`taninmadi`) dağılıma ve listeye girmez: ilk derecenin kabulünün türü yoktur, girseydi ret oranını olduğundan yüksek gösterirdi.
// `genel`de ve kendi sayaçlarındadır.
// Listede madde başına üst sınır YOKTUR; çok anılan maddeyi yıla bölmek yazanın işidir.

import { SONUC_TURLERI, type SonucTuru } from "../../tipler";
import type { KararKaydi } from "./karar-kaydi";

const SAYACLAR = [
  /** İlk derece kararı; maddeleri aşağıdaki sayaçlara girmez. */
  "ilk_derece",
  /** Künyesinin kaynağı tanınmayan karar; maddeleri de sayılmaz. */
  "taninmayan_kaynak",
  /** Gövdesinde usul ve değiştiren kanun dışında madde anmayan karar. */
  "maddesiz",
  /** `maddeler`i boş, ama kanununa bağlanamayan (kanunu anlaşılmayan ya da karardan yeni olan) madde anan karar. */
  "maddesi_baglanamayan",
  /** Künyesinde suç maddesi yazan ceza kararı: `suc` kümesindeki sayıların paydası. */
  "suc_maddesi_yazan",
  /** Yalnız kararın kapanışından sonra (karşı oy yazısı, ekler, imza notu) geçen madde. */
  "karsi_oy_maddesi",
  "eski_kanun_atildi",
  "kabul_yili_denetlenmedi",
  "baglanamayan_madde",
  "yeri_bulunamayan",
  "acilmayan_aralik",
  /** Atıflarının hepsi okunmayan karar. */
  "atif_kesilen",
] as const;
/** Karar sayan altısı yukarıda söylenmiştir; ötekiler karar içinde tekil madde (`acilmayan_aralik`ta aralık) sayar. */
export type SayimSayaclari = Record<(typeof SAYACLAR)[number], number>;
/** `dagilim` ve `genel` anahtarı, yukarıdaki satırın sayısız JSON'udur; `liste` değerleri kararın JSON satırıdır. */
export type Sayim = { dagilim: Map<string, number>; genel: Map<string, number>; liste: Map<string, string[]>; islenen: number; sayaclar: SayimSayaclari };

/** Sayımı gösteren yanıtın kapsamına yazılacak sınırlar. */
export const KAPSAM_SINIRLARI: readonly string[] = [
  "Yalnız kararın kapanışından sonra (karşı oy yazısında, imza notunda) geçen madde sayıya girmez.",
  "Gövdede «aynı Kanun» diye, karşı oy yazısında ise kanunun adıyla anılan madde karşı oyda geçmiş sayılabilir.",
  "Gerekçesi hükümden sonra yazılmış kararda, gerekçede geçen madde de karşı oyda geçmiş sayılabilir.",
  "On maddeden uzun madde aralığının yalnız iki ucu sayılır.",
  "Başka bir maddeyi değiştiren kanunun maddesi ayrı tutulur; değişiklik sözü uzakta ya da virgülden sonra yazılmışsa ayrılamaz ve sayıya girer.",
  "Yeni bir kanunu yürürlüğe girmeden önce numarasıyla anan kararın o maddesi sayıya girmez.",
];

const tablo = <A extends string>(adlar: readonly A[]): Record<A, number> => Object.fromEntries(adlar.map((ad) => [ad, 0])) as Record<A, number>;

export function bosSayim(): Sayim {
  return { dagilim: new Map(), genel: new Map(), liste: new Map(), islenen: 0, sayaclar: tablo(SAYACLAR) };
}

const arttir = (m: Map<string, number>, anahtar: string, n = 1): void => void m.set(anahtar, (m.get(anahtar) ?? 0) + n);

/** Kaydı `s`ye ekler (yerinde). Aynı karar iki kez eklenirse iki kez sayılır: her paketi bir kez işlemek çağıranın işidir. */
export function sayimaEkle(s: Sayim, corpusId: string, k: KararKaydi): void {
  const yil = k.tarih === null ? null : Number(k.tarih.slice(0, 4));
  const n = s.sayaclar;
  s.islenen++;
  arttir(s.genel, JSON.stringify([k.mahkeme, k.daire, yil, k.tur]));
  if (k.mahkeme === "diger" || k.mahkeme === "taninmadi") {
    n[k.mahkeme === "diger" ? "ilk_derece" : "taninmayan_kaynak"]++;
    return;
  }
  for (const [kume, maddeler] of [
    ["madde", k.maddeler],
    ["usul", k.usul],
    ["degistiren", k.degistiren],
    ["karsi_oy", k.karsi_oy_maddeler],
    ["suc", k.suc],
    ["eski_kanun_olabilir", k.eski_kanun_olabilir],
  ] as const) {
    for (const madde of maddeler) arttir(s.dagilim, JSON.stringify([kume, madde, k.mahkeme, k.daire, yil, k.tur]));
  }
  if (k.maddeler.length === 0) n[k.baglanamayan_madde > 0 || k.eski_kanun_atildi > 0 ? "maddesi_baglanamayan" : "maddesiz"]++;
  else {
    const satir = JSON.stringify([k.tarih, k.tur, k.daire, k.karsi_oy, corpusId]);
    for (const madde of k.maddeler) {
      const l = s.liste.get(madde);
      if (l === undefined) s.liste.set(madde, [satir]);
      else l.push(satir);
    }
  }
  if (k.suc.length > 0) n.suc_maddesi_yazan++;
  n.karsi_oy_maddesi += k.karsi_oy_maddeler.length;
  n.eski_kanun_atildi += k.eski_kanun_atildi;
  n.kabul_yili_denetlenmedi += k.kabul_yili_denetlenmedi;
  n.baglanamayan_madde += k.baglanamayan_madde;
  n.yeri_bulunamayan += k.yeri_bulunamayan;
  n.acilmayan_aralik += k.acilmayan_aralik;
  if (k.atif_kesildi) n.atif_kesilen++;
}

/** İki sayımın toplamı; girdiler değişmez. Her çağrı ikisini de kopyalar: çok parça sırayla değil ikişer ikişer birleştirilir. */
export function sayimBirlestir(a: Sayim, b: Sayim): Sayim {
  const topla = (x: ReadonlyMap<string, number>, y: ReadonlyMap<string, number>): Map<string, number> => {
    const c = new Map(x);
    for (const [anahtar, n] of y) arttir(c, anahtar, n);
    return c;
  };
  const liste = new Map<string, string[]>();
  for (const madde of new Set([...a.liste.keys(), ...b.liste.keys()])) liste.set(madde, [...(a.liste.get(madde) ?? []), ...(b.liste.get(madde) ?? [])].sort());
  const sayaclar = tablo(SAYACLAR);
  for (const ad of SAYACLAR) sayaclar[ad] = a.sayaclar[ad] + b.sayaclar[ad];
  return { dagilim: topla(a.dagilim, b.dagilim), genel: topla(a.genel, b.genel), liste, islenen: a.islenen + b.islenen, sayaclar };
}

/** Kararların sonuç türüne göre toplamı; ilk derece ayrıdır, kaynağı tanınmayan karar ikisinde de yoktur (`sayaclar.taninmayan_kaynak`). On beş türün hepsi yazılır. */
export function turToplamlari(s: Sayim): { kararlar: Record<SonucTuru, number>; ilk_derece: Record<SonucTuru, number> } {
  const c = { kararlar: tablo(SONUC_TURLERI), ilk_derece: tablo(SONUC_TURLERI) };
  for (const [anahtar, n] of s.genel) {
    const [mahkeme, , , tur] = JSON.parse(anahtar) as [KararKaydi["mahkeme"], string, number | null, SonucTuru];
    if (mahkeme !== "taninmadi") c[mahkeme === "diger" ? "ilk_derece" : "kararlar"][tur] += n;
  }
  return c;
}

export type SayimYazimi = { dagilim: string; genel: string; liste: string; ozet: string };

export function sayimYaz(s: Sayim): SayimYazimi {
  const yaz = (satirlar: string[]): string => satirlar.sort().map((x) => `${x}\n`).join("");
  const sayilar = (m: ReadonlyMap<string, number>): string => yaz([...m].map(([anahtar, n]) => `${anahtar.slice(0, -1)},${n}]`));
  const { kararlar, ilk_derece } = turToplamlari(s);
  return {
    dagilim: sayilar(s.dagilim),
    genel: sayilar(s.genel),
    liste: yaz([...s.liste].map(([madde, l]) => `[${JSON.stringify(madde)},[${[...l].sort().join(",")}]]`)),
    ozet: JSON.stringify({
      islenen: s.islenen,
      sayaclar: s.sayaclar,
      tur_toplamlari: kararlar,
      ilk_derece_tur_toplamlari: ilk_derece,
      satir: { dagilim: s.dagilim.size, genel: s.genel.size, liste: s.liste.size },
    }),
  };
}

/**
 * `sayimYaz`ın tersi. Yarım ya da başka sürümle yazılmış parça sessizce eksik sayılmaz.
 * @throws {Error} `sayim_eksik`: satır sayısı ya da `genel` toplamı özettekiyle tutmuyor; `sayim_eksik: <sayaç>`: özette o sayaç yok ya da sayı değil; `sayim_eksik: liste`: listedeki çiftler `dagilim`ın
 * `madde` toplamına eşit değil.
 */
export function sayimOku(y: SayimYazimi): Sayim {
  const satirlar = <T>(metin: string): T[] => metin.split("\n").filter((x) => x !== "").map((x) => JSON.parse(x) as T);
  const sayilar = (metin: string): Map<string, number> => new Map(satirlar<unknown[]>(metin).map((x) => [JSON.stringify(x.slice(0, -1)), x.at(-1) as number]));
  const { islenen, sayaclar, satir } = JSON.parse(y.ozet) as { islenen: number; sayaclar?: SayimSayaclari; satir: { dagilim: number; genel: number; liste: number } };
  const eksik = SAYACLAR.find((ad) => typeof sayaclar?.[ad] !== "number");
  if (sayaclar === undefined || eksik !== undefined) throw new Error(`sayim_eksik: ${eksik}`);
  const s: Sayim = {
    dagilim: sayilar(y.dagilim),
    genel: sayilar(y.genel),
    liste: new Map(satirlar<[string, unknown[]]>(y.liste).map(([madde, l]) => [madde, l.map((x) => JSON.stringify(x))])),
    islenen,
    sayaclar,
  };
  if (s.dagilim.size !== satir.dagilim || s.genel.size !== satir.genel || s.liste.size !== satir.liste || [...s.genel.values()].reduce((a, b) => a + b, 0) !== islenen) throw new Error("sayim_eksik");
  const maddeToplami = [...s.dagilim].reduce((t, [anahtar, n]) => (anahtar.startsWith('["madde",') ? t + n : t), 0);
  if (maddeToplami !== [...s.liste.values()].reduce((t, l) => t + l.length, 0)) throw new Error("sayim_eksik: liste");
  return s;
}
