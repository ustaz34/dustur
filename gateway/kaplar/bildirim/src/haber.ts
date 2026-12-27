// Projeye giden haber (tasarım 2026-12-27 proje aboneliği §7.3, §8.2; biçimi `contract/schemas/mevzuat-haberi.schema.json`). Saf kod: ağ, depo, saat yok.
//
//   - Kesin eşleşme olay başına bir haberdir (`kesinHaberler`, her okumada); olasılar günde (`olasiHaber`), okunamayanlar haftada (`okunamayanlarHaberi`) tek haber.
//   - Kimlik her koşuda aynıdır: teslimatın yineleme koruması buna dayanır, aynı kimlikli ikinci haber YOLLANMAZ.
//   - `olasilar` ve `okunamayanlar`ın kimliği gazetenin değil, haberin KURULDUĞU İstanbul gününü/haftasını taşır: ertesi sabah okunan geç mükerrer, önceki günün haberine çarpıp düşmez. Aynı gün (hafta) ikinci
//     kez kurulursa ikincisi düşer: çağıran günde (haftada) bir kez, birikenlerin hepsiyle kurar.
//   - Abonelikten önceki olayın haberi, eklenen satırların özetini de taşır (`:once-<özet>`): aynı torba kanuna değen iki satır ayrı günlerde eklenirse ikisi de duyulur, aynı ekleme iki kez işlenirse duyulmaz.
//   - Metni okunamamış kalemin haberi `:metinsiz` ekini taşır: metin sonraki günlerde okununca kurulan haber ona çarpmaz, `onceki`si onu gösterir. Çağıran, giden metinsiz haberin kimliğini saklar (`metinsiz_id`).
//     Metin okununca eşleşme olasıya dönebilir: günün olası haberi birden çok olay taşır, her olayın (listeye inen kalemin de) `onceki`si kendisindedir; haberinki gazete sırasıyla ilkidir.
//   - Haber `HABER_AZAMI_BAYT`ı aşmaz ve sessizce kesilmez: kısalan metnin nesnesinde `kisaltildi`, sığmayan kaydın yerinde adresi (`diger_adresler`), bağlantısı (`kalemler`) ya da sayısı (`sigmayan…`) durur.
//     Olay, bir satırı, o satırın dayandığı kayıt ve resmî bağlantı hiçbir girdide düşmez.
//   - Haber yargı bildirmez. Dış kaynaktan gelen metin yalnız `baslik`, `ad`, `simdi`, `metin` ve `alinti` alanlarındadır.

import { istekBagi } from "../../../src/derinlik";
import { ALINTI_AZAMI, type Etkilenen, type Olay } from "../../../src/gazete/tipler";
import { ayristir, kanunNoNormallestir } from "../../../src/tr-uri";
import { type Eslesme, type EslesmeSatiri, KESIN_TURLER, okunanMaddeler } from "./esles";
import { kimlikGecerliMi } from "./imza";

/** Haberin JSON'u en çok bu kadar UTF-8 bayttır. Teslimatın sınırı (20 KiB) zarfı da sayar. */
export const HABER_AZAMI_BAYT = 20_000;

export const ASAMALAR = ["yayimlandi", "islendi", "olasilar", "okunamayanlar", "deneme"] as const;

