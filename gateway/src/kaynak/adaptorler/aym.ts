// Anayasa Mahkemesi Kararlar Bilgi Bankası adaptörü (Python `adapters-tr/hukuk_tr/adaptorler/aym.py` portu): norm denetimi ve bireysel başvuru kararları.
//
// Tek uç (`sources/aym.yaml`, kova `aym`: 1 istek / sn): `POST https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search`.
// Gövde ham UTF-8 baytlı JSON'dur (`\uXXXX` kaçışı yok, `Content-Type: application/json; charset=utf-8`).
//
// - `ara`: gövde `{"kararTipi", "query"?, "basvuruNo"?, "esasNo"?, "kararNo"?, "page", "size"}` → `AramaSonucu` (`Kunye` listesi).
// - `getir`: aynı uç, gövde `{"kararTipi", "id", "page", "size": 1}`; metin `data[0].icerik` → `Belge` (künyesiz: kapı önbellekten doldurur).
// - `aymLink(tip, uuid)`: kaynağın karar sayfası (`/kbb/pages/search/{tip}?id=<base64url("kbb:"+uuid), padding'siz>&type={tip}`).
// - Kanarya: kapı (`cagir.ts`) manifestin `kanarya.islem`/`kanarya.govde`'siyle `ara`'yı çağırır (Python `kanarya` işlevinin yaptığı buydu).
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, UA, host izin listesi ve yönlendirme `KaynakIstemcisi`'ndedir (devre kesici bekçi DO'sunda).
// Kayıt bu dosyada YAPILMAZ: `adaptorler/index.ts` `aymAdaptoru`'nu `kaydet`'e verir. Kaynaktan bağımsız yardımcılar `../ortak`'tadır (Bedesten ile ortak).
//
// Yasak: kararların PDF/Word indirme uçları ve captcha doğrulama başlığı hiçbir koşulda kullanılmaz. Adaptörün kaynağa gönderdiği her istek yukarıdaki arama
// ucuna gider (`test_indirme_ucu_hic_cagrilmaz` bunu sabitler).
//
// Kişisel veri: arama sonuçlarındaki başvuran adı alanı (`basvuruAdi`) ve başka hiçbir kişi adı alanı OKUNMAZ; künye, uyarı, hata ya da günlük hiçbir yerde
// bulunmaz. Künyede kişi adı alanı zaten yoktur. `kararKonusu` ve diğer serbest metin alanları da okunmaz.
//
// Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, AYM bölümü; tools/olcum/hedefler.yaml `aym_ara`, `aym_detay`):
//
// - `kararTipi` `BireyselBasvuru` ya da `NormDenetimi`; `size=100` çalışır (üst sınır 100: aşılırsa kırpılır, `boyut_kirpildi`).
// - Yanıtta `total` (bireysel "kira": 389; norm denetimi toplamı: 5.683) ve öğe alanları `id`, `basvuruNo`, `kararTarihi`, `basvuruTarihi`, `yayinTarihi`,
//   `kararVerenBirim` (gerçek kayıtta UUID), `kararVerenBirimLabel` (okunabilir daire/bölüm adı; künyenin `daire`'si), `durum`. Detayda metin `data[0].icerik`'tedir: HTML ve entity'li (`&Uuml;`, `&nbsp;`): yalnız `htmlMetne` uygulanır, ayrıca entity
//   çözümü UYGULANMAZ (aşağıdaki karar).
//
// DOĞRULANMADI (Task 3 Step 7 canlı ölçümü; ilgili sabitler aşağıda işaretlidir):
//
// - Arama yanıtındaki liste sarmalayıcısının anahtarı (`LISTE_ANAHTARI`). Genel yedek (`content`, `items` ...) denenmez; anahtar yoksa ya da liste değilse (ya da
//   `total` geçerli bir sayı değilse) `ayristirma_kaymasi`/`data_ya_da_total` verilir (kanarya biçim kaymasını bundan anlar).
// - Norm denetimi öğelerinin esas ve karar numarası alanları (`NORM_ESAS_ALANI`, `NORM_KARAR_ALANI`). Bireysel öğelerde esas numarası YALNIZ `basvuruNo`'dur; norm
//   öğelerinde YALNIZ `esasNo`'dur (varlığa özgü adlar, genel yedek yok).
// - `page` tabanı (`KAYNAK_SAYFA_TABANI`, 1 varsayıldı). Çağıranın `sayfa`'sı her zaman 1 tabanlıdır; kaynağın tabanı değişirse yalnız bu sabit değişir.
// - Detay öğesinin `id` alanı taşıdığı: taşımıyorsa ya da istenenden farklıysa metin DÖNMEZ (`kimlik_uyusmazligi`; başka bir kararın metni sessizce verilmez).
// - Norm adresi esas numarasından üretilir (`tr://aym/norm/<esasYil>-<esasSira>`; spec: `tr://aym/<norm|bireysel>/<no>`).
//
// Karar (plan metninden bilerek ayrılır): `icerik`'e entity çözümü UYGULANMAZ; metin doğrudan `htmlMetne`'ye gider. HTML ayrıştırıcı `&Uuml;`, `&nbsp;`, `&amp;`
// gibi entity'leri zaten tek kez çözer. Önceden çözmek çift çözme olurdu: kararın düz metninde kaçışlı geçen `&lt;script&gt;` ya da `&lt;madde 5&gt;` gibi bir dizi
// etikete dönüşüp metinden düşerdi. `&lt;madde 5&gt;` bu yüzden `<madde 5>` olarak, `&amp;lt;` ise `&lt;` olarak korunur. `ham_*` özgün `icerik` baytlarıdır.
//
// Günlük: adaptör hiçbir şey yazmaz (sorgu metni, numaralar ve kişi adı dahil); istek günlüğünü `KaynakIstemcisi` tutar.
//
// Python'dan bilinçli farklar:
// - Gövde `JSON.stringify` ile yazılır (sıkı ayırıcılar: `{"a":1}`); Python `json.dumps` boşluklu yazardı. Anahtar sırası, ham UTF-8 ve `charset=utf-8` aynıdır; JSON anlamı aynıdır.
// - `htmlMetne` eşzamanlıdır (Python `html_metne_asenkron` yürütücü iş parçacığındaydı; Workers'ta havuz yok).
// - `ValueError` (`aymLink`) ⇒ `RangeError` (Task 5 kuralı). Python `date` ⇒ `YYYY-AA-GG` dizgesi; JSON'da `1.0 ≡ 1` (Task 5 raporu, fark 3).
// - Yıl 0001–0999 `karar_tarihi`: Python `date` kabul eder, künye kurulur ve kapı serileştirilmiş yanıtı `isci_semasi` diye reddederdi (`tipler.TARIH_KALIBI` yıl 1000+
//   ister). TS `Kunye.parse` aynı girdide `ZodError` (`ic_hata`) verirdi; sonuç Python'unkiyle aynı olsun diye adaptör bunu açıkça `ayristirma`/`isci_semasi` yapar.
// - `ara`/`getir` isteğe bağlı üçüncü parametre `kaynakSayfaTabani` alır (varsayılan `KAYNAK_SAYFA_TABANI`): Python testinin `monkeypatch.setattr(aym, "KAYNAK_SAYFA_TABANI", 0)`
//   karşılığı (ESM sabiti yamanamaz). `aymAdaptoru.islemler` bunu hiç geçirmez; kapı çağrısında davranış Python'unkiyle aynıdır.

