// Günlük değişiklik takibi (Görev 11): Resmî Gazete fihristi + Bedesten tür değişiklik göstergeleri — Workers çalışma zamanında (Miniflare).
//
// D1 ve R2 gerçek yerel sürümleridir; bekçi, gömme/Vectorize ve arşiv kuyruğu SAHTEDİR. Hiçbir test canlı siteye gitmez; metinler ve başlıklar sentetiktir.
// `mevzuat_turleri` yanıtı ÖLÇÜLMEMİŞTİR (yalnız `count` ölçüldü): testlerdeki `last_operation_date` değerleri uydurmadır.

import { METINSIZ_PDF_METNI as METINSIZ } from "../../src/kaynak/adaptorler/resmi-gazete";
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
  DEGISTIRILEN_AZAMI,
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
  atiflariAyir,
  atiflariCikar,
  baslikAnahtari,
  degisiklikMi,
  degisiklikTemeli,
  gunEkle,
  gunlukTakip,
  islenmisNolar,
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
import { istanbulGunu } from "../../src/kaynak/saat-tr";
import { HEDEF_TUR_KODLARI } from "../../src/mevzuat-turleri";
import { sha256Hex } from "../../src/ozet";
import { Belge, MevzuatKunye, RGKalemi, type CagriSonucu } from "../../src/tipler";
import { rgUri } from "../../src/tr-uri";
import { trKucuk } from "../../src/turkce";
import kurallarJson from "../../src/uretilen/kurallar.json";
import surelerJson from "../../src/uretilen/sureler.json";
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

/** Durum satırları elle kurulmuş arşiv, bu sürümün yazdığı arşivdir: `takip:son_ozet` yoksa sürümüyle konur. Geçiş sınamaları sürümsüz özet yazar. */
async function calistir(bekci: SahteBekci, o: { simdi?: Date; manifestler?: TakipDikisi["manifestler"]; sinirlar?: TakipDikisi["sinirlar"] } = {}) {
  if ((await durumOku(TAKIP_SON_OZET_ADI)) === null) await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [] });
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
/** Gece adımının sonuncusu olan kaynak nöbetine okunacak kanun bırakmaz: burada yalnız takibin istekleri sayılır. Nöbet cron'da gerçek saate bakar: gün bugündür. Sabit bir gün sınamayı bir hafta sonra kendiliğinden düşürür (27 Aralık 2026'da düştü), gelecekteki gün ise okunmuş sayılmaz. */
const nobetiGuncelKoy = (): Promise<unknown> =>
  durumYaz(NOBET_ADI, { surum: 1, kanunlar: Object.fromEntries([...dayanilanKanunlar(kurallarJson as never, surelerJson as never)].map(([no, maddeler]) => [no, { mevzuat_id: null, son_okuma: istanbulGunu(new Date()), maddeler: Object.fromEntries(maddeler.map((m) => [m.madde, { iz: "0", notlar: [], dipnot: 0, dogrulanan: Object.fromEntries(m.alintilar.map((a) => [a.metin_sha256!.slice(0, 16), "0"])) }])) }])), degisenler: {} });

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
    await arsiveKoy(bedestenKunyesi({ id: "32", no: "32000", ad: "Sentetik Gümrük Tebliği", tur: "TEBLIGLER" }));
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
    await arsiveKoy(bedestenKunyesi({ id: "33", no: "33000", ad: "Sentetik Üniversitesi Lisans Eğitim Yönetmeliği", tur: "KKY" })); // yönetmelik ve tebliğ yalnız arşivdeyse aranır (K3)
    await arsiveKoy(bedestenKunyesi({ id: "34", no: "34000", ad: "Sentetik Gümrük Genel Tebliği (Seri No: 3)", tur: "TEBLIGLER" }));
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
    // adında KHK geçen Cumhurbaşkanlığı kararnamesi KHK, adında Cumhurbaşkanlığı geçen KHK da kararname değildir: son söz belirler
    expect(g("Bazı Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmasına Dair Cumhurbaşkanlığı Kararnamesi")).toBe("cbk");
    expect(g("Cumhurbaşkanlığı Genel Sekreterliği Teşkilatı Hakkında Kanun Hükmünde Kararname")).toBe("khk");
    expect(g("Kanun Hükmünde Kararname (KHK/700)")).toBe("khk");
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
  // Yönetmelik ve tebliğ arşivdedir: arşivde olmayan zaten kaynağa sorulmaz (K3), tür kapısı sınanmamış olurdu.
  beforeEach(async () => {
    await arsiveKoy(bedestenKunyesi({ id: "31", no: "31000", ad: "Sentetik Üniversitesi Yönetmeliği", tur: "KKY" }), undefined, "2026-12-20T00:00:00.000Z");
    await arsiveKoy(bedestenKunyesi({ id: "32", no: "32000", ad: "Sentetik Gümrük Tebliği", tur: "TEBLIGLER" }), undefined, "2026-12-20T00:00:00.000Z");
  });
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

  test("mukerrer_sayi_var:<n> uyarısı varsa o sayının fihristi de okunur (o gece en çok 2, kalanı bekleyen listesine) ve kalemleri yazılır", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) =>
      g.mukerrer === undefined
        ? fihristYaniti([kalem(GUN, 1, "Sentetik Duyuru")], ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:3"])
        : fihristYaniti([kalem(GUN, 1, `Sentetik Mükerrer ${g.mukerrer}`, { mukerrer: g.mukerrer })]),
    );
    const sonuc = await calistir(bekci);
    expect(bekci.cagrilar.map((c) => c.govde)).toEqual([{ gun: GUN }, { gun: GUN, mukerrer: 1 }, { gun: GUN, mukerrer: 2 }]);
    expect((await rgSatirlari()).map((s) => s.kimlik)).toEqual([`tr://rg/${GUN}/1`, `tr://rg/${GUN}/M1/1`, `tr://rg/${GUN}/M2/1`]);
    expect(sonuc.uyarilar).toContain("takip_mukerrer_bekliyor");
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([{ gun: GUN, sayi: 3 }]); // 3. sayı sonraki geceyi bekler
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

  test("yalniz_mukerrer_fihristi ayrıntısından hiçbir sayı okunamıyorsa boş gün SESSİZCE tamamlanmaz: takip_fihrist_okunamadi, gün bekleyen listesine girer (N-4)", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: "ayristirma", ayrinti: "yalniz_mukerrer_fihristi:bozuk" });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([{ gun: "2026-12-20" }]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-20" });
  });

  test("http_404 (o gün gazete yok): ilk gece uyarı, gün ilerlemez (R-3: geçici aksaklık olabilir; ayrıntı 'R-3' bloğunda)", async () => {
    await sonGunKoy("2026-12-18");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", (g) => (g.gun === "2026-12-19" ? { tamam: false, sebep: "http_404" } : fihristYaniti([kalem(g.gun, 1, "Sentetik Duyuru")])));
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_gun_yok");
    expect(bekci.cagrilar).toHaveLength(1); // sonraki günler okunmaz
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-18" });
  });

  test("fihrist biçimi tanınmıyor (kalem yok): açık uyarı, gün bekleyen listesine girer; o gece başka gün istenmez", async () => {
    await sonGunKoy("2026-12-18");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: "ayristirma_kaymasi", ayrinti: "fihrist_kalemi_yok" });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(bekci.sayi("resmi_gazete/fihrist")).toBe(1);
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([{ gun: "2026-12-19" }]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-19" });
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
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: sebep === "http_503" ? "2026-12-19" : "2026-12-20" }); // içeriği okunamayan gün bekleyen listesindedir
  });

  test("yanıt biçimi bozuk (AramaSonucu değil): takip_fihrist_okunamadi, gün bekleyen listesine girer", async () => {
    await sonGunKoy("2026-12-19");
    const bekci = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: true, veri: { ogeler: "x" } });
    const sonuc = await calistir(bekci);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([{ gun: "2026-12-20" }]);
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
    await durumYaz(TAKIP_HATALAR_ADI, {}); // içeriği okunamayan metin haftaya kalmıştı
    const sorun = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", { tamam: false, sebep: "zaman_asimi" });
    const s2 = await calistir(sorun, { manifestler: AKTIF });
    expect(s2.uyarilar).toContain("takip_istek_hatasi:zaman_asimi");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN }); // gün fihristin okunmasına bağlıdır; kalem metni artan bütçeyle denenir
  });

  test("metin katmanı olmayan kalemin yer tutucu metni okunmuş sayılmaz ve arşive gitmez", async () => {
    await sonGunKoy("2026-12-19");
    const k1 = kalem(GUN, 1, "Sentetik Birinci Kanun");
    const belge = { ...(await htmlBelge("<p>TARANMIS KALEM SINAMASI</p>", METINSIZ)), uyarilar: ["govde_resim_olabilir"] };
    const icerik = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti([k1])).ayarla("resmi_gazete/kalem_getir", belgeYaniti(belge));
    const s = await calistir(icerik, { manifestler: AKTIF });
    expect(s.uyarilar).toContain("takip_kalem_metni_yok");
    expect(kuyruk.gonderilen).toEqual([]);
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

  test("bekleme süresi dolan kapalı yönetmelik düşer ve uyarılır; bekleme süresi içindekiler korunur (Bedesten RG'den geç güncellenebilir)", async () => {
    expect(BEKLEME_GUN_AZAMI).toBe(3);
    await sonGunKoy("2026-12-20");
    const AD = "Sentetik Eski Yönetmelik";
    await arsiveKoy(bedestenKunyesi({ id: "eski", no: "41000", ad: AD, tur: "KKY", rg: null }));
    const aday = (gun: string, id: string) => ({ id, gun, grup: "yonetmelik", durum: "bekliyor", turler: ["KKY"], hedefler: [{ t: "ad", ad: AD }], tekrar: [], bulundu: false, bul: 0 });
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
    expect(await durumOku(TAKIP_SON_OZET_ADI)).toEqual({ kural: 2, eski_gunler: [] }); // sınama düzeneğinin koyduğu kayıt, dokunulmamış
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
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual([TEMEL]); // değişikliğin kendisi arşivde yok: kaynağa sorulmaz (K3)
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

  test("çoklu başlık ('… ile Bazı Kanunlarda …'): atıf numaraları kalem metninden alınır (kalem_getir), ham arşiv kuyruğuna da gider; değiştirildiği anlaşılamayan numaralardan en çok ATIF_AZAMI yenilenir", async () => {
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
      // `kalan`: bu gecenin bütçesine sığmayıp kuyrukta bekleyen kanunlar
      const kalan = (await kuyruktakiler()).flatMap((a) => a.hedefler.flatMap((h: Govde) => (h.t === "no" && h.yeniden === undefined ? [h.no as string] : [])));
      return { sonuc, aranan: bekci.cagrilar.flatMap((c) => (c.islem === "mevzuat_ara" && c.govde.mevzuat_no !== undefined ? [c.govde.mevzuat_no as string] : [])), kalan, disarida: (await durumOku(TAKIP_HATALAR_ADI))?.disarida };
    };
    beforeEach(async () => {
      const { keys } = await env.KUNYE_KV.list({ prefix: "takip:v1:" });
      await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
    });

    test("takipteki kanun sonda anılsa da önce yenilenir; istek sayısı artmaz, sığmayanlar sonraki geceyi bekler", async () => {
      const metin = maddeler(["6698", "5237", "1111", "2222", "3333"]);
      const takipsiz = await kos(metin);
      expect(takipsiz.aranan).toEqual(["6698", "5237", "1111"]);
      expect(takipsiz.kalan).toEqual(["2222", "3333"]);
      await temizle();
      await takibeAl("3333/", "3333/5", "2222/geçici 1");
      const takipli = await kos(metin);
      expect(takipli.aranan).toEqual(["2222", "3333", "6698"]);
      expect(takipli.kalan).toEqual(["5237", "1111"]);
      expect([takipsiz.disarida, takipli.disarida]).toEqual([undefined, undefined]);
      expect(takipli.sonuc.istek).toBe(takipsiz.sonuc.istek);
    });

    test("üçten çok takip anılırsa ilk üçü bu gece, dördüncüsü sonraki gecelerde yenilenir", async () => {
      await takibeAl("1111/", "2222/", "3333/", "4444/");
      const { aranan, kalan, disarida } = await kos(maddeler(["6698", "1111", "2222", "3333", "4444"]));
      expect(aranan).toEqual(["1111", "2222", "3333"]);
      expect(kalan).toEqual(["4444", "6698"]);
      expect(disarida).toBeUndefined();
    });

    test("değiştirilen kanun uzun metnin sonunda da görülür", async () => {
      await takibeAl("4444/");
      const { aranan, disarida } = await kos([maddeler(["6698"]), "Hüküm. ".repeat(7_000), maddeler(["5555", "4444"])].join("\n"));
      expect(aranan).toEqual(["4444", "6698", "5555"]);
      expect(disarida).toBeUndefined();
    });

    test("başlıktaki atıflarda da takipteki öndedir; aynı numaralı KHK takipteki kanun sayılmaz", async () => {
      await takibeAl("3333/", "1111/");
      const baslik = "1111 Sayılı Kanun Hükmünde Kararname, 6698 Sayılı Kanun, 5237 Sayılı Kanun ve 3333 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
      const { aranan, disarida } = await kos("Metin.", { baslik });
      expect(aranan).toEqual(["3333", "6698", "1111", "5237"]); // takipteki, uyum kurallarının dayandığı, sonra başlıktaki sıra (1111 burada KHK)
      expect(disarida).toEqual([]);
    });

    test("takip listesi okunamazsa gece sürer: sıra metindeki gibidir, sığmayanlar sonraki geceyi bekler", async () => {
      await takibeAl("3333/");
      const bozuk = new Proxy(env.KUNYE_KV, { get: (h, ad) => (ad === "list" ? () => Promise.reject(new Error("kv")) : (Reflect.get(h, ad) as (...a: unknown[]) => unknown).bind(h)) });
      ab = sahteBaglam({ env: Object.create(ortam(kuyruk), { KUNYE_KV: { value: bozuk } }) as Env, saat: () => SIMDI });
      const { sonuc, aranan, kalan } = await kos(maddeler(["6698", "5237", "1111", "3333"]));
      expect(aranan).toEqual(["6698", "5237", "1111"]);
      expect(kalan).toEqual(["3333"]);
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
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: "rg:20261220-1", gun: GUN, kendi: true }]);
    expect((await durumOku(TAKIP_BEKLEYEN_ADI)).liste).toEqual([expect.objectContaining({ id: "rg:20261220-1", bul: 0, hedefler: [{ t: "ad", ad: "Sentetik Geç Gelen Kanun", yeniden: "2026-12-30" }] })]); // artık haftada bir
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
      { mevzuat_no: "6698", turler: ["KANUN"], boyut: 5 }, // uyum kuralları bu kanuna dayanır: önce
      { mevzuat_no: "375", turler: ["KHK"], boyut: 5 },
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
    await arsiveKoy(bedestenKunyesi({ id: "41", no: "41000", ad: "Taze Yönetmeliği", tur: "KKY" })); // arşivde olmayan yönetmelik kaynağa hiç sorulmaz (K3)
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
    expect(ara).toEqual(["Taze Önemli Kanunu", "Taze İkinci Kanunu", "Eski Dört Kanunu", "Taze Yönetmeliği"]); // taze kanunlar bayattan, kanunun hepsi yönetmelikten önce (K1)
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

  test("503: gün kapanır, mükerrer bekleyen listesine geçer; atlanmaya götüren sayaç işlemez (kaynak sorunu)", async () => {
    await sonGunKoy("2026-12-19");
    await calistir(kur("http_503"), { simdi: gece(1) });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    const h = await durumOku(TAKIP_HATALAR_ADI);
    expect([h.gunler_okunamadi, h.sayac]).toEqual([[{ gun: GUN, sayi: 1 }], { "kaynak:2026-12-20/M1": { n: 1, gece: "2026-12-21" } }]);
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
    { ad: "V13 KHK kalemi (değiştirdiği KHK, kendi türünde)", baslik: "375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun Hükmünde Kararname", beklenen: ["KHK-375"] },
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
    await arsiveKoy(bedestenKunyesi({ id: "35", no: "35000", ad: "Personel Alımı ile Atama Yönetmeliği", tur: "KKY" }));
    const BASLIK = "Personel Alımı ile Atama Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
    const bekci = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", fihristYaniti([kalem("2026-12-20", 1, BASLIK)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(bekci, { simdi: gece(1) });
    expect(bekci.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => c.govde.phrase)).toEqual(["Personel Alımı ile Atama Yönetmeliği"]);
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
        if (ad === "prepare") return (sql: string) => (sql.startsWith("SELECT kaynak, ham_sha256 FROM belge") ? (() => { throw new Error("d1_patladi"); })() : hedef.prepare(sql));
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    const env2 = Object.create(ab.env, { ARSIV_SICAK: { value: sarmal, enumerable: true } }) as Env;
    const ab2 = { ...ab, env: env2 } as typeof ab;
    await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [] });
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
    ["4688 sayılı Kamu Görevlileri Sendikaları ve Toplu Sözleşme Kanunu", [k("4688")]], // «sözleşme» kanunun adındadır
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
    for (const a of arsivde) await belgeYaz(ab, { belge: await htmlBelge("<p>eski</p>", "ESKI METIN", a), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-20T00:00:00.000Z", vektorle: false });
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
          await belgeYaz(ab, { belge: await htmlBelge("<p>eski</p>", "ESKI METIN", k), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2026-12-20T00:00:00.000Z", vektorle: false });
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
      for (const c of bekci.cagrilar) if (c.kaynak === "mevzuat_gov" && c.govde.no !== hedef?.mevzuat_no) ihlaller.push(`${etiket}: mevzuat.gov.tr'den istenen ${c.govde.no}`);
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
    expect((await kuyruktakiler()).map((a) => a.hedefler[0].yeniden)).toEqual(["2026-12-30", "2026-12-30"]);
  });
});

// =============================================================================================================
// tur 24: gece takibinin onarımı (K1–K8)
// =============================================================================================================

/** Kuyrukta duran hazır aday; hedefi verilmezse yalnız kendi adı aranır. */
const hazirAday = (id: string, grup: string, ad: string, o: Record<string, unknown> = {}) => ({
  id: `rg:${id}`,
  gun: `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`,
  grup,
  durum: "hazir",
  turler: [...HEDEF_TUR_KODLARI[grup as keyof typeof HEDEF_TUR_KODLARI]],
  hedefler: [{ t: "ad", ad }],
  tekrar: [],
  bulundu: false,
  bul: 0,
  ...o,
});
/** Belgeyi arşive eski metniyle koyar. `alinma`: yedi günden eski yönetmelik ve tebliğ tazelemeye girer (`takip-guncel-metin.workers.test.ts`); istekleri sayan sınama taze gün verir. */
const arsiveKoy = async (kunye: MevzuatKunye, metin = "ESKI METIN", alinma = "2026-11-30T00:00:00.000Z"): Promise<void> => {
  await belgeYaz(ab, { belge: await htmlBelge(`<p>${metin}</p>`, metin, kunye), kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: alinma, vektorle: false });
};
const arananlar = (b: SahteBekci): string[] => b.cagrilar.flatMap((c) => (c.islem === "mevzuat_ara" ? [String(c.govde.phrase ?? c.govde.mevzuat_no)] : []));
const kuyruktakiler = async (): Promise<Govde[]> => ((await durumOku(TAKIP_BEKLEYEN_ADI))?.liste ?? []) as Govde[];
const duyurular: Isleyici = (g) => fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]);

describe("K1: kanun, KHK ve CBK adayı, günü ne olursa olsun yönetmelik ve tebliğden önce işlenir", () => {
  /** Arşivde duran, bu yüzden kaynağa sorulan yönetmelik adayları (2 Aralık). */
  const yonetmelikler = async (n: number) => {
    const adlar = Array.from({ length: n }, (_, i) => `Sentetik ${i + 1}. Merkez Yönetmeliği`);
    for (const [i, ad] of adlar.entries()) await arsiveKoy(bedestenKunyesi({ id: `y${i}`, no: `4${i}000`, ad, tur: "UY", rg: null }));
    return adlar.map((ad, i) => hazirAday(`2026120${2 + Math.floor(i / 4)}-${(i % 4) + 1}`, "yonetmelik", ad));
  };
  const bos = () => new SahteBekci().ayarla("resmi_gazete/fihrist", duyurular).ayarla("bedesten/mevzuat_ara", araYaniti());

  test("eski günlerin yönetmelikleri kanunu bekletmez; KHK ve CBK da öndedir", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [...(await yonetmelikler(8)), hazirAday("20261211-1", "cbk", "Sentetik Cumhurbaşkanlığı Kararnamesi"), hazirAday("20261212-1", "khk", "Sentetik Kanun Hükmünde Kararname"), hazirAday("20261213-1", "kanun", "Sentetik Geç Kanun")],
    });
    const b = bos();
    await calistir(b, { simdi: gece(1) });
    expect(arananlar(b).slice(0, 4)).toEqual(["Sentetik Cumhurbaşkanlığı Kararnamesi", "Sentetik Kanun Hükmünde Kararname", "Sentetik Geç Kanun", "Sentetik 1 Merkez Yönetmeliği"]);
  });

  test("yeniden denenen kanun da taze yönetmelikten öncedir; kaynak hatası almış kanun sona kalır", async () => {
    await sonGunKoy("2026-12-20");
    const [y1, y2] = await yonetmelikler(2);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [y1, hazirAday("20261210-1", "kanun", "Sentetik Zehirli Kanun"), hazirAday("20261211-1", "kanun", "Sentetik Bayat Kanun", { bul: 1 }), y2] });
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "rg:20261210-1": { n: 1, gece: "2026-12-20" } } });
    const b = bos();
    await calistir(b, { simdi: gece(1) });
    expect(arananlar(b)).toEqual(["Sentetik Bayat Kanun", "Sentetik 1 Merkez Yönetmeliği", "Sentetik 2 Merkez Yönetmeliği", "Sentetik Zehirli Kanun"]);
  });

  test("bir günün kanunları gün payına (GUN_ARAMA_AZAMI) takılmaz; yönetmelikler takılır", async () => {
    await sonGunKoy("2026-12-20");
    const gun = await yonetmelikler(4);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [...gun, ...[5, 6, 7, 8, 9].map((n) => hazirAday(`20261202-${n}`, "kanun", `Sentetik ${n}. Kanun`))] });
    const b = bos();
    await calistir(b, { simdi: gece(1) });
    expect(arananlar(b)).toEqual([5, 6, 7, 8, 9].map((n) => `Sentetik ${n} Kanun`));
  });

  test("dolu kuyrukta eski kanun, yeni yönetmeliğe yer açmak için çıkarılmaz", async () => {
    await sonGunKoy("2026-12-18");
    await arsiveKoy(bedestenKunyesi({ id: "y1", no: "41000", ad: "Sentetik Taze Yönetmeliği", tur: "UY", rg: null }));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261210-1", "kanun", "Sentetik Eski Kanun"), hazirAday("20261215-1", "yonetmelik", "Sentetik Taze Yönetmeliği")] });
    const b = bos().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, g.gun === "2026-12-19" ? "Sentetik Taze Yönetmeliği" : "Sentetik Duyuru")]));
    await calistir(b, { simdi: gece(1), sinirlar: { bekleyen: 2 } });
    expect((await durumOku(TAKIP_HATALAR_ADI)).kesilen).toEqual(["rg:20261215-1"]);
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261210-1", "rg:20261219-1"]);
  });
});

describe("K2: değiştirilen belgenin adı, başlıktaki sözcüğün biçiminden kurulur", () => {
  test("birim: iyelik eki almamış «Yönetmelikte/Tebliğde/Kanunda» yalın ada, ekli biçim ekli ada döner", () => {
    const tablo: [string, string][] = [
      ["Orman Kanununun 18 inci Maddesinin Uygulanması Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "Orman Kanununun 18 inci Maddesinin Uygulanması Hakkında Yönetmelik"],
      ["Sigortacılık Tekdüzen Hesap Planı ve İzahnamesi Hakkında Tebliğde Değişiklik Yapılmasına Dair Tebliğ", "Sigortacılık Tekdüzen Hesap Planı ve İzahnamesi Hakkında Tebliğ"],
      ["Araçların Satış, Devir ve Tescil Hizmetlerinin Yürütülmesi Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "Araçların Satış, Devir ve Tescil Hizmetlerinin Yürütülmesi Hakkında Yönetmelik"],
      ["Sentetik Alacakların Tahsili Hakkında Kanunda Değişiklik Yapılmasına Dair Kanun", "Sentetik Alacakların Tahsili Hakkında Kanun"],
      ["6183 Sayılı Sentetik Alacakların Tahsil Usulü Hakkında Kanunda Değişiklik Yapılmasına Dair Kanun", "Sentetik Alacakların Tahsil Usulü Hakkında Kanun"],
      ["SENTETİK ÜRÜNLER HAKKINDA YÖNETMELİKTE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK", "SENTETİK ÜRÜNLER HAKKINDA Yönetmelik"],
      // ekli biçimler ve parantezli başlıklar değişmedi
      ["Sentetik Lisans Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "Sentetik Lisans Yönetmeliği"],
      ["Sentetik Gümrük Tebliğinde Değişiklik Yapılmasına Dair Tebliğ (Seri No: 3)", "Sentetik Gümrük Tebliği"],
      ["Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun", "Sentetik Vergi Kanunu"],
      ["Sentetik İthalat Hakkında Tebliğde Değişiklik Yapılmasına Dair Tebliğ (2025/7)", "Sentetik İthalat Hakkında Tebliğ"],
    ];
    for (const [baslik, ad] of tablo) expect(degisiklikTemeli(baslik), baslik).toBe(ad);
    expect(degisiklikTemeli("Sentetik Genel Tebliği (Sıra No: 1)'nde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 2)")).toBeNull();
  });

  test("kuyrukta eski kuralla kurulmuş hedef, kalemin başlığından yeniden adlandırılır ve arşivdeki belge yenilenir", async () => {
    await sonGunKoy("2026-12-20");
    const AD = "Sentetik Araçların Satışı Hakkında Yönetmelik";
    const kunye = bedestenKunyesi({ id: "k2", no: "42000", ad: AD, tur: "KKY", rg: "2018-02-01" });
    await arsiveKoy(kunye);
    const baslik = "Sentetik Araçların Satışı Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik";
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261205-3", "yonetmelik", baslik, { hedefler: [{ t: "ad", ad: baslik }, { t: "ad", ad: "Sentetik Araçların Satışı Hakkında Yönetmeliği", r: "temel" }] })] });
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", duyurular)
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.phrase === AD ? [kunye] : [])))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(await htmlBelge("<p>YENI</p>", "MADDE 1- Yeni metin.")));
    expect((await calistir(b, { simdi: gece(1) })).guncellenen).toBe(1);
    expect((await sicakBelgeGetir(ab, "bedesten_mevzuat:k2"))?.metin).toContain("Yeni metin");
    expect(await kuyruktakiler()).toEqual([]);
  });
});

