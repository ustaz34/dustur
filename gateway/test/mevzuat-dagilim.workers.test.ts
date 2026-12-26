// `mevzuat_getir` → `karar_dagilimi` (tam sayım planı, Görev 8): tek kanun maddesinin yanıtında, o maddeyi anan kararların sayısı. Yerel R2, D1 ve KV üzerinde; ağ yoktur.
//
// Kanun numaraları, adları ve tertipleri gerçektir; kanun metinleri ve karar kayıtları sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { trKaynaginiOku } from "../src/araclar/kaynak";
import { mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import type { KararKaydi } from "../src/arsiv/sayim/karar-kaydi";
import { sayimOnbelleginiBosalt } from "../src/arsiv/sayim/oku";
import { GUNCEL_ANAHTARI, kovaAdi, kovaNo, surumYolu } from "../src/arsiv/sayim/surum";
import { KAPSAM_SINIRLARI } from "../src/arsiv/sayim/toplama";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import type { Env } from "../src/env";
import type { FederasyonBaglami } from "../src/federasyon";
import { KAYNAKTA_OLMAYAN_ADAS, KAYNAKTA_ORTAK_NOLAR } from "../src/ortak-numarali-kanunlar";
import { MaddeDugumu, MevzuatKunye, SONUC_TURLERI, type CagriSonucu, type KararDagilimi, type SonucTuru } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { BUTUN_KAYNAKLAR, isaretYaz, surumYaz } from "./arsiv/sayim/surum-ornek";
import { kanun, sahteBaglam, temizle, yazBelge } from "./arsiv/sicak-ortak";
import aktifJson from "./manifestler/aktif.json";
import { yasakSozBul } from "./yardimci/yasak-sozler";

const R2 = env.ARSIV_PAKET;
const SURUM = "2027-01";

// --- düzen -------------------------------------------------------------------------------------------------------------------

const bekleyenler: Promise<unknown>[] = [];
let gunlukler: string[];
/** Verilirse her R2 paketi okumasından önce beklenir: hata fırlatır ya da hiç bitmez. */
let paketEngeli: ((anahtar: string) => Promise<void> | undefined) | undefined;
let paketOkumasi: number;

const paket = {
  get: async (anahtar: string, secenek?: R2GetOptions) => {
    paketOkumasi++;
    await paketEngeli?.(anahtar);
    return await R2.get(anahtar, secenek as R2GetOptions);
  },
  put: (anahtar: string, deger: string | Uint8Array) => R2.put(anahtar, deger),
};
const ab = sahteBaglam({ env: Object.create(env, { ARSIV_PAKET: { value: paket, enumerable: true } }) as Env });

/** Kaynak yanıtı önbelleği: önceki çağrının kayıtları sonrakinin kaynağı yerine geçmesin. */
async function yanitOnbelleginiBosalt(): Promise<void> {
  await Promise.all(bekleyenler.splice(0));
  for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
}

beforeEach(async () => {
  await temizle();
  sayimOnbelleginiBosalt();
  paketEngeli = undefined;
  paketOkumasi = 0;
  gunlukler = [];
  vi.spyOn(console, "log").mockImplementation((satir: unknown) => void gunlukler.push(String(satir)));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(async () => {
  await yanitOnbelleginiBosalt();
  expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  for (;;) {
    const l = await R2.list({ prefix: "sayim/", limit: 500 });
    if (l.objects.length === 0) break;
    await R2.delete(l.objects.map((x) => x.key));
  }
});

// --- kaynak ------------------------------------------------------------------------------------------------------------------

const kunye = (no: string, id: string, ad: string, tertip = "5", ek: Partial<MevzuatKunye> = {}): MevzuatKunye =>
  MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${id}`,
    mevzuat_no: no,
    ad,
    tur: "KANUN",
    tertip,
    rg_tarihi: null,
    rg_sayisi: null,
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`,
    tr_uri: tertip === "5" ? `tr://kanun/${no}` : null,
    ...ek,
  });
const mulga = (no: string, id: string, ad: string, tertip = "3", tur = "MULGA"): MevzuatKunye => kunye(no, id, ad, tertip, { tur, tr_uri: `tr://mulga/${no}` });

const TBK = kunye("6098", "102000", "TÜRK BORÇLAR KANUNU");
const HMK = kunye("6100", "102001", "HUKUK MUHAKEMELERİ KANUNU");
const IIK = kunye("2004", "102993", "İCRA VE İFLAS KANUNU", "3");
const DMK = kunye("657", "102924", "DEVLET MEMURLARI KANUNU");
const HARITA = kunye("657", "105418", "HARİTA GENEL MÜDÜRLÜĞÜ İLE İLGİLİ BAZI DÜZENLEMELER HAKKINDA KANUN", "3");
const BK = mulga("818", "335335", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");

/** `liste`: Bedesten'in madde listesindeki tek düğüm. `gov`: Bedesten metni düşüktür, metni mevzuat.gov.tr verir. */
type Kayit = { kunye: MevzuatKunye; maddeler: readonly string[]; gerekce?: string; liste?: { no: string; metin: string }; gov?: true };
const metni = ({ kunye: k, maddeler }: Kayit): string => [k.ad, ...maddeler.map((m) => (/^\d/.test(m) ? `Madde ${m} – ${k.ad}, ${m}. madde.` : m))].join("\n");

async function belge(metin: string): Promise<CagriSonucu> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin)));
  const ham_sha256 = Array.from(ozet, (b) => b.toString(16).padStart(2, "0")).join("");
  return { tamam: true, veri: { kunye: null, mime: "text/plain", metin, ham_sha256, ham_b64: null, uyarilar: [] } };
}

