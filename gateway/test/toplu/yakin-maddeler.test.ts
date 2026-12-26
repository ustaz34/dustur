// `toplu_sorgu` içinde yakın madde üretilmez (konu araması tasarımı A7): iş satırının böyle bir alanı yoktur, notu ve ikinci arşiv araması da olmaz. `mevzuat_ara`nın kendi davranışı `mevzuat-yakin-maddeler.test.ts`tedir.
// Konu sözlüğü ve kenar başlıkları gerçektir; arşiv, istenirse kanunun öbür maddelerini de verir.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { YAKIN_NOTU, YENIDEN_ARAMA_NOTU } from "../../src/araclar/yakin-maddeler";
import type { ArsivMevzuatAraGirdisi, MevzuatKolu } from "../../src/arsiv/mevzuat-kolu";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arsivKanunu, arsivSahtesi, denetle, duzen, satiri, type Duzen, type Kanun } from "./duzen";

/** `mevzuatAraZarfi`nin toplu işten aldığı üçüncü değişken, çağrı sırasıyla. */
const secenekler = vi.hoisted(() => ({ gelen: [] as unknown[] }));
vi.mock("../../src/araclar/mevzuat", async (asil) => {
  const gercek = await asil<typeof import("../../src/araclar/mevzuat")>();
  return {
    ...gercek,
    mevzuatAraZarfi: (...a: Parameters<typeof gercek.mevzuatAraZarfi>) => {
      secenekler.gelen.push(a[2]);
      return gercek.mevzuatAraZarfi(...a);
    },
  };
});
vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a),
  arsivMevzuatGetir: async () => ({ tur: "yok" }),
}));

beforeEach(() => {
  secenekler.gelen = [];
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const TBK: Kanun = { no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["343", "344", "345", "649"] };
const KANUN_DILI = "kira bedelinin belirlenmesi";
const KULLANILMADI = "kanun_dili kullanılmadı: bu araçta yakın madde verilmez, mevzuat_ara ile sorun";

/** İşi koşturur. `arsivde`: arşiv konuyu bir maddede buluyor. */
async function kos(g: Record<string, unknown>, arsivde: boolean): Promise<{ z: Zarf; d: Duzen; arsivIstekleri: ArsivMevzuatAraGirdisi[] }> {
  const d = duzen({ kanunlar: [TBK] });
  const arsivIstekleri: ArsivMevzuatAraGirdisi[] = [];
  d.arsiv.mevzuatKolu = async (_, istek) => {
    const { kanunIci } = istek as ArsivMevzuatAraGirdisi;
    arsivIstekleri.push(istek as ArsivMevzuatAraGirdisi);
    const kol: MevzuatKolu = { ogeler: arsivde ? [arsivKanunu("6098", TBK.ad, "343")] : [], uyarilar: [], notlar: [], basarisiz: null, ...(kanunIci === true ? { kanunIci: new Map([["tr://kanun/6098", ["343", "347"]]]) } : {}) };
    return kol;
  };
  const z = await topluYurut(d.ctx, g as never);
  denetle(z, g);
  return { z, d, arsivIstekleri };
}
/** İşin notları: satırında, içeriksiz yanıtta (satır yazılamaz) işin adıyla zarfta. */
const notlari = (z: Zarf): string[] => (z.sonuclar.length > 0 ? satiri(z, "k1").notlar : z.sorgu_yorumu.notlar.map((n) => n.replace(/^k1: /u, "")));
const notsuz = (z: Zarf): unknown => ({ ...z, sonuclar: z.sonuclar.map((s) => ({ ...s, notlar: [] })), sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [] } });
const arama = (girdi: Record<string, unknown>) => ({ aramalar: [{ ad: "k1", arac: "mevzuat_ara", girdi }] });

/** Aramanın toplu işteki yolları → `mevzuatAraZarfi`nin kaç kez çağrıldığı. */
const YOLLAR: readonly [string, Record<string, unknown>, boolean, number][] = [
  ["arşivde bulunan konu", { ifade: "kira tespit davası" }, true, 2], // ikincisi arşivsiz koşudur: canlı kolun notlarını ayırır
  ["arşivde bulunmayan konu", { ifade: "kira tespit davası" }, false, 2],
  ["olağan yoldan aranan konu", { ifade: "kira tespit kararı" }, true, 1],
];

test("toplu_yaniti_degismez", async () => {
  const isler: readonly (readonly [string, Record<string, unknown>, boolean, number])[] = [
    ...YOLLAR.map(([ad, girdi, arsivde, cagri]) => [ad, arama(girdi), arsivde, cagri] as const),
    ["tutmayan atıfın adayı", { atiflar: [{ ad: "a1", atif: "TBK m. 950", konu: "kira tespit davası" }] }, true, 2],
  ];
  for (const [ad, g, arsivde, cagri] of isler) {
    secenekler.gelen = [];
    const { z, arsivIstekleri } = await kos(g, arsivde);
    const yanit = JSON.stringify(z);
    for (const soz of ["yakin_maddeler", YAKIN_NOTU, YENIDEN_ARAMA_NOTU]) expect(yanit, ad).not.toContain(soz);
    expect(arsivIstekleri.length, ad).toBeGreaterThan(0);
    for (const istek of arsivIstekleri) expect(istek, ad).not.toHaveProperty("kanunIci");
    expect(secenekler.gelen, ad).toEqual(Array(cagri).fill({ yakinMaddeler: false }));
  }
});

// Sessiz kalsaydı ajan kanundaki adla da arandığını sanırdı.
test("toplu_icindeki_kanun_dili_soylenir", async () => {
  for (const [ad, girdi, arsivde] of YOLLAR) {
    const yalin = await kos(arama(girdi), arsivde);
    const dilli = await kos(arama({ ...girdi, kanun_dili: KANUN_DILI }), arsivde);
    expect(notlari(dilli.z), ad).toContain(KULLANILMADI);
    // İkinci arama yok: ne arşive ne kaynağa yalın işten çok istek gider.
    expect(dilli.arsivIstekleri, ad).toEqual(yalin.arsivIstekleri);
    expect(dilli.d.bekci.izler, ad).toEqual(yalin.d.bekci.izler);
    // Yanıtın gerisi aynıdır.
    expect(notlari(dilli.z).filter((n) => n !== KULLANILMADI), ad).toEqual(notlari(yalin.z));
    expect(notsuz(dilli.z), ad).toEqual(notsuz(yalin.z));
  }
});
