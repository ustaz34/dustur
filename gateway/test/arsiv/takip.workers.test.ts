// Günlük değişiklik takibi (Görev 11): Resmî Gazete fihristi + Bedesten tür değişiklik göstergeleri — Workers çalışma zamanında (Miniflare).
//
// D1 ve R2 gerçek yerel sürümleridir; bekçi, gömme/Vectorize ve arşiv kuyruğu SAHTEDİR. Hiçbir test canlı siteye gitmez; metinler ve başlıklar sentetiktir.
// `mevzuat_turleri` yanıtı ÖLÇÜLMEMİŞTİR (yalnız `count` ölçüldü): testlerdeki `last_operation_date` değerleri uydurmadır.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { TOHUMLAR } from "../../src/arsiv/ice-aktarma/mevzuat-tohum";
import { arsivKuyruguIsle } from "../../src/arsiv/kuyruk";
import { kalemGetir } from "../../src/kaynak/adaptorler/resmi-gazete";
import { KaynakIstemcisi } from "../../src/kaynak/istemci";
import { belgeKimligi, belgeYaz, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import {
  ATIF_AZAMI,
  BEKLEME_GUN_AZAMI,
  BULUNAMADI_DENEME_AZAMI,
  GUN_ARAMA_AZAMI,
  GUNCEL_KANUN_TERTIPLERI,
  OGE_HATA_ESIGI,
  TAKIP_BASLANGIC_GUNU,
  TAKIP_BEKLEYEN_ADI,
  TAKIP_HATALAR_ADI,
  TAKIP_ISTEK_AZAMI,
  TAKIP_RG_AZAMI,
  TAKIP_SON_GUN_ADI,
  TAKIP_SON_OZET_ADI,
  TAKIP_TURLER_ADI,
  degisiklikSozcukluMu,
  atiflariCikar,
  baslikAnahtari,
  degisiklikMi,
  degisiklikTemeli,
  gunlukTakip,
  kendiNumaralari,
  mevzuatGrubu,
  sayilariCikar,
  type TakipDikisi,
} from "../../src/arsiv/takip";
import { donemBasi } from "../../src/arsiv/kota";
import { R2_BAYT_TAVANI, type ArsivMesaji } from "../../src/arsiv/tipler";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { Env } from "../../src/env";
import type { BekciUcu } from "../../src/federasyon";
import { GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { hamAnahtari, hamYaz } from "../../src/ham-depo";
import { HEDEF_TUR_KODLARI } from "../../src/mevzuat-turleri";
import { sha256Hex } from "../../src/ozet";
import { Belge, MevzuatKunye, RGKalemi, type CagriSonucu } from "../../src/tipler";
import { rgUri } from "../../src/tr-uri";
import { trKucuk } from "../../src/turkce";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { dayanilanKanunlar, NOBET_ADI } from "../../src/uyum/nobet";
import { zamanlanmisKur } from "../../src/zamanlanmis";
import aktifJson from "../manifestler/aktif.json";
import { DB, sahteBaglam, temizle, type SahteBaglam } from "./sicak-ortak";

const AKTIF = aktifJson as unknown as NonNullable<TakipDikisi["manifestler"]>;
/**
 * Varsayılan test manifestleri: Resmî Gazete'de ham saklama KAPALI. Böylece kanun/KHK/CBK başlıklı kalemler için `kalem_getir` isteği yapılmaz ve istek sayılarını/sırasını denetleyen
 * testler kalem metni yolundan etkilenmez; kalem metni yolu `RG kalem metni` bloğunda `AKTIF` ile (ham saklama açık) sınanır.
 */
const KALEMSIZ = (() => {
  const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { ham_saklama?: boolean }> };
  kopya.kaynaklar.resmi_gazete!.ham_saklama = false;
  return kopya as unknown as NonNullable<TakipDikisi["manifestler"]>;
})();
/** 2026-12-21 03:30 İstanbul (cron `30 0 * * *`): "dün" = 2026-12-20. */
const SIMDI = new Date("2026-12-21T00:30:00.000Z");

type Govde = Record<string, any>;

// --- sahte bekçi -------------------------------------------------------------------------------------------

type Isleyici = (govde: Govde, sira: number) => CagriSonucu;

class SahteBekci {
  readonly cagrilar: { kaynak: string; islem: string; govde: Govde }[] = [];
  readonly #isleyiciler = new Map<string, Isleyici>();

  ayarla(anahtar: string, yanit: Isleyici | CagriSonucu): this {
    this.#isleyiciler.set(anahtar, typeof yanit === "function" ? yanit : () => yanit);
    return this;
  }

  ucu = (_kova: string): BekciUcu => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      const govde = structuredClone(istek.govde) as Govde;
      this.cagrilar.push({ kaynak: istek.kaynak, islem: istek.islem, govde });
      const i = this.#isleyiciler.get(`${istek.kaynak}/${istek.islem}`);
      // Tanımsız işlem: içerik düzeyinde hata (`ayristirma`): takip bunu durdurucu saymaz.
      return i === undefined ? { tamam: false, sebep: "ayristirma", ayrinti: "sahte_yanit_yok" } : i(govde, this.cagrilar.length);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali" }) as BekciDurumu,
  });

  sira = (): string[] => this.cagrilar.map((c) => `${c.kaynak}/${c.islem}`);
  sayi = (anahtar: string): number => this.sira().filter((s) => s === anahtar).length;
}

// --- sahte kuyruk ------------------------------------------------------------------------------------------

class SahteKuyruk {
  readonly gonderilen: ArsivMesaji[] = [];
  sendHatasi = false;
  /** Gece işi yalnız kuyruk boşken atar. */
  metrics = async (): Promise<{ backlogCount: number }> => ({ backlogCount: 0 });
  send = async (govde: ArsivMesaji): Promise<void> => {
    if (this.sendHatasi) throw new Error("sahte_kuyruk_hatasi");
    this.gonderilen.push(structuredClone(govde));
  };
  sendBatch = async (iletiler: Iterable<{ body: ArsivMesaji }>): Promise<void> => {
    if (this.sendHatasi) throw new Error("sahte_kuyruk_hatasi");
    for (const i of iletiler) this.gonderilen.push(structuredClone(i.body));
  };
}

const ortam = (kuyruk: SahteKuyruk): Env => Object.create(env, { ARSIV_KUYRUK: { value: kuyruk, enumerable: true } }) as Env;

// --- veri kurucuları ---------------------------------------------------------------------------------------

function kalem(gun: string, sira: number, baslik: string, o: { bicim?: "htm" | "pdf"; mukerrer?: number | null } = {}): RGKalemi {
  const g8 = gun.replaceAll("-", "");
  const m = o.mukerrer ?? null;
  const pdf = o.bicim === "pdf";
  const ek = m === null ? "" : `M${m}`;
  const url = `https://www.resmigazete.gov.tr/eskiler/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${g8}${ek}${sira === 0 ? "" : `-${sira}`}.${pdf ? "pdf" : "htm"}`;
  return RGKalemi.parse({
    tip: "rg",
    kaynak: "resmi_gazete",
    kimlik: `rg:${g8}${ek}-${sira}`,
    tarih: gun,
    mukerrer: m,
    sira,
    baslik,
    url,
    bicim: pdf ? "pdf" : "htm",
    resmi_link: url,
    tr_uri: rgUri(gun, m, sira),
  });
}

/** `r2_bayt` stok sayacını tavana getirir: sonraki her ham yazımı reddedilir. */
async function r2KotasiniDoldur(): Promise<void> {
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', '1970-01-01T00:00:00.000Z', ?1)").bind(R2_BAYT_TAVANI).run();
}

/** Aylık D1 yazma sayacını toplu yüklemenin alt tavanına (45 milyon) getirir: `korpus-aktar` durur, kapı 47 milyona dek yazar. */
async function topluYuklemeTavandaDursun(): Promise<void> {
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, 45000000)").bind(donemBasi("d1_yazilan_satir", SIMDI)).run();
}

const fihristYaniti = (kalemler: RGKalemi[], uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler: kalemler, toplam: kalemler.length, uyarilar } });

/** Her gün için `n` sıradan (mevzuat olmayan) kalem döner. */
const sadeGunler = (n = 2): Isleyici => (govde) => fihristYaniti(Array.from({ length: n }, (_, i) => kalem(govde.gun, i + 1, `Sentetik Duyuru ${i + 1}`, { mukerrer: govde.mukerrer ?? null })));

const turlerYaniti = (tablo: Record<string, [number | null, string | null]>): CagriSonucu => ({
  tamam: true,
  veri: { turler: Object.entries(tablo).map(([kod, [count, tarih]]) => ({ kod, count, last_operation_date: tarih })), uyarilar: [] },
});

const TUM_TURLER = ["KANUN", "YONETMELIK", "CB_YONETMELIK", "KKY", "UY", "TEBLIGLER", "CB_KARARNAME", "KHK"];
/** Bütün türler aynı gösterge değerlerinde; `degisen` verilenlerin tarihi farklı. */
const turTablosu = (tarih: string, degisen: Record<string, string> = {}): Record<string, [number, string]> =>
  Object.fromEntries(TUM_TURLER.map((k, i): [string, [number, string]] => [k, [100 + i, degisen[k] ?? tarih]]));

/**
 * Bedesten künyesi. `rg`: künyenin RG tarihi; verilmezse kalemlerin olağan günü (`2026-12-20`): adla yenileme yalnız künyenin RG tarihi kalem gününe uyuyorsa (ya da numara tutuyorsa) yapılır
 * (düzeltme turu 4: ad eşitliği tek başına yetmez). `rg: null`: künyede tarih yok (KHK/CBK/yönetmelik/tebliğ: ölçüm).
 */
function bedestenKunyesi(o: { id: string; no: string; ad: string; tur?: string; tertip?: string | null; rg?: string | null }): MevzuatKunye {
  const tur = o.tur ?? "KANUN";
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${o.id}`,
    mevzuat_no: o.no,
    ad: o.ad,
    tur,
    tertip: o.tertip === undefined ? "5" : o.tertip,
    rg_tarihi: o.rg === undefined ? "2026-12-20" : o.rg,
    rg_sayisi: null,
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${o.id}`,
    tr_uri: tur === "KANUN" ? `tr://kanun/${o.no}` : null,
  });
}

const araYaniti = (...kunyeler: MevzuatKunye[]): CagriSonucu => ({ tamam: true, veri: { ogeler: kunyeler, toplam: kunyeler.length, uyarilar: [] } });

function b64(bayt: Uint8Array): string {
  let s = "";
  for (const b of bayt) s += String.fromCharCode(b);
  return btoa(s);
}

/** HTML baytları taşıyan bir adaptör `Belge`si; `metin` adaptörün çıkardığı metindir (testte elle verilir). */
async function htmlBelge(html: string, metin: string, kunye: Belge["kunye"] = null): Promise<Belge> {
  const bayt = new TextEncoder().encode(html);
  return { kunye, mime: "text/html", metin, ham_sha256: await sha256Hex(bayt), ham_b64: b64(bayt), uyarilar: [] };
}

const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });

async function durumOku(ad: string): Promise<any> {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ad).first<{ deger_json: string }>();
  return s === null ? null : JSON.parse(s.deger_json);
}

async function durumYaz(ad: string, deger: unknown): Promise<void> {
  await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(ad, JSON.stringify(deger), "2026-12-01T00:00:00.000+03:00").run();
}

const rgSatirlari = async () =>
  (await DB.prepare("SELECT kimlik, tur, kaynak, kaynak_kolu, tamlik, indeks_durumu FROM belge WHERE tur = 'rg' ORDER BY kimlik").all<{ kimlik: string; tur: string; kaynak: string; kaynak_kolu: string; tamlik: string; indeks_durumu: string }>()).results;

// --- ortam -------------------------------------------------------------------------------------------------

let ab: SahteBaglam;
let kuyruk: SahteKuyruk;
let logSpy: MockInstance<typeof console.log>;
let errSpy: MockInstance<typeof console.error>;
let uyariSpy: MockInstance<typeof console.warn>;
let bilgiSpy: MockInstance<typeof console.info>;

beforeEach(async () => {
  await temizle();
  kuyruk = new SahteKuyruk();
  ab = sahteBaglam({ env: ortam(kuyruk), saat: () => SIMDI }); // cron testlerinde `gunlukTakip` saati bağlamdan alır
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  uyariSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  bilgiSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const tumGunluk = (): string[] => [logSpy, errSpy, uyariSpy, bilgiSpy].flatMap((s) => s.mock.calls.map((c) => c.map((x) => String(x)).join(" ")));
const olaylar = (olay: string): Record<string, unknown>[] =>
  tumGunluk().flatMap((s) => {
    try {
      const o = JSON.parse(s) as Record<string, unknown>;
      return o.olay === olay ? [o] : [];
    } catch {
      return [];
    }
  });

function calistir(bekci: SahteBekci, o: { simdi?: Date; manifestler?: TakipDikisi["manifestler"]; sinirlar?: TakipDikisi["sinirlar"] } = {}) {
  return gunlukTakip(ab.env, ab, o.simdi ?? SIMDI, { manifestler: o.manifestler ?? KALEMSIZ, bekci: bekci.ucu, ...(o.sinirlar === undefined ? {} : { sinirlar: o.sinirlar }) });
}

/** Tür göstergesi tablosu → kayıtlı baz biçimi. */
const bazBicimi = (tablo: Record<string, [number | null, string | null]>) => ({ turler: Object.fromEntries(Object.entries(tablo).map(([k, [count, tarih]]) => [k, { count, tarih }])) });

/**
 * `takip:son_gun`'u verilen güne koyar (o gün işlenmiş sayılır) ve varsayılan olarak ESKİ bir tür bazı (`T0`) kaydeder: `turTablosu("T1")` yanıtında bütün türler "değişmiş" olur.
 * Bazsız ilk çalıştırma (`baz: false`) ayrıca sınanır (ilk çalıştırma yalnız baz kaydeder, hiçbir tür değişmiş sayılmaz).
 */
const sonGunKoy = async (gun: string, o: { baz?: boolean } = {}) => {
  await durumYaz(TAKIP_SON_GUN_ADI, { gun });
  if (o.baz !== false) await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T0")));
};
/** Gece adımının sonuncusu olan kaynak nöbetine okunacak kanun bırakmaz: burada yalnız takibin istekleri sayılır. Nöbet cron'da gerçek saate bakar: gün uzak gelecektedir, yoksa sınama yazıldıktan bir hafta sonra kendiliğinden düşer (27 Aralık 2026'da düştü). */
const nobetiGuncelKoy = (): Promise<unknown> =>
  durumYaz(NOBET_ADI, { surum: 1, kanunlar: Object.fromEntries([...dayanilanKanunlar(kurallarJson as never).keys()].map((no) => [no, { mevzuat_id: null, son_okuma: "2099-01-01", maddeler: {} }])), degisenler: {} });

// =============================================================================================================
// brief: Adım 1 testleri
// =============================================================================================================

describe("gunde_istek_tavani", () => {
  test("kalem metni de gecelik Resmî Gazete payından sayılır (Tur 7 O, M-2)", async () => {
    await sonGunKoy("2026-12-16");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([1, 2, 3].map((n) => kalem(g.gun, n, g.gun === "2026-12-20" ? `Sentetik ${n}. Kanun` : `Sentetik Duyuru ${n}`))))
      .ayarla("bedesten/mevzuat_ara", araYaniti())
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("resmi_gazete/kalem_getir", { tamam: false, sebep: "ayristirma" });
    await calistir(bekci, { manifestler: AKTIF });
    expect([bekci.sayi("resmi_gazete/fihrist"), bekci.sayi("resmi_gazete/kalem_getir")]).toEqual([4, 1]); // 17–20 Aralık + kalan tek istek (günlük tavan 2 olsa da)
  });

  test("birikmiş günler toplu çekilmez: ilk gece Resmî Gazete'ye en çok TAKIP_RG_AZAMI (5) istek gider, toplam tavan 10'dur", async () => {
    expect([TAKIP_ISTEK_AZAMI, TAKIP_RG_AZAMI]).toEqual([10, 5]);
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await calistir(bekci, { simdi: new Date("2026-12-30T00:30:00.000Z") }); // 12-29'a kadar 29 gün bekliyor
    expect(sonuc.istek).toBe(5);
    expect(bekci.cagrilar).toHaveLength(5);
    expect(bekci.cagrilar.map((c) => c.govde.gun)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  });

  test("mevzuat başlıklı kalemler ve değişen türler de tavanı aşamaz; istek sayısı gerçek çağrı sayısıdır", async () => {
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) =>
        fihristYaniti([
          kalem(g.gun, 1, "Sentetik Birinci Kanun"),
          kalem(g.gun, 2, "Sentetik İkinci Kanun"),
          kalem(g.gun, 3, "Sentetik Üniversitesi Yönetmeliği"),
          kalem(g.gun, 4, "Sentetik Gümrük Tebliği"),
        ]),
      )
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci, { simdi: new Date("2026-12-30T00:30:00.000Z") });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    expect(sonuc.istek).toBe(bekci.cagrilar.length);
    expect(bekci.sira().filter((s) => s.startsWith("resmi_gazete/"))).toHaveLength(TAKIP_RG_AZAMI);
    expect(bekci.sira().some((s) => s.startsWith("bedesten/"))).toBe(true); // kalan pay Bedesten'indir
  });

  test("RG payı bittiyse kalem metni isteyen aday ertesi geceye kalır; Bedesten'e bağlı adaylar sürer", async () => {
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === "2026-12-01" ? [kalem(g.gun, 1, "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), kalem(g.gun, 2, "Sentetik Gümrük Tebliği")] : [kalem(g.gun, 1, "Sentetik Duyuru")]))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci, { simdi: new Date("2026-12-30T00:30:00.000Z") });
    expect(bekci.sira()).not.toContain("resmi_gazete/kalem_getir");
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").length).toBeGreaterThanOrEqual(2); // iki adayın kendi adı da arandı
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toContain("rg:20261201-1");
  });

  test("tavan dolunca uyarı yok: kalan günler sonraki çalıştırmaya bırakılır, durum son tamamlanan günü gösterir", async () => {
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await calistir(bekci, { simdi: new Date("2026-12-30T00:30:00.000Z") });
    expect(sonuc.uyarilar).toEqual([]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-05" });
  });
});

describe("gecenin süre sınırı", () => {
  const ikiGun = (): SahteBekci =>
    new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik ${g.gun} Kanunu`)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());

  test("süre dolunca yeni istek atılmaz; kaldığı yer ve uyarı yazılır, ertesi gece oradan sürer", async () => {
    await sonGunKoy("2026-12-18");
    const bekci = ikiGun();
    let an = SIMDI.getTime();
    ab = sahteBaglam({ env: ortam(kuyruk), saat: () => new Date(an) });
    const sonuc = await gunlukTakip(ab.env, ab, SIMDI, { manifestler: KALEMSIZ, bekci: (kova) => ({ ...bekci.ucu(kova), cagir: async (i) => ((an += 200_000), bekci.ucu(kova).cagir(i)) }) });
    expect(bekci.sira()).toEqual(["resmi_gazete/fihrist", "resmi_gazete/fihrist", "bedesten/mevzuat_turleri"]);
    expect([sonuc.istek, sonuc.uyarilar]).toEqual([3, ["takip_sure_bitti"]]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" });
    expect((await durumOku(TAKIP_BEKLEYEN_ADI)).liste.map((a: { id: string; durum: string }) => [a.id, a.durum])).toEqual([["rg:20261219-1", "hazir"], ["rg:20261220-1", "hazir"]]);
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar).toEqual({ takip_sure_bitti: 1 });

    ab = sahteBaglam({ env: ortam(kuyruk), saat: () => SIMDI });
    const ertesi = ikiGun();
    expect((await calistir(ertesi)).uyarilar).not.toContain("takip_sure_bitti");
    expect(ertesi.sira()).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_ara"]);
  });

  test("yanıtı hiç gelmeyen istek geceyi asılı bırakmaz", async () => {
    await sonGunKoy("2026-12-19");
    const gercek = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((is: () => void, ms?: number) => gercek(is, ms === 50_000 ? 1 : ms)) as typeof setTimeout);
    const sonuc = await gunlukTakip(ab.env, ab, SIMDI, { manifestler: KALEMSIZ, bekci: () => ({ cagir: () => new Promise(() => undefined), durum: async () => ({ devre: "kapali" }) as BekciDurumu }) });
    expect(sonuc.uyarilar).toContain("takip_istek_hatasi:zaman_asimi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" }); // gün ertesi gece yeniden okunur
  }, 20_000);
});

describe("rg_fihrist_kalemleri_sicaga", () => {
  const GUN = "2026-12-20";
  const KALEMLER = (): RGKalemi[] => [
    kalem(GUN, 1, "Sentetik Vergi Düzenleme Kanunu"),
    kalem(GUN, 2, "Sentetik Kanun Hükmünde Kararname"),
    kalem(GUN, 3, "Sentetik Cumhurbaşkanlığı Kararnamesi (Sayı: 1)"),
    kalem(GUN, 4, "Sentetik Üniversitesi Lisans Eğitim Yönetmeliği"),
    kalem(GUN, 5, "Sentetik Gümrük Genel Tebliği (Seri No: 3)"),
    kalem(GUN, 6, "Sentetik Mahkeme İlanı"),
    kalem(GUN, 7, "Sentetik Kurul Kararı", { bicim: "pdf" }),
    kalem(GUN, 0, "Resmî Gazete 2026-12-20 PDF", { bicim: "pdf" }),
  ];

  test("son günün fihristi okunur ve kalemler tur=rg olarak sıcak depoya yazılır (PDF yayımlanan kurul kararı da; günün bütün PDF'i yazılmaz)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti(KALEMLER()));
    await calistir(bekci);
    expect(bekci.cagrilar[0]).toEqual({ kaynak: "resmi_gazete", islem: "fihrist", govde: { gun: GUN } });
    const satirlar = await rgSatirlari();
    expect(satirlar.map((s) => s.kimlik)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `tr://rg/${GUN}/${n}`));
    for (const s of satirlar) expect(s).toMatchObject({ tur: "rg", kaynak: "resmi_gazete", kaynak_kolu: "canli", tamlik: "kismi", indeks_durumu: "yalniz_fts" });
    const belge = await sicakBelgeGetir(ab, `tr://rg/${GUN}/1`);
    expect(belge?.metin).toBe("Sentetik Vergi Düzenleme Kanunu"); // fihrist kalemi başlık düzeyindedir: tam metin diye dönmez
    expect(belge?.tamlik).toBe("kismi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("kanun, KHK, CBK, yönetmelik ve tebliğ başlıkları 'değişti' listesine girer (öncelik sırasıyla, değişen türlerde aranır); ilan girmez", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti(KALEMLER()))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci);
    const aramalar = bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara");
    // aynı RG gününden bir gecede en çok GUN_ARAMA_AZAMI (4) aday: öncelik sırasıyla ilk dördü; beşincisi (tebliğ) ertesi geceye kalır
    expect(GUN_ARAMA_AZAMI).toBe(4);
    expect(aramalar.map((a) => a.govde.phrase)).toEqual([
      "Sentetik Vergi Düzenleme Kanunu",
      "Sentetik Kanun Hükmünde Kararname",
      "Sentetik Cumhurbaşkanlığı Kararnamesi Sayı 1",
      "Sentetik Üniversitesi Lisans Eğitim Yönetmeliği",
    ]);
    expect(aramalar.map((a) => a.govde.turler)).toEqual([["KANUN"], ["KHK"], ["CB_KARARNAME"], [...HEDEF_TUR_KODLARI.yonetmelik]]);
    expect(sonuc.istek).toBe(bekci.cagrilar.length);
    expect(sonuc.istek).toBeLessThanOrEqual(10);
    expect(sonuc.guncellenen).toBe(0); // hiçbiri Bedesten'de bulunamadı
    expect(sonuc.uyarilar).toContain("takip_belge_bulunamadi");
    const bekleyen = (await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string; grup: string; durum: string }[];
    expect(bekleyen.map((a) => [a.grup, a.durum])).toContainEqual(["teblig", "hazir"]); // sınırın dışında kalan aday kayboldu değil, hazır bekliyor
    // ertesi gece: aynı gün (fihrist yok, yetişildi) kalan tebliğ aranır
    const ertesi = new SahteBekci().ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1"))).ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(ertesi, { simdi: new Date("2026-12-21T00:30:00.000Z") });
    expect(ertesi.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((a) => a.govde.phrase)).toContain("Sentetik Gümrük Genel Tebliği Seri No 3");
  });

  test("mevzuatGrubu: son sözcük belirler; parantez içi, KHK/CBK ve kanun-KHK karışık başlıklar", () => {
    const g = mevzuatGrubu;
    expect(g("Sentetik Vergi Kanunu")).toBe("kanun");
    expect(g("Sentetik Kanunlarda Değişiklik Yapılmasına Dair Kanun")).toBe("kanun");
    expect(g("7524 Sayılı Sentetik Kanun")).toBe("kanun");
    expect(g("Kanun Hükmünde Kararname")).toBe("khk");
    expect(g("Sentetik Kanun Hükmünde Kararnamenin Değiştirilmesi Hakkında Kanun")).toBe("kanun"); // son sözcük kanun
    expect(g("Cumhurbaşkanlığı Kararnamesi (Sayı: 12)")).toBe("cbk");
    expect(g("Sentetik Yönetmeliği")).toBe("yonetmelik");
    expect(g("Sentetik Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("yonetmelik");
    expect(g("Sentetik Gümrük Tebliği (Seri No: 3)")).toBe("teblig");
    expect(g("Sentetik Tebliğ (Tebliğ No: 2026/5)")).toBe("teblig");
    expect(g("SENTETİK İDARE YÖNETMELİĞİ")).toBe("yonetmelik"); // büyük harf, İ
    expect(g("Cumhurbaşkanı Kararı")).toBeNull();
    expect(g("Sentetik Mahkeme İlanı")).toBeNull();
    expect(g("Sentetik Kararname Taslağı")).toBeNull();
    expect(g("Kararname")).toBeNull();
    expect(g("")).toBeNull();
  });
});

describe("degisen_tur_yalniz_degisen_belge", () => {
  const GUN = "2026-12-20";
  const gunu = () =>
    fihristYaniti([kalem(GUN, 1, "Sentetik Vergi Kanunu"), kalem(GUN, 2, "Sentetik Üniversitesi Yönetmeliği"), kalem(GUN, 3, "Sentetik Gümrük Tebliği")]);

  test("lastOperationDate değişmeyen tür için hiçbir istek yapılmaz; yalnız değişen türde aranır", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_TURLER_ADI, { turler: Object.fromEntries(Object.entries(turTablosu("T1")).map(([k, [c, t]]) => [k, { count: c, tarih: t }])) });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", gunu())
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1", { KANUN: "T2" })))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci);
    const aramalar = bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara");
    expect(aramalar).toHaveLength(1);
    expect(aramalar[0]!.govde.turler).toEqual(["KANUN"]);
    expect(aramalar[0]!.govde.phrase).toBe("Sentetik Vergi Kanunu");
  });

  test("hiçbir tür değişmediyse tür listesi (1 istek) dışında Bedesten'e gidilmez", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_TURLER_ADI, { turler: Object.fromEntries(Object.entries(turTablosu("T1")).map(([k, [c, t]]) => [k, { count: c, tarih: t }])) });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", gunu()).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")));
    const sonuc = await calistir(bekci);
    expect(bekci.sira()).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_turleri"]);
    expect(sonuc.istek).toBe(2);
  });

  test("mevzuat başlıklı kalem yoksa tür listesi hiç istenmez", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler()).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")));
    const sonuc = await calistir(bekci);
    expect(bekci.sira()).toEqual(["resmi_gazete/fihrist"]);
    expect(sonuc.istek).toBe(1);
  });

  test("iki tarafta karşılaştırılabilen HER gösterge bakılır: tarih ya da sayıdan biri değiştiyse tür değişmiştir (I-4 b)", async () => {
    await sonGunKoy("2026-12-19", { baz: false });
    const hepsi = (kod: string, count: number | null, tarih: string | null) => [kod, { count, tarih }] as const;
    const onceki = Object.fromEntries([
      hepsi("KANUN", 917, null), // tarih yok: yalnız sayı karşılaştırılır
      hepsi("TEBLIGLER", 5011, "T1"), // tarih aynı, sayı değişecek → DEĞİŞTİ
      hepsi("YONETMELIK", 172, "T1"), // ikisi de aynı → değişmedi
      hepsi("CB_YONETMELIK", 186, "T1"),
      hepsi("KKY", 4047, "T1"),
      hepsi("UY", 5740, "T1"),
    ]);
    await durumYaz(TAKIP_TURLER_ADI, { turler: onceki });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", gunu())
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti({ KANUN: [918, null], TEBLIGLER: [5012, "T1"], YONETMELIK: [172, "T1"], KKY: [4047, "T1"], UY: [5740, "T1"], CB_YONETMELIK: [186, "T1"] }))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((a) => a.govde.turler)).toEqual([["KANUN"], ["TEBLIGLER"]]); // yönetmelik grubu hiç aranmadı
    expect(sonuc.uyarilar).not.toContain("takip_tur_bilinmiyor"); // her tür için en az bir gösterge karşılaştırılabildi
  });

  test("yeni görülen (bazda olmayan) tür kodu değişmiş sayılır", async () => {
    await sonGunKoy("2026-12-19", { baz: false });
    const yon = { count: 172, tarih: "T1" };
    await durumYaz(TAKIP_TURLER_ADI, { turler: { KANUN: { count: 1, tarih: null }, YONETMELIK: yon, CB_YONETMELIK: yon, KKY: yon, UY: yon } });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", gunu())
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti({ KANUN: [1, null], YONETMELIK: [172, "T1"], CB_YONETMELIK: [172, "T1"], KKY: [172, "T1"], UY: [172, "T1"], TEBLIGLER: [9, null] }))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci);
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((a) => a.govde.turler)).toEqual([["TEBLIGLER"]]); // TEBLIGLER bazda yoktu
  });

  test("grubun tür kodu listede hiç yoksa sessiz atlanmaz: uyarı verilir ve grup değişmiş sayılır (I-4 c)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", gunu())
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti({ YONETMELIK: [1, null], CB_YONETMELIK: [1, null], KKY: [1, null], UY: [1, null], TEBLIGLER: [1, null] })) // KANUN yok
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_tur_kodu_yok:KANUN");
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((a) => a.govde.turler)[0]).toEqual(["KANUN"]); // grubun kodu listede yoksa grup değişmiş sayılır
  });

  test("hiçbir gösterge karşılaştırılamıyorsa (sayı da tarih de yok) tür değişmiş sayılır ve takip_tur_bilinmiyor uyarılır (I-4 a)", async () => {
    await sonGunKoy("2026-12-19", { baz: false });
    await durumYaz(TAKIP_TURLER_ADI, { turler: { KANUN: { count: null, tarih: null } } });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", gunu()).ayarla("bedesten/mevzuat_turleri", turlerYaniti({ KANUN: [null, null] })).ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_tur_bilinmiyor");
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((a) => a.govde.turler)[0]).toEqual(["KANUN"]);
    // iki gece üst üste aynı belirsizlik: her gece yeniden "değişti" (sessizce susmaz)
  });

  test("durum tazelenir: gün sonuna ulaşılınca tür göstergeleri kaydedilir; ulaşılamadıysa kaydedilmez", async () => {
    await sonGunKoy("2026-12-19");
    const tam = new SahteBekci().ayarla("resmi_gazete/fihrist", gunu()).ayarla("bedesten/mevzuat_turleri", turlerYaniti({ KANUN: [917, "T9"], TEBLIGLER: [5, null] })).ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(tam);
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual({ turler: { KANUN: { count: 917, tarih: "T9" }, TEBLIGLER: { count: 5, tarih: null } } });

    // geride kalan gün var (kayıt yok): gösterge güncellenmez (sonraki çalıştırma da aynı değişiklikleri görsün)
    await temizle();
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", gunu()).ayarla("bedesten/mevzuat_turleri", turlerYaniti({ KANUN: [917, "T9"] })).ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci, { simdi: new Date("2026-12-30T00:30:00.000Z") }); // 29 gün: ilk çalıştırma yetişemez
    expect(await durumOku(TAKIP_TURLER_ADI)).toBeNull();
  });
});

