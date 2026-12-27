// Bedesten (Adalet Bakanlığı) mevzuat işlemleri (Python `adapters-tr/hukuk_tr/adaptorler/bedesten_mevzuat.py` portu).
//
// Ayrı bir adaptör DEĞİLDİR: `bedesten.ts` (Task 6) bu altı işlevi `bedesten` adaptörünün `islemler` nesnesine koyar (`ara`, `getir` ile birlikte sekiz işlem;
// `sources/bedesten.yaml`). Bu modül `Adaptor` dışa aktarmaz ve kayıt defterine kendisi kaydolmaz. Ortak yardımcılar `../bedesten-ortak.ts`'tedir (içtihat modülüyle
// aynı zarf, belge ve doğrulama kuralları); kaynaktan bağımsız olanlar `../ortak.ts`'tedir.
//
// İşlev imzası (`AdaptorIslemi`): `(istemci, govde) => Promise<unknown>`. `govde` kapının doğruladığı işçi gövdesidir; anahtarları Python işlevinin anahtar sözcük
// parametreleridir (`phrase`, `ad`, `mevzuat_no`, `turler`, `sayfa`, `boyut`, `mevzuat_id`, `madde_id`, `gerekce_id`; kaynak alan adı DEĞİL). Anahtar yoksa Python varsayılanı
// geçerlidir (`sayfa` = 1, `boyut` = 20; öteki `None`).
//
// Uçlar (kova `bedesten`: 1 istek / 3,5 sn; içtihatla aynı kova):
//
// - `mevzuatAra`: `POST https://bedesten.adalet.gov.tr/mevzuat/searchDocuments` → `AramaSonucu` (`MevzuatKunye` listesi).
// - `maddeAgaci`: `POST …/mevzuat/mevzuatMaddeTree` → `AramaSonucu` (özyinelemeli `MaddeDugumu` listesi).
// - `maddeGetir`: `POST …/mevzuat/getDocumentContent` (`documentType: MADDE`) → `Belge`.
// - `mevzuatMetni`: `POST …/mevzuat/getDocumentContent` (`documentType: MEVZUAT`) → `Belge`.
// - `gerekceGetir`: `POST …/mevzuat/getGerekceContent` → `Belge`.
// - `mevzuatTurleri`: `POST …/mevzuat/mevzuatTypes` → serbest nesne `{ turler: [{ kod, count, last_operation_date }], uyarilar }` (günlük değişiklik takibi; `arsiv/takip.ts`).
//
// Ölçülmüş gerçekler (docs/olcum/2026-12-19-tr-f12-olcumu.md):
//
// - 6698 araması `mevzuatId 104383` ve `gerekceId: null` döndü; kayıt `kimlik = "bedesten_mevzuat:104383"` olur.
// - Madde ağacında bölüm düğümünün `maddeNo` değeri `null`'dır (`MaddeDugumu.madde_no` null).
// - `pageSize` en çok 20'dir; 21 gönderilince HTTP 200 ama `metadata.FMTE` döner (`ayristirma`). Adaptör fazlasını 20'ye kırpar ve `boyut_kirpildi` uyarısı ekler;
//   böylece 21 kaynağa hiç gitmez.
// - `getDocumentContent` 2026-12-19'da 404 `cm-service` döndü (yedek yol: `araclar/mevzuat.ts`): `AdaptorHatasi("http_404", "belge_servisi")`. 2026-12-22'de `MADDE` da `MEVZUAT` da 200
//   döndü ve metinler okundu. Aynı kural `getGerekceContent` için de uygulanır.
//
// ÖLÇÜLDÜ (Task 6, docs/olcum/2026-12-mevzuat-turleri.json; Cloudflare çıkışı, 8 istek): arama isteği `pageSize`, `pageNumber`, `mevzuatNo` ve `mevzuatTurList` (tür KODLARI,
// `mevzuat-turleri.ts`) alanlarıyla çalışır; yanıt `data.mevzuatList`, `data.total`, öğede `mevzuatId` (metin), `mevzuatNo` (SAYI), `mevzuatAdi`, `mevzuatTur` (NESNE:
// `{id, name, description, maddeSonuRegex}`; `name` tür kodu, `id` sayısal kod), `mevzuatTertip` (sayı), `resmiGazeteTarihi` (ISO tarih-saat, saat dilimsiz, ya da null),
// `resmiGazeteSayisi` (metin, `"20211 (Mükerrer)"` olabilir), `gerekceId` (hep null görüldü). `metadata.FMTY` `SUCCESS` geldi.
//
// ÖLÇÜLDÜ (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md): `phrase` ada ve belge metnine bakar, sözcüklerin hepsi zorunludur; `mevzuatAdi` yalnız ada bakar, sözcükler yan yana ve sırayla aranır, işleç
// dili yoktur; `mevzuatNo` o numaralı bütün türleri getirir. Hangisinin ne zaman kullanılacağı `araclar/mevzuat.ts`'tedir.
//
// ÖLÇÜLDÜ (docs/olcum/2026-12-22-bedesten-madde-agaci.md): madde ağacında kök ve her düğüm aynı alanları taşır: `children` (her zaman dizi), `maddeId` (metin), `maddeNo` (SAYI ya da null),
// `maddeBaslik` (`Madde No: 344 - Vergi ziyaı cezası`; kenar başlığı yoksa `Madde No: 8`), `guncellemeTarihi`, `title`, `description`, `gerekceId`, `parentMaddeId`, `mevzuatId` ve
// `content` (hep null). Ağaç eski baskıları da taşır, aynı baskıda aynı numarayı iki düğüm taşıyabilir (bkz. `maddeAgaci`). Belge isteği `documentType` (`MADDE`, `MEVZUAT`) ve `id` alanlarıyla çalışır.
//
// DOĞRULANMADI: `gerekceId` (gerekçe isteği) alan adı ile aşağıdaki aday anahtar takma adları (`kanunNo`, `mevzuatAd`, `mevzuatTuru`, `rgTarihi`, `rgSayisi`) en iyi tahmindir;
// adlı sabitlerde toplanır, canlı ölçüm yanlış çıkarsa yalnız o sabitler değişir. Yanıt savunmacı okunur: mevzuat numarası, ad ve tür için küçük bir aday anahtar kümesi vardır. Aday anahtarlar YALNIZ varlık önekli adlardır (`mevzuatNo`,
// `kanunNo`, `mevzuatAdi`, `mevzuatTur`, `maddeBaslik` ...); çıplak ve genel adlar (`no`, `adi`, `tur`, `tertip`, `baslik`) aday değildir: başka bir alanın değeri
// sessizce numara, ad ya da tür sanılır, yanlış bir atıf üretirdi. Değeri dolu ilk aday kullanılır (null ve boşluktan ibaret metin "yok" sayılır); birden çok aday doluysa
// ve okunan değerleri farklıysa hangisinin doğru olduğu bilinemez: alan okunamamış sayılır. Kimliği, numarası ya da adı okunamayan öğe atlanır ve
// `ayristirma_kaymasi_olasi` uyarısı yazılır; çökmez. Tür nesnesi `name` (metin) ve `id` (tamsayı) birlikte varsa okunur; ad ile kod ölçülen sözlüğe (`BEDESTEN_MEVZUAT_TURLERI`)
// göre çelişiyorsa (`{id: 1, name: "YONETMELIK"}`), alanlardan biri yoksa ya da başka biçimdeyse okunmaz (okunamayan tür: `tur = ""`, Kanun sayılmaz).
//
// `MevzuatKunye.tur` Bedesten tür KODUDUR (`KANUN`, `YONETMELIK`, `KKY`, `TEBLIGLER` ...; sayı gelirse kodun metni). Kodlar `mevzuat-turleri.ts`'tedir.
//
// `tr_uri` yalnız tür Kanun ve Düstur tertibi 4 ya da 5 ise (1960 sonrası seri; tertip 3, bilinmiyor ya da başka → `null`: `kanun-serisi.ts`; tertip 1–3 sessiz, tertip yok/okunamayan/1–5 dışı `tertip_bilinmiyor` uyarısı) `tr://kanun/<no>` olur (yönetmelik, tebliğ, CBK ve KHK künyeleri `null` taşır: bu türlerin adresi `tr-uri.ts` `mevzuatUri` ile kurulur
// ama künyeden üretilmez; Python eşliği). Mülga türler (`MULGA`, `MULGA_KHK`, `MULGA_CBK`: `mulgaTuruMu`) tertibe bakılmadan `tr://mulga/<no>` taşır (ÖLÇÜLDÜ 2026-12-22: 168 mülga kayıtta yinelenen
// numara yok; 818, 765 ve 743'ün tertibi 3). Tür karşılaştırması NFC + Türkçe küçük harf katlamasıyla yapılır; tür kodu olarak yalnız 1 (sayı ya da `"1"` metni) ve
// `{id: 1, name: "KANUN"}` nesnesi Kanun sayılır. Kanun numarası `kanunUri`'den önce normalleştirilir: baştaki sıfırlar atılır (`"06698"` →
// `"6698"`) ve `MevzuatKunye.mevzuat_no` da bu normalleşmiş değerdir (künye ile adres aynı numarayı taşır; mülga türlerde de öyle); öteki türlerde numara olduğu gibi kalır (`"0123"` bir
// yönetmelik numarası olabilir). Kanun numarası rakam dizisi değilse, yalnız sıfırlardan oluşuyorsa ya da 9 haneyi aşıyorsa öğe atılmaz: `tr_uri = null` ve
// `tr_uri_uretilemedi` uyarısı yazılır (`mevzuat_no` kaynaktaki hâliyle kalır).
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz; hız, devre kesici, UA ve host izin listesi `KaynakIstemcisi`'ndedir. Günlük yazılmaz (sorgu metni dahil).
//
// Python'dan farklar (çalışma zamanının doğası gereğidir):
//
// - `date` → `YYYY-AA-GG` dizgesi (`gunOku`); `ValueError`/`OverflowError` → `RangeError`.
// - Yıl 0001–0999 `rg_tarihi`: Python'un UÇTAN UCA sonucunu yansıtır. Python `date(999, 1, 1)` kabul eder ve künyeyi kurar; kapı serileştirilmiş yanıtı `isci_semasi` diye
//   reddederdi (`tipler.ts` `Tarih` yıl 1000+ ister). TS `MevzuatKunye.parse` aynı girdide `ZodError` (`ic_hata`) verirdi; bu yüzden adaptör açıkça
//   `AdaptorHatasi("ayristirma", "isci_semasi")` fırlatır (aramanın tamamı düşer). Adaylar çelişiyorsa (biri 0999-…) Python gibi tarih `null` + `ayristirma_kaymasi_olasi`
//   olur ve öğe kalır: hata yalnız künyeye gerçekten yazılacak tarih için verilir.
// - Python anahtar sözcük parametreleri (`mevzuat_ara(istemci, *, phrase=..., ...)`) tek `govde` nesnesidir (üstteki not).
// - `turkceKucuk`: Python `str.casefold()` yerine `toLowerCase()`; iki işlev 351 kod noktasında (Yunanca, Çerokice, `ß`, `ſ`, U+0149, U+1E9A ...) farklı sonuç verir, ama bu
//   farklı sonuçlardan hiçbiri (ne Python'unki ne buradaki) `"kanun"` değildir: tek kullanım yeri olan `"kanun"` ile eşitlik karşılaştırması aynı sonucu verir (Python ile tüm
//   Unicode üzerinde denendi).
// - JSON'da `1.0` ≡ `1` (`ortak.ts` başlığı): `mevzuatTur: 1.0` Python'da okunamayan tür, burada Kanun kodudur.
// - Madde ağacından eski baskıların düğümleri atılır (`eskiBaskilar`; ölçüm 2026-12-22); Python portu kaynağın bütün baskılarını verir. Kökün tarihini (`guncelleme_tarihi`) de yalnız burası verir.
// - `mevzuatTur` NESNESİ (`{id, name, ...}`) okunur: canlı ölçümde (Task 6) kaynağın gerçek biçimi bu çıktı; Python portu nesneyi okunamayan tür sayar. Künyenin `tur`u
//   `name` kodudur (`KANUN`, `KKY` ...); Kanun künyesi (`tr_uri`, Kanun süzgeci) böylece canlı yanıtla da çalışır.

