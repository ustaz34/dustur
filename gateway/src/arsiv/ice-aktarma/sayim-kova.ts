// Tam sayımın kova adımı (tasarım 2026-12-23 §6.2; plan 2026-12-24, Görev 3): bütün parçaların aynı kovadaki bölümleri tek kovada birleşir, çok anılan maddenin karar listesi yıla bölünür. `taban` verilirse onun
// kovası bir parça daha gibi katılır, eski kararlar yeniden okunmaz. Biçimler: `../sayim/surum.ts`.
//
// GEÇİŞLER. En ağır kovada bir milyondan çok satır vardır ve Worker'ın belleği 128 MB'tır. İlk geçiş yalnız sayar: dağılımı toplar, hangi maddenin hangi yılının kaç satırı olduğunu ve bunların bölümlerdeki yerini çıkarır.
// Kayıtlar sonra, geçiş başına en çok `GECIS_SATIRI` satırla açılır. Sıkıştırılmış girdi `KOVA_BELLEK_BAYT`ı aşmıyorsa bellekte kalır, aşıyorsa gereken bölüm her geçişte R2'den yeniden okunur.
//
// SINIR. İlk geçişin belleğini satır değil tekil dağılım hücresi (küme, madde, daire, yıl, tür) belirler ve onu bölen bir geçiş yoktur. Yerel Node'da 48 MB'lık yığına 158 bin hücreli kova sığdı, 220 bin hücreli sığmadı
// (64 MB'lık yığında tepe 117,5 MB). En ağır kovada ≈ 120 bin hücre beklenir (tahmin; tam arşivde ölçülmedi, Workers'ta da). Bölümden saklanan her dizgi `kopya`dan geçer: geçmezse aynı kova 36 yerine 213 MB tutar.
//
// ÇIKTI yalnız sayılan kararlara bağlıdır; parçaların sırasına, sayısına ve geçiş sınırına bağlı değildir. Yeniden koşan adım aynı baytı yazar, tabana ekleyerek sayılan da tek seferde sayılanla aynı baytı verir.
//
// EKSİK LİSTE SESSİZ KALMAZ: her maddenin liste satırı dağılımdaki `madde` toplamına, açılan kayıtların sayısı da satırda ve dizinde yazana eşit olmalıdır. Kalıcı hatanın iletisinde madde ve karar kimliği yoktur.

import { NonRetryableError } from "cloudflare:workflows";

import type { ArsivBaglami } from "../baglam";
import { ArsivPaketHatasi, COZULMUS_AZAMI_BAYT, PaketYazici, uyeCoz } from "../paket";
import { BICIM_SURUMU, KOVA_SAYISI, kovaAdi, parcaAdi, satirCoz, surumYolu, type KovaDizini, type KovaSatiri, type ListeUyesi, type ParcaKaydi } from "../sayim/surum";

/**
 * Kovanın içeriğini belirleyen kodun sürümü. Bu dosyadaki değişiklik aynı parçalardan başka içerik çıkarıyorsa artırılır (`sayim-kova.workers.test.ts` haber verir): eski kodun kovası ne duran işe ne tabandan yeni sürüme girer.
 * Okunan biçim değişmedikçe `BICIM_SURUMU` artmaz, parçalar geçerli kalır.
 */
export const KOVA_SURUMU = 1;
/** Bir liste üyesindeki en çok karar; daha çok anılan madde önce yıla bölünür. */
export const LISTE_UYE_SATIRI = 5_000;
/** Bir geçişte bellekte duran en çok karar satırı. Tek yılı bundan çok olan madde kendi geçişidir. */
export const GECIS_SATIRI = 50_000;
/** Bellekte tutulan en çok sıkıştırılmış girdi. */
export const KOVA_BELLEK_BAYT = 8 * 1024 * 1024;
const KOSUT_OKUMA = 6;

