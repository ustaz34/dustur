// Kaynak başına beklenen künye alanları (`src/kanarya-alanlari.ts`) ve kanarya manifestlerinin tutarlılığı — düz Node.
//
// Kanarya alan kaybı denetimi (`kanarya-sonucu.ts` şart 4) hangi alanların dolu olması gerektiğini ADAPTÖRDEN alır: her adaptör `kanaryaAlanlari(govde)` bildirir (`Adaptor` tipi),
// `kanaryaBeklenenAlanlar` kaynak kimliğinden onu bulur. Bu dosya toplayıcıyı ve manifest tutarlılığını sınar; her adaptörün bildirdiği kümenin KENDİ kayıtlı çıktısından
// türetilenle eşitliği adaptör test dosyalarındadır (`turetilenAlanlar`: aym, bedesten, kvkk, liste-belge, mevzuat-gov, resmi-gazete).

import { describe, expect, test } from "vitest";

import { kanaryaBeklenenAlanlar } from "../src/kanarya-alanlari";
import { manifestler } from "../src/manifestler";
import { KUNYE_ADAYLARI, KUNYE_SEMALARI, type KunyeTipi } from "./yardimci/kunye-alanlari";

type Kanarya = { islem: string; govde: Record<string, unknown>; beklenen_en_az: number };
type Manifest = { durum: string; kanarya: Kanarya };
const kaynaklar = manifestler.kaynaklar as unknown as Record<string, Manifest>;
const TUM_ADAYLAR = new Set<string>(Object.values(KUNYE_ADAYLARI).flat());
const AKTIFLER = Object.entries(kaynaklar).filter(([, m]) => m.durum === "aktif");
const ADAPTORLU = ["ab_baskanligi", "arabuluculuk", "aym", "bedesten", "bilirkisilik", "cellar", "cigm", "clout", "csgb", "cte_istatistik", "disisleri_arsiv", "giresunvalilik", "hcch", "untc", "higm", "hsk", "kvkk", "mersinvalilik", "mevzuat_gov", "rekabet", "reklam", "resmi_gazete", "rtuk", "sanliurfavalilik", "spk", "tbb", "tbmm", "uyusmazlik", "yuksekogretim", "tihek", "kgk", "bedk", "bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye", "btk", "sayistay", "tufe"];

describe("aday alanlar", () => {
  test.each(Object.keys(KUNYE_ADAYLARI) as KunyeTipi[])("%s künyesinin aday alanları şemada vardır (şema alanı yeniden adlandırılırsa test kırılır)", (tip) => {
    const sema = Object.keys(KUNYE_SEMALARI[tip].shape);
    for (const alan of KUNYE_ADAYLARI[tip]) expect(sema, `${tip}.${alan}`).toContain(alan);
  });
});