/** Bedesten `kayitlar`ı verir; `null` ise bütün kaynaklar düşüktür. */
function baglam(kayitlar: readonly Kayit[] | null, ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami {
  const cagir = async ({ kaynak, islem, govde }: CagriIstegi): Promise<CagriSonucu> => {
    const gov = kayitlar?.find((k) => k.gov);
    if (kaynak === "mevzuat_gov" && gov !== undefined) {
      const k = { ...gov.kunye, kaynak, kimlik: `mevzuat_gov:1.${gov.kunye.tertip}.${gov.kunye.mevzuat_no}` };
      return islem === "ara" ? { tamam: true, veri: { ogeler: [k], toplam: 1, uyarilar: [] } } : belge(metni(gov));
    }
    if (kayitlar === null || kaynak !== "bedesten" || (gov !== undefined && islem !== "mevzuat_ara")) return { tamam: false, sebep: "http_503" };
    const liste = kayitlar.find((k) => k.liste !== undefined)?.liste;
    if (islem === "madde_agaci" && liste !== undefined) {
      const dugum = MaddeDugumu.parse({ tip: "madde_dugumu", madde_id: "d1", madde_no: liste.no, baslik: `Madde No: ${liste.no}` });
      return { tamam: true, veri: { ogeler: [dugum], toplam: 1, uyarilar: [] } };
    }
    if (islem === "madde_getir" && liste !== undefined) return belge(liste.metin);
    const kaydi = (id: unknown): Kayit | undefined => kayitlar.find((k) => k.kunye.kimlik === `bedesten_mevzuat:${String(id)}` || k.kunye.gerekce_id === id);
    const g = govde as Record<string, string>;
    if (islem === "mevzuat_ara") return { tamam: true, veri: { ogeler: kayitlar.map((k) => k.kunye), toplam: kayitlar.length, uyarilar: [] } };
    if (islem === "mevzuat_metni") return belge(metni(kaydi(g["mevzuat_id"])!));
    if (islem === "gerekce_getir") return belge(kaydi(g["gerekce_id"])!.gerekce!);
    return { tamam: false, sebep: "http_404" };
  };
  return {
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir, durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) }),
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv: ab,
    ...ek,
  };
}

async function getir(kayitlar: readonly Kayit[] | null, girdi: Record<string, unknown>, ek: Partial<FederasyonBaglami> = {}): Promise<Zarf> {
  await yanitOnbelleginiBosalt();
  const zarf = await mevzuatGetirZarfi(baglam(kayitlar, ek), girdi);
  expect(Zarf.parse(zarf)).toEqual(zarf); // sözleşmeye uyar
  return zarf;
}

// --- sayım -------------------------------------------------------------------------------------------------------------------

const karar = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
  tur: "onama",
  tarih: "2021-05-04",
  mahkeme: "yargitay",
  daire: "3-hukuk-dairesi",
  karsi_oy: false,
  maddeler: [],
  usul: [],
  degistiren: [],
  suc: [],
  eski_kanun_olabilir: [],
  karsi_oy_maddeler: [],
  acilmayan_aralik: 0,
  eski_kanun_atildi: 0,
  kabul_yili_denetlenmedi: 0,
  baglanamayan_madde: 0,
  yeri_bulunamayan: 0,
  atif_kesildi: false,
  ...ek,
});
const KARARLAR: KararKaydi[] = [
  karar({ maddeler: ["6098/352", "2004/67"] }),
  karar({ maddeler: ["6098/352", "2004/67", "657/5"], tur: "bozma", tarih: "2020-01-02" }),
  karar({ maddeler: ["6098/352", "818/125"], tur: "okunamadi", daire: "6-hukuk-dairesi" }),
  karar({ maddeler: ["2004/67", "3201/6", "6570/7", "6098/geçici 1"], usul: ["6100/353"] }),
];
const sayimiYayimla = (sayilan: readonly string[] = BUTUN_KAYNAKLAR): Promise<void> => surumYaz(ab, { surum: SURUM, sayilan, kararlar: KARARLAR.map((k, i) => [`yargitay:${i + 1}`, k] as const) });

