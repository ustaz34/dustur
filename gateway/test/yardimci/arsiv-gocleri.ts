// Her Workers test dosyasından önce arşiv D1 göçlerini (migrations/arsiv_sicak, migrations/arsiv_soguk) yerel D1'lere uygular.
// Göç listeleri vitest.config.ts'te Node tarafında okunur ve `ARSIV_SICAK_GOCLERI` / `ARSIV_SOGUK_GOCLERI` bağlamaları olarak gelir.
// `applyD1Migrations` uygulanmış göçleri atlar: tekrar çalışması zararsızdır.

import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";

const gocler = env as unknown as {
  ARSIV_SICAK_GOCLERI: D1Migration[];
  ARSIV_SOGUK_GOCLERI: D1Migration[];
};

await applyD1Migrations(env.ARSIV_SICAK, gocler.ARSIV_SICAK_GOCLERI);
await applyD1Migrations(env.ARSIV_SOGUK, gocler.ARSIV_SOGUK_GOCLERI);
