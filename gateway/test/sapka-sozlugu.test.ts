// Şapka sözlüğü (şerit A, N-3): src/uretilen/sapka-sozlugu.json. Tohum CI'da yoktur; burada dosyanın biçimi, kaynağı ve bilinen sözcükler sınanır, içeriği yerelde `npm run sapka-sozlugu -- --kontrol` denetler.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";

import { trKucuk } from "../src/turkce";
import sozluk from "../src/uretilen/sapka-sozlugu.json";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const { TOHUM }: any = await import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "kural-dogrula", "tohum.mjs")).href);

describe("şapka sözlüğü", () => {
  test("kaynağı sabit tohumdur: tohum yenilenirse sözlük de yeniden üretilir", () => {
    const { depo, commit, dosya, sha256 } = TOHUM;
    expect(sozluk.kaynak).toEqual({ depo, commit, dosya, sha256, lisans: "CC0-1.0" });
    expect(Object.keys(sozluk)[0]).toBe("kaynak");
  });

  test("sözcükler küçük harfli, şapkasız, sıralı ve tekildir", () => {
    expect(sozluk.sozcukler.length).toBeGreaterThan(500);
    for (const s of sozluk.sozcukler) expect(s).toMatch(/^[a-zçğıöşü]{3,}$/u);
    expect(sozluk.sozcukler.map(trKucuk)).toEqual(sozluk.sozcukler);
    expect([...new Set(sozluk.sozcukler)].sort()).toEqual(sozluk.sozcukler);
  });

  test("adı şapkalı kayıtlı mevzuatın sözcükleri sözlükte, tür adları ve bağlaçlar değil", () => {
    const kume = new Set(sozluk.sozcukler);
    // 6706, 5544, 3225, 4636, 4916, 7450, 7453 ve 3 sayılı kararname; `HÂKİMLER`, `İSKÂN`, `KÂĞITLAR`, `SINAÎ`, `RESMÎ`
    for (const s of ["cezai", "adli", "mesleki", "milli", "hakimler", "iskan", "kağıtlar", "sınai", "resmi", "mali", "idari", "usulü"]) expect(kume.has(s), s).toBe(true);
    // ikinci ifadeden çıkarılsalardı arama türünü ve anlamını yitirirdi
    for (const s of ["kanun", "kanunu", "yönetmelik", "yönetmeliği", "tebliğ", "kararnamesi", "hakkında", "dair", "ilişkin", "türk", "ve"]) expect(kume.has(s), s).toBe(false);
  });

  test("betik ağa çıkmaz: tohum yerelde yoksa indirmez, hata verir ve dosya yazmaz", () => {
    const dizin = mkdtempSync(join(tmpdir(), "sapka-sozlugu-"));
    try {
      const cikti = join(dizin, "cikti.json");
      const s = spawnSync(process.execPath, [join(GATEWAY, "scripts", "sapka-sozlugu.mjs"), "--onbellek", dizin, "--cikti", cikti], { cwd: GATEWAY, encoding: "utf-8", timeout: 50_000 });
      expect(s.status).toBe(1);
      expect(s.stderr).toMatch(/tohum yok/u);
      expect(existsSync(cikti)).toBe(false);
    } finally {
      rmSync(dizin, { recursive: true, force: true });
    }
  }, 300_000);
});
