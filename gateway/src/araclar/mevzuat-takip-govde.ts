// `mevzuat_takip`in gövdesi (girdi ve tanım: `mevzuat-takip.ts`). `tarihce-govde.ts` gibi ayrı modülde derlenir; kapının işlevleri `kapi`dan gelir.

import type { z } from "zod";

import type { ArsivBaglami } from "../arsiv/baglam";
import { maddeyeDokunur, yeniOnce, type TarihceDegisikligi, type TarihceKaydi as Kayit } from "../dayanak/tarihce";
import { kapi } from "../dayanak/tarihce-kopru";
import { damgalar, kanunuOku, kayitGunu, kayitlariYaz, sadeMetin, type OkunanKanun } from "../dayanak/tarihce-oku";
import type { FederasyonBaglami } from "../federasyon";
import { gunMu, istanbulZamani } from "../gun";
import { sha256Hex } from "../ozet";
import type { Sebep, TakipSonucu } from "../tipler";
import type { Zarf } from "../zarf";
import { maddeNoCoz, maddeNoYaz, type MaddeNo } from "./madde-ayikla";
import type { MevzuatTakipGirdisi } from "./mevzuat-takip";
import type { KanunHedefi } from "./tarihce";
import { ARSIV_KAPALI, ARSIVDE_YOK, arsivdenOku, arsivsizZarf, kaydiKisalt, maddeninKayitlari } from "./tarihce-govde";

export const TAKIP_AZAMI = 100;
/** Bir çağrıda metni okunan en çok kanun ve okumaların toplam süresi. */
export const TAKIP_OKUMA_AZAMI = 10;
const TAKIP_BUTCESI_MS = 15_000;
/** Bütün çağrının D1 ve KV beklemeleri bu süreyi (ve çağıranın `sonAn`ını) aşmaz; tek bir KV işi de `KV_SINIRI_MS`ten çok beklenmez. */
const TAKIP_TOPLAM_MS = 45_000;
const KV_SINIRI_MS = 10_000;
/** Çağrıdan kalan süre (ms). */
type Kalan = () => number;
const SURE_DOLDU = Symbol();
class SureDoldu extends Error {}
/** KV işi süresiyle yarışır: dolarsa `SureDoldu`; terk edilen iş arkada biter (yazmanın sonucu bilinmez). */
async function sureli<T>(kalan: Kalan, is: () => Promise<T>): Promise<T> {
  const sonuc = await kapi.butceyle<T | typeof SURE_DOLDU>({ kalanMs: kalan }, is, KV_SINIRI_MS, () => SURE_DOLDU);
  if (sonuc === SURE_DOLDU) throw new SureDoldu();
  return sonuc;
}
/** Süresinde bitmeyen yazma: yapılmış da olabilir, yapılmamış da. */
const yazmaBelirsiz = (sorgu: Record<string, unknown>, ne: string, simdi: number): Zarf => arsivsizZarf(sorgu, { sebep: "zaman_asimi", not: `${ne} bilinmiyor: yazma süresinde bitmedi; islem:"listele" ile bakın (değişiklik bir dakika kadar geç görünebilir)` }, simdi);
const LISTE_OKUNAMADI = "takip listesi okunamadı, boş demek değildir; biraz sonra yeniden deneyin";
const ZARF_PAYI = 4_200;
/** Yanıtta sayılan en çok bekleyen Resmî Gazete kalemi (gece takibinin listesi 300'e çıkabilir). */
const BEKLEYEN_AZAMI = 40;
export const GUN_MS = 86_400_000;
/** Günü son bakıştan bu kadar eskiyse değişiklik yeni olmayabilir: metin başka kaynaktan okununca eski notlar da yeni görünür. */
const ESKI_GUN = 90;
/** Gece takibinin atladığı gün ve kalem, en eski son bakıştan bu kadar gün öncesine dek söylenir: gazete ile arşivdeki metnin yenilenmesi arasında haftalar geçebilir. */
export const BOSLUK_GUNU = 30;
/** Kaynak, kanun metnini Resmî Gazete'den günler, kimi zaman bir haftadan uzun süre sonra günceller: bu süre içinde okunan metin değişikliği taşımayabilir. */
export const ISLENME_GUNU = 14;

// --- kayıt ---------------------------------------------------------------------------------------------------------------

/** Görülmüş değişikliklerin anahtarları (`degisiklikAnahtari`) ve metnin özeti. */
type Gorulen = { gorulen: string[]; ozet: string };
/** `sha`: arşivdeki metnin sürüm damgası. */
type TakipKaydi = Gorulen & { kimlik: string; ad: string; guncelSeri: boolean; eklenme: string; bakis: string; sha: string };
const metinMi = (x: unknown): x is string => typeof x === "string";
function kaydiCoz(x: unknown): TakipKaydi | null {
  const { kimlik, ad, guncelSeri, eklenme, bakis, sha, gorulen, ozet } = Object(x) as Record<string, unknown>;
  const gecerli = metinMi(kimlik) && metinMi(ad) && typeof guncelSeri === "boolean" && gunMu(eklenme) && gunMu(bakis) && metinMi(sha) && Array.isArray(gorulen) && gorulen.every(metinMi) && metinMi(ozet);
  return gecerli ? { kimlik, ad, guncelSeri, eklenme, bakis, sha, gorulen, ozet } : null;
}
type Takip = TakipKaydi & { no: string; madde: string | null };

const anahtarKur = (t: { no: string; madde: string | null }): string => `${kapi.TAKIP_KAYDI_ONEKI}${t.no}/${t.madde ?? ""}`;
const etiket = (t: { no: string; madde: string | null }): string => (t.madde === null ? t.no : `${t.no} m. ${t.madde}`);

/** Kayıt gövdededir, üstveride değil: üstveri HTTP başlığıyla gider, Türkçe harf taşıyamaz. Toplu okuma bir çağrıda en çok 100 anahtar alır. */
async function takipleriOku(kv: KVNamespace, kalan: Kalan): Promise<{ takipler: Takip[]; bozuk: string[] }> {
  const { TAKIP_KAYDI_ONEKI: onek } = kapi;
  const adlar = (await sureli(kalan, () => kv.list({ prefix: onek }))).keys.map((k) => k.name);
  const takipler: Takip[] = [];
  const bozuk: string[] = [];
  for (let i = 0; i < adlar.length; i += 100) {
    for (const [anahtar, deger] of await sureli(kalan, () => kv.get<unknown>(adlar.slice(i, i + 100), "json"))) {
      const [no, madde] = anahtar.slice(onek.length).split("/", 2) as [string, string];
      const yer = { no, madde: madde === "" ? null : madde };
      const t = kaydiCoz(deger); // boş okunan da: az önce silinmiş olabilir, ama KV yeni kaydı da bir süre boş okuyabilir
      if (t === null) bozuk.push(etiket(yer));
      else takipler.push({ ...t, ...yer });
    }
  }
  takipler.sort((a, b) => Number(a.no) - Number(b.no) || (a.madde ?? "").localeCompare(b.madde ?? "", "tr", { numeric: true }));
  return { takipler, bozuk };
}

