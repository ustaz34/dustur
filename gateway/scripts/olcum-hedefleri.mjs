// Aşama 0 ölçüm hedeflerini Worker'ın izin listesine çevirir (Task 3).
//
//   npm run olcum-hedefleri                 tools/olcum/hedefler.yaml → src/uretilen/olcum-hedefleri.json (yazar)
//   npm run olcum-hedefleri -- --kontrol    dosya yaml'dan üretilenle aynı değilse 1 ile çıkar (CI)
//   --girdi <dosya>                         hedefler.yaml yerine başka dosya (testler için)
//   --cikti <dosya>                         çıktı yolu (testler için)
//
// Çıktı: { hedefler: { <kimlik>: { kimlik, kova, method, url, govde?, basliklar? } } }. Belirlidir: hedefler yaml
// sırasında, alanlar sabit sırada, `govde` içi yaml sırasında (probe ile Worker aynı baytları göndersin diye),
// iki boşluk girinti, LF satır sonu ve sonda tek yeni satır. `--kontrol` satır sonlarını normalleştirerek
// karşılaştırır (Windows'ta autocrlf dosyayı CRLF bırakabilir).
//
// Doğrulama probe.py'deki yükleyiciyle aynı kuralları uygular (https, host'ta yer tutucu yok, GET'te gövde yok,
// çerez/Origin/Authorization/Host/User-Agent başlığı yok, bilinmeyen alan yok, kimlik tekrarı yok): Worker'ın
// izin listesine uygunsuz bir hedef giremez. Worker bu dosyayı `src/olcum.ts` içinde içe aktarır.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_GIRDI = resolve(GATEWAY, "..", "tools", "olcum", "hedefler.yaml");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "olcum-hedefleri.json");

const ALANLAR = ["kimlik", "kova", "method", "url", "govde", "basliklar", "yol"];
const AD = /^[a-z][a-z0-9_]*$/;
const YASAK_BASLIKLAR = new Set(["cookie", "set-cookie", "origin", "authorization", "proxy-authorization", "host", "user-agent"]);

class UretimHatasi extends Error {}

const nesneMi = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function hedefDogrula(ham, sira) {
  let ne = `hedefler[${sira}]`;
  if (!nesneMi(ham)) throw new UretimHatasi(`${ne}: bir nesne olmalı`);
  const fazla = Object.keys(ham).filter((a) => !ALANLAR.includes(a));
  if (fazla.length > 0) throw new UretimHatasi(`${ne}: bilinmeyen alan(lar): ${fazla.join(", ")}`);
  for (const alan of ["kimlik", "kova", "method", "url"]) {
    if (typeof ham[alan] !== "string" || ham[alan] === "") throw new UretimHatasi(`${ne}: '${alan}' dolu bir dizgi olmalı`);
  }
  if (!AD.test(ham.kimlik)) throw new UretimHatasi(`${ne}: kimlik küçük harf, rakam ve _ içermeli: ${JSON.stringify(ham.kimlik)}`);
  ne = `hedef ${ham.kimlik}`;
  if (!AD.test(ham.kova)) throw new UretimHatasi(`${ne}: kova küçük harf, rakam ve _ içermeli`);
  if (ham.method !== "GET" && ham.method !== "POST") throw new UretimHatasi(`${ne}: method GET ya da POST olmalı`);

  let adres;
  try {
    adres = new URL(ham.url);
  } catch {
    throw new UretimHatasi(`${ne}: url geçersiz`);
  }
  const netloc = ham.url.split("/")[2] ?? "";
  if (adres.protocol !== "https:" || adres.hostname === "") throw new UretimHatasi(`${ne}: url https ile başlayan ve host içeren bir adres olmalı`);
  if (netloc.includes("@") || netloc.includes("{{")) throw new UretimHatasi(`${ne}: url host'unda kullanıcı bilgisi ya da yer tutucu olamaz`);
  if (adres.hash !== "") throw new UretimHatasi(`${ne}: url parça (#) içeremez`);

  if (ham.govde !== undefined && ham.govde !== null) {
    if (ham.method !== "POST") throw new UretimHatasi(`${ne}: GET hedefinde govde olamaz`);
    if (typeof ham.govde !== "object") throw new UretimHatasi(`${ne}: govde nesne ya da liste olmalı`);
  }
  if (ham.basliklar !== undefined && ham.basliklar !== null) {
    if (!nesneMi(ham.basliklar) || !Object.values(ham.basliklar).every((v) => typeof v === "string")) {
      throw new UretimHatasi(`${ne}: basliklar ad→değer (dizgi) eşlemesi olmalı`);
    }
    for (const ad of Object.keys(ham.basliklar)) {
      if (YASAK_BASLIKLAR.has(ad.toLowerCase())) {
        throw new UretimHatasi(`${ne}: yasak başlık: ${ad.toLowerCase()} (çerez ve Origin gönderilmez, UA Worker'dan gelir)`);
      }
    }
  }

  // Köprü yalnız GET iletir; köprülü hedefi probe.py hiç çalıştırmasın diye yalnız `kurul_` kimliğinde.
  if (ham.yol !== undefined && (ham.yol !== "kopru" || ham.method !== "GET" || !ham.kimlik.startsWith("kurul_"))) {
    throw new UretimHatasi(`${ne}: yol yalnız 'kopru' olabilir; GET ve kurul_ önekli hedefte`);
  }

  const hedef = {};
  for (const alan of ALANLAR) if (ham[alan] !== undefined && ham[alan] !== null) hedef[alan] = ham[alan];
  return hedef;
}

