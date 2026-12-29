// `tr://{+yol}` kaynak şablonu (Task 15): kanonik `tr://` adresini okur ve tek bir Zarf JSON'u döner (`application/json`).
//
// Şablon `tr://{+yol}` olarak kaydedilir (brief'teki `tr://{yol}` DEĞİL): RFC 6570'te `{yol}` bir `/` içeremez, oysa adreslerin çoğu çok parçalıdır
// (`tr://kanun/6698/m5`); `{+yol}` ("reserved expansion") eğik çizgi dahil her şeyi yakalar. Hangi adresin neye gittiği SDK'da değil `ayristir`dedir.
//
// Yönlendirme (`depth: "full"`, `max_tokens: 8000`; metin bu bütçeyi aşarsa kesilir ve belge `devam_imleci` taşır, ama bir kaynak okumasında imleç
// girdisi yoktur: devam için ilgili araç (`karar_getir`/`mevzuat_getir`) aynı adresle çağrılır):
//   kanun, yonetmelik/teblig/cbk/khk/mulga → mevzuat_getir zinciri (`mevzuatGetirZarfi`)
//   rg               → günün fihristi, sonra `kalem_getir` (`rgKalemZarfi`); aynı okuyucuyu `mevzuat_getir(tr_uri)` de çağırır. Adres `resmi_gazete_ara` ile aynı sınırlarda
//                      denetlenir (1920-01-01 ≤ tarih ≤ bugün İstanbul; mükerrer 1–999999; sıra 0–9999): aşılırsa `KaynakHatasi`. Uzun metin bölüm bölüm
//                      okunur (`…/b2`, `…/b3`): sıradaki adres künyede (`sonraki_bolum`) ve nottadır; olmayan bölüm girdi hatasıdır (kaç bölüm olduğunu söyler).
//   yargitay/danistay/yerel/istinaf/aym → karar_getir zinciri (`kararGetirZarfi`; künye önbelleğinden ya da aramayla çözülür)
//   kurul            → karar_getir zinciri: bağlı kurumun belgesi (kvkk, reklam, rekabet, spk); metni verilmiyorsa ya da okunamadıysa yalnız künyesi. Bağlı olmayan kurumda
//                      kaynak_erisilemedi(kaynak_aktif_degil) zarfı, çağrı yapılmaz
//   ayrıştırılamayan adres → `KaynakHatasi` → JSON-RPC `InvalidParams` (kısa Türkçe ileti; adres değeri yansıtılmaz)
// Kaynak sorunları (erişilemedi, bulunamadı …) hata DEĞİL zarftır; yalnız geçersiz adres/girdi hatadır.
//
// Zarfın `sorgu` alanı `{tr_uri, depth, max_tokens}`dir (okunan adres ve uygulanan derinlik).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";

