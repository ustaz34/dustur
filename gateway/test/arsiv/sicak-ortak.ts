// Görev 5 testlerinin ortak yardımcıları (sicak-depo.workers.test.ts, vektor.workers.test.ts): sahte bağlam (gömme + Vectorize), künye/belge kurucuları, D1 sarmalayıcıları.
// Hiçbir test ağa, Workers AI'a ya da Vectorize'a gitmez; D1 yerel (miniflare) gerçektir. Metinler sentetiktir.

import { env } from "cloudflare:workers";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { belgeYaz, type BelgeYazGirdisi, type BelgeYazSonucu } from "../../src/arsiv/sicak-depo";
import { TAKIP_SON_GUN_ADI } from "../../src/arsiv/takip";
import { VEKTOR_BOYUTU } from "../../src/arsiv/tipler";
import { ANLAM_ALT_ESIK } from "../../src/arsiv/vektor";
import type { Env } from "../../src/env";
import { Belge, Kunye, MevzuatKunye, RGKalemi } from "../../src/tipler";
import { rgUri } from "../../src/tr-uri";

export const DB = env.ARSIV_SICAK;
export const SAAT = new Date("2027-01-20T12:00:00.000Z");
export const ZAMAN = "2027-01-20T15:00:00.000+03:00";
/** `ZAMAN`ın UTC karşılığı: `belgeYaz` zamanı UTC (`Z`) saklar. */
export const ZAMAN_UTC = "2027-01-20T12:00:00.000Z";

export async function temizle(): Promise<void> {
  // `parca` önce: silme tetikleyicisi FTS girdilerini de siler.
  await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
}

/** Yeni `is_durumu` satırı; `deger` olduğu gibi yazılır (bozuk kayıt da sınanır). */
export const durumYaz = (ad: string, deger: string) => DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-27T00:00:00Z')").bind(ad, deger).run();
/** Gece takibi bugüne kadar bakmış, bekleyeni yok: arşivden alıntı tek başına `bayat_veri` getirmez (`araclar/alinti-tazeligi.ts`). */
export const takibiGuncelle = () => durumYaz(TAKIP_SON_GUN_ADI, JSON.stringify({ gun: new Date().toISOString().slice(0, 10) }));

export async function sha256Hex(s: string): Promise<string> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(ozet, (b) => b.toString(16).padStart(2, "0")).join("");
}

// --- sahte gömme ve Vectorize ---------------------------------------------------------------------------

