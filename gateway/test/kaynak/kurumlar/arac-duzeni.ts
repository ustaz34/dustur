// Tek bir liste kurumunun araçtan (`kurum_karari_ara`, `kurum_karari_getir`) uyarlayıcıya bütün yolu: gerçek manifest ve uyarlayıcı, sahte `fetch`. Manifestin yalnız `durum`u ve `hiz`ı değişir.

import { expect } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import type { AracBaglami } from "../../../src/araclar/baglam";
import { kurumKarariAra, kurumKarariGetir } from "../../../src/araclar/kurum-karari";
import type { BekciDurumu, CagriIstegi } from "../../../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import type { ListeBelgeAyari, ListeKurumu } from "../../../src/kurumlar";
import { manifestler as gercek, type Manifestler } from "../../../src/manifestler";
import type { CagriSonucu } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { sahteAg, type SahteIsleyici } from "../yardimci";

/** `ek`: yayımlanandan farklı sınanan ayar alanları (uyarlayıcı kayıtlı ayarı okur; araçların okuduğu değişir). `simdi`: aracın saati (uyarlayıcınınki gerçek saattir). */
export function aracDuzeni(kurum: ListeKurumu, site: SahteIsleyici, ek: Partial<ListeBelgeAyari> = {}, simdi: number = Date.UTC(2026, 11, 26, 6, 0, 0)) {
  const m = structuredClone(gercek) as unknown as { kaynaklar: Record<string, { genel_adaptor: object }> };
  Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  Object.assign(m.kaynaklar[kurum]!.genel_adaptor, ek);
  const manifestler = m as unknown as Manifestler;
  const ag = sahteAg(site);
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
    saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: () => undefined,
    arsiv: null,
  } as unknown as AracBaglami;
  const oku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    return Zarf.parse(r.structuredContent);
  };
  return {
    baglam,
    ara: async (g: Record<string, unknown> = {}): Promise<Zarf> => oku(await kurumKarariAra({ kurum, ...g }, baglam)),
    getir: async (karar_id: string): Promise<Zarf> => oku(await kurumKarariGetir({ kurum, karar_id }, baglam)),
    /** Siteye giden istekler: yöntem, adres ve form. */
    istekler: () => ag.istekler.map((i) => ({ yontem: i.yontem, url: i.url, form: i.govde === null ? null : Object.fromEntries(new URLSearchParams(new TextDecoder().decode(i.govde))) })),
  };
}

export const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
export const kimlikler = (z: Zarf): unknown[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null));
