// Karar kayıtlarının okuyucusu: `docs/hukuk/` altındaki numaralı kayıtlar ve `profil.json` (biçim: docs/karar-kaydi.md, şema: contract/schemas/karar-kaydi.schema.json).
// Bağımlılıksızdır ve hiçbir şey yazmaz; dosya sistemini yalnız `dizinOku` ve `okunmayanlar` okur. Nedenler kullanıcıya gösterilir: kaydın içeriğini yansıtmazlar.

import { readdirSync, readFileSync, statSync } from "node:fs";

const ALANLAR = ["no", "tarih", "varsayim", "kurallar", "katalog"];
const KIMLIK = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/u;
const KIMLIK_AZAMI = 200;
const UST_BOLUM_YOK = "üst bölüm yok ya da kapanmıyor: dosya --- satırıyla başlar, alanlardan sonra ikinci bir --- satırı gelir";

const nesneMi = (d) => d !== null && typeof d === "object" && !Array.isArray(d);
const bomsuz = (metin) => metin.replace(/^\uFEFF/, "");
const KAYIT_UZANTISI = /\.(md|markdown|txt)$/i;
/** Kod bloklarındaki örnekler kayıt sayılmaz. */
const citsiz = (metin) => metin.replace(/^```[\s\S]*?^```/gm, "");

/** UTF-8 metin; dosya UTF-8 değilse null (bozulan harfle okunmaz: PowerShell 5.1 ANSI ya da UTF-16 yazabilir). */
function utf8Metni(ham) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(ham);
  } catch {
    return null;
  }
}

/** Kayıt olup olmadığına bakılan metin: UTF-8 değilse de okunur, çünkü bozuk yazılmış kayıt atlanmaz, bildirilir. */
const gevsekMetin = (ham) => utf8Metni(ham) ?? new TextDecoder().decode(ham).replaceAll("\0", "");

/** Bir nesnede aynı anahtar iki kez mi yazılmış: `JSON.parse` sonuncuyu alır, öncekini sessizce atar. Metindeki anahtarlar çözülen değerdekilerden fazlaysa yinelenmiştir. */
function anahtarYineleniyorMu(metin, deger) {
  const yazili = [...metin.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)].filter((e) => e[1] !== undefined).length;
  const say = (d) => (d === null || typeof d !== "object" ? 0 : Object.values(d).reduce((t, x) => t + say(x), Array.isArray(d) ? 0 : Object.keys(d).length));
  return yazili > say(deger);
}
const YINELENEN_ANAHTAR = "bir anahtar birden çok kez yazılmış";

