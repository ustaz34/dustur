// Kanarya çalıştırıcısı (Task 17).
//
// Günde bir kez (`wrangler.jsonc` cron `17 6 * * *`, bkz. `zamanlanmis.ts`) her AKTİF kaynağın kanaryası çalışır: kaynağın kovasının bekçisine
// `{kaynak, islem: "kanarya", govde: {}, anahtar}` gönderilir. Kanarya sıradan bir çağrı gibi KOVA KUYRUĞUNDAN geçer (hız aralığı, tek eşzamanlılık,
// devre kesici; kanarya ayrıca kaynağı yormaz) ve gövdesini işçi kendi manifestinden alır. Bekçi sonucu kaynak başına saklar (`durum().son_kanarya`);
// `kaynak_saglik` ve federasyon (bozuk kanarya → `ayristirma_kaymasi`) oradan okur. Bu işlev ayrıca her kaynağın sonucunu döner.
//
//   - Yalnız `durum: aktif` manifestler çalışır; diğerleri için bekçiye gidilmez ve sonuçta yer almaz.
//   - `toplam` ya da dönen öğe sayısı `beklenen_en_az`'ın altındaysa (0 sonuç dahil), ayrıştırma kayması uyarısı varsa ya da adaptörün bildirdiği künye alanları boşaldıysa → `bozuk`; çağrı başarısızsa → `erisilemedi`
//     (`kanarya-sonucu.ts`: bekçinin sakladığıyla aynı değerlendirme).
//   - Bekçi RPC'si reddedilirse (DO sıfırlandı/aşırı yük) ya da biçimsiz yanıt verirse yalnız o kaynak `erisilemedi` olur (`bekciCagir`: `tr_isci_cevrimdisi/bekci_rpc`);
//     işlev hiçbir koşulda istisna fırlatmaz.
//   - Geçici hata (R3 M-5): çağrı `zaman_asimi`, `tr_isci_cevrimdisi` (köprü ısınması, bekçi RPC'si dahil) ya da `http_5xx` ile başarısız olursa kanarya BİR KEZ
//     `KANARYA_YENIDEN_DENEME_BEKLEME_MS` (60 sn) sonra yeniden denenir; ikinci sonuç esastır. Aksi halde tek bir ağ aksaması kaynağı ertesi cron'a (≤ 24 saat) kadar
//     `erisilemedi` gösterirdi. DEVRE AÇAN sebepler (`hiz_siniri`, `insan_dogrulamasi`, `http_403/418/428`, `baglanti_kesildi`) ve kalıcı hatalar denenmez: devre açıkken bekçi aynı
//     sonucu döner (ve `son_kanarya`'yı güncellemez; bu kabul edilen hüküm), kaynağa baskı yapılmaz. `bozuk` (çağrı tamam, içerik kötü) yeniden denenmez. Yeniden deneme yapılan satırda `yeniden_deneme: true` yazılır.
//     Birden çok güne bakan kanaryada (Resmî Gazete) yalnız düşen günden devam edilir, iki denemede toplam en çok üç istek gider (`kaynak/kanarya-govdesi.ts`). Bilinen sınır: bekçi RPC'si düştüyse kaç isteğin gittiği bilinmez, baştan sorulur.
//   - Bekçinin kendi reddi (`hiz_siniri` + `jeton_yok`/`kuyruk_dolu`, `bekci-reddi.ts`; C5) de geçicidir: çağrı kaynağa gitmedi, devre açılmadı; beklerken yer açılır (reddin önündeki işler
//     en çok 45 sn sürer). İki deneme de reddedilirse kaynak ÖLÇÜLMEMİŞTİR. Sözleşmede bunun ayrı durumu yoktur: sonuç `erisilemedi/hiz_siniri` olur (`bozuk`, kaynağın kötü yanıt verdiğini söylerdi) ve günlükte `neden` retin kodudur. Bekçi
//     reddettiği kanaryayı saklamaz: `kaynak_saglik` son gerçek ölçümü göstermeyi sürdürür, 36 saati aşınca `kanarya_eski` der.
//   - Kaynaklar eşzamanlı gönderilir; aynı kovadakileri bekçi sıraya dizer. En kalabalık kova `adalet_gm`dir (on kaynak), bekçi kuyruğu (10) aşılmaz.
//
// Test dikişleri (`KanaryaDikisi`): `manifestler` (varsayılan: üretilen paket), `bekci` (kova → bekçi ucu; varsayılan `env.BEKCI`), `saat` (varsayılan gerçek).
//
// Günlük: kaynak başına `{zaman, kova, kaynak, islem: "kanarya", olay: "kanarya_<durum>", sure_ms, sebep?, neden?}` (`sebep` yalnız `erisilemedi`; `neden` `bozuk`ta
// `KANARYA_BOZUK_NEDENLERI`, bekçinin reddinde `BEKCI_RETLERI` kodlarından biri; `yeniden_deneme: true` yalnız yeniden denenen kaynakta). Gövde, anahtar ve sayılar yazılmaz.

