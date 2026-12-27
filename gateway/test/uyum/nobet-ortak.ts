// Nöbet sınamalarının ortak yardımcısı: uydurma kanun metninden dayanakların `metin_sha256`sı. Metinler `MADDE 5- …` satırlarıyla yazılır.

import { adresMaddesi, maddeNoCoz, maddeNoYaz } from "../../src/araclar/madde-ayikla";
import { maddeIzi } from "../../src/hesap/madde-izi";
import { ayristir } from "../../src/tr-uri";

const MADDE_SATIRI = /^(?:(ek|geçici) )?madde (\d+(?:\/\p{L})?) ?[-–]/iu;

/** Maddenin kendi satırından sonraki madde satırına kadarki metni; madde yoksa `undefined`. `baslik`: sonraki maddenin üstünde duran kenar başlığının satır sayısı. */
export function uydurmaMadde(metin: string, madde: string, baslik = 0): string | undefined {
  const satirlar = metin.split("\n");
  const adlar = satirlar.map((s) => {
    const m = MADDE_SATIRI.exec(s.replace("GEÇİCİ", "geçici"));
    return m === null ? null : `${m[1] === undefined ? "" : `${m[1].toLowerCase()} `}${m[2]!}`;
  });
  const bas = adlar.indexOf(madde);
  if (bas < 0) return undefined;
  const sonraki = adlar.findIndex((ad, i) => i > bas && ad !== null);
  return satirlar.slice(bas, sonraki < 0 ? undefined : sonraki - baslik).join("\n");
}

/** Kopyadaki her kanun dayanağına, `metinler`deki maddesinin izini yazar: katalog bu metinler doğrulanarak yazılmış gibi olur. Maddesi orada bulunmayan dayanağın izi hiçbir metni tutmaz. */
export async function dogrula<T>(katalog: T, metinler: Readonly<Record<string, string>>, baslik = 0): Promise<T> {
  const kopya = structuredClone(katalog);
  const gez = async (x: unknown): Promise<void> => {
    if (typeof x !== "object" || x === null) return;
    if ("tr_uri" in x && "alinti" in x) {
      const u = ayristir(x.tr_uri as string);
      const no = u?.tur === "kanun" ? maddeNoCoz(adresMaddesi(u.parcalar)) : null;
      const madde = no === null ? undefined : uydurmaMadde(metinler[u!.parcalar["no"]!] ?? "", maddeNoYaz(no), baslik);
      Object.assign(x, { metin_sha256: madde === undefined ? "f".repeat(64) : await maddeIzi(madde) });
    }
    for (const alt of Object.values(x)) await gez(alt);
  };
  await gez(kopya);
  return kopya;
}
