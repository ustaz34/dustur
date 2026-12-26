// `gateway/src/kaynak/*` testleri için ortak yardımcılar. Canlı kaynağa HİÇ istek atılmaz: `fetch` her zaman enjekte edilen sahte işlevdir.
//
// - `fixtureYolu` / `fixtureOku`: Python fixture'ları KOPYALANMAZ; `adapters-tr/tests/fixtures/...` dosyaları doğrudan okunur (yol repo köküne göre çözülür).
// - `sahteSaat`: sahte zaman; `bekle` zamanı ilerletir, gerçekten beklemez.
// - `sahteAg`: istek kaydı tutan sahte `fetch` (yanıt kuyruğu ya da işleyici).
// - `akisYap`: parça parça üreten, kaç parça üretildiğini ve iptal edilip edilmediğini kaydeden yanıt gövdesi (`content-length` yok).
// - `istemciYap`: gerçek manifestle (`src/uretilen/manifestler.json`) `KaynakIstemcisi` kurar.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { manifestler } from "../../src/manifestler";
import { KaynakIstemcisi, type IstemciManifesti, type IstemciSecenekleri } from "../../src/kaynak/istemci";
import type { Saat } from "../../src/saat";

/** Repo kökü (`gateway/test/kaynak/` → üç üst). */
export const DEPO_KOKU = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** `adapters-tr/tests/fixtures/<yol...>` mutlak yolu. */
export function fixtureYolu(...yol: string[]): string {
  return join(DEPO_KOKU, "adapters-tr", "tests", "fixtures", ...yol);
}

/** Fixture dosyasının baytları (kopyalanmadan, Python testlerinin okuduğu dosya). */
export function fixtureOku(...yol: string[]): Uint8Array {
  return new Uint8Array(readFileSync(fixtureYolu(...yol)));
}

export const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";

export const RG = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.htm";
export const RG_ALAN = "https://resmigazete.gov.tr/eskiler/2026/12/20261218.htm"; // izinli_hostlar: www.resmigazete.gov.tr, resmigazete.gov.tr
export const RG_WWW = "https://www.resmigazete.gov.tr";
export const MEVZUAT = "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf";
export const YARGITAY = "https://karararama-services.yargitay.gov.tr/api/kararlar";
export const BEDESTEN = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments";
export const BEDESTEN_BELGE = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent";
export const AYM_ARAMA = "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search";
export const YABANCI = "https://evil.example.com/x";

export type KaynakKimligi = keyof typeof manifestler.kaynaklar;

/** Gerçek manifest (üretilmiş JSON). */
export function manifestAl(kimlik: KaynakKimligi): IstemciManifesti {
  return manifestler.kaynaklar[kimlik];
}

/** Sahte saat: `simdi()` `t`'yi verir; `bekle(ms)` `bekler`e yazar ve `t`'yi `ms` ilerletir. */
export type SahteSaat = Saat & { t: number; bekler: number[] };

export function sahteSaat(baslangicMs = Date.UTC(2026, 11, 20, 12, 0, 0)): SahteSaat {
  const s: SahteSaat = {
    t: baslangicMs,
    bekler: [],
    simdi: () => s.t,
    bekle: async (ms) => {
      s.bekler.push(ms);
      s.t += ms;
    },
  };
  return s;
}

export type SahteIstek = { url: string; yontem: string; basliklar: Headers; govde: Uint8Array | null; redirect: string | undefined };
export type SahteIsleyici = (istek: SahteIstek, sira: number, init: RequestInit) => Response | Promise<Response>;

export type SahteAg = {
  fetchFn: typeof fetch;
  /** Yapılan her çağrı (sırayla). */
  istekler: SahteIstek[];
  /** `fetchFn`'in çağrıldığı sayı. */
  readonly cagri: number;
};

async function govdeBaytlari(govde: BodyInit | null | undefined): Promise<Uint8Array | null> {
  if (govde === null || govde === undefined) return null;
  if (typeof govde === "string") return new TextEncoder().encode(govde);
  if (govde instanceof Uint8Array) return govde;
  return new Uint8Array(await new Response(govde).arrayBuffer());
}

/**
 * Sahte `fetch`. `isleyici` her çağrıda (0'dan başlayan `sira` ile) bir `Response` döner ya da fırlatır. Dizi verilirse sırayla tüketilir
 * (`Response` ya da fırlatılacak değer üreten işlev; son girdi tükenince yinelenir).
 */
