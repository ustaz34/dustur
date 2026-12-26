// mevzuat.gov.tr (Mevzuat Bilgi Sistemi) adaptörü (Task 9): Cumhurbaşkanlığı mevzuat arama ve metin.
//
// Python `adapters-tr/hukuk_tr/adaptorler/mevzuat_gov.py` portudur; Python dosyası davranış kaynağıdır (sabit adları, değerleri, hata `sebep`/`ayrinti` dizgeleri aynı).
//
// Uçlar (`sources/mevzuat_gov.yaml`, kova `cumhurbaskanligi`: 1 istek / 3 sn; Resmî Gazete ile ORTAK kova):
//
// - `ara`: `POST https://www.mevzuat.gov.tr/Anasayfa/MevzuatDatatable` (JSON gövde) → `AramaSonucu` (`MevzuatKunye` listesi).
// - `metin`: `GET /anasayfa/MevzuatFihristDetayIframe?MevzuatTur=&MevzuatNo=&MevzuatTertip=` → `Belge` (künyesiz).
// - `maddeAyikla(metin, maddeNo)`: SAF yardımcı (işlem değildir, istek atmaz): bütün metinden tek maddeyi ayıklar.
// - `kanarya`: manifestteki `kanarya.islem` işlemi (`ara`) `kanarya.govde` ile çağrılır (çağırıcı `cagir.ts` yapar; Python'daki `kanarya` işlevi yalnız bunu yapıyordu).
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, User-Agent, host izin listesi ve yönlendirme `KaynakIstemcisi`'ndedir (kova ve devre kesici
// bekçi DO'sundadır). Adaptör `kaydet` ÇAĞIRMAZ (kaydı `adaptorler/index.ts` yapar). Günlük yazılmaz (arama ifadesi dahil). Kaynaktan bağımsız yardımcılar `ortak.ts`'tedir.
//
// İstek disiplini: kaynak, geliştirici IP'sini bir kez engellemiş Cumhurbaşkanlığı WAF'ının arkasındadır (ölçüm raporu, 4. tur). Her girdi KAYNAĞA GİTMEDEN
// doğrulanır; adaptör antiforgery belirteci aramaz, çerez ya da başlık UYDURMAZ. Çerezler `KaynakIstemcisi`'nin bellek içi kavanozundadır; kaynak isteği reddederse
// hata olduğu gibi yüzeye çıkar. `.doc` yolu (OLE ikili Word) hiç kullanılmaz.
//
// Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, mevzuat.gov.tr bölümü; tools/olcum/hedefler.yaml `mevzuat_gov_*`):
//
// - `POST /Anasayfa/MevzuatDatatable` 200 JSON döner. `MevzuatTur` hem metin (`Kanun`) hem sayı (`1`) kabul eder: adaptör sayı yollar.
// - `AranacakIfade` Base64 (UTF-8 baytları, standart alfabe, dolgulu) OLMALIDIR: düz metinde süzgeç sessizce yok sayılır (tüm kanunlar, 852). Base64'te
//   `AranacakYer: "Baslik"`, `GenelArama: true` ile 301 doğru sonuç döndü.
// - Başlıklarda `<span style='background-color:yellow'>…</span>` vurgusu vardır: her metin alanından sarmalayıcı atılır (iç metin kalır) ve alan düz metne indirilir.
//   Hiçbir başlıkta vurgu yoksa süzgeç yok sayılmış olabilir: `filtre_yok_sayildi`.
// - Metin yolu: bayt UTF-8, `<meta>` Windows-1254 diyor; çözme `KaynakIstemcisi`'nde bayttan yapılır (`baytlariCoz`: bayt kanıtı beyanı geçer).
// - Tertip varsayılmaz, aramadan gelir (kanunlarda 5).
//
// 23 Aralık 2026'da kaydedilmiş gerçek yanıtla doğrulandı (`test/kaynak/olculen/mevzuat-gov-ara.json`; Cloudflare çıkışı, çerezsiz, antiforgery belirteçsiz): Kanun türü (1), ad araması,
// `LISTE_ANAHTARI`, `TOPLAM_ANAHTARI` ve `OGE_*` alanları. Başka türler, `Icerik`/`Tumu` ve ikinci sayfa ölçülmedi. İlk yazımdaki varsayımlar:
//
// - İstek gövdesinin kesin biçimi (`ISTEK_*` ve `PARAMETRE_*` sabitleri): yalnız ölçülen çağrının biçimi taklit edilir.
// - Yanıt sarmalayıcısı (`LISTE_ANAHTARI`, `TOPLAM_ANAHTARI`): DataTables adları. Toplam olarak `recordsFiltered` (süzgeçli toplam) varsayıldı; `recordsTotal` (süzgeçsiz
//   toplam; 852 mi 301 mi hangisinin hangi alanda olduğu ölçülmedi) bilerek OKUNMAZ. Genel yedek anahtar denenmez: sarmalayıcı ya da toplam yoksa `ayristirma_kaymasi`
//   (kanarya biçim kaymasını bundan anlar).
// - Öğe alanları (`OGE_*`): varlığa özgü adlar; çıplak ve genel adlar (`no`, `ad`, `tur`) aday değildir. Numarası, adı ya da tertibi okunamayan öğe atlanır
//   (`ayristirma_kaymasi_olasi`).
// - Antiforgery/çerez gereksinimi (çerezsiz istemcide durum ölçülmedi). Gerekirse oturum bellekte tutulur; belirteç kazınmaz.
//
// Künye: `kimlik = mevzuat_gov:<tur>.<tertip>.<no>`, `resmi_link = https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tur>&MevzuatTertip=<tertip>`
// (`<tur>` istekteki tür kodudur). `mevzuat_no` baştaki sıfırları atılmış rakam dizisidir (`kanunNoNormallestir`; `metin` aynı normalleşmeyi uygular, böylece
// künyedeki numara `metin`'e olduğu gibi verilebilir). `tr_uri` yalnız tür Kanun (1) VE tertip 4 ya da 5 ise `tr://kanun/<no>` olur (tertip 3 = 1960 öncesi seri: aynı numara başka kanundur, kanun serisi koruması; tertip 1–3 sessiz, tertip Düstur'un 1–5 dışındaysa `tertip_bilinmiyor` uyarısı), mülga mevzuatta (5) tertibe bakılmadan `tr://mulga/<no>`; başka tür için adres yoktur (`null`).
//
// Python'dan farklar (davranışı değiştirmeyen ya da çalışma zamanı gereği olanlar):
//
// - İşlemler Python anahtar sözcük parametreleri yerine `govde` nesnesi alır (`AdaptorIslemi`). Varsayılanlar (`yer`, `sayfa`, `boyut`) ANAHTAR YOKSA uygulanır; anahtar
//   var ve `null` ise geçersiz sayılır (Python `yer=None`). Zorunlu anahtar yoksa ya da bilinmeyen anahtar varsa `TypeError` (Python `TypeError`; kapıda şema bunu
//   zaten reddeder, çağırıcıda `ic_hata` olur).
// - Python'daki `HTML_YURUTUCU` (sınırlı iş parçacığı havuzu) yoktur: Workers'ta havuz yok, `htmlMetne` doğrudan çağrılır (girdi alan başına 4096 karakterle sınırlıdır).
// - JSON'da `1.0` ≡ `1` (Task 5 notu 3): `tur: 1.0`, `sayfa: 0.0`, öğe `mevzuatNo: 6698.0` Python'da float olduğundan reddedilirken burada tamsayı sayılır.
// - `sayfa * boyut` güvenli tamsayı aralığını aşarsa (Python sınırsız `int`) `start` kesin yazılamaz: istek atılmadan `ayristirma`/`gecersiz_sayfalama`.
// - `resmiGazeteTarihi` 0001–0999 yıllarına çözülürse (Python `date` kabul eder) `tipler.Tarih` (yıl ≥ 1000) künyeye koymaz. Python'da işçi künyeyi bu tarihle kurar, kapının işçi
//   yanıtı doğrulaması bütün yanıtı reddederdi: çağıran `ayristirma`/`isci_semasi` görürdü. Aynı uçtan uca sonuç burada açıkça kurulur: `AdaptorHatasi("ayristirma", "isci_semasi")`
//   (tarih okunamıyormuş gibi `null`lanmaz; bu kural AYM ve Bedesten içtihat adaptörlerinde de aynıdır). Başka türlü `MevzuatKunye.parse` `ZodError` fırlatıp `ic_hata` olurdu.
// - Vurgu desenleri Python'un sahiplenici niceliklerini (`*+`, `++`, `?+`) JS'te olmadığından `(?=(?<ad>…))\k<ad>` (öngörü + geri başvuru = atomik grup) ile kurar: geri izleme
//   yoktur, girdiyle doğrusaldır; kabul edilen dizgi kümesi aynıdır. `iu` bayrakları Python `re.IGNORECASE`'in Unicode büyük/küçük harf eşlemesini (ör. `ſ` ≡ `s`, Kelvin `K` ≡ `k`) taşır.
// - `madde_ayikla` `araclar/madde-ayikla.ts`'in `maddeAyiklaDetay`'ını kullanır (kapı aracının tek gerçeklemesi; kopya yok): sınır aşımları burada Python gibi `AdaptorHatasi` fırlatır.