/** `kisaltildi`: nesnedeki bir metin kısaltıldı ya da sığmadığı için null yapıldı. */
type Kisalan<T> = T & { kisaltildi?: true };
/** `sigmayan_madde`: `maddeler`e sığmayanların sayısı. */
type MaddesiKisalan<T> = T & { sigmayan_madde?: number };
/** Değişen düzenlemenin arşivdeki metni. `bekleyen_degistiren`: yayımlanmış ama bu metne işlenmemiş önceki değişikliğin numarası. */
export type Eskiden = { metin: string | null; metin_gunu: string | null; son_degisiklik: string | null; bekleyen_degistiren: string | null };
/** Haftalık listede bir kalemin değil, bütün bir günün satırı olduğunu söyler. */
export const GUN_ACIKLAMASI = { okunamadi: "Bu günün fihristi okunamadı", eksik: "Bu günün fihristi eksik okundu" } as const;
/** `aciklama`: yalnız gün satırında; o satırda `baslik` boş, `resmi_link` günün fihristidir. */
export type OkunamayanKalem = { gun: string; baslik: string; resmi_link: string; aciklama?: (typeof GUN_ACIKLAMASI)[keyof typeof GUN_ACIKLAMASI] };
/** `onceki`: `olasilar`da, bu olayın metni okunamamışken giden kesin haberinin kimliği. */
type Onceki = { onceki?: string };
export type HaberOlayi = {
  olay: Omit<Olay, "rg" | "etkilenenler" | "yururluk"> & { rg: Kisalan<Olay["rg"]>; etkilenenler: MaddesiKisalan<Kisalan<Etkilenen>>[]; yururluk: Kisalan<Olay["yururluk"]> };
  eslesme: { kesinlik: Eslesme["kesinlik"]; satirlar: MaddesiKisalan<EslesmeSatiri>[] };
  /** Boş ya da `olay.etkilenenler` ile aynı uzunlukta ve sırada. */
  eskiden: Kisalan<Eskiden>[];
  onceki?: Onceki["onceki"];
  /** Ayrıntısı sığmayan etkilenenlerin adresi: önce hiçbir satırın dayanmadıkları iner. */
  diger_adresler?: string[];
  /** `eslesme.satirlar`a sığmayan satırların sayısı; önce olasılar düşer. */
  sigmayan_satir?: number;
  /** Ne `etkilenenler`e ne `diger_adresler`e sığan kayıtların sayısı. */
  sigmayan_kayit?: number;
};
export type Haber = {
  id: string;
  asama: (typeof ASAMALAR)[number];
  onceki: string | null;
  abonelikten_once: boolean;
  olaylar: HaberOlayi[];
  /** `okunamayanlar`da haftanın listesi; öbürlerinde ayrıntısı sığmayan olaylar. */
  kalemler?: Kisalan<OkunamayanKalem & Onceki>[];
  /** `kalemler`e de sığmayanların sayısı. */
  sigmayan?: number;
};

// --- kimlik -----------------------------------------------------------------------------------------------------------

/** Kimliğin çağırandan gelen parçaları: proje numarası (`repository_id` ya da üretilmiş kimlik) ve denemenin ayırıcısı. İki nokta taşısalardı iki ayrı haberin kimlikleri çakışabilirdi. */
const PARCA = /^[A-Za-z0-9_-]{1,64}$/;

const denetle = (id: string): string => {
  if (!kimlikGecerliMi(id)) throw new TypeError("haber: kimlik geçersiz");
  return id;
};
/** @param once abonelikten önceki olayın haberini ayıran anahtarlar; olağan haberde null. Özet 64 bittir ve sürümler arasında değişmemelidir. */
function kimlik(govde: string, projeNo: string, once: readonly string[] | null = null): string {
  if (!PARCA.test(projeNo)) throw new TypeError("haber: proje numarası geçersiz");
  return denetle(`${govde}:${projeNo}${once === null ? "" : `:once-${istekBagi(JSON.stringify([...once].sort()))}`}`);
}
/** `tr://kanun/6698/m9` → `kanun-6698`: işlenen metin düzenlemenindir. */
function duzenlemeEki(adres: string): string {
  const a = ayristir(adres);
  const no = a?.parcalar.no === undefined ? null : kanunNoNormallestir(a.parcalar.no);
  if (a === null || no === null) throw new TypeError("haber: düzenleme adresi geçersiz");
  return `${a.tur}-${no}`;
}

export const haberKimligi = {
  /** @param metinsiz kalemin metni okunamadı. */
  kesin: (olayNo: string, projeNo: string, once: readonly string[] | null = null, metinsiz = false): string => denetle(`${kimlik(olayNo, projeNo, once)}${metinsiz ? ":metinsiz" : ""}`),
  olasi: (kurulus_gunu: string, projeNo: string, once: readonly string[] | null = null): string => kimlik(`olasi:${kurulus_gunu}`, projeNo, once),
  okunamayan: (kurulus_haftasi: string, projeNo: string): string => kimlik(`okunamayan:${kurulus_haftasi}`, projeNo),
  /**
   * İkinci aşama, sürdürdüğü haberin (`onceki`) kimliğinden: abonelikten önceki haber de kendi devamını alır. Adres, metne işlenen düzenlemenindir: torba kanunun kanunları ayrı günlerde işlenir, her biri ayrı
   * haberdir.
   */
  islendi: (onceki: string, adres: string): string => denetle(`${onceki}:islendi-${duzenlemeEki(adres)}`),
  /** «Kaynak hâlâ eski metni veriyor»: ardından gelecek `islendi` haberinin yerini tutmaz. */
  eski: (onceki: string, adres: string): string => denetle(`${onceki}:eski-${duzenlemeEki(adres)}`),
  /** @param ayirici her denemede başka: aynısı ikinci kez yollanmaz. */
  deneme: (ayirici: string, projeNo: string): string => {
    if (!PARCA.test(ayirici)) throw new TypeError("haber: deneme ayırıcısı geçersiz");
    return kimlik(`deneme:${ayirici}`, projeNo);
  },
};

