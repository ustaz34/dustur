// Uyum katmanı ikinci tur, Görev 1: özet kayda `surum`, saklama ve kaynak nöbeti alanları, `uyum_kontrol` ve `sema_tara`daki bağlantıları. Düz Node, ağ ve D1 yok.
// Saklama ve nöbetin kendi mantığı `saklama.test.ts` ve `nobet.test.ts`tedir: burada iki modül izlenir, gövdeleri değil çağrılma biçimleri sınanır.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { gomuluUyumKaynagi, semaTaraZarfi, UyumKontrolGirdisi, uyumKontrolZarfi, type UyumKaynagi } from "../../src/araclar/uyum";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import { BILINEN_UYARI_ONEKLERI, BILINEN_UYARILAR, KaynakNobeti, SAKLAMA_DURUMLARI, SaklamaKaydi, UyumKuralOzeti, UyumSonucu, type UyumSaklama } from "../../src/tipler";
import { SORULAR } from "../../src/uyum/motor";
import { nobetOku, nobetYaniti } from "../../src/uyum/nobet";
import { saklamaYaniti } from "../../src/uyum/saklama";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { CAVEAT_UYARI_ONEKLERI, CAVEAT_UYARILARI, Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { DEPO_KOKU } from "./yardimci";

vi.mock("../../src/uyum/saklama", async (orijinal) => {
  const g = await orijinal<typeof import("../../src/uyum/saklama")>();
  return { ...g, katalogSaklamaSozlugu: (k: { katalog_surumu: string }) => ({ test_sozlugu: k.katalog_surumu }), saklamaYaniti: vi.fn(g.saklamaYaniti) }; // sözlüğün kendisi değil, yerine ulaştığı sınanır
});
vi.mock("../../src/uyum/nobet", async (orijinal) => {
  const g = await orijinal<typeof import("../../src/uyum/nobet")>();
  return { ...g, nobetOku: vi.fn(g.nobetOku), nobetYaniti: vi.fn(g.nobetYaniti) };
});

type Json = any;
const json = (...yol: string[]): Json => JSON.parse(readFileSync(join(DEPO_KOKU, "contract", ...yol), "utf-8"));
const zarfSemasi = json("schemas", "zarf.schema.json");
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
const tanim = (ad: string) => ajv.compile({ $ref: `${zarfSemasi.$id}#/$defs/${ad}` });
const ornek = (): Json => json("fixtures", "zarf", "gecerli_uyum_saklama.json").sonuclar[0];

const SIMDI = Date.UTC(2026, 11, 20, 9, 0, 0);
const baglam = (ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami => ({
  env: {} as FederasyonBaglami["env"],
  manifestler: aktifJson as unknown as FederasyonManifestleri,
  bekci: () => {
    throw new Error("test ağa çıkamaz");
  },
  saat: { simdi: () => SIMDI, bekle: async () => undefined },
  ...ek,
});
const KAYNAK: UyumKaynagi = gomuluUyumKaynagi();
const PAZARYERI = { sektor: "e_ticaret", kisisel_veri: true, elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true, odeme_alma: true };
const sonuc = (z: Zarf): UyumSonucu => {
  expect(ajv.compile({ $ref: zarfSemasi.$id })(JSON.parse(JSON.stringify(z)))).toBe(true);
  return z.sonuclar[0] as UyumSonucu;
};

beforeEach(() => {
  for (const f of [saklamaYaniti, nobetOku, nobetYaniti]) vi.mocked(f as () => unknown).mockClear();
});
afterEach(() => {
  for (const f of [saklamaYaniti, nobetOku, nobetYaniti]) vi.mocked(f as () => unknown).mockReset(); // vi.fn(gövde) kendi gövdesine döner
});

describe("özet kayıtta sürüm", () => {
  test("ozet_kaydi_surum_tasir", async () => {
    const s = sonuc(await uyumKontrolZarfi(baglam(), { profil: PAZARYERI }));
    const surumler = new Map(KAYNAK.katalog.kurallar.map((k) => [k.kimlik, k.surum]));
    expect(s.yukumlulukler_ozeti.length).toBeGreaterThan(5);
    for (const o of s.yukumlulukler_ozeti) expect(o.surum, o.kimlik).toBe(surumler.get(o.kimlik));
    expect(new Set(s.yukumlulukler_ozeti.map((o) => o.surum)).size).toBeGreaterThan(1); // sabit bir sayı değil
  });

  test("ozet_surumsuz_reddedilir", () => {
    const dogrula = tanim("UyumKuralOzeti");
    const { surum, ...surumsuz } = ornek().yukumlulukler_ozeti[0];
    for (const [kayit, beklenen] of [[{ ...surumsuz, surum }, true], [surumsuz, false], [{ ...surumsuz, surum: 0 }, false]] as const) {
      expect(UyumKuralOzeti.safeParse(kayit).success).toBe(beklenen);
      expect(dogrula(kayit)).toBe(beklenen);
    }
  });
});

describe("saklama ve nöbet alanları", () => {
  test("eski_uyum_yaniti_gecerli_kalir", () => {
    const eski = json("fixtures", "zarf", "gecerli_uyum.json").sonuclar[0];
    expect(eski).not.toHaveProperty("saklama");
    const cozulmus = UyumSonucu.parse(eski);
    expect(cozulmus).not.toHaveProperty("saklama");
    expect(cozulmus).not.toHaveProperty("kaynak_nobeti");
    expect(tanim("UyumSonucu")(eski)).toBe(true);
  });

  test("alanlar_sonda_durur", () => {
    expect(Object.keys(UyumSonucu.shape).slice(-2)).toEqual(["saklama", "kaynak_nobeti"]);
    expect(Object.keys(zarfSemasi.$defs.UyumSonucu.properties)).toEqual(Object.keys(UyumSonucu.shape));
    const { saklama, kaynak_nobeti, ...oteki } = ornek();
    expect(Object.keys(UyumSonucu.parse({ kaynak_nobeti, saklama, ...oteki })).slice(-2)).toEqual(["saklama", "kaynak_nobeti"]);
  });

  test("tek_sayi_yalniz_tek_sure_ve_aralikta", () => {
    const dogrula = tanim("SaklamaKaydi");
    const temel = ornek().saklama.kayitlar[1];
    const sure = { deger: 5, birim: "yil" };
    for (const durum of SAKLAMA_DURUMLARI) {
      for (const dolu of [{ en_az: sure }, { en_cok: sure }, { en_az: sure, en_cok: sure }]) {
        const beklenen = durum === "tek_sure" || durum === "aralik";
        expect(SaklamaKaydi.safeParse({ ...temel, durum, ...dolu }).success, `zod ${durum} ${JSON.stringify(dolu)}`).toBe(beklenen);
        expect(dogrula({ ...temel, durum, ...dolu }), `şema ${durum} ${JSON.stringify(dolu)}`).toBe(beklenen);
      }
      // tek süre ya da aralık bildiren kayıt sayısını da yazar; öbür durumlarda ikisi de null'dır
      const sayisiz = durum !== "tek_sure" && durum !== "aralik";
      expect(SaklamaKaydi.safeParse({ ...temel, durum }).success, durum).toBe(sayisiz);
      expect(dogrula({ ...temel, durum }), durum).toBe(sayisiz);
    }
  });

  test("guncel_nobet_tarih_ister: hiç yapılmamış denetim «güncel» gösterilemez", () => {
    const dogrula = tanim("KaynakNobeti");
    for (const [durum, son_denetim, beklenen] of [["guncel", "2026-12-01", true], ["guncel", null, false], ["guncel_degil", null, true], ["guncel_degil", "2026-12-01", true]] as const) {
      const nobet = { durum, son_denetim, degisen: [] };
      expect(KaynakNobeti.safeParse(nobet).success, `${durum} ${son_denetim}`).toBe(beklenen);
      expect(dogrula(nobet), `${durum} ${son_denetim}`).toBe(beklenen);
    }
  });

  test("uyarilar_kayitli_ama_caveat_listesinde_degil: ipucu zaten motordan gelir", () => {
    expect(BILINEN_UYARILAR).toContain("nobet_guncel_degil");
    expect(BILINEN_UYARI_ONEKLERI).toContain("kaynagi_degisti:");
    expect(CAVEAT_UYARILARI).not.toContain("nobet_guncel_degil");
    expect(CAVEAT_UYARI_ONEKLERI).not.toContain("kaynagi_degisti:");
  });
});

describe("ne_kadar_saklanir sorusu", () => {
  const SAKLAMA: UyumSaklama = ornek().saklama;

  test("soru_sorulmazsa_saklama_alani_yok", async () => {
    for (const ek of [{}, { sorular: ["veri_nerede_durabilir"] }]) {
      expect(sonuc(await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, ...ek }))).not.toHaveProperty("saklama");
    }
    expect(sonuc(await semaTaraZarfi(baglam(), { paketler: ["stripe"] }))).not.toHaveProperty("saklama");
    expect(saklamaYaniti).not.toHaveBeenCalled();
    expect(sonuc(await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, sorular: ["ne_kadar_saklanir"] }))).toHaveProperty("saklama");
  });

  test("yeni_soru_kapsam_disina_dusmez", async () => {
    expect(SORULAR.at(-1)).toBe("ne_kadar_saklanir");
    const bos: UyumKaynagi = { ...KAYNAK, katalog: { ...KAYNAK.katalog, kurallar: [] } };
    for (const k of [KAYNAK, bos]) {
      const z = await uyumKontrolZarfi(baglam(), { profil: {}, sorular: [...SORULAR], isaretci: false }, k);
      expect(sonuc(z).kapsam_disi).not.toContain("ne_kadar_saklanir");
      expect(sonuc(z).veri_yeri).not.toBeNull(); // öbür soru yine yanıtlanır
    }
  });

  test("saklama_alanlar_suzgecinden_bagimsiz_cagrilir: bütün katalog ve profil verilir, yanıt olduğu gibi yazılır", async () => {
    vi.mocked(saklamaYaniti).mockReturnValue({ saklama: SAKLAMA, insanIncelemesi: false });
    const z = await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, alanlar: ["odeme"], sorular: ["ne_kadar_saklanir"] });
    expect(saklamaYaniti).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saklamaYaniti).mock.calls[0]![0]).toEqual({ katalog: KAYNAK.katalog, sozluk: KAYNAK.saklama ?? null, profil: PAZARYERI });
    expect(sonuc(z).saklama).toEqual(SAKLAMA);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("sozluk_kaynaktan_gelir: gömülü katalogun sözlüğü de, elle verilen de olduğu gibi iletilir", async () => {
    const gomulu = { test_sozlugu: kurallarJson.katalog_surumu };
    expect(KAYNAK.saklama).toEqual(gomulu);
    const g = { profil: PAZARYERI, sorular: ["ne_kadar_saklanir"] };
    await uyumKontrolZarfi(baglam(), g);
    await uyumKontrolZarfi(baglam(), g, { ...KAYNAK, saklama: { x: 1 } as never });
    expect(vi.mocked(saklamaYaniti).mock.calls.map(([a]) => a.sozluk)).toEqual([gomulu, { x: 1 }]);
  });

  // Süre süzgeç dışındaki bir kuraldan gelebilir: o kural da izlenir ve adı geçer. Kural uydurmadır (9999 sayılı Kanun); 2026-12-01'de doğrulandı.
  describe("süzgeç dışındaki saklama kuralı", () => {
    const SAHTE = "e_ticaret.test.sahte_saklama";
    const ORNEK_KURAL = KAYNAK.katalog.kurallar.find((k) => k.kimlik === "e_ticaret.kayit.bilgi_belge_saklama")!;
    const kaynak = (ek: Record<string, unknown> = {}): UyumKaynagi => {
      const dayanak = { ...ORNEK_KURAL.dayanaklar[0]!, tr_uri: "tr://kanun/9999/m1", dogrulama_tarihi: "2026-12-01" };
      return { ...KAYNAK, katalog: { ...KAYNAK.katalog, kurallar: [...KAYNAK.katalog.kurallar, { ...ORNEK_KURAL, kimlik: SAHTE, surum: 7, dayanaklar: [dayanak], istisnalar: [], celiski_taramasi: "yapildi", celiski_notu: null, ...ek } as never] } };
    };
    /** Sahte kural kaydın süresinde ya da yalnız `kurallar` listesinde geçer. */
    const saklama = (yer: "sureler" | "kurallar"): UyumSaklama => {
      const s = structuredClone(SAKLAMA);
      s.kayitlar = [s.kayitlar[0]!];
      s.kayitlar[0]!.kurallar = yer === "kurallar" ? [SAHTE] : [];
      s.kayitlar[0]!.sureler = yer === "sureler" ? [{ ...s.kayitlar[0]!.sureler[0]!, kimlik: SAHTE }] : [];
      return s;
    };
    const sor = async (yer: "sureler" | "kurallar", alanlar: string[] | undefined, { gun = SIMDI, ek = {}, sorular = ["ne_kadar_saklanir"] }: { gun?: number; ek?: Record<string, unknown>; sorular?: string[] } = {}) => {
      vi.mocked(saklamaYaniti).mockReturnValue({ saklama: saklama(yer), insanIncelemesi: false });
      const z = await uyumKontrolZarfi(baglam({ saat: { simdi: () => gun, bekle: async () => undefined } }), { profil: PAZARYERI, ...(alanlar === undefined ? {} : { alanlar }), sorular }, kaynak(ek));
      const nobete = vi.mocked(nobetYaniti).mock.calls.at(-1)![1].filter((r) => r.kimlik === SAHTE);
      return { z, nobete: nobete.map(({ kimlik, surum }) => ({ kimlik, surum })), kapsam: z.sorgu_yorumu.notlar.find((n) => n.startsWith("katalog kapsamı"))! };
    };
    const ESKIDI = Date.UTC(2028, 0, 10);

    test.each(["sureler", "kurallar"] as const)("nobete_bayatliga_ve_nota_girer: %s", async (yer) => {
      const taze = await sor(yer, ["kvkk"]);
      expect(taze.nobete).toEqual([{ kimlik: SAHTE, surum: 7 }]);
      expect(taze.z.uyari).not.toContain(`bayat_kural:${SAHTE}`);
      expect(taze.kapsam).toContain("Dayanılan kanunlar: 6698; yükümlülük listesi için bu listede olmayan hiçbir düzenleme değerlendirilmedi.");
      expect(taze.kapsam).toContain("saklama süzgeçten bağımsızdır: bütün kurallara bakıldı; süzgeç dışından 1 kural kullanıldı (Dayanılan kanunlar: 9999).");
      const eski = await sor(yer, ["kvkk"], { gun: ESKIDI });
      expect(eski.z.uyari.filter((u) => u === `bayat_kural:${SAHTE}`)).toHaveLength(1);
    });

    test("yanitta_zaten_donen_kural_yinelenmez", async () => {
      for (const alanlar of [undefined, ["e_ticaret"]]) {
        const s = await sor("sureler", alanlar, { gun: ESKIDI });
        expect(s.nobete, String(alanlar)).toEqual([{ kimlik: SAHTE, surum: 7 }]);
        expect(s.z.uyari.filter((u) => u === `bayat_kural:${SAHTE}`), String(alanlar)).toHaveLength(1);
        expect(s.kapsam).not.toContain("süzgeç dışından");
        expect(s.kapsam.includes("saklama süzgeçten bağımsızdır: bütün kurallara bakıldı.")).toBe(alanlar !== undefined);
      }
    });

    test("veri_yeri_gerekcesi_de_olan_kural_bir_kez_verilir_ve_bayatligi_yine_yazilir", async () => {
      const s = await sor("sureler", ["ticari_ileti"], { gun: ESKIDI, ek: { veri_yeri_etkisi: "kosullu" }, sorular: ["veri_nerede_durabilir", "ne_kadar_saklanir"] });
      expect(sonuc(s.z).veri_yeri!.gerekce).toContain(SAHTE);
      expect(s.nobete).toEqual([{ kimlik: SAHTE, surum: 7 }]);
      expect(s.z.uyari).toContain(`bayat_kural:${SAHTE}`);
      expect(s.kapsam).toContain("veri_yeri süzgeçten bağımsızdır");
      expect(s.kapsam).toContain("saklama süzgeçten bağımsızdır");
    });

    test("inceleme_durumu_ve_kismi_tarama_da_soylenir; süzgeç hiçbir kuralı seçmese de not saklamayı anlatır", async () => {
      const s = await sor("sureler", ["ticari_ileti"], { ek: { durum: "kaynak_dogrulandi", celiski_taramasi: "kismi" } });
      expect(s.z.uyari).toContain("celiski_taramasi_kismi");
      expect(s.z.sorgu_yorumu.notlar.join("\n")).toContain(SAHTE);
      const yalniz = kaynak();
      vi.mocked(saklamaYaniti).mockReturnValue({ saklama: saklama("sureler"), insanIncelemesi: false });
      const z = await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, alanlar: ["kvkk"], sorular: ["ne_kadar_saklanir"] }, { ...yalniz, katalog: { ...yalniz.katalog, kurallar: yalniz.katalog.kurallar.filter((k) => k.kimlik === SAHTE) } });
      expect(z.uyari).toContain("katalog_kapsami_yok");
      expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("katalog kapsamı yok"))).toContain("süzgeç dışından 1 kural kullanıldı (Dayanılan kanunlar: 9999)");
    });
  });

  test("insan_incelemesi_ipucuna_yazilir", async () => {
    vi.mocked(saklamaYaniti).mockReturnValue({ saklama: SAKLAMA, insanIncelemesi: true });
    const z = await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, sorular: ["ne_kadar_saklanir"] });
    expect(z.agent_action_hint).toBe("require_human_review");
  });

  test("sozluk_yoksa_sessiz_kalmaz: saklama null döner, not bunun ne demek olmadığını söyler", async () => {
    vi.mocked(saklamaYaniti).mockReturnValue({ saklama: null, insanIncelemesi: false });
    const z = await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, sorular: ["ne_kadar_saklanir"] }, { ...KAYNAK, saklama: null });
    expect(sonuc(z).saklama).toBeNull();
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("saklama: süre bilgisi verilemedi; bu, saklama gerekmediği anlamına gelmez.");
    vi.mocked(saklamaYaniti).mockReturnValue({ saklama: SAKLAMA, insanIncelemesi: false });
    const dolu = await uyumKontrolZarfi(baglam(), { profil: PAZARYERI, sorular: ["ne_kadar_saklanir"] });
    expect(dolu.sorgu_yorumu.notlar.join("\n")).not.toContain("süre bilgisi verilemedi");
  });

  test("girdi_aciklamalari_kararlastirilan_metin", () => {
    expect(UyumKontrolGirdisi.shape.sorular.description).toBe("Kapalı sözlük. veri_nerede_durabilir → veri_yeri (belirlenemedi = ÇÖZÜLMEDİ). ne_kadar_saklanir → saklama: kayıt türüne göre en az ve en çok süre.");
    expect(UyumKontrolGirdisi.shape.alanlar.description).toBe("Kural alanı süzgeci. Verilmezse bütün alanlar. veri_yeri ve saklama süzgeçten bağımsız, bütün kurallar üzerinden hesaplanır.");
  });
});