async function duranlar(kv: KVNamespace, anahtarlar: readonly string[], kalan: Kalan): Promise<Set<string>> {
  const sonuc = new Set<string>();
  for (let i = 0; i < anahtarlar.length; i += 100) for (const [anahtar, deger] of await sureli(kalan, () => kv.get(anahtarlar.slice(i, i + 100), "text"))) if (deger !== null) sonuc.add(anahtar);
  return sonuc;
}

const takipYaz = (kv: KVNamespace, { no, madde, ...kayit }: Takip, kalan: Kalan): Promise<void> => sureli(kalan, () => kv.put(anahtarKur({ no, madde }), JSON.stringify(kayit)));

// --- değişikliğin kimliği ----------------------------------------------------------------------------------------------------

/** Günü değil kanunu taşır: kaynak bir kanunu iki ayrı günle yazabiliyor. Maddeyi de taşır: aynı kanunun sonradan işlenen maddesi yeni değişikliktir. */
type AnahtarliKayit = Pick<Kayit, "tarih" | "yururluk" | "degistiren">;
const kayitAdi = (k: AnahtarliKayit): string => `${k.degistiren.tur}|${k.degistiren.no ?? kayitGunu(k) ?? ""}`;
const degisiklikAnahtari = (k: AnahtarliKayit, d: Pick<TarihceDegisikligi, "madde" | "yer" | "tur">): string => `${kayitAdi(k)}|${d.madde ?? d.yer ?? ""}|${d.tur}`;
/** Yalnız çizelgede duran kaydın değişikliği yoktur; o da bir kez görülür. */
const kayitAnahtarlari = (k: AnahtarliKayit & { degisiklikler: readonly Pick<TarihceDegisikligi, "madde" | "yer" | "tur">[] }): string[] => (k.degisiklikler.length === 0 ? [`${kayitAdi(k)}|çizelge`] : k.degisiklikler.map((d) => degisiklikAnahtari(k, d)));

async function gorulenKur(k: OkunanKanun, hedef: MaddeNo | null): Promise<Gorulen> {
  const metin = hedef === null ? k.parcalar.map((p) => p.ham) : k.tarihce.maddeler.filter((m) => maddeyeDokunur(m, hedef)).map((m) => m.metin);
  return {
    gorulen: [...new Set(maddeninKayitlari(k.tarihce.kayitlar, hedef).flatMap(kayitAnahtarlari))],
    ozet: (await sha256Hex(sadeMetin(metin.join("\n")))).slice(0, 16),
  };
}

const maddeCoz = (madde: string | null): MaddeNo | null => (madde === null ? null : maddeNoCoz(madde));

// --- gece takibinin durumu ---------------------------------------------------------------------------------------------------

export type Kalem = { rg_gunu: string; rg_kimlik: string };
/** `g`: numara kanunun değil KHK ya da CBK'nındır. */
export type Bekleyen = TakipSonucu["bekleyenler"][number] & { g?: string };
type GeceTakibi = {
  sonGun: string | null;
  bekleyenler: Bekleyen[];
  /** Bir kalemin andığı, değiştirip değiştirmediğine bakılamayan mevzuat. */
  disarida: Bekleyen[];
  /** Kaynağın, son bakışta da değişikliği işlemediği mevzuat. `sha`: o gün okunan metin. */
  islenmeyen: (Bekleyen & { sha: string })[];
  /** Metni yenilenen ama değişikliğin notunu taşımayan mevzuat: değişikliğin metne işlenip işlenmediği anlaşılamadı. `sha`: `islenmeyen`deki gibi; `acilis`: kaydın açıldığı gece, yazılmışsa. */
  anlasilamayan: (Bekleyen & { sha: string; acilis?: string })[];
  /** Metni daha okunmamış ya da kısmen okunmuş kanunlar: hangi kanunları değiştirdikleri bilinmiyor. `okunamadi`: metin istendi ama okunamadı; ilk gecesi ve nedeni kaynağın yanıt vermemesi mi. */
  okunmamis: (Kalem & { okunamadi?: { ilk: string; kaynak: boolean } })[];
  /** Değiştirdiği kanunun adı ne takiptekilere ne numarası bilinen başka bir kanuna uyan kanunlar; metni okunmamış kararnameler. */
  taninmayan: number;
  /** Fihristi okunamadan geçilen günler. */
  atlananGunler: string[];
  /** İşlenemeden bırakılan kalemlerden kanun olanlar ile başlığı arşivde bulunamayanlar. */
  birakilan: number;
  /** Kendisi kanun olan bekleyen kalemin numarası (`rg_kimlik` → `7599`). */
  kanunNolari: Map<string, string>;
};

/** Yeniden okunacak günler; `sonGun` bunları geçmiştir, eşikten eski olan da söylenir. `eskiKurallar`: kalemleri eski kurallarla işlendi, bir kez daha okunacak (takibin `eski_gunler`i). `kismen`: kalemleri işlendi, fihristinde tanınmayan bağlantı kaldı. `eksikOzet`: listeden çıkmış, artık denenmeyen kısmen okunmuş sayfalar. */
type BekleyenGunler = { bekleyenGunler: string[]; eskiKurallar: string[]; kismen: string[]; eksikOzet: { sayfa: number; ilk: string; son: string } | null };

/** Gece takibinin `is_durumu` satırları ve işlenemeden bırakılan kalemlerin başlıkları (`rg:…` kimliğiyle). */
export type TakipDurumu = { satirlar: ReadonlyMap<string, Record<string, unknown>>; basliklar: ReadonlyMap<string, string> };

/** Takip bundan çok gün gerideyse arada yayımlanan değişiklik görünmüyor demektir. Olağan hâlde bir gün geridedir. */
export const GERIDE_AZAMI = 3;

const kayitMi = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const dizi = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.map((y) => Object(y) as Record<string, unknown>) : []);
const metinler = (x: unknown): string[] => (Array.isArray(x) ? x.filter(metinMi) : []);
/** `kendi`: bulunamayan yalnız yeni kanunun kendisidir, değiştirdikleri bellidir. */
const birakilanlar = (hatalar: Record<string, unknown>): string[] => [...new Set([...metinler(hatalar.atlanan), ...metinler(hatalar.kesilen), ...dizi(hatalar.bulunamayan).flatMap((b) => (metinMi(b.id) && b.kendi !== true ? [b.id] : []))])];
/** `rg:20261218-4` → `2026-12-18`. */
const kimligininGunu = (id: string): string | null => /^rg:(\d{4})(\d\d)(\d\d)/.exec(id)?.slice(1).join("-") ?? null;

