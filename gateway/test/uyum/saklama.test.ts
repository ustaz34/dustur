// Saklama yanıtı (uyum ikinci tur tasarımı §4): `src/uyum/saklama.ts` ve sözlüğü `kurallar/saklama/kayitlar.yaml`. Düz Node, ağ yok.
//
// Beklenen listeler `contract/fixtures/saklama-beklenenleri.json`dadır: kodu görmeyen bir ajan tasarımdan ve kural metinlerinden yazdı. Kod dosyaya uydurulur; ayrışırsa ne dosya ne kural
// burada düzeltilir, kararı denetleyici verir. Derleyicinin retleri `kurallar-derleyici.test.ts`te, `uyum.ts` bağlantısı `ikinci-tur-sozlesme.test.ts`tedir.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { kuralDogrulayicilari, saklamaDogrulayicisi } from "../../scripts/kurallar-ajv.mjs";
import { gomuluUyumKaynagi, KUNYE_BAYT_AZAMI, semaTaraZarfi, uyumKontrolZarfi, SAKLAMA_YANIT_BAYT_HEDEFI, YANIT_BAYT_HEDEFI } from "../../src/araclar/uyum";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import { UyumSaklama, type SaklamaKaydi, type UyumSonucu } from "../../src/tipler";
import { ayristir, uret } from "../../src/tr-uri";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { uyumDegerlendir } from "../../src/uyum/motor";
import { katalogSaklamaSozlugu, SaklamaSozlugu, saklamaYaniti } from "../../src/uyum/saklama";
import { tetikDegerlendir } from "../../src/uyum/tetik";
import { PROFIL_ALANLARI, ProjeProfili, type Katalog, type Kural } from "../../src/uyum/tipler";
import aktifJson from "../manifestler/aktif.json";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";
import { DEPO_KOKU, incelemeNotuUzun } from "./yardimci";

type Json = any;

const okuJson = (...yol: string[]): Json => JSON.parse(readFileSync(join(DEPO_KOKU, "contract", ...yol), "utf-8"));
const BEKLENENLER = okuJson("fixtures", "saklama-beklenenleri.json");
const PROFILLER = new Map<string, ProjeProfili>(okuJson("fixtures", "uyum-profilleri.json").profiller.map((p: Json) => [p.kimlik, ProjeProfili.parse(p.profil)]));
const BILINMEYEN = ProjeProfili.parse(Object.fromEntries(PROFIL_ALANLARI.map((a) => [a, "bilinmiyor"])));
const { katalog: KATALOG } = gomuluUyumKaynagi();
const SOZLUK = SaklamaSozlugu.parse(katalogSaklamaSozlugu(kurallarJson));
/** Saklama bölümünün tavanı: gerçek profiller ve bütün alanları bilinmeyen profil. */
const BOLUM_BAYT_AZAMI = 8192;
const BILINMEYEN_BOLUM_BAYT_AZAMI = 10_240;

/** Gerçek katalog ve sözlükle saklama yanıtı; biçimi sözleşmeye (zod) uyar. */
const gercek = (profil: ProjeProfili) => {
  const y = saklamaYaniti({ katalog: KATALOG, sozluk: SOZLUK, profil });
  return { ...y, saklama: UyumSaklama.parse(y.saklama) };
};
const kayit = (s: UyumSaklama, ad: string): SaklamaKaydi | undefined => s.kayitlar.find((k) => k.kayit === ad);

/** Beklenen dosyanın taşımadığı alanlar çıkarılır (`okuma_kilavuzu.yazilmayan_alanlar`). */
const sade = (s: UyumSaklama): Json => ({
  kayitlar: s.kayitlar.map(({ ad: _ad, aciklama: _aciklama, sureler, ...k }) => ({ ...k, sureler: sureler.map(({ dayanak_tr_uri: _d, ...x }) => x) })),
  donmeyen: s.donmeyen.map((d) => d.kayit),
});

// --- uydurma kurallar ------------------------------------------------------------------------------------------------

const DAYANAK_A = ["tr://kanun/99999/a"];
type Prm = { ad: string; deger: number; birim: string; olcum_baslangici: string | null };
const kuralKur = (kimlik: string, tetik: Json, parametreler: Prm[], ek: Json = {}): Kural => ({ ...KATALOG.kurallar[0]!, kimlik, durum: "ajan_incelemeli", tetik, parametreler, istisnalar: [], dayanaklar: [{ ...KATALOG.kurallar[0]!.dayanaklar[0]!, tr_uri: `tr://kanun/99999/${kimlik.split(".")[1]}` }], ...ek });
const sahte = (kurallar: Kural[], satir: Json, profil: Json) => {
  const katalog: Katalog = { katalog_surumu: "0".repeat(12), kurallar };
  const y = saklamaYaniti({ katalog, sozluk: SaklamaSozlugu.parse({ kayitlar: [{ kayit: "ornek_kaydi", ad: "Örnek kayıt", ...satir }], kuralsiz: [] }), profil: ProjeProfili.parse(profil) });
  return { ...y, saklama: UyumSaklama.parse(y.saklama) };
};
/** Dosyadaki çakışma örneğini koşar. */
const cakisma = (c: Json) => sahte(c.girdi.kurallar.map((k: Json) => kuralKur(k.kimlik, k.tetik, k.parametreler, { dayanaklar: k.dayanak_tr_uri.map((tr_uri: string) => ({ ...KATALOG.kurallar[0]!.dayanaklar[0]!, tr_uri })) })), c.girdi.satir, c.girdi.profil);
const ornek = (onek: string) => cakisma(BEKLENENLER.cakismalar.find((c: Json) => c.kimlik.startsWith(onek))).saklama.kayitlar[0]!;

/** Hepsi dönen, birer «en az» / «en çok» süreli kurallar: [rol, değer, birim, başlangıç]. */
const sureli = (...sureler: [string, number, string, string | null][]) =>
  sahte(
    sureler.map(([, deger, birim, olcum_baslangici], i) => kuralKur(`ornek.k${i}`, { her_zaman: true }, [{ ad: "sure", deger, birim, olcum_baslangici }])),
    { kurallar: sureler.map(([rol], i) => ({ kimlik: `ornek.k${i}`, parametreler: [{ ad: "sure", rol, dayanaklar: [`tr://kanun/99999/k${i}`] }], adresler: [] })) },
    {},
  );

describe("beklenen listeler", () => {
  test("yirmi_profil_beklenen_listeyi_verir: dosyada yirmisi de var", () => {
    expect(BEKLENENLER.profiller.map((p: Json) => p.profil)).toEqual([...PROFILLER.keys()]);
    expect(PROFILLER.size).toBe(20);
  });

  test.each<[string, Json]>(BEKLENENLER.profiller.map((p: Json) => [p.profil, p]))("yirmi_profil_beklenen_listeyi_verir: %s", (kimlik, { kayitlar, donmeyen }) => {
    expect(sade(gercek(PROFILLER.get(kimlik)!).saklama)).toEqual({ kayitlar, donmeyen });
  });

  test.each<[string, Json]>(BEKLENENLER.cakismalar.map((c: Json) => [c.kimlik, c]))("cakisma_ornekleri: %s", (_kimlik, c) => {
    const y = cakisma(c);
    expect(sade(y.saklama)).toEqual(c.beklenen);
    expect(y.insanIncelemesi).toBe(c.beklenen.kayitlar.some((k: Json) => k.durum === "sure_celiskisi"));
  });

  test("dosya_bos_degil: en az on çakışma örneği vardır, hepsi tek satırlıktır", () => {
    expect(BEKLENENLER.cakismalar.length).toBeGreaterThanOrEqual(10);
  });
});

