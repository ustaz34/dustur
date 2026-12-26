// Bedesten (Adalet Bakanlığı) içtihat adaptörü (Python `adapters-tr/hukuk_tr/adaptorler/bedesten.py` portu).
//
// Uçlar (`sources/bedesten.yaml`, kova `bedesten`: 1 istek / 3,5 sn):
//
// - `ara`: `POST https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments` → `AramaSonucu` (`Kunye` listesi).
// - `getir`: `POST …/emsal-karar/getDocumentContent` → `Belge` (künyesiz: kapı önbellekten doldurur).
//
// Mevzuat işlemleri (`mevzuat_ara`, `madde_agaci`, `madde_getir`, `mevzuat_metni`, `gerekce_getir`, `mevzuat_turleri`) `bedesten-mevzuat.ts`'te yazılır ve burada `islemler`'e konur:
// tek adaptör (`kimlik = "bedesten"`), sekiz işlem (`mevzuat_turleri`: günlük değişiklik takibi, `arsiv/takip.ts`). İki modülün ortak yardımcıları `../bedesten-ortak.ts`'tedir.
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, User-Agent, host izin listesi ve yönlendirme `KaynakIstemcisi`'ndedir (devre kesici ve kova
// bekçi DO'sundadır). Bu dosya `kaydet` ÇAĞIRMAZ: kaydı denetleyici `adaptorler/index.ts`'e ekler. Kanarya ayrı bir işlem değildir: `cagir.ts` manifestin
// `kanarya.islem` işlemini `kanarya.govde` ile çağırır (Python `kanarya` yalnız `tarih_bas`/`tarih_bit` metinlerini çevirip `ara`'yı çağırıyordu).
//
// Çağrı biçimi: Python işlevleri anahtar sözcük parametresi alırdı (`ara(istemci, *, phrase=None, turler, ...)`). TS'te `govde` işçi gövdesidir ve anahtarları aynı
// parametre adlarıdır (`phrase`, `turler`, `tarih_bas`, `tarih_bit`, `birim_adi`, `esas_yil`, `esas_sira`, `karar_yil`, `karar_sira`, `sayfa`, `boyut`; `document_id`).
// Anahtar yoksa Python varsayılanı geçerlidir (`sayfa` = 1, `boyut` = 10; öteki `null`); bilinmeyen anahtar ya da eksik zorunlu anahtar Python'daki `TypeError`'ın
// karşılığı olan `TypeError`'dır (kapı şemayla bunları zaten eler; çağırıcı `ayristirma`/`ic_hata` yapar). Parametre kümesi `ARA_IMZASI`/`GETIR_IMZASI`'ndadır.
//
// Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md):
//
// - Tek taraflı tarih süzgeci kaynakta YOK SAYILIR: iki alan her zaman birlikte gönderilir. Eksik başlangıç `ALT_SINIR_TARIHI` (bir gün değil, SENTINEL: sabit +03:00
//   ofsetiyle `1899-12-31T21:00:00.000Z`), eksik bitiş bugündür. Gerçek günlerin sınırları `Europe/Istanbul` ile hesaplanır (`istanbulAniUtc`; sabit +03 yok; 2016 öncesi yaz/kış
//   saati dahil) ve UTC olarak `YYYY-AA-GGTSS:DD:SS.mmmZ` biçiminde yazılır: gün `D` için `[D-1 21:00Z, D 20:59:59.999Z]` (2016 sonrası).
// - `itemType` canlı yanıtta NESNEDİR (2026-12-20 kaydı): `{ name: "YARGITAYKARARI", description: "Yargıtay Kararı" }`; `name` tür kodudur (istekteki `itemTypeList` değerleri), `description`
//   gösterim metnidir ve okunmaz. Düz metin (`"YARGITAYKARARI"`) de kabul edilir. Başka her biçim (`name` metin değil/yok, dizi, sayı, null) tanınmayan biçimdir: öğe atlanır ve
//   `ayristirma_kaymasi_olasi` yazılır (sessiz değil). Sentetik fixture'lar `itemType`'ı DİZE yazdığı için ilk sürüm gerçek yanıtta her öğeyi atlıyordu (0 öğe, `toplam` dolu):
//   gerçek yapıyı taşıyan fixture `sentetik_arama_gercek_yapi.json`'dur (yapı gerçek, içerik sentetik).
// - Künye numaraları: canlı yanıt `esasNo`/`kararNo` metinleridir (ölçüm raporu); plan metnindeki `esasNoYil`+`esasNoSira` (ve karar karşılıkları) yedek olarak okunur. İkisi de
//   `YYYY/N` biçimine normalleştirilir (`/` ya da `-`, boşluklar tolere edilir); biçim tutmazsa değer kırpılarak geçer ve `esas_no_bicimi` uyarısı eklenir (öğe atılmaz).
// - Hata zarf içinde 200 koduyla gelir: `metadata.FMTE` doluysa ya da `metadata.FMTY` varsa ve `FMTY_BASARI` değilse `AdaptorHatasi("ayristirma", ...)`. `data` null ise de aynı.
// - `boyut` en çok 100'dür; fazlası kırpılır ve `boyut_kirpildi` uyarısı eklenir.
// - `getDocumentContent` 404 `cm-service` dönüyorsa `AdaptorHatasi("http_404", "belge_servisi")`.
//
// `documentId` sırayla taranmaz ve üretilmez (plan "Yasak"): `getir` yalnız bir aramadan gelen kimliği okur; burada yalnız kimliğin güvenli bir belirteç olduğu denetlenir.
//
// Günlük: adaptör hiçbir şey yazmaz (sorgu metni ve kişi adı dahil); istek günlüğünü `KaynakIstemcisi` tutar.
//
// Python'dan farklar (çalışma zamanının doğası gereğidir):
//
// - Python `date` TS'te `YYYY-AA-GG` DİZGESİDİR (`tarih_bas`, `tarih_bit`, `karar_tarihi`, `ALT_SINIR_TARIHI`); `datetime`/`Date` nesnesi `gecersiz_tarih`'tir (Python `datetime`
//   gibi). `ALT_SINIR_TARIHI` karşılaştırması dizgelerin sözlüksel sırasıyla yapılır (`YYYY-AA-GG` için doğrudur).
// - JSON'da `1.0` ile `1` ayırt edilemez (`tamSayiMi(2024.0)` doğrudur; Python'da `float` reddedilirdi). Bkz. `ortak.ts`.
// - Python `OverflowError` (UTC'ye çevrilemeyen uç tarih) TS'te `RangeError`'dır (`istanbulAniUtc`).
// - Yıl 0001–0999 `karar_tarihi`: Python `date` kabul eder, künye kurulur ve kapı serileştirilmiş yanıtı `isci_semasi` diye reddederdi (`tipler.ts` `Tarih` yıl 1000+ ister).
//   TS `Kunye.parse` aynı girdide `ZodError` (`ic_hata`) verirdi; sonuç Python'unkiyle aynı olsun diye adaptör bunu açıkça `ayristirma`/`isci_semasi` yapar (aramanın tamamı düşer).
// - `TUR_KURALLARI` bir `Map`'tir: kaynağın verdiği `itemType` (`constructor`, `__proto__` ...) düz nesne özelliği olarak aranmaz.