describe("kaynak nöbeti bağlantısı", () => {
  const NOBET: KaynakNobeti = ornek().kaynak_nobeti;
  const CAGRILAR = [
    ["uyum_kontrol", (ctx: FederasyonBaglami) => uyumKontrolZarfi(ctx, { profil: PAZARYERI })],
    ["sema_tara", (ctx: FederasyonBaglami) => semaTaraZarfi(ctx, { paketler: ["stripe"], profil: PAZARYERI as never })],
  ] as const;

  test.each(CAGRILAR)("nobet_bir_kez_okunur_ve_yanita_yazilir: %s", async (_ad, cagir) => {
    const arsiv = { env: {} } as ArsivBaglami;
    const okuma = { durum: null, simdi: SIMDI };
    vi.mocked(nobetOku).mockResolvedValue(okuma);
    vi.mocked(nobetYaniti).mockReturnValue({ kaynak_nobeti: NOBET, uyarilar: ["nobet_guncel_degil"], notlar: ["TEST nöbet notu"] });
    const z = await cagir(baglam({ arsiv }));
    expect(vi.mocked(nobetOku).mock.calls).toEqual([[arsiv, SIMDI]]);
    expect(nobetYaniti).toHaveBeenCalledTimes(1);
    const s = sonuc(z);
    expect(s.kaynak_nobeti).toEqual(NOBET);
    expect(z.uyari.filter((u) => u === "nobet_guncel_degil")).toHaveLength(1);
    expect(z.sorgu_yorumu.notlar.filter((n) => n === "TEST nöbet notu")).toHaveLength(1);

    // nöbete yalnız yanıtta dönen kurallar verilir: tam, özet ve grup ayırt edilmeden hepsi, sürümüyle
    const [verilen, kurallar] = vi.mocked(nobetYaniti).mock.calls[0]!;
    expect(verilen).toBe(okuma);
    const donen = [...s.yukumlulukler, ...s.kosullu, ...s.yukumlulukler_ozeti, ...s.kosullu_ozeti].map((r) => [r.kimlik, r.surum] as const);
    const gruplu = [...s.kosullu_gruplari, ...s.yukumlulukler_gruplari].reduce((t, g) => t + g.sayi, 0);
    const verilenler = new Map(kurallar.map((r) => [r.kimlik, r.surum]));
    for (const [kimlik, surum] of donen) expect(verilenler.get(kimlik), kimlik).toBe(surum);
    expect(kurallar).toHaveLength(donen.length + gruplu);
  });

  test("suzgec_disi_veri_yeri_kurali_da_nobete_verilir", async () => {
    const s = sonuc(await uyumKontrolZarfi(baglam(), { profil: { kisisel_veri: true, yurt_disi_aktarim: true }, alanlar: ["ticari_ileti"], sorular: ["veri_nerede_durabilir"] }));
    const disarida = [...s.veri_yeri!.gerekce_kurallari, ...s.veri_yeri!.gerekce_ozeti].map((r) => r.kimlik);
    expect(disarida.length).toBeGreaterThan(0);
    expect(vi.mocked(nobetYaniti).mock.calls[0]![1].map((r) => r.kimlik)).toEqual(expect.arrayContaining(disarida));
  });

  test.each(CAGRILAR)("arsiv_yoksa_okumaya_null_gider_ve_yanit_doner: %s", async (_ad, cagir) => {
    const z = await cagir(baglam());
    expect(vi.mocked(nobetOku).mock.calls).toEqual([[null, SIMDI]]);
    expect(z.durum).toBe("sonuc_var");
  });
});
