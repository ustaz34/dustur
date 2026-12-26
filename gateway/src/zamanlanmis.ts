// Zamanlanmış işleyici (Task 17, Görev 10): Cron Trigger'ların çağırdığı `scheduled`. Dört cron vardır (`wrangler.jsonc` `triggers.crons`) ve işleyici `controller.cron` ifadesine göre ayırır:
//
//   "17 6 * * *"  06:17 UTC = 09:17 İstanbul. Günlük kanarya: her aktif kaynağın kanaryası kova kuyruğundan geçer; sonuç bekçide saklanır (`kanarya.ts`).
//   "30 0 * * *"  00:30 UTC = 03:30 İstanbul. Gece bakımı, dört BAĞIMSIZ adım: (1) vektörü yarım kalan belgeleri yeniden kuyruğa atar (`arsiv/kuyruk.ts` `geceYenidenKuyrukla`);
//                 (2) günlük değişiklik takibi: Resmî Gazete fihristi + Bedesten mevzuat türü göstergeleri (`arsiv/takip.ts` `gunlukTakip`);
//                 (3) kaynak nöbeti: uyum kurallarının dayandığı kanunlar (`uyum/nobet.ts` `kaynakNobeti`);
//                 (4) soğuk arşivin iki mahkemedeki sınır günü KV'de tazelenir (`karsi-tez/aday.ts` `sonTarihiTazele`). Biri düşerse sonrakiler yine çalışır.
//   "3,13,23,33,43,53 * * * *"  On dakikada bir: vektörü bekleyen belge varken arşiv kuyruğunu doldurur (`arsiv/kuyruk.ts` `vektorKuyrugunuDoldur`). Dakikaları gece işinin 30'una denk gelmez:
//                 ikisi aynı anda koşup aynı belgeleri atmasın.
//   "50 2 * * *"  02:50 UTC = 05:50 İstanbul. Doktrin künyeleri (`doktrin/topla.ts` `doktrinDeposunuTazele`): her gece uyanır, bu ayın deposu varsa hemen döner; toplama ayda bir gecedir.
//                 Deponun hazır olduğu gecelerde OpenAIRE'nin bir yıl dilimi toplanır (`doktrin/openaire-topla.ts` `openaireDiliminiTazele`; `OPENAIRE_DILIMLERI` boşsa kapalıdır).
//
// Tanınmayan bir ifade (örn. `wrangler dev --test-scheduled`, bunların dışında bir cron) kanaryayı çalıştırır: bu, tek cron'luk eski davranıştır.
//
// İşler `ctx.waitUntil` altında çalışır ve işleyici beklemeden döner: kovalardaki hız aralıkları (3,5 sn'ye kadar) yüzünden bütün kanaryaların bitmesi onlarca saniye sürebilir; Workers çalışma zamanı
// `waitUntil` sözü bitene kadar isolate'i canlı tutar. `kanaryaCalistir` istisna fırlatmaz; sonuçları bekçilerde saklanır ve günlüğe kaynak başına bir satır yazılır (`kanarya.ts`). Gece adımlarının hatası
// yakalanır ve yalnız sabit bir satır yazar (`{olay:"gece_yeniden_kuyruk_hatasi"}` / `{olay:"gunluk_takip_hatasi"}` / `{olay:"kaynak_nobeti_hatasi"}` / `{olay:"sinir_gunu_hatasi"}`; doktrinde `{olay:"doktrin_toplama_hatasi"}` / `{olay:"openaire_toplama_hatasi"}`); kuyruğa girmeyen belgeler ve tamamlanmayan takip günleri ertesi gece yeniden denenir.
// Kanarya turu iki sabit tanı satırı yazar (R3 M-11): `kanarya_turu_basladi` (tur başında) ve `kanarya_turu_bitti` (tur sonunda; süre ve durum sayıları). Cron'da `waitUntil` ömrünün kesilip
// kesilmediği çevrimdışı doğrulanamadı: günlükte "başladı" var ama "bitti" yoksa tur yarıda kesilmiştir (en kötü durumda kanarya yarım kalır; sonuçlar bekçide saklandığından biten kaynaklar kaybolmaz).
// İlk canlı cron'dan sonra bu iki satıra ve kaynak başına `kanarya_*` satırlarına bakın (yayın sonrası kontrol listesi). Satırlar yalnız zaman, süre ve sayı taşır: sorgu/gövde/kaynak adı yok.
// Takip, kaynakların manifest durumu `aktif` değilse hiçbir istek yapmadan döner (`resmi_gazete` 2026-12-23'te açıldı; `olculecek` yapılırsa takip yine istek atmaz).
//
// `index.ts` bu işleyiciyi Worker'ın varsayılan dışa aktarımına (OAuth sağlayıcısının `fetch`'i yanına) bağlar.

