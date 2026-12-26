// Korpus içe aktarma Workflow'u (Görev 8): src/arsiv/ice-aktarma/{parquet,korpus}.ts. Yerel D1 (`arsiv_soguk`, `arsiv_sicak` göçle kurulur) ve yerel R2 üzerinde; AĞ YOKTUR:
// Hugging Face `ab.hf` sahtesidir ve sentetik (bu dosyada elle yazılan, ZSTD'si ham bloklu) Parquet baytlarını Range yanıtlarıyla verir. Sıcak depo (`belgeYaz`) çoğu testte sahtedir; `aym_*`
// sıcak kopyasının gerçek `belgeYaz` ile (yerel D1) çalıştığını yalnız "gercek_belgeYaz" testleri sınar.
// `step` sahtesi Workflow anlamını taklit eder: `do` sonucu ada göre önbelleğe alır (yeniden oynatma), JSON'a gidip gelir; yeniden deneme YAPMAZ (hata doğrudan yayılır).

import { env } from "cloudflare:workers";
import type { WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { donemBasi, sonrakiDonemBasi } from "../../src/arsiv/kota";
import {
  HF_COMMIT,
  HF_DEPO,
  ICE_AKTARMA_DURUM_ADI,
  KORPUS_DOSYALARI,
  KUNYE_SATIRI,
  SICAK_HATA_KIMLIK_SINIRI,
  SICAK_ILERLEME_ONEKI,
  SICAK_PARTI_BELGE,
  SOGUK_BOYUT_ANAHTARI,
  KorpusIceAktarma,
  korpusAgacUrl,
  korpusDosyaUrl,
  korpusIceAktar,
  sonDurum,
} from "../../src/arsiv/ice-aktarma/korpus";
import { parquetSatirGruplari, pencereSatiri, satirGrubuOku } from "../../src/arsiv/ice-aktarma/parquet";
import { karakterSayisi, type belgeYaz } from "../../src/arsiv/sicak-depo";
import { DAIRE_NORMAL_SURUMU, daireNormal, sogukKunyeGetir, sogukMetinGetir } from "../../src/arsiv/soguk";
import { D1_DEPOLAMA_TAVANI_BAYT, KORPUS_YAZMA_TAVANI, type SogukKunye } from "../../src/arsiv/tipler";
import { KANUN_METNI, kanun, yazBelge } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const SICAK = env.ARSIV_SICAK;
const R2 = env.ARSIV_PAKET;

// --- Parquet yazıcı (testin kendi elinde; hyparquet'i yalnız OKUMADA kullanırız) --------------------------------------
// Thrift compact + Parquet v1 veri sayfası, PLAIN kodlama. Kodek: sıkıştırmasız (0) ya da ZSTD (6; tek ham blok = geçerli zstd çerçevesi).

const T_I32 = 5;
const T_I64 = 6;
const T_BIN = 8;
const T_LIST = 9;
const T_STRUCT = 12;

function varint(n: bigint): number[] {
  const o: number[] = [];
  let x = n;
  while (x >= 0x80n) {
    o.push(Number(x & 0x7fn) | 0x80);
    x >>= 7n;
  }
  o.push(Number(x));
  return o;
}
const zigzag = (n: number | bigint): bigint => {
  const b = BigInt(n);
  return b >= 0n ? b << 1n : (-b << 1n) - 1n;
};
type Alan = readonly [id: number, tur: number, govde: number[]];
const alanI32 = (id: number, n: number): Alan => [id, T_I32, varint(zigzag(n))];
const alanI64 = (id: number, n: number | bigint): Alan => [id, T_I64, varint(zigzag(n))];
const metinBayti = (s: string): number[] => {
  const b = Array.from(new TextEncoder().encode(s));
  return [...varint(BigInt(b.length)), ...b];
};
const alanMetin = (id: number, s: string): Alan => [id, T_BIN, metinBayti(s)];
function liste(elemTuru: number, ogeler: number[][]): number[] {
  const n = ogeler.length;
  return [...(n < 15 ? [(n << 4) | elemTuru] : [0xf0 | elemTuru, ...varint(BigInt(n))]), ...ogeler.flat()];
}
const alanListe = (id: number, elemTuru: number, ogeler: number[][]): Alan => [id, T_LIST, liste(elemTuru, ogeler)];
function yapi(alanlar: Alan[]): number[] {
  const o: number[] = [];
  let son = 0;
  for (const [id, tur, govde] of alanlar) {
    const d = id - son;
    if (d > 0 && d <= 15) o.push((d << 4) | tur);
    else o.push(tur, ...varint(zigzag(id)));
    o.push(...govde);
    son = id;
  }
  o.push(0);
  return o;
}
const alanYapi = (id: number, alanlar: Alan[]): Alan => [id, T_STRUCT, yapi(alanlar)];

type Hucre = string | number | bigint | null;
type Kolon = { ad: string; tur: "string" | "int32" | "int64"; opsiyonel?: boolean };
const PARQUET_TURU = { int32: 1, int64: 2, string: 6 } as const;

function birlestir(parcalar: Uint8Array[]): Uint8Array {
  const o = new Uint8Array(parcalar.reduce((t, p) => t + p.byteLength, 0));
  let yer = 0;
  for (const p of parcalar) {
    o.set(p, yer);
    yer += p.byteLength;
  }
  return o;
}

function sayfaGovdesi(kolon: Kolon, hucreler: Hucre[]): Uint8Array {
  const parcalar: Uint8Array[] = [];
  if (kolon.opsiyonel === true) {
    const kosu: number[] = [];
    for (let i = 0; i < hucreler.length; ) {
      const v = hucreler[i] === null ? 0 : 1;
      let j = i;
      while (j < hucreler.length && (hucreler[j] === null ? 0 : 1) === v) j++;
      kosu.push(...varint(BigInt((j - i) << 1)), v);
      i = j;
    }
    const uzunluk = new Uint8Array(4);
    new DataView(uzunluk.buffer).setUint32(0, kosu.length, true);
    parcalar.push(uzunluk, Uint8Array.from(kosu));
  }
  for (const h of hucreler) {
    if (h === null) {
      if (kolon.opsiyonel !== true) throw new Error(`zorunlu_sutun_bos:${kolon.ad}`);
      continue;
    }
    if (kolon.tur === "string") {
      const b = new TextEncoder().encode(String(h));
      const bas = new Uint8Array(4);
      new DataView(bas.buffer).setUint32(0, b.length, true);
      parcalar.push(bas, b);
    } else if (kolon.tur === "int32") {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setInt32(0, Number(h), true);
      parcalar.push(b);
    } else {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setBigInt64(0, BigInt(h), true);
      parcalar.push(b);
    }
  }
  return birlestir(parcalar);
}

/** Tek ham bloklu geçerli zstd çerçevesi (fzstd çözer). */
function zstdHam(veri: Uint8Array): Uint8Array {
  if (veri.length > 100_000) throw new Error("zstd_test_verisi_cok_buyuk");
  const o = new Uint8Array(12 + veri.length);
  o.set([0x28, 0xb5, 0x2f, 0xfd, 0xa0]); // sihirli sayı + çerçeve başlığı: tek parça, 4 baytlık içerik boyu
  new DataView(o.buffer).setUint32(5, veri.length, true);
  const blok = 1 | (veri.length << 3); // son blok, ham (tür 0)
  o[9] = blok & 0xff;
  o[10] = (blok >> 8) & 0xff;
  o[11] = (blok >> 16) & 0xff;
  o.set(veri, 12);
  return o;
}

type YazilanParquet = { bayt: Uint8Array; /** Her grubun sütun verisinin dosyadaki bayt aralığı [ilk, son). */ aralik: Array<[number, number]> };

/** `beyanSatir`: altbilginin grup başına bildirdiği satır sayısı (verilmezse gerçek sayı); veri yazmadan büyük bir grubu benzetir. */
function parquetYaz(kolonlar: Kolon[], gruplar: Hucre[][][], zstd = false, beyanSatir?: number): YazilanParquet {
  const parcalar: Uint8Array[] = [new TextEncoder().encode("PAR1")];
  let konum = 4;
  const rgler: number[][] = [];
  const aralik: Array<[number, number]> = [];
  let toplamSatir = 0;
  for (const satirlar of gruplar) {
    const baslangic = konum;
    const chunklar: number[][] = [];
    let ham = 0;
    let sik = 0;
    for (const [ki, kolon] of kolonlar.entries()) {
      const govde = sayfaGovdesi(kolon, satirlar.map((s) => s[ki] ?? null));
      const sikGovde = zstd ? zstdHam(govde) : govde;
      const baslik = Uint8Array.from(
        yapi([alanI32(1, 0), alanI32(2, govde.length), alanI32(3, sikGovde.length), alanYapi(5, [alanI32(1, satirlar.length), alanI32(2, 0), alanI32(3, 3), alanI32(4, 3)])]),
      );
      const ofset = konum;
      parcalar.push(baslik, sikGovde);
      konum += baslik.length + sikGovde.length;
      ham += baslik.length + govde.length;
      sik += baslik.length + sikGovde.length;
      const meta: Alan[] = [
        alanI32(1, PARQUET_TURU[kolon.tur]),
        alanListe(2, T_I32, [[0], [6]]),
        alanListe(3, T_BIN, [metinBayti(kolon.ad)]),
        alanI32(4, zstd ? 6 : 0),
        alanI64(5, satirlar.length),
        alanI64(6, baslik.length + govde.length),
        alanI64(7, baslik.length + sikGovde.length),
        alanI64(9, ofset),
      ];
      chunklar.push(yapi([alanI64(2, ofset), alanYapi(3, meta)]));
    }
    const satirSayisi = beyanSatir ?? satirlar.length;
    rgler.push(yapi([alanListe(1, T_STRUCT, chunklar), alanI64(2, ham), alanI64(3, satirSayisi), alanI64(6, sik)]));
    aralik.push([baslangic, konum]);
    toplamSatir += satirSayisi;
  }
  const sema = [
    yapi([alanMetin(4, "schema"), alanI32(5, kolonlar.length)]),
    ...kolonlar.map((k) => yapi([alanI32(1, PARQUET_TURU[k.tur]), alanI32(3, k.opsiyonel === true ? 1 : 0), alanMetin(4, k.ad), ...(k.tur === "string" ? [alanI32(6, 0)] : [])])),
  ];
  const altbilgi = Uint8Array.from(yapi([alanI32(1, 1), alanListe(2, T_STRUCT, sema), alanI64(3, toplamSatir), alanListe(4, T_STRUCT, rgler), alanMetin(6, "korpus-test")]));
  const uzunluk = new Uint8Array(4);
  new DataView(uzunluk.buffer).setUint32(0, altbilgi.length, true);
  parcalar.push(altbilgi, uzunluk, new TextEncoder().encode("PAR1"));
  return { bayt: birlestir(parcalar), aralik };
}

// --- sentetik korpus ------------------------------------------------------------------------------------------------

/** Gerçek korpusun sütun düzeni (okunmayanlar dahil: `id`, `year`, `month`). */
const KOLONLAR: Kolon[] = [
  { ad: "id", tur: "string" },
  { ad: "source", tur: "string" },
  { ad: "document_id", tur: "string" },
  { ad: "court", tur: "string", opsiyonel: true },
  { ad: "esas_no", tur: "string" },
  { ad: "karar_no", tur: "string", opsiyonel: true },
  { ad: "karar_tarihi", tur: "string", opsiyonel: true },
  { ad: "year", tur: "int32" },
  { ad: "month", tur: "int32" },
  { ad: "text_len", tur: "int64", opsiyonel: true },
  { ad: "masked_count", tur: "int64" },
  { ad: "text", tur: "string" },
];

type Satir = {
  source: string;
  document_id: string;
  court: string | null;
  esas_no: string;
  karar_no: string | null;
  karar_tarihi: string | null;
  masked_count: number;
  text: string;
  /** Verilmezse metnin kod noktası sayısı (Python `len`). */
  text_len?: number | null;
};

function satir(source: string, no: number, ozel: Partial<Satir> = {}): Satir {
  return {
    source,
    document_id: String(9000 + no),
    court: source === "aym_norm" ? null : source === "aym_bb" ? "Birinci Bölüm" : "3. Hukuk Dairesi",
    esas_no: `2023/${100 + no}`,
    karar_no: source === "aym_bb" ? null : `2024/${200 + no}`,
    karar_tarihi: "2024-03-15",
    masked_count: 0,
    text: `Karar ${no}: davacı vekili işçilik alacaklarının ödenmesini istemiştir. Şğüçöı İ ${"ş".repeat(no)}.`,
    ...ozel,
  };
}

function hucreler(s: Satir): Hucre[] {
  const len = s.text_len === undefined ? [...s.text].length : s.text_len;
  return [`${s.source}:${s.document_id}`, s.source, s.document_id, s.court, s.esas_no, s.karar_no, s.karar_tarihi, 2024, 3, len === null ? null : BigInt(len), BigInt(s.masked_count), s.text];
}

const yolu = (source: string, no = 0, adet = 1): string => `data/${source}/train-${String(no).padStart(5, "0")}-of-${String(adet).padStart(5, "0")}.parquet`;
const YARGITAY = yolu("yargitay", 0, 17);
const AYM_BB = yolu("aym_bb");
const AYM_NORM = yolu("aym_norm");

function dosya(gruplar: Satir[][], zstd = false): YazilanParquet {
  return parquetYaz(KOLONLAR, gruplar.map((g) => g.map(hucreler)), zstd);
}

/** Tekrarlanabilir sözde rastgele (sıkıştırılması zor) metin: paket sınırını geçmek için. */
function rastgeleMetin(tohum: number, uzunluk: number): string {
  let x = tohum >>> 0 || 1;
  const harf = "abcçdefgğhıijklmnoöprsştuüvyzABCDEFGHIKLMNOPRSTUVYZ ";
  let s = "";
  for (let i = 0; i < uzunluk; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    s += harf[(x >>> 16) % harf.length];
  }
  return s;
}

// --- sahte Hugging Face, adım, bağlam ---------------------------------------------------------------------------------

type HfIstegi = { url: string; aralik: [number, number] | undefined };

class SahteHf {
  readonly istekler: HfIstegi[] = [];
  /** Verilirse her istekte çağrılır; bir `Error` dönerse istek o hatayla düşer. */
  hata: ((i: HfIstegi) => Error | undefined) | undefined;
  /** Dizin listesi (`/api/datasets/…/tree/<commit>/data/<source>`) yanıtı; verilmezse 404. */
  agac: ((source: string) => Response | Promise<Response>) | undefined;
  constructor(readonly dosyalar: Map<string, Uint8Array>) {}

  readonly hf: ArsivBaglami["hf"] = async (url, aralik) => {
    const istek: HfIstegi = { url, aralik };
    this.istekler.push(istek);
    const hata = this.hata?.(istek);
    if (hata !== undefined) throw hata;
    const t = /^https:\/\/huggingface\.co\/api\/datasets\/mrfg\/turkish-court-decisions\/tree\/([0-9a-f]{40})\/data\/([a-z_]+)$/.exec(url);
    if (t !== null) return t[1] === HF_COMMIT && this.agac !== undefined ? await this.agac(t[2] as string) : new Response("yok", { status: 404 });
    const m = /^https:\/\/huggingface\.co\/datasets\/mrfg\/turkish-court-decisions\/resolve\/([0-9a-f]{40})\/(.+)$/.exec(url);
    const bayt = m !== null && m[1] === HF_COMMIT ? this.dosyalar.get(m[2] as string) : undefined;
    if (bayt === undefined) return new Response("yok", { status: 404 });
    if (aralik === undefined) throw new Error("test: aralıksız GET beklenmiyordu (korpus asla bütün indirilmez)");
    const [ilk, son] = aralik;
    const sonGercek = Math.min(son, bayt.byteLength - 1);
    return new Response(bayt.slice(ilk, sonGercek + 1), { status: 206, headers: { "content-range": `bytes ${ilk}-${sonGercek}/${bayt.byteLength}` } });
  };
}

function sahteHf(dosyalar: Record<string, YazilanParquet>): SahteHf {
  return new SahteHf(new Map(Object.entries(dosyalar).map(([yol, p]) => [yol, p.bayt])));
}

class SahteAdim {
  readonly adimlar: string[] = [];
  readonly uykular: Array<{ ad: string; tarih: Date }> = [];
  /** Uykuya girilirken çağrılır (testler o andaki durumu okur). */
  uykuda: ((tarih: Date) => Promise<void>) | undefined;
  /** Her `do` adımı bittikten sonra (adın kendisiyle) çağrılır. */
  sonra: ((ad: string) => Promise<void>) | undefined;
  readonly #onbellek = new Map<string, string>();
  constructor(private readonly saat: { simdi: Date }) {}

  readonly step = {
    do: async (ad: string, ...argumanlar: unknown[]): Promise<unknown> => {
      const geriCagri = argumanlar[argumanlar.length - 1] as (ctx: unknown) => Promise<unknown>;
      this.adimlar.push(ad);
      const var_ = this.#onbellek.get(ad);
      if (var_ !== undefined) return JSON.parse(var_) as unknown; // yeniden oynatma: adım çalışmaz
      const sonuc = await geriCagri({ attempt: 1 });
      this.#onbellek.set(ad, JSON.stringify(sonuc ?? null));
      await this.sonra?.(ad);
      return JSON.parse(JSON.stringify(sonuc ?? null)) as unknown;
    },
    sleep: async (): Promise<void> => {
      throw new Error("test: `sleep` beklenmiyordu (`sleepUntil` kullanılır)");
    },
    sleepUntil: async (ad: string, tarih: Date | number): Promise<void> => {
      const t = new Date(tarih);
      if (t.getTime() < this.saat.simdi.getTime()) throw new Error("You can't sleep until a time in the past"); // yerel motor gibi (uyanıp yeniden oynatılan uykuda da)
      this.uykular.push({ ad, tarih: t });
      await this.uykuda?.(t);
      this.saat.simdi = t; // uyanınca saat hedefe gelir
    },
  } as unknown as WorkflowStep;
}

type Ortam = {
  ab: ArsivBaglami;
  hf: SahteHf;
  saat: { simdi: Date };
  /** `ARSIV_PAKET.put` anahtarları (sırayla). */
  putlar: string[];
  /** `ARSIV_PAKET` çağrı sayıları (alt istek bütçesi testi). */
  r2: {
    get: number;
    head: number;
    put: number;
    /** Verilirse her `get`te çağrılır; bir `Error` dönerse okuma o hatayla düşer. */
    getHatasi: ((n: number) => Error | undefined) | undefined;
    /** Verilirse `put` bu hatayla düşer (`yazarak`: nesne ÖNCE gerçekten yazılır: yanıt kaybı benzetimi). R1 M-3. */
    putHatasi: { hata: Error; yazarak: boolean } | undefined;
    /** Verilirse her `put`ten ÖNCE çağrılır (eşzamanlı başka bir yazıcının nesneyi yazması benzetimi: koşullu `put` `null` döner). R1 M-3. */
    putOncesi: ((anahtar: string, deger: ArrayBuffer) => Promise<void>) | undefined;
  };
  adim: () => SahteAdim;
};

const SAAT0 = new Date("2027-01-20T12:00:00.000Z");

function ortam(dosyalar: Record<string, YazilanParquet>): Ortam {
  const hf = sahteHf(dosyalar);
  const saat = { simdi: new Date(SAAT0) };
  const putlar: string[] = [];
  const r2: Ortam["r2"] = { get: 0, head: 0, put: 0, getHatasi: undefined, putHatasi: undefined, putOncesi: undefined };
  const kova = {
    put: async (anahtar: string, deger: unknown, secenek?: R2PutOptions) => {
      putlar.push(anahtar);
      r2.put++;
      await r2.putOncesi?.(anahtar, deger as ArrayBuffer);
      if (r2.putHatasi !== undefined) {
        if (r2.putHatasi.yazarak) await R2.put(anahtar, deger as ArrayBuffer, secenek);
        throw r2.putHatasi.hata;
      }
      return await R2.put(anahtar, deger as ArrayBuffer, secenek);
    },
    head: (anahtar: string) => {
      r2.head++;
      return R2.head(anahtar);
    },
    get: async (anahtar: string, secenek?: R2GetOptions) => {
      r2.get++;
      const hata = r2.getHatasi?.(r2.get);
      if (hata !== undefined) throw hata;
      return await R2.get(anahtar, secenek as R2GetOptions);
    },
  };
  const yasak = (): never => {
    throw new Error("korpus içe aktarması bu dikişe dokunmamalı");
  };
  const ab = {
    env: { ARSIV_SOGUK: SOGUK, ARSIV_SICAK: SICAK, ARSIV_PAKET: kova },
    embed: yasak,
    vektor: { upsert: yasak, query: yasak, deleteByIds: yasak },
    hf: hf.hf,
    saat: () => new Date(saat.simdi),
  } as unknown as ArsivBaglami;
  return { ab, hf, saat, putlar, r2, adim: () => new SahteAdim(saat) };
}

type BelgeYazCagrisi = Parameters<typeof belgeYaz>[1];

/** Sahte `belgeYaz`: çağrıları kaydeder; `sonuclar` sırayla dönülür (bitince `yeni`). */
function sahteBelgeYaz(sonuclar: Array<Awaited<ReturnType<typeof belgeYaz>>> = []): { yaz: typeof belgeYaz; cagrilar: BelgeYazCagrisi[] } {
  const cagrilar: BelgeYazCagrisi[] = [];
  const yaz = vi.fn(async (_ab: ArsivBaglami, g: BelgeYazCagrisi) => {
    cagrilar.push(g);
    return sonuclar.shift() ?? { kimlik: g.belge.kunye !== null && "kimlik" in g.belge.kunye ? g.belge.kunye.kimlik : "", durum: "yeni" as const, parca: 1 };
  }) as unknown as typeof belgeYaz;
  return { yaz, cagrilar };
}

/** D1 çağrılarını sayan sarmalayıcı: her `first/run/all/raw` ve her `batch` BİR çağrıdır (Workers'ta her biri bir alt istek; `batch` deyim sayısından bağımsız tek istek). */
function sayanD1(db: D1Database, sayac: { n: number }): D1Database {
  const acilan = new WeakMap<object, D1PreparedStatement>();
  const sar = (st: D1PreparedStatement): D1PreparedStatement => {
    const vekil = {
      bind: (...d: unknown[]) => sar(st.bind(...d)),
      first: (...a: unknown[]) => {
        sayac.n++;
        return (st.first as (...x: unknown[]) => Promise<unknown>)(...a);
      },
      run: () => {
        sayac.n++;
        return st.run();
      },
      all: () => {
        sayac.n++;
        return st.all();
      },
      raw: (...a: unknown[]) => {
        sayac.n++;
        return (st.raw as (...x: unknown[]) => Promise<unknown>)(...a);
      },
    } as unknown as D1PreparedStatement;
    acilan.set(vekil, st);
    return vekil;
  };
  return {
    prepare: (sql: string) => sar(db.prepare(sql)),
    batch: (ifadeler: D1PreparedStatement[]) => {
      sayac.n++;
      return db.batch(ifadeler.map((x) => acilan.get(x) ?? x));
    },
  } as unknown as D1Database;
}

const corpusKimligi = (g: BelgeYazCagrisi): string => (JSON.parse(g.kaynak_veri ?? "{}") as { corpus_id: string }).corpus_id;

/** Sahte `belgeYaz`: her çağrıyı kaydeder; `karar(corpus_id, n)` bir `Error` dönerse çağrı o hatayla düşer, bir nesne dönerse sonucun üzerine yazılır (varsayılan `yeni`). */
function ozelBelgeYaz(karar: (id: string, n: number) => Partial<Awaited<ReturnType<typeof belgeYaz>>> | Error | undefined): { yaz: typeof belgeYaz; idler: string[] } {
  const idler: string[] = [];
  const yaz = vi.fn(async (_ab: ArsivBaglami, g: BelgeYazCagrisi) => {
    const id = corpusKimligi(g);
    idler.push(id);
    const s = karar(id, idler.length);
    if (s instanceof Error) throw s;
    return { kimlik: id, durum: "yeni" as const, parca: 1, ...s };
  }) as unknown as typeof belgeYaz;
  return { yaz, idler };
}

// --- D1/R2 yardımcıları --------------------------------------------------------------------------------------------------

afterEach(async () => {
  vi.restoreAllMocks();
  await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
  // `parca` önce: silme tetikleyicisi FTS girdilerini de siler (gerçek `belgeYaz` testleri belge/parça yazar).
  await SICAK.batch([SICAK.prepare("DELETE FROM parca"), SICAK.prepare("DELETE FROM belge"), SICAK.prepare("DELETE FROM kota"), SICAK.prepare("DELETE FROM is_durumu")]);
  for (;;) {
    const l = await R2.list({ prefix: "korpus/", limit: 500 });
    if (l.objects.length === 0) break;
    await R2.delete(l.objects.map((o) => o.key));
  }
});

const kunyeler = async (): Promise<SogukKunye[]> =>
  (await SOGUK.prepare("SELECT * FROM kunye ORDER BY corpus_id").all<SogukKunye & { daire_normal: string }>()).results;
const sayac = async (tablo: string): Promise<number> => (await SOGUK.prepare(`SELECT COUNT(*) AS n FROM ${tablo}`).first<{ n: number }>())?.n ?? -1;
const ilerleme = async (yol: string): Promise<{ satir_grubu: number; tamam: number; daire_normal_surumu: string | null; hf_commit: string } | null> =>
  await SOGUK.prepare("SELECT satir_grubu, tamam, daire_normal_surumu, hf_commit FROM ice_aktarma WHERE dosya = ?1").bind(yol).first();
async function durumu(): Promise<{ durum: string; [k: string]: unknown } | null> {
  const s = await SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ICE_AKTARMA_DURUM_ADI).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as { durum: string });
}
/** `aym_*` dosyasının kalıcı sıcak kopya kaydının TAMAMI (`is_durumu`): ilerleme + atlanan karar sayısı/kimlikleri. */
async function sicakKayit(yol: string): Promise<{ son: string | null; tamam: boolean; sicak_hata: number; sicak_hata_idler: string[] } | null> {
  const s = await SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(`${SICAK_ILERLEME_ONEKI}${yol}`).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as { son: string | null; tamam: boolean; sicak_hata: number; sicak_hata_idler: string[] });
}
/** Yalnız ilerleme alanları (`son`, `tamam`); atlanan karar alanları `sicakKayit`la sınanır. */
async function sicakIlerleme(yol: string): Promise<{ son: string | null; tamam: boolean } | null> {
  const k = await sicakKayit(yol);
  return k === null ? null : { son: k.son, tamam: k.tamam };
}
async function sayacDegeri(kalem: string): Promise<number | null> {
  return (await SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = ?1").bind(kalem).first<{ kullanilan: number }>())?.kullanilan ?? null;
}
async function sha256Hex(s: string): Promise<string> {
  const o = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(o, (b) => b.toString(16).padStart(2, "0")).join("");
}
const hepsiHucre = (n: number, source: string, ozel: (i: number) => Partial<Satir> = () => ({})): Satir[] => Array.from({ length: n }, (_, i) => satir(source, i + 1, ozel(i)));

// --- testler ------------------------------------------------------------------------------------------------------------

describe("korpus içe aktarma Workflow'u", () => {
  test("adim_kaldigi_yerden_surer", async () => {
    // 3 satır grubu (4 + 3 + 2 satır). İlk koşuda 2. grubun verisi düşer; yeniden çalıştırmada 1. grup HİÇ yeniden okunmaz/yazılmaz.
    const gruplar = [hepsiHucre(4, "yargitay"), hepsiHucre(3, "yargitay").map((s, i) => ({ ...s, document_id: String(9100 + i) })), hepsiHucre(2, "yargitay").map((s, i) => ({ ...s, document_id: String(9200 + i) }))];
    const parquet = dosya(gruplar);
    const o = ortam({ [YARGITAY]: parquet });
    const { yaz, cagrilar } = sahteBelgeYaz();
    const grup = (n: number): [number, number] => parquet.aralik[n] as [number, number];
    // Veri isteği: altbilgi (dosyanın SONUNA kadar) ve boyut yoklaması hariç, grubun bayt aralığıyla kesişen istek. (Küçük sentetik dosyada altbilgi isteği bütün dosyayı kapsar.)
    const kesisir = (i: HfIstegi, a: [number, number]): boolean => i.aralik !== undefined && i.aralik[1] < parquet.bayt.byteLength - 1 && i.aralik[0] < a[1] && i.aralik[1] >= a[0];

    // 1. koşu: 2. grubun veri aralığı istenince düşer.
    o.hf.hata = (i) => (kesisir(i, grup(1)) ? new Error("hf_agi_hatasi_sahte") : undefined);
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: yaz })).rejects.toThrow("hf_agi_hatasi_sahte");
    expect(await ilerleme(YARGITAY)).toMatchObject({ satir_grubu: 1, tamam: 0 });
    expect(await sayac("kunye")).toBe(4);
    expect((await durumu())?.durum).toBe("durdu:hata");
    const birinciGrupKunyeleri = await kunyeler();
    const birinciPutlar = [...o.putlar];
    expect(birinciPutlar.length).toBeGreaterThan(0);

    // 2. koşu (yeni örnek: adım önbelleği yok).
    o.hf.hata = undefined;
    o.hf.istekler.length = 0;
    o.putlar.length = 0;
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: yaz });

    expect(sonuc).toMatchObject({ dosya: 1, grup: 2, satir: 5, kunye: 5 });
    // 1. grubun bayt aralığına hiç dokunulmadı; yalnız 2. ve 3. gruplar ve altbilgi indirildi.
    expect(o.hf.istekler.filter((i) => kesisir(i, grup(0)))).toEqual([]);
    expect(o.hf.istekler.filter((i) => kesisir(i, grup(1))).length).toBeGreaterThan(0);
    expect(o.hf.istekler.filter((i) => kesisir(i, grup(2))).length).toBeGreaterThan(0);
    // 1. gruptan kalan paketler yeniden yazılmadı ve künyeleri aynen duruyor.
    expect(o.putlar.filter((k) => birinciPutlar.includes(k))).toEqual([]);
    const tum = await kunyeler();
    expect(tum).toHaveLength(9);
    for (const k of birinciGrupKunyeleri) expect(tum).toContainEqual(k);
    expect(await ilerleme(YARGITAY)).toMatchObject({ satir_grubu: 3, tamam: 1 });
    expect((await durumu())?.durum).toBe("tamam");
    expect(cagrilar).toEqual([]); // yargitay sıcağa gitmez

    // 3. koşu: bitmiş dosya için Hugging Face'e HİÇ gidilmez.
    o.hf.istekler.length = 0;
    o.putlar.length = 0;
    expect(await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: yaz })).toMatchObject({ dosya: 0, grup: 0, satir: 0 });
    expect(o.hf.istekler).toEqual([]);
    expect(o.putlar).toEqual([]);
    expect(await sayac("kunye")).toBe(9);
  });

  test("aym_sicaga_da_gider", async () => {
    const o = ortam({
      [AYM_BB]: dosya([hepsiHucre(2, "aym_bb")]),
      [AYM_NORM]: dosya([hepsiHucre(2, "aym_norm")]),
      [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]),
    });
    const { yaz, cagrilar } = sahteBelgeYaz();
    // Önce yalnız yargıtay (soğuk): künye tablosunda aym_*'tan SONRA gelen kaynağın satırları bulunur; sıcak kopyanın anahtar sayfalaması bunlara taşmamalıdır.
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: yaz });
    expect(cagrilar).toEqual([]);
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY, AYM_NORM, AYM_BB] }, { belgeYaz: yaz });

    // Yalnız aym_* sıcağa gider (4 karar); yargıtay hiç gitmez.
    expect(cagrilar).toHaveLength(4);
    const idler = cagrilar.map((c) => (JSON.parse(c.kaynak_veri ?? "{}") as { corpus_id: string }).corpus_id).sort();
    expect(idler).toEqual(["aym_bb:9001", "aym_bb:9002", "aym_norm:9001", "aym_norm:9002"]);
    expect(idler.some((i) => i.startsWith("yargitay:"))).toBe(false);
    for (const c of cagrilar) {
      // `vektorle: true`: belge İLK yazımda `vektor_bekliyor` olur (özdeş belgeyi yeniden yazan `belgeYaz` eski bayrağı korur).
      expect(c).toMatchObject({ kaynak: "korpus", kaynak_kolu: "arsiv_soguk", tamlik: "tam", vektorle: true });
      expect(c.belge.kunye).toMatchObject({ tip: "karar", kaynak: "korpus" });
    }
    // Sıcağa giden metin ve özet, soğuk künyedekiyle aynıdır.
    const k = (await sogukKunyeGetir(o.ab, "aym_bb:9001")) as SogukKunye;
    const c = cagrilar.find((x) => x.belge.kunye !== null && "kimlik" in x.belge.kunye && x.belge.kunye.kimlik === "korpus:aym_bb:9001") as BelgeYazCagrisi;
    expect(c.belge.metin).toBe(await sogukMetinGetir(o.ab, k));
    expect(c.belge.ham_sha256).toBe(k.raw_sha256);

    // Soğuk künye aym_* için de yazılır; `aym_norm`da `court` null: `daire` ve `daire_normal` boş dizge.
    expect(await sayac("kunye")).toBe(7);
    const norm = (await kunyeler()).find((x) => x.corpus_id === "aym_norm:9001") as SogukKunye & { daire_normal: string };
    expect(norm).toMatchObject({ source: "aym_norm", daire: "", daire_normal: "" });
    const bb = (await kunyeler()).find((x) => x.corpus_id === "aym_bb:9001") as SogukKunye & { daire_normal: string };
    expect(bb).toMatchObject({ daire: "Birinci Bölüm", daire_normal: "birinci-bolum", karar_no: null });
  });

  test("aym_sicak_kopya_kota_durmasi_kaldigi_partiden_surer", async () => {
    // `belgeYaz` aylık D1 kotası yüzünden `kota` dönerse sıcak kopya bir sonraki dönem başına kadar UYUR ve KALICI ilerlemeden sürer: biten kararlar yeniden gönderilmez,
    // soğuk gruplara ve Hugging Face'e dönülmez. `sicak_tavan` beklemekle çözülmez: içe aktarma durur.
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(7, "aym_bb")]) });
    const a = o.adim();
    const { yaz, idler } = ozelBelgeYaz((_id, n) => (n === 4 ? { durum: "kota", parca: 0, uyari: "d1_yazma_kotasi" } : undefined));
    let hfSoguktanSonra = -1;
    let sonGrupAdimlari = 0;
    a.sonra = async (ad) => {
      if (!ad.startsWith("grup:")) return;
      hfSoguktanSonra = o.hf.istekler.length;
      sonGrupAdimlari++;
    };
    let uykudakiIlerleme: unknown = null;
    let uykudakiHf = -1;
    a.uykuda = async () => {
      uykudakiIlerleme = await sicakIlerleme(AYM_BB);
      uykudakiHf = o.hf.istekler.length;
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }, { belgeYaz: yaz });

    expect(a.uykular).toHaveLength(1);
    expect(a.uykular[0]?.tarih.toISOString()).toBe(sonrakiDonemBasi("d1_yazilan_satir", SAAT0).toISOString());
    // Uyurken: ilk 3 karar işlenmiş ve ilerleme 3. kararda (durdurulan 4. karar HENÜZ yazılmadı).
    expect(uykudakiIlerleme).toEqual({ son: "aym_bb:9003", tamam: false });
    // Sonra: yalnız durdurulan karar (9004) yeniden denendi; 9001–9003 yeniden gönderilmedi.
    expect(idler).toEqual(["aym_bb:9001", "aym_bb:9002", "aym_bb:9003", "aym_bb:9004", "aym_bb:9004", "aym_bb:9005", "aym_bb:9006", "aym_bb:9007"]);
    // Soğuk grup bir kez koştu; sıcak kopya boyunca (uykudan önce de sonra da) Hugging Face'e hiç gidilmedi.
    expect(sonGrupAdimlari).toBe(1);
    expect(uykudakiHf).toBe(hfSoguktanSonra);
    expect(o.hf.istekler.length).toBe(hfSoguktanSonra);
    expect(a.adimlar.filter((x) => x.startsWith("sicak:"))).toEqual([`sicak:${AYM_BB}:0`, `sicak:${AYM_BB}:1`]);
    expect(sonuc).toMatchObject({ dosya: 1, grup: 1, sicak: 7, sicak_atlandi: 0, sicak_hata: 0, sicak_parti: 2, bekleme: 1 });
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: "aym_bb:9007", tamam: true });
    expect(await sayac("kunye")).toBe(7);
    expect((await durumu())?.durum).toBe("tamam");

    // `sicak_tavan`: bekleme yok, `durdu:sicak_tavan`; soğuk dosya bitmiş kalır, sıcak ilerleme korunur.
    await SICAK.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(`${SICAK_ILERLEME_ONEKI}${AYM_BB}`).run();
    const tavan = ozelBelgeYaz((_id, n) => (n === 3 ? { durum: "kota", parca: 0, uyari: "sicak_tavan" } : undefined));
    const b = o.adim();
    await expect(korpusIceAktar(o.ab, b.step, { dosyalar: [AYM_BB] }, { belgeYaz: tavan.yaz })).rejects.toBeInstanceOf(NonRetryableError);
    expect(b.uykular).toEqual([]);
    expect((await durumu())?.durum).toBe("durdu:sicak_tavan");
    expect(await ilerleme(AYM_BB)).toMatchObject({ satir_grubu: 1, tamam: 1 });
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: "aym_bb:9002", tamam: false });
  });

  test("sicak_hata_orani_son_durumu_belirler_ve_atlananlar_yazilir", async () => {
    // Birim: oran EŞİĞİ %1'dir ve yalnızca AŞILDIĞINDA uyarılı olur (integer karşılaştırma).
    expect(sonDurum({ sicak: 0, sicak_atlandi: 0, sicak_hata: 0 })).toBe("tamam");
    expect(sonDurum({ sicak: 99, sicak_atlandi: 0, sicak_hata: 1 })).toBe("tamam"); // tam %1
    expect(sonDurum({ sicak: 49, sicak_atlandi: 49, sicak_hata: 2 })).toBe("tamam_uyarili"); // %2
    expect(sonDurum({ sicak: 0, sicak_atlandi: 0, sicak_hata: 1 })).toBe("tamam_uyarili"); // %100
    expect(sonDurum({ sicak: 0, sicak_atlandi: 100, sicak_hata: 0 })).toBe("tamam");

    // Uçtan uca: 100 AYM kararı; sıcağa alınamayan 1 → "tamam", 2 → "tamam_uyarili". Atlanan satır sayıları ve sıcak sayıları son satırda durur.
    const satirlar = [...hepsiHucre(100, "aym_bb"), satir("aym_bb", 500, { document_id: "" }), satir("danistay", 501)];
    for (const [hata, beklenen] of [
      [1, "tamam"],
      [2, "tamam_uyarili"],
    ] as const) {
      const o = ortam({ [AYM_BB]: dosya([satirlar]) });
      const { yaz } = ozelBelgeYaz((id) => (["aym_bb:9001", "aym_bb:9002"].slice(0, hata).includes(id) ? new RangeError("belge_gecersiz_sahte") : undefined));
      const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: yaz });
      expect(sonuc, `hata=${hata}`).toMatchObject({ satir: 102, kunye: 100, sicak: 100 - hata, sicak_hata: hata, atlanan: { kimliksiz: 1, kaynak_uyumsuz: 1 } });
      expect(await durumu(), `hata=${hata}`).toMatchObject({
        durum: beklenen,
        dosya: 1,
        grup: 1,
        satir: 102,
        kunye: 100,
        atlanan_kimliksiz: 1,
        atlanan_kaynak_uyumsuz: 1,
        atlanan_metinsiz: 0,
        atlanan_cok_buyuk: 0,
        sicak: 100 - hata,
        sicak_atlandi: 0,
        sicak_hata: hata,
      });
      await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
      await SICAK.prepare("DELETE FROM is_durumu").run();
    }
  });

  test("sicak_kopya_bozuk_paket_ve_ozet_uyusmazligi_sicak_hata_sayilir", async () => {
    // Soğuk katman bozulduysa (eksik paket, özeti uymayan künye) o karar sıcağa alınmaz, SAYILIR ve günlüğe yalnız kimlik yazılır; diğer kararlar sürer.
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(4, "aym_bb")]) });
    const bagi = ozelBelgeYaz(() => undefined);
    // 1. koşu: soğuk grup yazılır, sıcak kopya hemen bozuk künye ile karşılaşsın diye soğuk bittikten sonra bozulur.
    const a = o.adim();
    a.sonra = async (ad) => {
      if (!ad.startsWith("grup:")) return;
      const [k1, k2] = (await kunyeler()).slice(0, 2) as [SogukKunye, SogukKunye];
      await SOGUK.prepare("UPDATE kunye SET raw_sha256 = ?2 WHERE corpus_id = ?1").bind(k1.corpus_id, "0".repeat(64)).run(); // özet uyuşmuyor
      await SOGUK.prepare("UPDATE kunye SET paket = ?2 WHERE corpus_id = ?1").bind(k2.corpus_id, "korpus/yok/olmayan.gz").run(); // paket yok
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }, { belgeYaz: bagi.yaz });
    expect(sonuc).toMatchObject({ sicak: 2, sicak_hata: 2 });
    expect(bagi.idler).toEqual(["aym_bb:9003", "aym_bb:9004"]);
    expect((await durumu())?.durum).toBe("tamam_uyarili"); // %50
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: "aym_bb:9004", tamam: true });
  });

  test("sicak_kopya_gecici_r2_hatasi_adimi_dusurur_sicak_hata_sayilmaz", async () => {
    // Geçici R2 hatası (bağlantı) belirleyici değildir: karar atlanıp `sicak_hata` SAYILMAZ; adım düşer ve (Workflow) yeniden denenir. Yeni örnekte parti ilerlemeden yeniden işlenir.
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(4, "aym_bb")]) });
    o.r2.getHatasi = (n) => (n === 3 ? new Error("r2_gecici_sahte") : undefined);
    const bir = ozelBelgeYaz(() => undefined);
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: bir.yaz })).rejects.toMatchObject({ sebep: "baglanti_kesildi" });
    expect(bir.idler).toEqual(["aym_bb:9001", "aym_bb:9002"]); // 3. kararın metni alınamadı: ne belgeYaz'a gitti ne atlandı
    expect((await durumu())?.durum).toBe("durdu:hata");
    expect(await sicakIlerleme(AYM_BB)).toBeNull(); // parti bitmedi: ilerleme yazılmadı

    o.r2.getHatasi = undefined;
    const iki = ozelBelgeYaz(() => undefined);
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: iki.yaz });
    expect(iki.idler).toEqual(["aym_bb:9001", "aym_bb:9002", "aym_bb:9003", "aym_bb:9004"]);
    expect(sonuc).toMatchObject({ sicak: 4, sicak_hata: 0 });
    expect((await durumu())?.durum).toBe("tamam");
  });

  test("aym_sicak_kopya_partisi_500_ile_sinirli_ilerleme_orneklerarasi_kalici", async () => {
    // 1.100 karar = 500 + 500 + 100: her adım en çok `SICAK_PARTI_BELGE` karar işler (alt istek tavanı). Anahtar sayfalaması `corpus_id` SIRASIYLA (metin sırası: "…:10000" < "…:9001") gider.
    expect(SICAK_PARTI_BELGE).toBe(500);
    const N = 2 * SICAK_PARTI_BELGE + 100;
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(N, "aym_bb")]) });
    const beklenen = Array.from({ length: N }, (_, i) => `aym_bb:${9001 + i}`).sort();
    expect(beklenen.slice(0, 2)).toEqual(["aym_bb:10000", "aym_bb:10001"]); // sıra sayısal değil metindir ("1…" < "9…")

    // 1. örnek: 700. karar D1 hatasıyla düşer (adım 0 = 500 karar tamam, adım 1 yarım).
    const a = o.adim();
    const bir = ozelBelgeYaz((_id, n) => (n === 700 ? new Error("d1_hatasi_sahte") : undefined));
    const birOncekiSayi: number[] = [];
    a.sonra = async (ad) => {
      if (ad.startsWith("sicak:")) birOncekiSayi.push(bir.idler.length);
    };
    await expect(korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }, { belgeYaz: bir.yaz })).rejects.toThrow("d1_hatasi_sahte");
    expect(birOncekiSayi).toEqual([500]); // yalnız 1. adım bitti
    expect(bir.idler).toHaveLength(700);
    expect(bir.idler.slice(0, 699)).toEqual(beklenen.slice(0, 699));
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: beklenen[499], tamam: false });
    expect((await durumu())?.durum).toBe("durdu:hata");

    // 2. örnek (adım önbelleği YOK; yalnız D1'deki kalıcı ilerleme): 501. karardan sürer, soğuk dosya ve Hugging Face'e dönülmez.
    o.hf.istekler.length = 0;
    o.putlar.length = 0;
    const b = o.adim();
    const iki = ozelBelgeYaz(() => undefined);
    const adimBoyutlari: number[] = [];
    let onceki = 0;
    b.sonra = async (ad) => {
      if (!ad.startsWith("sicak:")) return;
      adimBoyutlari.push(iki.idler.length - onceki);
      onceki = iki.idler.length;
    };
    const sonuc = await korpusIceAktar(o.ab, b.step, { dosyalar: [AYM_BB] }, { belgeYaz: iki.yaz });
    expect(iki.idler).toEqual(beklenen.slice(500)); // eksiksiz, yinelenmeden, sırayla
    expect(adimBoyutlari).toEqual([500, 100]);
    expect(Math.max(...adimBoyutlari)).toBeLessThanOrEqual(SICAK_PARTI_BELGE);
    expect(o.hf.istekler).toEqual([]);
    expect(o.putlar).toEqual([]);
    expect(sonuc).toMatchObject({ dosya: 0, grup: 0, satir: 0, sicak: 600, sicak_parti: 2 });
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: beklenen[N - 1], tamam: true });
    expect(await sayac("kunye")).toBe(N);
    expect((await durumu())?.durum).toBe("tamam");

    // 3. örnek: bitmiş sıcak kopya için belgeYaz'a HİÇ gidilmez.
    const uc = ozelBelgeYaz(() => undefined);
    expect(await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: uc.yaz })).toMatchObject({ sicak: 0, sicak_parti: 1 });
    expect(uc.idler).toEqual([]);
  }, 60_000);

  test("sicak_atlanan_kararlar_dosya_kaydina_sayi_ve_ilk_20_kimlik_olarak_yazilir", async () => {
    // m1: sıcağa alınamayan kararlar yalnız günlükte kalmaz; `korpus_sicak:<dosya>` satırı dosya başına SAYIYI ve ilk 20 kimliği taşır (kimlikler herkese açık karar kimlikleridir).
    expect(SICAK_HATA_KIMLIK_SINIRI).toBe(20);
    const N = SICAK_PARTI_BELGE + 20;
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(N, "aym_bb")]) });
    const ilk25 = Array.from({ length: 25 }, (_, i) => `aym_bb:${9001 + i}`); // 1. adım (500 karar): 25 atlanan
    const ikinci = ["aym_bb:9510", "aym_bb:9511"]; // 2. adım (20 karar): 2 atlanan
    const { yaz } = ozelBelgeYaz((id) => (ilk25.includes(id) || ikinci.includes(id) ? new RangeError("belge_gecersiz_sahte") : undefined));
    const a = o.adim();
    const adimSonrasi: Array<Awaited<ReturnType<typeof sicakKayit>>> = [];
    a.sonra = async (ad) => {
      if (ad.startsWith("sicak:")) adimSonrasi.push(await sicakKayit(AYM_BB));
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }, { belgeYaz: yaz });
    expect(sonuc).toMatchObject({ sicak: N - 27, sicak_hata: 27, sicak_parti: 2 });

    // 1. adımdan sonra: 25 atlanan, ama yalnız İLK 20 kimlik saklanır (sayı eksiksizdir).
    expect(adimSonrasi[0]).toEqual({ son: "aym_bb:9500", tamam: false, sicak_hata: 25, sicak_hata_idler: ilk25.slice(0, 20) });
    // 2. adım (son): önceki kayıttan sürer, sayı TOPLANIR (27), kimlik listesi dolu olduğundan değişmez.
    expect(adimSonrasi[1]).toEqual({ son: "aym_bb:9520", tamam: true, sicak_hata: 27, sicak_hata_idler: ilk25.slice(0, 20) });
    expect(await sicakKayit(AYM_BB)).toEqual(adimSonrasi[1]);
    expect(await sicakIlerleme(AYM_BB)).toEqual({ son: "aym_bb:9520", tamam: true });

    // Hiç atlanan yoksa alanlar yine de yazılır (0 / boş): kayıt şeması dosya başına sabittir.
    await SICAK.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(`${SICAK_ILERLEME_ONEKI}${AYM_BB}`).run();
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(await sicakKayit(AYM_BB)).toEqual({ son: "aym_bb:9520", tamam: true, sicak_hata: 0, sicak_hata_idler: [] });
  }, 60_000);

  test("sicak_atlanan_kayit_orneklerarasi_birikir_ve_yeniden_denemede_cift_sayilmaz", async () => {
    // Atlanan sayısı ilerlemeyle AYNI satırda yazılır: düşen (yazılmamış) bir adımın atlananları kayda girmez, yeniden denenince bir kez sayılır; yeni örnek kayıttan sürer.
    const N = SICAK_PARTI_BELGE + 20;
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(N, "aym_bb")]) });
    // 1. örnek: 9003 atlanır (1. adım yazar); 2. adımda 9510 atlanır, sonra 9515 D1 hatasıyla düşer (2. adım HİÇ yazmaz).
    const bir = ozelBelgeYaz((id) => (id === "aym_bb:9003" || id === "aym_bb:9510" ? new RangeError("belge_gecersiz_sahte") : id === "aym_bb:9515" ? new Error("d1_gecici_sahte") : undefined));
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: bir.yaz })).rejects.toThrow("d1_gecici_sahte");
    expect(await sicakKayit(AYM_BB)).toEqual({ son: "aym_bb:9500", tamam: false, sicak_hata: 1, sicak_hata_idler: ["aym_bb:9003"] }); // 9510 SAYILMADI

    // 2. örnek (adım önbelleği yok): 9501'den sürer; 9510 yine atlanır ve BİR kez sayılır.
    const iki = ozelBelgeYaz((id) => (id === "aym_bb:9510" ? new RangeError("belge_gecersiz_sahte") : undefined));
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: iki.yaz });
    expect(sonuc).toMatchObject({ sicak: 19, sicak_hata: 1 }); // bu ÇALIŞTIRMANIN toplamı (2. adım: 20 karar, 1 atlanan)
    expect(await sicakKayit(AYM_BB)).toEqual({ son: "aym_bb:9520", tamam: true, sicak_hata: 2, sicak_hata_idler: ["aym_bb:9003", "aym_bb:9510"] }); // dosya toplamı
  }, 60_000);

  test("sicak_atlanan_kayit_kota_durmasinda_yazilir_eski_ve_bozuk_kayit", async () => {
    // Kota durmasında o ana kadar atlananlar da ilerlemeyle birlikte yazılır (uyurken okunur); sonra sürer ve çift sayılmaz.
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(7, "aym_bb")]) });
    const a = o.adim();
    const { yaz } = ozelBelgeYaz((id, n) => (id === "aym_bb:9002" ? new RangeError("belge_gecersiz_sahte") : n === 4 ? { durum: "kota", parca: 0, uyari: "d1_yazma_kotasi" } : undefined));
    let uykudaki: Awaited<ReturnType<typeof sicakKayit>> = null;
    a.uykuda = async () => {
      uykudaki = await sicakKayit(AYM_BB);
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }, { belgeYaz: yaz });
    expect(uykudaki).toEqual({ son: "aym_bb:9003", tamam: false, sicak_hata: 1, sicak_hata_idler: ["aym_bb:9002"] });
    expect(sonuc).toMatchObject({ sicak: 6, sicak_hata: 1 });
    expect(await sicakKayit(AYM_BB)).toEqual({ son: "aym_bb:9007", tamam: true, sicak_hata: 1, sicak_hata_idler: ["aym_bb:9002"] });

    // Eski biçimli kayıt (yalnız `son`/`tamam`, atlanan alanları YOK) 0 / boş sayılır: kayıt silinmeden yükseltilir.
    const ad = `${SICAK_ILERLEME_ONEKI}${AYM_BB}`;
    await SICAK.prepare("UPDATE is_durumu SET deger_json = ?2 WHERE ad = ?1").bind(ad, JSON.stringify({ son: "aym_bb:9004", tamam: false })).run();
    const { yaz: yaz2, idler } = ozelBelgeYaz((id) => (id === "aym_bb:9006" ? new RangeError("belge_gecersiz_sahte") : undefined));
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: yaz2 });
    expect(idler).toEqual(["aym_bb:9005", "aym_bb:9006", "aym_bb:9007"]);
    expect(await sicakKayit(AYM_BB)).toEqual({ son: "aym_bb:9007", tamam: true, sicak_hata: 1, sicak_hata_idler: ["aym_bb:9006"] });

    // Elle bozulmuş atlanan alanları (negatif sayı, dizgi olmayan kimlik) kalıcı hatadır: operatör karar verir.
    for (const bozuk of [{ sicak_hata: -1 }, { sicak_hata: "3" }, { sicak_hata_idler: [1] }, { sicak_hata_idler: "aym_bb:9001" }]) {
      await SICAK.prepare("UPDATE is_durumu SET deger_json = ?2 WHERE ad = ?1").bind(ad, JSON.stringify({ son: null, tamam: false, ...bozuk })).run();
      await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB] }, { belgeYaz: sahteBelgeYaz().yaz }), JSON.stringify(bozuk)).rejects.toThrow("korpus_sicak_ilerleme_gecersiz");
    }
  });

  test("aym_sicak_kopya_gercek_belgeYaz_vektor_bekliyor", async () => {
    // Üretimdeki `belgeYaz` (yerel D1; sahte DEĞİL): 3 AYM kararı `vektor_bekliyor` yazılır, hiçbiri sıcağa alınamayan sayılmaz.
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(2, "aym_bb")]), [AYM_NORM]: dosya([hepsiHucre(1, "aym_norm")]) });
    const a = o.adim();
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB, AYM_NORM] }); // bag verilmez: gerçek belgeYaz
    expect(sonuc).toMatchObject({ dosya: 2, grup: 2, kunye: 3, sicak: 3, sicak_atlandi: 0, sicak_hata: 0, sicak_parti: 2 });
    expect((await durumu())?.durum).toBe("tamam");

    const belgeler = (
      await SICAK.prepare("SELECT kimlik, kaynak, kaynak_kolu, tamlik, indeks_durumu, ham_sha256, kaynak_veri FROM belge ORDER BY kimlik").all<{
        kimlik: string;
        kaynak: string;
        kaynak_kolu: string;
        tamlik: string;
        indeks_durumu: string;
        ham_sha256: string;
        kaynak_veri: string;
      }>()
    ).results;
    expect(belgeler).toHaveLength(3);
    for (const b of belgeler) {
      expect(b).toMatchObject({ kaynak: "korpus", kaynak_kolu: "arsiv_soguk", tamlik: "tam", indeks_durumu: "vektor_bekliyor" });
      expect(JSON.parse(b.kaynak_veri)).toMatchObject({ korpus: HF_DEPO, hf_commit: HF_COMMIT });
    }
    // Her belgenin özeti soğuk künyedekiyle aynı; parçalar yazıldı.
    const kunyeOzetleri = (await kunyeler()).map((k) => k.raw_sha256).sort();
    expect(belgeler.map((b) => b.ham_sha256).sort()).toEqual(kunyeOzetleri);
    expect((await SICAK.prepare("SELECT COUNT(*) AS n FROM parca").first<{ n: number }>())?.n).toBeGreaterThanOrEqual(3);
    expect((await SICAK.prepare("SELECT COUNT(*) AS n FROM belge WHERE indeks_durumu <> 'vektor_bekliyor'").first<{ n: number }>())?.n).toBe(0);

    // İlerleme silinip yeniden çalıştırılırsa özdeş belgeler `atlandi` olur ve bayrak KORUNUR (yeniden yazım yok).
    await SICAK.prepare("DELETE FROM is_durumu WHERE ad LIKE ?1").bind(`${SICAK_ILERLEME_ONEKI}%`).run();
    const tekrar = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_BB, AYM_NORM] });
    expect(tekrar).toMatchObject({ sicak: 0, sicak_atlandi: 3, sicak_hata: 0 });
    expect((await SICAK.prepare("SELECT COUNT(*) AS n FROM belge WHERE indeks_durumu = 'vektor_bekliyor'").first<{ n: number }>())?.n).toBe(3);
  });

  test("aym_sicak_kopya_alt_istek_butcesi_gercek_belgeYaz", async () => {
    // Workers alt istek tavanı adım başına 10.000'dir ve D1/R2 çağrılarının her biri sayılır. Gerçek `belgeYaz` ile bir sıcak partinin karar başına maliyeti ölçülür; 500 kararlık parti
    // bu maliyetle tavanın altında kalmalıdır (`SICAK_PARTI_BELGE` yorumundaki ≈ 6 alt istek/karar varsayımının sınavı).
    const N = 20;
    const o = ortam({ [AYM_BB]: dosya([hepsiHucre(N, "aym_bb")]) });
    const d1 = { n: 0 };
    const env2 = o.ab.env as unknown as { ARSIV_SOGUK: D1Database; ARSIV_SICAK: D1Database };
    env2.ARSIV_SOGUK = sayanD1(SOGUK, d1);
    env2.ARSIV_SICAK = sayanD1(SICAK, d1);
    const a = o.adim();
    const kayit: Array<{ ad: string; d1: number; r2: number }> = [];
    a.sonra = async (ad) => {
      kayit.push({ ad, d1: d1.n, r2: o.r2.get + o.r2.head + o.r2.put });
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] });
    expect(sonuc).toMatchObject({ sicak: N, sicak_hata: 0 });
    const i = kayit.findIndex((x) => x.ad === `sicak:${AYM_BB}:0`);
    const once = kayit[i - 1] as (typeof kayit)[number];
    const adim = kayit[i] as (typeof kayit)[number];
    const altIstek = adim.d1 - once.d1 + (adim.r2 - once.r2);
    const kararBasina = altIstek / N;
    expect(kararBasina).toBeGreaterThan(1);
    expect(kararBasina).toBeLessThanOrEqual(7); // ölçülen ≈ 6,2 (1 R2 + 5 D1 + sabit ≈ 5 istek); 500 × 7 = 3.500 ≪ 10.000
    expect(Math.ceil(kararBasina) * SICAK_PARTI_BELGE).toBeLessThan(10_000);
  });

  test("d1_aylik_tavan_durdurur", async () => {
    // Aylık sayaç dolu: grup için 5 × 3 = 15 satır ayrılamaz → `beklemede:kota` yazılır, bir sonraki dönem başına kadar uyunur, sonra iş biter (iki aya bölme).
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    await SICAK.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)")
      .bind(donemBasi("d1_yazilan_satir", SAAT0), 45_000_000 - 4)
      .run();
    const a = o.adim();
    let uykudakiDurum: { durum: string; devam?: string; dosya?: string } | null = null;
    let uykudakiKunye = -1;
    a.uykuda = async () => {
      uykudakiDurum = (await durumu()) as typeof uykudakiDurum;
      uykudakiKunye = await sayac("kunye");
    };
    const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });

    const hedef = sonrakiDonemBasi("d1_yazilan_satir", SAAT0);
    expect(hedef.toISOString()).toBe("2027-02-18T00:00:00.000Z");
    expect(a.uykular).toEqual([{ ad: expect.stringContaining("bekle:") as string, tarih: hedef }]);
    expect(uykudakiDurum).toMatchObject({ durum: "beklemede:kota", devam: hedef.toISOString(), dosya: YARGITAY });
    expect(uykudakiKunye).toBe(0); // beklerken hiçbir şey yazılmadı
    expect(sonuc).toMatchObject({ dosya: 1, grup: 1, satir: 3, kunye: 3, bekleme: 1 });
    // Yeni dönemde sayaç sıfırlandı ve yalnız bu grubun 15 satırı sayıldı.
    expect(await sayacDegeri("d1_yazilan_satir")).toBe(15);
    expect(await sayac("kunye")).toBe(3);
    expect((await durumu())?.durum).toBe("tamam");
  });

  test("gercek_yazim_ayrilani_asarsa_fark_tavana_bakilmadan_sayaca_eklenir", async () => {
    // D1'in bildirdiği `rows_written` ayrılan tahmini (5 × satır) aşarsa yazım ZATEN olmuştur: fark `kotaEkle` ile sayılır, tavana bakılmaz ve reddedilmez (`kotaAyir` olsaydı sayaç tavanın
    // hemen altındayken fark reddedilir, fazla yazım eksik sayılırdı). Sayaç tavanı aşar; sonraki ayırmalar dönem sonuna dek reddedilir.
    const tavan = KORPUS_YAZMA_TAVANI;
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    const env2 = o.ab.env as unknown as { ARSIV_SOGUK: D1Database };
    // Her künye ifadesi 1 satır FAZLA yazmış gibi bildirilir (3 künye → fark 3); veri yazımı gerçektir.
    env2.ARSIV_SOGUK = {
      prepare: (sql: string) => SOGUK.prepare(sql),
      batch: async (ifadeler: D1PreparedStatement[]) =>
        (await SOGUK.batch(ifadeler)).map((r) => ({ ...r, meta: { ...r.meta, rows_written: (r.meta.rows_written ?? 0) + 1 } })),
    } as unknown as D1Database;
    // Ayırma (15) sonrası sayaç tavanın 1 altında kalır: fark (3) tavanı AŞAR.
    await SICAK.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)")
      .bind(donemBasi("d1_yazilan_satir", SAAT0), tavan - 16)
      .run();
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(sonuc).toMatchObject({ kunye: 3, d1_satir: KUNYE_SATIRI * 3 + 3, bekleme: 0 });
    expect(await sayac("kunye")).toBe(3);
    expect(await sayacDegeri("d1_yazilan_satir")).toBe(tavan - 16 + 15 + 3); // ayrılan 15 + fark 3: tavanın 2 ÜSTÜNDE
    expect(await sayacDegeri("d1_yazilan_satir")).toBeGreaterThan(tavan);
    expect((await durumu())?.durum).toBe("tamam");
  });

  // Aylık D1 yazma sayacı kapıyla ORTAKTIR. Toplu yükleme onu 45 milyona dek doldurur ve uyur; 47 milyona dek kalan pay kapının (okunan karar ve kanunun arşive yazılması) ve mevzuat tohumunundur.
  describe("aylık D1 yazma hakkı: toplu yükleme alt tavanda durur", () => {
    const DONEM2 = new Date("2027-02-18T00:00:00.000Z");
    const DONEM3 = new Date("2027-03-18T00:00:00.000Z");
    const sayacKur = (kullanilan: number, an: Date = SAAT0): Promise<unknown> =>
      SICAK.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", an), kullanilan).run();
    const belgeSayisi = async (): Promise<number> => (await SICAK.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())?.n ?? -1;

    test.each([
      [45_000_000, "yeni"],
      [47_000_000, "kota"],
    ])("sayac_%d_iken_toplu_yukleme_ayiramaz_kapinin_yazimi: %s", async (dolu, kapi) => {
      const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
      await sayacKur(dolu);
      const a = o.adim();
      const uykuda: unknown[] = [];
      a.uykuda = async () => {
        const once = { sayac: await sayacDegeri("d1_yazilan_satir"), kunye: await sayac("kunye") };
        uykuda.push({ ...once, kapi: (await yazBelge(o.ab, kanun(), KANUN_METNI)).durum }); // kapı aynı sayaçla, tavan vermeden yazar
      };
      const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] });
      expect(a.uykular).toEqual([{ ad: `bekle:${YARGITAY}:0:0`, tarih: DONEM2 }]);
      expect(uykuda).toEqual([{ sayac: dolu, kunye: 0, kapi }]);
      expect(sonuc).toMatchObject({ kunye: 3, bekleme: 1 }); // yeni dönemde biter
    });

    test("aym_sicak_kopyasi_da_toplu_yuklemedir_alt_tavanda_uyur_gercek_belgeYaz", async () => {
      // Sıcak kopya kapının yazma yolundan (`belgeYaz`) geçer; yine de kapının payını harcamaz.
      const o = ortam({ [AYM_BB]: dosya([hepsiHucre(3, "aym_bb")]) });
      const a = o.adim();
      a.sonra = async (ad) => {
        if (ad.startsWith("grup:")) await sayacKur(45_000_000); // soğuk grup yazıldı; sıcak kopya alt tavanda başlar
      };
      const uykuda: unknown[] = [];
      a.uykuda = async () => {
        const once = { sayac: await sayacDegeri("d1_yazilan_satir"), belge: await belgeSayisi() };
        uykuda.push({ ...once, kapi: (await yazBelge(o.ab, kanun(), KANUN_METNI)).durum });
      };
      const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [AYM_BB] }); // bag verilmez: gerçek belgeYaz
      expect(a.uykular).toEqual([{ ad: `bekle:sicak:${AYM_BB}:0`, tarih: DONEM2 }]);
      expect(uykuda).toEqual([{ sayac: 45_000_000, belge: 0, kapi: "yeni" }]);
      expect(sonuc).toMatchObject({ sicak: 3, sicak_hata: 0, bekleme: 1 });
    });

    test("alt_tavana_hic_sigmayan_grup_uyumaz_kalici_hata_verir", async () => {
      // 9.000.001 × 5 = 45.000.005 satır: üst tavana sığar, alt tavana hiçbir dönemde sığmaz. Denetim üst tavana baksaydı iş akışı her ay yeniden uyurdu.
      const o = ortam({ [YARGITAY]: parquetYaz(KOLONLAR, [hepsiHucre(1, "yargitay").map(hucreler)], false, 9_000_001) });
      const a = o.adim();
      a.uykuda = async () => {
        throw new Error("test: uyumamalıydı");
      };
      await expect(korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] })).rejects.toThrow("grup_aylik_tavandan_buyuk");
      expect(await sayacDegeri("d1_yazilan_satir")).toBeNull(); // hiçbir şey ayrılmadı
    });

    test("uyuyan_ornek_uyaninca_biten_adimlari_yinelemez_yeni_donemde_alt_tavanla_surer", async () => {
      // Uyanan örnekte gövde baştan oynatılır; biten adımlar ADLARIYLA önbellekten döner. Adlar düz yazıldı: biri değişirse canlıda uyuyan örnek biten işi yeniden yapar.
      const ikinciGrup = hepsiHucre(3, "yargitay").map((s, i) => ({ ...s, document_id: String(9100 + i) }));
      const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay"), ikinciGrup]) });
      await sayacKur(45_000_000 - 14); // grup 15 satır ister
      const a = o.adim();
      const kosan: string[] = [];
      a.sonra = async (ad) => {
        kosan.push(ad);
      };
      // Uyku sözü hiç dönmez: örnek uykuda kalır, ilk koşu burada durur.
      await new Promise<void>((uyudu, dustu) => {
        a.uykuda = () => {
          uyudu();
          return new Promise<void>(() => {});
        };
        korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] }).then(() => dustu(new Error("test: uyumalıydı")), dustu);
      });
      const uyumadanOnce = ["agac:yargitay", `altbilgi:${YARGITAY}`, `kota:${YARGITAY}:0:0`, `bekle-durum:${YARGITAY}:0:0`];
      expect(kosan).toEqual(uyumadanOnce);

      // Yeni dönem (örnek uyku anından 3 sn sonra uyanır): kapı da yazmış, toplu yüklemeye tam bir grupluk (15 satır) yer kalmış. İlk grup sığar, ikincisi bir dönem daha bekler.
      a.uykuda = undefined;
      o.saat.simdi = new Date(DONEM2.getTime() + 3_000);
      await sayacKur(45_000_000 - 15, DONEM2);
      const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] });
      expect(kosan).toEqual([
        ...uyumadanOnce,
        `kota:${YARGITAY}:0:1`,
        `grup:${YARGITAY}:0:1`,
        `kota:${YARGITAY}:1:0`,
        `bekle-durum:${YARGITAY}:1:0`,
        `kota:${YARGITAY}:1:1`,
        `grup:${YARGITAY}:1:1`,
        "durum:tamam",
      ]);
      expect(a.uykular.at(-1)).toEqual({ ad: `bekle:${YARGITAY}:1:0`, tarih: DONEM3 });
      expect(sonuc).toMatchObject({ grup: 2, kunye: 6, bekleme: 2 });
    });

    test("uyku_ani_gecmisse_uyumadan_surer", async () => {
      // Kota dönem sınırından hemen önce dolar, durum yazımı sınırdan sonra biter: `sleepUntil` geçmiş anı reddeder, beklenecek bir şey de kalmamıştır.
      const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
      o.saat.simdi = new Date(DONEM2.getTime() - 100);
      await sayacKur(45_000_000);
      const a = o.adim();
      a.sonra = async (ad) => {
        if (ad.startsWith("bekle-durum:")) o.saat.simdi = new Date(DONEM2.getTime() + 100);
      };
      const sonuc = await korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] });
      expect(a.uykular).toEqual([]);
      expect(sonuc).toMatchObject({ kunye: 3, bekleme: 1 });
      expect((await durumu())?.durum).toBe("tamam");
    });

    test("uyku_ani_gelmeden_dusen_uyku_hatasi_yukselir", async () => {
      const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
      await sayacKur(45_000_000);
      const a = o.adim();
      a.uykuda = vi.fn<(tarih: Date) => Promise<void>>().mockRejectedValueOnce(new Error("motor_hatasi_sahte")); // bir kez: hatayı yutan kod döngüye girmez, iş biter ve test düşer
      await expect(korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] })).rejects.toThrow("motor_hatasi_sahte");
      expect((await durumu())?.durum).toBe("durdu:hata");
      expect(await sayac("kunye")).toBe(0);
    });
  });

  test("soguk_boyut_sicaga_yazilir", async () => {
    // `is_durumu` arsiv_sicak göçlerindedir (arsiv_soguk'ta YOKTUR): ad (birincil anahtar), deger_json, guncelleme.
    const sutunlar = (await SICAK.prepare("PRAGMA table_info(is_durumu)").all<{ name: string; pk: number }>()).results;
    expect(sutunlar.map((c) => c.name)).toEqual(["ad", "deger_json", "guncelleme"]);
    expect(sutunlar.find((c) => c.name === "ad")?.pk).toBe(1);
    expect((await SOGUK.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'is_durumu'").all()).results).toEqual([]);

    expect(SOGUK_BOYUT_ANAHTARI).toBe("soguk_boyut_bayt");
    const g0 = hepsiHucre(4, "yargitay");
    const g1 = hepsiHucre(3, "yargitay").map((s, i) => ({ ...s, document_id: String(9100 + i) }));
    const o = ortam({ [YARGITAY]: dosya([g0, g1]) });
    const a = o.adim();
    expect(await SICAK.prepare("SELECT COUNT(*) AS n FROM is_durumu WHERE ad = ?1").bind(SOGUK_BOYUT_ANAHTARI).first<{ n: number }>()).toEqual({ n: 0 });
    const boyutlar: number[] = [];
    a.sonra = async (ad) => {
      if (!ad.startsWith("grup:")) return;
      // Adımdan hemen sonra anahtar yazılmış olmalı ve tek satır olmalı (ON CONFLICT DO UPDATE).
      const satirlar = (await SICAK.prepare("SELECT deger_json, guncelleme FROM is_durumu WHERE ad = ?1").bind(SOGUK_BOYUT_ANAHTARI).all<{ deger_json: string; guncelleme: string }>()).results;
      expect(satirlar).toHaveLength(1);
      boyutlar.push((JSON.parse(satirlar[0]?.deger_json ?? "{}") as { size_after: number }).size_after);
    };
    await korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });

    expect(boyutlar).toHaveLength(2); // her satır grubu adımından sonra
    for (const b of boyutlar) {
      expect(Number.isSafeInteger(b)).toBe(true);
      expect(b).toBeGreaterThan(0);
    }
    expect(boyutlar[1]).toBeGreaterThanOrEqual(boyutlar[0] as number); // soğuk veritabanı yalnız büyür (ikinci adım yeni künye yazdı)
    // Yazılan değer, soğuk veritabanının o anki gerçek boyutudur (D1'in döndürdüğü `meta.size_after`).
    const gercek = (await SOGUK.prepare("SELECT 1").run()).meta.size_after;
    expect(boyutlar[1]).toBe(gercek);
  });

  test("hf_commit_sabit", async () => {
    const o = ortam({ [AYM_NORM]: dosya([hepsiHucre(2, "aym_norm")]) });
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [AYM_NORM] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(o.hf.istekler.length).toBeGreaterThan(2);
    // Dizin listesi isteği (`ice_aktarma.dosya_sha256` için): kaynak başına BİR istek, sabit commit'e bağlı.
    expect(korpusAgacUrl("aym_norm")).toBe(`https://huggingface.co/api/datasets/mrfg/turkish-court-decisions/tree/${HF_COMMIT}/data/aym_norm`);
    expect(o.hf.istekler.filter((i) => i.url.includes("/api/"))).toEqual([{ url: korpusAgacUrl("aym_norm"), aralik: undefined }]);
    for (const i of o.hf.istekler.filter((x) => !x.url.includes("/api/"))) {
      expect(i.url).toContain(`/resolve/${HF_COMMIT}/`);
      expect(i.url).not.toMatch(/\/main\b|resolve\/main/);
      expect(i.aralik).toBeDefined(); // korpus asla bütün indirilmez
      expect(i.url.startsWith(`https://huggingface.co/datasets/${HF_DEPO}/`)).toBe(true);
    }
    expect(HF_COMMIT).toMatch(/^e9062174[0-9a-f]{32}$/);
    expect(korpusDosyaUrl(AYM_NORM)).toBe(`https://huggingface.co/datasets/mrfg/turkish-court-decisions/resolve/${HF_COMMIT}/${AYM_NORM}`);

    // Görev 3 dosya listesi: 30 dosya (aym_bb 1, aym_norm 1, danistay 2, emsal 9, yargitay 17).
    expect(KORPUS_DOSYALARI).toHaveLength(30);
    expect(new Set(KORPUS_DOSYALARI.map((d) => d.yol)).size).toBe(30);
    const sayim: Record<string, number> = {};
    for (const d of KORPUS_DOSYALARI) {
      sayim[d.source] = (sayim[d.source] ?? 0) + 1;
      expect(d.yol).toMatch(new RegExp(`^data/${d.source}/train-[0-9]{5}-of-[0-9]{5}\\.parquet$`));
    }
    expect(sayim).toEqual({ aym_bb: 1, aym_norm: 1, danistay: 2, emsal: 9, yargitay: 17 });
    expect(KORPUS_DOSYALARI[0]).toEqual({ yol: "data/aym_bb/train-00000-of-00001.parquet", source: "aym_bb" });
    expect(KORPUS_DOSYALARI.at(-1)).toEqual({ yol: "data/yargitay/train-00016-of-00017.parquet", source: "yargitay" });
    expect(KORPUS_DOSYALARI.find((d) => d.source === "emsal" && d.yol.includes("00008-of-00009"))).toBeDefined();
  });

  describe("dosya_sha256 (HF dizin listesi)", () => {
    const Y0 = yolu("yargitay", 0, 17);
    const Y1 = yolu("yargitay", 1, 17);
    const OZET0 = "a1".repeat(32);
    const OZET1 = "b2".repeat(32);
    const iki = (): { o: Ortam; p0: YazilanParquet; p1: YazilanParquet } => {
      const p0 = dosya([hepsiHucre(2, "yargitay")]);
      const p1 = dosya([hepsiHucre(2, "yargitay").map((x, i) => ({ ...x, document_id: String(9700 + i) }))]);
      return { o: ortam({ [Y0]: p0, [Y1]: p1 }), p0, p1 };
    };
    const girdi = (yol: string, p: YazilanParquet, oid: string, ek: Record<string, unknown> = {}): Record<string, unknown> => ({
      type: "file",
      oid: "9d4e1c0a".repeat(5), // git blob SHA-1 (kullanılmaz)
      size: p.bayt.byteLength,
      path: yol,
      lfs: { oid, size: p.bayt.byteLength, pointerSize: 134 },
      ...ek,
    });
    const json = (x: unknown): Response => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
    const ozetler = async (): Promise<Record<string, string | null>> =>
      Object.fromEntries((await SOGUK.prepare("SELECT dosya, dosya_sha256 FROM ice_aktarma ORDER BY dosya").all<{ dosya: string; dosya_sha256: string | null }>()).results.map((r) => [r.dosya, r.dosya_sha256]));

    test("lfs_oid_yazilir_kaynak_basina_tek_istek", async () => {
      const { o, p0, p1 } = iki();
      // Liste ayrıca bir alt dizin, yükte olmayan bir dosya ve (aynı yolda) dizin girdisi içerir: yalnız yükteki dosya girdileri alınır.
      o.hf.agac = () =>
        json([{ type: "directory", oid: "x", size: 0, path: "data/yargitay/alt" }, girdi(Y0, p0, OZET0), girdi(Y1, p1, OZET1), girdi("data/yargitay/baska.parquet", p0, "c3".repeat(32))]);
      const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0, Y1] }, { belgeYaz: sahteBelgeYaz().yaz });
      expect(sonuc).toMatchObject({ dosya: 2, grup: 2, kunye: 4 });
      expect(await ozetler()).toEqual({ [Y0]: OZET0, [Y1]: OZET1 });
      // İki dosya, tek kaynak dizini: BİR liste isteği.
      expect(o.hf.istekler.filter((i) => i.url.includes("/api/")).map((i) => i.url)).toEqual([korpusAgacUrl("yargitay")]);
      // Yeniden çalıştırma: bitmiş dosyalar için liste de dosya da istenmez.
      o.hf.istekler.length = 0;
      await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0, Y1] }, { belgeYaz: sahteBelgeYaz().yaz });
      expect(o.hf.istekler).toEqual([]);
    });

    test("boyut_uyusmuyorsa_kalici_hata", async () => {
      const { o, p0 } = iki();
      o.hf.agac = () => json([girdi(Y0, p0, OZET0, { size: p0.bayt.byteLength + 1 })]);
      await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toBeInstanceOf(NonRetryableError);
      await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toThrow("dosya_boyutu_uyusmuyor");
      expect(await sayac("kunye")).toBe(0);
      expect(await ozetler()).toEqual({ [Y0]: null }); // uyuşmayan listeden özet YAZILMAZ
      expect((await durumu())?.durum).toBe("durdu:hata");
    });

    test("liste_alinamazsa_ya_da_bozuksa_ozet_bos_kalir_ice_aktarma_surer", async () => {
      const p0 = dosya([hepsiHucre(2, "yargitay")]);
      const bozuklar: Array<[string, () => Response | Promise<Response>]> = [
        ["404", () => new Response("yok", { status: 404 })],
        ["500", () => new Response("hata", { status: 500 })],
        ["ag_hatasi", () => Promise.reject(new Error("ag_hatasi_sahte"))],
        ["json_degil", () => new Response("<html>", { status: 200 })],
        ["dizi_degil", () => json({ hata: "x" })],
        ["lfs_yok", () => json([girdi(Y0, p0, OZET0, { lfs: undefined })])],
        ["oid_gecersiz", () => json([girdi(Y0, p0, "XYZ")])],
      ];
      for (const [ad, yanit] of bozuklar) {
        const { o } = iki();
        o.hf.agac = yanit;
        const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0] }, { belgeYaz: sahteBelgeYaz().yaz });
        expect(sonuc, ad).toMatchObject({ dosya: 1, kunye: 2 });
        expect(await ozetler(), ad).toEqual({ [Y0]: null });
        expect((await durumu())?.durum, ad).toBe("tamam");
        await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
        await SICAK.prepare("DELETE FROM is_durumu").run();
      }
    });

    test("kayitli_ozet_listedekiyle_celisirse_durur", async () => {
      const { o, p0, p1 } = iki();
      // Y0'ın kaydı (yarım) başka bir özetle yazılmış; Y1'in özeti yok → liste istenir ve Y0 için çelişki yakalanır.
      await SOGUK.prepare(
        "INSERT INTO ice_aktarma (dosya, hf_depo, hf_commit, dosya_sha256, satir_grubu, tamam, guncelleme, daire_normal_surumu) VALUES (?1, ?2, ?3, ?4, 0, 0, '2027-01-20T15:00:00.000+03:00', ?5)",
      )
        .bind(Y0, HF_DEPO, HF_COMMIT, "d4".repeat(32), DAIRE_NORMAL_SURUMU)
        .run();
      o.hf.agac = () => json([girdi(Y0, p0, OZET0), girdi(Y1, p1, OZET1)]);
      await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [Y0, Y1] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toThrow("dosya_sha256_uyusmuyor");
      expect(await sayac("kunye")).toBe(0);
    });
  });

  test("metin_sha_dogrulanir", async () => {
    // Her türlü metin: astral karakter (JS `.length` ≠ kod noktası), BOM, CRLF, boş metin, ikinci geçişin maskelediği e-posta.
    const ozel: Array<Partial<Satir>> = [
      { text: "Emoji 😀 ve 𝒳 matematik harfi; JS .length bunları ikiye sayar." },
      { text: "\uFEFFBOM ile başlayan metin." },
      { text: "Satır bir\r\nSatır iki\r\n\r\nİstanbul 3. Asliye Ticaret Mahkemesi" },
      { text: "" },
      { text: "Davacı ornek.kisi@example.com adresine 😀 bildirim istemiştir.", masked_count: 2 },
      { text: "Düz metin; text_len yanlış verilmiş.", text_len: 999 },
      { text: "Boş text_len.", text_len: null },
      { text: "Astral 😀 𝒳 ve text_len yok.", text_len: null },
    ];
    const satirlar = ozel.map((s, i) => satir("yargitay", i + 1, s));
    const o = ortam({ [YARGITAY]: dosya([satirlar.slice(0, 4), satirlar.slice(4)]) });
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });

    expect(sonuc).toMatchObject({ satir: 8, kunye: 8, ek_maskeli: 1, uzunluk_uyumsuz: 1 });
    for (const [i, s] of satirlar.entries()) {
      const k = (await sogukKunyeGetir(o.ab, `yargitay:${s.document_id}`)) as SogukKunye;
      expect(k).not.toBeNull();
      const metin = await sogukMetinGetir(o.ab, k);
      // E-posta içeren metin ikinci geçişte maskelenir; diğerleri bayt bayt aynıdır.
      if (i === 4) {
        expect(metin).toBe("Davacı [EPOSTA] adresine 😀 bildirim istemiştir.");
        expect(k.maskeli_sayisi).toBe(3); // korpusun 2'si + ikinci geçişin 1'i
      } else {
        expect(metin).toBe(s.text);
        expect(k.maskeli_sayisi).toBe(0);
      }
      expect(k.raw_sha256).toBe(await sha256Hex(metin));
      expect(k.metin_uzunlugu).toBe([...metin].length);
      expect(k.paket).toMatch(/^korpus\/e9062174\/yargitay\/00000\/g00[01]-p0000-[0-9a-f]{16}\.gz$/);
    }
    const astral = (await sogukKunyeGetir(o.ab, `yargitay:${satirlar[0]?.document_id}`)) as SogukKunye;
    expect(astral.metin_uzunlugu).toBe([...(satirlar[0]?.text ?? "")].length);
    expect(astral.metin_uzunlugu).toBeLessThan((satirlar[0]?.text ?? "").length);
    const bom = await sogukMetinGetir(o.ab, (await sogukKunyeGetir(o.ab, `yargitay:${satirlar[1]?.document_id}`)) as SogukKunye);
    expect(bom.startsWith("\uFEFF")).toBe(true);
  });

  test("kod_noktasi_sayisi_koddizisi_ile_ayni", () => {
    for (const s of ["", "abc", "şğüçöıİ", "😀", "a😀b𝒳", "\ud83d", "\ude00\ud83d", "\ud83dx", "x\ud83d\ude00\ud83d", "😀😀😀"]) expect(karakterSayisi(s)).toBe([...s].length);
  });

  test("paket_anahtari_yeniden_yazilmaz", async () => {
    const A = hepsiHucre(3, "yargitay");
    const B = A.map((s) => ({ ...s, text: s.text.replace("Karar", "KARAR") })); // aynı kimlik, FARKLI bayt
    const o = ortam({ [YARGITAY]: dosya([A]) });
    const bag = { belgeYaz: sahteBelgeYaz().yaz };
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag);

    const eskiKunyeler = await kunyeler();
    const eskiAnahtarlar = [...new Set(eskiKunyeler.map((k) => k.paket))];
    const eskiBaytlar = new Map<string, Uint8Array>();
    for (const a of eskiAnahtarlar) eskiBaytlar.set(a, new Uint8Array(await (await R2.get(a))!.arrayBuffer()));

    // Yeniden deneme senaryosu: ilerleme sıfırlanır (künyeler kalır) ve kaynak AYNI kimliklerle FARKLI metin verir.
    await SOGUK.prepare("UPDATE ice_aktarma SET satir_grubu = 0, tamam = 0").run();
    o.hf.dosyalar.set(YARGITAY, dosya([B]).bayt);
    o.putlar.length = 0;
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag);

    // Künyenin gösterdiği paketler byte-byte aynı kaldı; yeni bayt YENİ anahtarlara yazıldı.
    for (const [anahtar, bayt] of eskiBaytlar) expect(new Uint8Array(await (await R2.get(anahtar))!.arrayBuffer())).toEqual(bayt);
    expect(o.putlar.length).toBeGreaterThan(0);
    for (const k of o.putlar) expect(eskiAnahtarlar).not.toContain(k);
    expect(await kunyeler()).toEqual(eskiKunyeler);
    for (const [i, k] of eskiKunyeler.entries()) expect(await sogukMetinGetir(o.ab, k)).toBe(A[i]?.text);

    // Aynı bayt yeniden denenirse (aynı anahtar) hiçbir şey yazılmaz.
    await SOGUK.prepare("UPDATE ice_aktarma SET satir_grubu = 0, tamam = 0").run();
    o.hf.dosyalar.set(YARGITAY, dosya([A]).bayt);
    o.putlar.length = 0;
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag);
    expect(o.putlar).toEqual([]);
  });

  test("paket_anahtari_cakismasi_ezmez", async () => {
    // Aynı anahtarda FARKLI boyutlu bir nesne varsa içe aktarma durur; nesne ezilmez ve ona işaret eden künye yazılmaz.
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(2, "yargitay")]) });
    const bag = { belgeYaz: sahteBelgeYaz().yaz };
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag);
    const anahtar = (await kunyeler())[0]?.paket as string;
    await R2.put(anahtar, new Uint8Array([1, 2, 3]));
    await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("UPDATE ice_aktarma SET satir_grubu = 0, tamam = 0")]);

    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag)).rejects.toThrow("paket_anahtari_cakisiyor");
    expect(new Uint8Array(await (await R2.get(anahtar))!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(await sayac("kunye")).toBe(0);
    expect(await ilerleme(YARGITAY)).toMatchObject({ satir_grubu: 0, tamam: 0 });
  });

  test("birden_cok_paket_ve_pencere", async () => {
    // 9 × 600 bin karakter (sıkıştırılması zor): paketler 2 MiB'ı geçince bölünür. Pencere küçük olduğundan grup birçok pencerede okunur.
    const satirlar = Array.from({ length: 9 }, (_, i) => satir("yargitay", i + 1, { text: rastgeleMetin(i + 1, 600_000) }));
    const o = ortam({ [YARGITAY]: dosya([satirlar]) });
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });

    const k = await kunyeler();
    const paketler = [...new Set(k.map((x) => x.paket))];
    expect(sonuc.paket).toBe(paketler.length);
    expect(paketler.length).toBeGreaterThanOrEqual(2);
    expect(paketler.length).toBeLessThan(9);
    // Paket başına ofsetler 0'dan başlar, bitişiktir ve her karar geri okunur.
    for (const p of paketler) {
      const uyeler = k.filter((x) => x.paket === p).sort((a, b) => a.ofset - b.ofset);
      expect(uyeler[0]?.ofset).toBe(0);
      for (let i = 1; i < uyeler.length; i++) expect(uyeler[i]?.ofset).toBe((uyeler[i - 1]?.ofset ?? 0) + (uyeler[i - 1]?.uzunluk ?? 0));
      const boy = (await R2.head(p))?.size;
      const son = uyeler.at(-1);
      expect(boy).toBe((son?.ofset ?? 0) + (son?.uzunluk ?? 0));
    }
    for (const s of satirlar) expect(await sogukMetinGetir(o.ab, (await sogukKunyeGetir(o.ab, `yargitay:${s.document_id}`)) as SogukKunye)).toBe(s.text);
    // R2 sayacı yazılan paket baytlarının toplamıdır; D1 sayacı 5 × satır.
    expect(await sayacDegeri("r2_bayt")).toBe(sonuc.paket_bayt);
    expect(await sayacDegeri("d1_yazilan_satir")).toBe(KUNYE_SATIRI * 9);
    // Ölçülen gerçek yazım (D1 `meta.rows_written`) künye başına tam 5 satırdır: ayrılan miktar ile gerçek arasında fark çıkmaz.
    expect(sonuc.d1_satir).toBe(KUNYE_SATIRI * 9);
  });

  test("r2_tavani_dolunca_durur", async () => {
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    await SICAK.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', '1970-01-01T00:00:00.000Z', ?1)")
      .bind(12 * 2 ** 30 - 10)
      .run();
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:r2_bayt");
    expect(o.putlar).toEqual([]);
    expect(await sayac("kunye")).toBe(0);
    expect(await ilerleme(YARGITAY)).toMatchObject({ satir_grubu: 0, tamam: 0 });
  });

  // --- R1 M-3: paket yazımında `r2_bayt` iadesi ---------------------------------------------------------------------------------------------------

  test("put_dusunce_ayrilan_r2_bayt_iade_edilir_yeniden_denemede_sayac_sismez (R1 M-3)", async () => {
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    o.r2.putHatasi = { hata: new Error("R2 put başarısız"), yazarak: false };
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toThrow("R2 put başarısız");
    expect(o.r2.put).toBe(1);
    expect(await sayacDegeri("r2_bayt")).toBe(0); // ayrılan bayt geri verildi (iade olmasaydı paket boyutu kadar olurdu)
    expect(await sayac("kunye")).toBe(0); // ona işaret eden künye de yazılmadı
    // Altyapı düzelince yeniden denenir: sayaç yalnız gerçekten yazılan baytı sayar.
    o.r2.putHatasi = undefined;
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(sonuc.paket_bayt).toBeGreaterThan(0);
    expect(await sayacDegeri("r2_bayt")).toBe(sonuc.paket_bayt);
  });

  test("put_hata_verir_ama_nesne_yazilmissa_yanit_kaybi_iade_edilmez (R1 M-3)", async () => {
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    o.r2.putHatasi = { hata: new Error("yanıt kayboldu"), yazarak: true };
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toThrow("yanıt kayboldu");
    const anahtar = o.putlar[0]!;
    const boyut = (await R2.head(anahtar))!.size;
    expect(await sayacDegeri("r2_bayt")).toBe(boyut); // nesne gerçekten var: sayaç gerçeğin altına inmez
  });

  test("koşullu_put_null_donerse_baska_yazici_yazmistir_ayrilan_iade_edilir_cift_sayim_yok (R1 M-3)", async () => {
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    // Başka bir yazıcı aynı içerik adresli paketi bizden hemen önce yazar (sayaç kaydı onun işidir: burada sayılmaz): bizim koşullu `put`umuz `null` döner.
    o.r2.putOncesi = async (anahtar, deger) => {
      await R2.put(anahtar, deger);
    };
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(sonuc.paket).toBe(0); // bizim yazdığımız paket yok
    expect(sonuc.paket_var).toBeGreaterThan(0);
    expect(await sayacDegeri("r2_bayt")).toBe(0); // ayrılan bayt iade edildi: aynı nesne iki kez sayılmadı
    expect(await sayac("kunye")).toBe(3);
  });

  // --- R1 M-4: D1 toplam depolama (sıcak + soğuk ≥ `D1_DEPOLAMA_TAVANI_BAYT`) denetimi soğuk içe aktarmada da vardır ----------------------------------------------------

  const sogukBoyutuYaz = (deger: unknown): Promise<unknown> =>
    SICAK.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2027-01-20T12:00:00.000+03:00')").bind(SOGUK_BOYUT_ANAHTARI, JSON.stringify(deger)).run();

  test("d1_toplam_depolama_tavani_dolunca_soguk_grup_yazilmaz_ve_kota_ayrilmaz (R1 M-4)", async () => {
    // Ölçülmüş soğuk boyut tavandan 1 bayt eksik: sıcak veritabanının kendi boyutu (bu sınavda ≥ 1 bayt) toplamı tavana çıkarır. Grup hiç başlamaz.
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    await sogukBoyutuYaz({ size_after: D1_DEPOLAMA_TAVANI_BAYT - 1 });
    const a = o.adim();
    await expect(korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:sicak_tavan");
    expect(a.adimlar.some((x) => x.startsWith("grup:"))).toBe(false);
    expect(a.uykular).toEqual([]);
    expect(o.putlar).toEqual([]);
    expect(await sayac("kunye")).toBe(0);
    expect(await sayacDegeri("d1_yazilan_satir")).toBeNull(); // kota yazmadan ÖNCE reddedildi: boşuna ayrılmadı
    expect(await sayacDegeri("r2_bayt")).toBeNull();
    expect(await ilerleme(YARGITAY)).toMatchObject({ satir_grubu: 0, tamam: 0 });
  });

  test("sicak_tavan_bayragi_kuruluysa_soguk_icerik_aktarma_da_durur (R1 M-4)", async () => {
    // Sıcak yazımların kurduğu bayrak (sıcak boyut + soğuk boyut tavanda) soğuk içe aktarmayı da durdurur: iki taraf aynı bütçeyi paylaşır.
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
    await SICAK.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('sicak_tavan', ?1, '2027-01-20T12:00:00.000+03:00')")
      .bind(JSON.stringify({ size_after: D1_DEPOLAMA_TAVANI_BAYT, soguk_bayt: 0, tavan: D1_DEPOLAMA_TAVANI_BAYT }))
      .run();
    const a = o.adim();
    await expect(korpusIceAktar(o.ab, a.step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:sicak_tavan");
    expect(a.adimlar.some((x) => x.startsWith("grup:"))).toBe(false);
    expect(await sayac("kunye")).toBe(0);
  });

  test("tavanin_altinda_ve_olculmemis_soguk_boyutta_icerik_aktarma_surer (R1 M-4)", async () => {
    // (a) Ölçülmüş soğuk boyut tavanın 64 MiB altında: sıcak küçük, toplam tavanın altı. (b) Soğuk boyut hiç ölçülmemiş: PLAN boyutu varsayımı içe aktarmayı DURDURMAZ (ilk grup, ölçüm daha yok).
    for (const hazirla of [() => sogukBoyutuYaz({ size_after: D1_DEPOLAMA_TAVANI_BAYT - 64 * 2 ** 20 }), async () => undefined]) {
      await hazirla();
      const o = ortam({ [YARGITAY]: dosya([hepsiHucre(3, "yargitay")]) });
      const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
      expect(sonuc.kunye).toBe(3);
      expect((await durumu())?.durum).toBe("tamam");
      await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
      await SICAK.batch([SICAK.prepare("DELETE FROM kota"), SICAK.prepare("DELETE FROM is_durumu")]);
    }
  });

  test("daire_normal_altin_tablo", async () => {
    // Korpusun GERÇEK `court` yazımları (Görev 3 örneklemi ve tr-uri künye fixture'ı). Kısaltma tablosu ya da `daireNormal` çıktısı değişirse bu tablo düşer:
    // o zaman `DAIRE_NORMAL_SURUMU` artırılır ve tablo bilinçli olarak güncellenir (yarım yarıya eski anahtarlı künye tablosu sessizce eşleşmez).
    const ALTIN: Array<[string, string]> = [
      ["12. Hukuk Dairesi", "12-hukuk-dairesi"],
      ["10. Ceza Dairesi", "10-ceza-dairesi"],
      ["13. Daire", "13-daire"],
      ["Hukuk Genel Kurulu", "hukuk-genel-kurulu"],
      ["Ceza Genel Kurulu", "ceza-genel-kurulu"],
      ["Hukuk Daireleri Başkanlar Kurulu", "hukuk-daireleri-baskanlar-kurulu"],
      ["Ceza Daireleri Başkanlar Kurulu", "ceza-daireleri-baskanlar-kurulu"],
      ["İdare Dava Daireleri Kurulu", "idare-dava-daireleri-kurulu"],
      ["Vergi Dava Daireleri Kurulu", "vergi-dava-daireleri-kurulu"],
      ["Danıştay 15. Daire Başkanlığı", "danistay-15-daire-baskanligi"],
      ["(Kapatılan)11. Hukuk Dairesi", "11-hukuk-dairesi"],
      ["(Kapatılan) 15. Ceza Dairesi", "15-ceza-dairesi"],
      ["Hâkimler ve Savcılar Kurulu", "hakimler-ve-savcilar-kurulu"],
      ["Birinci Bölüm", "birinci-bolum"],
      ["İkinci Bölüm", "ikinci-bolum"],
      ["İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", "istanbul-bolge-adliye-mahkemesi-13-hukuk-dairesi"],
      ["Bakırköy 1. Asliye Ticaret Mahkemesi", "bakirkoy-1-asliye-ticaret-mahkemesi"],
      ["İstanbul Anadolu 13. Asliye Ticaret Mahkemesi", "istanbul-anadolu-13-asliye-ticaret-mahkemesi"],
      // kısaltma tablosu girdileri
      ["3. H.D.", "3-hukuk-dairesi"],
      ["3. HUKUK DAİRESİ", "3-hukuk-dairesi"],
      ["HGK", "hukuk-genel-kurulu"],
      ["İDDK", "idare-dava-daireleri-kurulu"],
      ["HDBK", "hukuk-daireleri-baskanlar-kurulu"],
      ["CDBK", "ceza-daireleri-baskanlar-kurulu"],
      ["5. D.", "5-daire"],
      ["İBBGK", "ictihadi-birlestirme-buyuk-genel-kurulu"],
      ["1. Bölüm", "birinci-bolum"],
      ["İdari Dava Daireleri Kurulu", "idare-dava-daireleri-kurulu"],
      // boş anahtar (künye `daire = ""` ile eşleşmemeli)
      ["", ""],
      ["(Kapatılan)", ""],
    ];
    expect(ALTIN.map(([girdi]) => daireNormal(girdi))).toEqual(ALTIN.map(([, beklenen]) => beklenen));
    expect(DAIRE_NORMAL_SURUMU).toBe("1"); // tabloyu değiştiren sürümü de artırır: bu satırı güncellemek bilinçli bir karardır

    // Künye `daire_normal` içe aktarmada bu işlevle yazılır ve sürüm `ice_aktarma`ya işlenir.
    const gruplar = [ALTIN.slice(0, 5).map(([court], i) => satir("yargitay", i + 1, { court }))];
    const o = ortam({ [YARGITAY]: dosya(gruplar) });
    await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(await ilerleme(YARGITAY)).toMatchObject({ daire_normal_surumu: DAIRE_NORMAL_SURUMU, hf_commit: HF_COMMIT });
    const k = await kunyeler();
    for (const [i, [court, beklenen]] of ALTIN.slice(0, 5).entries()) {
      const satirK = k.find((x) => x.corpus_id === `yargitay:${9001 + i}`) as SogukKunye & { daire_normal: string };
      expect(satirK).toMatchObject({ daire: court, daire_normal: beklenen });
    }
  });

  test("surum_uyusmayan_kayit_ile_devam_edilmez", async () => {
    const o = ortam({ [YARGITAY]: dosya([hepsiHucre(2, "yargitay"), hepsiHucre(2, "yargitay").map((s, i) => ({ ...s, document_id: String(9500 + i) }))]) });
    const bag = { belgeYaz: sahteBelgeYaz().yaz };
    const ilkAdim = o.adim();
    // 1. koşu: ilk grup biter, sonra düşürürüz (ikinci grup başarısız olsun diye hf düşür).
    o.hf.hata = (i) => (i.aralik !== undefined && i.aralik[0] > 4 && i.aralik[1] < 600 && o.hf.istekler.filter((x) => x.aralik !== undefined).length > 6 ? new Error("hf_kesildi") : undefined);
    await korpusIceAktar(o.ab, ilkAdim.step, { dosyalar: [YARGITAY] }, bag).catch(() => undefined);
    o.hf.hata = undefined;
    // Yarım yazılmış dosya başka bir daire anahtarı sürümüyle yazılmış sayılır: içe aktarma DEVAM ETMEZ ve Hugging Face'e gitmez.
    await SOGUK.prepare("UPDATE ice_aktarma SET daire_normal_surumu = '0', satir_grubu = 1, tamam = 0").run();
    o.hf.istekler.length = 0;
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag)).rejects.toThrow("ice_aktarma_daire_normal_surumu_uyusmuyor");
    expect(o.hf.istekler).toEqual([]);
    // Farklı commit'le yazılmış kayıt da durdurur.
    await SOGUK.prepare("UPDATE ice_aktarma SET daire_normal_surumu = ?1, hf_commit = 'main'").bind(DAIRE_NORMAL_SURUMU).run();
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, bag)).rejects.toThrow("ice_aktarma_commit_uyusmuyor");
  });

  test("zstd_sayfalari_cozulur", async () => {
    // Üretimdeki kodek ZSTD: `fzstd` bağlaması (hyparquet-compressors Worker'da yüklenemez) uçtan uca çalışır.
    const satirlar = hepsiHucre(5, "yargitay");
    const o = ortam({ [YARGITAY]: dosya([satirlar.slice(0, 3), satirlar.slice(3)], true) });
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(sonuc).toMatchObject({ grup: 2, satir: 5, kunye: 5 });
    for (const s of satirlar) expect(await sogukMetinGetir(o.ab, (await sogukKunyeGetir(o.ab, `yargitay:${s.document_id}`)) as SogukKunye)).toBe(s.text);
  });

  test("bozuk_satirlar_atlanir_ve_sayilir", async () => {
    const satirlar = [
      satir("yargitay", 1),
      satir("yargitay", 2, { document_id: "" }), // kimliksiz
      satir("danistay", 3), // dosyanın kaynağı değil
      satir("yargitay", 4, { court: null, karar_no: null, karar_tarihi: null }),
    ];
    const o = ortam({ [YARGITAY]: dosya([satirlar]) });
    const sonuc = await korpusIceAktar(o.ab, o.adim().step, { dosyalar: [YARGITAY] }, { belgeYaz: sahteBelgeYaz().yaz });
    expect(sonuc).toMatchObject({ satir: 4, kunye: 2, atlanan: { kimliksiz: 1, kaynak_uyumsuz: 1, metinsiz: 0, cok_buyuk: 0 } });
    const bos = (await kunyeler()).find((k) => k.corpus_id === "yargitay:9004") as SogukKunye & { daire_normal: string };
    expect(bos).toMatchObject({ daire: "", daire_normal: "", karar_no: null, karar_tarihi: null });
  });

  test("gecersiz_yuk_reddedilir", async () => {
    const o = ortam({});
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: ["data/yargitay/baska.parquet"] })).rejects.toBeInstanceOf(NonRetryableError);
    await expect(korpusIceAktar(o.ab, o.adim().step, { dosyalar: "yok" as unknown as string[] })).rejects.toBeInstanceOf(NonRetryableError);
    expect(o.hf.istekler).toEqual([]);
  });

  test("sinif_ve_dis_aktarim", async () => {
    // Workflow sınıfı içe aktarma Worker'ının girişinden dışa aktarılır (wrangler.ice-aktarma.jsonc `class_name`), kapı girişinden DEĞİL; `run` yükü doğru işler (boş dosya listesi: ağ yok).
    const giris = await import("../../src/ice-aktarma-giris");
    expect(giris.KorpusIceAktarma).toBe(KorpusIceAktarma);
    expect(await import("../../src/index")).not.toHaveProperty("KorpusIceAktarma");
    expect(Object.getPrototypeOf(KorpusIceAktarma).name).toBe("WorkflowEntrypoint");
    const a = new SahteAdim({ simdi: new Date(SAAT0) });
    // workerd `WorkflowEntrypoint` kurucusu gerçek bir ExecutionContext ister; `run` yalnız `this.env`i kullanır.
    const sonuc = await KorpusIceAktarma.prototype.run.call({ env } as never, { payload: { dosyalar: [] }, timestamp: new Date(), instanceId: "t" } as never, a.step);
    expect(sonuc).toMatchObject({ dosya: 0, grup: 0, satir: 0, kunye: 0 });
    expect(a.adimlar).toEqual(["durum:tamam"]);
    expect((await durumu())?.durum).toBe("tamam");
  });
});

