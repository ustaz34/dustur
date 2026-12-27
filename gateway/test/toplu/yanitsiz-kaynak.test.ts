// Kaynak çağrı sürerken yanıt vermez olursa (27 Aralık 2026 canlı denemesi): ilk belge beklenir, kalanlar aynı kaynağı bir daha beklemeden arşivden gelir. Arşiv sahtedir (`duzen.ts`), metinler sentetiktir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kararAraZarfi, kararGetirZarfi } from "../../src/araclar/karar";
import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { KISA_BEKLENDI } from "../../src/bekci-reddi";
import { federasyonAra } from "../../src/federasyon";
import { KAYNAK_ARIZASI } from "../../src/kaynak/sabitler";
import { kunyeDogrula } from "../../src/kunye-dogrula";
import type { Sebep } from "../../src/tipler";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arama, arsivKanunu, arsivSahtesi, BAS, belge, durul, duzen, hata, kararKunyesi, type Duzen, type Kanun } from "./duzen";

const arsivde = vi.hoisted(() => new Set<string>());
vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a),
  arsivMevzuatGetir: async (_: unknown, { no }: { no: string }) =>
    arsivde.has(no) ? { tur: "bulundu", kunye: arsivKanunu(no, `SENTETİK KANUN ${no}`), metin: `Arşivdeki sentetik metin ${no}.`, ham_sha256: "a".repeat(64), ayiklama: null } : { tur: "yok" },
}));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a),
  arsivdenKararGetir: async () => ({ durum: "yok", notlar: [] }),
}));

const NOLAR = ["6098", "4857", "6698", "6502"];
const KANUNLAR: Kanun[] = NOLAR.map((no) => ({ no, ad: `SENTETİK KANUN ${no}`, maddeler: ["1"] }));
const belgeler = NOLAR.map((no) => ({ ad: `k${no}`, tr_uri: `tr://kanun/${no}` }));