import { PYTHON_BOSLUGU, pyKirp } from "../../py-bosluk";
import { TARIH_KALIBI as KAPI_TARIH_KALIBI } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, Belge, Kunye, belgeKur, ekle, gunOku, kimlikDenetle, nesneMi, sayfalamaDenetle, tamEslesir, tamSayiMi, temizMetin } from "../ortak";
import { aymUri } from "../truri";

export const KAYNAK = "aym";

export const TABAN_URL = "https://kararlarbilgibankasi.anayasa.gov.tr";
export const ARAMA_URL = `${TABAN_URL}/api/core/public/search`;
export const LINK_YOLU = "/kbb/pages/search";

export const TIPLER = ["NormDenetimi", "BireyselBasvuru"] as const;
export type Tip = (typeof TIPLER)[number];
export const NORM = "NormDenetimi";
export const BIREYSEL = "BireyselBasvuru";
// Kaynaktan gelen dizgilerle anahtarlanmaz (`tip` her zaman `tipDenetle`'den geçmiştir); yine de `Map`: `constructor` gibi anahtarlar çıkmaz.
/** `Kunye.tur` değeri. */
const TUR_ESLEME: ReadonlyMap<Tip, string> = new Map<Tip, string>([
  [NORM, "AYM_NORM"],
  [BIREYSEL, "AYM_BIREYSEL"],
]);
/** `truri.aymUri` tür anahtar sözcüğü. */
const URI_TIPI: ReadonlyMap<Tip, string> = new Map<Tip, string>([
  [NORM, "norm"],
  [BIREYSEL, "bireysel"],
]);
export const MAHKEME_ADI = "Anayasa Mahkemesi";
export const AD_AZAMI_KARAKTER = 200;

