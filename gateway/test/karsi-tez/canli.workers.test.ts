// `karsi_tez_tara`nın canlı kolu (tur 8, Görev 7): src/karsi-tez/canli.ts. Bekçi sahtedir, kaynağa istek çıkmaz (global `fetch` casusu güvencedir). Metinler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { aramaDonemleri, canliAra, canliMetin, IstekSayaci } from "../../src/karsi-tez/canli";
import { GERCEK_SAAT, type Saat } from "../../src/saat";
import { AramaSonucu, type CagriSonucu, type Kunye } from "../../src/tipler";
import aktifJson from "../manifestler/aktif.json";
import { karar } from "../arsiv/sicak-ortak";

const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli
const TAHLIYE = { ifadeler: ["tahliye taahhüdü"] };

let beklenmeyen: string[];
let gunlukler: string[];
beforeEach(() => {
  beklenmeyen = [];
  gunlukler = [];
  for (const yontem of ["log", "error", "warn", "info"] as const) vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void gunlukler.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    beklenmeyen.push(new URL(girdi instanceof Request ? girdi.url : String(girdi)).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(beklenmeyen).toEqual([]);
});

const canliKunye = (id: string, ozel: Record<string, unknown> = {}): Kunye =>
  karar({ kaynak: "bedesten", kimlik: `bedesten:${id}`, tur: "YARGITAYKARARI", resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`, ...ozel });
const arama = (ogeler: Kunye[], toplam = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: AramaSonucu.parse({ ogeler, toplam, uyarilar }) });
const alan = (i: CagriIstegi, ad: string): unknown => (i.govde as Record<string, unknown>)[ad];
const belge = (metin: string): CagriSonucu => ({ tamam: true, veri: { kunye: null, mime: "text/html", metin, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] } });

function kur(yanit: (i: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>, ek: { gun?: string; an?: string; saat?: Saat; durum?: Partial<BekciDurumu> | (() => Promise<BekciDurumu>); manifestler?: FederasyonBaglami["manifestler"] } = {}) {
  const istekler: CagriIstegi[] = [];
  const an = Date.parse(ek.an ?? `${ek.gun ?? "2026-12-19"}T09:00:00.000Z`);
  const ctx: FederasyonBaglami = {
    env,
    manifestler: ek.manifestler ?? aktifJson,
    bekci: () => ({
      cagir: async (istek) => {
        istekler.push(istek);
        return yanit(istek);
      },
      durum: typeof ek.durum === "function" ? ek.durum : async () => ({ devre: "kapali", son_kanarya: {}, ...ek.durum }) as BekciDurumu,
    }),
    saat: ek.saat ?? { simdi: () => an, bekle: () => new Promise<void>(() => undefined) },
    arsiv: null,
  };
  return { ctx, istekler, sayac: new IstekSayaci() };
}

describe("aramaDonemleri", () => {
  const { ctx } = kur(() => arama([])); // bugün 19 Aralık 2026
  type Istenen = { tarih_bas?: string; tarih_bit?: string; daire?: string; mahkeme?: "yargitay" | "danistay" };
  const donem = (g: Istenen, arsivSonu: string | null | undefined) => {
    const { arsiv, yeni } = aramaDonemleri(ctx, { ...TAHLIYE, ...g }, arsivSonu);
    const yaz = (i: typeof yeni | null) => i && [i.tarih_bas, i.tarih_bit, i.mahkeme];
    return [yaz(arsiv), yaz(yeni)];
  };
  const bekler = (g: Istenen, arsivSonu: string | null | undefined): boolean => aramaDonemleri(ctx, { ...TAHLIYE, ...g }, arsivSonu).yeniBekler;

  test("tarihsiz_soruda_arsivin_donemi_ve_son_alti_ay", () => {
    // Mahkeme sorulmadıysa iki dönemde de Yargıtay ve Danıştay birlikte aranır.
    expect(donem({}, "2021-11-02")).toEqual([[undefined, "2021-11-02", undefined], [undefined, undefined, undefined]]);
    expect(donem({ mahkeme: "danistay" }, "2026-03-11")).toEqual([[undefined, "2026-03-11", "danistay"], [undefined, undefined, "danistay"]]);
    expect(donem({}, null)).toEqual([null, [undefined, undefined, undefined]]); // arşivde o mahkemenin kararı yok
  });

  test("donemlerin_ortak_gunu_yoktur", () => {
    // Arşiv son altı aya (19 Haziran'dan bu yana) yetiştiyse o günler yalnız yeni aramada kalır.
    for (const son of ["2026-06-19", "2026-12-01", "2026-12-19"]) expect(donem({}, son)[0], son).toEqual([undefined, "2026-06-18", undefined]);
    expect(donem({}, "2026-06-18")[0]).toEqual([undefined, "2026-06-18", undefined]);
    expect(donem({}, "2026-06-17")[0]).toEqual([undefined, "2026-06-17", undefined]);
    // Tarih verildiyse ikisi istenen pencerenin bütünüdür: arşivin son gününün ertesi yeni dönemin başıdır.
    expect(donem({ tarih_bas: "2019-01-01" }, "2021-12-31")).toEqual([["2019-01-01", "2021-12-31", undefined], ["2022-01-01", undefined, undefined]]);
    expect(donem({ tarih_bas: "2019-01-01", tarih_bit: "2024-12-31" }, "2021-11-02")).toEqual([["2019-01-01", "2021-11-02", undefined], ["2021-11-03", "2024-12-31", undefined]]);
    expect(donem({ tarih_bit: "2024-12-31" }, "2021-11-02")).toEqual([[undefined, "2021-11-02", undefined], ["2021-11-03", "2024-12-31", undefined]]);
    expect(donem({ tarih_bas: "2021-11-02", tarih_bit: "2021-11-03" }, "2021-11-02")).toEqual([["2021-11-02", "2021-11-02", undefined], ["2021-11-03", "2021-11-03", undefined]]);
  });

  test("tek_doneme_dusen_pencere_tek_aramadir", () => {
    for (const g of [
      { tarih_bas: "2015-01-01", tarih_bit: "2019-12-31" }, // bütünü arşivde
      { tarih_bit: "2021-11-02" }, // son günü arşivin son günü
      { tarih_bas: "2021-11-03" }, // bütünü arşivden yeni
      { tarih_bas: "2030-01-01", tarih_bit: "2031-12-31" }, // henüz gelmedi
    ]) expect(donem(g, "2021-11-02"), JSON.stringify(g)).toEqual([null, [g.tarih_bas, g.tarih_bit, undefined]]);
    // Bitişi bugünden ileride olan pencere bugün biter: arşiv bugüne yetiştiyse tek arama.
    expect(donem({ tarih_bas: "2026-01-01", tarih_bit: "2026-12-31" }, "2026-12-19")[0]).toBeNull();
  });

  test("yil_verilen_soruda_tek_arama_jeton_bekler", () => {
    const [ESKI, YENI] = [{ tarih_bas: "2015-01-01", tarih_bit: "2019-12-31" }, { tarih_bas: "2024-01-01" }];
    // Başka arama yoktur: beklemezse yanıt boş döner. Arşivden yeni yıllar da öyledir: dönemi Yargıtay arşivi belirler, Danıştay'ınki daha yenidir.
    for (const g of [ESKI, { tarih_bit: "2021-11-02" }, YENI, { tarih_bas: "2022-01-01", tarih_bit: "2023-12-31" }])
      for (const son of ["2021-11-02", null, undefined]) if (donem(g, son)[0] === null) expect(bekler(g, son), JSON.stringify([g, son])).toBe(true);
    expect(donem(YENI, "2021-11-02")[0]).toBeNull();
    // İki arama varsa jetonu arşivinki bekler; son altı ay hiç beklemez.
    expect(donem({ tarih_bas: "2015-01-01" }, "2021-11-02")[0]).not.toBeNull();
    expect(bekler({ tarih_bas: "2015-01-01" }, "2021-11-02")).toBe(false);
    for (const son of ["2021-11-02", null, undefined]) expect(bekler({}, son), String(son)).toBe(false);
    expect(donem(ESKI, undefined)).toEqual([null, ["2015-01-01", "2019-12-31", undefined]]);
  });
});

describe("canliAra", () => {
  test("varsayilan_son_alti_ay_tek_istek", async () => {
    const { ctx, istekler, sayac } = kur(() => arama([canliKunye("11")], 85));
    const r = await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
    expect(istekler.map((i) => [i.kaynak, i.islem, i.govde])).toEqual([
      ["bedesten", "ara", { turler: ["YARGITAYKARARI", "KYB", "DANISTAYKARAR"], phrase: "+tahliye +taahhüdü", tarih_bas: "2026-06-19", tarih_bit: "2026-12-19", sayfa: 1, boyut: 100 }],
    ]);
    expect(r).toMatchObject({ toplam: 85, tarih_bas: "2026-06-19", tarih_bit: "2026-12-19", basarisiz: null });
    expect(r.kunyeler).toHaveLength(1);
    expect(r.kunyeler[0]).toMatchObject({ kimlik: "bedesten:11", kaynak_kolu: "canli", resmi_link_turu: "belge", resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/11" });
    expect(sayac.harcanan).toBe(1);

    const aySonu = kur(() => arama([canliKunye("11")]), { gun: "2026-08-31" });
    expect((await canliAra(aySonu.ctx, aySonu.sayac, TAHLIYE, 6_000, 1_000)).tarih_bas).toBe("2026-02-28"); // 31 Şubat yoktur

    const yilbasi = kur(() => arama([canliKunye("11")]), { an: "2026-12-31T21:30:00.000Z" }); // İstanbul'da 1 Ocak 00.30
    expect(await canliAra(yilbasi.ctx, yilbasi.sayac, TAHLIYE, 6_000, 1_000)).toMatchObject({ tarih_bas: "2026-07-01", tarih_bit: "2027-01-01" });
  });

  test("yil_verilirse_pencere_odur", async () => {
    const pencere = async (g: { tarih_bas?: string; tarih_bit?: string }) => {
      const { ctx, istekler, sayac } = kur(() => arama([canliKunye("11")]));
      const r = await canliAra(ctx, sayac, { ...TAHLIYE, ...g }, 6_000, 1_000);
      return { giden: istekler.map((i) => [alan(i, "tarih_bas"), alan(i, "tarih_bit")]), donen: [r.tarih_bas, r.tarih_bit], basarisiz: r.basarisiz };
    };
    expect(await pencere({ tarih_bas: "2019-01-01", tarih_bit: "2021-12-31" })).toEqual({ giden: [["2019-01-01", "2021-12-31"]], donen: ["2019-01-01", "2021-12-31"], basarisiz: null });
    expect(await pencere({ tarih_bas: "2024-01-01" })).toEqual({ giden: [["2024-01-01", "2026-12-19"]], donen: ["2024-01-01", "2026-12-19"], basarisiz: null });
    // Yalnız bitiş: alt sınırı adaptör koyar, dönen pencere onu söyler.
    expect(await pencere({ tarih_bit: "2021-11-02" })).toEqual({ giden: [[undefined, "2021-11-02"]], donen: ["1900-01-01", "2021-11-02"], basarisiz: null });
    // Yıl sonu bugünden ilerideyse pencere bugün biter; bütünüyle ilerideyse istek harcanmaz.
    expect(await pencere({ tarih_bas: "2025-01-01", tarih_bit: "2026-12-31" })).toMatchObject({ donen: ["2025-01-01", "2026-12-19"] });
    expect(await pencere({ tarih_bas: "2030-01-01", tarih_bit: "2031-12-31" })).toEqual({ giden: [], donen: ["2030-01-01", "2031-12-31"], basarisiz: "tarih_gelecekte" });
    // İkinci aramada olabilir (Karar 1): istenen yıllar arşivin son tarihinden sonradır.
    expect(await pencere({ tarih_bas: "2024-01-01", tarih_bit: "2021-11-02" })).toEqual({ giden: [], donen: ["2024-01-01", "2021-11-02"], basarisiz: "tarih_araligi_bos" });
  });

  test("daire_tam_adiyla_ve_yalniz_kendi_turunde_aranir", async () => {
    const giden = async (g: { daire?: string; mahkeme?: "yargitay" | "danistay" }) => {
      const { ctx, istekler, sayac } = kur(() => arama([canliKunye("11")]));
      await canliAra(ctx, sayac, { ...TAHLIYE, ...g }, 6_000, 1_000);
      return [alan(istekler[0]!, "turler"), alan(istekler[0]!, "birim_adi")];
    };
    expect(await giden({ daire: "6. Daire" })).toEqual([["DANISTAYKARAR"], "6. Daire"]);
    expect(await giden({ daire: "HGK" })).toEqual([["YARGITAYKARARI", "KYB"], "Hukuk Genel Kurulu"]);
    // Tanınmayan ad ilk derece ve istinafı açmaz: canlı kol yalnız Yargıtay ve Danıştay'dır (Karar 6).
    expect(await giden({ daire: "Ankara 3. Asliye Hukuk Mahkemesi" })).toEqual([["YARGITAYKARARI", "KYB", "DANISTAYKARAR"], "Ankara 3. Asliye Hukuk Mahkemesi"]);
    // Karar 1: daire verilmediyse ikinci arama yalnız Yargıtay türündedir.
    expect(await giden({ mahkeme: "yargitay" })).toEqual([["YARGITAYKARARI", "KYB"], undefined]);
    expect(await giden({ mahkeme: "danistay" })).toEqual([["DANISTAYKARAR"], undefined]);
  });

  test("canlida_yalniz_ilk_ifade_aranir", async () => {
    const { ctx, istekler, sayac } = kur(() => arama([canliKunye("11")]));
    await canliAra(ctx, sayac, { ifadeler: ['"Türk Borçlar Kanunu" 352', '"Türk Borçlar Kanunu" 353'] }, 6_000, 1_000);
    expect(istekler.map((i) => alan(i, "phrase"))).toEqual(['+"Türk Borçlar Kanunu" +352']);
  });

  test("baslama_siniri_bekciye_gider", async () => {
    const { ctx, istekler, sayac } = kur((i) => (i.islem === "ara" ? arama([canliKunye("11")]) : belge("Sentetik karar metni.")));
    await canliAra(ctx, sayac, TAHLIYE, 9_000, 3_000);
    await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 4_500);
    expect(istekler.map((i) => [i.islem, i.baslama_siniri_ms])).toEqual([["ara", 3_000], ["getir", 4_500]]);
  });

  test("ikinci_arama_yolu_kullanilmaz", async () => {
    // `karar_ara` iki sözcüklü konuda önce tam ifadeyi, sonuç azsa sözcükleri ayrıca arar; burada kaynağa tek `ara` düşer.
    const { ctx, istekler, sayac } = kur(() => arama([canliKunye("11"), canliKunye("12"), canliKunye("13")]));
    await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
    expect(istekler.filter((i) => i.islem === "ara")).toHaveLength(1);
    expect(sayac.harcanan).toBe(1);
  });

  test("bekci_bekletirse_sure_asilmaz", async () => {
    const beklet = (): Promise<CagriSonucu> => new Promise((coz) => setTimeout(() => coz(arama([])), 45_000));
    const { ctx, istekler, sayac } = kur(beklet, { saat: GERCEK_SAAT });
    const once = Date.now();
    expect(await canliAra(ctx, sayac, TAHLIYE, 100, 1_000)).toMatchObject({ basarisiz: "zaman_asimi", toplam: null, kunyeler: [] });
    expect(await canliMetin(ctx, sayac, canliKunye("11"), 100, 1_000)).toEqual({ aday: null, basarisiz: "zaman_asimi", notlar: [] });
    expect(Date.now() - once).toBeLessThan(5_000);
    expect(istekler).toHaveLength(2);
    expect(sayac.harcanan).toBe(2); // yola çıkan istek geri alınamaz, harcanmış sayılır

    // Süre kalmadıysa istek hiç çıkmaz.
    expect((await canliAra(ctx, sayac, TAHLIYE, 0, 1_000)).basarisiz).toBe("zaman_asimi");
    expect(await canliMetin(ctx, sayac, canliKunye("11"), -5, 1_000)).toMatchObject({ aday: null, basarisiz: "zaman_asimi" });
    expect(istekler).toHaveLength(2);
    expect(sayac.harcanan).toBe(2);
  });

  test("kaynak_hatasi_deger_olarak_doner", async () => {
    // Son sayı kaynağa giden istektir: bekçinin geri çevirdiği ve devre açıkken gitmeyen istek sayılmaz.
    const basarisiz = async (yanit: () => CagriSonucu | Promise<CagriSonucu>, ek: Parameters<typeof kur>[1] = {}) => {
      const { ctx, sayac } = kur(yanit, ek);
      const r = await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
      expect(r.kunyeler).toEqual([]);
      return [r.basarisiz, r.toplam, sayac.harcanan];
    };
    expect(await basarisiz(() => ({ tamam: false, sebep: "http_503" }))).toEqual(["http_503", null, 1]);
    expect(await basarisiz(() => Promise.reject(new Error("rpc")))).toEqual(["tr_isci_cevrimdisi", null, 1]);
    expect(await basarisiz(() => ({ tamam: true, veri: { bozuk: 1 } }) as unknown as CagriSonucu)).toEqual(["ayristirma", null, 1]);
    for (const kod of ["jeton_yok", "kuyruk_dolu"]) expect(await basarisiz(() => ({ tamam: false, sebep: "hiz_siniri", ayrinti: kod }))).toEqual([kod, null, 0]);
    // Bekçinin kendi hatası kaynağın çözülemeyen yanıtı değildir; aynı sebebi taşır, ayrıntısından ayrılır.
    for (const kod of ["bekci_katman_yuklenemedi", "bekci_ic_hata", "bekci_cevap_semasi"]) expect(await basarisiz(() => ({ tamam: false, sebep: "ayristirma", ayrinti: kod })), kod).toEqual(["kapi_hatasi", null, 1]);
    expect(await basarisiz(() => ({ tamam: false, sebep: "ayristirma", ayrinti: "json_degil" }))).toEqual(["ayristirma", null, 1]);
    for (const sebep of ["hiz_siniri", "insan_dogrulamasi", "baglanti_kesildi", "http_403"] as const) {
      expect(await basarisiz(() => ({ tamam: false, sebep })), sebep).toEqual([sebep, null, 0]); // açık devre yalnız onu açan sebebi döner
      expect(await basarisiz(() => ({ tamam: false, sebep, ayrinti: "HTTP 429" })), sebep).toEqual([sebep, null, 1]); // kaynağın kendi yanıtı
    }
    const kapali = structuredClone(aktifJson);
    kapali.kaynaklar.bedesten.durum = "kapali";
    expect(await basarisiz(() => arama([]), { manifestler: kapali })).toEqual(["kaynak_aktif_degil", null, 0]);
  });

  test("guvenilmez_sifir_yokluk_sayilmaz", async () => {
    const bos = async (yanit: CagriSonucu, durum: Partial<BekciDurumu> | (() => Promise<BekciDurumu>) = {}, daire?: string) => {
      const { ctx, sayac } = kur(() => yanit, { durum });
      const r = await canliAra(ctx, sayac, daire === undefined ? TAHLIYE : { ...TAHLIYE, daire }, 6_000, 1_000);
      return [r.basarisiz, r.toplam];
    };
    expect(await bos(arama([]))).toEqual([null, 0]); // gerçek sıfır
    expect(await bos(arama([], 7))).toEqual(["ayristirma", null]); // toplam var, öğe okunamadı
    expect(await bos(arama([]), { son_engel_zamani: "2026-12-19T11:59:00.000+03:00" })).toEqual(["hiz_siniri", null]);
    expect(await bos(arama([]), { son_kanarya: { bedesten: { durum: "bozuk" } } } as unknown as Partial<BekciDurumu>)).toEqual(["ayristirma_kaymasi", null]);
    expect(await bos(arama([]), () => Promise.reject(new Error("rpc")))).toEqual(["bekci_durumu_okunamadi", null]); // engel olup olmadığı bilinmiyor
    // Kaynak daireyi yalnız tam adıyla tanır: tanınmayan adın sıfırı karar olmadığını göstermez.
    expect(await bos(arama([]), {}, "Tanınmayan Kurul")).toEqual(["daire_belirsiz", null]);
    expect(await bos(arama([]), {}, "9. HD")).toEqual([null, 0]);
  });
});

describe("canliAra uyarıları", () => {
  const uyarilar = async (yanit: CagriSonucu, ek: Parameters<typeof kur>[1] = {}, ifade = "tahliye taahhüdü") => {
    const { ctx, sayac } = kur(() => yanit, ek);
    const r = await canliAra(ctx, sayac, { ifadeler: [ifade] }, 6_000, 1_000);
    return { basarisiz: r.basarisiz, kunye: r.kunyeler.length, uyarilar: r.uyarilar };
  };
  const bozuk = { son_kanarya: { bedesten: { durum: "bozuk" } } } as unknown as Partial<BekciDurumu>;

  test("kaynagin_kismi_yanit_uyarilari_tasinir", async () => {
    expect(await uyarilar(arama([canliKunye("11")], 85, ["ayristirma_kaymasi_olasi", "eksik_esas_no"]))).toEqual({ basarisiz: null, kunye: 1, uyarilar: ["ayristirma_kaymasi_olasi", "eksik_esas_no"] });
    expect(await uyarilar(arama([], 85, ["eksik_esas_no"]))).toEqual({ basarisiz: "ayristirma", kunye: 0, uyarilar: ["eksik_esas_no"] });
    expect(await uyarilar(arama([canliKunye("11")]))).toEqual({ basarisiz: null, kunye: 1, uyarilar: [] });
  });

  test("bozuk_kanarya_dolu_yanitta_uyaridir", async () => {
    expect(await uyarilar(arama([canliKunye("11")]), { durum: bozuk })).toEqual({ basarisiz: null, kunye: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(await uyarilar(arama([canliKunye("11")], 85, ["ayristirma_kaymasi_olasi"]), { durum: bozuk })).toMatchObject({ uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(await uyarilar(arama([canliKunye("11")]), { durum: () => Promise.reject(new Error("rpc")) })).toEqual({ basarisiz: null, kunye: 1, uyarilar: [] });
  });

  test("durum_takilirsa_gelen_kunyeler_kaybolmaz", async () => {
    const takili = (): Promise<BekciDurumu> => new Promise(() => undefined);
    const dolu = kur(() => arama([canliKunye("11")], 85), { saat: GERCEK_SAAT, durum: takili });
    expect(await canliAra(dolu.ctx, dolu.sayac, TAHLIYE, 150, 1_000)).toMatchObject({ basarisiz: null, toplam: 85, kunyeler: [{ kimlik: "bedesten:11" }] });
    const bos = kur(() => arama([]), { saat: GERCEK_SAAT, durum: takili });
    expect(await canliAra(bos.ctx, bos.sayac, TAHLIYE, 150, 1_000)).toMatchObject({ basarisiz: "zaman_asimi", toplam: null });
  });

  test("madde_harfi_kaynakta_ayrilamaz", async () => {
    const dolu = arama([canliKunye("11")]);
    for (const ifade of ['"Türk Borçlar Kanunu" "53/Ç"', '"Vergi Usul Kanunu" "mükerrer 20/B"', "657 4/B"]) expect((await uyarilar(dolu, {}, ifade)).uyarilar, ifade).toEqual(["madde_harfi_ayrilamaz"]);
    for (const ifade of ['"Türk Borçlar Kanunu" 53', '"İş Kanunu" "geçici 6"', "2021/6946 kira", "2021/E sayılı dosya", "12-aylık kira", "e-ticaret"]) expect((await uyarilar(dolu, {}, ifade)).uyarilar, ifade).toEqual([]);
  });
});

test("sure_zamanlayicilari_birakilir", async () => {
  const sinyaller: (AbortSignal | undefined)[] = [];
  const saat: Saat = { simdi: () => Date.parse("2026-12-19T09:00:00.000Z"), bekle: (_ms, iptal) => (sinyaller.push(iptal), new Promise<void>(() => undefined)) };
  const { ctx, sayac } = kur((i) => (i.islem === "ara" ? arama([canliKunye("11")]) : belge("Sentetik karar metni.")), { saat });
  await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
  await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000);
  expect(sinyaller).toHaveLength(4); // çağrı başına iki: bizim süremiz ve `yeniButce`
  expect(sinyaller.every((x) => x?.aborted === true)).toBe(true);
});

describe("IstekSayaci", () => {
  test("uc_istekten_sonra_sayac_kapanir", async () => {
    const { ctx, istekler, sayac } = kur((i) => (i.islem === "ara" ? arama([canliKunye("11")]) : belge("Sentetik karar metni.")));
    await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
    await canliAra(ctx, sayac, { ...TAHLIYE, tarih_bit: "2021-11-02", mahkeme: "yargitay" }, 6_000, 1_000);
    expect(await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000)).toMatchObject({ aday: { kol: "canli" }, basarisiz: null });
    expect(sayac.harcanan).toBe(3);

    expect(sayac.al()).toBe(false);
    expect(await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000)).toMatchObject({ basarisiz: "istek_payi_bitti", toplam: null, kunyeler: [] });
    expect(await canliMetin(ctx, sayac, canliKunye("12"), 6_000, 1_000)).toMatchObject({ aday: null, basarisiz: "istek_payi_bitti" });
    expect(istekler).toHaveLength(3);
    expect(sayac.harcanan).toBe(3);
  });
});

describe("canliMetin", () => {
  test("metin_maskeli_doner_ve_arsive_yazilmaz", async () => {
    const { ctx, istekler, sayac } = kur(() => belge(`Davalı T.C. kimlik no ${TCKN}. Hüküm onanmıştır.`));
    const kuyruk = vi.fn();
    const k = canliKunye("11");
    const { aday: a, ...durum } = await canliMetin({ ...ctx, env: { ...ctx.env, HAM: env.HAM, KUNYE_KV: env.KUNYE_KV, ARSIV_KUYRUK: { send: kuyruk } as unknown as NonNullable<FederasyonBaglami["env"]["ARSIV_KUYRUK"]> } }, sayac, k, 6_000, 1_000);
    expect(istekler.map((i) => [i.kaynak, i.islem, i.govde])).toEqual([["bedesten", "getir", { document_id: "11" }]]);
    expect(durum).toEqual({ basarisiz: null, notlar: [] });
    expect(a).toMatchObject({ kunye: k, kol: "canli" });
    expect(a!.metin).toContain("[TCKN]");
    expect(a!.metin).not.toContain(TCKN);
    expect(kuyruk).not.toHaveBeenCalled(); // D1'e belge satırı yazılmaz (Global Constraints)
    expect((await env.HAM.list({ prefix: "ham/" })).objects).toEqual([]);
    expect((await env.KUNYE_KV.list()).keys).toEqual([]);
  });

  test("govdesi_resim_olan_karar_aday_olmaz", async () => {
    const { ctx, sayac } = kur(() => {
      const yanit = belge("T.C. Yargıtay. Hüküm onanmıştır.");
      return yanit.tamam ? { ...yanit, veri: { ...(yanit.veri as object), uyarilar: [GOVDE_RESIM_UYARISI] } } : yanit;
    });
    expect(await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000)).toEqual({ aday: null, basarisiz: "pdf_donusturulemedi", notlar: [] });
  });

  test("kaynak_vermezse_nedeni_doner", async () => {
    const { ctx, istekler, sayac } = kur(() => ({ tamam: false, sebep: "http_404" }));
    expect(await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000)).toEqual({ aday: null, basarisiz: "http_404", notlar: [] });
    const bozuk = kur(() => ({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_katman_yuklenemedi" }));
    expect(await canliMetin(bozuk.ctx, bozuk.sayac, canliKunye("11"), 6_000, 1_000)).toEqual({ aday: null, basarisiz: "kapi_hatasi", notlar: [] });
    expect(sayac.harcanan).toBe(1);
    // Belge kimliği Bedesten'in değilse istek harcanmaz.
    expect(await canliMetin(ctx, sayac, karar({ kimlik: "korpus:yargitay:7001", kaynak: "korpus" }), 6_000, 1_000)).toMatchObject({ aday: null, basarisiz: "belge_kimligi_yok" });
    expect(istekler).toHaveLength(1);
    expect(sayac.harcanan).toBe(1);
  });
});

test("bekcinin_reddi_kaynagin_429undan_ayrilir_ve_ne_zaman_denenecegi_doner", async () => {
  for (const [ayrinti, basarisiz, not] of [
    ["jeton_yok", "jeton_yok", [expect.stringMatching(/arama ve karar okuma sınırı.*yaklaşık 45 sn sonra yeniden deneyin/)]],
    ["kuyruk_dolu", "kuyruk_dolu", [expect.stringMatching(/istek sırası.*yaklaşık 45 sn sonra yeniden deneyin/)]],
    ["http_429", "hiz_siniri", []], // kaynağın kendi sınırı
    [undefined, "hiz_siniri", []],
  ] as const) {
    const { ctx, sayac } = kur(() => ({ tamam: false, sebep: "hiz_siniri", ...(ayrinti === undefined ? {} : { ayrinti }) }));
    expect(await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000), String(ayrinti)).toMatchObject({ basarisiz, toplam: null, kunyeler: [], notlar: not });
    expect(await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000), String(ayrinti)).toEqual({ aday: null, basarisiz, notlar: not });
    expect(sayac.harcanan, String(ayrinti)).toBe(ayrinti === "http_429" ? 2 : 0); // yalnız kaynağa giden istek
  }
  // Öbür kaynak sorunlarında ve başarıda not yoktur.
  for (const y of [{ tamam: false, sebep: "http_503" } as const, arama([canliKunye("11")])]) {
    const { ctx, sayac } = kur(() => y);
    expect((await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000)).notlar).toEqual([]);
  }
});

test("gunlukte_konu_yok", async () => {
  const yanitlar: ((i: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>)[] = [
    (i) => (i.islem === "ara" ? arama([canliKunye("11")]) : belge("Gizlenecek sentetik gerekçe.")),
    () => ({ tamam: false, sebep: "http_503" }),
    () => Promise.reject(new Error("tahliye taahhüdü gerekçe")),
  ];
  for (const y of yanitlar) {
    const { ctx, sayac } = kur(y);
    await canliAra(ctx, sayac, TAHLIYE, 6_000, 1_000);
    await canliMetin(ctx, sayac, canliKunye("11"), 6_000, 1_000);
  }
  expect(gunlukler.length).toBeGreaterThan(0);
  expect(gunlukler.join("\n")).not.toMatch(/tahliye|taahhüd|gerekçe/i);
});