import { AramaSonucu, Belge, MevzuatKunye, Tarih } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import {
  BELGE_KIMLIGI_KALIBI,
  KAYNAK,
  UYGULAMA_ADI,
  belgeIstegi,
  kimlikDenetle,
  turleriDenetle,
  veriyiAyikla,
} from "../bedesten-ortak";
import type { KaynakIstemcisi } from "../istemci";
import {
  bosMu,
  ekle,
  gunOku,
  kanunNoNormallestir,
  metinYaDaNone,
  metniDenetle,
  nesneMi,
  sayfalamaDenetle,
  tamEslesir,
  tamSayiMi,
  temizMetin,
} from "../ortak";
import { BEDESTEN_TUR_ID } from "../../mevzuat-turleri";
import { guncelKanunTertibiMi, kanunTertibiBilinmiyorMu, TERTIP_BILINMIYOR_UYARISI } from "../kanun-serisi";
import { gunGecerliMi } from "../saat-tr";
import { kanunUri, mevzuatUri, mulgaTuruMu } from "../truri";

/** `MevzuatKunye.kimlik` = `"bedesten_mevzuat:<mevzuatId>"`; `kaynak` adaptörün kimliğidir (`bedesten`). */
export const KIMLIK_ONEKI = "bedesten_mevzuat";

// --- uçlar ------------------------------------------------------------------------------------------------------------

