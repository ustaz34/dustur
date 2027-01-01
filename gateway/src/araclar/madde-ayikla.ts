// Madde ayıklama (Task 15; B5): mevzuatın bütün metninde madde başlıklarını bulur ve tek maddeyi ayıklar.
//
// `adapters-tr/hukuk_tr/adaptorler/mevzuat_gov.py` içindeki `madde_ayikla` SAF yardımcısının TS karşılığıdır. Python tarafında bir işçi işlemi DEĞİLDİR
// (`islemler = {ara, metin}`), bu yüzden kapının kendi kopyası gerekir; kural aynıdır ve testler adaptörün örneklerini taşır.
//
// İKİ AYRI SORU (B5): "bu satır önceki maddeyi BİTİRİR mi?" ve "bu, İSTENEN madde mi?". Eskiden tek kalıp ikisini birden yanıtlıyordu: tanımadığı her başlık önceki maddeye
// yapışıyor, `m.60` isteği m.61'in, `m.53/C` isteği m.53/Ç'nin metnini de veriyordu (yerel 1.140 mevzuatın 169'unda). Şimdi sınır GENİŞ tanınır, hedef KESİN eşleşir.
//
//   - Başlık satır başındadır: `[önek] MADDE|Madde <numaralar> <bitiş>`. Önek `Ek`, `Geçici`, `Mükerrer`, `Muvakkat` (en çok ikisi: `Ek Geçici`). Başlık satırı maddeye dahildir.
//   - Numara: `53`, `53/A`, `53/Ç`, `309/ı`; ardında dipnot (`7[10]`) olabilir. Numarasız başlık yalnız önekle olur (`Geçici Madde –`). OCR'daki `l` rakamların arasında 1'dir (`4l7`).
//   - Bitiş: tire (`-` `‒` `–` `—` `−`; önünde nokta olabilir: `61. -`) ya da değişiklik notu (`(Mülga: …`, `(Ek: …`).
//   - Ortak başlık: `Madde 6 ilâ 11 –`, `Madde 25-54 – (…)`, `Madde 4, 5, 6 –`; içindeki HER madde bu metni verir (hemen ardından o maddenin açık
//     başlığı geliyorsa o verilir). Tireyle bağlanan sayılar yalnız artıyorsa ve ardından tireyle birlikte parantez, "Mülga" ya da
//     tarih geliyorsa aralıktır: `Madde 1 – 18-19 Haziran 1986 …` tek maddedir. Tire yerine parantez geliyorsa (`Madde 1 – 17 (… yerine
//     işlenmiştir.)`) satırın kalanı yalnız o parantez olmalı ve sıradaki düz başlık (varsa) aralığı geçmelidir: `Madde 7 – 15 (onbeş) gün …` tek maddedir.
//   - Tiresiz satır (`Madde 61`, `MADDE 428 İşyerinin …`) yalnız SIRASI gelen numaradaysa başlıktır (önceki düz madde + 1): aynı satırlar kanun sonundaki değişiklik cetvellerinde de geçer.
//     Başlıklarını hep böyle yazan mevzuatta mülga maddelerin atlanması sırayı bozmaz (`AZAMI_ATLAMA`).
//   - Metinde geçen her başlık bu mevzuatın maddesi değildir; şu ikisi başlık sayılmaz, içinde durduğu maddenin metninde kalır:
//       cetvel hücresi: tiresiz satırın ardındaki ilk dolu satır da yalnız bir madde başlığıdır (3520'nin sonundaki `Madde 7 / Ek Madde 7 / Madde 8 …` cetveli);
//       alıntı: önceki dolu satır `aşağıdaki … değiştirilmiştir/eklenmiştir/düzenlenmiştir/getirilmiştir.` diye biter ve gelen numara SIRADAKİ değildir (5228 m.45'in içindeki `Madde 35. -`).
//         Numara kanunun önceki ve sonraki maddesinin arasındaysa kanun numara atlamıştır, madde kendisinindir (m.7'den sonra m.9, ardından m.10). Alıntının numarası tam sıradaki numaraysa
//         ayırt edilemez; çok maddeli alıntıda yalnız ilk başlık giriş cümlesinin ardındadır.
//   - İçindekiler listesinin satırları başlık sayılmaz: gövdeyi açan tireli `Madde 1 –`den önceki tiresiz `Madde 1 Amaç`, `Madde 2 Kapsam` … satırları (bkz. `govdeBasi`).
//   - Madde bir sonraki başlığa kadar sürer; sonuç kırpılır. Son madde metnin sonuna kadar.
//   - Kanun YÜRÜTME maddesiyle biter (`Bu Kanun hükümlerini Bakanlar Kurulu yürütür.`; bkz. `yurutmeSonu`): ardından gelen cetvel, liste, dipnot ve «işlenemeyen hükümler» o maddenin metni
//     değildir, ayrılır (657 m.239'a 29 bin karakter cetvel yapışıyordu). Kanun bittikten sonra tiresiz satır başlık sayılmaz (değişiklik cetvelinin hücresi). Yürütme maddesinden sonra gelen
//     düz madde ancak hemen sonraki numaradaysa kanunundur (66 sayılı Kanun m.11 → m.12: kanun bitmemiştir); başkası işlenemeyen hükmün ya da ekteki düzenlemenin maddesidir.
//   - Önekli madde kendi adıyla istenir (`ek 4`, `geçici 3`, `mükerrer 257`; girdideki yazımlar için bkz. `maddeNoCoz`). Önek numaranın parçasıdır (`MaddeNo.onek`): düz numara istenince önekli
//     madde, önekli istenince düz madde dönmez. `Muvakkat` `Geçici`nin eski yazımıdır: kanunda o numarada yalnız biri varsa iki yazım da onu bulur (`birebir: false`), ikisi de varsa istenen döner
//     (`oburYazim` öbürünü söyler).
//   - Önekli numara metinde birden çok geçebilir (657'de `Geçici Madde 1` sekiz kez): sona eklenen başka kanunların geçici maddeleri de aynı adı taşır. Kanunun kendi maddesi yürütme maddesinden ÖNCE
//     gelen tek başlıktır; öyle tek başlık yoksa ilki döner ve `belirsiz`dir. Yürütme maddesinden sonra gelen önekli madde `siraDisi`dir (yerel tohum: 6.010 başlığın 203'ü).
//   - Numara karşılaştırması sayısaldır (`0344` = `344`), harf büyük/küçük harf duyarsızdır ve TÜRKÇEDİR: `ı` ↔ `I`, `i` ↔ `İ`; `C` ile `Ç` ayrı maddedir. `I`/`İ` çiftinden yalnız biri varsa
//     öbür yazım da onu bulur (`tr://` adresi harfi katlar: `m3-i`); sonuç bunu `birebir: false` ile söyler. Birden çok eşleşmede ilki alınır.
//   - Bulunan madde kanunun kendi sırasına oturmuyorsa (içeride alıntılanan ya da sona eklenen başka düzenlemenin maddesi) yine verilir ama `siraDisi` işaretlidir: karar çağıranındır.
//   - Geçersiz girdi (`madde_no` biçimi bozuk ya da `MADDE_NO_AZAMI_KARAKTER`'den uzun, metin dize değil) `null` döner.
//
// Boyut sınırları (Python ile AYNI sayılar ve anlam; düzeltme turu 1): metin `MADDE_METIN_AZAMI_KARAKTER`'den uzunsa işlenmez; en çok `MADDE_AZAMI_BASLIK`
// başlık taranır (hedef bundan sonraysa bulunamaz; bulunmuşsa onu bitiren sonraki başlık, sınırın ötesinde olsa da kullanılır). Başlığa benzeyip başlık olmayan satırlar da
// sınırlıdır (`MADDE_AZAMI_ADAY`). Python bu durumlarda hata fırlatır; `maddeAyikla` `null` verir, `maddeAyiklaDetay` aşımı "bulunamadı"dan AYIRIR (`sinir_asildi`): sınıra gelmiş bir
// tarama maddenin YOKLUĞUNU kanıtlamaz, çağıran (`mevzuat_getir`) bunu "yok" diye değil kaynak hatası (`ayristirma`) olarak söyler.
//
// Python'dan FARKLAR (4 dışında davranışı değiştirmeyen ifade farkları, birebir aynı DEĞİL):
//   1. JS'te sahiplenici nicelik (`*+`) yoktur; her nicelik hemen ardından gelen sabit bir belirteçle (rakam, `/`, tire, `MADDE`) sınırlandığından geri
//      izleme doğrusaldır (1 MB'lık testte denendi).
//   2. Satır başı `^` yerine `(?<![^\n])` (başta ya da `\n`'den hemen sonra): JS `^` çok satırlı kipte `\r`, U+2028 ve U+2029'dan sonra da eşleşirdi, Python yalnız `\n`'den sonra.
//   3. BOŞLUK KÜMESİ: Python `\s`/`str.strip()` ile aynıdır (`PYTHON_BOSLUGU`): U+001C–U+001F ve U+0085 boşluktur, U+FEFF DEĞİLDİR. JS `\s`/`trim()` tam tersi
//      davranır; bu yüzden ne `\s` ne `trim()` kullanılır, küme açıkça yazılır (`tr-uri.ts`'teki `BOSLUK` ile aynı kümedir).
//   4. Önekli madde yalnız burada istenebilir; emekli ikizin `madde_ayikla`sı düz numara dışında `None` verir.

