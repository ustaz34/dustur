// Tam sayım (tasarım 2026-12-23 §6.2; plan 2026-12-24, Görev 2 ve 4): soğuk arşivin bütün kararları bir kez okunur, hangi maddenin hangi sonuçla geçtiği sayılır. İçe aktarma Worker'ında koşar ve elle tetiklenir
// (wrangler.ice-aktarma.jsonc `karar-sayimi`; işletme: docs/kurulum.md §D.4). Sayımın kendisi ve R2 biçimleri `../sayim/`dedir.
//
// ÜÇ İŞ: `say` sürümü sayar ve hiçbir yanıtı değiştirmez, `yayimla` kapının okuyacağı sürümü seçer, `temizle` siler. Son ikisi ve sayımın denetimi `sayim-bitis.ts`tedir.
//
// SAYIMIN ADIMLARI
//   basla     koşullara bakar, `plan.json`u yazar: hangi künye satırları sayılacak.
//   say:<n>   künyeyi kaldığı satırdan `rowid` sırasıyla okur, altıncı ayrı paket başlayınca durur ve bittiği satırı döner. Paketler bir kez iner. Sonuç 64 kovaya bölünüp `parca/<ilk satır>`a yazılır.
//   dizin     parçaların uç uca geldiğini denetler, sayıları toplar; `parcalar.json`, `genel.json.gz`, `ornekler.json`.
//   kova:<00–63>       parçaların aynı kovadaki bölümlerini birleştirir (`sayim-kova.ts`).
//   denetim:<kaynak>   örnek kararları yeniden okur, satırlarını birleşmiş listelerde arar.
//   ozet      sayıların birbirini tuttuğuna bakar, `ozet.json`u yazar: sürüm bitmiştir.
//
// SÜRDÜRME. Parçanın adı ilk satırıdır ve `.json`u `.bin`den sonra yazılır: `.json`u duran parça yeniden sayılmaz. Düşen ya da durdurulan iş aynı yükle, yeni örnek kimliğiyle tetiklenir ve kalanı sayar. Worker'ın işlemci
// sınırı adım başına değil kesintisiz koşu başınadır: uzun işte arada bir adımın düşüp yeniden denenmesi beklenir.
//
// BAŞLAMA. Yüklemenin bittiği KANITLANMADAN başlamaz (`yuklemeBitmisOlmali`): durum kaydının olmaması, okunamaması ya da tanınmaması da engeldir. Yarım arşivin sayımı tam gibi görünürdü.
//
// AYNI KARAR İKİ KEZ SAYILMAZ: karar künyesiyle sayılır, künye satırı tek parçadadır. Künyeleri dağılmış paket birden çok adımda iner; o zaman öbür adımın kararları burada `kunyesiz_uye` görünür.
//
// YER. Baştan yer ayrılmaz, yalnız yetip yetmeyeceğine bakılır; her yazım kendi baytını ayırır (`yaz`). Bu yüzden iş her an durdurulabilir: R2'de duran her nesne sayaçtadır.
//
// D1'e yalnız kota sayaçları yazılır. Günlükte yalnız sayılar ve sürüm adı vardır; adım sonuçlarında ayrıca kaynak adları ve kaynakların ilk ve son günü. Karar kimliği yalnız iki sonuçta çıkar: denetimin farklı bulduğu
// kararlar ve özetin `son_kimlik`i. Sayan adımlar planı bu yüzden R2'den okur.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import type { NonRetryableError } from "cloudflare:workflows";

import type { Env } from "../../env";
import { sha256Hex } from "../../ozet";
import { istanbulZamani, Tarih } from "../../tipler";
import { arsivBaglami, type ArsivBaglami } from "../baglam";
import { kotaDurumu } from "../kota";
import { OkumaKotasiDolu, okumaKotasiyla } from "../okuma-kotasi";
import { ArsivPaketHatasi, PaketYazici, uyeCoz } from "../paket";
import { r2KotasiylaYaz } from "../r2-kotasi";
import { kararKaydi, type KararKaydi } from "../sayim/karar-kaydi";
import {
  BICIM_SURUMU,
  KOVA_SAYISI,
  kovalaraBol,
  parcaAdi,
  SAYIM_SURUMU,
  SURUM_KALIBI,
  surumYolu,
  type AcilmamaNedeni,
  type DenetimOrnegi,
  type GuncelSurum,
  type Kaynaklar,
  type ParcaKaydi,
  type SurumOzeti,
  type SurumPlani,
} from "../sayim/surum";
import { bosSayim, sayimaEkle, sayimYaz, turToplamlari } from "../sayim/toplama";
import { gunluk } from "../sicak-depo";
import type { SogukKunye } from "../tipler";
import { ICE_AKTARMA_DURUM_ADI } from "./korpus";
import { denetimAdimi, ozetAdimi, silAdimi, yayimlaAdimi, type DenetimSonucu } from "./sayim-bitis";
import { ac, hazirKova, jsonCoz, kalici, KOVA_SURUMU, kovaAdimi, type KovaSonucu } from "./sayim-kova";

