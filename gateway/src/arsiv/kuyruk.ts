// Read-through kuyruğu ve gece yeniden kuyruklama (Görev 10; spec §5.5a).
//
// AKIŞ. Canlıdan okunan bir belge (karar, mevzuat) kapıda ham baytlarıyla R2 `HAM`a yazılır (`ham-depo.ts`). `hamYazVeKuyrukla` ham yazma BAŞARILIYSA ek olarak `ARSIV_KUYRUK`a
// bir ileti gönderir; `arsivKuyruguIsle` (Worker'ın `queue` işleyicisi) iletiyi arka planda hızlı katmana alır: R2'den oku → metni çıkar → `belgeYaz` (maskeleme, parçalama, D1, FTS) →
// `vektorle` (gömme + Vectorize). Araç yanıtı bunları BEKLEMEZ.
//
// İLETİ (`ArsivMesaji`, tipler.ts). Okuma iletisi `{kaynak, kimlik, ham_sha256, kunye, tamlik}`: belge METNİ ve ham bayt iletide GİTMEZ; R2 anahtarı `ham/<kaynak>/<kimlik>/<ham_sha256>`dir
// (`hamAnahtari`). Künye (kamuya açık üst veri) iletiyle gider: tüketici onu KV önbelleğinden aramaz (KV TTL'li ve eşzamanlı yazımda olmayabilir; bulunamayan künye iletiyi işlenemez kılardı).
// Üretici künyeyi bilmiyorsa iletiyi GÖNDERMEZ (ham yine de yazılır). Mülga mevzuat (`MULGA*` türleri; `tr://mulga/<no>`) da gönderilmez (F5): arşivin madde araması kaldırılmış metni yürürlükteki
// mevzuatla birlikte, uyarısız sunardı. `tamlik: "kismi"` kaynağın tamamı olmayan okumadır (`mevzuat_getir` tek madde isteği): arşivde asla tam diye dönmez.
// Vektör iletisi `{islem: "vektorle", kimlik}` gece yeniden kuyruklamaya aittir: belge D1'de zaten vardır, yalnız vektör hattı çalışır.
//
// METİN. R2'de yalnız ham bayt ve içerik türü (`mime`) vardır; metin KAYNAĞA GÖRE, o kaynağın adaptörünün KENDİ işleviyle yeniden çıkarılır (`ham-metin.ts` kaydı: bedesten, aym, mevzuat_gov,
// resmi_gazete). Adaptörün döndürdüğü `metin` iletiye girmediğinden tüketici ona hiç bakmaz; canlı metinle tüketici metninin eşitliği parite testleriyle korunur. Çıkarıcısı olmayan kaynak
// (kapalı `yargitay`, KVKK Kurul: `ham_saklama: false`, bilinmeyen ad) için metin UYDURULMAZ: sabit bir olay satırı (`arsiv_kuyruk_kaynak_desteklenmiyor`, kimlik + kaynak adı) yazılır, ileti ack edilir
// ve D1'e hiçbir şey yazılmaz (yeniden denemek faydasız).
//
// ZAMAN. `alinma_zamani` = iletinin kuyruğa girdiği an (`Message.timestamp`): kaynaktan getirmenin hemen ardındandır ve yeniden denemelerde DEĞİŞMEZ (işlem zamanı olsaydı sırasız gelen
// eski bir okuma yeni kaydı ezebilirdi). `kaynak_kolu` her zaman `canli`dir.
//
// ESKİ METİN. Yönetmelik ve tebliğde (`guncelTutulmuyorMu`) gelen metin arşivdekinden eskiyse yazılmaz (kural: `eski-metin.ts`, gece takibiyle ortak): ileti ack edilir, `arsiv_kuyruk_eski_metin` olayı (yalnız kimlik)
// iz bırakır. Alınma zamanı ilerlemez: okunan eski metindir, arşivdeki yeni metin doğrulanmış olmaz. Öbür türlerde ve kaydı olmayan belgede arşivdeki metin okunmaz.
//
// HATA VE DLQ. Her başarısızlıkta (istisna, R2'de ham yok, desteklenmeyen tür, geçersiz ileti, vektör hatası) ileti `retry` edilir (artan gecikmeyle); kuyruk `max_retries: 3`
// (= 1 ilk + 3 yeniden = 4 teslimat) sonunda ölü mektup kuyruğuna (DLQ) alır (wrangler.jsonc). Kalıcı hata sessizce yutulmaz: DLQ'da görünür. Son teslimatta (`attempts > KUYRUK_MAX_RETRIES`) yeniden
// deneme DLQ'ya gidiş demektir: o ileti için ayrıca sabit `arsiv_kuyruk_olu_mektup` olayı (kimlik, deneme) yazılır; tüm günlük satırları `deneme` taşır. (DLQ'daki ileti sayısını `kaynak_saglik`in arşiv bölümü DLQ'nun üretici bağlamasının `metrics()` değerinden okur: Görev 13, `arsiv/saglik.ts`. DLQ iletileri kuyruğun saklama süresi dolunca düşer: kalıcı iz `is_durumu` satırıdır, `olu-ileti-izi.ts`; günlük olayı kimsenin okumadığı yerde kalabilir.) `ack` belgenin işlendiği durumlarda verilir: yeni/güncellendi/atlandı
// (tekrar teslimat dahil) ve vektör KOTASI dolduğunda (belge `yalniz_fts` oldu: yeniden denemek faydasız). D1 YAZMA kotası (`d1_yazma_kotasi`) ve `sicak_tavan` da `ack + günlük`tür (son inceleme R1 M-5): bayrak kalıcı,
// sayaç dönem sonuna dek dolu; `retry` üç kısa gecikmeyle (30 sn, 2 dk, 8 dk) hiçbir şey kazandırmaz, iletiyi DLQ'ya (tüketicisi yok) gömerdi. Belge yazılmadı: `arsiv_kuyruk_kota` olayı (kimlik + neden + deneme)
// iz bırakır; ham kopya R2'de yerinde kalır ve belge sonraki canlı okumada yeniden kuyruğa girer. Belge D1'e yazılıp vektörü başarısız olursa belge `vektor_bekliyor` kalır: FTS'te bulunur,
// gece Cron'u (`geceYenidenKuyrukla`) onu yeniden kuyruğa atar.
//
// GECE. `geceYenidenKuyrukla`: `vektor_bekliyor` belgelerin, `is_durumu.gece_vektor_imleci` (rowid) imlecinden SONRAKİ en eski `BEKLEYEN_AZAMI` (1000) tanesini vektör iletisi olarak kuyruğa atar; gece başına
// üst sınır budur (gömme maliyeti; vektör kotası ve AI Gateway aylık sınırı ayrıca korur). İmleç, kalıcı başarısız belgelerin her gece aynı 1000'i tutup arkadaki sağlam belgeleri aç bırakmasını önler (ayrıntı:
// `geceYenidenKuyrukla`). Vektörleme idempotenttir (`tamam` belge yeniden işlenmez); aynı belge iki kez kuyruğa girse zarar yoktur.
// Gece işi yalnız kuyruk BOŞKEN atar: dolu ya da ölçülemeyen kuyrukta duran belge ikinci kez girmesin (`gece_yeniden_kuyruk_atlandi`).
// DURAN TÜKETİCİ: en eski ileti bir günden uzun bekliyorsa (`KUYRUK_DURDU_MS`) iki iş de `kuyruk_ilerlemiyor` döner. Dolu kuyruk başarı sayılsaydı tüketici tümüyle dursa da sağlık ekranı susardı: ileti denenmediğinden ölü iletilere de düşmez.
// Vektör bekleyen belge yokken doldurma ölçmez; o zaman duruşu gece işi söyler.
// ÖNCE KANUN METİNLERİ: gecenin payı önce bekleyen `mevzuat` belgelerine, kalanı imleçli taramaya gider. Yeniden yüklenen kanunlar rowid sırasında on binlerce kararın arkasında kalır, haftalarca anlamca aranamazdı.
// BELGE BAŞINA SAYAÇ (Görev 12a ek 7; Görev 10 N-4). İmleç yalnız sayfa tıkanmasını çözer; her tam tarama turunda kalıcı başarısız belge (parçası yok, bozuk künye…) yine yeniden kuyruğa girer ve gömme
// maliyeti her tur tekrarlanırdı. `is_durumu.gece_vektor_hatalari` = `{sayac: {kimlik: n}, atlanan: [kimlik…]}`: bir belge her kuyruğa atılışında sayaç artar; `GECE_DENEME_ESIGI` (3) kez
// atılıp hâlâ `vektor_bekliyor` ise bir sonraki gece kuyruğa ALINMAZ: `atlanan` listesine (kalıcı kayıt, sınırlı) geçer ve `gece_vektor_belge_atlandi` uyarısı (kimlik + deneme; metin yok) yazılır.
// GÖMME KOTASI (son inceleme R1 M-1): `gomme_parca_aylik` sayacı DOLUYKEN gece taraması hiçbir belgeyi kuyruğa atmaz ve belge sayaçlarını artırmaz (`gece_yeniden_kuyruk_atlandi`): tüketici belgeyi `gomme_kotasi` ile
// geri çevirirdi, her gece bir deneme hakkı boşa yanar ve belge `GECE_DENEME_ESIGI` sonunda yeni dönemde de kalıcı olarak atlanırdı. SINIR: sayaç dolmamış ama kalan miktar bir belgenin parça sayısından azsa o belge
// tüketicide reddedilir ve o gecenin deneme hakkı yanar (kalan miktar tek belgeye yetmeyen dönem sonu; `kaynak_saglik` `kota_yuzde_80:gomme_parca_aylik` bunu önceden bildirir; yanan hak `geceHatalariniSifirla` ile geri verilir).
// Belge artık `vektor_bekliyor` değilse (vektörlendi, kota nedeniyle `yalniz_fts` oldu, silindi) kayıttan düşer. Sayaç yalnız tüm `sendBatch`ler başarılı olduktan sonra yazılır (imleç gibi): gönderim
// düşerse o gece deneme sayılmaz. Bozuk/okunamayan kayıt yok sayılır (sıfırdan başlanır; atlama yalnız geçerli kayıtla olur).
// ATLANANLAR KALICIDIR (Görev 12a düzeltme 1, M7): eşiği aşan belge, kendiliğinden `vektor_bekliyor` olmaktan çıkana kadar (vektörlendi, `yalniz_fts`, silindi) bir daha gece kuyruğuna ALINMAZ; zamanla yeniden denenmez.
// Sebep giderildiyse (örn. vektör kotası yenilendi, bozuk künye düzeltildi) elle sıfırlanır: `geceHatalariniSifirla` ya da `DELETE FROM is_durumu WHERE ad = 'gece_vektor_hatalari'` (docs/kurulum.md §D.6).
// Sıfırlama atlananları siler ve sayaçları sıfırlar: belgeler 3 gece daha denenir. Atlanan sayısı her gece günlüğünde (`gece_yeniden_kuyruk.atlanan_toplam`) görünür.
//
// GÜN İÇİ DOLDURMA (`vektorKuyrugunuDoldur`, on dakikada bir). Bekleyen belge varken kuyruğu `BEKLEYEN_AZAMI` iletiye tamamlar, bekleyen kalmayınca kendiliğinden durur: büyük bir yükleme gecede 1000 belgeyle haftalara yayılmaz.
// `gece_vektor_hatalari.sayac` aynı zamanda «kuyruğa atıldı, vektörü henüz yok» listesidir. Doldurma yalnız bu listede OLMAYAN belgeyi atar, yani bir belgeyi bir kez atar; vektörü üretilemeyeni yeniden deneyen yalnız gece
// işidir. Bu yüzden `GECE_DENEME_ESIGI` yine gece sayar. Kuyrukta olmayan ama hâlâ bekleyen belgeler `DOLDURMA_BASARISIZ_AZAMI`ya ulaşınca (Workers AI kesintisi gibi) doldurma gece işine dek durur: sayaç taşmaz, DLQ dolmaz.
// İki tur kilitle değil, cron dakikalarıyla ayrılır. Yine de üst üste binerse ya da kayıt yazılamazsa yinelenen ileti çift gömme doğurmaz: `vektorle` `tamam` belgeyi gömmeden döner.
//
// GÜNLÜK. Yalnız kimlik (belge/kaynak kimlikleri), sayılar ve sabit olay/neden adları yazılır. Belge metni, künye alanları, ham bayt, hata iletisi ve sorgu ASLA yazılmaz. İleti gövdesinden gelen kaynak adı
// ve kimlik güvensiz dizgi taşıyabileceğinden yalnız beklenen biçimdeyse (`KAYNAK_ADI_KALIBI`, `KIMLIK_KALIBI`: kısa, ASCII) yazılır, değilse `null`.

