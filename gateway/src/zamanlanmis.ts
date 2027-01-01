// Zamanlanmış işleyici (Task 17, Görev 10): Cron Trigger'ların çağırdığı `scheduled`. Dört cron vardır (`wrangler.jsonc` `triggers.crons`) ve işleyici `controller.cron` ifadesine göre ayırır:
//
//   "17 6 * * *"  06:17 UTC = 09:17 İstanbul. Günlük kanarya: her aktif kaynağın kanaryası kova kuyruğundan geçer; sonuç bekçide saklanır (`kanarya.ts`).
//   "30 0 * * *"  00:30 UTC = 03:30 İstanbul. Gece bakımı, dört BAĞIMSIZ adım: (1) vektörü yarım kalan belgeleri yeniden kuyruğa atar (`arsiv/kuyruk.ts` `geceYenidenKuyrukla`);
//                 (2) günlük değişiklik takibi: Resmî Gazete fihristi + Bedesten mevzuat türü göstergeleri (`arsiv/takip.ts` `gunlukTakip`);
//                 (3) kaynak nöbeti: uyum kurallarının dayandığı kanunlar (`uyum/nobet.ts` `kaynakNobeti`);
//                 (4) soğuk arşivin iki mahkemedeki sınır günü KV'de tazelenir (`karsi-tez/aday.ts` `sonTarihiTazele`). Biri düşerse sonrakiler yine çalışır. En sonda `kaynak_saglik`in parça sayımı `is_durumu`na yazılır.
//   "3,13,23,33,43,53 * * * *"  On dakikada bir: vektörü bekleyen belge varken arşiv kuyruğunu doldurur (`arsiv/kuyruk.ts` `vektorKuyrugunuDoldur`). Dakikaları gece işinin 30'una denk gelmez:
//                 ikisi aynı anda koşup aynı belgeleri atmasın. En sonda, UTC 19.00–23.59 ve 02.00–04.59 arasında, Resmî Gazete dizininin geriye doldurması (`arsiv/rg-dizini.ts` `rgGeriDoldurmaUyanisi`; `RG_GERI_DOLDURMA_GECELIK` yokken kapalıdır).
//   "50 2 * * *"  02:50 UTC = 05:50 İstanbul. Doktrin künyeleri (`doktrin/topla.ts` `doktrinDeposunuTazele`): her gece uyanır, bu ayın deposu varsa hemen döner; toplama ayda bir gecedir.
//                 Deponun hazır olduğu gecelerde OpenAIRE'nin bir yıl dilimi toplanır (`doktrin/openaire-topla.ts` `openaireDiliminiTazele`; `OPENAIRE_DILIMLERI` boşsa kapalıdır).
//
// Tanınmayan bir ifade (örn. `wrangler dev --test-scheduled`, bunların dışında bir cron) kanaryayı çalıştırır: bu, tek cron'luk eski davranıştır.
//
// Her iş bitince `is_durumu`na izini yazar (`arsiv/is-izi.ts`): son koşu, son başarı, düştüyse sabit adı. Uzun süredir başarmayan işi `kaynak_saglik` söyler.
//
// İşler `ctx.waitUntil` altında çalışır ve işleyici beklemeden döner: kovalardaki hız aralıkları (3,5 sn'ye kadar) yüzünden bütün kanaryaların bitmesi onlarca saniye sürebilir; Workers çalışma zamanı
// `waitUntil` sözü bitene kadar isolate'i canlı tutar. `kanaryaCalistir` istisna fırlatmaz; sonuçları bekçilerde saklanır ve günlüğe kaynak başına bir satır yazılır (`kanarya.ts`). Gece adımlarının hatası
// yakalanır ve yalnız sabit bir satır yazar (`{olay:"gece_yeniden_kuyruk_hatasi"}` / `{olay:"gunluk_takip_hatasi"}` / `{olay:"kaynak_nobeti_hatasi"}` / `{olay:"sinir_gunu_hatasi"}`; doktrinde `{olay:"doktrin_toplama_hatasi"}` / `{olay:"openaire_toplama_hatasi"}`); kuyruğa girmeyen belgeler ve tamamlanmayan takip günleri ertesi gece yeniden denenir.
// Kanarya turu iki sabit tanı satırı yazar (R3 M-11): `kanarya_turu_basladi` (tur başında) ve `kanarya_turu_bitti` (tur sonunda; süre ve durum sayıları). Cron'da `waitUntil` ömrünün kesilip
// kesilmediği çevrimdışı doğrulanamadı: günlükte "başladı" var ama "bitti" yoksa tur yarıda kesilmiştir (en kötü durumda kanarya yarım kalır; sonuçlar bekçide saklandığından biten kaynaklar kaybolmaz).
// İlk canlı cron'dan sonra bu iki satıra ve kaynak başına `kanarya_*` satırlarına bakın (yayın sonrası kontrol listesi). Satırlar yalnız zaman, süre ve sayı taşır: sorgu/gövde/kaynak adı yok.
// Kanarya turunun ardından günün payı kadar kaynağın BELGE METNİ denenir (`metin-kanaryasi.ts`).
// Kanarya turunun ve gece adımının sonunda arıza kaydı yenilenir (`ariza-yenile.ts`; istisna fırlatmaz, KV yoksa hiçbir şey yapmaz).
// Takip, kaynakların manifest durumu `aktif` değilse hiçbir istek yapmadan döner (`resmi_gazete` 2026-12-23'te açıldı; `olculecek` yapılırsa takip yine istek atmaz).
//
// `index.ts` bu işleyiciyi Worker'ın varsayılan dışa aktarımına (OAuth sağlayıcısının `fetch`'i yanına) bağlar.