/** `cift`: madde × karar satırı. `uye`: `.bin`deki bütün üyeler (dağılım ve liste). `bayt`: `.bin`, `dizin_bayt`: `.json.gz`. */
export type KovaSonucu = { kova: number; kova_surumu: number; madde: number; cift: number; uye: number; bayt: number; dizin_bayt: number };
/** `yaz`: R2'ye kotayla yazar, yazılan baytı döner. Ötekileri yalnız testler verir. */
export type KovaAyari = { yaz: (anahtar: string, bayt: Uint8Array) => Promise<number>; uyeSatiri?: number; gecisSatiri?: number; bellekBayt?: number };

type Yil = number | null;
type Yer = { ofset: number; uzunluk: number };
type Dilim = Yer & { anahtar: string };
/**
 * Birlikte sıralanıp yazılan satırlar: az anılan maddenin hepsi (`yil: "hepsi"`) ya da çok anılanın bir yılı. `yerler`: bölümlerdeki liste satırları, `satirYeri` ile; `taban`: tabanın bu yılı taşıyan üyeleri.
 */
type Birim = { madde: string; yil: Yil | "hepsi"; adet: number; yerler: Float64Array; taban: ListeUyesi[] };

/** İşin yeniden denenmeyecek hatası; ileti madde ve karar kimliği taşımaz. */
export const kalici = (neden: string): NonRetryableError => new NonRetryableError(`karar_sayimi_${neden}`);
const yili = (tarih: string | null): Yil => (tarih === null ? null : Number(tarih.slice(0, 4)));
/** Bölümün sırası ve satırın bölüm metnindeki başı, tek sayıda: ağır kovada yüz binlercesi bellekte durur. */
const satirYeri = (bolum: number, bas: number): number => bolum * COZULMUS_AZAMI_BAYT + bas;

// --- girdi ----------------------------------------------------------------------------------------------------------------

/** Nesnenin aralığı. @throws kalıcı: nesne yoksa `yok`, aralık nesneye sığmıyorsa `bozuk`; R2'nin geçici hatası olduğu gibi yayılır. */
export async function aralikOku(ab: ArsivBaglami, { anahtar, ofset, uzunluk }: Dilim, yok: string, bozuk: string): Promise<Uint8Array> {
  const kova = ab.env.ARSIV_PAKET;
  let nesne: R2ObjectBody | null;
  try {
    nesne = await kova.get(anahtar, { range: { offset: ofset, length: uzunluk } });
  } catch (hata) {
    // Nesnenin dışındaki aralıkta da `get` fırlatır.
    const boy = (await kova.head(anahtar).catch(() => null))?.size;
    throw boy !== undefined && ofset + uzunluk > boy ? kalici(bozuk) : hata;
  }
  if (nesne === null) throw kalici(yok);
  const bayt = new Uint8Array(await nesne.arrayBuffer());
  if (bayt.byteLength !== uzunluk) throw kalici(bozuk);
  return bayt;
}

/** Gzip üyesinin metni. @throws kalıcı `bozuk` */
export async function ac(bayt: Uint8Array, bozuk: string): Promise<string> {
  try {
    return await uyeCoz(bayt);
  } catch (hata) {
    throw hata instanceof ArsivPaketHatasi ? kalici(bozuk) : hata;
  }
}

/** @throws kalıcı `bozuk`. Çözücünün kendi iletisi metinden parça (madde, karar kimliği) taşır; yayılmaz. */
export function jsonCoz(metin: string, bozuk: string): unknown {
  try {
    return JSON.parse(metin);
  } catch {
    throw kalici(bozuk);
  }
}

function coz(satir: string, bozuk: string): KovaSatiri {
  try {
    return satirCoz(satir);
  } catch {
    throw kalici(bozuk);
  }
}

/** Metnin satırları, başlarıyla. */
function* satirlari(metin: string, bozuk: string): Generator<{ bas: number; satir: string }> {
  for (let bas = 0; bas < metin.length; ) {
    const son = metin.indexOf("\n", bas);
    if (son < 0) throw kalici(bozuk);
    yield { bas, satir: metin.slice(bas, son) };
    bas = son + 1;
  }
}

