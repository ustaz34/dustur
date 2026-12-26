// K2: sürenin son gününü mahkemenin kendisinin saydığı gerçek kararlar. Dosyalarda yalnız künye, gün ve kısa not vardır; karar metni ve kişi adı yoktur.
//
// - `gercek-kararlar.json`: mahkeme bitiş gününü yazmış. Tek tarihte gün aynıdır, iki tarihte uçlardan biridir.
// - `gercek-kararlar-sinir.json`: mahkeme yalnız işin süresinde olup olmadığını söylemiş; K2'nin sayısına girmez.
// - `gercek-kararlar-fark.json`: mahkemenin yazdığı gün kanuna göre sayılan günle tutmuyor. Uyuşan kararlara eklenmez; her satırda farkın olası nedeni ya da
//   «neden bilinmiyor» yazar. Nedenler derleyenin yorumudur, kararlarda yazmaz.
// - Notunda «yalnız sayım» yazan karar, sürenin `gecerli_baslangic`ından eskidir: araç tarih vermez, gün `oku` ile sayılır.
// - 2017–2021 için resmî bayram listesi yoktur: süresi o yıllarda biten kararda sayım deneme takvimiyledir; bitişi dini bayrama üç günden yakın karar alınmamıştır.
//
// Tutmayan yeni kararda kod değiştirilmez; karar fark dosyasına yazılır ve raporlanır.

import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, expect, test, vi } from "vitest";

import { oku, type OkumaSonucu } from "../../src/hesap/oku";
import { gunTuru } from "../../src/hesap/takvim";
import type { Gun, HesapGirdisi, SureKatalogu } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import { denemeTakvimi } from "./deneme-takvimi";
import { BUGUN, dosya, gercekKurallar } from "./ornek-katalog";

type Kunye = { kaynak: string; document_id: string; mahkeme: string; esas_no: string; karar_no: string; karar_tarihi: Gun; girdi: HesapGirdisi; sayim_notu: string };
type Karar = Kunye & { mahkemenin_gunu: Gun };
type SinirKarari = Kunye & { yapilan_gun: Gun; suresinde: boolean };
type FarkliKarar = Omit<Kunye, "karar_tarihi" | "sayim_notu"> & { mahkemenin_gunu: Gun; sayimin_gunu: Gun; neden: string };
const KARARLAR = JSON.parse(dosya("gercek-kararlar.json")) as Karar[];
const SINIR = JSON.parse(dosya("gercek-kararlar-sinir.json")) as SinirKarari[];
const FARK = JSON.parse(dosya("gercek-kararlar-fark.json")) as FarkliKarar[];

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const { derle } = (await import(/* @vite-ignore */ pathToFileURL(join(KOK, "gateway", "scripts", "sureler.mjs")).href)) as { derle(s: { kok: string; taslakDahil: boolean }): { katalog: SureKatalogu | null } };
const katalog = derle({ kok: KOK, taslakDahil: true }).katalog!;
const kurallar = gercekKurallar();

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

type Kayit = Karar | SinirKarari | FarkliKarar;
const ad = (k: Kayit): string => `${k.kaynak} ${k.document_id}, ${k.mahkeme}, E. ${k.esas_no}, K. ${k.karar_no}`;
const yil = (g: Gun): string => g.slice(0, 4);
const yalnizSayim = (k: Kunye): boolean => k.sayim_notu.includes("yalnız sayım");
/** Bayram listesi sürenin bittiği yıl için gerekir. Yıl karardan okunur: mahkemenin yazdığı gün, o yoksa işin yapıldığı gün. */
const listeVar = (k: Kayit): boolean => yil("mahkemenin_gunu" in k ? k.mahkemenin_gunu : k.yapilan_gun) in katalog.takvim.dini;

type Tamam = Extract<OkumaSonucu, { tur: "tamam" }>;
/** Sayımın kendisi: süre dosyasının uzunluğu ve rejimi, kararın koşulları. */
function say(k: Kayit): Tamam {
  const { girdi } = k;
  const { uzunluk, uzunluk_vergi, rejim, ara_verme, kosullar } = katalog.sureler.find((s) => s.sure === girdi.sure)!;
  const takvim = listeVar(k) ? katalog.takvim : denemeTakvimi;
  const sonuc = oku(
    {
      sinirlar: [{ baslangic: girdi.baslangic, uzunluk: (girdi.mahkeme === "vergi" ? uzunluk_vergi : uzunluk)! }],
      rejim,
      ara_verme: ara_verme ?? "uygulanir",
      teblig: kosullar.includes("teblig") ? (girdi.teblig ?? "bilinmiyor") : null,
      tatilde_gorulur: girdi.tatilde_gorulur ?? "bilinmiyor",
    },
    takvim,
  );
  if (sonuc.tur !== "tamam") throw new Error(`${sonuc.yil} bayram listesi yok`);
  return sonuc;
}

test("elde kaç karar var", () => {
  // tasarımın hedefi 30'du; veri büyüyünce sayılar artar, kendiliğinden azalmaz
  expect(KARARLAR.length).toBeGreaterThanOrEqual(46);
  expect(SINIR.length).toBeGreaterThanOrEqual(13);
  // üç dosyada ortak karar yoktur: tutmayan karar uyuşanların arasında sayılamaz
  const kimlikler = [...KARARLAR, ...SINIR, ...FARK].map((k) => `${k.kaynak} ${k.document_id}`);
  expect(new Set(kimlikler).size).toBe(kimlikler.length);
});

