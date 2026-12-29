// acik-agac.mjs sınamaları: `node --test tools/yayin/acik-agac.test.mjs` (bağımlılık yok, ağa çıkmaz).
// Yasak biçimler parçalı yazılır: bu dosya da yayımlanan ağaçtadır ve aynı denetimden geçer.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { AZAMI_BAYT, denetle, yasakCoz, yasakOku } from "./acik-agac.mjs";

const BETIK = join(dirname(fileURLToPath(import.meta.url)), "acik-agac.mjs");
const agac = (o) => new Map(Object.entries(o).map(([y, v]) => [y, Buffer.isBuffer(v) ? v : Buffer.from(v)]));
const kurallar = (o, yasak) => denetle(agac(o), yasak).map((i) => i.kural);
const UUID = ["1f2e3d4c", "5b6a", "4798", "8a9b", "0c1d2e3f4a5b"].join("-");
const HEX32 = UUID.replaceAll("-", "");

const TEMIZ = {
  "README.md": "# Ad\n\n[kurulum](docs/kurulum.md#a), [dizin](docs/), [site](https://example.com), [aşağı](#b)\n\n```md\n[örnek](yok.md)\n```\nHerkes `git push` eder.\n",
  "docs/kurulum.md": `[geri](../README.md)\nhttps://ustaz-hukuk.<alt-alan>.workers.dev ve https://www.rekabet.gov.tr/Karar?kararId=${UUID}\nadres: ad@ornek.test, C:\\Users\\<ad>\n`,
  "gateway/wrangler.jsonc": '{\n  // "database_id": açıklama\n  "d1_databases": [{ "binding": "A", "database_name": "a" }],\n  "vars": { "MCP_RESOURCE": "https://kapi.alt-alan.invalid/mcp", "ACCESS_AUD": "", "UA_ILETISIM": "" }\n}\n',
  "gateway/test/a.test.ts": `const id = "${UUID}"; fetch("https://kisi:gizli@www.kurum.gov.tr/a");\n`,
};

test("temiz ağaç: ihlal yok", () => {
  assert.deepEqual(denetle(agac(TEMIZ)), []);
});