import { PYTHON_BOSLUGU, pyKirp } from "../../py-bosluk";
import { Tarih } from "../../tipler";
import {
  MADDE_AZAMI_BASLIK,
  MADDE_METIN_AZAMI_KARAKTER,
  MADDE_NO_AZAMI_KARAKTER,
  maddeAyiklaDetay,
} from "../../araclar/madde-ayikla";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { baytlariCoz } from "../kodlama";
import {
  AramaSonucu,
  MevzuatKunye,
  bosMu,
  belgeKur,
  ekle,
  gunOku,
  kanunNoNormallestir,
  nesneMi,
  sayfalamaDenetle,
  tamEslesir,
  tamSayiMi,
  temizMetin,
  type Belge,
} from "../ortak";
import { guncelKanunTertibiMi, kanunTertibiBilinmiyorMu, TERTIP_BILINMIYOR_UYARISI } from "../kanun-serisi";
import { kanunUri, mevzuatUri, mulgaTuruMu } from "../truri";

export { MADDE_AZAMI_BASLIK, MADDE_METIN_AZAMI_KARAKTER, MADDE_NO_AZAMI_KARAKTER };

export const KAYNAK = "mevzuat_gov";

export const TABAN_URL = "https://www.mevzuat.gov.tr";
export const ARAMA_URL = `${TABAN_URL}/Anasayfa/MevzuatDatatable`;
export const METIN_URL = `${TABAN_URL}/anasayfa/MevzuatFihristDetayIframe`;
export const RESMI_LINK_URL = `${TABAN_URL}/mevzuat`;

export const YERLER = ["Baslik", "Icerik", "Tumu"] as const;
export type Yer = (typeof YERLER)[number];

