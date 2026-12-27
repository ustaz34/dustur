// SPK sözlüğü (`src/kaynak/spk-sozluk.json`): üretecin çekim kuralı kapıdakiyle aynıdır, sözlükte kökünden türeyen sözcük ve ad durmaz.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";

import { expect, test } from "vitest";

import { cekimliMi } from "../../src/kaynak/kapali-sozluk";
import { spkMetniniSuz } from "../../src/kaynak/spk-bulteni";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const betik = async (ad: string): Promise<any> => import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", ad)).href);
const oku = (ad: string): Record<string, string> => JSON.parse(readFileSync(join(GATEWAY, "src", "kaynak", ad), "utf-8"));

const olagani = (sozluk: Record<string, string>): string[] => {
  let onceki = "";
  const ilk = inflateRawSync(Buffer.from(sozluk["sikisik"]!, "base64")).toString("utf-8").split("\n")[0]!.replace(/[!-&]/g, (h) => "çğıöşü"[h.charCodeAt(0) - 33]!);
  return Array.from(ilk.matchAll(/([A-Z])([^A-Z]*)/g), (e) => (onceki = onceki.slice(0, e[1]!.charCodeAt(0) - 65) + e[2]!));
};

test("çekim kuralı üreteçte ve kapıda aynı sonucu verir; sözlükte kökünden türeyen sözcük yoktur", async () => {
  const { cekimliMi: uretecin } = await betik("spk-sozluk.mjs");
  const [reklam, karar, spk] = [oku("reklam-sozluk.json"), oku("karar-sozluk.json"), oku("spk-sozluk.json")];
  const sozcukler = [...`${reklam["olagan"]} ${karar["olagan"]}`.split(" "), ...olagani(spk)];
  const kokler = new Set(sozcukler);
  const denenen = sozcukler.flatMap((w) => [w, `${w}lerinin`, `${w}nda`, `${w}mış`, `${w}dığı`]);
  expect(denenen.filter((w) => cekimliMi(w, kokler) !== uretecin(w, kokler))).toEqual([]);
  expect(denenen.filter((w) => cekimliMi(w, kokler)).length).toBeGreaterThan(5_000);
  const ek = new Set(olagani(spk));
  expect(ek.size).toBeGreaterThan(1_000);
  expect([...ek].filter((w) => cekimliMi(w, new Set([...ek].filter((x) => x !== w))))).toEqual([]);
});

test("ad listelerindeki hiçbir ad, küçük harfle de tek başına görünmez", async () => {
  const { adlar, sade } = await betik("reklam-sozluk.mjs");
  const { yalniz } = adlar() as { yalniz: Set<string> };
  const gorunen = [...yalniz].filter((ad) => {
    const buyuk = ad.replace(/^./u, (h) => (h === "i" ? "İ" : h.toUpperCase()));
    return [`hakkında ${ad} ${ad} tarafından`, `hakkında ${buyuk} ${buyuk} tarafından`].some((m) => sade(spkMetniniSuz(m)).includes(ad));
  });
  expect(gorunen).toEqual([]);
});
