// Madde başına toplama (karşı görüş planı, Görev 9). Kayıtlar sentetiktir.
import { describe, expect, test } from "vitest";

import type { KararKaydi } from "../../../src/arsiv/sayim/karar-kaydi";
import { bosSayim, KAPSAM_SINIRLARI, sayimaEkle, sayimBirlestir, sayimOku, sayimYaz, turToplamlari, type Sayim } from "../../../src/arsiv/sayim/toplama";
import { SONUC_TURLERI } from "../../../src/tipler";
import { yasakSozBul } from "../../yardimci/yasak-sozler";

const kayit = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
  tur: "onama",
  tarih: "2024-11-12",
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
const topla = (kararlar: readonly (readonly [string, KararKaydi])[]): Sayim => {
  const s = bosSayim();
  for (const [kimlik, k] of kararlar) sayimaEkle(s, kimlik, k);
  return s;
};
const satirlar = (metin: string): unknown[] => metin.split("\n").filter((x) => x !== "").map((x) => JSON.parse(x) as unknown);
const toplam = (m: ReadonlyMap<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);

/** Sabit tohumlu rastgele. */
function rastgele(tohum: number): (n: number) => number {
  let a = tohum;
  return (n) => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return Math.floor((a / 2 ** 32) * n);
  };
}
function sentetik(adet: number, tohum: number): [string, KararKaydi][] {
  const r = rastgele(tohum);
  const sec = <T>(l: readonly T[]): T => l[r(l.length)]!;
  const maddeler = (n: number): string[] => [...new Set(Array.from({ length: r(n) }, () => `${sec(["6098", "4721", "5237"])}/${sec(["2", "49", "geçici 3", "53/Ç", "344"])}`))];
  return Array.from({ length: adet }, (_, i) => [
    `yargitay:${1000 - i}`,
    kayit({
      tur: sec(SONUC_TURLERI),
      tarih: sec([null, "2011-05-01", "2024-11-12", "2024-01-31"]),
      mahkeme: sec(["yargitay", "danistay", "bam", "diger", "taninmadi"]),
      daire: sec(["3-hukuk-dairesi", "15-daire", "örnek"]),
      karsi_oy: sec([true, false, null]),
      maddeler: maddeler(4),
      usul: r(2) === 0 ? ["6100/353"] : [],
      degistiren: r(5) === 0 ? ["7499"] : [],
      suc: r(5) === 0 ? ["5237/157"] : [],
      karsi_oy_maddeler: r(5) === 0 ? ["6098/71"] : [],
      acilmayan_aralik: r(3),
      yeri_bulunamayan: r(3),
      eski_kanun_atildi: r(3),
      kabul_yili_denetlenmedi: r(3),
      baglanamayan_madde: r(3),
      atif_kesildi: r(9) === 0,
    }),
  ]);
}

