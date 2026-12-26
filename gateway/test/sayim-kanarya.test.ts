// `tools/sayim-kanarya/karsilastir.mjs`: K-1 karşılaştırmasının kuralları ve komut satırı. Düz Node, ağ yok; kayıtlar uydurmadır. Yeni kodun sayımıyla uçtan uca: `arsiv/sayim-kanarya.workers.test.ts`.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

import { afterEach, describe, expect, test, vi } from "vitest";

import { araliklar, calistir, denemeOku, karsilastir, yukler, type DenemePlani, type Sayimlar } from "../../tools/sayim-kanarya/karsilastir.mjs";

const PLAN: DenemePlani = [
  [[{ paket: "a", dilimler: [{ paket: "a", bas: 1, son: 2, satir: 2 }], eksik: false }], [{ paket: "b", dilimler: [{ paket: "b", bas: 3, son: 3, satir: 1 }], eksik: false }]],
  [[{ paket: "c", dilimler: [{ paket: "c", bas: 100, son: 100, satir: 1 }], eksik: false }]],
];
const ARALIKLAR = [{ bas: 1, son: 3, satir: 3 }, { bas: 100, son: 100, satir: 1 }];

type Satir = readonly [kume: string, madde: string, daire: string, yil: number | null, tur: string, sayi: number];
const dagilimMetni = (l: readonly Satir[]): string => l.map(([kume, madde, daire, yil, tur, sayi]) => `${JSON.stringify([kume, madde, "yargitay", daire, yil, tur, sayi])}\n`).join("");
const kayit = (no: number, tur = "onama"): unknown[] => ["2021-05-04", tur, "3-hukuk-dairesi", false, `yargitay:${no}`];
const listeMetni = (l: Readonly<Record<string, unknown[][]>>): string => Object.entries(l).map((x) => `${JSON.stringify(x)}\n`).join("");
const GENEL = `${JSON.stringify(["yargitay", "3-hukuk-dairesi", 2021, "onama", 4])}\n`;

const DAGILIM: Satir[] = [["madde", "6098/352", "3-hukuk-dairesi", 2021, "onama", 2], ["karsi_oy", "5510/21", "3-hukuk-dairesi", 2021, "onama", 1]];
const LISTE = { "6098/352": [kayit(1), kayit(2)] };
const deneme = (): Sayimlar => denemeOku({ dagilim: dagilimMetni(DAGILIM), genel: GENEL, liste: listeMetni(LISTE) });
const surumler = [{ surum: "2027-01-kanarya-1a", bas: 1, son: 3, kunye_satiri: 3, islenen: 3, durum: "tamam" }, { surum: "2027-01-kanarya-1b", bas: 100, son: 100, kunye_satiri: 1, islenen: 1, durum: "tamam" }];
const yeni = (d: readonly Satir[], l: Readonly<Record<string, unknown[][]>> = LISTE, genel = GENEL, s = surumler) => ({ ...denemeOku({ dagilim: dagilimMetni(d), genel, liste: listeMetni(l) }), surumler: s });

describe("yükler", () => {
  test("aralik_basina_bir_kismi_surum", () => {
    expect(araliklar(PLAN)).toEqual(ARALIKLAR);
    expect(yukler(PLAN)).toEqual([{ is: "say", surum: "2027-01-kanarya-1a", bas: 1, son: 3 }, { is: "say", surum: "2027-01-kanarya-1b", bas: 100, son: 100 }]);
  });

  test("bitisik_olmayan_aralik_reddedilir", () => {
    // Aradaki satırlar da sayılırdı: paketin bir dilimi başka aralıkta kalmış olabilir.
    const dagilmis: DenemePlani = [[[{ paket: "a", dilimler: [{ paket: "a", bas: 1, son: 2, satir: 2 }, { paket: "a", bas: 3_000_000, son: 3_000_001, satir: 2 }], eksik: false }]]];
    expect(() => yukler(dagilmis)).toThrow("aralık 1 bitişik değil: 2 ile 3000000 arasında sayılmamış satır var");
    expect(() => yukler([[]])).toThrow("aralık 1 boş");
  });
});

