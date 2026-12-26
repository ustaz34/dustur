// Kanun serisi koruması (Görev 12b ek 1): `tr://kanun/<no>` kimliğine YALNIZ güncel seriden (Düstur tertibi 4 ya da 5) kanun yazılır. 1960 öncesi seriden (tertip 1–3) kanun KAYNAK KİMLİĞİYLE
// (`bedesten_mevzuat:<mevzuatId>`; KHK ve yönetmelik gibi) yazılır: numarası adres değildir, iki seri birbirinin üzerine yazamaz (tur 7, Q).
//
// Kanun numarası 1960'ta yeniden başladı: tertip 3 = 1960 öncesi (numaralar ≤ 7478), tertip 4 ve 5 = 1960 sonrası. Aynı numaralı iki ayrı kanun vardır ve `tr://kanun/<no>` yalnız numarayı taşır;
// eski serinin 9501 sayılı kanunu o adrese yazılsaydı yeni serinin `tr://kanun/9501` kaydını ezerdi (probda görüldü). Kimliği `belgeKimligi` (sicak-depo.ts) seçer, `eskiSeriKanunuMu`ya bakar.
// Kural yazan yerlerde AYNIDIR: tohum (`ice-aktarma/mevzuat-tohum.ts` `guncelKanunTertipleri`), günlük takip (`takip.ts`) ve
// kuyruk tüketicisi (`kuyruk.ts`); okuyan yerlerde de aynıdır (`mevzuat-kolu.ts`: `mevzuat_getir` yedeği ve `mevzuat_ara` içerik araması). Karar `kanunKimligiYazilabilir`dedir (takip ve kuyruk onu çağırır).
// Tertibi bilinmeyen (boş, okunamayan, Düstur aralığı dışı) kanun HİÇ YAZILMAZ: hangi seriden olduğu söylenemez; KHK/CBK/yönetmelik/tebliğ `tr://kanun/<no>`
// üretmez (kendi künye kimliğiyle yazılır) ve bu denetime takılmaz.
//
// `belgeYaz` (sicak-depo.ts) kuralı BİLİNÇLİ olarak uygulamaz: kısmi `mvdelibas` tohumu Kanun belgesini tertipsiz yazar (varsayılan kapalı kaynak); depo katmanında sert kapı onu da keserdi. Yeni bir yazıcı
// bu kapıyı kendisi çağırmak zorundadır. KULLANICI KARARI: `mvdelibas` tohumu açılmadan önce Kanun seri kuralına bağlanması ŞARTTIR (karar hem yazma anahtarını hem okuma süzgecini kapsar; spec §5.5c).
// Bugün tertipsiz yazılan mvdelibas Kanun satırını okuma (`mevzuat_ara` içerik araması, `mevzuat_getir`) "seri belirsiz" diye hiç sunmaz.
//
// Bu modül hafiftir (Workflow/Workers AI sınıfı getirmez): kapı ve tüketici güvenle içe aktarır. Sabit, `mevzuat-tohum.ts` ile aynı olmak zorundadır (test denetler).

import { ESKI_KANUN_TERTIPLERI, GUNCEL_KANUN_TERTIPLERI, guncelKanunTertibiMi } from "../kaynak/kanun-serisi";
import type { MevzuatKunye, Sonuc } from "../tipler";
import { kunyedenUri } from "../tr-uri";

export { GUNCEL_KANUN_TERTIPLERI, guncelKanunTertibiMi };

/** `tr://kanun/<no>` adresinin öneki (`tr-uri.ts` `kanunUri`; test eşitliği denetler). */
export const KANUN_ADRES_ONEKI = "tr://kanun/";

// `GUNCEL_KANUN_TERTIPLERI` (yukarıda yeniden dışa açılır; tek tanım `kaynak/kanun-serisi.ts`): `arsiv/ice-aktarma/mevzuat-tohum.ts` `TOHUMLAR.deniz1923.guncelKanunTertipleri` ile AYNI olmalıdır (test denetler);
// o modül Workflow sınıflarını getirdiğinden kapıya içe aktarılmaz. Canlı künyenin `tr_uri`si de aynı kuralla üretilir (canlı Bedesten ve mevzuat.gov.tr adaptörleri).

/** Eski seri kanunun arşivdeki kimliğinin öneki. Başka kaynağın kimliğiyle (`mevzuat_gov:1.3.2004`) yazılmaz: aynı kanun iki belge olurdu. */
export const ESKI_SERI_KIMLIK_ONEKI = "bedesten_mevzuat:";

/** Künye `tr://kanun/<no>` üretecek bir Kanun mu (tertibe bakılmaz)? */
const kanunMu = (k: MevzuatKunye): boolean => kunyedenUri(k)?.startsWith(KANUN_ADRES_ONEKI) === true;

/** 1960 öncesi seriden (tertip 1–3) kanun mu? Adresi yoktur, belge kimliği künyenin kendi kimliğidir. */
export const eskiSeriKanunuMu = (k: Sonuc): boolean => k.tip === "mevzuat" && ESKI_KANUN_TERTIPLERI.includes(k.tertip ?? "") && kanunMu(k);

/**
 * Kanun arşive yazılabilir mi: güncel seri `tr://kanun/<no>` ile, eski seri kaynak kimliğiyle; tertibi bilinmeyen kanun yazılmaz (`false`). Kanun olmayan künyede (karar, RG, öbür mevzuat türleri) denetim yoktur:
 * `true`. Tertip künyede metindir (`"5"`); tam eşleşme aranır (`" 5"`, `"05"`, `"x"` bilinmeyen sayılır).
 */
export function kanunKimligiYazilabilir(k: Sonuc): boolean {
  if (k.tip !== "mevzuat" || !kanunMu(k)) return true;
  return guncelKanunTertibiMi(k.tertip) || (eskiSeriKanunuMu(k) && k.kimlik.startsWith(ESKI_SERI_KIMLIK_ONEKI));
}

/** Arşivdeki kayıt sunulabilir mi: yazılabilir bir künyedir ve kendi serisinin kimliğiyle durur. Koruma öncesi `tr://kanun/<no>`ya yazılmış eski seri kanun sunulmaz: adres başka bir kanunundur. */
export const kanunKaydiSunulur = (kimlik: string, k: Sonuc): boolean => kanunKimligiYazilabilir(k) && !(eskiSeriKanunuMu(k) && kimlik.startsWith(KANUN_ADRES_ONEKI));
