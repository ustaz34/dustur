// Şapkalı (`â`, `î`, `û`) yazılabilen sözcüklerin listesi: `mevzuat_ara` ikinci isteğinde bunları ifadeden çıkarır (src/mevzuat-adi.ts).
//
//   npm run sapka-sozlugu                 yerel tohum → src/uretilen/sapka-sozlugu.json (yazar)
//   npm run sapka-sozlugu -- --kontrol    dosya tohumdan üretilenle aynı değilse 1 ile çıkar
//   --onbellek <dizin>                    tohumun bulunduğu dizin (varsayılan: .tohum-onbellek)
//   --cikti <dosya>                       çıktı yolu
//
// KAYNAK: Deniz1923/turk-hukuku-endeksi madde parquet'i (CC0-1.0); commit ve sha256 `kural-dogrula/tohum.mjs`te sabittir, çıktının başına yazılır. AĞSIZ: dosya yerelde yoksa indirilmez, hata
// verilir. Tohum CI'da bulunmadığından `--kontrol` yerel denetimdir; CI'da test/sapka-sozlugu.test.ts dosyanın biçimini ve kaynağın sabitle aynı kaldığını sınar.
//
// KURAL: madde metinlerinde ve mevzuat adlarında şapkalı harfle en az EN_AZ kez yazılmış, en az EN_KISA harfli sözcük; küçük harfle ve şapkasız yazılır. Tek geçenler alınmaz: aralarında `iptâl`,
// `taâyin` gibi yazım hataları vardır.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

import { ONBELLEK_DIZINI, TOHUM } from "./kural-dogrula/tohum.mjs";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "sapka-sozlugu.json");
const EN_AZ = 2;
const EN_KISA = 3;
const SAPKASIZ = { â: "a", î: "i", û: "u" };

class UretimHatasi extends Error {}

function tohumOku(dizin) {
  const yol = join(dizin, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`);
  if (!existsSync(yol)) throw new UretimHatasi(`${yol}: tohum yok (bu betik indirmez)`);
  const bayt = readFileSync(yol);
  if (createHash("sha256").update(bayt).digest("hex") !== TOHUM.sha256) throw new UretimHatasi(`${yol}: tohumun sha256'sı sabitlenen değerle uyuşmuyor`);
  return bayt.buffer.slice(bayt.byteOffset, bayt.byteOffset + bayt.byteLength);
}

async function uret(dizin) {
  const satirlar = await parquetReadObjects({ file: tohumOku(dizin), columns: ["mevzuat_id", "mevzuat_adi", "metin"], compressors });
  const gecis = new Map();
  const say = (metin) => {
    const kucuk = String(metin ?? "").normalize("NFC").replace(/İ/gu, "i").replace(/I/gu, "ı").toLowerCase();
    for (const [sozcuk] of kucuk.matchAll(/[a-zçğıöşüâîû]+/gu)) {
      if (sozcuk.length < EN_KISA || !/[âîû]/u.test(sozcuk)) continue;
      const duz = sozcuk.replace(/[âîû]/gu, (h) => SAPKASIZ[h]);
      gecis.set(duz, (gecis.get(duz) ?? 0) + 1);
    }
  };
  for (const s of satirlar) say(s.metin);
  for (const ad of new Map(satirlar.map((s) => [s.mevzuat_id, s.mevzuat_adi])).values()) say(ad); // ad her maddede yinelenir
  const { depo, commit, dosya, sha256 } = TOHUM;
  const sozcukler = [...gecis].filter(([, n]) => n >= EN_AZ).map(([s]) => s).sort();
  return JSON.stringify({ kaynak: { depo, commit, dosya, sha256, lisans: "CC0-1.0" }, sozcukler }, null, 2) + "\n";
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--onbellek" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --onbellek <dizin>, --cikti <dosya>)`);
  }
  return sonuc;
}

async function main(argumanlar) {
  const { kontrol, onbellek, cikti } = secenekler(argumanlar);
  const yeni = await uret(onbellek);
  if (kontrol) {
    const guncel = existsSync(cikti) && readFileSync(cikti, "utf-8").replace(/\r\n/gu, "\n") === yeni;
    if (guncel) console.log(`${cikti}: güncel`);
    else console.error(`${cikti}: güncel değil. \`npm run sapka-sozlugu\` çalıştırıp sonucu commit edin.`);
    return guncel ? 0 : 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  writeFileSync(cikti, yeni, "utf-8");
  console.log(`${cikti}: yazıldı`);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof UretimHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