import { AdaptorHatasi } from "../hata";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { BELGE_KIMLIGI_KALIBI, FMTY_BASARI, KAYNAK, UYGULAMA_ADI, belgeIstegi, kimlikDenetle, turleriDenetle, veriyiAyikla } from "../bedesten-ortak";
import {
  AramaSonucu,
  Kunye,
  ekle,
  gunOku,
  metinYaDaNone,
  metniDenetle,
  nesneMi,
  numaralariDenetle,
  pozitifSayi,
  sayfalamaDenetle,
  tamEslesir,
  tamSayiMi,
  tarihCoz,
  temizMetin,
  type Belge,
} from "../ortak";
import { bugun, istanbulAniUtc } from "../saat-tr";
import { kararUri } from "../truri";
import { Tarih } from "../../tipler";
import { gerekceGetir, maddeAgaci, maddeGetir, mevzuatAra, mevzuatMetni, mevzuatTurleri } from "./bedesten-mevzuat";

export { FMTY_BASARI };

export const ARAMA_URL = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments";
export const BELGE_URL = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent";
export const RESMI_LINK_SABLONU = "https://mevzuat.adalet.gov.tr/ictihat/{document_id}";

/**
 * Başlangıç tarihi verilmediğinde gönderilen alt sınır (`YYYY-AA-GG`). Gerçek bir gün değil SENTINEL'dir: sabit +03:00 ofsetiyle `1899-12-31T21:00:00.000Z` olarak gönderilir
 * (İstanbul saat dilimi 1900 için LMT +01:56:56 verir; sentinel'e anlamsız bir saat yazılmaz). Kullanıcı aynı günü açıkça verirse gerçek tarihtir ve İstanbul takvimiyle hesaplanır.
 * DOĞRULANMADI: canlı kaynakta bu alt sınırın kabul edildiği henüz ölçülmedi (Python Task 3 canlı ölçümü).
 */
