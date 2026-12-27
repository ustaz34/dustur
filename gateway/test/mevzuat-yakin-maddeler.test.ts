// `mevzuat_ara` yanıtındaki `yakin_maddeler` (konu araması, Görev 6): alan ne zaman yazılır, asıl yanıta ne yapmaz, `kanun_dili` ne olur. Düz Node: sahte bekçi (`sahte-mevzuat.ts`); arşiv kolu ve konu sözlüğü sahtedir.
// Listenin kendisi `yakin-maddeler.test.ts`te, gerçek D1'le bir örneği `arsiv/mevzuat-araclari.workers.test.ts`tedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { uyumKontrolZarfi, YANIT_BAYT_HEDEFI } from "../src/araclar/uyum";
import { YAKIN_NOTU, YENIDEN_ARAMA_NOTU } from "../src/araclar/yakin-maddeler";
import { ARSIV_KOLU_UYARILARI } from "../src/arsiv/ara";
import type { ArsivBaglami } from "../src/arsiv/baglam";
import { KOL_UYARILARI } from "../src/arsiv/kol-uyarilari";
import { MEVZUAT_ARA_BUTCESI_MS, type ArsivMevzuatAraGirdisi, type MevzuatKolu } from "../src/arsiv/mevzuat-kolu";
import type { CagriIstegi } from "../src/bekci";
import { ARAC_BUTCESI_MS, GirdiHatasi, type FederasyonBaglami, type FederasyonManifestleri } from "../src/federasyon";
import { manifestler } from "../src/manifestler";
import type { CagriSonucu, MevzuatKunye } from "../src/tipler";
import type { Zarf } from "../src/zarf";
import { belge, kunyeler, mevzuatAraDene, sahteBedesten, type Belge, type Ozel, type Yanit } from "./sahte-mevzuat";

const BOS: MevzuatKolu = { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
/** `dil`: `DIL` ifadesiyle yapılan ikinci aramanın kolu. */
const sahte = vi.hoisted(() => ({ istekler: [] as unknown[], sureler: [] as unknown[], kol: null as unknown, dil: null as unknown, sozlukHatasi: false, baslikHatasi: false, uzunBaslik: false }));
const DIL = "mal rejiminin tasfiyesi";
vi.mock("../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/mevzuat-kolu")>()),
  arsivMevzuatAra: async (_: unknown, istek: { ifade: string }, sure?: number) => {
    sahte.istekler.push(istek);
    sahte.sureler.push(sure);
    return istek.ifade === "mal rejiminin tasfiyesi" ? sahte.dil : sahte.kol;
  },
}));
vi.mock("../src/uretilen/konu-sozlugu.json?raw", async () => {
  const { ftsSorgusu } = await import("../src/arsiv/normal");
  const m = (madde_no: string) => ({ kimlik: "bedesten_mevzuat:103273", kanun: "6098", madde_no, tr_uri: `tr://kanun/6098/m${madde_no}` });
  const terimler = Object.fromEntries(["kira", "tespit"].map((s) => [s, ftsSorgusu(s).ifade!.split(" OR ")]));
  return { default: { kaynak: { yaml_sha256: "", tohum_sha256: "" }, terimler, girisler: [{ sozler: ["kira tespit"], maddeler: [m("344"), m("345")] }] } };
});
vi.mock("../src/konu-sozlugu", async (asil) => {
  const gercek = await asil<typeof import("../src/konu-sozlugu")>();
  return {
    ...gercek,
    sozlukEslestir: (ifade: string) => {
      if (sahte.sozlukHatasi) throw new Error("gizli ayrıntı");
      return gercek.sozlukEslestir(ifade);
    },
  };
});
vi.mock("../src/kenar-basliklari", async (asil) => {
  const gercek = await asil<typeof import("../src/kenar-basliklari")>();
  return {
    ...gercek,
    kenarBasligi: (kimlik: string, madde: string) => {
      if (sahte.baslikHatasi) throw new Error("gizli ayrıntı"); // sıkıştırılmış veri açılamadı
      return sahte.uzunBaslik ? "b".repeat(60) : gercek.kenarBasligi(kimlik, madde);
    },
  };
});

let hatalar: unknown[][];
beforeEach(() => {
  Object.assign(sahte, { istekler: [], sureler: [], kol: BOS, dil: BOS, sozlukHatasi: false, baslikHatasi: false, uzunBaslik: false });
  hatalar = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation((...a) => void hatalar.push(a));
});
afterEach(() => void vi.restoreAllMocks());

const SAAT = { simdi: () => Date.UTC(2026, 11, 24, 9), bekle: () => new Promise<void>(() => undefined) };
const bekle = (ms: number) => new Promise<void>((coz) => setTimeout(coz, ms));
const YONETMELIK = belge("77", "İLGİSİZ YÖNETMELİK", "kira tespit davası mal paylaşımı uzaklaştırma kararı", "YONETMELIK");
const TBK = belge("6098", "TÜRK BORÇLAR KANUNU", "kira tespit davası");
const CANLI = sahteBedesten([YONETMELIK]);
const DUSUK: CagriSonucu = { tamam: false, sebep: "zaman_asimi" };
const ara = (girdi: Record<string, unknown>, bedesten: Yanit = CANLI, ozel: Ozel = {}) => mevzuatAraDene(girdi, { bedesten }, { arsiv: true, saat: SAAT, ...ozel });
const kapali = (girdi: Record<string, unknown>, bedesten: Yanit = CANLI, ozel: Ozel = {}) => ara(girdi, bedesten, { ...ozel, secenek: { yakinMaddeler: false } });