describe("sayima ekleme", () => {
  test("maddesiz_karar_yalniz_genele_girer", () => {
    const s = topla([["yargitay:1", kayit()]]);
    expect([...sayimYaz(s).genel.split("\n")]).toEqual(['["yargitay","3-hukuk-dairesi",2024,"onama",1]', ""]);
    expect([s.dagilim.size, s.liste.size, s.islenen, s.sayaclar.maddesiz]).toEqual([0, 0, 1, 1]);
  });

  test("tarihsiz_karar_yil_null", () => {
    const y = sayimYaz(topla([["yargitay:1", kayit({ tarih: null, maddeler: ["6098/49"] })]]));
    expect(satirlar(y.genel)).toEqual([["yargitay", "3-hukuk-dairesi", null, "onama", 1]]);
    expect(satirlar(y.dagilim)).toEqual([["madde", "6098/49", "yargitay", "3-hukuk-dairesi", null, "onama", 1]]);
    expect(satirlar(y.liste)).toEqual([["6098/49", [[null, "onama", "3-hukuk-dairesi", false, "yargitay:1"]]]]);
  });

  test("kumeler_ayri_sayilir_listeye_yalniz_anilan_madde_girer", () => {
    const k = kayit({ maddeler: ["5237/157", "6102/5"], usul: ["6100/353"], degistiren: ["7499/15"], suc: ["5237/157"], eski_kanun_olabilir: ["6102/5"], karsi_oy_maddeler: ["6098/71"], karsi_oy: null });
    const s = topla([["yargitay:2", k], ["yargitay:1", k]]);
    expect(satirlar(sayimYaz(s).dagilim).map((x) => [(x as unknown[])[0], (x as unknown[])[1], (x as unknown[]).at(-1)])).toEqual([
      ["degistiren", "7499/15", 2],
      ["eski_kanun_olabilir", "6102/5", 2],
      ["karsi_oy", "6098/71", 2],
      ["madde", "5237/157", 2],
      ["madde", "6102/5", 2],
      ["suc", "5237/157", 2],
      ["usul", "6100/353", 2],
    ]);
    const kararlar = [1, 2].map((n) => ["2024-11-12", "onama", "3-hukuk-dairesi", null, `yargitay:${n}`]);
    expect(satirlar(sayimYaz(s).liste)).toEqual([["5237/157", kararlar], ["6102/5", kararlar]]);
    expect(s.sayaclar).toMatchObject({ karsi_oy_maddesi: 2, suc_maddesi_yazan: 2 });
  });

  test("ilk_derece_dagilima_ve_listeye_girmez_ayri_sayilir", () => {
    const s = topla([["emsal:1", kayit({ mahkeme: "diger", maddeler: ["6098/49"], eski_kanun_atildi: 3 })]]);
    expect([s.dagilim.size, s.liste.size, s.islenen, toplam(s.genel)]).toEqual([0, 0, 1, 1]);
    expect(s.sayaclar).toEqual({ ...bosSayim().sayaclar, ilk_derece: 1 });
  });

  test("taninmayan_kaynak_ayri_sayilir", () => {
    const s = topla([["yeni:1", kayit({ mahkeme: "taninmadi", tur: "okunamadi", maddeler: ["6098/49"] })]]);
    expect([s.dagilim.size, s.liste.size, s.islenen, toplam(s.genel)]).toEqual([0, 0, 1, 1]);
    expect(s.sayaclar).toEqual({ ...bosSayim().sayaclar, taninmayan_kaynak: 1 });
  });

  test("maddesiz_ile_maddesi_baglanamayan_ayri_sayilir", () => {
    const say = (k: Partial<KararKaydi>) => {
      const { maddesiz, maddesi_baglanamayan } = topla([["yargitay:1", kayit(k)]]).sayaclar;
      return [maddesiz, maddesi_baglanamayan];
    };
    expect(say({ usul: ["6100/353"], degistiren: ["7499"], karsi_oy_maddeler: ["6098/71"] })).toEqual([1, 0]);
    expect(say({ baglanamayan_madde: 2 })).toEqual([0, 1]);
    expect(say({ eski_kanun_atildi: 1 })).toEqual([0, 1]); // madde anılmış, kanuna bağlanmamıştır
    expect(say({ maddeler: ["6098/49"], baglanamayan_madde: 2 })).toEqual([0, 0]);
  });

  test("tur_toplamlarinda_ilk_derece_ayri", () => {
    const s = topla([["yargitay:1", kayit()], ["yargitay:2", kayit({ tur: "bozma" })], ["emsal:1", kayit({ mahkeme: "diger", tur: "ret" })], ["emsal:2", kayit({ mahkeme: "bam", tur: "ret" })], ["yeni:1", kayit({ mahkeme: "taninmadi", tur: "okunamadi" })]]);
    const { kararlar, ilk_derece } = turToplamlari(s);
    expect(Object.keys(kararlar)).toEqual([...SONUC_TURLERI]); // sıfırlar da yazılır
    expect(Object.keys(ilk_derece)).toEqual([...SONUC_TURLERI]);
    expect(kararlar).toMatchObject({ onama: 1, bozma: 1, ret: 1, okunamadi: 0 });
    expect(ilk_derece).toMatchObject({ onama: 0, ret: 1 });
  });

  test("atilan_ve_denetlenemeyen_sayaclarda_gorunur", () => {
    const k = kayit({ maddeler: ["6098/49"], eski_kanun_atildi: 2, kabul_yili_denetlenmedi: 3, baglanamayan_madde: 4, yeri_bulunamayan: 5, acilmayan_aralik: 6, atif_kesildi: true });
    expect(topla([["yargitay:1", k], ["yargitay:2", k]]).sayaclar).toEqual({ ...bosSayim().sayaclar, eski_kanun_atildi: 4, kabul_yili_denetlenmedi: 6, baglanamayan_madde: 8, yeri_bulunamayan: 10, acilmayan_aralik: 12, atif_kesilen: 2 });
  });

  test("kapsam_sinirlari_yasak_soz_tasimaz", () => {
    expect(KAPSAM_SINIRLARI.length).toBeGreaterThan(0);
    expect(KAPSAM_SINIRLARI.flatMap(yasakSozBul)).toEqual([]);
  });
});

