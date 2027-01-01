// Kaynağa hiç gitmeden geri çevrilen çağrı (C5): kovada yer yoksa `bekci.ts`, toplu çağrının istek payı dolduysa `toplu/pay.ts` `hiz_siniri` döner. Kaynağın 429'u ve açık devre de `hiz_siniri`dir; ayrım yalnız
// ayrıntı kodundadır. Saf modüldür (düz Node'da yüklenir): kanarya, zarf ve federasyon `cloudflare:workers`a bağlanmadan aynı kodları okur.

import type { BekciManifestleri } from "./bekci";
import { KAYNAK_ARIZASI } from "./kaynak/sabitler";
import { manifestler } from "./manifestler";
import type { Sebep } from "./tipler";

/**
 * `jeton_yok`: kaynağın işlem kovasında (`hiz.jeton`) 45 sn içinde yer yok. `kuyruk_dolu`: kovada bekleyen çağrı sayısı tavanda ya da sıra, isteğin kendi başlama sınırından uzun. `istek_payi`: istek bekçiye de gitmedi, toplu çağrının kendi payı doldu; bekçi bu kodu
 * üretmez, yalnız `toplu_sorgu`nun bağlamında görülür.
 */
export const BEKCI_RETLERI = ["jeton_yok", "kuyruk_dolu", "istek_payi"] as const;
export type BekciReddi = (typeof BEKCI_RETLERI)[number];
/** Açık devreden, istek gönderilmeden dönen sonucun ayrıntısı; yalnız isteyen çağrıya yazılır (`CagriIstegi.devre_isareti`: belge metni kanaryası). */
export const DEVREDEN_DONDU = "devre_acik";
/** Jeton isteyen iş bundan geç başlayacaksa sırada bekletilmez: aracın bütçesi 50 sn'dir (`ARAC_BUTCESI_MS`), çağıran sonucu beklemeden giderdi ve istek jetonu boşa harcardı. */
export const BEKLEME_AZAMI_MS = 45_000;

/** Çağrı sonucunun (`CagriSonucu`, `KaynakSonucu`, `TekSonuc`) baktığımız alanları. */
export type CagriDurumu = { readonly tamam: boolean; readonly sebep?: Sebep; readonly ayrinti?: string };

/** Çağrı kaynağa gitmeden geri çevrildiyse kodu; kaynağın 429'unda, açık devrede ve öbür bütün sonuçlarda `null`. */
export function bekciReddi(sonuc: CagriDurumu): BekciReddi | null {
  return sonuc.sebep === "hiz_siniri" ? (BEKCI_RETLERI.find((kod) => kod === sonuc.ayrinti) ?? null) : null;
}

/** Çağrı, bütün kullanıcıların paylaştığı sınıra mı takıldı? Toplu çağrının kendi payı (`istek_payi`) sayılmaz: sonraki çağrı yeni payla başlar. */
export function ortakSinirMi(sonuc: CagriDurumu): boolean {
  const kod = bekciReddi(sonuc);
  return kod !== null && kod !== "istek_payi";
}

/** Bekçinin kendi hatası: kaynak katmanı yüklenemedi, bekçinin içinde istisna oldu ya da yanıtı biçimsiz geldi. Kaynağın çözülemeyen yanıtıyla aynı sebebi (`ayristirma`) taşır; ayrım yalnız ayrıntı kodundadır (kodları `bekci.ts` ve `federasyon.ts` yazar). */
const KAPI_HATALARI = ["bekci_katman_yuklenemedi", "bekci_ic_hata", "bekci_cevap_semasi"] as const;
export const kapiHatasiMi = (sonuc: CagriDurumu): boolean => sonuc.sebep === "ayristirma" && KAPI_HATALARI.some((kod) => kod === sonuc.ayrinti);

