// Kaynak manifestlerini kapı için tek JSON dosyasına çevirir (spec §5.9).
//
//   npm run manifest                  sources/*.yaml → src/uretilen/manifestler.json (yazar)
//   npm run manifest -- --kontrol     dosya yaml'lardan üretilenle aynı değilse 1 ile çıkar (CI)
//   --kaynak <dizin>                  sources/ yerine başka dizin (testler için)
//   --cikti <dosya>                   çıktı yolu (testler için)
//
// Çıktı: { kaynaklar: { <kimlik>: <manifest> }, kapali: [ ... ] }. Belirlidir: nesne anahtarları sıralı,
// dizilerin sırası yaml'daki gibi, iki boşluk girinti, LF satır sonu ve sonda tek yeni satır. `--kontrol`
// satır sonlarını normalleştirerek karşılaştırır (Windows'ta autocrlf dosyayı CRLF bırakabilir).
//
// Bu betik yaml'ı okuyup dönüştürür; şema ve politika doğrulaması Python tarafındadır:
//   uv run --project adapters-tr python sources/validate.py
// (CI önce onu çalıştırır.) Tek istisna `hiz.jeton`dur (`jetonDenetle`): yanlış bir işlem adı kovayı sessizce etkisiz bırakır, bu yüzden
// üretim de onu reddeder. Manifest varsayılanları yaml'da açık yazılıdır; burada varsayılan uygulanmaz.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_KAYNAK = resolve(GATEWAY, "..", "sources");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "manifestler.json");
const KAPALI_DOSYASI = "kapali.yaml";

class UretimHatasi extends Error {}

/** Nesne anahtarlarını özyinelemeli sıralar (kod noktası sırası; yerel ayardan bağımsız). Diziler yerinde kalır. */
function sirala(deger) {
  if (Array.isArray(deger)) return deger.map(sirala);
  if (deger !== null && typeof deger === "object") {
    return Object.fromEntries(
      Object.keys(deger)
        .sort()
        .map((anahtar) => [anahtar, sirala(deger[anahtar])]),
    );
  }
  return deger;
}

function yamlOku(yol) {
  const metin = readFileSync(yol, "utf-8").replace(/^\uFEFF/, "");
  try {
    return parse(metin); // tekrarlı anahtar ve sözdizimi hatası fırlatır
  } catch (hata) {
    throw new UretimHatasi(`${yol}: YAML okunamadı: ${hata.message}`);
  }
}

/** `hiz.jeton` (isteğe bağlı): biçimi ve `islemler` üyeliği. Şemadaki `Jeton` tanımıyla ve Python'daki `jeton_islem` kuralıyla aynı ölçüt. */
function jetonDenetle(yol, manifest) {
  const jeton = manifest.hiz?.jeton;
  if (jeton === undefined || jeton === null) return;
  const denetle = (kosul, metin) => {
    if (!kosul) throw new UretimHatasi(`${yol}: hiz.jeton: ${metin}`);
  };
  denetle(typeof jeton === "object" && !Array.isArray(jeton), "nesne olmalı");
  const { islemler, kapasite, dolum_sn: dolumSn, ...fazla } = jeton;
  denetle(Object.keys(fazla).length === 0, `bilinmeyen alan: ${Object.keys(fazla).join(", ")}`);
  denetle(Array.isArray(islemler) && islemler.length > 0 && new Set(islemler).size === islemler.length, "islemler boş olmayan, yinelenmeyen bir liste olmalı");
  denetle(Number.isInteger(kapasite) && kapasite >= 1, "kapasite 1 ya da daha büyük bir tamsayı olmalı");
  denetle(Number.isFinite(dolumSn) && dolumSn > 0, "dolum_sn sıfırdan büyük bir sayı olmalı");
  const bilinen = Array.isArray(manifest.islemler) ? manifest.islemler : [];
  const disari = islemler.filter((i) => !bilinen.includes(i));
  denetle(disari.length === 0, `islemler listesinde olmayan işlem: ${disari.join(", ")}`);
}

/** `kaynakDizini` altındaki yaml dosyalarından çıktı metnini üretir. */
function uret(kaynakDizini) {
  if (!existsSync(kaynakDizini)) throw new UretimHatasi(`${kaynakDizini}: kaynak dizini yok`);
  const dosyalar = readdirSync(kaynakDizini)
    .filter((ad) => ad.endsWith(".yaml") && ad !== KAPALI_DOSYASI)
    .sort();
  if (dosyalar.length === 0) throw new UretimHatasi(`${kaynakDizini}: hiç manifest (*.yaml) bulunamadı`);

  const kaynaklar = {};
  for (const ad of dosyalar) {
    const yol = join(kaynakDizini, ad);
    const manifest = yamlOku(yol);
    if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
      throw new UretimHatasi(`${yol}: kök bir nesne olmalı`);
    }
    if (manifest.kimlik !== basename(ad, ".yaml")) {
      throw new UretimHatasi(`${yol}: dosya adı kimlikle (${JSON.stringify(manifest.kimlik)}) aynı olmalı`);
    }
    jetonDenetle(yol, manifest);
    kaynaklar[manifest.kimlik] = manifest;
  }

  const kapaliYolu = join(kaynakDizini, KAPALI_DOSYASI);
  if (!existsSync(kapaliYolu)) throw new UretimHatasi(`${kapaliYolu}: ${KAPALI_DOSYASI} yok`);
  const kapaliDosyasi = yamlOku(kapaliYolu);
  if (kapaliDosyasi === null || typeof kapaliDosyasi !== "object" || !Array.isArray(kapaliDosyasi.kapali)) {
    throw new UretimHatasi(`${kapaliYolu}: kök nesnede 'kapali' listesi olmalı`);
  }

  return JSON.stringify(sirala({ kaynaklar, kapali: kapaliDosyasi.kapali }), null, 2) + "\n";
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
  const sonuc = { kontrol: false, kaynak: VARSAYILAN_KAYNAK, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--kaynak" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --kaynak <dizin>, --cikti <dosya>)`);
  }
  return sonuc;
}

function main(argumanlar) {
  const { kontrol, kaynak, cikti } = secenekler(argumanlar);
  const yeni = uret(kaynak);
  if (kontrol) {
    const eski = existsSync(cikti) ? lf(readFileSync(cikti, "utf-8").replace(/^\uFEFF/, "")) : null;
    if (eski === yeni) {
      console.log(`${cikti}: güncel`);
      return 0;
    }
    const ayrinti = eski === null ? "dosya yok" : `ilk fark ${ilkFark(eski, yeni)}. satırda`;
    console.error(`${cikti}: güncel değil (${ayrinti}). \`npm run manifest\` çalıştırıp sonucu commit edin.`);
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
