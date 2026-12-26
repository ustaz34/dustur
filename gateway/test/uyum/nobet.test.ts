// Kaynak nöbetinin saf kısmı (uyum katmanı ikinci tur, Görev 6): kanun listesi, madde karşılaştırması ve yanıtın nöbet bölümü. Ağ, D1 ve saat yok.
// Gece turu ve D1 satırı `nobet.workers.test.ts`tedir. Kanun metinleri uydurmadır; gerçek katalog yalnız sayılır ve kendi alıntılarıyla sınanır.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { uyumKontrolZarfi, YANIT_BAYT_HEDEFI } from "../../src/araclar/uyum";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { FederasyonBaglami } from "../../src/federasyon";
import { BILINEN_UYARI_ONEKLERI, BILINEN_UYARILAR, KaynakNobeti, type UyumSonucu } from "../../src/tipler";
import {
  dayanilanKanunlar,
  kanunuKarsilastir,
  NOBET_ARALIK_GUN,
  NOBET_ESKI_GUN,
  NOBET_ISTEK_AZAMI,
  NOBET_ISTEK_SURE_AZAMI_MS,
  NOBET_SURE_AZAMI_MS,
  nobetYaniti,
  okunmayanDayanaklar,
  type NobetDurumu,
} from "../../src/uyum/nobet";
import type { Katalog, Kural } from "../../src/uyum/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { DEPO_KOKU } from "./yardimci";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

const KATALOG = kurallarJson as unknown as Katalog;

// --- uydurma katalog ve kanun ------------------------------------------------------------------------------------------------------

type Dayanak = readonly [tr_uri: string, alinti: string];
const kural = (kimlik: string, dayanaklar: readonly Dayanak[], ek: { surum?: number; durum?: string; istisnalar?: readonly Dayanak[]; dogrulama?: string } = {}): Kural =>
  ({
    kimlik,
    surum: ek.surum ?? 1,
    durum: ek.durum ?? "ajan_incelemeli",
    dayanaklar: dayanaklar.map(([tr_uri, alinti]) => ({ tr_uri, alinti, dogrulama_tarihi: ek.dogrulama ?? null })),
    istisnalar: (ek.istisnalar ?? []).map(([tr_uri, alinti]) => ({ dayanak: { tr_uri, alinti, dogrulama_tarihi: ek.dogrulama ?? null }, ozet: "özet" })),
  }) as unknown as Kural;
const katalog = (...kurallar: Kural[]): Katalog => ({ katalog_surumu: "0123456789ab", kurallar });

const SAYILAR = ["bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz", "on", "on bir", "on iki", "on üç", "on dört", "on beş", "on altı", "on yedi", "on sekiz", "on dokuz", "yirmi"];
type Madde = { no: number; baslik: string; govde: string };
/** `n`inci maddenin alıntısı: maddenin ilk fıkrasında geçer. */
const alinti = (n: number): string => `${SAYILAR[n - 1]} numaralı defteri tutan işletme kaydı 15 gün içinde bildirir`;
const MADDELER: readonly Madde[] = SAYILAR.map((_, i) => {
  const n = i + 1;
  return {
    no: n,
    baslik: `Deneme başlığı ${"ABCDEFGHIJKLMNOPRSTU"[i]}[${n}]`,
    govde: `(1) ${alinti(n)}. Bildirim yazılı yapılır.[${20 + n}]\n(2) Bildirimi geciktirene 1.000 Türk lirası idari para cezası verilir; ceza otuz gün içinde ödenir. Usul yönetmelikle belirlenir.13`,
  };
});
const kanunMetni = (maddeler: readonly Madde[]): string =>
  [
    "UYDURMA DENEME KANUNU",
    ...maddeler.flatMap((m) => [m.baslik, `MADDE ${m.no}- ${m.govde}`]),
    "Yürütme[13]",
    "MADDE 21- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
  ].join("\n");
const degistir = (n: number, f: (m: Madde) => Madde | null) => (maddeler: readonly Madde[]): Madde[] => maddeler.flatMap((m) => (m.no === n ? (f(m) ?? []) : m));
const govdede = (n: number, eski: string, yeni: string) =>
  degistir(n, (m) => {
    if (!m.govde.includes(eski)) throw new Error(`m.${n}: «${eski}» yok`);
    return { ...m, govde: m.govde.replace(eski, yeni) };
  });
const uygula = (...isler: ((m: readonly Madde[]) => Madde[])[]): string => kanunMetni(isler.reduce<readonly Madde[]>((m, f) => f(m), MADDELER));

// Kesim kuralı değişse gece saklanmış izlerin hepsi «metin değişti» derdi: fasıl satırı izin içinde kalır.
test("maddenin izi, ardındaki fasıl satırıyla alınır", async () => {
  const iz = async (ardi: string): Promise<string> => (await kanunuKarsilastir(kanunMetni(MADDELER).replace("\nDeneme başlığı B[2]", `\n${ardi}\nDeneme başlığı B[2]`), DAYANAKLAR, {}))!.yeni["1"]!.iz;
  expect(await iz("İKİNCİ BÖLÜM\nHükümler")).toBe(await iz("ÜÇÜNCÜ BÖLÜM\nHükümler"));
  expect(await iz("İKİNCİ FASIL\nHükümler")).not.toBe(await iz("ÜÇÜNCÜ FASIL\nHükümler"));
});

type Izler = Parameters<typeof kanunuKarsilastir>[2];
/** Uydurma kanunun metni olmayan bir önceki okuma: her madde değişmiş görünür. */
const BASKA_IZ = { iz: "0".repeat(32), notlar: [], dipnot: 9 };
/** Her maddeye bir kural: işaretlenen kuralın adı değişen maddenin numarasıdır. */
const DENEME = katalog(...MADDELER.map((m) => kural(`deneme.madde_${m.no}`, [[`tr://kanun/9901/m${m.no}/f1`, alinti(m.no)]])));
const DAYANAKLAR = dayanilanKanunlar(DENEME).get("9901")!;
const ilkOkuma = async (): Promise<Izler> => (await kanunuKarsilastir(kanunMetni(MADDELER), DAYANAKLAR, {}))!.yeni;
const karsilastir = async (metin: string, onceki?: Izler) => {
  const s = await kanunuKarsilastir(metin, DAYANAKLAR, onceki ?? (await ilkOkuma()));
  if (s === null) throw new Error("metin okunamadı sayıldı");
  return { ...s, isaretler: Object.fromEntries(s.bulgular.map((b) => [Number(b.madde), b.neden])) };
};

// --- kanun listesi -----------------------------------------------------------------------------------------------------------------