import { PYTHON_BOSLUGU, pyBosluk, pyKirp } from "../py-bosluk";
import { katla } from "../tr-uri";
import { trBuyuk, trKucuk } from "../turkce";

// `PYTHON_BOSLUGU` ve `pyKirp` ortak modüldedir (`py-bosluk.ts`; `tr-uri.ts` de kullanır). Mevcut içe aktarımlar bozulmasın diye buradan da dışa aktarılır.
export { PYTHON_BOSLUGU, pyKirp };

/** Aynı küme, satır sonu (`\n`) hariç: başlık denetimi satır dışına taşmaz (Python `[^\S\n]`). */
const YATAY = "[\\t\\u000b-\\r\\u001c-\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
/** Madde harfi: Latin harfleri ve Türkçe harfler (karakter sınıfı gövdesi). Ardışık en çok üç harf (`5/AB`, `792/ÇÇ`). */
const HARF = "A-Za-zÇĞİÖŞÜçğıöşü";
/** U+00AD (yumuşak tire) görünmez ama kaynakta tirenin yerinde ya da önünde durabilir: canlı TBK'da `MADDE 464<U+00AD>- …`. */
const TIRE = "[-\\u00ad\\u2010-\\u2015\\u2212]";
/** Başlık önekleri; kaynakta geçen eksik noktalı yazımlar (`GEÇICI`) dahil. */
const BUYUK_ONEK = "EK|GEÇİCİ|GEÇICI|GECICI|MÜKERRER|MUVAKKAT";
const ONEK = `${BUYUK_ONEK}|Ek|Geçici|Gecici|Mükerrer|Muvakkat`;
/** Regex parçaları; arşivin satır hazırlığı (`sicak-depo.ts`) aynı kümeleri kullanır, kopya tutmaz. */
export { BUYUK_ONEK as BUYUK_MADDE_ONEKI, HARF as MADDE_HARFI, ONEK as MADDE_ONEKI, TIRE as MADDE_TIRESI };
/** Cümlenin sonundaki dipnot imi: `[5]`; Cumhurbaşkanlığı yönetmeliklerinde `(1)`. */
const CUMLE_IMI = "(?:\\[[0-9]{1,3}\\]|\\([0-9]{1,2}\\))";
const NOT = "\\((?=(?:EK|Ek|MÜLGA|Mülga|DEĞİŞİK|Değişik|İPTAL|İptal|Yeniden)(?![A-Za-zÇĞİÖŞÜçğıöşü]))";

// Başlık sözü. 1: önekler, 2: "Madde" sözü (kaynakta geçen yazım hataları dahil). Küçük harfli "madde" yalnız önekle başlıktır.
const SOZ = `((?:(?:${ONEK})${YATAY}+){0,2})(MADDE|Madde|madde|Maddde|Medde|Madda)(?![${HARF}])`;
const BASLIK_SOZU = new RegExp(`(?<![^\\n])${YATAY}*${SOZ}`, "g");
const yapiskan = (kalip: string): RegExp => new RegExp(kalip, "y");
/** Sonraki ilk dolu satırın başındaki başlık sözü (satır sonundan okunur). */
const SONRAKI_SOZ = yapiskan(`[${PYTHON_BOSLUGU}]*${SOZ}`);
// Başlık sözünden sonrası parça parça okunur (yapışkan kalıplar; her biri satırın içinde kalır).
const NUMARASIZ = yapiskan(`${YATAY}*${TIRE}`);
/** Önekli başlıkta tireden sonra yazılmış numara (`Geçici Madde – 4 (Ek: …)`): yalnız ardında değişiklik notu varsa (`– 2/2/1984 tarihli`, `– 3 (üç) ay` metindir). 1: sayı, 2: harf. */
const TIREDEN_SONRA = yapiskan(`${YATAY}*${TIRE}${YATAY}*([0-9l]{1,6})(?:/([${HARF}]{1,3}))?${YATAY}*(?=${NOT})`);
/** Söz ile numara arası; 1: açılan parantez (`Madde (7 - 8) –`). */
const ACILIS = yapiskan(`(?:${YATAY}*:${YATAY}*|${YATAY}+)(\\(${YATAY}*)?`);
/** 1: sayı, 2: `/` ile harf, 3: bitişik tek harf (`25a`). Dipnotlar (`[10]`) atlanır. */
const NUMARA = yapiskan(`([0-9l]{1,6})(?:${YATAY}*/${YATAY}*([${HARF}]{1,3})|([A-Za-z]))?(?![0-9${HARF}])(?:${YATAY}*\\[[0-9]{1,3}\\]){0,4}`);
/** İki numara arasındaki bağ; 1: tire(ler), 2: `ilâ`. İkisi de değilse sayma (`,`, `ve`). */
const BAG = yapiskan(`${YATAY}*(?:(${TIRE}(?:${YATAY}*${TIRE}){0,2})|,|ve|VE|(il[aâ]|İL[AÂ]))${YATAY}*(?=[0-9l])`);
/** Boşluk ve isteğe bağlı nokta. Nokta zorunlu olan grubun içindedir: yan yana iki `*` uzun boşlukta karesel geri izlerdi. */
const NOKTA = `${YATAY}*(?:\\.${YATAY}*)?`;
const KAPANIS = yapiskan(`${YATAY}*\\)`);
const BITIS = yapiskan(`${NOKTA}(?:${TIRE}|${NOT})`);
/** Tireyle bağlanan aralığın bitişi: tireden sonra parantez, "Mülga"/"İptal" ya da tarih gelmelidir. */
const TIRELI_ARALIK_BITISI = yapiskan(`${NOKTA}(?:${TIRE}(?:${YATAY}*${TIRE})?${YATAY}*(?:\\(|Mülga|MÜLGA|İptal|İPTAL|[0-9]{1,2}[./][0-9]{1,2}[./][0-9]{4})|${NOT})`);
/** Satırın kalanı yalnız bir parantez (`(… yerine işlenmiştir.)`). `(altı) ay içinde … çıkarılır.(1)` değildir: ilk parantez kapanınca metin sürüyor. */
const PARANTEZLI_KALAN = yapiskan(`${YATAY}*\\([^()\\n]*(?:\\([^\\n]*)?\\)${NOKTA}(?:${CUMLE_IMI}${YATAY}*){0,4}(?![^\\n])`);
const SATIR_SONU = yapiskan(`${YATAY}*(?:[.:]${YATAY}*)?(?![^\\n])`);
const TIRESIZ_METIN = yapiskan(`${YATAY}+(?:\\(1\\)|[A-ZÇĞİÖŞÜ][a-zçğıöşü])`);

