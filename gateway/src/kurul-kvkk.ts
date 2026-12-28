// KVKK Kurul kararı kimlikleri (Görev 7): `kvkk` adaptörü (`kaynak/adaptorler/kvkk.ts`), `kurum_karari_*` araçları ve `tr://kurul/kvkk/...` çözümü AYNI ayrıştırmayı kullansın
// diye tek yerde. Saf modül: ağ, KV ve manifest yok.
//
// Kabul edilen `karar_id` biçimleri (hepsi aynı kararı gösterir):
//   tr://kurul/kvkk/2024-2196        (tr:// adresi)
//   kvkk:2024-2196                   (künye kimliği; numara okunamayan kayıtlarda `kvkk:s<sayfa_no>`: yalnız önbellekten çözülür)
//   2024/2196   ya da   2024-2196    (karar numarası; eğik çizgi, baştaki sıfır ve boşluk `kvkk:` önekiyle de olur: `kvkk: 2024/02196`)
//   https://www.kvkk.gov.tr/Icerik/8870/2024-2196   ya da   /Icerik/8870/2024-2196   (karar sayfası)
// Sayfa kimliği (`8870`) karar numarasından türetilemez; numarayla gelen istek önce künye önbelleğine, orada yoksa sitenin aramasına gider (adaptör). Arama yalnız «karar özetleri» bölümünü (5406) tarar: Kurulun başka
// bölümde yayımladığı kararların sayfası `BOLUM_DISI_KARARLAR`dadır.

import { ayristir, kurulUri } from "./tr-uri";

export const KVKK_KURUL = "kvkk";
export const KVKK_HOST = "www.kvkk.gov.tr";

export type KvkkKarar = { yil: number; sira: number };

const KARAR_NO = /^((?:19|20)[0-9]{2})\s*[/-]\s*([0-9]{1,6})$/;
// Slug yalnız noktalardan ibaret olamaz (`.`/`..` yol parçası: URL normalleştirmesi adresi `/Icerik/<n>/` ya da `/`e çevirirdi).
const YOL = /^\/Icerik\/([0-9]{1,9})\/(?!\.+$)([A-Za-z0-9._-]{1,100})$/;
const ADRES = /^https:\/\/www\.kvkk\.gov\.tr(\/Icerik\/[0-9]{1,9}\/[A-Za-z0-9._-]{1,100})$/; // yakalanan yol ayrıca `YOL` ile denetlenir (nokta-slug orada elenir)
const KIMLIK_ONEKI = /^kvkk\s?:/;
const SAYFA_KIMLIGI = /^s([0-9]{1,9})$/;

/** `2024/2196` ya da `2024-2196` → `{yil, sira}`; başka her şey (boşluklu metin, ek metin, geçersiz yıl) `null`. */
export function kvkkKararNoCoz(metin: unknown): KvkkKarar | null {
  if (typeof metin !== "string") return null;
  const e = KARAR_NO.exec(metin.trim());
  return e === null ? null : { yil: Number(e[1]), sira: Number(e[2]) };
}

/** Metnin kendisi ya da içinde geçen ilk karar numarası; tarihin parçası (`2019/10/24`), yıl aralığı (`2019-2020 yılları`) ve GDPR'ın numarası (2016/679) değildir. */
export const metindekiKvkkKarari = (metin: string): KvkkKarar | null =>
  kvkkKararNoCoz(metin) ?? kvkkKararNoCoz(/(?<!\d|\d[./-])(?!2016\s?\/\s?679(?!\d))(?:19|20)\d{2}\s?\/\s?\d{1,6}(?![\d/-]|\.\d)/.exec(metin)?.[0]);

/** `2024/2196`. */
export const kvkkKararNoMetni = (k: KvkkKarar): string => `${k.yil}/${k.sira}`;
/** `2024-2196` (adres ve kimlik parçası). */
export const kvkkKararSlug = (k: KvkkKarar): string => `${k.yil}-${k.sira}`;
/** `tr://kurul/kvkk/2024-2196`. */
export const kvkkTrUri = (k: KvkkKarar): string | null => kurulUri(KVKK_KURUL, kvkkKararSlug(k));
/** Künye kimliği: `kvkk:2024-2196`. */
export const kvkkKimligi = (k: KvkkKarar): string => `${KVKK_KURUL}:${kvkkKararSlug(k)}`;