/** Kanun türünün kodu (`MevzuatTur=1`): `tr://kanun/<no>` yalnız bu türde üretilir. */
export const KANUN_KODU = 1;
export const TUR_EN_AZ = 1;
export const TUR_EN_COK = 99;
export const VARSAYILAN_SAYFA = 0;
export const VARSAYILAN_BOYUT = 10;
/** `length` üst sınırı; aşılırsa kırpılır ve `boyut_kirpildi` yazılır. */
export const AZAMI_BOYUT = 100;
export const IFADE_EN_AZ = 2;
export const IFADE_EN_COK = 250;
/** Künyedeki (`ara` sonucu) `mevzuat_no`: en çok 6 haneli ASCII rakam dizisi (baştaki sıfırlar atılır; yalnız sıfırlar geçersiz). `metin` girdisi için bkz. `METIN_NO_KALIBI`. */
export const NO_KALIBI = /[0-9]{1,6}/;
/**
 * `metin(no=...)` girdisi: en çok 9 haneli ASCII rakam dizisi (baştaki sıfırlar atılır; yalnız sıfırlar geçersiz). Künye numarasından (`NO_KALIBI`, 6 hane) AYRIDIR: kanun dışı türlerin
 * (yönetmelik, tebliğ ...) numaraları 6 haneyi aşar (ölçülen: `MevzuatNo=20112226`, Bedesten'de `200915478`) ve çağıran onları künyedeki koordinatlardan `metin`e verir. 9 hane
 * `KANUN_NO_AZAMI_HANE` ile aynıdır; `isci.schema.json` `islemler.mevzuat_gov.metin.no` deseni bununla birebir eşleşmelidir (sema.test.ts/Python eşlik testi).
 */
export const METIN_NO_KALIBI = /[0-9]{1,9}/;
/** `metin(tertip=...)` girdisi ve künyedeki `tertip`: 1–2 haneli ASCII rakam dizisi. Hiçbir zaman varsayılmaz. */
export const TERTIP_KALIBI = /[0-9]{1,2}/;

export const AD_AZAMI_KARAKTER = 1000;
export const TUR_AZAMI_KARAKTER = 100;
export const RG_SAYISI_AZAMI_KARAKTER = 64;
/** Bir yanıt alanından işlenen en çok karakter (vurgu temizleme ve HTML indirgeme çalışması sınırlı kalsın). */
export const ALAN_AZAMI_KARAKTER = 4096;

// --- istek alan adları (gerçek yanıtla doğrulandı) -----------------------------------------------------

export const ISTEK_DRAW = "draw";
export const ISTEK_BASLANGIC = "start";
export const ISTEK_UZUNLUK = "length";
export const ISTEK_PARAMETRELER = "parameters";
export const PARAMETRE_TUR = "MevzuatTur";
export const PARAMETRE_IFADE = "AranacakIfade";
export const PARAMETRE_YER = "AranacakYer";
export const PARAMETRE_GENEL_ARAMA = "GenelArama";
/** DataTables çizim sayacı; tek istekli kullanımda sabittir. */
export const DRAW_DEGERI = 1;
/** `metin` ve `resmi_link` sorgu parametreleri (metin ucu ölçüldü; `resmi_link` sırası: no, tür, tertip). */
export const SORGU_TUR = "MevzuatTur";
export const SORGU_NO = "MevzuatNo";
export const SORGU_TERTIP = "MevzuatTertip";

// --- yanıt alan adları (gerçek yanıtla doğrulandı) ---------------------------------------------------

export const LISTE_ANAHTARI = "data";
export const TOPLAM_ANAHTARI = "recordsFiltered";
export const OGE_NO_ALANI = "mevzuatNo";
export const OGE_AD_ALANI = "mevAdi"; // `mevzuatAdi` DEĞİL (o Bedesten'in alanıdır): 23 Aralık 2026 gerçek yanıtı
export const OGE_TERTIP_ALANI = "mevzuatTertip";
export const OGE_TUR_ALANI = "mevzuatTur";
export const OGE_RG_TARIHI_ALANI = "resmiGazeteTarihi";
export const OGE_RG_SAYISI_ALANI = "resmiGazeteSayisi";

// --- vurgu ---------------------------------------------------------------------------------------

const BOSLUK = `[${PYTHON_BOSLUGU}]`;

/**
 * Vurgu açılış etiketi (`sarmalayici` ise ardından etiketsiz iç metin ve kapanış etiketi) için düzenli ifade gövdesi.
 *
 * Python'un sahiplenici niceliği (`X*+`, `X++`, `X?+`) JS'te yoktur; karşılığı `(?=(?<ad>X))\k<ad>` kalıbıdır: öngörü atomiktir (içine geri dönülmez), geri başvuru
 * yakalananı tüketir. Adlar desen başına benzersizdir.
 */
function vurguDeseni(sarmalayici: boolean): string {
  let sayac = 0;
  const sahiplenici = (x: string, ad: string = `s${sayac++}`): string => `(?=(?<${ad}>${x}))\\k<${ad}>`;
  const acilis = [
    "<span",
    sahiplenici(`${BOSLUK}+`),
    "style",
    sahiplenici(`${BOSLUK}*`),
    "=",
    sahiplenici(`${BOSLUK}*`),
    sahiplenici(`['"]?`, "tirnak"),
    sahiplenici(`${BOSLUK}*`),
    "background-color",
    sahiplenici(`${BOSLUK}*`),
    ":",
    sahiplenici(`${BOSLUK}*`),
    "yellow",
    sahiplenici(`${BOSLUK}*`),
    sahiplenici(";?"),
    sahiplenici(`${BOSLUK}*`),
    "\\k<tirnak>",
    sahiplenici(`${BOSLUK}*`),
    ">",
  ];
  if (!sarmalayici) return acilis.join("");
  return [...acilis, sahiplenici("[^<]*", "ic"), "</span", sahiplenici(`${BOSLUK}*`), ">"].join("");
}

