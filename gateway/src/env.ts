// Kapı Worker'ının ortam tipi (Task 11). Gerçek değerler: wrangler.jsonc `vars` (sır olmayanlar),
// gateway/.dev.vars ya da `wrangler secret put` (sırlar). Bkz. wrangler.jsonc üstündeki açıklama.

import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

import type { ArsivMesaji } from "./arsiv/tipler";
import type { KovaBekcisi } from "./bekci";

export interface Env {
  // --- bağlamalar ---
  /** `McpAgent.serve("/mcp")` bu adla arar. Sınıf: `HukukMCP`. */
  MCP_OBJECT: DurableObjectNamespace;
  /** Kova bekçisi (tek uçuş, hız, kuyruk, devre kesici). Sınıf: `KovaBekcisi` (bekci.ts); kimlik her zaman `idFromName(manifest.kova)`. */
  BEKCI: DurableObjectNamespace<KovaBekcisi>;
  /** Ham belge arşivi. */
  HAM: R2Bucket;
  /** OAuth istemcileri, yetkilendirme kodları ve belirteçler. */
  OAUTH_KV: KVNamespace;
  /** Künye önbelleği. */
  KUNYE_KV: KVNamespace;

  /**
   * Kimlik doğrulamasız OAuth uçları (`/oauth/register`, `/oauth/token`) için IP başına hız sınırı (Workers `ratelimit` bağlaması; wrangler.jsonc `ratelimits`, 10 istek / 60 sn; ek ücret yok).
   * İsteğe bağlı: bağlama yoksa (yerel/test) sınır uygulanmaz (`src/index.ts` `oauthHizSiniri`). Bağlama çağrısı hata verirse istek yine geçer (günlüğe yalnız sabit satır).
   * Yayımlanan kapıda (istek `cf-connecting-ip` taşır) yokluğu bir YAPILANDIRMA HATASIDIR: isolate başına bir kez sabit `hiz_siniri_baglamasi_yok` satırı yazılır (bayat `wrangler.yerel.jsonc`; `npm run yapilandirma-esitligi`).
   */
  OAUTH_HIZ_SINIRI?: RateLimit;

  // --- arşiv temeli (Aşama 2 / Alt proje 1; src/arsiv/, spec docs/superpowers/specs/2026-12-20-arsiv-temeli-design.md) ---
  /** Sıcak katman: belge, parça, FTS5, kota sayaçları, iş durumu (migrations/arsiv_sicak). */
  ARSIV_SICAK: D1Database;
  /** Soğuk katman: korpus künyesi ve içe aktarma ilerlemesi (migrations/arsiv_soguk). */
  ARSIV_SOGUK: D1Database;
  /**
   * Anlam araması endeksi (256 boyut, kosinüs; `VEKTOR_BOYUTU`). Vectorize v2 tipi (`Vectorize`): `upsert`/`insert`/`deleteByIds` `{ mutationId }` döner (asenkron mutasyon), sayı ya da kimlik DÖNMEZ.
   * Testte gerçeği yoktur: `ArsivBaglami.vektor` dikişinden sahte verilir.
   */
  ARSIV_VEKTOR: Vectorize;
  /** Workers AI (gömme). Çağrılar AI Gateway `AI_GATEWAY_KIMLIGI` üzerinden gider; testte gerçeği yoktur (`ArsivBaglami.embed`). */
  AI: Ai;
  /** Read-through arşivleme kuyruğu (`ustaz-arsiv-ici`; DLQ `ustaz-arsiv-ici-olu`, `max_retries: 3`). Üretici: federasyon/mevzuat ham yazma noktaları ve gece Cron'u; tüketici: `queue` işleyicisi (`arsiv/kuyruk.ts`). */
  ARSIV_KUYRUK: Queue<ArsivMesaji>;
  /**
   * Ölü mektup kuyruğunun (`ustaz-arsiv-ici-olu`) ÜRETİCİ bağlaması: yalnız `metrics()` ile bekleyen ileti sayısını okumak içindir (`kaynak_saglik` arşiv bölümü, `arsiv/saglik.ts`); hiçbir kod buraya ileti göndermez.
   * Tip bunu zorlar: `send`/`sendBatch` tipte YOKTUR (`test/arsiv/dlq-baglamasi-tipi.ts`); bağlama adının geçtiği dosyalar da testle sınırlıdır (`dagitim-yapilandirma.test.ts`).
   * DLQ'nun tüketicisi yoktur (iletiler bekler). Bağlama yoksa ya da çağrı düşerse `kaynak_saglik` `dlq: null` + not verir (uydurma 0 yok).
   */
  ARSIV_KUYRUK_OLU: Pick<Queue<ArsivMesaji>, "metrics">;
  /** Soğuk katman metin paketleri (gzip üyeleri; kova `loop-hukuk-arsiv`). */
  ARSIV_PAKET: R2Bucket;
  /** TLS köprüsü Worker'ına servis bağlaması (kvkk.gov.tr gibi ara sertifikasız siteler; src/kaynak/kopru.ts). İsteğe bağlı: yoksa `egress: kap` kaynakları açık hata verir (`ayristirma/kopru_yok`). */
  TLS_KOPRUSU?: Fetcher;
  /** Bildirim Worker'ının RPC girişi (`kaplar/bildirim` `ProjeTakip`; işlemleri `yuz.ts` `RpcIslemleri`). İsteğe bağlı: yoksa `proje_takip` Worker'ın kurulu olmadığını söyler (`araclar/proje-takip-govde.ts`). */
  BILDIRIM?: { cagir(islem: string, girdi: unknown): Promise<unknown> };
  // Not: içe aktarma Workflow'ları (`KorpusIceAktarma`, `MevzuatTohum`) kapıda DEĞİL, ayrı içe aktarma Worker'ındadır (wrangler.ice-aktarma.jsonc); kapıda `KORPUS_AKTAR`/`MEVZUAT_TOHUM`
  // bağlaması yoktur. Sınıflar bu `Env` tipini yalnız kullandıkları bağlamalar için okur (ARSIV_SICAK, ARSIV_SOGUK, ARSIV_PAKET, UA_ILETISIM).
  /** Arşivin Workers AI çağrılarının geçtiği AI Gateway kimliği (`vars`; sır değildir). Boşsa gömme çağrısı yapılmaz (kapalı başarısız). */
  AI_GATEWAY_KIMLIGI: string;
  /** `kapali`: MCP 2026-07-28 yolu kapanır, herkes eski yoldan bağlanır (acil geri dönüş; `--var YENI_PROTOKOL:kapali`). Yoksa açıktır. */
  YENI_PROTOKOL?: string;
  /** `OAuthProvider` tarafından her istekte enjekte edilir; `/authorize` işleyicisi kullanır. */
  OAUTH_PROVIDER: OAuthHelpers;