describe("ilk_calisma_2026_12_01den_doldurur", () => {
  test("takip:son_gun yoksa başlangıç 2026-12-01'dir; günler çalıştırmalara bölünür, her çalıştırma tavanla sınırlı", async () => {
    expect(TAKIP_BASLANGIC_GUNU).toBe("2026-12-01");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toBeNull();
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const bir = await calistir(bekci); // dün = 12-20 → 20 gün bekliyor
    expect(bekci.cagrilar[0]!.govde.gun).toBe("2026-12-01");
    expect(bir.istek).toBe(5);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-05" });

    for (const [ilk, son] of [["2026-12-06", "2026-12-10"], ["2026-12-11", "2026-12-15"], ["2026-12-16", "2026-12-20"]]) {
      const b = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
      if (son === "2026-12-20") await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T1"))); // yetişilen gecede tür listesi istenmesin
      expect((await calistir(b)).istek).toBe(5);
      expect([b.cagrilar[0]!.govde.gun, b.cagrilar.at(-1)!.govde.gun]).toEqual([ilk, son]); // kaldığı yerden
      expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: son });
    }
    await DB.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(TAKIP_TURLER_ADI).run();

    // yetişildi: fihrist yok; ilk çalıştırma olduğundan tür göstergesi (baz) KAYDEDİLİR, hiçbir tür "değişti" sayılmaz
    const uc = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler()).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1"))).ayarla("bedesten/mevzuat_ara", araYaniti());
    const son = await calistir(uc);
    expect(uc.sira()).toEqual(["bedesten/mevzuat_turleri"]);
    expect(son.istek).toBe(1);
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual(bazBicimi(turTablosu("T1")));
  });

  test("bugünün gazetesi okunmaz (mükerrer sayılar gün boyu çıkabilir): son işlenen gün dündür", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    await calistir(bekci);
    expect(bekci.cagrilar.map((c) => c.govde.gun)).toEqual(["2026-12-20"]);
  });

  test("İstanbul takvimi: UTC 21:30 (İstanbul ertesi gün 00:30) için 'dün' İstanbul'a göre hesaplanır", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    await calistir(bekci, { simdi: new Date("2026-12-20T21:30:00.000Z") }); // İstanbul: 2026-12-21 00:30 → dün 12-20
    expect(bekci.cagrilar.map((c) => c.govde.gun)).toEqual(["2026-12-20"]);
  });

  test("bozuk durum satırı yok sayılır (başlangıç gününden devam) ve uyarı verilir", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "dün" });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar[0]!.govde.gun).toBe("2026-12-01");
    expect(sonuc.uyarilar).toContain("takip_durum_bozuk");
  });
});

describe("kaynak_aktif_degilse_sessiz", () => {
  const kapat = (kaynak: string): NonNullable<TakipDikisi["manifestler"]> => {
    const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kopya.kaynaklar[kaynak]!.durum = "olculecek";
    return kopya as never;
  };

  test.each(["resmi_gazete", "bedesten"])("%s manifesti aktif değilse hiç istek gitmez, uyarı takip_kaynak_kapali olur, durum ve sıcak depo değişmez", async (kaynak) => {
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await calistir(bekci, { manifestler: kapat(kaynak) });
    expect(sonuc).toEqual({ istek: 0, guncellenen: 0, uyarilar: ["takip_kaynak_kapali"] });
    expect(bekci.cagrilar).toEqual([]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toBeNull();
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())?.n).toBe(0);
    expect(olaylar("takip_kaynak_kapali")).toHaveLength(1);
  });

  test("manifest hiç yoksa da sessizdir; ikisi de kapalıysa tek uyarı", async () => {
    const bekci = new SahteBekci();
    expect(await calistir(bekci, { manifestler: { kaynaklar: {} } as never })).toEqual({ istek: 0, guncellenen: 0, uyarilar: ["takip_kaynak_kapali"] });
    const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kopya.kaynaklar.resmi_gazete!.durum = "kapali";
    kopya.kaynaklar.bedesten!.durum = "izin_bekliyor";
    expect(await calistir(bekci, { manifestler: kopya as never })).toEqual({ istek: 0, guncellenen: 0, uyarilar: ["takip_kaynak_kapali"] });
    expect(bekci.cagrilar).toEqual([]);
  });

  test("paketli (gerçek) manifestlerle takip açıktır: ilk gece Resmî Gazete'ye tam TAKIP_RG_AZAMI istek gider", async () => {
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await gunlukTakip(ab.env, ab, SIMDI, { bekci: bekci.ucu });
    expect(sonuc.uyarilar).not.toContain("takip_kaynak_kapali");
    expect(bekci.sira().filter((c) => c.startsWith("resmi_gazete/"))).toHaveLength(TAKIP_RG_AZAMI);
  });
});

describe("degisen_belge_tam_yeniden_yazilir", () => {
  const GUN = "2026-12-20";
  const BASLIK = "Sentetik Kira Düzenleme Kanunu";
  const KUNYE = () => bedestenKunyesi({ id: "104383", no: "6698", ad: BASLIK, tertip: "5" });
  const ESKI_HTML = "<p>ESKİ SÜRÜM</p><p>MADDE 1- (1) Eski birinci madde.</p>";
  const YENI_HTML = "<p>YENİ SÜRÜM</p><p>MADDE 1- (1) Yeni birinci madde.</p><p>MADDE 2- (1) Yeni ikinci madde.</p>";
  const ESKI_METIN = "ESKİ SÜRÜM\nMADDE 1- (1) Eski birinci madde.";
  const YENI_METIN = "YENİ SÜRÜM\nMADDE 1- (1) Yeni birinci madde.\nMADDE 2- (1) Yeni ikinci madde.";

  /** Tohumdan gelmiş eski kayıt + R2'de eski ham. */
  async function eskiKayit() {
    const eski = await htmlBelge(ESKI_HTML, ESKI_METIN, KUNYE());
    expect(await hamYaz(ab.env, "bedesten", KUNYE().kimlik, eski)).not.toBeNull();
    const s = await belgeYaz(ab, { belge: eski, kaynak: "bedesten", kaynak_kolu: "arsiv_tohum", tamlik: "tam", alinma_zamani: "2026-12-15T00:00:00.000Z", vektorle: false });
    expect(s).toMatchObject({ kimlik: "tr://kanun/6698", durum: "yeni" });
    return eski;
  }

  function bekciKur(yeni: Belge): SahteBekci {
    return new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(KUNYE()))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
  }

  test("gövdesi resim olan metin kısmi yazılır; kayıtlı tam metnin yerine geçmez", async () => {
    const govdesiz = { ...(await htmlBelge(YENI_HTML, "SENTETİK KANUN")), uyarilar: [GOVDE_RESIM_UYARISI] };
    await sonGunKoy("2026-12-19");
    await calistir(bekciKur(govdesiz));
    expect(await sicakBelgeGetir(ab, "tr://kanun/6698")).toMatchObject({ tamlik: "kismi", metin: "SENTETİK KANUN" });

    await temizle();
    await eskiKayit();
    await sonGunKoy("2026-12-19");
    await calistir(bekciKur(govdesiz));
    expect(await sicakBelgeGetir(ab, "tr://kanun/6698")).toMatchObject({ tamlik: "tam", metin: expect.stringContaining("Eski birinci madde") });
  });

  test("eski metin R2 HAM'da kalır; sıcak kayıt guncellendi olur ve yeni metni taşır", async () => {
    const eski = await eskiKayit();
    const yeni = await htmlBelge(YENI_HTML, YENI_METIN);
    await sonGunKoy("2026-12-19");
    const bekci = bekciKur(yeni);
    logSpy.mockClear();
    const sonuc = await calistir(bekci);

    expect(sonuc.guncellenen).toBe(1);
    expect(bekci.cagrilar.find((c) => c.islem === "mevzuat_metni")!.govde).toEqual({ mevzuat_id: "104383" });
    expect(bekci.cagrilar.find((c) => c.islem === "mevzuat_ara")!.govde).toMatchObject({ phrase: BASLIK, turler: ["KANUN"] });
    // sıcak kayıt: aynı birincil anahtar, yeni metin, yeni özet
    const belge = await sicakBelgeGetir(ab, "tr://kanun/6698");
    expect(belge?.metin).toContain("Yeni ikinci madde");
    expect(belge?.metin).not.toContain("Eski birinci madde");
    expect(belge).toMatchObject({ tamlik: "tam", kaynak_kolu: "canli" });
    const satir = await DB.prepare("SELECT ham_sha256, kaynak_kolu, indeks_durumu FROM belge WHERE kimlik = 'tr://kanun/6698'").first<{ ham_sha256: string; kaynak_kolu: string; indeks_durumu: string }>();
    expect(satir).toEqual({ ham_sha256: yeni.ham_sha256, kaynak_kolu: "canli", indeks_durumu: "vektor_bekliyor" });
    const yazildi = olaylar("belge_yazildi").filter((o) => o.kimlik === "tr://kanun/6698");
    expect(yazildi).toHaveLength(1);
    expect(yazildi[0]).toMatchObject({ durum: "guncellendi", tamlik: "tam" });
    // R2: eski ve yeni ham yan yana (içerik adresli)
    const eskiAnahtar = hamAnahtari("bedesten", KUNYE().kimlik, eski.ham_sha256)!;
    const yeniAnahtar = hamAnahtari("bedesten", KUNYE().kimlik, yeni.ham_sha256)!;
    expect(eskiAnahtar).not.toBe(yeniAnahtar);
    expect(await env.HAM.head(eskiAnahtar)).not.toBeNull();
    const yeniNesne = await env.HAM.get(yeniAnahtar);
    expect(yeniNesne).not.toBeNull();
    expect(new TextDecoder().decode(await yeniNesne!.arrayBuffer())).toBe(YENI_HTML);
  });

  // Son inceleme 1 M-4: R2 kotası dolunca değişen mevzuat yine güncellenir (eski metin kalmasın); eksik ham kopya sessiz geçmez.
  test("R2 kotası doluyken değişen belge ham kopyasız yine güncellenir ve takip_ham_yazilmadi uyarısı verilir", async () => {
    await eskiKayit();
    const yeni = await htmlBelge(`${YENI_HTML}<p>R2 KOTASI DOLU SINAMASI</p>`, YENI_METIN);
    await sonGunKoy("2026-12-19");
    await r2KotasiniDoldur();
    const sonuc = await calistir(bekciKur(yeni));
    expect(sonuc).toMatchObject({ guncellenen: 1, uyarilar: ["takip_ham_yazilmadi"] });
    expect((await sicakBelgeGetir(ab, "tr://kanun/6698"))?.metin).toContain("Yeni ikinci madde");
    expect(await env.HAM.head(hamAnahtari("bedesten", KUNYE().kimlik, yeni.ham_sha256)!)).toBeNull();
    expect(olaylar("ham_r2_kotasi_dolu")).toHaveLength(1);
  });

  test("toplu yükleme alt tavanında dururken değişen kanun metni yine yazılır", async () => {
    await eskiKayit();
    const yeni = await htmlBelge(YENI_HTML, YENI_METIN);
    await sonGunKoy("2026-12-19");
    await topluYuklemeTavandaDursun();
    expect(await calistir(bekciKur(yeni))).toMatchObject({ guncellenen: 1, uyarilar: [] });
    expect((await sicakBelgeGetir(ab, "tr://kanun/6698"))?.metin).toContain("Yeni ikinci madde");
  });

  test("içerik değişmediyse (aynı ham) sıcak kayıt atlandi kalır ve güncellenen sayılmaz", async () => {
    const eski = await eskiKayit();
    await sonGunKoy("2026-12-19");
    logSpy.mockClear(); // tohum kaydının kendi günlük satırı sayılmasın
    const sonuc = await calistir(bekciKur({ ...eski, kunye: null }));
    expect(sonuc.guncellenen).toBe(0);
    expect(olaylar("belge_yazildi").filter((o) => o.kimlik === "tr://kanun/6698")).toEqual([]);
  });

  test("sıcak depoda olmayan KANUN/KHK/CBK yeni belge olarak eklenir; yönetmelik ve tebliğ yalnız zaten arşivdeyse güncellenir", async () => {
    const yeni = await htmlBelge(YENI_HTML, YENI_METIN);
    await sonGunKoy("2026-12-19");
    const bekci = bekciKur(yeni);
    const sonuc = await calistir(bekci);
    expect(sonuc.guncellenen, JSON.stringify(sonuc)).toBe(1);
    expect(olaylar("belge_yazildi").find((o) => o.kimlik === "tr://kanun/6698")).toMatchObject({ durum: "yeni" });

    // yönetmelik: arşivde yok → metin istenmez, yazılmaz
    await temizle();
    await sonGunKoy("2026-12-19");
    const yon = bedestenKunyesi({ id: "555", no: "20260001", ad: "Sentetik Üniversitesi Yönetmeliği", tur: "KKY", tertip: "5" });
    const bekci2 = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "Sentetik Üniversitesi Yönetmeliği")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(yon))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    const sonuc2 = await calistir(bekci2);
    expect(sonuc2.guncellenen).toBe(0);
    expect(bekci2.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE kimlik = 'bedesten_mevzuat:555'").first<{ n: number }>())?.n).toBe(0);

    // aynı yönetmelik arşivdeyse güncellenir
    const eski = await htmlBelge(ESKI_HTML, ESKI_METIN, yon);
    await belgeYaz(ab, { belge: eski, kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: false });
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T0"))); // önceki çalıştırma göstergeyi kaydetti: bu çalıştırmada tür yeniden "değişmiş" olsun
    const bekci3 = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "Sentetik Üniversitesi Yönetmeliği")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(yon))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    const sonuc3 = await calistir(bekci3);
    expect(sonuc3.guncellenen, JSON.stringify({ sonuc3, sira: bekci3.sira() })).toBe(1);
    expect(olaylar("belge_yazildi").some((o) => o.kimlik === "bedesten_mevzuat:555" && o.durum === "guncellendi")).toBe(true);
  });
});

// =============================================================================================================
// kanun serisi (1960 sonrası numara dizisi): tr://kanun/<no> yalnız seri biliniyorsa
// =============================================================================================================

describe("kanun serisi", () => {
  const GUN = "2026-12-20";
  const BASLIK = "Sentetik Eski Düzenleme Kanunu";
  const calis = async (tertip: string | null) => {
    await sonGunKoy("2026-12-19");
    const yeni = await htmlBelge("<p>MADDE 1- (1) Metin.</p>", "MADDE 1- (1) Metin.");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "9001", no: "1234", ad: BASLIK, tertip })))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    return { bekci, sonuc: await calistir(bekci) };
  };

  test("sabit: tohumun güncel kanun serisiyle aynıdır (4 ve 5)", () => {
    expect([...GUNCEL_KANUN_TERTIPLERI]).toEqual(TOHUMLAR.deniz1923.guncelKanunTertipleri.map(String));
  });

  test.each(["4", "5"])("tertip %s (1960 sonrası seri): tr://kanun/<no> kimliğiyle yazılır", async (tertip) => {
    const { sonuc } = await calis(tertip);
    expect(sonuc.guncellenen).toBe(1);
    expect(await sicakBelgeGetir(ab, "tr://kanun/1234")).not.toBeNull();
    expect(olaylar("takip_kanun_serisi_belirsiz")).toEqual([]);
  });

  test.each(["1", "3"])("tertip %s (1960 öncesi seri): bugün yayımlanan kanunun kendisi olamaz, hiçbir kimlikle yazılmaz", async (tertip) => {
    const { bekci, sonuc } = await calis(tertip);
    expect(sonuc.guncellenen).toBe(0);
    expect(sonuc.uyarilar).toContain("takip_belge_dogrulanamadi");
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE tur = 'mevzuat'").first<{ n: number }>())?.n).toBe(0);
  });

  test.each([[null], ["üç"], [""]])("tertip %j: seri bilinmiyor → tr://kanun/<no> türetilmez, metin istenmez, sıcağa yazılmaz; değişim kaynak kimliğiyle kaydedilir ve uyarılır", async (tertip) => {
    const { bekci, sonuc } = await calis(tertip);
    expect(sonuc.guncellenen).toBe(0);
    expect(sonuc.uyarilar).toContain("takip_kanun_serisi_belirsiz");
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(await sicakBelgeGetir(ab, "tr://kanun/1234")).toBeNull();
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE tur = 'mevzuat'").first<{ n: number }>())?.n).toBe(0);
    const o = olaylar("takip_kanun_serisi_belirsiz");
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ kimlik: "bedesten_mevzuat:9001" }); // kaynak kimliği; türetilmiş adres değil
    expect(JSON.stringify(o[0])).not.toContain("tr://kanun");
  });

  test("kanun dışı türde seri denetimi uygulanmaz (KHK, tertip olmasa da kaynak kimliğiyle yazılır)", async () => {
    await sonGunKoy("2026-12-19");
    const yeni = await htmlBelge("<p>MADDE 1- (1) Metin.</p>", "MADDE 1- (1) Metin.");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "Sentetik Kanun Hükmünde Kararname")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "77", no: "999", ad: "Sentetik Kanun Hükmünde Kararname", tur: "KHK", tertip: null })))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    const sonuc = await calistir(bekci);
    expect(sonuc.guncellenen).toBe(1);
    expect(await DB.prepare("SELECT kimlik FROM belge WHERE kimlik = 'bedesten_mevzuat:77'").first()).not.toBeNull();
  });
});

// =============================================================================================================
// Bedesten eşleştirme: başlık eşitliği; belirsiz ve yok
// =============================================================================================================

describe("belge eşleştirme", () => {
  const GUN = "2026-12-20";
  const BASLIK = "Sentetik Eşleşme Kanunu";
  const calis = async (kunyeler: MevzuatKunye[], baslik = BASLIK) => {
    await sonGunKoy("2026-12-19");
    const yeni = await htmlBelge("<p>MADDE 1- (1) Metin.</p>", "MADDE 1- (1) Metin.");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, baslik)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(...kunyeler))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    return { bekci, sonuc: await calistir(bekci) };
  };

  test("yalnız başlığı eşit olan sonuç alınır (büyük/küçük harf, noktalama, baştaki 'N Sayılı' ve parantez yok sayılır)", async () => {
    const { sonuc, bekci } = await calis(
      [bedestenKunyesi({ id: "1", no: "11", ad: "Başka Bir Kanun" }), bedestenKunyesi({ id: "2", no: "12", ad: "SENTETİK EŞLEŞME KANUNU" })],
      "12 Sayılı Sentetik Eşleşme Kanunu (Kanun No: 12)",
    );
    expect(sonuc.guncellenen).toBe(1);
    expect(bekci.cagrilar.find((c) => c.islem === "mevzuat_metni")!.govde).toEqual({ mevzuat_id: "2" });
  });

  test("hiç eşleşme yok: takip_belge_bulunamadi, metin istenmez, yazılmaz", async () => {
    const { sonuc, bekci } = await calis([bedestenKunyesi({ id: "1", no: "11", ad: "Başka Bir Kanun" })]);
    expect(sonuc.uyarilar).toContain("takip_belge_bulunamadi");
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
  });

  test("birden çok eşleşme: hangisinin doğru olduğu bilinemez → takip_belge_belirsiz, yazılmaz", async () => {
    const { sonuc, bekci } = await calis([bedestenKunyesi({ id: "1", no: "11", ad: BASLIK }), bedestenKunyesi({ id: "2", no: "12", ad: BASLIK })]);
    expect(sonuc.uyarilar).toContain("takip_belge_belirsiz");
    expect(sonuc.guncellenen).toBe(0);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
  });

  test("boş metin: takip_bos_metin, yazılmaz", async () => {
    await sonGunKoy("2026-12-19");
    const bos = await htmlBelge("<p></p>", "   ");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "1", no: "11", ad: BASLIK })))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(bos));
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_bos_metin");
    expect(sonuc.guncellenen).toBe(0);
  });
});

