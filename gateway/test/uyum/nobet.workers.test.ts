// Kaynak nöbetinin gece turu ve D1 satırı (uyum katmanı ikinci tur, Görev 6), Workers çalışma zamanında (Miniflare). D1 gerçek yerel sürümdür; bekçi ve saat sahtedir.
// Hiçbir test ağa çıkmaz. Kanun metinleri uydurmadır; gerçek katalogla koşan testler metni katalogdaki alıntılardan kurar.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { semaTaraZarfi, uyumKontrolZarfi } from "../../src/araclar/uyum";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { Env } from "../../src/env";
import type { BekciUcu, FederasyonBaglami } from "../../src/federasyon";
import type { Saat } from "../../src/saat";
import { Belge, MevzuatKunye, type CagriSonucu, type UyumSonucu } from "../../src/tipler";
import {
  dayanilanKanunlar,
  kaynakNobeti,
  NOBET_ADI,
  NOBET_ESKI_GUN,
  NOBET_ISTEK_AZAMI,
  NOBET_ISTEK_SURE_AZAMI_MS,
  NOBET_KUNYE_ARALIK_GUN,
  NOBET_OKUMA_MS,
  NOBET_SURE_AZAMI_MS,
  nobetOku,
  type NobetDikisi,
  type NobetDurumu,
} from "../../src/uyum/nobet";
import type { Katalog, Kural } from "../../src/uyum/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import aktifJson from "../manifestler/aktif.json";
import { DB, sahteBaglam, temizle } from "../arsiv/sicak-ortak";

const GERCEK = kurallarJson as unknown as Katalog;
const GERCEK_KANUNLAR = [...dayanilanKanunlar(GERCEK).keys()];
const AKTIF = aktifJson as unknown as NonNullable<NobetDikisi["manifestler"]>;
/** 2027-01-20 03:30 İstanbul: gece işinin saati. */
const GECE = Date.parse("2027-01-20T00:30:00.000Z");
const GUN = 86_400_000;

// --- sahteler ----------------------------------------------------------------------------------------------------------------------

/** Elle ilerleyen saat: bekleyenler, saat onların anına gelince çözülür. */
class SahteSaat implements Saat {
  #bekleyenler: { an: number; coz: () => void }[] = [];
  constructor(public an: number) {}
  simdi = (): number => this.an;
  bekle = (ms: number, iptal?: AbortSignal): Promise<void> =>
    new Promise((coz) => {
      this.#bekleyenler.push({ an: this.an + ms, coz });
      iptal?.addEventListener("abort", () => coz(), { once: true });
    });
  ilerlet(ms: number): void {
    this.an += ms;
    for (const b of this.#bekleyenler) if (b.an <= this.an) b.coz();
    this.#bekleyenler = this.#bekleyenler.filter((b) => b.an > this.an);
  }
}

type Cagri = { islem: string; govde: Record<string, unknown> };
type Yanitlayici = (c: Cagri) => CagriSonucu | Promise<CagriSonucu>;

const kunye = (no: string, ek: Partial<Record<keyof MevzuatKunye, unknown>> = {}): MevzuatKunye =>
  MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:id${no}`,
    mevzuat_no: no,
    ad: "UYDURMA KANUN",
    tur: "KANUN",
    tertip: "5",
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/id${no}`,
    ...ek,
  });
const kunyeler = (...liste: MevzuatKunye[]): CagriSonucu => ({ tamam: true, veri: { ogeler: liste, toplam: liste.length, uyarilar: [] } });
const metinYaniti = (metin: string): CagriSonucu => ({ tamam: true, veri: Belge.parse({ mime: "text/html", metin, ham_sha256: "0".repeat(64) }) });
const hata = (sebep: string, ayrinti?: string): CagriSonucu => ({ tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) }) as CagriSonucu;

/** Her kanunu veren kaynak; `metinler`: kanun numarası → metin. Belirli bir işlem `ozel` ile bozulur. */
class SahteKaynak {
  readonly cagrilar: Cagri[] = [];
  ozel: (c: Cagri) => CagriSonucu | Promise<CagriSonucu> | undefined = () => undefined;
  constructor(readonly metinler: Record<string, string>) {}
  #yanit: Yanitlayici = ({ islem, govde }) => {
    if (islem === "mevzuat_ara") return kunyeler(kunye(govde.mevzuat_no as string));
    const metin = this.metinler[(govde.mevzuat_id as string).replace(/^\D+/, "")];
    return metin === undefined ? hata("http_404") : metinYaniti(metin);
  };
  ucu = (): BekciUcu => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      expect(istek.kaynak).toBe("bedesten");
      const c = { islem: istek.islem, govde: istek.govde as Record<string, unknown> };
      this.cagrilar.push(c);
      return (await this.ozel(c)) ?? this.#yanit(c);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali" }) as BekciDurumu,
  });
  /** Yapılan çağrılar: `ara 9901`, `metin id9901`. */
  sira = (): string[] => this.cagrilar.map((c) => (c.islem === "mevzuat_ara" ? `ara ${c.govde.mevzuat_no}` : `metin ${c.govde.mevzuat_id}`));
}

const kural = (kimlik: string, tr_uri: string, alinti: string, surum = 1): Kural => ({ kimlik, surum, durum: "ajan_incelemeli", dayanaklar: [{ tr_uri, alinti }] }) as unknown as Kural;
/** Hiç okunmamış kanunun satırdaki kaydı. */
const KAYITSIZ = { mevzuat_id: null, kunye_gunu: null, son_okuma: null, bicim: null, maddeler: {} };
/** İşaretteki madde; önceki izi yazılmaz, yalnız var olduğu denetlenir. */
const isaretli = (neden: string) => ({ neden, onceki_iz: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown });
const kanun = (no: string, ek = ""): string => `UYDURMA ${no}\nMADDE 1- (1) ${no} sayılı düzende kayıt beş yıl saklanır.${ek}\nMADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`;
const kuralAdi = (no: string): string => `deneme.k${no}`;
/** Her biri tek maddeye dayanan `n` kanun: 9901, 9902 … */
const NOLAR = (n: number): string[] => Array.from({ length: n }, (_, i) => String(9901 + i));
const denemeKatalogu = (n: number, surum = 1): Katalog => ({ katalog_surumu: "0123456789ab", kurallar: NOLAR(n).map((no) => kural(kuralAdi(no), `tr://kanun/${no}/m1`, `${no} sayılı düzende kayıt beş yıl saklanır`, surum)) });
const denemeKaynagi = (n: number): SahteKaynak => new SahteKaynak(Object.fromEntries(NOLAR(n).map((no) => [no, kanun(no)])));

/** Gerçek kataloğun dayandığı kanunlar, alıntıları maddelerinde duran uydurma metinlerle. */
const gercekKaynak = (): SahteKaynak =>
  new SahteKaynak(
    Object.fromEntries(
      [...dayanilanKanunlar(GERCEK)].map(([no, maddeler]) => [
        no,
        [`UYDURMA ${no}`, ...maddeler.map((m) => `MADDE ${m.madde}- (1) Giriş cümlesi.\n${m.alintilar.map((a) => `Fıkra: ${a.alinti.replace(/\s+/g, " ")} sonu.`).join("\n")}`), "MADDE 999- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n"),
      ]),
    ),
  );

const satir = async (): Promise<NobetDurumu | null> => {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(NOBET_ADI).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as NobetDurumu);
};
const satirYaz = (deger: unknown): Promise<unknown> =>
  DB.prepare("INSERT OR REPLACE INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, 'x')")
    .bind(NOBET_ADI, typeof deger === "string" ? deger : JSON.stringify(deger))
    .run();
const kota = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_yazilan_satir'").first<{ kullanilan: number }>())?.kullanilan ?? 0;