describe("süre ve başlangıç", () => {
  const YIL = (deger: number) => ({ deger, birim: "yil" });

  test("eticaret_kaydi_en_az_on_yil: kaynağı kuralın dayanağıdır", () => {
    const k = kayit(gercek({ ...PROFILLER.get("p01-yerel-magaza-tr")!, isletme_turu: "esnaf_serbest_meslek" }).saklama, "eticaret_islem_kaydi")!; // tacirde 6102 m.82 de işler
    expect(k).toMatchObject({ durum: "tek_sure", en_az: YIL(10), en_cok: null });
    expect(k.sureler).toEqual([expect.objectContaining({ baslangic: "is_veya_islemin_gerceklestigi_tarih", dayanak_tr_uri: ["tr://kanun/6563/m11/f3"], bekliyor: false })]);
  });

  test("sure_yalniz_kendi_dayanagini_tasir: tanım ve ceza maddesi sürenin kaynağı değildir; birden çoksa hepsi yazılır", () => {
    const dayanaklar = (profil: ProjeProfili, ad: string) => kayit(gercek(profil).saklama, ad)!.sureler.map((s) => s.dayanak_tr_uri);
    expect(dayanaklar({ internet_hizmet_rolleri: ["yer_saglayici"] }, "yer_saglayici_trafik_bilgisi")).toEqual([["tr://kanun/5651/m5/f3"], ["tr://kanun/5651/m5/f3"]]);
    expect(dayanaklar(PROFILLER.get("p18-odeme-ve-e-para-kurulusu")!, "odeme_kaydi")).toEqual([["tr://kanun/6493/m23/f1"]]);
    const iki = ["tr://kanun/99999/m82/f5", "tr://kanun/99999/m82/f6"];
    const kural = kuralKur("ornek.a", { her_zaman: true }, [{ ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" }], { istisnalar: [{ ozet: "TEST", dayanak: { ...KATALOG.kurallar[0]!.dayanaklar[0]!, tr_uri: "tr://kanun/99999/m83" } }] });
    const k = sahte([kural], { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: iki }], adresler: ["tr://kanun/99999/m83"] }] }, {}).saklama.kayitlar[0]!;
    expect(k.sureler[0]!.dayanak_tr_uri).toEqual(iki);
    expect(k.adresler).toEqual(["tr://kanun/99999/m83"]); // istisna adrese yazılır, dayanağa karışmaz; adres yinelenmez
  });

  test("yer_saglayici_bir_iki_yil_araligi", () => {
    const k = kayit(gercek({ internet_hizmet_rolleri: ["yer_saglayici"] }).saklama, "yer_saglayici_trafik_bilgisi")!;
    expect(k).toMatchObject({ durum: "aralik", en_az: YIL(1), en_cok: YIL(2) });
    expect(k.aciklama).toContain("başladığı kuralda yazmıyor");
  });

  test("erisim_saglayicida_aralik_verilmez: altı ay ile iki yıl yönetmeliğin sınırlarıdır; uyulacak süre metinden ve adresten okunur", () => {
    const k = kayit(gercek({ internet_hizmet_rolleri: ["erisim_saglayici"] }).saklama, "erisim_saglayici_trafik_bilgisi")!;
    expect(k).toMatchObject({ durum: "metinde", en_az: null, en_cok: null, sureler: [], adresler: ["tr://yonetmelik/11679/m15"] }); // Kanundaki altı ay adres olarak da gösterilmez
    expect(k.aciklama).toMatch(/metninde.*o süre dolmadan silmeyin/);
  });

  test("ayni_baslangicta_uzunu_ve_ikisi_listelenir: sırası ne olursa olsun; «en çok»un kısası", () => {
    for (const s of [sureli(["en_az", 5, "yil", "t"], ["en_az", 120, "ay", "t"]), sureli(["en_az", 120, "ay", "t"], ["en_az", 5, "yil", "t"])]) {
      expect(s.saklama.kayitlar[0]).toMatchObject({ durum: "tek_sure", en_az: { deger: 120, birim: "ay" }, en_cok: null });
      expect(s.saklama.kayitlar[0]!.sureler).toHaveLength(2);
    }
    expect(sureli(["en_cok", 3, "yil", "t"], ["en_cok", 30, "ay", "t"]).saklama.kayitlar[0]).toMatchObject({ durum: "tek_sure", en_az: null, en_cok: { deger: 30, birim: "ay" } });
    expect(sureli(["en_az", 90, "gun", "t"], ["en_az", 120, "gun", "t"]).saklama.kayitlar[0]).toMatchObject({ durum: "tek_sure", en_az: { deger: 120, birim: "gun" } });
  });

  test("baslangic_farkliysa_tek_sure_verilmez: 5 yıl ve 10 yıl", () => {
    const y = sureli(["en_az", 5, "yil", "izleyen_yilin_basi"], ["en_az", 10, "yil", "islem_tarihi"]);
    const k = y.saklama.kayitlar[0]!;
    expect(k).toMatchObject({ durum: "birden_cok_baslangic", en_az: null, en_cok: null });
    expect(k.sureler).toHaveLength(2);
    expect(k.aciklama).toContain("hepsi dolmadan silmeyin");
    expect(y.insanIncelemesi).toBe(false);
  });

  test("baslangic_bilinmiyorsa_tek_sure_verilmez: iki null eşit sayılmaz, biri null da olsa aynı", () => {
    for (const b of [null, "islem_tarihi"]) expect(sureli(["en_az", 5, "yil", null], ["en_az", 10, "yil", b]).saklama.kayitlar[0]).toMatchObject({ durum: "birden_cok_baslangic", en_az: null });
    // tek süre başlangıcı bilinmese de tektir; yazmadığı söylenir
    const tek = sureli(["en_az", 10, "yil", null]).saklama.kayitlar[0]!;
    expect(tek).toMatchObject({ durum: "tek_sure", en_az: YIL(10) });
    expect(tek.aciklama).toContain("başladığı kuralda yazmıyor");
  });

  test("ayni_kuralin_iki_en_azi_null_baslangicla_esit_sayilmaz: istisna yalnız «en az» ile «en çok» arasındadır", () => {
    const prm = (ad: string, deger: number): Prm => ({ ad, deger, birim: "yil", olcum_baslangici: null });
    const satir = (rol: string) => ({ kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "x", rol: "en_az", dayanaklar: DAYANAK_A }, { ad: "y", rol, dayanaklar: DAYANAK_A }], adresler: [] }] });
    const kural = kuralKur("ornek.a", { her_zaman: true }, [prm("x", 1), prm("y", 2)]);
    expect(sahte([kural], satir("en_az"), {}).saklama.kayitlar[0]!.durum).toBe("birden_cok_baslangic");
    expect(sahte([kural], satir("en_cok"), {}).saklama.kayitlar[0]!.durum).toBe("aralik");
  });

  test("en_az_en_coktan_uzunsa_insan_incelemesi: başlangıçları farklı olsa da sayı verilmez, «hepsi dolmadan» denmez", () => {
    for (const b of ["t", "u", null]) {
      const y = sureli(["en_az", 2, "yil", "t"], ["en_cok", 18, "ay", b]);
      expect(y.insanIncelemesi, String(b)).toBe(true);
      expect(y.saklama.kayitlar[0], String(b)).toMatchObject({ durum: "sure_celiskisi", en_az: null, en_cok: null });
      expect(y.saklama.kayitlar[0]!.aciklama, String(b)).not.toContain("hepsi dolmadan");
    }
    expect(sureli(["en_az", 1, "yil", "t"], ["en_cok", 12, "ay", "t"]).saklama.kayitlar[0]!.durum).toBe("aralik"); // eşitse çelişki yok
    // uzun olan ilk «en az» olmayabilir; karşılaştırılamayan birim çelişki değildir
    expect(sureli(["en_az", 1, "yil", "t"], ["en_az", 5, "yil", "t"], ["en_cok", 2, "yil", "t"]).saklama.kayitlar[0]!.durum).toBe("sure_celiskisi");
    expect(sureli(["en_az", 2, "yil", "t"], ["en_cok", 30, "gun", "t"])).toMatchObject({ insanIncelemesi: false, saklama: { kayitlar: [{ durum: "birden_cok_baslangic" }] } });
  });

  test("komsu_olmayan_sureler_de_karsilastirilir: her çift aynı başlangıçta olmalıdır", () => {
    // k0'ın iki sınırı kendi içinde karşılaştırılır; k1 ikisinden de ayrı bir andan başlar
    const prm = (ad: string, deger: number, b: string | null): Prm => ({ ad, deger, birim: "yil", olcum_baslangici: b });
    const kurallar = [kuralKur("ornek.a", { her_zaman: true }, [prm("alt", 1, null), prm("ust", 9, null), prm("alt_iki", 2, null)])];
    const satir = { kurallar: [{ kimlik: "ornek.a", parametreler: [["alt", "en_az"], ["ust", "en_cok"], ["alt_iki", "en_az"]].map(([ad, rol]) => ({ ad, rol, dayanaklar: DAYANAK_A })), adresler: [] }] };
    expect(sahte(kurallar, satir, {}).saklama.kayitlar[0]!.durum).toBe("birden_cok_baslangic"); // komşular uyar, birinci ile üçüncü uymaz
  });

  test("celiski_hangi_satirda_olursa_olsun_ipucuna_yazilir: sonraki çelişkisiz satır onu silmez", () => {
    const prm = (deger: number): Prm => ({ ad: "sure", deger, birim: "yil", olcum_baslangici: "t" });
    const katalog: Katalog = { katalog_surumu: "0".repeat(12), kurallar: [kuralKur("ornek.uzun", { her_zaman: true }, [prm(5)]), kuralKur("ornek.kisa", { her_zaman: true }, [prm(2)])] };
    const bag = (kimlik: string, rol: string) => ({ kimlik, parametreler: [{ ad: "sure", rol, dayanaklar: DAYANAK_A }], adresler: [] });
    const celisen = { kayit: "celisen", ad: "Çelişen", kurallar: [bag("ornek.uzun", "en_az"), bag("ornek.kisa", "en_cok")] };
    const duz = { kayit: "duz", ad: "Düz", kurallar: [bag("ornek.uzun", "en_az")] };
    const sor = (kayitlar: Json[]) => {
      const y = saklamaYaniti({ katalog, sozluk: { kayitlar, kuralsiz: [] }, profil: {} });
      return [y.insanIncelemesi, ...y.saklama!.kayitlar.map((k) => k.durum)];
    };
    expect(sor([celisen, duz])).toEqual([true, "sure_celiskisi", "tek_sure"]);
    expect(sor([duz, celisen])).toEqual([true, "tek_sure", "sure_celiskisi"]);
    expect(sor([duz])).toEqual([false, "tek_sure"]);
  });

  test("celiski_ipucuna_ulasir: gerçek yanıtta require_human_review", async () => {
    const kaynak = { ...gomuluUyumKaynagi(), saklama: SaklamaSozlugu.parse({ kayitlar: [{ kayit: "ornek_kaydi", ad: "Örnek kayıt", kurallar: [{ kimlik: "internet.yer_saglayici.trafik_bilgisi_saklama", parametreler: [{ ad: "saklama_suresi_ust_siniri", rol: "en_az", dayanaklar: ["tr://kanun/5651/m5/f3"] }, { ad: "saklama_suresi_alt_siniri", rol: "en_cok", dayanaklar: ["tr://kanun/5651/m5/f3"] }], adresler: [] }] }], kuralsiz: [] }) };
    const z = await uyumKontrolZarfi(baglam(), { profil: { internet_hizmet_rolleri: ["yer_saglayici"] }, sorular: ["ne_kadar_saklanir"] }, kaynak);
    expect((z.sonuclar[0] as UyumSonucu).saklama!.kayitlar[0]!.durum).toBe("sure_celiskisi");
    expect(z.agent_action_hint).toBe("require_human_review");
  });
});

