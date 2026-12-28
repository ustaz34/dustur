// Süreç içi kaynak çağırıcısı: kova bekçisi (`bekci.ts`) kaynaklara bu işlev üzerinden, kapı Worker'ının İÇİNDE gider.
//
// Python `adapters-tr/hukuk_tr/servis.py` `islem_ucu`'nun HTTP olmayan kısmının karşılığıdır (kimlik doğrulama, yönlendirme, 64 KiB gövde sınırı
// ve JSON ayrıştırma HTTP katmanıdır; taşınmadı). Eskiden aynı işi Türkiye'deki Python işçisine giden bir HTTP istemcisi yapardı; o istemci, işçi,
// Tunnel ve VPC bağlaması 2026-12-20'de emekli edildi. Dönüş tipi (`TrIsciYaniti`: sonuç + `retry_after_sn`) bekçinin devre kararının girdisi olarak korundu.
//
// Sıra (`islem_ucu` ile aynı):
//
//   1. `kaynak` ve `islem` tanımlayıcı kalıbına uymalı (`[a-z][a-z0-9_]*`), yoksa `ayristirma`/`bilinmeyen_islem`.
//   2. Manifest bulunur; `kanarya` dışında işlem manifestin `islemler`'inde olmalı. Yoksa `ayristirma`/`bilinmeyen_islem` (404).
//   3. Kaynak `aktif` değilse AĞ YOK: `izin_bekliyor` ya da `kaynak_aktif_degil` (gövde bakılmaz; geçersiz gövde durumu değiştirmez).
//   4. İşlem `kanarya` ise işlem manifestin `kanarya.islem`'i, gövde `kanarya.govde`'nin temiz kopyası olur (arayanın gövdesi yok sayılır). Metni kapalı kaynakta (`metin: yok`) `getir` AĞ YOK: `ayristirma`/`metin_verilmiyor`.
//   5. Gövde üretilmiş Ajv doğrulayıcısından geçer (`sema.ts`); geçmezse `ayristirma`/`gecersiz_govde`. Gövde önce JSON'a çevrilip geri okunur
//      (Python'a telde JSON olarak ulaşırdı: `undefined`, işlev, `Map` vb. kalmaz; döngü/BigInt/aşırı derinlik `gecersiz_govde` olur).
//   6. Adaptörün tarih alanları gerçek takvim tarihi olmalı (`ayristirma`/`gecersiz_tarih`; `Adaptor.tarihAlanlari`).
//   7. İstemci kaynak başına TEK örnektir (çerezler ve hız aralığı örnek başınadır): modül düzeyi `Map`, DO/izole ömrünce yaşar.
//   8. Adaptör `ISLEM_ZAMAN_ASIMI_MS` (45 sn) ile yarıştırılır; aşımda `zaman_asimi`/`islem_suresi` ve terk edilen adaptörün sonraki istekleri reddedilir (iptal görünümü).
//   9. Sonuç JSON'a çevrilip geri okunur (telde olacağı hale gelir) ve `IsciCevabi` (zod) ile doğrulanır; geçmezse `ayristirma`/`isci_semasi`,
//      serileştirilemezse (döngü, BigInt) `ayristirma`/`ic_hata`.
//  10. Hata eşleme: `AdaptorHatasi` → `{tamam:false, sebep, ayrinti}` + `retryAfterSn`; başka her istisna (`TypeError`, `RangeError`, …) →
//      `ayristirma`/`ic_hata`. İstisnanın iletisi (sorgudan parça taşıyabilir) hiçbir yere yazılmaz: yalnız sınıf adı günlüğe girer.
//
// Bu işlev beklenen hiçbir durumda (ve beklenmeyen hiçbirinde) istisna fırlatmaz; bekçi yuvayı her zaman bırakır.
//
// Python'dan sapmalar (gerekçeleriyle):
// - Dönüş tipi denetimi (`_cevap_govdesi`: arama `AramaSonucu`, getir `Belge`, sözlük `dict[str, str]`) işlevin ek açıklamasından okunurdu; TS'te
//   çalışma zamanı tipi yoktur. Yalnız `IsciCevabi` üst biçimi doğrulanır (tipler.ts: `AramaSonucu` | `Belge` | serbest nesne). Her adaptör kendi
//   testinde dönüş biçimini sınar. Python'da tip uyuşmazlığı 500'dü (kapıda `tr_isci_cevrimdisi`); burada `ayristirma`/`isci_semasi` (brief).
// - Yargıtay `sozluk` sonucunu Python bu çağırıcıda `{"sozluk": {...}}` ile sarardı; burada sarma YOKTUR: o adaptör sonucu kendisi sarmalıdır.
// - Kayıt/uyum eksikleri (Python açılışta `YapilandirmaHatasi`): adaptör yoksa `ayristirma`/`adaptor_yok`, adaptörde işlem yoksa `islem_yok`,
//   gövde şeması yoksa `sema_yok` (Python'daki `[adaptor_yok]`/`[islem_yok]`/`[sema_yok]` etiketleri). Sabit dizgilerdir.
// - Tarih alanları `Date`'e ÇEVRİLMEZ: Python'da adaptörler `date | str` kabul eder ve `tarih_coz` metni kendisi de çevirir; burada alan değeri
//   doğrulanır ve `YYYY-AA-GG` metni olarak kalır (adaptör `ortak.ts` `tarihCoz` ile kendi tipine çevirir).
//
// PDF.js ayrıştırması (`pdf.ts`) iptal EDİLEMEZ: 45 sn yarışı kaybolan çağrının arka plandaki işi sürer (sonucu atılır, reddi yutulur). Aynısı
// `AbortSignal` yok sayan her adaptör için geçerlidir; istemcinin kendi istek sınırı (20 sn; Uyuşmazlık aramasında 35, köprülü kaynakta 30 sn) ve hız aralığı bu işi yine sınırlar.
//
// Günlük (Python `servis.py` `_Koruma._yaz` alanları): çağrı başına tek satır `{zaman, kova, kaynak, islem, olay: "cevap", durum: "ok" | "hata", sebep?,
// istisna?, sure_ms}`. Sorgu, gövde, `ayrinti` ve istisna iletisi hiçbir koşulda yazılmaz; `istisna` yalnız sınıf adıdır.