const IHLALLER = [
  ["eposta", "docs/a.md", `Yazın: ${"birisi"}${"@"}posta.com.tr`],
  ["alt-alan", "docs/a.md", `https://kapi.gercekalan.${"workers"}.dev/mcp`],
  ["alt-alan", "a.ts", `const t = "gercektakim.${"cloudflareaccess"}.com";`],
  ["hesap-kimligi", "docs/a.md", `kapı sürümü \`${UUID}\``],
  ["hesap-kimligi", "gateway/src/a.ts", `const KV = "${HEX32}";`],
  ["kisisel-yol", "a.py", `yol = "C:${"\\\\"}Users${"\\\\"}birisi${"\\\\"}proje"`],
  ["kisisel-yol", "a.sh", `cd /${"c"}/${"Users"}/birisi/proje`],
  ["kisisel-yol", "a.sh", `cd /${"home"}/birisi/proje`],
  ["oturum-baglantisi", "docs/a.md", `https://claude.ai/${"code"}/abcdef123456`],
  ["oturum-baglantisi", "a.ts", `// ${"session"}_01ABCDEFGHJKLMNP`],
  ["ajan-kimligi", "docs/a.md", `ajan ${"a"}0123456789abcdef bitti`],
  ["ic-dizin", "a.ts", `// bkz. .superpowers/${"sdd"}/2026-01-01-x/rapor.md`],
  ["belirtec", "a.ts", `const t = "${"gh"}p_${"A1b2C3d4E5".repeat(4)}";`],
  // Adres istisnası yalnız bilinen kamu kaynağı içindir: Cloudflare adresi hesap kimliği taşır, izinli sınama dosyasında da sayılır.
  ["hesap-kimligi", "gateway/src/a.ts", `const P = "https://dash.${"cloudflare"}.com/${HEX32}/workers";`],
  ["hesap-kimligi", "gateway/src/a.ts", `const P = "https://${HEX32}.r2.${"cloudflarestorage"}.com/kova";`],
  ["hesap-kimligi", "docs/a.md", `https://api.${"cloudflare"}.com/client/v4/d1/database/${UUID}`],
  ["hesap-kimligi", "docs/a.md", `https://baska.example/${HEX32}`],
  ["hesap-kimligi", "docs/a.md", `https://baska.example/?d=www.rekabet.gov.tr/${UUID}`],
  ["hesap-kimligi", "docs/a.md", `https://www.rekabet.gov.tr@baska.example/${UUID}`],
  // Video izni yalnız kökteki README'de ve satırda tek başına duran adres içindir.
  ["hesap-kimligi", "docs/a.md", `https://github.com/user-attachments/assets/${UUID}`],
  ["hesap-kimligi", "README.md", `bakın: https://github.com/user-attachments/assets/${UUID}`],
  ["hesap-kimligi", "README.md", `https://github.com/user-attachments/assets/${UUID} ${UUID}`],
  ["hesap-kimligi", "gateway/test/kaynak/altin/html.json", `"https://dash.${"cloudflare"}.com/${HEX32}"`],
  // Özel anahtar: başlık satırı tek başına yeter.
  ["ozel-anahtar", "a.pem", `-----BEGIN ${"PRIVATE"} KEY-----\nMIIB\n`],
  ["ozel-anahtar", "a.pem", `-----BEGIN RSA ${"PRIVATE"} KEY-----\r\nMIIB\r\n`],
  ["ozel-anahtar", "a.ts", `const k = "-----BEGIN EC ${"PRIVATE"} KEY-----" + govde;`],
  ["ozel-anahtar", "a.asc", `-----BEGIN PGP ${"PRIVATE"} KEY BLOCK-----\n`],
  ["wrangler-kimlik", "gateway/wrangler.jsonc", '{ "d1_databases": [{ "database_id": "gercek-kimlik" }] }'],
  ["wrangler-kimlik", "gateway/kaplar/k/wrangler.ek.jsonc", '{ "vars": { "MCP_RESOURCE": "https://kapi.gercek.dev/mcp" } }'],
  ["dislanan-yol", "docs/superpowers/plans/a.md", "plan"],
  ["dislanana-isaret", "docs/a.md", `Tasarım: \`docs/${"superpowers"}/specs/a.md\``],
  ["yerel-dosya", "gateway/wrangler.yerel.jsonc", "{}"],
  ["yerel-dosya", "gateway/.dev.vars", "ORTAM=gelistirme"],
  ["buyuk-dosya", "a.json", Buffer.alloc(AZAMI_BAYT + 1, 32)],
  ["ikili-dosya", "docs/yazi.ttf", "x"],
  ["ikili-dosya", "docs/belge.pdf", "%PDF-1.4"],
  ["ikili-dosya", "docs/baska.svg", "<svg/>"],
  ["ikili-dosya", "docs/gorsel/alt/a.svg", "<svg/>"],
  ["ikili-dosya", "docs/gorsel/a.png", "x"],
  // Depo görseli yalnız çizgidir: kod çalıştıran ya da dışarıdan bir şey yükleyen SVG girmez.
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><script>1</script></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", '<svg onload = "x()"/>'],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><foreignObject/></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", '<svg><image xlink:href="data:x"/></svg>'],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@import url(x)</style></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", '<svg><path fill="url(#a)"/></svg>'],
  // Hareketli başlığın izni dardır: koşulsuz hareket, başka özellik, başka @ kuralı, dış kaynak ve olay geçmez.
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>.c{animation:otur 1s both}</style><path d=\"M0 0\"/></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@media (prefers-reduced-motion:no-preference){.c{background:red}}</style><path d=\"M0 0\"/></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@media (prefers-reduced-motion:no-preference){.c{animation:url(x) 1s}}</style><path d=\"M0 0\"/></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@media (prefers-reduced-motion:no-preference){.c{opacity:1}}@font-face{opacity:1}</style><path d=\"M0 0\"/></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@media (prefers-reduced-motion:no-preference){.c{opacity:1}}</style><g class=\"c\" onclick=\"x()\"></g></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", "<svg><style>@media (prefers-reduced-motion:no-preference){.c{opacity:1}}</style><script>1</script></svg>"],
  ["etkin-svg", "docs/gorsel/a.svg", '<!DOCTYPE svg [<!ENTITY a "b">]><svg/>'],
  ["ikili-dosya", "a.txt", Buffer.from([65, 0, 66])],
  ["kirik-baglanti", "docs/a.md", "[yok](olmayan.md)"],
  ["kirik-baglanti", "docs/a.md", "[harf](../readme.md)"], // Linux büyük küçük harfi ayırır
  ["kirik-baglanti", "docs/a.md", "[k]: ../olmayan/\n"],
  ["kirik-baglanti", "docs/a.md", '<img alt="a" src="yok.svg">'],
  ["kirik-baglanti", "docs/a.md", '<source srcset="yok.svg">'],
  ["kirik-baglanti", "README.md", "![CI](../../actions/workflows/yok.yml/badge.svg)"], // iş akışı ağaçta yok
  ["kirik-baglanti", "docs/a.md", "[CI](../../actions/workflows/ci.yml)"], // yalnız kökteki README'den depo adresine çıkar
];

