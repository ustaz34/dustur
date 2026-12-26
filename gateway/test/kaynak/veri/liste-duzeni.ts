// `resmi_veri` aracının listesi okunan tek bir kaynağı için ortak düzen: kayıtlı uyarlayıcı ve gerçek manifest, sahte `fetch`. `arac` araçtan başlar (araç → federasyon → uyarlayıcı); manifestin yalnız `durum`u ve `hiz`ı değişir.

import { expect } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { BekciDurumu, CagriIstegi } from "../../../src/bekci";
import { satirYerleri } from "../../../src/kaynak/adaptorler/liste-belge";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { listeAyari, type ListeBelgeAyari } from "../../../src/kurumlar";
import { manifestler as gercek, type Manifestler } from "../../../src/manifestler";
import type { AramaSonucu, CagriSonucu, ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { html, istemciYap, sahteAg, type KaynakKimligi } from "../yardimci";

export type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: ResmiVeri[] };
type Govde = Record<string, unknown>;

export const ayari = (kaynak: string): ListeBelgeAyari => listeAyari(kaynak, gercek)!;
/** Kaynağın gerçek manifestiyle istemci; `ag` siteye giden istekleri tutar. */
export const istemcisi = (kaynak: string, yanit: Parameters<typeof istemciYap>[1]) => istemciYap(kaynak as KaynakKimligi, yanit);

/** Uyarlayıcının sayfadan okuduğu liste. */
export async function listele(kaynak: string, sayfa: string, govde: Govde = {}): Promise<Liste> {
  return (await adaptorBul(kaynak)!.islemler["ara"]!(istemcisi(kaynak, html(sayfa)).istemci, govde)) as Liste;
}

/** Manifestteki `satir_sayaci`nın sayfada saydığı satır. */
export const sayac = (kaynak: string, sayfa: string): number => satirYerleri(ayari(kaynak).satir_sayaci!, sayfa).length;

/** Kaynak etkin sayılınca aracın yanıtı. `sayfaVer` adresin sayfasıdır; `undefined`: 404. Her istek `istekler`de görünür. */
export function arac(kaynak: string, sayfaVer: (adres: string) => string | undefined) {
  const m = structuredClone(gercek) as unknown as { kaynaklar: Record<string, object> };
  Object.assign(m.kaynaklar[kaynak]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const manifestler = m as unknown as Manifestler;
  const ag = sahteAg((i) => {
    const sayfa = sayfaVer(i.url);
    return sayfa === undefined ? new Response("yok", { status: 404 }) : html(sayfa);
  });
  const depo = new Map<string, { deger: string; metadata: unknown }>();
  const saat = { simdi: () => Date.UTC(2026, 11, 26, 6, 0, 0), bekle: () => new Promise<void>(() => undefined) };
  let arkaPlan: Promise<unknown>[] = [];
  const baglam = {
    env: {
      KUNYE_KV: {
        get: async (k: string) => depo.get(k)?.deger ?? null,
        getWithMetadata: async (k: string) => ({ value: depo.get(k)?.deger ?? null, metadata: depo.get(k)?.metadata ?? null }),
        put: async (k: string, deger: string, secenek?: { metadata?: unknown }) => void depo.set(k, { deger, metadata: secenek?.metadata ?? null }),
      },
      HAM: { head: async () => null, put: async () => ({}) },
    },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  const cagir = async (g: Govde) => {
    const r = await resmiVeri({ kaynak, ...g }, baglam);
    await Promise.all(arkaPlan);
    arkaPlan = [];
    return r;
  };
  return {
    sor: async (g: Govde = {}): Promise<Zarf> => {
      const r = await cagir(g);
      expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
      return Zarf.parse(r.structuredContent);
    },
    /** Girdi hatasının iletisi. */
    hata: async (g: Govde): Promise<string> => {
      const r = await cagir(g);
      expect(r.isError, JSON.stringify(r)).toBe(true);
      return (r.content[0] as { text: string }).text;
    },
    /** Siteye giden istekler, yöntemiyle; okuyunca sıfırlanır. */
    istekler: (): string[] => ag.istekler.splice(0).map((i) => `${i.yontem} ${i.url}`),
  };
}

export const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
export const kimlikler = (z: Zarf): unknown[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null));