export type KvkkYol = { yol: string; sayfaNo: string; slug: string };

/** Karar sayfası yolu ya da tam adresi (yalnız `www.kvkk.gov.tr`) → `{yol, sayfaNo, slug}`; başka her şey `null`. */
export function kvkkYolCoz(deger: unknown): KvkkYol | null {
  if (typeof deger !== "string") return null;
  const ham = deger.trim();
  const tam = ADRES.exec(ham);
  const e = YOL.exec(tam === null ? ham : tam[1]!);
  return e === null ? null : { yol: `/Icerik/${e[1]}/${e[2]}`, sayfaNo: e[1]!, slug: e[2]! };
}

/** Adres sonundaki `<yıl>-<sıra>` (slug'ı karar numarası olan sayfalar); başka biçim `null`. */
export function kvkkSlugKarari(slug: string): KvkkKarar | null {
  return kvkkKararNoCoz(slug);
}

/** `duyuru`: sayfa kararın kendisi değil, karara ilişkin Kurum duyurusudur. `tarih`: sayfanın o karar olduğunu numarayla birlikte kanıtlar (adaptör denetler). */
export type BolumDisiKarar = { karar: KvkkKarar; yol: string; tarih: string; duyuru: boolean };

/**
 * «Karar özetleri» bölümünde bulunmayan kararların sayfaları. ELLE yazılır, adres tahmin edilmez. Kaynak: arama motorunda çıkan kvkk.gov.tr adresleri (27 Aralık 2026); 2019/271'in sayfası aynı gün kapıdan açıldı
 * (künyesi 18.09.2019), 2019/10'unki yayından sonra. Bir sayfa taşınırsa numarası ve tarihi doğrulanamaz, metni verilmez.
 */
const BOLUM_DISI_KARARLAR: readonly BolumDisiKarar[] = [
  { karar: { yil: 2019, sira: 10 }, yol: "/Icerik/5362/Veri-Ihlali-Bildirimi", tarih: "2019-01-24", duyuru: true },
  { karar: { yil: 2019, sira: 271 }, yol: "/Icerik/5547/2019-271", tarih: "2019-09-18", duyuru: false },
];

/** Numarası ya da sayfası listede olan karar. Sayfayı adresin numarası belirler: ardındaki ad başka yazılmış olabilir. */
export const bolumDisiKarar = (karar: KvkkKarar | null, sayfaNo?: string): BolumDisiKarar | undefined =>
  BOLUM_DISI_KARARLAR.find((b) => kvkkYolCoz(b.yol)!.sayfaNo === sayfaNo || (b.karar.yil === karar?.yil && b.karar.sira === karar.sira));

export type KvkkKararKimligi =
  | { tur: "karar"; karar: KvkkKarar }
  | { tur: "yol"; yol: KvkkYol }
  /** `kvkk:s<sayfa_no>` künye kimliği: numara okunamayan kayıt; yalnız önbellekteki künyenin adresiyle çözülür. */
  | { tur: "sayfa"; sayfaNo: string };

/** Yukarıdaki biçimlerden biri → kimlik; tanınmazsa `null`. */
export function kvkkKararKimligiCoz(girdi: unknown): KvkkKararKimligi | null {
  if (typeof girdi !== "string") return null;
  const g = girdi.trim();
  if (g === "") return null;
  const uri = g.startsWith("tr://") ? ayristir(g) : null;
  if (uri !== null) {
    if (uri.tur !== "kurul" || uri.parcalar["kurul"] !== KVKK_KURUL) return null;
    const karar = kvkkKararNoCoz(uri.parcalar["karar_no"]);
    return karar === null ? null : { tur: "karar", karar };
  }
  const onek = KIMLIK_ONEKI.exec(g);
  if (onek !== null) {
    const parca = g.slice(onek[0].length).trim();
    const sayfa = SAYFA_KIMLIGI.exec(parca);
    if (sayfa !== null) return { tur: "sayfa", sayfaNo: sayfa[1]! };
    const karar = kvkkKararNoCoz(parca);
    return karar === null ? null : { tur: "karar", karar };
  }
  const yol = kvkkYolCoz(g);
  if (yol !== null) return { tur: "yol", yol };
  const karar = kvkkKararNoCoz(g);
  return karar === null ? null : { tur: "karar", karar };
}