import type { Env } from "../env";
import { guncelTutulmuyorMu } from "../guncel-metin";
import { hamAnahtari, hamYaz, type HamOrtami } from "../ham-depo";
import { AdaptorHatasi } from "../kaynak/hata";
import { HAM_B64_AZAMI_BAYT, Sonuc, istanbulZamani, type Belge } from "../tipler";
import { mulgaTuruMu } from "../tr-uri";
import { arsivBaglami, type ArsivBaglami } from "./baglam";
import { arsivdekiKalir, arsivKaydi } from "./eski-metin";
import { hamMetinCikaricisiVarMi, hamdanMetin } from "./ham-metin";
import { hataAdi } from "./is-izi";
import { kanunKimligiYazilabilir } from "./kanun-seri";
import { oluIletileriYaz, type OluIleti, type OluSebep } from "./olu-ileti-izi";
import { belgeKimligi, belgeYaz, gunluk, sicakBelgeGetir } from "./sicak-depo";
import type { ArsivMesaji, ArsivOkumaMesaji, Tamlik } from "./tipler";
import { kotaDurumu } from "./kota";
import { BEKLEYEN_AZAMI, vektorle, type VektorAsamasi, type VektorSonucu } from "./vektor";

// --- üretici -------------------------------------------------------------------------------------------------

/** Kuyruğa gönderme niyeti: belgenin künyesi (bilinmiyorsa `null`: ileti gitmez) ve kaynağa göre tamlığı. */
export type ArsivNiyeti = { kunye: Sonuc | null; tamlik: Tamlik };