/** `bas`/`son`: sayılacak ilk ve son künye satırı, yalnız kanaryada. `taban`: kararları yeniden okunmadan katılan, bitmiş sürüm; `bas` ile birlikte verilmez. */
export type KararSayimiYuku =
  | { is: "say"; surum: string; taban?: string; bas?: number; son?: number }
  | { is: "yayimla"; surum: string | null }
  | { is: "temizle"; surum: string; kapsam: "ara" | "surum" };

const ADIM_PAKETI = 5;
/** Beş Yargıtay paketinin künyeleri (≈ 11 bin) ile boşa okunan son sayfa; gerçek okumayla uzlaştırılır. */
const ADIM_OKUMA_TAHMINI = 13_000;
/** Bitmeyen işe karşı: tam sayım ≈ 1.150 adımdır. */
const ADIM_TAVANI = 3_000;
/** Künye satırı başına aranan boş yer (bayt): ara parçalar, kovalar ve dizinler birlikte. */
const SATIR_YERI = 75;
/** Denetim örneği, kaynak başına en çok karar: tam sayımın parçasında; sürümde (tabanlıysa tabandan ve ekten ayrı ayrı). */
const PARCA_ORNEGI = 60;
const SURUM_ORNEGI = 200;

const KISA: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" }, timeout: "5 minutes" };
/** Sayım, kova ve denetim. İşlemci sınırında düşen adım yeni bütçeyle başlar; süre en ağır kovanın ≈ 32 bin aralık okumasına yeter. */
const AGIR: WorkflowStepConfig = { retries: { limit: 5, delay: "10 seconds", backoff: "constant" }, timeout: "15 minutes" };
const DIZIN: WorkflowStepConfig = { retries: { limit: 3, delay: "30 seconds", backoff: "exponential" }, timeout: "15 minutes" };

// --- yük ------------------------------------------------------------------------------------------------------------------

/** İşlerin alanları. Tanınmayan alan reddedilir: yanlış yazılmış `son` ya da `taban` bütün arşivi saydırırdı. */
const YUK_ALANLARI: ReadonlyMap<unknown, readonly string[]> = new Map([
  ["say", ["is", "surum", "taban", "bas", "son"]],
  ["yayimla", ["is", "surum"]],
  ["temizle", ["is", "surum", "kapsam"]],
]);

/** @throws {NonRetryableError} `yuk_gecersiz: <alan>` */
export function yukuCoz(yuk: unknown): KararSayimiYuku {
  const gecersiz = (alan: string): NonRetryableError => kalici(`yuk_gecersiz: ${alan}`);
  if (typeof yuk !== "object" || yuk === null || Array.isArray(yuk)) throw gecersiz("yuk");
  const y = yuk as Record<string, unknown>;
  const alanlar = YUK_ALANLARI.get(y.is);
  if (alanlar === undefined) throw gecersiz("is");
  if (Object.keys(y).some((ad) => !alanlar.includes(ad))) throw gecersiz("alan");
  const surumMu = (x: unknown): x is string => typeof x === "string" && SURUM_KALIBI.test(x);
  const { surum, taban, bas, son, kapsam } = y;
  if (y.is === "yayimla" && surum === null) return { is: "yayimla", surum };
  if (!surumMu(surum)) throw gecersiz("surum");
  if (y.is === "yayimla") return { is: "yayimla", surum };
  if (y.is === "temizle") {
    if (kapsam !== "ara" && kapsam !== "surum") throw gecersiz("kapsam");
    return { is: "temizle", surum, kapsam };
  }
  if (taban !== undefined && (!surumMu(taban) || taban === surum || bas !== undefined)) throw gecersiz("taban");
  const satirMi = (x: unknown): x is number | undefined => x === undefined || (typeof x === "number" && Number.isSafeInteger(x) && x >= 1);
  if (!satirMi(bas) || !satirMi(son) || (bas ?? 1) > (son ?? Infinity)) throw gecersiz("aralik");
  return { is: "say", surum, ...(taban === undefined ? {} : { taban }), ...(bas === undefined ? {} : { bas }), ...(son === undefined ? {} : { son }) };
}

// --- R2 -------------------------------------------------------------------------------------------------------------------

/** R2'ye kotayla ve koşullu yazar; nesne varsa boyu aynı olmalıdır (yeniden koşan adım aynı baytı üretir). Döndürdüğü: bayt. @throws kalıcı `r2_kotasi_dolu`, `nesne_farkli`. */
export async function yaz(ab: ArsivBaglami, anahtar: string, bayt: Uint8Array, tur: "application/json" | "application/gzip" | "application/octet-stream"): Promise<number> {
  const kova = ab.env.ARSIV_PAKET;
  const sonuc = await r2KotasiylaYaz({
    db: ab.env.ARSIV_SICAK,
    simdi: ab.saat(),
    bayt: bayt.byteLength,
    yaz: async () => (await kova.put(anahtar, bayt, { httpMetadata: { contentType: tur }, onlyIf: { etagDoesNotMatch: "*" } })) !== null,
    nesneVar: async () => (await kova.head(anahtar)) !== null,
    iadeHatasi: () => gunluk(ab, "karar_sayimi_iade_hatasi", { bayt: bayt.byteLength }),
  });
  if (sonuc === "kota_dolu") throw kalici("r2_kotasi_dolu");
  if (sonuc === "var" && (await kova.head(anahtar))?.size !== bayt.byteLength) throw kalici("nesne_farkli");
  return bayt.byteLength;
}
export const jsonYaz = (ab: ArsivBaglami, anahtar: string, deger: unknown): Promise<number> => yaz(ab, anahtar, new TextEncoder().encode(JSON.stringify(deger)), "application/json");