import { arsivBaglami, type ArsivBaglami } from "./arsiv/baglam";
import { geceYenidenKuyrukla, vektorKuyrugunuDoldur } from "./arsiv/kuyruk";
import { gunlukTakip } from "./arsiv/takip";
import { openaireDiliminiTazele } from "./doktrin/openaire-topla";
import { doktrinDeposunuTazele, type DoktrinOrtami } from "./doktrin/topla";
import type { Env } from "./env";
import { kanaryaCalistir, type KanaryaDikisi } from "./kanarya";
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

/** `arsiv` yalnız testler içindir (sahte gömme/Vectorize bağlamı); üretimde `geceYenidenKuyrukla` kendi bağlamını kurar. */
export type ZamanlanmisDikisi = KanaryaDikisi & { arsiv?: ArsivBaglami };

/** Sabit tanı satırı (`console.log`); günlük yazılamasa bile istisna fırlatmaz. */
function tanilamaSatiri(satir: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify(satir));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

/**
 * Kanarya turu: `kanaryaCalistir` (istisna fırlatmaz) + başlangıç/bitiş tanı satırları. Dönen değer `kanaryaCalistir`'ınkiyle aynıdır.
 */
async function kanaryaTuru(env: Env, dikis: ZamanlanmisDikisi): Promise<Record<string, KanaryaSonucu>> {
  const saat = dikis.saat ?? GERCEK_SAAT;
  const baslangic = saat.simdi();
  tanilamaSatiri({ zaman: istanbulZamani(baslangic), olay: "kanarya_turu_basladi" });
  const sonuclar = await kanaryaCalistir(env, dikis);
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
  return sonuclar;
}

/** Sabit hata satırı; günlük yazılamasa bile istisna fırlatmaz. */
function hataSatiri(olay: string): void {
  try {
    console.error(JSON.stringify({ olay }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

/**
 * Gece adımı: istisna fırlatmaz. Adımlar birbirinden bağımsızdır (her biri kendi `try`'ında): biri düşse de sonrakiler çalışır. Takip (`gunlukTakip`) ve nöbet (`kaynakNobeti`) kendi içinde de istisna
 * fırlatmaz; buradaki `catch` yalnız o sözün ötesindeki beklenmedik bir düşüşe (örn. bağlam kurulumu) karşıdır.
 */
async function geceAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  try {
    await geceYenidenKuyrukla(env, dikis.arsiv);
  } catch {
    hataSatiri("gece_yeniden_kuyruk_hatasi");
  }
  try {
    await gunlukTakip(env, dikis.arsiv, undefined, {
      ...(dikis.manifestler === undefined ? {} : { manifestler: dikis.manifestler }),
      ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }),
    });
  } catch {
    hataSatiri("gunluk_takip_hatasi");
  }
  try {
    await kaynakNobeti(env, {
      ...(dikis.manifestler === undefined ? {} : { manifestler: dikis.manifestler }),
      ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }),
      ...(dikis.saat === undefined ? {} : { saat: dikis.saat }),
    });
  } catch {
    hataSatiri("kaynak_nobeti_hatasi");
  }
  for (const mahkeme of ["yargitay", "danistay"] as const) {
    try {
      await sonTarihiTazele(dikis.arsiv ?? arsivBaglami(env), mahkeme);
    } catch {
      hataSatiri("sinir_gunu_hatasi");
    }
  }
}

/** Doldurma adımı: istisna fırlatmaz; düşen tur on dakika sonra yeniden denenir. */
async function doldurmaAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  try {
    await vektorKuyrugunuDoldur(env, dikis.arsiv);
  } catch {
    hataSatiri("vektor_doldurma_hatasi");
  }
}

/**
 * Doktrin adımı: istisna fırlatmaz; düşen gece ertesi gece yeniden denenir (bu ayın deposu yazılmamıştır). Sonucu `topla.ts` günlüğe yazar.
 * OpenAIRE ancak bu ayın deposu zaten varsa çalışır: aylık toplama gecesinin süresinden almaz, düşmesi depoyu etkilemez.
 */
async function doktrinAdimi(env: Env, dikis: ZamanlanmisDikisi): Promise<void> {
  const saat = dikis.saat ?? GERCEK_SAAT;
  // `fetch` nesne üyesi olarak çağrılırsa Workers "Illegal invocation" verir: sarılır.
  const ortam: DoktrinOrtami = { env, getir: (girdi, secenek) => fetch(girdi, secenek), saat, bekle: (ms) => saat.bekle(ms) };
  try {
    if ((await doktrinDeposunuTazele(ortam)) !== "guncel") return;
  } catch {
    hataSatiri("doktrin_toplama_hatasi");
    return;
  }
  try {
    await openaireDiliminiTazele(ortam);
  } catch {
    hataSatiri("openaire_toplama_hatasi");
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