// =============================================================================================================
// tür listesi biçimi ÖLÇÜLMEDİ: savunmacı okuma
// =============================================================================================================

describe("mevzuat_turleri yanıtı", () => {
  const GUN = "2026-12-20";
  const hazirla = (turYaniti: CagriSonucu) =>
    new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "Sentetik Vergi Kanunu")])).ayarla("bedesten/mevzuat_turleri", turYaniti).ayarla("bedesten/mevzuat_ara", araYaniti());

  test.each([
    ["dizi", { tamam: true, veri: [{ kod: "KANUN" }] }],
    ["turler yok", { tamam: true, veri: { x: 1 } }],
    ["turler dizi değil", { tamam: true, veri: { turler: "KANUN" } }],
    ["boş liste", { tamam: true, veri: { turler: [] } }],
    ["öğeler bozuk", { tamam: true, veri: { turler: [{ kod: 5 }, "x", null, { kod: "a b" }] } }],
    ["adaptör biçim kaymasını bildirdi", { tamam: false, sebep: "ayristirma_kaymasi", ayrinti: "mevzuat_turleri" }],
    ["adaptör ayristirma hatası", { tamam: false, sebep: "ayristirma", ayrinti: "data_yok" }],
  ] as [string, CagriSonucu][])("tanınmayan biçim (%s): açık uyarı, hiçbir Bedesten isteği yok; RG fihristi yine işlenir ve gün ilerler", async (_ad, yanit) => {
    await sonGunKoy("2026-12-19");
    const bekci = hazirla(yanit);
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_turler_sekli_bilinmiyor");
    expect(bekci.sayi("bedesten/mevzuat_ara")).toBe(0);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(bekci.sayi("bedesten/mevzuat_turleri")).toBe(1); // tek deneme: aynı çalıştırmada tekrarlanmaz
    expect(await rgSatirlari()).toHaveLength(1); // RG kalemi yine de yazıldı
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual(bazBicimi(turTablosu("T0"))); // bilinmeyen biçim gösterge olarak saklanmaz: baz olduğu gibi kalır
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { durum: string }[]).map((a) => a.durum)).toEqual(["bekliyor"]); // aday kapalı kapıda bekler (kaybolmaz)
  });

  test("geçici hata (kaynak/ağ): Bedesten sorunu RG gününü ilerletmez-engellemez; aday kapalı kapıda bekler, sonraki çalıştırma yeniden dener; RG kalemleri idempotent", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = hazirla({ tamam: false, sebep: "http_503" });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_istek_hatasi:http_503");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN }); // gün yalnız fihristin okunmasına bağlıdır
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual(bazBicimi(turTablosu("T0"))); // baz değişmedi
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { durum: string }[]).map((a) => a.durum)).toEqual(["bekliyor"]);
    const duzeldi = hazirla(turlerYaniti(turTablosu("T1")));
    const sonraki = await calistir(duzeldi);
    expect(duzeldi.sira()).toEqual(["bedesten/mevzuat_turleri", "bedesten/mevzuat_ara"]); // gün yetişildi: fihrist yok; kapı açıldı, aday arandı
    expect(sonraki.uyarilar).toEqual(["takip_belge_bulunamadi"]);
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual(bazBicimi(turTablosu("T1")));
    expect(await rgSatirlari()).toHaveLength(1);
  });
});

// =============================================================================================================
// RG fihristi: mükerrer sayılar, hatalar
// =============================================================================================================

describe("RG fihristi: mükerrer ve hata yolları", () => {
  const GUN = "2026-12-20";

  test("mukerrer_sayi_var:<n> uyarısı varsa o sayının fihristi de okunur (en çok 2) ve kalemleri yazılır", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) =>
      g.mukerrer === undefined
        ? fihristYaniti([kalem(GUN, 1, "Sentetik Duyuru")], ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:3"])
        : fihristYaniti([kalem(GUN, 1, `Sentetik Mükerrer ${g.mukerrer}`, { mukerrer: g.mukerrer })]),
    );
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar.map((c) => c.govde)).toEqual([{ gun: GUN }, { gun: GUN, mukerrer: 1 }, { gun: GUN, mukerrer: 2 }]);
    expect((await rgSatirlari()).map((s) => s.kimlik)).toEqual([`tr://rg/${GUN}/1`, `tr://rg/${GUN}/M1/1`, `tr://rg/${GUN}/M2/1`]);
    expect(sonuc.uyarilar).toContain("takip_mukerrer_atlandi"); // 3. sayı sınırın dışında kaldı
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("gün sayfası yalnız mükerrer fihristine bağlanıyorsa (yalniz_mukerrer_fihristi:1) o sayı okunur", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) =>
      g.mukerrer === undefined ? { tamam: false, sebep: "ayristirma", ayrinti: "yalniz_mukerrer_fihristi:1" } : fihristYaniti([kalem(GUN, 1, "Sentetik Mükerrer", { mukerrer: 1 })]),
    );
    await calistir(bekci);
    expect(bekci.cagrilar.map((c) => c.govde)).toEqual([{ gun: GUN }, { gun: GUN, mukerrer: 1 }]);
    expect(await rgSatirlari()).toHaveLength(1);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("mükerrer fihristi için bütçe yetmezse gün tamamlanmış sayılmaz (ertesi gece baştan)", async () => {
    // 4 sade gün + 5. gün mükerrerli: 5. günün ana fihristi son istek, mükerrer sayfaya bütçe kalmaz
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) =>
      g.mukerrer === undefined ? fihristYaniti([kalem(g.gun, 1, "Sentetik Duyuru")], g.gun === "2026-12-05" ? ["mukerrer_sayi_var:1"] : []) : fihristYaniti([kalem(g.gun, 1, "M", { mukerrer: g.mukerrer })]),
    );
    const sonuc = await calistir(bekci);
    expect(sonuc.istek).toBe(5);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-04" });
    // ertesi çalıştırma 12-05'i baştan alır ve tamamlar
    const iki = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) =>
      g.mukerrer === undefined ? fihristYaniti([kalem(g.gun, 1, "Sentetik Duyuru")], g.gun === "2026-12-05" ? ["mukerrer_sayi_var:1"] : []) : fihristYaniti([kalem(g.gun, 1, "M", { mukerrer: g.mukerrer })]),
    );
    await calistir(iki);
    expect(iki.cagrilar[0]!.govde).toEqual({ gun: "2026-12-05" });
    expect(iki.cagrilar[1]!.govde).toEqual({ gun: "2026-12-05", mukerrer: 1 });
    // 12-10 (ana + mükerrer = 2 istek) + 12-11…12-18 (8 istek) = 10 istek
    expect(iki.cagrilar).toHaveLength(5);
    expect((await durumOku(TAKIP_SON_GUN_ADI)).gun).toBe("2026-12-08");
  });

  test("yalniz_mukerrer_fihristi ayrıntısından hiçbir sayı okunamıyorsa boş gün SESSİZCE tamamlanmaz: takip_fihrist_okunamadi, ilerleme yok (N-4)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: "ayristirma", ayrinti: "yalniz_mukerrer_fihristi:bozuk" });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
  });

  test("http_404 (o gün gazete yok): ilk gece uyarı, gün ilerlemez (R-3: geçici aksaklık olabilir; ayrıntı 'R-3' bloğunda)", async () => {
    await sonGunKoy("2026-12-18");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => (g.gun === "2026-12-19" ? { tamam: false, sebep: "http_404" } : fihristYaniti([kalem(g.gun, 1, "Sentetik Duyuru")])));
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_gun_yok");
    expect(bekci.cagrilar).toHaveLength(1); // sonraki günler okunmaz
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-18" });
  });

  test("fihrist biçimi tanınmıyor (kalem yok): gün ilerlemez, açık uyarı; sonraki günler işlenmez", async () => {
    await sonGunKoy("2026-12-18");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: "ayristirma_kaymasi", ayrinti: "fihrist_kalemi_yok" });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(bekci.cagrilar).toHaveLength(1);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-18" });
  });

  test("kaynak sorunu (devre açık, ağ, 5xx): çalıştırma durur, gün ilerlemez, uyarıda yalnız sebep adı", async () => {
    await sonGunKoy("2026-12-18");
    for (const sebep of ["zaman_asimi", "baglanti_kesildi", "http_503", "http_429", "tr_isci_cevrimdisi", "tls", "hiz_siniri", "insan_dogrulamasi", "kaynak_aktif_degil"] as const) {
      await sonGunKoy("2026-12-18");
      const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: sebep as never, ayrinti: "GIZLI-AYRINTI" });
      const sonuc = await calistir(bekci);
      expect(bekci.cagrilar, sebep).toHaveLength(1);
      expect(sonuc.uyarilar.some((u) => u.startsWith("takip_istek_hatasi:")), sebep).toBe(true);
      expect(JSON.stringify(sonuc)).not.toContain("GIZLI-AYRINTI");
      expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-18" });
    }
  });

  test.each(["http_503", "ayristirma_kaymasi"])("fihrist hatasından (%s) sonra o gece Resmî Gazete'ye istek gitmez; Bedesten adayları sürer (Tur 7 O, I-2)", async (sebep) => {
    await sonGunKoy("2026-12-18");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) =>
        g.gun === "2026-12-19"
          ? fihristYaniti([kalem(g.gun, 1, "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), kalem(g.gun, 2, "Sentetik Vergi Kanunu")])
          : { tamam: false, sebep: sebep as never },
      )
      .ayarla("bedesten/mevzuat_ara", araYaniti())
      .ayarla("resmi_gazete/kalem_getir", { tamam: false, sebep: "ayristirma" });
    await calistir(bekci, { manifestler: AKTIF });
    expect(bekci.sira().filter((s) => s.startsWith("resmi_gazete/"))).toEqual(["resmi_gazete/fihrist", "resmi_gazete/fihrist"]); // 19 (tamam), 20 (hata): kalem_getir yok
    expect(bekci.sayi("bedesten/mevzuat_ara")).toBeGreaterThan(0);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
  });

  test("yanıt biçimi bozuk (AramaSonucu değil): takip_fihrist_okunamadi, ilerleme yok", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: true, veri: { ogeler: "x" } });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
  });
});

// =============================================================================================================
// RG kalem metni (kanun/KHK/CBK): read-through üreticisi
// =============================================================================================================

describe("RG kalem metni: hamYazVeKuyrukla", () => {
  const GUN = "2026-12-20";
  const RG_HTML = "<p>SENTETİK KANUN</p><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 2- (1) İkinci madde metni.</p>";

  test("kanun/KHK/CBK kalemleri (günde en çok 2) kalem_getir ile okunur; ham R2'ye yazılır ve arşiv kuyruğuna künyeyle gider; yönetmelik/tebliğ için gidilmez", async () => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const k2 = kalem(GUN, 2, "Sentetik İkinci Kanun");
    const k3 = kalem(GUN, 3, "Sentetik Üçüncü Kanun");
    const y = kalem(GUN, 4, "Sentetik Üniversitesi Yönetmeliği");
    const belge = await htmlBelge(RG_HTML, "adaptör metni (kuyrukta kullanılmaz)");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1, k2, k3, y])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge));
    await calistir(bekci, { manifestler: AKTIF });

    expect(bekci.cagrilar.filter((c) => c.islem === "kalem_getir").map((c) => c.govde)).toEqual([{ url: k1.url }, { url: k2.url }]);
    expect(kuyruk.gonderilen).toHaveLength(2);
    expect(kuyruk.gonderilen[0]).toEqual({ kaynak: "resmi_gazete", kimlik: k1.kimlik, ham_sha256: belge.ham_sha256, kunye: k1, tamlik: "tam" });
    const nesne = await env.HAM.head(hamAnahtari("resmi_gazete", k1.kimlik, belge.ham_sha256)!);
    expect(nesne).not.toBeNull();
    // metin iletide gitmez
    expect(JSON.stringify(kuyruk.gonderilen)).not.toContain("Birinci madde metni");
  });

  test("gövdesi resim olan kalem arşiv kuyruğuna kısmi gider", async () => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const belge = { ...(await htmlBelge(RG_HTML, "yalnız başlık ve imza")), uyarilar: [GOVDE_RESIM_UYARISI] };
    await calistir(new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge)), { manifestler: AKTIF });
    expect(kuyruk.gonderilen).toMatchObject([{ kimlik: k1.kimlik, tamlik: "kismi" }]);
  });

  test.each([
    ["tanınan cümle", "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Your support ID is: 1234567890</body></html>"],
    ["tanınmayan cümle", "<html><head><title>Bilgi</title></head><body><p>İşleminiz güvenlik nedeniyle durduruldu.</p></body></html>"],
  ])("200 kodlu engel sayfası (%s) kalem metni diye arşive yazılmaz: başlık kaydı kalır (Tur 7 O, I-1)", async (_ad, sayfa) => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const istemci = new KaynakIstemcisi(aktifJson.kaynaklar.resmi_gazete as never, "test/0.1 (+https://ornek.test)", {
      fetchFn: (async () => new Response(sayfa, { status: 200, headers: { "content-type": "text/html" } })) as never,
      gunluk: () => undefined,
    });
    const yanit: CagriSonucu = await kalemGetir(istemci, { url: k1.url }).then(
      (veri) => ({ tamam: true as const, veri }),
      (e: { sebep: string }) => ({ tamam: false as const, sebep: e.sebep as never }),
    );
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", yanit);
    await calistir(bekci, { manifestler: AKTIF });
    expect(bekci.sayi("resmi_gazete/kalem_getir")).toBe(1);
    expect(kuyruk.gonderilen).toEqual([]);
    const satirlar = (await DB.prepare("SELECT b.tamlik, (SELECT group_concat(ham) FROM parca p WHERE p.belge_kimlik = b.kimlik) AS metin FROM belge b WHERE b.tur = 'rg'").all()).results;
    expect(satirlar).toEqual([{ tamlik: "kismi", metin: "Sentetik Birinci Kanun" }]);
  });

  test("R2 kotası doluyken kalem metni arşive girmez (kuyruğa ileti gitmez) ve takip_ham_yazilmadi uyarısı verilir; başlık kaydı ve gün tamamlanması etkilenmez", async () => {
    await sonGunKoy("2026-12-19");
    await r2KotasiniDoldur();
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const belge = await htmlBelge(`${RG_HTML}<p>R2 KOTASI DOLU SINAMASI</p>`, "x");
    const sonuc = await calistir(new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge)), { manifestler: AKTIF });
    expect(sonuc.uyarilar).toContain("takip_ham_yazilmadi");
    expect(kuyruk.gonderilen).toEqual([]);
    expect(await env.HAM.head(hamAnahtari("resmi_gazete", k1.kimlik, belge.ham_sha256)!)).toBeNull();
    expect((await sicakBelgeGetir(ab, `tr://rg/${GUN}/1`))?.tamlik).toBe("kismi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("kuyruk tüketicisi iletiyi işleyince başlık düzeyindeki kısmi kayıt tam metinle değişir (aynı tr://rg kimliği)", async () => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const belge = await htmlBelge(RG_HTML, "x");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge));
    await calistir(bekci, { manifestler: AKTIF });
    expect((await sicakBelgeGetir(ab, `tr://rg/${GUN}/1`))?.tamlik).toBe("kismi");

    const iletiler = kuyruk.gonderilen.map((govde) => ({ id: crypto.randomUUID(), timestamp: new Date("2026-12-21T00:31:00.000Z"), body: govde, attempts: 1, ack: vi.fn(), retry: vi.fn() }));
    await arsivKuyruguIsle({ queue: "ustaz-arsiv-ici", messages: iletiler, retryAll: () => undefined, ackAll: () => undefined } as unknown as MessageBatch<ArsivMesaji>, ab.env, ab);
    expect(iletiler[0]!.ack).toHaveBeenCalledTimes(1);
    const tam = await sicakBelgeGetir(ab, `tr://rg/${GUN}/1`);
    expect(tam?.tamlik).toBe("tam");
    expect(tam?.metin).toContain("Birinci madde metni");
  });

  test("kalem metni okunamazsa (içerik hatası) uyarı verilir; kaynak sorununda metin aşaması durur ama RG günü zaten tamamlanmıştır (kalem metni isteğe bağlıdır)", async () => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const icerik = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", { tamam: false, sebep: "pdf_donusturulemedi", ayrinti: "x" });
    const s1 = await calistir(icerik, { manifestler: AKTIF });
    expect(s1.uyarilar).toContain("takip_kalem_metni_yok");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    expect(kuyruk.gonderilen).toEqual([]);

    await sonGunKoy("2026-12-19");
    const sorun = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", { tamam: false, sebep: "zaman_asimi" });
    const s2 = await calistir(sorun, { manifestler: AKTIF });
    expect(s2.uyarilar).toContain("takip_istek_hatasi:zaman_asimi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN }); // gün fihristin okunmasına bağlıdır; kalem metni artan bütçeyle denenir
  });

  test("ham_saklama kapalı kaynakta ham yazılmaz ve kuyruğa gidilmez", async () => {
    await sonGunKoy("2026-12-19");
    const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { ham_saklama?: boolean }> };
    kopya.kaynaklar.resmi_gazete!.ham_saklama = false;
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    // R2 testler arasında temizlenmez ve anahtar içerik adreslidir: bu teste özgü bir ham kullanılır (başka testin yazdığı nesne yanıltmasın).
    const belge = await htmlBelge("<p>HAM SAKLAMA KAPALI SINAMASI</p><p>MADDE 1- (1) Yalnız bu testte yazılır.</p>", "x");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge));
    await calistir(bekci, { manifestler: kopya as never });
    expect(kuyruk.gonderilen).toEqual([]);
    expect(await env.HAM.head(hamAnahtari("resmi_gazete", k1.kimlik, belge.ham_sha256)!)).toBeNull();
  });
});

// =============================================================================================================
// kota ve hata sertliği
// =============================================================================================================

describe("kota ve hatalar", () => {
  const GUN = "2026-12-20";

  test("sıcak tavan bayrağı kuruluysa (belgeYaz kota döner) çalıştırma durur, gün ilerlemez, uyarı verilir", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz("sicak_tavan", { size_after: 9e9, soguk_bayt: 1, tavan: 7.5 * 2 ** 30 });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_kota:sicak_tavan");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
  });

  test("toplu yükleme alt tavanında dururken fihrist başlıkları yine yazılır ve gün ilerler", async () => {
    await sonGunKoy("2026-12-19");
    await topluYuklemeTavandaDursun();
    const sonuc = await calistir(new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler()));
    expect(sonuc.uyarilar).toEqual([]);
    expect(await rgSatirlari()).toHaveLength(2);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("beklenmeyen hata (D1 çöktü): istisna yayılmaz, sabit uyarı, gün ilerlemez, istek sayısı korunur", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const bozuk = { ...ab, saat: () => { throw new Error("GIZLI-SAAT-HATASI"); } } as unknown as SahteBaglam;
    const sonuc = await gunlukTakip(ab.env, bozuk, SIMDI, { manifestler: AKTIF, bekci: bekci.ucu });
    expect(sonuc.uyarilar).toContain("takip_beklenmeyen_hata");
    expect(JSON.stringify(sonuc)).not.toContain("GIZLI-SAAT-HATASI");
    expect(tumGunluk().join("\n")).not.toContain("GIZLI-SAAT-HATASI");
  });

  test("durum yazımları D1 yazma sayacına eklenir (kota yardımcıları üzerinden)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    await calistir(bekci);
    const satir = await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_yazilan_satir'").first<{ kullanilan: number }>();
    expect(satir?.kullanilan).toBeGreaterThan(0);
  });
});

// =============================================================================================================
// günlük gizliliği
// =============================================================================================================

describe("günlük", () => {
  test("yalnız kimlik ve sayı: başlık, metin, hata ayrıntısı günlüğe girmez", async () => {
    await sonGunKoy("2026-12-19");
    const GIZLI_BASLIK = "GIZLI-BASLIK-ORNEGI Kanunu";
    const yeni = await htmlBelge("<p>GIZLI-METIN-ORNEGI</p>", "GIZLI-METIN-ORNEGI");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem("2026-12-20", 1, GIZLI_BASLIK)]))
      .ayarla("resmi_gazete/kalem_getir", belgeYaniti(yeni))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "1", no: "11", ad: GIZLI_BASLIK, tertip: null })))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    await calistir(bekci, { manifestler: AKTIF }); // kalem metni yolu da açık
    const hepsi = tumGunluk().join("\n");
    expect(hepsi).toContain("takip_ozet");
    for (const yasak of ["GIZLI-BASLIK-ORNEGI", "GIZLI-METIN-ORNEGI"]) expect(hepsi, yasak).not.toContain(yasak);
    for (const satir of tumGunluk()) {
      const nesne = JSON.parse(satir) as Record<string, unknown>;
      for (const [anahtar, deger] of Object.entries(nesne)) {
        expect(["string", "number", "boolean"].includes(typeof deger) || deger === null, `${anahtar} in ${satir}`).toBe(true);
        expect(["baslik", "metin", "ham", "phrase", "ayrinti", "hata_iletisi"].includes(anahtar), anahtar).toBe(false);
      }
    }
  });
});

// =============================================================================================================
// zamanlanmış işleyici: gece adımları birbirini engellemez
// =============================================================================================================

