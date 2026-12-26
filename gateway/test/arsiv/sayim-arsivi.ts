// Tam sayımın iş testlerinin ortak yardımcıları (karar-sayimi, sayim-bitis, sayim-uctan-uca): sentetik soğuk arşiv, sahte Workflow adımı, R2 ve D1 izleri. Yerel D1 ve yerel R2 kullanır; ağ yoktur.

import { gzipSync } from "node:zlib";

import { env } from "cloudflare:workers";
import type { WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { afterEach, beforeEach, expect, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { kararlariSay, parcalariSay, yukuCoz, type DizinSonucu, type KararSayimiYuku } from "../../src/arsiv/ice-aktarma/karar-sayimi";
import { ICE_AKTARMA_DURUM_ADI } from "../../src/arsiv/ice-aktarma/korpus";
import { KOVA_SURUMU } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { kotaAyir } from "../../src/arsiv/kota";
import { PaketYazici, uyeCoz } from "../../src/arsiv/paket";
import { kararKaydi } from "../../src/arsiv/sayim/karar-kaydi";
import { parcaAdi, satirCoz, surumYolu, type ParcaKaydi, type SurumOzeti, type SurumPlani } from "../../src/arsiv/sayim/surum";
import { bosSayim, sayimaEkle, type Sayim } from "../../src/arsiv/sayim/toplama";
import { daireNormal } from "../../src/arsiv/soguk";
import type { SogukKunye } from "../../src/arsiv/tipler";
import { sha256Hex } from "../../src/ozet";
import { SahteAdim } from "./sahte-adim";

export const SOGUK = env.ARSIV_SOGUK;
export const SICAK = env.ARSIV_SICAK;
export const R2 = env.ARSIV_PAKET;
export const PAKET_ONEKI = "korpus/sayim-test/";
export const S = "2027-01";
export const SIMDI = "2027-01-25T12:00:00.000Z";
let sonKimlik = 0;

export async function r2Bosalt(onek: string): Promise<void> {
  for (;;) {
    const l = await R2.list({ prefix: onek, limit: 500 });
    if (l.objects.length === 0) return;
    await R2.delete(l.objects.map((o) => o.key));
  }
}
/** Yüklemenin durum satırı; `null` satırı siler, dizge olduğu gibi yazılır. */
export async function yuklemeDurumu(deger: object | string | null): Promise<void> {
  await SICAK.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(ICE_AKTARMA_DURUM_ADI).run();
  if (deger !== null) await SICAK.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '')").bind(ICE_AKTARMA_DURUM_ADI, typeof deger === "string" ? deger : JSON.stringify(deger)).run();
}

/** Her testten önce yükleme bitmiş görünür, sonra arşiv, sayaçlar ve `sayim/` boşaltılır. */
export function sayimKancalari(): void {
  beforeEach(() => yuklemeDurumu({ durum: "tamam", dosya: 17 }));
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sonKimlik = 0;
    await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
    await SICAK.batch([SICAK.prepare("DELETE FROM kota"), SICAK.prepare("DELETE FROM is_durumu")]);
    await r2Bosalt(PAKET_ONEKI);
    await r2Bosalt("sayim/");
  });
}

// --- sentetik arşiv -------------------------------------------------------------------------------------------------------

export const MADDELER = ["TBK'nın 352. maddesi", "TBK'nın 344. maddesi ile TMK'nın 2. maddesi", "HMK'nın 353. maddesi", "genel hükümler", "7499 sayılı Kanun'un 15. maddesiyle değişik TBK'nın 49. maddesi"];
export const HUKUMLER = ["hükmün ONANMASINA", "hükmün BOZULMASINA", "temyiz isteminin REDDİNE"];
export const metni = (i: number): string =>
  `MAHKEMESİ : Örnek Mahkemesi\n\nDosya incelendi, gereği düşünüldü:\n${i}. dosyada ${MADDELER[i % MADDELER.length]} uygulanmıştır.\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${HUKUMLER[i % HUKUMLER.length]}, oybirliğiyle karar verildi.`;

