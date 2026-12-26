// Kanun serisi (Görev 12b ek 1): `tr://kanun/<no>` yalnız numarayı taşır; hangi seriden olduğunu taşımaz.
//
// Kanun numarası 1960'ta yeniden başladı: Düstur tertibi 3 = 1960 öncesi (numaralar ≤ 7478), 4 ve 5 = 1960 sonrası. Eski serinin 9501 sayılı kanunu için de aynı adres üretilirse ajan o adresle YENİ serinin
// aynı numaralı kanununu okurdu (probda görüldü). Bu yüzden KÜNYENİN `tr_uri`si (canlı Bedesten ve mevzuat.gov.tr künyeleri) yalnız tertip {4, 5} ise üretilir; tertip 3, bilinmiyor (`null`, boş,
// okunamayan) ya da başka ise `tr_uri = null` olur: künye kalır, uyarı YAZILMAZ (eski seri bir veri kalitesi sorunu değildir). KHK/CBK/yönetmelik/tebliğ zaten `null` taşır.
//
// `kunyedenUri` (`../tr-uri.ts`) DEĞİŞMEZ (Python eşliği: aynı künyeden aynı adres); arşive yazma tarafındaki aynı kural `../arsiv/kanun-seri.ts`tedir (bu sabiti kullanır). Python eşi:
// `hukuk_tr/truri.py` `guncel_kanun_tertibi_mi`. Modül bilerek `truri.ts`ten AYRIDIR: `truri.ts` yalnız `tr-uri.ts` üreticilerini yeniden dışa açar (test denetler).

/**
 * `tr://kanun/<no>` adresine yazılabilen Düstur tertipleri (1960 sonrası numara dizisi). `arsiv/ice-aktarma/mevzuat-tohum.ts` `TOHUMLAR.deniz1923.guncelKanunTertipleri` ile AYNI olmalıdır (test denetler);
 * o modül Workflow sınıflarını getirdiğinden kapıya içe aktarılmaz.
 */
export const GUNCEL_KANUN_TERTIPLERI: readonly string[] = ["4", "5"];

/** Tertip metni güncel seriden mi? Tam eşleşme aranır (`" 5"`, `"05"`, `"x"`, `null` bilinmeyen sayılır). */
export function guncelKanunTertibiMi(tertip: string | null | undefined): boolean {
  return typeof tertip === "string" && GUNCEL_KANUN_TERTIPLERI.includes(tertip);
}

/**
 * Düstur tertipleri 1–5 (1–3 = 1960 öncesi eski seri, 4–5 = güncel seri; tohumun `eski_seri` aralığıyla aynı). Bunların dışındaki ya da hiç okunamayan tertip BİLİNMEYEN tertiptir:
 * künyede `tr_uri` yoktur ve bunun sebebi (kaynak biçimi değişmiş, alan kaybolmuş) kullanıcıya görünmelidir (`tertip_bilinmiyor` uyarısı; 12b inceleme I-1). Eski seri (1–3) BEKLENEN bir durumdur: sessizdir.
 */
export const TANINAN_KANUN_TERTIPLERI: readonly string[] = ["1", "2", "3", "4", "5"];

/** 1960 öncesi serinin tertipleri. Bu kanunların `tr://kanun/<no>` adresi yoktur; arşivde kaynak kimliğiyle dururlar (`../arsiv/kanun-seri.ts`). */
export const ESKI_KANUN_TERTIPLERI: readonly string[] = TANINAN_KANUN_TERTIPLERI.filter((t) => !GUNCEL_KANUN_TERTIPLERI.includes(t));

/** Kanun künyesinin tertibi bilinmiyor mu (alan yok/boş/okunamayan ya da Düstur'un 1–5 tertibi dışında)? Tam eşleşme aranır. */
export function kanunTertibiBilinmiyorMu(tertip: string | null | undefined): boolean {
  return typeof tertip !== "string" || !TANINAN_KANUN_TERTIPLERI.includes(tertip);
}

/** Adaptör uyarısı: Kanun künyesinde tertip bilinmiyor (bkz. `kanunTertibiBilinmiyorMu`). `tipler.ts` `BILINEN_UYARILAR` ve `zarf.ts` `CAVEAT_UYARILARI`nda kayıtlıdır; Python eşi `hukuk_tr/zarf.py`. */
export const TERTIP_BILINMIYOR_UYARISI = "tertip_bilinmiyor";
