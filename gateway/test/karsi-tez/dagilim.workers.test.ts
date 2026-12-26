// `karsi_tez_tara`nın `dagilim` bölümü (tam sayım planı, Görev 6): src/karsi-tez/dagilim.ts. Yerel R2 ve D1 üzerinde; ağ yoktur, karar kayıtları ve kanun metinleri sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import type { KararKaydi } from "../../src/arsiv/sayim/karar-kaydi";
import { sayimOnbelleginiBosalt, type SayimSuzgeci } from "../../src/arsiv/sayim/oku";
import { kovaAdi, kovaNo, surumYolu } from "../../src/arsiv/sayim/surum";
import { KAPSAM_SINIRLARI } from "../../src/arsiv/sayim/toplama";
import type { FederasyonBaglami } from "../../src/federasyon";
import { dagilimBolumu, type DagilimBolumu } from "../../src/karsi-tez/dagilim";
import type { Madde } from "../../src/karsi-tez/suzgec";
import { KarsiTezSonucu, type KararDagilimi } from "../../src/tipler";
import { daireNormal } from "../../src/daire-normal";
import type { Env } from "../../src/env";
import { BUTUN_KAYNAKLAR, isaretYaz, surumYaz } from "../arsiv/sayim/surum-ornek";
import { kanun, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "../arsiv/sicak-ortak";
import aktifJson from "../manifestler/aktif.json";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const R2 = env.ARSIV_PAKET;
const SOGUK = env.ARSIV_SOGUK;
const SURUM = "2027-01";
let ab: SahteBaglam;

beforeEach(async () => {
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  sayimOnbelleginiBosalt();
  ab = sahteBaglam();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(async () => {
  expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  for (;;) {
    const l = await R2.list({ prefix: "sayim/", limit: 500 });
    if (l.objects.length === 0) break;
    await R2.delete(l.objects.map((x) => x.key));
  }
});

// --- kurucular ---------------------------------------------------------------------------------------------------------------

const karar = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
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
/** `sayilan`: özette sayılmış görünen kaynaklar; verilmezse hepsi. */
async function yayimla(kararlar: readonly KararKaydi[], sayilan: readonly string[] = BUTUN_KAYNAKLAR): Promise<void> {
  await surumYaz(ab, { surum: SURUM, sayilan, kararlar: kararlar.map((k, i) => [`${k.mahkeme === "danistay" ? "danistay" : k.mahkeme.startsWith("aym") ? "aym_bb" : "yargitay"}:${i + 1}`, k] as const) });
  sayimOnbelleginiBosalt();
}
const madde = (yazim: string): Madde => {
  const [kanun_no, ...m] = yazim.split("/");
  return { kanun_no: kanun_no!, madde: m.join("/") };
};
/** Birimin arşivde bir kararı olduğunu yazar; sayım arşivin künyelerinden yapılır. */
const birimYaz = async (daire: string, source = "emsal"): Promise<void> =>
  void (await SOGUK.prepare(
    `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
     VALUES (?1, ?2, ?3, ?4, '2020/1', '2021/1', '2021-05-04', 10, 0, 'p', 0, 10, ?5)`,
  )
    .bind(`${source}:${daireNormal(daire)}`, source, daire, daireNormal(daire), "a".repeat(64))
    .run());
/** `ab`nin bağlamaları değiştirilmiş kopyası. */
const degisik = (baglamalar: Partial<Record<keyof Env, unknown>>): SahteBaglam => ({
  ...ab,
  env: Object.create(ab.env, Object.fromEntries(Object.entries(baglamalar).map(([ad, value]) => [ad, { value, enumerable: true }]))) as Env,
});
const topla = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);

/** Bölüm sözleşmeye uyar, satırların ve türlerin toplamı `payda`dır, sabit metinlerde yasak söz yoktur. */
async function bolum(maddeler: readonly string[], s: SayimSuzgeci = {}, baglam = ab): Promise<DagilimBolumu> {
  const d = await dagilimBolumu(baglam, maddeler.map(madde), s);
  expect(KarsiTezSonucu.shape.dagilim.parse(d.bolum)).toEqual(d.bolum);
  for (const x of d.bolum.veri ?? []) expect.soft([topla(x.satirlar.map((y) => y.sayi)), topla(Object.values(x.tur_toplamlari))], x.madde).toEqual([x.payda, x.payda]);
  for (const m of [d.bolum.neden ?? "", ...d.kapsam, ...d.soylenemeyen, ...(d.bolum.veri ?? []).map((x) => x.kapsam)]) expect.soft(yasakSozBul(m), m).toEqual([]);
  return d;
}
const ozet = (d: DagilimBolumu): [string, [string, number][]] => [d.bolum.durum, (d.bolum.veri ?? []).map((x) => [`${x.kanun_no}/${x.madde}`, x.payda])];
const SAYIM_YOK = "arşivde maddeyi anan kararların sayımı henüz yapılmadı; bu alan, dağılım hakkında bilgi vermez";

// --- testler -----------------------------------------------------------------------------------------------------------------

describe("dagilimBolumu", () => {
  test("sayim_varsa_dagilim_paydasiyla_gelir", async () => {
    await yayimla([karar(), karar({ tur: "bozma", tarih: "2020-01-02" }), karar({ tur: "okunamadi", daire: "6-hukuk-dairesi" }), karar({ maddeler: ["6098/53"] })]);
    const d = await bolum(["6098/352"]);
    expect(d.soruldu).toBe(true);
    expect(d.bolum).toMatchObject({ durum: "tamam", neden: null, veri: [{ kanun_no: "6098", madde: "352", payda: 3, okunamayan: 1, sayim_tarihi: "2027-01-20", surum: SURUM }] });
    expect(d.bolum.veri![0]!.satirlar).toHaveLength(3);
    expect(d.bolum.veri![0]!.kapsam).toMatch(/^Arşivde bu maddeyi anan kararlar sayıldı\. Sayılan arşiv: Yargıtay 4 karar/);
    // Sınırlar maddelerde yinelenmez, bölüm için bir kez yazılır.
    for (const sinir of KAPSAM_SINIRLARI) expect([d.kapsam.join(" ").split(sinir).length - 1, d.bolum.veri![0]!.kapsam.includes(sinir)], sinir).toEqual([1, false]);
    expect(d.soylenemeyen).toEqual(["Dağılım, arşivde maddeyi anan kararları sayar; kararın o maddeye göre verildiğini ve bir davanın nasıl sonuçlanacağını göstermez."]);
  });

  test("uc_madde_ayri_ayri_gelir", async () => {
    await yayimla([karar({ maddeler: ["6098/352", "6098/53/Ç"] }), karar({ maddeler: ["6098/352"], usul: ["6100/353"] })]);
    const d = await bolum(["6098/352", "6098/53/ç", "6100/353"]);
    expect(ozet(d)).toEqual(["tamam", [["6098/352", 2], ["6098/53/Ç", 1], ["6100/353", 1]]]);
    for (const sinir of KAPSAM_SINIRLARI) expect(d.kapsam.join(" ").split(sinir)).toHaveLength(2);
  });

  test("sayim_yoksa_bugunku_cumle", async () => {
    for (const maddeler of [["6098/352"], []]) {
      const d = await bolum(maddeler);
      expect(d).toEqual({ bolum: { durum: "yapilamadi", neden: SAYIM_YOK, veri: null }, soruldu: maddeler.length > 0, kapsam: [], soylenemeyen: [] });
    }
    await yayimla([karar()]);
    await isaretYaz(ab, null); // yayından kaldırıldı
    sayimOnbelleginiBosalt();
    expect((await bolum(["6098/352"])).bolum.neden).toBe(SAYIM_YOK);
  });

  test("madde_verilmediyse_ne_yazilacagi_soylenir", async () => {
    await yayimla([karar()]);
    expect(await bolum([])).toEqual({ bolum: { durum: "yapilamadi", neden: "madde verilmedi: dağılım yalnız kanun maddesi için sayıldı, maddeler alanına yazın", veri: null }, soruldu: false, kapsam: [], soylenemeyen: [] });
  });

  test("daire_ve_yil_suzgeci_dagilima_uygulanir", async () => {
    await yayimla([
      karar(),
      karar({ tarih: "2019-05-04" }),
      karar({ tarih: null }),
      karar({ daire: "6-hukuk-dairesi" }),
      karar({ mahkeme: "danistay", daire: "6-daire", tur: "iptal" }),
      karar({ mahkeme: "aym_bireysel", daire: "ikinci-bolum", tur: "ihlal" }),
    ]);
    const oku = async (s: SayimSuzgeci) => (await bolum(["6098/352"], s)).bolum.veri![0]!;
    expect((await oku({ daire: "3. HD" })).payda).toBe(3);
    const d = await oku({ daire: "3. HD", yil_bas: 2020, yil_bit: 2022 });
    expect(d.payda).toBe(1);
    expect(d.kapsam).toContain("Süzgeç: «3. Hukuk Dairesi», 2020–2022 yılları; süzgeçsiz toplam 6 karar. Tarihi okunamayan 1 karar yıl süzgecinin dışında kaldı.");
    expect((await oku({ daire: "Danıştay 6. D." })).satirlar).toEqual([{ yil: 2021, daire: "Danıştay 6. Daire", tur: "iptal", sayi: 1 }]);
    // Yanıtta yazan ad da süzgeçtir; daire çözücüsü tanımasa da satır bulunur.
    expect((await oku({ daire: "Anayasa Mahkemesi İkinci Bölüm" })).payda).toBe(1);
  });

  test("anayasa_mahkemesi_iki_tur_karariyla_sayilir", async () => {
    await yayimla([
      ...Array.from({ length: 4 }, () => karar({ mahkeme: "aym_norm", daire: "aym_norm", tur: "iptal" })),
      ...["birinci-bolum", "birinci-bolum", "ikinci-bolum", "ikinci-bolum", "genel-kurul", "genel-kurul"].map((daire) => karar({ mahkeme: "aym_bireysel", daire, tur: "ihlal" })),
      karar(),
    ]);
    for (const daire of ["Anayasa Mahkemesi", "AYM"]) {
      const { bolum: b } = await bolum(["6098/352"], { daire });
      expect.soft(b.veri![0]!.payda, daire).toBe(10);
      expect.soft(b.veri![0]!.kapsam, daire).toContain("Süzgeç: yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru); süzgeçsiz toplam 11 karar.");
    }
    expect((await bolum(["6098/352"], { daire: "Birinci Bölüm" })).bolum.veri![0]!.payda).toBe(2);
  });

  test("anilmayan_madde_yokluk_degildir", async () => {
    await yayimla([karar()]);
    const yok = await bolum(["6098/351"]);
    expect(ozet(yok)).toEqual(["bos", [["6098/351", 0]]]);
    expect(yok.bolum.neden).toBe("sayılan kararlarda bu yazımla anılmıyor; bu, karar olmadığını göstermez");
    expect(yok.kapsam).toHaveLength(1);
    expect(yok.soylenemeyen).toHaveLength(1);
    // Bir bölümü anılmıyor: hangileri olduğu nedende yazar.
    const kismen = await bolum(["6098/352", "6098/351", "6098/geçici 9"]);
    expect(ozet(kismen)).toEqual(["tamam", [["6098/352", 1], ["6098/351", 0], ["6098/geçici 9", 0]]]);
    expect(kismen.bolum.neden).toBe("sayılan kararlarda bu yazımla anılmıyor: 6098 m.351, 6098 m.geçici 9; bu, karar olmadığını göstermez");
    // Madde anılıyor, süzgece uyan yok: «anılmıyor» denmez.
    const dar = await bolum(["6098/352"], { yil_bas: 2024 });
    expect(ozet(dar)).toEqual(["bos", [["6098/352", 0]]]);
    expect(dar.bolum.neden).toBe("sayılan kararlar arasında maddeyi anan ve süzgece uyan yok; bu, karar olmadığını göstermez");
    expect(dar.bolum.veri![0]!.kapsam).toContain("süzgeçsiz toplam 1 karar");
  });

  test("taninmayan_daire_sifir_sayilmaz", async () => {
    await yayimla([karar(), karar({ mahkeme: "bam", daire: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", tarih: "2019-01-01" })]);
    const d = await bolum(["6098/352"], { daire: "Olmayan Kurul" });
    expect(d).toMatchObject({ bolum: { durum: "yapilamadi", veri: null }, soruldu: true, kapsam: [], soylenemeyen: [] });
    expect(d.bolum.neden).toMatch(/^daire adı tanınmadı/);
    // Çözücünün tanımadığı ad sayımda varsa süzülür; yıl süzgeci onu dışarıda bıraktıysa ad yine tanınmıştır.
    const istinaf = { daire: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi" };
    await birimYaz("Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi");
    expect(ozet(await bolum(["6098/352"], istinaf))).toEqual(["tamam", [["6098/352", 1]]]);
    const yilli = await bolum(["6098/352"], { ...istinaf, yil_bas: 2020 });
    expect(ozet(yilli)).toEqual(["bos", [["6098/352", 0]]]);
    expect(yilli.bolum.neden).toBe("sayılan kararlar arasında maddeyi anan ve süzgece uyan yok; bu, karar olmadığını göstermez"); // başka yılda anıyor olabilir
  });

  test("taninan_birim_maddeyi_anmiyorsa_taninmadi_denmez", async () => {
    await yayimla([karar(), karar({ mahkeme: "aym_bireysel", daire: "ikinci-bolum", maddeler: ["6098/53"] }), karar({ mahkeme: "bam", daire: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", maddeler: ["6098/53"] })]);
    await birimYaz("Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi");
    await birimYaz("Örnek 3. Asliye Hukuk Mahkemesi");
    const sorgu = vi.spyOn(ab.env.ARSIV_SOGUK, "prepare");
    const ANMIYOR = "o dairenin sayılan kararlarında bu madde anılmıyor; bu, karar olmadığını göstermez";
    const denetle = async (daireler: readonly string[]): Promise<void> => {
      for (const daire of daireler) {
        const d = await bolum(["6098/352"], { daire });
        expect.soft([ozet(d), d.bolum.neden], daire).toEqual([["bos", [["6098/352", 0]]], ANMIYOR]);
      }
    };
    // Kurullar ve Anayasa Mahkemesi'nin birimleri kapalı listedir: arşive sorulmaz.
    await denetle(["HGK", "İDDK", "İkinci Bölüm", "1. Bölüm", "Anayasa Mahkemesi Genel Kurul", "Anayasa Mahkemesi Genel Kurulu", "AYM Genel Kurulu", "AYM 2. Bölüm"]);
    expect(sorgu).not.toHaveBeenCalled();
    // Numaralı daire arşivde kararı varsa tanınır; Danıştay dairesi iki etiketinden biriyle.
    await birimYaz("9. Hukuk Dairesi", "yargitay");
    await birimYaz("6. Daire", "danistay");
    await birimYaz("Danıştay 15. Daire Başkanlığı", "danistay");
    await denetle(["9. HD", "9HD", "Danıştay 6. Daire", "15. Daire", "Danıştay 15. Daire Başkanlığı"]);
    // Kapalı listede olmayan birim de künyelerde aranır.
    sorgu.mockClear();
    const istinaf = await bolum(["6098/352"], { daire: "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi" });
    expect([ozet(istinaf), istinaf.bolum.neden]).toEqual([["bos", [["6098/352", 0]]], ANMIYOR]);
    expect(sorgu).toHaveBeenCalledTimes(1);
    expect((await bolum(["6098/352", "6098/53"], { daire: "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi" })).bolum).toMatchObject({ durum: "tamam", neden: "o dairenin sayılan kararlarında bu madde anılmıyor: 6098 m.352; bu, karar olmadığını göstermez" });
    // Adından mahkemesi anlaşılmayan yüksek mahkeme kurulu, künyesinin kaynağıyla tanınır.
    await birimYaz("Hukuk İçtihadı Birleştirme Genel Kurulu", "yargitay");
    expect((await bolum(["6098/352"], { daire: "Hukuk İçtihadı Birleştirme Genel Kurulu" })).bolum.neden).toBe(ANMIYOR);
    // İlk derece kararları sayıma girmez: arşivde kararı olsa da sayılan kararı yoktur.
    expect((await bolum(["6098/352"], { daire: "Örnek 3. Asliye Hukuk Mahkemesi" })).bolum.neden).toMatch(/^daire adı tanınmadı/);
  });

  test("mahkemesi_sayilmamis_daire_sifir_sayilmaz", async () => {
    const sayilmadi = async (daireler: readonly string[], arsiv: string): Promise<void> => {
      for (const daire of daireler) {
        const { bolum: b, soruldu, kapsam, soylenemeyen } = await bolum(["6098/352", "6098/351"], { daire });
        expect.soft([b.durum, b.veri, soruldu, kapsam, soylenemeyen], daire).toEqual(["yapilamadi", null, true, [], []]);
        expect.soft(b.neden, daire).toBe(`o mahkemenin kararları bu sayımda yoktur (sayılan arşiv: ${arsiv}); bu, karar olmadığını göstermez`);
      }
    };
    // İstinaf sayılmadan yayımlanmış sayım: dairenin künyesi arşivde olsa da olmasa da.
    const ISTINAF = ["Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", "Örnek BAM 3. Hukuk Dairesi", "Örnek Bölge İdare Mahkemesi 2. İdari Dava Dairesi", "Örnek BİM", "istinaf"];
    await yayimla([karar(), karar({ mahkeme: "danistay", daire: "6-daire" })], []);
    const IKISI = "Yargıtay 1 karar (4 Mayıs 2021 – 4 Mayıs 2021), Danıştay 1 karar (4 Mayıs 2021 – 4 Mayıs 2021)";
    await sayilmadi(ISTINAF, IKISI);
    await birimYaz("Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi");
    await sayilmadi([...ISTINAF, "AYM", "Anayasa Mahkemesi", "İkinci Bölüm", "Genel Kurul"], IKISI);
    // Sayılmış mahkemede bugünkü yanıt sürer.
    expect(ozet(await bolum(["6098/352"], { daire: "3. HD" }))).toEqual(["tamam", [["6098/352", 1]]]);
    expect((await bolum(["6098/351"], { daire: "Danıştay" })).bolum.neden).toBe("sayılan kararlar arasında maddeyi anan ve süzgece uyan yok; bu, karar olmadığını göstermez");
    // Adından mahkemesi anlaşılmayan birimi künyesinin kaynağı söyler.
    await birimYaz("Danıştay İçtihatları Birleştirme Kurulu", "danistay");
    await yayimla([karar()], []);
    await sayilmadi(["Danıştay", "Danıştay 6. Daire", "İDDK", "Danıştay İçtihatları Birleştirme Kurulu"], "Yargıtay 1 karar (4 Mayıs 2021 – 4 Mayıs 2021)");
    // Anayasa Mahkemesi'nin iki kaynağından biri sayıldıysa mahkeme sayılmıştır, eksiği kapsam yazar; bölümler yalnız bireysel başvuruda karar verir.
    await yayimla([karar({ mahkeme: "aym_norm", daire: "aym_norm", tur: "iptal" })], []);
    await R2.put(surumYolu(SURUM, "ozet.json"), JSON.stringify({ ...(await (await R2.get(surumYolu(SURUM, "ozet.json")))!.json<object>()), kaynaklar: { aym_norm: { adet: 1, en_eski: null, en_yeni: null } } }));
    sayimOnbelleginiBosalt();
    const norm = await bolum(["6098/352"], { daire: "AYM" });
    expect(ozet(norm)).toEqual(["tamam", [["6098/352", 1]]]);
    expect(norm.bolum.veri![0]!.kapsam).toContain("Yargıtay, Danıştay, istinaf ve Anayasa Mahkemesi bireysel başvuru kararları bu sayımda yoktur.");
    await sayilmadi(["Birinci Bölüm"], "Anayasa Mahkemesi norm denetimi 1 karar");
  });

  test("harfsiz_ad_ve_olmayan_numara_sifir_sayilmaz", async () => {
    // Birimi boş olan norm denetimi kararları arşivde boş anahtarla durur: harfsiz ad onlarla eşleşmez.
    await yayimla([karar(), karar({ mahkeme: "aym_norm", daire: "aym_norm", tur: "iptal", maddeler: ["6098/53"] })]);
    await birimYaz("", "aym_norm");
    await birimYaz("9. Hukuk Dairesi", "yargitay");
    for (const daire of ["?", "-", "...", "法院", "99. HD", "Danıştay 88. Daire", "77. Ceza Dairesi"]) {
      const { bolum: b, soruldu } = await bolum(["6098/352"], { daire });
      expect.soft([b.durum, b.veri, soruldu], daire).toEqual(["yapilamadi", null, true]);
      expect.soft(b.neden, daire).toMatch(/^daire adı tanınmadı/);
    }
    // Arşive bakılamazsa numaralı daire tanınmış sayılır, harfsiz ad yine tanınmaz.
    const kapali = degisik({ ARSIV_SOGUK: { prepare: () => { throw new Error("sahte_d1"); } } });
    expect(ozet(await bolum(["6098/352"], { daire: "9. HD" }, kapali))).toEqual(["bos", [["6098/352", 0]]]);
    expect((await bolum(["6098/352"], { daire: "?" }, kapali)).bolum.neden).toMatch(/^daire adı tanınmadı/);
  });

  test("daire_adina_bakilamazsa_taninmadi_denmez", async () => {
    await yayimla([karar()]);
    for (const prepare of [() => { throw new Error("sahte_d1"); }, () => ({ bind: () => ({ all: () => new Promise(() => undefined), first: () => new Promise(() => undefined) }) })]) {
      const basla = Date.now();
      const d = await bolum(["6098/352"], { daire: "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi" }, degisik({ ARSIV_SOGUK: { prepare } }));
      expect.soft(d.bolum).toMatchObject({ durum: "yapilamadi", neden: expect.stringMatching(/^bu daire adıyla maddeyi anan karar sayılmadı, adın arşivde olup olmadığına bakılamadı; bu, karar olmadığını göstermez/), veri: null });
      expect.soft(Date.now() - basla).toBeLessThan(1_500);
    }
  });

  test("bir_maddenin_bozuk_verisi_oburlerini_dusurmez", async () => {
    // Ayrı kovalardaki üç madde; birinin üyesi silinmiştir.
    expect(new Set(["6098/352", "6098/53", "6098/351"].map(kovaNo)).size).toBe(3);
    await yayimla([karar(), karar(), karar({ maddeler: ["6098/53"] })]);
    await R2.delete(surumYolu(SURUM, kovaAdi(kovaNo("6098/53"), "bin")));
    const hatalar = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const d = await bolum(["6098/352", "6098/53"]);
    expect(ozet(d)).toEqual(["kismi", [["6098/352", 2]]]);
    expect(d.bolum.neden).toBe("sayımı okunamadı: 6098 m.53; bu, karar olmadığını göstermez");
    expect(d.soruldu).toBe(true);
    // Günlüğe hatanın adı yazılır, madde yazılmaz.
    expect(hatalar.mock.calls).toEqual([[JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim: "dagilim_madde", neden: "sayim_nesnesi_yok" })]]);
    // Anılmayan madde ile okunamayan madde ayrı söylenir; okunanların hepsi 0 olsa da «hiçbiri anılmıyor» denmez.
    const ikisi = await bolum(["6098/351", "6098/53"]);
    expect(ozet(ikisi)).toEqual(["kismi", [["6098/351", 0]]]);
    expect(ikisi.bolum.neden).toBe("sayılan kararlarda bu yazımla anılmıyor: 6098 m.351; sayımı okunamadı: 6098 m.53; bu, karar olmadığını göstermez");
    // Hiçbiri okunamadıysa bölüm düşer.
    await expect(dagilimBolumu(ab, [madde("6098/53")], {})).rejects.toThrow(/^sayim_/);
  });

  test("r2_hatasi_firlatir", async () => {
    await yayimla([karar()]);
    await R2.delete(surumYolu(SURUM, kovaAdi(kovaNo("6098/352"), "bin")));
    await expect(dagilimBolumu(ab, [madde("6098/352")], {})).rejects.toThrow(/^sayim_/);
  });
});

// --- `mevzuat_getir` ile aynı sayı --------------------------------------------------------------------------------------------

describe("iki araç aynı maddeye aynı sayıyı verir", () => {
  const METIN = [
    "Madde 7 – Sentetik hüküm.",
    "Madde 8 – Sentetik hüküm.",
    "Madde 8/I – Sentetik harfli hüküm.",
    "Madde 9 – Sentetik hüküm.",
    "Madde 352 – Sentetik hüküm.",
    "Ek Madde 1 – Sentetik ek hüküm.",
    "Muvakkat Madde 1 – Sentetik geçici hüküm.",
    "Muvakkat Madde 2 – Sentetik geçici hüküm.",
    "Geçici Madde 2 – Sentetik öbür geçici hüküm.",
  ].join("\n");
  /** Bütün kaynaklar düşüktür: `mevzuat_getir` maddeyi arşiv kopyasından verir. */
  const ctx = (): FederasyonBaglami => ({
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir: async () => ({ tamam: false, sebep: "http_503" }), durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void soz.catch(() => undefined),
    arsiv: ab,
  });

  test("iki_arac_ayni_maddeye_ayni_paydayi_verir", async () => {
    for (const no of ["6098", "818"]) await yazBelge(ab, kanun(no), METIN);
    await yayimla([
      karar({ maddeler: ["6098/352", "6098/8/I", "6098/geçici 1", "6098/muvakkat 2"], usul: ["6100/353"] }),
      karar({ maddeler: ["6098/352", "6098/8/I", "6098/8/İ", "6098/muvakkat 1", "6098/ek 1"], tur: "bozma" }),
      karar({ maddeler: ["6098/8/I", "6098/muvakkat 1", "6098/muvakkat 2", "6098/geçici 2"], tur: "okunamadi" }),
      karar({ maddeler: ["6098/muvakkat 1", "6098/muvakkat 2"], tarih: null }),
    ]);
    const beklenen: [string, string, string, number][] = [
      ["6098", "352", "352", 2],
      ["06098", "352", "352", 2],
      ["6098", "8/I", "8/I", 3],
      ["6098", "8/İ", "8/I", 3], // kanunda 8/İ yoktur
      ["6098", "8/i", "8/I", 3],
      ["6098", "ek 1", "ek 1", 1],
      ["6098", "geçici 1", "geçici 1", 1],
      ["6098", "muvakkat 1", "geçici 1", 1], // kanunda yalnız biri vardır: adı «geçici»dir
      ["6098", "muvakkat 2", "muvakkat 2", 3], // ikisi de vardır: ayrı maddelerdir
      ["6098", "geç. 2", "geçici 2", 1],
    ];
    for (const [kanun_no, m, ad, payda] of beklenen) {
      const z = await mevzuatGetirZarfi(ctx(), { mevzuat_no: kanun_no, madde: m });
      const getirilen = z.belgeler[0]?.karar_dagilimi as KararDagilimi;
      const { bolum: b } = await dagilimBolumu(ab, [{ kanun_no, madde: m }], {});
      const [taranan] = b.veri!;
      expect.soft([getirilen.madde, getirilen.payda], `mevzuat_getir ${kanun_no} ${m}`).toEqual([ad, payda]);
      expect.soft([taranan!.madde, taranan!.payda], `karsi_tez_tara ${kanun_no} ${m}`).toEqual([ad, payda]);
      expect.soft([taranan!.kanun_no, taranan!.tur_toplamlari, taranan!.okunamayan, taranan!.surum], m).toEqual([getirilen.kanun_no, getirilen.tur_toplamlari, getirilen.okunamayan, getirilen.surum]);
      // Çekinceler de aynıdır; `mevzuat_getir` sınırları maddenin kapsamına, `karsi_tez_tara` bölümünkine yazar.
      expect.soft(getirilen.kapsam, m).toBe([taranan!.kapsam, ...KAPSAM_SINIRLARI].join(" "));
    }
  }, 60_000);

  test("muvakkat_ve_ortak_numara_cekinceleri_yazilir", async () => {
    await yazBelge(ab, kanun("6098"), METIN);
    await yayimla([karar({ maddeler: ["6098/geçici 1", "657/5", "6570/7", "7338/1"] })]);
    const kapsami = async (m: string): Promise<string> => (await bolum([m])).bolum.veri![0]!.kapsam;
    const MUVAKKAT = "Madde kanunda «muvakkat 1» diye yazılıdır; onu yalnız bu yazımla anan kararlar sayıya girmez.";
    expect(await kapsami("6098/geçici 1")).toContain(MUVAKKAT);
    expect(await kapsami("6098/muvakkat 1")).toContain(MUVAKKAT);
    expect(await kapsami("6098/geçici 2")).not.toContain("yazılıdır");
    for (const no of ["657", "6570", "7338"]) expect.soft(await kapsami(`${no}/5`), no).toContain(`${no} numarasını iki kanun taşıyor, sayım hangisi olduğunu ayırmaz.`);
    expect(await kapsami("6098/352")).not.toContain("iki kanun");
  });

  test("iki_yazimiyla_istenen_madde_bir_kez_yazilir", async () => {
    await yazBelge(ab, kanun("6098"), METIN);
    await yayimla([karar({ maddeler: ["6098/8/I", "6098/352"] })]);
    expect(ozet(await bolum(["6098/8/I", "6098/8/İ", "6098/352"]))).toEqual(["tamam", [["6098/8/I", 1], ["6098/352", 1]]]);
  });

  const BAKILAMADI = (ad: string): string => `Maddenin kanundaki yazımı arşivden okunamadı; yalnız «${ad}» diye anan kararlar sayıldı.`;

  test("yazimina_bakilamayan_madde_yanittaki_adla_sayilir_ve_soylenir", async () => {
    await yayimla([karar({ maddeler: ["6098/8/İ", "6098/geçici 1", "6098/geçici 2"] }), karar({ maddeler: ["6098/geçici 1", "6098/muvakkat 1", "6098/352"] })]);
    const MADDELER = ["6098/8/İ", "6098/muvakkat 1", "6098/geçici 2", "6098/352"];
    const denetle = (d: DagilimBolumu, hal: string): void => {
      // `mevzuat_getir` de «muvakkat 1»i, kanunda ikisi birden yoksa, «geçici 1» adıyla sayar.
      expect.soft(ozet(d), hal).toEqual(["tamam", [["6098/8/İ", 1], ["6098/geçici 1", 2], ["6098/geçici 2", 1], ["6098/352", 1]]]);
      const kapsamlar = d.bolum.veri?.map((x) => x.kapsam) ?? [];
      expect.soft(["8/İ", "geçici 1", "geçici 2"].map((ad, i) => kapsamlar[i]?.includes(BAKILAMADI(ad))), hal).toEqual([true, true, true]);
      expect.soft(kapsamlar[3], hal).not.toContain("yazımı");
    };
    denetle(await bolum(MADDELER), "kanun arşivde yok");

    // Yazımı ikili olmayan madde için sıcak arşiv hiç okunmaz.
    const sorgu = vi.spyOn(ab.env.ARSIV_SICAK, "prepare");
    await bolum(["6098/352", "6098/53/Ç", "6098/ek 1"]);
    expect(sorgu).not.toHaveBeenCalled();
    denetle(await bolum(MADDELER, {}, degisik({ ARSIV_SICAK: { prepare: () => { throw new Error("sahte_d1"); } } })), "sorgu düştü");
    const basla = Date.now();
    const takilan = { bind: () => takilan, all: () => new Promise(() => undefined), first: () => new Promise(() => undefined) };
    denetle(await bolum(MADDELER, {}, degisik({ ARSIV_SICAK: { prepare: () => takilan, batch: () => new Promise(() => undefined) } })), "sorgu takıldı");
    expect(Date.now() - basla).toBeLessThan(1_500); // bölümün 2 sn'lik payı bitmeden
  });

  test("birlikte_istenen_iki_yazim_metin_okunamasa_da_ayri_kalir", async () => {
    await yayimla([karar({ maddeler: ["6098/geçici 4"] }), karar({ maddeler: ["6098/geçici 4", "6098/muvakkat 4"] })]);
    for (const istenen of [["6098/muvakkat 4", "6098/geçici 4"], ["6098/geçici 4", "6098/muvakkat 4"]]) {
      const d = await bolum(istenen);
      expect.soft(ozet(d)).toEqual(["tamam", istenen.map((m) => [m, m.includes("muvakkat") ? 1 : 2])]);
      expect.soft(d.bolum.veri!.map((x) => x.kapsam.includes(BAKILAMADI(x.madde)))).toEqual([true, true]);
    }
    // Başka kanunun ya da başka numaranın öbür yazımı sayılmaz.
    expect(ozet(await bolum(["6098/muvakkat 4", "818/geçici 4", "6098/geçici 5"]))[1].map(([m]) => m)).toEqual(["6098/geçici 4", "818/geçici 4", "6098/geçici 5"]);
  });

  test("yazim_bakisi_sayim_bilgisini_beklemez", async () => {
    await yazBelge(ab, kanun("6098"), METIN);
    await yayimla([karar({ maddeler: ["6098/8/I"] })]);
    // İşaretin okunması, sıcak arşive sorulana kadar bekler: sırayla yürüyen kod burada takılır.
    const sorgu = vi.spyOn(ab.env.ARSIV_SICAK, "prepare");
    const get = async (a: string, o?: R2GetOptions) => {
      if (a === "sayim/guncel.json") await vi.waitFor(() => expect(sorgu).toHaveBeenCalled(), { timeout: 2_000 });
      return R2.get(a, o as R2GetOptions);
    };
    const d = await bolum(["6098/8/İ"], {}, degisik({ ARSIV_PAKET: { get } }));
    expect(ozet(d)).toEqual(["tamam", [["6098/8/I", 1]]]);
    expect(d.bolum.veri![0]!.kapsam).not.toContain("arşivden okunamadı");
  });
});
