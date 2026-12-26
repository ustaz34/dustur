// Vektörü henüz üretilmemiş belge anlam listesinde bulunamaz (tur 6, şerit P): mevzuat aramasında birleşik sırada bu yüzden geriye düşmez; konuyu başlığında taşıyan madde birleşik sırada da öndedir.
// Karar aramasında ve türsüz aramada ikisi de yapılmaz: vektörsüz belge çoktur, doldurma yalnız anlamla bulunanı listenin sonuna iterdi.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { arsivAra, ATIF_SKORU } from "../../src/arsiv/ara";
import { arsivMevzuatAra } from "../../src/arsiv/mevzuat-kolu";
import type { ArsivIsabeti } from "../../src/arsiv/tipler";
import type { MevzuatKunye } from "../../src/tipler";
import { DB, kanun, karar, sahteBaglam, temizle, yakinlikYaniti, yazBelge, type SahteBaglam } from "./sicak-ortak";

beforeEach(async () => {
  await temizle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const yalniz = { vektorle: false };
const dolgu = (n: number): string => "başka hükümler saklıdır, ".repeat(n);
const kanunUri = (no: number): string => `tr://kanun/${no}`;
const kararUri = (no: number): string => `tr://yargitay/3-hukuk-dairesi/2020-${no}/2021-${no}`;
const sira = (l: readonly ArsivIsabeti[]): [string, number][] => l.map((i) => [i.belge_kimlik, i.skor]);

/** Kelime sırası 1, 2, 3, 4: her belge konuyu bir kez anar, sonraki daha uzundur. */
async function dortBelge(ab: SahteBaglam, tur: "mevzuat" | "karar"): Promise<string[]> {
  for (const n of [1, 2, 3, 4]) {
    const metin = `Zürafa ${dolgu(4 * n)}sayılır.`;
    if (tur === "mevzuat") await yazBelge(ab, kanun(`${3000 + n}`), `MADDE 1 – ${metin}`, yalniz);
    else await yazBelge(ab, karar({ kimlik: `yargitay:${n}`, esas_no: `2020/${n}`, karar_no: `2021/${n}` }), metin, yalniz);
  }
  return [1, 2, 3, 4].map((n) => (tur === "mevzuat" ? kanunUri(3000 + n) : kararUri(n)));
}
const durum = (kimlik: string, d: "tamam" | "vektor_bekliyor" | "yalniz_fts", sayi = 0): Promise<unknown> => DB.prepare("UPDATE belge SET indeks_durumu = ?2, vektor_sayisi = ?3 WHERE kimlik = ?1").bind(kimlik, d, sayi).run();
const anlam = (ab: SahteBaglam, kimlikler: readonly string[]) => vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(kimlikler));

describe("vektörsüz belge, mevzuat aramasında", () => {
  const tur = "mevzuat";

  test.each([
    ["vektor_bekliyor", 0],
    ["vektor_bekliyor", 3], // vektörlerinin bir bölümü yazılmış
    ["yalniz_fts", 0],
  ] as const)("anlam listesinde olamadığı için geriye düşmez: %s, %i vektör", async (d, sayi) => {
    const ab = sahteBaglam();
    const [b1, b2, b3, b4] = (await dortBelge(ab, tur)) as [string, string, string, string];
    await durum(b1, d, sayi);
    for (const b of [b2, b3, b4]) await durum(b, "tamam", 1);
    anlam(ab, [b2, b3, b4]);
    expect(sira((await arsivAra(ab, { metin: "zürafa", tur })).isabetler)).toEqual([[b1, 2 / 61], [b2, 1 / 62 + 1 / 61], [b3, 1 / 63 + 1 / 62], [b4, 1 / 64 + 1 / 63]]);
  });

  test("eksik pay kendi kelime sırasıyla dolar: iki listede de daha önde olanı geçmez, vektörlünün puanı değişmez", async () => {
    const ab = sahteBaglam();
    const [b1, b2, b3, b4] = (await dortBelge(ab, tur)) as [string, string, string, string];
    for (const b of [b1, b2, b4]) await durum(b, "tamam", 1);
    anlam(ab, [b1, b2]);
    const s = await arsivAra(ab, { metin: "zürafa", tur });
    expect(sira(s.isabetler)).toEqual([[b1, 2 / 61], [b2, 2 / 62], [b3, 2 / 63], [b4, 1 / 64]]);
  });

  test("bütün belgeler vektörlüyken anlam aramasının bulmadığı belge geride kalır", async () => {
    const ab = sahteBaglam();
    const [b1, b2, b3, b4] = (await dortBelge(ab, tur)) as [string, string, string, string];
    for (const b of [b1, b2, b3, b4]) await durum(b, "tamam", 1);
    anlam(ab, [b2, b3, b4]);
    expect(sira((await arsivAra(ab, { metin: "zürafa", tur })).isabetler)).toEqual([[b2, 1 / 62 + 1 / 61], [b3, 1 / 63 + 1 / 62], [b4, 1 / 64 + 1 / 63], [b1, 1 / 61]]);
  });

  test("anlam listesi boşsa ya da düştüyse puanlar kelime sırasınındır", async () => {
    const ab = sahteBaglam();
    const belgeler = await dortBelge(ab, tur);
    await durum(belgeler[1]!, "tamam", 1);
    const beklenen = belgeler.map((b, i) => [b, 1 / (61 + i)]);
    anlam(ab, []);
    expect(sira((await arsivAra(ab, { metin: "zürafa", tur })).isabetler)).toEqual(beklenen);
    vi.spyOn(ab.depo, "query").mockRejectedValue(new Error("sahte"));
    const s = await arsivAra(ab, { metin: "zürafa", tur });
    expect(sira(s.isabetler)).toEqual(beklenen);
    expect(s.uyarilar).toEqual(["arsiv_kolu_hata/vektor"]);
  });
});

test.each([
  ["karar", "karar"],
  ["türsüz", undefined],
] as const)("%s aramada doldurma yoktur: vektörsüz kelime sonuçları, yalnız anlamla bulunan kararı geriye itmez", async (_ad, tur) => {
  const ab = sahteBaglam();
  const [b1, b2, b3, b4] = (await dortBelge(ab, "karar")) as [string, string, string, string];
  await yazBelge(ab, karar({ kimlik: "yargitay:5", esas_no: "2020/5", karar_no: "2021/5" }), "Uzun boyunlu hayvanın bakımı.", yalniz);
  await durum(kararUri(5), "tamam", 1);
  anlam(ab, [kararUri(5)]);
  const s = await arsivAra(ab, { metin: "zürafa", ...(tur === undefined ? {} : { tur }) });
  expect(sira(s.isabetler)).toEqual([[b1, 1 / 61], [kararUri(5), 1 / 61], [b2, 1 / 62], [b3, 1 / 63], [b4, 1 / 64]]);
});

test("kanun anılan aramada öbür kanunların vektörsüzü de geriye düşmez", async () => {
  const ab = sahteBaglam();
  const [b1, b2, b3, b4] = (await dortBelge(ab, "mevzuat")) as [string, string, string, string];
  for (const b of [b2, b3, b4]) await durum(b, "tamam", 1);
  anlam(ab, [b2, b3, b4]);
  const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: b4 });
  expect(sira(s.isabetler)).toEqual([[b1, 2 / 61], [b2, 1 / 62 + 1 / 61], [b3, 1 / 63 + 1 / 62]]);
});

