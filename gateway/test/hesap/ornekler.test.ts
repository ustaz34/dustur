// K1: iki ajanın birbirini görmeden, yalnız kural kâğıdından hesapladığı örnekler; derlenmiş gerçek süre dosyaları ve resmî bayram listesiyle akıştan geçer.
//
// 1–120 ilk sınavdır. 121–134, o 120'nin yakalayamadığı bozmalar ölçüldükten sonra seçildi; onları da birbirini görmeyen iki yeni ajan hesapladı.
//
// Tutmayan örnekte `ornekler.json` DEĞİŞTİRİLMEZ: önce kod, sonra örnek madde metniyle denetlenir; örnek yanlışsa iki ajana yeniden verilir.

import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, test, vi } from "vitest";

import { HESAP_SURELERI, type Gun, type HesapGirdisi, type HesapSuresi, type SureKatalogu } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import type { Katalog } from "../../src/uyum/tipler";
import { BUGUN, dosya, gercekKurallar } from "./ornek-katalog";

type Ornek = { no: number; girdi: HesapGirdisi; en_erken: Gun; en_gec: Gun; zor: string | null };
const ORNEKLER = JSON.parse(dosya("ornekler.json")) as Ornek[];
/** Bu sınavın kapsadığı süreler: ilk on altı. Sonradan eklenenlerin elle hesaplanmış günleri `yeni-sureler.test.ts`tedir. */
const SINANAN = HESAP_SURELERI.slice(0, 16);
const ILK = ORNEKLER.slice(0, 120);
const EK = ORNEKLER.slice(120);

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const { derle } = (await import(/* @vite-ignore */ pathToFileURL(join(KOK, "gateway", "scripts", "sureler.mjs")).href)) as { derle(s: { kok: string; taslakDahil: boolean }): { katalog: SureKatalogu | null } };
const katalog = derle({ kok: KOK, taslakDahil: true }).katalog!;
const kurallar = gercekKurallar();

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

/** Tutmayan örnekler: beklenen ve çıkan günler, nedeniyle. */
async function farklar(ornekler: readonly Ornek[], k: SureKatalogu = katalog, u: Katalog = kurallar) {
  const liste = [];
  for (const { no, girdi, en_erken, en_gec } of ornekler) {
    const { sonuc } = await sureHesapla(girdi, { katalog: k, kurallar: u, bugun: BUGUN, ab: null });
    const cikan = [sonuc.en_erken?.tarih, sonuc.en_gec?.tarih];
    if (cikan[0] !== en_erken || cikan[1] !== en_gec) liste.push({ no, girdi, beklenen: [en_erken, en_gec], cikan, neden: sonuc.neden, adimlar: sonuc.adimlar.map((a) => `${a.okuma} ${a.gun} ${a.dayanak}`) });
  }
  return liste;
}

test("ilk 120 örneğin dağılımı planın istediği gibi", () => {
  expect(ILK.map((o) => o.no)).toEqual(Array.from({ length: 120 }, (_, i) => i + 1));
  expect(new Set(ILK.map((o) => JSON.stringify(o.girdi))).size).toBe(120);
  expect(ILK.filter((o) => o.zor !== null)).toHaveLength(40);
  for (const sure of SINANAN) expect(ILK.filter((o) => o.girdi.sure === sure && o.zor === null), sure).toHaveLength(5);
});

test("ek örnekler: 121–134, hiçbiri yinelenmez", () => {
  expect(EK.map((o) => o.no)).toEqual(Array.from({ length: 14 }, (_, i) => i + 121));
  expect(new Set(ORNEKLER.map((o) => JSON.stringify(o.girdi))).size).toBe(134);
  const sayilar = Object.fromEntries(SINANAN.map((sure) => [sure, EK.filter((o) => o.girdi.sure === sure).length]).filter(([, sayi]) => sayi !== 0));
  expect(sayilar).toEqual({ kvkk_kurula_sikayet: 1, kvkk_standart_sozlesme_bildirimi: 1, kvkk_cezasina_dava: 1, tuketici_cezasina_dava: 2, idari_dava: 3, idari_istinaf_temyiz: 2, odeme_emrine_itiraz: 4 });
});

