// Kademeli okuma (`depth`, spec §6.4) — Task 13. Saf ve eşzamanlıdır: ağ, depo ve saat yok.
//
//   skeleton  ~150 token (sert tavan 200): künye satırı, kararın KENDİ sonucu (`hukum-ozeti.ts`), karşı oy imi, incelenen (alt mahkeme) kararı, içindekiler, atıf listesi. Mevzuatın içindekileri bölümleri ve madde
//             aralıklarıdır, bölümü yoksa madde başlıkları (`mevzuat-derinlik.ts`).
//   extract   sorgu terimlerini içeren TAM paragraflar, özgün sırayla, toplam ≤ 2100 karakter; belgede bitişik olmayanların arasında "[…]", kararda çoğunluğun sözü olmayan paragrafın başında görüşün adı
//             ("[karşı oy] …", `hukum-ozeti.ts` `ayriGorusler`). Maddeleri olan mevzuatta sorguyla en ilgili MADDELER (`mevzuat-derinlik.ts`), ilgi sırasıyla, aynı tavanla.
//             Gerekçe ve mülga derleme ikisinde de mevzuat dışı belge gibi okunur (`maddeliKunye`).
//   full      metnin tamamı.
//
// `max_tokens` her derinlikte uygulanır. Sayfalama: derinliğe göre kurulan ÇIKTI METNİ (aşağıdaki "ofset") `max_tokens` bütçesine
// göre kesilir ve `devam_imleci` döner; imleç verilirse aynı belgenin aynı çıktı metni o ofsetten sürer.
//
// Birimler
//   token tahmini = Math.ceil(karakter / 3.5); karakter = JS dizgi uzunluğu (UTF-16 kod birimi). Bütçe: `max_tokens` token en çok
//   `Math.floor(max_tokens * 3.5)` karakterdir (Math.ceil(floor(3.5 m) / 3.5) <= m).
//
// Ofset (`devam_imleci`)
//   devam_imleci = base64url (dolgusuz) JSON `{ "ofset": <tamsayı>, "sha": "<belgenin ham_sha256 değeri>", "b": "<istek bağı>" }`.
//   `ofset`, seçilen derinliğin SAYFALANMAMIŞ çıktı metninde UTF-16 kod birimi sırasıdır (full: `b.metin`; skeleton ve extract: kurulan
//   iskelet/özüt metni). Aynı belge + derinlik + `sorgu` + `atiflar` için çıktı metni deterministiktir, dolayısıyla ofset çağrılar arasında
//   kararlıdır. Ofset hiçbir zaman bir vekil çiftinin ortasına denk gelmez.
//
// İstek bağı (`b`)
//   Ofset yalnız imleci üreten isteğin çıktı metninde anlamlıdır; çağıran devam ederken derinliği, `sorgu`yu ya da `atiflar`ı değiştirirse
//   ofset başka bir metni gösterirdi. Bunu saptamak için imleç isteğin kanonik bağını taşır: `b` = 64 bitlik FNV-1a'nın (UTF-8 baytları
//   üzerinde) 16 haneli küçük harfli onaltılı yazımı. `derinlikUygula` eşzamanlı olduğundan (SubtleCrypto asenkrondur) kriptografik özet
//   yerine bu küçük saf hesap seçildi; `b` bir güvenlik önlemi değil, bütünlük bağıdır (imleç zaten imzasızdır, sahteciliğe karşı
//   korumaz). Bağlanan kanonik dizge, çıktı metnini gerçekten belirleyen girdilerin JSON dizisidir:
//     full                                  ["full"]                       (sorgu ve atıflar çıktıyı etkilemez)
//     skeleton                              ["skeleton", iskelet metni]           (metnin kendisi: künye, özet, başlıklar ve atıflar bağa girmiş olur)
//     extract (eşleşme var)                 ["extract", terimler, özüt metni]     (terimler: Türkçe küçük harfli, noktalaması atılmış, tekrarsız, sıralı; etiketler künyenin tarihine de bağlıdır)
//     extract (mevzuatın maddeleri)         ["extract", "madde", özüt metni]      (çıktı sorgunun sözcük sırasına ve mevzuatın adına da bağlıdır)
//     extract (sorgusuz ya da eşleşmesiz)   ["extract", terimler, iskelet metni]  (çıktı skeleton'dır)
//   Terim sırası, büyük/küçük harf ve noktalama aynı isteği verir; farklı terim kümesi farklı istektir. İskelet `sha` ile bağlanmaz: aynı ham belge farklı künyeyle ya da
//   özet kuralları değişmiş yeni bir sürümle sunulabilir ve o zaman ofsetler kayar. Bu yüzden iskeletin METNİ bağa girer: metin bir karakter bile değiştiyse eski imleç
//   yeni metne uygulanmaz (`devam_imleci_baska_istek`). `full` çıktısı yalnızca belge metninden kurulur.
//
// Kesim noktası (sayfalama)
//   Bütçeyi dolduran son noktadan geriye bakılır; bütçenin son %25'lik diliminde (kesilen parçanın en az %75'i korunur) önce paragraf
//   sonu ("\n\n"), yoksa boşluk karakteri aranır ve parça ondan hemen sonra biter. Böyle bir nokta yoksa bütçe sınırında sert kesilir.
//   Vekil çifti bölünmez. Her parça en az 2 karakter ilerler (en küçük bütçe 3 karakterdir; kesim bir vekil çiftini bölecekse parça
//   bir karakter kısalır), bu yüzden sayfalama her zaman biter.
//
// Hatalar (`DerinlikHatasi`, Task 15 araç hatasına çevirir)
//   max_tokens_gecersiz        max_tokens verildi ama pozitif tamsayı değil (undefined = verilmedi; null/0/1.5/"5" geçersiz)
//   devam_imleci_gecersiz      dize değil, boş, > 512 karakter, base64url değil, JSON değil, tam üç anahtarlı `{ofset, sha, b}` biçimine
//                              uymuyor (ek/eksik anahtar yasak, `ofset` negatif/ondalıklı, `sha` 64 ve `b` 16 küçük harfli onaltılı hane
//                              değil), ofset [0, uzunluk] dışında ya da bir vekil çiftini ortadan bölüyor
//   devam_imleci_baska_belge   biçim geçerli ama `sha` bu belgeninkinden farklı (belgede geçerli `ham_sha256` yoksa her imleç buna girer)
//   devam_imleci_baska_istek   biçim ve `sha` geçerli ama `b` bu isteğinkinden farklı: derinlik, extract terimleri ya da (skeleton için)
//                              iskelet metni imleci üreten istektekinden farklı (atıflar, künye ya da özet kuralını değiştiren yeni sürüm). Denetim sırası: biçim → sha → b → ofset aralığı.
//   Kayıtsız `d` değeri `RangeError` fırlatır (programlama hatası).
//
// Uyarılar (hepsi BILINEN_UYARILAR'da kayıtlıdır)
//   extract_sorgusuz            extract istendi ama kullanılabilir sorgu terimi yok: skeleton döner
//   extract_eslesme_yok         sorgu terimlerini içeren paragraf yok: skeleton döner
//   extract_paragraf_kirpildi   seçilen paragraflardan biri (mevzuatta en ilgili madde) tek başına 2100 karakteri aştı: eşleşmenin çevresi verildi
//   extract_kesildi             sorgudaki sözlerin geçtiği yerlerin bir bölümü 2100 karaktere sığmadı: paragraf verilmedi ya da uzun paragrafın bir penceresi verildi (`notlar` söyler). İpucunu değiştirmez.
//   karsi_oy_paragrafi          verilen paragraflardan biri çoğunluğun sözü değil (etiketli) ya da kararda karşı oy var ama yeri ayrılamadı, metni bulunamadı (etiketsiz, `notlar` söyler). `full`de: devam sayfası böyle bir
//                               yerin ortasından başlıyor, başlığı önceki sayfada kaldı (metin değişmez, `notlar` söyler)
//   skeleton_kunye_tavani_asti  künye satırı tek başına 200 tokeni aşıyor (künye asla kırpılmaz; öbür bölümler atıldı)
//   devam_imleci_verilemedi     metin kesildi ama belgede geçerli `ham_sha256` yok: imleç verilemez, kalanı okunamaz