describe("dayanılan kanunlar", () => {
  test("kanun_listesi_katalogdan_cikar", () => {
    const kanunlar = dayanilanKanunlar(KATALOG);
    expect([...kanunlar.keys()]).toEqual(["193", "213", "5411", "5651", "6102", "6493", "6502", "6563", "6698", "7545"]);
    const maddeler = [...kanunlar.values()].flat();
    expect(maddeler).toHaveLength(67);
    expect(maddeler.flatMap((m) => m.alintilar)).toHaveLength(277);
    expect(kanunlar.get("5651")!.map((m) => m.madde)).toEqual(["2", "3", "5", "6", "8", "8/A", "9"]);
    expect(okunmayanDayanaklar(KATALOG)).toBe(0);
  });

  test("istisna_dayanagi_ve_onekli_madde_de_okunur", () => {
    const k = katalog(kural("a.b", [["tr://kanun/9901/m3/f2", "asıl"]], { surum: 4, istisnalar: [["tr://kanun/9901/ek-m4", "istisna"], ["tr://kanun/9902/gecici-m1", "geçici"]] }));
    expect([...dayanilanKanunlar(k)]).toEqual([
      ["9901", [{ madde: "3", alintilar: [{ kimlik: "a.b", surum: 4, alinti: "asıl", dogrulama: null }] }, { madde: "ek 4", alintilar: [{ kimlik: "a.b", surum: 4, alinti: "istisna", dogrulama: null }] }]],
      ["9902", [{ madde: "geçici 1", alintilar: [{ kimlik: "a.b", surum: 4, alinti: "geçici", dogrulama: null }] }]],
    ]);
  });

  test("taslak_kural_okunmaz", () => {
    const vergiTaslak = { ...KATALOG, kurallar: KATALOG.kurallar.map((k) => (k.dayanaklar.some((d) => d.tr_uri.startsWith("tr://kanun/213/")) ? { ...k, durum: "taslak" as const } : k)) };
    expect([KATALOG, vergiTaslak].map((k) => dayanilanKanunlar(k).has("213"))).toEqual([true, false]);
    expect(dayanilanKanunlar(katalog(kural("a.taslak", [["tr://kanun/9901/m1", "x"]], { durum: "taslak" }), kural("a.tanimsiz", [["tr://kanun/9901/m1", "x"]], { durum: "yeni_durum" }))).size).toBe(0);
  });

  test("kanun_disi_dayanak_sayilir_okunmaz", () => {
    const k = katalog(
      kural("a.b", [["tr://kanun/9901/m1", "x"], ["tr://yonetmelik/40863/m4", "y"], ["tr://kanun/9902", "maddesiz"]], { istisnalar: [["tr://teblig/24038/m12", "z"]] }),
      kural("a.taslak", [["tr://yonetmelik/40863/m4", "y"]], { durum: "taslak" }),
    );
    expect([...dayanilanKanunlar(k).keys()]).toEqual(["9901"]);
    expect(okunmayanDayanaklar(k)).toBe(3);
  });
});

// --- karşılaştırma -----------------------------------------------------------------------------------------------------------------

/** Bütün dipnotlar bir kaydı: kanunun başına yeni bir dipnot eklenince olan budur. */
const dipnotKaydir = (metin: string): string => metin.replace(/\[(\d+)\]/g, (_, n: string) => `[${Number(n) + 1}]`).replaceAll("belirlenir.13", "belirlenir.14");

