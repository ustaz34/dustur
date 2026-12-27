// Bildirim Worker'ının bağları ve kuruluma özel iki değişkeni (`wrangler.jsonc`). Sır yoktur.

import type { KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import type { Defter } from "./defter";

export interface BildirimOrtami {
  DEFTER: DurableObjectNamespace<Defter>;
  /** Kapının `GazeteKapisi` girişi (servis bağı). */
  KAPI: KapiYuzu;
  /** Bu Worker'ın kendi kökeni: GitHub kimlik belgesinin hedef kitlesi. */
  KENDI_KOKENI: string;
  /** Kapının kökeni: programa mesaj adresi olarak kabul edilmez. */
  KAPI_KOKENI: string;
}

/** Bütün proje kaydı bu tek nesnededir. */
export const TEK_NESNE = "tekil";

/** Kurulum eksik. İleti yalnız değişkenin adını taşır. */
export class YapilandirmaHatasi extends Error {}

const sunucu = (ad: string, deger: unknown): string => {
  const u = typeof deger === "string" ? URL.parse(deger) : null;
  if (u === null || u.protocol !== "https:" || u.origin !== deger) throw new YapilandirmaHatasi(`yapılandırma eksik: ${ad} yolsuz bir https kökeni olmalı (https://<ad>.<alt alan>)`);
  if (u.hostname.endsWith(".invalid")) throw new YapilandirmaHatasi(`yapılandırma eksik: ${ad} hâlâ yer tutucu; yayında gerçek köken verilmeli (wrangler deploy --var ${ad}:<köken>)`);
  return u.hostname;
};

/** Yer tutucuyla yayımlanmış Worker çalışmaz: kimlik belgesi hiçbir zaman tutmaz, kendi adresimiz yasak listesine girmezdi. */
export function yapilandirma(env: Pick<BildirimOrtami, "KENDI_KOKENI" | "KAPI_KOKENI">): { kendiKokeni: string; yasakHostlar: string[] } {
  return { yasakHostlar: [sunucu("KENDI_KOKENI", env.KENDI_KOKENI), sunucu("KAPI_KOKENI", env.KAPI_KOKENI)], kendiKokeni: env.KENDI_KOKENI };
}