describe("zamanlanmis: gece cron'unda takip", () => {
  const denetleyici = (cron: string): ScheduledController => ({ cron, scheduledTime: SIMDI.getTime(), type: "scheduled", noRetry: () => undefined }) as unknown as ScheduledController;
  const baglam = () => {
    const bekleyenler: Promise<unknown>[] = [];
    return { ctx: { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext, bekleyenler };
  };
  const vektorBekleyen = async () => {
    const k = bedestenKunyesi({ id: "77", no: "7777", ad: "Sentetik Bekleyen Kanun" });
    const b = await htmlBelge("<p>MADDE 1- (1) Bekleyen.</p>", "MADDE 1- (1) Bekleyen.", k);
    await belgeYaz(ab, { belge: b, kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: true });
    return "tr://kanun/7777";
  };

  test("gece cron'u yeniden kuyruklamanın yanında takibi de çalıştırır (tek waitUntil; işleyici beklemeden döner)", async () => {
    const kimlik = await vektorBekleyen();
    await sonGunKoy("2026-12-19");
    await nobetiGuncelKoy();
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const { ctx, bekleyenler } = baglam();
    await zamanlanmisKur({ manifestler: KALEMSIZ as never, bekci: bekci.ucu, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, ctx);
    expect(bekleyenler).toHaveLength(1);
    await bekleyenler[0];
    expect(kuyruk.gonderilen).toEqual([{ islem: "vektorle", kimlik }]);
    expect(bekci.sira()).toEqual(["resmi_gazete/fihrist"]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" });
  });

  test("yeniden kuyruklama düşse de takip çalışır", async () => {
    await vektorBekleyen();
    await sonGunKoy("2026-12-19");
    kuyruk.sendHatasi = true;
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const { ctx, bekleyenler } = baglam();
    await zamanlanmisKur({ manifestler: KALEMSIZ as never, bekci: bekci.ucu, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, ctx);
    await expect(bekleyenler[0]).resolves.toBeUndefined();
    expect(tumGunluk().some((s) => s.includes("gece_yeniden_kuyruk_hatasi"))).toBe(true);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" });
  });

  test("takip düşse (bekçi ucu istisna fırlatır, manifest bozuk) zamanlanmis düşmez ve yeniden kuyruklama yine de çalışmıştır", async () => {
    const kimlik = await vektorBekleyen();
    await sonGunKoy("2026-12-19");
    const bekci = { cagir: async () => { throw new Error("GIZLI-BEKCI-HATASI"); }, durum: async () => ({ devre: "kapali" }) as BekciDurumu };
    const k1 = baglam();
    await zamanlanmisKur({ manifestler: KALEMSIZ as never, bekci: () => bekci, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, k1.ctx);
    await expect(k1.bekleyenler[0]).resolves.toBeUndefined();
    expect(kuyruk.gonderilen).toEqual([{ islem: "vektorle", kimlik }]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" }); // gün ilerlemedi

    // manifestler okunamıyor: gunlukTakip istisna yaymaz; işleyici sözü yine tamamlanır
    const k2 = baglam();
    await zamanlanmisKur({ manifestler: { kaynaklar: null } as never, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, k2.ctx);
    await expect(k2.bekleyenler[0]).resolves.toBeUndefined();
    expect(tumGunluk().join("\n")).not.toContain("GIZLI-BEKCI-HATASI");
  });

  test("kanarya cron'u takibi çalıştırmaz", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler()).ayarla("resmi_gazete/kanarya", { tamam: true, veri: { toplam: 9 } });
    const { ctx, bekleyenler } = baglam();
    await zamanlanmisKur({ manifestler: AKTIF as never, bekci: bekci.ucu, arsiv: ab })(denetleyici("17 6 * * *"), ab.env, ctx);
    await bekleyenler[0];
    expect(bekci.cagrilar.every((c) => c.islem === "kanarya")).toBe(true);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
  });

  test("paketli manifestlerle takip çalışır; Resmî Gazete geri kapatılınca (`olculecek`) bekçiye hiç gidilmez", async () => {
    await sonGunKoy("2026-12-19");
    const acik = new SahteBekci().ayarla("resmi_gazete/fihrist", sadeGunler());
    const k1 = baglam();
    await zamanlanmisKur({ bekci: acik.ucu, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, k1.ctx);
    await k1.bekleyenler[0];
    expect(acik.sira()[0]).toBe("resmi_gazete/fihrist");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" });

    await sonGunKoy("2026-12-19");
    await nobetiGuncelKoy();
    const kapali = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar.resmi_gazete!.durum = "olculecek";
    const bekci = new SahteBekci();
    const k2 = baglam();
    await zamanlanmisKur({ manifestler: kapali as never, bekci: bekci.ucu, arsiv: ab })(denetleyici("30 0 * * *"), ab.env, k2.ctx);
    await k2.bekleyenler[0];
    expect(bekci.cagrilar).toEqual([]);
  });
});

// =============================================================================================================
// düzeltme turu 1 (inceleme: task-11-review.md)
// =============================================================================================================

/** `n`. gece: 2026-12-20 + n günün 00:30 UTC'si (İstanbul 03:30); "dün" = 2026-12-20 + n − 1. */
const gece = (n: number): Date => new Date(Date.UTC(2026, 11, 20 + n, 0, 30));
const gunAdi = (n: number): string => new Date(Date.UTC(2026, 11, 20 + n)).toISOString().slice(0, 10);

describe("I-1: zehirli kayıt (kalıcı kaynak sorunu) takibi süresiz durdurmaz", () => {
  const BASLIK = "Sentetik Büyük Kanun";
  const ID = "rg:20261220-1";
  const fihrist = (g: Govde) => fihristYaniti([kalem(g.gun, 1, g.gun === "2026-12-20" ? BASLIK : `Sentetik Duyuru ${g.gun}`)]);
  const kurBekci = (metni: CagriSonucu, ek: (b: SahteBekci) => void = () => undefined) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihrist)
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "9100", no: "9100", ad: BASLIK, tertip: "5" })))
      .ayarla("bedesten/mevzuat_metni", metni);
    ek(b);
    return b;
  };

  test("üç gece aynı aday zaman_asimi: ilk iki gece aşama durur ama günler ilerler; üçüncü gece aday atlanır, kimliği saklanır, uyarı verilir, sonraki geceler onu istemez", async () => {
    expect(OGE_HATA_ESIGI).toBe(3);
    await sonGunKoy("2026-12-19");
    const kotu: CagriSonucu = { tamam: false, sebep: "zaman_asimi", ayrinti: "GIZLI" };

    const g1 = kurBekci(kotu);
    const s1 = await calistir(g1, { simdi: gece(1) });
    expect(g1.sira()).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_turleri", "bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]); // reviewer sondası P1: gece başına 4 istek
    expect(s1.istek).toBe(4);
    expect(s1.uyarilar).toEqual(["takip_istek_hatasi:zaman_asimi"]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" }); // gün Bedesten'e bağlı değil
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac[ID]).toEqual({ n: 1, gece: "2026-12-21" });

    const g2 = kurBekci(kotu);
    const s2 = await calistir(g2, { simdi: gece(2) });
    expect(g2.sira()).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(s2.uyarilar).toEqual(["takip_istek_hatasi:zaman_asimi"]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-21" });
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac[ID].n).toBe(2);

    const g3 = kurBekci(kotu);
    const s3 = await calistir(g3, { simdi: gece(3) });
    expect(s3.uyarilar).toEqual(expect.arrayContaining(["takip_istek_hatasi:zaman_asimi", "takip_ogen_atlandi"]));
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-22" });
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar.atlanan).toEqual([ID]);
    expect(hatalar.sayac[ID]).toBeUndefined();
    expect((await durumOku(TAKIP_BEKLEYEN_ADI)).liste).toEqual([]);
    expect(olaylar("takip_ogen_atlandi")).toEqual([expect.objectContaining({ kimlik: ID })]);

    const g4 = kurBekci(kotu);
    await calistir(g4, { simdi: gece(4) });
    expect(g4.sira()).toEqual(["resmi_gazete/fihrist"]); // aday kuyrukta değil: Bedesten'e bir daha gidilmez
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-23" });
    expect(JSON.stringify(await durumOku(TAKIP_SON_OZET_ADI))).not.toContain("GIZLI");
  });

  test("genel kesintide hiçbir aday suçlanmaz: kaynak o gece hiç yanıt vermediyse sayaç artmaz, aday atlanmaz", async () => {
    await sonGunKoy("2026-12-19");
    for (let n = 1; n <= OGE_HATA_ESIGI + 1; n++) {
      const kesinti = new SahteBekci()
        .ayarla("resmi_gazete/fihrist", fihrist)
        .ayarla("bedesten/mevzuat_turleri", { tamam: false, sebep: "http_503" })
        .ayarla("bedesten/mevzuat_ara", { tamam: false, sebep: "http_503" });
      await calistir(kesinti, { simdi: gece(n) });
    }
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar === null || (hatalar.atlanan.length === 0 && Object.keys(hatalar.sayac).length === 0)).toBe(true);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toEqual([ID]); // aday kaybolmadı
  });

  test("genel kesinti Bedesten'in İLK çağrısını (arama) vurursa da aday suçlanmaz (sağlık kanıtı yok)", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T1")));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id: ID, gun: "2026-12-20", grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad: BASLIK }], tekrar: [], bulundu: false, bul: 0 }] });
    for (let n = 1; n <= OGE_HATA_ESIGI + 2; n++) {
      const kesinti = new SahteBekci().ayarla("resmi_gazete/fihrist", fihrist).ayarla("bedesten/mevzuat_ara", { tamam: false, sebep: "http_503" });
      await calistir(kesinti, { simdi: gece(n) });
      expect(kesinti.sayi("bedesten/mevzuat_ara"), `gece ${n}`).toBe(1); // her gece denendi
    }
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar === null || (hatalar.atlanan.length === 0 && Object.keys(hatalar.sayac).length === 0)).toBe(true);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((x) => x.id)).toEqual([ID]);
  });

  test("kuyruk başında zehirli aday varsa diğer adaylar yine de ilerler (başarısız aday kuyruğun sonuna atılır)", async () => {
    await sonGunKoy("2026-12-19");
    const IYI = "Sentetik İyi Kanun";
    const bekci = (n: number) =>
      new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === "2026-12-20" ? [kalem(g.gun, 1, BASLIK), kalem(g.gun, 2, IYI)] : [kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
        .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(g.phrase === BASLIK ? bedestenKunyesi({ id: "9100", no: "9100", ad: BASLIK }) : bedestenKunyesi({ id: "9200", no: "9200", ad: IYI })))
        .ayarla("bedesten/mevzuat_metni", (g) => (g.mevzuat_id === "9100" ? { tamam: false, sebep: "zaman_asimi" } : belgeYaniti({ kunye: null, mime: "text/plain", metin: `MADDE 1- iyi ${n}`, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] })));
    await calistir(bekci(1), { simdi: gece(1) });
    expect(await sicakBelgeGetir(ab, "tr://kanun/9200")).toBeNull(); // gece 1: zehirli aday öndeydi, aşama durdu
    await calistir(bekci(2), { simdi: gece(2) });
    expect(await sicakBelgeGetir(ab, "tr://kanun/9200")).not.toBeNull(); // gece 2: iyi aday öne geçti ve yazıldı
  });
});

describe("I-2: ilk çalıştırma bazı kaydeder; RG fihristi bütçenin önceliğidir; aday kuyruğu kalıcıdır ve yakınsar", () => {
  const GUN = "2026-12-20";

  test("ilk çalıştırma (baz yok): tür göstergesi KAYDEDİLİR, hiçbir tür 'değişti' sayılmaz → hiç arama yok; ertesi gece değişen tür adayı hazır eder", async () => {
    await sonGunKoy("2026-12-19", { baz: false });
    const BASLIK = "Sentetik İlk Gece Kanunu";
    const kur = (tablo: Record<string, [number, string]>) =>
      new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === GUN ? [kalem(g.gun, 1, BASLIK)] : [kalem(g.gun, 1, "Sentetik Duyuru")]))
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(tablo))
        .ayarla("bedesten/mevzuat_ara", araYaniti());
    const bir = kur(turTablosu("T1"));
    const s1 = await calistir(bir, { simdi: gece(1) });
    expect(bir.sira()).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_turleri"]);
    expect(s1.uyarilar).toEqual([]);
    expect(await durumOku(TAKIP_TURLER_ADI)).toEqual(bazBicimi(turTablosu("T1")));
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { durum: string }[]).map((a) => a.durum)).toEqual(["bekliyor"]);

    const iki = kur(turTablosu("T2", { KANUN: "T3" })); // KANUN değişti, yeni gün (12-21) fihristi aday içermiyor
    await calistir(iki, { simdi: gece(2) });
    expect(iki.sira()).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_turleri", "bedesten/mevzuat_ara"]); // 12-20'nin bekleyen adayı artık hazır ve aranır
    expect(iki.cagrilar.at(-1)!.govde).toMatchObject({ phrase: BASLIK, turler: ["KANUN"] });
  });

  test("bekleme süresi dolan kapalı aday düşer ve uyarılır; bekleme süresi içindekiler korunur (Bedesten RG'den geç güncellenebilir)", async () => {
    expect(BEKLEME_GUN_AZAMI).toBe(3);
    await sonGunKoy("2026-12-20");
    const aday = (gun: string, id: string) => ({ id, gun, grup: "kanun", durum: "bekliyor", turler: ["KANUN"], hedefler: [{ t: "ad", ad: "Sentetik Eski Kanun" }], tekrar: [], bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("2026-12-14", "rg:20261214-1"), aday("2026-12-17", "rg:20261217-1"), aday("2026-12-20", "rg:20261220-1")] });
    const bekci = new SahteBekci().ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")));
    const sonuc = await calistir(bekci, { simdi: gece(1) }); // dün 12-20: 12-14 (6 gün) düşer; 12-17 (3 gün) kalır
    expect(sonuc.uyarilar).toContain("takip_aday_suresi_doldu");
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toEqual(["rg:20261217-1", "rg:20261220-1"]);
  });

  test("aday kuyruğu sınırlıdır: dolunca (eşit öncelikte) yeni aday eklenmez, kimliği saklanır ve açık uyarı verilir; kalıcı liste sınırı aşmaz", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla(
      "resmi_gazete/fihrist",
      fihristYaniti([kalem(GUN, 1, "Sentetik Bir Kanun"), kalem(GUN, 2, "Sentetik İki Kanun"), kalem(GUN, 3, "Sentetik Üç Kanun")]),
    );
    const sonuc = await calistir(bekci, { sinirlar: { bekleyen: 2 } });
    expect(sonuc.uyarilar).toContain("takip_bekleyen_dolu");
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as unknown[]).length).toBe(2);
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261220-3"]); // düşenin kimliği KALICI (R-2)
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_bekleyen_dolu).toBe(1);
  });

  test("gerçekçi geri doldurma: 20 gün × 6 aday. Resmî Gazete'ye gecede en çok 5 istek gider, işaretçi 5. gecede yetişir ve kuyruk her gece ≤ 10 çağrıyla boşalır", async () => {
    // Her gün: 2 kanun, 3 yönetmelik, 1 tebliğ. Bedesten'de hepsi aynı adla bulunur; yönetmelik/tebliğ sıcakta yoksa yazılmaz (1 çağrı), kanun yazılır (2 çağrı).
    const kimlikler = new Map<string, number>();
    const kunyeBul = (ad: string, tur: string) => {
      const no = kimlikler.get(ad) ?? 1000 + kimlikler.size;
      kimlikler.set(ad, no);
      return bedestenKunyesi({ id: String(no), no: String(no), ad, tur, tertip: "5", rg: /\d{4} \d{2} \d{2}/.exec(ad)?.[0].replaceAll(" ", "-") ?? null }); // künyenin RG tarihi kalemin günü (ifade noktalamasız gelir)
    };
    const fihrist = (g: Govde) =>
      fihristYaniti(
        g.gun <= GUN
          ? [
              kalem(g.gun, 1, `Sentetik ${g.gun} Birinci Kanunu`),
              kalem(g.gun, 2, `Sentetik ${g.gun} İkinci Kanunu`),
              kalem(g.gun, 3, `Sentetik ${g.gun} Birinci Yönetmeliği`),
              kalem(g.gun, 4, `Sentetik ${g.gun} İkinci Yönetmeliği`),
              kalem(g.gun, 5, `Sentetik ${g.gun} Üçüncü Yönetmeliği`),
              kalem(g.gun, 6, `Sentetik ${g.gun} Genel Tebliği`),
            ]
          : [kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)],
      );
    const metin = (g: Govde) => belgeYaniti({ kunye: null, mime: "text/plain", metin: `MADDE 1- kanun ${g.mevzuat_id}`, ham_sha256: "b".repeat(64), ham_b64: null, uyarilar: [] });
    const kur = () =>
      new SahteBekci()
        .ayarla("resmi_gazete/fihrist", fihrist)
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
        .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(kunyeBul(g.phrase, g.turler[0])))
        .ayarla("bedesten/mevzuat_metni", metin);

    const n1 = kur();
    const s1 = await calistir(n1, { simdi: gece(1) });
    expect(s1.istek).toBe(10);
    expect(n1.sayi("resmi_gazete/fihrist")).toBe(5); // önce fihrist, kalan pay birikmiş adaylara
    expect(n1.sira().slice(0, 5).every((s) => s === "resmi_gazete/fihrist")).toBe(true);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-05" });

    for (const [n, gun] of [[2, "2026-12-10"], [3, "2026-12-15"], [4, "2026-12-20"]] as const) {
      const b = kur();
      await calistir(b, { simdi: gece(n) });
      expect(b.sira().filter((s) => s.startsWith("resmi_gazete/")), `gece ${n}`).toHaveLength(5);
      expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun });
    }

    let gece_sayisi = 4;
    for (let n = 5; n <= 40; n++) {
      const b = kur();
      const s = await calistir(b, { simdi: gece(n) });
      gece_sayisi = n;
      expect(s.istek, `gece ${n}`).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
      expect((await durumOku(TAKIP_SON_GUN_ADI)).gun, `gece ${n}`).toBe(gunAdi(n - 1)); // işaretçi dün'e yetişti ve geride kalmaz (5. gecede yetişildi)
      if (n === 5) expect(await durumOku(TAKIP_TURLER_ADI)).not.toBeNull(); // yetişilince baz kaydedildi
      if (((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as unknown[]).length === 0) break;
    }
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as unknown[]).length).toBe(0); // kuyruk yakınsadı
    expect(gece_sayisi).toBeLessThan(40);
    const kanunlar = await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE kimlik LIKE 'tr://kanun/%'").first<{ n: number }>();
    expect(kanunlar?.n).toBe(40); // 20 gün × 2 kanun yazıldı (yönetmelik/tebliğ sıcakta yoksa yazılmaz)
  });
});

describe("I-3: son çalıştırma özeti kalıcıdır ve günlükte uyarı adları vardır", () => {
  test("takip:son_ozet uyarı adlarını ve sayılarını, gün aralığını ve istek sayısını saklar; takip_ozet günlüğü adları taşır (başlık/metin yok)", async () => {
    await sonGunKoy("2026-12-18");
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "gun:2026-12-19": { n: OGE_HATA_ESIGI - 1, gece: "2026-12-18" } }, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [] }); // 12-19 daha önce 2 gece 404 verdi
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => (g.gun === "2026-12-19" ? { tamam: false, sebep: "http_404" } : fihristYaniti([kalem(g.gun, 1, "GIZLI-BASLIK Kanunu")])))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci);
    const ozet = await durumOku(TAKIP_SON_OZET_ADI);
    expect(ozet).toMatchObject({ gun_ilk: "2026-12-19", gun_son: "2026-12-20", istek: sonuc.istek, guncellenen: 0, bekleyen: 1 });
    expect(ozet.uyarilar).toEqual({ takip_gun_atlandi: 1, takip_belge_bulunamadi: 1 });
    expect(ozet.zaman).toBe(SIMDI.toISOString());
    const satir = olaylar("takip_ozet")[0]!;
    expect(satir.uyarilar).toBe("takip_gun_atlandi=1,takip_belge_bulunamadi=1");
    expect(JSON.stringify(ozet) + JSON.stringify(satir)).not.toContain("GIZLI-BASLIK");
  });

  test("kaynak kapalıyken özet yazılmaz (D1'e dokunulmaz)", async () => {
    const bekci = new SahteBekci();
    await calistir(bekci, { manifestler: { kaynaklar: {} } as never });
    expect(await durumOku(TAKIP_SON_OZET_ADI)).toBeNull();
  });
});

describe("I-5: değişen MEVCUT belge bulunur (değişiklik belgesinin adından/numarasından/metninden); bulunamıyorsa kalıcı kaydedilir", () => {
  const GUN = "2026-12-20";
  const YENI_HTML = "<p>MADDE 1- (1) Yeni metin.</p>";
  const metni = async (): Promise<Belge> => htmlBelge(YENI_HTML, "MADDE 1- (1) Yeni metin.");

  test("birim: değişiklik başlığı tanıma, değiştirilen belge adı ve 'N sayılı' numaraları", () => {
    expect(degisiklikMi("Sentetik Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe(true);
    expect(degisiklikMi("Sentetik Üniversitesi Yönetmeliği")).toBe(false);
    expect(degisiklikTemeli("Sentetik Üniversitesi Lisans Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("Sentetik Üniversitesi Lisans Yönetmeliği");
    expect(degisiklikTemeli("Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun")).toBe("Sentetik Vergi Kanunu");
    expect(degisiklikTemeli("5237 Sayılı Sentetik Ceza Kanununda Değişiklik Yapılmasına Dair Kanun")).toBe("Sentetik Ceza Kanunu"); // baştaki "N sayılı" atılır
    expect(degisiklikTemeli("Sentetik Gümrük Tebliğinde Değişiklik Yapılmasına Dair Tebliğ (Seri No: 3)")).toBe("Sentetik Gümrük Tebliği");
    expect(degisiklikTemeli("Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun")).toBeNull(); // çoğul: tek belge adı yok
    expect(degisiklikTemeli("Sentetik Yönetmelik")).toBeNull();
    expect(sayilariCikar("6698 sayılı Kanun ve 5237 Sayılı Kanun, tekrar 6698 sayılı; 12 sayılı; 007 sayılı; 123456 sayılı")).toEqual(["6698", "5237"]);
    expect(sayilariCikar("a 111 sayılı Kanun b 222 sayılı Kanun c 333 sayılı Kanun d 444 sayılı Kanun")).toHaveLength(ATIF_AZAMI);
    expect(sayilariCikar("2024/5237 sayılı")).toEqual([]); // başka biçim (karar numarası): numara değil
  });

  const kur = (baslik: string, ara: (g: Govde) => CagriSonucu, ek?: (b: SahteBekci) => void) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, baslik)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", ara);
    ek?.(b);
    return b;
  };

  test("yönetmelik değişikliği: RG'de 'X Yönetmeliğinde Değişiklik…' yayımlanınca DEĞİŞTİRİLEN X Yönetmeliği (arşivde duran) yeniden okunur", async () => {
    await sonGunKoy("2026-12-19");
    const TEMEL = "Sentetik Üniversitesi Lisans Yönetmeliği";
    const kunye = bedestenKunyesi({ id: "555", no: "20260001", ad: TEMEL, tur: "KKY", tertip: "5" });
    const eski = await htmlBelge("<p>ESKİ</p>", "ESKİ METİN", kunye);
    await belgeYaz(ab, { belge: eski, kaynak: "bedesten", kaynak_kolu: "arsiv_tohum", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: false });
    const yeni = await metni();
    const bekci = kur(`${TEMEL.replace("Yönetmeliği", "Yönetmeliğinde")} Değişiklik Yapılmasına Dair Yönetmelik`, (g) => araYaniti(...(g.phrase === TEMEL ? [kunye] : [])), (b) => b.ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni)));
    logSpy.mockClear();
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual([`${TEMEL.replace("Yönetmeliği", "Yönetmeliğinde")} Değişiklik Yapılmasına Dair Yönetmelik`, TEMEL]);
    expect(sonuc.guncellenen).toBe(1);
    expect(olaylar("belge_yazildi").some((o) => o.kimlik === "bedesten_mevzuat:555" && o.durum === "guncellendi")).toBe(true);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as unknown[]).length).toBe(0); // aday sonuçlandı
  });

  test("başlıkta 'N sayılı' kanun numarası: numaraya göre aranır; seri güncelse (tertip 4/5) tr://kanun/<no>, eski seriyse (tertip 3) kaynak kimliğiyle yenilenir", async () => {
    await sonGunKoy("2026-12-19");
    const yeni = await metni();
    const kunyeler: Record<string, MevzuatKunye> = { "5237": bedestenKunyesi({ id: "7001", no: "5237", ad: "Sentetik Ceza Kanunu", tertip: "5" }), "1234": bedestenKunyesi({ id: "7002", no: "1234", ad: "Sentetik Eski Kanun", tertip: "3" }) };
    const baslik = "5237 Sayılı Kanun ile 1234 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
    const bekci = kur(baslik, (g) => araYaniti(...(g.mevzuat_no !== undefined && kunyeler[g.mevzuat_no] !== undefined ? [kunyeler[g.mevzuat_no]!] : [])), (b) => b.ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni)));
    const sonuc = await calistir(bekci);
    const noAramalari = bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined);
    expect(noAramalari.map((c) => c.govde)).toEqual([
      { mevzuat_no: "5237", turler: ["KANUN"], boyut: 5 },
      { mevzuat_no: "1234", turler: ["KANUN"], boyut: 5 },
    ]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/5237")).not.toBeNull();
    expect(await sicakBelgeGetir(ab, "tr://kanun/1234")).toBeNull(); // eski seri: adres türetilmez
    expect(await sicakBelgeGetir(ab, "bedesten_mevzuat:7002")).not.toBeNull();
    expect(sonuc.uyarilar).not.toContain("takip_kanun_serisi_belirsiz");
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_metni").map((c) => c.govde)).toEqual([{ mevzuat_id: "7001" }, { mevzuat_id: "7002" }]);
  });

  test("aynı numara iki seride (tertip 3 ve 5): güncel seri seçilir, eski seri yazılmaz ve belirsiz sayılmaz", async () => {
    await sonGunKoy("2026-12-19");
    const yeni = await metni();
    const eskiSeri = bedestenKunyesi({ id: "8001", no: "2000", ad: "Sentetik Çakışan Kanun", tertip: "3" });
    const yeniSeri = bedestenKunyesi({ id: "8002", no: "2000", ad: "Sentetik Çakışan Kanun", tertip: "5" });
    const bekci = kur("2000 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun", () => araYaniti(eskiSeri, yeniSeri), (b) => b.ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni)));
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_metni").map((c) => c.govde)).toEqual([{ mevzuat_id: "8002" }]);
    expect(sonuc.uyarilar).not.toContain("takip_belge_belirsiz");
    expect(await sicakBelgeGetir(ab, "tr://kanun/2000")).not.toBeNull();
  });

  test("çoklu başlık ('… ile Bazı Kanunlarda …'): atıf numaraları kalem metninden alınır (kalem_getir), ham arşiv kuyruğuna da gider; en çok ATIF_AZAMI numara yenilenir", async () => {
    await sonGunKoy("2026-12-19");
    const yeni = await metni();
    const baslik = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const rgHtml = "<p>MADDE 1- 6698 sayılı Kanunun 5 inci maddesi ... 5237 sayılı Kanunun 6 ncı maddesi ... 1111 sayılı Kanunun ... 2222 sayılı Kanunun ... 3333 sayılı Kanunun ...</p>";
    const rgBelge = await htmlBelge(rgHtml, "MADDE 1- 6698 sayılı Kanunun 5 inci maddesi ... 5237 sayılı Kanunun 6 ncı maddesi ... 1111 sayılı Kanunun ... 2222 sayılı Kanunun ... 3333 sayılı Kanunun ...");
    const bekci = kur(
      baslik,
      (g) => araYaniti(...(g.mevzuat_no === undefined ? [] : [bedestenKunyesi({ id: `70${g.mevzuat_no}`, no: g.mevzuat_no, ad: `Sentetik ${g.mevzuat_no} Kanunu`, tertip: "5" })])),
      (b) => b.ayarla("resmi_gazete/kalem_getir", belgeYaniti(rgBelge)).ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni)),
    );
    const sonuc = await calistir(bekci, { manifestler: AKTIF });
    expect(bekci.cagrilar.filter((c) => c.islem === "kalem_getir")).toHaveLength(1);
    expect(kuyruk.gonderilen).toHaveLength(1); // kalem_getir okuması okuma-yazma üreticisine verildi
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined).map((c) => c.govde.mevzuat_no)).toEqual(["6698", "5237", "1111"]);
    expect(sonuc.guncellenen).toBe(3);
    expect(sonuc.istek).toBeLessThanOrEqual(10);
  });

  describe("torba kanunda takiptekiler önde (`mevzuat_takip`)", () => {
    const TORBA = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const maddeler = (nolar: string[]) => nolar.map((no, i) => `MADDE ${i + 1}- ${no} sayılı Kanunun 5 inci maddesi değiştirilmiştir.`).join("\n");
    const takibeAl = (...adlar: string[]) => Promise.all(adlar.map((ad) => env.KUNYE_KV.put(`takip:v1:sahip:${ad}`, "{}")));
    const kos = async (metin: string, o: { baslik?: string } = {}) => {
      await sonGunKoy("2026-12-19");
      const rg = await htmlBelge(`<p>${metin}</p>`, metin);
      const yeni = await metni();
      const bekci = kur(
        o.baslik ?? TORBA,
        (g) => araYaniti(...(g.mevzuat_no === undefined ? [] : [bedestenKunyesi({ id: `70${g.mevzuat_no}`, no: g.mevzuat_no, ad: `Sentetik ${g.mevzuat_no} Kanunu`, tertip: "5" })])),
        (b) => b.ayarla("resmi_gazete/kalem_getir", belgeYaniti(rg)).ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni)),
      );
      const sonuc = await calistir(bekci, { manifestler: AKTIF });
      return { sonuc, aranan: bekci.cagrilar.flatMap((c) => (c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined ? [c.govde.mevzuat_no as string] : [])), disarida: (await durumOku(TAKIP_HATALAR_ADI))?.disarida };
    };
    beforeEach(async () => {
      const { keys } = await env.KUNYE_KV.list({ prefix: "takip:v1:" });
      await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
    });

    test("takipteki kanun sonda anılsa da yenilenir; istek sayısı artmaz, sığmayanlar yazılır", async () => {
      const metin = maddeler(["6698", "5237", "1111", "2222", "3333"]);
      const takipsiz = await kos(metin);
      expect(takipsiz.aranan).toEqual(["6698", "5237", "1111"]);
      expect(takipsiz.disarida).toEqual([{ id: "rg:20261220-1", gun: GUN, nolar: ["2222", "3333"] }]);
      await temizle();
      await takibeAl("3333/", "3333/5", "2222/geçici 1");
      const takipli = await kos(metin);
      expect(takipli.aranan).toEqual(["2222", "3333", "6698"]);
      expect(takipli.disarida).toEqual([{ id: "rg:20261220-1", gun: GUN, nolar: ["5237", "1111"] }]);
      expect(takipli.sonuc.istek).toBe(takipsiz.sonuc.istek);
    });

    test("üçten çok takip anılırsa ilk üçü yenilenir, dördüncüsü dışarıda kalan olarak yazılır", async () => {
      await takibeAl("1111/", "2222/", "3333/", "4444/");
      const { aranan, disarida } = await kos(maddeler(["6698", "1111", "2222", "3333", "4444"]));
      expect(aranan).toEqual(["1111", "2222", "3333"]);
      expect(disarida[0].nolar).toEqual(["6698", "4444"]);
    });

    test("metnin tarama sınırından sonra anılan takip de görülür; takipte olmayan için sınır değişmez", async () => {
      await takibeAl("4444/");
      const { aranan, disarida } = await kos([maddeler(["6698"]), "Hüküm. ".repeat(7_000), maddeler(["5555", "4444"])].join("\n"));
      expect(aranan).toEqual(["4444", "6698"]);
      expect(disarida[0].nolar).toEqual(["5555"]);
    });

    test("başlıktaki atıflarda da takipteki öndedir; aynı numaralı KHK takipteki kanun sayılmaz", async () => {
      await takibeAl("3333/", "1111/");
      const baslik = "1111 Sayılı Kanun Hükmünde Kararname, 6698 Sayılı Kanun, 5237 Sayılı Kanun ve 3333 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
      const { aranan, disarida } = await kos("Metin.", { baslik });
      expect(aranan).toEqual(["3333", "1111", "6698"]);
      expect(disarida).toEqual([{ id: "rg:20261220-1", gun: GUN, nolar: ["5237"] }]);
    });

    test("takip listesi okunamazsa gece sürer: sıra metindeki gibidir, sığmayanlar yine yazılır", async () => {
      await takibeAl("3333/");
      const bozuk = new Proxy(env.KUNYE_KV, { get: (h, ad) => (ad === "list" ? () => Promise.reject(new Error("kv")) : (Reflect.get(h, ad) as (...a: unknown[]) => unknown).bind(h)) });
      ab = sahteBaglam({ env: Object.create(ortam(kuyruk), { KUNYE_KV: { value: bozuk } }) as Env, saat: () => SIMDI });
      const { sonuc, aranan, disarida } = await kos(maddeler(["6698", "5237", "1111", "3333"]));
      expect(aranan).toEqual(["6698", "5237", "1111"]);
      expect(disarida[0].nolar).toEqual(["3333"]);
      expect(sonuc.uyarilar).toContain("takip_listesi_okunamadi");
      expect(sonuc.guncellenen).toBe(3);
    });
  });

  test("çıkarılamayan değişiklik (çoğul yönetmelik başlığı; kalem metninde numara yok) KALICI kaydedilir: takip_degisen_belge_bulunamadi + RG kalem kimliği", async () => {
    await sonGunKoy("2026-12-19");
    logSpy.mockClear();
    const bekci = kur("Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik", () => araYaniti());
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_degisen_belge_bulunamadi");
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: `rg:20261220-1`, gun: GUN }]);
    expect(olaylar("takip_degisen_belge_bulunamadi")).toEqual([expect.objectContaining({ kimlik: "rg:20261220-1", gun: GUN })]);
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_degisen_belge_bulunamadi).toBeGreaterThanOrEqual(1);

    // kanun grubunda kalem metninde de numara yoksa: aynı kayıt
    await temizle();
    await sonGunKoy("2026-12-19");
    const metinsiz = await htmlBelge("<p>MADDE 1- Numarasız.</p>", "MADDE 1- Numarasız.");
    const b2 = kur("Sentetik Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", () => araYaniti(), (b) => b.ayarla("resmi_gazete/kalem_getir", belgeYaniti(metinsiz)));
    await calistir(b2, { manifestler: AKTIF });
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan.map((x: { id: string }) => x.id)).toEqual(["rg:20261220-1"]);
  });

  test("hiçbir hedefte belge bulunamayan aday sonraki gecelerde yeniden denenir (BULUNAMADI_DENEME_AZAMI), sonra kalıcı kaydedilir; kaydedilen kalem yeniden eklenmez", async () => {
    expect(BULUNAMADI_DENEME_AZAMI).toBe(3);
    await sonGunKoy("2026-12-19");
    const bekci = (n: number) =>
      new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === GUN ? [kalem(g.gun, 1, "Sentetik Geç Gelen Kanun")] : [kalem(g.gun, 1, `Sentetik Duyuru ${n}`)]))
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu(`T${n}`)))
        .ayarla("bedesten/mevzuat_ara", araYaniti());
    const s1 = await calistir(bekci(1), { simdi: gece(1) });
    expect(s1.uyarilar).not.toContain("takip_degisen_belge_bulunamadi"); // ilk deneme: Bedesten geç güncelliyor olabilir
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { bul: number }[]).map((a) => a.bul)).toEqual([1]);
    const s2 = await calistir(bekci(2), { simdi: gece(2) });
    expect(s2.uyarilar).not.toContain("takip_degisen_belge_bulunamadi");
    const s3 = await calistir(bekci(3), { simdi: gece(3) });
    expect(s3.uyarilar).toContain("takip_degisen_belge_bulunamadi");
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: "rg:20261220-1", gun: GUN }]);
    expect((await durumOku(TAKIP_BEKLEYEN_ADI)).liste).toEqual([]);
  });
});