describe("kanunuKarsilastir", () => {
  test("ilk_okumada_yalniz_alinti_bakilir", async () => {
    const s = await karsilastir(uygula(govdede(4, "15 gün", "20 gün")), {});
    expect(s.isaretler).toEqual({ 4: "alinti_yok" });
    expect(Object.keys(s.yeni)).toHaveLength(20);
    for (const kayit of Object.values(s.yeni)) expect(kayit!.iz).toMatch(/^[0-9a-f]{32}$/);
  });

  test("degistirilen_on_madde_isaretlenir_degismeyen_on_isaretlenmez", async () => {
    const metin = uygula(
      govdede(1, "15 gün", "20 gün"), // alıntının içindeki süre
      govdede(3, "otuz gün", "kırk gün"), // alıntının dışındaki süre
      govdede(5, "1.000", "2.000"),
      degistir(7, (m) => ({ ...m, govde: `${m.govde}\n(3) (Ek: 1/2/2027-9999/1 md.) Kayıt on yıl saklanır.` })),
      govdede(9, " Bildirim yazılı yapılır.", ""),
      degistir(11, (m) => ({ ...m, govde: "(Mülga: 1/2/2027-9999/2 md.)" })),
      degistir(13, () => null), // madde metinden kalktı
      govdede(15, "yönetmelikle", "tebliğle"),
      govdede(17, "ceza otuz gün içinde ödenir", "ceza otuz gün içinde ödenir[31]"), // iptal kararı önce dipnotla duyurulur
      degistir(19, (m) => ({ ...m, baslik: "Bambaşka bir başlık", govde: m.govde.replace("yazılı", "elektronik ortamda") })), // m.18'in altındaki başlık da değişir
    );
    const s = await karsilastir(metin);
    expect(s.isaretler).toEqual({
      1: "alinti_yok",
      3: "metin_degisti",
      5: "metin_degisti",
      7: "metin_degisti",
      9: "metin_degisti",
      11: "alinti_yok",
      13: "madde_yok",
      15: "metin_degisti",
      17: "metin_degisti",
      19: "metin_degisti",
    });
    expect(s.bicimDegisikligi).toBe(false);
    expect(s.bulgular.map((b) => b.kimlik)).toEqual(s.bulgular.map((b) => `deneme.madde_${b.madde}`));
  });

  test("alinti_kaybolursa_alinti_yok", async () => {
    expect((await karsilastir(uygula(govdede(2, "kaydı", "defteri")))).isaretler).toEqual({ 2: "alinti_yok" });
    // alıntı başka maddeye taşındıysa kuralın gösterdiği maddede yoktur
    expect((await karsilastir(uygula(govdede(2, alinti(2), "Bu fıkra taşınmıştır"), govdede(6, "Bildirim yazılı yapılır", `${alinti(2)}. Bildirim yazılı yapılır`)))).isaretler).toEqual({ 2: "alinti_yok", 6: "metin_degisti" });
  });

  test("alinti_sozcuk_sinirinda_aranir", async () => {
    const [ilk] = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m1", "numaralı defteri tutan işletme kaydı 5 gün içinde"]]))).values();
    expect((await kanunuKarsilastir(kanunMetni(MADDELER), ilk!, {}))!.bulgular.map((b) => b.neden)).toEqual(["alinti_yok"]); // metinde «15 gün» var
  });

  test("madde_yoksa_madde_yok", async () => {
    const s = await karsilastir(uygula(degistir(8, () => null)));
    expect(s.isaretler).toEqual({ 8: "madde_yok" });
    expect(s.yeni["8"]).toEqual((await ilkOkuma())["8"]); // eski iz durur: madde değişmiş olarak dönerse «metin değişti» görülür
  });

  test("dayanilan_maddelerin_hicbiri_yoksa_metin_okunmamis_sayilir", async () => {
    expect(await kanunuKarsilastir("Hizmet geçici olarak kullanılamıyor.", DAYANAKLAR, {})).toBeNull();
    expect(await kanunuKarsilastir("BAŞKA BİR KANUN\nMADDE 77- (1) Başka bir hüküm.\nMADDE 78- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", DAYANAKLAR, await ilkOkuma())).toBeNull();
  });

  test("yurutme_maddesi_gorulmeyen_metin_yarimdir_okunmamis_sayilir", async () => {
    const tam = kanunMetni(MADDELER);
    for (const pay of [0.25, 0.5, 0.75, 0.9]) expect(await kanunuKarsilastir(tam.slice(0, Math.floor(tam.length * pay)), DAYANAKLAR, await ilkOkuma()), String(pay)).toBeNull();
  });

  test("taramasi_yarida_kalan_metin_okunmamis_sayilir", async () => {
    // yürütme maddesi görülmüş ama başlık sınırı (100.000) aşılmış: aranan madde taranmayan kısımda olabilir, «madde yok» denemez
    const metin = `${kanunMetni(MADDELER)}\n${"MADDE 1- (1) Cetvel satırı.\n".repeat(100_001)}EK MADDE 4- (1) Aranan hüküm.`;
    const [ek] = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m1", alinti(1)], ["tr://kanun/9901/ek-m4", "Aranan hüküm"]]))).values();
    expect(await kanunuKarsilastir(metin, ek!, {})).toBeNull();
  });

  test("islenecek_boyutu_asan_metin_okunmamis_sayilir", async () => {
    expect(await kanunuKarsilastir(`${kanunMetni(MADDELER)}\n${"x".repeat(8_000_000)}`, DAYANAKLAR, await ilkOkuma())).toBeNull();
  });

  test("yurutme_maddesinin_ardindaki_liste_maddeye_yazilmaz", async () => {
    // dipnot açıklamaları ve işlenemeyen hükümler kanunun son maddesinden sonra gelir
    const [son] = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m21", "Bu Kanun hükümlerini Cumhurbaşkanı yürütür"]]))).values();
    const metin = (liste: string) => `${kanunMetni(MADDELER)}\n${liste}`;
    const temel = (await kanunuKarsilastir(metin("[13] 1/2/2020 tarihli ve 7999 sayılı Kanunla eklenmiştir."), son!, {}))!.yeni;
    expect((await kanunuKarsilastir(metin("[13] Başka bir açıklama.\n[14] Yeni açıklama."), son!, temel))!.bulgular).toEqual([]);
  });

  test("alinti_durur_metin_degisirse_metin_degisti", async () => {
    const s = await karsilastir(uygula(govdede(10, "yazılı yapılır", "noter eliyle yapılır")));
    expect(s.isaretler).toEqual({ 10: "metin_degisti" });
    expect(s.yeni["10"]!.iz).not.toBe((await ilkOkuma())["10"]!.iz);
    expect((await karsilastir(uygula(govdede(10, "yazılı yapılır", "noter eliyle yapılır")), s.yeni)).isaretler).toEqual({}); // yeni metin temel alındı
  });

  test("ayni_maddeye_dayanan_her_kural_isaretlenir", async () => {
    const [ortak] = dayanilanKanunlar(katalog(kural("a.bir", [["tr://kanun/9901/m1", alinti(1)]]), kural("a.iki", [["tr://kanun/9901/m1/f2", "idari para cezası verilir"], ["tr://kanun/9901/m2", alinti(2)]]))).values();
    const temel = (await kanunuKarsilastir(kanunMetni(MADDELER), ortak!, {}))!.yeni;
    const s = (await kanunuKarsilastir(uygula(govdede(1, "15 gün", "20 gün")), ortak!, temel))!;
    expect(s.bulgular.map((b) => [b.kimlik, b.neden])).toEqual([["a.bir", "alinti_yok"], ["a.iki", "metin_degisti"]]);
  });

  test("yalniz_bosluk_ve_tirnak_farki_degisiklik_degil", async () => {
    const tirnakli = (acan: string, kapatan: string) => uygula(govdede(3, "yönetmelikle", `${acan}Usul Yönetmeliği${kapatan} ile`));
    const temel = (await kanunuKarsilastir(tirnakli('"', '"'), DAYANAKLAR, {}))!.yeni;
    const tarihli = (tarih: string) => uygula(govdede(3, "Usul", `(Ek: ${tarih}-7333/3 md.) Usul`));
    const tarihTemel = (await kanunuKarsilastir(tarihli("6/2/2019"), DAYANAKLAR, {}))!.yeni;
    for (const yazim of ["06/02/2019", "6/02/2019", "06/2/2019"]) expect((await karsilastir(tarihli(yazim), tarihTemel)).isaretler, yazim).toEqual({});
    expect((await karsilastir(tarihli("6/3/2019"), tarihTemel)).isaretler).toEqual({ 3: "metin_degisti" });
    const ayni = tirnakli("“", "”").replaceAll("\n(2)", "\n\n (2)").replaceAll("1.000 Türk", "1.000\u00a0Türk").replaceAll("MADDE 5- ", "Madde 5 – ");
    expect((await karsilastir(ayni, temel)).isaretler).toEqual({});
  });

  test("sonraki_maddenin_basligi_onceki_maddeye_yazilmaz", async () => {
    const yeniBaslik = uygula(degistir(6, (m) => ({ ...m, baslik: "Yeni bir ad[6]" })), degistir(12, (m) => ({ ...m, baslik: `İKİNCİ BÖLÜM\nAraya giren bölüm\n${m.baslik}` })));
    expect((await karsilastir(yeniBaslik)).isaretler).toEqual({});
  });
});

describe("alıntı", () => {
  const nedenler = async (metin: string, ...alintilar: string[]) => {
    const [maddeler] = dayanilanKanunlar(katalog(kural("a.b", alintilar.map((a) => ["tr://kanun/9901/m5", a] as const)))).values();
    return (await kanunuKarsilastir(metin, maddeler!, { 5: BASKA_IZ }))!.bulgular.map((b) => b.neden);
  };

  test("alinti_sayinin_icinde_bulunmus_sayilmaz", async () => {
    // maddede «15 gün içinde bildirir» yazıyor
    expect(await nedenler(kanunMetni(MADDELER), "15 gün içinde bildirir")).toEqual(["metin_degisti"]);
    expect(await nedenler(kanunMetni(MADDELER), "5 gün içinde bildirir")).toEqual(["alinti_yok"]);
    expect(await nedenler(kanunMetni(MADDELER), "15 gün içinde bildir")).toEqual(["alinti_yok"]);
  });

  test("alintinin_icindeki_tarihin_yazimi_alintiyi_dusurmez", async () => {
    const metin = (tarih: string) => uygula(govdede(5, "Usul", `${tarih} tarihli ve 7333 sayılı Kanundaki usul`));
    for (const [maddede, alintida] of [["6/2/2019", "06/02/2019"], ["06/02/2019", "6/2/2019"]] as const) expect(await nedenler(metin(maddede), `${alintida} tarihli ve 7333 sayılı`), maddede).toEqual(["metin_degisti"]);
    expect(await nedenler(metin("6/2/2019"), "7/2/2019 tarihli ve 7333 sayılı")).toEqual(["alinti_yok"]);
  });

  test("ayni_maddeden_iki_alintinin_biri_kaybolursa_neden_alinti_yok", async () => {
    const [duran, kaybolan] = ["15 gün içinde bildirir", "20 gün içinde bildirir"];
    expect(await nedenler(kanunMetni(MADDELER), duran!, kaybolan!)).toEqual(["alinti_yok"]);
    expect(await nedenler(kanunMetni(MADDELER), kaybolan!, duran!)).toEqual(["alinti_yok"]);
  });
});

