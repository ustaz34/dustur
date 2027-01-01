// `ceza_tutari`: idari para cezasının istenen yıldaki tutarı. Burada yalnız girdi, araç tanımı, zarf ve kayıt vardır; hesap `ceza/hesap.ts`, veri `ceza/veri.ts`tedir.
// Kaynak siteye istek gitmez, arşiv okunmaz. İpucu hiçbir zaman `auto_proceed` değildir: sonuç hesaptır ve hangi yılın tutarının uygulanacağını araç seçmez.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { cezaHesapla } from "../ceza/hesap";
import { girdiDogrula, saatAl, type FederasyonBaglami } from "../federasyon";
import { girdiCevirici } from "../girdi-donustur";
import { kanunNosuHatasi, kisaltmadanNo } from "../mevzuat-adi";
import { istanbulZamani, type CezaTutariSonucu } from "../tipler";
import type { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aracKaydet, guvenli, zarfKur, zarfSonucu } from "./ortak";

const yil = z.number().int().min(1900).max(2100);

export const CezaTutariGirdisi = z
  .strictObject({
    kanun_no: z
      .string()
      .meta({ pattern: "^[1-9][0-9]{0,8}$" })
      .refine((s) => /^[1-9][0-9]{0,8}$/.test(s), { error: (s) => kanunNosuHatasi("kanun_no", s.input) })
      .optional()
      .describe("Cezayı düzenleyen kanunun numarası, yalnız rakam (ör. 6698). Yazılmazsa tutar ve tutar_yili zorunludur."),
    yil: yil.optional().describe("Tutarı istenen takvim yılı. Yazılmazsa İstanbul'da bugünün yılı. Hangi yılın tutarının uygulanacağını araç seçmez."),
    tutar: z.number().int().min(1).max(1_000_000_000_000).optional().describe("Bilinen maktu tutar, tam TL (kanunda ya da eski tebliğde yazan). tutar_yili ile birlikte verilir. Yüzde ya da ciro oranlı (nispi) ceza yazılmaz."),
    tutar_yili: yil.optional().describe("tutar'ın geçerli olduğu ilk takvim yılı: tutarı getiren ya da son değiştiren hükmün yürürlüğe girdiği yıl. Kanunun kabul yılı ile karıştırmayın; bilmiyorsanız maddenin değişiklik notuna bakın."),
  })
  .superRefine((g, ctx) => {
    const sorun = (alan: string, message: string): void => ctx.addIssue({ code: "custom", path: [alan], message });
    if (g.tutar !== undefined && g.tutar_yili === undefined) sorun("tutar_yili", "tutar verildiyse tutar_yili da yazılır");
    else if (g.tutar === undefined && g.tutar_yili !== undefined) sorun("tutar", "tutar_yili verildiyse tutar da yazılır");
    else if (g.kanun_no === undefined && g.tutar === undefined) sorun("kanun_no", "kanun_no ya da tutar ile tutar_yili yazın");
  });

girdiCevirici(CezaTutariGirdisi.shape.kanun_no.unwrap(), kisaltmadanNo);

/** Açıklama en çok 2.048 karakterdir (önekle). İlk sözler ajanın sorarken kullandıklarıdır. */
export const CEZA_TUTARI_TANIMI = {
  title: "İdari para cezasının bu yılki tutarı",
  description:
    "İdari para cezası bu yıl kaç TL, güncel alt ve üst sınır, yeniden değerlenmiş tutar diye sorulduğunda çağırın; tutarı kendiniz hesaplamayın. " +
    "Kabahatler Kanunu m.17/7'ye göre maktu tutarı her yılın yeniden değerleme oranıyla (2005–2026) artırır, kuruşu her yıl atar ve adımlarını yıl, oran ve dayanak adresiyle verir. " +
    "kanun_no: 6698 (KVKK m.18) için bentlerin tutarları gömülüdür. 2026 ve 2027 tutarlarının resmî tebliği biliniyorsa (ör. 6502, 6102, 2872, 6563, 6446) önce tebliğin yerini söyler: tutarı oradan okuyun. " +
    "Vergi Usul Kanunu (213) için hesap yapmaz. Başka kanunda tutar ve tutar_yili yazın. " +
    "Nispi (ciro, değer yüzdesi) cezayı hesaplamaz; hangi yılın tutarının uygulanacağını seçmez; 2028 ve sonrasının oranını tahmin etmez. " +
    "uyarilar alanını ve notları kullanıcıya aktarın. Sonuç hesaptır: kurumun ilan ettiği tutar varsa o geçerlidir. Yanıt hukuki görüş değildir.",
  sema: CezaTutariGirdisi,
} as const;

const NOTLAR = [
  "Nispi nitelikteki cezalar (ciro ya da değer yüzdesi) bu hesaba girmez.",
  "Uygulanacak yıl fiilin işlendiği yıla göre değişebilir; hangi yılın tutarının uygulanacağını araç seçmez.",
  "Sonuç hesaptır; kurumun ilan ettiği tutar varsa o geçerlidir.",
  "Yanıt hukuki görüş değildir.",
];

export async function cezaTutariZarfi(ctx: FederasyonBaglami, girdi: unknown): Promise<Zarf> {
  const g = girdiDogrula(CezaTutariGirdisi, girdi);
  const simdi = saatAl(ctx).simdi();
  const h = cezaHesapla({ ...g, yil: g.yil ?? Number(istanbulZamani(simdi).slice(0, 4)) });
  const sonuc: CezaTutariSonucu = { tip: "ceza_tutari", ...h, validity_signal: null, bayatlik: null, consensus_signal: null };
  const hesapsiz = h.tutarlar.length === 0 && h.resmi_teblig === null;
  return zarfKur({
    durum: "sonuc_var",
    uyari: ["hukuki_gorus_degildir", ...(hesapsiz ? ["hesaplanamadi"] : [])],
    kaynaklarDurumu: [{ kaynak: "hesap", durum: "tamam" }],
    sorgu: g,
    notlar: NOTLAR,
    toplam: 1,
    sonuclar: [sonuc],
    ihtiyat: true,
    simdi,
  });
}

export const cezaTutariAraci = guvenli("ceza_tutari", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await cezaTutariZarfi(ctx, girdi)));

export function cezaTutariAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "ceza_tutari", CEZA_TUTARI_TANIMI, (girdi) => cezaTutariAraci(girdi, ctx));
}