const tur = (kaynak: SahteKaynak, katalog: Katalog, an: number | SahteSaat = GECE, ortam: Env = env as unknown as Env) =>
  kaynakNobeti(ortam, { bekci: kaynak.ucu, manifestler: AKTIF, saat: typeof an === "number" ? new SahteSaat(an) : an, katalog });

let gunluk: string[] = [];
beforeEach(async () => {
  await temizle();
  gunluk = [];
  for (const yol of ["log", "error"] as const) vi.spyOn(console, yol).mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const olaylar = (): Record<string, unknown>[] => gunluk.map((s) => JSON.parse(s) as Record<string, unknown>);

// --- gece turu ---------------------------------------------------------------------------------------------------------------------

describe("gece turu", () => {
  test("ilk_turda_kunye_ve_metin_yirmi_istek", async () => {
    const kaynak = gercekKaynak();
    expect(await tur(kaynak, GERCEK)).toBe("okundu");
    expect(kaynak.sira()).toEqual(GERCEK_KANUNLAR.flatMap((no) => [`ara ${no}`, `metin id${no}`]));
    expect(kaynak.cagrilar).toHaveLength(20); // gecenin istek sınırı: on birinci kanun ertesi geceye kalır
    expect(kaynak.cagrilar[0]!.govde).toEqual({ mevzuat_no: "193", turler: ["KANUN"], boyut: 5 });
    const s = (await satir())!;
    expect(Object.keys(s.kanunlar)).toEqual(GERCEK_KANUNLAR);
    for (const no of GERCEK_KANUNLAR) expect(s.kanunlar[no]).toMatchObject({ mevzuat_id: `id${no}`, son_okuma: "2027-01-20" });
    expect(Object.values(s.kanunlar).flatMap((k) => Object.keys(k.maddeler))).toHaveLength(67);
    expect(s.degisenler).toEqual({}); // 277 alıntının hepsi maddesinde bulundu
    expect(olaylar()).toEqual([expect.objectContaining({ olay: "kaynak_nobeti", okunan: 10, dusen: 0, kalan: 0, istek: 20, isaretlenen: 0 })]);
  });

  test("yedi_gunden_yeni_kanun_istenmez", async () => {
    const katalog = denemeKatalogu(3);
    await tur(denemeKaynagi(3), katalog);
    const altinciGun = denemeKaynagi(3);
    expect(await tur(altinciGun, katalog, GECE + 6 * GUN)).toBe("guncel");
    expect(altinciGun.cagrilar).toEqual([]);
    // yedinci gece, cron birkaç saniye erken koşsa da okunur; künye yeniden aranmaz
    const yedinciGun = denemeKaynagi(3);
    expect(await tur(yedinciGun, katalog, GECE + 7 * GUN - 5_000)).toBe("okundu");
    expect(yedinciGun.sira()).toEqual(["metin id9901", "metin id9902", "metin id9903"]);
  });

  test("degisen_madde_isaretlenir_ve_isaret_kalir", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const degisen = new SahteKaynak({ "9901": kanun("9901", " Kayıt yurt içinde tutulur."), "9902": kanun("9902").replace("beş yıl", "on yıl") });
    await tur(degisen, katalog, GECE + 7 * GUN);
    const isaretler = {
      "deneme.k9901": { kural_surumu: 1, maddeler: { "9901 m.1": isaretli("metin_degisti") }, ilk_gorulme: "2027-01-27" },
      "deneme.k9902": { kural_surumu: 1, maddeler: { "9902 m.1": isaretli("alinti_yok") }, ilk_gorulme: "2027-01-27" },
    };
    expect((await satir())!.degisenler).toEqual(isaretler);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, isaretlenen: 2 });
    // sonraki hafta metin aynı: iz yeni metnindir ama kural düzeltilmedi, işaret ve ilk görülme günü durur
    await tur(degisen, katalog, GECE + 14 * GUN);
    expect((await satir())!.degisenler).toEqual(isaretler);
  });

  test("surumu_artan_kuralin_isareti_sonraki_yazimda_silinir", async () => {
    await satirYaz({
      surum: 1,
      kanunlar: { "9901": { mevzuat_id: "id9901", son_okuma: "2027-01-10", maddeler: {} } },
      degisenler: Object.fromEntries([1, 2, 3].map((v) => [`deneme.k990${v}`, v]).concat([["deneme.kaldirilan", 1]]).map(([k, v]) => [k, { kural_surumu: v, maddeler: { "9901 m.1": { neden: "metin_degisti", onceki_iz: null } }, ilk_gorulme: "2027-01-10" }])),
    });
    await tur(denemeKaynagi(3), denemeKatalogu(3, 2));
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9902", "deneme.k9903"]); // sürümü geri alınan kural (3 → 2) işaretli kalır
  });

  test("yeni_surumlu_kural_yeniden_isaretlenirse_gun_ve_maddeler_yenilenir", async () => {
    await satirYaz({
      surum: 1,
      kanunlar: { "9901": { mevzuat_id: "id9901", son_okuma: "2027-01-10", maddeler: { "1": { iz: "0".repeat(32), notlar: [], dipnot: 0 } } } },
      degisenler: { "deneme.k9901": { kural_surumu: 1, maddeler: { "9901 m.7": { neden: "alinti_yok", onceki_iz: null } }, ilk_gorulme: "2027-01-03" } },
    });
    await tur(denemeKaynagi(1), denemeKatalogu(1, 2));
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": { kural_surumu: 2, maddeler: { "9901 m.1": { neden: "metin_degisti", onceki_iz: "0".repeat(32) } }, ilk_gorulme: "2027-01-20" } });
  });

  test("bir_kuralin_birden_cok_maddesi_tek_isarette_toplanir", async () => {
    const iki: Katalog = {
      katalog_surumu: "0123456789ab",
      kurallar: [
        {
          ...kural("deneme.iki", "tr://kanun/9901/m1", "9901 sayılı düzende kayıt beş yıl saklanır"),
          istisnalar: [{ ozet: "x", dayanak: { tr_uri: "tr://kanun/9902/m1", alinti: "9902 sayılı düzende kayıt beş yıl saklanır" } }],
        } as unknown as Kural,
      ],
    };
    await tur(denemeKaynagi(2), iki);
    await tur(new SahteKaynak({ "9901": kanun("9901", " Ek cümle."), "9902": kanun("9902").replace("beş", "on") }), iki, GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { kural_surumu: 1, maddeler: { "9901 m.1": isaretli("metin_degisti"), "9902 m.1": isaretli("alinti_yok") }, ilk_gorulme: "2027-01-27" } });
  });
});

// --- düşen kanun -------------------------------------------------------------------------------------------------------------------

