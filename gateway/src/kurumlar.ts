// Listesi canlı okunan kurumlar (Tur 13 ve 17). Uyarlayıcı, önbellek ve araçlar AYNI kimlik ayrıştırmasını kullansın diye tek yerdedir. Saf modül: ağ, KV ve manifest yok.
//
// Kabul edilen `karar_id` biçimleri (KVKK'nınkiler `kurul-kvkk.ts`tedir; kurumun numara biçimi `SAYI_KALIPLARI`ndadır):
//   374   374 sayılı   2026/92   2026-92   26-32/939-397   26-32-939-397     (numara)
//   169 sayılı genelge   5/2 no'lu genelge   Karar No: 2026/907              (numara ve belgenin adı; ilk üç kurum dışında, `BELGE_ADI`)
//   E. 2026/115 K. 2026/40                                                   (tam künye: karar numarası okunur; yalnız TBB, `tamKunye`)
//   reklam:374   spk:2026-92   rekabet:26-32-939-397                         (künye kimliği)
//   tr://kurul/reklam/374                                                    (tr:// adresi)
//   https://www.rekabet.gov.tr/Karar?kararId=<uuid>   rekabet:k<uuid>        (numarası okunamayan Rekabet kararı: adresi bilinir, numarası bilinmez)
//   A002.Y.001   Bursa'nın i00.y.001 kodlu yönetmeliği                       (belge kodu; yalnız Bursa Belediyesi, `belgeKodu`. `tr://` adresi kodun `İ`, `Ö` harfini yazmaz: `KOD_ADRESI`)
//   hsk:b<parça>   tr://kurul/hsk/b<parça>                                   (numarasız belge: kimliği adresinden okunur, adresi kimliğinden KURULAMAZ, listeden bulunur)

import { normalMetin } from "./arsiv/normal";
import type { Sonuc } from "./tipler";
import { ayristir, kurulUri } from "./tr-uri";
import { trBuyuk, trKucuk } from "./turkce";

/** Adlar yalnız harftir: `toplu/coz.ts` kimliğin önekini öyle okur. */
export const LISTE_KURUMLARI = ["reklam", "rekabet", "spk", "rtuk", "tbb", "hsk", "csgb", "cigm", "higm", "arabuluculuk", "bilirkisilik", "yuksekogretim", "tihek", "kgk", "bedk",
  "bursabelediye",
  "kayseribelediye",
  "gaziantepbelediye",
  "denizlibelediye",
  "sanliurfavalilik",
  "mersinvalilik",
  "giresunvalilik",
  "btk",
  "sayistay",
  "tcmb",
  "bddk",
] as const;
export type ListeKurumu = (typeof LISTE_KURUMLARI)[number];

export function listeKurumuMu(kurum: string): kurum is ListeKurumu {
  return (LISTE_KURUMLARI as readonly string[]).includes(kurum);
}

/** Belgesi bülten olan kurum mu: tek karar değil, onlarca kararı taşıyan PDF. */
export const bultenKurumuMu = (kurum: string): boolean => kurum === "reklam" || kurum === "spk";

/** Kurumun taşıdığı belgenin sınıfı (`tur` süzgeci). */
export const BELGE_SINIFLARI = ["karar", "genelge", "tarife", "rehber", "duyuru", "yonetmelik", "genel_emir", "teblig"] as const;
export type BelgeSinifi = (typeof BELGE_SINIFLARI)[number];
const SINIF_ADLARI: Readonly<Partial<Record<BelgeSinifi, string>>> = { yonetmelik: "yönetmelik", genel_emir: "genel emir", teblig: "tebliğ" };
/** Türün nottaki yazılışı. */
export const sinifAdi = (sinif: BelgeSinifi): string => SINIF_ADLARI[sinif] ?? sinif;

/**
 * Sayfa `bas` sözünde bölünür, parça `son`a (yoksa sonraki `bas`a) kadardır; içinde `iceren` geçen ve `icermeyen` geçmeyen parça bir satırdır. Sözler düz metindir, harf büyüklüğüne bakılmaz: düzenli ifade olmadığından
 * süre, bozuk sayfada da sayfanın boyuyla doğru orantılıdır. Bağlantıya bakan söz yazılmaz (bozuk bağlantılı satır sayılmazdı). Bir satırın bütün bağlantıları `bas`ın aynı yanında olmalıdır; yorumdaki satır da sayılır.
 * Satırında birden çok belge olan listede sayaç yazılmaz: uyuşmazlık uyarısı sürekli olurdu.
 * `alan_bas` yazılıysa yalnız ondan `alan_son`a (`null`: sayfanın sonuna) kadar sayılır; alan birden çok kez açılabilir, sayfada hiç yoksa satır sayılmaz. O zaman `iceren` ve `icermeyen` parçanın yazısına bakar: etiket, boşluk ve `&nbsp;` tek
 * boşluktur. Alansız sayaçta etiket sözü böler; harfin ardındaki boşluk ve `&nbsp;` tek boşluktur, rakamın ardındaki olduğu gibi kalır (`ankara_bim` yinelenen satırı `2021&nbsp;Faaliyet Raporu` yazımından tanır). `bas`ın
 * içindeki boşluk iki sayaçta da böyledir: `Yılı&nbsp;Faaliyet Raporu` da sayılır.
 */
export type SatirSayaci = { bas: string; son: string | null; iceren: string | null; icermeyen: string | null; alan_bas?: string | null; alan_son?: string | null };

