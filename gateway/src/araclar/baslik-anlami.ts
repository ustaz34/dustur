// Başlık aramasının anlam kolu: başlıkların ve sorgunun gömmeleri (embeddinggemma, AI Gateway `hukuk-arsiv`). Sıralamaya `baslik-uyumu.ts` katar.
//
// Vektör yalnız başlıktan üretilir, KV'de en çok 12 saat durur (listenin ömrü; `bddk`de ham kopya yoktur), başlığın özetiyle anahtarlanır: metin saklanmaz, liste yenilenince yalnız yeni başlık gömülür.
// Sorgu, karar aramasındaki gibi (`anlamAra`) gömülmeden önce kırpılır ve maskelenir.
// D1, Vectorize ve R2'ye yazılmaz. Vektörler hazır değilse arama beklemez: gömme arkada yapılır. AI yoksa ya da düşerse arama söz koluyla sürer.

import { maskeleSorgu } from "../arsiv/normal";
import { gemmaBelgeMetni, gemmaSorguMetni, type ArsivBaglami } from "../arsiv/baglam";
import { EMBED_MODELI, VEKTOR_BOYUTU } from "../arsiv/tipler";
import { arkaPlanda, arsivAl, sabitHataGunlugu, saatAl, type FederasyonBaglami } from "../federasyon";

/** Kayda yazılır: model ya da boyut değişince eski vektör kullanılmaz. */
const MODEL = `${EMBED_MODELI}:${VEKTOR_BOYUTU}`;
/** Arkadaki gömme düştüyse bu süre boyunca yeniden denenmez ve yanıt «çalışmadı» der (izolat başına). */
const GERI_CEKILME_MS = 2 * 60_000;
const dusen = new WeakMap<object, Record<string, number>>();
const OMUR_SN = 12 * 3600;
/** KV `expiration`ı en az bu kadar ileride olmalıdır. */
const EN_AZ_OMUR_SN = 60;
const OKUMA_MS = 1_000;
/** 29 Aralık 2026'da canlıda yedi sorgudan birinde gömme 3 sn'yi aştı; çağrının kalan süresi yine sınırdır. */
const SORGU_MS = 8_000;
const PARTI = 16;
/** 1.100 başlık 70 çağrıdır; 29 Aralık 2026'da dört eşzamanlıyla 14 sn ölçüldü (`waitUntil` 30 sn yaşatır). Her `GRUP` başlıkta bir yazılır: yarıda kesilen iş kaybolmaz. */
const ESZAMANLI = 4;
const GRUP = PARTI * ESZAMANLI * 4;
/** Aynı izolatta süren gömme: `toplu_sorgu`nun işleri aynı başlıkları ayrı ayrı gömmesin. Kesilen iş bayrağı sonsuza dek tutmasın diye süreli. */
const suren = new WeakMap<object, Record<string, number>>();
const SUREN_MS = 30_000;

/** `bas`: ilk vektörün anı (unix sn); bütün kayıt `bas + OMUR_SN`de düşer, sonradan eklenen başlık süreyi uzatmaz. */
type Depo = { bas: number; m: string; v: Record<string, string> };
export type Anlam = { skor: (baslik: string) => number } | "hazir_degil" | "calismadi";

const ozet = async (metin: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin))).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Kosinüs ölçekten bağımsızdır: vektör en büyük bileşenine göre 8 bite indirilir (başlık başına 344 karakter). */
const yaz = (v: readonly number[]): string => {
  const en = v.reduce((m, x) => Math.max(m, Math.abs(x)), 0) || 1;
  return btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(v, (x) => Math.round((x / en) * 127)).buffer)));
};
const oku = (s: string): Int8Array => new Int8Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
function kosinus(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i]! * b[i]!;
    aa += a[i]! ** 2;
    bb += b[i]! ** 2;
  }
  return aa === 0 || bb === 0 ? 0 : ab / Math.sqrt(aa * bb);
}

/** `is` `ms` içinde bitmezse `null`. */
async function sureli<T>(ctx: FederasyonBaglami, is: Promise<T>, ms: number): Promise<T | null> {
  const iptal = new AbortController();
  try {
    return await Promise.race([is, saatAl(ctx).bekle(ms, iptal.signal).then(() => null)]);
  } finally {
    iptal.abort();
  }
}

/** Çözülemeyen ya da boyu tutmayan vektör yok sayılır: başlığı yeniden gömülür. */
function saglam(v: unknown): boolean {
  try {
    return typeof v === "string" && oku(v).length === VEKTOR_BOYUTU;
  } catch {
    return false;
  }
}

