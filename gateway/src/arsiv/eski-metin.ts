// Yönetmelik ve tebliğde arşivdeki metin gelen metinden yeni olabilir: Bedesten bu türleri güncel tutmuyor (`guncel-metin.ts`), mevzuat.gov.tr'ye ulaşılamayan okuma onun eski metnini getirir.
// Gece takibi (`takip.ts`) ile arşiv kuyruğu (`kuyruk.ts`) yazmadan önce aynı kurala sorar. Öbür türlerin yolu değişmez: onlarda bu modül çağrılmaz.

import { sonDegisiklik } from "../araclar/metin-tarihi";
import type { ArsivBaglami } from "./baglam";

/** Arşivdeki kaydın metninin geldiği kaynak ve ham özeti (birincil anahtarla tek satır). */
export type ArsivKaydi = { kaynak: string; ham_sha256: string | null };
export const arsivKaydi = (ab: ArsivBaglami, kimlik: string): Promise<ArsivKaydi | null> => ab.env.ARSIV_SICAK.prepare("SELECT kaynak, ham_sha256 FROM belge WHERE kimlik = ?1").bind(kimlik).first<ArsivKaydi>();

type Metin = { kaynak: string; metin: string };

/**
 * Arşivdeki metin yerinde kalmalı mı? Ölçü, metne işlenmiş son değişikliğin günüdür (`sonDegisiklik`); notu olmayan metin, notu olandan eskidir. Gelen daha eskiyse kalır. Aralarında gün farkı yoksa yalnız
 * mevzuat.gov.tr'den alınmış metin Bedesten'inkine karşı kalır. `bugun`: `YYYY-AA-GG`.
 */
export function arsivdekiKalir(gelen: Metin, arsivdeki: Metin, bugun: string): boolean {
  const [g, a] = [gelen, arsivdeki].map(({ metin }) => sonDegisiklik(metin, bugun)?.tarih ?? "") as [string, string];
  return g < a || (g === a && arsivdeki.kaynak === "mevzuat_gov" && gelen.kaynak === "bedesten");
}