export const MEVZUAT_ARAMA_URL = "https://bedesten.adalet.gov.tr/mevzuat/searchDocuments";
export const MADDE_AGACI_URL = "https://bedesten.adalet.gov.tr/mevzuat/mevzuatMaddeTree";
export const MEVZUAT_BELGE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getDocumentContent";
export const GEREKCE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getGerekceContent";
export const MEVZUAT_TURLERI_URL = "https://bedesten.adalet.gov.tr/mevzuat/mevzuatTypes";
export const MEVZUAT_RESMI_LINK_SABLONU = "https://mevzuat.adalet.gov.tr/mevzuat/{mevzuat_id}";

/** Mevzuat `pageSize` üst sınırı (ölçüldü: 21 gönderilince HTTP 200 + `FMTE`). Fazlası kırpılır. */
export const AZAMI_BOYUT = 20;

/** `mevzuatAra({mevzuat_no})` girdisi: yalnız ASCII rakam dizisi (çıplak kalıp; `tamEslesir` ile kullanılır, işçi şemasındaki pattern `^…$`). */
export const MEVZUAT_NO_KALIBI = /[0-9]{1,12}/;

/** Madde ağacı koruması: üst düzey düğümler derinlik 1'dir. Aşılırsa `AdaptorHatasi("ayristirma", ...)`. */
export const AGAC_AZAMI_DERINLIK = 50;
export const AGAC_AZAMI_DUGUM = 10_000;
/** Son baskının düğümleri kökle birlikte, dakikalar içinde yazılır; ölçülen en yakın eski baskı 54 gün geridedir. Kökten bu paydan çok eski düğüm son baskıda yoktur. */
export const SON_BASKI_PAYI_MS = 24 * 60 * 60 * 1000;

export const AD_AZAMI_KARAKTER = 1000;
export const TUR_AZAMI_KARAKTER = 100;
export const NUMARA_AZAMI_KARAKTER = 64;
/** Tür sayısal gelirse Kanun'a karşılık gelen kod (yalnız bu kod bilinir). */
export const KANUN_KODU = 1;

// --- istek alan adları (ÖLÇÜLDÜ: pageSize, pageNumber, phrase, mevzuatAdi, mevzuatNo, mevzuatTurList, mevzuatId, documentType, id; DOĞRULANMADI: gerekceId) -----------------

export const ISTEK_SAYFA_BOYUTU = "pageSize";
export const ISTEK_SAYFA_NO = "pageNumber";
export const ISTEK_ARAMA_IFADESI = "phrase";
export const ISTEK_MEVZUAT_ADI = "mevzuatAdi";
export const ISTEK_MEVZUAT_NO = "mevzuatNo";
export const ISTEK_TUR_LISTESI = "mevzuatTurList";
export const ISTEK_MEVZUAT_ID = "mevzuatId";
export const ISTEK_BELGE_TURU = "documentType";
export const ISTEK_BELGE_KIMLIGI = "id";
export const ISTEK_GEREKCE_ID = "gerekceId";
export const BELGE_TURU_MADDE = "MADDE";
export const BELGE_TURU_MEVZUAT = "MEVZUAT";

// --- yanıt alan adları (ÖLÇÜLDÜ: arama öğesinin ve madde ağacının alanları; DOĞRULANMADI: takma adlar, bkz. dosya başı) ---------------------------------

export const LISTE_ANAHTARI = "mevzuatList";
export const TOPLAM_ANAHTARI = "total";
// Aday anahtarlar yalnız varlık önekli adlardır; çıplak ve genel adlar (`no`, `adi`, `tur`, `tertip`, `baslik`) bilerek yoktur:
// başka bir alanın değeri sessizce numara/ad/tür sanılıp yanlış atıf (`tr://kanun/3`) üretmesin.
export const ID_ANAHTARLARI: readonly string[] = ["mevzuatId"];
export const NO_ANAHTARLARI: readonly string[] = ["mevzuatNo", "kanunNo"];
export const AD_ANAHTARLARI: readonly string[] = ["mevzuatAdi", "mevzuatAd"];
export const TUR_ANAHTARLARI: readonly string[] = ["mevzuatTur", "mevzuatTuru"];
/** ÖLÇÜLDÜ: `mevzuatTur` nesnesinin tür kodu (`KANUN`, `KKY` ...) ve sayısal kod alanları. */
export const TUR_NESNE_AD_ANAHTARI = "name";
export const TUR_NESNE_KOD_ANAHTARI = "id";
export const TERTIP_ANAHTARLARI: readonly string[] = ["mevzuatTertip"];
export const RG_TARIHI_ANAHTARLARI: readonly string[] = ["resmiGazeteTarihi", "rgTarihi"];
export const RG_SAYISI_ANAHTARLARI: readonly string[] = ["resmiGazeteSayisi", "rgSayisi"];
export const GEREKCE_ANAHTARLARI: readonly string[] = ["gerekceId"];
export const MADDE_ID_ANAHTARLARI: readonly string[] = ["maddeId"];
export const MADDE_NO_ANAHTARLARI: readonly string[] = ["maddeNo"];
export const MADDE_BASLIK_ANAHTARLARI: readonly string[] = ["maddeBaslik"];
export const COCUK_ANAHTARLARI: readonly string[] = ["children"];
export const GUNCELLEME_TARIHI_ANAHTARLARI: readonly string[] = ["guncellemeTarihi"];

// --- yanıt okuma yardımcıları --------------------------------------------------------------------------------------------

type Oge = Record<string, unknown>;

/** Aday anahtarlardan değeri dolu olanların değerleri, anahtar sırasıyla (null ve boşluktan ibaret metin atlanır). */
function doluAdaylar(oge: Oge, anahtarlar: readonly string[]): unknown[] {
  return anahtarlar.map((anahtar) => oge[anahtar]).filter((deger) => !bosMu(deger));
}

/** Aday anahtarlardan değeri dolu (null ve boşluktan ibaret metin değil) ilkinin değeri; hiçbiri yoksa `null`. */
function ilk(oge: Oge, anahtarlar: readonly string[]): unknown {
  const adaylar = doluAdaylar(oge, anahtarlar);
  return adaylar.length > 0 ? adaylar[0] : null;
}

/** Python `==` (okuyucu çıktıları: metin, `[metin, bool]`). */
function ayniMi(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => ayniMi(x, b[i]));
  return a === b;
}

/**
 * Dolu adayların hepsi `okuyucu` ile AYNI değere okunuyorsa o değer; hiçbiri yoksa, biri okunamıyorsa ya da değerler çelişiyorsa `null`. İki aday farklı şey söylüyorsa
 * hangisinin doğru olduğu bilinemez: değer üretilmez.
 */
function tutarli<T>(oge: Oge, anahtarlar: readonly string[], okuyucu: (deger: unknown) => T | null): T | null {
  const okunan = doluAdaylar(oge, anahtarlar).map(okuyucu);
  return okunan.length > 0 && okunan.every((o) => ayniMi(o, okunan[0])) ? okunan[0]! : null;
}

