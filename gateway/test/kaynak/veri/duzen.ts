// Resmî veri kaynağının uçtan uca düzeni: `resmi_veri` aracı, kapının çağrı katmanı ve kayıtlı uyarlayıcı gerçektir; ağ, saat ve KV sahtedir. Kaynak yalnız burada etkinleştirilir.

import { expect } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { CagriIstegi } from "../../../src/bekci";
import "../../../src/kaynak/adaptorler/index";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { GERCEK_SAAT } from "../../../src/saat";
import { manifestler as gercekManifestler, type Manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Belge, ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { istemciYap, sahteAg, type SahteIsleyici } from "../yardimci";

export type VeriKaynagi = "ab_baskanligi" | "tufe" | "cte_istatistik" | "disisleri_arsiv" | "izmir_acik_veri" | "tbmm";
export type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: ResmiVeri[] };

/** Kayıtlı uyarlayıcının işlemi, gerçek manifestle. */
export function cagir(kaynak: VeriKaynagi, yanit: Response): { ara: () => Promise<Liste>; getir: (govde: { kimlik: string; adres: string }) => Promise<Belge> } {
  const { istemci } = istemciYap(kaynak, yanit);
  const { islemler } = adaptorBul(kaynak)!;
  return { ara: () => islemler["ara"]!(istemci, {}) as Promise<Liste>, getir: (govde) => islemler["getir"]!(istemci, govde) as Promise<Belge> };
}

/** Aracı çağıran işlev ve giden istekler. */
export function aracDuzeni(kaynak: VeriKaynagi, isleyici: SahteIsleyici, simdi?: string): { sor: (girdi?: Record<string, unknown>) => Promise<Zarf>; adresler: () => string[] } {
  const manifestler = structuredClone(gercekManifestler) as Manifestler;
  Object.assign((manifestler.kaynaklar as unknown as Record<string, object>)[kaynak]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const ag = sahteAg(isleyici);
  const ctx = {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi) =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async () => ({ devre: "kapali", son_kanarya: {} }),
    }),
    arkaPlan: () => undefined,
    arsiv: null,
    ...(simdi === undefined ? {} : { saat: { ...GERCEK_SAAT, simdi: () => Date.parse(simdi) } }),
  } as unknown as AracBaglami;
  return {
    sor: async (girdi = {}) => {
      const r = await resmiVeri({ kaynak, ...girdi }, ctx);
      expect((r as { isError?: boolean }).isError ?? false, JSON.stringify(r)).toBe(false);
      return Zarf.parse(r.structuredContent);
    },
    adresler: () => ag.istekler.map((i) => i.url),
  };
}

export const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
