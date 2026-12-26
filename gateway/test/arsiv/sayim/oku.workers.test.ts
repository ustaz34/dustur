// Kapının sayım okuyucusu (tam sayım planı, Görev 5): src/arsiv/sayim/oku.ts. Yerel R2 ve D1 üzerinde; ağ yoktur, kayıtlar sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { ArsivBaglami } from "../../../src/arsiv/baglam";
import type { KararKaydi } from "../../../src/arsiv/sayim/karar-kaydi";
import { DAGILIM_SATIR_AZAMI, dagilimiKisalt, maddeDagilimi, maddeKararlari, sayimBilgisi, sayimOnbelleginiBosalt, sogukKunyeleriGetir, yineleyenSatirlariAt, type SayimBilgisi, type SayimSuzgeci } from "../../../src/arsiv/sayim/oku";
import { GUNCEL_ANAHTARI, kovaAdi, kovaNo, surumYolu, type KovaDizini, type SurumOzeti } from "../../../src/arsiv/sayim/surum";
import { uyeCoz } from "../../../src/arsiv/paket";
import { daireNormal } from "../../../src/arsiv/soguk";
import type { Env } from "../../../src/env";
import { KararDagilimi, SONUC_TURLERI, type SonucTuru } from "../../../src/tipler";
import { yasakSozBul } from "../../yardimci/yasak-sozler";
import { sahteBaglam, temizle } from "../sicak-ortak";
import { BUTUN_KAYNAKLAR, gzipJson, isaretYaz, surumYaz } from "./surum-ornek";

const R2 = env.ARSIV_PAKET;
const SOGUK = env.ARSIV_SOGUK;
const TBK = { kanun_no: "6098", madde: "352" };

type Ortam = {
  ab: ArsivBaglami;
  /** R2 `get`leri, sırayla; aralık okuması `anahtar@ofset` diye yazılır. */
  okunan: string[];
  /** Aynı anda açık en çok R2 okuması (gövdesi okunana kadar). */
  ayniAnda: number;
  /** Verilirse her `get`ten önce çağrılır. */
  hata: ((anahtar: string) => Error | undefined) | undefined;
  /** Soğuk D1'e hazırlanan deyimler. */
  sorgular: string[];
  simdi: Date;
};

function ortam(): Ortam {
  let acik = 0;
  const o = { okunan: [], ayniAnda: 0, hata: undefined, sorgular: [], simdi: new Date("2027-01-21T09:00:00.000Z") } as unknown as Ortam;
  const paket = {
    get: async (anahtar: string, secenek?: R2GetOptions) => {
      const hata = o.hata?.(anahtar);
      if (hata !== undefined) throw hata;
      const aralik = secenek?.range as { offset: number } | undefined;
      o.okunan.push(aralik === undefined ? anahtar : `${anahtar}@${aralik.offset}`);
      o.ayniAnda = Math.max(o.ayniAnda, ++acik);
      const nesne = await R2.get(anahtar, secenek as R2GetOptions).catch((h: unknown) => (acik--, Promise.reject(h)));
      if (nesne === null) return acik--, null;
      return { arrayBuffer: () => nesne.arrayBuffer().finally(() => acik--) };
    },
    put: (anahtar: string, deger: string | Uint8Array) => R2.put(anahtar, deger),
  };
  const soguk = {
    prepare: (sql: string) => {
      o.sorgular.push(sql);
      return SOGUK.prepare(sql);
    },
  };
  const ortamEnv = Object.create(env, { ARSIV_PAKET: { value: paket, enumerable: true }, ARSIV_SOGUK: { value: soguk, enumerable: true } }) as Env;
  o.ab = sahteBaglam({ env: ortamEnv, saat: () => o.simdi });
  return o;
}

let o: Ortam;
beforeEach(() => {
  sayimOnbelleginiBosalt();
  o = ortam();
});
afterEach(async () => {
  for (;;) {
    const l = await R2.list({ prefix: "sayim/", limit: 500 });
    if (l.objects.length === 0) break;
    await R2.delete(l.objects.map((x) => x.key));
  }
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
});

// --- kayıtlar ---------------------------------------------------------------------------------------------------------------

const kayit = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
  tur: "onama",
  tarih: "2021-05-04",
  mahkeme: "yargitay",
  daire: "3-hukuk-dairesi",
  karsi_oy: false,
  maddeler: ["6098/352"],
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
type Kararlar = [string, KararKaydi][];
const numarala = (kayitlar: readonly KararKaydi[]): Kararlar => kayitlar.map((k, i) => [`${k.mahkeme.startsWith("aym") ? "aym_bb" : k.mahkeme === "danistay" ? "danistay" : k.mahkeme === "yargitay" ? "yargitay" : "emsal"}:${i + 1}`, k]);