/** Ardından alıntı geleceğini söyleyen cümlenin sonu (`… aşağıdaki şekilde değiştirilmiştir.[2]`) ve araya giren, alıntıyı açıp kapatmayan satır (alıntılanan maddenin kenar başlığı). */
const ALINTI_GIRISI = new RegExp(`aşağıdaki(?![${HARF}])[^.\\n]{0,200}(?:değiştirilmiş|eklenmiş|düzenlenmiş|getirilmiş)tir[.:]?(?:${YATAY}*${CUMLE_IMI})*$`);
const ACIK_ALINTI = new RegExp(`^${YATAY}*[“"«][^”"»\\n]*$`);
/** Önceki satırın en çok bu kadarına (sonundan) bakılır. */
const ALINTI_BAKIS = 300;

/** 1: sayıdan önceki sözler, 2: sayı, 3: harf, 4: sayıdan sonraki söz. Sözleri `onekCoz` denetler. */
const MADDE_GIRDISI = new RegExp(`^([^0-9]*)([0-9]{1,6})(?:[ \\t]*[/-][ \\t]*([${HARF}]{1,3}))?([^0-9]*)$`);
/** Öneklerin girdideki yazımları (harfleri katlanmış: `GEÇİCİ` = `gecici`) → kanonik önek. */
const ONEK_YAZIMLARI: ReadonlyMap<string, string> = new Map([
  ["ek", "ek"],
  ["gecici", "geçici"],
  ["gec", "geçici"],
  ["muvakkat", "muvakkat"],
  ["mukerrer", "mükerrer"],
  ["muk", "mükerrer"],
]);
/** İstenebilen önekler. Başlıkta geçebilecek başka ikililer (`Mükerrer Ek`) tanınır ama istenemez. */
export const MADDE_ONEKLERI: readonly string[] = ["ek", "geçici", "muvakkat", "mükerrer", "ek geçici"];
const MADDE_SOZLERI: ReadonlySet<string> = new Set(["madde", "md", "m"]);
const SOZ_AYRACI = new RegExp(`(?:\\.|${YATAY})+`);
/** `257 mükerrer`: sayıdan sonra yalnız bu önek yazılır. */
const SONDA_MUKERRER = new RegExp(`^${YATAY}+muk(?:errer|\\.)?$`);
/**
 * Araç şemalarının `madde` alanı. Kalıp JSON şemasında görünür ve `maddeNoCoz`un kabul ettiği her yazımı (baştaki ve sondaki boşluk dışında) geçirir ama daha geniştir (bayrak taşıyamaz): şema ayrıca `maddeNoCoz(s) !== null` arar,
 * ikisi de aynı iletiyi verir.
 */
export const MADDE_GIRDI_KALIBI = /^(?:[A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü.\s]*)?[0-9]{1,6}(?:[ \t]*[/-][ \t]*[A-Za-zÇĞİÖŞÜçğıöşü]{1,3})?(?:\s+[A-Za-zÇĞİÖŞÜçğıöşü]+\.?)?$/;
export const MADDE_GIRDI_HATASI = 'madde "5", "53/Ç", "ek 4", "geçici 3" ya da "mükerrer 257" biçiminde olmalı; aralık, liste ve fıkra eki yazılmaz';
/** `344/1` yazana fıkranın yeri de söylenir. */
export const maddeGirdiHatasi = (yazilan: unknown): string =>
  typeof yazilan === "string" && /^\s*[0-9]{1,6}\s*\/\s*[0-9]{1,3}\s*$/.test(yazilan) ? `${MADDE_GIRDI_HATASI}; fıkrayı \`fikra\` alanına yazın (mevzuat_getir, kunye_dogrula)` : MADDE_GIRDI_HATASI;

/** İşlenecek en uzun metin (UTF-16 kod birimi; Python karakter sayar: BMP dışı karakterde TS biraz daha erken keser). Büyük bir kanun metni 1–3 milyon karakterdir. */
export const MADDE_METIN_AZAMI_KARAKTER = 8_000_000;
/** Taranacak en çok madde başlığı (en büyük kanunlar birkaç bindir; `MADDE 1-` satırlarıyla dolu bir metinde iş sınırlı kalır). */
export const MADDE_AZAMI_BASLIK = 100_000;
/** Bakılacak en çok başlık sözü ("Madde" ile başlayan satır; başlık çıkmayanlar dahil). */
export const MADDE_AZAMI_ADAY = 2 * MADDE_AZAMI_BASLIK;
/** `madde_no` girdisinin en uzun hâli (`" 344 / A "` gibi geçerli biçimler çok daha kısadır). */
export const MADDE_NO_AZAMI_KARAKTER = 32;
/** Bir ortak başlıkta sayılabilecek en çok numara (`MADDE 36-37-38-…-46-`: gerçekte en çok 11) ve bir aralığın en çok genişliği (gerçekte en çok 95). */
const ORTAK_BASLIK_AZAMI_NUMARA = 30;
const ARALIK_AZAMI_GENISLIK = 500;
/** Başlıklarını tiresiz yazan mevzuat (bu kadar sıralı örnek) mülga maddeleri atlayabilir: sonraki numara en çok bu kadar ileride olabilir. */
const TIRESIZ_ALISKANLIK = 3;
const AZAMI_ATLAMA = 10;
/** En uzun yürütme cümlesi ve bentli yazımında en çok satır (gerçekte en çok 172 karakter, 4 satır). */
const YURUTME_AZAMI_KARAKTER = 600;
const YURUTME_AZAMI_SATIR = 20;

/** `onek`: maddenin adındaki önek, küçük harfli Türkçe sözcük (`ek`, `geçici`, `muvakkat`, `mükerrer`, `ek geçici`); düz maddede `""`. */
export type MaddeNo = { onek: string; sayi: string; harf: string };
/** `ilk` = `son`: tek madde. */
export type MaddeAraligi = { ilk: MaddeNo; son: MaddeNo };
type Numarali = { araliklar: readonly MaddeAraligi[] };
/**
 * `ofset`: başlık satırının başı (UTF-16). `onek`: başlıktaki yazımıyla `"Ek"`, `"Geçici"`, `"Mükerrer"`, `"Muvakkat"`, `"Ek Geçici"` …, düz maddede `""`; `araliklar`daki numaralar kanoniğini taşır.
 * `araliklar`: boşsa başlık numarasızdır.
 * `siraDisi`: düz başlık kanunun kendi madde sırasına oturmuyor (alıntılanan ya da sona eklenen başka düzenlemenin maddesi, yinelenen numara; bkz. `maddeDizini`). Önekli başlıkta hep `false`.
 */
export type MaddeBasligi = { ofset: number; onek: string; araliklar: MaddeAraligi[]; siraDisi: boolean };
/**
 * Taranan ham başlık. `govde`: numaraların (`satir`da satırın) bittiği yer. `tiresiz`: tire ya da değişiklik notu yok, başlık olduğu ancak bağlamdan anlaşıldı. `alinti`: alıntı giriş cümlesinin ardında
 * ve sırası gelmemiş; alıntı mı, numara atlayan kanunun kendi maddesi mi, ancak bütün dizide anlaşılır (bkz. `maddeDizini`).
 */
type HamBaslik = { ofset: number; onek: string; araliklar: MaddeAraligi[]; govde: number; tiresiz: boolean; alinti: boolean };

/** Sayının çevresindeki sözlerden kanonik önek (`Geçici Madde `, `mük. m. `; ` mükerrer`); söz yoksa `""`, sözler bir önek değilse `null`. */
function onekCoz(oncesi: string, sonrasi: string): string | null {
  if (oncesi === "") return sonrasi === "" ? "" : SONDA_MUKERRER.test(katla(sonrasi)) ? "mükerrer" : null;
  const sozler = katla(oncesi).split(SOZ_AYRACI);
  if (sonrasi !== "" || sozler.pop() !== "") return null; // sayı sözden ayrı yazılır
  if (MADDE_SOZLERI.has(sozler.at(-1) ?? "")) sozler.pop();
  const onek = sozler.map((s) => ONEK_YAZIMLARI.get(s) ?? "?").join(" ");
  return MADDE_ONEKLERI.includes(onek) ? onek : null;
}