/** Kaynağın verdiği kimlik (`mevzuatId`, `maddeId`, `gerekceId`): pozitif tamsayı ya da güvenli belirteç metni. */
function kimlikOku(deger: unknown): string | null {
  let metin: string;
  if (tamSayiMi(deger)) metin = deger > 0 ? String(deger) : "";
  else if (typeof deger === "string") metin = deger;
  else return null;
  return tamEslesir(BELGE_KIMLIGI_KALIBI, metin) ? metin : null;
}

/** Python `len(metin) <= NUMARA_AZAMI_KARAKTER` (kod noktası sayar, UTF-16 kod birimi değil). Kod noktası sayısı kod birimi sayısının yarısı ile kendisi arasındadır. */
function numaraSinirinda(metin: string): boolean {
  if (metin.length <= NUMARA_AZAMI_KARAKTER) return true;
  if (metin.length > 2 * NUMARA_AZAMI_KARAKTER) return false;
  return Array.from(metin).length <= NUMARA_AZAMI_KARAKTER;
}

/** Mevzuat numarası, tertip, RG sayısı, madde numarası: pozitif tamsayı ya da kısa metin (denetim karakterleri temizlenir). */
function numaraOku(deger: unknown): string | null {
  if (tamSayiMi(deger)) return deger > 0 ? String(deger) : null;
  if (typeof deger === "string") {
    const metin = temizMetin(deger);
    return metin !== "" && numaraSinirinda(metin) ? metin : null;
  }
  return null;
}

/** Mevzuat adı ya da madde başlığı: temizlenmiş metin (en çok `AD_AZAMI_KARAKTER`); boşsa ya da metin değilse `null`. */
function adOku(deger: unknown): string | null {
  if (typeof deger !== "string") return null;
  const metin = temizMetin(deger, AD_AZAMI_KARAKTER);
  return metin !== "" ? metin : null;
}

/** NFC'ye normalleştirir ve Türkçe küçük harfe katlar (`İ` → `i`, `I` → `ı`); tür adı karşılaştırması içindir. */
export function turkceKucuk(metin: string): string {
  return metin.normalize("NFC").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
}

/**
 * Mevzuat türü → `[tür metni, Kanun mu]`; okunamıyorsa `null`.
 *
 * Metin ise kendisi: Kanun, Türkçe küçük harfe katlanınca `kanun` ya da tür kodu `"1"` ise. Tamsayı (bool değil) ise kodun metni: Kanun, kod 1 ise. Nesne
 * (`{id, name, ...}`; ÖLÇÜLEN biçim) ise `name` (kod metni; `id` ile birlikte zorunlu): Kanun, ad `KANUN` ve kod 1 ise; ad ile kod sözlükte çelişiyorsa
 * (`{id: 1, name: "YONETMELIK"}`, `{id: 7, name: "YONETMELIK"}`) okunamaz. Başka her şey (boş, liste, eksik alanlı nesne, kesirli sayı, bool) okunamaz: `null`.
 */
function turOku(deger: unknown): [string, boolean] | null {
  if (typeof deger === "string") {
    const metin = temizMetin(deger, TUR_AZAMI_KARAKTER);
    if (metin === "") return null;
    return [metin, turkceKucuk(metin) === "kanun" || metin === String(KANUN_KODU)];
  }
  if (tamSayiMi(deger)) return [String(deger), deger === KANUN_KODU];
  if (nesneMi(deger)) {
    const ad = deger[TUR_NESNE_AD_ANAHTARI];
    const kod = deger[TUR_NESNE_KOD_ANAHTARI];
    if (typeof ad !== "string" || !tamSayiMi(kod)) return null;
    const metin = temizMetin(ad, TUR_AZAMI_KARAKTER);
    if (metin === "") return null;
    const kanunAdi = turkceKucuk(metin) === "kanun";
    if (kanunAdi !== (kod === KANUN_KODU)) return null; // `KANUN` yalnız kod 1'dir; kod 1 yalnız `KANUN`dur
    const beklenen = BEDESTEN_TUR_ID.get(metin);
    if (beklenen !== undefined && beklenen !== kod) return null; // ölçülen sözlükle çelişen ad/kod çifti
    return [metin, kanunAdi];
  }
  return null;
}

/**
 * İsteğe bağlı alan (tertip, RG tarihi/sayısı, gerekçe kimliği, madde numarası/başlığı): yoksa/boşsa `null`, uyarı yok.
 *
 * Dolu aday varsa `tutarli` ile okunur: hepsi `okuyucu` ile AYNI değere okunuyorsa o değer; biri okunamıyorsa ya da adaylar çelişiyorsa (`rgTarihi` ile
 * `resmiGazeteTarihi` farklı günler söylüyorsa hangisinin doğru olduğu bilinemez) `null` ve `ayristirma_kaymasi_olasi`. Zorunlu alanlarla (numara, ad, tür) aynı
 * tutarlılık kuralıdır; "ilk dolu aday kazanır" yoktur.
 */
function istegeBagli<T>(oge: Oge, anahtarlar: readonly string[], okuyucu: (deger: unknown) => T | null, uyarilar: string[]): T | null {
  if (doluAdaylar(oge, anahtarlar).length === 0) return null;
  const deger = tutarli(oge, anahtarlar, okuyucu);
  if (deger === null) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  return deger;
}

/**
 * RG tarihi: `gunOku` (Türkiye takvim günü) ya da okunamıyorsa `null` (`RangeError`: Python `ValueError`/`OverflowError`). Yıl 0001–0999 da olduğu gibi döner: Python `date`
 * bunu kabul eder ve adaylar arası tutarlılık karşılaştırması (`tutarli`) Python'daki gibi bu dizgeler üzerinde yapılır; künye kurulurken `mevzuatKunyesi` bunu ayrıca ele alır.
 */
function rgTarihiOku(ham: unknown): string | null {
  try {
    return gunOku(ham);
  } catch (hata) {
    if (!(hata instanceof RangeError)) throw hata;
    return null;
  }
}

/** Ölçülen biçim: `2026-07-01T06:30:31.000+00:00`. Saat dilimi zorunludur: dilimsiz metni `Date.parse` çalışma ortamının yerel saatiyle okurdu. */
const AN_KALIBI = /[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,9})?(?:Z|[+-][0-9]{2}:[0-9]{2})/;

/** Düğümün `guncellemeTarihi` anı (Unix ms) ya da okunamıyorsa `null`. Gün ayrıca denetlenir: `Date.parse` takvimde olmayan günü sonraki aya kaydırır (`06-31` → 1 Temmuz). */
function anOku(deger: unknown): number | null {
  if (typeof deger !== "string" || !tamEslesir(AN_KALIBI, deger)) return null;
  if (!gunGecerliMi(Number(deger.slice(0, 4)), Number(deger.slice(5, 7)), Number(deger.slice(8, 10)))) return null;
  const an = Date.parse(deger);
  return Number.isNaN(an) ? null : an;
}

// --- mevzuat künyesi -----------------------------------------------------------------------------------------------------

