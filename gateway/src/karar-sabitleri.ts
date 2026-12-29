// `karar_ara` süzgeç sabitleri: federasyon (`federasyon.ts`: girdi şeması, yönlendirme) ve arşiv kolu (`arsiv/karar-kolu.ts`: sonuç süzgeci) AYNI kümeleri kullanır.
// Tek kaynak burasıdır (Görev 12a düzeltme turu 1, M4); iki modülde kopya tutulmaz.

export const MAHKEME_DUZEYLERI = ["ilk_derece", "istinaf", "yuksek_yargi", "anayasa", "uyusmazlik", "aihm"] as const;
export type MahkemeDuzeyi = (typeof MAHKEME_DUZEYLERI)[number];
/** Tek mahkemenin düzeyleri: kararları hukuk, ceza, idare diye ayrılmaz. `alan` süzgeci bunlara uygulanmaz, yazılsa da sorgulanırlar. */
export const ALANSIZ_DUZEYLER: readonly MahkemeDuzeyi[] = ["anayasa", "uyusmazlik", "aihm"];
export const ALANLAR = ["hukuk", "ceza", "idare"] as const;
/**
 * `mahkeme_duzeyi` verilmezse yalnız yüksek yargı (Yargıtay ve Danıştay) aranır (22 Aralık 2026): Bedesten sonuçları yalnız karar tarihine göre sıralar, ilk derece ve istinaf kararları ilk sayfaları doldurup içtihadı gizliyordu.
 * `anayasa` ve `uyusmazlik` yalnız açıkça istenirse sorgulanır.
 */
export const VARSAYILAN_DUZEYLER: readonly MahkemeDuzeyi[] = ["yuksek_yargi"];
/** `mahkeme_duzeyi` verilmedi ama karşılığı ilk derece ya da istinafta olabilecek bir süzgeç var (`federasyon.ts` `aranacakDuzeyler`): varsayılan onu boşa çıkarmasın. */
export const SUZGECLI_DUZEYLER: readonly MahkemeDuzeyi[] = ["yuksek_yargi", "istinaf", "ilk_derece"];
/**
 * `alan` verilmezse alan süzgeci yoktur (22 Aralık 2026): gizli `hukuk` varsayılanı ceza dairelerini sayfadan sonradan eliyor, Danıştay'ı hiç getirmiyor ve ajan bunu yalnız nottan öğreniyordu.
 * Eksik alanın bildirimi alan yazılıp yazılmadığına bakar (`federasyon.ts` `yonlendirmeDetayi`).
 */
export const VARSAYILAN_ALANLAR: readonly string[] = ALANLAR;

type DurumluManifestler = { readonly kaynaklar: object };
/** Uyuşmazlık Mahkemesi kaynağının manifestteki hâli. `yalniz_kunye` (`metin: yok`): arama çalışır, kararın belgesi istenmez, metni hiçbir yoldan verilmez (`docs/izinler/uyusmazlik-2026-12-25.md` §6). */
export type UyusmazlikHali = "acik" | "yalniz_kunye" | "kapali";
export function uyusmazlikHali(m: DurumluManifestler): UyusmazlikHali {
  const kaynak = (m.kaynaklar as Record<string, { durum: string; metin?: string | null } | undefined>)["uyusmazlik"];
  return kaynak?.durum !== "aktif" ? "kapali" : kaynak.metin === "yok" ? "yalniz_kunye" : "acik";
}
export const uyusmazlikEtkinMi = (m: DurumluManifestler): boolean => uyusmazlikHali(m) !== "kapali";
/** Araç açıklamalarında, yönergede ve kimlik iletisinde Uyuşmazlık Mahkemesi'ni anan sözler (`acik` hâliyle yazılıdır): ajan kapalı kaynağa gönderilmez, metni verilmeyen kaynaktan metin beklemez. */
const UYUSMAZLIK_SOZLERI: readonly Readonly<Record<UyusmazlikHali, string>>[] = [
  { acik: ", AYM ve Uyuşmazlık Mahkemesi mahkeme_duzeyi", yalniz_kunye: ", AYM ve Uyuşmazlık Mahkemesi mahkeme_duzeyi", kapali: " ve AYM mahkeme_duzeyi" },
  { acik: ", uyusmazlik (Uyuşmazlık Mahkemesi) de", yalniz_kunye: ", uyusmazlik (Uyuşmazlık Mahkemesi; metni verilmez) de", kapali: "" },
  { acik: ", uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>]", yalniz_kunye: ", uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>] (yalnız künye)", kapali: "" },
  // Yönergede yer kalmadı (2.048 karakter): metnin verilmediğini alanın açıklaması ve yanıtın notu söyler.
  { acik: ', ["anayasa"] ya da ["uyusmazlik"]', yalniz_kunye: ', ["anayasa"] ya da ["uyusmazlik"]', kapali: ' ya da ["anayasa"]' },
];
/** AİHM'i (`sources/hudoc.yaml`) anan sözler; kaynak etkin değilken metinlerden çıkarılır. */
export const AIHM_SOZU = {
  yonerge: ' AİHM (insan hakları): ["aihm"].',
  ara: "AİHM (insan hakları, ifade özgürlüğü, adil yargılanma, mülkiyet) mahkeme_duzeyi aihm ile istenir. ",
  duzey: " aihm: AİHM (insan hakları, ifade özgürlüğü, adil yargılanma, mülkiyet); yalnız bu düzeyle esas_no başvuru numarasıdır (61496/08), Türkçe metin yoksa İngilizce/Fransızca gelir.",
  getir: "AİHM kararı da okunur (canlı). ",
  kimlik: " AİHM: hudoc:<itemid>, itemid ya da HUDOC adresi.",
} as const;
export const aihmEtkinMi = (m: DurumluManifestler): boolean => (m.kaynaklar as Record<string, { durum: string } | undefined>)["hudoc"]?.durum === "aktif";
export function duzeyMetni(m: DurumluManifestler, metin: string): string {
  const hal = uyusmazlikHali(m);
  return UYUSMAZLIK_SOZLERI.reduce((s, soz) => s.replace(soz.acik, soz[hal]), aihmEtkinMi(m) ? metin : Object.values(AIHM_SOZU).reduce((s, soz) => s.replace(soz, ""), metin));
}