export type Uye = { k: SogukKunye; metin: string };
export type PaketTanimi = {
  adet: number;
  /** Künyesi yazılmayan üyelerin paketteki sırası. */
  kunyesiz?: number[];
  /** Baytı bozulan üyelerin paketteki sırası (künyeleri yazılır). */
  bozuk?: number[];
  kunye?: (sira: number) => Partial<SogukKunye>;
  /** Verilmezse `metni`. */
  metin?: (sira: number) => string;
};

export const paketAdi = (n: number): string => `${PAKET_ONEKI}p${String(n).padStart(2, "0")}.gz`;

/** Paketi R2'ye yazar; künyeleri (yazılmadan) döner. */
export async function paketYaz(ad: string, t: PaketTanimi): Promise<Uye[]> {
  const yazici = new PaketYazici();
  const uyeler: Uye[] = [];
  for (let i = 0; i < t.adet; i++) {
    const no = ++sonKimlik;
    const metin = t.metin?.(i) ?? metni(no);
    const k: SogukKunye = {
      corpus_id: `yargitay:${no}`,
      source: "yargitay",
      daire: `${1 + (no % 3)}. Hukuk Dairesi`,
      esas_no: `2024/${no}`,
      karar_no: `2024/${no}`,
      karar_tarihi: `20${20 + (no % 5)}-03-15`,
      metin_uzunlugu: metin.length,
      maskeli_sayisi: 0,
      paket: ad,
      ...(await yazici.ekle(metin)),
      raw_sha256: await sha256Hex(metin),
      ...t.kunye?.(i),
    };
    uyeler.push({ k, metin });
  }
  const bayt = yazici.bitir();
  for (const i of t.bozuk ?? []) bayt[uyeler[i]!.k.ofset + 30]! ^= 0xff;
  await R2.put(ad, bayt);
  return uyeler.filter((_, i) => !(t.kunyesiz ?? []).includes(i));
}

export async function kunyeleriYaz(uyeler: readonly Uye[]): Promise<void> {
  const ekle = SOGUK.prepare(
    "INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
  );
  for (let i = 0; i < uyeler.length; i += 50) {
    await SOGUK.batch(
      uyeler.slice(i, i + 50).map(({ k }) => ekle.bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256)),
    );
  }
}

/** Paketleri sırayla yazar; künyeler boş tabloda 1'den başlayan ardışık `rowid` alır. */
export async function arsivKur(tanimlar: readonly PaketTanimi[]): Promise<Uye[][]> {
  const paketler: Uye[][] = [];
  for (const [n, t] of tanimlar.entries()) {
    const uyeler = await paketYaz(paketAdi(n), t);
    await kunyeleriYaz(uyeler);
    paketler.push(uyeler);
  }
  return paketler;
}
export const esit = (paket: number, adet: number): PaketTanimi[] => Array.from({ length: paket }, () => ({ adet }));

/** Kararlar tek seferde, sırayla sayılır. */
export function tekSayim(uyeler: readonly Uye[]): Sayim {
  const s = bosSayim();
  for (const { k, metin } of uyeler) sayimaEkle(s, k.corpus_id, kararKaydi(k, metin));
  return s;
}

/** Beş kaynağın karışığı: maddesiz, ilk derece, tanınmayan kaynak ve eski kanun da vardır. */
export const KARISIK: PaketTanimi["kunye"] = (i) =>
  i === 1 ? { source: "danistay", daire: "6. Daire" } : i === 2 ? { source: "emsal", daire: "Örnek 1. Asliye Hukuk Mahkemesi" } : i === 3 ? { karar_tarihi: "2010-01-01" } : i === 4 ? { source: "bilinmeyen", karar_tarihi: null } : {};

// --- çalıştırma -----------------------------------------------------------------------------------------------------------

