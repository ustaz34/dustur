// Arıza kaydının arşiv yolu (tasarım 2026-12-29 arıza haberi §1): gerçek (yerel) D1 ve KV, `kaynak_saglik`ın gerçek arşiv uyarıları. Kaynak yok; ağ yok.

import { env } from "cloudflare:test";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ARIZA_ANAHTARI, arizaBelleginiBosalt, type ArizaKaydi } from "../src/ariza";
import { arizalariYenile } from "../src/ariza-yenile";
import { arsivBaglami, type ArsivBaglami } from "../src/arsiv/baglam";
import { donemBasi, KOTA_TAVANLARI, type KotaKalemi } from "../src/arsiv/kota";
import { saglikSayimlariniBosalt } from "../src/arsiv/saglik";
import type { Env } from "../src/env";
import { istanbulZamani } from "../src/tipler";

const ortam = env as unknown as Env;
const DB = ortam.ARSIV_SICAK!;
const GUN_MS = 86_400_000;
/** Gece adımının saati: 00:30 UTC = 03:30 İstanbul. */
const GECE = Date.UTC(2027, 0, 10, 0, 30, 0);

let simdi = GECE;
const yenile = async (arsiv: Partial<ArsivBaglami> = {}): Promise<void> => {
  saglikSayimlariniBosalt();
  await arizalariYenile(ortam, { manifestler: { kaynaklar: {} } as never, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) }, arsiv: { ...arsivBaglami(ortam), saat: () => new Date(simdi), ...arsiv } });
};
const kayit = async (): Promise<ArizaKaydi> => JSON.parse((await ortam.KUNYE_KV.get(ARIZA_ANAHTARI))!) as ArizaKaydi;
/** `arsiv_bos` boş test veritabanında hep vardır; öbür sınamalar onu saymaz. */
const kodlar = async (): Promise<string[]> => (await kayit()).arizalar.filter((a) => a.tur === "ariza" && a.kod !== "arsiv_bos").map((a) => a.kod);
const kotaYaz = (kalem: KotaKalemi, an: number) => DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, ?3)").bind(kalem, donemBasi(kalem, new Date(an)), KOTA_TAVANLARI[kalem]).run();
const dusenIs = (ad: string) => {
  const eski = istanbulZamani(simdi - 3 * GUN_MS);
  const deger = JSON.stringify({ ilk_kosu: eski, son_kosu: istanbulZamani(simdi), son_basari: eski, sonuc: "dustu", hata_adi: "Error" });
  return DB.prepare("INSERT OR REPLACE INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3)").bind(`is:${ad}`, deger, istanbulZamani(simdi)).run();
};
const BOZUK_DB = { prepare: () => ({ bind: () => BOZUK_DB.prepare(), all: () => Promise.reject(new Error("D1")), first: () => Promise.reject(new Error("D1")), run: () => Promise.reject(new Error("D1")) }), batch: () => Promise.reject(new Error("D1")) };
const bozukArsiv = (): Partial<ArsivBaglami> => ({ env: { ...ortam, ARSIV_SICAK: BOZUK_DB as never, ARSIV_SOGUK: BOZUK_DB as never } });

beforeEach(async () => {
  simdi = GECE;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await DB.batch([DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
  await ortam.KUNYE_KV.delete(ARIZA_ANAHTARI);
  arizaBelleginiBosalt();
});

describe("beklemeden giren arşiv arızaları", () => {
  test("arsiv_bos ilk gün söylenir", async () => {
    await yenile();
    expect((await kayit()).arizalar.map((a) => a.kod)).toContain("arsiv_bos");
  });

  test("kota_dolu ilk gün söylenir", async () => {
    await kotaYaz("vektor_saklanan", simdi);
    await yenile();
    expect(await kodlar()).toContain("kota_dolu");
  });

  test("arsiv_is_dustu ilk gün söylenir ve «zamanlanmış iş» der", async () => {
    await dusenIs("vektor_doldurma");
    await yenile();
    expect((await kayit()).arizalar.find((a) => a.kod === "arsiv_is_dustu")!.ne).toMatch(/^Zamanlanmış iş düşüyor \([a-z_]+/);
  });
});

test("D1 okunamayınca önceki sorun durur; okunup düzelince çıkar", async () => {
  await kotaYaz("vektor_saklanan", simdi);
  await dusenIs("takip");
  await yenile();
  await yenile(bozukArsiv());
  expect(await kodlar()).toEqual(expect.arrayContaining(["kota_dolu", "arsiv_is_dustu"]));
  await DB.batch([DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
  await yenile();
  expect(await kodlar()).not.toContain("kota_dolu");
  expect(await kodlar()).not.toContain("arsiv_is_dustu");
});

describe("dünün günlük kotası", () => {
  test("gece adımında satır duruyorsa bir günlüğüne yazılır", async () => {
    await kotaYaz("vektor_sorgu_gunluk", simdi - GUN_MS);
    await yenile();
    expect((await kayit()).arizalar.find((a) => a.kod === "kota_dolu_dun")!.ne).toBe("Dün günlük kota doldu (vektor_sorgu_gunluk)");
    // Aynı günün kanarya yenilemesi: satır bu arada sıfırlanmış olsa da o gün boyunca durur.
    await DB.prepare("DELETE FROM kota").run();
    simdi += 6 * 3_600_000;
    await yenile();
    expect(await kodlar()).toContain("kota_dolu_dun");
    simdi += 18 * 3_600_000;
    await yenile();
    expect(await kodlar()).not.toContain("kota_dolu_dun");
  });

  test("dolmamışsa ya da satır bugününse yazılmaz", async () => {
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('vektor_sorgu_gunluk', ?1, 3)").bind(donemBasi("vektor_sorgu_gunluk", new Date(simdi - GUN_MS))).run();
    await yenile();
    expect(await kodlar()).not.toContain("kota_dolu_dun");
  });
});
