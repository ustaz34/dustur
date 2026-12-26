// Kapının sayım okuyucusu (tasarım 2026-12-23 §6.2; tam sayım planı, Görev 5): yayımlanmış sayımdan bir maddenin dağılımı ve karar listesi. R2 düzeni ve satır biçimleri `surum.ts`tedir.
//
// Okuma sırası: `sayim/guncel.json` → `ozet.json` → `kova/<kk>.json.gz` → üyeler (aralık okuması). İşaret ile özet on dakika, son dört kova dizini işaret değişene kadar bellekte kalır.
//
// `null` yalnız «yayımlanmış sayım yok» demektir. Sayım var ama okunamıyorsa (R2 hatası, tanınmayan biçim, tutmayan sayı) hata fırlar: ikisi karışırsa ajan «sayım yapılmadı» sanır. Hata bellekte kalmaz.
// Biçimi ya da sayım sürümü bu koddakinden farklı sayım okunmaz: `SAYIM_SURUMU` artırılan kapı, yeni sayım yayımlanana kadar sayı veremez.
//
// Kapsam metni yalnız sayı, payda ve kapsam söyler; söz hep «anan»dır. Genel sınırları (`KAPSAM_SINIRLARI`) çağıran ekler: birkaç maddede yinelenmesinler. Günlüğe bir şey yazılmaz; çağıran `sayimHatasi`nın verdiği adı yazar.

import { arsivDaireAnahtari, arsivEtiketleri, daireCoz, daireNormal } from "../../daire-normal";
import { maddeYazimi, type Madde } from "../../karsi-tez/suzgec";
import { SONUC_TURLERI, Tarih, type KararDagilimi, type SonucTuru } from "../../tipler";
import type { ArsivBaglami } from "../baglam";
import { okumaKotasiyla } from "../okuma-kotasi";
import { uyeCoz } from "../paket";
import { D1_OKUMA_TAHMINI_SOGUK_KUCUK, type SogukKunye } from "../tipler";
import { BICIM_SURUMU, GUNCEL_ANAHTARI, kovaAdi, kovaNo, satirCoz, SAYIM_SURUMU, SURUM_KALIBI, surumYolu, type GuncelSurum, type KovaDizini, type ListeUyesi, type SurumOzeti } from "./surum";
import { usulMu } from "./usul-maddeleri";

/** `arsiv`: sayılan kaynaklar, karar sayıları ve tarihleri ("Yargıtay 9.820.145 karar (10 Mart 1997 – 3 Eylül 2025), Danıştay …"). `sayilmayan`: hiç kararı sayılmamış kaynaklar (`kunye.source`). */
export type SayimBilgisi = { surum: string; sayim_tarihi: string; arsiv: string; sayilmayan: readonly string[] };
/**
 * Verilen alanların hepsine uyan kararlar sayılır (`maddeDagilimi`) ve listelenir (`maddeKararlari`). Yıllar dahildir. `daire`: kullanıcının yazdığı ad (`3. HD`) ya da yanıttaki ad.
 * `mahkeme`: yalnız o mahkemenin kararları, bütün daire ve kurullarıyla. Daire alanına yazılan mahkeme adı da (`Yargıtay`, `AYM`) onu seçer (`suzgeciCoz`).
 */
export type SayimSuzgeci = { mahkeme?: Mahkeme; daire?: string; yil_bas?: number; yil_bit?: number };
/** `aym`: norm denetimi ve bireysel başvuru birlikte. */
type Mahkeme = "yargitay" | "danistay" | "aym";
/** `daire`: arşiv anahtarı (`3-hukuk-dairesi`). */
export type ListeKarari = { corpus_id: string; tarih: string | null; tur: SonucTuru; daire: string; karsi_oy: boolean | null };

const bozuk = (): Error => new Error("sayim_bozuk");
/** Çağıranın günlüğe yazabileceği hata adı (`sayim_nesnesi_yok`): yalnız bu dosyanın sabit iletileri. Başka hatanın iletisi içerikten parça taşıyabilir, yazılmaz: `null`. */
export const sayimHatasi = (hata: unknown): string | null => (hata instanceof Error && /^sayim_[a-z_]+$/.test(hata.message) ? hata.message : null);

/** İşaretin gösterdiği sürümün nesnesi R2'de yok: sürüm silinmiş olabilir, işaret yeniden okunur. */
class NesneYok extends Error {
  constructor() {
    super("sayim_nesnesi_yok");
  }
}

// --- R2 -----------------------------------------------------------------------------------------------------------------------

async function getir(ab: ArsivBaglami, anahtar: string, aralik?: { offset: number; length: number }): Promise<Uint8Array | null> {
  const nesne = await ab.env.ARSIV_PAKET.get(anahtar, aralik === undefined ? undefined : { range: aralik });
  return nesne === null ? null : new Uint8Array(await nesne.arrayBuffer());
}

/** JSON nesnesi; başka bir şeyse `sayim_bozuk` (JSON hatasının iletisi içerikten parça taşır). */
function nesneCoz<T extends object>(metin: string): T {
  let deger: unknown;
  try {
    deger = JSON.parse(metin);
  } catch {
    throw bozuk();
  }
  if (typeof deger !== "object" || deger === null) throw bozuk();
  return deger as T;
}

async function kucukJson<T extends object>(ab: ArsivBaglami, anahtar: string): Promise<T | null> {
  const bayt = await getir(ab, anahtar);
  return bayt === null ? null : nesneCoz<T>(new TextDecoder().decode(bayt));
}