describe("işaretin içeriği", () => {
  test("tek_kanunun_bes_yedi_maddeye_dokunmasi_isaretlenir", async () => {
    // inceleme I-1: 5411'in dayanılan 7 maddesinden 4'üne yeni hüküm eklendi, alıntılara dokunulmadı
    await tur(gercekKaynak(), GERCEK);
    const yeni = gercekKaynak();
    for (const m of ["3", "35", "36", "73"]) yeni.metinler["5411"] = yeni.metinler["5411"]!.replace(`MADDE ${m}- (1) Giriş cümlesi.`, `MADDE ${m}- (1) Giriş cümlesi. (Ek cümle:1/2/2027-9999/3 md.) Süre iki kat uygulanır.`);
    await tur(yeni, GERCEK, GECE + 7 * GUN);
    const s = (await satir())!;
    expect(new Set(Object.values(s.degisenler).flatMap((i) => Object.keys(i.maddeler)))).toEqual(new Set(["5411 m.3", "5411 m.35", "5411 m.36", "5411 m.73"]));
    expect(s.kanunlar["5411"]!.bicim).toBeNull();
    expect(olaylar().at(-1)).toMatchObject({ bicim: 0 });
  });

  test("bicim_degisikligi_isaretlenmez_gunlukte_sayilir_ve_yeni_metin_temel_alinir", async () => {
    const maddeler = [1, 2, 3, 4];
    const katalog: Katalog = { katalog_surumu: "0123456789ab", kurallar: maddeler.map((n) => kural(`deneme.m${n}`, `tr://kanun/9901/m${n}`, `${n} numaralı kayıt saklanır`)) };
    const metin = (ek: string) => new SahteKaynak({ "9901": ["UYDURMA 9901", ...maddeler.map((n) => `MADDE ${n}- (1) ${n} numaralı kayıt saklanır.${ek}`), "MADDE 5- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n") });
    await tur(metin(""), katalog);
    expect(olaylar().at(-1)).toMatchObject({ bicim: 0 });
    for (const hafta of [1, 2]) {
      expect(await tur(metin(" Ek ibare."), katalog, GECE + hafta * 7 * GUN)).toBe("okundu");
      expect((await satir())!.degisenler).toEqual({});
      expect(olaylar().at(-1)).toMatchObject({ okunan: 1, isaretlenen: 0, bicim: hafta === 1 ? 1 : 0 });
      expect((await satir())!.kanunlar["9901"]!.bicim).toEqual({ gun: "2027-01-27", madde: 4 }); // ayda bir bakılan kayıt sonraki okumada silinmez
    }
  });

  test("maddenin_agir_nedeni_ve_ilk_izi_kalir", async () => {
    // alıntı ikinci hafta kayboldu, üçüncü hafta geri geldi ama metin ilk hâline dönmedi
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    const { iz } = (await satir())!.kanunlar["9901"]!.maddeler["1"]!;
    await tur(new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") }), katalog, GECE + 7 * GUN);
    await tur(new SahteKaynak({ "9901": kanun("9901", " Kayıt yurt içinde tutulur.") }), katalog, GECE + 14 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": { kural_surumu: 1, maddeler: { "9901 m.1": { neden: "alinti_yok", onceki_iz: iz } }, ilk_gorulme: "2027-01-27" } });
  });

  test("madde_eski_metnine_donerse_isaret_o_madde_icin_kalkar", async () => {
    const iki: Katalog = {
      katalog_surumu: "0123456789ab",
      kurallar: [{ ...kural("deneme.iki", "tr://kanun/9901/m1", "9901 sayılı düzende kayıt beş yıl saklanır"), istisnalar: [{ ozet: "x", dayanak: { tr_uri: "tr://kanun/9902/m1", alinti: "9902 sayılı düzende kayıt beş yıl saklanır" } }] } as unknown as Kural],
    };
    const [asil1, asil2] = [kanun("9901"), kanun("9902")];
    const hafta = (n: number, m1: string, m2: string) => tur(new SahteKaynak({ "9901": m1, "9902": m2 }), iki, GECE + n * 7 * GUN);
    await hafta(0, asil1, asil2);
    await hafta(1, asil1.replace("beş yıl", "on yıl"), kanun("9902", " Ek hüküm."));
    expect(Object.keys((await satir())!.degisenler["deneme.iki"]!.maddeler)).toEqual(["9901 m.1", "9902 m.1"]);
    await hafta(2, asil1, kanun("9902", " Ek hüküm."));
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { kural_surumu: 1, maddeler: { "9902 m.1": isaretli("metin_degisti") }, ilk_gorulme: "2027-01-27" } });
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, isaretlenen: 0 }); // dönüşün kendisi yeni bulgu sayılmaz
    await hafta(3, asil1, asil2);
    expect((await satir())!.degisenler).toEqual({});
    // sonraki gerçek değişiklik yine işaretlenir
    await hafta(4, asil1, kanun("9902", " Başka hüküm."));
    expect((await satir())!.degisenler["deneme.iki"]!.ilk_gorulme).toBe("2027-02-17");
  });

  test("bir_gece_gorulmeyen_madde_eski_haliyle_donunce_isaret_kalkar", async () => {
    const katalog: Katalog = { katalog_surumu: "0123456789ab", kurallar: [kural("deneme.bir", "tr://kanun/9901/m1", "Birinci hüküm"), kural("deneme.iki", "tr://kanun/9901/m2", "İkinci hüküm")] };
    const metin = (...maddeler: string[]) => new SahteKaynak({ "9901": ["UYDURMA 9901", ...maddeler, "MADDE 3- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n") });
    const [m1, m2] = ["MADDE 1- (1) Birinci hüküm.", "MADDE 2- (1) İkinci hüküm."] as const;
    await tur(metin(m1, m2), katalog);
    await tur(metin(m1), katalog, GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { kural_surumu: 1, maddeler: { "9901 m.2": isaretli("madde_yok") }, ilk_gorulme: "2027-01-27" } });
    await tur(metin(m1), katalog, GECE + 14 * GUN); // madde hâlâ yok: saklanan eski iz «döndü» sanılmaz
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.iki"]);
    await tur(metin(m1, m2), katalog, GECE + 21 * GUN);
    expect((await satir())!.degisenler).toEqual({});
  });

  test("ilk_okumada_kaybolan_alintinin_isareti_kendiliginden_kalkmaz", async () => {
    // karşılaştırılacak önceki okuma yoktur: neyin doğru metin olduğu bilinemez
    const katalog = denemeKatalogu(1);
    await tur(new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") }), katalog);
    await tur(denemeKaynagi(1), katalog, GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": { kural_surumu: 1, maddeler: { "9901 m.1": { neden: "alinti_yok", onceki_iz: null } }, ilk_gorulme: "2027-01-20" } });
  });

  test("kural_duzeltildikten_sonra_okunan_yeni_metin_isaret_dogurmaz", async () => {
    // docs/uyum-bakim.md §1: kural değişikliğin yürürlük gününde yayımlanır, nöbet birkaç gün sonra okur
    const katalog = (surum: number, sure: string, dogrulama: string): Katalog => ({
      katalog_surumu: "0123456789ab",
      kurallar: [{ ...kural("deneme.k9901", "tr://kanun/9901/m1", "", surum), dayanaklar: [{ tr_uri: "tr://kanun/9901/m1", alinti: `9901 sayılı düzende kayıt ${sure} yıl saklanır`, dogrulama_tarihi: dogrulama }] } as unknown as Kural],
    });
    const yeniMetin = () => new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") });
    await tur(denemeKaynagi(1), katalog(1, "beş", "2026-12-15"));
    await tur(yeniMetin(), katalog(2, "on", "2027-01-24"), GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({});
    await tur(new SahteKaynak({ "9901": kanun("9901", " Ek hüküm.").replace("beş yıl", "on yıl") }), katalog(2, "on", "2027-01-24"), GECE + 14 * GUN);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]); // doğrulamadan sonraki okumayla karşılaştırılan değişiklik görülür
  });

  test("uzun_sure_okunamayan_kanunda_yeni_dogrulanan_kural_da_isaretlenir", async () => {
    // kural son okumadan iki gün sonra doğrulandı, kanun ondan sonra değişti: ara uzadıkça değişikliğin doğrulamadan önce yapıldığı varsayılamaz
    const katalog: Katalog = {
      katalog_surumu: "0123456789ab",
      kurallar: [{ ...kural("deneme.k9901", "tr://kanun/9901/m1", ""), dayanaklar: [{ tr_uri: "tr://kanun/9901/m1", alinti: "9901 sayılı düzende kayıt beş yıl saklanır", dogrulama_tarihi: "2027-01-22" }] } as unknown as Kural],
    };
    await tur(denemeKaynagi(1), katalog);
    const once = await satir();
    for (const [ara, beklenen] of [[NOBET_ESKI_GUN, []], [NOBET_ESKI_GUN + 1, ["deneme.k9901"]], [60, ["deneme.k9901"]]] as const) {
      await satirYaz(once);
      expect(await tur(new SahteKaynak({ "9901": kanun("9901", " Ek hüküm.") }), katalog, GECE + ara * GUN), String(ara)).toBe("okundu");
      expect(Object.keys((await satir())!.degisenler), String(ara)).toEqual(beklenen);
    }
  });

  test("ek_ve_gecici_madde_adiyla_yazilir", async () => {
    const metin = "UYDURMA 9901\nMADDE 1- (1) Asıl hüküm.\nEK MADDE 4- (1) Ek hüküm.\nGEÇİCİ MADDE 2- (1) Geçici hüküm.\nMADDE 5- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const katalog: Katalog = { katalog_surumu: "0123456789ab", kurallar: [kural("deneme.ek", "tr://kanun/9901/ek-m4", "kaybolan alıntı"), kural("deneme.gecici", "tr://kanun/9901/gecici-m2", "kaybolan alıntı")] };
    await tur(new SahteKaynak({ "9901": metin }), katalog);
    const { degisenler } = (await satir())!;
    expect([degisenler["deneme.ek"]!.maddeler, degisenler["deneme.gecici"]!.maddeler].map((m) => Object.keys(m))).toEqual([["9901 ek m.4"], ["9901 geçici m.2"]]);
  });
});

