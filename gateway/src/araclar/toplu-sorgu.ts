// `toplu_sorgu`: birden çok atıfı, aramayı ve belgeyi tek çağrıda çalıştırır (toplu sorgu tasarımı 2026-12-23).
//
// Burada girdi, araç tanımı ve kayıt vardır; işleri `toplu/yurut.ts` koşar. İşlerin girdisi günlüğe ve hata iletisine yazılmaz: hata yalnız alanın yerini söyler.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { girdiDogrula, GirdiHatasi, saatAl } from "../federasyon";
import { Nereden } from "../nereden";
import { kosmadiZarfi } from "../toplu/yanit";
import { topluYurut } from "../toplu/yurut";
import type { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aracKaydet, guvenli, METIN_AZAMI, zarfSonucu } from "./ortak";

export const ATIF_AZAMI = 20;
export const ARAMA_AZAMI = 10;
export const BELGE_AZAMI = 10;
/** Üç listenin toplamı. Dökümün 4.000 karakterlik üst sınırı buna göredir (`toplu/dokum.ts`). */
export const IS_AZAMI = 35;
/** Girdinin JSON uzunluğu. `kalanlar` da bu sınıra uyar: kesilmeden yanıta sığar ve aynen yeniden gönderilebilir. */
export const GIRDI_AZAMI_KARAKTER = 8_000;
/** Bütün yanıtın (zarfın JSON'unun) tavanı. Uygulayan yürütücüdür. */
export const ZARF_AZAMI_KARAKTER = 35_000;

/** `aramalar`da koşabilen araçlar. Tek çağrısı çok istek harcayan ya da kendi yanıtı uzun olan araçlar girmez (tasarım §3). */
export const TOPLU_ARAMA_ARACLARI = ["karar_ara", "mevzuat_ara", "kurum_karari_ara"] as const;

const Ad = z.string().regex(/^[a-z0-9_-]{1,16}$/, "1–16 karakter olmalı; yalnız a-z, 0-9, _ ve - kullanılır");
const AD_ACIKLAMASI = "İşin adı; yanıtta iş bu adla anılır. Üç listenin tamamında benzersiz olmalı.";

/** Aracın kendi girdisi, açık nesne. zod `__proto__` anahtarını sessizce düşürür, iş ajanın yazmadığı bir girdiyle koşardı: reddedilir. */
const AracGirdisi = z.preprocess(
  (v, ctx) => {
    if (typeof v === "object" && v !== null && Object.hasOwn(v, "__proto__")) ctx.addIssue({ code: "custom", message: "__proto__ adlı alan yazılamaz" });
    return v;
  },
  z.looseObject({}).describe('O aracın kendi girdisi, aynen; örn. karar_ara için {"metin": "\\"kira tespit davası\\""}.'),
);

/** Girdinin JSON uzunluğu. Yığını taşıracak kadar iç içe girdi (binlerce düzey) sınırı zaten aşar. */
function jsonBoyu(g: unknown): number {
  try {
    return JSON.stringify(g).length;
  } catch {
    return Infinity;
  }
}

// Tek işin içindeki yanlış (okunamayan atıf, aracın şemasına uymayan `girdi`, açılamayan adres) burada reddedilmez: yalnız o iş geçersiz sayılır, öbürleri koşar (tasarım §3).
export const TopluSorguGirdisi = z
  .strictObject({
    atiflar: z
      .array(
        z.strictObject({
          ad: Ad.describe(AD_ACIKLAMASI),
          atif: z.string().max(200).describe('Tek atıf, örn. "TBK m. 344" ya da "3. HD 2020/1234 E. 2021/567 K.".'),
          konu: z.string().max(120).optional().describe("Atıf tutmazsa aday aranacak konu, 2–5 sözcük; atıfla karşılaştırılmaz. Yazılmazsa aday aranmaz."),
        }),
      )
      .max(ATIF_AZAMI)
      .optional()
      .describe("Doğrulanacak atıflar (en çok 20). atiflar, aramalar ve belgeler listelerinden en az biri dolu olmalı; üçünde toplam en çok 35 iş, bütün girdi en çok 8.000 karakterdir."),
    aramalar: z
      .array(
        z.strictObject({
          ad: Ad.describe(AD_ACIKLAMASI),
          arac: z.enum(TOPLU_ARAMA_ARACLARI),
          girdi: AracGirdisi,
        }),
      )
      .max(ARAMA_AZAMI)
      .optional()
      .describe("Koşturulacak aramalar (en çok 10)."),
    belgeler: z
      .array(
        z
          .strictObject({
            ad: Ad.describe(AD_ACIKLAMASI),
            tr_uri: z.string().max(512).optional().describe("Mevzuat ya da karar adresi, örn. tr://kanun/6098/m344. tr_uri ve kimlik alanlarından tam biri yazılır."),
            kimlik: z.string().max(256).optional().describe("Arama sonucundaki karar kimliği, örn. bedesten:<id>."),
            sorgu: z.string().max(METIN_AZAMI).optional().describe("Yazılırsa metnin yalnız bu konuyu anan bölümü gelir."),
            nereden: Nereden,
          })
          .refine((b) => (b.tr_uri === undefined) !== (b.kimlik === undefined), "tr_uri ve kimlik alanlarından tam biri yazılmalı"),
      )
      .max(BELGE_AZAMI)
      .optional()
      .describe("Metni istenen maddeler ve kararlar (en çok 10)."),
  })
  .superRefine((g, ctx) => {
    const gorulen = new Set<string>();
    for (const liste of ["atiflar", "aramalar", "belgeler"] as const) {
      for (const [i, { ad }] of (g[liste] ?? []).entries()) {
        if (gorulen.has(ad)) ctx.addIssue({ code: "custom", path: [liste, i, "ad"], message: "bu ad daha önce kullanıldı; üç listenin tamamında benzersiz olmalı" });
        gorulen.add(ad);
      }
    }
    if (gorulen.size === 0) ctx.addIssue({ code: "custom", message: "en az bir iş yazılmalı (atiflar, aramalar ya da belgeler)" });
    if (gorulen.size > IS_AZAMI) ctx.addIssue({ code: "custom", message: `üç listede toplam en çok ${IS_AZAMI} iş olabilir; işleri birkaç çağrıya bölün` });
    if (jsonBoyu(g) > GIRDI_AZAMI_KARAKTER) ctx.addIssue({ code: "custom", message: `bütün girdi en çok ${GIRDI_AZAMI_KARAKTER} karakter olabilir; işleri birkaç çağrıya bölün` });
  });