describe("N-1: eşleştirme güvenlik bekçileri (yakın-ıska başlık, tür süzgeci, kaynak kimliği ön eki)", () => {
  const GUN = "2026-12-20";
  const BASLIK = "Sentetik Vergi Kanunu";
  const calis = async (kunyeler: MevzuatKunye[], o: { turYaniti?: ReturnType<typeof turlerYaniti> } = {}) => {
    await sonGunKoy("2026-12-19");
    const yeni = await htmlBelge("<p>MADDE 1- (1) Metin.</p>", "MADDE 1- (1) Metin.");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", o.turYaniti ?? turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(...kunyeler))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(yeni));
    return { bekci, sonuc: await calistir(bekci) };
  };

  test.each([
    ["üst dizgi (X Kanununda Değişiklik Yapılmasına Dair Kanun)", "Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun"],
    ["ek sözcük sonda", "Sentetik Vergi Kanunu Ek"],
    ["ek sözcük başta", "Yeni Sentetik Vergi Kanunu"],
    ["alt dizgi", "Vergi Kanunu"],
    ["bir harf farkı", "Sentetik Vergi Kanunu2"],
  ])("yakın-ıska başlık (%s) alınmaz: yalnız BİREBİR (normalleştirilmiş) eşit başlık eşleşir", async (_ad, ad) => {
    const { bekci, sonuc } = await calis([bedestenKunyesi({ id: "11", no: "11", ad })]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sonuc.guncellenen).toBe(0);
    expect(sonuc.uyarilar).toContain("takip_belge_bulunamadi");
  });

  test("aynı adlı ama aranan türlerin DIŞINDA bir tür (kanun grubunda KKY) alınmaz", async () => {
    const { bekci, sonuc } = await calis([bedestenKunyesi({ id: "12", no: "12", ad: BASLIK, tur: "KKY" })]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sonuc.uyarilar).toContain("takip_belge_bulunamadi");
  });

  test("künye kimliği bedesten_mevzuat: ile başlamıyorsa metin istenmez (yanlış kimlik başka kaynağa gitmez)", async () => {
    const k = bedestenKunyesi({ id: "13", no: "13", ad: BASLIK });
    const bozuk = { ...k, kimlik: "baska_kaynak:13" } as MevzuatKunye;
    const { bekci, sonuc } = await calis([bozuk]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sonuc.uyarilar).toContain("takip_belge_okunamadi");
  });

  test("aynı adlı iki sonuç: biri aranan türde, öteki değil → tek eşleşme sayılır ve yalnız o yazılır", async () => {
    const { bekci, sonuc } = await calis([bedestenKunyesi({ id: "14", no: "14", ad: BASLIK, tur: "KKY" }), bedestenKunyesi({ id: "15", no: "15", ad: BASLIK })]);
    expect(bekci.cagrilar.find((c) => c.islem === "mevzuat_metni")!.govde).toEqual({ mevzuat_id: "15" });
    expect(sonuc.guncellenen).toBe(1);
  });
});

// belgeKimligi, tip denetimi için kullanılır (kullanılmayan içe aktarma uyarısı yok).
void belgeKimligi;

// =============================================================================================================
// düzeltme turu 2 (yeniden inceleme: task-11-rereview.md; koordinatör kararları R-1, R-2, R-3, m-1, m-2, m-5)
// =============================================================================================================

describe("R-1: 'N sayılı' atfı numaranın TÜRÜNE göre çözülür (KHK/CBK/yönetmelik/RG sayısı KANUN sayılmaz)", () => {
  test("birim: yalnız 'sayılı'dan sonra bir KANUN başlığı gelen numara kanun numarasıdır", () => {
    // KANUN DEĞİL: KHK, CBK, yönetmelik/tebliğ, Resmî Gazete sayısı, karar numaraları
    expect(sayilariCikar("659 sayılı Kanun Hükmünde Kararname ve 703 sayılı KHK")).toEqual([]);
    expect(sayilariCikar("109 sayılı Cumhurbaşkanlığı Kararnamesi")).toEqual([]);
    expect(sayilariCikar("14/7/2023 tarihli ve 32239 sayılı Resmî Gazete'de yayımlanan")).toEqual([]);
    expect(sayilariCikar("19/6/1956 tarihli ve 9356 sayılı Resmî Gazete'de")).toEqual([]); // 4 hane de RG sayısı olabilir
    expect(sayilariCikar("28/9/2005 tarihli ve 2005/9442 sayılı Bakanlar Kurulu Kararı")).toEqual([]);
    expect(sayilariCikar("Bakanlar Kurulunun 12/7/1982 tarihli ve 8/5000 sayılı Kararı")).toEqual([]);
    expect(sayilariCikar("1/1/2020 tarihli ve 3100 sayılı Yönetmelik")).toEqual([]);
    expect(sayilariCikar("3100 sayılı Tebliğ")).toEqual([]);
    expect(sayilariCikar("5510 sayılı")).toEqual([]); // belge türü belli değil: kanun SAYILMAZ
    // KANUN
    expect(sayilariCikar("6102 sayılı Türk Ticaret Kanunu")).toEqual(["6102"]);
    expect(sayilariCikar("5510 SAYILI SOSYAL SİGORTALAR KANUNU")).toEqual(["5510"]);
    expect(sayilariCikar("5510 Sayılı Kanun ile 6111 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun")).toEqual(["5510", "6111"]); // çok numaralı başlık
    expect(sayilariCikar("6698 sayılı Kanunun 5 inci maddesi")).toEqual(["6698"]);
    // RG sayısı ile kanun aynı cümlede: yalnız kanun
    expect(sayilariCikar("14/7/2023 tarihli ve 32239 sayılı Resmî Gazete'de yayımlanan 7456 sayılı Kanun")).toEqual(["7456"]);
  });

  test("birim: numara TÜRLENİR (kanun / khk / cbk); aynı numara iki türde ayrı atıftır; kendi numarası ve istenmeyen numaralar atılır", () => {
    expect(atiflariCikar("375 sayılı Kanun Hükmünde Kararnamenin 5 inci maddesi ve 375 sayılı Kanun")).toEqual([
      { no: "375", grup: "khk" },
      { no: "375", grup: "kanun" },
    ]);
    expect(atiflariCikar("109 sayılı Cumhurbaşkanlığı Kararnamesi")).toEqual([{ no: "109", grup: "cbk" }]);
    expect(atiflariCikar("7524 sayılı Kanun ile 5510 sayılı Kanun", { haric: new Set(["7524"]) })).toEqual([{ no: "5510", grup: "kanun" }]);
    expect(atiflariCikar("a 111 sayılı Kanun b 222 sayılı Kanun c 333 sayılı Kanun d 444 sayılı Kanun")).toHaveLength(ATIF_AZAMI);
    expect(kendiNumaralari("Vergi Kanunu (Kanun No: 7524)", "Kanun Numarası 6111, Kanun No. 12")).toEqual(new Set(["7524", "6111", "12"]));
    expect(kendiNumaralari("5510 sayılı Kanun")).toEqual(new Set());
  });

  test("birim: değişiklik başlığında BİRDEN ÇOK belge ya da numaralı ön ek varsa tek ad çıkarılmaz (numara yolu işler)", () => {
    expect(degisiklikTemeli("5510 Sayılı Kanun ile 6111 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun")).toBeNull();
    expect(degisiklikTemeli("2000 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun")).toBeNull(); // yalnız numara: ad yok
    expect(degisiklikTemeli("Sentetik A Kanunu ile Sentetik B Kanununda Değişiklik Yapılmasına Dair Kanun")).toBeNull();
    expect(degisiklikTemeli("Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun")).toBe("Sentetik Vergi Kanunu");
  });

  const GUN = "2026-12-20";
  const KHK_BASLIK = "7999 Sayılı Sentetik Kanun ile 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun (Kanun No: 7999)";
  const metinBelgesi = (metin: string): CagriSonucu => belgeYaniti({ kunye: null, mime: "text/plain", metin, ham_sha256: "d".repeat(64), ham_b64: null, uyarilar: [] });

  test("wrong-law (reviewer RR-B): KHK numarası KANUN numarası olarak ARANMAZ ve yazılmaz; KHK türünde aranır, künye kimliğiyle yazılır; kalemin kendi numarası (Kanun No) aranmaz", async () => {
    await sonGunKoy("2026-12-19");
    const kanun375 = bedestenKunyesi({ id: "375", no: "375", ad: "Sentetik Alakasız Eski Kanun", tertip: "5" }); // ölçüm: Kanun 375 ile KHK 375 birlikte var
    const khk375 = bedestenKunyesi({ id: "3750", no: "375", ad: "Sentetik KHK", tur: "KHK", tertip: "5" });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, KHK_BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      // sahte kaynak `turler` süzgecini UYGULAMAZ (en kötü durum): takip sonucu kendisi tür denetimi yapmalı
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no === "375" ? [kanun375, khk375] : [])))
      .ayarla("bedesten/mevzuat_metni", metinBelgesi("MADDE 1- KHK metni"));
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    const aramalar = bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde);
    expect(aramalar).toHaveLength(2); // kendi adı + KHK 375 (7999 = kalemin kendi numarası: aranmaz)
    expect(aramalar[1]).toEqual({ mevzuat_no: "375", turler: ["KHK"], boyut: 5 });
    expect(await sicakBelgeGetir(ab, "tr://kanun/375")).toBeNull(); // YANLIŞ KANUN yazılmadı
    expect(await sicakBelgeGetir(ab, "bedesten_mevzuat:3750")).not.toBeNull(); // KHK, kendi künye kimliğiyle
    expect(await sicakBelgeGetir(ab, "bedesten_mevzuat:375")).toBeNull();
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_metni").map((c) => c.govde)).toEqual([{ mevzuat_id: "3750" }]);
    expect(sonuc.guncellenen).toBe(1);
  });

  test("kalemin kendi numarası ('N Sayılı Bazı Kanunlar …' başındaki N) değiştirilen belge sayılmaz: yalnız atıf yapılan KHK aranır", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "7999 Sayılı Bazı Kanunlar ile 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci, { simdi: gece(1) });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined).map((c) => c.govde)).toEqual([{ mevzuat_no: "375", turler: ["KHK"], boyut: 5 }]);
  });

  test("wrong-law: KHK 375 aramasında yalnız KANUN türünde künye dönerse (yanlış tür) hiçbir şey yazılmaz; belge bulunamadı sayılır", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, KHK_BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no === "375" ? [bedestenKunyesi({ id: "375", no: "375", ad: "Sentetik Alakasız Eski Kanun", tertip: "5" })] : [])))
      .ayarla("bedesten/mevzuat_metni", metinBelgesi("MADDE 1- olmamalı"));
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(await sicakBelgeGetir(ab, "tr://kanun/375")).toBeNull();
    expect(sonuc.uyarilar).toContain("takip_belge_bulunamadi");
    expect(sonuc.guncellenen).toBe(0);
  });

  test("çok numaralı kanun başlığı ('5510 sayılı Kanun ile 6111 sayılı Kanunda Değişiklik …'): iki numara da KANUN türünde aranır (ilki kalemin kendi numarası olmadığı sürece)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, "5510 Sayılı Kanun ile 6111 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no === undefined ? [] : [bedestenKunyesi({ id: `70${g.mevzuat_no}`, no: g.mevzuat_no, ad: `Sentetik ${g.mevzuat_no} Kanunu`, tertip: "5" })])))
      .ayarla("bedesten/mevzuat_metni", metinBelgesi("MADDE 1- metin"));
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined).map((c) => c.govde)).toEqual([
      { mevzuat_no: "5510", turler: ["KANUN"], boyut: 5 },
      { mevzuat_no: "6111", turler: ["KANUN"], boyut: 5 },
    ]);
    expect(sonuc.guncellenen).toBe(2);
  });

  test("çoğul başlık: kalem metnindeki atıflar da türlenir (KHK → KHK türünde aranır); Kanun No ve başlıktaki kendi numara atlanır; RG sayısı numara sayılmaz", async () => {
    await sonGunKoy("2026-12-19");
    const baslik = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7999)";
    const metin = "MADDE 1- 7999 sayılı Kanun. 14/7/2023 tarihli ve 32239 sayılı Resmî Gazete'de yayımlanan 375 sayılı Kanun Hükmünde Kararnamenin 5 inci maddesi ... 6698 sayılı Kanunun 6 ncı maddesi ... 109 sayılı Cumhurbaşkanlığı Kararnamesi.";
    const rgBelge = await htmlBelge(`<p>${metin}</p>`, metin);
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, baslik)]))
      .ayarla("resmi_gazete/kalem_getir", belgeYaniti(rgBelge))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti())
      .ayarla("bedesten/mevzuat_metni", metinBelgesi("MADDE 1- metin"));
    await calistir(bekci, { simdi: gece(1), manifestler: AKTIF });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined).map((c) => c.govde)).toEqual([
      { mevzuat_no: "375", turler: ["KHK"], boyut: 5 },
      { mevzuat_no: "6698", turler: ["KANUN"], boyut: 5 },
      { mevzuat_no: "109", turler: ["CB_KARARNAME"], boyut: 5 },
    ]);
  });
});

describe("R-2: dolu kuyrukta EN DÜŞÜK öncelikli kayıt çıkar (bayat yeniden-denemeler önce); çıkanların kimliği kalıcı, uyarı sayı taşır", () => {
  const aday = (id: string, gun: string, ad: string, bul: number, o: { grup?: string; durum?: string } = {}) => ({
    id, gun, grup: o.grup ?? "kanun", durum: o.durum ?? "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: bul > 0 ? [{ t: "ad", ad }] : [], bulundu: false, bul,
  });

  test("reviewer RR-A: kuyruk dolu ve bayat (bul=2) adaylarla; taze adaylar GİRER, bayatlar çıkar, kimlikleri ve sayısı kalıcıdır", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [aday("rg:20261201-1", "2026-12-01", "Eski Bir Kanunu", 2), aday("rg:20261201-2", "2026-12-01", "Eski İki Kanunu", 2), aday("rg:20261201-3", "2026-12-01", "Eski Üç Kanunu", 2), aday("rg:20261201-4", "2026-12-01", "Eski Dört Kanunu", 2)],
    });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Taze Önemli Kanunu"), kalem(g.gun, 2, "Taze İkinci Kanunu"), kalem(g.gun, 3, "Taze Yönetmeliği")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    logSpy.mockClear();
    const sonuc = await calistir(bekci, { simdi: gece(1), sinirlar: { bekleyen: 4 } });
    const ara = bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase);
    expect(ara.slice(0, 3)).toEqual(["Taze Önemli Kanunu", "Taze İkinci Kanunu", "Taze Yönetmeliği"]); // taze üçü aynı gece işlendi (bayatlardan önce)
    expect(ara).not.toContain("Eski Bir Kanunu");
    expect(ara).not.toContain("Eski İki Kanunu");
    expect(ara).not.toContain("Eski Üç Kanunu");
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261201-1", "rg:20261201-2", "rg:20261201-3"]);
    expect(sonuc.uyarilar).toContain("takip_bekleyen_dolu");
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_bekleyen_dolu).toBe(3); // SAYI (3 aday çıktı)
    expect(olaylar("takip_bekleyen_dolu")).toEqual([expect.objectContaining({ gun: GUN_R2, adet: 3 })]);
    expect(tumGunluk().join("\n")).not.toContain("Eski Bir"); // başlık günlüğe yazılmaz
  });

  const GUN_R2 = "2026-12-20";

  test("eşit önceliklerde EN ESKİ gün çıkar (işlenebilir yeni aday girer); işlenemeyen (bekliyor) yeni aday girmez; kuyruk sınırı aşılmaz", async () => {
    await sonGunKoy("2026-12-18");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261210-1", "2026-12-10", "On Kanunu", 0), aday("rg:20261211-1", "2026-12-11", "On Bir Kanunu", 0)] });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Yeni Kanunu")]));
    await calistir(bekci, { simdi: gece(1), sinirlar: { bekleyen: 2 } }); // 12-19 (dünden eski: işlenebilir), 12-20 (dün: kapı kapalı)
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id).sort()).toEqual(["rg:20261211-1", "rg:20261219-1"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261210-1", "rg:20261220-1"]);
  });

  test("yeni aday en düşük öncelikliyse (kuyruktakiler kanun, yeni olan yönetmelik, aynı gün) YENİ aday girmez ve kimliği saklanır", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261220-8", "2026-12-20", "Sekiz Kanunu", 0, { durum: "bekliyor" }), aday("rg:20261220-9", "2026-12-20", "Dokuz Kanunu", 0, { durum: "bekliyor" })] });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Sentetik Yönetmeliği")]));
    const sonuc = await calistir(bekci, { simdi: gece(1), sinirlar: { bekleyen: 2 } });
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toEqual(["rg:20261220-8", "rg:20261220-9"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261220-1"]);
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_bekleyen_dolu).toBe(1);
    expect(sonuc.uyarilar).toContain("takip_bekleyen_dolu");
  });

  test("kesilen kimlik yeniden kuyruğa girmez (gün yeniden okunsa bile); kesilen listesi sınırlıdır", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: {}, atlanan: [], bulunamayan: [], gunler_yok: [], kesilen: ["rg:20261220-1"] });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Kesilmiş Kanunu"), kalem(g.gun, 2, "Taze Kanunu")]));
    await calistir(bekci, { simdi: gece(1) });
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toEqual(["rg:20261220-2"]);

    // sınır: 100'ü aşan kimlik listesi en eski kimlikleri düşürür
    await temizle();
    await sonGunKoy("2026-12-19");
    const bekci2 = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(Array.from({ length: 30 }, (_, i) => kalem(g.gun, i + 1, `Sentetik Sayılı ${i + 1} Kanunu`))));
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: {}, atlanan: [], bulunamayan: [], gunler_yok: [], kesilen: Array.from({ length: 98 }, (_, i) => `rg:20260101-${i + 1}`) });
    const sonuc2 = await calistir(bekci2, { simdi: gece(1) });
    const kesilen = (await durumOku(TAKIP_HATALAR_ADI)).kesilen as string[];
    expect(kesilen).toHaveLength(100); // 98 + 5 yeni − 3 en eski
    expect(kesilen.slice(-5)).toEqual(["rg:20261220-26", "rg:20261220-27", "rg:20261220-28", "rg:20261220-29", "rg:20261220-30"]);
    expect(sonuc2.uyarilar).toContain("takip_aday_kesildi:2026-12-20");
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar["takip_aday_kesildi:2026-12-20"]).toBe(5); // gün sınırı (25) aşıldı: kaç aday kesildi
  });
});

describe("okunamayan mükerrer sayı (Tur 7 O, I-3): gün kapanmaz, 3 gece sonra kalıcı kayıtla atlanır", () => {
  const gece = (n: number) => new Date(`2026-12-${20 + n}T00:30:00.000Z`);
  const GUN = "2026-12-20";
  /** 20 Aralık'ın 1. mükerreri `sebep` ile düşer; `null` ise okunur. */
  const kur = (sebep: string | null) =>
    new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => {
        if (g.mukerrer === undefined) return fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)], g.gun === GUN ? ["mukerrer_sayi_var:1"] : []);
        return sebep === null ? fihristYaniti([kalem(g.gun, 1, "Sentetik Mükerrer Duyuru", { mukerrer: g.mukerrer })]) : { tamam: false, sebep: sebep as never };
      })
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")));

  test.each(["ayristirma_kaymasi", "http_404"])("%s: gün kapanmaz, uyarı günü ve sayıyı söyler; mükerrer geri gelince okunur, sayaç silinir", async (sebep) => {
    await sonGunKoy("2026-12-19");
    const s = await calistir(kur(sebep), { simdi: gece(1) });
    expect(s.uyarilar).toContain("takip_mukerrer_okunamadi:2026-12-20/M1");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["mukerrer:2026-12-20/M1"]).toEqual({ n: 1, gece: "2026-12-21" });

    await calistir(kur(null), { simdi: gece(2) });
    expect((await rgSatirlari()).map((r) => r.kimlik)).toContain("tr://rg/2026-12-20/M1/1");
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect([hatalar.sayac["mukerrer:2026-12-20/M1"], hatalar.mukerrer_yok]).toEqual([undefined, []]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-21" });
  });

  test("3. gecede gün + sayı kalıcı yazılır, gün kapanır; ana fihristin kalemleri kaybolmaz ve mükerrer yeniden sorulmaz", async () => {
    await sonGunKoy("2026-12-19");
    for (const n of [1, 2]) await calistir(kur("ayristirma_kaymasi"), { simdi: gece(n) });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
    const s = await calistir(kur("ayristirma_kaymasi"), { simdi: gece(OGE_HATA_ESIGI) });
    expect(s.uyarilar).toContain("takip_mukerrer_atlandi:2026-12-20/M1");
    expect((await durumOku(TAKIP_HATALAR_ADI)).mukerrer_yok).toEqual([{ gun: GUN, sayi: 1 }]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    expect((await rgSatirlari()).map((r) => r.kimlik)).toContain("tr://rg/2026-12-20/1");

    await sonGunKoy("2026-12-19"); // gün yeniden okunsa da kayıtlı mükerrer sorulmaz
    const b = kur("ayristirma_kaymasi");
    await calistir(b, { simdi: gece(4) });
    expect(b.cagrilar.filter((c) => c.govde.mukerrer !== undefined)).toEqual([]);
  });

  test("503: gün kapanmaz ve sayaç işlemez (kaynak sorunu; mükerrerin suçu değil)", async () => {
    await sonGunKoy("2026-12-19");
    await calistir(kur("http_503"), { simdi: gece(1) });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
    expect((await durumOku(TAKIP_HATALAR_ADI))?.sayac?.["mukerrer:2026-12-20/M1"]).toBeUndefined();
  });
});

