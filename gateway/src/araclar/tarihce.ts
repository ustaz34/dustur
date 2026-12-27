// `mevzuat_tarihce`: bir kanunun değişiklikleri, sürüm geçmişi gibi kayıt kayıt (tasarım 2026-12-19 §6). Bir kayıt, bir düzenlemenin (kanun, KHK, Anayasa Mahkemesi kararı) bu kanunda yaptığı değişikliklerdir.
//
// - Kaynak arşivdeki metindir (`dayanak/tarihce-oku.ts`); kaynak siteye istek gitmez, hiçbir yere yazılmaz. Kanun arşivde yoksa «değişmemiş» denmez: `kaynak_erisilemedi`.
// - `eski_metin` yalnız dipnotun tırnak içinde verdiği sözdür; maddenin eski hâli elde varsa `onceki_surumler`dedir. İkisi de yoksa yanıt bunu söyler, metin tahmin edilmez.
// - Burada girdi, tanım ve kayıt vardır; gövde `tarihce-govde.ts`tedir ve pakette ayrı modüldür (`tarihce-modulu.ts`).
// - Yanıt `YANIT_BAYT_HEDEFI`ni (24 KB) aşmaz: kalan kayıtlar imleçle istenir. İmleç sorguya ve metnin sürümüne bağlıdır; ikisinden biri değiştiyse reddedilir, yoksa kayıt atlanabilir ya da yinelenebilirdi.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { hamdanMetin } from "../arsiv/ham-metin";
import { numaraninKanunlari } from "../arsiv/kanun-numarasi";
import { butceyle } from "../arsiv/karar-kolu";
import { ATIF_AZAMI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_KAYDI_ONEKI, TAKIP_SON_GUN_ADI } from "../arsiv/takip";
import { arsivAl, girdiDogrula, saatAl, type FederasyonBaglami } from "../federasyon";
import { GirdiHatasi } from "../girdi-hatasi";
import { adiylaKanun } from "../mevzuat-adi";
import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import { Tarih } from "../tipler";
import { aymUri, kanunUri, mevzuatUri } from "../tr-uri";
import type { AracBaglami } from "./baglam";
import { maddeNoCoz, type MaddeNo } from "./madde-ayikla";
import { hedefCoz, MevzuatGetirGirdisi } from "./mevzuat";
import { aracKaydet, guvenli, jsonBayt, YANIT_BAYT_HEDEFI, zarfKur, zarfSonucu } from "./ortak";
import { tarihceModulu } from "./tarihce-yukle";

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
    "Aynı gün aynı kanunun değişiklikleri tek kayıttır. madde verilirse o maddenin zinciri gelir: notun metni, kaynakta yazıyorsa eski ve yeni söz, arşivdeki önceki sürümler. " +
    "tarih kabul günüdür; yürürlük günü yururluk alanındadır. null bilinmiyor demektir: eski metni ya da günü tahmin etmeyin. " +
    "Liste kanun metnindeki notlardan kurulur, metin_gunu'nden sonrasını göstermez; eksikler sıfır değilse «tam liste» demeyin. " +
    "Yalnız kanunlar. Sonraki değişiklikler: mevzuat_takip. Yanıt hukuki görüş değildir.",
  sema: MevzuatTarihceGirdisi,
} as const;

/** Gövdenin kapıdan aldığı işlevler (`dayanak/tarihce-kopru.ts`). */
const TARIHCE_ORTAK = { aymUri, kanunUri, mevzuatUri, arsivAl, saatAl, butceyle, zarfKur, jsonBayt, YANIT_BAYT_HEDEFI, GirdiHatasi, hamdanMetin, numaraninKanunlari, KAYNAKTA_ORTAK_NOLAR, ATIF_AZAMI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_KAYDI_ONEKI, TAKIP_SON_GUN_ADI };
export type TarihceOrtak = typeof TARIHCE_ORTAK;

/** Geçmiş ve takip gövdeleri; ilk çağrıda yüklenir. */
export async function gecmisModulu(): Promise<Awaited<ReturnType<typeof tarihceModulu>>> {
  const m = await tarihceModulu();
  m.kur(TARIHCE_ORTAK);
  return m;
}

export const mevzuatTarihce = guvenli("mevzuat_tarihce", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const g = girdiDogrula(MevzuatTarihceGirdisi, girdi);
  const hedef = kanunHedefi(g);
  return zarfSonucu(await (await gecmisModulu()).mevzuatTarihceZarfi(ctx, g, hedef));
});

export function mevzuatTarihceAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "mevzuat_tarihce", MEVZUAT_TARIHCE_TANIMI, (girdi) => mevzuatTarihce(girdi, ctx));
}