import { arindir, gorusleriOku, hukumCoz, isaretleriSinirla, kararBasliklari, kendiSozuMu, GORUSU_DEGIL, KENDI_SOZU_OLABILIR, YERI_AYRILAMADI, type AyriGorus, type KararOzeti } from "./hukum-ozeti";
import { kirp, pencere, tekSatir, vekilCiftiOrtasi } from "./metin-kesimi";
import { maddeAyiklaDetay, maddeDizini, maddeNoTam, maddeNoYaz, sorgudakiMaddeler } from "./araclar/madde-ayikla";
import { maddeOzutu, mevzuatIcindekiler, type AyniAdli } from "./mevzuat-derinlik";
import { abOzutu } from "./resmi-veri/ab-bolumleri";
import { AB_HUKUKU } from "./resmi-veri/kaynaklar";
import type { Belge, MevzuatKunye, Sonuc } from "./tipler";
import { mulgaTuruMu } from "./tr-uri";
import { trBuyuk, trKucuk } from "./turkce";

export type Derinlik = "skeleton" | "extract" | "full";

export type DerinlikSecenekleri = {
  /** `extract` için terimler (boşlukla ayrılmış). */
  sorgu?: string;
  /** Çıktı bütçesi (pozitif tamsayı); verilmezse sınırsız. */
  max_tokens?: number;
  /** Parçanın JSON dizgisinin en çok boyu: tırnak ve satır sonu orada iki karakterdir. Kesim yine yukarıdaki kurallarla, imleç kesilen yerdedir. */
  json_azami?: number;
  /** Önceki çağrının `devam_imleci`. */
  devam_imleci?: string;
  /**
   * `skeleton` atıf listesi için (en çok 5 öğe kullanılır). İşlev verilirse TEMBELDİR: yalnız atıflar çıktıya girecekse (skeleton ve skeleton'a düşen
   * extract) ve en çok bir kez çağrılır; `full` ile eşleşen `extract` işlevi hiç çağırmaz (atıf çıkarmanın maliyeti boşuna ödenmez).
   * İşlevin istisnası olduğu gibi yayılır: çağıran onu yakalamalıdır (bkz. `karar.ts`).
   */
  atiflar?: string[] | (() => string[]);
  /** `extract`a sığmayan paragrafların nasıl isteneceği (not); verilmezse `depth: full`. */
  tamami?: string;
  /** Belge, künyesindeki mevzuatın kendisi değil gerekçesidir: içindeki `MADDE N` satırları kanunun maddeleri değildir (madde seçilmez, içindekiler maddelerden kurulmaz). */
  gerekce?: boolean;
};

/** Mevzuatın ya da antlaşmanın maddelerinden seçen `extract`ın çağırana söyledikleri (bkz. `MaddeOzutu`); öbür derinliklerde ve kararda boştur. */
export type MaddeSecimi = {
  /** En ilgili maddenin numarası (`345`, `geçici 6`). */
  madde?: string;
  /** Maddelerden sonraki ek (cetvel, tarife, işlenemeyen hüküm) de sorguyu o maddeye yakın karşılıyor ama verilmedi. */
  ekte?: true;
  ayniAdli?: AyniAdli;
  /** Resmî veride sorgunun numarasıyla andığı maddeler (`6`, `geçici 2`). `bulunan` doluysa metin yalnız onlardır; `yinelenen`: başlığı belgede birden çok kez geçen, ilki verilen. */
  numarayla?: { bulunan: string[]; olmayan: string[]; yinelenen: { no: string; sayi: number }[] };
  /** AB işleminde hangi bölümün neden verildiği (`resmi-veri/ab-bolumleri.ts`), yazıldığı gibi. */
  bolumNotu?: string[];
};

export type DerinlikSonucu = MaddeSecimi & {
  metin: string;
  token_tahmini: number;
  /** Yalnız metin kesildiyse. */
  devam_imleci?: string;
  uyarilar: string[];
  /** Çıktı metninin kaç karakterinin hangi arası verildi (1'den, iki uç dahil); yalnız metnin tamamı tek yanıtta değilse. */
  aralik?: { bas: number; son: number; toplam: number };
  /** `extract`ın neyi dışarıda bıraktığı ve verilen paragrafın kimin sözü olduğu; yanıtın notlarına yazılır. */
  notlar: string[];
};

export type DerinlikHatasiKodu =
  | "devam_imleci_gecersiz"
  | "devam_imleci_baska_belge"
  | "devam_imleci_baska_istek"
  | "max_tokens_gecersiz";

export class DerinlikHatasi extends Error {
  readonly kod: DerinlikHatasiKodu;

  constructor(kod: DerinlikHatasiKodu, ayrinti?: string) {
    super(ayrinti === undefined ? kod : `${kod}: ${ayrinti}`);
    this.name = "DerinlikHatasi";
    this.kod = kod;
  }
}