describe("düşen kanun", () => {
  test("bir_sey_degismediyse_satir_yeniden_yazilmaz", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const once = await kota();
    const dusen = denemeKaynagi(2);
    dusen.ozel = () => hata("kaynak_hatasi");
    expect(await tur(dusen, katalog, GECE + 7 * GUN)).toBe("atlandi");
    expect(dusen.cagrilar).toHaveLength(2);
    expect(await kota()).toBe(once);
  });

  test("dusen_kanun_ertesi_gece_yeniden_denenir", async () => {
    const katalog = denemeKatalogu(3);
    const kaynak = denemeKaynagi(3);
    kaynak.ozel = ({ govde }) => (govde.mevzuat_id === "id9902" ? hata("http_5xx") : undefined);
    expect(await tur(kaynak, katalog)).toBe("okundu");
    expect((await satir())!.kanunlar["9902"]).toEqual({ ...KAYITSIZ, mevzuat_id: "id9902", kunye_gunu: "2027-01-20" }); // bulunan künye saklanır
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, dusen: 1, kalan: 0, istek: 6 });
    const ertesi = denemeKaynagi(3);
    expect(await tur(ertesi, katalog, GECE + GUN)).toBe("okundu");
    expect(ertesi.sira()).toEqual(["metin id9902"]);
    expect((await satir())!.kanunlar["9902"]!.son_okuma).toBe("2027-01-21");
  });

  test("hepsi_duserse_atlandi_ve_eski_okuma_gunu_durur", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const once = await satir();
    const kaynak = denemeKaynagi(2);
    kaynak.ozel = () => hata("baglanti_kesildi");
    expect(await tur(kaynak, katalog, GECE + 8 * GUN)).toBe("atlandi");
    expect(await satir()).toEqual(once);
  });

  test("metin_404_ise_belge_kimligi_silinir_ve_yeniden_aranir", async () => {
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    const kaynak = denemeKaynagi(1);
    kaynak.ozel = ({ islem }) => (islem === "mevzuat_metni" ? hata("http_404") : undefined);
    expect(await tur(kaynak, katalog, GECE + 7 * GUN)).toBe("atlandi");
    const s = (await satir())!.kanunlar["9901"]!;
    expect(s).toMatchObject({ mevzuat_id: null, son_okuma: "2027-01-20" });
    expect(Object.keys(s.maddeler)).toEqual(["1"]); // izler silinmez: kanun yeni kimlikle dönerse değişiklik yine görülür
    const ertesi = new SahteKaynak({ "9901": kanun("9901", " Ek cümle.") });
    await tur(ertesi, katalog, GECE + 8 * GUN);
    expect(ertesi.sira()).toEqual(["ara 9901", "metin id9901"]);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]);
  });

  test("baska_hatada_belge_kimligi_durur", async () => {
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    for (const [i, sebep] of ["http_500", "http_400", "http_410", "zaman_asimi"].entries()) {
      const kaynak = denemeKaynagi(1);
      kaynak.ozel = () => hata(sebep);
      await tur(kaynak, katalog, GECE + (7 + i) * GUN);
      expect((await satir())!.kanunlar["9901"]!.mevzuat_id, sebep).toBe("id9901");
    }
  });

  test("kunye_yirmi_sekiz_gunde_bir_yeniden_aranir", async () => {
    expect(NOBET_KUNYE_ARALIK_GUN).toBe(28);
    const katalog = denemeKatalogu(1);
    const sira: string[][] = [];
    for (const hafta of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const kaynak = denemeKaynagi(1);
      expect(await tur(kaynak, katalog, GECE + hafta * 7 * GUN)).toBe("okundu");
      sira.push(kaynak.sira());
    }
    expect(sira.map((s) => s.length)).toEqual([2, 1, 1, 1, 2, 1, 1, 1, 2]);
    expect(sira[4]).toEqual(["ara 9901", "metin id9901"]);
  });

  test("kaldirilan_kanun_okunmus_sayilmaz", async () => {
    // metni aynı kimlikte durur, künyesi «mülga» olur; bulunamayan ve iki künyeli kanun da böyledir
    for (const yanit of [kunyeler(kunye("9901", { tur: "MULGA" })), kunyeler(), kunyeler(kunye("9901"), kunye("9901", { kimlik: "bedesten_mevzuat:id77" }))]) {
      await temizle();
      const katalog = denemeKatalogu(1);
      for (const hafta of [0, 1, 2, 3]) await tur(denemeKaynagi(1), katalog, GECE + hafta * 7 * GUN);
      for (const gun of [28, 29, 42]) {
        const kaynak = denemeKaynagi(1);
        kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? yanit : undefined);
        expect(await tur(kaynak, katalog, GECE + gun * GUN), String(gun)).toBe("atlandi");
        expect(kaynak.sira(), String(gun)).toEqual(["ara 9901"]); // her gece yeniden aranır, metin istenmez
        expect((await satir())!.kanunlar["9901"]).toMatchObject({ mevzuat_id: null, kunye_gunu: null, son_okuma: "2027-02-10", maddeler: { "1": { dipnot: 0 } } });
      }
    }
  });

  test("kunye_aramasi_duserse_kimlik_durur_ertesi_gece_yeniden_aranir", async () => {
    const katalog = denemeKatalogu(1);
    for (const hafta of [0, 1, 2, 3]) await tur(denemeKaynagi(1), katalog, GECE + hafta * 7 * GUN);
    const kaynak = denemeKaynagi(1);
    kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? hata("http_500") : undefined);
    expect(await tur(kaynak, katalog, GECE + 28 * GUN)).toBe("atlandi");
    expect((await satir())!.kanunlar["9901"]).toMatchObject({ mevzuat_id: "id9901", kunye_gunu: "2027-01-20", son_okuma: "2027-02-10" });
    const ertesi = denemeKaynagi(1);
    expect(await tur(ertesi, katalog, GECE + 29 * GUN)).toBe("okundu");
    expect(ertesi.sira()).toEqual(["ara 9901", "metin id9901"]);
  });

  test("yeni_kimlikli_baski_eski_izlerle_karsilastirilir", async () => {
    const katalog = denemeKatalogu(1);
    for (const hafta of [0, 1, 2, 3]) await tur(denemeKaynagi(1), katalog, GECE + hafta * 7 * GUN);
    const kaynak = new SahteKaynak({ "77": kanun("9901", " Yeni baskının ek hükmü.") });
    kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? kunyeler(kunye("9901", { kimlik: "bedesten_mevzuat:id77" })) : undefined);
    expect(await tur(kaynak, katalog, GECE + 28 * GUN)).toBe("okundu");
    expect(kaynak.sira()).toEqual(["ara 9901", "metin id77"]);
    const s = (await satir())!;
    expect(s.kanunlar["9901"]).toMatchObject({ mevzuat_id: "id77", kunye_gunu: "2027-02-17", son_okuma: "2027-02-17" });
    expect(Object.keys(s.degisenler)).toEqual(["deneme.k9901"]);
  });

  test("yarim_metin_okunmus_sayilmaz_ve_isaret_dogurmaz", async () => {
    await tur(gercekKaynak(), GERCEK);
    for (const [i, pay] of [0.5, 0.9].entries()) {
      const yarim = gercekKaynak();
      for (const no of GERCEK_KANUNLAR) yarim.metinler[no] = yarim.metinler[no]!.slice(0, Math.floor(yarim.metinler[no]!.length * pay));
      expect(await tur(yarim, GERCEK, GECE + (7 + i) * GUN)).toBe("atlandi");
      const s = (await satir())!;
      expect(s.degisenler, String(pay)).toEqual({});
      for (const no of GERCEK_KANUNLAR) expect(s.kanunlar[no]!.son_okuma).toBe("2027-01-20");
    }
  });

  test("bicimsiz_belge_yalniz_o_kanunu_dusurur", async () => {
    const kaynak = denemeKaynagi(3);
    kaynak.ozel = ({ govde }) => (govde.mevzuat_id === "id9901" ? ({ tamam: true, veri: { metin: 5 } } as unknown as CagriSonucu) : undefined);
    expect(await tur(kaynak, denemeKatalogu(3))).toBe("okundu");
    expect(olaylar()).toEqual([expect.objectContaining({ olay: "kaynak_nobeti", okunan: 2, dusen: 1, kalan: 0 })]);
  });

  test("engel_gelince_tur_biter", async () => {
    for (const sebep of ["insan_dogrulamasi", "http_403", "http_418", "http_428", "hiz_siniri", "baglanti_kesildi"]) {
      await temizle();
      const kaynak = denemeKaynagi(4);
      kaynak.ozel = ({ govde }) => (govde.mevzuat_no === "9902" ? hata(sebep) : undefined);
      expect(await tur(kaynak, denemeKatalogu(4)), sebep).toBe("okundu");
      expect(kaynak.sira(), sebep).toEqual(["ara 9901", "metin id9901", "ara 9902"]);
      expect(olaylar().at(-1), sebep).toMatchObject({ okunan: 1, dusen: 1, kalan: 2, istek: 3 });
    }
  });

  test("bekcinin_geri_cevirdigi_cagri_kaynaga_giden_istek_sayilmaz", async () => {
    // sırada yer yok: devre açılmadı, öbür kanunlar denenir
    for (const ayrinti of ["kuyruk_dolu", "jeton_yok"]) {
      await temizle();
      const kaynak = denemeKaynagi(3);
      kaynak.ozel = ({ govde }) => (govde.mevzuat_no === "9901" ? hata("hiz_siniri", ayrinti) : undefined);
      expect(await tur(kaynak, denemeKatalogu(3)), ayrinti).toBe("okundu");
      expect(olaylar().at(-1), ayrinti).toMatchObject({ okunan: 2, dusen: 1, kalan: 0, istek: 4 });
    }
  });

  test("iki_kunyede_okunmaz", async () => {
    const kaynak = denemeKaynagi(2);
    kaynak.ozel = ({ govde }) => (govde.mevzuat_no === "9901" ? kunyeler(kunye("9901"), kunye("9901", { kimlik: "bedesten_mevzuat:id77" })) : undefined);
    await tur(kaynak, denemeKatalogu(2));
    expect(kaynak.sira()).toEqual(["ara 9901", "ara 9902", "metin id9902"]);
    expect((await satir())!.kanunlar["9901"]).toEqual(KAYITSIZ);
  });

  test("yalniz_istenen_numarali_kanun_kunyesi_alinir", async () => {
    const kotuler = [
      kunyeler(),
      kunyeler(kunye("9902")), // başka numara
      kunyeler(kunye("9901", { tur: "KHK" })), // aynı numaralı kararname
      kunyeler(kunye("9901", { tur: "MULGA" })), // kaldırılmış kanun «güncel» okunmuş sayılmaz
      kunyeler(kunye("9901", { tertip: "3" })), // 1960 öncesinin aynı numaralı kanunu
      kunyeler(kunye("9901", { tertip: null })),
      kunyeler(kunye("9901", { kimlik: "mevzuat_gov:1.5.9901" })),
      { tamam: true, veri: { bozuk: 1 } } as unknown as CagriSonucu,
    ];
    for (const [i, yanit] of kotuler.entries()) {
      await temizle();
      const kaynak = denemeKaynagi(1);
      kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? yanit : undefined);
      expect(await tur(kaynak, denemeKatalogu(1)), String(i)).toBe("atlandi");
      expect(kaynak.sira(), String(i)).toEqual(["ara 9901"]);
    }
  });

  test("eski_serinin_adasi_karistirilmaz", async () => {
    // 1960'tan önceki seride de 9901 sayılı bir kanun olabilir: `tr://kanun/9901` yeni seridir, ikisi «iki künye» sayılmaz
    const kaynak = denemeKaynagi(1);
    kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? kunyeler(kunye("9901", { tertip: "3", kimlik: "bedesten_mevzuat:id5" }), kunye("9901")) : undefined);
    expect(await tur(kaynak, denemeKatalogu(1))).toBe("okundu");
    expect(kaynak.sira()).toEqual(["ara 9901", "metin id9901"]);
  });

  test("bos_ya_da_baska_metin_okunmus_sayilmaz", async () => {
    for (const metin of [" \n ", "Hizmet geçici olarak kullanılamıyor.", "BAŞKA KANUN\nMADDE 44- (1) Başka hüküm."]) {
      await temizle();
      expect(await tur(new SahteKaynak({ "9901": metin }), denemeKatalogu(1))).toBe("atlandi");
      expect((await satir())!.kanunlar["9901"]!.son_okuma, JSON.stringify(metin)).toBeNull();
      expect((await satir())!.degisenler).toEqual({});
    }
  });

  test("arsivdeki_kopya_okunmus_sayilmaz", async () => {
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('takip:son_gun', '{}', 'x')").run();
    const kaynak = denemeKaynagi(1);
    kaynak.ozel = () => hata("zaman_asimi");
    const izlenen: string[] = [];
    const db = new Proxy(DB, { get: (h, ad) => (ad === "prepare" ? (sql: string) => (izlenen.push(sql), h.prepare(sql)) : (Reflect.get(h, ad) as () => unknown).bind(h)) });
    expect(await tur(kaynak, denemeKatalogu(1), GECE, { ...(env as unknown as Env), ARSIV_SICAK: db })).toBe("atlandi");
    expect(izlenen.length).toBeGreaterThan(0);
    for (const sql of izlenen) expect(sql).not.toMatch(/\b(belge|parca)\b/);
  });
});

