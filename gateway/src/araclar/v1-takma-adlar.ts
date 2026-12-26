// v1 takma ad araçları (Task 15): `ictihat_ara`, `ictihat_getir`, `aym_ara`, `aym_getir`.
//
// v1 istemcileri bu adları bilir; aşağıdaki eşlemeyle `karar_ara`/`karar_getir` zincirine (federasyon) bağlanır. v1'in kod deposu yoktur, v1 spec'i yalnız
// `mahkeme=`/`kurum=` parametrelerini sabitler: girdi şemaları brief'tedir (alanlar `karar_ara` ile aynı ad ve sınırları taşır).
//
//   ictihat_ara.mahkeme   karar_ara girdisi
//   yargitay              mahkeme_duzeyi: ["yuksek_yargi"], alan: ["hukuk", "ceza"]
//   danistay              mahkeme_duzeyi: ["yuksek_yargi"], alan: ["idare"]
//   yerel                 mahkeme_duzeyi: ["ilk_derece"]
//   istinaf               mahkeme_duzeyi: ["istinaf"]
//   kyb                   bedesten_turler: ["KYB"] (yalnız Bedesten; "KYB" Bedesten manifest kapsamında yoksa kaynak_aktif_degil)
//   emsal                 bedesten_turler: Bedesten manifest kapsamındaki BÜTÜN `bedesten_tur` değerleri (kapsam boşsa kaynak_aktif_degil)
//   uyusmazlik            mahkeme_duzeyi: ["uyusmazlik"]; kaynağın manifesti aktif değilse kaynak_erisilemedi(kaynak_aktif_degil) (kaynak: "uyusmazlik")
//   aym_ara               mahkeme_duzeyi: ["anayasa"] (alan verilmez: AYM düzeyi alan süzgeciyle sorgulanmaz)
//   ictihat_getir, aym_getir → karar_getir (aynı girdi, aynı çıktı)
//
// Zarfın `sorgu` alanı takma adın KENDİ girdisidir (istemci ne yolladıysa o); eşleme `sorgu_yorumu.notlar`a `v1_eslemesi: …` olarak yazılır. Kapsam bilgisi
// koda gömülmez: `kyb`/`emsal` türleri manifestin Bedesten kaydından okunur (tür ekleyen bir manifest güncellemesi kod değişikliği istemez).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { girdiDogrula, KararAraGirdisi, LISTE_AZAMI, saatAl, type FederasyonBaglami } from "../federasyon";
import { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { kararAraZarfi, kararGetirZarfi, KARAR_ARA_ACIKLAMALARI, KARAR_GETIR_ACIKLAMALARI, KARAR_GETIR_TANIMI, manifesteGore } from "./karar";
import { aktifDegilZarfi, aracKaydet, benzersiz, guvenli, zarfSonucu } from "./ortak";

export const MAHKEMELER = ["yargitay", "danistay", "yerel", "istinaf", "kyb", "emsal", "uyusmazlik"] as const;

const AMA = KararAraGirdisi.shape;

/** Ortak sınırlar `karar_ara` şemasından alınır (tek doğruluk kaynağı). */
const IctihatAlanlari = {
  metin: AMA.metin.describe(KARAR_ARA_ACIKLAMALARI["metin"]!),
  esas_no: AMA.esas_no.describe(KARAR_ARA_ACIKLAMALARI["esas_no"]!),
  karar_no: AMA.karar_no.describe(KARAR_ARA_ACIKLAMALARI["karar_no"]!),
  daire: AMA.daire.describe(KARAR_ARA_ACIKLAMALARI["daire"]!),
  tarih_bas: AMA.tarih_bas.describe(KARAR_ARA_ACIKLAMALARI["tarih_bas"]!),
  tarih_bit: AMA.tarih_bit.describe(KARAR_ARA_ACIKLAMALARI["tarih_bit"]!),
  sayfa: AMA.sayfa.describe(KARAR_ARA_ACIKLAMALARI["sayfa"]!),
  boyut: AMA.boyut.describe(KARAR_ARA_ACIKLAMALARI["boyut"]!),
};

type OrtakGirdi = { metin?: string; esas_no?: string; tarih_bas?: string; tarih_bit?: string };

/** `karar_ara` ile aynı ön koşullar: `metin`/`esas_no`'dan biri, tarihler çift ve sıralı (kapalı kaynağa giden kollar da doğrulansın). */
function ortakKurallar(g: OrtakGirdi, ctx: z.RefinementCtx): void {
  if (g.metin === undefined && g.esas_no === undefined) ctx.addIssue({ code: "custom", message: "metin ya da esas_no verilmeli", path: ["metin"] });
  if ((g.tarih_bas === undefined) !== (g.tarih_bit === undefined)) {
    ctx.addIssue({ code: "custom", message: "tarih_bas ve tarih_bit birlikte verilmeli", path: [g.tarih_bas === undefined ? "tarih_bas" : "tarih_bit"] });
  } else if (g.tarih_bas !== undefined && g.tarih_bit !== undefined && g.tarih_bas > g.tarih_bit) {
    ctx.addIssue({ code: "custom", message: "tarih_bas, tarih_bit'ten sonra olamaz", path: ["tarih_bas"] });
  }
}

export const IctihatAraGirdisi = z
  .strictObject({
    mahkeme: z
      .enum(MAHKEMELER)
      .describe("Mahkeme: yargitay (hukuk+ceza), danistay (idare), yerel (ilk derece), istinaf, kyb (kanun yararına bozma), emsal (Bedesten'in bütün türleri), uyusmazlik (Uyuşmazlık Mahkemesi; kaynak kapalıysa kaynak_aktif_degil döner)."),
    ...IctihatAlanlari,
  })
  .superRefine(ortakKurallar);
export type IctihatAraGirdisi = z.infer<typeof IctihatAraGirdisi>;

export const AymAraGirdisi = z
  .strictObject({
    metin: IctihatAlanlari.metin,
    esas_no: IctihatAlanlari.esas_no,
    tarih_bas: IctihatAlanlari.tarih_bas,
    tarih_bit: IctihatAlanlari.tarih_bit,
    sayfa: IctihatAlanlari.sayfa,
    boyut: IctihatAlanlari.boyut,
  })
  .superRefine(ortakKurallar);
export type AymAraGirdisi = z.infer<typeof AymAraGirdisi>;

// --- eşleme ----------------------------------------------------------------------------------------------------------------

type Esleme = { girdi: Record<string, unknown>; aciklama: string } | { aktifDegil: string; aciklama: string };

/** Bedesten manifest kaydının `kapsam[*].bedesten_tur` değerleri (kaynak yoksa/aktif kapsamı yoksa boş). */
function bedestenTurleri(ctx: FederasyonBaglami): string[] {
  const m = Object.hasOwn(ctx.manifestler.kaynaklar, "bedesten") ? ctx.manifestler.kaynaklar["bedesten"] : undefined;
  return benzersiz((m?.kapsam ?? []).flatMap((k) => k.bedesten_tur ?? []));
}

function mahkemeEsle(mahkeme: (typeof MAHKEMELER)[number], ctx: FederasyonBaglami): Esleme {
  switch (mahkeme) {
    case "yargitay":
      return { girdi: { mahkeme_duzeyi: ["yuksek_yargi"], alan: ["hukuk", "ceza"] }, aciklama: 'mahkeme_duzeyi=["yuksek_yargi"], alan=["hukuk","ceza"]' };
    case "danistay":
      return { girdi: { mahkeme_duzeyi: ["yuksek_yargi"], alan: ["idare"] }, aciklama: 'mahkeme_duzeyi=["yuksek_yargi"], alan=["idare"]' };
    case "yerel":
      return { girdi: { mahkeme_duzeyi: ["ilk_derece"] }, aciklama: 'mahkeme_duzeyi=["ilk_derece"]' };
    case "istinaf":
      return { girdi: { mahkeme_duzeyi: ["istinaf"] }, aciklama: 'mahkeme_duzeyi=["istinaf"]' };
    case "kyb": {
      if (!bedestenTurleri(ctx).includes("KYB")) return { aktifDegil: "bedesten", aciklama: "kyb: Bedesten manifest kapsamında KYB türü yok" };
      return { girdi: { bedesten_turler: ["KYB"] }, aciklama: 'bedesten_turler=["KYB"]' };
    }
    case "emsal": {
      const turler = bedestenTurleri(ctx);
      if (turler.length === 0) return { aktifDegil: "bedesten", aciklama: "emsal: Bedesten manifest kapsamında tür yok" };
      const secilen = turler.slice(0, LISTE_AZAMI);
      const kirpildi = secilen.length < turler.length ? ` (ilk ${LISTE_AZAMI} tür; ${turler.length - secilen.length} tür sorgulanmadı)` : "";
      return { girdi: { bedesten_turler: secilen }, aciklama: `bedesten_turler=[${secilen.join(",")}]${kirpildi}` };
    }
    case "uyusmazlik":
      if (ctx.manifestler.kaynaklar["uyusmazlik"]?.durum !== "aktif") return { aktifDegil: "uyusmazlik", aciklama: "uyusmazlik: Uyuşmazlık Mahkemesi kaynağı bu sürümde bağlı değil" };
      return { girdi: { mahkeme_duzeyi: ["uyusmazlik"] }, aciklama: 'mahkeme_duzeyi=["uyusmazlik"]' };
  }
}

/** `karar_ara` zarfını takma adın girdisi ve eşleme notuyla yeniden kurar. */
async function takmaAdZarfi(ctx: FederasyonBaglami, alias: string, sorgu: Record<string, unknown>, ozel: Record<string, unknown>, e: Esleme): Promise<Zarf> {
  const simdi = saatAl(ctx).simdi();
  if ("aktifDegil" in e) return aktifDegilZarfi({ kaynak: e.aktifDegil, sorgu, notlar: [`v1_eslemesi: ${alias} → ${e.aciklama}`], simdi });
  const zarf = await kararAraZarfi(ctx, { ...ozel, ...e.girdi });
  return Zarf.parse({ ...zarf, sorgu, sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: benzersiz([`v1_eslemesi: ${alias} → karar_ara(${e.aciklama})`, ...zarf.sorgu_yorumu.notlar]) } });
}