export const SKELETON_TAVAN_TOKEN = 200;
/** Skeleton tavanının karakter karşılığı: `Math.ceil(karakter / 3.5) <= 200` ⇔ `karakter <= 700`. */
const SKELETON_TAVAN_KARAKTER = SKELETON_TAVAN_TOKEN * 3.5;
/** Hüküm özeti kalan bütçeye kısaltılırken bundan kısa gövde bırakılmaz: tamamen atılır. */
const HUKUM_EN_AZ_KARAKTER = 20;
const HUKUM_ETIKETI = "Hüküm özeti: ";
/** Kararın sonucu güvenle çıkarılamadıysa özet yerine yazılır: yanlış özet, özetsizlikten kötüdür. */
export const HUKUM_BULUNAMADI = `${HUKUM_ETIKETI}metinden çıkarılamadı; full ya da extract okuyun`;
/** Belgede birden çok karar var ve künye tarihi hangisinin arandığını göstermiyor: sonuçları farklıysa hiçbiri yazılmaz, aynı türdense sonuncunun özeti bu notla verilir. */
export const HUKUM_BIRDEN_COK = `${HUKUM_ETIKETI}belgede sonuçları farklı birden çok karar var; full ya da extract okuyun`;
const BIRDEN_COK_NOTU = "Belgede birden çok karar var; özet sonuncusunundur";
/** "İncelenen karar" satırında alt mahkeme hükmünün en uzun hali. */
const INCELENEN_AZAMI = 120;
export const EXTRACT_TAVAN_KARAKTER = 2100;
export const HUKUM_OZETI_KARAKTER = 300;
export const ICINDEKILER_AZAMI = 8;
export const ATIF_AZAMI = 5;
/** Tek bir atıf girdisinin en uzun hali (karakter). */
const ATIF_KARAKTER_AZAMI = 120;
const KARAKTER_BASINA_TOKEN = 3.5;
/** Kesilen parçanın en az bu oranı korunur (kesim noktası geriye bu orana kadar bakar). */
const KESIM_KORUMA_ORANI = 0.75;
const IMLEC_AZAMI_KARAKTER = 512;
const SHA256_KALIBI = /^[0-9a-f]{64}$/;

/** Token tahmini: `Math.ceil(karakter / 3.5)`. Dizge verilirse uzunluğu (UTF-16 kod birimi) sayılır. */
export function tokenTahmini(karakterYaDaMetin: number | string): number {
  const karakter = typeof karakterYaDaMetin === "string" ? karakterYaDaMetin.length : karakterYaDaMetin;
  return Math.ceil(karakter / KARAKTER_BASINA_TOKEN);
}

/** `metin`in `bas`tan sonraki en çok `azami` karakterinden kaçı, `jsonAzami` karakterlik JSON dizgisine sığar? En az 3: kesim noktasının en küçük bütçesi. */
function jsonaSigan(metin: string, bas: number, azami: number, jsonAzami: number): number {
  let [alt, ust] = [3, Math.min(azami, metin.length - bas)];
  while (alt < ust) {
    const orta = Math.ceil((alt + ust) / 2);
    if (JSON.stringify(metin.slice(bas, bas + orta)).length - 2 <= jsonAzami) alt = orta;
    else ust = orta - 1;
  }
  return alt;
}

// --- ortak yardımcılar ---------------------------------------------------------------------------------------------

function ekle(uyarilar: string[], uyari: string): void {
  if (!uyarilar.includes(uyari)) uyarilar.push(uyari);
}

/** `baglam`: çıktı metnini belirleyen isteğin kanonik dizgesi (bkz. "İstek bağı"). */
type Govde = { metin: string; uyarilar: string[]; baglam: string; secim?: MaddeSecimi; notlar?: string[] };

// --- künye satırı --------------------------------------------------------------------------------------------------

function adres(k: { tr_uri: string | null; kimlik: string }): string {
  return k.tr_uri ?? k.kimlik;
}

/** Tek satır künye. Alanlar boşluk ve satır sonundan arındırılır; satır hiçbir zaman kırpılmaz. */
function kunyeSatiri(k: Sonuc | null): string {
  if (k === null || k === undefined) return "Künye: yok";
  switch (k.tip) {
    case "karar": {
      const parcalar = [tekSatir([k.mahkeme, k.daire ?? ""].join(" "))];
      if (tekSatir(k.esas_no) !== "") parcalar.push(`${k.kaynak === "hudoc" ? "B. No" : "E."} ${tekSatir(k.esas_no)}`); // esas numarası olmayan kurul kararlarında (KVKK: `esas_no: ""`) "E. " satırı yazılmaz
      if (k.karar_no !== null) parcalar.push(`K. ${tekSatir(k.karar_no)}`);
      if (k.karar_tarihi !== null) parcalar.push(`T. ${k.karar_tarihi}`);
      return `Künye: ${parcalar.join(", ")} [${tekSatir(adres(k))}]`;
    }
    case "mevzuat":
      return `Künye: ${tekSatir(k.ad)} (${tekSatir(`${k.tur} ${k.mevzuat_no}`)}) [${tekSatir(adres(k))}]`;
    case "rg": {
      const mukerrer = k.mukerrer === null ? "" : ` mükerrer ${k.mukerrer}`;
      return `Künye: Resmî Gazete ${k.tarih}${mukerrer}, sıra ${k.sira} — ${tekSatir(k.baslik)} [${tekSatir(adres(k))}]`;
    }
    case "kurum_belgesi": {
      const tarih = k.tarih === null ? "" : `, T. ${k.tarih}`;
      return `Künye: ${tekSatir(k.kurum)}, ${tekSatir(k.baslik)}${tarih} [${tekSatir(adres(k))}]`;
    }
    case "resmi_veri": {
      const tarih = k.tarih === null ? "" : `, T. ${k.tarih}`;
      return `Künye: ${tekSatir(k.kurum)}, ${tekSatir(k.baslik)}${tarih} [${tekSatir(k.kimlik)}]`;
    }
    case "madde_dugumu":
      return `Künye: Madde ${k.madde_no === null ? "-" : tekSatir(k.madde_no)} — ${tekSatir(k.baslik)}`;
    default:
      return `Künye: ${k.tip}`;
  }
}

// --- başlıklar (karar olmayan belge) ---------------------------------------------------------------------------------------

const BASLIK_BASI = /^(?:(?:[0-9]{1,2}|[IVXLC]{1,6}|[A-ZÇĞİÖŞÜ])[.)]\s*)?\p{Lu}/u;