function takvimGunuMu(d) {
  if (typeof d !== "string" || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

const varsayimDegeriMi = (d) => typeof d === "boolean" || typeof d === "string" || Number.isFinite(d) || (Array.isArray(d) && d.every((x) => typeof x === "string"));

function kurallarinNedeni(kurallar) {
  if (!Array.isArray(kurallar)) return "kurallar: {kimlik, surum} kayıtlarının dizisi olmalı";
  for (const k of kurallar) {
    if (!nesneMi(k) || Object.keys(k).sort().join() !== "kimlik,surum") return "kurallar: her kayıt yalnız kimlik ve surum taşır";
    if (typeof k.kimlik !== "string" || k.kimlik.length > KIMLIK_AZAMI || !KIMLIK.test(k.kimlik)) return "kurallar: kimlik kural kimliği biçiminde değil (örnek: kvkk.imha.sebeplerin_ortadan_kalkmasi)";
    if (!Number.isInteger(k.surum) || k.surum < 1) return "kurallar: surum 1 ya da daha büyük bir tam sayı olmalı";
  }
  return null;
}

/** Alanların değer denetimi; ilk sorunun nedeni ya da null. */
function alanlarinNedeni(a) {
  const eksik = ALANLAR.filter((ad) => !Object.hasOwn(a, ad));
  if (eksik.length > 0) return `${eksik.join(", ")}: yazılmamış`;
  if (typeof a.no !== "string" || !/^[0-9]{4}$/.test(a.no)) return "no: tırnak içinde dört rakam olmalı";
  if (!takvimGunuMu(a.tarih)) return "tarih: YYYY-AA-GG biçiminde bir gün olmalı";
  if (!nesneMi(a.varsayim)) return "varsayim: profil alanlarının nesnesi olmalı (yoksa {})";
  for (const [alan, deger] of Object.entries(a.varsayim)) {
    if (!/^[a-z][a-z0-9_]*$/.test(alan)) return "varsayim: alan adı profildeki gibi yazılır (küçük harf, rakam ve _)";
    if (!varsayimDegeriMi(deger)) return "varsayim: değer true, false, sayı, metin ya da metin dizisi olmalı";
    if (Array.isArray(deger) && new Set(deger).size !== deger.length) return "varsayim: dizide aynı değer birden çok kez yazılmış";
  }
  const kural = kurallarinNedeni(a.kurallar);
  if (kural !== null) return kural;
  if (typeof a.katalog !== "string" || !/^[0-9a-f]{12}$/.test(a.katalog)) return "katalog: 12 haneli katalog sürümü olmalı (yanıttaki katalog_surumu)";
  return null;
}

/**
 * Tek kaydı okur. `dosyaAdi` yol da olabilir; adının başındaki numara `no` ile aynı olmalıdır.
 * → `{ tamam: true, kayit: { no, tarih, varsayim, kurallar: [{ kimlik, surum }], katalog } }` ya da `{ tamam: false, neden }`
 */
export function kaydiOku(metin, dosyaAdi) {
  const olmadi = (neden) => ({ tamam: false, neden });
  const satirlar = bomsuz(metin).split(/\r?\n/);
  const son = satirlar.findIndex((s, i) => i > 0 && s.trimEnd() === "---");
  if (satirlar[0].trimEnd() !== "---" || son === -1) return olmadi(UST_BOLUM_YOK);
  if (/^no: *["'][0-9]{4}["'][ \t]*$/m.test(citsiz(satirlar.slice(son + 1).join("\n")))) return olmadi("dosyada ikinci bir kayıt var: bir dosyada bir kayıt durur");

  const alanlar = {};
  for (const satir of satirlar.slice(1, son)) {
    if (satir.trim() === "") continue;
    const e = /^([a-z_]+): +(.+)$/.exec(satir);
    if (e === null) return olmadi("üst bölümde okunamayan satır: her satır «anahtar: JSON değeri» biçimindedir");
    const [, ad, deger] = e;
    if (!ALANLAR.includes(ad)) return olmadi(`${ad}: bilinmeyen alan (alanlar: ${ALANLAR.join(", ")})`);
    if (Object.hasOwn(alanlar, ad)) return olmadi(`${ad}: birden çok kez yazılmış`);
    try {
      alanlar[ad] = JSON.parse(deger);
    } catch {
      return olmadi(`${ad}: değer tek satırda yazılmış JSON olmalı`);
    }
    if (anahtarYineleniyorMu(deger, alanlar[ad])) return olmadi(`${ad}: ${YINELENEN_ANAHTAR}`);
  }
  const neden = alanlarinNedeni(alanlar);
  if (neden !== null) return olmadi(neden);
  const numara = /^[0-9]*/.exec(dosyaAdi.split(/[\\/]/).at(-1))[0];
  if (numara !== alanlar.no) return olmadi("no, dosya adının başındaki numarayla aynı değil");
  const { no, tarih, varsayim, kurallar, katalog } = alanlar;
  return { tamam: true, kayit: { no, tarih, varsayim, kurallar: kurallar.map(({ kimlik, surum }) => ({ kimlik, surum })), katalog } };
}

/** Metinde kayıt numarası satırı (`no: "0003"`) var mı; kod bloğundaki örnek sayılmaz. */
const numaraliMi = (metin) => /^no: *["']?[0-9]{4}["']?[ \t]*$/m.test(citsiz(metin));
/** Dosya kayıt mı: adı rakamla başlayan `.md` ya da adı ne olursa olsun kayıt gibi yazılmış metin (`.md`, `.markdown`, `.txt`). README, ekler ve belge numarası (`no: 2027/15`) değildir. */
const kayitMi = (ad, metin) => (/\.(md|markdown)$/i.test(ad) && (/^[0-9]/.test(ad) || metin.startsWith("---"))) || numaraliMi(metin);

/**
 * Alt dizinde ya da onun altında kayıt var mı (bağlı dizinlere inmez). Ölçüt üst dizindekinden dardır: yalnız numara satırı. Alt dizinde tarihli adla ya da ön bölümle yazılmış sıradan belgeler
 * (sözleşme, not) durur. Açılamayan dizin ya da dosya «var» sayılır: sessiz kalmasın.
 */
function kayitVarMi(dizin) {
  try {
    return readdirSync(dizin, { withFileTypes: true }).some((d) => {
      const yol = `${dizin}/${d.name}`;
      return d.isDirectory() ? kayitVarMi(yol) : KAYIT_UZANTISI.test(d.name) && numaraliMi(gevsekMetin(readFileSync(yol)));
    });
  } catch {
    return true;
  }
}

/**
 * `dizinOku`nun bakmadığı ama kullanıcının kayıt sanabileceği yerler: alt dizinler ve adı kayıt gibi dört haneyle başlayıp kayıt sayılmayan dosyalar (`0002-b.mdx`, `0009-ek.pdf`).
 * `dizinOku`nun okuduğu ya da okunamadığını bildirdiği hiçbir ad burada yinelenmez. → `{ dizinler: [{ ad, kayitVar }], dosyalar: [ad] }`
 */
export function okunmayanlar(dizin) {
  const sonuc = { dizinler: [], dosyalar: [] };
  let adlar;
  try {
    adlar = readdirSync(dizin).sort();
  } catch {
    return sonuc; // dizinOku bildirir
  }
  for (const ad of adlar) {
    try {
      const yol = `${dizin}/${ad}`;
      if (statSync(yol).isDirectory()) {
        if (!KAYIT_UZANTISI.test(ad)) sonuc.dizinler.push({ ad, kayitVar: kayitVarMi(yol) });
      } else if (/^[0-9]{4}(?![0-9])/.test(ad) && !(KAYIT_UZANTISI.test(ad) && kayitMi(ad, gevsekMetin(readFileSync(yol))))) sonuc.dosyalar.push(ad);
    } catch {
      if (!KAYIT_UZANTISI.test(ad)) sonuc.dosyalar.push(ad); // açılamayan .md dosyasını dizinOku bildirir
    }
  }
  return sonuc;
}

/**
 * Dizindeki kayıtları dosya adı sırasıyla ve `profil.json`u okur. Alt dizinlere inmez: yerine yenisi yazılan kayıt `eski/` altına taşınır ve burada görünmez.
 * Okunamayan her kayıt, numarası başka bir dosyada da olan kayıt, bozuk profil ve bulunamayan dizin `okunamayan`da adıyla durur.
 * → `{ kayitlar, okunamayan: [{ dosya, neden }], profil: object | null }`
 */
export function dizinOku(dizin) {
  const sonuc = { kayitlar: [], okunamayan: [], profil: null };
  let adlar;
  try {
    adlar = readdirSync(dizin).sort();
  } catch {
    sonuc.okunamayan.push({ dosya: dizin, neden: "dizin okunamadı" });
    return sonuc;
  }
  const numaralar = new Map(); // no → onu ilk taşıyan dosya
  for (const ad of adlar) {
    const olmadi = (neden) => sonuc.okunamayan.push({ dosya: ad, neden });
    const profilMi = ad === "profil.json";
    if (!profilMi && !KAYIT_UZANTISI.test(ad)) continue;
    let ham;
    try {
      ham = readFileSync(`${dizin}/${ad}`);
    } catch {
      olmadi("dosya okunamadı");
      continue;
    }
    const metin = utf8Metni(ham);
    if (!profilMi && !kayitMi(ad, gevsekMetin(ham))) continue;
    if (metin === null) {
      olmadi("dosya UTF-8 değil");
      continue;
    }
    if (profilMi) {
      let profil = null;
      try {
        profil = JSON.parse(metin);
      } catch {
        // aşağıda bildirilir
      }
      if (!nesneMi(profil)) olmadi("profil.json bir JSON nesnesi olmalı");
      else if (anahtarYineleniyorMu(metin, profil)) olmadi(YINELENEN_ANAHTAR);
      else sonuc.profil = profil;
      continue;
    }
    const s = kaydiOku(metin, ad);
    if (!s.tamam) olmadi(s.neden);
    else if (numaralar.has(s.kayit.no)) olmadi(`${s.kayit.no} numarası ${numaralar.get(s.kayit.no)} dosyasında da var: birine yeni numara verin`);
    else {
      numaralar.set(s.kayit.no, ad);
      sonuc.kayitlar.push(s.kayit);
    }
  }
  return sonuc;
}
