// Gün türü: iş günü, yarım gün, tatil ya da (bayram listesi yoksa) bilinmiyor.

import { expect, test } from "vitest";

import { gunEkle, haftaGunu } from "../../src/hesap/gun";
import { gunTuru, isGunune } from "../../src/hesap/takvim";
import { denemeTakvimi, SABIT_GUNLER, yalnizYillar } from "./deneme-takvimi";

const tur = (g: string) => gunTuru(denemeTakvimi, g);

test("gun_turleri", () => {
  expect(tur("2027-03-08")).toBe("yarim");
  expect(tur("2027-03-11")).toBe("tatil");
  expect(tur("2027-03-12")).toBe("is_gunu");
  expect(tur("2027-05-15")).toBe("tatil");
  expect(tur("2027-05-19")).toBe("tatil");
  expect(tur("2026-10-28")).toBe("yarim");
  expect(tur("2026-10-29")).toBe("tatil");
  expect(tur("2026-10-31")).toBe("tatil");
});

test("bayram uçları: Ramazan üç, Kurban dört gün; arife yarım, arifeden önceki gün iş günü", () => {
  // Ramazan 9–11 Mart 2027 (salı–perşembe)
  expect(["2027-03-05", "2027-03-08", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12"].map(tur)).toEqual(["is_gunu", "yarim", "tatil", "tatil", "tatil", "is_gunu"]);
  // Kurban 5–8 Mayıs 2028 (cuma–pazartesi): dördüncü gün hafta içidir
  expect(["2028-05-03", "2028-05-04", "2028-05-05", "2028-05-08", "2028-05-09"].map(tur)).toEqual(["is_gunu", "yarim", "tatil", "tatil", "is_gunu"]);
});

test("sabit tatillerin hepsi, hafta içine geldiği yılda", () => {
  // 2025'te sekiz günün yalnız 30 Ağustos'u hafta sonuna gelir; o gün 2027'de pazartesidir
  const gunler = SABIT_GUNLER.map(({ ay_gun, tur: beklenen }) => [ay_gun === "08-30" ? "2027-08-30" : `2025-${ay_gun}`, beklenen] as const);
  for (const [g, beklenen] of gunler) {
    expect([1, 2, 3, 4, 5], g).toContain(haftaGunu(g));
    expect(tur(g), g).toBe(beklenen);
  }
});

test("yarım gün hafta sonuna ya da tatile gelirse tatildir", () => {
  expect(tur("2028-10-28")).toBe("tatil"); // cumartesi
  expect(tur("2025-03-29")).toBe("tatil"); // Ramazan arifesi, cumartesi
  const t = { ...denemeTakvimi, dini: { "2026": { ramazan: "2026-10-27", kurban: "2026-04-24" } } };
  expect(gunTuru(t, "2026-10-28")).toBe("tatil"); // bayramın ikinci günü
  expect(gunTuru(t, "2026-04-23")).toBe("tatil"); // arife 23 Nisan'a gelirse gün tam tatildir
});

test("listesi_olmayan_yil", () => {
  expect(haftaGunu("2029-03-08")).toBe(4);
  expect(tur("2029-03-08")).toBe("bilinmiyor");
  expect(tur("2029-05-01")).toBe("tatil");
  for (let g = "2029-01-01"; g < "2030-01-01"; g = gunEkle(g, 1)) {
    if ([0, 6].includes(haftaGunu(g))) expect(tur(g), g).toBe("tatil");
  }
});

test("isGunune: tatilse izleyen ilk iş günü, değilse kendisi", () => {
  const git = (g: string, yarimGun: "is_gunu" | "tatil" = "is_gunu") => isGunune(denemeTakvimi, g, yarimGun);
  expect(git("2026-09-08")).toEqual({ tur: "tamam", gun: "2026-09-08" });
  expect(git("2018-09-08")).toEqual({ tur: "tamam", gun: "2018-09-10" }); // cumartesi
  expect(git("2027-01-01")).toEqual({ tur: "tamam", gun: "2027-01-04" });
  expect(git("2026-10-28", "is_gunu")).toEqual({ tur: "tamam", gun: "2026-10-28" });
  expect(git("2026-10-28", "tatil")).toEqual({ tur: "tamam", gun: "2026-10-30" });
});

test("isGunune: listesi olmayan yılın gününe varırsa gün yerine yılı döner", () => {
  const yalniz2026 = yalnizYillar(2026);
  expect(isGunune(yalniz2026, "2027-01-01", "is_gunu")).toEqual({ tur: "liste_yok", yil: 2027 });
  expect(isGunune(yalniz2026, "2027-01-05", "tatil")).toEqual({ tur: "liste_yok", yil: 2027 });
  expect(isGunune(yalniz2026, "2026-12-31", "is_gunu")).toEqual({ tur: "tamam", gun: "2026-12-31" });
  // 31 Aralık 2022 cumartesi: eksik olan, varılan 2 Ocak'ın yılıdır, başlanan günün yılı değil
  expect(isGunune(yalnizYillar(2022), "2022-12-31", "is_gunu")).toEqual({ tur: "liste_yok", yil: 2023 });
});

test("listesi olmayan yılda 28 Ekim de bilinmiyor: bayrama rastlayıp rastlamadığı görülemez", () => {
  expect(haftaGunu("2029-10-28")).toBe(0);
  expect(gunTuru(yalnizYillar(2027), "2026-10-28")).toBe("bilinmiyor");
  expect(gunTuru(yalnizYillar(2026), "2026-10-28")).toBe("yarim");
});