describe("K3: arşivde olmayan yönetmelik ve tebliğ kaynağa sorulmadan kapanır", () => {
  const bos = () => new SahteBekci().ayarla("resmi_gazete/fihrist", duyurular).ayarla("bedesten/mevzuat_ara", araYaniti());
  /** `belge` tablosundan mevzuat adlarını okuyan sorgu sayısı. */
  const adOkumalari = (): { env: Env; sayi: () => number } => {
    const gercek = ab.env.ARSIV_SICAK;
    let n = 0;
    const sarmal = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => { if (/^SELECT kunye_json FROM belge/.test(sql)) n++; return hedef.prepare(sql); };
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    return { env: Object.create(ab.env, { ARSIV_SICAK: { value: sarmal, enumerable: true } }) as Env, sayi: () => n };
  };

  test("istek harcanmaz, hata listesine yazılmaz, sayısı özette kalır; arşivdeki belge tek okumayla bulunur", async () => {
    await sonGunKoy("2026-12-20");
    const VAR = "Sentetik Tohum Pazarlaması Yönetmeliği";
    await arsiveKoy(bedestenKunyesi({ id: "k3", no: "43000", ad: VAR, tur: "KKY", rg: null }));
    const degisiklik = "Sentetik Tohum Pazarlaması Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [
        ...[1, 2, 3, 4, 5].map((n) => hazirAday(`2026120${n}-1`, "yonetmelik", `Sentetik ${n}. Üniversite Merkezi Yönetmeliği`)),
        hazirAday("20261206-1", "teblig", "Sentetik Tebliğ (Sıra No: 2)"),
        hazirAday("20261207-1", "yonetmelik", "Sentetik Arşivde Olmayan Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", { hedefler: [], tekrar: [{ t: "ad", ad: "Sentetik Arşivde Olmayan Yönetmeliği", r: "temel" }], bul: 1 }),
        hazirAday("20261208-1", "yonetmelik", degisiklik, { hedefler: [{ t: "ad", ad: degisiklik }, { t: "ad", ad: VAR, r: "temel" }] }),
      ],
    });
    const b = bos();
    const d1 = adOkumalari();
    const sonuc = await gunlukTakip(d1.env, { ...ab, env: d1.env }, gece(1), { manifestler: KALEMSIZ, bekci: b.ucu });
    expect(arananlar(b)).toEqual([VAR]); // değişikliğin kendi adı da arşivde yok: o da sorulmaz
    expect(d1.sayi()).toBe(1);
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261208-1"]);
    expect(sonuc.uyarilar).toContain("takip_arsiv_disi");
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_arsiv_disi).toBe(7);
    expect(olaylar("takip_ozet")[0]!.uyarilar).toContain("takip_arsiv_disi=7");
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect([hatalar?.bulunamayan ?? [], hatalar?.atlanan ?? [], hatalar?.kesilen ?? []]).toEqual([[], [], []]);
  });

  test("arşivdeki ad şapkalı, büyük harfli ya da noktalaması farklı olsa da belge arşivde sayılır", async () => {
    await sonGunKoy("2026-12-20");
    const tablo = [
      ["SENTETİK İSKÂN VE HÂKİMLİK YÖNETMELİĞİ", "Sentetik İskan ve Hakimlik Yönetmeliği", "KKY", "yonetmelik"],
      ["Sentetik Araçların Satış, Devir ve Tescili Hakkında Yönetmelik", "SENTETİK ARAÇLARIN SATIŞ DEVİR VE TESCİLİ HAKKINDA YÖNETMELİK", "CB_YONETMELIK", "yonetmelik"],
      ["Sentetik Genel Tebliği (Sıra No: 7)", "Sentetik Genel Tebliği (SIRA NO: 7)", "TEBLIGLER", "teblig"],
    ] as const;
    for (const [i, [arsivdeki, , tur]] of tablo.entries()) await arsiveKoy(bedestenKunyesi({ id: `s${i}`, no: `4400${i}`, ad: arsivdeki, tur, rg: null }));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: tablo.map(([, gazetedeki, , grup], i) => hazirAday(`2026121${i}-1`, grup, gazetedeki)) });
    const b = bos();
    const sonuc = await calistir(b, { simdi: gece(1) });
    expect(b.sayi("bedesten/mevzuat_ara")).toBe(3);
    expect(sonuc.uyarilar).not.toContain("takip_arsiv_disi");
  });

  test("arşivdeki ad parantez içinde numara taşıyor, değişikliğin başlığı taşımıyorsa sessizce kapanmaz (kaynağa sorulur)", async () => {
    await sonGunKoy("2026-12-20");
    await arsiveKoy(bedestenKunyesi({ id: "p1", no: "45001", ad: "Sentetik Hesap Planı Hakkında Tebliğ (Sentetik Muhasebe Tebliği No: 1)", tur: "TEBLIGLER", rg: null }));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261210-1", "teblig", "Sentetik Hesap Planı Hakkında Tebliğde Değişiklik Yapılmasına Dair Tebliğ", { hedefler: [{ t: "ad", ad: "Sentetik Hesap Planı Hakkında Tebliğ", r: "temel" }] }), hazirAday("20261211-1", "teblig", "Sentetik Hesap Planı Hakkında Tebliğ")] });
    const b = bos();
    await calistir(b, { simdi: gece(1) });
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261210-1"]); // yeni (numarasız) tebliğin kendisi ise başka belgedir: kapanır
    expect(b.sayi("bedesten/mevzuat_ara")).toBe(1);
  });

  test("kural kanun, KHK ve CBK'ya uygulanmaz: arşivde olmasa da kaynağa sorulur", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261210-1", "kanun", "Sentetik Yeni Kanun"), hazirAday("20261211-1", "khk", "Sentetik Kanun Hükmünde Kararname"), hazirAday("20261212-1", "cbk", "Sentetik Cumhurbaşkanlığı Kararnamesi")] });
    const b = bos();
    const d1 = adOkumalari();
    await gunlukTakip(d1.env, { ...ab, env: d1.env }, gece(1), { manifestler: KALEMSIZ, bekci: b.ucu });
    expect(b.sayi("bedesten/mevzuat_ara")).toBe(3);
    expect(d1.sayi()).toBe(0); // yönetmelik adayı yoksa arşiv adları okunmaz
  });

  test("kapısı kapalı aday da kapanır: tür listesi istenmez", async () => {
    await sonGunKoy("2026-12-19");
    const b = bos().ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, "Sentetik Üniversite Merkezi Yönetmeliği")])).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1")));
    await calistir(b, { simdi: gece(1) });
    expect(b.sira()).toEqual(["resmi_gazete/fihrist"]);
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("arşiv adları okunamazsa hiçbir yönetmelik kapanmaz ve kaynağa sorulmaz; kanun yine işlenir", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261210-1", "yonetmelik", "Sentetik Yönetmeliği"), hazirAday("20261211-1", "kanun", "Sentetik Yeni Kanun")] });
    const gercek = ab.env.ARSIV_SICAK;
    const sarmal = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => { if (sql.startsWith("SELECT kunye_json FROM belge")) throw new Error("d1_patladi"); return hedef.prepare(sql); };
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    const env2 = Object.create(ab.env, { ARSIV_SICAK: { value: sarmal, enumerable: true } }) as Env;
    const b = bos();
    const sonuc = await gunlukTakip(env2, { ...ab, env: env2 }, gece(1), { manifestler: KALEMSIZ, bekci: b.ucu });
    expect(arananlar(b)).toEqual(["Sentetik Yeni Kanun"]);
    expect(sonuc.uyarilar).toContain("takip_arsiv_adlari_okunamadi");
    expect((await kuyruktakiler()).map((a) => a.id)).toContain("rg:20261210-1");
  });
});

describe("K4: değiştirilen kanun, okunan metin değişikliği taşıyana dek kapanmaz", () => {
  /** İstanbul'da `gun` sabahı 03.30. */
  const sabah = (gun: string): Date => new Date(`${gun}T00:30:00.000Z`);
  const kunye = (no: string, o: { tur?: string; rg?: string | null } = {}) => bedestenKunyesi({ id: `k${no}`, no, ad: `Sentetik ${no} Kanunu`, rg: "2001-01-01", ...o });
  const metinBelgesi = async (metin: string): Promise<Belge> => htmlBelge(`<p>${metin}</p>`, metin);
  /** `metinler`: kanun numarası → kaynağın o gece verdiği metin (yoksa kanun bulunamaz). */
  const gecele = async (gun: string, metinler: Record<string, string | CagriSonucu>, ek: (b: SahteBekci) => void = () => undefined) => {
    const belgeler = Object.fromEntries(await Promise.all(Object.entries(metinler).map(async ([no, m]) => [no, typeof m === "string" ? belgeYaniti(await metinBelgesi(m)) : m] as const)));
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", duyurular)
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no !== undefined && belgeler[g.mevzuat_no] !== undefined ? [kunye(g.mevzuat_no, g.turler[0] === "KANUN" ? {} : { tur: g.turler[0], rg: null })] : [])))
      .ayarla("bedesten/mevzuat_metni", (g) => belgeler[String(g.mevzuat_id).slice(1)]!);
    ek(b);
    const sonuc = await calistir(b, { simdi: sabah(gun), manifestler: AKTIF });
    return { b, sonuc };
  };
  const ESKI = "MADDE 1- (1) Eski hüküm.";
  const yeni = (no: string, tarih = "10/12/2026") => `MADDE 1- (1) (Değişik: ${tarih}-${no}/3 md.) Yeni hüküm.`;
  const kanunAdayi = (id: string, hedefler: unknown[], o: Record<string, unknown> = {}) => hazirAday(id, "kanun", "Sentetik Kanun", { hedefler, kanun_no: "7599", ...o });

  test("birim: metindeki sayı yalnız not, «N sayılı … Kanun» ya da çizelge satırıysa değişikliği gösterir", () => {
    const TASIR = ["(Değişik: 10/12/2026-7600/3 md.)", "(Ek fıkra:10/12/2026 – 7600 / 3 md.)", "10/12/2026 tarihli ve 7600 sayılı Kanunun geçici 1 inci maddesi", "10/12/2026 TARİHLİ VE 7600 SAYILI KANUNUN HÜKMÜDÜR", "Numarası\n7600\n3, 5, Geçici 7\n10/12/2026", "7574 3 12/2/2026\n7600 5 10/12/2026"];
    for (const m of TASIR) expect(islenmisNolar(m).has("7600"), m).toBe(true);
    const TASIMAZ = ["1 7600\ne) Tümgeneral", "Ek gösterge\n7600\n7200\n(Değişik: 1/2/2018-7071/3 md.)", "19/4/2004-2004/7600 K.", "6/9/2023 tarihli ve 7600 sayılı Cumhurbaşkanı Kararı 1/1/2024", "17600 gün", "7600'lük", "(Değişik: 10/12/2026-77600/3 md.)", "7.600 TL"];
    for (const m of TASIMAZ) expect(islenmisNolar(m).has("7600"), m).toBe(false);
  });

  test("kanıt: 10 Aralık'ın torba kanunu ilk gecede işlenir, kaynak eski metni verdikçe açık kalır, 7. günde yeni metinle kapanır ve arşiv güncellenir", async () => {
    // Canlı kuyruğun benzeri: eski biçimli kayıtlar, önde 2 Aralık'ın yönetmelikleri (biri arşivde).
    await sonGunKoy("2026-12-10");
    await arsiveKoy(kunye("6446"), ESKI);
    await arsiveKoy(kunye("5346"), ESKI);
    await arsiveKoy(bedestenKunyesi({ id: "yon", no: "46000", ad: "Sentetik Arşivdeki Yönetmeliği", tur: "KKY", rg: null }));
    const BASLIK = "7599 Yenilenebilir Sentetik Kaynakların Kullanımına İlişkin Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const torba = kalem("2026-12-10", 1, BASLIK);
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [
        ...[1, 2, 3, 4, 5, 6].map((n) => hazirAday(`20261202-${n}`, "yonetmelik", `Sentetik ${n}. Üniversite Merkezi Yönetmeliği`)),
        hazirAday("20261203-1", "yonetmelik", "Sentetik Arşivdeki Yönetmeliği"),
        hazirAday("20261210-1", "kanun", BASLIK, { hedefler: [{ t: "ad", ad: BASLIK }, { t: "metin", kalem: torba }] }),
      ],
    });
    const rgMetni = "Kanun No. 7599 Kabul Tarihi: 4/12/2026\nMADDE 1- 10/5/2005 tarihli ve 5346 sayılı Sentetik Kanunun 6 ncı maddesi değiştirilmiştir.\nMADDE 2- 14/3/2013 tarihli ve 6446 sayılı Sentetik Kanunun 3 üncü maddesi değiştirilmiştir.";
    const rg = belgeYaniti(await htmlBelge(`<p>${rgMetni}</p>`, rgMetni));

    // 1. gün: kanun yönetmelikten önce işlenir; kaynak daha eski metni veriyor.
    const g1 = await gecele("2026-12-11", { "5346": ESKI, "6446": ESKI }, (b) => b.ayarla("resmi_gazete/kalem_getir", rg));
    expect(arananlar(g1.b)).toEqual(["Yenilenebilir Sentetik Kaynakların Kullanımına İlişkin Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "5346", "6446", "Sentetik Arşivdeki Yönetmeliği"]);
    expect(g1.sonuc.guncellenen).toBe(0);
    expect(g1.sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    const bekleyen = (await kuyruktakiler()).find((a) => a.id === "rg:20261210-1")!;
    expect(bekleyen).toMatchObject({ kanun_no: "7599", bulundu: true });
    expect(bekleyen.hedefler).toEqual(expect.arrayContaining([{ t: "no", no: "5346", yeniden: "2026-12-12" }, { t: "no", no: "6446", yeniden: "2026-12-12" }]));

    // 3., 5. ve 6. günler bakış günü değildir: kanunların metni istenmez.
    const bakilan: string[] = [];
    for (const gun of ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]) {
      const { b, sonuc } = await gecele(gun, { "5346": ESKI, "6446": ESKI });
      if (b.sayi("bedesten/mevzuat_metni") > 0) bakilan.push(gun);
      expect(sonuc.guncellenen, gun).toBe(0);
      expect((await kuyruktakiler()).map((a) => a.id), gun).toContain("rg:20261210-1");
    }
    expect(bakilan).toEqual(["2026-12-12", "2026-12-14"]);

    // 7. gün: kaynak değişikliği işledi.
    const g7 = await gecele("2026-12-17", { "5346": yeni("7599", "4/12/2026"), "6446": yeni("7599", "4/12/2026") });
    expect(g7.sonuc.guncellenen).toBe(2);
    expect((await sicakBelgeGetir(ab, "tr://kanun/5346"))?.metin).toContain("7599/3 md.");
    expect((await sicakBelgeGetir(ab, "tr://kanun/6446"))?.metin).toContain("7599/3 md.");
    expect((await kuyruktakiler()).find((a) => a.id === "rg:20261210-1")!.hedefler).toEqual([{ t: "ad", ad: expect.stringContaining("Yenilenebilir"), no: "7599", yeniden: expect.any(String) }]); // yalnız kanunun kendisi aranır, haftada bir
    expect(((await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? []).map((x: Govde) => x.id)).not.toContain("rg:20261210-1"); // kanunun kendisi kaynakta yoktu ama değiştirdikleri işlendi
  });

  test("yalın numaralı başlık: kanunun kendisi numarasız adla aranır, numarası künyeyle karşılaştırılır; tek kanun değiştiren başlık da doğru ada döner", async () => {
    await sonGunKoy("2026-12-19");
    await arsiveKoy(bedestenKunyesi({ id: "vergi", no: "3100", ad: "Sentetik Vergi Kanunu", rg: "2001-01-01" }), ESKI);
    const ARANAN = ["7600 Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun", "7601 2027 Yılı Sentetik Bütçe Kanunu", "2027 Yılı Sentetik Kesin Hesap Kanunu"];
    const b = new SahteBekci().ayarla("resmi_gazete/fihrist", fihristYaniti(ARANAN.map((ad, i) => kalem("2026-12-20", i + 1, ad)))).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T1"))).ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(b, { simdi: gece(1) });
    expect(arananlar(b)).toEqual(["Sentetik Vergi Kanununda Değişiklik Yapılmasına Dair Kanun", "Sentetik Vergi Kanunu", "2027 Yılı Sentetik Bütçe Kanunu", "2027 Yılı Sentetik Kesin Hesap Kanunu"]);
    expect((await kuyruktakiler()).map((a) => [a.kanun_no, a.hedefler[0].no])).toEqual([["7600", "7600"], ["7601", "7601"], [undefined, undefined]]);
  });

  test("okuma günleri yayımdan sonraki 1, 2, 4, 7, 10, 14, 21 ve 30. günlerdir; sonra hedef islenmeyen listesine yazılır ve uyarı verilir", async () => {
    await sonGunKoy("2026-12-01");
    await arsiveKoy(kunye("5346"), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [kanunAdayi("20261201-1", [{ t: "no", no: "5346" }, { t: "no", no: "375", g: "khk" }])] });
    const bakilan: number[] = [];
    let son: { sonuc: { uyarilar: string[] } } | null = null;
    for (let n = 1; n <= 31; n++) {
      const gun = new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);
      const g = await gecele(gun, { "5346": ESKI, "375": ESKI });
      if (g.b.sayi("bedesten/mevzuat_metni") > 0) {
        bakilan.push(n);
        son = g;
      }
    }
    expect(bakilan).toEqual([1, 2, 4, 7, 10, 14, 21, 30]);
    expect(son!.sonuc.uyarilar).toContain("takip_islenmeyen");
    expect(await kuyruktakiler()).toEqual([]);
    const sha = (await metinBelgesi(ESKI)).ham_sha256;
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar.islenmeyen).toEqual([{ id: "rg:20261201-1", gun: "2026-12-01", no: "5346", sha }, { id: "rg:20261201-1", gun: "2026-12-01", no: "375", sha, g: "khk" }]);
    expect(hatalar.bulunamayan).toEqual([]);
    expect(olaylar("takip_islenmeyen")).toHaveLength(2);
    expect(tumGunluk().join("\n")).not.toContain("Eski hüküm");
  });

  test("bekleyen kanun istek harcamaz, sırayı tıkamaz, durum satırı yazdırmaz", async () => {
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [kanunAdayi("20261210-1", [{ t: "no", no: "5346", yeniden: "2026-12-24" }]), hazirAday("20261215-1", "kanun", "Sentetik Öbür Kanun")] });
    const b = new SahteBekci().ayarla("resmi_gazete/fihrist", duyurular).ayarla("bedesten/mevzuat_ara", araYaniti());
    await calistir(b, { simdi: gece(1) });
    expect(arananlar(b)).toEqual(["Sentetik Öbür Kanun"]);
    expect((await kuyruktakiler())[0]).toMatchObject({ bul: 0, hedefler: [{ t: "no", no: "5346", yeniden: "2026-12-24" }] });
  });

  test("bir hedefin bulunması öbürlerini düşürmez: bulunamayan kanun üç gece denenir, sonra kaydedilir", async () => {
    await sonGunKoy("2026-12-20");
    await arsiveKoy(kunye("5346"), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [kanunAdayi("20261220-1", [{ t: "no", no: "5346" }, { t: "no", no: "6446" }])] });
    const g1 = await gecele("2026-12-21", { "5346": yeni("7599") });
    expect(g1.sonuc.guncellenen).toBe(1);
    expect((await kuyruktakiler())[0]!.hedefler).toEqual([{ t: "no", no: "6446" }]);
    await gecele("2026-12-22", {});
    expect((await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? []).toEqual([]);
    const g3 = await gecele("2026-12-23", {});
    expect(g3.sonuc.uyarilar).toContain("takip_degisen_belge_bulunamadi");
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20" }]);
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("aynı kanunu değiştiren iki kanun aynı gece işlenir: her biri metinde kendi numarasını arar, metin bir kez okunur", async () => {
    await sonGunKoy("2026-12-20");
    await arsiveKoy(kunye("5346"), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [kanunAdayi("20261210-1", [{ t: "no", no: "5346" }]), kanunAdayi("20261218-1", [{ t: "no", no: "5346" }], { kanun_no: "7605" })] });
    const { b } = await gecele("2026-12-21", { "5346": yeni("7599") });
    expect(b.sayi("bedesten/mevzuat_metni")).toBe(1);
    expect((await kuyruktakiler()).map((a) => [a.id, a.hedefler[0].yeniden])).toEqual([["rg:20261218-1", "2026-12-22"]]);
  });

  test("değiştiren kanunun numarası bilinmiyorsa arşivdeki metnin değişmesi yeter; değişmediyse açık kalır ve numarasıyla bekler", async () => {
    await sonGunKoy("2026-12-20");
    await arsiveKoy(bedestenKunyesi({ id: "k5346", no: "5346", ad: "Sentetik Vergi Kanunu", rg: "2001-01-01" }), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", "Sentetik Kanun", { hedefler: [{ t: "ad", ad: "Sentetik Vergi Kanunu", r: "temel" }] })] });
    const adla = (b: SahteBekci) => b.ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "k5346", no: "5346", ad: "Sentetik Vergi Kanunu", rg: "2001-01-01" })));
    await gecele("2026-12-21", { "5346": ESKI }, adla);
    expect((await kuyruktakiler())[0]!.hedefler).toEqual([{ t: "ad", ad: "Sentetik Vergi Kanunu", r: "temel", no: "5346", yeniden: "2026-12-22" }]);
    expect((await gecele("2026-12-22", { "5346": "MADDE 1- (1) Numarasız yeni hüküm." }, adla)).sonuc.guncellenen).toBe(1);
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("ara sıra gelen zaman aşımı haftalarca açık duran kanunu düşürmez; üst üste düşen tek hedef atlanır, öbürleri kalır", async () => {
    await sonGunKoy("2026-12-20");
    for (const no of ["5346", "6446"]) await arsiveKoy(kunye(no), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [kanunAdayi("20261220-1", [{ t: "no", no: "6446", yeniden: "2026-12-21" }, { t: "no", no: "5346", yeniden: "2026-12-21" }])] });
    const DUSER: CagriSonucu = { tamam: false, sebep: "zaman_asimi" };
    await gecele("2026-12-21", { "5346": ESKI, "6446": DUSER }); // düşen hedef sona geçer
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["rg:20261220-1"].n).toBe(1);
    await gecele("2026-12-22", { "5346": ESKI, "6446": DUSER }); // önce 5346 okunur (sayaç sıfırlanır), sonra 6446 yine düşer
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac["rg:20261220-1"].n).toBe(1);
    for (const gun of ["2026-12-23", "2026-12-24", "2026-12-25"]) await gecele(gun, { "5346": ESKI, "6446": DUSER }); // 24'ünde 5346'ya yeniden bakıldı: sayaç yine baştan
    expect((await durumOku(TAKIP_HATALAR_ADI)).atlanan).toEqual([]);
    await gecele("2026-12-26", { "5346": ESKI, "6446": DUSER }); // 24, 25, 26: üst üste üçüncü gece
    expect((await kuyruktakiler()).flatMap((a) => a.hedefler)).toEqual([{ t: "no", no: "5346", yeniden: "2026-12-27" }]);
    const hatalar = await durumOku(TAKIP_HATALAR_ADI);
    expect(hatalar.atlanan).toEqual(["rg:20261220-1"]);
    expect(hatalar.disarida).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["6446"] }]); // takipteyse `mevzuat_takip` adıyla söyler
  });

  test("kapısı kapalı kalan değişiklik kanunu bekleme süresi dolunca düşmez, işlenir", async () => {
    await sonGunKoy("2026-12-15");
    await arsiveKoy(kunye("5346"), ESKI);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ ...kanunAdayi("20261211-1", [{ t: "no", no: "5346" }]), durum: "bekliyor" }] });
    const { sonuc } = await gecele("2026-12-16", { "5346": yeni("7599") });
    expect(sonuc.uyarilar).not.toContain("takip_aday_suresi_doldu");
    expect(sonuc.guncellenen).toBe(1);
    expect(await kuyruktakiler()).toEqual([]);
  });
});