/** Satır yoksa takip onu daha yazmamıştır; satır var ama biçimi bozuksa fırlatır: boş kuyruk sanılmasın. Son özet fırlatmaz: yalnız yeniden okunacak eski günler için okunur, takip onu her gece baştan yazar. */
export async function takipDurumuOku(ab: ArsivBaglami): Promise<TakipDurumu> {
  const { TAKIP_SON_GUN_ADI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_OZET_ADI } = kapi;
  const db = ab.env.ARSIV_SICAK;
  const { results } = await db.prepare("SELECT ad, deger_json FROM is_durumu WHERE ad IN (?1, ?2, ?3, ?4)").bind(TAKIP_SON_GUN_ADI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_OZET_ADI).all<{ ad: string; deger_json: string }>();
  const satirlar = new Map(results.map(({ ad, deger_json }) => {
    if (ad === TAKIP_SON_OZET_ADI) return [ad, ozetCoz(deger_json)] as const;
    const deger: unknown = JSON.parse(deger_json);
    if (!kayitMi(deger) || (ad === TAKIP_BEKLEYEN_ADI && !Array.isArray(deger.liste))) throw new Error("takip_durumu_bozuk");
    return [ad, deger] as const;
  }));
  const basliklar = new Map<string, string>();
  const kimlikler = new Map(birakilanlar(satirlar.get(TAKIP_HATALAR_ADI) ?? {}).flatMap((id) => {
    const gun = kimligininGunu(id);
    return gun === null ? [] : [[rgAdresi({ rg_gunu: gun, rg_kimlik: id }), id] as const];
  }));
  if (kimlikler.size > 0) {
    // Başlıklar okunamazsa kalemlerin hepsi kanun olabilirmiş gibi sayılır.
    const okunan = await db.prepare("SELECT kimlik, json_extract(kunye_json, '$.baslik') AS baslik FROM belge WHERE tur = 'rg' AND kimlik IN (SELECT value FROM json_each(?1))").bind(JSON.stringify([...kimlikler.keys()])).all<{ kimlik: string; baslik: unknown }>().catch(() => null);
    for (const { kimlik, baslik } of okunan?.results ?? []) if (metinMi(baslik)) basliklar.set(kimlikler.get(kimlik)!, baslik);
  }
  return { satirlar, basliklar };
}