/** Sürümün JSON nesnesi ve boyu; yoksa `null`. @throws kalıcı `nesne_bozuk` (ağ hatası olduğu gibi yayılır, adım yeniden denenir) */
export async function jsonOku<T>(ab: ArsivBaglami, surum: string, ad: string): Promise<{ deger: T; boy: number } | null> {
  const nesne = await ab.env.ARSIV_PAKET.get(surumYolu(surum, ad));
  if (nesne === null) return null;
  const metin = await nesne.text();
  try {
    return { deger: JSON.parse(metin) as T, boy: nesne.size };
  } catch {
    throw kalici(`nesne_bozuk: ${ad}`); // JSON hatasının iletisi içerikten parça taşır
  }
}

// --- başlama --------------------------------------------------------------------------------------------------------------

/** Yükleme neden bitmiş sayılmıyor; bitmişse `null`. Kayıttaki değer iletiye geçmez. */
async function yuklemeEngeli(ab: ArsivBaglami): Promise<string | null> {
  const satir = await ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ICE_AKTARMA_DURUM_ADI).first<{ deger_json: string }>();
  if (satir === null) return "kayit_yok";
  let durum: unknown;
  try {
    durum = (JSON.parse(satir.deger_json) as { durum?: unknown } | null)?.durum;
  } catch {
    return "kayit_bozuk";
  }
  if (typeof durum !== "string") return "kayit_bozuk";
  if (durum === "calisiyor" || durum === "beklemede:kota") return durum;
  if (durum.startsWith("durdu:")) return "durdu";
  if (durum !== "tamam" && durum !== "tamam_uyarili") return "taninmayan";
  // Durum satırı bütün yükleme örneklerinin ortağıdır: biri kotayı beklerken bir başkası biterse `tamam` yazar. Bekleyenin dosyası yarımdır.
  const yarim = await ab.env.ARSIV_SOGUK.prepare("SELECT 1 AS var FROM ice_aktarma WHERE tamam <> 1 LIMIT 1").first();
  return yarim === null ? null : "dosya_yarim";
}

async function yuklemeBitmisOlmali(ab: ArsivBaglami): Promise<void> {
  const engel = await yuklemeEngeli(ab);
  if (engel !== null) throw kalici(`yukleme_suruyor: ${engel}`);
}

/** Yüklenmesi bitmiş dosya. Hiç açılmamış dosyanın kaydı yoktur ve hiçbir denetim onu görmez: sayıyı işletmen beklediğiyle karşılaştırır (docs/kurulum.md §D.4). */
async function bitenDosya(ab: ArsivBaglami): Promise<number> {
  return (await ab.env.ARSIV_SOGUK.prepare("SELECT COUNT(*) AS n FROM ice_aktarma WHERE tamam = 1").first<{ n: number }>())?.n ?? 0;
}

/** Verilen satır, verilmezse tablonun son satırı. */
async function satirOku(ab: ArsivBaglami, rowid?: number): Promise<{ rowid: number; corpus_id: string } | null> {
  const db = ab.env.ARSIV_SOGUK;
  const sorgu =
    rowid === undefined ? db.prepare("SELECT rowid, corpus_id FROM kunye WHERE rowid = (SELECT MAX(rowid) FROM kunye)") : db.prepare("SELECT rowid, corpus_id FROM kunye WHERE rowid = ?1").bind(rowid);
  return await sorgu.first<{ rowid: number; corpus_id: string }>();
}

/** Üstüne eklenecek sürümün özeti: bitmiş, bu kodla sayılıp birleştirilmiş ve son satırı yerinde olmalıdır. Eski kodun kovasındaki yanlış dağılım yeni sürüme taşınırdı, denetim onu görmez. */
async function tabanOku(ab: ArsivBaglami, taban: string): Promise<SurumOzeti> {
  const ozet = (await jsonOku<SurumOzeti | null>(ab, taban, "ozet.json"))?.deger ?? null;
  const tutuyor =
    ozet !== null &&
    ozet.surum === taban &&
    ozet.durum === "tamam" &&
    ozet.sayim_surumu === SAYIM_SURUMU &&
    ozet.bicim === BICIM_SURUMU &&
    ozet.kova_surumu === KOVA_SURUMU &&
    Number.isSafeInteger(ozet.son) &&
    (await satirOku(ab, ozet.son))?.corpus_id === ozet.son_kimlik;
  if (!tutuyor) throw kalici("taban_tutmuyor");
  return ozet;
}