test.each(KARARLAR.map((k) => [ad(k), k] as const))("gercek_kararlar: mahkemenin günü — %s", (_, k) => {
  const { en_erken, en_gec } = say(k);
  expect([en_erken.gun, en_gec.gun]).toContain(k.mahkemenin_gunu);
});

test.each(SINIR.map((k) => [ad(k), k] as const))("sınır kararı: mahkemenin «süresinde» sözüyle çelişmez — %s", (_, k) => {
  const { en_erken, en_gec } = say(k);
  // iki uç da mahkemeyle aynı yanda: süresinde denen iş en erken günü, süresinden sonra denen iş en geç günü ölçü alır
  if (k.suresinde) expect(k.yapilan_gun <= en_erken.gun, `${k.yapilan_gun} ≤ ${en_erken.gun}`).toBe(true);
  else expect(k.yapilan_gun > en_gec.gun, `${k.yapilan_gun} > ${en_gec.gun}`).toBe(true);
});

test.each([...KARARLAR, ...SINIR].map((k) => [ad(k), k] as const))("aracın yanıtı: aynı gün ya da susmanın doğru nedeni — %s", async (_, k) => {
  const { sonuc } = await sureHesapla(k.girdi, { katalog, kurallar, bugun: BUGUN, ab: null });
  if (yalnizSayim(k)) expect(sonuc).toMatchObject({ neden: "kural_o_tarihte_yoktu", en_erken: null, en_gec: null });
  else if (!listeVar(k)) expect(sonuc).toMatchObject({ neden: "tatil_listesi_yok", en_erken: null, en_gec: null });
  else {
    const { en_erken, en_gec } = say(k);
    expect(sonuc).toMatchObject({ neden: null, en_erken: { tarih: en_erken.gun }, en_gec: { tarih: en_gec.gun } });
    if ("mahkemenin_gunu" in k) expect([sonuc.en_erken?.tarih, sonuc.en_gec?.tarih]).toContain(k.mahkemenin_gunu);
  }
});

// Kararlardan okunan günler; araçtan alınmaz. Bu yıllarda 7 Eylül de 8 Eylül de iş günüdür, yani iki okuma ayrı gün verir.
const AYIRT_EDEN = {
  "991764600": "2020-09-07",
  "918783100": "2022-09-07",
  "1095960000": "2023-09-07",
  "1116925700": "2023-09-07",
  "1188470100": "2023-09-07",
};

test("ara verme yüzünden uzayan idari sürede mahkemeler 7 Eylül'ü yazıyor, 8 Eylül'ü değil (2577 m.8/3, Karar 6)", () => {
  const idari = KARARLAR.filter((k) => katalog.sureler.find((s) => s.sure === k.girdi.sure)!.rejim === "iyuk");
  const eylul = idari.filter((k) => ["09-07", "09-08"].includes(k.mahkemenin_gunu.slice(5)));
  expect(Object.fromEntries(eylul.map((k) => [k.document_id, k.mahkemenin_gunu]))).toEqual(AYIRT_EDEN);
  for (const k of eylul) {
    for (const gun of ["09-07", "09-08"]) expect(gunTuru(denemeTakvimi, `${yil(k.mahkemenin_gunu)}-${gun}`), `${ad(k)}: ${gun}`).toBe("is_gunu");
    const { en_erken, en_gec, donem_uygulandi } = say(k);
    expect([donem_uygulandi, en_erken.gun, en_gec.gun], ad(k)).toEqual([true, k.mahkemenin_gunu, k.mahkemenin_gunu]);
  }
});

test("7 Eylül hafta sonuna gelirse gün pazartesiye uzar; bu kararlar 7 ile 8 Eylül'ü ayırt etmez", () => {
  const gunler = { "1191947000": "2024-09-09", "1140588900": "2024-09-09", "1198472800": "2025-09-08" };
  for (const [id, gun] of Object.entries(gunler)) {
    const k = KARARLAR.find((aday) => aday.document_id === id)!;
    expect(k.mahkemenin_gunu).toBe(gun);
    const { en_erken, en_gec, donem_uygulandi } = say(k);
    expect([donem_uygulandi, en_erken.gun, en_gec.gun], ad(k)).toEqual([true, gun, gun]);
  }
});

test("mahkemenin günü sayımla tutmayan kararlar: on iki satır, her birinde neden", () => {
  expect(FARK).toHaveLength(12);
  for (const k of FARK) expect(k.neden, ad(k)).toMatch(/^(?:olası neden: \S.{10,}|neden bilinmiyor(?:; .+)?)$/u);
  expect(FARK.filter((k) => k.neden.startsWith("neden bilinmiyor")).map((k) => k.document_id)).toEqual(["1191870100", "1061253500", "1052437000"]);
  // aracın günü yalnız bir kararda mahkemeninkinden geçtir
  expect(FARK.filter((k) => k.sayimin_gunu > k.mahkemenin_gunu).map((k) => k.document_id)).toEqual(["1194407500"]);
});

test.each(FARK.map((k) => [ad(k), k] as const))("tutmayan karar: sayım elle bulunan günü verir, mahkemeninkini vermez — %s", (_, k) => {
  const { en_erken, en_gec } = say(k);
  expect([en_erken.gun, en_gec.gun]).toEqual([k.sayimin_gunu, k.sayimin_gunu]);
  expect(k.sayimin_gunu).not.toBe(k.mahkemenin_gunu);
});
