// Şema ve paket tarayıcı (uyum katmanı spec §5.4 `sema_tara`, §6): DDL ya da tablo/sütun listesinden kişisel veri sütunlarını ve yurt dışına veri
// gönderen hizmet paketlerini işaretler. Saf TypeScript, ağ yok, kayıt (log) yok: şema metni ve sütun adları hiçbir yere yazılmaz.
//
// Eşleşme kaynaklı bir yükümlülük DEĞİL, bir **işaret**tir (`guven: yuksek | orta`). İşaretler profile şöyle yansır (`profil_katkisi`):
//   sütun işareti (ya da ≥ 2 ayrı satıcı) → kisisel_veri: true         özel nitelikli sütun işareti → ozel_nitelikli_veri: true
//   `cocuk` sınıfı     → cocuk_kullanici: "bilinmiyor"               ≥ 2 ayrı yurt dışı satıcı → yurt_disi_aktarim: true
// TEK satıcının paket işareti kesin bir bulgu değildir (R2 M-4, N-M4): bir paket adı self-host/yerel kullanımı dışlamaz. Bu yüzden yalnız tek satıcının paket(ler)inden gelen kisisel_veri ve tek yurt dışı
// satıcıdan gelen yurt_disi_aktarim katkıları `"bilinmiyor"` olur (profilde bu alana bağlı kurallar KOŞULLU döner, kesin yükümlülük değil); sütun işareti ya da en az iki AYRI satıcının paketi kesindir.
// Satıcısı belli olmayan yardımcı paket (`@ai-sdk/react`, `@ai-sdk/provider-utils`, …) işaret verir ama satıcı sayılmaz (S2-M6): tek başına ya da tek satıcıyla birlikte yine `"bilinmiyor"`dur.
//
// Sözlükler `kurallar/siniflandirma/{sutunlar,paketler}.yaml` dosyalarındadır; derleyici (`scripts/kurallar.mjs`) onları `kurallar.json` içine
// `siniflandirma` alanı olarak gömer. Bu modül sözlüğü parametre olarak alır (`Siniflandirma`); gömülü olanı okumak çağıranın işidir
// (`katalogSiniflandirmasi`).
//
// DDL ayrıştırıcı bilinçli olarak basittir (spec §9): yalnız `CREATE TABLE [IF NOT EXISTS] <ad> ( … )` ve `ALTER TABLE <ad> ADD [COLUMN] …`.
// Tek geçişli, akışlı bir sözcük çözücüdür;
// geri izlemeli düzenli ifade, özyineleme ve tüm girdiyi dizilere dökme yoktur, bu yüzden süre girdiyle doğrusaldır. Yorumlar (`--`, `/* */`,
// `# ` ) atılır; tırnaklı tanımlayıcılar (`"…"`, `` `…` ``, `[…]`) çözülür; dize değişmezleri (`'…'`, `$$…$$`) tek sözcük sayılır. Başka her ifade
// (`ALTER TABLE`ın `RENAME`, `MODIFY`, `ADD CONSTRAINT` gibi öbür eylemleri dâhil) atlanır ve bir kez `ayristirma_kismi` uyarısı eklenir.
// Sütun tavanı dolunca ayrıştırma durur (kalan girdi hiç okunmaz).

import { z } from "zod";

import { trKucuk } from "../turkce";
import type { ProjeProfili } from "./tipler";

// --- sınırlar ----------------------------------------------------------------------------------------------------

/** DDL metni için üst sınır (UTF-8 bayt). Aşan kısım kırpılır ve `girdi_kirpildi` uyarısı verilir. */
export const SEMA_AZAMI_BAYT = 2 * 1024 * 1024;
/** Taranan toplam sütun sayısı (bütün tablolar birlikte). Aşan sütunlar işlenmez, `girdi_kirpildi` uyarısı verilir. */
export const SEMA_AZAMI_SUTUN = 5000;
/** Taranan paket adı sayısı (spec'te yok; sütun tavanıyla aynı mantık). Aşan adlar işlenmez, `girdi_kirpildi` uyarısı verilir. */
export const SEMA_AZAMI_PAKET = 5000;

/** Eşleştirme için bir sütun adının ilk kaç kod birimi alınır (en uzun gerçek ad 128: SQL Server, Oracle). Düzenli ifade maliyetini sınırlar. */
const ESLESTIRME_AZAMI_AD = 128;
/** `yer` alanında gösterilen tablo/sütun adı uzunluğu. */
const GOSTERIM_AZAMI_AD = 128;
/** Paket adı bundan uzunsa (npm sınırı 214) hiçbir kayda uymaz; işlenmez. */
const PAKET_AZAMI_UZUNLUK = 300;

// --- sözlük tipleri ----------------------------------------------------------------------------------------------

export const SUTUN_SINIFLARI = [
  "kimlik",
  "iletisim",
  "konum",
  "finans",
  "saglik",
  "biyometrik",
  "ceza",
  "cocuk",
  "cevrimici_kimlik",
  "dogum_tarihi",
] as const;
export const SUTUN_GUVENLERI = ["yuksek", "orta"] as const;
export const PAKET_HIZMETLERI = [
  "analitik",
  "hata_izleme",
  "harita",
  "eposta",
  "sms",
  "odeme",
  "reklam",
  "depolama",
  "yapay_zeka",
] as const;

/** `contract/schemas/siniflandirma.schema.json` `PaketKurali.ad` deseninin aynısı (testle denetlenir): tam ad ya da `@kapsam/*`. */
export const PAKET_AD_DESENI = "^(@[a-z0-9][a-z0-9._-]*/[*]|(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*)$";

export const SutunKurali = z.strictObject({
  /** JS düzenli ifadesi (`u` bayrağı, `i` bayrağı yok); sütun adının KATLANMIŞ hâline (bkz. `sutunAdiKatla`) uygulanır. */
  desen: z.string().min(1).max(256),
  sinif: z.enum(SUTUN_SINIFLARI),
  ozel_nitelikli: z.boolean(),
  guven: z.enum(SUTUN_GUVENLERI),
});
export type SutunKurali = z.infer<typeof SutunKurali>;

export const PaketKurali = z.strictObject({
  /** Tam paket adı (küçük harf) ya da `@kapsam/*`. */
  ad: z.string().max(214).regex(new RegExp(PAKET_AD_DESENI, "u")),
  hizmet: z.enum(PAKET_HIZMETLERI),
  yurt_disi: z.boolean(),
  /** `true`: `yurt_disi` değeri doğrulanmadı (sağlayıcının sunucu konumu ve alt işleyenleri incelenmedi). Yalnız `true` yazılabilir; alan yoksa değer doğrulanmış sayılır. */
  dogrulanmadi: z.literal(true).optional(),
});
export type PaketKurali = z.infer<typeof PaketKurali>;

/**
 * Derleme anında `kurallar.json` içine gömülen sözlükler. Bu şema çalışma zamanında OKUR (üst düzeyde ek anahtarları atar, `Katalog` gibi);
 * derleme anında YAML'ı sıkı denetleyen kapı `contract/schemas/siniflandirma.schema.json`'dır.
 */
export const Siniflandirma = z.object({
  sutunlar: z.array(SutunKurali),
  paketler: z.array(PaketKurali),
});
export type Siniflandirma = z.infer<typeof Siniflandirma>;

/** `kurallar.json` (ya da `Katalog` nesnesi) içindeki `siniflandirma` alanını doğrulayıp döndürür; yoksa ya da bozuksa ZodError fırlatır. */
export function katalogSiniflandirmasi(katalog: unknown): Siniflandirma {
  return z.object({ siniflandirma: Siniflandirma }).parse(katalog).siniflandirma;
}

// --- girdi ve çıktı tipleri --------------------------------------------------------------------------------------

export type SemaTablo = { tablo: string; sutunlar: Array<{ ad: string; tur?: string }> };

export type SemaGirdisi = {
  /** DDL metni (ya da bir JSON dizisi metni) ya da tablo/sütun listesi. */
  sema?: string | SemaTablo[];
  /** npm, PyPI ya da SDK adları; `name@1.2.3`, `name==1.2`, `name[ekstra]`, `name/alt-yol` biçimleri ad kısmına indirilir. */
  paketler?: string[];
};

export type SemaIsareti = {
  /** `"tablo.sutun"` ya da `"paket:ad"`. */
  yer: string;
  /** Sütunlarda `SUTUN_SINIFLARI`, paketlerde `PAKET_HIZMETLERI` değeri. */
  sinif: string;
  ozel_nitelikli: boolean;
  guven: "yuksek" | "orta";
  /** Yalnız paket işaretlerinde. */
  yurt_disi?: boolean;
  /** Yalnız paket işaretlerinde ve yalnız sözlükte işaretliyse: `yurt_disi` değeri doğrulanmamıştır (`false` "aktarım yok" DEMEK DEĞİLDİR). */
  dogrulanmadi?: true;
};

/** Neyin taranabildiği: işaret yokluğu ile "hiçbir şey taranmadı" arasındaki ayrımı verir (spec §2 karşı hedefi: yokluk "uygundur" demek değildir). */
export type SemaTarananlar = {
  /** Gövdesi okunan `CREATE TABLE` ile yalnız `ALTER TABLE … ADD COLUMN`da adı geçen tabloların sayısı (ya da listedeki geçerli tablo sayısı). */
  tablo: number;
  /** Eşleştirilebilen sütun adı sayısı (tavan sonrası kesilenler ve katlanınca boş kalan adlar hariç; ikincisi `ayristirma_kismi` verir). */
  sutun: number;
  /** Eşleştirmeye giren TEKİL paket adı sayısı (sürüm/ekstra atıldıktan sonra; tavan sonrası kesilenler hariç). */
  paket: number;
};

