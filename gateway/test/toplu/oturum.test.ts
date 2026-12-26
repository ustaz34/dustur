// Kayıtlı aracın kullanıcıya döndüğü. Oturumda aynı anda tek toplu iş koşar (tasarım §11): işaret `topluSorguKaydet`in kapanışındadır: her MCP oturumu kendi Durable Object'inde aracı bir kez kaydeder. Burada her `kaydet` bir oturumdur.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../src/araclar/baglam";
import { mevzuatAraclariniKaydet } from "../../src/araclar/mevzuat";
import { topluSorguKaydet } from "../../src/araclar/toplu-sorgu";
import { Zarf } from "../../src/zarf";
import { arama, arsivSahtesi, belge, denetle, durul, duzen, hata, kanunKunyesi, maddeMetni, satirlari, type Duzen, type Karar } from "./duzen";

vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({ ...(await asil<object>()), arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a) }));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({ ...(await asil<object>()), arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a) }));

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

type Cagir = (arac: string, girdi: unknown) => Promise<CallToolResult>;
/** Yeni oturum: araçlar kendi sunucusuna kaydedilir. */
function oturum(ctx: AracBaglami): Cagir {
  const araclar = new Map<string, (girdi: unknown) => Promise<CallToolResult>>();
  const server = { registerTool: (ad: string, _: unknown, islev: (girdi: unknown) => Promise<CallToolResult>) => void araclar.set(ad, islev) } as unknown as McpServer;
  topluSorguKaydet(server, ctx);
  mevzuatAraclariniKaydet(server, ctx);
  return (arac, girdi) => araclar.get(arac)!(girdi);
}
const zarfi = (s: CallToolResult): Zarf => Zarf.parse(s.structuredContent);