// --- okuma -------------------------------------------------------------------------------------------------------------------

const YOK = "karar_dagilimi yok: ";
const SAYIM_YOK = "karar_dagilimi yok: arşivdeki kararların madde sayımı henüz yapılmadı; karar yok demek değildir";
const KANUN_DISI = "karar_dagilimi yok: dağılım yalnız kanun maddeleri için sayıldı; karar yok demek değildir";
const ikiKanun = (no: string): string => `${no} numarasını iki kanun taşıyor, sayım hangisi olduğunu ayırmaz`;
const dagilimNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("karar_dagilimi"));
/** Alanın kendisi ve notları; alan hiç yoksa `undefined`. */
const sonuc = (z: Zarf): [KararDagilimi | null | undefined, string[]] => [z.belgeler[0]!.karar_dagilimi, dagilimNotlari(z)];
function dolu(z: Zarf): KararDagilimi {
  const [d, notlar] = sonuc(z);
  expect(notlar).toEqual([]);
  expect(d, notlar.join()).not.toBeNull();
  expect(d).toBeDefined();
  expect(d!.kapsam.endsWith(KAPSAM_SINIRLARI.join(" "))).toBe(true);
  return d!;
}

const TBK_352: Kayit = { kunye: TBK, maddeler: ["351", "352", "353"] };
const IIK_67: Kayit = { kunye: IIK, maddeler: ["66", "67", "68"] };

