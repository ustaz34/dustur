// Kova bekçisi (Task 12): her hız kovası için tek bir Durable Object (`idFromName(manifest.kova)`).
//
// Bekçi, kaynaklara giden bütün çağrıları kova başına SIRAYA dizer (spec §5.1 P5, "nazik istemci").
//
// Kaynak çağrısı kapı Worker'ının İÇİNDE yapılır: bekçi, uçuş yuvasını tutarak `kaynakCagir` alanındaki süreç içi çağırıcıyı bekler
// (`kaynak/cagir.ts` `kaynakCagirAyrintili`: manifest → gövde şeması → TS adaptörü → kaynak sitesine `fetch`). Eskiden bu çağrı Türkiye'deki
// Python işçisine HTTP ile (Tunnel + Workers VPC arkasından) giderdi; o yol 2026-12-20'de emekli edildi. Tek çıkış kanalı artık Cloudflare'dir:
// bu yüzden kova hızı birden çok IP ile katlanamaz ve bekçi tek (birincil) hız sınırıdır.
//
// Kaynak katmanı (`kaynak/`, `kanarya-alanlari.ts`) kapı açılırken çalıştırılmaz (`index.ts` "AÇILIŞ"): bekçi onu ilk gönderiminden önce yükler (`#kaynakKatmani`). Bu dosyada o modüllerden yalnız tip ve
// `kaynak/sabitler.ts` alınır; başka bir durağan içe aktarma ya da üst düzeyde bir `import()` katmanı açılışa geri getirir (`npm run paket-denetimi` ikisini de yakalar).
//
//   - Tek uçuş: aynı `anahtar` ile eşzamanlı gelen çağrılar tek istek olur; katılan çağrı kuyruk yeri tüketmez.
//   - Kuyruk + hız: bir kovada aynı anda en çok bir istek uçuşta olur; gönderimler arası, manifestin hızı
//     (`hiz.saniye / hiz.istek`) kadar aralık bırakılır. En çok 10 çağrı bekler (sırası gelen hariç); fazlası hemen
//     `hiz_siniri/kuyruk_dolu` alır.
//   - Jeton kovası (manifest `hiz.jeton`, isteğe bağlı; bugün yalnız Bedesten): kaynağın bazı işlemlere ayrıca uyguladığı sınır. `islemler`deki her gönderim (kanarya, kendi
//     `kanarya.islem`i üzerinden) bir jeton harcar; `dolum_sn` saniyede bir jeton dolar, en çok `kapasite` birikir. Jeton yoksa iş dolumu bekler, ama jeton istemeyen işi
//     durdurmaz: o iş öne geçer, beklerken gelmişse bile (`siradaki`). Aynı türdeki işler geliş sırasıyla gider. 45 sn içinde başlayamayacağı belli olan iş kuyruğa alınmaz,
//     hemen `hiz_siniri/jeton_yok` alır (devreyi açmaz); öndeki yanıtlar uzadığı için 45 sn'yi sırada dolduran iş de gönderilmeden aynı sonucu alır. İstek daha kısa bir sınır
//     verebilir (`baslama_siniri_ms`): iki denetim de o sınırla yapılır. Jeton istemeyen işin kendiliğinden sınırı yoktur; sınır verirse aynı iki denetimden geçer ve `hiz_siniri/kuyruk_dolu` alır. Kaynak 429 verirse sayacı bizimkinden ileridedir: kova boşalır, dolum o andan başlar.
//   - Devre kesici: çağırıcıdan `hiz_siniri`, `insan_dogrulamasi`, `http_403`, `http_418`, `http_428` gelirse devre
//     max(120, `devre_kesici_sn`) sn açılır; `baglanti_kesildi` max(1800, `devre_kesici_sn`) sn açar. Kaynak `retry_after_sn`
//     bildirirse süre ondan kısa olamaz (en çok 24 saat: istemcinin `RETRY_AFTER_AZAMI_SN` tavanıyla AYNI sabit). Devre açıkken çağrılar kaynağa gitmeden açan sebeple döner; devre
//     açılırken kuyrukta bekleyenler de gönderilmeden aynı sebeple çözülür. Başka hiçbir sonuç devreyi açmaz: özellikle
//     `tr_isci_cevrimdisi` (eski işçi hattının sebebi: yeni çağrılarda üretilmez, tel sözleşmesinde geriye uyum için kalır), `ayristirma`,
//     `zaman_asimi`, `tls` ve yerel/çağıran hataları kaynağı engellemez.
//   - Kısa bekleyiş: arşiv yedeği olan istek (`arsiv_yedekli`), aynı kaynağın aynı işlemi son `YANITSIZ_SURESI_MS` içinde zaman aşımına uğradıysa ya da kaynak kendi arızasını bildirdiyse SİTEYE GİTTİKTEN
//     `KISA_BEKLEME_MS` sonra `zaman_asimi/kisa_beklendi` alır; çağıran yedeğine geçer. Sırada ve jeton beklerken geçen süre sayılmaz: o bizimdir, kaynağın değil. İşarete gönderim anında bakılır; kaynağın yanıtı onu
//     siler, düzelen kaynağın sıradaki istekleri kısa kesilmez. Giden istek yarıda kesilmez, yuvasını tutar; devre açılmaz. İşaret yalnız bellektedir.
//   - Asılı istek: kısa kesilen istek kaynakta sürdükçe kuyruktaki aynı işlemin jeton istemeyen işlerinde arşiv yedeği olan çağıranlar, iş bekçiye geldikten `KISA_BEKLEME_MS` sonra (geçtiyse hemen) aynı sonucu alır.
//     Bekleyeni kalmayan iş kuyruktan çıkar: siteye boşuna gitmez, arkasındakileri bekletmez. Uçuş bitince kural kalkar.
//   - Günlük pay: bir işin (bugün yalnız bildirim Worker'ının Resmî Gazete okuması, `gazete-kapisi.ts`) bir günde alabileceği istek sayısı (`gunlukPay`). `cagir` buna bakmaz: payı, isteği göndermeden önce çağıran alır.
//   - Kanarya: `islem === "kanarya"` sonucu `KanaryaSonucu`'na çevrilip kaynak başına saklanır (sağlık ölçütü: `kanarya-sonucu.ts`; beklenen künye alanları adaptörden:
//     `kanarya-alanlari.ts`). `bozuk` ise nedeni günlüğe sabit, metinsiz bir kodla yazılır (aşağıda "Günlük").
//
// Kalıcılık: devre (`devre`), son kanarya sonuçları (`son_kanarya`), jeton kovası (`jeton`: `{jeton, an}`), günlük paylar (`pay:<ad>`: `{gun, sayi}`) ve son gönderim zamanı (`son_gonderim`) `ctx.storage`'dadır
// ve bekçi çıkarılıp yeniden oluşturulduğunda geri yüklenir (jeton kaydı aynı yazmayla ve aynı payla yazılır: yeniden başlayan bekçinin kovası gerçekten daha dolu görünmez).
// Son gönderim zamanı gönderimden ÖNCE ve `YENIDEN_BASLAMA_PAYI_MS`
// kadar ileri tarihli yazılır (write-ahead): bekçi gönderimin hemen ardından yeniden başlasa bile, gerçek son gönderimden bu
// yana en az bir hız aralığı geçmeden yenisi gitmez (Cumhurbaşkanlığı siteleri çıkış IP'sini yasaklayabilir); yazma
// başarısızsa ya da pay'dan uzun sürerse istek gönderilmez. Üretimde `put` neredeyse hemen döner (bellek tamponu) ve dışarı giden
// istekleri çıkış kapısı tutar; bu yüzden `put`'tan sonra `storage.sync()` beklenir: saat gerçek yazma süresini görür, bellekteki
// damga gerçek gönderime yakın olur ve pay denetimi gerçek yazma gecikmesini ölçer. Kuyruk ve tek uçuş tablosu bellektedir (bekçinin ömrüyle sınırlı; kayıp, yalnız uçuştaki
// çağrıların çağıranlara dönmemesi demektir ve çağıran zaten kendi süresini yönetir).
//
// Sonuç işlenirken önce devre bellekte açılır, sonra depoya yazılır; depo hatası gerçek sonucu değiştirmez ve devrenin açılmasını
// engellemez (yalnız kalıcılık kaybolur). Beklenmeyen iç hatalar `ayristirma/bekci_ic_hata`, yüklenemeyen kaynak katmanı `ayristirma/bekci_katman_yuklenemedi` olur (ikisi de aynı adlı satırla); günlüğe yalnız sabit bir satır
// (`{olay, kova}`) yazılır, hata iletisi ya da yığını yazılmaz.
//
// Günlük: her gönderimde yalnız `{zaman, kova, kaynak, islem, olay:"gonderildi"}` yazılır; sonucu `bozuk` olan her kanaryadan sonra ayrıca
// `{zaman, kova, kaynak, islem:"kanarya", olay:"kanarya_bozuk", neden}` (`neden`: `KANARYA_BOZUK_NEDENLERI` kodlarından biri; metin ve sayı yok). Devre her açıldığında bir satır
// `{zaman, kova, kaynak, islem, olay:"devre_acildi", sebep, sure_sn, kaynak_retry_after_sn}`: `sure_sn` uygulanan süre, `kaynak_retry_after_sn` kaynağın `Retry-After` ile verdiği
// ham saniyedir (vermediyse `null`). Açık devrede dönen çağrılar satır yazmaz. Sorgu, gövde, adres, başlık ve çağrı anahtarı hiçbir yere yazılmaz.