describe("birleştirme ve yazım", () => {
  const kararlar = sentetik(200, 7);
  const butun = topla(kararlar);

  test("parca_parca_toplam_tek_seferde_toplama_esit", () => {
    for (const tohum of [1, 2, 3, 4, 5]) {
      const r = rastgele(tohum);
      const parcalar: [string, KararKaydi][][] = Array.from({ length: 1 + r(9) }, () => []);
      for (const k of kararlar) parcalar[r(parcalar.length)]!.push(k);
      const s = parcalar.map(topla).reduce(sayimBirlestir, bosSayim());
      expect(sayimYaz(s)).toEqual(sayimYaz(butun));
      expect([s.islenen, s.sayaclar]).toEqual([butun.islenen, butun.sayaclar]);
    }
  });

  test("birlestirme_sirasi_ve_gruplamasi_sonucu_degistirmez", () => {
    const [a, b, c] = [kararlar.slice(0, 50), kararlar.slice(50, 120), kararlar.slice(120)].map(topla) as [Sayim, Sayim, Sayim];
    expect(sayimBirlestir(b, a)).toEqual(sayimBirlestir(a, b));
    expect(sayimBirlestir(sayimBirlestir(a, b), c)).toEqual(sayimBirlestir(a, sayimBirlestir(b, c)));
    const once = structuredClone([a, b]);
    const ab = sayimBirlestir(a, b);
    sayimaEkle(ab, "yargitay:yeni", kayit({ maddeler: ["6098/49", "4721/2"] }));
    expect([a, b]).toEqual(once); // girdiler değişmez
    // Yalnız bir tarafta olan maddenin dizisi de paylaşılmaz.
    const [x, y] = [topla([["yargitay:1", kayit({ maddeler: ["6098/1"] })]]), topla([["yargitay:2", kayit({ maddeler: ["6098/2"] })]])];
    sayimaEkle(sayimBirlestir(x, y), "yargitay:3", kayit({ maddeler: ["6098/1", "6098/2"] }));
    expect([x.liste.get("6098/1"), y.liste.get("6098/2")].map((l) => l?.length)).toEqual([1, 1]);
  });

  test("islenen_genel_toplama_esit", () => {
    expect(butun.islenen).toBe(200);
    expect(toplam(butun.genel)).toBe(200);
    expect(satirlar(sayimYaz(butun).genel).reduce((t: number, x) => t + ((x as unknown[]).at(-1) as number), 0)).toBe(200);
  });

  test("ayni_girdi_ayni_bayt", () => {
    const once = sayimYaz(butun);
    expect(sayimYaz(topla(sentetik(200, 7)))).toEqual(once);
    expect(sayimYaz(topla([...kararlar].reverse()))).toEqual(once); // ekleme sırası yazımı değiştirmez
    expect(sayimYaz(butun)).toEqual(once); // yazmak sayımı değiştirmez
    for (const metin of [once.dagilim, once.genel, once.liste]) {
      const l = metin.split("\n");
      expect(l.pop()).toBe("");
      expect(l).toEqual([...l].sort()); // kod birimi sırası, yerel ayara bağlı değil
    }
    expect(sayimYaz(bosSayim())).toMatchObject({ dagilim: "", genel: "", liste: "" });
  });

  test("ozet_islenen_sayac_ve_tur_toplamlarini_tasir", () => {
    const ozet = JSON.parse(sayimYaz(butun).ozet) as Record<string, unknown>;
    expect(ozet).toEqual({
      islenen: 200,
      sayaclar: butun.sayaclar,
      tur_toplamlari: turToplamlari(butun).kararlar,
      ilk_derece_tur_toplamlari: turToplamlari(butun).ilk_derece,
      satir: { dagilim: butun.dagilim.size, genel: butun.genel.size, liste: butun.liste.size },
    });
    expect(Object.values(butun.sayaclar).every((n) => n > 0)).toBe(true); // örnek her sayacı dolduruyor
  });

  test("yaz_oku_birlestir_bayt_bayt_ayni", () => {
    const parcalar = [kararlar.slice(0, 70), kararlar.slice(70, 71), kararlar.slice(71)].map((l) => sayimOku(sayimYaz(topla(l))));
    expect(sayimYaz(parcalar.reduce(sayimBirlestir))).toEqual(sayimYaz(butun));
    expect(sayimYaz(sayimOku(sayimYaz(butun)))).toEqual(sayimYaz(butun));
    expect(sayimOku(sayimYaz(bosSayim()))).toEqual(bosSayim());
  });

  test("eksik_yazim_okunmaz", () => {
    const y = sayimYaz(butun);
    const satirsiz = (s: string): string => s.slice(s.indexOf("\n") + 1);
    for (const alan of ["dagilim", "genel", "liste"] as const) expect(() => sayimOku({ ...y, [alan]: satirsiz(y[alan]) }), alan).toThrow("sayim_eksik");
    expect(() => sayimOku({ ...y, dagilim: y.dagilim.slice(0, -20) })).toThrow();
    expect(() => sayimOku({ ...y, ozet: y.ozet.replace('"islenen":200', '"islenen":201') })).toThrow("sayim_eksik");
  });

  test("eksik_ya_da_sayi_olmayan_sayac_adiyla_reddedilir", () => {
    const y = sayimYaz(butun);
    const ozetli = (sayaclar: unknown) => () => sayimOku({ ...y, ozet: JSON.stringify({ ...(JSON.parse(y.ozet) as object), sayaclar }) });
    expect(ozetli(butun.sayaclar)).not.toThrow();
    for (const ad of Object.keys(butun.sayaclar))
      for (const deger of [undefined, null, "3", Number.NaN]) expect.soft(ozetli({ ...butun.sayaclar, [ad]: deger }), `${ad}: ${deger}`).toThrow(`sayim_eksik: ${ad}`);
    expect(ozetli(undefined)).toThrow("sayim_eksik: ilk_derece");
  });

  test("dagilim_ile_liste_tutmazsa_okunmaz", () => {
    // Satır sayıları tutuyor; değişen, satırların içidir.
    const y = sayimYaz(topla([["yargitay:1", kayit({ maddeler: ["6098/49"], usul: ["6100/353"] })], ["yargitay:2", kayit({ maddeler: ["6098/49"] })]]));
    expect(() => sayimOku({ ...y, dagilim: y.dagilim.replace(/("madde",.*),2\]/, "$1,3]") })).toThrow("sayim_eksik: liste");
    expect(() => sayimOku({ ...y, liste: y.liste.replace(/,\[[^[\]]*\]\]\]/, "]]") })).toThrow("sayim_eksik: liste");
    expect(() => sayimOku(y)).not.toThrow(); // usul kümesi listede yoktur, denetime girmez
    // İki maddenin satırı birleşmişse çift sayısı tutar, satır sayısı tutmaz.
    const iki = sayimYaz(topla([["yargitay:1", kayit({ maddeler: ["6098/1", "6098/2"] })]]));
    const birlesik = iki.liste.replace(']]\n["6098/2",[', ",");
    expect(satirlar(birlesik)).toHaveLength(1);
    expect(() => sayimOku({ ...iki, liste: birlesik })).toThrow("sayim_eksik");
  });
});