export type SemaTaramasi = {
  isaretler: SemaIsareti[];
  profil_katkisi: Partial<ProjeProfili>;
  taranan: SemaTarananlar;
  /**
   * Her uyarı en çok bir kez, şu sırayla; girdi metni ya da sütun adı içermez:
   * `girdi_kirpildi`, `ayristirma_kismi` (ayrıştırılamayan ifade, kapanmayan yapı, iç içe tür, eşleştirme için kesilen uzun ad ya da ASCII karşılığı olmayan boş katlanan ad),
   * `sutun_bulunamadi` (`sema` verildi, hiç sütun okunamadı), `paket_bulunamadi` (`paketler` verildi, hiç paket adı çıkmadı),
   * `yurt_disi_dogrulanmadi:<paket>` (`yurt_disi: false` ama sözlükte doğrulanmadı işaretli paket; her paket için bir kez).
   * İşaret YOKLUĞU bir bulgu değildir: sözlük sınırlıdır, `taranan` neyin okunduğunu söyler.
   */
  uyarilar: string[];
};

// --- ad katlama --------------------------------------------------------------------------------------------------

// camelCase sınırı: küçük harf/rakamdan sonra BÜYÜK harf (`telefonNo`), ve BÜYÜK harf dizisinin son harfi küçük harfle başlayan sözcüğe
// bağlanırken (`TCKimlik` → `TC_Kimlik`). Sıfır genişlikli eşleşmeler; tek geçiş.
const KUCUKTEN_BUYUGE = /(?<=[\p{Ll}\p{Nd}])(?=\p{Lu})/gu;
const BUYUKTEN_SOZCUGE = /(?<=\p{Lu})(?=\p{Lu}\p{Ll})/gu;

/**
 * Sütun adının eşleştirme biçimi: camelCase sınırlarına `_`, `trKucuk`, ASCII katlama (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u; diğer aksanlar da
 * düşer), harf/rakam dışı her dizi tek `_`, uçlardaki `_` atılır. `İletişim_Telefonu` → `iletisim_telefonu`; `TCKimlikNo` → `tc_kimlik_no`.
 * Sözlük desenleri bu biçime göre yazılır.
 */
export function sutunAdiKatla(ad: string): string {
  const kisa = ad.length > ESLESTIRME_AZAMI_AD ? ad.slice(0, ESLESTIRME_AZAMI_AD) : ad;
  // NFKC: tam genişlikli (`ＴＣＫＮ`), üst simgeli ve bitişik harfli yazımlar ASCII karşılıklarına iner; Türkçe harfler (ç ğ ı ö ş ü İ) değişmez.
  const bolunmus = kisa.normalize("NFKC").replace(KUCUKTEN_BUYUGE, "_").replace(BUYUKTEN_SOZCUGE, "_");
  const katlanmis = trKucuk(bolunmus).replace(/ı/g, "i").normalize("NFD").replace(/\p{M}+/gu, "");
  const temiz = katlanmis.replace(/[^a-z0-9]+/g, "_");
  // Ardışık ayraçlar tek `_`'a indi; uçta en çok bir tane kalabilir.
  const bas = temiz.charCodeAt(0) === 95 ? 1 : 0;
  const son = temiz.length > bas && temiz.charCodeAt(temiz.length - 1) === 95 ? temiz.length - 1 : temiz.length;
  return temiz.slice(bas, son);
}

// --- eşleştirme sürümleri ---------------------------------------------------------------------------------------

const HARF_RAKAM_SINIRI = /(?<=[a-z])(?=[0-9])|(?<=[0-9])(?=[a-z])/g;
const RAKAM_SOZCUGU = /(^|_)[0-9]+(?=_|$)/g;

/**
 * Rakamsız sürüm: harf/rakam sınırlarına `_` konur, yalnız rakamdan oluşan sözcükler atılır. `phone2` → `phone`, `address_line1` → `address_line`,
 * `2fa_kodu` → `fa_kodu`. Rakamı anlamlı adlar (`ipv4`, `icd10`, `cvv2`) ilk sürümle eşleşir.
 */
function rakamsizSurum(v1: string): string {
  if (!/[0-9]/.test(v1)) return v1;
  const temiz = v1.replace(HARF_RAKAM_SINIRI, "_").replace(RAKAM_SOZCUGU, "");
  return temiz.charCodeAt(0) === 95 ? temiz.slice(1) : temiz;
}

/** Çoğul eki atılmış sözcük (`emails`, `addresses`, `adresler`, `epostalar`, `adresleri`); çoğul olmayanı olduğu gibi döner. Köke en az 4 harf (`s` için 3) kalmalıdır. */
function tekilSozcuk(t: string): string {
  const n = t.length;
  if ((t.endsWith("leri") || t.endsWith("lari")) && n - 4 >= 4) return t.slice(0, -4);
  if ((t.endsWith("ler") || t.endsWith("lar")) && n - 3 >= 4) return t.slice(0, -3);
  if ((t.endsWith("sses") || t.endsWith("xes") || t.endsWith("zes") || t.endsWith("ches") || t.endsWith("shes")) && n - 2 >= 3) return t.slice(0, -2);
  if (t.endsWith("s") && !/(ss|us|is|os)$/.test(t) && n - 1 >= 3) return t.slice(0, -1);
  return t;
}

function tekilSurum(v: string): string {
  const parcalar = v.split("_");
  let degisti = false;
  for (let i = 0; i < parcalar.length; i++) {
    const t = tekilSozcuk(parcalar[i]!);
    if (t !== parcalar[i]) {
      parcalar[i] = t;
      degisti = true;
    }
  }
  return degisti ? parcalar.join("_") : v;
}

/**
 * Bir sütun adının eşleştirildiği sürümler (yinelenenler atılır): katlanmış ad, rakamsız sürümü ve onun tekil sürümü. Sözlük desenleri bu sürümlerin herhangi
 * birine uyarsa sütun eşleşir. `phones2` → [`phones2`, `phones`, `phone`]. Boş ad boş dizi döner.
 */
export function sutunAdiSurumleri(ad: string): string[] {
  const v1 = sutunAdiKatla(ad);
  if (v1 === "") return [];
  const v2 = rakamsizSurum(v1);
  const v3 = tekilSurum(v2);
  const surumler = [v1];
  if (v2 !== "" && v2 !== v1) surumler.push(v2);
  if (v3 !== "" && v3 !== v2 && v3 !== v1) surumler.push(v3);
  return surumler;
}

/**
 * SAYAÇ ekleri: ad bir kişi değil bir sayıdır (`email_count`, `hasta_sayisi`). Adın SON sözcüğüyse, ÖZEL NİTELİKLİ bir eşleşmeyi de `guven: orta` olduğunda düşürür (`patient_count`); `yuksek` özel
 * eşleşmeyi asla (`diagnosis_count`, `sabika_sayisi`: kişi başına mahkûmiyet/tanı sayısı da özel veridir).
 */
const SAYAC_EKLERI: ReadonlySet<string> = new Set(["count", "sayisi", "adedi", "ratio"]);

const sozcukKumesi = (metin: string): ReadonlySet<string> => new Set(metin.trim().split(/\s+/));

/**
 * NESNE sözcükleri: kişisel sözcükten SONRA geliyorsa ad kişisel veriyi değil, onun nitelediği nesneyi anlatır. Türkçede de İngilizcede de tamlamanın asıl sözcüğü sondadır: `email_subject` bir konudur,
 * e-posta değil. YALNIZ özel olmayan eşleşmeyi düşürür (`cocuk` sınıfı hariç). Çoğulları ve sondaki rakamları ayrıca yazmayın (`tekilSozcuk`).
 *
 * Buraya yazılmayanlar bilerek yazılmamıştır, çünkü kişiye ait bir ad da onlarla biter: durum (`verified`, `status`, `onayi`, `consent`), saklanma biçimi (`hash`, `encrypted`, `masked`), parça (`line`, `code`,
 * `unit`, `city`), değerin durduğu alan (`field`, `alani`), liste ve geçmiş (`list`, `log`, `history`), serbest metin (`note`, `text`, `tarifi`), belge ve görsel (`document`, `photo`, `url`).
 */
const NESNE_SOZCUKLERI = sozcukKumesi(`
  count sayisi adedi ratio orani yuzdesi percentage average ortalamasi limit limiti siniri quota kotasi min max minimum maximum threshold esigi timeout duration length uzunlugu size boyutu attempt version surumu versiyonu currency birimi
  policy politikasi rule kurali requirement restriction sarti kosulu group grubu grup neutral rating config configuration setting ayar ayari option secenegi yapilandirmasi mode modu algorithm algoritmasi
  flag bayragi enabled disabled required optional zorunlu opsiyonel notification bildirim bildirimi reminder hatirlatma alert uyari uyarisi digest schedule frequency sikligi interval strength domain
  theme tema temasi style stili layout duzeni dashboard filter filtre filtresi sort meter label etiket etiketi title baslik basligi heading placeholder tooltip icon ikon ikonu simgesi color colour renk rengi width genisligi height yuksekligi format formati bicimi pattern regex
  order index idx sira sirasi visible visibility hidden gorunur gorunurlugu goster gizle column kolonu sutunu button butonu banner widget screen ekrani page sayfasi form formu menu tab sekmesi
  subject konu konusu body govde govdesi content icerik icerigi message mesaj mesaji template sablon sablonu campaign kampanya kampanyasi queue kuyrugu job batch event webhook
  provider saglayici saglayicisi server sunucu sunucusu host port service servis servisi api gateway integration entegrasyonu module modulu plugin driver handler validator feature ozelligi strategy
  brand marka markasi model modeli price fiyat fiyati cost maliyeti fee ucret ucreti stock stogu discount indirimi package paketi tariff tarifesi error hata hatasi
`);

/** TÜR ve DIŞ ANAHTAR sözcükleri: ad bir türü ya da başka bir satırı gösterir (`address_type`, `email_id`). `SECIM_SOZCUKLERI`nden biri hemen önündeyse değerin kendisidir. */
const TUR_VE_ANAHTAR_SOZCUKLERI = sozcukKumesi(`type tip tipi tur turu kind category kategori kategorisi id ids uuid guid fk ref reference referansi`);

/** Değeri bir seçim listesinden gelen kişisel bilgiler ve adresin bölümleri: bunların dış anahtarı ya da türü, kişinin değeridir (`cinsiyet_id`, `uyruk_id`, `adres_ilce_id`, `gender_type`). */
const SECIM_SOZCUKLERI = sozcukKumesi(`
  cinsiyet cinsiyeti gender sex uyruk uyrugu nationality citizenship vatandaslik hal hali durum durumu status meslek meslegi occupation yer yeri place birthplace
  pasaport passport ehliyet license licence permit izni
  il ili ilce ilcesi sehir sehri city town district county province state country ulke ulkesi region bolge mahalle semt sokak cadde street neighborhood neighbourhood
`);

