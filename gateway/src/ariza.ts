// Arıza kaydının okuma yüzü (tasarım 2026-12-29 arıza haberi §1, §2): biçim, KV'den okuma, yönerge satırı. Yazan taraf `ariza-yenile.ts`tir.
// Bu dosya kapının girişinden durağan içe aktarılır: küçük kalır, kaynak ve araç modüllerini çağırmaz.
//
// Metinler ajana ve GitHub'a gider: yalnız bizim sabit cümlelerimiz ve kaynağın bizdeki adı; kaynak sitesinden gelen metin, adres, hata gövdesi ve sorgu girmez.

import { istanbulZamani } from "./gun";

/** `adlar`: satırdaki kaynak, iş ya da kalem adları (GitHub betiği yeni gireni bunlardan tanır). */
export type Ariza = { kod: string; ne: string; ne_yapmali: string; ilk_gun: string; tur: "ariza" | "hatirlatma"; adlar?: string[] };
/** `dusen`: şu an süren her sorunun ilk görüldüğü gün (henüz `arizalar`a girmemiş olanlar dahil). */
/** `gunler`: kaynak sorunlarının son 7 gündeki düşme günleri; `baslar`: o günlerde başlayan ayrı kesintiler; `sik`: «sık sık» sayılanlar. */
export type ArizaKaydi = { zaman: string; dusen: Record<string, string>; arizalar: Ariza[]; gunler?: Record<string, string[]>; baslar?: Record<string, string[]>; sik?: string[] };
export type ArizaOkumasi = { gun: string; arizalar: Ariza[] };

export const ARIZA_ANAHTARI = "ariza:v1";
/** Bundan eski kayıt: günlük denetim çalışmıyor. */
const BAYAT_MS = 36 * 3_600_000;
export const OKUMA_SINIRI_MS = 500;
const BELLEK_MS = 60_000;
const SATIR_AZAMI = 300;

/** `is`i en çok `ms` bekler; fırlatmaz, olmayınca `yok`. */
export async function sinirli<T>(is: () => Promise<T>, ms: number, yok: T): Promise<T> {
  let sayac: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([is(), new Promise<T>((coz) => (sayac = setTimeout(() => coz(yok), ms)))]);
  } catch {
    return yok;
  } finally {
    clearTimeout(sayac);
  }
}

const metinMi = (x: unknown): x is string => typeof x === "string";
const arizaMi = (x: unknown): x is Ariza => {
  const a = Object(x) as Partial<Ariza>;
  return [a.kod, a.ne, a.ne_yapmali, a.ilk_gun].every(metinMi) && (a.tur === "ariza" || a.tur === "hatirlatma") && (a.adlar === undefined || (Array.isArray(a.adlar) && a.adlar.every(metinMi)));
};

/** Kayıt metni → kayıt; biçimsizse null. */
export function kaydiCoz(metin: string): ArizaKaydi | null {
  try {
    const k = Object(JSON.parse(metin)) as ArizaKaydi;
    const tamam = metinMi(k.zaman) && Number.isFinite(Date.parse(k.zaman)) && Object(k.dusen) === k.dusen && Object.values(k.dusen).every(metinMi) && Array.isArray(k.arizalar) && k.arizalar.every(arizaMi);
    const ek = [...Object.values(Object(k.gunler ?? {})), ...Object.values(Object(k.baslar ?? {}))].every((g) => Array.isArray(g) && g.every(metinMi)) && (k.sik === undefined || (Array.isArray(k.sik) && k.sik.every(metinMi)));
    return tamam && ek ? k : null;
  } catch {
    return null;
  }
}

/** `undefined`: okunamadı. */
type Kayit = ArizaKaydi | null | undefined;
let bellek = new WeakMap<KVNamespace, { ms: number; kayit: ArizaKaydi | null }>();
export const arizaBelleginiBosalt = (): void => void (bellek = new WeakMap());