/**
 * `ARSIV_KUYRUK` isteğe bağlıdır: bağlama yoksa (örn. eski testlerin sahte ortamı) yalnız ham yazılır. `ARSIV_SICAK` (kapıda daima vardır) verilirse ham yazım `r2_bayt` sayacına girer
 * (`ham-depo.ts`; son inceleme R1 M-3): kapı Worker'ı `Env`in tamamını geçirir.
 */
export type KuyrukluHamOrtami = HamOrtami & { ARSIV_KUYRUK?: Queue<ArsivMesaji> };

/** Arşive alınabilen künyeler: `belgeYaz`ın yazdığı türler, mülga mevzuat hariç (dosya başı "İLETİ"). Üretici de tüketici de bunu sorar. */
const arsivlenebilirKunye = (k: Sonuc): boolean => k.tip === "karar" || k.tip === "rg" || (k.tip === "mevzuat" && !mulgaTuruMu(k.tur));

/** Sabit tek satır: ileti, künye ve hata ayrıntısı yazılmaz. */
function sabitHataGunlugu(olay: string): void {
  try {
    console.error(JSON.stringify({ olay }));
  } catch {
    // yoksay
  }
}

/**
 * `hamYaz` ile ham belgeyi R2'ye yazar; yazma BAŞARILIYSA (anahtar döndüyse) ve `arsiv` verilmişse arşiv kuyruğuna bir okuma iletisi de gönderir. Anahtarı (ya da `hamYaz` `null` döndüyse `null`) döner.
 *   - `hamYaz` `null` dönerse (veri sorunu: ham yok, özet uyuşmuyor, geçersiz anahtar parçası; ya da `r2_bayt` kotası dolu: ham yazılmadı) ileti GİTMEZ. `hamYaz`ın altyapı hataları (R2) yayılır: ileti gitmez.
 *   - `arsiv === null`: yalnız ham yazılır (örn. gerekçe: aynı künyeyle arşive alınsaydı kanunun metnini ezerdi).
 *   - `ARSIV_KUYRUK` bağlaması yoksa, künye bilinmiyorsa ya da künye türü arşivlenemiyorsa (mülga mevzuat dahil) ham yazılır ama ileti gitmez (künyesiz belge D1'e yazılamaz).
 *   - Kuyruğa gönderme hatası yayılmaz (ham yazıldı; arşivleme en iyi çabadır): sabit satır `{olay:"arsiv_kuyruk_hatasi"}` yazılır.
 */
export async function hamYazVeKuyrukla(env: KuyrukluHamOrtami, kaynak: string, kimlik: string, belge: Belge, arsiv: ArsivNiyeti | null): Promise<string | null> {
  const anahtar = (await hamYaz(env, kaynak, kimlik, belge))?.anahtar ?? null;
  if (anahtar === null || arsiv === null || env.ARSIV_KUYRUK === undefined) return anahtar;
  const kunye = arsiv.kunye;
  if (kunye === null || !arsivlenebilirKunye(kunye)) {
    console.log(JSON.stringify({ olay: "arsiv_kuyruk_atlandi", sebep: kunye === null ? "kunye_yok" : "kunye_turu", kaynak }));
    return anahtar;
  }
  try {
    await env.ARSIV_KUYRUK.send({ kaynak, kimlik, ham_sha256: belge.ham_sha256, kunye, tamlik: arsiv.tamlik });
  } catch {
    sabitHataGunlugu("arsiv_kuyruk_hatasi");
  }
  return anahtar;
}

// --- tüketici ------------------------------------------------------------------------------------------------

/** Deterministik, ileti içeriğinden bağımsız hata nedeni (günlüğe yazılır; hata iletisi yazılmaz). */
class KuyrukHatasi extends Error {
  constructor(readonly sebep: OluSebep) {
    super(sebep);
    this.name = "KuyrukHatasi";
  }
}

/** `wrangler.jsonc` tüketicisinin `max_retries`ı (sınanır: `dagitim-yapilandirma.test.ts`). `Message.attempts` 1 tabanlıdır: `attempts > KUYRUK_MAX_RETRIES` son teslimattır (retry = DLQ). */
export const KUYRUK_MAX_RETRIES = 3;
const SHA256_KALIBI = /^[0-9a-f]{64}$/;
/** Kaynak adı günlüğe yalnız bu biçimdeyse yazılır (ileti gövdesi güvenilmez dizgi taşıyabilir). */
const KAYNAK_ADI_KALIBI = /^[a-z0-9_]{1,40}$/;
/**
 * Belge/ileti kimliği günlüğe yalnız bu biçimdeyse yazılır (kaynak adıyla AYNI gerekçe: kimlik de ileti gövdesinden gelir). Gerçek kimlikler ASCII'dir (`bedesten:123`, `aym:norm:2020-15`, `rg:20261220M1-3`,
 * `mevzuat_gov:kanun.5.6698`, `tr://kanun/6698/m5-a/f1`); en çok 200 karakter.
 */
const KIMLIK_KALIBI = /^[A-Za-z0-9_:/.\-]{1,200}$/;

/** Günlüğe yazılabilir kimlik: biçim/uzunluk süzgecinden geçmeyen (ya da çözülemeyen) kimlik için `null`. */
function gunlukKimligi(kimlik: string | null): string | null {
  return kimlik !== null && KIMLIK_KALIBI.test(kimlik) ? kimlik : null;
}
const BIRINCI_GECIKME_SN = 30;
const GECIKME_CARPANI = 4;
const GECIKME_AZAMI_SN = 3600;

/** Yeniden deneme gecikmesi (sn): 30, 120, 480, … en çok 3600. `attempts` 1 tabanlıdır (ilk teslimat). */
function gecikmeSn(attempts: unknown): number {
  const n = denemeSayisi(attempts);
  return Math.min(BIRINCI_GECIKME_SN * GECIKME_CARPANI ** Math.min(n - 1, 8), GECIKME_AZAMI_SN);
}

type CozulmusIleti = { tur: "vektor"; kimlik: string } | { tur: "okuma"; govde: ArsivOkumaMesaji };

/** İleti gövdesini doğrular; geçersizse `null`. Künye zorunludur ve arşivlenebilir türde olmalıdır. */
function iletiyiCoz(govde: unknown): CozulmusIleti | null {
  if (govde === null || typeof govde !== "object" || Array.isArray(govde)) return null;
  const g = govde as Record<string, unknown>;
  if (g.islem === "vektorle") return typeof g.kimlik === "string" && g.kimlik !== "" ? { tur: "vektor", kimlik: g.kimlik } : null;
  if (g.islem !== undefined) return null;
  const { kaynak, kimlik, ham_sha256: sha, tamlik } = g;
  if (typeof kaynak !== "string" || kaynak === "" || typeof kimlik !== "string" || kimlik === "" || typeof sha !== "string" || !SHA256_KALIBI.test(sha)) return null;
  if (tamlik !== undefined && tamlik !== "tam" && tamlik !== "kismi") return null;
  const kunye = Sonuc.safeParse(g.kunye);
  if (!kunye.success || !arsivlenebilirKunye(kunye.data)) return null;
  return { tur: "okuma", govde: { kaynak, kimlik, ham_sha256: sha, kunye: kunye.data, ...(tamlik === undefined ? {} : { tamlik }) } };
}

type IletiSonucu = "tamam" | "yeniden";
/** İletinin geldiği adım, orada düşerse nedeni olacak adla. */
type Adim = { ad: OluSebep };