/**
 * Madde numarası girdisi; tek kanonikleştirme yeridir. `"344"`, `"5/A"`, `"5-A"`, `" 05-a "` → düz madde (baştaki sıfırlar atılır; harf Türkçe büyütülür: 309/ı ile 309/i ayrı maddedir). Önekli madde:
 * `"ek 4"`, `"Ek Madde 4"`, `"geçici m. 3"`, `"gecici 3"`, `"geç. 3"`, `"mük. 257"`, `"257 mükerrer"`, `"Ek Geçici Madde 1"`, `"muvakkat 1"`. Aralık, liste, fıkra eki ve önünde önek olmayan `"Madde 5"` → `null`.
 */
export function maddeNoCoz(maddeNo: unknown): MaddeNo | null {
  if (typeof maddeNo !== "string" || maddeNo.length > MADDE_NO_AZAMI_KARAKTER) return null;
  const m = MADDE_GIRDISI.exec(pyKirp(maddeNo));
  if (m === null || Number(m[2]) < 1) return null;
  const onek = onekCoz(m[1]!, m[4]!);
  return onek === null ? null : { onek, sayi: String(Number(m[2])), harf: trBuyuk(m[3] ?? "") };
}

/** Sorgudaki numara: `6`, `6/A`; fıkrası (`6/1`) atılır. `1995` ve `1/80` madde numarası değildir. */
const SORGU_SAYISI = `[0-9]{1,3}(?![0-9])(?:/[${HARF}]{1,2}(?![${HARF}0-9])|/[0-9](?![0-9]))?(?!\\s?/)`;
const SORGU_ONEKI = "(?:(ek|ge[çc][iİ]c[iİ])\\s+)?";
/** 1, 2: `geçici madde 2`, `m. 6`, `madde 6, 7 ve 13`; 3, 4: `6. madde`, `6'ncı maddesi`. */
const SORGUDAKI_MADDE = new RegExp(
  `(?<![\\p{L}\\p{N}])${SORGU_ONEKI}(?:madde\\p{L}{0,8}|md\\.?|m\\.)\\s*(${SORGU_SAYISI}(?:\\s*(?:,|ve|ile)\\s*${SORGU_SAYISI})*)|(?<![\\p{L}\\p{N}/])${SORGU_ONEKI}(${SORGU_SAYISI})(?:\\.|\\s?['’]?\\s?[iıuüİ]?nc[iıuüİ])\\s*(?:madde\\p{L}{0,8}|md\\.?(?!\\p{L})|m\\.)`,
  "giu",
);
const SORGUDAKI_MADDE_AZAMI = 5;
/** Sorgunun numarasıyla andığı maddeler (en çok beş) ve sorgunun kalanı. Numara ancak `madde` sözüyle yazıldıysa maddenindir: `1/80 sayılı karar` bir belgenin numarasıdır. */
export function sorgudakiMaddeler(sorgu: string): { maddeler: MaddeNo[]; kalan: string } {
  const maddeler: MaddeNo[] = [];
  const kalan = sorgu.replace(SORGUDAKI_MADDE, (_, onekA?: string, liste?: string, onekB?: string, tek?: string) => {
    for (const [sayi] of (liste ?? tek!).matchAll(new RegExp(SORGU_SAYISI, "giu"))) {
      const no = maddeNoCoz(`${onekA ?? onekB ?? ""} ${sayi.replace(/\/[0-9]$/, "")}`);
      if (no !== null && maddeler.length < SORGUDAKI_MADDE_AZAMI && !maddeler.some((m) => maddeNoTam(m, no))) maddeler.push(no);
    }
    return " ";
  });
  return { maddeler, kalan: kalan.replace(/\s+/g, " ").trim() };
}

/** Kanonik yazım: `53/Ç`, `geçici 3`, `mükerrer 20/B`. */
export const maddeNoYaz = ({ onek, sayi, harf }: MaddeNo): string => `${onek === "" ? "" : `${onek} `}${sayi}${harf === "" ? "" : `/${harf}`}`;

/** `tr://` adresinin madde parçası (`tr-uri.ts` `ayristir(…).parcalar`) `maddeNoCoz`un okuyacağı yazımla (`gecici` + `3` → `gecici 3`, düz maddede `53-a`); adreste madde yoksa `undefined`. */
export const adresMaddesi = ({ onek, madde }: Readonly<Record<string, string>>): string | undefined => (madde === undefined || onek === undefined ? madde : `${onek.replace("-", " ")} ${madde}`);

/** Harfi harfine aynı madde (`8/I` ile `8/İ`, `geçici 1` ile `muvakkat 1` ayrıdır). */
export const maddeNoTam = (a: MaddeNo, b: MaddeNo): boolean => a.onek === b.onek && a.sayi === b.sayi && a.harf === b.harf;

const gevsekOnek = (onek: string): string => (onek === "muvakkat" ? "geçici" : onek);
/** Önekleri aynı mı? `muvakkat` ile `geçici` ayırt edilmez (bkz. `maddeNoAyni`). */
export const ayniOnek = (a: MaddeNo, b: MaddeNo): boolean => gevsekOnek(a.onek) === gevsekOnek(b.onek);
/**
 * Aynı madde mi? `I` ile `İ` ayırt edilmez (ASCII yazım ve `tr://` adresi ayıramaz), `muvakkat` ile `geçici` de (aynı sözün eskisi ve yenisi); ikisi de varsa hangisinin istendiğini `maddeSec` belirler.
 * Düz ve önekli madde hiçbir zaman aynı değildir.
 */
export function maddeNoAyni(a: MaddeNo, b: MaddeNo): boolean {
  return ayniOnek(a, b) && a.sayi === b.sayi && a.harf.replace(/İ/g, "I") === b.harf.replace(/İ/g, "I");
}

/** Adaylar içinde istenen madde: önce harfi harfine eşleşen, yoksa yalnız yazımı ayrılan (`I`/`İ`, `muvakkat`/`geçici`) ilk aday; yoksa `undefined`. */
export function maddeSec<T>(adaylar: readonly T[], no: (a: T) => MaddeNo, hedef: MaddeNo): T | undefined {
  return adaylar.find((a) => maddeNoTam(no(a), hedef)) ?? adaylar.find((a) => maddeNoAyni(no(a), hedef));
}

/** Başlık birden çok maddeyi mi adlandırıyor? */
const ortakMi = ({ araliklar: [ilk, ...oteki] }: Numarali): boolean => oteki.length > 0 || (ilk !== undefined && !maddeNoTam(ilk.ilk, ilk.son));
/** Numaralı başlığın son numarası. */
const sonNumara = (b: Numarali): MaddeNo => b.araliklar[b.araliklar.length - 1]!.son;
/** Kanun sırasında `a` (bütün numaraları) `b`den önce mi? */
const once = (a: Numarali, b: Numarali): boolean => maddeNoSirala(sonNumara(a), b.araliklar[0]!.ilk) < 0;

const HARF_SIRASI = "ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ";
/** Aynı önekteki iki maddenin kanundaki sırası: önce sayı, sonra harfsiz, sonra Türk alfabesi (`8`, `8/A`, `8/Ç`, `8/ÇÇ`, `9`). Öneke bakmaz. */
export function maddeNoSirala(a: MaddeNo, b: MaddeNo): number {
  if (a.sayi !== b.sayi) return Number(a.sayi) - Number(b.sayi);
  if (a.harf.length !== b.harf.length) return a.harf.length - b.harf.length;
  for (let i = 0; i < a.harf.length; i++) {
    const fark = HARF_SIRASI.indexOf(a.harf[i]!) - HARF_SIRASI.indexOf(b.harf[i]!);
    if (fark !== 0) return fark;
  }
  return 0;
}

/** `Ek `, `GEÇİCİ ` … → `"Ek"`, `"Geçici"`; iki önek boşlukla birleşir. Küçük harflisi numaranın önekidir. */
export function onekAdi(yazim: string): string {
  const adlar: string[] = [];
  for (const m of yazim.matchAll(/EK|Ek|G[Ee]|M[Üü]|M[Uu]/g)) adlar.push(m[0][0] === "E" ? "Ek" : m[0][0] === "G" ? "Geçici" : /[Üü]/.test(m[0]) ? "Mükerrer" : "Muvakkat");
  return adlar.join(" ");
}

const uy = (kalip: RegExp, metin: string, yer: number): RegExpExecArray | null => {
  kalip.lastIndex = yer;
  return kalip.exec(metin);
};