import { DurableObject } from "cloudflare:workers";

import { BEKLEME_AZAMI_MS, KISA_BEKLEME_MS, KISA_BEKLENDI, yanitsizMi, type BekciReddi, DEVREDEN_DONDU } from "./bekci-reddi";
import type { Env } from "./env";
import type { kaynakCagirAyrintili } from "./kaynak/cagir";
import { RETRY_AFTER_AZAMI_SN } from "./kaynak/sabitler";
import type { kanaryaBeklenenAlanlar } from "./kanarya-alanlari";
import { kanaryaSonucuNedenli, type KanaryaBozukNedeni, type KanaryaSonucu } from "./kanarya-sonucu";
import { manifestler as paketliManifestler } from "./manifestler";
import { gunMu } from "./gun";
import { GERCEK_SAAT, type Saat } from "./saat";
import { istanbulZamani, sebepGecerliMi, type CagriSonucu, type Sebep } from "./tipler";

// Tek uçuş anahtarı saf bir hesaptır ve `cagri-anahtari.ts`'te durur (düz Node'da yüklenebilsin diye); eski içe aktarmalar için yeniden dışa açılır.
export { cagriAnahtari } from "./cagri-anahtari";
// Bekletme sınırı ve ret kodları saf modüldedir (`bekci-reddi.ts`): ajana yazılan cümle aynı sayıyı söyler.
export { BEKLEME_AZAMI_MS } from "./bekci-reddi";
// `Saat` ortak modüldedir (`saat.ts`); eski içe aktarmalar için yeniden dışa açılır.
export type { Saat } from "./saat";

// --- sabitler ---------------------------------------------------------------------------

/** Sırası gelen (aralığı bekleyen ya da uçuştaki) işin dışında en çok bu kadar çağrı bekleyebilir. */
export const KUYRUK_AZAMI = 10;
/**
 * Depoya yazılan gönderim damgası, yazmadan önceki saatten bu kadar İLERİDEDİR. Damga gönderimden önce yazılır, gerçek gönderim
 * ise yazma süresi (δ) kadar sonradır; damga yazma anındaki saat olsaydı, yeniden başlayan bekçi önceki gerçek gönderimden bu
 * yana geçen süreyi aralıktan δ kadar kısa görürdü. Payla damga her zaman gerçek gönderimden sonradır (δ < pay şartıyla; δ ≥ pay
 * ise istek gönderilmez ve `bekci_depo_yavas` yazılır, bkz. `#isle`). Yeniden başlayan bekçi için sonuç:
 *   - damga şimdiden ileride (yeniden başlama pay içinde): "ileri tarihli" sayılır, şimdiden itibaren bir aralık beklenir;
 *     gerçek gönderim şimdiden önce olduğundan gerçek gönderimden bu yana ≥ aralık geçer;
 *   - damga geçmişte: aralık damgadan sayılır; damga gerçek gönderimden ≥ (pay − δ) sonradır, yani aralık ≥ aralık + pay − δ.
 */
export const YENIDEN_BASLAMA_PAYI_MS = 1000;
/** Manifestte listelenmeyen ama her kaynakta geçerli, ayrılmış işlem adı (işlemi ve gövdesi manifestin `kanarya` alanından gelir). */
const KANARYA = "kanarya";

const DEVRE_TABAN_SN = 120;
const BAGLANTI_KESILDI_TABAN_SN = 30 * 60;
// `Retry-After` tavanı `kaynak/sabitler.ts`'ten gelir (24 saat; istemciyle aynı): bekçide ayrı, daha kısa bir tavan olursa kaynak 6 saat isterken devre 1 saatte kapanıp yeniden istek çıkardı (R3 M-2).
/** Bu sebepler kaynağın bizi durdurduğu anlamına gelir; devreyi açarlar. */
const DEVRE_ACAN_SEBEPLER: ReadonlySet<string> = new Set(["hiz_siniri", "insan_dogrulamasi", "http_403", "http_418", "http_428"]);

// --- tipler -----------------------------------------------------------------------------