describe("karşılaştırma", () => {
  const sonuc = (d: readonly Satir[], l?: Readonly<Record<string, unknown[][]>>, genel?: string, s?: typeof surumler) => karsilastir(ARALIKLAR, deneme(), yeni(d, l, genel, s));

  test("ayni_sayim_tutar", () => {
    expect(sonuc(DAGILIM)).toEqual({ sorunlar: [], karar: 4, artan: {}, eklenen: {} });
  });

  test("yeni_okunan_kanunda_artis_tutar", () => {
    // Karşı oyda görülen madde artık gövdede de okunuyor: karşı oy kümesinden sayıma geçer. Başka bir kararda yeni okunan madde eklenir.
    const d: Satir[] = [DAGILIM[0]!, ["madde", "5510/21", "3-hukuk-dairesi", 2021, "onama", 1], ["madde", "1475/14", "3-hukuk-dairesi", 2021, "onama", 1], ["suc", "1475/14", "3-hukuk-dairesi", 2021, "onama", 1]];
    expect(sonuc(d, { ...LISTE, "5510/21": [kayit(3)], "1475/14": [kayit(1)] })).toEqual({ sorunlar: [], karar: 4, artan: { "1475": 1, "5510": 1 }, eklenen: { "1475": 1, "5510": 1 } });
  });

  test("baska_kanunda_fark_tutmaz", () => {
    const { sorunlar } = sonuc([...DAGILIM, ["madde", "4857/41", "3-hukuk-dairesi", 2021, "onama", 1]], { ...LISTE, "4857/41": [kayit(1)] });
    expect(sorunlar).toEqual(["dağılım: madde 4857/41 (yargitay, 3-hukuk-dairesi, 2021, onama) 0 → 1; bu kanunun atfı değişmemeliydi", "liste: 4857/41 maddesine 1 kayıt eklendi; bu kanunun atfı değişmemeliydi"]);
  });

  test("eksilme_tutmaz", () => {
    expect(sonuc([["madde", "6098/352", "3-hukuk-dairesi", 2021, "onama", 1], DAGILIM[1]!], { "6098/352": [kayit(1)] }).sorunlar).toEqual([
      "dağılım: madde 6098/352 (yargitay, 3-hukuk-dairesi, 2021, onama) 2 → 1; bu kanunun atfı değişmemeliydi",
      "liste: 6098/352 maddesinde 1 kayıt eksik ya da farklı",
    ]);
    // Karşı oydan düşen madde sayıma geçmediyse kaybolmuştur.
    expect(sonuc([DAGILIM[0]!]).sorunlar).toEqual(["dağılım: 5510/21 (yargitay, 3-hukuk-dairesi, 2021, onama) kümelerinin toplamı 1 → 0"]);
    // Yeni okunan kanunda da sayım azalmaz.
    const once = denemeOku({ dagilim: dagilimMetni([["madde", "5510/21", "3-hukuk-dairesi", 2021, "onama", 2]]), genel: GENEL, liste: "" });
    const sonra = yeni([["madde", "5510/21", "3-hukuk-dairesi", 2021, "onama", 1], ["degistiren", "5510/21", "3-hukuk-dairesi", 2021, "onama", 1]], {});
    expect(karsilastir(ARALIKLAR, once, sonra).sorunlar).toEqual(["dağılım: madde 5510/21 (yargitay, 3-hukuk-dairesi, 2021, onama) 2 → 1; yalnız artabilirdi"]);
  });

  test("hukum_turu_ve_kaydi_degisen_karar_tutmaz", () => {
    const genel = `${JSON.stringify(["yargitay", "3-hukuk-dairesi", 2021, "bozma", 1])}\n${JSON.stringify(["yargitay", "3-hukuk-dairesi", 2021, "onama", 3])}\n`;
    expect(sonuc(DAGILIM, { "6098/352": [kayit(1), kayit(2, "bozma")] }, genel).sorunlar).toEqual([
      "genel: yargitay, 3-hukuk-dairesi, 2021, onama 4 → 3; mahkeme, daire, yıl ya da hüküm türü değişmemeliydi",
      "genel: yargitay, 3-hukuk-dairesi, 2021, bozma 0 → 1; mahkeme, daire, yıl ya da hüküm türü değişmemeliydi",
      "liste: 6098/352 maddesinde 1 kayıt eksik ya da farklı",
      "liste: 6098/352 maddesine 1 kayıt eklendi; bu kanunun atfı değişmemeliydi",
    ]);
  });

  test("yanlis_ya_da_eksik_surum_tutmaz", () => {
    const bas = (s: typeof surumler): string[] => sonuc(DAGILIM, LISTE, GENEL, s).sorunlar;
    expect(bas([surumler[0]!])).toEqual(["aralık 100–100: bu sınırlarla bitmiş sürüm yok", "karar sayısı 4 → 3"]);
    expect(bas([surumler[0]!, { ...surumler[1]!, son: 101 }])).toEqual(["aralık 100–100: bu sınırlarla bitmiş sürüm yok", "sürüm 2027-01-kanarya-1b (100–101) denemenin aralığı değil"]);
    expect(bas([surumler[0]!, { ...surumler[1]!, durum: "denetim_farkli" }])).toEqual(["sürüm 2027-01-kanarya-1b: durum denetim_farkli"]);
    expect(bas([surumler[0]!, { ...surumler[1]!, kunye_satiri: 2 }])).toEqual(["sürüm 2027-01-kanarya-1b: 2 künye satırı saydı, denemede 1"]);
    // Aynı karar iki sürümde: toplam tutsa da liste yineler.
    expect(sonuc(DAGILIM, { "6098/352": [kayit(1), kayit(2), kayit(2)] }).sorunlar).toEqual(["liste: 6098/352 maddesinde yinelenen kayıt var"]);
  });
});

