// TLS köprüsü: güven deposu kurma (sistem kökleri + SABİTLENMİŞ ara sertifika).
//
// Sorun (docs/izinler/kvkk-2026-12-20.md §2): kvkk.gov.tr sunucusu yalnız yaprak sertifikayı gönderir, ara sertifikayı (GlobalSign GCC R46 OV TLS CA 2025)
// göndermez; tarayıcılar onu AIA adresinden indirir, Workers çalışma zamanı indirmez (526). Çözüm: eksik ara sertifikayı güven deposuna eklemek. Kök
// (GlobalSign Root R46) sistem deposunda zaten vardır; yalnız ara sertifika eklenir ve DOĞRULAMA her istekte açık kalır.
//
// Sabitleme iki katmanlıdır ve kapalı başarısızdır: (1) yalnız aşağıdaki SHA-256 parmak izlerinden birine sahip sertifika kabul edilir (dosya değiştirilse
// bile başka bir sertifika güven deposuna giremez); (2) kabul edilen her sertifika bir CA olmalıdır. Sertifikanın kaynağı ve doğrulama kaydı
// `../ca/KAYNAK.md` dosyasındadır. Ara sertifika 2029-06-23'te sona erer; yenilenirse AIA'dan yeniden alınır, KAYNAK.md ve aşağıdaki liste güncellenir.

import { X509Certificate } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Kabul edilen ara sertifikaların DER SHA-256 parmak izleri (küçük harf, iki noktasız) → ad. */
export const SABIT_SERTIFIKALAR = Object.freeze({
  d160e2de4e56cb10b66c1cb0adcb79cf93c78dcd9db30c2018220262c04063f9: "GlobalSign GCC R46 OV TLS CA 2025",
});

/** PEM metnindeki her `CERTIFICATE` bloğu (başlık ve bitiş satırlarıyla). */
export function pemBloklari(metin) {
  return metin.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
}

/**
 * Bir PEM dosyasındaki sertifikaları sabitleme listesine karşı denetler.
 *
 * @param {string} pemMetni
 * @param {Readonly<Record<string, string>>} [sabit]
 * @returns {string[]} kabul edilen PEM blokları
 * @throws {Error} bloksuzsa, bir blok listede değilse ya da CA değilse (kapalı başarısız)
 */
export function sabitSertifikalariDenetle(pemMetni, sabit = SABIT_SERTIFIKALAR) {
  const bloklar = pemBloklari(pemMetni);
  if (bloklar.length === 0) throw new Error("ara sertifika dosyasında sertifika yok");
  for (const blok of bloklar) {
    const sertifika = new X509Certificate(blok);
    const parmakIzi = sertifika.fingerprint256.replaceAll(":", "").toLowerCase();
    if (!Object.hasOwn(sabit, parmakIzi)) throw new Error(`sabitlenmemiş sertifika: ${parmakIzi}`);
    if (!sertifika.ca) throw new Error(`sabitlenmiş sertifika CA değil: ${parmakIzi}`);
  }
  return bloklar;
}

/**
 * Güven deposu: sistem kök paketi (Debian `ca-certificates`) + `araDizini` altındaki sabitlenmiş ara sertifikalar. `node:https`'in `ca` seçeneğine verilir
 * (verildiğinde Node'un yerleşik kökleri yerine geçer; bu yüzden sistem paketi açıkça eklenir). Sistem paketi okunamıyor ya da boşsa hata fırlatır.
 *
 * @param {{ sistemPaketi: string, araDizini: string, sabit?: Readonly<Record<string, string>> }} secenek
 * @returns {string[]}
 */
export function guvenDeposuKur({ sistemPaketi, araDizini, sabit = SABIT_SERTIFIKALAR }) {
  const sistem = pemBloklari(readFileSync(sistemPaketi, "utf8"));
  if (sistem.length === 0) throw new Error("sistem kök paketi boş");
  const ara = readdirSync(araDizini)
    .filter((ad) => ad.endsWith(".pem"))
    .sort()
    .flatMap((ad) => sabitSertifikalariDenetle(readFileSync(join(araDizini, ad), "utf8"), sabit));
  if (ara.length === 0) throw new Error("sabitlenmiş ara sertifika bulunamadı");
  return [...sistem, ...ara];
}
