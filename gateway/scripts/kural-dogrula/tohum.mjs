// kural-dogrula: ağsız doğrulama kaynağı = Deniz1923/turk-hukuku-endeksi madde parquet'i (CC0-1.0), SABİT commit (uyum katmanı spec §5.6, adım 2).
//
// Kurallar:
//   - Kaynak siteye (mevzuat.gov.tr, resmigazete.gov.tr, Bedesten) GİDİLMEZ. Tek ağ erişimi, dosyanın bir kereliğine yerel önbelleğe indirilmesidir
//     (Hugging Face `resolve/<commit>/` adresi, tek istek, TLS doğrulaması açık). Sonraki çalışmalar ağsızdır.
//   - İndirilen (ve önbellekteki) dosyanın sha256'sı sabitlenmiş değerle karşılaştırılır; uyuşmazsa dosya KULLANILMAZ (indirilen dosya yazılmaz, önbellektekine dokunulmaz).
//     Sabit değer, HF'nin kendi `X-Linked-ETag` başlığıyla (LFS nesnesinin sha256'sı) ve bu dosyanın indirilip hesaplanmasıyla çapraz doğrulandı.
//   - hyparquet / hyparquet-compressors yalnız bu betik içindir (gateway devDependencies); Worker paketine girmez.
//
// Adresleme: `tr://kanun/<no>/m<madde>` → tür KANUN, `mevzuat_no`, `madde_no` (`53-a` ↔ `53/A`); `khk` → KHK, `cbk` → CB_KARARNAME. Yalnız düz sayılı ve harf ekli
// maddeler bu dizindedir; ek, geçici ve mükerrer madde yoktur (`kural-dogrula` önekli adresi reddeder). Aynı (tür, no, madde) birden çok kayda düşüyorsa (ve metinleri farklıysa)
// sonuç BELİRSİZDİR: birini seçmek yerine bildirilir.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

export const TOHUM = Object.freeze({
  depo: "Deniz1923/turk-hukuku-endeksi",
  commit: "2dc6169aeac1fa82ed39763c928c92f166ce2233",
  dosya: "mevzuat/maddeler.parquet",
  bayt: 9282924,
  sha256: "080310b8a93aa0421ed15512e76f73a2661bd5af5ad8756e4320f7c516406905",
  // Veri setinin sabitlendiği andaki `lastModified` günü (pin anında HEAD = bu commit; arşiv tarafındaki `TOHUMLAR.deniz1923.goruntuTarihi` ile aynı gün, birlikte güncellenir).
  // Tohum SABİT bir görüntüdür: bu günden sonraki hiçbir mevzuat değişikliğini (iptal, yeni düzenleme) içermez; bu yüzden tohumdan yapılan bir doğrulama bu günden "yeni" olamaz (`kanitTarihi`).
  goruntuTarihi: "2026-12-15",
});

/**
 * Bir dayanağın `dogrulama_tarihi` değerinin AŞAMAYACAĞI gün: doğrulamanın dayandığı KAYNAĞIN tazelik günü. Tohum donuk bir görüntüdür (`TOHUM.goruntuTarihi`): tohumdan doğrulanan dayanak
 * `bugun`ü değil görüntü tarihini taşır (180 günlük bayatlık sinyali, güncel mevzuatı görmemiş bir doğrulamayı "taze" göstermesin; son inceleme turu 2, N-I1). Canlı kaynaklar (kapı: bedesten,
 * mevzuat_gov, kvkk) güncel metni verir: kanıt tarihi `bugun`dür. Tarihler `YYYY-AA-GG` olduğundan sözlük sırası takvim sırasıdır.
 */
export function kanitTarihi(kaynak, bugun) {
  return kaynak === "arsiv_tohum" && TOHUM.goruntuTarihi < bugun ? TOHUM.goruntuTarihi : bugun;
}