import { arizalariYenile } from "./ariza-yenile";
import { arsivBaglami, type ArsivBaglami } from "./arsiv/baglam";
import { hataAdi, isIziYaz, type ZamanliIs } from "./arsiv/is-izi";
import { geceYenidenKuyrukla, vektorKuyrugunuDoldur } from "./arsiv/kuyruk";
import { rgGeriDoldurmaUyanisi } from "./arsiv/rg-dizini";
import { saglikSayiminiYaz } from "./arsiv/saglik";
import { gunlukTakip } from "./arsiv/takip";
import { openaireDiliminiTazele } from "./doktrin/openaire-topla";
import { doktrinDeposunuTazele, type DoktrinOrtami } from "./doktrin/topla";
import type { Env } from "./env";
import { kanaryaCalistir, type KanaryaDikisi } from "./kanarya";
import { manifestler as paketliManifestler } from "./manifestler";
import type { KanaryaSonucu } from "./kanarya-sonucu";
import { sonTarihiTazele } from "./karsi-tez/aday";
import { GERCEK_SAAT } from "./saat";
import { istanbulZamani } from "./tipler";
import { kaynakNobeti } from "./uyum/nobet";

/** Günlük kanarya: 06:17 UTC. */
export const KANARYA_CRONU = "17 6 * * *";
/** Gece arşiv bakımı: 00:30 UTC = 03:30 İstanbul. */
export const GECE_CRONU = "30 0 * * *";
/** Vektör kuyruğunu doldurma: on dakikada bir. */
export const DOLDURMA_CRONU = "3,13,23,33,43,53 * * * *";
/** Doktrin künyelerinin aylık toplanması: 02:50 UTC = 05:50 İstanbul (her gece yoklar). */
export const DOKTRIN_CRONU = "50 2 * * *";

/** `arsiv` yalnız testler içindir (sahte gömme/Vectorize bağlamı); üretimde `geceYenidenKuyrukla` kendi bağlamını kurar. `rgGecelik`: testte `RG_GERI_DOLDURMA_GECELIK` yerine. */
export type ZamanlanmisDikisi = KanaryaDikisi & { arsiv?: ArsivBaglami; rgGecelik?: number };

