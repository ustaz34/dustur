// Kapının GERÇEK `mevzuat_getir` yanıtı (test yardımcısıdır; test dosyası değildir): aracın kendisi koşar, yalnız en alttaki kaynak çağrıları (bekçi), saat ve depolar sahtedir. Ağ yoktur.
//
// Neden: `kural-dogrula` testleri zarfı elle kurarsa kapının hiç üretmediği bir künyeyle geçebilir (son inceleme S2-M1). Kapı, metin mevzuat.gov.tr yedeğinden gelse de künyeyi HER ZAMAN Bedesten
// kaydından yazar; metnin asıl kaynağını yalnız `bedesten_metin_servisi_yok` uyarısı söyler.

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { mevzuatGetir } from "../../src/araclar/mevzuat";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import { sha256Hex } from "../../src/ozet";
import type { Belge, CagriSonucu, MevzuatKunye, Sonuc } from "../../src/tipler";
import aktifJson from "../manifestler/aktif.json";

export type SahteKanun = {
  no: string;
  /** Bedesten metin servisinin verdiği madde metni. Verilmezse servis (tek madde ve tam metin) 404 döner ve kapı mevzuat.gov.tr'ye düşer. */
  bedestenMadde?: string;
  /** mevzuat.gov.tr'deki bütün kanun metni (kapı istenen maddeyi buradan ayıklar). Verilmezse o servis de 404 döner. */
  govMetni?: string;
  /** Arşivdeki donuk kanun metni: canlı zincir düşerse kapı bunu `bayat_veri` ile sunar. Verilmezse arşiv kapalıdır. */
  arsivMetni?: string;
};

const AD = "Deneme Kanunu";
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

function kunye(kaynak: "bedesten" | "mevzuat_gov", no: string): MevzuatKunye {
  const ortak = { tip: "mevzuat", kaynak, mevzuat_no: no, ad: AD, rg_tarihi: "2016-04-07", rg_sayisi: "29677", gerekce_id: null, tr_uri: `tr://kanun/${no}`, ...AYRILMIS } as const;
  return kaynak === "bedesten"
    ? { ...ortak, kimlik: "bedesten_mevzuat:104383", tur: "Kanun", tertip: null, resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/104383" }
    : { ...ortak, kimlik: `mevzuat_gov:1.5.${no}`, tur: "1", tertip: "5", resmi_link: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=${no}&MevzuatTur=1&MevzuatTertip=5` };
}

const dugum = (madde: string): Sonuc => ({ tip: "madde_dugumu", madde_id: `m${madde.replace("/", "")}`, madde_no: madde, baslik: `Madde ${madde}`, cocuklar: [], ...AYRILMIS });
const liste = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const YOK: CagriSonucu = { tamam: false, sebep: "http_404", ayrinti: "belge_servisi" };

async function belgeYaniti(metin: string | undefined): Promise<CagriSonucu> {
  if (metin === undefined) return YOK;
  const ham = new TextEncoder().encode(metin);
  const belge: Belge = { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
  return { tamam: true, veri: belge };
}

/** Sıcak arşivin tek belgelik sahtesi: `sicakBelgeGetir`in iki sorgusuna (belge satırı, parçalar) yanıt verir. */
function sahteArsiv(k: SahteKanun): ArsivBaglami | null {
  if (k.arsivMetni === undefined) return null;
  // `tertip`: kapı, serisi bilinmeyen kanunu arşivden sunmaz (`kanunKimligiYazilabilir`)
  const satir = { kunye_json: JSON.stringify({ ...kunye("bedesten", k.no), tertip: "5" }), tamlik: "tam", kaynak_kolu: "arsiv_tohum", alinma_zamani: "2026-12-15T00:00:00.000Z", es_kimlikler_json: "[]" };
  const db = { prepare: () => ({ bind: () => ({}) }), batch: async () => [{ results: [satir] }, { results: [{ ham: k.arsivMetni }] }] };
  return { env: { ARSIV_SICAK: db }, saat: () => new Date(Date.UTC(2026, 11, 20, 9)) } as unknown as ArsivBaglami;
}

/**
 * `sahteIstemci`ye verilecek yanıtlayıcı: `mevzuat_getir` çağrısını kapının gerçek aracıyla yanıtlar (MCP istemcisinin göreceği `CallToolResult`). Bedesten araması ve madde ağacı sağlıklıdır;
 * madde metninin nereden geldiğini `SahteKanun` belirler.
 */
export function gercekMevzuatGetir(k: SahteKanun): (ad: string, argumanlar: unknown) => Promise<CallToolResult> {
  const yanitlar: Record<string, () => CagriSonucu | Promise<CagriSonucu>> = {
    "bedesten/mevzuat_ara": () => liste([kunye("bedesten", k.no)]),
    "bedesten/madde_agaci": () => liste(["1", "2", "3", "4", "4/A", "5", "6", "7", "8", "9"].map(dugum)),
    "bedesten/madde_getir": () => belgeYaniti(k.bedestenMadde),
    "bedesten/mevzuat_metni": () => YOK,
    "mevzuat_gov/ara": () => liste([kunye("mevzuat_gov", k.no)]),
    "mevzuat_gov/metin": () => belgeYaniti(k.govMetni),
  };
  return async (ad, argumanlar) => {
    if (ad !== "mevzuat_getir") throw new Error(`beklenmeyen araç: ${ad}`);
    const arkaPlan: Promise<unknown>[] = [];
    const ctx: FederasyonBaglami = {
      env: {
        KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } as unknown as KVNamespace,
        HAM: { head: async () => null, put: async () => ({}) } as unknown as R2Bucket,
      },
      manifestler: aktifJson as unknown as FederasyonManifestleri,
      bekci: () => ({
        cagir: async (istek: CagriIstegi) => {
          const yanit = yanitlar[`${istek.kaynak}/${istek.islem}`];
          if (yanit === undefined) throw new Error(`beklenmeyen kaynak çağrısı: ${istek.kaynak}/${istek.islem}`);
          return yanit();
        },
        durum: async () => ({ devre: "kapali", son_kanarya: {} }),
      }),
      // Süre bütçesi hiç dolmaz: bekleme yalnız iptalle çözülür.
      saat: { simdi: () => Date.UTC(2026, 11, 20, 9), bekle: (_ms, iptal) => new Promise((coz) => iptal?.addEventListener("abort", () => coz(), { once: true })) },
      arkaPlan: (soz) => void arkaPlan.push(soz),
      arsiv: sahteArsiv(k),
    };
    const sonuc = await mevzuatGetir(argumanlar, ctx);
    await Promise.all(arkaPlan);
    return sonuc;
  };
}
