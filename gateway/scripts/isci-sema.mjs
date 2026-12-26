// İşçi istek gövdesi doğrulayıcıları (Python `adapters-tr/hukuk_tr/sema.py` karşılığı): `contract/schemas/isci.schema.json` →
// `islemler.<kaynak>.<islem>` gövde şemaları Ajv ile DERLENİR ve ES modülü olarak `src/uretilen/isci-dogrulayici.mjs`'e yazılır.
//
//   npm run isci-sema                 contract/schemas/*.schema.json → src/uretilen/isci-dogrulayici.mjs (+ .d.mts) (yazar)
//   npm run isci-sema -- --kontrol    dosyalar şemalardan üretilenle aynı değilse 1 ile çıkar (CI)
//   --sema <dizin>                    contract/schemas yerine başka dizin (testler için)
//   --cikti <dosya.mjs>               çıktı yolu (testler için); tip bildirimi aynı adın `.d.mts` karşılığına yazılır
//
// Neden derleme zamanında? Workers çalışma zamanı `eval` ve `new Function` yasaklar; Ajv'nin olağan `ajv.compile()` yolu ikisini de kullanır.
// Ajv "standalone" kipi doğrulayıcı kaynağını önceden üretir; çalışma zamanında yalnız düz işlevler ve `new RegExp(...)` vardır.
// Üretilen dosya `ajv`'ye bile bağlı değildir (Ajv çalışma zamanı yardımcıları gerekirse `ajv/dist/runtime/*` içe aktarılır; bkz. `calismaZamaniBagimliliklari`).
//
// Python ile aynı anlam (sema.py modül notu): `pattern` ECMA-262 anlamıyla uygulanır. Burada ayrıca bir çeviri GEREKMEZ: Ajv desenleri JS
// `RegExp`'idir (`$` yalnız girdi sonunda, `\s` ECMA boşluk kümesi). `unicodeRegExp: true` (Ajv 8'in "unicode" desen kipi; `u` bayrağı) açıkça yazılır:
// Python `re` Unicode dizgilerde de kod noktası düzeyinde çalışır, `u` bayrağı JS'te aynısını verir. Dize uzunlukları (`minLength`/`maxLength`) Ajv'de
// varsayılan olarak kod noktası sayar (`unicode: false` UTF-16 birimi sayar; verilmez), Python `len` ile aynıdır.
//
// `format: "date"`: Python `jsonschema` biçim denetleyicisi takvimdeki gerçek tarihi arar (`date.fromisoformat`; 2026-02-30 geçersiz). Aynı denetim
// çıktının içine yazılmış küçük bir işlevle yapılır (`TARIH_BICIMI`); `ajv-formats` çalışma zamanına girmez (CJS `require` ES modülünde çalışmaz).
// Şemalarda yalnız `date` biçimi kullanılır; başka bir biçim eklenirse üretim HATA verir (sessizce yok sayılmaz).
//
// Çıktı belirlidir: dışa aktarım adları `<kaynak>__<islem>` (sıralı), LF satır sonu, sonda tek yeni satır. `--kontrol` satır sonlarını normalleştirerek
// karşılaştırır (Windows'ta autocrlf dosyayı CRLF bırakabilir).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Ajv2020, { _ } from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_SEMA = resolve(GATEWAY, "..", "contract", "schemas");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "isci-dogrulayici.mjs");
const ISCI_SEMASI = "isci.schema.json";

class UretimHatasi extends Error {}

/** Üretilen dosyanın başında tanımlı ve `code.formats` ile bağlanan biçim tablosu. */
const BICIM_ADI = "__bicimler";
const TARIH_BICIMI = `const ${BICIM_ADI} = {
  date: {
    type: "string",
    validate(s) {
      const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
      if (e === null) return false;
      const y = Number(e[1]), m = Number(e[2]), d = Number(e[3]);
      if (m < 1 || m > 12 || d < 1) return false;
      const artik = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
      return d <= (m === 2 ? (artik ? 29 : 28) : m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);
    },
  },
};`;
const DESTEKLENEN_BICIMLER = new Set(["date"]);

const lf = (metin) => metin.replace(/\r\n/g, "\n");