/** Büyük harfli bölüm başlığı satırı mı? 3–80 karakter, en az 3 harf, hepsi büyük harf, "ANAHTAR : değer" değil, ≤ 4 rakam. */
function baslikMi(satir: string): boolean {
  const ham = satir.trim();
  if (ham.length > 400) return false; // ayrışık (NFD) yazımda da 80 karakterlik başlık bunu aşmaz
  const t = ham.normalize("NFC");
  if (t.length < 3 || t.length > 80 || /:\s*\S/.test(t) || t !== trBuyuk(t)) return false;
  if ((t.match(/\p{L}/gu)?.length ?? 0) < 3 || (t.match(/[0-9]/g)?.length ?? 0) > 4) return false;
  return BASLIK_BASI.test(t);
}

function icindekiler(metin: string): string[] {
  const sonuc: string[] = [];
  for (const satir of metin.split(/\r?\n/)) {
    if (!baslikMi(satir)) continue;
    const baslik = tekSatir(satir).replace(/\s*:$/, "");
    if (!sonuc.includes(baslik)) sonuc.push(baslik);
    if (sonuc.length === ICINDEKILER_AZAMI) break;
  }
  return sonuc;
}

// --- maddelerinden okunan mevzuat -----------------------------------------------------------------------------------

/**
 * Maddelerinden okunacak mevzuatın künyesi; değilse `null`. Gerekçedeki `MADDE N` satırları kanunun maddeleri değildir. Mülga belge aynı maddelerin eski metinlerinin derlemesidir: numaralar birkaç kez baştan başladığı için
 * kanunun kendi maddeleri de «sıra dışı» çıkar, seçim ilgisiz maddeye kayar, içindekiler maddeye başka kanunun başlığını yazar. ÖLÇÜLDÜ (23 Aralık 2026, 22 mülga belge): 6.273 numaranın 246'sının hiçbir metni seçilemiyordu.
 */
function maddeliKunye(b: Belge, gerekce: boolean | undefined): MevzuatKunye | null {
  return b.kunye?.tip === "mevzuat" && gerekce !== true && !mulgaTuruMu(b.kunye.tur) ? b.kunye : null;
}

// --- skeleton ------------------------------------------------------------------------------------------------------

type AtifKaynagi = readonly string[] | (() => readonly string[]) | undefined;

function atifListesi(atiflar: AtifKaynagi): string[] {
  const ham = typeof atiflar === "function" ? atiflar() : atiflar;
  return (Array.isArray(ham) ? ham : [])
    .filter((a): a is string => typeof a === "string")
    .map(tekSatir)
    .filter((a) => a !== "")
    .slice(0, ATIF_AZAMI)
    .map((a) => kirp(a, ATIF_KARAKTER_AZAMI));
}

/** `yer`: gösterim sırası. `yaz(kalan)`: en çok `kalan` karakterlik satır; yazılacak bir şey yoksa ya da sığmıyorsa "". */
type IskeletSatiri = { yer: number; yaz: (kalan: number) => string };

/** Satırlar ÖNCELİK sırasıyla verilir: her biri öncekilerden kalan yere yazılır; künye asla kırpılmaz. */
function yerlestir(kunye: string, oncelikle: readonly IskeletSatiri[]): string {
  const yazilan: { yer: number; metin: string }[] = [];
  let kalan = SKELETON_TAVAN_KARAKTER - kunye.length;
  for (const { yer, yaz } of oncelikle) {
    const metin = kalan > 1 ? yaz(kalan - 1) : ""; // 1: satır sonu
    if (metin === "") continue;
    yazilan.push({ yer, metin });
    kalan -= metin.length + 1;
  }
  return [kunye, ...yazilan.sort((a, b) => a.yer - b.yer).map((x) => x.metin)].join("\n");
}

/** "Etiket: a; b; c": girdiler baştan, sığdığı kadar. */
function listeSatiri(etiket: string, girdiler: readonly string[], kalan: number): { metin: string; tam: boolean } {
  let metin = "";
  for (const x of girdiler) {
    const yeni = metin === "" ? `${etiket}: ${x}` : `${metin}; ${x}`;
    if (yeni.length > kalan) return { metin, tam: false };
    metin = yeni;
  }
  return { metin, tam: true };
}

const ICINDEKILER = "İçindekiler";
/** İçindekiler ve atıflar; yer yetmezse sondan başa kırpılır: önce atıf girdileri, sonra içindekiler girdileri. */
function baslikVeAtiflar(basliklar: readonly string[], atif: readonly string[], kalan: number): string {
  const toc = listeSatiri(ICINDEKILER, basliklar, kalan);
  const atiflar = toc.tam ? listeSatiri("Atıflar", atif, kalan - (toc.metin === "" ? 0 : toc.metin.length + 1)).metin : "";
  return [toc.metin, atiflar].filter((x) => x !== "").join("\n");
}

/** Kararın kendi sonucu; bulunamadıysa ya da kalan yere sığmıyorsa okuru metne gönderen satır. Birden çok karar notu özetten ayrı düşmez. */
function hukumSatiri(ozet: KararOzeti, kalan: number): string {
  const not = ozet.birdenCok ? `\n${BIRDEN_COK_NOTU}` : "";
  const azami = Math.min(HUKUM_OZETI_KARAKTER, kalan - HUKUM_ETIKETI.length - not.length);
  const metin = ozet.bulundu && azami >= HUKUM_EN_AZ_KARAKTER ? ozet.yaz(azami) : null;
  if (metin !== null) return HUKUM_ETIKETI + metin + not;
  const ileti = ozet.birdenCok ? HUKUM_BIRDEN_COK : HUKUM_BULUNAMADI;
  return ileti.length <= kalan ? ileti : "";
}

function kararSatirlari(ozet: KararOzeti, atif: readonly string[]): IskeletSatiri[] {
  const incelenen = ozet.incelenen === null ? "" : `İncelenen karar: ${kirp(ozet.incelenen, INCELENEN_AZAMI)}`;
  const basliklar = kararBasliklari(ozet, ICINDEKILER_AZAMI);
  const KARSI_OY = "Karşı oy var";
  let hukumYazildi = false; // alt mahkemenin hükmü, kararın kendi sonucu yazılmadan tek başına kalmaz: sonuç sanılır
  return [
    {
      yer: 1,
      yaz: (kalan) => {
        const satir = hukumSatiri(ozet, kalan);
        hukumYazildi = satir !== "";
        return satir;
      },
    },
    { yer: 2, yaz: (kalan) => (ozet.karsiOy && KARSI_OY.length <= kalan ? KARSI_OY : "") },
    { yer: 4, yaz: (kalan) => baslikVeAtiflar(basliklar, atif, kalan) },
    { yer: 3, yaz: (kalan) => (hukumYazildi && incelenen.length <= kalan ? incelenen : "") }, // yalnız yer kalırsa
  ];
}