/** Sabit tanı satırı; günlük yazılamasa bile istisna fırlatmaz. */
function tanilamaSatiri(satir: Record<string, unknown>, tur: "log" | "error" = "log"): void {
  try {
    console[tur](JSON.stringify(satir));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

/** İşin izi (`arsiv/is-izi.ts`); `neden` null: başarı. */
function izYaz(env: Env, dikis: ZamanlanmisDikisi, ad: ZamanliIs, neden: string | null): Promise<void> {
  const arsivEnv: Partial<Env> | undefined = dikis.arsiv?.env; // testte eksik bağlam verilebilir
  const db: D1Database | undefined = arsivEnv?.ARSIV_SICAK ?? env.ARSIV_SICAK;
  return isIziYaz(db, ad, neden, (dikis.saat ?? GERCEK_SAAT).simdi());
}

/**
 * İşin hiçbir şey yapmadığını söyleyen sonuçlar: nöbetin ve toplamaların (`atlandi`, `yetersiz`, eksik ayar), vektör işlerinin (`kuyruk.ts` `AtlamaNedeni`) dönüşü; takibin hiç koşmadığını ya da yarıda kaldığını
 * söyleyen uyarıları (öbür uyarıları tek belgenin ya da günündür).
 */
const DUSME_SONUCU = /^(atlandi|yetersiz|takip_beklenmeyen_hata|takip_kaynak_kapali|kuyruk_olculemedi|kuyruk_ilerlemiyor|basarisiz_birikti|(ayar|kota):\w+)$/;

/**
 * İşi koşar ve izini yazar; istisna fırlatmaz (sabit günlük satırı `hataOlayi`). İş fırlatmadan da düşebilir: sonucu ya da uyarılarından biri `DUSME_SONUCU` ise.
 * Sonucu, düşen işte `undefined` döner.
 */
async function izli<T>(env: Env, dikis: ZamanlanmisDikisi, ad: ZamanliIs, hataOlayi: string, is: () => Promise<T>): Promise<T | undefined> {
  let sonuc: T | undefined;
  let neden: string | null;
  try {
    sonuc = await is();
    neden = [sonuc].flat().map(String).find((s) => DUSME_SONUCU.test(s)) ?? null;
  } catch (e) {
    hataSatiri(hataOlayi);
    neden = hataAdi(e);
  }
  await izYaz(env, dikis, ad, neden);
  return sonuc;
}

/**
 * Kanarya turu: `kanaryaCalistir` (istisna fırlatmaz) + başlangıç/bitiş tanı satırları ve iz. Dönen değer `kanaryaCalistir`'ınkiyle aynıdır.
 */
async function kanaryaTuru(env: Env, dikis: ZamanlanmisDikisi): Promise<Record<string, KanaryaSonucu>> {
  const saat = dikis.saat ?? GERCEK_SAAT;
  const baslangic = saat.simdi();
  tanilamaSatiri({ zaman: istanbulZamani(baslangic), olay: "kanarya_turu_basladi" });
  const listeler = new Map<string, unknown>();
  const sonuclar = await kanaryaCalistir(env, { ...dikis, veriGor: (kaynak, veri) => void listeler.set(kaynak, veri) });
  const bitis = saat.simdi();
  const degerler = Object.values(sonuclar);
  const say = (durum: KanaryaSonucu["durum"]): number => degerler.filter((s) => s.durum === durum).length;
  tanilamaSatiri({
    zaman: istanbulZamani(bitis),
    olay: "kanarya_turu_bitti",
    sure_ms: Math.max(0, bitis - baslangic),
    kaynak_sayisi: degerler.length,
    saglikli: say("saglikli"),
    bozuk: say("bozuk"),
    erisilemedi: say("erisilemedi"),
  });
  await izYaz(env, dikis, "kanarya", null); // yarıda kesilen tur buraya ulaşmaz: izi eski kalır
  await arizalariYenile(env, dikis); // kanarya haberi metin turunu beklemez; istisna fırlatmaz
  // Araç modüllerini yükler: yalnız bu turda gerekir. Her gün fırlatan tur izinden anlaşılır.
  await izli(env, dikis, "metin_turu", "metin_turu_hatasi", async () => (await import("./metin-kanaryasi")).metinTuru(env, dikis, listeler));
  await arizalariYenile(env, dikis); // istisna fırlatmaz
  return sonuclar;
}

/** Sabit hata satırı. */
function hataSatiri(olay: string): void {
  tanilamaSatiri({ olay }, "error");
}

/**
 * Gece adımı: istisna fırlatmaz. Adımlar birbirinden bağımsızdır (`izli`): biri düşse de sonrakiler çalışır. Takip (`gunlukTakip`) ve nöbet (`kaynakNobeti`) kendi içinde de istisna
 * fırlatmaz: düştükleri dönen sonuçtan okunur.
 */
async function geceAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  await izli(env, dikis, "gece_vektor", "gece_yeniden_kuyruk_hatasi", () => geceYenidenKuyrukla(env, dikis.arsiv));
  const ortak = {
    ...(dikis.manifestler === undefined ? {} : { manifestler: dikis.manifestler }),
    ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }),
  };
  await izli(env, dikis, "takip", "gunluk_takip_hatasi", async () => (await gunlukTakip(env, dikis.arsiv, undefined, ortak)).uyarilar);
  await izli(env, dikis, "nobet", "kaynak_nobeti_hatasi", () => kaynakNobeti(env, { ...ortak, ...(dikis.saat === undefined ? {} : { saat: dikis.saat }) }));
  let sinirNedeni: string | null = null;
  for (const mahkeme of ["yargitay", "danistay"] as const) {
    try {
      await sonTarihiTazele(dikis.arsiv ?? arsivBaglami(env), mahkeme);
    } catch (e) {
      hataSatiri("sinir_gunu_hatasi");
      sinirNedeni ??= hataAdi(e);
    }
  }
  await izYaz(env, dikis, "sinir_gunu", sinirNedeni); // iki mahkeme tek iş: biri düşse düşmüştür
  // Gecenin yazdıklarını sayar. İzi yoktur: düşerse `kaynak_saglik` o anda sayar.
  try {
    if ((dikis.arsiv?.env ?? env).ARSIV_SICAK !== undefined) await saglikSayiminiYaz(dikis.arsiv ?? arsivBaglami(env));
  } catch {
    hataSatiri("saglik_sayimi_hatasi");
  }
  // En sonda: yukarıdaki işlerin sonucunu okur.
  await arizalariYenile(env, dikis);
}