/** ARALIK sözcükleri: yaşın, doğum tarihinin ve gelirin aralığı kişinin beyanıdır (`yas_araligi`, `salary_range`); öbür sınıflarda NESNE sözcüğü gibidir (`ip_range`). */
const ARALIK_SOZCUKLERI: ReadonlySet<string> = new Set(["range", "araligi"]);
const ARALIGI_BEYAN_OLANLAR: ReadonlySet<SutunKurali["sinif"]> = new Set(["dogum_tarihi", "finans"]);

/** `email_id`, `eposta_id`: adresin kendisi de başka bir satırın anahtarı da olabilir. Eşleşme düşmez, güveni `orta` olur. */
const EPOSTA_SOZCUKLERI: ReadonlySet<string> = new Set(["email", "mail", "eposta", "posta"]);

/**
 * Kişisel sözcük önünde bittiğinde onu niteleyen yapan sözcüklerin başlangıcı, yoksa -1. `nesne`: son nesne, tür ya da dış anahtar sözcüğü; `aralik`: son aralık sözcüğü; `epostaKimligi`: e-posta sözcüğünün
 * ardındaki son `id`; `sayac`: adın son sözcüğü olan sayaç eki.
 */
type DislayanEk = { nesne: number; aralik: number; epostaKimligi: number; sayac: number };

/**
 * Adın, kişisel eşleşmeyi düşürebilecek sözcükleri; yoksa (ya da ad tek sözcükse) null. Yalnız rakamdan oluşan sözcükler ve sözcük sonundaki rakamlar sayılmaz (`email_count_2`, `address_type2`); aksi hâlde
 * sondaki bir rakam dışlamayı aşardı.
 */
function dislayanEk(v: string): DislayanEk | null {
  let nesne = -1;
  let aralik = -1;
  let epostaKimligi = -1;
  let sayac = -1;
  let onceki = "";
  for (let bas = 0; bas < v.length; ) {
    const alt = v.indexOf("_", bas);
    const son = alt < 0 ? v.length : alt;
    let u = son;
    while (u > bas && v.charCodeAt(u - 1) >= 48 && v.charCodeAt(u - 1) <= 57) u--;
    if (u > bas) {
      const ham = v.slice(bas, u);
      const sozcuk = tekilSozcuk(ham);
      if (ham === "id" && EPOSTA_SOZCUKLERI.has(onceki)) epostaKimligi = bas;
      else if (ARALIK_SOZCUKLERI.has(sozcuk)) aralik = bas;
      else if (NESNE_SOZCUKLERI.has(sozcuk) || NESNE_SOZCUKLERI.has(ham) || (TUR_VE_ANAHTAR_SOZCUKLERI.has(sozcuk) && !SECIM_SOZCUKLERI.has(onceki))) nesne = bas;
      sayac = SAYAC_EKLERI.has(ham) ? bas : -1;
      onceki = sozcuk;
    }
    bas = son + 1;
  }
  return Math.max(nesne, aralik, epostaKimligi, sayac) <= 0 ? null : { nesne, aralik, epostaKimligi, sayac };
}

/**
 * Paket adı karşılaştırma biçimi: `_` dizileri `-` sayılır (`google_cloud_storage` = `google-cloud-storage`; PyPI normalleştirmesinin npm ile çelişmeyen kısmı).
 * `.` KORUNUR: `mailgun.js` ile `mailgun-js` ayrı npm paketleridir. Girdi küçük harfli olmalıdır. Derleyicideki (`scripts/kurallar.mjs`) kopyasıyla aynı kuraldır;
 * yinelenen kayıtları orada yakalar.
 */
export function paketAdiKatla(ad: string): string {
  return ad.replace(/_+/g, "-");
}

/**
 * Aynı satıcıya ait, adı benzemeyen paket aileleri (`paketler.yaml`daki adların ve `@ai-sdk/<sağlayıcı>`nın ilk sözcüğü → satıcı). Sözlüğe böyle bir paket eklenirse buraya da yazılır. Ölçüt: veriyi alan
 * hizmet aynı şirketin ürünüdür (Twilio SendGrid, Twilio Segment; Braintree bir PayPal hizmetidir). Yalnız aynı şirketler grubunda olan ayrı hizmetler (Mailgun ile Mailjet gibi) birleştirilmez.
 */
const SATICI_TAKMA_ADLARI: ReadonlyMap<string, string> = new Map([
  ["amazon", "aws"], // @ai-sdk/amazon-bedrock
  ["boto3", "aws"],
  ["botocore", "aws"],
  ["analytics", "twilio"], // analytics-node, analytics-python: Segment'in eski paketleri
  ["segment", "twilio"],
  ["sendgrid", "twilio"],
  ["braintree", "paypal"],
  ["gateway", "vercel"], // @ai-sdk/gateway: Vercel AI Gateway
  ["mistralai", "mistral"], // @mistralai/mistralai, mistralai; @ai-sdk/mistral
  ["togetherai", "together"], // @ai-sdk/togetherai; together-ai
  ["dd", "datadog"],
  ["ddtrace", "datadog"],
  ["applicationinsights", "microsoft"],
  ["azure", "microsoft"],
  ["clarity", "microsoft"],
  ["firebase", "google"],
  ["ga", "google"], // react-ga
  ["ga4", "google"],
  ["googlemaps", "google"],
  ["gtm", "google"], // react-gtm-module
  ["next", "google"], // @next/third-parties: Google Tag Manager / Analytics / Maps gömmesi
  ["universal", "google"], // universal-analytics
  ["vis", "google"], // @vis.gl/react-google-maps
  ["fbsdk", "meta"], // react-native-fbsdk-next
  ["facebook", "meta"],
  ["getbrevo", "brevo"],
  ["sib", "brevo"], // sib-api-v3-sdk
  ["mailchimp3", "mailchimp"],
  ["nexmo", "vonage"],
  ["paypalrestsdk", "paypal"],
  ["squareup", "square"],
]);

/**
 * `@ai-sdk/*` TEK kapsamda birçok satıcının paketini taşır (Vercel AI SDK): veriyi kimin aldığı alt addan okunur. Aynı kapsamda hiçbir satıcıya bağlanmayan arayüz ve altyapı paketleri (`react`, `vue`,
 * `provider`, `provider-utils`, `mcp`, …) ve satıcısı adından anlaşılmayanlar (`openai-compatible`: herhangi bir uç nokta, yerel model de olabilir) vardır. Bu yüzden İZİN listesidir: burada olmayan
 * ad satıcı sayılmaz (S2-M6). Yanılma payı güvenli yöndedir: listeye henüz girmemiş yeni bir sağlayıcı "kesin" yerine "bilinmiyor" verir, işareti kaybolmaz.
 */
const AI_SDK_KAPSAMI = "@ai-sdk/";
const AI_SDK_SAGLAYICILARI: ReadonlySet<string> = new Set([
  "alibaba",
  "amazon-bedrock",
  "anthropic",
  "assemblyai",
  "azure",
  "baseten",
  "black-forest-labs",
  "bytedance",
  "cerebras",
  "cohere",
  "deepgram",
  "deepinfra",
  "deepseek",
  "elevenlabs",
  "fal",
  "fireworks",
  "gateway",
  "gladia",
  "google",
  "google-vertex",
  "groq",
  "huggingface",
  "hume",
  "klingai",
  "lmnt",
  "luma",
  "mistral",
  "moonshotai",
  "openai",
  "perplexity",
  "prodia",
  "replicate",
  "revai",
  "togetherai",
  "vercel",
  "xai",
]);

/**
 * Paket adının SATICI anahtarı (N-M4): kapsam `@` ve sarmalayıcı/çerçeve öneki (`@langchain/openai` → openai, `@ai-sdk/…`, `react-native-`, `react-`, `node-`) atılır, ilk sözcük alınır (`@sentry/node`,
 * `sentry-sdk` → sentry; `@aws-sdk/*`, `aws-sdk`, `boto3` → aws). `null`: satıcısı belli olmayan yardımcı paket (`AI_SDK_SAGLAYICILARI`). Yalnız "kesin mi" sayımında kullanılır; fazla birleştirme
 * güvenli yöndedir (kesin yerine "bilinmiyor").
 */
function saticiAnahtari(anahtar: string): string | null {
  const ad = anahtar.toLowerCase();
  if (ad.startsWith(AI_SDK_KAPSAMI) && !AI_SDK_SAGLAYICILARI.has(ad.slice(AI_SDK_KAPSAMI.length))) return null;
  const ilk = ad.replace(/^@/, "").replace(/^(langchain|ai-sdk)[-/]/, "").replace(/^(react-native|react|node)[-/]/, "").split(/[-_./]/, 1)[0]!;
  return SATICI_TAKMA_ADLARI.get(ilk) ?? ilk;
}

// --- sözlük derleme ----------------------------------------------------------------------------------------------

/** `tarayan`: aynı desenin `g` bayraklı kopyası; bir addaki bütün eşleşmeleri gezer. */
type DerlenmisSutun = { desen: RegExp; tarayan: RegExp; sinif: SutunKurali["sinif"]; ozel: boolean; guven: SutunKurali["guven"] };
/** (sınıf, özel, güven) üçlüsü aynı olan desenlerin birleşimi: sonuç yalnız bu üçlüye bağlıdır, hangi desenin eşleştiği çıktıya girmez. */
type DesenGrubu = { aday: DerlenmisSutun; desen: RegExp };
type Derlenmis = {
  sutunlar: DerlenmisSutun[];
  /**
   * HIZ YOLU (yalnız çalışma süresi; sonucu değiştirmez): `hicbiri` bütün desenlerin birleşimidir, eşleşmeyen ad hiçbir desenle eşleşemez (kişisel olmayan adlar çoğunluktadır).
   * `gruplar` aynı (sınıf, özel, güven) üçlüsündeki desenleri birleştirir; adda dışlayan bir sözcük yoksa (eşleşme konumu önemsizse) 100'den çok deseni tek tek
   * yürütmek yerine birkaç grup denenir. Birleşim kurulamazsa (geri başvuru, yinelenen grup adı) ikisi de `null` olur ve tek tek yürütülür.
   */
  hicbiri: RegExp | null;
  gruplar: DesenGrubu[] | null;
  tamPaketler: Map<string, PaketKurali>;
  kapsamPaketleri: Map<string, PaketKurali>;
};

