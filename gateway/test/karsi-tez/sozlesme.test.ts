// Karşı görüş sözleşmesi (Aşama 3 / alt proje 2, Görev 0): `karsi_tez_tara` girdisi ve açıklaması, bölüm kuralı, `karar_getir`in `dayanak_durumu` bağlantısı. Düz Node, ağ yok; metinler sentetiktir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { KARAR_GETIR_TANIMI, kararGetirZarfi } from "../../src/araclar/karar";
import { KARSI_TEZ_BOLUMLERI, KARSI_TEZ_TARA_TANIMI, KarsiTezGirdisi, karsiTezTaraAraci } from "../../src/araclar/karsi-tez";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { dayanakEkleri, type DayanakEki } from "../../src/dayanak/durum";
import { girdiDogrula, GirdiHatasi, type FederasyonBaglami, type FederasyonManifestleri } from "../../src/federasyon";
import { sha256Hex } from "../../src/ozet";
import { BOLUM_DURUMLARI, KarsiTezSonucu, type Belge, type CagriSonucu, type DayanakDurumu, type Sonuc } from "../../src/tipler";
import { SUNUCU_YONERGESI } from "../../src/yonerge";
import { BelgeGorunumu } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { YASAK_SOZLER, yasakSozBul } from "../yardimci/yasak-sozler";

vi.mock("../../src/dayanak/durum", () => ({ dayanakEkleri: vi.fn() }));

type Json = any;
const ornekSonuc = (): Json =>
  JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "contract", "fixtures", "zarf", "gecerli_karsi_tez.json"), "utf-8")).sonuclar[0];

/** Girdinin reddedildiği ileti (ajanın göreceği metin); kabul edilirse test düşer. */
function redMetni(girdi: unknown): string {
  try {
    girdiDogrula(KarsiTezGirdisi, girdi);
  } catch (hata) {
    if (hata instanceof GirdiHatasi) return hata.message;
    throw hata;
  }
  throw new Error(`kabul edildi: ${JSON.stringify(girdi)}`);
}
const MADDE = { kanun_no: "6098", madde: "352" };

describe("karsi_tez_tara: girdi", () => {
  test("gecerli_girdiler_ve_varsayilan_boyut", () => {
    expect(girdiDogrula(KarsiTezGirdisi, { konu: "tahliye taahhüdü" })).toEqual({ konu: "tahliye taahhüdü", boyut: 3 });
    const dolu = { konu: "tahliye taahhüdü", maddeler: [MADDE, { kanun_no: "2004", madde: "ek 4" }, { kanun_no: "5237", madde: "53/Ç" }], daire: "3. Hukuk Dairesi", yil_bas: 2020, yil_bit: 2020, bolumler: ["kararlar", "doktrin"], boyut: 5 };
    expect(girdiDogrula(KarsiTezGirdisi, dolu)).toEqual(dolu);
    expect(girdiDogrula(KarsiTezGirdisi, { maddeler: [MADDE] })).toEqual({ maddeler: [MADDE], boyut: 3 });
  });

  test("konu_ya_da_madde_zorunlu", () => {
    const ileti = redMetni({});
    expect(ileti).toContain("konu");
    expect(ileti).toContain("maddeler");
    redMetni({ konu: "   " });
    redMetni({ maddeler: [] });
  });

  test("madde_yoksa_hata_ne_yazilacagini_soyler", async () => {
    for (const maddeler of [[{ kanun_no: "6098" }], [{ kanun_no: "6098", madde: "" }], [{ kanun_no: "6098", madde: null }]]) {
      const ileti = redMetni({ maddeler });
      expect(ileti).toContain("madde numarası");
      expect(ileti).toContain('madde: "352"');
      expect(ileti).not.toMatch(/invalid|expected|required|received|string/i);
    }
    // Ajanın gördüğü araç sonucu da budur; fıkra yazılmış maddede ise biçim söylenir.
    const sonuc = await karsiTezTaraAraci({ maddeler: [{ kanun_no: "6098" }] }, {} as FederasyonBaglami);
    expect(sonuc.isError).toBe(true);
    expect(JSON.stringify(sonuc.content)).toContain("madde numarası");
    // Son ikisi kalıptan geçer, `maddeNoCoz` reddeder.
    for (const madde of ["352/1", "madde 352", "0"]) expect(redMetni({ maddeler: [{ kanun_no: "6098", madde }] }), madde).toContain("biçiminde olmalı");
  });

  test("yil_araligi_ters_ise_reddedilir", () => {
    expect(redMetni({ konu: "kira", yil_bas: 2021, yil_bit: 2020 })).toContain("yil_bas");
    for (const yil of [1899, 2101, 2020.5]) redMetni({ konu: "kira", yil_bas: yil });
  });

  test("boyut_6_reddedilir", () => {
    expect(redMetni({ konu: "kira", boyut: 6 })).toContain("boyut");
    redMetni({ konu: "kira", boyut: 0 });
  });

  test("dorduncu_madde_reddedilir", () => {
    expect(redMetni({ maddeler: [MADDE, MADDE, MADDE, MADDE] })).toContain("maddeler");
  });

  test("konu_251_karakter_reddedilir", () => {
    expect(redMetni({ konu: "k".repeat(251) })).toContain("250");
    expect(KarsiTezGirdisi.safeParse({ konu: "k".repeat(250) }).success).toBe(true);
  });

  test("bos_daire_reddedilir", () => {
    for (const daire of ["", " "]) expect(redMetni({ konu: "kira", daire })).toContain("daire");
  });

  test("bilinmeyen_alan_reddedilir", () => {
    expect(redMetni({ konu: "kira", iddia: "x" })).toContain("bilinmeyen alan: iddia");
    redMetni({ maddeler: [{ ...MADDE, fikra: 1 }] });
  });

  test("bolumler_bos_tekrarli_ya_da_bilinmeyen_olamaz", () => {
    for (const bolumler of [[], ["kararlar", "kararlar"], ["canli"]]) expect(redMetni({ konu: "kira", bolumler }), JSON.stringify(bolumler)).toContain("bolumler");
  });
});

