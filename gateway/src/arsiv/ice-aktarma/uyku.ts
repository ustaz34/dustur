// İçe aktarma Workflow'larının ortak uykusu (`korpus.ts`, `mevzuat-tohum.ts`): aylık D1 yazma hakkı dolunca bir sonraki dönem başına dek beklenir.

import type { WorkflowStep } from "cloudflare:workers";

import type { ArsivBaglami } from "../baglam";

/**
 * `devam` anına dek uyur. An zaten geçmişse uyumadan döner: `sleepUntil` geçmiş bir an için hata verir. Bu, kota dönem sınırından hemen önce dolup durum yazımı sınırdan sonra bitince olur; yerel motor,
 * uyanıp yeniden oynatılan örneğin uykusunu da böyle reddeder. An gelmemişse hatanın nedeni başkadır ve olduğu gibi yükselir.
 * Saat adım dışında yalnız bu hata yolunda okunur: geçmiş an geçmiş kalır, yeniden oynatmada karar değişmez.
 */
export async function devamaDekUyu(ab: ArsivBaglami, step: WorkflowStep, ad: string, devam: Date): Promise<void> {
  try {
    await step.sleepUntil(ad, devam);
  } catch (hata) {
    if (ab.saat().getTime() >= devam.getTime()) return;
    throw hata;
  }
}
