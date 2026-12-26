// Mevzuat aramasında konuyu başlığında taşıyan maddenin öne gelmesi (tur 6, şerit H): `basligaGore`nin `arsivAra`ya bağlanışı. Kuralın kendisi `baslik-sirasi.test.ts`te sınanır.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { arsivAra } from "../../src/arsiv/ara";
import { DB, kanun, sahteBaglam, temizle, yakinlikYaniti, yazBelge } from "./sicak-ortak";

beforeEach(async () => {
  await temizle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const yalniz = { vektorle: false };
/** Maddelerin kenar başlığı `MADDE N` satırının üstündedir (kaynaktaki biçim). */
const metin = (...maddeler: [baslik: string, hukum: string][]): string => maddeler.map(([b, h], i) => `${b}\nMADDE ${i + 1} – (1) ${h}`).join("\n\n");
const dolgu = (n: number): string => "başka hükümler saklıdır, ".repeat(n);

/** 5271 m.2 konuyu metninde çok anar; 5237 m.3 konuyu düzenler ama uzundur, m.2 ile m.4 onu birer kez anar. */
async function kur() {
  const ab = sahteBaglam();
  await yazBelge(ab, kanun("5271"), metin(["Amaç", "Bu Kanunun amacı usulü düzenlemektir."], ["Tutuklama nedenleri", "Zürafa bakımı, zürafa bakımı ve zürafa bakımı."], ["Yürürlük", "Bu Kanun yayımı tarihinde yürürlüğe girer."]), yalniz);
  await yazBelge(ab, kanun("5237"), metin(["Amaç", "Bu Kanunun amacı düzeni korumaktır."], ["Tanımlar", `Zürafa bakımı ${dolgu(3)}sayılır.`], ["Zürafa bakımı", `${dolgu(25)}uygulanır.`], ["Süre", `Zürafa bakımı ${dolgu(8)}sayılır.`]), yalniz);
  return ab;
}

test("mevzuatta_konuyu_basliginda_tasiyan_madde_one_gelir_obur_parcalar_yeni_siradan_sayilir", async () => {
  const s = await arsivAra(await kur(), { metin: "zürafa bakımı", tur: "mevzuat" });
  expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no])).toEqual([["tr://kanun/5237", "3"], ["tr://kanun/5271", "2"]]);
  expect(s.isabetler[0]!.alinti).toMatch(/^Zürafa bakımı MADDE 3 /);
  // Kelime listesi: 5237 m.3, 5271 m.2, 5237 m.2, 5237 m.4
  expect(s.digerParcalar!.map((i) => [i.madde_no, i.skor])).toEqual([["2", 1 / 63], ["4", 1 / 64]]);
});

test("numarasiyla_yazilan_madde_konudan_tek_soz_kaliyorsa_ilk_kayitta_kalir", async () => {
  const ab = sahteBaglam();
  await yazBelge(ab, kanun("4721"), metin(["Amacı ve niteliği", `Zürafa ${dolgu(5)}sayılır.`], ["Zürafa bakımı", `${dolgu(10)}uygulanır.`], ["Zürafanın terkini", `${dolgu(10)}yapılır.`]), yalniz);
  const ilki = async (ifade: string) => (await arsivAra(ab, { metin: ifade, tur: "mevzuat" })).isabetler[0]!.madde_no;
  expect(await ilki("madde 1 zürafa")).toBe("1");
  expect(await ilki("madde 1 zürafa bakımı")).toBe("2"); // iki söz: başlığında ikisini de taşıyan
});

test("anlam_listesinin_sirasi_degismez", async () => {
  const ab = sahteBaglam();
  const yururluk: [string, string] = ["Yürürlük", "Bu Kanun yayımı tarihinde yürürlüğe girer."];
  await yazBelge(ab, kanun("5271"), metin(["Süre", "Süreler bu Kanuna göre hesaplanır."], yururluk), yalniz);
  await yazBelge(ab, kanun("5237"), metin(["Zürafa bakımı", "Usulü yönetmelikle düzenlenir."], yururluk), yalniz);
  await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam'").run();
  vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(["tr://kanun/5271", "tr://kanun/5237"]));
  const s = await arsivAra(ab, { metin: "zürafa bakımı", tur: "mevzuat" });
  // 5237 kelime listesinde birinci, anlam listesinde ikincidir: başlığı orada öne geçirmez
  expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no, i.skor])).toEqual([["tr://kanun/5237", "1", 1 / 61 + 1 / 62], ["tr://kanun/5271", "1", 1 / 61]]);
});

test("turu_verilmeyen_aramanin_sirasi_degismez", async () => {
  const s = await arsivAra(await kur(), { metin: "zürafa bakımı" });
  expect(s.isabetler.map((i) => [i.belge_kimlik, i.madde_no])).toEqual([["tr://kanun/5271", "2"], ["tr://kanun/5237", "2"]]);
});