/** Manifestin `genel_adaptor` bloğu. Aynı alanlar `kaynak-manifest.schema.json` (`ListeBelgeAyari`) ve `manifest.py`dedir; biçimi ve alanlar arası kuralları orada denetlenir. */
export type ListeBelgeAyari = {
  tur: "liste_belge";
  /** Künyede yazılan kurum adı. */
  kurum: string;
  /** Araç açıklamasındaki kısa ad (en çok 60 karakter). */
  tanim: string;
  /** Künyenin `tur` alanı; kurumdan kuruma ayrıdır. Yalnız `tip: resmi_veri` iken yazılmaz. */
  belge_turu?: string | null;
  /** Künyenin biçimi: tek karar mı, başka bir belge mi. `resmi_veri`: kaynak kurum değildir, `resmi_veri` aracı okur (`resmi-veri/kaynaklar.ts`). */
  tip: "karar" | "kurum_belgesi" | "resmi_veri";
  /** `null`: belge `BELGE_SINIFLARI`nın hiçbirine girmez. */
  sinif: BelgeSinifi | null;
  /** Künyenin başlığı; `{sayi}`, `{konu}` ve `{metin}`den (bağlantının metni) en az birini taşır. */
  baslik: string;
  /** Liste sayfası; `{yil}` taşıyabilir. */
  adres: string;
  /** Göreli bağlantıların çözüldüğü adres, `adres`in ana makinesinde. Yokluğu `null`dır: sayfanın kendi adresi. */
  taban?: string | null;
  sayfa_parametresi: string | null;
  /** Bir sayfadaki satır sayısı; `null`: liste tek sayfadır. */
  sayfa_satiri: number | null;
  /** Satırı başlatan belge bağlantısının kalıbı. */
  baglanti: string;
  /** Belgelerin durduğu öbür ana makineler, tam adla (`https`, varsayılan port); hepsi `izinli_hostlar`da da yazar. Yokluğu `null`dır: belge listenin ana makinesindedir. */
  belge_ana_makineleri?: string[] | null;
  /** Listenin KENDİ ana makinesine `http://` ile yazılmış bağlantı `https://` okunur. */
  http_duzelt?: boolean | null;
  /** Satırın metni (önündeki yazı ve bağlantının metni) bu kalıba uymuyorsa belge listeye girmez: sayfada başka belgeler de vardır. `null`: hepsi girer. */
  alinan: string | null;
  /** `alinan`a uymayan ama bağlantısının metni (boşsa hemen önündeki yazı) buna uyan belge, yazımı değişmiş bir satır sayılır: uyarı düşer. Yokluğu `null`dır: uymayan belge sessizce atlanır. En çok 200 karakter. */
  benzeri?: string | null;
  /** Listenin satırlarını bağlantıdan BAĞIMSIZ sayar: sayılan satır verilen belgeden çoksa fark söylenir (`AramaSonucu.okunamayan_satir`), azsa sayaç sayfaya uymuyordur (`satir_sayaci_uyusmuyor`). Yokluğu `null`dır. */
  satir_sayaci?: SatirSayaci | null;
  /** Numarasız belgenin kimliği: ADRESTEN tek grupla okunur. İkisi de yoksa (`kimlik_dosya_adindan`) kurumun her belgesi numaralıdır. */
  kimlik_kalibi: string | null;
  /** Numarasız belgenin kimliği dosya adından üretilir (`dosyaKimligi`). `kimlik_kalibi` ile birlikte olmaz. */
  kimlik_dosya_adindan?: boolean | null;
  /** Numaranın bittiği yerden bağlantıya en çok karakter (1–3000). */
  numara_uzakligi: number;
  /**
   * Satırın METNİNDEN okunan alanların kalıpları (dosya adından okunmaz). Birden çok grup `-` ile birleşir; `null`: liste o alanı yazmaz. `esas` yalnız `sayi` kalıbının eşleştiği bölümde aranır, `tarih` de önce orada:
   * konusu başka kararı anan listede `sayi` satırın bütün başlık alanını kapsar.
   */
  alanlar: { sayi: string | null; esas: string | null; tarih: string | null; konu: string | null };
  /** Sitenin arama alanlarının adları; `null`: site aramasızdır (alanda `null`: o aramayı yapmaz). `sabit`: aramayla hep giden alanlar. */
  arama: { yontem: "get" | "post"; metin: string; baslik: string | null; sayi: string | null; sabit: Record<string, string> } | null;
  metin: "tam" | "izinli_bolumler" | "yok";
  izinli_basliklar: string[];
  /** HTML belgenin gövdesi sayfanın bu iki işaretinin arasındadır; `null`: belge bir dosyadır. `son` bir kapanış etiketiyse (`</div>`) `bas`ın açtığı öğenin kapanışıdır, içte aynı öğe açılabilir. Adresi dosya adıyla (`.pdf`) biten belge iki hâlde de dosyadır. */
  belge: { bas: string; son: string } | null;
  /** Kurumun her yanıtına yazılan not (en çok 300 karakter). */
  sabit_not: string | null;
};

/** Belgede «Hizmete Özel» ya da benzeri bir gizlilik sözü yazdığı için metnin verilmediğini söyleyen hata ayrıntısı (`kaynak/gizlilik.ts`, `kurum-getir.ts`). */
export const HIZMETE_OZEL = "hizmete_ozel";
/** Damga görülmedi ama görülemeyebilirdi de: bir sayfa resim ya da üst bilgi okunamıyor. */
export const DAMGA_GORULEMEZ = "damga_gorulemez";

