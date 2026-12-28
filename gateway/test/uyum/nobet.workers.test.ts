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
  dayanakNobeti,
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
import type { SureKatalogu } from "../../src/hesap/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import surelerJson from "../../src/uretilen/sureler.json";
import aktifJson from "../manifestler/aktif.json";
import { DB, sahteBaglam, temizle } from "../arsiv/sicak-ortak";
import { dogrula } from "./nobet-ortak";

/** Gerçek katalogların dayandığı kanunlar, alıntıları maddelerinde duran uydurma metinlerle. */
const GERCEK_METINLER = Object.fromEntries(
  [...dayanilanKanunlar(kurallarJson as unknown as Katalog, surelerJson as unknown as SureKatalogu)].map(([no, maddeler]) => [
    no,
    [`UYDURMA ${no}`, ...maddeler.map((m) => `MADDE ${m.madde}- (1) Giriş cümlesi.\n${m.alintilar.map((a) => `Fıkra: ${a.alinti.replace(/\s+/g, " ")} sonu.`).join("\n")}`), "MADDE 999- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n"),
  ]),
);
/** Gerçek kataloglar, o metinler doğrulanarak yazılmış gibi. */
const GERCEK = await dogrula(kurallarJson as unknown as Katalog, GERCEK_METINLER);
const GERCEK_KANUNLAR = [...dayanilanKanunlar(GERCEK).keys()];
/** Gecenin isteği on kanuna yeter (künye ve metin); uyum kurallarının on birinci kanunu ertesi gece okunur. */
const ILK_GECE = GERCEK_KANUNLAR.slice(0, 10);
const SURELER = await dogrula(surelerJson as unknown as SureKatalogu, GERCEK_METINLER);
/** Uyum kurallarının ve süre dosyalarının kanunları. */
const HEPSI = [...dayanilanKanunlar(GERCEK, SURELER).keys()];
/** 1960 öncesi iki kanunun bilinen belgesi. */
const ESKI_SERI: Record<string, string> = { "2004": "102993", "7201": "103234" };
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
    if (islem === "mevzuat_ara") {
      const no = govde.mevzuat_no as string;
      return kunyeler(ESKI_SERI[no] === undefined ? kunye(no) : kunye(no, { kimlik: `bedesten_mevzuat:${ESKI_SERI[no]}`, tertip: "3" }));
    }
    const kimlik = govde.mevzuat_id as string;
    const metin = this.metinler[Object.keys(ESKI_SERI).find((no) => ESKI_SERI[no] === kimlik) ?? kimlik.replace(/^\D+/, "")];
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

/** İzi yazılmamış dayanak: ilk okunan metin doğrulanmış sayılır. */
const kural = (kimlik: string, tr_uri: string, alinti: string, surum = 1): Kural => ({ kimlik, surum, durum: "ajan_incelemeli", dayanaklar: [{ tr_uri, alinti, metin_sha256: null }] }) as unknown as Kural;
/** Hiç okunmamış kanunun satırdaki kaydı. */
const KAYITSIZ = { mevzuat_id: null, kunye_gunu: null, son_okuma: null, bicim: null, engel: null, maddeler: {} };
/** İzi yazılmamış dayanağın işaretteki maddesi. */
const isaretli = (neden: string) => ({ neden, metin: "" });
/** İzi yazılmamış dayanakların, başka bir metinle okunmuş maddeleri. */
const kayitli = (...maddeler: string[]) => Object.fromEntries(maddeler.map((m) => [m, { iz: "0".repeat(32), notlar: [], dipnot: 0, metin: null, dogrulanan: { "": "0".repeat(32) } }]));
const kanun = (no: string, ek = ""): string => `UYDURMA ${no}\nMADDE 1- (1) ${no} sayılı düzende kayıt beş yıl saklanır.${ek}\nMADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`;
const kuralAdi = (no: string): string => `deneme.k${no}`;
/** Her biri tek maddeye dayanan `n` kanun: 9901, 9902 … */
const NOLAR = (n: number): string[] => Array.from({ length: n }, (_, i) => String(9901 + i));
const denemeKatalogu = (n: number, surum = 1): Katalog => ({ katalog_surumu: "0123456789ab", kurallar: NOLAR(n).map((no) => kural(kuralAdi(no), `tr://kanun/${no}/m1`, `${no} sayılı düzende kayıt beş yıl saklanır`, surum)) });
const denemeKaynagi = (n: number): SahteKaynak => new SahteKaynak(Object.fromEntries(NOLAR(n).map((no) => [no, kanun(no)])));

const gercekKaynak = (): SahteKaynak => new SahteKaynak({ ...GERCEK_METINLER });

const satir = async (): Promise<NobetDurumu | null> => {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(NOBET_ADI).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as NobetDurumu);
};
/** Satırın, maddeler doğrulanmış metinle karşılaştırılmadan önceki biçimi. */
const eskiBicim = ({ surum, kanunlar }: NobetDurumu): unknown => ({
  surum,
  kanunlar: Object.fromEntries(Object.entries(kanunlar).map(([no, { engel: _e, ...k }]) => [no, { ...k, maddeler: Object.fromEntries(Object.entries(k.maddeler).map(([m, kayit]) => [m, { iz: kayit!.iz, notlar: kayit!.notlar, dipnot: kayit!.dipnot }])) }])),
  degisenler: {},
});
const satirYaz = (deger: unknown): Promise<unknown> =>
  DB.prepare("INSERT OR REPLACE INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, 'x')")
    .bind(NOBET_ADI, typeof deger === "string" ? deger : JSON.stringify(deger))
    .run();
const kota = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_yazilan_satir'").first<{ kullanilan: number }>())?.kullanilan ?? 0;

const tur = (kaynak: SahteKaynak, katalog: Katalog, an: number | SahteSaat = GECE, ortam: Env = env as unknown as Env, sureler?: SureKatalogu) =>
  kaynakNobeti(ortam, { bekci: kaynak.ucu, manifestler: AKTIF, saat: typeof an === "number" ? new SahteSaat(an) : an, katalog, ...(sureler === undefined ? {} : { sureler }) });
