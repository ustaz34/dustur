// Arşivin `mevzuat_ara` / `mevzuat_getir` / `resmi_gazete_ara` kolu (Görev 12b; spec §5.7).
//
// Federasyonun mevzuat araçlarıyla konuştuğu TEK yer (karar için `karar-kolu.ts`in karşılığı). Hiçbiri canlı kaynağa gitmez ve hiçbiri canlı kolu BOZMAZ: `arsivMevzuatAra` ve `arsivRgFihristi` asla
// fırlatmaz (hata `arsiv_kolu_hata/…` uyarısı + `basarisiz` olur), `arsivMevzuatGetir` hatayı değer olarak döner. Hepsi KENDİ süre bütçesiyle çalışır (takılan bir D1 adımı çağıranı geciktiremez; iş
// iptal edilemez, geç sonucu atılır).
//
// mevzuat_ara (içerik araması). `arsivAra({metin, tur: "mevzuat"})` parça düzeyinde (madde başına) arar; isabetler BELGEYE göre gruplanır ve her belge için mevcut mevzuat künyesine
// `eslesen_maddeler[]` (madde numarası, `…/m<n>` adresi, kısa maskeli alıntı, skor) eklenir. Künye D1 `belge.kunye_json`dan gelir; `kaynak_kolu`/`alinma_zamani`/`arsiv_skoru`/`tamlik` yazılır. Madde
// adresi YALNIZ belge kimliği `tr://kanun/<no>` ise (güncel seri, `kanun-seri.ts`) ya da künyenin türü yönetmelik/tebliğ/CBK/KHK ise kurulur; önekli madde kendi adresini alır (`gecici_5` → `gecici-m5`),
// Türkçe harfli madde (`53_ç`: adres harfi katlar, `m53-c` 53/C'nindir) ve diğer belgeler için `null` (adres tahmin edilmez). Eşleşen parça hiçbir
// maddede değilse (cetvel, ek) `eslesen_maddeler` yazılmaz, hangi mevzuatta böyle olduğunu not söyler. Skorlar canlı sıralamayla KARŞILAŞTIRILMAZ. Yalnız 1. sayfada sorgulanır.
// Yalnız anlam yakınlığıyla bulunan mevzuatın en yakın `ANLAM_YALNIZ_AZAMI`si verilir.
//
// mevzuat_getir (yedek). Canlı zincir `kaynak_erisilemedi` ile bittiğinde çağrılır; arşiv ASLA canlıdan önce sunulmaz. Kanun: güncel seri `tr://kanun/<no>` anahtarıyla, 1960 öncesi seri (tertip 1–3) numarasının
// kaydıyla (`kanun-numarasi.ts`; yalnız `mevzuat_no` isteğinde ve numarayı güncel bir kanun taşımıyorsa). Seri okurken de denetlenir: koruma öncesi yazılmış bir kayıt güvenilmez.
// Yönetmelik, tebliğ, KHK ve CBK numarasından ve türünden bulunur (`numaraninKayitlari`); numarayı iki kayıt taşıyorsa hiçbiri sunulmaz. `tamlik: "kismi"` kayıt (tek madde okuması, kesilmiş metin, `islenemeyen` tohum)
// TAM KANUN isteğine ASLA dönmez; madde isteğinde arşiv metninden ayıklanan madde döner ve künye `tamlik: "kismi"` taşır. Sunulan metnin SHA-256'sı `ham_sha256` olur: `devam_imleci` yalnız aynı özetli
// kopyaya uygulanır (`imlecSha`). Metin sıcakta zaten MASKELİDİR (`belgeYaz`); burada ayrıca işlenmez.
//
// resmi_gazete_ara (yedek). Günün fihristi sıcakta `tur: rg` kalemleridir (`takip.ts`: başlık düzeyinde, PDF kalemi yok, `tamlik: kismi`); kimlik `tr://rg/<tarih>[/M<n>]/<sıra>`. Canlı gün düşünce o günün
// kalemleri arşivden döner. Geçmiş gün fihristi DEĞİŞMEZ (bayatlık uyarısı gerekmez); bugünün fihristi gün içinde büyüyebilir (çağıran `bayat_veri` ekler).
//
// GÜNLÜK. Yalnız sabit olay adları, sayılar ve belge kimliği. Sorgu metni, künye alanı, belge metni ve hata iletisi ASLA yazılmaz.

import { gorunmezsiz } from "../gorunmez";
import { hedefTuruMu, type MevzuatHedefTuru } from "../mevzuat-turleri";
import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import { maddeAyiklaDetay, type BulunanMadde } from "../araclar/madde-ayikla";
import { sha256Hex } from "../ozet";
import { Sonuc, type MevzuatKunye, type RGKalemi, type Sebep, type Tamlik } from "../tipler";
import { kanunUri, mevzuatUri, slug } from "../tr-uri";
import { trKucuk } from "../turkce";
import type { ArsivKolu } from "../zarf";
import { ANLAM_YALNIZ_AZAMI, arsivAra, ARSIV_KOLU_UYARI_ONEKLERI, type MaddeEslesmesi } from "./ara";
import type { ArsivBaglami } from "./baglam";
import { aramaSuresi, ARSIV_GETIR_BUTCESI_MS, bitisiDenetle, butceyle, CagriBitti, sunumKolu, zamanOku } from "./karar-kolu";
import { adiniSoyledigi, numaraninKanunlari, numaraninKayitlari, numaraSirasi } from "./kanun-numarasi";
import { ESKI_SERI_KIMLIK_ONEKI, eskiSeriKanunuMu, GUNCEL_KANUN_TERTIPLERI, KANUN_ADRES_ONEKI, kanunKaydiSunulur } from "./kanun-seri";
import { KOL_UYARILARI } from "./kol-uyarilari";
import { gunluk, sicakBelgeGetir } from "./sicak-depo";
import { ARSIV_BUTCESI_MS, RRF_K, type ArsivIsabeti, type KaynakKolu } from "./tipler";

// --- sabitler ---------------------------------------------------------------------------------------------------------------

/** Mevzuat/RG kolunun `arsivAra`dan ayrı üretebileceği uyarılar (kapalı küme; `arsiv_kolu_hata/` önekinde, caveat). Üç kolun ortak kümesidir (`kol-uyarilari.ts`). */
export const MEVZUAT_KOLU_UYARILARI = KOL_UYARILARI;