/** Çağıranın `sayfa` değerinin alt sınırı ve varsayılanı (sözleşme: `sayfa` 1 tabanlıdır). */
export const ILK_SAYFA = 1;
/**
 * Kaynağın `page` değerinin ilk sayfa numarası. DOĞRULANMADI (Task 3 Step 7): 1 tabanlı varsayıldı. `page = sayfa - ILK_SAYFA + KAYNAK_SAYFA_TABANI` olarak gönderilir;
 * detay isteği ilk sayfayı ister.
 */
export const KAYNAK_SAYFA_TABANI = 1;
export const VARSAYILAN_BOYUT = 20;
/** `size` üst sınırı (ölçüldü; `size=100` çalışıyor). */
export const AZAMI_BOYUT = 100;
export const SORGU_EN_COK_KARAKTER = 250;

/**
 * Karar `id`'si (uuid) için güvenli belirteç kalıbı. UUID biçimi (`[0-9a-fA-F-]{36}`) yalnız bireysel örnekte ölçüldü; norm denetimi kimlikleri ölçülmediği için biçim kasıtlı
 * olarak daha geniş tutuldu (güvenlik: URL, JSON ve base64 için yeterince dar). Şema deseni `^${KIMLIK_KALIBI.source}$`'dir.
 */
export const KIMLIK_KALIBI = new RegExp("[A-Za-z0-9-]{1,64}");
/** Kanonik UUID metni (ASCII onaltılık rakamlar). Yalnız bu biçimdeki iki kimlik büyük/küçük harf farkıyla AYNI sayılır (`kimlikAyniMi`). */
export const UUID_KALIBI = new RegExp("[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}");
/** `basvuru_no`, `esas_no` ve `karar_no` girdi biçimi: `YYYY/N` ya da `YYYY-N` (boşluk yok); `YYYY/N` olarak normalleşir. Şema deseni `^${NUMARA_GIRDI_KALIBI.source}$`'dir. */
export const NUMARA_GIRDI_KALIBI = new RegExp("[0-9]{4}[/-][0-9]{1,9}");
/**
 * Kaynaktan gelen numara: ayırıcı `/` ya da `-` ve çevresindeki boşluklar tolere edilir (Bedesten ile aynı). Python `\s` = `str.isspace()` kümesi = `PYTHON_BOSLUGU`
 * (JS `\s`'den farklıdır: U+FEFF, U+001C–U+001F, U+0085).
 */
const NUMARA_KALIBI = new RegExp(`^([0-9]{4})[${PYTHON_BOSLUGU}]*[/-][${PYTHON_BOSLUGU}]*([0-9]{1,9})$`);
export const NUMARA_AZAMI_KARAKTER = 64;

/** Arama yanıtındaki öğe listesinin anahtarı. DOĞRULANMADI (Task 3 Step 7): detay yanıtındaki `data` (ölçüldü) ile aynı uç olduğundan varsayıldı. */
export const LISTE_ANAHTARI = "data";
/** Detay yanıtındaki liste (ölçüldü: `data[0].icerik`). */
export const DETAY_LISTE_ANAHTARI = "data";
/** Kaynağın toplam sayısı (ölçüldü). */
export const TOPLAM_ANAHTARI = "total";
export const KIMLIK_ALANI = "id";
export const ICERIK_ALANI = "icerik";
export const TARIH_ALANI = "kararTarihi";
/**
 * Karar veren birim. Gerçek kayıtta (2026-12-20 `aym_ara`, bireysel başvuru) bu alan birim KİMLİĞİ olan bir UUID'dir; okunabilir daire/bölüm adı `BIRIM_ETIKET_ALANI`'ndadır.
 * Düz metin birim adı yalnız yedektir (eski sentetik biçim; norm denetimi kayıtlarında alanın biçimi ölçülmedi): `daireOku`.
 */