export function sahteAg(isleyici: SahteIsleyici | Response | readonly (Response | (() => Response))[]): SahteAg {
  const istekler: SahteIstek[] = [];
  const fetchFn = (async (girdi: unknown, init: RequestInit = {}): Promise<Response> => {
    const kayit: SahteIstek = {
      url: String(girdi),
      yontem: String(init.method ?? "GET"),
      basliklar: new Headers(init.headers),
      govde: await govdeBaytlari(init.body),
      redirect: init.redirect,
    };
    const sira = istekler.length;
    istekler.push(kayit);
    if (typeof isleyici === "function") return isleyici(kayit, sira, init);
    if (isleyici instanceof Response) return isleyici.clone();
    const girdiSirasi = Math.min(sira, isleyici.length - 1);
    const g = isleyici[girdiSirasi];
    return typeof g === "function" ? g() : g.clone();
  }) as unknown as typeof fetch;
  return {
    fetchFn,
    istekler,
    get cagri() {
      return istekler.length;
    },
  };
}

/** `UTF-8` gövdeli (varsayılan `text/html; charset=utf-8`) yanıt. */
export function html(metin: string, durum = 200, basliklar: Record<string, string> = {}): Response {
  return new Response(metin, { status: durum, headers: { "content-type": "text/html; charset=utf-8", ...basliklar } });
}

export function jsonYanit(veri: unknown, durum = 200, basliklar: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(veri), { status: durum, headers: { "content-type": "application/json", ...basliklar } });
}

export function bayt(icerik: Uint8Array, durum = 200, basliklar: Record<string, string> = {}): Response {
  return new Response(icerik as BodyInit, { status: durum, headers: basliklar });
}

/** Gövdesiz yanıt (3xx, 304 ...). */
export function bos(durum: number, basliklar: Record<string, string> = {}): Response {
  return new Response(null, { status: durum, headers: basliklar });
}

export function yonlendir(durum: number, konum: string, ek: Record<string, string> = {}): Response {
  return bos(durum, { location: konum, ...ek });
}

export type IzlenenAkis = {
  akis: ReadableStream<Uint8Array>;
  /** `pull` ile üretilen parça sayısı. */
  readonly uretilenParca: number;
  /** Üretilen toplam bayt. */
  readonly uretilenBayt: number;
  /** Akış iptal edildi mi (bağlantı kapatıldı). */
  readonly iptalEdildi: boolean;
};

/** Parça parça üreten (her `pull`'da bir parça; yüksek su işareti 0) ve üretimi sayan akış. */
export function akisYap(parcalar: Iterable<Uint8Array>): IzlenenAkis {
  const it = parcalar[Symbol.iterator]();
  const durum = { parca: 0, bayt: 0, iptal: false };
  const akis = new ReadableStream<Uint8Array>(
    {
      pull(kontrol) {
        const s = it.next();
        if (s.done) {
          kontrol.close();
          return;
        }
        durum.parca += 1;
        durum.bayt += s.value.byteLength;
        kontrol.enqueue(s.value);
      },
      cancel() {
        durum.iptal = true;
      },
    },
    { highWaterMark: 0 },
  );
  return {
    akis,
    get uretilenParca() {
      return durum.parca;
    },
    get uretilenBayt() {
      return durum.bayt;
    },
    get iptalEdildi() {
      return durum.iptal;
    },
  };
}

/** `n` kez `parca` üreten üreteç (belleği şişirmeden büyük gövde). */
export function* tekrarla(parca: Uint8Array, n: number): Generator<Uint8Array> {
  for (let i = 0; i < n; i += 1) yield parca;
}

export type TestIstemcisi = { istemci: KaynakIstemcisi; ag: SahteAg; saat: SahteSaat; gunluk: Record<string, unknown>[] };

/** Gerçek manifestle istemci kurar (devre süresi 120'ye sabitlenir: istemci kuralı kaynağın politikasına bağlı sınanmaz); günlük satırlarını `gunluk` dizisinde toplar. */
export function istemciYap(
  kimlik: KaynakKimligi,
  isleyici: SahteIsleyici | Response | readonly (Response | (() => Response))[],
  ek: Partial<IstemciSecenekleri> & { manifest?: IstemciManifesti; ua?: string } = {},
): TestIstemcisi {
  const ag = sahteAg(isleyici);
  const saat = ek.saat && "bekler" in ek.saat ? (ek.saat as SahteSaat) : sahteSaat();
  const gunluk: Record<string, unknown>[] = [];
  const istemci = new KaynakIstemcisi(ek.manifest ?? { ...manifestAl(kimlik), devre_kesici_sn: 120 }, ek.ua ?? UA, {
    fetchFn: ag.fetchFn,
    saat,
    gunluk: (satir) => gunluk.push({ ...satir }),
    ...ek,
  });
  return { istemci, ag, saat, gunluk };
}