import type { Env } from "../env";
import { manifestler as paketliManifestler } from "../manifestler";
import { IsciCevabi, HataGovdesi, istanbulZamani, type CagriSonucu, type Sebep } from "../tipler";
import "./adaptorler/index";
import { semaYukle } from "./govde-semasi";
import { AdaptorHatasi } from "./hata";
import { KaynakIstemcisi, uaOlustur, type IstemciManifesti } from "./istemci";
import { adaptorBul, type Adaptor, type AdaptorIslemi } from "./kayit";
import { kanaryaGovdeleri, oGunYokMu, yinelemeSirasi } from "./kanarya-govdesi";
import { KOPRU_ISTEK_SINIRI_MS, kopruBaglamasi, kopruFetch } from "./kopru";

/**
 * Bir adaptör çağrısının (kova beklemesi, tüm kaynak istekleri ve yerel işleme dahil) toplam süre sınırı (`servis.py` `ISLEM_ZAMAN_ASIMI_SN`).
 * `KaynakIstemcisi`'nin tek istek sınırı 20 sn'dir (köprülü kaynakta `KOPRU_ISTEK_SINIRI_MS`; adaptör tek istekte başkasını verebilir); çok istekli işlemler bunu aşabilir.
 */
export const ISLEM_ZAMAN_ASIMI_MS = 45_000;

/** İşlem adı olarak her kaynakta geçerli, manifestte listelenmeyen ayrılmış ad (`servis.py` `KANARYA`). */
export const KANARYA = "kanarya";