export const ALT_SINIR_TARIHI = "1900-01-01";
const SABIT_OFSET_SN = 3 * 3600;

/** İçtihat `pageSize` üst sınırı (ölçüldü: 100 çalışıyor). */
export const AZAMI_BOYUT = 100;

export const SIRALAMA_ALANI = "KARAR_TARIHI";
export const NUMARA_AZAMI_KARAKTER = 64;
// Python `\s*`: `temizMetin` sonrası metinde tek ASCII boşluktan başka boşluk karakteri kalmaz (boşluk dizileri teke iner), bu yüzden `\s` yerine boşluk yazılır
// (JS `\s` `\ufeff` ile eşleşir, Python `\s` eşleşmez). `$`: JS'te çok satırsız kipte yalnız metin sonunda eşleşir (`fullmatch`).
const NUMARA_KALIBI = /^([0-9]{4}) *[/-] *([0-9]+)$/;
const TUR_KALIBI = /[A-Za-z0-9_]{1,40}/;

type TurKurali = {
  /** `kararUri` türü. */
  readonly uriTuru: string;
  /** Sabit kurum adı; `null` ise mahkeme = `birimAdi` (daire yok). */
  readonly mahkeme: string | null;
  readonly ilkDereceKaynagi: "dogrudan_metin" | null;
};

/** Bedesten `itemType` → künye kuralı. */
export const TUR_KURALLARI: ReadonlyMap<string, TurKurali> = new Map<string, TurKurali>([
  ["YARGITAYKARARI", { uriTuru: "yargitay", mahkeme: "Yargıtay", ilkDereceKaynagi: null }],
  ["KYB", { uriTuru: "yargitay", mahkeme: "Yargıtay", ilkDereceKaynagi: null }],
  ["DANISTAYKARAR", { uriTuru: "danistay", mahkeme: "Danıştay", ilkDereceKaynagi: null }],
  ["YERELHUKUK", { uriTuru: "yerel", mahkeme: null, ilkDereceKaynagi: "dogrudan_metin" }],
  ["ISTINAFHUKUK", { uriTuru: "istinaf", mahkeme: null, ilkDereceKaynagi: null }],
]);

// --- parametreler (Python işlev imzası) --------------------------------------------------------------------------------

/** Varsayılanı olmayan (zorunlu) parametrenin işareti. */
export const ZORUNLU: unique symbol = Symbol("zorunlu");

