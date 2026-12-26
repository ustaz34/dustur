// Dayanağın kaynak sitedeki sayfa bağlantısı (uyum katmanı spec §5.4: yükümlülük dayanakları `resmi_link` taşır; U4).
//
// Bağlantı YALNIZ dayanağın kendi bildirdiği bilgiden kurulur; `tr_uri`den TAHMİN edilmez. mevzuat.gov.tr sayfası `MevzuatNo`, `MevzuatTur` ve `MevzuatTertip` ister; tertip
// kanun numarasından çıkmaz (kanun numaraları 1960'ta yeniden başladığı için aynı numara farklı tertiplerde farklı kanunlara aittir: 3201, 4760, 5846, 6551 ...). Bu yüzden:
//   1. Dayanak açık bir `resmi_link` taşıyorsa (yalnız https + mevzuat.gov.tr; şema ve burada ikinci kez denetlenir) o bağlantı olduğu gibi döner.
//   2. Aksi hâlde dayanak bir `tertip` taşıyor ve `tr_uri` `tr://kanun/<no>[/…]` ise → `MevzuatTur=1&MevzuatNo=<no>&MevzuatTertip=<tertip>`.
//   3. Başka her durumda (tertip yok, kanun dışı tür, çözülemeyen adres, geçersiz bağlantı) → `null`: bağlantı kurulamadı; ajan `mevzuat_getir(tr_uri)` ile metne ulaşır ve
//      yanıt bunu notla söyler.
// Kanun dışı türler (yönetmelik, tebliğ, CBK, KHK) için tür kodu doğrulanmadığından yalnız açık `resmi_link` kullanılır.
// DOĞRULANMADI: üretilen bağlantıların canlı sitede açıldığı sınanmadı (testler ağa gitmez); tertip değerini kural yazarı doğrular (kural-dogrula tertibi okumaz).

import { resmiLink } from "../kaynak/adaptorler/mevzuat-gov";
import { ayristir } from "../tr-uri";

/** Bağlantıyı kurmak için gereken dayanak alanları (`Dayanak`ın alt kümesi). */
export type BaglantiKaynagi = { readonly tr_uri: string; readonly tertip?: string | undefined; readonly resmi_link?: string | undefined };

const IZINLI_SUNUCULAR: ReadonlySet<string> = new Set(["mevzuat.gov.tr", "www.mevzuat.gov.tr"]);
const GORUNUR_ASCII = /^[!-~]+$/;
const TERTIP_DESENI = /^[1-9][0-9]?$/;

/**
 * Açık bağlantı geçerli mi: yalnız https, yalnız mevzuat.gov.tr / www.mevzuat.gov.tr, kullanıcı bilgisi ve bağlantı noktası yok, görünür ASCII, ≤ 500 karakter.
 * Şema (`kural.schema.json` `$defs/ResmiLink`) bunu derleme anında zaten sınar; bu ikinci denetim, katalog bellekte başka yoldan kurulursa da (testler, el ile yapılmış katalog)
 * yabancı bir sunucuya bağlantı verilmemesi içindir.
 */
export function mevzuatBaglantisiMi(baglanti: string): boolean {
  if (baglanti.length > 500 || !GORUNUR_ASCII.test(baglanti)) return false;
  let url: URL;
  try {
    url = new URL(baglanti);
  } catch {
    return false;
  }
  return url.protocol === "https:" && IZINLI_SUNUCULAR.has(url.hostname) && url.username === "" && url.password === "" && url.port === "" && /^https:\/\/(www\.)?mevzuat\.gov\.tr\//.test(baglanti);
}

/** `tr://kanun/<no>[/…]` adresinden kanun numarası (baştaki sıfırlar atılmış); kanun adresi değilse ya da numara rakam dizisi değilse `null`. */
function kanunNumarasi(trUri: string): string | null {
  const u = ayristir(trUri);
  if (u === null || u.tur !== "kanun") return null;
  const no = u.parcalar["no"];
  if (no === undefined || !/^[0-9]{1,9}$/.test(no)) return null;
  return String(Number(no));
}

/** Dayanağın kaynak sitedeki sayfası; kurulamıyorsa `null` (tahmin edilmez). */
export function dayanakBaglantisi(dayanak: BaglantiKaynagi): string | null {
  if (dayanak.resmi_link !== undefined) return mevzuatBaglantisiMi(dayanak.resmi_link) ? dayanak.resmi_link : null;
  if (dayanak.tertip === undefined || !TERTIP_DESENI.test(dayanak.tertip)) return null;
  const no = kanunNumarasi(dayanak.tr_uri);
  return no === null ? null : resmiLink(1, no, dayanak.tertip);
}