/** Üretimdeki tur: uyum kuralları ve süre dosyaları birlikte. */
const tamTur = (kaynak: SahteKaynak, an: number, sureler = SURELER) => tur(kaynak, GERCEK, an, env as unknown as Env, sureler);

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
  test("ilk_turda_kunye_ve_metin_yirmi_istek: on birinci kanun ertesi geceye kalır", async () => {
    expect(GERCEK_KANUNLAR).toHaveLength(11);
    const kaynak = gercekKaynak();
    expect(await tur(kaynak, GERCEK, GECE - GUN)).toBe("okundu");
    expect(kaynak.sira()).toEqual(ILK_GECE.flatMap((no) => [`ara ${no}`, `metin id${no}`]));
    expect(kaynak.cagrilar).toHaveLength(20); // gecenin istek sınırı
    const ertesi = gercekKaynak();
    expect(await tur(ertesi, GERCEK)).toBe("okundu");
    expect(ertesi.sira()).toEqual(GERCEK_KANUNLAR.slice(10).flatMap((no) => [`ara ${no}`, `metin id${no}`]));
    expect(kaynak.cagrilar[0]!.govde).toEqual({ mevzuat_no: "193", turler: ["KANUN"], boyut: 5 });
    const s = (await satir())!;
    expect(Object.keys(s.kanunlar)).toEqual(GERCEK_KANUNLAR);
    for (const no of GERCEK_KANUNLAR) expect(s.kanunlar[no]).toMatchObject({ mevzuat_id: `id${no}`, son_okuma: ILK_GECE.includes(no) ? "2027-01-19" : "2027-01-20" });
    expect(Object.values(s.kanunlar).flatMap((k) => Object.keys(k.maddeler))).toHaveLength(79);
    expect(s.degisenler).toEqual({}); // 312 alıntının hepsi maddesinde bulundu
    expect(olaylar()).toEqual([
      expect.objectContaining({ olay: "kaynak_nobeti", okunan: 10, dusen: 0, kalan: 1, istek: 20, isaretlenen: 0 }),
      expect.objectContaining({ olay: "kaynak_nobeti", okunan: 1, dusen: 0, kalan: 0, istek: 2, isaretlenen: 0 }),
    ]);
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
      "deneme.k9901": { maddeler: { "9901 m.1": isaretli("metin_degisti") }, ilk_gorulme: "2027-01-27" },
      "deneme.k9902": { maddeler: { "9902 m.1": isaretli("alinti_yok") }, ilk_gorulme: "2027-01-27" },
    };
    expect((await satir())!.degisenler).toEqual(isaretler);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, isaretlenen: 2 });
    // sonraki hafta metin aynı: kural düzeltilmedi, işaret ve ilk görülme günü durur, yeniden sayılmaz
    await tur(degisen, katalog, GECE + 14 * GUN);
    expect((await satir())!.degisenler).toEqual(isaretler);
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, isaretlenen: 0 });
  });

  test("surumu_artan_kuralin_isareti_kalir_kaldirilan_kuralinki_sonraki_yazimda_silinir", async () => {
    const [ilk, yeniSurum] = [await dogrula(denemeKatalogu(3), denemeKaynagi(3).metinler), await dogrula(denemeKatalogu(2, 9), denemeKaynagi(2).metinler)];
    const degisen = () => new SahteKaynak(Object.fromEntries(NOLAR(3).map((no) => [no, kanun(no, " Ek cümle.")])));
    await tur(degisen(), ilk);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901", "deneme.k9902", "deneme.k9903"]);
    await tur(degisen(), yeniSurum, GECE + 7 * GUN);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901", "deneme.k9902"]);
  });

  test("yeniden_dogrulanan_kural_yeniden_isaretlenirse_gun_yenilenir", async () => {
    const katalog = (ek: string) => dogrula(denemeKatalogu(1), { "9901": kanun("9901", ek) });
    const kaynak = (ek: string) => new SahteKaynak({ "9901": kanun("9901", ek) });
    await tur(kaynak(" A."), await katalog(""));
    expect((await satir())!.degisenler["deneme.k9901"]!.ilk_gorulme).toBe("2027-01-20");
    await tur(kaynak(" B."), await katalog(" A."), GECE + 7 * GUN);
    expect((await satir())!.degisenler["deneme.k9901"]).toMatchObject({ maddeler: { "9901 m.1": { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-27" });
  });

  test("bir_kuralin_birden_cok_maddesi_tek_isarette_toplanir", async () => {
    const iki: Katalog = {
      katalog_surumu: "0123456789ab",
      kurallar: [
        {
          ...kural("deneme.iki", "tr://kanun/9901/m1", "9901 sayılı düzende kayıt beş yıl saklanır"),
          istisnalar: [{ ozet: "x", dayanak: { tr_uri: "tr://kanun/9902/m1", alinti: "9902 sayılı düzende kayıt beş yıl saklanır", metin_sha256: null } }],
        } as unknown as Kural,
      ],
    };
    await tur(denemeKaynagi(2), iki);
    await tur(new SahteKaynak({ "9901": kanun("9901", " Ek cümle."), "9902": kanun("9902").replace("beş", "on") }), iki, GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { maddeler: { "9901 m.1": isaretli("metin_degisti"), "9902 m.1": isaretli("alinti_yok") }, ilk_gorulme: "2027-01-27" } });
  });
});

// --- düşen kanun -------------------------------------------------------------------------------------------------------------------

describe("süre dosyalarının kanunları", () => {
  /** `gece`: 0 = ilk gece. Dönen: o gece giden istek sayısı. */
  const geceler = async (ilk: number, sayi: number, sonra: (gece: number, bugun: string) => Promise<void> = async () => undefined): Promise<number[]> => {
    const istekler: number[] = [];
    for (let gece = 0; gece < sayi; gece++) {
      const kaynak = gercekKaynak();
      await tamTur(kaynak, ilk + gece * GUN);
      istekler.push(kaynak.cagrilar.length);
      await sonra(gece, new Date(ilk + gece * GUN + 3 * 3_600_000).toISOString().slice(0, 10));
    }
    return istekler;
  };
  const okunmayan = async (): Promise<string[]> => {
    const s = (await satir())!;
    return [...dayanilanKanunlar(GERCEK, SURELER)].filter(([no, m]) => s.kanunlar[no]!.son_okuma === null || m.some((x) => s.kanunlar[no]!.maddeler[x.madde] === undefined)).map(([no]) => no);
  };

  test("bos_satirda_ilk_tur_iki_gecede_biter", async () => {
    expect(HEPSI).toHaveLength(20);
    const kalan: string[][] = [];
    expect(await geceler(GECE, 3, async () => void kalan.push(await okunmayan()))).toEqual([20, 20, 0]);
    expect(kalan).toEqual([HEPSI.slice(10), [], []]);
    expect((await satir())!.degisenler).toEqual({}); // süre dosyalarının alıntıları da maddelerinde bulundu
  });

  test("bugunku_satirdan_iki_gecede_biter_altmis_gecede_tavan_ve_hafta_korunur", async () => {
    // canlı satır (27 Aralık 2026): uyum kurallarının on kanunu 25 Aralık'ta okunmuş, doğrulanmış metinle karşılaştırılmamış; süre dosyalarınınkiler hiç okunmamış
    const onKanun = { ...GERCEK, kurallar: GERCEK.kurallar.filter((r) => !r.dayanaklar.some((d) => d.tr_uri.startsWith("tr://kanun/5549/"))) }; // on birincisi 28 Aralık'ta eklendi
    await tur(gercekKaynak(), onKanun, Date.parse("2026-12-25T00:30:00.000Z"));
    await satirYaz(eskiBicim((await satir())!));
    const kalan: number[] = [];
    let enEski = 0;
    const istekler = await geceler(Date.parse("2026-12-28T00:30:00.000Z"), 60, async (gece, bugun) => {
      kalan.push((await okunmayan()).length);
      if (gece < 1) return;
      for (const k of Object.values((await satir())!.kanunlar)) enEski = Math.max(enEski, (Date.parse(bugun) - Date.parse(k.son_okuma!)) / GUN);
    });
    expect(istekler.slice(0, 3)).toEqual([20, 10, 0]); // hiç okunmayan on kanun (20), yeni maddesi olan üç kanun (3), karşılaştırılmamış yedi kanun (7)
    expect(kalan.slice(0, 3)).toEqual([2, 0, 0]);
    expect(Math.max(...istekler)).toBeLessThanOrEqual(NOBET_ISTEK_AZAMI);
    expect(istekler.filter((n) => n === NOBET_ISTEK_AZAMI)).toHaveLength(5); // ilk gece ve künyelerin yenilendiği iki turun (20 kanun, 40 istek) ikişer gecesi
    expect(enEski).toBe(7); // o gecelerde sığmayan kanun bir gece gecikir; eşik `NOBET_ESKI_GUN`dür
  });

  test("bilinen_belge_disinda_eski_seri_kanun_okunmaz", async () => {
    // 7201 sayılı iki ayrı kanun olabilir: numara 1960'ta yeniden başladı
    const yalniz7201: SureKatalogu = { ...SURELER, sureler: [], sayim: { ...SURELER.sayim, rejimler: [], elektronik_teblig: { ...SURELER.sayim.elektronik_teblig, vergi: [] } }, takvim: { ...SURELER.takvim, dayanaklar: [] } };
    const bos: Katalog = { katalog_surumu: "0123456789ab", kurallar: [] };
    const dene = async (...liste: MevzuatKunye[]) => {
      await temizle();
      const kaynak = gercekKaynak();
      kaynak.ozel = ({ islem }) => (islem === "mevzuat_ara" ? kunyeler(...liste) : undefined);
      const sonuc = await tur(kaynak, bos, GECE, env as unknown as Env, yalniz7201);
      return { sonuc, sira: kaynak.sira() };
    };
    const [yeniSeri, tebligat] = [kunye("7201"), kunye("7201", { kimlik: "bedesten_mevzuat:103234", tertip: "3" })];
    expect(await dene(yeniSeri, tebligat)).toEqual({ sonuc: "okundu", sira: ["ara 7201", "metin 103234"] });
    expect(await dene(yeniSeri)).toEqual({ sonuc: "atlandi", sira: ["ara 7201"] });
  });

  test("sure_dosyasinin_maddesi_degisince_isaretlenir_yeni_metne_gore_dogrulaninca_kalkar", async () => {
    await geceler(GECE, 2);
    const yeni = gercekKaynak();
    yeni.metinler["4857"] = yeni.metinler["4857"]!.replace("Giriş cümlesi.", "Giriş cümlesi. (Ek cümle:1/2/2027-9999/3 md.) Süre iki kat uygulanır.");
    await tamTur(yeni, GECE + 8 * GUN);
    const isaretler = (await satir())!.degisenler;
    expect(Object.keys(isaretler).sort()).toEqual(["sure:ise_iade_arabuluculuk", "sure:ise_iade_davasi"]);
    expect(isaretler["sure:ise_iade_davasi"]).toEqual({ maddeler: { "4857 m.20": { neden: "metin_degisti", metin: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown } }, ilk_gorulme: "2027-01-28" });
    // yalnız günü ve sürümü ilerleyen dosyanın işareti durur; yeni metne göre doğrulananınki düşer, ötekininki durur
    const iseIade = (ek: (d: SureKatalogu["sureler"][number]["dayanaklar"][number]) => object): SureKatalogu => ({ ...SURELER, sureler: SURELER.sureler.map((s) => (s.sure === "ise_iade_davasi" ? { ...s, surum: 99, dayanaklar: s.dayanaklar.map((d) => (d.tr_uri.includes("/4857/") ? { ...d, ...ek(d) } : d)) } : s)) });
    await tamTur(yeni, GECE + 15 * GUN, iseIade(() => ({ dogrulama_tarihi: "2027-01-29" })));
    expect(Object.keys((await satir())!.degisenler).sort()).toEqual(["sure:ise_iade_arabuluculuk", "sure:ise_iade_davasi"]);
    const { sureler } = await dogrula(SURELER, yeni.metinler);
    const yeniIz = sureler.find((s) => s.sure === "ise_iade_davasi")!.dayanaklar.find((d) => d.tr_uri.includes("/4857/"))!.metin_sha256;
    await tamTur(yeni, GECE + 22 * GUN, iseIade(() => ({ metin_sha256: yeniIz })));
    expect(Object.keys((await satir())!.degisenler)).toEqual(["sure:ise_iade_arabuluculuk"]);
  });
});

// Uyum kuralı ve süre dosyası aynı yoldan izlenir: her sınama ikisiyle de koşar
describe.each<["kural" | "süre"]>([["kural"], ["süre"]])("doğrulanmış metinle karşılaştırma (%s)", (yol) => {
  type Ek = { surum?: number; gun?: string };
  /** 9901 ve 9902'nin birinci maddelerine dayanan tek kayıt; `a` ve `b`: maddelerin doğrulandığı günkü ekleri. */
  const dayanan = async (a = "", b = "", { surum = 1, gun = "2026-12-15" }: Ek = {}): Promise<{ katalog: Katalog; sureler: SureKatalogu }> => {
    const dayanaklar = ["9901", "9902"].map((no) => ({ tr_uri: `tr://kanun/${no}/m1`, alinti: `${no} sayılı düzende kayıt beş yıl saklanır`, dogrulama_tarihi: gun }));
    const kurallar = yol === "kural" ? [{ kimlik: "deneme.iki", surum, durum: "ajan_incelemeli", dayanaklar } as unknown as Kural] : [];
    const sureler = yol === "süre" ? [{ ...SURELER.sureler[0]!, sure: "cayma", surum, dayanaklar } as unknown as SureKatalogu["sureler"][number]] : [];
    return dogrula(
      { katalog: { katalog_surumu: "0123456789ab", kurallar }, sureler: { ...SURELER, sureler, sayim: { ...SURELER.sayim, rejimler: [], elektronik_teblig: { genel: [], vergi: [] } }, takvim: { ...SURELER.takvim, dayanaklar: [] } } },
      { "9901": kanun("9901", a), "9902": kanun("9902", b) },
    );
  };
  const KIMLIK = yol === "kural" ? "deneme.iki" : "sure:cayma";
  type Dayanan = Awaited<ReturnType<typeof dayanan>>;
  const gece = (n: number, { katalog, sureler }: Dayanan, a = "", b = "", kaynak = new SahteKaynak({ "9901": kanun("9901", a), "9902": kanun("9902", b) })) => tur(kaynak, katalog, GECE + n * GUN, env as unknown as Env, sureler);
  const isaretliler = async (): Promise<string[]> => Object.keys((await satir())!.degisenler[KIMLIK]?.maddeler ?? {});

  test("ilk_okumada_dogrulanan_metinden_farkli_madde_isaretlenir", async () => {
    // inceleme I-1: alıntı yerinde, maddenin sonuna yeni süre eklenmiş; önceki okuma yok
    await gece(0, await dayanan(), " (Ek cümle: 1/2/2027-9999/3 md.) Ticari işlerde bu süre bir haftadır.");
    expect((await satir())!.degisenler[KIMLIK]).toMatchObject({ maddeler: { "9901 m.1": { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-20" });
    expect(await isaretliler()).toEqual(["9901 m.1"]);
  });

  test("karsilastirilmadan_saklanmis_iz_ertesi_gece_karsilastirilir", async () => {
    // canlı satır: maddeler okunmuş, izleri var, doğrulanan metinle karşılaştırılmamış
    const d = await dayanan();
    await gece(0, d, " Ek cümle.");
    await satirYaz(eskiBicim((await satir())!));
    expect(await gece(1, d, " Ek cümle.")).toBe("okundu");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
    for (const n of [2, 3, 4, 5]) expect(await gece(n, d, " Ek cümle."), String(n)).toBe("okundu"); // yeni işaretin yeniden okumaları; satırda duran `teyit` yüzünden ilki birinci gecedir
    expect(await gece(6, d, " Ek cümle.")).toBe("guncel"); // karşılaştırılan madde haftasını bekler
  });

  test("yeniden_dogrulamadan_sonraki_degisiklik_kacmaz", async () => {
    // inceleme I-1: okuma 20 Ocak, doğrulama 25 Ocak, değişiklik 26 Ocak, okuma 27 Ocak
    const yeni = await dayanan(" Ek cümle.", "", { surum: 2, gun: "2027-01-25" });
    await gece(0, await dayanan());
    await gece(7, yeni, " Ek cümle. Sonradan eklenen cümle.");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
    // doğrulanan metnin kendisi işaret doğurmaz
    await temizle();
    await gece(0, await dayanan());
    await gece(7, yeni, " Ek cümle.");
    expect(await isaretliler()).toEqual([]);
  });

  test("yeniden_dogrulanan_madde_haftayi_beklemez", async () => {
    await gece(0, await dayanan());
    const kaynak = new SahteKaynak({ "9901": kanun("9901", " Ek cümle."), "9902": kanun("9902") });
    expect(await gece(1, await dayanan(" Ek cümle.", "", { surum: 2 }), "", "", kaynak)).toBe("okundu");
    expect(kaynak.sira()).toEqual(["metin id9901"]); // metni aynı kalan 9902 sırasını bekler
  });

  test("gun_ya_da_surum_ilerlese_de_iz_ayniysa_isaret_kalir", async () => {
    // inceleme I-3: sabit metin kaynaktan geri; doğrulama aynı eski metni bulup yalnız günü ve sürümü ilerletti
    await gece(0, await dayanan());
    await gece(7, await dayanan(), " Ek cümle.");
    const damgali = await dayanan("", "", { surum: 9, gun: "2027-02-10" });
    const soru = ["9901", "9902"].map((no) => ({ tr_uri: `tr://kanun/${no}/m1`, metin_sha256: (yol === "kural" ? damgali.katalog.kurallar : damgali.sureler.sureler)[0]!.dayanaklar[Number(no) - 9901]!.metin_sha256 }));
    const degisen = async (d: Dayanan) => dayanakNobeti(JSON.stringify(await satir()), soru as never, d.katalog, d.sureler).degisen.map((m) => m.ad);
    expect(await degisen(damgali)).toEqual(["9901 m.1"]);
    await gece(14, damgali, " Ek cümle.");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
    // izi yenilenen maddenin işareti düşer
    expect(await degisen(await dayanan(" Ek cümle."))).toEqual([]);
  });

  test("baska_maddenin_eski_isareti_yeni_degisikligi_gizlemez", async () => {
    // 9901'in işareti dururken 9902 yeniden doğrulandı, sonra değişti
    const sonra = await dayanan("", " Ek B.", { surum: 2, gun: "2027-01-29" });
    await gece(0, await dayanan());
    await gece(7, await dayanan(), " Ek A.");
    await gece(14, sonra, " Ek A.", " Ek B.");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
    for (const n of [21, 28]) {
      await gece(n, sonra, " Ek A.", " Ek B. Sonradan eklenen.");
      expect(await isaretliler(), String(n)).toEqual(["9901 m.1", "9902 m.1"]);
    }
  });

  test("iki_degisikligin_arasinda_yapilan_dogrulama_ikincisini_gormus_sayilmaz", async () => {
    const hesaplanin = async (d: Dayanan) => dayanakNobeti(JSON.stringify(await satir()), (yol === "kural" ? d.katalog.kurallar : d.sureler.sureler)[0]!.dayanaklar, d.katalog, d.sureler);
    await gece(0, await dayanan());
    await gece(7, await dayanan(), " Ek A.");
    await gece(14, await dayanan(), " Başka A.");
    // ilk değişikliğe göre doğrulandı: işaret, madde yeniden okunmadan da durur
    const arada = await dayanan(" Ek A.", "", { surum: 2, gun: "2027-02-04" });
    expect((await hesaplanin(arada)).degisen).toMatchObject([{ ad: "9901 m.1" }]);
    await gece(15, arada, " Başka A.");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
    // son metne göre doğrulandı: işaret, okuma beklenmeden düşer ve madde o gün görülmüş sayılır
    expect(await hesaplanin(await dayanan(" Başka A."))).toEqual({ degisen: [], okumalar: ["2027-02-04", "2027-02-03"], okunamadi: false });
  });

  test("kaldirilan_madde_yeniden_dogrulanana_kadar_isaretlidir", async () => {
    const d = await dayanan();
    const maddesiz = () => new SahteKaynak({ "9901": "UYDURMA 9901\nMADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "9902": kanun("9902") });
    // kanunun başka bir maddesi bulunmalı, yoksa metin okunmamış sayılır
    const ikinci = { tr_uri: "tr://kanun/9901/m2", alinti: "Cumhurbaşkanı yürütür", metin_sha256: null };
    ((yol === "kural" ? d.katalog.kurallar : d.sureler.sureler)[0]!.dayanaklar as unknown[]).push(ikinci);
    await gece(0, d);
    for (const n of [7, 14]) {
      await gece(n, d, "", "", maddesiz());
      expect((await satir())!.degisenler[KIMLIK], String(n)).toMatchObject({ maddeler: { "9901 m.1": { neden: "madde_yok" } }, ilk_gorulme: "2027-01-27" });
    }
  });

  test("dogrulanan_metne_donen_maddenin_isareti_ilk_okumada_konmus_olsa_da_kalkar", async () => {
    // inceleme M-1: ilk gece metin bozuk geldi
    const d = await dayanan();
    const bozuk = new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "beşyıl"), "9902": kanun("9902", " Yarım kalan") });
    await gece(0, d, "", "", bozuk);
    expect(await isaretliler()).toEqual(["9901 m.1", "9902 m.1"]);
    await gece(7, d);
    expect((await satir())!.degisenler).toEqual({});
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, isaretlenen: 0 });
  });

  test("elle_bakilmis_isaret_madde_yeniden_degisene_kadar_gorunmez", async () => {
    // docs/uyum-bakim.md §4: kuralı etkilemediği görülen değişikliğin işaretine `bakildi` yazılır
    const d = await dayanan();
    const gorunen = async () => dayanakNobeti(JSON.stringify(await satir()), (yol === "kural" ? d.katalog.kurallar : d.sureler.sureler)[0]!.dayanaklar, d.katalog, d.sureler).degisen.map((m) => m.ad);
    await gece(0, d, " Ek cümle.");
    expect(await gorunen()).toEqual(["9901 m.1"]);
    await DB.prepare(`UPDATE is_durumu SET deger_json = json_set(deger_json, '$.degisenler.' || json_quote('${KIMLIK}') || '.maddeler.' || json_quote('9901 m.1') || '.bakildi', json('true')) WHERE ad = 'nobet:uyum'`).run();
    expect(await gorunen()).toEqual([]);
    await gece(7, d, " Ek cümle.");
    expect([await gorunen(), await isaretliler()]).toEqual([[], ["9901 m.1"]]);
    expect(await gece(8, d, " Ek cümle.")).toBe("guncel");
    await gece(14, d, " Ek cümle. İkinci ek.");
    expect(await gorunen()).toEqual(["9901 m.1"]);
    // alıntının kaybolması her zaman görünür
    await satirYaz(JSON.stringify(await satir()).replace('"neden":"metin_degisti"', '"neden":"metin_degisti","bakildi":true'));
    await gece(21, d, "", "", new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl"), "9902": kanun("9902") }));
    expect(await gorunen()).toEqual(["9901 m.1"]);
  });

  test("silinen_isaret_ertesi_gece_geri_konur", async () => {
    const d = await dayanan();
    await gece(0, d, " Ek cümle.");
    await satirYaz({ ...(await satir())!, degisenler: {} });
    expect(await gece(1, d, " Ek cümle.")).toBe("okundu");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
  });

  test("degismis_maddeye_yeni_dayanan_kural_da_isaretlenir", async () => {
    const [d, yeni] = [await dayanan(), await dogrula(denemeKatalogu(1), denemeKaynagi(1).metinler)];
    await gece(0, d, " Ek cümle.");
    await gece(1, { ...d, katalog: { ...d.katalog, kurallar: [...d.katalog.kurallar, ...yeni.kurallar] } }, " Ek cümle.");
    expect(Object.keys((await satir())!.degisenler).sort()).toEqual([KIMLIK, "deneme.k9901"].sort());
  });

  test("okunamayan_isaret_kaybolmaz", async () => {
    // işaret bozulmuş, maddenin kaydı sağlam: fark kayıttan bellidir, kanun ertesi gece okunur
    const d = await dayanan();
    await gece(0, d, " Ek cümle.");
    await satirYaz({ ...(await satir())!, degisenler: { [KIMLIK]: "başka biçim" } });
    await gece(1, d, " Ek cümle.");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
  });
});

test("izin_gormedigi_sayi_degisikligi_isaretli_kalir", async () => {
  // «Süre 15 gündür» → «Süre (…)[15] gündür»: arama metni ikisini aynı yazar, doğrulanan metnin izi de tutar
  const kaynak = (sure: string) => new SahteKaynak({ "9901": kanun("9901", ` Süre ${sure} gündür.`) });
  const katalog = await dogrula(denemeKatalogu(1), kaynak("15").metinler);
  await tur(kaynak("15"), katalog);
  for (const hafta of [1, 2]) {
    await tur(kaynak("(…)[15]"), katalog, GECE + hafta * 7 * GUN);
    expect(Object.keys((await satir())!.degisenler), String(hafta)).toEqual(["deneme.k9901"]);
  }
  await tur(kaynak("15"), katalog, GECE + 21 * GUN);
  expect((await satir())!.degisenler).toEqual({});
});

test("dipnotlar_ne_kadar_kayarsa_kaysin_isaret_cikmaz", async () => {
  // doğrulanan metnin izi en çok on kaymayı tanır (`izTutuyor`); önceki okumanın izi numaraya bakmaz
  const kaynak = (n: number) => new SahteKaynak({ "9901": kanun("9901", `[${n}] Usul yönetmelikle belirlenir.[${n + 1}]`) });
  const katalog = await dogrula(denemeKatalogu(1), kaynak(20).metinler);
  for (const [hafta, n] of [20, 28, 36, 60].entries()) await tur(kaynak(n), katalog, GECE + hafta * 7 * GUN);
  expect((await satir())!.degisenler).toEqual({});
  expect((await satir())!.kanunlar["9901"]!.son_okuma).toBe("2027-02-10");
});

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

  test("maddenin_agir_nedeni_ve_isaretin_gunu_kalir", async () => {
    // alıntı ikinci hafta kayboldu, üçüncü hafta geri geldi ama metin ilk hâline dönmedi
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    await tur(new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") }), katalog, GECE + 7 * GUN);
    await tur(new SahteKaynak({ "9901": kanun("9901", " Kayıt yurt içinde tutulur.") }), katalog, GECE + 14 * GUN);
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": { maddeler: { "9901 m.1": isaretli("alinti_yok") }, ilk_gorulme: "2027-01-27" } });
  });

  test("madde_eski_metnine_donerse_isaret_o_madde_icin_kalkar", async () => {
    const iki: Katalog = {
      katalog_surumu: "0123456789ab",
      kurallar: [{ ...kural("deneme.iki", "tr://kanun/9901/m1", "9901 sayılı düzende kayıt beş yıl saklanır"), istisnalar: [{ ozet: "x", dayanak: { tr_uri: "tr://kanun/9902/m1", alinti: "9902 sayılı düzende kayıt beş yıl saklanır", metin_sha256: null } }] } as unknown as Kural],
    };
    const [asil1, asil2] = [kanun("9901"), kanun("9902")];
    const hafta = (n: number, m1: string, m2: string) => tur(new SahteKaynak({ "9901": m1, "9902": m2 }), iki, GECE + n * 7 * GUN);
    await hafta(0, asil1, asil2);
    await hafta(1, asil1.replace("beş yıl", "on yıl"), kanun("9902", " Ek hüküm."));
    expect(Object.keys((await satir())!.degisenler["deneme.iki"]!.maddeler)).toEqual(["9901 m.1", "9902 m.1"]);
    await hafta(2, asil1, kanun("9902", " Ek hüküm."));
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { maddeler: { "9902 m.1": isaretli("metin_degisti") }, ilk_gorulme: "2027-01-27" } });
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
    expect((await satir())!.degisenler).toEqual({ "deneme.iki": { maddeler: { "9901 m.2": isaretli("madde_yok") }, ilk_gorulme: "2027-01-27" } });
    await tur(metin(m1), katalog, GECE + 14 * GUN); // madde hâlâ yok: saklanan eski iz «döndü» sanılmaz
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.iki"]);
    await tur(metin(m1, m2), katalog, GECE + 21 * GUN);
    expect((await satir())!.degisenler).toEqual({});
  });

  test("ilk_okumada_kaybolan_alintinin_isareti_metin_duzelince_kalkar", async () => {
    // inceleme M-1: karşılaştırılacak metin önceki okuma değil, kuralın yazıldığı metindir
    const katalog = await dogrula(denemeKatalogu(1), denemeKaynagi(1).metinler);
    await tur(new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") }), katalog);
    expect((await satir())!.degisenler).toMatchObject({ "deneme.k9901": { maddeler: { "9901 m.1": { neden: "alinti_yok" } }, ilk_gorulme: "2027-01-20" } });
    await tur(denemeKaynagi(1), katalog, GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({});
  });

  test("kural_duzeltildikten_sonra_okunan_yeni_metin_isaret_dogurmaz", async () => {
    // docs/uyum-bakim.md §1: kural değişikliğin yürürlük gününde yayımlanır, nöbet ertesi gece okur
    const katalog = (sure: string): Promise<Katalog> =>
      dogrula({ katalog_surumu: "0123456789ab", kurallar: [kural("deneme.k9901", "tr://kanun/9901/m1", `9901 sayılı düzende kayıt ${sure} yıl saklanır`)] }, { "9901": kanun("9901").replace("beş yıl", `${sure} yıl`) });
    await tur(denemeKaynagi(1), await katalog("beş"));
    await tur(new SahteKaynak({ "9901": kanun("9901").replace("beş yıl", "on yıl") }), await katalog("on"), GECE + 7 * GUN);
    expect((await satir())!.degisenler).toEqual({});
    await tur(new SahteKaynak({ "9901": kanun("9901", " Ek hüküm.").replace("beş yıl", "on yıl") }), await katalog("on"), GECE + 14 * GUN);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]);
  });

  test("ek_ve_gecici_madde_adiyla_yazilir", async () => {
    const metin = "UYDURMA 9901\nMADDE 1- (1) Asıl hüküm.\nEK MADDE 4- (1) Ek hüküm.\nGEÇİCİ MADDE 2- (1) Geçici hüküm.\nMADDE 5- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const katalog: Katalog = { katalog_surumu: "0123456789ab", kurallar: [kural("deneme.ek", "tr://kanun/9901/ek-m4", "kaybolan alıntı"), kural("deneme.gecici", "tr://kanun/9901/gecici-m2", "kaybolan alıntı")] };
    await tur(new SahteKaynak({ "9901": metin }), katalog);
    const { degisenler } = (await satir())!;
    expect([degisenler["deneme.ek"]!.maddeler, degisenler["deneme.gecici"]!.maddeler].map((m) => Object.keys(m))).toEqual([["9901 ek m.4"], ["9901 geçici m.2"]]);
  });
});

