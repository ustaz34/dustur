// `toplu_sorgu` yürütücüsü uçtan uca (`src/toplu/yurut.ts`, `yanit.ts`): işlerin sırası, payı, süresi, dökümü, `kalanlar`ı ve yanıtın boyu. Düz Node, ağ yok; araç işlevleri, doğrulama ve pay gerçektir,
// kaynak ve arşiv sahtedir (`duzen.ts`).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ABONELIK_NOTU } from "../../src/abonelik-notu";
import { TopluSorguGirdisi } from "../../src/araclar/toplu-sorgu";
import { kararAraZarfi } from "../../src/araclar/karar";
import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { ArsivEngeli } from "../../src/arsiv/kunye-kolu";
import type { ArsivMevzuatSonucu } from "../../src/arsiv/mevzuat-kolu";
import { OKUMA_KOTASI_UYARISI, okumaKotasiyla } from "../../src/arsiv/okuma-kotasi";
import { IKI_KEZ_400 } from "../../src/bekci-reddi";
import { GirdiHatasi } from "../../src/federasyon";
import { kunyeDogrula } from "../../src/kunye-dogrula";
import { YARIS_PAYI_MS } from "../../src/toplu/kosu";
import { AYLIK_OKUMA_ESIGI, ISLER_BITIS_MS } from "../../src/toplu/pay";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arama, arsivKanunu, arsivSahtesi, BAS, belge, boy, denetle, dokumu, durul, duzen, hata, kanunKunyesi, kararKunyesi, maddeMetni, nefes, satiri, satirlari, type Duzen, type Icerik, type Kanun, type Karar } from "./duzen";

/** Arşivdeki kanun: her testin başında arşive bakılmış, kanun orada da bulunmamıştır. */
const arsivdekiKanun = vi.hoisted(() => ({ simdiki: { tur: "yok" } as Partial<ArsivMevzuatSonucu> }));
/** Arşivdeki karar metni sorulurken çalışır; okuma payını ister ya da fırlatır. `null`: gerçek kol koşar. */
const arsivdekiKarar = vi.hoisted(() => ({ sorulunca: null as ((ab: ArsivBaglami) => Promise<unknown>) | null }));
vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a),
  arsivMevzuatGetir: async () => arsivdekiKanun.simdiki,
}));
/** Doluysa karar numarasının sahibi arşive sorulamaz ve neden budur. */
const sahipEngeli = vi.hoisted(() => ({ neden: null as ArsivEngeli | null }));
vi.mock("../../src/arsiv/kunye-kolu", async (asil) => {
  const kol = await asil<typeof import("../../src/arsiv/kunye-kolu")>();
  return { ...kol, arsivdenKararNoylaKunye: async (...a: Parameters<typeof kol.arsivdenKararNoylaKunye>) => (sahipEngeli.neden === null ? kol.arsivdenKararNoylaKunye(...a) : { durum: "bakilamadi", neden: sahipEngeli.neden }) };
});
vi.mock("../../src/arsiv/karar-kolu", async (asil) => {
  const kol = await asil<typeof import("../../src/arsiv/karar-kolu")>();
  return {
    ...kol,
    arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a),
    arsivdenKararGetir: (...a: Parameters<typeof kol.arsivdenKararGetir>) => (arsivdekiKarar.sorulunca === null ? kol.arsivdenKararGetir(...a) : arsivdekiKarar.sorulunca(a[0])),
  };
});

type Json = any;
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  sahipEngeli.neden = null;
  arsivdekiKanun.simdiki = { tur: "yok" };
  arsivdekiKarar.sorulunca = null;
  for (const ad of ["log", "info", "warn", "error"] as const) vi.spyOn(console, ad).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
});
afterEach(() => void vi.restoreAllMocks());

/** Toplu işi koşturur ve değişmezleri denetler. Bekçiye 12'den, Bedesten kararına 3'ten çok istek gitmez. */
async function kos(d: Duzen, g: Json): Promise<Zarf> {
  const [once, kararOnce] = [d.bekci.giden.length, d.bekci.karar];
  expect(TopluSorguGirdisi.safeParse(g).success, JSON.stringify(TopluSorguGirdisi.safeParse(g).error?.issues)).toBe(true);
  const z = await topluYurut(d.ctx, g);
  denetle(z, g);
  expect(d.bekci.giden.length - once).toBeLessThanOrEqual(12);
  expect(d.bekci.karar - kararOnce).toBeLessThanOrEqual(3);
  return z;
}

// --- içerik ------------------------------------------------------------------------------------------------------------------

const TBK: Kanun = { no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["343", "344", "345", "346", "649"] };
const IS: Kanun = { no: "4857", ad: "İŞ KANUNU", maddeler: ["17", "18", "19", "122"] };
/** Kısaltması tabloda olan yedi kanun: soğuk önbellekte her biri iki istektir. */
const YEDI: Kanun[] = [TBK, IS, { no: "6698", ad: "KİŞİSEL VERİLERİN KORUNMASI KANUNU", maddeler: ["5", "33"] }, { no: "6100", ad: "HUKUK MUHAKEMELERİ KANUNU", maddeler: ["5", "452"] }, { no: "5237", ad: "TÜRK CEZA KANUNU", maddeler: ["5", "345"] }, { no: "5271", ad: "CEZA MUHAKEMESİ KANUNU", maddeler: ["5", "335"] }, { no: "6102", ad: "TÜRK TİCARET KANUNU", maddeler: ["5", "1535"] }];
const KARAR: Karar = { daire: "9. Hukuk Dairesi", esas: "2024/6327", karar: "2025/700", tarih: "2025-06-03", konular: ["kira tespit davası"] };
const kararlari = (n: number, konu: string): Karar[] => Array.from({ length: n }, (_, i) => ({ daire: "3. Hukuk Dairesi", esas: `2019/${i + 1}`, karar: `2020/${i + 1}`, konular: [konu] }));
/** Kaynağın tam içerdiği dönemden, kaynakta karşılığı olmayan karar. */
const UYDURMA = "Yargıtay 9. HD, 2023/7741 E., 2024/9155 K.";
const atif = (ad: string, metin: string, konu?: string) => ({ ad, atif: metin, ...(konu === undefined ? {} : { konu }) });
const karar = (ad: string, metin: string) => ({ ad, arac: "karar_ara", girdi: { metin } });
const mevzuat = (ad: string, ifade: string) => ({ ad, arac: "mevzuat_ara", girdi: { ifade } });
const kur = (o: Icerik = {}): Duzen => duzen({ kanunlar: YEDI, ...o });

// --- testler -----------------------------------------------------------------------------------------------------------------

describe("bütün işler", () => {
  // Tasarım §8'deki örnek. Orada yarım kalanın nedeni süredir; burada arşivin hatası: süre bitseydi sonraki işler de başlamazdı.
  test("on_dort_is_uctan_uca", async () => {
    const d = kur({ kararlar: [...kararlari(5, "kira tespit davası")], arsivKararlari: [KARAR], toplam: 128 });
    d.arsiv.mevzuat.set("haksız fiil zamanaşımı", { ogeler: [arsivKanunu("6098", TBK.ad, "72")] });
    d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("1475", "İŞ KANUNU", "14"), arsivKanunu("6098", TBK.ad, "438")] });
    d.arsiv.sahipSorulunca = () => Promise.reject(new Error("sahte_d1_hatasi"));
    const g = {
      atiflar: [
        atif("a1", "TBK m. 344", "kira bedeli"),
        atif("a2", "TBK m. 950", "haksız fiil zamanaşımı"),
        atif("a3", "TBK m. 343"),
        atif("a4", "TBK m. 345"),
        atif("a5", "İş Kanunu m. 17"),
        atif("a6", "4857 sayılı İş Kanunu m. 18"),
        atif("a7", UYDURMA, "kira tespit davası"),
        atif("a8", "TBK m. 346"),
        atif("a9", "TBK m. 951", "haksız fiil zamanaşımı"),
      ],
      aramalar: [karar("k1", '"kira tespit davası"'), mevzuat("k2", "kıdem tazminatı"), karar("k3", "tahliye taahhüdü"), karar("k4", "ihtiyaç nedeniyle tahliye")],
      belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344" }],
    };
    const z = await kos(d, g);
    expect(Object.keys(z)[0]).toBe("dokum");
    expect(z.dokum).toMatchObject({ istenen: 14, tam: 11, yarim: 1, yapilamayan: 2, gecersiz: 0 });
    expect(z.dokum!.satirlar).toEqual([
      "k3, k4: YAPILAMADI (istek payı bitti; hemen yeniden gönderilebilir). Bu konularda «yok» denemez.",
      "a7: YARIM (kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz). Bakılamayan bölüm için «yok» denemez.",
      "a2, a9: tutmadı; aday var, sözünüzü desteklediği doğrulanmadı.",
      "k1: 5 kayıt gösterildi, kaynakta 128.",
      "k2: 2 kayıt gösterildi, kaynaktaki sayı bilinmiyor. Uyarı: bayat_veri.",
      "k2: yalnız arşivde arandı, canlı kaynağa sorulmadı. Bu konularda «yok» denemez.",
      "Sorunsuz: a1, a3–a6, a8, b1.",
      "Bu yanıttan «yok» ya da «toplam şu kadar» sonucu çıkmaz.",
    ]);
    expect(satiri(z, "a2")).toMatchObject({ kosu: "tam", dogrulama: { var: false }, adaylar: { arama: "tam", kayitlar: [{ mevzuat_no: "6098", eslesen_maddeler: [{ madde_no: "72" }] }], belge_sirasi: null } });
    expect(satiri(z, "k1")).toMatchObject({ arac: "karar_ara", durum: "sonuc_var", gosterilen: 5, toplam: 128 });
    expect(z.belgeler[satiri(z, "b1").belge_sirasi!]!.metin).toContain("Sentetik hüküm 344");
    expect(z.kalanlar).toEqual({ atiflar: [g.atiflar[6]], aramalar: [g.aramalar[2], g.aramalar[3]] });
    expect([z.durum, z.agent_action_hint]).toEqual(["sonuc_var", "proceed_with_caveat"]);
    expect(z.uyari).toEqual(expect.arrayContaining(["toplu_eksik", "olumsuz_bulgu_var", "bayat_veri"]));
  });

  test("arsivden_karsilanan_konuda_canli_kolun_izi_yok", async () => {
    const d = kur();
    d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("1475", "İŞ KANUNU", "14")], notlar: ["arşivin kendi notu"], uyarilar: [] });
    const z = await kos(d, { aramalar: [mevzuat("k1", "kıdem tazminatı")] });
    const { notlar, uyari } = satiri(z, "k1");
    expect(d.bekci.izler).toEqual([]);
    expect(notlar[0]).toBe("yalnız arşivde arandı, canlı kaynağa sorulmadı");
    expect(notlar).toContain("arşivin kendi notu");
    expect(notlar.join(" ")).not.toMatch(/bedesten|mevzuat\.gov|istek_payi|istek payı|arama_yolu|yedek/iu);
    expect(uyari).toEqual(["bayat_veri"]);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null }]);
    expect(z.kalanlar).toBeNull();
  });

  test("ayni_girdi_bir_kez_kosar", async () => {
    const d = kur({ kararlar: kararlari(1, "kira tespit davası") });
    const g = {
      atiflar: [atif("a1", "TBK m. 344"), atif("a2", "TBK  m. 344 ")],
      aramalar: [karar("k1", '"kira tespit davası"'), karar("k2", '"kira tespit davası"'), { ad: "k3", arac: "karar_ara", girdi: { metin: '"kira tespit davası"', sayfa: 1 } }],
      belgeler: [
        { ad: "b1", tr_uri: "tr://kanun/6098/m344" },
        { ad: "b2", tr_uri: "tr://kanun/6098/m344" },
      ],
    };
    const z = await kos(d, g);
    expect(satirlari(z).map((s) => [s.ad, s.ayni])).toEqual([["a1", null], ["a2", "a1"], ["k1", null], ["k2", "k1"], ["k3", null], ["b1", null], ["b2", "b1"]]);
    expect(satiri(z, "k2")).toMatchObject({ kosu: "tam", kayitlar: [], gosterilen: 0, toplam: null, notlar: [], durum: null });
    expect(satiri(z, "a2").dogrulama).toBeNull();
    expect([d.bekci.izler.filter((i) => i === "bedesten/ara").length, z.belgeler.length]).toEqual([2, 1]);
    expect(dokumu(z)).toContain("k2: k1 ile aynı iş; sayıları toplamayın.");
    expect(z.kalanlar).toBeNull();
  });

  test("alan_sirasi_farkli_girdi_ayni_istir", async () => {
    const z = await kos(kur({ kararlar: [KARAR] }), {
      aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"kira"', sayfa: 1 } }, { ad: "k2", arac: "karar_ara", girdi: { sayfa: 1, metin: '"kira"' } }],
      belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344", sorgu: "kira" }, { ad: "b2", sorgu: "kira", tr_uri: "tr://kanun/6098/m344" }],
    });
    expect(satirlari(z).map((s) => s.ayni)).toEqual([null, "k1", null, "b1"]);
  });

  // Konu aynı atfın adayını değiştirir: ikincisi ilkinin adaylarını almaz.
  test("konusu_farkli_atif_ayni_is_degil", async () => {
    const d = kur();
    for (const [konu, no] of [["kıdem tazminatı", "4857"], ["ihbar süresi", "5237"]] as const) d.arsiv.mevzuat.set(konu, { ogeler: [arsivKanunu(no, "SENTETİK KANUN", "5")] });
    const z = await kos(d, { atiflar: [atif("a1", "TBK m. 950", "kıdem tazminatı"), atif("a2", "TBK m. 950", "ihbar süresi"), atif("a3", "TBK m. 950", " ihbar süresi")] });
    expect(satirlari(z).map((s) => [s.ayni, s.adaylar?.kayitlar.map((k) => (k as Json).mevzuat_no) ?? null])).toEqual([[null, ["4857"]], [null, ["5237"]], ["a2", null]]);
  });

  // Aslı bitmeyen işin aynısı «tam» görünürse ajan sonucu aslında arar ve bulamaz.
  test("asli_yapilamayan_ayni_is_de_yapilamadi", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", hata("http_500"));
    const g = { atiflar: [atif("a1", "TBK m. 344")], aramalar: [karar("k1", '"kira"'), karar("k2", '"kira"')] };
    const z = await kos(d, g);
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 2 });
    expect(z.kalanlar).toEqual({ aramalar: g.aramalar });
  });

  test("bir_is_firlatinca_oburleri_surer", async () => {
    const d = kur({ kararlar: kararlari(1, "kira") });
    d.bekci.yanit("kvkk/ara", () => {
      throw new Error("gizli ileti");
    });
    const once = d.arsiv.once;
    d.arsiv.kararKolu = () => {
      throw new Error("gizli ileti");
    };
    const z = await kos(d, { atiflar: [atif("a1", "TBK m. 344")], aramalar: [karar("k1", '"kira"'), mevzuat("k2", "İş Kanunu"), { ad: "k3", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: "kamera" } }] });
    expect(once).toBeDefined();
    expect(satirlari(z).map((s) => s.ad)).toEqual(expect.arrayContaining(["a1", "k2"]));
    expect(z.dokum!.yapilamayan).toBeGreaterThan(0);
    expect(gunluk.join(" ")).not.toContain("gizli ileti");
  });
});