/**
 * Doktrin adımı: istisna fırlatmaz; düşen gece ertesi gece yeniden denenir (bu ayın deposu yazılmamıştır). Sonucu `topla.ts` günlüğe yazar.
 * OpenAIRE ancak bu ayın deposu zaten varsa çalışır: aylık toplama gecesinin süresinden almaz, düşmesi depoyu etkilemez.
 */
async function doktrinAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  const saat = dikis.saat ?? GERCEK_SAAT;
  // `fetch` nesne üyesi olarak çağrılırsa Workers "Illegal invocation" verir: sarılır.
  const ortam: DoktrinOrtami = { env, getir: (girdi, secenek) => fetch(girdi, secenek), saat, bekle: (ms) => saat.bekle(ms) };
  if ((await izli(env, dikis, "doktrin", "doktrin_toplama_hatasi", () => doktrinDeposunuTazele(ortam))) !== "guncel") return;
  await izli(env, dikis, "openaire", "openaire_toplama_hatasi", () => openaireDiliminiTazele(ortam));
}

/**
 * On dakikalık adım: vektör kuyruğunu doldurur (düşen tur on dakika sonra yeniden denenir), EN SONDA Resmî Gazete dizinini geriye doldurur (`RG_GERI_DOLDURMA_GECELIK` yokken hiçbir şey yapmaz).
 * İkincisinin hatası ayrı yakalanır: öbür işi ve onun izini bozmaz.
 */
async function doldurmaAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  await izli(env, dikis, "vektor_doldurma", "vektor_doldurma_hatasi", () => vektorKuyrugunuDoldur(env, dikis.arsiv));
  const saat = dikis.saat ?? GERCEK_SAAT;
  try {
    await rgGeriDoldurmaUyanisi(env, {
      manifestler: dikis.manifestler ?? paketliManifestler,
      ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }),
      ...(dikis.rgGecelik === undefined ? {} : { gecelik: dikis.rgGecelik }),
      simdi: () => saat.simdi(),
    });
  } catch {
    hataSatiri("rg_dizini_hatasi");
  }
}

/** `dikis` yalnız testler içindir (sahte bekçi, manifest, saat, arşiv bağlamı); üretimde varsayılanlar kullanılır (`zamanlanmis`). */
export function zamanlanmisKur(dikis: ZamanlanmisDikisi = {}): ExportedHandlerScheduledHandler<Env> {
  return async (denetleyici, env, ctx) => {
    if (denetleyici.cron === GECE_CRONU) ctx.waitUntil(geceAdimi(env, dikis));
    else if (denetleyici.cron === DOLDURMA_CRONU) ctx.waitUntil(doldurmaAdimi(env, dikis));
    else if (denetleyici.cron === DOKTRIN_CRONU) ctx.waitUntil(doktrinAdimi(env, dikis));
    else ctx.waitUntil(kanaryaTuru(env, dikis));
  };
}

export const zamanlanmis = zamanlanmisKur();