describe("parquet okuyucu", () => {
  test("satir_gruplari_ve_pencereler", async () => {
    const g0 = hepsiHucre(5, "yargitay");
    const g1 = hepsiHucre(3, "aym_norm").map((s, i) => ({ ...s, document_id: String(9100 + i), source: "yargitay" }));
    const p = dosya([g0, g1]);
    const o = ortam({ [YARGITAY]: p });
    const url = korpusDosyaUrl(YARGITAY);

    const gruplar = await parquetSatirGruplari(o.ab, url);
    expect(gruplar).toEqual([
      { sira: 0, bas: 0, uzunluk: expect.any(Number) as number, satir: 5 },
      { sira: 1, bas: 5, uzunluk: expect.any(Number) as number, satir: 3 },
    ]);
    expect(gruplar.every((g) => g.uzunluk > 0)).toBe(true);
    // Altbilgi isteği: bir baytlık boyut yoklaması + altbilgi; veri sütunlarına dokunulmadı.
    const veriIstegi = (i: HfIstegi): boolean => i.aralik !== undefined && i.aralik[1] < p.bayt.byteLength - 1 && i.aralik[0] > 0;
    expect(o.hf.istekler.filter(veriIstegi)).toEqual([]);
    expect(o.hf.istekler[0]).toEqual({ url, aralik: [0, 0] });

    o.hf.istekler.length = 0;
    const okunan: Array<Record<string, unknown>> = [];
    for await (const s of satirGrubuOku(o.ab, url, gruplar[0] as never, { pencereSatir: 2 })) okunan.push(s);
    expect(okunan.map((s) => s.document_id)).toEqual(g0.map((s) => s.document_id)); // sıra korunur (3 pencere: 2 + 2 + 1)
    expect(okunan[0]).toMatchObject({ source: "yargitay", court: "3. Hukuk Dairesi", karar_no: "2024/201", text_len: BigInt([...(g0[0]?.text ?? "")].length), masked_count: 0n });
    expect(okunan[0]).not.toHaveProperty("year"); // okunmayan sütunlar indirilmedi/çözülmedi
    // Aynı bayt aralığı İKİ KEZ istenmez (pencereler grubun sütun yığınlarını paylaşır); grup 2'nin baytlarına dokunulmaz.
    const veri = o.hf.istekler.filter(veriIstegi);
    expect(new Set(veri.map((i) => `${i.aralik?.[0]}-${i.aralik?.[1]}`)).size).toBe(veri.length);
    expect(veri.length).toBeGreaterThan(0);
    expect(veri.every((i) => (i.aralik?.[1] ?? 0) < (p.aralik[0]?.[1] ?? 0))).toBe(true); // yalnız 1. grubun baytları

    // Altbilgiyle uyuşmayan betimleyici reddedilir.
    await expect(async () => {
      for await (const _ of satirGrubuOku(o.ab, url, { sira: 1, bas: 4, uzunluk: 10, satir: 3 })) void _;
    }).rejects.toThrow("parquet_grup_uyusmuyor");
  });

  test("sutun_yoksa_ve_dosya_yoksa_hata", async () => {
    const eksik = parquetYaz([{ ad: "source", tur: "string" }, { ad: "text", tur: "string" }], [[["yargitay", "x"]]]);
    const o = ortam({ [YARGITAY]: eksik });
    await expect(parquetSatirGruplari(o.ab, korpusDosyaUrl(YARGITAY))).rejects.toMatchObject({ neden: "parquet_sutun_yok", kalici: true });
    await expect(parquetSatirGruplari(o.ab, korpusDosyaUrl(AYM_BB))).rejects.toMatchObject({ neden: "hf_http_404", kalici: true });
    o.hf.hata = () => new Error("ag_koptu");
    await expect(parquetSatirGruplari(o.ab, korpusDosyaUrl(YARGITAY))).rejects.toThrow("ag_koptu");
  });

  test("pencere_boyu_baytlara_gore_secilir", () => {
    expect(pencereSatiri({ sira: 0, bas: 0, uzunluk: 125 * 2 ** 20, satir: 10_000 })).toBe(Math.floor((8 * 2 ** 20 * 10_000) / (125 * 2 ** 20))); // ≈ 640 satır
    expect(pencereSatiri({ sira: 0, bas: 0, uzunluk: 1000, satir: 100_000 })).toBe(5000); // küçük satırlar: üst sınır
    expect(pencereSatiri({ sira: 0, bas: 0, uzunluk: 2 ** 40, satir: 3 })).toBe(1); // dev satır: en az 1
    expect(pencereSatiri({ sira: 0, bas: 0, uzunluk: 0, satir: 0 })).toBe(1);
  });
});