describe("K5: torba kanunun değiştirdiği bütün kanunlar yenilenir, yalnız andıkları yenilenmez", () => {
  const TORBA = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
  const degistiren = (no: string, i = 0) => `MADDE ${i + 1}- 10/6/2003 tarihli ve ${no} sayılı Sentetik Kanunun 5 inci maddesinin birinci fıkrasında yer alan “otuz” ibaresi “kırk” şeklinde değiştirilmiştir.`;
  const kunye = (no: string) => bedestenKunyesi({ id: `k${no}`, no, ad: `Sentetik ${no} Kanunu`, rg: "2001-01-01", tertip: "5" });
  const ISLENMIS = "MADDE 1- (1) (Değişik: 10/12/2026-7599/3 md.) Yeni hüküm.";
  const metinAdayi = (id: string, o: Record<string, unknown> = {}) => hazirAday(id, "kanun", TORBA, { kanun_no: "7599", hedefler: [{ t: "metin", kalem: kalem(`${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`, 1, TORBA) }], ...o });
  /** Bir gece; aranan kanun numaralarını döndürür. `kanun`: kaynağın verdiği metin. */
  const gecele = async (n: number, rgMetni: string, kanun = ISLENMIS) => {
    const [rg, metin] = [await htmlBelge(`<p>${rgMetni}</p>`, rgMetni), await htmlBelge(`<p>${kanun}</p>`, kanun)];
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", duyurular)
      .ayarla("resmi_gazete/kalem_getir", belgeYaniti(rg))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no === undefined ? [] : [kunye(g.mevzuat_no)])))
      .ayarla("bedesten/mevzuat_metni", belgeYaniti(metin));
    const sonuc = await calistir(b, { simdi: gece(n), manifestler: AKTIF });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    return arananlar(b);
  };
  beforeEach(async () => {
    const { keys } = await env.KUNYE_KV.list({ prefix: "takip:v1:" });
    await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
    await sonGunKoy("2026-12-20");
  });

  test.each([
    ["10/6/1930 tarihli ve 1700 sayılı Sentetik Kanununun ek 1 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "degisen"],
    ["1700 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 5- Bu Kanun uyarınca …”", "degisen"],
    ["1700 sayılı Kanunun 7 nci maddesinin ikinci fıkrası yürürlükten kaldırılmıştır.", "degisen"],
    ["1700 sayılı Kanunun eki (II) sayılı cetvelin ilgili bölümünden çıkarılmıştır.", "degisen"],
    ["1700 sayılı Kanunun 3 üncü maddesi 1/1/2027 tarihinden itibaren uygulanmak üzere aşağıdaki şekilde değiştirilmiştir.", "degisen"],
    ["1700 sayılı Kanunun bu Kanuna aykırı hükümleri yürürlükten kaldırılmıştır.", "degisen"],
    ["1700 sayılı Olağanüstü Hal Kapsamında Bazı Tedbirler Alınması Hakkında Kanunun 2 nci maddesi değiştirilmiştir.", "degisen"],
    ["1700 sayılı Kanunun 5 inci maddesi ile geçici 2 nci maddesi yürürlükten kaldırılmıştır.", "degisen"],
    ["1700 sayılı Kanunun 5 inci maddesi uyarınca belirlenir. 1700 sayılı Kanunun 8 inci maddesi değiştirilmiştir.", "degisen"],
    ["1700 sayılı Kanunun 13 üncü maddesinin (c) bendi ve 1800 sayılı Sentetik Kanunun 11 inci maddesi yürürlükten kaldırılmıştır.", "degisen"],
    ["1700 sayılı İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanunun 8 inci maddesi değiştirilmiştir.", "degisen"], // uzun ad
    ["1700 sayılı Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri ve Elektronik Para Kuruluşları Hakkında Kanunun 12 nci maddesi değiştirilmiştir.", "degisen"], // adında virgül
    ["1700 sayılı Kanunun 5 inci maddesi uyarınca verilen izinler geçerlidir.", "anilan"],
    ["1700 sayılı Kanuna tabi personel hakkında 1800 sayılı Kanunun 4 üncü maddesi değiştirilmiştir.", "anilan"],
    ["1700 sayılı Kanun kapsamındaki idareler için 1800 sayılı Kanuna aşağıdaki fıkra eklenmiştir.", "anilan"],
    ["1700 sayılı Kanunla eklenen 1800 sayılı Kanunun ek 4 üncü maddesi yürürlükten kaldırılmıştır.", "anilan"],
    ["1800 sayılı Kanunun, 1700 sayılı Kanunun 6 ncı maddesiyle değişik 3 üncü maddesi yürürlükten kaldırılmıştır.", "anilan"],
    ["1700 sayılı Kanun hükümleri uygulanmaz.", "anilan"],
    ["1800 sayılı Kanunun 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 3- 1700 sayılı Kanunun 5 inci maddesi, “ek” ibaresi hariç, değiştirilmiştir.”", "anilan"],
    ["1700 sayılı Kanunda kayıtlı kişiler bildirimde bulunur. 1800 sayılı Kanunun 5 inci maddesi değiştirilmiştir.", "belirsiz"],
    ["1700 sayılı Kanunun 5 inci maddesi", "belirsiz"],
  ])("birim: %s → %s", (metin, sinif) => {
    const s = atiflariAyir(metin);
    expect(Object.entries(s).filter(([, l]) => l.some((a) => (typeof a === "string" ? a : a.no) === "1700")).map(([ad]) => ad)).toEqual([sinif]);
  });

  test("değiştirilen yedi kanunun hepsi gecelere yayılarak yenilenir: önce takipteki, sonra uyum kurallarının dayandığı; yalnız anılan kanun aranmaz, dışarıda kalan olarak yazılır", async () => {
    await env.KUNYE_KV.put("takip:v1:sahip:3333/5", "{}");
    await env.KUNYE_KV.put("takip:v1:sahip:5237/", "{}"); // takipte ama yalnız anılıyor
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [metinAdayi("20261220-1")] });
    const metin = [...["1111", "2222", "3333", "4444", "6698", "5555", "7777"].map(degistiren), "MADDE 8- 5237 sayılı Kanunun 5 inci maddesi uyarınca işlem yapılır.", "MADDE 9- 1111 sayılı Kanuna aşağıdaki madde eklenmiştir.\n“EK MADDE 1- 8888 sayılı Kanunun 2 nci maddesi değiştirilmiştir.”"].join("\n");
    const [bir, iki] = [await gecele(1, metin), await gecele(2, metin)];
    expect([...new Set([...bir, ...iki])]).toEqual(["3333", "6698", "1111", "2222", "4444", "5555", "7777"]);
    expect(bir.length).toBeGreaterThanOrEqual(4); // gecede 10 istek: kalem metni, kanun başına iki
    expect(await kuyruktakiler()).toEqual([]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["5237", "8888"] }]);
    for (const no of ["1111", "7777"]) expect((await sicakBelgeGetir(ab, `tr://kanun/${no}`))?.metin, no).toContain("7599/3 md.");
  });

  test("en çok 40 kanun hedef olur, fazlası dışarıda kalan olarak yazılır; ayırt edilemeyen numara yalnız üçe tamamlar", async () => {
    const nolar = Array.from({ length: 43 }, (_, i) => String(1001 + i));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [metinAdayi("20261220-1")] });
    await gecele(1, nolar.map(degistiren).join("\n"), "MADDE 1- (1) Eski hüküm.");
    const hedefler = (await kuyruktakiler())[0]!.hedefler;
    expect(DEGISTIRILEN_AZAMI).toBe(40);
    expect(hedefler.map((h: Govde) => h.no).sort()).toEqual(nolar.slice(0, 40));
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida[0].nolar).toEqual(nolar.slice(40));

    await temizle();
    await sonGunKoy("2026-12-20");
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [metinAdayi("20261220-1")] });
    const belirsiz = ["2001", "2002", "2003"].map((no) => `${no} sayılı Kanunda kayıtlı kişiler bildirimde bulunur.`).join(" ");
    expect(await gecele(1, `${belirsiz}\n${degistiren("1111")}`)).toEqual(["1111", "2001", "2002"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida[0].nolar).toEqual(["2003"]);
  });

  test("başlıkta sayılan kanunların hepsi değiştirilmiştir: dördüncüsü de yenilenir", async () => {
    await sonGunKoy("2026-12-18");
    const baslik = "1111 Sayılı Kanun, 2222 Sayılı Kanun, 3333 Sayılı Kanun ve 4444 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
    const fihrist = (b: SahteBekci) => b.ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, g.gun === "2026-12-19" ? baslik : "Sentetik Duyuru")]));
    const metin = belgeYaniti(await htmlBelge(`<p>${ISLENMIS}</p>`, ISLENMIS));
    const aranan: string[] = [];
    for (const n of [1, 2]) {
      const b = fihrist(new SahteBekci()).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0"))).ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no === undefined ? [] : [kunye(g.mevzuat_no)]))).ayarla("bedesten/mevzuat_metni", metin);
      await calistir(b, { simdi: gece(n) });
      aranan.push(...arananlar(b).filter((x) => /^\d+$/.test(x)));
    }
    expect([...new Set(aranan)]).toEqual(["1111", "2222", "3333", "4444"]);
    expect((await durumOku(TAKIP_HATALAR_ADI))?.disarida ?? []).toEqual([]);
  });

  test("ilk bakışlar yeniden bakışlardan önce gelir: günü gelmiş büyük torba, sonraki günün kanununu bekletmez", async () => {
    const eski = Array.from({ length: 8 }, (_, i) => ({ t: "no", no: String(1001 + i), yeniden: "2026-12-21" }));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [metinAdayi("20261210-1", { hedefler: [...eski, { t: "no", no: "1100" }] }), hazirAday("20261219-1", "kanun", "Sentetik Taze Kanun", { hedefler: [{ t: "no", no: "2222" }] }), hazirAday("20261219-2", "yonetmelik", "Sentetik Arşivdeki Yönetmeliği")] });
    await arsiveKoy(bedestenKunyesi({ id: "yon", no: "46000", ad: "Sentetik Arşivdeki Yönetmeliği", tur: "KKY", rg: null }));
    expect(await gecele(1, "", "MADDE 1- (1) Eski hüküm.")).toEqual(["1100", "2222", "1001", "1002", "Sentetik Arşivdeki Yönetmeliği", "1003"]); // sonra günü gelenler; son iki istek yönetmeliğindir, artanı kanunlara döner
  });
});

describe("K6: başlığın başındaki yalın numara kanunun kendisinindir, değiştirdiği kanunun adına ve numarasına karışmaz", () => {
  test.each([
    ["7600 İş Kanununda Değişiklik Yapılmasına Dair Kanun", "İş Kanunu"],
    ["7601 Karayolları Trafik Kanununda Değişiklik Yapılmasına Dair Kanun", "Karayolları Trafik Kanunu"],
    ["10001 İŞ KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "İŞ Kanunu"],
    ["7600 5237 Sayılı Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun", "Türk Ceza Kanunu"],
    ["4857 Sayılı İş Kanununda Değişiklik Yapılmasına Dair Kanun", "İş Kanunu"],
    ["2026 Yılı Merkezî Yönetim Bütçe Kanununda Değişiklik Yapılmasına Dair Kanun", "2026 Yılı Merkezî Yönetim Bütçe Kanunu"], // yıl, kanun numarası değildir
    ["7600 2026 Yılı Merkezî Yönetim Bütçe Kanununda Değişiklik Yapılmasına Dair Kanun", "2026 Yılı Merkezî Yönetim Bütçe Kanunu"],
    ["1000 Köy Sentetik Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "1000 Köy Sentetik Yönetmeliği"],
  ])("birim: %s → %s", (baslik, ad) => {
    expect(degisiklikTemeli(baslik)).toBe(ad);
  });

  test("hedefler: değişen kanunun numarası yalnız «N sayılı» yazımından okunur, yalın numara değiştiren kanunundur", async () => {
    await sonGunKoy("2026-12-18");
    const basliklar = ["10001 İş Kanununda Değişiklik Yapılmasına Dair Kanun", "10002 5237 Sayılı Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun"];
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === "2026-12-19" ? basliklar.map((ad, i) => kalem(g.gun, i + 1, ad)) : [kalem(g.gun, 1, "Sentetik Duyuru")]))
      .ayarla("bedesten/mevzuat_turleri", { tamam: false, sebep: "http_503" }); // kuyruk kurulduğu gibi kalır
    await calistir(b, { simdi: gece(1) });
    expect((await kuyruktakiler()).map((a) => [a.kanun_no, a.hedefler])).toEqual([
      ["10001", [{ t: "ad", ad: "İş Kanununda Değişiklik Yapılmasına Dair Kanun", no: "10001" }, { t: "ad", ad: "İş Kanunu", r: "temel", kalem: kalem("2026-12-19", 1, basliklar[0]!) }]],
      ["10002", [{ t: "ad", ad: "5237 Sayılı Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun", no: "10002" }, { t: "ad", ad: "Türk Ceza Kanunu", r: "temel", no: "5237", kalem: kalem("2026-12-19", 2, basliklar[1]!) }]],
    ]);
  });
});

describe("K7: okunamayan gün sonraki günleri bekletmez, atlanmaz da: ayrı listede bekler ve her gece yeniden denenir", () => {
  const sabah = (gun: string): Date => new Date(`${gun}T00:30:00.000Z`);
  const KANUN = "Sentetik Yılbaşı Kanunu";
  const OKUNMAZ: CagriSonucu = { tamam: false, sebep: "ayristirma_kaymasi", ayrinti: "fihrist_kalemi_yok" };
  /** `bozuk`: fihristi okunamayan günler ve yanıtları. */
  const gecele = async (bugun: string, bozuk: Record<string, CagriSonucu>, ek: (b: SahteBekci) => void = () => undefined) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => bozuk[g.gun] ?? fihristYaniti([kalem(g.gun, 1, g.gun === "2027-01-01" ? KANUN : `Sentetik Duyuru ${g.gun}`)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    ek(b);
    const sonuc = await calistir(b, { simdi: sabah(bugun), manifestler: AKTIF });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    return { b, sonuc, gunler: b.cagrilar.flatMap((c) => (c.islem === "fihrist" ? [c.govde.gun as string] : [])) };
  };
  const sonGun = async (): Promise<string> => (await durumOku(TAKIP_SON_GUN_ADI)).gun;
  const hatalar = async (): Promise<Govde> => durumOku(TAKIP_HATALAR_ADI);

  test("1 Ocak okunamıyor, 2–5 Ocak okunuyor: 2–5 Ocak işlenir, 1 Ocak kaç gecedir beklediğiyle listede durur; okununca işlenir ve listeden düşer", async () => {
    await sonGunKoy("2026-12-31");
    const bozuk = { "2027-01-01": OKUNMAZ };
    const ilk = await gecele("2027-01-02", bozuk);
    expect(ilk.sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(await sonGun()).toBe("2027-01-01");
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: "2027-01-01" }]);
    for (const [bugun, dun] of [["2027-01-03", "2027-01-02"], ["2027-01-04", "2027-01-03"], ["2027-01-05", "2027-01-04"], ["2027-01-06", "2027-01-05"]] as const) {
      const { gunler } = await gecele(bugun, bozuk);
      expect(gunler, bugun).toEqual([dun, "2027-01-01"]); // önce yeni gün, sonra bekleyen; gecede bir kez
      expect(await sonGun(), bugun).toBe(dun);
    }
    expect((await rgSatirlari()).map((s) => s.kimlik)).toEqual(["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"].map((g) => `tr://rg/${g}/1`));
    const h = await hatalar();
    expect([h.gunler_okunamadi, h.sayac["gun:2027-01-01"], h.gunler_yok]).toEqual([[{ gun: "2027-01-01" }], { n: 5, gece: "2027-01-06" }, []]);

    const son = await gecele("2027-01-07", {});
    expect(son.gunler).toEqual(["2027-01-06", "2027-01-01"]);
    expect((await rgSatirlari()).map((s) => s.kimlik)).toContain("tr://rg/2027-01-01/1");
    expect(arananlar(son.b)).toEqual([KANUN]); // günün kanunu aynı gece işlenir
    const h2 = await hatalar();
    expect([h2.gunler_okunamadi, h2.sayac["gun:2027-01-01"]]).toEqual([[], undefined]);
    expect(son.sonuc.uyarilar).not.toContain("takip_fihrist_okunamadi");
  });

  test.each(["gunler_okunamadi", "eski_gunler"])("404 veren bekleyen gün beş geceden sonra haftada bir istenir, «yok» diye kapanmaz; sayfa gelince okunur (%s)", async (liste) => {
    const E = "2026-12-24";
    const bekler = async (): Promise<Govde[]> => (liste === "eski_gunler" ? (await durumOku(TAKIP_SON_OZET_ADI)).eski_gunler : (await hatalar()).gunler_okunamadi);
    await sonGunKoy("2026-12-31");
    if (liste === "eski_gunler") await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [{ gun: E, bilinen: [] }] });
    else await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: [{ gun: E }] });
    const istenen: string[] = [];
    let bugun = "2027-01-02";
    for (; bugun <= "2027-01-22"; bugun = gunEkle(bugun, 1)) if ((await gecele(bugun, { [E]: { tamam: false, sebep: "http_404" } })).gunler.includes(E)) istenen.push(bugun);
    expect(istenen).toEqual(["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-13", "2027-01-20"]);
    expect((await bekler()).map((g) => g.gun)).toEqual([E]);
    expect((await hatalar()).gunler_yok).toEqual([]);
    for (; bugun <= "2027-01-28"; bugun = gunEkle(bugun, 1)) await gecele(bugun, {});
    expect(await bekler()).toEqual([]);
    expect((await rgSatirlari()).map((s) => s.kimlik)).toContain(`tr://rg/${E}/1`);
    expect(Object.keys((await hatalar()).sayac).filter((a) => /^(?:gun|yok):/.test(a))).toEqual([]);
  }, 60_000);

  test("bekleyen günün yine okunamaması geceyi durdurmaz: kalem metnine pay kalır; kaynak hatası veren sayfa da sona geçer, ayrı sayılır", async () => {
    await sonGunKoy("2027-01-01");
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "gun:2026-12-30": { n: 4, gece: "2027-01-01" } }, gunler_okunamadi: [{ gun: "2026-12-30" }, { gun: "2026-12-29" }, { gun: "2026-12-28" }] });
    const TORBA = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261231-1", "kanun", TORBA, { hedefler: [{ t: "metin", kalem: kalem("2026-12-31", 1, TORBA) }] })] });
    const metin = belgeYaniti(await htmlBelge("<p>MADDE 1- 5346 sayılı Kanunun 6 ncı maddesi değiştirilmiştir.</p>", "MADDE 1- 5346 sayılı Kanunun 6 ncı maddesi değiştirilmiştir."));
    const bozuk = { "2026-12-30": OKUNMAZ, "2026-12-29": { tamam: false, sebep: "http_404" } as CagriSonucu, "2026-12-28": OKUNMAZ };
    const bir = await gecele("2027-01-03", bozuk, (b) => b.ayarla("resmi_gazete/kalem_getir", metin));
    expect(bir.gunler).toEqual(["2027-01-02", "2026-12-30", "2026-12-29"]); // kalem metnine iki istek ayrılır
    expect(bir.b.sayi("resmi_gazete/kalem_getir")).toBe(1);
    expect(arananlar(bir.b)).toContain("5346");
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: "2026-12-28" }, { gun: "2026-12-30" }, { gun: "2026-12-29" }]); // denenen sona geçer: hepsine sıra gelir
    expect((await hatalar()).sayac["gun:2026-12-30"]).toEqual({ n: 5, gece: "2027-01-03" });
    expect((await hatalar()).gunler_yok).toEqual([]); // bekleyen gün 404 verse de atlanmaz

    const iki = await gecele("2027-01-04", { ...bozuk, "2026-12-28": { tamam: false, sebep: "http_503" } });
    expect(iki.gunler).toEqual(["2027-01-03", "2026-12-28", "2026-12-30"]);
    expect((await hatalar()).gunler_okunamadi.map((g: Govde) => g.gun)).toEqual(["2026-12-29", "2026-12-28", "2026-12-30"]);
    expect([(await hatalar()).sayac["gun:2026-12-28"], (await hatalar()).sayac["kaynak:2026-12-28"]]).toEqual([undefined, { n: 1, gece: "2027-01-04" }]);
  });

  test("liste doluysa gün düşürülmez: imleç o günde bekler", async () => {
    await sonGunKoy("2026-12-31");
    const dolu = Array.from({ length: 100 }, (_, i) => ({ gun: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10) }));
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: dolu });
    const { gunler, sonuc } = await gecele("2027-01-02", { "2027-01-01": OKUNMAZ });
    expect(gunler).toEqual(["2027-01-01"]);
    expect(sonuc.uyarilar).toContain("takip_fihrist_okunamadi");
    expect(await sonGun()).toBe("2026-12-31");
    expect((await hatalar()).gunler_okunamadi).toEqual(dolu);
  });
});

describe("K8: günün üçüncü ve sonraki mükerrer sayıları kaybolmaz, sonraki gecelerde okunur", () => {
  const sabah = (gun: string): Date => new Date(`${gun}T00:30:00.000Z`);
  const GUN = "2026-12-31";
  const KANUN = "Sentetik Yıl Sonu Kanunu";
  /** 31 Aralık'ın beş mükerreri vardır, 4.'sünde bir kanun; `bozuk` sayılar okunamaz. */
  const gecele = async (bugun: string, bozuk: Record<number, CagriSonucu> = {}) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => {
        if (g.mukerrer === undefined) return fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)], g.gun === GUN ? [1, 2, 3, 4, 5].map((n) => `mukerrer_sayi_var:${n}`) : []);
        return bozuk[g.mukerrer] ?? fihristYaniti([kalem(g.gun, 1, g.mukerrer === 4 ? KANUN : `Sentetik Mükerrer Duyuru ${g.mukerrer}`, { mukerrer: g.mukerrer })]);
      })
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(b, { simdi: sabah(bugun) });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    const okunan = b.cagrilar.flatMap((c) => (c.islem === "fihrist" ? [`${c.govde.gun}${c.govde.mukerrer === undefined ? "" : `/M${c.govde.mukerrer}`}`] : []));
    expect(okunan.length).toBeLessThanOrEqual(TAKIP_RG_AZAMI);
    return { b, sonuc, okunan };
  };
  const bekleyenler = async (): Promise<Govde[]> => (await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi;

  test("31 Aralık: ilk gece iki mükerrer okunur ve gün kapanır, kalan üçü sonraki iki gecede okunur; içlerindeki kanun işlenir", async () => {
    await sonGunKoy("2026-12-30");
    const bir = await gecele("2027-01-01");
    expect(bir.okunan).toEqual([GUN, `${GUN}/M1`, `${GUN}/M2`]);
    expect(bir.sonuc.uyarilar).toContain("takip_mukerrer_bekliyor");
    expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_mukerrer_bekliyor).toBe(3);
    expect(await bekleyenler()).toEqual([{ gun: GUN, sayi: 3 }, { gun: GUN, sayi: 4 }, { gun: GUN, sayi: 5 }]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });

    const iki = await gecele("2027-01-02");
    expect(iki.okunan).toEqual(["2027-01-01", `${GUN}/M3`, `${GUN}/M4`]);
    expect(arananlar(iki.b)).toEqual([KANUN]);
    const uc = await gecele("2027-01-03");
    expect(uc.okunan).toEqual(["2027-01-02", `${GUN}/M5`]);
    expect(await bekleyenler()).toEqual([]);
    expect((await rgSatirlari()).map((s) => s.kimlik).filter((k) => k.includes("/M"))).toEqual([1, 2, 3, 4, 5].map((n) => `tr://rg/${GUN}/M${n}/1`));
    expect([...bir.sonuc.uyarilar, ...iki.sonuc.uyarilar, ...uc.sonuc.uyarilar].filter((u) => u.startsWith("takip_mukerrer_atlandi"))).toEqual([]);
  });

  test("bekleyen mükerrer üç gece okunamazsa gün + sayı kalıcı yazılır ve listeden düşer; kaynak hatası o üç geceden sayılmaz", async () => {
    await sonGunKoy("2027-01-01");
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: [{ gun: GUN, sayi: 3 }, { gun: GUN, sayi: 5 }] });
    const OKUNMAZ: CagriSonucu = { tamam: false, sebep: "ayristirma_kaymasi" };
    const kaynak = await gecele("2027-01-03", { 3: { tamam: false, sebep: "http_503" } });
    expect(kaynak.okunan).toEqual(["2027-01-02", `${GUN}/M3`, `${GUN}/M5`]); // düşen sayı ötekini bekletmez
    expect(await bekleyenler()).toEqual([{ gun: GUN, sayi: 3 }]);
    const g1 = await gecele("2027-01-04", { 3: OKUNMAZ });
    expect(g1.okunan).toEqual(["2027-01-03", `${GUN}/M3`]);
    expect(g1.sonuc.uyarilar).toContain(`takip_mukerrer_okunamadi:${GUN}/M3`);
    expect(await bekleyenler()).toEqual([{ gun: GUN, sayi: 3 }]);
    await gecele("2027-01-05", { 3: { tamam: false, sebep: "http_404" } });
    const g3 = await gecele("2027-01-06", { 3: OKUNMAZ });
    expect(g3.sonuc.uyarilar).toContain(`takip_mukerrer_atlandi:${GUN}/M3`);
    const h = await durumOku(TAKIP_HATALAR_ADI);
    expect([h.gunler_okunamadi, h.mukerrer_yok, h.sayac]).toEqual([[], [{ gun: GUN, sayi: 3 }], {}]);
  });

  test("liste doluysa mükerrerler düşürülmez: gün kapanmaz", async () => {
    await sonGunKoy("2026-12-30");
    const dolu = Array.from({ length: 98 }, (_, i) => ({ gun: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10) }));
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: dolu });
    await gecele("2027-01-01");
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2026-12-30" });
    expect((await bekleyenler()).filter((b) => b.sayi !== undefined)).toEqual([]);
  });
});

test("takip:hatalar geriye uyumludur: canlıdaki eski kayıt (yeni listeler yok) olduğu gibi taşınır, tanınmayan öğe atılır", async () => {
  await sonGunKoy("2026-12-19");
  const eski = {
    sayac: { "rg:20261210-1": { n: 2, gece: "2026-12-19" } },
    atlanan: ["rg:20261201-1"],
    bulunamayan: [{ id: "rg:20261202-3", gun: "2026-12-02" }],
    kesilen: ["rg:20261203-9"],
    gunler_yok: ["2026-12-05"],
    mukerrer_yok: [{ gun: "2026-12-06", sayi: 2 }],
    disarida: [{ id: "rg:20261210-1", gun: "2026-12-10", nolar: ["6446", "5346"] }],
  };
  const bozuk = { ...eski, sayac: { ...eski.sayac, x: { n: -1, gece: "2026-12-19" }, y: null }, atlanan: [...eski.atlanan, 5], bulunamayan: [...eski.bulunamayan, { id: 1 }, null], gunler_yok: [...eski.gunler_yok, "2026-02-30"], mukerrer_yok: [...eski.mukerrer_yok, { gun: "2026-12-06", sayi: 0 }], disarida: [...eski.disarida, { id: "rg:1", gun: "2026-12-10" }], islenmeyen: [{ id: "rg:1" }], bakilamayan: [{ id: "rg:1", gun: "2026-12-10", no: "5346", g: "kanun" }], metin_bekler: [{ kimlik: "rg:1" }], gunler_okunamadi: [{ gun: "dün" }] };
  await durumYaz(TAKIP_HATALAR_ADI, bozuk);
  const b = new SahteBekci().ayarla("resmi_gazete/fihrist", { tamam: false, sebep: "ayristirma_kaymasi" }).ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")));
  const sonuc = await calistir(b, { simdi: gece(1) });
  expect(sonuc.uyarilar).not.toContain("takip_durum_bozuk");
  expect(await durumOku(TAKIP_HATALAR_ADI)).toEqual({ ...eski, sayac: { ...eski.sayac, "gun:2026-12-20": { n: 1, gece: "2026-12-21" } }, gunler_okunamadi: [{ gun: "2026-12-20" }], islenmeyen: [], anlasilamayan: [], bakilamayan: [], metin_bekler: [], metin_birakilan: [] });
});