// --- istek ve süre sınırı ----------------------------------------------------------------------------------------------------------

describe("istek ve süre sınırı", () => {
  test("yirmi_istek_asilmaz", async () => {
    const katalog = denemeKatalogu(13);
    const kaynak = denemeKaynagi(13);
    expect(await tur(kaynak, katalog)).toBe("okundu");
    expect(kaynak.cagrilar).toHaveLength(NOBET_ISTEK_AZAMI);
    expect(NOBET_ISTEK_AZAMI).toBe(20);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 10, dusen: 0, kalan: 3, istek: 20 });
    const ertesi = denemeKaynagi(13);
    await tur(ertesi, katalog, GECE + GUN);
    expect(ertesi.sira().filter((s) => s.startsWith("metin"))).toEqual(["metin id9911", "metin id9912", "metin id9913"]);
  });

  test("istek_tavani_kunyeyle_metnin_arasina_duserse_kunye_saklanir", async () => {
    const katalog = denemeKatalogu(12);
    const kaynak = denemeKaynagi(12);
    kaynak.ozel = ({ islem, govde }) => (islem === "mevzuat_ara" && govde.mevzuat_no === "9901" ? kunyeler() : undefined); // tek istekle düşer: sayı tekleşir
    await tur(kaynak, katalog);
    expect(kaynak.sira().at(-1)).toBe("ara 9911");
    expect((await satir())!.kanunlar["9911"]).toEqual({ ...KAYITSIZ, mevzuat_id: "id9911", kunye_gunu: "2027-01-20" });
    expect(olaylar().at(-1)).toMatchObject({ okunan: 9, dusen: 1, kalan: 2, istek: 20 });
  });

  test("en_eski_okunan_once_okunur", async () => {
    const kanunlar = Object.fromEntries([["9901", "2027-01-12"], ["9902", "2027-01-02"], ["9903", null]].map(([no, son]) => [no!, { ...KAYITSIZ, mevzuat_id: `id${no}`, kunye_gunu: "2027-01-02", son_okuma: son! }]));
    await satirYaz({ surum: 1, kanunlar, degisenler: {} });
    const kaynak = denemeKaynagi(4);
    await tur(kaynak, denemeKatalogu(4));
    expect(kaynak.sira()).toEqual(["metin id9903", "ara 9904", "metin id9904", "metin id9902", "metin id9901"]);
  });

  test("sure_dolarsa_okunanlar_yazilir_kalani_ertesi_geceye_kalir", async () => {
    const katalog = denemeKatalogu(5);
    const saat = new SahteSaat(GECE);
    const kaynak = denemeKaynagi(5);
    kaynak.ozel = () => void saat.ilerlet(NOBET_SURE_AZAMI_MS / 5); // her yanıt sürenin beşte birini yer: beşinci istek süre dolarken gelir
    expect(await tur(kaynak, katalog, saat)).toBe("okundu");
    expect(kaynak.sira()).toEqual(["ara 9901", "metin id9901", "ara 9902", "metin id9902", "ara 9903"]);
    const s = (await satir())!;
    expect(NOLAR(5).map((no) => s.kanunlar[no]?.son_okuma ?? null)).toEqual(["2027-01-20", "2027-01-20", null, null, null]);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, dusen: 0, kalan: 3, istek: 5 });
    const ertesi = denemeKaynagi(5);
    await tur(ertesi, katalog, GECE + GUN);
    expect(ertesi.sira().filter((x) => x.startsWith("metin"))).toEqual(["metin id9903", "metin id9904", "metin id9905"]);
  });

  test("asili_kalan_istek_turu_tutmaz", async () => {
    const katalog = denemeKatalogu(3);
    const saat = new SahteSaat(GECE);
    const kaynak = denemeKaynagi(3);
    kaynak.ozel = ({ govde }) => {
      if (govde.mevzuat_no !== "9901") return undefined;
      setTimeout(() => saat.ilerlet(NOBET_ISTEK_SURE_AZAMI_MS), 0);
      return new Promise<CagriSonucu>(() => undefined); // hiç dönmez
    };
    expect(await tur(kaynak, katalog, saat)).toBe("okundu");
    expect(saat.an - GECE).toBe(NOBET_ISTEK_SURE_AZAMI_MS);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, dusen: 1, kalan: 0 });
    expect((await satir())!.kanunlar["9901"]!.son_okuma).toBeNull();
  });

  test("asili_istek_turun_bitisini_asmaz_ve_kanun_yarida_kalir", async () => {
    const saat = new SahteSaat(GECE);
    const kaynak = denemeKaynagi(4);
    kaynak.ozel = ({ islem, govde }) => {
      if (govde.mevzuat_no !== "9903") return void saat.ilerlet(55_000); // dört istek, 220 sn
      expect(islem).toBe("mevzuat_ara");
      setTimeout(() => saat.ilerlet(20_000), 0); // turun son yirmi saniyesi
      return new Promise<CagriSonucu>(() => undefined);
    };
    expect(await tur(kaynak, denemeKatalogu(4), saat)).toBe("okundu");
    expect(saat.an - GECE).toBe(NOBET_SURE_AZAMI_MS);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, dusen: 0, kalan: 2, istek: 5 }); // süresi dolan kanun düşmüş sayılmaz
  });

  test("biten_istegin_zamanlayicisi_iptal_edilir", async () => {
    const isaretler: AbortSignal[] = [];
    const saat: Saat = { simdi: () => GECE, bekle: (_ms, iptal) => (isaretler.push(iptal!), new Promise(() => undefined)) };
    await kaynakNobeti(env as unknown as Env, { bekci: denemeKaynagi(2).ucu, manifestler: AKTIF, saat, katalog: denemeKatalogu(2) });
    expect(isaretler).toHaveLength(4);
    expect(isaretler.every((s) => s.aborted)).toBe(true);
  });

  test("hepsi_asili_kalirsa_tur_toplam_surede_biter", async () => {
    const saat = new SahteSaat(GECE);
    const kaynak = denemeKaynagi(9);
    kaynak.ozel = () => {
      setTimeout(() => saat.ilerlet(10_000), 0); // saat onar saniye ilerler: süre sınırı tam yerinde görülür
      const surdur = setInterval(() => saat.ilerlet(10_000), 1);
      setTimeout(() => clearInterval(surdur), 200);
      return new Promise<CagriSonucu>(() => undefined);
    };
    expect(await tur(kaynak, denemeKatalogu(9), saat)).toBe("atlandi");
    expect(kaynak.cagrilar.length).toBeLessThanOrEqual(Math.ceil(NOBET_SURE_AZAMI_MS / NOBET_ISTEK_SURE_AZAMI_MS));
  });
});

