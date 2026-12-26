// Üretilen manifest paketi (`npm run manifest`, Task 2). Çalışma zamanında yalnız okunur.
//
// Açılışta gerekir, bu yüzden öbür gömülü JSON'lardan farklı olarak yüklenirken ayrıştırılır: metni ayrıştırmak aynı nesneyi betikte JS olarak derlemekten kısa sürer (≈0,8 ms'ye karşı ≈3,7 ms).

import { gomuluJson } from "./gomulu-json";
import type manifestlerTipi from "./uretilen/manifestler.json";
import manifestlerJson from "./uretilen/manifestler.json?raw";

/** `src/uretilen/manifestler.json`'un tipi. */
export type Manifestler = typeof manifestlerTipi;

export const manifestler: Manifestler = gomuluJson<Manifestler>(manifestlerJson)();

/** Tek bir kaynağın manifesti (`kaynaklar.<kimlik>`). `src/kaynak/istemci.ts` yalnız `kimlik`, `kova`, `izinli_hostlar`, `hiz` ve `devre_kesici_sn` alanlarını kullanır. */
export type KaynakManifesti = Manifestler["kaynaklar"][keyof Manifestler["kaynaklar"]];