/**
 * Sayılacak satırları belirler ve `plan.json`u yazar. Aynı yükle yeniden gelen iş R2'deki planla sürer: arada yüklenen karar o sürüme girmez.
 * Özeti yazılmış sürüm bitmiştir, yeniden sayılmaz: ara parçaları silindiyse aynı yük bütün paketleri baştan okurdu.
 * @throws kalıcı `yukleme_suruyor`, `surum_var`, `taban_tutmuyor`, `satir_yok`, `surum_kullanilmis`, `yer_yok`
 */
export async function baslaAdimi(ab: ArsivBaglami, y: Extract<KararSayimiYuku, { is: "say" }>): Promise<SurumPlani> {
  await yuklemeBitmisOlmali(ab);
  if ((await ab.env.ARSIV_PAKET.head(surumYolu(y.surum, "ozet.json"))) !== null) throw kalici("surum_var");
  const taban = y.taban === undefined ? null : await tabanOku(ab, y.taban);
  const sonSatir = await satirOku(ab, y.son);
  const bas = taban === null ? (y.bas ?? 1) : taban.son + 1;
  if (sonSatir === null || bas > sonSatir.rowid) throw kalici("satir_yok");
  const plan: SurumPlani = {
    surum: y.surum,
    bicim: BICIM_SURUMU,
    sayim_surumu: SAYIM_SURUMU,
    taban: y.taban ?? null,
    bas,
    son: sonSatir.rowid,
    son_kimlik: sonSatir.corpus_id,
    kismi: y.bas !== undefined || y.son !== undefined || taban?.kismi === true,
    baslangic: istanbulZamani(ab.saat()),
  };
  const oku = async (): Promise<SurumPlani | null> => (await jsonOku<SurumPlani>(ab, y.surum, "plan.json"))?.deger ?? null;
  let duran = await oku();
  if (duran === null) {
    const { tavan, kullanilan } = (await kotaDurumu(ab.env.ARSIV_SICAK, ab.saat())).r2_bayt;
    const gereken = (plan.son - bas + 1) * SATIR_YERI + (taban === null ? 0 : taban.bayt.kova + taban.bayt.dizin);
    if (tavan - kullanilan < gereken) throw kalici("yer_yok");
    await jsonYaz(ab, surumYolu(y.surum, "plan.json"), plan);
    duran = await oku(); // aynı anda başlayan örnek önce yazmış olabilir
  }
  const ayni = (["surum", "bicim", "sayim_surumu", "taban", "bas", "kismi"] as const).every((alan) => duran?.[alan] === plan[alan]);
  // Son satırı yük söylemediyse tam sayımda plandaki geçerlidir; kısmi sürümde yük onu söylemiş de olabilir, ayırt edilemez.
  if (duran === null || !ayni || (duran.son !== plan.son && (plan.kismi || y.son !== undefined))) throw kalici("surum_kullanilmis");
  return duran;
}

/** Süren işin planı. Worker iş sürerken yeni kurallarla dağıtıldıysa iş durur: iki kuralın sayımı toplanmaz. */
async function planOku(ab: ArsivBaglami, surum: string): Promise<SurumPlani> {
  const plan = (await jsonOku<SurumPlani>(ab, surum, "plan.json"))?.deger;
  if (plan?.sayim_surumu !== SAYIM_SURUMU || plan.bicim !== BICIM_SURUMU) throw kalici("surum_kullanilmis");
  return plan;
}

// --- sayım ----------------------------------------------------------------------------------------------------------------

const KUNYE_SAYFASI = 2_000;
const KUNYE_SQL = `SELECT rowid, corpus_id, source, daire, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256 FROM kunye WHERE rowid >= ?1 AND rowid <= ?2 ORDER BY rowid LIMIT ${KUNYE_SAYFASI}`;

type KunyeSatiri = SogukKunye & { rowid: number };

/** `bas`tan başlayarak en çok `ADIM_PAKETI` ayrı paketin künyeleri, sırayla. */
async function kunyeleriOku(ab: ArsivBaglami, bas: number, planSonu: number): Promise<KunyeSatiri[]> {
  const sorgu = ab.env.ARSIV_SOGUK.prepare(KUNYE_SQL);
  const is = async (): Promise<{ kunyeler: KunyeSatiri[]; meta: { rows_read: number } }> => {
    const meta = { rows_read: 0 };
    const kunyeler: KunyeSatiri[] = [];
    const paketler = new Set<string>();
    for (let sira = bas; sira <= planSonu; ) {
      const r = await sorgu.bind(sira, planSonu).all<KunyeSatiri>();
      meta.rows_read += r.meta.rows_read;
      for (const k of r.results) {
        if (!paketler.has(k.paket) && paketler.size === ADIM_PAKETI) return { kunyeler, meta };
        paketler.add(k.paket);
        kunyeler.push(k);
      }
      if (r.results.length < KUNYE_SAYFASI) break;
      sira = r.results.at(-1)!.rowid + 1;
    }
    if (kunyeler.at(-1)?.rowid !== planSonu) throw kalici("kunye_degisti"); // plandaki son satır artık yok
    return { kunyeler, meta };
  };
  try {
    return (await okumaKotasiyla(ab, ADIM_OKUMA_TAHMINI, is)).kunyeler;
  } catch (hata) {
    throw hata instanceof OkumaKotasiDolu ? kalici("okuma_kotasi_dolu") : hata;
  }
}

