// Kısa kurulumun yapılandırması: izlenen `wrangler.jsonc`den, önceden kaynak açmayı isteyen bağlamalar çıkarılarak türetilir (docs/kurulum.md «En kısa yol»).
//
//   npm run kisa-yapilandirma        → git dışı `wrangler.yerel-kisa.jsonc` (varsa üstüne yazmaz)
//
// Kalan: iki KV (deploy sırasında kendiliğinden açılır), iki Durable Object, OAuth hız sınırı ve günlük kanarya. Çıkan: D1, Vectorize, kuyruklar, R2, Workers AI, TLS köprüsü ve arşivin gece işleri.
// Kod bu bağlamaların yokluğunu karşılar: arşiv kapalı sayılır, `kvkk` açık hata verir (`ayristirma/kopru_yok`).
// Kanaryanın dakikası her üretimde rastgele seçilir: bütün kopyalar aynı siteye aynı dakikada gitmesin.

import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { jsoncCoz } from "./yapilandirma-esitligi.mjs";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const CIKTI = "wrangler.yerel-kisa.jsonc";

/** Hesapta önceden açılmış kaynak ya da ücretli plan isteyen bağlamalar. */
export const CIKARILAN = ["d1_databases", "vectorize", "queues", "r2_buckets", "ai", "services"];
/** `src/zamanlanmis.ts` `KANARYA_CRONU`; öbür cron'lar yalnız arşiv içindir. */
const KANARYA_CRONU = "17 6 * * *";

/**
 * Günlük kanaryanın cron'u: 03–20 UTC (06–23 İstanbul) arasında bir saat, `digerleri`nin hiç kullanmadığı bir dakika. Kapı tanımadığı cron'u kanarya sayar (`src/zamanlanmis.ts`), koda dokunmak gerekmez.
 */
function rastgeleCron(digerleri, sec) {
  const dolu = new Set(digerleri.flatMap((c) => c.split(" ")[0].split(",").map(Number)));
  const dakikalar = Array.from({ length: 60 }, (_, d) => d).filter((d) => !dolu.has(d));
  return `${dakikalar[sec(dakikalar.length)]} ${3 + sec(18)} * * *`;
}

/** `ana`: çözülmüş `wrangler.jsonc`. Girdi değişmez. `sec(n)`: 0 ile n-1 arasında bir sayı (testler sabitini verir). */
export function kisalt(ana, sec = randomInt) {
  const kisa = structuredClone(ana);
  for (const ad of CIKARILAN) delete kisa[ad];
  delete kisa.vars.AI_GATEWAY_KIMLIGI;
  if (!ana.triggers.crons.includes(KANARYA_CRONU)) throw new Error("wrangler.jsonc'de kanarya cron'u yok: bu betik güncellenmeli");
  kisa.triggers = { crons: [rastgeleCron(ana.triggers.crons.filter((c) => c !== KANARYA_CRONU), sec)] };
  return kisa;
}

function main() {
  const hedef = join(GATEWAY, CIKTI);
  if (existsSync(hedef)) {
    console.error(`${CIKTI} zaten var; üstüne yazılmadı. Yeniden türetmek için önce adını değiştirin.`);
    return 1;
  }
  const kisa = kisalt(jsoncCoz(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8")));
  writeFileSync(hedef, `// ÜRETİLDİ: npm run kisa-yapilandirma (git dışı). Açıklamalar wrangler.jsonc'dedir.\n${JSON.stringify(kisa, null, 2)}\n`);
  const [dakika, saat] = kisa.triggers.crons[0].split(" ").map(Number);
  console.log(`Günlük kaynak denemesi ${String(saat + 3).padStart(2, "0")}.${String(dakika).padStart(2, "0")}'de (İstanbul) koşacak; saat rastgele seçildi.`);
  console.log(`${CIKTI} yazıldı (çıkarılan: ${CIKARILAN.join(", ")}). Sıradaki adım: docs/kurulum.md «En kısa yol».`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main();