/** Kapının kendi ürettiği `http_400`: istenen sayfa toplamın ötesinde. Kaynak yanıt vermiştir. */
const SAYFA_OTESI = "sayfa_toplamin_otesinde";
/** Kaynağın aynı isteğe iki kez verdiği 400'ün ayrıntısı. Yalnız toplu çağrı yazar (`toplu/pay.ts`): tekli araç 400'ü yeniden sormaz. */
export const IKI_KEZ_400 = "kaynak aynı isteği iki kez geri çevirdi (HTTP 400)";
/** Toplu çağrıda bir bültenin 400'ünün ayrıntısı (`toplu/pay.ts`): bir kez sorulur, belgenin kendi sorunu sayılır. */
export const BULTEN_400 = "kaynak bülten isteğini geri çevirdi (HTTP 400)";
/** Kaynağın geçici olabilecek 400'ü mü? Sayfa ötesi, iki kez alınan 400 ve bültenin 400'ü kesin sayılır. */
export const gecici400 = (sonuc: CagriDurumu): boolean => !sonuc.tamam && sonuc.sebep === "http_400" && sonuc.ayrinti !== SAYFA_OTESI && sonuc.ayrinti !== IKI_KEZ_400 && sonuc.ayrinti !== BULTEN_400;

/** `zaman_asimi`nın ayrıntısı: kaynak son bir dakikada yanıt vermediği için arşiv yedeği olan bu istek `KISA_BEKLEME_MS`den çok beklenmedi (`bekci.ts`). */
export const KISA_BEKLENDI = "kisa_beklendi";
/** İsteğin siteye gittiği andan sayılır; sağlam kaynağın yanıtı birkaç saniyedir. */
export const KISA_BEKLEME_MS = 8_000;

/** Kaynak yanıt veremiyor mu: istek zaman aşımına uğradı ya da kaynak kendi arızasını bildirdi. İkisi de devreyi açmaz; aynı kaynağa hemen yeniden sormak yalnız bekletir. */
export const yanitsizMi = (sonuc: CagriDurumu): boolean => !sonuc.tamam && (sonuc.sebep === "zaman_asimi" || sonuc.ayrinti === KAYNAK_ARIZASI);

/** Bekçiye ulaşılamadı ya da bekçinin içinde hata oldu. Kaynak adı taşımaz (hangisi olduğu `ayrinti.<kaynak>` notundadır): birkaç kaynak düşse de zarfa bir kez yazılır. */
const KAPI_GECICI_NOTU = "kapının geçici iç hatası, kaynakla ilgili değil; biraz sonra yeniden deneyin";
/** Kaynağın kendi arızasının ve kısa bekleyişin sözü, öbür sonuçlarda `null`: ajan bunları kendi sorgusunun ya da kapının hatası, «kayıt yok» ya da kaynağın son sözü sanmasın. */
export const YOKLUK_DEGIL = "kaydın olmadığını göstermez, biraz sonra yeniden deneyin";
export function yanitsizlikNotu(kaynak: string, { ayrinti }: CagriDurumu): string | null {
  if (ayrinti === "bekci_rpc" || ayrinti === "bekci_ic_hata") return KAPI_GECICI_NOTU;
  if (ayrinti === KAYNAK_ARIZASI) return `${kaynak}: kaynağın kendi sunucusu hata veriyor, sizin sorgunuzla ilgisi yok; ${YOKLUK_DEGIL}`;
  if (ayrinti === KISA_BEKLENDI) return `${kaynak}: az önce yanıt vermedi, en çok ${KISA_BEKLEME_MS / 1000} saniye beklendi; ${YOKLUK_DEGIL}`;
  return null;
}

const kaynaklar: BekciManifestleri["kaynaklar"] = manifestler.kaynaklar;
/** Reddin beklenecek süresi: jeton kovası olmayan kaynakta sayı uydurulmaz. */
const bekleyis = (kaynak: string): string => (kaynaklar[kaynak]?.hiz.jeton ? `yaklaşık ${BEKLEME_AZAMI_MS / 1000} sn` : "kısa süre");

/**
 * Bekçinin reddinde zarfa yazılan tek cümle: ne doldu ve ne zaman yeniden denenmeli; ret yoksa `null`. Süre bekletme sınırıdır (`BEKLEME_AZAMI_MS`): `jeton_yok`, önde en az o kadarlık iş var
 * demektir (dolu sıra da 3,5 sn aralıkla ona yakın sürer); erken dönen istek ya yine reddedilir ya da o işlerin arkasında bekler. Jeton kovası olmayan kaynakta bu sınır uygulanmaz: sayı uydurulmaz.
 * `istek_payi`nde beklenecek bir şey yoktur: pay çağrınındır, sonraki çağrı yeni payla başlar.
 * Kaynağın kendi arızası ve kısa bekleyiş (`yanitsizlikNotu`) ret değildir ama aynı yerden anlatılır.
 */