/** Tek arama satırından `MevzuatKunye`; kurulamıyorsa `null` (öğe atlanır) ve `uyarilar`a gerekçe yazılır. */
function mevzuatKunyesi(oge: unknown, uyarilar: string[]): MevzuatKunye | null {
  if (!nesneMi(oge)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return null;
  }
  const mevzuatId = kimlikOku(ilk(oge, ID_ANAHTARLARI));
  let mevzuatNo = tutarli(oge, NO_ANAHTARLARI, numaraOku);
  const ad = tutarli(oge, AD_ANAHTARLARI, adOku);
  if (mevzuatId === null || mevzuatNo === null || ad === null) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // kimlik, numara ya da ad okunamadı: kaynak biçimi kaymış olabilir
    return null;
  }

  const tur = tutarli(oge, TUR_ANAHTARLARI, turOku);
  let turMetni = "";
  let kanunMu = false;
  if (tur === null) ekle(uyarilar, "ayristirma_kaymasi_olasi"); // tür yok/okunamadı/adaylar çelişiyor: öğe kalır, Kanun sayılmaz
  else [turMetni, kanunMu] = tur;

  let trUri: string | null = null;
  if (kanunMu || mulgaTuruMu(turMetni)) {
    const normalNo = kanunNoNormallestir(mevzuatNo);
    const adres = normalNo === null ? null : kanunMu ? kanunUri(normalNo) : mevzuatUri("mulga", normalNo);
    if (normalNo === null || adres === null) ekle(uyarilar, "tr_uri_uretilemedi"); // rakam dizisi değil, yalnız sıfır ya da çok haneli: adres üretilmez, öğe kalır
    else {
      mevzuatNo = normalNo; // künye ve adres aynı (normalleşmiş) numarayı taşır
      trUri = adres;
    }
  }

  const gerekceId = istegeBagli(oge, GEREKCE_ANAHTARLARI, kimlikOku, uyarilar);
  const tertip = istegeBagli(oge, TERTIP_ANAHTARLARI, numaraOku, uyarilar);
  // Kanun serisi koruması (Görev 12b ek 1): tertip 4/5 değilse (3 = 1960 öncesi, bilinmiyor, başka) adres üretilmez; aynı numara iki ayrı kanuna ait olabilir. Künye kalır, uyarı yazılmaz.
  // Mülga adres seriye bağlı değildir (dosya başı): 818'in tertibi 3'tür.
  if (kanunMu && !guncelKanunTertibiMi(tertip)) trUri = null;
  // 12b inceleme I-1: tertip BİLİNMİYORSA (alan yok/boş/okunamayan/tanınmayan) bu görünür olmalı: `tr_uri` yokluğunun sebebi kaynak biçiminin değişmesi olabilir. Eski seri (1–3) sessizdir. Yalnız Kanun türü.
  if (kanunMu && kanunTertibiBilinmiyorMu(tertip)) ekle(uyarilar, TERTIP_BILINMIYOR_UYARISI);
  const rgTarihi = istegeBagli(oge, RG_TARIHI_ANAHTARLARI, rgTarihiOku, uyarilar);
  // Yıl 0001–0999: Python künyeyi kurar (`date` kabul eder), kapı serileştirilmiş yanıtı `isci_semasi` diye reddederdi (`tipler.ts` `Tarih` yıl 1000+ ister). `MevzuatKunye.parse`
  // aynı girdide `ZodError` (`ic_hata`) verirdi; sonuç Python'unkiyle aynı olsun diye bu açıkça `ayristirma`/`isci_semasi` olur (aramanın tamamı düşer).
  if (rgTarihi !== null && !Tarih.safeParse(rgTarihi).success) throw new AdaptorHatasi("ayristirma", "isci_semasi");
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: KAYNAK,
    kimlik: `${KIMLIK_ONEKI}:${mevzuatId}`,
    mevzuat_no: mevzuatNo,
    ad,
    tur: turMetni,
    tertip,
    rg_tarihi: rgTarihi,
    rg_sayisi: istegeBagli(oge, RG_SAYISI_ANAHTARLARI, numaraOku, uyarilar),
    gerekce_id: gerekceId,
    resmi_link: MEVZUAT_RESMI_LINK_SABLONU.replace("{mevzuat_id}", mevzuatId),
    tr_uri: trUri,
  });
}

// --- işlemler ------------------------------------------------------------------------------------------------------------

/** Gövdede anahtar yoksa varsayılan; anahtar varsa (`null` dahil) değeri (Python anahtar sözcük parametresi: `sayfa=None` geçersizdir, hiç verilmemesi değil). */
function parametre(govde: Record<string, unknown>, ad: string, varsayilan: unknown): unknown {
  return Object.hasOwn(govde, ad) ? govde[ad] : varsayilan;
}

function mevzuatNoDenetle(mevzuatNo: unknown): void {
  if (mevzuatNo !== null && mevzuatNo !== undefined && !(typeof mevzuatNo === "string" && tamEslesir(MEVZUAT_NO_KALIBI, mevzuatNo))) {
    throw new AdaptorHatasi("ayristirma", "gecersiz_mevzuat_no");
  }
}

/**
 * Mevzuat arar (`searchDocuments`). Hiçbir süzgeç verilmezse hepsini listeler; sayfalamayı sunucu yapar.
 *
 * Gövde: `phrase` (ad ve belge metni) ve `ad` (yalnız mevzuat adı) metin ya da yok (boşluktan ibaret metin yok sayılır, gönderilmez); `mevzuat_no` yok ya da rakam dizisi metni; `turler` yok ya da boş
 * olmayan metin listesi (kaynağın `mevzuatTurList` değerleri); `sayfa` ve `boyut` ≥ 1 tamsayı (bool/kesirli/metin geçersiz). Boş alanlar gövdeye yazılmaz. `boyut > AZAMI_BOYUT` (20) kırpılır ve
 * `boyut_kirpildi` uyarısı eklenir. `toplam` kaynağın toplamıdır (atlanan öğeler onu değiştirmez).
 *
 * Uyarılar: `boyut_kirpildi`; `ayristirma_kaymasi_olasi` (kimliği/numarası/adı okunamayan öğe atlandı, okunamayan tarih, tür ya da gerekçe kimliği); `tr_uri_uretilemedi`
 * (tür Kanun ama numara rakam dizisi değil: öğe kalır, `tr_uri = null`); `tertip_bilinmiyor` (tür Kanun ve tertip yok/boş/okunamayan/Düstur 1–5 dışı: öğe kalır, `tr_uri = null`;
 * eski seri 1–3 sessizdir).
 *
 * @throws {AdaptorHatasi} `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_phrase`, `gecersiz_ad`, `gecersiz_mevzuat_no`, `gecersiz_tur`, `gecersiz_sayfalama`; FMTE/FMTY hatası, ör.
 *   kaynak 21 kaydı reddederse; `data_yok`), `ayristirma_kaymasi` (`mevzuatList`/`total` beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
 */
