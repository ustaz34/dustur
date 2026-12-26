// Ham belge deposu (Task 13): R2'de içerik adresli arşiv.
//
// Anahtar: `ham/<kaynak>/<kimlik>/<ham_sha256>`. `kaynak` ve `kimlik` parça başına `encodeURIComponent` ile yol güvenli yapılır
// (`/` → `%2F`, `:` → `%3A`): ek yol parçası ya da `..` ile üst dizine çıkma olmaz. Boş, `.` ve `..` parçaları reddedilir.
// Anahtar içerik adreslidir (sha256 anahtarın parçası): aynı anahtar varsa içerik aynıdır, yeniden yazılmaz.
//
// `hamYaz` şu VERİ sorunlarında asla fırlatmaz, `null` döner ve depoya hiç dokunmaz:
//   - `ham_b64` yok/boş ya da şema üst sınırından uzun (2 MiB'ın base64'ü);
//   - `ham_b64` katı base64 değil (standart alfabe, dolgulu, boşluksuz, uzunluk 4'ün katı);
//   - `ham_sha256` 64 küçük harfli onaltılı hane değil ya da çözülen baytların sha256'sıyla uyuşmuyor;
//   - `kaynak`/`kimlik` dize değil, boş, `.`/`..`, kodlanamıyor (yalnız vekil) ya da anahtar R2'nin 1024 bayt sınırını aşıyor.
// Depo (altyapı) hataları (`head`/`put` reddi) YAYILIR: bunlar veri sorunu değildir; çağıran (Task 14) arka planda yakalar.
//
// R2 KOTASI (son inceleme R1 M-3). Spec §8.1: paket + ham depolama ≤ `R2_BAYT_TAVANI` (12 GiB). `ortam.ARSIV_SICAK` verilmişse (kapıda daima; yalnız arşivsiz test/kurulum ortamında yoktur) GERÇEKTEN yazılan
// bayt `r2_bayt` stok sayacına girer (`arsiv/r2-kotasi.ts`): yazmadan ÖNCE ayrılır, `put` düşerse (nesne yazılmadıysa) iade edilir, nesne zaten varsa (içerik adresli tekrar yazma; eşzamanlı iki yazıcı dahil:
// yazım koşulludur) sayılmaz. Sayaç doluysa HİÇBİR ŞEY yazılmaz ve `null` döner (sabit olay satırı `ham_r2_kotasi_dolu`). `null`ın sonucu çağırana göredir: canlı okuma yolunda (`arsiv/kuyruk.ts` `hamYazVeKuyrukla`) kuyruğa ileti gitmez,
// belge arşive hiç girmez; gece takibi (`arsiv/takip.ts`) değişen mevzuatı ham kopyasız yine yazar ve `takip_ham_yazilmadi` uyarısı verir. Başarılı dönüş `yazildi` bu ÇAĞRININ yazıp yazmadığını söyler.

import { r2KotasiylaYaz } from "./arsiv/r2-kotasi";
import type { Env } from "./env";
import { sha256Hex } from "./ozet";
import { HAM_B64_AZAMI_KARAKTER, type Belge } from "./tipler";

/** R2 anahtar üst sınırı (bayt). */
export const HAM_ANAHTAR_AZAMI_BAYT = 1024;

// Tek karakter sınıfı + dolgu: iki uçlu grup yinelemesinden kaçınılır (2 MiB'lık dizgide geri izleme yığınını zorlamaz). Uzunluk 4'ün katıdır.
const KATI_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const SHA256_KALIBI = /^[0-9a-f]{64}$/;
const ICERIK_TURU_AZAMI = 255;

function katiBase64Coz(b64: string): Uint8Array | null {
  if (b64.length % 4 !== 0 || !KATI_BASE64.test(b64)) return null;
  let ikili: string;
  try {
    ikili = atob(b64);
  } catch {
    return null;
  }
  const bayt = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) bayt[i] = ikili.charCodeAt(i);
  return bayt;
}

/** Yol parçası: kodlanır; boş, `.` ve `..` ya da kodlanamayan (yalnız vekil içeren) girdi `null`. */
function yolParcasi(deger: unknown): string | null {
  if (typeof deger !== "string" || deger === "") return null;
  let kodlu: string;
  try {
    kodlu = encodeURIComponent(deger);
  } catch {
    return null; // URIError: yalnız vekil
  }
  return kodlu === "." || kodlu === ".." ? null : kodlu;
}

/** İçerik türü yalnız yazdırılabilir ASCII ve makul uzunluktaysa kaydedilir. */
function icerikTuru(mime: unknown): string | undefined {
  return typeof mime === "string" && mime !== "" && mime.length <= ICERIK_TURU_AZAMI && /^[\x20-\x7e]+$/.test(mime) ? mime : undefined;
}