/** Parametre adı → varsayılan değer (`ZORUNLU`: yok). Python işlev imzasının karşılığıdır; işçi gövde şemasıyla (`isci.schema.json`) aynı küme olmalıdır. */
export type Imza = Readonly<Record<string, unknown>>;

export const ARA_IMZASI: Imza = {
  phrase: null,
  turler: ZORUNLU,
  tarih_bas: null,
  tarih_bit: null,
  birim_adi: null,
  esas_yil: null,
  esas_sira: null,
  karar_yil: null,
  karar_sira: null,
  sayfa: 1,
  boyut: 10,
};

export const GETIR_IMZASI: Imza = { document_id: ZORUNLU };

/** Python'daki anahtar sözcük bağlamasının karşılığı: bilinmeyen ya da eksik zorunlu parametre `TypeError`; eksik olanlar varsayılanını alır (`undefined` eksik sayılır). */
function argumanlariAl(imza: Imza, govde: unknown): Record<string, unknown> {
  if (!nesneMi(govde)) throw new TypeError("işlem gövdesi nesne olmalı");
  for (const ad of Object.keys(govde)) {
    if (!Object.hasOwn(imza, ad)) throw new TypeError("beklenmeyen parametre");
  }
  const sonuc: Record<string, unknown> = {};
  for (const [ad, varsayilan] of Object.entries(imza)) {
    const deger = Object.hasOwn(govde, ad) ? govde[ad] : undefined;
    if (deger !== undefined) sonuc[ad] = deger;
    else if (varsayilan === ZORUNLU) throw new TypeError("zorunlu parametre eksik");
    else sonuc[ad] = varsayilan;
  }
  return sonuc;
}

// --- saat ve tarih sınırları -------------------------------------------------------------------------------------------

function gunParcalari(gun: string): [yil: number, ay: number, gun: number] {
  return [Number(gun.slice(0, 4)), Number(gun.slice(5, 7)), Number(gun.slice(8, 10))];
}

/**
 * İstanbul'da `gun` (`YYYY-AA-GG`) 00:00'ının UTC karşılığı (`...T21:00:00.000Z` ya da kış saatinde `...T22:00:00.000Z`).
 *
 * @throws {RangeError} UTC'ye çevrilemeyen uç tarihte (Python `OverflowError`; ör. `0001-01-01`).
 */
export function gunBasi(gun: string): string {
  const [yil, ay, g] = gunParcalari(gun);
  return istanbulAniUtc(yil, ay, g).toISOString();
}

/**
 * İstanbul'da `gun` (`YYYY-AA-GG`) 23:59:59.999'unun UTC karşılığı (`...T20:59:59.999Z` ya da kış saatinde `...T21:59:59.999Z`).
 *
 * @throws {RangeError} UTC'ye çevrilemeyen uç tarihte (Python `OverflowError`).
 */
export function gunSonu(gun: string): string {
  const [yil, ay, g] = gunParcalari(gun);
  return istanbulAniUtc(yil, ay, g, 23, 59, 59, 999).toISOString();
}

/** `ALT_SINIR_TARIHI` sentinel'inin UTC karşılığı: sabit +03:00 ofsetiyle (`1899-12-31T21:00:00.000Z`). */
export function altSinirUtc(): string {
  const [yil, ay, g] = gunParcalari(ALT_SINIR_TARIHI);
  return new Date(Date.UTC(yil, ay - 1, g) - SABIT_OFSET_SN * 1000).toISOString();
}

// --- girdi -------------------------------------------------------------------------------------------------------------

type AramaGirdisi = {
  phrase: unknown;
  turler: string[];
  baslangic: string | null;
  bitis: string;
  birimAdi: unknown;
  esasYil: unknown;
  esasSira: unknown;
  kararYil: unknown;
  kararSira: unknown;
  sayfa: number;
  boyut: number;
};

