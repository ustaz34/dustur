// Ayrı derlenen geçmiş modülünün (`araclar/tarihce-modulu.ts`) kapıdan aldığı işlevler. İçe aktarılsalardı zod ve arşiv katmanı ikinci kez pakete girer, `GirdiHatasi` da başka bir sınıf olurdu (`instanceof` tutmazdı).

import type { TarihceOrtak } from "../araclar/gecmis-modulu";

export let kapi: TarihceOrtak;
export const kur = (ortak: TarihceOrtak): void => {
  kapi = ortak;
};
