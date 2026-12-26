// Uyum kural şemaları için TEK Ajv yapılandırması ve doğrulayıcı kurucusu (uyum katmanı spec §5.1, §5.2).
//
// `scripts/kurallar.mjs` (derleyici) ve `test/uyum/` testleri (eşdeğerlik, derleyici) AYNI doğrulayıcıları buradan alır; Ajv ayarları ve şema yükleme iki yerde
// ayrı ayrı yazılmaz. `contract/schemas/kural.schema.json`, `proje-profili.schema.json`, `siniflandirma.schema.json`, `kart-sozlugu.schema.json` ve `saklama.schema.json` bu modülle derlenir.
//
// `verbose: true` yalnız hata ayrıntısı (hata nesnesinde `data` ve `parentSchema`) içindir; kabul/ret sonucunu etkilemez.
// Bu modül YALNIZ Node'da (derleme ve test) çalışır; Worker çalışma zamanında Ajv kullanılmaz (Workers `eval`/`new Function` yasaklar, doğrulama zod ile yapılır).

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

export const DEPO_KOKU = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SEMA_DIZINI = join(DEPO_KOKU, "contract", "schemas");

/** Bütün uyum şemaları bu seçeneklerle derlenir. */
export const AJV_SECENEKLERI = Object.freeze({ strict: true, allErrors: true, allowUnionTypes: true, unicodeRegExp: true, verbose: true });

/** Tetik dilinin sekiz dalı (`kural.schema.json` `$defs` adları; `HerZamanTetigi` şema turunda eklendi). */
export const TETIK_DALLARI = Object.freeze(["TumTetigi", "HerhangiTetigi", "DegilTetigi", "EsitlikTetigi", "IcindeTetigi", "BuyukEsitTetigi", "KucukTetigi", "HerZamanTetigi"]);

/** `kurallar/` altında kural değil sözlük taşıyan dizinler: derleyici içlerini ayrıca denetler, `kural-dogrula` atlar. */
export const SOZLUK_DIZINLERI = Object.freeze(["siniflandirma", "kart", "saklama"]);

/** Saklama süresinin birimleri; `src/tipler.ts` `SAKLAMA_BIRIMLERI` ile aynıdır (eşitliği `kurallar-derleyici.test.ts` sınar). */
export const SAKLAMA_BIRIMLERI = Object.freeze(["yil", "ay", "gun"]);

export function ajvKur() {
  return new Ajv2020({ ...AJV_SECENEKLERI });
}

export function semaOku(ad, semaDizini = SEMA_DIZINI) {
  const yol = join(semaDizini, ad);
  try {
    return JSON.parse(readFileSync(yol, "utf-8").replace(/^\uFEFF/, ""));
  } catch (hata) {
    throw new Error(`${yol}: şema okunamadı: ${hata.message}`);
  }
}

/**
 * `proje-profili.schema.json` ve `kural.schema.json` birlikte kaydedilir (kural şeması profil değer kümelerini `$ref` ile kullanır) ve
 * kök ile alt tanımlar için doğrulayıcılar döndürülür. `dalAdlari`: tetik dallarının şema nesnesi → dal adı (hata süzmek için).
 */
export function kuralDogrulayicilari(semaDizini = SEMA_DIZINI) {
  const ajv = ajvKur();
  const profilSemasi = semaOku("proje-profili.schema.json", semaDizini);
  const kuralSemasi = semaOku("kural.schema.json", semaDizini);
  ajv.addSchema(profilSemasi);
  const kural = ajv.compile(kuralSemasi);
  const profil = ajv.getSchema(profilSemasi.$id);
  const tanim = (ad) => {
    const dogrulayici = ajv.getSchema(`${kuralSemasi.$id}#/$defs/${ad}`);
    if (dogrulayici === undefined) throw new Error(`kural.schema.json: $defs/${ad} yok`);
    return dogrulayici;
  };
  const dalAdlari = new Map();
  for (const ad of TETIK_DALLARI) dalAdlari.set(kural.schema.$defs[ad], ad);
  for (const dal of kural.schema.$defs.IcindeTetigi.anyOf) dalAdlari.set(dal, "IcindeTetigi");
  return {
    ajv,
    profilSemasi,
    kuralSemasi,
    profil,
    kural,
    tetik: tanim("Tetik"),
    dayanak: tanim("Dayanak"),
    parametre: tanim("Parametre"),
    dalAdlari,
    tetikSemasi: kural.schema.$defs.Tetik,
  };
}

/** `siniflandirma.schema.json` doğrulayıcısı (kural şemasına bağlı değildir). */
export function siniflandirmaDogrulayicisi(semaDizini = SEMA_DIZINI) {
  return ajvKur().compile(semaOku("siniflandirma.schema.json", semaDizini));
}

/** `kart-sozlugu.schema.json` doğrulayıcısı. Tetik, iş ve profil alanı tanımlarını `$ref` ile alır: `ajv`, `kuralDogrulayicilari()`nın döndürdüğüdür. */
export function kartSozluguDogrulayicisi(ajv, semaDizini = SEMA_DIZINI) {
  return ajv.compile(semaOku("kart-sozlugu.schema.json", semaDizini));
}

/** `saklama.schema.json` doğrulayıcısı. Metin, kimlik ve adres tanımlarını kural şemasından alır: `ajv`, `kuralDogrulayicilari()`nın döndürdüğüdür. */
export function saklamaDogrulayicisi(ajv, semaDizini = SEMA_DIZINI) {
  return ajv.compile(semaOku("saklama.schema.json", semaDizini));
}