/**
 * Vurgu açılış etiketi: tırnak biçimi (`'`, `"`, yok), boşluk ve büyük/küçük harf farkı tolere edilir.
 *
 * Bütün nicelikler SAHİPLENİCİDİR (bkz. `vurguDeseni`): geri izleme yoktur, deseni girdiyle doğrusal tutar. Sahiplenicisiz eski biçimde (`yellow\s*;?\s*<tırnak>\s*>`)
 * tırnak boşken üç bitişik `\s*` vardı ve `>` içermeyen bir boşluk dizisinde küp (O(n³)) zaman alırdı. Sahiplenici biçim eşdeğerdir: her niceliği izleyen öğe
 * (`;`, tırnak, `>`, sabit sözcük) boşluk olamaz, yani nicelik hiçbir zaman izleyen öğeye pay bırakmak zorunda kalmaz; kabul edilen dizgi kümesi değişmez.
 * Genel (`g`) bayrağı YOKTUR (`lastIndex` durumu taşımasın); yalnız `test`/`exec` içindir.
 */
export const VURGU_ACILISI = new RegExp(vurguDeseni(false), "iu");

/**
 * Açılış etiketi + etiketsiz iç metin + kapanış: iç metin kalır (`[^<]*` iç içe etiketlerde eşleşmez; ardından `<` gerekir, bu yüzden sahiplenici olması eşleşme
 * kümesini değiştirmez ve doğrusal çalışır). `ham.replace(VURGU_SARMALAYICI, "$<ic>")` ile kullanılır (`g` bayrağı: `replace` her çağrıda `lastIndex`'i sıfırlar).
 */
export const VURGU_SARMALAYICI = new RegExp(vurguDeseni(true), "giu");

/** Python `s[:n]` (kod noktası sayar, UTF-16 kod birimi değil): vekil çifti ortadan kesilmez. */
function ilkKodNoktalari(metin: string, azami: number): string {
  if (metin.length <= azami) return metin; // kod noktası sayısı ≤ kod birimi sayısı
  let i = 0;
  for (let n = 0; n < azami && i < metin.length; n += 1) {
    const kod = metin.charCodeAt(i);
    i += kod >= 0xd800 && kod <= 0xdbff && i + 1 < metin.length && (metin.charCodeAt(i + 1) & 0xfc00) === 0xdc00 ? 2 : 1;
  }
  return metin.slice(0, i);
}

/** Python `len(metin)`: kod noktası sayısı (vekil çift tek sayılır; yetim vekil de bir). */
function kodNoktasiSayisi(metin: string): number {
  let sayi = 0;
  for (const _ of metin) sayi += 1;
  return sayi;
}

/**
 * Kaynağın bir metin alanı → vurgu sarmalayıcıları atılmış, HTML etiketi/varlığı indirgenmiş, boşlukları teke inmiş düz metin (en çok `azami` karakter).
 *
 * `htmlMetne` ÖZEL OLARAK YAKALANMAZ: bir gün fırlatırsa alan sessizce "" olup nedeni gizlenmesin, hata arama sonucuna kadar yükselsin (sabit sebep/ayrıntı kodu taşır, girdi
 * değil). Girdi `ALAN_AZAMI_KARAKTER` ile sınırlıdır, yani boyut tavanına (`html_cok_buyuk`) takılamaz.
 */
export function duzMetin(ham: string, azami: number | null = null): string {
  let metin = ilkKodNoktalari(ham, ALAN_AZAMI_KARAKTER).replace(VURGU_SARMALAYICI, "$<ic>");
  if (metin.includes("<") || metin.includes("&")) metin = htmlMetne(metin);
  return temizMetin(metin, azami);
}

// --- girdi doğrulama (istek atılmadan) ----------------------------------------------------------------

const YETIM_VEKIL = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** Kırpılmış, `IFADE_EN_AZ`–`IFADE_EN_COK` karakterlik, UTF-8'e kodlanabilir metin; aksi halde `ayristirma`/`gecersiz_ifade`. */
function ifadeDenetle(ifade: unknown): string {
  if (typeof ifade !== "string") throw new AdaptorHatasi("ayristirma", "gecersiz_ifade");
  const kirpik = pyKirp(ifade);
  const uzunluk = kodNoktasiSayisi(kirpik);
  if (!(IFADE_EN_AZ <= uzunluk && uzunluk <= IFADE_EN_COK)) throw new AdaptorHatasi("ayristirma", "gecersiz_ifade");
  if (YETIM_VEKIL.test(kirpik)) throw new AdaptorHatasi("ayristirma", "gecersiz_ifade"); // yalnız vekil karakter: gövde UTF-8 baytı olarak kurulamaz
  return kirpik;
}

/** `TUR_EN_AZ`–`TUR_EN_COK` tamsayı (bool, kesirli, metin değil); aksi halde `ayristirma`/`gecersiz_tur`. */
function turDenetle(tur: unknown): asserts tur is number {
  if (!(tamSayiMi(tur) && TUR_EN_AZ <= tur && tur <= TUR_EN_COK)) throw new AdaptorHatasi("ayristirma", "gecersiz_tur");
}

function yerDenetle(yer: unknown): asserts yer is Yer {
  if (typeof yer !== "string" || !(YERLER as readonly string[]).includes(yer)) throw new AdaptorHatasi("ayristirma", "gecersiz_yer");
}

