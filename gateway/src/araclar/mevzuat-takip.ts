// `mevzuat_takip`: takibe alınan kanun ve maddelerde son bakıştan beri ne değişti (tasarım 2026-12-19 §6).
//
// - Değişikliği gece takibi getirir (`arsiv/takip.ts`: Resmî Gazete fihristi, değişen kanunun metnini arşivde yeniler). Bu araç kaynağa istek göndermez, D1'e yazmaz: arşivdeki metnin sürüm damgası takibinkinden
//   ayrıysa kanunu okur ve görülmemiş notları verir. Gece takibinin eriştiği son gün her yanıtta yazar: sonrasına bakılmamıştır.
// - Kayıt `KUNYE_KV`dedir, takip başına bir anahtar: `takip:v1:<sahip>:<kanun no>/<madde>`, süresizdir (öbür ad alanları `kunye-onbellek.ts`te). Tek anahtarda liste tutulsaydı art arda iki `ekle` birbirini silebilirdi.
//   Sürüm damgası, günler, görülmüş değişikliklerin anahtarları ve metnin özeti yazılır; soruyu soran, dosya ya da müvekkil bilgisi yazılmaz.
// - Görülmüş sayılmak `okundu: true` ister ve yalnız o yanıtta gerçekten bakılan takipleri ilerletir. Sığmayan, okunamayan ya da sırası gelmeyen `bakilamayan`dadır ve sonraki çağrıda yine gelir.
// - Burada girdi, tanım ve kayıt vardır; gövde `mevzuat-takip-govde.ts`tedir ve pakette ayrı modüldür (`tarihce-modulu.ts`).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { girdiDogrula, type FederasyonBaglami } from "../federasyon";
import { TAKIP_ISLEMLERI } from "../tipler";
import type { AracBaglami } from "./baglam";
import { aracKaydet, guvenli, zarfSonucu } from "./ortak";
import { gecmisModulu } from "./gecmis-modulu";
import { KanunAlanlari, kanunHedefi } from "./tarihce";

export const MevzuatTakipGirdisi = z
  .strictObject({
    ...KanunAlanlari,
    islem: z.enum(TAKIP_ISLEMLERI).describe("degisenler: son bakıştan beri değişenler."),
    mevzuat_no: KanunAlanlari.mevzuat_no.describe("Kanun numarası (4857) ya da kısaltması (TBK). ekle ve cikar için mevzuat_no ya da tr_uri zorunludur; öbürlerini bu kanunla sınırlar."),
    okundu: z.boolean().default(false).describe("Yalnız degisenler: true ise bu yanıttakiler görülmüş sayılır, bir daha gelmez."),
  })
  .superRefine((g, ctx) => {
    const kanunVar = g.mevzuat_no !== undefined || g.tr_uri !== undefined;
    if ((g.islem === "ekle" || g.islem === "cikar") && !kanunVar) ctx.addIssue({ code: "custom", message: `${g.islem} için mevzuat_no ya da tr_uri verilmeli`, path: ["mevzuat_no"] });
    if (g.madde !== undefined && !kanunVar) ctx.addIssue({ code: "custom", message: "madde tek başına verilemez; mevzuat_no ya da tr_uri de verin", path: ["madde"] });
    if (g.okundu && g.islem !== "degisenler") ctx.addIssue({ code: "custom", message: "okundu yalnız degisenler ile verilir", path: ["okundu"] });
  });

export const MEVZUAT_TAKIP_TANIMI = {
  title: "Kanun takibi",
  description:
    "Kanunları ve maddeleri takibe alır; sorulunca son bakıştan beri değişenleri verir, kendiliğinden bildirim göndermez. Bir programı ilgilendiren değişiklik kendiliğinden bildirilsin isteniyorsa proje_takip kullanın. islem: ekle (mevzuat_no, isteğe bağlı madde), listele, cikar, degisenler. " +
    "degisenler görülmemiş değişiklikleri mevzuat_tarihce biçiminde verir; kullanıcı gördüyse okundu: true ile bir kez daha çağırın. " +
    "Değişiklikleri gece takibi okur: bakilan_son_gun'den sonrasına bakılmamıştır, bu günü kullanıcıya yazın. Ondan önce de okunamamış ya da kısmen okunmuş gün olabilir, notta yazar. Anayasa Mahkemesi iptalleri izlenmez. bekleyenler: Resmî Gazete'de yayımlanmış, metni daha yenilenmemiş düzenlemeler. " +
    "bakilamayan ya da notsuz_degisim varsa «değişmedi» demeyin. En çok 100 takip; yalnız kanunlar. Yanıt hukuki görüş değildir.",
  sema: MevzuatTakipGirdisi,
  anotasyonlar: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
} as const;

export const mevzuatTakip = guvenli("mevzuat_takip", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const g = girdiDogrula(MevzuatTakipGirdisi, girdi);
  const hedef = g.mevzuat_no === undefined && g.tr_uri === undefined ? null : kanunHedefi(g);
  return zarfSonucu(await (await gecmisModulu()).mevzuatTakipZarfi(ctx, g, hedef));
});

export function mevzuatTakipAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "mevzuat_takip", MEVZUAT_TAKIP_TANIMI, (girdi) => mevzuatTakip(girdi, ctx));
}