const derlemeOnbellegi = new WeakMap<Siniflandirma, Derlenmis>();

/** Desenleri `(?:d1)|(?:d2)|…` olarak birleştirir; birleşimin anlamını değiştirebilecek yapı (geri başvuru `\1`/`\k<ad>`, yinelenen grup adı) varsa ya da derlenemezse null. */
function birlestir(desenler: string[]): RegExp | null {
  if (desenler.some((d) => /\\(?:[1-9]|k)/.test(d))) return null; // numaralı/adlı geri başvuru birleşimde başka gruba işaret ederdi
  try {
    return new RegExp(desenler.map((d) => `(?:${d})`).join("|"), "u");
  } catch {
    return null;
  }
}

function hizYolu(sutunlar: DerlenmisSutun[], desenler: string[]): { hicbiri: RegExp | null; gruplar: DesenGrubu[] | null } {
  if (sutunlar.length === 0) return { hicbiri: null, gruplar: null };
  const hicbiri = birlestir(desenler);
  if (hicbiri === null) return { hicbiri: null, gruplar: null };
  const kovalar = new Map<string, { aday: DerlenmisSutun; desenler: string[] }>();
  sutunlar.forEach((aday, i) => {
    const anahtar = `${aday.sinif}|${aday.ozel}|${aday.guven}`;
    const kova = kovalar.get(anahtar);
    if (kova === undefined) kovalar.set(anahtar, { aday, desenler: [desenler[i]!] });
    else kova.desenler.push(desenler[i]!);
  });
  const gruplar: DesenGrubu[] = [];
  for (const kova of kovalar.values()) {
    const desen = birlestir(kova.desenler);
    if (desen === null) return { hicbiri: null, gruplar: null };
    gruplar.push({ aday: kova.aday, desen });
  }
  return { hicbiri, gruplar };
}

/** `aday`, aynı sınıftaki `mevcut` eşleşmeden daha iyi mi: özel nitelikli olan, sonra `yuksek` olan. */
function dahaIyi(aday: DerlenmisSutun, mevcut: DerlenmisSutun | undefined): boolean {
  return mevcut === undefined || (aday.ozel && !mevcut.ozel) || (aday.ozel === mevcut.ozel && aday.guven === "yuksek" && mevcut.guven === "orta");
}

function derle(s: Siniflandirma): Derlenmis {
  const onceki = derlemeOnbellegi.get(s);
  if (onceki !== undefined) return onceki;

  const sutunlar = s.sutunlar.map((k, sira) => {
    let desen: RegExp;
    try {
      desen = new RegExp(k.desen, "u");
    } catch {
      throw new Error(`sınıflandırma sözlüğü: sutunlar[${sira}].desen derlenemedi`);
    }
    return { desen, tarayan: new RegExp(k.desen, "gu"), sinif: k.sinif, ozel: k.ozel_nitelikli, guven: k.guven };
  });
  const { hicbiri, gruplar } = hizYolu(sutunlar, s.sutunlar.map((k) => k.desen));
  const tamPaketler = new Map<string, PaketKurali>();
  const kapsamPaketleri = new Map<string, PaketKurali>();
  for (const k of s.paketler) {
    if (k.ad.endsWith("/*")) kapsamPaketleri.set(paketAdiKatla(k.ad.slice(0, -2)), k);
    else tamPaketler.set(paketAdiKatla(k.ad), k);
  }
  const derlenmis: Derlenmis = { sutunlar, hicbiri, gruplar, tamPaketler, kapsamPaketleri };
  derlemeOnbellegi.set(s, derlenmis);
  return derlenmis;
}

/** Desenin addaki, dışlanmayan (bkz. `sutunSiniflari`) en güvenli eşleşmesinin güveni; yoksa null. Ad kırpılmış olduğundan (`ESLESTIRME_AZAMI_AD`) yineleme sayısı sınırlıdır. */
function eslesmeGuveni(aday: DerlenmisSutun, ad: string, ek: DislayanEk | null): DerlenmisSutun["guven"] | null {
  if (ek === null) return aday.desen.test(ad) ? aday.guven : null;
  const nesne = ARALIGI_BEYAN_OLANLAR.has(aday.sinif) ? ek.nesne : Math.max(ek.nesne, ek.aralik);
  const sinir = aday.sinif === "cocuk" ? ek.sayac : !aday.ozel ? nesne : aday.guven === "orta" ? ek.sayac : -1;
  let guven: DerlenmisSutun["guven"] | null = null;
  aday.tarayan.lastIndex = 0;
  for (let e = aday.tarayan.exec(ad); e !== null; e = aday.tarayan.exec(ad)) {
    const bitis = e.index + e[0].length;
    if (bitis > sinir) {
      if (aday.ozel || bitis > ek.epostaKimligi) return aday.guven;
      guven = "orta";
    }
    aday.tarayan.lastIndex = e.index + 1; // eşleşmeler ayraç `_`i paylaşır
  }
  return guven;
}

/**
 * Bir sütun adının sınıfları: her sınıf için en iyi eşleşme (özel nitelikli olan, sonra `yuksek` olan, sonra sözlükte önce gelen).
 * Bir sütun birden çok sınıfa girebilir (`cocuk_saglik_raporu` → saglik + cocuk); aynı sınıf bir kez döner.
 *
 * Desenler adın bütün sürümlerine (`sutunAdiSurumleri`) uygulanır. Eşleşme bir NESNE sözcüğünden ÖNCE bitiyorsa (`email_subject`: desen yalnız `email_`'i tüketir) kişisel sözcük yalnız
 * niteleyendir ve eşleşme şu durumlarda atılır:
 *   - özel OLMAYAN eşleşme: her nesne, tür ve dış anahtar sözcüğünde (`email_count`, `phone_label`, `address_type`, `address_id`), sözcük sonda da ortada da olsa (`email_template_name`). Aralık sözcüğü yaşı,
 *     doğum tarihini ve geliri düşürmez (`yas_araligi`); `email_id` düşmez, güveni `orta` olur;
 *   - `cocuk` eşleşmesi: yalnız sayaç ekinde (`cocuk_sayisi`). Sınıf değerin türünü değil kişinin çocuk olduğunu söyler; satırın anahtarı ve türü de bunu söyler (`ogrenci_id`, `veli_id`, `ogrenci_tipi`);
 *   - ÖZEL NİTELİKLİ eşleşme: yalnız ad SAYAÇ ekiyle bitiyorsa ve `guven: orta` ise (`patient_count`). Öbür sözcükler özel eşleşmeyi ASLA düşürmez (`ethnic_group`, `hasta_id`, `patient_type`).
 * `list`/`listesi` hiçbir eşleşmeyi düşürmez. Desen o sözcüğü kendisi tüketiyorsa (`blood_group`, `device_id`) ya da ondan sonra yeniden eşleşiyorsa (`email_template_recipient_email`) eşleşme geçerlidir.
 * Sessizce özel nitelikli veriyi kaçırmak, kişisel olmayan bir adı işaretlemekten pahalıdır (ikincisi `guven` ile etiketlidir); bu yüzden özel nitelikli eşleşmeler yalnız bu dar durumda düşer.
 *
 * Boş katlanan ad (Kiril, CJK, Arapça: hiçbir ASCII harf/rakam kalmaz) eşleşemez; `null` döner (çağıran bunu okunmuş saymaz ve uyarır).
 *
 * `onbellek` YALNIZ bu `semaTara` çağrısına aittir: sözlük nesnesi çağrılar arasında paylaşıldığından, çağrı ötesi bir ad önbelleği kullanıcı adlarını
 * isolate ömrü boyunca tutardı (sınırsız bellek büyümesi).
 */
function sutunSiniflari(ad: string, d: Derlenmis, onbellek: Map<string, DerlenmisSutun[]>): DerlenmisSutun[] | null {
  const surumler = sutunAdiSurumleri(ad);
  if (surumler.length === 0) return null;
  const anahtar = surumler[0]!;
  const onceki = onbellek.get(anahtar);
  if (onceki !== undefined) return onceki;

  const enIyi = new Map<string, DerlenmisSutun>();
  for (const surum of surumler) {
    if (d.hicbiri !== null && !d.hicbiri.test(surum)) continue; // hiçbir desen eşleşemez: tek tek denemeye gerek yok
    const ek = dislayanEk(surum);
    if (ek === null && d.gruplar !== null) {
      // eşleşme konumu önemsiz (dışlanacak ek yok): bir grubun eşleşmesi yetmeli, hangi desenin eşleştiği çıktıyı etkilemez
      for (const grup of d.gruplar) if (grup.desen.test(surum) && dahaIyi(grup.aday, enIyi.get(grup.aday.sinif))) enIyi.set(grup.aday.sinif, grup.aday);
      continue;
    }
    for (const aday of d.sutunlar) {
      const guven = eslesmeGuveni(aday, surum, ek);
      if (guven === null) continue;
      const eslesen = guven === aday.guven ? aday : { ...aday, guven };
      if (dahaIyi(eslesen, enIyi.get(aday.sinif))) enIyi.set(aday.sinif, eslesen);
    }
  }
  const sonuc = [...enIyi.values()];
  onbellek.set(anahtar, sonuc);
  return sonuc;
}

// --- DDL ayrıştırıcı ---------------------------------------------------------------------------------------------

type AyrilanTablo = { tablo: string; sutunlar: string[] };
type Ayristirma = { tablolar: AyrilanTablo[]; kismi: boolean; kirpildi: boolean };
/** DDL'den okunan tablo: `konumlar[k]`, `sutunlar[k]` adının metindeki başlangıcıdır. */
type DdlTablosu = AyrilanTablo & { konumlar: number[] };

