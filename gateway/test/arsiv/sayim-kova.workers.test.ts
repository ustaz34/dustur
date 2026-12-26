// Kova birleştirme ve yıla bölme (tam sayım planı, Görev 3): src/arsiv/ice-aktarma/sayim-kova.ts. Yerel R2 üzerinde; kayıtlar sentetiktir.

import { env } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { afterEach, describe, expect, test } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { GECIS_SATIRI, hazirKova, KOVA_BELLEK_BAYT, KOVA_SURUMU, kovaAdimi, LISTE_UYE_SATIRI, type KovaAyari, type KovaSonucu } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { PaketYazici, uyeCoz } from "../../src/arsiv/paket";
import type { KararKaydi } from "../../src/arsiv/sayim/karar-kaydi";
import { BICIM_SURUMU, KOVA_SAYISI, kovaAdi, kovalaraBol, kovaNo, parcaAdi, surumYolu, type KovaDizini } from "../../src/arsiv/sayim/surum";
import { bosSayim, sayimaEkle, sayimYaz, type Sayim } from "../../src/arsiv/sayim/toplama";
import { sha256Hex } from "../../src/ozet";
import { SONUC_TURLERI } from "../../src/tipler";

const R2 = env.ARSIV_PAKET;
const SURUM = "2027-02";
const TABAN = "2027-01";
/** Küçük sahne: 4 satırdan çok kararı olan madde bölünür, geçiş en çok 10 satırdır. */
const KUCUK = { uyeSatiri: 4, gecisSatiri: 10 };

afterEach(async () => {
  for (;;) {
    const l = await R2.list({ prefix: "sayim/", limit: 500 });
    if (l.objects.length === 0) break;
    await R2.delete(l.objects.map((o) => o.key));
  }
});

// --- sentetik sayım -------------------------------------------------------------------------------------------------------

type Karar = readonly [kimlik: string, kayit: KararKaydi];
const kayit = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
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
const topla = (kararlar: readonly Karar[]): Sayim => {
  const s = bosSayim();
  for (const [kimlik, k] of kararlar) sayimaEkle(s, kimlik, k);
  return s;
};

/** Aynı kovaya düşen maddeler: sahnenin bütün satırları tek adımda birleşir. */
const KOVA = kovaNo("5237/53");
const KOVADAKILER = ["5237/53", ...Array.from({ length: 2_000 }, (_, i) => `6098/${i + 1}`).filter((m) => kovaNo(m) === KOVA)].slice(0, 12);

