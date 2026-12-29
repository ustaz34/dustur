// Boş aramanın kayma kuşkusu (kvkk, rtuk) kalır: araç → federasyon → gerçek uyarlayıcı → sahte `fetch`. Sayfalar sentetiktir; ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../src/araclar/baglam";
import { kurumKarariAra } from "../src/araclar/kurum-karari";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { ara as kvkkAdaptoru } from "../src/kaynak/adaptorler/kvkk";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import type { CagriSonucu } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { html, istemciYap, sahteAg } from "./kaynak/yardimci";

const SIMDI = Date.UTC(2026, 11, 24, 6, 0, 0);
const KAYMA = "ayristirma_kaymasi_olasi";

type Durum = "saglikli" | "bozuk" | "erisilemedi";
type Kurum = "kvkk" | "rtuk";
const kayit = (kaynak: string, durum: Durum, saatOnce = 2): BekciDurumu["son_kanarya"] => ({
  [kaynak]: { kaynak, zaman: new Date(SIMDI - saatOnce * 3_600_000).toISOString(), durum, toplam: 30 },
});

/** Boş sonuç sayfaları: kvkk'da bölüm var öğe yok; rtuk'ta form var satır yok, sayı yazmıyor. */
const BOS_KVKK = '<html><body><section class="members"></section></body></html>';
const BOS_RTUK = "<html><body><h1>Üst Kurul Kararları</h1><form><input name=KararMetin></form></body></html>";

function duzen(kurum: Kurum, sayfa: string, son_kanarya: BekciDurumu["son_kanarya"]): AracBaglami {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  for (const k of ["kvkk", "rtuk"]) Object.assign(m.kaynaklar[k]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const ag = sahteAg(() => html(sayfa));
  const saat: Saat = { simdi: () => SIMDI, bekle: () => new Promise<void>(() => undefined) };
  return {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler: m as unknown as Manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> => {
        if (kurum === "kvkk") return { tamam: true, veri: await kvkkAdaptoru(istemciYap("kvkk", () => html(sayfa)).istemci, i.govde as Record<string, unknown>) };
        return (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya }),
    }),
    saat,
    arkaPlan: () => undefined,
    arsiv: null,
  } as unknown as AracBaglami;
}

const ara = async (kurum: Kurum, sayfa: string, son_kanarya: BekciDurumu["son_kanarya"]): Promise<Zarf> => {
  const r = await kurumKarariAra({ kurum, sorgu: "olmayan" }, duzen(kurum, sayfa, son_kanarya));
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

/**
 * 200 ile dönen ama arama sonucu olmayan sayfalar. Kanarya liste sayfasını GET ile okur, arama yolunu (rtuk: POST formu, kvkk: `/search-decision`) ölçmez; iki sitenin gerçek «sonuç yok» sayfası kayıtlı değildir.
 * Bu yüzden sağlıklı kanarya kayma kuşkusunu düşürmez.
 */
const SAYFALAR = {
  bos_sonuc_bicimi_kvkk: BOS_KVKK,
  bos_sonuc_bicimi_rtuk: BOS_RTUK,
  bakim: "<html><body><h1>Bakım Çalışması</h1><p>Sitemiz geçici olarak hizmet dışıdır.</p></body></html>",
  engel: "<html><body><h1>Erişim Engellendi</h1><p>İsteğiniz güvenlik kuralına takıldı.</p></body></html>",
  guvenlik_kodu: '<html><body><form><img src="/kod.png" alt="güvenlik kodu"><input name="kod"></form></body></html>',
  bos_govde: "<html><body></body></html>",
  sunucu_hatasi: "<html><head><title>Runtime Error</title></head><body><h1>Server Error in '/' Application.</h1></body></html>",
  degismis_yapi: '<html><body><section class="members"><article><a href="/Icerik/1/uydurma-baslik">Uydurma başlık</a></article></section></body></html>',
} as const;

describe.each(["kvkk", "rtuk"] as const)("%s: 200 dönen boş sayfa, kanarya sağlıklı", (kurum) => {
  test.each(Object.entries(SAYFALAR))("%s: uyarısız «sonuç yok» denmez", async (_ad, sayfa) => {
    const z = await ara(kurum, sayfa, kayit(kurum, "saglikli"));
    if (z.durum === "sonuc_yok") expect(z.uyari).toContain(KAYMA);
    else expect(z.durum).toBe("kaynak_erisilemedi");
  });
});
