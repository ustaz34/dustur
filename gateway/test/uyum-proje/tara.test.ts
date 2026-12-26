// Tarayan betiğin komut satırı (`tools/uyum-proje/tara.mjs`): girişten üretilen tek dosya, gerçek süreçte koşulur. Düz Node, ağ yok; örnekler uydurmadır.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { uret } from "../../scripts/uyum-proje.mjs";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const KAYITLAR = join(KOK, "contract", "fixtures", "karar-kayitlari", "gecerli");

let gecici: string;
let betik: string;
let bosDizin: string;
beforeAll(async () => {
  gecici = mkdtempSync(join(tmpdir(), "uyum-tara-"));
  betik = join(gecici, "uyum-tara.mjs");
  bosDizin = join(gecici, "bos");
  mkdirSync(bosDizin);
  writeFileSync(betik, await uret(join(KOK, "tools", "uyum-proje", "tara.mjs")));
});
afterAll(() => {
  rmSync(gecici, { recursive: true, force: true });
});

const kos = (girdi: string | Buffer, argumanlar: string[] = [], dizin = bosDizin, sure = 30_000) => {
  const s = spawnSync(process.execPath, [betik, ...argumanlar], { cwd: dizin, input: girdi, encoding: "utf-8", timeout: sure, maxBuffer: 256 * 1024 * 1024 });
  return { kod: s.status, cikti: s.stdout, hata: s.stderr };
};

const FARK = `diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1,5 +1,6 @@
 {
   "dependencies": {
+    "posthog-js": "^1.200.0",
     "next": "15.0.0"
   }
 }
diff --git a/db/2.sql b/db/2.sql
--- /dev/null
+++ b/db/2.sql
@@ -0,0 +1,2 @@
+ALTER TABLE hasta ADD COLUMN tani_kodu text DEFAULT 'GIZLIDEGER';
+-- GIZLIYORUM
diff --git a/src/sms.ts b/src/sms.ts
--- a/src/sms.ts
+++ b/src/sms.ts
@@ -7 +7,2 @@ export function gonder(GIZLIBASLIK) {
-const eski = "GIZLISILINEN";
+await fetch("https://api.ornek-sms.com/v1?anahtar=GIZLIANAHTAR", { method: "POST" });
+const yeni = "GIZLIEKLENEN";
diff --git a/src/Form.tsx b/src/Form.tsx
--- a/src/Form.tsx
+++ b/src/Form.tsx
@@ -41 +40,0 @@
-<Checkbox name="acikRiza" label="GIZLIMETIN için açık rıza veriyorum" required />
`;
const ETKISIZ = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-const a = 1;\n+const a = 2;\n";