describe("K5 ek (gerçek on iki kanunla ölçüldü): adın içindeki ayraç ve kararnameyi kabul eden kanun", () => {
  test.each([
    ["4/1/1961 tarihli ve 209 sayılı Sağlık Bakanlığına Bağlı Sağlık Kurumları ile Esenlendirme (Rehabilitasyon) Tesislerine Verilecek Döner Sermaye Hakkında Kanunun 5 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.", "kanun", "209"],
    ["5/4/2023 tarihli ve 7452 sayılı Olağanüstü Hal Kapsamında Yerleşme ve Yapılaşmaya İlişkin Cumhurbaşkanlığı Kararnamesinin Kabul Edilmesine Dair Kanuna aşağıdaki geçici madde eklenmiştir.", "kanun", "7452"],
    ["1/2/2018 tarihli ve 7082 sayılı Olağanüstü Hal Kapsamında Bazı Tedbirler Alınması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanunun 12 nci maddesi değiştirilmiştir.", "kanun", "7082"],
    ["375 sayılı Kanun Hükmünde Kararnamenin ek 1 inci maddesi değiştirilmiştir.", "khk", "375"],
    ["10 sayılı Kanun ile 1234 sayılı Bazı Konularda Cumhurbaşkanlığı Kararnamesinin 3 üncü maddesi değiştirilmiştir.", "cbk", "1234"],
  ])("%s", (metin, grup, no) => {
    expect(atiflariAyir(metin).degisen).toEqual([{ no, grup }]);
  });
});

// =============================================================================================================
// Düzeltme turu 1 (bağımsız inceleme): başlığın eksik söylediği kanunlar, sessiz kapanış, bekleten sayfa
// =============================================================================================================

/** Düzeltme turu 1'in gecesi: `basliklar` 20 Aralık'ın kalemleridir, `rgMetni` kalemlerin metni, `kanunlar` kaynakta bulunan numaralar, `adlar` kaynakta bulunan adlar. */
const duzeltmeGecesi = async (n: number, o: { basliklar?: string[]; rgMetni?: string | CagriSonucu; kanunlar?: readonly string[]; adlar?: MevzuatKunye[]; kanun?: string; ek?: (b: SahteBekci) => void }) => {
  const [rg, kanun] = [o.rgMetni ?? "MADDE 1- Numarasız.", o.kanun ?? "MADDE 1- (1) (Değişik: 10/12/2026-7603/3 md.) Yeni hüküm."];
  const metin = typeof rg === "string" ? belgeYaniti(await htmlBelge(`<p>${rg}</p>`, rg)) : rg;
  const b = new SahteBekci()
    .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti(g.gun === "2026-12-20" && o.basliklar !== undefined ? o.basliklar.map((ad, i) => kalem(g.gun, i + 1, ad)) : [kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)]))
    .ayarla("resmi_gazete/kalem_getir", metin)
    .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu(`T${n}`)))
    .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(...(g.mevzuat_no !== undefined ? ((o.kanunlar ?? []).includes(g.mevzuat_no) ? [bedestenKunyesi({ id: `k${g.mevzuat_no}`, no: g.mevzuat_no, ad: `Sentetik ${g.mevzuat_no} Kanunu`, tur: g.turler[0], rg: "2001-01-01" })] : []) : (o.adlar ?? []).filter((k) => baslikAnahtari(k.ad) === baslikAnahtari(g.phrase)))))
    .ayarla("bedesten/mevzuat_metni", belgeYaniti(await htmlBelge(`<p>${kanun}</p>`, kanun)));
  o.ek?.(b);
  const sonuc = await calistir(b, { simdi: gece(n), manifestler: AKTIF });
  expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
  expect(b.cagrilar.filter((c) => c.kaynak === "resmi_gazete").length).toBeLessThanOrEqual(TAKIP_RG_AZAMI);
  return { b, sonuc, aranan: arananlar(b), nolar: arananlar(b).filter((x) => /^\d+$/.test(x)) };
};
const bulunamayanlar = async (): Promise<string[]> => (((await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? []) as { id: string }[]).map((x) => x.id);

describe("I-2: başlık değiştirilen kanunların hepsini söylemiyorsa kalem metni okunur", () => {
  /** Süre çizelgesindeki gerçek kanun adlarından değiştiren kanunlar. */
  const GERCEK = (() => {
    const adlar = new Set<string>();
    const gez = (x: unknown): void => {
      if (typeof x === "string") {
        if (/Değişiklik/u.test(x) && /Kanun$/u.test(x)) adlar.add(x);
      } else if (x !== null && typeof x === "object") Object.values(x).forEach(gez);
    };
    gez(surelerJson);
    return [...adlar];
  })();
  beforeEach(async () => {
    const { keys } = await env.KUNYE_KV.list({ prefix: "takip:v1:" });
    await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
    await sonGunKoy("2026-12-19");
  });

  test("süre çizelgesindeki 19 gerçek kanun adının hepsi değiştiren kanun sayılır ve metni okunacak hedef üretir", async () => {
    expect(GERCEK).toHaveLength(19);
    await duzeltmeGecesi(1, { basliklar: GERCEK.map((ad, i) => `${7601 + i} ${ad}`), ek: (b) => b.ayarla("bedesten/mevzuat_turleri", { tamam: false, sebep: "http_503" }) }); // kuyruk kurulduğu gibi kalır
    const adaylar = await kuyruktakiler();
    expect(adaylar.map((a) => a.kanun_no).sort()).toEqual(GERCEK.map((_, i) => String(7601 + i)));
    for (const a of adaylar) expect(a.hedefler.map((h: Govde) => h.t), a.hedefler[0].ad).toContain("metin");
    const vergi = adaylar.find((a) => a.hedefler[0].ad.startsWith("213 Sayılı"))!;
    expect(vergi.hedefler.flatMap((h: Govde) => (h.t === "no" ? [h.no] : [])).sort()).toEqual(["193", "213", "3065", "5422", "6183"]); // başlıkta sayılanlar da hedeftir
  });

  test.each([
    ["Sentetik Vergi Kanununda Değişiklik Yapılması Hakkında Kanun", "Sentetik Vergi Kanunu"],
    ["Sentetik Vergi Kanununda Değişiklik Yapılmasına İlişkin Kanun", "Sentetik Vergi Kanunu"],
    ["Sentetik Vergi Kanununda Değişiklikler Yapılması Hakkında Kanun", "Sentetik Vergi Kanunu"],
    ["Fikir ve Sentetik Eserler Kanununda Değişiklik Yapılması Hakkında Kanun", "Fikir ve Sentetik Eserler Kanunu"],
    ["Sentetik Hizmetler Kanunu ve Sentetik Sağlık Kanununda Değişiklik Yapılmasına Dair Kanun", null],
    ["Sentetik Vergi Kanunu, Sentetik Harçlar Kanununda Değişiklik Yapılmasına Dair Kanun", null],
  ])("birim: %s → %s", (baslik, ad) => {
    expect(degisiklikMi(baslik)).toBe(true);
    expect(degisiklikTemeli(baslik)).toBe(ad);
  });

  test("başlık bir kararnameyi sayıyor, kanunları «bazı» diye geçiyor: kararname de metindeki kanunlar da yenilenir, aynı numara iki kez hedef olmaz", async () => {
    const rgMetni = ["MADDE 1- 375 sayılı Kanun Hükmünde Kararnamenin ek 1 inci maddesi değiştirilmiştir.", ...["4101", "4102", "4103"].map((no, i) => `MADDE ${i + 2}- ${no} sayılı Kanunun 5 inci maddesi değiştirilmiştir.`)].join("\n");
    const o = { basliklar: ["7603 Vergi Kanunları ile Bazı Kanunlarda ve 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun"], rgMetni, kanunlar: ["375", "4101", "4102", "4103"] };
    const [bir, iki] = [await duzeltmeGecesi(1, o), await duzeltmeGecesi(2, o)];
    expect([...bir.nolar, ...iki.nolar].sort()).toEqual(["375", "4101", "4102", "4103"]);
    expect(bir.b.sayi("resmi_gazete/kalem_getir")).toBe(1);
    expect((await durumOku(TAKIP_HATALAR_ADI))?.disarida ?? []).toEqual([]);
    expect(await kuyruktakiler()).toEqual([expect.objectContaining({ hedefler: [{ t: "ad", ad: expect.stringContaining("Vergi Kanunları"), no: "7603" }] })]); // yalnız kendi metni bekleniyor
  });

  test("kalem metnine o gece pay kalmadıysa başlığın söylediği hedefler beklemez", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-15" });
    const o = { basliklar: ["7603 Bazı Kanunlarda ve 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun"], rgMetni: "MADDE 1- 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir.", kanunlar: ["375", "4101"] };
    const bir = await duzeltmeGecesi(1, o); // 16–20 Aralık: beş fihrist
    expect([bir.b.sayi("resmi_gazete/kalem_getir"), bir.nolar]).toEqual([0, ["375"]]);
    expect((await duzeltmeGecesi(2, o)).nolar).toEqual(["4101"]);
  });

  test("adında «değişiklik» geçen her kanunun metni okunur; yalnız gerçekten değiştirdikleri hedef olur", async () => {
    const o = { basliklar: ["7610 Sentetik İklim Değişikliği Kanunu"], rgMetni: "MADDE 1- 5237 sayılı Kanunun 5 inci maddesi uyarınca işlem yapılır. 6001 sayılı Kanunda kayıtlı kişiler bildirimde bulunur.\nMADDE 18- 2872 sayılı Kanunun 3 üncü maddesi değiştirilmiştir.", kanunlar: ["2872", "5237", "6001"] };
    expect((await duzeltmeGecesi(1, o)).nolar).toEqual(["2872"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["6001"] }]); // değiştirdiği anlaşılmayan kayda geçer, yalnız anılan geçmez
  });

  test("metninden değiştirdiği kanun çıkmayan kanun kayıtsız kapanmaz: kendisi arşive girmediyse yazılır, girdiyse yazılmaz", async () => {
    const o = { basliklar: ["7610 Sentetik İklim Değişikliği Kanunu"] };
    for (const n of [1, 2, 3]) await duzeltmeGecesi(n, o);
    expect(await bulunamayanlar()).toEqual(["rg:20261220-1"]);
    expect((await kuyruktakiler()).map((a) => a.hedefler)).toEqual([[{ t: "ad", ad: "Sentetik İklim Değişikliği Kanunu", no: "7610", yeniden: "2026-12-30" }]]); // yalnız kendisi, haftada bir

    await temizle();
    await sonGunKoy("2026-12-19");
    await duzeltmeGecesi(1, { ...o, adlar: [bedestenKunyesi({ id: "k7610", no: "7610", ad: "Sentetik İklim Değişikliği Kanunu" })] });
    expect([await bulunamayanlar(), await kuyruktakiler()]).toEqual([[], []]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/7610")).not.toBeNull();
  });
});

describe("I-3: değiştirilen kanun adından anlaşılmıyorsa numarası kalem metninden okunur; o da yoksa kayda geçer", () => {
  const BASLIK = "7620 Sentetik İş Kanununda Değişiklik Yapılmasına Dair Kanun";
  const IS = [bedestenKunyesi({ id: "k4857", no: "4857", ad: "Sentetik İş Kanunu", rg: "2003-06-10" }), bedestenKunyesi({ id: "k1475", no: "1475", ad: "Sentetik İş Kanunu", rg: "1971-09-01" })];
  const METIN = "MADDE 1- 22/5/2003 tarihli ve 4857 sayılı Sentetik İş Kanununun 5 inci maddesi değiştirilmiştir.";
  const ISLENMIS = "MADDE 1- (1) (Değişik: 10/12/2026-7620/1 md.) Yeni hüküm.";
  const ID = "rg:20261220-1";
  beforeEach(() => sonGunKoy("2026-12-19"));

  test("aynı adlı iki kanun: hangisinin değiştiğini metin söyler, yalnız o yenilenir", async () => {
    for (const k of IS) await arsiveKoy(k);
    const { nolar, sonuc } = await duzeltmeGecesi(1, { basliklar: [BASLIK], adlar: IS, rgMetni: METIN, kanunlar: ["4857", "1475"], kanun: ISLENMIS });
    expect(nolar).toEqual(["4857"]);
    expect(sonuc.uyarilar).toContain("takip_belge_belirsiz");
    expect([(await sicakBelgeGetir(ab, "tr://kanun/4857"))?.metin, (await sicakBelgeGetir(ab, "tr://kanun/1475"))?.metin]).toEqual([expect.stringContaining("7620/1 md."), "ESKI METIN"]);
    expect(await bulunamayanlar()).toEqual([]);
  });

  test("metin de numara söylemiyorsa kalem `bulunamayan`a yazılır; aynı gece aynı ada bakan ikinci kalem de kayıtsız kapanmaz", async () => {
    await duzeltmeGecesi(1, { basliklar: [BASLIK, BASLIK.replace("7620", "7621")], adlar: IS });
    expect((await bulunamayanlar()).sort()).toEqual([ID, "rg:20261220-2"]);
  });

  test("eski kuyruk kaydı kalemi taşımaz: belirsiz ad doğrudan yazılır", async () => {
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261218-1", "kanun", BASLIK, { hedefler: [{ t: "ad", ad: "Sentetik İş Kanunu", r: "temel" }] })] });
    const { b } = await duzeltmeGecesi(1, { adlar: IS, rgMetni: METIN });
    expect([await bulunamayanlar(), await kuyruktakiler(), b.sayi("resmi_gazete/kalem_getir")]).toEqual([["rg:20261218-1"], [], 0]);
  });

  test("adı tutan tek kanun arşivde yoksa numarası metinden doğrulanır ve eklenir", async () => {
    const { nolar } = await duzeltmeGecesi(1, { basliklar: [BASLIK], adlar: [IS[0]!], rgMetni: METIN, kanunlar: ["4857"], kanun: ISLENMIS });
    expect(nolar).toEqual(["4857"]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/4857"))?.metin).toContain("7620/1 md.");
  });

  test("adla hiç bulunamayan kanun, denemeler bitince metindeki numarayla aranır", async () => {
    const o = { basliklar: [BASLIK], rgMetni: METIN, kanunlar: ["4857"], kanun: ISLENMIS };
    const geceler = [];
    for (const n of [1, 2, 3, 4]) geceler.push((await duzeltmeGecesi(n, o)).nolar);
    expect(geceler).toEqual([[], [], [], ["4857"]]);
    expect([await bulunamayanlar(), (await kuyruktakiler()).map((a) => a.hedefler)]).toEqual([[], [[expect.objectContaining({ no: "7620", yeniden: "2026-12-30" })]]]); // yalnız kendisi, haftada bir
  });

  test("kanunun kendisi belirsizse ya da serisi okunamıyorsa kayda geçer", async () => {
    const AD = "Sentetik Yeni Kanun";
    await duzeltmeGecesi(1, { basliklar: [`7620 ${AD}`], adlar: ["a", "b"].map((id) => bedestenKunyesi({ id, no: "7620", ad: AD })) });
    expect(await bulunamayanlar()).toEqual([ID]);
    await temizle();
    await sonGunKoy("2026-12-19");
    await duzeltmeGecesi(1, { basliklar: [`7620 ${AD}`], adlar: [bedestenKunyesi({ id: "a", no: "7620", ad: AD, tertip: null })] });
    expect(await bulunamayanlar()).toEqual([ID]);
    await temizle();
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261218-1", "kanun", BASLIK, { hedefler: [{ t: "no", no: "4857" }] })] });
    await duzeltmeGecesi(1, { ek: (b) => b.ayarla("bedesten/mevzuat_ara", araYaniti(bedestenKunyesi({ id: "k4857", no: "4857", ad: "Sentetik İş Kanunu", tertip: null }))) });
    expect(await bulunamayanlar()).toEqual(["rg:20261218-1"]);
  });
});

describe("I-4: kaynak hatası veren tek Resmî Gazete sayfası öbürlerini bekletmez, ayrı gecelerde sayılır, hiç silinmez", () => {
  const YIL_SONU = "2026-12-31";
  const TORBA = "Sentetik Vergi Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
  const DUSER: CagriSonucu = { tamam: false, sebep: "http_500" };
  const metni = async (no: string) => belgeYaniti(await htmlBelge(`<p>MADDE 1- ${no} sayılı Kanunun 5 inci maddesi değiştirilmiştir.</p>`, `MADDE 1- ${no} sayılı Kanunun 5 inci maddesi değiştirilmiştir.`));
  const torba = (id: string, o: Record<string, unknown> = {}) => hazirAday(id, "kanun", TORBA, { kanun_no: "7599", hedefler: [{ t: "metin", kalem: kalem(`${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`, Number(id.slice(9)), TORBA) }], ...o });
  /** 2027 Ocak'ının `n`. sabahı; `sayfa`: «gün» ya da «gün/M<n>» → yanıtı, `metin`: kalem adresi → yanıtı. */
  const gecele = async (n: number, sayfa: Record<string, CagriSonucu>, metin: (url: string) => CagriSonucu = () => DUSER, o: { sayilar?: number[]; baslik?: string } = {}) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => sayfa[g.mukerrer === undefined ? g.gun : `${g.gun}/M${g.mukerrer}`] ?? fihristYaniti([kalem(g.gun, 1, o.baslik ?? `Sentetik Duyuru ${g.gun}`, { mukerrer: g.mukerrer ?? null })], g.mukerrer === undefined ? (o.sayilar ?? []).map((s) => `mukerrer_sayi_var:${s}`) : []))
      .ayarla("resmi_gazete/kalem_getir", (g) => metin(g.url))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(b, { simdi: new Date(Date.UTC(2027, 0, n, 0, 30)), manifestler: AKTIF });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    const okunan = b.cagrilar.flatMap((c) => (c.islem === "fihrist" ? [`${c.govde.gun}${c.govde.mukerrer === undefined ? "" : `/M${c.govde.mukerrer}`}`] : []));
    expect(okunan.length + b.sayi("resmi_gazete/kalem_getir")).toBeLessThanOrEqual(TAKIP_RG_AZAMI);
    return { b, sonuc, okunan };
  };
  const hatalar = async (): Promise<Govde> => durumOku(TAKIP_HATALAR_ADI);
  const bekleyen = (...sayilar: number[]) => sayilar.map((sayi) => ({ gun: YIL_SONU, sayi }));
  const M = (sayi: number) => `${YIL_SONU}/M${sayi}`;
  beforeEach(() => sonGunKoy("2027-01-01"));

  test("üçüncü mükerrer her gece 500 verir: öbürleri ve torba kanunun metni okunur; beş ayrı geceden sonra haftada bir denenir, listeden silinmez; okununca sayaç da gider", async () => {
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: bekleyen(3, 4, 5, 6) });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [torba("20261230-1")] });
    const metin = await metni("5346");
    const bir = await gecele(3, { [M(3)]: DUSER }, () => metin);
    expect(bir.okunan).toEqual(["2027-01-02", M(3), M(4)]);
    expect(arananlar(bir.b)).toContain("5346");
    expect(bir.sonuc.uyarilar).toContain("takip_istek_hatasi:http_500");
    expect((await hatalar()).gunler_okunamadi).toEqual(bekleyen(5, 6, 3));
    expect((await hatalar()).sayac[`kaynak:${M(3)}`]).toEqual({ n: 1, gece: "2027-01-03" });

    const denenen: number[] = [];
    for (let n = 4; n <= 28; n++) if ((await gecele(n, { [M(3)]: DUSER })).okunan.includes(M(3))) denenen.push(n);
    expect(denenen).toEqual([5, 6, 7, 8, 15, 22]); // 4 Ocak'ta sıra M5 ve M6'daydı; beşinci düşüşten (8 Ocak) sonra haftada bir
    expect((await hatalar()).gunler_okunamadi).toEqual(bekleyen(3));
    expect((await gecele(29, {})).okunan).toContain(M(3));
    expect([(await hatalar()).gunler_okunamadi, (await hatalar()).sayac]).toEqual([[], {}]);
  });

  test("Resmî Gazete o gece hiç yanıt vermediyse durulur: bekleyen sayfalar sayılmaz, sıra değişmez; yalnız imlecin günü sayılır", async () => {
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: bekleyen(3, 4) });
    const { okunan } = await gecele(3, { "2027-01-02": DUSER });
    expect(okunan).toEqual(["2027-01-02"]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2027-01-01" });
    expect(await hatalar()).toMatchObject({ gunler_okunamadi: bekleyen(3, 4), sayac: { "kaynak:2027-01-02": { n: 1, gece: "2027-01-03" } } });
    expect(Object.keys((await hatalar()).sayac)).toHaveLength(1);
    // imleç dünde: gecenin ilk isteği bekleyen sayfanındır
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: bekleyen(3, 4) });
    await sonGunKoy("2027-01-02");
    expect((await gecele(3, { [M(3)]: DUSER })).okunan).toEqual([M(3)]);
    expect(await hatalar()).toEqual({ gunler_okunamadi: bekleyen(3, 4) });
  });

  test.each([
    ["site engeli (403)", { tamam: false, sebep: "http_403" } as CagriSonucu, [M(3)], bekleyen(4, 5, 3)],
    ["hız sınırı", { tamam: false, sebep: "hiz_siniri" } as CagriSonucu, [M(3)], bekleyen(4, 5, 3)],
    ["aynı gece ikinci sayfa da düşer", DUSER, [M(3), M(4)], bekleyen(5, 3, 4)],
  ])("%s: o gece Resmî Gazete'ye başka istek gitmez, düşen sona geçer ve sayılır", async (_ad, yanit, denenen, kalan) => {
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: bekleyen(3, 4, 5) });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [torba("20261230-1")] });
    const { okunan, b } = await gecele(3, { [M(3)]: yanit, [M(4)]: DUSER });
    expect([okunan, b.sayi("resmi_gazete/kalem_getir")]).toEqual([["2027-01-02", ...denenen], 0]);
    expect((await hatalar()).gunler_okunamadi).toEqual(kalan);
    expect(Object.keys((await hatalar()).sayac)).toEqual(denenen.map((m) => `kaynak:${m}`));
  });

  test("yeni günün mükerreri kaynak hatasıyla düşerse gün kapanır, sayı bekleyen listesine geçer; o gece ikinci kez istenmez", async () => {
    const { okunan } = await gecele(3, { "2027-01-02/M1": DUSER }, undefined, { sayilar: [1, 2] });
    expect(okunan).toEqual(["2027-01-02", "2027-01-02/M1", "2027-01-02/M2"]);
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2027-01-02" });
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: "2027-01-02", sayi: 1 }]);
    await sonGunKoy("2027-01-01");
    await durumYaz(TAKIP_HATALAR_ADI, {});
    expect((await gecele(3, { "2027-01-02/M1": DUSER }, undefined, { sayilar: [1] })).okunan).toEqual(["2027-01-02", "2027-01-02/M1"]); // pay kalsa da o gece ikinci kez istenmez
    await sonGunKoy("2027-01-01");
    await durumYaz(TAKIP_HATALAR_ADI, {});
    await gecele(3, { "2027-01-02/M1": { tamam: false, sebep: "http_403" } }, undefined, { sayilar: [1, 2] }); // site durdurdu: ikinci mükerrer de bekler
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: "2027-01-02", sayi: 1 }, { gun: "2027-01-02", sayi: 2 }]);
    expect(Object.keys((await hatalar()).sayac)).toEqual(["kaynak:2027-01-02/M1"]);
  });

  test("bir torba kanunun metni düşerse öbürünün metni ve başlığın söylediği hedefler beklemez; metin haftalarca düşse de bırakılmaz", async () => {
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [torba("20261230-1", { hedefler: [...torba("20261230-1").hedefler, { t: "no", no: "375", g: "khk" }] }), torba("20261231-2")] });
    const [m, calisan] = [await metni("5346"), await metni("6100")];
    const yanit = (url: string) => (url.includes("20261230") ? DUSER : m);
    const bir = await gecele(3, {}, yanit);
    expect(arananlar(bir.b)).toEqual(["375", "5346"]);
    expect(bir.b.sayi("bedesten/mevzuat_ara")).toBe(2);
    expect((await hatalar()).sayac["kaynak:rg:20261230-1"]).toEqual({ n: 1, gece: "2027-01-03" });

    const denenen: number[] = [];
    for (let n = 4; n <= 27; n++) if ((await gecele(n, {}, yanit)).b.sayi("resmi_gazete/kalem_getir") > 0) denenen.push(n);
    expect(denenen).toEqual([4, 5, 6, 7, 14, 21]);
    expect((await kuyruktakiler()).map((a) => [a.id, a.hedefler.map((h: Govde) => h.t)])).toEqual([["rg:20261230-1", ["metin"]]]);
    expect((await hatalar()).atlanan).toEqual([]);
    expect(arananlar((await gecele(28, {}, () => calisan)).b)).toEqual(["6100"]);
    expect((await hatalar()).sayac["kaynak:rg:20261230-1"]).toBeUndefined();
  });

  test("metni düşen torba, metni okunabilecek olanlardan sonra gelir", async () => {
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "kaynak:rg:20261228-1": { n: 1, gece: "2027-01-02" }, "kaynak:rg:20261229-1": { n: 2, gece: "2027-01-02" } } });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: ["20261228-1", "20261229-1", "20261230-1"].map((id) => torba(id)) });
    const { b } = await gecele(3, {});
    expect(b.cagrilar.flatMap((c) => (c.islem === "kalem_getir" ? [/(\d{8})-1\.htm/.exec(c.govde.url)![1]] : []))).toEqual(["20261230", "20261228"]); // iki sayfa düştü: o gece başkası istenmez
  });

  test("günün kanun metinleri de birbirini beklemez: ilki düşerse ikincisi arşive okunur", async () => {
    const metin = await metni("5346");
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([1, 2].map((n) => kalem(g.gun, n, `Sentetik ${n}. Kanun`))))
      .ayarla("resmi_gazete/kalem_getir", (g) => (String(g.url).endsWith("-1.htm") ? DUSER : metin));
    await calistir(b, { simdi: new Date("2027-01-03T00:30:00.000Z"), manifestler: AKTIF });
    expect(b.sayi("resmi_gazete/kalem_getir")).toBe(2);
    expect(kuyruk.gonderilen).toHaveLength(1);
  });
});

