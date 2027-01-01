// `ustaz-hukuk-bildirim` Worker'ının üç girişi: GitHub işinin HTTP yüzü (`http.ts`), gazete okumasının cron'u, kapının servis bağı (`ProjeTakip`). Hepsi tek Durable Object'e gider.
//
// Kurulum eksikse (`ortam.ts`) üçü de açık hata verir: günlükte ve yanıtta hangi değişkenin eksik olduğu yazar.

import { WorkerEntrypoint } from "cloudflare:workers";
import type { JWTVerifyGetKey } from "jose";

import { Defter, IC_HATA } from "./defter";
import { anahtarOnbellegi, httpIsle } from "./http";
import { githubAnahtarlari } from "./oidc";
import { type BildirimOrtami, TEK_NESNE, yapilandirma, YapilandirmaHatasi } from "./ortam";
import type { DefterYuzu, HttpHatasi, Yanit } from "./yuz";

export { Defter };

/** `RED`de olmayan ret: Worker kurulmuş ama değişkenleri yer tutucu. */
const YAPILANDIRMA_EKSIK = "yapilandirma_eksik";

// RPC vekilinin türü `unknown` taşıyan yanıtı anlatamaz; biçim `DefterYuzu`dur.
const defteri = (env: BildirimOrtami) => env.DEFTER.getByName(TEK_NESNE) as unknown as DefterYuzu & Pick<Defter, "kos">;

/** GitHub'ın açık anahtarları istekler arasında paylaşılır: her istekte yeniden indirilmez. */
let anahtarlar: JWTVerifyGetKey | undefined;
/** `/v1/anahtar` yanıtı (izole başına). */
const acikAnahtarlar = anahtarOnbellegi();

function gunluk(hata: unknown): string {
  const eksik = hata instanceof YapilandirmaHatasi;
  console.error(JSON.stringify(eksik ? { olay: YAPILANDIRMA_EKSIK, neden: hata.message } : { olay: IC_HATA }));
  return eksik ? YAPILANDIRMA_EKSIK : IC_HATA;
}

/** Kapının `proje_takip` aracı buradan çağırır; genel adresi yoktur. */
export class ProjeTakip extends WorkerEntrypoint<BildirimOrtami> {
  async cagir(islem: string, girdi: unknown): Promise<Yanit<unknown>> {
    try {
      yapilandirma(this.env);
      return await defteri(this.env).cagir(islem, girdi);
    } catch (hata) {
      return { tamam: false, neden: gunluk(hata) };
    }
  }
}

export default {
  async fetch(istek, env): Promise<Response> {
    try {
      const { kendiKokeni } = yapilandirma(env);
      const arizalar = async () => {
        const y = await env.KAPI.arizalar?.();
        return y?.tamam === true ? y.veri : null;
      };
      return await httpIsle(istek, { defter: defteri(env), hedefKitle: kendiKokeni, anahtarlar: (anahtarlar ??= githubAnahtarlari()), an: new Date(), onbellek: acikAnahtarlar, arizalar });
    } catch (hata) {
      return Response.json({ hata: gunluk(hata) } satisfies HttpHatasi, { status: 500, headers: { "cache-control": "no-store" } });
    }
  },
  /** Hata fırlatılır: koşu Cloudflare panosunda başarısız görünür. */
  async scheduled(_olay, env): Promise<void> {
    try {
      yapilandirma(env);
      await defteri(env).kos(new Date());
    } catch (hata) {
      throw new Error(gunluk(hata));
    }
  },
} satisfies ExportedHandler<BildirimOrtami>;