import type { CagriIstegi } from "./bekci";
import { bekciReddi } from "./bekci-reddi";
import { cagriAnahtari } from "./cagri-anahtari";
import type { Env } from "./env";
import { bekciCagir, type FederasyonBaglami, type FederasyonManifesti } from "./federasyon";
import { kanaryaBeklenenAlanlar } from "./kanarya-alanlari";
import { kanaryaSonucuNedenli, type KanaryaSonucu } from "./kanarya-sonucu";
import { manifestler as paketliManifestler } from "./manifestler";
import { GERCEK_SAAT, type Saat } from "./saat";
import { istanbulZamani, type CagriSonucu } from "./tipler";

export type { KanaryaSonucu } from "./kanarya-sonucu";

/** Kanaryanın manifestlerden okuduğu alanlar. Üretilen `Manifestler` ve test manifestleri bunu sağlar. */
export type KanaryaManifesti = FederasyonManifesti & { readonly kanarya: { readonly beklenen_en_az: number; readonly beklenen_toplam?: number | null; readonly govde?: Readonly<Record<string, unknown>> } };
export type KanaryaManifestleri = { readonly kaynaklar: Readonly<Record<string, KanaryaManifesti>> };

export type KanaryaDikisi = {
  manifestler?: KanaryaManifestleri;
  bekci?: FederasyonBaglami["bekci"];
  saat?: Saat;
  /** Başarılı kanaryanın yanıtı (kaynağın listesi): belge metni kanaryası ikinci kez istemesin (`metin-kanaryasi.ts`). */
  veriGor?: (kaynak: string, veri: unknown) => void;
};

const KANARYA = "kanarya";

/**
 * Geçici hatadan sonra kanaryanın yeniden denenmesine kadar bekleme (R3 M-5). Cron `waitUntil` ömrünü (M-11: canlıda ölçülecek) fazla zorlamamak için kısa; ağ aksamalarının çoğu için yeterli.
 * Gerçek bekleme `saat.bekle` ile yapılır (testler sahte saat verir).
 */
export const KANARYA_YENIDEN_DENEME_BEKLEME_MS = 60_000;

/**
 * Yeniden denemeye değer GEÇİCİ sebepler: devre açmayan, kaynağın değil aradaki katmanın/anlık aksamanın işareti (bekçinin kendi reddi dahil; kaynağın 429'u ve açık devre değil).
 * `Retry-After`'a uyulur (N-3): kaynak bizden, yeniden deneme beklememizden (`KANARYA_YENIDEN_DENEME_BEKLEME_MS`) UZUN beklememizi istediyse (ör. bakım 503'ü `Retry-After: 3600`) ikinci istek atılmaz;
 * süre bekleme süremize sığıyorsa ya da hiç bildirilmediyse tek deneme sürer.
 */
function gecicimi(sonuc: CagriSonucu): boolean {
  if (sonuc.tamam || sonuc.kanaryaSirasi === null) return false;
  if (sonuc.retryAfterSn !== undefined && sonuc.retryAfterSn * 1000 > KANARYA_YENIDEN_DENEME_BEKLEME_MS) return false;
  return sonuc.sebep === "zaman_asimi" || sonuc.sebep === "tr_isci_cevrimdisi" || /^http_5[0-9]{2}$/.test(sonuc.sebep) || bekciReddi(sonuc) !== null;
}

