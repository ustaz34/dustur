// Gün türü (tasarım §4.4). Takvim dışarıdan verilir; burada gün listesi yoktur.

import { gunEkle, haftaGunu } from "./gun";
import type { Gun, Takvim } from "./tipler";

export type GunTuru = "is_gunu" | "yarim" | "tatil" | "bilinmiyor";

/** 2429 m.2: Ramazan Bayramı üç, Kurban Bayramı dört gün sürer; ikisinde de arife yarım gündür. */
const BAYRAM_GUNLERI = { ramazan: 3, kurban: 4 } as const;

/**
 * Hafta sonu ve sabit tatil, bayram listesi olmadan da tatildir. Öbür günler listesi olmayan yılda `bilinmiyor`dur; 28 Ekim de böyledir, çünkü bir bayram gününe
 * rastlayıp rastlamadığı görülemez.
 */
export function gunTuru(t: Takvim, g: Gun): GunTuru {
  const haftaninGunu = haftaGunu(g);
  if (haftaninGunu === 0 || haftaninGunu === 6) return "tatil";
  const sabit = t.sabit.find((s) => s.ay_gun === g.slice(5))?.tur;
  if (sabit === "tatil") return "tatil";

  const liste = t.dini[g.slice(0, 4)];
  if (!liste) return "bilinmiyor";
  let yarim = sabit === "yarim";
  for (const bayram of ["ramazan", "kurban"] as const) {
    const ilkGun = liste[bayram];
    if (g >= ilkGun && g < gunEkle(ilkGun, BAYRAM_GUNLERI[bayram])) return "tatil";
    if (g === gunEkle(ilkGun, -1)) yarim = true;
  }
  return yarim ? "yarim" : "is_gunu";
}

/**
 * Gün tatilse izleyen ilk iş günü, değilse kendisi. Yarım günün ne sayılacağını çağıran söyler. Bayram listesi olmayan bir yılın gününe varılırsa gün dönmez: o günün
 * iş günü olup olmadığı bilinmez.
 */
export function isGunune(t: Takvim, g: Gun, yarimGun: "is_gunu" | "tatil"): { tur: "tamam"; gun: Gun } | { tur: "liste_yok"; yil: number } {
  for (let gun = g; ; gun = gunEkle(gun, 1)) {
    const tur = gunTuru(t, gun);
    if (tur === "bilinmiyor") return { tur: "liste_yok", yil: Number(gun.slice(0, 4)) };
    if (tur === "is_gunu" || (tur === "yarim" && yarimGun === "is_gunu")) return { tur: "tamam", gun };
  }
}
