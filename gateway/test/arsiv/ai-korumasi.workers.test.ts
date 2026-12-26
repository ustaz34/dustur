// Test ortamının GERÇEK Workers AI'a gidemediğini kanıtlayan kanarya (Görev 12a düzeltme turu 1, M6).
//
// Arşiv kolu karar araçlarının ana grafiğine girdiğinden (`ara.ts` → `baglam.ts`), `env.AI` bağlaması "AI bindings always access remote resources" uyarısındaki gibi UZAKTIR ve çağrılırsa para harcar.
// Koruma `vitest.config.ts`te: `AI_GATEWAY_KIMLIGI: ""` → `arsivBaglami(env).embed` Gateway kimliği yokken `AI.run`a HİÇ gitmeden `ai_gateway_yapilandirilmamis` ile düşer (kapalı başarısız).
// Bu test koruma kalkarsa (yapılandırma değişir, biri kimliği doldurur) testlerin sessizce gerçek AI'a gitmesi yerine KIRMIZI olur.

import { env } from "cloudflare:workers";
import { afterEach, expect, test, vi } from "vitest";

import { arsivBaglami } from "../../src/arsiv/baglam";

afterEach(() => vi.restoreAllMocks());

test("test ortamı gerçek Workers AI'a gidemez: AI_GATEWAY_KIMLIGI boş, embed kapalı başarısız, AI.run hiç çağrılmaz", async () => {
  const run = vi.spyOn(env.AI as unknown as { run: (...a: unknown[]) => unknown }, "run").mockImplementation(async () => {
    throw new Error("AI.run çağrıldı: test ortamı gerçek AI'a ulaşıyor");
  });
  expect(env.AI_GATEWAY_KIMLIGI).toBe("");
  await expect(arsivBaglami(env).embed(["x"])).rejects.toThrow("ai_gateway_yapilandirilmamis");
  expect(run).not.toHaveBeenCalled();
});