export const BIRIM_ALANI = "kararVerenBirim";
/** Karar veren birimin okunabilir adı (ölçüldü: bireysel başvuru, gerçek kayıt; `kararVerenBirim` UUID iken ad burada gelir). */
export const BIRIM_ETIKET_ALANI = "kararVerenBirimLabel";
export const BIREYSEL_ESAS_ALANI = "basvuruNo";
/** DOĞRULANMADI (Task 3 Step 7): norm denetimi esas numarası alanı. */
export const NORM_ESAS_ALANI = "esasNo";
/** DOĞRULANMADI (Task 3 Step 7): norm denetimi karar numarası alanı. */
export const NORM_KARAR_ALANI = "kararNo";

const JSON_BASLIKLARI: Readonly<Record<string, string>> = { "Content-Type": "application/json; charset=utf-8" };
/** Tek başına (eşsiz) yüksek ya da alçak vekil: UTF-8'e kodlanamayan metin (Python `UnicodeEncodeError`). Bayrak yok: kod birimi düzeyinde çalışır. */
const YETIM_VEKIL = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

// --- bağlantı ------------------------------------------------------------------------------------

/**
 * Kararın kaynaktaki sayfası: `<taban>/kbb/pages/search/{tip}?id={base64url("kbb:"+uuid), padding'siz}&type={tip}`.
 *
 * @throws {RangeError} `tip` `NormDenetimi`/`BireyselBasvuru` değilse ya da `uuid` güvenli bir belirteç değilse (çağıran hatası; Python `ValueError`).
 */
export function aymLink(tip: string, uuid: string): string {
  if (typeof tip !== "string" || !(TIPLER as readonly string[]).includes(tip)) throw new RangeError("tip NormDenetimi ya da BireyselBasvuru olmalı");
  if (typeof uuid !== "string" || !tamEslesir(KIMLIK_KALIBI, uuid)) throw new RangeError("uuid güvenli bir belirteç olmalı");
  const kodlu = btoa(`kbb:${uuid}`).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); // uuid ASCII (KIMLIK_KALIBI): btoa güvenli
  return `${TABAN_URL}${LINK_YOLU}/${tip}?id=${kodlu}&type=${tip}`;
}

// --- girdi doğrulama (istek atılmadan) ----------------------------------------------------------------

function tipDenetle(tip: unknown): asserts tip is Tip {
  if (typeof tip !== "string" || !(TIPLER as readonly string[]).includes(tip)) throw new AdaptorHatasi("ayristirma", "gecersiz_tip");
}

/** Kod noktası sayısı (Python `len(str)`: eşsiz vekil de tek karakter). Çok uzun metinde saymadan çıkar (kod noktası ≥ kod birimi / 2). */
function kodNoktasiAsiyor(metin: string, azami: number): boolean {
  if (metin.length > 2 * azami) return true;
  return Array.from(metin).length > azami;
}

/** `undefined`/`null` ya da kırpılmış, boş olmayan, ≤ `SORGU_EN_COK_KARAKTER` metin; aksi halde `ayristirma`/`gecersiz_sorgu`. */
function sorguDenetle(sorgu: unknown): string | null {
  if (sorgu === null || sorgu === undefined) return null;
  if (typeof sorgu !== "string") throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  const kirpik = pyKirp(sorgu);
  if (kirpik === "" || kodNoktasiAsiyor(kirpik, SORGU_EN_COK_KARAKTER)) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  if (YETIM_VEKIL.test(kirpik)) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu"); // gövde UTF-8 baytı olarak kurulamaz
  return kirpik;
}

/** `undefined`/`null` ya da `YYYY/N`/`YYYY-N` (tam eşleşme, boşluk yok) → `YYYY/N`; aksi halde `ayristirma`/`ayrinti`. */
function numaraDenetle(deger: unknown, ayrinti: string): string | null {
  if (deger === null || deger === undefined) return null;
  if (typeof deger !== "string" || !tamEslesir(NUMARA_GIRDI_KALIBI, deger)) throw new AdaptorHatasi("ayristirma", ayrinti);
  return `${deger.slice(0, 4)}/${deger.slice(5)}`;
}

// --- künye ---------------------------------------------------------------------------------------

/**
 * Kaynaktaki esas/karar numarası → `"YYYY/N"`; yoksa (metin değil ya da boş) `null`.
 *
 * `/` ya da `-` ayırıcısı ve çevresindeki boşluklar tolere edilir (`2019-12345`, `2019 / 12345`). Biçim tutmazsa değer olduğu gibi (denetim karakterleri boşluk, boşluklar
 * teke, en çok `NUMARA_AZAMI_KARAKTER`) geçer ve `esas_no_bicimi` uyarısı eklenir: öğe atılmaz, adres üretilmez.
 */