async function bekciyeSor(ctx: FederasyonBaglami, kaynak: string, m: KanaryaManifesti, govde: { sira?: number }): Promise<CagriSonucu> {
  try {
    const istek: CagriIstegi = { kaynak, islem: KANARYA, govde, anahtar: await cagriAnahtari(kaynak, KANARYA, govde) };
    return await bekciCagir(ctx, m.kova, istek);
  } catch {
    return { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "bekci_rpc" }; // `bekciCagir` zaten yakalar; anahtar hesabı gibi yerel bir hata için son çare
  }
}

function gunluk(satir: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify(satir));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

async function kaynakKanaryasi(ctx: FederasyonBaglami, saat: Saat, kaynak: string, m: KanaryaManifesti, veriGor: KanaryaDikisi["veriGor"]): Promise<KanaryaSonucu> {
  /** `sureMs` tek denemenin süresidir (aradaki bekleme dahil değil). */
  const dene = async (govde: { sira?: number } = {}): Promise<{ sonuc: CagriSonucu; sureMs: number }> => {
    const baslangic = saat.simdi();
    const sonuc = await bekciyeSor(ctx, kaynak, m, govde);
    return { sonuc, sureMs: Math.max(0, saat.simdi() - baslangic) };
  };
  let deneme = await dene();
  const yenidenDenendi = gecicimi(deneme.sonuc);
  if (yenidenDenendi) {
    await saat.bekle(KANARYA_YENIDEN_DENEME_BEKLEME_MS);
    const sira = deneme.sonuc.tamam ? undefined : deneme.sonuc.kanaryaSirasi;
    const ikinci = await dene(typeof sira === "number" ? { sira } : {});
    // İkinci sonuç esastır; bekçi onu kaynağa göndermediyse yeni bir ölçüm yoktur ve ilk sonuç kalır.
    if (bekciReddi(ikinci.sonuc) === null) deneme = ikinci;
  }
  const { sonuc, sureMs } = deneme;
  if (sonuc.tamam) veriGor?.(kaynak, sonuc.veri);
  const bitis = saat.simdi();
  const { sonuc: kanarya, neden: bozukNedeni } = kanaryaSonucuNedenli(kaynak, m.kanarya, sonuc, bitis, kanaryaBeklenenAlanlar(kaynak, m.kanarya.govde));
  const neden = bozukNedeni ?? bekciReddi(sonuc);
  gunluk({
    zaman: istanbulZamani(bitis),
    kova: m.kova,
    kaynak,
    islem: KANARYA,
    olay: `kanarya_${kanarya.durum}`,
    sure_ms: sureMs,
    ...(kanarya.sebep === undefined ? {} : { sebep: kanarya.sebep }),
    ...(neden === null ? {} : { neden }),
    ...(yenidenDenendi ? { yeniden_deneme: true } : {}),
  });
  return kanarya;
}

/** Her aktif kaynağın kanaryasını çalıştırır; kaynak kimliği → son sonuç. İstisna fırlatmaz. */
export async function kanaryaCalistir(env: Env, dikis: KanaryaDikisi = {}): Promise<Record<string, KanaryaSonucu>> {
  const manifestler: KanaryaManifestleri = dikis.manifestler ?? paketliManifestler;
  const saat = dikis.saat ?? GERCEK_SAAT;
  const ctx: FederasyonBaglami = { env, manifestler, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }), saat };
  const aktifler = Object.entries(manifestler.kaynaklar).filter(([, m]) => m.durum === "aktif");
  const sonuclar = await Promise.all(
    aktifler.map(async ([kaynak, m]): Promise<[string, KanaryaSonucu] | null> => {
      try {
        return [kaynak, await kaynakKanaryasi(ctx, saat, kaynak, m, dikis.veriGor)];
      } catch {
        return null; // beklenmeyen iç hata: bu kaynak sonuçta yer almaz, diğerleri etkilenmez
      }
    }),
  );
  return Object.fromEntries(sonuclar.filter((s): s is [string, KanaryaSonucu] => s !== null));
}
