// Arşiv bağlamı (Görev 4): arşiv kodunun dış dünyaya (Workers AI, Vectorize, Hugging Face, saat) açılan DİKİŞLERİ.
//
// Arşiv işlevleri `env` yerine bu bağlamı alır; testler gerçek olmayan hizmetler (miniflare'de Vectorize ve Workers AI yok) için sahtelerini verir.
// D1 ve R2 `env` üzerinden gerçek yerel (miniflare) sürümleriyle sınanır. `arsivBaglami(env)` üretim varsayılanlarını kurar; hiçbiri çağrılana kadar ağa dokunmaz.

import type { Env } from "../env";
import { uaOlustur } from "../kaynak/istemci";
import { EMBED_MODELI, VEKTOR_BOYUTU } from "./tipler";

export type ArsivBaglami = {
  env: Env;
  /** Metinleri `VEKTOR_BOYUTU` boyutlu vektörlere çevirir (sıra korunur). Belge ve sorgu metnine önce `gemmaBelgeMetni` / `gemmaSorguMetni` uygulanır. */
  embed: (metinler: string[]) => Promise<number[][]>;
  /**
   * Vectorize v2 endeksi (`Vectorize`; eski `VectorizeIndex` beta tipi DEĞİL). `upsert` yazımın bitişini değil yalnız `{ mutationId }` döner (mutasyon asenkron uygulanır):
   * çağıranlar sonuçtan `count` ya da `ids` OKUMAMALIDIR; yazılan vektör sayısı kendi girdilerinden bellidir. `deleteByIds` de yalnız `{ mutationId }` döner (Görev 5: yeniden dizinlemede artan vektörleri silmek için).
   */
  vektor: Pick<Vectorize, "upsert" | "query" | "deleteByIds">;
  /**
   * Hugging Face'ten (yalnız `https://huggingface.co/…`) tek bir `GET`. `aralik` verilirse `Range: bytes=<ilk>-<son>` gönderilir: İKİ UÇ DA DAHİLDİR
   * (RFC 9110; `[0, 99]` ilk 100 bayttır). Sunucu aralık isteğine 200 (bütün nesne) dönerse gövde OKUNMAZ ve hata fırlar: 5,5 GB'lık korpus asla bütün indirilmez.
   * DİKKAT (Görev 8): hyparquet `slice(bas, son)` `son` HARİÇ'tir, buraya `[bas, son - 1]` verin.
   */
  hf: (url: string, aralik?: [number, number]) => Promise<Response>;
  saat: () => Date;
  /** `ms` bekler (`vektorle`nin yazma yeniden denemesi). Yoksa gerçek saat beklenir; testler sahtesini verir. */
  bekle?: (ms: number) => Promise<void>;
  /**
   * İşi yanıttan sonra da yaşatır (üretimde kapının `ctx.waitUntil`i; `federasyon.ts` `arsivAl` bağlar). `okumaKotasiyla` her sorguyu uzlaştırmasıyla birlikte buraya verir: süre bütçesi yüzünden terk edilen
   * sorgunun gerçek okuması da sayaca girer (N-1). Verilen söz reddedilmez. Yoksa (kuyruk, cron, workflow: işlerini zaten beklerler) iş kaydedilmez.
   */
  arkaPlan?: (is: Promise<unknown>) => void;
  /**
   * Toplu çağrının kendi okuma payı (`toplu/pay.ts`); `okumaKotasiyla` ortak aylık sayaçtan ÖNCE sorar. `ayir` `false` dönerse sorgu çalışmaz. `uzlastir`: ayrılan tahminin yerine gerçekten okunan satır geçer.
   * Yoksa (tekli araçlar, kuyruk, cron, workflow) yalnız ortak sayaç geçerlidir.
   */
  okumaPayi?: { ayir(satir: number): boolean; uzlastir(tahmin: number, gercek: number): void };
  /**
   * Çağrının bitişine kalan süre, ms (`toplu/pay.ts`; bitişi kuran saatle ölçülür). Arşiv kolları (`karar-kolu.ts` `butceyle`) kendi süreleriyle bunun küçüğünde durur; bitiş geçtiyse D1'e hiç sorulmaz.
   * Yoksa (tekli araçlar) her kol kendi süresini kullanır.
   */
  kalanMs?: () => number;
  /** Konu araması arşivdeki kanunların yettiği sayılsın diye gereken kanun sayısı (`mevzuat-kolu.ts` `eksikKanunSayisi`; varsayılan `YETERLI_KANUN`). Testler küçük arşivle çalışır, 0 verir: sayılmaz. */
  yeterliKanun?: number;
};

// --- gömme -------------------------------------------------------------------------------------------------

/** Bir `AI.run` çağrısındaki en çok metin (ölçümde kullanılan parti boyu; rapor §3). Parçalar ≤ 2000 token'dır. */
const EMBED_PARTI = 16;

// embeddinggemma belge ve sorgu için FARKLI önek ister; Görev 0 ölçümü bu öneklerle yapıldı (rapor §3). `embed` metni olduğu gibi gönderir: öneki ÇAĞIRAN ekler.