/** `METIN_NO_KALIBI`'na tam uyan ve sıfırdan farklı numara → baştaki sıfırları atılmış hâli; aksi halde `ayristirma`/`gecersiz_no`. */
function noDenetle(no: unknown): string {
  const normal = typeof no === "string" && tamEslesir(METIN_NO_KALIBI, no) ? kanunNoNormallestir(no) : null;
  if (normal === null) throw new AdaptorHatasi("ayristirma", "gecersiz_no");
  return normal;
}

function tertipDenetle(tertip: unknown): string {
  if (typeof tertip !== "string" || !tamEslesir(TERTIP_KALIBI, tertip)) throw new AdaptorHatasi("ayristirma", "gecersiz_tertip");
  return tertip;
}

/**
 * `govde` anahtarlarını Python işlevinin parametreleri gibi çözer: zorunlu anahtar yoksa ya da bilinmeyen anahtar varsa `TypeError` (Python `TypeError`).
 * Varsayılanı olan alanlar anahtar YOKSA `varsayilanlar`dan gelir; anahtar var ve `null` ise `null` kalır (geçersiz). Anahtar aramaları `Set`/`Object.hasOwn` ile
 * yapılır (kaynak/arayan dizgesi `constructor` gibi prototip adı olabilir).
 */
function govdeCoz(govde: Record<string, unknown>, zorunlu: readonly string[], varsayilanlar: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const izinli = new Set([...zorunlu, ...Object.keys(varsayilanlar)]);
  for (const anahtar of Object.keys(govde)) {
    if (!izinli.has(anahtar)) throw new TypeError(`beklenmeyen alan: ${anahtar}`);
  }
  for (const anahtar of zorunlu) {
    if (!Object.hasOwn(govde, anahtar)) throw new TypeError(`zorunlu alan yok: ${anahtar}`);
  }
  const sonuc: Record<string, unknown> = {};
  for (const anahtar of izinli) sonuc[anahtar] = Object.hasOwn(govde, anahtar) ? govde[anahtar] : varsayilanlar[anahtar];
  return sonuc;
}

// --- arama sonucu: künye -------------------------------------------------------------------------------

/** Python `urlencode` (`quote_plus`): burada değerler yalnız rakamdır; sırayı korur. */
function sorguMetni(ciftler: ReadonlyArray<readonly [string, string]>): string {
  return new URLSearchParams(ciftler.map(([ad, deger]) => [ad, deger])).toString();
}

/** Mevzuatın kaynaktaki sayfası: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tur>&MevzuatTertip=<tertip>`. */
export function resmiLink(tur: number, no: string, tertip: string): string {
  return `${RESMI_LINK_URL}?${sorguMetni([[SORGU_NO, no], [SORGU_TUR, String(tur)], [SORGU_TERTIP, tertip]])}`;
}

/** Tamsayı (bool değil) ya da metin alanı → düz metin; başka tip (nesne, liste, kesirli sayı, bool, null) `null`. */
function sayiMetni(deger: unknown): string | null {
  if (tamSayiMi(deger)) return String(deger);
  return typeof deger === "string" ? duzMetin(deger) : null;
}

const RAKAM_DIZISI = /^[0-9]+$/;

/**
 * Öğenin tür alanı → `MevzuatKunye.tur` metni; öğe isteğin türüne ait değilse `null` (öğe atlanır).
 *
 * Alan yok/boşsa istekteki tür kodu yazılır (süzgeç türe göredir). Sayısal kod ya da kod metni istekteki türle AYNI olmalıdır: farklıysa kaynak türü süzmemiş demektir
 * ve yanlış türün künyesi üretilmez (öğe atlanır). Başka metin (`Kanun`) olduğu gibi (düz metne indirilip) yazılır. Okunamayan tip (nesne, liste, kesirli, bool) istekteki
 * kodu yazar ve `ayristirma_kaymasi_olasi` ekler.
 */
function turOku(deger: unknown, tur: number, uyarilar: string[]): string | null {
  if (bosMu(deger)) return String(tur);
  const metin = sayiMetni(deger);
  if (metin === null) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return String(tur);
  }
  if (RAKAM_DIZISI.test(metin)) return Number(metin) === tur ? String(tur) : null;
  return temizMetin(metin, TUR_AZAMI_KARAKTER) || String(tur); // `metin` zaten temiz: yalnız kod noktası kırpması (Python `metin[:TUR_AZAMI_KARAKTER]`)
}

/** Yoksa/boşsa `null`; dolu ama `okuyucu` okuyamıyorsa `null` ve `ayristirma_kaymasi_olasi`. */
function istegeBagliAlan(deger: unknown, okuyucu: (d: unknown) => string | null, uyarilar: string[]): string | null {
  if (bosMu(deger)) return null;
  const sonuc = okuyucu(deger);
  if (sonuc === null) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  return sonuc;
}

function rgTarihiOku(deger: unknown): string | null {
  const metin = sayiMetni(deger);
  if (metin === null) return null;
  let gun: string | null;
  try {
    gun = gunOku(metin);
  } catch (hata) {
    if (!(hata instanceof RangeError)) throw hata;
    return null; // Python `ValueError`/`OverflowError` (9999 yılı gibi uç değerlerde saat dilimi çevirisi)
  }
  if (gun !== null && !Tarih.safeParse(gun).success) throw new AdaptorHatasi("ayristirma", "isci_semasi"); // 0001–0999 yılları sözleşme `Tarih`inde yok (başlık notu)
  return gun;
}

function rgSayisiOku(deger: unknown): string | null {
  const metin = sayiMetni(deger);
  if (metin === null || metin === "" || kodNoktasiSayisi(metin) > RG_SAYISI_AZAMI_KARAKTER) return null;
  return metin;
}