describe("dipnot numarası", () => {
  test("butun_dipnotlar_kayarsa_hicbir_madde_degismis_sayilmaz", async () => {
    const kaymis = dipnotKaydir(kanunMetni(MADDELER));
    expect(kaymis).toContain("yapılır.[22]");
    const s = await karsilastir(kaymis);
    expect(s.isaretler).toEqual({});
    expect(s.bicimDegisikligi).toBe(false); // «biçim değişikliği» diye geçiştirilmedi: izler aynı
    expect(s.yeni).toEqual(await ilkOkuma());
  });

  test("alintinin_icindeki_dipnot_numarasi_alintiyi_dusurmez", async () => {
    const dipnotlu = uygula(govdede(1, "işletme kaydı", "işletme (…)[7] kaydı"));
    expect((await karsilastir(dipnotlu, {})).isaretler).toEqual({});
    const [alintida] = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m1", "defteri tutan işletme (…)[6] kaydı 15 gün içinde"]]))).values();
    expect((await kanunuKarsilastir(dipnotlu, alintida!, {}))!.bulgular).toEqual([]);
  });

  test("eklenen_kalkan_ve_yer_degistiren_dipnot_degisikliktir", async () => {
    const s = await karsilastir(uygula(govdede(2, "verilir;", "verilir;[30]"), govdede(4, "[24]", ""), govdede(6, "yapılır.[26]\n(2) Bildirimi", "yapılır.\n(2) Bildirimi[26]")));
    expect(s.isaretler).toEqual({ 2: "metin_degisti", 4: "metin_degisti", 6: "metin_degisti" });
  });

  test("gercek_sayi_degisikligi_yutulmaz", async () => {
    const degisimler: readonly (readonly [string, string])[] = [
      ["otuz gün", "20 gün"],
      ["1.000", "1.500"],
      ["(2) Bildirimi", "(3) Bildirimi"],
      ["Türk lirası", "Türk lirası (%5)"],
    ];
    for (const [eski, yeni] of degisimler) expect((await karsilastir(uygula(govdede(5, eski, yeni)))).isaretler, `${eski} → ${yeni}`).toEqual({ 5: "metin_degisti" });
    // alıntının içindeki «15 gün» → «20 gün», aynı gece bütün dipnotlar kaymışken
    expect((await karsilastir(dipnotKaydir(uygula(govdede(5, "15 gün", "20 gün"))))).isaretler).toEqual({ 5: "alinti_yok" });
  });

  test("kaldirilan_sayinin_yerine_konan_dipnot_o_sayi_sanilmaz", async () => {
    // «Dava 15 gün içinde» → «Dava (…)[18] gün içinde»: 18, üç kaymış 15 gibi görünür
    const dava = (sure: string) => uygula(govdede(5, "Usul", `Dava ${sure} gün içinde açılır. Usul`));
    const temel = (await kanunuKarsilastir(dava("15"), DAYANAKLAR, {}))!.yeni;
    for (const yeni of ["(…)[18]", "(…)[15]", "[15]", "(...)[16]", "15[16]", "(…)"]) expect((await karsilastir(dava(yeni), temel)).isaretler, yeni).toEqual({ 5: "metin_degisti" });
  });

  test("ayracli_sure_dipnot_sanilmaz", async () => {
    // [oncesi, sonrasi]: `[n]` araya konur; yazım dipnota benzese de ardında söz varsa sayı metindir
    const yazimlar: readonly (readonly [string, string])[] = [["Süre: ", " gün"], ["Süre:", " gün"], ["Süre ", " gün"], ["Süre", " gün"], ["Süre, ", " gündür"], ["Oran: ", " (yüzde)"], ["Oran ", "%"]];
    for (const [once, sonra] of yazimlar) {
      const metin = (n: number) => uygula(govdede(5, "Usul", `${once}[${n}]${sonra}. Usul`));
      const temel = (await kanunuKarsilastir(metin(15), DAYANAKLAR, {}))!.yeni;
      expect((await karsilastir(metin(20), temel)).isaretler, `${once}[15]${sonra}`).toEqual({ 5: "metin_degisti" });
    }
    const [alintida] = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m5", "Süre: [15] gün olarak uygulanır"]]))).values();
    expect((await kanunuKarsilastir(uygula(govdede(5, "Usul", "Süre: [20] gün olarak uygulanır. Usul")), alintida!, {}))!.bulgular.map((b) => b.neden)).toEqual(["alinti_yok"]);
  });

  /** Beşinci maddeye `cumle` konur; `eski`den `yeni`ye geçince madde değişmiş mi? */
  const cumleDegisti = async (eski: string, yeni: string): Promise<boolean> => {
    const metin = (cumle: string) => uygula(govdede(5, "Usul", `${cumle} Usul`));
    const temel = (await kanunuKarsilastir(metin(eski), DAYANAKLAR, {}))!.yeni;
    const { isaretler } = await karsilastir(metin(yeni), temel);
    expect([{}, { 5: "metin_degisti" }]).toContainEqual(isaretler);
    return "5" in isaretler;
  };

  // Aşağıdaki üç sınamanın örnekleri hesap şeridinin `hesap/madde-izi.test.ts` dosyasındakilerdir: iki yöntem ayrı, beklenen davranış aynıdır
  test("kaldirilan_ibarenin_ardindaki_dipnot_kaldirilan_sayi_sayilmaz", async () => {
    const ciftler: readonly (readonly [string, string])[] = [
      ["Dava 15 gün içinde açılır.", "Dava (…)[18] gün içinde açılır."],
      ["En geç 2 ayda bir yapılır.", "En geç (…)[5] ayda bir yapılır."],
      ["Cezanın 2 katı uygulanır.", "Cezanın (...)[5] katı uygulanır."],
      ["Kanunun 13, 20 ve 21 inci maddeleri", "Kanunun (…)[8], 20 ve 21 inci maddeleri"],
      ["Kanunun 13, 20 ve 21 inci maddeleri", "Kanunun (…),[8] 20 ve 21 inci maddeleri"],
      ["Cezanın %25 oranında", "Cezanın %(…)[30] oranında"],
      ["Üyelerden 5 kişi", "Üyelerden ( … ) [3] kişi"],
      ["Üyelerden 3, 9 kişi", "Üyelerden (…)[3] [7] kişi"],
      ["En geç 15 gün içinde açılır.", "En geç[18] (…) gün içinde açılır."],
      ["Cezanın 2 katı uygulanır.", "Cezanın[5]( ... ) katı uygulanır."],
      ["Üyelerden 5, 12 kişi", "Üyelerden[8], [12] (…) kişi"],
    ];
    for (const [eski, yeni] of ciftler) expect(await cumleDegisti(eski, yeni), yeni).toBe(true);
    // yerinde sayı durabilecek im yalnız kaymışsa da «değişti» denir
    expect(await cumleDegisti("Dava (…)[18] gün içinde açılır.", "Dava (…)[19] gün içinde açılır.")).toBe(true);
    expect(await cumleDegisti("En geç[18] (…) gün içinde açılır.", "En geç[19] (…) gün içinde açılır.")).toBe(true);
    expect(await cumleDegisti("Kanunun (…),[8] 20 ve 21 inci maddeleri", "Kanunun (…),[9] 20 ve 21 inci maddeleri")).toBe(true);
    // ardında birim ya da sayı yoksa im dipnottur
    expect(await cumleDegisti("Kurum (…)[18] halinde başvurur.", "Kurum (…)[19] halinde başvurur.")).toBe(false);
  });

  test("yerinde_sayi_durabilecek_ayrac_dipnot_sayilmaz", async () => {
    const birimler = ["gün", "günü", "günlük", "iş günü", "işgünü", "hafta", "haftalık", "ay", "ayda", "aylık", "yıl", "yıllık", "sene", "senelik", "saat", "saatinde", "dakika", "dakikalık"];
    const cumleler = [
      ...birimler.flatMap((b) => [(n: number) => `Süre: [${n}] ${b} uygulanır.`, (n: number) => `Süre.[${n}] ${b} uygulanır.`]),
      (n: number) => `Kurul [${n}] üyeden oluşur.`,
      (n: number) => `(En çok) [${n}] gün`,
      (n: number) => `Süre onbeş ([${n}]) gündür.`,
      (n: number) => `Süre onbeş ( [${n}] ) gündür.`,
      (n: number) => `Oran %[${n}] olur.`,
      (n: number) => `Oran %[${n}].`,
    ];
    for (const c of cumleler) {
      expect(await cumleDegisti(c(15), c(20)), c(20)).toBe(true);
      expect(await cumleDegisti(c(15), c(15)), c(15)).toBe(false);
    }
  });

  test("sure_maddelerinin_dipnotlari_kayinca_ayni_kalir", async () => {
    const madde = (k: number) => [`günleridir.[${21 + k}] [${22 + k}]`, `başvurulamaz. [${31 + k}]`, `temyiz edilebilir:[${34 + k}][${35 + k}]`, `devam ederler.[${50 + k}]`, `ilişkin olarak;[${53 + k}]`, `birlikte müteselsilen,[${54 + k}]`, `kesilmez.[${55 + k}]`, "Aylık ödeme günlük faiz doğurur."].join("\n");
    for (const k of [1, -1, 10, -10, 40]) expect(await cumleDegisti(madde(0), madde(k)), String(k)).toBe(false);
  });

  test("kanunlarda_gorulen_dipnot_yazimlari_taninir", async () => {
    // yerel görüntüdeki yazımlar: numara kayınca madde aynı sayılır
    const yazimlar = ["yetkilidir.[6]\n", "sorumludur. [6]\n", "müteselsilen,[6]\n", "Bakanlığını, [6]\n", "olarak;[6]\n", "aranır:[6]\n", "(…)[6] halinde ", "9999/12 md.) [6]\n", "etmek,[6][7]\n", "yapılır.[6] (Ek: 1/2/2020) ", "Cumhurbaşkanı[6], ", "zorundadır.6[7]\n", "yetkilidir.[6] [7]\n"];
    for (const y of yazimlar) {
      const metin = (kayma: number) => uygula(govdede(5, "Usul", `Kurum ${y.replace(/\[(\d)\]/g, (_, n: string) => `[${Number(n) + kayma}]`).replace("dır.6", `dır.${6 + kayma}`)}Usul`));
      const temel = (await kanunuKarsilastir(metin(0), DAYANAKLAR, {}))!.yeni;
      expect((await karsilastir(metin(1), temel)).isaretler, JSON.stringify(y)).toEqual({});
    }
  });

  test("ayracsiz_numara_ancak_kanunda_dipnotsa_sayilmaz", async () => {
    const metin = (n: number) => uygula(govdede(5, "belirlenir.13", `belirlenir.${n}`));
    const temel = (await kanunuKarsilastir(metin(14), DAYANAKLAR, {}))!.yeni;
    expect((await karsilastir(metin(15), temel)).isaretler).toEqual({}); // [14] ve [15] kanunda var
    expect((await karsilastir(metin(77), temel)).isaretler).toEqual({ 5: "metin_degisti" }); // 77 numaralı dipnot yok
    for (const kisaltma of ["No.", "md.", "mad."]) {
      const sayili = (n: number) => uygula(govdede(5, "belirlenir.13", `belirlenir. Bkz. RG ${kisaltma}${n}`));
      expect((await karsilastir(sayili(15), (await kanunuKarsilastir(sayili(14), DAYANAKLAR, {}))!.yeni)).isaretler, kisaltma).toEqual({ 5: "metin_degisti" });
    }
  });
});