/**
 * DDL'nin sütunu okunmayan bir parçası (`[konum, bitis)`):
 * `ifade` (`CREATE TABLE … AS SELECT`, `INSERT`…), `eylem` (`ALTER TABLE`ın `RENAME`, `MODIFY`… eylemi), `oge` (adı okunamayan gövde öğesi), `ic` (bileşik türün iç alanı),
 * `acik` (kapanmayan dize, ad ya da yorum: girdinin kalanını yutmuştur). Çoğu zararsızdır (`CREATE INDEX`); hangisinin söyleneceğine çağıran karar verir.
 */
export type OkunmayanDdl = { tur: "ifade" | "eylem" | "oge" | "ic" | "acik"; konum: number; bitis: number };

const SON = 0;
const KELIME = 1;
const TIRNAKLI = 2;
const METIN = 3;
const SEMBOL = 4;

/** Tablo gövdesinde sütun olmayan öğelerin ilk sözcüğü (`PRIMARY KEY (…)`, `CONSTRAINT …`, `KEY ix (…)` …). */
const KISIT_ANAHTARLARI: ReadonlySet<string> = new Set([
  "CONSTRAINT",
  "PRIMARY",
  "FOREIGN",
  "UNIQUE",
  "CHECK",
  "INDEX",
  "KEY",
  "FULLTEXT",
  "SPATIAL",
  "EXCLUDE",
  "LIKE",
  "PERIOD",
]);

/**
 * `ALTER TABLE … ADD` ardından, `KISIT_ANAHTARLARI`na ek olarak sütun başlatmayan sözcükler: `ALTER COLUMN id ADD GENERATED …`, `… ADD MASKED …`, `ADD SYSTEM VERSIONING`,
 * `ADD SUPPLEMENTAL LOG …`, `ADD ROW ACCESS POLICY …`. `ADD COLUMN` yazılmışsa bakılmaz: sıradaki sözcük sütun adıdır. Yalın `ADD hidden boolean` okunmaz ama `ayristirma_kismi` verir.
 */
const ALTER_KISIT_ANAHTARLARI: ReadonlySet<string> = new Set([
  ...KISIT_ANAHTARLARI,
  "PARTITION",
  "DEFAULT",
  "GENERATED",
  "MASKED",
  "PERSISTED",
  "ROWGUIDCOL",
  "SPARSE",
  "HIDDEN",
  "SYSTEM",
  "SUPPLEMENTAL",
  "ROW",
]);

/**
 * `ALTER TABLE` içinde virgülden sonra gelip yeni bir eylem başlatan sözcükler. SQL Server'da `ADD a int, b int` listesinde `ADD` yinelenmez; bu yüzden `ADD`den sonraki
 * virgülün ardından gelen ad sütun sayılır, bu sözcükler hariç. Tırnaksız ve bu adları taşıyan bir SQL Server sütunu okunmaz ama `ayristirma_kismi` verir.
 */
const ALTER_EYLEMLERI: ReadonlySet<string> = new Set([
  "ALGORITHM",
  "ALTER",
  "ATTACH",
  "CHANGE",
  "CHARACTER",
  "CLUSTER",
  "COLLATE",
  "COLUMN",
  "CONVERT",
  "DETACH",
  "DISABLE",
  "DISCARD",
  "DROP",
  "ENABLE",
  "ENGINE",
  "FORCE",
  "IMPORT",
  "INHERIT",
  "LOCK",
  "MODIFY",
  "NO",
  "NOT",
  "OF",
  "ORDER",
  "OWNER",
  "RENAME",
  "REPLICA",
  "RESET",
  "SET",
  "VALIDATE",
  "WITH",
  "WITHOUT",
]);

/** Sütun tanımının içinde geçmeyen, virgülsüz de yeni eylem başlatan sözcükler (Oracle: `ADD (…) MODIFY (…)`; SQL Server: `WITH CHECK ADD …`). */
const VIRGULSUZ_EYLEMLER: ReadonlySet<string> = new Set(["ADD", "DROP", "MODIFY", "RENAME"]);

/**
 * Sütun tanımının içinde geçmeyen, noktalı virgülsüz betikte sıradaki ifadeyi başlatan sözcükler (`GO`: SQL Server betiğinin ayracı). `CREATE TABLE` gövdesinden sonra da
 * bakılır: `… AS SELECT` sütun ekleyebildiği için uyarı verir; MySQL'in `ENGINE=MERGE` seçeneği de gereksiz yere uyarı verir.
 */
const IFADE_BASLARI: ReadonlySet<string> = new Set(["GO", "CREATE", "ALTER", "SELECT", "INSERT", "EXEC", "EXECUTE", "DECLARE", "PRINT", "GRANT", "TRUNCATE", "MERGE"]);

/** Yukarıdaki kümelerin en uzun (`SUPPLEMENTAL`) ve en kısa (`NO`) sözcüğünün boyu; bu aralığın dışındaki sözcük kümelerde aranmaz. */
const ANAHTAR_AZAMI_UZUNLUK = 12;
const ANAHTAR_ASGARI_UZUNLUK = 2;

/** `#` ile başlayan geçici nesne adından hemen önce gelebilen sözcükler (T-SQL). */
const GECICI_AD_ONCESI: ReadonlySet<string> = new Set(["TABLE", "EXISTS", "INTO", "FROM", "JOIN", "UPDATE"]);

/** ECMAScript `\s` kümesi. */
function bosluk(c: number): boolean {
  return (
    c === 32 ||
    (c >= 9 && c <= 13) ||
    c === 0xa0 ||
    c === 0xfeff ||
    c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000
  );
}

/** Tırnaksız tanımlayıcı/sözcük karakteri: harf, rakam, `_ $ # @` ve ASCII dışı her harf (Türkçe harfli tanımlayıcılar geçerlidir). */
function kelimeKarakteri(c: number): boolean {
  return (
    (c >= 97 && c <= 122) ||
    (c >= 65 && c <= 90) ||
    (c >= 48 && c <= 57) ||
    c === 95 ||
    c === 36 ||
    c === 35 ||
    c === 64 ||
    (c >= 128 && !bosluk(c))
  );
}

function rakam(c: number): boolean {
  return c >= 48 && c <= 57;
}