describe("karsi_tez_tara: çıktı tipi", () => {
  test("bolum_nedensiz_yapilamadi_olamaz", () => {
    expect(KarsiTezSonucu.safeParse(ornekSonuc()).success).toBe(true);
    for (const ad of ["sonuc_gruplari", "ust_kararlar", "dagilim", "istisnalar", "canli", "doktrin"]) {
      const sonuc = (bolum: unknown): boolean => KarsiTezSonucu.safeParse({ ...ornekSonuc(), [ad]: bolum }).success;
      expect(sonuc({ durum: "yapilamadi", neden: null, veri: null }), ad).toBe(false);
      expect(sonuc({ durum: "yapilamadi", neden: "  ", veri: null }), ad).toBe(false);
      // Verisi olmayan bölüm `tamam` ya da `kismi` olamaz; ters yön serbesttir (`bos` bölüm okunan sayısını taşıyabilir).
      const { veri } = ornekSonuc()[ad];
      for (const durum of BOLUM_DURUMLARI) {
        const verili = durum === "tamam" || durum === "kismi";
        expect(sonuc({ durum, neden: "neden yazılı", veri: null }), `${ad} ${durum}`).toBe(!verili);
        expect(sonuc({ durum, neden: "neden yazılı" }), `${ad} ${durum}`).toBe(!verili);
        if (veri !== null) expect(sonuc({ durum, neden: "neden yazılı", veri }), `${ad} ${durum}`).toBe(true);
      }
    }
    for (const durum of BOLUM_DURUMLARI) {
      const nedensiz = KarsiTezSonucu.safeParse({ ...ornekSonuc(), sonuc_gruplari: { ...ornekSonuc().sonuc_gruplari, durum, neden: null } }).success;
      expect(nedensiz, durum).toBe(durum === "tamam" || durum === "kismi");
    }
  });

  test("okunan_paydadir_ve_ilk_derece_ayri_sayilir", () => {
    // `okunan` metni okunan bütün kararlar: gruplananlar + sonucu okunamayanlar + üst kararlar. İlk derece bunun dışındadır.
    const { gruplar, okunan, okunamayan, ilk_derece } = ornekSonuc().sonuc_gruplari.veri;
    const ust = ornekSonuc().ust_kararlar.veri.kararlar.length;
    expect(ust).toBeGreaterThan(0);
    expect(gruplar.reduce((t: number, g: Json) => t + g.karar_sayisi, 0) + okunamayan + ust).toBe(okunan);
    expect(KARSI_TEZ_TARA_TANIMI.description).toContain("okunan: sayılan kararlar, gösterilmeyenler hariç");
    expect(KARSI_TEZ_TARA_TANIMI.description).toContain("genel kurul; okunan'a dahil");
    expect(ilk_derece).toBeGreaterThan(0);
    const [d] = ornekSonuc().dagilim.veri;
    expect(Object.values<number>(d.tur_toplamlari).reduce((a, b) => a + b, 0)).toBe(d.payda);
    expect(d.tur_toplamlari.okunamadi).toBe(d.okunamayan);
    const sayacsiz = ornekSonuc();
    delete sayacsiz.sonuc_gruplari.veri.ilk_derece;
    expect(KarsiTezSonucu.parse(sayacsiz).sonuc_gruplari.veri!.ilk_derece).toBe(0);
  });

  test("eski_belge_gorunumu_gecerli_kalir", () => {
    const eski = { kunye: null, mime: "text/plain", metin: "metin", token_tahmini: 1, devam_imleci: null, rol: "ana" };
    expect(BelgeGorunumu.parse(eski)).toEqual(eski); // yeni alanlar çıktıya da eklenmez
    expect(BelgeGorunumu.parse({ ...eski, dayanak_durumu: null, karar_dagilimi: null })).toEqual({ ...eski, dayanak_durumu: null, karar_dagilimi: null });
    expect(BelgeGorunumu.safeParse({ ...eski, dayanak_durumu: {} }).success).toBe(false);
  });
});