describe("kanaryaBeklenenAlanlar: toplayıcı", () => {
  test.each(ADAPTORLU)("%s: kanarya gövdesiyle dolu, tekrarsız ve yalnız aday alanlardan oluşan bir küme döner", (kaynak) => {
    const alanlar = kanaryaBeklenenAlanlar(kaynak, kaynaklar[kaynak]!.kanarya.govde);
    expect(alanlar.length, kaynak).toBeGreaterThan(0);
    expect(new Set(alanlar).size).toBe(alanlar.length);
    for (const a of alanlar) expect(TUM_ADAYLAR.has(a), `${kaynak}: ${a}`).toBe(true);
  });

  test.each([["yargitay"], ["kapali_kaynak"], [""], ["constructor"], ["__proto__"], ["toString"], ["hasOwnProperty"]])("bilinmeyen/prototip adı (%j) → boş küme (denetim yok), hata yok", (ad) => {
    expect(kanaryaBeklenenAlanlar(ad, {})).toEqual([]);
  });

  test.each<[string, unknown]>([["null", null], ["undefined", undefined], ["metin", "x"], ["dizi", []], ["sayı", 7]])("kanarya gövdesi nesne değilse (%s) hata fırlatmaz, dizi döner", (_ad, govde) => {
    for (const kaynak of ADAPTORLU) expect(Array.isArray(kanaryaBeklenenAlanlar(kaynak, govde)), kaynak).toBe(true);
  });

  test("aym: karar numarası yalnız norm denetiminde beklenir (bireysel başvuru sonucunda yok)", () => {
    expect(kanaryaBeklenenAlanlar("aym", { tip: "BireyselBasvuru" })).toEqual(["mahkeme", "daire", "esas_no", "karar_tarihi", "tr_uri"]);
    expect(kanaryaBeklenenAlanlar("aym", { tip: "NormDenetimi" })).toEqual(["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"]);
  });

  test("bedesten: alanlar kanarya türlerinin künye kuralından türer (daire yalnız yüksek yargıda; tr_uri adres türü olan türlerde)", () => {
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["YARGITAYKARARI"] })).toEqual(["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"]);
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["YERELHUKUK"] })).toEqual(["mahkeme", "esas_no", "karar_no", "karar_tarihi", "tr_uri"]); // birim = mahkemenin kendisi
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["YARGITAYKARARI", "YERELHUKUK"] })).toEqual(["mahkeme", "esas_no", "karar_no", "karar_tarihi", "tr_uri"]); // kesişim
  });

  test("bedesten: tanınmayan ya da eksik tür listesinde adres/daire BEKLENMEZ (kural bilinmiyor); ortak alanlar yine beklenir", () => {
    const ortak = ["mahkeme", "esas_no", "karar_no", "karar_tarihi"];
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["YENITUR"] })).toEqual(ortak);
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["YARGITAYKARARI", "YENITUR"] })).toEqual(ortak);
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: [] })).toEqual(ortak);
    expect(kanaryaBeklenenAlanlar("bedesten", {})).toEqual(ortak);
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: "YARGITAYKARARI" })).toEqual(ortak);
    expect(kanaryaBeklenenAlanlar("bedesten", { turler: ["constructor", "__proto__"] })).toEqual(ortak);
  });
});

describe("kanarya manifestleri", () => {
  test.each(AKTIFLER.map(([kaynak]) => kaynak))("aktif kaynak %s için beklenen künye alanı kümesi bildirilmiştir (alan denetimi sessizce kapalı kalamaz)", (kaynak) => {
    expect(kanaryaBeklenenAlanlar(kaynak, kaynaklar[kaynak]!.kanarya.govde).length).toBeGreaterThan(0);
  });

  test("en az bir aktif kaynak vardır (bu test dosyası boş geçemez)", () => {
    expect(AKTIFLER.length).toBeGreaterThanOrEqual(3);
  });

  // İnceleme B-M6: `beklenen_en_az` kanaryanın döndürebileceği öğe sayısını aşarsa kanarya kalıcı `bozuk` olurdu.
  test.each(Object.entries(kaynaklar))("%s: kanarya.govde.boyut varsa ≥ beklenen_en_az (kalıcı bozuk kanarya olmasın)", (_kaynak, m) => {
    const boyut = m.kanarya.govde["boyut"];
    if (typeof boyut === "number") expect(boyut).toBeGreaterThanOrEqual(m.kanarya.beklenen_en_az);
  });

  // R-M1: alan kaybı kuralı boş > n/2'dir; tek kayıtlık örnekte (`boyut: 1`) meşru ama boş tek alan kaynağı `bozuk` gösterirdi. Alan denetimi olan AKTİF kaynakta sayısal `boyut` en az 3 olmalı
  // (kayıtların yarısından fazlasında boşsa kayıp: n=3'te 2). mevzuat_gov/resmi_gazete `olculecek`: etkinleştirildiklerinde bu test boyutu gerçek kayıtla seçtirir (izin belgesi: etkinleştirme adımları).
  test.each(AKTIFLER.map(([kaynak]) => kaynak))("aktif kaynak %s: kanarya örneklemi tek kayıt değildir (sayısal boyut varsa ≥ 3)", (kaynak) => {
    const govde = kaynaklar[kaynak]!.kanarya.govde;
    const boyut = govde["boyut"];
    if (typeof boyut === "number" && kanaryaBeklenenAlanlar(kaynak, govde).length > 0) expect(boyut).toBeGreaterThanOrEqual(3);
  });

  test("beklenen_en_az ≥ 1 (şema da der; 0 eşik her yanıtı geçirirdi)", () => {
    for (const [kaynak, m] of Object.entries(kaynaklar)) expect(m.kanarya.beklenen_en_az, kaynak).toBeGreaterThanOrEqual(1);
  });
});
