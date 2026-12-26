// Listesi okunan tek bir kurumun testleri için ortak düzen: kayıtlı uyarlayıcı ve gerçek manifest, sahte `fetch`. `arac` araçtan başlar (araç → federasyon → uyarlayıcı); manifestin yalnız `durum`u ve `hiz`ı değişir.

import { afterEach, beforeEach, expect } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import type { AracBaglami } from "../../../src/araclar/baglam";
import { kararGetirZarfi } from "../../../src/araclar/karar";
import { kurumKarariAra, kurumKarariGetir } from "../../../src/araclar/kurum-karari";
import type { BekciDurumu, CagriIstegi } from "../../../src/bekci";
import { satirYerleri } from "../../../src/kaynak/adaptorler/liste-belge";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { listeAyari, type ListeBelgeAyari, type ListeKurumu } from "../../../src/kurumlar";
import { manifestler as gercek, type Manifestler } from "../../../src/manifestler";
import type { AramaSonucu, CagriSonucu, KurumBelgesi } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { html, istemciYap, sahteAg } from "../yardimci";

export type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

export const ayari = (kurum: ListeKurumu): ListeBelgeAyari => listeAyari(kurum, gercek)!;

/** Uyarlayıcının sayfadan okuduğu liste. */
export async function listele(kurum: ListeKurumu, sayfa: string): Promise<Liste> {
  const { istemci, ag } = istemciYap(kurum, html(sayfa));
  const s = (await adaptorBul(kurum)!.islemler["ara"]!(istemci, {})) as Liste;
  expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", ayari(kurum).adres]]);
  return s;
}

/** Manifestteki `satir_sayaci`nın sayfada saydığı satır. */
export const sayac = (kurum: ListeKurumu, sayfa: string): number => satirYerleri(ayari(kurum).satir_sayaci!, sayfa).length;

/** Sayacın saydığı ile verilen belge aynı sayıdadır: hiçbir şey saymayan sayaç okunamayan satırı da göremez. */
export async function sayacOgeyeEsit(kurum: ListeKurumu, sayfa: string, n: number): Promise<Liste> {
  const s = await listele(kurum, sayfa);
  expect([sayac(kurum, sayfa), s.ogeler.length, s.toplam, s.uyarilar]).toEqual([n, n, n, []]);
  expect(s).not.toHaveProperty("okunamayan_satir");
  return s;
}

/** Kurum etkin sayılınca araçların yanıtı. Listenin adresi dışındaki istek `belge`den (adres → sayfa kaydı da olur), orada yoksa 404 yanıtını alır; hepsi `istekler`de görünür. */
export function arac(kurum: ListeKurumu, sayfa: string, belge: Readonly<Record<string, string>> | ((adres: string) => Response) = {}) {
  const belgeden = typeof belge === "function" ? belge : (adres: string): Response => (belge[adres] === undefined ? new Response("yok", { status: 404 }) : html(belge[adres]));
  const m = structuredClone(gercek) as unknown as { kaynaklar: Record<string, object> };
  Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const manifestler = m as unknown as Manifestler;
  const ag = sahteAg((i) => (i.url === ayari(kurum).adres ? html(sayfa) : belgeden(i.url)));
  const depo = new Map<string, string>();
  const baglam = {
    env: {
      KUNYE_KV: {
        get: async (k: string) => depo.get(k) ?? null,
        getWithMetadata: async (k: string) => ({ value: depo.get(k) ?? null, metadata: null }),
        put: async (k: string, v: string) => void depo.set(k, v),
      },
      HAM: { head: async () => null, put: async () => ({}) },
    },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: { simdi: () => Date.UTC(2026, 11, 26, 6, 0, 0), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: () => undefined,
    arsiv: null,
  } as unknown as AracBaglami;
  const oku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    return Zarf.parse(r.structuredContent);
  };
  return {
    ara: async (g: Record<string, unknown> = {}): Promise<Zarf> => oku(await kurumKarariAra({ kurum, ...g }, baglam)),
    getir: async (karar_id: string, g: Record<string, unknown> = {}): Promise<Zarf> => oku(await kurumKarariGetir({ kurum, karar_id, ...g }, baglam)),
    /** `karar_getir`in yanıtı. */
    kararGetir: async (kimlik: string): Promise<Zarf> => kararGetirZarfi(baglam, { kimlik, depth: "full" }),
    /** Önbelleğe ve künye deposuna yazılanlar. */
    saklanan: (): string => JSON.stringify([...depo]),
    /** Siteye giden bütün adresler. */
    istekler: (): string[] => ag.istekler.map((i) => i.url),
  };
}

/** Dosyanın testleri manifestte `metin: "yok"` yazıyormuş gibi koşar: metnin açılması (tek satır) onları düşürmez. Kayıtlı uyarlayıcı da araç da aynı ayarı okur. */
export function metniKapali(kurum: ListeKurumu): void {
  const manifestteki = ayari(kurum).metin;
  beforeEach(() => void (ayari(kurum).metin = "yok"));
  afterEach(() => void (ayari(kurum).metin = manifestteki));
}
/** Testin kalanı manifestte `metin: "tam"` yazıyormuş gibi koşar (`metniKapali` geri alır). */
export const metniAc = (kurum: ListeKurumu): void => void (ayari(kurum).metin = "tam");

export const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
export const kimlikler = (z: Zarf): unknown[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null));

/** Belediyelerin her yanıtında duran söz. */
export const BELEDIYE_NOTU = "belediyenin sitesindeki hâlidir; değişikliği ve yürürlüğü belediyeden doğrulayın";
/** Valiliklerin her yanıtında duran söz: listede yazması emrin yürürlükte olduğunu göstermez. */
export const YURURLUK_NOTU = "Listede yazması yürürlükte olduğunu göstermez; valilikten doğrulayın";
/** Üç valiliğin `robots.txt`sinin yasakladığı yollar. */
export const YASAK_YOL = /^https?:\/\/[^/]+\/(?:kurumlar|kullanicilar|ortak_icerik)(?:\/|$)/i;
