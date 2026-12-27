// Makale deposunun eksikleri (`doktrin/depo-durumu.ts`): düz Node, saf işlevler.

import { expect, test } from "vitest";

import { DEPO_ESKI_GUN, depoEksikleri, doktrinDurumNotu, type DepoDurumu } from "../../src/doktrin/depo-durumu";
import { DEPO_ONEKI } from "../../src/doktrin/depo-tipi";
import { ekDepoAnahtari, YIL_DILIMLERI, type OpenaireDilimi } from "../../src/doktrin/openaire";

const BUGUN = "2026-12-27";
const hepsi = (gun = "2026-12-20", dilimler: readonly OpenaireDilimi[] = YIL_DILIMLERI): Map<string, string> => new Map(dilimler.map((d) => [ekDepoAnahtari(d), gun]));
const TAM: DepoDurumu = { tarih: "2026-12-24", eksikDergi: 0, dilimler: hepsi() };
const bak = (ek: Partial<DepoDurumu>, bugun = BUGUN): string[] => depoEksikleri({ ...TAM, ...ek }, bugun, YIL_DILIMLERI);

test("tam_ve_taze_depo_eksik_soylemez", () => {
  expect(bak({})).toEqual([]);
  expect(bak({ tarih: null })).toEqual([]); // günü okunamayan depoya «eski» denmez
});

test("eski_depo_eksik_dergi_ve_dilim_sayilir", () => {
  expect(DEPO_ESKI_GUN).toBe(45);
  expect(bak({ tarih: "2026-11-12" })).toEqual([]); // 45 gün
  expect(bak({ tarih: "2026-11-11" })).toEqual(["46 gündür yenilenmedi"]);
  expect(bak({ eksikDergi: 3 })).toEqual(["3 derginin son kayıtları yok"]);
  const [y2025, y2024] = [2025, 2024].map((y) => ekDepoAnahtari(YIL_DILIMLERI.find((d) => d.bas === y)!)) as [string, string];
  expect(bak({ dilimler: new Map([[y2025, "2026-12-26"], [y2024, "2026-11-01"]]) })).toEqual(["OpenAIRE'nin 13/14 yıl dilimi yok ya da eski"]);
  expect(depoEksikleri({ ...TAM, dilimler: new Map() }, BUGUN, [])).toEqual([]); // OpenAIRE kapalıysa dilimi beklenmez
});

// Yılbaşında yeni yılın dilimi daha toplanmamıştır: eksik sayılması yanlış alarm olurdu.
test("yeni_yilin_dilimi_45_gun_sonra_beklenir", () => {
  const dilimler = hepsi("2027-01-20", YIL_DILIMLERI.slice(1));
  expect(YIL_DILIMLERI[0]!.bas).toBe(2027);
  for (const gun of ["2027-01-01", "2027-02-14"]) expect(bak({ tarih: "2027-01-10", dilimler }, gun), gun).toEqual([]);
  expect(bak({ tarih: "2027-02-01", dilimler }, "2027-02-15")).toEqual(["OpenAIRE'nin 1/15 yıl dilimi yok ya da eski"]);
});

test("saglik_notu_nesne_listesinden_kurulur", async () => {
  const an = (gun: string): Date => new Date(`${gun}T02:55:00.000Z`);
  const kova = (nesneler: { key: string; uploaded: Date; customMetadata?: Record<string, string> }[]) => ({ list: async () => ({ objects: nesneler }) }) as unknown as R2Bucket;
  const dilimNesneleri = YIL_DILIMLERI.map((d) => ({ key: ekDepoAnahtari(d), uploaded: an("2026-12-20") }));
  const ana = (ay: string, gun: string, customMetadata?: Record<string, string>) => ({ key: `${DEPO_ONEKI}${ay}.json.gz`, uploaded: an(gun), ...(customMetadata && { customMetadata }) });

  expect(await doktrinDurumNotu(kova([]), BUGUN)).toBe("Makale deposu henüz toplanmadı.");
  expect(await doktrinDurumNotu(kova([ana("2026-11", "2026-11-02"), ana("2026-12", "2026-12-24", { eksik_dergi: "0" }), ...dilimNesneleri]), BUGUN)).toBe("Makale deposu 2026-12-24 tarihli.");
  expect(await doktrinDurumNotu(kova([ana("2026-12", "2026-12-24", { eksik_dergi: "2" }), ...dilimNesneleri.slice(3)]), BUGUN)).toBe(
    "Makale deposu 2026-12-24 tarihli; 2 derginin son kayıtları yok; OpenAIRE'nin 2/14 yıl dilimi yok ya da eski.",
  );
  // Sayıyı taşımayan eski nesne: eksiksiz sanılmasın.
  expect(await doktrinDurumNotu(kova([ana("2026-12", "2026-12-24"), ...dilimNesneleri]), BUGUN)).toBe("Makale deposu 2026-12-24 tarihli; eksik dergi bilinmiyor.");
});