describe("R-3: fihristi 404 dönen gün 3 gece denenir (gün ilerlemez), sonra kalıcı kayıtla atlanır", () => {
  const BASLIK = "Sentetik Kayıp Kanunu";
  const kur = (j404: boolean) =>
    new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => (j404 && g.gun === "2026-12-20" ? { tamam: false, sebep: "http_404" } : fihristYaniti([kalem(g.gun, 1, g.gun === "2026-12-20" ? BASLIK : `Sentetik Duyuru ${g.gun}`)])))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());

  test("geçici 404 (reviewer RR-C): gece 1 gün ilerlemez; sayfa geri gelince gün okunur, kalemleri ve adayı YAZILIR, sayaç temizlenir", async () => {
    await sonGunKoy("2026-12-19");
    const b1 = kur(true);
    const s1 = await calistir(b1, { simdi: gece(1) });
    expect(s1.uyarilar).toContain("takip_gun_yok");
    expect(b1.cagrilar).toHaveLength(1);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["gun:2026-12-20"]).toEqual({ n: 1, gece: "2026-12-21" });
    expect(await rgSatirlari()).toEqual([]);

    // aynı gece yeniden çalışırsa tekrar SAYILMAZ (sayaç gece başına bir)
    await calistir(kur(true), { simdi: gece(1) });
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["gun:2026-12-20"].n).toBe(1);

    const b2 = kur(false); // sayfa geri geldi
    const s2 = await calistir(b2, { simdi: gece(2) });
    expect(s2.uyarilar).not.toContain("takip_gun_yok");
    expect(b2.cagrilar.filter((c) => c.islem === "fihrist").map((c) => c.govde.gun)).toEqual(["2026-12-20", "2026-12-21"]);
    expect((await rgSatirlari()).map((s) => s.kimlik)).toContain("tr://rg/2026-12-20/1"); // gün kalemleri sıcağa yazıldı
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-21" });
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar.sayac["gun:2026-12-20"]).toBeUndefined();
    expect(hatalar.gunler_yok).toEqual([]);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toContain("rg:20261220-1"); // aday kuyrukta (ya da işlendi): kayıp yok
  });

  test("kalıcı 404: 3. gecede gün atlanır (gunler_yok kalıcı, günlük + uyarı), aynı çalıştırmada sonraki günler okunur; kalıcı kayıt sonraki gecelerde yeniden denenmez", async () => {
    expect(OGE_HATA_ESIGI).toBe(3);
    await sonGunKoy("2026-12-19");
    for (const n of [1, 2]) {
      const b = kur(true);
      const s = await calistir(b, { simdi: gece(n) });
      expect(s.uyarilar, `gece ${n}`).toContain("takip_gun_yok");
      expect(b.cagrilar.map((c) => c.govde.gun), `gece ${n}`).toEqual(["2026-12-20"]); // 404 günü sonraki günleri bekletir
      expect(await durumOku(TAKIP_SON_GUN_ADI), `gece ${n}`).toEqual({ gun: "2026-12-19" });
      expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["gun:2026-12-20"].n, `gece ${n}`).toBe(n);
    }
    logSpy.mockClear();
    const b3 = kur(true);
    const s3 = await calistir(b3, { simdi: gece(3) });
    expect(s3.uyarilar).toContain("takip_gun_atlandi");
    expect(s3.uyarilar).not.toContain("takip_gun_yok");
    expect(b3.cagrilar.filter((c) => c.islem === "fihrist").map((c) => c.govde.gun)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22"]); // atlandı, sonrakiler okundu
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-22" });
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar.gunler_yok).toEqual(["2026-12-20"]);
    expect(hatalar.sayac["gun:2026-12-20"]).toBeUndefined();
    expect(olaylar("takip_gun_atlandi")).toEqual([expect.objectContaining({ gun: "2026-12-20" })]);
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_gun_atlandi).toBe(1);
    expect((await rgSatirlari()).map((s) => s.kimlik)).not.toContain("tr://rg/2026-12-20/1"); // atlanan günün kalemi yok
  });
});

describe("m-1: kaynağın o gece yanıt vermediği ilk çağrıyı vuran aday sırayı tıkamaz; genel kesintide kimse suçlanmaz", () => {
  const X = "Sentetik Zehirli Kanun";
  const Y = "Sentetik Iyi Kanun";
  const aday = (id: string, gun: string, ad: string) => ({ id, gun, grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 });
  const kur = (xYaniti: CagriSonucu) =>
    new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", (g) => (g.phrase === X ? xYaniti : araYaniti(bedestenKunyesi({ id: "9200", no: "9200", ad: Y, tertip: "5" }))))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti({ kunye: null, mime: "text/plain", metin: "MADDE 1- iyi", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] }));

  test("reviewer RR-P1b: eski günün adayı İLK Bedesten çağrısında 500 verir (tür listesi çağrılmıyor): aynı gece sıradaki iyi aday YAZILIR; zehirli aday sonradan suçlanır", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T1"))); // baz var, kapalı aday yok: tür listesi istenmez
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261218-1", "2026-12-18", X), aday("rg:20261219-1", "2026-12-19", Y)] });
    const b = kur({ tamam: false, sebep: "http_500" });
    const s = await calistir(b, { simdi: gece(1) });
    expect(b.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual([X, Y]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/9200")).not.toBeNull(); // iyi aday aynı gece yazıldı (önceden zehirli aday her gece öne geçip aşamayı durduruyordu)
    expect(s.uyarilar).toContain("takip_istek_hatasi:http_500");
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["rg:20261218-1"]).toEqual({ n: 1, gece: "2026-12-21" }); // kaynak sonradan yanıt verdi: zehirli aday suçlandı
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id)).toEqual(["rg:20261218-1"]); // iyi aday bitti, zehirli kuyrukta
  });

  test("genel kesinti: iki aday da kaynak yanıtsızken düşer → aşama durur (en çok SUPHELI_AZAMI çağrı), kimse suçlanmaz, hiçbir aday kaybolmaz; tek zehirli aday da sağlık kanıtı yokken suçlanmaz", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T1")));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261217-1", "2026-12-17", X), aday("rg:20261218-1", "2026-12-18", `${X} İki`), aday("rg:20261219-1", "2026-12-19", `${X} Üç`)] });
    for (let n = 1; n <= OGE_HATA_ESIGI + 1; n++) {
      const b = new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
        .ayarla("bedesten/mevzuat_ara", { tamam: false, sebep: "http_503" });
      await calistir(b, { simdi: gece(n) });
      expect(b.sayi("bedesten/mevzuat_ara"), `gece ${n}`).toBe(2); // üçüncü aday denenmedi
    }
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar === null || (hatalar.atlanan.length === 0 && Object.keys(hatalar.sayac).length === 0)).toBe(true);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as unknown[]).length).toBe(3);
  });
});

describe("m-2: hata almış aday, hata almamış adaydan SONRA denenir (sıra iddiası gerçek)", () => {
  test("gece 1: eski gündeki X düşer (sayaç 1); gece 2: yeni gündeki Y önce denenir", async () => {
    const X = "Sentetik Zehirli Kanun";
    const Y = "Sentetik Iyi Kanun";
    await sonGunKoy("2026-12-20", { baz: false }); // baz yok: tür listesi alınır (kaynağın yanıt verdiği kanıtlanır → X doğrudan suçlanır)
    const aday = (id: string, gun: string, ad: string) => ({ id, gun, grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261218-1", "2026-12-18", X), aday("rg:20261219-1", "2026-12-19", Y)] });
    const kur = () =>
      new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
        .ayarla("bedesten/mevzuat_ara", (g) => (g.phrase === X ? { tamam: false, sebep: "http_500" } : araYaniti()));
    const b1 = kur();
    await calistir(b1, { simdi: gece(1) });
    expect(b1.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual([X]); // doğrudan suçlandı ve aşama durdu
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["rg:20261218-1"].n).toBe(1);
    const b2 = kur();
    await calistir(b2, { simdi: gece(2) });
    expect(b2.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)[0]).toBe(Y); // Y önce
  });
});

describe("m-5: takip_tur_bilinmiyor gece başına bir kez (tür kodu başına değil)", () => {
  test("bütün tür kodlarında iki taraf da karşılaştırılamıyor: uyarı sayısı 1", async () => {
    await sonGunKoy("2026-12-19", { baz: false });
    const bos = Object.fromEntries(TUM_TURLER.map((k): [string, [number | null, string | null]] => [k, [null, null]]));
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(bos));
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem("2026-12-20", 1, "Sentetik Sessiz Kanunu")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(bos))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(bekci, { simdi: gece(1) });
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_tur_bilinmiyor).toBe(1);
  });
});

// =============================================================================================================
// düzeltme turu 3 (yeniden inceleme 2: task-rereview-2.md; koordinatör kararları S-1, ad doğrulaması, m-N1, m-N2, m-N4)
// =============================================================================================================