/** `Message.attempts` (1 tabanlı); geçersizse 1. */
function denemeSayisi(attempts: unknown): number {
  return typeof attempts === "number" && Number.isSafeInteger(attempts) && attempts >= 1 ? attempts : 1;
}

/** Günlüğe yazılabilir ileti kimliği (süzgeçten geçmiş belge/kaynak kimliği); çözülemeyen ya da güvensiz kimlikli ileti için `null`. */
function kimlikOku(c: CozulmusIleti | null): string | null {
  return gunlukKimligi(c === null ? null : c.tur === "vektor" ? c.kimlik : c.govde.kimlik);
}

async function vektorBekliyorMu(ab: ArsivBaglami, kimlik: string): Promise<boolean> {
  const satir = await ab.env.ARSIV_SICAK.prepare("SELECT indeks_durumu FROM belge WHERE kimlik = ?1").bind(kimlik).first<{ indeks_durumu: string }>();
  return satir?.indeks_durumu === "vektor_bekliyor";
}

/** Günlüğe yazılabilir tertip: 1–2 haneli rakam; başka her dizgi (güvensiz ileti gövdesi) `null`. */
const gunlukTertibi = (tertip: string | null): string | null => (tertip !== null && /^[0-9]{1,2}$/.test(tertip) ? tertip : null);

/** Yönetmelik ya da tebliğin arşivdeki metni gelene karşı yerinde kalmalıysa kaydın kimliği, değilse `null`. */
async function yenisiArsivde(ab: ArsivBaglami, kunye: Sonuc, kaynak: string, metin: string): Promise<string | null> {
  if (kunye.tip !== "mevzuat" || !guncelTutulmuyorMu(kunye)) return null;
  const kimlik = belgeKimligi(kunye);
  const kayit = await arsivKaydi(ab, kimlik);
  const arsivdeki = kayit === null ? null : await sicakBelgeGetir(ab, kimlik);
  if (kayit === null || arsivdeki === null) return null;
  return arsivdekiKalir({ kaynak, metin }, { kaynak: kayit.kaynak, metin: arsivdeki.metin }, istanbulZamani(ab.saat()).slice(0, 10)) ? kimlik : null;
}

async function okumaIsle(ab: ArsivBaglami, g: ArsivOkumaMesaji, zaman: Date, deneme: number, adim: Adim): Promise<IletiSonucu> {
  // KANUN SERİSİ (Görev 12b ek 1, `kanun-seri.ts`): tertibi bilinmeyen kanun YAZILMAZ (`tr://kanun/<no>` başka bir kanunun kaydını ezebilirdi); 1960 öncesi kanunu `belgeYaz` kaynak kimliğiyle yazar.
  // R2 bile okunmaz; ileti ack edilir (yeniden denemek faydasız). Ham kopya (`ham/<kaynak>/<kimlik>/<sha>`) yerinde kalır; belge kaynak kimliğiyle `mevzuat_getir` tarafından yine okunabilir.
  if (!kanunKimligiYazilabilir(g.kunye)) {
    gunluk(ab, "arsiv_kuyruk_kanun_serisi_belirsiz", {
      kimlik: gunlukKimligi(g.kimlik),
      tertip: g.kunye.tip === "mevzuat" ? gunlukTertibi(g.kunye.tertip) : null,
      deneme,
    });
    return "tamam";
  }
  // Çıkarıcısı olmayan kaynakta metin UYDURULMAZ (kapalı `yargitay`, `ham_saklama: false` olan KVKK, bilinmeyen ad): R2 bile okunmaz; olay yazılır, ileti ack edilir (yeniden denemek faydasız).
  if (!hamMetinCikaricisiVarMi(g.kaynak)) {
    gunluk(ab, "arsiv_kuyruk_kaynak_desteklenmiyor", { kimlik: gunlukKimligi(g.kimlik), kaynak: KAYNAK_ADI_KALIBI.test(g.kaynak) ? g.kaynak : null, deneme });
    return "tamam";
  }
  const anahtar = hamAnahtari(g.kaynak, g.kimlik, g.ham_sha256);
  if (anahtar === null) throw new KuyrukHatasi("ham_anahtari_gecersiz");
  adim.ad = "ham_okunamadi";
  const nesne = await ab.env.HAM.get(anahtar);
  if (nesne === null) throw new KuyrukHatasi("ham_yok");
  // `hamYaz` yalnız ≤ 2 MiB ham yazar; daha büyük nesne bu anahtarda olamaz (bellek korumasıdır).
  if (nesne.size > HAM_B64_AZAMI_BAYT) throw new KuyrukHatasi("ham_cok_buyuk");
  const bayt = new Uint8Array(await nesne.arrayBuffer());
  const mime = nesne.httpMetadata?.contentType ?? "";
  adim.ad = "metin_cikarilamadi";
  const uyarilar: string[] = []; // gövdesi resim olan PDF: ileti «tam» dese de `belgeYaz` belgeyi `kismi` yazar
  const metin = await hamdanMetin(g.kaynak, bayt, mime, uyarilar);
  if (metin === null) throw new KuyrukHatasi("ham_metin_cikaricisi_yok"); // kayıt yukarıda denetlendi; ulaşılmaz

  const belge: Belge = { kunye: g.kunye, mime, metin, ham_sha256: g.ham_sha256, ham_b64: null, uyarilar };
  adim.ad = "arsive_yazilamadi";
  const kalan = await yenisiArsivde(ab, g.kunye, g.kaynak, metin);
  if (kalan !== null) {
    gunluk(ab, "arsiv_kuyruk_eski_metin", { kimlik: gunlukKimligi(kalan) });
    return "tamam";
  }
  const sonuc = await belgeYaz(ab, {
    belge,
    kaynak: g.kaynak,
    kaynak_kolu: "canli",
    tamlik: g.tamlik ?? "tam",
    alinma_zamani: zaman.toISOString(),
    vektorle: true,
  });
  if (sonuc.durum === "kota") {
    gunluk(ab, "arsiv_kuyruk_kota", { kimlik: gunlukKimligi(sonuc.kimlik), uyari: sonuc.uyari ?? null, deneme });
    return "tamam"; // `ack + günlük` (R1 M-5): kalıcı kota durumunda yeniden denemek faydasız, DLQ'ya düşmez
  }
  let vektor: VektorSonucu | null = null;
  // Bu çağrının yazdığı belge (`yeni`/`guncellendi`) `vektor_bekliyor`dur. `atlandi` (tekrar teslimat, daha yeni kayıt, tam kayıt) belgeye dokunmaz; ama ilk teslimatta belge yazılıp vektör hattı düşmüşse
  // yeniden deneme `atlandi` görür: belge hâlâ `vektor_bekliyor` ise vektör hattı burada tamamlanır (`tamam`/`yalniz_fts` belge yeniden gömülmez).
  if (sonuc.durum !== "atlandi" || (await vektorBekliyorMu(ab, sonuc.kimlik))) vektor = await vektorAdimi(ab, sonuc.kimlik, adim);
  gunluk(ab, "arsiv_kuyruk_isledi", { kimlik: gunlukKimligi(sonuc.kimlik), durum: sonuc.durum, parca: sonuc.parca, vektor, uyari: sonuc.uyari ?? null, deneme });
  return vektor === "hata" ? "yeniden" : "tamam"; // vektör `kota`: belge `yalniz_fts` oldu (FTS'te bulunur); `gomme_kotasi`: belge `vektor_bekliyor` kaldı (gece Cron'u yeni dönemde dener): ikisinde de yeniden denemek faydasız
}

