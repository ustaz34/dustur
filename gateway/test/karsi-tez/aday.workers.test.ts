// `karsi_tez_tara`nın aday toplaması (tur 8, Görev 7): src/karsi-tez/aday.ts. Yerel D1 (sıcak, soğuk) ve R2 gerçektir, gömme ve Vectorize sahtedir; ağ yoktur. Metinler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { KARAR_KOLU_SONUC_AZAMI, suzgecSiniriNotu } from "../../src/arsiv/karar-kolu";
import { donemBasi } from "../../src/arsiv/kota";
import { OkumaKotasiDolu } from "../../src/arsiv/okuma-kotasi";
import { PaketYazici } from "../../src/arsiv/paket";
import type { KararKaydi } from "../../src/arsiv/sayim/karar-kaydi";
import { maddeDagilimi, sayimBilgisi, sayimOnbelleginiBosalt, type SayimSuzgeci } from "../../src/arsiv/sayim/oku";
import { kovaAdi, kovaNo } from "../../src/arsiv/sayim/surum";
import { belgeKimligi } from "../../src/arsiv/sicak-depo";
import { tekillestirmeAnahtari } from "../../src/zarf";
import { daireNormal, korpusKunyesi } from "../../src/arsiv/soguk";
import { D1_OKUMA_TAVANI_AYLIK, type SogukKunye } from "../../src/arsiv/tipler";
import { vektorle } from "../../src/arsiv/vektor";
import { arsivDaireAnahtari } from "../../src/daire-normal";
import type { Env } from "../../src/env";
import { BOYUT_AZAMI } from "../../src/federasyon";
import { GirdiHatasi } from "../../src/girdi-hatasi";
import { aramaIstegi, LISTE_ADAY_AZAMI, listeAdaylari, metinleriOku, SICAK_ADAY_AZAMI, sicakAdaylar, sogukEsle, sogukEslemeSorgusu, sogukSonTarih, sonTarihiTazele, type ArsivSonu } from "../../src/karsi-tez/aday";
import { sha256Hex } from "../../src/ozet";
import { SONUC_TURLERI, type Kunye, type SonucTuru } from "../../src/tipler";
import { BUTUN_KAYNAKLAR, surumYaz } from "../arsiv/sayim/surum-ornek";
import { baglamEnv, DB, hataliDb, karar, SAAT, sahteBaglam, temizle, yakinlikYaniti, yazBelge, type SahteBaglam } from "../arsiv/sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const R2 = env.ARSIV_PAKET;
const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli
const r2Anahtarlari: string[] = [];
let ab: SahteBaglam;
let gunlukler: string[];