/** Kovanın gzip üyesinin satırları. */
async function uyeSatirlari(ab: ArsivBaglami, surum: string, kova: number, offset: number, length: number): Promise<string[]> {
  const bayt = await getir(ab, surumYolu(surum, kovaAdi(kova, "bin")), { offset, length });
  if (bayt === null) throw new NesneYok();
  const metin = await uyeCoz(bayt);
  if (!metin.endsWith("\n")) throw bozuk();
  return metin.slice(0, -1).split("\n");
}

// --- bellek ---------------------------------------------------------------------------------------------------------------------

const BELLEK_MS = 10 * 60_000;
const DIZIN_AZAMI = 4;
let isaret: { yayin: string | null; bilgi: SayimBilgisi | null; bitis: number } | null = null;
/** `kova/<kk>.json.gz` yolu → dizin; en son okunan sonda. */
const dizinler = new Map<string, KovaDizini>();

export function sayimOnbelleginiBosalt(): void {
  isaret = null;
  dizinler.clear();
}

/** Yayımlanmış sayım yoksa `null`; R2 okunamadıysa ya da sayım tanınmıyorsa fırlatır. Bellekte 10 dakika kalır («yok» da). */
export async function sayimBilgisi(ab: ArsivBaglami): Promise<SayimBilgisi | null> {
  const simdi = ab.saat().getTime();
  if (isaret !== null && simdi < isaret.bitis) return isaret.bilgi;
  const okunan = (await isaretiOku(ab)) ?? (await isaretiOku(ab));
  if (okunan === null) throw new NesneYok();
  const { yayin, bilgi } = okunan;
  if (isaret?.yayin !== yayin) dizinler.clear(); // silinip aynı adla yeniden sayılmış sürüm eski dizinle okunmaz
  isaret = { yayin, bilgi, bitis: simdi + BELLEK_MS };
  return bilgi;
}

/** `null`: işaret, özeti olmayan bir sürümü gösteriyor (iki okuma arasında çevrilmiş ve eskisi silinmiş olabilir). */
async function isaretiOku(ab: ArsivBaglami): Promise<{ yayin: string | null; bilgi: SayimBilgisi | null } | null> {
  const g = await kucukJson<GuncelSurum>(ab, GUNCEL_ANAHTARI);
  if (g === null || g.surum === null) return { yayin: g?.yayin ?? null, bilgi: null };
  const { surum, yayin } = g;
  if (typeof surum !== "string" || !SURUM_KALIBI.test(surum)) throw bozuk();
  const ozet = await kucukJson<SurumOzeti>(ab, surumYolu(surum, "ozet.json"));
  if (ozet === null) return null;
  if (ozet.bicim !== BICIM_SURUMU || ozet.sayim_surumu !== SAYIM_SURUMU) throw new Error("sayim_bicimi_taninmiyor");
  if (ozet.surum !== surum || !Tarih.safeParse(ozet.sayim_tarihi).success) throw bozuk();
  return { yayin, bilgi: { surum, sayim_tarihi: ozet.sayim_tarihi, arsiv: arsivYaz(ozet.kaynaklar), sayilmayan: [...KAYNAK_ADLARI.keys()].filter((k) => (ozet.kaynaklar[k]?.adet ?? 0) === 0) } };
}

/** `b`nin sürümü silinmişse belleği boşaltıp yayındaki sürümle bir kez daha dener. */
async function surumdenOku<T>(ab: ArsivBaglami, b: SayimBilgisi, oku: (b: SayimBilgisi) => Promise<T>): Promise<T> {
  try {
    return await oku(b);
  } catch (hata) {
    if (!(hata instanceof NesneYok)) throw hata;
  }
  sayimOnbelleginiBosalt();
  const yeni = await sayimBilgisi(ab);
  if (yeni === null) throw new Error("sayim_yayinda_degil");
  return await oku(yeni);
}

async function dizinOku(ab: ArsivBaglami, surum: string, kova: number): Promise<KovaDizini> {
  const yol = surumYolu(surum, kovaAdi(kova, "json.gz"));
  let dizin = dizinler.get(yol);
  if (dizin === undefined) {
    const bayt = await getir(ab, yol);
    if (bayt === null) throw new NesneYok();
    dizin = nesneCoz<KovaDizini>(await uyeCoz(bayt));
    if (dizin.bicim !== BICIM_SURUMU) throw new Error("sayim_bicimi_taninmiyor");
    if (dizin.surum !== surum || dizin.kova !== kova) throw bozuk();
  }
  dizinler.delete(yol);
  dizinler.set(yol, dizin);
  if (dizinler.size > DIZIN_AZAMI) dizinler.delete(dizinler.keys().next().value!);
  return dizin;
}

type DagilimSatiri = { kume: string; kurum: string; daire: string; yil: number | null; tur: SonucTuru; sayi: number };

/** Maddenin dağılım satırları ve liste üyelerinin yerleri; sayımda anılmıyorsa ikisi de boştur. */
async function maddeyiOku(ab: ArsivBaglami, surum: string, anahtar: string): Promise<{ kova: number; satirlar: DagilimSatiri[]; uyeler: readonly ListeUyesi[] }> {
  const kova = kovaNo(anahtar);
  const kayit = (await dizinOku(ab, surum, kova)).maddeler[anahtar];
  if (kayit === undefined) return { kova, satirlar: [], uyeler: [] };
  const satirlar = (await uyeSatirlari(ab, surum, kova, ...kayit.d)).map((satir): DagilimSatiri => {
    const c = satirCoz(satir);
    if (c.tur !== "dagilim" || c.madde !== anahtar) throw bozuk();
    const [, , kurum, daire, yil, tur] = JSON.parse(c.anahtar) as [string, string, string, string, number | null, SonucTuru];
    if (!turMu(tur)) throw bozuk();
    return { kume: c.kume, kurum, daire, yil, tur, sayi: c.sayi };
  });
  // Dağılım ile liste aynı kararları sayar.
  if (satirlar.reduce((n, x) => (x.kume === "madde" ? n + x.sayi : n), 0) !== kayit.l.reduce((n, [, , satir]) => n + satir, 0)) throw bozuk();
  return { kova, satirlar, uyeler: kayit.l };
}
const turMu = (x: unknown): x is SonucTuru => (SONUC_TURLERI as readonly unknown[]).includes(x);