/** Manifest tanımlayıcısı (`kaynak-manifest.schema.json` `Tanimlayici`). */
const TANIMLAYICI = /^[a-z][a-z0-9_]*$/;

/** Çağırıcının manifestten okuduğu alanlar (üretilen paket ve test manifestleri bunu sağlar). */
export type CagirManifesti = IstemciManifesti & {
  /** Çıkış yolu (`worker`, `tr`, `kap`, `olculecek`): `kap` kaynakların istekleri TLS köprüsünden geçer (`kopru.ts`). Yoksa düz `fetch`. */
  readonly egress?: string;
  readonly durum: string;
  /** `yok`: yalnız künye verilir, `getir` çalışmaz. */
  readonly metin?: string | null;
  readonly islemler: readonly string[];
  readonly kanarya: { readonly islem: string; readonly govde: Readonly<Record<string, unknown>> };
  /** Dolu ve kaynağın kendi gövde şeması yoksa ortak şema kullanılır (`sema.ts`). */
  readonly genel_adaptor?: unknown;
};
export type CagirManifestleri = { readonly kaynaklar: Readonly<Record<string, CagirManifesti>> };

export type CagirSecenekleri = {
  /** Yalnız testler içindir; üretimde 45 sn (`ISLEM_ZAMAN_ASIMI_MS`). */
  zamanAsimiMs?: number;
  /** Adaptörün tek isteğe verdiği ve köprülü kaynağın uzun süresi yok sayılır: hiçbir istek 20 sn'yi aşmaz (toplu çağrı: `toplu/pay.ts`). */
  kisaSure?: boolean;
  /**
   * Kaynak istekleri için `fetch` (testler sahte verir; verilmezse Workers `fetch`'i, `egress: kap` kaynaklarda köprü bağlaması). Her `fetchFn` kendi istemci
   * önbelleğini kullanır. Üretimde bu seçenek VERİLMEZ: enjekte edilen `fetchFn` köprüyü atlar, yalnız test dikişidir.
   */
  fetchFn?: typeof fetch;
  /** @internal Yalnız testler: üretilmiş paket yerine bu manifestler kullanılır. */
  manifestler?: CagirManifestleri;
  /** @internal Yalnız testler: günlük satırı alıcısı (verilmezse `console.log(JSON.stringify(satir))`). */
  gunluk?: (satir: Readonly<Record<string, unknown>>) => void;
};

/** Bir kaynak çağrısının yanıtı: bekçiye dönen sonuç ve (varsa) kaynağın bildirdiği bekleme süresi. */
export type TrIsciYaniti = {
  sonuc: CagriSonucu;
  /** Kaynak hatasının `retry_after_sn` değeri (yoksa `null`); bekçi devre süresini uzatmakta kullanır. */
  retryAfterSn: number | null;
  /** Kaynağın verdiği ham `Retry-After` (sn; `AdaptorHatasi.kaynakRetryAfterSn`); vermediyse anahtar yok. Tel gövdesinin ve `sonuc`un parçası DEĞİLDİR: yalnız bekçinin günlük satırı için. */
  kaynakRetryAfterSn?: number;
};

// --- sonuç kurucuları ----------------------------------------------------------------------------

const hataYaniti = (sebep: Sebep, ayrinti: string | null = null, retryAfterSn: number | null = null): TrIsciYaniti => ({
  // `ayrinti` yoksa (ya da null ise) anahtar hiç yazılmaz.
  sonuc: ayrinti === null ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti },
  retryAfterSn,
});
const ayristirma = (ayrinti: string): TrIsciYaniti => hataYaniti("ayristirma", ayrinti);

