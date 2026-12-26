// Arşiv değerlendirme seti (Görev 0, Adım 1): contract/fixtures/arsiv-degerlendirme.json.
//
// Set dizin kurulmadan ve arama sonuçlarına bakılmadan yazıldı (döngüsellik olmasın). Bu test biçimi, dağılımı ve KAYNAK.md ile tutarlılığı korur.
// Dosyanın SHA-256 özeti aşağıda sabittir: set değişirse test kırılır. Değişiklik bilinçli bir sürüm artışı olmalıdır; gerekçe
// arsiv-degerlendirme.KAYNAK.md "Sürüm notları"na yazılır, sonra BEKLENEN_SHA256 güncellenir. Ölçüm sonuçları görüldükten sonra
// soru ya da hedef değiştirmek (sonuca uydurma) yasaktır; hedef belge korpusta yoksa değişiklik KAYNAK.md'de gerekçelendirilir.
// Her `beklenen` girdisi `tr-uri.ts` ile kanonik adrestir: `ayristir` okur, `uret` aynı dizgiye geri çevirir.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import { ayristir, slug, uret } from "../../src/tr-uri";

type Madde = { kimlik: string; soru: string; beklenen: string[]; kaynak: string };

const KLASOR = join(dirname(fileURLToPath(import.meta.url)), "../../../contract/fixtures");
// Git'in satır sonu dönüşümü (Windows'ta CRLF) özeti ve belge ayrıştırmasını etkilemesin.
const duzMetin = (dosya: string): string => readFileSync(join(KLASOR, dosya), "utf8").replace(/\r\n/g, "\n");

const JSON_METNI = duzMetin("arsiv-degerlendirme.json");
const KAYNAK_MD = duzMetin("arsiv-degerlendirme.KAYNAK.md");
const set = JSON.parse(JSON_METNI) as Madde[];

/** LF'e çevrilmiş JSON metninin SHA-256 özeti. Bilinçli sürüm artışında güncellenir (üstteki açıklamaya bakın). */
const BEKLENEN_SHA256 = "3a5997d6d99d80500c8b742dda15f7b81ca2dcd56b4a891295ff19ed0c4dafeb";

type Kategori = "mevzuat" | "aym" | "karar";
const KATEGORI: Record<string, Kategori> = {
  kanun: "mevzuat",
  aym: "aym",
  yargitay: "karar",
  danistay: "karar",
  yerel: "karar",
  istinaf: "karar",
};

/** Adresin kategorisi; ayrıştırılamıyorsa ya da tür kategorisiz ise `null`. */
function kategori(uri: string): Kategori | null {
  const a = ayristir(uri);
  return a === null ? null : (KATEGORI[a.tur] ?? null);
}

const bul = (kimlik: string): Madde => {
  const m = set.find((x) => x.kimlik === kimlik);
  if (m === undefined) throw new Error(`sette yok: ${kimlik}`);
  return m;
};