describe("biçim değişikliği", () => {
  /** İlk `n` maddenin ikinci fıkrası, alıntıya dokunmadan değişir. */
  const ilkMaddeler = (n: number) => Array.from({ length: n }, (_, i) => govdede(i + 1, "Usul yönetmelikle", "Usul ve esaslar yönetmelikle"));

  test("yaridan_cok_madde_ve_alintilar_yerindeyse_bicim_degisikligi", async () => {
    const s = await karsilastir(uygula(...ilkMaddeler(11)));
    expect(s.bicimDegisikligi).toBe(true);
    expect(s.bulgular).toEqual([]);
    expect(s.degisen).toBe(11);
    expect(s.yeni["1"]!.iz).not.toBe((await ilkOkuma())["1"]!.iz); // yeni metin temel alınır
    const yarisi = await karsilastir(uygula(...ilkMaddeler(10)));
    expect(yarisi.bicimDegisikligi).toBe(false);
    expect(Object.keys(yarisi.isaretler)).toHaveLength(10);
  });

  test("ucten_az_madde_bicim_degisikligi_sayilmaz", async () => {
    const iki = DAYANAKLAR.slice(0, 2);
    const temel = (await kanunuKarsilastir(kanunMetni(MADDELER), iki, {}))!.yeni;
    const s = (await kanunuKarsilastir(uygula(...ilkMaddeler(2)), iki, temel))!;
    expect([s.bicimDegisikligi, s.bulgular.length]).toEqual([false, 2]);
    const uc = DAYANAKLAR.slice(0, 3);
    const ucTemel = (await kanunuKarsilastir(kanunMetni(MADDELER), uc, {}))!.yeni;
    expect((await kanunuKarsilastir(uygula(...ilkMaddeler(3)), uc, ucTemel))!.bicimDegisikligi).toBe(true);
  });

  test("bicim_degisikliginde_kaybolan_alinti_yine_isaretlenir", async () => {
    const s = await karsilastir(uygula(...ilkMaddeler(15), govdede(18, "15 gün", "20 gün")));
    expect(s.bicimDegisikligi).toBe(false);
    expect(s.isaretler[18]).toBe("alinti_yok");
    expect(Object.keys(s.isaretler)).toHaveLength(16); // alıntılardan biri kayıpsa öbür değişiklikler de «biçim» diye geçilmez
    expect((await karsilastir(uygula(...ilkMaddeler(15), degistir(18, () => null)))).isaretler[18]).toBe("madde_yok");
  });
});