export type Ortam = {
  ab: ArsivBaglami;
  /** Bütün indirilen nesneler, sırayla. */
  inen: string[];
  /** `kota` dışında bir şey yazan D1 deyimi. */
  yabanci: string[];
  /** Soğuk veritabanına giden deyimler. */
  sorgular: string[];
  d1: { yazilan: number; okunan: number };
  adim: SahteAdim;
  sonuclar: Map<string, unknown>;
  ayarlar: Map<string, { retries: { limit: number; delay: unknown; backoff?: string } }>;
  /** Her adım geri çağrısı iki kez koşar (sonucu kaybolmuş deneme); ikincisinin sonucu ve R2'nin hâli birincininkiyle aynı olmalıdır. */
  iki: boolean;
  /** Her R2 `get`inden, `put`undan ve `delete`inden önce çağrılır. */
  getOncesi: ((anahtar: string) => void) | undefined;
  putOncesi: ((anahtar: string) => void | Promise<void>) | undefined;
  silOncesi: ((anahtarlar: string[]) => void | Promise<void>) | undefined;
  /** Bir silme çağrısındaki nesne sayıları. */
  silinen: number[];
};

/** Bundan sonra yazılan gzip üyeleri aynı metni başka boyda taşır: başka makinenin ya da başka çalışma zamanının sıkıştırıcısı. Test bitince kalkar. */
export function baskaGzip(): void {
  class Sikistirici {
    readonly readable: ReadableStream<Uint8Array>;
    readonly writable: WritableStream<Uint8Array>;
    constructor() {
      const parcalar: Uint8Array[] = [];
      const akis = new TransformStream<Uint8Array, Uint8Array>({
        transform: (x) => void parcalar.push(x.slice()),
        flush: (k) => k.enqueue(new Uint8Array(gzipSync(Buffer.concat(parcalar), { level: 0 }))),
      });
      [this.readable, this.writable] = [akis.readable, akis.writable];
    }
  }
  vi.stubGlobal("CompressionStream", Sikistirici);
}

/** Deyimlerin gerçek okuma ve yazma sayılarını toplar; `kota` dışına yazanı kaydeder. */
export function sayanD1(db: D1Database, o: Pick<Ortam, "d1" | "yabanci">): D1Database {
  const ic = new WeakMap<object, { st: D1PreparedStatement; sql: string }>();
  const say = <T>(sql: string, r: D1Result<T>): D1Result<T> => {
    o.d1.okunan += r.meta.rows_read;
    o.d1.yazilan += r.meta.rows_written;
    if (r.meta.rows_written > 0 && !/^(INSERT OR IGNORE INTO|UPDATE) kota /.test(sql)) o.yabanci.push(sql);
    return r;
  };
  const sar = (st: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const vekil = {
      bind: (...d: unknown[]) => sar(st.bind(...d), sql),
      first: async () => say(sql, await st.all()).results[0] ?? null,
      all: async () => say(sql, await st.all()),
      run: async () => say(sql, await st.run()),
    } as unknown as D1PreparedStatement;
    ic.set(vekil, { st, sql });
    return vekil;
  };
  return {
    prepare: (sql: string) => sar(db.prepare(sql), sql),
    batch: async (l: D1PreparedStatement[]) => (await db.batch(l.map((x) => ic.get(x)!.st))).map((r, i) => say(ic.get(l[i]!)!.sql, r)),
  } as unknown as D1Database;
}

export async function r2Hali(onek: string): Promise<Record<string, string>> {
  const hal: Record<string, string> = {};
  for (const o of (await R2.list({ prefix: onek })).objects) hal[o.key] = await sha256Hex(new Uint8Array(await (await R2.get(o.key))!.arrayBuffer()));
  return hal;
}

/** İçeriği okumadan: ad → etag. */
const r2Izi = async (): Promise<[string, string][]> => (await R2.list({ prefix: "sayim/" })).objects.map((x) => [x.key, x.etag]);