/**
 * `ham/<kaynak>/<kimlik>/<ham_sha256>` anahtarı (dosya başı). Yazan (`hamYaz`) ve okuyan (arşiv kuyruk tüketicisi, `arsiv/kuyruk.ts`) AYNI işlevi kullanır: biçimin tek kaynağı burasıdır.
 * `null`: `ham_sha256` 64 küçük harfli onaltılı değil, `kaynak`/`kimlik` geçersiz (bkz. dosya başı) ya da anahtar R2'nin sınırını aşıyor.
 */
export function hamAnahtari(kaynak: string, kimlik: string, ham_sha256: string): string | null {
  if (typeof ham_sha256 !== "string" || !SHA256_KALIBI.test(ham_sha256)) return null;
  const kaynakParcasi = yolParcasi(kaynak);
  const kimlikParcasi = yolParcasi(kimlik);
  if (kaynakParcasi === null || kimlikParcasi === null) return null;
  const anahtar = `ham/${kaynakParcasi}/${kimlikParcasi}/${ham_sha256}`;
  return anahtar.length > HAM_ANAHTAR_AZAMI_BAYT ? null : anahtar; // kodlu anahtar yalnız ASCII: uzunluk = bayt
}

/** `hamYaz` ortamı: HAM kovası ve (varsa) kota sayaçlarının bulunduğu arşiv sıcak D1'i. */
export type HamOrtami = Pick<Env, "HAM"> & { ARSIV_SICAK?: D1Database };

/** `anahtar`: R2 anahtarı; `yazildi`: bu çağrı nesneyi YAZDI (false: zaten vardı); `bayt`: nesnenin (çözülmüş) bayt boyutu. */
export type HamYazimi = { anahtar: string; yazildi: boolean; bayt: number };

/** Sabit tek satır: yalnız olay adı ve bayt sayısı (metin, kimlik, hata iletisi yazılmaz). */
function sabitGunluk(yazici: "log" | "error", olay: string, bayt: number): void {
  try {
    console[yazici](JSON.stringify({ olay, bayt }));
  } catch {
    // yoksay
  }
}

/**
 * `b.ham_b64`'ü doğrulayıp R2'ye yazar; anahtarı, bu çağrının gerçekten yazıp yazmadığını ve bayt boyutunu döner. Aynı anahtar zaten varsa yazmaz (yalnız `head`; `yazildi: false`).
 * Veri sorunlarında ve R2 kotası (`r2_bayt`) doluyken `null` (bkz. dosya başı). `put` SHA-256 sağlaması ister: R2 gövdeyi `ham_sha256` ile ayrıca doğrular; yazım koşulludur (`etagDoesNotMatch: "*"`: nesne yoksa).
 */
export async function hamYaz(ortam: HamOrtami, kaynak: string, kimlik: string, b: Belge): Promise<HamYazimi | null> {
  const b64 = b?.ham_b64;
  if (typeof b64 !== "string" || b64 === "" || b64.length > HAM_B64_AZAMI_KARAKTER) return null;
  const sha = b.ham_sha256;
  const anahtar = hamAnahtari(kaynak, kimlik, sha);
  if (anahtar === null) return null;

  const icerik = katiBase64Coz(b64);
  if (icerik === null || (await sha256Hex(icerik)) !== sha) return null;
  const bayt = icerik.byteLength;

  if ((await ortam.HAM.head(anahtar)) !== null) return { anahtar, yazildi: false, bayt };
  const contentType = icerikTuru(b.mime);
  const secenek: R2PutOptions = { sha256: sha, onlyIf: { etagDoesNotMatch: "*" }, ...(contentType === undefined ? {} : { httpMetadata: { contentType } }) };
  const yaz = async (): Promise<boolean> => (await ortam.HAM.put(anahtar, icerik, secenek)) !== null; // `null`: koşul reddetti (nesne eşzamanlı yazıldı)
  if (ortam.ARSIV_SICAK === undefined) return { anahtar, yazildi: await yaz(), bayt };

  const sonuc = await r2KotasiylaYaz({
    db: ortam.ARSIV_SICAK,
    simdi: new Date(), // `r2_bayt` stok kalemi: saat yalnız doğrulanır
    bayt,
    yaz,
    nesneVar: async () => (await ortam.HAM.head(anahtar)) !== null,
    iadeHatasi: () => sabitGunluk("error", "ham_r2_iade_hatasi", bayt),
  });
  if (sonuc === "kota_dolu") {
    sabitGunluk("log", "ham_r2_kotasi_dolu", bayt);
    return null;
  }
  return { anahtar, yazildi: sonuc === "yazildi", bayt };
}