describe("arsiv-degerlendirme.json", () => {
  test("SHA-256 özeti sabittir (değişiklik bilinçli bir sürüm artışıdır)", () => {
    const ozet = createHash("sha256").update(JSON_METNI, "utf8").digest("hex");
    expect(ozet, "set değişti: KAYNAK.md 'Sürüm notları'na gerekçe yaz, sonra BEKLENEN_SHA256'yı güncelle").toBe(BEKLENEN_SHA256);
  });

  test("tam 50 madde; kimlikler q01..q50 sırasıyla ve tekil", () => {
    expect(Array.isArray(set)).toBe(true);
    expect(set).toHaveLength(50);
    const beklenenKimlikler = Array.from({ length: 50 }, (_, i) => `q${String(i + 1).padStart(2, "0")}`);
    expect(set.map((m) => m.kimlik)).toEqual(beklenenKimlikler);
    expect(new Set(set.map((m) => m.kimlik)).size).toBe(50);
  });

  test("her maddede yalnız kimlik, soru, beklenen, kaynak alanları var; soru boş değil, tekil ve adres içermez", () => {
    for (const m of set) {
      expect(Object.keys(m).sort(), m.kimlik).toEqual(["beklenen", "kaynak", "kimlik", "soru"]);
      expect(typeof m.soru, m.kimlik).toBe("string");
      expect(m.soru.trim().length, m.kimlik).toBeGreaterThan(10);
      expect(m.soru, `${m.kimlik}: soru altın adresi içeremez`).not.toContain("tr://");
    }
    expect(new Set(set.map((m) => m.soru)).size, "sorular tekil olmalı").toBe(50);
  });

  test("her beklenen dolu; her adres kanonik tr:// adresidir (ayristir okur, uret aynı dizgiyi verir)", () => {
    for (const m of set) {
      expect(Array.isArray(m.beklenen), m.kimlik).toBe(true);
      expect(m.beklenen.length, `${m.kimlik}: beklenen boş`).toBeGreaterThan(0);
      for (const uri of m.beklenen) {
        expect(typeof uri, m.kimlik).toBe("string");
        const a = ayristir(uri);
        expect(a, `${m.kimlik}: ayrıştırılamadı ${uri}`).not.toBeNull();
        expect(uret(a!), `${m.kimlik}: kanonik değil ${uri}`).toBe(uri);
      }
      expect(new Set(m.beklenen).size, `${m.kimlik}: yinelenen adres`).toBe(m.beklenen.length);
    }
  });

  test("mevzuat hedefleri madde düzeyindedir ve baştaki sıfırsız kanun ve madde numarası taşır", () => {
    const MADDE_ADRESI = /^tr:\/\/kanun\/[1-9][0-9]*\/m[1-9][0-9]*(-[a-z]+)?$/;
    let say = 0;
    for (const m of set) {
      for (const uri of m.beklenen) {
        if (kategori(uri) !== "mevzuat") continue;
        say += 1;
        expect(uri, `${m.kimlik}: madde düzeyli, sıfırsız adres değil`).toMatch(MADDE_ADRESI);
      }
    }
    expect(say).toBeGreaterThan(0);
  });

  test("bir soru tek kategoridendir; aynı belge iki soruda hedef olmaz", () => {
    const tumAdresler: string[] = [];
    for (const m of set) {
      const kategoriler = new Set(m.beklenen.map(kategori));
      expect(kategoriler.size, `${m.kimlik}: karışık kategori`).toBe(1);
      expect(kategoriler.has(null), `${m.kimlik}: kategorisiz tür`).toBe(false);
      tumAdresler.push(...m.beklenen);
    }
    expect(new Set(tumAdresler).size).toBe(tumAdresler.length);
  });

  test("kategori sayıları ~25 mevzuat / ~15 AYM / ~10 karar künyesinin ±3'ü içindedir", () => {
    const say: Record<Kategori, number> = { mevzuat: 0, aym: 0, karar: 0 };
    for (const m of set) say[kategori(m.beklenen[0]!)!] += 1;
    expect(say.mevzuat + say.aym + say.karar).toBe(50);
    expect(Math.abs(say.mevzuat - 25), `mevzuat ${say.mevzuat}`).toBeLessThanOrEqual(3);
    expect(Math.abs(say.aym - 15), `aym ${say.aym}`).toBeLessThanOrEqual(3);
    expect(Math.abs(say.karar - 10), `karar ${say.karar}`).toBeLessThanOrEqual(3);
  });

  test("kaynak: 'elle' ya da 'deniz1923:<dosya>#<satır>'", () => {
    for (const m of set) {
      expect(m.kaynak, m.kimlik).toMatch(/^(deniz1923:.+|elle)$/);
      if (m.kaynak !== "elle") expect(m.kaynak, m.kimlik).toMatch(/^deniz1923:endeks_[a-z]+#[1-9][0-9]*$/);
    }
    // Yalnız hazır veri setinden (CC0) ya da elle yazılanlar; mevzuat sorularının çoğu hazır veri setinden gelir.
    const mevzuat = set.filter((m) => kategori(m.beklenen[0]!) === "mevzuat");
    expect(mevzuat.filter((m) => m.kaynak.startsWith("deniz1923:")).length).toBeGreaterThanOrEqual(mevzuat.length / 2);
  });
});

describe("arsiv-degerlendirme.KAYNAK.md ile tutarlılık", () => {
  /** `| qNN | hedef | kaynak | ... |` biçimindeki tablo satırları; hücreler kırpılmış, kaynaktaki ters tırnaklar atılmış. */
  const tablo = KAYNAK_MD.split("\n")
    .filter((s) => /^\| q[0-9]{2} \|/.test(s))
    .map((s) =>
      s
        .split("|")
        .slice(1, -1)
        .map((h) => h.trim().replace(/`/g, "")),
    );

  /** Tablodaki "Hedef" hücresini `tr://` adresine çevirir (tr-uri.ts'ten bağımsız, belgedeki yazım kuralıyla). */
  function hedefUri(hedef: string): string {
    let m = /^([0-9]+) m\.([0-9]+)(?:\/([A-Za-z]+))?(?: |$)/.exec(hedef);
    if (m) return `tr://kanun/${m[1]}/m${m[2]}${m[3] ? `-${m[3].toLowerCase()}` : ""}`;
    m = /^(norm|bireysel) ([0-9]{4})\/([0-9]+)(?: |$)/.exec(hedef);
    if (m) return `tr://aym/${m[1]}/${m[2]}-${m[3]}`;
    m = /^(.+?) ([0-9]{4})\/([0-9]+) E\., ([0-9]{4})\/([0-9]+) K\.$/.exec(hedef);
    if (m) return `tr://yargitay/${slug(m[1]!)}/${m[2]}-${m[3]}/${m[4]}-${m[5]}`;
    throw new Error(`KAYNAK.md hedefi çözülemedi: ${hedef}`);
  }

  test("tablolar q01..q50'yi birer kez listeler", () => {
    const kimlikler = tablo.map((s) => s[0]);
    expect(kimlikler).toEqual(set.map((m) => m.kimlik));
  });

  test("her tablo satırının hedefi ve kaynağı JSON ile aynıdır", () => {
    for (const [kimlik, hedef, kaynak] of tablo) {
      const m = bul(kimlik!);
      expect([hedefUri(hedef!)], `${kimlik}: tablo hedefi JSON'daki beklenen ile uyuşmuyor`).toEqual(m.beklenen);
      expect(kaynak, `${kimlik}: tablo kaynağı JSON'daki kaynak ile uyuşmuyor`).toBe(m.kaynak);
    }
  });

  test("'Yalnız kavram alt kümesi' listesi var, sayıları tutuyor ve kavram kuralına uyuyor", () => {
    expect(KAYNAK_MD).toContain("## Yalnız kavram alt kümesi");
    expect(KAYNAK_MD).toContain("## Ölçüm raporlama kuralı");
    const listeler = new Map<string, string[]>();
    for (const s of KAYNAK_MD.split("\n")) {
      const m = /^- (Mevzuat|AYM) \(([0-9]+)\): (q[0-9]{2}(?:, q[0-9]{2})*)$/.exec(s);
      if (!m) continue;
      const idler = m[3]!.split(", ");
      expect(idler.length, `${m[1]} listesinin sayısı`).toBe(Number(m[2]));
      expect(new Set(idler).size, `${m[1]} listesinde yinelenen kimlik`).toBe(idler.length);
      listeler.set(m[1]!, idler);
    }
    expect([...listeler.keys()].sort()).toEqual(["AYM", "Mevzuat"]);

    for (const id of listeler.get("Mevzuat")!) {
      const m = bul(id);
      expect(kategori(m.beklenen[0]!), `${id}: mevzuat sorusu olmalı`).toBe("mevzuat");
      expect(m.soru, `${id}: kavram sorusunda rakam (madde ya da kanun numarası) olmamalı`).not.toMatch(/[0-9]/);
    }
    for (const id of listeler.get("AYM")!) {
      const m = bul(id);
      expect(kategori(m.beklenen[0]!), `${id}: AYM sorusu olmalı`).toBe("aym");
      const numara = ayristir(m.beklenen[0]!)!.parcalar.no!; // "2014-3986"
      expect(m.soru, `${id}: kavram sorusu karar numarasını içeremez`).not.toContain(numara);
      expect(m.soru, `${id}: kavram sorusu karar numarasını içeremez`).not.toContain(numara.replace("-", "/"));
    }
  });
});
