// kural-dogrula: gateway'in TypeScript kaynağından yalnız `normalMetin` (src/arsiv/normal.ts), `maddeMetni` (src/hesap/madde-izi.ts) ve `ayristir`/`uret` (src/tr-uri.ts) kullanılır; ikinci bir kopya YAZILMAZ.
// `esbuild` bunları tek dosyaya paketler (araclar-sozlesme.mjs ile aynı yaklaşım); çıktı `node_modules/.cache/kural-dogrula/` altına kaynağın özetiyle adlandırılarak yazılır
// (aynı kaynak → aynı dosya: paralel çalışmalar birbirini bozmaz; yazım geçici dosya + yeniden adlandırma ile yapılır).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const BURASI = dirname(fileURLToPath(import.meta.url));
const GATEWAY = resolve(BURASI, "..", "..");
const GECICI_DIZIN = join(GATEWAY, "node_modules", ".cache", "kural-dogrula");
const ESKI_DOSYA_MS = 60 * 60 * 1000;

let yuklenen = null;

/** @returns {Promise<{ normalMetin: (s: string) => string, maddeMetni: (p: { sira: number, ham: string }[]) => string | null, ayristir: (u: string) => ({ tur: string, parcalar: Record<string, string> } | null), uret: (k: object) => string }>} */
export function gatewayIslevleri() {
  yuklenen ??= yukle();
  return yuklenen;
}

async function yukle() {
  const sonuc = await build({
    entryPoints: [join(BURASI, "gateway-giris.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "node22",
    logLevel: "silent",
  });
  const kod = sonuc.outputFiles[0].text;
  const yol = join(GECICI_DIZIN, `gateway-${createHash("sha256").update(kod).digest("hex").slice(0, 16)}.mjs`);
  if (!existsSync(yol)) {
    mkdirSync(GECICI_DIZIN, { recursive: true });
    const gecici = `${yol}.${process.pid}.tmp`;
    try {
      writeFileSync(gecici, kod);
      renameSync(gecici, yol);
    } catch {
      // paralel bir çalışma aynı dosyayı yazmış olabilir (Windows'ta üzerine yeniden adlandırma reddedilir); içerik aynıdır
      if (!existsSync(yol)) throw new Error("gateway_paketi_yazilamadi");
    } finally {
      rmSync(gecici, { force: true });
    }
  }
  temizle(yol);
  return import(pathToFileURL(yol).href);
}

/** Bir saatten eski artık paketler silinir (en iyi çaba). */
function temizle(guncel) {
  try {
    for (const ad of readdirSync(GECICI_DIZIN)) {
      const yol = join(GECICI_DIZIN, ad);
      if (yol !== guncel && /^gateway-[0-9a-f]{16}\.mjs$/.test(ad) && Date.now() - statSync(yol).mtimeMs > ESKI_DOSYA_MS) rmSync(yol, { force: true });
    }
  } catch {
    // temizlik başarısız olabilir; çalışmayı etkilemez
  }
}