async function vektorAdimi(ab: ArsivBaglami, kimlik: string, adim: Adim): Promise<VektorSonucu> {
  const izle = { asama: "hazirlik" as VektorAsamasi };
  const vektor = await vektorle(ab, kimlik, izle);
  adim.ad = `vektor_hatasi:${izle.asama}`;
  return vektor;
}

async function vektorIsle(ab: ArsivBaglami, kimlik: string, deneme: number, adim: Adim): Promise<IletiSonucu> {
  const vektor = await vektorAdimi(ab, kimlik, adim);
  gunluk(ab, "arsiv_kuyruk_vektor", { kimlik: gunlukKimligi(kimlik), vektor, deneme });
  return vektor === "hata" ? "yeniden" : "tamam"; // `kota` / `gomme_kotasi`: yeniden denemek faydasız (bkz. `okumaIsle`)
}

/**
 * Worker'ın `queue` işleyicisi. İletiler SIRAYLA işlenir (bellek ve alt istek sınırı: bir PDF'in metni aynı anda tek belgede bulunur); her ileti kendi hatasında yalnız kendini `retry` eder
 * (toplu bir iletinin hatası diğerlerini etkilemez). Hiçbir durumda istisna fırlatmaz.
 */
export async function arsivKuyruguIsle(batch: MessageBatch<ArsivMesaji>, env: Env, ab: ArsivBaglami = arsivBaglami(env)): Promise<void> {
  const oluler: OluIleti[] = [];
  for (const ileti of batch.messages) {
    let sonuc: IletiSonucu = "yeniden";
    const adim: Adim = { ad: "ileti_gecersiz" };
    const cozulen = iletiyiCoz(ileti.body);
    const deneme = denemeSayisi(ileti.attempts);
    try {
      if (cozulen === null) {
        gunluk(ab, "arsiv_kuyruk_ileti_gecersiz", { deneme });
      } else if (cozulen.tur === "vektor") {
        sonuc = await vektorIsle(ab, cozulen.kimlik, deneme, adim);
      } else {
        sonuc = await okumaIsle(ab, cozulen.govde, ileti.timestamp, deneme, adim);
      }
    } catch (e) {
      // Yalnız sabit ad/sebep: hata iletisi (belge metni taşıyabilir) yazılmaz. `AdaptorHatasi.sebep` sabit sebep sözlüğündendir (ayrıntı metni yazılmaz).
      if (e instanceof KuyrukHatasi) adim.ad = e.sebep;
      else if (e instanceof AdaptorHatasi) adim.ad = `adaptor:${e.sebep}`;
      gunluk(ab, "arsiv_kuyruk_hata", { kimlik: kimlikOku(cozulen), sebep: adim.ad, hata: hataAdi(e), deneme });
    }
    if (sonuc === "tamam") {
      ileti.ack();
    } else {
      // Son teslimatta (`deneme > KUYRUK_MAX_RETRIES`) retry = kuyruk iletiyi DLQ'ya alır: günlükte ve D1'de ayırt edilsin (metin yok).
      if (deneme > KUYRUK_MAX_RETRIES) {
        const kimlik = kimlikOku(cozulen);
        gunluk(ab, "arsiv_kuyruk_olu_mektup", { kimlik, deneme });
        oluler.push({ kimlik, tur: cozulen?.tur ?? null, sebep: adim.ad });
      }
      ileti.retry({ delaySeconds: gecikmeSn(ileti.attempts) });
    }
  }
  await oluIletileriYaz(ab.env.ARSIV_SICAK, oluler, ab.saat());
}

// --- gece yeniden kuyruklama -----------------------------------------------------------------------------------

/** `Queue.sendBatch` bir çağrıda en çok 100 ileti alır. */
const TOPLU_AZAMI = 100;

/** `is_durumu.ad`: gece taramasının `rowid` imleci (`deger_json` = `{"rowid": <son kuyruğa atılan belgenin rowid'i | 0>}`). */
export const GECE_IMLECI_ADI = "gece_vektor_imleci";

/**
 * Gecenin payında ilk sıra: vektörü bekleyen mevzuat. İmleci yoktur; `?1` (JSON dizi, `atlanan`) sorguda elenir ki sürekli başarısız belgeler `?2` satırlık sayfayı doldurup ardındaki sağlam kanunu bekletmesin.
 * Kısmi dizinde bekleyenlerin hepsini okur (tür dizinde yoktur): 21.920 bekleyende (920'si mevzuat) 22.840 satır (yerel D1'de ölçüldü).
 */
export const GECE_MEVZUAT_SQL =
  "SELECT kimlik FROM belge WHERE indeks_durumu = 'vektor_bekliyor' AND tur = 'mevzuat' AND kimlik NOT IN (SELECT value FROM json_each(?1)) ORDER BY rowid LIMIT ?2";

/**
 * Gece taraması: vektörü bekleyen ve mevzuat olmayan (onlar `GECE_MEVZUAT_SQL`de) belgelerin imleçten SONRAKİ en eskileri. `rowid > ?1` koşulu kısmi dizinin (`belge_vektor_bekliyor`, 0004) son anahtar sütunu olan rowid üzerinden aranır
 * (dizin araması: imlecin gerisi okunmaz). `?2` = gecenin kalan payı.
 */
export const GECE_TARAMA_SQL = "SELECT rowid AS r, kimlik FROM belge WHERE indeks_durumu = 'vektor_bekliyor' AND tur <> 'mevzuat' AND rowid > ?1 ORDER BY rowid LIMIT ?2";

/** Kayıtlı imleç; satır yok ya da bozuksa 0 (baştan). */
async function imlecOku(ab: ArsivBaglami): Promise<number> {
  const satir = await ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(GECE_IMLECI_ADI).first<{ deger_json: string }>();
  if (satir === null) return 0;
  try {
    const rowid = (JSON.parse(satir.deger_json) as { rowid?: unknown } | null)?.rowid;
    return typeof rowid === "number" && Number.isSafeInteger(rowid) && rowid >= 0 ? rowid : 0;
  } catch {
    return 0;
  }
}

async function imlecYaz(ab: ArsivBaglami, rowid: number): Promise<void> {
  await ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(GECE_IMLECI_ADI, JSON.stringify({ rowid }), istanbulZamani(ab.saat())) // `is_durumu.guncelleme` öbür yazıcılarla aynı: Europe/Istanbul (+03:00)
    .run();
}

/** `gece_vektor_hatalari` kaydı: kuyruğa atılış sayacı + eşik aşıldığı için atlanan belge kimlikleri. */
export const GECE_HATALARI_ADI = "gece_vektor_hatalari";
/** Bir belge bu kadar gece kuyruğa atılıp hâlâ `vektor_bekliyor` ise sonraki gecelerde atlanır (aynı sayaç kuralı: `takip.ts` `OGE_HATA_ESIGI`). */
export const GECE_DENEME_ESIGI = 3;
/** `sayac` en çok bu kadar belge tutar (satır boyutu sınırı; bu gece dokunulmayanlar önce düşer). */
export const GECE_SAYAC_AZAMI = 2000;
/** `atlanan` en çok bu kadar kimlik tutar (en eski düşer). Normalde onlarcadır; taşma, kayıtsız kalan belgenin 3 gece daha denenmesi demektir. */
export const GECE_ATLANAN_AZAMI = 1000;