// --- D1 satırı ve günlük -------------------------------------------------------------------------------------------------------------

describe("D1 satırı ve günlük", () => {
  test("d1_yazimi_tek_satir", async () => {
    const yazilan: string[] = [];
    const db = new Proxy(DB, { get: (h, ad) => (ad === "prepare" ? (sql: string) => (yazilan.push(sql), h.prepare(sql)) : (Reflect.get(h, ad) as () => unknown).bind(h)) });
    await tur(denemeKaynagi(5), denemeKatalogu(5), GECE, { ...(env as unknown as Env), ARSIV_SICAK: db });
    expect(yazilan.filter((s) => /is_durumu/.test(s) && !/^SELECT/.test(s))).toHaveLength(1);
    expect((await DB.prepare("SELECT ad FROM is_durumu").all()).results).toEqual([{ ad: NOBET_ADI }]);
    expect(await kota()).toBe(2); // tablo ve dizin satırı
  });

  test("satir_en_kotu_durumda_32_kibi_asmaz", async () => {
    await tur(gercekKaynak(), GERCEK);
    const bozuk = gercekKaynak();
    for (const no of GERCEK_KANUNLAR) bozuk.metinler[no] = bozuk.metinler[no]!.replaceAll("Giriş cümlesi", "Başka cümle").replaceAll(/Fıkra: (\S+)/g, "Fıkra: başka $1x");
    await tur(bozuk, GERCEK, GECE + 7 * GUN);
    const s = (await satir())!;
    expect(Object.keys(s.degisenler).length).toBe(GERCEK.kurallar.filter((k) => k.durum !== "taslak").length); // her kural işaretli
    expect(new TextEncoder().encode(JSON.stringify(s)).length).toBeLessThanOrEqual(32 * 1024);
  });

  test("bozuk_satirin_uzerine_ilk_okuma_gibi_yazilir", async () => {
    for (const bozuk of ["{", "null", '{"surum":2,"kanunlar":{},"degisenler":{}}']) {
      await satirYaz(bozuk);
      expect(await tur(denemeKaynagi(1), denemeKatalogu(1)), bozuk).toBe("okundu");
      expect((await satir())!.kanunlar["9901"]!.son_okuma).toBe("2027-01-20");
    }
  });

  test("bozuk_satirin_okunabilen_isaretleri_korunur", async () => {
    const saglam = { kural_surumu: 1, maddeler: { "9901 m.1": { neden: "metin_degisti", onceki_iz: "a" } }, ilk_gorulme: "2027-01-10" };
    await satirYaz({ surum: 2, yeni_alan: 1, kanunlar: { "9901": "başka biçim" }, degisenler: { "deneme.k9901": saglam, "deneme.k9902": { ...saglam, maddeler: ["9902 m.1"] } } });
    expect(await tur(denemeKaynagi(2), denemeKatalogu(2))).toBe("okundu");
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": saglam });
    expect(olaylar()).toEqual([{ zaman: expect.any(String) as unknown, olay: "kaynak_nobeti_satir_bozuk", korunan: 1 }, expect.objectContaining({ olay: "kaynak_nobeti", okunan: 2 })]);
    // sağlam satır bozuk sayılmaz; tanınmayan ek alan işaretleri düşürmez
    gunluk = [];
    await satirYaz({ ...(await satir())!, yeni_alan: 1 });
    await tur(denemeKaynagi(2), denemeKatalogu(2), GECE + 7 * GUN);
    expect(olaylar().map((o) => o.olay)).toEqual(["kaynak_nobeti"]);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]);
  });

  test("bozuk_satirda_yalniz_okunamayan_kanun_sifirdan_baslar", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const once = (await satir())!;
    const kanunlar = { ...once.kanunlar, "9901": { ...once.kanunlar["9901"]!, son_okuma: "2027-02-30" } };
    for (const bozuk of [{ ...once, kanunlar }, { ...once, kanunlar, degisenler: "başka biçim" }]) {
      gunluk = [];
      await satirYaz(bozuk);
      const kaynak = new SahteKaynak({ "9901": kanun("9901", " Ek hüküm."), "9902": kanun("9902", " Ek hüküm.") });
      expect(await tur(kaynak, katalog, GECE + 7 * GUN)).toBe("okundu");
      expect(kaynak.cagrilar).toHaveLength(3); // 9901'in künyesi yeniden aranır, 9902'nin yalnız metni okunur
      const s = (await satir())!;
      expect(s.degisenler).toEqual({ "deneme.k9902": { kural_surumu: 1, maddeler: { "9902 m.1": isaretli("metin_degisti") }, ilk_gorulme: "2027-01-27" } });
      expect(Object.values(s.kanunlar).map((k) => k.son_okuma)).toEqual(["2027-01-27", "2027-01-27"]);
      expect(olaylar().map((o) => o.olay)).toEqual(["kaynak_nobeti_satir_bozuk", "kaynak_nobeti"]);
    }
  });

  test("bozuk_satirin_saglam_kanunlari_sirasi_gelmeden_okunmaz", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    await satirYaz({ ...(await satir())!, surum: 2 });
    const kaynak = denemeKaynagi(2);
    gunluk = [];
    expect(await tur(kaynak, katalog, GECE + GUN)).toBe("guncel");
    expect(kaynak.cagrilar).toEqual([]);
    expect(olaylar().map((o) => o.olay)).toEqual(["kaynak_nobeti_satir_bozuk"]);
  });

  test("notlari_olmayan_eski_iz_ilk_okuma_sayilir", async () => {
    await satirYaz({ surum: 1, kanunlar: { "9901": { mevzuat_id: "id9901", son_okuma: "2027-01-10", maddeler: { "1": "0".repeat(64) } } }, degisenler: {} });
    const kaynak = denemeKaynagi(1);
    expect(await tur(kaynak, denemeKatalogu(1))).toBe("okundu");
    const s = (await satir())!;
    expect(s.degisenler).toEqual({});
    expect(s.kanunlar["9901"]!.maddeler["1"]).toMatchObject({ notlar: [], dipnot: 0 });
    expect(olaylar().map((o) => o.olay)).toEqual(["kaynak_nobeti"]);
  });

  test("satir_okunamazsa_tur_atlanir_ve_uzerine_yazilmaz", async () => {
    // okunamayan satırı «yok» saymak, içindeki işaretleri silerdi
    const db = { prepare: () => ({ bind: () => ({ first: () => Promise.reject(new Error("gizli ayrıntı")), run: () => { throw new Error("yazılmamalı"); } }) }) };
    const kaynak = denemeKaynagi(1);
    expect(await tur(kaynak, denemeKatalogu(1), GECE, { ...(env as unknown as Env), ARSIV_SICAK: db as never })).toBe("atlandi");
    expect(kaynak.cagrilar).toEqual([]);
    expect(gunluk.join()).not.toContain("gizli ayrıntı");
  });

  test("yazim_duserse_atlandi_ve_firlatmaz", async () => {
    const db = { prepare: (sql: string) => ({ bind: () => ({ first: async () => null, run: async () => { throw new Error(`gizli ${sql}`); } }) }), batch: async () => [] };
    expect(await tur(denemeKaynagi(1), denemeKatalogu(1), GECE, { ...(env as unknown as Env), ARSIV_SICAK: db as never })).toBe("atlandi");
    expect(olaylar().map((o) => o.olay)).toContain("kaynak_nobeti_yazilamadi");
    expect(gunluk.join()).not.toContain("gizli");
  });

  test("kapali_kaynakta_istek_yok", async () => {
    const kapali = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar.bedesten!.durum = "olculecek";
    const kaynak = denemeKaynagi(1);
    const dikis = { bekci: kaynak.ucu, saat: new SahteSaat(GECE), katalog: denemeKatalogu(1) };
    expect(await kaynakNobeti(env as unknown as Env, { ...dikis, manifestler: kapali as never })).toBe("atlandi");
    expect(await kaynakNobeti({} as Env, { ...dikis, manifestler: AKTIF })).toBe("atlandi"); // arşiv bağlaması yok
    expect(kaynak.cagrilar).toEqual([]);
    expect(await satir()).toBeNull();
  });

  test("gunlukte_kural_kimligi_ve_metin_yok", async () => {
    const katalog = denemeKatalogu(3);
    await tur(denemeKaynagi(3), katalog);
    const kaynak = new SahteKaynak({ "9901": kanun("9901").replace("beş", "on"), "9902": kanun("9902", " Ek.") });
    await tur(kaynak, katalog, GECE + 7 * GUN);
    expect(gunluk).toHaveLength(2);
    for (const o of olaylar()) {
      expect(Object.keys(o).sort()).toEqual(["bicim", "dusen", "isaretlenen", "istek", "kalan", "kanun_disi", "okunan", "olay", "zaman"]);
      for (const [alan, deger] of Object.entries(o)) if (!["olay", "zaman"].includes(alan)) expect(typeof deger, alan).toBe("number");
    }
    expect(gunluk.join()).not.toMatch(/deneme\.|saklanır|UYDURMA/);
  });

  test("kanun_disi_dayanaklar_gunlukte_sayilir", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), { ...katalog, kurallar: [...katalog.kurallar, kural("deneme.yonetmelik", "tr://yonetmelik/40863/m4", "x")] });
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, kanun_disi: 1 });
  });
});