function tanimsizlariAt<T extends Record<string, unknown>>(o: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, d]) => d !== undefined));
}

export async function ictihatAraZarfi(ctx: FederasyonBaglami, girdi: unknown): Promise<Zarf> {
  const g = girdiDogrula(IctihatAraGirdisi, girdi);
  const { mahkeme, ...ozel } = g;
  const sorgu = tanimsizlariAt(g);
  return takmaAdZarfi(ctx, `ictihat_ara(mahkeme=${mahkeme})`, sorgu, tanimsizlariAt(ozel), mahkemeEsle(mahkeme, ctx));
}

export async function aymAraZarfi(ctx: FederasyonBaglami, girdi: unknown): Promise<Zarf> {
  const g = girdiDogrula(AymAraGirdisi, girdi);
  const sorgu = tanimsizlariAt(g);
  return takmaAdZarfi(ctx, "aym_ara", sorgu, tanimsizlariAt(g), { girdi: { mahkeme_duzeyi: ["anayasa"] }, aciklama: 'mahkeme_duzeyi=["anayasa"]' });
}

// --- araçlar ---------------------------------------------------------------------------------------------------------------

export const ictihatAra = guvenli("ictihat_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await ictihatAraZarfi(ctx, girdi)));
export const aymAra = guvenli("aym_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await aymAraZarfi(ctx, girdi)));
/** v1 `ictihat_getir`/`aym_getir`: `karar_getir` ile birebir aynı girdi, doğrulama ve çıktı. */
export const ictihatGetir = guvenli("ictihat_getir", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await kararGetirZarfi(ctx, girdi)));
export const aymGetir = guvenli("aym_getir", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await kararGetirZarfi(ctx, girdi)));