export async function mevzuatAra(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const { phrase, ad } = govde;
  const mevzuatNo = govde.mevzuat_no;
  const sayfa = parametre(govde, "sayfa", 1);
  let boyut = parametre(govde, "boyut", AZAMI_BOYUT);

  metniDenetle(phrase, "gecersiz_phrase");
  metniDenetle(ad, "gecersiz_ad");
  mevzuatNoDenetle(mevzuatNo);
  const turler = govde.turler === null || govde.turler === undefined ? null : turleriDenetle(govde.turler);
  sayfalamaDenetle(sayfa, boyut);
  const uyarilar: string[] = [];
  if ((boyut as number) > AZAMI_BOYUT) {
    boyut = AZAMI_BOYUT;
    ekle(uyarilar, "boyut_kirpildi");
  }

  const veri: Record<string, unknown> = { [ISTEK_SAYFA_BOYUTU]: boyut, [ISTEK_SAYFA_NO]: sayfa };
  const aranan = metinYaDaNone(phrase);
  if (aranan !== null) veri[ISTEK_ARAMA_IFADESI] = aranan;
  const aranacakAd = metinYaDaNone(ad);
  if (aranacakAd !== null) veri[ISTEK_MEVZUAT_ADI] = aranacakAd;
  if (mevzuatNo !== null && mevzuatNo !== undefined) veri[ISTEK_MEVZUAT_NO] = mevzuatNo;
  if (turler !== null) veri[ISTEK_TUR_LISTESI] = turler;
  const istek = { data: veri, applicationName: UYGULAMA_ADI, paging: true };

  const yanit = await istemci.istek("POST", MEVZUAT_ARAMA_URL, { json: istek, beklenen: "json", islem: "mevzuat_ara" });
  const sonuc = veriyiAyikla(yanit.json);

  let liste = sonuc[LISTE_ANAHTARI];
  const toplam = sonuc[TOPLAM_ANAHTARI];
  if ((liste === null || liste === undefined) && toplam === 0) liste = []; // sıfır sonuçta liste hiç gelmeyebilir
  if (!Array.isArray(liste) || !tamSayiMi(toplam) || toplam < 0) throw new AdaptorHatasi("ayristirma_kaymasi", `${LISTE_ANAHTARI}_ya_da_${TOPLAM_ANAHTARI}`);

  const ogeler: MevzuatKunye[] = [];
  for (const oge of liste) {
    const kunye = mevzuatKunyesi(oge, uyarilar);
    if (kunye !== null) ogeler.push(kunye);
  }
  return AramaSonucu.parse({ ogeler, toplam, uyarilar });
}

/** Ağaç düğümünün `MaddeDugumu` biçimi (`AramaSonucu.parse` ile bir kez doğrulanır; varsayılan alanları zod doldurur). */
type AgacDugumu = { tip: "madde_dugumu"; madde_id: string; madde_no: string | null; baslik: string; cocuklar: AgacDugumu[] };

/** Ağaç okunurken biriken: ziyaret edilen düğüm sayısı (atlananlar dahil) ve numaralı düğümler, belge sırasıyla (`an`: güncelleme tarihi; yoksa ya da okunamıyorsa `null`). */
type AgacOkumasi = { ziyaret: number; numarali: { no: string; an: number | null; dugum: AgacDugumu }[]; uyarilar: string[] };

/** Aynı düzeydeki düğümleri okur. */
function agacDugumleri(hamListe: unknown[], derinlik: number, okuma: AgacOkumasi): AgacDugumu[] {
  const dugumler: AgacDugumu[] = [];
  for (const ham of hamListe) {
    okuma.ziyaret += 1;
    if (okuma.ziyaret > AGAC_AZAMI_DUGUM) throw new AdaptorHatasi("ayristirma", "madde_agaci_cok_buyuk");
    if (derinlik > AGAC_AZAMI_DERINLIK) throw new AdaptorHatasi("ayristirma", "madde_agaci_cok_derin");
    const dugum = agacDugumu(ham, derinlik, okuma);
    if (dugum !== null) dugumler.push(dugum);
  }
  return dugumler;
}

/** Tek düğüm; kimliği okunamıyorsa düğüm alt ağacıyla birlikte atlanır (`null`) ve uyarı yazılır. */
function agacDugumu(ham: unknown, derinlik: number, okuma: AgacOkumasi): AgacDugumu | null {
  const { uyarilar } = okuma;
  if (!nesneMi(ham)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return null;
  }
  const maddeId = kimlikOku(ilk(ham, MADDE_ID_ANAHTARLARI));
  if (maddeId === null) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // `maddeGetir`e verilemeyecek kimlik: alt ağaç da atlanır
    return null;
  }
  const maddeNo = istegeBagli(ham, MADDE_NO_ANAHTARLARI, numaraOku, uyarilar); // bölüm düğümünde null → null
  const baslik = istegeBagli(ham, MADDE_BASLIK_ANAHTARLARI, adOku, uyarilar) ?? "";
  const dugum: AgacDugumu = { tip: "madde_dugumu", madde_id: maddeId, madde_no: maddeNo, baslik, cocuklar: [] };
  if (maddeNo !== null) okuma.numarali.push({ no: maddeNo, an: istegeBagli(ham, GUNCELLEME_TARIHI_ANAHTARLARI, anOku, uyarilar), dugum });

  const hamCocuklar = ilk(ham, COCUK_ANAHTARLARI);
  if (Array.isArray(hamCocuklar)) dugum.cocuklar = agacDugumleri(hamCocuklar, derinlik + 1, okuma);
  else if (hamCocuklar !== null || !COCUK_ANAHTARLARI.some((anahtar) => Object.hasOwn(ham, anahtar))) ekle(uyarilar, "ayristirma_kaymasi_olasi"); // liste değil ya da alan hiç yok
  return dugum;
}

/**
 * Son baskıda yeri olmayan numaralı düğümler. Kaynak maddenin eski baskılarını da taşır (ÖLÇÜLDÜ: 213'te aynı numara yedi keze kadar; ilk sıradaki en eskisidir): kökten `SON_BASKI_PAYI_MS`den
 * çok eski düğüm düşer. Kalanlar arasından SEÇİM YAPILMAZ: iki düğüm aynı baskıda aynı numarayı taşıyabilir (ÖLÇÜLDÜ, 44 kanunun 4'ü: Anayasa m.35 ile metnin sonuna eklenmiş değişiklik
 * kanununun m.35'i, HMK m.183 ile 183/A) ve hangisinin istenen madde olduğunu ağaç söylemez. Bir numaranın düğümlerinden birinin tarihi okunamıyorsa hangisinin eski olduğu bilinemez, hiçbiri
 * düşmez; kökün tarihi okunamıyorsa hiçbir düğüm düşmez. Numaralı düğümlerin hepsi eski görünüyorsa kuşkulu olan kökün tarihidir: `maddeAgaci` hiçbirini düşürmez.
 */
function eskiBaskilar(numarali: AgacOkumasi["numarali"], kokAni: number | null): Set<AgacDugumu> {
  const tarihsiz = new Set(numarali.filter((n) => n.an === null).map((n) => n.no));
  return new Set(numarali.filter((n) => kokAni !== null && n.an !== null && kokAni - n.an > SON_BASKI_PAYI_MS && !tarihsiz.has(n.no)).map((n) => n.dugum));
}