export type TopluSorguGirdisi = z.infer<typeof TopluSorguGirdisi>;

/** `girdiDogrula` + iki eksik söz: bilinmeyen alanın hangi işte olduğu (35 işlik çağrıda yoksa bulunamaz) ve `arac`a yazılabilecek değerler. */
export function topluGirdisiOku(ham: unknown): TopluSorguGirdisi {
  try {
    return girdiDogrula(TopluSorguGirdisi, ham);
  } catch (hata) {
    if (!(hata instanceof GirdiHatasi)) throw hata;
    const sorunlar = TopluSorguGirdisi.safeParse(ham).error?.issues ?? []; // iletilerle aynı sırada
    throw new GirdiHatasi(
      hata.sorunlar.map((ileti, i) => {
        const sorun = sorunlar[i];
        if (sorun?.code === "unrecognized_keys" && sorun.path.length > 0) return `${sorun.path.join(".")}: ${ileti}`;
        return sorun?.code === "invalid_value" ? `${ileti}; yazılabilecekler: ${sorun.values.join(", ")}` : ileti;
      }),
    );
  }
}

export const TOPLU_SORGU_TANIMI = {
  title: "Toplu sorgu",
  description:
    "İki ve daha çok madde, atıf ya da arama gerekiyorsa hepsini tek çağrıda isteyin; tek iş için tekli aracı kullanın. " +
    "belgeler (en çok 10): maddenin adresi (tr://kanun/4721/m166) ya da kararın kimliği; aynı kanunun maddeleri canlı isteği paylaşır. " +
    'atiflar (en çok 20): her öğe tek atıftır ("TBK m. 344", "3. HD 2020/1234 E. 2021/567 K."); atıfın yalnız varlığına ve künyesine bakılır: ' +
    "var olan ama yanlış yazılmış numara yakalanmaz, sözünüzü destekleyip desteklemediğini metninden siz okuyun. konu atıfla karşılaştırılmaz; yalnız atıf tutmazsa o konuda aday aranır. " +
    "aramalar (en çok 10): arac ve o aracın girdisi, aynen. Üç listede toplam en çok 35 iş. " +
    'Yanıtın başındaki dokum önce okunur: hangi iş yapıldı, hangisi yapılamadı, neden. Yapılamayan iş, boş dönen arama ve "bilinmiyor" hükmü "yok" demek değildir. ' +
    "kalanlar doluysa onu girdi olarak aynen yeniden gönderin. Adayın sözünüzü desteklediği doğrulanmamıştır: metnini okumadan kullanmayın. " +
    "Bir çağrıda canlı kaynağa en çok 12 istek gider, bunun en çok 3'ü karar araması ya da okumasıdır; çok sayıda karar konusu birkaç çağrıya bölünür. " +
    "Mevzuat konusu önce arşivde aranır. Sorgu ve metin günlüğe yazılmaz.",
  sema: TopluSorguGirdisi,
} as const;

/** İşleri koşturur. Girdi hatası `GirdiHatasi` fırlatır; kaynak sorunları ve tek işin hatası zarfın içindedir. */
export async function topluSorguZarfi(ctx: AracBaglami, girdi: unknown): Promise<Zarf> {
  return topluYurut(ctx, topluGirdisiOku(girdi));
}

export const topluSorguAraci = guvenli("toplu_sorgu", async (girdi: unknown, ctx: AracBaglami): Promise<CallToolResult> => zarfSonucu(await topluSorguZarfi(ctx, girdi)));

/**
 * Aracı kaydeder. Oturumda aynı anda tek toplu iş koşar: her MCP oturumu ayrı bir Durable Object'tir ve kayıt onun başında bir kez yapılır, işaret bu yüzden kapanıştadır. İkinci çağrı bekletilmez (istemcinin 60
 * saniyesi dolardı); bütün işleri `kalanlar`da, hemen döner. Tekli araçlar bu işarete bakmaz.
 */
export function topluSorguKaydet(server: McpServer, ctx: AracBaglami): void {
  let suruyor = false;
  const kos = guvenli("toplu_sorgu", async (girdi: unknown, baglam: AracBaglami): Promise<CallToolResult> => {
    const g = topluGirdisiOku(girdi);
    if (suruyor) return zarfSonucu(kosmadiZarfi(g, "mesgul", saatAl(baglam).simdi()));
    suruyor = true;
    try {
      return zarfSonucu(await topluYurut(baglam, g));
    } finally {
      suruyor = false;
    }
  });
  aracKaydet(server, "toplu_sorgu", TOPLU_SORGU_TANIMI, (girdi) => kos(girdi, ctx));
}