type GeceHatalari = { sayac: Record<string, number>; atlanan: string[] };

/** Kayıtlı sayaç satırı: ham metin (yazım gereksiniminin karşılaştırması için) + çözülmüş hâl. Satır yok ya da bozuksa boş kayıt. */
async function geceHatalariOku(ab: ArsivBaglami): Promise<{ ham: string | null; kayit: GeceHatalari }> {
  const satir = await ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(GECE_HATALARI_ADI).first<{ deger_json: string }>();
  const kayit: GeceHatalari = { sayac: {}, atlanan: [] };
  if (satir === null) return { ham: null, kayit };
  try {
    const o = JSON.parse(satir.deger_json) as unknown;
    if (o === null || typeof o !== "object" || Array.isArray(o)) return { ham: satir.deger_json, kayit };
    const { sayac, atlanan } = o as { sayac?: unknown; atlanan?: unknown };
    if (sayac !== null && typeof sayac === "object" && !Array.isArray(sayac)) {
      for (const [kimlik, n] of Object.entries(sayac)) if (typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && kimlik.length <= 300) kayit.sayac[kimlik] = n;
    }
    if (Array.isArray(atlanan)) kayit.atlanan = atlanan.filter((k): k is string => typeof k === "string" && k.length <= 300).slice(-GECE_ATLANAN_AZAMI);
  } catch {
    // bozuk kayıt: sıfırdan
  }
  return { ham: satir.deger_json, kayit };
}

/**
 * Gece sayacını ve ATLANAN listesini siler (elle işletme kararı; bkz. dosya başı ATLANANLAR KALICIDIR): atlanan belgeler sonraki gecelerde yeniden kuyruğa alınır (en çok `GECE_DENEME_ESIGI` kez daha).
 * Silinen atlanan sayısını döner (kayıt yoksa/bozuksa 0). Günlüğe yalnız sayı yazılır.
 */
export async function geceHatalariniSifirla(ab: ArsivBaglami): Promise<number> {
  const { ham, kayit } = await geceHatalariOku(ab);
  if (ham === null) return 0;
  await ab.env.ARSIV_SICAK.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(GECE_HATALARI_ADI).run();
  gunluk(ab, "gece_vektor_hatalari_sifirlandi", { atlanan: kayit.atlanan.length, sayac: Object.keys(kayit.sayac).length });
  return kayit.atlanan.length;
}

const KUYRUK_OLCU_ZAMAN_ASIMI_MS = 10_000;
/** En eski iletisi bundan uzun bekleyen kuyruk ilerlemiyordur: bir ileti dört denemede de bitmese yaklaşık on buçuk dakikada (30 sn, 2 dk, 8 dk) ölü iletilere geçer. */
const KUYRUK_DURDU_MS = 24 * 60 * 60 * 1000;

/** `ilerlemiyor`: en eski ileti `KUYRUK_DURDU_MS`den eskidir (tüketici durmuş). Zaman okunamadıysa yanlıştır: o hâlde yalnız sayı bilinir. */
type KuyrukOlcusu = { sayi: number; ilerlemiyor: boolean };

/**
 * `ARSIV_KUYRUK`ta duran (ack edilmemiş; işlenmekte ve gecikmeli yeniden denemede olanlar dahil) iletiler. Sayı ölçülemezse (hata, biçimsiz yanıt, süre aşımı) `null`: çağıran kuyruğa hiçbir şey atmaz.
 */
async function kuyrukOlcusu(env: Env, simdi: Date): Promise<KuyrukOlcusu | null> {
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  try {
    const sure = new Promise<null>((coz) => (zamanlayici = setTimeout(() => coz(null), KUYRUK_OLCU_ZAMAN_ASIMI_MS)));
    const olcu: { backlogCount?: unknown; oldestMessageTimestamp?: unknown } | null = await Promise.race([env.ARSIV_KUYRUK.metrics(), sure]);
    const n = olcu?.backlogCount;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
    const enEski = new Date((olcu?.oldestMessageTimestamp ?? Number.NaN) as Date | number | string).getTime();
    return { sayi: n, ilerlemiyor: n > 0 && enEski > 0 && simdi.getTime() - enEski > KUYRUK_DURDU_MS };
  } catch {
    return null;
  } finally {
    clearTimeout(zamanlayici);
  }
}

/** Vektör iletilerini 100'lük topluluklarla gönderir. Gönderim yarıda düşerse `giren` yalnız kuyruğa girmiş olanlardır; çağıran onları kayda geçirip `hata`yı yayar. */
async function vektorIletileriGonder(env: Env, kimlikler: readonly string[]): Promise<{ giren: readonly string[]; hata: unknown }> {
  for (let i = 0; i < kimlikler.length; i += TOPLU_AZAMI) {
    try {
      await env.ARSIV_KUYRUK.sendBatch(kimlikler.slice(i, i + TOPLU_AZAMI).map((kimlik): MessageSendRequest<ArsivMesaji> => ({ body: { islem: "vektorle", kimlik } })));
    } catch (hata) {
      return { giren: kimlikler.slice(0, i), hata };
    }
  }
  return { giren: kimlikler, hata: null };
}

/** `adaylar` içinden hâlâ `vektor_bekliyor` olanlar (tek sorgu; `json_each` ile: bağlanan parametre sayısı sınırına takılmaz). */
async function halaBekleyenler(ab: ArsivBaglami, kimlikler: string[]): Promise<Set<string>> {
  if (kimlikler.length === 0) return new Set();
  const r = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik FROM belge WHERE indeks_durumu = 'vektor_bekliyor' AND kimlik IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(kimlikler))
    .all<{ kimlik: string }>();
  return new Set(r.results.map((x) => x.kimlik));
}

/**
 * Sayaç kaydını yazar: `hala` beklemeyen belgeler düşer, `girenler` (kuyruğa şimdi giren belge → yeni sayaç değeri) sona eklenir, sınırlar uygulanır. Kayıt değişmediyse (ya da hiç yokken boşsa) D1'e yazmaz.
 * Yazılan `atlanan` listesinin uzunluğunu döner.
 */
async function geceKaydiniGuncelle(ab: ArsivBaglami, onceki: { ham: string | null; kayit: GeceHatalari }, hala: ReadonlySet<string>, girenler: ReadonlyMap<string, number>, yeniAtlananlar: readonly string[]): Promise<number> {
  const { ham, kayit } = onceki;
  const atlananYeni = new Set(yeniAtlananlar);
  const eskiler = Object.entries(kayit.sayac).filter(([k]) => !girenler.has(k) && !atlananYeni.has(k) && hala.has(k));
  const sayac = Object.fromEntries([...eskiler.slice(Math.max(0, eskiler.length + girenler.size - GECE_SAYAC_AZAMI)), ...girenler]); // sınır: şimdi dokunulmayanların en eskisi önce düşer
  const atlanan = [...kayit.atlanan.filter((k) => hala.has(k)), ...yeniAtlananlar].slice(-GECE_ATLANAN_AZAMI);
  const metin = JSON.stringify({ sayac, atlanan });
  const bos = Object.keys(sayac).length === 0 && atlanan.length === 0;
  if (ham === null ? !bos : metin !== ham) await geceHatalariYaz(ab, metin);
  return atlanan.length;
}