// --- yanıt yolu --------------------------------------------------------------------------------------------------------------------

describe("yanıt", () => {
  const SIMDI = GECE + 12 * 3_600_000;
  const PROFIL = { sektor: "e_ticaret", kisisel_veri: true, elektronik_ticaret: true, b2c_satis: true, odeme_hizmeti_sunma: false };
  const ctx = (arsiv: ArsivBaglami | null): FederasyonBaglami => ({
    env: {} as FederasyonBaglami["env"],
    manifestler: AKTIF,
    bekci: () => {
      throw new Error("test ağa çıkamaz");
    },
    saat: { simdi: () => SIMDI, bekle: async () => undefined },
    arsiv,
  });
  const arsivi = (db: unknown): ArsivBaglami => ({ ...sahteBaglam(), env: { ARSIV_SICAK: db } as unknown as Env });
  const kontrol = async (arsiv: ArsivBaglami | null) => {
    const z = await uyumKontrolZarfi(ctx(arsiv), { profil: PROFIL });
    return { z, s: z.sonuclar[0] as UyumSonucu };
  };
  /** Yanıtta dönen ilk kuralın işaretlendiği, 14 günden yeni satır. */
  const isaretliSatir = (kimlik: string): NobetDurumu => ({
    surum: 1,
    kanunlar: Object.fromEntries(GERCEK_KANUNLAR.map((no) => [no, { ...KAYITSIZ, mevzuat_id: `id${no}`, son_okuma: "2027-01-19" }])),
    degisenler: { [kimlik]: { kural_surumu: GERCEK.kurallar.find((k) => k.kimlik === kimlik)!.surum, maddeler: { "6698 m.10": { neden: "metin_degisti", onceki_iz: null } }, ilk_gorulme: "2027-01-19" } },
  });
  const donen = (s: UyumSonucu): string[] => [...s.yukumlulukler, ...s.kosullu, ...s.yukumlulukler_ozeti, ...s.kosullu_ozeti].map((r) => r.kimlik).sort();
  const GUNCEL_DEGIL = { durum: "guncel_degil", son_denetim: null, degisen: [] };

  test("satir_okunamazsa_yanit_tam_ve_guncel_degil", async () => {
    await satirYaz(isaretliSatir("kvkk.aydinlatma.zorunlu_unsurlar"));
    const saglam = await kontrol(arsivi(DB));
    expect(saglam.s.kaynak_nobeti!.durum).toBe("guncel");
    const dusukler = [
      { prepare: () => { throw new Error("D1 yok"); } },
      { prepare: () => ({ bind: () => ({ first: () => Promise.reject(new Error("D1 düştü")) }) }) },
      {},
    ];
    for (const db of dusukler) {
      const { z, s } = await kontrol(arsivi(db));
      expect(z.durum).toBe("sonuc_var");
      expect(donen(s)).toEqual(donen(saglam.s));
      expect(s.kaynak_nobeti).toEqual(GUNCEL_DEGIL);
      expect(z.uyari).toContain("nobet_guncel_degil");
    }
  });

  test("takilan_d1_yaniti_tutmaz", async () => {
    vi.useFakeTimers();
    const okuma = nobetOku(arsivi({ prepare: () => ({ bind: () => ({ first: () => new Promise(() => undefined) }) }) }), SIMDI);
    await vi.advanceTimersByTimeAsync(NOBET_OKUMA_MS);
    expect(await okuma).toEqual({ durum: null, simdi: SIMDI });
    expect(NOBET_OKUMA_MS).toBeLessThanOrEqual(3_000);
  });

  test("nobetin_notlari_yanitta_yazar", async () => {
    const not = async (satirda: unknown) => {
      await satirYaz(satirda);
      return (await kontrol(arsivi(DB))).z.sorgu_yorumu.notlar.filter((n) => /kaynak nöbeti|kaynagi_degisti/.test(n));
    };
    const guncel = isaretliSatir("kvkk.aydinlatma.zorunlu_unsurlar");
    expect(await not({ ...guncel, degisenler: {} })).toEqual([expect.stringMatching(/2027-01-19.*yönetmelik, tebliğ, karar/)]);
    expect(await not(guncel)).toEqual([expect.stringContaining("kural henüz düzeltilmedi"), expect.stringContaining("2027-01-19")]);
    expect(await not("{")).toEqual([expect.stringMatching(/güncel değil.*yönetmelik, tebliğ, karar/)]);
  });

  test("bozuk_satir_guncel_degil", async () => {
    const iyi = isaretliSatir("kvkk.aydinlatma.zorunlu_unsurlar");
    const bozuklar: unknown[] = [
      "{",
      "null",
      "[]",
      { ...iyi, surum: 2 },
      { ...iyi, kanunlar: undefined },
      { ...iyi, kanunlar: { ...iyi.kanunlar, "6698": { ...iyi.kanunlar["6698"]!, son_okuma: "2027-02-30" } } },
      { ...iyi, degisenler: { "a.b": { ...Object.values(iyi.degisenler)[0]!, maddeler: { "6698 m.10": { neden: "bilinmeyen", onceki_iz: null } } } } },
      { ...iyi, degisenler: { "kvkk.aydinlatma.zorunlu_unsurlar": { ...Object.values(iyi.degisenler)[0]!, maddeler: {} } } }, // maddesi kalmamış işaret: elle düzenlenen satır yanıtı düşürmez
    ];
    for (const [i, bozuk] of bozuklar.entries()) {
      await satirYaz(bozuk);
      // okunabilen işaret yanıttan düşmez; kanunlar okunabilse de verilmez, okunamayan bir işaret sessizce düşmüş olabilir
      const degisenler = [3, 4, 5].includes(i) ? iyi.degisenler : {};
      expect(await nobetOku(arsivi(DB), SIMDI), String(i)).toEqual({ durum: { surum: 1, kanunlar: {}, degisenler }, simdi: SIMDI });
      const { z, s } = await kontrol(arsivi(DB));
      expect(s.kaynak_nobeti, String(i)).toMatchObject({ durum: "guncel_degil", son_denetim: null, degisen: Object.keys(degisenler).map((kimlik) => ({ kimlik })) });
      expect(z.uyari).toContain("nobet_guncel_degil");
    }
  });

  test("arsiv_baglami_yoksa_guncel_degil", async () => {
    expect(await nobetOku(null, SIMDI)).toEqual({ durum: null, simdi: SIMDI });
    const { z, s } = await kontrol(null);
    expect(s.kaynak_nobeti).toEqual(GUNCEL_DEGIL);
    expect(z.uyari).toContain("nobet_guncel_degil");
  });

  test("yanit_basina_tek_d1_okumasi", async () => {
    await satirYaz(isaretliSatir("kvkk.aydinlatma.zorunlu_unsurlar"));
    for (const cagir of [() => kontrol(arsivi(db)), () => semaTaraZarfi(ctx(arsivi(db)), { paketler: ["stripe"], profil: PROFIL as never })]) {
      sorgular.length = 0;
      await cagir();
      expect(sorgular).toEqual(["SELECT deger_json FROM is_durumu WHERE ad = ?1"]);
    }
  });
  const sorgular: string[] = [];
  const db = new Proxy(DB, { get: (h, ad) => (ad === "prepare" ? (sql: string) => (sorgular.push(sql), h.prepare(sql)) : (Reflect.get(h, ad) as () => unknown).bind(h)) });

  test("sema_tara_da_isareti_tasir", async () => {
    const isaretli = "kvkk.aydinlatma.zorunlu_unsurlar";
    await satirYaz(isaretliSatir(isaretli));
    const z = await semaTaraZarfi(ctx(arsivi(DB)), { paketler: ["stripe"], profil: PROFIL as never });
    const s = z.sonuclar[0] as UyumSonucu;
    expect(s.kaynak_nobeti).toEqual({ durum: "guncel", son_denetim: "2027-01-19", degisen: [{ kimlik: isaretli, maddeler: ["6698 m.10"], neden: "metin_degisti", ilk_gorulme: "2027-01-19" }] });
    expect(z.uyari).toContain(`kaynagi_degisti:${isaretli}`);
    expect(z.uyari).not.toContain("nobet_guncel_degil");
    // dönmeyen kuralın işareti yanıta yazılmaz
    await satirYaz(isaretliSatir("odeme.izin.odeme_hizmeti_tcmb_izni"));
    expect((await kontrol(arsivi(DB))).z.uyari.filter((u) => u.startsWith("kaynagi_degisti:"))).toEqual([]);
  });

  test("gece_turunun_yazdigini_yanit_okur", async () => {
    await tur(gercekKaynak(), GERCEK);
    const { z, s } = await kontrol(arsivi(DB));
    expect(s.kaynak_nobeti).toEqual({ durum: "guncel", son_denetim: "2027-01-20", degisen: [] });
    expect(z.uyari.filter((u) => u.startsWith("nobet_") || u.startsWith("kaynagi_degisti:"))).toEqual([]);
  });
});