describe("abonelik notu", () => {
  const g = {
    atiflar: [atif("a1", "TBK m. 344")],
    aramalar: ["kamera", "çerez"].map((sorgu, i) => ({ ad: `k${i}`, arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu } })),
    belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344" }],
  };
  const kosu = async (bagli: boolean, girdi: Json, kvkkDustu = false): Promise<Zarf> => {
    const d = duzen({ kanunlar: [TBK] });
    if (kvkkDustu) d.bekci.yanit("kvkk/ara", hata("http_500"));
    if (bagli) (d.ctx.env as { BILDIRIM?: unknown }).BILDIRIM = { cagir: () => Promise.reject(new Error("çağrılmamalı")) };
    return kos(d, girdi);
  };
  test("bildirim Worker'ı bağlıysa çağrının notlarında bir kez yazılır, iş satırlarında yazılmaz", async () => {
    const [yok, var_] = [await kosu(false, g), await kosu(true, g)];
    expect(JSON.stringify(yok)).not.toContain("proje_takip");
    expect(var_.sorgu_yorumu.notlar).toEqual([ABONELIK_NOTU, ...yok.sorgu_yorumu.notlar]);
    expect(JSON.stringify(var_.sonuclar)).not.toContain("proje_takip");
    expect([var_.agent_action_hint, var_.uyari, var_.durum]).toEqual([yok.agent_action_hint, yok.uyari, yok.durum]);
  });
  test("hiçbir iş sonuç vermediyse yazılmaz: iş bitmemiştir", async () => {
    const dusen = await kosu(true, { aramalar: g.aramalar }, true);
    expect(dusen.dokum).toMatchObject({ istenen: 2, yapilamayan: 2 });
    expect(JSON.stringify(dusen)).not.toContain("proje_takip");
    const biri = await kosu(true, { atiflar: g.atiflar, aramalar: g.aramalar }, true);
    expect(biri.dokum).toMatchObject({ tam: 1, yapilamayan: 2 });
    expect(biri.sorgu_yorumu.notlar[0]).toBe(ABONELIK_NOTU);
  });
  test("işler «yarım» kalıp hiç kayıt vermediyse de yazılmaz", async () => {
    const z = await kosu(true, { aramalar: [{ ad: "k0", arac: "kurum_karari_ara", girdi: { kurum: "boyle_kurum_yok", sorgu: "kamera" } }] });
    expect([z.durum, z.dokum!.yarim]).toEqual(["kaynak_erisilemedi", 1]);
    expect(JSON.stringify(z)).not.toContain("proje_takip");
  });
});

describe("atıflar", () => {
  test("okunamayan_atif_sirayi_kaydirmaz", async () => {
    const d = kur({ kararlar: [KARAR] });
    const g = { atiflar: [atif("x1", "TBK m. 344"), atif("bozuk", "okunmayan bir söz"), atif("x2", "TBK m. 950"), atif("atif_9", `Yargıtay ${KARAR.daire}, ${KARAR.esas} E., ${KARAR.karar} K.`), atif("x4", "TBK m. 951")] };
    const z = await kos(d, g);
    expect(satirlari(z).map((s) => [s.ad, s.dogrulama!.var, (s.dogrulama!.atif as Json).madde ?? null])).toEqual([["x1", true, "344"], ["x2", false, "950"], ["atif_9", true, null], ["x4", false, "951"]]);
    expect(satirlari(z).filter((s) => "alinti" in s.dogrulama!)).toEqual([]); // maddenin sözü tekli araçta döner; burada yer başka işlerindir
    expect(z.dokum).toMatchObject({ gecersiz: 1, tam: 4 });
    expect(dokumu(z)).toContain("bozuk: GEÇERSİZ (atıf okunamadı");
    expect(z.kalanlar).toBeNull(); // geçersiz iş yeniden gönderilmez
    expect(z.uyari).toContain("toplu_eksik");
  });

  // Ortak notlardaki numara listesi de adlara çevrilir; adı `atif_2` olan iş başka işin adıyla karışmaz.
  test("ortak_notlardaki_numaralar_adlara_cevrilir", async () => {
    const d = kur({ kararlar: [KARAR, ...kararlari(1, "x")] });
    const g = { atiflar: [atif("atif_2", `Yargıtay ${KARAR.daire}, ${KARAR.esas} E., ${KARAR.karar} K.`), atif("bir", "Yargıtay 3. HD, 2019/1 E., 2020/1 K."), atif("iki", "TBK m. 344")] };
    await topluYurut(d.ctx, g);
    d.saat.now += 60_000;
    const z = await topluYurut(d.ctx, g); // ikinci çağrıda künyeler önbellekten gelir
    expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("künyesi önbellekten"))).toContain("atif_2, bir (");
  });

  test("pay_ortada_biterse_atif_kalanlara_gider", async () => {
    const d = kur();
    const g = { atiflar: YEDI.map((k, i) => atif(`a${i + 1}`, `${k.no} sayılı Kanun m. ${i === 6 ? "9999" : k.maddeler[0]}`, "sentetik konu")) };
    const z = await kos(d, g);
    expect(d.bekci.giden).toHaveLength(12);
    expect(z.dokum).toMatchObject({ istenen: 7, tam: 6, yapilamayan: 1 });
    expect(z.kalanlar).toEqual({ atiflar: [g.atiflar[6]] });
    expect(dokumu(z)).toContain("a7: YAPILAMADI (istek payı bitti; hemen yeniden gönderilebilir). Bu atıflarda «yok» denemez.");
    expect(dokumu(z)).not.toContain("tutmadı");
    expect(d.arsiv.istekler).toEqual([]); // yarım kalan atfa aday aranmaz
  });

  // Neden atfın kendi isteğinindir: ilk kanunun hatası, payı biten son iki atfa yazılsaydı ajan boşuna beklerdi. Yanıtın notu dökümün tersini söylemez.
  // Arşivdeki künye atıfla tam uyuşmuyor, canlıya sorulmalıydı ama çağrının payı bitti. Yeniden gönderilince bütün pay onundur: tek turda biter, kaynak kararı içersin ya da içermesin.
  test("payi_yetmeyen_atif_arsivden_dogrulansa_da_yarim", async () => {
    const ARSIVDE: Karar = { daire: "9. Hukuk Dairesi", esas: "2014/6327", karar: "2015/700", tarih: "2015-02-03" };
    const g = { atiflar: [...YEDI.slice(0, 6).map((k, i) => atif(`a${i}`, `${k.no} sayılı Kanun m. ${k.maddeler[0]}`)), atif("k1", "Yargıtay 9. HD, 2014/6327 E., 2015/700 K., 04.06.2015"), atif("k2", "Yargıtay 9. HD, 2014/6327 E., 2015/700 K., 04.06.2015")] };
    for (const kararlar of [[], [ARSIVDE]]) {
      const d = kur({ arsivKararlari: [ARSIVDE], kararlar });
      const z = await kos(d, g);
      expect([d.bekci.giden.length, d.bekci.karar]).toEqual([12, 0]);
      expect(z.dokum).toMatchObject({ tam: 6, yarim: 2, yapilamayan: 0 });
      expect(satiri(z, "k1")).toMatchObject({ kosu: "yarim", neden: "istek_payi", dogrulama: { var: true, dogrulama_kaynagi: "arsiv" } });
      expect(dokumu(z)).toContain("k1, k2: YARIM (istek payı bitti; hemen yeniden gönderilebilir). Bakılamayan bölüm için «yok» denemez.");
      expect(dokumu(z)).not.toContain("bulundu ama");
      expect(z.sorgu_yorumu.notlar.join(" ")).not.toContain("yanıt alınamayan atıflar"); // ne yapılacağını döküm söyler, çelişen ikinci söz yok
      expect(z.kalanlar).toEqual({ atiflar: g.atiflar.slice(6) });

      const son = await kos(d, z.kalanlar);
      expect(son.dokum, String(kararlar.length)).toMatchObject({ istenen: 2, tam: 2, yarim: 0, yapilamayan: 0 });
      expect([son.kalanlar, d.bekci.karar > 0]).toEqual([null, true]);
    }
  });

  // Arşivden doğrulanan atıf bitmiştir, `kalanlar`da yoktur: doğrulamanın ortak notu onu yeniden istetmez, dileyene ne zaman sorulabileceğini söyler. Tekli aracın notu değişmez.
  test("biten_atif_yeniden_istenmez", async () => {
    const ARSIVDE: Karar = { daire: "9. Hukuk Dairesi", esas: "2014/6327", karar: "2015/700", tarih: "2015-02-03" };
    const SOZU = "Yargıtay 9. HD, 2014/6327 E., 2015/700 K., 04.06.2015";
    for (const engel of [hata("hiz_siniri", "jeton_yok"), hata("hiz_siniri")]) {
      const d = (): Duzen => { const x = kur({ arsivKararlari: [ARSIVDE] }); x.bekci.yanit("bedesten/ara", engel); return x; };
      const z = await kos(d(), { atiflar: [atif("a1", SOZU)] });
      expect(satiri(z, "a1")).toMatchObject({ kosu: "tam", dogrulama: { var: true, dogrulama_kaynagi: "arsiv" } });
      expect(z.kalanlar).toBeNull();
      const notu = (await kunyeDogrula(d().ctx, { metin: SOZU })).sorgu_yorumu.notlar.find((n) => n.startsWith("yanıt alınamayan atıflar: "))!;
      expect(notu).toMatch(/; (\S+ dakika sonra) yalnız bunları yeniden sorun$/u);
      expect(z.sorgu_yorumu.notlar).toContain(notu.replace("atif_1", "a1").replace(/; (\S+ dakika sonra) yalnız bunları yeniden sorun$/u, "; hükümleri satırlarında, isterseniz $1 yeniden sorabilirsiniz"));
      expect(JSON.stringify(z)).not.toMatch(/yeniden (sorun|gönderin)/u);
    }
  });

  test("neden_atifin_kendi_engelidir", async () => {
    const SEKIZ: Kanun[] = [...YEDI, { no: "2004", ad: "İCRA VE İFLAS KANUNU", maddeler: ["5", "370"] }];
    const g = { atiflar: SEKIZ.map((k, i) => atif(`a${i + 1}`, `${k.no} sayılı Kanun m. ${k.maddeler[0]}`)) };
    for (const [ilk, sozu] of [
      [hata("http_500"), "kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz"],
      [hata("hiz_siniri", "jeton_yok"), "hız sınırı; yaklaşık 45 sn sonra"],
    ] as const) {
      const d = kur({ kanunlar: SEKIZ });
      const kaynak = d.bekci.ucu("bedesten");
      d.bekci.ucu = () => ({ ...kaynak, cagir: (istek) => (d.bekci.giden.length === 0 ? (d.bekci.giden.push({ kova: "bedesten", istek }), Promise.resolve(ilk)) : kaynak.cagir(istek)) });
      const z = await kos({ ...d, ctx: { ...d.ctx, bekci: d.bekci.ucu } }, g);
      const satirlar = z.dokum!.satirlar.filter((s) => s.includes("YAPILAMADI"));
      expect(satirlar).toEqual([`a1: YAPILAMADI (${sozu}). Bu atıflarda «yok» denemez.`, "a7, a8: YAPILAMADI (istek payı bitti; hemen yeniden gönderilebilir). Bu atıflarda «yok» denemez."]);
      expect(z.sorgu_yorumu.notlar.join(" ")).not.toContain("yeniden sorun");
      expect(z.kalanlar).toEqual({ atiflar: [g.atiflar[0], g.atiflar[6], g.atiflar[7]] });
    }
  });

  // Hüküm var ama numaranın sahibi arşive sorulamadı: «tutmadı» denmez, iş yarımdır ve nedeni sorulamamanın nedenidir.
  test("arsive_sorulamayan_hukum_yarimdir", async () => {
    for (const [engel, neden] of [["cagri_payi", "okuma_payi"], ["kota", "okuma_payi"], ["sure", "sure"], ["hata", "kaynak_engeli"]] as const) {
      sahipEngeli.neden = engel;
      const g = { atiflar: [atif("a1", UYDURMA, "kira tespit davası")] };
      const z = await kos(kur({ kararlar: [KARAR] }), g);
      expect(satiri(z, "a1"), engel).toMatchObject({ kosu: "yarim", neden, adaylar: null });
      expect(satiri(z, "a1").notlar.join(" "), engel).not.toContain("aday aranmadı"); // aranmama nedeni atıf değil, sorulamamasıdır
      expect(z.kalanlar).toEqual(g);
      expect(dokumu(z)).not.toContain("tutmadı");
    }
  });

  // İki işaret de sonucun alanlarında yoktur, doğrulamanın kümelerinden gelir: taşınmazsa döküm gerçek bir karar için «tutmadı» der ya da esas numarasını denetletmez.
  test("dogrulamanin_isaretleri_dokume_gecer", async () => {
    const DANISTAY: Karar = { daire: "2. Daire", esas: "2019/5", karar: "2020/5" };
    for (const [soz, var_, dokum] of [
      ["Danıştay 2. Daire, 2019/5 E., 2020/7788 K.", true, "künyesi uyuşmuyor ama kaynak eksik; atıftaki karar gerçek olabilir"], // seçki
      [UYDURMA, false, "Esas numaranızı da denetleyin."], // arşivin son gününden yeni
    ] as const) {
      const z = await kos(kur({ kararlar: [DANISTAY, KARAR] }), { atiflar: [atif("a1", soz, "kira tespit davası")] });
      expect(satiri(z, "a1").dogrulama!.var).toBe(var_);
      expect(dokumu(z)).toContain(dokum);
      expect(dokumu(z).includes("tutmadı")).toBe(!var_);
    }
  });

  /** Atıflar birlikte sorulunca her satır, atıf tek başına sorulduğundaki satırdır; uyarıları da tekli aracınkilerdir. */
  async function tekBasinaGibi(yeni: () => Duzen, ...sozler: string[]): Promise<Zarf> {
    const z = await kos(yeni(), { atiflar: sozler.map((s, i) => atif(`a${i + 1}`, s)) });
    for (const [i, s] of sozler.entries()) {
      const tek = await kos(yeni(), { atiflar: [atif(`a${i + 1}`, s)] });
      expect(satiri(z, `a${i + 1}`), `${s} (${sozler.join(" + ")})`).toEqual(satiri(tek, `a${i + 1}`));
      expect([...satiri(z, `a${i + 1}`).uyari].sort(), s).toEqual([...(await kunyeDogrula(yeni().ctx, { metin: s })).uyari].sort());
    }
    return z;
  }
  const KANUN_4077: Kanun = { no: "4077", ad: "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN", maddeler: ["1", "33"] };

  // İşaret atfındır, maddenin değil: aynı maddeyi başka sözle anan atfın notu ve hükmü değişmez.
  test("ayni_maddenin_iki_atifi_karismaz", async () => {
    const [FIKRALI, FIKRASIZ] = ["TBK m. 344/son", "Türk Borçlar Kanunu m. 344"];
    const [TANIMLI, NUMARALI] = ["4077 sayılı Tüketicinin Korunması Hakkında Kanun. Tüketicinin Korunması Hakkında Kanun m. 60", "4077 sayılı Kanun m. 60"];
    for (const [ilk, ikinci] of [[FIKRALI, FIKRASIZ], [FIKRASIZ, FIKRALI]] as const) {
      const z = await tekBasinaGibi(() => kur(), ilk, ikinci);
      const temiz = ikinci === FIKRASIZ ? "a2" : "a1";
      expect(satiri(z, temiz)).toMatchObject({ ayni: null, uyari: [], dogrulama: { var: true, kunye_eslesir: true } });
      expect(dokumu(z)).toContain(`Sorunsuz: ${temiz}.`);
      expect(satiri(z, temiz === "a1" ? "a2" : "a1").notlar[0]).toContain("fıkra numarası geçersiz ya da tanınamadı");
    }
    for (const [ilk, ikinci] of [[TANIMLI, NUMARALI], [NUMARALI, TANIMLI]] as const) {
      const z = await tekBasinaGibi(() => kur({ kanunlar: [KANUN_4077] }), ilk, ikinci);
      const [tanimli, numarali] = ilk === TANIMLI ? ["a1", "a2"] : ["a2", "a1"];
      expect(satiri(z, tanimli!).dogrulama!.var).toBe("bilinmiyor"); // işaret geçmezse uydurma «yok» çıkar
      expect(satiri(z, tanimli!).notlar[0]).toContain("kanunun numarası atıfta yazmıyor");
      expect(satiri(z, numarali!).dogrulama!.var).toBe(false);
      expect(satiri(z, numarali!).notlar[0]).toContain("madde 60 yok: kanunun son maddesi 33");
    }
  });

  // Aynı sözü taşıyan notlar doğrulamanın yanıtında tek satırdır (`atif_1, atif_3: …`): her atıf kendi satırında almalıdır.
  test("ortak_not_butun_atiflarina_gider", async () => {
    const [bir, uc]: Karar[] = [{ daire: "9. Hukuk Dairesi", esas: "2014/6327", karar: "2015/700" }, { daire: "4. Hukuk Dairesi", esas: "2015/901", karar: "2016/902" }] as const as Karar[];
    const z = await tekBasinaGibi(() => kur({ arsivKararlari: [bir!, uc!] }), "Yargıtay 9. HD, 2014/6327 E., 2015/700 K., 04.06.2015", "TBK m. 344/2", "Yargıtay 4. HD, 2015/901 E., 2016/902 K., 04.06.2016", "TBK m. 345/3");
    for (const ad of ["a1", "a3"]) expect(satiri(z, ad).notlar.join(" "), ad).toContain("canlı kaynakla doğrulanmadı");
    for (const ad of ["a2", "a4"]) expect(satiri(z, ad).notlar[0], ad).toContain("fıkra düzeyi doğrulanamaz");
  });

  // Uyarı atfındır: tek başına sorulsaydı ne taşıyacaksa odur, yanındakinin uyarısı geçmez.
  test("atif_satirinin_uyarisi_kendisinindir", async () => {
    const yeni = () => kur({ kararlar: [KARAR] });
    const z = await tekBasinaGibi(yeni, "TBK m. 344", "TBK m. 950", "TBK m. 344/2", "TBK m. 400", "6098 sayılı Türk Ceza Kanunu m. 345", "Yargıtay 9. HD, 2024/6327 E., 2025/9155 K.", "Yargıtay 45. HD, 2019/5 E., 2020/6 K.");
    expect(satirlari(z).slice(0, 5).map((s) => s.uyari)).toEqual([[], ["olumsuz_bulgu_var"], ["fikra_duzeyi_desteklenmiyor"], ["eslesme_belirsiz"], []]);
    expect(satirlari(z).slice(5).map((s) => s.uyari)).toEqual([["olumsuz_bulgu_var"], ["eslesme_belirsiz"]]);
  });

  test("okunamayan_fikra_sorunsuz_yazilmaz", async () => {
    const z = await kos(kur(), { atiflar: [atif("a1", "TBK m. 344 son fıkra")] });
    expect(satiri(z, "a1").notlar[0]).toContain("fıkra numarası geçersiz ya da tanınamadı");
    expect(dokumu(z)).toContain("a1: bulundu ama notu okunmadan kullanılmaz.");
  });

  test("tutmayan_atifin_ilk_notu_hukmu_aciklar", async () => {
    const z = await kos(kur(), { atiflar: [atif("a1", "TBK m. 950"), atif("a2", "TBK m. 344")] });
    expect(satiri(z, "a1").notlar[0]).toMatch(/649|son madde/u);
    expect(satiri(z, "a1").notlar).toContain("bakılan kanun: 6098 TÜRK BORÇLAR KANUNU");
    expect(satiri(z, "a1").notlar.join(" ")).toContain("aday aranmadı: konu yazılmamış");
    expect(satiri(z, "a2").notlar).toEqual(["bakılan kanun: 6098 TÜRK BORÇLAR KANUNU"]);
    const tek = await kos(kur(), { atiflar: [atif("a1", "TBK m. 344")] }); // bütün atıflar tutunca doğrulama ortak listeyi yazar
    expect(tek.sorgu_yorumu.notlar.join(" ")).not.toContain("Bakılan kanunlar");
    expect(satiri(tek, "a1").notlar).toEqual(["bakılan kanun: 6098 TÜRK BORÇLAR KANUNU"]);
  });

  test("aday_aranmayan_tutmadi_soylenir", async () => {
    // Karar numarası aynı esasın başka yılında: yakın kayıt varken aday aranmaz.
    const d = kur({ kararlar: [KARAR] });
    const z = await kos(d, { atiflar: [atif("a1", `Yargıtay ${KARAR.daire}, ${KARAR.esas} E., 2025/701 K.`, "kira tespit davası")] });
    const s = satiri(z, "a1");
    expect(s.adaylar).toBeNull();
    expect(s.notlar.some((n) => n.startsWith("aday aranmadı"))).toBe(true);
    expect(dokumu(z)).toContain("a1: tutmadı; aday eklenmedi.");
  });

  test("yanlis_kanun_adi_gorulur", async () => {
    const z = await kos(kur(), { atiflar: [atif("a1", "6098 sayılı Türk Ceza Kanunu m. 344")] });
    expect(satiri(z, "a1").notlar[0]).toContain("Türk Ceza Kanunu");
    expect(dokumu(z)).toContain("a1: bulundu ama notu okunmadan kullanılmaz.");
    expect(dokumu(z)).not.toContain("Sorunsuz");
  });

  test("metni_okunamayan_kanun_sorunsuz_yazilmaz", async () => {
    const d = duzen({ kanunlar: [{ ...TBK, metin: hata("http_500") }] });
    const z = await kos(d, { atiflar: [atif("a1", "TBK m. 344")] });
    expect(dokumu(z)).not.toContain("Sorunsuz");
  });

  test("karar_adayi_ve_metni_atifin_satirinda", async () => {
    const d = kur({ kararlar: kararlari(4, "kira tespit davası") });
    const z = await kos(d, { atiflar: [atif("a1", UYDURMA, "kira tespit davası")] });
    const s = satiri(z, "a1");
    expect(s.adaylar).toMatchObject({ arama: "tam", soz: "aday; sözünüzü desteklediği doğrulanmadı, metnini okuyun", belge_sirasi: 0 });
    expect(s.adaylar!.kayitlar).toHaveLength(3);
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: kararKunyesi(kararlari(1, "")[0]!).kimlik });
    expect(s.dogrulama!.var).toBe(false); // aday hükmü değiştirmez
    expect(d.bekci.karar).toBe(3);
  });

  test("yapilamayan_aday_aramasi_arama_olarak_kalir", async () => {
    const d = kur({ kararlar: kararlari(1, "kira") });
    const g = { atiflar: [atif("a1", UYDURMA, "kira tespit davası"), atif("a2", UYDURMA.replace("7741", "7742")), atif("a3", UYDURMA.replace("7741", "7743"))] };
    const z = await kos(d, g);
    expect(satiri(z, "a1").adaylar).toMatchObject({ arama: "yapilamadi", kayitlar: [], belge_sirasi: null });
    expect(z.kalanlar).toEqual({ aramalar: [{ ad: "aday-1", arac: "karar_ara", girdi: { metin: '"kira tespit davası"', alan: ["hukuk"] } }] });
    expect(dokumu(z)).toContain("a1: tutmadı; aday aranamadı (istek payı bitti; hemen yeniden gönderilebilir).");
    expect(z.uyari).toContain("toplu_eksik"); // bitmemiş iş var: `kalanlar` dolu
  });
});