/** Ağaç, `eski` düğümler olmadan; bölümler boşalsa da durur. Düşen düğümün çocukları onun yerine geçer (ölçülen ağaçlarda numaralı düğümün çocuğu yok). */
function eskilersizAgac(dugumler: AgacDugumu[], eski: ReadonlySet<AgacDugumu>): AgacDugumu[] {
  return dugumler.flatMap((d) => {
    const cocuklar = eskilersizAgac(d.cocuklar, eski);
    return eski.has(d) ? cocuklar : [{ ...d, cocuklar }];
  });
}

/**
 * Bir mevzuatın madde ağacını getirir (`mevzuatMaddeTree`): özyinelemeli `MaddeDugumu` listesi, numaralı düğümlerin eski baskıları olmadan (`eskiBaskilar`).
 *
 * AYNI NUMARA YİNE BİRDEN ÇOK DÜĞÜMDE GEÇEBİLİR: o numara belirsizdir, çağıran düğümlerden birini seçmez.
 *
 * Gövde: `mevzuat_id` bir `mevzuatAra` sonucundaki `mevzuatId`'dir. Bölüm düğümlerinde `madde_no` `null`'dır; eski baskıdan kalan bölüm boşalsa da durur. `toplam` dönen üst düzey
 * düğüm sayısıdır. `guncelleme_tarihi` kökün tarihidir: ağacın baskı günü (tam metin daha yeni olabilir: 1512); kök tarih taşımıyorsa (düğümsüz ağaçlar) yazılmaz. Eski baskının düşmesi olağandır, uyarı yazılmaz; numaralı düğümlerin hepsi düşecekse hiçbiri düşmez, kökün tarihi yazılmaz, `ayristirma_kaymasi_olasi` yazılır. ÖLÇÜLDÜ: `data`, `children` listesi taşıyan bir nesnedir (doğrudan liste görülmedi, yine de okunur); düğümün numarası düz
 * sayıdır: harfli, mükerrer, ek ve geçici maddelerin genellikle düğümü yoktur, olduğunda da harfsiz numarayı taşır (HMK 183/A, Gümrük 35/A ve 165/A, Noterlik 71/A). Kimliği okunamayan düğüm alt
 * ağacıyla atlanır; bu durumda, okunamayan dolu bir alanda, `children` alanı hiç yoksa ve numaralı düğüm varken kökün tarihi yoksa ya da düğümlerin hiçbirinin tarihi okunamadıysa (eski
 * baskılar elenemedi) `ayristirma_kaymasi_olasi` yazılır. Koruma: derinlik en çok `AGAC_AZAMI_DERINLIK` (50), ziyaret edilen düğüm en çok `AGAC_AZAMI_DUGUM` (10 000).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `ayristirma` (FMTE/FMTY, `data_yok`, `madde_agaci_cok_derin`, `madde_agaci_cok_buyuk`);
 *   `ayristirma_kaymasi` (düğüm listesi yok); `KaynakIstemcisi` hataları.
 */
export async function maddeAgaci(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const mevzuatId = kimlikDenetle(govde.mevzuat_id);
  const istek = { data: { [ISTEK_MEVZUAT_ID]: mevzuatId }, applicationName: UYGULAMA_ADI };
  const yanit = await istemci.istek("POST", MADDE_AGACI_URL, { json: istek, beklenen: "json", islem: "madde_agaci" });
  const veri = veriyiAyikla(yanit.json, true);

  const hamDugumler = Array.isArray(veri) ? veri : ilk(veri, COCUK_ANAHTARLARI);
  if (!Array.isArray(hamDugumler)) throw new AdaptorHatasi("ayristirma_kaymasi", "madde_agaci");
  const okuma: AgacOkumasi = { ziyaret: 0, numarali: [], uyarilar: [] };
  const okunan = agacDugumleri(hamDugumler, 1, okuma);
  const kokAni = Array.isArray(veri) ? null : istegeBagli(veri, GUNCELLEME_TARIHI_ANAHTARLARI, anOku, okuma.uyarilar);
  const eski = eskiBaskilar(okuma.numarali, kokAni);
  const hepsiEski = eski.size > 0 && eski.size === okuma.numarali.length;
  if (hepsiEski || (okuma.numarali.length > 0 && (kokAni === null || okuma.numarali.every((n) => n.an === null)))) ekle(okuma.uyarilar, "ayristirma_kaymasi_olasi");
  const dugumler = hepsiEski ? okunan : eskilersizAgac(okunan, eski);
  // Gün kaynağın yazdığı UTC günüdür: gece yarısından sonra yüklenen metinde İstanbul gününden bir gün erkendir, «o günden sonrasını arayın» diyen notta gün atlatmaz.
  const yazildigiGun = kokAni === null || hepsiEski ? null : (Tarih.safeParse(new Date(kokAni).toISOString().slice(0, 10)).data ?? null);
  return AramaSonucu.parse({ ogeler: dugumler, toplam: dugumler.length, uyarilar: okuma.uyarilar, ...(yazildigiGun === null ? {} : { guncelleme_tarihi: yazildigiGun }) });
}

/**
 * Bir maddenin metnini getirir (`getDocumentContent`, `documentType: MADDE`). Gövde: `madde_id` `maddeAgaci`ndan gelir.
 *
 * `Belge.kunye` `null`'dır (künyeyi kapı doldurur). Metin servisi düştüğünde kaynak 404 `cm-service` döner (2026-12-19'da ölçüldü) → `http_404`/`belge_servisi`; yedek yol `araclar/mevzuat.ts`'tedir.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `http_404`/`belge_servisi`; `ayristirma` (FMTE/FMTY, `icerik_yok`, `base64_bozuk`,
 *   `desteklenmeyen_mime`, `bos_metin`); `pdf_donusturulemedi`; `KaynakIstemcisi` hataları.
 */
export async function maddeGetir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const maddeId = kimlikDenetle(govde.madde_id);
  const istek = { data: { [ISTEK_BELGE_TURU]: BELGE_TURU_MADDE, [ISTEK_BELGE_KIMLIGI]: maddeId }, applicationName: UYGULAMA_ADI };
  return belgeIstegi(istemci, MEVZUAT_BELGE_URL, istek, "madde_getir");
}

/** Bir mevzuatın bütün metnini getirir (`getDocumentContent`, `documentType: MEVZUAT`). Gövde: `mevzuat_id` `mevzuatAra`dan gelir. Hata sözleşmesi `maddeGetir` ile aynıdır. */
export async function mevzuatMetni(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const mevzuatId = kimlikDenetle(govde.mevzuat_id);
  const istek = { data: { [ISTEK_BELGE_TURU]: BELGE_TURU_MEVZUAT, [ISTEK_BELGE_KIMLIGI]: mevzuatId }, applicationName: UYGULAMA_ADI };
  return belgeIstegi(istemci, MEVZUAT_BELGE_URL, istek, "mevzuat_metni");
}