// --- boyut ------------------------------------------------------------------------------------------------------------

const sigar = (h: Haber): boolean => new TextEncoder().encode(JSON.stringify(h)).length <= HABER_AZAMI_BAYT;

/** Bundan kısa parça bir şey anlatmaz: metin bütünüyle çıkarılır. Başlık ve ad bundan kısa olmaz. */
const PARCA_ENAZ = 60;

/** `alan`daki metin en çok `n` karakter kalır, sonuna `…` konur. */
function kisalt<T extends object, K extends keyof T>(o: T, alan: K, n: number): Kisalan<T> {
  const metin = o[alan] as string | null;
  if (metin === null || metin.length <= n) return o;
  const parca = n < PARCA_ENAZ ? null : `${metin.slice(0, n - 1).replace(/[\ud800-\udbff]$/, "").trimEnd()}…`;
  return { ...o, [alan]: parca, kisaltildi: true };
}

const olaylarda = (h: Haber, f: (o: HaberOlayi) => HaberOlayi): Haber => ({ ...h, olaylar: h.olaylar.map(f) });
/** Abonelik satırlarının dayandığı kayıtlar. */
const dayanilan = (o: HaberOlayi): Set<number> => new Set(o.eslesme.satirlar.flatMap((s) => s.etkilenen));

/** `ilgili`: satırların dayandığı kayıtların alıntıları ve yürürlük; değilse öbür kayıtlarınki. Satırlar hiçbir kayda dayanmıyorsa (konu, kurul) hepsi ilgilidir. */
const alintilar = (ilgili: boolean) => (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => {
    const d = dayanilan(o);
    const kes = (i: number): boolean => (d.size === 0 || d.has(i)) === ilgili;
    return {
      ...o,
      olay: {
        ...o.olay,
        etkilenenler: o.olay.etkilenenler.map((e, i) => (kes(i) ? kisalt(e, "simdi", n) : e)),
        yururluk: ilgili ? kisalt(o.olay.yururluk, "alinti", n) : o.olay.yururluk,
      },
      eskiden: o.eskiden.map((e, i) => (kes(i) ? kisalt(e, "metin", n) : e)),
    };
  });

const basliklar = (h: Haber, n: number): Haber => ({
  ...olaylarda(h, (o) => ({ ...o, olay: { ...o.olay, rg: kisalt(o.olay.rg, "baslik", n), etkilenenler: o.olay.etkilenenler.map((e) => kisalt(e, "ad", n)) } })),
  ...(h.kalemler === undefined ? {} : { kalemler: h.kalemler.map((k) => kisalt(k, "baslik", n)) }),
});

/** Kalmayan kaydın yerinde adresi, adresi bilinmiyorsa sayısı durur. Satırlar aynı kaydı göstermeyi sürdürür. */
function kayitlariTut(o: HaberOlayi, kalir: (e: Etkilenen, i: number) => boolean): HaberOlayi {
  const kalan: number[] = [];
  const adresler: string[] = [];
  let adressiz = 0;
  o.olay.etkilenenler.forEach((e, i) => {
    if (kalir(e, i)) kalan.push(i);
    else if (e.adres !== null) adresler.push(e.adres);
    else adressiz++;
  });
  if (kalan.length === o.olay.etkilenenler.length) return o;
  const yeniSira = new Map(kalan.map((eski, yeni) => [eski, yeni]));
  return {
    ...o,
    olay: { ...o.olay, etkilenenler: kalan.map((i) => o.olay.etkilenenler[i]!) },
    eslesme: { ...o.eslesme, satirlar: o.eslesme.satirlar.map((s) => ({ ...s, etkilenen: s.etkilenen.flatMap((i) => yeniSira.get(i) ?? []) })) },
    eskiden: o.eskiden.length === 0 ? [] : kalan.map((i) => o.eskiden[i]!),
    ...(adresler.length > 0 && { diger_adresler: [...(o.diger_adresler ?? []), ...adresler] }),
    ...(adressiz > 0 && { sigmayan_kayit: (o.sigmayan_kayit ?? 0) + adressiz }),
  };
}

