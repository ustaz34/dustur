// `mevzuat_tarihce`: bir kanunun değişiklikleri, sürüm geçmişi gibi kayıt kayıt (tasarım 2026-12-19 §6). Bir kayıt, bir düzenlemenin (kanun, KHK, Anayasa Mahkemesi kararı) bu kanunda yaptığı değişikliklerdir.
//
// - Kaynak arşivdeki metindir (`dayanak/tarihce-oku.ts`); kaynak siteye istek gitmez, hiçbir yere yazılmaz. Kanun arşivde yoksa «değişmemiş» denmez: `kaynak_erisilemedi`.
// - `eski_metin` yalnız dipnotun tırnak içinde verdiği sözdür; maddenin eski hâli elde varsa `onceki_surumler`dedir ya da açık derlemeden `onceki_madde_metni`ndedir (R2). Hiçbiri yoksa yanıt bunu söyler, metin tahmin edilmez.
// - Burada girdi, tanım ve kayıt vardır; gövde `tarihce-govde.ts`tedir ve pakette ayrı modüldür (`tarihce-modulu.ts`).
// - Yanıt `YANIT_BAYT_HEDEFI`ni (24 KB) aşmaz: kalan kayıtlar imleçle istenir. İmleç sorguya ve metnin sürümüne bağlıdır; ikisinden biri değiştiyse reddedilir, yoksa kayıt atlanabilir ya da yinelenebilirdi.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { girdiDogrula, type FederasyonBaglami } from "../federasyon";
import { GirdiHatasi } from "../girdi-hatasi";
import { adiylaKanun } from "../mevzuat-adi";
import { Tarih } from "../tipler";
import type { AracBaglami } from "./baglam";
import { gecmisModulu } from "./gecmis-modulu";
import { maddeNoCoz, type MaddeNo } from "./madde-ayikla";
import { hedefCoz, MevzuatGetirGirdisi } from "./mevzuat";
import { aracKaydet, guvenli, zarfSonucu } from "./ortak";

const { mevzuat_no, tr_uri, madde } = MevzuatGetirGirdisi.shape;
/** Kanunu gösteren üç alan, iki araçta da aynı. */
export const KanunAlanlari = {
  mevzuat_no: mevzuat_no.describe("Kanun numarası (4857) ya da kısaltması (TBK). mevzuat_no ya da tr_uri zorunludur."),
  tr_uri: tr_uri.describe("tr://kanun/4857 ya da tr://kanun/4857/m18."),
  madde: madde.describe('Yalnız bu madde: "18", "5/A", "ek 4", "geçici 3". Verilmezse bütün kanun.'),
};

export const MevzuatTarihceGirdisi = z
  .strictObject({
    ...KanunAlanlari,
    bas: Tarih.optional().describe("Bu gün ve sonrası, YYYY-AA-GG. Kabul günü yoksa yürürlük gününe bakılır."),
    bit: Tarih.optional().describe("Bu gün ve öncesi, YYYY-AA-GG."),
    sira: z.enum(["yeni_once", "eski_once"]).default("yeni_once"),
    devam_imleci: z.string().min(1).max(64).optional().describe("Önceki yanıttaki devam_imleci; öbür alanlar aynı kalmalı."),
  })
  .superRefine((g, ctx) => {
    if (g.mevzuat_no === undefined && g.tr_uri === undefined) ctx.addIssue({ code: "custom", message: "mevzuat_no ya da tr_uri verilmeli", path: ["mevzuat_no"] });
    if (g.bas !== undefined && g.bit !== undefined && g.bas > g.bit) ctx.addIssue({ code: "custom", message: "bas, bit'ten sonra olamaz", path: ["bas"] });
  });

/** Girdideki kanun ve madde; kanun olmayan mevzuat girdi hatasıdır. */
export type KanunHedefi = { no: string; madde: MaddeNo | null };
export function kanunHedefi(g: { mevzuat_no?: string | undefined; tr_uri?: string | undefined; madde?: string | undefined }): KanunHedefi {
  const no = g.mevzuat_no === undefined ? undefined : (adiylaKanun(g.mevzuat_no)?.no ?? g.mevzuat_no);
  const h = hedefCoz({ ...(no === undefined ? {} : { mevzuat_no: no }), ...(g.tr_uri === undefined ? {} : { tr_uri: g.tr_uri }), ...(g.madde === undefined ? {} : { madde: g.madde }) });
  if ("asama2" in h || h.tur !== "kanun") throw new GirdiHatasi(["tr_uri: yalnız kanunlar (tr://kanun/<no>); yönetmelik, tebliğ, KHK ve mülga kanun değil"]);
  return { no: h.no, madde: h.madde === undefined ? null : maddeNoCoz(h.madde) };
}

export const MEVZUAT_TARIHCE_TANIMI = {
  title: "Kanunun değişiklik geçmişi",
  description:
    "Bir kanunun değişikliklerini sürüm geçmişi gibi kronolojik verir: gün, değiştiren kanun, KHK ya da Anayasa Mahkemesi kararı, tür (degisik, ek, mulga, iptal, yeniden_duzenleme), madde ve fıkralar. " +
    "Aynı gün aynı kanunun değişiklikleri tek kayıttır. madde verilirse o maddenin zinciri gelir: notun metni, kaynakta yazıyorsa eski ve yeni söz, arşivdeki önceki sürümler, varsa onceki_madde_metni (maddenin değişiklikten önceki bütünü; resmî değil). " +
    "tarih kabul günüdür; yürürlük günü yururluk alanındadır. null bilinmiyor demektir: eski metni ya da günü tahmin etmeyin. " +
    "Liste kanun metnindeki notlardan kurulur, metin_gunu'nden sonrasını göstermez; eksikler sıfır değilse «tam liste» demeyin. " +
    "Yalnız kanunlar. Sonraki değişiklikler: mevzuat_takip. Yanıt hukuki görüş değildir.",
  sema: MevzuatTarihceGirdisi,
} as const;

export const mevzuatTarihce = guvenli("mevzuat_tarihce", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const g = girdiDogrula(MevzuatTarihceGirdisi, girdi);
  const hedef = kanunHedefi(g);
  return zarfSonucu(await (await gecmisModulu()).mevzuatTarihceZarfi(ctx, g, hedef));
});

export function mevzuatTarihceAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "mevzuat_tarihce", MEVZUAT_TARIHCE_TANIMI, (girdi) => mevzuatTarihce(girdi, ctx));
}