/** Sabit tohumlu; maddenin 200'den çok yıl × daire × tür hücresi olur. */
function cokHucreli(adet: number): Kararlar {
  let a = 7;
  const r = (n: number): number => Math.floor(((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
  const birimler = [
    ["yargitay", "3-hukuk-dairesi"],
    ["yargitay", "6-hukuk-dairesi"],
    ["yargitay", "hukuk-genel-kurulu"],
    ["danistay", "6-daire"],
    ["bam", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi"],
  ] as const;
  return numarala(
    Array.from({ length: adet }, () => {
      const [mahkeme, daire] = birimler[r(birimler.length)]!;
      return kayit({ mahkeme, daire, tarih: r(12) === 0 ? null : `${2010 + r(15)}-0${1 + r(9)}-15`, tur: SONUC_TURLERI[r(SONUC_TURLERI.length)]! });
    }),
  );
}

async function yayimla(kararlar: Kararlar, ek: { surum?: string; tarih?: string; uyeSatiri?: number } = {}): Promise<SayimBilgisi> {
  await surumYaz(o.ab, { surum: "2027-01", kararlar, ...ek });
  sayimOnbelleginiBosalt();
  const b = await sayimBilgisi(o.ab);
  o.okunan.length = 0;
  return b!;
}
const topla = (l: readonly { sayi: number }[]): number => l.reduce((t, x) => t + x.sayi, 0);
/** Sözleşmeye uyar; satırların da türlerin de toplamı her yanıtta `payda`dır. */
async function dagilim(b: SayimBilgisi, s: SayimSuzgeci = {}, m = TBK, azami?: number): Promise<KararDagilimi> {
  const d = KararDagilimi.parse(await maddeDagilimi(o.ab, b, m, s, azami));
  expect.soft([topla(d.satirlar), Object.values(d.tur_toplamlari).reduce((x, y) => x + y, 0)], JSON.stringify([m, s])).toEqual([d.payda, d.payda]);
  return d;
}

const OZET = surumYolu("2027-01", "ozet.json");
const ozetOku = async (): Promise<SurumOzeti> => await (await R2.get(OZET))!.json<SurumOzeti>();
const dizinAdi = (madde: string, surum = "2027-01"): string => surumYolu(surum, kovaAdi(kovaNo(madde), "json.gz"));
async function dizinDegistir(madde: string, degistir: (d: KovaDizini) => void): Promise<void> {
  const d = JSON.parse(await uyeCoz(new Uint8Array(await (await R2.get(dizinAdi(madde)))!.arrayBuffer()))) as KovaDizini;
  degistir(d);
  await R2.put(dizinAdi(madde), await gzipJson(d));
}

// --- işaret ve özet -----------------------------------------------------------------------------------------------------------

describe("sayimBilgisi", () => {
  test("isaret_yoksa_sayim_yok", async () => {
    expect(await sayimBilgisi(o.ab)).toBeNull();
    await surumYaz(o.ab, { surum: "2027-01", kararlar: numarala([kayit()]) });
    o.simdi = new Date(o.simdi.getTime() + 9 * 60_000);
    expect(await sayimBilgisi(o.ab)).toBeNull(); // «yok» da on dakika bellekte kalır
    expect(o.okunan).toEqual([GUNCEL_ANAHTARI]);
    o.simdi = new Date(o.simdi.getTime() + 60_000);
    expect(await sayimBilgisi(o.ab)).toMatchObject({ surum: "2027-01", sayim_tarihi: "2027-01-20" });
    await sayimBilgisi(o.ab);
    expect(o.okunan).toEqual([GUNCEL_ANAHTARI, GUNCEL_ANAHTARI, OZET]);
  });

  test("yayindan_kaldirilan_sayim_yoktur", async () => {
    await yayimla(numarala([kayit()]));
    await isaretYaz(o.ab, null);
    expect(await sayimBilgisi(o.ab)).not.toBeNull(); // en geç on dakika sonra
    o.simdi = new Date(o.simdi.getTime() + 10 * 60_000);
    expect(await sayimBilgisi(o.ab)).toBeNull();
  });

  test("taninmayan_bicim_ya_da_sayim_surumu_sayim_yok_gibi_gorunmez", async () => {
    await surumYaz(o.ab, { surum: "2027-01", kararlar: numarala([kayit()]) });
    const ozet = await ozetOku();
    for (const alan of ["bicim", "sayim_surumu"] as const) {
      for (const deger of [ozet[alan] + 1, ozet[alan] - 1, String(ozet[alan]), undefined]) {
        await R2.put(OZET, JSON.stringify({ ...ozet, [alan]: deger }));
        sayimOnbelleginiBosalt();
        await expect.soft(sayimBilgisi(o.ab), `${alan}: ${deger}`).rejects.toThrow("sayim_bicimi_taninmiyor");
      }
    }
    // Hata bellekte kalmaz: düzelen sürüm hemen okunur.
    await R2.put(OZET, JSON.stringify(ozet));
    const b = (await sayimBilgisi(o.ab))!;
    await dizinDegistir("6098/352", (d) => (d.bicim = 2));
    await expect(maddeDagilimi(o.ab, b, TBK, {})).rejects.toThrow("sayim_bicimi_taninmiyor");
    await expect(maddeKararlari(o.ab, b, TBK, {}, { turBasina: 5, ust: 3 })).rejects.toThrow("sayim_bicimi_taninmiyor");
  });

  test("bozuk_isaret_ya_da_ozet_hatadir", async () => {
    for (const isaret of ["", "{", "null", "[]", "{}", '{"surum":7}', '{"surum":""}', '{"surum":"../korpus"}']) {
      sayimOnbelleginiBosalt();
      await R2.put(GUNCEL_ANAHTARI, isaret);
      await expect.soft(sayimBilgisi(o.ab), isaret).rejects.toThrow(/^sayim_bozuk$/);
    }
    await surumYaz(o.ab, { surum: "2027-01", kararlar: numarala([kayit()]) });
    const ozet = await ozetOku();
    for (const ek of [{ surum: "2026-12" }, { sayim_tarihi: "2027-01-20T10:00:00Z" }, { sayim_tarihi: undefined }]) {
      sayimOnbelleginiBosalt();
      await R2.put(OZET, JSON.stringify({ ...ozet, ...ek }));
      await expect.soft(sayimBilgisi(o.ab), JSON.stringify(ek)).rejects.toThrow(/^sayim_bozuk$/);
    }
  });

  test("isaretin_gosterdigi_ozet_yoksa_isaret_bir_kez_daha_okunur", async () => {
    await isaretYaz(o.ab, "2027-01"); // özeti olmayan sürüm
    await expect(sayimBilgisi(o.ab)).rejects.toThrow("sayim_nesnesi_yok");
    expect(o.okunan).toEqual([GUNCEL_ANAHTARI, OZET, GUNCEL_ANAHTARI, OZET]);
    // İki okuma arasında işaret çevrilirse yenisi okunur.
    await surumYaz(o.ab, { surum: "2027-02", kararlar: numarala([kayit()]), yayimla: false });
    let sira = 0;
    o.hata = () => {
      if (++sira === 2) void R2.put(GUNCEL_ANAHTARI, JSON.stringify({ surum: "2027-02", onceki: "2027-01", yayin: "x" }));
      return undefined;
    };
    expect(await sayimBilgisi(o.ab)).toMatchObject({ surum: "2027-02" });
  });

  test("kapsam_arsivi_mahkeme_ve_tarihle_yazar", async () => {
    await yayimla(numarala([kayit()]));
    const kaynaklar: SurumOzeti["kaynaklar"] = {
      aym_bb: { adet: 18_000, en_eski: "2013-01-08", en_yeni: "2025-08-01" },
      emsal: { adet: 815_702, en_eski: "2016-09-05", en_yeni: "2025-08-30" },
      danistay: { adet: 386_608, en_eski: null, en_yeni: null },
      aym_norm: { adet: 0, en_eski: null, en_yeni: null },
      yargitay: { adet: 9_820_145, en_eski: "1997-03-10", en_yeni: "2025-09-03" },
    };
    await R2.put(OZET, JSON.stringify({ ...(await ozetOku()), kaynaklar }));
    sayimOnbelleginiBosalt();
    const bilgi = (await sayimBilgisi(o.ab))!;
    const { arsiv } = bilgi;
    expect(arsiv).toBe(
      "Yargıtay 9.820.145 karar (10 Mart 1997 – 3 Eylül 2025), Danıştay 386.608 karar, istinaf ve ilk derece 815.702 karar (5 Eylül 2016 – 30 Ağustos 2025), Anayasa Mahkemesi bireysel başvuru 18.000 karar (8 Ocak 2013 – 1 Ağustos 2025)",
    );
    const { kapsam, surum, sayim_tarihi } = await dagilim(bilgi);
    expect(kapsam).toBe(`Arşivde bu maddeyi anan kararlar sayıldı. Sayılan arşiv: ${arsiv}. İlk derece kararları sayıya girmez. Anayasa Mahkemesi norm denetimi kararları bu sayımda yoktur. Sayım günü 20 Ocak 2027; sonraki kararlar bu sayıda yoktur.`);
    expect({ surum, sayim_tarihi }).toEqual({ surum: "2027-01", sayim_tarihi: "2027-01-20" });
  });

  test("sayilmayan_mahkeme_kapsamda_adiyla_yazar", async () => {
    const kapsami = async (sayilan: readonly string[]): Promise<string> => {
      await surumYaz(o.ab, { surum: "2027-01", kararlar: [["yargitay:1", kayit()]], sayilan });
      sayimOnbelleginiBosalt();
      return (await dagilim((await sayimBilgisi(o.ab))!)).kapsam;
    };
    const eksik = (...yok: string[]): string[] => BUTUN_KAYNAKLAR.filter((k) => !yok.includes(k));
    for (const [yok, soz] of [
      [["emsal"], "İstinaf"],
      [["danistay"], "Danıştay"],
      [["danistay", "emsal"], "Danıştay ve istinaf"],
      [["aym_norm"], "Anayasa Mahkemesi norm denetimi"],
      [["aym_bb"], "Anayasa Mahkemesi bireysel başvuru"],
      [["danistay", "emsal", "aym_norm", "aym_bb"], "Danıştay, istinaf ve Anayasa Mahkemesi"],
    ] as const) {
      expect.soft(await kapsami(eksik(...yok)), soz).toContain(` İlk derece kararları sayıya girmez. ${soz} kararları bu sayımda yoktur. Sayım günü 20 Ocak 2027;`);
    }
    // Sayılan kaynağın kararı 0 ise de sayılmamıştır.
    await kapsami(BUTUN_KAYNAKLAR);
    const ozet = await ozetOku();
    await R2.put(OZET, JSON.stringify({ ...ozet, kaynaklar: { ...ozet.kaynaklar, emsal: { adet: 0, en_eski: null, en_yeni: null } } }));
    sayimOnbelleginiBosalt();
    expect((await dagilim((await sayimBilgisi(o.ab))!)).kapsam).toContain(" İstinaf kararları bu sayımda yoktur. ");
    // Hepsi sayıldıysa söz eskisiyle aynıdır.
    expect(await kapsami(BUTUN_KAYNAKLAR)).toBe(
      "Arşivde bu maddeyi anan kararlar sayıldı. Sayılan arşiv: Yargıtay 1 karar (4 Mayıs 2021 – 4 Mayıs 2021), Danıştay 1 karar, istinaf ve ilk derece 1 karar, Anayasa Mahkemesi norm denetimi 1 karar, Anayasa Mahkemesi bireysel başvuru 1 karar. İlk derece kararları sayıya girmez. Sayım günü 20 Ocak 2027; sonraki kararlar bu sayıda yoktur.",
    );
  });
});

// --- dağılım --------------------------------------------------------------------------------------------------------------------

describe("maddeDagilimi", () => {
  test("payda_satirlarin_toplamidir", async () => {
    const kararlar = cokHucreli(1_500);
    const b = await yayimla(kararlar);
    const suz = (uyar: (k: KararKaydi) => boolean): KararKaydi[] => kararlar.map(([, k]) => k).filter(uyar);
    const yil = (k: KararKaydi): number => Number(k.tarih?.slice(0, 4) ?? NaN);
    const durumlar: [SayimSuzgeci, KararKaydi[]][] = [
      [{}, suz(() => true)],
      [{ daire: "3. Hukuk Dairesi" }, suz((k) => k.daire === "3-hukuk-dairesi")],
      [{ yil_bas: 2015, yil_bit: 2017 }, suz((k) => yil(k) >= 2015 && yil(k) <= 2017)],
      [{ yil_bas: 2020 }, suz((k) => yil(k) >= 2020)],
      [{ yil_bit: 2012 }, suz((k) => yil(k) <= 2012)],
      [{ daire: "Danıştay 6. Daire", yil_bas: 2018, yil_bit: 2018 }, suz((k) => k.daire === "6-daire" && yil(k) === 2018)],
    ];
    for (const [s, beklenen] of durumlar) {
      const d = await dagilim(b, s);
      const ad = JSON.stringify(s);
      expect.soft(beklenen.length, ad).toBeGreaterThan(0);
      expect.soft(d.payda, ad).toBe(beklenen.length);
      expect.soft(topla(d.satirlar), ad).toBe(d.payda);
      expect.soft(d.tur_toplamlari, ad).toEqual(Object.fromEntries(SONUC_TURLERI.map((t) => [t, beklenen.filter((k) => k.tur === t).length])));
      expect.soft(d.okunamayan, ad).toBe(d.tur_toplamlari.okunamadi); // paydanın içindedir
      expect.soft(d.satirlar.length, ad).toBeLessThanOrEqual(DAGILIM_SATIR_AZAMI);
    }
    // Sınır olmadan satırlar yıl × daire × tür hücreleridir.
    const hepsi = await dagilim(b, {}, TBK, 10_000);
    expect(hepsi.satirlar.length).toBeGreaterThan(200);
    expect(hepsi.satirlar).toHaveLength(new Set(kararlar.map(([, k]) => `${k.tarih?.slice(0, 4)} ${k.daire} ${k.tur}`)).size);
    for (const { yil: y, daire, tur, sayi } of hepsi.satirlar) {
      const beklenen = suz((k) => (y === null ? k.tarih === null : yil(k) === y) && k.tur === tur && (daire === "3. Hukuk Dairesi" ? k.daire === "3-hukuk-dairesi" : daire.replace("Danıştay ", "") === "6. Daire" ? k.daire === "6-daire" : daireNormal(daire) === k.daire));
      expect.soft(sayi, `${y} ${daire} ${tur}`).toBe(beklenen.length);
    }
  });

  test("kirk_satiri_asan_dagilim_toplanir", async () => {
    const b = await yayimla(cokHucreli(1_500));
    const hepsi = await dagilim(b, {}, TBK, 10_000);
    for (const azami of [undefined, 20, 16]) {
      const { satirlar, payda, kapsam } = await dagilim(b, {}, TBK, azami);
      const sinir = azami ?? 40;
      expect.soft(satirlar.length).toBeLessThanOrEqual(sinir);
      expect.soft(topla(satirlar)).toBe(payda);
      const toplanan = satirlar.filter((x) => x.daire === "öbür yıl ve daireler");
      const ayri = satirlar.filter((x) => x.daire !== "öbür yıl ve daireler");
      expect.soft(satirlar).toEqual([...ayri, ...toplanan]);
      expect.soft(toplanan.every((x) => x.yil === null)).toBe(true);
      expect.soft(new Set(toplanan.map((x) => x.tur)).size).toBe(toplanan.length); // tür başına bir satır
      expect.soft(ayri).toEqual(hepsi.satirlar.slice(0, ayri.length)); // en büyükler kalır
      expect.soft(kapsam).toContain(`Toplam ${satirlar.length} satır yazıldı: sayısı en büyük ${ayri.length} satır ayrı, kalanı tür başına bir «öbür yıl ve daireler» satırında.`);
    }
    expect(hepsi.satirlar.map((x) => x.sayi)).toEqual(hepsi.satirlar.map((x) => x.sayi).sort((x, y) => y - x));
    expect(hepsi.kapsam).not.toContain("satır");
    // Tür sayısı sınırdan çoksa da hiçbir karar düşmez: tür başına bir satır kalır.
    const dar = await dagilim(b, {}, TBK, 10);
    expect(dar.satirlar).toHaveLength(SONUC_TURLERI.length);
    expect(topla(dar.satirlar)).toBe(dar.payda);
    expect(dar.kapsam).toContain("Dağılım tür başına bir «öbür yıl ve daireler» satırında toplandı (15 satır)."); // istenen 10 değil, yazılan sayı
  });

  // Yanıtı sığmayan araç dağılımı yeniden okumadan kısaltır: sonuç, o sınırla okunmuş gibidir.
  test("kisaltilan_dagilim_o_sinirla_okunmusla_aynidir", async () => {
    const b = await yayimla(cokHucreli(600));
    for (const s of [{}, { daire: "3. HD" }, { yil_bas: 2018, yil_bit: 2019 }] as SayimSuzgeci[]) {
      const tam = await dagilim(b, s, TBK, 10_000);
      const oku = async (n: number): Promise<KararDagilimi> => await dagilim(b, s, TBK, n);
      for (const n of [40, 20, 16, 10, 1]) expect.soft(dagilimiKisalt(tam, n), `${JSON.stringify(s)} ${n}`).toEqual(await oku(n));
      const kirk = await oku(40);
      const yirmi = dagilimiKisalt(kirk, 20);
      expect.soft(yirmi).toEqual(await oku(20));
      expect.soft(dagilimiKisalt(yirmi, 10)).toEqual(await oku(10));
      expect.soft(dagilimiKisalt(kirk, 10)).toEqual(await oku(10));
      expect.soft([kirk.payda, kirk.tur_toplamlari]).toEqual([tam.payda, tam.tur_toplamlari]);
      expect(dagilimiKisalt(kirk, 40)).toBe(kirk);
      // Çağıranın eklediği çekince yerinde kalır, satır sayısını söyleyen cümle yenilenir.
      const ekli = dagilimiKisalt({ ...kirk, kapsam: `${kirk.kapsam} Ek çekince.` }, 20);
      expect.soft(ekli.kapsam).toBe(`${(await oku(20)).kapsam} Ek çekince.`);
      expect.soft(ekli.kapsam).not.toContain("Toplam 40 satır");
    }
    // Her satır ayrı türdense toplamak satır azaltmaz: yıl ve daire silinmez.
    const seyrek = await dagilim(await yayimla(numarala(SONUC_TURLERI.map((tur) => kayit({ tur })))));
    expect(seyrek.satirlar).toHaveLength(SONUC_TURLERI.length);
    expect(dagilimiKisalt(seyrek, 10)).toBe(seyrek);
  });

  test("tur_toplamini_yineleyen_satirlar_atilir_sayilar_kalir", async () => {
    const b = await yayimla(cokHucreli(600));
    const on = await dagilim(b, {}, TBK, 10);
    expect([on.satirlar.length, on.satirlar.every((x) => x.daire === "öbür yıl ve daireler")]).toEqual([SONUC_TURLERI.length, true]);
    const d = yineleyenSatirlariAt({ ...on, kapsam: `${on.kapsam} Ek çekince.` });
    expect(KararDagilimi.parse(d)).toEqual({ ...on, satirlar: [], kapsam: d.kapsam });
    expect(d.kapsam).toBe(`${on.kapsam.replace("Dağılım tür başına bir «öbür yıl ve daireler» satırında toplandı (15 satır).", "Yıl ve daire satırları yazılmadı; türlere göre sayılar tur_toplamlari alanındadır.")} Ek çekince.`);
    expect(d.kapsam).not.toContain("satırında toplandı");
    expect(yasakSozBul(d.kapsam)).toEqual([]);
    // Yıl ya da daire söyleyen satır kaldıysa hiçbiri atılmaz; anılmayan maddede atılacak satır yoktur.
    const kirk = await dagilim(b);
    expect(yineleyenSatirlariAt(kirk)).toBe(kirk);
    const yok = await dagilim(b, {}, { kanun_no: "6098", madde: "1" });
    expect(yineleyenSatirlariAt(yok)).toBe(yok);
  });

  test("tam_kirk_satir_toplanmaz", async () => {
    const hucre = (n: number): Kararlar => numarala(Array.from({ length: n }, (_, i) => kayit({ tarih: `${1980 + i}-01-15` })));
    expect((await dagilim(await yayimla(hucre(40)))).satirlar.map((x) => x.yil)).toEqual(Array.from({ length: 40 }, (_, i) => 2019 - i)); // eşitlikte yeni yıl önde
    const d = await dagilim(await yayimla(hucre(41)));
    expect(d.satirlar).toHaveLength(40);
    expect(d.satirlar.at(-1)).toEqual({ yil: null, daire: "öbür yıl ve daireler", tur: "onama", sayi: 2 });
  });

  test("usul_maddesi_kendi_kumesinden_sayilir", async () => {
    const usul = { maddeler: [], usul: ["6100/353"] };
    const b = await yayimla(numarala([kayit(usul), kayit({ ...usul, tur: "bozma" }), kayit()]));
    const d = await dagilim(b, {}, { kanun_no: "6100", madde: "353" });
    expect(d).toMatchObject({ kanun_no: "6100", madde: "353", payda: 2, tur_toplamlari: { onama: 1, bozma: 1 } });
    expect(d.kapsam).toContain("Usul maddesi olduğu için usul maddelerinin kümesinden sayıldı.");
    expect((await dagilim(b)).kapsam).not.toContain("Usul maddesi");
  });

  test("harfli_ve_onekli_madde_bulunur", async () => {
    const b = await yayimla(numarala([kayit({ maddeler: ["5237/53/Ç"] }), kayit({ maddeler: ["6098/geçici 3"] }), kayit({ maddeler: ["6098/3"], tur: "bozma" }), kayit({ maddeler: ["5237/53"], tur: "bozma" })]));
    for (const [yazilan, kanun_no, madde] of [["53/ç", "5237", "53/Ç"], ["53-Ç", "5237", "53/Ç"], ["geç. 3", "6098", "geçici 3"], ["Geçici Madde 3", "06098", "geçici 3"]] as const) {
      expect.soft(await dagilim(b, {}, { kanun_no, madde: yazilan }), yazilan).toMatchObject({ kanun_no: kanun_no.replace(/^0/, ""), madde, payda: 1, tur_toplamlari: { onama: 1, bozma: 0 } });
    }
  });

  test("anilmayan_madde_payda_sifir_doner", async () => {
    const b = await yayimla(numarala([kayit()]));
    const d = await dagilim(b, {}, { kanun_no: "6098", madde: "999" });
    expect(d).toMatchObject({ kanun_no: "6098", madde: "999", payda: 0, okunamayan: 0, satirlar: [] });
    expect(d.tur_toplamlari).toEqual(Object.fromEntries(SONUC_TURLERI.map((t) => [t, 0])));
    const yokluk = "Bu kapsamda maddeyi anan karar sayılmadı; bu, karar olmadığını göstermez.";
    expect(d.kapsam).toContain(yokluk);
    expect((await dagilim(b, { yil_bas: 2024 })).kapsam).toContain(yokluk); // süzgeç eledi: süzgeçsiz toplam yazılıdır
    expect((await dagilim(b, { yil_bas: 2024 })).kapsam).toContain("Süzgeç: 2024 ve sonrası; süzgeçsiz toplam 1 karar.");
    expect((await dagilim(b)).kapsam).not.toContain(yokluk);
  });

  test("obur_kumeler_paydaya_girmez_kapsamda_soylenir", async () => {
    const M = "6098/352";
    const b = await yayimla(
      numarala([
        ...[1, 2, 3, 4].map(() => kayit()),
        kayit({ eski_kanun_olabilir: [M], suc: [M] }),
        ...[1, 2].map(() => kayit({ maddeler: [], karsi_oy_maddeler: [M] })),
        kayit({ daire: "6-hukuk-dairesi" }),
        ...[1, 2, 3].map(() => kayit({ maddeler: [], degistiren: [M], tarih: "2015-01-05" })),
        kayit({ mahkeme: "diger", daire: "ornek-asliye-hukuk-mahkemesi" }), // ilk derece hiçbir kümede yoktur
      ]),
    );
    const d = await dagilim(b);
    expect(d.payda).toBe(6);
    const [karsiOy, degistiren, eski] = [
      "2 kararda bu madde yalnız kararın kapanışından sonra (karşı oy, imza notu) geçiyor; sayıya girmez.",
      "3 kararda başka bir hükmü değiştiren kanunun maddesi olarak anılıyor; sayıya girmez.",
      "Sayılan kararların 1 tanesinde kanunun numarası yazmıyor; aynı adlı eski kanunu anıyor olabilir.",
    ] as const;
    expect(d.kapsam.endsWith(`${karsiOy} ${degistiren} ${eski}`)).toBe(true);
    // Süzgeç bu sayılara da uygulanır; 0 olan yazılmaz.
    const suzulen = (await dagilim(b, { yil_bas: 2020 })).kapsam;
    expect(suzulen).toContain(karsiOy);
    expect(suzulen).not.toContain("değiştiren");
    expect((await dagilim(b, { daire: "6. HD" })).kapsam).not.toMatch(/geçiyor|anılıyor;|tanesinde/); // o dairede hiçbiri yok
  });

  test("tarihsiz_karar_yil_suzgecinde_disarida_ve_sayili", async () => {
    const b = await yayimla(numarala([kayit(), kayit({ tarih: null }), kayit({ tarih: null, daire: "6-hukuk-dairesi" }), kayit({ tarih: "2019-02-01" }), kayit({ tarih: null, maddeler: [], karsi_oy_maddeler: ["6098/352"] })]));
    expect(await dagilim(b)).toMatchObject({ payda: 4 }); // yalnız karşı oyda anan, tarihsizlerin sayısına da girmez
    const d = await dagilim(b, { yil_bas: 2020, yil_bit: 2022 });
    expect(d.payda).toBe(1);
    expect(d.kapsam).toContain("Süzgeç: 2020–2022 yılları; süzgeçsiz toplam 4 karar. Tarihi okunamayan 2 karar yıl süzgecinin dışında kaldı.");
    // Daire süzgeci tarihsizlere de uygulanır; yıl süzgeci yoksa tarihsiz karar sayılır.
    expect((await dagilim(b, { daire: "3. HD", yil_bas: 2021, yil_bit: 2021 })).kapsam).toContain("Süzgeç: «3. Hukuk Dairesi», 2021 yılı; süzgeçsiz toplam 4 karar. Tarihi okunamayan 1 karar");
    const daireli = await dagilim(b, { daire: "3. HD" });
    expect(daireli.payda).toBe(3);
    expect(daireli.kapsam).not.toContain("Tarihi okunamayan");
    expect((await dagilim(b, { yil_bit: 2019 })).kapsam).toContain("Süzgeç: 2019 ve öncesi;");
  });

  const BIRIMLER = [
    ["yargitay", "3-hukuk-dairesi", "3. Hukuk Dairesi", ["3. HD", "3 hd", "3HD", "Yargıtay 3. Hukuk Dairesi", "3. HUKUK DAİRESİ"]],
    ["yargitay", "hukuk-genel-kurulu", "Hukuk Genel Kurulu", ["HGK"]],
    ["danistay", "6-daire", "Danıştay 6. Daire", ["Danıştay 6. D.", "6. Daire", "Danıştay 6. Daire Başkanlığı"]],
    ["danistay", "idare-dava-daireleri-kurulu", "Danıştay İdare Dava Daireleri Kurulu", ["İDDK"]],
    ["aym_bireysel", "ikinci-bolum", "Anayasa Mahkemesi İkinci Bölüm", ["İkinci Bölüm", "2. Bölüm"]],
    ["aym_bireysel", "genel-kurul", "Anayasa Mahkemesi Genel Kurul", ["Genel Kurul"]],
    ["aym_norm", "aym_norm", "Anayasa Mahkemesi", null], // birimi yazılmamış karar: adı mahkemenin adıdır, süzgeçte bütün mahkemeyi seçer
    ["bam", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", ["Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi"]],
  ] as const;

  test("daire_kisaltmasi_ayni_anahtara_iner", async () => {
    const b = await yayimla(numarala(BIRIMLER.flatMap(([mahkeme, daire], i) => Array.from({ length: i + 1 }, () => kayit({ mahkeme, daire })))));
    expect(new Set((await dagilim(b)).satirlar.map((x) => x.daire))).toEqual(new Set(BIRIMLER.map((x) => x[2])));
    for (const [i, [, , ad, yazimlar]] of BIRIMLER.entries()) {
      for (const daire of yazimlar === null ? [] : [ad, ...yazimlar]) {
        // Yanıtta yazan ad da süzgeç olarak geri verilebilir.
        expect.soft((await dagilim(b, { daire })).satirlar, daire).toEqual([{ yil: 2021, daire: ad, tur: "onama", sayi: i + 1 }]);
      }
    }
    for (const daire of ["9. HD", "Örnek Daire", "Danıştay 3. Hukuk Dairesi"]) expect.soft((await dagilim(b, { daire })).payda, daire).toBe(0);
    expect((await dagilim(b, { daire: "Örnek Daire" })).kapsam).toContain("Süzgeç: «Örnek Daire»;"); // tanınmayan ad yazıldığı gibi görünür
  });

  test("mahkeme_suzgeci_butun_dairelerini_sayar_ve_kapsamda_yazar", async () => {
    const kararlar = numarala([
      kayit(),
      kayit({ daire: "hukuk-genel-kurulu", tarih: "2019-01-01" }),
      kayit({ daire: "6-hukuk-dairesi", tarih: null }),
      kayit({ mahkeme: "danistay", daire: "6-daire", tur: "iptal" }),
      kayit({ mahkeme: "bam", daire: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi" }),
      kayit({ mahkeme: "aym_bireysel", daire: "ikinci-bolum", tur: "ihlal" }),
      kayit({ mahkeme: "danistay", daire: "8-daire", maddeler: [], karsi_oy_maddeler: ["6098/352"] }),
    ]);
    const b = await yayimla(kararlar);
    const yargitay = await dagilim(b, { mahkeme: "yargitay" });
    expect([yargitay.payda, new Set(yargitay.satirlar.map((x) => x.daire))]).toEqual([3, new Set(["3. Hukuk Dairesi", "Hukuk Genel Kurulu", "6. Hukuk Dairesi"])]);
    expect(yargitay.kapsam).toContain("Süzgeç: yalnız Yargıtay kararları; süzgeçsiz toplam 6 karar.");
    expect(yargitay.kapsam).not.toContain("karşı oy, imza notu"); // o karar Danıştay'ındır
    const danistay = await dagilim(b, { mahkeme: "danistay" });
    expect([danistay.payda, danistay.kapsam.includes("Süzgeç: yalnız Danıştay kararları;"), danistay.kapsam.includes("1 kararda bu madde yalnız")]).toEqual([1, true, true]);
    // Öbür süzgeçlerle birlikte uygulanır.
    const yilli = await dagilim(b, { mahkeme: "yargitay", yil_bas: 2020 });
    expect([yilli.payda, yilli.kapsam.includes("Süzgeç: yalnız Yargıtay kararları, 2020 ve sonrası;")]).toEqual([1, true]);
    expect((await dagilim(b, { mahkeme: "danistay", daire: "3. HD" })).payda).toBe(0);
    // Karar listesi aynı kararları süzer.
    const liste = await maddeKararlari(o.ab, b, TBK, { mahkeme: "yargitay" }, { turBasina: 9, ust: 9 });
    expect([liste.toplam, liste.suzgecsiz, liste.secilen.every((x) => x.corpus_id.startsWith("yargitay:")), liste.secilen.length]).toEqual([3, 6, true, 3]);
    expect((await maddeKararlari(o.ab, b, TBK, { mahkeme: "danistay" }, { turBasina: 9, ust: 9 })).secilen.map((x) => x.corpus_id)).toEqual(["danistay:4"]);
  });

  test("daire_alanindaki_mahkeme_adi_butun_mahkemeyi_sayar", async () => {
    const b = await yayimla(
      numarala([
        kayit({ mahkeme: "aym_norm", daire: "aym_norm", tur: "iptal" }),
        kayit({ mahkeme: "aym_norm", daire: "genel-kurul", tur: "iptal" }),
        kayit({ mahkeme: "aym_bireysel", daire: "aym_bireysel", tur: "ihlal" }),
        kayit({ mahkeme: "aym_bireysel", daire: "birinci-bolum", tur: "ihlal" }),
        kayit({ mahkeme: "aym_bireysel", daire: "ikinci-bolum", tur: "ihlal", tarih: "2019-02-01" }),
        kayit({ mahkeme: "aym_bireysel", daire: "genel-kurul", tur: "ihlal" }),
        kayit(),
        kayit({ daire: "hukuk-genel-kurulu" }),
        kayit({ mahkeme: "danistay", daire: "6-daire", tur: "iptal" }),
        kayit({ mahkeme: "bam", daire: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi" }),
      ]),
    );
    const AYM = "Süzgeç: yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru); süzgeçsiz toplam 10 karar.";
    const beklenen: [SayimSuzgeci, number, string][] = [
      ...["Anayasa Mahkemesi", "ANAYASA MAHKEMESİ", "AYM", "aym"].map((daire): [SayimSuzgeci, number, string] => [{ daire }, 6, AYM]),
      [{ mahkeme: "aym" }, 6, AYM],
      [{ daire: "Yargıtay" }, 2, "Süzgeç: yalnız Yargıtay kararları;"],
      [{ daire: "danıştay" }, 1, "Süzgeç: yalnız Danıştay kararları;"],
      [{ daire: "AYM", yil_bas: 2020 }, 5, "yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru), 2020 ve sonrası;"],
      // Dar adlar yalnız kendi birimlerini sayar.
      [{ daire: "Birinci Bölüm" }, 1, "Süzgeç: «Birinci Bölüm»;"],
      [{ daire: "Anayasa Mahkemesi Genel Kurul" }, 2, "Süzgeç: «Anayasa Mahkemesi Genel Kurul»;"],
      [{ mahkeme: "aym", daire: "2. Bölüm" }, 1, "yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru), «İkinci Bölüm»;"],
      ...["Anayasa Mahkemesi Genel Kurulu", "AYM Genel Kurulu", "aym genel kurul"].map((daire): [SayimSuzgeci, number, string] => [{ daire }, 2, "Süzgeç: «Anayasa Mahkemesi Genel Kurul»;"]),
      [{ daire: "AYM 2. Bölüm" }, 1, "Süzgeç: «Anayasa Mahkemesi İkinci Bölüm»;"],
      [{ daire: "Genel Kurulu" }, 2, "Süzgeç: «Genel Kurul»;"],
      [{ daire: "AYM 3. Bölüm" }, 0, "Süzgeç: «AYM 3. Bölüm»;"], // öyle bir bölüm yoktur
    ];
    for (const [s, payda, soz] of beklenen) {
      const d = await dagilim(b, s);
      expect.soft([d.payda, d.kapsam.includes(soz)], `${JSON.stringify(s)} ${d.kapsam}`).toEqual([payda, true]);
      expect.soft((await maddeKararlari(o.ab, b, TBK, s, { turBasina: 9, ust: 9 })).toplam, JSON.stringify(s)).toBe(payda); // liste aynı kararları süzer
    }
  });

  test("ayni_adi_tasiyan_birimler_tek_satirdir", async () => {
    // Genel Kurul hem norm denetiminde hem bireysel başvuruda karar verir: iki mahkemenin sayısı aynı adla iki satır olmaz.
    const b = await yayimla(numarala([kayit({ mahkeme: "aym_norm", daire: "genel-kurul" }), kayit({ mahkeme: "aym_bireysel", daire: "genel-kurul" }), kayit({ mahkeme: "danistay", daire: "genel-kurul" })]));
    expect((await dagilim(b)).satirlar).toEqual([
      { yil: 2021, daire: "Anayasa Mahkemesi Genel Kurul", tur: "onama", sayi: 2 },
      { yil: 2021, daire: "genel-kurul", tur: "onama", sayi: 1 }, // aynı anahtar başka mahkemede başka birimdir
    ]);
  });

  test("dizindeki_sayiyi_tutmayan_uye_hatadir", async () => {
    const b = await yayimla(numarala([kayit(), kayit({ tur: "bozma" })]));
    await dizinDegistir("6098/352", (d) => (d.maddeler["6098/352"]!.l[0]![2] = 3));
    await expect(maddeDagilimi(o.ab, b, TBK, {})).rejects.toThrow(/^sayim_bozuk$/);
    sayimOnbelleginiBosalt();
    await expect(maddeKararlari(o.ab, b, TBK, {}, { turBasina: 5, ust: 3 })).rejects.toThrow(/^sayim_bozuk$/);
  });

  test("baska_maddenin_uyesi_okunmaz", async () => {
    // Aynı kovadaki iki maddenin yerleri karışırsa sayı öbür maddenin diye verilmez.
    const obur = Array.from({ length: 5_000 }, (_, i) => `6098/${i + 1000}`).find((m) => kovaNo(m) === kovaNo("6098/352"))!;
    const b = await yayimla(numarala([kayit(), kayit({ maddeler: [obur], tur: "bozma" })]));
    await dizinDegistir("6098/352", (d) => (d.maddeler["6098/352"]!.d = d.maddeler[obur]!.d));
    await expect(maddeDagilimi(o.ab, b, TBK, {})).rejects.toThrow(/^sayim_bozuk$/);
    // Baska kovanin ya da surumun dizini de okunmaz.
    for (const degistir of [(d: KovaDizini) => (d.kova = 1), (d: KovaDizini) => (d.surum = "2026-12")]) {
      await yayimla(numarala([kayit()]));
      await dizinDegistir("6098/352", (d) => void degistir(d));
      await expect.soft(maddeDagilimi(o.ab, b, TBK, {})).rejects.toThrow(/^sayim_bozuk$/);
    }
  });
});

// --- bellek ve sürüm değişimi -----------------------------------------------------------------------------------------------------

describe("bellek", () => {
  test("son_dort_kova_dizini_bellekte_kalir", async () => {
    // Beş ayrı kovadan beş madde.
    const maddeler = [...new Map(Array.from({ length: 200 }, (_, i) => [kovaNo(`6098/${i + 1}`), String(i + 1)])).values()].slice(0, 5);
    const b = await yayimla(numarala(maddeler.map((m) => kayit({ maddeler: [`6098/${m}`] }))));
    const oku = async (madde: string): Promise<boolean> => {
      o.okunan.length = 0;
      expect((await dagilim(b, {}, { kanun_no: "6098", madde })).payda).toBe(1);
      return o.okunan.includes(dizinAdi(`6098/${madde}`));
    };
    const [bir, iki, uc, dort, bes] = maddeler as [string, string, string, string, string];
    for (const m of [bir, iki, uc, dort]) expect.soft(await oku(m), m).toBe(true);
    for (const m of [bir, iki, uc, dort, bir]) expect.soft(await oku(m), m).toBe(false);
    expect(await oku(bes)).toBe(true); // en uzun süredir okunmayan (iki) çıkar
    expect(await oku(bir)).toBe(false);
    expect(await oku(iki)).toBe(true);
  });

  test("silinen_surumde_isaret_tazelenir", async () => {
    const sil = async (surum: string): Promise<void> => {
      for (const x of (await R2.list({ prefix: surumYolu(surum), limit: 500 })).objects) await R2.delete(x.key);
    };
    const eski = await yayimla(numarala([kayit()]));
    await dagilim(eski); // dizin bellekte
    await surumYaz(o.ab, { surum: "2027-03", tarih: "2027-03-02", kararlar: numarala([kayit(), kayit({ tur: "bozma" })]) });
    expect((await dagilim(eski)).surum).toBe("2027-01"); // eski sürüm dururken yanıt onundur
    await sil("2027-01");
    const d = await dagilim(eski);
    expect(d).toMatchObject({ payda: 2, surum: "2027-03", sayim_tarihi: "2027-03-02" });
    expect(d.kapsam).toContain("Yargıtay 2 karar"); // kapsam da yeni sürümündür
    expect(d.kapsam).toContain("Sayım günü 2 Mart 2027");
    expect(await maddeKararlari(o.ab, eski, TBK, {}, { turBasina: 5, ust: 3 })).toMatchObject({ toplam: 2 });
    expect(await sayimBilgisi(o.ab)).toMatchObject({ surum: "2027-03" });

    // Yayımdaki sürümün nesnesi yoksa bir kez denenir, sonra hata verir; yayından kaldırılmışsa sayı uydurulmaz.
    await sil("2027-03");
    o.okunan.length = 0;
    await expect(maddeDagilimi(o.ab, eski, TBK, {})).rejects.toThrow("sayim_nesnesi_yok");
    expect(o.okunan.length).toBeLessThanOrEqual(6);
    await isaretYaz(o.ab, null);
    sayimOnbelleginiBosalt();
    await expect(maddeDagilimi(o.ab, eski, TBK, {})).rejects.toThrow("sayim_yayinda_degil");
  });

  test("ayni_adla_yeniden_yayimlanan_surum_eski_dizinle_okunmaz", async () => {
    const b = await yayimla(numarala([kayit()]));
    await dagilim(b);
    o.simdi = new Date(o.simdi.getTime() + 11 * 60_000);
    await surumYaz(o.ab, { surum: "2027-01", kararlar: numarala([kayit(), kayit({ maddeler: ["6098/352", "6098/1"], tur: "bozma" })]) });
    expect((await dagilim((await sayimBilgisi(o.ab))!)).payda).toBe(2);
  });

  test("r2_hatasi_sayim_yok_gibi_gorunmez", async () => {
    const kararlar = numarala([kayit()]);
    const b = await yayimla(kararlar);
    for (const dusen of [GUNCEL_ANAHTARI, OZET]) {
      sayimOnbelleginiBosalt();
      o.hata = (anahtar) => (anahtar === dusen ? new Error("r2_gecici") : undefined);
      await expect.soft(sayimBilgisi(o.ab), dusen).rejects.toThrow("r2_gecici");
      o.hata = undefined;
      expect.soft(await sayimBilgisi(o.ab), dusen).toMatchObject({ surum: "2027-01" }); // hata bellekte kalmaz
    }
    for (const dusen of [dizinAdi("6098/352"), surumYolu("2027-01", kovaAdi(kovaNo("6098/352"), "bin"))]) {
      sayimOnbelleginiBosalt();
      o.hata = (anahtar) => (anahtar === dusen ? new Error("r2_gecici") : undefined);
      await expect.soft(maddeDagilimi(o.ab, b, TBK, {}), dusen).rejects.toThrow("r2_gecici");
      await expect.soft(maddeKararlari(o.ab, b, TBK, {}, { turBasina: 5, ust: 3 }), dusen).rejects.toThrow("r2_gecici");
      o.hata = undefined;
      expect.soft(await dagilim(b), dusen).toMatchObject({ payda: 1 });
    }
  });
});

// --- karar listesi ----------------------------------------------------------------------------------------------------------------

describe("maddeKararlari", () => {
  const AZAMI = { turBasina: 2, ust: 1 };
  const GOREV_7 = { turBasina: 5, ust: 3 };
  /** Son çağrıda okunan liste üyeleri; aralık okumalarının ilki dağılım üyesidir. */
  const uyeSayisi = (): number => o.okunan.filter((x) => x.includes("@")).length - 1;
  const say = (l: readonly { tur: SonucTuru }[], tur: SonucTuru): number => l.filter((x) => x.tur === tur).length;
  const adet = (n: number, ek: Partial<KararKaydi>): KararKaydi[] => Array.from({ length: n }, () => kayit(ek));

  test("liste_yeniden_eskiye_tur_basina_sinirli", async () => {
    const tarihli = (tur: SonucTuru, tarih: string | null, ek: Partial<KararKaydi> = {}): KararKaydi => kayit({ tur, tarih, ...ek });
    const kararlar = numarala([
      tarihli("onama", "2019-01-01"), // 1
      tarihli("onama", "2022-01-01"), // 2
      tarihli("onama", null), // 3
      tarihli("onama", "2021-01-01"), // 4
      tarihli("bozma", "2015-01-01", { karsi_oy: true }), // 5
      tarihli("okunamadi", "2024-01-01"), // 6
      tarihli("ret", null, { karsi_oy: null }), // 7
      tarihli("bozma", "2020-06-01", { daire: "hukuk-genel-kurulu" }), // 8
      tarihli("onama", "2018-06-01", { daire: "hukuk-genel-kurulu" }), // 9
      tarihli("istemin_reddi", "2010-01-01", { mahkeme: "danistay", daire: "6-daire" }), // 10
      tarihli("bozma", "2023-01-01", { maddeler: ["6098/1"] }), // başka madde
      tarihli("bozma", "2023-01-01", { maddeler: [], karsi_oy_maddeler: ["6098/352"] }), // yalnız karşı oyda
    ]);
    const b = await yayimla(kararlar);
    const { secilen, ...sayilar } = await maddeKararlari(o.ab, b, TBK, {}, AZAMI);
    // 8 üst kurul payından gelir; o pay dolunca 9 onama sayılır ve onamanın iki yeri dolmuştur.
    expect(secilen.map((x) => x.corpus_id)).toEqual(["yargitay:2", "yargitay:4", "yargitay:8", "yargitay:5", "danistay:10", "yargitay:7"]);
    expect(secilen[3]).toEqual({ corpus_id: "yargitay:5", tarih: "2015-01-01", tur: "bozma", daire: "3-hukuk-dairesi", karsi_oy: true });
    expect(secilen[5]).toEqual({ corpus_id: "yargitay:7", tarih: null, tur: "ret", daire: "3-hukuk-dairesi", karsi_oy: null });
    expect(sayilar).toEqual({ bakilan: 10, toplam: 10, suzgecsiz: 10, eksik: [] });
    expect(o.okunan).toHaveLength(3); // dizin, dağılım üyesi, tek liste üyesi

    const suz = async (s: SayimSuzgeci) => (await maddeKararlari(o.ab, b, TBK, s, AZAMI)).secilen.map((x) => x.corpus_id);
    expect(await suz({ yil_bas: 2019, yil_bit: 2021 })).toEqual(["yargitay:4", "yargitay:8", "yargitay:1"]); // tarihsizler girmez
    expect(await suz({ daire: "HGK" })).toEqual(["yargitay:8", "yargitay:9"]);
    expect(await suz({ daire: "Danıştay 6. D." })).toEqual(["danistay:10"]);
    expect(await suz({ daire: "9. HD" })).toEqual([]);
    // Sayılar da süzgeçlidir; süzgeçsiz olanı ayrıdır.
    expect(await maddeKararlari(o.ab, b, TBK, { yil_bas: 2019 }, AZAMI)).toMatchObject({ bakilan: 5, toplam: 5, suzgecsiz: 10 });
    expect(await maddeKararlari(o.ab, b, TBK, { daire: "9. HD" }, AZAMI)).toEqual({ secilen: [], bakilan: 0, toplam: 0, suzgecsiz: 10, eksik: [] });
    expect(await maddeKararlari(o.ab, b, TBK, {}, { turBasina: 1, ust: 0 }).then((x) => x.secilen.map((y) => y.corpus_id))).toEqual(["yargitay:2", "yargitay:8", "danistay:10", "yargitay:7"]);
  });

  test("ust_kurullar_dort_tanedir", async () => {
    const kurullar = ["hukuk-genel-kurulu", "ceza-genel-kurulu", "idare-dava-daireleri-kurulu", "vergi-dava-daireleri-kurulu"];
    const b = await yayimla(numarala([...kurullar, "3-hukuk-dairesi"].map((daire, i) => kayit({ daire, tarih: `2020-01-0${9 - i}`, mahkeme: daire.includes("dava") ? "danistay" : "yargitay" }))));
    const { secilen } = await maddeKararlari(o.ab, b, TBK, {}, { turBasina: 0, ust: 9 });
    expect(secilen.map((x) => x.daire)).toEqual(kurullar);
  });

  test("yalniz_gereken_yillar_okunur", async () => {
    const yilda = (yil: number, n: number): KararKaydi[] => Array.from({ length: n }, (_, i) => kayit({ tarih: `${yil}-0${1 + i}-01` }));
    const kararlar = numarala([...[2016, 2017, 2018, 2019, 2020, 2021].flatMap((y) => yilda(y, 3)), kayit({ tarih: null, tur: "bozma" }), kayit({ tarih: "2014-01-01", tur: "okunamadi" })]);
    const b = await yayimla(kararlar, { uyeSatiri: 3 }); // yıl başına bir üye, tarihsizler ayrı
    // Üyelerin dizindeki sırasına dayanılmaz.
    await dizinDegistir("6098/352", (d) => d.maddeler["6098/352"]!.l.reverse());
    const oku = async (s: SayimSuzgeci, turBasina: number) => {
      o.okunan.length = 0;
      const { secilen, ...r } = await maddeKararlari(o.ab, b, TBK, s, { turBasina, ust: 3 });
      return { uye: uyeSayisi(), yillar: [...new Set(secilen.map((x) => x.tarih?.slice(0, 4) ?? null))], ...r };
    };
    const ORTAK = { suzgecsiz: 20, eksik: [] };
    expect(await oku({}, 5)).toEqual({ uye: 3, yillar: ["2021", "2020", null], bakilan: 7, toplam: 20, ...ORTAK });
    expect(await oku({}, 20)).toEqual({ uye: 7, yillar: ["2021", "2020", "2019", "2018", "2017", "2016", null], bakilan: 19, toplam: 20, ...ORTAK }); // yalnız okunamayan kararı olan 2014 inmez
    expect(await oku({ yil_bas: 2016, yil_bit: 2017 }, 5)).toEqual({ uye: 2, yillar: ["2017", "2016"], bakilan: 6, toplam: 6, ...ORTAK });
    expect(await oku({ yil_bit: 2016 }, 5)).toEqual({ uye: 1, yillar: ["2016"], bakilan: 3, toplam: 4, ...ORTAK });
    expect(await oku({ yil_bas: 2024 }, 5)).toEqual({ uye: 0, yillar: [], bakilan: 0, toplam: 0, ...ORTAK });
  });

  test("ayni_yilin_uyeleri_yeniden_eskiye_okunur", async () => {
    const b = await yayimla(numarala(["2021-01-01", "2021-02-01", "2021-03-01", "2021-04-01"].map((tarih) => kayit({ tarih }))), { uyeSatiri: 2 });
    await dizinDegistir("6098/352", (d) => d.maddeler["6098/352"]!.l.reverse());
    const r = await maddeKararlari(o.ab, b, TBK, {}, { turBasina: 1, ust: 0 });
    expect(r).toMatchObject({ secilen: [{ tarih: "2021-04-01" }], bakilan: 2, eksik: [] });
  });

  test("seyrek_yil_ileri_tarih_ve_dar_daire_karari_gizlemez", async () => {
    // Gerçek üye sınırıyla (5.000): üç madde de yıllara bölünür.
    const [seyrek, ileri, dar] = ["6098/1", "6098/2", "6098/3"] as const;
    const b = await yayimla(
      numarala([
        ...[2, 3, 4, 6].flatMap((n, i) => adet(n, { maddeler: [seyrek], tarih: `${2025 - i}-03-01` })),
        ...[2021, 2020].flatMap((yil) => adet(2_500, { maddeler: [seyrek], tur: "bozma", tarih: `${yil}-03-01` })),
        ...[2031, 2042, 2098, 2201].map((yil) => kayit({ maddeler: [ileri], tarih: `${yil}-03-01` })),
        ...adet(4_000, { maddeler: [ileri], tur: "bozma", tarih: "2020-03-01" }),
        ...adet(4_000, { maddeler: [ileri], tur: "ret", tarih: "2019-03-01" }),
        ...adet(21_000, { maddeler: [dar] }),
        ...adet(300, { maddeler: [dar], daire: "9-ceza-dairesi", tarih: "2015-03-01" }),
      ]),
    );
    const oku = async (madde: string, s: SayimSuzgeci = {}) => {
      o.okunan.length = 0;
      const m = { kanun_no: "6098", madde: madde.slice(5) };
      const r = await maddeKararlari(o.ab, b, m, s, GOREV_7);
      expect.soft(r.toplam).toBe((await dagilim(b, s, m)).payda);
      expect.soft(r.eksik).toEqual([]);
      return r;
    };
    const a = await oku(seyrek);
    expect([say(a.secilen, "onama"), say(a.secilen, "bozma"), a.secilen.length]).toEqual([5, 5, 10]);
    expect(a.bakilan).toBe(2 + 3 + 2_500);
    const i = await oku(ileri);
    expect([say(i.secilen, "bozma"), say(i.secilen, "ret"), say(i.secilen, "onama")]).toEqual([5, 5, 4]);
    expect(i.secilen.slice(-4).map((x) => x.tarih!.slice(0, 4))).toEqual(["2201", "2098", "2042", "2031"]); // sona gider ama düşmez
    const d = await oku(dar, { daire: "9. CD" });
    expect([d.toplam, d.bakilan, d.secilen.length, d.suzgecsiz]).toEqual([300, 300, 5, 21_300]);
    expect(new Set(d.secilen.map((x) => x.daire))).toEqual(new Set(["9-ceza-dairesi"]));
  }, 60_000);

  test("sayim_gununden_sonraki_tarih_tarihsizlerle_sona_gider", async () => {
    const tarihler = ["2027-03-01", null, "2027-01-20", "2031-01-01", "2026-12-31", "2027-01-21", null];
    const kararlar = numarala(tarihler.map((tarih) => kayit({ tarih })));
    const beklenen = ["yargitay:3", "yargitay:5", "yargitay:2", "yargitay:7", "yargitay:4", "yargitay:1", "yargitay:6"]; // sayım günü 2027-01-20
    for (const uyeSatiri of [5_000, 3]) {
      const b = await yayimla(kararlar, { uyeSatiri });
      const kimlikler = async (turBasina: number, s: SayimSuzgeci = {}) => (await maddeKararlari(o.ab, b, TBK, s, { turBasina, ust: 0 })).secilen.map((x) => x.corpus_id);
      expect.soft(await kimlikler(9)).toEqual(beklenen);
      o.okunan.length = 0;
      expect.soft(await kimlikler(2)).toEqual(beklenen.slice(0, 2));
      expect.soft(uyeSayisi()).toBe(uyeSatiri === 3 ? 2 : 1); // pay 2027 ve 2026 ile doldu: 2031 ve tarihsizler okunmaz
      expect.soft(await kimlikler(9, { yil_bas: 2027 })).toEqual(["yargitay:3", "yargitay:4", "yargitay:1", "yargitay:6"]); // yıl süzgeci dağılımdaki gibidir
      expect.soft((await dagilim(b, { yil_bas: 2027 })).payda).toBe(4);
    }
  });

  test("okuma_siniri_asilinca_eksik_turler_soylenir", async () => {
    const [satirli, uyeli] = ["6098/1", "6098/2"] as const;
    const TURLER = ["onama", "bozma", "ret", "gonderme"] as const;
    const kararlar = numarala([
      // 2021'in son üyesindeki tek onama 20.000 satırın ötesindedir; 2015'in on reddi ucuzdur.
      ...adet(21_000, { maddeler: [satirli], tur: "bozma" }),
      kayit({ maddeler: [satirli], tarih: "2021-01-01" }),
      ...adet(10, { maddeler: [satirli], tur: "ret", tarih: "2015-03-01" }),
      // Yirmi yılın her biri bir üyedir, dört tür sırayla.
      ...Array.from({ length: 20 }, (_, i) => adet(i === 19 ? 501 : 1, { maddeler: [uyeli], tur: TURLER[i % 4]!, tarih: `${2025 - i}-03-01` })).flat(),
      ...adet(4_600, { maddeler: [uyeli], tur: "okunamadi", tarih: "2001-03-01" }),
    ]);
    const b = await yayimla(kararlar);
    const oku = async (madde: string) => {
      o.okunan.length = 0;
      return await maddeKararlari(o.ab, b, { kanun_no: "6098", madde: madde.slice(5) }, {}, GOREV_7);
    };
    const s = await oku(satirli);
    expect(s.eksik).toEqual(["onama"]);
    expect([say(s.secilen, "bozma"), say(s.secilen, "ret"), say(s.secilen, "onama")]).toEqual([5, 5, 0]);
    expect(s.bakilan).toBe(15_010); // dördüncü 5.000 sığmaz
    sayimOnbelleginiBosalt();
    o.ayniAnda = 0;
    const u = await oku(uyeli);
    expect([uyeSayisi(), o.okunan.length, o.ayniAnda]).toEqual([16, 18, 6]); // dizin, dağılım üyesi, 16 liste üyesi
    expect(u.eksik).toEqual([...TURLER].sort((x, y) => SONUC_TURLERI.indexOf(x) - SONUC_TURLERI.indexOf(y)));
    expect(TURLER.map((t) => say(u.secilen, t))).toEqual([4, 4, 4, 4]);
    o.okunan.length = 0;
    sayimOnbelleginiBosalt();
    await maddeKararlari(o.ab, (await sayimBilgisi(o.ab))!, { kanun_no: "6098", madde: "2" }, {}, GOREV_7);
    expect(o.okunan).toHaveLength(20); // işaret ve özetle
    // Aynı madde bir tür az istenince sınıra sığar.
    expect((await maddeKararlari(o.ab, b, { kanun_no: "6098", madde: "2" }, {}, { turBasina: 4, ust: 0 })).eksik).toEqual([]);
  }, 60_000);

  test("siniri_asan_yil_atlanir_sigan_yil_okunur", async () => {
    const yil = (y: number, dolgu: number, tur: SonucTuru, n: number): KararKaydi[] => [...adet(dolgu, { tur: "okunamadi", tarih: `${y}-02-01` }), ...adet(n, { tur, tarih: `${y}-03-01` })];
    // Üç dolu yıldan sonra iptalin 5.000 satırı sığmaz, daha seyrek gondermenin 3.000 satırı sığar.
    const b = await yayimla(numarala([...yil(2021, 4_900, "onama", 100), ...yil(2020, 4_900, "bozma", 100), ...yil(2019, 4_900, "karma", 100), ...yil(2018, 4_990, "iptal", 10), ...yil(2017, 2_999, "gonderme", 1), ...yil(2016, 0, "ret", 10)]));
    const r = await maddeKararlari(o.ab, b, TBK, {}, GOREV_7);
    expect(r.eksik).toEqual(["iptal"]);
    expect([say(r.secilen, "gonderme"), say(r.secilen, "iptal"), r.bakilan]).toEqual([1, 0, 18_010]);
  }, 60_000);

  test("sure_dolunca_yeni_okuma_baslamaz_eksik_soylenir", async () => {
    const b = await yayimla(numarala(Array.from({ length: 9 }, (_, i) => kayit({ tarih: `${2021 - i}-03-01` }))), { uyeSatiri: 1 });
    const oku = async (butceMs?: number) => {
      o.okunan.length = 0;
      const { secilen, ...r } = await maddeKararlari(o.ab, b, TBK, {}, { turBasina: 9, ust: 0, butceMs });
      return { uye: uyeSayisi(), secilen: secilen.length, ...r };
    };
    const ORTAK = { toplam: 9, suzgecsiz: 9 };
    // Her liste üyesi 100 ms sürer.
    o.hata = (anahtar) => (anahtar.endsWith(".bin") && o.okunan.some((x) => x.includes("@")) ? void (o.simdi = new Date(o.simdi.getTime() + 100)) : undefined);
    expect(await oku(600)).toEqual({ uye: 6, secilen: 6, bakilan: 6, eksik: ["onama"], ...ORTAK });
    expect(await oku(601)).toEqual({ uye: 9, secilen: 9, bakilan: 9, eksik: [], ...ORTAK });
    expect(await oku()).toEqual({ uye: 9, secilen: 9, bakilan: 9, eksik: [], ...ORTAK });
    expect(await oku(0)).toEqual({ uye: 0, secilen: 0, bakilan: 0, eksik: ["onama"], ...ORTAK });
  });

  test("birlikte_okunan_uyelerden_biri_dusunce_yarim_yanit_donmez", async () => {
    // 2021 iki üyedir: yeni üyesi düşüp atlansaydı, onamanın payı eski üyeyle dolar ve `eksik` boş kalırdı.
    const yil = (y: number, tur: SonucTuru, n: number): KararKaydi[] => Array.from({ length: n }, (_, i) => kayit({ tur, tarih: `${y}-0${1 + i}-01` }));
    const b = await yayimla(numarala([...yil(2021, "onama", 4), ...yil(2020, "bozma", 2), ...yil(2019, "ret", 2)]), { uyeSatiri: 2 });
    const oku = () => maddeKararlari(o.ab, b, TBK, {}, { turBasina: 2, ust: 0 });
    for (const dusen of [1, 2, 3]) {
      let uye = 0; // 0: dağılım üyesi
      o.hata = (anahtar) => (anahtar.endsWith(".bin") && uye++ === dusen ? new Error("r2_dustu") : undefined);
      await expect.soft(oku(), `${dusen}. üye`).rejects.toThrow(/^r2_dustu$/);
      expect.soft(uye, "üçü birlikte istenir").toBe(4);
    }
    o.hata = undefined;
    expect(await oku()).toMatchObject({ secilen: [{ tarih: "2021-04-01" }, { tarih: "2021-03-01" }, { tur: "bozma" }, { tur: "bozma" }, { tur: "ret" }, { tur: "ret" }], bakilan: 6, eksik: [] });
  });

  test("bolunmus_ve_bolunmemis_madde_ayni_listeyi_verir", async () => {
    let a = 23;
    const r = (n: number): number => Math.floor(((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
    const sec = <T>(l: readonly T[]): T => l[r(l.length)]!;
    const BIRIM = [["yargitay", "3-hukuk-dairesi"], ["yargitay", "hukuk-genel-kurulu"], ["danistay", "6-daire"], ["danistay", "vergi-dava-daireleri-kurulu"], ["aym_bireysel", "aym_bireysel"], ["bam", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi"]] as const;
    // On beş madde, her birinde başka türler ve yıllar; kurul kararı, tarihsiz ve ileri tarihli karar da vardır.
    const maddeler = Array.from({ length: 15 }, (_, i) => `6098/${i + 1}`);
    const kararlar = numarala(
      maddeler.flatMap((madde) => {
        const turler = SONUC_TURLERI.filter(() => r(3) === 0).concat("onama");
        const yillar = Array.from({ length: 1 + r(7) }, () => 2008 + r(18));
        return Array.from({ length: 8 + r(50) }, () => {
          const [mahkeme, daire] = sec(BIRIM);
          const tarih = r(9) === 0 ? null : r(15) === 0 ? "2031-05-01" : `${sec(yillar)}-0${1 + r(9)}-1${r(3)}`;
          return kayit({ maddeler: [madde], mahkeme, daire, tarih, tur: sec(turler), karsi_oy: sec([true, false, null]) });
        });
      }),
    );
    /** Kural, bütün listeye uygulanır: okuma yolunu bilmez. */
    const beklenen = (madde: string, s: SayimSuzgeci, azami: { turBasina: number; ust: number }): { id: string; tur: SonucTuru }[] => {
      const satir = ([id, k]: [string, KararKaydi]): string => JSON.stringify([k.tarih, k.tur, k.daire, k.karsi_oy, id]);
      const grup = (t: string | null): number => (t === null ? 1 : t > "2027-01-20" ? 2 : 0);
      const l = kararlar
        .filter(([, k]) => k.maddeler[0] === madde && k.tur !== "okunamadi" && (s.daire === undefined || k.daire === "3-hukuk-dairesi") && (s.yil_bas === undefined || (k.tarih !== null && Number(k.tarih.slice(0, 4)) >= s.yil_bas)))
        .sort((x, y) => grup(x[1].tarih) - grup(y[1].tarih) || ((x[1].tarih ?? "") > (y[1].tarih ?? "") ? -1 : (x[1].tarih ?? "") < (y[1].tarih ?? "") ? 1 : satir(x) < satir(y) ? -1 : 1));
      const n: Record<string, number> = {};
      return l.flatMap(([id, k]) => {
        const pay = /kurulu$/.test(k.daire) && (n.ust ?? 0) < azami.ust ? "ust" : k.tur;
        n[pay] = (n[pay] ?? 0) + 1;
        return pay === "ust" || n[pay]! <= azami.turBasina ? [{ id, tur: k.tur }] : [];
      });
    };
    const azami = { turBasina: 3, ust: 2 };
    let eksiksiz = 0;
    let eksikli = 0;
    for (const uyeSatiri of [5_000, 6, 2]) {
      const b = await yayimla(kararlar, { uyeSatiri });
      for (const madde of maddeler) {
        for (const s of [{}, { yil_bas: 2017 }, { daire: "3. HD" }] as SayimSuzgeci[]) {
          o.okunan.length = 0;
          const ad = `${uyeSatiri} ${madde} ${JSON.stringify(s)}`;
          const m = { kanun_no: "6098", madde: madde.slice(5) };
          const g = await maddeKararlari(o.ab, b, m, s, azami);
          expect.soft(uyeSayisi(), ad).toBeLessThanOrEqual(16);
          const tam = beklenen(madde, s, azami);
          const gelen = g.secilen.map((x) => x.corpus_id);
          if (g.eksik.length === 0) {
            expect.soft(gelen, ad).toEqual(tam.map((x) => x.id));
            if (uyeSatiri < 5_000) eksiksiz++;
          } else {
            eksikli++;
            // Adı eksikte geçmeyen türün hiçbir kararı atlanmamıştır.
            for (const { id, tur } of tam) if (!g.eksik.includes(tur)) expect.soft(gelen, `${ad} ${id}`).toContain(id);
            expect.soft(tam.length, ad).toBeGreaterThan(0);
          }
          if (uyeSatiri === 5_000) expect.soft(g.eksik, ad).toEqual([]);
          const { payda, tur_toplamlari } = await dagilim(b, s, m);
          expect.soft([g.toplam, g.eksik.filter((t) => tur_toplamlari[t] === 0)], ad).toEqual([payda, []]);
          expect.soft(g.bakilan, ad).toBeLessThanOrEqual(g.toplam);
          expect.soft(g.suzgecsiz, ad).toBe(kararlar.filter(([, k]) => k.maddeler[0] === madde).length);
        }
      }
    }
    expect(eksiksiz).toBeGreaterThan(30); // iki dal da sınanmıştır
    expect(eksikli).toBeGreaterThan(5);
  }, 120_000);

  test("birimi_yazilmamis_aym_karari_listede_de_ayni_adla_suzulur", async () => {
    const b = await yayimla(numarala([kayit({ mahkeme: "aym_bireysel", daire: "aym_bireysel", tur: "ihlal" }), kayit()]));
    const s = { daire: "Anayasa Mahkemesi" };
    expect((await dagilim(b, s)).payda).toBe(1);
    expect((await maddeKararlari(o.ab, b, TBK, s, AZAMI)).secilen.map((x) => x.corpus_id)).toEqual(["aym_bb:1"]);
  });

  test("dagilimla_tutmayan_liste_hatadir", async () => {
    const obur = Array.from({ length: 5_000 }, (_, i) => `6098/${i + 1000}`).find((m) => kovaNo(m) === kovaNo("6098/352"))!;
    const b = await yayimla(numarala([kayit(), kayit({ maddeler: [obur], tur: "bozma" })]));
    await dizinDegistir("6098/352", (d) => (d.maddeler["6098/352"]!.l = d.maddeler[obur]!.l)); // satır sayısı aynı, kararlar başka maddenin
    await expect(maddeKararlari(o.ab, b, TBK, {}, AZAMI)).rejects.toThrow(/^sayim_bozuk$/);
    // Aranan karar bulunsa da dağılımın saymadığı karar görülürse yanıt verilmez.
    const yillar = (madde: string, tur: SonucTuru): KararKaydi[] => [kayit({ maddeler: [madde], tarih: "2021-02-01" }), kayit({ maddeler: [madde], tur, tarih: "2021-01-01" }), kayit({ maddeler: [madde], tarih: "2020-01-01" })];
    const karisik = await yayimla(numarala([...yillar("6098/352", "onama"), ...yillar(obur, "bozma")]), { uyeSatiri: 2 });
    await dizinDegistir("6098/352", (d) => (d.maddeler["6098/352"]!.l[0] = d.maddeler[obur]!.l[0]!));
    await expect(maddeKararlari(o.ab, karisik, TBK, {}, { turBasina: 1, ust: 0 })).rejects.toThrow(/^sayim_bozuk$/);
    // Toplam tutsa da her üyenin satır sayısı dizindekidir.
    const bolunmus = await yayimla(numarala(["2021-01-01", "2021-02-01", "2020-01-01", "2020-02-01"].map((tarih) => kayit({ tarih }))), { uyeSatiri: 2 });
    await dizinDegistir("6098/352", (d) => {
      const [yeni, eski] = d.maddeler["6098/352"]!.l;
      yeni![2]++;
      eski![2]--;
    });
    await expect(maddeKararlari(o.ab, bolunmus, TBK, {}, AZAMI)).rejects.toThrow(/^sayim_bozuk$/);
  });

  test("her_tur_dolunca_okuma_durur", async () => {
    const turler = SONUC_TURLERI.filter((t) => t !== "okunamadi");
    const b = await yayimla(numarala([2021, 2020].flatMap((yil) => turler.map((tur) => kayit({ tur, tarih: `${yil}-01-01` })))), { uyeSatiri: turler.length });
    const r = await maddeKararlari(o.ab, b, TBK, {}, { turBasina: 1, ust: 0 });
    expect(r).toMatchObject({ bakilan: turler.length, toplam: 2 * turler.length });
    expect(r.secilen.every((x) => x.tarih === "2021-01-01")).toBe(true);
    expect(uyeSayisi()).toBe(1);
  });

  test("usul_ve_anilmayan_maddede_toplam_sifirdir", async () => {
    const b = await yayimla(numarala([kayit({ maddeler: [], usul: ["6100/353"] })]));
    for (const m of [{ kanun_no: "6100", madde: "353" }, TBK]) expect.soft(await maddeKararlari(o.ab, b, m, {}, AZAMI)).toEqual({ secilen: [], bakilan: 0, toplam: 0, suzgecsiz: 0, eksik: [] });
  });
});

// --- künye --------------------------------------------------------------------------------------------------------------------------

test("kunyeler_tek_sorguyla_birincil_anahtardan_gelir", async () => {
  const ekle = SOGUK.prepare(
    "INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256) VALUES (?1, 'yargitay', '3. Hukuk Dairesi', '3-hukuk-dairesi', ?2, NULL, '2021-05-04', 100, 0, 'korpus/p.gz', ?3, 10, 'x')",
  );
  await SOGUK.batch(Array.from({ length: 60 }, (_, i) => ekle.bind(`yargitay:${i}`, `2020/${i}`, i * 10)));
  const kimlikler = ["yargitay:7", "yargitay:yok", "yargitay:3", "yargitay:7", 'yargitay:"]'];
  const kunyeler = await sogukKunyeleriGetir(o.ab, kimlikler);
  expect([...kunyeler.keys()].sort()).toEqual(["yargitay:3", "yargitay:7"]);
  expect(kunyeler.get("yargitay:7")).toEqual({
    ...{ corpus_id: "yargitay:7", source: "yargitay", daire: "3. Hukuk Dairesi", esas_no: "2020/7", karar_no: null, karar_tarihi: "2021-05-04" },
    ...{ metin_uzunlugu: 100, maskeli_sayisi: 0, paket: "korpus/p.gz", ofset: 70, uzunluk: 10, raw_sha256: "x" },
  });
  expect(o.sorgular).toHaveLength(1);
  const plan = (await SOGUK.prepare(`EXPLAIN QUERY PLAN ${o.sorgular[0]!}`).bind("[]").all<{ detail: string }>()).results.map((x) => x.detail).join(" | ");
  expect(plan).toMatch(/SEARCH kunye USING INDEX sqlite_autoindex_kunye_1 \(corpus_id=\?\)/);
  expect(plan).not.toMatch(/SCAN kunye/);
  // Okuma kotasına girer: tahmin değil gerçek okuma yazılır.
  const kota = await env.ARSIV_SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>();
  expect(kota!.kullanilan).toBeGreaterThan(0);
  expect(kota!.kullanilan).toBeLessThan(20);
  expect((await sogukKunyeleriGetir(o.ab, [])).size).toBe(0);
  expect(o.sorgular).toHaveLength(1); // boş liste sorgu yapmaz
});

test("sabit_metinlerde_yasak_soz_yok", async () => {
  const M = "6098/352";
  const b = await yayimla([
    ...cokHucreli(600),
    ["aym_norm:1", kayit({ mahkeme: "aym_norm", daire: "aym_norm", eski_kanun_olabilir: [M] })],
    ["aym_bb:2", kayit({ mahkeme: "aym_bireysel", daire: "ikinci-bolum", maddeler: [], karsi_oy_maddeler: [M], degistiren: ["6100/353"], usul: ["6100/353"] })],
    ["yargitay:9001", kayit({ maddeler: [], degistiren: [M], eski_kanun_olabilir: ["6100/353"], karsi_oy_maddeler: ["6100/353"] })],
  ]);
  const suzgecler: SayimSuzgeci[] = [{}, { daire: "3. HD", yil_bas: 2015, yil_bit: 2018 }, { yil_bas: 2020 }, { yil_bit: 2012 }, { yil_bas: 2030, yil_bit: 2030 }];
  for (const s of suzgecler) {
    for (const m of [TBK, { kanun_no: "6100", madde: "353" }, { kanun_no: "1", madde: "1" }]) {
      const { kapsam, satirlar } = await dagilim(b, s, m);
      expect.soft(yasakSozBul(kapsam), kapsam).toEqual([]);
      expect.soft(kapsam, "oran yazılmaz").not.toMatch(/%|yüzde|oran/);
      expect.soft(satirlar.flatMap((x) => yasakSozBul(x.daire))).toEqual([]);
      expect.soft(kapsam).not.toMatch(/ {2}|undefined|null|NaN|\.\.(?!\.)/);
    }
  }
});