const arsivKunyesi = (b: Belge, id: string, ...maddeler: string[]): MevzuatKunye => ({
  ...kunyeler([b])[0]!,
  kimlik: `bedesten_mevzuat:${id}`,
  kaynak_kolu: "arsiv_tohum",
  alinma_zamani: "2026-12-15T00:00:00+03:00",
  arsiv_skoru: 0.03,
  tamlik: "tam",
  ...(maddeler.length === 0 ? {} : { eslesen_maddeler: maddeler.map((m) => ({ madde_no: m, tr_uri: `tr://kanun/${b.mevzuat_no}/m${m}`, alinti: "…", skor: 0.03 })) }),
});
const TMK = belge("4721", "TÜRK MEDENİ KANUNU");
/** Arşivde TBK m. 343 eşleşti; m. 347 aynı kanunun öbür eşleşen maddesi. */
const TBK_KOLU: MevzuatKolu = { ...BOS, ogeler: [arsivKunyesi(TBK, "103273", "343")], kanunIci: new Map([["tr://kanun/6098", ["343", "347"]]]) };
const TMK_KOLU: MevzuatKolu = { ...BOS, ogeler: [arsivKunyesi(TMK, "103249", "236", "231")] };
const istekler = () => sahte.istekler as ArsivMevzuatAraGirdisi[];