/** Tek arama satırından `MevzuatKunye`; kurulamıyorsa `null` (öğe atlanır) ve `uyarilar`a gerekçe yazılır. */
function kunyeKur(oge: unknown, tur: number, uyarilar: string[]): MevzuatKunye | null {
  if (!nesneMi(oge)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return null;
  }
  const hamAd = oge[OGE_AD_ALANI];
  const noMetni = sayiMetni(oge[OGE_NO_ALANI]);
  const tertip = sayiMetni(oge[OGE_TERTIP_ALANI]);
  const no = noMetni !== null ? kanunNoNormallestir(noMetni) : null;
  const ad = typeof hamAd === "string" ? duzMetin(hamAd, AD_AZAMI_KARAKTER) : null;
  if (no === null || !tamEslesir(NO_KALIBI, no) || !ad || tertip === null || !tamEslesir(TERTIP_KALIBI, tertip)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // numara, ad ya da tertip okunamadı: kaynak biçimi kaymış olabilir
    return null;
  }
  const turMetni = turOku(oge[OGE_TUR_ALANI], tur, uyarilar);
  if (turMetni === null) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // öğe istenen türde değil
    return null;
  }
  // 12b inceleme I-1: Kanun künyesinde tertip Düstur'un 1–5 tertibi dışındaysa (tertip alanı zorunludur: yok/okunamayan öğe zaten atlanıp kayma uyarısı verir) `tr_uri` yokluğu görünür olur. Eski seri (1–3) sessizdir.
  if (tur === KANUN_KODU && kanunTertibiBilinmiyorMu(tertip)) ekle(uyarilar, TERTIP_BILINMIYOR_UYARISI);
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${tur}.${tertip}.${no}`,
    mevzuat_no: no,
    ad,
    tur: turMetni,
    tertip,
    rg_tarihi: istegeBagliAlan(oge[OGE_RG_TARIHI_ALANI], rgTarihiOku, uyarilar),
    rg_sayisi: istegeBagliAlan(oge[OGE_RG_SAYISI_ALANI], rgSayisiOku, uyarilar),
    gerekce_id: null,
    resmi_link: resmiLink(tur, no, tertip),
    // Yalnız Kanun ve tertip 4/5 (kanun serisi koruması, Görev 12b ek 1: tertip 3 = 1960 öncesi seri, aynı numara başka kanundur). `no` normalleşmiş ve ≤ 9 hane: `kanunUri` null dönmez (Python `ValueError` fırlatmazdı)
    // Mülga mevzuat (`MevzuatTur=5`) tertibe bakılmadan `tr://mulga/<no>` taşır (F5; Bedesten künyesiyle aynı adres).
    tr_uri: tur === KANUN_KODU ? (guncelKanunTertibiMi(tertip) ? kanunUri(no) : null) : mulgaTuruMu(turMetni) ? mevzuatUri("mulga", no) : null,
  });
}

/** Sayfadaki her satırdan künye kurar (okunamayanlar atlanır, gerekçe `uyarilar`a yazılır). */
function ogeleriKur(liste: readonly unknown[], tur: number, uyarilar: string[]): MevzuatKunye[] {
  const ogeler: MevzuatKunye[] = [];
  for (const oge of liste) {
    const kunye = kunyeKur(oge, tur, uyarilar);
    if (kunye !== null) ogeler.push(kunye);
  }
  return ogeler;
}

/** Python `base64.b64encode(metin.encode("utf-8")).decode("ascii")` (standart alfabe, dolgulu). */
function base64Utf8(metin: string): string {
  let ikili = "";
  for (const bayt of new TextEncoder().encode(metin)) ikili += String.fromCharCode(bayt);
  return btoa(ikili);
}

// --- işlemler ------------------------------------------------------------------------------------

/**
 * Mevzuat arar (`POST /Anasayfa/MevzuatDatatable`, JSON gövde). Tam olarak BİR istek atılır.
 *
 * Girdi (`govde`): `ifade` kırpılmış 2–250 karakter; `tur` 1–99 tamsayı (1 = Kanun; bool/kesirli/metin geçersiz); `yer` `Baslik` (varsayılan), `Icerik` ya da `Tumu`;
 * `sayfa` ≥ 0 (0 tabanlı; varsayılan 0) ve `boyut` ≥ 1 tamsayı (varsayılan 10). `boyut > AZAMI_BOYUT` (100) kırpılır ve `boyut_kirpildi` yazılır.
 * Gövde: `{draw, start = sayfa*boyut, length = boyut, parameters: {MevzuatTur: tur, AranacakIfade: base64(utf8(ifade)), AranacakYer: yer, GenelArama: true}}`.
 * `toplam` kaynağın süzgeçli toplamıdır (atlanan öğeler onu değiştirmez).
 *
 * Künye ve vurgu kuralları modül notundadır. Uyarılar: `boyut_kirpildi`; `filtre_yok_sayildi` (sayfada başlık var ama hiçbirinde vurgu yok: kaynak ifadeyi uygulamamış
 * olabilir); `ayristirma_kaymasi_olasi` (numarası/adı/tertibi okunamayan ya da istenen türde olmayan öğe atlandı; okunamayan tür, tarih ya da RG sayısı: öğe kalır).
 *
 * @throws AdaptorHatasi `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_ifade`, `gecersiz_tur`, `gecersiz_yer`, `gecersiz_sayfalama`; yanıt gövdesi nesne değil:
 *   `govde_nesne_degil`), `ayristirma_kaymasi`/`data_ya_da_recordsFiltered` (liste sarmalayıcısı ya da toplam beklenen biçimde değil) ya da `KaynakIstemcisi` hataları
 *   (antiforgery reddi dahil).
 * @throws TypeError zorunlu alan (`ifade`, `tur`) yok ya da bilinmeyen alan var.
 */