describe("karsi_tez_tara: açıklama", () => {
  test("aciklama_siniri_ve_yasak_sozler", () => {
    const { description, sema } = KARSI_TEZ_TARA_TANIMI;
    expect(description.length).toBeLessThanOrEqual(2_048);
    // Kritik üç kural ilk 500 karakterdedir (sonrası istemcide kesilebilir).
    for (const soz of ["2–5 sözcüklü konu", "SÖYLEMEZ", "zorunludur"]) expect(description.slice(0, 500)).toContain(soz);
    for (const soz of ["paydasıyla", "yokluk kanıtı değildir", "Konu aramasında gruplara yalnız konusu mahkemenin kendi gerekçesinde geçen kararlar girer (konu_alintisi), gösterilmeyenleri neden sayar; ilgisiz karar kalabilir: dayanak göstermeden önce metni okuyun."]) expect(description).toContain(soz);
    // İstenebilen bölüm adları çıktı bölümlerinden farklıdır: açıklama ikisini ayrı yazar.
    expect(description).toContain("Yanıtın bölümleri: ");
    expect(description).toContain(`bolumler ile isteyin (${KARSI_TEZ_BOLUMLERI.join(", ")})`);
    expect(description).toContain("ilk_derece");
    expect(sema.shape.konu.description).toContain("makaleler yalnız konu ile aranır");
  });

  test("sabit_metinlerde_yasak_soz_yok", async () => {
    // İç içe alanların (maddeler[].madde) açıklaması da ajana gider: yayımlanan şemanın her düzeyi gezilir.
    const aciklamalar = (dugum: unknown): string[] =>
      typeof dugum !== "object" || dugum === null ? [] : Object.entries(dugum).flatMap(([k, v]) => (k === "description" && typeof v === "string" ? [v] : aciklamalar(v)));
    const alanlar = aciklamalar(z.toJSONSchema(KarsiTezGirdisi, { io: "input", unrepresentable: "any" }));
    expect(alanlar.some((a) => a.startsWith("Madde numarası"))).toBe(true);
    const metinler = [KARSI_TEZ_TARA_TANIMI.description, ...alanlar, KARAR_GETIR_TANIMI.description, SUNUCU_YONERGESI, redMetni({ maddeler: [{ kanun_no: "6098" }] }), redMetni({ maddeler: [{ kanun_no: "6098", madde: "0" }] })];
    for (const metin of metinler) expect(yasakSozBul(metin), metin.slice(0, 60)).toEqual([]);
  });

  test("yasak_sozler_yakalanir", () => {
    expect(yasakSozBul("Kararlar ÇELİŞİYOR; karar maddeye dayanıyor. Madde değişmedi. Mahkemeler genelde haklı buluyor.")).toEqual(["çelişiyor", "dayanıyor", "değişmedi", "genelde haklı buluyor"]);
    expect(yasakSozBul("Mahkemeler genelde m. 352'yi haklı buluyor.")).toEqual(["genelde m. 352'yi haklı buluyor"]);
    const ornekler = ["kararlar çelişkili", "karar buna dayanır", "madde değişmemiş", "genellikle haklı bulunuyor", "karşı karar yok", "karşı karar bulunmadı", "bozma eğilimi var", "sonuç kesindir", "kesinlikle bozulur", "her zaman bozulur"];
    for (const ornek of ornekler) expect(yasakSozBul(ornek), ornek).toHaveLength(1);
    // Her kalıbın en az bir örneği vardır.
    for (const kalip of YASAK_SOZLER) expect(ornekler.some((o) => o.match(kalip) !== null), String(kalip)).toBe(true);
    const temiz = "Genelde böyledir. Bunu buluyor. kaynaklar_celisiyor; kesin hüküm; dayanak maddesi; değişiklik yok demek değildir; karar kesinleşti";
    expect(yasakSozBul(temiz)).toEqual([]);
  });
});