function numaraOku(deger: unknown, uyarilar: string[]): string | null {
  const ham = typeof deger === "string" ? temizMetin(deger) : "";
  if (ham === "") return null;
  const eslesme = NUMARA_KALIBI.exec(ham);
  if (eslesme !== null) return `${eslesme[1]}/${eslesme[2]}`;
  ekle(uyarilar, "esas_no_bicimi");
  return temizMetin(ham, NUMARA_AZAMI_KARAKTER); // ham zaten temiz: yalnız kod noktası kırpması (Python `ham[:NUMARA_AZAMI_KARAKTER]`)
}

/**
 * Daire/bölüm adı. Aday sırası: `BIRIM_ETIKET_ALANI` (gerçek kayıtta okunabilir ad), sonra `BIRIM_ALANI` (yalnız düz metinse; gerçek kayıtta UUID'dir). Her aday metin olmalı, temizlendikten sonra
 * boş olmamalı ve UUID biçiminde OLMAMALIDIR: ilk geçerli aday döner, hiçbiri yoksa `null` (birim UUID'si hiçbir koşulda daire diye sunulmaz; ad yoksa kanarya alan kaybı olarak yakalar).
 */
function daireOku(oge: Readonly<Record<string, unknown>>): string | null {
  for (const alan of [BIRIM_ETIKET_ALANI, BIRIM_ALANI]) {
    const ham = oge[alan];
    if (typeof ham !== "string") continue;
    const ad = temizMetin(ham, AD_AZAMI_KARAKTER);
    if (ad !== "" && !tamEslesir(UUID_KALIBI, ad)) return ad;
  }
  return null;
}

/**
 * Tek arama satırından `Kunye`; kurulamıyorsa `null` (öğe atlanır) ve `uyarilar`a gerekçe yazılır.
 *
 * Yalnız `KIMLIK_ALANI`, esas/karar numarası alanları, `TARIH_ALANI`, `BIRIM_ETIKET_ALANI` ve `BIRIM_ALANI` okunur: başvuran adı ve başka serbest metin alanları hiç okunmaz.
 */