describe("aramalar", () => {
  test("konu_arsivde_yoksa_canliya_sorulur", async () => {
    const d = kur();
    const z = await kos(d, { aramalar: [mevzuat("k1", "borçlar")] });
    expect(d.arsiv.istekler.length).toBeGreaterThanOrEqual(2); // önce yalnız arşiv, sonra olağan yol
    expect(satiri(z, "k1")).toMatchObject({ kosu: "tam", kayitlar: [{ mevzuat_no: "6098" }] });
    expect(satiri(z, "k1").notlar).not.toContain("yalnız arşivde arandı, canlı kaynağa sorulmadı");
  });

  test("farkli_kovalar_kosut_ayni_kova_sirayla", async () => {
    const d = kur({ kararlar: kararlari(2, "kira") });
    let acikKvkk = false;
    let kosut = false;
    d.bekci.yanit("kvkk/ara", async () => {
      acikKvkk = true;
      await durul(100);
      acikKvkk = false;
      return arama([]);
    });
    const ilk = kararlari(2, "kira");
    d.bekci.yanit("bedesten/ara", async () => {
      kosut ||= acikKvkk;
      await durul(10);
      return arama(ilk.map(kararKunyesi));
    });
    await kos(d, { aramalar: [{ ad: "k0", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: "kamera" } }, karar("k1", '"kira"'), karar("k2", '"tahliye"'), karar("k3", '"depozito"')] });
    expect(kosut).toBe(true);
    expect(d.bekci.enCokAcik).toEqual({ kvkk: 1, bedesten: 1 });
    const sozler = d.bekci.giden.filter((c) => c.kova === "bedesten").map((c) => (c.istek.govde as { phrase: string }).phrase);
    expect(sozler.map((s) => /kira|tahliye|depozito/u.exec(s)![0])).toEqual(["kira", "tahliye", "depozito"]); // girdi sırası
  });

  // Canlı aramalar kovada tek tek başlar: her biri üç istek ayırır, bir istek harcar. Arşivde hemen biten iş, arkasındakini süren canlı işin önüne geçirseydi beş canlı aramanın payları üst üste biner, sonuncusu
  // istek dururken «istek payı bitti» diye düşerdi.
  test("arsivde_biten_is_canli_sirasini_bozmaz", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/mevzuat_ara", async () => (await durul(100), arama([kanunKunyesi(IS)])));
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma"];
    for (const k of konular) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("4857", IS.ad, "17")] });
    const adlar = ["İş Kanunu", "Türk Ceza Kanunu", "Türk Ticaret Kanunu", "Türk Borçlar Kanunu", "Ceza Muhakemesi Kanunu"];
    const z = await kos(d, { aramalar: adlar.flatMap((ad, i) => [mevzuat(`c${i}`, ad), ...(i < 4 ? [mevzuat(`k${i}`, konular[i]!)] : [])]) });
    expect([z.dokum!.tam, d.bekci.giden.length]).toEqual([9, 5]);
  });

  test("yalniz_arsiv_isleri_en_cok_uc", async () => {
    const d = kur();
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade"];
    for (const k of konular) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("4857", IS.ad, "17")] });
    d.arsiv.once = () => durul(5);
    const z = await kos(d, { aramalar: konular.map((k, i) => mevzuat(`k${i}`, k)) });
    expect([z.dokum!.tam, d.arsiv.enCokAcik, d.bekci.giden.length]).toEqual([5, 3, 0]);
    expect(dokumu(z)).toContain("aynı kayıt birden çok işte; sayıları toplamayın.");
  });

  test("en_cok_bes_kayit_gosterilir", async () => {
    const z = await kos(kur({ kararlar: kararlari(8, "kira") }), { aramalar: [karar("k1", '"kira"')] });
    expect([satiri(z, "k1").gosterilen, satiri(z, "k1").toplam, z.uyari.includes("yanit_kirpildi")]).toEqual([5, 8, false]);
  });

  test("bir_kaynagi_dusen_arama_yarim", async () => {
    const d = kur({ kararlar: kararlari(2, "ifade") });
    d.bekci.yanit("aym/ara", hata("http_500"));
    const g = { aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"ifade"', mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } }] };
    const z = await kos(d, g);
    expect(satiri(z, "k1")).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli", gosterilen: 2 });
    expect(z.kalanlar).toEqual(g);
    expect(dokumu(z)).toContain("kaynakta en az 2"); // düşen kaynağın sayısı bilinmiyor
  });

  test("canlisi_dusen_karar_aramasi_arsivden", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", hata("http_500"));
    d.arsiv.kararlar.set('"kira"', { ogeler: [{ ...kararKunyesi(KARAR), kaynak_kolu: "arsiv_soguk", alinma_zamani: "2026-12-01T00:00:00+03:00" }] });
    const z = await kos(d, { aramalar: [karar("k1", '"kira"')] });
    expect(satiri(z, "k1")).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli", gosterilen: 1 });
    expect(dokumu(z)).toContain("arşivde Yargıtay 2 Kasım 2021 gününe kadar");

    // Gün arşivden okunur; okunamıyorsa tarih yazılmaz.
    for (const [saat, sonGun, soz] of [[2, "2024-12-31", "yalnız arşivde arandı; arşivde Yargıtay 31 Aralık 2024 gününe kadar"], [4, null, "yalnız arşivde arandı. "]] as const) {
      const e = kur();
      e.saat.now += saat * 3_600_000;
      e.arsiv.sonGun = sonGun;
      e.bekci.yanit("bedesten/ara", hata("http_500"));
      e.arsiv.kararlar.set('"kira"', { ogeler: [{ ...kararKunyesi(KARAR), kaynak_kolu: "arsiv_soguk", alinma_zamani: "2026-12-01T00:00:00+03:00" }] });
      expect(dokumu(await kos(e, { aramalar: [karar("k1", '"kira"')] })), soz).toContain(soz);
    }
  });

  test("neden_kaynagin_verdigi_yanittan", async () => {
    for (const [yanit, neden] of [
      [hata("hiz_siniri"), "kaynak hız sınırı koydu; en az iki dakika sonra"],
      [hata("http_403"), "kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz"],
      [hata("hiz_siniri", "jeton_yok"), "hız sınırı; yaklaşık 45 sn sonra"],
      [hata("http_503"), "kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz"],
    ] as const) {
      const d = kur();
      d.bekci.yanit("bedesten/ara", yanit);
      const z = await kos(d, { aramalar: [karar("k1", '"kira"')] });
      expect(z.dokum!.satirlar[0], neden).toContain(`YAPILAMADI (${neden})`);
    }
  });

  // Engelden sonra aynı kovada yeni iş başlatılmaz; arşivden karşılanan iş sürer.
  test("engelden_sonra_kova_kapali", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", hata("http_403"));
    d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("4857", IS.ad, "17")] });
    const z = await kos(d, { aramalar: [karar("k1", '"kira"'), karar("k2", '"tahliye"'), mevzuat("k3", "İş Kanunu"), mevzuat("k4", "kıdem tazminatı")] });
    expect(d.bekci.izler).toEqual(["bedesten/ara"]);
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 3 });
  });

  test("arsive_bakilamayan_arama_soylenir", async () => {
    const d = kur({ kararlar: kararlari(2, "kira") });
    d.sicak.kullanilan = 14_999_900_000; // aylık eşiğin altında, ama arşivin tavanına kadar yer var
    d.arsiv.kararKolu = async () => ({ ogeler: [], uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"], notlar: [], basarisiz: null });
    const z = await kos(d, { aramalar: [karar("k1", '"kira"'), karar("k2", '"karşılıksız"')] });
    expect(satiri(z, "k1")).toMatchObject({ kosu: "tam", gosterilen: 2 });
    expect(dokumu(z)).toContain("k1: arşive bakılamadı (okuma payı bitti)");
    expect(dokumu(z)).toContain("k2: YAPILAMADI (arşiv okuma payı bitti)"); // kayıt yok ve arşive bakılamadı: «boş» denemez
  });
});

