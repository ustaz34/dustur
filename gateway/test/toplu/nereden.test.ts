// Toplu işte `nereden` (Tur 21 G9): alan alt çağrıya olduğu gibi gider, payı ve sırası ona göre ayrılır, bitmeyen iş `kalanlar`a alanıyla döner. Düz Node, ağ yok; kaynak ve arşiv sahtedir (`duzen.ts`).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { TopluSorguGirdisi } from "../../src/araclar/toplu-sorgu";
import type { ArsivMevzuatSonucu } from "../../src/arsiv/mevzuat-kolu";
import { ARSIV_YOK_NOTU, YALNIZ_ARSIV_NOTU } from "../../src/nereden";
import { aramaCoz, belgeCoz } from "../../src/toplu/coz";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arsivKanunu, arsivSahtesi, denetle, dokumu, durul, duzen, hata, kararKunyesi, maddeMetni, satiri, type Duzen, type Kanun, type Karar } from "./duzen";

const arsivdekiKanun = vi.hoisted(() => ({ simdiki: { tur: "yok" } as Partial<ArsivMevzuatSonucu> }));
vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a),
  arsivMevzuatGetir: async () => arsivdekiKanun.simdiki,
}));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a),
}));

beforeEach(() => {
  arsivdekiKanun.simdiki = { tur: "yok" };
  for (const ad of ["log", "info", "warn", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

type Json = any;
async function kos(d: Duzen, g: Json): Promise<Zarf> {
  expect(TopluSorguGirdisi.safeParse(g).success, JSON.stringify(TopluSorguGirdisi.safeParse(g).error?.issues)).toBe(true);
  const z = await topluYurut(d.ctx, g);
  denetle(z, g);
  return z;
}

const TBK: Kanun = { no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["343", "344"] };
const KARAR: Karar = { daire: "3. Hukuk Dairesi", esas: "2019/1", karar: "2020/1", konular: ["kira"] };
const ARSIVDEKI = { ...kararKunyesi({ ...KARAR, esas: "2018/9", karar: "2019/9" }), kaynak_kolu: "arsiv_sicak" as const, alinma_zamani: "2026-12-15T00:00:00+03:00" };
const kararIsi = (ad: string, metin: string, nereden?: string) => ({ ad, arac: "karar_ara", girdi: { metin, ...(nereden === undefined ? {} : { nereden }) } });
const mevzuatIsi = (ad: string, ifade: string, nereden?: string) => ({ ad, arac: "mevzuat_ara", girdi: { ifade, ...(nereden === undefined ? {} : { nereden }) } });

describe("nereden payı", () => {
  const { manifestler } = duzen().ctx;
  const coz = (arac: "karar_ara" | "mevzuat_ara", girdi: object) => aramaCoz(arac, girdi, manifestler) as Json;
  const belge = (o: object) => belgeCoz({ ad: "b1", ...o } as Json, manifestler) as Json;

  test.each([
    ["karar_ara", { metin: "kira" }],
    ["mevzuat_ara", { ifade: "kıdem tazminatı" }],
    ["mevzuat_ara", { ifade: "Türk Borçlar Kanunu" }],
  ] as const)("arama: %s %j", (arac, girdi) => {
    const yalin = coz(arac, girdi);
    expect(coz(arac, { ...girdi, nereden: "otomatik" })).toEqual({ ...yalin, girdi: { ...girdi, nereden: "otomatik" } });
    expect(yalin.ihtiyac.toplam).toBeGreaterThan(0);
    expect(coz(arac, { ...girdi, nereden: "arsiv" })).toEqual({ ...yalin, girdi: { ...girdi, nereden: "arsiv" }, ihtiyac: { toplam: 0, karar: 0, okuma: yalin.ihtiyac.okuma }, kovalar: [], arsivOnce: false });
    expect(coz(arac, { ...girdi, nereden: "canli" })).toEqual({ ...yalin, girdi: { ...girdi, nereden: "canli" }, ihtiyac: { ...yalin.ihtiyac, okuma: 0 }, arsivOnce: false });
  });

  test.each([{ tr_uri: "tr://kanun/6098/m344" }, { kimlik: "bedesten:1" }])("belge: %j", (o) => {
    const yalin = belge(o);
    expect(belge({ ...o, nereden: "arsiv" })).toEqual({ ...yalin, girdi: { ...o, nereden: "arsiv" }, ihtiyac: { toplam: 0, karar: 0, okuma: 0 }, kovalar: [] });
    expect(belge({ ...o, nereden: "canli" })).toEqual({ ...yalin, girdi: { ...o, nereden: "canli" } });
  });

  test("geçersiz değer işi, bilinmeyen araçtaki alan yalnız o işi düşürür", () => {
    expect(coz("karar_ara", { metin: "kira", nereden: "arşiv" }).tamam).toBe(false);
    expect((aramaCoz("kurum_karari_ara", { kurum: "rekabet", nereden: "arsiv" }, manifestler) as Json).tamam).toBe(false);
    expect(TopluSorguGirdisi.safeParse({ belgeler: [{ ad: "b1", kimlik: "bedesten:1", nereden: "arşiv" }] }).success).toBe(false);
  });
});

describe("aramalar", () => {
  test("arsiv: kaynağa istek gitmez, kayıt gelmeyen iş canlıda olabileceğini söyler", async () => {
    const d = duzen({ kararlar: [KARAR], kanunlar: [TBK] });
    d.arsiv.kararlar.set("kira", { ogeler: [ARSIVDEKI] });
    d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("1475", "İŞ KANUNU", "14")] });
    const z = await kos(d, { aramalar: [kararIsi("k1", "kira", "arsiv"), mevzuatIsi("m1", "kıdem tazminatı", "arsiv"), kararIsi("k2", "tahliye", "arsiv")] });
    expect(d.bekci.giden).toEqual([]);
    expect(satiri(z, "k1")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik: ARSIVDEKI.kimlik }], toplam: null });
    expect(satiri(z, "k1").notlar[0]).toBe(YALNIZ_ARSIV_NOTU);
    expect(satiri(z, "m1")).toMatchObject({ kosu: "tam", kayitlar: [{ mevzuat_no: "1475" }] });
    expect(satiri(z, "k2")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", kayitlar: [] });
    expect(dokumu(z)).toContain("k2: YARIM (arşivden sonuç gelmedi, canlıda olabilir)");
    expect(dokumu(z)).toMatch(/k1.*yalnız arşivde arandı, canlı kaynağa sorulmadı/u);
    expect(dokumu(z)).not.toContain("canlı kaynaktan kayıt gelmedi");
    expect(z.kalanlar).toBeNull(); // aynı girdi aynı yanıtı alır
  });

  test("arşivi olmayan kurulum: iş «sonra yeniden gönder» diye bekletilmez, satır tekli araçtaki notu taşır", async () => {
    const d = duzen({ kararlar: [KARAR] });
    d.ctx.arsiv = null;
    const g = { aramalar: [kararIsi("k1", "kira"), kararIsi("k4", "zürafa", "arsiv"), mevzuatIsi("m1", "kıdem tazminatı", "arsiv")], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098", nereden: "arsiv" }] };
    const z = await kos(d, g);
    expect(satiri(z, "k1").kayitlar).toHaveLength(1);
    for (const ad of ["k4", "m1", "b1"]) {
      expect(satiri(z, ad), ad).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", kayitlar: [], notlar: [ARSIV_YOK_NOTU] });
      expect(dokumu(z), ad).toMatch(new RegExp(`\\b${ad}\\b.*YARIM \\(bu kurulumda arşiv yok`, "u"));
    }
    expect(dokumu(z)).not.toMatch(/yanıt vermiyor|yalnız arşivde arandı|bağlı değil/u);
    expect(z.kalanlar).toBeNull();
    // Yalnız bu iş istendiyse satır yoktur, not işin adıyla zarfa geçer.
    expect((await kos(d, { aramalar: [g.aramalar[1]] })).sorgu_yorumu.notlar.join(" ")).toContain(ARSIV_YOK_NOTU);
  });

  test("arsiv: süren canlı işi beklemez", async () => {
    const d = duzen();
    let coz = (): void => undefined;
    const engel = new Promise<void>((c) => (coz = c));
    d.bekci.yanit("bedesten/ara", async () => {
      await engel;
      return hata("http_404");
    });
    const g = { aramalar: [kararIsi("k1", "tahliye"), kararIsi("k2", "kira", "arsiv")] };
    const soz = kos(d, g);
    await durul();
    expect(d.arsiv.istekler).toContain("kira");
    coz();
    await soz;
  });

  test("canli: arşive bakılmaz; mevzuat konusu da doğrudan canlıda aranır", async () => {
    const d = duzen({ kararlar: [KARAR], kanunlar: [TBK] });
    d.arsiv.kararlar.set("kira", { ogeler: [ARSIVDEKI] });
    d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("1475", "İŞ KANUNU", "14")] });
    const z = await kos(d, { aramalar: [kararIsi("k1", "kira", "canli"), mevzuatIsi("m1", "kıdem tazminatı", "canli")] });
    expect(d.arsiv.istekler).toEqual([]);
    expect(d.bekci.izler).toContain("bedesten/mevzuat_ara");
    expect(satiri(z, "k1").kayitlar).toMatchObject([{ kimlik: kararKunyesi(KARAR).kimlik, kaynak_kolu: "canli" }]);
    expect(JSON.stringify(z)).not.toContain("1475");
  });

  test("canli: hız hakkı yoksa arşive düşmez, iş alanıyla kalanlara döner", async () => {
    const d = duzen();
    d.arsiv.kararlar.set("kira", { ogeler: [ARSIVDEKI] });
    d.bekci.yanit("bedesten/ara", hata("hiz_siniri", "jeton_yok")).yanit("yargitay/ara", hata("hiz_siniri", "jeton_yok"));
    const g = { aramalar: [kararIsi("k1", "kira", "canli")] };
    const z = await kos(d, g);
    expect(d.arsiv.istekler).toEqual([]);
    expect(z.dokum).toMatchObject({ tam: 0, yapilamayan: 1 });
    expect(z.kalanlar).toEqual(g);
  });
});