/** Görev 5: belge/parça metnini `embed`'e vermeden ÖNCE bununla sar (`vektorle`); `embed` öneki kendisi eklemez. */
export const gemmaBelgeMetni = (metin: string): string => `title: none | text: ${metin}`;
/** Görev 5/6: arama sorgusunu `embed`'e vermeden ÖNCE bununla sar (`anlamAra`); belge önekiyle karıştırma. */
export const gemmaSorguMetni = (metin: string): string => `task: search result | query: ${metin}`;

/** `AI.run` yanıtından vektörleri ve sayısını doğrulayarak çıkarır. Hata iletisi metin ya da yanıt içeriği taşımaz. */
function vektorleriOku(yanit: unknown, beklenenSayi: number): number[][] {
  const veri = (yanit as { data?: unknown } | null | undefined)?.data;
  if (!Array.isArray(veri) || veri.length !== beklenenSayi) throw new Error("embed_yaniti_gecersiz");
  return veri.map((v: unknown) => {
    const vektor = Array.isArray(v) ? v : (v as { embedding?: unknown } | null)?.embedding;
    if (!Array.isArray(vektor) || vektor.length !== VEKTOR_BOYUTU || !vektor.every((x) => typeof x === "number" && Number.isFinite(x))) {
      throw new Error("embed_yaniti_gecersiz");
    }
    return vektor as number[];
  });
}

function embedKur(env: Env): ArsivBaglami["embed"] {
  return async (metinler) => {
    if (metinler.length === 0) return [];
    // Harcama sınırı AI Gateway'dedir (aylık 1 $; docs/kurulum.md §D): kimlik yoksa Gateway'siz çağrı yapılmaz (kapalı başarısız).
    const kimlik = env.AI_GATEWAY_KIMLIGI;
    if (typeof kimlik !== "string" || kimlik.trim() === "") throw new Error("ai_gateway_yapilandirilmamis");
    const cikti: number[][] = [];
    for (let i = 0; i < metinler.length; i += EMBED_PARTI) {
      const parti = metinler.slice(i, i + EMBED_PARTI);
      // `@cf/google/embeddinggemma-2` workers-types model listesinde yoktur; girdi biçimi Görev 0 ölçümünde doğrulandı (`input`, `dimensions`).
      const yanit: unknown = await (env.AI as unknown as { run: (model: string, girdi: unknown, secenek: unknown) => Promise<unknown> }).run(
        EMBED_MODELI,
        { input: parti, dimensions: VEKTOR_BOYUTU },
        // `collectLog: false`: gömülen metin (maskeli belge parçaları, sorgu) AI Gateway istek günlüğüne YAZILMAZ; `skipCache: true`: yanıt gateway önbelleğine alınmaz (aynı metin yeniden gömülür; metin Cloudflare
        // tarafında saklanmaz). Panel ayarları (Logging, Cache kapalı) ayrıca kurulum onay listesindedir (docs/kurulum.md §D.2): kod istek bazında geçersiz kılar ama panelden kapatılması önerilir.
        { gateway: { id: kimlik, collectLog: false, skipCache: true } },
      );
      cikti.push(...vektorleriOku(yanit, parti.length));
    }
    return cikti;
  };
}

// --- Hugging Face ------------------------------------------------------------------------------------------

/** Bir Hugging Face isteğinin toplam süre sınırı (başlık + gövde akışı başlangıcı). */
const HF_ZAMAN_ASIMI_MS = 30_000;

const hfAnaBilgisayariMi = (ad: string): boolean => ad === "huggingface.co";

function hfKur(env: Env): ArsivBaglami["hf"] {
  return async (adres, aralik) => {
    // `new URL` geçersiz adreste TypeError fırlatır (ileti adresi taşımaz: yalnız sabit ad).
    let url: URL;
    try {
      url = new URL(adres);
    } catch {
      throw new Error("hf_adresi_gecersiz");
    }
    if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || !hfAnaBilgisayariMi(url.hostname)) {
      throw new Error("hf_adresi_gecersiz");
    }
    // Dürüst User-Agent (kaynak çağrılarındakiyle aynı biçim); iletişim adresi yoksa istek hiç çıkmaz (kapalı başarısız).
    const basliklar = new Headers({ "user-agent": uaOlustur(env.UA_ILETISIM) });
    if (aralik !== undefined) {
      const [ilk, son] = aralik;
      if (!Number.isSafeInteger(ilk) || !Number.isSafeInteger(son) || ilk < 0 || son < ilk) throw new RangeError("hf_araligi_gecersiz");
      basliklar.set("range", `bytes=${ilk}-${son}`);
    }
    // TLS doğrulamasını Workers `fetch` yapar; hiçbir TLS seçeneği yazılmaz. Yönlendirmeler (Hugging Face CDN'i) izlenir; Range başlığı korunur.
    const yanit = await fetch(url, { method: "GET", headers: basliklar, redirect: "follow", signal: AbortSignal.timeout(HF_ZAMAN_ASIMI_MS) });
    if (aralik !== undefined && yanit.status === 200) {
      await yanit.body?.cancel();
      throw new Error("hf_aralik_desteklenmedi");
    }
    return yanit;
  };
}

/** Üretim bağlamı: Workers AI (AI Gateway arkasında), gerçek Vectorize bağlaması, Hugging Face ve sistem saati. */
export function arsivBaglami(env: Env): ArsivBaglami {
  return {
    env,
    embed: embedKur(env),
    vektor: env.ARSIV_VEKTOR,
    hf: hfKur(env),
    saat: () => new Date(),
  };
}