async function depoOku(ctx: FederasyonBaglami, anahtar: string): Promise<Depo | null> {
  try {
    const ham = await sureli(ctx, ctx.env.KUNYE_KV!.get(anahtar), OKUMA_MS);
    const d = ham === null ? null : (JSON.parse(ham) as Partial<Depo> | null);
    if (d?.m !== MODEL || typeof d.bas !== "number" || typeof d.v !== "object" || d.v === null || !(d.bas + OMUR_SN - saatAl(ctx).simdi() / 1000 > EN_AZ_OMUR_SN)) return null;
    return { bas: d.bas, m: MODEL, v: Object.fromEntries(Object.entries(d.v).filter(([, v]) => saglam(v))) };
  } catch {
    sabitHataGunlugu("anlam_hatasi");
    return null;
  }
}

async function gom(ctx: FederasyonBaglami, anahtar: string, embed: ArsivBaglami["embed"], depo: Depo, eksik: readonly (readonly [ozet: string, baslik: string])[]): Promise<void> {
  for (let i = 0; i < eksik.length; i += GRUP) {
    const grup = eksik.slice(i, i + GRUP);
    let sira = 0;
    await Promise.all(
      Array.from({ length: ESZAMANLI }, async () => {
        while (sira < grup.length) {
          const parti = grup.slice(sira, (sira += PARTI));
          const vektorler = await embed(parti.map(([, baslik]) => gemmaBelgeMetni(baslik)));
          parti.forEach(([o], j) => (depo.v[o] = yaz(vektorler[j]!)));
        }
      }),
    );
    await ctx.env.KUNYE_KV!.put(anahtar, JSON.stringify(depo), { expiration: depo.bas + OMUR_SN });
  }
}

/** Sorguya göre başlık puanı. `hazir_degil`: eksik vektörler arkada gömülmeye başladı. */
export async function baslikAnlami(ctx: FederasyonBaglami, basliklar: readonly string[], sorgu: string, kalanMs: number, kaynak = "bddk"): Promise<Anlam> {
  const anahtar = `a1:${kaynak}`;
  const arsiv = arsivAl(ctx);
  if (arsiv === null || ctx.env.KUNYE_KV === undefined) return "calismadi";
  const ozetler = new Map(await Promise.all([...new Set(basliklar)].map(async (b) => [b, await ozet(b)] as const)));
  const depo = (await depoOku(ctx, anahtar)) ?? { bas: Math.floor(saatAl(ctx).simdi() / 1000), m: MODEL, v: {} };
  const eksik = [...ozetler].filter(([, o]) => depo.v[o] === undefined).map(([b, o]) => [o, b] as const);
  if (eksik.length > 0) {
    const kv = ctx.env.KUNYE_KV;
    const simdi = saatAl(ctx).simdi();
    const dusenler = dusen.get(kv) ?? {};
    dusen.set(kv, dusenler);
    if (simdi - (dusenler[anahtar] ?? -Infinity) < GERI_CEKILME_MS) return "calismadi";
    const isler = suren.get(kv) ?? {};
    if (simdi - (isler[anahtar] ?? -Infinity) >= SUREN_MS) {
      suren.set(kv, isler);
      isler[anahtar] = simdi;
      const is = () =>
        gom(ctx, anahtar, arsiv.embed, depo, eksik)
          .then(
            () => void delete dusenler[anahtar],
            (hata: unknown) => {
              dusenler[anahtar] = saatAl(ctx).simdi();
              throw hata;
            },
          )
          .finally(() => delete isler[anahtar]);
      await arkaPlanda(ctx, is, "anlam_hatasi");
    }
    return "hazir_degil";
  }
  try {
    const q = kalanMs <= 0 ? null : (await sureli(ctx, arsiv.embed([gemmaSorguMetni(maskeleSorgu(sorgu.trim()))]), Math.min(SORGU_MS, kalanMs)))?.[0];
    if (q === undefined || q === null) throw new Error("anlam_suresi");
    if (q.length !== VEKTOR_BOYUTU) throw new Error("anlam_boyutu");
    const puan = new Map([...ozetler].map(([b, o]) => [b, kosinus(q, oku(depo.v[o]!))]).map(([b, p]) => [b as string, Number.isFinite(p) ? (p as number) : -1]));
    return { skor: (b) => puan.get(b) ?? -1 };
  } catch {
    sabitHataGunlugu("anlam_hatasi");
    return "calismadi";
  }
}