test("M-1: başka kanunu değiştirmeyen yeni kanun, tür sayısı günlerce değişmese de düşmez; kaynağa girince arşive alınır", async () => {
  await sonGunKoy("2026-12-31");
  const AD = "Sentetik Yılbaşı Kanunu";
  const kanun = bedestenKunyesi({ id: "k7650", no: "7650", ad: AD, rg: "2027-01-01" });
  const metin = belgeYaniti(await htmlBelge("<p>MADDE 1- (1) Yeni kanun.</p>", "MADDE 1- (1) Yeni kanun."));
  const aranan: number[] = [];
  for (let n = 2; n <= 7; n++) {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => fihristYaniti([kalem(g.gun, 1, g.gun === "2027-01-01" ? `7650 ${AD}` : `Sentetik Duyuru ${g.gun}`)]))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti(...(n >= 7 ? [kanun] : []))) // kaynak kanunu 7 Ocak'ta aldı
      .ayarla("bedesten/mevzuat_metni", metin);
    const sonuc = await calistir(b, { simdi: new Date(Date.UTC(2027, 0, n, 0, 30)) });
    expect(sonuc.uyarilar).not.toContain("takip_aday_suresi_doldu");
    if (arananlar(b).includes(AD)) aranan.push(n);
  }
  expect(aranan).toEqual([6, 7]); // dört gün tür kapısını bekler, sonra kendisi aranır
  expect(await sicakBelgeGetir(ab, "tr://kanun/7650")).not.toBeNull();
  expect([await kuyruktakiler(), await bulunamayanlar()]).toEqual([[], []]);
});

describe("M-2: kendi maddesi aynı tümcede değiştirilen kanun «yalnız anılan» sayılmaz", () => {
  test.each([
    ['1700 sayılı Kanunun 5 inci maddesinde yer alan "bu madde kapsamında" ibaresi "bu Kanun kapsamında" şeklinde değiştirilmiştir.', "degisen"], // düz tırnak
    ['1700 sayılı Kanunun 5 inci maddesinin "Bu maddeye göre verilen izinler" ile başlayan fıkrası yürürlükten kaldırılmıştır.', "degisen"],
    ['1700 sayılı "Sentetik Öğretim Kanunu"nun 10 uncu maddesi değiştirilmiştir.', "degisen"],
    ['Aynı maddenin "otuz ibaresi kırk olarak uygulanır; 1700 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.', "degisen"], // kapanmayan tırnak satırın kalanını saklamaz
    ["1700 sayılı Kanunun 5 inci maddesinin birinci fıkrasının (b) alt bendinde belirtilen tutar aşağıdaki şekilde değiştirilmiştir.", "degisen"],
    ["1700 sayılı Kanuna ekli (8) sayılı tarifede öngörülen harçlar yürürlükten kaldırılmıştır.", "degisen"],
    ["1700 sayılı Kanunun 5 inci maddesi uyarınca verilen süreye ilişkin fıkra yürürlükten kaldırılmıştır.", "belirsiz"], // kanunun kendi fıkrası mı, başka belge mi
    ["1700 sayılı Kanunun 5 inci maddesinde belirtilen süre üç aydır. Aynı Kanunun eki cetvel değiştirilmiştir.", "anilan"], // fiil başka tümcede
    ["1700 sayılı Kanunda belirtilen kurumlar listeden çıkarılmıştır.", "anilan"], // maddesi anılmıyor
    ["1700 sayılı Kanunun 5 inci maddesinde belirtilen idareler için 1800 sayılı Kanunun 4 üncü maddesi değiştirilmiştir.", "anilan"], // değişen öbürü
    ["1700 sayılı Kanunun 6 ncı maddesiyle eklenen kadrolar anılan bölümden çıkarılmıştır.", "anilan"], // başka kanuna ekleyen
    ["1700 sayılı Kanunun 55 inci maddesindeki muafiyetin vergi için uygulanmayacağına dair hüküm 1800 sayılı Kanunun 18 inci maddesi ile yürürlükten kaldırılmıştır.", "anilan"],
    ['1800 sayılı Kanunun 3 üncü maddesine "1700 sayılı Kanunun 5 inci maddesi uyarınca verilen" ibaresi eklenmiştir.', "anilan"],
  ])("%s → %s", (metin, sinif) => {
    const s = atiflariAyir(metin);
    expect(Object.entries(s).filter(([, l]) => l.some((a) => (typeof a === "string" ? a : a.no) === "1700")).map(([ad]) => ad)).toEqual([sinif]);
  });
});

describe("M-4: kaynağın işlemediği büyük torba, arşivdeki yönetmelik ve tebliği aç bırakmaz", () => {
  const ESKI = "MADDE 1- (1) Eski hüküm.";
  const nolar = Array.from({ length: 12 }, (_, i) => String(1001 + i));
  const torba = () => hazirAday("20261210-1", "kanun", "Sentetik Torba Kanun", { kanun_no: "7603", hedefler: nolar.map((no) => ({ t: "no", no, yeniden: "2026-12-21" })) });
  const yonetmelikler = async (n: number) => {
    const adlar = Array.from({ length: n }, (_, i) => `Sentetik ${i + 1}. Merkez Yönetmeliği`);
    const kunyeler = adlar.map((ad, i) => bedestenKunyesi({ id: `y${i}`, no: `4${i}000`, ad, tur: "UY", rg: "2026-12-19" }));
    for (const k of kunyeler) await arsiveKoy(k);
    const govMetni = new Map(await Promise.all(kunyeler.map(async (k) => [k.mevzuat_no, belgeYaniti(await htmlBelge(`<p>${k.ad}</p>`, `${k.ad}\nMADDE 1- (1) Yeni hüküm.`))] as const)));
    return { kunyeler, adaylar: adlar.map((ad, i) => hazirAday(`20261219-${i + 1}`, "yonetmelik", ad)), ek: (b: SahteBekci) => void b.ayarla("mevzuat_gov/metin", (g) => govMetni.get(g.no)!) };
  };
  beforeEach(() => sonGunKoy("2026-12-20"));

  test("yönetmelik beklerken gecenin son iki isteği onundur; kanunlar kalanın hepsini kullanır", async () => {
    const { kunyeler, adaylar, ek } = await yonetmelikler(2);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [torba(), ...adaylar] });
    const bir = await duzeltmeGecesi(1, { kanunlar: nolar, adlar: kunyeler, kanun: ESKI, ek });
    expect(bir.aranan).toEqual(["1001", "1002", "1003", "1004", "Sentetik 1 Merkez Yönetmeliği"]); // dört kanuna sekiz, yönetmeliğe iki istek
    expect(bir.sonuc.istek).toBe(TAKIP_ISTEK_AZAMI);
    const iki = await duzeltmeGecesi(2, { kanunlar: nolar, adlar: kunyeler, kanun: ESKI, ek });
    expect(iki.aranan.at(-1)).toBe("Sentetik 2 Merkez Yönetmeliği");
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261210-1"]);
    expect((await duzeltmeGecesi(3, { kanunlar: nolar, kanun: ESKI })).nolar).toHaveLength(5); // bekleyen yönetmelik yok: pay ayrılmaz
  });

  test("yönetmeliğin kullanmadığı pay kanunlara döner", async () => {
    const { adaylar } = await yonetmelikler(1);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [torba(), ...adaylar] });
    const { aranan, sonuc } = await duzeltmeGecesi(1, { kanunlar: nolar, kanun: ESKI }); // yönetmelik kaynakta bulunamadı: tek istek
    expect(aranan).toEqual(["1001", "1002", "1003", "1004", "Sentetik 1 Merkez Yönetmeliği", "1005"]);
    expect(sonuc.istek).toBe(TAKIP_ISTEK_AZAMI);
  });
});

describe("kısmen okunan gün: fihristte tanınmayan bağlantı varsa okunan bölüm işlenir, sayfa bekleyen listesinde kalır", () => {
  const GUN = "2027-01-01";
  const [KANUN, GEC] = ["Sentetik Yılbaşı Kanunu", "Sentetik Gizli Kanun"];
  const kismi = (kalemler: RGKalemi[], n: number, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler: kalemler, toplam: kalemler.length, uyarilar: [...uyarilar, "ayristirma_kaymasi_olasi"], okunamayan_satir: n } });
  /** Ocak'ın `n`. sabahı; `sayfa`: «gün» ya da «gün/M<n>» → yanıtı. Kaynak aranan her kanunu bulur. */
  const gecele = async (n: number, sayfa: Record<string, CagriSonucu>) => {
    const metin = belgeYaniti(await htmlBelge("<p>MADDE 1- (1) Hüküm.</p>", "MADDE 1- (1) Hüküm."));
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => sayfa[g.mukerrer === undefined ? g.gun : `${g.gun}/M${g.mukerrer}`] ?? fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`, { mukerrer: g.mukerrer ?? null })]))
      .ayarla("resmi_gazete/kalem_getir", metin)
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu(`T${n}`)))
      .ayarla("bedesten/mevzuat_ara", (g) => araYaniti(bedestenKunyesi({ id: g.phrase === GEC ? "k7652" : "k7651", no: g.phrase === GEC ? "7652" : "7651", ad: g.phrase, rg: GUN })))
      .ayarla("bedesten/mevzuat_metni", metin);
    const sonuc = await calistir(b, { simdi: new Date(Date.UTC(2027, 0, n, 0, 30)), manifestler: AKTIF });
    expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
    return { b, sonuc, okunan: b.cagrilar.flatMap((c) => (c.islem === "fihrist" ? [`${c.govde.gun}${c.govde.mukerrer === undefined ? "" : `/M${c.govde.mukerrer}`}`] : [])) };
  };
  const hatalar = async (): Promise<Govde> => durumOku(TAKIP_HATALAR_ADI);
  const ID = "rg:20270101-1";
  beforeEach(() => sonGunKoy("2026-12-31"));

  test("tanınan kanun o gece işlenir, imleç ilerler; sayfa üç ayrı gece daha, sonra haftada bir okunur; aynı kalem yeniden aday olmaz, tanınan yeni kanun olur", async () => {
    const eksik = { [GUN]: kismi([kalem(GUN, 1, KANUN), kalem(GUN, 2, "Sentetik Duyuru")], 2) };
    const ilk = await gecele(2, eksik);
    expect(ilk.sonuc.uyarilar).toContain("takip_fihrist_eksik");
    expect([arananlar(ilk.b), await durumOku(TAKIP_SON_GUN_ADI)]).toEqual([[KANUN], { gun: GUN }]);
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN, eksik: 2, bilinen: [ID], okuma: { n: 1, gece: "2027-01-02" } }]);

    const denenen: number[] = [];
    for (let n = 3; n <= 25; n++) {
      const { b, okunan } = await gecele(n, eksik);
      if (okunan.includes(GUN)) denenen.push(n);
      expect([arananlar(b), b.sayi("resmi_gazete/kalem_getir")], String(n)).toEqual([[], 0]); // kanun işlenmişti
    }
    expect(denenen).toEqual([3, 4, 5, 12, 19]);
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN, eksik: 2, bilinen: [ID], okuma: { n: 6, gece: "2027-01-19" } }]);

    const son = await gecele(26, { [GUN]: fihristYaniti([kalem(GUN, 1, KANUN), kalem(GUN, 2, "Sentetik Duyuru"), kalem(GUN, 3, GEC)]) });
    expect([son.okunan, arananlar(son.b)]).toEqual([["2027-01-25", GUN], [GEC]]);
    expect([(await hatalar()).gunler_okunamadi, (await hatalar()).sayac]).toEqual([[], {}]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/7652")).not.toBeNull();
  });

  test("ikinci okumada da eksikse yeni tanınan kalem bilinenlere katılır; bağlantı sayısı güncellenir", async () => {
    await gecele(2, { [GUN]: kismi([kalem(GUN, 1, KANUN)], 3) });
    const iki = await gecele(3, { [GUN]: kismi([kalem(GUN, 1, KANUN), kalem(GUN, 3, GEC)], 1) });
    expect(arananlar(iki.b)).toEqual([GEC]);
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN, eksik: 1, bilinen: [ID, "rg:20270101-3"], okuma: { n: 2, gece: "2027-01-03" } }]);
    // Bir gece görünmeyen bilinen kalem geri gelince yeniden aday olmaz.
    for (const [n, kalemler] of [[4, [kalem(GUN, 3, GEC)]], [5, [kalem(GUN, 1, KANUN), kalem(GUN, 3, GEC)]]] as const) expect(arananlar((await gecele(n, { [GUN]: kismi([...kalemler], 1) })).b), String(n)).toEqual([]);
  });

  test("mükerrer fihristi de öyledir: gün kapanır, yalnız o sayı yeniden okunur", async () => {
    const M1 = `${GUN}/M1`;
    const eksik = { [GUN]: fihristYaniti([kalem(GUN, 1, "Sentetik Duyuru")], ["mukerrer_sayi_var:1"]), [M1]: kismi([kalem(GUN, 1, KANUN, { mukerrer: 1 })], 1) };
    const ilk = await gecele(2, eksik);
    expect([ilk.okunan, arananlar(ilk.b), await durumOku(TAKIP_SON_GUN_ADI)]).toEqual([[GUN, M1], [KANUN], { gun: GUN }]);
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN, sayi: 1, eksik: 1, bilinen: ["rg:20270101M1-1"], okuma: { n: 1, gece: "2027-01-02" } }]);
    const denenen: number[] = [];
    for (let n = 3; n <= 12; n++) {
      const { okunan, b } = await gecele(n, eksik);
      expect([okunan.includes(GUN) && n !== 2, arananlar(b)]).toEqual([false, []]);
      if (okunan.includes(M1)) denenen.push(n);
    }
    expect(denenen).toEqual([3, 4, 5, 12]);
    await gecele(19, { ...eksik, [M1]: fihristYaniti([kalem(GUN, 1, KANUN, { mukerrer: 1 })]) }); // 13–18 Ocak birikti: o gece sıra gelmez
    await gecele(20, { ...eksik, [M1]: fihristYaniti([kalem(GUN, 1, KANUN, { mukerrer: 1 })]) });
    await gecele(21, { ...eksik, [M1]: fihristYaniti([kalem(GUN, 1, KANUN, { mukerrer: 1 })]) });
    expect((await hatalar()).gunler_okunamadi).toEqual([]);
  });

  test("eksik gün yeniden okununca bilinen mükerrer yeniden istenmez, ilk kez tanınan istenir", async () => {
    const ana = (sayilar: number[], n: number) => (n === 0 ? fihristYaniti : (k: RGKalemi[], u: string[]) => kismi(k, n, u))([kalem(GUN, 1, "Sentetik Duyuru")], sayilar.map((s) => `mukerrer_sayi_var:${s}`));
    await gecele(2, { [GUN]: ana([1], 1) });
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN, eksik: 1, bilinen: ["M1"], okuma: { n: 1, gece: "2027-01-02" } }]);
    const iki = await gecele(3, { [GUN]: ana([1, 2], 0), [`${GUN}/M2`]: fihristYaniti([kalem(GUN, 1, GEC, { mukerrer: 2 })]) });
    expect([iki.okunan, arananlar(iki.b)]).toEqual([["2027-01-02", GUN, `${GUN}/M2`], [GEC]]);
    expect((await hatalar()).gunler_okunamadi).toEqual([]);
  });

  test.each([
    ["mükerrer sayısı var", ["mukerrer_sayi_var:1"], [GUN, `${GUN}/M1`], [KANUN], ["M1"]],
    ["mükerrersiz", [], [GUN], [], []],
  ])("hiçbir kalemi tanınmayan gün (`ogeler: []`, bir eksik bağlantı), %s: okunmuş sayılmaz da atlanmaz da; imleç ilerler, mükerrer işlenir, gün kısmi kayıtla yeniden denenir", async (_ad, uyarilar, okunan, aranan, bilinen) => {
    const M1 = `${GUN}/M1`;
    const mukerrer = { [M1]: fihristYaniti([kalem(GUN, 1, KANUN, { mukerrer: 1 })]) };
    const bos = { [GUN]: kismi([], 1, uyarilar), ...mukerrer };
    const ilk = await gecele(2, bos);
    expect([ilk.okunan, arananlar(ilk.b), await durumOku(TAKIP_SON_GUN_ADI)]).toEqual([okunan, aranan, { gun: GUN }]);
    expect(ilk.sonuc.uyarilar).toContain("takip_fihrist_eksik");
    expect(await hatalar()).toMatchObject({ gunler_okunamadi: [{ gun: GUN, eksik: 1, bilinen, okuma: { n: 1, gece: "2027-01-02" } }], gunler_yok: [], sayac: {} });
    const denenen: number[] = [];
    for (let n = 3; n <= 18; n++) {
      const g = await gecele(n, bos);
      if (g.okunan.includes(GUN)) denenen.push(n);
      expect([g.okunan.includes(M1), arananlar(g.b)], String(n)).toEqual([false, []]); // işlenen mükerrer yeniden istenmez
    }
    expect(denenen).toEqual([3, 4, 5, 12]);
    // bağlantı tanınınca kalemi işlenir, kayıt düşer
    const son = await gecele(19, { [GUN]: fihristYaniti([kalem(GUN, 1, GEC)], uyarilar), ...mukerrer });
    expect([son.okunan, arananlar(son.b), (await hatalar()).gunler_okunamadi]).toEqual([["2027-01-18", GUN], [GEC], []]);
  });

  test("tanınmayan alan biçimi kaydı bozmaz", async () => {
    await sonGunKoy("2027-01-01");
    const okuma = { n: 1, gece: "2027-01-02" };
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: [{ gun: "2026-12-05", eksik: 1, bilinen: ["M1", 5], okuma }, { gun: "2026-12-06", eksik: "x", bilinen: 3 }], eksik_ozet: { sayfa: 4, ilk: "2026-02-30", son: "2026-12-01" } });
    await gecele(2, {});
    const h = await hatalar();
    expect([h.gunler_okunamadi, h.eksik_ozet]).toEqual([[{ gun: "2026-12-05", eksik: 1, bilinen: ["M1"], okuma }], undefined]); // 6 Aralık okundu, 5 Aralık bu gece okunmuştu
  });

  test("eksik gün, okunmamış sayfalarla dolu listede de imleci durdurmaz; okunmamış yeni gün durdurur", async () => {
    const dolu = Array.from({ length: 100 }, (_, i) => ({ gun: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10) }));
    const OKUNMAZ: CagriSonucu = { tamam: false, sebep: "ayristirma_kaymasi" };
    const bozuk = Object.fromEntries(dolu.map((d) => [d.gun, OKUNMAZ]));
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: dolu });
    await gecele(2, { ...bozuk, [GUN]: kismi([kalem(GUN, 1, KANUN)], 2) });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    expect((await hatalar()).gunler_okunamadi).toHaveLength(101);
    await gecele(3, { ...bozuk, "2027-01-02": OKUNMAZ });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
  });

  test("yüz kısmi kayıt varken okunamayan gün de üçten çok mükerrerli gün de imleci durdurmaz", async () => {
    const eksikler = Array.from({ length: 100 }, (_, i) => ({ gun: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10), eksik: 1, bilinen: [], okuma: { n: 4, gece: "2027-01-01" } })); // haftalık düzende: bu gecelerde istenmezler
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: eksikler });
    await gecele(2, { [GUN]: { tamam: false, sebep: "ayristirma_kaymasi" } });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: GUN });
    await gecele(3, { "2027-01-02": fihristYaniti([kalem("2027-01-02", 1, "Sentetik Duyuru")], [1, 2, 3, 4].map((n) => `mukerrer_sayi_var:${n}`)) });
    expect(await durumOku(TAKIP_SON_GUN_ADI)).toEqual({ gun: "2027-01-02" });
    const h = await hatalar();
    expect([h.gunler_okunamadi.filter((g: Govde) => g.eksik === undefined), h.gunler_okunamadi.length, h.eksik_ozet]).toEqual([[{ gun: GUN }, { gun: "2027-01-02", sayi: 3 }, { gun: "2027-01-02", sayi: 4 }], 103, undefined]);
  });

  test("150 gün üst üste kısmi okuma: imleç her gece ilerler, en eski sayfalar sayıyla özetlenir, okunmamış sayfa ve öbür sayaçlar etkilenmez", async () => {
    const gunu = (n: number): string => new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10);
    const her = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [gunu(i + 1), kismi([kalem(gunu(i + 1), 1, "Sentetik Duyuru")], 1)]));
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "rg:20261201-1": { n: 1, gece: "2026-12-30" } } });
    for (let n = 2; n <= 151; n++) {
      if (n === 140) await durumYaz(TAKIP_HATALAR_ADI, { ...(await hatalar()), gunler_okunamadi: [...(await hatalar()).gunler_okunamadi, { gun: "2026-12-31", sayi: 3 }] });
      const { okunan } = await gecele(n, her(150));
      expect((await durumOku(TAKIP_SON_GUN_ADI)).gun, String(n)).toBe(gunu(n - 1));
      if (n === 140) expect(okunan[1]).toBe("2026-12-31/M3"); // hiç okunmamış sayfa, 100 eksik sayfayı beklemez
    }
    const h = await hatalar();
    expect(h.gunler_okunamadi).toHaveLength(100);
    expect(h.gunler_okunamadi.map((g: Govde) => g.gun).sort()).toEqual(Array.from({ length: 100 }, (_, i) => gunu(51 + i)));
    expect(h.eksik_ozet).toEqual({ sayfa: 50, ilk: gunu(1), son: gunu(50) }); // 100 + 50: hiçbiri sayıdan düşmedi
    expect(h.sayac).toEqual({ "rg:20261201-1": { n: 1, gece: "2026-12-30" } });
  }, 180_000);
});

// =============================================================================================================
// Düzeltme turu 1, ek: adı değişiklik demeyen kanun, geçit vermeyen gün, kaynağa geç giren kanun
// =============================================================================================================

describe("adında «değişiklik» geçmeyen kanunun son maddelerinde değiştirdiği kanunlar da yenilenir", () => {
  const ID = "rg:20261220-1";
  const AD = "Sentetik Siber Güvenlik Kanunu";
  const BASLIK = `7603 ${AD}`;
  /** Resmî Gazete metni: 2547 ve 5809 değişir, 5271 yalnız anılır, 6001'e ne yapıldığı anlaşılmaz. */
  const RG = [
    "Kanun No: 7603",
    "MADDE 1- (1) Bu Kanunun amacı siber güvenliği sağlamaktır.",
    "MADDE 17- (1) Kurul kararlarına karşı 5271 sayılı Ceza Muhakemesi Kanununun 267 nci maddesi uyarınca itiraz edilir.",
    "MADDE 18- (1) 6001 sayılı Kanunda kayıtlı kişiler bildirimde bulunur.",
    "MADDE 19- (1) 4/11/1981 tarihli ve 2547 sayılı Yükseköğretim Kanununun 5 inci maddesine aşağıdaki fıkra eklenmiştir.",
    "MADDE 20- (1) 5809 sayılı Elektronik Haberleşme Kanununun 60 ıncı maddesi yürürlükten kaldırılmıştır.",
  ].join("\n");
  /** Aynı kanunun kaynaktaki metni: değiştiren maddeler yerlerine işlenmiştir. */
  const KAYNAK = [
    "Kanun Numarası : 7603",
    "MADDE 1- (1) Bu Kanunun amacı siber güvenliği sağlamaktır.",
    "MADDE 17- (1) Kurul kararlarına karşı 5271 sayılı Ceza Muhakemesi Kanununun 267 nci maddesi uyarınca itiraz edilir.",
    "MADDE 19- (1) (4/11/1981 tarihli ve 2547 sayılı Yükseköğretim Kanunu ile ilgili olup yerine işlenmiştir.)",
    "MADDE 20- (1) (5809 sayılı Elektronik Haberleşme Kanunu ile ilgili olup yerine işlenmiştir.)",
  ].join("\n");
  const KENDISI = bedestenKunyesi({ id: "k7603", no: "7603", ad: AD });
  const KANUNLAR = ["2547", "5809", "5271", "6001"];
  /** Kanunun kaynaktaki metni `metin`, öbür kanunlarınki 7603'ün değişikliğini taşır. */
  const kaynakMetni = async (metin: string, oburMetin = "MADDE 5- (1) (Değişik: 10/12/2026-7603/19 md.) Yeni hüküm.") => {
    const [kendi, obur] = await Promise.all([metin, oburMetin].map(async (m) => belgeYaniti(await htmlBelge(`<p>${m}</p>`, m))));
    return (b: SahteBekci) => void b.ayarla("bedesten/mevzuat_metni", (g) => (g.mevzuat_id === "k7603" ? kendi! : obur!));
  };
  beforeEach(async () => {
    const { keys } = await env.KUNYE_KV.list({ prefix: "takip:v1:" });
    await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
    await sonGunKoy("2026-12-19");
  });

  test("birim: kaynağın «ile ilgili olup yerine işlenmiştir» dediği kanun değiştirilmiştir", () => {
    expect(atiflariAyir(KAYNAK, new Set(["7603"]))).toEqual({ degisen: [{ no: "2547", grup: "kanun" }, { no: "5809", grup: "kanun" }], belirsiz: [], anilan: [{ no: "5271", grup: "kanun" }], tursuz: [] });
    expect(atiflariAyir("(211, 926 sayılı Sentetik Kanunların 5 inci maddesinin değiştirilmesiyle ilgili olup, yerlerine işlenmiştir.)").degisen).toEqual([{ no: "926", grup: "kanun" }]);
    expect(atiflariAyir("926 sayılı Kanun ile ilgili işlemler sicile işlenmiştir.").degisen).toEqual([]);
  });

  test("metni Aşama C'de bir kez okunur; yalnız kesin değiştirdikleri sonraki gece yenilenir, ne yapıldığı anlaşılmayan kayda geçer, yalnız anılan geçmez", async () => {
    const o = { basliklar: [BASLIK], rgMetni: RG, kanunlar: KANUNLAR };
    const bir = await duzeltmeGecesi(1, o); // kanun daha kaynakta değil
    expect([bir.nolar, bir.b.sayi("resmi_gazete/kalem_getir")]).toEqual([[], 1]);
    expect((await kuyruktakiler())[0]).toMatchObject({ id: ID, kanun_no: "7603", hedefler: [{ t: "ad", ad: AD, no: "7603" }, { t: "no", no: "2547" }, { t: "no", no: "5809" }] });
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: ID, gun: "2026-12-20", nolar: ["6001"] }]);
    const iki = await duzeltmeGecesi(2, o);
    expect([iki.nolar, iki.b.sayi("resmi_gazete/kalem_getir")]).toEqual([["2547", "5809"], 0]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/5809"))?.metin).toContain("7603/3 md.");
    expect((await duzeltmeGecesi(3, o)).nolar).toEqual([]);
  });

  test("Aşama C'ye pay kalmadıysa değiştirdikleri, kanunun kaynakta zaten okunan metninden çıkarılır; Resmî Gazete'deki metni arşiv için sonraki gece istenir", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-15" }); // 16–20 Aralık: beş fihrist, kalem metnine pay yok
    const o = { basliklar: [BASLIK], kanunlar: KANUNLAR, adlar: [KENDISI], ek: await kaynakMetni(KAYNAK) };
    const geceler = [];
    for (const n of [1, 2]) geceler.push(await duzeltmeGecesi(n, o));
    expect(geceler.map((g) => [g.sonuc.istek, g.b.sayi("resmi_gazete/kalem_getir"), g.nolar])).toEqual([[10, 0, ["2547"]], [expect.any(Number), 1, ["5809"]]]); // ilk gecenin on isteği doldu
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect((await sicakBelgeGetir(ab, "tr://kanun/2547"))?.metin).toContain("7603/19 md.");
    expect([await kuyruktakiler(), await bulunamayanlar()]).toEqual([[], []]);
  });

  test("iki metin de okunursa aynı kanun iki kez aranmaz", async () => {
    const o = { basliklar: [BASLIK], rgMetni: RG, kanunlar: KANUNLAR, adlar: [KENDISI], ek: await kaynakMetni(KAYNAK) };
    const geceler = [];
    for (const n of [1, 2]) geceler.push((await duzeltmeGecesi(n, o)).nolar);
    expect(geceler).toEqual([["2547", "5809"], []]);
    // önce Resmî Gazete metni, kanun kaynağa sonra giriyor
    await temizle();
    await sonGunKoy("2026-12-19");
    const sonraki = [];
    for (const n of [1, 2, 3]) sonraki.push((await duzeltmeGecesi(n, { ...o, adlar: n < 3 ? [] : [KENDISI] })).nolar);
    expect(sonraki).toEqual([[], ["2547", "5809"], []]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("kaynaktaki metin değiştirdiklerini söylemiyorsa, o gece kapanan kanun Resmî Gazete metniyle yeniden sıraya girer", async () => {
    const o = { basliklar: [BASLIK], rgMetni: RG, kanunlar: KANUNLAR, adlar: [KENDISI], ek: await kaynakMetni("MADDE 1- (1) Bu Kanunun amacı siber güvenliği sağlamaktır.") };
    expect((await duzeltmeGecesi(1, o)).nolar).toEqual([]);
    expect(await kuyruktakiler()).toEqual([expect.objectContaining({ id: ID, durum: "hazir", kanun_no: "7603", hedefler: [{ t: "no", no: "2547" }, { t: "no", no: "5809" }] })]);
    const iki = await duzeltmeGecesi(2, o);
    expect([iki.nolar, iki.aranan]).toEqual([["2547", "5809"], ["2547", "5809"]]); // kanunun kendisi yeniden aranmaz
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("başlığında numara olmayan kanunun numarası kaynaktaki künyesinden alınır: değiştirdiği kanun, metni o numarayı taşıyana dek açık kalır", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-15" }); // kalem metnine pay yok
    await duzeltmeGecesi(1, { basliklar: [AD], kanunlar: KANUNLAR, adlar: [KENDISI], ek: await kaynakMetni(KAYNAK.split("\n").slice(1).join("\n"), "MADDE 5- (1) Eski hüküm.") });
    expect(await kuyruktakiler()).toEqual([expect.objectContaining({ kanun_no: "7603", hedefler: expect.arrayContaining([{ t: "no", no: "2547", yeniden: "2026-12-22" }]) })]);
  });

  test("kalem kuyruğa girememişse değiştirdikleri kayda geçer", async () => {
    await durumYaz(TAKIP_HATALAR_ADI, { kesilen: [ID] });
    await duzeltmeGecesi(1, { basliklar: [BASLIK], rgMetni: RG, kanunlar: KANUNLAR });
    expect(await kuyruktakiler()).toEqual([]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: ID, gun: "2026-12-20", nolar: ["6001", "2547", "5809"] }]);
  });

  test("otuz kanun değiştiren kanun: gecelik tavan aşılmaz, hepsi sırayla yenilenir, sırası geç gelen yönetmelik aç kalmaz", async () => {
    const cok = Array.from({ length: 30 }, (_, i) => String(4101 + i));
    const rgMetni = cok.map((no, i) => `MADDE ${i + 1}- (1) ${no} sayılı Kanunun 5 inci maddesi değiştirilmiştir.`).join("\n");
    const YONETMELIK = "Sentetik Denetim Yönetmeliği";
    await arsiveKoy(bedestenKunyesi({ id: "y1", no: "9101", ad: YONETMELIK, tur: "KKY", tertip: null, rg: null }));
    const aranan = new Set<string>();
    for (let n = 1; n <= 12; n++) {
      const g = await duzeltmeGecesi(n, { basliklar: [BASLIK, YONETMELIK], rgMetni, kanunlar: cok });
      for (const no of g.nolar) aranan.add(no);
      if (n === 1) expect(g.aranan).toContain(YONETMELIK);
    }
    expect([...aranan].sort()).toEqual(cok);
    expect((await kuyruktakiler()).flatMap((a) => a.hedefler).filter((h: Govde) => h.t === "no")).toEqual([]);
  });

  test.each(["7604 Sentetik Vergi Kanununa Bir Ek Madde Eklenmesi Hakkında Kanun", "7604 Sentetik Vergi Kanununun 5 inci Maddesinin Değiştirilmesine Dair Kanun"])("değiştirdiğini «değişiklik» sözcüğü olmadan söyleyen başlık: %s", async (baslik) => {
    const o = { basliklar: [baslik], rgMetni: "MADDE 1- (1) 3100 sayılı Sentetik Vergi Kanununa aşağıdaki ek madde eklenmiştir.", kanunlar: ["3100"], kanun: "MADDE 5- (1) (Değişik: 10/12/2026-7604/1 md.) Yeni hüküm." };
    const geceler = [];
    for (const n of [1, 2]) geceler.push((await duzeltmeGecesi(n, o)).nolar);
    expect(geceler).toEqual([[], ["3100"]]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/3100"))?.metin).toContain("7604/1 md.");
  });

  test("yönetmelik, KHK ve başlığı değişiklik diyen kanun bu yola girmez", async () => {
    const o = { basliklar: ["Sentetik Siber Yönetmelik", "7604 Sentetik İş Kanununda Değişiklik Yapılmasına Dair Kanun"], rgMetni: RG, kanunlar: KANUNLAR };
    await duzeltmeGecesi(1, o);
    expect((await kuyruktakiler()).flatMap((a) => a.hedefler).filter((h: Govde) => h.t === "no")).toEqual([]);
  });
});

describe("imlecin günü: sayfa üç ayrı gece kaynak hatası verirse gün bekleyen listesine geçer; engel siteninse gün geçilmez", () => {
  const GUN = "2027-01-02";
  const KANUN = "7660 Sentetik Gecikmiş Kanun";
  /** 2027 Ocak'ının `n`. sabahı: `GUN` `yanit` verir (`null`: okunur), öbür günler okunur. */
  const gecele = async (n: number, yanit: CagriSonucu | null) => {
    const b = new SahteBekci()
      .ayarla("resmi_gazete/fihrist", (g) => (g.gun === GUN ? (yanit ?? fihristYaniti([kalem(GUN, 1, KANUN)])) : fihristYaniti([kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`)])))
      .ayarla("bedesten/mevzuat_turleri", turlerYaniti(turTablosu("T0")))
      .ayarla("bedesten/mevzuat_ara", araYaniti());
    const sonuc = await calistir(b, { simdi: new Date(Date.UTC(2027, 0, n, 0, 30)) });
    return { b, sonuc, okunan: b.cagrilar.flatMap((c) => (c.islem === "fihrist" ? [c.govde.gun as string] : [])), sonGun: (await durumOku(TAKIP_SON_GUN_ADI)).gun as string };
  };
  const hatalar = async (): Promise<Govde> => (await durumOku(TAKIP_HATALAR_ADI)) ?? {};
  beforeEach(() => sonGunKoy("2027-01-01"));

  test.each(["http_500", "http_503", "zaman_asimi"])("%s: iki gece imleç bekler, üçüncüde ilerler; gün beş geceye tamamlanır, sonra haftada bir denenir, okununca kalemi kuyruğa girer", async (sebep) => {
    const DUSER = { tamam: false, sebep } as CagriSonucu;
    const geceler = [];
    for (const n of [3, 4, 5]) geceler.push(await gecele(n, DUSER));
    expect(geceler.map((g) => [g.okunan, g.sonGun])).toEqual([[[GUN], "2027-01-01"], [[GUN], "2027-01-01"], [[GUN], GUN]]); // geçtiği gece de Resmî Gazete'ye başka istek gitmez
    expect(geceler[2]!.sonuc.uyarilar).toEqual(expect.arrayContaining([`takip_istek_hatasi:${sebep}`, "takip_fihrist_okunamadi"]));
    expect(await hatalar()).toMatchObject({ gunler_okunamadi: [{ gun: GUN }], gunler_yok: [], sayac: { [`kaynak:${GUN}`]: { n: 3, gece: "2027-01-05" } } });

    const alti = await gecele(6, DUSER);
    expect([alti.okunan, alti.sonGun]).toEqual([["2027-01-03", "2027-01-04", "2027-01-05"], "2027-01-05"]); // önce birikenler; kalan iki istek kalem metnine ayrılıdır
    const denenen: number[] = [];
    for (let n = 7; n <= 28; n++) if ((await gecele(n, DUSER)).okunan.includes(GUN)) denenen.push(n);
    expect(denenen).toEqual([7, 8, 15, 22]);
    expect((await hatalar()).gunler_okunamadi).toEqual([{ gun: GUN }]);

    await gecele(29, null);
    expect([(await hatalar()).gunler_okunamadi, (await hatalar()).sayac]).toEqual([[], {}]);
    expect((await kuyruktakiler()).map((a) => [a.gun, a.kanun_no])).toEqual([[GUN, "7660"]]);
  });

  test.each(["http_403", "http_429", "hiz_siniri", "insan_dogrulamasi", "tls", "tr_isci_cevrimdisi", "kaynak_aktif_degil"])("%s sitenindir: gün geçilmez, sayılmaz", async (sebep) => {
    for (const n of [3, 4, 5, 6, 7]) {
      const { okunan, sonGun } = await gecele(n, { tamam: false, sebep } as CagriSonucu);
      expect([okunan, sonGun]).toEqual([[GUN], "2027-01-01"]);
    }
    expect([(await hatalar()).gunler_okunamadi ?? [], (await hatalar()).sayac ?? {}]).toEqual([[], {}]);
    expect((await gecele(8, null)).sonGun).toBe("2027-01-06"); // engel kalkınca birikenler sırayla okunur
  });

  test("aynı gece iki kez çalışmak iki gece sayılmaz; arada okunan gün sayacı sıfırlar", async () => {
    const DUSER: CagriSonucu = { tamam: false, sebep: "http_503" };
    for (const n of [3, 3, 3, 4]) expect((await gecele(n, DUSER)).sonGun).toBe("2027-01-01");
    expect((await hatalar()).sayac).toEqual({ [`kaynak:${GUN}`]: { n: 2, gece: "2027-01-04" } });
    expect((await gecele(5, null)).sonGun).toBe("2027-01-04");
    expect((await hatalar()).sayac).toEqual({});
  });

  test("okunmamış sayfalarla dolu listede yer yoksa imleç bekler, gün düşürülmez", async () => {
    const dolu = Array.from({ length: 100 }, (_, i) => ({ gun: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10) }));
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: dolu, sayac: { [`kaynak:${GUN}`]: { n: 4, gece: "2027-01-02" } } });
    expect((await gecele(3, { tamam: false, sebep: "http_503" })).sonGun).toBe("2027-01-01");
    expect((await hatalar()).gunler_okunamadi).toHaveLength(100);
    await durumYaz(TAKIP_HATALAR_ADI, { ...(await hatalar()), gunler_okunamadi: dolu.slice(1) });
    expect((await gecele(4, { tamam: false, sebep: "http_503" })).sonGun).toBe(GUN);
  });
});