/** Satırların dayanmadığı, adresi `adresli` olan ya da olmayan kayıtların ilk `n`i kalır. */
const digerKayitlar = (adresli: boolean) => (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => {
    const d = dayanilan(o);
    let yer = n;
    return kayitlariTut(o, (e, i) => d.has(i) || (e.adres !== null) !== adresli || yer-- > 0);
  });

/** Tek satırın dayandıkları bile sığmıyorsa: ilk `n` kayıt kalır. */
const kayitSayisi = (h: Haber, n: number): Haber => olaylarda(h, (o) => kayitlariTut(o, (_, i) => i < n));

const adresSayisi = (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => {
    const adresler = o.diger_adresler ?? [];
    return n >= adresler.length ? o : { ...o, diger_adresler: adresler.slice(0, n), sigmayan_kayit: (o.sigmayan_kayit ?? 0) + adresler.length - n };
  });

/** Kesin satırlar önde, `n` satır kalır; kalanların sırası değişmez. Yalnız düşen satırın dayandığı kayıt da iner: yer, kalan satırların kayıtlarınındır. */
const satirSayisi = (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => {
    const { satirlar } = o.eslesme;
    if (n >= satirlar.length) return o;
    const kalan = new Set([true, false].flatMap((kesin) => satirlar.filter((s) => KESIN_TURLER.has(s.tur) === kesin)).slice(0, n));
    const kisa: HaberOlayi = { ...o, eslesme: { ...o.eslesme, satirlar: satirlar.filter((s) => kalan.has(s)) }, sigmayan_satir: (o.sigmayan_satir ?? 0) + satirlar.length - n };
    const d = dayanilan(kisa);
    return kayitlariTut(kisa, (_, i) => d.has(i));
  });

/** İlk `n` madde kalır; hiçbiri kalmazsa null. */
const maddeleriKirp = <T extends { maddeler: string[] | null }>(x: MaddesiKisalan<T>, n: number): MaddesiKisalan<T> =>
  x.maddeler === null || x.maddeler.length <= n ? x : { ...x, maddeler: n === 0 ? null : x.maddeler.slice(0, n), sigmayan_madde: (x.sigmayan_madde ?? 0) + x.maddeler.length - n };
/** Kesin satırın yanındaki olası satırlar değişen maddelerin hepsini yineler (`baska_madde`); aynı liste kayıtta da vardır. */
const olasiMaddeler = (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => ({ ...o, eslesme: { ...o.eslesme, satirlar: o.eslesme.satirlar.map((s) => (o.eslesme.kesinlik === "kesin" && !KESIN_TURLER.has(s.tur) ? maddeleriKirp(s, n) : s)) } }));
const maddeSayisi = (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => ({
    ...o,
    olay: { ...o.olay, etkilenenler: o.olay.etkilenenler.map((e) => maddeleriKirp(e, n)) },
    eslesme: { ...o.eslesme, satirlar: o.eslesme.satirlar.map((s) => maddeleriKirp(s, n)) },
  }));
/** Kesin satırın yanındaki olası satırlardan ilk `n`inde `izlenen` kalır; ötekilerin düzenlemesi `etkilenen`den ve `takip` sırasından bulunur. Kesin satırınki düşmez. */
const olasiIzlenenler = (h: Haber, n: number): Haber =>
  olaylarda(h, (o) => {
    if (o.eslesme.kesinlik !== "kesin") return o;
    let yer = n;
    const satirlar = o.eslesme.satirlar.map((s) => {
      if (s.izlenen === undefined || KESIN_TURLER.has(s.tur) || yer-- > 0) return s;
      const { izlenen: _, ...kalan } = s;
      return kalan;
    });
    return { ...o, eslesme: { ...o.eslesme, satirlar } };
  });
/** Madde listesi, başka yerden kısılmadan önce en çok buraya iner. */
const MADDE_ENAZ = 20;

/** İlk `n` olay kalır, gerisi başlığı ve bağlantısıyla `kalemler`e iner. */
const olaySayisi = (h: Haber, n: number): Haber =>
  n >= h.olaylar.length
    ? h
    : {
        ...h,
        olaylar: h.olaylar.slice(0, n),
        kalemler: [...h.olaylar.slice(n).map(({ olay: { rg }, onceki }) => ({ gun: rg.gun, baslik: rg.baslik, resmi_link: rg.resmi_link, ...(onceki !== undefined && { onceki }), ...(rg.kisaltildi && { kisaltildi: true as const }) })), ...(h.kalemler ?? [])],
      };