function ddlAyristir(m: string, okunmayan: OkunmayanDdl[] | null = null): Omit<Ayristirma, "tablolar"> & { tablolar: DdlTablosu[] } {
  const n = m.length;
  let i = 0;
  let yer = 0; // geçerli sözcüğün başı
  let oncekiBitis = 0; // önceki sözcüğün sonu
  // geçerli sözcük
  let tur = SON;
  let bas = 0; // KELIME: m.slice(bas, son)
  let son = 0;
  let ad = ""; // TIRNAKLI: çözülmüş ad
  let simge = 0; // SEMBOL: karakter kodu

  let kismi = false;
  let kirpildi = false;
  let durdu = false;
  let sutunSayisi = 0;
  const tablolar: DdlTablosu[] = [];
  // Tablolar ada göre (küçük harfle): `ALTER TABLE` sütunu var olan tabloya eklenir. Aynı adlı iki `CREATE TABLE` varsa (ayrı şemalar) sonuncusu tutulur.
  const adaGore = new Map<string, DdlTablosu>();
  const sutunAdlari = new Map<DdlTablosu, Set<string>>(); // tablonun sütunları (küçük harfle); yalnız `ADD COLUMN IF NOT EXISTS` bakar
  const yalnizAlterdan = new Set<string>(); // yalnız `ALTER TABLE`da görülen adlar: sonradan gelen `CREATE TABLE` aynı kaydı kullanır

  // `]` araması: son bulunan konumu sakla; böylece kapanmayan `[` yığınları doğrusal kalır.
  let sonrakiKose = -2; // -2: bilinmiyor, -1: ileride yok

  const bildir = (tur: OkunmayanDdl["tur"], konum: number, bitis: number): void => {
    okunmayan?.push({ tur, konum, bitis });
  };

  const kelimeEsit = (buyuk: string): boolean => son - bas === buyuk.length && m.slice(bas, son).toUpperCase() === buyuk;
  const simgeMi = (kod: number): boolean => tur === SEMBOL && simge === kod;
  let buyukBas = -1; // `buyukHal` hangi sözcüğün: aynı sözcük art arda birkaç kümede aranır, dilim bir kez alınır
  let buyukHal = "";
  const kelimeKumede = (kume: ReadonlySet<string>): boolean => {
    if (tur !== KELIME || son - bas > ANAHTAR_AZAMI_UZUNLUK || son - bas < ANAHTAR_ASGARI_UZUNLUK) return false;
    if (buyukBas !== bas) {
      buyukBas = bas;
      buyukHal = m.slice(bas, son).toUpperCase();
    }
    return kume.has(buyukHal);
  };

  /** `i` açılış tırnağından sonraki konumda; kapanışa kadar okur (çift tırnak = kaçış). Kapanış yoksa girdinin sonuna kadar alır. */
  const tirnakliOku = (kapanis: string): string => {
    let toplanan = "";
    let parcaBasi = i;
    for (;;) {
      const k = m.indexOf(kapanis, i);
      if (k < 0) {
        kismi = true;
        bildir("acik", yer, n);
        i = n;
        return toplanan + m.slice(parcaBasi, n);
      }
      if (m.startsWith(kapanis, k + 1)) {
        if (kapanis === "]") kismi = true; // `[a]]b]` (SQL Server) mi, `ARRAY[[1,2],[3,4]]` (PostgreSQL) mi belirsiz: ikincisinde sonraki sütunlar bu ada karışır
        toplanan += m.slice(parcaBasi, k + 1);
        i = k + 2;
        parcaBasi = i;
        continue;
      }
      i = k + 1;
      return toplanan + m.slice(parcaBasi, k);
    }
  };

  /** `#` bir T-SQL geçici nesne adının başıdır: öncesinde `TABLE/EXISTS/INTO/FROM/JOIN/UPDATE` sözcüğü ya da `.` varsa (`dbo.#t`). Geriye yalnız boşluk ve son sözcük taranır. */
  const geciciAdBasi = (konum: number): boolean => {
    let j = konum - 1;
    while (j >= 0 && bosluk(m.charCodeAt(j))) j--;
    if (j < 0) return false;
    if (m.charCodeAt(j) === 46) return true;
    let k = j;
    while (k >= 0 && j - k < 7 && kelimeKarakteri(m.charCodeAt(k))) k--;
    return GECICI_AD_ONCESI.has(m.slice(k + 1, j + 1).toUpperCase());
  };

  /**
   * `#` bir PostgreSQL JSON işlecinin başıdır: `#>`, `#>>` ve `#-` (`x #>> '{a}'`). İkili işleç olduğundan solunda bir işlenen (sözcük, tırnaklı ad, dize, `)` ya da `]`)
   * bulunmalıdır; `,`/`(` sonrası ya da ifade başındaki `#>`/`#-` MySQL yorumudur. `#--` ve `#---` (süslü yorumlar) hiçbir durumda işleç DEĞİLDİR: işleç sayılsaydı
   * `#` simgesi öğenin ilk simgesi olur ve o öğedeki sütun adı kaybolurdu. `tur`/`simge` bu noktada bir önceki simgeyi tutar.
   */
  const pgIslec = (konum: number): boolean => {
    const c = m.charCodeAt(konum + 1);
    if (!(c === 62 || (c === 45 && m.charCodeAt(konum + 2) !== 45))) return false;
    return tur === KELIME || tur === TIRNAKLI || tur === METIN || (tur === SEMBOL && (simge === 41 || simge === 93));
  };

  const sonraki = (): void => {
    oncekiBitis = i;
    for (;;) {
      yer = i;
      if (i >= n) {
        tur = SON;
        return;
      }
      const c = m.charCodeAt(i);
      if (bosluk(c)) {
        i++;
        continue;
      }
      switch (c) {
        case 45: // '-'
          if (m.charCodeAt(i + 1) === 45) {
            i = satirSonu(i + 2);
            continue;
          }
          break;
        case 35: // '#': MySQL satır yorumu (`#tckn text,` bir sütun DEĞİLDİR); T-SQL geçici nesne adı (`CREATE TABLE #tmp`) ve PostgreSQL `#>`, `#>>`, `#-` işleçleri hariç
          if (!geciciAdBasi(i) && !pgIslec(i)) {
            i = satirSonu(i + 1);
            continue;
          }
          break;
        case 47: // '/'
          if (m.charCodeAt(i + 1) === 42) {
            const k = m.indexOf("*/", i + 2);
            if (k < 0) {
              kismi = true;
              bildir("acik", yer, n);
              i = n;
            } else i = k + 2;
            continue;
          }
          break;
        case 39: {
          // '…': `''` ve `\x` kaçışları. Kapanmayan değişmez girdinin sonuna kadar gider.
          i++;
          while (i < n) {
            const d = m.charCodeAt(i);
            if (d === 92) i += 2;
            else if (d === 39) {
              if (m.charCodeAt(i + 1) === 39) i += 2;
              else break;
            } else i++;
          }
          if (i >= n) {
            kismi = true;
            bildir("acik", yer, n);
            i = n;
          } else i++;
          tur = METIN;
          return;
        }
        case 34: // '"'
        case 96: // '`'
          i++;
          ad = tirnakliOku(c === 34 ? '"' : "`");
          tur = TIRNAKLI;
          return;
        case 91: {
          // '[…]' (SQL Server): yakın bir `]` yoksa (Postgres dizi türü `int[]` ya da kapanmayan) düz simge sayılır
          if (sonrakiKose !== -1 && sonrakiKose < i) sonrakiKose = m.indexOf("]", i);
          if (sonrakiKose >= 0 && sonrakiKose - i <= 256) {
            i++;
            ad = tirnakliOku("]");
            tur = TIRNAKLI;
            return;
          }
          break;
        }
        case 36: {
          // `$etiket$ … $etiket$` (Postgres): tek dize değişmezi; `$1` ve `kolon$x` bu dala girmez
          let j = i + 1;
          const ilk = m.charCodeAt(j);
          if (!(ilk >= 48 && ilk <= 57)) {
            while (j < n) {
              const d = m.charCodeAt(j);
              if ((d >= 97 && d <= 122) || (d >= 65 && d <= 90) || (d >= 48 && d <= 57) || d === 95 || d >= 128) j++;
              else break;
            }
            if (m.charCodeAt(j) === 36) {
              const etiket = m.slice(i, j + 1);
              const k = m.indexOf(etiket, j + 1);
              if (k < 0) {
                kismi = true;
                bildir("acik", yer, n);
                i = n;
              } else i = k + etiket.length;
              tur = METIN;
              return;
            }
          }
          break;
        }
        default:
          break;
      }
      if (kelimeKarakteri(c)) {
        bas = i;
        i++;
        while (i < n && kelimeKarakteri(m.charCodeAt(i))) i++;
        son = i;
        tur = KELIME;
        return;
      }
      tur = SEMBOL;
      simge = c;
      i++;
      return;
    }
  };

  /** Satır yorumunun bittiği yer: `konum`dan sonraki ilk LF ya da CR (yalnız CR kullanan dosyada yorum dosyanın sonuna kadar uzamasın), yoksa girdinin sonu. */
  const satirSonu = (konum: number): number => {
    let k = konum;
    while (k < n && m.charCodeAt(k) !== 10 && m.charCodeAt(k) !== 13) k++;
    return k;
  };

  /** Geçerli sözcük `buyuk` ise tüketir. */
  const sozcukGec = (buyuk: string): boolean => {
    if (!(tur === KELIME && kelimeEsit(buyuk))) return false;
    sonraki();
    return true;
  };

  /** `sema.tablo.ad`, `` `db`.`tablo` ``, `[dbo].[Tablo]`: adı tüketir, son parçasını (tablo adı) döndürür. Ad yoksa null. */
  const tabloAdiOku = (): string | null => {
    for (;;) {
      let parca: string;
      if (tur === KELIME) parca = m.slice(bas, son);
      else if (tur === TIRNAKLI) parca = ad;
      else return null;
      sonraki();
      if (!simgeMi(46)) return parca;
      sonraki();
    }
  };

  /** Sütunu, adının `konum`uyla ekler. Sütun tavanı dolduysa eklemez, okumayı durdurur ve false döndürür. `yoksa` (`IF NOT EXISTS`): tabloda okunmuş bir sütun ikinci kez sayılmaz. */
  const sutunEkle = (tablo: DdlTablosu, sutun: string, konum: number, yoksa: boolean): boolean => {
    let adlar = sutunAdlari.get(tablo);
    if (adlar === undefined) sutunAdlari.set(tablo, (adlar = new Set()));
    const anahtar = sutun.toLowerCase();
    if (yoksa && adlar.has(anahtar)) return true;
    adlar.add(anahtar);
    if (++sutunSayisi > SEMA_AZAMI_SUTUN) {
      kirpildi = true;
      durdu = true;
      return false;
    }
    tablo.sutunlar.push(sutun);
    tablo.konumlar.push(konum);
    return true;
  };

  /**
   * İfadenin kalanını atlar: derinlik 0'daki `;` tüketilir; derinlik 0'daki `CREATE` ve `ALTER` (yeni ifade; noktalı virgülsüz betikler) tüketilmez. `okundu`: okunan bir
   * `CREATE TABLE`ın seçenekleri sessizce atlanır; bu yüzden başka bir ifadenin ilk sözcüğünde de durulur ki o ifade `kismi` bildirsin.
   */
  const atla = (okundu: boolean): void => {
    let derinlik = 0;
    while (tur !== SON) {
      if (tur === SEMBOL) {
        if (simge === 59 && derinlik === 0) {
          sonraki();
          return;
        }
        if (simge === 40) derinlik++;
        else if (simge === 41 && derinlik > 0) derinlik--;
      } else if (tur === KELIME && derinlik === 0 && (okundu ? kelimeKumede(IFADE_BASLARI) : kelimeEsit("CREATE") || kelimeEsit("ALTER"))) return;
      sonraki();
    }
  };

  /** `ALTER` eylemi burada bitiyor mu: girdinin sonu, `,`, `;` ya da yeni bir eylem/ifade. */
  const eylemBitti = (): boolean => tur === SON || simgeMi(44) || simgeMi(59) || kelimeKumede(IFADE_BASLARI) || kelimeKumede(VIRGULSUZ_EYLEMLER);

  /**
   * Öğenin (sütun tanımı, kısıt, `ALTER` eylemi) kalanını geçer. true: sırada yeni bir öğe var (derinlik 0'daki `,` tüketildi); false: gövde ya da ifade bitti.
   * Gövdede (`alter` false) derinlik 0'daki `)` gövdeyi bitirir ve tüketilir. `ALTER`da ifade `;` ile, girdinin sonunda ya da sıradaki ifadenin ilk sözcüğüyle biter; bunlar
   * tüketilmez.
   *
   * `<…>` içindeki virgüller öğe ayırmaz (`kisi STRUCT<tckn STRING, email STRING>`); iç alanlar (`ad TÜR` ya da `ad:TÜR`) taranmaz, bu yüzden `ayristirma_kismi` verilir.
   * `ARRAY<STRING>` gibi iç alansız türler uyarı vermez.
   */
  const ogeyiGec = (alter: boolean): boolean => {
    let derinlik = 0;
    let aci = 0;
    let aciOnceki = SON;
    let onceki = SON;
    for (;;) {
      if (tur === SON) {
        if (!alter || derinlik > 0 || aci > 0) kismi = true;
        return false;
      }
      if (alter && derinlik === 0) {
        if (simgeMi(59)) {
          if (aci > 0) kismi = true;
          return false;
        }
        if (aci === 0) {
          if (kelimeKumede(IFADE_BASLARI)) return false;
          if (kelimeKumede(VIRGULSUZ_EYLEMLER)) return true;
        }
      }
      const simdiki = tur;
      if (tur === SEMBOL) {
        if (simge === 40) derinlik++;
        else if (simge === 41) {
          if (derinlik > 0) derinlik--;
          else if (alter) kismi = true; // eşi olmayan `)`
          else {
            sonraki();
            return false;
          }
        } else if (derinlik === 0) {
          if (simge === 60 && onceki === KELIME) {
            aci++;
            aciOnceki = SON;
          } else if (simge === 62 && aci > 0) {
            aci--;
            aciOnceki = SON;
          } else if (simge === 44) {
            if (aci === 0) {
              sonraki();
              return true;
            }
            aciOnceki = SON;
          } else if (aci > 0) {
            if (simge === 58 && (aciOnceki === KELIME || aciOnceki === TIRNAKLI)) {
              kismi = true;
              bildir("ic", yer, i);
            }
            aciOnceki = SEMBOL;
          }
        }
      } else if (aci > 0 && derinlik === 0) {
        if ((tur === KELIME || tur === TIRNAKLI) && (aciOnceki === KELIME || aciOnceki === TIRNAKLI)) {
          kismi = true;
          bildir("ic", yer, i);
        }
        aciOnceki = tur;
      }
      onceki = simdiki;
      sonraki();
    }
  };

  /** `(` tüketildi; gövdeyi `)` dahil okur. Sütun adlarını `tablo`ya ekler. `alter`: `ADD (…)` listesi; içindeki kısıt, okunmayan eylem olarak bildirilir. `yoksa`: bkz. `sutunEkle`. */
  const govdeOku = (tablo: DdlTablosu, alter: boolean, yoksa: boolean): void => {
    for (;;) {
      // bir öğe: ilk sözcüğü sütun adıdır (kısıt anahtar sözcükleri hariç)
      if (tur === SON) {
        kismi = true; // kapanmayan gövde
        return;
      }
      if (simgeMi(41)) {
        sonraki();
        return;
      }
      if (simgeMi(44)) {
        sonraki();
        continue;
      }
      let sutun: string | null = null;
      const ogeBasi = yer;
      const adsiz = tur !== KELIME && tur !== TIRNAKLI; // ad yerine dize (SQLite: `'tckn' text`) ya da simge: bu öğenin adı okunmadı
      if (tur === KELIME) {
        if (!kelimeKumede(KISIT_ANAHTARLARI)) sutun = m.slice(bas, son);
      } else if (tur === TIRNAKLI) sutun = ad;
      if (sutun !== null) {
        if (!sutunEkle(tablo, sutun, ogeBasi, yoksa)) return;
      } else if (alter || adsiz) kismi = true;
      const surer = ogeyiGec(false);
      if (adsiz) bildir("oge", ogeBasi, oncekiBitis);
      if (!surer) return;
    }
  };

  /** `CREATE` geçerli sözcük. Gövdesi okunan bir `CREATE TABLE` ise true; değilse false (geçerli sözcük tüketilmemiş ilk sözcüktür). */
  const tabloDene = (): boolean => {
    sonraki();
    if (tur === KELIME && (kelimeEsit("TEMP") || kelimeEsit("TEMPORARY") || kelimeEsit("UNLOGGED"))) sonraki();
    if (!(tur === KELIME && kelimeEsit("TABLE"))) return false;
    sonraki();
    if (sozcukGec("IF") && !(sozcukGec("NOT") && sozcukGec("EXISTS"))) return false;
    const tabloAdi = tabloAdiOku();
    if (tabloAdi === null || !simgeMi(40)) return false;
    sonraki();
    const anahtar = tabloAdi.toLowerCase();
    let tablo = yalnizAlterdan.delete(anahtar) ? adaGore.get(anahtar) : undefined;
    if (tablo === undefined) {
      tablo = { tablo: tabloAdi, sutunlar: [], konumlar: [] };
      tablolar.push(tablo);
      adaGore.set(anahtar, tablo);
    }
    govdeOku(tablo, false, false);
    return true;
  };

  /** `ALTER TABLE <ad>` tüketildi; virgülle ayrılmış eylemleri ifadenin sonuna kadar okur. Yalnız `ADD` sütun verir; okunmayan her eylem `kismi` bildirir. */
  const alterEylemleri = (tablo: DdlTablosu): void => {
    let ekliyor = false; // son eylem `ADD`: virgülden sonra `ADD`siz sütun gelebilir (SQL Server)
    for (;;) {
      const eylemBasi = yer;
      const yeniAdd = sozcukGec("ADD");
      const baskaEylem = !yeniAdd && kelimeKumede(ALTER_EYLEMLERI);
      ekliyor = yeniAdd || (ekliyor && !baskaEylem);
      const adKesin = yeniAdd && sozcukGec("COLUMN");
      const yoksa = yeniAdd && sozcukGec("IF");
      const okunur = ekliyor && (!yoksa || (sozcukGec("NOT") && sozcukGec("EXISTS")));
      if (!baskaEylem && kelimeKumede(IFADE_BASLARI) && (!adKesin || kelimeEsit("CREATE") || kelimeEsit("ALTER"))) {
        kismi = true; // sütun adı yerine sıradaki ifade geldi (yarım kalan eylem, sonda kalan virgül): onu ana döngü okur
        return;
      }

      if (okunur && yeniAdd && simgeMi(40)) {
        sonraki();
        govdeOku(tablo, true, yoksa);
        if (durdu) return;
        if (!eylemBitti()) kismi = true;
        if (!ogeyiGec(true)) return;
        continue;
      }

      let sutun: string | null = null;
      if (okunur) {
        if (tur === TIRNAKLI) sutun = ad;
        else if (tur === KELIME && (adKesin || !kelimeKumede(ALTER_KISIT_ANAHTARLARI))) sutun = m.slice(bas, son);
      }
      const adYeri = yer;
      if (sutun !== null || tur === KELIME) sonraki(); // eylemin ilk sözcüğü hep tüketilir: döngü ilerler
      // Adın ardından tür gelir. Gelmiyorsa bu bir sütun değildir: `ENGINE=…`, `COMMENT '…'`, `AUTO_INCREMENT 5`, `ADD COLUMNS (…)`, `ADD COLUMN a.b …`. Türsüz sütun (SQLite) yalnız `ADD` ile olur.
      const turVar = tur === TIRNAKLI || (tur === KELIME && !rakam(m.charCodeAt(bas)));
      const okundu = sutun !== null && (turVar || (yeniAdd && eylemBitti()));
      if (sutun !== null && okundu) {
        if (!sutunEkle(tablo, sutun, adYeri, yoksa)) return;
      } else kismi = true;
      const surer = ogeyiGec(true);
      if (!okundu) bildir("eylem", eylemBasi, oncekiBitis);
      if (!surer) return;
    }
  };

  /** `ALTER` geçerli sözcük. Eylemleri okunan bir `ALTER TABLE` ise true; değilse false. Sütun eklenmeyen tablo sayılmaz. */
  const alterDene = (): boolean => {
    sonraki();
    if (!sozcukGec("TABLE")) return false;
    if (sozcukGec("IF") && !sozcukGec("EXISTS")) return false;
    sozcukGec("ONLY");
    const tabloAdi = tabloAdiOku();
    if (tabloAdi === null) return false;
    const anahtar = tabloAdi.toLowerCase();
    const varOlan = adaGore.get(anahtar);
    const tablo: DdlTablosu = varOlan ?? { tablo: tabloAdi, sutunlar: [], konumlar: [] };
    alterEylemleri(tablo);
    if (varOlan === undefined && tablo.sutunlar.length > 0) {
      tablolar.push(tablo);
      adaGore.set(anahtar, tablo);
      yalnizAlterdan.add(anahtar);
    }
    return true;
  };

  sonraki();
  while (!durdu && tur !== SON) {
    const ifadeBasi = yer;
    if (simgeMi(59) || (tur === KELIME && kelimeEsit("GO"))) {
      sonraki(); // ifade ayraçları
    } else if (tur === KELIME && kelimeEsit("CREATE")) {
      const okundu = tabloDene();
      if (!okundu) kismi = true; // CREATE INDEX / VIEW / TABLE … AS SELECT …
      if (!durdu) atla(okundu); // gövdeden sonrası tablo seçenekleridir (ENGINE=…, PARTITION BY …); sessizce atlanır
      if (!okundu) bildir("ifade", ifadeBasi, oncekiBitis);
    } else if (tur === KELIME && kelimeEsit("ALTER")) {
      if (!alterDene()) {
        kismi = true; // ALTER INDEX / TYPE / VIEW …
        atla(false);
        bildir("ifade", ifadeBasi, oncekiBitis);
      }
    } else {
      kismi = true; // INSERT / DROP / SET …
      atla(false);
      bildir("ifade", ifadeBasi, oncekiBitis);
    }
  }
  return { tablolar, kismi, kirpildi };
}