// --- karar_getir bağlantısı ---------------------------------------------------------------------------------------------------

const KARAR = ["T.C. YARGITAY", "DAVA", "Davacı kiralananın tahliyesini istemiştir.", "GEREKÇE", "Dosya incelendi, TBK m. 352 uygulandı.", "SONUÇ", "Hükmün ONANMASINA karar verildi."].join("\n\n");
const KUNYE = {
  tip: "karar", kaynak: "yargitay", kimlik: "yargitay:U1", tur: "YARGITAY", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/2", karar_tarihi: "2025-06-03",
  resmi_link: "https://ornek.invalid/U1", tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [], validity_signal: null, bayatlik: null, consensus_signal: null,
} as Sonuc;
const DURUM: DayanakDurumu = {
  maddeler: [{ kanun_no: "6098", madde: "352", tr_uri: "tr://kanun/6098/m352", durum: "karardan_sonra_degisti", degisiklikler: [{ tarih: "2026-01-15", tur: "degisik", kapsam: "parca", metin: "(Değişik ikinci fıkra: 15/1/2026-9999/1 md.)", kanun_no: "9999", kaynak: "metin" }], neden: null }],
  toplam_madde: 1,
  kesildi: false,
  aciklama: "Sentetik örnek.",
};
/** Hatasız ama boş D1: karar arşivde bulunmaz ve canlıdan gelir; arşiv hatası uyarısı ipucunu etkilemez. */
const BOS_D1 = (() => {
  const ifade = { bind: () => ifade, all: async () => ({ results: [], success: true, meta: { rows_read: 0, rows_written: 0 } }), first: async () => null, run: async () => ({ results: [], success: true, meta: { rows_read: 0, rows_written: 0 } }), raw: async () => [] };
  return { prepare: () => ifade, batch: async (l: unknown[]) => l.map(() => ({ results: [], success: true, meta: { rows_read: 0, rows_written: 0 } })) };
})();
const ARSIV = { env: new Proxy({}, { get: () => BOS_D1 }), saat: () => new Date(0) } as unknown as ArsivBaglami;
const DEGISIKLIK_YOK_DEGIL = "değişiklik yok demek değildir";

async function kararGetir(girdi: Record<string, unknown>, arsiv: ArsivBaglami | null = ARSIV) {
  const belge: Belge = { kunye: KUNYE, mime: "text/plain", metin: KARAR, ham_sha256: await sha256Hex(new TextEncoder().encode(KARAR)), ham_b64: null, uyarilar: [] };
  const ctx = {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => ({}), put: async () => ({}) } },
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    bekci: () => ({ cagir: async () => ({ tamam: true, veri: belge }) as CagriSonucu, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
    arsiv,
  } as unknown as FederasyonBaglami;
  return kararGetirZarfi(ctx, { kimlik: "yargitay:U1", depth: "full", ...girdi });
}

