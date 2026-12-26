import type { Env } from "../env";
import type { FederasyonBaglami } from "../federasyon";
import type { Manifestler } from "../manifestler";

/**
 * Araçların ihtiyaç duyduğu çalışma zamanı bağlamı. Üretimde yalnız `env`, `manifestler` ve `arkaPlan` (`ctx.waitUntil`) verilir; `bekci` ve `saat`
 * testlerin dikişidir (`FederasyonBaglami`). `FederasyonBaglami`na atanabilir olması federasyon testinde denetlenir.
 */
export type AracBaglami = { env: Env; manifestler: Manifestler } & Pick<FederasyonBaglami, "bekci" | "saat" | "arkaPlan" | "arsiv">;