const yeriGecerli = ({ ofset, uzunluk }: SogukKunye, boy: number): boolean =>
  Number.isSafeInteger(ofset) && Number.isSafeInteger(uzunluk) && ofset >= 0 && ofset + uzunluk <= boy;

async function uyeyiDene(bayt: Uint8Array): Promise<string | null> {
  try {
    return await uyeCoz(bayt);
  } catch (hata) {
    if (hata instanceof ArsivPaketHatasi) return null;
    throw hata;
  }
}

async function karariOku(paket: Uint8Array, k: SogukKunye): Promise<KararKaydi | AcilmamaNedeni> {
  const metin = yeriGecerli(k, paket.byteLength) ? await uyeyiDene(paket.subarray(k.ofset, k.ofset + k.uzunluk)) : null;
  if (metin === null) return "uye_bozuk";
  if ((await sha256Hex(metin)) !== k.raw_sha256) return "ozet_uyusmuyor";
  try {
    return kararKaydi(k, metin);
  } catch {
    return "kayit_cikarilamadi"; // tek karar bütün işi düşürmesin; kimliği parçanın kaydındadır
  }
}

/** Boşlukta denenen en uzak üye başı: aradaki baytlar rastlantıyla başlığa benzeyebilir, ama iki kez üst üste benzemesi beklenmez. */
const BASLIK_DENEMESI = 2;

/** Künyelerin örtmediği baytlarda açılan üyeler. Üyeler bitişik olabilir ve boyları bilinmez: gzip başlığı aranır, bir başlıktan sonrakine kadar açılır. */
async function kunyesizleriSay(paket: Uint8Array, kunyeler: readonly SogukKunye[]): Promise<{ uye: number; acilmayan_bayt: number }> {
  const c = { uye: 0, acilmayan_bayt: 0 };
  let yer = 0;
  for (const { ofset, uzunluk } of [...kunyeler.filter((k) => yeriGecerli(k, paket.byteLength)).sort((a, b) => a.ofset - b.ofset), { ofset: paket.byteLength, uzunluk: 0 }]) {
    const bosluk = paket.subarray(yer, Math.max(yer, ofset));
    yer = Math.max(yer, ofset + uzunluk);
    c.acilmayan_bayt += bosluk.byteLength;
    const baslar: number[] = [];
    for (let i = bosluk.indexOf(0x1f); i >= 0; i = bosluk.indexOf(0x1f, i + 1)) if (bosluk[i + 1] === 0x8b && bosluk[i + 2] === 8 && bosluk[i + 3] === 0) baslar.push(i);
    baslar.push(bosluk.byteLength);
    for (let i = 0; i < baslar.length - 1; ) {
      const [bas, ...sonlar] = baslar.slice(i, i + 1 + BASLIK_DENEMESI) as [number, ...number[]];
      let n = 0;
      while (n < sonlar.length && (await uyeyiDene(bosluk.subarray(bas, sonlar[n]))) === null) n++;
      if (n < sonlar.length) {
        c.uye++;
        c.acilmayan_bayt -= sonlar[n]! - bas;
        i += n + 1;
      } else i++;
    }
  }
  return c;
}

const bosNedenler = (): Record<AcilmamaNedeni, number> => ({ paket_yok: 0, uye_bozuk: 0, ozet_uyusmuyor: 0, kayit_cikarilamadi: 0 });
const topla = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

/** Kaynağın sayısı ve tarihleri `hedef`e eklenir. */
function kaynagaEkle(hedef: Kaynaklar, ad: string, x: Kaynaklar[string]): void {
  const k = (hedef[ad] ??= { adet: 0, en_eski: null, en_yeni: null });
  k.adet += x.adet;
  if (x.en_eski !== null && (k.en_eski === null || x.en_eski < k.en_eski)) k.en_eski = x.en_eski;
  if (x.en_yeni !== null && (k.en_yeni === null || x.en_yeni > k.en_yeni)) k.en_yeni = x.en_yeni;
}

/** Kaynak (`corpus_id`nin öneki) başına sırası en küçük `adet` örnek; kaynak ve sıra düzeninde. */
function ornekSec(l: readonly DenetimOrnegi[], adet: number): DenetimOrnegi[] {
  const kaynaklar = new Map<string, DenetimOrnegi[]>();
  for (const o of l) {
    const ad = o.corpus_id.slice(0, o.corpus_id.indexOf(":"));
    const k = kaynaklar.get(ad);
    if (k === undefined) kaynaklar.set(ad, [o]);
    else k.push(o);
  }
  return [...kaynaklar].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([, k]) => k.sort((a, b) => (a.sira < b.sira ? -1 : 1)).slice(0, adet));
}

/** `son`: sayılan son satır; sonraki parça bir sonrakinden başlar. `bayt`: parçanın iki nesnesi. */
export type SayAdimiSonucu = { bas: number; son: number; kunye_satiri: number; islenen: number; bayt: number };

type Parca = { deger: ParcaKaydi; boy: number };
const parcaOku = (ab: ArsivBaglami, surum: string, bas: number): Promise<Parca | null> => jsonOku<ParcaKaydi>(ab, surum, parcaAdi(bas, "json"));
const parcaBayti = ({ deger, boy }: Parca): number => topla(deger.bolum) + boy;