/** Metni `VEKTOR_BOYUTU` boyutlu, sözcük torbası biçiminde birim vektöre çevirir (aynı sözcükleri paylaşan metinler birbirine yakındır). */
export function sahteVektor(metin: string): number[] {
  const v = new Array<number>(VEKTOR_BOYUTU).fill(0);
  for (const s of metin.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (s === "") continue;
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    v[h % VEKTOR_BOYUTU] = (v[h % VEKTOR_BOYUTU] ?? 0) + 1;
  }
  const n = Math.sqrt(v.reduce((t, x) => t + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export type SahteDepoKaydi = { id: string; values: number[]; metadata: Record<string, string | number | boolean | string[]> };

/** Vectorize metadata koşulu (`$eq`, `$in` ya da düz değer). Alanı taşımayan vektör hiçbir koşulu karşılamaz. Tanınmayan işleç sessizce geçmez, hata verir. */
function kosuluTutar(deger: unknown, kosul: unknown): boolean {
  if (typeof kosul !== "object" || kosul === null) return deger === kosul;
  return Object.entries(kosul).every(([islec, beklenen]) => {
    if (islec === "$eq") return deger === beklenen;
    if (islec === "$in") return (beklenen as unknown[]).includes(deger);
    throw new Error(`sahte_vektorize_isleci_tanimsiz: ${islec}`);
  });
}

/** Sahte gömmenin kosinüsü gerçek modelin ölçeğinde değildir: [0, 1] aralığı `ANLAM_ALT_ESIK`in üstüne taşınır, eşikle ilgisi olmayan testler ondan etkilenmez. Eşiği `vektor.workers.test.ts` sabit skorlarla sınar. */
const sahteSkor = (kosinus: number): number => ANLAM_ALT_ESIK + (1 - ANLAM_ALT_ESIK) * kosinus;

export class SahteVektorDeposu {
  readonly kayitlar = new Map<string, SahteDepoKaydi>();
  /** Her `upsert` çağrısındaki vektör sayısı. */
  readonly upsertBoyutlari: number[] = [];
  readonly silinenler: string[] = [];
  readonly sorgular: Array<{ vektor: number[]; secenek: VectorizeQueryOptions | undefined }> = [];
  /** `true` olunca `upsert` hata atar (yarım kalan yazım benzetimi). `n` verilirse n. çağrıdan itibaren. */
  upsertHatasi: boolean | number = false;
  silmeHatasi = false;
  sorguHatasi = false;
  #upsertSayisi = 0;

  upsert = async (vektorler: VectorizeVector[]): Promise<VectorizeAsyncMutation> => {
    this.#upsertSayisi++;
    if (this.upsertHatasi === true || (typeof this.upsertHatasi === "number" && this.#upsertSayisi >= this.upsertHatasi)) throw new Error("sahte_upsert_hatasi");
    this.upsertBoyutlari.push(vektorler.length);
    for (const v of vektorler) {
      this.kayitlar.set(v.id, { id: v.id, values: Array.from(v.values), metadata: { ...(v.metadata as SahteDepoKaydi["metadata"]) } });
    }
    return { mutationId: `m${this.#upsertSayisi}` } as VectorizeAsyncMutation;
  };

  deleteByIds = async (idler: string[]): Promise<VectorizeAsyncMutation> => {
    if (this.silmeHatasi) throw new Error("sahte_silme_hatasi");
    for (const id of idler) {
      this.kayitlar.delete(id);
      this.silinenler.push(id);
    }
    return { mutationId: "sil" } as VectorizeAsyncMutation;
  };

  query = async (vektor: VectorFloatArray | number[], secenek?: VectorizeQueryOptions): Promise<VectorizeMatches> => {
    if (this.sorguHatasi) throw new Error("sahte_sorgu_hatasi");
    const q = Array.from(vektor);
    this.sorgular.push({ vektor: q, secenek });
    const suzgec = Object.entries(secenek?.filter ?? {});
    const adaylar = [...this.kayitlar.values()]
      .filter((k) => suzgec.every(([alan, kosul]) => kosuluTutar(k.metadata[alan], kosul)))
      .map((k) => ({ id: k.id, score: sahteSkor(k.values.reduce((t, x, i) => t + x * (q[i] ?? 0), 0)), metadata: k.metadata, ...(secenek?.returnValues === true ? { values: k.values } : {}) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, secenek?.topK ?? 5);
    return { matches: adaylar as unknown as VectorizeMatch[], count: adaylar.length };
  };
}

/** Vectorize yanıtı: verilen belgelerin ilk parçaları, ilk kimlik en yakın; hepsi `ANLAM_ALT_ESIK`in üstünde. Anlam kolunun sırasını sabitlemek içindir (`vi.spyOn(ab.depo, "query")`). */
export function yakinlikYaniti(kimlikler: readonly string[]): VectorizeMatches {
  const matches = kimlikler.map((belge_kimlik, i) => ({ id: `${i}`, score: 0.95 - i / 100, metadata: { belge_kimlik, sira: 0 } }));
  return { matches: matches as unknown as VectorizeMatch[], count: matches.length };
}

/** Sahte bağlamın izin verdiği bekleme sayısı; hiçbir test bu kadarını beklemez. */
const SAHTE_BEKLEME_AZAMI = 50;

export type SahteBaglam = ArsivBaglami & { depo: SahteVektorDeposu; gomulenler: string[]; gomme: { hata: boolean }; /** İstenen beklemeler (ms); sahte bağlam gerçekten beklemez. */ beklemeler: number[] };

/** Gerçek yerel D1, sahte gömme ve sahte Vectorize ile bir arşiv bağlamı. `saat` sabittir. */
export function sahteBaglam(ozel: { env?: Env; saat?: () => Date } = {}): SahteBaglam {
  const depo = new SahteVektorDeposu();
  const gomulenler: string[] = [];
  const gomme = { hata: false };
  const beklemeler: number[] = [];
  return {
    env: ozel.env ?? (env as unknown as Env),
    embed: async (metinler: string[]) => {
      if (gomme.hata) throw new Error("sahte_embed_hatasi");
      gomulenler.push(...metinler);
      return metinler.map(sahteVektor);
    },
    vektor: depo,
    hf: async () => {
      throw new Error("testte_ag_yok");
    },
    saat: ozel.saat ?? (() => SAAT),
    bekle: async (ms) => {
      // Sonu gelmeyen yeniden deneme testi asmasın: sınırdan sonra bekleme düşer, çağrı ve bekleme sayıları iddiada görünür.
      if (beklemeler.push(ms) > SAHTE_BEKLEME_AZAMI) throw new Error("sahte_bekleme_siniri");
    },
    yeterliKanun: 0, // birkaç kanunluk arşiv eksik sayılmaz; eksikliğin kendisi `mevzuat-araclari.workers.test.ts`te
    depo,
    gomulenler,
    gomme,
    beklemeler,
  };
}

// --- D1 sarmalayıcıları ---------------------------------------------------------------------------------

export type YazimKaydi = { satirlar: number[] };

/**
 * Gerçek yerel D1'i sarar. `db.batch` çağrılarından KOTA SAYACINA ait olmayanların (`kota` tablosuna yazmayanların) gerçek `rows_written` toplamını `kayit.satirlar`a ekler ve
 * dönen `meta`yı değiştirir (`satirCarpani`: rows_written çarpanı, `boyut`: size_after). Diğer her çağrı gerçek D1'e gider.
 */
export function izlenenDb(gercek: D1Database, secenek: { satirCarpani?: number; boyut?: number } = {}): { db: D1Database; kayit: YazimKaydi } {
  const kayit: YazimKaydi = { satirlar: [] };
  const sql = new WeakMap<object, string>();
  const kotaMi = (d: D1PreparedStatement): boolean => /\b(?:INTO|UPDATE|FROM) kota\b/.test(sql.get(d) ?? "");
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare") {
        return (metin: string) => {
          const gercekDeyim = hedef.prepare(metin);
          return {
            bind: (...degerler: unknown[]) => {
              const bagli = gercekDeyim.bind(...degerler);
              sql.set(bagli, metin);
              return bagli;
            },
            first: (...a: unknown[]) => (gercekDeyim.first as (...x: unknown[]) => unknown)(...a),
            all: () => gercekDeyim.all(),
            run: () => gercekDeyim.run(),
            raw: (...a: unknown[]) => (gercekDeyim.raw as (...x: unknown[]) => unknown)(...a),
          };
        };
      }
      if (ad === "batch") {
        return async (deyimler: D1PreparedStatement[]) => {
          const sonuclar = await hedef.batch(deyimler);
          if (deyimler.some(kotaMi)) return sonuclar;
          kayit.satirlar.push(sonuclar.reduce((t, r) => t + (r.meta.rows_written ?? 0), 0));
          return sonuclar.map((r) => ({
            ...r,
            meta: { ...r.meta, rows_written: (r.meta.rows_written ?? 0) * (secenek.satirCarpani ?? 1), size_after: secenek.boyut ?? r.meta.size_after },
          }));
        };
      }
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, kayit };
}

export type HataliDbKaydi = { /** `desen`e uyan deyimin kaç kez çalıştırılmak istenip düşürüldüğü. */ sayi: number; /** `false` yapılınca deyimler gerçek D1'e geçer (hata "giderildi"). */ etkin: boolean };

/**
 * Gerçek yerel D1'i sarar: SQL metni `desen`e uyan deyimler (`run`/`first`/`all`/`raw`) ve bu deyimlerden en az birini içeren `batch` çağrıları `sahte_d1_hatasi` ile reddedilir
 * (batch'teki diğer deyimler HİÇ çalışmaz); diğer her şey gerçek D1'e gider. Yarım kalan yazımları (nihai güncelleme, kayıt, sayaç mutabakatı, bayrak) benzetmek içindir.
 */
export function hataliDb(gercek: D1Database, desen: RegExp): { db: D1Database; vurulan: HataliDbKaydi } {
  const vurulan: HataliDbKaydi = { sayi: 0, etkin: true };
  const dus = (): Promise<never> => {
    vurulan.sayi++;
    return Promise.reject(new Error("sahte_d1_hatasi"));
  };
  /** Eşleşen deyimin sahte sarmalayıcısı → gerçek deyimi. */
  const sahteler = new WeakMap<object, D1PreparedStatement>();
  const sar = (gercekDeyim: D1PreparedStatement): D1PreparedStatement => {
    const sahte = {
      bind: (...d: unknown[]) => sar(gercekDeyim.bind(...d)),
      run: () => (vurulan.etkin ? dus() : gercekDeyim.run()),
      first: (...a: unknown[]) => (vurulan.etkin ? dus() : (gercekDeyim.first as (...x: unknown[]) => unknown)(...a)),
      all: () => (vurulan.etkin ? dus() : gercekDeyim.all()),
      raw: (...a: unknown[]) => (vurulan.etkin ? dus() : (gercekDeyim.raw as (...x: unknown[]) => unknown)(...a)),
    } as unknown as D1PreparedStatement;
    sahteler.set(sahte, gercekDeyim);
    return sahte;
  };
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "batch") {
        return (deyimler: D1PreparedStatement[]) => {
          if (vurulan.etkin && deyimler.some((d) => sahteler.has(d))) return dus();
          return hedef.batch(deyimler.map((d) => sahteler.get(d) ?? d));
        };
      }
      if (ad === "prepare") return (metin: string) => (desen.test(metin) ? sar(hedef.prepare(metin)) : hedef.prepare(metin));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, vurulan };
}

/**
 * `ab.embed`i bir kapıyla sarar: `n` çağrı gelene dek hiçbiri ilerlemez (eşzamanlı çağrıların hepsi belgeyi AYNI durumda okumuş olur). `n`inci çağrı gelince hepsi birlikte bırakılır;
 * sonraki çağrılar kapıda beklemez.
 */
export function embedKapisi(ab: SahteBaglam, n: number): { gelenSayisi: () => number } {
  const orijinal = ab.embed;
  let gelen = 0;
  let birak!: () => void;
  const kapi = new Promise<void>((coz) => {
    birak = coz;
  });
  ab.embed = async (m) => {
    gelen++;
    if (gelen >= n) birak();
    await kapi;
    return orijinal(m);
  };
  return { gelenSayisi: () => gelen };
}

export const baglamEnv = (db: D1Database): Env => Object.create(env, { ARSIV_SICAK: { value: db, enumerable: true } }) as Env;

// --- künye ve belge kurucuları --------------------------------------------------------------------------

export function karar(ozel: Record<string, unknown> = {}): Kunye {
  return Kunye.parse({
    tip: "karar",
    kaynak: "yargitay",
    kimlik: "yargitay:1",
    tur: "YARGITAY",
    mahkeme: "Yargıtay",
    daire: "3. Hukuk Dairesi",
    esas_no: "2020/100",
    karar_no: "2021/200",
    karar_tarihi: "2021-03-04",
    resmi_link: "https://ornek.test/karar/1",
    ...ozel,
  });
}

/** `kunyedenUri`nin adres ÜRETEMEDİĞİ (bilinmeyen `tur`) ama dedupe anahtarının üretildiği karar: birincil anahtar künyenin kendi kimliğidir. */
export function adressizKarar(kimlik: string, ozel: Record<string, unknown> = {}): Kunye {
  return karar({ tur: "EMSAL", kaynak: kimlik.split(":")[0], kimlik, ...ozel });
}

export function kanun(no = "6098", ozel: Record<string, unknown> = {}): MevzuatKunye {
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "mevzuat_gov",
    kimlik: `mevzuat_gov:kanun.5.${no}`,
    mevzuat_no: no,
    ad: "Türk Borçlar Kanunu",
    tur: "Kanun",
    tertip: "5", // künye kimliği (`kanun.5.N`) ile tutarlı: `tr://kanun/<no>` kimliğine yalnız güncel seri (tertip 4/5) yazılır (Görev 12b ek 1)
    rg_tarihi: "2011-02-04",
    resmi_link: "https://ornek.test/kanun",
    ...ozel,
  });
}

export function rgKalemi(ozel: Record<string, unknown> = {}): RGKalemi {
  return RGKalemi.parse({
    tip: "rg",
    kaynak: "resmi_gazete",
    kimlik: "resmi_gazete:2027-01-20:1",
    tarih: "2027-01-20",
    mukerrer: null,
    sira: 1,
    baslik: "Kanun",
    url: "https://ornek.test/rg/1",
    bicim: "htm",
    resmi_link: "https://ornek.test/rg/1",
    ...ozel,
  });
}

export async function belge(kunye: Kunye | MevzuatKunye | RGKalemi, metin: string): Promise<Belge> {
  return Belge.parse({ kunye, mime: "text/plain", metin, ham_sha256: await sha256Hex(metin) });
}

export const KANUN_METNI = [
  "TÜRK BORÇLAR KANUNU",
  "MADDE 1 – Kiracı kira bedelini ödemekle yükümlüdür.",
  "MADDE 2 – Kiralayan kiralananı sözleşmede belirtilen tarihte teslim eder.",
  "MADDE 3 – Kira süresi sona erince kiralanan tahliye edilir.",
].join("\n");

export const KARAR_METNI = [
  "T.C. YARGITAY 3. HUKUK DAİRESİ",
  "",
  "Davacı kira alacağının tahsilini istemiştir. Mahkeme davayı kısmen kabul etmiştir.",
  "",
  "Hüküm: Temyiz isteminin reddine karar verildi.",
].join("\n");

/** `n` maddelik kanun metni (ön söz yok: tam `n` parça). `ek` her maddenin sonuna eklenir. */
export const maddeMetni = (n: number, ek = ""): string => Array.from({ length: n }, (_, i) => `MADDE ${i + 1} – Hüküm ${i + 1}${ek}.`).join("\n");

/**
 * Koruma ÖNCESİ yazılmış (tertibi güncel olmayan/bilinmeyen) kanun satırı benzetimi. `belgeYaz` kapısı BİLİNÇLİ yoktur (`arsiv/kanun-seri.ts`: kısmi `mvdelibas` tohumu tertipsiz Kanun yazar; seri
 * kuralını yazıcılar uygular). Bu yardımcı ise okuma süzgeçlerini sınamak için satırı güncel tertipli yazar ve künyesindeki tertibi D1'de doğrudan değiştirir (üretimde koruma öncesi satırlar böyle kalmış olabilir).
 */
export async function eskiSeriKanunYaz(baglam: ArsivBaglami, no: string, tertip: string | null, metin: string, ozel: Partial<BelgeYazGirdisi> = {}): Promise<BelgeYazSonucu> {
  const sonuc = await yazBelge(baglam, kanun(no), metin, ozel);
  await DB.prepare("UPDATE belge SET kunye_json = json_set(kunye_json, '$.tertip', ?1) WHERE kimlik = ?2").bind(tertip, `tr://kanun/${no}`).run();
  return sonuc;
}

/** Arşivdeki Resmî Gazete kalemi, gece takibinin yazdığı gibi: başlık düzeyinde. `id`: `rg:20261224-1`, mükerrerde `rg:20261224M2-5`. */
export async function rgKalemiYaz(id: string, baslik: string): Promise<void> {
  const [, yil, ay, gun, m, sira] = /^rg:(\d{4})(\d\d)(\d\d)(?:M(\d+))?-(\d+)$/.exec(id)!;
  const tarih = `${yil}-${ay}-${gun}`;
  const mukerrer = m === undefined ? null : Number(m);
  const resmi_link = `https://www.resmigazete.gov.tr/eskiler/${yil}/${ay}/${id.slice(3)}.htm`;
  const kalem = RGKalemi.parse({ tip: "rg", kaynak: "resmi_gazete", kimlik: id, tarih, mukerrer, sira: Number(sira), baslik, url: resmi_link, bicim: "htm", resmi_link, tr_uri: rgUri(tarih, mukerrer, Number(sira)) });
  await yazBelge(sahteBaglam(), kalem, baslik, { tamlik: "kismi", vektorle: false });
}

/** Bir belgeyi, çağıranın verdiği bağlamla `belgeYaz` ile yazar (varsayılanlar: canlı kaynak, tam, vektörlenecek). */
export async function yazBelge(baglam: ArsivBaglami, kunye: Kunye | MevzuatKunye | RGKalemi, metin: string, ozel: Partial<BelgeYazGirdisi> = {}): Promise<BelgeYazSonucu> {
  return belgeYaz(baglam, { belge: await belge(kunye, metin), kaynak: kunye.kaynak, kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: ZAMAN, vektorle: true, ...ozel });
}