const kalemSayisi = (h: Haber, n: number): Haber => {
  const kalemler = h.kalemler ?? [];
  return n >= kalemler.length ? h : { ...h, kalemler: kalemler.slice(0, n), sigmayan: (h.sigmayan ?? 0) + kalemler.length - n };
};

/**
 * Haberi sınıra indirir. Adımlar en az gerekli olandan başlar; her biri sığan en geniş ölçüyü arar, en darı da yetmezse sıradaki adım onun üstüne uygulanır. Sonuncunun en darı her zaman sığar: geriye bir olay, bir
 * satır, dayandığı kayıt ve kısa metinler kalır.
 */
export function sigdir(haber: Haber): Haber {
  let h = alintilar(true)(alintilar(false)(haber, ALINTI_AZAMI), ALINTI_AZAMI);
  const enCok = (say: (o: HaberOlayi) => number) => (x: Haber): number => x.olaylar.reduce((n, o) => Math.max(n, say(o)), 0);
  const kayit = enCok((o) => o.olay.etkilenenler.length);
  const madde = enCok((o) => [...o.olay.etkilenenler, ...o.eslesme.satirlar].reduce((n, x) => Math.max(n, x.maddeler?.length ?? 0), 0));
  const adimlar: [uygula: (h: Haber, n: number) => Haber, enAz: number, enCok: (h: Haber) => number][] = [
    [alintilar(false), 0, () => ALINTI_AZAMI],
    [alintilar(true), 0, () => ALINTI_AZAMI],
    [basliklar, PARCA_ENAZ, () => HABER_AZAMI_BAYT],
    [digerKayitlar(true), 0, kayit],
    [olasiMaddeler, 0, madde],
    [digerKayitlar(false), 0, kayit],
    [olaySayisi, 1, (x) => x.olaylar.length],
    [maddeSayisi, MADDE_ENAZ, madde],
    [olasiIzlenenler, 0, enCok((o) => o.eslesme.satirlar.length)],
    [satirSayisi, 1, enCok((o) => o.eslesme.satirlar.length)],
    [kayitSayisi, 1, kayit],
    [adresSayisi, 0, enCok((o) => o.diger_adresler?.length ?? 0)],
    [kalemSayisi, 0, (x) => x.kalemler?.length ?? 0],
  ];
  for (const [uygula, enAz, genis] of adimlar) {
    if (sigar(h)) return h;
    const once = h;
    h = uygula(once, enAz);
    if (!sigar(h)) continue;
    for (let az = enAz, cok = genis(once); az < cok; ) {
      const n = Math.ceil((az + cok) / 2);
      const aday = uygula(once, n);
      if (sigar(aday)) [az, h] = [n, aday];
      else cok = n - 1;
    }
  }
  return h;
}

// --- haberler ---------------------------------------------------------------------------------------------------------

const gazeteSirasi = (a: Olay, b: Olay): number => a.rg.gun.localeCompare(b.rg.gun, "en") || (a.rg.mukerrer ?? 0) - (b.rg.mukerrer ?? 0) || a.rg.sira - b.rg.sira;

/** Eşleşen yeni satırlar; `esles` onlarsız çağrıldıysa hata: olağan kimlik alan haber yinelenen sayılıp düşerdi. */
const yenileri = (x: { eslesme: Eslesme }): string[] => {
  if (x.eslesme.yeniler === undefined) throw new TypeError("haber: abonelikten önceki olay yeni satırlarla eşleştirilmeli");
  return x.eslesme.yeniler;
};

export type EslesenOlay = {
  olay: Olay;
  eslesme: Eslesme;
  /** Boş ya da `olay.etkilenenler` ile aynı sırada (maddesi izlenmeyen kaydın alanları null). */
  eskiden: Eskiden[];
  /** Metni okunmamışken bu projeye giden haberinin kimliği (`…:metinsiz`), varsa: metin okununca kurulan haberin `onceki`si olur. */
  metinsiz_id?: string | undefined;
};
type Kurulacak = {
  projeNo: string;
  eslesenler: readonly EslesenOlay[];
  /** true ise eşleşmeler `esles(olay, abonelik, yeniSatirlar(onceki, abonelik))` ile kurulmuş olmalıdır: haberde yalnız yeni satırlar sayılır, kimlik onlardan gelir. */
  abonelikten_once: boolean;
};