/**
 * `bas`tan başlayan parçayı sayar ve yazar; hazırsa yalnız özetini döner.
 * @throws kalıcı `okuma_kotasi_dolu`, `kunye_degisti`, `r2_kotasi_dolu`, `nesne_farkli`
 */
export async function sayAdimi(ab: ArsivBaglami, plan: SurumPlani, bas: number): Promise<SayAdimiSonucu> {
  const hazir = await parcaOku(ab, plan.surum, bas);
  if (hazir !== null) {
    const { son, kunye_satiri, islenen } = hazir.deger;
    return { bas, son, kunye_satiri, islenen, bayt: parcaBayti(hazir) };
  }

  const kunyeler = await kunyeleriOku(ab, bas, plan.son);
  const son = kunyeler.at(-1)!.rowid;
  const gruplar = new Map<string, KunyeSatiri[]>();
  const kaynaklar: Kaynaklar = {};
  const bugun = plan.baslangic.slice(0, 10);
  for (const k of kunyeler) {
    const grup = gruplar.get(k.paket);
    if (grup === undefined) gruplar.set(k.paket, [k]);
    else grup.push(k);
    const tarih = Tarih.safeParse(k.karar_tarihi).success && k.karar_tarihi! <= bugun ? k.karar_tarihi : null; // gelecekteki tarih yazım hatasıdır
    kaynagaEkle(kaynaklar, k.source, { adet: 1, en_eski: tarih, en_yeni: tarih });
  }
  // Sürümün iki ucundaki paketin öbür künyeleri aralığın dışında kalmış olabilir: künyesiz üye oralarda aranmaz.
  const uctaki = new Set([bas === plan.bas ? kunyeler[0]!.paket : null, son === plan.son ? kunyeler.at(-1)!.paket : null]);

  const s = bosSayim();
  const nedenler = bosNedenler();
  const acilamayan: string[] = [];
  const ornekler: DenetimOrnegi[] = [];
  const c = { kunyesiz_uye: 0, acilmayan_bosluk_bayt: 0, okunan_bayt: 0 };
  for (const [paket, grup] of gruplar) {
    const nesne = await ab.env.ARSIV_PAKET.get(paket);
    if (nesne === null) {
      nedenler.paket_yok += grup.length;
      for (const k of grup) acilamayan.push(k.corpus_id);
      continue;
    }
    const bayt = new Uint8Array(await nesne.arrayBuffer());
    c.okunan_bayt += bayt.byteLength;
    for (const k of grup) {
      const kayit = await karariOku(bayt, k);
      if (typeof kayit === "string") {
        nedenler[kayit]++;
        acilamayan.push(k.corpus_id);
        continue;
      }
      sayimaEkle(s, k.corpus_id, kayit);
      ornekler.push({ sira: await sha256Hex(`${plan.surum}:${k.corpus_id}`), corpus_id: k.corpus_id });
    }
    if (!uctaki.has(paket)) {
      const { uye, acilmayan_bayt } = await kunyesizleriSay(bayt, grup);
      c.kunyesiz_uye += uye;
      c.acilmayan_bosluk_bayt += acilmayan_bayt;
    }
  }

  const yazici = new PaketYazici();
  const bolum: number[] = [];
  for (const metin of kovalaraBol(s)) bolum.push((await yazici.ekle(metin)).uzunluk);
  const kayit: ParcaKaydi = {
    bas,
    son,
    paket: gruplar.size,
    kunye_satiri: kunyeler.length,
    islenen: s.islenen,
    nedenler,
    acilamayan,
    ...c,
    kaynaklar,
    sayaclar: s.sayaclar,
    genel: [...s.genel],
    liste_cifti: topla([...s.liste.values()].map((l) => l.length)),
    bolum,
    ornekler: ornekSec(ornekler, plan.taban === null ? PARCA_ORNEGI : SURUM_ORNEGI), // ek birkaç parça olabilir
  };
  // `.json` sonra: varsa parça bütündür.
  const bin = await yaz(ab, surumYolu(plan.surum, parcaAdi(bas, "bin")), yazici.bitir(), "application/octet-stream");
  const json = await jsonYaz(ab, surumYolu(plan.surum, parcaAdi(bas, "json")), kayit);
  gunluk(ab, "karar_sayimi_adim", { surum: plan.surum, bas, son, paket: kayit.paket, kunye_satiri: kayit.kunye_satiri, islenen: kayit.islenen, acilamayan: acilamayan.length, kunyesiz_uye: c.kunyesiz_uye });
  return { bas, son, kunye_satiri: kayit.kunye_satiri, islenen: kayit.islenen, bayt: bin + json };
}

// --- dizin ----------------------------------------------------------------------------------------------------------------

/** Tabanlı sürümde tabanın kararları da içindedir; `okunan_bayt` ve `parca_bayt` (parçaların iki nesnesi) yalnız bu işindir. */
export type DizinSonucu = Pick<
  SurumOzeti,
  "kunye_satiri" | "islenen" | "acilamayan" | "nedenler" | "kunyesiz_uye" | "paket" | "kaynaklar" | "sayaclar" | "liste_cifti" | "tur_toplamlari" | "ilk_derece_tur_toplamlari"
