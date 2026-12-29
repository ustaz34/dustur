// `kunye_dogrula` aracı (Task 16): atıf doğrulamanın MCP yüzü. Çekirdek `../kunye-dogrula.ts`'tedir (doğrulama kuralları, sınırlar, zarf).
//
// Araç sonucu bir zarftır (`zarfSonucu`); geçersiz girdi `isError` + Türkçe ileti olur (`hataSonucu`), kaynak sorunları ise atıf başına `bilinmiyor` +
// hata kodu olarak zarfın içindedir. Girdi şeması `KunyeDogrulaGirdisi` (strict zod); istemciye giden JSON Schema ondan türetilir (`aracKaydet`).
//
// Açıklama en çok 2.048 karakterdir, kritik bilgi ilk 500'dedir (test/araclar-listesi.test.ts). Sığmayan ayrıntı alan açıklamalarındadır: tanınan öbür yazımlar ve fıkra `metin`, daire adı `atiflar`,
// alıntı eşleştirme `alinti`; kuralların tamamı çekirdeğin dosya başındadır.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import type { FederasyonBaglami } from "../federasyon";
import { BELGE_SINIRI, DUZENLEME_SINIRI, KAPSAM_YILI, KunyeDogrulaGirdisi, kunyeDogrula, YAYIM_GECIKMESI_GUN } from "../kunye-dogrula";
import type { AracBaglami } from "./baglam";
import { kirp } from "../metin-kesimi";
import { listeyiSigdir } from "../yanit-boyu";
import type { Zarf } from "../zarf";
import { aracKaydet, guvenli, zarfSonucu } from "./ortak";

export { KunyeDogrulaGirdisi };

/** Notun atıflarının hepsi verilmeyenlerden mi (`atif_3: …`, `atif_7, atif_9: …`)? */
const dusenAtfinNotu = (not: string, verilen: number): boolean => {
  const bas = /^atif_\d+(?:, atif_\d+)*: /.exec(not)?.[0];
  return bas !== undefined && [...bas.matchAll(/\d+/g)].every(([no]) => Number(no) > verilen);
};

/** Düşen atıfların sözüyle sayıldığı en çok karakter; gerisi kısa künyesiyle sayılır: hangisinin denetlenmediği her atıf için yazar. */
const DUSEN_LISTESI_AZAMI = 1_500;

/** Atfın numaraları. */
function kisaKunye(atif: Readonly<Record<string, unknown>>): string {
  const { tur, tr_uri, esas_no, karar_no, daire, no, madde } = atif as Partial<Record<string, string>>;
  return tur === "karar" ? `${daire ?? ""} E. ${esas_no ?? "?"} K. ${karar_no ?? "?"}`.trim() : tur === "kanun" ? `${no} m.${madde}` : (tr_uri ?? "?");
}

/** Hangi atıfların sonucu düştü: `metin`le çağıran ajan bunu yanıttan başka yerden bilemez. */
function dusenlerNotu(zarf: Zarf, verilen: number): string {
  const dusen = zarf.sonuclar.slice(verilen).flatMap((s) => (s.tip === "dogrulama" ? [s.atif as Readonly<Record<string, unknown>>] : []));
  // Metinden ayıklanan atfın kısa kimliği sözüdür.
  const sozlu = dusen.map((a) => `«${kirp(typeof a["metindeki"] === "string" ? a["metindeki"] : kisaKunye(a), 120)}»`);
  let [boy, n] = [0, 0];
  while (n < sozlu.length && (boy += sozlu[n]!.length + 2) <= DUSEN_LISTESI_AZAMI) n++;
  const kalan = dusen.slice(n).map(kisaKunye);
  return `atif_${verilen + 1} ve sonrasının sonucu yazılmadı, doğrulanmış SAYMAYIN: ${sozlu.slice(0, n).join(", ")}${kalan.length === 0 ? "" : `; ayrıca: ${kalan.join(", ")}`}. Bunları ayrı bir çağrıda atiflar ile ya da metnin kalan bölümünü ayrı bir çağrıda gönderin`;
}