/** Manifestin `hiz.jeton` alanı (`kaynak-manifest.schema.json#/$defs/Jeton`). */
export type JetonAyari = { readonly islemler: readonly string[]; readonly kapasite: number; readonly dolum_sn: number };
/** Bekçinin manifestlerden okuduğu alanlar. `Manifestler` (üretilen paket) ve test manifestleri bunu sağlar. */
export type BekciKaynagi = {
  readonly kova: string;
  readonly hiz: { readonly istek: number; readonly saniye: number; readonly jeton?: JetonAyari | null };
  readonly devre_kesici_sn: number;
  readonly islemler: readonly string[];
  readonly kanarya: { readonly islem: string; readonly beklenen_en_az: number; readonly beklenen_toplam?: number | null; readonly govde?: Readonly<Record<string, unknown>> };
};
export type BekciManifestleri = { readonly kaynaklar: Readonly<Record<string, BekciKaynagi>> };

/**
 * `baslama_siniri_ms`: iş bekçiye ulaştıktan sonra en geç bu kadar sürede başlamalıdır; başlayamayacaksa gönderilmez, jeton isteyen iş `jeton_yok` (jeton harcanmaz), öbürü `kuyruk_dolu` alır. Çağıran o andan
 * sonraki yanıtı bekleyemeyecekse verir. `BEKLEME_AZAMI_MS`i uzatmaz; verilmediyse ya da geçersizse jeton isteyen işte o geçerlidir, öbürü sınırsız bekler. Tek uçuş anahtarına girmez.
 * `kisa_bekle`: çağıran kaynağın az önce başka bir işlemde yanıt vermediğini gördü (`toplu/pay.ts`); kısa bekleyiş bekçinin kendi işareti olmadan da uygulanır, yalnız bunu isteyen çağırana.
 * `kisa_sure`: kaynak isteği uzun süre almaz (`CagirSecenekleri.kisaSure`). Aynı anahtarlı uçuşa katılan, ilk çağıranın süresini alır.
 */
export type CagriIstegi = { kaynak: string; islem: string; govde: unknown; anahtar: string; baslama_siniri_ms?: number; arsiv_yedekli?: boolean; kisa_bekle?: boolean; kisa_sure?: boolean; devre_isareti?: boolean };

// `KanaryaSonucu` ve değerlendirmesi saf modüldedir (`kanarya-sonucu.ts`, Task 17); eski içe aktarmalar için yeniden dışa açılır.
export type { KanaryaSonucu } from "./kanarya-sonucu";
/** Saklanan kanarya: `bozuk` ise nedeni de durur (`kaynak_saglik` gösterir). */
export type KanaryaKaydi = KanaryaSonucu & { neden?: KanaryaBozukNedeni };

export type BekciDurumu = {
  devre: "kapali" | "acik";
  /** Devrenin kapanacağı an (ISO 8601, `+03:00`); yalnız devre açıkken. */
  acik_kadar?: string;
  /** Devreyi en son açan sebep; devre kapandıktan sonra da kalır. */
  acan_sebep?: Sebep;
  /** Devrenin en son açıldığı an (ISO 8601, `+03:00`); devre kapandıktan sonra da kalır (Task 14: "son 120 sn'de engel varsa 0 sonuç `sonuc_yok` sayılmaz"). */
  son_engel_zamani?: string;
  son_kanarya: Record<string, KanaryaKaydi>;
};

/** `ctx.storage` içindeki devre kaydı. */
type DevreKaydi = { acan_sebep: Sebep; acik_kadar_ms: number; son_engel_ms: number };

/** `ctx.storage` içindeki jeton kaydı: `an` anında kovada tam `jeton` jeton vardı. Yarım kalan dolum ayrıca yazılmaz; `an`dan bu yana geçen süredir. */
type JetonDurumu = { jeton: number; an: number };

/** `ctx.storage` içindeki günlük pay kaydı: `gun`de alınan pay sayısı. */
type PayKaydi = { gun: string; sayi: number };

/** Sıralamanın baktığı alanlar. `jeton`: işin harcayacağı kova; jeton istemeyen işte `null`. */
type SiraIsi = { readonly manifest: BekciKaynagi; readonly jeton: JetonAyari | null };
/** `gelis`: çağrının bekçiye ulaştığı an. `sinir`: o andan sonra en çok bu kadar bekleyebilir; aynı anahtarla katılan çağrı uzatabilir. `yedeksiz`: arşiv yedeği olmayan bir çağıran da bekliyor. */
type Oge = SiraIsi & { istek: CagriIstegi; gelis: number; sinir: number; coz: (sonuc: CagriSonucu) => void; readonly yedekliler: Yedekli[]; yedeksiz: boolean };
/** İşin arşiv yedeği olan çağıranı. `istedi`: kısa bekleyişi kendisi istedi (`kisa_bekle`). */
type Yedekli = { readonly coz: (sonuc: CagriSonucu) => void; readonly istedi: boolean };
/** Aynı anahtarlı çağrıların ortak işi ve sonucu. */
type Ucus = { readonly oge: Oge; readonly sonuc: Promise<CagriSonucu> };
/** Sıralamanın baktığı bellek durumu: son gönderim anı ve jeton kovası (`null`: bekçi hiç gönderim yapmadı, dolu). */
type HizDurumu = { readonly sonGonderim: number | null; readonly jeton: JetonDurumu | null };

// --- yardımcılar ------------------------------------------------------------------------

const basarisiz = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const devreden = ({ devre_isareti }: CagriIstegi, sebep: Sebep): CagriSonucu => basarisiz(sebep, devre_isareti === true ? DEVREDEN_DONDU : undefined);
const BILINMEYEN_ISLEM: CagriSonucu = basarisiz("ayristirma", "bilinmeyen_islem");
const KUYRUK_DOLU: CagriSonucu = basarisiz("hiz_siniri", "kuyruk_dolu" satisfies BekciReddi);
const JETON_YOK: CagriSonucu = basarisiz("hiz_siniri", "jeton_yok" satisfies BekciReddi);
const KISA_BEKLENEN: CagriSonucu = basarisiz("zaman_asimi", KISA_BEKLENDI);
/** Yanıtsız kalan isteğin izi bu kadar tutulur. */
const YANITSIZ_SURESI_MS = 60_000;
const IC_HATA: CagriSonucu = basarisiz("ayristirma", "bekci_ic_hata");
/** Kaynak katmanı yüklenemedi: istek gitmedi. Neden kapının kendi kodudur ve bütün kaynakları birden durdurabilir; bu yüzden öbür iç hatalardan ayrı yazılır. */
const KATMAN_YUKLENEMEDI: CagriSonucu = basarisiz("ayristirma", "bekci_katman_yuklenemedi");