/** Kovanın girdisi: parçaların bölümleri ve varsa tabanın kovası. */
class Girdi {
  readonly #ab: ArsivBaglami;
  readonly #bolumler: readonly Dilim[];
  readonly #taban: Dilim | null;
  readonly #sakla: boolean;
  #bellek = new Map<Dilim, Uint8Array>();

  constructor(ab: ArsivBaglami, bolumler: readonly Dilim[], taban: Dilim | null, sakla: boolean) {
    this.#ab = ab;
    this.#bolumler = bolumler;
    this.#taban = taban;
    this.#sakla = sakla;
  }

  async #oku(d: Dilim, yok: string, bozuk: string): Promise<Uint8Array> {
    const eldeki = this.#bellek.get(d);
    if (eldeki !== undefined) return eldeki;
    const bayt = await aralikOku(this.#ab, d, yok, bozuk);
    if (this.#sakla) this.#bellek.set(d, bayt);
    return bayt;
  }

  /** Bölümlerin metinleri, verilen sırayla; aynı anda yalnız biri açıktır. */
  async *bolumler(siralar: readonly number[]): AsyncGenerator<{ sira: number; metin: string }> {
    for (let i = 0; i < siralar.length; i += KOSUT_OKUMA) {
      const dilim = siralar.slice(i, i + KOSUT_OKUMA);
      const baytlar = await Promise.all(dilim.map((n) => this.#oku(this.#bolumler[n]!, "parca_eksik", "parca_bozuk")));
      for (const [j, bayt] of baytlar.entries()) yield { sira: dilim[j]!, metin: await ac(bayt, "parca_bozuk") };
    }
  }

  /** Tabanın üyeleri. Bir geçişin üyeleri `.bin`de yan yanadır: bellekte değilse tek aralıkla okunurlar. */
  async *tabanUyeleri<T extends Yer>(uyeler: readonly T[]): AsyncGenerator<{ uye: T; metin: string }> {
    if (this.#taban === null || uyeler.length === 0) return;
    const bas = this.#sakla ? 0 : uyeler.reduce((t, u) => Math.min(t, u.ofset), Infinity);
    const son = uyeler.reduce((t, u) => Math.max(t, u.ofset + u.uzunluk), 0);
    const bayt = await this.#oku(this.#sakla ? this.#taban : { anahtar: this.#taban.anahtar, ofset: bas, uzunluk: son - bas }, "taban_tutmuyor", "taban_tutmuyor");
    for (const uye of uyeler) yield { uye, metin: await ac(bayt.subarray(uye.ofset - bas, uye.ofset - bas + uye.uzunluk), "taban_tutmuyor") };
  }

  birak(): void {
    this.#bellek.clear();
  }
}

/** Kovanın bölümleri, parça sırasıyla. */
async function bolumleriOku(ab: ArsivBaglami, surum: string, kova: number): Promise<Dilim[]> {
  const nesne = await ab.env.ARSIV_PAKET.get(surumYolu(surum, "parcalar.json"));
  if (nesne === null) throw kalici("parca_eksik");
  const parcalar = jsonCoz(await nesne.text(), "parca_bozuk") as Pick<ParcaKaydi, "bas" | "bolum">[];
  const saglam = (p: Partial<(typeof parcalar)[number]> | null): boolean => Number.isSafeInteger(p?.bas) && Array.isArray(p?.bolum) && p.bolum.length === KOVA_SAYISI && p.bolum.every(Number.isSafeInteger);
  if (!Array.isArray(parcalar) || !parcalar.every(saglam)) throw kalici("parca_bozuk");
  return parcalar.map(({ bas, bolum }) => ({ anahtar: surumYolu(surum, parcaAdi(bas, "bin")), ofset: bolum.slice(0, kova).reduce((t, x) => t + x, 0), uzunluk: bolum[kova]! }));
}

/** Birleşmiş kovanın dizini ve boyu; `binBoyu`: gösterdiği `.bin`in boyu. Yoksa `null`. @throws kalıcı `bozuk` */
export async function kovaDizini(ab: ArsivBaglami, surum: string, kova: number, bozuk: string): Promise<(Pick<KovaDizini, "maddeler" | "kova_surumu"> & { boy: number; binBoyu: number }) | null> {
  const nesne = await ab.env.ARSIV_PAKET.get(surumYolu(surum, kovaAdi(kova, "json.gz")));
  if (nesne === null) return null;
  const bayt = new Uint8Array(await nesne.arrayBuffer());
  const dizin = jsonCoz(await ac(bayt, bozuk), bozuk) as KovaDizini | null;
  if (dizin?.bicim !== BICIM_SURUMU || dizin.surum !== surum || dizin.kova !== kova) throw kalici(bozuk);
  const { maddeler, kova_surumu } = dizin;
  let binBoyu = 0;
  try {
    for (const { d: [ofset, n], l } of Object.values(maddeler)) binBoyu = l.reduce((t, x) => Math.max(t, x[3] + x[4]), Math.max(binBoyu, ofset + n));
  } catch {
    throw kalici(bozuk); // `maddeler` beklenen biçimde değil
  }
  return { maddeler, kova_surumu, boy: bayt.byteLength, binBoyu };
}

// --- ilk geçiş ------------------------------------------------------------------------------------------------------------

/** `anilma`: dağılımın `madde` kümesindeki toplam; `satir`: listedeki satır. Eşit olmalıdırlar. */
type MaddeSayisi = { dagilim: Map<string, number>; anilma: number; satir: number; yillar: Map<Yil, { adet: number; yerler: number[] }> };

/** Satırdan kesilen metin bütün bölümü bellekte tutar; bu, kendi başına duran kopyasıdır (`sayim-kova-bellek.test.ts`). */
const kopya = (json: string, bozuk: string): string => JSON.stringify(jsonCoz(json, bozuk));

/** Bütün girdiyi bir kez açar; kayıtları açmaz. */
async function say(girdi: Girdi, bolumSayisi: number, taban: KovaDizini["maddeler"]): Promise<Map<string, MaddeSayisi>> {
  const maddeler = new Map<string, MaddeSayisi>();
  const maddesi = (madde: string): MaddeSayisi => {
    let m = maddeler.get(madde);
    if (m === undefined) maddeler.set(madde, (m = { dagilim: new Map(), anilma: 0, satir: 0, yillar: new Map() }));
    return m;
  };
  const yilaEkle = (m: MaddeSayisi, yil: Yil, adet: number): { yerler: number[] } => {
    let y = m.yillar.get(yil);
    if (y === undefined) m.yillar.set(yil, (y = { adet: 0, yerler: [] }));
    y.adet += adet;
    return y;
  };
  const dagilimaEkle = (m: MaddeSayisi, s: Extract<KovaSatiri, { tur: "dagilim" }>, bozuk: string): void => {
    const n = m.dagilim.get(s.anahtar);
    m.dagilim.set(n === undefined ? kopya(s.anahtar, bozuk) : s.anahtar, (n ?? 0) + s.sayi);
    if (s.kume === "madde") m.anilma += s.sayi;
  };

  for await (const { sira, metin } of girdi.bolumler(Array.from({ length: bolumSayisi }, (_, i) => i))) {
    for (const { bas, satir } of satirlari(metin, "parca_bozuk")) {
      const s = coz(satir, "parca_bozuk");
      const m = maddesi(s.madde);
      if (s.tur === "dagilim") dagilimaEkle(m, s, "parca_bozuk");
      else {
        m.satir += s.adet;
        yilaEkle(m, s.yil, s.adet).yerler.push(satirYeri(sira, bas));
      }
    }
  }
  // Tabanda yılların satırı dağılımından gelir, toplamı dizininden: liste üyeleri burada açılmaz.
  for await (const { metin } of girdi.tabanUyeleri(Object.values(taban).map(({ d: [ofset, uzunluk] }) => ({ ofset, uzunluk })))) {
    for (const { satir } of satirlari(metin, "taban_tutmuyor")) {
      const s = coz(satir, "taban_tutmuyor");
      if (s.tur !== "dagilim") throw kalici("taban_tutmuyor");
      const m = maddesi(s.madde);
      dagilimaEkle(m, s, "taban_tutmuyor");
      if (s.kume === "madde") yilaEkle(m, (jsonCoz(s.anahtar, "taban_tutmuyor") as [string, string, string, string, Yil])[4], s.sayi);
    }
  }
  for (const [madde, { l }] of Object.entries(taban)) for (const [, , satir] of l) maddesi(madde).satir += satir;
  return maddeler;
}

/** Maddenin birimleri, yeni yıldan eskiye; tarihsizler sonda. */
function birimleri(madde: string, m: MaddeSayisi, taban: readonly ListeUyesi[], uyeSatiri: number): Birim[] {
  if (m.satir <= uyeSatiri) return [{ madde, yil: "hepsi", adet: m.satir, yerler: Float64Array.from([...m.yillar.values()].flatMap((y) => y.yerler)), taban: [...taban] }];
  // Tabanda tek üyesi olan madde yıla bölünmemiştir: üye her yıl için açılır, satırları süzülür.
  return [...m.yillar]
    .sort(([a], [b]) => (b ?? 0) - (a ?? 0))
    .map(([yil, { adet, yerler }]) => ({ madde, yil, adet, yerler: Float64Array.from(yerler), taban: taban.length === 1 ? [...taban] : taban.filter(([yeni]) => yili(yeni) === yil) }));
}

function gecislereBol(birimler: readonly Birim[], gecisSatiri: number): Birim[][] {
  const gecisler: Birim[][] = [];
  let dolu = Infinity;
  for (const b of birimler) {
    if (dolu + b.adet > gecisSatiri) {
      gecisler.push([]);
      dolu = 0;
    }
    gecisler.at(-1)!.push(b);
    dolu += b.adet;
  }
  return gecisler;
}

// --- listeler -------------------------------------------------------------------------------------------------------------

/** Kaydın tarihi; tarihsizde boş. */
const tarihi = (kayit: string): string => (kayit.startsWith("[null,") ? "" : kayit.slice(2, 12)); // ["2021-05-04",…

/** Yeni tarih önde, tarihsizler sonda; aynı günde satırın kod birimi sırası. */
function yenidenEskiye(kayitlar: readonly string[]): string[] {
  const gunler = new Map<string, string[]>();
  for (const k of kayitlar) {
    const l = gunler.get(tarihi(k));
    if (l === undefined) gunler.set(tarihi(k), [k]);
    else l.push(k);
  }
  return [...gunler.keys()].sort().reverse().flatMap((gun) => gunler.get(gun)!.sort());
}

/** Geçişin kayıtları, birim birim. Bölümün yalnız geçişe giren satırları açılır. */
async function kayitlariTopla(girdi: Girdi, gecis: readonly Birim[]): Promise<Map<Birim, string[]>> {
  const kayitlar = new Map<Birim, string[]>(gecis.map((b) => [b, []]));

  const tabandan = new Map<ListeUyesi, Birim[]>(); // bölünen maddenin üyesi birkaç birimdedir, bir kez açılır
  for (const b of gecis) for (const u of b.taban) tabandan.set(u, [...(tabandan.get(u) ?? []), b]);
  for await (const { uye, metin } of girdi.tabanUyeleri([...tabandan].map(([[, , satir, ofset, uzunluk], birimler]) => ({ birimler, satir, ofset, uzunluk })))) {
    const hedef = new Map(uye.birimler.map((b) => [b.yil, kayitlar.get(b)!]));
    let n = 0;
    for (const { satir } of satirlari(metin, "taban_tutmuyor")) {
      (hedef.get("hepsi") ?? hedef.get(yili(tarihi(satir) || null)))?.push(kopya(satir, "taban_tutmuyor"));
      n++;
    }
    if (n !== uye.satir) throw kalici("kova_tutmuyor");
  }

  const satirlar = new Map<number, { bas: number; birim: Birim }[]>(); // bölüm → satırları
  for (const birim of gecis) {
    for (const yer of birim.yerler) {
      const bolum = Math.floor(yer / COZULMUS_AZAMI_BAYT);
      const l = satirlar.get(bolum);
      const x = { bas: yer % COZULMUS_AZAMI_BAYT, birim };
      if (l === undefined) satirlar.set(bolum, [x]);
      else l.push(x);
    }
  }
  for await (const { sira, metin } of girdi.bolumler([...satirlar.keys()].sort((a, b) => a - b))) {
    for (const { bas, birim } of satirlar.get(sira)!) {
      const s = coz(metin.slice(bas, metin.indexOf("\n", bas)), "parca_bozuk");
      if (s.tur !== "liste" || s.madde !== birim.madde || (birim.yil !== "hepsi" && s.yil !== birim.yil)) throw kalici("parca_bozuk"); // bölüm ilk geçişten sonra değişmiş
      const acilan = jsonCoz(s.kayitlar, "parca_bozuk") as unknown[];
      if (acilan.length !== s.adet) throw kalici("kova_tutmuyor");
      const l = kayitlar.get(birim)!;
      for (const kayit of acilan) l.push(JSON.stringify(kayit));
    }
    satirlar.delete(sira);
  }
  return kayitlar;
}

// --- adım -----------------------------------------------------------------------------------------------------------------

/**
 * Bitmiş kovanın sonucu, dizininden: duran iş sürerken kova yeniden birleştirilmez. Dizin `.bin`den sonra yazılır; o yoksa kova yarımdır (`null`).
 * Başka kodun kovası alınmaz: yanlış dağılımı ne kova toplamı ne denetim görür (denetim yalnız liste satırlarını arar).
 * @throws kalıcı `kova_eski`: kova başka `KOVA_SURUMU` ile birleşmiş, `kova/` silinip sürdürülür (docs/kurulum.md §D.4); `kova_tutmuyor`: dizin bozuk ya da `.bin` onun gösterdiği boyda değil
 */
export async function hazirKova(ab: ArsivBaglami, surum: string, kova: number): Promise<KovaSonucu | null> {
  const d = await kovaDizini(ab, surum, kova, "kova_tutmuyor");
  if (d === null) return null;
  if (d.kova_surumu !== KOVA_SURUMU) throw kalici("kova_eski");
  if ((await ab.env.ARSIV_PAKET.head(surumYolu(surum, kovaAdi(kova, "bin"))))?.size !== d.binBoyu) throw kalici("kova_tutmuyor");
  const listeler = Object.values(d.maddeler).map((m) => m.l);
  const uyeler = listeler.flat();
  return { kova, kova_surumu: d.kova_surumu, madde: listeler.length, cift: uyeler.reduce((t, x) => t + x[2], 0), uye: listeler.length + uyeler.length, bayt: d.binBoyu, dizin_bayt: d.boy };
}

/**
 * Sürümün bir kovasını birleştirir; `kova/<kk>.bin`i, sonra dizinini yazar.
 * @throws kalıcı `parca_eksik`, `parca_bozuk`, `taban_tutmuyor` (tabanın kovası yok, bozuk, başka biçimde ya da başka `KOVA_SURUMU` ile birleşmiş), `kova_tutmuyor` (satır sayıları tutmuyor); `ayar.yaz`ın ve R2'nin hataları olduğu gibi
 */
export async function kovaAdimi(ab: ArsivBaglami, { surum, taban, kova }: { surum: string; taban: string | null; kova: number }, ayar: KovaAyari): Promise<KovaSonucu> {
  const { yaz, uyeSatiri = LISTE_UYE_SATIRI, gecisSatiri = GECIS_SATIRI, bellekBayt = KOVA_BELLEK_BAYT } = ayar;
  const yazici = new PaketYazici();
  const dizin: KovaDizini = { bicim: BICIM_SURUMU, kova_surumu: KOVA_SURUMU, surum, kova, maddeler: {} };

  /** Dağılım üyelerini yazar, listelerin geçişlerini çıkarır. Ayrı işlevdir: sayaçlar listeler okunurken bellekte kalmasın. */
  const hazirla = async (): Promise<{ girdi: Girdi; gecisler: Birim[][] }> => {
    const bolumler = await bolumleriOku(ab, surum, kova);
    const t = taban === null ? { maddeler: {}, kova_surumu: KOVA_SURUMU, boy: 0, binBoyu: 0 } : await kovaDizini(ab, taban, kova, "taban_tutmuyor");
    if (t?.kova_surumu !== KOVA_SURUMU) throw kalici("taban_tutmuyor");
    const toplam = bolumler.reduce((n, b) => n + b.uzunluk, t.boy + t.binBoyu);
    const tabanKovasi = taban === null || t.binBoyu === 0 ? null : { anahtar: surumYolu(taban, kovaAdi(kova, "bin")), ofset: 0, uzunluk: t.binBoyu };
    const girdi = new Girdi(ab, bolumler, tabanKovasi, toplam <= bellekBayt);
    const maddeler = await say(girdi, bolumler.length, t.maddeler);
    for (const m of maddeler.values()) if (m.satir !== m.anilma) throw kalici("kova_tutmuyor");
    const birimler: Birim[] = [];
    for (const madde of [...maddeler.keys()].sort()) {
      const m = maddeler.get(madde)!;
      const satirlar = [...m.dagilim].map(([anahtar, sayi]) => `${anahtar.slice(0, -1)},${sayi}]\n`);
      const { ofset, uzunluk } = await yazici.ekle(satirlar.sort().join(""));
      dizin.maddeler[madde] = { d: [ofset, uzunluk], l: [] };
      birimler.push(...birimleri(madde, m, t.maddeler[madde]?.l ?? [], uyeSatiri));
    }
    return { girdi, gecisler: gecislereBol(birimler, gecisSatiri) };
  };

  const { girdi, gecisler } = await hazirla();
  let cift = 0;
  for (let gecis = gecisler.shift(); gecis !== undefined; gecis = gecisler.shift()) {
    const kayitlar = await kayitlariTopla(girdi, gecis);
    for (const birim of gecis) {
      const l = yenidenEskiye(kayitlar.get(birim)!);
      kayitlar.delete(birim);
      if (l.length !== birim.adet) throw kalici("kova_tutmuyor");
      cift += l.length;
      for (let i = 0; i < l.length; i += uyeSatiri) {
        const uye = l.slice(i, i + uyeSatiri);
        const { ofset, uzunluk } = await yazici.ekle(`${uye.join("\n")}\n`);
        const eski = uye.findLast((k) => tarihi(k) !== "");
        dizin.maddeler[birim.madde]!.l.push([tarihi(uye[0]!) || null, eski === undefined ? null : tarihi(eski), uye.length, ofset, uzunluk]);
      }
    }
  }

  girdi.birak(); // `bitir` kovayı bir kez daha kopyalar
  const bayt = await yaz(surumYolu(surum, kovaAdi(kova, "bin")), yazici.bitir());
  const dizinYazici = new PaketYazici();
  await dizinYazici.ekle(JSON.stringify(dizin));
  const dizin_bayt = await yaz(surumYolu(surum, kovaAdi(kova, "json.gz")), dizinYazici.bitir());
  return { kova, kova_surumu: KOVA_SURUMU, madde: Object.keys(dizin.maddeler).length, cift, uye: yazici.uyeSayisi, bayt, dizin_bayt };
}
