// Projede çalışan iki uyum betiği: `tools/uyum-proje/` altındaki girişler esbuild ile tek dosyaya üretilir; betik kopyalandığı projede bağımlılıksız koşar.
//
//   npm run uyum-proje                 tara.mjs → uyum-tara.mjs, karsilastir.mjs → uyum-karsilastir.mjs (yazar)
//   npm run uyum-proje -- --kontrol    dosyalar girişlerden üretilenle aynı değilse 1 ile çıkar (CI)
//   --cikti <dizin>                    çıktı dizini (testler için)
//
// Kural metni betiğe GİRMEZ (tasarım 2026-12-23 §5: eski kopya yanlış kural söylemesin): `kurallar.json` içe aktarılırsa yalnız `siniflandirma` anahtarı verilir (sütun ve paket
// sözlükleri). Girişler dosyayı olağan yoldan içe aktarır (`import kurallar from ".../uretilen/kurallar.json" with { type: "json" }`): testte tam dosya, betikte ayıklanmışı gelir.
//
// Çıktı belirlidir: LF satır sonu, sonda tek yeni satır. `absWorkingDir` ve `preserveSymlinks` sayesinde dosya yolu yorumları çalışılan dizine ve `node_modules` bağına göre
// değişmez. `charset: "utf8"`: Türkçe metin kaçışsız yazılır, yoksa «kural metni yok» testi hiçbir şeyi yakalamazdı. `--kontrol` satır sonlarını normalleştirerek karşılaştırır.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEPO_KOKU = resolve(GATEWAY, "..");
const PROJE_DIZINI = join(DEPO_KOKU, "tools", "uyum-proje");
export const CIKTILAR = [
  { giris: "tara.mjs", cikti: "uyum-tara.mjs" },
  { giris: "karsilastir.mjs", cikti: "uyum-karsilastir.mjs" },
];

class UretimHatasi extends Error {}

const lf = (metin) => metin.replace(/\r\n/g, "\n");

const YALNIZ_SINIFLANDIRMA = {
  name: "yalniz-siniflandirma",
  setup(kurulum) {
    kurulum.onLoad({ filter: /[\\/]uretilen[\\/]kurallar\.json$/ }, ({ path }) => {
      const { siniflandirma } = JSON.parse(readFileSync(path, "utf-8"));
      if (siniflandirma === undefined) throw new UretimHatasi(`${path}: 'siniflandirma' yok`);
      return { contents: JSON.stringify({ siniflandirma }), loader: "json" };
    });
  },
};

/** `giris` dosyasını tek dosyalık ES modülü metnine üretir. */
export async function uret(giris) {
  const { outputFiles } = await build({
    entryPoints: [giris],
    absWorkingDir: DEPO_KOKU,
    preserveSymlinks: true,
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "node20",
    charset: "utf8",
    logLevel: "silent",
    plugins: [YALNIZ_SINIFLANDIRMA],
    banner: { js: "// ÜRETİLDİ — elle düzenlemeyin. Üretici: gateway/scripts/uyum-proje.mjs (`npm run uyum-proje`); kaynak: tools/uyum-proje/." },
  });
  return lf(outputFiles[0].text).replace(/\n*$/, "\n");
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, cikti: PROJE_DIZINI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi("--cikti için değer gerekli");
      sonuc.cikti = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --cikti <dizin>)`);
  }
  return sonuc;
}

async function main(argumanlar) {
  const { kontrol, cikti: dizin } = secenekler(argumanlar);
  let kod = 0;
  for (const { giris, cikti } of CIKTILAR) {
    const metin = await uret(join(PROJE_DIZINI, giris));
    const yol = join(dizin, cikti);
    if (!kontrol) {
      mkdirSync(dizin, { recursive: true });
      writeFileSync(yol, metin, "utf-8");
      console.log(`${yol}: yazıldı`);
      continue;
    }
    const eski = existsSync(yol) ? lf(readFileSync(yol, "utf-8").replace(/^\uFEFF/, "")) : null;
    if (eski === metin) {
      console.log(`${yol}: güncel`);
      continue;
    }
    kod = 1;
    console.error(`${yol}: güncel değil${eski === null ? " (dosya yok)" : ""}. \`npm run uyum-proje\` çalıştırıp sonucu commit edin.`);
  }
  return kod;
}

// Yalnız doğrudan çalıştırılınca (içe aktarılınca değil).
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (hata) {
    console.error(hata.message);
    process.exitCode = 1;
  }
}