const TBK = { no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["344", "345"] };
const GIRDI = { atiflar: [{ ad: "a1", atif: "TBK m. 344", konu: "kira" }], aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"kira"' } }] };

/** Kanunun metni `birak` çağrılana kadar gelmez: toplu iş o süre boyunca koşar. */
function yavas(): { d: Duzen; birak: () => void } {
  const d = duzen({ kanunlar: [TBK] });
  let birak = (): void => undefined;
  const bekleyen = new Promise<void>((coz) => (birak = coz));
  d.bekci.yanit("bedesten/mevzuat_metni", async () => {
    await bekleyen;
    return belge(maddeMetni(TBK.maddeler));
  });
  return { d, birak };
}

describe("oturumda tek toplu iş", () => {
  test("ikinci_toplu_is_hemen_doner", async () => {
    const { d, birak } = yavas();
    const cagir = oturum(d.ctx);
    const ilk = cagir("toplu_sorgu", GIRDI);
    await durul();
    const once = d.bekci.giden.length;
    const ikinci = zarfi(await cagir("toplu_sorgu", GIRDI));
    expect(ikinci).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri", sonuclar: [], kalanlar: GIRDI, uyari: ["toplu_eksik"], agent_action_hint: "proceed_with_caveat" });
    expect(ikinci.dokum).toMatchObject({ istenen: 2, yapilamayan: 2 });
    expect(ikinci.dokum!.satirlar[0]).toBe("Toplu iş koşmadı: bu oturumda başka bir toplu iş sürüyor; bitince aynen gönderin.");
    expect(d.bekci.giden.length).toBe(once);
    birak();
    expect(zarfi(await ilk).dokum).toMatchObject({ tam: 2 }); // ikinci çağrı ilkini bozmaz
    expect(zarfi(await cagir("toplu_sorgu", GIRDI)).dokum).toMatchObject({ tam: 2 }); // işaret indi
  });

  test("mesgulken_bozuk_girdi_yine_arac_hatasi", async () => {
    const { d, birak } = yavas();
    const cagir = oturum(d.ctx);
    const ilk = cagir("toplu_sorgu", GIRDI);
    await durul();
    expect((await cagir("toplu_sorgu", {})).isError).toBe(true);
    expect(zarfi(await cagir("toplu_sorgu", GIRDI)).sebep).toBe("hiz_siniri"); // bozuk çağrı süren işin işaretini indirmez
    birak();
    await ilk;
  });

  test("baska_oturum_engellenmez", async () => {
    const { d, birak } = yavas();
    const [bir, iki] = [oturum(d.ctx), oturum(duzen({ kanunlar: [TBK] }).ctx)];
    const ilk = bir("toplu_sorgu", GIRDI);
    await durul();
    expect(zarfi(await iki("toplu_sorgu", GIRDI)).dokum).toMatchObject({ tam: 2 });
    birak();
    await ilk;
  });

  test("hata_sonrasi_isaret_iner", async () => {
    const d = duzen({ kanunlar: [TBK] });
    const cagir = oturum(d.ctx);
    const gecersiz = await cagir("toplu_sorgu", { atiflar: [{ ad: "a1", atif: "okunmayan söz" }] }); // işlerin hepsi geçersiz: koşarken fırlatır
    expect([gecersiz.isError, JSON.stringify(gecersiz.content)]).toEqual([true, expect.stringContaining("Geçersiz girdi: a1: atıf okunamadı")]);
    expect(zarfi(await cagir("toplu_sorgu", GIRDI)).dokum).toMatchObject({ tam: 2 });
    d.saat.simdi = () => {
      throw new Error("beklenmeyen");
    };
    expect((await cagir("toplu_sorgu", GIRDI)).isError).toBe(true);
    d.saat.simdi = () => d.saat.now;
    expect(zarfi(await cagir("toplu_sorgu", GIRDI)).dokum).toMatchObject({ tam: 2 });
  });

  test("tekli_arac_engellenmez", async () => {
    const { d, birak } = yavas();
    d.bekci.yanit("bedesten/mevzuat_ara", arama([kanunKunyesi(TBK)]));
    const cagir = oturum(d.ctx);
    const ilk = cagir("toplu_sorgu", GIRDI);
    await durul();
    expect(zarfi(await cagir("mevzuat_ara", { ifade: "Türk Borçlar Kanunu" })).durum).toBe("sonuc_var");
    birak();
    await ilk;
  });
});

// Sözleşme, bitmeyen işi `kalanlar`da taşımayan yanıtı reddeder. Yürütücü onu yazmasaydı kullanıcı hangi işin eksik kaldığını değil «Beklenmeyen hata» görürdü.
describe("bitmeyen iş iç hata diye dönmez", () => {
  const KARARLAR: Karar[] = [1, 2].map((i) => ({ daire: "3. Hukuk Dairesi", esas: `2019/${i}`, karar: `2020/${i}`, konular: ["kira"] }));
  /** Kararları Yargıtay'dan gelir, Anayasa Mahkemesi yanıt vermez: iş yarımdır. */
  const yarim = { ad: "k1", arac: "karar_ara", girdi: { metin: '"kira"', mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } };
  const gecersiz = { ad: "a9", atif: "okunmayan söz" };
  /** Karar numarası tutmuyor; numaranın sahibi arşive sorulamazsa hüküm yarım kalır. */
  const uyusmayan = { ad: "a1", atif: "Yargıtay 3. HD, 2019/1 E., 2020/99 K.", konu: "kira" };
  const donen = async (d: Duzen, girdi: object): Promise<Zarf> => {
    const s = await oturum(d.ctx)("toplu_sorgu", girdi);
    expect(s.isError ?? false, JSON.stringify(s.content)).toBe(false);
    denetle(zarfi(s), girdi);
    return zarfi(s);
  };
  const kaynagiDusen = (): Duzen => {
    const d = duzen({ kararlar: KARARLAR });
    d.bekci.yanit("aym/ara", hata("http_500"));
    return d;
  };

  test("yalniz_yarim_is", async () => {
    const z = await donen(kaynagiDusen(), { aramalar: [yarim] });
    expect(z.dokum).toMatchObject({ istenen: 1, tam: 0, yarim: 1, yapilamayan: 0, gecersiz: 0 });
    expect(z.kalanlar).toEqual({ aramalar: [yarim] }); // bulduğu kayıtlar yanıtta dursa da iş girdideki hâliyle yeniden istenir
    expect(satirlari(z).map((i) => [i.ad, i.kosu, i.neden, i.gosterilen])).toEqual([["k1", "yarim", "kaynak_engeli", 2]]);
  });

  test("yalniz_arsivi_atlanan_is", async () => {
    // Kaynağın kararı var ama arşive bakılamadı: arama tamdır, atıfın hükmü yarımdır (numara başka bir kararın olabilir).
    const dusen = duzen({ kararlar: KARARLAR });
    dusen.arsiv.sahipSorulunca = () => Promise.reject(new Error("sahte"));
    const atif = await donen(dusen, { atiflar: [uyusmayan] });
    expect([atif.dokum!.yarim, atif.kalanlar, satirlari(atif)[0]!.neden]).toEqual([1, { atiflar: [uyusmayan] }, "kaynak_engeli"]);

    const atlayan = (kararlar: Karar[]): Duzen => {
      const d = duzen({ kararlar });
      d.arsiv.kararKolu = async () => ({ ogeler: [], uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"], notlar: [], basarisiz: null });
      return d;
    };
    const arama = { ad: "k1", arac: "karar_ara", girdi: { metin: '"kira"' } };
    const kayitli = await donen(atlayan(KARARLAR), { aramalar: [arama] });
    expect([kayitli.dokum!.tam, kayitli.kalanlar, kayitli.uyari]).toEqual([1, null, ["arsiv_kolu_atlandi/okuma_kotasi"]]);
    const bos = await donen(atlayan([]), { aramalar: [arama] });
    expect([bos.dokum!.yapilamayan, bos.kalanlar, bos.sonuclar]).toEqual([1, { aramalar: [arama] }, []]);
  });

  test("yarim_is_gecersizle_karisik", async () => {
    const z = await donen(kaynagiDusen(), { atiflar: [gecersiz], aramalar: [yarim], belgeler: [{ ad: "b9", kimlik: "bilinmeyen:1" }] });
    expect(z.dokum).toMatchObject({ istenen: 3, tam: 0, yarim: 1, yapilamayan: 0, gecersiz: 2 });
    expect(z.kalanlar).toEqual({ aramalar: [yarim] }); // geçersiz iş aynen yeniden gönderilse yine düşerdi
  });
});
