// `karar_ara` canlı kolunun sorgu dili, alan süzgeci, daire adı ve sıralama notu (şerit A: A1–A5; 22 Aralık 2026 canlı bulguları) — düz Node, sahte bekçi ve sahte arşiv kolu.
//
// Manifestler GERÇEKTİR (üretilmiş `manifestler.json`: Bedesten ve AYM aktif, Yargıtay kapalı); Yargıtay eşleyicisinin değişmediği `manifestler/aktif.json` ile sınanır.
// Künyeler sentetiktir (kişi adı yok).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KARAR_ARA_ACIKLAMALARI, KARAR_ARA_TANIMI } from "../src/araclar/karar";
import { AymAraGirdisi } from "../src/araclar/v1-takma-adlar";
import { aramaIfadesi } from "../src/arama-ifadesi";
import type { ArsivKararAraGirdisi } from "../src/arsiv/karar-kolu";
import type { ArsivBaglami } from "../src/arsiv/baglam";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import { daireCoz } from "../src/daire-normal";
import { federasyonAra, GirdiHatasi, yonlendir, type FederasyonBaglami, type FederasyonManifestleri, type KararAraGirdisi } from "../src/federasyon";
import { ALANLAR, VARSAYILAN_ALANLAR, VARSAYILAN_DUZEYLER } from "../src/karar-sabitleri";
import { manifestler as gercekManifestler } from "../src/manifestler";
import type { CagriSonucu, Kunye, Sonuc } from "../src/tipler";
import { Zarf, type ArsivKolu } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

// --- sahteler ----------------------------------------------------------------------------------------------------------

/** Arşiv kolu sahtedir: burada yalnız ona NE GİTTİĞİ ve yanıtının zarfa etkisi sınanır (kolun kendisi: arsiv/karar-araclari.workers.test.ts). */
const arsivKolu = vi.hoisted(() => ({ girdiler: [] as unknown[], yanit: { ogeler: [], uyarilar: [], notlar: [], basarisiz: null } as unknown }));
vi.mock("../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/karar-kolu")>()),
  arsivKararAra: async (_ab: unknown, g: unknown) => {
    arsivKolu.girdiler.push(g);
    return arsivKolu.yanit;
  },
}));

const BOS_ARSIV: ArsivKolu = { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };

beforeEach(() => {
  arsivKolu.girdiler = [];
  arsivKolu.yanit = BOS_ARSIV;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const arama = (ogeler: Sonuc[], toplam: number = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });

function kunye(id: string, o: Partial<Kunye> = {}): Kunye {
  const sira = [...id].reduce((t, c) => t * 7 + c.charCodeAt(0), 1) % 100_000;
  return {
    tip: "karar",
    kaynak: "bedesten",
    kimlik: `bedesten:${id}`,
    tur: "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: `2024/${sira}`,
    karar_no: `2025/${sira}`,
    karar_tarihi: "2025-06-03",
    resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`,
    tr_uri: null,
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...o,
  };
}

type Yanit = CagriSonucu | ((istek: CagriIstegi) => CagriSonucu);
type Ozel = { manifestler?: FederasyonManifestleri; durumlar?: Record<string, BekciDurumu> };

/** Bir `karar_ara` çağrısı: zarf, kaynaklara giden gövdeler ve künye önbelleği. */
async function ara(girdi: KararAraGirdisi, yanitlar: Record<string, Yanit> = {}, ozel: Ozel = {}) {
  const cagrilar: CagriIstegi[] = [];
  const onbellek = new Map<string, string>();
  const ctx: FederasyonBaglami = {
    env: {
      KUNYE_KV: {
        get: async (k: string) => onbellek.get(k) ?? null,
        getWithMetadata: async (k: string) => ({ value: onbellek.get(k) ?? null, metadata: null }),
        put: async (k: string, v: string) => void onbellek.set(k, v),
      } as unknown as KVNamespace,
      HAM: {} as R2Bucket,
    },
    manifestler: ozel.manifestler ?? (gercekManifestler as unknown as FederasyonManifestleri),
    bekci: (kova) => ({
      cagir: async (istek) => {
        cagrilar.push(istek);
        const y = yanitlar[istek.kaynak] ?? arama([]);
        return typeof y === "function" ? y(istek) : y;
      },
      durum: async () => ozel.durumlar?.[kova] ?? { devre: "kapali", son_kanarya: {} },
    }),
    arsiv: {} as ArsivBaglami,
  };
  const zarf = await federasyonAra(ctx, girdi);
  expect(Zarf.safeParse(zarf).success).toBe(true);
  expect(zarf.sorgu).toEqual(girdi); // `sorgu` aracın girdisidir: düzeltilmiş ifade/daire oraya YAZILMAZ
  return {
    zarf,
    cagrilar,
    onbellek,
    govdeler: (kaynak: string) => cagrilar.filter((c) => c.kaynak === kaynak).map((c) => c.govde as Record<string, unknown>),
    notlar: (onek: string) => zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith(onek)),
    arsivGirdisi: arsivKolu.girdiler.at(-1) as ArsivKararAraGirdisi,
  };
}

// --- 1b: konuda önce tam ifade --------------------------------------------------------------------------------------------

describe("1b: işleçsiz, tırnaksız 2–5 sözcüklü konuda canlı kola önce tam ifade gider", () => {
  /** İfadeye göre yanıt veren kaynak: verilmeyen ifade 0 sonuç döndürür. */
  const kaynak = (alan: string, yanitlar: Record<string, CagriSonucu>): Yanit => (istek) => yanitlar[(istek.govde as Record<string, string>)[alan]!] ?? arama([]);
  const bedesten = (yanitlar: Record<string, CagriSonucu>) => ({ bedesten: kaynak("phrase", yanitlar) });
  const giden = (r: Awaited<ReturnType<typeof ara>>, ad = "bedesten", alan = "phrase") => r.govdeler(ad).map((g) => [g[alan], g["sayfa"]]);
  const kimlikler = (r: Awaited<ReturnType<typeof ara>>) => r.zarf.sonuclar.map((o) => (o as Kunye).kimlik.split(":")[1]);
  const liste = (...idler: string[]) => idler.map((id) => kunye(id));
  const ON = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];

  test("tam ifade sayfayı dolduruyorsa yanıt odur, tek istek gider; not ne arandığını ve bütün sözcüklerle aramayı söyler", async () => {
    const r = await ara({ metin: "kira tespit davası" }, bedesten({ '+"kira tespit davası"': arama(liste(...ON), 2137) }));
    expect(giden(r)).toEqual([['+"kira tespit davası"', 1]]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 2137, uyari: [], agent_action_hint: "auto_proceed" });
    expect(kimlikler(r)).toEqual(ON);
    expect(r.notlar("sorgu_dili:")).toEqual(['sorgu_dili: kaynağa giden ifade: +"kira tespit davası"']);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: tam ifade arandı; sonuçlar ve toplam yalnız onu taşıyan kararlar. Sözcükleri ayrı ayrı aramak için metin: +kira +tespit +davası"]);
    expect(r.arsivGirdisi.metin).toBe("kira tespit davası"); // arşive giden metin değişmez
  });

  test("doldurmuyorsa ikinci ve son istek gider; bulduklarından yinelenmeyenler tam ifadedekilerin ardına eklenir", async () => {
    const r = await ara({ metin: "kıdem tazminatı zamanaşımı" }, bedesten({ '+"kıdem tazminatı zamanaşımı"': arama(liste("A", "B", "C")), '+"kıdem tazminatı" +zamanaşımı': arama(liste("X", "B", "Y", "A"), 16_037) }));
    expect(giden(r)).toEqual([['+"kıdem tazminatı zamanaşımı"', 1], ['+"kıdem tazminatı" +zamanaşımı', 1]]);
    expect(kimlikler(r)).toEqual(["A", "B", "C", "X", "Y"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 16_037, uyari: [] });
    expect(r.zarf.kaynaklar_durumu.filter((k) => k.kaynak === "bedesten")).toEqual([expect.objectContaining({ durum: "tamam", toplam: 16_037 })]); // iki istek, tek parça
    expect(r.notlar("sorgu_dili:")).toEqual(['sorgu_dili: kaynağa giden ifade: +"kıdem tazminatı" +zamanaşımı']);
    expect(r.notlar("arama_yolu:")).toEqual(['arama_yolu: tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan 3 karar başta, ardından giden ifadenin bulduğu öbür kararlar. Sözcükleri ayrı ayrı aramak için metin: +kıdem +tazminatı +zamanaşımı']);
  });

  test("dairesi okunamayan karar da yinelenmez: zarf onu künyesinden eşleyemez", async () => {
    const dairesiz = kunye("N", { daire: null });
    const r = await ara({ metin: "kıdem tazminatı zamanaşımı" }, bedesten({ '+"kıdem tazminatı zamanaşımı"': arama([dairesiz]), '+"kıdem tazminatı" +zamanaşımı': arama([kunye("X"), dairesiz], 900) }));
    expect(kimlikler(r)).toEqual(["N", "X"]);
  });

  test("tam ifade hiç bulmadıysa ikinci istek bütün sözcüklerledir: boş sayfa doğmaz, sonuç bugünküdür", async () => {
    const r = await ara({ metin: "kira tespit davası" }, bedesten({ "+kira +tespit +davası": arama(liste("X", "Y"), 54_577) }));
    expect(giden(r)).toEqual([['+"kira tespit davası"', 1], ["+kira +tespit +davası", 1]]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 54_577, uyari: [] });
    expect(kimlikler(r)).toEqual(["X", "Y"]);
    expect(r.notlar("sorgu_dili:")).toEqual(["sorgu_dili: kaynağa giden ifade: +kira +tespit +davası"]);
    expect(r.notlar("arama_yolu:")).toEqual(['arama_yolu: tam ifadeyle ("kira tespit davası") karar bulunamadı, sözcükler ayrı ayrı arandı']);
    const bos = await ara({ metin: "kira tespit davası" });
    expect(bos.zarf).toMatchObject({ durum: "sonuc_yok", toplam: 0 });
    expect(bos.zarf.uyari).toContain("sorgu_dar_olabilir");
    expect(giden(bos)).toHaveLength(2);
  });

  test("ikinci istek boş dönse de tam ifadenin kararları, toplamı ve uyarıları kalır", async () => {
    const r = await ara({ metin: "kıdem tazminatı zamanaşımı" }, bedesten({ '+"kıdem tazminatı zamanaşımı"': arama(liste("A", "B"), 3, ["eksik_esas_no"]) }));
    expect(giden(r)).toHaveLength(2);
    expect(kimlikler(r)).toEqual(["A", "B"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 3, uyari: ["eksik_esas_no"] }); // atlanan üçüncü karar sessizce yitmez
  });

  /** Sayfayı da gözeten kaynak: tam ifadenin toplamı `toplam`, 1. sayfadan sonrası istenen sayfadan. */
  const sayfali = (tam: Record<number, Sonuc[]>, toplam: number, ikinci: CagriSonucu): { bedesten: Yanit } => ({
    bedesten: (i) => { const g = i.govde as { phrase: string; sayfa: number }; return /^\+"[^"]+"$/u.test(g.phrase) ? arama(tam[g.sayfa] ?? [], toplam) : ikinci; },
  });

  test("sonraki sayfada önce istenen sayfa tam ifadeyle istenir: toplam sayfayı dolduruyorsa tek istek yeter", async () => {
    const dolu = await ara({ metin: "kira tespit davası", sayfa: 3 }, sayfali({ 1: liste(...ON), 3: liste("U", "V") }, 22, arama(liste("X"), 900)));
    expect(giden(dolu)).toEqual([['+"kira tespit davası"', 3]]);
    expect(kimlikler(dolu)).toEqual(["U", "V"]);
    expect(dolu.zarf).toMatchObject({ toplam: 22, uyari: [] });
    // Son sayfanın ötesi başka aramaya geçmez, toplamı söyler.
    const otesi = await ara({ metin: "kira tespit davası", sayfa: 4 }, sayfali({ 1: liste(...ON), 3: liste("U", "V") }, 22, arama(liste("X"), 900)));
    expect(giden(otesi)).toHaveLength(1);
    expect(otesi.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
  });

  test("tam ifade sayfayı doldurmuyorsa sonraki sayfa ikinci ifadenindir; 1. sayfadakilerin yinelenebileceğini not söyler", async () => {
    const az = await ara({ metin: "kıdem tazminatı zamanaşımı", sayfa: 2 }, sayfali({ 1: liste("A", "B") }, 2, arama(liste("K", "B", "L"), 16_037)));
    expect(giden(az)).toEqual([['+"kıdem tazminatı zamanaşımı"', 2], ['+"kıdem tazminatı" +zamanaşımı', 2]]);
    expect(kimlikler(az)).toEqual(["K", "B", "L"]);
    expect(az.zarf.toplam).toBe(16_037);
    expect(az.notlar("arama_yolu:")).toEqual(['arama_yolu: tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan 2 karar 1. sayfada, bu sayfa giden ifadenin devamı; 1. sayfadaki kararlar yinelenebilir. Sözcükleri ayrı ayrı aramak için metin: +kıdem +tazminatı +zamanaşımı']);
  });

  test("sonraki sayfanın notu 1. sayfada kaç kararın gösterildiğini bilmiyorsa sayı yazmaz", async () => {
    const not = async (g: KararAraGirdisi, ikinci: CagriSonucu = arama(liste("K"), 900)) => (await ara({ metin: "kıdem tazminatı zamanaşımı", sayfa: 2, ...g }, sayfali({ 1: liste("A") }, 3, ikinci))).notlar("arama_yolu:")[0];
    // `alan` hukuk ile cezayı sonuçtan ayırır: 1. sayfada kimi elenmiş olabilir.
    expect(await not({ alan: ["hukuk"] })).toContain('tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan kararlar 1. sayfada, bu sayfa giden ifadenin devamı');
    expect(await not({ alan: ["ceza", "idare"] }, { tamam: false, sebep: "zaman_asimi", ayrinti: "x" })).toContain('tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan kararlar 1. sayfada; sözcükleri ayrı arayan ikinci istek yapılamadı');
    // Süzgeç yoksa ya da kaynak kendisi süzüyorsa sayı kaynağınkidir.
    for (const g of [{}, { alan: ["hukuk", "ceza"] }, { alan: ["idare"] }, { daire: "9. HD" }] as KararAraGirdisi[]) expect(await not(g), JSON.stringify(g)).toContain("taşıyan 3 karar 1. sayfada");
  });

  test("ikinci istek yalnız ifadesiyle ayrılır: daire, tarih, tür ve boyut süzgeçleri onda da vardır", async () => {
    for (const tam of [[], liste("A")]) {
      const r = await ara({ metin: "kira tespit davası", daire: "3. HD", tarih_bas: "2020-01-01", tarih_bit: "2024-12-31", boyut: 7 }, bedesten({ '+"kira tespit davası"': arama(tam) }));
      const [ilk, ikinci, ...fazla] = r.govdeler("bedesten");
      expect(fazla).toEqual([]);
      expect(ikinci).toEqual({ ...ilk, phrase: tam.length === 0 ? "+kira +tespit +davası" : '+"kira tespit" +davası' });
      expect(ikinci).toMatchObject({ birim_adi: "3. Hukuk Dairesi", turler: ["YARGITAYKARARI", "KYB"], boyut: 7 });
      expect(JSON.stringify(ikinci)).toContain("2020-01-01");
      expect(JSON.stringify(ikinci)).toContain("2024-12-31");
    }
  });

  test("1. sayfa `boyut`tan uzun olabilir, açıklaması bunu söyler", async () => {
    const r = await ara({ metin: "kıdem tazminatı zamanaşımı", boyut: 3 }, bedesten({ '+"kıdem tazminatı zamanaşımı"': arama(liste("A", "B")), '+"kıdem tazminatı" +zamanaşımı': arama(liste("X", "Y", "Z"), 900) }));
    expect(kimlikler(r)).toEqual(["A", "B", "X", "Y", "Z"]);
    expect(KARAR_ARA_ACIKLAMALARI["boyut"]).toContain("1. sayfa daha uzun olabilir: tam ifadeyi taşıyanlar ve arşiv kararları eklenir");
  });

  test("dolu sayfa istenen boyuta göredir", async () => {
    const yanit = bedesten({ '+"kira tespit davası"': arama(liste("A", "B", "C"), 3), '+"kira tespit" +davası': arama(liste("X"), 900) });
    expect(giden(await ara({ metin: "kira tespit davası", boyut: 3 }, yanit))).toHaveLength(1);
    expect(giden(await ara({ metin: "kira tespit davası", boyut: 4 }, yanit))).toHaveLength(2);
  });

  test("ikinci istek yapılamazsa tam ifadedekiler uyarıyla döner; ilki de boşsa ya da hiç yapılamadıysa hata olarak kalır", async () => {
    const HATA: CagriSonucu = { tamam: false, sebep: "zaman_asimi", ayrinti: "x" };
    const yarim = await ara({ metin: "kıdem tazminatı zamanaşımı" }, bedesten({ '+"kıdem tazminatı zamanaşımı"': arama(liste("A", "B")), '+"kıdem tazminatı" +zamanaşımı': HATA }));
    expect(kimlikler(yarim)).toEqual(["A", "B"]);
    expect(yarim.zarf.toplam).toBe(2);
    expect(yarim.zarf.uyari).toContain("sorgu_dar_olabilir");
    expect(yarim.zarf.agent_action_hint).not.toBe("auto_proceed");
    expect(yarim.notlar("arama_yolu:")).toEqual(['arama_yolu: yalnız tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan 2 karar döndü; sözcükleri ayrı arayan ikinci istek yapılamadı (zaman_asimi). Öbür kararları tek istekle aramak için metin: +kıdem +tazminatı +zamanaşımı']);

    // Tam ifadenin karar bulmadığı bilgisi yitmez: ajan aynı metinle yeniden iki istek harcamasın.
    const bos = await ara({ metin: "3. HD kira tespit davası" }, bedesten({ "+kira +tespit +davası": HATA }));
    expect(bos.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
    expect(bos.notlar("arama_yolu:")).toEqual(['arama_yolu: tam ifadeyle ("kira tespit davası") karar bulunamadı; sözcükleri ayrı arayan ikinci istek yapılamadı (zaman_asimi). Tek istekle denemek için daire: 3. Hukuk Dairesi, metin: +kira +tespit +davası']);
    // 2. sayfada ikinci istek düşerse 1. sayfanın kararları bu sayfanınmış gibi dönmez.
    const uzak = await ara({ metin: "kıdem tazminatı zamanaşımı", sayfa: 2 }, sayfali({ 1: liste("A", "B") }, 2, HATA));
    expect(uzak.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi", sonuclar: [] });
    expect(uzak.notlar("arama_yolu:")).toEqual(['arama_yolu: tam ifadeyi ("kıdem tazminatı zamanaşımı") taşıyan 2 karar 1. sayfada; sözcükleri ayrı arayan ikinci istek yapılamadı (zaman_asimi). Tek istekle denemek için metin: +kıdem +tazminatı +zamanaşımı']);

    const ilk = await ara({ metin: "kira tespit davası" }, { bedesten: HATA });
    expect(giden(ilk)).toHaveLength(1); // yanıt vermeyen kaynağa ikinci istek gitmez
    expect(ilk.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
    expect(ilk.notlar("arama_yolu:")).toEqual([]); // dönmeyen sonucu anlatan not yok
  });

  test("«N karar başta» gösterilen kararları sayar: süzgeçle elenen ya da okunamayan karar sayılmaz", async () => {
    const ceza = (id: string) => kunye(id, { daire: "12. Ceza Dairesi" });
    const not = async (tam: CagriSonucu) => {
      const r = await ara({ metin: "kıdem tazminatı zamanaşımı", alan: ["hukuk"] }, bedesten({ '+"kıdem tazminatı zamanaşımı"': tam, '+"kıdem tazminatı" +zamanaşımı': arama(liste("X", "Y"), 900) }));
      return [kimlikler(r).length, r.notlar("arama_yolu:")[0]!.split(". Sözcükleri")[0]];
    };
    const TAM = '("kıdem tazminatı zamanaşımı")';
    expect(await not(arama([kunye("A"), ceza("B"), kunye("C")]))).toEqual([4, `arama_yolu: tam ifadeyi ${TAM} taşıyan 2 karar başta, ardından giden ifadenin bulduğu öbür kararlar`]);
    expect(await not(arama([kunye("A")], 3))).toEqual([3, `arama_yolu: tam ifadeyi ${TAM} taşıyan 1 karar başta, ardından giden ifadenin bulduğu öbür kararlar`]);
    expect(await not(arama([ceza("A"), ceza("B")]))).toEqual([2, `arama_yolu: tam ifadeyi ${TAM} taşıyan kararlar gösterilemedi (süzgeçle elendi ya da künyesi okunamadı), dönenler giden ifadenin bulduğu öbür kararlar`]);
  });

  test("AYM'de her dava tipi kendi sonucuna göre karar verir; yollar ayrılırsa not hangisi olduğunu söyler", async () => {
    const aym = (id: string) => kunye(id, { kaynak: "aym", kimlik: `aym:NormDenetimi:${id}`, tur: "NormDenetimi", mahkeme: "Anayasa Mahkemesi", daire: null });
    const r = await ara({ metin: "makul süre", mahkeme_duzeyi: ["anayasa"], boyut: 1 }, { aym: (i) => { const g = i.govde as { tip: string; sorgu: string }; return g.tip === "BireyselBasvuru" && g.sorgu === '+"makul süre"' ? arama([aym("A")], 800) : g.sorgu === "+makul +süre" ? arama([aym("B")], 40) : arama([]); } });
    expect(r.govdeler("aym").map((g) => [g["tip"], g["sorgu"]]).sort()).toEqual([["BireyselBasvuru", '+"makul süre"'], ["NormDenetimi", '+"makul süre"'], ["NormDenetimi", "+makul +süre"]]);
    expect(r.zarf.toplam).toBe(840);
    expect(r.notlar("arama_yolu:")).toEqual([
      'arama_yolu: aym.NormDenetimi: tam ifadeyle ("makul süre") karar bulunamadı, sözcükler ayrı ayrı arandı',
      "arama_yolu: aym.BireyselBasvuru: tam ifade arandı; sonuçlar ve toplam yalnız onu taşıyan kararlar. Sözcükleri ayrı ayrı aramak için metin: +makul +süre",
    ]);
  });

  test("tırnak, işleç, numara ve atıf taşıyan, tek sözcüklü ya da uzun sorguda hiçbir şey değişmez: tek istek, bugünkü ifade, `arama_yolu` yok", async () => {
    const degismeyen: [KararAraGirdisi, string][] = [
      [{ metin: '"kira tespit davası"' }, '+"kira tespit davası"'],
      [{ metin: '"kıdem tazminatı" zamanaşımı' }, '+"kıdem tazminatı" +zamanaşımı'],
      [{ metin: "+kira +tespit" }, "+kira +tespit"],
      [{ metin: "kira tespit -tahliye" }, "+kira +tespit -tahliye"],
      [{ metin: "TBK m. 344" }, "+TBK +344"],
      [{ metin: "kira" }, "+kira"],
      [{ metin: "kira bedelinin tespiti davasında bilirkişi raporu" }, "+kira +bedelinin +tespiti +davasında +bilirkişi +raporu"],
      [{ metin: "kira tespit davası", esas_no: "2021/6946" }, "+kira +tespit +davası"],
      [{ metin: "kira tespit davası", karar_no: "2021/6946", esas_no: "2020/1" }, "+kira +tespit +davası"],
    ];
    for (const [girdi, ifade] of degismeyen) {
      const r = await ara(girdi);
      expect(giden(r), JSON.stringify(girdi)).toEqual([[ifade, 1]]);
      expect(r.notlar("arama_yolu:"), JSON.stringify(girdi)).toEqual([]);
    }
  });
});

// --- A1: sorgu dili ------------------------------------------------------------------------------------------------------

describe("1c: konunun yanına yazılan sonuç isteği ve daire adı aranmaz (kural: karar-metni.test.ts)", () => {
  const TAM = '+"kira tespit davası"';
  const dolu = { bedesten: arama([kunye("A")], 2137) };

  test("dolgu sözü kaynağa da arşive de gitmez; tek istek, not ne aranmadığını söyler; `sorgu` ajanın girdisidir", async () => {
    const r = await ara({ metin: "kira tespit davası emsal karar" }, dolu);
    expect(r.govdeler("bedesten").map((g) => g["phrase"])).toEqual([TAM]);
    expect(r.arsivGirdisi.metin).toBe("kira tespit davası");
    expect(r.notlar("metin:")).toEqual(["metin: «emsal karar» aranmadı; aramak için tırnak içinde yazın"]);
    expect(r.zarf.sorgu).toEqual({ metin: "kira tespit davası emsal karar" });
    expect(r.zarf.uyari).toEqual([]);
  });

  test("daire adı süzgeç olur: canlıda yalnız o dairenin türleri tam adıyla sorulur, arşive de daire gider", async () => {
    const r = await ara({ metin: "Yargıtay 3. Hukuk Dairesi kira tespit davası" }, dolu);
    expect(r.govdeler("bedesten")).toEqual([expect.objectContaining({ phrase: TAM, birim_adi: "3. Hukuk Dairesi", turler: ["YARGITAYKARARI", "KYB"] })]);
    expect(r.arsivGirdisi).toMatchObject({ metin: "kira tespit davası", daire: "3. Hukuk Dairesi", alan: ["hukuk"] });
    expect(r.notlar("metin:")).toEqual(["metin: «Yargıtay 3. Hukuk Dairesi» aranmadı, süzgeç metinden kuruldu: daire: 3. Hukuk Dairesi; süzgeci kaldırmak için adı metinden çıkarın"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("varsayilan_kapsam:")).toEqual([]);
    // Ajan yalnız önerilen metni yazsaydı daire süzgeci yiterdi: öneri süzgeci de taşır.
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: tam ifade arandı; sonuçlar ve toplam yalnız onu taşıyan kararlar. Sözcükleri ayrı ayrı aramak için daire: 3. Hukuk Dairesi, metin: +kira +tespit +davası"]);
  });

  test("«Danıştay kararları» yalnız Danıştay'ı, «Yargıtay kararları» yalnız Yargıtay'ı aratır", async () => {
    for (const [mahkeme, turler, alan] of [["Danıştay", ["DANISTAYKARAR"], ["idare"]], ["Yargıtay", ["YARGITAYKARARI", "KYB"], ["hukuk", "ceza"]]] as const) {
      const r = await ara({ metin: `vekalet ücreti ${mahkeme} kararları` }, dolu);
      expect(r.govdeler("bedesten"), mahkeme).toEqual([expect.objectContaining({ phrase: '+"vekalet ücreti"', turler })]);
      expect(r.arsivGirdisi, mahkeme).toMatchObject({ metin: "vekalet ücreti", mahkeme_duzeyi: ["yuksek_yargi"], alan });
      expect(r.notlar("metin:"), mahkeme).toEqual([`metin: «${mahkeme} kararları» aranmadı, süzgeç metinden kuruldu: alan: ${JSON.stringify(alan)}; süzgeci kaldırmak için adı metinden çıkarın`]);
      expect(r.notlar("varsayilan_kapsam:"), mahkeme).toEqual([expect.stringContaining(`arama yalnız ${mahkeme} ile sınırlı`)]); // istinafın aranmadığı burada da söylenir
    }
  });

  test("metinden kurulan süzgeçle 0 sonuç hiçbir zaman uyarısız dönmez: not süzgeci ve nasıl kaldırılacağını söyler", async () => {
    // Tek sözcük, işaretli metin ve altı sözcükte ifade değişmez: uyarı ifadeye değil süzgece bağlıdır.
    for (const [metin, suzgec] of [
      ["HGK ecrimisil", "daire: Hukuk Genel Kurulu"],
      ["HGK +muris +tenkis", "daire: Hukuk Genel Kurulu"],
      ["Yargıtay 3. Hukuk Dairesi kira tespit davası", "daire: 3. Hukuk Dairesi"],
      ["+imar +planı Danıştay kararları", 'alan: ["idare"]'],
      ["muris muvazaası Yargıtay kararları", 'alan: ["hukuk","ceza"]'],
    ] as const) {
      const { zarf, notlar } = await ara({ metin });
      expect(zarf.durum, metin).toBe("sonuc_yok");
      expect(zarf.uyari, metin).toContain("sorgu_dar_olabilir");
      expect(zarf.agent_action_hint, metin).not.toBe("auto_proceed");
      expect(notlar("sorgu_dar_olabilir:"), metin).toEqual([`sorgu_dar_olabilir: canlı kaynakta sonuç çıkmadı, ama arama metninizden kurulan süzgeçle daraltıldı (${suzgec}; metin: notu). Daire ya da mahkeme adını metinden çıkarıp yeniden arayın`]);
      expect(notlar("bos_arama: 0 sonuç böyle bir karar olmadığını göstermez"), metin).toHaveLength(1); // yokluk sözü başta bir kez durur
    }
    // Aynı daireyi ajan da yazdıysa süzgeç onundur: ifade değişmediği sürece 0 sonuç bugünkü gibidir.
    expect((await ara({ metin: "HGK ecrimisil", daire: "HGK" })).notlar("sorgu_dar_olabilir:")).toEqual([]);
  });

  test("çağıranın süzgeci üstündür: başka mahkemeyi ya da istinafı da isteyen çağrıda metin de istek de aynen kalır", async () => {
    const satirlar: [KararAraGirdisi, string][] = [
      [{ metin: "ecrimisil 3. HD", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, "+ecrimisil +3 +HD"],
      [{ metin: "kira tespiti 3. HD", bedesten_turler: ["ISTINAFHUKUK"] }, "+kira +tespiti +3 +HD"],
      [{ metin: "vekalet ücreti Yargıtay kararları", bedesten_turler: ["DANISTAYKARAR"] }, '+"vekalet ücreti Yargıtay kararları"'],
      [{ metin: "vekalet ücreti Danıştay kararları", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, '+"vekalet ücreti Danıştay kararları"'],
      [{ metin: "bandrolsüz 50 CD" }, "+bandrolsüz +50 +CD"],
    ];
    for (const [girdi, ifade] of satirlar) {
      const r = await ara(girdi, dolu);
      expect(r.govdeler("bedesten").map((g) => [g["phrase"], g["birim_adi"]]), JSON.stringify(girdi)).toEqual([[ifade, undefined]]);
      expect(r.arsivGirdisi.metin).toBe(girdi.metin);
      expect(r.arsivGirdisi.daire).toBeUndefined();
      expect(r.notlar("metin:")).toEqual([]);
      expect(r.zarf.kapsam_notu).toBeNull();
    }
  });

  test("AYM aramasında dolgu düşer; Yargıtay ve daire adı aranan sözdür, AYM'de o süzgeç yoktur", async () => {
    const gidenler = async (metin: string) => {
      const r = await ara({ metin, mahkeme_duzeyi: ["anayasa"], boyut: 1 }, { aym: arama([kunye("A")], 9) });
      expect(r.zarf.uyari, metin).toEqual([]); // çıkarılan söz «dışlama» sayılmaz: `filtre_yok_sayildi` düşmez
      return r.govdeler("aym").map((g) => g["sorgu"]);
    };
    expect(await gidenler("makul süre emsal karar")).toEqual(['+"makul süre"', '+"makul süre"']);
    expect(await gidenler("makul süre Yargıtay kararları")).toEqual(['+"makul süre Yargıtay kararları"', '+"makul süre Yargıtay kararları"']);
    expect(await gidenler("makul süre 3. HD")).toEqual(["+makul +süre +3 +HD", "+makul +süre +3 +HD"]);
  });

  test("söz çıkmayan metinde giden istek planın kendisidir", async () => {
    for (const metin of ["emsal ücret", "yabancı mahkeme kararı", "kesinleşmiş yargı kararı", "içtihadı birleştirme", "Yargıtay kararının bağlayıcılığı", "hakem kararı", "yürütmenin durdurulması kararı", '"kira tespit davası" emsal karar', "Yargıtay 3. HD 2019/1234 E. kira", "kat karşılığı inşaat 3 daire"]) {
      const plan = yonlendir({ metin }, gercekManifestler as unknown as FederasyonManifestleri);
      const r = await ara({ metin }, dolu);
      expect(r.cagrilar.map((c) => c.govde), metin).toEqual(plan.map((p) => ({ ...p.parametreler, ...(p.konu === undefined ? {} : { phrase: p.konu.tam }) })));
      expect(r.arsivGirdisi.metin, metin).toBe(metin);
      expect(r.notlar("metin:"), metin).toEqual([]);
    }
  });
});

describe("A1: kaynağa giden ifade", () => {
  test("Bedesten içtihat ve AYM'de her sözcük zorunludur; giden ifade tek notla bildirilir", async () => {
    const ifade = "+itirazın +iptali +davasında +icra +inkar +tazminatı"; // altı sözcük: konu değil (1b)
    const r = await ara({ metin: "itirazın iptali davasında icra inkar tazminatı", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] });
    expect(r.govdeler("bedesten").map((g) => g["phrase"])).toEqual([ifade]);
    expect(r.govdeler("aym").map((g) => g["sorgu"])).toEqual([ifade, ifade]);
    expect(r.notlar("sorgu_dili:")).toEqual([`sorgu_dili: kaynağa giden ifade: ${ifade}`]);
  });

  test("canlıda hata veren noktalamalı sorgu temizlenir", async () => {
    const r = await ara({ metin: "6098 sayılı Kanun'un 347. maddesi" });
    expect(r.govdeler("bedesten")[0]!["phrase"]).toBe("+6098 +sayılı +Kanun +347 +maddesi");
  });

  test("tek sözcük `+` alır ama not düşmez; işaretleri doğru yazan ajana da not düşmez", async () => {
    const tek = await ara({ metin: "kira" }, { bedesten: arama([kunye("A")], 124_421) });
    expect(tek.govdeler("bedesten")[0]!["phrase"]).toBe("+kira");
    expect(tek.notlar("sorgu_dili:")).toEqual([]);
    expect(tek.zarf).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed", toplam: 124_421 });
    expect((await ara({ metin: '+"işe iade" +"geçerli neden"' })).notlar("sorgu_dili:")).toEqual([]);
  });

  test("tümü büyük harfli, `İ`siz sorgu kaynağa okunuşuyla gider; iki okunuşu da sözcük olanı not söyler", async () => {
    const r = await ara({ metin: "KISMI DAVA", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] });
    expect(r.govdeler("bedesten").map((g) => g["phrase"])).toEqual(['+"KISMİ DAVA"', "+KISMİ +DAVA"]);
    expect(new Set(r.govdeler("aym").map((g) => g["sorgu"]))).toEqual(new Set(['+"KISMİ DAVA"', "+KISMİ +DAVA"]));
    expect(r.notlar("sorgu_dili:")).toEqual(["sorgu_dili: kaynağa giden ifade: +KISMİ +DAVA"]);
    expect(r.notlar("yazim:")).toEqual(["yazim: kaynağa giden okunuş: «KISMI» → «kısmi» («kısmı» aranmadı); öbürünü arıyorsanız küçük harfle yazın"]);
    expect(r.arsivGirdisi.metin).toBe("KISMI DAVA"); // arşiv bütün okunuşları kendisi arar
    expect((await ara({ metin: "ITIRAZIN IPTALI" })).notlar("yazim:")).toEqual([]); // tek okunuşlu
  });

  test("`hükûmet` kaynağa `hükümet` diye gider, ajanın `hükumet`i kalır; not kaynağın ayrı aradığı öbür yazımı söyler", async () => {
    const not = (giden: string, oburu: string) => [`yazim: kaynak «${giden}» ile «${oburu}» yazımını ayrı arar; aradığınız çıkmadıysa öbür yazımla da arayın`];
    for (const [metin, ifade, giden, oburu] of [["hükûmet konağı", "+hükümet +konağı", "hükümet", "hükumet"], ["hükümet konağı", "+hükümet +konağı", "hükümet", "hükumet"], ["hükumet konağı", "+hükumet +konağı", "hükumet", "hükümet"]] as const) {
      const r = await ara({ metin });
      expect(r.govdeler("bedesten").map((g) => g["phrase"]), metin).toEqual([`+"${ifade.replaceAll("+", "")}"`, ifade]);
      expect(r.notlar("yazim:"), metin).toEqual(not(giden, oburu));
    }
    expect((await ara({ metin: "konak -hükûmet" })).notlar("yazim:")).toEqual([]); // yalnız dışlanıyor
    const aym = await ara({ metin: "hükûmet", mahkeme_duzeyi: ["anayasa"] }); // AYM'de ölçülmedi: iddia yok
    expect(aym.govdeler("aym")[0]!["sorgu"]).toBe("+hükümet");
    expect(aym.notlar("yazim:")).toEqual([]);
  });

  test("esas_no ile metinsiz aramada ifade gönderilmez", async () => {
    const r = await ara({ esas_no: "2021/6946" });
    expect(r.govdeler("bedesten")[0]).toMatchObject({ esas_yil: 2021, esas_sira: 6946 });
    expect(r.govdeler("bedesten")[0]).not.toHaveProperty("phrase");
    expect(r.notlar("sorgu_dili:")).toEqual([]);
    expect(r.arsivGirdisi).not.toHaveProperty("metin");
  });

  test("aranacak bir şey yoksa GirdiHatasi: hiçbir kaynağa ve arşive gidilmez", async () => {
    for (const metin of ["😀", "+", "...", "-tahliye"]) await expect(ara({ metin }), metin).rejects.toThrow(GirdiHatasi);
    await expect(ara({ metin: "-", esas_no: "2021/6946" })).rejects.toThrow("metin: harf ya da rakam içermeli");
    // kapsamı olmayan istekte de (plan boş): hata girdinindir, «kaynak yok» denmez
    await expect(ara({ metin: "😀", mahkeme_duzeyi: ["istinaf"], alan: ["ceza"] })).rejects.toThrow(GirdiHatasi);
    expect(arsivKolu.girdiler).toEqual([]);
  });

  test("AYM'nin 250 karakter sınırında sondan terim düşer ve söylenir; Bedesten ifadenin tamamını alır", async () => {
    const sozcukler = Array.from({ length: 50 }, (_, i) => `ab${String(i).padStart(2, "0")}`);
    const r = await ara({ metin: sozcukler.join(" "), mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] });
    const tam = sozcukler.map((s) => `+${s}`).join(" ");
    const kisa = sozcukler.slice(0, 41).map((s) => `+${s}`).join(" ");
    expect(r.govdeler("bedesten")[0]!["phrase"]).toBe(tam);
    expect(r.govdeler("aym").map((g) => g["sorgu"])).toEqual([kisa, kisa]);
    expect(r.notlar("sorgu_dili:")).toEqual([`sorgu_dili: aym karakter sınırı: sondan 9 terim gönderilmedi; kaynağa giden ifade: ${kisa}`, `sorgu_dili: kaynağa giden ifade: ${tam}`]);
  });

  test("Yargıtay REST eşleyicisi değişmedi: özgün metin gider", async () => {
    const r = await ara({ metin: "kira ve tahliye", mahkeme_duzeyi: ["yuksek_yargi", "ilk_derece"] }, {}, { manifestler: aktifJson as unknown as FederasyonManifestleri });
    expect(r.govdeler("yargitay").map((g) => g["metin"])).toEqual(["kira ve tahliye", "kira ve tahliye"]);
    expect(r.govdeler("bedesten").map((g) => g["phrase"])).toEqual(['+"kira ve tahliye"', "+kira +tahliye"]);
  });
});

describe("A1: arşive giden metin", () => {
  test("dışlama yoksa özgün metin aynen gider", async () => {
    for (const metin of ["6098 sayılı Kanun'un 347. maddesi", '+kira +"işe iade"']) expect((await ara({ metin })).arsivGirdisi.metin).toBe(metin);
  });

  test("dışlanan terim arşivde aranmaz; arşivden sonuç geldiyse dışlamanın orada uygulanmadığı söylenir", async () => {
    arsivKolu.yanit = { ...BOS_ARSIV, ogeler: [kunye("ARS", { kaynak_kolu: "arsiv_sicak", arsiv_skoru: 1 })] };
    const r = await ara({ metin: "kira -tahliye" }, { bedesten: arama([kunye("A")]) });
    expect(r.govdeler("bedesten")[0]!["phrase"]).toBe("+kira -tahliye");
    expect(r.arsivGirdisi.metin!.trim()).toBe("kira");
    expect(r.notlar("arşiv kolu dışlamayı")).toHaveLength(1);
    expect(r.zarf.uyari).toContain("filtre_yok_sayildi");

    arsivKolu.yanit = BOS_ARSIV;
    const bos = await ara({ metin: "kira -tahliye" }, { bedesten: arama([kunye("A")]) });
    expect(bos.notlar("arşiv kolu dışlamayı")).toEqual([]);
    expect(bos.zarf).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" });
  });
});

describe("AYM dışlamayı (-) uygulamaz (ölçüldü: `+tutukluluk` ile `+tutukluluk -tazminat` aynı kararları döndürüyor)", () => {
  const AYM_KARARI = kunye("X", { kaynak: "aym", kimlik: "aym:NormDenetimi:x1", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null });
  const IKISI = { mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } satisfies Partial<KararAraGirdisi>;

  test("dışlanan terim AYM'ye gönderilmez, Bedesten'e gider; ifadeler farklıysa notta kaynağın adı yazar", async () => {
    const r = await ara({ metin: 'tutukluluk süresi -tazminat -"işe iade"', ...IKISI });
    expect(r.govdeler("aym").map((g) => g["sorgu"])).toEqual(["+tutukluluk +süresi", "+tutukluluk +süresi"]);
    expect(r.govdeler("bedesten")[0]!["phrase"]).toBe('+tutukluluk +süresi -tazminat -"işe iade"');
    expect(r.notlar("sorgu_dili:")).toEqual(["sorgu_dili: aym kaynağına giden ifade: +tutukluluk +süresi", 'sorgu_dili: kaynağa giden ifade: +tutukluluk +süresi -tazminat -"işe iade"']);
  });

  test("AYM sonuç verdiyse dışlamanın uygulanmadığı söylenir: iki parça için tek uyarı, tek not", async () => {
    const r = await ara({ metin: "tutukluluk -tazminat", ...IKISI }, { aym: arama([AYM_KARARI]), bedesten: arama([HUKUK]) });
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", uyari: ["filtre_yok_sayildi"], agent_action_hint: "proceed_with_caveat" });
    expect(r.notlar("aym dışlamayı (-) uygulayamaz")).toHaveLength(1);
    expect(r.notlar("arşiv kolu dışlamayı")).toEqual([]);

    arsivKolu.yanit = { ...BOS_ARSIV, ogeler: [kunye("ARS", { kaynak_kolu: "arsiv_sicak", arsiv_skoru: 1 })] };
    const ikisi = await ara({ metin: "tutukluluk -tazminat", ...IKISI }, { aym: arama([AYM_KARARI]) });
    expect(ikisi.zarf.uyari).toEqual(["filtre_yok_sayildi"]);
    expect([...ikisi.notlar("aym dışlamayı"), ...ikisi.notlar("arşiv kolu dışlamayı")]).toHaveLength(2);
  });

  test("AYM sonuç vermediyse, sorulmadıysa ya da dışlama yoksa uyarı düşmez; geniş sorguda 0 sonuç gerçek yokluktur", async () => {
    expect((await ara({ metin: "tutukluluk -tazminat", mahkeme_duzeyi: ["anayasa"] })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
    expect((await ara({ metin: "tutukluluk -tazminat" }, { bedesten: arama([HUKUK]) })).zarf.uyari).toEqual([]);
    expect((await ara({ metin: "tutukluluk", ...IKISI }, { aym: arama([AYM_KARARI]) })).zarf.uyari).toEqual([]);
  });
});

describe("okunamayan dışlama: hiçbir kaynağa ve arşive gidilmez", () => {
  test.each(["fesih –sendika", "fesih NOT sendika", "fesih,-sendika", "fesih -(sendika, grev)"])("%s", async (metin) => {
    await expect(ara({ metin })).rejects.toThrow(/^metin: dışlama \(-\) okunamadı/u);
    await expect(ara({ metin, esas_no: "2021/6946", mahkeme_duzeyi: ["anayasa"] })).rejects.toThrow(GirdiHatasi);
    expect(arsivKolu.girdiler).toEqual([]);
  });
});

// --- A2: dar sorgu ---------------------------------------------------------------------------------------------------------

describe("A2: sorgu_dar_olabilir", () => {
  const DAR = "sorgu_dar_olabilir";

  test("en az iki terime `+` biz ekledik ve canlı 0 döndü: uyarı, not ve proceed_with_caveat; durum kuralı değişmez", async () => {
    const r = await ara({ metin: "itirazın iptali kefil" });
    expect(r.zarf).toMatchObject({ durum: "sonuc_yok", sebep: null, toplam: 0, uyari: [DAR], agent_action_hint: "proceed_with_caveat" });
    expect(r.notlar(`${DAR}:`)).toHaveLength(1);
    expect(r.notlar(`${DAR}:`)[0]).toContain("2–4 ayırt edici sözcük");
    expect(r.notlar(`${DAR}:`)[0]).toContain('"tam ifade"');
  });

  test("AYM'nin iki parçası da boşsa tek not düşer", async () => {
    const r = await ara({ metin: "itirazın iptali", mahkeme_duzeyi: ["anayasa"] });
    expect(r.zarf.uyari).toEqual([DAR]);
    expect(r.notlar(`${DAR}:`)).toHaveLength(1);
  });

  test("daraltan biz değilsek uyarı yok: tek sözcük, ajanın kendi işaretleri, metinsiz arama", async () => {
    for (const girdi of [{ metin: "kira" }, { metin: "+kira +tahliye" }, { metin: "kira -tahliye" }, { metin: '"itirazın iptali"' }, { esas_no: "2021/6946" }]) {
      const { zarf } = await ara({ ...girdi, mahkeme_duzeyi: ["yuksek_yargi"] }); // varsayılan düzey de daraltır (kendi sınamaları aşağıda)
      expect(zarf, JSON.stringify(girdi)).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("ifadeyi biz değiştirdiysek 0 sonuç kesin «yok» değildir (tek terimde ve bütün işaretleri ajan koyduysa da); not doğrudur ve giden ifade görünür", async () => {
    for (const metin of ['"müdahalenin men\'i"', '"Kanun\'un 347. maddesi"', "e-ticaret", "kâğıt", "+kira tahliye", '+"müdahalenin men\'i"', "+müdahalenin +men'i", "+kâğıt -senet"]) {
      const r = await ara({ metin });
      expect(r.zarf, metin).toMatchObject({ durum: "sonuc_yok", uyari: [DAR], agent_action_hint: "proceed_with_caveat" });
      const [not, ...baska] = r.notlar(`${DAR}:`);
      expect(baska, metin).toEqual([]);
      expect(not).not.toContain("bütün sözcükler"); // tek ifadede yanlış olurdu
      expect(not).toContain("yazdığınızdan farklı");
      expect(r.notlar("sorgu_dili: kaynağa giden ifade:"), metin).toHaveLength(1);
    }
  });

  test("canlı sonuç varsa uyarı yok; canlı 0 iken yalnız arşiv sonuç verdiyse uyarı yine düşer", async () => {
    expect((await ara({ metin: "kira tahliye" }, { bedesten: arama([kunye("A")]) })).zarf.uyari).toEqual([]);
    const karisik = await ara({ metin: "kira tahliye", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, { aym: arama([kunye("X", { kaynak: "aym", kimlik: "aym:NormDenetimi:x1", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null })]) });
    expect(karisik.zarf.uyari).not.toContain(DAR);
    arsivKolu.yanit = { ...BOS_ARSIV, ogeler: [kunye("ARS", { kaynak_kolu: "arsiv_sicak", arsiv_skoru: 1 })] };
    expect((await ara({ metin: "kira tahliye" })).zarf).toMatchObject({ durum: "sonuc_var", uyari: [DAR], agent_action_hint: "proceed_with_caveat" });
  });

  test("0 sonuç kanıt değilse suç sorguya atılmaz: kaynak hatası, sayfa ötesi, bozuk kanarya", async () => {
    expect((await ara({ metin: "kira tahliye" }, { bedesten: { tamam: false, sebep: "zaman_asimi" } })).zarf.uyari).not.toContain(DAR);
    expect((await ara({ metin: "kira tahliye", sayfa: 9 }, { bedesten: arama([], 12) })).zarf.uyari).not.toContain(DAR);
    const bozuk: BekciDurumu = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: "2026-12-22T06:00:00+03:00", durum: "bozuk", toplam: 0 } } };
    expect((await ara({ metin: "kira tahliye" }, {}, { durumlar: { bedesten: bozuk } })).zarf.uyari).not.toContain(DAR);
  });
});

// --- A3: ceza kapsamı ve alan süzmesi ------------------------------------------------------------------------------------

const HUKUK = kunye("HUKUK");
const CEZA = kunye("CEZA", { daire: "12. Ceza Dairesi" });
const CGK = kunye("CGK", { daire: "Ceza Genel Kurulu" });
const KYB_CEZA = kunye("KYBC", { tur: "KYB", daire: "5. Ceza Dairesi" });
const KYB_HUKUK = kunye("KYBH", { tur: "KYB", daire: "3. Hukuk Dairesi" });
const KYB_ALANSIZ = kunye("KYBX", { tur: "KYB", daire: "Büyük Genel Kurul" });
const IBBGK = kunye("IBBGK", { daire: "İçtihadı Birleştirme Büyük Genel Kurulu" });
const DAIRESIZ = kunye("DAIRESIZ", { daire: null });
const DANISTAY = kunye("DANISTAY", { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire" });
const YEREL = kunye("YEREL", { tur: "YERELHUKUK", mahkeme: "İstanbul 3. Asliye Ticaret Mahkemesi", daire: null, ilk_derece_kaynagi: "dogrudan_metin" });
const ISTINAF = kunye("ISTINAF", { tur: "ISTINAFHUKUK", mahkeme: "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", daire: null });
const kimlikler = (z: Zarf): string[] => z.sonuclar.map((s) => (s.tip === "karar" ? s.kimlik.replace("bedesten:", "") : s.tip));

describe("A3: hukuk/ceza ayrımı sonuç künyesinden süzülür", () => {
  const YUKSEK = { mahkeme_duzeyi: ["yuksek_yargi"] } satisfies Partial<KararAraGirdisi>;
  const HUKUK_ALANI = { alan: ["hukuk"], ...YUKSEK } satisfies Partial<KararAraGirdisi>;
  const HEPSI = [HUKUK, CEZA, CGK, KYB_CEZA, KYB_HUKUK, KYB_ALANSIZ, IBBGK, DAIRESIZ];

  test("alan: [hukuk]: ceza dairesi ve kurulu (KYB de) elenir; adı alan söylemeyen karar kalır; toplam kaynağın sayısıdır", async () => {
    const r = await ara({ metin: "kira", ...HUKUK_ALANI }, { bedesten: arama(HEPSI, 124_421) });
    expect(r.govdeler("bedesten").map((g) => g["turler"])).toEqual([["YARGITAYKARARI", "KYB"]]);
    expect(kimlikler(r.zarf)).toEqual(["HUKUK", "KYBH", "KYBX", "IBBGK", "DAIRESIZ"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 124_421, uyari: [], agent_action_hint: "auto_proceed", kapsam_notu: null });
    const [not, ...baska] = r.notlar("alan_suzgeci:");
    expect(baska).toEqual([]);
    for (const parca of ["3 ceza kararı elendi", "istenen alan: hukuk", 'görmek için alan: ["hukuk","ceza"]', "toplam (124421) süzülmemiştir", "daire"]) expect(not).toContain(parca);
  });

  test("alan: [ceza] Bedesten'de sorgulanır, hukuk elenir; kaynak alanı ayıramıyor uyarısı DÜŞMEZ", async () => {
    const r = await ara({ metin: "kira", alan: ["ceza"], ...YUKSEK }, { bedesten: arama(HEPSI, 9) });
    expect(r.govdeler("bedesten").map((g) => g["turler"])).toEqual([["YARGITAYKARARI", "KYB"]]);
    expect(kimlikler(r.zarf)).toEqual(["CEZA", "CGK", "KYBC", "KYBX", "IBBGK", "DAIRESIZ"]);
    expect(r.zarf).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed", kapsam_notu: null });
    expect(r.notlar("alan_suzgeci:")[0]).toContain("2 hukuk kararı elendi");
  });

  test("alan: [hukuk, ceza] ve bedesten_turler süzmez", async () => {
    for (const girdi of [{ metin: "kira", alan: ["hukuk", "ceza"], ...YUKSEK }, { metin: "kira", bedesten_turler: ["YARGITAYKARARI", "KYB"] }] satisfies KararAraGirdisi[]) {
      const r = await ara(girdi, { bedesten: arama(HEPSI) });
      expect(kimlikler(r.zarf), JSON.stringify(girdi)).toHaveLength(HEPSI.length);
      expect(r.notlar("alan_suzgeci:")).toEqual([]);
    }
  });

  test("yalnız Yargıtay kararları (YARGITAYKARARI, KYB) süzülür: Danıştay, istinaf ve yerel kararlara dokunulmaz", async () => {
    const r = await ara({ metin: "kira", alan: ["idare", "ceza"] }, { bedesten: arama([HUKUK, DANISTAY, ISTINAF, YEREL, CEZA]) });
    expect(kimlikler(r.zarf)).toEqual(["DANISTAY", "ISTINAF", "YEREL", "CEZA"]);
  });

  test("en geniş sorguda da Bedesten'e aynı ifadeyle TEK istek gider (kaynağın hız kovası `getir` ile ortaktır); konuda en çok iki", async () => {
    const r = await ara({ metin: '"kira tahliye"', alan: ["hukuk", "ceza", "idare"], mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"], daire: "15. CD" });
    expect(r.govdeler("bedesten").map((g) => g["turler"])).toEqual([["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"]]);
    expect((await ara({ ...(r.zarf.sorgu as KararAraGirdisi), metin: "kira tahliye" })).govdeler("bedesten")).toHaveLength(2);
  });

  test("süzme sayfayı boşaltırsa sonuc_yok DENMEZ: indeks_yok + istemci_tarafi_suzme", async () => {
    const r = await ara({ metin: "kira", ...HUKUK_ALANI }, { bedesten: arama([CEZA, CGK], 99_861) });
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", uyari: ["istemci_tarafi_suzme"], agent_action_hint: "proceed_with_caveat" });
    expect(r.zarf.sorgu_yorumu.notlar).toContain("ayrinti.bedesten: istemci_tarafi_suzme_bos");
    expect(r.notlar("alan_suzgeci:")[0]).toContain("2 ceza kararı elendi");
    expect(r.notlar("alan_suzgeci:")[0]).toContain("toplam (99861) süzülmemiştir"); // zarfın `toplam`ı bu yolda null: sayı yalnız notta
  });

  test("elenen kararın künyesi de önbelleğe yazılır (karar_getir kimliği çözebilsin)", async () => {
    const r = await ara({ metin: "kira", ...HUKUK_ALANI }, { bedesten: arama([HUKUK, CEZA]) });
    expect([...r.onbellek.values()].some((v) => v.includes("bedesten:CEZA"))).toBe(true);
  });

  test("ceza yalnız yüksek yargıda var: eksik düzey × alan çiftleri nota yazılır", async () => {
    const ceza = await ara({ metin: "kira", alan: ["ceza"], mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] }, { bedesten: arama([CEZA]) });
    expect(ceza.zarf).toMatchObject({ durum: "sonuc_var", kapsam_notu: "kamuya_acik_kaynak_yok", agent_action_hint: "proceed_with_caveat" });
    expect(ceza.notlar("kapsam_boslugu:")).toEqual(["kapsam_boslugu: kamuya açık kaynak yok ya da eksik: istinaf × ceza, ilk_derece × ceza; istenen öbür düzey ve alanlar arandı"]);
    const ikisi = await ara({ metin: "kira", alan: ["hukuk", "ceza"], mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, { bedesten: arama([CEZA]) });
    expect(ikisi.notlar("kapsam_boslugu:")[0]).toContain("eksik: istinaf × ceza;");
    // hiçbir şey aranmadıysa not yok (boş planda `kaynak_aktif_degil` + kapsam_notu zaten bunu söyler)
    const bosPlan = await ara({ metin: "kira", alan: ["ceza"], mahkeme_duzeyi: ["istinaf"] });
    expect(bosPlan.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kamuya_acik_kaynak_yok" });
    expect(bosPlan.notlar("kapsam_boslugu:")).toEqual([]);
  });
});

// --- Varsayılan alan: süzgeç yok -------------------------------------------------------------------------------------------

describe("varsayılan alan: alan verilmezse alan süzgeci yoktur", () => {
  const YUKSEK = ["YARGITAYKARARI", "KYB"];
  const HEPSI = [HUKUK, CEZA, CGK, KYB_CEZA, KYB_HUKUK, KYB_ALANSIZ, IBBGK, DAIRESIZ, DANISTAY];
  type Sonuclanan = Awaited<ReturnType<typeof ara>>;
  const turler = (r: Sonuclanan): unknown[] => r.govdeler("bedesten").map((g) => g["turler"]);
  const bilgi = (eksikler: string): string => `kapsam_bilgisi: kamuya açık kaynağı yok ya da eksik alanlar: ${eksikler}; sonuçlar bu alanları tam kapsamaz`;

  test("düzeysiz ve alansız: Yargıtay'ın bütün daireleri ve Danıştay TEK istekte; hiçbir karar elenmez, sayfa ile toplam tutar", async () => {
    const r = await ara({ metin: "kira" }, { bedesten: arama(HEPSI) });
    expect(turler(r)).toEqual([[...YUKSEK, "DANISTAYKARAR"]]);
    expect(kimlikler(r.zarf)).toEqual(["HUKUK", "CEZA", "CGK", "KYBC", "KYBH", "KYBX", "IBBGK", "DAIRESIZ", "DANISTAY"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: HEPSI.length, uyari: [], agent_action_hint: "auto_proceed", kapsam_notu: null });
    for (const onek of ["alan_suzgeci:", "kapsam_boslugu:", "kapsam_bilgisi:"]) expect(r.notlar(onek), onek).toEqual([]);
    expect(r.arsivGirdisi).not.toHaveProperty("alan"); // arşiv kolu varsayılanı aynı sabitten okur
    // yalnız ceza kararı taşıyan sayfa da olduğu gibi döner
    expect((await ara({ metin: "kira" }, { bedesten: arama([CEZA, CGK], 99_861) })).zarf).toMatchObject({ durum: "sonuc_var", toplam: 99_861, uyari: [] });
  });

  test("alt düzey alansız istendi: kamuya açık alanı aranır; eksik alan uyarı değil bilgidir", async () => {
    for (const [mahkeme_duzeyi, beklenen, not] of [
      [["istinaf"], ["ISTINAFHUKUK"], bilgi("istinaf (ceza, idare)")],
      [["ilk_derece"], ["YERELHUKUK"], bilgi("ilk_derece (ceza, idare)")],
      [["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"], [...YUKSEK, "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"], bilgi("istinaf (ceza, idare), ilk_derece (ceza, idare)")],
    ] satisfies [KararAraGirdisi["mahkeme_duzeyi"], string[], string][]) {
      const r = await ara({ metin: "kira", mahkeme_duzeyi });
      expect(turler(r), not).toEqual([beklenen]);
      expect(r.zarf, not).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat", kapsam_notu: null });
      expect(r.notlar("kapsam_boslugu:"), not).toEqual([]);
      expect(r.notlar("kapsam_bilgisi:")).toEqual([not]);
    }
    expect((await ara({ metin: "kira", mahkeme_duzeyi: ["istinaf"] }, { bedesten: arama([ISTINAF]) })).zarf).toMatchObject({ durum: "sonuc_var", kapsam_notu: "secki", agent_action_hint: "auto_proceed" });
    // kabul betiğinin K7 sorgusu dört düzeyi yazar, alan yazmaz: `karar_ara`nın bütün aktif kaynaklarına gider
    const dort = await ara({ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"] });
    expect(dort.zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["aym", "aym", "bedesten"]);
  });

  test("Danıştay'ı taşıyan kaynak kapalıysa düzeysiz arama da bunu söyler (varsayilan_kapsam «Danıştay» der ama canlıda aranmamıştır)", async () => {
    const { kaynaklar } = aktifJson as unknown as FederasyonManifestleri;
    const bedestenKapali: FederasyonManifestleri = { kaynaklar: { ...kaynaklar, bedesten: { ...kaynaklar["bedesten"]!, durum: "kapali" } } };
    const r = await ara({ metin: "kira" }, {}, { manifestler: bedestenKapali });
    expect(r.cagrilar.map((c) => c.kaynak)).toEqual(["yargitay"]);
    expect(r.notlar("kapsam_bilgisi:")).toEqual([bilgi("yuksek_yargi (idare)")]);
    expect(r.zarf.kapsam_notu).toBeNull();
    // daire kendi alanını söyler: aranmayan öbür alan onu ilgilendirmez
    expect((await ara({ metin: "kira", daire: "9. HD" }, {}, { manifestler: bedestenKapali })).notlar("kapsam_bilgisi:")).toEqual([]);
    // hiçbir şey aranmadıysa not yok (`kaynak_aktif_degil` + kapsam_notu zaten bunu söyler)
    const bosPlan = await ara({ metin: "kira", daire: "Danıştay 6. Daire", mahkeme_duzeyi: ["yuksek_yargi"] }, {}, { manifestler: bedestenKapali });
    expect(bosPlan.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kamuya_acik_kaynak_yok" });
    expect(bosPlan.notlar("kapsam_bilgisi:")).toEqual([]);
  });

  test("alan yazıldıysa eksiği boşluktur, üç alanın üçü de yazılmış olsa bile; bilgi notu düşmez", async () => {
    const bos = await ara({ metin: "kira", alan: ["ceza"], mahkeme_duzeyi: ["istinaf"] });
    expect(bos.cagrilar).toEqual([]);
    expect(bos.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kamuya_acik_kaynak_yok", agent_action_hint: "proceed_with_caveat" });
    const hepsi = await ara({ metin: "kira", alan: [...ALANLAR], mahkeme_duzeyi: ["istinaf"] });
    expect(turler(hepsi)).toEqual([["ISTINAFHUKUK"]]);
    expect(hepsi.zarf).toMatchObject({ kapsam_notu: "kamuya_acik_kaynak_yok", agent_action_hint: "proceed_with_caveat" });
    expect(hepsi.notlar("kapsam_boslugu:")[0]).toContain("eksik: istinaf × ceza, istinaf × idare;");
    for (const r of [bos, hepsi]) expect(r.notlar("kapsam_bilgisi:")).toEqual([]);
  });

  test("istenen düzeyin hiçbir alanı kamuya açık değilse alansız istek de boşluktur", async () => {
    const { kaynaklar } = gercekManifestler as unknown as FederasyonManifestleri;
    const bedesten = { ...kaynaklar["bedesten"]!, kapsam: kaynaklar["bedesten"]!.kapsam.filter((k) => k.mahkeme_duzeyi !== "istinaf") };
    const istinafsiz: FederasyonManifestleri = { kaynaklar: { ...kaynaklar, bedesten } };
    const kismi = await ara({ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, {}, { manifestler: istinafsiz });
    expect(kismi.zarf).toMatchObject({ kapsam_notu: "kamuya_acik_kaynak_yok", agent_action_hint: "proceed_with_caveat" });
    expect(kismi.notlar("kapsam_boslugu:")).toEqual(["kapsam_boslugu: kamuya açık kaynak yok ya da eksik: istinaf; istenen öbür düzey ve alanlar arandı"]);
    expect(kismi.notlar("kapsam_bilgisi:")).toEqual([]);
    expect((await ara({ metin: "kira", mahkeme_duzeyi: ["istinaf"] }, {}, { manifestler: istinafsiz })).zarf).toMatchObject({ durum: "kaynak_erisilemedi", kapsam_notu: "kamuya_acik_kaynak_yok" });
    // AYM alan taşımaz: alan yazılmış olsa da eksiği yalnız düzeyin adıdır
    const aymKapali: FederasyonManifestleri = { kaynaklar: { ...kaynaklar, aym: { ...kaynaklar["aym"]!, durum: "kapali" } } };
    const aymsiz = await ara({ metin: "kira", alan: ["hukuk"], mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, {}, { manifestler: aymKapali });
    expect(aymsiz.notlar("kapsam_boslugu:")[0]).toContain("eksik: anayasa;");
  });

  test("tanınan daire alanını kendisi söyler: yalnız onun türü sorulur; alt düzeyde alanı daraltmaz", async () => {
    for (const [daire, beklenen, alan] of [["9. HD", YUKSEK, "hukuk"], ["12. CD", YUKSEK, "ceza"], ["Danıştay 6. Daire", ["DANISTAYKARAR"], "idare"]] as const) {
      const r = await ara({ metin: "kira", daire });
      expect(turler(r), daire).toEqual([beklenen]);
      expect(r.arsivGirdisi.alan, daire).toEqual([alan]);
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: [], kapsam_notu: null });
    }
    // kaynak daire süzgecini uygulamazsa öbür alanın kararı yine elenir
    const karisik = await ara({ metin: "kira", daire: "12. CD" }, { bedesten: arama([CEZA, HUKUK]) });
    expect(kimlikler(karisik.zarf)).toEqual(["CEZA"]);
    expect(karisik.notlar("alan_suzgeci:")[0]).toContain("1 hukuk kararı elendi");
    const istinafta = await ara({ metin: "kira", daire: "12. CD", mahkeme_duzeyi: ["istinaf"] });
    expect(turler(istinafta)).toEqual([["ISTINAFHUKUK"]]);
    expect(istinafta.zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["eslesme_belirsiz"], kapsam_notu: null });
  });

  test("mahkeme_turu: boşluk istenen türün alanına bakar; bilgi notu düşmez", async () => {
    const aktif = { manifestler: aktifJson as unknown as FederasyonManifestleri };
    const aile = await ara({ metin: "kira", mahkeme_turu: ["Aile"] }, {}, aktif);
    expect(aile.govdeler("yargitay").map((g) => g["mahkeme_turu_adlari"])).toEqual([["Aile"]]);
    expect(aile.zarf.kapsam_notu).toBeNull();
    const agirCeza = await ara({ metin: "kira", mahkeme_turu: ["Ağır Ceza"] }, {}, aktif);
    expect(agirCeza.govdeler("yargitay").map((g) => g["mahkeme_turu_adlari"])).toEqual([["Ağır Ceza"]]); // eski `hukuk` varsayılanı bu adı hiç aramazdı
    expect(agirCeza.zarf).toMatchObject({ kapsam_notu: "kamuya_acik_kaynak_yok", agent_action_hint: "proceed_with_caveat" });
    expect(agirCeza.notlar("kapsam_boslugu:")[0]).toContain("eksik: ilk_derece × ceza;");
    const alanli = await ara({ metin: "kira", alan: ["ceza"], mahkeme_turu: ["Ağır Ceza"] }, {}, aktif);
    expect(alanli.notlar("kapsam_boslugu:")).toEqual(["kapsam_boslugu: kamuya açık kaynak yok ya da eksik: istinaf × ceza, ilk_derece × ceza; istenen öbür düzey ve alanlar arandı"]); // çift bir kez
    for (const r of [aile, agirCeza, await ara({ metin: "kira", mahkeme_turu: ["Aile"], mahkeme_duzeyi: ["ilk_derece"] })]) expect(r.notlar("kapsam_bilgisi:")).toEqual([]);
  });
});

// --- A4: daire adı ---------------------------------------------------------------------------------------------------------

describe("A4: daire kaynağın tam adıyla gider", () => {
  test("kısaltma tam ada çevrilir ve söylenir; tam ad yazan ajana not düşmez", async () => {
    const r = await ara({ metin: "kira", daire: "9. HD" }, { bedesten: arama([HUKUK]) });
    expect(r.govdeler("bedesten")[0]!["birim_adi"]).toBe("9. Hukuk Dairesi");
    expect(r.notlar("daire:")).toEqual(["daire: kaynağın tam adına çevrildi: 9. Hukuk Dairesi"]);
    expect(r.arsivGirdisi).toMatchObject({ daire: "9. Hukuk Dairesi", alan: ["hukuk"] });
    const tam = await ara({ metin: "kira", daire: "9. Hukuk Dairesi" }, { bedesten: arama([HUKUK]) });
    expect(tam.govdeler("bedesten")[0]!["birim_adi"]).toBe("9. Hukuk Dairesi");
    expect(tam.notlar("daire:")).toEqual([]);
  });

  test("EN ÖNEMLİ KENAR: ceza dairesi istenip alan verilmediyse alan dairenindir, kararları elenmez", async () => {
    for (const daire of ["12. Ceza Dairesi", "12 CD"]) {
      const r = await ara({ metin: "kira", daire }, { bedesten: arama([CEZA], 2_242) });
      expect(kimlikler(r.zarf), daire).toEqual(["CEZA"]);
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_var", toplam: 2_242, uyari: [], agent_action_hint: "auto_proceed", kapsam_notu: null });
      expect(r.notlar("alan_suzgeci:")).toEqual([]);
      expect(r.arsivGirdisi).toMatchObject({ daire: "12. Ceza Dairesi", alan: ["ceza"] });
    }
  });

  test("alan açıkça verildiyse ona uyulur: çelişen daire boş sayfa ve elenme notu verir", async () => {
    const r = await ara({ metin: "kira", daire: "12 CD", alan: ["hukuk"] }, { bedesten: arama([CEZA]) });
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", agent_action_hint: "proceed_with_caveat" });
    expect(r.notlar("alan_suzgeci:")[0]).toContain("1 ceza kararı elendi");
    expect(r.arsivGirdisi.alan).toEqual(["hukuk"]);
  });

  test("Danıştay dairesi: alan verilmediyse yalnız Danıştay türü sorulur", async () => {
    for (const [daire, ad] of [["6. D.", "6. Daire"], ["Danıştay 6. Daire", "6. Daire"], ["İDDK", "İdare Dava Daireleri Kurulu"]] as const) {
      const r = await ara({ metin: "imar", daire }, { bedesten: arama([DANISTAY]) });
      expect(r.govdeler("bedesten")[0], daire).toMatchObject({ birim_adi: ad });
      expect(r.govdeler("bedesten")[0]!["turler"], daire).toEqual(["DANISTAYKARAR"]);
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_var", uyari: [], kapsam_notu: null });
      expect(r.arsivGirdisi, daire).toMatchObject({ daire: ad, alan: ["idare"] });
    }
    // yüksek yargı istenmediyse ya da alan açıkça verildiyse plan genişlemez
    for (const girdi of [{ metin: "imar", daire: "6. D.", mahkeme_duzeyi: ["istinaf"] }, { metin: "imar", daire: "6. D.", alan: ["hukuk"] }] satisfies KararAraGirdisi[]) {
      expect((await ara(girdi)).govdeler("bedesten")[0]!["turler"], JSON.stringify(girdi)).not.toContain("DANISTAYKARAR");
    }
  });

  test("tanınmayan ad olduğu gibi gider; 0 sonuç «yok» diye geçilmez", async () => {
    for (const daire of ["Ceza", "İstanbul 3. Asliye Ticaret Mahkemesi"]) {
      const r = await ara({ metin: "kira", daire });
      expect(r.govdeler("bedesten")[0]!["birim_adi"]).toBe(daire);
      expect(r.arsivGirdisi.daire).toBe(daire);
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar("daire: kaynak dairenin tam adını ister")).toHaveLength(1);
      expect(r.zarf.sorgu_yorumu.notlar[0]).toContain("0 sonuç böyle bir karar olmadığını göstermez");
    }
    const bulundu = await ara({ metin: "kira", daire: "İstanbul 3. Asliye Ticaret Mahkemesi" }, { bedesten: arama([YEREL]) });
    expect(bulundu.zarf.uyari).toEqual([]);
    expect(bulundu.notlar("daire:")).toEqual([]);
  });

  test("tanınan ad aranan türlerde bulunamazsa 0 sonuç yine belirsizdir (istinaf dairesi mahkemenin tam adını ister)", async () => {
    for (const girdi of [
      { metin: "kira", daire: "9. HD", mahkeme_duzeyi: ["istinaf"] },
      { metin: "kira", daire: "9. HD", bedesten_turler: ["ISTINAFHUKUK"] },
      { metin: "kira", daire: "6. D.", alan: ["hukuk"] },
    ] satisfies KararAraGirdisi[]) {
      expect((await ara(girdi)).zarf, JSON.stringify(girdi)).toMatchObject({ durum: "sonuc_yok", uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("kaynakta ölçülmemiş kurul adında (Başkanlar Kurulu) 0 sonuç belirsizdir; ölçülen dört kurulda gerçek sonuc_yok'tur", async () => {
    for (const daire of ["Hukuk Daireleri Başkanlar Kurulu", "Yargıtay Ceza Daireleri Başkanlar Kurulu"]) {
      const r = await ara({ metin: "kira", daire });
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar("daire: kaynak dairenin tam adını ister")[0], daire).toContain("kaynaktaki yazımı doğrulanmadı");
    }
    for (const daire of ["HGK", "CGK", "İDDK", "VDDK"]) expect((await ara({ metin: "kira", daire })).zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
  });

  test("kapatılan daire öbür tanınan daireler gibidir: önek atılarak sorulur, 0 sonuç sonuc_yok'tur", async () => {
    for (const daire of ["15. CD", "(Kapatılan) 15. Ceza Dairesi", "Yargıtay (Kapatılan) 15. CD"]) {
      const r = await ara({ esas_no: "2019/1022", daire });
      expect(r.govdeler("bedesten")[0]!["birim_adi"], daire).toBe("15. Ceza Dairesi");
      expect(r.arsivGirdisi, daire).toMatchObject({ daire: "15. Ceza Dairesi", alan: ["ceza"] });
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar("daire:"), daire).toEqual(["daire: kaynağın tam adına çevrildi: 15. Ceza Dairesi"]);
    }
  });

  test("tanınan ve aranan dairede 0 sonuç gerçek sonuc_yok'tur; AYM bölümü için daire uyarısı düşmez", async () => {
    for (const girdi of [{ metin: "kira", daire: "9. HD" }, { metin: "kira", daire: "12. Ceza Dairesi" }, { metin: "kira", daire: "6. Daire" }]) {
      expect((await ara(girdi)).zarf, girdi.daire).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
    }
    const aym = await ara({ metin: "kira", daire: "Birinci Bölüm", mahkeme_duzeyi: ["anayasa"] });
    expect(aym.zarf.uyari).toEqual(["filtre_yok_sayildi"]);
    expect(aym.notlar("daire:")).toEqual([]);
  });

  test("Yargıtay REST eşleyicisi özgün daire adını almaya devam eder", async () => {
    const r = await ara({ metin: "kira", daire: "9. HD" }, {}, { manifestler: aktifJson as unknown as FederasyonManifestleri });
    expect(r.govdeler("yargitay")[0]!["daire_adlari"]).toEqual(["9. HD"]);
  });
});

// --- Varsayılan düzey: yalnız Yargıtay ve Danıştay ---------------------------------------------------------------------------

describe("varsayılan düzey: mahkeme_duzeyi verilmezse yalnız Yargıtay ve Danıştay aranır", () => {
  const BAM = "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi";
  const YUKSEK = ["YARGITAYKARARI", "KYB"];
  const UC_DUZEY = [...YUKSEK, "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"];
  type Sonuclanan = Awaited<ReturnType<typeof ara>>;
  const turler = (r: Sonuclanan): unknown => r.govdeler("bedesten")[0]?.["turler"];
  const kapsam = (r: Sonuclanan): string[] => r.notlar("varsayilan_kapsam:");

  test("düzeysiz: canlı da arşiv de yalnız yüksek yargıyı arar; tek kısa not kapsamı söyler, uyarı düşmez", async () => {
    const r = await ara({ metin: "kira" }, { bedesten: arama([HUKUK], 5_000) });
    expect(turler(r)).toEqual([...YUKSEK, "DANISTAYKARAR"]);
    expect(r.arsivGirdisi.mahkeme_duzeyi).toEqual(["yuksek_yargi"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed", kapsam_notu: null });
    expect(kapsam(r)).toEqual([
      'varsayilan_kapsam: mahkeme_duzeyi verilmedi, arama yalnız Yargıtay ve Danıştay ile sınırlı; istinaf ve ilk derece için mahkeme_duzeyi: ["istinaf","ilk_derece"], tek konuya daraltmak için alan (hukuk, ceza ya da idare)',
    ]);
  });

  test("not yalnız açık kaynağı olan düzeyi önerir; hangisinin olduğu manifestten okunur", async () => {
    const kaynaklar = gercekManifestler.kaynaklar as unknown as FederasyonManifestleri["kaynaklar"];
    const olmadan = (...duzeyler: string[]): FederasyonManifestleri => ({ kaynaklar: { ...kaynaklar, bedesten: { ...kaynaklar["bedesten"]!, kapsam: kaynaklar["bedesten"]!.kapsam.filter((k) => !duzeyler.includes(k.mahkeme_duzeyi!)) } } });
    const not = async (m: FederasyonManifestleri) => kapsam(await ara({ metin: "kira" }, { bedesten: arama([HUKUK], 5_000) }, { manifestler: m }))[0];
    expect(await not(olmadan("istinaf"))).toContain('; ilk derece için mahkeme_duzeyi: ["ilk_derece"], tek konuya daraltmak için');
    expect(await not(olmadan("istinaf", "ilk_derece"))).toContain("; istinaf ve ilk derece için kamuya açık kaynak yok, tek konuya daraltmak için");
  });

  test("alan verildiyse not aranan mahkemeyi ondan söyler ve daraltmayı yeniden önermez; eksik düzey × alan notu düşmez", async () => {
    for (const [alan, beklenenTurler, mahkeme] of [
      [["hukuk"], YUKSEK, "Yargıtay"],
      [["ceza"], YUKSEK, "Yargıtay"],
      [["idare"], ["DANISTAYKARAR"], "Danıştay"],
      [["idare", "hukuk"], [...YUKSEK, "DANISTAYKARAR"], "Yargıtay ve Danıştay"],
    ] as const) {
      const r = await ara({ metin: "kira", alan: [...alan] }, { bedesten: arama([DAIRESIZ], 5_000) });
      expect(turler(r), alan.join()).toEqual(beklenenTurler);
      const oneri = (alan as readonly string[]).includes("hukuk") ? 'istinaf ve ilk derece için mahkeme_duzeyi: ["istinaf","ilk_derece"]' : "bu alanda istinaf ve ilk derece için kamuya açık kaynak yok";
      expect(kapsam(r), alan.join()).toEqual([`varsayilan_kapsam: mahkeme_duzeyi verilmedi, arama yalnız ${mahkeme} ile sınırlı (alan: ${alan.join(", ")}); ${oneri}`]);
      expect(r.notlar("kapsam_boslugu:"), alan.join()).toEqual([]);
      expect(r.zarf.kapsam_notu, alan.join()).toBeNull();
    }
  });

  test("0 sonuç «böyle bir karar yok» diye okunmaz: aynı not öbür düzeylerin aranmadığını söyler, sorgu_dar_olabilir düşer", async () => {
    for (const girdi of [{ metin: "kira" }, { esas_no: "2021/6946" }, { metin: "kira", alan: ["ceza"] }] satisfies KararAraGirdisi[]) {
      const r = await ara(girdi);
      expect(r.zarf, JSON.stringify(girdi)).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
      expect(kapsam(r), JSON.stringify(girdi)).toHaveLength(1);
      expect(kapsam(r)[0]).toContain("öbür düzeyler aranmadı; ");
      expect(r.notlar("bos_arama: 0 sonuç böyle bir karar olmadığını göstermez")).toHaveLength(1);
      expect(kapsam(r)[0]).toContain("alan" in girdi ? "kamuya açık kaynak yok" : 'mahkeme_duzeyi: ["istinaf","ilk_derece"]');
      expect(kapsam(r)[0]).not.toContain("daraltmak"); // 0 sonucu daraltmak işe yaramaz
      expect(r.notlar("sorgu_dar_olabilir:")).toEqual([]); // ifade değişmedi: neden yalnız kapsam
    }
  });

  test("kaynak yanıt vermediyse ya da sonuç arşivden geldiyse 0 sonuç uyarısı düşmez; kapsam notu kalır", async () => {
    const hatali = await ara({ metin: "kira" }, { bedesten: { tamam: false, sebep: "zaman_asimi" } });
    expect(hatali.zarf).toMatchObject({ durum: "kaynak_erisilemedi", uyari: [] });
    arsivKolu.yanit = { ...BOS_ARSIV, ogeler: [kunye("ARS", { tur: "YARGITAY", kaynak: "yargitay", kaynak_kolu: "arsiv_soguk" })] };
    const arsivden = await ara({ metin: "kira" });
    expect(arsivden.zarf).toMatchObject({ durum: "sonuc_var", uyari: [] });
    for (const r of [hatali, arsivden]) {
      expect(kapsam(r)).toHaveLength(1);
      expect(kapsam(r)[0]).not.toContain("öbür düzeyler aranmadı");
    }
    // bir kaynak hata verirken öbürü gerçekten 0 döndüyse o 0 yine eksik kapsamdandır
    arsivKolu.yanit = BOS_ARSIV;
    const kismi = await ara({ metin: "kira" }, { yargitay: { tamam: false, sebep: "zaman_asimi" } }, { manifestler: aktifJson as unknown as FederasyonManifestleri });
    expect(kismi.zarf).toMatchObject({ durum: "kaynak_erisilemedi", uyari: ["sorgu_dar_olabilir"] });
    expect(kapsam(kismi)[0]).toContain("öbür düzeyler aranmadı");
  });

  test("düzeyi ajan ya da tür seçimi belirlediyse varsayılan yoktur: not ve uyarı düşmez, 0 sonuç gerçektir", async () => {
    for (const [girdi, beklenen] of [
      [{ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"] }, [...YUKSEK, "DANISTAYKARAR"]],
      [{ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] }, UC_DUZEY],
      [{ metin: "kira", bedesten_turler: ["ISTINAFHUKUK"] }, ["ISTINAFHUKUK"]],
    ] satisfies [KararAraGirdisi, string[]][]) {
      const r = await ara(girdi);
      expect(turler(r), JSON.stringify(girdi)).toEqual(beklenen);
      expect(kapsam(r), JSON.stringify(girdi)).toEqual([]);
      expect(r.zarf, JSON.stringify(girdi)).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("Yargıtay/Danıştay dairesi düzeyi kendisi söyler: alt düzey aranmaz, not düşmez, 0 sonuç gerçektir", async () => {
    for (const [daire, beklenen] of [["9. HD", YUKSEK], ["HGK", YUKSEK], ["12. Ceza Dairesi", YUKSEK], ["Danıştay 6. Daire", ["DANISTAYKARAR"]]] as const) {
      const r = await ara({ metin: "kira", daire });
      expect(turler(r), daire).toEqual(beklenen);
      expect(r.arsivGirdisi.mahkeme_duzeyi, daire).toEqual(["yuksek_yargi"]);
      expect(kapsam(r), daire).toEqual([]);
      expect(r.zarf, daire).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("istinaf ya da yerel mahkeme adı (tanınmayan her ad) verilince varsayılan onu boşa çıkarmaz: üç düzey de aranır, iki kolda da", async () => {
    for (const [daire, karar] of [[BAM, ISTINAF], ["İstanbul 3. Asliye Ticaret Mahkemesi", YEREL], ["Ankara Bölge İdare Mahkemesi 2. İdari Dava Dairesi", null], ["İstanbul BAM 13. HD", null], ["Danıştay 5. Daire Başkanlığı", null]] as const) {
      const r = await ara({ metin: "kira", daire }, { bedesten: arama(karar === null ? [] : [karar]) });
      expect(turler(r), daire).toEqual(UC_DUZEY);
      expect(r.arsivGirdisi, daire).toMatchObject({ daire, mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] });
      expect([...kapsam(r), ...r.notlar("kapsam_bilgisi:")], daire).toEqual([]);
      expect(r.zarf, daire).toMatchObject(karar === null ? { durum: "sonuc_yok", uyari: ["eslesme_belirsiz"] } : { durum: "sonuc_var", uyari: [] });
    }
    // düzey açıkça verildiyse ona uyulur
    expect(turler(await ara({ metin: "kira", daire: BAM, mahkeme_duzeyi: ["istinaf"] }))).toEqual(["ISTINAFHUKUK"]);
  });

  test("mahkeme_turu yalnız ilk derecede karşılık bulur: varsayılan onu da kapsar; kaynak kapalıyken yanıt sonuc_yok OLMAZ", async () => {
    const acik = await ara({ metin: "kira", mahkeme_turu: ["Asliye Ticaret"] }, {}, { manifestler: aktifJson as unknown as FederasyonManifestleri });
    expect(acik.govdeler("yargitay").map((g) => g["mahkeme_turu_adlari"])).toEqual([["Asliye Ticaret"]]);
    expect(acik.govdeler("bedesten")).toEqual([]);
    expect(kapsam(acik)).toEqual([]);
    const kapali = await ara({ metin: "kira", mahkeme_turu: ["Asliye Ticaret"] });
    expect(kapali.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kamuya_acik_kaynak_yok" });
    expect(kapsam(kapali)).toEqual([]);
  });
});

// --- A5: yüksek yargı görünmüyor ---------------------------------------------------------------------------------------------

// Canlı, 28 Aralık 2026: beş zorunlu terimle 3 karar, yalnız söz öbeğiyle 30, istinaf ve ilk derecede 278. Ajan 3 kararı görüp «bu konuda karar yok» dedi.
describe("az sonuç: neden az olduğu ve ne yapılacağı notların başında yazar", () => {
  const UZUN = '"aracı hizmet sağlayıcı" satıcı ayıplı mal sorumluluk';
  const KAPSAM = 'varsayilan_kapsam: yalnız Yargıtay ve Danıştay arandı, istinaf ve ilk derece aranmadı: mahkeme_duzeyi: ["istinaf","ilk_derece"] ile sorun';
  const bas = (r: Awaited<ReturnType<typeof ara>>, n = 2): string[] => r.zarf.sorgu_yorumu.notlar.slice(0, n);

  test("terim sayısını, kısa örneği ve aranmayan düzeyleri söyler; yeni istek atmaz, uyarı düşürmez", async () => {
    const r = await ara({ metin: UZUN }, { bedesten: arama([HUKUK], 3) });
    expect(bas(r)).toEqual(['az_sonuc: canlı aramada 3 karar çıktı, 5 terimin hepsi zorunlu tutuldu; daha az sözcükle (örn. metin: "aracı hizmet sağlayıcı") yinelenirse daha çok karar gelebilir', KAPSAM]);
    expect(r.notlar("varsayilan_kapsam:")).toHaveLength(1);
    expect(r.govdeler("bedesten")).toHaveLength(1);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 3, uyari: [], agent_action_hint: "auto_proceed" });
  });

  test("az, 10'dan azdır; 0 sonuçta yalnız kapsam öne gelir, sözcükleri var olan uyarı anlatır", async () => {
    expect((await ara({ metin: UZUN }, { bedesten: arama([HUKUK], 9) })).notlar("az_sonuc:")).toHaveLength(1);
    const on = await ara({ metin: UZUN }, { bedesten: arama([HUKUK], 10) });
    expect(on.notlar("az_sonuc:")).toEqual([]);
    expect(on.notlar("varsayilan_kapsam:")[0]).toContain("mahkeme_duzeyi verilmedi");
    expect(bas(on, 1)[0]).not.toContain("varsayilan_kapsam");
    const sifir = await ara({ metin: UZUN });
    expect(sifir.notlar("az_sonuc:")).toEqual([]);
    expect(sifir.notlar("sorgu_dar_olabilir:")).toHaveLength(1);
    expect(bas(sifir)).toEqual([expect.stringMatching(/^bos_arama: /), expect.stringMatching(/^varsayilan_kapsam: .*öbür düzeyler aranmadı/)]);
  });

  test("tek terimde sözcük azaltma önerilmez, kapsam yine öndedir", async () => {
    for (const metin of ['"aracı hizmet sağlayıcı"', "kira"]) {
      const r = await ara({ metin }, { bedesten: arama([HUKUK], 5) });
      expect(r.notlar("az_sonuc:"), metin).toEqual([]);
      expect(bas(r, 1), metin).toEqual([KAPSAM]);
    }
  });

  test("tırnaksız konuda son giden ifadeye bakılır; öbek yoksa örnek yazılmaz; dışlanan sözcük sayılmaz", async () => {
    const yalniz = (ifade: string, toplam: number): Record<string, Yanit> => ({ bedesten: (i) => ((i.govde as { phrase: string }).phrase === ifade ? arama([HUKUK], toplam) : arama([])) });
    const not = async (g: KararAraGirdisi, y: Record<string, Yanit>) => (await ara(g, y)).notlar("az_sonuc:")[0];
    const konu = "kıdem tazminatı zamanaşımı";
    expect(await not({ metin: konu }, yalniz('+"kıdem tazminatı zamanaşımı"', 2))).toContain('canlı aramada 2 karar çıktı, 2 terimin hepsi zorunlu tutuldu; daha az sözcükle (örn. metin: "kıdem tazminatı") yinelenirse');
    expect(await not({ metin: konu }, yalniz("+kıdem +tazminatı +zamanaşımı", 4))).toContain("canlı aramada 4 karar çıktı, 3 terimin hepsi zorunlu tutuldu; daha az sözcükle yinelenirse");
    expect(await not({ metin: "kira tespit -tahliye" }, { bedesten: arama([HUKUK], 4) })).toContain(" 2 terimin hepsi");
    // Metinden süzgece geçen daire örnekte yitmez.
    expect(await not({ metin: `3. HD ${konu}` }, yalniz('+"kıdem tazminatı zamanaşımı"', 2))).toContain('(örn. daire: 3. Hukuk Dairesi, metin: "kıdem tazminatı")');
  });

  // Bir haftalık aralıkta çıkan 1 karar da az sonuçtur: nedeni sözcükler olmayabilir.
  test("tarih aralığı da neden olarak anılır, tek terimde de; aralığı uygulamayan kaynağın kararında anılmaz", async () => {
    const HAFTA = { tarih_bas: "2026-12-01", tarih_bit: "2026-12-07" };
    const cok = await ara({ metin: UZUN, ...HAFTA }, { bedesten: arama([HUKUK], 1) });
    expect(bas(cok, 1)).toEqual([
      'az_sonuc: canlı aramada 1 karar çıktı, 5 terimin hepsi zorunlu tutuldu, arama 2026-12-01 ile 2026-12-07 arasıyla sınırlı; daha az sözcükle (örn. metin: "aracı hizmet sağlayıcı") ya da daha geniş tarih aralığıyla yinelenirse daha çok karar gelebilir',
    ]);
    const tek = await ara({ metin: '"aracı hizmet sağlayıcı"', ...HAFTA }, { bedesten: arama([HUKUK], 1) });
    expect(bas(tek)).toEqual(["az_sonuc: canlı aramada 1 karar çıktı, arama 2026-12-01 ile 2026-12-07 arasıyla sınırlı; daha geniş tarih aralığıyla yinelenirse daha çok karar gelebilir", KAPSAM]);
    const aym = await ara({ metin: UZUN, mahkeme_duzeyi: ["anayasa"], ...HAFTA }, { aym: arama([kunye("X", { kaynak: "aym", kimlik: "aym:NormDenetimi:x1", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null })], 1) });
    expect(aym.notlar("yok_sayilan_filtre: aym")).not.toEqual([]);
    expect(aym.notlar("az_sonuc:")).toEqual([expect.not.stringContaining("tarih")]);
  });

  test("düzeyi ajan verdiyse kapsam notu yoktur; açık kaynağı olmayan alanda düzey önerilmez", async () => {
    const r = await ara({ metin: UZUN, mahkeme_duzeyi: ["istinaf", "ilk_derece"] }, { bedesten: arama([ISTINAF], 3) });
    expect([r.notlar("az_sonuc:").length, r.notlar("varsayilan_kapsam:").length]).toEqual([1, 0]);
    const idare = await ara({ metin: UZUN, alan: ["idare"] }, { bedesten: arama([DANISTAY], 3) });
    expect(bas(idare)[1]).toBe("varsayilan_kapsam: yalnız Danıştay arandı (alan: idare); bu alanda istinaf ve ilk derece için kamuya açık kaynak yok");
  });

  test("sonraki sayfada, numarayla aramada ve kaynak yanıt vermediyse yazılmaz; kapsam notu olağan hâliyle sondadır", async () => {
    for (const [g, y] of [
      [{ metin: UZUN, sayfa: 2 }, arama([HUKUK], 3)],
      [{ metin: UZUN, esas_no: "2021/6946" }, arama([HUKUK], 3)],
      [{ metin: UZUN, karar_no: "2021/6946" }, arama([HUKUK], 3)],
      [{ esas_no: "2021/6946" }, arama([HUKUK], 1)],
      [{ metin: UZUN }, { tamam: false, sebep: "zaman_asimi" }],
    ] as [KararAraGirdisi, CagriSonucu][]) {
      const r = await ara(g, { bedesten: y });
      expect(r.notlar("az_sonuc:"), JSON.stringify(g)).toEqual([]);
      expect(r.notlar("varsayilan_kapsam:"), JSON.stringify(g)).toEqual([expect.stringContaining("mahkeme_duzeyi verilmedi")]);
    }
  });
});

// İnceleme, 28 Aralık 2026: Bedesten hiç yanıt vermemişken ilk not az kararı sözcük sayısına bağlıyordu.
describe("az sonuç, düşen parçayla: neden sözcükler değil, aranamayan kaynaktır", () => {
  const UZUN = '"aracı hizmet sağlayıcı" satıcı ayıplı mal sorumluluk';
  const IKISI = { mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } satisfies Partial<KararAraGirdisi>;
  const aymKarari = kunye("X", { kaynak: "aym", kimlik: "aym:NormDenetimi:x1", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null });
  /** AYM'nin iki parçasından biri `n` karar bulur, öbürü boştur. */
  const aym = (n: number): Yanit => (i) => ((i.govde as { tip: string }).tip === "NormDenetimi" && n > 0 ? arama([aymKarari], n) : arama([]));
  const hata = (sebep: "zaman_asimi" | "hiz_siniri", ayrinti?: string): CagriSonucu => ({ tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });
  const ilk = (r: Awaited<ReturnType<typeof ara>>): string => r.zarf.sorgu_yorumu.notlar[0]!;
  const GOSTERMEZ = "bu konuda başka karar olmadığını göstermez";

  test("ilk not düşen kaynağı mahkemeleriyle adlandırır, sözcük azaltmayı önermez", async () => {
    const r = await ara({ metin: UZUN, ...IKISI }, { bedesten: hata("zaman_asimi"), aym: aym(4) });
    expect(ilk(r)).toBe(`eksik_arama: bedesten (Yargıtay, Danıştay) araması tamamlanamadı (zaman_asimi); canlı aramada çıkan 4 karar yalnız yanıt veren kaynaklardandır, ${GOSTERMEZ}`);
    expect(r.notlar("az_sonuc:")).toEqual([]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 4, agent_action_hint: "proceed_with_caveat" });
  });

  test("yanıt verenler boş döndüyse de söylenir; ortak sınırda da, kaynağın kendi engelinde de aynıdır", async () => {
    expect(ilk(await ara({ metin: UZUN, ...IKISI }, { bedesten: hata("zaman_asimi"), aym: aym(0) }))).toBe("eksik_arama: bedesten (Yargıtay, Danıştay) araması tamamlanamadı (zaman_asimi); yanıt veren kaynaklarda karar çıkmadı, bu konuda karar olmadığını göstermez");
    for (const ayrinti of ["jeton_yok", "HTTP 429"]) {
      const r = await ara({ metin: UZUN, ...IKISI }, { bedesten: hata("hiz_siniri", ayrinti), aym: aym(2) });
      expect(ilk(r), ayrinti).toContain("bedesten (Yargıtay, Danıştay) araması tamamlanamadı (hiz_siniri); canlı aramada çıkan 2 karar");
      expect(r.notlar("az_sonuc:"), ayrinti).toEqual([]);
    }
  });

  test("aranan düzeyler ne ise onlar yazılır; AYM'nin düşen parçası dava tipiyle adlandırılır", async () => {
    const hepsi = await ara({ metin: UZUN, mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"] }, { bedesten: hata("zaman_asimi"), aym: aym(4) });
    expect(ilk(hepsi)).toContain("bedesten (Yargıtay, Danıştay, istinaf, ilk derece) araması");
    const yarisi = await ara({ metin: UZUN, ...IKISI }, { bedesten: arama([HUKUK], 3), aym: (i) => ((i.govde as { tip: string }).tip === "NormDenetimi" ? hata("zaman_asimi") : arama([])) });
    expect(ilk(yarisi)).toContain("eksik_arama: aym.NormDenetimi araması tamamlanamadı (zaman_asimi); canlı aramada çıkan 3 karar");
    expect(yarisi.notlar("az_sonuc:")).toEqual([]);
  });

  test("sonuç az değilse, hiçbir kaynak yanıt vermediyse, sonraki sayfada ve numarayla aramada yazılmaz", async () => {
    const dusen = hata("zaman_asimi");
    expect((await ara({ metin: UZUN, ...IKISI }, { bedesten: dusen, aym: aym(10) })).notlar("eksik_arama:")).toEqual([]);
    expect((await ara({ metin: UZUN, ...IKISI }, { bedesten: dusen, aym: dusen })).notlar("eksik_arama:")).toEqual([]);
    expect((await ara({ metin: UZUN, sayfa: 2, ...IKISI }, { bedesten: dusen, aym: aym(4) })).notlar("eksik_arama:")).toEqual([]);
    expect((await ara({ metin: UZUN, esas_no: "2021/6946", ...IKISI }, { bedesten: dusen, aym: aym(4) })).notlar("eksik_arama:")).toEqual([]);
  });

  // İnceleme (Y2), 28 Aralık 2026: Bedesten yanıt vermiş, kararları alan süzgecinde elenmişti; «tamamlanamadı» sözü `alan_suzgeci` notuyla çelişiyordu.
  test("sayfası alan süzgecinde boşalan kaynak düşmüş sayılmaz: nedeni alan_suzgeci söyler, sözcükler de suçlanmaz", async () => {
    const HUKUK_ISTENDI = { metin: UZUN, alan: ["hukuk"], ...IKISI } satisfies KararAraGirdisi;
    for (const n of [2, 0]) {
      const r = await ara(HUKUK_ISTENDI, { bedesten: arama([CEZA, CGK, KYB_CEZA], 3), aym: aym(n) });
      expect(r.zarf.kaynaklar_durumu.find((k) => k.kaynak === "bedesten"), String(n)).toMatchObject({ durum: "erisilemedi", sebep: "indeks_yok" });
      expect([...r.notlar("eksik_arama:"), ...r.notlar("az_sonuc:")], String(n)).toEqual([]);
      expect(r.notlar("alan_suzgeci:"), String(n)).toEqual([expect.stringContaining("bu sayfadan 3 ceza kararı elendi")]);
    }
    // Gerçekten düşen parça yine yazılır; elenen kararlar varken çıkan karar sayılmaz.
    for (const n of [2, 0]) {
      const r = await ara(HUKUK_ISTENDI, { bedesten: arama([CEZA], 1), aym: (i) => ((i.govde as { tip: string }).tip === "BireyselBasvuru" ? hata("zaman_asimi") : (aym(n) as (i: CagriIstegi) => CagriSonucu)(i)) });
      expect(ilk(r), String(n)).toBe("eksik_arama: aym.BireyselBasvuru araması tamamlanamadı (zaman_asimi); bu konuda başka karar olmadığını göstermez");
    }
  });

  // Kanaryası bozuk kaynağın boş yanıtına güvenilmez: o arama tamamlanmış sayılmaz.
  test("kanaryası bozuk kaynağın boş yanıtı eksik aramadır", async () => {
    const bozuk: BekciDurumu = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: new Date().toISOString(), durum: "bozuk", toplam: 0 } as unknown as BekciDurumu["son_kanarya"][string] } };
    const kova = (gercekManifestler.kaynaklar as unknown as FederasyonManifestleri["kaynaklar"])["bedesten"]!.kova;
    const r = await ara({ metin: UZUN, ...IKISI }, { aym: aym(2) }, { durumlar: { [kova]: bozuk } });
    expect(ilk(r)).toContain("eksik_arama: bedesten (Yargıtay, Danıştay) araması tamamlanamadı (ayristirma_kaymasi); canlı aramada çıkan 2 karar");
  });

  test("konunun ikinci isteği yapılamadıysa da azlık sözcüklere bağlanmaz", async () => {
    const r = await ara(
      { metin: "kıdem tazminatı zamanaşımı", ...IKISI },
      {
        bedesten: (i) => ((i.govde as { phrase: string }).phrase === '+"kıdem tazminatı zamanaşımı"' ? arama([HUKUK], 2) : hata("zaman_asimi")),
        aym: (i) => ((i.govde as { sorgu: string }).sorgu === "+kıdem +tazminatı +zamanaşımı" ? arama([aymKarari], 1) : arama([])),
      },
    );
    expect(r.notlar("az_sonuc:")).toEqual([]);
    expect(r.notlar("arama_yolu: bedesten: ")).toEqual([expect.stringContaining("ikinci istek yapılamadı (zaman_asimi). Öbür kararları tek istekle aramak için metin: ")]);
  });
});

// İnceleme, 28 Aralık 2026: konu araması iki istek harcar, ret çoğu kez ikincisine düşer; ne zaman yineleneceği yazmıyordu, notlar da dolu sınıra yeni istek öneriyordu.
describe("ortak sınır doluyken notlar yeni istek önermez", () => {
  const KONU = "kıdem tazminatı zamanaşımı";
  const RET = (ayrinti: string): CagriSonucu => ({ tamam: false, sebep: "hiz_siniri", ayrinti });
  /** İlk istek `n` karar bulur, ikincisi reddedilir. */
  const ikincisiDusen = (n: number, ayrinti: string): Record<string, Yanit> => ({ bedesten: (i) => ((i.govde as { phrase: string }).phrase === `+"${KONU}"` ? arama(["A", "B"].slice(0, n).map((id) => kunye(id))) : RET(ayrinti)) });
  const ONERI = /metin: |mahkeme_duzeyi: \[|alan: \[|tek konuya daraltmak|yeniden arayın|ile sorun/u;

  test.each(["jeton_yok", "kuyruk_dolu"])("ikinci istek reddedildiyse (%s) ilkinin kararları döner, reddin satırları yazılır", async (kod) => {
    const r = await ara({ metin: KONU }, ikincisiDusen(2, kod));
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 2, uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat", sonuclar: [{ kimlik: "bedesten:A" }, { kimlik: "bedesten:B" }] });
    expect(r.notlar("ayrinti.bedesten:")).toEqual([`ayrinti.bedesten: ${kod}`]);
    expect(r.notlar("bedesten: ")).toEqual([expect.stringMatching(/şu an doludur; yaklaşık 45 sn sonra yeniden deneyin$/)]);
    expect(r.notlar("arama_yolu:")).toEqual([`arama_yolu: yalnız tam ifadeyi ("${KONU}") taşıyan 2 karar döndü; sözcükleri ayrı arayan ikinci istek yapılamadı (hiz_siniri)`]);
    expect(r.notlar("varsayilan_kapsam:")).toEqual(["varsayilan_kapsam: mahkeme_duzeyi verilmedi, arama yalnız Yargıtay ve Danıştay ile sınırlı; istinaf ve ilk derece aranmadı"]);
    expect(r.zarf.sorgu_yorumu.notlar.filter((n) => ONERI.test(n))).toEqual([]);
  });

  test("ilk istek boşsa ya da o da reddedildiyse de önermez", async () => {
    const bos = await ara({ metin: KONU }, ikincisiDusen(0, "jeton_yok"));
    expect(bos.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri" });
    expect(bos.notlar("arama_yolu:")).toEqual([`arama_yolu: tam ifadeyle ("${KONU}") karar bulunamadı; sözcükleri ayrı arayan ikinci istek yapılamadı (hiz_siniri)`]);
    expect(bos.notlar("ayrinti.bedesten:")).toHaveLength(1);
    for (const r of [bos, await ara({ metin: KONU }, { bedesten: RET("jeton_yok") })]) expect(r.zarf.sorgu_yorumu.notlar.filter((n) => ONERI.test(n))).toEqual([]);
  });

  test("öbür kaynağın ve alan süzgecinin notları da önermez", async () => {
    const ceza = kunye("C", { daire: "12. Ceza Dairesi" });
    const r = await ara({ metin: KONU, alan: ["hukuk"] }, { bedesten: (i) => ((i.govde as { phrase: string }).phrase === `+"${KONU}"` ? arama([kunye("A"), ceza]) : RET("jeton_yok")) });
    expect(r.notlar("alan_suzgeci:")).toEqual(["alan_suzgeci: bu sayfadan 1 ceza kararı elendi (istenen alan: hukuk; bedesten hukuk ile cezayı ayırmaz). toplam (2) süzülmemiştir"]);
    expect(r.zarf.sorgu_yorumu.notlar.filter((n) => ONERI.test(n))).toEqual([]);
    const aymBos = await ara({ metin: KONU, mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, { bedesten: RET("jeton_yok") });
    expect(aymBos.zarf.uyari).toContain("sorgu_dar_olabilir");
    expect(aymBos.zarf.sorgu_yorumu.notlar.filter((n) => ONERI.test(n))).toEqual([]);
  });

  test("toplu çağrının kendi payı ve kaynağın 429'u ortak sınır değildir: öneriler yerindedir", async () => {
    for (const ayrinti of ["istek_payi", "HTTP 429"]) {
      const r = await ara({ metin: KONU }, ikincisiDusen(2, ayrinti));
      expect(r.notlar("ayrinti.bedesten:"), ayrinti).toEqual([]);
      expect(r.notlar("arama_yolu:")[0], ayrinti).toContain("Öbür kararları tek istekle aramak için metin: +kıdem +tazminatı +zamanaşımı");
    }
  });
});

describe("A5: sayfada yüksek yargı kararı yoksa söylenir", () => {
  /** Karışık düzey yalnız açıkça istenir: varsayılan aramada yüksek yargının önüne geçecek karar yoktur. */
  const KARISIK = { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] } satisfies KararAraGirdisi;

  test("karışık düzey istendi, istinaf/ilk derece öne geçti: tek not", async () => {
    const r = await ara(KARISIK, { bedesten: arama([YEREL, ISTINAF], 5_000) });
    expect(r.govdeler("bedesten")[0]!["turler"]).toEqual(["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"]);
    expect(r.notlar("siralama:")).toHaveLength(1);
    expect(r.notlar("siralama:")[0]).toContain('mahkeme_duzeyi: ["yuksek_yargi"]');
    expect(r.notlar("siralama:")[0]).toContain("Bedesten sonuçları karar tarihine göre sıralı"); // AYM'ninki değil (ölçüldü)
    expect(r.zarf.agent_action_hint).toBe("auto_proceed"); // bilgi notudur: uyarı değil
  });

  test("yüksek yargı kararı varsa (canlı ya da arşiv), istenmediyse, tür seçildiyse ya da sonuç yoksa not yok", async () => {
    const cok = (...ogeler: Sonuc[]) => ({ bedesten: arama(ogeler, 5_000) });
    expect((await ara(KARISIK, cok(YEREL, HUKUK))).notlar("siralama:")).toEqual([]);
    expect((await ara(KARISIK, cok(YEREL, kunye("YENI", { tur: "YENITUR" })))).notlar("siralama:")).toEqual([]); // tanınmayan tür yüksek yargı olabilir: "yok" denmez
    expect((await ara({ metin: "kira" }, cok(YEREL))).notlar("siralama:")).toEqual([]); // varsayılan aramada kapsamı `varsayilan_kapsam` notu söyler
    expect((await ara({ metin: "kira", mahkeme_duzeyi: ["istinaf", "ilk_derece"] }, cok(YEREL))).notlar("siralama:")).toEqual([]);
    expect((await ara({ metin: "kira", bedesten_turler: ["YERELHUKUK"] }, cok(YEREL))).notlar("siralama:")).toEqual([]);
    expect((await ara(KARISIK)).notlar("siralama:")).toEqual([]);
    arsivKolu.yanit = { ...BOS_ARSIV, ogeler: [kunye("ARS", { tur: "YARGITAY", kaynak: "yargitay", kaynak_kolu: "arsiv_soguk" })] };
    expect((await ara(KARISIK, cok(YEREL))).notlar("siralama:")).toEqual([]);
  });

  test("gösterilmeyen sonuç yoksa ya da ajan belirli bir mahkeme istediyse suç sıralamada değildir: not yok", async () => {
    const { mahkeme_duzeyi } = KARISIK;
    expect((await ara({ esas_no: "2021/6946", mahkeme_duzeyi }, { bedesten: arama([YEREL]) })).notlar("siralama:")).toEqual([]); // 1 sonuç var, o da görünüyor
    expect((await ara({ ...KARISIK, sayfa: 3, boyut: 10 }, { bedesten: arama([YEREL], 21) })).notlar("siralama:")).toEqual([]); // son sayfa
    expect((await ara({ ...KARISIK, sayfa: 2, boyut: 10 }, { bedesten: arama([YEREL], 21) })).notlar("siralama:")).toHaveLength(1);
    expect((await ara({ ...KARISIK, daire: "İstanbul 3. Asliye Ticaret Mahkemesi" }, { bedesten: arama([YEREL], 5_000) })).notlar("siralama:")).toEqual([]);
  });
});

// --- A2: ajanın gördüğü açıklamalar --------------------------------------------------------------------------------------

describe("A2: araç ve alan açıklamaları sorgu dilini öğretir", () => {
  /** Açıklamadaki `(örn. …)` örneği: metinden okunur, böylece örnek gerçek davranıştan kopamaz. */
  const ornek = (alan: string): string => /\(örn\. (.+?)\)/u.exec(KARAR_ARA_ACIKLAMALARI[alan]!)![1]!;

  test("metin: sözcükler zorunlu, tam ifade, dışlama, 2–4 sözcük; örneği kaynağın diline aynen çevrilir", () => {
    const m = KARAR_ARA_ACIKLAMALARI["metin"]!;
    for (const parca of ["hepsi zorunlu", '"…" tam ifade', "- dışlar", "2–4 sözcükle, tırnak içinde", "Tırnaklı arama boş gelirse tırnaksız yeniden arayın", "En çok 250 karakter", "metin ya da esas_no zorunludur"]) expect(m).toContain(parca);
    expect(aramaIfadesi(ornek("metin"), { kip: "zorunlu" })).toMatchObject({ ifade: '+"işe iade" +fesih -sendika' });
  });

  test("metin: konu sözünü tırnak içinde yazmayı önerir; örneklerin ilk isteği yazıldığı gibidir, tırnaksız konunun yolunu da söyler", async () => {
    const m = KARAR_ARA_ACIKLAMALARI["metin"]!;
    const [, ilk, ikinci] = /Konu sözünü 2–4 sözcükle, tırnak içinde yazın \(([^;)]+); ([^)]+)\)/u.exec(m)!;
    expect([ilk, ikinci]).toEqual(['"kira tespit davası"', '"kıdem tazminatı" zamanaşımı']);
    for (const metin of [ilk!, ikinci!]) expect((await ara({ metin })).govdeler("bedesten"), metin).toEqual([expect.objectContaining({ phrase: aramaIfadesi(metin, { kip: "zorunlu" }).ifade })]);
    expect(m).toContain("2–5 sözcükte önce tam ifade aranır, sayfa dolmazsa sözcükler de");
    expect(m).toContain("Ayırt edici tek söz öbeğiyle başlayın, çok karar gelirse sözcük ekleyin");
    expect(KARAR_ARA_TANIMI.description).toContain("Sözcüklerin hepsi zorunludur: az sonuç çıkarsa sözcük azaltın");
    expect(KARAR_ARA_TANIMI.description).toContain("Konu sözünü tırnak içinde yazın");
  });

  test("metin: ne işleç DEĞİLDİR, ne aranmaz; `aym_ara` da bu açıklamayı taşır", () => {
    const m = KARAR_ARA_ACIKLAMALARI["metin"]!;
    for (const parca of ["OR, NOT, parantez ve * işleç değildir", "AYM dışlamayı uygulamaz", "«emsal karar» gibi sözler ve bir daire adı yazılabilir, daire süzgece geçer"]) expect(m).toContain(parca);
    const [, yazilan, aranan] = /tek harf aranmaz \((\S+) → (\S+)\)/u.exec(m)!;
    expect(aramaIfadesi(`657 ${yazilan}`, { kip: "zorunlu" }).ifade).toBe(`+657 +${aranan}`);
    expect(AymAraGirdisi.shape.metin.description).toBe(m);
  });

  test("daire: örneklerin hepsi kaynağın tam adına çevrilir; alan: dairenin alanı geçerlidir", () => {
    expect(ornek("daire").split(", ").map((o) => daireCoz(o)?.ad)).toEqual(["9. Hukuk Dairesi", "12. Ceza Dairesi", "Hukuk Genel Kurulu", "6. Daire"]);
    expect(KARAR_ARA_ACIKLAMALARI["alan"]).toContain("daire verilirse onun alanı");
  });

  test("düzey: varsayılan kapsam ve onu genişleten süzgeçler yazar; araç açıklaması kapsamı ilk 500 karakterde söyler", () => {
    const m = KARAR_ARA_ACIKLAMALARI["mahkeme_duzeyi"]!;
    expect(m).toContain(`Varsayılan: ${VARSAYILAN_DUZEYLER.join(", ")} (Yargıtay, Danıştay)`);
    expect(m).toContain("istinaf, ilk_derece ve anayasa istenirse aranır");
    expect(m).toMatch(/mahkeme_turu ya da .*daire.* verilirse istinaf ve ilk_derece de aranır/u);
    expect(KARAR_ARA_TANIMI.description.slice(0, 500)).toContain("Düzey verilmezse yalnız Yargıtay ve Danıştay aranır");
  });

  test("alan: verilmezse hepsi aranır; konu belliyse neden verileceği yazar", () => {
    const m = KARAR_ARA_ACIKLAMALARI["alan"]!;
    expect(m).toContain(`Varsayılan: hepsi (${VARSAYILAN_ALANLAR.join(", ")})`);
    expect(m).toContain("Danıştay için idare");
    expect(m).toMatch(/Konu belliyse verin: .*tarihe göre sıralı.*öbür alanların kararları araya girer/u);
    expect(KARAR_ARA_TANIMI.description).toMatch(/Alan verilmezse hukuk, ceza ve idare kararları tarih sırasında karışık gelir; konu belliyse alan verin/u);
  });

  test("araç açıklaması: 0 sonuç hiçbir zaman «karar yok» değildir (ilk 500 karakterde); en çok 2.048 karakter", () => {
    const d = KARAR_ARA_TANIMI.description;
    expect(d.slice(0, 500)).toContain("Boş sonuç, uyari boş olsa da 'karar yok' demek değildir: kaynak bütün kararları taşımaz; Yargıtay ya da Danıştay kararını tek tek kunye_dogrula ile sorun.");
    expect(d.slice(0, 500)).toContain("metin ya da esas_no zorunludur");
    expect([...d].length).toBeLessThanOrEqual(2048);
  });

  test("araç açıklaması: sıra kaynağa göredir; toplam süzülmemiştir", () => {
    const d = KARAR_ARA_TANIMI.description;
    expect(d).toMatch(/Bedesten sonuçları karar tarihine göre sıralıdır \(yeni önce\), ilgi sırası yoktur; tırnaksız konuda tam ifadeyi taşıyan az sayıda karar 1\. sayfanın başına alınır\. AYM sonuçları tarihe göre sıralı değildir/u);
    expect(d).toContain("toplam kaynağın sayısıdır, alan süzgecinden öncedir");
  });

  test("araç açıklaması: arşivin ne aradığı dürüstçe yazar", () => {
    const d = KARAR_ARA_TANIMI.description;
    for (const parca of ["ilgiye göre gelir ve sözcüklerin hepsini taşımayabilir", "büyük bölümünde metin aranmaz", "esas_no ile bulunur (karar_no tek başına yetmez)", "daire yazılmazsa bütün dairelere bakılır", "Arşivde bulunmamak kararın olmadığı anlamına gelmez"]) expect(d).toContain(parca);
  });
});

describe("karar_ara açıklaması kurul kararlarını kurum_karari_ara'ya gönderir (tur 36)", () => {
  test("tek cümle, 2.048 sınırı içinde", () => {
    expect(KARAR_ARA_TANIMI.description).toContain("Kurul kararları (KVKK, Rekabet, Reklam, RTÜK, SPK, TİHEK, avukat disiplini…) burada değildir, kurum_karari_ara'dadır. ");
    expect([...`Düstur (Türk hukuku): ${KARAR_ARA_TANIMI.description}`].length).toBeLessThanOrEqual(2_048);
  });
});
