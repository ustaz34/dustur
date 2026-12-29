// Kapının betiğinden ayrı yüklenen modülleri `src/uretilen/`e koyar (adı ilkinden kalmadır, bugün yedi modül ayırır):
//   `pdfjs.mjs`: PDF.js'in (`unpdf/pdfjs`, 1,4 MB) kopyası; ilk PDF'te derlenir (`src/pdfjs-ayri.mjs`).
//   `konu-yeri.mjs`: konu yeri etiketleyicisi, `src/karsi-tez/bolum.ts`ten derlenir; ilk kullanımda yüklenir (`src/konu-yeri-ayri.mjs`).
//   `govde-semasi.mjs`: gövde doğrulayıcıları, `src/kaynak/sema.ts`ten derlenir; kaynağa ilk gidilişte yüklenir (`src/govde-semasi-ayri.mjs`).
//   `tarihce.mjs`: kanun geçmişi ve takibin gövdeleri, `src/araclar/tarihce-modulu.ts`ten derlenir; iki aracın ilk çağrısında ya da `mevzuat_ara`nın ilk arşiv aramasında yüklenir (`src/tarihce-ayri.mjs`).
//   `yeni-protokol.mjs` ve `yetenekler.mjs`: MCP 2026-07-28 yolu ile beceri metinleri, `src/yeni-protokol.ts` ve `src/yetenekler.ts`ten derlenir (`src/*-ayri.mjs`).
//
//   `resim.mjs`: gövde resmi çıkarımı ve JBIG2 çözücüsü, `src/kaynak/govde-resmi.ts`ten derlenir; resimli Resmî Gazete belgesinde yüklenir (`src/resim-ayri.mjs`).
//
// wrangler her paketlemeden önce çalıştırır (`wrangler.jsonc` `build`); yedi dosya da git dışıdır, elle çalıştırmak gerekmez. Modüller `find_additional_modules` + `rules` ile yüklenir;
// `src/` altına konmalarının nedeni wrangler'ın ayrı modülü yalnız orada aramasıdır.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildSync } from "esbuild";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pdfjs = readFileSync(fileURLToPath(import.meta.resolve("unpdf/pdfjs")));
const derle = (...yol) => Buffer.from(buildSync({ entryPoints: [join(GATEWAY, "src", ...yol)], bundle: true, format: "esm", target: "es2024", charset: "utf8", minify: true, keepNames: true, loader: { ".md": "text" }, external: ["node:*"], write: false }).outputFiles[0].contents);
// Aynıysa yazılmaz: `wrangler dev` `src/` değişince bu betiği yeniden çalıştırır, her yazım yeni bir tur başlatırdı.
for (const [ad, icerik] of [["pdfjs.mjs", pdfjs], ["konu-yeri.mjs", derle("karsi-tez", "bolum.ts")], ["govde-semasi.mjs", derle("kaynak", "sema.ts")], ["tarihce.mjs", derle("araclar", "tarihce-modulu.ts")], ["yeni-protokol.mjs", derle("yeni-protokol.ts")], ["yetenekler.mjs", derle("yetenekler.ts")], ["resim.mjs", derle("kaynak", "govde-resmi.ts")]]) {
  const hedef = join(GATEWAY, "src", "uretilen", ad);
  if (!existsSync(hedef) || !readFileSync(hedef).equals(icerik)) writeFileSync(hedef, icerik);
}