function kunyeKur(oge: unknown, tip: Tip, uyarilar: string[]): Kunye | null {
  if (!nesneMi(oge)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return null;
  }
  const kararId = oge[KIMLIK_ALANI];
  if (!(typeof kararId === "string" && tamEslesir(KIMLIK_KALIBI, kararId))) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // kimlik güvenli bir belirteç değil: kaynak biçimi kaymış olabilir
    return null;
  }
  const esasAlani = tip === BIREYSEL ? BIREYSEL_ESAS_ALANI : NORM_ESAS_ALANI;
  const esasNo = numaraOku(oge[esasAlani], uyarilar);
  if (esasNo === null) {
    ekle(uyarilar, "eksik_esas_no");
    return null;
  }
  const kararNo = tip === NORM ? numaraOku(oge[NORM_KARAR_ALANI], uyarilar) : null; // bireysel sonuçta karar numarası yok
  let kararTarihi: string | null;
  try {
    kararTarihi = gunOku(oge[TARIH_ALANI]);
  } catch (hata) {
    if (!(hata instanceof RangeError)) throw hata; // Python `except (ValueError, OverflowError)`
    kararTarihi = null;
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
  }
  if (kararTarihi !== null && !KAPI_TARIH_KALIBI.test(kararTarihi)) throw new AdaptorHatasi("ayristirma", "isci_semasi"); // yıl 0001–0999 (modül notu)
  const daire = daireOku(oge);
  return Kunye.parse({
    tip: "karar",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${tip}:${kararId}`,
    tur: TUR_ESLEME.get(tip),
    mahkeme: MAHKEME_ADI,
    daire,
    esas_no: esasNo,
    karar_no: kararNo,
    karar_tarihi: kararTarihi,
    resmi_link: aymLink(tip, kararId),
    tr_uri: aymUri(URI_TIPI.get(tip) as string, esasNo), // norm için de esas numarası; biçim bozuksa null
  });
}

// --- istek ---------------------------------------------------------------------------------------

/** Arama ucuna ham UTF-8 baytlı JSON gövdeyle `POST` atar ve ayrıştırılmış JSON'u döner (tek istek, yeniden deneme yok). */
async function aramaUcunaIstek(istemci: KaynakIstemcisi, govde: Record<string, unknown>, islem: string): Promise<unknown> {
  const yanit = await istemci.istek("POST", ARAMA_URL, { json: govde, basliklar: { ...JSON_BASLIKLARI }, beklenen: "json", islem });
  return yanit.json;
}

// --- işlemler ------------------------------------------------------------------------------------

/**
 * AYM kararlarını arar (`POST /api/core/public/search`).
 *
 * Gövde alanları (işçi gövde şeması): `tip` (tam olarak `"NormDenetimi"` ya da `"BireyselBasvuru"`), `sorgu?` (kırpılır; boş olmayan, ≤ 250 kod noktası), `basvuru_no?` (yalnız
 * `BireyselBasvuru`), `esas_no?` ve `karar_no?` (yalnız `NormDenetimi`), `sayfa?` (≥ 1, 1 tabanlı; varsayılan 1), `boyut?` (≥ 1; varsayılan 20). Numaralar `YYYY/N` ya da `YYYY-N`
 * (boşluk yok) olmalı ve gövdeye `YYYY/N` olarak yazılır. Hiçbiri zorunlu değildir (yalnız `tip` ile liste de alınır). `boyut > AZAMI_BOYUT` kırpılır ve `boyut_kirpildi` uyarısı eklenir.
 *
 * Künye (yalnız ölçülmüş alanlardan; başvuran adı okunmaz): `daire = kararVerenBirimLabel` (okunabilir ad; `kararVerenBirim` gerçek kayıtta UUID olduğundan yalnız düz metinse yedektir, UUID asla daire olmaz); `esas_no` bireyselde `basvuruNo`, normde `esasNo`; `karar_no` yalnız normde `kararNo`;
 * `karar_tarihi` `kararTarihi`'nden ortak gün ayrıştırıcıyla (tarih-saat değeri İstanbul gününe iner); `kimlik = aym:<tip>:<id>`; `tr_uri = tr://aym/<norm|bireysel>/<yil>-<no>`
 * (esas numarasından); `resmi_link = aymLink(tip, id)`.
 *
 * Uyarılar: `boyut_kirpildi`; `eksik_esas_no` (esas numarası alanı yok ya da boş: öğe atlanır); `esas_no_bicimi` (numara `YYYY/N` değil: öğe kalır, `tr_uri` null);
 * `ayristirma_kaymasi_olasi` (kimliği bozuk ya da nesne olmayan öğe: atlanır; okunamayan tarih: öğe kalır, `karar_tarihi` null).
 *
 * @throws {AdaptorHatasi} `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_tip`, `gecersiz_sorgu`, `gecersiz_basvuru_no`, `gecersiz_esas_no`, `gecersiz_karar_no`,
 *   `gecersiz_parametre` (numara alanı tip ile uyumsuz), `gecersiz_sayfalama`; yanıt gövdesi nesne değil: `govde_nesne_degil`), `ayristirma_kaymasi`/`data_ya_da_total`
 *   (liste sarmalayıcısı ya da `total` beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
 */
export async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>, kaynakSayfaTabani: number = KAYNAK_SAYFA_TABANI): Promise<AramaSonucu> {
  const tip = govde.tip;
  tipDenetle(tip);
  const sorgu = sorguDenetle(govde.sorgu);
  const basvuruNo = numaraDenetle(govde.basvuru_no, "gecersiz_basvuru_no");
  const esasNo = numaraDenetle(govde.esas_no, "gecersiz_esas_no");
  const kararNo = numaraDenetle(govde.karar_no, "gecersiz_karar_no");
  if ((basvuruNo !== null && tip !== BIREYSEL) || ((esasNo !== null || kararNo !== null) && tip !== NORM)) {
    throw new AdaptorHatasi("ayristirma", "gecersiz_parametre");
  }
  const sayfa = govde.sayfa === undefined ? ILK_SAYFA : govde.sayfa; // Python varsayılanı: yok ⇒ varsayılan; `null` varsayılan DEĞİLDİR (geçersiz)
  const boyutGirdisi = govde.boyut === undefined ? VARSAYILAN_BOYUT : govde.boyut;
  sayfalamaDenetle(sayfa, boyutGirdisi, ILK_SAYFA);

  const uyarilar: string[] = [];
  let boyut = boyutGirdisi as number;
  if (boyut > AZAMI_BOYUT) {
    boyut = AZAMI_BOYUT;
    ekle(uyarilar, "boyut_kirpildi");
  }
  const istek: Record<string, unknown> = { kararTipi: tip };
  for (const [ad, deger] of [
    ["query", sorgu],
    ["basvuruNo", basvuruNo],
    ["esasNo", esasNo],
    ["kararNo", kararNo],
  ] as const) {
    if (deger !== null) istek[ad] = deger;
  }
  istek.page = (sayfa as number) - ILK_SAYFA + kaynakSayfaTabani;
  istek.size = boyut;

  const yanit = await aramaUcunaIstek(istemci, istek, "ara");
  if (!nesneMi(yanit)) throw new AdaptorHatasi("ayristirma", "govde_nesne_degil");
  const liste = yanit[LISTE_ANAHTARI];
  const toplam = yanit[TOPLAM_ANAHTARI];
  if (!Array.isArray(liste) || !tamSayiMi(toplam) || toplam < 0) {
    throw new AdaptorHatasi("ayristirma_kaymasi", "data_ya_da_total"); // kanarya biçim kaymasını bu sebepten anlar (Yargıtay ile aynı)
  }
  const ogeler: Kunye[] = [];
  for (const oge of liste) {
    const kunye = kunyeKur(oge, tip, uyarilar);
    if (kunye !== null) ogeler.push(kunye);
  }
  return AramaSonucu.parse({ ogeler, toplam, uyarilar });
}

/**
 * Yanıt öğesinin `id`'si istenen kimlikle aynı mı? TAM eşitlik; büyük/küçük harf katlaması yoktur.
 *
 * Tek istisna: iki taraf da kanonik UUID metniyse (`UUID_KALIBI`) harf büyüklüğü fark etmez (UUID onaltılık rakamları harf duyarsızdır: RFC 9562). `KIMLIK_KALIBI` UUID olmayan
 * belirteçlere de izin verir (norm denetimi kimlikleri ölçülmedi); onlar harf duyarlı olabilir, katlanırsa iki ayrı kayıt birbirine karışırdı. `id` metin değilse (yok, sayı, `null`)
 * aynı değildir.
 */
export function kimlikAyniMi(donen: unknown, istenen: string): boolean {
  if (typeof donen !== "string") return false;
  if (donen === istenen) return true;
  return tamEslesir(UUID_KALIBI, donen) && tamEslesir(UUID_KALIBI, istenen) && donen.toLowerCase() === istenen.toLowerCase();
}

/**
 * `icerik` (HTML, entity'li) → metin: yalnız `htmlMetne` (kodlama denetimi YOK: `icerik` JSON'dan gelen hazır bir dizgidir, bayt çözme yoktur). `getir`in kullandığı tek çıkarım yoludur.
 */
export function icerikMetni(icerik: string): string {
  return htmlMetne(icerik);
}

/**
 * Ham baytlardan (`getir`in yazdığı `icerik`'in ÖZGÜN UTF-8 baytları) metin: baytlar katı UTF-8 olarak dizgiye döner (BOM atılmaz: `icerik` baştaki U+FEFF'i taşıyorsa canlı yolda da taşır) ve
 * `icerikMetni`den geçer. `icerik` düzeyinde `baytlariCoz`/mojibake denetimi BİLEREK yoktur: canlı yol mojibake denetimini taşıma katmanında JSON GÖVDESİNE uygular (`istemci.ts`) ve `icerik`'i
 * ayrıştırdıktan sonra yeniden denetlemez. Burada yeniden denetlense, canlıda kabul edilen bir karar (örn. sunucu `Ã`'yı JSON kaçışıyla gönderdiğinde gövde denetimini geçen, ≥ 200 harfte %0,5'ten çok
 * `Ã`/`Å`/`Ä±` içeren metin) arşiv tüketicisinde kalıcı `kodlama` hatasına (DLQ) dönüşürdü; gövde artık yok, denetim aynı girdiyle yinelenemez. Arşiv kuyruğu tüketicisi (`arsiv/ham-metin.ts`) bunu kullanır.
 *
 * @throws TypeError baytlar geçerli UTF-8 değil (`getir` yalnız `TextEncoder` çıktısı yazar: olmamalı).
 */
export function hamdanIcerikMetni(bayt: Uint8Array): string {
  return icerikMetni(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bayt));
}