async function geceHatalariYaz(ab: ArsivBaglami, metin: string): Promise<void> {
  await ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(GECE_HATALARI_ADI, metin, istanbulZamani(ab.saat()))
    .run();
}

/**
 * `gomme_parca_aylik` sayacı dolu mu (kalan < 1 parça)? Doluysa sabit olay satırı yazılır (sayılar; kimlik yok). Sayaç okunamazsa `false`: asıl koruma `vektorle`nin kendi ayırmasıdır, gece taraması onu atlamaz.
 */
async function gommeKotasiDoluMu(ab: ArsivBaglami): Promise<boolean> {
  try {
    const { kullanilan, tavan } = (await kotaDurumu(ab.env.ARSIV_SICAK, ab.saat())).gomme_parca_aylik;
    if (kullanilan < tavan) return false;
    gunluk(ab, "gece_yeniden_kuyruk_atlandi", { neden: "gomme_kotasi", kullanilan, tavan });
    return true;
  } catch {
    return false;
  }
}

/** İş yapılmadan dönülen turun nedeni; `kota:<kalem>` kalemin adını taşır. İş izine başarı değil düşme yazılır (`zamanlanmis.ts`). */
export type AtlamaNedeni = "kuyruk_olculemedi" | "kuyruk_ilerlemiyor" | "basarisiz_birikti" | "kota:gomme_parca_aylik" | "kota:vektor_saklanan";

/**
 * Vektörü hâlâ bekleyen (`vektor_bekliyor`) belgeleri vektör iletisi olarak `ARSIV_KUYRUK`a atar (gecede en çok `BEKLEYEN_AZAMI`); gönderilen ileti sayısını döner. Pay önce mevzuata, kalanı KAYITLI İMLEÇTEN
 * sonraki en eski öbür belgelere gider; iki sorgu ayrı türleri okuduğu için bir belge aynı gece iki kez girmez.
 *
 * İMLEÇ (I-1). Kalıcı başarısız belgeler (parçası yok, bozuk künye…) `vektor_bekliyor` kalır; sabit "ilk 1000" taraması her gece AYNI 1000'ini (ve onların gömme maliyetini) yeniden kuyruğa atar,
 * arkadaki sağlam belgeler ise hiç sıra bulamazdı. Bu yüzden tarama `rowid` imleciyle ilerler: dolu bir sayfa (tam kalan pay kadar satır) → imleç son satıra; eksik sayfa (tarama sona erdi) →
 * imleç 0'a sarar; mevzuat payın tamamını doldurduysa tarama yapılmaz, imleç yerinde kalır. Sarınca ertesi gece baştan başlanır (başarısızlar yeniden denenir ama artık sağlamların ARDINDAN). İmleç YALNIZ tüm `sendBatch` çağrıları başarılı olduktan sonra yazılır:
 * gönderim düşerse (istisna yayılır, çağıran gece adımı yakalar) imleç yerinde kalır ve ertesi gece aynı yerden yeniden denenir (vektörleme idempotenttir; yinelenen ileti zararsızdır).
 * İmleç değişmediyse yazılmaz (boş tarama + imleç 0 → D1'e yazım yok).
 *
 * Kuyruk boş değilse ya da ölçülemezse hiçbir şey atılmaz (dosya başlığı, GECE). Boş değilse iş zaten sürüyordur (0); kuyruk ilerlemiyorsa, ölçülemediyse ya da gömme kotası doluysa nedeni döner: iş yapılmamıştır (`AtlamaNedeni`).
 *
 * SAYAÇ (ek 7; dosya başlığı; iki sorguda da aynı). Sayfadaki her aday için kayıtlı sayaç `GECE_DENEME_ESIGI`'ne ulaşmışsa aday kuyruğa ALINMAZ (`atlanan`a geçer, bir kez `gece_vektor_belge_atlandi` günlüğü); aksi hâlde
 * kuyruğa alınır ve sayacı artar. Kayıt değişmediyse yazılmaz. Günlük: yalnız sayılar ve (atlanırken) belge kimliği.
 * Dönen sayı kuyruğa atılan ileti sayısıdır (atlananlar dahil değil).
 */
export async function geceYenidenKuyrukla(env: Env, ab: ArsivBaglami = arsivBaglami(env)): Promise<number | AtlamaNedeni> {
  const olcu = await kuyrukOlcusu(env, ab.saat());
  if (olcu === null || olcu.sayi > 0) {
    const neden = olcu === null ? "kuyruk_olculemedi" : olcu.ilerlemiyor ? "kuyruk_ilerlemiyor" : "kuyruk_bos_degil";
    gunluk(ab, "gece_yeniden_kuyruk_atlandi", { neden, kuyrukta: olcu?.sayi ?? null });
    return neden === "kuyruk_bos_degil" ? 0 : neden;
  }
  if (await gommeKotasiDoluMu(ab)) return "kota:gomme_parca_aylik";
  const imlec = await imlecOku(ab);
  const onceki = await geceHatalariOku(ab);
  const { kayit } = onceki;

  const atlananKumesi = new Set(kayit.atlanan);
  const kuyruga: string[] = [];
  const yeniAtlananlar: Array<{ kimlik: string; deneme: number }> = [];
  const siraya = (adaylar: ReadonlyArray<{ kimlik: string }>): void => {
    for (const { kimlik } of adaylar) {
      if (atlananKumesi.has(kimlik)) continue; // eşik daha önce aşıldı: kalıcı kayıtta; yeniden teslim edilmez
      const deneme = kayit.sayac[kimlik] ?? 0;
      if (deneme >= GECE_DENEME_ESIGI) {
        yeniAtlananlar.push({ kimlik, deneme });
        continue;
      }
      kuyruga.push(kimlik);
    }
  };
  siraya((await ab.env.ARSIV_SICAK.prepare(GECE_MEVZUAT_SQL).bind(JSON.stringify(kayit.atlanan), BEKLEYEN_AZAMI).all<{ kimlik: string }>()).results);
  const mevzuat = kuyruga.length;
  const pay = BEKLEYEN_AZAMI - mevzuat;
  const satirlar = pay === 0 ? [] : (await ab.env.ARSIV_SICAK.prepare(GECE_TARAMA_SQL).bind(imlec, pay).all<{ r: number; kimlik: string }>()).results;
  siraya(satirlar);

  const { giren, hata } = await vektorIletileriGonder(env, kuyruga);
  const girenler = new Map(giren.map((k) => [k, (kayit.sayac[k] ?? 0) + 1]));
  if (hata !== null) {
    // Yarıda kalan gönderim: kuyruğa girmiş belgeler kayda geçer (doldurma onları ikinci kez atmasın), imleç yerinde kalır.
    if (giren.length > 0) await geceKaydiniGuncelle(ab, onceki, await halaBekleyenler(ab, [...Object.keys(kayit.sayac), ...kayit.atlanan]), girenler, []);
    throw hata;
  }

  for (const a of yeniAtlananlar) gunluk(ab, "gece_vektor_belge_atlandi", { kimlik: gunlukKimligi(a.kimlik), deneme: a.deneme });
  const hala = await halaBekleyenler(ab, [...Object.keys(kayit.sayac).filter((k) => !girenler.has(k)), ...kayit.atlanan]);
  const atlananToplam = await geceKaydiniGuncelle(ab, onceki, hala, girenler, yeniAtlananlar.map((a) => a.kimlik));
  const yeniImlec = pay === 0 ? imlec : satirlar.length < pay ? 0 : satirlar.at(-1)!.r;
  gunluk(ab, "gece_yeniden_kuyruk", { adet: kuyruga.length, mevzuat, atlanan_bu_gece: yeniAtlananlar.length, atlanan_toplam: atlananToplam, imlec_once: imlec, imlec_sonra: yeniImlec });
  if (yeniImlec !== imlec) await imlecYaz(ab, yeniImlec);
  return kuyruga.length;
}