describe("uyum-tara", () => {
  test("json_bicimi_birebir_ve_yalniz_json", () => {
    const s = kos(FARK, ["--json"]);
    expect([s.kod, s.hata]).toEqual([0, "uyum-tara: Eklenen 1 sütun okundu, sözlükte olmayan 0.\n"]); // JSON'da yeri olmayan bilgi standart hatadadır
    const j = JSON.parse(s.cikti);
    expect(j).toEqual({
      okunan: 4,
      okunamayan: [],
      sutunlar: [{ dosya: "db/2.sql", satir: 1, tablo: "hasta", sutun: "tani_kodu", siniflar: ["saglik"] }],
      paketler: [{ dosya: "package.json", satir: 3, paket: "posthog-js" }],
      taninmayan_paketler: [],
      adresler: [{ dosya: "src/sms.ts", satir: 7, konak: "api.ornek-sms.com" }],
      silinen_onaylar: [],
      etkilenen_kayitlar: [],
      taranmayan_siniflar: ["silinen_onay"],
    });
    expect(Object.keys(j)).toEqual(["okunan", "okunamayan", "sutunlar", "paketler", "taninmayan_paketler", "adresler", "silinen_onaylar", "etkilenen_kayitlar", "taranmayan_siniflar"]);
  });

  test("varsayima_dayanan_kayit_bulunur", () => {
    const j = JSON.parse(kos(FARK, ["--json", "--dizin", KAYITLAR]).cikti);
    expect(j.etkilenen_kayitlar).toContainEqual({ no: "0003", alan: "yurt_disi_aktarim", deger: false });
    expect(kos(FARK, ["--dizin", KAYITLAR]).cikti).toMatch(/Kayıt 0003 «yurt_disi_aktarim: false» varsayımına dayanıyor: yeniden bakın\./);
    // dizin verilmezse docs/hukuk varsa okunur
    const proje = join(gecici, "proje");
    mkdirSync(join(proje, "docs", "hukuk"), { recursive: true });
    writeFileSync(join(proje, "docs", "hukuk", "0007-x.md"), '---\nno: "0007"\ntarih: "2027-01-12"\nvarsayim: {"yurt_disi_aktarim": false}\nkurallar: []\nkatalog: "f299c404bf2e"\n---\nx\n');
    expect(JSON.parse(kos(FARK, ["--json"], proje).cikti).etkilenen_kayitlar).toEqual([{ no: "0007", alan: "yurt_disi_aktarim", deger: false }]);
    writeFileSync(join(proje, "docs", "hukuk", "0008-x.md"), "---\nno: 8\n---\n");
    const s = kos(FARK, ["--json"], proje);
    expect(JSON.parse(s.cikti).etkilenen_kayitlar).toHaveLength(1);
    expect(s.hata).toMatch(/0008-x\.md/); // okunamayan kayıt sessiz kalmaz, JSON'u bozmaz
    expect(kos(FARK, [], proje).cikti).toMatch(/Karar kaydı okunamadı: 0008-x\.md/);
  });

  test("profil_ve_kayit_yoksa_yine_calisir", () => {
    const s = kos(FARK);
    expect(s.kod).toBe(0);
    expect(s.cikti).toMatch(/YENİ SÜTUN +hasta\.tani_kodu/);
    expect(s.cikti).not.toMatch(/Kay[ıi]t/);
    const yok = kos(FARK, ["--dizin", "olmayan/dizin"]);
    expect(yok.kod).toBe(0);
    expect(yok.cikti).toMatch(/Karar kaydı okunamadı: olmayan\/dizin/);
  });

  test("cikis_kodu_varsayilan_0, bulguda_dur_3, okunamayan_fark_2", () => {
    expect(kos(FARK).kod).toBe(0);
    expect(kos(FARK, ["--bulguda-dur"]).kod).toBe(3);
    expect(kos(FARK, ["--bulguda-dur", "--json"]).kod).toBe(3);
    expect(kos(ETKISIZ, ["--bulguda-dur"]).kod).toBe(0);
    expect(FARK.split(/(?=^diff --git )/m).map((govde) => kos(govde, ["--bulguda-dur"]).kod)).toEqual([3, 3, 3, 0]); // üç sınıfın her biri; silinen onay taranmaz
    const olmadi = kos("fatal: bad revision 'main'\n", ["--json"]);
    expect([olmadi.kod, olmadi.cikti]).toEqual([2, ""]);
    expect(olmadi.hata).toMatch(/git farkı değil/);
    const bilinmeyen = kos(FARK, ["--jsn"]);
    expect([bilinmeyen.kod, bilinmeyen.cikti]).toEqual([2, ""]);
    expect(bilinmeyen.hata).toMatch(/--jsn/);
    expect(kos(FARK, ["--dizin"]).kod).toBe(2);
  });

  test("bos_fark: --bulguda-dur ile 2, JSON'da standart hataya yazar", () => {
    const s = kos("");
    expect([s.kod, s.hata]).toEqual([0, ""]);
    expect(s.cikti).toMatch(/^Fark boş/m);
    expect(s.cikti).toContain("Boş liste «etkisi yok» demek değildir.");
    const j = kos("\n", ["--json"]);
    expect([j.kod, JSON.parse(j.cikti).okunan]).toEqual([0, 0]);
    expect(j.hata).toMatch(/^uyum-tara: Fark boş/m);
    // CI: taban dal bulunamayınca `git diff` hata verir, boru boş gelir; iş yeşil görünmemeli
    for (const argumanlar of [["--bulguda-dur"], ["--bulguda-dur", "--json"]]) {
      const d = kos("", argumanlar);
      expect([argumanlar, d.kod]).toEqual([argumanlar, 2]);
      expect(`${d.cikti}${d.hata}`).toMatch(/Fark boş/);
    }
  });

  test("json_ekranin_soylediklerini_standart_hataya_yazar", () => {
    const parca = (yol: string, govde: string): string => `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -0,0 +1,${govde.split("\n").length} @@\n${govde}\n`;
    const girdi =
      parca("m.sql", "+-- migrate:up\n+ALTER TABLE hasta ADD boy int, RENAME COLUMN a TO b;\n+-- migrate:down\n+ALTER TABLE hasta ADD tckn text;") +
      parca("a.ts", Array.from({ length: 60 }, (_, i) => `+// https://belge${i}.ornek.com`).join("\n")) +
      parca(".env.example", "+DB=https://app:GIZLI@gizli.parola/2024@api.ornek-iki.com/x");
    const j = kos(girdi, ["--json"]);
    expect(JSON.parse(j.cikti).okunamayan).toEqual(["m.sql"]);
    for (const metin of [j.hata, kos(girdi).cikti]) {
      expect(metin).toMatch(/Eklenen 1 sütun okundu, sözlükte olmayan 1\./);
      expect(metin).toMatch(/kunamayan 1: m\.sql \(kısmen okundu: /);
      expect(metin).toMatch(/Sayılmayan adres 60 .*belge0\.ornek\.com/);
      expect(metin).toMatch(/Geri alma bölümünde kaldığı için sayılmayan sütun 1: hasta\.tckn\./);
      expect(metin).toMatch(/Okunamayan adres 1: \.env\.example:1\./);
    }
    expect(j.hata).toContain("belge59.ornek.com"); // ekranda 50'den sonrası sayıyla
    expect(`${j.cikti}${j.hata}${kos(girdi).cikti}`).not.toMatch(/gizli/i);
    for (const satir of j.hata.trimEnd().split("\n")) expect(satir).toMatch(/^uyum-tara: /);
  });

  test("gorunmeyen_karakter_jsonda_ve_standart_hatada_kacisla", () => {
    // \u009b: tek karakterlik uçbirim komutu başı; \u061c: yön karakteri
    const girdi = 'diff --git "a/\\302\\233x\\330\\234.sql" "b/\\302\\233x\\330\\234.sql"\n--- /dev/null\n+++ "b/\\302\\233x\\330\\234.sql"\n@@ -0,0 +1,2 @@\n+ALTER TABLE hasta ADD tckn text;\n+ALTER TABLE hasta RENAME a TO b;\n';
    const s = kos(girdi, ["--json"]);
    expect(JSON.parse(s.cikti).sutunlar[0].dosya).toBe("\u009bx\u061c.sql"); // değer değişmez
    for (const metin of [s.cikti, s.hata, kos(girdi).cikti, kos(FARK, ["--jsn\u009b"]).hata]) {
      expect(metin).toMatch(/\?|\\u009b/);
      expect(metin).not.toMatch(/[\u007f-\u009f\u061c\u202a-\u202e]/);
    }
  });

  // Kör ölçümde etkisiz değişikliklerin eşiği tutmadı; silinen onay taraması çıkarıldı
  test("onay_taranmaz_ve_her_kosuda_soylenir", () => {
    const kutu = '<Checkbox name="acikRiza" label="Açık rıza veriyorum" required />';
    const degisen = (yol: string, eski: string, yeni: string): string => `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -1 +1 @@\n-${eski}\n+${yeni}\n`;
    const silinen = degisen("src/A.tsx", kutu, "<p>Kaydınız alındı.</p>");
    const gevseyen = degisen("src/B.tsx", kutu, kutu.replace(" required", ""));
    const tasinan = degisen("src/C.tsx", kutu, "<br />") + degisen("src/D.tsx", "<br />", kutu);
    const cumle = /^Silinen rıza ve onay kutuları TARANMADI\b.* elle bakın\.$/m;
    for (const girdi of [silinen, gevseyen, tasinan, silinen + gevseyen + tasinan]) {
      const j = kos(girdi, ["--json", "--bulguda-dur", "--dizin", KAYITLAR]);
      expect([j.kod, j.hata]).toEqual([0, "uyum-tara: Eklenen satırlarda sütun okunmadı.\n"]);
      expect(JSON.parse(j.cikti)).toMatchObject({ silinen_onaylar: [], etkilenen_kayitlar: [], taranmayan_siniflar: ["silinen_onay"] });
      const s = kos(girdi, ["--bulguda-dur"]);
      expect([s.kod, s.cikti.match(cumle)?.length]).toEqual([0, 1]);
      expect(s.cikti).not.toMatch(/SİLİNEN ONAY|GEVŞEYEN ONAY|Yerine yenisi|\.tsx/);
    }
    // bulgu varken de, hiçbir şey bulunmayınca da, fark boşken de
    for (const girdi of [FARK, ETKISIZ, ""]) expect(kos(girdi).cikti).toMatch(cumle);
    // yardım metni neyin tarandığını, neyin taranmadığını ve ölçümü söyler
    const yardim = kos("", ["--yardim"]).cikti;
    for (const parca of [/^Taranır: .*sütun.*paket.*adres/m, /^Taranmaz: .*onay.*elle bakın/m, /19\/20/, /10\/10/, /4\/20.*sınır 2.*ikisi yeni sütun, ikisi silinen onay/, /eşitlikte ne yapılacağını söylemiyordu.*sonuç görüldükten sonra seçildi/, /2\/20.*yeni ölçüm değildir/, /etiketleri bir ajan yazdı, hukukçu onayı yok/, /eposta.*konum.*ayar sütunu/]) expect(yardim).toMatch(parca);
  });

  test("dosyadan_okur: UTF-8 ve PowerShell'in UTF-16 çıktısı", () => {
    const yol = join(gecici, "fark.diff");
    const fark = FARK.replaceAll("hasta", "müşteri_ığ"); // Türkçe harf de bozulmadan okunur
    for (const ham of [Buffer.from(fark), Buffer.from(`\ufeff${fark}`), Buffer.from(`\ufeff${fark.replaceAll("\n", "\r\n")}`, "utf16le")]) {
      writeFileSync(yol, ham);
      for (const s of [kos("", ["--json", "--diff", yol]), kos(ham, ["--json"])]) expect(JSON.parse(s.cikti).sutunlar.map((x: any) => x.tablo)).toEqual(["müşteri_ığ"]);
    }
    const yok = kos("", ["--diff", join(gecici, "yok.diff")]);
    expect([yok.kod, yok.cikti]).toEqual([2, ""]);
  });

  test("cikti_kod_satiri_tasimaz", () => {
    for (const argumanlar of [[], ["--json"], ["--dizin", KAYITLAR]]) {
      const s = kos(FARK, argumanlar);
      expect(s.cikti).toContain("tani_kodu");
      expect(`${s.cikti}${s.hata}`).not.toMatch(/GIZLI/);
    }
  });

  test("kesilen_fark_soylenir", () => {
    const buyuk = `${FARK}diff --git a/veri.sql b/veri.sql\n--- /dev/null\n+++ b/veri.sql\n@@ -0,0 +1,11000 @@\n${`+-- ${"x".repeat(1000)}\n`.repeat(11000)}`;
    const s = kos(buyuk, ["--json"]);
    expect(JSON.parse(s.cikti).okunamayan).toEqual(["veri.sql"]);
    expect(s.hata).toMatch(/10 MiB/);
    expect(kos(buyuk).cikti).toMatch(/10 MiB/);
  });

  // Süre girdiyle doğrusal büyümeli. Girdiler 3 MB'tır; doğrusal okumada 1-3 saniye, karesel okumada dakikalar sürer. Sınır makine yüklü olduğu için geniştir.
  const TEKRAR = 3 * 1024 * 1024;
  const tekSatir = (yol: string, bas: string, birim: (i: number) => string, son = ""): string => {
    const parcalar: string[] = [];
    for (let i = 0, n = 0; n < TEKRAR; i++) n += parcalar[parcalar.push(birim(i)) - 1]!.length;
    return `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -0,0 +1 @@\n+${bas}${parcalar.join("")}${son}\n`;
  };
  const cokSatir = (yol: string, birim: (i: number) => string): string => {
    const satirlar: string[] = [];
    for (let i = 0, n = 0; n < TEKRAR; i++) n += satirlar[satirlar.push(`+${birim(i)}`) - 1]!.length + 1;
    return `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -0,0 +1,${satirlar.length} @@\n${satirlar.join("\n")}\n`;
  };
  test.each<[string, () => string, (j: any) => void]>([
    ["tek satırlık SQL, binlerce adres", () => tekSatir("a.sql", "SELECT ", (i) => `net.http_post(url := 'https://a${i}.ornek.com/x'), `), (j) => expect(j.adresler.length).toBeGreaterThan(50_000)],
    ["tek satırlık SQL, kapanmayan şablon", () => tekSatir("a.sql", "SELECT http_x('", () => "https://${"), (j) => expect(j.okunan).toBe(1)],
    ["tek satırlık SQL, kapanmayan köşeli ayraç", () => tekSatir("a.sql", "CREATE TABLE t (", () => ",[a"), (j) => expect(j.okunamayan).toEqual(["a.sql"])],
    ["tek satırlık SQL, kapanmayan köşeli tablo adı", () => tekSatir("a.sql", "", () => "ALTER TABLE [a "), (j) => expect(j.okunamayan).toEqual(["a.sql"])],
    ["boş satırlı SQL", () => cokSatir("a.sql", (i) => (i === 0 ? "CREATE TABLE t (" : "")), (j) => expect(j.okunan).toBe(1)],
    ["tek satırlık betik", () => tekSatir("a.ts", "x(", (i) => `"https://a${i}.ornek.com/x", `), (j) => expect(j.okunamayan).toEqual(["a.ts"])],
    ["uzun satırlar, tıklanan bağlantı", () => cokSatir("a.tsx", () => `<a ${'href="https://a.ornek.com" '.repeat(170)}`), (j) => expect(j.adresler).toEqual([])],
    ["gömülü belge yığını", () => cokSatir("a.rb", (i) => `x = <<~SQL${i} create table`), (j) => expect(j.sutunlar).toEqual([])],
    ["kaçışlı tırnak, package.json", () => tekSatir("package.json", '{"dependencies":{"', () => '\\"'), (j) => expect(j.paketler).toEqual([])],
    ["tırnak yığını, pyproject.toml", () => tekSatir("pyproject.toml", "", () => "\"a\" 'b' "), (j) => expect(j.okunamayan).toEqual(["pyproject.toml"])],
    ["parantezi kapanmayan model alanları", () => cokSatir("a/models.py", (i) => (i === 0 ? "class A(models.Model):" : `    email${i} = models.CharField(((((`)), (j) => expect([j.sutunlar.length, j.okunamayan]).toEqual([5000, ["a/models.py"]])],
    ["çok uzun yol", () => tekSatir("x", "", () => "y".repeat(1000)).replaceAll(/\b[ab]\/x/g, (e) => `${e}${"requirements".repeat(100_000)}`), (j) => expect(j.okunamayan).toHaveLength(1)],
  ])("sure_girdiyle_dogrusal: %s", (_ad, girdi, denetle) => {
    const s = kos(girdi(), ["--json"], bosDizin, 25_000);
    expect(s.kod).toBe(0); // süre aşılırsa null olur
    denetle(JSON.parse(s.cikti));
  });

  // Kötü girdi (200 KB, satır sınırının altında kalanlar 3 MB): kalıplardaki art arda tekrarlar ve kapanmayan tırnaklar. Boş makinede bir saniyenin altındadır; sınır iki saniyedir, yük altında yinelenir.
  const KUCUK = 200 * 1024;
  const kucuk = (yol: string, satir: (i: number) => string, tek = false, boy = KUCUK): string => {
    const satirlar = tek ? [satir(0)] : [];
    for (let i = 0, n = 0; !tek && n < boy; i++) n += satirlar[satirlar.push(satir(i)) - 1]!.length + 1;
    return `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -0,0 +1,${satirlar.length} @@\n+${satirlar.join("\n+")}\n`;
  };
  const bosluk = (n: number): string => " ".repeat(n);
  test.each<[string, string]>([
    ["köşeli ayraç ve boşluk, pyproject.toml", kucuk("pyproject.toml", () => `[${bosluk(KUCUK)}`, true)],
    ["köşeli ayraç ve boşluk, satır satır, 3 MB", kucuk("pyproject.toml", () => `[a${bosluk(4800)}b`, false, TEKRAR)],
    ["doc ve 250 boşluk", kucuk("a.ts", (i) => `doc${bosluk(250)}x https://a${i}.ornek.com`)],
    ["help ve 60 boşluk", kucuk("a.ts", (i) => `help${bosluk(60)}x https://a${i}.ornek.com`)],
    ["gömülü belge başı yığını", kucuk("a.js", () => `create table ${"<<A".repeat(KUCUK / 3)}`, true)],
    ["gömülü belge başı yığını, satır satır", kucuk("a.js", () => `create table ${"<<A".repeat(1600)}`)],
    ["kaçışlı tırnak", kucuk("a.js", () => `create table "${'\\"\\"\\"'.repeat(KUCUK / 6)}`, true)],
    ["kaçışlı tırnak, satır satır", kucuk("a.js", () => `create table "${'\\"\\"\\"'.repeat(800)}`)],
    ["t.string ve boşluk", kucuk("a.rb", () => `t.string${bosluk(KUCUK)}x`, true)],
    ["t.string ve boşluk, satır satır, 3 MB", kucuk("a.rb", () => `t.string${bosluk(4800)}x`, false, TEKRAR)],
    ["gereksinim ve boşluk", kucuk("requirements.txt", () => `a${bosluk(KUCUK)}b`, true)],
    ["gereksinim ve boşluk, satır satır, 3 MB", kucuk("requirements.txt", () => `a${bosluk(4800)}b`, false, TEKRAR)],
    ["@Column ve boşluk", kucuk("a.ts", () => `@Column() x${bosluk(KUCUK)}y`, true)],
    ["@Column ve boşluk, satır satır, 3 MB", kucuk("a.ts", () => `@Column() x${bosluk(4800)}y`, false, TEKRAR)],
    ["Schema::connection( yığını", kucuk("a.php", () => "Schema::connection(".repeat(KUCUK / 19), true)],
    ["iç içe bağımlılık bölümü", kucuk("package.json", (i) => `${i === 0 ? "{" : ""}${'"dependencies":{"a":"1",'.repeat(100)}`)],
    ["kaçışlı tırnak, satır satır, 3 MB", kucuk("a.js", () => `create table "${'\\"\\"\\"'.repeat(800)}`, false, TEKRAR)],
    ["uzun girinti", kucuk("a.tsx", () => `${bosluk(4800)}email: string`)],
  ])("kucuk_kotu_girdi_iki_saniyeyi_asmaz: %s", (_ad, girdi) => {
    let kod: number | null = null;
    for (let deneme = 0; deneme < 4 && kod === null; deneme++) kod = kos(girdi, ["--json"], bosDizin, 2_000).kod;
    expect(kod).toBe(0);
  });

  test("cok_sayida_isaret_ekran_ciktisini_cokertmez", () => {
    const satirlar = Array.from({ length: 200_000 }, (_, i) => `+x("https://a${i}.ornek.com")`);
    const s = kos(`diff --git a/a.ts b/a.ts\n--- /dev/null\n+++ b/a.ts\n@@ -0,0 +1,${satirlar.length} @@\n${satirlar.join("\n")}\n`);
    expect([s.kod, s.hata]).toEqual([0, ""]);
    expect(s.cikti).toMatch(/^YENİ ADRES +a0\.ornek\.com/m);
  });

  test("uzun_satirda_hicbir_ad_kacmaz", () => {
    // adres, satırın neresinde olursa olsun bulunur: geriye bakış sınırının (300) iki yanında da
    const satir = Array.from({ length: 700 }, (_, i) => `${"x".repeat(i)} net.http_post(url := 'https://a${i}.ornek.com/x');`).join(" ");
    const j = JSON.parse(kos(`diff --git a/a.sql b/a.sql\n--- /dev/null\n+++ b/a.sql\n@@ -0,0 +1,2 @@\n+${satir}\n+CREATE TABLE t (id int${Array.from({ length: 3000 }, (_, i) => `, email_${i} text`).join("")});\n`, ["--json"]).cikti);
    expect(j.adresler.map((a: any) => a.konak)).toEqual(Array.from({ length: 700 }, (_, i) => `a${i}.ornek.com`));
    expect(j.sutunlar.map((x: any) => `${x.sutun}:${x.satir}`)).toEqual(Array.from({ length: 3000 }, (_, i) => `email_${i}:2`));
    expect(j.okunan).toBe(1);
  });

  test("sabit_metinlerde_yasak_soz_yok, bos_liste_cumlesi_hep_yazar", () => {
    for (const [girdi, argumanlar] of [[FARK, ["--dizin", KAYITLAR]], [ETKISIZ, []], ["", []]] as const) {
      const s = kos(girdi, [...argumanlar]);
      expect(uyumYasakSozBul(s.cikti)).toEqual([]);
      expect(s.cikti).toContain("Boş liste «etkisi yok» demek değildir.");
      expect(s.cikti).toContain("Ağ bağlantısı kurulmadı.");
    }
    for (const argumanlar of [["--jsn"], ["--yardim"]]) expect(uyumYasakSozBul(Object.values(kos("x", argumanlar)).join(" "))).toEqual([]);
    expect(kos("", ["--yardim"]).cikti).toMatch(/git diff -U10 main \| node uyum-tara\.mjs/);
  });
});