// --- adlar -----------------------------------------------------------------------------------------------------------------------

const sayiYaz = (n: number): string => n.toLocaleString("tr-TR");
/** `2021-11-02` → `2 Kasım 2021`. */
const gunYaz = (tarih: string): string => new Date(`${tarih}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const KAYNAK_ADLARI: ReadonlyMap<string, string> = new Map([
  ["yargitay", "Yargıtay"],
  ["danistay", "Danıştay"],
  ["emsal", "istinaf ve ilk derece"],
  ["aym_norm", "Anayasa Mahkemesi norm denetimi"],
  ["aym_bb", "Anayasa Mahkemesi bireysel başvuru"],
]);

function arsivYaz(kaynaklar: SurumOzeti["kaynaklar"]): string {
  const sira = [...new Set([...KAYNAK_ADLARI.keys(), ...Object.keys(kaynaklar)])];
  return sira
    .flatMap((kaynak) => {
      const k = kaynaklar[kaynak];
      if (k === undefined || k.adet === 0) return [];
      const tarihler = k.en_eski === null || k.en_yeni === null ? "" : ` (${gunYaz(k.en_eski)} – ${gunYaz(k.en_yeni)})`;
      return [`${KAYNAK_ADLARI.get(kaynak) ?? kaynak} ${sayiYaz(k.adet)} karar${tarihler}`];
    })
    .join(", ");
}

/** Hiç kararı sayılmamış mahkemeler; hepsi sayıldıysa `null`. Yazılmasaydı yalnız ilk derecenin dışarıda olduğunu okuyan, istinafı sayılmış sanırdı. */
export function sayilmayanCumlesi({ sayilmayan }: Pick<SayimBilgisi, "sayilmayan">): string | null {
  const aym = sayilmayan.filter((k) => k.startsWith("aym_"));
  const adlar = [
    ...sayilmayan.filter((k) => !aym.includes(k)).map((k) => (k === "emsal" ? "istinaf" : KAYNAK_ADLARI.get(k)!)),
    ...(aym.length === 0 ? [] : [aym.length === 1 ? KAYNAK_ADLARI.get(aym[0]!)! : "Anayasa Mahkemesi"]),
  ];
  if (adlar.length === 0) return null;
  const soz = adlar.length === 1 ? adlar[0]! : `${adlar.slice(0, -1).join(", ")} ve ${adlar.at(-1)}`;
  return `${soz.charAt(0).toLocaleUpperCase("tr")}${soz.slice(1)} kararları bu sayımda yoktur.`;
}

const AYM_BIRIMLERI: ReadonlyMap<string, string> = new Map([
  ["birinci-bolum", "Birinci Bölüm"],
  ["ikinci-bolum", "İkinci Bölüm"],
  ["genel-kurul", "Genel Kurul"],
]);

/** `daireNormal` anahtarıyla. */
const MAHKEME_ADLARI: ReadonlyMap<string, Mahkeme> = new Map([
  ["yargitay", "yargitay"],
  ["danistay", "danistay"],
  ["anayasa-mahkemesi", "aym"],
  ["aym", "aym"],
]);
const MAHKEME_SUZGECI: Readonly<Record<Mahkeme, string>> = {
  yargitay: "yalnız Yargıtay kararları",
  danistay: "yalnız Danıştay kararları",
  aym: "yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru)",
};

/** Anayasa Mahkemesi biriminin yanıttaki adı (`AYM 2. Bölüm` → «Anayasa Mahkemesi İkinci Bölüm», `Genel Kurulu` → «Genel Kurul»); başka birimde `null`. Mahkemesi yazılmamış ad mahkemesiz kalır. */
export function aymBirimi(daire: string): string | null {
  const [, onek, govde] = /^(anayasa-mahkemesi-|aym-)?(.*)$/.exec(daireNormal(daire))!;
  const ad = AYM_BIRIMLERI.get(govde!.replace(/^genel-kurulu$/, "genel-kurul"));
  return ad === undefined ? null : onek === undefined ? ad : `Anayasa Mahkemesi ${ad}`;
}

/**
 * Süzgecin okunduğu hâli. Daire alanına mahkeme adı yazıldıysa süzgeç bütün mahkemedir: ad daire sanılsaydı «Anayasa Mahkemesi» yalnız birimi yazılmamış kararları (norm denetimi) sayardı. Anayasa Mahkemesi biriminin adı
 * yanıttaki yazıma çevrilir.
 */
export function suzgeciCoz(s: SayimSuzgeci): SayimSuzgeci {
  if (s.daire === undefined) return s;
  const mahkeme = s.mahkeme === undefined ? MAHKEME_ADLARI.get(daireNormal(s.daire)) : undefined;
  return mahkeme === undefined ? { ...s, daire: aymBirimi(s.daire) ?? s.daire } : { ...s, mahkeme, daire: undefined };
}

const MAHKEME_KAYNAKLARI: Readonly<Record<Mahkeme, readonly string[]>> = { yargitay: ["yargitay"], danistay: ["danistay"], aym: ["aym_norm", "aym_bb"] };
/** Dairenin kararlarını taşıyan kaynaklar; mahkemesi adından anlaşılmıyorsa `null`. */
function daireninKaynaklari(daire: string): readonly string[] | null {
  if (/(?:^|-)(?:bolge-(?:adliye|idare)|bam|bim|istinaf)(?:-|$)/.test(daireNormal(daire))) return ["emsal"];
  const aym = aymBirimi(daire);
  if (aym !== null) return aym.endsWith("Bölüm") ? ["aym_bb"] : MAHKEME_KAYNAKLARI.aym; // bölümler yalnız bireysel başvuruda karar verir
  const c = daireCoz(daire);
  return c === null ? null : MAHKEME_KAYNAKLARI[c.alan === "idare" ? "danistay" : "yargitay"];
}
/** Süzgeçteki mahkemenin hiçbir kararı sayılmamış: orada 0, «maddeyi anan karar yok» demek değildir. Mahkemesi adından anlaşılmayan dairede `false`; onun kaynağını arşivdeki künyesi söyler. */
export function mahkemesiSayilmadi({ sayilmayan }: Pick<SayimBilgisi, "sayilmayan">, s: SayimSuzgeci): boolean {
  const { mahkeme, daire } = suzgeciCoz(s);
  return [mahkeme === undefined ? null : MAHKEME_KAYNAKLARI[mahkeme], daire === undefined ? null : daireninKaynaklari(daire)].some((l) => l !== null && l.every((k) => sayilmayan.includes(k)));
}

/** Yargıtay ya da Danıştay biriminin tam adı; tanınmayan ad olduğu gibi kalır. */
function birimAdi(daire: string): string {
  const c = daireCoz(daire);
  return c === null ? daire : c.alan === "idare" ? `Danıştay ${c.ad}` : c.ad;
}

/** Sayımdaki birimin yanıttaki adı. `kurum`: sayımın mahkemesi (`yargitay`, `aym_bireysel`). İstinafta anahtarın kendisidir. */
function daireAdi(kurum: string, anahtar: string): string {
  if (kurum === "yargitay" || kurum === "danistay") return birimAdi(anahtar);
  if (!kurum.startsWith("aym_")) return anahtar;
  return anahtar === kurum ? "Anayasa Mahkemesi" : `Anayasa Mahkemesi ${AYM_BIRIMLERI.get(anahtar) ?? anahtar}`; // birimi yazılmamış kararın anahtarı mahkemenin adıdır
}

// --- süzgeç ---------------------------------------------------------------------------------------------------------------------

function suzgecKur(s: SayimSuzgeci) {
  const { mahkeme, daire, yil_bas, yil_bit } = suzgeciCoz(s);
  const mahkemeUyar = (kurum: string): boolean => mahkeme === undefined || (mahkeme === "aym" ? kurum.startsWith("aym_") : kurum === mahkeme);
  const yazilan = daire === undefined ? "" : daireNormal(daire);
  const aranan = daire === undefined ? "" : arsivDaireAnahtari(daireCoz(daire)?.ad ?? daire);
  const birimler = new Map<string, { ad: string; uyar: boolean }>(); // adı çözmek pahalıdır, ağır maddede on binlerce satır vardır
  const yilli = yil_bas !== undefined || yil_bit !== undefined;
  return {
    suzulur: mahkeme !== undefined || daire !== undefined || yilli,
    /** Birimin yanıttaki adı ve süzgece uyup uymadığı: birim ya anahtarıyla ya da o adla eşleşir, mahkeme de istenen olmalıdır. */
    birim(kurum: string, anahtar: string): { ad: string; uyar: boolean } {
      const yer = `${kurum}/${anahtar}`;
      let b = birimler.get(yer);
      if (b === undefined) {
        const ad = daireAdi(kurum, anahtar);
        birimler.set(yer, (b = { ad, uyar: mahkemeUyar(kurum) && (daire === undefined || anahtar === aranan || daireNormal(ad) === yazilan) }));
      }
      return b;
    },
    yilUyar: (yil: number | null): boolean => !yilli || (yil !== null && yil >= (yil_bas ?? -Infinity) && yil <= (yil_bit ?? Infinity)),
  };
}
const yiliAl = (tarih: string): number => Number(tarih.slice(0, 4));
const yiliVarsa = (tarih: string | null): number | null => (tarih === null ? null : yiliAl(tarih));

function suzgecYaz(s: SayimSuzgeci): string {
  const { mahkeme, daire, yil_bas, yil_bit } = suzgeciCoz(s);
  const yillar =
    yil_bas === undefined ? (yil_bit === undefined ? null : `${yil_bit} ve öncesi`) : yil_bit === undefined ? `${yil_bas} ve sonrası` : yil_bas === yil_bit ? `${yil_bas} yılı` : `${yil_bas}–${yil_bit} yılları`;
  return [mahkeme === undefined ? null : MAHKEME_SUZGECI[mahkeme], daire === undefined ? null : `«${birimAdi(daire)}»`, yillar].filter((x) => x !== null).join(", ");
}

// --- dağılım --------------------------------------------------------------------------------------------------------------------

type Satir = KararDagilimi["satirlar"][number];
export const DAGILIM_SATIR_AZAMI = 40;

const kodSirasi = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Büyük sayı önce; eşitlikte yeni yıl (tarihsiz sonda), sonra ad. */
const satirSirasi = (a: Satir, b: Satir): number => b.sayi - a.sayi || (b.yil ?? 0) - (a.yil ?? 0) || kodSirasi(a.daire, b.daire) || kodSirasi(a.tur, b.tur);

/** Toplanan satırların `daire` alanı. */
const TOPLANAN = "öbür yıl ve daireler";

/** En büyük `ayri` satır kalır, kalanı tür başına tek satırda toplanır; toplam değişmez. Satır sayısı `azami`yi yalnız toplanan türler ondan çoksa aşar. */
function satirlariTopla(satirlar: Satir[], azami: number): { satirlar: Satir[]; ayri: number } {
  if (satirlar.length <= azami) return { satirlar, ayri: satirlar.length };
  const kalanTurler = (n: number): number => new Set(satirlar.slice(n).map((x) => x.tur)).size;
  let ayri = azami;
  while (ayri > 0 && ayri + kalanTurler(ayri) > azami) ayri--;
  const kalan = new Map<SonucTuru, number>();
  for (const { tur, sayi } of satirlar.slice(ayri)) kalan.set(tur, (kalan.get(tur) ?? 0) + sayi);
  const toplanan = [...kalan].map(([tur, sayi]): Satir => ({ yil: null, daire: TOPLANAN, tur, sayi }));
  return { satirlar: [...satirlar.slice(0, ayri), ...toplanan.sort(satirSirasi)], ayri };
}

/** Maddenin süzülmüş dağılımı. Anılmayan maddede `payda` 0'dır. `kapsam` neyin sayıldığını söyler. */
export async function maddeDagilimi(ab: ArsivBaglami, bilgi: SayimBilgisi, m: Madde, s: SayimSuzgeci, satirAzami = DAGILIM_SATIR_AZAMI): Promise<KararDagilimi> {
  const { kanun_no, madde } = maddeYazimi(m);
  const anahtar = `${kanun_no}/${madde}`;
  const usul = usulMu(kanun_no, madde);
  return await surumdenOku(ab, bilgi, async (b) => {
    const suzgec = suzgecKur(s);
    const tur_toplamlari = Object.fromEntries(SONUC_TURLERI.map((t) => [t, 0])) as Record<SonucTuru, number>;
    const hucreler = new Map<string, Satir>();
    /** Süzülmüş kümelerin toplamı. */
    const kumeler = new Map<string, number>();
    let suzgecsiz = 0;
    let tarihsiz = 0;
    for (const { kume, kurum, daire, yil, tur, sayi } of (await maddeyiOku(ab, b.surum, anahtar)).satirlar) {
      const asil = kume === (usul ? "usul" : "madde");
      if (asil) suzgecsiz += sayi;
      const { ad, uyar } = suzgec.birim(kurum, daire);
      if (!uyar) continue;
      if (!suzgec.yilUyar(yil)) {
        if (asil && yil === null) tarihsiz += sayi;
        continue;
      }
      kumeler.set(kume, (kumeler.get(kume) ?? 0) + sayi);
      if (!asil) continue;
      tur_toplamlari[tur] += sayi;
      const hucre = JSON.stringify([yil, ad, tur]);
      const onceki = hucreler.get(hucre);
      if (onceki === undefined) hucreler.set(hucre, { yil, daire: ad, tur, sayi });
      else onceki.sayi += sayi;
    }

    const payda = kumeler.get(usul ? "usul" : "madde") ?? 0;
    const { satirlar, ayri } = satirlariTopla([...hucreler.values()].sort(satirSirasi), satirAzami);
    const sayilmayan = sayilmayanCumlesi(b);
    const cumleler = [
      `Arşivde bu maddeyi anan kararlar sayıldı. Sayılan arşiv: ${b.arsiv}. İlk derece kararları sayıya girmez.${sayilmayan === null ? "" : ` ${sayilmayan}`} Sayım günü ${gunYaz(b.sayim_tarihi)}; sonraki kararlar bu sayıda yoktur.`,
      ...(!suzgec.suzulur ? [] : [`Süzgeç: ${suzgecYaz(s)}; süzgeçsiz toplam ${sayiYaz(suzgecsiz)} karar.`]),
      ...(tarihsiz === 0 ? [] : [`Tarihi okunamayan ${sayiYaz(tarihsiz)} karar yıl süzgecinin dışında kaldı.`]),
      ...(usul ? ["Usul maddesi olduğu için usul maddelerinin kümesinden sayıldı."] : []),
      ...oburKumeler(kumeler),
      ...(payda === 0 ? ["Bu kapsamda maddeyi anan karar sayılmadı; bu, karar olmadığını göstermez."] : []),
      ...(hucreler.size === ayri ? [] : [toplamaCumlesi(satirlar.length, ayri)]),
    ];
    return { kanun_no, madde, payda, okunamayan: tur_toplamlari.okunamadi, tur_toplamlari, satirlar, kapsam: cumleler.join(" "), sayim_tarihi: b.sayim_tarihi, surum: b.surum };
  });
}

const toplamaCumlesi = (satir: number, ayri: number): string =>
  ayri === 0
    ? `Dağılım tür başına bir «${TOPLANAN}» satırında toplandı (${satir} satır).`
    : `Toplam ${satir} satır yazıldı: sayısı en büyük ${ayri} satır ayrı, kalanı tür başına bir «${TOPLANAN}» satırında.`;

/**
 * Okunmuş dağılımın `satirAzami` ile okunmuş gibi kısaltılmışı: satırlar aynı kuralla toplanır, `kapsam` yazılan satırı söyler. `payda` ve tür toplamları aynıdır. Satır azalmayacaksa (her satır ayrı türdense)
 * `d`nin kendisi döner: yıl ve daire boşuna silinmez.
 */
export function dagilimiKisalt(d: KararDagilimi, satirAzami: number): KararDagilimi {
  const { satirlar, ayri } = satirlariTopla(d.satirlar, satirAzami);
  if (satirlar.length === d.satirlar.length) return d;
  const toplanmis = d.satirlar.filter((x) => x.daire === TOPLANAN).length;
  const cumle = toplamaCumlesi(satirlar.length, ayri);
  return { ...d, satirlar, kapsam: toplanmis === 0 ? `${d.kapsam} ${cumle}` : d.kapsam.replace(toplamaCumlesi(d.satirlar.length, d.satirlar.length - toplanmis), () => cumle) };
}

/**
 * Yıl ve daire söyleyen satırı kalmamış dağılımın satırları `tur_toplamlari`nı yineler: atılır, `kapsam` bunu yazar. `payda` ve tür toplamları aynıdır. Ayrı satırı olan dağılımda `d`nin kendisi döner.
 */
export function yineleyenSatirlariAt(d: KararDagilimi): KararDagilimi {
  if (d.satirlar.length === 0 || d.satirlar.some((x) => x.daire !== TOPLANAN)) return d;
  return { ...d, satirlar: [], kapsam: d.kapsam.replace(toplamaCumlesi(d.satirlar.length, 0), "Yıl ve daire satırları yazılmadı; türlere göre sayılar tur_toplamlari alanındadır.") };
}

/** Paydaya katılmayan kümeler. `eski_kanun_olabilir` ayrı karar değil, sayılanların içinden bir işarettir. */
function oburKumeler(kumeler: ReadonlyMap<string, number>): string[] {
  const cumle = (kume: string, yaz: (n: string) => string): string[] => {
    const n = kumeler.get(kume) ?? 0;
    return n === 0 ? [] : [yaz(sayiYaz(n))];
  };
  return [
    ...cumle("karsi_oy", (n) => `${n} kararda bu madde yalnız kararın kapanışından sonra (karşı oy, imza notu) geçiyor; sayıya girmez.`),
    ...cumle("degistiren", (n) => `${n} kararda başka bir hükmü değiştiren kanunun maddesi olarak anılıyor; sayıya girmez.`),
    ...cumle("eski_kanun_olabilir", (n) => `Sayılan kararların ${n} tanesinde kanunun numarası yazmıyor; aynı adlı eski kanunu anıyor olabilir.`),
  ];
}

// --- karar listesi ----------------------------------------------------------------------------------------------------------------

/**
 * Bir soruda okunan liste satırı ve üyesi. Tek üye 5.000 satırdır; seyrek yıllar tek satırlık üyelerdir, orta büyüklükteki maddede ender türlere sekiz üye yetmiyordu.
 *
 * Bir `maddeKararlari` en çok 18 R2 okuması yapar: kova dizini (bellekte yoksa), dağılım üyesi, 16 liste üyesi. Yayımlanmış sayım da bellekte yoksa `sayimBilgisi` iki okuma ekler (işaret, özet): 20.
 * Sürüm okunurken silinirse iş yayındaki sürümle bir kez baştan yapılır (en çok 40 okuma).
 */
const OKUNAN_SATIR_AZAMI = 20_000;
const OKUNAN_UYE_AZAMI = 16;
/** Worker aynı anda en çok altı bağlantı açar; fazlası sırada bekler. */
const AYNI_ANDA_OKUMA = 6;
const UST_KURULLAR: ReadonlySet<string> = new Set(["hukuk-genel-kurulu", "ceza-genel-kurulu", "idare-dava-daireleri-kurulu", "vergi-dava-daireleri-kurulu"]);

/** Seçimin payı: bir tür ya da üst kurullar. */
type Pay = SonucTuru | "ust";
/** Süzgece uyan ve sonucu okunan kararların bir yılı ve türü. `kalan`: okunan üyelerde henüz görülmeyen karar. */
type Hucre = { yil: number | null; sira: number; tur: SonucTuru; ust: boolean; kalan: number };
/** `satir`: kaydın kendisi; aynı günün kararlarını sıralar. */
type Okunan = { karar: ListeKarari; satir: string; sira: number; ust: boolean };

/** Seçimdeki sıra, küçük önce: yeni yıldan eskiye, sonra tarihsizler, en sonda sayım gününden sonraki tarihler (yanlış yazılmıştır, en yeni sayılmaz). */
const yilSirasi = (yil: number | null, ileri: boolean): number => (yil === null ? 10_000 : (ileri ? 20_000 : 0) - yil);
const okunanSirasi = (a: Okunan, b: Okunan): number => a.sira - b.sira || kodSirasi(b.karar.tarih ?? "", a.karar.tarih ?? "") || kodSirasi(a.satir, b.satir);

/** Yeni üye önde; aynı günün üyeleri dizindeki sırada kalır. */
const uyeSirasi = ([yeniA, eskiA]: ListeUyesi, [yeniB, eskiB]: ListeUyesi): number => kodSirasi(yeniB ?? "", yeniA ?? "") || kodSirasi(eskiB ?? "", eskiA ?? "");

async function listeUyesi(ab: ArsivBaglami, surum: string, kova: number, [, , satir, ofset, uzunluk]: ListeUyesi): Promise<{ karar: ListeKarari; satir: string }[]> {
  const satirlar = await uyeSatirlari(ab, surum, kova, ofset, uzunluk);
  if (satirlar.length !== satir) throw bozuk();
  return satirlar.map((x) => {
    const k = nesneCoz<unknown[]>(x);
    if (k.length !== 5 || !turMu(k[1]) || typeof k[4] !== "string") throw bozuk();
    const [tarih, tur, daire, karsi_oy, corpus_id] = k as [string | null, SonucTuru, string, boolean | null, string];
    return { karar: { corpus_id, tarih, tur, daire, karsi_oy }, satir: x };
  });
}

/** Künyenin kaynağı, sayımın mahkeme adıyla (`daireAdi`). */
function kararinKurumu(corpusId: string): string {
  const kaynak = corpusId.slice(0, corpusId.indexOf(":"));
  return kaynak === "aym_bb" ? "aym_bireysel" : kaynak;
}

/** Sıralı kararlardan paylara düşenler. Üst kurul kararı önce `ust` payından alınır, o dolunca türünün payından. */
function paylastir(sirali: readonly Okunan[], pay: { turBasina: number; ust: number }): Map<Pay, Okunan[]> {
  const paylar = new Map<Pay, Okunan[]>([["ust", []]]);
  for (const k of sirali) {
    const ust = paylar.get("ust")!;
    if (k.ust && ust.length < pay.ust) {
      ust.push(k);
      continue;
    }
    const l = paylar.get(k.karar.tur);
    if (l === undefined) paylar.set(k.karar.tur, pay.turBasina > 0 ? [k] : []);
    else if (l.length < pay.turBasina) l.push(k);
  }
  return paylar;
}

/** Payı değiştirebilecek okunmamış kararlar: pay dolmadıysa hepsi, dolduysa yalnız son seçilenden yeni yıllardakiler. */
function eksikHucreler(pay: Pay, secilen: readonly Okunan[], azami: number, hucreler: readonly Hucre[]): Hucre[] {
  if (azami === 0) return [];
  const sinir = secilen.length < azami ? Infinity : secilen[azami - 1]!.sira;
  return hucreler.filter((h) => h.kalan > 0 && h.sira < sinir && (pay === "ust" ? h.ust : h.tur === pay));
}

type OkunacakYil = { sira: number; yogunluk: number; uyeler: ListeUyesi[] };

/**
 * Payın okunacak yılları, yeniden eskiye: kendinden yeni kararlar payı doldurmaya yetmeyen her yıl. Biri okununca öbürü gereksizleşmez (tek ayrık: üst kurul payından düşen karar türünün payını doldurabilir), bu yüzden
 * birlikte okunabilirler; sonraki yılların gerekip gerekmediği bunlar okununca belli olur.
 * `yogunluk`: yılın okunacak satırı başına payın beklediği karar. `bekleyen`: yılın okunmamış üyeleri.
 */
function okunacakYillar(eksik: readonly Hucre[], secilen: readonly Okunan[], azami: number, bekleyen: ReadonlyMap<number | null, ListeUyesi[]>): OkunacakYil[] {
  const yillar = new Map<number, { yil: number | null; kalan: number }>();
  for (const { yil, sira, kalan } of eksik) yillar.set(sira, { yil, kalan: (yillar.get(sira)?.kalan ?? 0) + kalan });
  const l: OkunacakYil[] = [];
  let yeniler = 0;
  for (const [sira, { yil, kalan }] of [...yillar].sort(([a], [b]) => a - b)) {
    if (secilen.filter((k) => k.sira < sira).length + yeniler >= azami) break;
    yeniler += kalan;
    const uyeler = bekleyen.get(yil) ?? [];
    if (uyeler.length === 0) throw bozuk(); // dağılımın saydığı karar listede yok
    l.push({ sira, yogunluk: kalan / uyeler.reduce((n, [, , satir]) => n + satir, 0), uyeler });
  }
  return l;
}

/**
 * Birlikte okunacak üyeler; `bekleyen`den alınırlar. Her seferinde, okunacak satır başına en çok karar bekleyen payın sıradaki yılı seçilir. Sıradaki yılı satır sınırına sığmayan pay atlanır, sığan okunur.
 * Bir yılın iki üyesi birlikte okunmaz: ilki yetebilir.
 */
function uyeleriSec(paylar: readonly (readonly OkunacakYil[])[], uyeAzami: number, satirAzami: number): ListeUyesi[] {
  const secilen: ListeUyesi[] = [];
  const alinan = new Set<ListeUyesi[]>();
  let satir = 0;
  while (secilen.length < uyeAzami) {
    let siradaki: OkunacakYil | undefined;
    for (const yillar of paylar) {
      const y = yillar.find((x) => !alinan.has(x.uyeler));
      if (y === undefined || satir + y.uyeler[0]![2] > satirAzami) continue;
      if (siradaki === undefined || y.yogunluk > siradaki.yogunluk || (y.yogunluk === siradaki.yogunluk && y.sira < siradaki.sira)) siradaki = y;
    }
    if (siradaki === undefined) break;
    alinan.add(siradaki.uyeler);
    const uye = siradaki.uyeler.shift()!;
    satir += uye[2];
    secilen.push(uye);
  }
  return secilen;
}

export type MaddeKararlari = { secilen: ListeKarari[]; bakilan: number; toplam: number; suzgecsiz: number; eksik: SonucTuru[] };

/**
 * Maddeyi anan kararlardan yeni tarihli olanlar: her türden en çok `turBasina`, ayrıca en çok `ust` genel kurul ya da dava daireleri kurulu kararı (o pay dolunca kurul kararı da türünün payından sayılır).
 * Sonucu okunamayan karar seçilmez. Tarihsiz karar ve sayım gününden sonraki tarih sonda gelir.
 *
 * Çok anılan maddenin listesi yıllara bölünmüştür; hangi yılın okunacağını dağılım söyler: payın kararlarını taşımayan yıl hiç okunmaz. Gerekli yıllar altışar altışar okunur; sıra, okunacak satır başına en çok
 * karar bekleyen payındır: kalabalık bir yıldaki ender tür, öbür türlerin sınırını yemez. En çok 20.000 satır ve 16 üye okunur. `butceMs` verilirse o süre dolduktan sonra yeni liste
 * okuması başlamaz; süren okuma kesilmez, kova dizini ve dağılım üyesi süre dolsa da okunur: toplam süreyi çağıran sınırlar.
 *
 * `toplam`: süzgece uyan bütün kararlar (`maddeDagilimi`nin `payda`sı); `bakilan`: bunlardan okunan üyelerde olanlar; `suzgecsiz`: maddeyi anan bütün kararlar.
 * `eksik`: bu sınırlar yüzünden en yeni kararlarının hepsi okunmayan türler. Bu türlerde «karar yok» ya da «en yenisi bu» DENEMEZ. Boşsa seçim, bütün liste okunmuş gibidir.
 * Yalnız `madde` kümesi: usul maddesinde sayılar 0'dır.
 */
export async function maddeKararlari(ab: ArsivBaglami, bilgi: SayimBilgisi, m: Madde, s: SayimSuzgeci, azami: { turBasina: number; ust: number; butceMs?: number }): Promise<MaddeKararlari> {
  const bitis = ab.saat().getTime() + (azami.butceMs ?? Infinity);
  const { kanun_no, madde } = maddeYazimi(m);
  return await surumdenOku(ab, bilgi, async (b) => {
    const { kova, satirlar, uyeler } = await maddeyiOku(ab, b.surum, `${kanun_no}/${madde}`);
    const suzgec = suzgecKur(s);
    const sayimYili = yiliAl(b.sayim_tarihi);
    const hucreler = new Map<string, Hucre>();
    const hucreAdi = (yil: number | null, tur: SonucTuru, ust: boolean): string => `${yil}/${tur}/${ust}`;
    let suzgecsiz = 0;
    let toplam = 0;
    for (const { kume, kurum, daire, yil, tur, sayi } of satirlar) {
      if (kume !== "madde") continue;
      suzgecsiz += sayi;
      if (!suzgec.birim(kurum, daire).uyar || !suzgec.yilUyar(yil)) continue;
      toplam += sayi;
      if (tur === "okunamadi") continue;
      const ust = UST_KURULLAR.has(daire);
      const h = hucreler.get(hucreAdi(yil, tur, ust));
      if (h === undefined) hucreler.set(hucreAdi(yil, tur, ust), { yil, sira: yilSirasi(yil, yil !== null && yil > sayimYili), tur, ust, kalan: sayi });
      else h.kalan += sayi;
    }

    // Yılın okunmamış üyeleri, yeniden eskiye. Az anılan maddenin tek üyesi bütün yılların üyesidir.
    const bekleyen = new Map<number | null, ListeUyesi[]>();
    const sirali = [...uyeler].sort(uyeSirasi);
    if (sirali.length === 1) for (const { yil } of hucreler.values()) bekleyen.set(yil, sirali);
    else for (const u of sirali) bekleyen.set(yiliVarsa(u[0]), [...(bekleyen.get(yiliVarsa(u[0])) ?? []), u]);

    const okunan: Okunan[] = [];
    let bakilan = 0;
    let okunanSatir = 0;
    let okunanUye = 0;
    for (;;) {
      const paylar = paylastir(okunan.sort(okunanSirasi), azami);
      const eksik = new Set<SonucTuru>();
      const yillar: OkunacakYil[][] = [];
      for (const pay of ["ust", ...SONUC_TURLERI] as const) {
        const [secilen, payAzami] = [paylar.get(pay) ?? [], pay === "ust" ? azami.ust : azami.turBasina];
        const l = eksikHucreler(pay, secilen, payAzami, [...hucreler.values()]);
        for (const { tur } of l) eksik.add(tur);
        yillar.push(okunacakYillar(l, secilen, payAzami, bekleyen));
      }
      const okunacak = ab.saat().getTime() < bitis ? uyeleriSec(yillar, Math.min(AYNI_ANDA_OKUMA, OKUNAN_UYE_AZAMI - okunanUye), OKUNAN_SATIR_AZAMI - okunanSatir) : [];
      if (okunacak.length === 0) {
        const secilen = [...paylar.values()].flat().sort(okunanSirasi).map((x) => x.karar);
        return { secilen, bakilan, toplam, suzgecsiz, eksik: SONUC_TURLERI.filter((t) => eksik.has(t)) };
      }
      okunanUye += okunacak.length;
      okunanSatir += okunacak.reduce((n, [, , satir]) => n + satir, 0);
      for (const { karar, satir } of (await Promise.all(okunacak.map((uye) => listeUyesi(ab, b.surum, kova, uye)))).flat()) {
        const yil = yiliVarsa(karar.tarih);
        if (!suzgec.yilUyar(yil) || !suzgec.birim(kararinKurumu(karar.corpus_id), karar.daire).uyar) continue;
        bakilan++;
        if (karar.tur === "okunamadi") continue;
        const ust = UST_KURULLAR.has(karar.daire);
        const h = hucreler.get(hucreAdi(yil, karar.tur, ust));
        if (h === undefined || h.kalan === 0) throw bozuk(); // listedeki karar dağılımda yok
        h.kalan--;
        okunan.push({ karar, satir, sira: yilSirasi(yil, karar.tarih !== null && karar.tarih > b.sayim_tarihi), ust });
      }
    }
  });
}

/** Kararların soğuk künyeleri: `corpus_id` birincil anahtarıyla, tek sorgu. `CROSS JOIN` sırayı sabitler, tablo hiçbir planda taranmaz. Künyesi bulunmayan kimlik sonuçta yoktur. */
export async function sogukKunyeleriGetir(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Map<string, SogukKunye>> {
  if (kimlikler.length === 0) return new Map();
  const { results } = await okumaKotasiyla(ab, D1_OKUMA_TAHMINI_SOGUK_KUCUK, () =>
    ab.env.ARSIV_SOGUK.prepare(
      `SELECT corpus_id, source, daire, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256
FROM json_each(?1) AS j CROSS JOIN kunye WHERE kunye.corpus_id = j.value`,
    )
      .bind(JSON.stringify([...new Set(kimlikler)]))
      .all<SogukKunye>(),
  );
  return new Map(results.map((k) => [k.corpus_id, k]));
}