export async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const girdi = govdeCoz(govde, ["ifade", "tur"], { yer: "Baslik", sayfa: VARSAYILAN_SAYFA, boyut: VARSAYILAN_BOYUT });
  const ifade = ifadeDenetle(girdi.ifade);
  const tur = girdi.tur;
  turDenetle(tur);
  const yer = girdi.yer;
  yerDenetle(yer);
  sayfalamaDenetle(girdi.sayfa, girdi.boyut, 0);
  const sayfa = girdi.sayfa as number;
  let boyut = girdi.boyut as number;
  const uyarilar: string[] = [];
  if (boyut > AZAMI_BOYUT) {
    boyut = AZAMI_BOYUT;
    ekle(uyarilar, "boyut_kirpildi");
  }
  const baslangic = sayfa * boyut;
  if (!Number.isSafeInteger(baslangic)) throw new AdaptorHatasi("ayristirma", "gecersiz_sayfalama"); // Python sınırsız int; JSON sayısı kesin yazılamaz

  const istekGovdesi = {
    [ISTEK_DRAW]: DRAW_DEGERI,
    [ISTEK_BASLANGIC]: baslangic,
    [ISTEK_UZUNLUK]: boyut,
    [ISTEK_PARAMETRELER]: {
      [PARAMETRE_TUR]: tur,
      [PARAMETRE_IFADE]: base64Utf8(ifade),
      [PARAMETRE_YER]: yer,
      [PARAMETRE_GENEL_ARAMA]: true,
    },
  };
  const yanit = await istemci.istek("POST", ARAMA_URL, { json: istekGovdesi, beklenen: "json", islem: "ara", yonlendirmeAzami: 0 });
  const json = yanit.json;
  if (!nesneMi(json)) throw new AdaptorHatasi("ayristirma", "govde_nesne_degil");
  const liste = json[LISTE_ANAHTARI];
  const toplam = json[TOPLAM_ANAHTARI];
  if (!Array.isArray(liste) || !tamSayiMi(toplam) || toplam < 0) {
    throw new AdaptorHatasi("ayristirma_kaymasi", `${LISTE_ANAHTARI}_ya_da_${TOPLAM_ANAHTARI}`);
  }

  const ogeler = ogeleriKur(liste, tur, uyarilar);
  const hamBasliklar: string[] = [];
  for (const oge of liste) {
    const ad = nesneMi(oge) ? oge[OGE_AD_ALANI] : undefined;
    if (typeof ad === "string") hamBasliklar.push(ad);
  }
  if (hamBasliklar.length > 0 && !hamBasliklar.some((baslik) => VURGU_ACILISI.test(ilkKodNoktalari(baslik, ALAN_AZAMI_KARAKTER)))) {
    ekle(uyarilar, "filtre_yok_sayildi"); // sonuç var ama hiçbir ham başlıkta vurgu yok: kaynak ifadeyi uygulamamış olabilir
  }
  return AramaSonucu.parse({ ogeler, toplam, uyarilar });
}

/**
 * Ham sayfa baytlarından metin: `KaynakIstemcisi` baytları `baytlariCoz` ile çözer (başlık/meta beyanı karara karışmaz), `metinGetir` onu `htmlMetne`'ye verir. Arşiv kuyruğu tüketicisi
 * (`arsiv/ham-metin.ts`) R2'deki ham baytlardan AYNI metni bu işlevle yeniden üretir (parite testi: `test/arsiv/ham-metin-parite.*`).
 * @throws AdaptorHatasi `ayristirma`/`kodlama` (bozuk kodlama), `html_cok_buyuk`.
 */
export function hamdanMetin(bayt: Uint8Array): string {
  return htmlMetne(baytlariCoz(bayt, null)[0]);
}

const KANUN_TURU = 1;
/**
 * Satır başında «Madde», en çok iki sözle («Ek Geçici Madde», «Tek madde»). Her kanunda vardır; hiç yoksa sayfa kanun değildir (200 kodlu engel ya da hata sayfası) ve arşive yazılmamalıdır.
 * Madde ayıklayıcıdan bilerek geniştir: numarası okunamayan başlık da kanunun kanıtıdır.
 */
const MADDE_SATIRI = /^[^\S\n]*(?:\p{L}+[^\S\n]+){0,2}madde(?!\p{L})/imu;
/** Kanun dışı türde (tebliğ gibi) maddesiz metin olabilir: yalnız bundan KISA ve maddesiz sayfa reddedilir. Bedeli: kısa, maddesiz gerçek bir tebliğ buradan okunamaz («erişilemedi» döner). */
const KISA_METIN_KARAKTER = 1000;