export function ortam(simdi = SIMDI): Ortam {
  const saat = { simdi: new Date(simdi) };
  const o = { inen: [], yabanci: [], sorgular: [], d1: { yazilan: 0, okunan: 0 }, adim: new SahteAdim(saat), sonuclar: new Map(), ayarlar: new Map(), iki: false, getOncesi: undefined, putOncesi: undefined, silOncesi: undefined, silinen: [] } as unknown as Ortam;
  const kova = {
    get: async (anahtar: string, secenek?: R2GetOptions) => {
      o.getOncesi?.(anahtar);
      o.inen.push(anahtar);
      return await R2.get(anahtar, secenek as R2GetOptions);
    },
    list: (secenek: R2ListOptions) => R2.list(secenek),
    delete: async (anahtar: string | string[]) => {
      const l = [anahtar].flat();
      await o.silOncesi?.(l);
      await R2.delete(l);
      o.silinen.push(l.length);
    },
    head: (anahtar: string) => R2.head(anahtar),
    put: async (anahtar: string, deger: Uint8Array, secenek?: R2PutOptions) => {
      await o.putOncesi?.(anahtar);
      return await R2.put(anahtar, deger, secenek);
    },
  };
  const soguk = sayanD1(SOGUK, o);
  const yasak = (): never => {
    throw new Error("sayım bu dikişe dokunmamalı");
  };
  o.ab = {
    env: { ARSIV_SOGUK: { prepare: (sql: string) => (o.sorgular.push(sql), soguk.prepare(sql)) }, ARSIV_SICAK: sayanD1(SICAK, o), ARSIV_PAKET: kova },
    embed: yasak,
    vektor: { upsert: yasak, query: yasak, deleteByIds: yasak },
    hf: yasak,
    saat: () => new Date(saat.simdi),
  } as unknown as ArsivBaglami;
  return o;
}

/** Adımların ayarını, sonucunu ve (istenirse) ikinci koşusunu izleyen `step`. */
function izlenenAdim(o: Ortam): WorkflowStep {
  const ic = o.adim.step as unknown as { do: (ad: string, ayar: unknown, is: () => Promise<unknown>) => Promise<unknown> };
  return {
    ...o.adim.step,
    do: async (ad: string, adimAyari: unknown, is: () => Promise<unknown>) => {
      o.ayarlar.set(ad, adimAyari as never);
      const sonuc = await ic.do(ad, adimAyari, async () => {
        const ilk = await is();
        if (!o.iki) return ilk;
        const iz = await r2Izi();
        const ikinci = await is();
        expect(ikinci, `${ad} ikinci kez`).toEqual(ilk);
        expect(await r2Izi(), `${ad} R2`).toEqual(iz);
        return ikinci;
      });
      o.sonuclar.set(ad, sonuc);
      return sonuc;
    },
  } as unknown as WorkflowStep;
}
/** Sayım işinin `dizin`e kadar olan bölümü. */
export async function kos(o: Ortam, y: unknown, ayar?: { adimTavani: number }): Promise<DizinSonucu> {
  const yuk = yukuCoz(y);
  if (yuk.is !== "say") throw new Error("test: sayım yükü beklenir");
  return await parcalariSay(o.ab, izlenenAdim(o), yuk, ayar?.adimTavani);
}
/** İşin bütünü. */
export const isKos = async <T = SurumOzeti>(o: Ortam, y: unknown): Promise<T> => (await kararlariSay(o.ab, izlenenAdim(o), { payload: y as KararSayimiYuku, instanceId: "ornek-1" })) as T;
export const say = (ek: object = {}, surum = S): object => ({ is: "say", surum, ...ek });

export async function hata(is: Promise<unknown>): Promise<Error> {
  const h = await is.then(() => null, (e: unknown) => e);
  if (!(h instanceof Error)) throw new Error("hata beklenirdi");
  return h;
}
/** Kalıcı hatanın iletisi (yeniden denenmez). */
export async function kaliciHata(is: Promise<unknown>): Promise<string> {
  const h = await hata(is);
  expect(h).toBeInstanceOf(NonRetryableError);
  return h.message;
}