describe("kaynağa geç giren yeni kanun: üç aramadan sonra haftada bir aranır, yayımdan 60 gün sonra bırakılır", () => {
  const ID = "rg:20261220-1";
  const GUN = "2026-12-20";
  const AD = "Sentetik Geç Giren Kanun";
  const KENDISI = bedestenKunyesi({ id: "k7603", no: "7603", ad: AD });
  /** `ilk`–`son` geceleri (`n`: yayımdan kaç gün sonra); adın arandığı geceleri döndürür. */
  const gecele = async (ilk: number, son: number, o: Parameters<typeof duzeltmeGecesi>[1] = {}, ad = AD): Promise<number[]> => {
    const aranan: number[] = [];
    for (let n = ilk; n <= son; n++) if ((await duzeltmeGecesi(n, { basliklar: [`7603 ${AD}`], ...o })).aranan.includes(ad)) aranan.push(n);
    return aranan;
  };
  const kayitlar = async (): Promise<Govde[]> => (await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? [];
  beforeEach(() => sonGunKoy("2026-12-19"));

  test("beş hafta sonra giren kanun haftalık aramada bulunur, arşive alınır, kaydı silinir", async () => {
    expect(await gecele(1, 37)).toEqual([1, 2, 3, 10, 17, 24, 31]);
    expect(await kayitlar()).toEqual([{ id: ID, gun: GUN, kendi: true }]);
    expect(await kuyruktakiler()).toEqual([expect.objectContaining({ id: ID, hedefler: [{ t: "ad", ad: AD, no: "7603", yeniden: "2027-01-27" }] })]);
    expect(await gecele(38, 46, { adlar: [KENDISI] })).toEqual([38]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect([await kayitlar(), await kuyruktakiler()]).toEqual([[], []]);
  }, 60_000);

  test("hiç girmeyen kanun 60 gün boyunca aranır, sonra kuyruktan çıkar; kaydı kalır", async () => {
    expect(await gecele(1, 75)).toEqual([1, 2, 3, 10, 17, 24, 31, 38, 45, 52, 59, 60]);
    expect([await kayitlar(), await kuyruktakiler()]).toEqual([[{ id: ID, gun: GUN, kendi: true }], []]);
  }, 60_000);

  test("değiştirdikleri yenilenmiş olsa da kendisi arşive girmeyen yeni kanun kayıtsız kalmaz", async () => {
    await gecele(1, 3, { rgMetni: "MADDE 9- (1) 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir.", kanunlar: ["4101"] });
    expect(await sicakBelgeGetir(ab, "tr://kanun/4101")).not.toBeNull();
    expect(await kayitlar()).toEqual([{ id: ID, gun: GUN, kendi: true }]);
  });

  test("kayıt başka bir kanun bulunamadığı için de açıldıysa kanunun kendisi bulununca silinmez", async () => {
    const o = { rgMetni: "MADDE 9- (1) 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir." };
    await gecele(1, 9, o);
    expect(await kayitlar()).toEqual([{ id: ID, gun: GUN }]);
    expect(await gecele(10, 12, { ...o, adlar: [KENDISI] })).toEqual([10]);
    expect([await kayitlar(), await kuyruktakiler()]).toEqual([[{ id: ID, gun: GUN }], []]);
  });

  test("yalnız kendisi için açılmış kayıt, sonra değiştirdiği kanun da bulunamazsa onun da kaydı olur: kendisi bulununca silinmez", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: GUN });
    await durumYaz(TAKIP_HATALAR_ADI, { bulunamayan: [{ id: ID, gun: GUN, kendi: true }] });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", AD, { bulundu: true, kanun_no: "7603", hedefler: [{ t: "ad", ad: AD, no: "7603", yeniden: "2026-12-27" }, { t: "no", no: "4101" }] })] });
    await gecele(1, 3);
    expect(await kayitlar()).toEqual([{ id: ID, gun: GUN }]);
    expect(await gecele(4, 7, { adlar: [KENDISI] })).toEqual([7]);
    expect([await kayitlar(), await kuyruktakiler()]).toEqual([[{ id: ID, gun: GUN }], []]);
  });

  test("haftalık arama yeni kanunların ilk bakışını bekletmez: günü gelen, bütçe yetmezse ertesi gece aranır", async () => {
    await gecele(1, 9);
    const liste = await kuyruktakiler();
    const yeniler = Array.from({ length: 9 }, (_, i) => hazirAday(`20261229-${i + 1}`, "kanun", `Sentetik ${i + 1}. Kanun`));
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [...liste, ...yeniler] });
    expect(await gecele(10, 10)).toEqual([]);
    expect((await gecele(11, 20))[0]).toBeGreaterThan(10);
  });

  test("başlığı değişiklik diyen numaralı kanun da haftada bir aranır; değiştirdikleri işlendiyse kaydı ancak arama bitince açılır", async () => {
    const DEGISTIREN = "Bazı Sentetik Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const o = { basliklar: [`7603 ${DEGISTIREN}`], rgMetni: "MADDE 1- (1) 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir.", kanunlar: ["4101"] };
    expect(await gecele(1, 58, o, DEGISTIREN)).toEqual([1, 2, 3, 10, 17, 24, 31, 38, 45, 52]);
    expect(await kayitlar()).toEqual([]);
    expect(await gecele(59, 62, o, DEGISTIREN)).toEqual([59, 60]);
    expect([await kayitlar(), await kuyruktakiler()]).toEqual([[{ id: ID, gun: GUN, kendi: true }], []]);
  }, 60_000);

  test("kaynakta doğrulanamayacak ad (numarasız değişiklik kanunu, KHK) haftada bir aranmaz: üç aramadan sonra kayda geçer", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: GUN });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261219-1", "kanun", "Bazı Sentetik Kanunlarda Değişiklik Yapılmasına Dair Kanun"), hazirAday("20261219-2", "khk", "Sentetik Kurum Hakkında Kanun Hükmünde Kararname")] });
    await gecele(1, 3, {});
    expect((await kayitlar()).map((k) => k.id).sort()).toEqual(["rg:20261219-1", "rg:20261219-2"]);
    expect(await kuyruktakiler()).toEqual([]);
  });

  test("eski biçimli kayıtlar okunur: `kendi` taşımayan kayıt silinmez", async () => {
    await durumYaz(TAKIP_HATALAR_ADI, { bulunamayan: [{ id: "rg:20261101-1", gun: "2026-11-01" }, { id: ID, gun: GUN, kendi: "evet" }] });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", `7603 ${AD}`)] });
    await gecele(1, 1, { adlar: [KENDISI] });
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect(await bulunamayanlar()).toEqual(["rg:20261101-1", ID]);
  });
});

// =============================================================================================================
// Düzeltme turu 2 (dar inceleme 1): adı «sözleşme» taşıyan kanun, türü anlaşılamayan numara, geçiş, kararname, uygun bulma
// =============================================================================================================

describe("Y-1: adında başka bir belge türü ya da «Kanun Hükmünde Kararname» geçen kanun iz bırakmadan düşmez", () => {
  const degisir = (atif: string) => `MADDE 1- (1) 1/1/2002 tarihli ve ${atif}nun geçici 6 ncı maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.`;

  test.each([
    ["4735", "4735 sayılı Kamu İhale Sözleşmeleri Kanunu"],
    ["6356", "6356 sayılı Sendikalar ve Toplu İş Sözleşmesi Kanunu"],
    ["6191", "6191 sayılı Sözleşmeli Erbaş ve Er Kanunu"],
    ["4678", "4678 sayılı Türk Silahlı Kuvvetlerinde İstihdam Edilecek Sözleşmeli Subay ve Astsubaylar Hakkında Kanu"],
  ])("«sözleşme» taşıyan kanun adı kanundur: %s", (no, atif) => {
    expect(atiflariAyir(degisir(atif))).toEqual({ degisen: [{ no, grup: "kanun" }], belirsiz: [], anilan: [], tursuz: [] });
  });

  test("sözleşmenin kendi numarası kanun değildir", () => {
    expect(atiflariAyir("158 sayılı Uluslararası Çalışma Sözleşmesinin 5 inci maddesi uygulanır. 100 sayılı Sözleşme yürürlükten kaldırılmıştır.")).toEqual({ degisen: [], belirsiz: [], anilan: [], tursuz: [] });
  });

  test("iki haneli kararname numarası önündeki kanunun adını bitirir", () => {
    const s = atiflariAyir("MADDE 15 – (11/10/1983 tarihli ve 2914 sayılı Yüksek Öğretim Personel Kanunu ile ilgili olup yerine işlenmiştir.)\nMADDE 16 – (2/9/1983 tarihli ve 78 sayılı Kanun Hükmünde Kararname ile ilgili olup yerine işlenmiştir.)");
    expect(s).toEqual({ degisen: [{ no: "2914", grup: "kanun" }, { no: "78", grup: "khk" }], belirsiz: [], anilan: [], tursuz: [] });
  });

  test.each([
    ["6360", "6360 sayılı On Dört İlde Büyükşehir Belediyesi Kurulması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanu"], // adı KHK'yi de anıyor
    ["2108", "2108 sayılı Muhtar Ödenek ve Sosyal Güvenlik Yasası"], // «kanun» demiyor
    ["4501", "4501 sayılı Tahkim Yoluna Başvurulması Halinde Uyulması Gereken İlkelere Dair Kanu"],
  ])("türü anlaşılamayan %s sayılı belge değiştiriliyorsa numarası söylenir, hedef olmaz; yalnız anılıyorsa söylenmez", (no, atif) => {
    expect(atiflariAyir(degisir(atif))).toEqual({ degisen: [], belirsiz: [], anilan: [], tursuz: [no] });
    expect(atiflariAyir(`MADDE 2- (1) ${atif}n uyarınca işlem yapılır.`)).toEqual({ degisen: [], belirsiz: [], anilan: [], tursuz: [] });
  });

  test("tarife, cetvel, karar ve Resmî Gazete sayısı türü anlaşılamayan numara sayılmaz", () => {
    const metin = "MADDE 1- (1) 12 sayılı Cetvelin eki değiştirilmiştir. 31000 sayılı Resmî Gazete'de yayımlanan tebliğ değiştirilmiştir. 5000 sayılı Cumhurbaşkanı Kararı yürürlükten kaldırılmıştır.";
    expect(atiflariAyir(metin)).toEqual({ degisen: [], belirsiz: [], anilan: [], tursuz: [] });
  });

  test("«Kanunla ilgili olup yerine işlenmiştir» de değişikliktir", () => {
    expect(atiflariAyir("MADDE 36 – 9/1/1985 tarihli ve 3146 sayılı Sentetik Bakanlığın Teşkilat ve Görevleri Hakkında Kanunla ilgili olup yerine işlenmiştir.").degisen).toEqual([{ no: "3146", grup: "kanun" }]);
  });

  test("torba kanun: 4734, 4735 ve 6356 yenilenir, türü anlaşılamayan 6360 kayda geçer", async () => {
    await sonGunKoy("2026-12-19");
    const rgMetni = [
      "MADDE 1- (1) 4/1/2002 tarihli ve 4734 sayılı Kamu İhale Kanununun 3 üncü maddesi değiştirilmiştir.",
      "MADDE 2- (1) 5/1/2002 tarihli ve 4735 sayılı Kamu İhale Sözleşmeleri Kanununun geçici 6 ncı maddesi değiştirilmiştir.",
      "MADDE 3- (1) 18/10/2012 tarihli ve 6356 sayılı Sendikalar ve Toplu İş Sözleşmesi Kanununun 41 inci maddesi değiştirilmiştir.",
      "MADDE 4- (1) 12/11/2012 tarihli ve 6360 sayılı On Dört İlde Büyükşehir Belediyesi Kurulması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanunun geçici 1 inci maddesi değiştirilmiştir.",
    ].join("\n");
    const { nolar } = await duzeltmeGecesi(1, { basliklar: ["7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"], rgMetni, kanunlar: ["4734", "4735", "6356", "6360"] });
    expect(nolar).toEqual(["4734", "4735", "6356"]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["6360"] }]);
  });
});

