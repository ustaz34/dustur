// `yetenek_getir`: yeteneklerin (`src/yetenekler.ts`) araçla verilen hâli. Skills uzantısını bilmeyen istemci (eski protokol, yetenekleri kapalı kurulum) aynı metni buradan alır. Ağ çağrısı yok.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { girdiDogrula } from "../federasyon";
import { YETENEKLER } from "../yetenekler";
import { aracKaydet, guvenli } from "./ortak";

/** Kapı da buradan alır (`araclar/index.ts`): paketin `alias` satırı yalnız `../yetenekler` yazımını tanır. */
export { YETENEKLER };

export const YetenekGetirGirdisi = z.strictObject({
  ad: z.enum(YETENEKLER.map((y) => y.ad)).optional().describe("Planın adı. Yazılmazsa liste döner."),
});

export const YETENEK_GETIR_TANIMI = {
  title: "Yetenek getir",
  description:
    "Hukuk işinin planını verir: nasıl düşünülür, hangi araç hangi girdiyle çağrılır, sonuç nasıl yazılır. İşe başlamadan önce alın; ad yazılmazsa liste döner. " +
    "İstemciniz bu sunucunun yeteneklerini (skills) gösteriyorsa çağırmayın, metin aynıdır. Süre, ceza ve madde içeriği planda yoktur, araçlardan okunur.",
  sema: YetenekGetirGirdisi,
} as const;

export const yetenekGetir = guvenli("yetenek_getir", async (ham: unknown) => {
  const { ad } = girdiDogrula(YetenekGetirGirdisi, ham);
  return { content: [{ type: "text", text: YETENEKLER.find((y) => y.ad === ad)?.govde ?? YETENEKLER.map((y) => `- ${y.ad}: ${y.aciklama}`).join("\n") }] };
});

export function yetenekAraciniKaydet(server: McpServer): void {
  aracKaydet(server, "yetenek_getir", YETENEK_GETIR_TANIMI, (girdi) => yetenekGetir(girdi, undefined));
}