/** `_kapali_kaynak_cevabi`: aktif olmayan kaynak. `izin_bekliyor` kendi sebebini taşır; `olculecek`/`kapali` `kaynak_aktif_degil` olur. */
function kapaliKaynakYaniti(manifest: CagirManifesti): TrIsciYaniti {
  return hataYaniti(manifest.durum === "izin_bekliyor" ? "izin_bekliyor" : "kaynak_aktif_degil");
}

// --- istemci önbelleği (kaynak başına tek örnek) --------------------------------------------------

/** Varsayılan `fetch` ile kurulan istemciler (kaynak kimliği → istemci). Çerezler ve hız aralığı örnek başınadır: süreç boyunca tek örnek. */
const istemciler = new Map<string, KaynakIstemcisi>();
/** Enjekte edilen `fetch` başına ayrı önbellek (testler birbirinin çerezini/hız durumunu görmez; `fetchFn` çöpe giderse önbellek de gider). */
const ozelIstemciler = new WeakMap<typeof fetch, Map<string, KaynakIstemcisi>>();
/** `egress: kap` kaynakların istemcileri, köprü bağlaması başına (bağlama değişirse eski bağlamaya bağlı istemci yeniden kullanılmaz). */
const kopruIstemcileri = new WeakMap<object, Map<string, KaynakIstemcisi>>();

/**
 * Kaynak başına tek `KaynakIstemcisi` (`kayit.py` `istemci`). UA ya da manifest değiştiyse (`UA_ILETISIM` değişkeni güncellendi; testlerde başka manifest)
 * eski örnek kapatılıp yenisi kurulur. UA geçersizse `AdaptorHatasi("ayristirma", "yapilandirma")` fırlar (istek hiç çıkmaz).
 */
function istemciAl(env: Env, kaynak: string, manifest: CagirManifesti, fetchFn: typeof fetch | undefined): KaynakIstemcisi {
  const ua = uaOlustur(env.UA_ILETISIM);
  let harita = istemciler;
  let kullanilacak = fetchFn;
  let zamanAsimiMs: number | undefined;
  if (fetchFn !== undefined) {
    let ozel = ozelIstemciler.get(fetchFn);
    if (ozel === undefined) ozelIstemciler.set(fetchFn, (ozel = new Map()));
    harita = ozel;
  } else if (manifest.egress === "kap") {
    // `kap`: istekler TLS köprüsünden gider. Bağlama yoksa AÇIK hata; düz `fetch`'e SESSİZCE düşülmez (düz fetch bu kaynakta 526 verir ve köprünün güvencelerini atlar).
    const baglama = kopruBaglamasi(env);
    if (baglama === undefined) throw new AdaptorHatasi("ayristirma", "kopru_yok");
    let ozel = kopruIstemcileri.get(baglama);
    if (ozel === undefined) kopruIstemcileri.set(baglama, (ozel = new Map()));
    harita = ozel;
    kullanilacak = kopruFetch(baglama, { devreKesiciSn: manifest.devre_kesici_sn });
    zamanAsimiMs = KOPRU_ISTEK_SINIRI_MS;
  }
  const mevcut = harita.get(kaynak);
  if (mevcut !== undefined && mevcut.ua === ua && mevcut.manifest === manifest) return mevcut;
  void mevcut?.kapat();
  const yeni = new KaynakIstemcisi(manifest, ua, { ...(kullanilacak === undefined ? {} : { fetchFn: kullanilacak }), ...(zamanAsimiMs === undefined ? {} : { zamanAsimiMs }) });
  harita.set(kaynak, yeni);
  return yeni;
}

/** @internal Yalnız testler: varsayılan `fetch` istemcilerini kapatır (çerezleri siler) ve önbelleği boşaltır (`kayit.py` `istemcileri_kapat`). */
export async function istemcileriKapat(): Promise<void> {
  const kapatilacak = [...istemciler.values()];
  istemciler.clear();
  for (const istemci of kapatilacak) await istemci.kapat();
}

// --- yardımcılar ----------------------------------------------------------------------------------

