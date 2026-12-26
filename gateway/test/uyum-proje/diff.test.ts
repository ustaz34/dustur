// `git diff` çıktısının okuyucusu (`tools/uyum-proje/diff.mjs`). Düz Node, ağ yok; örnekler uydurmadır.

import { describe, expect, test } from "vitest";

import { AZAMI_BAYT, diffOku } from "../../../tools/uyum-proje/diff.mjs";

const tek = (metin: string) => {
  const s = diffOku(metin);
  expect(s.dosyalar).toHaveLength(1);
  return s.dosyalar[0]!;
};
const yollar = (metin: string): string[] => diffOku(metin).dosyalar.map((d) => d.yol);

const IKI_PARCA = `diff --git a/sema.sql b/sema.sql
index 1111111..2222222 100644
--- a/sema.sql
+++ b/sema.sql
@@ -3,4 +3,5 @@ CREATE TABLE hasta (
   id integer,
-  ad text,
+  ad varchar(50),
+  tc_kimlik_no text,
   kayit date
 );
@@ -40 +41,2 @@
-DROP TABLE eski;
+DROP TABLE eskiler;
+SELECT 1;
`;

describe("diffOku", () => {
  test("satir_numaralari_ve_parcalar", () => {
    const d = tek(IKI_PARCA);
    expect(d.yol).toBe("sema.sql");
    expect(d.eklenen).toEqual([
      { satir: 4, metin: "  ad varchar(50)," },
      { satir: 5, metin: "  tc_kimlik_no text," },
      { satir: 41, metin: "DROP TABLE eskiler;" },
      { satir: 42, metin: "SELECT 1;" },
    ]);
    expect(d.silinen).toEqual([{ satir: 4, metin: "  ad text," }, { satir: 40, metin: "DROP TABLE eski;" }]);
    expect(d.parcalar.map((p) => p.baslik)).toEqual(["CREATE TABLE hasta (", ""]);
    expect(d.parcalar[0]!.satirlar[0]).toEqual({ tur: " ", eski: 3, yeni: 3, metin: "  id integer," });
    expect(d.parcalar[0]!.satirlar.at(-1)).toEqual({ tur: " ", eski: 6, yeni: 7, metin: ");" });
  });

  test("yeniden_adlandirma_ve_ikili_dosya", () => {
    const metin = `diff --git a/eski/ad.ts b/yeni/ad.ts
similarity index 100%
rename from eski/ad.ts
rename to yeni/ad.ts
diff --git a/tablo.png b/tablo.png
new file mode 100644
index 0000000..3333333
Binary files /dev/null and b/tablo.png differ
diff --git a/a.bin b/a.bin
index 1111111..2222222 100644
GIT binary patch
literal 4
LcmZQzU|;|M00aO5

literal 0
HcmV?d00001

diff --git a/calis.sh b/calis.sh
old mode 100644
new mode 100755
diff --git a/src/a.ts b/src/b.ts
similarity index 90%
rename from src/a.ts
rename to src/b.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/b.ts
@@ -1 +1 @@
-const x = 1;
+const x = 2;
`;
    const s = diffOku(metin);
    expect(s.dosyalar.map((d) => [d.yol, d.icerikYok])).toEqual([
      ["yeni/ad.ts", null],
      ["tablo.png", "ikili"],
      ["a.bin", "ikili"],
      ["calis.sh", null],
      ["src/b.ts", null],
    ]);
    expect(s.dosyalar[4]!.eklenen).toEqual([{ satir: 1, metin: "const x = 2;" }]);
  });

  test("crlf", () => {
    const d = tek(IKI_PARCA.replaceAll("\n", "\r\n"));
    expect(d.yol).toBe("sema.sql");
    expect(d.eklenen[1]).toEqual({ satir: 5, metin: "  tc_kimlik_no text," });
    // yalnız içerik CRLF (git'in olağan çıktısı): dosya adı ve başlık LF ile biter
    const icerik = tek("diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1 +1,2 @@\n x\r\n+y\r\n");
    expect(icerik.eklenen).toEqual([{ satir: 2, metin: "y" }]);
  });

  test("dosya_adinda_bosluk_ve_turkce_harf", () => {
    expect(yollar('diff --git "a/\\303\\266deme/kay\\304\\261t \\"a\\".sql" "b/\\303\\266deme/kay\\304\\261t \\"a\\".sql"\n--- "a/\\303\\266deme/kay\\304\\261t \\"a\\".sql"\n+++ "b/\\303\\266deme/kay\\304\\261t \\"a\\".sql"\n@@ -0,0 +1 @@\n+a\n')).toEqual(['ödeme/kayıt "a".sql']);
    // git, boşluklu addan sonra sekme koyar
    expect(yollar("diff --git a/yeni tablo.sql b/yeni tablo.sql\n--- /dev/null\n+++ b/yeni tablo.sql\t\n@@ -0,0 +1 @@\n+a\n")).toEqual(["yeni tablo.sql"]);
    // core.quotePath=false
    expect(yollar("diff --git a/şema/hasta.sql b/şema/hasta.sql\n--- a/şema/hasta.sql\n+++ b/şema/hasta.sql\n@@ -1 +1 @@\n-a\n+b\n")).toEqual(["şema/hasta.sql"]);
    expect(yollar("diff --git a/boş ad.png b/boş ad.png\nBinary files a/boş ad.png and b/boş ad.png differ\n")).toEqual(["boş ad.png"]);
  });

  test("bos_diff", () => {
    expect(diffOku("")).toEqual({ dosyalar: [], kesildi: false, okunmayan: [] });
    expect(diffOku("fatal: bad revision\n").dosyalar).toEqual([]);
  });

  test("sonda_yeni_satir_yok", () => {
    const d = tek("diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1 +1,2 @@\n-a\n\\ No newline at end of file\n+a\n+b\n\\ No newline at end of file");
    expect(d.eklenen).toEqual([{ satir: 1, metin: "a" }, { satir: 2, metin: "b" }]);
    expect(d.silinen).toEqual([{ satir: 1, metin: "a" }]);
  });

  test("silinen_sql_yorumu_dosya_basligi_sanilmaz", () => {
    // `-- eski` satırı silinince farkta `--- eski`, `++ x` eklenince `+++ x` görünür
    const s = diffOku("diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1,3 +1,3 @@\n--- eski yorum\n+++ yeni satır\n x\n-diff\n+diff --git a/x b/x\ndiff --git a/b.sql b/b.sql\n--- a/b.sql\n+++ b/b.sql\n@@ -1 +1 @@\n-a\n+b\n");
    expect(s.dosyalar.map((d) => d.yol)).toEqual(["a.sql", "b.sql"]);
    expect(s.dosyalar[0]!.silinen).toEqual([{ satir: 1, metin: "-- eski yorum" }, { satir: 3, metin: "diff" }]);
    expect(s.dosyalar[0]!.eklenen).toEqual([{ satir: 1, metin: "++ yeni satır" }, { satir: 3, metin: "diff --git a/x b/x" }]);
  });

  test("silinen_dosya_eski_adiyla", () => {
    const d = tek("diff --git a/src/Form.tsx b/src/Form.tsx\ndeleted file mode 100644\n--- a/src/Form.tsx\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-a\n-b\n");
    expect(d.yol).toBe("src/Form.tsx");
    expect(d.silinen).toHaveLength(2);
  });

  test.each([
    ["öneksiz (diff.noprefix)", "diff --git src/a.sql src/a.sql\n--- src/a.sql\n+++ src/a.sql\n", "src/a.sql"],
    ["öneksiz, a dizini", "diff --git a/a.sql a/a.sql\n--- a/a.sql\n+++ a/a.sql\n", "a/a.sql"],
    ["diff.mnemonicPrefix", "diff --git i/src/a.sql w/src/a.sql\n--- i/src/a.sql\n+++ w/src/a.sql\n", "src/a.sql"],
    ["düz diff -u", "--- a/src/a.sql\t2027-01-01 10:00:00\n+++ b/src/a.sql\t2027-01-02 10:00:00\n", "src/a.sql"],
    ["renkli çıktı", "\u001b[1mdiff --git a/a.sql b/a.sql\u001b[m\n\u001b[1m--- a/a.sql\u001b[m\n\u001b[1m+++ b/a.sql\u001b[m\n", "a.sql"],
  ])("yol_bicimleri: %s", (_ad, baslik, yol) => {
    const renkli = baslik.includes("\u001b");
    const govde = renkli ? "\u001b[36m@@ -1 +1 @@\u001b[m\n\u001b[31m-a\u001b[m\n\u001b[32m+\u001b[m\u001b[32mb\u001b[m\n" : "@@ -1 +1 @@\n-a\n+b\n";
    const d = tek(baslik + govde);
    expect(d.yol).toBe(yol);
    expect(d.eklenen).toEqual([{ satir: 1, metin: "b" }]);
  });

  test("birlestirme_farki_ve_alt_modul_icerik_yok_sayilir", () => {
    const s = diffOku("diff --cc sema.sql\nindex 1,2..3\n--- a/sema.sql\n+++ b/sema.sql\n@@@ -1,1 -1,1 +1,2 @@@\n  a\n++tckn text\ndiff --git a/lib/x b/lib/x\nindex 1..2 160000\n--- a/lib/x\n+++ b/lib/x\n@@ -1 +1 @@\n-Subproject commit 1111111\n+Subproject commit 2222222\n");
    expect(s.dosyalar.map((d) => [d.yol, d.icerikYok])).toEqual([["sema.sql", "birleştirme farkı"], ["lib/x", "alt modül"]]);
    const lfs = tek("diff --git a/d.sql b/d.sql\n--- /dev/null\n+++ b/d.sql\n@@ -0,0 +1,3 @@\n+version https://git-lfs.github.com/spec/v1\n+oid sha256:1\n+size 1\n");
    expect(lfs.icerikYok).toBe("LFS işaretçisi");
  });

  test("eski_yol_yeni_dosya_ve_kopya", () => {
    expect(diffOku("diff --git a/a.ts b/b.ts\ncopy from a.ts\ncopy to b.ts\ndiff --git a/c.ts b/d.ts\nrename from c.ts\nrename to d.ts\ndiff --git a/e.ts b/e.ts\nnew file mode 100644\n--- /dev/null\n+++ b/e.ts\n@@ -0,0 +1 @@\n+a\n").dosyalar.map((d) => [d.yol, d.eskiYol, d.kopya, d.yeniDosya, d.bozuk])).toEqual([
      ["b.ts", "a.ts", true, false, false],
      ["d.ts", "c.ts", false, false, false],
      ["e.ts", "e.ts", false, true, false],
    ]);
  });

  test("isaretci_gibi_baslayan_dosya_okunur", () => {
    // tek satırı alt modüle ya da LFS'e benzeyen olağan dosya, içeriği yok sayılarak atlanmaz
    const d = tek("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,3 @@\n a\n+Subproject commit 1111111\n+fetch(x)\n");
    expect(d.icerikYok).toBeNull();
    expect(tek("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,3 @@\n a\n+version https://git-lfs.github.com/spec/v1\n+fetch(x)\n").icerikYok).toBeNull();
  });

  test("commit_iletisi_okunmaz (git show, git log -p)", () => {
    const s = diffOku(`commit 1111111\nAuthor: x\n\n    ileti --- a\n\n${IKI_PARCA}\ncommit 2222222\n\n    + ileti\n\n${IKI_PARCA.replaceAll("sema.sql", "b.sql")}`);
    expect(s.dosyalar.map((d) => [d.yol, d.eklenen.length, d.bozuk])).toEqual([["sema.sql", 4, false], ["b.sql", 4, false]]);
    // git format-patch: sondaki imza ve sonraki iletinin gövdesi parça satırı değildir
    expect(diffOku(`${IKI_PARCA}-- \n2.50.0\n\nFrom ${"1".repeat(40)} Mon Sep 17 00:00:00 2001\n\n- madde\n---\n${IKI_PARCA}`).dosyalar.map((d) => d.bozuk)).toEqual([false, false]);
  });

  test("satiri_gorunmeyen_dosya_adiyla_soylenir: alt modül özeti, çözülmemiş birleştirme, içeriksiz silme", () => {
    const yollar = (metin: string) => diffOku(metin).dosyalar.map((d) => [d.yol, d.icerikYok]);
    // diff.submodule=log ve =diff
    expect(yollar(`Submodule dış modül 1a2b3c4..5d6e7f8:\n  > Ekle: tckn\n  < Sil: x\n${IKI_PARCA}`)).toEqual([["dış modül", "alt modül"], ["sema.sql", null]]);
    expect(yollar("Submodule libs/x 0000000...1a2b3c4 (new submodule)\nSubmodule libs/y contains modified content\nSubmodule libs/y 1a2b3c4..5d6e7f8:\ndiff --git a/libs/y/a.ts b/libs/y/a.ts\n--- a/libs/y/a.ts\n+++ b/libs/y/a.ts\n@@ -1 +1 @@\n-a\n+b\n")).toEqual([
      ["libs/x", "alt modül"], ["libs/y", "alt modül"], ["libs/y", "alt modül"], ["libs/y/a.ts", null],
    ]);
    expect(yollar(`* Unmerged path db/1.sql\n${IKI_PARCA}`)).toEqual([["db/1.sql", "birleştirmesi bitmemiş"], ["sema.sql", null]]);
    // parça satırı olan aynı yazım dosya açmaz
    expect(yollar("diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1 @@\n+Submodule libs/x 1a2b3c4..5d6e7f8:\n")).toEqual([["a.txt", null]]);
    // git diff -D: silinen dosyanın satırları yok; boş dosyanın zaten satırı yoktur
    const sil = (ozet: string): string => `diff --git a/KvkkOnay.tsx b/KvkkOnay.tsx\ndeleted file mode 100644\nindex ${ozet}..0000000\n`;
    expect(yollar(sil("1a2b3c4") + sil("e69de29") + IKI_PARCA)).toEqual([["KvkkOnay.tsx", "silinmiş, içeriği farkta yok"], ["KvkkOnay.tsx", null], ["sema.sql", null]]);
  });

  test("degisen_satiri_olmayan_parca_bozuktur: --word-diff ve yarım fark", () => {
    const parca = (govde: string) => diffOku(`diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1,2 +1,2 @@${govde}`).dosyalar.map((d) => [d.icerikYok, d.bozuk]);
    expect(parca("")).toEqual([[null, true]]);
    expect(parca("\n CREATE TABLE hasta (\n   {+tckn text,+}\n")).toEqual([[null, true]]);
    expect(parca("\n a\n-b\n+c\n")).toEqual([[null, false]]);
  });

  test("on_mib_ustu_kesilir_ve_soyler", () => {
    expect(AZAMI_BAYT).toBe(10 * 1024 * 1024);
    const satir = `+${"ş".repeat(499)}\n`; // 999 bayt
    const adet = Math.ceil(AZAMI_BAYT / 999) + 10;
    const buyuk = `${IKI_PARCA}diff --git a/buyuk.sql b/buyuk.sql\n--- /dev/null\n+++ b/buyuk.sql\n@@ -0,0 +1,${adet} @@\n${satir.repeat(adet)}`;
    const s = diffOku(`${buyuk}diff --git a/son.sql b/son.sql\n--- a/son.sql\n+++ b/son.sql\n@@ -1 +1 @@\n-a\n+b\n`);
    expect(s.kesildi).toBe(true);
    expect(s.dosyalar.map((d) => d.yol)).toEqual(["sema.sql", "buyuk.sql"]);
    expect(s.okunmayan).toEqual(["buyuk.sql", "son.sql"]); // yarım okunan ve hiç okunmayan
    expect(s.dosyalar[1]!.eklenen.length).toBeLessThan(adet);
    expect(s.dosyalar[1]!.eklenen.at(-1)!.metin).toBe("ş".repeat(499)); // yarım satır okunmaz
    expect(diffOku(IKI_PARCA).kesildi).toBe(false);
  });
});