import { DerinlikHatasi } from "../derinlik";
import { GirdiHatasi, saatAl, type FederasyonBaglami } from "../federasyon";
import { istanbulZamani } from "../tipler";
import { ayristir, DIGER_MEVZUAT_TURLERI } from "../tr-uri";
import type { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { kararGetirZarfi } from "./karar";
import { mevzuatGetirZarfi } from "./mevzuat";
import { hataSonucu } from "./ortak";
import { rgAdresiCoz, rgAdresiGecerliMi, RG_MAX_TOKEN, RG_MUKERRER_AZAMI, RG_SIRA_AZAMI, rgKalemZarfi } from "./resmi-gazete";

export const KAYNAK_SABLONU = "tr://{+yol}";
export const KAYNAK_MIME = "application/json";
export const KAYNAK_MAX_TOKEN = RG_MAX_TOKEN;

const GECERSIZ_ADRES =
  "Geçersiz kaynak adresi: tr:// ile başlayan kanonik bir adres gerekir (küçük harf, sondaki / ve sorgu olmadan). " +
  "Örnekler: tr://kanun/6698/m5, tr://rg/2026-12-19/2, tr://yargitay/9-hukuk-dairesi/2024-512/2025-880";
const GECERSIZ_RG_ADRESI =
  `Geçersiz kaynak adresi: tr://rg adresinde tarih 1920-01-01 ile bugün (İstanbul) arasında, mükerrer 1–${RG_MUKERRER_AZAMI} ve sıra 0–${RG_SIRA_AZAMI} olmalı. ` +
  "Örnek: tr://rg/2026-12-19/2";

/** Geçersiz `tr://` adresi (kaynak okumasında girdi hatası). İleti SABİTTİR: adres değeri yansıtılmaz. */
export class KaynakHatasi extends Error {
  constructor(mesaj: typeof GECERSIZ_ADRES | typeof GECERSIZ_RG_ADRESI = GECERSIZ_ADRES) {
    super(mesaj);
    this.name = "KaynakHatasi";
  }
}

/** `uri` adresini okur; zarf döner. Geçersiz adres `KaynakHatasi`, geçersiz girdi `GirdiHatasi` fırlatır. */
export async function trKaynaginiOku(uri: string, ctx: FederasyonBaglami): Promise<Zarf> {
  const ayr = typeof uri === "string" ? ayristir(uri) : null;
  if (ayr === null) throw new KaynakHatasi();
  const istek = { depth: "full", max_tokens: KAYNAK_MAX_TOKEN } as const;
  const girdi = { tr_uri: uri, ...istek };

  if (ayr.tur === "kanun" || (DIGER_MEVZUAT_TURLERI as readonly string[]).includes(ayr.tur)) return imlecNotuyla(await mevzuatGetirZarfi(ctx, girdi), "mevzuat_getir");
  if (ayr.tur === "rg") {
    const adres = rgAdresiCoz(ayr.parcalar);
    if (!rgAdresiGecerliMi(adres, istanbulZamani(saatAl(ctx).simdi()).slice(0, 10))) throw new KaynakHatasi(GECERSIZ_RG_ADRESI);
    return rgKalemZarfi(ctx, adres, istek, girdi);
  }
  return imlecNotuyla(await kararGetirZarfi(ctx, girdi), "karar_getir"); // karar türleri ve kurul
}

/** Kaynak okuması imleç almaz: kesilen metnin devamı aracın kendisinden okunur. */
function imlecNotuyla(z: Zarf, arac: "karar_getir" | "mevzuat_getir"): Zarf {
  if (!z.belgeler.some((b) => b.devam_imleci !== null)) return z;
  const not = `kaynak okuması devam_imleci almaz: devamı için ${arac} aracını bu tr_uri, depth="full" ve devam_imleci ile çağırın`;
  return { ...z, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [...z.sorgu_yorumu.notlar, not] } };
}

/** Kaynak okuma hatalarını JSON-RPC hatasına çevirir: ileti kısa Türkçe, yığın/değer yok. */
function jsonRpcHatasi(hata: unknown): McpError {
  if (hata instanceof McpError) return hata;
  if (hata instanceof KaynakHatasi) return new McpError(ErrorCode.InvalidParams, hata.message);
  if (hata instanceof GirdiHatasi || hata instanceof DerinlikHatasi) {
    const sonuc = hataSonucu(hata, "tr_kaynagi");
    const metin = sonuc.content[0]?.type === "text" ? sonuc.content[0].text : "Geçersiz girdi";
    return new McpError(ErrorCode.InvalidParams, metin);
  }
  try {
    console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "arac_hatasi", islem: "tr_kaynagi" }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
  return new McpError(ErrorCode.InternalError, "Beklenmeyen hata: kaynak okunamadı. Biraz sonra yeniden deneyin.");
}

export function kaynakSablonunuKaydet(server: McpServer, ctx: AracBaglami): void {
  server.registerResource(
    "tr",
    new ResourceTemplate(KAYNAK_SABLONU, { list: undefined }),
    {
      title: "tr:// hukuk kaynağı",
      description:
        "Kanonik tr:// adresini okur ve araçlarla aynı Zarf biçiminde JSON döner. Örnekler: tr://kanun/6698/m5 (kanun maddesi), tr://rg/2026-12-19/2 (Resmî Gazete kalemi), " +
        "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880 (karar), tr://kurul/reklam/374 (kurul belgesi). Metin depth=full ve en çok 8000 token ile gelir, metni verilmeyen belgede yalnız künye; uzun Resmî Gazete kaleminin devamı künyedeki sonraki_bolum adresindedir (tr://rg/2026-12-19/2/b2); kaynak sorunları zarfın durum ve kaynaklar_durumu alanlarındadır.",
      mimeType: KAYNAK_MIME,
    },
    async (uri) => {
      try {
        const zarf = await trKaynaginiOku(uri.href, ctx);
        return { contents: [{ uri: uri.href, mimeType: KAYNAK_MIME, text: JSON.stringify(zarf) }] };
      } catch (hata) {
        throw jsonRpcHatasi(hata);
      }
    },
  );
}