describe("toplu değişiklik", () => {
  /** İlk on bir maddenin (yarıdan çoğu) ikinci fıkrası değişir; `n`inci maddeninki `ozel` ile. */
  const toplu = (n: number, ozel: string, oteki = "Usul ve esaslar yönetmelikle") => uygula(...Array.from({ length: 11 }, (_, i) => govdede(i + 1, "Usul yönetmelikle", i + 1 === n ? ozel : oteki)));
  /** Önceki okumada her maddede eski bir değişiklik notu var. */
  const ESKI_NOT = "(Ek: 6/2/2014-6518/85 md.) ";
  const notlu = (metin: string) => metin.replaceAll("Usul", `${ESKI_NOT}Usul`);

  test("tek_kanunun_cok_maddeye_dokunmasi_bicim_degisikligi_sayilmaz", async () => {
    // 6518 sayılı Kanun 5651'in dayanılan 7 maddesinden 6'sına, 6111 sayılı Kanun 5411'in 4'üne dokunmuştu
    const s = await karsilastir(toplu(0, "", "(Ek cümle: 1/2/2027-9999/3 md.) Süre iki kat uygulanır. Usul yönetmelikle"));
    expect(s.bicimDegisikligi).toBe(false);
    expect(s.isaretler).toEqual(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 1, "metin_degisti"])));
  });

  test("degisen_maddelerin_tek_birine_yeni_not_gelmesi_yeter", async () => {
    const yeniNotlar = [
      "(Değişik: 1/2/2027-9999/3 md.) Usul yönetmelikle",
      "(Mülga ikinci cümle: 01.02.2027 – 9999/3 md.) Usul yönetmelikle",
      "(Değişik: 1/2/2027-KHK-799/3 md.) Usul yönetmelikle",
      "(Mülga: 1/2/2027/KHK/799/3 md.) Usul yönetmelikle",
      "(İptal cümle: Anayasa Mahkemesi’nin 1/2/2027 tarihli ve E.: 2026/14, K.: 2027/5 sayılı Kararı ile.) Usul yönetmelikle",
      "(İptal: Anayasa Mahkemesinin 1/2/2027 Tarihli ve E : 2026/14, K : 2027/5 Sayılı Kararı ile) Usul yönetmelikle",
      "Usul[31] yönetmelikle", // ibare değişikliği maddede çoğu kez yalnız dipnotla görünür
      "(…)[31] yönetmelikle",
    ];
    const temel = (await kanunuKarsilastir(notlu(kanunMetni(MADDELER)), DAYANAKLAR, {}))!.yeni;
    for (const ozel of yeniNotlar) {
      const s = await karsilastir(notlu(toplu(4, ozel)), temel);
      expect([s.bicimDegisikligi, Object.keys(s.isaretler).length], ozel).toEqual([false, 11]);
    }
  });

  test("yeni_not_getirmeyen_farkli_yazim_bicim_degisikligidir", async () => {
    const temel = (await kanunuKarsilastir(notlu(kanunMetni(MADDELER)), DAYANAKLAR, {}))!.yeni;
    // notun yazımı değişir, dipnot numaraları kayar, dipnotlar düşer: yeni çift yok
    for (const [ad, f] of [
      ["yazım", (m: string) => m.replaceAll(ESKI_NOT, "(Ek fıkra: 06.02.2014 - 6518/85. md) ")],
      ["dipnot kayması", dipnotKaydir],
      ["dipnotsuz", (m: string) => m.replace(/\[\d+\]/g, "")],
      ["not düşmüş", (m: string) => m.replaceAll(ESKI_NOT, "")],
    ] as const) {
      const s = await karsilastir(f(notlu(toplu(0, ""))), temel);
      expect([s.bicimDegisikligi, s.bulgular], ad).toEqual([true, []]);
    }
  });

  test("yarinin_altinda_yeni_not_olagan_isarettir_eski_not_bicimi_bozmaz", async () => {
    const s = await karsilastir(uygula(govdede(2, "Usul", "(Ek: 1/2/2027-9999/3 md.) Usul")));
    expect(s.isaretler).toEqual({ 2: "metin_degisti" });
    expect(s.yeni["2"]!.notlar).toEqual(["1/2/2027-9999"]);
  });
});

describe("yeni doğrulanmış kural", () => {
  const maddeler = (dogrulama: string, alintisi = alinti(5)) => dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m5", alintisi]], { dogrulama }))).get("9901")!;
  const nedenler = async (metin: string, m: ReturnType<typeof maddeler>, sonOkuma: string | null) => (await kanunuKarsilastir(metin, m, await ilkOkuma(), sonOkuma))!.bulgular.map((b) => b.neden);
  const degisen = () => uygula(govdede(5, "otuz gün", "kırk gün"));

  test("onceki_okumadan_sonra_dogrulanan_kurala_metin_degisti_denmez", async () => {
    expect(await nedenler(degisen(), maddeler("2027-01-15"), "2027-01-13")).toEqual([]);
    for (const [dogrulama, sonOkuma] of [["2027-01-13", "2027-01-13"], ["2026-12-15", "2027-01-13"], ["2027-01-15", null]] as const) expect(await nedenler(degisen(), maddeler(dogrulama), sonOkuma), `${dogrulama} ${sonOkuma}`).toEqual(["metin_degisti"]);
  });

  test("yeni_dogrulanan_kuralin_kaybolan_alintisi_yine_isaretlenir", async () => {
    expect(await nedenler(degisen(), maddeler("2027-01-15", "maddede olmayan söz"), "2027-01-13")).toEqual(["alinti_yok"]);
    const iki = dayanilanKanunlar(katalog(kural("a.b", [["tr://kanun/9901/m5", alinti(5)], ["tr://kanun/9901/m6", alinti(6)]], { dogrulama: "2027-01-15" }))).get("9901")!;
    expect(await nedenler(uygula(degistir(5, () => null)), iki, "2027-01-13")).toEqual(["madde_yok"]);
  });

  test("ayni_maddede_eski_dogrulanan_kural_isaretlenir", async () => {
    const ikisi = dayanilanKanunlar(katalog(kural("a.eski", [["tr://kanun/9901/m5", alinti(5)]], { dogrulama: "2026-12-15" }), kural("a.yeni", [["tr://kanun/9901/m5", alinti(5)]], { dogrulama: "2027-01-15" }))).get("9901")!;
    expect((await kanunuKarsilastir(degisen(), ikisi, await ilkOkuma(), "2027-01-13"))!.bulgular.map((b) => b.kimlik)).toEqual(["a.eski"]);
  });
});