export function bekciReddiNotu(kaynak: string, sonuc: CagriDurumu): string | null {
  const kod = bekciReddi(sonuc);
  if (kod === null) return yanitsizlikNotu(kaynak, sonuc);
  if (kod === "istek_payi") return `${kaynak}: bu toplu çağrının istek payı doldu; iş kalanlar alanında, hemen yeniden gönderilebilir`;
  const dolan = kod === "jeton_yok" ? "arama ve karar okuma sınırı" : "istek sırası";
  return `${kaynak}: ${dolan} bütün kullanıcılar için ortaktır, şu an doludur; ${bekleyis(kaynak)} sonra yeniden deneyin`;
}

/** Canlı karar araması ve okuması bu kaynağın ortak jetonunu harcar (`sources/bedesten.yaml`). */
const KARAR_KAYNAGI = "bedesten";
/** Konu aramasında (Tur 31): koşut ajanlar ortak sınırı birbirine doldurur. Numarayla arama ancak iki numara birlikteyken ve karar arşivde kesin bulununca canlıya sormaz (`federasyon.ts: arsivTekBasinaYeter`). */
const KONUYU_SIRAYA_KOY = "Koşut ajanlar konu arıyorsa aramaları sıraya koyun; esas ve karar numarası birlikte yazılan arama, karar arşivde kesin bulunursa bu sınırı harcamaz";
/** Zarfın notlarına göre (`ayrinti.<kaynak>: <kod>`) karar isteği ortak sınıra mı takıldı? Toplu çağrının kendi payı (`istek_payi`) ve kaynağın 429'u sayılmaz. */
export const kararSiniriDoluMu = (notlar: readonly string[]): boolean => (["jeton_yok", "kuyruk_dolu"] satisfies BekciReddi[]).some((kod) => notlar.includes(`ayrinti.${KARAR_KAYNAGI}: ${kod}`));

/**
 * Canlı karar araması ortak sınıra takıldıysa `karar_ara`nın ek notu, takılmadıysa `null`: ajan boş ya da yalnız arşivden gelen yanıtı «bu konuda karar yok» diye okumasın. Arşiv konu aramasında canlının yerine
 * geçmez (sözü yalnız daha önce açılmış kararlarda arar), oraya yollanmaz; esas ya da karar numarası (`numarayla`) bütün arşivde aranır, bu yanıtta aranmadıysa (`arsivOner`) beklemeden sorulabilir.
 * `canlidan`: yanıtta canlı aramanın verdiği karar var (konunun yalnız ikinci isteği reddedildi ya da öbür kaynak yanıt verdi): arama yarımdır. `arsivden`: yanıtta arşivin verdiği karar var.
 */
export function kararReddiNotu(notlar: readonly string[], { numarayla, sonucVar, canlidan, arsivden, arsivOner }: { numarayla: boolean; sonucVar: boolean; canlidan: boolean; arsivden: boolean; arsivOner: boolean }): string | null {
  if (!kararSiniriDoluMu(notlar)) return null;
  const not = `canlı karar araması ${canlidan ? "yarım kaldı" : "yapılamadı"}: bu ${numarayla ? "numarayla" : "konuda"} ${sonucVar ? "başka " : ""}karar olup olmadığı BİLİNMİYOR; ${bekleyis(KARAR_KAYNAGI)} sonra aynı çağrıyı yineleyin`;
  if (numarayla) return arsivOner ? `${not} ya da beklemeden nereden: "arsiv" ile sorun: arşivin son gününden eski karar orada bulunabilir` : not;
  return `${arsivden ? `${not}; arşivden gelenler yalnız daha önce açılmış kararlardır, canlı aramanın yerine geçmez` : not}. ${KONUYU_SIRAYA_KOY}`;
}