> & { okunan_bayt: number; parca_bayt: number };

/** Tabanın maddesiz dağılımı ve denetim örnekleri. */
async function tabanEkleri(ab: ArsivBaglami, taban: string): Promise<{ genel: [string, number][]; ornekler: DenetimOrnegi[] }> {
  const nesne = await ab.env.ARSIV_PAKET.get(surumYolu(taban, "genel.json.gz"));
  const ornekler = await jsonOku<DenetimOrnegi[]>(ab, taban, "ornekler.json");
  if (nesne === null || ornekler === null) throw kalici("taban_tutmuyor");
  const metin = await ac(new Uint8Array(await nesne.arrayBuffer()), "taban_tutmuyor");
  const satirlar = metin.split("\n").filter((x) => x !== "").map((x) => jsonCoz(x, "taban_tutmuyor") as unknown[]);
  return { genel: satirlar.map((x) => [JSON.stringify(x.slice(0, -1)), x.at(-1) as number]), ornekler: ornekler.deger };
}

/** Maddesiz dağılımı yazar. Duran nesnenin açılmış içeriğine bakılır: gzip çıktısının boyu çalışma zamanına göre değişebilir, aynı içerik sürdürülen işi durdurmaz. @throws kalıcı `nesne_farkli` */
async function geneliYaz(ab: ArsivBaglami, surum: string, metin: string): Promise<void> {
  const anahtar = surumYolu(surum, "genel.json.gz");
  const duran = await ab.env.ARSIV_PAKET.get(anahtar);
  if (duran !== null) {
    if ((await ac(new Uint8Array(await duran.arrayBuffer()), "nesne_farkli")) !== metin) throw kalici("nesne_farkli");
    return;
  }
  const yazici = new PaketYazici();
  await yazici.ekle(metin);
  await yaz(ab, anahtar, yazici.bitir(), "application/gzip");
}

/**
 * Parçaları (`baslar`: ilk satırları, sırayla) toplar ve kovaları birleştirecek adımların okuyacağı dizini yazar.
 * @throws kalıcı `parca_eksik` (parçalar planın ilk satırından son satırına uç uca gelmiyor), `taban_tutmuyor`, `toplam_tutmuyor`, `nesne_farkli`
 */
export async function dizinAdimi(ab: ArsivBaglami, plan: SurumPlani, baslar: readonly number[]): Promise<DizinSonucu> {
  const genel = new Map<string, number>();
  const { sayaclar } = bosSayim();
  const c = { kunye_satiri: 0, islenen: 0, nedenler: bosNedenler(), kunyesiz_uye: 0, paket: 0, kaynaklar: {} as Kaynaklar, liste_cifti: 0 };
  let ornekler: DenetimOrnegi[] = [];
  const ekle = (x: typeof c & Pick<ParcaKaydi, "sayaclar">, ek: Pick<ParcaKaydi, "genel" | "ornekler">): void => {
    for (const ad of ["kunye_satiri", "islenen", "kunyesiz_uye", "paket", "liste_cifti"] as const) c[ad] += x[ad];
    for (const ad of Object.keys(c.nedenler) as AcilmamaNedeni[]) c.nedenler[ad] += x.nedenler[ad];
    for (const ad of Object.keys(sayaclar) as (keyof typeof sayaclar)[]) sayaclar[ad] += x.sayaclar[ad];
    for (const [ad, k] of Object.entries(x.kaynaklar)) kaynagaEkle(c.kaynaklar, ad, k);
    for (const [anahtar, n] of ek.genel) genel.set(anahtar, (genel.get(anahtar) ?? 0) + n);
    ornekler = ornekSec([...ornekler, ...ek.ornekler], SURUM_ORNEGI);
  };

  if (plan.taban !== null) ekle(await tabanOku(ab, plan.taban), await tabanEkleri(ab, plan.taban));
  // Ekin örnekleri ayrı seçilir: birlikte seçilseydi büyük tabanın yanında ekten birkaç karar düşerdi, onlar da denetlenmemiş olurdu.
  const tabandan = ornekler.map(({ sira, corpus_id }) => ({ sira, corpus_id }));
  ornekler = [];
  const parcalar: Pick<ParcaKaydi, "bas" | "bolum">[] = [];
  let siradaki = plan.bas;
  let okunan_bayt = 0;
  let parca_bayt = 0;
  for (const bas of baslar) {
    const parca = bas === siradaki ? await parcaOku(ab, plan.surum, bas) : null;
    if (parca === null || parca.deger.bas !== bas) throw kalici("parca_eksik");
    ekle(parca.deger, parca.deger);
    parcalar.push({ bas, bolum: parca.deger.bolum });
    okunan_bayt += parca.deger.okunan_bayt;
    parca_bayt += parcaBayti(parca);
    siradaki = parca.deger.son + 1;
  }
  if (siradaki !== plan.son + 1) throw kalici("parca_eksik");
  if (topla([...genel.values()]) !== c.islenen) throw kalici("toplam_tutmuyor");

  const s = { ...bosSayim(), genel };
  await geneliYaz(ab, plan.surum, sayimYaz(s).genel);
  await jsonYaz(ab, surumYolu(plan.surum, "ornekler.json"), plan.taban === null ? ornekler : [...tabandan, ...ornekler.map((o) => ({ ...o, ek: true }))] satisfies DenetimOrnegi[]);
  await jsonYaz(ab, surumYolu(plan.surum, "parcalar.json"), parcalar);
  const { kararlar, ilk_derece } = turToplamlari(s);
  return { ...c, acilamayan: topla(Object.values(c.nedenler)), sayaclar, tur_toplamlari: kararlar, ilk_derece_tur_toplamlari: ilk_derece, okunan_bayt, parca_bayt };
}