// --- mevzuat_turleri (Görev 11: günlük değişiklik takibi) --------------------------------------------------------------------------------

/** `mevzuatTypes` yanıtındaki en çok tür sayısı (ölçülen: 12); fazlası biçim kayması sayılır. */
export const TUR_LISTESI_AZAMI = 200;
/** Tür kodu güvenli belirteç olmalı: durum satırına, istek gövdesine (`mevzuatTurList`) ve günlüğe girer. */
export const TUR_KODU_KALIBI = /[A-Za-z0-9_]{1,40}/;
export const TUR_SAYISI_ANAHTARLARI: readonly string[] = ["count"];
/** DOĞRULANMADI: spec §5.5c bekler, ölçülen yanıtta (docs/olcum/2026-12-mevzuat-turleri.json) YOKTUR. Yoksa `last_operation_date = null` olur. */
export const TUR_TARIHI_ANAHTARLARI: readonly string[] = ["lastOperationDate"];
export const TUR_LISTESI_GOVDE_ANAHTARI = "data";
const TUR_BELIRTECI_AZAMI_KARAKTER = 64;

/** `mevzuatTur` metin ya da `{name}` nesnesi (arama sonucundaki biçim); güvenli belirteç değilse `null`. */
function turKoduOku(deger: unknown): string | null {
  const ham = nesneMi(deger) ? deger[TUR_NESNE_AD_ANAHTARI] : deger;
  if (typeof ham !== "string") return null;
  const metin = temizMetin(ham, TUR_AZAMI_KARAKTER);
  return tamEslesir(TUR_KODU_KALIBI, metin) ? metin : null;
}

/** Tür sayısı: negatif olmayan tamsayı. */
function sayiOku(deger: unknown): number | null {
  return tamSayiMi(deger) && deger >= 0 ? deger : null;
}

/** Tür tarihi: OPAK belirteç (biçimi ölçülmedi); yalnız eşitlik karşılaştırılır. Metin (kırpılmış, boş değil) ya da sonlu sayı (metne çevrilir). */
function belirtecOku(deger: unknown): string | null {
  if (typeof deger === "string") {
    const metin = temizMetin(deger, TUR_BELIRTECI_AZAMI_KARAKTER);
    return metin === "" ? null : metin;
  }
  return typeof deger === "number" && Number.isFinite(deger) ? String(deger) : null;
}

/**
 * Bedesten mevzuat türlerini ve tür başına değişiklik göstergelerini listeler (`mevzuatTypes`; günlük değişiklik takibi, `arsiv/takip.ts`).
 *
 * Gövde parametresizdir (şema: `additionalProperties: false`). İstek ÖLÇÜLEN biçimdedir (`{applicationName}`). Yanıt biçimi KISMEN ölçüldü: `data` bir DİZİDİR ve her öğe `mevzuatTur` (tür kodu),
 * `count` (sayı) taşır; `lastOperationDate` ölçülen yanıtta YOKTUR (DOĞRULANMADI: varsa okunur, yoksa `null`). Savunmacı okuma: `data` dizi değil de TEK bir liste özelliği olan nesneyse o liste kullanılır; bir öğenin
 * türü okunamıyorsa (nesne değil, kod güvenli belirteç değil) atlanır ve `ayristirma_kaymasi_olasi` yazılır; `count`/tarih alanı varsa ama okunamıyorsa `null` olur ve aynı uyarı yazılır (öğe kalır);
 * aynı kod ikinci kez gelirse ilki kalır. Hiç tür okunamıyorsa ya da liste bulunamıyorsa ya da `TUR_LISTESI_AZAMI`'yı aşıyorsa `ayristirma_kaymasi`.
 *
 * Dönüş serbest nesnedir (`AramaSonucu` değil): `{ turler: [{ kod, count, last_operation_date }], uyarilar }`. Sıra yanıt sırasıdır.
 *
 * @throws {AdaptorHatasi} `ayristirma` (FMTE/FMTY, `data_yok`), `ayristirma_kaymasi`/`mevzuat_turleri`; `KaynakIstemcisi` hataları.
 */
export async function mevzuatTurleri(istemci: KaynakIstemcisi, _govde: Record<string, unknown>): Promise<Record<string, unknown>> {
  const istek = { applicationName: UYGULAMA_ADI };
  const yanit = await istemci.istek("POST", MEVZUAT_TURLERI_URL, { json: istek, beklenen: "json", islem: "mevzuat_turleri" });
  const veri = veriyiAyikla(yanit.json, true);

  let liste: unknown[] | null = null;
  if (Array.isArray(veri)) liste = veri;
  else {
    const listeler = Object.values(veri).filter((v): v is unknown[] => Array.isArray(v));
    if (listeler.length === 1) liste = listeler[0]!;
  }
  if (liste === null || liste.length > TUR_LISTESI_AZAMI) throw new AdaptorHatasi("ayristirma_kaymasi", "mevzuat_turleri");

  const uyarilar: string[] = [];
  const turler: { kod: string; count: number | null; last_operation_date: string | null }[] = [];
  const gorulen = new Set<string>();
  for (const oge of liste) {
    const kod = nesneMi(oge) ? tutarli(oge, TUR_ANAHTARLARI, turKoduOku) : null;
    if (!nesneMi(oge) || kod === null) {
      ekle(uyarilar, "ayristirma_kaymasi_olasi");
      continue;
    }
    if (gorulen.has(kod)) {
      ekle(uyarilar, "ayristirma_kaymasi_olasi"); // aynı tür iki kez: hangisinin doğru olduğu bilinemez, ilki kalır
      continue;
    }
    gorulen.add(kod);
    turler.push({
      kod,
      count: istegeBagli(oge, TUR_SAYISI_ANAHTARLARI, sayiOku, uyarilar),
      last_operation_date: istegeBagli(oge, TUR_TARIHI_ANAHTARLARI, belirtecOku, uyarilar),
    });
  }
  if (turler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "mevzuat_turleri");
  return { turler, uyarilar };
}

/**
 * Bir kanunun gerekçesini getirir (`getGerekceContent`). Gövde: `gerekce_id` `MevzuatKunye.gerekce_id`'dir (çoğu kayıtta `null`).
 *
 * Boş (`null`, yok, `""` ya da boşluk) `gerekce_id`: kaynağa gidilmez, `AdaptorHatasi("ayristirma", "gerekce_yok")`. Öteki hata sözleşmesi `maddeGetir` ile aynıdır
 * (404 `cm-service` → `http_404`/`belge_servisi`).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gerekce_yok` ve `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `maddeGetir` hataları.
 */
export async function gerekceGetir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const gerekceId = govde.gerekce_id;
  if (bosMu(gerekceId)) throw new AdaptorHatasi("ayristirma", "gerekce_yok");
  kimlikDenetle(gerekceId);
  const istek = { data: { [ISTEK_GEREKCE_ID]: gerekceId }, applicationName: UYGULAMA_ADI };
  return belgeIstegi(istemci, GEREKCE_URL, istek, "gerekce_getir");
}