/**
 * Bir kararın metnini getirir (aynı uç, gövde `{"kararTipi", "id", "page", "size": 1}`). Gövde alanları: `tip`, `uuid` (bir aramadan gelen karar `id`'si).
 *
 * Metin `data[0].icerik`'tedir (HTML, entity'li): yalnız `htmlMetne` ile `metin` olur (`mime="text/html"`); ayrıştırıcı entity'leri bir kez çözer, ayrıca çözüm uygulanmaz (modül notu: çift
 * çözme kaçışlı düz metni etikete çevirirdi). `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` `icerik`'in ÖZGÜN UTF-8 baytları üzerindendir. `Belge.kunye` null'dır: künyeyi kapı önbellekten doldurur.
 *
 * Yanıt tam olarak bir öğe içermelidir ve öğenin `id`'si istenen `uuid` ile AYNI olmalıdır (`kimlikAyniMi`); aksi halde başka bir kararın metni verilmez. Kimlik, metne bakılmadan önce denetlenir.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_tip`, `gecersiz_kimlik` (istek atılmaz); `ayristirma`/`govde_nesne_degil`, `ayristirma_kaymasi`/`data_anahtari` (`data` liste değil),
 *   `ayristirma`/`metin_yok` (liste boş ya da tek öğe değil, öğe nesne değil, `icerik` yok ya da boş), `kimlik_uyusmazligi` (öğenin `id`'si yok ya da istenenden farklı), `icerik_tipi`
 *   (metin değil), `icerik_kodlama` (UTF-8'e kodlanamayan vekil karakter), `bos_metin` (HTML'den metin çıkmadı), `html_cok_buyuk` (HTML `HTML_AZAMI_KARAKTER`'i aşıyor); `KaynakIstemcisi` hataları.
 */
