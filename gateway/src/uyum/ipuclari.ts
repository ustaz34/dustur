// Katalog dışı işaretçilerin arama ipuçları (uyum katmanı spec §5.5): `kurallar/siniflandirma/arama-ipuclari.yaml` → `kurallar.json` `siniflandirma.arama_ipuclari`.
//
// Bir `kapsam_disi` konusu (proje profili alanı ya da motorun yanıtlayamadığı soru) bu tabloda varsa, `mevzuat_ara`ya `ifade` (+ isteğe bağlı `tur`) ile sorulur ve ilk
// birkaç künye "doğrulanmamış işaretçi" olarak döner. Tablo kapalı bir eşlemedir: konu yoksa işaretçi aranmaz.
// Saf modül: ağ yok, kayıt yok. Şeması `contract/schemas/siniflandirma.schema.json` (`$defs/AramaIpucu`) ile eşdeğerdir (test/uyum/ipuclari.test.ts).

import { z } from "zod";

import { SORULAR } from "./motor";
import { PROFIL_ALANLARI } from "./tipler";

/** `kapsam_disi` maddesi olabilecek her şey: profil alanları + motorun sorular[] sözlüğü. `siniflandirma.schema.json` `$defs/AramaKonusu` ile aynı liste (testle denetlenir). */
export const ARAMA_KONULARI = [...PROFIL_ALANLARI, ...SORULAR] as const;
export type AramaKonusu = (typeof ARAMA_KONULARI)[number];

/**
 * İşaretçi araması için konu ÖNCELİĞİ (ilgi sırası; başta olan önce aranır, en çok 3 farklı arama yapılır). Kişisel veri (KVKK) ve yurt dışı aktarım en başta: çoğu proje
 * için boş katalogda tek işe yarar ipucu onlardır. Alfabetik sıra DEĞİLDİR. Her `ARAMA_KONULARI` üyesi tam bir kez yer alır (testle denetlenir; yeni konu eklenince buraya da).
 */
export const ARAMA_ONCELIGI: readonly AramaKonusu[] = [
  "kisisel_veri",
  "ozel_nitelikli_veri",
  "yurt_disi_aktarim",
  "yurt_ici_aktarim",
  "aktarim_dayanagi",
  "sunucu_ulkeleri",
  "veri_nerede_durabilir",
  "ne_kadar_saklanir", // kapsam_disi'na hiç girmez: arama başlatmaz
  "odeme_alma",
  "odeme_hizmeti_sunma",
  "elektronik_para_ihraci",
  "elektronik_ticaret",
  "abonelik_modeli",
  "ticari_ileti",
  "cocuk_kullanici",
  "log_tutma",
  "kamu_kurumu_musterisi",
  "kullanici_ulkeleri",
  "veri_isleme_rolu",
  "isleme_sartlari",
  "b2c_satis",
  "aracilik_hizmeti",
  "internet_hizmet_rolleri",
  "dijital_icerik",
  "aktarim_kurul_izni",
  "banka_hizmet_saglayicisi",
  "kritik_altyapi",
  "siber_guvenlik_urun_hizmeti_sunma",
  "sektor",
  "isletme_turu",
  "calisan_sayisi",
  "yillik_bilanco_tl",
];

/** Konunun öncelik sırası (küçük = önce); listede olmayan konu en sona. */
export const aramaSirasi = (konu: string): number => {
  const i = (ARAMA_ONCELIGI as readonly string[]).indexOf(konu);
  return i === -1 ? ARAMA_ONCELIGI.length : i;
};

/** `mevzuat_ara` ifade sınırı (`MevzuatAraGirdisi`: 2–250 karakter). */
export const ARAMA_IFADE_AZAMI = 250;
export const ARAMA_TUR_AZAMI = 40;

export const AramaIpucu = z.strictObject({
  konu: z.enum(ARAMA_KONULARI),
  ifade: z.string().min(2).max(ARAMA_IFADE_AZAMI),
  tur: z.string().min(1).max(ARAMA_TUR_AZAMI).optional(),
});
export type AramaIpucu = z.infer<typeof AramaIpucu>;

/**
 * Derlenmiş katalogdaki (`kurallar.json`) `siniflandirma.arama_ipuclari`. Alan yoksa (arama ipucu dosyası olmayan eski katalog) boş liste döner: hiçbir konu için işaretçi
 * aranmaz. Alan VARSA ama bozuksa ZodError fırlatır (derleyici zaten doğrular; bozuk tablo sessizce yok sayılmaz).
 */
export function katalogAramaIpuclari(katalog: unknown): AramaIpucu[] {
  const ham = z.object({ siniflandirma: z.object({ arama_ipuclari: z.array(AramaIpucu).optional() }).optional() }).parse(katalog);
  return ham.siniflandirma?.arama_ipuclari ?? [];
}

/** Tablodaki ipucunu konuya göre bulur. */
export function konuIpucu(ipuclari: readonly AramaIpucu[], konu: string): AramaIpucu | undefined {
  return ipuclari.find((i) => i.konu === konu);
}