for (const [kural, yol, icerik] of IHLALLER)
  test(`kırmızı: ${kural} (${yol}: ${String(icerik).slice(0, 12).trim()})`, () => {
    assert.deepEqual([...new Set(kurallar({ ...TEMIZ, [yol]: icerik }))], [kural]);
  });

test("AİHM'in arama adresindeki sabit kimlik sızıntı değildir; aynı değer başka adreste sızıntıdır", () => {
  assert.deepEqual(kurallar({ "tools/olcum/a.yaml": `url: "https://hudoc.echr.coe.int/app/query/results?query=x&rankingModelId=${UUID}"\n` }), []);
  assert.deepEqual(kurallar({ "tools/olcum/a.yaml": `url: "https://hudoc.echr.coe.int/app/query/results?query=${"x".repeat(600)}&rankingModelId=${UUID}"\n` }), []);
  assert.deepEqual(kurallar({ "tools/olcum/a.yaml": `url: "https://hudoc.echr.coe.int.baska.example/?m=${UUID}"\n` }), ["hesap-kimligi"]);
});

test("yapay sınama anahtarı ve kalıbı arayan sınama yolla izinlidir", () => {
  const baslik = `-----BEGIN EC ${"PRIVATE"} KEY-----\n`;
  for (const yol of ["gateway/test/fixtures/tls-koprusu/yaprak.key.pem", "gateway/test/kaplar/tls-koprusu/ca.test.ts"]) assert.deepEqual(kurallar({ ...TEMIZ, [yol]: baslik }), []);
});

test("yasak dosyasının baytları: BOM'lu UTF-8 okunur; NUL baytı (UTF-16) ve geçersiz UTF-8 hatadır", () => {
  assert.deepEqual(yasakCoz(Buffer.from("\ufeffbir\n")).map((y) => y.re.source), ["bir"]);
  assert.throws(() => yasakCoz(Buffer.from("bir\n", "utf16le")), /NUL/);
  assert.throws(() => yasakCoz(Buffer.from([98, 105, 114, 0xfe, 10])), /UTF-8/);
});