/**
 * Karar künyesinde sonuç her zaman aranır (bulunamadıysa söylenir). Künyesiz belge ve Resmî Gazete kalemi karar metni OLABİLİR: yalnız sonuç bulunduysa ya da belgede birden çok karar
 * varsa karar gibi özetlenir. Mevzuat metninde ve resmî veride (antlaşma) hüküm özeti yazılmaz. Kurum belgesinde de yazılmaz: bülten onlarca kararı taşır, birinin sonucu bültenin sonucu sanılırdı.
 */
function kararCoz(kunye: Sonuc | null, metin: string): KararOzeti | null {
  if (kunye?.tip === "mevzuat" || kunye?.tip === "kurum_belgesi" || kunye?.tip === "resmi_veri" || metin.trim() === "") return null;
  if (kunye?.tip === "karar") return hukumCoz(metin, { tarih: kunye.karar_tarihi });
  const ozet = hukumCoz(metin);
  return ozet.bulundu || ozet.birdenCok ? ozet : null;
}

function iskeletHesapla(b: Belge, { atiflar, gerekce }: DerinlikSecenekleri): { metin: string; uyarilar: string[] } {
  const belgeMetni = typeof b.metin === "string" ? b.metin : "";
  const kunye = kunyeSatiri(b.kunye);
  const atif = atifListesi(atiflar);
  const ozet = kararCoz(b.kunye, belgeMetni);
  const maddeler = (kalan: number): string[] | null => (maddeliKunye(b, gerekce) === null ? null : mevzuatIcindekiler(eslemeNormali(belgeMetni), kalan - `${ICINDEKILER}: `.length));
  const satirlar = ozet !== null ? kararSatirlari(ozet, atif) : [{ yer: 1, yaz: (kalan: number) => baslikVeAtiflar(maddeler(kalan) ?? icindekiler(belgeMetni), atif, kalan) }];
  const metin = yerlestir(kunye, satirlar);
  return { metin, uyarilar: tokenTahmini(metin) > SKELETON_TAVAN_TOKEN ? ["skeleton_kunye_tavani_asti"] : [] };
}

function iskeletMetni(b: Belge, opts: DerinlikSecenekleri): Govde {
  const { metin, uyarilar } = iskeletHesapla(b, opts);
  return { metin, uyarilar, baglam: JSON.stringify(["skeleton", metin]) };
}

// --- extract -------------------------------------------------------------------------------------------------------

/**
 * Eşleştirme normali: NFC'ye normalleştirir ve `i`/`İ` üstündeki birleşik noktaları (U+0307) atar. `trKucuk` `i` + U+0307 çiftini `i`ye
 * indirir (turkce.ts); bu çift önceden atılmazsa küçültülmüş metin normalleşmişten kısa kalır ve pencere ofsetleri kayar. Atma NFC'yi
 * bozabilir (`i` + U+0307 + U+0301 → `i` + U+0301, bu da NFC'de `í` olur), bu yüzden değişmeyene dek yinelenir (U+0307 sayısı hiç
 * artmadığı için biter).
 */
export function eslemeNormali(s: string): string {
  let n = isaretleriSinirla(s);
  for (let onceki = ""; n !== onceki; ) {
    onceki = n;
    n = n.normalize("NFC").replace(/([iİ])\u0307+/g, "$1");
  }
  return n;
}

/**
 * `eslemeNormali` çıktısının kod noktası başına Türkçe küçük harfli hali. NFC'li bir dizgide tek bir kod noktası NFC ve `trKucuk` altında
 * tek kod noktası olarak kalır (`İ` → `i`, `I` → `ı`; başka küçültme uzunluk değiştirmez, kod noktası tek başına olduğu için `i` + U+0307
 * çifti de oluşamaz): sonuç, girdiyle AYNI UTF-16 uzunluğundadır. Bedeli: sözcük sonu `Σ` bağlamı aranmaz (`σ` olur); terimler de bu
 * yoldan geçtiği için eşleşme tutarlı kalır.
 */
export function eslemeKatlanmis(n: string): string {
  let k = "";
  for (const c of n) k += trKucuk(c);
  return k;
}

function sorguTerimleri(sorgu: unknown): string[] {
  if (typeof sorgu !== "string") return [];
  const terimler: string[] = [];
  for (const ham of eslemeKatlanmis(eslemeNormali(sorgu)).split(/\s+/)) {
    const terim = ham.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if ([...terim].length >= 2 && !terimler.includes(terim)) terimler.push(terim);
  }
  return terimler;
}

type Paragraf = { metin: string; gorus: AyriGorus | undefined };
/** Boş satırla ayrılmış paragraflar; boş satır yoksa her satır bir paragraftır. Sahibi ortasında değişen paragraf orada bölünür. */
function paragraflaraBol(metin: string, gorusler: readonly AyriGorus[]): Paragraf[] {
  const bosSatir = /\r?\n[ \t]*\r?\n/;
  const ayrac = bosSatir.test(metin.trim()) ? bosSatir : /\r?\n/;
  const bol = (parca: string, gorus?: AyriGorus): Paragraf[] => parca.split(ayrac).flatMap((p) => (p.trim() === "" ? [] : [{ metin: p.trim(), gorus }]));
  let bas = 0;
  const c = gorusler.flatMap((g) => {
    const once = metin.slice(bas, g.bas);
    bas = g.son;
    return [...bol(once), ...bol(metin.slice(g.bas, g.son), g)];
  });
  return [...c, ...bol(metin.slice(bas))];
}

/**
 * Bütçeden uzun tek paragraf için ilk eşleşmenin çevresinden pencere: en çok `azami` karakter ("…" işaretleri dahil).
 * `n` = `eslemeNormali(paragraf)`, `k` = `eslemeKatlanmis(n)`: ikisi AYNI UTF-16 uzunluğundadır (yapı gereği), bu yüzden `k` içinde bulunan
 * ofsetler `n` içinde de aynı yeri gösterir. Çıktı `n`den kesilir (paragraftaki `i`/`İ` üstü birleşik noktalar çıktıda yoktur).
 */
function paragrafPenceresi(n: string, k: string, terimler: readonly string[], azami: number): string {
  const eslesmeler = terimler.map((t) => ({ i: k.indexOf(t), uzunluk: t.length })).filter((e) => e.i >= 0);
  return pencere(n, eslesmeler.reduce((en, e) => (e.i < en.i ? e : en)), azami);
}