test("az sonuç veren karar araması nedenini iş satırının ilk notunda söyler", async () => {
  const d = duzen();
  d.bekci.yanit("bedesten/ara", { tamam: true, veri: { ogeler: [kararKunyesi(KARAR)], toplam: 3, uyarilar: [] } });
  const z = await kos(d, { aramalar: [kararIsi("k1", '"aracı hizmet sağlayıcı" satıcı ayıplı mal')] });
  expect(satiri(z, "k1").notlar.slice(0, 2)).toEqual([expect.stringMatching(/^az_sonuc: canlı aramada 3 karar çıktı, 4 terimin hepsi zorunlu/), expect.stringMatching(/^varsayilan_kapsam: .*ile sorun$/)]);
});

describe("belgeler", () => {
  const METIN = maddeMetni(["343", "344"]);
  const b = (nereden?: string) => ({ belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098", ...(nereden === undefined ? {} : { nereden }) }] });
  const BULUNDU = { tur: "bulundu", kunye: arsivKanunu("6098", TBK.ad), metin: METIN, ham_sha256: "a".repeat(64), ayiklama: null } as const;

  test("arsiv: metin arşivden, istek gitmez, iş tamdır", async () => {
    const d = duzen({ kanunlar: [TBK] });
    arsivdekiKanun.simdiki = BULUNDU;
    const z = await kos(d, b("arsiv"));
    expect(d.bekci.giden).toEqual([]);
    expect(z.dokum).toMatchObject({ tam: 1, yarim: 0, yapilamayan: 0 });
    expect(z.belgeler).toMatchObject([{ kunye: { kaynak_kolu: "arsiv_tohum" } }]);
    expect(satiri(z, "b1").notlar).toContain(YALNIZ_ARSIV_NOTU);
  });

  test("arsiv: arşivde yoksa canlıya geçilmez, canlıda olabileceği yazar; arşiv okunamadıysa o yazar", async () => {
    const d = duzen({ kanunlar: [TBK] });
    const yok = await kos(d, b("arsiv"));
    expect(dokumu(yok)).toContain("b1: YARIM (arşivden sonuç gelmedi, canlıda olabilir)");
    arsivdekiKanun.simdiki = { tur: "hata", sebep: "zaman_asimi" };
    const g = b("arsiv");
    const dustu = await kos(d, g);
    expect(dokumu(dustu)).toContain("arşiv yanıt vermiyor");
    expect(dustu.kalanlar).toEqual(g);
    expect(d.bekci.giden).toEqual([]);
  });

  test("canli: kaynak düşükse arşivdeki kopya sunulmaz", async () => {
    const d = duzen({ kanunlar: [TBK] });
    arsivdekiKanun.simdiki = BULUNDU;
    expect((await kos(d, b("canli"))).belgeler).toMatchObject([{ kunye: { kaynak_kolu: "canli" } }]);
    const e = duzen({ kanunlar: [TBK] });
    for (const ne of ["bedesten/mevzuat_ara", "mevzuat_gov/ara"]) e.bekci.yanit(ne, hata("http_500"));
    const g = b("canli");
    const z = await kos(e, g);
    expect(z.belgeler).toEqual([]);
    expect(z.kalanlar).toEqual(g);
    expect((await kos(e, b())).belgeler).toMatchObject([{ kunye: { kaynak_kolu: "arsiv_tohum" } }]); // alan yazılmadıysa bugünkü yedek sürer
  });
});