/**
 * Bir mevzuatın bütün metnini getirir (`GET /anasayfa/MevzuatFihristDetayIframe`). Tam olarak BİR istek atılır.
 *
 * `tur` 1–99 tamsayı; `no` ≤ 9 haneli rakam dizisi (`METIN_NO_KALIBI`; baştaki sıfırlar atılır, yalnız sıfır geçersiz); `tertip` 1–2 haneli rakam dizisi. Üçü de zorunludur: `tertip` ASLA
 * varsayılmaz, bir `ara` sonucundan (künye kimliği `mevzuat_gov:<tur>.<tertip>.<no>`) gelmelidir.
 *
 * Sayfa baytlardan çözülür (ölçüldü: bayt UTF-8, meta windows-1254 der: bayt kanıtı beyanı geçer; çözme `KaynakIstemcisi`'ndedir), `htmlMetne` ile metne çevrilir
 * (`mime="text/html"`). `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` yanıtın ÖZGÜN baytlarındandır. `Belge.kunye` `null`'dır.
 *
 * @throws AdaptorHatasi `ayristirma`/`gecersiz_tur`, `gecersiz_no`, `gecersiz_tertip` (istek atılmaz); `ayristirma`/`bos_metin` (sayfadan metin çıkmadı), `ayristirma_kaymasi`/`maddesiz_kanun` ya da `maddesiz_kisa_metin`,
 *   `html_cok_buyuk`, `kodlama`; `KaynakIstemcisi` hataları.
 * @throws TypeError zorunlu alan yok ya da bilinmeyen alan var.
 */
export async function metinGetir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const girdi = govdeCoz(govde, ["tur", "no", "tertip"], {});
  const tur = girdi.tur;
  turDenetle(tur);
  const no = noDenetle(girdi.no);
  const tertip = tertipDenetle(girdi.tertip);
  const sorgu = sorguMetni([[SORGU_TUR, String(tur)], [SORGU_NO, no], [SORGU_TERTIP, tertip]]);
  const yanit = await istemci.istek("GET", `${METIN_URL}?${sorgu}`, { beklenen: "html", islem: "metin", yonlendirmeAzami: 0 });
  const duz = htmlMetne(yanit.metin);
  if (pyKirp(duz) === "") throw new AdaptorHatasi("ayristirma", "bos_metin");
  if (!MADDE_SATIRI.test(duz) && (tur === KANUN_TURU || duz.length < KISA_METIN_KARAKTER)) throw new AdaptorHatasi("ayristirma_kaymasi", tur === KANUN_TURU ? "maddesiz_kanun" : "maddesiz_kisa_metin");
  return belgeKur(yanit.bayt, "text/html", duz);
}

// --- madde ayıklama (saf) ------------------------------------------------------------------------------

/**
 * Mevzuatın bütün metninden (`metin` işleminin çıktısı) tek maddeyi ayıklar; bulunamazsa `null`.
 *
 * Madde, `^\s*(MADDE|Madde)\s+<no>\s*[-–—]` başlığıyla başlar (satır başı; `5/A` gibi harfli numaralar dahil) ve bir sonraki madde başlığına (herhangi bir numara ya da
 * `Ek Madde`/`Geçici Madde` başlığı) kadar sürer; başlık satırı dahildir, sonuç kırpılır. `Ek Madde N` ve `Geçici Madde N` ayrı başlıklardır: düz `MADDE N` olarak eşleşmez,
 * yalnız bir önceki maddeyi bitirir. Numara karşılaştırması sayısaldır (`0344` = `344`), harf büyük/küçük harf duyarsızdır; birden çok eşleşmede ilki alınır.
 *
 * Saf ve kaynaksızdır (istek atmaz, eşzamanlıdır). Üç ayrı sonuç vardır ve karıştırılmaz:
 *
 * - madde YOK: tarama tamamlandı, bu numaralı madde bulunmadı → `null` (ayrıca geçersiz girdi: metin olmayan değer ya da biçimi bozuk/`MADDE_NO_AZAMI_KARAKTER`'den uzun
 *   `maddeNo` da `null` döner);
 * - ARANAMADI (sınır aşıldı): metin `MADDE_METIN_AZAMI_KARAKTER`'den uzunsa ya da hedef madde ilk `MADDE_AZAMI_BASLIK` başlıkta bulunamamış ve metinde daha fazla başlık varsa
 *   tarama yarım kalır: madde varlığı bilinmez, bu yüzden `null` DEĞİL hata fırlatılır;
 * - bulundu → metin (hedef bulunmuşsa onu bitiren sonraki başlık, sınırın ötesinde olsa da kullanılır).
 *
 * @throws AdaptorHatasi `ayristirma`/`madde_metni_cok_buyuk`, `ayristirma`/`madde_basligi_siniri`. İkisi de "madde yok" değildir (kapı bunları `yok` diye göstermemeli).
 */
export function maddeAyikla(metin: unknown, maddeNo: unknown): string | null {
  const sonuc = maddeAyiklaDetay(metin, maddeNo);
  switch (sonuc.tur) {
    case "bulundu":
      return sonuc.metin;
    case "bulunamadi":
    case "gecersiz":
      return null;
    case "sinir_asildi":
      throw new AdaptorHatasi("ayristirma", sonuc.sinir === "metin" ? "madde_metni_cok_buyuk" : "madde_basligi_siniri");
  }
}

/**
 * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi). Kanarya sabit sorgusu (`Türk Borçlar Kanunu`, tür 1) bir KANUNu döndürür:
 * numara, ad, tür, tertip ve Resmî Gazete tarih/sayısı vardır. Küme 23 Aralık 2026'da kaydedilmiş gerçek yanıtla doğrulandı (`gercek-yanit.test.ts`).
 */
export function kanaryaAlanlari(_govde: Readonly<Record<string, unknown>>): readonly string[] {
  return ["mevzuat_no", "ad", "tur", "tertip", "rg_tarihi", "rg_sayisi", "tr_uri"];
}

/** `kayit.py` `Adaptor` yapısı: `kimlik` ve `islemler` (`ara`, `metin`). `maddeAyikla` işlem değildir. Kaydı `adaptorler/index.ts` yapar. */
export const mevzuatGovAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: {
    ara,
    metin: metinGetir,
  },
  kanaryaAlanlari,
};