function jsonOku(yol) {
  try {
    return JSON.parse(readFileSync(yol, "utf-8").replace(/^\uFEFF/, ""));
  } catch (hata) {
    throw new UretimHatasi(`${yol}: JSON okunamadı: ${hata.message}`);
  }
}

/** Şemada kullanılan her `format` değerini toplar (desteklenmeyen biçim sessizce geçmesin). */
function bicimleriTopla(deger, bulunan = new Set()) {
  if (Array.isArray(deger)) deger.forEach((d) => bicimleriTopla(d, bulunan));
  else if (deger !== null && typeof deger === "object") {
    for (const [anahtar, alt] of Object.entries(deger)) {
      if (anahtar === "format" && typeof alt === "string") bulunan.add(alt);
      else bicimleriTopla(alt, bulunan);
    }
  }
  return bulunan;
}

/** `{ ad: referans }`: `islemler.<kaynak>.<islem>` başına bir dışa aktarım. */
function dagitimTablosu(isci) {
  const islemler = isci.islemler;
  if (islemler === null || typeof islemler !== "object") throw new UretimHatasi(`${ISCI_SEMASI}: 'islemler' nesnesi yok`);
  const tablo = {};
  for (const kaynak of Object.keys(islemler).sort()) {
    for (const islem of Object.keys(islemler[kaynak]).sort()) {
      for (const ad of [kaynak, islem]) {
        if (!/^[a-z][a-z0-9_]*$/.test(ad)) throw new UretimHatasi(`islemler.${kaynak}.${islem}: ad [a-z][a-z0-9_]* olmalı`);
      }
      const dis = `${kaynak}__${islem}`;
      if (Object.hasOwn(tablo, dis)) throw new UretimHatasi(`${dis}: dışa aktarım adı çakışıyor`);
      tablo[dis] = `${isci.$id}#/islemler/${kaynak}/${islem}`;
    }
  }
  if (Object.keys(tablo).length === 0) throw new UretimHatasi(`${ISCI_SEMASI}: hiç işlem gövde şeması yok`);
  return tablo;
}