export const ONBELLEK_DIZINI = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", ".tohum-onbellek");
const UA = "loop-hukuk-altyapi-kural-dogrula/0.1 (gelistirme zamani; tek istek, bir kereye mahsus)";
const SUTUNLAR = ["mevzuat_id", "tur", "mevzuat_no", "madde_no", "metin"];

/** tr:// türü → parquet `tur` değeri. Burada olmayan türler tohumda aranmaz (yönetmelik, tebliğ ...). */
const TUR_ESLEME = Object.freeze({ kanun: "KANUN", khk: "KHK", cbk: "CB_KARARNAME" });
const ADRESLENEBILIR_MADDE = /^[0-9]+(?:\/[A-Za-z]+)?$/;

export class TohumHatasi extends Error {
  constructor(kod) {
    super(kod);
    this.name = "TohumHatasi";
    this.kod = kod;
  }
}

const sha256Hex = (bayt) => createHash("sha256").update(bayt).digest("hex");
const onbellekYolu = (dizin) => join(dizin, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`);
export const tohumUrl = () => `https://huggingface.co/datasets/${TOHUM.depo}/resolve/${TOHUM.commit}/${TOHUM.dosya}`;

/** Gövdeyi en çok `sinir` bayt olacak şekilde okur; aşarsa iptal eder (beklenenden büyük dosya belleğe alınmaz). */
async function sinirliOku(yanit, sinir) {
  const bildirilen = Number(yanit.headers.get("content-length"));
  if (Number.isFinite(bildirilen) && bildirilen > sinir) {
    await yanit.body?.cancel();
    throw new TohumHatasi("tohum_boyut_uyusmuyor");
  }
  const parcalar = [];
  let toplam = 0;
  const okuyucu = yanit.body.getReader();
  for (;;) {
    const { done, value } = await okuyucu.read();
    if (done) break;
    toplam += value.byteLength;
    if (toplam > sinir) {
      await okuyucu.cancel();
      throw new TohumHatasi("tohum_boyut_uyusmuyor");
    }
    parcalar.push(value);
  }
  return Buffer.concat(parcalar);
}

/**
 * Dosyayı bir kereliğine indirir ve önbelleğe yazar. `fetchIslevi` yalnız testler içindir. Tek istek; yeniden deneme yok (elle yeniden çalıştırılır).
 * Doğrulama geçmeden hiçbir şey diske yazılmaz.
 */
export async function tohumIndir({ onbellek = ONBELLEK_DIZINI, fetchIslevi = fetch } = {}) {
  let yanit;
  try {
    yanit = await fetchIslevi(tohumUrl(), { headers: { "User-Agent": UA }, redirect: "follow" });
  } catch {
    throw new TohumHatasi("tohum_indirilemedi");
  }
  if (!yanit.ok) {
    await yanit.body?.cancel();
    throw new TohumHatasi("tohum_indirilemedi");
  }
  const bayt = await sinirliOku(yanit, TOHUM.bayt);
  if (bayt.byteLength !== TOHUM.bayt) throw new TohumHatasi("tohum_boyut_uyusmuyor");
  if (sha256Hex(bayt) !== TOHUM.sha256) throw new TohumHatasi("tohum_sha_uyusmuyor");
  mkdirSync(onbellek, { recursive: true });
  const hedef = onbellekYolu(onbellek);
  const gecici = `${hedef}.${process.pid}.indiriliyor`;
  try {
    writeFileSync(gecici, bayt);
    renameSync(gecici, hedef);
  } finally {
    rmSync(gecici, { force: true });
  }
  return hedef;
}

/** Önbellekteki dosyanın baytları; yoksa ya da sha256 uyuşmuyorsa `null` (uyuşmayan dosya silinmez: kullanıcı inceleyebilsin; ama KULLANILMAZ). */
function onbellektenOku(onbellek) {
  const yol = onbellekYolu(onbellek);
  if (!existsSync(yol)) return null;
  const bayt = readFileSync(yol);
  return bayt.byteLength === TOHUM.bayt && sha256Hex(bayt) === TOHUM.sha256 ? bayt : null;
}

/**
 * Satırlardan `(tür, no, madde)` dizini kurar. Satır: `{ mevzuat_id, tur, mevzuat_no, madde_no, metin }` (parquet sütunları).
 * Adreslenemeyen madde biçimleri (Ek/Geçici ...) dizine alınmaz.
 */
export function tohumDizini(satirlar) {
  const dizin = new Map();
  for (const s of satirlar) {
    const madde = String(s.madde_no ?? "");
    if (!ADRESLENEBILIR_MADDE.test(madde) || typeof s.metin !== "string") continue;
    const anahtar = `${s.tur}|${s.mevzuat_no}|${madde.toLowerCase().replace("/", "-")}`;
    const liste = dizin.get(anahtar);
    if (liste === undefined) dizin.set(anahtar, [s.metin]);
    else liste.push(s.metin);
  }
  return dizin;
}

/** Parquet baytlarından satırlar (yalnız gereken sütunlar). */
export async function parquetSatirlari(bayt) {
  const tampon = bayt.buffer.slice(bayt.byteOffset, bayt.byteOffset + bayt.byteLength);
  return parquetReadObjects({ file: tampon, columns: SUTUNLAR, compressors });
}

/**
 * Tohumu yükler: önbellekte (sha256 doğrulanmış) varsa ağsız okur; yoksa bir kez indirir. Dönüş: `tohumMetni`ye verilecek dizin.
 * `indir: false` ise önbellekte yoksa indirmez, `tohum_onbellekte_yok` fırlatır.
 */
export async function tohumYukle({ onbellek = ONBELLEK_DIZINI, indir = true, fetchIslevi } = {}) {
  let bayt = onbellektenOku(onbellek);
  if (bayt === null) {
    if (!indir) throw new TohumHatasi("tohum_onbellekte_yok");
    await tohumIndir({ onbellek, fetchIslevi });
    bayt = onbellektenOku(onbellek);
    if (bayt === null) throw new TohumHatasi("tohum_sha_uyusmuyor");
  }
  return tohumDizini(await parquetSatirlari(bayt));
}

/** Adres tohumda aranabilir mi? (kanun/khk/cbk ve madde numarası var.) Değilse tohum yüklenmez (gereksiz indirme olmasın). */
export const tohumdaAranir = (ayrisik) => TUR_ESLEME[ayrisik?.tur] !== undefined && ayrisik?.parcalar?.no !== undefined && ayrisik?.parcalar?.madde !== undefined;

/**
 * Bir `tr://` adresinin MADDE metnini döner (fıkra/bent daraltması çağıranındır). `ayrisik`: `ayristir(tr_uri)` çıktısı (`{ tur, parcalar }`).
 *   { durum: "bulundu", metin, kaynak: "arsiv_tohum" } | { durum: "yok" } | { durum: "belirsiz" }
 * Madde numarasız adres (kanunun tamamı) ya da tohumda bulunmayan tür → `yok`. Önekli madde (`ek-m3`) → hata: dizin düz maddelerindir, Madde 3'ün metnini verirdi.
 */
export function tohumMetni(dizin, ayrisik) {
  const tur = TUR_ESLEME[ayrisik?.tur];
  const { no, onek, madde } = ayrisik?.parcalar ?? {};
  if (onek !== undefined) throw new TohumHatasi("onekli_madde_desteklenmiyor");
  if (tur === undefined || no === undefined || madde === undefined) return { durum: "yok" };
  const adaylar = dizin.get(`${tur}|${no}|${madde}`);
  if (adaylar === undefined) return { durum: "yok" };
  // Aynı metnin tekrarı (özdeş kayıtlar) belirsizlik değildir; farklı metinler birbirinin yerine KONMAZ.
  if (new Set(adaylar).size > 1) return { durum: "belirsiz" };
  return { durum: "bulundu", metin: adaylar[0], kaynak: "arsiv_tohum" };
}