export type DdlSutunu = { tablo: string; ad: string; konum: number };

/** DDL'deki bütün sütunlar, adlarının metindeki yeriyle; sözlüğe bakmaz. `semaTara` ile aynı okuyucudur ve aynı sınırları taşır (`kirpildi`). Farkı satır satır izleyen tarayıcı içindir (`tools/uyum-proje`). */
export function ddlSutunlari(metin: string): { sutunlar: DdlSutunu[]; okunmayan: OkunmayanDdl[]; kirpildi: boolean } {
  const kesik = bayttanKirp(metin);
  const okunmayan: OkunmayanDdl[] = [];
  const { tablolar, kirpildi } = ddlAyristir(kesik ?? metin, okunmayan);
  return { sutunlar: tablolar.flatMap((t) => t.sutunlar.map((ad, k) => ({ tablo: t.tablo, ad, konum: t.konumlar[k]! }))), okunmayan, kirpildi: kirpildi || kesik !== null };
}

// --- girdi çözümleme ---------------------------------------------------------------------------------------------

/** Dizgenin UTF-8 bayt sayısı üst sınırı aşıyorsa sınıra kırpılmış hâlini (kesik son karakter U+FFFD), aşmıyorsa null döndürür. */
function bayttanKirp(metin: string): string | null {
  if (metin.length * 3 <= SEMA_AZAMI_BAYT) return null; // her kod birimi en çok 3 bayt
  const bayt = new TextEncoder().encode(metin);
  if (bayt.byteLength <= SEMA_AZAMI_BAYT) return null;
  return new TextDecoder("utf-8").decode(bayt.subarray(0, SEMA_AZAMI_BAYT));
}

const bilinmeyenMi = (d: unknown): d is Record<string, unknown> => d !== null && typeof d === "object" && !Array.isArray(d);