// Silme talimatı veren cümleler: her durumun bütün açıklaması. Beklenenler dosyası `aciklama`yı taşımaz, tek bekçisi burasıdır.
describe("açıklama cümleleri", () => {
  const YAZMIYOR = "Sürenin hangi andan başladığı kuralda yazmıyor.";
  type Sure = [rol: string, deger: number, baslangic: string | null, tetik?: Json];
  /** `tetik` verilmezse kural döner; `{ aracilik_hizmeti: true }` koşulludur (alan bilinmiyor). */
  const yaz = (sureler: Sure[], ek: Json = {}, sayisiz: string[] = []) => {
    const kimlik = (i: number) => `ornek.k${i}`;
    const y = sahte(
      [...sureler.map(([, deger, olcum_baslangici, tetik], i) => kuralKur(kimlik(i), tetik ?? { her_zaman: true }, [{ ad: "sure", deger, birim: "yil", olcum_baslangici }])), ...sayisiz.map((k) => kuralKur(k, { her_zaman: true }, []))],
      { kurallar: [...sureler.map(([rol], i) => ({ kimlik: kimlik(i), parametreler: [{ ad: "sure", rol, dayanaklar: [`tr://kanun/99999/k${i}`] }], adresler: [] })), ...sayisiz.map((k) => ({ kimlik: k, parametreler: [], adresler: ["tr://kanun/99999/m9"] }))], ...ek },
      { aracilik_hizmeti: "bilinmiyor", elektronik_ticaret: false },
    );
    return [y.saklama.kayitlar[0]!.durum, y.saklama.kayitlar[0]!.aciklama, y.insanIncelemesi];
  };
  const BEKLIYOR = { aracilik_hizmeti: true };
  const DONMEZ = { elektronik_ticaret: true };

  test.each<[string, Sure[], string, string, boolean?]>([
    ["tek «en az»", [["en_az", 5, "t"]], "tek_sure", "En az süre dolmadan silmeyin."],
    ["tek «en az», başlangıcı yazmıyor", [["en_az", 5, null]], "tek_sure", `En az süre dolmadan silmeyin. ${YAZMIYOR}`],
    ["tek «en çok»", [["en_cok", 2, "t"]], "tek_sure", "En çok süreyi aşmayın."],
    ["aralık", [["en_az", 1, "t"], ["en_cok", 2, "t"]], "aralik", "En az süre dolmadan silmeyin. En çok süreyi aşmayın. Aradaki kesin süre için kuralın metnine bakın."],
    ["başlangıcı farklı iki «en az»", [["en_az", 5, "t"], ["en_az", 10, "u"]], "birden_cok_baslangic", "Tek süre verilmez: başlangıçları ya da birimleri karşılaştırılamıyor. En az sürelerin hepsi dolmadan silmeyin."],
    ["başlangıcı farklı «en az» ve «en çok»", [["en_az", 1, "t"], ["en_cok", 2, "u"]], "birden_cok_baslangic", "Tek süre verilmez: başlangıçları ya da birimleri karşılaştırılamıyor. En az sürelerin hepsi dolmadan silmeyin. En çok süreyi ayrıca hesaplayın."],
    ["başlangıcı farklı iki «en çok»", [["en_cok", 2, "t"], ["en_cok", 3, "u"]], "birden_cok_baslangic", "Tek süre verilmez: başlangıçları ya da birimleri karşılaştırılamıyor. En çok süreyi ayrıca hesaplayın."],
    ["çelişki", [["en_az", 5, "t"], ["en_cok", 2, "t"]], "sure_celiskisi", "En az süre en çok süreden uzun: sayı verilmez, kararı araç vermez. Bir hukukçuya sorun.", true],
    ["koşullu «en az»", [["en_az", 5, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Belli olmadan silmeyin."],
    ["koşullu «en çok»", [["en_cok", 5, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil."],
    ["kesin ve koşullu «en az»", [["en_az", 5, "t"], ["en_az", 10, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0. Belli olmadan silmeyin."],
    ["kesin ve koşullu «en çok», «en az» yok", [["en_cok", 2, "t"], ["en_cok", 3, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0. Kesin olan en çok süreyi aşmayın."],
    ["kesin «en az», koşullu «en çok»", [["en_az", 2, "t"], ["en_cok", 1, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0. Belli olmadan silmeyin."],
    ["koşullu «en az» ve ondan kısa koşullu «en çok»", [["en_az", 5, "t", BEKLIYOR], ["en_cok", 2, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Belli olmadan silmeyin."],
    // kesin üst sınır varken «silmeyin» demek onu aşmayı söylemek olurdu
    ["kesin «en çok», koşullu «en az»", [["en_cok", 1, "t"], ["en_az", 10, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0. Önce şu alanı netleştirin: aracilik_hizmeti; iki süre çelişebilir.", true],
    // kural kesinleşince çelişki doğmayacaksa çelişki söylenmez; üst sınır yine de aşılmaz
    ...([["kısa", 1, "t"], ["eşit", 2, "t"], ["kısa, başlangıcı farklı", 1, "u"]] as const).map(([ad, deger, b]): [string, Sure[], string, string] => [`kesin «en çok», ondan uzun olmayan koşullu «en az» (${ad})`, [["en_cok", 2, "t"], ["en_az", deger, b, BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0. Belli olmadan silmeyin; belli olmasa da kesin olan en çok süreyi aşmayın."]),
    ["kesin aralık, ondan uzun koşullu «en az»", [["en_az", 1, "t"], ["en_cok", 2, "t"], ["en_az", 3, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0, ornek.k1. Önce şu alanı netleştirin: aracilik_hizmeti; iki süre çelişebilir.", true],
    ["kesin aralık, koşullu «en çok»", [["en_az", 1, "t"], ["en_cok", 2, "t"], ["en_cok", 3, "t", BEKLIYOR]], "kosullu", "Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.k0, ornek.k1. Belli olmadan silmeyin; belli olmasa da kesin olan en çok süreyi aşmayın."],
    ["biri dönmüyor", [["en_az", 5, "t"], ["en_az", 10, "t", DONMEZ]], "tek_sure", "En az süre dolmadan silmeyin. Bu profilde dönmeyen kural: ornek.k1; bu, saklama gerekmediği anlamına gelmez."],
  ])("durumun_butun_aciklamasi: %s", (_ad, sureler, durum, aciklama, insan = false) => {
    expect(yaz(sureler)).toEqual([durum, aciklama, insan]);
  });

  test("durumun_butun_aciklamasi: sayı vermeyen kural ve süresi metinde olan, olmayan kayıt", () => {
    expect(yaz([["en_az", 5, "t"]], {}, ["ornek.metin"])).toEqual(["tek_sure", "En az süre dolmadan silmeyin. Sayı vermeyen kural: ornek.metin; metnini de okuyun.", false]);
    expect(yaz([], { suresiz: "metinde", kanun_suresi_de_isler: true }, ["ornek.metin"])).toEqual(["metinde", "Kanundaki ve yönetmelikteki süre ayrıdır (yukumluluk, adresler); ikisi de dolmadan silmeyin.", false]);
    expect(yaz([], { suresiz: "metinde", kanun_suresi_de_isler: false }, ["ornek.metin"])).toEqual(["metinde", "Süre kuralın metninde ve adresteki maddede yazar (yukumluluk, adresler); o süre dolmadan silmeyin.", false]);
    expect(yaz([], { suresiz: "yok" }, ["ornek.metin"])).toEqual(["sure_yok", "Katalogda süresi yok; ne zaman silineceğini kural ve istisnası söyler. Silme istenirse öbür kayıtların süresine de bakın; kararı araç vermez.", false]);
  });

  test("kapsam_yalniz_donen_kuralin_yaninda_yazilir: kesin ya da koşullu, kısa adıyla; dönmeyen kuralın kapsamı yazılmaz", () => {
    const sor = (tetik: Json) =>
      sahte(
        [kuralKur("ornek.a", { her_zaman: true }, [{ ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" }]), kuralKur("ornek.b", tetik, [{ ad: "sure", deger: 10, birim: "yil", olcum_baslangici: "t" }])],
        { kurallar: ["ornek.a", "ornek.b"].map((kimlik) => ({ kimlik, parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: DAYANAK_A }], adresler: [], ...(kimlik === "ornek.b" ? { kapsam: "TEST belgesi" } : {}) })) },
        { aracilik_hizmeti: "bilinmiyor", elektronik_ticaret: false },
      ).saklama.kayitlar[0]!.aciklama;
    const KAPSAM = "b yalnız TEST belgesi içindir.";
    expect(sor({ her_zaman: true })).toBe(`En az süre dolmadan silmeyin. ${KAPSAM}`);
    expect(sor(BEKLIYOR)).toBe(`Koşullu: aracilik_hizmeti belli değil. Kesin olan süre: ornek.a. Belli olmadan silmeyin. ${KAPSAM}`);
    expect(sor(DONMEZ)).toBe("En az süre dolmadan silmeyin. Bu profilde dönmeyen kural: ornek.b; bu, saklama gerekmediği anlamına gelmez.");
  });

  test("aralikta_baslangic_yazmiyorsa_soylenir", () => {
    const prm = (ad: string, deger: number): Prm => ({ ad, deger, birim: "yil", olcum_baslangici: null });
    const k = sahte([kuralKur("ornek.a", { her_zaman: true }, [prm("x", 1), prm("y", 2)])], { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "x", rol: "en_az", dayanaklar: DAYANAK_A }, { ad: "y", rol: "en_cok", dayanaklar: DAYANAK_A }], adresler: [] }] }, {}).saklama.kayitlar[0]!;
    expect(k.aciklama).toBe(`En az süre dolmadan silmeyin. En çok süreyi aşmayın. Aradaki kesin süre için kuralın metnine bakın. ${YAZMIYOR}`);
  });

  test("uyari_metin_yanitta_yoksa_nasil_alinacagini_soyler", () => {
    expect(gercek({}).saklama.uyari).toBe(
      "Süre yalnız bu kayıt türü ve onun gerektirdiği alanlar içindir; bütün kullanıcı verisini saklama izni değildir. donmeyen (bu profilde dönmedi) ve kuralsiz (süre kuralı yok) listesi, saklama gerekmediği anlamına gelmez. " +
        "Metni yanıtta olmayan kuralı `sorular` vermeden, `kimlikler` ile isteyin.",
    );
  });
});

describe("süresi olmayan, koşullu ve dönmeyen kayıt", () => {
  test("ileti_onayi_metinde_ve_adresli: iki süre ayrı yazılıdır, sayı verilmez", () => {
    const k = kayit(gercek(PROFILLER.get("p01-yerel-magaza-tr")!).saklama, "ileti_onayi_kaydi")!;
    expect(k).toMatchObject({ durum: "metinde", en_az: null, sureler: [], adresler: ["tr://kanun/6563/m11/f3", "tr://yonetmelik/20914/m13"] });
    expect(k.aciklama).toMatch(/Kanundaki ve yönetmelikteki süre.*dolmadan silmeyin/);
    expect(k.ad).toMatch(/\(ileti gönderiyorsanız\)$/); // satır yalnız işlem kaydı kuralına bağlıdır, ileti göndermeyende de döner
  });

  test("metinde_iki_aciklama: Kanundaki süre ayrıca işliyorsa ikisi de beklenir; işlemiyorsa «ikisi» ya da «hepsi» denmez", () => {
    const s = gercek({ elektronik_ticaret: true, odeme_hizmeti_sunma: true, sektor: "fintech_odeme", kisisel_veri: true, veri_isleme_rolu: "sorumlu", internet_hizmet_rolleri: ["erisim_saglayici"] }).saklama;
    const beklenen = [
      ["erisim_saglayici_trafik_bilgisi", false],
      ["ileti_onayi_kaydi", true],
      ["kimlik_tespiti_belgesi", true],
      ["temsilci_belgesi", true],
      ["imha_islemi_kaydi", false],
    ];
    expect(SOZLUK.kayitlar.filter((k) => k.suresiz === "metinde").map((k) => [k.kayit, k.kanun_suresi_de_isler])).toEqual(beklenen);
    expect(s.kayitlar.filter((k) => k.durum === "metinde").map((k) => [k.kayit, /ikisi de dolmadan/.test(k.aciklama)])).toEqual(beklenen);
    // iki süreyi de okumaya gönderen satır iki adresi de verir: Kanun maddesi ve yönetmelik maddesi
    for (const [ad, iki] of beklenen) if (iki) expect([...new Set(kayit(s, ad as string)!.adresler.map((a) => a.split("/")[2]))], ad as string).toEqual(["kanun", "yonetmelik"]);
    for (const ad of ["erisim_saglayici_trafik_bilgisi", "imha_islemi_kaydi"]) {
      expect(kayit(s, ad)!.aciklama, ad).not.toMatch(/ikisi|hepsi|Kanundaki/); // üst sınır ya da tek süre: iki süre varmış gibi söylenmez
      expect(kayit(s, ad)!.aciklama, ad).toMatch(/metninde ve adresteki maddede.*o süre dolmadan silmeyin/);
    }
  });

  test("imha_isleminin_kaydi_kurali_olan_kayittir", () => {
    const s = gercek(PROFILLER.get("p01-yerel-magaza-tr")!).saklama;
    expect(kayit(s, "imha_islemi_kaydi")).toMatchObject({ durum: "metinde", sureler: [], kurallar: ["kvkk.imha.sebeplerin_ortadan_kalkmasi"], adresler: ["tr://yonetmelik/24038/m7", "tr://kanun/6698/m7/f2"] });
    expect(s.kuralsiz.map((k) => k.ad).join()).not.toMatch(/imha/i);
  });

  test("kosullu_kuralin_suresi_eksik_alani_soyler: alan bilinince kayıt kesinleşir ya da dönmez", () => {
    const profil: ProjeProfili = { elektronik_ticaret: "bilinmiyor", aracilik_hizmeti: false, isletme_turu: "esnaf_serbest_meslek" };
    const k = kayit(gercek(profil).saklama, "eticaret_islem_kaydi")!;
    expect(k).toMatchObject({ durum: "kosullu", en_az: null, netlestiren_alanlar: ["elektronik_ticaret"] });
    expect(k.sureler).toEqual([expect.objectContaining({ deger: 10, birim: "yil", bekliyor: true })]);
    expect(k.aciklama).toContain("elektronik_ticaret");
    expect(kayit(gercek({ ...profil, elektronik_ticaret: true }).saklama, "eticaret_islem_kaydi")!.durum).toBe("tek_sure");
    expect(gercek({ ...profil, elektronik_ticaret: false }).saklama.donmeyen.map((d) => d.kayit)).toContain("eticaret_islem_kaydi");
  });

  test("kesin_sure_kosullunun_yaninda_kesin_diye_soylenir", () => {
    expect(ornek("c08").aciklama).toMatch(/Kesin.*ornek\.a/);
    expect(ornek("c08").aciklama).not.toContain("ornek.b");
    expect(ornek("c07").aciklama).not.toContain("Kesin");
  });

  test("kosullu_imha_kurali_silmeyin_demez: koşullu bir imha yükümlülüğünü ertelemeyi önermez", () => {
    const k = kayit(gercek(BILINMEYEN).saklama, "obur_kisisel_veri")!;
    expect(k).toMatchObject({ durum: "kosullu", sureler: [] });
    expect(k.aciklama).not.toMatch(/silmeyin/);
  });

  test("donmeyen_kaydin_adi_ve_kurali_yazar: ne demek olmadığı da yazar", () => {
    const s = gercek(PROFILLER.get("p01-yerel-magaza-tr")!).saklama;
    expect(s.donmeyen).toContainEqual({ kayit: "odeme_kaydi", ad: "Ödeme ya da elektronik para kuruluşunun işlem, hesap ve sözleşme kaydı", kurallar: ["odeme.kayit.yurt_ici_saklama"] });
    expect(s.uyari).toMatch(/donmeyen.*kuralsiz.*saklama gerekmediği anlamına gelmez/);
    // hiçbir kayıt sessizce düşmez: her profilde sözlüğün her kaydı ya listededir ya dönmeyenlerdedir
    for (const [ad, p] of [...PROFILLER, ["bilinmiyor", BILINMEYEN], ["boş", {}]] as [string, ProjeProfili][]) {
      const y = gercek(p).saklama;
      expect([...y.kayitlar, ...y.donmeyen].map((k) => k.kayit).sort(), ad).toEqual(SOZLUK.kayitlar.map((k) => k.kayit).sort());
      expect(y.kuralsiz, ad).toEqual(SOZLUK.kuralsiz);
    }
  });

  test("satirin_donmeyen_kurali_aciklamada_yazar", () => {
    const k = ornek("c14");
    expect(k.kurallar).toEqual(["ornek.a"]);
    expect(k.aciklama).toMatch(/ornek\.b.*saklama gerekmediği anlamına gelmez/);
    expect(ornek("c01").aciklama).not.toContain("saklama gerekmediği");
  });

  test("sayi_vermeyen_kural_sureli_kaydin_aciklamasinda_yazar: tek sayı onu gizlemez", () => {
    const sure: Prm = { ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" };
    const kurallar = [kuralKur("ornek.a", { her_zaman: true }, [sure]), kuralKur("ornek.b", { her_zaman: true }, [])];
    const satir = { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: DAYANAK_A }], adresler: [] }, { kimlik: "ornek.b", parametreler: [], adresler: ["tr://kanun/99999/m9"] }] };
    const k = sahte(kurallar, satir, {}).saklama.kayitlar[0]!;
    expect(k).toMatchObject({ durum: "tek_sure", kurallar: ["ornek.a", "ornek.b"], adresler: ["tr://kanun/99999/m9"] });
    expect(k.aciklama).toMatch(/ornek\.b.*metnini/);
  });

  test("sureli_kural_donmezse_sure_yok_denmez: süre dönmeyen kuraldadır; ikisi de adıyla söylenir", () => {
    const sure: Prm = { ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" };
    const kurallar = [kuralKur("ornek.a", { elektronik_ticaret: true }, [sure]), kuralKur("ornek.b", { her_zaman: true }, [])];
    const satir = { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: DAYANAK_A }], adresler: [] }, { kimlik: "ornek.b", parametreler: [], adresler: [] }] };
    const k = sahte(kurallar, satir, { elektronik_ticaret: false }).saklama.kayitlar[0]!;
    expect(k).toMatchObject({ durum: "sure_yok", sureler: [], kurallar: ["ornek.b"] });
    expect(k.aciklama).toMatch(/ornek\.b.*metnini.*ornek\.a.*saklama gerekmediği anlamına gelmez/);
    expect(k.aciklama).not.toContain("Katalogda süresi yok");
  });

  test("imha_kurali_ve_istisnasi_yan_yana: silme istenen kayıtta saklama süresi de aynı yanıttadır; kararı araç vermez", () => {
    const s = gercek(PROFILLER.get("p01-yerel-magaza-tr")!).saklama;
    const k = kayit(s, "obur_kisisel_veri")!;
    expect(k).toMatchObject({ durum: "sure_yok", sureler: [], adresler: ["tr://kanun/6698/m7/f1", "tr://yonetmelik/24038", "tr://kanun/6698/m7/f2"], kurallar: ["kvkk.imha.sebeplerin_ortadan_kalkmasi"] });
    expect(k.aciklama).toContain("kararı araç vermez");
    expect(kayit(s, "eticaret_islem_kaydi")!.sureler.map((x) => x.kimlik)).toEqual(["e_ticaret.kayit.bilgi_belge_saklama", "e_ticaret.kayit.ticari_defter_belge_saklama"]);
  });

  test("isleyende_imha_satiri_yok", () => {
    const s = gercek({ kisisel_veri: true, veri_isleme_rolu: "isleyen" }).saklama;
    expect(kayit(s, "obur_kisisel_veri")).toBeUndefined();
    expect(s.donmeyen.map((d) => d.kayit)).toContain("obur_kisisel_veri");
  });

  test("taslak_kural_yanita_girmez: sözlük yanlışlıkla taslağı gösterse de ne süresi ne kimliği yazılır", () => {
    const sure: Prm = { ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" };
    const satir = { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: DAYANAK_A }], adresler: [] }] };
    const { saklama } = sahte([kuralKur("ornek.a", { her_zaman: true }, [sure], { durum: "taslak" })], satir, {});
    expect(saklama.donmeyen).toEqual([]); // «kuralı bu profilde dönmedi» yanlış olurdu
    expect(saklama.kayitlar).toEqual([expect.objectContaining({ kayit: "ornek_kaydi", durum: "sure_yok", en_az: null, sureler: [], kurallar: [], adresler: DAYANAK_A })]);
    expect(JSON.stringify(saklama)).not.toContain("ornek.a");
  });

  test("bir_kurali_yanita_giremeyen_satir_sayi_vermez: kısa süre tek süre gibi görünmez", () => {
    const sure = (deger: number): Prm => ({ ad: "sure", deger, birim: "yil", olcum_baslangici: "t" });
    const bag = (k: string) => ({ kimlik: `ornek.${k}`, parametreler: [{ ad: "sure", rol: "en_az", dayanaklar: [`tr://kanun/99999/${k}`] }], adresler: [] });
    const a = kuralKur("ornek.a", { elektronik_ticaret: true }, [sure(5)]);
    const satir = { kurallar: [bag("a"), bag("b")] };
    for (const kurallar of [[a], [a, kuralKur("ornek.b", { her_zaman: true }, [sure(10)], { durum: "taslak" })]]) {
      const [donen, kosullu, donmeyen] = [true, "bilinmiyor", false].map((v) => sahte(kurallar, satir, { elektronik_ticaret: v }).saklama) as [UyumSaklama, UyumSaklama, UyumSaklama];
      expect(donen.kayitlar[0]).toMatchObject({ durum: "sure_yok", en_az: null, sureler: [], kurallar: ["ornek.a"], adresler: ["tr://kanun/99999/b"] });
      expect(donen.kayitlar[0]!.aciklama).toBe("Bu kaydın bir kuralı yanıta giremedi. Süre verilmez; bu, saklama gerekmediği anlamına gelmez. Belli olmadan silmeyin.");
      expect(kosullu.kayitlar[0]).toMatchObject({ durum: "kosullu", en_az: null, sureler: [], netlestiren_alanlar: ["elektronik_ticaret"] });
      expect(donmeyen).toMatchObject({ kayitlar: [{ durum: "sure_yok", kurallar: [] }], donmeyen: [] });
      expect(donmeyen.kayitlar[0]!.aciklama).toContain("Bu profilde dönmeyen kural: ornek.a");
    }
    // imha satırında «silmeyin» denmez, adresi yine verilir
    const imha = sahte([], { suresiz: "yok", kurallar: [{ kimlik: "ornek.a", parametreler: [], adresler: ["tr://kanun/99999/m9"] }] }, {}).saklama.kayitlar[0]!;
    expect(imha).toMatchObject({ durum: "sure_yok", adresler: ["tr://kanun/99999/m9"] });
    expect(imha.aciklama).not.toMatch(/silmeyin|Katalogda süresi yok/);
    expect(sahte([], { suresiz: "metinde", kanun_suresi_de_isler: false, kurallar: [{ kimlik: "ornek.a", parametreler: [], adresler: ["tr://kanun/99999/m9"] }] }, {}).saklama.kayitlar[0]).toMatchObject({ durum: "sure_yok", aciklama: expect.not.stringContaining("metninde") });
  });

  test("okunamayan_parametre_sayi_vermez: eksik değer, birim ya da başlangıç uydurulmaz; öbür satırlar ve bölümler düşmez", () => {
    const saglam: Json = { ad: "sure", deger: 5, birim: "yil", olcum_baslangici: "t" };
    const kisa: Json = { ad: "kisa", deger: 1, birim: "yil", olcum_baslangici: "t" };
    const satir = { kurallar: [{ kimlik: "ornek.a", parametreler: [{ ad: "kisa", rol: "en_az", dayanaklar: DAYANAK_A }, { ad: "sure", rol: "en_az", dayanaklar: DAYANAK_A }], adresler: [] }] };
    const sor = (...prm: Json[]) => sahte([kuralKur("ornek.a", { her_zaman: true }, prm)], satir, {}).saklama.kayitlar[0]!;
    expect(sor(kisa, saglam)).toMatchObject({ durum: "tek_sure", en_az: { deger: 5, birim: "yil" } });
    const eksik = (alan: string): Json => Object.fromEntries(Object.entries(saglam).filter(([a]) => a !== alan));
    for (const bozuk of [[], [eksik("deger")], [eksik("birim")], [eksik("olcum_baslangici")], [{ ...saglam, deger: 0 }], [{ ...saglam, deger: "on" }], [{ ...saglam, birim: "is_gunu" }]]) {
      const k = sor(kisa, ...bozuk);
      expect(k, JSON.stringify(bozuk)).toMatchObject({ durum: "sure_yok", en_az: null, sureler: [], kurallar: ["ornek.a"], adresler: DAYANAK_A });
      expect(k.aciklama).toBe("Süresi okunamayan kural: ornek.a. Süre verilmez; bu, saklama gerekmediği anlamına gelmez. Belli olmadan silmeyin.");
    }
  });
});

// --- bütün yanıt -----------------------------------------------------------------------------------------------------

const baglam = (): FederasyonBaglami => ({
  env: {} as FederasyonBaglami["env"],
  manifestler: aktifJson as unknown as FederasyonManifestleri,
  bekci: () => {
    throw new Error("test ağa çıkamaz");
  },
  saat: { simdi: () => Date.UTC(2026, 11, 20, 9), bekle: async () => undefined },
});
const HEPSI: [string, ProjeProfili][] = [...PROFILLER, ["bilinmiyor", BILINMEYEN]];
const bayt = (x: unknown): number => Buffer.byteLength(JSON.stringify(x), "utf8");

describe("yanıtın bütünü", () => {
  test("alanlar_suzgeci_saklamayi_degistirmez", async () => {
    for (const kimlik of ["p03-b2c-pazaryeri", "p18-odeme-ve-e-para-kurulusu"]) {
      const profil = PROFILLER.get(kimlik)!;
      const sor = async (ek: Json) => ((await uyumKontrolZarfi(baglam(), { profil, sorular: ["ne_kadar_saklanir"], ...ek })).sonuclar[0] as UyumSonucu).saklama;
      const suzgecsiz = await sor({});
      expect(suzgecsiz).toEqual(gercek(profil).saklama);
      for (const alan of ["ticari_ileti", "kamu", "kvkk"]) expect(await sor({ alanlar: [alan] }), `${kimlik} ${alan}`).toEqual(suzgecsiz);
    }
  });

  test.each(HEPSI)("bolum_8192_bayti_asmaz: %s (bütün alanları bilinmeyen profilde 10.240)", (_ad, profil) => {
    expect(bayt(gercek(profil).saklama)).toBeLessThanOrEqual(profil === BILINMEYEN ? BILINMEYEN_BOLUM_BAYT_AZAMI : BOLUM_BAYT_AZAMI);
  });

  test.each(HEPSI)("yanit_28672yi_asmaz: %s", async (_ad, profil) => {
    for (const sorular of [["ne_kadar_saklanir"], ["veri_nerede_durabilir", "ne_kadar_saklanir"]]) {
      const z = await uyumKontrolZarfi(baglam(), { profil, sorular });
      expect(bayt(z), String(sorular)).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
      expect(z.uyari, String(sorular)).not.toContain("yanit_hedefi_asildi");
      expect((z.sonuclar[0] as UyumSonucu).saklama!.kayitlar, String(sorular)).toEqual(gercek(profil).saklama.kayitlar); // sıkışan yanıtta da eksilmez
    }
  });

  test("tavan_yalniz_saklama_bolumu_varken_yukselir: öbür yanıtların tavanı da notu da aynı kalır", async () => {
    expect([YANIT_BAYT_HEDEFI, SAKLAMA_YANIT_BAYT_HEDEFI]).toEqual([24_576, 28_672]);
    const bozuk = { ...gomuluUyumKaynagi(), saklama: { kayitlar: [] } };
    const kimlikler = KATALOG.kurallar.slice(0, 12).map((k) => k.kimlik); // on ikisinin tam kaydı hiçbir tavana sığmaz
    const enBuyuk = { soran: 0, sormayan: 0, bolumsuz: 0 };
    const notlar = { soran: 0, sormayan: 0, bolumsuz: 0 };
    for (const [ad, profil] of HEPSI) {
      for (const [kip, sorular, kaynak] of [["soran", ["ne_kadar_saklanir"], undefined], ["sormayan", ["veri_nerede_durabilir"], undefined], ["bolumsuz", ["ne_kadar_saklanir"], bozuk]] as const) {
        for (const ek of [{}, { kimlikler }]) {
          const z = await uyumKontrolZarfi(baglam(), { profil, sorular, ...ek }, kaynak);
          enBuyuk[kip] = Math.max(enBuyuk[kip], bayt(z));
          for (const n of z.sorgu_yorumu.notlar.filter((x) => /yanıt boyut (hedefi|bütçesine) \(/.test(x))) {
            notlar[kip]++;
            expect(n, `${ad} ${kip}`).toContain(kip === "soran" ? "(28 KiB)" : "(24 KiB)");
          }
        }
      }
    }
    expect(Math.min(...Object.values(notlar))).toBeGreaterThan(HEPSI.length); // iki not da denendi
    expect(enBuyuk.soran).toBeGreaterThan(YANIT_BAYT_HEDEFI); // yükselen pay kullanılır
    expect(enBuyuk.soran).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
    expect(Math.max(enBuyuk.sormayan, enBuyuk.bolumsuz)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  test("yukselen_pay_bayt_bayt_kullanilir: tavana tam oturan yanıt kırpılmaz; bir bayt fazlasında yalnız bir kural özete iner", async () => {
    // Üç kuralı da tam sığar. İşletmesi olmayana üç uzun saklama kuralı (fatura, defter, dijital saklama) dönmez: onlarla altı kural olur, altısının tam kaydı hiçbir tavana sığmaz.
    const profil: ProjeProfili = { ...PROFILLER.get("p15-anonim-acik-veri-api")!, isletme_turu: "yok" };
    /** Bölümü tam `fazla` bayt büyütür (0 ya da ≥ 24): her uydurma satır, adından başka 23 bayttır. */
    const buyut = (fazla: number) => {
      const tamSatir = Math.max(0, Math.floor((fazla - 24) / 63));
      const boylar = fazla === 0 ? [] : [...Array.from({ length: tamSatir }, () => 40), fazla - tamSatir * 63 - 23];
      return uyumKontrolZarfi(baglam(), { profil, sorular: ["ne_kadar_saklanir"] }, { ...gomuluUyumKaynagi(), saklama: { ...SOZLUK, kuralsiz: [...SOZLUK.kuralsiz, ...boylar.map((n) => ({ ad: "a".repeat(n), adres: null }))] } });
    };
    const bos = SAKLAMA_YANIT_BAYT_HEDEFI - bayt(await buyut(0));
    for (const pay of [600, 100, 1, 0]) {
      const z = await buyut(bos - pay);
      expect([bayt(z), z.uyari.includes("yanit_kirpildi")], `pay ${pay}`).toEqual([SAKLAMA_YANIT_BAYT_HEDEFI - pay, false]);
    }
    const z = await buyut(bos + 1);
    const s = z.sonuclar[0] as UyumSonucu;
    expect([s.yukumlulukler.length + s.kosullu.length, s.yukumlulukler_ozeti.length + s.kosullu_ozeti.length]).toEqual([2, 1]);
  });

  /** Kataloğa bağlı olmayan yanıt: tek kayıt satırı ve `n` küçük, eş boylu kural. */
  const TEK_SATIR = { kayitlar: [{ kayit: "ornek_kaydi", ad: "Örnek kayıt", suresiz: "yok", kurallar: [{ kimlik: "ornek.k0", parametreler: [], adresler: [] }] }], kuralsiz: [] };
  const esBoylu = (n: number) => Array.from({ length: n }, (_, i) => kuralKur(`ornek.k${i}`, { her_zaman: true }, [], { yukumluluk: "TEST yükümlülüğü.", celiski_notu: null }));

  test("hepsi_sigan_yanitta_kunye_de_kisilmaz: eski tavanın üstünde de her konunun üç künyesi döner", async () => {
    const z = await uyumKontrolZarfi(kunyeli(), { profil: PROFILLER.get("p01-yerel-magaza-tr")!, sorular: ["ne_kadar_saklanir"], isaretci: true }, { ...gomuluUyumKaynagi(), katalog: { katalog_surumu: "0".repeat(12), kurallar: esBoylu(20) }, saklama: TEK_SATIR });
    const { isaretciler } = z.sonuclar[0] as UyumSonucu;
    expect(isaretciler).toHaveLength(3 * new Set(isaretciler.map((i) => i.konu)).size);
    expect(bayt(isaretciler)).toBeGreaterThan(KUNYE_BAYT_AZAMI);
    expect(z.uyari).not.toContain("yanit_kirpildi");
    expect(bayt(z)).toBeGreaterThan(YANIT_BAYT_HEDEFI);
    expect(bayt(z)).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
  });

  test("yukselen_pay_tam_kayitlara_dagitilir: boşta bir tam kayıttan azı kalır", async () => {
    const kurallar = esBoylu(36);
    const sor = async (sorular: string[]) => {
      const z = await uyumKontrolZarfi(baglam(), { profil: {}, sorular }, { ...gomuluUyumKaynagi(), katalog: { katalog_surumu: "0".repeat(12), kurallar }, saklama: TEK_SATIR });
      return { bayt: bayt(z), s: z.sonuclar[0] as UyumSonucu };
    };
    for (const [sorular, hedef] of [[["ne_kadar_saklanir"], SAKLAMA_YANIT_BAYT_HEDEFI], [["veri_nerede_durabilir"], YANIT_BAYT_HEDEFI]] as const) {
      const y = await sor([...sorular]);
      expect(y.s.yukumlulukler_ozeti.length, "hepsi tam sığmaz").toBeGreaterThan(0);
      expect(y.bayt).toBeLessThanOrEqual(hedef);
      expect(y.bayt).toBeGreaterThan(hedef - bayt(y.s.yukumlulukler[0]) - 1024);
    }
  });

  /** Her konuda üç künye dönen bağlam. */
  const kunyeli = (): FederasyonBaglami => {
    const kunye = (i: number) => ({ tip: "mevzuat", kaynak: "bedesten", kimlik: `bedesten_mevzuat:${i}`, mevzuat_no: String(99990 + i), ad: "ÖRNEK KANUN", tur: "Kanun", tertip: null, rg_tarihi: null, rg_sayisi: null, gerekce_id: null, resmi_link: "https://example.invalid/", tr_uri: `tr://kanun/${99990 + i}`, validity_signal: null, bayatlik: null, consensus_signal: null });
    return {
      ...baglam(),
      env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => null, put: async () => ({}) } },
      bekci: () => ({ cagir: async () => ({ tamam: true, veri: { ogeler: [0, 1, 2].map(kunye), toplam: 3, uyarilar: [] } }), durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
      saat: { simdi: () => Date.UTC(2026, 11, 20, 9), bekle: () => new Promise<void>(() => undefined) },
      arkaPlan: () => undefined,
    } as unknown as FederasyonBaglami;
  };

  // Kurallar eş boylu ve uydurmadır: gerçek katalogda künye sayısı, bütün özetlerin sığdığı eşiğin neresine düşüldüğüne bağlıdır ve bir kuralın metni uzayınca değişir.
  // Veri yeri sorusunda hiçbirinin özeti gruba inmez: iki yanıt yalnız tavanıyla ve saklama bölümüyle ayrılır.
  test("yukselen_pay_kunyeye_de_yarar: aynı kurallarla eski tavanda konu başına en çok bir, yükselen tavanda iki künye döner", async () => {
    const sor = async (sorular: string[]) => {
      const z = await uyumKontrolZarfi(kunyeli(), { profil: PROFILLER.get("p01-yerel-magaza-tr")!, sorular, isaretci: true }, { ...gomuluUyumKaynagi(), katalog: { katalog_surumu: "0".repeat(12), kurallar: esBoylu(32) }, saklama: TEK_SATIR });
      return { bayt: bayt(z), kunye: (z.sonuclar[0] as UyumSonucu).isaretciler };
    };
    const soran = await sor(["veri_nerede_durabilir", "ne_kadar_saklanir"]);
    const konu = new Set(soran.kunye.map((i) => i.konu)).size;
    expect(konu).toBeGreaterThan(0);
    expect(soran.kunye).toHaveLength(2 * konu);
    expect(soran.bayt).toBeGreaterThan(YANIT_BAYT_HEDEFI);
    expect(soran.bayt).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
    const sormayan = await sor(["veri_nerede_durabilir"]);
    expect(sormayan.kunye.length).toBeLessThanOrEqual(konu);
    expect(sormayan.bayt).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  /** Yanıtta adı geçen kurallar: tam kayıt, özet, grup listesi ve veri yeri gerekçesi. */
  const adlar = (s: UyumSonucu): Set<string> =>
    new Set([...s.yukumlulukler, ...s.kosullu, ...s.yukumlulukler_ozeti, ...s.kosullu_ozeti].map((r) => r.kimlik).concat([...s.yukumlulukler_gruplari, ...s.kosullu_gruplari].flatMap((g) => g.kimlikler)));
  const KIPLER: [string, Json][] = [
    ["yalnız saklama", { sorular: ["ne_kadar_saklanir"] }],
    ["iki soru", { sorular: ["veri_nerede_durabilir", "ne_kadar_saklanir"] }],
    ["işaretçisiz", { sorular: ["ne_kadar_saklanir"], isaretci: false }],
    ["kural istenince", { sorular: ["ne_kadar_saklanir"], kimlikler: ["kvkk.imha.sebeplerin_ortadan_kalkmasi"] }],
  ];

  /** İnceleme notu uzunken, bütün alanları bilinmeyen profilde iki soru birlikte sorulunca satırın dayandığı İKİ kural özetten gruba iner; adları ve satırların kendisi yanıtta kalır. */
  const BEKLERKEN_GRUBA_INEN = incelemeNotuUzun(KATALOG.kurallar) ? ["internet.yer_saglayici.trafik_bilgisi_saklama", "odeme.masak.muhafaza_ve_bilgi"] : [];

  test.each(HEPSI)("saklama_sorusu_hicbir_kuralin_adini_dusurmez; satırın dayandığı kural gruba inmez: %s", async (_ad, profil) => {
    const d = uyumDegerlendir(KATALOG, profil, { simdi: new Date(baglam().saat!.simdi()) });
    const donen = [...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik).sort();
    for (const [kip, ek] of KIPLER) {
      const s = (await uyumKontrolZarfi(baglam(), { profil, ...ek })).sonuclar[0] as UyumSonucu;
      expect([...adlar(s)].sort(), kip).toEqual(donen);
      const grupta = new Set([...s.yukumlulukler_gruplari, ...s.kosullu_gruplari].flatMap((g) => g.kimlikler));
      const inen = [...new Set(s.saklama!.kayitlar.flatMap((k) => k.kurallar))].filter((kimlik) => grupta.has(kimlik));
      expect(inen, kip).toEqual(profil === BILINMEYEN && kip === "iki soru" ? BEKLERKEN_GRUBA_INEN : []);
    }
  });

  /** Dolgu sınamaları yer bölüşümünün sırasını ölçer; inceleme bekleyen kuralların uzattığı not (yukarıda) sırayı değiştirmesin diye bütün kurallar incelenmiş sayılır. */
  const INCELENMIS: typeof KATALOG = { ...KATALOG, kurallar: KATALOG.kurallar.map((r) => (r.celiski_taramasi === "yapilmadi" ? { ...r, celiski_taramasi: "kismi" as const } : r)) };
  /** Bütün alanları bilinmeyen profil (ya da `ek.profil`), iki soru ve `n` uydurma kuralsız kayıtla büyütülmüş saklama bölümü. */
  const dolgulu = (n: number, ek: Json = {}) =>
    uyumKontrolZarfi(baglam(), { profil: BILINMEYEN, sorular: ["veri_nerede_durabilir", "ne_kadar_saklanir"], ...ek }, { ...gomuluUyumKaynagi(), katalog: INCELENMIS, saklama: { ...SOZLUK, kuralsiz: [...SOZLUK.kuralsiz, ...Array.from({ length: n }, () => ({ ad: `Dolgu kaydı ${"a".repeat(40)}`, adres: null }))] } });
  /** Bu kadar dolgu (≈ 75 bayt) hedefi tek başına aşar. */
  const DOLGU_AZAMI = 400;
  /** Gruptaki kurallardan adı yazılmayanlar ve gruba inen saklama dayanakları. */
  const gruptakiler = (s: UyumSonucu) => {
    const gruplar = [...s.yukumlulukler_gruplari, ...s.kosullu_gruplari];
    const listelenen = new Set(gruplar.flatMap((g) => g.kimlikler));
    return { inen: [...new Set(s.saklama!.kayitlar.flatMap((k) => k.kurallar))].filter((k) => listelenen.has(k)).length, adsiz: gruplar.reduce((t, g) => t + g.sayi, 0) - listelenen.size };
  };

  test("ad_ile_ozet_birlikte_sigmazsa_ad_korunur: bölüm büyüdükçe önce dayanılan kuralın özeti gruba iner, adlar en son düşer, bayt hedefi aşılmaz", async () => {
    const hal: { inen: number; adsiz: number }[] = [];
    let asildi = false;
    for (let n = 0; n < DOLGU_AZAMI; n += 6) {
      const z = await dolgulu(n);
      asildi = z.uyari.includes("yanit_hedefi_asildi");
      if (asildi) {
        expect(z.sorgu_yorumu.notlar.join("\n")).toContain("yanıt boyut hedefi (28 KiB) TUTTURULAMADI");
        break; // adsız en küçük hâl de sığmaz
      }
      expect(bayt(z), `dolgu ${n}`).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
      const { inen, adsiz } = gruptakiler(z.sonuclar[0] as UyumSonucu);
      hal.push({ inen, adsiz });
      const not = z.sorgu_yorumu.notlar.find((x) => x.startsWith("yanit_kirpildi: yanıt boyut hedefi"))!;
      expect(not.includes("kimliklerin hepsi listelenir"), `dolgu ${n}`).toBe(adsiz === 0); // düşen ad sessiz kalmaz
    }
    expect(asildi).toBe(true); // bütün basamaklar görüldü
    const ilkAdsiz = hal.findIndex((h) => h.adsiz > 0);
    expect(hal[0]).toEqual({ inen: 0, adsiz: 0 });
    expect(ilkAdsiz).toBeGreaterThan(1);
    const adli = hal.slice(0, ilkAdsiz).map((h) => h.inen);
    expect(adli.at(-1)).toBeGreaterThan(1); // adlar düşmeden önce birden çok özet gruba inmiştir
    expect(adli).toEqual([...adli].sort((a, b) => a - b));
    expect(new Set(adli).size).toBeGreaterThan(2); // hepsi birden değil, sığmayan kadarı iner
  });

  test("istenen_kural_icin_adlar_birakilmaz: tam kaydı sığmıyorsa bu söylenir, liste kısalmaz", async () => {
    // Bölüm büyüdükçe istenen kuralın tam kaydı sığmaz olur. O dolgularda adlar bırakılsa sığardı: hiçbirinde bırakılmaz, sığmadığı söylenir. Adlar ancak kayıtsız hâl de sığmayınca düşer.
    for (const kimlik of ["e_ticaret.kayit.bilgi_belge_saklama", "internet.yer_saglayici.trafik_bilgisi_saklama"]) {
      let sigmayan = 0;
      let adDustu = false;
      for (let n = 0; n < DOLGU_AZAMI && !adDustu; n += 3) {
        const z = await dolgulu(n, { kimlikler: [kimlik] });
        const s = z.sonuclar[0] as UyumSonucu;
        adDustu = gruptakiler(s).adsiz > 0;
        if (s.kosullu.length > 0) {
          expect([adDustu, sigmayan], `${kimlik} dolgu ${n}`).toEqual([false, 0]);
          continue;
        }
        if (!adDustu) sigmayan++;
        expect(z.sorgu_yorumu.notlar.join("\n"), `${kimlik} dolgu ${n}`).toMatch(new RegExp(`kimlikler: 1 istenen kuraldan 1'inin tam kaydı.*sığmadı.*${kimlik.replaceAll(".", "\\.")}`));
      }
      expect(adDustu, kimlik).toBe(true);
      expect(sigmayan, kimlik).toBeGreaterThan(1);
    }
  });

  test("kosullu_ozetin_nedeni_soylenir: veri yeri gerekçesi, saklama dayanağı ya da ikisi", async () => {
    const neden = async (sorular: string[]) => /\(kosullu_ozeti; ([^)]*)\)/.exec((await uyumKontrolZarfi(baglam(), { profil: BILINMEYEN, sorular })).sorgu_yorumu.notlar.join("\n"))?.[1];
    expect(await neden(["ne_kadar_saklanir"])).toBe("saklama yanıtının dayandığı kurallar");
    expect(await neden(["veri_nerede_durabilir"])).toBe("veri yeri hükmünün gerekçeleri");
    expect(await neden(["veri_nerede_durabilir", "ne_kadar_saklanir"])).toBe("veri yeri hükmünün gerekçeleri ve saklama yanıtının dayandığı kurallar");
  });

  test("kirpma_notu_sorusuz_cagriyi_soyler: yalnız saklama yer kapladıysa; grup listesi eksiksizse «kısadır» demez", async () => {
    const not = async (ek: Json) => (await uyumKontrolZarfi(baglam(), { profil: PROFILLER.get("p03-b2c-pazaryeri")!, ...ek })).sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi: yanıt boyut hedefi"))!;
    const soran = await not({ sorular: ["ne_kadar_saklanir"] });
    expect(soran).toContain("yükümlülüklerin ayrıntısı için `sorular` vermeden yeniden çağırın; gruptaki kesin yükümlülüğün metni için `kimlikler` ekleyin.");
    expect(soran).toContain("kimliklerin hepsi listelenir");
    expect(soran).not.toMatch(/kimliği yazılmayan|Infinity/);
    // yollar bir kez yazılır: kaynak metnin yolu baştaki cümlededir
    expect(soran.match(/mevzuat_getir\(tr_uri\)/g)).toHaveLength(1);
    expect(soran).toContain("Hiçbir kural düşmedi: tam + özet + grup sayıları tüm kuralları kapsar.");
    expect(await not({})).not.toContain("`sorular` vermeden");
    expect(await not({})).toContain("kimliği yazılmayan kurallar için");
  });

  test.each(HEPSI)("kuralin_metni_kimliklerle_gelir: uyarının söylediği yol her satırın bütün kurallarını tam getirir: %s", async (_ad, profil) => {
    const { kayitlar, donmeyen } = gercek(profil).saklama;
    expect(kayitlar.length, "boş geçmez").toBe(SOZLUK.kayitlar.length - (profil === BILINMEYEN ? 0 : donmeyen.length));
    for (const k of kayitlar) {
      const s = (await uyumKontrolZarfi(baglam(), { profil, kimlikler: k.kurallar })).sonuclar[0] as UyumSonucu;
      expect([...s.yukumlulukler, ...s.kosullu].map((r) => r.kimlik).sort(), k.kayit).toEqual([...k.kurallar].sort());
    }
  });

  test("gruptaki_kesin_yukumluluk_sorusuz_cagriyla_gelir: kırpma notunun söylediği yol", async () => {
    let denenen = 0;
    for (const [ad, profil] of PROFILLER) {
      const s = (await dolgulu(60, { profil })).sonuclar[0] as UyumSonucu; // bugünkü bölümle hiçbir kesin yükümlülük gruba inmez
      for (const kimlik of s.yukumlulukler_gruplari.flatMap((g) => g.kimlikler)) {
        denenen++;
        const y = (await uyumKontrolZarfi(baglam(), { profil, kimlikler: [kimlik] })).sonuclar[0] as UyumSonucu;
        expect(y.yukumlulukler.map((r) => r.kimlik), `${ad} ${kimlik}`).toContain(kimlik);
      }
    }
    expect(denenen).toBeGreaterThan(10);
  });

  test("uyari_her_yanitta: süre bütün veriyi saklama izni değildir", () => {
    for (const [ad, p] of HEPSI) expect(gercek(p).saklama.uyari, ad).toContain("Süre yalnız bu kayıt türü ve onun gerektirdiği alanlar içindir; bütün kullanıcı verisini saklama izni değildir.");
  });

  test("sabit_metinlerde_yasak_soz_yok; metin süre de yazmaz", () => {
    const yanitlar = [...HEPSI.map(([, p]) => gercek(p).saklama), ...BEKLENENLER.cakismalar.map((c: Json) => cakisma(c).saklama), sureli(["en_cok", 2, "yil", null]).saklama, sureli(["en_az", 1, "yil", "a"], ["en_cok", 2, "yil", "b"]).saklama];
    const metinler = new Set(yanitlar.flatMap((s) => [s.uyari, ...s.kayitlar.flatMap((k: SaklamaKaydi) => [k.ad, k.aciklama]), ...s.donmeyen.map((d: Json) => d.ad), ...s.kuralsiz.map((d: Json) => d.ad)]));
    expect(metinler.size).toBeGreaterThan(20);
    for (const m of metinler) {
      expect(uyumYasakSozBul(m), m).toEqual([]);
      expect(m).not.toMatch(/\p{N}/u);
      expect(m).not.toMatch(/saklamanız gerekmez|saklama gerekmez/);
    }
  });
});

describe("sözlük", () => {
  test("gomulu_sozluk_katalogdan_okunur: anahtar yoksa null; biçimine soru sorulunca bakılır", () => {
    const { saklama_sozlugu, ...sozluksuz } = kurallarJson as Json;
    expect(katalogSaklamaSozlugu(sozluksuz)).toBeNull();
    expect(katalogSaklamaSozlugu({ saklama_sozlugu })).toEqual(saklama_sozlugu);
    const bozuk = { kayitlar: [] };
    expect(katalogSaklamaSozlugu({ saklama_sozlugu: bozuk })).toBe(bozuk); // fırlatmaz: sormayan çağrı bozuk sözlük yüzünden düşmez
    expect(gomuluUyumKaynagi().saklama).toEqual(saklama_sozlugu);
  });

  test("bozuk_sozluk_yalniz_sorulunca_soylenir: öbür bölümler ve sema_tara etkilenmez", async () => {
    const bozuk = { ...gomuluUyumKaynagi(), saklama: { kayitlar: [{ kayit: 1 }] } };
    const profil = PROFILLER.get("p05-saglik-randevu-yurtdisi-acik-riza")!; // yanıtı hedefin ≈ 850 bayt altında: ek not kayıt düşürmez
    const sor = async (kaynak: Json, ek: Json = {}) => await uyumKontrolZarfi(baglam(), { profil, ...ek }, kaynak);
    expect(await sor(bozuk)).toEqual(await sor(gomuluUyumKaynagi()));
    expect(await semaTaraZarfi(baglam(), { paketler: ["stripe"], profil }, bozuk)).toEqual(await semaTaraZarfi(baglam(), { paketler: ["stripe"], profil }));
    const z = await sor(bozuk, { sorular: ["ne_kadar_saklanir"] });
    const [soran, sormayan] = [z, await sor(bozuk)].map((x) => x.sonuclar[0] as UyumSonucu) as [UyumSonucu, UyumSonucu];
    expect(soran).toEqual({ ...sormayan, saklama: null });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("saklama: süre bilgisi verilemedi; bu, saklama gerekmediği anlamına gelmez.");
  });

  test("sozluk_yoksa_ya_da_bicimsizse_sure_uydurulmaz: null döner, çağıran bunu notla söyler", () => {
    for (const sozluk of [null, {}, { kayitlar: SOZLUK.kayitlar }] as Json[]) expect(saklamaYaniti({ katalog: KATALOG, sozluk, profil: BILINMEYEN })).toEqual({ saklama: null, insanIncelemesi: false });
  });

  test("sozlugun_kayitlari: §4 tablosunun kayıtları, imha işleminin kaydı, fatura ve defter; faturanın ve defterin yalnız elektronik usulü kuralsızdır", () => {
    expect(SOZLUK.kayitlar.map((k) => k.kayit)).toEqual(["eticaret_islem_kaydi", "fatura_ve_vergi_belgesi", "ticari_defter", "yer_saglayici_trafik_bilgisi", "erisim_saglayici_trafik_bilgisi", "odeme_kaydi", "ileti_onayi_kaydi", "kimlik_tespiti_belgesi", "temsilci_belgesi", "obur_kisisel_veri", "imha_islemi_kaydi"]);
    const kuralsiz = SOZLUK.kuralsiz.map((k) => `${k.ad} ${k.adres}`).join("\n");
    for (const parca of ["Elektronik fatura ve defterin saklanma usulü tr://kanun/213/mukerrer-m242", "Çalışan kaydı tr://kanun/4857/m75", "İşyerinin sigorta kaydı ve belgesi null", "Derneğin alındı ve harcama belgesi null", "tr://kanun/5411/m42", "tr://kanun/5651/m7", "Suç gelirleri mevzuatındaki öbür yükümlülerin kaydı tr://kanun/5549/m8"]) expect(kuralsiz).toContain(parca);
    expect(kuralsiz).not.toMatch(/20237|[Mm]esafeli/); // 28. tur: üç yıl kuralların metnine girdi
  });

  // 28. tur: iki kaydın süresi kuralın metninde duruyordu, saklama yanıtı ise «süre kuralı yok» diyordu.
  test("masak_kaydi_kurala_baglidir: bankada ve ödeme kuruluşunda süre metne gönderir, tek sayı verilmez", () => {
    const satir = (k: string) => kayit(gercek(PROFILLER.get(k)!).saklama, "kimlik_tespiti_belgesi")!;
    // Tek sayı verilmez: sekiz yılın başlangıcı belgeye göre değişir; bankada 5411 m.42'nin, ödeme kuruluşunda 6493 m.23'ün on yılı da işler ve hepsi kuralın metnindedir.
    for (const k of ["p16-banka-mobil-sube", "p18-odeme-ve-e-para-kurulusu"]) {
      expect([satir(k).durum, satir(k).en_az, satir(k).sureler], k).toEqual(["metinde", null, []]);
      expect(satir(k).kurallar, k).toContain("odeme.masak.muhafaza_ve_bilgi");
      expect(satir(k).adresler, k).toEqual(expect.arrayContaining(["tr://kanun/5549/m8/f1", "tr://yonetmelik/200713012/m46"]));
      expect(satir(k).aciklama, k).toContain("ikisi de dolmadan silmeyin");
    }
    const metin = KATALOG.kurallar.find((k) => k.kimlik === "odeme.masak.muhafaza_ve_bilgi")!.yukumluluk;
    for (const soz of ["sekiz yıl", "on yıl saklar (5411 sayılı Kanun m.42)", "en az on yıl yurt içinde"]) expect(metin).toContain(soz);
  });

  test("mesafeli_satis_belgesi_e_ticaret_satirindadir: üç yılı söyleyen kural dönen her projede daha uzun olan on yıl da döner", () => {
    expect(SOZLUK.kayitlar.find((k) => k.kayit === "eticaret_islem_kaydi")!.ad).toMatch(/cayma, teslimat/);
    const UC_YIL = ["e_ticaret.mesafeli_sozlesme.on_bilgilendirme", "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk"].map((k) => KATALOG.kurallar.find((r) => r.kimlik === k)!);
    const ON_YIL = KATALOG.kurallar.find((r) => r.kimlik === "e_ticaret.kayit.bilgi_belge_saklama")!;
    for (const r of UC_YIL) expect(r.yukumluluk).toMatch(/üç yıl/u);
    expect(ON_YIL.parametreler.find((p) => p.ad === "saklama_suresi")).toMatchObject({ deger: 10, birim: "yil" });
    const DEGERLER = [true, false, "bilinmiyor"] as const;
    let donen = 0;
    for (const elektronik_ticaret of DEGERLER) for (const aracilik_hizmeti of DEGERLER) for (const b2c_satis of DEGERLER) {
      const profil = ProjeProfili.parse({ elektronik_ticaret, aracilik_hizmeti, b2c_satis });
      const onYil = tetikDegerlendir(ON_YIL.tetik, profil).sonuc;
      for (const r of UC_YIL) {
        const ucYil = tetikDegerlendir(r.tetik, profil).sonuc;
        if (ucYil === "yanlis") continue;
        donen++;
        expect(onYil === "dogru" || onYil === ucYil, `${r.kimlik} ${JSON.stringify(profil)}`).toBe(true);
      }
    }
    expect(donen).toBeGreaterThan(10);
  });

  test("ad_kimin_kaydi_oldugunu_soyler: kuruluşa özgü kayıt, kuruluş olmayan projede de adıyla görünür", () => {
    const ad = (kayit: string) => SOZLUK.kayitlar.find((k) => k.kayit === kayit)!.ad;
    for (const k of ["odeme_kaydi", "temsilci_belgesi"]) expect(ad(k), k).toMatch(/^Ödeme ya da elektronik para kuruluşunun /);
    expect(ad("kimlik_tespiti_belgesi")).toMatch(/^Banka, ödeme ya da elektronik para kuruluşunun /); // MASAK kuralı bankaya da döner
    // Faturanın kendi satırı vardır: başka satır onu anarsa aynı belgeye iki ayrı yanıt çıkar.
    expect(ad("eticaret_islem_kaydi")).toBe("E-ticaret işleminin kaydı ve belgesi (sipariş, sözleşme, cayma, teslimat gibi)");
    expect(SOZLUK.kayitlar.filter((k) => /fatura/i.test(k.ad)).map((k) => k.kayit)).toEqual(["fatura_ve_vergi_belgesi"]);
    expect(SOZLUK.kuralsiz.filter((k) => /fatura/i.test(k.ad)).map((k) => [k.ad, k.adres])).toEqual([
      ["Elektronik fatura ve defterin saklanma usulü", "tr://kanun/213/mukerrer-m242"],
    ]);
  });

  test("adresler_cozulur: her adres tr:// dilbilgisine uyar", () => {
    const adresler = [...SOZLUK.kayitlar.flatMap((k) => k.kurallar.flatMap((r) => r.adresler)), ...SOZLUK.kuralsiz.flatMap((k) => k.adres ?? [])];
    expect(adresler.length).toBeGreaterThan(8);
    for (const a of adresler) {
      const cozulen = ayristir(a);
      expect(cozulen, a).not.toBeNull();
      expect(uret(cozulen!), a).toBe(a);
    }
  });
});

describe("SaklamaSozlugu: zod ↔ JSON Şema", () => {
  const ajvSozluk = saklamaDogrulayicisi(kuralDogrulayicilari().ajv);
  const BAG: Json = { kimlik: "kvkk.test.a", parametreler: [{ ad: "sure_1", rol: "en_az", dayanaklar: ["tr://kanun/99999/m1"] }], adresler: ["tr://yonetmelik/99999/m1"] };
  const PRM: Json = BAG.parametreler[0];
  const PARAMETRESIZ: Json = { ...BAG, parametreler: [] };
  const KAYIT: Json = { kayit: "test_kaydi", ad: "TEST kaydı", kurallar: [BAG] };
  const S: Json = { kayitlar: [KAYIT], kuralsiz: [{ ad: "TEST", adres: null }] };
  const k = (ek: Json): Json => ({ ...S, kayitlar: [{ ...KAYIT, ...ek }] });
  const b = (ek: Json): Json => k({ kurallar: [{ ...BAG, ...ek }] });
  const eksik = (nesne: Json, alan: string): Json => Object.fromEntries(Object.entries(nesne).filter(([a]) => a !== alan));

  test.each<[string, Json, boolean]>([
    ["en küçük", S, true],
    ["gerçek sözlük", SOZLUK, true],
    ["boş sözlük", { kayitlar: [], kuralsiz: [] }, false],
    ["kuralsız kaydı olmayan", { ...S, kuralsiz: [] }, true],
    ["80 emojili ad", k({ ad: "😀".repeat(80) }), true],
    ["81 emojili ad", k({ ad: "😀".repeat(81) }), false],
    ["boşluktan ad", k({ ad: " \u200B" }), false],
    ["kuralsız kaydın 81 karakterli adı", { ...S, kuralsiz: [{ ad: "a".repeat(81), adres: null }] }, false],
    ["kayıt kimliğinde rakam", k({ kayit: "kayit_1" }), false],
    ["kayıt kimliği boş", k({ kayit: "" }), false],
    ["kuralı olmayan kayıt", k({ kurallar: [] }), false],
    ["süre alanı", k({ sure: 10 }), false],
    ["bağda süre alanı", b({ deger: 10 }), false],
    ["bağın kapsamı", b({ kapsam: "TEST belgesi" }), true],
    ["81 karakterli kapsam", b({ kapsam: "a".repeat(81) }), false],
    ["boşluktan kapsam", b({ kapsam: " " }), false],
    ["kayıtta kapsam", k({ kapsam: "TEST belgesi" }), false],
    ["bozuk kural kimliği", b({ kimlik: "kvkk" }), false],
    ["bilinmeyen rol", b({ parametreler: [{ ...PRM, rol: "tam" }] }), false],
    ["parametrede fazla alan", b({ parametreler: [{ ...PRM, deger: 1 }] }), false],
    ["bozuk parametre adı", b({ parametreler: [{ ...PRM, ad: "Süre" }] }), false],
    ["dayanaksız parametre", b({ parametreler: [{ ...PRM, dayanaklar: [] }] }), false],
    ["tr:// olmayan dayanak", b({ parametreler: [{ ...PRM, dayanaklar: ["6563 m.11"] }] }), false],
    ["iki dayanaklı parametre", b({ parametreler: [{ ...PRM, dayanaklar: ["tr://kanun/99999/m1", "tr://kanun/99999/m2"] }] }), true],
    ...["ad", "rol", "dayanaklar"].map((a): [string, Json, boolean] => [`parametrede ${a} eksik`, b({ parametreler: [eksik(PRM, a)] }), false]),
    ["tr:// olmayan adres", b({ adresler: ["https://www.mevzuat.gov.tr/"] }), false],
    ["adressiz bağ", b({ adresler: [] }), true],
    ["parametresiz, suresiz: metinde", k({ kurallar: [PARAMETRESIZ], suresiz: "metinde", kanun_suresi_de_isler: true }), true],
    ["metinde, hangi açıklama belli değil", k({ kurallar: [PARAMETRESIZ], suresiz: "metinde" }), false],
    ["metinde, kanun_suresi_de_isler mantıksal değil", k({ kurallar: [PARAMETRESIZ], suresiz: "metinde", kanun_suresi_de_isler: "evet" }), false],
    ["suresiz: yok iken kanun_suresi_de_isler", k({ kurallar: [PARAMETRESIZ], suresiz: "yok", kanun_suresi_de_isler: false }), false],
    ["parametreli kayıtta kanun_suresi_de_isler", k({ kanun_suresi_de_isler: false }), false],
    ["parametresiz, suresiz: yok", k({ kurallar: [PARAMETRESIZ], suresiz: "yok" }), true],
    ["parametresiz, suresiz yazılmamış", k({ kurallar: [PARAMETRESIZ] }), false],
    ["parametresiz, bilinmeyen suresiz", k({ kurallar: [PARAMETRESIZ], suresiz: "belirsiz" }), false],
    ["parametreli, suresiz yazılmış", k({ suresiz: "metinde", kanun_suresi_de_isler: true }), false],
    ["biri parametreli, suresiz yazılmamış", k({ kurallar: [PARAMETRESIZ, BAG] }), true],
    ["biri parametreli, suresiz yazılmış", k({ kurallar: [PARAMETRESIZ, BAG], suresiz: "yok" }), false],
    ["kuralsız kaydın adresi", { ...S, kuralsiz: [{ ad: "TEST", adres: "tr://kanun/5549" }] }, true],
    ["kuralsız kaydın adresi yazılmamış", { ...S, kuralsiz: [{ ad: "TEST" }] }, false],
    ["kuralsız kayıtta fazla alan", { ...S, kuralsiz: [{ ad: "TEST", adres: null, sure: 1 }] }, false],
    ...["kayit", "ad", "kurallar"].map((a): [string, Json, boolean] => [`kayıtta ${a} eksik`, { ...S, kayitlar: [eksik(KAYIT, a)] }, false]),
    ...["kimlik", "parametreler", "adresler"].map((a): [string, Json, boolean] => [`bağda ${a} eksik`, k({ kurallar: [eksik(BAG, a)] }), false]),
    ["kuralsiz eksik", eksik(S, "kuralsiz"), false],
    ["kayitlar eksik", eksik(S, "kayitlar"), false],
    ["fazla üst alan", { ...S, notlar: [] }, false],
    ["kök dizi", [], false],
  ])("ikisi_ayni_karari_verir: %s", (_ad, belge, beklenen) => {
    expect(SaklamaSozlugu.safeParse(belge).success, "zod").toBe(beklenen);
    expect(ajvSozluk(belge), "şema").toBe(beklenen);
  });
});