/** Üretilen kod `ajv/dist/runtime/*` dışında bir şeye `require` ederse üretim durur (ES modülünde `require` yoktur). */
function calismaZamaniBagimliliklari(kod) {
  const bulunan = [...kod.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((e) => e[1]);
  if (bulunan.length > 0) throw new UretimHatasi(`üretilen kod CJS 'require' içeriyor (ES modülünde çalışmaz): ${[...new Set(bulunan)].join(", ")}`);
}

/** `semaDizini` altındaki şemalardan { mjs, dts } metinlerini üretir. */
function uret(semaDizini) {
  if (!existsSync(semaDizini)) throw new UretimHatasi(`${semaDizini}: şema dizini yok`);
  const dosyalar = readdirSync(semaDizini)
    .filter((ad) => ad.endsWith(".schema.json"))
    .sort();
  if (!dosyalar.includes(ISCI_SEMASI)) throw new UretimHatasi(`${join(semaDizini, ISCI_SEMASI)}: yok`);
  const semalar = dosyalar.map((ad) => jsonOku(join(semaDizini, ad)));
  const isci = semalar[dosyalar.indexOf(ISCI_SEMASI)];

  const kullanilan = bicimleriTopla(semalar);
  for (const bicim of kullanilan) {
    if (!DESTEKLENEN_BICIMLER.has(bicim)) throw new UretimHatasi(`desteklenmeyen 'format': ${JSON.stringify(bicim)} (yalnız ${[...DESTEKLENEN_BICIMLER].join(", ")})`);
  }

  // `strict: false`: Python `jsonschema` bilinmeyen anahtar sözcükleri (`islemler` kaydı) yok sayar ve tip uygulanabilirliğini katı aramaz.
  // `strictNumbers: true` AÇIKÇA verilir (`strict: false` onu da kapatırdı): `NaN` ve `±Infinity` `number`/`integer` sayılmaz; Python gövdede bunları
  // JSON ayrıştırmada (`parse_constant`) reddeder.
  // `validateFormats` (varsayılan true): `date` denetlenir. `allErrors` kapalı: ilk hata yeter, hata ayrıntısı hiçbir yere yazılmaz.
  const ajv = new Ajv2020({
    strict: false,
    strictNumbers: true,
    allErrors: false,
    unicodeRegExp: true,
    formats: { date: { type: "string", validate: () => true } }, // yalnız "biliniyor" bildirimi; gerçek denetim üretilen kodda (code.formats)
    code: { source: true, esm: true, lines: true, formats: _`__bicimler` }, // `__bicimler` = `BICIM_ADI` (şablon etiketi yorumlanmış dizgiyi tırnaklar)
  });
  for (const sema of semalar) ajv.addSchema(sema);

  const tablo = dagitimTablosu(isci);
  let kod = lf(standaloneCode(ajv, tablo));
  calismaZamaniBagimliliklari(kod);
  const kullanDirektifi = '"use strict";';
  if (!kod.startsWith(kullanDirektifi)) throw new UretimHatasi("beklenmeyen Ajv çıktısı: 'use strict' ile başlamıyor");
  kod = kod.slice(kullanDirektifi.length).replace(/^\n/, "");

  const baslik = [
    "// ÜRETİLDİ — elle düzenlemeyin. Üretici: gateway/scripts/isci-sema.mjs (`npm run isci-sema`); kaynak: contract/schemas/*.schema.json.",
    "// İşçi istek gövdesi doğrulayıcıları (Ajv standalone: Workers dinamik kod üretimine izin vermez). Her dışa aktarım `islemler.<kaynak>.<islem>` içindir:",
    "// `<kaynak>__<islem>(govde): boolean`. Şema değişirse yeniden üretilip commit edilmelidir (test: sema.test.ts `uretilen_dogrulayici_guncel`).",
  ].join("\n");
  const mjs = `${baslik}\n${kullanDirektifi}\n${TARIH_BICIMI}\n${kod}`.replace(/\n*$/, "\n");

  const adlar = Object.keys(tablo);
  const dts = [
    baslik,
    "/** Üretilmiş doğrulayıcı: `true` ise gövde şemaya uyar (hata ayrıntısı alınmaz). */",
    "export type Dogrulayici = (govde: unknown) => boolean;",
    ...adlar.map((ad) => `export const ${ad}: Dogrulayici;`),
    "",
  ].join("\n");
  return { mjs, dts };
}

function ilkFark(a, b) {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, sema: VARSAYILAN_SEMA, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--sema" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --sema <dizin>, --cikti <dosya.mjs>)`);
  }
  if (!sonuc.cikti.endsWith(".mjs")) throw new UretimHatasi(`${sonuc.cikti}: çıktı bir .mjs dosyası olmalı`);
  return sonuc;
}

function main(argumanlar) {
  const { kontrol, sema, cikti } = secenekler(argumanlar);
  const yeni = uret(sema);
  const dtsYolu = cikti.replace(/\.mjs$/, ".d.mts");
  const cifter = [
    [cikti, yeni.mjs],
    [dtsYolu, yeni.dts],
  ];
  if (kontrol) {
    let tamam = true;
    for (const [yol, icerik] of cifter) {
      const eski = existsSync(yol) ? lf(readFileSync(yol, "utf-8").replace(/^\uFEFF/, "")) : null;
      if (eski === icerik) {
        console.log(`${yol}: güncel`);
        continue;
      }
      tamam = false;
      const ayrinti = eski === null ? "dosya yok" : `ilk fark ${ilkFark(eski, icerik)}. satırda`;
      console.error(`${yol}: güncel değil (${ayrinti}). \`npm run isci-sema\` çalıştırıp sonucu commit edin.`);
    }
    return tamam ? 0 : 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  for (const [yol, icerik] of cifter) {
    writeFileSync(yol, icerik, "utf-8");
    console.log(`${yol}: yazıldı`);
  }
  return 0;
}

// Yalnız doğrudan çalıştırılınca (içe aktarılınca değil).
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (hata) {
    if (!(hata instanceof UretimHatasi)) throw hata;
    console.error(hata.message);
    process.exitCode = 1;
  }
}

export { uret };