const ICTIHAT_ARA_TANIMI = {
  title: "İçtihat ara (v1)",
  description:
    "v1 uyumluluk aracı: karar_ara'nın mahkeme adıyla çağrılan hali. mahkeme: yargitay (hukuk ve ceza), danistay (idare), yerel (ilk derece), istinaf, kyb, emsal (Bedesten'in bütün türleri), " +
    "uyusmazlik (Uyuşmazlık Mahkemesi; kaynak kapalıysa kaynak_aktif_degil döner). metin ya da esas_no zorunludur. Yeni istemciler karar_ara'yı kullanmalıdır. " +
    "Yanıt zarfı durum, kaynaklar_durumu ve agent_action_hint taşır; boş sonuç 'karar yok' demek değildir.",
  sema: IctihatAraGirdisi,
} as const;

const AYM_ARA_TANIMI = {
  title: "AYM kararı ara (v1)",
  description:
    "v1 uyumluluk aracı: Anayasa Mahkemesi kararlarını (norm denetimi ve bireysel başvuru) arar; karar_ara'nın mahkeme_duzeyi=anayasa hali. metin ya da esas_no zorunludur. " +
    "AYM adaptöründe tarih süzgeci yoktur: tarih verilirse filtre_yok_sayildi uyarısı döner.",
  sema: AymAraGirdisi,
} as const;

const ICTIHAT_GETIR_TANIMI = {
  title: "İçtihat getir (v1)",
  description: "v1 uyumluluk aracı: karar_getir ile aynıdır (kimlik ya da tr_uri; depth, sorgu, max_tokens, devam_imleci).",
  sema: KARAR_GETIR_TANIMI.sema,
  alanAciklamalari: KARAR_GETIR_ACIKLAMALARI,
} as const;

const AYM_GETIR_TANIMI = {
  title: "AYM kararı getir (v1)",
  description: "v1 uyumluluk aracı: karar_getir ile aynıdır; AYM kararı için kimlik aym:<NormDenetimi|BireyselBasvuru>:<uuid> biçimindedir.",
  sema: KARAR_GETIR_TANIMI.sema,
  alanAciklamalari: KARAR_GETIR_ACIKLAMALARI,
} as const;

export function v1TakmaAdlariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "ictihat_ara", ICTIHAT_ARA_TANIMI, (girdi) => ictihatAra(girdi, ctx));
  aracKaydet(server, "ictihat_getir", manifesteGore(ctx, ICTIHAT_GETIR_TANIMI), (girdi) => ictihatGetir(girdi, ctx));
  aracKaydet(server, "aym_ara", AYM_ARA_TANIMI, (girdi) => aymAra(girdi, ctx));
  aracKaydet(server, "aym_getir", manifesteGore(ctx, AYM_GETIR_TANIMI), (girdi) => aymGetir(girdi, ctx));
}