const secilen = (g: Kurulacak, kesinlik: Eslesme["kesinlik"]): EslesenOlay[] => {
  if (g.eslesenler.some((x) => x.eskiden.length !== 0 && x.eskiden.length !== x.olay.etkilenenler.length)) throw new RangeError("haber: eskiden, etkilenenlerle aynı uzunlukta olmalı");
  return g.eslesenler.filter((x) => x.eslesme.kesinlik === kesinlik).sort((a, b) => gazeteSirasi(a.olay, b.olay));
};

/** Hangi madde olduğu okunamayan numara (`8 ila 10`) habere yazılmaz; yerini `bilinmeyenler`deki «madde» tutar. */
function yazilacak(olay: Olay): Olay {
  let atilan = false;
  const etkilenenler = olay.etkilenenler.map((e) => {
    const maddeler = okunanMaddeler(e.maddeler);
    atilan ||= maddeler.length < (e.maddeler?.length ?? 0);
    return { ...e, maddeler: maddeler.length === 0 ? null : maddeler };
  });
  return { ...olay, etkilenenler, bilinmeyenler: atilan && !olay.bilinmeyenler.includes("madde") ? ["madde", ...olay.bilinmeyenler] : olay.bilinmeyenler };
}

/** Metni şimdi okunmuş olayın, okunamamışken giden haberi; metin hâlâ yoksa sürdürdüğü bir haber de yoktur. */
const oncekisi = ({ olay, metinsiz_id }: EslesenOlay): string | null => (metinsiz_id === undefined || olay.bilinmeyenler.includes("metin") ? null : denetle(metinsiz_id));

const haberKur = (g: Kurulacak, id: string, asama: "yayimlandi" | "olasilar", olaylar: readonly EslesenOlay[]): Haber =>
  sigdir({
    id,
    asama,
    onceki: olaylar.map(oncekisi).find((o) => o !== null) ?? null,
    abonelikten_once: g.abonelikten_once,
    olaylar: olaylar.map((x) => {
      const { kesinlik, satirlar } = x.eslesme;
      const onceki = asama === "olasilar" ? oncekisi(x) : null;
      return { olay: yazilacak(x.olay), eslesme: { kesinlik, satirlar }, eskiden: x.eskiden, ...(onceki !== null && { onceki }) };
    }),
  });

/** `eslesenler`in kesin olanları: olay başına bir haber, gazete sırasıyla. Her okumada kurulabilir. */
export const kesinHaberler = (g: Kurulacak): Haber[] =>
  secilen(g, "kesin").map((x) => {
    const id = haberKimligi.kesin(x.olay.id, g.projeNo, g.abonelikten_once ? yenileri(x) : null, x.olay.bilinmeyenler.includes("metin"));
    return haberKur(g, id, "yayimlandi", [x]);
  });

/**
 * `eslesenler`in olası olanları tek haberde; yoksa null. Günde bir kez, günün bütün okumaları birikince kurulur: ikincisi aynı kimliği alır ve düşer.
 * @param g.kurulus_gunu haberin kurulduğu İstanbul günü (gazetenin günü değil; o olaydadır). Abonelikten önceki olaylarda eklemenin günüdür: ekleme ertesi gün yeniden işlenirse de aynı gün verilir.
 */
export function olasiHaber(g: Kurulacak & { kurulus_gunu: string }): Haber | null {
  const olasilar = secilen(g, "olasi");
  if (olasilar.length === 0) return null;
  // Olası haberin kimliğinde olay yoktur: özete o da girer.
  const once = g.abonelikten_once ? olasilar.map((x) => JSON.stringify([x.olay.id, yenileri(x)])) : null;
  return haberKur(g, haberKimligi.olasi(g.kurulus_gunu, g.projeNo, once), "olasilar", olasilar);
}

/**
 * Projenin hiçbir satırına bağlanamayan okunamamış kalemler (`okunamadiMi`); liste boşsa null.
 * @param g.kurulus_haftasi haberin kurulduğu İstanbul haftası (kalemlerin haftası değil). Haftada bir kez kurulur: ikincisi aynı kimliği alır ve düşer.
 */
export function okunamayanlarHaberi(g: { projeNo: string; kurulus_haftasi: string; kalemler: OkunamayanKalem[] }): Haber | null {
  if (g.kalemler.length === 0) return null;
  const kalemler = g.kalemler.map(({ gun, baslik, resmi_link, aciklama }) => ({ gun, baslik, resmi_link, ...(aciklama !== undefined && { aciklama }) }));
  return sigdir({ id: haberKimligi.okunamayan(g.kurulus_haftasi, g.projeNo), asama: "okunamayanlar", onceki: null, abonelikten_once: false, olaylar: [], kalemler });
}
