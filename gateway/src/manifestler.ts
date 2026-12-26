// Üretilen manifest paketi (`npm run manifest`, Task 2). Çalışma zamanında yalnız okunur.

import manifestlerJson from "./uretilen/manifestler.json";

/** `src/uretilen/manifestler.json`'un tipi. */
export type Manifestler = typeof manifestlerJson;

export const manifestler: Manifestler = manifestlerJson;

/** Tek bir kaynağın manifesti (`kaynaklar.<kimlik>`). `src/kaynak/istemci.ts` yalnız `kimlik`, `kova`, `izinli_hostlar`, `hiz` ve `devre_kesici_sn` alanlarını kullanır. */
export type KaynakManifesti = Manifestler["kaynaklar"][keyof Manifestler["kaynaklar"]];
