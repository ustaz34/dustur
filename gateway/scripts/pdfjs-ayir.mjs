// PDF.js'i (`unpdf/pdfjs`, 1,4 MB) kapının betiğinden ayırır: `src/uretilen/pdfjs.mjs` olarak kopyalar. wrangler her paketlemeden önce çalıştırır (`wrangler.jsonc` `build`); dosya git dışıdır, elle çalıştırmak gerekmez.
//
// Konu yeri etiketleyicisini (`src/karsi-tez/bolum.ts`) de aynı yolla ayırır: `src/uretilen/konu-yeri.mjs` olarak derler (`src/konu-yeri-ayri.mjs`). O da git dışıdır.
//
// Kopya ayrı bir ES modülü olarak yüklenir (`find_additional_modules` + `rules`) ve ancak ilk PDF'te derlenir (`src/pdfjs-ayri.mjs`). Kopyanın tek nedeni wrangler'ın ayrı modülü yalnız `src/` altında aramasıdır.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildSync } from "esbuild";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pdfjs = readFileSync(fileURLToPath(import.meta.resolve("unpdf/pdfjs")));
const derle = { entryPoints: [join(GATEWAY, "src", "karsi-tez", "bolum.ts")], bundle: true, format: "esm", target: "es2024", charset: "utf8", minify: true, keepNames: true, write: false };
const konuYeri = Buffer.from(buildSync(derle).outputFiles[0].contents);
// Aynıysa yazılmaz: `wrangler dev` `src/` değişince bu betiği yeniden çalıştırır, her yazım yeni bir tur başlatırdı.
for (const [ad, icerik] of [["pdfjs.mjs", pdfjs], ["konu-yeri.mjs", konuYeri]]) {
  const hedef = join(GATEWAY, "src", "uretilen", ad);
  if (!existsSync(hedef) || !readFileSync(hedef).equals(icerik)) writeFileSync(hedef, icerik);
}
