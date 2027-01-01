// `karsi_tez_tara`: bir konu ya da madde için sonucu farklı kararlar, maddenin istisnaları, canlı künyeler ve makaleler (tasarım 2026-12-23 §5.1).
//
// Burada yalnız girdi, araç tanımı ve kayıt vardır; iş `karsi-tez/yurut.ts`tedir. Açıklamada ve sabit metinlerde kesin söz (`test/yardimci/yasak-sozler.ts`) geçmez.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { girdiDogrula, type FederasyonBaglami } from "../federasyon";
import { girdiCevirici } from "../girdi-donustur";
import { kanunNosuHatasi, kisaltmadanNo } from "../mevzuat-adi";
import { karsiTezTara } from "../karsi-tez/yurut";
import type { AracBaglami } from "./baglam";
import { MADDE_GIRDI_HATASI, MADDE_GIRDI_KALIBI, MADDE_NO_AZAMI_KARAKTER, maddeNoCoz } from "./madde-ayikla";
import { aracKaydet, guvenli, METIN_AZAMI, zarfSonucu } from "./ortak";

const MADDE_EKSIK = 'madde numarası yazılmalı, örn. {kanun_no: "6098", madde: "352"}; bütün kanun aranmaz, maddesini bilmiyorsanız yalnız konu yazın';
const bosDegil = (s: string): boolean => s.trim() !== "";
const Yil = z.number().int().min(1900).max(2100);

export const KARSI_TEZ_BOLUMLERI = ["kararlar", "dagilim", "istisna", "doktrin"] as const;
export type KarsiTezBolumu = (typeof KARSI_TEZ_BOLUMLERI)[number];
export const KARSI_TEZ_MADDE_AZAMI = 3;

export const KarsiTezGirdisi = z
  .strictObject({
    konu: z
      .string()
      .max(METIN_AZAMI)
      .refine(bosDegil, "konu boş olamaz")
      .optional()
      .describe('Hukuki konu, 2–5 sözcükle (örn. "tahliye taahhüdü"). İddia cümlesi yazmayın: bütün sözcükler zorunlu aranır, uzun ifade çoğu kez boş döner. Tırnak içindeki söz tam ifade olarak aranır; makaleler yalnız konu ile aranır. En çok 250 karakter. konu ya da maddeler zorunludur.'),
    maddeler: z
      .array(
        z.strictObject({
          kanun_no: z.string().regex(/^[0-9]{1,12}$/, { error: (s) => kanunNosuHatasi("kanun_no", s.input) }),
          // Yazılmayan madde boş metin sayılır: hata, ne yazılacağını söyleyen iletiyle gelsin (yayımlanan şemada alan yine zorunludur).
          madde: z.preprocess(
            (v) => v ?? "",
            z
              .string()
              .normalize("NFC")
              .max(MADDE_NO_AZAMI_KARAKTER)
              .regex(MADDE_GIRDI_KALIBI, { error: (s) => (typeof s.input === "string" && s.input.trim() === "" ? MADDE_EKSIK : MADDE_GIRDI_HATASI), abort: true })
              .refine((s) => maddeNoCoz(s) !== null, MADDE_GIRDI_HATASI)
              .describe('Madde numarası, örn. "352", "53/Ç", "ek 4", "geçici 3"; fıkra yazılmaz.'),
          ),
        }),
      )
      .min(1)
      .max(KARSI_TEZ_MADDE_AZAMI)
      .optional()
      .describe('Dayanılan kanun maddeleri (1–3), örn. [{kanun_no: "6098", madde: "352"}]. İstisna cümleleri ve dağılım bunlar için gelir. konu ya da maddeler zorunludur.'),
    daire: z.string().max(100).refine(bosDegil, "daire boş olamaz").optional().describe("Daire ya da kurul (örn. 3. Hukuk Dairesi, HGK, Danıştay 6. Daire) ya da yalnız Yargıtay / Danıştay."),
    yil_bas: Yil.optional().describe("Karar yılı alt sınırı (1900–2100)."),
    yil_bit: Yil.optional().describe("Karar yılı üst sınırı (1900–2100)."),
    bolumler: z
      .array(z.enum(KARSI_TEZ_BOLUMLERI))
      .min(1)
      .max(KARSI_TEZ_BOLUMLERI.length)
      .refine((l) => new Set(l).size === l.length, "bolumler: aynı değer birden çok kez verilemez")
      .optional()
      .describe("İstenen bölümler: kararlar (farklı sonuçlar, üst kararlar, canlı künyeler), dagilim (madde sayıları), istisna (maddenin kendi istisnaları), doktrin (makaleler). Varsayılan: hepsi."),
    boyut: z.number().int().min(1).max(5).default(3).describe("Sonuç türü başına karar (1–5; varsayılan 3)."),
  })
  .superRefine((g, ctx) => {
    if (g.konu === undefined && g.maddeler === undefined) {
      ctx.addIssue({ code: "custom", message: "konu ya da maddeler verilmeli", path: ["konu"] });
    }
    if (g.yil_bas !== undefined && g.yil_bit !== undefined && g.yil_bas > g.yil_bit) {
      ctx.addIssue({ code: "custom", message: "yil_bas, yil_bit'ten sonra olamaz", path: ["yil_bas"] });
    }
  });