describe("mevzuat_getir: karar_dagilimi", () => {
  test("tek_kanun_maddesinde_dagilim_gelir", async () => {
    await sayimiYayimla();
    for (const girdi of [{ tr_uri: "tr://kanun/6098/m352" }, { mevzuat_no: "06098", madde: "352" }]) {
      const z = await getir([TBK_352], girdi);
      expect(z.belgeler[0]!.metin).toContain("352. madde.");
      const d = dolu(z);
      expect(d).toMatchObject({ kanun_no: "6098", madde: "352", payda: 3, okunamayan: 1, sayim_tarihi: "2027-01-20", surum: SURUM });
      expect(d.tur_toplamlari).toMatchObject({ onama: 1, bozma: 1, okunamadi: 1, ret: 0 });
      expect(d.satirlar).toHaveLength(3);
      expect(d.kapsam).toMatch(/^Arşivde bu maddeyi anan kararlar sayıldı\. Sayılan arşiv: Yargıtay 4 karar/);
      expect(d.kapsam).not.toContain("iki kanun");
    }
  });

  test("istinaf_sayilmadiysa_kapsam_soyler", async () => {
    const kapsami = async (sayilan: readonly string[]): Promise<string> => {
      await sayimiYayimla(sayilan);
      sayimOnbelleginiBosalt();
      const z = await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" });
      expect(new TextEncoder().encode(JSON.stringify(z)).byteLength).toBeLessThan(24_576);
      return dolu(z).kapsam;
    };
    const tam = await kapsami(BUTUN_KAYNAKLAR);
    expect(tam).toMatch(/ İlk derece kararları sayıya girmez\. Sayım günü /);
    const eksik = await kapsami(BUTUN_KAYNAKLAR.filter((k) => k !== "emsal"));
    expect(eksik).toContain(" İlk derece kararları sayıya girmez. İstinaf kararları bu sayımda yoktur. Sayım günü ");
    expect(eksik.replace("İstinaf kararları bu sayımda yoktur. ", "")).toBe(tam.replace("istinaf ve ilk derece 1 karar, ", ""));
  });

  test("onekli_madde_ve_usul_maddesi_de_sayilir", async () => {
    await sayimiYayimla();
    const gecici = await getir([{ kunye: TBK, maddeler: ["1", "Geçici Madde 1 – Sentetik geçici hüküm."] }], { tr_uri: "tr://kanun/6098/gecici-m1" });
    expect(dolu(gecici)).toMatchObject({ madde: "geçici 1", payda: 1 });
    expect(dolu(gecici).kapsam).not.toContain("muvakkat");
    const usul = dolu(await getir([{ kunye: HMK, maddeler: ["353"] }], { mevzuat_no: "6100", madde: "353" }));
    expect(usul).toMatchObject({ kanun_no: "6100", madde: "353", payda: 1 });
    expect(usul.kapsam).toContain("usul maddelerinin kümesinden");
  });

  // Kanunda yalnız «Muvakkat Madde 1» varsa yanıttaki adı «geçici 1»dir ve o sayılır. Karar maddeyi «muvakkat 1» diye anmışsa sayımda ayrı anahtardadır: iki sayı toplanmaz (aynı karar ikisinde de olabilir), eksik söylenir.
  test("muvakkat_yazimiyla_ananlarin_sayiya_girmedigi_soylenir", async () => {
    const kararlar = [karar({ maddeler: ["6098/geçici 1", "818/geçici 1"] }), karar({ maddeler: ["6098/muvakkat 1", "6098/geçici 1"] }), karar({ maddeler: ["6098/muvakkat 1"] })];
    await surumYaz(ab, { surum: SURUM, kararlar: kararlar.map((k, i) => [`yargitay:${i + 1}`, k] as const) });
    const SOZ = "Madde kanunda «muvakkat 1» diye yazılıdır; onu yalnız bu yazımla anan kararlar sayıya girmez.";
    const MUVAKKAT = "Muvakkat Madde 1 – Sentetik geçici hüküm.";
    for (const madde of ["muvakkat 1", "geçici 1"]) {
      const z = await getir([{ kunye: TBK, maddeler: ["1", MUVAKKAT] }], { mevzuat_no: "6098", madde });
      const d = dolu(z);
      expect([z.sorgu_yorumu.maddeler, d.madde, d.payda], madde).toEqual([["geçici 1"], "geçici 1", 2]);
      expect(d.kapsam, madde).toContain(` ${SOZ} ${KAPSAM_SINIRLARI[0]!}`);
    }
    expect(yasakSozBul(SOZ)).toEqual([]);
    // İkisi de varsa ayrı maddelerdir: istenen, kendi adıyla sayılır ve söylenecek eksik yoktur.
    for (const [madde, payda] of [["muvakkat 1", 2], ["geçici 1", 2]] as const) {
      const d = dolu(await getir([{ kunye: TBK, maddeler: ["1", MUVAKKAT, "Geçici Madde 1 – Öbür geçici hüküm."] }], { mevzuat_no: "6098", madde }));
      expect([d.madde, d.payda, d.kapsam.includes("yazılıdır")], madde).toEqual([madde, payda, false]);
    }
    // Mülga belgede ve arşiv kopyasında da söylenir.
    const eski = dolu(await getir([{ kunye: BK, maddeler: ["1", MUVAKKAT] }], { tr_uri: "tr://mulga/818/gecici-m1" }));
    expect([eski.madde, eski.payda, eski.kapsam.includes(SOZ)]).toEqual(["geçici 1", 1, true]);
    await yazBelge(ab, kanun("6098"), metni({ kunye: TBK, maddeler: ["1", MUVAKKAT] }));
    expect(dolu(await getir(null, { tr_uri: "tr://kanun/6098/gecici-m1" })).kapsam).toContain(SOZ);
  });

  // `tr://` adresi `I` ile `İ`yi ayırmaz: `m8-i` 8/İ okunur, kanunda ise 8/I yazılıdır. Sayım kanundaki yazımladır.
  test("madde_kanundaki_yazimiyla_sayilir", async () => {
    const kararlar = [karar({ maddeler: ["6098/8/I", "818/8/I"] }), karar({ maddeler: ["6098/8/I"] })];
    await surumYaz(ab, { surum: SURUM, kararlar: kararlar.map((k, i) => [`yargitay:${i + 1}`, k] as const) });
    const SEKIZ = "Madde 8/I – Sentetik harfli madde.";
    const yollar: [string, Kayit[] | null, string, number][] = [
      ["tam metin", [{ kunye: TBK, maddeler: ["7", "8", SEKIZ, "9"] }], "tr://kanun/6098/m8-i", 2],
      ["madde listesi", [{ kunye: TBK, maddeler: ["7", "8", "9"], liste: { no: "8/I", metin: SEKIZ } }], "tr://kanun/6098/m8-i", 2],
      ["mülga belge", [{ kunye: BK, maddeler: ["7", "8", SEKIZ, "9"] }], "tr://mulga/818/m8-i", 1],
      ["arşiv kopyası", null, "tr://kanun/6098/m8-i", 2],
    ];
    await yazBelge(ab, kanun("6098"), metni({ kunye: TBK, maddeler: ["7", "8", SEKIZ, "9"] }));
    for (const [ad, kayitlar, tr_uri, payda] of yollar) {
      const z = await getir(kayitlar, { tr_uri });
      expect(z.belgeler[0]!.metin, ad).toContain("Sentetik harfli madde");
      const d = dolu(z);
      expect([d.madde, d.payda], ad).toEqual(["8/I", payda]);
    }
  });

  // Sayı metne değil kanun ve madde numarasına bağlıdır: metin hangi yoldan ve ne kadar gelirse gelsin aynı alan çıkar.
  test("dagilim_metnin_geldigi_yola_ve_boyuna_bagli_degildir", async () => {
    await sayimiYayimla();
    const tr_uri = "tr://kanun/6098/m352";
    const beklenen = dolu(await getir([TBK_352], { tr_uri }));
    for (const ek of [{ sorgu: "madde" }, { sorgu: "madde", depth: "extract" }, { sorgu: "eslesmeyensoz", depth: "extract" }, { depth: "skeleton" }, { fikra: 1 }]) {
      expect(dolu(await getir([TBK_352], { tr_uri, ...ek })), JSON.stringify(ek)).toEqual(beklenen);
    }
    const gov = await getir([{ ...TBK_352, gov: true }], { tr_uri });
    expect(gov.uyari).toContain("bedesten_metin_servisi_yok");
    expect(dolu(gov)).toEqual(beklenen);
    await yanitOnbelleginiBosalt();
    expect(dolu(await trKaynaginiOku(tr_uri, baglam([TBK_352])))).toEqual(beklenen);
    await yazBelge(ab, kanun("6098"), metni(TBK_352));
    const arsivden = await getir(null, { tr_uri });
    expect(arsivden.uyari).toContain("bayat_veri");
    expect(dolu(arsivden)).toEqual(beklenen);
  });

  test("sayim_yoksa_null_ve_nedeni", async () => {
    expect(sonuc(await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" }))).toEqual([null, [SAYIM_YOK]]);
    // Sayım yapılmış ama yayından kaldırılmış.
    await sayimiYayimla();
    await isaretYaz(ab, null);
    sayimOnbelleginiBosalt();
    expect(sonuc(await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" }))).toEqual([null, [SAYIM_YOK]]);
    expect(gunlukler.join("\n")).not.toContain("karar_dagilimi"); // beklenen durum hata diye yazılmaz
  });

  test("arsiv_kapaliysa_ve_sayim_okunamazsa_neden_baska_yazilir", async () => {
    await sayimiYayimla();
    const girdi = { tr_uri: "tr://kanun/6098/m352" };
    expect(sonuc(await getir([TBK_352], girdi, { arsiv: null }))).toEqual([null, [`${YOK}arşiv kapalı; karar yok demek değildir`]]);
    for (const dusen of [GUNCEL_ANAHTARI, surumYolu(SURUM, kovaAdi(kovaNo("6098/352"), "bin"))]) {
      sayimOnbelleginiBosalt();
      gunlukler = [];
      paketEngeli = (anahtar) => (anahtar === dusen ? Promise.reject(new Error("r2_hatasi 6098/352")) : undefined);
      const z = await getir([TBK_352], girdi);
      expect(sonuc(z), dusen).toEqual([null, [`${YOK}sayım okunamadı; karar yok demek değildir`]]);
      expect(z.belgeler[0]!.metin).toContain("352. madde.");
      // Günlükte yalnız sabit neden: kanun, madde ve hatanın iletisi yok.
      const satirlar = gunlukler.filter((s) => s.includes("karar_dagilimi")).map((s) => JSON.parse(s) as Record<string, unknown>);
      expect(satirlar).toEqual([{ zaman: expect.any(String), olay: "karar_dagilimi_hata", neden: "hata" }]);
    }
    // Sayımın kendi hatası adıyla yazılır; yanıttaki söz aynıdır.
    paketEngeli = undefined;
    for (const [boz, neden] of [
      [() => R2.delete(surumYolu(SURUM, kovaAdi(kovaNo("6098/352"), "bin"))), "sayim_nesnesi_yok"],
      [() => R2.put(GUNCEL_ANAHTARI, "{6098/352"), "sayim_bozuk"],
    ] as const) {
      await boz();
      sayimOnbelleginiBosalt();
      gunlukler = [];
      expect(sonuc(await getir([TBK_352], girdi)), neden).toEqual([null, [`${YOK}sayım okunamadı; karar yok demek değildir`]]);
      expect(gunlukler.filter((s) => s.includes("karar_dagilimi")).map((s) => JSON.parse(s) as object)).toEqual([{ zaman: expect.any(String), olay: "karar_dagilimi_hata", neden }]);
    }
  });

  test("anilmayan_maddede_sayi_sifirdir_ve_kapsam_yokluk_demez", async () => {
    await sayimiYayimla();
    const d = dolu(await getir([TBK_352], { tr_uri: "tr://kanun/6098/m351" }));
    expect([d.payda, d.satirlar]).toEqual([0, []]);
    expect(d.kapsam).toContain("bu, karar olmadığını göstermez");
  });

  // Metni isteyen her çağrı öder: tablo 12 satırdır, kalanı okuyucunun kuralıyla tür başına toplanır (`satirlariTopla`). Bütün tablo `karsi_tez_tara`dadır.
  test("cok_anilan_maddede_alan_kisa_kalir", async () => {
    const yayimla = async (turler: readonly SonucTuru[]): Promise<KararDagilimi> => {
      const kararlar = Array.from({ length: 600 }, (_, i) => karar({ maddeler: ["6098/352"], tarih: `${1997 + (i % 29)}-03-04`, daire: `${1 + (i % 23)}-hukuk-dairesi`, tur: turler[i % turler.length]! }));
      await surumYaz(ab, { surum: SURUM, kararlar: kararlar.map((k, i) => [`yargitay:${i + 1}`, k] as const) });
      sayimOnbelleginiBosalt();
      const d = dolu(await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" }));
      const topla = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);
      expect([d.payda, topla(d.satirlar.map((x) => x.sayi)), topla(Object.values(d.tur_toplamlari))]).toEqual([600, 600, 600]);
      expect(new TextEncoder().encode(JSON.stringify(d)).byteLength).toBeLessThan(3 * 1024);
      return d;
    };
    const bes = await yayimla(["onama", "bozma", "ret", "karma", "usul"]);
    expect(bes.satirlar.map((x) => x.daire === "öbür yıl ve daireler")).toEqual([...Array<boolean>(7).fill(false), ...Array<boolean>(5).fill(true)]);
    expect(bes.kapsam).toContain("Toplam 12 satır yazıldı: sayısı en büyük 7 satır ayrı, kalanı tür başına bir «öbür yıl ve daireler» satırında.");
    // On ikiden çok tür varsa hiçbir tür düşmez: tür başına bir satır.
    const hepsi = await yayimla(SONUC_TURLERI);
    expect(hepsi.satirlar.map((x) => x.tur).toSorted()).toEqual([...SONUC_TURLERI].toSorted());
    expect(hepsi.kapsam).toContain("tür başına bir «öbür yıl ve daireler» satırında toplandı");
  });

  test("madde_istenmediyse_alan_yok", async () => {
    await sayimiYayimla();
    for (const girdi of [{ mevzuat_no: "6098", depth: "full" }, { mevzuat_no: "6098" }, { mevzuat_no: "6098", sorgu: "352. madde" }]) {
      const z = await getir([TBK_352], girdi);
      expect(z.belgeler).toHaveLength(1);
      expect(z.belgeler[0], JSON.stringify(girdi)).not.toHaveProperty("karar_dagilimi");
      expect(dagilimNotlari(z)).toEqual([]);
    }
    // Madde gelmediyse iliştirilecek belge de yoktur; sayım okunmaz.
    const yok = await getir([TBK_352], { tr_uri: "tr://kanun/6098/m900" });
    expect([yok.belgeler, dagilimNotlari(yok)]).toEqual([[], []]);
    expect(paketOkumasi).toBe(0);
  });

  test("toplu_iste_alan_da_notu_da_yok_sayim_okunmaz", async () => {
    // `toplu_sorgu` belgenin payını künyesiyle metnine göre hesaplar; alan ve notu o payda yoktur.
    for (const sayimli of [false, true]) {
      if (sayimli) await sayimiYayimla();
      paketOkumasi = 0;
      for (const girdi of [{ tr_uri: "tr://kanun/6098/m352" }, { mevzuat_no: "6098", madde: "352" }]) {
        const z = await getir([TBK_352], girdi, { gorunumAzami: 6_000 });
        expect(z.belgeler).toHaveLength(1);
        expect(z.belgeler[0]).not.toHaveProperty("karar_dagilimi");
        expect(dagilimNotlari(z)).toEqual([]);
      }
      expect(paketOkumasi).toBe(0);
    }
    expect(dolu(await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" })).payda).toBe(3); // tekli çağrıda gelir
  });

  test("devam_sayfasinda_alan_yok", async () => {
    await sayimiYayimla();
    const uzun: Kayit = { kunye: TBK, maddeler: ["351", `Madde 352 – ${"Sentetik uzun hüküm cümlesi. ".repeat(80)}`, "353"] };
    const girdi = { tr_uri: "tr://kanun/6098/m352", max_tokens: 200 };
    const ilk = await getir([uzun], girdi);
    expect(dolu(ilk).payda).toBe(3);
    const devam = await getir([uzun], { ...girdi, devam_imleci: ilk.belgeler[0]!.devam_imleci });
    expect(devam.durum).toBe("sonuc_var");
    expect(devam.belgeler[0]).not.toHaveProperty("karar_dagilimi");
    expect(dagilimNotlari(devam)).toEqual([]);
  });

  test("dagilim_yalniz_ana_belgededir_gerekcede_yok", async () => {
    await sayimiYayimla();
    const z = await getir([{ ...TBK_352, kunye: { ...TBK, gerekce_id: "G1" }, gerekce: "Sentetik gerekçe metni." }], { tr_uri: "tr://kanun/6098/m352", gerekce: true });
    expect(z.belgeler.map((b) => [b.rol, "karar_dagilimi" in b])).toEqual([["ana", true], ["gerekce", false]]);
    expect(dolu(z).payda).toBe(3);
  });

  test("kanun_disi_turde_null_ve_nedeni", async () => {
    await sayimiYayimla();
    const khk = kunye("375", "109001", "SENTETİK KANUN HÜKMÜNDE KARARNAME", "5", { tur: "KHK", tr_uri: null });
    const patent = mulga("551", "336283", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "5", "MULGA_KHK");
    const yonetmelik = kunye("46293", "109002", "SENTETİK YÖNETMELİK", "5", { tur: "KKY", tr_uri: null });
    for (const [k, tr_uri] of [[khk, "tr://khk/375/m1"], [patent, "tr://mulga/551/m1"], [yonetmelik, "tr://yonetmelik/46293/m1"]] as const) {
      expect(sonuc(await getir([{ kunye: k, maddeler: ["1", "2"] }], { tr_uri })), tr_uri).toEqual([null, [KANUN_DISI]]);
    }
    expect(paketOkumasi).toBe(0);
  });

  test("ortak_numaranin_eski_kanununa_sayi_yazilmaz", async () => {
    await sayimiYayimla();
    const eski = await getir([{ kunye: HARITA, maddeler: ["5"] }], { mevzuat_no: "657", madde: "5" });
    expect(eski.belgeler[0]!.metin).toContain("HARİTA");
    expect(sonuc(eski)).toEqual([null, [`${YOK}${ikiKanun("657")}; karar yok demek değildir`]]);
    expect(paketOkumasi).toBe(0);
    // Aynı numara, gelen metin güncel kanunun: sayı gelir, uyarı kapsamdadır.
    const d = dolu(await getir([{ kunye: HARITA, maddeler: ["5"] }, { kunye: DMK, maddeler: ["5"] }], { mevzuat_no: "657", madde: "5" }));
    expect([d.kanun_no, d.payda]).toEqual(["657", 1]);
    expect(d.kapsam).toContain(` ${ikiKanun("657")}. ${KAPSAM_SINIRLARI[0]!}`);
  });

  // İkinci kanun kaynakta yok (7338, 5602), yalnız kaldırılmış hükümleri var (3201, 6570) ya da serisi okunamadı: sayı ancak metnin güncel seriden olduğu biliniyorsa yazılır.
  test("ortak_numara_oteki_yollardan_gelince_de_ayni_kural", async () => {
    await sayimiYayimla();
    const eskiler: [MevzuatKunye, string][] = [
      [kunye("7338", "103036", "VERASET VE İNTİKAL VERGİSİ KANUNU", "3"), "7338"],
      [mulga("3201", "335504", "EMNİYET TEŞKİLAT KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), "3201"],
      [mulga("6570", "335478", "GAYRİMENKUL KİRALARI HAKKINDA KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ"), "6570"],
      [{ ...DMK, tertip: null, tr_uri: null }, "657"],
    ];
    for (const [k, no] of eskiler) {
      const girdi = k.tur === "MULGA" ? { tr_uri: `tr://mulga/${no}/m7` } : { mevzuat_no: no, madde: "7" };
      expect(sonuc(await getir([{ kunye: k, maddeler: ["6", "7"] }], girdi)), k.ad).toEqual([null, [`${YOK}${ikiKanun(no)}; karar yok demek değildir`]]);
    }
    for (const k of [kunye("5602", "103830", "ŞANS OYUNLARI KANUNU"), kunye("6570", "104391", "İSTANBUL TAHKİM MERKEZİ KANUNU")]) {
      const d = dolu(await getir([{ kunye: k, maddeler: ["6", "7"] }], { tr_uri: `tr://kanun/${k.mevzuat_no}/m7` }));
      expect([d.payda, d.kapsam.includes(ikiKanun(k.mevzuat_no))], k.ad).toEqual([k.mevzuat_no === "6570" ? 1 : 0, true]);
    }
  });

  test("iik_67_eski_seridir_ama_sayisi_gelir", async () => {
    expect([KAYNAKTA_ORTAK_NOLAR.has("2004"), KAYNAKTA_OLMAYAN_ADAS.has("2004")]).toEqual([false, false]);
    await sayimiYayimla();
    const d = dolu(await getir([IIK_67], { mevzuat_no: "2004", madde: "67" }));
    expect([d.kanun_no, d.madde, d.payda]).toEqual(["2004", "67", 3]);
    expect(d.kapsam).not.toContain("iki kanun");
  });

  test("mulga_borclar_kanunu_maddesi_numarasiyla_sayilir", async () => {
    await sayimiYayimla();
    for (const girdi of [{ tr_uri: "tr://mulga/818/m125" }, { mevzuat_no: "818", madde: "125" }]) {
      const z = await getir([{ kunye: BK, maddeler: ["124", "125"] }], girdi);
      expect(z.uyari).toContain("mulga_mevzuat");
      const d = dolu(z);
      expect([d.kanun_no, d.madde, d.payda]).toEqual(["818", "125", 1]);
    }
  });

  test("sayim_takilirsa_madde_gecikmez", async () => {
    await sayimiYayimla();
    const olagan = await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" });
    const sureler = vi.spyOn(globalThis, "setTimeout");
    // İşaret de takılabilir, sonraki okumalar da: tek süre ikisini kapsar.
    for (const takilan of [GUNCEL_ANAHTARI, surumYolu(SURUM, kovaAdi(kovaNo("6098/352"), "json.gz"))]) {
      sayimOnbelleginiBosalt();
      sureler.mockClear();
      gunlukler = [];
      paketEngeli = (anahtar) => (anahtar === takilan ? new Promise<void>(() => undefined) : undefined);
      const z = await getir([TBK_352], { tr_uri: "tr://kanun/6098/m352" });
      expect(sonuc(z), takilan).toEqual([null, [`${YOK}sayım süresinde okunamadı; karar yok demek değildir`]]);
      expect([z.durum, z.uyari, z.belgeler[0]!.metin]).toEqual([olagan.durum, olagan.uyari, olagan.belgeler[0]!.metin]);
      expect(sureler.mock.calls.filter(([, ms]) => ms === 1_500)).toHaveLength(1);
      expect(gunlukler.filter((s) => s.includes("karar_dagilimi")).map((s) => (JSON.parse(s) as { neden: string }).neden)).toEqual(["zaman_asimi"]);
    }
  });

  test("ipucu_ve_uyari_degismez", async () => {
    const oku = async (kayit: Kayit, girdi: Record<string, unknown>) => {
      sayimOnbelleginiBosalt();
      const z = await getir([kayit], girdi);
      return { alan: z.belgeler[0]!.karar_dagilimi === null, gerisi: [z.durum, z.uyari, z.agent_action_hint, z.kaynaklar_durumu, z.kapsam_notu, z.sorgu_yorumu.notlar.filter((n) => !n.startsWith(YOK))] };
    };
    const istekler: [Kayit, Record<string, unknown>, string[], string][] = [
      [TBK_352, { tr_uri: "tr://kanun/6098/m352" }, [], "auto_proceed"],
      [{ kunye: DMK, maddeler: ["5"] }, { tr_uri: "tr://kanun/657/m5" }, [], "auto_proceed"],
      [{ kunye: BK, maddeler: ["125"] }, { tr_uri: "tr://mulga/818/m125" }, ["mulga_mevzuat"], "proceed_with_caveat"],
    ];
    for (const [kayit, girdi, uyari, ipucu] of istekler) {
      const sayimsiz = await oku(kayit, girdi);
      await sayimiYayimla();
      const sayimli = await oku(kayit, girdi);
      paketEngeli = () => Promise.reject(new Error("r2_hatasi"));
      const dusen = await oku(kayit, girdi);
      paketEngeli = undefined;
      await isaretYaz(ab, null);
      expect([sayimsiz.alan, sayimli.alan, dusen.alan]).toEqual([true, false, true]);
      expect(sayimsiz.gerisi.slice(1, 3)).toEqual([uyari, ipucu]);
      expect([sayimli.gerisi, dusen.gerisi]).toEqual([sayimsiz.gerisi, sayimsiz.gerisi]);
    }
  });

  test("sabit_metinlerde_yasak_soz_yok", async () => {
    await sayimiYayimla();
    const z = await getir([{ kunye: DMK, maddeler: ["5"] }], { tr_uri: "tr://kanun/657/m5" });
    for (const metin of [dolu(z).kapsam, SAYIM_YOK, KANUN_DISI, ikiKanun("657"), `${YOK}sayım okunamadı`, `${YOK}sayım süresinde okunamadı`]) expect(yasakSozBul(metin), metin).toEqual([]);
  });
});