beforeEach(() => {
  arsivde.clear();
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

/** Bedesten'in mevzuat araması `ms` sonra bu sebeple düşer. */
function dusen(sebep: Sebep, ms: number, ayrinti?: string): Duzen {
  const d = duzen({ kanunlar: KANUNLAR });
  d.bekci.yanit("bedesten/mevzuat_ara", () => ((d.saat.now += ms), hata(sebep, ayrinti)));
  return d;
}
const satiri = (z: Zarf, ad: string): any => z.sonuclar.find((s) => s.tip === "toplu_is" && s.ad === ad);
const dokumu = (z: Zarf): string => z.dokum!.satirlar.join("\n");

// Art arda gelen tekil çağrılar: kısa bekleyişi bekçi uygular (`bekci.workers.test.ts`), arşiv yedeği olan isteği araç işaretler.
describe("tekil çağrıda kısa bekleyiş", () => {
  test("arsiv_yedegi_olan_istek_isaretlenir", async () => {
    const isaretler = async (kos: (d: Duzen) => Promise<unknown>): Promise<unknown[]> => {
      const d = duzen({ kanunlar: KANUNLAR });
      await kos(d);
      return [...new Set(d.bekci.giden.map(({ istek }) => `${istek.kaynak}: ${istek.arsiv_yedekli ?? false}`))];
    };
    expect(await isaretler((d) => mevzuatGetirZarfi(d.ctx, { mevzuat_no: "6098" }))).toEqual(["bedesten: true"]);
    expect(await isaretler((d) => kararAraZarfi(d.ctx, { metin: '"kira"' }))).toEqual(["bedesten: true"]);
    const karar = { tur: "karar", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/2" };
    expect(await isaretler((d) => kunyeDogrula(d.ctx, { atiflar: [karar] }))).toEqual(["bedesten: true"]);
    // Yedeği istemeyen ya da yedeği olmayan istek sonuna dek beklenir: karar metninde arşive önce bakılmıştır; gerekçe ve mülga metin arşivde yoktur, kanun atıfı arşive sorulmaz.
    for (const kimlik of [{ kimlik: "bedesten:1" }, { tr_uri: "tr://yargitay/3-hukuk-dairesi/2024-1/2025-2" }]) {
      expect((await isaretler((d) => kararGetirZarfi(d.ctx, kimlik))).filter((i) => i !== "yargitay: false"), JSON.stringify(kimlik)).toEqual(["bedesten: false"]);
    }
    expect(await isaretler((d) => mevzuatGetirZarfi(d.ctx, { mevzuat_no: "6098", gerekce: true }))).toEqual(["bedesten: false"]);
    expect(await isaretler((d) => mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://mulga/818" }))).toEqual(["bedesten: false"]);
    expect(await isaretler((d) => kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "6098", madde: "1" }] }))).toEqual(["bedesten: false"]);
    // Alıntının aranacağı metni arşiv veremez.
    expect(await isaretler((d) => (d.bekci.yanit("bedesten/ara", arama([kararKunyesi({ daire: "3. Hukuk Dairesi", esas: "2024/1", karar: "2025/2" })])), kunyeDogrula(d.ctx, { atiflar: [{ ...karar, alinti: "sentetik alıntı metni" }] })))).toEqual(["bedesten: true", "bedesten: false"]);
    expect(await isaretler((d) => mevzuatGetirZarfi(d.ctx, { mevzuat_no: "6098", nereden: "canli" }))).toEqual(["bedesten: false"]);
    expect(await isaretler((d) => kararGetirZarfi(d.ctx, { kimlik: "aym:NormDenetimi:00000001-0000-4000-8000-000000000000" }))).toEqual(["aym: false"]);
  });

  test("kisa_beklenen_belge_arsivden_gelir_ve_nedeni_yazar", async () => {
    arsivde.add("6098");
    const d = duzen({ kanunlar: KANUNLAR });
    d.bekci.yanit("bedesten/mevzuat_ara", hata("zaman_asimi", KISA_BEKLENDI));
    const z = await mevzuatGetirZarfi(d.ctx, { mevzuat_no: "6098" });
    expect([z.durum, z.uyari.includes("bayat_veri"), z.belgeler.length]).toEqual(["sonuc_var", true, 1]);
    expect(z.sorgu_yorumu.notlar.join(" ")).toMatch(/az önce yanıt vermedi, en çok 8 saniye beklendi.*belge arşivden döndü/);
  });
});

describe("yanıt vermeyen kaynak", () => {
  for (const [sebep, ms, ayrinti] of [["zaman_asimi", 25_000], ["baglanti_kesildi", 25_000], ["http_503", 200, KAYNAK_ARIZASI]] as const) {
    test(`${sebep}: kalan_belgeler_beklemeden_arsivden_gelir`, async () => {
      NOLAR.forEach((no) => arsivde.add(no));
      const d = dusen(sebep, ms, ayrinti);
      const z = await topluYurut(d.ctx, { belgeler });
      expect([d.bekci.izler, d.saat.now - BAS]).toEqual([["bedesten/mevzuat_ara"], ms]); // tek istek, tek bekleyiş
      expect(z.dokum).toMatchObject({ tam: 0, yarim: 4, yapilamayan: 0 });
      expect(z.belgeler.map((b) => [b.kunye?.tip === "mevzuat" && b.kunye.mevzuat_no, b.kunye?.tip === "mevzuat" && b.kunye.kaynak_kolu])).toEqual(NOLAR.map((no) => [no, "arsiv_tohum"]));
      for (const { ad } of belgeler) {
        // Yaşı ve canlı kaynağın yanıt vermediği, tekli çağrıdaki sözle.
        expect(satiri(z, ad), ad).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli", uyari: expect.arrayContaining(["bayat_veri"]) });
        expect(satiri(z, ad).notlar.join(" "), ad).toMatch(new RegExp(`canlı kaynaklardan alınamadı \\(${sebep}\\): belge arşivden döndü \\(arsiv_tohum, alinma_zamani 2026-12-15`));
        expect(satiri(z, ad).notlar.join(" "), ad).not.toContain("istek payı");
      }
      expect(z.kalanlar).toEqual({ belgeler });
    });
  }

  test("arsivde_olmayan_icin_kaynak_yanit_vermiyor_denir", async () => {
    ["6098", "6502"].forEach((no) => arsivde.add(no));
    const d = dusen("zaman_asimi", 25_000);
    const z = await topluYurut(d.ctx, { belgeler });
    expect(d.bekci.giden).toHaveLength(1);
    expect(z.dokum).toMatchObject({ yarim: 2, yapilamayan: 2 });
    expect(dokumu(z)).toMatch(/k4857, k6698: YAPILAMADI \(kaynak yanıt vermiyor/);
    expect(dokumu(z)).not.toMatch(/süre bitti|sonucu boş/);
    expect(z.kalanlar).toEqual({ belgeler });
  });

  // Aynı kaynağı önce arama düşürdüyse belgeler onu yeniden beklemez.
  test("aramada_dusen_kaynak_belgeyi_bekletmez", async () => {
    NOLAR.forEach((no) => arsivde.add(no));
    const d = duzen({ kanunlar: KANUNLAR });
    d.bekci.yanit("bedesten/mevzuat_ara", () => ((d.saat.now += 20_000), hata("zaman_asimi")));
    const z = await topluYurut(d.ctx, { aramalar: [{ ad: "a1", arac: "mevzuat_ara", girdi: { mevzuat_no: "6098" } }], belgeler });
    expect(d.bekci.izler.filter((i) => i.startsWith("bedesten/"))).toEqual(["bedesten/mevzuat_ara"]);
    expect(z.belgeler).toHaveLength(4);
  });

  // Kaynağın kendi arızası her belgede ve aramada sözle anlatılır: ajan onu kendi sorgusunun ya da kapının hatası sanmasın.
  test("kaynagin_arizasi_satirlarda_soylenir", async () => {
    NOLAR.forEach((no) => arsivde.add(no));
    for (const islem of ["mevzuat_ara", "mevzuat_metni", "getir", "ara"]) {
      const d = duzen({ kanunlar: KANUNLAR });
      if (islem !== "ara") d.bekci.yanit("bedesten/madde_agaci", hata("http_404"));
      d.bekci.yanit(`bedesten/${islem}`, hata("http_503", KAYNAK_ARIZASI));
      const g: Parameters<typeof topluYurut>[1] =
        islem === "ara" ? { aramalar: [{ ad: "x", arac: "karar_ara", girdi: { metin: '"kira"' } }] } : { belgeler: [islem === "getir" ? { ad: "x", kimlik: "bedesten:1" } : { ad: "x", tr_uri: "tr://kanun/6098" }] };
      const z = await topluYurut(d.ctx, g);
      expect(dokumu(z), islem).toMatch(/x: .*kaynak yanıt vermiyor/);
      if (islem.startsWith("mevzuat")) expect(satiri(z, "x").notlar.join(" "), islem).toContain("kaynağın kendi sunucusu hata veriyor, sizin sorgunuzla ilgisi yok");
      else {
        const arac = islem === "ara" ? federasyonAra(d.ctx, { metin: '"kira"' } as never) : kararGetirZarfi(d.ctx, { kimlik: "bedesten:1" });
        expect((await arac).sorgu_yorumu.notlar.join(" "), islem).toContain("kaynağın kendi sunucusu hata veriyor, sizin sorgunuzla ilgisi yok");
      }
    }
  });

  // İşin beklemeden bıraktığı istek kovanın sırasını tutar: sonraki belge onun arkasında bekletilmez. mevzuat.gov.tr yedeği 10 saniyede bırakılır.
  test("asili_kalan_yedek_bir_kez_beklenir", async () => {
    NOLAR.forEach((no) => arsivde.add(no));
    const d = duzen({ kanunlar: KANUNLAR });
    for (const islem of ["mevzuat_metni", "madde_agaci"]) d.bekci.yanit(`bedesten/${islem}`, hata("http_500"));
    d.bekci.yanit("mevzuat_gov/ara", () => new Promise(() => undefined));
    let biten: Zarf | undefined;
    const soz = topluYurut(d.ctx, { belgeler }).then((z) => (biten = z));
    await durul();
    await d.saat.ilerle(12_000);
    await durul();
    expect(biten?.belgeler).toHaveLength(4);
    await soz;
    expect(d.bekci.izler.filter((i) => i.startsWith("mevzuat_gov/"))).toHaveLength(1);
  });

  // Kararların arşivi Bedesten'in yedeğidir: sonraki aramalar onu beklemeden arşivin kararlarıyla döner, canlısı alınamadığı için yarımdır.
  test("sonraki_karar_aramalari_arsivden_gelir", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", () => ((d.saat.now += 20_000), hata("zaman_asimi")));
    const sozler = ["kira", "nafaka", "ecrimisil"];
    for (const [i, s] of sozler.entries()) d.arsiv.kararlar.set(`"${s}"`, { ogeler: [{ ...kararKunyesi({ daire: "3. Hukuk Dairesi", esas: `2019/${i + 1}`, karar: `2020/${i + 1}` }), kaynak_kolu: "arsiv_soguk" }] });
    const z = await topluYurut(d.ctx, { aramalar: sozler.map((s, i) => ({ ad: `a${i}`, arac: "karar_ara", girdi: { metin: `"${s}"` } })) });
    expect(d.saat.now - BAS).toBe(20_000);
    for (const i of [0, 1, 2]) expect(satiri(z, `a${i}`), `a${i}`).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli", gosterilen: 1 });
  });

  // Yavaş tek yanıt kaynağın düştüğünü göstermez: sonraki isteğe yanıt veren kaynağa belge için yine sorulur.
  test("yeniden_yanit_veren_kaynaga_sorulur", async () => {
    const d = duzen();
    let kez = 0;
    d.bekci.yanit("kvkk/ara", () => (kez++ === 0 ? hata("zaman_asimi") : arama([])));
    const aramalar = ["kamera kaydı", "parmak izi"].map((sorgu, i) => ({ ad: `a${i}`, arac: "kurum_karari_ara" as const, girdi: { kurum: "kvkk", sorgu } }));
    await topluYurut(d.ctx, { aramalar, belgeler: [{ ad: "b", kimlik: "kvkk:2024-1" }] });
    expect(d.bekci.izler).toContain("kvkk/getir");
  });

  test("baska_kaynak_etkilenmez_arsivi_olmayanin_obur_belgesi_denenir", async () => {
    const d = duzen({ kanunlar: KANUNLAR });
    let kez = 0;
    d.bekci.yanit("aym/getir", async () => (kez++ === 0 ? ((d.saat.now += 20_000), hata("zaman_asimi")) : belge("Sentetik karar metni.")));
    const aym = [1, 2].map((n) => ({ ad: `m${n}`, kimlik: `aym:NormDenetimi:0000000${n}-0000-4000-8000-000000000000` }));
    const z = await topluYurut(d.ctx, { belgeler: [...aym, belgeler[0]!] });
    expect(d.bekci.izler.filter((i) => i === "aym/getir")).toHaveLength(2);
    expect(dokumu(z)).toMatch(/m1: YAPILAMADI \(kaynak yanıt vermiyor/);
    expect(dokumu(z)).toMatch(/Sorunsuz: m2, k6098/);
  });

  // Bedesten'in karar ve mevzuat servisleri ayrıdır: birinin düşmesi öbürüne sorulmadan arşive geçirmez.
  test("bir_servisin_arizasi_oburunu_kapatmaz", async () => {
    NOLAR.forEach((no) => arsivde.add(no));
    const karar = { ad: "karar", kimlik: "bedesten:1" };
    for (const yanit of [hata("http_503", KAYNAK_ARIZASI), hata("zaman_asimi", KISA_BEKLENDI)]) {
      const d = duzen({ kanunlar: KANUNLAR });
      d.bekci.yanit("bedesten/getir", yanit);
      const z = await topluYurut(d.ctx, { belgeler: [karar, ...belgeler] });
      expect(dokumu(z)).toMatch(/karar: YAPILAMADI \(kaynak yanıt vermiyor/);
      expect(dokumu(z)).toMatch(/Sorunsuz: k6098, k4857, k6698, k6502/);
      expect(z.uyari).not.toContain("bayat_veri");
    }
    const d = dusen("zaman_asimi", 20_000);
    d.bekci.yanit("bedesten/getir", await belge("Sentetik karar metni."));
    const z = await topluYurut(d.ctx, { belgeler: [...belgeler, karar] });
    expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara", "bedesten/getir"]);
    expect(dokumu(z)).toMatch(/Sorunsuz: karar/);
  });

  // Kararın bekleyişi (jetonu da) kanunların süresini bitirmesin: jeton beklemeyen mevzuat önce koşar, yanıt girdi sırasındadır.
  describe("iki servis de asılı", () => {
    const KARAR = { ad: "karar", kimlik: "bedesten:1" };
    /** `getir` jetonu `jeton` ms bekler; iki servis de 20 sn yanıtsız kalır. */
    async function kos(d: Duzen, jeton: number, g: Parameters<typeof topluYurut>[1]): Promise<Zarf> {
      NOLAR.forEach((no) => arsivde.add(no));
      d.bekci.yanit("bedesten/getir", () => d.saat.bekle(20_000 + jeton).then(() => hata("zaman_asimi")));
      d.bekci.yanit("bedesten/mevzuat_ara", ({ kisa_bekle }) => (kisa_bekle === true ? d.saat.bekle(8_000).then(() => hata("zaman_asimi", KISA_BEKLENDI)) : d.saat.bekle(20_000).then(() => hata("zaman_asimi"))));
      let biten: Zarf | undefined;
      const soz = topluYurut(d.ctx, g).then((z) => (biten = z));
      for (let i = 0; i < 90 && biten === undefined; i++) {
        await durul();
        await d.saat.ilerle(1_000);
      }
      return soz;
    }
    const kanunSirasi = (z: Zarf) => z.belgeler.map((b) => b.kunye?.tip === "mevzuat" && b.kunye.mevzuat_no);

    test.each([
      ["karar, 4 kanun; karar 15 sn jeton bekliyor", [KARAR, ...belgeler], 15_000],
      ["kanun, karar, 3 kanun; karar 15 sn jeton bekliyor", [belgeler[0]!, KARAR, ...belgeler.slice(1)], 15_000],
      ["kanun, karar, 3 kanun; jeton beklemesi yok", [belgeler[0]!, KARAR, ...belgeler.slice(1)], 0],
    ])("%s: dort_metin_de_arsivden_gelir", async (_, istenen, jeton) => {
      const d = duzen({ kanunlar: KANUNLAR });
      const z = await kos(d, jeton, { belgeler: istenen });
      expect(kanunSirasi(z)).toEqual(NOLAR);
      expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara", "bedesten/getir"]);
      expect(z.sonuclar.flatMap((s) => (s.tip === "toplu_is" ? [s.ad] : []))).toEqual(istenen.map((b) => b.ad).filter((ad) => ad !== "karar"));
      expect(dokumu(z)).toMatch(/karar: YAPILAMADI/);
    });

    // Yanıtsızlığı 43. saniyede öğrenilen servisin kalan belgeleri: arşive bakmaya iki saniye yeter.
    test("sureye_iki_saniye_kala_da_arsive_bakilir", async () => {
      const d = duzen({ kanunlar: KANUNLAR });
      d.bekci.yanit("kvkk/ara", () => d.saat.bekle(23_000).then(() => arama([])));
      const z = await kos(d, 0, { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: "kamera" } }], belgeler });
      expect(kanunSirasi(z)).toEqual(NOLAR);
    });
  });

  // Karar araması 25 saniyeyi bitirdiyse kanunun isteği siteye gittikten 8 saniye sonra bırakılır (`bekci.ts`), kalan süre arşive yeter.
  test("iki_servis_de_dusunce_kanunlar_arsivden_gelir", async () => {
    NOLAR.forEach((no) => arsivde.add(no));
    const d = duzen({ kanunlar: KANUNLAR });
    d.bekci.yanit("bedesten/ara", () => d.saat.bekle(25_000).then(() => hata("zaman_asimi")));
    d.bekci.yanit("bedesten/mevzuat_ara", ({ kisa_bekle }) => (kisa_bekle === true ? d.saat.bekle(8_000).then(() => hata("zaman_asimi", KISA_BEKLENDI)) : d.saat.bekle(25_000).then(() => hata("zaman_asimi"))));
    let biten: Zarf | undefined;
    const soz = topluYurut(d.ctx, { aramalar: [{ ad: "a", arac: "karar_ara", girdi: { metin: '"kira"' } }], belgeler }).then((z) => (biten = z));
    for (let i = 0; i < 60 && biten === undefined; i++) {
      await durul();
      await d.saat.ilerle(1_000);
    }
    await soz;
    expect(biten!.belgeler).toHaveLength(4);
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/mevzuat_ara"]);
    expect(dokumu(biten!)).not.toContain("süre bitti");
  });
});