// --- iş -------------------------------------------------------------------------------------------------------------------

type SayYuku = Extract<KararSayimiYuku, { is: "say" }>;

/** Sayım işinin `basla`dan `dizin`e kadar olan adımları. `adimTavani`yı yalnız testler verir. */
export async function parcalariSay(ab: ArsivBaglami, step: WorkflowStep, yuk: SayYuku, adimTavani = ADIM_TAVANI): Promise<DizinSonucu> {
  const { surum } = yuk;
  const { bas: ilk, son } = await step.do("basla", KISA, async () => {
    const plan = await baslaAdimi(ab, yuk);
    return { bas: plan.bas, son: plan.son, biten_dosya: await bitenDosya(ab) };
  });
  const baslar: number[] = [];
  for (let sira = ilk; sira <= son; ) {
    if (baslar.length === adimTavani) throw kalici("cok_adim");
    const bas = sira;
    const s = await step.do(`say:${baslar.length}`, AGIR, async () => await sayAdimi(ab, await planOku(ab, surum), bas));
    baslar.push(bas);
    sira = s.son + 1;
  }
  return await step.do("dizin", DIZIN, async () => await dizinAdimi(ab, await planOku(ab, surum), baslar));
}

async function surumuSay(ab: ArsivBaglami, step: WorkflowStep, yuk: SayYuku): Promise<SurumOzeti> {
  const { surum } = yuk;
  const dizin = await parcalariSay(ab, step, yuk);
  const kovaYaz = (anahtar: string, bayt: Uint8Array): Promise<number> => yaz(ab, anahtar, bayt, anahtar.endsWith(".gz") ? "application/gzip" : "application/octet-stream");
  const kovalar: KovaSonucu[] = [];
  for (let kova = 0; kova < KOVA_SAYISI; kova++) {
    const is = async (): Promise<KovaSonucu> => {
      const { taban } = await planOku(ab, surum);
      return (await hazirKova(ab, surum, kova)) ?? (await kovaAdimi(ab, { surum, taban, kova }, { yaz: kovaYaz }));
    };
    kovalar.push(await step.do(`kova:${String(kova).padStart(2, "0")}`, AGIR, is));
  }
  const denetimler: DenetimSonucu[] = [];
  for (const kaynak of Object.keys(dizin.kaynaklar)) denetimler.push(await step.do(`denetim:${kaynak}`, AGIR, async () => await denetimAdimi(ab, await planOku(ab, surum), kaynak)));
  return await step.do("ozet", KISA, async () => await ozetAdimi(ab, await planOku(ab, surum), dizin, kovalar, denetimler));
}

type Silinen = { silinen: number; bayt: number };

async function surumuTemizle(ab: ArsivBaglami, step: WorkflowStep, { surum, kapsam }: Extract<KararSayimiYuku, { is: "temizle" }>): Promise<Silinen> {
  const toplam: Silinen = { silinen: 0, bayt: 0 };
  for (let n = 0; n < ADIM_TAVANI; n++) {
    const s = await step.do(`sil:${n}`, KISA, async () => await silAdimi(ab, surum, kapsam));
    toplam.silinen += s.silinen;
    toplam.bayt += s.bayt;
    if (s.bitti) return toplam;
  }
  throw kalici("cok_adim");
}

/** İşin gövdesi (testler sahte `ab` ve `step` ile çağırır). Bütün okuma ve yazma `step.do` içindedir: gövde yeniden oynatılabilir. */
export async function kararlariSay(ab: ArsivBaglami, step: WorkflowStep, olay: Pick<WorkflowEvent<KararSayimiYuku>, "payload" | "instanceId">): Promise<SurumOzeti | GuncelSurum | Silinen> {
  const yuk = yukuCoz(olay.payload);
  if (yuk.is === "yayimla") return await step.do("yayimla", KISA, async () => await yayimlaAdimi(ab, yuk.surum));
  if (yuk.is === "temizle") return await surumuTemizle(ab, step, yuk);
  return await surumuSay(ab, step, yuk);
}

export class KararSayimi extends WorkflowEntrypoint<Env, KararSayimiYuku> {
  async run(olay: WorkflowEvent<KararSayimiYuku>, step: WorkflowStep): Promise<SurumOzeti | GuncelSurum | Silinen> {
    return await kararlariSay(arsivBaglami(this.env), step, olay);
  }
}