/** `girdi` yaml dosyasından çıktı metnini üretir. */
function uret(girdi) {
  if (!existsSync(girdi)) throw new UretimHatasi(`${girdi}: hedef dosyası yok`);
  let veri;
  try {
    veri = parse(readFileSync(girdi, "utf-8").replace(/^\uFEFF/, "")); // tekrarlı anahtar ve sözdizimi hatası fırlatır
  } catch (hata) {
    throw new UretimHatasi(`${girdi}: YAML okunamadı: ${hata.message}`);
  }
  if (!nesneMi(veri) || !Array.isArray(veri.hedefler)) throw new UretimHatasi(`${girdi}: kök nesnede 'hedefler' listesi olmalı`);
  if (veri.hedefler.length === 0) throw new UretimHatasi(`${girdi}: hedef listesi boş`);

  const hedefler = {};
  veri.hedefler.forEach((ham, sira) => {
    const hedef = hedefDogrula(ham, sira);
    if (Object.hasOwn(hedefler, hedef.kimlik)) throw new UretimHatasi(`hedef kimliği tekrar ediyor: ${hedef.kimlik}`);
    hedefler[hedef.kimlik] = hedef;
  });
  return JSON.stringify({ hedefler }, null, 2) + "\n";
}

const lf = (metin) => metin.replace(/\r\n/g, "\n");

function ilkFark(a, b) {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, girdi: VARSAYILAN_GIRDI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--girdi" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --girdi <dosya>, --cikti <dosya>)`);
  }
  return sonuc;
}

function main(argumanlar) {
  const { kontrol, girdi, cikti } = secenekler(argumanlar);
  const yeni = uret(girdi);
  if (kontrol) {
    const eski = existsSync(cikti) ? lf(readFileSync(cikti, "utf-8").replace(/^\uFEFF/, "")) : null;
    if (eski === yeni) {
      console.log(`${cikti}: güncel`);
      return 0;
    }
    const ayrinti = eski === null ? "dosya yok" : `ilk fark ${ilkFark(eski, yeni)}. satırda`;
    console.error(`${cikti}: güncel değil (${ayrinti}). \`npm run olcum-hedefleri\` çalıştırıp sonucu commit edin.`);
    return 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  writeFileSync(cikti, yeni, "utf-8");
  console.log(`${cikti}: yazıldı`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof UretimHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