/** Mevzuatın sorguyla ilgili maddeleri (`mevzuat-derinlik.ts`); metinde madde yoksa ya da sorgu hiçbirinde geçmiyorsa `null`. */
function maddeOzutMetni(b: Belge, ad: string, sorgu: string): Govde | null {
  const n = eslemeNormali(typeof b.metin === "string" ? b.metin : "");
  const s = maddeOzutu(n, trKucuk(n), sorgu, ad, EXTRACT_TAVAN_KARAKTER); // |trKucuk(n)| = |n|: `i` + U+0307 çifti atılmış
  const notlar = s === null || s.adsiz === 0 ? [] : [`özüte sığmayan ${s.adsiz} ilgili madde daha var, adları da yazılmadı: görmek için sorguyu daraltın`];
  return s === null ? null : { metin: s.metin, uyarilar: s.kirpildi ? ["extract_paragraf_kirpildi"] : [], notlar, baglam: JSON.stringify(["extract", "madde", s.metin]), secim: { madde: s.madde, ...(s.ekte ? { ekte: true } : {}), ...(s.ayniAdli === null ? {} : { ayniAdli: s.ayniAdli }) } };
}

/** Maddelerinden seçilecek belgenin adı: mevzuat ve antlaşma; öbürlerinde `null`. */
const maddeliAd = (b: Belge, gerekce: boolean | undefined): string | null => maddeliKunye(b, gerekce)?.ad ?? (b.kunye?.tip === "resmi_veri" && b.kunye.veri_turu === "uluslararasi_belge" ? b.kunye.baslik : null);

/**
 * Resmî veride numarasıyla anılan madde bütün verilir: PDF metninde boş satır yoktur, paragraf kuralı maddenin yalnız sözün geçtiği satırlarını verirdi; tek haneli numara ise terim bile değildir. Hiçbiri yoksa sorgunun kalanı
 * aranır, başka madde onun yerine geçmez. Öbür belgelerde numara sorgunun sıradan bir sözüdür.
 */
function ozutMetni(b: Belge, opts: DerinlikSecenekleri): Govde {
  if (b.kunye?.tip === "resmi_veri" && b.kunye.kaynak === AB_HUKUKU) {
    const { metin, notlar, uyarilar } = abOzutu(b.metin, opts.sorgu ?? ""); // İngilizce metin, kendi bölüm işaretleriyle: Türkçe madde kuralları uymaz
    return { metin, uyarilar, baglam: JSON.stringify(["extract", "ab", metin]), secim: { bolumNotu: notlar } };
  }
  const { maddeler, kalan } = sorgudakiMaddeler(b.kunye?.tip === "resmi_veri" ? (opts.sorgu ?? "") : "");
  if (maddeler.length === 0) return sozlerinOzutu(b, opts);
  const belgeMetni = typeof b.metin === "string" ? b.metin : "";
  const { basliklar } = maddeDizini(belgeMetni, true); // antlaşmanın başlığı yalnız `Madde 6`dır; ekteki protokolde numaralar baştan başlar
  const numarayla: Required<MaddeSecimi>["numarayla"] = { bulunan: [], olmayan: [], yinelenen: [] };
  const metinler: string[] = [];
  for (const madde of maddeler) {
    const no = maddeNoYaz(madde);
    const s = maddeAyiklaDetay(belgeMetni, no, true);
    (s.tur === "bulundu" ? numarayla.bulunan : numarayla.olmayan).push(no);
    if (s.tur !== "bulundu") continue;
    metinler.push(s.metin);
    const sayi = basliklar.filter((x) => x.araliklar.some((a) => maddeNoTam(a.ilk, madde))).length;
    if (sayi > 1) numarayla.yinelenen.push({ no, sayi });
  }
  if (metinler.length === 0) {
    const govde = sozlerinOzutu(b, { ...opts, sorgu: kalan }, "extract_eslesme_yok");
    return { ...govde, secim: { ...govde.secim, numarayla } };
  }
  const metin = metinler.join("\n\n");
  return { metin, uyarilar: [], baglam: JSON.stringify(["extract", "numara", metin]), secim: { numarayla } };
}

