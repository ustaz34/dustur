// `kimlik_dogrulanamadi` uyarısı ajanın gördüğü yanıta ulaşır: araç → federasyon → gerçek uyarlayıcı → sahte `fetch`. Manifest gerçektir, yalnız `durum` ve `hiz` burada yazılır; belgeler uydurmadır, ağ yok.
// Künye depoya önceden konur: liste taraması bu dosyanın konusu değildir.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { kararGetirZarfi } from "../../../src/araclar/karar";
import { topluSorguZarfi } from "../../../src/araclar/toplu-sorgu";
import type { BekciDurumu, CagriIstegi } from "../../../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { kunyeKaydet } from "../../../src/kunye-onbellek";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../../../src/manifestler";
import type { CagriSonucu, KurumBelgesi, TopluIs } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { pdfKur } from "../pdf-kur";
import { bayt, sahteAg } from "../yardimci";

const UYARI = "kimlik_dogrulanamadi";
const BELGELER = {
  cigm: { kimlik: "cigm:169", sayi: "169", adres: "https://cigm.adalet.gov.tr/Resimler/SayfaDokuman/20012026110004.pdf", taniyan: "No: 169" },
  arabuluculuk: { kimlik: "arabuluculuk:2025", sayi: "2025", adres: "https://adb.adalet.gov.tr/Resimler/SayfaDokuman/01012025110001.pdf", taniyan: "2025 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ" },
} as const;
type Kurum = keyof typeof BELGELER;

/** `taniyan`: belgenin kendini tanıttığı satır. */
async function duzen(kurum: Kurum, taniyan: string): Promise<AracBaglami> {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const manifestler = m as unknown as Manifestler;
  const satirlar = ["T.C.", "ADALET BAKANLIĞI", taniyan, ...Array.from({ length: 40 }, (_, i) => `Örnek hükümler ${i + 1}: işlemler otuz gün içinde sonuçlandırılır.`)];
  const ag = sahteAg(() => bayt(pdfKur([{ metin: satirlar.map((t, i) => [50, 800 - 14 * i, t] as const) }])));
  const depo = new Map<string, string>();
  const env = {
    KUNYE_KV: {
      get: async (k: string) => depo.get(k) ?? null,
      getWithMetadata: async (k: string) => ({ value: depo.get(k) ?? null, metadata: null }),
      put: async (k: string, v: string) => void depo.set(k, v),
    },
    HAM: { head: async () => null, put: async () => ({}) },
  };
  const { kimlik, sayi, adres } = BELGELER[kurum];
  const ayar = listeAyari(kurum, manifestler)!;
  const kunye: KurumBelgesi = {
    tip: "kurum_belgesi",
    kaynak: kurum,
    kimlik,
    kurum: ayar.kurum,
    tur: ayar.belge_turu!,
    sayi,
    tarih: null,
    baslik: "Örnek belge",
    metin_durumu: "acilabilir",
    resmi_link: adres,
    tr_uri: `tr://kurul/${kurum}/${sayi}`,
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
  };
  await kunyeKaydet(env as never, [kunye]);
  return {
    env,
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: { simdi: () => Date.UTC(2026, 11, 25, 6, 0, 0), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: () => undefined,
    arsiv: null,
  } as unknown as AracBaglami;
}

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const GORUNUMLER = [
  ["full", { depth: "full" }],
  ["extract", { depth: "extract", sorgu: "otuz gün" }],
  ["skeleton", { depth: "skeleton" }],
  ["ilk sayfa", { depth: "full", max_tokens: 200 }],
] as const;

test.each((["cigm", "arabuluculuk"] as const).flatMap((kurum) => GORUNUMLER.map(([ad, girdi]) => [kurum, ad, girdi] as const)))("karar_getir, %s, %s: metin de uyarı da gelir", async (kurum, _ad, girdi) => {
  const { kimlik, taniyan } = BELGELER[kurum];
  const z = await kararGetirZarfi(await duzen(kurum, "Örnek açıklama"), { kimlik, ...girdi });
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik } }] });
  expect(z.belgeler[0]!.metin).not.toBe("");
  expect(z.uyari).toContain(UYARI);
  expect(z.agent_action_hint).toBe("proceed_with_caveat");
  expect((await kararGetirZarfi(await duzen(kurum, taniyan), { kimlik, ...girdi })).uyari).not.toContain(UYARI);
});

test("devam sayfası uyarıyı yeniden taşır", async () => {
  const baglam = await duzen("cigm", "Örnek açıklama");
  const g = { kimlik: "cigm:169", depth: "full", max_tokens: 200 };
  const devam_imleci = (await kararGetirZarfi(baglam, g)).belgeler[0]!.devam_imleci;
  expect(devam_imleci).toEqual(expect.any(String));
  expect((await kararGetirZarfi(baglam, { ...g, devam_imleci })).uyari).toContain(UYARI);
});

test.each(["cigm", "arabuluculuk"] as const)("toplu_sorgu, %s: uyarı hem zarfta hem işin satırındadır", async (kurum) => {
  const { kimlik, taniyan } = BELGELER[kurum];
  const sor = async (satir: string): Promise<Zarf> => Zarf.parse(await topluSorguZarfi(await duzen(kurum, satir), { belgeler: [{ ad: "b", kimlik }] }));
  const isi = (z: Zarf): TopluIs => z.sonuclar.find((s): s is TopluIs => s.tip === "toplu_is" && s.ad === "b")!;
  const z = await sor("Örnek açıklama");
  expect(z.belgeler).toHaveLength(1);
  expect(z.uyari).toContain(UYARI);
  expect(isi(z)).toMatchObject({ kosu: "tam", durum: "sonuc_var" });
  expect(isi(z).uyari).toContain(UYARI);
  const dogru = await sor(taniyan);
  expect([...dogru.uyari, ...isi(dogru).uyari]).not.toContain(UYARI);
});