describe("karar_getir: dayanak_durumu", () => {
  const ek = vi.mocked(dayanakEkleri);
  beforeEach(() => {
    ek.mockReset();
    ek.mockResolvedValue([{ dayanak_durumu: DURUM, uyarilar: ["underlying_norm_amended"], notlar: ["sentetik not"] }] satisfies DayanakEki[]);
  });

  test("ilk_sayfada_alan_uyari_ve_not_zarfa_gecer", async () => {
    const z = await kararGetir({});
    expect(ek.mock.calls.map(([, kararlar]) => kararlar)).toEqual([[{ metin: KARAR, karar_tarihi: "2025-06-03" }]]); // tam metin ve karar tarihi
    expect(z.belgeler[0]!.dayanak_durumu).toEqual(DURUM);
    expect(z.uyari).toContain("underlying_norm_amended");
    expect(z.sorgu_yorumu.notlar).toContain("sentetik not");
    expect(z.sorgu_yorumu.notlar.join()).not.toContain("denetlenemedi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // İpucunu değiştiren yalnız dayanak uyarısıdır.
    ek.mockResolvedValue([{ dayanak_durumu: DURUM, uyarilar: [], notlar: [] }]);
    expect((await kararGetir({})).agent_action_hint).toBe("auto_proceed");
  });

  test("iskelet_gorunumunde_de_tam_metin_gider", async () => {
    const z = await kararGetir({ depth: undefined });
    expect(z.belgeler[0]!.metin).not.toBe(KARAR); // varsayılan görünüm kısadır
    expect(ek.mock.calls[0]![1]).toEqual([{ metin: KARAR, karar_tarihi: "2025-06-03" }]);
  });

  test("devam_sayfasinda_hesaplanmaz_ve_alan_yoktur", async () => {
    const ilk = await kararGetir({ max_tokens: 10 });
    const imlec = ilk.belgeler[0]!.devam_imleci;
    expect(imlec).not.toBeNull();
    ek.mockClear();
    const devam = await kararGetir({ max_tokens: 10, devam_imleci: imlec });
    expect(ek).not.toHaveBeenCalled();
    expect(devam.belgeler[0]).not.toHaveProperty("dayanak_durumu");
    expect(devam.uyari).not.toContain("underlying_norm_amended");
    expect(devam.sorgu_yorumu.notlar.join()).not.toContain("denetlenemedi");
  });

  test("arsiv_kapaliysa_alan_null_dur", async () => {
    const z = await kararGetir({}, null);
    expect(ek).not.toHaveBeenCalled();
    expect(z.belgeler[0]!.dayanak_durumu).toBeNull();
    // Null alan sessiz kalmaz; ama tek başına ipucunu düşürmez.
    const notu = z.sorgu_yorumu.notlar.filter((n) => n.includes("dayanak maddeleri denetlenemedi"));
    expect(notu).toHaveLength(1);
    expect(notu[0]).toContain("arşiv kapalı");
    expect(notu[0]).toContain(DEGISIKLIK_YOK_DEGIL);
    expect(yasakSozBul(notu[0]!)).toEqual([]);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test("bakilamayan_dayanak_not_alir_ipucu_dusmez", async () => {
    ek.mockResolvedValue([{ dayanak_durumu: null, uyarilar: [], notlar: ["sentetik neden"] }]);
    const z = await kararGetir({});
    expect(z.belgeler[0]!.dayanak_durumu).toBeNull();
    expect(z.sorgu_yorumu.notlar).toContain("sentetik neden");
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("dayanak maddeleri denetlenemedi") && n.includes(DEGISIKLIK_YOK_DEGIL))).toHaveLength(1);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test("aciklama_null_alani_anlatir", () => {
    expect(KARAR_GETIR_TANIMI.description).toContain(DEGISIKLIK_YOK_DEGIL);
    expect(KARAR_GETIR_TANIMI.description.length).toBeLessThanOrEqual(2_048);
  });
});