/** `terimsiz`: sorguda aranacak söz yoksa düşen uyarı. */
function sozlerinOzutu(b: Belge, opts: DerinlikSecenekleri, terimsiz = "extract_sorgusuz"): Govde {
  const { sorgu, gerekce } = opts;
  const terimler = sorguTerimleri(sorgu);
  /** Skeleton'a düşülürse iskelet metni de bağa girer; bağ extract'a özgü kalır (skeleton imleci extract'a uymaz). */
  const iskeleteDus = (uyari: string): Govde => {
    const { metin, uyarilar } = iskeletHesapla(b, opts);
    ekle(uyarilar, uyari);
    return { metin, uyarilar, baglam: JSON.stringify(["extract", [...terimler].sort(), metin]) };
  };
  if (terimler.length === 0) return iskeleteDus(terimsiz);

  const ad = maddeliAd(b, gerekce);
  const maddeler = ad === null ? null : maddeOzutMetni(b, ad, sorgu!);
  if (maddeler !== null) return maddeler;

  /** `disarida`: uzun paragrafın verilmeyen yerinde de eşleşme var. */
  type Birim = { sira: number; metin: string; skor: number; kirpildi: boolean; disarida: boolean; gorus: AyriGorus | undefined };
  const birimler: Birim[] = [];
  const { metin: belgeMetni, gorusler, not: gorusNotu } = metniOku(b);
  paragraflaraBol(belgeMetni, gorusler).forEach(({ metin: p, gorus }, sira) => {
    const n = eslemeNormali(p);
    const k = eslemeKatlanmis(n); // |k| = |n|: pencere ofsetleri iki dizgede aynı yeri gösterir
    const skor = terimler.filter((t) => k.includes(t)).length;
    if (skor === 0) return;
    const etiket = gorus == null || gorus.ad === null ? "" : `[${gorus.ad}] `;
    const azami = EXTRACT_TAVAN_KARAKTER - etiket.length;
    const kirpildi = p.length > azami;
    const verilen = kirpildi ? paragrafPenceresi(n, k, terimler, azami) : p;
    const verilenK = kirpildi ? eslemeKatlanmis(eslemeNormali(verilen)) : k;
    birimler.push({ sira, metin: etiket + verilen, skor, kirpildi, disarida: kirpildi && terimler.some((t) => k.split(t).length > verilenK.split(t).length), gorus });
  });

  if (birimler.length === 0) return iskeleteDus("extract_eslesme_yok");

  // Çok terim eşleşen önce; eşitlikte belgede önce gelen. Sığmayan paragraf atlanır, sonrakiler denenir. `secilen` belgedeki sırayla durur.
  const aralik = (once: Birim | undefined, sonra: Birim | undefined): string => (once === undefined || sonra === undefined ? "" : sonra.sira === once.sira + 1 ? "\n\n" : ATLAMA);
  const secilen: Birim[] = [];
  let boy = 0;
  for (const birim of [...birimler].sort((x, y) => y.skor - x.skor || x.sira - y.sira)) {
    if (boy + birim.metin.length - 3 > EXTRACT_TAVAN_KARAKTER) continue; // en az bu kadar uzar: "[…]"in yerine giren paragraf 7 karakterlik aralığı 4'e indirir
    const yer = secilen.findLastIndex((x) => x.sira < birim.sira) + 1;
    const [once, sonra] = [secilen[yer - 1], secilen[yer]];
    const yeniBoy = boy + birim.metin.length + aralik(once, birim).length + aralik(birim, sonra).length - aralik(once, sonra).length;
    if (yeniBoy > EXTRACT_TAVAN_KARAKTER) continue;
    secilen.splice(yer, 0, birim);
    boy = yeniBoy;
  }
  const metin = secilen.map((x, i) => aralik(secilen[i - 1], x) + x.metin).join("");
  const adlar = [...new Set(secilen.flatMap((x) => x.gorus?.ad ?? []))];
  const ayrilamadi = secilen.some((x) => x.gorus?.ad === null);
  const kendiSozu = secilen.some((x) => x.gorus === undefined && kendiSozuMu(x.metin));
  const kusku = ayrilamadi ? YERI_AYRILAMADI : (gorusNotu ?? (kendiSozu ? KENDI_SOZU_OLABILIR : null));
  const eksik = secilen.length < birimler.length;
  const disarida = secilen.some((x) => x.disarida);
  const tamami = opts.tamami ?? "tamamı için depth: full";
  return {
    metin,
    uyarilar: [...(secilen.some((s) => s.kirpildi) ? ["extract_paragraf_kirpildi"] : []), ...(eksik || disarida ? ["extract_kesildi"] : []), ...(adlar.length > 0 || kusku !== null ? ["karsi_oy_paragrafi"] : [])],
    notlar: [
      ...(eksik ? [`sorgudaki sözlerden en az biri geçen ${birimler.length} paragraftan ${secilen.length} tanesi verildi; ${tamami}`] : []),
      ...(disarida ? [`uzun paragrafın yalnız bir bölümü verildi; ${tamami}`] : []),
      ...(adlar.length === 0 ? [] : [`${adlar.map((ad) => `[${ad}]`).join(", ")} ile başlayan paragraf ${GORUSU_DEGIL}`]),
      ...(kusku === null ? [] : [kusku]),
    ],
    baglam: JSON.stringify(["extract", [...terimler].sort(), metin]),
  };
}

/** Belgede bitişik olmayan iki paragrafın arası: peş peşe dursalardı tek parça alıntı gibi kopyalanırlardı. */
const ATLAMA = "\n\n[…]\n\n";

/** Belgenin metni ve kararsa çoğunluğa ait olmayan yerleri. Künyesiz belge ve Resmî Gazete kalemi karar metni olabilir; öbür belgelerde aranmaz. Görüşü olan metin arındırılmış verilir (`arindir`). */
function metniOku({ kunye, metin }: Belge): { metin: string; gorusler: AyriGorus[]; not: string | null } {
  if (typeof metin !== "string") return { metin: "", gorusler: [], not: null };
  if (kunye !== null && kunye.tip !== "karar" && kunye.tip !== "rg") return { metin, gorusler: [], not: null };
  const arinmis = arindir(metin);
  const { gorusler, not } = gorusleriOku(arinmis, kunye?.tip === "karar" ? kunye.karar_tarihi : null);
  return { metin: gorusler.length > 0 ? arinmis : metin, gorusler, not };
}

/**
 * `full`ün devam sayfası bir görüşün ortasından başlıyorsa okur başlığını görmez: sayfanın ilk sözünün kimin olduğu söylenir. `ofset` ham metnin yeridir, görüşlerinki arındırılmış metnin.
 */
function sayfaBasiNotu(b: Belge, ofset: number): string | null {
  const { metin, gorusler, not } = metniOku(b);
  const kusku = "kararda karşı oy var ama yeri ayrılamadı; bu sayfanın başı karşı oydan olabilir: önceki sayfaya bakın";
  if (gorusler.length === 0) return not === YERI_AYRILAMADI ? kusku : null;
  const bas = arindir(b.metin.slice(0, ofset)).length;
  const gorus = gorusler.find((g) => g.bas < bas && metin.slice(bas, g.son).trim() !== "");
  if (gorus === undefined) return null;
  return gorus.ad === null ? kusku : `bu sayfa kararın «${gorus.ad}» bölümünün ortasından başlıyor: sayfanın ilk sözleri ${GORUSU_DEGIL}`;
}

// --- imleç ---------------------------------------------------------------------------------------------------------

const BAG_KALIBI = /^[0-9a-f]{16}$/;

/** 64 bitlik FNV-1a, UTF-8 baytları üzerinde; 16 haneli küçük harfli onaltılı. Kriptografik değildir (bkz. "İstek bağı"). Bilinen yanıt testi için dışa açıktır. */
export function istekBagi(baglam: string): string {
  const ASAL = 0x100000001b3n;
  const MASKE = 0xffffffffffffffffn;
  let h = 0xcbf29ce484222325n;
  for (const bayt of new TextEncoder().encode(baglam)) h = ((h ^ BigInt(bayt)) * ASAL) & MASKE;
  return h.toString(16).padStart(16, "0");
}

function imlecKodla(ofset: number, sha: string, bag: string): string {
  const bayt = new TextEncoder().encode(JSON.stringify({ ofset, sha, b: bag }));
  let ikili = "";
  for (const b of bayt) ikili += String.fromCharCode(b);
  return btoa(ikili).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function imlecCoz(imlec: unknown): { ofset: number; sha: string; b: string } {
  const gecersiz = (neden: string) => new DerinlikHatasi("devam_imleci_gecersiz", neden);
  if (typeof imlec !== "string" || imlec === "") throw gecersiz("imleç boş ya da dize değil");
  if (imlec.length > IMLEC_AZAMI_KARAKTER || !/^[A-Za-z0-9_-]+$/.test(imlec)) throw gecersiz("imleç base64url değil");
  let nesne: unknown;
  try {
    const ikili = atob(imlec.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (imlec.length % 4)) % 4));
    const bayt = Uint8Array.from(ikili, (c) => c.charCodeAt(0));
    nesne = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bayt));
  } catch {
    throw gecersiz("imleç çözülemedi");
  }
  if (typeof nesne !== "object" || nesne === null || Array.isArray(nesne)) throw gecersiz("imleç bir nesne değil");
  const o = nesne as Record<string, unknown>;
  const anahtarlar = Object.keys(o);
  if (anahtarlar.length !== 3 || !["ofset", "sha", "b"].every((a) => Object.hasOwn(o, a))) throw gecersiz("imleç tam olarak ofset, sha ve b içerir");
  if (typeof o.ofset !== "number" || !Number.isInteger(o.ofset) || o.ofset < 0) throw gecersiz("ofset negatif olmayan tamsayı olmalı");
  if (typeof o.sha !== "string" || !SHA256_KALIBI.test(o.sha)) throw gecersiz("sha 64 küçük harfli onaltılı hane olmalı");
  if (typeof o.b !== "string" || !BAG_KALIBI.test(o.b)) throw gecersiz("b 16 küçük harfli onaltılı hane olmalı");
  return { ofset: o.ofset, sha: o.sha, b: o.b };
}