export const kunyeDogrulaAraci = guvenli("kunye_dogrula", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const zarf = await kunyeDogrula(ctx, girdi);
  return zarfSonucu(listeyiSigdir(zarf, (n) => dusenlerNotu(zarf, n), dusenAtfinNotu));
});

export const KUNYE_DOGRULA_TANIMI = {
  title: "Künye ve atıf doğrula",
  description:
    "Yargıtay/Danıştay kararı ve mevzuat maddesi atıflarını kaynakta arar; uydurma atıfları yakalamak içindir. " +
    'var, kunye_eslesir, alinti_eslesir: true, false (yalnız kesin kanıtla) ya da "bilinmiyor". var=true yetmez, kunye_eslesir de true olmalı. Karar metni yalnız alinti verilirse okunur. ' +
    '"bilinmiyor", "yok" demek DEĞİLDİR. ' +
    'Arşive dayanan sonuç (dogrulama_kaynagi="arsiv") canlıda doğrulanmadı; alıntı arşivle ASLA doğrulanmaz, arşivde bulunmaması yokluk kanıtı DEĞİLDİR. Metni de gerekiyorsa toplu_sorgu. ' +
    "İddiayı denetlemez: maddenin metni (hukum) döner, karşılaştırın. " +
    "Metinden ayıklanan atıfta atif.metindeki çıkarıldığı sözü gösterir; söz başka bir kanunu ya da mahkemeyi anlatıyorsa sonuca güvenmeyin. " +
    `Kaynakta karar yoksa (bulunamadi): Yargıtay kararı ${KAPSAM_YILI["Yargıtay"]} ya da sonrasına ait ve en az ${YAYIM_GECIKMESI_GUN} günlükse var=false; daha eskisinde, daha yenisinde ve Danıştay'da kaynak eksik olduğundan var="bilinmiyor". ` +
    'Madde yoksa yalnız kanunun son maddesinden büyük numara var=false + bulunamadi alır; aradaki numara, harfli, ek ya da geçici madde ve kaynakta olmayan kanun "bilinmiyor"dur. ' +
    'Yürürlükten kaldırılmış kanun (818, 765) ve madde var=true + yururlukte="mulga" alır; öbür durumlarda yururlukte "bilinmiyor"dur, Anayasa Mahkemesi iptali yalnız nottadır. ' +
    'Yönetmelik/tebliğ: "… Yönetmeliği m. 14/2" (ad tek kayda uymalı) ya da atiflar {tur:"mevzuat", tr_uri}. ' +
    `Çağrıda en çok ${BELGE_SINIRI} ayrı kanun ya da karar ve 50 sn (yönetmelik/tebliğ en çok ${DUZENLEME_SINIRI}) işlenir; kalanı butce_asildi alır; hangi atıfların ne zaman yeniden sorulacağını not söyler. ` +
    "Tanınan yazım örnekleri: 'Yargıtay 9. HD 2026/6327 E., 2026/10989 K.', 'TBK m. 347'. " +
    "ayiklanamayan_atif_olasi: metinde sayılan ama doğrulanmayan atıf var. " +
    "alinti_yok: metin okundu, alıntı yok. " +
    'Fıkra yoksa kunye_uyusmaz, numarasızsa kunye_eslesir "bilinmiyor". Ek, geçici ve mükerrer madde adıyla sorulur: "geçici 3". ' +
    'Doğrulanamayan, arşive dayanan ya da "mulga" sonuçta, ayiklanamayan_atif_olasi ve olumsuz_bulgu_var uyarılarında agent_action_hint en az proceed_with_caveat olur.',
  sema: KunyeDogrulaGirdisi,
} as const;

export function kunyeDogrulaKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "kunye_dogrula", KUNYE_DOGRULA_TANIMI, (girdi) => kunyeDogrulaAraci(girdi, ctx));
}
