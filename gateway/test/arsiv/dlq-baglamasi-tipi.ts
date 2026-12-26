// Derleme zamanı denetimi (`tsc --noEmit`; vitest bu dosyayı koşturmaz): DLQ üretici bağlaması `Env`de YALNIZ `metrics()` açar (M-4, Task 13 incelemesi).
// `@ts-expect-error` satırları bağlamaya `send`/`sendBatch` eklenirse (ör. `Pick` kalkıp `Queue<…>` olursa) "kullanılmamış @ts-expect-error" hatasıyla derlemeyi düşürür.
// Çalışma zamanı koruması: `dagitim-yapilandirma.test.ts` (bağlama adı yalnız `env.ts` ve `arsiv/saglik.ts`'te geçer).
import type { Env } from "../../src/env";

declare const env: Env;

export const metrikler: Promise<QueueMetrics> = env.ARSIV_KUYRUK_OLU.metrics();
// @ts-expect-error DLQ üretici bağlaması ileti göndermez
export const gonder = env.ARSIV_KUYRUK_OLU.send(null as never);
// @ts-expect-error DLQ üretici bağlaması ileti göndermez
export const topluGonder = env.ARSIV_KUYRUK_OLU.sendBatch([] as never);
