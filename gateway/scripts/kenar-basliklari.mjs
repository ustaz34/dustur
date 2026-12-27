// Kanun maddelerinin kenar başlıkları, üst başlıklarıyla (`Kira bedeli / Belirlenmesi`): konu aramasında önerilen maddelerin yanına yazılır (src/kenar-basliklari.ts okur).
//
//   npm run kenar-basliklari                 yerel tohum → src/uretilen/kenar-basliklari.json ve sıkıştırılmış kopyası kenar-basliklari.sikisik.json (yazar)
//   npm run kenar-basliklari -- --kontrol    dosya tohumdan üretilenle ya da kopya dosyayla aynı değilse 1 ile çıkar
//   --onbellek <dizin>                       tohumun bulunduğu dizin (varsayılan: .tohum-onbellek)
//   --cikti <dosya>                          çıktı yolu; kopya yanına yazılır
//
// KAYNAK: Deniz1923/turk-hukuku-endeksi madde parquet'i (CC0-1.0); commit ve sha256 `kural-dogrula/tohum.mjs`te sabittir, çıktının başına yazılır. AĞSIZ: dosya yerelde yoksa indirilmez, hata verilir. Tohum CI'da
// bulunmadığından `--kontrol` yerel denetimdir; CI'da test/kenar-basliklari.test.ts kuralı, dosyanın biçimini, bilinen maddeleri ve kaynağın sabitle aynı kaldığını sınar.
//
// KURAL: `konu/baslik.mjs`. ÇIKTI: tek satır JSON, depoda okunmak içindir. KOPYA: aynı metin deflate-raw + base64 ile (`veri` alanı); Worker yalnız onu metin olarak gömer (src/kenar-basliklari.ts). Kopyanın baytı değil
// açılmış metni karşılaştırılır: sıkıştırma çıktısı zlib sürümüne göre değişebilir. Kopyanın dosyaya eşitliğini CI'da da aynı sınama denetler.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync, inflateRawSync } from "node:zlib";

import { basliklar } from "./konu/baslik.mjs";
import { tohumKanunlari } from "./konu/tohum-kanunlari.mjs";
import { ONBELLEK_DIZINI, TOHUM, TohumHatasi } from "./kural-dogrula/tohum.mjs";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "kenar-basliklari.json");

class KullanimHatasi extends Error {}

const kopyaYolu = (cikti) => `${cikti.replace(/\.json$/u, "")}.sikisik.json`;
const ACIKLAMA = "kenar-basliklari.json dosyasının aynısı, sıkıştırılmış (deflate-raw, base64). Elle yazılmaz: npm run kenar-basliklari";
const sikistir = (json) => `${JSON.stringify({ aciklama: ACIKLAMA, veri: deflateRawSync(json, { level: 9 }).toString("base64") })}\n`;

/** Kopyanın açılmış metni; dosya yoksa ya da açılamıyorsa `null`. */
function kopyaMetni(yol) {
  try {
    return inflateRawSync(Buffer.from(JSON.parse(readFileSync(yol, "utf-8")).veri, "base64")).toString("utf-8");
  } catch {
    return null;
  }
}

const sirali = (nesne) => Object.fromEntries(Object.entries(nesne).sort(([a], [b]) => (a < b ? -1 : 1)));

async function uret(onbellek) {
  const kanunlar = {};
  for (const [id, { maddeler }] of await tohumKanunlari(onbellek)) {
    const { b, y } = basliklar(maddeler);
    kanunlar[id] = { b: sirali(b), ...(y.length === 0 ? {} : { y }) };
  }
  const { depo, commit, dosya, sha256 } = TOHUM;
  const say = (islev) => Object.values(kanunlar).reduce((n, kanun) => n + islev(kanun), 0);
  const ozet = `${Object.keys(kanunlar).length} kanun, ${say(({ b }) => Object.keys(b).length)} başlık, ${say(({ y }) => y?.length ?? 0)} hükmü kalmamış madde`;
  return { ozet, json: `${JSON.stringify({ kaynak: { depo, commit, dosya, sha256, lisans: "CC0-1.0" }, kanunlar: sirali(kanunlar) })}\n` };
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--onbellek" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new KullanimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new KullanimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --onbellek <dizin>, --cikti <dosya>)`);
  }
  return sonuc;
}

async function main(argumanlar) {
  const { kontrol, onbellek, cikti } = secenekler(argumanlar);
  const { ozet, json } = await uret(onbellek);
  const kopya = kopyaYolu(cikti);
  if (kontrol) {
    const eskiler = [
      ...(existsSync(cikti) && readFileSync(cikti, "utf-8").replace(/\r\n/gu, "\n") === json ? [] : [cikti]),
      ...(kopyaMetni(kopya) === json ? [] : [kopya]),
    ];
    if (eskiler.length === 0) console.log(`${cikti} ve ${basename(kopya)}: güncel (${ozet})`);
    for (const yol of eskiler) console.error(`${yol}: güncel değil. \`npm run kenar-basliklari\` çalıştırıp sonucu commit edin.`);
    return eskiler.length === 0 ? 0 : 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  writeFileSync(cikti, json, "utf-8");
  if (kopyaMetni(kopya) !== json) writeFileSync(kopya, sikistir(json), "utf-8");
  console.log(`${cikti} ve ${basename(kopya)}: yazıldı (${ozet})`);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof KullanimHatasi) && !(hata instanceof TohumHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