test("yuz_yirmi_ornek: 120'de 120", async () => {
  expect(await farklar(ILK)).toEqual([]);
});

test("ek_on_dort_ornek: 14'te 14", async () => {
  expect(await farklar(EK)).toEqual([]);
});

test("yanıtın durumu, gün adı ve uyarısı günlerle tutarlı", async () => {
  const gunAdi = (g: Gun): string => new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${g}T00:00:00Z`));
  for (const { no, girdi, en_erken, en_gec } of ORNEKLER) {
    const { sonuc, uyarilar } = await sureHesapla(girdi, { katalog, kurallar, bugun: BUGUN, ab: null });
    const iki = en_erken !== en_gec;
    expect(sonuc.durum, String(no)).toBe(iki ? "iki_tarih" : "tek_tarih");
    expect(uyarilar.includes("iki_tarih"), String(no)).toBe(iki);
    expect([sonuc.en_erken?.gun_adi, sonuc.en_gec?.gun_adi], String(no)).toEqual([gunAdi(en_erken), gunAdi(en_gec)]);
  }
});

describe("örnekler yanlışı yakalar", () => {
  /** Sürenin sayısını (1–7'de bağlı uyum kuralında, öbürlerinde katalogda) bir artırır. */
  function birFazla(sure: HesapSuresi, alan: "uzunluk" | "uzunluk_vergi" = "uzunluk"): [SureKatalogu, Katalog] {
    const [k, u] = [structuredClone(katalog), structuredClone(kurallar)];
    const s = k.sureler.find((x) => x.sure === sure)!;
    if (s[alan] !== undefined) s[alan].deger++;
    else {
      const parametre = u.kurallar.find((x) => x.kimlik === s.sayi_kaynagi!.kural)!.parametreler.find((p) => p.ad === s.sayi_kaynagi!.parametre)!;
      parametre.deger = (parametre.deger as number) + 1;
    }
    return [k, u];
  }

  test.each(SINANAN)("%s bir birim uzun sayılırsa yalnız onun örnekleri düşer", async (sure) => {
    const dusen = await farklar(ORNEKLER, ...birFazla(sure));
    expect(new Set(dusen.map((f) => f.girdi.sure))).toEqual(new Set([sure]));
  });

  // İlk 120 örneğin görmediği üç yanlışı (vergi süresi bir gün uzun, ödeme emrine itiraz adli tatilde uzuyor, 2026 Kurban Bayramı kaymış) 121–134 yakalar.
  // Boşluğu kapatan yeni kör örnek gelince beklenen liste kısalır; uzarsa örneklerden biri gücünü yitirmiştir.
  test("bilinen boşluk: 2027 Kurban Bayramı bir gün erken yazılırsa örnek düşmez", async () => {
    const yakalanmayan: string[] = [];
    if ((await farklar(ORNEKLER, ...birFazla("idari_dava", "uzunluk_vergi"))).length === 0) yakalanmayan.push("idari_dava, vergi: bir gün uzun");
    // 2004 sayılı Kanunda uzama yok; `hmk`nin bu süre için tek farkı adli tatildir
    const donemli = structuredClone(katalog);
    donemli.sureler.find((s) => s.sure === "odeme_emrine_itiraz")!.rejim = "hmk";
    if ((await farklar(ORNEKLER, donemli)).length === 0) yakalanmayan.push("odeme_emrine_itiraz: adli tatilde uzar");
    for (const yil of ["2024", "2025", "2026", "2027", "2028"])
      for (const bayram of ["ramazan", "kurban"] as const)
        for (const [yon, gun] of [["geç", 1], ["erken", -1]] as const) {
          const k = structuredClone(katalog);
          const gunler = k.takvim.dini[yil]!;
          gunler[bayram] = new Date(Date.parse(gunler[bayram]) + gun * 86_400_000).toISOString().slice(0, 10);
          if ((await farklar(ORNEKLER, k)).length === 0) yakalanmayan.push(`${yil} ${bayram}: bir gün ${yon}`);
        }
    expect(yakalanmayan).toEqual(["2027 kurban: bir gün erken"]);
  });
});
