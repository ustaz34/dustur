// `ornek.mjs`in çıktı yolu denetimi: gerçek karar kesiti yalnız git'in yok saydığı `tools/arsiv-olcum/.durum` altına yazılabilir. Ağsız; veri okumaz, dosya yazdırmaz.
//   node --test tools/sonuc-olcum/ornek.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const BETIK = join(dirname(fileURLToPath(import.meta.url)), "ornek.mjs");
const kok = mkdtempSync(join(tmpdir(), "sonuc-olcum-"));
after(() => rmSync(kok, { recursive: true, force: true }));
const depo = join(kok, "depo");
const durum = join(depo, "tools", "arsiv-olcum", ".durum");
mkdirSync(durum, { recursive: true });
mkdirSync(join(depo, "docs"));
symlinkSync(join(depo, "docs"), join(durum, "bag"), "junction"); // izinli dizinin içinden dışarı çıkan bağ

/** Yerel veri verilmediğinden denetimden geçen koşu "yerel veri yok" diye durur; reddedilen daha önce durur. */
const kos = (...ek) => spawnSync(process.execPath, [BETIK, "--durum", join(kok, "veri-yok"), ...ek], { encoding: "utf8" });

test("izinli_dizin_gecer", () => {
  const c = kos("--cikti", join(durum, "karsi-gorus", "k1"));
  assert.match(c.stderr, /^yerel veri yok/);
});

for (const [ad, yol] of [
  ["izlenen_dizin", join(depo, "docs")],
  ["baska_yerdeki_durum", join(depo, "tools", "sonuc-olcum", ".durum", "k1")],
  ["benzer_adli_dizin", join(depo, "tools", "arsiv-olcum", ".durum-yedek", "k1")],
  ["bagla_disari_cikan", join(durum, "bag", "k1")],
])
  test(`${ad}_reddedilir`, () => {
    const c = kos("--cikti", yol);
    assert.equal(c.status, 2);
    assert.match(c.stderr, /^--cikti/);
  });

test("tohum_yalniz_rakamdir", () => {
  const c = kos("--cikti", join(durum, "k1"), "--tohum", "../../../../docs/x");
  assert.equal(c.status, 2);
  assert.match(c.stderr, /^--tohum/);
});