function ozetCoz(json: string): Record<string, unknown> {
  try {
    return Object(JSON.parse(json)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Adın önünde başlığın başı, bir numara, bağlaç ya da başka bir mevzuatın adı durur: `Deniz İş Kanununda …` 4857'yi (`İş Kanunu`) anmaz. */
const ADIN_ONU = /(?:^|\s)(?:\d+|sayılı|ve|veya|ile|kanun\p{L}*|kararname\p{L}*)\s$/u;
const ADIN_SONU = /^(?!l[ae]r)\p{L}{0,5}(?:\s|$)/u;
/** Bu sözü taşıyan ad belgeyi tanıtmaz: birçok kanun aynı adı taşır. */
const DEGISIKLIK_SOZU = /değişikli[kğ]|^bazı /u;
/** Başka kanunu değiştirmesi beklenmeyen kanunların adı (`baslikAnahtari` biçiminde): metinleri okunmasa da uyarı düşmez. Uygun bulma kanununun adındaki «değişiklik» anlaşmanındır. */
const DEGISTIRMEYEN_AD = /uygun bulun(?:duğuna|masına) dair kanun$|(?:bütçe|kesin ?hesap) kanunu$/u;
/** Başlık, mevzuatı adıyla anıyor mu? İkisi de `baslikAnahtari` biçimindedir. */
function adiniAniyor(baslik: string, ad: string): boolean {
  if (!ad.includes(" ") || DEGISIKLIK_SOZU.test(ad)) return false;
  for (let i = baslik.indexOf(ad); i >= 0; i = baslik.indexOf(ad, i + 1)) {
    if ((i === 0 || ADIN_ONU.test(baslik.slice(0, i))) && ADIN_SONU.test(baslik.slice(i + ad.length))) return true;
  }
  return false;
}

/**
 * Bekleyen kalemin hedefi numarasıyla (`t:"no"`) ya da değiştirilen kanunun adıyla (`r:"temel"`) yazılıdır; başlık numarayı söylemiyorsa kanun adından tanınır. Metni daha okunmamış kanunun hedefleri eksiktir: başlığında
 * adı geçen de bekliyor sayılır (`İş Kanunu ile Bazı Kanunlarda …`). Metni okunmuş olanın başlığına bakılmaz: adı geçen kanun yenilenip listeden düşmüş olabilir.
 *
 * Kanunun metni, takip kayda `okundu` ya da `taranan` yazdıysa okunmuştur; numaralı hedef başlıktan da gelir, bunu göstermez. Okunmamış kanun neyi değiştirdiği bilinmediğinden `okunmamis`tır. İki istisna: adı tek bir kanunu
 * değiştirdiğini söyleyen (`X Kanununda Değişiklik …`) ve `DEGISTIRMEYEN_AD`.
 */
export function geceTakibi({ satirlar, basliklar }: TakipDurumu, takipler: readonly (Pick<Takip, "no" | "ad"> & { g?: string })[], esik = "9999"): GeceTakibi & BekleyenGunler {
  const anahtar = (no: string, g?: unknown): string => `${metinMi(g) ? g : ""}:${no}`;
  const aranan = new Map(takipler.map(({ no, g }) => [anahtar(no, g), { mevzuat_no: no, ...(g === undefined ? {} : { g }) }]));
  const adlari = takipler.map(({ no, ad, g }) => ({ no, g, anahtar: anahtar(no, g), ad: kapi.baslikAnahtari(ad) }));
  const { TAKIP_SON_GUN_ADI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_OZET_ADI } = kapi;
  const deger = (ad: string): Record<string, unknown> => satirlar.get(ad) ?? {};
  const bul = (anilan: Iterable<string>, k: Kalem): Bekleyen[] => [...new Set(anilan)].flatMap((a) => (aranan.has(a) ? [{ ...aranan.get(a)!, ...k }] : []));
  /** `kendiNo`: kalemin kendisi kanunsa numarası; kanun kendini değiştirmez. */
  const anilanlar = (baslik: string, kendiNo?: unknown): string[] => adlari.filter((x) => !(x.g === undefined && x.no === kendiNo) && adiniAniyor(baslik, x.ad)).map((x) => x.anahtar);

  const { gun: sonGun } = deger(TAKIP_SON_GUN_ADI);
  const hatalar = deger(TAKIP_HATALAR_ADI);
  const metinli = (liste: unknown): GeceTakibi["anlasilamayan"] =>
    dizi(liste).flatMap(({ id, gun, no, sha, g, acilis }) => (metinMi(id) && gunMu(gun) && metinMi(no) && metinMi(sha) ? bul([anahtar(no, g)], { rg_gunu: gun, rg_kimlik: id }).map((b) => ({ ...b, sha, ...(gunMu(acilis) ? { acilis } : {}) })) : []));
  const gunYaz = ({ gun, sayi }: Record<string, unknown>): string => (typeof sayi === "number" ? `${gun as string} (${sayi}. mükerrer)` : (gun as string));
  const gunler = dizi(hatalar.gunler_okunamadi).filter((g) => gunMu(g.gun));
  const { sayfa, ilk, son } = Object(hatalar.eksik_ozet) as Record<string, unknown>;
  const sonuc: GeceTakibi & BekleyenGunler = {
    sonGun: gunMu(sonGun) ? sonGun : null,
    bekleyenler: [],
    disarida: dizi(hatalar.disarida).flatMap(({ id, gun, nolar }) => (metinMi(id) && gunMu(gun) ? bul(metinler(nolar).map((no) => (no.includes(":") ? no : anahtar(no))), { rg_gunu: gun, rg_kimlik: id }) : [])),
    islenmeyen: metinli(hatalar.islenmeyen),
    anlasilamayan: metinli(hatalar.anlasilamayan),
    okunmamis: [],
    taninmayan: 0,
    atlananGunler: [...metinler(hatalar.gunler_yok), ...dizi(hatalar.mukerrer_yok).flatMap((m) => (gunMu(m.gun) ? [`${m.gun} (mükerrer)`] : []))].filter((g) => g >= esik).sort(),
    birakilan: 0,
    kanunNolari: new Map(),
    bekleyenGunler: gunler.filter((g) => g.eksik === undefined).map(gunYaz).sort(),
    eskiKurallar: dizi(deger(TAKIP_SON_OZET_ADI).eski_gunler).filter((g) => gunMu(g.gun)).map(gunYaz).sort(),
    kismen: gunler.filter((g) => g.eksik !== undefined).map(gunYaz).sort(),
    eksikOzet: typeof sayfa === "number" && gunMu(ilk) && gunMu(son) ? { sayfa, ilk, son } : null,
  };

  /** Kararname kanunu değiştirmez: neyi değiştirdiği bilinmeyen kararname ancak KHK ya da CBK sorulmuşsa sayılır. */
  const kararnameli = takipler.some((t) => t.g !== undefined);
  const birakilan = new Set(birakilanlar(hatalar));
  for (const oge of dizi(deger(TAKIP_BEKLEYEN_ADI).liste)) {
    const { id, gun, grup, hedefler: ilkler, tekrar, kanun_no, taranan, okundu } = oge;
    const { ilk: okunmadigiGece, kaynak } = Object(oge.okunamadi) as Record<string, unknown>;
    if (!metinMi(id) || !gunMu(gun)) continue;
    const kalem = { rg_gunu: gun, rg_kimlik: id };
    const hedefler = [...dizi(ilkler), ...dizi(tekrar)];
    const kendisi = hedefler.filter((h) => h.t === "ad" && h.r === undefined);
    const kendiNo = [kanun_no, ...(grup === "kanun" ? kendisi.map((h) => h.no) : [])].find(metinMi);
    if (kendiNo !== undefined) sonuc.kanunNolari.set(id, kendiNo);
    const anilan = hedefler.flatMap((h) => (metinMi(h.no) && (h.t === "no" || (h.t === "ad" && h.r === "temel")) ? [anahtar(h.no, h.g)] : []));
    const basliklari = [...new Set([...kendisi.map((h) => h.ad), ...hedefler.map((h) => (Object(h.kalem) as Record<string, unknown>).baslik)].filter(metinMi))];
    const adlar = basliklari.map((b) => kapi.baslikAnahtari(b));
    const metinBekler = hedefler.some((h) => h.t === "metin");
    const okunmus = okundu === true || (Array.isArray(taranan) && taranan.length > 0);
    const tekKanunu = hedefler.some((h) => h.r === "temel") || (!birakilan.has(id) && basliklari.some((b) => kapi.degisiklikTemeli(b) !== null)); // bırakılmışsa adın söylediği kanun bulunamamıştır
    const metniOkunmadi = grup === "kanun" ? !adlar.some((b) => DEGISTIRMEYEN_AD.test(b)) && (metinBekler || !(okunmus || tekKanunu)) : metinBekler;
    if (metniOkunmadi) birakilan.delete(id); // metni okunamayan kalem bırakılanlarda da yazılıdır; bir kez söylenir
    let taninmayan = false;
    for (const { t, r, no, ad } of grup === "kanun" ? hedefler : []) {
      if (t !== "ad" || r !== "temel" || no !== undefined || !metinMi(ad)) continue;
      const bilinen = kapi.adiylaKanun(ad)?.no;
      const adi = kapi.baslikAnahtari(ad);
      const uyan = adlari.filter((x) => x.g === undefined && (x.no === bilinen || x.ad === adi));
      anilan.push(...uyan.map((x) => x.anahtar));
      taninmayan ||= uyan.length === 0 && bilinen === undefined;
    }
    if ((grup === "kanun" || grup === "khk" || grup === "cbk") && (metniOkunmadi || !adlar.some((b) => DEGISIKLIK_SOZU.test(b)))) anilan.push(...adlar.flatMap((b) => anilanlar(b, kendiNo)));
    if (metniOkunmadi && grup === "kanun") {
      sonuc.okunmamis.push({ ...kalem, ...(gunMu(okunmadigiGece) ? { okunamadi: { ilk: okunmadigiGece, kaynak: kaynak === true } } : {}) });
    } else if (taninmayan || (metniOkunmadi && kararnameli)) sonuc.taninmayan++;
    sonuc.bekleyenler.push(...bul(anilan, kalem));
  }

  // Metninin yalnız bir kısmı okunabilmiş, kuyruktan işlenerek çıkmış kalemler: başlığının söyledikleri işlendi, öbür değiştirdikleri bilinmiyor.
  const dusurulen = new Set([...metinler(hatalar.atlanan), ...metinler(hatalar.kesilen)]);
  const kismen = new Set(dizi(hatalar.bulunamayan).flatMap((b) => (metinMi(b.id) && b.metin === true && !dusurulen.has(b.id) ? [b.id] : [])));
  for (const id of birakilan) {
    const gun = kimligininGunu(id);
    if (gun !== null && gun < esik) continue; // günü okunamayan kalem de sayılır
    const baslik = basliklar.get(id);
    const grup = baslik === undefined ? "kanun" : kapi.mevzuatGrubu(baslik);
    if (grup !== "kanun" && grup !== "khk" && grup !== "cbk") continue;
    const adi = kapi.baslikAnahtari(baslik ?? "");
    if (kismen.has(id) && gunMu(gun)) {
      if (grup === "kanun" && !DEGISTIRMEYEN_AD.test(adi)) sonuc.okunmamis.push({ rg_gunu: gun, rg_kimlik: id, okunamadi: { ilk: gun, kaynak: false } });
      else if (grup !== "kanun" && kararnameli) sonuc.taninmayan++;
      continue;
    }
    if (gunMu(gun)) sonuc.disarida.push(...bul(anilanlar(adi), { rg_gunu: gun, rg_kimlik: id }));
    // Tek bir kararnamenin adını taşıyan başlık neyi değiştirdiğini söyler.
    if (grup === "kanun" || (kararnameli && adi.includes("kararnameler"))) sonuc.birakilan++;
  }
  return sonuc;
}

// --- işlemler ------------------------------------------------------------------------------------------------------------

export const gunFarki = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / GUN_MS;

const sonGunler = (gunler: readonly string[]): string => `${gunler.slice(-10).join(", ")}${gunler.length > 10 ? ` ve daha eski ${gunler.length - 10} gün` : ""}`;

export const ozetGunleri = ({ ilk, son }: { ilk: string; son: string }): string => (ilk === son ? `${ilk} gününde` : `${ilk} – ${son} arasında`);

/** Gece takibi nereye kadar baktı? `ihtiyat`: geride kaldı ya da arada okunamayan, kısmen okunan gün var. */
function takibinGunu({ sonGun, bekleyenGunler, eskiKurallar, kismen, eksikOzet }: Pick<GeceTakibi, "sonGun"> & BekleyenGunler, bugun: string): { notlar: string[]; ihtiyat: boolean } {
  const bekleyen = bekleyenGunler.length > 0 || eskiKurallar.length > 0 || kismen.length > 0 || eksikOzet !== null;
  const geride = sonGun === null ? null : gunFarki(sonGun, bugun);
  return {
    notlar: [
      sonGun === null
        ? "gece takibi bu arşivde daha hiçbir günü tamamlamadı: değişiklik görünmemesi bir şey göstermez"
        : `Resmî Gazete'ye ${sonGun} gününe kadar bakıldı (bu gün dâhil${bekleyen ? ", aşağıda yazılı günler dışında" : ""}); sonrasındaki değişiklik burada görünmez`,
      ...(geride !== null && geride > GERIDE_AZAMI ? [`gece takibi ${geride} gün geride`] : []),
      ...(bekleyenGunler.length > 0 ? [`şu günlere henüz bakılamadı, yeniden denenecek: ${sonGunler(bekleyenGunler)}`] : []),
      ...(eskiKurallar.length > 0 ? [`şu günler eski kurallarla okundu, yeniden okunacak; o günlerin değiştirdiği bir kanun gözden kaçmış olabilir: ${sonGunler(eskiKurallar)}`] : []),
      ...(kismen.length > 0 ? [`şu günler kısmen okundu, eksikleri yeniden denenecek: ${sonGunler(kismen)}`] : []),
      ...(eksikOzet === null ? [] : [`${ozetGunleri(eksikOzet)} ${eksikOzet.sayfa} sayfa kısmen okundu, eksikleri artık denenmiyor`]),
    ],
    ihtiyat: geride === null || geride > GERIDE_AZAMI || bekleyen,
  };
}

/** `rg:20261224-1` → `tr://rg/2026-12-24/1`, `rg:20261224M2-5` → `tr://rg/2026-12-24/M2/5`. */
export const rgAdresi = ({ rg_gunu, rg_kimlik }: Kalem): string => `tr://rg/${rg_gunu}/${rg_kimlik.slice("rg:20261224".length).replace(/^-/, "").replace("-", "/")}`;

/** `7599 sayılı Kanun (tr://rg/2026-12-24/1)`; numara bilinmiyorsa `2026-12-24 günlü düzenleme (…)`. */
export const kalemYaz = (k: Kalem, kanunNolari: ReadonlyMap<string, string>): string => `${kanunNolari.has(k.rg_kimlik) ? `${kanunNolari.get(k.rg_kimlik)} sayılı Kanun` : `${k.rg_gunu} günlü düzenleme`} (${rgAdresi(k)})`;

/** `sonraki`: okundu sayılırsa yazılacak kayıt. */
type Degisen = { t: Takip; k: OkunanKanun; yeni: Kayit[]; notsuz: boolean; sonraki: Takip };

/** Yalnız sürüm damgası değişen takipler için kanunu okur. */
async function bak(ab: ArsivBaglami, takipler: readonly Takip[], damga: Awaited<ReturnType<typeof damgalar>>, bakis: string, kalanMs: () => number) {
  const okunan = new Map<string, OkunanKanun | null>();
  const sonuc = { degisen: [] as Degisen[], ayni: [] as { t: Takip; sonraki: Takip }[], bakilamayan: [] as Takip[] };
  for (const t of takipler) {
    if (damga.get(t.kimlik)?.sha === t.sha) {
      sonuc.ayni.push({ t, sonraki: { ...t, bakis } });
      continue;
    }
    if (!okunan.has(t.no)) {
      const kalan = kalanMs();
      const o = okunan.size >= TAKIP_OKUMA_AZAMI || kalan <= 0 ? null : await arsivdenOku(ab, () => kanunuOku(ab, t.no), kalan);
      if (o !== null) okunan.set(t.no, "deger" in o ? o.deger : null);
    }
    const k = okunan.get(t.no) ?? null;
    if (k === null) {
      sonuc.bakilamayan.push(t);
      continue;
    }
    const hedef = maddeCoz(t.madde);
    const simdiki = await gorulenKur(k, hedef);
    const gorulen = new Set(t.gorulen);
    const yeni = maddeninKayitlari(k.tarihce.kayitlar, hedef).flatMap((x) => {
      // Madde yeniden yazılınca eski not silinir, çizelgedeki satırı kalır: düzenleme notuyla görüldüyse yeni değildir.
      if (x.degisiklikler.length === 0) return t.gorulen.some((a) => a.startsWith(`${kayitAdi(x)}|`)) ? [] : [x];
      const degisiklikler = x.degisiklikler.filter((d) => !gorulen.has(degisiklikAnahtari(x, d)));
      return degisiklikler.length === 0 ? [] : [{ ...x, degisiklikler }];
    });
    // Görülmüş notlar silinmez: metin bir sürümde eksik okunursa aynı notlar sonra yeniden «yeni» sayılırdı.
    const sonraki: Takip = { ...t, kimlik: k.kimlik, bakis, sha: k.sha, ozet: simdiki.ozet, gorulen: [...new Set([...t.gorulen, ...simdiki.gorulen])] };
    if (yeni.length === 0 && simdiki.ozet === t.ozet) sonuc.ayni.push({ t, sonraki });
    else sonuc.degisen.push({ t, k, yeni: yeniOnce(yeni), notsuz: yeni.length === 0, sonraki });
  }
  return sonuc;
}

async function degisenleriVer(ab: ArsivBaglami, kv: KVNamespace, takipler: readonly Takip[], bozuk: readonly string[], okundu: boolean, sorgu: Record<string, unknown>, simdi: number, kalanCagri: Kalan): Promise<Zarf> {
  const bugun = istanbulZamani(new Date(simdi)).slice(0, 10);
  const basla = Date.now();
  const kalanMs = (): number => TAKIP_BUTCESI_MS - (Date.now() - basla);
  const esik = new Date(Math.min(...takipler.map((t) => Date.parse(t.bakis))) - BOSLUK_GUNU * GUN_MS).toISOString().slice(0, 10);
  const durum = await arsivdenOku(ab, () => Promise.all([takipDurumuOku(ab).then((d) => geceTakibi(d, takipler, esik)), damgalar(ab, takipler.map((t) => t.kimlik))]), TAKIP_BUTCESI_MS);
  if ("sebep" in durum) return arsivsizZarf(sorgu, durum, simdi);
  const [gece, damga] = durum.deger;
  const { degisen, ayni, bakilamayan } = await bak(ab, takipler, damga, bugun, kalanMs);

  const sonuc = bosSonuc("degisenler", takipler.length, gece.sonGun);
  const takibi = new Map(takipler.map((t) => [t.no, t]));
  // Metin torbadan yeterince sonra yeniden okunduysa kanun artık beklemiyor.
  const disarida = gece.disarida.filter((d) => !(gunFarki(d.rg_gunu, damga.get(takibi.get(d.mevzuat_no)!.kimlik)?.gun ?? d.rg_gunu) > ISLENME_GUNU));
  // Arşivdeki metin son bakıştan sonra değiştiyse kayıt eskimiştir: gelen değişiklik `degisenler`dedir. Kayıt, yayımdan `BOSLUK_GUNU` gün sonraki son bakışta açılır: eşik o kadar geri gider.
  const metniAyni = (liste: GeceTakibi["anlasilamayan"]): Bekleyen[] => liste.flatMap(({ sha, acilis: _, ...d }) => (gunFarki(d.rg_gunu, esik) <= BOSLUK_GUNU && damga.get(takibi.get(d.mevzuat_no)!.kimlik)?.sha === sha ? [d] : []));
  const [islenmeyen, anlasilamayan] = [metniAyni(gece.islenmeyen), metniAyni(gece.anlasilamayan)];
  const bekleyenler = [...gece.bekleyenler, ...disarida, ...islenmeyen, ...anlasilamayan];
  sonuc.bekleyenler = bekleyenler.slice(-BEKLEYEN_AZAMI);
  // Bütün takipler `bakilamayan`a düşse de sığsın.
  const { jsonBayt } = kapi;
  let kalan = kapi.YANIT_BAYT_HEDEFI - ZARF_PAYI - jsonBayt(sonuc) - jsonBayt([...takipler.map(etiket), ...bozuk]);
  const verilen: Degisen[] = [];
  const notlar: string[] = [];
  let eskiGunlu = false;
  for (const d of degisen) {
    const yazilan = await arsivdenOku(ab, () => kayitlariYaz(ab, d.yeni, d.t.madde !== null), Math.max(1, kalanMs()));
    const kayitlar = "deger" in yazilan ? yazilan.deger : null;
    const oge = { mevzuat_no: d.t.no, madde: d.t.madde, ad: d.k.ad, tr_uri: d.k.guncelSeri ? kapi.kanunUri(d.t.no, d.t.madde) : null, toplam: d.yeni.length, kayitlar: kayitlar ?? [], notsuz_degisim: d.notsuz };
    if (kayitlar === null || (jsonBayt(oge) + 1 > kalan && verilen.length > 0)) {
      bakilamayan.push(d.t);
      continue;
    }
    // Tek başına sığmayan takip en yeni kayıtlarıyla verilir; yoksa hiçbir çağrıda ilerlemezdi. Okundu sayılınca da yalnız gösterilenler görülmüş olur: sürüm damgası eski kaldığından kalanı sonraki çağrıda gelir.
    while (oge.kayitlar.length > 1 && jsonBayt(oge) + 1 > kalan) oge.kayitlar.pop();
    if (oge.kayitlar.length < oge.toplam) {
      notlar.push(`${etiket(d.t)}: ${oge.toplam} yeni kaydın ilk ${oge.kayitlar.length} tanesi verildi; kalanı okundu: true verildikten sonraki çağrıda gelir`);
      d.sonraki = { ...d.t, gorulen: [...new Set([...d.t.gorulen, ...oge.kayitlar.flatMap(kayitAnahtarlari)])] };
    }
    const [tek] = oge.kayitlar;
    if (tek !== undefined && jsonBayt(oge) + 1 > kalan) {
      const kalani = kaydiKisalt(tek, () => jsonBayt(oge) + 1 <= kalan);
      notlar.push(`${etiket(d.t)}: ${tek.tarih ?? "günsüz"} kaydının ${kalani} tanesi verildi; hepsi mevzuat_tarihce'de`);
    }
    kalan -= jsonBayt(oge) + 1;
    eskiGunlu ||= d.yeni.some((x) => gunFarki(kayitGunu(x) ?? d.t.bakis, d.t.bakis) > ESKI_GUN);
    verilen.push(d);
    sonuc.degisenler.push(oge);
  }
  sonuc.bakilamayan = [...bakilamayan.map(etiket), ...bozuk];

  const takip = takibinGunu(gece, bugun);
  notlar.unshift(
    ...takip.notlar,
    ...(verilen.length === 0 && sonuc.bakilamayan.length === 0 ? ["takiptekilerin arşivdeki metninde yeni değişiklik görülmedi; bu, değişiklik olmadığını göstermez"] : []),
    `bir torba kanunun değiştirdiği kanunların metni gecelere yayılarak yenilenir (en çok ${kapi.DEGISTIRILEN_AZAMI}), takiptekiler öne alınır: değişiklik burada geç görünebilir, değiştirildiği torbanın metninden anlaşılmayan kanunda hiç görünmeyebilir`,
  );
  if (gece.atlananGunler.length > 0) notlar.push(`şu günlerin Resmî Gazetesi okunamadı: ${gece.atlananGunler.slice(-10).join(", ")}; o günlerin değişiklikleri burada görünmez`);
  if (gece.birakilan > 0) notlar.push(`kanun olan ya da başlığı okunamayan ${gece.birakilan} Resmî Gazete kalemi işlenemeden bırakıldı: takiptekilerden birini değiştirmiş olabilirler`);
  const belirsiz = gece.okunmamis.length + gece.taninmayan;
  if (belirsiz > 0) notlar.push(`${belirsiz} Resmî Gazete kaleminin takipteki kanunları değiştirip değiştirmediği daha bilinmiyor${gece.okunmamis.length === 0 ? "" : `; metni okunmamış yeni kanun: ${gece.okunmamis.slice(-10).map((k) => kalemYaz(k, gece.kanunNolari)).join(", ")}`}`);
  const adlariyla = (liste: TakipSonucu["bekleyenler"]): string => {
    const adlar = [...new Set(liste.map((d) => `${d.mevzuat_no} ${kisalt(takibi.get(d.mevzuat_no)!.ad, 60)}`))];
    return `${adlar.slice(0, 10).join("; ")}${adlar.length > 10 ? ` ve ${adlar.length - 10} kanun daha` : ""}`;
  };
  if (disarida.length > 0) notlar.push(`takipteki şu kanunlar bir torba kanunda anılıyor ama metinleri gece takibinde yenilenmedi, bekleyenler'de yazılı: ${adlariyla(disarida)}`);
  if (islenmeyen.length > 0) notlar.push(`kaynak kanunun metnini yenilemedi, yayımdan ${BOSLUK_GUNU} gün sonra da değişiklik metinde yoktu ve artık bakılmıyor; bekleyenler'de yazılı: ${adlariyla(islenmeyen)}`);
  if (anlasilamayan.length > 0) notlar.push(`metin yayımdan sonra yenilendi ama değişikliğin notunu taşımıyor, değişikliğin metne işlenip işlenmediği anlaşılamadı; bekleyenler'de yazılı: ${adlariyla(anlasilamayan)}`);
  const [son] = bekleyenler.slice(-1);
  if (son !== undefined) notlar.push(`bekleyenler: kanunu anan düzenleme Resmî Gazete'de yayımlandı ama arşivdeki metin o günden beri yenilenmedi ya da değişikliği daha taşımıyor olabilir; o günün fihristi resmi_gazete_ara(tarih: "${son.rg_gunu}"), kalemin metni ${rgAdresi(son)} gibi okunur`);
  if (bekleyenler.length > BEKLEYEN_AZAMI) notlar.push(`${bekleyenler.length} bekleyenin son ${BEKLEYEN_AZAMI} tanesi yazıldı`);
  const cizelgeden = verilen.some((d) => d.yeni.some((x) => x.degisiklikler.length === 0));
  if (cizelgeden) notlar.push("degisiklikler alanı boş olan kayıt yalnız kanunun sonundaki yürürlük çizelgesinde yazıyor: neyi değiştirdiğini degistiren alanındaki düzenlemeden okuyun");
  if (verilen.some((d) => d.notsuz)) notlar.push("notsuz_degisim true: metin son bakıştan beri değişti ama yeni değişiklik notu yok; yalnız kaynağın yazımı da değişmiş olabilir, metni mevzuat_getir ile okuyun");
  if (eskiGunlu) notlar.push(`günü son bakıştan ${ESKI_GUN} günden eski değişiklikler de var: metin yeniden okununca ilk kez görülmüş olabilirler, yeni yapıldıklarını göstermez`);
  if (sonuc.bakilamayan.length > 0) notlar.push("bakilamayan: bu yanıta sığmadı, sırası gelmedi ya da okunamadı; değişiklik olmadığını göstermez, mevzuat_no ile tek tek sorun");
  if (bozuk.length > 0) notlar.push(BOZUK_NOTU(bozuk));

  if (okundu) {
    const ilerleyen = [...verilen, ...ayni.filter(({ t, sonraki }) => t.bakis !== bugun || t.sha !== sonraki.sha)];
    // Bu arada `cikar` ile silinen takip geri yazılmaz. KV geç yayıldığı için yarış daralır, bütünüyle kapanmaz.
    const duran = await duranlar(kv, ilerleyen.map(({ t }) => anahtarKur(t)), kalanCagri).catch(() => new Set<string>());
    const yazimlar = await Promise.allSettled(ilerleyen.filter(({ t }) => duran.has(anahtarKur(t))).map(({ sonraki }) => takipYaz(kv, sonraki, kalanCagri)));
    const belirsizYazim = yazimlar.filter((y) => y.status === "rejected" && y.reason instanceof SureDoldu).length;
    const dusen = ilerleyen.length - belirsizYazim - yazimlar.filter((y) => y.status === "fulfilled").length;
    if (belirsizYazim > 0) notlar.push(`${belirsizYazim} takibin okundu kaydı yazıldı mı bilinmiyor (yazma süresinde bitmedi); islem:"listele" ile son_bakis gününe bakın`);
    if (dusen > 0) notlar.push(`${dusen} takip okundu sayılamadı (kaydı okunamadı, yazılamadı ya da bu arada çıkarıldı): takipte duruyorsa değişiklikleri yeniden gelir`);
    else if (belirsizYazim === 0) notlar.push("bakılanlar okundu sayıldı");
  } else if (verilen.length > 0) notlar.push("okundu: true verilene kadar aynı değişiklikler yeniden gelir");

  const ihtiyat = takip.ihtiyat || belirsiz > 0 || gece.atlananGunler.length > 0 || gece.birakilan > 0 || bekleyenler.length > 0 || sonuc.bakilamayan.length > 0 || eskiGunlu || cizelgeden || verilen.some((d) => d.notsuz);
  return kapi.zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: verilen.length }], sorgu, notlar, toplam: verilen.length, sonuclar: [sonuc], ihtiyat, simdi });
}