/** `mevzuat_ara` arşiv kolunun TOPLAM süresi: `arsivAra`nın 5 sn'si + künye çözümü payı. Aşılırsa kol `arsiv_kolu_hata/zaman_asimi` ile düşer, canlı kol beklemez. */
export const MEVZUAT_ARA_BUTCESI_MS = ARSIV_BUTCESI_MS + 2_000;
/** `resmi_gazete_ara` gün fihristi okuması (tek D1 sorgusu) süresi. */
export const RG_FIHRIST_BUTCESI_MS = 5_000;
/** Bir mevzuata eklenen en çok madde isabeti (yanıt şişmesin; en yüksek skorlular). */
export const ESLESEN_MADDE_AZAMI = 5;
/**
 * Kanunun en iyi maddesinden sonrakiler ancak kelime aramasının en iyi bu kadar parçası içindeyse yazılır. Ölçüldü (tur 6, 181 konu; doğru madde ilk 5 kayıtta / tek listede ilk 5 maddede): kanun başına bir madde 80 / 80,
 * sınırsız beş madde 122 / 108, bu sınırla 118 / 115. Zayıf ek maddeler sonraki kanunların doğru maddesini geriye itiyor ve yanıtı iki katına çıkarıyor.
 */
export const EK_PARCA_SIRASI_AZAMI = 10;
const EK_PARCA_ESIGI = 1 / (RRF_K + EK_PARCA_SIRASI_AZAMI);
/** Arşiv kolunun sonuç tavanı (zarf sayfa boyutuyla birlikte). `arsivAra`nın iki kümesi birlikte bunu aşabilir, fazlası kesilir. */
export const MEVZUAT_KOLU_SONUC_AZAMI = 20;
/** Bir günün fihristinden okunan en çok kalem (`takip.ts` günde ≤ 2000 yazar; sınır yanıtı değil okumayı bağlar). */
export const RG_GUN_KALEM_AZAMI = 2_000;

export const MEVZUAT_SAYFA_NOTU = "arşiv içerik araması yalnız 1. sayfada sorgulanır";
export const RG_ARSIV_NOTU = "arşiv fihristi başlık düzeyindedir: PDF kalemi yoktur ve gün eksik olabilir";
export const KISMI_KANUN_NOTU = "arşivdeki kayıt kısmi (mevzuatın tamamı değil): bütün metin isteğine arşivden dönülmedi";

const HATA = ARSIV_KOLU_UYARI_ONEKLERI[0];
const BOS_KOL = (notlar: readonly string[] = []): ArsivKolu => ({ ogeler: [], uyarilar: [], notlar, basarisiz: null });

// --- ortak ------------------------------------------------------------------------------------------------------------------

type BelgeSatiri = { kimlik: string; kunye_json: string; tamlik: Tamlik; kaynak_kolu: KaynakKolu; alinma_zamani: string };
type MevzuatSatiri = BelgeSatiri & { goruntu_tarihi: string | null };

/**
 * Tohumdan yüklenen metnin günü: `alinma_zamani` yüklemenin günüdür, metin veri setinin görüntüsüdür (`kaynak_veri.goruntu_tarihi`, `mevzuat-tohum.ts`). Belge canlıdan yenilenince `kaynak_veri` kalır ama metin artık
 * o günün değildir: `metinZamani` yalnız `arsiv_tohum`da buna bakar. Yeni görüntüyle yeniden yüklenen belgede kayıtlar dizide birikir (`kaynakVeriBirlestir`), sonuncusu metnindir. Sütunun kendisi okunmaz, büyüktür.
 */
const GORUNTU_TARIHI_SQL = `CASE WHEN json_valid(kaynak_veri) THEN coalesce(json_extract(kaynak_veri, '$.goruntu_tarihi'), json_extract(kaynak_veri, '$[#-1].goruntu_tarihi')) END`;