// --- yanıt -------------------------------------------------------------------------------------------------------------------------

const KANUNLAR = [...dayanilanKanunlar(KATALOG).keys()];
const SIMDI = Date.parse("2027-01-20T09:00:00.000Z");
const KAYITSIZ = { mevzuat_id: null, kunye_gunu: null, son_okuma: null, bicim: null, maddeler: {} };
const durum = (son: string | null | Record<string, string | null>, degisenler: NobetDurumu["degisenler"] = {}): NobetDurumu => ({
  surum: 1,
  kanunlar: Object.fromEntries(KANUNLAR.map((no) => [no, { ...KAYITSIZ, mevzuat_id: "1", son_okuma: typeof son === "object" && son !== null ? (no in son ? son[no]! : "2027-01-19") : son }])),
  degisenler,
});
const [K1, K2] = KATALOG.kurallar.filter((k) => k.durum !== "taslak") as [Kural, Kural];
const DONEN = [K1, K2].map((k) => ({ kimlik: k.kimlik, surum: k.surum }));
const isaret = (k: Kural, ek: Partial<NobetDurumu["degisenler"][string]> = {}) => ({ [k.kimlik]: { kural_surumu: k.surum, maddeler: { "6698 m.9": { neden: "metin_degisti" as const, onceki_iz: null } }, ilk_gorulme: "2027-01-05", ...ek } });