/** Başlıkta yazılan numara; OCR'daki `l` rakamların arasında 1'dir (`4l7`). `onek` kanoniktir. */
const numaraKur = (onek: string, sayi: string, harf: string | undefined): MaddeNo => ({ onek, sayi: String(Number(sayi.replace(/l/g, "1"))), harf: trBuyuk(harf ?? "") });

/** `guclu`: biçim tek başına yeter. `satir`: numaradan sonra satır biter. `metin`: numaradan sonra tiresiz metin başlar. Son ikisi ancak bağlamla başlıktır. `son`: numaraların (`satir`da satırın) bittiği yer. */
type Okuma = { araliklar: MaddeAraligi[]; kesinlik: "guclu" | "satir" | "metin"; son: number };

/** Başlık sözünden sonrasını (`yer`) okur; başlık değilse `null`. `onek`: başlığın kanonik öneki. `siradaki` (bkz. `siradakiDuzNumara`): ardında yalnız parantez olan tireli aralığı onaylar; verilmezse öyle bir satır tek maddedir. */
function numaralariOku(metin: string, yer: number, onek: string, siradaki?: (yer: number) => number | null): Okuma | null {
  if (onek !== "") {
    const t = uy(TIREDEN_SONRA, metin, yer);
    const no = t === null ? null : numaraKur(onek, t[1]!, t[2]);
    if (no !== null && no.sayi !== "0") return { araliklar: [{ ilk: no, son: no }], kesinlik: "guclu", son: TIREDEN_SONRA.lastIndex };
    if (uy(NUMARASIZ, metin, yer) !== null) return { araliklar: [], kesinlik: "guclu", son: yer };
  }
  const acilis = uy(ACILIS, metin, yer);
  if (acilis === null) return null;
  const parantezli = acilis[1] !== undefined;
  const dizi: { no: MaddeNo; bag: "" | "tire" | "ila" | "sayma"; son: number }[] = [];
  let bag: (typeof dizi)[number]["bag"] = "";
  for (let i = ACILIS.lastIndex; dizi.length < ORTAK_BASLIK_AZAMI_NUMARA; i = BAG.lastIndex) {
    const n = uy(NUMARA, metin, i);
    if (n === null) break;
    dizi.push({ no: numaraKur(onek, n[1]!, n[2] ?? n[3]), bag, son: NUMARA.lastIndex });
    const b = uy(BAG, metin, NUMARA.lastIndex);
    if (b === null) break;
    bag = b[1] !== undefined ? "tire" : b[2] !== undefined ? "ila" : "sayma";
  }
  const ilk = dizi[0];
  if (ilk === undefined || Number(ilk.no.sayi) < 1) return null;
  /** `son`daki numaradan sonra başlığın bittiği yer; parantezle açılan numara parantezle kapanmalıdır. */
  const kapat = (son: number): number | null => (!parantezli ? son : uy(KAPANIS, metin, son) === null ? null : KAPANIS.lastIndex);

  // Ortak başlık: artan en uzun baş kısım. Artmayan sayı metindendir (`61 ila 70- 4/4/2013 tarihli …`); ardında tireyle sayı gelen numarada da başlık bitmiş olabilir.
  let artan = 1;
  while (artan < dizi.length && maddeNoSirala(dizi[artan - 1]!.no, dizi[artan]!.no) < 0) artan++;
  for (let k = artan; k > 1; k--) {
    if (k < dizi.length && dizi[k]!.bag !== "tire") continue;
    const parca = dizi.slice(0, k);
    const { no, son } = parca[k - 1]!;
    if (Number(no.sayi) - Number(ilk.no.sayi) > ARALIK_AZAMI_GENISLIK) continue;
    const bitis = kapat(son);
    if (bitis === null) continue;
    const tireli = parca.some((x) => x.bag === "tire");
    if (uy(tireli ? TIRELI_ARALIK_BITISI : BITIS, metin, bitis) === null) {
      if (!tireli || siradaki === undefined || uy(PARANTEZLI_KALAN, metin, bitis) === null) continue;
      if ((siradaki(yer) ?? Infinity) <= Number(no.sayi)) continue;
    }
    const araliklar: MaddeAraligi[] = [];
    for (const x of parca) {
      if (x.bag === "tire" || x.bag === "ila") araliklar[araliklar.length - 1]!.son = x.no;
      else araliklar.push({ ilk: x.no, son: x.no });
    }
    return { araliklar, kesinlik: "guclu", son: bitis };
  }
  const araliklar = [{ ilk: ilk.no, son: ilk.no }];
  const son = kapat(ilk.son);
  if (son === null) return null;
  if (uy(BITIS, metin, son) !== null) return { araliklar, kesinlik: "guclu", son };
  if (uy(SATIR_SONU, metin, son) !== null) return { araliklar, kesinlik: "satir", son: SATIR_SONU.lastIndex };
  return uy(TIRESIZ_METIN, metin, son) !== null ? { araliklar, kesinlik: "metin", son } : null;
}

/**
 * `yer`den sonraki ilk düz tireli başlığın numarasını (yoksa `null`) veren arayıcı. Sorulan yer hep ilerlemelidir: son bulunan başlık geçilmediyse yanıt aynıdır, yeniden aranmaz; bütün sorular metinde
 * toplam bir geçiştir (`Madde (1 - 9) (x)` satırlarıyla dolu metinde her satır sona kadar aransaydı süre kareselleşirdi).
 */
function siradakiDuzNumara(metin: string): (yer: number) => number | null {
  const soz = new RegExp(BASLIK_SOZU); // kendi `lastIndex`i
  let bulunan: { ofset: number; no: number | null } = { ofset: -1, no: null };
  return (yer) => {
    if (bulunan.ofset >= yer) return bulunan.no;
    bulunan = { ofset: Infinity, no: null };
    soz.lastIndex = yer;
    for (let m = soz.exec(metin); m !== null; m = soz.exec(metin)) {
      if (m[1] !== "" || m[2] === "madde") continue;
      const okuma = numaralariOku(metin, soz.lastIndex, "");
      if (okuma?.kesinlik !== "guclu") continue;
      bulunan = { ofset: m.index, no: Number(okuma.araliklar[0]!.ilk.sayi) };
      break;
    }
    return bulunan.no;
  };
}

/** `satirSonu`nda biten tiresiz başlık satırı bir cetvelin hücresi mi: ardındaki ilk dolu satır da YALNIZ bir madde başlığı mı? */
function cetvelHucresiMi(metin: string, satirSonu: number): boolean {
  const m = uy(SONRAKI_SOZ, metin, satirSonu);
  return m !== null && (m[1] !== "" || m[2] !== "madde") && numaralariOku(metin, SONRAKI_SOZ.lastIndex, trKucuk(onekAdi(m[1]!)))?.kesinlik === "satir";
}

/** `yer`den önceki son dolu satır (sonu kırpılmış); yoksa `null`. */
function oncekiDoluSatir(metin: string, yer: number): { bas: number; son: number } | null {
  let son = yer;
  while (son > 0 && pyBosluk(metin.charCodeAt(son - 1))) son--;
  return son === 0 ? null : { bas: metin.lastIndexOf("\n", son - 1) + 1, son };
}

/** `yer`deki (satır başı) başlık, önceki satırın haber verdiği bir alıntının başı mı? Alıntı kendi kenar başlığıyla da açılmış olabilir (7524 m.3): o tek satır atlanır. */
function alintiMi(metin: string, yer: number): boolean {
  let satir = oncekiDoluSatir(metin, yer);
  if (satir !== null && satir.son - satir.bas <= ALINTI_BAKIS && ACIK_ALINTI.test(metin.slice(satir.bas, satir.son))) satir = oncekiDoluSatir(metin, satir.bas);
  return satir !== null && ALINTI_GIRISI.test(metin.slice(Math.max(satir.bas, satir.son - ALINTI_BAKIS), satir.son));
}

