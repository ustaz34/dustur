// Son inceleme R1 M-7, M-8, M-9: ölü dışa aktarım, çakışan sabit adı ve çoğaltılmış yardımcılar. Düz Node testi: kaynak dosyaları okur (ağ, hesap yok).
// (Çalışma zamanı eşitliği: ortak-yardimcilar.workers.test.ts.)

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function dosyalar(dizin: string, uzanti: RegExp): string[] {
  return readdirSync(dizin, { withFileTypes: true }).flatMap((d) => (d.name === "node_modules" ? [] : d.isDirectory() ? dosyalar(join(dizin, d.name), uzanti) : uzanti.test(d.name) ? [join(dizin, d.name)] : []));
}
const ara = (...dizinler: string[]): string[] => dizinler.flatMap((d) => dosyalar(join(GATEWAY, d), /\.(ts|mjs)$/));
const goreli = (f: string): string => relative(GATEWAY, f).split(sep).join("/");
const oku = (f: string): string => readFileSync(f, "utf-8");
/** Açıklama satırları (`//`, `*`, `/*`) atılır: yorumda bir adı anmak "kullanım" sayılmaz. */
const kodSatirlari = (metin: string): string[] => metin.split("\n").filter((s) => !/^\s*(\/\/|\*|\/\*)/.test(s));

const TUM = ara("src", "test", "scripts").map((f) => ({ ad: goreli(f), satirlar: kodSatirlari(oku(f)) }));
const ARSIV = TUM.filter((f) => f.ad.startsWith("src/arsiv/"));

const kodSayisi = (ad: string): number => {
  const re = new RegExp(`(?<![A-Za-z0-9_$])${ad.replace(/\$/g, "\\$")}(?![A-Za-z0-9_$])`, "g");
  return TUM.reduce((t, f) => t + f.satirlar.reduce((s, satir) => s + (satir.match(re)?.length ?? 0), 0), 0);
};

describe("M-7: ölü dışa aktarım yok", () => {
  test("src/arsiv içindeki her dışa aktarılan değerin tanımdan başka en az bir kod kullanımı vardır (src, test, scripts)", () => {
    const olu: string[] = [];
    for (const f of ARSIV) {
      for (const satir of f.satirlar) {
        const m = /^export\s+(?:async\s+)?(?:const|function|class)\s+([A-Za-z0-9_$]+)/.exec(satir);
        if (m !== null && kodSayisi(m[1]!) <= 1) olu.push(`${f.ad}: ${m[1]}`);
      }
    }
    expect(olu).toEqual([]);
  });
});

describe("M-8: aynı ad, farklı anlam yok", () => {
  test("BEKLEYEN_AZAMI yalnız vektör katmanındadır; takip kendi adını taşır", () => {
    const tanimlar = ARSIV.flatMap((f) => f.satirlar.filter((s) => /^export\s+const\s+BEKLEYEN_AZAMI\b/.test(s)).map(() => f.ad));
    expect(tanimlar).toEqual(["src/arsiv/vektor.ts"]);
    const takip = oku(join(GATEWAY, "src/arsiv/takip.ts"));
    expect(takip).toMatch(/^export const TAKIP_BEKLEYEN_AZAMI = 300;/m);
  });

  test("dışa aktarılan sabit adları src/arsiv içinde tekildir (çakışan ad yanlış içe aktarmayı sessizleştirir)", () => {
    const adlar = new Map<string, string[]>();
    for (const f of ARSIV) {
      for (const satir of f.satirlar) {
        const m = /^export\s+(?:async\s+)?(?:const|function|class)\s+([A-Za-z0-9_$]+)/.exec(satir);
        if (m !== null) adlar.set(m[1]!, [...(adlar.get(m[1]!) ?? []), f.ad]);
      }
    }
    const cakisan = [...adlar].filter(([, d]) => d.length > 1).map(([a, d]) => `${a}: ${d.join(", ")}`);
    expect(cakisan).toEqual([]);
  });
});

describe("M-9: çoğaltılmış yardımcı yok", () => {
  const tanimSayisi = (kalip: RegExp, kapsam: typeof TUM): string[] => kapsam.filter((f) => f.satirlar.some((s) => kalip.test(s))).map((f) => f.ad);

  test("sha256Hex tek kaynaktır (src/ozet.ts): arşiv dosyalarında yerel kopya yok", () => {
    expect(tanimSayisi(/^\s*(export\s+)?(async\s+)?function\s+sha256Hex\b/, ARSIV)).toEqual([]);
    // (`src/kaynak/ortak.ts` kendi kopyasını taşır: şerit C'nin dosyası; arşiv kapsamı dışında.)
    expect(tanimSayisi(/^\s*export\s+(async\s+)?function\s+sha256Hex\b/, TUM.filter((f) => f.ad.startsWith("src/"))).sort()).toEqual(["src/ozet.ts"]);
  });

  test("kod noktası sayacı tek kaynaktır (sicak-depo.ts karakterSayisi): içe aktarma kopyası yok", () => {
    expect(tanimSayisi(/^\s*(export\s+)?function\s+kodNoktasiSayisi\b/, ARSIV)).toEqual([]);
    expect(tanimSayisi(/^\s*export\s+function\s+karakterSayisi\b/, ARSIV)).toEqual(["src/arsiv/sicak-depo.ts"]);
  });

  test("kol uyarı kümesi tek sabittir: karar, mevzuat ve künye kolları üçlü kopya taşımaz", () => {
    const literal = (f: string): boolean => /\[\s*"arsiv_kolu_hata\/kunye"\s*,\s*"arsiv_kolu_hata\/beklenmeyen"\s*,\s*"arsiv_kolu_hata\/zaman_asimi"\s*\]/.test(oku(join(GATEWAY, f)));
    const kopyalar = ["src/arsiv/karar-kolu.ts", "src/arsiv/mevzuat-kolu.ts", "src/arsiv/kunye-kolu.ts"].filter(literal);
    expect(kopyalar).toEqual([]);
    expect(literal("src/arsiv/kol-uyarilari.ts")).toBe(true);
  });
});