describe("işareti yeni konan kanun", () => {
  // dar inceleme D-1: tek gecelik bozuk metin, süreleri bir hafta durduruyordu
  const bozukKaynak = (n: number, bozuklar: readonly string[]): SahteKaynak => new SahteKaynak(Object.fromEntries(NOLAR(n).map((no) => [no, bozuklar.includes(no) ? kanun(no).replace("beş yıl", "on yıl") : kanun(no)])));
  const isaretliler = async (): Promise<string[]> => Object.values((await satir())!.degisenler).flatMap((i) => Object.keys(i.maddeler)).sort();

  test("bir_gece_bozuk_gelen_metnin_isareti_ertesi_gece_kalkar", async () => {
    const DAYANAKLAR = SURELER.sureler.flatMap((s) => s.dayanaklar);
    const duran = async () => dayanakNobeti(JSON.stringify(await satir()), [...DAYANAKLAR, { tr_uri: "tr://kanun/2429/m2", metin_sha256: null }], GERCEK, SURELER).degisen.map((m) => m.ad);
    for (const gece of [0, 1]) await tamTur(gercekKaynak(), GECE + gece * GUN);
    expect(await duran()).toEqual([]);
    const okundu = (await satir())!.kanunlar["2429"]!.son_okuma!;
    const hafta = Math.round((Date.parse(okundu) - Date.parse("2027-01-20")) / GUN) + 7;
    const bozuk = gercekKaynak();
    bozuk.metinler["2429"] = GERCEK_METINLER["2429"]!.replace(/(MADDE 2- .*\nFıkra: \S+) \S+/u, "$1");
    expect(bozuk.metinler["2429"]).not.toBe(GERCEK_METINLER["2429"]);
    await tamTur(bozuk, GECE + hafta * GUN);
    expect(await duran()).toEqual(["2429 m.2"]);
    const ertesi = gercekKaynak();
    await tamTur(ertesi, GECE + (hafta + 1) * GUN);
    expect(ertesi.sira().filter((x) => x.endsWith("2429"))).toEqual(["metin id2429"]);
    expect([await duran(), (await satir())!.degisenler]).toEqual([[], {}]);
    // olağan sırasına döndü
    const sonraki = gercekKaynak();
    await tamTur(sonraki, GECE + (hafta + 2) * GUN);
    expect(sonraki.sira().filter((x) => x.endsWith("2429"))).toEqual([]);
  });

  /** `n` kanunluk katalogla `bas`tan `son`a (son hariç) her gece bir tur; geceye göre bozuk kanunlar. Gecelerin istekleri. */
  const kosu = async (n: number, bas: number, son: number, bozuklar: (gece: number) => readonly string[], katalog = denemeKatalogu(n), sonra: (gece: number) => Promise<void> = async () => undefined): Promise<string[][]> => {
    const istekler: string[][] = [];
    for (let gece = bas; gece < son; gece++) {
      const kaynak = bozukKaynak(n, bozuklar(gece));
      await tur(kaynak, katalog, GECE + gece * GUN);
      istekler.push(kaynak.sira());
      await sonra(gece);
    }
    return istekler;
  };

  test("iki_gece_bozuk_gelen_metnin_isareti_duzeldigi_gece_kalkar", async () => {
    await kosu(2, 0, 1, () => []);
    const isaretler: string[][] = [];
    const geceler = await kosu(2, 7, 12, (gece) => (gece < 9 ? ["9901"] : []), undefined, async () => void isaretler.push(await isaretliler()));
    expect(isaretler).toEqual([["9901 m.1"], ["9901 m.1"], [], [], []]);
    expect(geceler).toEqual([["metin id9901", "metin id9902"], ["metin id9901"], ["metin id9901"], [], []]); // düzelince olağan sırasına döner
    expect((await satir())!.kanunlar["9901"]).not.toHaveProperty("teyit");
    expect((await satir())!.kanunlar["9901"]).not.toHaveProperty("teyit_gece");
  });

  test("hep_farkli_gelen_kanun_bes_gece_daha_okunur_sonra_haftalik_sirasina_doner", async () => {
    await kosu(2, 0, 1, () => []);
    const geceler = await kosu(2, 7, 28, () => ["9901"], undefined, async (gece) => expect(await isaretliler(), String(gece)).toEqual(["9901 m.1"]));
    const okunan = (no: string) => geceler.flatMap((g, i) => (g.includes(`metin id${no}`) ? [i + 7] : []));
    expect(okunan("9901")).toEqual([7, 8, 9, 10, 11, 12, 19, 26]); // duran işaret yeni bir dizi başlatmaz
    expect(okunan("9902")).toEqual([7, 14, 21]);
    expect((await satir())!.degisenler[kuralAdi("9901")]!.ilk_gorulme).toBe("2027-01-27");
  });

  test("sayaci_olmayan_eski_satir_okunur", async () => {
    await kosu(1, 0, 1, () => []);
    await kosu(1, 7, 8, () => ["9901"]);
    const s = (await satir())!;
    expect(s.kanunlar["9901"]).toMatchObject({ teyit: true });
    delete (s.kanunlar["9901"] as Record<string, unknown>)["teyit_gece"];
    await satirYaz(s);
    expect((await kosu(1, 8, 15, () => ["9901"])).map((g) => g.length)).toEqual([1, 1, 1, 1, 1, 0, 0]);
  });

  test("elle_bakilmis_isaret_kanunu_her_gece_okutmaz", async () => {
    await kosu(1, 0, 1, () => []);
    const degisik = () => new SahteKaynak({ "9901": kanun("9901", " Kayıt yurt içinde tutulur.") });
    await tur(degisik(), denemeKatalogu(1), GECE + 7 * GUN);
    const s = (await satir())!;
    s.degisenler[kuralAdi("9901")]!.maddeler["9901 m.1"]!.bakildi = true;
    await satirYaz(s);
    const istekler: number[] = [];
    for (const gece of [8, 9, 10]) {
      const kaynak = degisik();
      await tur(kaynak, denemeKatalogu(1), GECE + gece * GUN);
      istekler.push(kaynak.cagrilar.length);
    }
    expect(istekler).toEqual([1, 0, 0]);
  });

  test("once_hic_okunmamis_sonra_kuskulu_sonra_haftalik_kanun_okunur", async () => {
    const uc = denemeKatalogu(3);
    // 9901 kuşkulu, 9902 haftası dolmuş, 9903 listeye yeni girmiş
    const ikisi: Katalog = { ...uc, kurallar: uc.kurallar.slice(0, 2) };
    await kosu(3, 0, 1, () => [], { ...uc, kurallar: uc.kurallar.slice(1, 2) });
    await kosu(3, 1, 2, () => [], ikisi);
    const s = (await satir())!;
    s.kanunlar["9901"]!.son_okuma = "2027-01-19"; // haftası 9902'ninkinden önce dolar
    await satirYaz(s);
    await kosu(3, 6, 7, () => ["9901"], ikisi);
    expect(await kosu(3, 7, 8, () => ["9901"], uc)).toEqual([["ara 9903", "metin id9903", "metin id9901", "metin id9902"]]);
  });

  test("kuskulu_kanunlar_tavani_doldursa_da_obur_kanunlar_iki_haftayi_asmaz", async () => {
    // yirmi kanun yedinci geceden sonra hep bozuk: haftası dolan beş sağlam kanun, dizi bitene kadar bekler
    const saglamlar = NOLAR(25).slice(20);
    let enEski = 0;
    const geceler = await kosu(25, 0, 60, (gece) => (gece < 7 ? [] : NOLAR(20)), undefined, async (gece) => {
      if (gece < 2) return;
      const { kanunlar } = (await satir())!;
      for (const no of saglamlar) enEski = Math.max(enEski, gece - Math.round((Date.parse(kanunlar[no]!.son_okuma!) - Date.parse("2027-01-20")) / GUN));
    });
    expect(Math.max(...geceler.map((g) => g.length))).toBe(NOBET_ISTEK_AZAMI);
    expect(enEski).toBeGreaterThan(7);
    expect(enEski).toBeLessThan(NOBET_ESKI_GUN);
  });

  describe("kuralın metninin kaynakta son görüldüğü gün", () => {
    const AD = "9901 m.1";
    const [ESKI, YENI] = [kanun("9901"), kanun("9901", " (Ek cümle: 21/1/2027-9999/3 md.) Ticari kayıtta bu süre on yıldır.")];
    const MADDESIZ = "UYDURMA 9901\nMADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    /** `m1`: 9901 m.1'e, `m2`: m.2'ye dayanan kural. */
    const katalog: Katalog = { ...denemeKatalogu(1), kurallar: [...denemeKatalogu(1).kurallar, kural("deneme.yurutme", "tr://kanun/9901/m2", "Cumhurbaşkanı yürütür")] };
    const oku = (metin: string, gece: number, k = katalog) => tur(new SahteKaynak({ "9901": metin }), k, GECE + gece * GUN);
    const degisen = async (k = katalog) => dayanakNobeti(JSON.stringify(await satir()), k.kurallar.flatMap((x) => x.dayanaklar), k, SURELER).degisen;

    test.each<[string, string[]]>([
      ["notsuz bozuk", [ESKI.replace("beş yıl", "beşyıl"), ESKI.replace(" yıl saklanır", "")]],
      ["notuyla değişmiş", [YENI, YENI]],
      ["metinde bulunamayan", [MADDESIZ, MADDESIZ]],
    ])("farkli_okunan_maddede_saklanir_metin_donunce_silinir: %s", async (_ad, [yedinci, sekizinci]) => {
      await oku(ESKI, 0);
      expect(await degisen()).toEqual([]);
      await oku(yedinci!, 7);
      expect(await degisen()).toEqual([{ ad: AD, okuma: "2027-01-27", gorulme: "2027-01-20" }]);
      await oku(sekizinci!, 8);
      expect(await degisen()).toEqual([{ ad: AD, okuma: "2027-01-28", gorulme: "2027-01-20" }]); // ikinci farklı okuma günü ilerletmez
      await oku(ESKI, 15);
      expect(await degisen()).toEqual([]);
      for (const m of Object.values((await satir())!.kanunlar["9901"]!.maddeler)) expect(m).not.toHaveProperty("gorulme");
    });

    test("metni_hic_gorulmemis_ya_da_alani_olmayan_satirda_gun_bilinmez", async () => {
      const dogrulanmis = await dogrula(katalog, { "9901": ESKI });
      await oku(YENI, 0, dogrulanmis);
      expect(await degisen(dogrulanmis)).toEqual([{ ad: AD, okuma: "2027-01-20", gorulme: null }]);
      await temizle();
      await oku(ESKI, 0);
      await oku(YENI, 7);
      const s = (await satir())!;
      delete s.kanunlar["9901"]!.maddeler["1"]!.gorulme;
      await satirYaz(s);
      await oku(YENI, 8);
      expect(await degisen()).toEqual([{ ad: AD, okuma: "2027-01-28", gorulme: null }]);
    });

    test("dayanilan_maddelerin_hicbirini_tasimayan_metinden_sonra_da_madde_degismis_sayilir", async () => {
      // tek maddesine dayanılan kanunda (657 m.99, 4857 m.20, 7036 m.9, 7201 m.7/A) madde kalkınca metin «okunamadı» sayılır, işaret konmaz
      const tek = denemeKatalogu(1);
      const soru = async () => dayanakNobeti(JSON.stringify(await satir()), tek.kurallar.flatMap((x) => x.dayanaklar), tek, SURELER);
      await oku(ESKI, 0, tek);
      await oku(MADDESIZ, 7, tek);
      await oku(MADDESIZ, 8, tek);
      expect((await satir())!.degisenler).toEqual({});
      expect((await soru()).degisen).toEqual([{ ad: AD, okuma: "2027-01-27", gorulme: "2027-01-20" }]);
      // ardından gelen kaynak hatası onu silmez, madde yeniden görülünce kalkar
      const dusen = () => Object.assign(new SahteKaynak({ "9901": ESKI }), { ozel: () => hata("http_503") });
      await tur(dusen(), tek, GECE + 9 * GUN);
      expect((await soru()).degisen).toEqual([{ ad: AD, okuma: "2027-01-27", gorulme: "2027-01-20" }]);
      await oku(ESKI, 10, tek);
      expect(await soru()).toEqual({ degisen: [], okumalar: ["2027-01-30"], okunamadi: false });
      // yalnız kaynak hatası ya da yarım metin farklı okumak değildir
      await tur(dusen(), tek, GECE + 17 * GUN);
      await oku(ESKI.split("\n").slice(0, 2).join("\n"), 18, tek);
      expect((await satir())!.kanunlar["9901"]!.dusme!.neden).toBe("metin_yarim");
      expect(await soru()).toEqual({ degisen: [], okumalar: ["2027-01-30"], okunamadi: false });
    });

    test("gun_kuralin_kendi_metninindir", async () => {
      // aynı maddeye iki metinle dayanılıyor: biri yeni metne göre doğrulanmış
      const [eski, yeni] = [await dogrula(denemeKatalogu(1), { "9901": ESKI }), await dogrula(denemeKatalogu(1), { "9901": YENI })];
      const iki: Katalog = { ...eski, kurallar: [...eski.kurallar, { ...yeni.kurallar[0]!, kimlik: "deneme.yeni" }] };
      await oku(ESKI, 0, iki);
      await oku(YENI, 7, iki);
      expect(await degisen(iki)).toEqual([{ ad: AD, okuma: "2027-01-27", gorulme: "2027-01-20" }]);
    });
  });

  test("ayni_gece_cok_kanun_isaretlenirse_tavan_korunur", async () => {
    const katalog = denemeKatalogu(25);
    const geceler = await kosu(25, 0, 11, () => NOLAR(25), katalog);
    expect(geceler.map((g) => g.length)).toEqual([20, 20, 20, 20, 20, 20, 20, 15, 10, 10, 0]); // hiç okunmamış kanun önce gelir; her kanun altı kez okunur
    expect(geceler.flat().filter((x) => x.startsWith("metin")).toSorted()).toEqual(NOLAR(25).flatMap((no) => Array.from({ length: 6 }, () => `metin id${no}`)));
    expect(await isaretliler()).toHaveLength(25);
  });

  test("kuralin_baska_kanundaki_eski_isareti_yeniden_okumayi_engellemez", async () => {
    // işaretin günü kural başınadır: 657 m.99'da bakılmış işaret dururken 2429 m.2 bozuk gelebilir
    const iki = denemeKatalogu(2);
    const katalog = { ...iki, kurallar: [{ ...iki.kurallar[0]!, dayanaklar: iki.kurallar.flatMap((k) => k.dayanaklar) }] } as Katalog;
    for (const gece of [0, 1]) await tur(bozukKaynak(2, ["9901"]), katalog, GECE + gece * GUN);
    await tur(bozukKaynak(2, ["9901", "9902"]), katalog, GECE + 8 * GUN);
    expect(await isaretliler()).toEqual(["9901 m.1", "9902 m.1"]);
    const ertesi = bozukKaynak(2, ["9901"]);
    await tur(ertesi, katalog, GECE + 9 * GUN);
    expect(ertesi.sira()).toContain("metin id9902");
    expect(await isaretliler()).toEqual(["9901 m.1"]);
  });

  test("ikinci_okuma_duserse_sonraki_gece_yeniden_denenir", async () => {
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    await tur(bozukKaynak(1, ["9901"]), katalog, GECE + 7 * GUN);
    const dusen = denemeKaynagi(1);
    dusen.ozel = () => hata("http_5xx");
    await tur(dusen, katalog, GECE + 8 * GUN);
    expect([dusen.sira(), await isaretliler()]).toEqual([["metin id9901"], ["9901 m.1"]]);
    await tur(denemeKaynagi(1), katalog, GECE + 9 * GUN);
    expect(await isaretliler()).toEqual([]);
  });

  test("dusen_deneme_de_bes_geceye_sayilir", async () => {
    const katalog = denemeKatalogu(1);
    await tur(denemeKaynagi(1), katalog);
    await tur(bozukKaynak(1, ["9901"]), katalog, GECE + 7 * GUN);
    const istekler: number[] = [];
    for (let gece = 8; gece < 15; gece++) {
      const dusen = denemeKaynagi(1);
      dusen.ozel = () => hata("http_503");
      await tur(dusen, katalog, GECE + gece * GUN);
      istekler.push(dusen.cagrilar.length);
    }
    expect(istekler).toEqual([1, 1, 1, 1, 1, 0, 1]); // sonra haftalık sırası (son okumadan yedi gün)
    expect(await isaretliler()).toEqual(["9901 m.1"]);
  });
});