/** Tablo/sütun listesini (dizi) sütun adı dizilerine çevirir; bozuk öğeler atlanır ve `kismi` bildirilir. Sütun tavanını uygular. */
function listedenTablolar(girdi: unknown): Ayristirma {
  const tablolar: AyrilanTablo[] = [];
  let kismi = false;
  let kirpildi = false;
  let sutunSayisi = 0;
  if (!Array.isArray(girdi)) return { tablolar, kismi: true, kirpildi };
  dis: for (const oge of girdi as unknown[]) {
    if (!bilinmeyenMi(oge) || typeof oge.tablo !== "string" || !Array.isArray(oge.sutunlar)) {
      kismi = true;
      continue;
    }
    const tablo: AyrilanTablo = { tablo: oge.tablo, sutunlar: [] };
    tablolar.push(tablo);
    for (const s of oge.sutunlar as unknown[]) {
      const ad = typeof s === "string" ? s : bilinmeyenMi(s) && typeof s.ad === "string" ? s.ad : null;
      if (ad === null) {
        kismi = true;
        continue;
      }
      if (++sutunSayisi > SEMA_AZAMI_SUTUN) {
        kirpildi = true;
        break dis;
      }
      tablo.sutunlar.push(ad);
    }
  }
  return { tablolar, kismi, kirpildi };
}

/** `[`/`{` ile başlayan metin JSON olarak okunur; okunamazsa null (DDL gibi ayrıştırılır). */
function jsonDene(metin: string): unknown {
  const ilk = metin.trimStart().charCodeAt(0);
  if (ilk !== 91 && ilk !== 123) return null;
  try {
    return JSON.parse(metin);
  } catch {
    return null;
  }
}

const gosterim = (ad: string): string => (ad.length > GOSTERIM_AZAMI_AD ? ad.slice(0, GOSTERIM_AZAMI_AD) : ad);

// --- paket adları ------------------------------------------------------------------------------------------------

/** `=`, `<`, `>`, `!`, `~`, `;`, `[`, `(`, `,`, boşluk, sekme ve `@` (ilk karakterden sonra) paket adını sürümden/ekstradan ayırır. */
const PAKET_KESME = new Set([61, 60, 62, 33, 126, 59, 91, 40, 44, 32, 9, 64]);

/** `@Sentry/node@7.1.0` → `@sentry/node`; `Stripe==7.0` → `stripe`; `firebase/app` → `firebase`; ad olamayacak girdi → null. */
function paketAdiAyikla(ham: unknown): string | null {
  if (typeof ham !== "string") return null;
  const t = ham.trim();
  if (t === "" || t.length > PAKET_AZAMI_UZUNLUK) return null;
  let bitis = t.length;
  for (let k = 1; k < t.length; k++) {
    if (PAKET_KESME.has(t.charCodeAt(k))) {
      bitis = k;
      break;
    }
  }
  let ad = t.slice(0, bitis);
  // alt yol: kapsamlı adta ikinci `/`'ten, kapsamsızda ilk `/`'ten sonrası
  const ilkEgik = ad.indexOf("/");
  if (ilkEgik >= 0) {
    if (ad.charCodeAt(0) === 64) {
      const ikinci = ad.indexOf("/", ilkEgik + 1);
      if (ikinci >= 0) ad = ad.slice(0, ikinci);
    } else ad = ad.slice(0, ilkEgik);
  }
  ad = ad.toLowerCase();
  return ad === "" || ad === "@" ? null : ad;
}

// --- tarama ------------------------------------------------------------------------------------------------------

/**
 * Şemadaki kişisel veri sütunlarını ve paket listesindeki yurt dışına veri gönderen hizmetleri işaretler. Hiçbir girdide fırlatmaz
 * (bozuk girdi `ayristirma_kismi` uyarısına dönüşür); yalnız sözlüğün kendisi bozuksa (derlenemeyen desen) hata fırlatır.
 * Sonuç belirlidir: işaretler girdi sırasındadır (önce sütunlar, sonra paketler), her `(yer, sinif)` bir kez görünür.
 *
 * Sözlük TABANLIDIR: işaret yokluğu "kişisel veri yok" ya da "yurt dışı aktarım yok" demek DEĞİLDİR. `taranan` neyin okunduğunu, `uyarilar` neyin okunamadığını
 * söyler (`sutun_bulunamadi`, `paket_bulunamadi`).
 */
export function semaTara(g: SemaGirdisi, s: Siniflandirma): SemaTaramasi {
  const d = derle(s);
  const onbellek = new Map<string, DerlenmisSutun[]>(); // yalnız bu çağrıya ait (bkz. sutunSiniflari)
  let kirpildi = false;
  let kismi = false;
  const isaretler: SemaIsareti[] = [];
  const gorulen = new Set<string>();
  const taranan: SemaTarananlar = { tablo: 0, sutun: 0, paket: 0 };
  const dogrulanmayanYurtIci: string[] = [];
  let kisiVerisi = false; // sütun işareti
  let ozelNitelikli = false;
  let cocuk = false;
  let paketIsareti = false; // sözlükte eşleşen paket var (yardımcı paketler dâhil)
  let yurtDisiIsareti = false; // bunlardan biri yurt dışına veri gönderen hizmet işareti
  const paketSaticilari = new Set<string>(); // sözlükte eşleşen paketlerin satıcıları (N-M4); yardımcı paketler girmez (S2-M6)
  const yurtDisiSaticilari = new Set<string>(); // bunlardan yurt dışına veri gönderenler

  // --- sütunlar ---
  const ham = g.sema;
  let ayristirma: Ayristirma | null = null;
  if (typeof ham === "string") {
    const kesik = bayttanKirp(ham);
    if (kesik !== null) kirpildi = true;
    const metin = kesik ?? ham;
    const json = jsonDene(metin);
    ayristirma = json !== null ? listedenTablolar(json) : ddlAyristir(metin);
  } else if (Array.isArray(ham)) {
    ayristirma = listedenTablolar(ham);
  }
  if (ayristirma !== null) {
    kismi ||= ayristirma.kismi;
    kirpildi ||= ayristirma.kirpildi;
    taranan.tablo = ayristirma.tablolar.length;
    for (const tablo of ayristirma.tablolar) {
      const tabloGosterim = gosterim(tablo.tablo);
      for (const sutun of tablo.sutunlar) {
        if (sutun.length > ESLESTIRME_AZAMI_AD) kismi = true; // ad eşleştirme için kesildi: kuyruğundaki ek görülmedi
        const siniflar = sutunSiniflari(sutun, d, onbellek);
        if (siniflar === null) {
          kismi = true; // katlanınca boş kalan ad (Kiril, CJK, Arapça…): hiçbir desen eşleşemez; okunmuş sayılmaz, `taranan.sutun`a girmez
          continue;
        }
        taranan.sutun++;
        const yer = `${tabloGosterim}.${gosterim(sutun)}`;
        for (const e of siniflar) {
          const anahtar = `${yer}\u0000${e.sinif}`;
          if (gorulen.has(anahtar)) continue;
          gorulen.add(anahtar);
          isaretler.push({ yer, sinif: e.sinif, ozel_nitelikli: e.ozel, guven: e.guven });
          kisiVerisi = true;
          if (e.ozel) ozelNitelikli = true;
          if (e.sinif === "cocuk") cocuk = true;
        }
      }
    }
  }

  // --- paketler ---
  if (Array.isArray(g.paketler)) {
    const paketler = g.paketler as unknown[];
    if (paketler.length > SEMA_AZAMI_PAKET) kirpildi = true;
    const sinir = Math.min(paketler.length, SEMA_AZAMI_PAKET);
    const tekil = new Set<string>();
    for (let k = 0; k < sinir; k++) {
      const ad = paketAdiAyikla(paketler[k]);
      if (ad === null) continue;
      const anahtar = paketAdiKatla(ad);
      if (tekil.has(anahtar)) continue;
      tekil.add(anahtar);
      let kural = d.tamPaketler.get(anahtar);
      let tam = true;
      if (kural === undefined && ad.charCodeAt(0) === 64) {
        const egik = anahtar.indexOf("/");
        if (egik > 0) kural = d.kapsamPaketleri.get(anahtar.slice(0, egik));
        tam = false;
      }
      if (kural === undefined) continue;
      const isaret: SemaIsareti = { yer: `paket:${ad}`, sinif: kural.hizmet, ozel_nitelikli: false, guven: tam ? "yuksek" : "orta", yurt_disi: kural.yurt_disi };
      if (kural.dogrulanmadi === true) {
        isaret.dogrulanmadi = true;
        if (!kural.yurt_disi) dogrulanmayanYurtIci.push(ad);
      }
      isaretler.push(isaret);
      paketIsareti = true;
      if (kural.yurt_disi) yurtDisiIsareti = true;
      const satici = saticiAnahtari(anahtar);
      if (satici === null) continue; // yardımcı paket: işareti yukarıda yazıldı, "ikinci satıcı" sayılmaz
      paketSaticilari.add(satici);
      if (kural.yurt_disi) yurtDisiSaticilari.add(satici);
    }
    taranan.paket = tekil.size;
  }

  const profilKatkisi: Partial<ProjeProfili> = {};
  // R2 M-4 / N-M4: tek satıcının paket(ler)i (ve satıcısı belli olmayan yardımcı paketler) yalnız "bilinmiyor" katkısı verir (kesin değil); sütun işareti ya da ≥ 2 AYRI satıcı kesindir
  if (kisiVerisi || paketSaticilari.size >= 2) profilKatkisi.kisisel_veri = true;
  else if (paketIsareti) profilKatkisi.kisisel_veri = "bilinmiyor";
  if (ozelNitelikli) profilKatkisi.ozel_nitelikli_veri = true;
  if (cocuk) profilKatkisi.cocuk_kullanici = "bilinmiyor";
  if (yurtDisiSaticilari.size >= 2) profilKatkisi.yurt_disi_aktarim = true;
  else if (yurtDisiIsareti) profilKatkisi.yurt_disi_aktarim = "bilinmiyor";

  const uyarilar: string[] = [];
  if (kirpildi) uyarilar.push("girdi_kirpildi");
  if (kismi) uyarilar.push("ayristirma_kismi");
  if (g.sema != null && taranan.sutun === 0) uyarilar.push("sutun_bulunamadi");
  if (g.paketler != null && taranan.paket === 0) uyarilar.push("paket_bulunamadi");
  for (const ad of dogrulanmayanYurtIci) uyarilar.push(`yurt_disi_dogrulanmadi:${ad}`);
  return { isaretler, profil_katkisi: profilKatkisi, taranan, uyarilar };
}