describe("y-1: uluslararası anlaşmayı uygun bulan kanun başka kanun değiştirmez; kaynağa girmemesi kayıp sayılmaz", () => {
  const GUN = "2026-12-20";
  const ANLASMA = "Türkiye Cumhuriyeti Hükümeti ile Sentetik Cumhuriyeti Hükümeti Arasında Askerî Çerçeve Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun";
  const NOTALAR = "Türkiye Cumhuriyeti ile Sentetik Emirlikleri Arasındaki Anlaşmada Değişiklik Yapılmasına Dair Notaların Onaylanmasının Uygun Bulunduğuna Dair Kanun";
  const geceler = async (son: number, baslik: string, o: Parameters<typeof duzeltmeGecesi>[1] = {}): Promise<number[]> => {
    const aranan: number[] = [];
    for (let n = 1; n <= son; n++) if ((await duzeltmeGecesi(n, { basliklar: [baslik], ...o })).b.sayi("bedesten/mevzuat_ara") > 0) aranan.push(n);
    return aranan;
  };
  beforeEach(() => sonGunKoy("2026-12-19"));

  test.each([
    ["onaylanmasının uygun bulunduğuna", `7603 ${ANLASMA}`],
    ["katılmamızın uygun bulunduğuna", "7603 Sentetik Hakların Korunması Sözleşmesine Katılmamızın Uygun Bulunduğuna Dair Kanun"],
    ["uygun bulunması hakkında", "7603 Sentetik Protokolün Onaylanmasının Uygun Bulunması Hakkında Kanun"],
    ["adında anlaşmanın değişikliği de geçen", `7603 ${NOTALAR}`],
    ["adında anlaşmanın değişikliği geçen, numarasız", NOTALAR],
  ])("%s kanun hiç girmezse haftada bir aranır, kayda geçmez", async (_ad, baslik) => {
    expect(await geceler(62, baslik)).toEqual([1, 2, 3, 10, 17, 24, 31, 38, 45, 52, 59, 60]);
    expect([await bulunamayanlar(), await kuyruktakiler()]).toEqual([[], []]);
  }, 60_000);

  test("kaynağa geç girince arşive alınır", async () => {
    await geceler(9, `7603 ${ANLASMA}`);
    await geceler(12, `7603 ${ANLASMA}`, { adlar: [bedestenKunyesi({ id: "k7603", no: "7603", ad: ANLASMA })] });
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect([await bulunamayanlar(), await kuyruktakiler()]).toEqual([[], []]);
  });

  test("numarasız başlıkta, adında anlaşmanın değişikliği geçse de yayım günü tutan kanun arşive alınır; başka günde yayımlanan adaş alınmaz", async () => {
    await geceler(9, NOTALAR, { adlar: [bedestenKunyesi({ id: "k7002", no: "7002", ad: NOTALAR, rg: "2024-01-10" })] });
    expect(await sicakBelgeGetir(ab, "tr://kanun/7002")).toBeNull();
    await geceler(12, NOTALAR, { adlar: [bedestenKunyesi({ id: "k7603", no: "7603", ad: NOTALAR })] });
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect([await bulunamayanlar(), await kuyruktakiler()]).toEqual([[], []]);
  });

  test("birim: anlaşmanın değişikliğini uygun bulan kanun değişiklik belgesi değildir; uygun bulmanın yanında kanun değiştiren öyledir", () => {
    expect(degisiklikMi(NOTALAR)).toBe(false);
    expect(degisiklikMi("Sentetik Anlaşmanın Onaylanmasının Uygun Bulunduğuna ve Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun")).toBe(true);
    expect(degisiklikMi("Sentetik Anlaşmanın Uygun Bulunduğuna Dair Kanunda Değişiklik Yapılmasına Dair Kanun")).toBe(true);
  });

  test("öbür yeni kanun bulunamazsa kaydı yine açılır", async () => {
    await geceler(3, "7603 Sentetik Uygun Bulma Usulüne Dair Kanun");
    expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: "rg:20261220-1", gun: GUN, kendi: true }]);
  });
});

describe("kaynakta bulunamayan değiştirilen kanunun numarası kaybolmaz", () => {
  const RG = "Kanun No. 7603\nMADDE 1- (1) 4857 sayılı İş Kanununun 5 inci maddesi değiştirilmiştir.\nMADDE 2- (1) 27/6/1989 tarihli ve 375 sayılı Kanun Hükmünde Kararnamenin ek 28 inci maddesi değiştirilmiştir.\nMADDE 3- (1) 4101 sayılı Kanunun 2 nci maddesi değiştirilmiştir.";
  const BASLIK = "7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
  const disarida = async (): Promise<unknown> => (await durumOku(TAKIP_HATALAR_ADI))?.disarida ?? [];
  beforeEach(() => sonGunKoy("2026-12-19"));

  test("üç gece bulunamayan numara, türüyle `disarida`ya yazılır; bulunan yazılmaz", async () => {
    for (let n = 1; n <= 2; n++) await duzeltmeGecesi(n, { basliklar: [BASLIK], rgMetni: RG, kanunlar: ["4101"] });
    expect(await disarida()).toEqual([]);
    for (let n = 3; n <= 4; n++) await duzeltmeGecesi(n, { kanunlar: ["4101"] });
    expect(await disarida()).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["4857", "khk:375"] }]);
    expect(await bulunamayanlar()).toEqual(["rg:20261220-1"]);
  });

  test("hangi kanun olduğu kaynakta ayırt edilemeyen numara da yazılır", async () => {
    const ikiz = (id: string) => bedestenKunyesi({ id, no: "4857", ad: `Sentetik ${id} Kanunu`, rg: "2003-06-10" });
    for (let n = 1; n <= 2; n++) await duzeltmeGecesi(n, { basliklar: [BASLIK], rgMetni: "Kanun No. 7603\nMADDE 1- (1) 4857 sayılı İş Kanununun 5 inci maddesi değiştirilmiştir.", ek: (b) => b.ayarla("bedesten/mevzuat_ara", (g) => (g.mevzuat_no === "4857" ? araYaniti(ikiz("a"), ikiz("b")) : araYaniti())) });
    expect(await disarida()).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["4857"] }]);
  });

  test("başlığın söylediği kararname bulunamazsa numarası kanun diye yazılmaz", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    const ad = "Sentetik Kanun Hükmünde Kararname";
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "khk", ad, { hedefler: [{ t: "ad", ad, r: "temel", no: "375" }] }), hazirAday("20261220-2", "yonetmelik", "Sentetik Merkez Yönetmeliği", { hedefler: [{ t: "ad", ad: "Sentetik Merkez Yönetmeliği", r: "temel", no: "4857" }] })] });
    await arsiveKoy(bedestenKunyesi({ id: "y1", no: "2", ad: "Sentetik Merkez Yönetmeliği", tur: "KKY" }));
    for (let n = 1; n <= 4; n++) await duzeltmeGecesi(n, {});
    expect(await disarida()).toEqual([{ id: "rg:20261220-1", gun: "2026-12-20", nolar: ["khk:375"] }]);
  });
});

describe("içeriği okunamayan kanun metni haftada bir yeniden istenir", () => {
  const TORBA = "7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
  const SOZSUZ = "7603 Sentetik İklim Kanunu";
  const RG = "Kanun No. 7603\nMADDE 9- (1) 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir.";
  const ID = "rg:20261220-1";
  const OKUNMAZ: CagriSonucu = { tamam: false, sebep: "pdf_donusturulemedi" };
  const hatalar = async (): Promise<Govde> => (await durumOku(TAKIP_HATALAR_ADI)) ?? {};
  const adayi = async (): Promise<Govde | undefined> => (await kuyruktakiler()).find((a) => a.id === ID);
  /** `ilk`–`son` gecelerinden kalem metninin istendikleri; hiçbir gece iki kez istenmez. */
  const istenen = async (ilk: number, son: number, baslik: string, rgMetni: string | CagriSonucu): Promise<number[]> => {
    const geceler: number[] = [];
    for (let n = ilk; n <= son; n++) {
      const { b } = await duzeltmeGecesi(n, { basliklar: [baslik], rgMetni, kanunlar: ["4101"] });
      expect(b.sayi("resmi_gazete/kalem_getir"), String(n)).toBeLessThanOrEqual(1);
      if (b.sayi("resmi_gazete/kalem_getir") > 0) geceler.push(n);
    }
    return geceler;
  };
  beforeEach(() => sonGunKoy("2026-12-19"));

  test("torbanın metni okunabilir olunca değiştirdiği kanun yenilenir, «bulunamadı» kaydı kalkar", async () => {
    expect(await istenen(1, 9, TORBA, OKUNMAZ)).toEqual([1, 8]);
    expect(await hatalar()).toMatchObject({ bulunamayan: [{ id: ID, gun: "2026-12-20", metin: true }], metin_bekler: [] });
    expect(await adayi()).toMatchObject({ okunamadi: { ilk: "2026-12-21" } });
    expect(await istenen(10, 17, TORBA, RG)).toEqual([15]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/4101"))?.metin).toContain("7603/3 md.");
    expect(await adayi()).toMatchObject({ okundu: true });
    expect(await adayi()).not.toHaveProperty("okunamadi");
    // Kanunun kendisi kaynakta yok: yalnız o eksik kalır.
    expect((await hatalar()).bulunamayan).toEqual([{ id: ID, gun: "2026-12-20", kendi: true }]);
    expect(Object.keys((await hatalar()).sayac)).toEqual([]);
  });

  test("özetteki tek eski gün yalnız o günü yeniden okutur: eski sürümün bıraktığı torba yeni kurallarla işlenir", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-25" });
    await durumYaz(TAKIP_HATALAR_ADI, { bulunamayan: [{ id: ID, gun: "2026-12-20" }] });
    await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [{ gun: "2026-12-20", bilinen: [] }] });
    const okunan: string[] = [];
    for (let n = 7; n <= 9; n++) {
      const { b } = await duzeltmeGecesi(n, { basliklar: [TORBA], rgMetni: RG, kanunlar: ["4101"] });
      okunan.push(...b.cagrilar.filter((c) => c.islem === "fihrist").map((c) => c.govde.gun as string));
    }
    expect(okunan).toEqual(["2026-12-26", "2026-12-20", "2026-12-27", "2026-12-28"]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/4101"))?.metin).toContain("7603/3 md.");
    expect((await hatalar()).bulunamayan.filter((x: Govde) => x.kendi !== true)).toEqual([]);
  });

  test("hiç okunamayan torba metni son kez yayımından 60 gün sonra istenir, sonra kayıtla bırakılır", async () => {
    expect(await istenen(1, 75, TORBA, OKUNMAZ)).toEqual([1, 8, 15, 22, 29, 36, 43, 50, 57, 60]);
    expect(await adayi()).toBeUndefined();
    expect(await hatalar()).toMatchObject({ bulunamayan: [{ id: ID, gun: "2026-12-20" }], sayac: {} });
    expect((await hatalar()).bulunamayan[0]).not.toHaveProperty("metin");
  }, 60_000);

  test("adında «değişiklik» geçmeyen kanunun metni de; okununca değiştirdiği kanun yenilenir", async () => {
    expect(await istenen(1, 9, SOZSUZ, OKUNMAZ)).toEqual([1, 8]);
    expect((await hatalar()).metin_bekler).toHaveLength(1);
    expect(await adayi()).toMatchObject({ okunamadi: { ilk: "2026-12-21" } });
    expect(await istenen(10, 17, SOZSUZ, RG)).toEqual([15]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/4101"))?.metin).toContain("7603/3 md.");
    expect(await hatalar()).toMatchObject({ metin_bekler: [], sayac: {} });
  });

  test("hiç okunamayan böyle kanun da 60 gün istenir; kaydı, değiştirdikleri biliniyormuş gibi yazılmaz", async () => {
    expect(await istenen(1, 75, SOZSUZ, OKUNMAZ)).toEqual([1, 8, 15, 22, 29, 36, 43, 50, 57, 60]);
    expect(await adayi()).toBeUndefined();
    expect(await hatalar()).toMatchObject({ metin_bekler: [], sayac: {} });
    expect((await hatalar()).bulunamayan).toEqual([{ id: ID, gun: "2026-12-20" }]);
  }, 60_000);

  test("metni kaynak hatası yüzünden okunamayan kanunda ilk gece ve hatanın kaynağın olduğu yazılır; site hiç yanıt vermediyse yazılmaz", async () => {
    await istenen(1, 1, TORBA, { tamam: false, sebep: "http_503" });
    expect(await adayi()).toMatchObject({ okunamadi: { ilk: "2026-12-21", kaynak: true } });
    await istenen(2, 3, TORBA, OKUNMAZ);
    expect((await adayi())!.okunamadi).toEqual({ ilk: "2026-12-21" });
    await temizle();
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    const k = kalem("2026-12-20", 1, TORBA);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", TORBA, { hedefler: [{ t: "metin", kalem: k }] })] });
    await duzeltmeGecesi(1, { rgMetni: { tamam: false, sebep: "http_503" } });
    expect(await adayi()).not.toHaveProperty("okunamadi");
  });
});

describe("y-4: yeni kanun son kez yayımından tam 60 gün sonra aranır", () => {
  test("ilk araması gecikse de son arama 60. gündedir; o gün giren kanun arşive alınır", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-25" });
    const AD = "Sentetik Geç Giren Kanun";
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", AD, { kanun_no: "7603", hedefler: [{ t: "ad", ad: AD, no: "7603", yeniden: "2027-01-02" }] })] });
    const aranan: number[] = [];
    for (let n = 6; n <= 64; n++) {
      const adlar = n >= 58 ? [bedestenKunyesi({ id: "k7603", no: "7603", ad: AD })] : [];
      if ((await duzeltmeGecesi(n, { adlar })).aranan.includes(AD)) aranan.push(n);
    }
    expect(aranan).toEqual([13, 20, 27, 34, 41, 48, 55, 60]);
    expect(await sicakBelgeGetir(ab, "tr://kanun/7603")).not.toBeNull();
    expect([await bulunamayanlar(), await kuyruktakiler()]).toEqual([[], []]);
  }, 60_000);
});

describe("geçiş: eski sürümün kurduğu kanun adayları, günü bir kez yeniden okunarak yeni kurallarla baştan kurulur", () => {
  const G = "2026-12-22";
  const YAPILMASI = "7601 Bazı Alacakların Yapılandırılması ile Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun";
  const KHKLI = "7602 Vergi Kanunları ile Bazı Kanunlarda ve 375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun";
  const SOZSUZ = "7603 Sentetik Kurumu Kanunu";
  const YONETMELIK = "Sentetik Kurumu Personel Yönetmeliği";
  const UYGUN = "7604 Sentetik Anlaşmanın Onaylanmasının Uygun Bulunduğuna Dair Kanun";
  const KALEMLER = [kalem(G, 1, YAPILMASI), kalem(G, 2, KHKLI), kalem(G, 3, SOZSUZ), kalem(G, 4, YONETMELIK), kalem(G, 5, UYGUN)];
  const RG: Record<string, [string, string[]]> = { "1": ["7601", ["4001", "4002"]], "2": ["7602", ["4003"]], "3": ["7603", ["4004"]], "5": ["7604", []] };
  const HEPSI = ["4001", "4002", "4003", "4004"];
  /** Eski sürümün bıraktığı kayıt: yeni alanları yoktur, metin hedefi kurulmamıştır. */
  const eskiAday = (sira: number, ad: string, o: Record<string, unknown> = {}) => hazirAday(`20261222-${sira}`, "kanun", ad, o);
  const ESKI_KUYRUK = [eskiAday(1, YAPILMASI), eskiAday(2, KHKLI, { hedefler: [{ t: "ad", ad: KHKLI }, { t: "no", no: "375", g: "khk" }] }), eskiAday(3, SOZSUZ)];

  const rgArsive = async (kalemler: readonly RGKalemi[]): Promise<void> => {
    for (const k of kalemler) await belgeYaz(ab, { belge: { kunye: k, mime: "text/plain", metin: k.baslik, ham_sha256: await sha256Hex(k.baslik), ham_b64: null, uyarilar: [] }, kaynak: "resmi_gazete", kaynak_kolu: "canli", tamlik: "kismi", alinma_zamani: "2026-12-23T00:30:00.000Z", vektorle: false });
  };
  /** Eski sürüm 25 Aralık'a dek okumuştur; özetinde kural sürümü yoktur. */
  const eskiHal = async (o: { kuyruk?: unknown[]; hatalar?: unknown; kalemler?: RGKalemi[] } = {}): Promise<void> => {
    await sonGunKoy("2026-12-25");
    await rgArsive(o.kalemler ?? KALEMLER);
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: o.kuyruk ?? ESKI_KUYRUK });
    if (o.hatalar !== undefined) await durumYaz(TAKIP_HATALAR_ADI, o.hatalar);
    await durumYaz(TAKIP_SON_OZET_ADI, { zaman: "2026-12-27T00:30:00.000Z", gun_ilk: null, gun_son: null, istek: 0, guncellenen: 0, bekleyen: 0, uyarilar: {} });
    for (const no of HEPSI) await arsiveKoy(bedestenKunyesi({ id: `k${no}`, no, ad: `Sentetik ${no} Kanunu`, rg: "2001-01-01" }));
  };
  type Fihrist = (g: Govde) => CagriSonucu | undefined;
  const geceKos = async (n: number, fihrist: Fihrist = () => undefined) => {
    const metni = async (sira: string) => {
      const [no, kanunlar] = RG[sira]!;
      const m = [`Kanun No. ${no}`, ...kanunlar.map((k, i) => `MADDE ${i + 1}- (1) 1/1/2001 tarihli ve ${k} sayılı Sentetik ${k} Kanununun 3 üncü maddesi değiştirilmiştir.`)].join("\n");
      return belgeYaniti(await htmlBelge(`<p>${m}</p>`, m));
    };
    // 7603'ün kendisi kaynaktadır; Resmî Gazete metnine pay kalmayan gecede değiştirdiği kanun oradan okunur.
    const kendisi = "MADDE 1- Kuruluş.\nMADDE 9- (1/1/2001 tarihli ve 4004 sayılı Sentetik 4004 Kanunu ile ilgili olup yerine işlenmiştir.)";
    const kendisiYaniti = belgeYaniti(await htmlBelge(`<p>${kendisi}</p>`, kendisi));
    const YENI = "YENI (Değişik: 22/12/2026-7601/1 md.) (Değişik: 22/12/2026-7602/1 md.) (Değişik: 22/12/2026-7603/1 md.)";
    const yeniYaniti = belgeYaniti(await htmlBelge(`<p>${YENI}</p>`, YENI));
    const metinler = Object.fromEntries(await Promise.all(Object.keys(RG).map(async (s) => [s, await metni(s)] as const)));
    return duzeltmeGecesi(n, {
      kanunlar: HEPSI,
      adlar: [bedestenKunyesi({ id: "k7603", no: "7603", ad: SOZSUZ.slice(5), rg: G })],
      ek: (b) =>
        b
          .ayarla("bedesten/mevzuat_metni", (g) => (g.mevzuat_id === "k7603" ? kendisiYaniti : yeniYaniti))
          .ayarla("resmi_gazete/fihrist", (g) => fihrist(g) ?? fihristYaniti(g.gun === G && g.mukerrer === undefined ? KALEMLER : [kalem(g.gun, 1, `Sentetik Duyuru ${g.gun}`, { mukerrer: g.mukerrer ?? null })]))
          .ayarla("resmi_gazete/kalem_getir", (g) => metinler[/-(\d)\.htm/.exec(g.url as string)![1]!]!),
    });
  };
  const okunanGunler = (b: SahteBekci): string[] => b.cagrilar.filter((c) => c.islem === "fihrist").map((c) => `${c.govde.gun}${c.govde.mukerrer === undefined ? "" : `/M${c.govde.mukerrer}`}`);
  const metni = async (no: string) => (await sicakBelgeGetir(ab, `tr://kanun/${no}`))!.metin.slice(0, 4);
  const yenilenen = async (): Promise<string[]> => (await Promise.all(HEPSI.map(async (no) => ((await metni(no)) === "YENI" ? [no] : [])))).flat();
  const ozet = () => durumOku(TAKIP_SON_OZET_ADI);

  test("elle adım olmadan: «Yapılması Hakkında», «375 Sayılı KHK» ve son maddeleriyle değiştiren kanunun bütün kanunları yenilenir; gün bir kez okunur", async () => {
    await eskiHal();
    const okunan: string[] = [];
    for (let n = 7; n <= 14; n++) okunan.push(...okunanGunler((await geceKos(n)).b));
    expect(await yenilenen()).toEqual(HEPSI);
    expect(okunan.filter((g) => g < "2026-12-26")).toEqual([G]);
    expect(await ozet()).toMatchObject({ kural: 2, eski_gunler: [] });
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([]); // günün yeniden okunması eksik gün sayılmaz
  });

  test("eski sürüm kanunu kapatmış ya da bırakmış olsa da kalem arşivdeki başlığından bulunur; eski kayıtları silinir", async () => {
    const id = (n: number) => `rg:20261222-${n}`;
    await eskiHal({ kuyruk: [], hatalar: { sayac: { [id(3)]: { n: 2, gece: "2026-12-26" } }, atlanan: [id(3)], kesilen: [id(2)], bulunamayan: [{ id: id(1), gun: G }, { id: "rg:20261205-1", gun: "2026-12-05" }], gunler_yok: [], mukerrer_yok: [], disarida: [{ id: id(1), gun: G, nolar: ["4001"] }], islenmeyen: [{ id: id(2), gun: G, no: "4003", sha: "a" }] } });
    await geceKos(7);
    expect(await durumOku(TAKIP_HATALAR_ADI)).toMatchObject({ sayac: {}, atlanan: [], kesilen: [], bulunamayan: [{ id: "rg:20261205-1", gun: "2026-12-05" }], disarida: [], islenmeyen: [] });
    for (let n = 8; n <= 12; n++) await geceKos(n);
    expect(await yenilenen()).toEqual(HEPSI);
  });

  test("gün okunamazsa eski aday durur ve işlenmeye devam eder; okununca yenisi kurulur", async () => {
    await eskiHal({ kuyruk: [eskiAday(1, YAPILMASI, { hedefler: [{ t: "ad", ad: YAPILMASI }, { t: "no", no: "4002" }] })] });
    const bozuk: Fihrist = (g) => (g.gun === G ? { tamam: false, sebep: "ayristirma" } : undefined);
    for (let n = 7; n <= 8; n++) await geceKos(n, bozuk);
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261222-1"]);
    expect(await yenilenen()).toEqual(["4002"]);
    expect((await ozet()).eski_gunler).toEqual([{ gun: G, bilinen: [] }]);
    for (let n = 9; n <= 14; n++) await geceKos(n);
    expect(await yenilenen()).toEqual(HEPSI);
    expect((await ozet()).eski_gunler).toEqual([]);
  });

  test("yönetmelik ve tebliğ etkilenmez: kuyruktaki eski aday aynen kalır, kapanmış olan yeniden aday olmaz; bulunmuş uygun bulma kanunu da öyle", async () => {
    const tebligler = [hazirAday("20261222-9", "teblig", "Sentetik Gümrük Tebliği", { bul: 1 })];
    await arsiveKoy(bedestenKunyesi({ id: "t1", no: "1", ad: "Sentetik Gümrük Tebliği", tur: "TEBLIGLER" }));
    await arsiveKoy(bedestenKunyesi({ id: "y1", no: "2", ad: YONETMELIK, tur: "KKY" }));
    await eskiHal({ kuyruk: [...ESKI_KUYRUK, ...tebligler] });
    const { aranan } = await geceKos(7);
    expect(aranan).not.toContain(YONETMELIK);
    expect(aranan).not.toContain(UYGUN.slice(5));
    const kuyruk = await kuyruktakiler();
    expect(kuyruk.map((a) => a.id)).not.toContain("rg:20261222-4");
    expect(kuyruk.map((a) => a.id)).not.toContain("rg:20261222-5");
    expect(kuyruk.find((a) => a.id === "rg:20261222-9")).toMatchObject({ bul: 2, grup: "teblig" });
  });

  test("yalnız uygun bulma kanunu olan gün yeniden okunmaz; kanunu «bulunamadı» diye yazılmışsa okunur ve kaydı silinir", async () => {
    await eskiHal({ kuyruk: [], kalemler: [kalem(G, 5, UYGUN)] });
    expect(okunanGunler((await geceKos(7)).b)).toEqual(["2026-12-26"]);
    await temizle();
    await eskiHal({ kuyruk: [], kalemler: [kalem(G, 5, UYGUN)], hatalar: { bulunamayan: [{ id: "rg:20261222-5", gun: G }] } });
    expect(okunanGunler((await geceKos(7)).b)).toContain(G);
    expect(await bulunamayanlar()).toEqual([]);
  });

  test("birikmiş günler gecelik paya sığar: yeni gün önce gelir, kalem metnine iki istek kalır, her gün bir kez okunur", async () => {
    const gunler = Array.from({ length: 12 }, (_, i) => gunEkle("2026-12-02", i));
    await eskiHal({ kuyruk: [], kalemler: gunler.map((g) => kalem(g, 1, `Sentetik ${g} Kanunu`)) });
    const okunan: string[] = [];
    for (let n = 7; n <= 16; n++) {
      const g = okunanGunler((await geceKos(n)).b);
      expect(g[0]).toBe(gunEkle("2026-12-20", n - 1));
      expect(g.length).toBeLessThanOrEqual(3);
      okunan.push(...g.slice(1));
    }
    expect(okunan).toEqual(gunler);
  });

  test("gün sırasını beklerken metni yeni kurallarla okunan kanun baştan kurulmaz", async () => {
    await eskiHal({ kuyruk: [eskiAday(1, YAPILMASI, { kanun_no: "7601", hedefler: [{ t: "metin", kalem: KALEMLER[0] }] })] });
    const bozuk: Fihrist = (g) => (g.gun === G ? { tamam: false, sebep: "ayristirma" } : undefined);
    await geceKos(7, bozuk);
    expect((await ozet()).eski_gunler).toEqual([{ gun: G, bilinen: ["rg:20261222-1"] }]);
    const aranan: string[] = [];
    for (let n = 8; n <= 12; n++) aranan.push(...(await geceKos(n)).nolar);
    expect(aranan.filter((no) => no === "4001" || no === "4002")).toEqual([]); // ilk gece yenilendi
    expect(await yenilenen()).toEqual(HEPSI);
  });

  test("mükerreri düşen eski günün o sayısı eski gün olarak bekler; eski tavanın dışında kalan mükerrer okunmamış sayılır", async () => {
    const m = (sayi: number, sira: number, ad: string) => kalem(G, sira, ad, { mukerrer: sayi });
    await eskiHal({ kuyruk: [], kalemler: [m(1, 1, SOZSUZ), m(2, 1, YONETMELIK)] });
    let saglam = false;
    const f: Fihrist = (g) => {
      if (g.gun !== G) return undefined;
      if (g.mukerrer === undefined) return fihristYaniti([kalem(G, 1, "Sentetik Duyuru")], ["mukerrer_sayi_var:1,2,3"]);
      if (g.mukerrer === 1) return saglam ? fihristYaniti([m(1, 1, SOZSUZ)]) : { tamam: false, sebep: "http_503" };
      return fihristYaniti([g.mukerrer === 2 ? m(2, 1, YONETMELIK) : m(3, 1, "7605 Sentetik Üçüncü Mükerrer Kanunu")]);
    };
    await geceKos(7, f);
    expect((await ozet()).eski_gunler).toEqual([{ gun: G, sayi: 1, bilinen: [] }]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi).toEqual([{ gun: G, sayi: 3 }]);
    saglam = true;
    await geceKos(8, f);
    await geceKos(9, f);
    expect((await kuyruktakiler()).map((a) => a.id)).toEqual(["rg:20261222M3-1"]); // ilk mükerrerin kanunu baştan kuruldu ve sonuçlandı, ikincinin yönetmeliğine dokunulmadı
    expect(await yenilenen()).toContain("4004");
    expect([(await ozet()).eski_gunler, (await durumOku(TAKIP_HATALAR_ADI)).gunler_okunamadi]).toEqual([[], []]);
  });

  test("arşiv sorgusu düşerse gece sürer, geçiş ertesi gece yapılır", async () => {
    await eskiHal();
    const asil = ab.env.ARSIV_SICAK;
    const bozukDb = new Proxy(asil, {
      get: (t, ad) => {
        const deger = Reflect.get(t, ad, t) as unknown;
        if (ad !== "prepare") return typeof deger === "function" ? (deger as () => unknown).bind(t) : deger;
        return (sql: string) => {
          if (sql.includes("json_extract") && sql.includes("tur = 'rg'")) throw new Error("sahte_d1_hatasi");
          return t.prepare(sql);
        };
      },
    });
    const once = ab;
    ab = sahteBaglam({ env: Object.create(ab.env, { ARSIV_SICAK: { value: bozukDb, enumerable: true } }) as Env, saat: () => SIMDI });
    const { sonuc } = await geceKos(7);
    expect(sonuc.uyarilar).toContain("takip_eski_gunler_okunamadi");
    expect(await ozet()).not.toHaveProperty("kural");
    ab = once;
    for (let n = 8; n <= 14; n++) await geceKos(n);
    expect(await yenilenen()).toEqual(HEPSI);
  });

  test("gece yarıda kalırsa okunan eski gün kapanmış sayılmaz", async () => {
    await eskiHal();
    const asil = ab.env.ARSIV_SICAK;
    const bozukDb = new Proxy(asil, {
      get: (t, ad) => {
        const deger = Reflect.get(t, ad, t) as unknown;
        if (ad !== "prepare") return typeof deger === "function" ? (deger as () => unknown).bind(t) : deger;
        return (sql: string) => {
          if (!sql.startsWith("INSERT INTO is_durumu")) return t.prepare(sql);
          return { bind: (...x: unknown[]) => { if (x[0] === TAKIP_BEKLEYEN_ADI) throw new Error("sahte_d1_hatasi"); return t.prepare(sql).bind(...x); } };
        };
      },
    });
    const once = ab;
    ab = sahteBaglam({ env: Object.create(ab.env, { ARSIV_SICAK: { value: bozukDb, enumerable: true } }) as Env, saat: () => SIMDI });
    const { sonuc } = await geceKos(7);
    expect(sonuc.uyarilar).toContain("takip_beklenmeyen_hata");
    ab = once;
    for (let n = 8; n <= 14; n++) await geceKos(n);
    expect(await yenilenen()).toEqual(HEPSI);
  });

  test("yeni kurulumda geçiş yoktur; eski sürüme dönülüp yeniden yayımlanırsa geçiş yinelenir", async () => {
    await geceKos(1);
    expect(await ozet()).toMatchObject({ kural: 2, eski_gunler: [] });
    await temizle();
    await eskiHal();
    for (let n = 7; n <= 9; n++) await geceKos(n);
    await durumYaz(TAKIP_SON_OZET_ADI, { zaman: "2026-12-30T00:30:00.000Z", uyarilar: {} }); // eski kod özeti baştan yazar
    expect(okunanGunler((await geceKos(10)).b)).toContain(G);
  });
});