/** Metindeki madde başlıkları, metin sırasıyla ve tembel. `MADDE_AZAMI_ADAY` sözden sonra tarama durur ve son öğe olarak `null` verilir: eldeki liste EKSİKTİR. `ciplakSatir`: bkz. `maddeDizini`. */
function* basliklariTara(metin: string, ciplakSatir: boolean): Generator<HamBaslik | null, void, undefined> {
  const siradaki = siradakiDuzNumara(metin);
  let oncekiDuz = 0;
  let tiresiz = 0;
  let aday = 0;
  for (const m of metin.matchAll(BASLIK_SOZU)) {
    if (aday++ >= MADDE_AZAMI_ADAY) {
      yield null;
      return;
    }
    const onek = onekAdi(m[1]!);
    if (onek === "" && m[2] === "madde") continue;
    const okuma = numaralariOku(metin, m.index + m[0].length, trKucuk(onek), onek === "" ? siradaki : undefined);
    if (okuma === null) continue;
    const ilk = okuma.araliklar[0]?.ilk;
    const son = okuma.araliklar[okuma.araliklar.length - 1]?.son;
    const tiresizSatir = okuma.kesinlik === "satir";
    if (okuma.kesinlik !== "guclu" && !(ciplakSatir && tiresizSatir)) {
      if (onek !== "" || son === undefined || son.harf !== "") continue;
      const atlama = Number(son.sayi) - oncekiDuz;
      if (atlama < 1 || atlama > (tiresizSatir && tiresiz >= TIRESIZ_ALISKANLIK ? AZAMI_ATLAMA : 1)) continue;
    }
    if (tiresizSatir && cetvelHucresiMi(metin, okuma.son)) continue;
    /** Kanunun sırada beklenen maddesi: önceki düz numaranın bir fazlası ya da aynı numaranın harflisi. */
    const sirada = onek === "" && ilk !== undefined && Number(ilk.sayi) === oncekiDuz + (ilk.harf === "" ? 1 : 0);
    const alinti = !sirada && alintiMi(metin, m.index);
    if (alinti && onek !== "") continue;
    if (tiresizSatir) tiresiz++;
    if (onek === "" && son !== undefined && !alinti) oncekiDuz = Number(son.sayi);
    yield { ofset: m.index, onek, araliklar: okuma.araliklar, govde: okuma.son, tiresiz: okuma.kesinlik !== "guclu", alinti };
  }
}

// --- yürütme maddesi: kanunun son hükmü -------------------------------------------------------------------------------------

const BOSLUK = `[${PYTHON_BOSLUGU}]`;
const BU = `^(?:Bu|İşbu)${YATAY}+`;
/** Numaranın sonu ile cümle arası: nokta, tire, `(1)`, değişiklik notu. */
const YURUTME_GIRISI = yapiskan(`${BOSLUK}*(?:\\.${BOSLUK}*)?(?:${TIRE}${BOSLUK}*){0,2}(?:\\([^()\\n]{1,200}\\)${BOSLUK}*){0,4}(?=(?:Bu|İşbu)${YATAY})`);
/** Cümlenin başı: düzenlemenin adı. `Karar` bilerek yok: kararın ekindeki yönetmelik, kararın kendi yürütme maddesinden SONRA başlar. */
const YURUTME_BASI = new RegExp(`${BU}(?:[Kk]anun|[Tt]üzü[kğ]|[Nn]izamname|[Kk]ararname|Cumhurbaşkanlığı${YATAY}+Kararname|[Yy]önetmeli[kğ]|[Tt]ebliğ)`);
/** Yürütülen: düzenlemenin hükümleri ya da kendisi (`Bu Kanunu …`). Aranmazsa `Bu Kanundaki görevleri Bakanlık yürütür.` de yürütme maddesi sayılırdı. */
const YURUTULEN = new RegExp(
  `(?:[Hh][üu]kümlerini|hükmünü)(?![${HARF}])|` +
    `${BU}(?:[Kk]anunu|[Tt]üzüğü|[Nn]izamnameyi|(?:[Kk]anun${YATAY}+[Hh]ükmünde${YATAY}+)?[Kk]ararnameyi|Cumhurbaşkanlığı${YATAY}+Kararnamesini|[Yy]önetmeliği|[Tt]ebliği)(?![${HARF}])`,
);
/** Cümlenin ardındaki dipnot imleri (ayracı düşmüşse `4`) cümlenindir. */
const CUMLE_SONU = `${YATAY}?\\.?[0-9]{0,2}(?:${YATAY}?${CUMLE_IMI}){0,4}$`;
/** 1: `yürütür`/`yerine getirir` (neyi yürüttüğü de aranır); eski dildeki `… icraya … memurdur` tek başına yeter. */
const YURUTME_SONU = new RegExp(`(?:([Yy]ürütür|yerine${YATAY}getirir)|memurdur)${CUMLE_SONU}`);
/** Bentli yazımın son satırı: `Bu Kanunun; / a) … / b) … / yürütür.` */
const YURUTME_SON_SATIRI = new RegExp(`^${YATAY}*[Yy]ürütür${CUMLE_SONU}`);

/** Maddenin metni (`govde`: numaranın sonu, `bitis`: maddenin sonu) yürütme cümlesiyse cümlenin bittiği yer, değilse `null`. */
function yurutmeCumlesi(metin: string, govde: number, bitis: number): number | null {
  if (uy(YURUTME_GIRISI, metin, govde) === null || YURUTME_GIRISI.lastIndex >= bitis) return null;
  const bas = YURUTME_GIRISI.lastIndex;
  const satirSonu = (yer: number): number => {
    const n = metin.indexOf("\n", yer);
    return n < 0 || n > bitis ? bitis : n;
  };
  let son = satirSonu(bas);
  if (son - bas > YURUTME_AZAMI_KARAKTER) return null;
  const cumle = pyKirp(metin.slice(bas, son));
  if (!YURUTME_BASI.test(cumle)) return null;
  const fiil = YURUTME_SONU.exec(cumle);
  if (fiil !== null) return fiil[1] === undefined || YURUTULEN.test(cumle) ? bas + cumle.length : null;
  if (!cumle.endsWith(";")) return null;
  for (let i = 0; i < YURUTME_AZAMI_SATIR && son < bitis; i++) {
    const yer = son + 1;
    son = satirSonu(yer);
    const satir = oncekiDoluSatir(metin, son)!;
    if (satir.bas >= yer && satir.son - satir.bas <= YURUTME_AZAMI_KARAKTER && YURUTME_SON_SATIRI.test(metin.slice(satir.bas, satir.son))) return satir.son;
  }
  return null;
}

/**
 * `ofset`te başlayan madde mevzuatın YÜRÜTME maddesiyse (`Madde 239 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.`, `… icraya İcra Vekilleri Heyeti memurdur.`) cümlenin bittiği yer, değilse
 * `null`. Ardından gelen cetvel, liste ve dipnot maddenin metni değildir. `bitis`: maddenin bittiği yer (sonraki başlık). Yalnız verilen maddeye bakar: kanunun gerçekten bittiğini (yürütme maddesinden
 * sonra kendi sırası sürmüyor) bütün metni gören `maddeDizini(metin).kanunSonu` söyler.
 */
export function yurutmeSonu(metin: string, ofset = 0, bitis = metin.length): number | null {
  const soz = uy(SONRAKI_SOZ, metin, ofset);
  if (soz === null || soz[1] !== "" || soz[2] === "madde") return null;
  const okuma = numaralariOku(metin, SONRAKI_SOZ.lastIndex, "");
  return okuma === null ? null : yurutmeCumlesi(metin, okuma.son, bitis);
}

// --- madde dizini -----------------------------------------------------------------------------------------------------------

/** Noktayla biten satır, yani hüküm cümlesi (`Kapsam ......` dolgusu değil). */
const CUMLE_BITISI = new RegExp(`[^${PYTHON_BOSLUGU}.]\\.(?:${YATAY}*${CUMLE_IMI}){0,4}${YATAY}*\\n`);