/** Kaynağın manifestteki `liste_belge` ayarı; manifest ya da blok yoksa `null`. */
export function listeAyari(kurum: string, manifestler: { kaynaklar: Record<string, unknown> }): ListeBelgeAyari | null {
  const manifest = manifestler.kaynaklar[kurum] as { genel_adaptor?: ListeBelgeAyari | null } | null | undefined;
  const ayar = manifest?.genel_adaptor;
  return ayar?.tur === "liste_belge" ? ayar : null;
}

/** `sayi` kurumun yazdığı biçimdedir (`2026/92`). `adres` yalnız numarasız Rekabet kararında doludur; öbür numarasız belgede ikisi de `null`dır, adres listeden `kimlik`le bulunur. */
export type KurumKimligi = { kurum: ListeKurumu; kimlik: string; sayi: string | null; adres: string | null };

/** Genelge numarası: tek sayı ya da `5/2`, `2026/2`. */
const GENELGE_SAYISI = /^([1-9][0-9]{0,3})(?:\s*[/-]\s*0*([1-9][0-9]{0,2}))?$/;
/** Genel emir numarası: `2026/4`, `2026-04`. */
const EMIR_SAYISI = /^((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,2})$/;
/**
 * Yakalanan parçalardan ilki `/`, sonrakiler `-` ile birleşince kurumun yazdığı numara çıkar (`2026/45-5`: toplantı ve karar); kimlikte ve adreste `/` yerine `-` durur. Ayracın iki yanında boşluk olabilir
 * (KVKK'daki gibi: `2026 / 92`). `null`: kurumun belgeleri numarasızdır.
 */