/** Gövdeyi telde olacağı hale getirir (JSON gidiş-dönüş) ve nesne olduğunu denetler; kullanılamazsa `null` (`_govde_nesnesi`). */
function govdeNesnesi(ham: unknown): Record<string, unknown> | null {
  try {
    const metin = JSON.stringify(ham);
    if (metin === undefined) return null; // undefined, işlev, sembol
    const veri: unknown = JSON.parse(metin);
    return veri !== null && typeof veri === "object" && !Array.isArray(veri) ? (veri as Record<string, unknown>) : null;
  } catch {
    return null; // döngüsel yapı, BigInt, aşırı derinlik (RangeError), toJSON hatası
  }
}

/** `YYYY-AA-GG` ve gerçek bir takvim günü (yıl 0001–9999; Python `date.fromisoformat`). */
function takvimGunuMu(metin: string): boolean {
  const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(metin);
  if (e === null) return false;
  const yil = Number(e[1]);
  const ay = Number(e[2]);
  const gun = Number(e[3]);
  if (yil < 1 || ay < 1 || ay > 12 || gun < 1) return false;
  const artik = yil % 4 === 0 && (yil % 100 !== 0 || yil % 400 === 0);
  const aydakiGun = ay === 2 ? (artik ? 29 : 28) : ay === 4 || ay === 6 || ay === 9 || ay === 11 ? 30 : 31;
  return gun <= aydakiGun;
}

/** `_tarihleri_cevir`: tarih alanları metinse gerçek takvim günü olmalı (`ayristirma`/`gecersiz_tarih`). Değer değişmez (bkz. dosya başı notu). */
function tarihleriDenetle(govde: Record<string, unknown>, alanlar: readonly string[] | undefined): void {
  for (const alan of alanlar ?? []) {
    const deger = govde[alan];
    if (typeof deger === "string" && !takvimGunuMu(deger)) throw new AdaptorHatasi("ayristirma", "gecersiz_tarih");
  }
}

/**
 * `_sureli_cagir`: `cagri()`'yı `ms` içinde bekler; sınır aşılırsa `AdaptorHatasi("zaman_asimi", "islem_suresi")` fırlatır. Yalnız BU sınırın
 * dolması çevrilir: adaptörün kendi `TimeoutError`'ı sınıflanmadan yükselir (`ic_hata`).
 *
 * Bir sözü iptal etmenin yolu yoktur: yarışı kaybeden adaptör arka planda sürer; sonucu atılır ve sonradan reddi işlenmemiş ret olmaz (`Promise.race` yarışa
 * giren her sözü izler). Ama sınır dolunca `iptal` sinyali iptal edilir: `cagri`'ya verilen istemci görünümü (`KaynakIstemcisi.iptalGorunumu`) terk edilen adaptörün
 * YENİ istek/yönlendirme/hız beklemesi başlatmasını engeller (R3 M-1: bekçinin `eszamanli:1` varsayımı, yeni çağrı gelince eski adaptörün kaynağa istek atmasıyla
 * bozulmasın). Uçuştaki tek istek kendi süre sınırında biter. Zamanlayıcı her durumda temizlenir.
 */