/**
 * Metnin başında içindekiler listesi varsa gövdenin başladığı yer, yoksa 0. `ham`: kanun bitene kadarki başlıklar. Liste, tireli `Madde 1 –`den önceki en az iki başlıktır ve tiresiz `Madde 1 Amaç`
 * ile başlar. Başlıklarını tiresiz yazan kanunun alıntıladığı `Madde 1 –` gövdenin başı değildir; bu yüzden iki kanıt birlikte aranır:
 *   - Satırların yarıdan azı hüküm (noktayla biten satır) taşır. Biri `… A.Ş.` diye bitebilir; sonuncunun ardında ön söz olabilir, o satır tartıya girmez.
 *   - Kanun maddelerini tireli yazar: tireli başlıkların taşıdığı madde, tiresizlerinkinin yarısından çoktur.
 * Örneği görülmeyen iki sınır: satırlarının yarısı ya da çoğu noktayla biten liste tanınmaz; yürütme maddesi olmayan, maddelerinin çoğu hüküm taşımayan (mülga) tiresiz bir metnin ardına bütün bir kanun
 * eklenmişse metnin kendi maddeleri liste sanılır.
 */
function govdeBasi(metin: string, ham: readonly HamBaslik[]): number {
  const birinci = (tiresiz: boolean): number => ham.findIndex((b) => b.tiresiz === tiresiz && b.onek === "" && maddeNoYaz(b.araliklar[0]!.ilk) === "1");
  const liste = birinci(true);
  const govde = birinci(false);
  if (liste < 0 || govde <= liste + 1) return 0;
  let hukumlu = 0;
  for (let i = liste; i < govde - 1; i++) if (CUMLE_BITISI.test(metin.slice(ham[i]!.ofset, ham[i + 1]!.ofset))) hukumlu++;
  const maddeSayisi = (tiresiz: boolean): number =>
    ham.reduce((n, b) => (b.onek === "" && b.tiresiz === tiresiz ? n + Number(sonNumara(b).sayi) - Number(b.araliklar[0]!.ilk.sayi) + 1 : n), 0);
  return hukumlu * 2 < govde - 1 - liste && maddeSayisi(false) * 2 > maddeSayisi(true) ? ham[govde]!.ofset : 0;
}

/** Kanunun bittiği yer: ardından hemen sonraki numara gelmeyen ilk yürütme maddesinin cümle sonu. Cetvelin tiresiz satırı, başlıklarını tireyle yazan kanunun sırasını sürdürmüş sayılmaz. */
function kanunSonuBul(metin: string, ham: readonly HamBaslik[], bitis: number): number | null {
  for (let i = 0; i < ham.length; i++) {
    const b = ham[i]!;
    if (b.onek !== "") continue;
    const son = yurutmeCumlesi(metin, b.govde, ham[i + 1]?.ofset ?? bitis);
    if (son === null) continue;
    let j = i + 1;
    while (j < ham.length && (ham[j]!.onek !== "" || (ham[j]!.tiresiz && !b.tiresiz))) j++;
    if (j === ham.length || Number(ham[j]!.araliklar[0]!.ilk.sayi) !== Number(sonNumara(b).sayi) + 1) return son;
  }
  return null;
}

/**
 * Düz başlıkların en uzun artan dizisi, metin sırasıyla: kanunun kendi madde sırası. Yinelenen numarada önce gelen kalır. Sabır yöntemi, `duz`daki sıra numaralarıyla: `uclar[k]`, k+1 uzunluğundaki
 * dizilerin en küçük numarayla biteni; `onceki[i]`, `i`nin dizideki bir öncesi (`-1`: yok).
 */
function anaDizi(duz: readonly HamBaslik[]): HamBaslik[] {
  const uclar: number[] = [];
  const onceki: number[] = [];
  duz.forEach((b, i) => {
    let alt = 0;
    let ust = uclar.length;
    while (alt < ust) {
      const orta = (alt + ust) >> 1;
      if (once(duz[uclar[orta]!]!, b)) alt = orta + 1;
      else ust = orta;
    }
    onceki.push(uclar[alt - 1] ?? -1);
    if (alt === uclar.length || maddeNoSirala(sonNumara(b), sonNumara(duz[uclar[alt]!]!)) < 0) uclar[alt] = i;
  });
  const dizi: HamBaslik[] = [];
  for (let i = uclar[uclar.length - 1] ?? -1; i >= 0; i = onceki[i]!) dizi.push(duz[i]!);
  return dizi.reverse();
}

/**
 * Metnin madde dizini. Tek madde isteği, arşiv parçalayıcısı ve iskelet aynı dizini okur.
 *   - `basliklar`: metin sırasıyla. Cetvel hücresi, alıntı ve içindekiler satırı burada yoktur (bkz. dosya başı); fark edilemeyen yabancı madde `siraDisi`dir: düz başlıkların en uzun artan
 *     dizisinin (yürütme maddesini geçmez) dışında kalan ya da kanun bittikten sonra gelen.
 *   - `kanunSonu`: kanunun son hükmü olan yürütme cümlesinin bittiği ofset; yürütme maddesi tanınmadıysa `null`.
 *   - `taramaSonu`: tarama bir boyut sınırında durduysa taranan kısmın bittiği ofset (ondan sonrası BİLİNMİYOR), yoksa `null`.
 * `ciplakSatir`: yalnız başlık sözü ve numaradan oluşan her satır (`Madde 5`, `Ek Madde 2`) sırasına bakılmadan başlık sayılır (arşiv parçalayıcısının belgelenmiş kuralı).
 */
export type MaddeDizini = { basliklar: MaddeBasligi[]; kanunSonu: number | null; taramaSonu: number | null };
export function maddeDizini(metin: string, ciplakSatir = false): MaddeDizini {
  const ham: HamBaslik[] = [];
  let taramaSonu: number | null = null;
  for (const b of basliklariTara(metin, ciplakSatir)) {
    if (b !== null) ham.push(b);
    if (b === null || ham.length > MADDE_AZAMI_BASLIK) {
      taramaSonu = ham.pop()?.ofset ?? 0; // son başlığın maddesi nerede bitiyor, bilinmiyor
      break;
    }
  }
  const kesin = ham.filter((b) => !b.alinti);
  const kanunSonu = kanunSonuBul(metin, kesin, taramaSonu ?? metin.length);
  const bitti = (b: HamBaslik): boolean => kanunSonu !== null && b.ofset >= kanunSonu;
  const kanunda = kesin.filter((b) => !bitti(b));
  const bas = govdeBasi(metin, kanunda);
  const kalan = ham.filter((b) => !b.tiresiz || (b.ofset >= bas && !bitti(b))); // içindekiler satırı ve cetvel hücresi değil
  // Kanunun sırası yürütme maddesiyle biter. Daha büyük numara alıntıdır: art arda alıntılanan maddelerde giriş cümlesi yalnız ilkinin önündedir, ötekiler aday olarak tanınmaz.
  const yurutme = kanunSonu === null ? undefined : kanunda.at(-1);
  const dizi = anaDizi(kanunda.filter((b) => b.onek === "" && (!b.tiresiz || b.ofset >= bas) && (yurutme === undefined || b === yurutme || once(b, yurutme))));
  const basliklar: MaddeBasligi[] = [];
  let k = 0;
  for (const b of kalan) {
    if (b === dizi[k]) k++;
    const onceki = dizi[k - 1];
    const sonraki = dizi[k];
    // Alıntı adayı, ana sıradaki önceki ve sonraki maddenin arasına düşüyorsa kanunun kendi maddesidir (kanun numara atlamıştır); değilse başlık değildir.
    const sirada = b === onceki || (b.alinti && onceki !== undefined && sonraki !== undefined && once(onceki, b) && once(b, sonraki));
    if (sirada || !b.alinti) basliklar.push({ ofset: b.ofset, onek: b.onek, araliklar: b.araliklar, siraDisi: b.onek === "" && !sirada });
  }
  return { basliklar, kanunSonu, taramaSonu };
}

/** Dizindeki `i` inci başlığın maddesi `metin.slice(bas, son)`dur; `[son, bitis)` ona ait olmayan kuyruktur: yürütme maddesinden sonra gelen cetvel, liste, dipnot (öbür maddelerde boş). */
export function maddeSiniri(metin: string, { basliklar, kanunSonu, taramaSonu }: MaddeDizini, i: number): { bas: number; son: number; bitis: number } {
  const bas = basliklar[i]!.ofset;
  const bitis = basliklar[i + 1]?.ofset ?? taramaSonu ?? metin.length;
  return { bas, son: kanunSonu !== null && bas < kanunSonu && kanunSonu < bitis ? kanunSonu : bitis, bitis };
}