describe("belgeler", () => {
  const UZUN = `MADDE 1 – ${Array.from({ length: 6_000 }, (_, i) => `sözcük${i}`).join(" ")}`;
  const UZUN_KANUN: Kanun = { no: "9001", ad: "UZUN KANUN", maddeler: ["1"], metin: UZUN };
  test("belge_en_son_ve_kalan_yere_gore", async () => {
    const d = kur({ kanunlar: [TBK, UZUN_KANUN, { ...UZUN_KANUN, no: "9002" }], kararlar: kararlari(5, "kira") });
    const g = {
      belgeler: [
        { ad: "b1", tr_uri: "tr://kanun/9001/m1" },
        { ad: "b2", tr_uri: "tr://kanun/9002/m1" },
      ],
      aramalar: [karar("k1", '"kira"')],
      atiflar: [atif("a1", "TBK m. 344")],
    };
    const z = await kos(d, g);
    expect(d.bekci.izler.lastIndexOf("bedesten/ara")).toBeLessThan(d.bekci.giden.findIndex((c) => JSON.stringify(c.istek.govde).includes("9001")));
    const [b1, b2] = z.belgeler as [Zarf["belgeler"][number], Zarf["belgeler"][number]];
    expect(Math.min(b1.metin.length, b2.metin.length) / Math.max(b1.metin.length, b2.metin.length)).toBeGreaterThan(0.6); // kalan yer paylaşıldı
    expect(boy(z)).toBeGreaterThan(20_000);
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(dokumu(z)).toContain("b1, b2: yanıtta kısaltıldı.");
    expect(z.kalanlar).toBeNull(); // kesilen metin imleçle sürer, iş bitmiştir
    // İmleç tekli araçta çalışır ve metin kaldığı yerden sürer.
    const devam = await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1", devam_imleci: b1.devam_imleci!, max_tokens: 500 });
    const parca = devam.belgeler[0]!.metin.trim().split(/\s+/u).slice(0, 5).join(" ");
    expect(UZUN).toContain(parca);
    expect(b1.metin).not.toContain(parca);
  });

  /** Maddeleri verilen uzunluklarda olan kanun. */
  const uzunluklu = (no: string, uzunluklar: Readonly<Record<string, number>>): Kanun => ({
    no,
    ad: `SENTETİK ${no} KANUNU`,
    maddeler: Object.keys(uzunluklar),
    metin: Object.entries(uzunluklar).map(([m, n]) => `MADDE ${m} – ${Array.from({ length: Math.ceil(n / 9) }, (_, i) => `s${m}x${i}`.padEnd(8, "a")).join(" ")}`).join("\n\n"),
  });
  const maddeleri = (no: string, maddeler: readonly string[]) => ({ belgeler: maddeler.map((m) => ({ ad: `b${m}`, tr_uri: `tr://kanun/${no}/m${m}` })) });
  const metni = (z: Zarf, ad: string): Zarf["belgeler"][number] => z.belgeler[satiri(z, ad).belge_sirasi!]!;
  /** Aile hukukunun on kısa maddesinin gerçek boylarına yakın. */
  const KISALAR = { "166": 1_250, "169": 260, "174": 470, "175": 330, "176": 900, "182": 1_050, "185": 420, "186": 360, "194": 1_000, "197": 1_000 };

  // Ajan maddeleri böyle ister (24 Aralık 2026 denemeleri: 6–8 madde). Pay önden eşit bölünür, kısa maddelerin bıraktığı yer kesilenlere döner.
  test("on_kisa_madde_tek_cagrida_tam_gelir", async () => {
    const g = maddeleri("4721", Object.keys(KISALAR));
    // Önbellek hiç tutmasa da kanunun künyesi ve metni bir kez istenir.
    for (const kv of [true, false]) {
      const d = kur({ kanunlar: [uzunluklu("4721", KISALAR)] });
      if (!kv) d.kv.getWithMetadata = async () => ({ value: null, metadata: null });
      const hamYazimi = vi.spyOn((d.ctx.env as Json).HAM, "put");
      const z = await kos(d, g);
      await Promise.all(d.arkaPlan);
      expect(hamYazimi, String(kv)).toHaveBeenCalledTimes(1); // ham bayt da bir kez arşivlenir
      expect(d.bekci.izler, String(kv)).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
      expect(z.dokum).toMatchObject({ istenen: 10, tam: 10, yarim: 0, yapilamayan: 0 });
      expect([z.kalanlar, z.uyari.includes("yanit_kirpildi")]).toEqual([null, false]);
      for (const [m, n] of Object.entries(KISALAR)) {
        expect(metni(z, `b${m}`).devam_imleci, m).toBeNull();
        expect(metni(z, `b${m}`).metin.length, m).toBeGreaterThanOrEqual(n - 10);
      }
    }
  });

  test("on_uzun_madde_kisalir_ama_sessiz_kalmaz", async () => {
    const nolar = Array.from({ length: 10 }, (_, i) => String(i + 1));
    const d = kur({ kanunlar: [uzunluklu("9001", Object.fromEntries(nolar.map((m) => [m, 9_000])))] });
    const okuma = vi.spyOn(d.kv, "getWithMetadata");
    const z = await kos(d, maddeleri("9001", nolar));
    expect(d.bekci.giden).toHaveLength(2);
    const okunan = okuma.mock.calls.length;
    await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1" });
    expect(okunan / (okuma.mock.calls.length - okunan)).toBe(20); // on ilk okuma, on uzatma: artan kırıntı için metin bir daha okunmaz
    expect(z.dokum).toMatchObject({ istenen: 10, tam: 10 });
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(dokumu(z)).toContain("b1–b10: yanıtta kısaltıldı.");
    const boylar = nolar.map((m) => metni(z, `b${m}`).metin.length);
    expect(Math.min(...boylar) / Math.max(...boylar)).toBeGreaterThan(0.6); // yer paylaşıldı
    expect(boy(z)).toBeGreaterThan(27_000); // boşa da gitmedi
    for (const m of nolar) {
      const ilk = metni(z, `b${m}`);
      const devam = await mevzuatGetirZarfi(d.ctx, { tr_uri: `tr://kanun/9001/m${m}`, devam_imleci: ilk.devam_imleci!, max_tokens: 200 });
      const tamami = (await mevzuatGetirZarfi(d.ctx, { tr_uri: `tr://kanun/9001/m${m}` })).belgeler[0]!.metin;
      expect(tamami.startsWith(ilk.metin + devam.belgeler[0]!.metin), m).toBe(true);
    }
  });

  // Uzun madde nerede durursa dursun öbürleri tam gelir, artan yer onundur. Orta boy maddeler de ilk okumada kesilir; onlar uzayınca kalan yer bir kez daha paylaşılır.
  test("kisa_maddelerin_yeri_uzun_maddeye_kalir", async () => {
    for (const sira of [["1", "2", "3", "4", "5", "6"], ["6", "5", "4", "3", "2", "1"]]) {
      const d = kur({ kanunlar: [uzunluklu("9001", { "1": 40_000, "2": 3_000, "3": 3_000, "4": 400, "5": 400, "6": 400 })] });
      const z = await kos(d, maddeleri("9001", sira));
      expect(dokumu(z), sira[0]).toContain("b1: yanıtta kısaltıldı.");
      for (const m of sira.filter((x) => x !== "1")) expect(metni(z, `b${m}`).devam_imleci, m).toBeNull();
      expect(metni(z, "b1").metin.length, sira[0]).toBeGreaterThan(15_000);
      expect(satirlari(z).map((s) => s.ad)).toEqual(sira.map((m) => `b${m}`));
    }
  });

  // Kesilen metni uzatmak ikinci bir okumadır; süresi kalmadıysa ilk okunan durur, iş bozulmaz.
  test("suresi_kalmayan_uzatma_ilk_metni_bozmaz", async () => {
    const d = kur({ kanunlar: [uzunluklu("9001", { "1": 40_000, "2": 400, "3": 400 })] });
    const kaynak = d.bekci.ucu("bedesten");
    d.ctx.bekci = () => ({ ...kaynak, cagir: async (istek) => ((d.saat.now += 21_000), kaynak.cagir(istek)) });
    const z = await kos(d, maddeleri("9001", ["1"]));
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 0 });
    expect(metni(z, "b1").devam_imleci).not.toBeNull();
    expect(d.bekci.giden).toHaveLength(2);
  });

  // Uzatırken canlıya yeniden sorulmaz: arşivdeki eski kopya uzar, işin nedeni ilk okumadaki engel kalır («istek payı bitti» ajana hemen yeniden göndertirdi).
  test("uzayan_metnin_satiri_ilk_okumanindir", async () => {
    const kanun = uzunluklu("9001", { "1": 40_000 });
    arsivdekiKanun.simdiki = { tur: "bulundu", kunye: arsivKanunu("9001", kanun.ad), metin: kanun.metin as string, ham_sha256: "b".repeat(64), ayiklama: null };
    const d = kur({ kanunlar: [{ ...kanun, metin: hata("http_500") }, uzunluklu("9002", { "1": 300, "2": 300 })] });
    const z = await kos(d, { belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9001/m1" }, ...maddeleri("9002", ["1", "2"]).belgeler.map((b, i) => ({ ...b, ad: `k${i}` }))] });
    expect(satiri(z, "b1")).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli", uyari: expect.arrayContaining(["bayat_veri"]) });
    expect(metni(z, "b1").metin.length).toBeGreaterThan(15_000);
    expect(d.bekci.izler.filter((iz) => iz === "bedesten/mevzuat_metni")).toHaveLength(2);
  });

  // Yalnız gelen yanıt paylaşılır: bir madde için düşen istek, aynı kanunun sonraki maddesi için yeniden gider.
  test("dusen_metin_sonraki_maddede_yeniden_istenir", async () => {
    const kanun = uzunluklu("9001", { "1": 300, "2": 300 });
    const d = kur({ kanunlar: [kanun] });
    let ilk = true;
    d.bekci.yanit("bedesten/mevzuat_metni", async () => (ilk ? ((ilk = false), hata("http_500")) : belge(kanun.metin as string)));
    const z = await kos(d, maddeleri("9001", ["1", "2"]));
    expect(satiri(z, "b2")).toMatchObject({ kosu: "tam", neden: null });
    expect(metni(z, "b2").devam_imleci).toBeNull();
  });

  // Uzatmada önbellek yanıt vermezse metin arşivin eski kopyasından gelirdi; satır ilk okumanınki kaldığı için eskiliği görülmezdi (r5-I1).
  test("uzatmada_baska_kaynagin_metni_alinmaz", async () => {
    const kanun = uzunluklu("9001", { "1": 40_000 });
    const g = { belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9001/m1" }] };
    const haller: Record<string, (d: Duzen, oku: () => Promise<unknown>) => Promise<unknown>> = {
      saglam: (_, oku) => oku(),
      hata: () => Promise.reject(new Error("sahte_kv_hatasi")),
      bos: async () => ({ value: null, metadata: null }),
      yavas: async (d, oku) => (await d.saat.ilerle(1_100), oku()),
    };
    const boylar: Record<string, number> = {};
    for (const [hal, kv] of Object.entries(haller)) {
      const d = kur({ kanunlar: [kanun] });
      const guncel = (await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1" })).belgeler[0]!.metin;
      await Promise.all(d.arkaPlan);
      arsivdekiKanun.simdiki = { tur: "bulundu", kunye: arsivKanunu("9001", kanun.ad), metin: `MADDE 1 – ${"eski metin ".repeat(4_000)}`, ham_sha256: "b".repeat(64), ayiklama: null };
      const asil = d.kv.getWithMetadata.bind(d.kv);
      let okunan = 0;
      d.kv.getWithMetadata = async (anahtar) => (okunan++, asil(anahtar));
      await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1" });
      const ilkOkuma = okunan;
      okunan = 0;
      d.kv.getWithMetadata = async (anahtar) => (okunan++ < ilkOkuma ? asil(anahtar) : (kv(d, () => asil(anahtar)) as ReturnType<typeof asil>));
      const z = await kos(d, g);
      expect(okunan, hal).toBeGreaterThan(ilkOkuma); // uzatma denendi
      const b1 = metni(z, "b1");
      expect(guncel.startsWith(b1.metin), hal).toBe(true);
      expect((b1.kunye as Json).kaynak_kolu ?? null, hal).toBeNull();
      expect(b1.devam_imleci, hal).not.toBeNull();
      expect(satiri(z, "b1"), hal).toMatchObject({ kosu: "tam", neden: null, uyari: [] });
      expect(dokumu(z), hal).toContain("b1: yanıtta kısaltıldı.");
      boylar[hal] = b1.metin.length;
    }
    for (const hal of ["hata", "bos", "yavas"]) expect(boylar[hal]!, hal).toBeLessThan(boylar["saglam"]!);
  });

  // Tam metnin saklı kaydı iki okuma arasında düşerse (12 saatlik ömür) uzatma metni madde listesinden alır. Künyesi aynıdır, metni eski olabilir; ilk okumanın satırında o uyarı yoktur (r6-M2).
  test("uzatmada_madde_listesinin_metni_alinmaz", async () => {
    const kanun = uzunluklu("9001", { "1": 40_000 });
    const g = { belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9001/m1" }] };
    const boylar: number[] = [];
    for (const duser of [false, true]) {
      const d = kur({ kanunlar: [kanun] });
      const canli = d.bekci.ucu("bedesten");
      d.bekci.yanit("bedesten/madde_getir", await belge(`MADDE 1 – ${"listedeki eski metin ".repeat(2_000)}`));
      d.ctx.bekci = () => ({ ...canli, cagir: async (istek) => (istek.islem === "mevzuat_metni" ? hata("http_500") : canli.cagir(istek)) });
      const listeden = await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1" });
      expect([listeden.uyari.includes("metin_eski_olabilir"), listeden.belgeler[0]!.metin.includes("listedeki")]).toEqual([true, true]);
      await Promise.all(d.arkaPlan);
      d.ctx.bekci = d.bekci.ucu;
      const once = new Set(d.kv.depo.keys());
      const guncel = (await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9001/m1" })).belgeler[0]!.metin;
      await Promise.all(d.arkaPlan);
      const tamMetin = [...d.kv.depo.keys()].filter((k) => !once.has(k) && k.startsWith("y"));
      expect(tamMetin).toHaveLength(1);
      const asil = d.kv.getWithMetadata.bind(d.kv);
      let okunan = 0;
      d.kv.getWithMetadata = async (anahtar) => (anahtar === tamMetin[0] && okunan++ > 0 && duser ? { value: null, metadata: null } : asil(anahtar));
      const z = await kos(d, g);
      expect(okunan, String(duser)).toBeGreaterThan(1); // uzatma denendi
      const b1 = metni(z, "b1");
      expect(guncel.startsWith(b1.metin), String(duser)).toBe(true);
      expect(satiri(z, "b1"), String(duser)).toMatchObject({ kosu: "tam", neden: null, uyari: [] });
      boylar.push(b1.metin.length);
    }
    expect(boylar[0]).toBeGreaterThan(boylar[1]!); // düşmeyen uzar
  });

  // Kararın dayanağı her okumada arşivden gelir; ikincisinde gelmediyse ilk okunan, dayanağıyla durur.
  test("dayanagi_gelmeyen_uzatma_alinmaz", async () => {
    const anilan = Array.from({ length: 12 }, (_, i) => `6098 sayılı Kanunun ${300 + i}. maddesi`).join(", ");
    const k = { ...KARAR, metin: `${anilan}. ${"Sentetik gerekçe sözü. ".repeat(400)}` };
    const ikinci = { ...KARAR, karar: "2025/9999", metin: "Sentetik kısa karar." };
    const maddeler = ["1", "2", "3", "4", "5", "6", "7", "8"];
    const g = { belgeler: [{ ad: "k1", kimlik: kararKunyesi(k).kimlik, sorgu: "gerekçe" }, { ad: "k2", kimlik: kararKunyesi(ikinci).kimlik }, ...maddeleri("9001", maddeler).belgeler] };
    const boylar: number[] = [];
    for (const duser of [false, true]) {
      const d = kur({ kararlar: [k, ikinci], kanunlar: [uzunluklu("9001", Object.fromEntries(maddeler.map((m) => [m, 300])))] });
      const kaynak = d.bekci.ucu("bedesten");
      let okunan = 0;
      d.bekci.yanit("bedesten/getir", async () => {
        const gelen = okunan++ === 0 ? k : ikinci;
        const yanit = await belge(gelen.metin);
        return yanit.tamam ? { ...yanit, veri: { ...(yanit.veri as object), kunye: kararKunyesi(gelen) } } : yanit;
      }); // tarihi bilinmeyen kararın maddeleri arşive sorulmaz
      const bozul = () => {
        throw new Error("sahte_d1_hatasi");
      };
      d.ctx.bekci = () => ({ ...kaynak, cagir: async (istek) => (duser && okunan === 1 && Object.assign(d.sicak, { prepare: bozul }), kaynak.cagir(istek)) });
      const z = await kos(d, g);
      expect(metni(z, "k1").dayanak_durumu!.maddeler, String(duser)).toHaveLength(12);
      boylar.push(metni(z, "k1").metin.length);
    }
    expect(boylar[0]).toBeGreaterThan(boylar[1]!); // düşmeyen uzar
  });

  // Az yer on belgeye bölünüp kırıntı olmaz: sığanlar okunur boyda gelir, sığmayan `kalanlar`dadır ve sonraki çağrıda gelir.
  test("az_yerde_sigan_belgeler_okunur_boyda_gelir", async () => {
    const maddeler = Array.from({ length: 10 }, (_, i) => String(i + 1));
    const d = kur({ kanunlar: [uzunluklu("9001", Object.fromEntries(maddeler.map((m) => [m, 9_000])))] });
    d.arsiv.mevzuatKolu = async (_, { ifade }) => ({ ogeler: [arsivKanunu("6098", ifade, "1", "2", "3")], uyarilar: [`uzun_uyari/${"u".repeat(750)}`], notlar: [], basarisiz: null });
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade", "cezai şart", "sebepsiz zenginleşme", "ayıplı mal"];
    let g: Json = { aramalar: konular.map((k, i) => mevzuat(`k${i}`, k)), ...maddeleri("9001", maddeler) };
    const gelen: string[] = [];
    for (let cagri = 0; g !== null && cagri < 4; cagri++) {
      const z = await kos(d, g);
      const satirli = satirlari(z).filter((s) => s.belge_sirasi !== null);
      for (const { ad } of satirli) expect(metni(z, ad).metin.length, `${cagri} ${ad}`).toBeGreaterThan(700);
      gelen.push(...satirli.map((s) => s.ad));
      if (cagri === 0) expect(satirli.length).toBeGreaterThan(1);
      if (cagri === 0) expect(satirli.length).toBeLessThan(10);
      g = z.kalanlar;
    }
    expect([g, gelen]).toEqual([null, maddeler.map((m) => `b${m}`)]);
  });

  // Payı biten çağrıda da: kanunun metni elde, yeni istek gerekmez.
  test("okunmus_kanunun_maddesi_paysiz_da_gelir", async () => {
    const nolar = ["9001", "9002", "9003", "9004", "9005", "9006"];
    const d = kur({ kanunlar: nolar.map((no) => uzunluklu(no, { "1": 200, "2": 200 })) });
    const g = { belgeler: [...nolar.map((no) => ({ ad: `a${no}`, tr_uri: `tr://kanun/${no}/m1` })), ...nolar.slice(0, 4).map((no) => ({ ad: `b${no}`, tr_uri: `tr://kanun/${no}/m2` }))] };
    const z = await kos(d, g);
    expect(d.bekci.giden).toHaveLength(12);
    expect(z.dokum).toMatchObject({ istenen: 10, tam: 10 });

    // Hiç okunmamış kanunun yerine arşivdeki eski kopyası konmaz: güncelini sonraki çağrı alır.
    const kopya = uzunluklu("9007", { "1": 200 });
    arsivdekiKanun.simdiki = { tur: "bulundu", kunye: arsivKanunu("9007", kopya.ad), metin: kopya.metin as string, ham_sha256: "b".repeat(64), ayiklama: null };
    const d2 = kur({ kanunlar: [...nolar.map((no) => uzunluklu(no, { "1": 200, "2": 200 })), kopya] });
    const son = { ad: "c1", tr_uri: "tr://kanun/9007/m1" };
    const z2 = await kos(d2, { belgeler: [...g.belgeler.slice(0, 6), son] });
    expect(z2.dokum).toMatchObject({ istenen: 7, tam: 6, yapilamayan: 1 });
    expect(z2.kalanlar).toEqual({ belgeler: [son] });
  });

  // Canlısı düşüp arşivdeki eski kopyası gelen kanun okunmuş sayılmaz: sonraki maddesi pay bitince eski kopyadan verilmez, `kalanlar`da güncelini bekler (r5-M4).
  test("eski_kopyasi_gelen_kanun_okunmus_sayilmaz", async () => {
    const nolar = ["9002", "9003", "9004", "9005", "9006", "9007"];
    const bozuk = uzunluklu("9001", { "1": 200, "2": 200 });
    arsivdekiKanun.simdiki = { tur: "bulundu", kunye: arsivKanunu("9001", bozuk.ad), metin: bozuk.metin as string, ham_sha256: "b".repeat(64), ayiklama: null };
    const d = kur({ kanunlar: [{ ...bozuk, metin: hata("http_500") }, ...nolar.map((no) => uzunluklu(no, { "1": 200 }))] });
    const z = await kos(d, { belgeler: [{ ad: "ilk", tr_uri: "tr://kanun/9001/m1" }, ...nolar.map((no) => ({ ad: `a${no}`, tr_uri: `tr://kanun/${no}/m1` })), { ad: "son", tr_uri: "tr://kanun/9001/m2" }] });
    expect(satiri(z, "ilk")).toMatchObject({ kosu: "yarim", neden: "kaynak_engeli" });
    expect(satirlari(z).map((s) => s.ad)).not.toContain("son");
    expect((z.kalanlar as Json).belgeler.map((b: Json) => b.ad)).toContain("son");
    expect(d.bekci.giden.length).toBeGreaterThanOrEqual(11); // pay bitti
  });

  // Karar metni de yeniden istenmez: ikinci okuma karar payından düşseydi üç karar altı istek olurdu.
  test("kisalan_kararlar_uzatilirken_istek_gitmez", async () => {
    const kararlar = kararlari(3, "kira").map((k, i) => ({ ...k, metin: `Sentetik karar ${i}. ${"gerekçe sözü ".repeat(1_000)}` }));
    const maddeler = ["1", "2", "3", "4", "5", "6", "7"];
    const d = kur({ kararlar, kanunlar: [uzunluklu("9001", Object.fromEntries(maddeler.map((m) => [m, 300])))] });
    const z = await kos(d, { belgeler: [...kararlar.map((k, i) => ({ ad: `k${i}`, kimlik: kararKunyesi(k).kimlik, sorgu: "gerekçe sözü" })), ...maddeleri("9001", maddeler).belgeler] });
    expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/getir", "bedesten/getir", "bedesten/getir"]); // mevzuat önce koşar
    expect(z.dokum).toMatchObject({ tam: 10 });
    for (const ad of ["k0", "k1", "k2"]) expect(metni(z, ad), ad).toMatchObject({ devam_imleci: null, metin: expect.stringMatching(/^[\s\S]{2000}/u) });
  });

  test("karsi_oyun_paragrafi_satirinda_soylenir", async () => {
    const metin = [
      "GEREKÇE",
      "Depozitonun iadesi istemi yerinde görülmemiştir.",
      "SONUÇ: Hükmün ONANMASINA, 03.02.2025 tarihinde oyçokluğuyla karar verildi.",
      "KARŞI OY",
      "Depozitonun iadesi gerektiği görüşündeyim; çoğunluğa katılmıyorum.",
    ].join("\n");
    const [k] = kararlari(1, "depozito").map((x) => ({ ...x, metin }));
    const z = await kos(kur({ kararlar: [k!] }), { belgeler: [{ ad: "b1", kimlik: kararKunyesi(k!).kimlik, sorgu: "depozitonun iadesi" }] });
    expect(metni(z, "b1").metin).toContain("[karşı oy] Depozitonun iadesi gerektiği görüşündeyim");
    expect(satiri(z, "b1").uyari).toContain("karsi_oy_paragrafi");
    expect(satiri(z, "b1").notlar.join(" ")).toContain("mahkemenin görüşü değildir");
    expect(dokumu(z)).toContain("karsi_oy_paragrafi");
    expect(dokumu(z)).not.toMatch(/Sorunsuz: b1/);
  });

  // JSON'da uzayan karakterler (tırnak, satır sonu) metnin yanıttaki boyunu ikiye katlayabilir. Belge kısalarak gelir, bitmiş işleri düşürmez; imleç metni atlamadan ve yinelemeden sürdürür.
  test("jsonda_uzayan_metin_sigar", async () => {
    for (const [kat, adet] of [[1, 1], [1.25, 1], [1.5, 1], [2, 1], [1.25, 2], [2, 2]] as const) {
      const metin = `MADDE 1 – ${Array.from({ length: 60_000 }, (_, i) => (i % 100 < (kat - 1) * 100 ? '"' : i % 100 === 99 ? " " : "x")).join("")}`;
      expect(boy(metin) / metin.length).toBeGreaterThan(kat - 0.01);
      const uzayan: Kanun = { no: "9003", ad: "UZAYAN KANUN", maddeler: ["1"], metin };
      const d = kur({ kanunlar: [TBK, uzayan, { ...uzayan, no: "9004" }], kararlar: kararlari(5, "kira") });
      const g = { atiflar: [atif("a1", "TBK m. 344"), atif("a2", "TBK m. 345"), atif("a3", "TBK m. 346")], aramalar: [karar("k1", '"kira"')], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9003/m1" }, { ad: "b2", tr_uri: "tr://kanun/9004/m1" }].slice(0, adet) };
      const z = await kos(d, g);
      expect([z.dokum!.tam, z.kalanlar], String(kat)).toEqual([4 + adet, null]);
      expect(boy(z), String(kat)).toBeGreaterThan(28_000); // yer boşa da gitmez
      const ilk = z.belgeler[satiri(z, "b1").belge_sirasi!]!;
      const devam = await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9003/m1", devam_imleci: ilk.devam_imleci!, max_tokens: 1_000 });
      const tamami = (await mevzuatGetirZarfi(d.ctx, { tr_uri: "tr://kanun/9003/m1" })).belgeler[0]!.metin;
      expect(tamami.startsWith(ilk.metin + devam.belgeler[0]!.metin), String(kat)).toBe(true);
    }
  });

  // Kalan yer ne kadar az, künye ne kadar uzun olursa olsun: belge en çok bir çağrı sonra gelir, yanındaki bitmiş işlerin hiçbiri düşmez.
  test("belge_en_cok_bir_cagri_sonra_gelir", async () => {
    let [ilkte, sonra] = [0, 0];
    for (const [adUzunlugu, aramalar, uyari] of [[20, 0, 0], [3_000, 0, 0], [20, 10, 400], [20, 10, 1_100], [20, 10, 1_750], [3_000, 10, 1_100], [3_000, 10, 1_425], [3_000, 10, 1_750]] as const) {
      const uzayan: Kanun = { no: "9003", ad: `UZAYAN ${"KANUN ".repeat(adUzunlugu / 6)}`, maddeler: ["1"], metin: `MADDE 1 – ${'"söz" '.repeat(10_000)}` };
      const d = kur({ kanunlar: [TBK, uzayan] });
      d.arsiv.mevzuatKolu = async (_, { ifade }) => ({ ogeler: [arsivKanunu("6098", ifade, "1", "2", "3")], uyarilar: [`uzun_uyari/${"u".repeat(uyari)}`], notlar: ["n".repeat(500)], basarisiz: null });
      const g = { atiflar: [atif("a1", "TBK m. 344")], ...(aramalar === 0 ? {} : { aramalar: Array.from({ length: aramalar }, (_, i) => mevzuat(`k${i}`, `sentetik konu ${"abcdefghij"[i]}`)) }), belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9003/m1" }] };
      const z = await kos(d, g);
      const yer = JSON.stringify([adUzunlugu, aramalar, uyari]);
      expect(satirlari(z).filter((s) => s.ad !== "b1" && s.kosu === "tam"), yer).toHaveLength(1 + aramalar);
      if (z.kalanlar === null) ilkte++;
      else {
        expect(z.kalanlar, yer).toEqual({ belgeler: g.belgeler });
        const ikinci = await kos(d, z.kalanlar);
        expect([ikinci.kalanlar, ikinci.belgeler.length], yer).toEqual([null, 1]);
        sonra++;
      }
    }
    expect([ilkte > 2, sonra > 0]).toEqual([true, true]);
  });

  // Aramalar kendi başına sığmayıp kısaldıysa boşalan yer belgelerindir: ikinci bir çağrı gerekmez.
  test("kisalan_aramalarin_yeri_belgelere_kalir", async () => {
    const d = kur({ kanunlar: [UZUN_KANUN] });
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade", "cezai şart", "sebepsiz zenginleşme", "ayıplı mal", "kira tespiti", "tahliye taahhüdü"];
    for (const [i, k] of konular.entries()) {
      const ogeler = Array.from({ length: 5 }, (_, j) => arsivKanunu(String(7000 + i * 5 + j), "SENTETİK KANUN", "1", "2")).map((o) => ({ ...o, eslesen_maddeler: o.eslesen_maddeler!.map((m) => ({ ...m, alinti: "Sentetik alıntı sözü. ".repeat(18) })) }));
      d.arsiv.mevzuat.set(k, { ogeler });
    }
    const z = await kos(d, { aramalar: konular.map((k, i) => mevzuat(`k${i}`, k)), belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9001/m1" }] });
    expect(z.dokum).toMatchObject({ tam: 11, yapilamayan: 0 });
    expect(z.belgeler[0]!.metin.length).toBeGreaterThan(500);
  });

  test("yer_kalmadiysa_belge_kosmaz", async () => {
    const d = kur({ kanunlar: [UZUN_KANUN], kararlar: kararlari(5, "k").map((k) => ({ ...k, konular: Array.from({ length: 10 }, (_, i) => `söz${i}x`) })) });
    // Uyarı adı hiç kısalmaz: aramalar en kısa hâlinde de yanıtı doldurur.
    d.arsiv.mevzuatKolu = async (_, { ifade }) => ({ ogeler: [arsivKanunu("6098", ifade, "1", "2", "3")], uyarilar: [`uzun_uyari/${"u".repeat(1_750)}`], notlar: ["n".repeat(3_000)], basarisiz: null });
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade", "cezai şart", "sebepsiz zenginleşme", "ayıplı mal", "kira tespiti", "tahliye taahhüdü"];
    const g = { aramalar: konular.map((k, i) => mevzuat(`k${i}`, k)), belgeler: [{ ad: "b1", tr_uri: "tr://kanun/9001/m1" }] };
    const z = await kos(d, g);
    expect(d.bekci.giden).toHaveLength(0); // yeri olmayan belge için istek harcanmaz
    expect(z.dokum).toMatchObject({ tam: 10, yapilamayan: 1 });
    expect(dokumu(z)).toContain("b1: YAPILAMADI (yanıtta yer kalmadı). Bu belgelerde «yok» denemez.");
    expect(z.kalanlar).toEqual({ belgeler: g.belgeler });
  });

  test("payi_biten_karar_arsivde_denenir", async () => {
    const d = kur({ kararlar: kararlari(3, "kira") });
    const g = { aramalar: ["a", "b", "c"].map((s, i) => karar(`k${i}`, `"kira ${s}"`)), belgeler: [{ ad: "b1", kimlik: kararKunyesi(kararlari(1, "")[0]!).kimlik }] };
    const z = await kos(d, g);
    expect(d.bekci.izler).not.toContain("bedesten/getir");
    expect(z.kalanlar).toEqual({ belgeler: g.belgeler });
    expect(dokumu(z)).toContain("b1: YAPILAMADI (istek payı bitti");
  });

  test("bulunmayan_madde_tam_kosmus_bos_istir", async () => {
    const d = kur();
    const z = await kos(d, { atiflar: [atif("a1", "TBK m. 344")], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m950" }] });
    const s = satiri(z, "b1");
    if (z.dokum!.yapilamayan === 0) expect(s).toMatchObject({ kosu: "tam", belge_sirasi: null });
    else expect(z.kalanlar).toEqual({ belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m950" }] });
  });
});

// Kaynak yanıt verdi ama kayıt gelmedi, yanıtı okunamadı ya da kaynak bağlı değil: aynı girdi aynı yanıtı alır. Yeniden gönderilsin denmez, «yok» da denmez.
describe("kayıt gelmeyen iş", () => {
  const belgeIsi = (o: Json): Json => ({ belgeler: [{ ad: "x", ...o }] });
  const aramaIsi = (arac: string, girdi: Json): Json => ({ aramalar: [{ ad: "x", arac, girdi }] });
  const BASKA_ALANIN = kararlari(1, "ayıplı mal"); // hukuk dairesinin
  const SOZ = "canlı kaynaktan kayıt gelmedi; yokluk kanıtı değil";
  const KURUM = "bu kurum bağlı değil, aranmadı; yokluk kanıtı değil";
  const KAYNAK = "bu kaynak bağlı değil, sorulmadı; yokluk kanıtı değil";
  /** Bağlı olmayan kurum örneği rekabet ve spk'dir: gerçek manifestin kopyasında kapatılırlar. */
  const kapaliKurumla = (d: Duzen): Duzen => {
    const m = structuredClone(d.ctx.manifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
    for (const kurum of ["rekabet", "spk"]) m.kaynaklar[kurum]!.durum = "olculecek";
    d.ctx.manifestler = m as unknown as typeof d.ctx.manifestler;
    return d;
  };
  /** Yanıttaki bütün notlar, nerede dururlarsa dursunlar. */
  const notlari = (z: Zarf): string => [...satirlari(z).flatMap((s) => s.notlar), ...z.sorgu_yorumu.notlar].join(" | ");

  test.each<[string, Json, sebep: string, istek: number, not: string | null, soz?: string]>([
    ["arada_kalan_madde", belgeIsi({ tr_uri: "tr://kanun/6098/m400" }), "indeks_yok", 3, "aradaki bir maddenin olmadığı söylenemez"],
    ["eslesmeyen_yargitay_adresi", belgeIsi({ tr_uri: "tr://yargitay/9-hukuk-dairesi/2023-7741/2024-9155" }), "http_404", 1, "künye araması eşleşme bulamadı"],
    ["eslesmeyen_danistay_adresi", belgeIsi({ tr_uri: "tr://danistay/2-daire/2019-5/2020-7788" }), "http_404", 1, "künye araması eşleşme bulamadı"],
    ["metni_olmayan_bedesten_kimligi", belgeIsi({ kimlik: "bedesten:999999" }), "http_404", 1, "metin servisi 404 verdi"],
    ["arsivde_olmayan_korpus_kimligi", belgeIsi({ kimlik: "korpus:yargitay:123" }), "http_404", 0, null],
    ["kapali_kaynagin_kimligi", belgeIsi({ kimlik: "yargitay:123456" }), "kaynak_aktif_degil", 0, "tr_uri ile ya da karar_ara'da esas_no ile yeniden deneyin", KAYNAK],
    ["numarasi_okunamayan_kvkk_kimligi", belgeIsi({ kimlik: "kvkk:s7777" }), "http_404", 0, "künyesi önbellekte yok"],
    ["olmayan_kvkk_karari", belgeIsi({ tr_uri: "tr://kurul/kvkk/2024-9999" }), "http_404", 1, null],
    ["bagli_olmayan_kurul", belgeIsi({ tr_uri: "tr://kurul/rekabet/24-10-100-50" }), "kaynak_aktif_degil", 0, null, KAYNAK],
    ...["rekabet", "spk", "uyap"].map((kurum): [string, Json, string, number, null, string] => [`bagli_olmayan_kurum_${kurum}`, aramaIsi("kurum_karari_ara", { kurum, sorgu: "hakim durum" }), "kaynak_aktif_degil", 0, null, KURUM]),
    ["suzgeci_kapali_kaynakta", aramaIsi("karar_ara", { metin: '"kira"', mahkeme_turu: ["İş Mahkemesi"] }), "kaynak_aktif_degil", 0, null, KAYNAK],
    ["baska_alanin_karari", aramaIsi("karar_ara", { esas_no: "2019/1", daire: "2. Ceza Dairesi" }), "indeks_yok", 1, "0 sonuç kaynakta olmadığı anlamına gelmez"],
  ])("%s", async (_, g, sebep, istek, not, soz = SOZ) => {
    const d = kapaliKurumla(kur({ kararlar: [KARAR] }));
    d.bekci.yanit("kvkk/getir", hata("http_404"));
    if (g.aramalar !== undefined) d.bekci.yanit("bedesten/ara", arama(BASKA_ALANIN.map(kararKunyesi)));
    const z = await kos(d, g);
    expect(z.dokum).toMatchObject({ istenen: 1, tam: 0, yarim: 1, yapilamayan: 0, gecersiz: 0 });
    expect(z.dokum!.satirlar[0]).toBe(`x: YARIM (${soz}).`);
    expect(dokumu(z)).not.toMatch(/hız sınırı|yanıt vermiyor|yeniden gönder|arşiv/u); // arşivden kayıt gelmediyse arşivin son günü de söylenmez
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep, sonuclar: [], belgeler: [], kalanlar: null });
    expect(z.uyari).toContain("toplu_eksik");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
    expect(d.bekci.giden).toHaveLength(istek);
    if (not !== null) expect(notlari(z)).toContain(not);
  });

  // Toplamın ötesindeki sayfa hep aynı yanıtı alır: `kalanlar`a girseydi ajan onu sonsuza dek yeniden gönderirdi.
  test("toplamin_otesindeki_sayfa_donguye_girmez", async () => {
    const BOS_SAYFA = arama([], 12);
    for (const [arac, girdi] of [["karar_ara", { metin: '"kira"' }], ["mevzuat_ara", { ifade: "İş Kanunu" }], ["kurum_karari_ara", { kurum: "kvkk", sorgu: "kamera" }]] as const) {
      const d = kur();
      d.bekci.yanit("bedesten/ara", BOS_SAYFA).yanit("bedesten/mevzuat_ara", BOS_SAYFA).yanit("kvkk/ara", hata("http_400", "sayfa_toplamin_otesinde"));
      const z = await kos(d, aramaIsi(arac, { ...girdi, sayfa: 9 }));
      expect(z.dokum, arac).toMatchObject({ yarim: 1, yapilamayan: 0 });
      expect(z.dokum!.satirlar[0], arac).toBe(`x: YARIM (${SOZ}).`);
      expect(z, arac).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", kalanlar: null });
      expect(dokumu(z), arac).not.toMatch(/yanıt vermiyor|yeniden gönder/u);
    }
  });

  // Kaynağın kendi 400'ü bir kez daha sorulur. Hep 400 veren kaynakta iş aynı çağrıda kapanır, `kalanlar`da dönüp durmaz; nedeni satır notundadır.
  const RET = hata("http_400", "HTTP 400");
  test("hep_400_veren_kaynak_donguye_sokmaz", async () => {
    for (const [ad, g, istek] of [
      ["karar, tam ifade", aramaIsi("karar_ara", { metin: '"kira"' }), 2],
      ["karar, konu", aramaIsi("karar_ara", { metin: "kira tespit davası" }), 2],
      ["mevzuat", aramaIsi("mevzuat_ara", { ifade: "İş Kanunu" }), 2],
      ["kurul kararı", aramaIsi("kurum_karari_ara", { kurum: "kvkk", sorgu: "kamera" }), 2],
      ["karar metni", belgeIsi({ kimlik: "bedesten:999999" }), 2],
      ["kanun metni", belgeIsi({ tr_uri: "tr://kanun/6098/m344" }), 2],
    ] as const) {
      const d = kur();
      for (const islem of ["bedesten/ara", "bedesten/getir", "bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "mevzuat_gov/ara", "mevzuat_gov/metin", "kvkk/ara", "kvkk/getir"]) d.bekci.yanit(islem, RET);
      const z = await kos(d, g);
      expect(d.bekci.giden.length, ad).toBeGreaterThanOrEqual(istek);
      expect(z.dokum, ad).toMatchObject({ yarim: 1, yapilamayan: 0 });
      expect(z.dokum!.satirlar[0], ad).toBe(`x: YARIM (${SOZ}).`);
      expect(z.kalanlar, ad).toBeNull();
      expect(notlari(z), ad).toContain(IKI_KEZ_400);
      if (g.belgeler !== undefined) expect(notlari(z).split(IKI_KEZ_400), ad).toHaveLength(2); // nedeni bir kez yazılır
    }
    for (const soz of ["TBK m. 344", "Yargıtay 9. HD, 2014/6327 E., 2015/700 K."]) {
      const d = kur();
      d.bekci.yanit("bedesten/ara", RET).yanit("bedesten/mevzuat_ara", RET);
      const z = await kos(d, { atiflar: [atif("a1", soz)] });
      expect(satiri(z, "a1"), soz).toMatchObject({ kosu: "tam", neden: null, dogrulama: { var: "bilinmiyor" } });
      expect(z.kalanlar, soz).toBeNull();
    }
  });

  // Aynı kanunu isteyen altı işin ilk isteği aynıdır. Kaynak onu iki kez geri çevirdiyse bu çağrıda bir daha gitmez; her iş tek başına koşmuş gibi, nedeniyle kapanır.
  test("hep_400_alan_istek_isler_arasinda_da_iki_kez_gider", async () => {
    const g = { atiflar: [atif("a1", "TBK m. 343")], belgeler: ["343", "344", "345", "346", "649"].map((m, i) => ({ ad: `b${i + 1}`, tr_uri: `tr://kanun/6098/m${m}` })) };
    const yeni = (): Duzen => {
      const d = kur();
      d.bekci.yanit("bedesten/mevzuat_ara", RET);
      return d;
    };
    const d = yeni();
    const z = await kos(d, g);
    expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_ara"]);
    expect(z.dokum).toMatchObject({ istenen: 6, tam: 1, yarim: 5, yapilamayan: 0 });
    expect(z.kalanlar).toBeNull();
    expect(satiri(z, "a1").notlar.join(" | ")).toContain("http_400");
    for (const b of g.belgeler) {
      expect(satiri(z, b.ad).notlar.join(" | "), b.ad).toContain(IKI_KEZ_400);
      expect(satiri(z, b.ad), b.ad).toEqual(satiri(await kos(yeni(), { atiflar: g.atiflar, belgeler: [b] }), b.ad));
    }
  });

  test("bir_kez_400_veren_kaynakta_is_ayni_cagrida_biter", async () => {
    const d = kur({ kararlar: [{ ...KARAR, konular: ["kira"] }] });
    const kaynak = d.bekci.ucu("bedesten");
    d.bekci.ucu = () => ({ ...kaynak, cagir: (istek) => (d.bekci.giden.length === 0 ? (d.bekci.giden.push({ kova: "bedesten", istek }), Promise.resolve(RET)) : kaynak.cagir(istek)) });
    const z = await kos({ ...d, ctx: { ...d.ctx, bekci: d.bekci.ucu } }, aramaIsi("karar_ara", { metin: '"kira"' }));
    expect(z.dokum).toMatchObject({ tam: 1, yarim: 0, yapilamayan: 0 });
    expect([d.bekci.giden.length, satiri(z, "x").gosterilen, z.kalanlar]).toEqual([2, 1, null]);
  });

  // İkinci soruya pay kalmadıysa 400 geçici sayılır: iş `kalanlar`a gider ve pay yenilenince kapanır. Her çağrıda en az bir iş biter.
  test("ikinci_soruya_yer_yoksa_kalanlara_gider", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", RET);
    let g: Json = { atiflar: [atif("a1", "TBK m. 344")], aramalar: [karar("k1", '"kira"'), karar("k2", '"tahliye"')], belgeler: [{ ad: "b1", kimlik: "bedesten:999999" }] };
    d.bekci.yanit("bedesten/getir", RET);
    const ilk = await kos(d, g);
    expect(satiri(ilk, "k1")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi" });
    expect(dokumu(ilk)).toContain("k2: YAPILAMADI (kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz).");
    expect(ilk.kalanlar).toEqual({ aramalar: [g.aramalar[1]], belgeler: g.belgeler });
    let tur = 0;
    for (g = ilk.kalanlar; g !== null; tur++) {
      expect(tur).toBeLessThan(3);
      g = (await kos(d, g)).kalanlar;
    }
  });

  // Atıfta da öyle: son isteği 400 alan atıf «doğrulanamadı» diye kapanmaz, nedeni payın değil kaynağındır.
  test("bir_kez_400_alan_atif_kalanlara_gider", async () => {
    const d = kur({ kararlar: [KARAR] });
    const kaynak = d.bekci.ucu("bedesten");
    d.bekci.ucu = () => ({ ...kaynak, cagir: (istek) => (d.bekci.giden.length === 11 ? (d.bekci.giden.push({ kova: "bedesten", istek }), Promise.resolve(RET)) : kaynak.cagir(istek)) });
    const kararlar = [atif("a6", "Yargıtay 9. HD, 2024/6327 E., 2025/700 K."), atif("a7", "Yargıtay 9. HD, 2023/7741 E., 2024/9155 K.")];
    const g = { atiflar: [...YEDI.slice(0, 5).map((k, i) => atif(`a${i + 1}`, `${k.no} sayılı Kanun m. ${k.maddeler[0]}`)), ...kararlar] };
    const yeni = { ...d, ctx: { ...d.ctx, bekci: d.bekci.ucu } };
    const z = await kos(yeni, g);
    expect(z.dokum).toMatchObject({ tam: 6, yapilamayan: 1 });
    expect(dokumu(z)).toContain("a7: YAPILAMADI (kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz). Bu atıflarda «yok» denemez.");
    expect(z.kalanlar).toEqual({ atiflar: [kararlar[1]] });
    expect((await kos(yeni, z.kalanlar)).kalanlar).toBeNull();
  });

  // Canlıda bulunmayan belgeyi arşiv verebilirdi. Arşive bakılamadıysa iş aramadaki gibi kapanmaz; canlı kaynak yanıt verdiği için «kaynak yanıt vermiyor» denmez.
  test("arsive_bakilamayan_belge", async () => {
    const YOK = belgeIsi({ tr_uri: "tr://yargitay/9-hukuk-dairesi/2023-7741/2024-9155" });
    for (const [g, bozuk] of [
      [belgeIsi({ tr_uri: "tr://kanun/6098/m400" }), () => (arsivdekiKanun.simdiki = { tur: "hata", sebep: "baglanti_kesildi" })],
      [YOK, () => (arsivdekiKarar.sorulunca = async () => ({ durum: "hata", sebep: "baglanti_kesildi", ayrinti: "arsiv", notlar: [] }))],
    ] as const) {
      const d = kur();
      expect((await kos(d, g)).kalanlar).toBeNull(); // arşive bakıldı, orada da yok
      bozuk();
      const z = await kos(d, g);
      expect(z.dokum).toMatchObject({ istenen: 1, tam: 0, yarim: 0, yapilamayan: 1, gecersiz: 0 });
      expect(z.dokum!.satirlar[0]).toBe("x: YAPILAMADI (arşiv yanıt vermiyor; hemen yeniden göndermek işe yaramaz). Bu belgelerde «yok» denemez.");
      expect(z.kalanlar).toEqual(g);
    }
  });

  // Arşiv de «yok» dedi ya da kaydı okunamıyor: yeniden sormak aynı yanıtı verir, iş kapanır.
  test("arsivin_kalici_sebebi_kapatir", async () => {
    for (const sebep of ["http_404", "ayristirma"]) {
      arsivdekiKarar.sorulunca = async () => ({ durum: "hata", sebep, ayrinti: "arsiv", notlar: [] });
      const z = await kos(kur(), belgeIsi({ tr_uri: "tr://yargitay/9-hukuk-dairesi/2023-7741/2024-9155" }));
      expect([z.kalanlar, z.dokum!.satirlar[0]], sebep).toEqual([null, `x: YARIM (${SOZ}).`]);
    }
  });

  // Aramaların bitirdiği okuma payı sonraki çağrıda yenidir: belge orada biter.
  test("arsive_okuma_payi_kalmayan_belge", async () => {
    const d = kur();
    d.arsiv.satir = 500_000;
    arsivdekiKarar.sorulunca = async (ab) =>
      okumaKotasiyla(ab, 100_000, async () => ({ meta: { rows_read: 100_000 } })).then(
        () => ({ durum: "yok", notlar: [] }),
        () => ({ durum: "yok", notlar: ["arşive bakılamadı"], uyarilar: [OKUMA_KOTASI_UYARISI] }), // gerçek kolun biçimi
      );
    const belgeler = [{ ad: "x", tr_uri: "tr://yargitay/9-hukuk-dairesi/2023-7741/2024-9155" }];
    const konular = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade", "cezai şart", "sebepsiz zenginleşme", "ayıplı mal", "kira tespiti", "tahliye taahhüdü"];
    for (const k of konular) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("6098", TBK.ad, "344")] });
    const z = await kos(d, { aramalar: konular.map((k, i) => mevzuat(`k${i}`, k)), belgeler });
    expect(dokumu(z)).toContain("x: YAPILAMADI (arşiv okuma payı bitti). Bu belgelerde «yok» denemez.");
    expect(z.kalanlar).toEqual({ belgeler });
    const son = await kos(d, z.kalanlar);
    expect([son.kalanlar, son.dokum!.satirlar[0]]).toEqual([null, `x: YARIM (${SOZ}).`]);
  });

  // Yanında içerikli iş varsa satırı da vardır: tekli aracın durumu, uyarısı ve notları oradadır.
  test("satiri_tekli_aracin_sozunu_tasir", async () => {
    const d = kapaliKurumla(kur({ kararlar: [KARAR] }));
    const g = { atiflar: [atif("a1", "TBK m. 344")], aramalar: [{ ad: "k1", arac: "kurum_karari_ara", girdi: { kurum: "spk", sorgu: "hakim durum" } }], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m400" }] };
    const z = await kos(d, g);
    const tek = await mevzuatGetirZarfi(kur().ctx, { tr_uri: "tr://kanun/6098/m400" });
    expect(satiri(z, "b1")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", durum: "kaynak_erisilemedi", belge_sirasi: null, notlar: expect.arrayContaining(["madde 400 alınamadı ve yokluğu kanıtlanamadı"]) });
    expect(satiri(z, "b1").uyari).toEqual(tek.uyari);
    expect(satiri(z, "k1")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", durum: "kaynak_erisilemedi", kayitlar: [] });
    expect(z.dokum!.satirlar.slice(0, 2)).toEqual([`k1: YARIM (${KURUM}).`, `b1: YARIM (${SOZ}).`]);
    expect([z.durum, z.sebep, z.kalanlar]).toEqual(["sonuc_var", null, null]);
  });

  // Hüküm «bilinmiyor» ama kaynak yanıt verdi: iş koşmuştur, yeniden sormak aynı yanıtı verir.
  test("yanit_verilen_atif_yarim_sayilmaz", async () => {
    for (const [soz, yanit] of [["TBK m. 400", null], ["TBK m. 344", hata("ayristirma")], ["TBK m. 344", hata("http_404")]] as const) {
      const d = kur();
      if (yanit !== null) d.bekci.yanit("bedesten/mevzuat_ara", yanit);
      const z = await kos(d, { atiflar: [atif("a1", soz)] });
      expect(satiri(z, "a1"), JSON.stringify(yanit)).toMatchObject({ kosu: "tam", neden: null, dogrulama: { var: "bilinmiyor" } });
      expect(dokumu(z)).toContain("a1: doğrulanamadı; var da yok da denemez");
      expect(z.kalanlar).toBeNull();
    }
  });

  test("aday_aramasi_yeniden_istenmez", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", ({ govde }) => arama((govde as Json).phrase === undefined ? [] : BASKA_ALANIN.map(kararKunyesi)));
    const z = await kos(d, { atiflar: [atif("a1", "Yargıtay 3. CD, 2023/7741 E., 2024/9155 K.", "ayıplı mal")] });
    expect(satiri(z, "a1")).toMatchObject({ kosu: "tam", dogrulama: { var: false }, adaylar: { arama: "yarim", kayitlar: [], belge_sirasi: null } });
    expect(dokumu(z)).toContain(`a1: tutmadı; aday araması yarım (${SOZ}).`);
    expect(dokumu(z)).not.toMatch(/yanıt vermiyor|yeniden gönder/u);
    expect(z.kalanlar).toBeNull();
    expect(z.uyari).toContain("toplu_eksik");
  });

  // Canlısı kayıt vermeyen aramada arşivin kararları gösterilir; «yalnız arşivde arandı» denmez, canlıya da soruldu.
  test("arsivin_kararlari_gosterilir", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/ara", hata("ayristirma"));
    d.arsiv.kararlar.set('"kira"', { ogeler: [{ ...kararKunyesi(KARAR), kaynak_kolu: "arsiv_soguk", alinma_zamani: "2026-12-01T00:00:00+03:00" }] });
    const z = await kos(d, { aramalar: [karar("k1", '"kira"')] });
    expect(satiri(z, "k1")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", gosterilen: 1 });
    expect(dokumu(z)).toContain("k1: kayıtlar arşivden; arşivde Yargıtay 2 Kasım 2021 gününe kadar.");
    expect(dokumu(z)).not.toContain("yalnız arşivde arandı");
    expect(z.kalanlar).toBeNull();
  });

  // İki kaynaktan biri kayıt vermedi: gösterilen kayıt öbüründendir, döküm bunu söyler. Hiçbiri vermediyse ya da kayıtlar arşivdense tek kaynağın sözü kalır.
  test("bir_kaynagi_kayit_vermeyen_arama", async () => {
    const IKI = { metin: '"ifade"', mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] };
    const KISMEN = "bazı canlı kaynaklardan kayıt gelmedi; yokluk kanıtı değil";
    const ARSIVDEN = { ogeler: [{ ...kararKunyesi(KARAR), kaynak_kolu: "arsiv_soguk" as const, alinma_zamani: "2026-12-01T00:00:00+03:00" }] };
    for (const [kararlar, arsivden, soz, gosterilen] of [[kararlari(2, "ifade"), false, KISMEN, 2], [[], false, SOZ, null], [[], true, SOZ, 1]] as const) {
      const d = kur({ kararlar: [...kararlar] });
      d.bekci.yanit("aym/ara", hata("ayristirma"));
      if (arsivden) d.arsiv.kararlar.set('"ifade"', ARSIVDEN);
      const ikiz = { ad: "y", arac: "karar_ara", girdi: IKI };
      const z = await kos(d, { aramalar: [...aramaIsi("karar_ara", IKI).aramalar, ikiz] });
      expect(z.dokum!.satirlar[0]).toBe(`x, y: YARIM (${soz}).`); // aynısı olan iş aslının sözünü taşır
      if (gosterilen !== null) expect(satiri(z, "x")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi", gosterilen });
      expect(z.kalanlar).toBeNull();
    }
  });

  // Yeniden göndermenin işe yarayacağı neden varsa o yazılır ve iş `kalanlar`da durur.
  test("bekleten_neden_one_gecer", async () => {
    for (const [ikinci, neden] of [[hata("hiz_siniri", "jeton_yok"), "hiz_siniri"], [hata("http_503"), "kaynak_engeli"]] as const) {
      const d = kur();
      d.bekci.yanit("bedesten/ara", hata("ayristirma")).yanit("aym/ara", ikinci);
      const g = { aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"ifade"', mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } }], atiflar: [atif("a1", "TBK m. 344")] };
      const z = await kos(d, g);
      expect(z.dokum, neden).toMatchObject({ tam: 1, yapilamayan: 1 });
      expect(z.kalanlar, neden).toEqual({ aramalar: g.aramalar });
      expect(dokumu(z), neden).not.toContain("kayıt gelmedi");
    }
  });
});

describe("yanıtın durumu", () => {
  test("icerik_yok_hepsi_tamsa_sonuc_yok", async () => {
    const z = await kos(kur(), { aramalar: [karar("k1", '"karşılığı gelmeyen söz"')] });
    expect(z).toMatchObject({ durum: "sonuc_yok", sebep: null, sonuclar: [], kalanlar: null });
    expect(dokumu(z)).toContain("k1: koştu, sonucu boş");
  });

  // Satır yazılamayınca tekli aracın «0 sonuç yokluğu göstermez» sözü kaybolurdu: başında işin adıyla zarfın notlarına geçer.
  test("iceriksiz_yanitta_notlar_isin_adiyla", async () => {
    const DAR = "0 sonuç böyle bir karar olmadığını göstermez";
    const [bir, iki] = [karar("k1", '"olmayan söz"'), karar("k2", '"başka söz"')];
    const tek = await kos(kur(), { aramalar: [bir] });
    const beklenen = (await kararAraZarfi(kur().ctx, bir.girdi)).sorgu_yorumu.notlar;
    expect(tek.durum).toBe("sonuc_yok");
    expect(tek.sorgu_yorumu.notlar).toEqual(beklenen.map((n) => `k1: ${n}`));
    expect(tek.sorgu_yorumu.notlar.join(" ")).toContain(DAR);

    const ortak = (await kos(kur(), { aramalar: [bir, iki] })).sorgu_yorumu.notlar;
    expect(ortak.filter((n) => n.includes(DAR))).toEqual([expect.stringMatching(/^k1, k2: /u)]); // aynı not iki kez yazılmaz
    expect(ortak.filter((n) => n.includes("olmayan söz")).every((n) => n.startsWith("k1: "))).toBe(true);

    // Yapılamayan işin notu yazılmaz: onun için «0 sonuç» denemez.
    const d = kur();
    let n = 0;
    d.bekci.yanit("bedesten/ara", () => (n++ < 1 ? arama([]) : hata("http_503")));
    const yarisi = await kos(d, { aramalar: [bir, iki] });
    expect(yarisi.dokum).toMatchObject({ tam: 1, yapilamayan: 1 });
    expect(yarisi.sorgu_yorumu.notlar.every((x) => x.startsWith("k1: "))).toBe(true);

    // İçerik varsa not kendi satırındadır.
    const icerikli = await kos(kur({ kararlar: [KARAR] }), { aramalar: [bir, karar("k2", '"kira tespit davası"')] });
    expect(satiri(icerikli, "k1").notlar.join(" ")).toContain(DAR);
    expect(icerikli.sorgu_yorumu.notlar).toEqual([]);
  });

  test("icerik_yok_biri_yapilamadiysa_erisilemedi", async () => {
    const d = kur();
    let n = 0;
    d.bekci.yanit("bedesten/ara", () => (n++ === 0 ? arama([]) : hata("http_503")));
    const g = { aramalar: [karar("k1", '"bir"'), karar("k2", '"iki"')] };
    const z = await kos(d, g);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503", sonuclar: [], kalanlar: { aramalar: [g.aramalar[1]] }, agent_action_hint: "proceed_with_caveat" });
  });

  test("bos_sonuc_yaninda_gecersiz_is_varsa_sonuc_yok_denmez", async () => {
    const z = await kos(kur(), { atiflar: [atif("a1", "okunmayan söz")], aramalar: [karar("k1", '"karşılığı gelmeyen söz"')] });
    expect([z.durum, z.kalanlar]).toEqual(["kaynak_erisilemedi", null]);
  });

  test("hepsi_gecersizse_arac_hatasi", async () => {
    const d = kur();
    const g = { atiflar: [atif("a1", "gizli müvekkil sözü")], aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { gizli_alan: 1 } }] };
    const h = await topluYurut(d.ctx, g as Json).catch((x: unknown) => x);
    expect(h).toBeInstanceOf(GirdiHatasi);
    expect((h as GirdiHatasi).sorunlar).toEqual([expect.stringMatching(/^a1: atıf okunamadı/u), "k1: bilinmeyen alan: gizli_alan"]);
    expect((h as GirdiHatasi).sorunlar.join(" ")).not.toMatch(/müvekkil/u); // yanlış alanın adı yazar, girdinin sözü yazmaz
    expect(d.bekci.giden).toEqual([]);
  });

  test("ipucu_en_kotu_is", async () => {
    const d = kur({ kararlar: kararlari(1, "kira") });
    expect((await kos(d, { atiflar: [atif("a1", "TBK m. 344")], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m345" }] })).agent_action_hint).toBe("auto_proceed");
    d.bekci.yanit("bedesten/ara", arama([kararKunyesi(KARAR)], 1, ["kaynaklar_celisiyor"]));
    expect((await kos(d, { atiflar: [atif("a1", "TBK m. 344")], aramalar: [karar("k1", '"kira"')] })).agent_action_hint).toBe("require_human_review");
    // Doğrulamanın kendi ipucu, uyarı adı düşmeden de ihtiyat ister.
    expect((await kos(kur(), { atiflar: [atif("a1", "6098 sayılı Türk Ceza Kanunu m. 344")] })).agent_action_hint).toBe("proceed_with_caveat");
  });

  test("aylik_esikte_hicbir_is_kosmaz", async () => {
    const d = kur();
    d.sicak.kullanilan = AYLIK_OKUMA_ESIGI + 1;
    const g = { atiflar: [atif("a1", "TBK m. 344")], aramalar: [mevzuat("k1", "kıdem tazminatı")], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344" }] };
    const z = await kos(d, g);
    expect([d.bekci.giden.length, d.arsiv.istekler.length]).toEqual([0, 0]);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sonuclar: [], kalanlar: g });
    expect(z.dokum!.satirlar[0]).toBe("Toplu iş koşmadı: aylık arşiv okuma payı doldu; araçları tek tek kullanın.");
  });

  test("gunluk_satiri_yalniz_sayi", async () => {
    const d = kur({ kararlar: kararlari(2, "kira") });
    await kos(d, { atiflar: [atif("a1", "TBK m. 344"), atif("a2", "gizli söz")], aramalar: [karar("k1", '"kira"')] });
    const satirlar = gunluk.filter((s) => s.includes('"toplu"')).map((s) => JSON.parse(s));
    expect(satirlar).toEqual([{ olay: "toplu", is: 3, tam: 2, yarim: 0, yapilamayan: 0, gecersiz: 1, istek: 3, karar: 1, satir: 100_000, sure_ms: 0 }]);
    expect(gunluk.join(" ")).not.toMatch(/kira|gizli|TBK|344/u);
  });
});

describe("süre", () => {
  /** Çağrıyı başlatır, saati `ms` ilerletir ve yanıtı verir; yanıt gelmediyse test düşer. */
  async function sureyle(d: Duzen, g: Json, ms: number): Promise<Zarf> {
    let biten: Zarf | undefined;
    const soz = topluYurut(d.ctx, g).then((z) => (biten = z));
    await durul();
    await d.saat.ilerle(ms);
    await durul();
    if (biten === undefined) throw new Error("yanıt gelmedi");
    denetle(await soz, g);
    return biten;
  }

  // İşin bitişi ile çağrının yarışı aynı ana kurulsaydı yarış önce biter, bulunan hükümler de atılırdı.
  test("sure_bitince_eldeki_durur", async () => {
    const d = kur();
    d.bekci.yanit("bedesten/mevzuat_metni", (istek) => (JSON.stringify(istek.govde).includes("K4857") ? new Promise(() => undefined) : belge(maddeMetni(TBK.maddeler))));
    const g = { atiflar: [atif("a1", "TBK m. 344"), atif("a2", "İş Kanunu m. 17")], aramalar: [karar("k1", '"kira"')], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344" }] };
    const z = await sureyle(d, g, ISLER_BITIS_MS + YARIS_PAYI_MS);
    expect(satiri(z, "a1")).toMatchObject({ kosu: "tam", dogrulama: { var: true } });
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 3 });
    expect(z.dokum!.satirlar.filter((s) => s.includes("YAPILAMADI (süre bitti)"))).toHaveLength(3);
    expect(z.kalanlar).toEqual({ ...g, atiflar: [g.atiflar[1]] });
  });

  // Kendi süresi olmayan bir adım asılı kalırsa işi yalnız çağrının yarışı bırakır (KV okuması 1 sn'yle sınırlıdır, burada özet hesabı asılıdır).
  test("asili_kalan_is_birakilir", async () => {
    const d = kur({ kararlar: [KARAR] });
    vi.spyOn(crypto.subtle, "digest").mockImplementation(() => new Promise(() => undefined));
    const g = { belgeler: [{ ad: "b1", kimlik: kararKunyesi(KARAR).kimlik }] };
    const z = await sureyle(d, g, ISLER_BITIS_MS + YARIS_PAYI_MS);
    expect(dokumu(z)).toContain("b1: YAPILAMADI (süre bitti)");
    expect(d.saat.now - BAS).toBeLessThanOrEqual(ISLER_BITIS_MS + YARIS_PAYI_MS);
    expect(d.saat.kurulu).toBe(0);
  });

  test("gec_gelen_hata_yutulur", async () => {
    const d = kur({ kararlar: [KARAR] });
    let reddet = (_: Error): void => undefined;
    const asili = new Promise<never>((_, red) => (reddet = red));
    vi.spyOn(crypto.subtle, "digest").mockImplementation(() => asili);
    await sureyle(d, { belgeler: [{ ad: "b1", kimlik: kararKunyesi(KARAR).kimlik }] }, ISLER_BITIS_MS + YARIS_PAYI_MS);
    reddet(new Error("geç gelen"));
    await durul(); // yakalanmamış ret olsaydı vitest koşuyu düşürürdü
  });

  // Arka plan işlevi verilmemiş bağlamda önbellek yazımı işin içinde beklenir; yürütücü bunu önler.
  test("arka_plansiz_baglam_kilitlenmez", async () => {
    const d = kur({ kararlar: kararlari(1, "kira") });
    d.kv.put = () => new Promise(() => undefined);
    const { arkaPlan: _, ...ctx } = d.ctx;
    const z = await Promise.race([topluYurut(ctx, { atiflar: [atif("a1", "TBK m. 344")], aramalar: [karar("k1", '"kira"')] } as Json), nefes(3_000).then(() => null)]);
    expect(z?.dokum).toMatchObject({ tam: 2 });
  });

  test("biten_cagri_zamanlayici_birakmaz", async () => {
    const d = kur({ kararlar: kararlari(1, "kira") });
    await kos(d, { atiflar: [atif("a1", "TBK m. 950", "kira")], aramalar: [karar("k1", '"kira"')], belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m344" }] });
    expect(d.saat.kurulu).toBe(0);
  });
});

// Aracın kendi içinde atladığı ya da yanıtını alamadığı ek arama, işi eksik bırakır: «koştu, sonucu boş» denirse ajan bunu «yok» okur.
describe("aracın ek aramaları", () => {
  const kvkk = (ad: string, sorgu: string) => ({ ad, arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu } });
  const KAMERA = { ...kararKunyesi(KARAR), kaynak: "kvkk", kimlik: "kvkk:2024-1", tur: "KURULKARARI", mahkeme: "Kişisel Verileri Koruma Kurulu", daire: "Sentetik konu", resmi_link: "https://kvkk.invalid/Icerik/1", tr_uri: "tr://kurul/kvkk/2024-1" };
  const G = { aramalar: [kvkk("k1", "parmak izi mesai"), kvkk("k2", "ses kaydı çağrı"), kvkk("k3", "kamera kaydı işyeri")] };
  /** Her KVKK isteği `ms` sürer; kaynakta yalnız `kamera kaydı` sözünü taşıyan bir karar vardır. */
  function yavasKvkk(ms: number): Duzen {
    const d = kur();
    d.bekci.yanit("kvkk/ara", ({ govde }) => ((d.saat.now += ms), arama((govde as Json).sorgu === "kamera kaydı" ? [KAMERA as Json] : [])));
    return d;
  }

  test("sureden_atlanan_kisa_soz_aramasi_eksiktir", async () => {
    const z = await kos(yavasKvkk(5_200), G);
    expect(z.dokum).toMatchObject({ tam: 2, yarim: 0, yapilamayan: 1 });
    expect(dokumu(z)).toContain("k3: YAPILAMADI (süre bitti). Bu konularda «yok» denemez.");
    expect(dokumu(z)).toContain("k1, k2: koştu, sonucu boş");
    expect([z.durum, z.kalanlar]).toEqual(["kaynak_erisilemedi", { aramalar: [G.aramalar[2]] }]);
    // Yeniden gönderilen iş süreyle başlar ve kararı bulur.
    const sonra = await kos(yavasKvkk(5_200), z.kalanlar);
    expect(satiri(sonra, "k3")).toMatchObject({ kosu: "tam", gosterilen: 1 });
  });

  test("biri_bulunup_oburu_atlanan_arama_yarimdir", async () => {
    const z = await kos(yavasKvkk(4_700), G);
    expect(satiri(z, "k3")).toMatchObject({ kosu: "yarim", neden: "sure", gosterilen: 1 });
    expect(satiri(z, "k3").notlar.join(" ")).toContain("(aranmadı)");
    expect(z.kalanlar).toEqual({ aramalar: [G.aramalar[2]] });
  });

  // Süre varken aranmayan söz (ek istek en çok ikidir) eksiklik değildir: yeniden göndermek aynı sonucu verir.
  test("istek_siniri_eksiklik_degil", async () => {
    const z = await kos(yavasKvkk(0), { aramalar: [kvkk("k1", "parmak izi, yüz tanıma, retina taraması")] });
    expect(z.sorgu_yorumu.notlar.join(" ")).toContain("(aranmadı)");
    expect([z.dokum!.tam, z.kalanlar]).toEqual([1, null]);
  });

  test("yanitsiz_istekle_belge_bos_denmez", async () => {
    let denenen = 0;
    for (const tr_uri of ["tr://kanun/6098/m950", "tr://kanun/9999/m1", "tr://kanun/9999"]) {
      const g = { belgeler: [{ ad: "x", tr_uri }] };
      const saglam = kur();
      expect(dokumu(await kos(saglam, g)), tr_uri).toContain("x: koştu, sonucu boş");
      for (const yanit of [hata("http_500"), hata("ayristirma"), hata("zaman_asimi")]) {
        for (let n = 0; n < saglam.bekci.giden.length; n++) {
          const d = kur();
          const asil = d.bekci.ucu;
          d.ctx.bekci = (kova) => ({ ...asil(kova), cagir: async (istek) => { const s = await asil(kova).cagir(istek); return d.bekci.giden.length === n + 1 ? yanit : s; } });
          const z = await kos(d, g);
          expect([z.durum === "sonuc_yok", dokumu(z).includes("sonucu boş")], `${tr_uri} ${n} ${JSON.stringify(yanit)}`).toEqual([false, false]);
          denenen++;
        }
      }
    }
    expect(denenen).toBeGreaterThanOrEqual(12);
  });

  // İşin kaçıncı isteği düşerse düşsün «boş» denmez.
  test("yanitsiz_istekle_bos_denmez", async () => {
    const girdiler: Json[] = [kvkk("x", "kamera saklama süresi"), mevzuat("x", "Hâkimler Sentetik Kanunu"), mevzuat("x", "karşılıksız sentetik söz"), { ad: "x", arac: "mevzuat_ara", girdi: { mevzuat_no: "9999" } }, karar("x", "karşılıksız sentetik söz"), karar("x", '"karşılıksız söz"')];
    let denenen = 0;
    for (const is of girdiler) {
      const g = { aramalar: [is] };
      const saglam = kur();
      expect((await kos(saglam, g)).dokum, JSON.stringify(is)).toMatchObject({ tam: 1 });
      for (const [yanit, neden] of [[hata("http_500"), "kaynak_engeli"], [hata("ayristirma"), "kayit_gelmedi"]] as const) {
        for (let n = 0; n < saglam.bekci.giden.length; n++) {
          const d = kur();
          const asil = d.bekci.ucu;
          d.ctx.bekci = (kova) => ({ ...asil(kova), cagir: async (istek) => { const s = await asil(kova).cagir(istek); return d.bekci.giden.length === n + 1 ? yanit : s; } });
          const z = await kos(d, g);
          expect(dokumu(z), `${JSON.stringify(is)} ${n}`).not.toContain("sonucu boş");
          expect(z.dokum, `${JSON.stringify(is)} ${n}`).toMatchObject(neden === "kaynak_engeli" ? { yapilamayan: 1 } : { yarim: 1 });
          expect(z.durum).toBe("kaynak_erisilemedi");
          denenen++;
        }
      }
    }
    expect(denenen).toBeGreaterThanOrEqual(20);
  });

  // Bekçinin kendi hatasında kaynak hiç sorulmamış olabilir: «kayıt gelmedi» denmez, iş `kalanlar`da durur. Atıf, arama ve belge aynı sözü alır.
  test("kapinin_kendi_hatasi_kayit_gelmedi_diye_yazilmaz", async () => {
    const bozuk = (ayrinti: string): Duzen => {
      const d = kur();
      const asil = d.bekci.ucu;
      d.ctx.bekci = (kova) => ({ ...asil(kova), cagir: async (istek) => (await asil(kova).cagir(istek), hata("ayristirma", ayrinti)) });
      return d;
    };
    const g = {
      atiflar: [atif("a1", "TBK m. 344")],
      aramalar: [karar("k1", '"karşılıksız söz"'), mevzuat("k2", "Hâkimler Sentetik Kanunu"), kvkk("k3", "kamera saklama süresi")],
      belgeler: [{ ad: "b1", tr_uri: "tr://kanun/6098/m1" }, { ad: "b2", kimlik: "bedesten:1" }],
    };
    for (const kod of ["bekci_katman_yuklenemedi", "bekci_ic_hata", "bekci_cevap_semasi"]) {
      const z = await kos(bozuk(kod), g);
      expect(z.dokum, kod).toMatchObject({ tam: 0, yarim: 0, yapilamayan: 6 });
      expect(z.kalanlar, kod).toEqual(g);
      expect(z, kod).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma" });
      const yapilamayan = z.dokum!.satirlar.filter((s) => s.includes("YAPILAMADI"));
      expect(yapilamayan.length, kod).toBeGreaterThan(0);
      for (const s of yapilamayan) expect(s, kod).toContain("YAPILAMADI (kapının hatası; birkaç dakika sonra yeniden gönderin)");
      expect(dokumu(z), kod).not.toMatch(/kayıt gelmedi|yanıt vermiyor/u);
    }
    // Kaynağın okunamayan yanıtı eskisi gibidir: aynı girdi aynı yanıtı alır.
    const kaynakta = await kos(bozuk("isci_semasi"), g);
    expect(dokumu(kaynakta)).toContain("canlı kaynaktan kayıt gelmedi");
    expect(dokumu(kaynakta)).not.toContain("kapının hatası");
    expect(kaynakta.kalanlar).toBeNull();
  });

  // Yedek kaynak en çok 10 sn beklenir; yanıtı gelmeden bırakılan istek de yanıtsızdır.
  test("beklenmeden_birakilan_yedek_bos_sayilmaz", async () => {
    const d = kur();
    d.bekci.yanit("mevzuat_gov/ara", () => new Promise(() => undefined));
    const g = { aramalar: [mevzuat("k1", "Hâkimler Sentetik Kanunu")] };
    let biten: Zarf | undefined;
    const soz = topluYurut(d.ctx, g as Json).then((z) => (biten = z));
    await durul();
    expect(d.bekci.izler).toContain("mevzuat_gov/ara");
    await d.saat.ilerle(10_000);
    await durul();
    expect(biten, "yanıt gelmedi").toBeDefined();
    denetle(await soz, g);
    expect(biten!.dokum).toMatchObject({ tam: 0, yapilamayan: 1 });
    expect(biten!.kalanlar).toEqual(g);
  });
});

describe("kalanlar", () => {
  test("kalanlar_aynen_yeniden_gonderilir", async () => {
    const d = kur({ kararlar: ["bir", "iki", "üç", "dört", "beş", "altı"].map((s, i) => ({ ...kararlari(i + 1, "")[i]!, konular: [`konu ${s}`] })) });
    let g: Json = { atiflar: YEDI.map((k, i) => atif(`a${i + 1}`, `${k.no} sayılı Kanun m. ${k.maddeler[0]}`)), aramalar: ["bir", "iki", "üç", "dört", "beş", "altı"].map((s, i) => karar(`k${i + 1}`, `"konu ${s}"`)) };
    const tamlar: string[] = [];
    let cagri = 0;
    while (g !== null) {
      expect(++cagri).toBeLessThanOrEqual(3);
      const z = await kos(d, g);
      tamlar.push(...satirlari(z).filter((s) => s.kosu === "tam").map((s) => s.ad));
      g = z.kalanlar;
    }
    expect(cagri).toBe(3);
    expect([...tamlar].sort()).toEqual([...YEDI.map((_, i) => `a${i + 1}`), ..."123456".split("").map((n) => `k${n}`)].sort()); // her iş bir kez
  });
});

describe("açılamayan belge yalnız kendi satırında (tur 36)", () => {
  const rg = [{ ad: "g1", tr_uri: "tr://rg/2026-12-28/0" }, { ad: "g2", tr_uri: "tr://rg/2026-12-28/3" }];
  const SOZ = "GEÇERSİZ (Resmî Gazete toplu açılmaz; mevzuat_getir ile tek tek okuyun)";

  test("yanındaki geçerli iş koşar", async () => {
    const z = await kos(kur(), { belgeler: [...rg, { ad: "m", tr_uri: "tr://kanun/6098/m344" }] });
    expect(dokumu(z)).toContain(`g1, g2: ${SOZ}`);
    expect(z.belgeler).toHaveLength(1);
  });

  test("yalnız Resmî Gazete belgeleri yazılsa da çağrı düşmez", async () => {
    const d = kur();
    const z = await kos(d, { belgeler: rg });
    expect(z.dokum).toMatchObject({ istenen: 2, gecersiz: 2 });
    expect(dokumu(z)).toContain(SOZ);
    expect(d.bekci.giden).toHaveLength(0);
    expect(z.durum).not.toBe("sonuc_yok");
  });
});

describe("yalnız Resmî Gazete belgesinin durumu (inceleme M2)", () => {
  test("kaynak bozuk demez, yapılacak işi söyler", async () => {
    const z = await kos(kur(), { belgeler: [{ ad: "g1", tr_uri: "tr://rg/2026-12-28/0" }] });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(z.sorgu_yorumu.notlar.join(" ")).toContain("mevzuat_getir(tr_uri) ile tek tek okuyun");
  });
});