function rastgele(tohum: number): (n: number) => number {
  let a = tohum;
  return (n) => Math.floor(((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
}

/** Birkaç maddesi çok, çoğu az anılan kararlar; altı küme de, tarihsiz karar da vardır. */
function sentetik(adet: number, { tohum = 11, bas = 1, maddeler = KOVADAKILER }: { tohum?: number; bas?: number; maddeler?: readonly string[] } = {}): Karar[] {
  const r = rastgele(tohum);
  const sec = <T>(l: readonly T[]): T => l[r(l.length)]!;
  const madde = (): string => maddeler[Math.min(r(maddeler.length), r(maddeler.length), r(maddeler.length))]!;
  return Array.from({ length: adet }, (_, i) => [
    `yargitay:${bas + i}`,
    kayit({
      tur: sec(SONUC_TURLERI),
      tarih: sec([null, "1998-05-01", "2020-12-31", "2021-01-01", "2021-05-04", "2021-12-31", "2024-01-31"]),
      mahkeme: sec(["yargitay", "yargitay", "danistay", "bam", "diger"]),
      daire: sec(["3-hukuk-dairesi", "15-daire", "örnek"]),
      karsi_oy: sec([true, false, null]),
      maddeler: [...new Set(Array.from({ length: r(4) }, madde))],
      usul: r(3) === 0 ? [madde()] : [],
      degistiren: r(5) === 0 ? ["7499"] : [],
      suc: r(5) === 0 ? ["5237/53"] : [],
      eski_kanun_olabilir: r(5) === 0 ? ["6102/336"] : [],
      karsi_oy_maddeler: r(5) === 0 ? [madde()] : [],
    }),
  ]);
}

/** `n` parçaya, karar sırasıyla. */
const parcala = (kararlar: readonly Karar[], n: number): Karar[][] => {
  const boy = Math.ceil(kararlar.length / n);
  return Array.from({ length: n }, (_, i) => kararlar.slice(i * boy, (i + 1) * boy));
};

/** Parçayı bölüm metinlerinden yazar; `parcalar.json`daki kaydını döner. */
async function parcaYaz(surum: string, bas: number, bolumler: readonly string[]): Promise<{ bas: number; bolum: number[] }> {
  const yazici = new PaketYazici();
  const bolum: number[] = [];
  for (const metin of bolumler) bolum.push((await yazici.ekle(metin)).uzunluk);
  await R2.put(surumYolu(surum, parcaAdi(bas, "bin")), yazici.bitir());
  return { bas, bolum };
}

async function surumKur(surum: string, parcalar: readonly (readonly Karar[])[]): Promise<void> {
  const dizin: { bas: number; bolum: number[] }[] = [];
  for (const [i, kararlar] of parcalar.entries()) dizin.push(await parcaYaz(surum, 1 + i * 1_000, kovalaraBol(topla(kararlar))));
  await R2.put(surumYolu(surum, "parcalar.json"), JSON.stringify(dizin));
}

/** Tek bölümü elle verilen satırlardan oluşan, tek parçalı sürüm. */
async function satirlardanKur(surum: string, ...parcalar: (readonly string[])[]): Promise<void> {
  const dizin: { bas: number; bolum: number[] }[] = [];
  for (const [i, satirlar] of parcalar.entries()) dizin.push(await parcaYaz(surum, 1 + i * 1_000, Array.from({ length: KOVA_SAYISI }, (_, k) => (k === KOVA ? satirlar.map((x) => `${x}\n`).join("") : ""))));
  await R2.put(surumYolu(surum, "parcalar.json"), JSON.stringify(dizin));
}

// --- çalıştırma -----------------------------------------------------------------------------------------------------------

type Okuma = { anahtar: string; ofset: number | null };
type Kosu = { sonuc: KovaSonucu; bin: Uint8Array; dizinBayt: Uint8Array; dizin: KovaDizini; okumalar: Okuma[]; yazilan: string[]; enKosut: number };

/** `getHatasi`: her R2 `get`inden önce çağrılır; hata dönerse `get` onu fırlatır. */
type Dikis = { getHatasi?: (anahtar: string) => Error | undefined | Promise<undefined> };

function baglam(okumalar: Okuma[], sayac: { acik: number; en: number }, { getHatasi }: Dikis = {}): ArsivBaglami {
  const kova = {
    get: async (anahtar: string, secenek?: R2GetOptions) => {
      okumalar.push({ anahtar, ofset: (secenek?.range as { offset: number } | undefined)?.offset ?? null });
      sayac.en = Math.max(sayac.en, ++sayac.acik);
      try {
        const hata = await getHatasi?.(anahtar);
        if (hata !== undefined) throw hata;
        return await R2.get(anahtar, secenek as R2GetOptions);
      } finally {
        sayac.acik--;
      }
    },
    head: (anahtar: string) => R2.head(anahtar),
  };
  return { env: { ARSIV_PAKET: kova } } as unknown as ArsivBaglami;
}

async function kos(kova = KOVA, { taban = null, surum = SURUM, getHatasi, ...ayar }: { taban?: string | null; surum?: string } & Partial<Omit<KovaAyari, "yaz">> & Dikis = {}): Promise<Kosu> {
  const okumalar: Okuma[] = [];
  const sayac = { acik: 0, en: 0 };
  const yazilanlar = new Map<string, Uint8Array>();
  const yaz: KovaAyari["yaz"] = async (anahtar, bayt) => {
    yazilanlar.set(anahtar, bayt.slice());
    await R2.put(anahtar, bayt);
    return bayt.byteLength;
  };
  const sonuc = await kovaAdimi(baglam(okumalar, sayac, getHatasi === undefined ? {} : { getHatasi }), { surum, taban, kova }, { ...KUCUK, ...ayar, yaz });
  const bin = yazilanlar.get(surumYolu(surum, kovaAdi(kova, "bin")))!;
  const dizinBayt = yazilanlar.get(surumYolu(surum, kovaAdi(kova, "json.gz")))!;
  return { sonuc, bin, dizinBayt, dizin: JSON.parse(await uyeCoz(dizinBayt)) as KovaDizini, okumalar, yazilan: [...yazilanlar.keys()], enKosut: sayac.en };
}

const uyeAc = (k: Pick<Kosu, "bin">, ofset: number, uzunluk: number): Promise<string> => uyeCoz(k.bin.subarray(ofset, ofset + uzunluk));
const satirlari = (metin: string): string[] => metin.split("\n").slice(0, -1);
/** Maddenin listesi, üyelerin sırasıyla. */
async function listesi(k: Kosu, madde: string): Promise<string[][]> {
  const uyeler: string[][] = [];
  for (const [, , , ofset, uzunluk] of k.dizin.maddeler[madde]!.l) uyeler.push(satirlari(await uyeAc(k, ofset, uzunluk)));
  return uyeler;
}

const tarihi = (satir: string): string | null => (JSON.parse(satir) as [string | null])[0];
/** Beklenen sıra, koddan bağımsız yazılmış: yeni tarih önde, tarihsiz sonda, eşitlikte satırın kendisi. */
const sirali = (l: readonly string[]): string[] =>
  [...l].sort((a, b) => {
    const [x, y] = [tarihi(a) ?? "", tarihi(b) ?? ""];
    return x === y ? (a < b ? -1 : 1) : x > y ? -1 : 1;
  });

async function kaliciHata(is: Promise<unknown>, ileti: string): Promise<void> {
  const hata = await is.then(
    () => undefined,
    (h: unknown) => h,
  );
  expect(hata, ileti).toBeInstanceOf(NonRetryableError);
  expect((hata as Error).message).toBe(ileti);
}

// --- testler --------------------------------------------------------------------------------------------------------------

describe("birleştirme", () => {
  test("sinirlar_plandaki_gibidir", () => {
    expect([LISTE_UYE_SATIRI, GECIS_SATIRI, KOVA_BELLEK_BAYT]).toEqual([5_000, 50_000, 8 * 2 ** 20]);
  });

  test("kova_parcalarin_toplamidir", async () => {
    const maddeler = [...KOVADAKILER.slice(0, 4), "6098/352", "4721/2", "6100/geçici 3", "5510/7/A", "7499"];
    const kararlar = sentetik(300, { maddeler });
    const s = topla(kararlar);
    await surumKur(SURUM, parcala(kararlar, 9));
    const dagilim: string[] = [];
    const listeler = new Map<string, string[]>();
    let cift = 0;
    for (let kova = 0; kova < KOVA_SAYISI; kova++) {
      const k = await kos(kova);
      expect(k.dizin).toMatchObject({ bicim: BICIM_SURUMU, surum: SURUM, kova });
      let uye = 0;
      let satir = 0;
      for (const [madde, { d, l }] of Object.entries(k.dizin.maddeler)) {
        expect(kovaNo(madde)).toBe(kova);
        dagilim.push(...satirlari(await uyeAc(k, ...d)));
        const okunan = await listesi(k, madde);
        expect(l.map((x) => x[2])).toEqual(okunan.map((x) => x.length));
        if (okunan.length > 0) listeler.set(madde, okunan.flat());
        uye += 1 + l.length;
        satir += okunan.flat().length;
      }
      expect(k.sonuc).toEqual<KovaSonucu>({ kova, kova_surumu: KOVA_SURUMU, madde: Object.keys(k.dizin.maddeler).length, cift: satir, uye, bayt: k.bin.byteLength, dizin_bayt: k.dizinBayt.byteLength });
      cift += satir;
    }
    expect(dagilim.sort().map((x) => `${x}\n`).join("")).toBe(sayimYaz(s).dagilim);
    expect([...listeler.keys()].sort()).toEqual([...s.liste.keys()].sort());
    for (const [madde, l] of s.liste) expect(listeler.get(madde), madde).toEqual(sirali(l));
    expect(cift).toBe([...s.liste.values()].reduce((t, l) => t + l.length, 0));
  });

  test("uye_bicimi_sabittir", async () => {
    // Kapının okuyucusu bu biçime göre yazıldı: değişirse BICIM_SURUMU artar.
    await surumKur(SURUM, [
      [
        ["yargitay:1", kayit({ maddeler: ["5237/53"] })],
        ["yargitay:2", kayit({ maddeler: ["5237/53"], tarih: "2022-01-10", tur: "bozma", karsi_oy: true })],
      ],
      [["yargitay:3", kayit({ maddeler: ["5237/53"], tarih: null, karsi_oy: null })], ["yargitay:4", kayit({ usul: ["5237/53", KOVADAKILER[1]!] })]],
    ]);
    const k = await kos();
    const { d, l } = k.dizin.maddeler["5237/53"]!;
    expect(await uyeAc(k, ...d)).toBe(
      [
        '["madde","5237/53","yargitay","3-hukuk-dairesi",2021,"onama",1]\n',
        '["madde","5237/53","yargitay","3-hukuk-dairesi",2022,"bozma",1]\n',
        '["madde","5237/53","yargitay","3-hukuk-dairesi",null,"onama",1]\n',
        '["usul","5237/53","yargitay","3-hukuk-dairesi",2021,"onama",1]\n',
      ].join(""),
    );
    expect(l).toEqual([["2022-01-10", "2021-05-04", 3, expect.any(Number), expect.any(Number)]]);
    expect(await uyeAc(k, l[0]![3], l[0]![4])).toBe(
      [
        '["2022-01-10","bozma","3-hukuk-dairesi",true,"yargitay:2"]\n',
        '["2021-05-04","onama","3-hukuk-dairesi",false,"yargitay:1"]\n',
        '[null,"onama","3-hukuk-dairesi",null,"yargitay:3"]\n',
      ].join(""),
    );
    // `madde` kümesinde hiç geçmeyen maddenin yalnız dağılımı vardır.
    expect(k.dizin.maddeler[KOVADAKILER[1]!]).toEqual({ d: [expect.any(Number), expect.any(Number)], l: [] });
    // Üyeler `.bin`i boşluksuz doldurur; `.json.gz` tek üyedir ve `.bin`den sonra yazılır.
    const yerler = Object.values(k.dizin.maddeler).flatMap((m) => [m.d, ...m.l.map((x) => [x[3], x[4]])]).sort((a, b) => a[0]! - b[0]!);
    let son = 0;
    for (const [ofset, uzunluk] of yerler) {
      expect(ofset).toBe(son);
      son += uzunluk!;
    }
    expect(son).toBe(k.bin.byteLength);
    expect(k.yazilan).toEqual([surumYolu(SURUM, "kova/57.bin"), surumYolu(SURUM, "kova/57.json.gz")]);
  });

  /** Kovanın içeriği değişince ikisi birlikte yenilenir. */
  const DURAN_KOVA = { surum: 1, ozet: "c984860d3769b3f1499bea0cb85a261408caccc392742117ffb6b16c9d8dae6a" };

  test("kovanin_icerigi_surumuyle_kilitlidir", async () => {
    // Duran iş, bitmiş kovayı yeniden birleştirmeden alır (`hazirKova`); onu eski kodunkinden yalnız `KOVA_SURUMU` ayırır. Girdi elle yazılmış satırlardır: sayım kurallarının değişmesi bu testi düşürmez.
    const [a, b, c] = KOVADAKILER as [string, string, string];
    const D = (kume: string, madde: string, daire: string, yil: number | null, tur: string, sayi: number): string => JSON.stringify([kume, madde, "yargitay", daire, yil, tur, sayi]);
    const L = (madde: string, yil: number | null, ...l: [tarih: string | null, tur: string, daire: string, karsi_oy: boolean | null, no: number][]): string =>
      JSON.stringify(["liste", madde, yil, l.length, l.map(([tarih, tur, daire, oy, no]) => [tarih, tur, daire, oy, `yargitay:${no}`])]);
    const ilkParca = [
      // Çok anılan madde: iki yıl ve tarihsizler; 2021 üye sınırını aşar.
      D("madde", a, "3-hukuk-dairesi", 2021, "onama", 3), D("madde", a, "3-hukuk-dairesi", 2020, "bozma", 1), D("madde", a, "örnek", null, "onama", 1), D("usul", a, "3-hukuk-dairesi", 2021, "onama", 1),
      L(a, 2020, ["2020-12-31", "bozma", "3-hukuk-dairesi", null, 4]), L(a, 2021, ["2021-01-01", "onama", "3-hukuk-dairesi", false, 1], ["2021-05-04", "onama", "3-hukuk-dairesi", false, 10], ["2021-05-04", "onama", "3-hukuk-dairesi", true, 9]),
      L(a, null, [null, "onama", "örnek", false, 5]),
      // Az anılan madde: iki parçada, tek üye.
      D("madde", b, "3-hukuk-dairesi", 2019, "onama", 1), L(b, 2019, ["2019-03-01", "onama", "3-hukuk-dairesi", false, 6]),
      // Listesi olmayan madde.
      D("usul", c, "3-hukuk-dairesi", 2021, "ret", 2),
    ];
    const ikinciParca = [
      D("madde", a, "3-hukuk-dairesi", 2021, "onama", 2), D("suc", a, "15-daire", 2021, "ret", 1), L(a, 2021, ["2021-12-31", "onama", "3-hukuk-dairesi", false, 11], ["2021-05-04", "onama", "3-hukuk-dairesi", false, 12]),
      D("madde", b, "15-daire", null, "ret", 1), D("madde", b, "3-hukuk-dairesi", 2022, "onama", 1), L(b, 2022, ["2022-02-02", "onama", "3-hukuk-dairesi", null, 13]), L(b, null, [null, "ret", "15-daire", false, 14]),
      D("usul", c, "3-hukuk-dairesi", 2021, "ret", 1),
    ];
    await satirlardanKur(SURUM, ilkParca, ikinciParca);
    const tek = await kos();
    // Aynı kararlar, ilk parçası tabandan: ekleme yolu başka içerik verirse o da görülür.
    await satirlardanKur(TABAN, ilkParca);
    await kos(KOVA, { surum: TABAN });
    await satirlardanKur(SURUM, ikinciParca);
    const ekli = await kos(KOVA, { taban: TABAN });
    for (const [ad, k] of [["tek seferde", tek], ["tabana ekleyerek", ekli]] as const) {
      // Üyelerin yeri dosyadaki sırasıyla, metni açılmış olarak girer: gzip çıktısının değişmesi içeriği değiştirmez. Dizinin üst alanları da sabit sırayla girer.
      const yerler = Object.values(k.dizin.maddeler).flatMap(({ d, l }) => [d[0], ...l.map((x) => x[3])]).sort((x, y) => x - y);
      const uye = async (ofset: number, uzunluk: number): Promise<[number, string]> => [yerler.indexOf(ofset), await uyeAc(k, ofset, uzunluk)];
      const { bicim, kova_surumu, surum, kova, maddeler, ...eklenen } = k.dizin;
      const icerik: unknown[] = [];
      for (const [madde, { d, l }] of Object.entries(maddeler)) icerik.push([madde, await uye(...d), await Promise.all(l.map(async ([yeni, eski, satir, ofset, uzunluk]) => [yeni, eski, satir, await uye(ofset, uzunluk)]))]);
      expect(Object.fromEntries(Object.entries(maddeler).map(([m, { l }]) => [m, l.map((x) => x[2])])), ad).toEqual({ [a]: [4, 1, 1, 1], [b]: [3], [c]: [] }); // sahne bölmeyi, tarihsizi ve listesizi gösterir
      expect(kova_surumu, ad).toBe(KOVA_SURUMU);
      expect(
        { surum: KOVA_SURUMU, ozet: await sha256Hex(JSON.stringify({ uye_siniri: LISTE_UYE_SATIRI, basi: { bicim, surum, kova, ...eklenen }, icerik })) },
        `Kovanın içeriği değişti (${ad}): \`sayim-kova.ts\`te \`KOVA_SURUMU\`nu artırın ve özeti yenileyin. Yarıda kalmış sayım o zaman \`kova_eski\` ile durur, \`kova/\` klasörü silinip sürdürülür (docs/kurulum.md §D.4). Kapının okuduğu biçim değiştiyse \`BICIM_SURUMU\` da artar.`,
      ).toEqual(DURAN_KOVA);
    }
  });

  test("bos_kova_bos_dizin_yazar", async () => {
    await surumKur(SURUM, [[["yargitay:1", kayit()]], [["yargitay:2", kayit()]]]);
    const k = await kos();
    expect(k.dizin).toEqual({ bicim: BICIM_SURUMU, kova_surumu: KOVA_SURUMU, surum: SURUM, kova: KOVA, maddeler: {} });
    expect(k.sonuc).toEqual({ kova: KOVA, kova_surumu: KOVA_SURUMU, madde: 0, cift: 0, uye: 0, bayt: 0, dizin_bayt: k.dizinBayt.byteLength });
  });

  test("yeniden_kosan_adim_ayni_bayti_verir", async () => {
    await surumKur(SURUM, parcala(sentetik(120), 5));
    const [a, b] = [await kos(), await kos()];
    expect(b.bin).toEqual(a.bin);
    expect(b.dizinBayt).toEqual(a.dizinBayt);
    expect(b.sonuc).toEqual(a.sonuc);
  });

  test("hazir_kova_birlestirilenin_sonucunu_verir", async () => {
    await surumKur(SURUM, parcala(sentetik(120), 5));
    for (const kova of [KOVA, KOVA + 1]) {
      const okumalar: Okuma[] = [];
      const ab = baglam(okumalar, { acik: 0, en: 0 });
      expect(await hazirKova(ab, SURUM, kova)).toBeNull();
      const { sonuc, bin } = await kos(kova);
      okumalar.length = 0;
      expect(await hazirKova(ab, SURUM, kova)).toEqual(sonuc);
      expect(okumalar).toEqual([{ anahtar: surumYolu(SURUM, kovaAdi(kova, "json.gz")), ofset: null }]); // parçalar ve üyeler açılmaz
      // Dizini yazılmamış kova yarımdır.
      await R2.delete(surumYolu(SURUM, kovaAdi(kova, "json.gz")));
      expect(await hazirKova(ab, SURUM, kova)).toBeNull();
      expect((await R2.head(surumYolu(SURUM, kovaAdi(kova, "bin"))))!.size).toBe(bin.byteLength);
    }
  });

  test("baska_kodun_kovasi_hazir_sayilmaz", async () => {
    await surumKur(SURUM, parcala(sentetik(60), 2));
    const { dizin, sonuc } = await kos();
    const ab = baglam([], { acik: 0, en: 0 });
    const dizinYaz = async (d: object): Promise<void> => {
      const yazici = new PaketYazici();
      await yazici.ekle(JSON.stringify(d));
      await R2.put(surumYolu(SURUM, kovaAdi(KOVA, "json.gz")), yazici.bitir());
    };
    for (const kova_surumu of [undefined, KOVA_SURUMU - 1, KOVA_SURUMU + 1, String(KOVA_SURUMU), null]) {
      await dizinYaz({ ...dizin, kova_surumu });
      await kaliciHata(hazirKova(ab, SURUM, KOVA), "karar_sayimi_kova_eski");
    }
    await dizinYaz(dizin);
    expect(await hazirKova(ab, SURUM, KOVA)).toEqual(sonuc);
  });

  test("tutmayan_hazir_kova_kabul_edilmez", async () => {
    await surumKur(SURUM, parcala(sentetik(60), 2));
    const { dizin, bin, dizinBayt } = await kos();
    const [ab, binAdi, dizinAdi] = [baglam([], { acik: 0, en: 0 }), surumYolu(SURUM, kovaAdi(KOVA, "bin")), surumYolu(SURUM, kovaAdi(KOVA, "json.gz"))];
    for (const x of [bin.slice(0, -1), new Uint8Array([...bin, 0]), null]) {
      await (x === null ? R2.delete(binAdi) : R2.put(binAdi, x));
      await kaliciHata(hazirKova(ab, SURUM, KOVA), "karar_sayimi_kova_tutmuyor");
    }
    await R2.put(binAdi, bin);
    for (const bozuk of [{ ...dizin, bicim: BICIM_SURUMU + 1 }, { ...dizin, surum: TABAN }, { ...dizin, kova: KOVA + 1 }, { ...dizin, maddeler: undefined }, null]) {
      const yazici = new PaketYazici();
      await yazici.ekle(JSON.stringify(bozuk));
      await R2.put(dizinAdi, yazici.bitir());
      await kaliciHata(hazirKova(ab, SURUM, KOVA), "karar_sayimi_kova_tutmuyor");
    }
    await R2.put(dizinAdi, dizinBayt.slice(0, 15));
    await kaliciHata(hazirKova(ab, SURUM, KOVA), "karar_sayimi_kova_tutmuyor");
    await R2.put(dizinAdi, dizinBayt);
    expect(await hazirKova(ab, SURUM, KOVA)).toMatchObject({ kova: KOVA, bayt: bin.byteLength });
  });
});

describe("yıla bölme ve sıra", () => {
  const [A, B, C] = KOVADAKILER as [string, string, string];
  const adet = (madde: string, tarih: string | null, n: number, bas: number): Karar[] => Array.from({ length: n }, (_, i) => [`yargitay:${bas + i}`, kayit({ maddeler: [madde], tarih })]);

  test("cok_anilan_madde_yila_bolunur_az_anilan_tek_uyedir", async () => {
    const kararlar = [
      ...[...adet(A, "2021-05-04", 5, 100), ...adet(A, "2021-09-01", 4, 200), ...adet(A, "2020-01-02", 3, 300), ...adet(A, null, 2, 400)],
      ...[...adet(B, "2021-05-04", 1, 500), ...adet(B, "2020-05-04", 2, 600), ...adet(B, null, 1, 700)], // tam sınırda: 4
      ...[...adet(C, "2021-05-04", 1, 800), ...adet(C, "2020-05-04", 4, 900)], // sınırın bir üstü
    ];
    await surumKur(SURUM, parcala(kararlar, 3));
    const k = await kos();
    const ozeti = (madde: string) => k.dizin.maddeler[madde]!.l.map(([yeni, eski, satir]) => [yeni, eski, satir]);
    expect(ozeti(A)).toEqual([
      ["2021-09-01", "2021-09-01", 4],
      ["2021-05-04", "2021-05-04", 4],
      ["2021-05-04", "2021-05-04", 1],
      ["2020-01-02", "2020-01-02", 3],
      [null, null, 2],
    ]);
    expect(ozeti(B)).toEqual([["2021-05-04", "2020-05-04", 4]]);
    expect(ozeti(C)).toEqual([
      ["2021-05-04", "2021-05-04", 1],
      ["2020-05-04", "2020-05-04", 4],
    ]);
  });

  test("uye_baska_yila_tasmaz", async () => {
    await surumKur(SURUM, parcala(sentetik(200), 4));
    const k = await kos();
    let bolunen = 0;
    for (const [madde, { l }] of Object.entries(k.dizin.maddeler)) {
      const uyeler = await listesi(k, madde);
      for (const [i, [yeni, eski, satir]] of l.entries()) {
        const tarihliler = uyeler[i]!.map(tarihi).filter((x) => x !== null);
        expect([yeni, eski]).toEqual([tarihliler[0] ?? null, tarihliler.at(-1) ?? null]);
        expect(satir).toBeLessThanOrEqual(KUCUK.uyeSatiri);
        if (l.length > 1) {
          expect(new Set(uyeler[i]!.map((x) => tarihi(x)?.slice(0, 4))).size, `${madde} ${yeni}`).toBe(1);
          bolunen++;
        }
      }
    }
    expect(bolunen).toBeGreaterThan(20);
  });

  test("yeni_tarih_once_tarihsiz_sonda", async () => {
    // Aynı günün kararları satırın kod birimi sırasındadır: `yargitay:10`, `yargitay:9`dan önce gelir.
    const kararlar: Karar[] = [...adet(A, null, 1, 1), ...adet(A, "2020-12-31", 1, 2), ...adet(A, "2021-01-01", 3, 8), ...adet(A, "2021-12-31", 1, 3), ...adet(A, "1998-05-01", 1, 4)];
    await surumKur(SURUM, parcala(kararlar, 2));
    const beklenen = [["2021-12-31", 3], ["2021-01-01", 10], ["2021-01-01", 8], ["2021-01-01", 9], ["2020-12-31", 2], ["1998-05-01", 4], [null, 1]];
    for (const uyeSatiri of [2, 4, 100]) {
      const l = (await listesi(await kos(KOVA, { uyeSatiri }), A)).flat().map((x) => JSON.parse(x) as unknown[]);
      expect(l.map((x) => [x[0], Number((x[4] as string).split(":")[1])]), `üye ${uyeSatiri}`).toEqual(beklenen);
    }
  });
});

describe("tabana ekleme", () => {
  /** `eski` taban sürümde, `yeni` onun üstünde sayılır; sonra ikisi birden tek seferde. */
  async function ikiYol(eski: readonly Karar[], yeni: readonly Karar[], ayar: Partial<Omit<KovaAyari, "yaz">> = {}): Promise<{ taban: Kosu; ekli: Kosu; tek: Kosu }> {
    await surumKur(TABAN, parcala(eski, 3));
    const taban = await kos(KOVA, { surum: TABAN, ...ayar });
    await surumKur(SURUM, parcala(yeni, 2));
    const ekli = await kos(KOVA, { taban: TABAN, ...ayar });
    await surumKur(SURUM, parcala([...eski, ...yeni], 4));
    return { taban, ekli, tek: await kos(KOVA, ayar) };
  }

  test("taban_arti_ek_tek_seferle_ayni_bayt", async () => {
    for (const ayar of [{}, { bellekBayt: 0 }, { gecisSatiri: 1_000 }]) {
      const { ekli, tek } = await ikiYol(sentetik(150), sentetik(60, { tohum: 5, bas: 5_000 }), ayar);
      expect(ekli.bin).toEqual(tek.bin);
      expect(ekli.dizinBayt).toEqual(tek.dizinBayt);
      expect(ekli.sonuc).toEqual(tek.sonuc);
      // Tabanın parçaları istenmez: yalnız kovası ve dizini okunur.
      expect(ekli.okumalar.filter((o) => o.anahtar.startsWith(surumYolu(TABAN, "parca")))).toEqual([]);
      expect(ekli.okumalar.some((o) => o.anahtar === surumYolu(TABAN, kovaAdi(KOVA, "bin")))).toBe(true);
    }
  });

  test("tabanda_az_anilan_madde_cok_anilir_olunca_yila_bolunur", async () => {
    const m = KOVADAKILER[0]!;
    const karar = (no: number, tarih: string | null): Karar => [`yargitay:${no}`, kayit({ maddeler: [m], tarih })];
    const { taban, ekli, tek } = await ikiYol([karar(1, "2021-05-04"), karar(2, "2020-05-04"), karar(3, null)], [karar(4, "2021-06-01"), karar(5, "2019-06-01")]);
    expect(taban.dizin.maddeler[m]!.l.map((x) => x.slice(0, 3))).toEqual([["2021-05-04", "2020-05-04", 3]]);
    expect(ekli.dizin.maddeler[m]!.l.map((x) => x.slice(0, 3))).toEqual([
      ["2021-06-01", "2021-05-04", 2],
      ["2020-05-04", "2020-05-04", 1],
      ["2019-06-01", "2019-06-01", 1],
      [null, null, 1],
    ]);
    expect(ekli.bin).toEqual(tek.bin);
  });

  test("bos_ek_tabani_aynen_verir", async () => {
    const { taban, ekli } = await ikiYol(sentetik(80), [["yargitay:9000", kayit()]]);
    expect(ekli.bin).toEqual(taban.bin);
    expect(ekli.dizin.maddeler).toEqual(taban.dizin.maddeler);
  });

  test("tutmayan_taban_kalici_durur", async () => {
    const kur = async (boz: (dizin: KovaDizini) => unknown): Promise<void> => {
      await surumKur(TABAN, parcala(sentetik(60), 2));
      const { dizin } = await kos(KOVA, { surum: TABAN });
      const yazici = new PaketYazici();
      await yazici.ekle(JSON.stringify(boz(dizin)));
      await R2.put(surumYolu(TABAN, kovaAdi(KOVA, "json.gz")), yazici.bitir());
      await surumKur(SURUM, [sentetik(10, { bas: 900 })]);
    };
    await kur((d) => ({ ...d, bicim: BICIM_SURUMU + 1 }));
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    await kur((d) => ({ ...d, kova: KOVA + 1 }));
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    for (const kova_surumu of [undefined, KOVA_SURUMU + 1]) {
      await kur((d) => ({ ...d, kova_surumu })); // eski kodun yanlış dağılımı yeni sürüme taşınırdı
      await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    }
    await kur((d) => ({ ...d, surum: "2026-12" }));
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    await kur((d) => d);
    await R2.delete(surumYolu(TABAN, kovaAdi(KOVA, "bin")));
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    await kur((d) => d);
    await R2.delete(surumYolu(TABAN, kovaAdi(KOVA, "json.gz")));
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    // Üyedeki satır, dizindeki sayıyla tutmuyor: iki maddenin toplamı doğru kalsa da durur.
    await kur((d) => {
      const [x, y] = Object.values(d.maddeler).filter((m) => m.l.length > 0) as [KovaDizini["maddeler"][string], KovaDizini["maddeler"][string]];
      x.l[0]![2]++;
      y.l[0]![2]--;
      return d;
    });
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_kova_tutmuyor");
  });

  test("tabanin_yillari_uyeleriyle_tutmali", async () => {
    // Toplam doğru (5), ama dağılım 2021'e 3, üyeler 2 karar yazıyor: yılın listesi eksik kalırdı.
    const m = KOVADAKILER[0]!;
    const satir = (tarih: string, no: number): string => `["${tarih}","onama","3-hukuk-dairesi",false,"yargitay:${no}"]\n`;
    const kur = async (yillar: readonly [number, number][], satirlar: readonly [number, number, number] = [2, 2, 1]): Promise<void> => {
      const yazici = new PaketYazici();
      const ekle = async (metin: string): Promise<[number, number]> => Object.values(await yazici.ekle(metin)) as [number, number];
      const d = await ekle(yillar.map(([yil, n]) => `["madde","${m}","yargitay","3-hukuk-dairesi",${yil},"onama",${n}]\n`).join(""));
      const l: KovaDizini["maddeler"][string]["l"] = [
        ["2021-05-04", "2021-05-04", satirlar[0], ...(await ekle(satir("2021-05-04", 1) + satir("2021-05-04", 2)))],
        ["2020-05-04", "2020-05-04", satirlar[1], ...(await ekle(satir("2020-05-04", 3) + satir("2020-05-04", 4)))],
        ["2020-05-04", "2020-05-04", satirlar[2], ...(await ekle(satir("2020-05-04", 5)))],
      ];
      await R2.put(surumYolu(TABAN, kovaAdi(KOVA, "bin")), yazici.bitir());
      const dizinYazici = new PaketYazici();
      await dizinYazici.ekle(JSON.stringify({ bicim: BICIM_SURUMU, kova_surumu: KOVA_SURUMU, surum: TABAN, kova: KOVA, maddeler: { [m]: { d, l } } } satisfies KovaDizini));
      await R2.put(surumYolu(TABAN, kovaAdi(KOVA, "json.gz")), dizinYazici.bitir());
    };
    await surumKur(SURUM, [[["yargitay:9", kayit()]]]);
    await kur([[2020, 3], [2021, 2]]);
    expect((await kos(KOVA, { taban: TABAN })).sonuc.cift).toBe(5);
    await kur([[2020, 2], [2021, 3]]);
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_kova_tutmuyor");
    // Yılın toplamı doğru, üyelerin satır sayıları yer değiştirmiş.
    await kur([[2020, 3], [2021, 2]], [2, 1, 2]);
    await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_kova_tutmuyor");
  });
});

describe("geçişler ve okuma", () => {
  test("parca_sirasi_ve_gecis_siniri_sonucu_degistirmez", async () => {
    const parcalar = parcala(sentetik(150), 6);
    await surumKur(SURUM, parcalar);
    const ilk = await kos();
    for (const [sira, ayar] of [
      [parcalar, { gecisSatiri: 1_000 }],
      [parcalar, { gecisSatiri: 1 }],
      [[...parcalar].reverse(), {}],
      [parcala(parcalar.flat(), 2), {}],
    ] as const) {
      await surumKur(SURUM, sira);
      const k = await kos(KOVA, ayar);
      expect(k.bin).toEqual(ilk.bin);
      expect(k.dizinBayt).toEqual(ilk.dizinBayt);
    }
  });

  const parcaOkumalari = (k: Kosu): Okuma[] => k.okumalar.filter((o) => o.anahtar.endsWith(".bin") && o.anahtar.includes("/parca/"));

  test("agir_kova_bolumleri_bellekte_tutmaz_sonuc_ayni", async () => {
    await surumKur(SURUM, parcala(sentetik(150), 8));
    const hafif = await kos();
    const agir = await kos(KOVA, { bellekBayt: 0 });
    expect(agir.bin).toEqual(hafif.bin);
    expect(agir.dizinBayt).toEqual(hafif.dizinBayt);
    // Bellekteyken her bölüm bir kez iner; değilken her geçişte yeniden. İkisi de yalnız bölümün aralığını okur.
    expect(parcaOkumalari(hafif)).toHaveLength(8);
    expect(parcaOkumalari(agir).length).toBeGreaterThan(8 * 5);
    for (const o of [...parcaOkumalari(hafif), ...parcaOkumalari(agir)]) expect(o.ofset).toBeGreaterThan(0);
    expect(agir.enKosut).toBe(6);
    expect(hafif.enKosut).toBe(6);
    // Sınır, bölümlerin toplam boyudur; eşitse bellekte kalır.
    const parcalar = await (await R2.get(surumYolu(SURUM, "parcalar.json")))!.json<{ bolum: number[] }[]>();
    const toplam = parcalar.reduce((t, p) => t + p.bolum[KOVA]!, 0);
    expect(parcaOkumalari(await kos(KOVA, { bellekBayt: toplam }))).toHaveLength(8);
    expect(parcaOkumalari(await kos(KOVA, { bellekBayt: toplam - 1 })).length).toBeGreaterThan(8);
  });

  test("agir_kova_yalniz_gereken_bolumleri_acar", async () => {
    // Her parça kendi maddesini taşır: ilk geçiş dördünü de açar, sonrakiler yalnız kendi bölümünü.
    const parcalar = KOVADAKILER.slice(0, 4).map((m, p) => Array.from({ length: 10 }, (_, i): Karar => [`yargitay:${p * 100 + i}`, kayit({ maddeler: [m] })]));
    await surumKur(SURUM, parcalar);
    expect(parcaOkumalari(await kos(KOVA, { bellekBayt: 0 }))).toHaveLength(4 + 4);
  });

  test("gecis_siniri_asilmaz", async () => {
    // Dörder satırlık dört birim, tek bölüm: ağır kovada bölüm her geçişte bir kez okunur, yani okuma sayısı geçiş sayısını verir.
    await surumKur(SURUM, [KOVADAKILER.slice(0, 4).flatMap((m, p) => Array.from({ length: 4 }, (_, i): Karar => [`yargitay:${p * 100 + i}`, kayit({ maddeler: [m] })]))]);
    for (const [gecisSatiri, gecis] of [[3, 4], [7, 4], [8, 2], [15, 2], [16, 1]] as const) {
      expect(parcaOkumalari(await kos(KOVA, { bellekBayt: 0, gecisSatiri })), `sınır ${gecisSatiri}`).toHaveLength(1 + gecis);
    }
  });

  test("tabanin_boyu_bellek_sinirina_katilir", async () => {
    // Olağan hâl: küçük ek, büyük taban. Sınır bölümlerin, tabanın kovasının ve dizininin toplamıdır.
    await surumKur(TABAN, parcala(sentetik(100), 2));
    const taban = await kos(KOVA, { surum: TABAN });
    await surumKur(SURUM, [sentetik(20, { bas: 900 })]);
    const [{ bolum }] = await (await R2.get(surumYolu(SURUM, "parcalar.json")))!.json<[{ bolum: number[] }]>();
    const tabanOkumasi = async (bellekBayt: number): Promise<number> =>
      (await kos(KOVA, { taban: TABAN, bellekBayt })).okumalar.filter((o) => o.anahtar === surumYolu(TABAN, kovaAdi(KOVA, "bin"))).length;
    const toplam = bolum[KOVA]! + taban.bin.byteLength + taban.dizinBayt.byteLength;
    expect(await tabanOkumasi(toplam)).toBe(1);
    expect(await tabanOkumasi(toplam - 1)).toBeGreaterThan(5);
  });

  test("agir_kovada_taban_da_bellekte_tutulmaz", async () => {
    await surumKur(TABAN, parcala(sentetik(100), 2));
    await kos(KOVA, { surum: TABAN });
    await surumKur(SURUM, [sentetik(20, { bas: 900 })]);
    const tabanOkumalari = (k: Kosu): number => k.okumalar.filter((o) => o.anahtar === surumYolu(TABAN, kovaAdi(KOVA, "bin"))).length;
    expect(tabanOkumalari(await kos(KOVA, { taban: TABAN }))).toBe(1);
    expect(tabanOkumalari(await kos(KOVA, { taban: TABAN, bellekBayt: 0 }))).toBeGreaterThan(5);
  });
});

describe("durma", () => {
  const m = KOVADAKILER[0]!;
  const D = (yil: number | null, sayi: number): string => JSON.stringify(["madde", m, "yargitay", "3-hukuk-dairesi", yil, "onama", sayi]);
  const K = (no: number, tarih: string | null = "2021-05-04"): unknown[] => [tarih, "onama", "3-hukuk-dairesi", false, `yargitay:${no}`];
  const L = (yil: number | null, adet: number, ...kayitlar: unknown[][]): string => JSON.stringify(["liste", m, yil, adet, kayitlar]);

  test("bozuk_ya_da_eksik_bolum_kalici_durur", async () => {
    const parcalar = parcala(sentetik(60), 3);
    const ikinci = surumYolu(SURUM, parcaAdi(1_001, "bin"));
    const baytlar = async (): Promise<Uint8Array> => new Uint8Array(await (await R2.get(ikinci))!.arrayBuffer());
    const yer = async (): Promise<[number, number]> => {
      const [, { bolum }] = await (await R2.get(surumYolu(SURUM, "parcalar.json")))!.json<[unknown, { bolum: number[] }]>();
      return [bolum.slice(0, KOVA).reduce((t, x) => t + x, 0), bolum[KOVA]!];
    };

    await kaliciHata(kos(), "karar_sayimi_parca_eksik"); // `parcalar.json` yok
    for (const ayar of [{}, { bellekBayt: 0 }]) {
      await surumKur(SURUM, parcalar);
      const saglam = await baytlar();
      const [ofset, uzunluk] = await yer();
      await R2.put(ikinci, saglam.with(ofset + Math.floor(uzunluk / 2), saglam[ofset + Math.floor(uzunluk / 2)]! ^ 0xff));
      await kaliciHata(kos(KOVA, ayar), "karar_sayimi_parca_bozuk");
      await R2.put(ikinci, saglam.slice(0, ofset + uzunluk - 5)); // bölümün ortasında kesilmiş
      await kaliciHata(kos(KOVA, ayar), "karar_sayimi_parca_bozuk");
      await R2.put(ikinci, saglam.slice(0, ofset)); // aralık nesnenin dışında
      await kaliciHata(kos(KOVA, ayar), "karar_sayimi_parca_bozuk");
      await R2.delete(ikinci);
      await kaliciHata(kos(KOVA, ayar), "karar_sayimi_parca_eksik");
    }
    // Açılan ama satırı bozuk bölüm.
    await satirlardanKur(SURUM, [D(2021, 1), L(2021, 1, K(1)).slice(0, -4)]);
    await kaliciHata(kos(), "karar_sayimi_parca_bozuk");
    expect(await R2.head(surumYolu(SURUM, kovaAdi(KOVA, "bin")))).toBeNull(); // hiçbir şey yazılmadı
  });

  test("bozuk_json_kalici_durur_iletisi_icerik_tasimaz", async () => {
    // Çözücünün kendi iletisi metinden parça taşır; kaliciHata iletinin yalnız sabit ad olduğuna bakar.
    const gz = async (metin: string): Promise<Uint8Array> => {
      const yazici = new PaketYazici();
      await yazici.ekle(metin);
      return yazici.bitir();
    };
    await surumKur(TABAN, [sentetik(20)]);
    const { dizin } = await kos(KOVA, { surum: TABAN });
    await surumKur(SURUM, [sentetik(10, { bas: 900 })]);
    const saglam = await (await R2.get(surumYolu(SURUM, "parcalar.json")))!.text();
    const [parca] = JSON.parse(saglam) as [{ bas: number; bolum: number[] }];

    const tabanlar = [
      `{"maddeler":{"${m}":x}}`,
      "null",
      JSON.stringify({ ...dizin, maddeler: undefined }),
      JSON.stringify({ ...dizin, maddeler: { [m]: null } }),
      JSON.stringify({ ...dizin, maddeler: { [m]: { d: [0, 20] } } }),
    ];
    for (const metin of tabanlar) {
      await R2.put(surumYolu(TABAN, kovaAdi(KOVA, "json.gz")), await gz(metin));
      await kaliciHata(kos(KOVA, { taban: TABAN }), "karar_sayimi_taban_tutmuyor");
    }
    for (const metin of [saglam.slice(0, -1), "", "null", "{}", "[null]", JSON.stringify([{ ...parca, bolum: parca.bolum.slice(0, -1) }]), JSON.stringify([{ ...parca, bolum: parca.bolum.with(3, null as unknown as number) }]), JSON.stringify([{ bolum: parca.bolum }])]) {
      await R2.put(surumYolu(SURUM, "parcalar.json"), metin);
      await kaliciHata(kos(), "karar_sayimi_parca_bozuk");
    }
    // Başı ve sonu sağlam, ortası bozuk satırlar: `satirCoz` listenin kayıtlarını açmaz.
    await satirlardanKur(SURUM, [D(2021, 2), L(2021, 2, K(1), K(2)).replace("],[", "],,[")]);
    await kaliciHata(kos(), "karar_sayimi_parca_bozuk");
    await satirlardanKur(SURUM, [D(2021, 1).replace("3-hukuk", "\\x-hukuk"), L(2021, 1, K(1))]);
    await kaliciHata(kos(), "karar_sayimi_parca_bozuk");
  });

  test("gecisler_arasinda_degisen_bolum_kalici_durur", async () => {
    // Aynı boyda, sağlam, ama başka maddeyi taşıyan bölüm: satırları yanlış maddenin listesine girmemeli.
    const bolum = async (madde: string): Promise<{ satirlar: string[]; boy: number }> => {
      const satirlar = [D(2021, 1), L(2021, 1, K(1))].map((x) => x.replace(m, madde));
      return { satirlar, boy: (await new PaketYazici().ekle(satirlar.map((x) => `${x}\n`).join(""))).uzunluk };
    };
    const [a, ...oburleri] = await Promise.all(KOVADAKILER.slice(1).map(bolum));
    const b = oburleri.find((x) => x.boy === a!.boy && x.satirlar[0]!.length === a!.satirlar[0]!.length)!;
    await satirlardanKur(SURUM, a!.satirlar);
    let okuma = 0;
    const getHatasi = async (anahtar: string): Promise<undefined> => {
      if (anahtar.endsWith(".bin") && ++okuma === 2) await satirlardanKur(SURUM, b.satirlar);
    };
    await kaliciHata(kos(KOVA, { bellekBayt: 0, getHatasi }), "karar_sayimi_parca_bozuk");
    expect(okuma).toBe(2);
  });

  test("gecici_r2_hatasi_kalici_sayilmaz", async () => {
    await surumKur(SURUM, parcala(sentetik(60), 3));
    const hata = new Error("R2 geçici olarak yanıt vermiyor");
    let kalan = 5;
    await expect(kos(KOVA, { getHatasi: () => (--kalan < 0 ? hata : undefined), bellekBayt: 0 })).rejects.toBe(hata);
  });

  test("tutmayan_toplam_durur", async () => {
    const dur = async (...parcalar: string[][]): Promise<void> => {
      await satirlardanKur(SURUM, ...parcalar);
      await kaliciHata(kos(), "karar_sayimi_kova_tutmuyor");
    };
    // Kontrol: aynı satırlar doğru sayılarla geçer.
    await satirlardanKur(SURUM, [D(2021, 2), L(2021, 2, K(1), K(2))], [D(2021, 1), L(2021, 1, K(3))]);
    expect((await kos()).sonuc.cift).toBe(3);

    await dur([D(2021, 2), L(2021, 2, K(1), K(2))], [D(2021, 2), L(2021, 1, K(3))]); // liste, dağılımdan kısa
    await dur([D(2021, 2), L(2021, 2, K(1), K(2))], [D(2021, 1)]); // listenin satırı hiç yok
    await dur([L(2021, 1, K(1))]); // dağılımı yok
    await dur([D(2021, 3), L(2021, 3, K(1), K(2))]); // satırda `adet`ten az kayıt
    await dur([D(2021, 1), L(2021, 1, K(1), K(2))]); // `adet`ten çok kayıt
    await dur([D(2021, 3), L(2021, 3, K(1), K(2))], [D(2021, 1), L(2021, 1, K(3), K(4))]); // biri eksik, öteki fazla: toplam tutar
    expect(await R2.head(surumYolu(SURUM, kovaAdi(KOVA, "json.gz")))).not.toBeNull(); // yalnız kontrolden kalan
  });

  test("yazim_hatasi_yayilir_dizin_yazilmaz", async () => {
    await surumKur(SURUM, parcala(sentetik(30), 2));
    const hata = new NonRetryableError("karar_sayimi_r2_kotasi_dolu");
    const yazilan: string[] = [];
    const yaz = async (anahtar: string): Promise<number> => {
      yazilan.push(anahtar);
      throw hata;
    };
    await expect(kovaAdimi(baglam([], { acik: 0, en: 0 }), { surum: SURUM, taban: null, kova: KOVA }, { ...KUCUK, yaz })).rejects.toBe(hata);
    expect(yazilan).toEqual([surumYolu(SURUM, kovaAdi(KOVA, "bin"))]);
  });
});