export async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>, kaynakSayfaTabani: number = KAYNAK_SAYFA_TABANI): Promise<Belge> {
  const tip = govde.tip;
  tipDenetle(tip);
  const uuid = kimlikDenetle(govde.uuid, KIMLIK_KALIBI);
  const yanit = await aramaUcunaIstek(istemci, { kararTipi: tip, id: uuid, page: kaynakSayfaTabani, size: 1 }, "getir");
  if (!nesneMi(yanit)) throw new AdaptorHatasi("ayristirma", "govde_nesne_degil");
  const liste = yanit[DETAY_LISTE_ANAHTARI];
  if (!Array.isArray(liste)) throw new AdaptorHatasi("ayristirma_kaymasi", "data_anahtari");
  const oge: unknown = liste[0];
  if (liste.length !== 1 || !nesneMi(oge)) throw new AdaptorHatasi("ayristirma", "metin_yok");
  if (!kimlikAyniMi(oge[KIMLIK_ALANI], uuid)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi"); // başka kararın metni asla dönmez
  const icerik = oge[ICERIK_ALANI];
  if (icerik === null || icerik === undefined || (typeof icerik === "string" && pyKirp(icerik) === "")) throw new AdaptorHatasi("ayristirma", "metin_yok");
  if (typeof icerik !== "string") throw new AdaptorHatasi("ayristirma", "icerik_tipi");
  if (YETIM_VEKIL.test(icerik)) throw new AdaptorHatasi("ayristirma", "icerik_kodlama"); // JSON'daki yalnız vekil karakter: geçerli bir metin değil
  const ham = new TextEncoder().encode(icerik);
  const metin = icerikMetni(icerik);
  if (pyKirp(metin) === "") throw new AdaptorHatasi("ayristirma", "bos_metin");
  return belgeKur(ham, "text/html", metin);
}

/**
 * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi; `govde` = manifestin `kanarya.govde`). `daire` = `kararVerenBirimLabel`, `tr_uri` esas numarasından
 * kurulur; `karar_no` yalnız norm denetiminde vardır (bireysel başvuru sonucunda karar numarası yok: `kunyeKur`). Kaydedilmiş gerçek `aym_ara` yanıtı (2026-12-20) bu kümeyi tam doldurur.
 */
export function kanaryaAlanlari(govde: Readonly<Record<string, unknown>>): readonly string[] {
  const ortak = ["mahkeme", "daire", "esas_no", "karar_tarihi", "tr_uri"];
  return govde["tip"] === NORM ? ["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"] : ortak;
}

/** AYM adaptörü: manifest kimliği `aym`, işlemler `ara` ve `getir`. Kaydı `adaptorler/index.ts` yapar. */
export const aymAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: {
    ara: (istemci, govde) => ara(istemci, govde),
    getir: (istemci, govde) => getir(istemci, govde),
  },
  kanaryaAlanlari,
};