export const bayti = async (anahtar: string): Promise<Uint8Array> => {
  const n = await R2.get(anahtar);
  if (n === null) throw new Error(`nesne yok: ${anahtar}`);
  return new Uint8Array(await n.arrayBuffer());
};
export const json = async <T>(ad: string, surum = S): Promise<T> => JSON.parse(new TextDecoder().decode(await bayti(surumYolu(surum, ad)))) as T;
export const plani = (surum = S): Promise<SurumPlani> => json<SurumPlani>("plan.json", surum);
export const parcasi = (bas: number, surum = S): Promise<ParcaKaydi> => json<ParcaKaydi>(parcaAdi(bas, "json"), surum);
export const genelMetni = async (surum = S): Promise<string> => await uyeCoz(await bayti(surumYolu(surum, "genel.json.gz")));
export async function bolumleri(bas: number, surum = S): Promise<string[]> {
  const bin = await bayti(surumYolu(surum, parcaAdi(bas, "bin")));
  const c: string[] = [];
  let yer = 0;
  for (const n of (await parcasi(bas, surum)).bolum) {
    c.push(await uyeCoz(bin.subarray(yer, yer + n)));
    yer += n;
  }
  expect(yer).toBe(bin.byteLength);
  return c;
}
/** Bölüm metinlerinin toplamı: dağılım anahtar başına, liste madde ve yıl başına. */
export function topla(metinler: readonly string[]): { dagilim: [string, number][]; liste: [string, string[]][] } {
  const dagilim = new Map<string, number>();
  const liste = new Map<string, string[]>();
  for (const satir of metinler.flatMap((m) => m.split("\n")).filter((x) => x !== "")) {
    const c = satirCoz(satir);
    if (c.tur === "dagilim") dagilim.set(c.anahtar, (dagilim.get(c.anahtar) ?? 0) + c.sayi);
    else {
      const anahtar = `${c.madde} ${c.yil}`;
      liste.set(anahtar, [...(liste.get(anahtar) ?? []), ...(JSON.parse(c.kayitlar) as unknown[]).map((x) => JSON.stringify(x))].sort());
    }
  }
  const sirali = <T>(m: Map<string, T>): [string, T][] => [...m].sort(([a], [b]) => (a < b ? -1 : 1));
  return { dagilim: sirali(dagilim), liste: sirali(liste) };
}

export const r2Sayaci = async (): Promise<number> => (await SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").first<{ kullanilan: number }>())?.kullanilan ?? 0;
export const saklanan = async (onek = "sayim/"): Promise<number> => (await R2.list({ prefix: onek })).objects.reduce((a, x) => a + x.size, 0);
export const inenPaketler = (o: Ortam): string[] => o.inen.filter((x) => x.startsWith(PAKET_ONEKI));
export const doldur = async (bayt: number): Promise<void> => expect(await kotaAyir(SICAK, "r2_bayt", bayt, new Date(SIMDI))).toBe(true);

/** `dizin`e kadar koşan sürümün özeti; kovaları yoktur. Taban olarak kullanmak içindir. */
export async function ozetYaz(z: DizinSonucu, surum = S, ek: Partial<SurumOzeti> = {}): Promise<void> {
  const { baslangic: _baslangic, ...plan } = await plani(surum);
  const { okunan_bayt, parca_bayt, ...sayilar } = z;
  const ozet: SurumOzeti = { ...plan, ...sayilar, kova_surumu: KOVA_SURUMU, durum: "tamam", sayim_tarihi: "2027-01-25", madde: 0, bayt: { okunan: okunan_bayt, parca: parca_bayt, kova: 0, dizin: 0 }, denetim: { bakilan: 0, ayni: 0, aranan: 0, farkli: [] }, ...ek };
  await R2.put(surumYolu(surum, "ozet.json"), JSON.stringify(ozet));
}
