// KVKK Kurul kararı kimlikleri (Görev 7): `kvkk` adaptörü (`kaynak/adaptorler/kvkk.ts`), `kurum_karari_*` araçları ve `tr://kurul/kvkk/...` çözümü AYNI ayrıştırmayı kullansın
// diye tek yerde. Saf modül: ağ, KV ve manifest yok.
//
// Kabul edilen `karar_id` biçimleri (hepsi aynı kararı gösterir):
//   tr://kurul/kvkk/2024-2196        (tr:// adresi)
//   kvkk:2024-2196                   (künye kimliği; numara okunamayan kayıtlarda `kvkk:s<sayfa_no>`: yalnız önbellekten çözülür)
//   2024/2196   ya da   2024-2196    (karar numarası)
//   https://www.kvkk.gov.tr/Icerik/8870/2024-2196   ya da   /Icerik/8870/2024-2196   (karar sayfası)
// Sayfa kimliği (`8870`) karar numarasından türetilemez; numarayla gelen istek önce künye önbelleğine, orada yoksa sitenin aramasına gider (adaptör).

import { ayristir, kurulUri } from "./tr-uri";

export const KVKK_KURUL = "kvkk";
export const KVKK_HOST = "www.kvkk.gov.tr";

export type KvkkKarar = { yil: number; sira: number };

const KARAR_NO = /^((?:19|20)[0-9]{2})\s*[/-]\s*([0-9]{1,6})$/;
// Slug yalnız noktalardan ibaret olamaz (`.`/`..` yol parçası: URL normalleştirmesi adresi `/Icerik/<n>/` ya da `/`e çevirirdi).
const YOL = /^\/Icerik\/([0-9]{1,9})\/(?!\.+$)([A-Za-z0-9._-]{1,100})$/;
const ADRES = /^https:\/\/www\.kvkk\.gov\.tr(\/Icerik\/[0-9]{1,9}\/[A-Za-z0-9._-]{1,100})$/; // yakalanan yol ayrıca `YOL` ile denetlenir (nokta-slug orada elenir)
const KIMLIK = /^kvkk:((?:19|20)[0-9]{2}-[0-9]{1,6}|s[0-9]{1,9})$/;

/** `2024/2196` ya da `2024-2196` → `{yil, sira}`; başka her şey (boşluklu metin, ek metin, geçersiz yıl) `null`. */
export function kvkkKararNoCoz(metin: unknown): KvkkKarar | null {
  if (typeof metin !== "string") return null;
  const e = KARAR_NO.exec(metin.trim());
  return e === null ? null : { yil: Number(e[1]), sira: Number(e[2]) };
}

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
  const kimlik = KIMLIK.exec(g);
  if (kimlik !== null) {
    const parca = kimlik[1]!;
    if (parca.startsWith("s")) return { tur: "sayfa", sayfaNo: parca.slice(1) };
    const karar = kvkkKararNoCoz(parca);
    return karar === null ? null : { tur: "karar", karar };
  }
  const yol = kvkkYolCoz(g);
  if (yol !== null) return { tur: "yol", yol };
  const karar = kvkkKararNoCoz(g);
  return karar === null ? null : { tur: "karar", karar };
}