/** Mevzuatın D1 `belge` satırları (kimlik → satır). */
async function mevzuatSatirlari(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Map<string, MevzuatSatiri>> {
  const sonuc = await ab.env.ARSIV_SICAK.prepare(`SELECT kimlik, kunye_json, tamlik, kaynak_kolu, alinma_zamani, ${GORUNTU_TARIHI_SQL} AS goruntu_tarihi FROM belge WHERE tur = 'mevzuat' AND kimlik IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(kimlikler))
    .all<MevzuatSatiri>();
  return new Map(sonuc.results.map((s) => [s.kimlik, s]));
}

/** Metnin hangi günün metni olduğu, künyenin `alinma_zamani` biçiminde; bilinmiyorsa `null`. Görüntü günü olmayan tohumda yükleme günü onun yerine geçmez. */
const metinZamani = (s: MevzuatSatiri): string | null => zamanOku(s.kaynak_kolu === "arsiv_tohum" ? `${s.goruntu_tarihi}T00:00:00+03:00` : s.alinma_zamani);

function kunyeCoz(json: string): Sonuc | null {
  try {
    const ham = Sonuc.safeParse(JSON.parse(gorunmezsiz(json)));
    return ham.success ? ham.data : null;
  } catch {
    return null;
  }
}

const numaraNormal = (no: string): string => no.replace(/^0+(?=[0-9])/, "");

/** Künye bir Kanun mu? (`tr://kanun/` adresi, yoksa tür metni `Kanun` ya da kod `1`: `mevzuat.ts` `kanunMu` ile aynı kural.) */
export function kanunKunyesiMi(k: MevzuatKunye): boolean {
  return (k.tr_uri !== null && k.tr_uri.startsWith(KANUN_ADRES_ONEKI)) || trKucuk(k.tur.trim()) === "kanun" || k.tur.trim() === "1";
}

/**
 * Canlı ve arşiv künyesi AYNI mevzuat mı? Aynı künye kimliği (aynı kaynak kaydı) ya da aynı numara ve tür. Kanunda ek şart SERİDİR: numara yalnız serisinin içinde tekildir, bu yüzden iki künye de güncel seriden
 * (tertip 4, 5) ya da ikisi de 1960 öncesinden (1–3) olmalıdır; tertibi bilinmeyen kayıt eşleştirilmez (başka bir kanun olabilir). Kanun dışında tür metni (Türkçe küçük harf) eşit ve boş olmamalıdır.
 */
export function ayniMevzuat(a: MevzuatKunye, b: MevzuatKunye): boolean {
  if (a.kimlik === b.kimlik) return true;
  if (numaraNormal(a.mevzuat_no) !== numaraNormal(b.mevzuat_no)) return false;
  const ak = kanunKunyesiMi(a);
  if (ak !== kanunKunyesiMi(b)) return false;
  if (ak) return (GUNCEL_KANUN_TERTIPLERI.includes(a.tertip ?? "") && GUNCEL_KANUN_TERTIPLERI.includes(b.tertip ?? "")) || (eskiSeriKanunuMu(a) && eskiSeriKanunuMu(b));
  // Tür `slug` ile karşılaştırılır (Türkçe büyük/küçük harf ve aksan farkı yok sayılır; `arsivTurSuzgeci` ile aynı): Bedesten kodu (`YONETMELIK`) ↔ tohum/mevzuat.gov yazımı (`Yönetmelik`) aynı tür.
  const t = slug(a.tur.trim());
  return t !== "" && t === slug(b.tur.trim());
}

// --- mevzuat_ara ------------------------------------------------------------------------------------------------------------

/** `arsivMevzuatAra` girdisi: `MevzuatAraGirdisi`nin arşivi ilgilendiren alt kümesi. */
export type ArsivMevzuatAraGirdisi = {
  ifade: string;
  mevzuat_no?: string | undefined;
  boyut?: number | undefined;
  turSuzgeci?: ((k: MevzuatKunye) => boolean) | undefined;
  /**
   * Konunun yanında anılan kanun (`adli-konu.ts`; `ifade` yalnız konudur). Arşivdeyse ve konuyla eşleşen parçası varsa ilk kayıttır; konuyu düzenleyen öbür kanunlar ardından gelir (`İş Kanunu kıdem tazminatı`nda aranan 1475 m. 14'tür).
   * `madde` de yazılmışsa kanunda varsa maddelerinin başındadır, konuyla eşleşmese de. Eşleşiyorsa aranan bellidir: yalnız o kanun gelir. Eşleşmiyorsa kenar başlığı metinde yoktur (`TCK 141 hırsızlık`) ya da numara başka bir
   * kanunundur (`İş Kanunu m. 14 kıdem tazminatı`: 1475 m. 14): öbür kanunlar kalır, aynı numaralı maddesi eşleşen onların başındadır. `obur`: aynı kısaltmayı taşıyan yürürlükteki öbür kanun (`TMK`: 4721 ve 3713); konuyla daha iyi eşleşen önce gelir, madde yazılmışken de
   * ikisi birden kalır. `kimlik`: canlı kaynağın bulduğu kanunun kimliği (adresi, 1960 öncesindeyse künye kimliği); verilmezse numaranın arşivdeki kaydı aranır. Numarayı iki seri de taşıyorsa `ad`ın (ifadedeki ad) söylediği, söylemiyorsa
   * güncel olan alınır ve `MevzuatKolu.ortakNumara` döner.
   */
  kanun?: { no: string; ad?: string | undefined; kimlik?: string | undefined; madde?: string | undefined; obur?: string | undefined } | undefined;
  /** `MevzuatKolu.kanunIci` istenir. `kanun` verilmişse, o kanun arşivde olmasa da, etkisizdir. */
  kanunIci?: true;
};
/** Ortak kısaltmanın iki kanunundan hangisi aranıyor? `oburOnde`: konu `kanun.obur`da belirgin biçimde daha iyi eşleşti; `kesin`: geride kalan konuyla ancak yarısı kadar eşleşiyor ya da hiç eşleşmiyor. */
export type OrtakKisaltma = { oburOnde: boolean; kesin: boolean };
/**
 * `istenenMadde`: istenen maddenin konuyla eşleşmesi, bakılan kanunun numarası ve kimliği (ortak kısaltmada arşivde öndeki kanun; canlıda öne konan o olmayabilir). Kanun arşivde değilse ya da aranamadıysa yoktur. `kismi`: madde yok, ama arşivdeki kayıt da kanunun tamamı değil.
 * `ortakNumara`: numarayı iki seri de taşıyor ve anılanın güncel kanun olduğu bilinmiyor (ad yazılmamış ya da 1960 öncesindekinin adı yazılmış).
 * `kanunIci`: `ArsivAramaSonucu.kanunIci`, olduğu gibi: `ogeler`e girmeyen (süzülen, sunulmayan) belge de içindedir.
 * `kesim`: sözcükle eşleşen daha çok mevzuat var; kalanı büyük `boyut`la ya da (en büyük boyutta) dar ifadeyle gelir.
 */
export type MevzuatKolu = ArsivKolu & { ortak?: OrtakKisaltma; istenenMadde?: { no: string; kimlik?: string; eslesme: MaddeEslesmesi; kismi?: true }; ortakNumara?: true; kesim?: "boyut" | "ifade"; kanunIci?: ReadonlyMap<string, readonly string[]> };

/**
 * Kelime puanlarının oranı. Ölçüldü (tur 6; `TMK`, `TTK`, `KMK`, `KTK`, 120 konu, yerel arşiv): konu tablodaki kanununken öbürü hiç öne geçmedi (82'de 0), öbürününken 38 konunun 31'inde o öne geçti, kalanların biri dışında hepsi
 * kesin değil diye işaretlendi.
 */
const ONE_GECIREN_ORAN = 1.5;
const KESIN_ORAN = 2;
function ortakTart(puanlar: ReadonlyMap<string, number> | undefined, kanun: string, obur: string): OrtakKisaltma {
  const [a, b] = [puanlar?.get(kanun) ?? 0, puanlar?.get(obur) ?? 0];
  return { oburOnde: b > 0 && b >= ONE_GECIREN_ORAN * a, kesin: Math.max(a, b) > 0 && Math.max(a, b) >= KESIN_ORAN * Math.min(a, b) };
}

/**
 * Parça numarası (`"49"`, `"5_a"`, `ek_2`, `mukerrer_20_b`; Türkçe harfli `53_ç` hariç) → maddenin adresi. Adres belge kimliği `tr://kanun/<no>` ise ondan, değilse künyenin türünden
 * (yönetmelik/tebliğ/CBK/KHK) kurulur; kurulamıyorsa `null`. `muvakkat_1` için `muvakkat-m1` yazılır: kanunda `geçici 1` de varsa (6831) `gecici-m1` onu açar.
 * Bilinen sınır: sona eklenen başka kanunun `Geçici Madde 1`i de `gecici_1`dir, adres kanunun kendi maddesini açar; açılan metnin notu aynı adlı öbür başlığı söyler (yerel tohum: 6.010 önekli başlığın 203'ü sonda).
 */
export function maddeAdresi(belgeKimligi: string, k: MevzuatKunye, maddeNo: string): string | null {
  const m = /^(?:(ek|gecici|muvakkat|mukerrer|ek_gecici)_)?([0-9]{1,6})(?:_([a-z]{1,3}))?$/.exec(maddeNo);
  if (m === null) return null;
  const son = `${m[1] === undefined ? "" : `${m[1].replace("_", "-")}-`}m${m[2]}${m[3] === undefined ? "" : `-${m[3]}`}`;
  if (belgeKimligi.startsWith(KANUN_ADRES_ONEKI)) return `${belgeKimligi}/${son}`;
  if (kanunKunyesiMi(k)) return null; // Kanun künyesi ama kimliği tr://kanun/<no> değil (eski seri vb.): adres tahmin edilmez
  for (const tur of ["khk", "cbk", "yonetmelik", "teblig"] as const) {
    if (!hedefTuruMu(k.tur, tur)) continue;
    const temel = mevzuatUri(tur, numaraNormal(k.mevzuat_no));
    return temel === null ? null : `${temel}/${son}`;
  }
  return null;
}

/** İstenen maddenin (`344`, `305/A`) parça numarası: `344`, `305_a`. */
const parcaNumarasi = (madde: string): string => trKucuk(madde).replace("/", "_");

/** Bir belgenin isabetlerinden `eslesen_maddeler`: madde numaralı isabetler, madde başına en yüksek skor, skora göre azalan (`istenen` madde başta), en çok `ESLESEN_MADDE_AZAMI`. */
function eslesenMaddeler(belgeKimligi: string, k: MevzuatKunye, isabetler: readonly ArsivIsabeti[], istenen?: string): NonNullable<MevzuatKunye["eslesen_maddeler"]> {
  const enIyi = new Map<string, ArsivIsabeti>();
  for (const i of isabetler) {
    if (i.madde_no === null) continue;
    const onceki = enIyi.get(i.madde_no);
    if (onceki === undefined || i.skor > onceki.skor) enIyi.set(i.madde_no, i);
  }
  return [...enIyi.values()]
    .sort((a, b) => Number(b.madde_no === istenen) - Number(a.madde_no === istenen) || b.skor - a.skor)
    .slice(0, ESLESEN_MADDE_AZAMI)
    .map((i) => ({ madde_no: i.madde_no!, tr_uri: maddeAdresi(belgeKimligi, k, i.madde_no!), alinti: i.alinti, skor: i.skor }));
}

/**
 * Arşiv kolunda mevzuat içerik (madde düzeyi) araması yapar. ASLA fırlatmaz: beklenmeyen hata `arsiv_kolu_hata/beklenmeyen`, bütçe aşımı `arsiv_kolu_hata/zaman_asimi` + `basarisiz` olur.
 * Dönüş künyeleri zarfa girmeye hazırdır: `kaynak_kolu`, `alinma_zamani`, `arsiv_skoru` (belgenin en iyi isabeti), `tamlik`, `eslesen_maddeler` dolu. Sıra arşivin isabet sırasıdır.
 */
export async function arsivMevzuatAra(ab: ArsivBaglami, g: ArsivMevzuatAraGirdisi, butceMs: number = MEVZUAT_ARA_BUTCESI_MS): Promise<MevzuatKolu> {
  const asim = (): ArsivKolu => {
    try {
      gunluk(ab, "arsiv_kolu_uyari", { uyari: `${HATA}zaman_asimi` });
    } catch {
      // günlük yazılamıyor: kol yine de değer olarak düşer
    }
    return { ogeler: [], uyarilar: [`${HATA}zaman_asimi`], notlar: [], basarisiz: "zaman_asimi" };
  };
  return butceyle(ab, () => arsivMevzuatAraIc(ab, g), butceMs, asim);
}

/** Arşivde bundan az kanun varsa konu araması eksiktir. Tohumda 800'den çok güncel kanun var (canlıda da); yüklemesi yarıda kalmış ya da yalnız elle doldurulmuş arşiv bunun altındadır. */
const YETERLI_KANUN = 500;
const KANUN_SAYISI_BUTCESI_MS = 1_000;
/** Dizin aralığı okunur, en çok sınır kadar satır. `/`den sonraki karakter `0`dır. */
const KANUN_SAYISI_SQL = `SELECT count(*) AS n FROM (SELECT 1 FROM belge WHERE kimlik >= '${KANUN_ADRES_ONEKI}' AND kimlik < '${KANUN_ADRES_ONEKI.slice(0, -1)}0' LIMIT ?1)`;
/** Yettiği bir kez görülen arşive bu isolate'te yeniden sorulmaz. */
const yeterliler = new WeakSet<object>();

/** Arşivdeki güncel seri kanun sayısı; yetiyorsa ya da öğrenilemediyse `null`. */
export async function eksikKanunSayisi(ab: ArsivBaglami): Promise<number | null> {
  try {
    const esik = ab.yeterliKanun ?? YETERLI_KANUN;
    const db = ab.env.ARSIV_SICAK;
    if (esik === 0 || yeterliler.has(db)) return null;
    const n = await butceyle<number | null>(ab, async () => (await db.prepare(KANUN_SAYISI_SQL).bind(esik).first<number>("n")) ?? null, KANUN_SAYISI_BUTCESI_MS, () => null);
    if (n === null || n < esik) return n;
    yeterliler.add(db);
    return null;
  } catch {
    return null; // sayılamayan arşiv eksik sayılmaz; arama kendi hatasını zaten söyler
  }
}

/** Kanun dışı türden belgelerin arşivdeki sayısı türüne göre. İki kimlik aralığı okunur; aralıkta 1960 öncesi kanunlar da vardır, süzgeç onları atar. */
const TUR_SAYISI_SQL = `SELECT json_extract(kunye_json, '$.tur') AS tur, count(*) AS n FROM belge WHERE tur = 'mevzuat' AND ((kimlik >= 'bedesten_mevzuat:' AND kimlik < 'bedesten_mevzuat;') OR (kimlik >= 'mevzuat_gov:' AND kimlik < 'mevzuat_gov;')) GROUP BY 1`;
/** Kaynakta binlerce yönetmelik ve tebliğ var; öbür türler (KHK, tüzük, kararname) onlarca, yüzlercedir ve tohum hepsini taşır. */
const YETERLI_BELGE = { cok: 500, az: 10 } as const;

/** Arşivde `turu`na uyan belge sayısı; yetiyorsa ya da öğrenilemediyse `null`. */
export async function eksikBelgeSayisi(ab: ArsivBaglami, turu: (k: Pick<MevzuatKunye, "tur" | "tr_uri">) => boolean, turunBoyu: keyof typeof YETERLI_BELGE): Promise<number | null> {
  if (ab.yeterliKanun === 0) return null;
  const satirlar = await butceyle<{ tur: unknown; n: number }[] | null>(ab, async () => (await ab.env.ARSIV_SICAK.prepare(TUR_SAYISI_SQL).all<{ tur: unknown; n: number }>()).results, KANUN_SAYISI_BUTCESI_MS, () => null).catch(() => null);
  if (satirlar === null) return null;
  const n = satirlar.reduce((t, s) => (typeof s.tur === "string" && turu({ tur: s.tur, tr_uri: null }) ? t + s.n : t), 0);
  return n < YETERLI_BELGE[turunBoyu] ? n : null;
}

/**
 * Anılan kanunun (ve ortak kısaltmadaki öbürünün) arşivdeki kimliği. Canlının verdiği adres ve Bedesten kimliği kesindir; yoksa numaranın kaydına bakılır: önce güncel seri, o yoksa 1960 öncesi. Canlıda 1960 öncesinden
 * olduğu bilinen kanunun yerine güncel adaşı alınmaz.
 */
async function anilanKimlikleri(ab: ArsivBaglami, kanun: NonNullable<ArsivMevzuatAraGirdisi["kanun"]>): Promise<{ anilan: string | null; obur: string | null; ortakNumara: boolean }> {
  const { kimlik } = kanun;
  const kesin = kimlik !== undefined && (kimlik.startsWith(KANUN_ADRES_ONEKI) || kimlik.startsWith(ESKI_SERI_KIMLIK_ONEKI));
  const [no, oburNo] = [numaraNormal(kanun.no), kanun.obur === undefined ? undefined : numaraNormal(kanun.obur)];
  const kayitlar = await numaraninKanunlari(ab, [...(kesin ? [] : [no]), ...(oburNo === undefined ? [] : [oburNo])]);
  const bul = (n: string, ad: string): string | null => numaraSirasi(n, ad, kayitlar.get(n)!)[0] ?? null;
  const obur = oburNo === undefined ? null : bul(oburNo, "");
  if (kesin) return { anilan: kimlik, obur, ortakNumara: false };
  const kayit = kayitlar.get(no)!;
  if (kimlik !== undefined) return { anilan: kayit.eski?.kimlik ?? kimlik, obur, ortakNumara: false };
  const adli = adiniSoyledigi(kanun.ad ?? "", kayit);
  return { anilan: bul(no, kanun.ad ?? ""), obur, ortakNumara: KAYNAKTA_ORTAK_NOLAR.has(no) && (adli === null || adli === kayit.eski) };
}

async function arsivMevzuatAraIc(ab: ArsivBaglami, g: ArsivMevzuatAraGirdisi): Promise<MevzuatKolu> {
  try {
    const { anilan, obur, ortakNumara } = g.kanun === undefined ? { anilan: null, obur: null, ortakNumara: false } : await anilanKimlikleri(ab, g.kanun);
    const madde = g.kanun?.madde === undefined ? undefined : parcaNumarasi(g.kanun.madde);
    const istenenMadde = madde === undefined ? undefined : { no: madde, kanunlar: [anilan, obur].filter((x) => x !== null) };
    // Bir fazlası istenir: en büyük boyutta da kesilip kesilmediği bilinsin.
    const sonuc = await arsivAra(ab, { metin: g.ifade, tur: "mevzuat", isabetAzami: MEVZUAT_KOLU_SONUC_AZAMI + 1, ...(anilan === null ? {} : { kanun: anilan, istenenMadde }), ...(g.kanunIci === true && g.kanun === undefined ? { kanunIci: true } : {}) }, aramaSuresi(ab));
    const uyarilar = [...sonuc.uyarilar];
    const ortak = anilan === null || obur === null ? undefined : ortakTart(sonuc.kelimePuani, anilan, obur);
    const onde = ortak?.oburOnde ? obur : anilan;
    const istenenEslesme = onde === null ? undefined : sonuc.istenenMadde?.get(onde)?.eslesme;
    /** Öndeki kanunda istenen madde hep, öbür kanunda ancak konuyu tutuyorsa gelir. */
    const maddesi = (kimlik: string | null): ArsivIsabeti[] => {
      const m = kimlik === null ? undefined : sonuc.istenenMadde?.get(kimlik);
      return m !== undefined && (kimlik === onde || m.eslesme === "tutuyor") ? m.parcalar : [];
    };
    const anilaninki = [...maddesi(anilan), ...(sonuc.kanunParcalari ?? [])];
    const oburunki = [...maddesi(obur), ...sonuc.isabetler.filter((i) => i.belge_kimlik === obur)];
    const basta = ortak?.oburOnde ? [...oburunki, ...anilaninki] : [...anilaninki, ...(ortak?.kesin === false || madde !== undefined ? oburunki : [])];
    const maddeBelli = istenenEslesme === "tutuyor";
    const ekAlanlar = (kismi: boolean) => ({
      ...(ortak === undefined ? {} : { ortak }),
      ...(istenenEslesme === undefined ? {} : { istenenMadde: { no: numaraNormal(ortak?.oburOnde ? g.kanun!.obur! : g.kanun!.no), kimlik: onde!, eslesme: istenenEslesme, ...(kismi ? { kismi: true as const } : {}) } }),
      ...(ortakNumara ? { ortakNumara } : {}),
      ...(sonuc.kanunIci === undefined ? {} : { kanunIci: sonuc.kanunIci }),
    });
    /** Kaydının kısmi olup olmadığına da bakılacak kanun. */
    const maddesiz = istenenEslesme === "yok" ? [onde!] : [];
    const ayniNumarali = (i: ArsivIsabeti): boolean => madde !== undefined && i.madde_no === madde;
    const bulunan = [...basta, ...(maddeBelli ? [] : [...sonuc.isabetler.filter(ayniNumarali), ...sonuc.isabetler.filter((i) => !ayniNumarali(i))])];
    if (bulunan.length === 0) {
      const kayit = maddesiz.length === 0 ? undefined : (await mevzuatSatirlari(ab, maddesiz).catch(() => null))?.get(onde!);
      return { ...BOS_KOL(), uyarilar, notlar: sonuc.notlar ?? [], basarisiz: basarisizSebebi(uyarilar, 0), ...ekAlanlar(kayit?.tamlik === "kismi") };
    }

    // Belgeye göre grupla (isabet sırası korunur: ilk görülen belge önce; anılan kanun hepsinden önce).
    const gruplar = new Map<string, ArsivIsabeti[]>();
    for (const i of bulunan) {
      const g2 = gruplar.get(i.belge_kimlik);
      if (g2 === undefined) gruplar.set(i.belge_kimlik, [i]);
      else g2.push(i);
    }
    let satirlar: Map<string, MevzuatSatiri>;
    let kunyeHatasi = false;
    try {
      satirlar = await mevzuatSatirlari(ab, [...gruplar.keys(), ...maddesiz]);
    } catch {
      satirlar = new Map();
      kunyeHatasi = true;
    }
    const ogeler: MevzuatKunye[] = [];
    const anlamla: MevzuatKunye[] = [];
    const notlar: string[] = [...(sonuc.notlar ?? [])];
    let seriBelirsiz = 0;
    const maddeDisi: MevzuatKunye[] = [];
    const ekParcalar = (sonuc.digerParcalar ?? []).filter((i) => i.skor >= EK_PARCA_ESIGI);
    let anlamSayisi = 0;
    const azami = Math.min(g.boyut ?? 10, MEVZUAT_KOLU_SONUC_AZAMI);
    let kesildi = false;
    for (const [kimlik, isabetler] of gruplar) {
      const doldu = ogeler.length >= azami; // yalnız sunulacak bir mevzuat daha var mı diye bakılır
      const s = satirlar.get(kimlik);
      if (s === undefined) continue; // belge mevzuat değil (karar/rg isabeti `tur` süzgecinden geçmez) ya da silinmiş
      const k = kunyeCoz(s.kunye_json);
      if (k === null || k.tip !== "mevzuat") {
        kunyeHatasi ||= !doldu;
        continue;
      }
      if (g.mevzuat_no !== undefined && numaraNormal(k.mevzuat_no) !== numaraNormal(g.mevzuat_no)) continue;
      if (g.turSuzgeci !== undefined && !g.turSuzgeci(k)) continue;
      // Kanun serisi (12b inceleme M-1): `mevzuat_getir` gibi okurken de denetlenir. Tertibi bilinmeyen satır ve `tr://kanun/<no>` kimliğinde duran 1960 öncesi kanun (koruma öncesi yazılmış) sunulmaz: adres ve
      // `eslesen_maddeler[].tr_uri` YENİ serinin aynı numaralı kanununa işaret ederdi. `belgeYaz` kapısı BİLİNÇLİ yoktur (`kanun-seri.ts`): yazıcılar kuralı kendileri uygular (kuyruk, takip, Deniz1923). Bu süzgeç bugün koruma öncesi yazılmış eski satırlara karşıdır; kapalı `mvdelibas` tohumu
      // açılırsa tertipsiz Kanun satırı üretir ve süzgeç onu da gizler (spec §5.5c: açılmadan önce seri kuralına bağlanması ŞARTTIR; karar okuma süzgecini de kapsar).
      if (!kanunKaydiSunulur(kimlik, k)) {
        if (!doldu) seriBelirsiz++;
        continue;
      }
      const yalnizAnlamla = sonuc.yalnizAnlam?.has(kimlik) === true;
      if (doldu) {
        if (yalnizAnlamla) continue; // anlamca yakın belge her sorguda bulunur
        kesildi = true;
        break;
      }
      if (yalnizAnlamla && ++anlamSayisi > ANLAM_YALNIZ_AZAMI) continue;
      const zaman = metinZamani(s);
      const maddeler = eslesenMaddeler(kimlik, k, [...isabetler, ...ekParcalar.filter((i) => i.belge_kimlik === kimlik)], maddesi(kimlik).length > 0 ? madde : undefined);
      // Belgenin ilk parçası numarasızsa kanunun adı ve künyesidir, cetvel değil. En iyi eşleşme cetveldeyse yanında madde de yazılsa söylenir.
      const cetvelde = isabetler.every((i) => i.madde_no === null) && isabetler.some((i) => i.parca_sira !== null && i.parca_sira > 0);
      const enIyiSkor = Math.max(...isabetler.map((i) => i.skor));
      const oge: MevzuatKunye = {
        ...k,
        kaynak_kolu: sunumKolu(s.kaynak_kolu),
        ...(zaman === null ? {} : { alinma_zamani: zaman }),
        arsiv_skoru: enIyiSkor,
        tamlik: s.tamlik,
        ...(maddeler.length === 0 ? {} : { eslesen_maddeler: maddeler }),
      };
      ogeler.push(oge);
      if (yalnizAnlamla) anlamla.push(oge); // `zarf.ts` `anlamBildirimi`
      if (cetvelde) maddeDisi.push(oge); // hangisinin yanıtta kalacağı burada belli değil: notu çağıran yazar
    }
    if (kunyeHatasi) uyarilar.push(`${HATA}kunye`);
    if (seriBelirsiz > 0) notlar.push(`arşivde kanun serisi belirsiz ${seriBelirsiz} kayıt sunulmadı`);
    return {
      ogeler,
      uyarilar,
      notlar,
      basarisiz: basarisizSebebi(uyarilar, ogeler.length),
      ...ekAlanlar(maddesiz.length > 0 && satirlar.get(onde!)?.tamlik === "kismi"),
      ...(kesildi ? { kesim: azami < MEVZUAT_KOLU_SONUC_AZAMI ? ("boyut" as const) : ("ifade" as const) } : {}),
      ...(sonuc.yalnizAnlam === undefined ? {} : { yalnizAnlam: { ogeler: anlamla, kesildi: anlamSayisi > ANLAM_YALNIZ_AZAMI } }),
      ...(maddeDisi.length === 0 ? {} : { maddeDisi }),
    };
  } catch (e) {
    if (e instanceof CagriBitti) throw e;
    // Beklenmeyen: canlı kolu bozmadan sabit uyarı (ileti, yığın ve veri yazılmaz).
    try {
      gunluk(ab, "arsiv_kolu_uyari", { uyari: `${HATA}beklenmeyen` });
    } catch {
      // günlük (saat dikişi dahil) yazılamıyor: yapılacak bir şey yok; kol yine de değer olarak düşer
    }
    return { ogeler: [], uyarilar: [`${HATA}beklenmeyen`], notlar: [], basarisiz: "baglanti_kesildi" };
  }
}

/**
 * Hiç sonuç yoksa ve bir alt kol düştüyse (`arsiv_kolu_hata/…`) kolun `basarisiz` sebebi: yalnız bütçe aşımı → `zaman_asimi`; yalnız günlük vektör kotası → `hiz_siniri`; diğer → `baglanti_kesildi`.
 * Sonuç verdiyse kısmi hata yalnız uyarıdır (`null`). Hata yoksa `null`.
 */
function basarisizSebebi(uyarilar: readonly string[], sonucSayisi: number): Sebep | null {
  const hatalar = uyarilar.filter((u) => u.startsWith(HATA));
  if (sonucSayisi > 0 || hatalar.length === 0) return null;
  if (hatalar.every((u) => u.endsWith("zaman_asimi"))) return "zaman_asimi";
  if (hatalar.every((u) => u.endsWith("zaman_asimi") || u.endsWith("/kota"))) return "hiz_siniri";
  return "baglanti_kesildi";
}

// --- mevzuat_getir ----------------------------------------------------------------------------------------------------------

/**
 * `adresle`: istek `tr://kanun/<no>` adresiyle geldi; adres yalnız güncel seriyi gösterir. `tur` yazılmadıysa kanundur. `kayit`: Kanun dışı türde canlı listenin bu numara için gösterdiği tek kaydın kimliği, birden çoksa
 * `null`; verildiyse başka kayıt sunulmaz.
 */
export type ArsivMevzuatHedefi = { no: string; tur?: MevzuatHedefTuru; madde?: string | undefined; fikra?: number | undefined; adresle?: boolean | undefined; kayit?: string | null };
export type ArsivMevzuatSecenegi = { imlecSha?: string | null; butceMs?: number };

/** Arşivdeki tam metin (`tam`) ve ayıklayıcının bulgusu: madde hakkındaki notları çağıran bundan yazar. */
export type ArsivAyiklamasi = { tam: string; sonuc: BulunanMadde };

/**
 * Arşivden mevzuat okumasının sonucu. `bulundu`: sunulacak metin (tam kanun ya da ayıklanan madde), künye (`kaynak_kolu`, `alinma_zamani`, `tamlik` dolu), metnin geldiği `kaynak` ve madde istendiyse `ayiklama`. Diğerleri sunulmaz:
 * `yok` kayıt yok; `kismi` kayıt var ama tam kanun isteğine uygun değil; `madde_yok` kayıt var, madde arşiv metninde bulunamadı (KANIT DEĞİL); `seri_belirsiz` kayıtta kanun serisi (tertip) doğrulanamadı ya da
 * numarayı iki seri taşıyor ve arşivde yalnız 1960 öncesindeki var (hangisinin istendiği bilinmez);
 * `ortak_numara` Kanun dışı türde numaranın arşivdeki kayıtlarından (`adlar`) hangisinin istendiği bilinmiyor: birden çoklar ya da canlı listedeki kayıt (`kayit`) değiller;
 * `imlec_uyusmadi` imleç başka bir kopyaya ait; `hata` arşiv okunamadı (sebep: `arsiv` kaynak sağlığına katılmaz).
 */
export type ArsivMevzuatSonucu =
  | { tur: "bulundu"; kunye: MevzuatKunye; kaynak: string; metin: string; ham_sha256: string; ayiklama: ArsivAyiklamasi | null }
  | { tur: "yok" }
  | { tur: "kismi" }
  | { tur: "madde_yok" }
  | { tur: "seri_belirsiz" }
  | { tur: "ortak_numara"; adlar: string[] }
  | { tur: "imlec_uyusmadi" }
  | { tur: "hata"; sebep: Sebep };

/**
 * Mevzuatı sıcak katmandan okur: güncel kanun `tr://kanun/<no>` ile, o yoksa ve numara ortak değilse 1960 öncesi seri kaynak kimliğiyle; öbür türler numara ve türle. Bkz. dosya başı. ASLA fırlatmaz.
 */
export async function arsivMevzuatGetir(ab: ArsivBaglami, h: ArsivMevzuatHedefi, secenek: ArsivMevzuatSecenegi = {}): Promise<ArsivMevzuatSonucu> {
  const asim = (): ArsivMevzuatSonucu => {
    try {
      gunluk(ab, "arsiv_getir_uyari", { uyari: `${HATA}zaman_asimi` });
    } catch {
      // yoksay
    }
    return { tur: "hata", sebep: "zaman_asimi" };
  };
  return butceyle(ab, () => arsivMevzuatGetirIc(ab, h, secenek), secenek.butceMs ?? ARSIV_GETIR_BUTCESI_MS, asim);
}

/** Hedefin arşivdeki tek kaydı ya da neden sunulamadığı. */
async function kaydiOku(ab: ArsivBaglami, h: ArsivMevzuatHedefi): Promise<{ kimlik: string; b: Awaited<ReturnType<typeof sicakBelgeGetir>> } | ArsivMevzuatSonucu> {
  const no = numaraNormal(h.no);
  if (h.tur !== undefined && h.tur !== "kanun") {
    const kayitlar = await numaraninKayitlari(ab, no, h.tur);
    if (kayitlar.length === 0) return { tur: "yok" };
    const [ilk, ...oburleri] = h.kayit === undefined ? kayitlar : kayitlar.filter((k) => k.kimlik === h.kayit);
    if (ilk === undefined || oburleri.length > 0) return { tur: "ortak_numara", adlar: kayitlar.map((o) => o.ad) };
    bitisiDenetle(ab);
    return { kimlik: ilk.kimlik, b: await sicakBelgeGetir(ab, ilk.kimlik) };
  }
  const kimlik = kanunUri(h.no);
  if (kimlik === null) return { tur: "yok" };
  const b = await sicakBelgeGetir(ab, kimlik);
  // Okurken de seri denetimi: yazıcılar korur (`kanun-seri.ts`) ama koruma öncesi yazılmış bir kayıt yanlış kanun olabilir.
  if (b !== null && kanunKaydiSunulur(kimlik, b.kunye)) return { kimlik, b };
  bitisiDenetle(ab);
  const eski = h.adresle === true ? null : (await numaraninKanunlari(ab, [no])).get(no)!.eski;
  if (eski === null) return { tur: b === null ? "yok" : "seri_belirsiz" };
  if (KAYNAKTA_ORTAK_NOLAR.has(no)) return { tur: "seri_belirsiz" };
  bitisiDenetle(ab);
  return { kimlik: eski.kimlik, b: await sicakBelgeGetir(ab, eski.kimlik) };
}

async function arsivMevzuatGetirIc(ab: ArsivBaglami, h: ArsivMevzuatHedefi, secenek: ArsivMevzuatSecenegi): Promise<ArsivMevzuatSonucu> {
  try {
    const kayit = await kaydiOku(ab, h);
    if ("tur" in kayit) return kayit;
    const { kimlik, b } = kayit;
    if (b === null || b.kunye.tip !== "mevzuat") return { tur: "yok" };

    let metin: string;
    let ayiklama: ArsivAyiklamasi | null = null;
    if (h.madde === undefined) {
      if (b.tamlik !== "tam") return { tur: "kismi" }; // kısmi belge ASLA tam kanun diye dönmez
      metin = b.metin;
    } else {
      const s = maddeAyiklaDetay(b.metin, h.madde);
      if (s.tur !== "bulundu") return { tur: "madde_yok" }; // arşivde bulunmamak yokluk kanıtı değildir (sınır aşımı ve geçersiz girdi dahil)
      metin = s.metin;
      ayiklama = { tam: b.metin, sonuc: s };
    }
    if (metin.trim() === "") return { tur: "yok" };
    const sha = await sha256Hex(metin);
    if (secenek.imlecSha !== undefined && secenek.imlecSha !== null && secenek.imlecSha !== sha) return { tur: "imlec_uyusmadi" };

    bitisiDenetle(ab);
    // Görüntü günü ayrı okunur; okunamazsa yükleme günü metnin günü diye yazılmaz, tarih boş kalır.
    const zaman = b.kaynak_kolu === "arsiv_tohum" ? await mevzuatSatirlari(ab, [kimlik]).then((m) => metinZamani([...m.values()][0]!)).catch(() => null) : zamanOku(b.alinma_zamani);
    const kunye: MevzuatKunye = {
      ...b.kunye,
      kaynak_kolu: sunumKolu(b.kaynak_kolu),
      ...(zaman === null ? {} : { alinma_zamani: zaman }),
      tamlik: b.tamlik,
    };
    return { tur: "bulundu", kunye, kaynak: b.kaynak, metin, ham_sha256: sha, ayiklama };
  } catch (e) {
    if (e instanceof CagriBitti) throw e;
    try {
      gunluk(ab, "arsiv_getir_uyari", { uyari: `${HATA}beklenmeyen` });
    } catch {
      // yoksay
    }
    return { tur: "hata", sebep: "baglanti_kesildi" };
  }
}

// --- resmi_gazete_ara -------------------------------------------------------------------------------------------------------

export type ArsivRgFihristi = { kalemler: RGKalemi[]; uyarilar: string[]; basarisiz: Sebep | null };

/**
 * Bir günün (ve isteğe bağlı mükerrer sayının) arşivdeki fihrist kalemleri, sıra numarasına göre. ASLA fırlatmaz: hata `arsiv_kolu_hata/…` + `basarisiz` olur. Kalemler `kaynak_kolu`, `alinma_zamani` ve
 * `tamlik` taşır (`takip.ts` başlık düzeyinde yazar: `kismi`). Bayatlık kararı (bugün mü?) çağırana aittir.
 */
export async function arsivRgFihristi(ab: ArsivBaglami, gun: string, mukerrer: number | null, butceMs: number = RG_FIHRIST_BUTCESI_MS): Promise<ArsivRgFihristi> {
  const asim = (): ArsivRgFihristi => ({ kalemler: [], uyarilar: [`${HATA}zaman_asimi`], basarisiz: "zaman_asimi" });
  return butceyle(ab, () => arsivRgFihristiIc(ab, gun, mukerrer), butceMs, asim);
}

async function arsivRgFihristiIc(ab: ArsivBaglami, gun: string, mukerrer: number | null): Promise<ArsivRgFihristi> {
  try {
    // `tr://rg/<gün>/` öneki mükerrer adreslerini (`tr://rg/<gün>/M<n>/<sıra>`) de kapsar: kesin süzgeç künyedendir.
    const onek = `tr://rg/${gun}/`;
    const sonuc = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik, kunye_json, tamlik, kaynak_kolu, alinma_zamani FROM belge WHERE tur = 'rg' AND kimlik >= ?1 AND kimlik < ?2 ORDER BY kimlik LIMIT ?3")
      .bind(onek, `${onek}\uffff`, RG_GUN_KALEM_AZAMI + 1)
      .all<BelgeSatiri>();
    const kalemler: RGKalemi[] = [];
    let kunyeHatasi = false;
    for (const s of sonuc.results.slice(0, RG_GUN_KALEM_AZAMI)) {
      const k = kunyeCoz(s.kunye_json);
      if (k === null || k.tip !== "rg") {
        kunyeHatasi = true;
        continue;
      }
      if (k.tarih !== gun || (k.mukerrer ?? null) !== mukerrer) continue;
      const zaman = zamanOku(s.alinma_zamani);
      // `tr_uri`: sıcak birincil anahtar `tr://rg/<tarih>[/M<n>]/<sıra>` zaten adrestir (`belgeKimligi`); künyede eksikse oradan tamamlanır (kaynak_oku ile okunabilsin).
      const adres = k.tr_uri ?? (s.kimlik.startsWith("tr://rg/") ? s.kimlik : null);
      kalemler.push({ ...k, tr_uri: adres, kaynak_kolu: sunumKolu(s.kaynak_kolu), ...(zaman === null ? {} : { alinma_zamani: zaman }), tamlik: s.tamlik });
    }
    kalemler.sort((a, b) => a.sira - b.sira);
    const uyarilar = [...(kunyeHatasi ? [`${HATA}kunye`] : []), ...(sonuc.results.length > RG_GUN_KALEM_AZAMI ? ["arsiv_kolu_kesildi/rg"] : [])];
    return { kalemler, uyarilar, basarisiz: kalemler.length === 0 && kunyeHatasi ? "ayristirma" : null };
  } catch {
    try {
      gunluk(ab, "arsiv_kolu_uyari", { uyari: `${HATA}beklenmeyen` });
    } catch {
      // yoksay
    }
    return { kalemler: [], uyarilar: [`${HATA}beklenmeyen`], basarisiz: "baglanti_kesildi" };
  }
}