describe("konuyu başlığında taşıyan madde birleşik sırada da öndedir", () => {
  /** 5271 ile 6100 konuyu metninde çok anar ve iki listede de vardır; 2577 m.2'nin başlığı konunun kendisidir. */
  async function kur(baslikli: "tamam" | "vektor_bekliyor"): Promise<SahteBaglam> {
    const ab = sahteBaglam();
    const maddeler = (...m: [string, string][]): string => m.map(([b, h], i) => `${b}\nMADDE ${i + 1} – (1) ${h}`).join("\n\n");
    const cokAnan = "Zürafa bakımı, zürafa bakımı ve zürafa bakımı.";
    for (const no of ["5271", "6100"]) await yazBelge(ab, kanun(no), maddeler(["Süre", cokAnan], ["Yürürlük", "Yayımı tarihinde yürürlüğe girer."]), yalniz);
    await yazBelge(ab, kanun("2577"), maddeler(["Kapsam", "Zürafaya ilişkin işler bu Kanuna tabidir."], ["Zürafa bakımı", `${dolgu(25)}uygulanır.`]), yalniz);
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam'").run();
    await durum(kanunUri(2577), baslikli);
    return ab;
  }

  test.each(["tamam", "vektor_bekliyor"] as const)("%s", async (d) => {
    const ab = await kur(d);
    anlam(ab, [5271, 6100].map(kanunUri));
    const s = await arsivAra(ab, { metin: "zürafa bakımı", tur: "mevzuat" });
    expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no])).toEqual([[kanunUri(2577), "2"], [kanunUri(5271), "1"], [kanunUri(6100), "1"]]);
    const skorlar = s.isabetler.map((i) => i.skor);
    expect(skorlar).toEqual([...skorlar].sort((a, b) => b - a));
    expect(skorlar.slice(1)).toEqual([1 / 62 + 1 / 61, 1 / 63 + 1 / 62]); // öbürlerinin puanı kendi puanıdır
    expect(s.digerParcalar!.every((i) => i.skor < s.isabetler.find((x) => x.belge_kimlik === i.belge_kimlik)!.skor)).toBe(true);
  });

  test("başlığı tutan kanunlar puan sırasındadır; her biri kelime sırasında önde olan başlıklı maddesiyle görünür", async () => {
    const ab = await kur("tamam");
    anlam(ab, [2577, 5271, 6100].map(kanunUri)); // her birinin ilk parçası: 2577 m.1
    await yazBelge(ab, kanun("7201"), `Zürafa bakımı\nMADDE 1 – (1) Zürafa bakımı.\n\nZürafa bakımı usulü\nMADDE 2 – (1) ${dolgu(30)}uygulanır.`, yalniz);
    const s = await arsivAra(ab, { metin: "zürafa bakımı", tur: "mevzuat" });
    expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no]).slice(0, 2)).toEqual([[kanunUri(7201), "1"], [kanunUri(2577), "2"]]);
  });

  // Kanun numarası taşıyan sorguyu ancak numaraları yalın sayan bir başlık tutar (`2577 sayılı` aramada tek belirteçtir): iki kural bu biçimde karşılaşır.
  test("atıfla bulunan kanun başlığı tutan kanunun da önündedir", async () => {
    const ab = await kur("tamam");
    await yazBelge(ab, kanun("7201"), `Kapsam\nMADDE 1 – (1) Kapsam.\n\n2577 ve 5271 ilişkisi\nMADDE 2 – (1) ${dolgu(5)}yapılır.`, yalniz);
    const s = await arsivAra(ab, { metin: "2577 5271 madde 1", tur: "mevzuat" });
    expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no, i.skor === ATIF_SKORU])).toEqual([[kanunUri(2577), "1", true], [kanunUri(5271), "1", true], [kanunUri(7201), "2", false], [kanunUri(6100), "1", false]]);
  });

  describe("başlıklı maddenin yerinden ettiği madde yanıtta kalır", () => {
    /** 7201 konuyu başlığında taşır, kelime sırasında öndedir; 2577'nin ilk maddesi (`ilk`) anlam listesinin başındadır, sonraki `n` maddesinin başlığı konudur. */
    async function ipotekBicimi(ilk: string, n = 1, onde = 1): Promise<SahteBaglam> {
      const ab = sahteBaglam();
      for (let i = 0; i < onde; i++) await yazBelge(ab, kanun(`${7201 + i}`), "Zürafa bakımı\nMADDE 1 – (1) Zürafa bakımı.\n\nSüre\nMADDE 2 – (1) Süre.", yalniz);
      const basliklilar = Array.from({ length: n }, (_, i) => `Zürafa bakımı\nMADDE ${i + 2} – (1) ${dolgu(5 + i)}uygulanır.`);
      await yazBelge(ab, kanun("2577"), [`Kapsam\nMADDE 1 – (1) ${ilk}`, ...basliklilar].join("\n\n"), yalniz);
      await durum(kanunUri(2577), "tamam", 1);
      return ab;
    }
    const ilkMaddeler = [
      ["yalnız anlam listesinde", "Uzun boyunlu hayvanın beslenmesi bu Kanuna tabidir."],
      ["iki listede de", "Zürafa bakımına ilişkin işler ve zürafa bakımı bu Kanuna tabidir."],
    ] as const;

    const maddeleri = async (ab: SahteBaglam): Promise<string[]> =>
      ((await arsivMevzuatAra(ab, { ifade: "zürafa bakımı", boyut: 20 })).ogeler as MevzuatKunye[]).find((k) => k.mevzuat_no === "2577")!.eslesen_maddeler!.map((m) => m.madde_no);

    test.each(ilkMaddeler)("%s: başlıklı maddenin ardında, kanunun puanıyla, bir kez", async (_ad, ilk) => {
      const ab = await ipotekBicimi(ilk);
      anlam(ab, [kanunUri(2577)]);
      const s = await arsivAra(ab, { metin: "zürafa bakımı", tur: "mevzuat" });
      const kanunun = [...s.isabetler, ...s.digerParcalar!].filter((i) => i.belge_kimlik === kanunUri(2577));
      expect(kanunun.map((i) => [i.madde_no, i.skor])).toEqual([["2", 1 / 62 + 1 / 61], ["1", 1 / 62 + 1 / 61]]);
      expect(await maddeleri(ab)).toEqual(["2", "1"]);
    });

    test("kanunun madde sınırı ve ek madde eşiği onu kesmez", async () => {
      const cok = await ipotekBicimi(ilkMaddeler[0][1], 7);
      anlam(cok, [kanunUri(2577)]);
      expect(await maddeleri(cok)).toEqual(["2", "1", "3", "4", "5"]);
      await temizle();
      const gerideki = await ipotekBicimi(ilkMaddeler[0][1], 1, 14); // 2577 kelime listesinde 15., anlam listesinde 12.
      for (let i = 0; i < 11; i++) await durum(kanunUri(7201 + i), "tamam", 1);
      anlam(gerideki, [...Array.from({ length: 11 }, (_, i) => kanunUri(7201 + i)), kanunUri(2577)]);
      expect(await maddeleri(gerideki)).toEqual(["2", "1"]);
    });
  });

  test("yalnız mevzuatta: türü verilmeyen aramada puan sırası kalır", async () => {
    const ab = await kur("tamam");
    anlam(ab, [5271, 6100].map(kanunUri));
    expect((await arsivAra(ab, { metin: "zürafa bakımı" })).isabetler.at(-1)!.belge_kimlik).toBe(kanunUri(2577));
  });
});