/** İsteğin bekleyebileceği süre: kendi sınırı, en çok `BEKLEME_AZAMI_MS`; vermediyse `varsayilan`. RPC'den gelen değer sayı olmayabilir. */
function beklemeSiniri({ baslama_siniri_ms }: CagriIstegi, varsayilan: number): number {
  const verilen: unknown = baslama_siniri_ms;
  return typeof verilen === "number" && verilen >= 0 ? Math.min(verilen, BEKLEME_AZAMI_MS) : varsayilan;
}
/** Sınırında başlayamayan işin sonucu. */
const baslayamadi = ({ jeton }: SiraIsi): CagriSonucu => (jeton === null ? KUYRUK_DOLU : JETON_YOK);

const yanitsizAnahtari = ({ kaynak, islem }: CagriIstegi): string => `${kaynak}/${islem}`;

/** Sonucun devreyi açıp açmadığı ve ne kadar süre (sn). İşçiden gelen sonuçlar için; yerel sonuçlar buraya hiç gelmez. */
function devreSuresiSn(sebep: Sebep, manifestSn: number, retryAfterSn: number | null): number | null {
  let sure: number;
  if (sebep === "baglanti_kesildi") sure = Math.max(BAGLANTI_KESILDI_TABAN_SN, manifestSn);
  else if (DEVRE_ACAN_SEBEPLER.has(sebep)) sure = Math.max(DEVRE_TABAN_SN, manifestSn);
  else return null;
  if (retryAfterSn !== null) sure = Math.max(sure, Math.min(retryAfterSn, RETRY_AFTER_AZAMI_SN));
  return sure;
}

function devreKaydiOku(ham: unknown): DevreKaydi | null {
  if (typeof ham !== "object" || ham === null) return null;
  const { acan_sebep, acik_kadar_ms, son_engel_ms } = ham as Record<string, unknown>;
  if (!sebepGecerliMi(acan_sebep) || typeof acik_kadar_ms !== "number" || typeof son_engel_ms !== "number") return null;
  return { acan_sebep, acik_kadar_ms, son_engel_ms };
}

function kanaryaKaydiOku(ham: unknown): Record<string, KanaryaKaydi> {
  return typeof ham === "object" && ham !== null && !Array.isArray(ham) ? { ...(ham as Record<string, KanaryaKaydi>) } : {};
}

/** Kayıt varsa ama okunamıyorsa kova DOLU sayılmaz: boş kabul edilir, dolum ilk bakıldığı andan başlar (`an` ileride: `#hizDurumu` şimdiye kırpar). */
function jetonKaydiOku(ham: unknown): JetonDurumu {
  const { jeton, an } = typeof ham === "object" && ham !== null ? (ham as Record<string, unknown>) : {};
  if (typeof jeton !== "number" || typeof an !== "number" || !Number.isFinite(jeton) || !Number.isFinite(an)) return { jeton: 0, an: Infinity };
  return { jeton: Math.max(0, Math.floor(jeton)), an };
}

// --- hız ve sıra (saf) ------------------------------------------------------------------

const aralikMs = (m: BekciKaynagi): number => (m.hiz.saniye / m.hiz.istek) * 1000;
const dolumMs = (a: JetonAyari): number => Math.max(1, Math.round(a.dolum_sn * 1000));

/** İşin harcayacağı jeton kovası; jeton istemiyorsa `null`. Kanarya, manifestteki gerçek işlemi üzerinden sayılır. */
function jetonAyari(islem: string, m: BekciKaynagi): JetonAyari | null {
  const ayar = m.hiz.jeton ?? null;
  return ayar !== null && ayar.islemler.includes(islem === KANARYA ? m.kanarya.islem : islem) ? ayar : null;
}

/** Kovayı `simdi`ye kadar doldurur; kapasitenin üstü birikmez (dolu kovada dolum, ilk harcamayla başlar). İleri tarihli damgayı `#hizDurumu` önceden kırpmıştır. */
function doldur(durum: JetonDurumu | null, ayar: JetonAyari, simdi: number): JetonDurumu {
  if (durum === null) return { jeton: ayar.kapasite, an: simdi };
  const gelen = Math.floor((simdi - durum.an) / dolumMs(ayar));
  const jeton = durum.jeton + gelen;
  return jeton >= ayar.kapasite ? { jeton: ayar.kapasite, an: simdi } : { jeton, an: durum.an + gelen * dolumMs(ayar) };
}

/** `simdi`de bir jeton harcanmış kova. Çağıran, jeton olduğunu bilir (`siradaki`). */
function harca(durum: JetonDurumu | null, ayar: JetonAyari, simdi: number): JetonDurumu {
  const { jeton, an } = doldur(durum, ayar, simdi);
  return { jeton: jeton - 1, an };
}

/**
 * Kuyrukta sırası gelen iş ve gidebileceği en erken an. Geliş sırası geçerlidir; tek istisna: en eski iş, hız aralığı dolduğunda hâlâ jeton bekliyor olacaksa
 * jeton istemeyen en eski iş öne geçer.
 */
function siradaki<T extends SiraIsi>(kuyruk: readonly T[], { sonGonderim, jeton }: HizDurumu, simdi: number): { is: T; an: number } {
  const ilk = kuyruk[0]!;
  const aralikSonu = sonGonderim === null ? simdi : Math.max(simdi, sonGonderim + aralikMs(ilk.manifest));
  if (ilk.jeton === null) return { is: ilk, an: aralikSonu };
  const kova = doldur(jeton, ilk.jeton, simdi);
  const jetonAni = kova.jeton >= 1 ? simdi : kova.an + dolumMs(ilk.jeton);
  if (jetonAni <= aralikSonu) return { is: ilk, an: aralikSonu };
  const jetonsuz = kuyruk.find((k) => k.jeton === null);
  return jetonsuz === undefined ? { is: ilk, an: jetonAni } : { is: jetonsuz, an: aralikSonu };
}

/** Kuyruğun sonuna eklenecek `yeni` işin en erken başlama anı: `siradaki` kuralı ileri sarılır. Yanıt süreleri bilinmez, 0 sayılır (gerçek başlangıç daha geç olabilir). */
function tahminiBaslama(kuyruk: readonly SiraIsi[], yeni: SiraIsi, durum: HizDurumu, simdi: number): number {
  const bekleyen = [...kuyruk, yeni];
  let [{ sonGonderim, jeton }, t] = [durum, simdi];
  for (;;) {
    const { is, an } = siradaki(bekleyen, { sonGonderim, jeton }, t);
    if (is === yeni) return an;
    bekleyen.splice(bekleyen.indexOf(is), 1);
    if (is.jeton !== null) jeton = harca(jeton, is.jeton, an);
    sonGonderim = t = an;
  }
}

// --- kaynak katmanı ---------------------------------------------------------------------

type KaynakKatmani = { readonly kaynakCagirAyrintili: typeof kaynakCagirAyrintili; readonly kanaryaBeklenenAlanlar: typeof kanaryaBeklenenAlanlar };