/**
 * `devam_imleci`nin işaret ettiği belge özeti (`sha`); imleç geçersizse `null` (hata FIRLATMAZ: geçersiz imleç hatasını `derinlikUygula` verir). Kapı (`karar_getir`) bunu, devam isteğini
 * imlecin üretildiği metin kopyasına (canlı, sıcak ya da soğuk) yönlendirmek için okur: aynı kararın kopyaları farklı `ham_sha256` taşıyabilir (Görev 12a düzeltme turu 1, I1).
 */
export function imlecShasi(imlec: unknown): string | null {
  try {
    return imlecCoz(imlec).sha;
  } catch {
    return null;
  }
}

function maxTokensDenetle(max: unknown): number | undefined {
  if (max === undefined) return undefined;
  if (typeof max !== "number" || !Number.isInteger(max) || max < 1) {
    throw new DerinlikHatasi("max_tokens_gecersiz", "max_tokens pozitif tamsayı olmalı");
  }
  return max;
}

// --- sayfalama -----------------------------------------------------------------------------------------------------

/** `[baslangic, baslangic + butce]` aralığında kesim noktası: paragraf sonu, yoksa boşluk, yoksa sert kesim (bkz. dosya başı). */
function kesimNoktasi(metin: string, baslangic: number, butce: number): number {
  let son = baslangic + butce;
  if (vekilCiftiOrtasi(metin, son)) son--;
  const enAz = baslangic + Math.ceil(butce * KESIM_KORUMA_ORANI);
  const paragraf = metin.lastIndexOf("\n\n", son - 2);
  if (paragraf >= 0 && paragraf + 2 >= enAz) return paragraf + 2;
  for (let c = son; c >= enAz; c--) {
    if (/\s/.test(metin[c - 1]!)) return c;
  }
  return son;
}

// --- giriş noktası -------------------------------------------------------------------------------------------------

/**
 * Belgeyi `d` derinliğinde okur ve gerekirse `max_tokens` bütçesine göre sayfalar (bkz. dosya başı). Belgeyi değiştirmez.
 * `token_tahmini` döndürülen parçanın tahminidir. `devam_imleci` yalnız metin kesildiyse döner.
 *
 * @throws DerinlikHatasi `max_tokens` ya da `devam_imleci` geçersizse; RangeError `d` kayıtsızsa.
 */
export function derinlikUygula(b: Belge, d: Derinlik, opts: DerinlikSecenekleri = {}): DerinlikSonucu {
  const maxTokens = maxTokensDenetle(opts.max_tokens);

  let govde: Govde;
  switch (d) {
    case "skeleton":
      govde = iskeletMetni(b, opts);
      break;
    case "extract":
      govde = ozutMetni(b, opts);
      break;
    case "full":
      govde = { metin: typeof b.metin === "string" ? b.metin : "", uyarilar: [], baglam: JSON.stringify(["full"]) };
      break;
    default:
      throw new RangeError(`bilinmeyen derinlik: ${String(d)}`);
  }
  const { metin } = govde;
  const uyarilar = [...govde.uyarilar];
  const notlar = [...(govde.notlar ?? [])];
  const secim = govde.secim ?? {};

  const sha = typeof b.ham_sha256 === "string" && SHA256_KALIBI.test(b.ham_sha256) ? b.ham_sha256 : null;
  const bag = istekBagi(govde.baglam);
  let baslangic = 0;
  if (opts.devam_imleci !== undefined) {
    const imlec = imlecCoz(opts.devam_imleci);
    if (sha === null || imlec.sha !== sha) {
      throw new DerinlikHatasi("devam_imleci_baska_belge", "imleç bu belgeye ait değil");
    }
    if (imlec.b !== bag) {
      throw new DerinlikHatasi("devam_imleci_baska_istek", "imleç farklı bir derinlik, sorgu, atıf listesi ya da eski sürümle üretildi");
    }
    if (imlec.ofset > metin.length || vekilCiftiOrtasi(metin, imlec.ofset)) {
      throw new DerinlikHatasi("devam_imleci_gecersiz", "ofset metnin dışında ya da bir karakterin ortasında");
    }
    baslangic = imlec.ofset;
    const not = d === "full" && baslangic > 0 ? sayfaBasiNotu(b, baslangic) : null;
    if (not !== null) {
      ekle(uyarilar, "karsi_oy_paragrafi");
      notlar.push(not);
    }
  }

  const karakter = maxTokens === undefined ? Number.POSITIVE_INFINITY : Math.floor(maxTokens * KARAKTER_BASINA_TOKEN);
  const butce = opts.json_azami === undefined ? karakter : jsonaSigan(metin, baslangic, karakter, opts.json_azami);
  if (metin.length - baslangic <= butce) {
    const parca = metin.slice(baslangic);
    return { metin: parca, token_tahmini: tokenTahmini(parca), uyarilar, notlar, ...secim, ...(baslangic === 0 ? {} : { aralik: { bas: baslangic + 1, son: metin.length, toplam: metin.length } }) };
  }

  const kesim = kesimNoktasi(metin, baslangic, butce);
  const parca = metin.slice(baslangic, kesim);
  const aralik = { bas: baslangic + 1, son: kesim, toplam: metin.length };
  if (sha === null) {
    ekle(uyarilar, "devam_imleci_verilemedi");
    return { metin: parca, token_tahmini: tokenTahmini(parca), uyarilar, notlar, ...secim, aralik };
  }
  return { metin: parca, token_tahmini: tokenTahmini(parca), devam_imleci: imlecKodla(kesim, sha, bag), uyarilar, notlar, ...secim, aralik };
}