const SOZLUK = [
  { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m344", baslik: "Kira bedeli / Belirlenmesi" },
  { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m345", baslik: "Kira bedeli / Dava açma süresi ve kararın etkisi" },
];
const M347 = { neden: "kanun_ici", kanun: "6098", maddeler: "347 Bildirim yoluyla / Genel olarak" };
/** Yeni alan ve iki notu çıkarılmış zarf. */
const alansiz = ({ yakin_maddeler: _, ...z }: Zarf): unknown => ({ ...z, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: z.sorgu_yorumu.notlar.filter((n) => n !== YAKIN_NOTU && n !== YENIDEN_ARAMA_NOTU) } });

describe("alan ne zaman yazılır", () => {
  test("konu aramasının 1. sayfasında: sözlük ve kanunun öbür maddeleri; alan `sonuclar`dan hemen sonra", async () => {
    sahte.kol = TBK_KOLU;
    for (const g of [{ ifade: "kira tespit davası" }, { ifade: "kira tespit davası", icerik: true }, { ifade: "kira tespit davası", tur: "Kanun" }, { ifade: "kira tespit kararı" }]) {
      const { zarf } = await ara(g);
      expect(zarf.yakin_maddeler, JSON.stringify(g)).toEqual([...SOZLUK, M347]);
      const alanlar = Object.keys(zarf);
      expect(alanlar[alanlar.indexOf("sonuclar") + 1]).toBe("yakin_maddeler");
    }
  });

  test("alan_yoksa_bayt_bayt_ayni: aday yok, kanunun haritası yok, ad araması, kanunuyla yazılan konu, 2. sayfa", async () => {
    const adaysiz: MevzuatKolu = { ...TBK_KOLU, kanunIci: new Map([["tr://kanun/6098", ["343", "gecici_1"]]]) };
    const haritasiz: MevzuatKolu = { ...TBK_KOLU, kanunIci: new Map([["tr://kanun/9999", ["1"]]]) }; // kanunu kenar başlığı ya da anlam araması öne çıkardı
    for (const [g, bedesten, kol] of [
      [{ ifade: "mal paylaşımı" }, CANLI, adaysiz],
      [{ ifade: "mal paylaşımı" }, CANLI, haritasiz],
      [{ ifade: "mal paylaşımı" }, sahteBedesten([]), BOS],
      [{ ifade: "Türk Borçlar Kanunu" }, sahteBedesten([TBK]), TBK_KOLU],
      [{ ifade: "kira tespit davası", mevzuat_no: "6098" }, sahteBedesten([TBK]), TBK_KOLU],
      [{ ifade: "TBK kira tespiti" }, sahteBedesten([TBK]), TBK_KOLU],
      [{ ifade: "Olmayan Kira Tespit Kanunu" }, sahteBedesten([]), TBK_KOLU], // canlıda yok: arşivin madde araması yine de çalışır
      [{ ifade: "kira tespit davası", sayfa: 2, boyut: 1 }, sahteBedesten([YONETMELIK, TBK]), TBK_KOLU],
    ] as const) {
      sahte.kol = kol;
      const { zarf } = await ara(g, bedesten);
      expect("yakin_maddeler" in zarf, JSON.stringify(g)).toBe(false);
      expect(JSON.stringify(zarf), JSON.stringify(g)).toBe(JSON.stringify((await kapali(g, bedesten)).zarf));
    }
    expect(hatalar).toEqual([]);
  });

  test("dislanan_soz_ve_kanun_disi_tur_listeyi_susturur", async () => {
    expect((await ara({ ifade: "kira -tespit" })).zarf).not.toHaveProperty("yakin_maddeler");
    sahte.kol = TBK_KOLU;
    for (const tur of ["Yönetmelik", "KHK", "Uydurma Tür"]) expect((await ara({ ifade: "kira tespit davası", tur })).zarf, tur).not.toHaveProperty("yakin_maddeler");
    for (const tur of ["Kanun", "KANUN", "Kanunlar"]) expect((await ara({ ifade: "kira tespit davası", tur })).zarf.yakin_maddeler, tur).toEqual([...SOZLUK, M347]);
  });

  test("sonuc_yokta_yalniz_sozluk: hiç kayıt çıkmasa da sözlük maddeyi bilebilir, arşiv kapalıyken de", async () => {
    for (const arsiv of [true, false]) {
      const { zarf } = await ara({ ifade: "kira tespit davası" }, sahteBedesten([]), { arsiv });
      expect(zarf).toMatchObject({ durum: "sonuc_yok", sonuclar: [], yakin_maddeler: SOZLUK });
      expect(zarf.sorgu_yorumu.notlar.slice(-2)).toEqual([YAKIN_NOTU, YENIDEN_ARAMA_NOTU]);
    }
  });

  test("kaynak_erisilemedi_alansiz: canlı düşük, arşiv boş; arşiv sonuç verdiyse alan yazılır", async () => {
    const { zarf } = await ara({ ifade: "kira tespit davası" }, DUSUK);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(JSON.stringify(zarf)).toBe(JSON.stringify((await kapali({ ifade: "kira tespit davası" }, DUSUK)).zarf));
    expect(hatalar).toEqual([]); // hiç üretilmedi: sözleşmenin reddettiği bir liste kurulup atılmadı
    sahte.kol = TBK_KOLU;
    expect((await ara({ ifade: "kira tespit davası" }, DUSUK)).zarf).toMatchObject({ durum: "sonuc_var", yakin_maddeler: [...SOZLUK, M347] });
  });
});

describe("asıl yanıt", () => {
  test("sonuclar_uyari_ve_ipucu_degismez: alan ve iki not çıkarılınca yanıt, alanın üretilmediği yanıttır", async () => {
    const yedi = Array.from({ length: 7 }, (_, i) => arsivKunyesi(belge(`${9001 + i}`, `${i + 1}. KANUN`), `${i + 1}`, "1"));
    const anlamla = arsivKunyesi(TMK, "103249", "236");
    const kollar: MevzuatKolu[] = [
      TBK_KOLU,
      { ...TBK_KOLU, ogeler: [...yedi, ...TBK_KOLU.ogeler], uyarilar: ["arsiv_kolu_hata/kota"], notlar: ["kolun notu"], kanunIci: new Map(yedi.map((k) => [k.tr_uri!, ["1", "2"]])) },
      { ...TBK_KOLU, ogeler: [...TBK_KOLU.ogeler, anlamla], yalnizAnlam: { ogeler: [anlamla], kesildi: false } },
      { ...BOS, uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"] },
    ];
    for (const kol of kollar) {
      sahte.kol = kol;
      for (const bedesten of [CANLI, sahteBedesten([TBK, YONETMELIK]), sahteBedesten([])]) {
        const { zarf } = await ara({ ifade: "kira tespit davası" }, bedesten);
        expect(zarf.yakin_maddeler!.length).toBeGreaterThan(0);
        expect(JSON.stringify(alansiz(zarf))).toBe(JSON.stringify((await kapali({ ifade: "kira tespit davası" }, bedesten)).zarf));
      }
    }
  });

  test("uretim_hatasi_aramayi_bozmaz: yanıt alansız döner, günlüğe yalnız olayın adı yazılır", async () => {
    Object.assign(sahte, { sozlukHatasi: true, kol: TBK_KOLU });
    const { zarf } = await ara({ ifade: "kira tespit davası" });
    expect(hatalar).toEqual([[JSON.stringify({ olay: "yakin_madde_hatasi" })]]);
    expect(JSON.stringify(zarf)).toBe(JSON.stringify((await kapali({ ifade: "kira tespit davası" })).zarf));
    // `kanun_dili` de boşa gitti: ajan arandığını ama madde gelmediğini bilir.
    sahte.dil = TMK_KOLU;
    expect((await ara({ ifade: "kira tespit davası", kanun_dili: DIL })).notlar("kanun_dili")).toEqual(["kanun_dili yeni madde eklemedi"]);
  });

  test("kenar_basligi_hatasi_aramayi_bozmaz: başlık verisi açılamazsa yanıt alansızdır, hata içeriği yazılmaz", async () => {
    Object.assign(sahte, { baslikHatasi: true, kol: TBK_KOLU });
    const { zarf } = await ara({ ifade: "kira tespit davası" });
    expect(hatalar).toEqual([[JSON.stringify({ olay: "yakin_madde_hatasi" })]]);
    expect(JSON.stringify(zarf)).toBe(JSON.stringify((await kapali({ ifade: "kira tespit davası" })).zarf));
  });

  test("sözleşmeye uymayan öge (altı haneli kanun numarası) yanıtı düşürmez", async () => {
    const bozuk = arsivKunyesi(belge("123456", "BOZUK NUMARALI KANUN"), "9", "1");
    sahte.kol = { ...BOS, ogeler: [bozuk], kanunIci: new Map([["tr://kanun/123456", ["2"]]]) };
    const { zarf } = await ara({ ifade: "mal paylaşımı" });
    expect(JSON.stringify(zarf)).toBe(JSON.stringify((await kapali({ ifade: "mal paylaşımı" })).zarf));
    expect(hatalar).toEqual([[JSON.stringify({ olay: "yakin_madde_hatasi" })]]);
  });

  test("alan asıl yanıtı boyut sınırından (24 KiB) aşırıyorsa sondan kısalır ya da yazılmaz, not söyler; asıl yanıt sınırı kendisi aşıyorsa alan olduğu gibi yazılır", async () => {
    const KISALDI = "yakin_maddeler yanıt boyut sınırına (24 KiB) sığmadı, kısaltıldı; hepsi için boyut'u küçültün";
    const YAZILMADI = "yakin_maddeler yanıt boyut sınırına (24 KiB) sığmadı, yazılmadı; görmek için boyut'u küçültün";
    const bayt = (z: unknown): number => new TextEncoder().encode(JSON.stringify(z)).length;
    sahte.uzunBaslik = true;
    const uc = [arsivKunyesi(TBK, "103273", "9"), arsivKunyesi(TMK, "103249"), arsivKunyesi(belge("6102", "TÜRK TİCARET KANUNU"), "103039")];
    const kanunIci = new Map(uc.map((k) => [k.tr_uri!, Array.from({ length: 10 }, (_, i) => `${401 + i}`)]));
    /** Asıl yanıt (alansız) tam `hedef` bayt. */
    const dene = async (hedef: number, ek: { ifade?: string; kanun_dili?: string } = {}, uyarilar: string[] = []) => {
      const kur = (dolgu: number): MevzuatKolu => ({ ...BOS, kanunIci, uyarilar, ogeler: [{ ...uc[0]!, eslesen_maddeler: [{ ...uc[0]!.eslesen_maddeler![0]!, alinti: "a".repeat(dolgu) }] }, ...uc.slice(1)] });
      const g = { ifade: "mal paylaşımı", ...ek };
      sahte.kol = kur(0);
      sahte.kol = kur(hedef - bayt((await kapali({ ifade: g.ifade })).zarf));
      const asil = (await kapali({ ifade: g.ifade })).zarf;
      expect(bayt(asil)).toBe(hedef);
      const { zarf } = await ara(g);
      expect(zarf.sonuclar).toEqual(asil.sonuclar);
      return { nedenler: (zarf.yakin_maddeler ?? []).map((y) => y.neden), kanunlar: (zarf.yakin_maddeler ?? []).map((y) => (y as { kanun: string }).kanun), boy: bayt(zarf), ek: zarf.sorgu_yorumu.notlar.slice(asil.sorgu_yorumu.notlar.length), var_: "yakin_maddeler" in zarf };
    };
    const NOTLAR = [YAKIN_NOTU, YENIDEN_ARAMA_NOTU];
    const sigan = await dene(YANIT_BAYT_HEDEFI - 2_600);
    expect(sigan).toMatchObject({ kanunlar: ["6098", "4721", "6102"], ek: NOTLAR });
    const kisalan = await dene(YANIT_BAYT_HEDEFI - 2_000);
    expect(kisalan).toMatchObject({ kanunlar: ["6098", "4721"], ek: [...NOTLAR, KISALDI] });
    expect(await dene(YANIT_BAYT_HEDEFI - 1_200)).toMatchObject({ kanunlar: ["6098"], ek: [...NOTLAR, KISALDI] });
    const dusen = await dene(YANIT_BAYT_HEDEFI - 500);
    expect(dusen).toMatchObject({ var_: false, ek: [YAZILMADI] });
    for (const { boy } of [sigan, kisalan, dusen]) expect(boy).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(await dene(YANIT_BAYT_HEDEFI - 20)).toMatchObject({ var_: false, ek: [YAZILMADI] }); // not, kendisi sınırı aşırsa da yazılır
    expect(await dene(YANIT_BAYT_HEDEFI + 1)).toMatchObject({ kanunlar: ["6098", "4721", "6102"], ek: NOTLAR }); // asıl yanıt zaten aşıyor
    // `kanun_dili`nin kendi notu da sınıra girer: başlamadıysa nedeni, başladıysa sonucu.
    for (const [uyarilar, not] of [[["arsiv_kolu_atlandi/okuma_kotasi"], "kanun_dili kullanılmadı: arşiv araması tamamlanmadı"], [[], "kanun_dili yeni madde eklemedi"]] as const) {
      const boylar = new Set<number>();
      for (let bos = 500; bos <= 2_700; bos += 50) {
        const { boy, kanunlar, ek } = await dene(YANIT_BAYT_HEDEFI - bos, { kanun_dili: "mal rejiminin tasfiyesi" }, [...uyarilar]);
        expect(boy, `${not} ${bos}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
        expect(ek.filter((n) => n.startsWith("kanun_dili")), String(bos)).toEqual([not]);
        boylar.add(kanunlar.length);
      }
      expect([...boylar]).toEqual([0, 1, 2, 3]);
    }
    // Dışlama notu ancak yazılan listede `kanun_dili` maddesi varsa: alan düşmüşse ya da o madde kesilmişse yoktur.
    sahte.dil = TMK_KOLU;
    const gorulen = new Set<string>();
    for (let bos = 100; bos <= 3_200; bos += 50) {
      const { nedenler, ek } = await dene(YANIT_BAYT_HEDEFI - bos, { ifade: "kira tespit davası", kanun_dili: `${DIL} -miras` });
      const var_ = nedenler.includes("kanun_dili");
      expect(ek.some((n) => n.startsWith("kanun_dili araması dışlamayı")), String(bos)).toBe(var_);
      expect(ek, String(bos)).not.toContain("kanun_dili yeni madde eklemedi"); // ekledi, sığmadı
      gorulen.add(nedenler.length === 0 ? "yazılmadı" : var_ ? "var" : "kesildi");
    }
    expect([...gorulen]).toEqual(["yazılmadı", "kesildi", "var"]);
  });

  test("ek_maddelerin_boyu: üç kanun, onar madde, 60 karakterlik başlıklarla en çok 2.200 karakter", async () => {
    sahte.uzunBaslik = true;
    const uc = [arsivKunyesi(TBK, "103273"), arsivKunyesi(TMK, "103249"), arsivKunyesi(belge("6102", "TÜRK TİCARET KANUNU"), "103039")];
    sahte.kol = { ...BOS, ogeler: uc, kanunIci: new Map(uc.map((k) => [k.tr_uri!, Array.from({ length: 20 }, (_, i) => `${401 + i}`)])) };
    const { zarf } = await ara({ ifade: "mal paylaşımı" });
    expect(zarf.yakin_maddeler).toHaveLength(3);
    const boy = JSON.stringify({ yakin_maddeler: zarf.yakin_maddeler }).length;
    expect(boy).toBeGreaterThan(2_000); // sınır gerçekten sınanıyor
    expect(boy).toBeLessThanOrEqual(2_200);
  });
});

describe("arşive giden istek", () => {
  test("`kanunIci` yalnız alanın yazılabileceği aramada istenir", async () => {
    sahte.kol = TBK_KOLU;
    const istenen = async (calistir: () => Promise<unknown>): Promise<unknown[]> => {
      sahte.istekler = [];
      await calistir();
      return istekler().map((i) => ("kanunIci" in i ? i.kanunIci : "yok"));
    };
    for (const g of [{ ifade: "kira tespit davası" }, { ifade: "uzaklaştırma kararı" }, { ifade: "uzaklaştırma kararı", icerik: true }, { ifade: "kira tespit davası", tur: "Kanun" }]) {
      expect(await istenen(() => ara(g)), JSON.stringify(g)).toEqual([true]);
      expect(await istenen(() => kapali(g)), JSON.stringify(g)).toEqual(["yok"]);
    }
    expect(await istenen(() => ara({ ifade: "kira tespit davası", tur: "Yönetmelik" }))).toEqual(["yok"]);
    expect(await istenen(() => ara({ ifade: "TBK kira tespiti" }, sahteBedesten([TBK])))).toEqual(["yok"]);
    expect(await istenen(() => ara({ ifade: "Olmayan Kanunu" }, sahteBedesten([])))).toEqual(["yok"]);
    expect(await istenen(() => ara({ ifade: "Türk Borçlar Kanunu", icerik: true }, sahteBedesten([TBK])))).toEqual(["yok"]);
  });

  test("uyum araçlarının işaretçi araması alanı üretmez: kanunun öbür maddeleri istenmez", async () => {
    const ctx: FederasyonBaglami = {
      env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } as unknown as KVNamespace, HAM: {} as R2Bucket },
      manifestler: manifestler as unknown as FederasyonManifestleri,
      bekci: () => ({ cagir: async () => ({ tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } }), durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
      saat: SAAT,
      arsiv: {} as ArsivBaglami,
    };
    await uyumKontrolZarfi(ctx, { profil: { log_tutma: true }, isaretci: true });
    expect(istekler().map((i) => i.ifade)).toEqual(["İnternet Ortamında Yapılan Yayınların Düzenlenmesi"]); // konu sayılan işaretçi
    expect(istekler()[0]).not.toHaveProperty("kanunIci");
  });
});

describe("notlar ve kanun_dili", () => {
  test("notlar: alan yazılınca en sonda iki cümle; kanun_dili verilince yalnız ilki", async () => {
    sahte.kol = TBK_KOLU;
    const ikisi = (await ara({ ifade: "kira tespit davası" })).zarf.sorgu_yorumu.notlar;
    expect(ikisi.slice(-2)).toEqual(["Konuya yakın olabilecek maddeler; mevzuat_getir ile açmadan dayanak göstermeyin.", "Doğru madde yoksa konunun kanundaki adıyla yeniden arayın."]);
    sahte.dil = TMK_KOLU;
    const r = await ara({ ifade: "kira tespit davası", kanun_dili: DIL });
    expect(r.zarf.sorgu_yorumu.notlar.at(-1)).toBe(YAKIN_NOTU);
    expect(r.zarf.sorgu_yorumu.notlar).not.toContain(YENIDEN_ARAMA_NOTU);
    expect(r.notlar("kanun_dili")).toEqual([]);
    expect(r.zarf.yakin_maddeler).toEqual([
      ...SOZLUK,
      { neden: "kanun_dili", tr_uri: "tr://kanun/4721/m236", baslik: "Artık değere katılma / Kanuna göre" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/4721/m231", baslik: "Eşlerin paylarının hesaplanması / Artık değer" },
      M347,
    ]);
  });

  test("kanun_dili_asil_arama_bitince_baslar: canlı kaynak beklenirken; canlıya ek istek gitmez", async () => {
    let ilkIstekte = -1;
    /** Canlı yanıt ikinci arama başlayana kadar gelmez (en çok 2 sn). */
    const bekleten = (istek: CagriIstegi): CagriSonucu =>
      (async () => {
        for (let i = 0; i < 200 && istekler().length < 2; i++) await bekle(10);
        ilkIstekte = istekler().length;
        return CANLI(istek);
      })() as unknown as CagriSonucu;
    const r = await ara({ ifade: "mal paylaşımı", kanun_dili: ` ${DIL} -miras ` }, (istek, sira) => (sira === 1 ? bekleten(istek) : CANLI(istek)));
    expect(ilkIstekte).toBe(2);
    expect(istekler()).toEqual([{ ifade: "mal paylaşımı", boyut: 10, kanunIci: true }, { ifade: DIL, boyut: 10 }]);
    expect(r.istekler).toEqual((await ara({ ifade: "mal paylaşımı" })).istekler);
    // «karar» konu mu, ancak canlı yanıttan sonra belli olur: ikinci arama o zaman başlar.
    sahte.istekler = [];
    await ara({ ifade: "uzaklaştırma kararı", kanun_dili: DIL, icerik: true }, (istek, sira) => (sira === 1 && (ilkIstekte = istekler().length), CANLI(istek)));
    expect([ilkIstekte, istekler().map((i) => i.ifade)]).toEqual([1, ["uzaklaştırma kararı", DIL]]);
    sahte.istekler = [];
    await ara({ ifade: "İthalat Rejimi Kararı", kanun_dili: DIL }, sahteBedesten([belge("3350", "İTHALAT REJİMİ KARARI", "", "CB_KARAR")]));
    expect(istekler()).toEqual([]); // adıyla bulundu: konu değil
    // Tür süzgeci ikinci aramada da geçerlidir.
    await ara({ ifade: "mal paylaşımı", kanun_dili: DIL, tur: "Kanun" });
    expect(istekler().map((i) => [i.turSuzgeci!(kunyeler([TMK])[0]!), i.turSuzgeci!(kunyeler([YONETMELIK])[0]!)])).toEqual([[true, false], [true, false]]);
  });

  test("asıl arama sürerken ikinci arama başlamaz; asıl arama tamamlanmadıysa hiç başlamaz ve asıl yanıt kanun_dili'siz yanıtla aynıdır", async () => {
    const asilYanit = (z: Zarf): unknown => ({ ...(alansiz(z) as Zarf), sorgu: null, sorgu_yorumu: { notlar: z.sorgu_yorumu.notlar.filter((n) => n !== YENIDEN_ARAMA_NOTU && !n.startsWith("kanun_dili ")) } });
    sahte.dil = TMK_KOLU;
    const konu = { ifade: "kira tespit davası" };
    const SURE: MevzuatKolu = { ...BOS, uyarilar: ["arsiv_kolu_hata/zaman_asimi"], basarisiz: "zaman_asimi" };
    /** Kelime araması bitmiştir: anlam araması koşamadı (günlük tavan, gömme bütçesi, Vectorize) ya da soğuk katman atlandı, kesildi. Öbür nedenlerin hiçbirinde ikinci arama başlamaz. */
    const BITTI = ["arsiv_kolu_hata/kota", "arsiv_kolu_hata/embed", "arsiv_kolu_hata/vektor", "arsiv_kolu_atlandi/soguk_desteklenmiyor", "arsiv_kolu_atlandi/soguk_tur", "arsiv_kolu_kesildi/soguk"];
    for (const [kol, baslar] of [
      [TBK_KOLU, true],
      ...[...ARSIV_KOLU_UYARILARI, ...KOL_UYARILARI].map((u) => [{ ...TBK_KOLU, uyarilar: [u] }, BITTI.includes(u)]),
      [{ ...BOS, uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"] }, false], // kelime araması hiç yapılmadı
      [{ ...TBK_KOLU, uyarilar: ["arsiv_kolu_hata/embed", "arsiv_kolu_hata/d1"] }, false],
      [{ ...TBK_KOLU, uyarilar: ["arsiv_kolu_hata/yeni_neden"] }, false], // bilinmeyen neden bitmiş sayılmaz
      [SURE, false],
    ] as [MevzuatKolu, boolean][]) {
      const ad = JSON.stringify(kol.uyarilar);
      let bitir: (k: MevzuatKolu) => void = () => undefined;
      sahte.kol = new Promise<MevzuatKolu>((coz) => (bitir = coz));
      sahte.istekler = [];
      let canliYaniti = 0;
      const soz = ara({ ...konu, kanun_dili: DIL }, (istek) => (canliYaniti++, CANLI(istek)));
      for (let i = 0; i < 200 && canliYaniti === 0; i++) await bekle(10); // canlı çağrı yüklü makinede geç başlar
      await bekle(5);
      expect(canliYaniti, ad).toBeGreaterThan(0);
      expect(istekler().map((i) => i.ifade), ad).toEqual([konu.ifade]); // canlı bitti, asıl arama sürüyor
      bitir(kol);
      const r = await soz;
      expect(istekler().map((i) => i.ifade), ad).toEqual(baslar ? [konu.ifade, DIL] : [konu.ifade]);
      expect(r.notlar("kanun_dili"), ad).toEqual(baslar ? [] : ["kanun_dili kullanılmadı: arşiv araması tamamlanmadı"]);
      expect((r.zarf.yakin_maddeler ?? []).some((y) => y.neden === "kanun_dili"), ad).toBe(baslar);
      sahte.kol = kol;
      expect(asilYanit(r.zarf), ad).toEqual(asilYanit((await ara(konu)).zarf));
    }
    // Kaynak da düşükse asıl neden yine arşivdir.
    sahte.kol = SURE;
    expect((await ara({ ...konu, kanun_dili: DIL }, DUSUK)).notlar("kanun_dili")).toEqual(["kanun_dili kullanılmadı: arşiv araması tamamlanmadı"]);
  });

  test("ikinci aramanın süresi çağrının kalan süresiyle sınırlıdır; yetmiyorsa başlamaz", async () => {
    Object.assign(sahte, { dil: TMK_KOLU });
    /** Asıl arama, çağrının bitmesine `kalan` ms varken biter. */
    const dene = async (kalan: number) => {
      let simdi = SAAT.simdi();
      sahte.kol = { then: (coz: (k: MevzuatKolu) => void) => ((simdi = SAAT.simdi() + ARAC_BUTCESI_MS - kalan), coz(TBK_KOLU)) };
      Object.assign(sahte, { istekler: [], sureler: [] });
      const r = await ara({ ifade: "kira tespit davası", kanun_dili: DIL }, CANLI, { saat: { ...SAAT, simdi: () => simdi } });
      return [sahte.sureler, r.notlar("kanun_dili"), (r.zarf.yakin_maddeler ?? []).map((y) => y.neden)];
    };
    const SURESIZ = undefined; // asıl arama kendi varsayılan süresiyle koşar
    const hepsi = ["sozluk", "sozluk", "kanun_dili", "kanun_dili", "kanun_ici"];
    expect(await dene(40_000)).toEqual([[SURESIZ, MEVZUAT_ARA_BUTCESI_MS], [], hepsi]);
    expect(await dene(4_000)).toEqual([[SURESIZ, 3_000], [], hepsi]); // son 1 sn yanıtın kurulmasına kalır
    expect(await dene(2_000)).toEqual([[SURESIZ, 1_000], [], hepsi]);
    for (const kalan of [1_999, 0, -5_000]) expect(await dene(kalan)).toEqual([[SURESIZ], ["kanun_dili kullanılmadı: süre yetmedi"], ["sozluk", "sozluk", "kanun_ici"]]);
  });

  test("kullanilmayan_kanun_dili_nedeniyle_soylenir: nedenler sırayla denenir, ilki yazılır; ikinci arama yapılmaz", async () => {
    sahte.dil = TMK_KOLU;
    const yanlis = { ifade: "Türk Borçlar Kanunu", kanun_dili: DIL, sayfa: 2, tur: "Yönetmelik" };
    const { sayfa: _s, ...sayfasiz } = yanlis;
    const { tur: _t, ...tursuz } = sayfasiz;
    const KAPALI: Ozel = { secenek: { yakinMaddeler: false } };
    for (const [neden, g, bedesten, ozel] of [
      ["arşiv bu ortamda kapalı", yanlis, CANLI, { ...KAPALI, arsiv: false }],
      ["bu araçta yakın madde verilmez, mevzuat_ara ile sorun", yanlis, CANLI, KAPALI],
      ["yalnız 1. sayfada kullanılır", yanlis, CANLI, {}],
      ["tur Kanun'u kapsamıyor", sayfasiz, CANLI, {}],
      ["yalnız konu aramasında kullanılır", tursuz, sahteBedesten([TBK]), {}],
      ["kaynak yanıt vermedi", { ifade: "mal paylaşımı", kanun_dili: DIL }, DUSUK, {}],
    ] as const) {
      sahte.istekler = [];
      const r = await ara(g, bedesten, ozel);
      expect(r.notlar("kanun_dili"), neden).toEqual([`kanun_dili kullanılmadı: ${neden}`]);
      expect(r.zarf, neden).not.toHaveProperty("yakin_maddeler");
      expect(istekler().filter((i) => i.ifade === DIL), neden).toHaveLength(neden === "kaynak yanıt vermedi" ? 1 : 0);
    }
    // Tek neden de yeter: konu aramasında 2. sayfa, başka tür, alanı üretmeyen çağıran, kapalı arşiv.
    const konu = { ifade: "kira tespit davası", kanun_dili: DIL };
    expect((await ara({ ...konu, sayfa: 2 })).notlar("kanun_dili")).toEqual(["kanun_dili kullanılmadı: yalnız 1. sayfada kullanılır"]);
    expect((await ara({ ...konu, tur: "Yönetmelik" })).notlar("kanun_dili")).toEqual(["kanun_dili kullanılmadı: tur Kanun'u kapsamıyor"]);
    expect((await kapali(konu)).notlar("kanun_dili")).toEqual(["kanun_dili kullanılmadı: bu araçta yakın madde verilmez, mevzuat_ara ile sorun"]);
    const arsivsiz = await ara(konu, CANLI, { arsiv: false });
    expect(arsivsiz.notlar("kanun_dili")).toEqual(["kanun_dili kullanılmadı: arşiv bu ortamda kapalı"]);
    expect(arsivsiz.zarf.yakin_maddeler).toEqual(SOZLUK); // sözlük arşiv istemez
    // Konu olmayan aramada arşiv de aranır, ama ikinci arama yapılmaz: okuma kotası boşuna harcanmaz.
    for (const [g, bedesten] of [
      [{ ifade: "TBK kira tespiti" }, sahteBedesten([TBK])],
      [{ ifade: "Türk Borçlar Kanunu", icerik: true }, sahteBedesten([TBK])],
      [{ ifade: "İthalat Rejimi Kararı", icerik: true }, sahteBedesten([belge("3350", "İTHALAT REJİMİ KARARI", "", "CB_KARAR")])],
    ] as const) {
      sahte.istekler = [];
      expect((await ara({ ...g, kanun_dili: DIL }, bedesten)).notlar("kanun_dili"), g.ifade).toEqual(["kanun_dili kullanılmadı: yalnız konu aramasında kullanılır"]);
      expect(istekler().length, g.ifade).toBeGreaterThan(0);
      expect(istekler().map((i) => i.ifade), g.ifade).not.toContain(DIL);
    }
  });

  test("kanun_dili kanun adı, kısaltma ya da madde ise ikinci arama yapılmaz; kanunun «tebliğ», «karar» geçen sözü aranır", async () => {
    const NEDEN = "kanun_dili kullanılmadı: kanun adı, numarası ya da madde okundu; konuyu bunlar olmadan yazın, madde biliniyorsa mevzuat_getir";
    sahte.kol = TBK_KOLU;
    const dene = async (kanun_dili: string) => {
      sahte.istekler = [];
      const r = await ara({ ifade: "kira tespit davası", kanun_dili });
      expect(r.zarf.yakin_maddeler, kanun_dili).toEqual([...SOZLUK, M347]); // sözlük ve kanun içi liste yerindedir
      return [istekler().length, r.notlar("kanun_dili")];
    };
    for (const s of ["TMK 236", "TBK 344", "TMK m. 236", "madde 236", "m.344", "4721", "4721 sayılı Kanun", "KVKK", "Türk Medeni Kanunu", "TMK mal rejiminin tasfiyesi", "İİK itirazın iptali", "tr://kanun/4721/m236", "TMK'ya göre tebliğ", "Tebligat Kanunu'na göre tebliğ"]) expect(await dene(s), s).toEqual([1, [NEDEN]]);
    for (const s of ["ödeme emrinin tebliği", "usulüne aykırı tebliğ", "tutuklama kararı", "kanuni faiz", "yönetmelik çıkarma yetkisi", "kira bedelinin belirlenmesi", "m.344 kira bedeli"]) expect(await dene(s), s).toEqual([2, ["kanun_dili yeni madde eklemedi"]]);
    // Şapkalı yazım şapkasızı gibi okunur (kanunlar «kanunî» yazar); arşive ajanın yazdığı gider.
    for (const s of ["tescile tâbi olmayan kanunî ipotek", "tescile tabi olmayan kanuni ipotek", "TESCİLE TÂBİ OLMAYAN KANUNÎ İPOTEK", "suçta ve cezada kanunîlik ilkesi", "tescile tabi olmayan kanuni\u0302 ipotek"]) {
      expect(await dene(s), s).toEqual([2, ["kanun_dili yeni madde eklemedi"]]);
      expect(istekler()[1]!.ifade).toBe(s);
    }
    for (const s of ["Türk Medenî Kanunu", "Türk Medenî Kanunu'na göre kanunî ipotek"]) expect(await dene(s), s).toEqual([1, [NEDEN]]);
  });

  test("kanun_dili ifadeyle aynıysa ikinci arama yapılmaz: yazım, noktalama ve dışlanan söz fark sayılmaz", async () => {
    for (const kanun_dili of ["mal paylaşımı", " MAL  PAYLAŞIMI. ", "mal paylaşımı -miras"]) {
      sahte.istekler = [];
      const r = await ara({ ifade: "mal paylaşımı", kanun_dili });
      expect([istekler().length, r.notlar("kanun_dili")], kanun_dili).toEqual([1, ["kanun_dili kullanılmadı: ifade ile aynı"]]);
    }
  });

  test("kanun_dili'ndeki dışlama maddeleri elemez: madde eklendiyse söylenir", async () => {
    const DISLAMA = "kanun_dili araması dışlamayı (-) uygulamaz: eklediği maddede dışlanan sözcük geçebilir";
    const g = { ifade: "mal paylaşımı", kanun_dili: `${DIL} -miras` };
    expect((await ara(g)).notlar("kanun_dili")).toEqual(["kanun_dili yeni madde eklemedi"]);
    sahte.dil = TMK_KOLU;
    expect((await ara(g)).notlar("kanun_dili")).toEqual([DISLAMA]);
    expect((await ara({ ...g, kanun_dili: DIL })).notlar("kanun_dili")).toEqual([]);
  });

  test("aranamayacak kanun_dili girdi hatasıdır ve alanı adıyla söyler: istek hiç gitmez", async () => {
    for (const kanun_dili of ["-miras", "…!", 'tasfiye -"mal'] as const) {
      await expect(ara({ ifade: "mal paylaşımı", kanun_dili }), kanun_dili).rejects.toThrow(GirdiHatasi);
      await expect(ara({ ifade: "mal paylaşımı", kanun_dili }), kanun_dili).rejects.toMatchObject({ sorunlar: [expect.stringMatching(/^kanun_dili: /)] });
    }
    expect(istekler()).toEqual([]);
  });

  test("aranan ama madde eklemeyen ya da eksik koşan kanun_dili söylenir; uyarısı asıl yanıtın güvenini değiştirmez", async () => {
    const KOTA = ["arsiv_kolu_atlandi/okuma_kotasi"];
    const HATA = ["arsiv_kolu_hata/kota", "arsiv_kolu_hata/zaman_asimi"];
    sahte.kol = TBK_KOLU;
    const g = { ifade: "kira tespit davası", kanun_dili: DIL };
    const kiyas = (z: Zarf) => ({ uyari: z.uyari, kaynaklar_durumu: z.kaynaklar_durumu, agent_action_hint: z.agent_action_hint, sonuclar: z.sonuclar });
    const beklenen = kiyas((await ara({ ifade: g.ifade })).zarf);
    for (const [dil, notlar] of [
      [BOS, ["kanun_dili yeni madde eklemedi"]],
      [{ ...BOS, ogeler: [arsivKunyesi(TBK, "103273", "343", "344")] }, ["kanun_dili yeni madde eklemedi"]], // ikisi de yanıtta
      [{ ...BOS, uyarilar: KOTA }, ["kanun_dili yeni madde eklemedi (arsiv_kolu_atlandi/okuma_kotasi)"]],
      [{ ...BOS, uyarilar: HATA, basarisiz: "zaman_asimi" }, ["kanun_dili yeni madde eklemedi (arsiv_kolu_hata/kota, arsiv_kolu_hata/zaman_asimi)"]],
      [{ ...TMK_KOLU, uyarilar: KOTA }, ["kanun_dili araması eksik koştu (arsiv_kolu_atlandi/okuma_kotasi)"]],
      [TMK_KOLU, []],
    ] as const) {
      sahte.dil = dil;
      const r = await ara(g);
      expect(r.notlar("kanun_dili")).toEqual(notlar);
      expect(kiyas(r.zarf)).toEqual(beklenen);
      expect(r.zarf.sorgu_yorumu.notlar).toContain(YAKIN_NOTU); // sözlük ve kanun içi liste yerindedir
    }
    // Hiç yakın madde yokken de söylenir.
    Object.assign(sahte, { kol: BOS, dil: BOS });
    const bos = await ara({ ifade: "mal paylaşımı", kanun_dili: DIL });
    expect([bos.notlar("kanun_dili"), "yakin_maddeler" in bos.zarf, bos.zarf.sorgu_yorumu.notlar.includes(YAKIN_NOTU)]).toEqual([["kanun_dili yeni madde eklemedi"], false, false]);
  });
});