async function kaynakKatmaniniYukle(): Promise<KaynakKatmani> {
  const [cagir, alanlar] = await Promise.all([import("./kaynak/cagir"), import("./kanarya-alanlari")]);
  return { kaynakCagirAyrintili: cagir.kaynakCagirAyrintili, kanaryaBeklenenAlanlar: alanlar.kanaryaBeklenenAlanlar };
}

// --- bekçi ------------------------------------------------------------------------------

export class KovaBekcisi extends DurableObject<Env> {
  /** @internal Yalnız testler: `runInDurableObject` ile sahte saat konur. */
  saat: Saat = GERCEK_SAAT;
  /** @internal Yalnız testler: `runInDurableObject` ile test manifestleri konur. */
  manifestler: BekciManifestleri = paketliManifestler;
  /** @internal Yalnız testler: `runInDurableObject` ile yükleme geciktirilir, düşürülür ya da sayılır. */
  kaynakKatmaniYukle: () => Promise<KaynakKatmani> = kaynakKatmaniniYukle;
  /** @internal Yalnız testler: `runInDurableObject` ile sahte kaynak çağırıcısı konur (üretimde süreç içi adaptör çağırıcısı). */
  kaynakCagir: typeof kaynakCagirAyrintili = async (...girdi) => (await this.#kaynakKatmani()).kaynakCagirAyrintili(...girdi);

  // Bellek durumu ve yardımcılar `#` özeldir: RPC ile erişilemez (RPC yüzeyi yalnız `cagir`, `durum` ve `gunlukPay`).
  #devre: DevreKaydi | null = null;
  #sonKanarya: Record<string, KanaryaKaydi> = {};
  /** Son isteği yanıtsız kalan işlem (`yanitsizAnahtari`) → yanıtsız kaldığı an (epoch ms). */
  readonly #yanitsizlar = new Map<string, number>();
  /** GERÇEK son gönderim zamanı (epoch ms). Depoda `YENIDEN_BASLAMA_PAYI_MS` ileri tarihli tutulur; yüklenen değer de öyledir. */
  #sonGonderim: number | null = null;
  /** Jeton kovasının GERÇEK durumu; depodaki kayıt `son_gonderim` gibi payla ileri tarihlidir. `null`: bu bekçi hiç gönderim yapmamış, kova dolu. */
  #jeton: JetonDurumu | null = null;
  /** Bekleyen işler. Sırası gelen iş, gönderilene (ya da gönderilmeden çözülene) kadar burada kalır. */
  readonly #kuyruk: Oge[] = [];
  readonly #tekUcus = new Map<string, Ucus>();
  #pompada = false;
  /** Bir istek kaynakta mı (gönderildi, sonucu henüz işlenmedi)? */
  #ucusta = false;
  /** Kaynakta süren ve kısa kesilmiş iş; `bitti`, kaynak yanıt verince ya da süresi dolunca kesilir. */
  #asili: { readonly oge: Oge; readonly bitti: AbortSignal } | null = null;
  /**
   * Yüklenen (ya da yüklenmekte olan) kaynak katmanı. Pakette yükleme yarıda kalmaz: katman `index.js`in içindedir, `import()` onun üst düzeyini tek adımda çalıştırır. Söz yine de modülde değil bu örnekte durur:
   * katman bir gün betikten ayrılırsa (PDF.js gibi) `import()` onu başlatan bağlamla ölür (`kaynak/pdf.ts` `pdfjsYukle`) ve ölen bekçi öbür kovaları bekletirdi.
   */
  #katman: Promise<KaynakKatmani> | null = null;
  /** Pompa jeton beklerken dolu: çağrılınca bekleme biter ve sıra yeniden seçilir. */
  #uyandir: (() => void) | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      const kayitlar = await ctx.storage.get<unknown>(["devre", "son_kanarya", "son_gonderim", "jeton"]);
      this.#devre = devreKaydiOku(kayitlar.get("devre"));
      this.#sonKanarya = kanaryaKaydiOku(kayitlar.get("son_kanarya"));
      const sonGonderim = kayitlar.get("son_gonderim");
      this.#sonGonderim = typeof sonGonderim === "number" && Number.isFinite(sonGonderim) ? sonGonderim : null;
      if (kayitlar.has("jeton")) this.#jeton = jetonKaydiOku(kayitlar.get("jeton"));
      // Gönderim damgası var, jeton kaydı yok: jeton kovasından önceki sürümün deposu. O sürümün kaç jeton harcadığı bilinmez: kova son gönderimde boşalmış sayılır, oradan dolar.
      else if (kayitlar.has("son_gonderim")) this.#jeton = jetonKaydiOku({ jeton: 0, an: sonGonderim });
    });
  }

  /**
   * Bir kaynak işlemini kova sırasına koyar ve sonucunu döner. Beklenen hiçbir durumda (kaynak hatası, devre, kuyruk dolu, jeton yok,
   * bilinmeyen işlem, iç hata) istisna fırlatmaz; hepsi `CagriSonucu` olur. Yalnız RPC sözleşmesi dışı bir istek (`istek`
   * nesne değil, alanlar eksik ya da yanlış tipte) istisna verebilir. Ayrıca RPC katmanının reddi de çağırana ulaşır (başarısız
   * bir depo yazımından sonra Durable Object'in sıfırlanması, aşırı yük, kod güncellemesi): çağıranlar reddedilen bir
   * `stub.cagir(...)` çağrısını yakalamalıdır.
   * `islem`, kaynağın `islemler` listesinde ya da `"kanarya"` olmalı; kaynağın kovası bu bekçinin kovası olmalıdır.
   */
  async cagir(istek: CagriIstegi): Promise<CagriSonucu> {
    const bekle = ({ oge, sonuc }: Ucus): Promise<CagriSonucu> => {
      if (istek.arsiv_yedekli !== true) {
        oge.yedeksiz = true;
        return sonuc;
      }
      const kisa = new Promise<CagriSonucu>((coz) => void oge.yedekliler.push({ coz, istedi: istek.kisa_bekle === true }));
      this.#asiliysaKes(oge);
      return Promise.race([sonuc, kisa]);
    };
    // Bu noktadan kuyruğa girişe kadar `await` yoktur: kontrol ve sıraya alma bölünmez.
    // Kova denetimi `ctx.id.name`e dayanır (2026 workerd/agents'ta adlı kimlikle alınan Durable Object'te yereldir). Ad doldurulmazsa HER çağrı sessizce `bilinmeyen_islem` olurdu:
    // sabit, metinsiz tek satır yazılır (kaynak/işlem/gövde yazılmaz).
    if (typeof this.ctx.id.name !== "string" || this.ctx.id.name === "") this.#adsizKimlikGunlugu();
    const manifest = Object.hasOwn(this.manifestler.kaynaklar, istek.kaynak) ? this.manifestler.kaynaklar[istek.kaynak] : undefined;
    if (
      manifest === undefined ||
      manifest.kova !== this.ctx.id.name || // çağıran yanlış bekçiyi seçmiş: programlama hatası
      !(istek.islem === KANARYA || manifest.islemler.includes(istek.islem))
    ) {
      return BILINMEYEN_ISLEM;
    }

    const yeni: SiraIsi = { manifest, jeton: jetonAyari(istek.islem, manifest) };
    const enCok = yeni.jeton === null ? Infinity : BEKLEME_AZAMI_MS;
    const sinir = beklemeSiniri(istek, enCok);
    const ucustaki = this.#tekUcus.get(istek.anahtar);
    if (ucustaki !== undefined) {
      // Katılan daha uzun bekleyebiliyorsa iş onun sınırına dek sırada kalır: ilk çağıranın kısa sınırı başkasının isteğini düşürmez.
      const bekleyen = this.#kuyruk.find((k) => k.istek.anahtar === istek.anahtar);
      if (bekleyen !== undefined) bekleyen.sinir = Math.max(bekleyen.sinir, Math.min(this.saat.simdi() - bekleyen.gelis + sinir, enCok));
      return bekle(ucustaki);
    }

    const acan = this.#acikDevre();
    if (acan !== null) return devreden(istek, acan.acan_sebep);
    if (this.#kuyruk.length >= KUYRUK_AZAMI + (this.#ucusta ? 0 : 1)) return KUYRUK_DOLU; // uçuşta istek yokken sırası gelen iş de kuyruktadır
    const gelis = this.saat.simdi();
    if (sinir !== Infinity && tahminiBaslama(this.#kuyruk, yeni, this.#hizDurumu(gelis), gelis) - gelis > sinir) return baslayamadi(yeni);

    let oge!: Oge;
    const sonuc = new Promise<CagriSonucu>((coz) => {
      this.#kuyruk.push((oge = { ...yeni, istek, gelis, sinir, coz, yedekliler: [], yedeksiz: false }));
    });
    const ucus: Ucus = { oge, sonuc };
    this.#tekUcus.set(istek.anahtar, ucus);
    void sonuc.then(() => {
      if (this.#tekUcus.get(istek.anahtar) === ucus) this.#tekUcus.delete(istek.anahtar);
    });
    if (yeni.jeton === null) this.#uyandir?.(); // jeton istemeyen iş, jeton bekleyenin arkasında durmaz
    void this.#pompala();
    return bekle(ucus);
  }

  async durum(): Promise<BekciDurumu> {
    const acan = this.#acikDevre();
    return {
      devre: acan === null ? "kapali" : "acik",
      ...(acan === null ? {} : { acik_kadar: istanbulZamani(acan.acik_kadar_ms) }),
      ...(this.#devre === null ? {} : { acan_sebep: this.#devre.acan_sebep, son_engel_zamani: istanbulZamani(this.#devre.son_engel_ms) }),
      son_kanarya: { ...this.#sonKanarya },
    };
  }

  /**
   * `ad`ın `gun`deki (`YYYY-AA-GG`) payından bir istek ayırır; `false`: o gün `tavan` kadar pay alınmış ya da girdi geçersiz. Ad başına tek kayıt durur, yeni gün eskisinin üstüne yazılır. Gün geri gitmez: gece
   * yarısını geçerken geç ulaşan dünün çağrısı bugünün payından düşer, sayacı sıfırlamaz.
   * Bölünmez: depo okunurken bekçiye başka çağrı ulaşmaz (giriş kapısı), okumayla yazma arasında `await` yoktur. Yazılamazsa istisna çıkar, çağıran isteği göndermez.
   */
  async gunlukPay(ad: string, gun: string, tavan: number): Promise<boolean> {
    if (typeof ad !== "string" || ad === "" || !gunMu(gun) || !Number.isSafeInteger(tavan)) return false;
    const anahtar = `pay:${ad}`;
    const onceki = await this.ctx.storage.get<PayKaydi>(anahtar);
    const kayit = onceki === undefined || onceki.gun < gun ? { gun, sayi: 0 } : onceki;
    if (kayit.sayi >= tavan) return false;
    await this.ctx.storage.put<PayKaydi>(anahtar, { gun: kayit.gun, sayi: kayit.sayi + 1 });
    return true;
  }

  // --- iç ---

  #acikDevre(): DevreKaydi | null {
    return this.#devre !== null && this.saat.simdi() < this.#devre.acik_kadar_ms ? this.#devre : null;
  }

  /** Günlüğe yalnız sabit bir satır yazılır: hata iletisi, yığın, gövde ve sorgu asla. Günlük yazma hatası yutulur. */
  #hataGunlugu(olay: "bekci_ic_hata" | "bekci_katman_yuklenemedi" | "bekci_depo_hatasi" | "bekci_depo_yavas"): void {
    try {
      console.error(JSON.stringify({ olay, kova: this.ctx.id.name }));
    } catch {
      // günlük yazılamadı: yapılacak bir şey yok
    }
  }

  /** `ctx.id.name` boşken yazılan sabit tanılayıcı satır (`{olay:"bekci_kimlik_adi_yok"}`; `kova` anahtarı yoktur, çünkü ad bilinmiyor). */
  #adsizKimlikGunlugu(): void {
    try {
      console.error(JSON.stringify({ olay: "bekci_kimlik_adi_yok" }));
    } catch {
      // günlük yazılamadı: yapılacak bir şey yok
    }
  }

  /**
   * Kaynak katmanı; ilk istemede yüklenir, o sırada gelenler aynı sözü bekler. Hata çağırana çıkar ve saklanmaz: sonraki isteme yeniden dener. (Bir modülün üst düzeyi hata verdiyse çalışma zamanı aynı hatayı
   * isolate boyunca yineler; öyle bir paketi `npm run paket-denetimi` yayından önce yakalar.)
   */
  #kaynakKatmani(): Promise<KaynakKatmani> {
    return (this.#katman ??= this.kaynakKatmaniYukle().catch((hata: unknown) => {
      this.#katman = null;
      throw hata;
    }));
  }

  /** Kuyruğu tek tek boşaltır (eşzamanlılık 1). Bir kovada en çok bir pompa çalışır. */
  async #pompala(): Promise<void> {
    if (this.#pompada) return;
    this.#pompada = true;
    try {
      while (this.#kuyruk.length > 0) {
        let oge = this.#kuyruk[0]!;
        let sonuc: CagriSonucu;
        try {
          oge = await this.#siraBekle();
          sonuc = await this.#isle(oge);
        } catch {
          sonuc = IC_HATA; // pompa asla düşmez ve hiçbir çağıran askıda kalmaz
          this.#hataGunlugu("bekci_ic_hata");
        }
        this.#kuyruktanCikar(oge); // gönderilmeden çözülen iş (açık devre, iç hata) hâlâ kuyruktadır
        this.#ucusta = false;
        oge.coz(sonuc);
      }
    } finally {
      this.#pompada = false;
    }
  }

  /**
   * Sırası gelen işi, gidebileceği an gelince döner (kuyruktan çıkarmaz). Her beklemeden sonra sıra yeniden seçilir; seçim ve bekleme yalnız burada yapılır. Devre açıksa
   * beklenmez: en eski iş döner ve `#isle` onu açan sebeple çözer (devre açılınca kuyruktaki herkes, jeton bekleyen de, böyle hemen çözülür).
   */
  async #siraBekle(): Promise<Oge> {
    for (;;) {
      if (this.#acikDevre() !== null) return this.#kuyruk[0]!;
      const simdi = this.saat.simdi();
      const { is, an } = siradaki(this.#kuyruk, this.#hizDurumu(simdi), simdi);
      if (an <= simdi) return is;
      if (is.jeton === null) await this.saat.bekle(an - simdi);
      else await this.#uyandirilabilirBekle(an - simdi);
    }
  }

  /** `ms` bekler; bu sırada kuyruğa jeton istemeyen iş girerse (`cagir`) erken döner. */
  async #uyandirilabilirBekle(ms: number): Promise<void> {
    const iptal = new AbortController();
    this.#uyandir = () => iptal.abort();
    try {
      await this.saat.bekle(ms, iptal.signal);
    } finally {
      this.#uyandir = null;
    }
  }

  /**
   * Sıralamanın baktığı durum. Saat geriye gittiyse ya da damga ileri tarihliyse (depodaki damgalar `YENIDEN_BASLAMA_PAYI_MS` ileri yazılır) damgalar BELLEKTE şimdiye kırpılır:
   * şimdiden itibaren en çok bir aralık ve bir dolum süresi beklenir, saatin eski yerine gelmesi beklenmez.
   */
  #hizDurumu(simdi: number): HizDurumu {
    if (this.#sonGonderim !== null) this.#sonGonderim = Math.min(this.#sonGonderim, simdi);
    if (this.#jeton !== null) this.#jeton = { ...this.#jeton, an: Math.min(this.#jeton.an, simdi) };
    return { sonGonderim: this.#sonGonderim, jeton: this.#jeton };
  }

  /** İşin arşiv yedeği olan çağıranları daha çok beklemez; iş sürer. `yalnizIsteyen`: kaynağın yanıtsızlığını bekçi görmedi, çağıran söyledi. */
  #kisaKes(oge: Oge, yalnizIsteyen = false): void {
    for (const y of oge.yedekliler) if (y.istedi || !yalnizIsteyen) y.coz(KISA_BEKLENEN);
  }

  /** Uçuştaki `oge`yi asılı sayar; kuyruktaki aynı işlemin süresi dolan işleri de kısa kesilir. */
  #asiliSay(oge: Oge, bitti: AbortSignal): void {
    this.#kisaKes(oge);
    this.#asili = { oge, bitti };
    for (const k of [...this.#kuyruk]) this.#asiliysaKes(k); // kopya: kesilen iş kuyruktan çıkar
  }

  /**
   * `oge` asılı işin kendisiyse hemen, onun arkasındaki aynı işlemse gelişinden `KISA_BEKLEME_MS` sonra kısa kesilir; kuyruktaki işi başka bekleyen yoksa iş de çıkarılır. Jeton isteyen iş kapının jetonunu da
   * bekliyor olabilir: kesilmez. Asılı istek varken pompa `#isle` içinde kaynağın yanıtını bekler, `#siraBekle` bir iş seçiyor olamaz: kuyruktan çıkarma seçimle yarışmaz.
   */
  #asiliysaKes(oge: Oge): void {
    const asili = this.#asili;
    if (asili === null || (oge !== asili.oge && (oge.jeton !== null || yanitsizAnahtari(oge.istek) !== yanitsizAnahtari(asili.oge.istek)))) return;
    const kalan = oge.gelis + KISA_BEKLEME_MS - this.saat.simdi();
    if (kalan > 0) return void this.saat.bekle(kalan, asili.bitti).then(() => this.#asiliysaKes(oge));
    this.#kisaKes(oge);
    if (oge === asili.oge || oge.yedeksiz) return;
    this.#kuyruktanCikar(oge);
    oge.coz(KISA_BEKLENEN);
  }

  #kuyruktanCikar(oge: Oge): void {
    const sira = this.#kuyruk.indexOf(oge);
    if (sira !== -1) this.#kuyruk.splice(sira, 1);
  }

  async #isle(oge: Oge): Promise<CagriSonucu> {
    const { istek, manifest } = oge;
    // Devre sırada beklerken açılmış olabilir: gönderim yapmadan açan sebeple çöz.
    const acan = this.#acikDevre();
    if (acan !== null) return devreden(istek, acan.acan_sebep);
    // Gönderimden önce yüklenir: yüklenemezse jeton harcanmamış, damga yazılmamış olur; kaynağın yanıtı da yükleme hatasına kurban gitmez.
    let katman: KaynakKatmani;
    try {
      katman = await this.#kaynakKatmani();
    } catch {
      this.#hataGunlugu("bekci_katman_yuklenemedi");
      return KATMAN_YUKLENEMEDI;
    }
    const yazmaOncesi = this.saat.simdi(); // yüklemeden sonra: aşağıdaki sınır yüklemenin süresini de kapsar
    // `cagir`daki tahmin öndeki yanıtların süresini ve sonradan gelen jetonsuz işleri bilemez. Sınırını (en çok 45 sn) sırada dolduran işin çağıranı gitmek üzeredir: istek gitmez, jeton harcanmaz, depoya yazılmaz.
    if (yazmaOncesi - oge.gelis > oge.sinir) return baslayamadi(oge);

    // Write-ahead: gönderim damgası (ve harcanan jeton) gönderimden önce, `YENIDEN_BASLAMA_PAYI_MS` ileri tarihli olarak kalıcı yazılır (neden: sabitin
    // açıklaması). `put` üretimde bellek tamponuna yazıp hemen döner; `sync()` yazmanın kalıcı olmasını bekler (çıkış kapısı
    // zaten gönderimi o zamana kadar tutar, ama saat ve damga bunu ancak böyle görür). `put` ya da `sync` başarısızsa istisna
    // pompaya çıkar ve istek GİTMEZ.
    const yazmaOnce: Record<string, unknown> = { son_gonderim: yazmaOncesi + YENIDEN_BASLAMA_PAYI_MS };
    if (oge.jeton !== null) {
      const kalan = harca(this.#jeton, oge.jeton, yazmaOncesi);
      yazmaOnce.jeton = { jeton: kalan.jeton, an: kalan.an + YENIDEN_BASLAMA_PAYI_MS } satisfies JetonDurumu;
    }
    await this.ctx.storage.put(yazmaOnce);
    await this.ctx.storage.sync();
    // Bellekteki damga GERÇEK gönderim zamanıdır: yazma bittikten sonra, gönderimden hemen önce alınır (yazmanın süresi aralıktan sayılmaz).
    const simdi = this.saat.simdi();
    if (simdi - yazmaOncesi >= YENIDEN_BASLAMA_PAYI_MS) {
      // Yazma payı aştı: damga gerçek gönderimi örtmez, istek GİTMEZ. Gerçek bir hata değil, depo yavaş: ayrı sabit satır.
      this.#hataGunlugu("bekci_depo_yavas");
      return IC_HATA;
    }
    // Gönderim anı: iş kuyruktan çıkar, damga ve jeton işlenir. Arada `await` yoktur: yeni gelen işin tahmini bu işi ya kuyrukta ya harcanmış olarak görür.
    this.#kuyruktanCikar(oge);
    this.#ucusta = true;
    this.#sonGonderim = simdi;
    if (oge.jeton !== null) this.#jeton = harca(this.#jeton, oge.jeton, simdi);

    const kanarya = istek.islem === KANARYA;
    console.log(JSON.stringify({ zaman: istanbulZamani(simdi), kova: this.ctx.id.name, kaynak: istek.kaynak, islem: istek.islem, olay: "gonderildi" }));

    const yanitsiz = yanitsizAnahtari(istek);
    const yanitGeldi = new AbortController();
    const bitti = yanitGeldi.signal;
    const isaretli = simdi - (this.#yanitsizlar.get(yanitsiz) ?? -Infinity) < YANITSIZ_SURESI_MS;
    if (isaretli || istek.kisa_bekle === true) {
      void this.saat.bekle(KISA_BEKLEME_MS, bitti).then(() => bitti.aborted || (isaretli ? this.#asiliSay(oge, bitti) : this.#kisaKes(oge, true)));
    }
    // Kanarya gövdesini çağırıcı kendi manifestinden alır; arayanın gövdesinden yalnız yeniden denenecek günün sırası taşınır.
    const { sira } = (istek.govde ?? {}) as { sira?: unknown };
    const { sonuc, retryAfterSn, kaynakRetryAfterSn = null } = await this.kaynakCagir(this.env, istek.kaynak, istek.islem, kanarya ? (Number.isInteger(sira) ? { sira } : {}) : istek.govde, { kisaSure: istek.kisa_sure === true }).finally(() => {
      // Kanarya tek işte birkaç istek atmış olabilir: aralık sonuncusundan sayılır, yoksa sıradaki iş (Resmî Gazete'nin kovasında mevzuat.gov.tr) hemen ardından giderdi.
      if (kanarya) this.#sonGonderim = this.saat.simdi();
      yanitGeldi.abort();
      this.#asili = null;
    });

    if (yanitsizMi(sonuc)) this.#yanitsizlar.set(yanitsiz, this.saat.simdi());
    else this.#yanitsizlar.delete(yanitsiz);
    // Önce bellek (kanarya kaydı ve devre), sonra depo: depo hatası gerçek sonucu değiştirmez ve devrenin açılmasını engellemez.
    const yazilacak: Record<string, unknown> = {};
    if (kanarya) {
      const bitis = this.saat.simdi();
      yazilacak.son_gonderim = bitis;
      const { sonuc: kanaryaKaydi, neden } = kanaryaSonucuNedenli(
        istek.kaynak,
        manifest.kanarya,
        sonuc,
        bitis,
        katman.kanaryaBeklenenAlanlar(istek.kaynak, manifest.kanarya.govde),
      );
      // `bozuk` nedeni (eşik, kayma uyarısı, alan kaybı …) sabit bir koddur; kayıtta da günlükte de durur.
      this.#sonKanarya[istek.kaynak] = neden === null ? kanaryaKaydi : { ...kanaryaKaydi, neden };
      if (neden !== null) console.log(JSON.stringify({ zaman: istanbulZamani(bitis), kova: this.ctx.id.name, kaynak: istek.kaynak, islem: KANARYA, olay: "kanarya_bozuk", neden }));
      yazilacak.son_kanarya = this.#sonKanarya;
    }
    if (!sonuc.tamam) {
      const devre = this.#devreyiAc(istek, manifest, sonuc.sebep, retryAfterSn, kaynakRetryAfterSn);
      if (devre !== null) yazilacak.devre = devre;
      // Kaynak hız sınırı bildirdi: onun sayacı bizimkinden ileride. Yerel kova boşalır, dolum şimdiden başlar.
      if (sonuc.sebep === "hiz_siniri" && (manifest.hiz.jeton ?? null) !== null) yazilacak.jeton = this.#jeton = { jeton: 0, an: this.saat.simdi() };
    }
    await this.#depoyaYaz(yazilacak);
    // N-3: kanarya, kaynağın `Retry-After`'ına uymak için süreyi bilmelidir (devre AÇMAYAN 5xx'te de: `devreSuresiSn` yalnız açan sebeplerde kullanır). Normal çağrıların sonuç biçimi değişmez.
    return kanarya && !sonuc.tamam && retryAfterSn !== null && Number.isFinite(retryAfterSn) && retryAfterSn >= 0 ? { ...sonuc, retryAfterSn } : sonuc;
  }

  /** Sonuç devreyi açıyorsa devreyi BELLEKTE açar, `devre_acildi` satırını yazar ve kaydı döner (depoya yazmak çağıranın işi); açmıyorsa `null`. */
  #devreyiAc(istek: CagriIstegi, manifest: BekciKaynagi, sebep: Sebep, retryAfterSn: number | null, kaynakRetryAfterSn: number | null): DevreKaydi | null {
    const sureSn = devreSuresiSn(sebep, manifest.devre_kesici_sn, retryAfterSn);
    if (sureSn === null) return null;
    const simdi = this.saat.simdi();
    this.#devre = { acan_sebep: sebep, acik_kadar_ms: simdi + sureSn * 1000, son_engel_ms: simdi };
    try {
      console.log(
        JSON.stringify({
          zaman: istanbulZamani(simdi),
          kova: this.ctx.id.name,
          kaynak: istek.kaynak,
          islem: istek.islem,
          olay: "devre_acildi",
          sebep,
          sure_sn: sureSn,
          kaynak_retry_after_sn: kaynakRetryAfterSn,
        }),
      );
    } catch {
      // günlük yazılamadı: devre açık kalır, gerçek sonuç ve kalıcılık etkilenmez
    }
    return this.#devre;
  }

  /** Depo yazma hatası yutulur (günlüğe sabit satır): bellekteki durum geçerlidir, yalnız kalıcılık kaybolabilir. */
  async #depoyaYaz(kayitlar: Record<string, unknown>): Promise<void> {
    if (Object.keys(kayitlar).length === 0) return;
    try {
      await this.ctx.storage.put(kayitlar);
    } catch {
      this.#hataGunlugu("bekci_depo_hatasi");
    }
  }
}