  // --- kaynak çağırıcısı (kapı içi adaptörler; src/kaynak/cagir.ts) ---
  /**
   * Kaynaklara giden isteklerin `User-Agent` iletişim adresi: `loop-hukuk-altyapi/0.1.0 (+<iletişim>)`. Boşsa, yoksa ya da parantez/satır sonu içeriyorsa
   * kaynağa HİÇ istek çıkmaz (`ayristirma`/`yapilandirma`). Sır değildir ama kişisel olabilir (e-posta ya da site adresi): izlenen `wrangler.jsonc`'de boş yer tutucudur
   * (kapalı başarısız); gerçek değer git dışı `wrangler.yerel.jsonc` `vars`'ında ya da deploy'da `--var UA_ILETISIM:<adres>` ile verilir (docs/kurulum.md §A.3).
   */
  UA_ILETISIM?: string;

  // --- sahip doğrulama ---
  /** Kurulum sahibinin e-postası (sır: kişisel veri). Boşsa /authorize herkese kapalıdır. */
  SAHIP_EPOSTA: string;
  /** Cloudflare Zero Trust takım alan adı, örn. `takim.cloudflareaccess.com`. Boşsa /authorize kapalıdır. */
  ACCESS_TAKIM_ALANI: string;
  /** /authorize için Access uygulamasının AUD etiketi. Boşsa /authorize kapalıdır. */
  ACCESS_AUD: string;
  /** MCP istemcilerinin bağlandığı adres (alan adısız kurulumda `https://ustaz-hukuk.<alt-alan>.workers.dev/mcp`); her belirteç buna bağlanır. */
  MCP_RESOURCE: string;

  // --- ortam ---
  /** Yalnız tam olarak `"gelistirme"` değeri geliştirme Bearer yolunu açar. */
  ORTAM: "uretim" | "gelistirme";
  /** Sır. Yalnız ORTAM="gelistirme" iken geçerlidir; en az 32 karakter (kısası sessizce reddedilir: `GELISTIRME_ANAHTARI_ASGARI_UZUNLUK`). */
  GELISTIRME_API_ANAHTARI?: string;
  /** İsteğe bağlı: Resmî Gazete'nin eski günlük listelerinden gecede okunacak sayfa (`arsiv/rg-dizini.ts` `rgGeceligi`). Yoksa iş kapalıdır. Git dışı `wrangler.yerel.jsonc` `vars`'ına yazılır (docs/kurulum.md §A.3). */
  RG_GERI_DOLDURMA_GECELIK?: string;
  /** Yalnız ölçüm Worker'ında anlamlıdır (wrangler.olcum.jsonc). */
  OLCUM_ACIK?: string;
}

// `cloudflare:workers` içindeki `env` ve `exports` bu tiplerle yazılır.
type KapiOrtami = Env;
declare global {
  namespace Cloudflare {
    interface Env extends KapiOrtami {}
    interface GlobalProps {
      mainModule: typeof import("./index");
      durableNamespaces: "HukukMCP" | "KovaBekcisi";
    }
  }
}