export type KarsiTezGirdisi = z.infer<typeof KarsiTezGirdisi>;
girdiCevirici(KarsiTezGirdisi.shape.maddeler.unwrap().element.shape.kanun_no, kisaltmadanNo);

export const KARSI_TEZ_TARA_TANIMI = {
  title: "Karşı görüş tara",
  description:
    "Bir konuda ya da kanun maddesinde sonucu farklı kararları (onama, bozma, ret, ihlal …) türüne göre gruplayıp yan yana getirir. " +
    'konu: iddia cümlesi değil, 2–5 sözcüklü konu yazın ("tahliye taahhüdü"); uzun cümle çoğu kez boş döner. konu ya da maddeler zorunludur. ' +
    "Araç bir iddianın doğru olup olmadığını SÖYLEMEZ: farklı sonuçlar farklı hukuki sorulardan doğmuş olabilir, kararı karar_getir ile okuyun. " +
    "Konu aramasında gruplara yalnız konusu mahkemenin kendi gerekçesinde geçen kararlar girer (konu_alintisi), gösterilmeyenleri neden sayar; ilgisiz karar kalabilir: dayanak göstermeden önce metni okuyun. " +
    "Sayıyı paydasıyla aktarın (sayılan 14 karardan 3'ü bozma). Boş sonuç yokluk kanıtı değildir: «şu kapsamda bulunamadı» deyin. " +
    "Yanıtın bölümleri: sonuc_gruplari (sonuç türü başına künye, hüküm özeti, karşı oy; okunan: sayılan kararlar, gösterilmeyenler hariç; okunamayan: sonucu okunamayanlar), ust_kararlar (içtihadı birleştirme, genel kurul; okunan'a dahil) ve sonda olculmeyen_kararlar (Danıştay, AYM): konu aramasında ilgileri ölçülmedi, sonuc_gruplari boşsa yerini tutmazlar; " +
    "dagilim (arşivde maddeyi ANAN kararların sayıları; payda ve okunamayan ile; yalnız sayım yapıldıysa), istisnalar (maddenin kendi metninden birebir cümleler), " +
    "canli (kaynağın bildirdiği toplam ve en yeni künyeler; son iki ay eksik olabilir), doktrin (makale künyesi ve linki; özet ve görüş yoktur). " +
    "İlk derece kararları gruplara ve dağılıma girmez, ilk_derece'de sayılır. " +
    "Her bölümün kendi durum alanı vardır: tamam, kismi, bos, istenmedi, yapilamadi; neden alanı sebebini yazar, biri düşerse öbürleri döner. " +
    "kapsam neye bakıldığını, soylenemeyen yanıttan çıkarılamayacak olanı söyler: ikisini de kullanıcıya aktarın. " +
    "Kararın dayanak_durumu alanı, andığı maddeye karardan sonra düşülen değişiklik notlarını taşır (underlying_norm_amended uyarısı). " +
    "Tek bölüm yeterse bolumler ile isteyin (kararlar, dagilim, istisna, doktrin). Konuya uyan kararları ararken karar_ara, tek kararı okurken karar_getir kullanın. Yanıt hukuki görüş değildir.",
  sema: KarsiTezGirdisi,
} as const;

export const karsiTezTaraAraci = guvenli("karsi_tez_tara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await karsiTezTara(ctx, girdiDogrula(KarsiTezGirdisi, girdi))));

export function karsiTezAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "karsi_tez_tara", KARSI_TEZ_TARA_TANIMI, (girdi) => karsiTezTaraAraci(girdi, ctx));
}