async function sureliCagir<T>(cagri: (iptal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const kontrol = new AbortController();
  const asim = new Promise<never>((_, reddet) => {
    zamanlayici = setTimeout(() => {
      const hata = new AdaptorHatasi("zaman_asimi", "islem_suresi");
      kontrol.abort(hata); // önce iptal: terk edilen adaptörün sonraki istekleri artık reddedilir
      reddet(hata);
    }, ms);
  });
  const is = Promise.resolve().then(() => cagri(kontrol.signal)); // eşzamanlı fırlatma da reddedilmiş söze dönüşür
  try {
    return await Promise.race([is, asim]);
  } finally {
    clearTimeout(zamanlayici);
  }
}

/** İstisnanın SINIF ADI (günlük için); iletisi asla. Güvenli bir tanımlayıcı değilse `bilinmeyen`. */
function sinifAdi(hata: unknown): string {
  try {
    const ad = hata !== null && typeof hata === "object" ? (hata as { constructor?: { name?: unknown } }).constructor?.name : typeof hata;
    return typeof ad === "string" && /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(ad) ? ad : "bilinmeyen";
  } catch {
    return "bilinmeyen";
  }
}

/**
 * R3 M-7: `ayrinti` kaynaktan gelen metin olabilir (Bedesten `FMTE` ≤ 200 karakter) ve zarf notlarına (`ayrinti.<kaynak>: ...`) girer; uzaktan denetlenen metindir. Markdown/HTML'de
 * anlam taşıyan karakterler (`` ` * [ ] < > | \ ~ # { } & ``) ile denetim (`Cc`) ve biçim (`Cf`: yön değiştirme, sıfır genişlik) karakterleri BOŞLUKLA değiştirilir, boşluk dizileri tek
 * boşluğa iner. Sabit kodlar (`belge_servisi`, `kopru_isinma`, `http_404` …) ve Türkçe düz metin değişmez; `_ . : / ; = - ' ( ) ,` korunur. Süzme sonrası boşsa `null`.
 */
const AYRINTI_SUZULECEK = /[`*[\]<>|\\~#{}&]|[\p{Cc}\p{Cf}]/gu;
export function ayrintiSuz(ayrinti: string | null): string | null {
  if (ayrinti === null) return null;
  const suzulmus = ayrinti.replace(AYRINTI_SUZULECEK, " ").replace(/ {2,}/g, " ").trim();
  return suzulmus === "" ? null : suzulmus;
}

/** `_hata_cevabi`: `AdaptorHatasi` → yanıt. Tel biçimi (`HataGovdesi`) sağlanmıyorsa (ör. tamsayı olmayan `retryAfterSn`) `isci_semasi`. */
function adaptorHatasiYaniti(hata: AdaptorHatasi): TrIsciYaniti {
  const govde = HataGovdesi.safeParse({ sebep: hata.sebep, ayrinti: ayrintiSuz(hata.ayrinti), retry_after_sn: hata.retryAfterSn });
  if (!govde.success) return ayristirma("isci_semasi");
  const yanit = hataYaniti(govde.data.sebep, govde.data.ayrinti, govde.data.retry_after_sn);
  return hata.kaynakRetryAfterSn === null ? yanit : { ...yanit, kaynakRetryAfterSn: hata.kaynakRetryAfterSn };
}

/**
 * Adaptör sonucunu `IsciCevabi` ile doğrular ve `{tamam:true, veri}` yapar (`_cevap_govdesi` üst biçimi; bkz. dosya başı notu).
 *
 * Sonuç önce JSON'a çevrilip geri okunur (Python `model_dump(mode="json")` paritesi): `NaN`/`Infinity` → `null`, sınıf örnekleri düz nesne, işlev değerli ve
 * `undefined` alanlar düşer. Böylece bekçiden DO RPC'siyle çıkan değerde (yapısal klon) işlev/`undefined`/`Map` ya da sınıf örneği kalmaz. Serileştirilemeyen sonuç
 * (döngü, BigInt, `toJSON` hatası, aşırı derinlik) istisna fırlatır ve çağıranda `ayristirma/ic_hata` olur; serileştirilemeyen DEĞER (`undefined`, işlev, sembol) ise
 * sonuç yokluğudur: `ayristirma/isci_semasi`.
 */
function sonucYaniti(sonuc: unknown): TrIsciYaniti {
  const metin = JSON.stringify(sonuc);
  if (metin === undefined) return ayristirma("isci_semasi");
  const cevap = IsciCevabi.safeParse({ sonuc: JSON.parse(metin) });
  if (!cevap.success || !("sonuc" in cevap.data)) return ayristirma("isci_semasi");
  return { sonuc: { tamam: true, veri: cevap.data.sonuc }, retryAfterSn: null };
}

type GunlukBilgisi = { kova?: string; kaynak?: string; islem?: string; istisna?: string };
/** `kanaryaSirasi`: birden çok güne bakan kanaryada son sorulan gün (`yinelemeSirasi`). */
type CagriBilgisi = GunlukBilgisi & { kanaryaSirasi?: number | null };

// --- çağırıcı --------------------------------------------------------------------------------------

/**
 * Kaynak adaptörünü süreç içinde çağırır ve ayrıntılı yanıt verir (sonuç + `retry_after_sn`). Hiçbir durumda istisna fırlatmaz; hepsi `CagriSonucu` olur.
 * Kova bekçisi bunu kullanır (`bekci.ts`).
 */
export async function kaynakCagirAyrintili(
  env: Env,
  kaynak: string,
  islem: string,
  govde: unknown,
  secenekler: CagirSecenekleri = {},
): Promise<TrIsciYaniti> {
  const baslangic = Date.now();
  const bilgi: CagriBilgisi = {};
  let yanit: TrIsciYaniti;
  try {
    yanit = await isle(env, kaynak, islem, govde, secenekler, bilgi);
  } catch (hata) {
    // AdaptorHatasi: kaynak hatası (200 + {hata}); başka her şey: iç hata. İletiler (sorgudan parça taşıyabilir) yutulur.
    if (hata instanceof AdaptorHatasi) {
      yanit = adaptorHatasiYaniti(hata);
    } else {
      bilgi.istisna = sinifAdi(hata);
      yanit = ayristirma("ic_hata");
    }
  }
  if (!yanit.sonuc.tamam && bilgi.kanaryaSirasi !== undefined) yanit = { ...yanit, sonuc: { ...yanit.sonuc, kanaryaSirasi: bilgi.kanaryaSirasi } };
  gunlukYaz(secenekler.gunluk, bilgi, yanit, Date.now() - baslangic);
  return yanit;
}

async function isle(env: Env, kaynak: string, islem: string, govde: unknown, secenekler: CagirSecenekleri, bilgi: CagriBilgisi): Promise<TrIsciYaniti> {
  // 1. Tanımlayıcı kalıbı: adres parçası olarak başka bir şey girmez (ve ad `__proto__` gibi şeyler içermez).
  if (!TANIMLAYICI.test(kaynak) || !TANIMLAYICI.test(islem)) return ayristirma("bilinmeyen_islem");

  // 2. Manifest ve işlem. Kaynak/işlem adları (kullanıcı girdisi) bilinmiyorsa günlüğe de yanıta da girmez.
  const manifestler: CagirManifestleri = secenekler.manifestler ?? paketliManifestler;
  const manifest = Object.hasOwn(manifestler.kaynaklar, kaynak) ? manifestler.kaynaklar[kaynak] : undefined;
  const kanarya = islem === KANARYA;
  if (manifest === undefined || !(kanarya || manifest.islemler.includes(islem))) return ayristirma("bilinmeyen_islem");
  bilgi.kova = manifest.kova;
  bilgi.kaynak = kaynak;
  bilgi.islem = islem;

  // 3. Aktif olmayan kaynak: ağ yok.
  if (manifest.durum !== "aktif") return kapaliKaynakYaniti(manifest);

  // 4. Kanarya: işlem ve gövde manifestten gelir (arayanın gövdesi yok sayılır); göreli günlü gövde birden çok güne açılır, arayandan yalnız yeniden denenecek günün sırası okunur (`kanarya-govdesi.ts`).
  const adaptorIslemi = kanarya ? manifest.kanarya.islem : islem;
  const hamGovdeler: readonly unknown[] = kanarya ? kanaryaGovdeleri(manifest.kanarya.govde, (govde as { sira?: unknown } | null | undefined)?.sira) : [govde];
  if (adaptorIslemi === "getir" && manifest.metin === "yok") return ayristirma("metin_verilmiyor");

  // Kayıt ve gövde şeması uyumu (Python açılışta denetlerdi).
  const adaptor: Adaptor | undefined = adaptorBul(kaynak);
  if (adaptor === undefined) return ayristirma("adaptor_yok");
  const islev: AdaptorIslemi | undefined = Object.hasOwn(adaptor.islemler, adaptorIslemi) ? adaptor.islemler[adaptorIslemi] : undefined;
  if (islev === undefined) return ayristirma("islem_yok");
  const { govdeGecerliMi, ortakSema, semaVarMi } = await semaYukle();
  const genel = ortakSema(manifest);
  if (!semaVarMi(kaynak, adaptorIslemi, genel)) return ayristirma("sema_yok");

  // 5. Gövde: JSON nesnesi ve şemaya uygun. Şemayı geçemeyen gövde adaptöre ulaşmaz.
  const nesneler: Record<string, unknown>[] = [];
  for (const ham of hamGovdeler) {
    const nesne = govdeNesnesi(ham);
    if (nesne === null || !govdeGecerliMi(kaynak, adaptorIslemi, nesne, genel)) return ayristirma("gecersiz_govde");
    nesneler.push(nesne);
  }

  // 6. Tarih alanları (`tarihAlanlari` düz nesnedir: `constructor`/`toString` gibi işlem adları kalıtılmış işlev bulmamalı).
  const tarihAlanlari = adaptor.tarihAlanlari;
  for (const nesne of nesneler) tarihleriDenetle(nesne, tarihAlanlari !== undefined && Object.hasOwn(tarihAlanlari, adaptorIslemi) ? tarihAlanlari[adaptorIslemi] : undefined);

  // 7. İstemci (kaynak başına tek örnek). UA geçersizse AdaptorHatasi("ayristirma", "yapilandirma") fırlar.
  const istemci = istemciAl(env, kaynak, manifest, secenekler.fetchFn);

  // 8. Adaptör, toplam süre sınırıyla.
  const sonuc = await sureliCagir(async (iptal) => {
    for (const [i, nesne] of nesneler.entries()) {
      if (nesneler.length > 1) bilgi.kanaryaSirasi = yinelemeSirasi(i);
      try {
        return await islev(istemci.iptalGorunumu(iptal, secenekler.kisaSure), nesne);
      } catch (hata) {
        if (i === nesneler.length - 1 || !oGunYokMu(hata)) throw hata;
      }
    }
    return undefined; // gövde listesi boş olmaz
  }, secenekler.zamanAsimiMs ?? ISLEM_ZAMAN_ASIMI_MS);

  // 9. Sonuç şeması.
  return sonucYaniti(sonuc);
}

/** `olay: "cevap"` satırı. Günlük yazımı çağrıyı asla düşürmez. */
function gunlukYaz(alici: CagirSecenekleri["gunluk"], bilgi: GunlukBilgisi, yanit: TrIsciYaniti, sureMs: number): void {
  try {
    const hata = !yanit.sonuc.tamam;
    const satir: Record<string, unknown> = {
      zaman: istanbulZamani(Date.now()),
      kova: bilgi.kova ?? null,
      kaynak: bilgi.kaynak ?? null,
      islem: bilgi.islem ?? null,
      olay: "cevap",
      durum: hata ? "hata" : "ok",
    };
    if (!yanit.sonuc.tamam) satir.sebep = yanit.sonuc.sebep;
    if (bilgi.istisna !== undefined) satir.istisna = bilgi.istisna;
    satir.sure_ms = Math.max(sureMs, 0);
    (alici ?? ((s) => console.log(JSON.stringify(s))))(satir);
  } catch {
    // günlük yardımcısı asla çağrıyı düşürmez
  }
}