const SAYI_KALIPLARI: Record<ListeKurumu, RegExp | null> = {
  reklam: /^([1-9][0-9]{0,3})$/,
  spk: /^((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,3})$/,
  rekabet: /^([0-9]{2}-[0-9]{1,3})\s*[/-]\s*([0-9]{1,5}-[0-9]{1,5})$/,
  rtuk: /^((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,2})\s*-\s*0*([1-9][0-9]{0,2})$/,
  tbb: /^((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,4})$/,
  hsk: null,
  csgb: /^((?:19|20)[0-9]{2}\s*-\s*(?:19|20)[0-9]{2})$/, // dönem: iki yıl arasında `/` yazılmaz
  cigm: GENELGE_SAYISI,
  higm: GENELGE_SAYISI,
  arabuluculuk: /^((?:19|20)[0-9]{2})$/,
  bilirkisilik: GENELGE_SAYISI,
  yuksekogretim: null,
  tihek: /^((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,4})$/,
  kgk: null,
  bedk: null,
  bursabelediye: /^([A-ZÇĞİÖŞÜ0-9]{2,6}\.Y\.[0-9]{3})$/,
  kayseribelediye: null,
  gaziantepbelediye: null,
  denizlibelediye: null,
  sanliurfavalilik: EMIR_SAYISI,
  mersinvalilik: EMIR_SAYISI,
  giresunvalilik: EMIR_SAYISI,
  // karar numarası daireden daireye yinelenir; künye kimliği sitenin satır kimliğidir (`SAYISTAY_KARARI`)
  sayistay: /^([1-9][0-9]{0,5})$/,
  // `2026/DK-YED/289`: yıl, karar türü, daire kısaltması (eski kararlarda sayı), sıra
  btk: /^((?:19|20)[0-9]{2})\s*[/-]\s*([DİIY]K)\s*-\s*([A-ZÇĞİÖŞÜ]{2,5}|[0-9]{1,3})\s*[/-]\s*0*([1-9][0-9]{0,4})$/,
  tcmb: null,
  // Kurul kararı numarası; belge kimliği numara değil belge numarasıdır (`BDDK_BELGESI`): numara her belgede yazmaz ve yinelenebilir
  bddk: /^([1-9][0-9]{0,4})$/,
};
/** Numarasız belgesi de olan kurumlar (manifestlerinde `kimlik_kalibi` ya da `kimlik_dosya_adindan` dolu olanlar; eşitliği test denetler). Kimlik `b` ve adresten okunan parçadır: `b` numarayla karışmasın diyedir. */
const NUMARASIZ_BELGELI: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["hsk", "higm", "yuksekogretim", "kgk", "bedk",
  "kayseribelediye",
  "gaziantepbelediye",
  "denizlibelediye",
  "sanliurfavalilik",
  "mersinvalilik",
  "giresunvalilik",
  "tcmb",
  "bddk", // mevzuat.gov.tr'ye bağlanan satır
]);
/** Liste sayfası yalnız en yeni belgeleri gösteren kurumlar: orada çıkmayan belgeye «yok» denmez. */
export const LISTESI_KISMI: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["kgk", "sanliurfavalilik"]);
const NUMARASIZ_KIMLIK = /^b[a-z0-9-]{10,64}$/;
/** Bursa'nın `tr://` adresinde belge kodu: `İ` ile `I`, `Ö` ile `O` ayırt edilmez, koda geri çevrilemez. Belge listede adresiyle bulunur (`kurum-getir.ts: istenenMi`). */
const KOD_ADRESI = /^[a-z0-9]{2,6}-y-[0-9]{3}$/;
const SAYILI_EKI = /\ssay[ıiIİ]l[ıiIİ]$/i;
/** Numaranın yanında yazılabilen belge adı (`169 sayılı genelge`, `K. 2026/907`). Tur 13'ün kurumlarında yoktur: onların numarası yalnız `SAYILI_EKI` ile okunur. */
const BELGE_ADI: Readonly<Partial<Record<ListeKurumu, string>>> = {
  rtuk: "karar[ıiİ]?",
  tbb: "karar[ıiİ]?|k\\.?",
  cigm: "genelge(?:s[ıiİ])?",
  higm: "genelge(?:s[ıiİ])?",
  arabuluculuk: "(?:y[ıiİ]l[ıiİ] )?tar[ıiİ]fe(?:s[ıiİ])?",
  bilirkisilik: "genelge(?:s[ıiİ])?",
  tihek: "t[iİ]hek|(?:t[iİ]hek )?(?:kurul )?karar[ıiİ]?",
  sayistay: "(?:daire )?karar[ıiİ]?",
};
const ADLI_SAYI = new Map(
  Object.entries(BELGE_ADI).map(([kurum, ad]) => [
    kurum,
    new RegExp(`^(?:(?:${ad})[.:]? ?)?(?:(?:no|numaras[ıiİ]|say[ıiİ](?:s[ıiİ])?)[.:]? ?)?([0-9](?:[0-9 /-]*[0-9])?)(?: (?:say[ıiİ]l[ıiİ]|numaral[ıiİ]|no['’. ]{0,2}lu|no))?(?: bakanl[ıiİ]k)?(?: (?:${ad}))?$`, "i"),
  ]),
);
/** Valiliklerin illeri, `normalMetin` biçiminde. */
const ILI: Readonly<Partial<Record<ListeKurumu, string>>> = { sanliurfavalilik: "(?:[şs]anl[ıi])?urfa", mersinvalilik: "mers[ıi]n", giresunvalilik: "g[ıi]resun" };
/** Valiliğin bütün emirlerinde ortak olan, emri ayırt etmeyen sözler (`normalMetin` biçiminde): `Mersin Valiliğinin 2025 yılı genel emirleri`. Başka ilin adı ayırt eder. */
export const EMIR_SOZLERI: ReadonlyMap<string, RegExp> = new Map(
  Object.entries(ILI).map(([kurum, il]) => [
    kurum,
    new RegExp(`^(?:genel|em[ıi]r(?:ler)?(?:[ıi]n?[ıi]?n?)?|emr[ıi]n?[ıi]?n?|val[ıi]l[ıi][kğg]\\p{L}*|[ıi]l[ıi]?|y[ıi]l(?:[ıi](?:n[ıi]n|nda(?:k[ıi])?|na)?)?|${il}\\p{L}*)$`, "u"),
  ]),
);
const EMIR_NUMARASI = /[0-9]{4} ?[/-] ?[0-9]{1,3}/; // artan rakam kalan sözlerde görülür
const NUMARA_SOZU = /^(?:no|nolu|numara(?:s[ıi]|l[ıi])?|say[ıi](?:s[ıi]|l[ıi])?)$/;
/** Resmî atfın tarihi (`04.09.2025 tarihli ve 2025/4 sayılı`): numara emri tek başına belirler, tarih karşılaştırılmaz. */
const ATIF_TARIHI = /(?<![0-9./-])[0-9]{1,2}(?:[./-][0-9]{1,2}[./-]| \p{L}{3,7} )(?:19|20)[0-9]{2} tar[ıiİ]h(?:l[ıiİ])?(?!\p{L})/iu;
/** Sorguda yazan atıf tarihi (`4 Eylül 2025 tarihli`), yoksa `null`. */
export const atifTarihi = (sorgu: string): string | null => ATIF_TARIHI.exec(sorgu.replace(/\s+/g, " "))?.[0] ?? null;
/** Yanında yalnız ayırt etmeyen sözler yazan numara, yoksa girdinin kendisi: konu, başka ilin adı ya da ikinci bir sayı yazıyorsa girdi numara değildir. */
function emirNumarasi(girdi: string, soz: RegExp): string {
  if (EMIR_SAYISI.test(girdi)) return girdi; // listeden okunan her numara buradan geçer
  const duz = girdi.replace(/\s+/g, " ");
  const tarihsiz = duz.replace(ATIF_TARIHI, " ");
  const no = EMIR_NUMARASI.exec(tarihsiz)?.[0];
  if (no === undefined) return girdi;
  const kalan = normalMetin(tarihsiz.replace(no, " ")).split(" ").filter((s) => s !== "" && !(s === "ve" && tarihsiz !== duz));
  return kalan.every((s) => soz.test(s) || NUMARA_SOZU.test(s)) ? no : girdi;
}
/** BTK numarası harf taşır, cümleden kendi kalıbıyla ayrılır; yanında konu ya da ikinci numara yazıyorsa girdi numara değildir (`emirNumarasi` gibi). */
const BTK_NUMARASI = /(?<![\p{L}\p{N}/])(?:19|20)[0-9]{2} ?[/-] ?[DİIY]K ?- ?(?:[A-ZÇĞİÖŞÜ]{2,5}|[0-9]{1,3}) ?[/-] ?[0-9]{1,5}(?![\p{L}\p{N}/-])/gu;
const BTK_GUNU = /(?<![0-9])[0-9]{1,2}(?:[./][0-9]{1,2}[./]| \p{L}{3,7} )(?:19|20)[0-9]{2}(?![0-9])/gu;
/** Atfın ayırt etmeyen sözleri (`normalMetin` biçiminde). */
const BTK_SOZU = /^(?:btk|bilgi|teknolojiler\p{L}*|[ıi]let[ıi]ş[ıi]m|kurum\p{L}{0,4}|kurul\p{L}{0,4}|karar(?:[ıi]n?[ıi]?n?|[ıi]yla|[ıi]n[ae]|[ıi]nda[n]?)?|tar[ıi]h(?:l[ıi]|[ıi])?|sayıl[ıi]|say[ıi]s[ıi]|numaras[ıi]|numaral[ıi]|no|ve|n[ıi]n)$/u;
function btkNumarasi(girdi: string): string {
  const duz = trBuyuk(girdi.replace(/\s+/g, " "));
  const [no, ikinci] = duz.match(BTK_NUMARASI) ?? [];
  if (no === undefined || ikinci !== undefined) return girdi;
  // `N'un`, `N’nun`: numaraya eklenen iyelik eki numarayla birlikte gider.
  const [once, sonra = ""] = duz.split(no);
  const kalan = normalMetin(`${once} ${sonra.replace(/^['’]N?[IİUÜ]N(?!\p{L})/u, "")}`.replace(BTK_GUNU, " ")).split(" ");
  return kalan.every((s) => s === "" || s === "-" || BTK_SOZU.test(s)) ? no : girdi;
}
/** BDDK karar numarası yalın sayıdır («5411 sayılı Kanun» da öyle): girdi ancak tek sayı ile atfın ayırt etmeyen sözlerinden oluşuyorsa numaradır. */
const BDDK_SOZU = /^(?:bddk|n[ıi]n|bankac[ıi]l[ıi]k|d[üu]zenleme|ve|denetleme|kurum\p{L}{0,4}|kurul\p{L}{0,4}|karar(?:[ıi]n?[ıi]?n?)?|tar[ıi]h(?:l[ıi]|[ıi])?|say[ıi]l[ıi]|say[ıi]s[ıi]|numaral[ıi]|numaras[ıi]|no|nolu)$/u;
const BDDK_NUMARASI = /(?<![\p{L}\p{N}./-])[1-9][0-9]{0,4}(?![\p{L}\p{N}]|[./-][0-9])/gu;
function bddkNumarasi(girdi: string): string {
  // `2026/11601`: yıl ve karar numarası
  const tarihsiz = trKucuk(girdi.replace(/\s+/g, " ")).replace(BTK_GUNU, " ").replace(/(?<![\p{N}./-])(?:19|20)[0-9]{2} ?\/ ?(?=[0-9]{2,5}(?![\p{N}./-]))/gu, "");
  const [no, ikinci] = tarihsiz.match(BDDK_NUMARASI) ?? [];
  if (no === undefined || ikinci !== undefined) return girdi;
  const kalan = normalMetin(tarihsiz.replace(no, " ")).split(" ");
  return kalan.every((s) => s === "" || s === "-" || BDDK_SOZU.test(s)) ? no : girdi;
}
/** Girdideki numara, yanındaki sözlerden ayrılmış; biçimini `sayiOku` denetler. */
function yalinSayi(kurum: ListeKurumu, girdi: string): string {
  if (kurum === "btk") return btkNumarasi(girdi);
  if (kurum === "bddk") return bddkNumarasi(girdi);
  const emirSozu = EMIR_SOZLERI.get(kurum);
  return emirSozu !== undefined ? emirNumarasi(girdi, emirSozu) : adliSayi(kurum, girdi);
}
const adliSayi = (kurum: ListeKurumu, girdi: string): string => ADLI_SAYI.get(kurum)?.exec(girdi.replace(/\s+/g, " "))?.[1] ?? girdi.replace(SAYILI_EKI, "");
const BELGE_KODU = /(?<![\p{L}\p{N}.])[A-ZÇĞİÖŞÜ0-9]{2,6}\.Y\.[0-9]{3}(?![\p{L}\p{N}])/gu;
/** Girdide yazan tek belge kodu, Türkçe büyük harfle (`i00.y.001` → `İ00.Y.001`); yoksa ya da birden çoksa `undefined`. Kod belgeyi tek başına gösterir: yanındaki söze bakılmaz. */
function belgeKodu(girdi: string): string | undefined {
  const [kod, ikinci] = trBuyuk(girdi).match(BELGE_KODU) ?? [];
  return ikinci === undefined ? kod : undefined;
}
/** Tam künyede geçebilen sözler (küçük harfle) ve imzadaki harfleri; harfsizler anlam katmaz. */
const KUNYE_SOZLERI: readonly (readonly [RegExp, string])[] = [
  [/^(?:19|20)[0-9]{2}\/[0-9]{1,5}$/, "N"],
  [/^e(?:sas)?$/, "E"],
  [/^k(?:arar[ıi]?)?$/, "K"],
  [/^(?:no|numaras[ıi]|say[ıi]s[ıi]|say[ıi]l[ıi]|numaral[ıi]|ve)$/, ""],
];
/** TBB kararının tam künyesi (`E. 2026/115 K. 2026/40`, `2026/115 E., 2026/40 K.`): iki numara da adıyla yazılmıştır. Öbür girdide `null`. */
export function tamKunye(girdi: string): { esas: string; karar: string } | null {
  const sozler = girdi.toLowerCase().replace(/\s+/g, " ").replace(/(?<=[0-9]) ?[/-] ?(?=[0-9])/g, "/").split(/[ .,:;-]+/).filter((s) => s !== "");
  if (sozler.length > 12) return null;
  const imza = sozler.map((s) => KUNYE_SOZLERI.find(([kalip]) => kalip.test(s))?.[1] ?? "?").join("");
  const [ilk, ikinci] = sozler.flatMap((s) => (s.includes("/") ? (sayiOku("tbb", s) ?? []) : []));
  if (ilk === undefined || ikinci === undefined) return null;
  if (/^(?:ENKN|NENK)K?$/.test(imza)) return { esas: ilk, karar: ikinci };
  return /^(?:KNEN|NKNE)K?$/.test(imza) ? { esas: ikinci, karar: ilk } : null;
}
const REKABET_KARARI = /^(?:rekabet:k|https:\/\/www\.rekabet\.gov\.tr\/Karar\?kararId=)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Künye kimliği, `tr://` adresi ya da resmî karar sayfası (arama sözü adresin sonuna eklenebilir). */
const SAYISTAY_KARARI = /^(?:sayistay:k|tr:\/\/kurul\/sayistay\/k|https:\/\/www\.sayistay\.gov\.tr\/KararlarDaire\/Detay\/)([0-9]{1,9})(?:\/[^?#]*)?$/i;

/** Künye kimliği, `tr://` adresi ya da resmî belge adresi. Harf listedir: `t` taslak, `m` mülga, `d` öbürleri. */
const BDDK_BELGESI = /^(?:(?:bddk:|tr:\/\/kurul\/bddk\/)([dtm])|https:\/\/www\.bddk\.org\.tr\/Mevzuat\/DokumanGetir\/)([0-9]{1,7})$/i;

/** `Sayıştay 35815`, `2. Daire 35815`: getirde baştaki kurum ve daire adı numaranın parçası değildir. */
export function sayistayAdsiz(girdi: string): string {
  const bas = /^\s*(?:sayıştay(?:['’]?[ıi]n)?\s+(?:[1-8]\.\s?daire(?:si(?:nin)?)?\s+)?|[1-8]\.\s?daire(?:si(?:nin)?)?\s+)/u.exec(trKucuk(girdi));
  return bas === null ? girdi : girdi.slice(bas[0].length);
}

/** Sorgunun bütünü ilam numarasıysa numara (`İlam No: 409`, `409 sayılı ilam`); formun `ILAMNO` alanına gider. */
export function sayistayIlamNosu(sorgu: string): string | null {
  const e = /^(?:sayıştay(?:['’]?[ıi]n)? )?(?:ilam (?:no|numarası|sayısı) ?[.:]? ?([0-9]{1,6})|([0-9]{1,6}) (?:sayılı|numaralı|no['’]?lu) ilamı?)$/u.exec(trKucuk(sorgu).replace(/\s+/g, " ").trim());
  return e === null ? null : (e[1] ?? e[2])!;
}

function sayiOku(kurum: ListeKurumu, metin: string): string | null {
  const buyuk = kurum === "bursabelediye" || kurum === "btk";
  const e = SAYI_KALIPLARI[kurum]?.exec(buyuk ? trBuyuk(metin.trim()) : metin.trim()) ?? null;
  if (e === null) return null;
  const [bas, ...kalan] = e.slice(1).filter((parca) => parca !== undefined);
  // Site sırayı en az iki hane yazar (`/04`); `IK` yazımı `İK`dir.
  if (kurum === "btk") return `${bas}/${kalan[0]!.replace("IK", "İK")}-${kalan[1]}/${kalan[2]!.padStart(2, "0")}`;
  return kalan.length === 0 ? bas!.replace(/\s/g, "") : `${bas}/${kalan.join("-")}`;
}

/** Başlığı kanun ya da merkezî kurum anan, belediyenin ya da biriminin adını taşımayan belge: 25 Aralık 2026'da kaydedilen dört listede 301 belgenin 13'ü, hepsi Kayseri'de, hepsi merkezî yönetmelik adı. */
const MERKEZI_AD = /^(?!.*(?:büyükşehir belediyesi|başkanlı|müdürlü|şefli)).*(?<!\p{L})(?:kanun(?!i)|devlet memur|kamu (?:kurum|idare|görevli|personel)|özel idare|bakanlı|karayol)/su;
/** Belediyenin listesindeki merkezî mevzuat kopyalarını kimlikleriyle söyleyen not; öyle belge yoksa boş. Ada bakan bir tahmindir. */
export function merkeziKopyaNotu({ sinif }: Pick<ListeBelgeAyari, "sinif">, belgeler: readonly (Sonuc | null)[]): string[] {
  const kopyalar = sinif === "yonetmelik" ? belgeler.flatMap((b) => (b?.tip === "kurum_belgesi" && MERKEZI_AD.test(trKucuk(b.baslik)) ? [b.kimlik] : [])) : [];
  if (kopyalar.length === 0) return [];
  return [`${kopyalar.slice(0, 3).join(", ")}${kopyalar.length > 3 ? `, … (${kopyalar.length})` : ""}: adına göre merkezî mevzuatın kopyası olabilir; güncel metin için mevzuat_ara`];
}

const BELEDIYE_SOZU = "belediye\\p{L}*|b[üu]y[üu]k[şs]eh[ıi]r\\p{L}*|y[öo]netmel[ıi][kğg]\\p{L}*";
/** Belediyenin bütün belgelerinde ortak olan, belgeyi ayırt etmeyen sözler (`normalMetin` biçiminde): `Bursa Büyükşehir Belediyesi'nin imar yönetmeliği`. Başka ilin adı ayırt eder. */
export const BELEDIYE_SOZLERI = {
  bursabelediye: new RegExp(`^(?:bursa\\p{L}*|${BELEDIYE_SOZU})$`, "u"),
  kayseribelediye: new RegExp(`^(?:kayser[ıi]\\p{L}*|${BELEDIYE_SOZU})$`, "u"),
  gaziantepbelediye: new RegExp(`^(?:(?:gaz[ıi])?antep\\p{L}*|${BELEDIYE_SOZU})$`, "u"),
  denizlibelediye: new RegExp(`^(?:den[ıi]zl[ıi]\\p{L}*|mevzuat\\p{L}*|y[öo]nerge\\p{L}*|${BELEDIYE_SOZU})$`, "u"),
} as const satisfies Partial<Record<ListeKurumu, RegExp>>;

/** Adı yalnız birim adı olan, türü dosyasının klasöründen okunan belgenin başlık eki (Denizli, `adaptorler/belediyeler.ts`): böyle başlığa uyan sorgu konunun kuralını bulmuş sayılmaz. */
export const KLASORDEN_TUR = "(birim adı; klasörüne göre ";
/** Aynı bağlantıyı iki adla yazan listede (yanlış yapıştırılmış bağlantı) başlığa öbür adı getiren söz. */
export const OBUR_ADI = "(aynı bağlantıda: ";
/** Belgenin iki addan hangisinin olduğu bilinmiyor mu? */
export const ikiAdliMi = (s: object | null): boolean => s !== null && "baslik" in s && String(s.baslik).includes(OBUR_ADI);

/** Numaranın karşılaştırma anahtarı: ayraçların yazımı ve baştaki sıfırlar sayılmaz (`26-04/70-31` = `26-4/70-31`). */
export const sayiAnahtari = (sayi: string): string => (sayi.match(/[0-9]+/g) ?? []).map(Number).join("-");

/** Rekabet numarasında tek haneli toplantının öbür yazımı (`26-4/70-31` ↔ `26-04/70-31`); başka numarada `null`. Sitenin hangisini yazdığı ölçülmedi. */
export function oburYazim({ kurum, sayi }: Pick<KurumKimligi, "kurum" | "sayi">): string | null {
  const m = kurum === "rekabet" ? /^([0-9]{2}-)(0?)([1-9]\/.+)$/.exec(sayi ?? "") : null;
  return m === null ? null : `${m[1]}${m[2] === "" ? "0" : ""}${m[3]}`;
}

/** Belge numarası → künye kimliği ve `tr://` adresi; numara kurumun biçiminde değilse `null`. */
export function sayiKimligi(kurum: ListeKurumu, sayi: string): { kimlik: string; tr_uri: string | null } | null {
  const okunan = sayiOku(kurum, sayi);
  if (okunan === null) return null;
  if (kurum !== "btk") return { kimlik: `${kurum}:${okunan.replace("/", "-")}`, tr_uri: kurulUri(kurum, okunan) };
  // BTK'da kimlikte `İ` ile `I`, harf boyu ve ayraç ayırt etmez. Daire kısaltmasının öbür Türkçe harfleri kalır (`ŞD` ile `SD` ayrıdır); `tr://` adresi onları yazamaz.
  return { kimlik: `btk:${trKucuk(okunan).replaceAll("ı", "i").replaceAll("/", "-")}`, tr_uri: /[ÇĞÖŞÜ]/.test(okunan) ? null : kurulUri(kurum, okunan) };
}

/** Numarası yazmayan belgenin kimliği adresinden okunur mu? */
export const adrestenKimlikli = ({ kimlik_kalibi, kimlik_dosya_adindan }: Pick<ListeBelgeAyari, "kimlik_kalibi" | "kimlik_dosya_adindan">): boolean => kimlik_kalibi !== null || kimlik_dosya_adindan === true;

/** 53 bitlik karmanın (cyrb53) sondaki 8 karakteri, 36 tabanında. Kısa ve eşzamanlıdır; güvenlik için değildir. */
function karma(s: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, "0").slice(-8);
}
const OKUNUR_BAS_AZAMI = 40;
/** Belgeyi değil sürümünü söyleyen sorgu alanları (önbellek kırma): `?v=3`, `?v11`. */
const SURUM_EKI = /^(?:_|v[0-9]*|ver|version|rev|ts)$/i;
/**
 * Belgenin adresi → dosya adının okunur başı ve ana makine, yol ve sorgunun karması (`zabita-yonetmeligi-1a2b3c4d`); adresin sonunda ad yoksa `null`. Sürüm eki (`?v=3`), yüzde kodunun ve harfin (NFC, NFD) yazımı,
 * satırın yeri kimliği değiştirmez; öbür sorgu alanları belgeyi seçer (`indir.aspx?id=1`), kimliğe girer. Dosya yeni adla yüklenirse kimlik değişir.
 */
export function dosyaKimligi(adres: string): string | null {
  const { hostname, pathname, searchParams } = new URL(adres);
  let yol: string;
  try {
    yol = decodeURIComponent(pathname).normalize("NFC");
  } catch {
    yol = pathname.replace(/%[0-9a-f]{2}/gi, (kod) => kod.toUpperCase()); // UTF-8 olmayan kod çözülmez, yalnız yazımı eşitlenir
  }
  const ad = yol.slice(yol.lastIndexOf("/") + 1);
  if (ad === "") return null;
  const harfler = ad.replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase().replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
  const bas = harfler.replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, OKUNUR_BAS_AZAMI).replace(/-$/, "");
  const sorgu = [...searchParams].filter(([alan]) => !SURUM_EKI.test(alan)).map(([alan, deger]) => `${alan}=${deger}`.normalize("NFC")).sort().join("&");
  return `${bas || "belge"}-${karma(hostname + yol + (sorgu === "" ? "" : `?${sorgu}`))}`;
}

/**
 * Liste satırı → künye kimliği ve `tr://` adresi: numarasıyla, numarası yoksa adresinden (`kimlik_kalibi`, `kimlik_dosya_adindan`). İkisi de yoksa ya da kurumun biçiminde değilse `null`.
 * Adresin parçası `tr://` dilbilgisine sığmıyorsa (`--`) yalnız `tr_uri` `null`dır. Resmî veri kaynağında `tr_uri` hep `null`dır; biçimi manifestin `veri.kimlik` kalıbı denetler (`liste-belge.ts: veriKunyesi`).
 */
export function belgeKimligi(kurum: string, ayar: ListeBelgeAyari, s: { sayi: string | null; adres: string }): { kimlik: string; tr_uri: string | null } | null {
  const veri = ayar.tip === "resmi_veri";
  if (s.sayi !== null && !veri) return listeKurumuMu(kurum) ? sayiKimligi(kurum, s.sayi) : null;
  const parca = s.sayi ?? (ayar.kimlik_dosya_adindan === true ? dosyaKimligi(s.adres) : ayar.kimlik_kalibi === null ? null : new RegExp(ayar.kimlik_kalibi, "iu").exec(s.adres)?.[1]?.toLowerCase());
  if (veri) {
    const no = (parca ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return no === "" ? null : { kimlik: `${kurum}:${s.sayi === null && ayar.kimlik_dosya_adindan === true ? "b" : ""}${no}`, tr_uri: null };
  }
  const no = `b${parca ?? ""}`;
  if (!NUMARASIZ_KIMLIK.test(no)) return null;
  const uri = kurulUri(kurum, no);
  return { kimlik: `${kurum}:${no}`, tr_uri: uri?.endsWith(`/${no}`) ? uri : null };
}

/** Dosyanın başındaki biçimlerden biri → kimlik; tanınmayan ve başka kurumu gösteren girdi `null`. */
export function kurumKimligiCoz(kurum: ListeKurumu, girdi: unknown): KurumKimligi | null {
  if (typeof girdi !== "string") return null;
  const g = girdi.trim();

  const kararId = kurum === "rekabet" ? REKABET_KARARI.exec(g)?.[1]?.toLowerCase() : undefined;
  if (kararId !== undefined) return { kurum, kimlik: `rekabet:k${kararId}`, sayi: null, adres: `https://www.rekabet.gov.tr/Karar?kararId=${kararId}` };

  const satirNo = kurum === "sayistay" ? SAYISTAY_KARARI.exec(g)?.[1] : undefined;
  if (satirNo !== undefined) return { kurum, kimlik: `sayistay:k${satirNo}`, sayi: null, adres: `https://www.sayistay.gov.tr/KararlarDaire/Detay/${satirNo}` };

  const bddk = kurum === "bddk" ? BDDK_BELGESI.exec(g) : null;
  if (bddk !== null) return { kurum, kimlik: `bddk:${(bddk[1] ?? "d").toLowerCase()}${bddk[2]}`, sayi: null, adres: `https://www.bddk.org.tr/Mevzuat/DokumanGetir/${bddk[2]}` };

  let metin: string;
  const adli = g.startsWith("tr://") || g.startsWith(`${kurum}:`);
  if (g.startsWith("tr://")) {
    const uri = ayristir(g);
    if (uri?.tur !== "kurul" || uri.parcalar["kurul"] !== kurum) return null;
    metin = uri.parcalar["karar_no"]!;
  } else if (adli) metin = g.slice(kurum.length + 1);
  else metin = (kurum === "tbb" ? tamKunye(g)?.karar : kurum === "bursabelediye" ? belgeKodu(g) : undefined) ?? yalinSayi(kurum, g);
  // Numarasız belge yalnız künyedeki kimliğiyle istenir: `b…` tek başına bir sözcük de olabilir.
  if (adli && ((NUMARASIZ_BELGELI.has(kurum) && NUMARASIZ_KIMLIK.test(metin)) || (kurum === "bursabelediye" && KOD_ADRESI.test(metin)))) return { kurum, kimlik: `${kurum}:${metin}`, sayi: null, adres: null };

  const sayi = sayiOku(kurum, metin);
  const kimlik = sayi === null ? null : sayiKimligi(kurum, sayi);
  return kimlik === null ? null : { kurum, kimlik: kimlik.kimlik, sayi, adres: null };
}