test("depo görseli: yalnız çizgi taşıyan SVG geçer", () => {
  assert.deepEqual(kurallar({ ...TEMIZ, "docs/gorsel/dustur-acik.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" role="img" aria-label="Düstur"><path fill="#2B2578" d="M0 0H8V8Z"/></svg>\n' }), []);
});

test("depo görseli: hareketi yalnız azaltma istenmediğinde oynayan SVG geçer", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" role="img" aria-label="Düstur"><style>@media (prefers-reduced-motion:no-preference){.c{transform-origin:0 8px;animation:otur 0.46s cubic-bezier(.3,.7,.2,1) 1.4s both}}@keyframes otur{0%{opacity:0;transform:translateY(-38px) scale(0.89)}100%{opacity:1;transform:translateY(0)}}</style><g class="c c1"><path class="s" fill="#2B2578" d="M0 0H8V8Z"/></g></svg>\n';
  assert.deepEqual(kurallar({ ...TEMIZ, "docs/gorsel/dustur-acik.svg": svg }), []);
});

test("kökteki README'nin tanıtım videosu geçer", () => {
  assert.deepEqual(kurallar({ "README.md": `giriş:\n\nhttps://github.com/user-attachments/assets/${UUID}\n` }), []);
});

test("kökteki README'nin rozeti ve HTML görseli geçer", () => {
  const md = '<img src="docs/gorsel/a.svg">\n\n[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)\n';
  assert.deepEqual(kurallar({ "README.md": md, "docs/gorsel/a.svg": "<svg/>", ".github/workflows/ci.yml": "name: ci\n" }), []);
});

test("yalnız harfi ayrı iki dosya adı çakışır", () => {
  assert.deepEqual(kurallar({ ...TEMIZ, "docs/Kurulum.md": "x" }), ["ad-cakismasi"]);
});

test("ihlal dosyayı ve satırı yazar, değeri yazmaz", () => {
  const [i, ...kalan] = denetle(agac({ ...TEMIZ, "docs/a.md": `ilk\n\nbirisi${"@"}posta.com.tr\n` }));
  assert.equal(kalan.length, 0);
  assert.deepEqual([i.yol, i.satir], ["docs/a.md", 3]);
  assert.ok(!JSON.stringify(i).includes("posta.com"));
});

test("yasak dosyası: açıklama ve boş satır atlanır, harf büyüklüğü ayrılmaz, dosya adına da bakılır; bozuk desen hatadır", () => {
  const yasak = yasakOku("# açıklama\n\ngizli-?hesap\n(?<![\\w-])altalan(?![\\w-])\r\n");
  assert.deepEqual(yasak.map((y) => y.no), [3, 4]);
  assert.deepEqual(kurallar({ ...TEMIZ, "a.ts": "// GizliHesap\n// baltalan\n" }, yasak), ["yasak"]);
  assert.deepEqual(kurallar({ ...TEMIZ, "tools/altalan.ts": "x" }, yasak), ["yasak-dosya-adi"]);
  assert.throws(() => yasakOku("a\n(kapanmamış"), /satır 2/);
});

// --- Uçtan uca: küçük bir depodan çıkarma -------------------------------------------------------------------------------------

const ORTAM = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
const git = (kok, ...a) => execFileSync("git", ["-C", kok, "-c", "user.name=ornek", "-c", "user.email=ornek@ornek.test", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...a], { env: ORTAM, stdio: "pipe" });
const kos = (...a) => {
  const s = spawnSync(process.execPath, [BETIK, ...a], { env: ORTAM, encoding: "utf8" });
  return { kod: s.status, cikti: `${s.stdout}${s.stderr}` };
};

function depo(dosyalar) {
  const kok = mkdtempSync(join(tmpdir(), "acik-agac-"));
  const d = join(kok, "depo");
  for (const [yol, v] of Object.entries(dosyalar)) {
    mkdirSync(dirname(join(d, yol)), { recursive: true });
    writeFileSync(join(d, yol), v);
  }
  git(d, "init", "-q");
  git(d, "add", "-A");
  git(d, "commit", "-qm", "ilk");
  return { kok, d };
}

test("commit'ten çıkarır: dışlanan yol yok, izlenmeyen dosya yok, baytlar aynı; temizse 0", () => {
  const { kok, d } = depo({ ...TEMIZ, "docs/superpowers/plan.md": `${UUID}`, "a/crlf.txt": "bir\r\niki\r\n", "a/türkçe ad.md": "ğüş\n" });
  writeFileSync(join(d, "izlenmeyen.txt"), "x");
  writeFileSync(join(d, "README.md"), "commit'lenmemiş değişiklik");
  const hedef = join(kok, "hedef");
  const { kod, cikti } = kos("--kaynak", "HEAD", "--hedef", hedef, "--depo", d, "--yasaksiz");
  assert.equal(kod, 0, cikti);
  assert.match(cikti, /1 dosya dışlandı/);
  assert.match(cikti, /UYARI: --yasaksiz/);
  assert.ok(!existsSync(join(hedef, "docs/superpowers")) && !existsSync(join(hedef, "izlenmeyen.txt")) && !existsSync(join(hedef, ".git")));
  assert.equal(readFileSync(join(hedef, "a/crlf.txt"), "utf8"), "bir\r\niki\r\n");
  assert.equal(readFileSync(join(hedef, "a/türkçe ad.md"), "utf8"), "ğüş\n");
  assert.equal(readFileSync(join(hedef, "README.md"), "utf8"), TEMIZ["README.md"]);
  // Üretilen ağaç yeniden denetlenebilir; dolu hedefe yazılmaz.
  assert.equal(kos("--yasaksiz", "--denetle", hedef).kod, 0);
  assert.equal(kos("--kaynak", "HEAD", "--hedef", hedef, "--depo", d, "--yasaksiz").kod, 2);
});

test("ihlalde 1, kullanım hatasında 2 ile çıkar; yasak değer çıktıda görünmez", () => {
  const { kok, d } = depo({ ...TEMIZ, "a.ts": "// ozeldeger\n" });
  const liste = join(kok, "yasak.txt");
  writeFileSync(liste, "ozeldeger\n");
  const { kod, cikti } = kos("--kaynak", "HEAD", "--hedef", join(kok, "h"), "--depo", d, "--yasak", liste);
  assert.equal(kod, 1);
  assert.match(cikti, /yasak\ta\.ts:1\tdesen 1/);
  assert.ok(!cikti.includes("ozeldeger"));
  for (const a of [[], ["--kaynak", "HEAD"], ["--bilinmeyen", "x"], ["--kaynak", "olmayan-dal", "--hedef", join(kok, "h2"), "--depo", d, "--yasaksiz"], ["--denetle", d, "--yasak", join(kok, "olmayan.txt")]])
    assert.equal(kos(...a).kod, 2, a.join(" "));
});

test("yasak listesi yoksa, boşsa ya da okunamıyorsa durur ve ağacı yazmaz; yalnız --yasaksiz geçirir", () => {
  const { kok, d } = depo(TEMIZ);
  const liste = (ad, v) => {
    writeFileSync(join(kok, ad), v);
    return ["--yasak", join(kok, ad)];
  };
  const hedef = join(kok, "h");
  const ortak = ["--kaynak", "HEAD", "--hedef", hedef, "--depo", d];
  const durumlar = { yok: [], bos: liste("bos.txt", ""), yalnizAciklama: liste("aciklama.txt", "# açıklama\n\n"), utf16: liste("utf16.txt", Buffer.from("ozel\n", "utf16le")), bozuk: liste("bozuk.txt", Buffer.from([0xff, 0xfe, 98, 10])) };
  for (const [ad, ek] of Object.entries(durumlar)) {
    const { kod, cikti } = kos(...ortak, ...ek);
    assert.equal(kod, 2, `${ad}: ${cikti}`);
    assert.ok(!existsSync(hedef), ad);
    assert.equal(kos("--denetle", d, ...ek).kod, 2, ad);
  }
  assert.equal(kos(...ortak, "--yasaksiz", ...liste("dolu.txt", "ozel\n")).kod, 2); // ikisi birlikte belirsizdir
  assert.equal(kos(...ortak, "--yasaksiz").kod, 0);
});