/** Bütün başlıklar; bir boyut sınırı aşılırsa `null` (eksik liste "bütün maddeler" diye sunulamaz). */
export function maddeBasliklari(metin: string): MaddeBasligi[] | null {
  if (metin.length > MADDE_METIN_AZAMI_KARAKTER) return null;
  const d = maddeDizini(metin);
  return d.taramaSonu === null ? d.basliklar : null;
}

/** Aralık bu maddeyi kapsıyor mu? Önekleri aynı olmalıdır; harfli madde ancak uçlardan biriyse ya da sayısı ÜST ucunkiyle aynıysa kapsanır (`1-13/E` 13/A'yı içerir; `6 ilâ 11` 8/A'yı içermez). */
export function kapsar(a: MaddeAraligi, hedef: MaddeNo, ayni: (a: MaddeNo, b: MaddeNo) => boolean): boolean {
  if (ayni(a.ilk, hedef) || ayni(a.son, hedef)) return true;
  if (!ayni({ ...hedef, onek: a.ilk.onek }, hedef) || (hedef.harf !== "" && a.son.sayi !== hedef.sayi)) return false;
  return maddeNoSirala(a.ilk, hedef) < 0 && maddeNoSirala(hedef, a.son) < 0;
}

/**
 * `maddeAyiklaDetay` sonucu. `bulunamadi` YALNIZ kanıtlıdır: bütün başlıklar tarandı ve hedef yok. `sinir_asildi` taramanın bittiğini söylemez
 * (`metin`: `MADDE_METIN_AZAMI_KARAKTER` aşıldı, hiç taranmadı; `baslik`: hedef bulunmadan `MADDE_AZAMI_BASLIK` başlık geçildi): "yok" denemez. `gecersiz`:
 * metin dize değil ya da `madde_no` biçimi bozuk/uzun (girdi hatası).
 *
 * `bulundu` ile gelenler çağıranın söylemesi gerekenlerdir:
 *   - `baslik`: maddenin alındığı başlık (kanundaki yazımı `maddeNoYaz` ile okunur).
 *   - `birebir`: istenen numara başlıkta harfi harfine var ya da aralığının içinde; `false`: kanunda yalnız `I`/`İ` ya da muvakkat/geçici yazımı ayrılan madde var (41/I istendi, 41/İ döndü).
 *   - `ortak`: başlık birden çok maddenin (`Madde 6 ilâ 11 – (Mülga: …)`); metin hepsi için aynıdır.
 *   - `siraDisi`: madde metne eklenmiş başka bir düzenlemenin olabilir: düz maddede `baslik.siraDisi`, önekli maddede kanunun yürütme maddesinden sonra gelmesi.
 *   - `oburleri`, `belirsiz` (yalnız önekli maddede; düz maddenin yineleneni `siraDisi`dir): aynı önek ve numarayı taşıyan öbür başlıkların sayısı; `belirsiz`: hangisinin kanunun kendi maddesi olduğu
 *     yerinden anlaşılmıyor (yürütme maddesinden önce tek başlık yok), ilki döndü.
 *   - `oburYazim`: `geçici 1` istendi ve bulundu ama kanunda `muvakkat 1` de var (ya da tersi): öbürünün numarası; yoksa `null`.
 *   - `ayrilan`: madde yürütme maddesiyse ardından gelip metne ALINMAYAN cetvel/liste/dipnotun karakter sayısı; yoksa 0.
 */
export type MaddeAyiklamaSonucu =
  | {
      tur: "bulundu";
      metin: string;
      baslik: MaddeBasligi;
      birebir: boolean;
      ortak: boolean;
      siraDisi: boolean;
      oburleri: number;
      belirsiz: boolean;
      oburYazim: MaddeNo | null;
      ayrilan: number;
    }
  | { tur: "bulunamadi" }
  | { tur: "gecersiz" }
  | { tur: "sinir_asildi"; sinir: "metin" | "baslik" };
export type BulunanMadde = Extract<MaddeAyiklamaSonucu, { tur: "bulundu" }>;

/** `geçici 1` için `muvakkat 1` ve tersi; öbür maddelerde `null`. */
export const oburYazimi = (no: MaddeNo): MaddeNo | null => (no.onek === "geçici" ? { ...no, onek: "muvakkat" } : no.onek === "muvakkat" ? { ...no, onek: "geçici" } : null);

/** Bütün metinden tek maddeyi ayıklar ve sonucun neden bulunamadığını ayırt eder (bkz. `MaddeAyiklamaSonucu`). Saf ve eşzamanlıdır; iş sınırlıdır (bkz. dosya başı). `ciplakSatir`: bkz. `maddeDizini`. */
export function maddeAyiklaDetay(metin: unknown, maddeNo: unknown, ciplakSatir = false): MaddeAyiklamaSonucu {
  const hedef = maddeNoCoz(maddeNo);
  if (hedef === null || typeof metin !== "string") return { tur: "gecersiz" };
  if (metin.length > MADDE_METIN_AZAMI_KARAKTER) return { tur: "sinir_asildi", sinir: "metin" };
  const dizin = maddeDizini(metin, ciplakSatir);
  const { basliklar, kanunSonu } = dizin;
  const tasiyor = (b: MaddeBasligi, no: MaddeNo, ayni: typeof maddeNoTam): boolean => b.araliklar.some((a) => kapsar(a, no, ayni));
  // `Madde 1 ilâ 13 – (…)` satırının hemen ardındaki `Madde 13- …` maddenin kendisidir; araya başka başlık girdiyse aynı numara alıntıdır.
  const ardindakiKendisi = (i: number): boolean => ortakMi(basliklar[i]!) && basliklar[i + 1] !== undefined && !ortakMi(basliklar[i + 1]!) && tasiyor(basliklar[i + 1]!, hedef, maddeNoTam);
  const bul = (ayni: typeof maddeNoTam): number[] => basliklar.flatMap((b, i) => (tasiyor(b, hedef, ayni) && !ardindakiKendisi(i) ? [i] : []));
  let yerler = bul(maddeNoTam);
  const birebir = yerler.length > 0;
  if (!birebir) {
    if (dizin.taramaSonu !== null) return { tur: "sinir_asildi", sinir: "baslik" }; // harfi harfine eşleşen, taranmayan kısımda olabilir
    yerler = bul(maddeNoAyni);
    if (yerler.length === 0) return { tur: "bulunamadi" };
  }
  const i = yerler[0]!;
  const baslik = basliklar[i]!;
  const { bas, son, bitis } = maddeSiniri(metin, dizin, i);
  const onekli = hedef.onek !== "";
  const kanundan = yerler.filter((y) => kanunSonu !== null && basliklar[y]!.ofset < kanunSonu).length;
  const obur = oburYazimi(hedef);
  return {
    tur: "bulundu",
    metin: pyKirp(metin.slice(bas, son)),
    baslik,
    birebir,
    ortak: ortakMi(baslik),
    siraDisi: onekli ? kanunSonu !== null && baslik.ofset >= kanunSonu : baslik.siraDisi,
    oburleri: onekli ? yerler.length - 1 : 0,
    belirsiz: onekli && yerler.length > 1 && kanundan !== 1,
    oburYazim: birebir && obur !== null && basliklar.some((b) => tasiyor(b, obur, maddeNoTam)) ? obur : null,
    ayrilan: pyKirp(metin.slice(son, bitis)).length,
  };
}

/**
 * Bütün metinden tek maddeyi ayıklar; bulunamazsa, girdi geçersizse ya da bir boyut sınırı aşılırsa `null` (Python `madde_ayikla` ile aynı). Nedeni ayırt etmek
 * gerekiyorsa `maddeAyiklaDetay` kullanılır. Saf ve eşzamanlıdır.
 */
export function maddeAyikla(metin: unknown, maddeNo: unknown): string | null {
  const s = maddeAyiklaDetay(metin, maddeNo);
  return s.tur === "bulundu" ? s.metin : null;
}