// --- gün içi doldurma --------------------------------------------------------------------------------------------

/** Kuyrukta olmayan ama hâlâ bekleyen (vektörü üretilememiş) belge sayısı buna ulaşınca doldurma durur. `BEKLEYEN_AZAMI` ile toplamı `GECE_SAYAC_AZAMI`yi aşmaz: doldurma kayıttan belge düşürmez. */
export const DOLDURMA_BASARISIZ_AZAMI = 500;
/**
 * Doldurma, `gomme_parca_aylik` ya da `vektor_saklanan` tavanına bu kadar parçadan az kalınca durur; son pay gece işine kalır. Tavanı koruyan bu pay değil, `vektorle`nin atomik `kotaAyir`ıdır.
 * Pay, vektör tavanına çarpıp `yalniz_fts` olan (kendiliğinden geri dönmeyen) belgelerin sayısını sınırlar. Bir belge tavana ancak kalan yer kendi parça sayısından (en çok `BELGE_PARCA_AZAMI`, 2.000) azken çarpar;
 * o an pay çoktan yenmiştir, sonraki tur atmaz. Zarar en çok bir kuyruk dolusu (1.000) belgedir: gece işinin bir gecede atacağı kadar. Bu yüzden pay dilimin parça sayısını karşılamak zorunda değildir
 * (23 Aralık 2026: ortalama dilim ≈ 8.200, yalnız kanunlardan oluşan dilim ≈ 117.000 parça); `BELGE_PARCA_AZAMI`den büyük olması yeter.
 */
export const DOLDURMA_KOTA_PAYI = 15_000;
/** Canlıdan okunan belgenin vektörünü kendi okuma iletisi üretir: ileti bu süre içinde kuyrukta bekliyor ya da yeniden deneniyor olabilir. */
const CANLI_BEKLEME_MS = 60 * 60 * 1000;

/** Doldurma sorgusu: `?1` (JSON dizi) atılmış ve atlanmış belgeler, `?2` canlı okumanın bekleme sınırı (UTC), `?3` satır sayısı. Önce mevzuat. Kısmi dizinde yalnız bekleyen belgeleri okur. */
export const DOLDURMA_SQL =
  "SELECT kimlik, tur FROM belge WHERE indeks_durumu = 'vektor_bekliyor' AND NOT (kaynak_kolu = 'canli' AND alinma_zamani > ?2) AND kimlik NOT IN (SELECT value FROM json_each(?1)) ORDER BY tur <> 'mevzuat', rowid LIMIT ?3";

/**
 * Gün içi doldurma (dosya başlığı): kuyruğu vektörü bekleyen, daha önce atılmamış belgelerle `BEKLEYEN_AZAMI` iletiye tamamlar; atılan ileti sayısını döner. Bekleyen yoksa en çok iki satır okuyup döner.
 * Atılacak belge kalmayınca da kayıt temizlenir: biten belge orada kalsaydı, gece işinden önce yeniden yüklendiğinde başarısız sayılırdı.
 * Kuyruk ölçülemezse ya da ilerlemiyorsa, tavana pay kalmadıysa ya da başarısız belge biriktiyse atmaz (`vektor_doldurma_atlandi` + neden). Gönderim ve D1 hatası yayılır: kuyruğa giren belgeler önce kayda geçer.
 */
export async function vektorKuyrugunuDoldur(env: Env, ab: ArsivBaglami = arsivBaglami(env)): Promise<number | AtlamaNedeni> {
  const db = ab.env.ARSIV_SICAK;
  if ((await db.prepare("SELECT 1 AS var FROM belge WHERE indeks_durumu = 'vektor_bekliyor' LIMIT 1").first()) === null) {
    await geceKaydiniGuncelle(ab, await geceHatalariOku(ab), new Set(), new Map(), []);
    return 0;
  }
  const atla = <T extends AtlamaNedeni>(sonuc: T, sayilar: Record<string, number> = {}, neden: string = sonuc): T => {
    gunluk(ab, "vektor_doldurma_atlandi", { neden, ...sayilar });
    return sonuc;
  };
  const olcu = await kuyrukOlcusu(env, ab.saat());
  if (olcu === null) return atla("kuyruk_olculemedi");
  const kuyrukta = olcu.sayi;
  if (olcu.ilerlemiyor) return atla("kuyruk_ilerlemiyor", { kuyrukta });
  if (kuyrukta >= BEKLEYEN_AZAMI) return 0;
  const kota = await kotaDurumu(db, ab.saat());
  for (const [kalem, neden] of [["gomme_parca_aylik", "gomme_kotasi"], ["vektor_saklanan", "vektor_kotasi"]] as const) {
    const { kullanilan, tavan } = kota[kalem];
    if (tavan - kullanilan < DOLDURMA_KOTA_PAYI) return atla(`kota:${kalem}`, { kullanilan, tavan }, neden);
  }

  const onceki = await geceHatalariOku(ab);
  const { sayac, atlanan } = onceki.kayit;
  const hala = await halaBekleyenler(ab, [...Object.keys(sayac), ...atlanan]);
  const atilmis = Object.keys(sayac).filter((k) => hala.has(k));
  const basarisiz = Math.max(0, atilmis.length - kuyrukta);
  if (basarisiz >= DOLDURMA_BASARISIZ_AZAMI) return atla("basarisiz_birikti", { basarisiz, kuyrukta });

  const canliSiniri = new Date(ab.saat().getTime() - CANLI_BEKLEME_MS).toISOString();
  const { results: adaylar } = await db
    .prepare(DOLDURMA_SQL)
    .bind(JSON.stringify([...atilmis, ...atlanan]), canliSiniri, BEKLEYEN_AZAMI - kuyrukta)
    .all<{ kimlik: string; tur: string }>();
  if (adaylar.length === 0) {
    await geceKaydiniGuncelle(ab, onceki, hala, new Map(), []);
    return 0;
  }
  const { giren, hata } = await vektorIletileriGonder(env, adaylar.map((a) => a.kimlik));
  if (giren.length > 0) await geceKaydiniGuncelle(ab, onceki, hala, new Map(giren.map((k) => [k, 1])), []);
  if (hata !== null) throw hata;
  gunluk(ab, "vektor_doldurma", { adet: adaylar.length, mevzuat: adaylar.filter((a) => a.tur === "mevzuat").length, kuyrukta, basarisiz });
  return adaylar.length;
}