describe("S-1: numaranın türü KENDİ başlığından okunur (KHK/CBK/RG kısaltması hiçbir koşulda KANUN numarası olmaz; ıska kabul, yanlış kanun kabul değil)", () => {
  test("birim: reviewer P-H KHK tam başlık biçimleri (X Kanununda Değişiklik … Kanun Hükmünde Kararname) KANUN sayılmaz", () => {
    const tablo: [string, { no: string; grup: string }[]][] = [
      ["521 sayılı Danıştay Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname", []], // ıska (KHK olduğu kesin değil): kanun DEĞİL
      ["666 sayılı Kamu Görevlileri Kanununda Değişiklik Yapılmasına Dair Kanun Hükmünde Kararnamenin 5 inci maddesi", []],
      ["190 sayılı Genel Kadro ve Usulü Hakkında Kanun Hükmünde Kararname", [{ no: "190", grup: "khk" }]],
      ["700 sayılı Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
      ["659 sayılı Kanunlarda Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
      ["703 sayılı Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
      ["6111 sayılı Bazı Alacakların Yeniden Yapılandırılması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun", []], // gerçek bir KANUN: ıska kabul
      ["5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu", [{ no: "5510", grup: "kanun" }]],
      [`700 sayılı Bazı Kanun ve ${"Sentetik Uzun Ad ".repeat(12)}Kanun Hükmünde Kararname`, []], // KHK ifadesi 160 kod biriminin ÖTESİNDE: yine belirsiz
    ];
    for (const [metin, beklenen] of tablo) expect(atiflariCikar(metin), metin).toEqual(beklenen);
  });

  test("birim: KHK/CBK/RG kısaltmaları, ASCII katlanmış ve 'hükmündeki' yazımları; numara başka numaranın kanun sözcüğünü KULLANMAZ", () => {
    const tablo: [string, { no: string; grup: string }[]][] = [
      ["375 sayılı KHK'nin 5 inci maddesi ile 6102 sayılı Kanunun 3 üncü maddesi", [{ no: "375", grup: "khk" }, { no: "6102", grup: "kanun" }]], // pencere 6102'nin başlığına TAŞMAZ
      ["109 sayılı CBK ve 6102 sayılı Kanun", [{ no: "109", grup: "cbk" }, { no: "6102", grup: "kanun" }]],
      ["9356 sayılı RG'de yayımlanan 6102 sayılı Kanun", [{ no: "6102", grup: "kanun" }]],
      ["Resmî Gazete'nin 6102 sayılı nüshasında yayımlanan 5510 sayılı Kanun", [{ no: "5510", grup: "kanun" }]],
      ["375 SAYILI KANUN HUKMUNDE KARARNAMENIN 5 inci maddesi", [{ no: "375", grup: "khk" }]],
      ["375 sayılı Kanun Hükmündeki Kararnamenin 5 inci maddesi", [{ no: "375", grup: "khk" }]],
      ["375 Sayılı KHK ile 6102 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun", [{ no: "375", grup: "khk" }, { no: "6102", grup: "kanun" }]],
      ["700 sayılı Bazı Kanun ve KHK'lerde Değişiklik", []], // kısaltma başlıkta anılıyor: belirsiz
      ["6102 sayılı Bazı KHK ve Kanunlarda Değişiklik Yapılmasına Dair Kanun", []], // KHK kısaltması başta DEĞİL, kanun sözcüğünden önce: belirsiz
      ["9356 sayılı RG'de yayımlanan Kanunun 5 inci maddesi", []], // RG kısaltması: sayı RG sayısıdır
      ["6102 sayılı Kanun ve CBK hükümleri", []], // aynı: belirsiz (ıska)
      ["5510 SAYILI SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU İLE 375 SAYILI KANUN HÜKMÜNDE KARARNAMEDE", [{ no: "5510", grup: "kanun" }, { no: "375", grup: "khk" }]],
      ["375 SAYILI BAKANLAR KURULU KARARNAMESİ İLE 6102 SAYILI KANUN", [{ no: "6102", grup: "kanun" }]],
      ["6102 SAYILI TÜRK TİCARET KANUNU İLE 375 SAYILI KHK", [{ no: "6102", grup: "kanun" }, { no: "375", grup: "khk" }]],
      ["32239 SAYILI RESMÎ GAZETE'DE YAYIMLANAN 6102 SAYILI KANUN", [{ no: "6102", grup: "kanun" }]],
      ["13/1/2011 tarihli ve 6102 sayılı Türk Ticaret Kanununun 5 inci maddesi. MADDE 2- 5/6/1986 tarihli ve 3294 sayılı Sosyal Yardımlaşma Kanununun. MADDE 3- 659 sayılı Kanun Hükmünde Kararnamenin ek 1 inci maddesi.", [{ no: "6102", grup: "kanun" }, { no: "3294", grup: "kanun" }, { no: "659", grup: "khk" }]],
    ];
    for (const [metin, beklenen] of tablo) expect(atiflariCikar(metin), metin).toEqual(beklenen);
    // KANUN numarası listesine KHK/CBK numarası HİÇBİR biçimde giremez
    for (const [metin, beklenen] of tablo) expect(sayilariCikar(metin), metin).toEqual(beklenen.filter((a) => a.grup === "kanun").map((a) => a.no));
  });

  // reviewer P-B: uçtan uca. DÜNYA: her numara her türde VAR (en kötü durum); sahte kaynak `turler` süzgecini UYGULAMAZ, istenen türleri döner.
  const GUN = "2026-12-20";
  type Vaka = { ad: string; baslik: string; govde?: string; beklenen: string[]; ihmal?: string[] };
  const kunyeDunya = (tur: string, no: string, tertip: string | null): MevzuatKunye => bedestenKunyesi({ id: `${tur}-${no}`, no, ad: `DUNYA ${tur} ${no}`, tur, tertip });
  async function vakaKos(v: Vaka, tertip: string | null = "5"): Promise<{ metni: string[]; sicak: string[] }> {
    await temizle();
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, v.baslik)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", (g) => (g.mevzuat_no === undefined ? araYaniti() : araYaniti(...(g.turler as string[]).map((t) => kunyeDunya(t, g.mevzuat_no, tertip)))))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti({ kunye: null, mime: "text/plain", metin: "MADDE 1- metin", ham_sha256: "d".repeat(64), ham_b64: null, uyarilar: [] }));
    if (v.govde !== undefined) bekci.ayarla("resmi_gazete/kalem_getir", belgeYaniti(await htmlBelge(`<p>${v.govde}</p>`, v.govde)));
    await calistir(bekci, { simdi: gece(1), manifestler: AKTIF });
    return {
      metni: bekci.cagrilar.filter((c) => c.islem === "mevzuat_metni").map((c) => c.govde.mevzuat_id as string),
      sicak: (await DB.prepare("SELECT kimlik FROM belge WHERE tur != 'rg' ORDER BY kimlik").all<{ kimlik: string }>()).results.map((r) => r.kimlik),
    };
  }
  /** `beklenen`: okunması GEREKEN belgeler (`<TÜR>-<no>`); `ihmal`: kabul edilen ıskalar (belirsiz biçim). Yanlış belge (beklenen dışı) HİÇBİR vakada olmamalı. */
  const VAKALAR: Vaka[] = [
    { ad: "V01 çok-kanun + KHK", baslik: "5510 Sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ile 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun", beklenen: ["KANUN-5510", "KHK-375"] },
    { ad: "V02 başta kendi numara + KHK", baslik: "7999 Sayılı Kanun ile 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun (Kanun No: 7999)", beklenen: ["KHK-375"] },
    { ad: "V03 KHK 703 tam başlık (başlıkta)", baslik: "703 Sayılı Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun", beklenen: [], ihmal: ["KHK-703"] },
    { ad: "V04 gövdede KHK 703 tam başlık", baslik: "Türk Ticaret Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 703 sayılı Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararnamenin 5 inci maddesi", beklenen: [], ihmal: ["KHK-703"] },
    { ad: "V05 gövdede KHK kısaltması + kanun", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 375 sayılı KHK'nin 5 inci maddesi ile 6102 sayılı Kanunun 3 üncü maddesi", beklenen: ["KHK-375", "KANUN-6102"] },
    { ad: "V06 gövdede CBK kısaltması", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 109 sayılı CBK ve 6102 sayılı Kanun", beklenen: ["CB_KARARNAME-109", "KANUN-6102"] },
    { ad: "V07 gövdede RG sayısı kısaltması", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 9356 sayılı RG'de yayımlanan 6102 sayılı Kanun", beklenen: ["KANUN-6102"] },
    { ad: "V08 gövdede ASCII katlanmış KHK", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 375 SAYILI KANUN HUKMUNDE KARARNAMENIN 5 inci maddesi", beklenen: ["KHK-375"] },
    { ad: "V09 gövdede 'Kanun Hükmündeki'", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 375 sayılı Kanun Hükmündeki Kararnamenin 5 inci maddesi", beklenen: ["KHK-375"] },
    { ad: "V10 yönetmelik başlığında 'N sayılı Kanun'", baslik: "5510 Sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu Uyarınca Düzenlenen Prim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", beklenen: [] },
    { ad: "V11 tebliğ başlığında 'N sayılı Kanun'", baslik: "5520 Sayılı Kurumlar Vergisi Kanunu Genel Tebliği (Seri No: 1)", beklenen: [] },
    { ad: "V12 CBK değişikliği", baslik: "Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 85)", beklenen: [] },
    { ad: "V13 KHK kalemi (kanun olmayan grup: numara aranmaz)", baslik: "375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", beklenen: [] },
    { ad: "V14 BÜYÜK HARF", baslik: "5510 SAYILI SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU İLE 375 SAYILI KANUN HÜKMÜNDE KARARNAMEDE DEĞİŞİKLİK YAPILMASINA DAİR KANUN", beklenen: ["KANUN-5510", "KHK-375"] },
    { ad: "V15 başlıkta RG sayısı", baslik: "30/12/2020 tarihli ve 31351 sayılı Resmî Gazete'de Yayımlanan 7256 sayılı Kanunda Değişiklik Yapılmasına Dair Kanun", beklenen: ["KANUN-7256"] },
    { ad: "V16 'Kanun No' ve başlıkta numara", baslik: "5510 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7524)", beklenen: ["KANUN-5510"] },
    { ad: "V17 başlıkta KHK kısaltması", baslik: "375 Sayılı KHK ile 6102 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun", beklenen: ["KHK-375", "KANUN-6102"] },
    { ad: "V18 başta 'Bazı' (kendi numara)", baslik: "6111 Sayılı Bazı Alacakların Yeniden Yapılandırılması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanunda Değişiklik Yapılmasına Dair Kanun", beklenen: [] },
    { ad: "V19 gövdede RG nüshası", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- Resmî Gazete'nin 6102 sayılı nüshasında yayımlanan 5510 sayılı Kanun", beklenen: ["KANUN-5510"] },
    { ad: "V20 gövde tipik", baslik: "Türk Ticaret Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7524)", govde: "Kanun No. 7524 MADDE 1- 13/1/2011 tarihli ve 6102 sayılı Türk Ticaret Kanununun 5 inci maddesi. MADDE 2- 5/6/1986 tarihli ve 3294 sayılı Sosyal Yardımlaşma ve Dayanışmayı Teşvik Kanununun. MADDE 3- 659 sayılı Kanun Hükmünde Kararnamenin ek 1 inci maddesi.", beklenen: ["KANUN-6102", "KANUN-3294", "KHK-659"] },
    // reviewer rr3 (düzeltme turu 4): CBK analoğu (S-2), uzun pencere, RG nüshası
    { ad: "W01 CBK analoğu başlıkta (kanun sözcüğü önce)", baslik: "109 Sayılı Kamu Görevlileri Kanununun Uygulanmasına İlişkin Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Kanun", beklenen: [], ihmal: ["CB_KARARNAME-109"] },
    { ad: "W02 CBK analoğu gövdede", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 10/7/2018 tarihli ve 109 sayılı Kamu Görevlileri Kanununun Uygulanmasına İlişkin Cumhurbaşkanlığı Kararnamesinin 5 inci maddesi", beklenen: [], ihmal: ["CB_KARARNAME-109"] },
    { ad: "W03 CBK kısa gövdede", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 109 sayılı Cumhurbaşkanlığı Kararnamesinin 5 inci maddesi", beklenen: ["CB_KARARNAME-109"] },
    { ad: "W04 KHK ifadesi 320 kod biriminin ötesinde (gövdede)", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: `MADDE 1- 375 sayılı Kamu Kanununda ${"alfa beta gama delta ".repeat(16)}Kanun Hükmünde Kararnamenin 5 inci maddesi`, beklenen: [], ihmal: ["KHK-375"] },
    { ad: "W05 belirsiz KHK tam başlığı gövdede", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 521 sayılı Danıştay Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararnamenin 5 inci maddesi", beklenen: [], ihmal: ["KHK-521"] },
    { ad: "W06 KHK + kanun karışık gövde", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 375 sayılı Kanun Hükmünde Kararname ile Türk Ticaret Kanunu. 6102 sayılı Türk Ticaret Kanunu", beklenen: ["KHK-375", "KANUN-6102"] },
    { ad: "W07 RG nüshası (tek atıf)", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- Resmî Gazete'nin 6102 sayılı nüshasında yayımlanan Kanunun 5 inci maddesi", beklenen: [] },
    { ad: "W08 mükerrer sayı (RG sayısı, 5 hane)", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", govde: "MADDE 1- 31351 sayılı mükerrer sayısında yayımlanan Kanunun 5 inci maddesi", beklenen: [] },
  ];

  test.each(VAKALAR)("uçtan uca $ad: okunan belgeler beklenenle AYNI; yanlış belge (KHK/CBK numarası kanun olarak) YOK", async (v) => {
    const r = await vakaKos(v);
    expect([...r.metni].sort(), v.ad).toEqual([...v.beklenen].sort());
    // kanun adresi (tr://kanun/N) yalnız beklenen KANUN numaraları için yazılmış olabilir
    const kanunlar = r.sicak.filter((k) => k.startsWith("tr://kanun/")).map((k) => `KANUN-${k.slice("tr://kanun/".length)}`);
    for (const k of kanunlar) expect(v.beklenen, `${v.ad}: ${k} yazılmamalıydı`).toContain(k);
  });

  test("tertip: numara yalnız eski seride (3) varsa kaynak kimliğiyle, güncel seride (4/5) tr://kanun/<no> ile yazılır; bilinmeyen seri yazılmaz", async () => {
    const v: Vaka = { ad: "x", baslik: "6102 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun", beklenen: ["KANUN-6102"] };
    const bilinmeyen = await vakaKos(v, null);
    expect(bilinmeyen.sicak).toEqual([]);
    expect(bilinmeyen.metni).toEqual([]);
    const eski = await vakaKos(v, "3");
    expect(eski.sicak).toEqual(["bedesten_mevzuat:KANUN-6102"]);
    expect(eski.metni).toEqual(["KANUN-6102"]);
    for (const tertip of ["4", "5"]) expect((await vakaKos(v, tertip)).sicak, `tertip=${tertip}`).toEqual(["tr://kanun/6102"]);
  });
});


describe("m-N1: tek belgeli yönetmelik/tebliğ adı ' ile ' / 'Bazı' içerse de değiştirilen belge olarak aranır (koruma yalnız çoğul KANUN başlıklarında)", () => {
  test("birim", () => {
    expect(degisiklikTemeli("Personel Alımı ile Atama Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("Personel Alımı ile Atama Yönetmeliği");
    expect(degisiklikTemeli("Meslek Yüksekokulları ile Önlisans Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("Meslek Yüksekokulları ile Önlisans Yönetmeliği");
    expect(degisiklikTemeli("Bazı Hastalıkların Bildirimi Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("Bazı Hastalıkların Bildirimi Yönetmeliği");
    expect(degisiklikTemeli("Sentetik Ürünler ile Ölçüler Tebliğinde Değişiklik Yapılmasına Dair Tebliğ")).toBe("Sentetik Ürünler ile Ölçüler Tebliği");
    // kanunlarda koruma sürer
    expect(degisiklikTemeli("Sentetik A Kanunu ile Sentetik B Kanununda Değişiklik Yapılmasına Dair Kanun")).toBeNull();
    expect(degisiklikTemeli("Bazı Hastalıkların Bildirimi Kanununda Değişiklik Yapılmasına Dair Kanun")).toBeNull();
    // yönetmelikte de başka numara varsa (birden çok belge) tek ad çıkarılmaz
    expect(degisiklikTemeli("5510 Sayılı Kanun ile 6111 Sayılı Kanun Uyarınca Düzenlenen Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik")).toBeNull();
  });

  test("uçtan uca: değiştirilen yönetmelik adla aranır, kalıcı 'bulunamadı' kaydı AÇILMAZ (ilk gece)", async () => {
    await sonGunKoy("2026-12-19");
    const BASLIK = "Personel Alımı ile Atama Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem("2026-12-20", 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual([BASLIK, "Personel Alımı ile Atama Yönetmeliği"]);
    expect(sonuc.uyarilar).not.toContain("takip_degisen_belge_bulunamadi");
  });
});

describe("m-N2: kuyruk doluyken işlenebilir (hazır) aday, henüz işlenemeyen (kapı kapalı, bekliyor) aday için çıkarılmaz", () => {
  const aday = (id: string, gun: string, ad: string) => ({ id, gun, grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 });

  test("reviewer E1: dört hazır aday dolu kuyrukta; üç yeni 'bekliyor' aday girmez (kimlikleri kalıcı, sayı 3); hazır adaylar o gece aranır", async () => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261215-1", "2026-12-15", "Bes Kanunu"), aday("rg:20261216-1", "2026-12-16", "Alti Kanunu"), aday("rg:20261217-1", "2026-12-17", "Yedi Kanunu"), aday("rg:20261218-1", "2026-12-18", "Sekiz Kanunu")] });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Yeni A Kanunu"), kalem(g.gun, 2, "Yeni B Kanunu"), kalem(g.gun, 3, "Yeni C Yönetmeliği")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0"))) // gösterge değişmedi: kapı kapalı kalır
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci, { simdi: gece(1), sinirlar: { bekleyen: 4 } });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual(["Bes Kanunu", "Alti Kanunu", "Yedi Kanunu", "Sekiz Kanunu"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261220-1", "rg:20261220-2", "rg:20261220-3"]);
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_bekleyen_dolu).toBe(3);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id).sort()).toEqual(["rg:20261215-1", "rg:20261216-1", "rg:20261217-1", "rg:20261218-1"]);
    expect(sonuc.uyarilar).toContain("takip_bekleyen_dolu");
  });

  test("bayat yeniden-denemeler (bul>0) yine ÖNCE çıkar: işlenebilir olsalar bile", async () => {
    await sonGunKoy("2026-12-19");
    const bayat = { ...aday("rg:20261201-1", "2026-12-01", "Eski Bir Kanunu"), bul: 2, tekrar: [{ t: "ad", ad: "Eski Bir Kanunu" }] };
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [bayat, aday("rg:20261218-1", "2026-12-18", "Sekiz Kanunu")] });
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Yeni A Kanunu")]));
    await calistir(bekci, { simdi: gece(1), sinirlar: { bekleyen: 2 } });
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261201-1"]);
    expect(((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string }[]).map((a) => a.id).sort()).toEqual(["rg:20261218-1", "rg:20261220-1"]);
  });
});

describe("m-N4: hatalar kaydı `son_gun`'dan ÖNCE kalıcı olur (çökme sonrası çıkarılan aday kimlikleri kaybolmaz)", () => {
  test("reviewer F1: gün tamam + kuyruk eleme, sonra Bedesten aşamasında D1 istisnası: `son_gun` ilerledi VE `kesilen` kalıcı", async () => {
    await sonGunKoy("2026-12-19");
    const aday = (id: string, gun: string, ad: string) => ({ id, gun, grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261215-1", "2026-12-15", "Bes Kanunu"), aday("rg:20261216-1", "2026-12-16", "Alti Kanunu"), aday("rg:20261217-1", "2026-12-17", "Yedi Kanunu"), aday("rg:20261218-1", "2026-12-18", "Sekiz Kanunu")] });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Yeni A Kanunu"), kalem(g.gun, 2, "Yeni B Kanunu")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(bedestenKunyesi({ id: "55", no: "555", ad: String(g.phrase), tertip: "5", rg: "2026-12-15" }))); // ilk işlenen aday 12-15'in kalemi
    const gercek = ab.env.ARSIV_SICAK;
    const sarmal = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (sql.startsWith("SELECT 1 AS v FROM belge") ? (() => { throw new Error("d1_patladi"); })() : hedef.prepare(sql));
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    const env2 = Object.create(ab.env, { ARSIV_SICAK: { value: sarmal, enumerable: true } }) as Env;
    const ab2 = { ...ab, env: env2 } as typeof ab;
    const sonuc = await gunlukTakip(env2, ab2, gece(1), { manifestler: KALEMSIZ, bekci: bekci.ucu, sinirlar: { bekleyen: 4 } });
    expect(sonuc.uyarilar).toContain("takip_beklenmeyen_hata"); // çalıştırma Bedesten aşamasında çöktü
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" }); // gün ilerledi…
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261220-1", "rg:20261220-2"]); // …ve kesilen kimlikler çökmeden önce kalıcıydı
  });
});

// =============================================================================================================
// düzeltme turu 4 (yeniden inceleme 3: task-11-rereview-3.md; koordinatör kararı: yapısal — izin listesi)
// =============================================================================================================

describe("S-2: CBK başlığının ilk 'kanun' sözcüğü CBK numarasını KANUN/KHK numarası yapmaz (+ reviewer P3-A tablosu ve P3-F taraması)", () => {
  const k = (no: string) => ({ no, grup: "kanun" });
  const h = (no: string) => ({ no, grup: "khk" });
  const c = (no: string) => ({ no, grup: "cbk" });
  const pad = (n: number): string => Array.from({ length: n }, (_, i) => ["alfa", "beta", "gama", "delta"][i % 4]).join(" ");
  const TABLO: [string, { no: string; grup: string }[]][] = [
    ["5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ile 375 sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun", [k("5510"), h("375")]],
    ["375 sayılı KHK ile 6102 sayılı Kanun", [h("375"), k("6102")]],
    ["703 sayılı CBK ile 6102 sayılı Kanun", [c("703"), k("6102")]],
    ["703 sayılı Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
    ["375 SAYILI KANUN HUKMUNDE KARARNAME", [h("375")]],
    ["375 sayılı Kanun Hükmündeki Kararname", [h("375")]],
    ["375 sayılı Bakanlar Kurulu Kararnamesi ile 6102 sayılı Kanun", [k("6102")]],
    ["Resmî Gazete'nin 32239 sayılı nüshasında yayımlanan 7524 sayılı Kanun", [k("7524")]],
    ["32239 sayılı RG'de yayımlanan 7524 sayılı Kanun", [k("7524")]],
    ["9356 sayılı Resmi Gazetede yayımlanan 6102 sayılı Kanun", [k("6102")]],
    ["375 sayılı Kamu Personel Rejimi Uyarınca 5510 sayılı Kanun", [k("5510")]],
    ["521 sayılı Danıştay Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname", []],
    ["666 sayılı Kamu Görevlileri Kanununda Değişiklik Yapılmasına Dair Kanun Hükmünde Kararnamenin 5 inci maddesi", []],
    ["190 sayılı Genel Kadro ve Usulü Hakkında Kanun Hükmünde Kararname", [h("190")]],
    ["700 sayılı Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
    ["659 sayılı Kanunlarda Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", []],
    ["6111 sayılı Bazı Alacakların Yeniden Yapılandırılması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun", []], // gerçek bir KANUN: ıska
    ["4688 sayılı Kamu Görevlileri Sendikaları ve Toplu Sözleşme Kanunu", []], // 'sözleşme' başlık sözcüğü numarayı atar: ıska (yanlış kanun değil)
    ["375 sayılı KHK'nin 5 inci maddesi ile 6102 sayılı Kanunun 3 üncü maddesi", [h("375"), k("6102")]],
    ["6102 sayılı Kanunla değişik 375 sayılı KHK'nin 5 inci maddesi", [k("6102"), h("375")]],
    ["375 sayılı K.H.K. ile Türk Ticaret Kanunu", []],
    ["6102 sayılı Türk Ticaret Kanununun 5 inci maddesi. 375 sayılı Kanun Hükmünde Kararname", [k("6102"), h("375")]],
    ["6102 sayılı Türk Ticaret Kanununun 5 inci maddesi. Kanun Hükmünde Kararname ile ilgili", []],
    ["6102 sayılı Türk Ticaret Kanununun 5 inci maddesinde yer alan Kanun Hükmünde Kararname ibaresi", []],
    [`375 sayılı Kamu Kanununda ${pad(10)} Kanun Hükmünde Kararname`, []],
    [`375 sayılı Kamu Kanununda ${pad(30)} Kanun Hükmünde Kararname`, []],
    [`375 sayılı Kamu Kanununda ${pad(52)} Kanun Hükmünde Kararname`, []], // pencere eskiden 320 kod birimiydi
    [`375 sayılı Kamu Kanununda ${pad(62)} Kanun Hükmünde Kararname`, []],
    [`375 sayılı Kamu Kanununda ${pad(80)} Kanun Hükmünde Kararname`, []],
    [`375 sayılı Kamu Kanununda ${pad(30)} Kanun Hükmünde Kar`, []], // kesilmiş ifade
    [`375 sayılı Kamu Kanununda ${pad(30)} Kanun Hükmünde`, []],
    ["109 sayılı Cumhurbaşkanlığı Kararnamesi", [c("109")]],
    ["109 sayılı Kamu Görevlileri Kanununun Uygulanmasına İlişkin Cumhurbaşkanlığı Kararnamesi", []], // S-2: eskiden kanun
    ["109 sayılı Bazı Kanunlarda Düzenleme Yapılmasına İlişkin Cumhurbaşkanlığı Kararnamesi", []], // S-2: eskiden kanun
    ["109 sayılı Bazı Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmasına Dair Cumhurbaşkanlığı Kararnamesi", []], // S-2: eskiden khk
    ["100 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi", [c("100")]],
    ["109 sayılı Kamu İhale Kanunu Uyarınca Cumhurbaşkanlığı Kararnamesi", []], // S-2
    ["3100 sayılı Kamu İhale Kanununun Uygulanmasına İlişkin Yönetmelik", [k("3100")]], // numara dayanak kanunundur
    ["31351 sayılı mükerrer sayısında yayımlanan Kanun", []],
    ["Resmî Gazete'nin 6102 sayılı nüshasında yayımlanan Kanun", []],
    ["Resmî Gazete'nin 6102 sayılı sayısında yayımlanan Kanunun 5 inci maddesi", []], // numaranın hemen önünde 'Gazete': RG sayısı
    ["RG'nin 6102 sayılı sayısında yayımlanan Kanun", []],
    ["Resmî Gazetede 6102 sayılı Kanunun 5 inci maddesi", []], // ek almış 'Gazete…' sözcüğü (gazetede/gazetesi)
    ["Resmî Gazete 6102 sayılı Kanunun 5 inci maddesi", []],
    ["Resmî Gazetede 6102 sayılı sayısında yayımlanan 5510 sayılı Kanun", [k("5510")]],
    ["375 sayılı Kanun Hükmünde Kararname ile Türk Ticaret Kanunu", [h("375")]],
    ["375 sayılı ve 5510 sayılı Kanunlar", [k("5510")]],
    ["375 sayılı Kanun", [k("375")]],
  ];

  test("birim: reviewer P3-A tablosu (her satırda yanlış tür yok; ıskalar `[]`)", () => {
    for (const [metin, beklenen] of TABLO) expect(atiflariCikar(metin, { enCok: 10 }), metin.length > 120 ? `${metin.slice(0, 60)}…(${metin.length})` : metin).toEqual(beklenen);
  });

  // reviewer P3-F: "<önek>N sayılı <başlık><sonek>"; başlığın GERÇEK türü bellidir. Tehlikeli sonuç: KHK başlığı → kanun; CBK başlığı → kanun/khk.
  type Gercek = "kanun" | "khk" | "cbk" | "diger";
  const BASLIKLAR: [Gercek, string][] = [
    ["kanun", "Türk Ticaret Kanunu"], ["kanun", "Vergi Usul Kanunu"], ["kanun", "Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu"],
    ["kanun", "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"], ["kanun", "Danıştay Kanununda Değişiklik Yapılmasına Dair Kanun"],
    ["kanun", "Bazı Alacakların Yeniden Yapılandırılması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun"],
    ["kanun", "Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun"], ["kanun", "Bazı Kanun Hükmünde Kararnamelerin Kabulüne Dair Kanun"],
    ["khk", "Genel Kadro ve Usulü Hakkında Kanun Hükmünde Kararname"], ["khk", "Danıştay Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname"],
    ["khk", "Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname"], ["khk", "Kanun Hükmünde Kararname"], ["khk", "KHK"],
    ["khk", "Kamu Görevlileri Kanununda Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname"],
    ["cbk", "Cumhurbaşkanlığı Kararnamesi"], ["cbk", "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi"],
    ["cbk", "Kamu Görevlileri Kanununun Uygulanmasına İlişkin Cumhurbaşkanlığı Kararnamesi"], ["cbk", "Bazı Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmasına Dair Cumhurbaşkanlığı Kararnamesi"],
    ["cbk", "Bazı Kanunlarda Düzenleme Yapılmasına İlişkin Cumhurbaşkanlığı Kararnamesi"], ["cbk", "CBK"],
    ["diger", "Resmî Gazete"], ["diger", "Resmî Gazete'de yayımlanan"], ["diger", "RG'de yayımlanan"], ["diger", "Bakanlar Kurulu Kararı"], ["diger", "Yönetmelik"],
    ["diger", "Kamu İhale Kanununun Uygulanmasına İlişkin Yönetmelik"], ["diger", "Gelir Vergisi Kanunu Genel Tebliği"], ["diger", "Bakanlar Kurulu Kararnamesi"],
    ["diger", "Kamu İhale Kanununa Göre Çıkarılan Genelge"],
  ];
  const SONEKLER = ["", " 5 inci maddesi", ", 5 inci maddesi", ". 8881 sayılı Kanun", " ile 8881 sayılı Kanun", " ile 8882 sayılı Kanun Hükmünde Kararname", " ile Türk Ticaret Kanunu", " ve ilgili Kanun Hükmünde Kararnameler", " ile Cumhurbaşkanlığı Kararnamesi", ` ile ilgili ${pad(30)}`];
  const ONEKLER = ["", "28/9/2005 tarihli ve ", "Madde 1- "];

  test("tarama (reviewer P3-F, 2610 kombinasyon): KHK başlığı hiçbir koşulda KANUN, CBK başlığı hiçbir koşulda KANUN/KHK numarası olmaz", () => {
    const ihlal: string[] = [];
    let n = 0;
    for (const [gercek, baslik] of BASLIKLAR) {
      for (const sonek of SONEKLER) {
        for (const onek of ONEKLER) {
          for (const no of ["109", "375", "6102"]) {
            const metin = `${onek}${no} sayılı ${baslik}${sonek}`;
            n++;
            for (const a of atiflariCikar(metin, { enCok: 10 }).filter((x) => x.no === no)) {
              const tehlikeli = (gercek === "khk" && a.grup !== "khk") || (gercek === "cbk" && a.grup !== "cbk");
              if (tehlikeli) ihlal.push(`[${gercek}→${a.grup}] ${metin}`);
            }
          }
        }
      }
    }
    expect(n).toBe(2610);
    expect(ihlal).toEqual([]);
  });

  test("tarama: kanun başlığı hiçbir koşulda CBK numarası olmaz (kanun→khk yalnız 'Kanun Hükmünde …' ifadesi hemen sonra gelirse; numaralar çakışmaz)", () => {
    for (const [gercek, baslik] of BASLIKLAR.filter(([g]) => g === "kanun")) {
      for (const sonek of SONEKLER) {
        for (const no of ["109", "375", "6102"]) {
          const metin = `${no} sayılı ${baslik}${sonek}`;
          for (const a of atiflariCikar(metin, { enCok: 10 }).filter((x) => x.no === no)) expect(a.grup, `${gercek}: ${metin}`).not.toBe("cbk");
        }
      }
    }
  });
});

describe("ad ile yenileme İZİN LİSTESİ (S-3, S-4): (a) başlıkta söylenen numara künyenin numarasıyla TAM eşit ya da (b) künye RG tarihi ±1 gün VE başlıkta değişiklik sözcüğü yok", () => {
  const GUN = "2026-12-20";
  const metinBelgesi = (): CagriSonucu => belgeYaniti({ kunye: null, mime: "text/plain", metin: "MADDE 1- metin", ham_sha256: "e".repeat(64), ham_b64: null, uyarilar: [] });
  type K = { id: string; no: string; ad: string; rg?: string | null; tur?: string; tertip?: string | null };
  const kunye = (o: K): MevzuatKunye => bedestenKunyesi({ id: o.id, no: o.no, ad: o.ad, ...(o.tur === undefined ? {} : { tur: o.tur }), ...(o.tertip === undefined ? {} : { tertip: o.tertip }), rg: o.rg === undefined ? null : o.rg });
  /** Kalem başlığı + `mevzuat_ara`'nın AD aramasında döneceği künyeler (numara aramasına boş döner); `arsivde`: önceden sıcağa yazılı belgeler. */
  const kos = async (baslik: string, kunyeler: (phrase: string) => MevzuatKunye[], arsivde: MevzuatKunye[] = []) => {
    await temizle();
    for (const a of arsivde) await belgeYaz(ab, { belge: await htmlBelge("<p>eski</p>", "ESKI METIN", a), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: false });
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, baslik)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.phrase === undefined ? [] : kunyeler(String(g.phrase)))))
      .ayarla("bedesten/mevzuat_metni", metinBelgesi());
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    const sicak = (await DB.prepare("SELECT kimlik FROM belge WHERE tur != 'rg' ORDER BY kimlik").all<{ kimlik: string }>()).results.map((r) => r.kimlik);
    return { bekci, sonuc, sicak };
  };

  test("birim: değişiklik sözcükleri (ASCII katlanmış yazımlar dahil)", () => {
    for (const t of [
      "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "DEGISIKLIK YAPILMASINA DAIR KANUN", "Gelir Vergisi Kanununa Ek Madde Eklenmesi Hakkında Kanun", "Gelir Vergisi Kanununa EK MADDE EKLENMESI HAKKINDA KANUN",
      "Bazı Kanunların Yürürlükten Kaldırılmasına Dair Kanun", "YURURLUKTEN KALDIRILMASINA DAIR", "Gelir Vergisi Kanununun Bazı Maddelerinin Değiştirilmesi Hakkında Kanun", "BAZI KANUNLAR",
      // her kök tek başına yeter
      "Sentetik Kanunda Değişiklik Hakkında Kanun", "Sentetik Kanuna Ek Madde Hakkında Kanun", "Sentetik Kanuna Maddelerin Eklenmesi Hakkında Kanun", "Sentetik Kanunun Kaldırılması Hakkında Kanun",
      "Sentetik Kanunun Yürürlüğü Hakkında Kanun", "Bazı Sentetik Kanun", "Sentetik Kanunun Değiştirilmesi Hakkında Kanun",
    ]) expect(degisiklikSozcukluMu(t), t).toBe(true);
    for (const t of ["Sentetik Vergi Kanunu", "2026 Yılı Merkezi Yönetim Bütçe Kanunu", "Türkiye Cumhuriyeti ile Sentetik Cumhuriyeti Arasında Yatırımların Korunması Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun", "Sentetik Üniversitesi Lisans Yönetmeliği"]) expect(degisiklikSozcukluMu(t), t).toBe(false);
  });

  test("birim: parantezli tanımlayıcı (Sıra No, Seri No, Kararname Numarası) anahtarda KALIR; '(Kanun No: N)' ve rakamsız parantez atılır", () => {
    expect(baslikAnahtari("Sentetik Genel Tebliği (Sıra No: 2)")).not.toBe(baslikAnahtari("Sentetik Genel Tebliği (Sıra No: 1)"));
    expect(baslikAnahtari("Sentetik Genel Tebliği (Sıra No: 2)")).not.toBe(baslikAnahtari("Sentetik Genel Tebliği"));
    expect(baslikAnahtari("Sentetik Genel Tebliği (Sıra No: 2)")).toBe(baslikAnahtari("SENTETİK GENEL TEBLİĞİ (Sıra No: 2)"));
    expect(baslikAnahtari("Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 85)")).not.toBe(baslikAnahtari("Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 12)"));
    expect(baslikAnahtari("Sentetik Vergi Kanunu (Kanun No: 7524)")).toBe(baslikAnahtari("Sentetik Vergi Kanunu"));
    expect(baslikAnahtari("Sentetik Vergi Kanunu (Mükerrer)")).toBe(baslikAnahtari("Sentetik Vergi Kanunu"));
    expect(baslikAnahtari("7524 Sayılı Sentetik Vergi Kanunu")).toBe(baslikAnahtari("Sentetik Vergi Kanunu"));
  });

  test("birim: şapkalı ve şapkasız yazım aynı anahtardır (Resmî Gazete ile kaynak adı farklı yazabilir)", () => {
    expect(baslikAnahtari("Sentetik İskân ve Millî Usûl Kanunu (Ek Lâyiha: 2)")).toBe(baslikAnahtari("SENTETİK İSKAN VE MİLLİ USUL KANUNU (EK LAYİHA: 2)"));
    expect(baslikAnahtari("SENTETİK İSKÂN VE MİLLÎ USÛL KANUNU")).toBe(baslikAnahtari("Sentetik İskan ve Milli Usul Kanunu"));
    expect(baslikAnahtari("Sentetik İskan Kanunu")).not.toBe(baslikAnahtari("Sentetik İşkan Kanunu"));
    // `hükûmet`in şapkasız yazımı `hükümet`tir (`hükumet` de yazılır): uluslararası anlaşma kanunlarının adında geçer.
    const anlasma = (h: string): string => baslikAnahtari(`Sentetik Cumhuriyeti ${h} ile Yapılan Anlaşmanın Onaylanmasının Uygun Bulunduğuna Dair Kanun`);
    for (const h of ["Hükûmeti", "HÜKÛMETİ", "Hükumeti"]) expect(anlasma(h), h).toBe(anlasma("Hükümeti"));
  });

  test.each([
    ["aynı gün", GUN, true],
    ["bir gün sonra (saat dilimsiz kaynak zamanı Türkiye gününü bir gün kaydırabilir)", "2026-12-21", true],
    ["bir gün önce", "2026-12-19", true],
    ["iki gün sonra", "2026-12-22", false],
    ["iki gün önce", "2026-12-18", false],
    ["yıllar önce (aynı adlı eski belge)", "2015-03-01", false],
    ["künyede RG tarihi YOK (KHK/CBK/yönetmelik/tebliğ ölçümü): numara da yoksa ad ile ASLA yenilenmez", null, false],
  ])("(b) özel ad + künye RG tarihi: %s → yenilenir=%s", async (_ad, rg, yazilir) => {
    const AD = "Sentetik Vergi Kanunu";
    const { bekci, sicak, sonuc } = await kos(AD, () => [kunye({ id: "6006", no: "6006", ad: AD, rg })]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(yazilir ? 1 : 0);
    expect(sicak).toEqual(yazilir ? ["tr://kanun/6006"] : []);
    expect(sonuc.uyarilar.includes("takip_belge_dogrulanamadi")).toBe(!yazilir);
  });

  test.each([
    "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun",
    "Gelir Vergisi Kanununda Değişiklik Yapılması Hakkında Kanun",
    "Gelir Vergisi Kanununda Değişiklik Yapılmasına İlişkin Kanun",
    "Gelir Vergisi Kanununa Ek Madde Eklenmesi Hakkında Kanun",
    "Gelir Vergisi Kanununun Bazı Maddelerinin Değiştirilmesi Hakkında Kanun",
    "Bazı Kanunların Yürürlükten Kaldırılmasına Dair Kanun",
    "GELIR VERGISI KANUNUNDA DEGISIKLIK YAPILMASINA DAIR KANUN",
  ])("(b) değişiklik sözcüklü başlık '%s': künye RG tarihi AYNI GÜN olsa bile ad ile yenilenmez (numara şart)", async (baslik) => {
    const { bekci, sicak, sonuc } = await kos(baslik, () => [kunye({ id: "6020", no: "6020", ad: baslik, rg: GUN })]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sicak).toEqual([]);
    expect(sonuc.uyarilar).toContain("takip_belge_dogrulanamadi");
  });

  test("(a) başlık kendi numarasını söylüyorsa ('(Kanun No: N)') künye aynı numarayı taşırsa yenilenir (RG tarihi bilinmese, başlıkta değişiklik sözcüğü olsa da); numara tutmazsa ya da tarih çelişirse yenilenmez", async () => {
    const AD = "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const baslik = `${AD} (Kanun No: 7524)`;
    expect((await kos(baslik, () => [kunye({ id: "6030", no: "7524", ad: AD })])).sicak).toEqual(["tr://kanun/7524"]);
    expect((await kos(baslik, () => [kunye({ id: "6031", no: "7524", ad: AD, rg: GUN })])).sicak).toEqual(["tr://kanun/7524"]);
    const baskaNo = await kos(baslik, () => [kunye({ id: "6032", no: "7000", ad: AD, rg: GUN })]); // tarih tutsa bile başka belge
    expect(baskaNo.sicak).toEqual([]);
    expect(baskaNo.sonuc.uyarilar).toContain("takip_belge_dogrulanamadi");
    const celisen = await kos(baslik, () => [kunye({ id: "6033", no: "7524", ad: AD, rg: "2015-03-01" })]); // aynı numara ama başka yılda yayımlanmış: kaynak tutarsız
    expect(celisen.sicak).toEqual([]);
    expect(celisen.sonuc.uyarilar).toContain("takip_belge_dogrulanamadi");
  });

  test.each([
    ["KHK", "Sentetik Teşkilatı Hakkında Kanun Hükmünde Kararname", "KHK"],
    ["KHK (değişiklik)", "Danıştay Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname", "KHK"],
    ["CBK", "Sentetik Cumhurbaşkanlığı Kararnamesi", "CB_KARARNAME"],
    ["yönetmelik", "Sentetik Üniversitesi Lisans Yönetmeliği", "KKY"],
    ["tebliğ", "Sentetik Genel Tebliği", "TEBLIGLER"],
    ["kanun (RG tarihi gelmedi)", "Sentetik Vergi Kanunu", "KANUN"],
    ["kanun (yıl adı)", "2026 Yılı Merkezi Yönetim Bütçe Kanunu", "KANUN"],
    ["kanun (anlaşma)", "Türkiye Cumhuriyeti ile Sentetik Cumhuriyeti Arasında Yatırımların Karşılıklı Teşvik ve Korunması Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun", "KANUN"],
  ])("künyede RG tarihi yok + numara yok: %s ad ile ASLA yenilenmez (arşivde olsa bile)", async (_e, baslik, tur) => {
    const k = kunye({ id: "6040", no: "6040", ad: baslik, tur });
    const { bekci, sicak, sonuc } = await kos(baslik, () => [k], [k]);
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sonuc.guncellenen).toBe(0);
    expect(sicak).toEqual([belgeKimligi(k)]); // yalnız önceden arşivdeki kayıt
  });

  test("(b) RG tarihi tutan ayırt edici adlar yenilenir: yıl adlı bütçe kanunu, onay kanunu; arşivdeki tebliğ/yönetmelik (künyede tarih geldiğinde)", async () => {
    const BUTCE = "2026 Yılı Merkezi Yönetim Bütçe Kanunu";
    expect((await kos(BUTCE, () => [kunye({ id: "6050", no: "6050", ad: BUTCE, rg: GUN })])).sicak).toEqual(["tr://kanun/6050"]);
    expect((await kos(BUTCE, () => [kunye({ id: "6051", no: "6051", ad: BUTCE, rg: "2025-12-24" })])).sicak).toEqual([]);
    const teb = kunye({ id: "6052", no: "46052", ad: "Sentetik Genel Tebliği (Sıra No: 2)", tur: "TEBLIGLER", rg: GUN });
    const r = await kos("Sentetik Genel Tebliği (Sıra No: 2)", () => [teb], [teb]);
    expect(r.sonuc.guncellenen).toBe(1); // tebliğ yalnız zaten arşivdeyse güncellenir
  });

  test("aynı adlı birden çok künye: RG tarihi kalem gününe uyan TEK künye seçilir (eskiden 'belirsiz' sayılıp hiçbiri yazılmazdı)", async () => {
    const AD = "Sentetik Vergi Kanunu";
    const { sicak, sonuc } = await kos(AD, () => [
      kunye({ id: "6010", no: "6100", ad: AD, rg: "2014-01-01" }),
      kunye({ id: "6011", no: "7524", ad: AD, rg: GUN }),
      kunye({ id: "6012", no: "6900", ad: AD, rg: "2019-01-01" }),
    ]);
    expect(sicak).toEqual(["tr://kanun/7524"]);
    expect(sonuc.uyarilar).not.toContain("takip_belge_belirsiz");
  });

  test("S-3 (reviewer D1): CBK '(Kararname Numarası: 85)' kalemi ile künye '(… 12)' aynı ad SAYILMAZ: hiçbir tarih/numara koşulunda eski CBK yeni diye yazılmaz", async () => {
    const BASLIK = "Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 85)";
    for (const rg of [null, "2019-01-01", GUN]) {
      const { bekci, sicak } = await kos(BASLIK, () => [kunye({ id: "c12", no: "12", ad: "Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 12)", tur: "CB_KARARNAME", rg })]);
      expect(bekci.sayi("bedesten/mevzuat_metni"), `rg=${rg}`).toBe(0);
      expect(sicak, `rg=${rg}`).toEqual([]);
    }
  });

  test("S-3 (reviewer D3): arşivdeki 'Tebliğ (Sıra No: 1)' kalem '(Sıra No: 2)' yüzünden YENİLENMEZ", async () => {
    const eski = kunye({ id: "t1", no: "46001", ad: "Sentetik Genel Tebliği (Sıra No: 1)", tur: "TEBLIGLER", rg: GUN });
    for (const rg of [null, GUN]) {
      const { bekci, sonuc } = await kos("Sentetik Genel Tebliği (Sıra No: 2)", () => [{ ...eski, rg_tarihi: rg }], [eski]);
      expect(sonuc.guncellenen, `rg=${rg}`).toBe(0);
      expect(bekci.sayi("bedesten/mevzuat_metni"), `rg=${rg}`).toBe(0);
    }
  });

  test("değiştirilen belge (temel), başlık numara söylüyorsa: künye aynı numarayı taşımalı (tarih aranmaz); numara yoksa ad eşitliği yeter AMA yalnız ZATEN arşivdeki belge yenilenir (bare adla yeni kimlik açılmaz)", async () => {
    const BASLIK = "5237 Sayılı Sentetik Ceza Kanununda Değişiklik Yapılmasına Dair Kanun";
    const temel = (no: string) => (phrase: string) => (phrase === "Sentetik Ceza Kanunu" ? [kunye({ id: `ceza${no}`, no, ad: "Sentetik Ceza Kanunu", rg: "2004-09-26" })] : []);
    expect((await kos(BASLIK, temel("5237"))).sicak).toEqual(["tr://kanun/5237"]); // numara tuttu: yeni kimlik de açılabilir
    const baskaNo = await kos(BASLIK, temel("9999"));
    expect(baskaNo.sicak).toEqual([]);
    expect(baskaNo.sonuc.uyarilar).toContain("takip_belge_dogrulanamadi");

    const BASLIK2 = "Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun";
    const vergi = kunye({ id: "9070", no: "9070", ad: "Sentetik Vergi Kanunu", rg: "2001-01-01" });
    const arsivdeYok = await kos(BASLIK2, (phrase) => (phrase === "Sentetik Vergi Kanunu" ? [vergi] : []));
    expect(arsivdeYok.bekci.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(arsivdeYok.sicak).toEqual([]);
    expect(olaylar("takip_yeni_belge_atlandi")).toEqual([expect.objectContaining({ kimlik: "tr://kanun/9070" })]);
    const arsivde = await kos(BASLIK2, (phrase) => (phrase === "Sentetik Vergi Kanunu" ? [vergi] : []), [vergi]);
    expect(arsivde.sonuc.guncellenen).toBe(1); // arşivde olan yenilenir
  });

  test("ad hedefinin sonucu GÜNE bağlıdır: aynı başlıklı iki günün adayı bellek paylaşmaz (ilk günün künyesi ikinci güne uymaz)", async () => {
    const AD = "Sentetik Ortak Kanunu";
    await sonGunKoy("2026-12-20");
    const aday = (id: string, gun: string) => ({ id, gun, grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad: AD }], tekrar: [], bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261217-1", "2026-12-17"), aday("rg:20261219-1", "2026-12-19")] });
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
      .ayarla("bedesten/mevzuat_ara", araYaniti(kunye({ id: "9001", no: "9001", ad: AD, rg: "2026-12-17" })))
      .ayarla("bedesten/mevzuat_metni", metinBelgesi());
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    expect(bekci.sayi("bedesten/mevzuat_ara")).toBe(2); // ikisi de arandı (bellek paylaşılmadı)
    expect(bekci.sayi("bedesten/mevzuat_metni")).toBe(1); // yalnız 12-17 kalemi için
    expect(sonuc.uyarilar).toContain("takip_belge_dogrulanamadi"); // 12-19 kalemi için künye uymadı
  });
});


describe("m-N2 (reviewer P3-E): kuyruk eleme varyantları", () => {
  const aday = (id: string, gun: string, ad: string, bul = 0, o: { durum?: string } = {}) => ({
    id, gun, grup: "kanun", durum: o.durum ?? "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: bul > 0 ? [{ t: "ad", ad }] : [], bulundu: false, bul,
  });
  const H = (i: number, bul = 0) => aday(`rg:2026121${i}-1`, `2026-12-1${i}`, `H${i} Kanunu`, bul);
  const B = (i: number) => aday(`rg:2026121${i}-1`, `2026-12-1${i}`, `B${i} Kanunu`, 0, { durum: "bekliyor" });
  const eleme = async (liste: unknown[]) => {
    await sonGunKoy("2026-12-19");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste });
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Yeni A Kanunu"), kalem(g.gun, 2, "Yeni B Kanunu")]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(b, { simdi: gece(1), sinirlar: { bekleyen: 4 } });
    return {
      kesilen: (await durumOku(TAKIP_HATALAR_ADI)).kesilen as string[],
      kuyruk: ((await durumOku(TAKIP_BEKLEYEN_ADI)).liste as { id: string; durum: string; bul: number }[]).map((a) => `${a.id.slice(3)}:${a.durum}:bul${a.bul}`),
      ara: b.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase as string),
    };
  };

  test("dört işlenebilir aday + iki yeni 'bekliyor': yeniler girmez, dördü o gece aranır", async () => {
    const r = await eleme([H(5), H(6), H(7), H(8)]);
    expect(r.kesilen).toEqual(["rg:20261220-1", "rg:20261220-2"]);
    expect(r.ara).toEqual(["H5 Kanunu", "H6 Kanunu", "H7 Kanunu", "H8 Kanunu"]);
    expect(r.kuyruk).toEqual(["20261215-1:hazir:bul1", "20261216-1:hazir:bul1", "20261217-1:hazir:bul1", "20261218-1:hazir:bul1"]);
  });

  test("dört 'bekliyor' + iki yeni 'bekliyor': eşit durum → en eski iki gün çıkar", async () => {
    const r = await eleme([B(5), B(6), B(7), B(8)]);
    expect(r.kesilen).toEqual(["rg:20261215-1", "rg:20261216-1"]);
    expect(r.kuyruk).toEqual(["20261217-1:bekliyor:bul0", "20261218-1:bekliyor:bul0", "20261220-1:bekliyor:bul0", "20261220-2:bekliyor:bul0"]);
    expect(r.ara).toEqual([]);
  });

  test("iki bayat (bul=2) + iki taze işlenebilir aday + iki yeni 'bekliyor': bayatlar ÖNCE çıkar (işlenebilir olsalar da)", async () => {
    const r = await eleme([H(5, 2), H(6, 2), H(7), H(8)]);
    expect(r.kesilen).toEqual(["rg:20261215-1", "rg:20261216-1"]);
    expect(r.ara).toEqual(["H7 Kanunu", "H8 Kanunu"]);
    expect(r.kuyruk).toEqual(["20261217-1:hazir:bul1", "20261218-1:hazir:bul1", "20261220-1:bekliyor:bul0", "20261220-2:bekliyor:bul0"]);
  });
});

describe("özellik taraması (düzeltme turu 4): başlık şablonu × künye kümesi (tohumlu rastgele): DOĞRU HEDEF dışındaki hiçbir kimliğe yazılmaz, hiçbir ek kimlik için metin istenmez", () => {
  const GUN = "2026-12-20";
  /** Sabit tohumlu üreteç (mulberry32): hata çıkarsa aynı senaryo yeniden üretilebilir. */
  function rastgele(tohum: number): () => number {
    let a = tohum >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  type Sablon = {
    ad: string;
    baslik: string;
    /** Doğru künyenin adı (kalem başlığı ya da değiştirilen belgenin adı). */
    kunyeAdi: string;
    tur: string;
    /** Doğru künyenin numarası; `sabit`: başlık bu numarayı söylüyor. */
    no: string;
    sabit: boolean;
    /** Doğru belge, kalemin KENDİSİ mi (yoksa değiştirilen eski belge mi). */
    kendisi: boolean;
    /** Parantezli tanımlayıcı: düşman künyeler farklı numara taşır. */
    paren?: (n: string) => string;
  };
  const SABLONLAR: Sablon[] = [
    { ad: "yeni kanun", baslik: "Sentetik Vergi Kanunu", kunyeAdi: "Sentetik Vergi Kanunu", tur: "KANUN", no: "6100", sabit: false, kendisi: true },
    { ad: "yeni kanun (Kanun No)", baslik: "Sentetik Vergi Kanunu (Kanun No: 7524)", kunyeAdi: "Sentetik Vergi Kanunu", tur: "KANUN", no: "7524", sabit: true, kendisi: true },
    { ad: "değişiklik kanunu (Kanun No)", baslik: "Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7524)", kunyeAdi: "Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun", tur: "KANUN", no: "7524", sabit: true, kendisi: true },
    { ad: "Bazı Kanunlar (Kanun No)", baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7524)", kunyeAdi: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", tur: "KANUN", no: "7524", sabit: true, kendisi: true },
    { ad: "değişiklik kanunu (numarasız)", baslik: "Gelir Vergisi Kanununda Değişiklik Yapılması Hakkında Kanun", kunyeAdi: "Gelir Vergisi Kanununda Değişiklik Yapılması Hakkında Kanun", tur: "KANUN", no: "6101", sabit: false, kendisi: true },
    { ad: "ek madde kanunu", baslik: "Gelir Vergisi Kanununa Ek Madde Eklenmesi Hakkında Kanun", kunyeAdi: "Gelir Vergisi Kanununa Ek Madde Eklenmesi Hakkında Kanun", tur: "KANUN", no: "6102", sabit: false, kendisi: true },
    { ad: "KHK", baslik: "Sentetik Teşkilatı Hakkında Kanun Hükmünde Kararname", kunyeAdi: "Sentetik Teşkilatı Hakkında Kanun Hükmünde Kararname", tur: "KHK", no: "611", sabit: false, kendisi: true },
    { ad: "yönetmelik", baslik: "Sentetik Üniversitesi Lisans Yönetmeliği", kunyeAdi: "Sentetik Üniversitesi Lisans Yönetmeliği", tur: "KKY", no: "20260009", sabit: false, kendisi: true },
    { ad: "tebliğ serisi", baslik: "Sentetik Genel Tebliği (Sıra No: 2)", kunyeAdi: "Sentetik Genel Tebliği (Sıra No: 2)", tur: "TEBLIGLER", no: "46002", sabit: false, kendisi: true, paren: (n) => `Sentetik Genel Tebliği (Sıra No: ${n})` },
    { ad: "CBK serisi", baslik: "Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 85)", kunyeAdi: "Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 85)", tur: "CB_KARARNAME", no: "85", sabit: false, kendisi: true, paren: (n) => `Sentetik Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: ${n})` },
    { ad: "değiştirilen kanun (başlıkta numara)", baslik: "5237 Sayılı Sentetik Ceza Kanununda Değişiklik Yapılmasına Dair Kanun", kunyeAdi: "Sentetik Ceza Kanunu", tur: "KANUN", no: "5237", sabit: true, kendisi: false },
    { ad: "değiştirilen kanun (numarasız)", baslik: "Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun", kunyeAdi: "Sentetik Vergi Kanunu", tur: "KANUN", no: "6103", sabit: false, kendisi: false },
    { ad: "değiştirilen yönetmelik", baslik: "Sentetik Üniversitesi Lisans Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", kunyeAdi: "Sentetik Üniversitesi Lisans Yönetmeliği", tur: "KKY", no: "20260010", sabit: false, kendisi: false },
  ];

  const DUSMAN_TARIHLER: (string | null)[] = [null, "2026-12-18", "2026-12-22", "2011-01-01", "2026-06-01"]; // kalem gününden ≥ 2 gün uzak ya da yok (±1 tolerans kabul edilmiş risk: m-N8)
  const DOGRU_TARIHLER: (string | null)[] = [GUN, "2026-12-21", null];

  test("her senaryoda yazılan/istenen belge DOĞRU hedeften başkası değildir (ve doğru hedefe en az bir senaryoda gerçekten yazılır)", { timeout: 240_000 }, async () => {
    const rnd = rastgele(20261220);
    const sec = <T,>(liste: readonly T[]): T => liste[Math.floor(rnd() * liste.length)]!;
    let dogruYazim = 0;
    let senaryo = 0;
    const ihlaller: string[] = [];
    for (let i = 0; i < 220; i++) {
      const sb = sec(SABLONLAR);
      const dogru = bedestenKunyesi({ id: "dogru", no: sb.no, ad: sb.kunyeAdi, tur: sb.tur, tertip: "5", rg: sec(DOGRU_TARIHLER) });
      const dogruVar = rnd() < 0.7;
      const kunyeler: MevzuatKunye[] = [];
      if (dogruVar) kunyeler.push(dogru);
      // düşmanlar: aynı ad ama başka numara/tarih; yakın-ıska ad; parantezli seride başka üye; eski seri (aynı numara, tertip 3)
      const dusmanSayisi = Math.floor(rnd() * 4);
      for (let d = 0; d < dusmanSayisi; d++) {
        const tur = sec(["ayni", "yakin", "uye", "eski"] as const);
        const no = String(8100 + i * 4 + d);
        const rg = sec(DUSMAN_TARIHLER);
        // numarasız adla bulunan DEĞİŞTİRİLEN belge: aynı adlı başka belge (örn. başka kurumun aynı adlı yönetmeliği) doğru belge yokken ayırt edilemez; doğru belge varsa ≥ 2 eşleşme → "belirsiz"
        if (tur === "ayni" && !sb.kendisi && !sb.sabit && !dogruVar) continue;
        if (tur === "ayni") kunyeler.push(bedestenKunyesi({ id: `d${d}`, no, ad: sb.kunyeAdi, tur: sb.tur, tertip: "5", rg }));
        else if (tur === "yakin") kunyeler.push(bedestenKunyesi({ id: `d${d}`, no, ad: `${sb.kunyeAdi} Ek`, tur: sb.tur, tertip: "5", rg: sec([...DOGRU_TARIHLER, ...DUSMAN_TARIHLER]) }));
        else if (tur === "uye" && sb.paren !== undefined) kunyeler.push(bedestenKunyesi({ id: `d${d}`, no, ad: sb.paren(String(1 + d)), tur: sb.tur, tertip: "5", rg: sec([...DOGRU_TARIHLER, ...DUSMAN_TARIHLER]) }));
        else if (tur === "eski" && sb.tur === "KANUN") kunyeler.push(bedestenKunyesi({ id: `d${d}`, no: sb.no, ad: sb.kunyeAdi, tur: sb.tur, tertip: "3", rg }));
      }
      // arşiv: kanun/KHK/CBK dışı türler ve numarasız eski belge yalnız arşivdeyse yenilenir; her şablonda doğru belge ve düşmanlar arşivde olabilir
      const arsivdeKimlik = new Set<string>();
      await temizle();
      for (const k of kunyeler) {
        if (rnd() < 0.5) {
          await belgeYaz(ab, { belge: await htmlBelge("<p>eski</p>", "ESKI METIN", k), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: false });
          arsivdeKimlik.add(belgeKimligi(k));
        }
      }
      await sonGunKoy("2026-12-19");
      const bekci = new SahteBekci()
        .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, sb.baslik)]))
        .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
        .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.phrase === undefined ? [] : kunyeler)))
        .ayarla("bedesten/mevzuat_metni", belgeYaniti({ kunye: null, mime: "text/plain", metin: "MADDE 1- yeni metin", ham_sha256: "f".repeat(64), ham_b64: null, uyarilar: [] }));
      await calistir(bekci, { simdi: gece(1) });
      senaryo++;
      const istenen = bekci.cagrilar.filter((c) => c.islem === "mevzuat_metni").map((c) => c.govde.mevzuat_id as string);
      const sicak = (await DB.prepare("SELECT kimlik FROM belge WHERE tur != 'rg' ORDER BY kimlik").all<{ kimlik: string }>()).results.map((r) => r.kimlik);
      const yeni = sicak.filter((k) => !arsivdeKimlik.has(k));
      // Değiştirilen kanunun kendisi 1960 öncesinden olabilir (İİK): güncel adaşı yoksa ve tekse doğru hedef odur. Bugün yayımlanan kanun olamaz.
      const eskiler = kunyeler.filter((k) => k.tertip === "3");
      const hedef = dogruVar ? dogru : !sb.kendisi && eskiler.length === 1 ? eskiler[0]! : null;
      const hedefId = hedef?.kimlik.slice("bedesten_mevzuat:".length);
      const etiket = `#${i} ${sb.ad} doğru=${dogruVar ? `rg:${dogru.rg_tarihi}` : "yok"} künyeler=${kunyeler.map((k) => `${k.kimlik.slice(17)}[no ${k.mevzuat_no} ${k.tertip} ${k.rg_tarihi} ${k.ad.slice(-14)}]`).join(" ")}`;
      for (const id of istenen) if (id !== hedefId) ihlaller.push(`${etiket}: metin istenen ${id}`);
      for (const k of yeni) if (hedef === null || k !== belgeKimligi(hedef)) ihlaller.push(`${etiket}: yeni kimlik ${k}`);
      if (istenen.includes("dogru")) dogruYazim++;
    }
    expect(senaryo).toBe(220);
    expect(ihlaller).toEqual([]);
    expect(dogruYazim).toBeGreaterThan(20); // sınama boş değil: doğru hedefe yazılan senaryolar var
  });
});

describe("A7: Resmî Gazete başlığı ad aramasına noktalamasız gider; künye ÖZGÜN başlıkla eşleştirilir", () => {
  const GUN = "2026-12-20";
  const adSozcukleri = (s: string): string[] => trKucuk(s).split(/[^\p{L}\p{Nd}]+/u).filter((x) => x !== "");
  /** Kaynak gibi (canlı ölçüm, 22 Aralık 2026): noktalamalı ifadeyi reddeder, her sözcüğü adda zorunlu tutar, şapkalı harfi ayrı harf sayar. Başlıkta işleç olmadığından `+` ve `-` de kabul edilmez. */
  const kaynakGibi = (...kunyeler: MevzuatKunye[]): Isleyici => (g) =>
    /^[\p{L}\p{Nd} "]+$/u.test(g.phrase)
      ? araYaniti(...kunyeler.filter((k) => adSozcukleri(g.phrase).every((s) => adSozcukleri(k.ad).includes(s))))
      : { tamam: false, sebep: "ayristirma", ayrinti: "FMTE" };
  const ifadeler = (b: SahteBekci) => b.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase);

  test.each([
    ["parantez ve iki nokta", "Sentetik Gümrük Genel Tebliği (Seri No: 3)", "Sentetik Gümrük Genel Tebliği Seri No 3"],
    ["yıl/sıra numarası", "2009/15 sayılı Sentetik İthalat Tebliği", '"2009 15" sayılı Sentetik İthalat Tebliği'],
    ["kesme eki", "Sentetik Kurumu’nun Denetimine Dair Tebliğ", "Sentetik Kurumu Denetimine Dair Tebliğ"],
    ["sözcük başındaki tire ve artı işleç değildir (terimi dışlamaz, zorunlu kılmaz)", "Sentetik e-Ticaret Tebliği (−Seri No: 3 -Ek +Liste)", "Sentetik e Ticaret Tebliği Seri No 3 Ek Liste"],
    ["şapkalı harf kalkar, şapkasız kayıtlı belge bulunur ve eşleşir (ölçüldü: şapkalı ad onu getirmiyor)", "Sentetik İskân ve Hâkimlik Tebliği (Seri No: 5)", "Sentetik İskan ve Hakimlik Tebliği Seri No 5", "SENTETİK İSKAN VE HAKİMLİK TEBLİĞİ (SERİ NO: 5)"],
    ["sorguda okunamayan dışlama sayılan yazımlar başlıkta olağandır, belgeyi düşürmez", "Sentetik Tarife Tebliği (–Seri No: 4 Ek,-Liste NOT Cetvel)", "Sentetik Tarife Tebliği Seri No 4 Ek Liste NOT Cetvel"],
    ["250 kod noktası sınırı sözcüğü bölmez", `${"Sentetik Uzunca ".repeat(20)}Tebliğ`, `${"Sentetik Uzunca ".repeat(15)}Sentetik`],
  ])("%s", async (_ad: string, baslik: string, ifade: string, kaynaktakiAd: string = baslik) => {
    const kunye = bedestenKunyesi({ id: "7001", no: "46001", ad: kaynaktakiAd, tur: "TEBLIGLER", rg: GUN });
    await belgeYaz(ab, { belge: await htmlBelge("<p>eski</p>", "ESKI METIN", kunye), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-10T00:00:00.000Z", vektorle: false });
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem(GUN, 1, baslik)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", kaynakGibi(kunye))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti({ kunye: null, mime: "text/plain", metin: "MADDE 1- yeni metin", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] }));
    const sonuc = await calistir(bekci);
    expect(ifadeler(bekci)).toEqual([ifade]);
    expect(sonuc.guncellenen).toBe(1); // künye temiz ifadeyle değil özgün başlıkla eşleşti
  });

  test("harf ve rakam taşımayan ad gece işini düşürmez: istek atılmaz, aday «eşleşme yok» yolunu izler", async () => {
    await sonGunKoy(GUN, { baz: false });
    await durumYaz(TAKIP_TURLER_ADI, bazBicimi(turTablosu("T1")));
    const aday = (id: string, ad: string) => ({ id, gun: "2026-12-18", grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [aday("rg:20261218-1", "(…) — “ - ” +"), aday("rg:20261218-2", "Sentetik Bulunmayan Kanunu")] });
    for (let n = 1; n <= BULUNAMADI_DENEME_AZAMI; n++) {
      const bekci = new SahteBekci()
        .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
        .ayarla("bedesten/mevzuat_ara", kaynakGibi());
      await calistir(bekci, { simdi: gece(n) });
      expect(ifadeler(bekci), `gece ${n}`).toEqual(["Sentetik Bulunmayan Kanunu"]);
      expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_belge_bulunamadi, `gece ${n}`).toBe(2); // ikisi de aynı uyarıyı verir
    }
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan.map((b: { id: string }) => b.id)).toEqual(["rg:20261218-1", "rg:20261218-2"]);
    expect((await durumOku(TAKIP_BEKLEYEN_ADI)).liste).toEqual([]);
  });
});