beforeEach(async () => {
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  for (const { name } of (await env.KUNYE_KV.list({ prefix: "s1:" })).keys) await env.KUNYE_KV.delete(name);
  ab = sahteBaglam();
  gunlukler = [];
  for (const yontem of ["log", "error", "warn", "info"] as const) vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void gunlukler.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(async () => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  if (r2Anahtarlari.length > 0) await R2.delete(r2Anahtarlari.splice(0));
});

// --- yardımcılar ------------------------------------------------------------------------------------------------

/** `ab.env`in yalnız verilen bağlamalarını değiştirir. */
const envKur = (degisen: Partial<Record<keyof Env, unknown>>): Env => Object.create(env, Object.fromEntries(Object.entries(degisen).map(([ad, value]) => [ad, { value, enumerable: true }]))) as Env;

/** Hazırlanan her SQL'i kaydeden, gerçek D1'e giden sarmalayıcı. */
function izle(gercek: D1Database): { db: D1Database; sorgular: string[] } {
  const sorgular: string[] = [];
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare") return (sql: string) => (sorgular.push(sql), hedef.prepare(sql));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, sorgular };
}

const sogukKunye = (i: number, ozel: Partial<SogukKunye> = {}): SogukKunye => ({
  corpus_id: `yargitay:${7000 + i}`,
  source: "yargitay",
  daire: "3. Hukuk Dairesi",
  esas_no: `2019/${100 + i}`,
  karar_no: `2020/${200 + i}`,
  karar_tarihi: "2020-03-15",
  metin_uzunlugu: 10,
  maskeli_sayisi: 0,
  paket: "yok",
  ofset: 0,
  uzunluk: 20,
  raw_sha256: String(i).padStart(64, "0"),
  ...ozel,
});

async function sogukYaz(...liste: SogukKunye[]): Promise<void> {
  await SOGUK.batch(
    liste.map((k) =>
      SOGUK.prepare(
        `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
      ).bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256),
    ),
  );
}

/** Metinleri tek pakete koyar, künyeleriyle birlikte soğuğa yazar. */
async function sogukKur(metinler: readonly string[], ozel: (i: number) => Partial<SogukKunye> = () => ({})): Promise<SogukKunye[]> {
  const paket = `t8g7-${r2Anahtarlari.length}-${crypto.randomUUID()}`;
  const yazici = new PaketYazici();
  const kunyeler: SogukKunye[] = [];
  for (const [i, m] of metinler.entries()) {
    const { ofset, uzunluk } = await yazici.ekle(m);
    kunyeler.push(sogukKunye(i, { paket, ofset, uzunluk, metin_uzunlugu: [...m].length, raw_sha256: await sha256Hex(m), ...ozel(i) }));
  }
  await R2.put(paket, yazici.bitir());
  r2Anahtarlari.push(paket);
  await sogukYaz(...kunyeler);
  return kunyeler;
}

/** Aynı kararın canlı künyesi. */
const canliEsi = (k: SogukKunye, id: string, ozel: Record<string, unknown> = {}): Kunye =>
  karar({
    kaynak: "bedesten",
    kimlik: `bedesten:${id}`,
    tur: k.source === "danistay" ? "DANISTAYKARAR" : "YARGITAYKARARI",
    mahkeme: k.source === "danistay" ? "Danıştay" : "Yargıtay",
    daire: k.daire,
    esas_no: k.esas_no,
    karar_no: k.karar_no,
    karar_tarihi: k.karar_tarihi,
    resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`,
    kaynak_kolu: "canli",
    resmi_link_turu: "belge",
    ...ozel,
  });

const istek = (g: Record<string, unknown>) => aramaIstegi(KarsiTezGirdisi.parse(g));
/** Sıcak satırların içeriği: aynı adrese yazılan kayıt satır sayısını değiştirmez, satırı değiştirir. */
const sicakSatirlar = async (): Promise<unknown[]> => (await DB.prepare("SELECT kimlik, kaynak_kolu, tamlik, ham_sha256, alinma_zamani FROM belge ORDER BY kimlik").all()).results;
const bekle = (ms: number): Promise<void> => new Promise((coz) => setTimeout(coz, ms));

// --- arama isteği -----------------------------------------------------------------------------------------------

describe("aramaIstegi", () => {
  test("yalniz_madde_kanun_adi_ve_numarayla_aranir", () => {
    const maddeyle = (kanun_no: string, madde: string) => istek({ maddeler: [{ kanun_no, madde }] });
    expect(maddeyle("6098", "352")).toEqual({ ifadeler: ['"Türk Borçlar Kanunu" 352'], sicakIfadeler: ['"Türk Borçlar Kanunu" 352 "madde 352"'] });
    expect(maddeyle("9999", "5").ifadeler).toEqual(['"9999 sayılı" 5']);
    expect(maddeyle("06098", "352").ifadeler).toEqual(['"Türk Borçlar Kanunu" 352']);
    expect(istek({ maddeler: [{ kanun_no: "6098", madde: "352" }, { kanun_no: "4857", madde: "18" }] }).ifadeler).toEqual(['"Türk Borçlar Kanunu" 352', '"İş Kanunu" 18']);
  });

  test("onekli_ve_harfli_madde_tek_ifadedir", () => {
    // Ayrı sözcük olsa «geçici» ile «6» metnin başka yerlerinde de tutardı. Canlıya sık yazım («geçici 6. maddesi») gider, arşivde ikisi de aranır.
    expect(istek({ maddeler: [{ kanun_no: "4857", madde: "geç. 6" }] })).toEqual({ ifadeler: ['"İş Kanunu" "geçici 6"'], sicakIfadeler: ['"İş Kanunu" "geçici 6" "geçici madde 6"'] });
    expect(istek({ maddeler: [{ kanun_no: "6098", madde: "53-ç" }] })).toEqual({ ifadeler: ['"Türk Borçlar Kanunu" "53/Ç"'], sicakIfadeler: ['"Türk Borçlar Kanunu" "53/Ç" "madde 53/Ç"'] });
    expect(istek({ maddeler: [{ kanun_no: "213", madde: "mükerrer 20/b" }] }).ifadeler).toEqual(['"Vergi Usul Kanunu" "mükerrer 20/B"']);
  });

  test("konu_varsa_madde_aranmaz", () => {
    expect(istek({ konu: " tahliye taahhüdü ", maddeler: [{ kanun_no: "6098", madde: "352" }] })).toEqual({ ifadeler: ["tahliye taahhüdü"] });
  });

  test("daire_ve_yillar_tarihe_cevrilir", () => {
    expect(istek({ konu: "kira", daire: "9HD", yil_bas: 2019, yil_bit: 2021 })).toEqual({ ifadeler: ["kira"], daire: "9. Hukuk Dairesi", tarih_bas: "2019-01-01", tarih_bit: "2021-12-31" });
    expect(istek({ konu: "kira", daire: "Tanınmayan Kurul", yil_bit: 2021 })).toEqual({ ifadeler: ["kira"], daire: "Tanınmayan Kurul", tarih_bit: "2021-12-31" });
  });

  test("aranamayan_konu_girdi_hatasidir", () => {
    for (const konu of ["???", "-tahliye", "-352. maddesi", '-"6183 sayılı"']) {
      expect(() => istek({ konu })).toThrow(GirdiHatasi);
      expect(() => istek({ konu })).toThrow(/konu:/);
    }
  });
});

// --- sıcak adaylar ---------------------------------------------------------------------------------------------

describe("sicakAdaylar", () => {
  const hgk = karar({ kimlik: "yargitay:A", daire: "Hukuk Genel Kurulu", esas_no: "2020/1", karar_no: "2021/1" });
  const danistay = karar({ kimlik: "bedesten:B", kaynak: "bedesten", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire", esas_no: "2020/2", karar_no: "2021/2", karar_tarihi: "2019-05-05" });
  const aym = karar({ kimlik: "aym:NormDenetimi:C", kaynak: "aym", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: "2020/3", karar_no: "2021/3" });
  const istinaf = karar({ kimlik: "bedesten:D", kaynak: "bedesten", tur: "ISTINAFHUKUK", mahkeme: "Ankara Bölge Adliye Mahkemesi 3. Hukuk Dairesi", daire: null, esas_no: "2020/4", karar_no: "2021/4" });

  test("yuksek_yargi_ve_aym_gelir_istinaf_gelmez", async () => {
    for (const k of [hgk, danistay, aym, istinaf]) await yazBelge(ab, k, `Sentetik tahliye taahhüdü kararı ${k.esas_no}.`);
    const r = await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü" }), 7_000);
    expect(r.basarisiz).toBeNull();
    expect(r.kunyeler.map((k) => k.kimlik).sort()).toEqual(["aym:NormDenetimi:C", "bedesten:B", "yargitay:A"]);
    expect(r.kunyeler.every((k) => k.kaynak_kolu === "arsiv_sicak")).toBe(true);

    expect((await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü", daire: "Danıştay 6. D." }), 7_000)).kunyeler.map((k) => k.kimlik)).toEqual(["bedesten:B"]);
    expect((await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü", yil_bas: 2021 }), 7_000)).kunyeler.map((k) => k.kimlik).sort()).toEqual(["aym:NormDenetimi:C", "yargitay:A"]);
  });

  test("mahkeme_adi_verildiyse_oburlerinin_kararlari_yer_tutmaz", async () => {
    // Arama en çok 20 karar verir: daha uygun 25 AYM kararı, sorulan Yargıtay kararını dışarıda bırakmamalı.
    for (let i = 1; i <= 25; i++) await yazBelge(ab, karar({ ...aym, kimlik: `aym:NormDenetimi:${i}`, esas_no: `2015/${i}`, karar_no: `2016/${i}` }), `Tahliye taahhüdü, tahliye taahhüdü ${i}.`);
    for (const k of [hgk, danistay]) await yazBelge(ab, k, `Sentetik tahliye taahhüdü kararı ${k.esas_no}; ${"uzun gerekçe sözcükleri ".repeat(20)}`);
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    const ara = async (daire: string) => (await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü", daire }), 7_000)).kunyeler.map((k) => k.kimlik);
    expect(await ara("Yargıtay")).toEqual(["yargitay:A"]);
    expect(await ara("Danıştay")).toEqual(["bedesten:B"]);
  });

  test("her_madde_aranir_sirayla_karisir_tekrar_atilir", async () => {
    const yaz = (i: number, metin: string) => yazBelge(ab, karar({ kimlik: `yargitay:M${i}`, esas_no: `2018/${i}`, karar_no: `2019/${i}` }), metin);
    for (let i = 1; i <= 3; i++) await yaz(i, `Türk Borçlar Kanunu 352 uyarınca sentetik karar ${i}.`);
    await yaz(4, "İş Kanunu 18 uyarınca sentetik karar.");
    await yaz(5, "Türk Borçlar Kanunu 352 ve İş Kanunu 18 birlikte sentetik karar.");
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    const r = await sicakAdaylar(ab, istek({ maddeler: [{ kanun_no: "6098", madde: "352" }, { kanun_no: "4857", madde: "18" }] }), 7_000);
    const kimlikler = r.kunyeler.map((k) => k.kimlik);
    expect([...kimlikler].sort()).toEqual(["yargitay:M1", "yargitay:M2", "yargitay:M3", "yargitay:M4", "yargitay:M5"]);
    expect(kimlikler.indexOf("yargitay:M4")).toBeLessThan(4); // ikinci maddenin kararı ilkininkilerin hepsinden sonraya kalmaz
  });

  test("maddenin_arsivdeki_iki_yazimi_da_bulunur", async () => {
    // Arşivin dizini «352. maddesi»ni tek belirtece çevirir (`madde_352`); çıplak sayı araması onu görmez. Metinlerde kanunun adı yoktur: kararı yalnız madde buldurur.
    const metinler = ["352. maddesi uyarınca", "olayda 352 uyarınca", "geçici 6. maddesi uyarınca", "geçici madde 6 uyarınca", "geçici 6 uyarınca", "geçici hüküm, 6 ay sonra", "53/Ç maddesi uyarınca", "53/C maddesi uyarınca"];
    for (const [i, m] of metinler.entries()) await yazBelge(ab, karar({ kimlik: `yargitay:Y${i}`, esas_no: `2017/${i + 1}`, karar_no: `2018/${i + 1}` }), `Sentetik karar, ${m} karar verildi.`);
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    const bulunan = async (madde: string) => (await sicakAdaylar(ab, istek({ maddeler: [{ kanun_no: "6098", madde }] }), 7_000)).kunyeler.map((k) => k.kimlik).sort();
    expect(await bulunan("352")).toEqual(["yargitay:Y0", "yargitay:Y1"]);
    expect(await bulunan("geçici 6")).toEqual(["yargitay:Y2", "yargitay:Y3", "yargitay:Y4"]);
    expect(await bulunan("53/ç")).toEqual(["yargitay:Y6"]); // arşiv harfi ayırır
  });

  test("konuda_sicaktan_daha_cok_aday_gelir_maddede_sinir_aynidir", async () => {
    for (let i = 0; i < SICAK_ADAY_AZAMI + 2; i++) await yazBelge(ab, karar({ kimlik: `yargitay:C${i}`, esas_no: `2017/${i + 1}`, karar_no: `2018/${i + 1}` }), `Sentetik tahliye taahhüdü kararı ${i}, 352. maddesi uyarınca.`);
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    expect((await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü" }), 7_000)).kunyeler).toHaveLength(SICAK_ADAY_AZAMI);
    expect((await sicakAdaylar(ab, istek({ maddeler: [{ kanun_no: "6098", madde: "352" }] }), 7_000)).kunyeler).toHaveLength(KARAR_KOLU_SONUC_AZAMI);
  });

  test("yalniz_anlamla_gelen_karar_isaretlenir", async () => {
    const ecrimisil = karar({ kimlik: "yargitay:E", esas_no: "2016/7", karar_no: "2017/7" });
    await yazBelge(ab, hgk, "Sentetik tahliye taahhüdü kararı.");
    await yazBelge(ab, ecrimisil, "Sentetik ecrimisil hükmü.");
    const kimlikler = [ecrimisil, hgk].map((k) => belgeKimligi(k));
    for (const kimlik of kimlikler) expect(await vektorle(ab, kimlik)).toBe("tamam");
    vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(kimlikler));
    const r = await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü" }), 7_000);
    expect(r.kunyeler.map((k) => k.kimlik).sort()).toEqual(["yargitay:A", "yargitay:E"]);
    expect(r.yalnizAnlam).toEqual(["yargitay:E"]);
    // Bir ifadenin yalnız anlamca bulduğunu öbürü sözcükle bulduysa karar işaretlenmez.
    expect((await sicakAdaylar(ab, { ifadeler: ["tahliye taahhüdü", "ecrimisil"] }, 7_000)).yalnizAnlam).toEqual([]);
  });

  test("suzgec_notu_ve_taninmayan_daire_bildirilir", async () => {
    await yazBelge(ab, hgk, "Sentetik tahliye taahhüdü kararı.");
    const r = await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü", daire: "3. HD" }), 7_000);
    expect(r).toMatchObject({ kunyeler: [], basarisiz: null, notlar: [suzgecSiniriNotu(SICAK_ADAY_AZAMI)] });
    expect(await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü", daire: "Tanınmayan Kurul" }), 7_000)).toMatchObject({ kunyeler: [], basarisiz: "daire_belirsiz" });
    expect((await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü" }), 7_000)).notlar).toEqual([]);
  });

  test("dusen_kol_ve_dolu_kota_bos_sonuc_gibi_gorunmez", async () => {
    await yazBelge(ab, hgk, "Sentetik tahliye taahhüdü kararı.");
    const bozuk: ArsivBaglami = { ...ab, env: baglamEnv(hataliDb(DB, /parca_fts/).db), embed: () => Promise.reject(new Error("tahliye")) };
    expect(await sicakAdaylar(bozuk, istek({ konu: "tahliye taahhüdü" }), 7_000)).toMatchObject({ kunyeler: [], basarisiz: "baglanti_kesildi" });

    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    expect(await sicakAdaylar(ab, istek({ konu: "tahliye taahhüdü" }), 7_000)).toMatchObject({ kunyeler: [], basarisiz: "okuma_kotasi", uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"] });
  });

  test("sure_dolarsa_deger_doner", async () => {
    const asili = (): Promise<never> => new Promise(() => undefined);
    const deyim: Record<string, unknown> = { all: asili, first: asili, run: asili, raw: asili };
    deyim["bind"] = () => deyim;
    const takili: ArsivBaglami = { ...ab, embed: asili, env: envKur({ ARSIV_SICAK: { prepare: () => deyim, batch: asili } }) };
    const once = Date.now();
    expect(await sicakAdaylar(takili, istek({ konu: "tahliye taahhüdü" }), 60)).toMatchObject({ kunyeler: [], basarisiz: "zaman_asimi" });
    expect(Date.now() - once).toBeLessThan(3_000);
  });

  test("dislanan_sozcuk_arsivde_aranmaz_ve_bildirilir", async () => {
    await yazBelge(ab, hgk, "Sentetik tahliye taahhüdü kararı.");
    vi.spyOn(ab.depo, "query").mockResolvedValue({ matches: [], count: 0 });
    expect((await sicakAdaylar(ab, istek({ konu: "ecrimisil -tahliye" }), 7_000)).kunyeler).toEqual([]);
    expect(await sicakAdaylar(ab, istek({ konu: "taahhüdü -tahliye" }), 7_000)).toMatchObject({ kunyeler: [{ kimlik: "yargitay:A" }], uyarilar: ["filtre_yok_sayildi"] });
  });
});

// --- soğuk eşleme ----------------------------------------------------------------------------------------------

describe("eski anahtarlı daireli genel kurul kaydı", () => {
  test("adreste bulunamayan sıcak metin kaydın kimliğiyle okunur; yeniden yazım ve arama kararı ikilemez", async () => {
    // Eski yazma yolunun satırı: daireli esasta adres üretilemezdi, birincil anahtar künye kimliğiydi.
    const eski = karar({ kimlik: "yargitay:ESKI", daire: "9. Hukuk Dairesi", esas_no: "2017/(7)22-2122", tr_uri: null });
    await yazBelge(ab, eski, "Sentetik tahliye taahhüdü kurul kararı.");
    await DB.prepare("UPDATE belge SET kunye_json = json_set(kunye_json, '$.daire', 'Hukuk Genel Kurulu'), dedupe_anahtari = ?1 WHERE kimlik = 'yargitay:ESKI'").bind(tekillestirmeAnahtari({ ...eski, daire: "Hukuk Genel Kurulu" } as Kunye)).run();
    const k = { ...eski, daire: "Hukuk Genel Kurulu" } as Kunye;
    expect(belgeKimligi(k)).toMatch(/^tr:/);
    const [okunan] = await metinleriOku(ab, [{ kunye: k, sicak: k }], 5, 10_000);
    expect({ metin: okunan!.metin, kol: okunan!.kol }).toEqual({ metin: "Sentetik tahliye taahhüdü kurul kararı.", kol: "sicak" });
    await yazBelge(ab, k, "Sentetik tahliye taahhüdü kurul kararı.");
    expect((await sicakSatirlar()).length).toBe(1);
    expect((await sicakAdaylar(ab, istek({ konu: "taahhüdü" }), 7_000)).kunyeler).toHaveLength(1);
  });
});

describe("sogukEsle", () => {
  test("genel_kurulun_daireli_esas_yazimi_duz_arsiv_kaydiyla_eslesir", async () => {
    const k = sogukKunye(1, { daire: "Hukuk Genel Kurulu", esas_no: "2017/2122" });
    await sogukYaz(k);
    const { eslesen: m, belirsiz } = await sogukEsle(ab, [canliEsi(k, "a", { esas_no: "2017/(7)22-2122" })]);
    expect({ belirsiz, m: [...m].map(([kimlik, s]) => [kimlik, s.corpus_id]) }).toEqual({ belirsiz: [], m: [["bedesten:a", k.corpus_id]] });
  });

  test("ayni_esas_baska_daire_eslesmez", async () => {
    const k = sogukKunye(1);
    await sogukYaz(k, sogukKunye(2, { daire: "4. Hukuk Dairesi", esas_no: k.esas_no, karar_no: k.karar_no }));
    const { eslesen: m, belirsiz } = await sogukEsle(ab, [canliEsi(k, "a"), canliEsi(k, "b", { daire: "5. Hukuk Dairesi" })]);
    expect(belirsiz).toEqual([]); // b arandı ve arşivde yok
    expect([...m].map(([kimlik, s]) => [kimlik, s.corpus_id])).toEqual([["bedesten:a", k.corpus_id]]);
    expect(m.get("bedesten:a")).toEqual(k); // künyenin bütün alanları (metin okuması bunlarla yapılır)
  });

  test("karar_no_farkliysa_eslesmez", async () => {
    const k = sogukKunye(1);
    await sogukYaz(k);
    const eksikler = [canliEsi(k, "b", { karar_no: null }), canliEsi(k, "c", { daire: null }), canliEsi(k, "d", { esas_no: " " }), canliEsi(k, "e", { esas_no: "-" })];
    const r = await sogukEsle(ab, [canliEsi(k, "a", { karar_no: "2020/999" }), ...eksikler]);
    expect(r.eslesen.size).toBe(0);
    expect(r.belirsiz).toEqual(eksikler.map((x) => x.kimlik)); // aranamayan künye «arşivde yok» sayılmaz
  });

  test("numarasiz_karar_yalniz_ayni_tarihle_eslesir", async () => {
    // Danıştay bir esasın ara kararlarının hepsine «-» yazar: numara ayırt etmez, yerini tarih tutar.
    const ara = (i: number, karar_tarihi: string | null, esas = 101) => sogukKunye(i, { corpus_id: `danistay:${i}`, source: "danistay", daire: "13. Daire", esas_no: `2020/${esas}`, karar_no: "-", karar_tarihi });
    const [tek, tarihsiz, ikiz] = [ara(1, "2020-05-05"), ara(2, null, 102), ara(3, "2020-06-06", 103)];
    await sogukYaz(tek, tarihsiz, ikiz, { ...ikiz, corpus_id: "danistay:4", daire: "Danıştay 13. Daire Başkanlığı", raw_sha256: "d".repeat(64) });
    const r = await sogukEsle(ab, [
      canliEsi(tek, "ayni"),
      canliEsi(tek, "baska", { karar_tarihi: "2021-02-10" }),
      canliEsi(tek, "tarihsiz", { karar_tarihi: null }),
      canliEsi(tarihsiz, "arsiv-tarihsiz", { karar_tarihi: "2020-05-05" }),
      canliEsi(tarihsiz, "ikisi-tarihsiz"),
      canliEsi(ikiz, "ayni-gun-iki"),
    ]);
    expect([...r.eslesen].map(([kimlik, s]) => [kimlik, s.corpus_id])).toEqual([["bedesten:ayni", "danistay:1"]]);
    expect(r.belirsiz).toEqual(["bedesten:tarihsiz", "bedesten:arsiv-tarihsiz", "bedesten:ikisi-tarihsiz", "bedesten:ayni-gun-iki"]); // «baska» öbür ara karardır, arşivde yoktur
  });

  test("numarasi_ayni_tarihi_ayri_kayit_eslesmez", async () => {
    const [k, bozuk] = [sogukKunye(1), sogukKunye(2, { karar_tarihi: "2020-13-45" })];
    await sogukYaz(k, bozuk);
    const r = await sogukEsle(ab, [canliEsi(k, "a", { karar_tarihi: "2020-03-16" }), canliEsi(k, "b", { karar_tarihi: null }), canliEsi(bozuk, "c", { karar_tarihi: "2020-03-15" })]);
    expect([...r.eslesen.keys()]).toEqual(["bedesten:b", "bedesten:c"]); // tarihin biri yoksa ya da okunamıyorsa numara yeter
    expect(r.belirsiz).toEqual(["bedesten:a"]);
  });

  test("mahkeme_farkliysa_eslesmez", async () => {
    const k = sogukKunye(1, { corpus_id: "emsal:1", source: "emsal" });
    await sogukYaz(k);
    expect(await sogukEsle(ab, [canliEsi(k, "a")])).toEqual({ eslesen: new Map(), belirsiz: [] });
  });

  test("danistay_dairesinin_iki_etiketi_de_bulunur", async () => {
    const eski = sogukKunye(1, { corpus_id: "danistay:1", source: "danistay", daire: "Danıştay 6. Daire Başkanlığı" });
    const iki = sogukKunye(2, { corpus_id: "danistay:2", source: "danistay", daire: "6. Daire" });
    await sogukYaz(eski, iki, { ...iki, corpus_id: "danistay:3", daire: "Danıştay 6. Daire Başkanlığı", raw_sha256: "f".repeat(64) });
    const { eslesen: m } = await sogukEsle(ab, [canliEsi({ ...eski, daire: "6. Daire" }, "a"), canliEsi(iki, "b")]);
    expect([m.get("bedesten:a")?.corpus_id, m.get("bedesten:b")?.corpus_id]).toEqual(["danistay:1", "danistay:2"]); // künyedeki etiketin kaydı önce gelir
  });

  test("ayni_numarali_iki_ayri_kayit_secilmez", async () => {
    const [a, b, c] = [sogukKunye(1), sogukKunye(2), sogukKunye(3)];
    await sogukYaz(
      ...[a, { ...a, corpus_id: "yargitay:a2", raw_sha256: "a".repeat(64) }], // tarih de aynı, metin başka: belirsiz
      ...[b, { ...b, corpus_id: "yargitay:b2", raw_sha256: "b".repeat(64), karar_tarihi: "2011-01-01" }], // tarih ayırır
      ...[c, { ...c, corpus_id: "yargitay:c2" }], // aynı metin iki kez yüklenmiş
    );
    const { eslesen: m, belirsiz } = await sogukEsle(ab, [canliEsi(a, "a"), canliEsi(b, "b"), canliEsi(c, "c")]);
    expect(m.has("bedesten:a")).toBe(false);
    expect(belirsiz).toEqual(["bedesten:a"]); // «arşivde yok» ile karışmaz
    expect(m.get("bedesten:b")?.corpus_id).toBe(b.corpus_id);
    expect(m.get("bedesten:c")?.raw_sha256).toBe(c.raw_sha256);
  });

  test("yuz_kunye_tek_kota_cagrisi", async () => {
    const liste = Array.from({ length: 100 }, (_, i) => sogukKunye(i));
    await sogukYaz(...liste);
    const soguk = izle(SOGUK);
    const kota: Promise<unknown>[] = [];
    const { eslesen: m } = await sogukEsle({ ...ab, env: envKur({ ARSIV_SOGUK: soguk.db }), arkaPlan: (is) => void kota.push(is) }, liste.map((k, i) => canliEsi(k, String(i))));
    await Promise.all(kota);
    expect(m.size).toBe(100);
    expect(soguk.sorgular).toHaveLength(1);
    expect(kota).toHaveLength(1); // `okumaKotasiyla` her çağrıda arka plana bir iş verir
    const okunan = (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())!.kullanilan;
    expect(okunan).toBeGreaterThan(0);
    expect(okunan).toBeLessThanOrEqual(500); // gerçek `rows_read`: künye başına birkaç satır
  });

  test("sorgu_dizini_kullanir", async () => {
    const { sorgu: s } = sogukEslemeSorgusu([canliEsi(sogukKunye(1), "a"), canliEsi(sogukKunye(2, { source: "danistay", daire: "6. Daire" }), "b")]);
    const plan = (await SOGUK.prepare(`EXPLAIN QUERY PLAN ${s!.sql}`).bind(s!.bag).all<{ detail: string }>()).results.map((r) => r.detail).join(" | ");
    expect(plan).toContain("SEARCH kunye USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)");
    expect(plan).not.toMatch(/\bSCAN kunye\b/);
  });

  test("aranacak_kunye_yoksa_soguga_gidilmez_kota_doluysa_firlatir", async () => {
    const soguk = izle(SOGUK);
    const izlenen = { ...ab, env: envKur({ ARSIV_SOGUK: soguk.db }) };
    expect(await sogukEsle(izlenen, [])).toEqual({ eslesen: new Map(), belirsiz: [] });
    expect(await sogukEsle(izlenen, [canliEsi(sogukKunye(1), "a", { karar_no: null })])).toEqual({ eslesen: new Map(), belirsiz: ["bedesten:a"] });
    // Bakılamadı ile eşleşmedi karışmasın: hata yayılır.
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    await expect(sogukEsle(izlenen, [canliEsi(sogukKunye(1), "a")])).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(soguk.sorgular).toEqual([]);
  });
});

describe("sogukSonTarih", () => {
  /** Bellek isolate boyunca yaşar: her test kendi gününde çalışır. */
  const gunde = (gun: string, ek: Parameters<typeof sahteBaglam>[0] = {}): SahteBaglam => sahteBaglam({ saat: () => new Date(`${gun}T09:00:00.000Z`), ...ek });
  /** Arşiv en yeni kararının gününe kadar doludur. */
  const dolu = (gun: string) => ({ sinir: gun, enYeni: gun, sonrasi: 0 });
  /** Günlere verilen sayıda karar yazar. */
  const gunlereYaz = async (source: "yargitay" | "danistay", gunler: Readonly<Record<string, number>>): Promise<void> => {
    const tarihler = Object.entries(gunler).flatMap(([gun, adet]) => Array.from({ length: adet }, () => gun));
    await sogukYaz(...tarihler.map((karar_tarihi, i) => sogukKunye(i, { corpus_id: `${source}:${7000 + i}`, source, karar_tarihi })));
  };

  test("seyrek_kuyruk_siniri_ileri_almaz", async () => {
    // Danıştay arşivinin 25 Aralık 2026'da ölçülen günleri: Ocak–Mart 2026'da 30 karar.
    await gunlereYaz("danistay", {
      "2026-03-11": 14, "2026-03-09": 2, "2026-03-04": 2, "2026-02-26": 1, "2026-02-23": 1, "2026-02-17": 1, "2026-02-11": 3, "2026-02-09": 1, "2026-02-05": 3, "2026-01-28": 2,
      "2025-12-23": 1, "2025-12-22": 27, "2025-12-19": 5, "2025-12-18": 2, "2025-12-17": 12, "2025-12-16": 34, "2025-12-15": 28, "2025-12-12": 18,
    });
    await gunlereYaz("yargitay", { "2021-11-02": 130, "2021-11-01": 60 });
    const g = gunde("2026-12-25");
    expect(await sogukSonTarih(g, "danistay")).toEqual({ sinir: "2025-12-16", enYeni: "2026-03-11", sonrasi: 77 });
    expect(await sogukSonTarih(g, "yargitay")).toEqual(dolu("2021-11-02"));
  });

  test("sinir_gunu_bir_aramanin_kunyesi_kadar_kararla_dolar", async () => {
    // Sınır günü ve sonrası birlikte sayılır; sayı canlı aramanın sayfa boyudur.
    await gunlereYaz("yargitay", { "2021-11-02": 1, "2021-11-01": BOYUT_AZAMI - 1, "2021-10-29": 40 });
    await gunlereYaz("danistay", { "2021-11-02": 1, "2021-11-01": BOYUT_AZAMI - 2, "2021-10-29": 40 });
    const g = gunde("2026-12-26");
    expect(await sogukSonTarih(g, "yargitay")).toEqual({ sinir: "2021-11-01", enYeni: "2021-11-02", sonrasi: 1 });
    expect(await sogukSonTarih(g, "danistay")).toEqual({ sinir: "2021-10-29", enYeni: "2021-11-02", sonrasi: BOYUT_AZAMI - 1 });
  });

  test("arsivde_o_kadar_karar_yoksa_en_yeni_gun_sinirdir", async () => {
    await gunlereYaz("yargitay", { "2021-11-02": 1, "2019-05-06": BOYUT_AZAMI - 2 });
    await gunlereYaz("danistay", { "2021-11-02": 1, "2019-05-06": BOYUT_AZAMI - 1 });
    const g = gunde("2026-12-27");
    expect(await sogukSonTarih(g, "yargitay")).toEqual(dolu("2021-11-02"));
    expect(await sogukSonTarih(g, "danistay")).toEqual({ sinir: "2019-05-06", enYeni: "2021-11-02", sonrasi: 1 }); // yüzüncü karar var
  });

  test("bozuk_ve_gelecek_tarihli_kayitlar_siniri_doldurmaz", async () => {
    await gunlereYaz("danistay", { "2099-01-01": 200, "2026-02-30": 30, "2026-01-28": 1, "2025-13-45": 19, "2025-12-16": BOYUT_AZAMI - 2, "2025-12-15": 1, "2025-12-12": 1 });
    expect(await sogukSonTarih(gunde("2026-12-28"), "danistay")).toEqual({ sinir: "2025-12-15", enYeni: "2026-01-28", sonrasi: BOYUT_AZAMI - 1 });
  });

  test("bakilan_kayitlarin_cogu_bozuksa_gorulen_en_eski_gun_sinirdir", async () => {
    // Bakılan kayıtlar bitmedi ama aralarında yeterli geçerli tarih yok: arşivde az karar olduğu söylenemez, en yeni güne dönülmez.
    await gunlereYaz("danistay", { "2026-03-11": 2, "2026-03-04": 1, "2026-02-30": 300, "2025-12-16": 5 });
    expect(await sogukSonTarih(gunde("2026-12-29"), "danistay")).toEqual({ sinir: "2026-03-04", enYeni: "2026-03-11", sonrasi: 2 });
  });

  test("sinir_tek_kucuk_okumadir_ve_kotasi_onu_karsilar", async () => {
    await gunlereYaz("danistay", { "2026-03-11": 30, "2025-12-16": 400 });
    const soguk = izle(SOGUK);
    const g = gunde("2026-12-30", { env: envKur({ ARSIV_SOGUK: soguk.db }) });
    const kota = async (deger?: number): Promise<number> => {
      const donem = donemBasi("d1_okunan_satir", g.saat());
      if (deger !== undefined) await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donem, deger).run();
      return (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir' AND donem_bas = ?1").bind(donem).first<{ kullanilan: number }>())?.kullanilan ?? 0;
    };
    // Okunabilecek satır kotada kalmadıysa sorgu hiç gitmez.
    await kota(D1_OKUMA_TAVANI_AYLIK - BOYUT_AZAMI);
    await expect(sogukSonTarih(g, "danistay")).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(soguk.sorgular).toEqual([]);
    expect(gunlukler.join("\n")).not.toContain("onbellek_hatasi"); // hatayı çağıran yazar
    await kota(0);
    expect(await sogukSonTarih(g, "danistay")).toEqual({ sinir: "2025-12-16", enYeni: "2026-03-11", sonrasi: 30 });
    expect(soguk.sorgular).toHaveLength(1);
    const satirSiniri = Number(/ LIMIT (\d+)$/.exec(soguk.sorgular[0]!)![1]);
    expect(satirSiniri).toBeGreaterThanOrEqual(BOYUT_AZAMI);
    expect(satirSiniri).toBeLessThanOrEqual(2 * BOYUT_AZAMI);
    expect(await kota()).toBeGreaterThanOrEqual(BOYUT_AZAMI);
    expect(await kota()).toBeLessThanOrEqual(satirSiniri + 1); // gerçek `rows_read`: 430 kaydın hepsi değil
  });

  test("son_tarih_gelecekteki_bozuk_tarihi_almaz", async () => {
    await sogukYaz(
      sogukKunye(1, { karar_tarihi: "2021-11-02" }),
      sogukKunye(2, { karar_tarihi: "2099-01-01" }),
      sogukKunye(3, { karar_tarihi: "2025-13-45" }),
      sogukKunye(4, { karar_tarihi: null }),
      sogukKunye(5, { corpus_id: "danistay:5", source: "danistay", karar_tarihi: "2026-03-11" }),
    );
    const g = gunde("2026-12-23");
    expect(await sogukSonTarih(g, "yargitay")).toEqual(dolu("2021-11-02"));
    expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2026-03-11"));
  });

  test("son_tarih_istanbul_gunune_bakar", async () => {
    await sogukYaz(sogukKunye(1, { karar_tarihi: "2027-03-01" }), sogukKunye(2, { karar_tarihi: "2027-03-02" }));
    const geceYarisi = sahteBaglam({ saat: () => new Date("2027-03-01T21:30:00.000Z") }); // İstanbul'da 2 Mart 00.30
    expect(await sogukSonTarih(geceYarisi, "yargitay")).toEqual(dolu("2027-03-02"));
  });

  test("tarihlerin_hepsi_bozuksa_karar_yok_denmez", async () => {
    await sogukYaz(sogukKunye(1, { karar_tarihi: "2025-13-45" }), sogukKunye(2, { karar_tarihi: "0000-00-00" }));
    await expect(sogukSonTarih(gunde("2027-04-01"), "yargitay")).rejects.toThrow("soguk_son_tarih_okunamadi");
  });

  test("son_tarih_bir_saat_bellekten_gelir_dizinden_okunur", async () => {
    const soguk = izle(SOGUK);
    const saatinde = (saat: string): ArsivBaglami => sahteBaglam({ env: envKur({ ARSIV_SOGUK: soguk.db }), saat: () => new Date(`2027-02-01T${saat}:00.000Z`) });
    expect(await sogukSonTarih(saatinde("08:00"), "yargitay")).toBeNull(); // boş arşiv saklanmaz
    expect((await env.KUNYE_KV.list({ prefix: "s1:" })).keys).toEqual([]);
    await sogukYaz(sogukKunye(1, { karar_tarihi: "2021-11-02" }));
    expect(await sogukSonTarih(saatinde("08:01"), "yargitay")).toEqual(dolu("2021-11-02"));
    await sogukYaz(sogukKunye(2, { karar_tarihi: "2024-05-05" }));
    await env.KUNYE_KV.delete("s1:yargitay"); // bellek KV'ye sormaz
    expect(await sogukSonTarih(saatinde("08:59"), "yargitay")).toEqual(dolu("2021-11-02"));
    expect(soguk.sorgular).toHaveLength(2);
    expect(await sogukSonTarih(saatinde("09:02"), "yargitay")).toEqual(dolu("2024-05-05"));

    const plan = (await SOGUK.prepare(`EXPLAIN QUERY PLAN ${soguk.sorgular[0]!}`).bind("yargitay", "2027-02-01").all<{ detail: string }>()).results.map((r) => r.detail).join(" | ");
    expect(plan).toContain("kunye_tarih (source=? AND karar_tarihi<?)");
    expect(plan).not.toMatch(/\bSCAN kunye\b|TEMP B-TREE/);
  });

  describe("KV'deki sınır günü", () => {
    const ANAHTAR = "s1:danistay";
    const SAKLI: ArsivSonu = { sinir: "2025-12-16", enYeni: "2026-03-11", sonrasi: 77 };
    const SAAT_MS = 3_600_000;
    const oku = async () => {
      const { value, metadata } = await env.KUNYE_KV.getWithMetadata<ArsivSonu, { y: number }>(ANAHTAR, "json");
      return value === null ? null : { ...value, y: metadata?.y };
    };
    /** Kaydı `g`nin saatinden `yasMs` önce okunmuş gibi yazar. */
    const sakla = (g: ArsivBaglami, yasMs: number, son: unknown = SAKLI): Promise<void> =>
      env.KUNYE_KV.put(ANAHTAR, typeof son === "string" ? son : JSON.stringify(son), { metadata: { y: Math.floor((g.saat().getTime() - yasMs) / 1000) } });
    /** Sınır günü sorgusunu `birak` çağrılana dek bekleten D1. */
    function tutulanDb(): { db: D1Database; birak: () => void; sorgular: string[] } {
      let birak!: () => void;
      const kapi = new Promise<void>((coz) => (birak = coz));
      const sar = (d: D1PreparedStatement): D1PreparedStatement =>
        new Proxy(d, {
          get(hedef, ad) {
            if (ad === "bind") return (...a: unknown[]) => sar(hedef.bind(...a));
            if (ad === "all") return async () => (await kapi, hedef.all());
            const v = Reflect.get(hedef, ad, hedef);
            return typeof v === "function" ? v.bind(hedef) : v;
          },
        });
      const { db: izlenen, sorgular } = izle(SOGUK);
      const db = new Proxy(izlenen, { get: (hedef, ad) => (ad === "prepare" ? (sql: string) => sar(hedef.prepare(sql)) : Reflect.get(hedef, ad, hedef)) });
      return { db, birak, sorgular };
    }
    /** Arka plana verilen işler toplanır: üretimdeki `waitUntil`. */
    function arkali(gun: string, degisen: Partial<Record<keyof Env, unknown>> = {}): { g: ArsivBaglami; isler: Promise<unknown>[] } {
      const isler: Promise<unknown>[] = [];
      return { g: { ...gunde(gun, { env: envKur(degisen) }), arkaPlan: (is) => void isler.push(is) }, isler };
    }
    const sonra = (g: ArsivBaglami, ms: number): ArsivBaglami => ({ ...g, saat: () => new Date(g.saat().getTime() + ms) });
    const kvKur = (degisen: Partial<Record<"getWithMetadata" | "put", () => Promise<unknown>>>): KVNamespace =>
      new Proxy(env.KUNYE_KV, {
        get(hedef, ad) {
          const v = degisen[ad as "put"] ?? Reflect.get(hedef, ad, hedef);
          return typeof v === "function" ? v.bind(hedef) : v;
        },
      });

    test("d1_takiliyken_kvdeki_gun_doner_d1e_arkada_sorulur", async () => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      const soguk = tutulanDb();
      const { g, isler } = arkali("2028-01-01", { ARSIV_SOGUK: soguk.db });
      await sakla(g, SAAT_MS);
      expect(await sogukSonTarih(g, "danistay")).toEqual(SAKLI); // yanıt D1'i beklemedi
      await vi.waitFor(() => expect(soguk.sorgular).toHaveLength(1)); // uyuyan D1'i bu sorgu uyandırır
      // KV'den gelen gün belleğe girmez: azami yaşına bir saat daha eklenirdi.
      await env.KUNYE_KV.delete(ANAHTAR);
      const ikinci = sogukSonTarih(g, "danistay");
      soguk.birak();
      expect(await ikinci).toEqual(dolu("2027-12-30"));
      await Promise.all(isler);
      expect(await oku()).toEqual({ ...dolu("2027-12-30"), y: g.saat().getTime() / 1000 });
      // D1'den okunan bir saat bellekten gelir.
      const sorgu = soguk.sorgular.length;
      expect(await sogukSonTarih(sonra(g, SAAT_MS - 1_000), "danistay")).toEqual(dolu("2027-12-30"));
      expect(soguk.sorgular).toHaveLength(sorgu);
    });

    test("d1_kvyi_beklemeden_sorulur_once_yanitlarsa_kv_beklenmez", async () => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); // takılan KV'nin süresi hiç dolmaz
      try {
        const { g } = arkali("2028-01-02", { KUNYE_KV: kvKur({ getWithMetadata: () => new Promise(() => undefined) }) });
        expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2027-12-30"));
      } finally {
        vi.useRealTimers();
      }
    });

    test("d1den_okunan_gun_kvye_yazilir", async () => {
      await gunlereYaz("danistay", { "2026-03-11": 30, "2025-12-16": BOYUT_AZAMI });
      const { g, isler } = arkali("2028-01-03");
      const son = { sinir: "2025-12-16", enYeni: "2026-03-11", sonrasi: 30 };
      expect(await sogukSonTarih(g, "danistay")).toEqual(son);
      await Promise.all(isler);
      expect(await oku()).toEqual({ ...son, y: g.saat().getTime() / 1000 });
      expect((await env.KUNYE_KV.list({ prefix: "s1:" })).keys).toEqual([{ name: ANAHTAR, metadata: { y: g.saat().getTime() / 1000 } }]); // süresi dolmaz
    });

    test("suresi_dolan_cagridan_sonra_d1_okumasi_arkada_biter_ve_kvye_yazar", async () => {
      await gunlereYaz("danistay", { "2026-03-11": 3 });
      const soguk = tutulanDb();
      const { g, isler } = arkali("2028-01-05", { ARSIV_SOGUK: soguk.db });
      const birakilan = sogukSonTarih(g, "danistay"); // çağıran 5 sn sonra beklemeyi bırakır
      await vi.waitFor(() => expect(soguk.sorgular).toHaveLength(1));
      const kayitli = [...isler]; // hepsi okuma bitmeden verildi
      expect(await oku()).toBeNull();
      soguk.birak();
      await Promise.all(kayitli);
      expect(await oku()).toMatchObject(dolu("2026-03-11"));
      expect(await birakilan).toEqual(dolu("2026-03-11"));
      expect(isler).toEqual(kayitli);
    });

    const HAFTA_MS = 7 * 24 * SAAT_MS;
    test.each([["bir günlük", 24 * SAAT_MS, "2028-02-01"], ["yedi günden bir saniye eksik", HAFTA_MS - 1_000, "2028-02-03"], ["gelecek tarihli", -2 * SAAT_MS, "2028-02-05"]] as const)("eski_kayit_kullanilir_ve_arkada_tazelenir: %s", async (_ad, yas, gun) => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      const soguk = tutulanDb();
      const { g, isler } = arkali(gun, { ARSIV_SOGUK: soguk.db });
      await sakla(g, yas);
      expect(await sogukSonTarih(g, "danistay")).toEqual(SAKLI); // okuma sürerken döndü
      soguk.birak();
      await Promise.all(isler);
      expect(soguk.sorgular).toHaveLength(1);
      expect(await oku()).toEqual({ ...dolu("2027-12-30"), y: g.saat().getTime() / 1000 });
      expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2027-12-30")); // bellek de tazelendi
    });

    /** D1 hata verirken kayıt kullanılmıyorsa hata döner; D1 çalışırken yanıt yarışı kimin kazandığını gizlerdi. */
    const kullanilmaz = async (gun: string, yaz: (g: ArsivBaglami) => Promise<void>): Promise<void> => {
      const { g } = arkali(gun, { ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db });
      await yaz(g);
      await expect(sogukSonTarih(g, "danistay")).rejects.toThrow();
    };
    test.each([["yedi günlük", HAFTA_MS, "2028-02-07"], ["bir aylık", 720 * SAAT_MS, "2028-02-09"], ["yedi gün ileride", -HAFTA_MS, "2028-02-11"]] as const)("azami_yasindaki_kayit_kullanilmaz_d1_beklenir: %s", async (_ad, yas, gun) => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      await kullanilmaz(gun, (g) => sakla(g, yas));
      const { g, isler } = arkali(gun);
      expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2027-12-30"));
      await Promise.all(isler);
      expect(await oku()).toEqual({ ...dolu("2027-12-30"), y: g.saat().getTime() / 1000 });
    });

    test("tazeleme_duserse_eski_gun_kalir_yanit_dusmez", async () => {
      const { g, isler } = arkali("2028-03-01", { ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db });
      await sakla(g, 48 * SAAT_MS);
      expect(await sogukSonTarih(g, "danistay")).toEqual(SAKLI);
      await expect(Promise.all(isler)).resolves.toBeDefined();
      expect(gunlukler.filter((s) => s.includes("onbellek_hatasi"))).toHaveLength(1); // yanıt günü taşır, düşen yenilemeyi yalnız günlük söyler
      // D1 KV'den önce hata verse de KV beklenir.
      const gecKv = kvKur({ getWithMetadata: async () => (await new Promise((coz) => setTimeout(coz, 100)), env.KUNYE_KV.getWithMetadata(ANAHTAR, "json")) });
      const gec = arkali("2028-03-02", { ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db, KUNYE_KV: gecKv });
      await sakla(gec.g, 48 * SAAT_MS);
      expect(await sogukSonTarih(gec.g, "danistay")).toEqual(SAKLI);
      await Promise.all(gec.isler);
      // Okuma kotası doluyken de saklanan gün geçerlidir; arkadaki okuma kotanın dışına çıkmaz.
      const soguk = izle(SOGUK);
      const dolan = arkali("2028-03-03", { ARSIV_SOGUK: soguk.db });
      await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", dolan.g.saat()), D1_OKUMA_TAVANI_AYLIK).run();
      await sakla(dolan.g, 48 * SAAT_MS);
      expect(await sogukSonTarih(dolan.g, "danistay")).toEqual(SAKLI);
      await expect(Promise.all(dolan.isler)).resolves.toBeDefined();
      expect(soguk.sorgular).toEqual([]);
      expect(await oku()).toMatchObject(SAKLI);
    });

    test.each<[string, string, unknown]>([
      ["JSON değil", "2028-04-01", "{bozuk"],
      ["boş", "2028-04-02", "null"],
      ["başka biçim", "2028-04-03", ["2025-12-16"]],
      ["eksik alan", "2028-04-04", { sinir: "2025-12-16", enYeni: "2026-03-11" }],
      ["takvimde olmayan gün", "2028-04-05", { ...SAKLI, sinir: "2025-02-30" }],
      ["sınırı en yeni karardan sonra", "2028-04-06", { ...SAKLI, sinir: "2026-04-01" }],
      ["eksi sayı", "2028-04-07", { ...SAKLI, sonrasi: -1 }],
      ["kesirli sayı", "2028-04-08", { ...SAKLI, sonrasi: 1.5 }],
    ])("bozuk_kayit_yok_sayilir_ve_yenilenir: %s", async (_ad, gun, son) => {
      const { g, isler } = arkali(gun);
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      await kullanilmaz(gun, (dusen) => sakla(dusen, SAAT_MS, son));
      expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2027-12-30"));
      await Promise.all(isler);
      expect(await oku()).toMatchObject(dolu("2027-12-30"));
    });

    test("okundugu_an_yazmayan_kayit_yok_sayilir", async () => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      await kullanilmaz("2028-05-01", () => env.KUNYE_KV.put(ANAHTAR, JSON.stringify(SAKLI)));
      expect(await sogukSonTarih(arkali("2028-05-01").g, "danistay")).toEqual(dolu("2027-12-30"));
    });

    test("kv_hatasi_ya_da_takilan_kv_d1i_engellemez", async () => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      const takili = (): Promise<never> => new Promise(() => undefined);
      const hata = async (): Promise<never> => Promise.reject(new Error("gizli ayrıntı"));
      const kvler = { "2028-06-01": { getWithMetadata: hata }, "2028-06-03": { put: hata }, "2028-06-05": { getWithMetadata: takili, put: takili } };
      for (const [gun, kv] of Object.entries(kvler)) {
        await env.KUNYE_KV.delete(ANAHTAR);
        const { g, isler } = arkali(gun, { KUNYE_KV: kvKur(kv) });
        expect(await sogukSonTarih(g, "danistay"), gun).toEqual(dolu("2027-12-30"));
        if (gun !== "2028-06-05") await expect(Promise.all(isler)).resolves.toBeDefined();
      }
      expect(gunlukler.filter((s) => s.includes("onbellek_hatasi"))).toHaveLength(2);
      expect(gunlukler.join("\n")).not.toContain("gizli");
      // İkisi birden yoksa D1'in hatası, takılan KV'nin 1 sn'si dolunca döner.
      const { g } = arkali("2028-06-07", { KUNYE_KV: kvKur({ getWithMetadata: takili }), ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db });
      await expect(sogukSonTarih(g, "danistay")).rejects.toThrow();
    });

    test("gece_tazelemesi_bellege_ve_kvye_bakmadan_d1den_okur", async () => {
      await gunlereYaz("danistay", { "2027-12-30": 2 });
      const g = gunde("2028-07-01"); // arka plan yok: iş yazmayla birlikte beklenir
      await sakla(g, SAAT_MS);
      expect(await sogukSonTarih(g, "danistay")).toEqual(SAKLI);
      await sonTarihiTazele(g, "danistay");
      expect(await oku()).toEqual({ ...dolu("2027-12-30"), y: g.saat().getTime() / 1000 });
      expect(await sogukSonTarih(g, "danistay")).toEqual(dolu("2027-12-30"));
      // Hata çağırana gider, eldeki kayıt kalır.
      await expect(sonTarihiTazele(gunde("2028-07-02", { env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) }), "danistay")).rejects.toThrow();
      expect(await oku()).toMatchObject(dolu("2027-12-30"));
    });
  });
});

// --- metinler --------------------------------------------------------------------------------------------------

describe("metinleriOku", () => {
  const metin = (i: number): string => `Sentetik soğuk karar ${i}: hükmün onanmasına karar verildi.`;

  test("kirk_birinci_metin_okunmaz", async () => {
    const soguklar = await sogukKur(Array.from({ length: 41 }, (_, i) => metin(i)));
    let anlik = 0;
    let enCok = 0;
    let okuma = 0;
    const kova = {
      get: async (anahtar: string, secenek: R2GetOptions) => {
        okuma++;
        enCok = Math.max(enCok, ++anlik);
        try {
          return await R2.get(anahtar, secenek);
        } finally {
          anlik--;
        }
      },
      head: (anahtar: string) => R2.head(anahtar),
    };
    const r = await metinleriOku({ ...ab, env: envKur({ ARSIV_PAKET: kova }) }, soguklar.map((soguk, i) => ({ kunye: canliEsi(soguk, String(i)), soguk })), 40, 20_000);
    expect(okuma).toBe(40);
    expect(enCok).toBeLessThanOrEqual(6);
    expect(enCok).toBeGreaterThan(1);
    expect(r).toHaveLength(41); // sıra girdinin sırasıdır; okunmayan künye metinsiz döner
    expect(r.slice(0, 40).every((a, i) => a.kol === "soguk" && a.metin === metin(i))).toBe(true);
    expect(r[40]).toMatchObject({ metin: null, kol: "canli", kunye: { kimlik: "bedesten:40" } });
  });

  test("soguktan_okunan_sicaga_yazilmaz", async () => {
    const [soguk, sicaktaYok] = await sogukKur([`Davalı T.C. kimlik no ${TCKN}. Hüküm onandı.`, metin(1)]);
    // Sıcaktaki kopyası kısmi olan karar tam metin diye sunulmaz; soğuğa kendiliğinden düşüp sıcağa yazdırmaz.
    const kismi = karar({ kimlik: "yargitay:K", esas_no: soguk!.esas_no, karar_no: soguk!.karar_no });
    await yazBelge(ab, kismi, "Kesik sentetik metin.", { tamlik: "kismi" });
    const once = await sicakSatirlar();
    expect(once).toHaveLength(1);
    const isler: Promise<unknown>[] = [];
    const r = await metinleriOku(
      { ...ab, arkaPlan: (is) => void isler.push(is) },
      [{ kunye: canliEsi(soguk!, "a"), soguk: soguk! }, { kunye: canliEsi(sicaktaYok!, "b"), soguk: sicaktaYok! }, { kunye: { ...kismi, kaynak_kolu: "arsiv_sicak" } }],
      40,
      20_000,
    );
    await Promise.all(isler);
    await bekle(300); // sıcağa alma beklenmeden bırakılan bir iştir: olsaydı bu sürede yazardı
    expect(r[0]!.metin).toContain("[TCKN]"); // arşivdeki maskeli hâli
    expect(r[0]!.metin).not.toContain(TCKN);
    expect(r[1]!.metin).toBe(metin(1));
    expect(r[2]).toMatchObject({ metin: null, kol: "sicak" });
    expect(await sicakSatirlar()).toEqual(once);
  });

  test("iki_kopyasi_olan_karar_sicaktan_o_okunamazsa_soguktan_okunur", async () => {
    const [ilk, ikinci] = await sogukKur([metin(0), metin(1)]);
    const sicakKopya = (i: number, s: SogukKunye) => karar({ kimlik: `yargitay:I${i}`, esas_no: s.esas_no, karar_no: s.karar_no });
    const [tam, kismi] = [sicakKopya(0, ilk!), sicakKopya(1, ikinci!)];
    await yazBelge(ab, tam, "Sentetik sıcak kopya.");
    await yazBelge(ab, kismi, "Kesik sentetik kopya.", { tamlik: "kismi" });
    let okuma = 0;
    const kova = { get: (anahtar: string, o?: R2GetOptions) => (okuma++, env.ARSIV_PAKET.get(anahtar, o as R2GetOptions)) };
    const oku = async (degisen: Record<string, unknown>) => {
      const adaylar = [{ kunye: canliEsi(ilk!, "a"), sicak: tam, soguk: ilk! }, { kunye: canliEsi(ikinci!, "b"), sicak: kismi, soguk: ikinci! }];
      return (await metinleriOku({ ...ab, env: envKur({ ARSIV_PAKET: kova, ...degisen }) }, adaylar, 40, 20_000)).map((a) => [a.kunye.kimlik, a.metin, a.kol]);
    };
    expect(await oku({})).toEqual([["bedesten:a", "Sentetik sıcak kopya.", "sicak"], ["bedesten:b", metin(1), "soguk"]]);
    expect(okuma).toBe(1); // sıcaktan okunan karar için R2'ye gidilmez
    // Canlı künyeden adres çıkmasa da (dairesi yok) sıcak kopya kendi adresinden okunur.
    const [adressiz] = await metinleriOku(ab, [{ kunye: canliEsi(ilk!, "c", { daire: null, tr_uri: null }), sicak: tam }], 40, 20_000);
    expect(adressiz).toMatchObject({ metin: "Sentetik sıcak kopya.", kol: "sicak", kunye: { kimlik: "bedesten:c" } });
    // Sıcak kopyanın okunması hata verirse de karar metinsiz kalmaz.
    expect(await oku({ ARSIV_SICAK: hataliDb(DB, /./).db })).toEqual([["bedesten:a", metin(0), "soguk"], ["bedesten:b", metin(1), "soguk"]]);
  });

  test("okunmayan_adayin_kolu_kunyenin_geldigi_yerdir", async () => {
    const [soguk] = await sogukKur([metin(0)]);
    const korpus = korpusKunyesi(soguk!);
    const adaylar = [{ kunye: { ...korpus, kaynak_kolu: "arsiv_soguk" as const } }, { kunye: korpus, soguk: soguk! }, { kunye: canliEsi(soguk!, "a"), soguk: soguk! }];
    // İlki sıcak aramadan gelir: sıcağa vaktiyle soğuktan alınmış karar künyesinde `arsiv_soguk` yazar.
    expect((await metinleriOku(ab, adaylar, 0, 20_000)).map((a) => a.kol)).toEqual(["sicak", "soguk", "canli"]);
  });

  test("sicak_karar_sicaktan_okunur", async () => {
    const k = karar({ kimlik: "yargitay:S", esas_no: "2015/1", karar_no: "2016/1" });
    await yazBelge(ab, k, "Sentetik sıcak karar metni.");
    // Canlıdan gelen künyenin kopyası daha önce sıcağa alınmışsa oradan okunur (adres aynıdır).
    const canli = canliEsi(sogukKunye(1), "x", { esas_no: "2015/1", karar_no: "2016/1", tr_uri: "tr://yargitay/3-hukuk-dairesi/2015-1/2016-1" });
    const r = await metinleriOku(ab, [{ kunye: { ...k, kaynak_kolu: "arsiv_sicak" } }, { kunye: canli }, { kunye: canliEsi(sogukKunye(9), "yok") }], 40, 20_000);
    expect(r.map((a) => [a.metin, a.kol])).toEqual([["Sentetik sıcak karar metni.", "sicak"], ["Sentetik sıcak karar metni.", "sicak"], [null, "canli"]]);
  });

  test("bozuk_uye_obur_metinleri_dusurmez", async () => {
    const soguklar = await sogukKur([metin(0), metin(1), metin(2), metin(3)], (i) => (i === 1 ? { raw_sha256: "e".repeat(64) } : i === 2 ? { ofset: 999_999 } : {}));
    const r = await metinleriOku(ab, soguklar.map((soguk, i) => ({ kunye: canliEsi(soguk, String(i)), soguk })), 40, 20_000);
    expect(r.map((a) => a.metin)).toEqual([metin(0), null, null, metin(3)]);
    expect(gunlukler.join("\n")).not.toMatch(/Sentetik|onanma/);
  });

  test("sure_dolarsa_okunanlar_doner", async () => {
    const soguklar = await sogukKur([metin(0), metin(1)]);
    const kova = { get: (anahtar: string, secenek: R2GetOptions) => (secenek.range as { offset: number }).offset === 0 ? R2.get(anahtar, secenek) : new Promise(() => undefined), head: (a: string) => R2.head(a) };
    const once = Date.now();
    const adaylar = soguklar.map((soguk, i) => ({ kunye: canliEsi(soguk, String(i)), soguk }));
    const r = await metinleriOku({ ...ab, env: envKur({ ARSIV_PAKET: kova }) }, adaylar, 40, 700);
    expect(r.map((a) => a.metin)).toEqual([metin(0), null]);
    expect(Date.now() - once).toBeLessThan(5_000);
    expect((await metinleriOku(ab, adaylar, 40, 0)).map((a) => a.metin)).toEqual([null, null]); // süre yoksa okuma başlamaz
  });

  test("sure_dolunca_okuma_durur_gec_gelen_metin_atilir", async () => {
    const soguklar = await sogukKur(Array.from({ length: 12 }, (_, i) => metin(i)));
    let ac!: () => void;
    const kapi = new Promise<void>((coz) => (ac = coz));
    let okuma = 0;
    const kova = { get: async (anahtar: string, secenek: R2GetOptions) => (okuma++, await kapi, R2.get(anahtar, secenek)), head: (a: string) => R2.head(a) };
    const r = await metinleriOku({ ...ab, env: envKur({ ARSIV_PAKET: kova }) }, soguklar.map((soguk, i) => ({ kunye: canliEsi(soguk, String(i)), soguk })), 40, 400);
    expect(r.map((a) => a.metin)).toEqual(Array(12).fill(null));
    expect(okuma).toBe(6);
    ac();
    await bekle(400);
    expect(okuma).toBe(6); // yeni okuma başlamaz
    expect(r.map((a) => a.metin)).toEqual(Array(12).fill(null)); // dönülmüş dizi değişmez
  });

  test("soguktan_gelen_arama_sayfasi_canlidan_gelen_belge_linki_tasir", async () => {
    const soguklar = await sogukKur([metin(0), metin(1)]);
    const r = await metinleriOku(ab, [{ kunye: korpusKunyesi(soguklar[0]!), soguk: soguklar[0]! }, { kunye: canliEsi(soguklar[1]!, "b"), soguk: soguklar[1]! }], 40, 20_000);
    expect(r.map((a) => [a.kol, a.kunye.resmi_link_turu, a.kunye.resmi_link])).toEqual([
      ["soguk", "arama_sayfasi", "https://mevzuat.adalet.gov.tr/ictihat"],
      ["soguk", "belge", "https://mevzuat.adalet.gov.tr/ictihat/b"],
    ]);
    // Metin arşivden okunduysa arşiv kimliği de künyededir: `karar_getir` onunla canlı istek harcamaz.
    expect(r.map((a) => a.kunye.es_kimlikler)).toEqual([[], [`korpus:${soguklar[1]!.corpus_id}`]]);
  });
});

describe("listeAdaylari", () => {
  const M = { kanun_no: "6098", madde: "352" };
  const N = { kanun_no: "6098", madde: "353" };
  type Kayit = { tur?: SonucTuru; tarih?: string; daire?: string; maddeler?: string[]; kunye?: Partial<SogukKunye>; kunyesiz?: boolean };
  /** Sırası `i` olan karar: künyesi soğukta, kaydı sayımda. */
  async function kur(l: readonly Kayit[]): Promise<SogukKunye[]> {
    const kunyeler = l.map((k, i) => sogukKunye(i, { karar_tarihi: k.tarih ?? "2020-03-15", daire: k.daire ?? "3. Hukuk Dairesi", ...k.kunye }));
    await sogukYaz(...kunyeler.filter((_, i) => l[i]!.kunyesiz !== true));
    const kayit = (k: Kayit, i: number): KararKaydi => ({
      tur: k.tur ?? "onama", tarih: k.tarih ?? "2020-03-15", mahkeme: kunyeler[i]!.source as KararKaydi["mahkeme"], daire: arsivDaireAnahtari(kunyeler[i]!.daire), karsi_oy: false, maddeler: k.maddeler ?? ["6098/352"], usul: ["6100/353"], degistiren: [], suc: [],
      eski_kanun_olabilir: [], karsi_oy_maddeler: [], acilmayan_aralik: 0, eski_kanun_atildi: 0, kabul_yili_denetlenmedi: 0, baglanamayan_madde: 0, yeri_bulunamayan: 0, atif_kesildi: false,
    });
    await surumYaz(ab, { surum: "2027-01", sayilan: BUTUN_KAYNAKLAR, kararlar: l.map((k, i) => [kunyeler[i]!.corpus_id, kayit(k, i)]) });
    return kunyeler;
  }
  beforeEach(sayimOnbelleginiBosalt);
  afterEach(async () => {
    for (const o of (await R2.list({ prefix: "sayim/" })).objects) await R2.delete(o.key);
  });
  const OKUNDU = { okunamadi: false, sonucsuz: false };
  const siralari = (r: { kunyeler: { soguk: SogukKunye }[] }): number[] => r.kunyeler.map((x) => Number(x.soguk.corpus_id.split(":")[1]) - 7000);
  const BUTCE = 20_000;

  test("maddeler_ve_turler_sirayla_karisir", async () => {
    await kur([
      ...Array.from({ length: 6 }, (_, i) => ({ tarih: `2020-05-0${9 - i}` })), // 0–5: onama
      { tur: "bozma", tarih: "2015-01-01" }, // 6
      { tur: "bozma", tarih: "2014-01-01" }, // 7
      { tarih: "2010-01-01", daire: "Hukuk Genel Kurulu" }, // 8
      { tur: "ret", tarih: "2009-01-01", maddeler: ["6098/353"] }, // 9
      { tur: "bozma", tarih: "2008-01-01", maddeler: ["6098/353", "6098/352"] }, // 10
    ]);
    const r = await listeAdaylari(ab, [M, N], {}, BUTCE);
    // Önce kurul kararı, sonra her türün en yenisi; ikinci turda ikinciler. Altıncı onama payın dışındadır; iki maddenin de seçtiği karar bir kezdir.
    expect(siralari(r)).toEqual([8, 0, 6, 10, 9, 1, 7, 2, 3, 4]);
    expect(r).toMatchObject({ toplam: 12, bakilan: 12, eksik: [], disarida: [], durum: "var", basarisiz: null });
    // Hangi maddeden kaç aday geldiği ayrı yazar; ikisinin de seçtiği karar ikisinde de sayılır.
    expect(r.maddeler).toEqual([{ ...M, ...OKUNDU, toplam: 10, aday: 9 }, { ...N, ...OKUNDU, toplam: 2, aday: 2 }]);
    expect(r.kunyeler[0]!.kunye).toMatchObject({ kimlik: "korpus:yargitay:7008", kaynak: "korpus", kaynak_kolu: "arsiv_soguk", tamlik: "tam", daire: "Hukuk Genel Kurulu" });
  });

  test("otuzda_kesilir_her_turden_en_az_bir_karar_kalir", async () => {
    const turler = SONUC_TURLERI.filter((t) => t !== "okunamadi");
    await kur(Array.from({ length: turler.length * 6 }, (_, i) => ({ tur: turler[i % turler.length]!, tarih: `20${10 + Math.floor(i / turler.length)}-01-01` })));
    const r = await listeAdaylari(ab, [M], {}, BUTCE);
    expect(r.kunyeler).toHaveLength(LISTE_ADAY_AZAMI);
    expect(new Set(siralari(r).map((i) => i % turler.length)).size).toBe(turler.length);
    expect(r).toMatchObject({ toplam: 84, bakilan: 84, disarida: [] });
  });

  test("sinirin_disinda_kalan_turler_doner", async () => {
    // Üç maddenin her birinde on dört türden birer karar: ilk on tür sınırı doldurur.
    const turler = SONUC_TURLERI.filter((t) => t !== "okunamadi");
    const maddeler = ["352", "353", "354"].map((madde) => ({ kanun_no: "6098", madde }));
    await kur(maddeler.flatMap(({ madde }) => turler.map((tur) => ({ tur, maddeler: [`6098/${madde}`] }))));
    const r = await listeAdaylari(ab, maddeler, {}, BUTCE);
    expect(r).toMatchObject({ toplam: 42, bakilan: 42, eksik: [], disarida: turler.slice(10) });
    expect(r.maddeler.map((m) => m.aday)).toEqual([10, 10, 10]);
  });

  test("sonucu_okunamayan_kararlar_listelenmez_ve_nedeni_doner", async () => {
    await kur([{ tur: "okunamadi" }, { tur: "okunamadi" }, { tur: "okunamadi", maddeler: ["6098/353"] }, { maddeler: ["6098/353"] }]);
    const r = await listeAdaylari(ab, [M, N], {}, BUTCE);
    expect(siralari(r)).toEqual([3]);
    expect(r.maddeler).toEqual([{ ...M, okunamadi: false, sonucsuz: true, toplam: 2, aday: 0 }, { ...N, ...OKUNDU, toplam: 2, aday: 1 }]);
  });

  test("kunyesi_olmayan_ve_acilamayan_karar_yer_tutmaz", async () => {
    await kur([{ kunyesiz: true, tur: "bozma", tarih: "2021-01-01" }, { kunye: { corpus_id: "yargitay:a b" }, tarih: "2020-12-01" }, ...Array.from({ length: 3 }, () => ({}))]);
    const r = await listeAdaylari(ab, [M], {}, BUTCE);
    expect(siralari(r).sort()).toEqual([2, 3, 4]); // `karar_getir` ile açılamayacak kimlik listelenmez
    expect(r).toMatchObject({ toplam: 5, maddeler: [{ toplam: 5, aday: 3 }], disarida: [] }); // künyesi olmayan bozma sınıra takılmış değildir
  });

  test("suzgec_dagilimin_sectigi_kararlari_secer", async () => {
    await kur([
      {}, { tarih: "2021-01-01", daire: "12. Hukuk Dairesi" }, { kunye: { corpus_id: "danistay:7002", source: "danistay" }, daire: "6. Daire" }, { kunye: { corpus_id: "danistay:7003", source: "danistay" }, daire: "6. Daire Başkanlığı", tarih: "2022-01-01" },
    ]);
    const bilgi = (await sayimBilgisi(ab))!;
    for (const [s, sira] of [[{ daire: "Danıştay" }, [2, 3]], [{ daire: "Yargıtay" }, [0, 1]], [{ daire: "danıştay 6. daire" }, [2, 3]], [{ yil_bas: 2021 }, [1, 3]], [{ daire: "12. HD", yil_bit: 2020 }, []]] as const satisfies readonly [SayimSuzgeci, readonly number[]][]) {
      const r = await listeAdaylari(ab, [M], s, BUTCE);
      expect(siralari(r).sort(), JSON.stringify(s)).toEqual(sira);
      expect(r.toplam, JSON.stringify(s)).toBe(sira.length);
      if (!("daire" in s)) expect((await maddeDagilimi(ab, bilgi, M, s)).payda).toBe(r.toplam);
    }
  });

  test("sayim_yoksa_ve_usul_maddesinde_bos", async () => {
    const BOS = { kunyeler: [], maddeler: [], toplam: 0, bakilan: 0, eksik: [], disarida: [], basarisiz: null, sayilmayan: null };
    expect(await listeAdaylari(ab, [M], {}, BUTCE)).toEqual({ ...BOS, durum: "sayim_yok" });
    await kur([{}]);
    sayimOnbelleginiBosalt();
    expect(await listeAdaylari(ab, [{ kanun_no: "6100", madde: "353" }, { kanun_no: "02004", madde: "363" }], {}, BUTCE)).toEqual({ ...BOS, durum: "usul_maddesi" });
    expect(await listeAdaylari(ab, [{ kanun_no: "6100", madde: "353" }, M], {}, BUTCE)).toMatchObject({ toplam: 1, maddeler: [{ ...M, toplam: 1, aday: 1 }] });
    expect(await listeAdaylari(ab, [{ kanun_no: "6098", madde: "1" }], {}, BUTCE)).toEqual({ ...BOS, maddeler: [{ kanun_no: "6098", madde: "1", ...OKUNDU, toplam: 0, aday: 0 }], durum: "var" });
  });

  test("hata_kota_ve_sure_degere_cevrilir", async () => {
    await kur([{}, { maddeler: ["6098/353"] }]);
    const r2 = (get: (a: string, o?: R2GetOptions) => unknown) => ({ ...ab, env: envKur({ ARSIV_PAKET: { get, head: (a: string) => R2.head(a) } }) });
    expect(await listeAdaylari({ ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /corpus_id = j\.value/).db }) }, [M], {}, BUTCE)).toMatchObject({ kunyeler: [], maddeler: [{ ...M, okunamadi: true, sonucsuz: false, toplam: 0, aday: 0 }], basarisiz: "baglanti_kesildi", durum: "var" });
    sayimOnbelleginiBosalt();
    expect(await listeAdaylari(r2(() => Promise.reject(new Error("sahte 6098/352"))), [M], {}, BUTCE)).toMatchObject({ kunyeler: [], basarisiz: "baglanti_kesildi" });
    // Günlükte yalnız okunamayan madde sayısı ve sayımın kendi hatasının adı vardır.
    const satirlar = (): unknown[] => gunlukler.map((g) => JSON.parse(g) as { olay: string }).filter((x) => x.olay === "karsi_tez_liste_okunamadi");
    const SATIR = { zaman: expect.any(String), olay: "karsi_tez_liste_okunamadi", adet: 1 };
    expect(satirlar()).toEqual([SATIR, SATIR]);
    await listeAdaylari(r2(() => new Response("{bozuk 6098/352")), [M], {}, BUTCE);
    expect(satirlar()).toEqual([SATIR, SATIR, { ...SATIR, neden: "sayim_bozuk" }]);
    const bas = Date.now();
    expect(await listeAdaylari(r2(() => new Promise(() => undefined)), [M], {}, 300)).toMatchObject({ kunyeler: [], maddeler: [{ ...M, okunamadi: true }], toplam: 0, basarisiz: "zaman_asimi" });
    expect(Date.now() - bas).toBeLessThan(3_000);
    // Bir maddenin listesi okunamadı: öbürününki gelir, eksik söylenir.
    expect(kovaNo("6098/352")).not.toBe(kovaNo("6098/353"));
    const biri = r2((a, o) => (a.includes(kovaAdi(kovaNo("6098/353"), "json.gz")) ? Promise.reject(new Error("sahte")) : R2.get(a, o as R2GetOptions)));
    const kismi = await listeAdaylari(biri, [M, N], {}, BUTCE);
    expect([siralari(kismi), kismi.toplam, kismi.basarisiz]).toEqual([[0], 1, "baglanti_kesildi"]);
    expect(kismi.maddeler).toEqual([{ ...M, ...OKUNDU, toplam: 1, aday: 1 }, { ...N, okunamadi: true, sonucsuz: false, toplam: 0, aday: 0 }]);
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    expect(await listeAdaylari(ab, [M], {}, BUTCE)).toMatchObject({ kunyeler: [], basarisiz: "okuma_kotasi" });
    expect(gunlukler.join("\n")).not.toMatch(/6098|352|korpus|yargitay/);
  });

  test("okuma_suresi_dolarsa_eksik_turler_doner", async () => {
    // Liste okumaları başlamadan süre dolar: sayılar dağılımdan bilinir, hiçbir türün en yenisine bakılamamıştır.
    await kur([{}, { tur: "bozma" }, { tur: "ret", maddeler: ["6098/353"] }]);
    let an = SAAT.getTime();
    const yavas = { ...ab, saat: () => new Date((an += 5_000)) };
    expect(await listeAdaylari(yavas, [M, N], {}, 4_000)).toMatchObject({ kunyeler: [], maddeler: [{ ...M, ...OKUNDU, toplam: 2, aday: 0 }, { ...N, ...OKUNDU, toplam: 1, aday: 0 }], toplam: 3, bakilan: 0, eksik: ["onama", "bozma", "ret"], basarisiz: null });
  });
});

test("gunlukte_konu_ve_metin_yok", async () => {
  await yazBelge(ab, karar(), "Gizlenecek tahliye gerekçesi.");
  const [soguk] = await sogukKur(["Gizlenecek tahliye gerekçesi, soğuk."]);
  const r = await sicakAdaylar(ab, istek({ konu: "tahliye gerekçesi" }), 7_000);
  await metinleriOku(ab, [...r.kunyeler.map((kunye) => ({ kunye })), { kunye: canliEsi(soguk!, "a"), soguk: soguk! }], 40, 20_000);
  expect(gunlukler.join("\n")).not.toMatch(/tahliye|gerekçe|gizlenecek/i);
});