const kisalt = (ad: string, azami: number): string => (ad.length > azami ? `${ad.slice(0, azami)}…` : ad);
const BOZUK_NOTU = (bozuk: readonly string[]): string => `takip kaydı okunamadı: ${bozuk.join(", ")}; az önce ekleyip çıkardıysanız bir dakika sonra yeniden sorun, sürerse islem:"cikar" ile silip yeniden ekleyin`;

const bosSonuc = (islem: TakipSonucu["islem"], toplam: number, sonGun: string | null): TakipSonucu => ({
  tip: "takip",
  islem,
  toplam,
  takipler: [],
  degisenler: [],
  bekleyenler: [],
  bakilamayan: [],
  bakilan_son_gun: sonGun,
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
});

/** `h`: girdideki kanun; `listele` ve `degisenler`de verilmemişse null. */
export async function mevzuatTakipZarfi(ctx: FederasyonBaglami, g: z.infer<typeof MevzuatTakipGirdisi>, h: KanunHedefi | null): Promise<Zarf> {
  const { zarfKur } = kapi;
  const madde = h === null || h.madde === null ? null : maddeNoYaz(h.madde);
  const simdi = kapi.saatAl(ctx).simdi();
  const bugun = istanbulZamani(new Date(simdi)).slice(0, 10);
  const { islem } = g;
  const sorgu = { ...g };
  const kv = ctx.env.KUNYE_KV;
  const bitis = Date.now() + Math.max(0, Math.min(TAKIP_TOPLAM_MS, (ctx.sonAn ?? Infinity) - simdi));
  const kalan: Kalan = () => bitis - Date.now();
  const arsiv = kapi.arsivAl(ctx);
  // `kalanMs`: `arsivdenOku`nun her okuması çağrıdan kalan süreyi de aşmaz.
  const ab: ArsivBaglami | null = arsiv === null ? null : { ...arsiv, kalanMs: kalan };
  if (ab === null && islem !== "cikar") return arsivsizZarf(sorgu, ARSIV_KAPALI, simdi);
  const okunanlar = await takipleriOku(kv, kalan).catch((e: unknown): Sebep => (e instanceof SureDoldu ? "zaman_asimi" : "baglanti_kesildi"));
  if (typeof okunanlar === "string") return arsivsizZarf(sorgu, { sebep: okunanlar, not: LISTE_OKUNAMADI }, simdi);
  const { takipler: hepsi, bozuk } = okunanlar;
  const secilen = h === null ? hepsi : hepsi.filter((t) => t.no === h.no && (madde === null || t.madde === madde));
  const GEC = "az önce eklediyseniz bir dakika sonra yeniden sorun"; // KV listesi yeni kaydı geç gösterebilir
  const yok = (not: string): Zarf => zarfKur({ durum: "sonuc_yok", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: 0 }], sorgu, notlar: [not], toplam: 0, simdi });

  // Kaydı okunamayan takip «takipte yok» diye anlatılmaz.
  const okunamayan = h === null ? bozuk : bozuk.filter((e) => e === etiket({ no: h.no, madde }) || (madde === null && e.startsWith(`${h.no} m. `)));
  if (secilen.length === 0 && okunamayan.length > 0 && (islem === "degisenler" || islem === "listele")) return arsivsizZarf(sorgu, { sebep: "baglanti_kesildi", not: BOZUK_NOTU(okunamayan) }, simdi);

  if (islem === "degisenler") {
    return secilen.length > 0 ? degisenleriVer(ab!, kv, secilen, okunamayan, g.okundu, sorgu, simdi, kalan) : yok(h === null ? `takipte kanun yok; mevzuat_takip(islem:"ekle", mevzuat_no:"4857") ile ekleyin (${GEC})` : `${etiket({ no: h.no, madde })} takipte değil; islem:"ekle" ile ekleyin (${GEC})`);
  }

  if (islem === "cikar") {
    const t = { no: h!.no, madde };
    // Liste geç yayılır: anahtarın kendisine de bakılır, görünmese de silinir.
    const vardi = hepsi.some((x) => x.no === t.no && x.madde === madde);
    let duruyor = vardi || bozuk.includes(etiket(t));
    try {
      duruyor ||= (await sureli(kalan, () => kv.get(anahtarKur(t)))) !== null;
    } catch (e) {
      if (!(e instanceof SureDoldu)) throw e;
      return arsivsizZarf(sorgu, { sebep: "zaman_asimi", not: LISTE_OKUNAMADI }, simdi);
    }
    try {
      await sureli(kalan, () => kv.delete(anahtarKur(t)));
    } catch (e) {
      if (!(e instanceof SureDoldu)) throw e;
      return yazmaBelirsiz(sorgu, `${etiket(t)} silindi mi`, simdi);
    }
    if (!duruyor) return yok(`${etiket({ no: h!.no, madde })} takipte değil${madde === null && secilen.length > 0 ? `; takipteki maddeleri: ${secilen.map((x) => x.madde).join(", ")}` : ""}`);
    return zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: 1 }], sorgu, notlar: [`${etiket(t)} takipten çıkarıldı`], toplam: 1, sonuclar: [bosSonuc(islem, hepsi.length - (vardi ? 1 : 0), null)], simdi });
  }

  const digerleri = islem === "ekle" ? bozuk.filter((e) => e !== etiket({ no: h!.no, madde })) : bozuk;
  const notlar: string[] = digerleri.length > 0 ? [BOZUK_NOTU(digerleri)] : [];
  let gosterilen = secilen;
  let toplam = hepsi.length;
  let metinGunu: string | null = null;
  if (islem === "ekle") {
    const yer = { no: h!.no, madde };
    const listedeki = hepsi.find((x) => x.no === yer.no && x.madde === madde);
    // Liste geç yayılır: duran kayıt bugünkü metinle ezilirse görülmemiş değişiklik bir daha gelmez.
    let duranKayit: TakipKaydi | null | undefined = listedeki;
    try {
      duranKayit ??= kaydiCoz(await sureli(kalan, () => kv.get(anahtarKur(yer), "json")));
    } catch (e) {
      if (!(e instanceof SureDoldu)) throw e;
      return arsivsizZarf(sorgu, { sebep: "zaman_asimi", not: LISTE_OKUNAMADI }, simdi);
    }
    if (duranKayit !== null) {
      const var_olan: Takip = { ...duranKayit, ...yer };
      if (listedeki === undefined) toplam++;
      gosterilen = [var_olan];
      notlar.push(`${etiket(var_olan)} zaten takipte; son bakış günü ${var_olan.bakis} olarak kaldı`);
    } else {
      if (hepsi.length >= TAKIP_AZAMI) throw new kapi.GirdiHatasi([`mevzuat_no: en çok ${TAKIP_AZAMI} takip tutulur; önce islem:"cikar" ile yer açın`]);
      const okunan = await arsivdenOku(ab!, () => kanunuOku(ab!, h!.no), TAKIP_BUTCESI_MS);
      if ("sebep" in okunan) return arsivsizZarf(sorgu, okunan, simdi);
      const k = okunan.deger;
      if (k === null) return arsivsizZarf(sorgu, ARSIVDE_YOK(h!.no), simdi);
      if (h!.madde !== null && !k.tarihce.maddeler.some((m) => maddeyeDokunur(m, h!.madde!))) return yok(`madde ${madde}, ${h!.no} sayılı kanunun arşivdeki metninde bulunamadı; takibe alınmadı`);
      const t: Takip = { no: h!.no, madde, kimlik: k.kimlik, ad: k.ad, guncelSeri: k.guncelSeri, eklenme: bugun, bakis: bugun, sha: k.sha, ...(await gorulenKur(k, h!.madde)) };
      try {
        await takipYaz(kv, t, kalan);
      } catch (e) {
        if (!(e instanceof SureDoldu)) throw e;
        return yazmaBelirsiz(sorgu, `${etiket(t)} takibe yazıldı mı`, simdi);
      }
      gosterilen = [t];
      toplam++;
      metinGunu = k.metinGunu;
      notlar.push(`${etiket(t)} takibe alındı; arşivdeki ${metinGunu === null ? "metinden" : `${metinGunu} günlü metinden`} sonraki değişiklikler bildirilir`, "kayıt listede bir dakika kadar geç görünebilir");
    }
  } else if (gosterilen.length === 0) return yok(`${h === null ? "takipte kanun yok" : `${etiket({ no: h.no, madde })} takipte değil`} (${GEC})`);

  const durum = await arsivdenOku(ab!, () => Promise.all([takipDurumuOku(ab!).then((d) => geceTakibi(d, [])), damgalar(ab!, gosterilen.map((t) => t.kimlik))]), TAKIP_BUTCESI_MS);
  const [gece, damga] = "deger" in durum ? durum.deger : [null, null];
  const takip = gece === null ? { notlar: [], ihtiyat: true } : takibinGunu(gece, bugun);
  if (takip.ihtiyat) notlar.push(...takip.notlar);
  if (gece === null) notlar.push(`metin_gunu ve bakilan_son_gun okunamadı: ${(durum as { not: string }).not}`);
  const sonuc = bosSonuc(islem, toplam, gece?.sonGun ?? null);
  // 100 takip de 24 KB'a sığsın: kalabalık listede adlar kısalır.
  const adAzami = gosterilen.length > 40 ? 24 : 200;
  sonuc.takipler = gosterilen.map((t) => ({
    mevzuat_no: t.no,
    madde: t.madde,
    ad: kisalt(t.ad, adAzami),
    tr_uri: t.guncelSeri ? kapi.kanunUri(t.no, t.madde) : null,
    eklenme: t.eklenme,
    son_bakis: t.bakis,
    metin_gunu: damga?.get(t.kimlik)?.gun ?? metinGunu,
  }));
  return zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: gosterilen.length }], sorgu, notlar, toplam: gosterilen.length, sonuclar: [sonuc], ihtiyat: digerleri.length > 0 || takip.ihtiyat, simdi });
}
