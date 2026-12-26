import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// İki proje:
// - "node": Task 1–10'un testleri (sözleşme, manifest üretimi, ölçüm). Düz Node ortamı; dosya sistemi ve alt süreç kullanır.
// - "workers": kapı iskeleti (Task 11 ve sonrası). Workers çalışma zamanında (Miniflare) koşar; ağ yok, Cloudflare hesabı yok.
//   `@cloudflare/vitest-pool-workers` adı kullanımdan kalktı ve vitest 5'i desteklemiyor; yerine geçen paket
//   `@cloudflare/vitest-plugin`'dir (aynı havuz, `cloudflareTest` eklentisi).
//
// Adlandırma kuralı: Workers çalışma zamanında koşacak testler `test/**/*.workers.test.ts` dosyalarıdır
// (örn. test/iskelet.workers.test.ts); diğer her `test/**/*.test.ts` Node'da koşar. Yeni kapı testi
// eklerken dosya adının `.workers.test.ts` ile bitmesi yeter, bu dosya değişmez.
const WORKERS_TESTLERI = "test/**/*.workers.test.ts";

// Workers projesi izlenen `wrangler.jsonc`'yi aynen kullanır (Durable Object'ler, KV, R2, D1, Queues, vars, uyumluluk). Kaynak çağrıları kapı içinde yapılır ve testlerde sahte
// çağırıcı/adaptör ya da sahte `fetch` kullanılır; uzak (Cloudflare hesabına giden) bağlama yoktur. Arşiv D1'leri yerel (Miniflare) kurulur ve göçleri uygulanır;
// Workers AI ve Vectorize testte yoktur (aşağıda `remoteBindings: false`): arşiv kodu onlara yalnız `ArsivBaglami` dikişlerinden ulaşır, testler sahtelerini verir.
const GATEWAY = dirname(fileURLToPath(import.meta.url));

// Testlerin sahte bağlamaları. Gerçek değer değildir: sır yok, gerçek alan adı yok.
// `.invalid` RFC 6761 gereği hiçbir zaman çözümlenmez; Access JWKS'i testte yine de yalnız sahte fetch'ten gelir.
const TEST_BAGLAMALARI = {
  ORTAM: "gelistirme",
  GELISTIRME_API_ANAHTARI: "test-gelistirme-anahtari-yalniz-testte-gecerli",
  SAHIP_EPOSTA: "sahip@ornek.test",
  ACCESS_TAKIM_ALANI: "takim.access.invalid",
  ACCESS_AUD: "test-access-aud-0123456789abcdef",
  MCP_RESOURCE: "https://hukuk.test/mcp",
  // Görev 12a: kapı arşivi (`karar_ara`/`karar_getir`) `env`de ARSIV_SICAK varsa VARSAYILAN açar ve gömme `arsivBaglami(env)` ile Workers AI'a gider. Testte AI uzak bağlamadır (Cloudflare hesabı, olası ücret):
  // kimlik boşken `embed` AI'a HİÇ dokunmadan `ai_gateway_yapilandirilmamis` fırlatır (kapalı başarısız; arşiv kolu `arsiv_kolu_hata/…` uyarısıyla düşer, canlı yol bozulmaz).
  AI_GATEWAY_KIMLIGI: "",
};

// Yük altında kararlılık (yeniden inceleme 1, N-7c). Tam paket (100+ dosya; workers projesinde dosya başına bir workerd süreci) varsayılan işçi sayısıyla (çekirdek - 1) makineyi doyuruyor ve işini doğru yapan
// testler 5 sn'lik varsayılan süreyi aşıyordu. İki ayar:
//   - `maxWorkers: "50%"`: çekirdeklerin yarısı (workerd kendi iş parçacıklarını da kullanır).
//   - `testTimeout`/`hookTimeout` 30 sn: bu süre yalnız ASILI KALMA korumasıdır, performans ölçütü DEĞİLDİR. Süre ölçen testlerin kendi `toBeLessThan(...)` eşikleri vardır ve bu ayardan etkilenmez;
//     daha uzun iş yapan testler sürelerini kendileri yazar. Proje ayarları kökten devralınmadığı için her projeye ayrıca verilir.
const SURELER = { testTimeout: 30_000, hookTimeout: 30_000 };

export default defineConfig({
  test: {
    maxWorkers: "50%",
    // Dosya önbelleği KAPALI kalır (vitest 5.1.2, @cloudflare/vitest-plugin 1.13.0). Açıkken tam koşuda workers dosyalarının çoğu çöker: Linux'ta «WebSocket … Message is too large», Windows'ta yalnız
    // «Worker exited unexpectedly». Tek dosya koşusunda görünmez. 26 Aralık 2026'da temiz kopyada ölçüldü: açıkken 73 dosyanın 58'i. Yükseltmeden sonra açmak isterseniz tam koşuyla deneyin.
    fsModuleCache: false,
    projects: [
      {
        test: {
          name: "node",
          ...SURELER,
          environment: "node",
          include: ["test/**/*.test.ts"],
          exclude: [WORKERS_TESTLERI],
        },
      },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: join(GATEWAY, "wrangler.jsonc") },
            // `remoteBindings: false` ŞART: yoksa eklenti `ai` ve `vectorize` için uzak oturum açmaya çalışır (Cloudflare hesabı, olası ücret). Bu bağlamalar Miniflare'de yerel çalışmaz.
            // Arşiv kodu bu iki hizmete yalnız `ArsivBaglami` dikişlerinden (embed, vektor) ulaşır; testler sahtelerini verir.
            remoteBindings: false,
            miniflare: {
              bindings: {
                ...TEST_BAGLAMALARI,
                // D1 göçleri Node tarafında okunur ve bağlama olarak geçilir; test/yardimci/arsiv-gocleri.ts her test dosyasından önce uygular.
                ARSIV_SICAK_GOCLERI: await readD1Migrations({ projectPath: GATEWAY, migrationsDir: "migrations/arsiv_sicak" }),
                ARSIV_SOGUK_GOCLERI: await readD1Migrations({ projectPath: GATEWAY, migrationsDir: "migrations/arsiv_soguk" }),
              },
            },
          })),
        ],
        test: {
          name: "workers",
          ...SURELER,
          include: [WORKERS_TESTLERI],
          setupFiles: ["test/yardimci/arsiv-gocleri.ts"],
        },
      },
    ],
  },
});