describe("komut satırı", () => {
  afterEach(() => void vi.restoreAllMocks());
  /** Belgedeki yerleşim: `deneme/` ve sürüm başına bir dizin. */
  function kur(d: readonly Satir[] = DAGILIM): string {
    const kok = mkdtempSync(join(tmpdir(), "sayim-kanarya-"));
    const yaz = (ad: string, icerik: string | Uint8Array): void => {
      mkdirSync(dirname(join(kok, ad)), { recursive: true });
      writeFileSync(join(kok, ad), icerik);
    };
    yaz("deneme/plan.json", JSON.stringify(PLAN));
    yaz("deneme/dagilim.json.gz", gzipSync(dagilimMetni(DAGILIM)));
    yaz("deneme/genel.json.gz", gzipSync(GENEL));
    yaz("deneme/liste.json.gz", gzipSync(listeMetni(LISTE)));
    // Bütün kayıtlar ilk sürümün ilk kovasındadır; öbür kovalar boştur.
    const maddeler = [...new Set(d.map((x) => x[1]))];
    for (const [i, s] of surumler.entries()) {
      const bin: Uint8Array[] = [];
      const ekle = (metin: string): [number, number] => {
        const uye = gzipSync(metin);
        const ofset = bin.reduce((t, x) => t + x.byteLength, 0);
        bin.push(uye);
        return [ofset, uye.byteLength];
      };
      const dizin = Object.fromEntries(
        (i === 0 ? maddeler : []).map((m) => {
          const l = (LISTE as Record<string, unknown[][]>)[m] ?? [];
          const uye = l.length === 0 ? [] : [["2021-05-04", "2021-05-04", l.length, ...ekle(l.map((x) => `${JSON.stringify(x)}\n`).join(""))]];
          return [m, { d: ekle(dagilimMetni(d.filter((x) => x[1] === m))), l: uye }];
        }),
      );
      yaz(`${s.surum}/ozet.json`, JSON.stringify(s));
      yaz(`${s.surum}/genel.json.gz`, gzipSync(i === 0 ? GENEL : ""));
      for (let k = 0; k < 64; k++) {
        const kk = String(k).padStart(2, "0");
        yaz(`${s.surum}/kova/${kk}.json.gz`, gzipSync(JSON.stringify({ bicim: 1, surum: s.surum, kova: k, maddeler: k === 0 ? dizin : {} })));
        if (k === 0) yaz(`${s.surum}/kova/${kk}.bin`, Buffer.concat(bin));
      }
    }
    return kok;
  }
  const kos = async (...argv: string[]): Promise<{ kod: number; cikti: string }> => {
    const satirlar: string[] = [];
    const kod = await calistir(argv, (x) => void satirlar.push(x));
    return { kod, cikti: satirlar.join("\n") };
  };

  test("yuk_komutu_yukleri_basar", async () => {
    const { kod, cikti } = await kos("yuk", join(kur(), "deneme"));
    expect([kod, cikti]).toEqual([0, '{"is":"say","surum":"2027-01-kanarya-1a","bas":1,"son":3}\n{"is":"say","surum":"2027-01-kanarya-1b","bas":100,"son":100}']);
  });

  test("karsilastir_komutu_sonucu_ve_cikis_kodunu_verir", async () => {
    const ayni = await kos("karsilastir", kur());
    expect(ayni).toEqual({ kod: 0, cikti: "karar: 4; hüküm türü farkı 0\nyeni okunan kanunlarda artan dağılım: 0; listeye eklenen kayıt: 0\nTUTUYOR" });
    const artan = await kos("karsilastir", kur([...DAGILIM, ["usul", "2004/363", "3-hukuk-dairesi", 2021, "onama", 3]]));
    expect(artan).toEqual({ kod: 0, cikti: "karar: 4; hüküm türü farkı 0\nyeni okunan kanunlarda artan dağılım: 3 (2004: 3); listeye eklenen kayıt: 0\nTUTUYOR" });
    const farkli = await kos("karsilastir", kur([...DAGILIM, ["usul", "6100/353", "3-hukuk-dairesi", 2021, "onama", 3]]));
    expect(farkli.kod).toBe(1);
    expect(farkli.cikti).toMatch(/dağılım: usul 6100\/353 .*\nTUTMUYOR: 1 fark$/);
    expect(farkli.cikti).not.toContain("yargitay:"); // karar kimliği yazılmaz
  });

  test("eksik_dosya_ve_yanlis_komut_iki_ile_cikar", async () => {
    const kok = kur();
    expect(await kos("karsilastir", join(kok, "deneme"))).toEqual({ kod: 2, cikti: expect.stringContaining("okunamadı") });
    expect((await kos()).kod).toBe(2);
    expect((await kos("yuk")).cikti).toContain("Kullanım");
  });
});