/**
 * Boş alanlar gönderilmez; tarih iki alanıyla birlikte yazılır (`baslangic = null`: `altSinirUtc()` sentinel'i).
 *
 * @throws {RangeError} UTC'ye çevrilemeyen uç tarihte.
 */
function aramaGovdesi(g: AramaGirdisi): Record<string, unknown> {
  const veri: Record<string, unknown> = { pageSize: g.boyut, pageNumber: g.sayfa, itemTypeList: g.turler };
  const aranan = metinYaDaNone(g.phrase);
  if (aranan !== null) veri.phrase = aranan;
  const birim = metinYaDaNone(g.birimAdi);
  if (birim !== null) veri.birimAdi = birim;
  veri.kararTarihiStart = g.baslangic === null ? altSinirUtc() : gunBasi(g.baslangic);
  veri.kararTarihiEnd = gunSonu(g.bitis);
  const numaralar: [string, unknown][] = [
    ["esasNoYil", g.esasYil],
    ["esasNoSira", g.esasSira],
    ["kararNoYil", g.kararYil],
    ["kararNoSira", g.kararSira],
  ];
  for (const [alan, deger] of numaralar) {
    if (deger !== null && deger !== undefined) veri[alan] = deger;
  }
  veri.sortFields = [SIRALAMA_ALANI];
  veri.sortDirection = "desc";
  return { data: veri, applicationName: UYGULAMA_ADI, paging: true };
}

// --- künye -------------------------------------------------------------------------------------------------------------

/**
 * Esas ya da karar numarası → `"YYYY/N"`; hiçbir biçimde yoksa `null`.
 *
 * Önce canlı biçim (`esasNo`/`kararNo` metni), yoksa/boşsa yedek (`...Yil` + `...Sira`, ikisi de pozitif tamsayı). Metin kırpılır; `/` ya da `-` ayırıcısı ve çevresindeki
 * boşluklar tolere edilir (`2024-1234`, `2024 / 1234`). Sonuç `[0-9]{4}/[0-9]+` değilse değer olduğu gibi (denetim karakterleri boşluk, boşluklar teke, en çok
 * `NUMARA_AZAMI_KARAKTER` kod noktası) geçer ve `esas_no_bicimi` uyarısı eklenir: öğe atılmaz, adres üretilmez.
 */
function numaraOku(metin: unknown, yil: unknown, sira: unknown, uyarilar: string[]): string | null {
  let ham = typeof metin === "string" ? temizMetin(metin) : "";
  if (ham === "") {
    const y = pozitifSayi(yil);
    const s = pozitifSayi(sira);
    if (y === null || s === null) return null;
    ham = `${y}/${s}`;
  }
  const eslesme = NUMARA_KALIBI.exec(ham);
  if (eslesme !== null) return `${eslesme[1]}/${eslesme[2]}`;
  ekle(uyarilar, "esas_no_bicimi");
  return temizMetin(ham, NUMARA_AZAMI_KARAKTER); // `ham` zaten temiz: yalnız kod noktası kırpması (Python `ham[:64]`)
}

/**
 * Kaynağın `itemType` değeri → tür adı; okunamıyorsa `null`. Canlı biçim `{ name, description }` NESNESİdir (`name` tür kodu; `description` gösterim metni, okunmaz); düz metin de kabul
 * edilir. Başka biçimde (`name` yok ya da metin değil, dizi, sayı, null ...) tahmin yürütülmez: çağıran öğeyi atlar ve `ayristirma_kaymasi_olasi` yazar.
 *
 * VARSAYIM (n=1): `name` değerinin istekteki `itemTypeList` koduyla (`TUR_KURALLARI` anahtarları) aynı olduğu YALNIZ `YARGITAYKARARI` için gerçek kayıtla doğrulandı (2026-12-20). `KYB`,
 * `DANISTAYKARAR`, `YERELHUKUK`, `ISTINAFHUKUK` için doğrulanmadı: ad farklı gelirse öğe atılmaz, `bilinmeyen_tur:<ad>` uyarısı yazılır ve `daire`/`tr_uri` null kalır (kanarya türü
 * `YARGITAYKARARI` olduğundan kanarya yalnız onu sınar). Her yeni türün ilk gerçek kaydında bu varsayım doğrulanmalıdır.
 */