describe("düşen kanun", () => {
  test("bir_sey_degismediyse_satir_yeniden_yazilmaz", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const dusen = denemeKaynagi(2);
    dusen.ozel = () => hata("kaynak_hatasi");
    expect(await tur(dusen, katalog, GECE + 7 * GUN)).toBe("atlandi"); // düşme nedeni ve gecesi yazılır
    const once = await kota();
    expect(await tur(dusen, katalog, GECE + 8 * GUN)).toBe("atlandi"); // aynı neden: yazılacak bir şey yok
    expect(dusen.cagrilar).toHaveLength(4);
    expect(await kota()).toBe(once);
  });

  test("dusme_nedeni_ve_ilk_gecesi_saklanir_okununca_silinir", async () => {
    const katalog = denemeKatalogu(1);
    const metni = (metin: string) => (c: Cagri) => (c.islem === "mevzuat_metni" ? metinYaniti(metin) : undefined);
    const kunyesi = (...liste: MevzuatKunye[]) => (c: Cagri) => (c.islem === "mevzuat_ara" ? kunyeler(...liste) : undefined);
    const NEDENLER: [string, SahteKaynak["ozel"]][] = [
      ["http_503", () => hata("http_503")],
      ["kunye_yok", kunyesi()],
      ["kunye_yok", kunyesi(kunye("9901", { tertip: "3" }))],
      ["kunye_belirsiz", kunyesi(kunye("9901"), kunye("9901", { kimlik: "bedesten_mevzuat:id77" }))],
      ["bicimsiz", ({ islem }) => (islem === "mevzuat_ara" ? ({ tamam: true, veri: { bozuk: 1 } } as unknown as CagriSonucu) : undefined)],
      ["bicimsiz", ({ islem }) => (islem === "mevzuat_metni" ? ({ tamam: true, veri: { metin: 5 } } as unknown as CagriSonucu) : undefined)],
      ["metin_yarim", metni("UYDURMA 9901\nMADDE 1- (1) 9901 sayılı düzende kayıt")],
      ["madde_yok", metni("BAŞKA KANUN\nMADDE 44- (1) Başka hüküm.\nMADDE 45- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.")],
    ];
    const dusme = async () => (await satir())!.kanunlar["9901"]!.dusme;
    for (const [neden, ozel] of NEDENLER) {
      await temizle();
      const dusen = denemeKaynagi(1);
      dusen.ozel = ozel;
      for (const gece of [0, 1]) await tur(dusen, katalog, GECE + gece * GUN);
      expect(await dusme(), neden).toEqual({ neden, ilk: "2027-01-20" });
    }
    // neden değişince gecesi de değişir; okununca silinir
    const dusen = denemeKaynagi(1);
    dusen.ozel = () => hata("zaman_asimi");
    await tur(dusen, katalog, GECE + 2 * GUN);
    expect(await dusme()).toEqual({ neden: "zaman_asimi", ilk: "2027-01-22" });
    await tur(denemeKaynagi(1), katalog, GECE + 3 * GUN);
    expect((await satir())!.kanunlar["9901"]).toMatchObject({ son_okuma: "2027-01-23" });
    expect((await satir())!.kanunlar["9901"]).not.toHaveProperty("dusme");
    // sırası gelmeyen kanun düşmüş sayılmaz
    await temizle();
    await tur(denemeKaynagi(11), denemeKatalogu(11));
    expect((await satir())!.kanunlar["9911"]).toEqual(KAYITSIZ);
  });

  describe("yürütme maddesi tanınmayan kanun", () => {
    // yerel 915 kanunun 17'sinde kanunun sonu tanınmıyor: böyle bir kanun her gece istenir, hiç okunmazdı
    const katalog = denemeKatalogu(1);
    const SONSUZ = (ek = "") => `UYDURMA 9901\nMADDE 1- (1) 9901 sayılı düzende kayıt beş yıl saklanır.${ek}\nMADDE 2- (1) Son hüküm.`;
    const kayit = async () => (await satir())!.kanunlar["9901"]!;

    test("uc_gece_ust_uste_yarim_gorulurse_dayanilan_maddeleriyle_okunur", async () => {
      for (const gece of [0, 1, 2]) expect(await tur(new SahteKaynak({ "9901": SONSUZ() }), katalog, GECE + gece * GUN), String(gece)).toBe("atlandi");
      expect(await kayit()).toMatchObject({ son_okuma: null, dusme: { neden: "metin_yarim", ilk: "2027-01-20" } });
      expect(await tur(new SahteKaynak({ "9901": SONSUZ() }), katalog, GECE + 3 * GUN)).toBe("okundu");
      expect(await kayit()).toMatchObject({ son_okuma: "2027-01-23", sonsuz: true });
      expect(await kayit()).not.toHaveProperty("dusme");
      // sonraki haftalarda bir kez istenir; değişiklik görülür
      const hafta = new SahteKaynak({ "9901": SONSUZ(" Ek cümle.") });
      expect(await tur(hafta, katalog, GECE + 10 * GUN)).toBe("okundu");
      expect(hafta.sira()).toEqual(["metin id9901"]);
      expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]);
      // sonu görülen metin gelince ölçü yeniden sıkıdır
      await tur(denemeKaynagi(1), katalog, GECE + 11 * GUN);
      expect(await kayit()).not.toHaveProperty("sonsuz");
      expect(await tur(new SahteKaynak({ "9901": SONSUZ() }), katalog, GECE + 18 * GUN)).toBe("atlandi");
    });

    test("dayanilan_maddenin_sonu_ya_da_kendisi_gorulmuyorsa_yine_okunmaz", async () => {
      const iki: Katalog = { ...katalog, kurallar: [...katalog.kurallar, kural("deneme.son", "tr://kanun/9901/m2", "Son hüküm")] };
      const yok: Katalog = { ...katalog, kurallar: [...katalog.kurallar, kural("deneme.yok", "tr://kanun/9901/m7", "Yedinci hüküm")] };
      for (const k of [iki, yok]) {
        await temizle();
        for (let gece = 0; gece < 6; gece++) expect(await tur(new SahteKaynak({ "9901": SONSUZ() }), k, GECE + gece * GUN), String(gece)).toBe("atlandi");
        expect(await kayit()).toMatchObject({ son_okuma: null, dusme: { neden: "metin_yarim", ilk: "2027-01-20" } });
        expect((await satir())!.degisenler).toEqual({});
      }
    });
  });

  test("dosyaya_yeni_giren_madde_haftayi_beklemez", async () => {
    // kanun dün okundu, kural bugün onun bir maddesine daha dayanıyor
    const katalog = (...maddeler: number[]): Katalog => ({ katalog_surumu: "0123456789ab", kurallar: maddeler.map((n) => kural(`deneme.m${n}`, `tr://kanun/9901/m${n}`, `${n}. hüküm`)) });
    const kaynak = () => new SahteKaynak({ "9901": ["UYDURMA 9901", ...[1, 2, 3].map((n) => `MADDE ${n}- (1) ${n}. hüküm.`), "MADDE 4- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n") });
    await tur(kaynak(), katalog(1));
    const ertesi = kaynak();
    expect(await tur(ertesi, katalog(1, 2), GECE + GUN)).toBe("okundu");
    expect(ertesi.sira()).toEqual(["metin id9901"]);
    expect(Object.keys((await satir())!.kanunlar["9901"]!.maddeler)).toEqual(["1", "2"]);
    expect(await tur(kaynak(), katalog(1, 2), GECE + 2 * GUN)).toBe("guncel");
    // kanunda bulunamayan maddenin izi olmaz ama işareti olur: her gece yeniden okunmaz
    expect(await tur(kaynak(), katalog(1, 2, 7), GECE + 3 * GUN)).toBe("okundu");
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.m7"]);
    for (const gece of [4, 5, 6, 7, 8]) expect(await tur(kaynak(), katalog(1, 2, 7), GECE + gece * GUN), String(gece)).toBe("okundu"); // yeni işaretin yeniden okumaları
    expect(await tur(kaynak(), katalog(1, 2, 7), GECE + 9 * GUN)).toBe("guncel");
  });

  test("dusen_kanun_ertesi_gece_yeniden_denenir", async () => {
    const katalog = denemeKatalogu(3);
    const kaynak = denemeKaynagi(3);
    kaynak.ozel = ({ govde }) => (govde.mevzuat_id === "id9902" ? hata("http_503") : undefined);
    expect(await tur(kaynak, katalog)).toBe("okundu");
    expect((await satir())!.kanunlar["9902"]).toEqual({ ...KAYITSIZ, mevzuat_id: "id9902", kunye_gunu: "2027-01-20", dusme: { neden: "http_503", ilk: "2027-01-20" } }); // bulunan künye saklanır
    expect(olaylar().at(-1)).toMatchObject({ okunan: 2, dusen: 1, kalan: 0, istek: 6 });
    const ertesi = denemeKaynagi(3);
    expect(await tur(ertesi, katalog, GECE + GUN)).toBe("okundu");
    expect(ertesi.sira()).toEqual(["metin id9902"]);
    expect((await satir())!.kanunlar["9902"]!.son_okuma).toBe("2027-01-21");
  });

  test("basarisiz_okuma_hesaplanin_gordugu_gunu_ilerletmez", async () => {
    // künye bulunsa da metin okunup karşılaştırılmadıkça gün ne doğar ne ilerler
    const katalog = denemeKatalogu(2);
    const bakilan = async () => dayanakNobeti(JSON.stringify(await satir()), katalog.kurallar.flatMap((k) => k.dayanaklar), katalog, SURELER).okumalar;
    const YARIM = "UYDURMA 9902\nMADDE 1- (1) 9902 sayılı düzende kayıt beş yıl saklanır.";
    for (const yanit of [hata("http_5xx"), hata("http_404"), metinYaniti(YARIM)]) {
      await temizle();
      const dusuren = denemeKaynagi(2);
      dusuren.ozel = ({ govde }) => (govde.mevzuat_id === "id9902" ? yanit : undefined);
      await tur(dusuren, katalog);
      expect(await bakilan(), JSON.stringify(yanit)).toEqual(["2027-01-20", null]);
      await tur(denemeKaynagi(2), katalog, GECE + GUN);
      expect(await bakilan()).toEqual(["2027-01-20", "2027-01-21"]);
      await tur(dusuren, katalog, GECE + 30 * GUN); // künye de yeniden aranır
      expect(dusuren.sira().slice(-2)).toEqual(["ara 9902", "metin id9902"]);
      expect(await bakilan(), JSON.stringify(yanit)).toEqual(["2027-02-19", "2027-01-21"]);
    }
  });

  test("hepsi_duserse_atlandi_ve_eski_okuma_gunu_durur", async () => {
    const katalog = denemeKatalogu(2);
    await tur(denemeKaynagi(2), katalog);
    const once = await satir();
    const kaynak = denemeKaynagi(2);
    kaynak.ozel = () => hata("baglanti_kesildi");
    expect(await tur(kaynak, katalog, GECE + 8 * GUN)).toBe("atlandi");
    expect(await satir()).toEqual({ ...once, kanunlar: { ...once!.kanunlar, "9901": { ...once!.kanunlar["9901"], engel: "2027-01-28", dusme: { neden: "baglanti_kesildi", ilk: "2027-01-28" } } } }); // yalnız turu bitiren kanun ve gecesi yazılır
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
    for (const gece of [GECE - GUN, GECE]) await tur(gercekKaynak(), GERCEK, gece); // on bir kanun iki gecede okunur
    const okumalar = async () => Object.fromEntries(Object.entries((await satir())!.kanunlar).map(([no, k]) => [no, k.son_okuma]));
    const once = await okumalar();
    expect([...new Set(Object.values(once))].sort()).toEqual(["2027-01-19", "2027-01-20"]);
    for (const [i, pay] of [0.5, 0.9].entries()) {
      const yarim = gercekKaynak();
      for (const no of GERCEK_KANUNLAR) yarim.metinler[no] = yarim.metinler[no]!.slice(0, Math.floor(yarim.metinler[no]!.length * pay));
      expect(await tur(yarim, GERCEK, GECE + (7 + i) * GUN)).toBe("atlandi");
      const s = (await satir())!;
      expect(s.degisenler, String(pay)).toEqual({});
      expect(await okumalar()).toEqual(once);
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

  test("engele_takilan_kanun_obur_kanunlari_ac_birakmaz", async () => {
    // inceleme M-5: tek kanunun metni hep 403 dönüyor, engel de turu bitiriyor
    const katalog = denemeKatalogu(4);
    const takilan = () => {
      const kaynak = denemeKaynagi(4);
      kaynak.ozel = ({ govde }) => (govde.mevzuat_id === "id9901" ? hata("http_403") : undefined);
      return kaynak;
    };
    const okumalar = async () => { const { kanunlar } = (await satir())!; return NOLAR(4).map((no) => kanunlar[no]!.son_okuma); };
    await tur(takilan(), katalog);
    expect(await okumalar()).toEqual([null, null, null, null]);
    const ikinci = takilan();
    await tur(ikinci, katalog, GECE + GUN);
    expect(await okumalar()).toEqual([null, "2027-01-21", "2027-01-21", "2027-01-21"]);
    expect(ikinci.sira().at(-1)).toBe("metin id9901"); // o gece sona alınır, yine denenir
    // sonraki haftalar: öbürleri zamanında okunur, takılan her gece denenir
    for (let gece = 2; gece < 30; gece++) await tur(takilan(), katalog, GECE + gece * GUN);
    expect(await okumalar()).toEqual([null, "2027-02-18", "2027-02-18", "2027-02-18"]);
    // engel kalkınca okunur ve sırasına döner
    const acik = denemeKaynagi(4);
    await tur(acik, katalog, GECE + 30 * GUN);
    expect((await satir())!.kanunlar["9901"]!.son_okuma).toBe("2027-02-19");
  });

  test("genel_engel_bitince_takilan_kanun_yine_sona_kalir", async () => {
    // her gece başka kanun engele takıldı: hepsi işaretlendi, en son takılan en sona kalır
    const katalog = denemeKatalogu(3);
    for (let gece = 0; gece < 3; gece++) {
      const kapali = denemeKaynagi(3);
      kapali.ozel = () => hata("insan_dogrulamasi");
      await tur(kapali, katalog, GECE + gece * GUN);
      expect(kapali.sira(), String(gece)).toEqual([`ara ${9901 + gece}`]);
    }
    const acik = denemeKaynagi(3);
    await tur(acik, katalog, GECE + 3 * GUN);
    expect(acik.sira().filter((x) => x.startsWith("metin"))).toEqual(["metin id9901", "metin id9902", "metin id9903"]);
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
    expect((await satir())!.kanunlar["9901"]).toEqual({ ...KAYITSIZ, dusme: { neden: "kunye_belirsiz", ilk: "2027-01-20" } });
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
    const kanunlar = Object.fromEntries([["9901", "2027-01-12"], ["9902", "2027-01-02"], ["9903", null]].map(([no, son]) => [no!, { ...KAYITSIZ, mevzuat_id: `id${no}`, kunye_gunu: "2027-01-02", son_okuma: son!, maddeler: kayitli("1") }]));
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

  test("satir_en_kotu_durumda_64_kibi_asmaz", async () => {
    // Satır her uyum ve süre yanıtında okunur, küçük kalmalı; D1'in sınırı 2 MB'tır. Gerçek metinlerin değişiklik notlarıyla 21.400 bayt, hepsi işaretliyken 35.962 (tools/nobet-olcum, 27 Aralık 2026)
    for (const gece of [0, 1]) await tamTur(gercekKaynak(), GECE + gece * GUN);
    const bozuk = gercekKaynak();
    for (const no of HEPSI) bozuk.metinler[no] = bozuk.metinler[no]!.replaceAll("Giriş cümlesi", "Başka cümle").replaceAll(/Fıkra: (\S+)/g, "Fıkra: başka $1x");
    for (const gece of [7, 8]) await tamTur(bozuk, GECE + gece * GUN);
    const s = (await satir())!;
    const sureDosyasi = SURELER.sureler.filter((x) => x.dayanaklar.length > 0).length + 2;
    expect(Object.keys(s.degisenler).length).toBe(GERCEK.kurallar.filter((k) => k.durum !== "taslak").length + sureDosyasi); // her kural ve süre dosyası işaretli
    expect(new TextEncoder().encode(JSON.stringify(s)).length).toBeLessThanOrEqual(64 * 1024);
  });

  test("bozuk_satirin_uzerine_ilk_okuma_gibi_yazilir", async () => {
    for (const bozuk of ["{", "null", '{"surum":2,"kanunlar":{},"degisenler":{}}']) {
      await satirYaz(bozuk);
      expect(await tur(denemeKaynagi(1), denemeKatalogu(1)), bozuk).toBe("okundu");
      expect((await satir())!.kanunlar["9901"]!.son_okuma).toBe("2027-01-20");
    }
  });

  test("bozuk_satirin_okunabilen_isaretleri_korunur", async () => {
    const saglam = { maddeler: { "9901 m.1": { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-10" };
    const farkli = () => new SahteKaynak({ "9901": kanun("9901", " Ek hüküm."), "9902": kanun("9902") });
    const katalog = await dogrula(denemeKatalogu(2), denemeKaynagi(2).metinler);
    await satirYaz({ surum: 2, yeni_alan: 1, kanunlar: { "9901": "başka biçim" }, degisenler: { "deneme.k9901": saglam, "deneme.k9902": { ...saglam, maddeler: ["9902 m.1"] } } });
    expect(await tur(farkli(), katalog)).toBe("okundu");
    expect((await satir())!.degisenler).toEqual({ "deneme.k9901": { maddeler: { "9901 m.1": { neden: "metin_degisti", metin: katalog.kurallar[0]!.dayanaklar[0]!.metin_sha256!.slice(0, 16) } }, ilk_gorulme: "2027-01-10" } }); // günü durur
    expect(olaylar()).toEqual([{ zaman: expect.any(String) as unknown, olay: "kaynak_nobeti_satir_bozuk", korunan: 1 }, expect.objectContaining({ olay: "kaynak_nobeti", okunan: 2 })]);
    // sağlam satır bozuk sayılmaz; tanınmayan ek alan işaretleri düşürmez
    gunluk = [];
    await satirYaz({ ...(await satir())!, yeni_alan: 1 });
    await tur(farkli(), katalog, GECE + 7 * GUN);
    expect(olaylar().map((o) => o.olay)).toEqual(["kaynak_nobeti"]);
    expect(Object.keys((await satir())!.degisenler)).toEqual(["deneme.k9901"]);
  });

  test("bozuk_satirda_yalniz_okunamayan_kanun_sifirdan_baslar", async () => {
    const katalog = await dogrula(denemeKatalogu(2), denemeKaynagi(2).metinler);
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
      // kaydı okunamayan kanunun değişikliği de görülür: karşılaştırma önceki okumayla değildir
      for (const no of ["9901", "9902"]) expect(s.degisenler[`deneme.k${no}`]).toMatchObject({ maddeler: { [`${no} m.1`]: { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-27" });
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
    kanunlar: Object.fromEntries(GERCEK_KANUNLAR.map((no) => [no, { ...KAYITSIZ, mevzuat_id: `id${no}`, son_okuma: "2027-01-19", maddeler: kayitli(...dayanilanKanunlar(GERCEK).get(no)!.map((m) => m.madde)) }])),
    degisenler: { [kimlik]: { maddeler: { "6698 m.10": { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-19" } },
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
      { ...iyi, degisenler: { "a.b": { ...Object.values(iyi.degisenler)[0]!, maddeler: { "6698 m.10": { neden: "bilinmeyen" } } } } },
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

  test("gece_turunun_yazdigini_yanit_okur: hiç okunmamış kanun kaldıkça «güncel» denmez", async () => {
    await tur(gercekKaynak(), GERCEK, GECE - GUN);
    expect((await kontrol(arsivi(DB))).s.kaynak_nobeti!.durum).toBe("guncel_degil"); // on birinci kanun ertesi gece okunur
    await tur(gercekKaynak(), GERCEK);
    const { z, s } = await kontrol(arsivi(DB));
    expect(s.kaynak_nobeti).toEqual({ durum: "guncel", son_denetim: "2027-01-19", degisen: [] });
    expect(z.uyari.filter((u) => u.startsWith("nobet_") || u.startsWith("kaynagi_degisti:"))).toEqual([]);
  });
});