async function kayitOku(kv: KVNamespace, simdi: number): Promise<Kayit> {
  const eski = bellek.get(kv);
  if (eski !== undefined && simdi - eski.ms < BELLEK_MS) return eski.kayit;
  const kayit = await sinirli<Kayit>(
    async () => {
      const metin = await kv.get(ARIZA_ANAHTARI);
      return metin === null ? null : (kaydiCoz(metin) ?? undefined);
    },
    OKUMA_SINIRI_MS,
    undefined,
  );
  if (kayit !== undefined) bellek.set(kv, { ms: simdi, kayit });
  return kayit;
}

/**
 * Bugünkü arızalar ve hatırlatmalar. null: kayıt OKUNAMADI (askıda, hata, biçimsiz). Kayıt ya da KV yoksa boş liste (ilk kurulum arıza değildir).
 * Kayıt 36 saatten eskiyse arızalar yerine tek arıza döner; hatırlatmalar kalır.
 */
export async function arizalariOku(kv: KVNamespace | undefined, simdi: number): Promise<ArizaOkumasi | null> {
  const bugun = istanbulZamani(simdi).slice(0, 10);
  if (kv === undefined) return { gun: bugun, arizalar: [] };
  const kayit = await kayitOku(kv, simdi);
  if (kayit === undefined) return null;
  if (kayit === null) return { gun: bugun, arizalar: [] };
  const son = Date.parse(kayit.zaman);
  if (simdi - son <= BAYAT_MS) return { gun: istanbulZamani(son).slice(0, 10), arizalar: kayit.arizalar };
  const ilk_gun = istanbulZamani(son + BAYAT_MS).slice(0, 10);
  return { gun: bugun, arizalar: [{ kod: "denetim_calismiyor", ne: "Günlük denetim çalışmıyor", ne_yapmali: "Kapının zamanlanmış işlerine (cron) Cloudflare panosundan bakın.", ilk_gun, tur: "ariza" }, ...kayit.arizalar.filter((a) => a.tur === "hatirlatma")] };
}

/** Yönergenin ikinci satırı (en çok 300 karakter); söylenecek bir şey yoksa ya da okunamadıysa null. */
export async function arizaNotu(kv: KVNamespace | undefined, simdi: number): Promise<string | null> {
  const okuma = await arizalariOku(kv, simdi);
  if (okuma === null || okuma.arizalar.length === 0) return null;
  const bas = `Sunucu notu (${okuma.gun}): `;
  const son = ". Kullanıcıya bir kez söyleyin; ayrıntı: kaynak_saglik().";
  const ilk = okuma.arizalar.slice(0, 2).map((a) => a.ne.replace(/\s+/g, " "));
  const pay = Math.floor((SATIR_AZAMI - bas.length - son.length - 2 * (ilk.length - 1)) / ilk.length);
  return `${bas}${ilk.map((m) => (m.length > pay ? `${m.slice(0, pay - 1)}…` : m)).join("; ")}${son}`;
}

const KURALLAR = /\n\nKurallar:\n(?:- .*\n)*?- Yanıt hukuki görüş değildir\./u;
/**
 * Not ikinci satırdır. Not varken `Kurallar` bölümü iş satırlarının önüne geçer: 2.048 karakterde kesen eski istemcide (`yonerge.ts`) notun uzattığı metinden kurallar değil son iş satırları düşer.
 */
export function yonergeyeEkle(yonerge: string, not: string | null): string {
  if (not === null) return yonerge;
  const kurallar = KURALLAR.exec(yonerge)?.[0] ?? "";
  const [ilk, ...kalan] = yonerge.replace(kurallar, "").split("\n");
  const metin = [ilk, not, ...kalan].join("\n");
  const isler = metin.indexOf("\n\n");
  return isler < 0 ? metin + kurallar : metin.slice(0, isler) + kurallar + metin.slice(isler);
}