describe("nobetYaniti", () => {
  test("on_dort_gunde_guncel_on_besinci_gunde_degil", () => {
    expect(NOBET_ESKI_GUN).toBe(14);
    const guncel = nobetYaniti({ durum: durum("2027-01-06"), simdi: SIMDI }, DONEN);
    expect(guncel.kaynak_nobeti).toEqual({ durum: "guncel", son_denetim: "2027-01-06", degisen: [] });
    expect(guncel.uyarilar).toEqual([]);
    const eski = nobetYaniti({ durum: durum("2027-01-05"), simdi: SIMDI }, DONEN);
    expect(eski.kaynak_nobeti).toEqual({ durum: "guncel_degil", son_denetim: "2027-01-05", degisen: [] });
    expect(eski.uyarilar).toEqual(["nobet_guncel_degil"]);
    expect(BILINEN_UYARILAR).toContain(eski.uyarilar[0]);
    // gün İstanbul takvimine göre sayılır: UTC'de hâlâ 20 Ocak
    expect(nobetYaniti({ durum: durum("2027-01-06"), simdi: Date.parse("2027-01-20T21:30:00.000Z") }, DONEN).kaynak_nobeti?.durum).toBe("guncel_degil");
  });

  test("en_eski_kanunun_tarihi_esas", () => {
    const s = nobetYaniti({ durum: durum({ "6493": "2027-01-02", "6698": "2027-01-10" }), simdi: SIMDI }, DONEN);
    expect(s.kaynak_nobeti).toMatchObject({ durum: "guncel_degil", son_denetim: "2027-01-02" });
    expect(nobetYaniti({ durum: durum({ "6493": "2027-01-08" }), simdi: SIMDI }, DONEN).kaynak_nobeti).toMatchObject({ durum: "guncel", son_denetim: "2027-01-08" });
  });

  test("hic_okunmamis_ya_da_satirda_olmayan_kanun_guncel_degil", () => {
    expect(nobetYaniti({ durum: durum({ "6493": null }), simdi: SIMDI }, DONEN).kaynak_nobeti).toEqual({ durum: "guncel_degil", son_denetim: null, degisen: [] });
    const eksik = durum("2027-01-19"); // katalog büyüdü, yeni kanun daha okunmadı
    delete eksik.kanunlar["7545"];
    expect(nobetYaniti({ durum: eksik, simdi: SIMDI }, DONEN).kaynak_nobeti).toMatchObject({ durum: "guncel_degil", son_denetim: null });
    const fazla = durum("2027-01-19"); // artık dayanılmayan kanunun eski kaydı tarihi geri çekmez
    fazla.kanunlar["9901"] = { ...KAYITSIZ, son_okuma: "2020-01-01" };
    expect(nobetYaniti({ durum: fazla, simdi: SIMDI }, DONEN).kaynak_nobeti).toMatchObject({ durum: "guncel", son_denetim: "2027-01-19" });
  });

  test("satir_yoksa_guncel_degil", () => {
    const s = nobetYaniti({ durum: null, simdi: SIMDI }, DONEN);
    expect(s.kaynak_nobeti).toEqual({ durum: "guncel_degil", son_denetim: null, degisen: [] });
    expect(s.uyarilar).toEqual(["nobet_guncel_degil"]);
    expect(s.notlar).toHaveLength(1);
  });

  test("surumu_artan_kuralin_isareti_duser", () => {
    const o = { durum: durum("2027-01-19", isaret(K1)), simdi: SIMDI };
    const once = nobetYaniti(o, DONEN);
    expect(once.kaynak_nobeti!.degisen).toEqual([{ kimlik: K1.kimlik, maddeler: ["6698 m.9"], neden: "metin_degisti", ilk_gorulme: "2027-01-05" }]);
    expect(once.uyarilar).toEqual([`kaynagi_degisti:${K1.kimlik}`]);
    expect(BILINEN_UYARI_ONEKLERI.some((on) => once.uyarilar[0]!.startsWith(on))).toBe(true);
    // sürümü geri alınan kural işaretli kalır: eski hâli de düzeltilmiş değildir
    expect(nobetYaniti(o, [{ kimlik: K1.kimlik, surum: K1.surum - 1 }]).uyarilar).toEqual([`kaynagi_degisti:${K1.kimlik}`]);
    const sonra = nobetYaniti(o, [{ kimlik: K1.kimlik, surum: K1.surum + 1 }, DONEN[1]!]);
    expect(sonra.kaynak_nobeti!.degisen).toEqual([]);
    expect(sonra.uyarilar).toEqual([]);
  });

  test("isaretin_agir_nedeni_ve_butun_maddeleri_yazilir", () => {
    const maddeler = { "6698 m.9": { neden: "metin_degisti" as const, onceki_iz: "a" }, "6698 m.10": { neden: "alinti_yok" as const, onceki_iz: null }, "6563 m.2": { neden: "madde_yok" as const, onceki_iz: "b" } };
    expect(nobetYaniti({ durum: durum("2027-01-19", isaret(K1, { maddeler })), simdi: SIMDI }, DONEN).kaynak_nobeti.degisen).toEqual([{ kimlik: K1.kimlik, maddeler: ["6698 m.9", "6698 m.10", "6563 m.2"], neden: "alinti_yok", ilk_gorulme: "2027-01-05" }]);
  });

  test("yalniz_donen_kurallar_yazilir", () => {
    const o = { durum: durum("2027-01-01", { ...isaret(K2), ...isaret(K1) }), simdi: SIMDI };
    expect(nobetYaniti(o, [DONEN[1]!]).kaynak_nobeti!.degisen.map((d) => d.kimlik)).toEqual([K2.kimlik]);
    expect(nobetYaniti(o, []).uyarilar).toEqual(["nobet_guncel_degil"]);
    // ikisi de dönüyorsa sıra kimliğe göredir; eski nöbette de işaret yazılır
    const sirali = [K1.kimlik, K2.kimlik].sort();
    expect(nobetYaniti(o, [...DONEN].reverse()).uyarilar).toEqual([...sirali.map((k) => `kaynagi_degisti:${k}`), "nobet_guncel_degil"]);
  });

  const HALLER: ReadonlyArray<readonly [string, Parameters<typeof nobetYaniti>[0]]> = [
    ["satır yok", { durum: null, simdi: SIMDI }],
    ["güncel", { durum: durum("2027-01-06"), simdi: SIMDI }],
    ["eski", { durum: durum("2027-01-05"), simdi: SIMDI }],
    ["işaretli", { durum: durum("2027-01-06", isaret(K1)), simdi: SIMDI }],
  ];

  test("degismedi_sozu_gecmez", () => {
    for (const [ad, o] of HALLER) {
      const s = nobetYaniti(o, DONEN);
      expect(KaynakNobeti.safeParse(s.kaynak_nobeti).success, ad).toBe(true);
      expect(s.notlar.length, ad).toBeGreaterThan(0);
      for (const n of s.notlar) expect(uyumYasakSozBul(n), `${ad}: ${n}`).toEqual([]);
    }
  });

  test("not_neyin_ne_zaman_okundugunu_soyler", () => {
    const notu = (i: number) => nobetYaniti(HALLER[i]![1], DONEN).notlar.join(" ");
    expect(notu(1)).toContain(`${KANUNLAR.length} kanun`);
    expect(notu(1)).toContain("2027-01-06");
    for (const i of [0, 1, 2]) for (const okunmayan of ["yönetmelik", "tebliğ", "karar"]) expect(notu(i), okunmayan).toContain(okunmayan); // neyi okumadığını da söyler
    expect(notu(1)).toContain("ileri tarihli");
    for (const i of [0, 2, 3]) expect(notu(i)).toMatch(/maddeyi kayna(?:ktan|ğından) okuyun/);
  });

  test("isaretsiz_nobet_yanit_payini_asmaz", () => {
    // `kabul.test.ts`te en dar yanıtın payı 191 bayttır; o ölçüm `kaynak_nobeti: null` ile yapıldı. Aşan nöbet bir kuralın tam kaydını özete indirir.
    for (const [ad, o] of HALLER.slice(0, 3)) {
      const s = nobetYaniti(o, DONEN);
      const bayt = (x: unknown): number => Buffer.byteLength(JSON.stringify(x), "utf8");
      const ek = bayt(s.kaynak_nobeti) - bayt(null) + [...s.uyarilar, ...s.notlar].reduce((t, x) => t + bayt(x) + 1, 0);
      expect(ek, ad).toBeLessThanOrEqual(191);
    }
  });

  test("butun_kurallar_isaretliyken_yanit_tavani_asmaz_ve_kural_dusmez", async () => {
    // en kalabalık örnek profil; her kural kendi maddeleriyle işaretli. Yer, tam kayıtlar özete inerek açılır
    const { profiller } = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "uyum-profilleri.json"), "utf-8")) as { profiller: { kimlik: string; profil: Record<string, unknown> }[] };
    const { profil } = profiller.find((p) => p.kimlik === "p03-b2c-pazaryeri")!;
    const isaretler: NobetDurumu["degisenler"] = {};
    for (const [no, maddeler] of dayanilanKanunlar(KATALOG)) {
      for (const { madde, alintilar } of maddeler) for (const a of alintilar) (isaretler[a.kimlik] ??= { kural_surumu: a.surum, maddeler: {}, ilk_gorulme: "2027-01-19" }).maddeler[`${no} m.${madde}`] = { neden: "metin_degisti", onceki_iz: "0".repeat(32) };
    }
    const yanit = async (o: NobetDurumu) => {
      const arsiv = { env: { ARSIV_SICAK: { prepare: () => ({ bind: () => ({ first: async () => ({ deger_json: JSON.stringify(o) }) }) }) } } } as unknown as ArsivBaglami;
      const z = await uyumKontrolZarfi({ env: {}, manifestler: {}, arsiv, saat: { simdi: () => SIMDI, bekle: async () => undefined } } as unknown as FederasyonBaglami, { profil });
      const s = z.sonuclar[0] as UyumSonucu;
      const kural = s.yukumlulukler.length + s.kosullu.length + s.yukumlulukler_ozeti.length + s.kosullu_ozeti.length + [...s.kosullu_gruplari, ...s.yukumlulukler_gruplari].reduce((t, g) => t + g.sayi, 0);
      return { bayt: Buffer.byteLength(JSON.stringify(z), "utf8"), kural, isaret: s.kaynak_nobeti!.degisen.length, uyari: z.uyari };
    };
    const isaretsiz = await yanit(durum("2027-01-19"));
    const isaretli = await yanit(durum("2027-01-19", isaretler));
    expect(isaretli.isaret).toBeGreaterThan(30);
    expect(isaretli.kural).toBe(isaretsiz.kural);
    expect(isaretli.bayt).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(isaretli.uyari).not.toContain("yanit_hedefi_asildi");
  });
});

test("sinirlar_gece_isine_sigar", () => {
  expect([NOBET_ARALIK_GUN, NOBET_ISTEK_AZAMI]).toEqual([7, 20]);
  // Zamanlanmış iş en çok 15 dakika koşar. Takibin en kötü gecesi 10 istek × (45 sn işlem + 3,5 sn aralık); nöbet kalan süreye sığar ve kuyruk yenilemeye en az 2 dakika bırakır.
  const takip = 10 * 48_500;
  expect(takip + NOBET_SURE_AZAMI_MS + 120_000).toBeLessThanOrEqual(15 * 60_000);
  expect(NOBET_ISTEK_SURE_AZAMI_MS).toBeGreaterThan(48_500); // bekçinin kendi sınırından kısa olsaydı yavaş ama gelen yanıt atılırdı
  expect(NOBET_ISTEK_SURE_AZAMI_MS * 4).toBeLessThanOrEqual(NOBET_SURE_AZAMI_MS);
});