describe("y-2: CBK ya da KHK değiştiren kararname, arşivdeki belgeyi yeniler", () => {
  const BASLIK = "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 191)";
  const KENDI = "rg:20261220-1";
  const CBK1 = bedestenKunyesi({ id: "k1", no: "1", ad: "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi", tur: "CB_KARARNAME", rg: null });
  const RG = "Kararname Numarası: 191\nMADDE 1- (1) 10/7/2018 tarihli ve 30474 sayılı Resmî Gazete'de yayımlanan 1 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin 97 nci maddesi yürürlükten kaldırılmıştır.";
  const NOTLU = "MADDE 97- (Mülga:RG-20/12/2026-33113-CK-191/1 md.)";
  const metni = async (kimlik = belgeKimligi(CBK1)) => (await sicakBelgeGetir(ab, kimlik))!.metin;
  beforeEach(async () => {
    await sonGunKoy("2026-12-19");
    await arsiveKoy(CBK1);
  });

  test("değiştirilen CBK numarasıyla, kendi türünde aranır ve yenilenir; kararname kayıtsız kapanır", async () => {
    const { b } = await duzeltmeGecesi(1, { basliklar: [BASLIK], rgMetni: RG, kanunlar: ["1"], kanun: NOTLU });
    expect(b.cagrilar.filter((c) => c.govde.mevzuat_no !== undefined).map((c) => c.govde)).toEqual([{ mevzuat_no: "1", turler: ["CB_KARARNAME"], boyut: 5 }]);
    expect(await metni()).toContain("CK-191/1 md.");
    for (let n = 2; n <= 4; n++) await duzeltmeGecesi(n, { rgMetni: RG, kanunlar: ["1"], kanun: NOTLU });
    expect([await kuyruktakiler(), await bulunamayanlar()]).toEqual([[], []]);
  });

  test("kaynak değişikliği işlemediyse kuyrukta `cbk` ile, kanun numarası olmadan bekler; notsuz işlenen değişiklik sonraki bakışta metnin değişmesinden anlaşılır", async () => {
    await duzeltmeGecesi(1, { basliklar: [BASLIK], rgMetni: RG, kanunlar: ["1"], kanun: "MADDE 97- Eski hüküm, biçimi başka." });
    const [aday] = await kuyruktakiler();
    expect(aday).toMatchObject({ id: KENDI, kararname_no: "191", hedefler: expect.arrayContaining([{ t: "no", no: "1", g: "cbk", yeniden: "2026-12-22", yenilendi: true }]) });
    expect(aday).not.toHaveProperty("kanun_no"); // `mevzuat_takip` onu «191 sayılı Kanun» diye okurdu
    for (let n = 2; n <= 3; n++) await duzeltmeGecesi(n, { rgMetni: RG, kanunlar: ["1"], kanun: "MADDE 97- Eski hüküm, biçimi başka." });
    expect((await kuyruktakiler()).map((a) => a.hedefler)).toEqual([[{ t: "no", no: "1", g: "cbk", yeniden: "2026-12-24", yenilendi: true }]]);
    await duzeltmeGecesi(4, { rgMetni: RG, kanunlar: ["1"], kanun: "Cetvel: yeni kadrolar." });
    expect([await kuyruktakiler(), await metni()]).toEqual([[], "Cetvel: yeni kadrolar."]);
  });

  test("başlığı değişiklik demeyen kararnamenin son maddeleri de okunur: 3 sayılı CBK ve 375 sayılı KHK yenilenir", async () => {
    const rgMetni = "Kararname Numarası: 192\nMADDE 1- (1) Kurum kurulmuştur.\nMADDE 9- (1) 3 sayılı Üst Kademe Kamu Yöneticileri ile Kamu Kurum ve Kuruluşlarında Atama Usûllerine Dair Cumhurbaşkanlığı Kararnamesinin eki cetvele satır eklenmiştir.\nMADDE 10- (1) 27/6/1989 tarihli ve 375 sayılı Kanun Hükmünde Kararnamenin ek 28 inci maddesi değiştirilmiştir.";
    const { b } = await duzeltmeGecesi(1, { basliklar: ["Sentetik Başkanlığın Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi"], rgMetni, kanunlar: ["3", "375"], kanun: "MADDE 1- (Değişik:RG-20/12/2026-33113-CK-192/9 md.)" });
    expect(b.cagrilar.filter((c) => c.govde.mevzuat_no !== undefined).map((c) => [c.govde.mevzuat_no, c.govde.turler])).toEqual([["3", ["CB_KARARNAME"]], ["375", ["KHK"]]]);
  });

  // Kararnamenin notu her zaman yazılmaz: ilk bakışta yenilenen metin değişikliği taşıyor olabilir, «kaynak işlemedi» denemez.
  test("metni ilk bakışta yenilenen notsuz kararname son bakışta «işlenmeyen» sayılmaz; metni hiç değişmeyen sayılır", async () => {
    const NOTSUZ = "Cetvel: kadrolar.";
    const son = async (ilkMetin: string): Promise<any> => {
      await temizle();
      await sonGunKoy("2026-12-19");
      await arsiveKoy(CBK1, ilkMetin);
      let uyarilar: string[] = [];
      for (let n = 1; n <= 31; n++) uyarilar = [...uyarilar, ...(await duzeltmeGecesi(n, { basliklar: [BASLIK], rgMetni: RG, kanunlar: ["1"], kanun: NOTSUZ })).sonuc.uyarilar];
      expect((await kuyruktakiler()).flatMap((a) => a.hedefler).filter((h) => h.t === "no")).toEqual([]);
      const h = await durumOku(TAKIP_HATALAR_ADI);
      return { islenmeyen: (h?.islenmeyen ?? []).map((x: Govde) => [x.no, x.g]), anlasilamayan: h?.anlasilamayan ?? [], uyarilar: uyarilar.filter((u) => /islenmeyen|notsuz/.test(u)) };
    };
    // kayıtsız kapanmaz: değişikliğin metne işlenip işlenmediği anlaşılamamıştır
    expect(await son("Eski cetvel.")).toEqual({ islenmeyen: [], anlasilamayan: [{ id: KENDI, gun: "2026-12-20", acilis: "2027-01-19", no: "1", sha: expect.stringMatching(/^[0-9a-f]{64}$/), g: "cbk", degistiren: "191" }], uyarilar: ["takip_kararname_notsuz"] });
    expect(await son(NOTSUZ)).toEqual({ islenmeyen: [["1", "cbk"]], anlasilamayan: [], uyarilar: ["takip_islenmeyen"] });
  }, 60_000);

  describe("işlenip işlenmediği anlaşılamayan kararname değişikliğinin kaydı", () => {
    const KAYIT = { id: "rg:20261101-1", gun: "2026-11-01", no: "1", sha: "a".repeat(64), g: "cbk", degistiren: "188" };
    const kalanlar = async (): Promise<string[]> => ((await durumOku(TAKIP_HATALAR_ADI)).anlasilamayan as { id: string }[]).map((x) => x.id);
    /** Aynı kararnameyi değiştiren 191 sayılı kararname yayımlanır: metni yeniden okunur. */
    const yenidenOkunan = async (kanun: string, kayitlar: unknown[]): Promise<string[]> => {
      await durumYaz(TAKIP_HATALAR_ADI, { anlasilamayan: kayitlar });
      await duzeltmeGecesi(1, { basliklar: [BASLIK], rgMetni: RG, kanunlar: ["1"], kanun });
      return kalanlar();
    };

    test("metin sonradan o kararnamenin notunu taşırsa düşer, yalnız başka değişiklikle yenilendiyse durur", async () => {
      expect(await yenidenOkunan(NOTLU, [KAYIT])).toEqual([KAYIT.id]);
      await temizle();
      await sonGunKoy("2026-12-19");
      await arsiveKoy(CBK1);
      const oburleri = [{ ...KAYIT, id: "rg:20261101-2", no: "3" }, { ...KAYIT, id: "rg:20261101-3", g: "khk" }, { ...KAYIT, id: "rg:20261101-4", degistiren: undefined }];
      expect(await yenidenOkunan(`${NOTLU}\nMADDE 98- (Değişik:RG-1/11/2026-33060-CK-188/2 md.) Yeni hüküm.`, [KAYIT, ...oburleri])).toEqual(oburleri.map((x) => x.id)); // başka belge, başka tür, numarası bilinmeyen kararname
    });

    test("alanı olmayan eski satır boş listedir, tanınmayan kayıt atılır", async () => {
      const islenmeyen = [{ id: "rg:20261218-4", gun: "2026-12-18", no: "6098", sha: "a" }];
      await durumYaz(TAKIP_HATALAR_ADI, { islenmeyen });
      await duzeltmeGecesi(1, { basliklar: [BASLIK], rgMetni: "MADDE 1- Numarasız." });
      expect(await durumOku(TAKIP_HATALAR_ADI)).toMatchObject({ islenmeyen, anlasilamayan: [] });
      await temizle();
      await sonGunKoy("2026-12-19");
      await arsiveKoy(CBK1);
      const dusen = { ...KAYIT, id: "rg:20261101-5", degistiren: "191" }; // satır yeniden yazılsın
      expect(await yenidenOkunan(NOTLU, ["x", null, { id: "rg:1" }, { ...KAYIT, gun: "dün" }, KAYIT, dusen])).toEqual([KAYIT.id]);
    });

    test("açıldığı gün satır yeniden yazılınca durur; gün olmayan değer atılır, kayıt kalır", async () => {
      const dusen = { ...KAYIT, id: "rg:20261101-5", degistiren: "191" };
      await yenidenOkunan(NOTLU, [{ ...KAYIT, acilis: "2026-12-01" }, { ...KAYIT, id: "rg:20261101-2", acilis: "dün" }, dusen]);
      expect((await durumOku(TAKIP_HATALAR_ADI)).anlasilamayan).toEqual([{ ...KAYIT, acilis: "2026-12-01" }, { ...KAYIT, id: "rg:20261101-2" }]);
    });
  });

  test("kaynak hatasıyla atlanan CBK hedefi türüyle kayda geçer", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "cbk", BASLIK, { bulundu: true, hedefler: [{ t: "no", no: "1", g: "cbk" }] }), hazirAday("20261220-2", "kanun", "Sentetik Bir Kanun")] });
    for (let n = 1; n <= 3; n++) await duzeltmeGecesi(n, { ek: (b) => b.ayarla("bedesten/mevzuat_ara", (g) => (g.mevzuat_no === "1" ? { tamam: false, sebep: "zaman_asimi" } : araYaniti())) });
    expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([{ id: KENDI, gun: "2026-12-20", nolar: ["cbk:1"] }]);
  });
});

describe("okundu: kuyruktaki kanunun metninin okunup ayrıştırıldığı kayıtta yazar (mevzuat şeridiyle sözleşme)", () => {
  const AD = "Sentetik İklim Kanunu";
  const ID = "rg:20261220-1";
  const aday = async (): Promise<Govde> => (await kuyruktakiler()).find((a) => a.id === ID)!;
  const degistiren = "Kanun No. 7603\nMADDE 9- (1) 4101 sayılı Kanunun 5 inci maddesi değiştirilmiştir.";
  const degistirmeyen = "Kanun No. 7603\nMADDE 1- (1) Bu Kanunun amacı sentetiktir.";
  beforeEach(() => sonGunKoy("2026-12-19"));

  test.each([
    ["adı değişiklik demeyen, hedef çıkan", `7603 ${AD}`, degistiren],
    ["adı değişiklik demeyen, hiçbir şey değiştirmeyen", `7603 ${AD}`, degistirmeyen],
    ["torba, hedef çıkan", "7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", degistiren],
    ["torba, değiştirdiği anlaşılamayan", "7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", degistirmeyen],
  ])("%s kanunun okunan metni yazılır, sonraki gece korunur", async (_ad, baslik, rgMetni) => {
    await duzeltmeGecesi(1, { basliklar: [baslik], rgMetni });
    expect(await aday()).toMatchObject({ okundu: true });
    await duzeltmeGecesi(2, {});
    expect(await aday()).toMatchObject({ okundu: true });
  });

  test("Resmî Gazete metni okunamasa da kanunun kaynaktaki kendi metni okununca yazılır", async () => {
    const o = { kanunlar: ["4101"], adlar: [bedestenKunyesi({ id: "k7603", no: "7603", ad: AD })], kanun: "MADDE 9- (1/1/2001 tarihli ve 4101 sayılı Sentetik 4101 Kanunu ile ilgili olup yerine işlenmiştir.)" };
    await duzeltmeGecesi(1, { basliklar: [`7603 ${AD}`], rgMetni: { tamam: false, sebep: "zaman_asimi" }, ...o });
    expect(await aday()).toMatchObject({ okundu: true, taranan: ["kanun:4101"] });
  });

  test.each<[string, CagriSonucu]>([
    ["zaman aşımı", { tamam: false, sebep: "zaman_asimi" }],
    ["ayrıştırılamayan", { tamam: false, sebep: "ayristirma" }],
    ["boş (resim)", { tamam: true, veri: { kunye: null, mime: "application/pdf", metin: " ", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] } }],
    ["sayfaları resim olan", { tamam: true, veri: { kunye: null, mime: "application/pdf", metin: "Sayfa 1", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [GOVDE_RESIM_UYARISI] } }],
  ])("%s metin okunmuş sayılmaz", async (_ad, rgMetni) => {
    for (const baslik of [`7603 ${AD}`, "7603 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"]) {
      await temizle();
      await sonGunKoy("2026-12-19");
      await duzeltmeGecesi(1, { basliklar: [baslik], rgMetni });
      expect(await aday()).toBeDefined();
      expect(await aday()).not.toHaveProperty("okundu");
    }
  });

  describe("sayfalarının bir kısmı resim olan metin", () => {
    const TORBA = "7620 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const OKUNAN = "Kanun No. 7620\nMADDE 1- (1) 4101 sayılı Kanunun 2 nci maddesi değiştirilmiştir.";
    const kismi = async (metin = OKUNAN): Promise<CagriSonucu> => ({ tamam: true, veri: { ...(await htmlBelge(`<p>${metin}</p>`, metin)), uyarilar: [GOVDE_RESIM_UYARISI] } });
    const NOTLU = "MADDE 2- (1) (Değişik: 18/12/2026-7620/1 md.) Yeni hüküm.";
    const KENDISI = bedestenKunyesi({ id: "k7620", no: "7620", ad: TORBA.slice(5), rg: "2026-12-20" });

    test("değiştirdiği görülen kanun işlenip kapanırken kayda geçer; öbür değiştirdikleri bilinmiyordur", async () => {
      for (let n = 1; n <= 3; n++) await duzeltmeGecesi(n, { basliklar: [TORBA], rgMetni: await kismi(), kanunlar: ["4101"], adlar: [KENDISI], kanun: NOTLU });
      expect(await kuyruktakiler()).toEqual([]);
      expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
    });

    test("sonradan bütünüyle okunan kanunun kaydı silinir", async () => {
      const o = { kanunlar: ["4101"], adlar: [bedestenKunyesi({ id: "k7603", no: "7603", ad: AD })], kanun: "MADDE 9- (1/1/2001 tarihli ve 4101 sayılı Sentetik 4101 Kanunu ile ilgili olup yerine işlenmiştir.)" };
      await duzeltmeGecesi(1, { basliklar: [`7603 ${AD}`], rgMetni: await kismi(degistirmeyen), adlar: [] });
      expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
      await duzeltmeGecesi(2, { rgMetni: await kismi(degistirmeyen), ...o });
      expect((await durumOku(TAKIP_HATALAR_ADI)).bulunamayan).toEqual([]);
    });

    describe("torbanın bütün metni kaynakta bulunursa", () => {
      const YERINE = (no: string) => `MADDE ${no.slice(-1)}- (1/1/2001 tarihli ve ${no} sayılı Sentetik ${no} Kanunu ile ilgili olup yerine işlenmiştir.)`;
      const BUTUN = [YERINE("4101"), YERINE("4102")].join("\n\n");
      /** `kendi`: torbanın kaynaktaki metni; verilmezse kaynak onu daha bilmiyor. */
      const gecesi = async (n: number, { kendi, rg = OKUNAN, eksik = false }: { kendi?: string; rg?: string; eksik?: boolean } = {}) => {
        const [notlu, tam] = [belgeYaniti(await htmlBelge(`<p>${NOTLU}</p>`, NOTLU)), kendi === undefined ? null : await htmlBelge(`<p>${kendi}</p>`, kendi)];
        const ek = (b: SahteBekci) => void b.ayarla("bedesten/mevzuat_metni", (g) => (g.mevzuat_id === "k7620" ? { tamam: true, veri: { ...tam, uyarilar: eksik ? [GOVDE_RESIM_UYARISI] : [] } } : notlu));
        const { b, nolar } = await duzeltmeGecesi(n, { ...(n === 1 ? { basliklar: [TORBA] } : {}), rgMetni: await kismi(rg), kanunlar: ["4101", "4102"], adlar: kendi === undefined ? [] : [KENDISI], ek });
        return { nolar, rgMetni: b.cagrilar.filter((c) => c.islem === "kalem_getir").length, kendisi: b.cagrilar.filter((c) => c.govde.mevzuat_id === "k7620").length };
      };
      const kayitlar = async () => (await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? [];

      test("sonradan bulununca öbür değiştirdikleri ondan çıkarılır, görülmüş olan yeniden istenmez, kayıt kalkar", async () => {
        expect(await gecesi(1)).toMatchObject({ nolar: ["4101"], rgMetni: 1 });
        expect(await kayitlar()).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
        expect(await gecesi(2, { kendi: BUTUN })).toEqual({ nolar: ["4102"], rgMetni: 0, kendisi: 1 }); // metin bir kez, zaten arşive alınırken okunur
        expect([await kayitlar(), await kuyruktakiler()]).toEqual([[], []]);
        expect((await sicakBelgeGetir(ab, "tr://kanun/4102"))!.metin).toContain("7620");
        expect((await durumOku(TAKIP_HATALAR_ADI))?.disarida ?? []).toEqual([]);
      });

      test.each<[string, string[], string[]]>([
        ["işlenmiş olan yeniden istenmez", ["4101", "4102", "4103"], ["4102"]],
        ["kaynakta bulunamayan yine denenir", ["4101", "4102"], ["4102", "4103"]],
      ])("başlığın söylediği hedef: %s", async (_ad, ilkGece, beklenen) => {
        const baslik = "7620 Bazı Kanunlar ile 4103 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
        const butun = [YERINE("4101"), YERINE("4102"), YERINE("4103")].join("\n\n");
        const [notlu, tam] = [belgeYaniti(await htmlBelge(`<p>${NOTLU}</p>`, NOTLU)), await htmlBelge(`<p>${butun}</p>`, butun)];
        const ek = (b: SahteBekci) => void b.ayarla("bedesten/mevzuat_metni", (g) => (g.mevzuat_id === "k7620" ? { tamam: true, veri: { ...tam, uyarilar: [] } } : notlu));
        const ilk = await duzeltmeGecesi(1, { basliklar: [baslik], rgMetni: await kismi(), kanunlar: ilkGece, adlar: [], ek });
        expect(ilk.nolar).toContain("4103");
        const iki = await duzeltmeGecesi(2, { rgMetni: await kismi(), kanunlar: ["4101", "4102", "4103"], adlar: [{ ...KENDISI, ad: baslik.slice(5) }], ek });
        expect([...iki.nolar].sort()).toEqual(beklenen);
      });

      test("okunan sayfalar hiçbir şey söylemese de", async () => {
        expect(await gecesi(1, { rg: "Kanun No. 7620\nMADDE 1- (1) Sayfa." })).toMatchObject({ nolar: [] });
        expect(await kayitlar()).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
        expect((await gecesi(2, { kendi: BUTUN })).nolar).toEqual(["4101", "4102"]);
        expect([await kayitlar(), await kuyruktakiler()]).toEqual([[], []]);
      });

      test("Resmî Gazete metninden önce okunduysa arşivdeki metin kullanılır: aynı gece ve önceki gece", async () => {
        expect((await gecesi(1, { kendi: BUTUN })).nolar.sort()).toEqual(["4101", "4102"]);
        expect([await kayitlar(), await kuyruktakiler()]).toEqual([[], []]);

        await temizle();
        await sonGunKoy("2026-12-20");
        await arsiveKoy(KENDISI, BUTUN);
        await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [hazirAday("20261220-1", "kanun", TORBA, { kanun_no: "7620", bulundu: true, hedefler: [{ t: "metin", kalem: kalem("2026-12-20", 1, TORBA) }] })] });
        const { nolar, kendisi } = await gecesi(2);
        expect([nolar.sort(), kendisi]).toEqual([["4101", "4102"], 0]);
        expect([await kayitlar(), await kuyruktakiler()]).toEqual([[], []]);
      });

      test.each<[string, Parameters<typeof gecesi>[1]]>([
        ["neyi değiştirdiğini söylemiyorsa", { kendi: "MADDE 1- (1) Bu Kanun yayımı tarihinde yürürlüğe girer." }],
        ["kendisi de eksikse", { kendi: BUTUN, eksik: true }],
      ])("%s kayıt kalır", async (_ad, o) => {
        await gecesi(1);
        expect((await gecesi(2, o)).nolar).toEqual([]);
        expect(await kayitlar()).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
      });

      test("arşivde aynı numarayla duran başka adlı kanun torbanın kendisi sayılmaz", async () => {
        await arsiveKoy(bedestenKunyesi({ id: "k7620", no: "7620", ad: "Başka Bir Kanun", rg: "2026-12-20" }), BUTUN);
        expect((await gecesi(1)).nolar).toEqual(["4101"]);
        expect(await kayitlar()).toEqual([{ id: ID, gun: "2026-12-20", metin: true }]);
      });
    });

    test("uygun bulma kanununda kayıt açılmaz: başka kanun değiştirmez, ekindeki anlaşma çoğu kez resimdir", async () => {
      await duzeltmeGecesi(1, { basliklar: ["7621 Örnek Anlaşmanın Onaylanmasının Uygun Bulunduğuna Dair Kanun"], rgMetni: await kismi("Kanun No. 7621\nMADDE 1- (1) Anlaşmanın onaylanması uygun bulunmuştur.") });
      expect((await durumOku(TAKIP_HATALAR_ADI))?.bulunamayan ?? []).toEqual([]);
    });
  });

  test("metni hiç istenmeyen ve eski biçimli kayıtta yoktur; yalnız `true` okunur", async () => {
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [1, 2, 3].map((n) => hazirAday(`20261219-${n}`, "kanun", `Sentetik ${n}. Kanun`, n === 1 ? {} : { okundu: n === 2 ? true : "evet" })) });
    await duzeltmeGecesi(1, {});
    expect((await kuyruktakiler()).map((a) => a.okundu)).toEqual([undefined, true, undefined]);
  });
});