function turOku(deger: unknown): string | null {
  if (typeof deger === "string") return deger;
  if (nesneMi(deger) && Object.hasOwn(deger, "name") && typeof deger.name === "string") return deger.name;
  return null;
}

/** Tek arama satırından `Kunye`; kurulamıyorsa `null` (öğe atlanır) ve `uyarilar`a gerekçe yazılır. */
function kunyeKur(oge: unknown, uyarilar: string[]): Kunye | null {
  if (!nesneMi(oge)) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return null;
  }
  const belgeId = oge.documentId;
  const tur = turOku(oge.itemType);
  if (!(typeof belgeId === "string" && tamEslesir(BELGE_KIMLIGI_KALIBI, belgeId) && tur !== null && tamEslesir(TUR_KALIBI, tur))) {
    ekle(uyarilar, "ayristirma_kaymasi_olasi"); // kimlik ya da tür güvenli bir belirteç değil (ya da `itemType` tanınmayan biçimde): kaynak biçimi kaymış olabilir
    return null;
  }
  const esasNo = numaraOku(oge.esasNo, oge.esasNoYil, oge.esasNoSira, uyarilar);
  if (esasNo === null) {
    ekle(uyarilar, "eksik_esas_no");
    return null;
  }
  const kararNo = numaraOku(oge.kararNo, oge.kararNoYil, oge.kararNoSira, uyarilar);
  let kararTarihi: string | null = null;
  try {
    kararTarihi = gunOku(oge.kararTarihi); // RangeError: Python `ValueError`/`OverflowError` (9999 yılı gibi uç değerlerde saat dilimi çevirisi)
  } catch (hata) {
    if (!(hata instanceof RangeError)) throw hata;
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
  }
  if (kararTarihi !== null && !Tarih.safeParse(kararTarihi).success) throw new AdaptorHatasi("ayristirma", "isci_semasi"); // yıl 0001–0999 (dosya başındaki not)

  const birim = metinYaDaNone(oge.birimAdi);
  const kural = TUR_KURALLARI.get(tur);
  let mahkeme: string;
  let daire: string | null;
  let uriTuru: string | null;
  let ilkDerece: "dogrudan_metin" | null;
  if (kural === undefined) {
    ekle(uyarilar, `bilinmeyen_tur:${tur}`);
    [mahkeme, daire, uriTuru, ilkDerece] = [birim ?? tur, null, null, null];
  } else if (kural.mahkeme !== null) {
    // yüksek yargı: kurum sabit, birim daire
    [mahkeme, daire, uriTuru, ilkDerece] = [kural.mahkeme, birim, kural.uriTuru, kural.ilkDereceKaynagi];
  } else {
    // ilk derece ve istinaf: birim mahkemenin kendisi
    [mahkeme, daire, uriTuru, ilkDerece] = [birim ?? tur, null, kural.uriTuru, kural.ilkDereceKaynagi];
  }

  let trUri: string | null = null;
  if (uriTuru !== null && birim !== null && kararNo !== null) {
    trUri = kararUri(uriTuru, birim, esasNo, kararNo); // birim: daire (yüksek yargı) ya da mahkeme (ilk derece/istinaf)
  }
  return Kunye.parse({
    tip: "karar",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${belgeId}`,
    tur,
    mahkeme,
    daire,
    esas_no: esasNo,
    karar_no: kararNo,
    karar_tarihi: kararTarihi,
    resmi_link: RESMI_LINK_SABLONU.replace("{document_id}", () => belgeId),
    tr_uri: trUri,
    ilk_derece_kaynagi: ilkDerece,
  });
}

// --- işlemler ----------------------------------------------------------------------------------------------------------

/**
 * İçtihat arar (`searchDocuments`).
 *
 * Girdi: `phrase` ve `birim_adi` metin ya da `null` olmalı; boşluktan ibaret metin `null` gibi yok sayılır (gönderilmez). `esas_yil`, `esas_sira`, `karar_yil`, `karar_sira`
 * `null` ya da ≥ 1 tamsayıdır (bool/kesirli/metin geçersiz).
 *
 * Tarih: tek taraflı süzgeç kaynakta yok sayıldığından hiçbir zaman tek alan gönderilmez; eksik başlangıç `ALT_SINIR_TARIHI` sentinel'i (sabit +03:00), eksik bitiş bugündür
 * (İstanbul). `tarih_bas`/`tarih_bit` `YYYY-AA-GG` metnidir. `boyut > AZAMI_BOYUT` kırpılır ve `boyut_kirpildi` uyarısı eklenir. `toplam` kaynağın toplamıdır (atlanan öğeler onu
 * değiştirmez).
 *
 * Uyarılar: `boyut_kirpildi`; `bilinmeyen_tur:<itemType>` (öğe kalır, `daire = null`); `eksik_esas_no` (iki numara biçiminde de esas numarası yok: öğe atlanır); `esas_no_bicimi`
 * (esas ya da karar numarası `YYYY/N` değil: öğe kalır, değer kırpılarak geçer); `ayristirma_kaymasi_olasi` (okunamayan tarih ya da kimliği/türü bozuk öğe; `itemType` ne metin ne de `{name}` nesnesi).
 *
 * @throws {AdaptorHatasi} `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_tur`, `gecersiz_phrase`, `gecersiz_birim_adi`, `gecersiz_esas_karar_no`, `gecersiz_tarih`,
 *   `gecersiz_tarih_araligi`, `gecersiz_sayfalama`; FMTE/FMTY hatası; `data` yok), `ayristirma_kaymasi` (`emsalKararList`/`total` beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
 * @throws {TypeError} bilinmeyen ya da eksik zorunlu parametre (bkz. dosya başı).
 */
export async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const p = argumanlariAl(ARA_IMZASI, govde);
  const turler = turleriDenetle(p.turler);
  metniDenetle(p.phrase, "gecersiz_phrase");
  metniDenetle(p.birim_adi, "gecersiz_birim_adi");
  numaralariDenetle({ esas_yil: p.esas_yil, esas_sira: p.esas_sira, karar_yil: p.karar_yil, karar_sira: p.karar_sira });
  const baslangic = tarihCoz(p.tarih_bas);
  const bitis = tarihCoz(p.tarih_bit) ?? bugun();
  if ((baslangic ?? ALT_SINIR_TARIHI) > bitis) throw new AdaptorHatasi("ayristirma", "gecersiz_tarih_araligi");
  sayfalamaDenetle(p.sayfa, p.boyut);
  const uyarilar: string[] = [];
  let boyut = p.boyut as number;
  if (boyut > AZAMI_BOYUT) {
    boyut = AZAMI_BOYUT;
    ekle(uyarilar, "boyut_kirpildi");
  }

  let istekGovdesi: Record<string, unknown>;
  try {
    istekGovdesi = aramaGovdesi({
      phrase: p.phrase,
      turler,
      baslangic,
      bitis,
      birimAdi: p.birim_adi,
      esasYil: p.esas_yil,
      esasSira: p.esas_sira,
      kararYil: p.karar_yil,
      kararSira: p.karar_sira,
      sayfa: p.sayfa as number,
      boyut,
    });
  } catch (hata) {
    if (hata instanceof RangeError) throw new AdaptorHatasi("ayristirma", "gecersiz_tarih"); // 0001 yılı gibi UTC'ye çevrilemeyen uç tarihler
    throw hata;
  }
  const yanit = await istemci.istek("POST", ARAMA_URL, { json: istekGovdesi, beklenen: "json", islem: "ara" });
  const veri = veriyiAyikla(yanit.json);

  let liste = veri.emsalKararList;
  const toplam = veri.total;
  if ((liste === undefined || liste === null) && toplam === 0) liste = []; // sıfır sonuçta liste hiç gelmeyebilir
  if (!Array.isArray(liste) || !tamSayiMi(toplam) || toplam < 0) throw new AdaptorHatasi("ayristirma_kaymasi", "emsalKararList_ya_da_total");

  const ogeler: Kunye[] = [];
  for (const oge of liste) {
    const kunye = kunyeKur(oge, uyarilar);
    if (kunye !== null) ogeler.push(kunye);
  }
  return AramaSonucu.parse({ ogeler, toplam, uyarilar });
}

/**
 * Bir kararın metnini getirir (`getDocumentContent`). `document_id` bir aramadan gelmelidir; üretilmez ve taranmaz.
 *
 * `data.content` base64'tür; `mimeType` HTML ise `htmlMetne`, PDF ise `pdfMetne` uygulanır. Ham bayt `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` olarak taşınır. `Belge.kunye` `null`'dır:
 * künyeyi kapı önbellekten doldurur.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `http_404`/`belge_servisi` (metin servisi 404 `cm-service` döndü); `ayristirma` (FMTE/FMTY, `icerik_yok`,
 *   `base64_bozuk`, `desteklenmeyen_mime`, `bos_metin`, `html_cok_buyuk`); `pdf_donusturulemedi`; `KaynakIstemcisi` hataları.
 * @throws {TypeError} bilinmeyen ya da eksik zorunlu parametre.
 */
export async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const p = argumanlariAl(GETIR_IMZASI, govde);
  const belgeId = kimlikDenetle(p.document_id);
  return belgeIstegi(istemci, BELGE_URL, { data: { documentId: belgeId }, applicationName: UYGULAMA_ADI }, "getir");
}

/**
 * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi; `govde` = manifestin `kanarya.govde`), kanarya türlerinin künye kuralından (`TUR_KURALLARI`)
 * türer: `daire` yalnız birimin daire olduğu yüksek yargı türlerinde (ilk derece/istinafta birim mahkemenin kendisidir: `mahkeme` doludur, `daire` null kalır); `tr_uri` adres türü olan
 * türlerde (adres birim + karar numarasından kurulur: `birimAdi` ya da `kararNo` kaybı adresi uyarısız düşürür). Tür listesi boşsa/tanınmayan tür varsa kural bilinmez: adres ve daire BEKLENMEZ.
 */
export function kanaryaAlanlari(govde: Readonly<Record<string, unknown>>): readonly string[] {
  const turler: unknown[] = Array.isArray(govde["turler"]) ? govde["turler"] : [];
  const kurallar = turler.map((tur) => (typeof tur === "string" ? TUR_KURALLARI.get(tur) : undefined));
  const bilinen = kurallar.length > 0 && kurallar.every((kural) => kural !== undefined);
  const daireli = bilinen && kurallar.every((kural) => kural!.mahkeme !== null);
  const adresli = bilinen && kurallar.every((kural) => kural!.uriTuru !== null);
  return ["mahkeme", ...(daireli ? ["daire"] : []), "esas_no", "karar_no", "karar_tarihi", ...(adresli ? ["tr_uri"] : [])];
}

export const bedestenAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: {
    ara,
    getir,
    mevzuat_ara: mevzuatAra,
    madde_agaci: maddeAgaci,
    madde_getir: maddeGetir,
    mevzuat_metni: mevzuatMetni,
    gerekce_getir: gerekceGetir,
    mevzuat_turleri: mevzuatTurleri,
  },
  tarihAlanlari: { ara: ["tarih_bas", "tarih_bit"] },
  kanaryaAlanlari,
};
