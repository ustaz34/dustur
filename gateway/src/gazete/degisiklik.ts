// Değiştiren metinden etkilenen düzenlemeler (tasarım 2026-12-27 proje aboneliği §6.3): hangi kanunun hangi maddesi değişti, eklendi, kalktı.
//
// YÖNTEM. Metnin her kendi maddesi (`jeton.ts`) soldan sağa okunur: düzenleme ve madde atıfları (`atif.ts`) birikir, bir işlem sözü (`değiştirilmiştir`, `eklenmiş ve`, `yürürlükten kaldırılmıştır`)
// görülünce o ana kadar birikenler onun nesnesi olur. Tırnak içi (yeni metin, ibare) okunmaz; yalnız yeni maddenin numarası oradan alınır.
//   - Değişen sayılmayan atıf: geçmiş (`7599 sayılı Kanunla değişik`, `… 3 üncü maddesiyle eklenen`), anma (`… 5 inci maddesi uyarınca`), yer (`5 inci maddesinden sonra gelmek üzere`), istisna (`14 üncü maddesi hariç`), `bu Kanun`.
//   - `eklendi` ve `kaldirildi` maddenin BÜTÜNÜ içindir. Fıkrası eklenen ya da kalkan madde `degisti`dir.
//   - Kanunun bütünüyle kalktığı ancak açıkça yazıyorsa söylenir (`… Kanunu yürürlükten kaldırılmıştır`). `… Kanunu ile kurulan Genel Müdürlük kaldırılmıştır`, `… listesinden çıkarılmıştır`: `degisti`, `maddeler: null`.
//   - Kanunun eki (cetvel, liste, tarife) `[EK_CETVEL]`dir, maddelerden ayrı kayıttır: yeni cetvel `eklendi`, bütünü kalkan `kaldirildi`, içi değişen `degisti`. Değiştiren metnin kendi eki sayılmaz.
//   - Yürürlük maddesinde anılanlar değişen değildir.
//   - İşlemin yeni nesnesi yoksa (`…, ikinci fıkrası yürürlükten kaldırılmış`) önceki nesne sürer.
//
// SESSİZ DÜŞME YOK. Kanunu bilinip maddesi okunamayan `maddeler: null` verir. Yüklemi tanınmayan cümle de (`… 7 nci maddesi kaynaştırılmıştır`) kanununu `maddeler: null` ile yazar. Değiştirme cümlesinin nesnesi hiç okunamazsa cümlede anılan son kanun `maddeler: null` ile yazılır; o da yoksa kayıt
// kimliksizdir (`adres` ve `ad` null), `olayKur` onu `duzenleme` bilinmeyeni yapar.
//   - Bilerek yazılmayanlar: kendi hükmünün süresi (`4 üncü madde … altı ay sonra yürürlükten kalkar`), yetki (`kaldırılmasına karar verilir`), hesap (`oranında artırılarak uygulanır`), yer ve unvan adı.
//   - Metni değiştirmeden farklı uygulatan cümle (`… 26 ncı maddesi aşağıdaki şekilde uygulanır`) `degisti` sayılır.
//
// `simdi`: yeni metin tırnaktaysa o; değilse değişikliği anlatan söz, gazetedeki yazımıyla (`… “a” ibaresi “b” şeklinde değiştirilmiştir`). Bütünüyle kalkan maddede null.

import { ayracSonu, cekim, MADDE_ONEKLERI, maddeListesi, numaraliDuzen, numarasizDuzen, siraSozuMu, tersMadde, yaziylaMadde, type Duzen, type DuzenAtfi, type DuzenTuru, type MaddeAtfi } from "./atif";
import { aciyorMu, duzlestir, jetonla, kendiMaddeleri, TIRNAKLAR, type Jeton } from "./jeton";
import { ALINTI_AZAMI, EK_CETVEL, type Etkilenen, type Islem } from "./tipler";

type Fiil = "degistir" | "ekle" | "kaldir";
/** `kesin`: `-mıştır`; `genis`: `yürürlükten kalkar`; `yari`: `-mış ve`; `ulac`: `-erek`; `ad`: `-masına karar verilmiştir`. */
type IslemSozu = { t: "islem"; fiil: Fiil; bicim: "kesin" | "genis" | "yari" | "ulac" | "ad"; bas: number; son: number };
/** `eki (II) sayılı listenin`. `kendi`: `ekli (1) sayılı listede`; önünde `… Kanuna` yoksa değiştiren metnin kendi ekidir. `numarali`: ek sözü olmadan `(1) sayılı cetvelinden`. */
type CetvelAtfi = { t: "cetvel"; bicim: "eki" | "kendi" | "numarali"; yer: CetvelYeri; bas: number; son: number };
/** `ici`: `cetvelin (B) bölümü`, `cetvele`; `kendisi`: `cetvel eklenmiştir`; `yani`: `cetvelden sonra gelmek üzere`. */
type CetvelYeri = "ici" | "kendisi" | "yani";
/** İşlem listesinde olmayan edilgen geçmiş yüklem: `kaynaştırılmıştır`. `anlatim`: değişiklik bildirmeyen (`gösterilmiştir`). */
type Yuklem = { t: "yuklem"; anlatim: boolean; bas: number; son: number };
type Oge = DuzenAtfi | MaddeAtfi | IslemSozu | CetvelAtfi | Yuklem | { t: "cumle" | "haric" | "sayisiz"; bas: number; son: number };

/** Bir işlemin nesnesi. `maddeler` yoksa düzenlemenin kendisi. */
type Hedef = {
  duzenler: readonly Duzen[];
  /** Atfın jetonları, `son` dışarıda. */
  bas: number;
  son: number;
  madde: { liste: string[] | null; tam: boolean | null } | null;
  /** Düzenlemenin kendisi nesne mi: maddesi okununca değildir; eki ya da cetveli anılıyorsa yine odur. */
  cozuldu: boolean;
  ekli: boolean;
  /** Nesne düzenlemenin cetveli, listesi, tarifesi. */
  cetvel?: CetvelYeri;
  istisna: boolean;
  /** Ekini almamış ya da «tamamı» denmiş: kalkarsa bütünüyle kalkar. */
  butun: boolean;
  /** `yürürlükten kaldırılmış` olanın bir bölümü değil, hükümleri: `Kanunun … hükümleri`. */
  hukum: boolean;
};

/**
 * Uygulanan işlem. `son`: sözünün, `cumle`: cümlesinin bittiği jeton; `yersiz`: işlem sözü okunamadı. Nesnesi sözden: `ek`: ek, cetvel, tip sözleşme; `madde`: içinde madde de anılıyor; `parca`: fıkra, bent, ibare;
 * `yeniMadde`: `aşağıdaki [ek] madde`, `aşağıdaki hüküm` geliyorsa öneki (`""`: öneksiz).
 */
type Uygulanan = { son: number; cumle: number; duzenler: readonly Duzen[]; fiil: IslemSozu["fiil"]; yersiz: boolean; ek: boolean; madde: boolean; parca: boolean; yeniMadde: string | null };

/** Maddenin bir işleminden çıkan kayıt; madde bitince `Okuyucu`ya geçer. */
type Satir = {
  d: Duzen;
  maddeler: string[] | null;
  islem: Islem;
  butunuyle: boolean;
  simdi: string | null;
  cetvel: boolean;
  /** Numarası atıftan değil, yeni metnin başlığından gelen maddeler. */
  yeni: Set<string>;
  /** `4857 sayılı Kanunun aşağıdaki hükümleri …:` maddeleri listede okundu. */
  okundu: boolean;
  /** `aşağıdaki [geçici] madde eklenmiştir`: yeni metinden yalnız bir madde gelir; kalan başlıklar yapısal ağa kalır. */
  tekil?: boolean;
};
type Ekle = (duzenler: readonly Duzen[], liste: string[] | null, islem: Islem, ek?: { butunuyle?: boolean; cetvel?: boolean; yeni?: boolean; tekil?: boolean }) => void;
const KIMLIKSIZ: readonly Duzen[] = [{ adres: null, ad: null, tur: "kanun" }];
/** Metnin bütününden çıkacak en çok kayıt ve madde numarası. Gerçek metin yanına yaklaşmaz; aynı yeni metni paylaşan binlerce işlem çıktıyı karesel büyütür. Aşılırsa kimliksiz kayıt düşer. */
const KAYIT_AZAMI = 100_000;
/** Sonraki madde sözünün bakacağı en çok nesne: gerçek cümlede birkaç tanedir, sınır süre içindir. */
const ACIK_AZAMI = 200;

// --- sözcükler ------------------------------------------------------------------------------------------------

const FIIL = /^(değiştiril|değiş|düzeltil|düzenlen|belirlen|ertelen|durdurul|yükseltil|arttırıl|artırıl|indiril|düşürül|numaralandırıl|birleştiril|güncellen|uyarlan|uzatıl|konul|eklen|kaldırıl|çıkarıl|çıkartıl|silin|lağvedil|lağvolun|yapıl|kalk|ettiril|edil|olun)(m[ıiuü]ş(t[ıiuü]r)?|[ea]rek|arak|m[ea]s[ıi]n[ea]|m[ea]s[ıi]|[ıi]r|ar|[ea]ca[kğ]t[ıi]r)$/u;
/** Kurallardan başka şeyler için de kullanılan işlemler: `kadrolar ihdas edilmiştir`, `sermaye olarak konulmuştur`, `borçlar silinmiştir`. */
const ZAYIF_KOK = /^(?:uzatıl|konul|silin|belirlen)/u;
const zayifMi = (j: readonly Jeton[], o: IslemSozu): boolean => ZAYIF_KOK.test(soz(j, o.bas)) || /^(?:ihdas|iptal)$/u.test(soz(j, o.bas - 1));
const EDILGEN_GECMIS = /(?:[ıiuü]l|[ıiuüae]n)m[ıiuü]şt[ıiuü]r$/u;
const ANLATIM = /^(?:gösteril|belirtil|belirlen|düzenlen|tanımlan|öngörül|sayıl|açıklan|hazırlan|işlen|yazıl|anıl|bulun|kullanıl|veril|yapıl|kurul|değin|sağlan)/u;
/** Cumhurbaşkanı kararı ve kararnamesinde bunlar da kanunu anlatır. Kanun metninde sayılmazlar: orada tanınmayan yüklem gerçek değişikliktir (4915 m.34 → 2521). Son iki sözcükte aranır. */
const GENIS_ANLATIM = /^(?:(?:hükme|kurala) bağlan|altına alın|yetkili kılın|(?:istisna|ifade|tespit) edil|(?:müstesna|zorunlu) tutul|\S* (?:bırakıl|hükmolun|tanın|getiril))/u;
/** O öbeklerle kurulan değişiklik: `yeniden tespit edilmiştir`, `“%50” şekline getirilmiştir`. Son dört sözcükte aranır. */
const ACIK_DEGISIKLIK = /(?:^| )(?:yeniden \S+(?: \S+)?|(?:haline|şekline) getiril\S+|aşağıdaki şekilde tespit \S+)$/u;
/** `değiştirilmiş olan`, `kaldırılmış sayılır`: işlem değil, anlatım. */
const YARI_SONRASI = new Set([",", ";", ":", "ve", "veya", "olup", "ile", "ayrıca", "(", "."]);
/** Değişikliğin geçmişini anlatan sıfatlar: `Kanunla değişik`, `maddesiyle eklenen`. */
const GECMIS = new Set(["değişik", "değişen", "değiştirilen", "eklenen", "kaldırılan", "düzenlenen", "getirilen", "onaylanan", "edilen", "verilen", "yapılan", "mülga", "numaralandırılan", "çıkarılan", "muaddel"]);
/** Aynısı `olan` ile: `… Kanun ile değiştirilmiş olan`, `… ile ortadan kalkmamış olan`. */
const GECMIS_OLAN = /^(?:değiş|değiştiril|eklen|kaldırıl|kalk|düzenlen|getiril|onaylan|edil|veril|yapıl|çıkarıl|numaralandırıl)(?:m[ae])?m[ıi]ş$/u;
const GECMIS_ARASI = new Set(["yürürlükten", "ortadan", "yeniden", "ilga", "kabul", "tadil", "ihdas", "teselsül", "ilave", "sonradan", "birlikte", "başlığı", "başlığıyla", "aynen"]);
const ANMA = new Set(["uyarınca", "gereğince", "gereği", "kapsamında", "kapsamındaki", "kapsamına", "kapsamından", "çerçevesinde", "göre", "istinaden", "dayanılarak", "dayanarak", "tabi", "mucibince", "doğrultusunda", "bağlamında", "uygun", "saklı", "saklıdır"]);
const ANMA_KOKU = /^(?:uygulan|geçerli|atıf|atfen)/u;
/** Yönelme ekinden sonra anma: `maddesine ilişkin`, `Kanuna aykırı`. */
const ANMA_YONELME = new Set(["ilişkin", "dair", "aykırı", "rağmen"]);
/** Ardında ibare, fıkra ya da tutar yoksa anma: `maddesinde belirtilen usul`; `maddesinde yazılı cezalar iki katına çıkarılmıştır` anma değildir. */
const ANMA_ZAYIF = new Set(["belirtilen", "öngörülen", "sayılan", "düzenlenen", "tanımlanan", "yazılı", "gösterilen"]);
const PARCA = /^(?:fıkra|ben[td]|cümle|ibare|paragraf|başlı[kğ]|satır|sütun|cetvel|liste|tablo|tarife|çizelge|bölüm|kısım|kısm)/u;
const TUTAR = /^(?:ceza(?:lar|sı)|tutar|miktar|oran|hadler|süre(?![çk])|liralık)/u;
const HUKUM = /^(?:hüküm|hükm)/u;
const EK_SOZU = /^(?:(?:eki(?:n(?:in|e|de|deki|den))?|ekli|bağlı)$|ekleri|cetvel|liste|tarife|tablo|çizelge)/u; // `26 Ekim` ek değildir
const CETVEL = /^(?:cetvel|liste|tarife|tablo|çizelge)/u;
const CETVEL_YALIN = /^(?:cetvel(?:ler)?i?|(?:liste|tarife|çizelge)(?:ler|leri|si)?|tablo(?:lar|ları|su)?)$/u;
/** `… Kanunu Medeninin tatbikı`: kanun sözünden sonra tamlayan gelirse söz sürüyor, cümlenin öznesi o kanun değildir. */
const TAMLAYAN = /\p{L}{2}n[ıiuü]n$/u;
const CETVEL_EKI: Readonly<Record<string, CetvelAtfi["bicim"]>> = { eki: "eki", ekindeki: "eki", ekinde: "eki", ekli: "kendi", bağlı: "kendi", merbut: "kendi", ilişik: "kendi" };
const DUZENLEME_SOZU = /^(?:kanun|yasa|kararname|khk|cbk|yönetmeli|tebliğ|tüzü|karar)/u;
/** `kurulan`, `verilen`: `… Kanun ile kurulan Genel Müdürlük`te kalkan kanun değildir. */
const SIFAT_FIIL = /^\p{L}+[ıiuüae][ln][ae]n(?:l[ae]r\p{L}*)?$/u;
const ADIYLA_BIRLIKTE = /^başlı[kğ](?:ıyla)?$/u;
/** `iki katına çıkarılmıştır`: artırma, kaldırma değil. */
const ARTIRMA = /^(?:katına|liraya|lirasına|yıla|yılına|aya|güne|gününe|yaşına|puana|oranına|kişiye|üyeye)$/u;
const DEGISTIRME_IZI = /^(?:aşağıdaki|şeklinde|şekilde|olarak|yürürlükten|metninden|metnine|teselsül|ibare)/u;

const MADDE_NUMARASI = /^(?:\d|[-–(])/;
const UYGULANMASI = /^uygulanmas[ıi](?:n[ıi]n)?$/u;
const ERTELEME = /^(?:ertelen|durdurul)m/u;
/** `maddesinin uygulanması 31/12/2027 tarihine kadar ertelenmiştir`: metni değiştirmez ama farklı uygulatır. `i`: `uygulanması`. */
function erteleniyorMu(j: readonly Jeton[], i: number): boolean {
  for (let k = i + 1; k < Math.min(j.length, i + 16) && !cumleSonuMu(j, k); k++) if (ERTELEME.test(j[k]!.s)) return true;
  return false;
}

/** Oranı, tutarı, süreyi kanunun verdiği yetkiyle belirleyen yüklem. Son iki sözcükte aranır. */
const BELIRLEME = /(?:^tespit edil|(?:^| )belirlen)\S+$/u;
/** `Ek-2’si aşağıdaki şekilde`, `ekli (2) sayılı Tip Sözleşme`, `ekli Usul ve Esaslar`. `ek madde`, `ek 3 üncü madde` ek değildir. */
const EK_NESNESI = / (?:ek(?:li|i|ine|inde|indeki|inin|ini|leri\p{L}*)? (?!madde|\d|-|fıkra|cümle|ben[td]|geçici|olarak)|ek [-–—‒―−] ?(?:\d|\p{L} )|ek \d+ (?!madde|[ıiuü]?nc|ve |, |ile |ila )|(?:cetvel|liste|tarife|tablo|çizelge)\p{L}* |(?:sözleşme|protokol|statü)(?:s?i|s?ini?n|y?e|sine)? |tüzü[kğ]\p{L}* |usul ve esas)/u;
const PARCA_NESNESI = / (?:fıkra|ben[td]|cümle|ibare|paragraf)\p{L}* (?:, )?(?:(?:aşağıdaki|şu) (?:şekilde|gibi|şekliyle) )?(?:yeniden )?$/u;
const EK_METNININ = /^(?:sözleşme|esaslar|protokol|statü|yönerge|şartname)\p{L}*[ıiuü]n$/u;
/** Yeni metnin duyurusu yalındır: `aşağıdaki fıkra`, `aşağıda yazılı ek madde`. `aşağıdaki bentlerde sayılanlar`, `aşağıdaki fıkra hükümleri` değildir. */
const YENI_PARCA = /^(?:(?:madde|fıkra|bent|cümle|ibare|paragraf)(?:ler|lar)?|(?:satır|sıra|cetvel|liste)(?:l[ae]r)?(?:s?[ıiuü])?)$/u;
/** `“a” ibaresi`, `“b” cümleleri`. `“a” ibaresinden sonra` değildir. */
const YAPI_ADI = /^(?:madde|fıkra|ben[td]|cümle|ibare|paragraf|satır|sıra|cetvel|liste)(?:l[ae]r)?(?:s?[ıiuü])?$/u;
/** `maddesinin başlığı “X” olur`, `“X” hâline gelir`, `“X” şeklini alır`: başlığı anlatan değil, yenisini veren yüklem. `başlığı “X” olan`, `“X” şeklinde anılan` değildir. */
const YENI_BASLIK = /^(?:(?:olur|olmuştur|olacaktır|okunur)(?: |$)|(?:olarak|(?:şekl|biçim)ind?e|h[aâ]line)(?! \S*[ae]n$)|(?:şekl|biçim|h[aâ]l)ini al(?:ır|mıştır|acaktır)$)/u;
const TEK_TIRNAK = /['‘’‚‛]/;
/** Tek tırnaklı başlığın en çok sözü. */
const BASLIK_AZAMI = 40;
const ESSIZ_TIRNAK = /^["“”„‟«»″＂]/;
/** Tırnağın içinde kalmış değiştirme sözü: `6100 sayılı Kanunun 7 nci maddesinde yer alan … ibaresi`, `… Kanuna aşağıdaki fıkra`; ibarenin tırnağında kesilmiş olabilir (`yer alan "`). */
const TIRNAKTA_DEGISEN =
  /(?<!\d)(\d{1,5}) sayılı (?:\p{L}[\p{L}'’]*,? ){0,20}?Kanun(?:u?['’]?(?:n?un|n?a))?(?![\p{L}'’])[^.]{0,200}?(?:ibare(?:si|leri|sinden)|(?:yer ?alan|geçen) ?["“”]|aşağıdaki (?:şekilde|gibi|(?:ek |geçici )?(?:madde|fıkra|bent|cümle|hüküm|ibare))|yürürlükten kaldırıl|(?:eklen|değiştiril|çıkarıl)(?:miş|ir|ecek))/gu;
const KANUNA_GORE = /^(?:göre|t[aâ]bi|aykırı|uygun|istinaden|dayan|ilişkin|ait|karşı|atıf|atfen|yapılan)/u;
const DUYURU_ARASI = /^(?:yazılı|gösterilen|belirtilen|yer|alan|yeni|ek|geçici|geçıcı|mükerrer|numaralı|sayılı|ve|ile|başlık|madde başlığı)$/u;
/** Tırnaklar arasındaki bağ: `“…” ve “…”`. */
const TIRNAK_BAGI = /^(?:ve|ile|ila|veya)$/u;
const GEREKCE = /^(?:gereğince|uyarınca|istinaden|dayanılarak)$/u;
/** Kararın yüklemi, son iki sözcük: `karar verilmiştir`, `aşağıdaki kararlar alınmıştır`. */
const KARAR_YUKLEMI = /^karar(?:lar)? (?:verilmiştir|alınmıştır)$/u;

const soz = (j: readonly Jeton[], i: number): string => j[i]?.s ?? "";
const sozler = (j: readonly Jeton[], bas: number, son: number): string => j.slice(Math.max(0, bas), son).map((t) => (t.tur === "soz" ? t.s : ".")).join(" ");
/** `i`deki yüklem değiştirmiyor, var olan kuralı anlatıyor. */
const anlatimMi = (j: readonly Jeton[], i: number, genis: boolean): boolean => ANLATIM.test(j[i]!.s) || (genis && GENIS_ANLATIM.test(sozler(j, i - 1, i + 1)) && !ACIK_DEGISIKLIK.test(sozler(j, i - 3, i + 1)));

function islemSozu(j: readonly Jeton[], i: number): IslemSozu | null {
  const m = FIIL.exec(j[i]!.s);
  if (m === null) return null;
  const [, kok, ek] = m as unknown as [string, string, string];
  const once = soz(j, i - 1);
  let fiil: Fiil;
  if (kok === "ettiril" || kok === "edil" || kok === "olun") {
    if (once === "ilga" || once === "lağv") fiil = "kaldir";
    else if (/^(?:teselsül|tadil|ikame|iptal)$/u.test(once)) fiil = "degistir";
    else if (once === "ilave" || once === "ihdas") fiil = "ekle";
    else return null;
  } else fiil = kok === "eklen" ? "ekle" : /^(?:kald|kalk|çıkar|silin|lağv)/u.test(kok) && !ARTIRMA.test(once === "," ? soz(j, i - 2) : once) ? "kaldir" : "degistir";
  if (kok === "yapıl" && !/^(?:değişiklik(?:ler)?|ekleme(?:ler)?|düzeltme(?:ler)?)$/u.test(once)) return null;
  if (kok === "konul" && once === "yürürlüğe" && soz(j, i - 2) !== "yeniden") return null;
  if (kok === "belirlen" && once !== "yeniden") return null;
  if ((kok === "ertelen" || kok === "durdurul") && !j.slice(Math.max(0, i - 15), i).some((t) => UYGULANMASI.test(t.s))) return null;
  if (kok === "düzenlen" && ![1, 2, 3, 4].some((n) => /^(?:yeniden|aşağıdaki|şekilde|şeklinde)$/u.test(soz(j, i - n)))) return null; // `3 üncü maddesinde düzenlenmiştir`
  const kur = (bicim: IslemSozu["bicim"]): IslemSozu => ({ t: "islem", fiil, bicim, bas: i, son: i + 1 });
  // `… Kararda Değişiklik Yapılmasına Dair ekli Kararın yürürlüğe konulmasına karar verilmiştir`: düzenlemenin adıdır
  if (/^m[ea]s/u.test(ek)) return !/^(?:dair|ilişkin|hakkında)$/u.test(soz(j, i + 1)) && kararVerildiMi(j, i + 1) ? kur("ad") : null;
  if (/t[ıiuü]r$/u.test(ek)) return /^m/u.test(ek) || once === "yürürlükten" ? kur("kesin") : null;
  if (/^(?:[ıi]r|ar)$/u.test(ek)) return once === "yürürlükten" && soz(j, i - 2) !== "kendiliğinden" ? kur("genis") : null; // `karar kendiliğinden yürürlükten kalkar`: koşullu sonuç
  if (/^(?:erek|arak)$/u.test(ek)) return kok === "değiş" ? null : kur("ulac");
  if (kok === "değiş") return null;
  return j[i + 1] === undefined || j[i + 1]!.tur === "alinti" || YARI_SONRASI.has(j[i + 1]!.s) ? kur("yari") : null;
}

/** `… yürürlükten kaldırılmasına … karar verilmiştir.` `… karar verilir` yetkidir, işlem değil. */
function kararVerildiMi(j: readonly Jeton[], i: number): boolean {
  for (let k = i; k < Math.min(j.length, i + 80); k++) {
    if (/^kararlaştırılmış/u.test(j[k]!.s) || (j[k]!.s === "karar" && /^verilmiş/u.test(soz(j, k + 1)))) return true;
    if (cumleSonuMu(j, k)) return false;
  }
  return false;
}

const YUKLEM = /(?:[ıiuüae]r|[dt][ıiuü]r|l[ae]r|m[ae]z|[dt][ıiuü]|yor|c[ae]k)$/u;
const AD_SOZU = /^(?:kanun|madde|hüküm|kararname|fıkra|ben[td]|cümle|ibare|cetvel|liste|yönetmeli|tebliğ)/u;

/** Yüklemle biten nokta. `5. Maddesi`, `T.C.`, `… “son fıkrasına”. (e) bendinde`, `a) 5434 sayılı Kanunun 2 nci maddesi.` cümleyi bitirmez: işlemi sonra gelir. */
function cumleSonuMu(j: readonly Jeton[], i: number): boolean {
  if (j[i]!.s !== ".") return false;
  let k = i - 1;
  while (k > i - 5 && (soz(j, k) === ")" || soz(j, k + 1) === ")" || soz(j, k + 2) === ")")) k--; // dipnot imi: `… kaldırılmıştır (1).`
  const sonra = j[i + 1];
  return j[k]?.tur === "soz" && YUKLEM.test(j[k]!.s) && !AD_SOZU.test(j[k]!.s) && (sonra === undefined || sonra.satirBasi || sonra.buyuk || sonra.tur !== "soz");
}

/** `k`: cetvel sözü. */
function cetvelYeri(j: readonly Jeton[], k: number): CetvelYeri {
  const sonra = soz(j, k + 1);
  if (/d[ae]n$/u.test(soz(j, k)) && /^(?:sonra|önce)/u.test(sonra)) return "yani";
  if (!CETVEL_YALIN.test(soz(j, k))) return "ici";
  if (sonra === "(") return /^(?:sayılı|numaralı)$/u.test(soz(j, ayracSonu(j, k + 1) ?? k)) ? "kendisi" : "ici"; // `liste (VI) sayılı cetvel olarak`; `cetvel (B) bölümü`
  return j[k + 1] === undefined || j[k + 1]!.tur === "im" || /^(?:ve|veya|ile|olarak|aşağıdaki|yürürlükten|meriyetten|ilga)$/u.test(sonra) || FIIL.test(sonra) ? "kendisi" : "ici";
}

/** Bir kanunun cümlede birkaç cetvel sözü varsa: içi değişen cetvel ağır basar. */
const cetvelBirlestir = (a: CetvelYeri | undefined, b: CetvelYeri): CetvelYeri => (a === "ici" || b === "ici" ? "ici" : a === "kendisi" ? a : b);

/** `eki (I) sayılı Ek Gösterge Cetvelinin`, `ekli cetvelde`, `bağlı (1) sayılı tarife`, `(1) sayılı cetvelinden`. Maddenin içindeki numarasız tablo ek değildir. */
function cetvelAtfi(j: readonly Jeton[], i: number): CetvelAtfi | null {
  if (j[i]!.s === "bağlı" && j[i]!.buyuk) return null; // çizelgenin adında: `… Yan Dalları, Bağlı Ana Dalları ve … Dair Çizelgeye`
  const ek = CETVEL_EKI[j[i]!.s];
  let k = ek === undefined ? i : i + 1;
  if (j[k]?.s === "(") {
    const s = ayracSonu(j, k);
    if (s === null || s - k > 6) return null;
    k = s;
  } else if (ek !== undefined && j[k + 1]?.s === "sayılı") k++; // `eki I sayılı cetvel`
  const sayili = soz(j, k) === "sayılı" || (ek !== undefined && soz(j, k) === "numaralı");
  if (sayili) k++;
  if (ek === undefined && !sayili) return null;
  for (let n = 0; n < 7; n++, k++) {
    const t = j[k];
    if (t?.tur !== "soz") return null;
    if (CETVEL.test(t.s)) return { t: "cetvel", bicim: ek ?? "numarali", yer: cetvelYeri(j, k), bas: i, son: k + 1 };
    if (!t.buyuk && t.s !== "kadro" && t.s !== "ve") return null;
  }
  return null;
}

function ogeler(metin: string, j: readonly Jeton[], { genisAnlatim = false, kararVerme = false }: OkumaSecenegi): Oge[] {
  const karar = genisAnlatim || kararVerme;
  const sonuc: Oge[] = [];
  const okunan = { son: 0 };
  for (let i = 0; i < j.length; ) {
    const t = j[i]!;
    let oge: Oge | null = null;
    if (t.tur === "sayi") oge = numaraliDuzen(metin, j, i, karar) ?? maddeListesi(j, i, okunan);
    else if (t.tur === "im") oge = cumleSonuMu(j, i) ? { t: "cumle", bas: i, son: i + 1 } : t.s === "(" ? cetvelAtfi(j, i) : null;
    else if (t.tur === "soz") {
      if (t.s === "madde" && t.satirBasi && j[i + 1]?.tur === "sayi" && /^[-–—‒―−.:]$/u.test(soz(j, i + 2))) {
        i += 3; // `MADDE 50- a) …`: numarası atladığı için ayrılmamış madde başlığı atıf değildir
        continue;
      }
      if (MADDE_ONEKLERI.has(t.s)) oge = maddeListesi(j, i, okunan) ?? tersMadde(j, i);
      else if (t.s === "madde") oge = tersMadde(j, i);
      oge ??= (CETVEL_EKI[t.s] === undefined ? null : cetvelAtfi(j, i)) ?? islemSozu(j, i) ?? yaziylaMadde(j, i) ?? numarasizDuzen(metin, j, i, karar);
      if (oge === null && t.s.startsWith("madde") && cekim(t.s.slice(5)) !== null) oge = { t: "sayisiz", bas: i, son: i + 1 };
      if (oge === null && (/^hari[cç]/u.test(t.s) || (t.s === "istisna" && /^(?:olmak|edil|tutul)/u.test(soz(j, i + 1))) || (/^dışında(?:ki)?$/u.test(t.s) && /^(?:madde|fıkra|ben[td]|hükü?m|kanun)/u.test(soz(j, i - 1))))) oge = { t: "haric", bas: i, son: i + 1 };
      if (oge === null && EDILGEN_GECMIS.test(t.s)) oge = { t: "yuklem", anlatim: anlatimMi(j, i, genisAnlatim) || (kararVerme && KARAR_YUKLEMI.test(sozler(j, i - 1, i + 1))), bas: i, son: i + 1 };
    }
    if (oge === null) i++;
    else {
      sonuc.push(oge);
      i = oge.son;
    }
  }
  return sonuc;
}

// --- atfın işi: geçmiş mi, anma mı, parça mı --------------------------------------------------------------------

/** Sıra sözü, ayraçlı im, `(a) bendinin`, `2 numaralı` gibi parça anlatımını atlar; ilk başka sözün yeri. */
function parcayiAtla(j: readonly Jeton[], i: number): { yer: number; parca: number | null } {
  let parca: number | null = null;
  let k = i;
  const azami = Math.min(j.length, i + 24);
  while (k < azami) {
    const t = j[k]!;
    if (t.s === "(") {
      const s = ayracSonu(j, k);
      if (s === null || s - k > 4) break;
      k = s;
    } else if (t.tur === "soz" && PARCA.test(t.s)) {
      parca ??= k;
      k++;
    } else if ((t.tur === "soz" && (siraSozuMu(t.s) || t.s === "numaralı" || t.s === "alt" || t.s === "değişik" || t.s === "mülga" || HUKUM.test(t.s) || /^[ıiuü]?nc[ıiuü]$/u.test(t.s))) || (t.tur === "sayi" && (soz(j, k + 1) === "numaralı" || /^[ıiuü]?nc[ıiuü]$/u.test(soz(j, k + 1))))) k++;
    else if ((t.s === "," || t.s === "ve" || t.s === "ile") && (siraSozuMu(soz(j, k + 1)) || soz(j, k + 1) === "(")) k++;
    else break;
  }
  return { yer: k, parca };
}

/** `zayifDa`: `belirtilen`, `yazılı` gibi sözler de anmadır. */
function anmaMi(j: readonly Jeton[], i: number, zayifDa = true): boolean {
  const { yer } = parcayiAtla(j, i);
  const s = soz(j, yer);
  if (UYGULANMASI.test(s) && erteleniyorMu(j, yer)) return false;
  if (ANMA.has(s) || ANMA_KOKU.test(s) || (s === "ile" && soz(j, yer + 1) === "ilgili")) return true;
  if (ANMA_YONELME.has(s)) return /[ae]$/u.test(soz(j, yer - 1));
  if (s === "yapılan" && soz(j, yer + 1).startsWith("atıf")) return true;
  if (!zayifDa || !ANMA_ZAYIF.has(s)) return false;
  for (let k = yer + 1; k < Math.min(j.length, yer + 26) && !cumleSonuMu(j, k); k++) if (j[k]!.tur === "alinti" || PARCA.test(j[k]!.s) || TUTAR.test(j[k]!.s)) return false;
  return true;
}

/** Madde yalın yazılmış ama ardından parçası geliyor: `7 nci madde başlığı`. `başlığıyla birlikte` parça değildir; bağlaçtan sonrası da (`maddeleri ve Altıncı Bölümde yer alan`). */
function parcasiMi(j: readonly Jeton[], i: number): boolean {
  if (/^(?:,|ve|ile)$/u.test(soz(j, i))) return false;
  const { parca } = parcayiAtla(j, i);
  if (parca === null) return false;
  const s = j[parca]!.s;
  return !(ADIYLA_BIRLIKTE.test(s) && (s.endsWith("yla") || soz(j, parca + 1) === "ile"));
}

const ayniMi = (a: readonly Duzen[], b: readonly Duzen[] | null): boolean => a === b || (b !== null && a.length === b.length && a.every((d, i) => d.adres !== null && d.adres === b[i]!.adres));

const TAMAMI = /^(?:tamamı|tümü|bütünü)/u;

// --- okuyucu --------------------------------------------------------------------------------------------------

const YENI_MADDE_BASLIGI = /(?:(EK|GEÇİCİ|GEÇICI|MÜKERRER|Ek|Geçici|Mükerrer) )?(?:MADDE|Madde) (\d{1,4})(?: ?\/ ?(\p{Lu}{1,2}))? ?[-–—‒―−(]/gu;
const ONEK_YAZIMI: Readonly<Record<string, string>> = { E: "ek ", G: "geçici ", M: "mükerrer " };
/** Yeni metnin ek satırı: `EK-2`, `Ek-5 – Başvuru Usulü`. Altındaki `MADDE n-` başlıkları ekin kendi maddeleridir, düzenlemenin değil. */
const EK_SATIRI = /(?<=^|\n)[^\S\n]*\(?(?:EK|Ek)(?: ?[-–—‒―−] ?(?:\d{1,3}|[IVX]{1,4}|\p{Lu})(?![\p{L}\d])|(?: (?:\d{1,3}|[IVX]{1,4}|\p{Lu}))?[^\S\n]*(?=\n|$|[-–—‒―−:()]))/u;
const eksiz = (parca: string): string => {
  const ek = parca.search(EK_SATIRI);
  return ek < 0 ? parca : parca.slice(0, ek);
};
const basliktakiler = (metin: string): string[] => [...new Set([...metin.matchAll(YENI_MADDE_BASLIGI)].map((m) => `${m[1] === undefined ? "" : ONEK_YAZIMI[m[1][0]!]!}${Number(m[2])}${m[3] === undefined ? "" : `/${m[3]}`}`))];

/** `geçici 5/A` → `["geçici ", "5"]`. */
const onekiVeNo = (m: string): [string, string] => {
  const i = m.search(/\d/);
  return [m.slice(0, i), /\d+/.exec(m)?.[0] ?? ""];
};
const ONEK_SIRASI: Readonly<Record<string, number>> = { M: 0, E: 1, G: 2 };
const SATIR_BASLIGI = /(?<=^|\n)[^\S\n]*(?:(EK|GEÇİCİ|GEÇICI|MÜKERRER|Ek|Geçici|Mükerrer) )?(?:MADDE|Madde) (\d{1,4})(?: ?\/ ?(\p{Lu}{1,2}))? ?[-–—‒―−(]/gu;
/** İlk başlığın üstünde yalnız kenar başlığı bulunabilir; `(2) Örnek sözleşme …` diye başlayan metin fıkradır. */
const KENAR_BASLIGI = /^(?!\s*(?:\(|\p{Ll}\)|\d))[^.;:]{0,250}$/u;
/** Kendi maddeleri olan ek metnin adı, tek satırda ve büyük harfle: `TAŞIMA SÖZLEŞMESİ`, `USUL VE ESASLAR`. */
const BELGE_SATIRI = /(?<!\p{L})(?:SÖZLEŞME(?:Sİ)?|TÜZÜK|TÜZÜĞÜ|(?:ANA ?)?STATÜ(?:SÜ)?|USUL VE ESASLARI?|PROTOKOLÜ?|ANLAŞMA(?:SI)?|YÖNERGE(?:Sİ)?|CETVELİ?|LİSTE(?:Sİ)?|TARİFE(?:Sİ)?)[^\S\n]*(?=\n|$)/u;
/** `nolar`: başlıklar, sırayla. `ek`: metin bir ekle açılıyor, başlıkları onundur. `belirsiz`: numarası atlayan ya da ek satırının altındaki başlık; aktarılan metnin mi, düzenlemenin mi bilinmez. */
type SatirBasliklari = { nolar: string[]; ek: "ek" | "belge" | null; belirsiz: boolean };
/**
 * Tırnaklı yeni metnin kendi maddeleri: satır başındaki `MADDE n-` başlıkları. İçinde aktarılan metnin başlıkları sayılmaz: iç tırnaktakiler; iki noktayla biten satırdan ya da numarası geriye düşenden
 * (`MADDE 5- … MADDE 1- …`) sonrakiler. `basta`: yeni metin bir fıkranın, bendin metni; başlık ancak ilk sözüyse okunur.
 */
function satirBasliklari(blok: string, basta: boolean, okunduMu: (m: string) => boolean): SatirBasliklari {
  const sonuc: string[] = [];
  const bitti = (ek: SatirBasliklari["ek"] = null, belirsiz = false): SatirBasliklari => ({ nolar: sonuc, ek, belirsiz });
  let son: { sira: number; no: number; harf: string } | null = null;
  let derinlik = 0;
  let yer = 0;
  let oncekiSon = 0;
  for (const m of blok.matchAll(SATIR_BASLIGI)) {
    for (const t of blok.slice(yer, m.index).matchAll(TIRNAKLAR)) derinlik = Math.max(0, derinlik + (aciyorMu(blok, yer + t.index, derinlik) ? 1 : -1));
    yer = m.index;
    if (derinlik > 0) continue;
    const yeni = { sira: m[1] === undefined ? 0 : ONEK_SIRASI[m[1][0]!]!, no: Number(m[2]), harf: m[3] ?? "" };
    const ara = blok.slice(oncekiSon, m.index);
    oncekiSon = m.index;
    if (son === null) {
      if (ara.search(EK_SATIRI) === 0) return bitti("ek");
      if (m.index > 260 || !KENAR_BASLIGI.test(ara)) break;
      const bastan = yeni.sira === 0 && yeni.no === 1;
      if (BELGE_SATIRI.test(ara)) return bitti("belge", !bastan); // `TARİFE` düzenlemenin kenar başlığı da olabilir
      if (basta && ara.trim() !== "") return bitti(null, !bastan);
    } else if (EK_SATIRI.test(ara)) return bitti(null, true);
    else if (/:\s*$/.test(blok.slice(Math.max(0, m.index - 5), m.index)) || yeni.sira < son.sira || (yeni.sira === son.sira && (yeni.no < son.no || (yeni.no === son.no && yeni.harf <= son.harf)))) break;
    const no = `${m[1] === undefined ? "" : ONEK_YAZIMI[m[1][0]!]!}${yeni.no}${yeni.harf === "" ? "" : `/${yeni.harf}`}`;
    if (son !== null && yeni.sira === son.sira && yeni.no > son.no + 1 && !okunduMu(no)) return bitti(null, true);
    son = yeni;
    sonuc.push(no);
  }
  return bitti();
}

/** Bir işlemin getirdiği metin. Aynı tırnakları birçok işlem paylaşabilir: numaraları ve kırpılmışı bir kez çıkarılır. `eklenen`: var olan düzenlemeye eklenebilecek olanlar. */
type YeniMetin = { metin: string; tirnakli: boolean; parcalar?: readonly string[]; nolar?: { hepsi: string[]; eklenen: string[] }; kisa?: string };
const METIN_YOK: YeniMetin = { metin: "", tirnakli: false, nolar: { hepsi: [], eklenen: [] } };
/** Var olan düzenlemeye `MADDE 1-` eklenmez: öyle açılan tırnak başka bir metindir (sözleşme, usul ve esaslar). */
function yeniNumaralar({ metin, parcalar }: YeniMetin): { hepsi: string[]; eklenen: string[] } {
  const hepsi = parcalar?.map((p) => basliktakiler(eksiz(p))) ?? [basliktakiler(metin)];
  const birlestir = (x: string[][]): string[] => [...new Set(x.flat())];
  return { hepsi: birlestir(hepsi), eklenen: birlestir(parcalar === undefined ? hepsi : hepsi.filter((x) => x[0] !== "1")) };
}

const kirp = (s: string): string => (s.length <= ALINTI_AZAMI ? s : `${s.slice(0, ALINTI_AZAMI - 1).trimEnd()}…`);

/** Değiştiren metnin türüne göre değişenler. Kanun metninde hiçbiri verilmez. */
export type OkumaSecenegi = {
  /** Cumhurbaşkanı kararı ve kararnamesi: `GENIS_ANLATIM` da kanunu anlatır, değiştirmez. */
  genisAnlatim?: boolean;
  /** `… maddesinde yer alan oran %10 olarak belirlenmiştir`: değişmeyen o kanun `dayanak` olarak eklenir. */
  belirleme?: boolean;
  /** `… maddesi gereğince karar verilmiştir`: o kanun `dayanak` olarak eklenir. */
  kararVerme?: boolean;
};

class Okuyucu {
  readonly bulunan: Etkilenen[] = [];
  private readonly sirasi = new Map<string, Etkilenen>();
  /** Türüne göre en son değişen (yoksa anılan) düzenleme: `aynı Kanunun`. */
  private readonly sonlar = new Map<DuzenTuru, readonly Duzen[]>();
  private son: readonly Duzen[] | null = null;
  /** Değişen son madde: `aynı maddenin`. Arada başka madde yalnız anılmışsa hangisi olduğu belirsizdir, null. */
  sonMadde: { duzenler: readonly Duzen[]; liste: readonly string[] } | null = null;
  /** Kararın dayandığı kanunlar (`belirleme`, `kararVerme`). */
  readonly dayanaklar = new Map<string, Duzen>();
  /** Daha kaç kayıt ve madde numarası yazılabilir. */
  butce = KAYIT_AZAMI;
  /** Metinde numarasıyla geçen adlar: `Türk Ceza Kanununun` numarasız anılınca buradan bulunur. */
  private readonly adlar = new Map<string, Duzen>();

  constructor(
    private readonly metin: string,
    readonly secenek: OkumaSecenegi,
  ) {}

  madde(bas: number, son: number): void {
    new MaddeOkuyucu(this.metin, jetonla(this.metin, bas, son), this).oku();
  }

  hatirla(duzenler: readonly Duzen[]): void {
    this.son = duzenler;
    for (const d of duzenler) this.sonlar.set(d.tur, duzenler);
  }

  coz(a: DuzenAtfi, buMaddede: readonly Duzen[] | null): readonly Duzen[] {
    if (a.kaynak === "belli") {
      return a.duzenler.map((d) => {
        const anahtar = d.ad?.toLocaleLowerCase("tr") ?? null;
        if (d.adres !== null) {
          if (anahtar !== null) this.adlar.set(anahtar, d);
          return d;
        }
        return (anahtar === null ? undefined : this.adlar.get(anahtar)) ?? d;
      });
    }
    const uyar = (d: readonly Duzen[] | null | undefined): d is readonly Duzen[] => d != null && (d[0]!.tur === a.tur || (a.tur === "kararname" && (d[0]!.tur === "khk" || d[0]!.tur === "cbk")));
    const adaylar = [buMaddede, this.sonlar.get(a.tur), ...(a.tur === "kararname" ? [this.sonlar.get("khk"), this.sonlar.get("cbk")] : [])];
    return adaylar.find(uyar) ?? [{ adres: null, ad: null, tur: a.tur }];
  }

  sonuncu(): readonly Duzen[] | null {
    return this.son;
  }

  /** Aynı düzenlemenin aynı maddelerinin aynı işlemi tek kayıttır. */
  yaz(d: Duzen, maddeler: string[] | null, islem: Islem, butunuyle: boolean, simdi: string | null): void {
    const anahtar = JSON.stringify([d.adres, d.adres === null ? d.ad : null, islem, butunuyle, maddeler]);
    const var_ = this.sirasi.get(anahtar);
    if (var_ === undefined) {
      const e: Etkilenen = { adres: d.adres, ad: d.ad, maddeler, islem, butunuyle, iliski: "degisen", simdi: simdi === null ? null : kirp(simdi) };
      this.bulunan.push(e);
      this.sirasi.set(anahtar, e);
      return;
    }
    var_.ad ??= d.ad;
    if (simdi !== null && (var_.simdi === null || (var_.simdi.length < ALINTI_AZAMI && !var_.simdi.includes(simdi)))) var_.simdi = kirp(var_.simdi === null ? simdi : `${var_.simdi}\n${simdi}`);
  }
}

class MaddeOkuyucu {
  private readonly ogeler: Oge[];
  /** Öğenin cümlesini bitiren öğenin sırası; cümle bitmiyorsa öğe sayısı. */
  private readonly cumleSonu: number[] = [];
  private duzen: readonly Duzen[] | null = null;
  private hedefler: Hedef[] = [];
  /** `hedefler`in sonraki madde sözüyle değişebilecekleri: maddesi henüz okunmamış düzenleme, bütün mü parça mı olduğu bilinmeyen madde. */
  private acik: Hedef[] = [];
  /** Nesnesi yazılmayan sonraki işlemin nesnesi. */
  private tasinan: Hedef[] = [];
  private tasinanBittiMi = false;
  /** Bu sözde yalnız anılan düzenleme. */
  private anilan: readonly Duzen[] | null = null;
  private maddedeAnilan: readonly Duzen[] | null = null;
  private hedefOldu = false;
  private istisnaBekliyor = false;
  private parcaIstisna = false;
  /** `Aşağıdaki hükümler yürürlükten kaldırılmıştır:` nesnesi sonra gelir. */
  private ileri: IslemSozu | null = null;
  /** `Aşağıdaki kanunlar, kadrolara ilişkin hükümleri hariç …`, `aşağıdaki kanunların … hükümleri`: listelenen bütünüyle kalkmaz. */
  private ileriKismi = false;
  private haricVar = false;
  private buVar = false;
  /** Bu sözde değiştiren metnin kendi eki anılıyor: `ekli (1) sayılı listede yer alan kişiler`. */
  private kendiEki = false;
  /** Maddede ve cümlede en son nesne olan (yalnız anılan değil) düzenleme: `b) Eki (II) sayılı listenin` ona bağlanır. */
  private nesneDuzeni: readonly Duzen[] | null = null;
  private cumleDuzeni: readonly Duzen[] | null = null;
  private readonly satirlar: Satir[] = [];
  /** Uygulanan işlemler: tırnaklı yeni metnin hangi düzenlemenin olduğu bunlardan bulunur. */
  private readonly islemler: Uygulanan[] = [];
  /** Kayıt çıkaran işlemin ve nesnesinin yeri. */
  private readonly kayitYerleri: { yer: number; d: Duzen }[] = [];
  private listeBasi: Satir | null = null;
  private sonrakiMetin: { bas: number; blok: YeniMetin } | null = null;
  /** Bir jetondan başlayan tırnakların birleşimi. */
  private readonly tirnaklar = new Map<number, YeniMetin>();
  /** İşlemi okunamayan cümlenin nesneleri. */
  private supheli: Hedef[] = [];
  private islemVar = false;
  private sozBasi = 0;

  constructor(
    private readonly metin: string,
    private readonly j: readonly Jeton[],
    private readonly ust: Okuyucu,
  ) {
    this.ogeler = ogeler(metin, j, ust.secenek);
  }

  oku(): void {
    // `-mış` ve `-erek` ancak cümle bir işlemle bitiyorsa işlemdir; cümle başka bir yüklemle bitiyorsa ya da sonu okunamıyorsa yalnız nesnesi olan
    const gecerli = new Set<number>();
    const nesneli = new Set<number>();
    let kesin = false;
    let yuklem = false;
    for (let n = this.ogeler.length - 1; n >= 0; n--) {
      const o = this.ogeler[n]!;
      this.cumleSonu[n] = o.t === "cumle" ? n : (this.cumleSonu[n + 1] ?? this.ogeler.length);
      if (o.t === "cumle") kesin = yuklem = false;
      else if (o.t === "yuklem") yuklem = true;
      else if (o.t === "islem") {
        if (o.bicim !== "yari" && o.bicim !== "ulac") kesin = true;
        if (kesin) gecerli.add(n);
        else if (o.bicim === "yari" ? yuklem || this.izVar(o.bas) : yuklem && soz(this.j, o.bas - 1) === "yürürlükten") nesneli.add(n);
      }
    }
    const yururluk = this.yururlukMaddesiMi();
    for (let n = 0; n < this.ogeler.length; n++) {
      const o = this.ogeler[n]!;
      if (o.t === "duzen") n = this.duzenle(o, n);
      else if (o.t === "madde") this.maddele(o, n);
      else if (o.t === "sayisiz") this.sayisiz(o.bas, n);
      else if (o.t === "haric") this.haric(o.bas);
      else if (o.t === "cetvel") this.cetvel(o, n);
      else if (o.t === "cumle") this.cumle(o.bas);
      else if (o.t === "yuklem") {
        if (!yururluk && !o.anlatim) this.taninmayan(o, n);
        else if (!yururluk) this.dayanaklariBul(o, n);
      } else if (o.t === "islem" && (gecerli.has(n) || (!yururluk && nesneli.has(n) && this.hedefler.length > 0))) this.islem(o, n);
    }
    if (this.ileri !== null && this.hedefler.length > 0) this.uygula(this.ileri, this.ogeler.length);
    else if (!this.islemVar && !yururluk) {
      const nesne = this.hedefler.length > 0 ? this.hedefler : this.supheli;
      if (nesne.length > 0 && this.yeniMetinGeliyorMu()) {
        this.hedefler = nesne;
        this.uygula({ t: "islem", fiil: "degistir", bicim: "kesin", bas: this.j.length, son: this.j.length }, this.ogeler.length);
      }
    }
    if (!this.hedefOldu && this.maddedeAnilan !== null) this.ust.hatirla(this.maddedeAnilan);
    this.bitir();
  }

  /** `Bu Kanunun; a) 21 inci maddesinin 193 sayılı Kanunun … değiştiren hükmü 1/1/2027 tarihinde, … yürürlüğe girer`: anılanlar değişen değil, yürürlüğe girendir. Açık işlem sözü yine okunur. */
  private yururlukMaddesiMi(): boolean {
    let k = 0;
    while (k < this.j.length && this.j[k]!.tur !== "soz") k++;
    return /^(?:bu|işbu)$/u.test(soz(this.j, k)) && DUZENLEME_SOZU.test(soz(this.j, k + 1).replace(/^cumhurbaşkanlığı$/u, "kararname")) && this.j.some((t, i) => t.s === "yürürlüğe" && /^gir(?:er|miştir)$/u.test(soz(this.j, i + 1)));
  }

  private islemiAn(o: { bas: number; son: number }, n: number | null, fiil: IslemSozu["fiil"], duzenler: readonly Duzen[]): void {
    const cumle = n === null ? o.son : (this.ogeler[this.cumleSonu[n] ?? this.ogeler.length]?.son ?? this.j.length);
    const yersiz = o.bas >= this.j.length;
    const son = yersiz ? this.j.findIndex((t) => t.tur === "alinti") : o.bas;
    const nesne = ` ${this.j.slice(Math.max(yersiz ? 0 : this.sozBasi, son - 25), Math.max(0, son)).map((t) => (t.tur === "alinti" ? "“”" : t.s)).join(" ")} `;
    const yeniMadde = / aşağıdaki (?:(ek |geçici |mükerrer ))?(?:madde|hüküm)(?:ler)? /u.exec(nesne);
    this.islemler.push({ son: yersiz ? 0 : o.son, cumle, duzenler: duzenler.length > 0 ? duzenler : (this.duzen ?? []), fiil, yersiz, ek: EK_NESNESI.test(nesne), madde: / madde/u.test(nesne), parca: PARCA_NESNESI.test(nesne), yeniMadde: yeniMadde === null ? null : (yeniMadde[1] ?? "") });
  }

  /**
   * Yapısal ağ: işlemin ardından gelen tırnaklı metnin satır başındaki her `MADDE n-`, `EK MADDE n-`, `GEÇİCİ MADDE n-` başlığı bir kayıtta olmalı. İşlem sözü yanlış okunduysa burada yakalanır: cümlenin tek düzenlemesi
   * varsa madde ona yazılır, birden çoksa hangisinin olduğu bilinmediğinden hepsine `null`. Numara uydurulmaz: başlık ekin kendi maddesiyse `ek cetvel` ya da `null`, aktarılan metnin olabilecekse `null`.
   */
  private okunmayanBasliklar(): void {
    if (this.islemler.length === 0) return;
    const islemler = this.islemler.sort((a, b) => a.son - b.son);
    const anahtar = (d: Duzen, m: string): string => `${d.adres ?? d.ad} ${m}`;
    /** `düzenleme madde`; düzenlemesi sayılamayacak kadar çok olan cümle için yalnız `madde`. */
    const okunan = new Set<string>();
    /** Birden çok düzenlemesine `null` yazılmış cümleler. */
    const bildirilen = new Set<number>();
    /** Düzenlemenin maddesi bilinmeyen ve cetvel kayıtları. */
    const bilinmeyen = new Map<string | null, Satir>();
    const cetveller = new Set<string | null>();
    for (const s of this.satirlar) {
      for (const m of s.maddeler ?? []) {
        // `aşağıdaki geçici madde` diye anılıp `MADDE 5-` diye yazılan
        for (const x of s.yeni.has(m) ? [m, m.replace(/^\D+/u, "")] : [m]) okunan.add(anahtar(s.d, x)).add(x);
      }
      if (s.cetvel) cetveller.add(s.d.adres ?? s.d.ad);
      else if (s.maddeler === null) bilinmeyen.set(s.d.adres ?? s.d.ad, s);
    }
    const sahipleri = new Map<number, Map<string, Duzen>>();
    for (const o of islemler) {
      let m = sahipleri.get(o.cumle);
      if (m === undefined) sahipleri.set(o.cumle, (m = new Map()));
      for (const d of o.duzenler) if (d.adres !== null || d.ad !== null) m.set((d.adres ?? d.ad)!, d);
    }
    const ibareler = this.ibareTirnaklari();
    let p = 0;
    let sonSoz = -1;
    let asagidaki = -1;
    /** Yeni metin getirebilen son işlem. */
    let getiren: Uygulanan | undefined;
    for (let k = 0; k < this.j.length; k++) {
      const t = this.j[k]!;
      const kapanmayan = t.tur === "im" && /^["“”„‟«]/.test(t.s);
      if (t.tur !== "alinti" && !kapanmayan) {
        if (t.s === "aşağıdaki") asagidaki = k;
        if (t.tur !== "im" && !(TIRNAK_BAGI.test(t.s) && this.j[k - 1]?.tur === "alinti" && this.j[k + 1]?.tur === "alinti")) sonSoz = k;
        continue;
      }
      for (; p < islemler.length && islemler[p]!.son <= k; p++) if (islemler[p]!.fiil !== "kaldir") getiren = islemler[p];
      let o: Uygulanan | undefined = islemler[p - 1];
      // kaldırmanın yeni metni yoktur; `kaldırılmış, yerine aşağıdaki hüküm getirilmiştir`te vardır
      if (o?.fiil === "kaldir" && asagidaki < o.son) o = getiren?.cumle === o.cumle ? getiren : undefined;
      // yeni metin işlemin ya da cümlesinin hemen ardındadır; `“MADDE 9- …” ibaresi` yeni metin değildir
      if (o === undefined || (!o.yersiz && sonSoz >= (o.cumle <= k ? o.cumle : o.son)) || ibareler.has(k)) continue;
      const blok = kapanmayan ? this.metin.slice(t.son, t.son + 300) : this.metin.slice(t.bas + 1, t.son - 1);
      if (bildirilen.has(o.cumle)) continue;
      const sahibi = [...sahipleri.get(o.cumle)!.values()];
      const okunduMu = (m: string): boolean => (sahibi.length > 8 ? okunan.has(m) : sahibi.some((d) => okunan.has(anahtar(d, m))));
      const { nolar, ek, belirsiz } = satirBasliklari(blok, o.parca, okunduMu);
      if (nolar.length === 0 && ek === null && !belirsiz) continue;
      const yeni: string[] = [];
      let supheli = belirsiz && !kapanmayan;
      let okunmus: string | null = null;
      for (const m of kapanmayan ? nolar.slice(0, 1) : nolar) {
        if (okunduMu(m)) okunmus = m;
        // sözde anılan maddenin metninin ardından gelen başka numara: aktarılan metnin de olabilir; `5/A` olamaz
        else if (okunmus !== null && onekiVeNo(m)[0] === onekiVeNo(okunmus)[0] && onekiVeNo(m)[1] !== onekiVeNo(okunmus)[1]) {
          supheli = true;
          break;
        } else yeni.push(m);
      }
      if (yeni.length > 0 && o.ek) {
        // `aşağıdaki ek madde ve ekli liste`de ilk `EK MADDE` düzenlemenindir. `MADDE 1-`den başlayanlar ekin kendi maddeleridir; ek zaten yazıldıysa ve sözde madde anılmıyorsa susulur
        const ilk = yeni[0]!;
        const kabul = o.yeniMadde !== null && ilk !== "1" && ilk.startsWith(o.yeniMadde);
        if (kabul) o.yeniMadde = null;
        supheli = (supheli || yeni.length > (kabul ? 1 : 0)) && !(ilk === "1" && !o.madde && sahibi.every((d) => cetveller.has(d.adres ?? d.ad)));
        yeni.length = kabul ? 1 : 0;
      } else if (yeni[0] === "1") {
        // `1 inci maddesi` değişseydi sözde anılırdı: başka bir metnin başıdır
        yeni.length = 0;
        supheli = true;
      }
      if (yeni.length === 0 && !supheli && ek === null) continue;
      if ((this.ust.butce -= yeni.length + sahibi.length) < 0) return;
      if (sahibi.length > 1) bildirilen.add(o.cumle);
      for (const d of sahibi) {
        const kim = d.adres ?? d.ad;
        const satir: Satir = { d, maddeler: null, islem: o.fiil === "ekle" ? "eklendi" : "degisti", butunuyle: false, simdi: kirp(blok.trim()), cetvel: false, yeni: new Set(), okundu: false };
        if (yeni.length > 0) {
          for (const m of yeni) okunan.add(anahtar(d, m)).add(m);
          if (sahibi.length === 1) this.satirlar.push({ ...satir, maddeler: yeni, yeni: new Set(yeni) });
          if (sahibi.length === 1 && !supheli) continue;
        } else if (cetveller.has(kim) && (ek === "ek" || (ek === "belge" && !supheli))) continue;
        if (ek === "ek" && sahibi.length === 1) {
          // `Ek-2’si … değiştirilmiştir`: maddesi bilinmeyen kayıt bu ektir
          const bekleyen = o.ek ? bilinmeyen.get(kim) : undefined;
          if (bekleyen === undefined) this.satirlar.push({ ...satir, cetvel: true });
          else {
            bekleyen.cetvel = true;
            bilinmeyen.delete(kim);
          }
          cetveller.add(kim);
        } else if (!bilinmeyen.has(kim)) {
          this.satirlar.push(satir);
          bilinmeyen.set(kim, satir);
        }
      }
    }
  }

  /**
   * Emniyet ağı: yeni metin duyuran sözden (bir işlemin ya da yüklemin sonundan sonrakine kadar), düzenlemesi için hiç kayıt çıkmadıysa (yüklemi tanınmadı) ona `null` yazılır. Aynı cümlede, aynı maddede başka
   * kaydı olması engellemez: abone öbür maddeyi izliyor olabilir. Bir düzenlemeye en çok bir `null`. Yüklemine bakılmaz. Düzenleme `Kanuna`, ekiyle ya da maddesiyle (`4 üncü maddesine`) anılmış olmalı; `Kanuna göre`, `maddesi uyarınca` sayılmaz. Cümlede son anılan, yoksa
   * aynı fıkrada son anılandır. Tırnaklı metin tek jetondur, içine bakılmaz; tırnağı kapanmayan metinden sonrası okunmaz,
   * orada değişen bir kanun görünüyorsa kimliksiz `null` yazılır (`tirnaktaKalanVarMi`).
   */
  private sessizKalmaz(): void {
    if (this.yururlukMaddesiMi()) return;
    const kim = (d: Duzen): string => d.adres ?? d.ad ?? "";
    const bilinmeyen = new Set(this.satirlar.filter((s) => s.maddeler === null && !s.cetvel).map((s) => kim(s.d)));
    const cumleNo = new Int32Array(this.j.length + 1);
    const sozNo = new Int32Array(this.j.length + 1);
    for (const o of this.ogeler) {
      if (o.t === "cumle") cumleNo[o.son] = 1;
      if (o.t === "cumle" || o.t === "islem" || o.t === "yuklem") sozNo[o.son] = 1;
    }
    for (let k = 1; k <= this.j.length; k++) {
      cumleNo[k]! += cumleNo[k - 1]!;
      sozNo[k]! += sozNo[k - 1]!;
    }
    /** Kayıt çıkan sözler (`söz düzenleme`) ve cümleler. */
    const kayitli = new Set<string>();
    const kayitliCumle = new Set<number>();
    for (const { yer, d } of this.kayitYerleri) {
      const k = Math.max(0, Math.min(yer, this.j.length));
      kayitli.add(`${sozNo[k]} ${kim(d)}`);
      kayitliCumle.add(cumleNo[k]!);
    }
    let onceki: readonly Duzen[] | null = null;
    type Aday = { duzenler: readonly Duzen[]; cumle: number; soz: number };
    let anilan: Aday | null = null;
    /** `maddesinde yer alan “a” ibaresi` de sayılırsa. */
    let icinde: Aday | null = null;
    let cumleBasi = 0;
    let n = 0;
    for (let k = 0; k < this.j.length; k++) {
      const cumle = cumleNo[k]!;
      if (k > 0 && cumle !== cumleNo[k - 1]) cumleBasi = k;
      if (soz(this.j, k) === "(" && this.j[k + 1]?.tur === "sayi" && soz(this.j, k + 2) === ")" && (this.j[k]!.satirBasi || soz(this.j, k - 1) === ".")) anilan = icinde = null; // yeni fıkra
      for (; n < this.ogeler.length && this.ogeler[n]!.son <= k; n++) {
        const o = this.ogeler[n]!;
        if (o.t === "duzen") {
          const madde = this.ogeler[n + 1];
          const maddeli = o.hal === "gen" && madde?.t === "madde" && madde.bas - o.son <= 4 ? madde : null;
          if (o.kaynak !== "bu" && this.gecmisMi(maddeli ?? o, maddeli === null ? n : n + 1)) {
            if (maddeli !== null) n++; // `6111 sayılı Kanunun 5 inci maddesi ile değiştirilen`: asıl düzenleme öncekidir
            continue;
          }
          onceki = o.kaynak === "bu" ? null : this.ust.coz(o, onceki);
          if (onceki !== null && ((o.hal === "dat" && !KANUNA_GORE.test(soz(this.j, o.son))) || (o.hal === "gen" && EK_SOZU.test(soz(this.j, o.son))))) anilan = icinde = { duzenler: onceki, cumle: cumleNo[o.bas]!, soz: sozNo[o.bas]! };
        } else if (o.t === "madde" && onceki !== null && !HUKUM.test(soz(this.j, o.son)) && !anmaMi(this.j, o.son)) {
          if (/^(?:yalin|dat|gen|acc|loc)$/.test(o.hal)) icinde = { duzenler: onceki, cumle: cumleNo[o.bas]!, soz: sozNo[o.bas]! };
          if (/^(?:yalin|dat|gen|acc)$/.test(o.hal)) anilan = icinde;
        }
      }
      const t = this.j[k]!;
      const kapanmayan = t.tur === "im" && t.satirBasi && /^["“„‟«]/.test(t.s);
      const tur = kapanmayan ? "metin" : this.yeniMetinMi(k);
      const aday: Aday | null = tur === "soz" ? icinde : anilan;
      // düzenlemesi önceki cümlede yazılan duyurunun kaydı başka adla da çıkmış olabilir
      if (tur !== null && aday !== null && (tur === "metin" ? cumle - aday.cumle <= 1 : aday.cumle === cumle || !kayitliCumle.has(cumle))) {
        let simdi: string | null = null; // duyurunun bütün düzenlemelerinde ortak
        for (const d of aday.duzenler) {
          // metin duyurunun ardındadır: kaydı duyuranın sözünde de olabilir
          if (bilinmeyen.has(kim(d)) || kayitli.has(`${sozNo[k]} ${kim(d)}`) || (tur === "metin" && kayitli.has(`${aday.soz} ${kim(d)}`))) continue;
          if (--this.ust.butce < 0) return;
          bilinmeyen.add(kim(d));
          if (simdi === null) {
            const ilk = this.j[tur === "metin" ? k : cumleBasi]!.bas;
            simdi = kirp(this.metin.slice(ilk, ilk + 2 * ALINTI_AZAMI).replace(/\s+/g, " "));
          }
          this.satirlar.push({ d, maddeler: null, islem: "degisti", butunuyle: false, simdi, cetvel: false, yeni: new Set(), okundu: false });
        }
      }
      if (kapanmayan) {
        this.tirnaktaKalan(k);
        return;
      }
    }
    this.tirnaktaKalan(this.j.length);
  }

  /**
   * Eşi olmayan tırnak eşleşmeyi kaydırır: kanunun kendisi tırnaklı metin sanılıp okunmaz (4369 m.81). Tırnağı bozuk maddede tırnak içinde ya da `son`dan (kapanmayan tırnak) sonra değiştirilen, kaydı da olmayan
   * bir kanun görünüyorsa hangisinin değiştiği bilinmez, kimliksiz `null` yazılır. Yalnız anılan kanun (`… hükümleri saklıdır`) sayılmaz.
   */
  private tirnaktaKalan(son: number): void {
    if (this.satirlar.some((s) => s.d.adres === null && s.d.ad === null) || !this.j.some((t) => t.tur === "im" && ESSIZ_TIRNAK.test(t.s))) return;
    const kayitli = new Set(this.satirlar.map((s) => s.d.adres));
    const gizliler = this.j.slice(0, son).filter((t) => t.tur === "alinti");
    if (son < this.j.length) gizliler.push({ ...this.j[son]!, son: this.j.at(-1)!.son });
    for (const g of gizliler)
      for (const m of this.metin.slice(g.bas, g.son).matchAll(TIRNAKTA_DEGISEN)) {
        if (kayitli.has(`tr://kanun/${Number(m[1])}`) || --this.ust.butce < 0) continue;
        this.satirlar.push({ d: KIMLIKSIZ[0]!, maddeler: null, islem: "degisti", butunuyle: false, simdi: kirp(m[0].replace(/\s+/g, " ")), cetvel: false, yeni: new Set(), okundu: false });
        return;
      }
  }

  /** `k`de yeni metin duyuruluyor (`aşağıdaki fıkra`, `maddesi aşağıdaki gibidir`), sözün içinde veriliyor (`“a” ibaresi`) ya da başlıyor (satır başında `EK MADDE 20-`, satır başında ya da iki noktadan sonra tırnaklı blok). */
  private yeniMetinMi(k: number): "duyuru" | "soz" | "metin" | null {
    const t = this.j[k]!;
    const sonra = this.j[k + 1];
    // `“a” bendi`, `“ç” fıkrası` parçanın harfidir, yeni metin değil
    if (t.tur === "alinti" && sonra !== undefined && !sonra.satirBasi && YAPI_ADI.test(sonra.s) && !(t.son - t.bas <= 4 && /^(?:fıkra|ben[td])/u.test(sonra.s)) && !anmaMi(this.j, k + 1)) return "soz";
    if (t.tur === "alinti" && sonra?.s === "yerine" && this.j[k + 2]?.tur === "alinti") return "soz"; // `“a” yerine “b” gelir`
    if (this.yeniBaslikMi(k)) return "soz";
    if (t.tur === "alinti") return (t.satirBasi || soz(this.j, k - 1) === ":") && (sonra === undefined || sonra.satirBasi || /^[.;,]$/.test(sonra.s)) ? "metin" : null;
    if (t.tur !== "soz") return null;
    if (t.satirBasi && t.buyuk) {
      const m = MADDE_ONEKLERI.has(t.s) ? k + 1 : k;
      if (soz(this.j, m) === "madde" && this.j[m + 1]?.tur === "sayi" && /^[-–—‒―−(]$/.test(soz(this.j, m + (soz(this.j, m + 2) === "/" ? 4 : 2)))) return "metin";
    }
    // `ek 20 nci maddesi aşağıdaki gibidir`, `fıkrası şöyledir`
    if (/^(?:aşağıda|şöyle)/u.test(t.s) && /^(?:maddesi|maddeleri|fıkrası|fıkraları|bendi|bentleri|cümlesi|cümleleri|ibaresi|ibareleri)$/u.test(soz(this.j, k - 1)) && (t.s !== "aşağıdaki" || /^(?:gibi|şekilde)/u.test(sonra?.s ?? ""))) return "duyuru";
    if (t.s !== "aşağıdaki" && t.s !== "aşağıda") return null;
    let m = k + 1;
    while (m < k + 8 && (DUYURU_ARASI.test(soz(this.j, m)) || this.j[m]?.tur === "sayi" || /^[(),]$/.test(soz(this.j, m)))) m++;
    const parca = soz(this.j, m);
    // `aşağıdaki hüküm eklenir`; `aşağıdaki hükümler uygulanır` değildir
    return (YENI_PARCA.test(parca) || /^hüküm(?:ler)?$/u.test(parca)) && !HUKUM.test(soz(this.j, m + 1)) && !(HUKUM.test(parca) && ANMA_KOKU.test(soz(this.j, m + 1))) ? "duyuru" : null;
  }

  /** `k`, «başlığı»ndan sonra verilen yeni başlığın ilk sözü mü: `başlığı: “a” olur`, `başlıkları “a” ve “b” olur`, `başlığı ‘a’ olur` (tek tırnak jeton değildir, sözlerin arasında kalır). */
  private yeniBaslikMi(k: number): boolean {
    const { j } = this;
    if (!/^başlı(?:ğı|kları)$/u.test(soz(j, /^[,:]$/.test(soz(j, k - 1)) ? k - 2 : k - 1))) return false;
    const yuklemMi = (m: number): boolean => YENI_BASLIK.test(`${soz(j, m)} ${soz(j, m + 1)}`.trimEnd());
    if (j[k]!.tur === "alinti") {
      let m = k + 1;
      while (TIRNAK_BAGI.test(soz(j, m)) || soz(j, m) === "," || j[m]?.tur === "alinti") m++;
      return yuklemMi(m);
    }
    const tirnakli = (m: number): boolean => TEK_TIRNAK.test(this.metin.slice(j[m - 1]!.son, j[m]!.bas));
    if (!tirnakli(k)) return false;
    for (let m = k + 1; m < Math.min(j.length, k + BASLIK_AZAMI); m++) if (tirnakli(m) && yuklemMi(m)) return true;
    return false;
  }

  /** Yeni metin olmayan tırnaklar: ardından küçük harfli söz gelenler. Tırnak dizisi bir bütündür: `“a”, “b” ve “c” ibareleri`. */
  private ibareTirnaklari(): Set<number> {
    const sonuc = new Set<number>();
    let ibare = false;
    for (let k = this.j.length - 1; k >= 0; k--) {
      const t = this.j[k]!;
      if (t.tur === "alinti") {
        if (ibare) sonuc.add(k);
      } else if (t.tur !== "im" ? !(TIRNAK_BAGI.test(t.s) && this.j[k - 1]?.tur === "alinti" && this.j[k + 1]?.tur === "alinti") : t.s !== ",") ibare = t.tur === "soz" && !t.satirBasi && !t.buyuk;
    }
    return sonuc;
  }

  /** Maddenin kayıtları: yeni metnin başlığından okunan numaralardan değişenler düşülür, cetvel ayrılır. */
  private bitir(): void {
    const atiflar = new Map<string, Set<string>>();
    for (const s of this.satirlar) {
      const k = s.d.adres ?? s.d.ad;
      if (k === null || s.maddeler === null || s.okundu) continue;
      let m = atiflar.get(k);
      if (m === undefined) atiflar.set(k, (m = new Set()));
      for (const x of s.maddeler) if (!s.yeni.has(x)) m.add(x);
    }
    for (const s of this.satirlar) {
      if (s.tekil !== true || s.maddeler === null || s.maddeler.length < 2) continue;
      const atif = atiflar.get(s.d.adres ?? s.d.ad ?? "");
      const ilk = s.maddeler.find((m) => s.yeni.has(m) && atif?.has(m) !== true);
      if (ilk === undefined) continue;
      s.maddeler = [ilk];
      s.yeni = new Set(s.maddeler);
    }
    this.okunmayanBasliklar();
    this.sessizKalmaz();
    for (const s of this.satirlar) {
      if (s.okundu) continue;
      const k = s.d.adres ?? s.d.ad;
      let maddeler = s.maddeler;
      if (s.cetvel) maddeler = [EK_CETVEL];
      else if (k !== null && maddeler !== null && s.yeni.size > 0) {
        maddeler = maddeler.filter((m) => !s.yeni.has(m) || atiflar.get(k)?.has(m) !== true);
        if (maddeler.length === 0) maddeler = null;
      }
      this.ust.yaz(s.d, maddeler, s.islem, s.butunuyle, s.simdi);
    }
  }

  // --- atıflar

  /** `değişiklik yapılmasına dair [25/5/2021 tarihli ve] 7318 sayılı …`. Numarasız `… hakkında Kanunun` sayılmaz: atlansa maddesi bir önceki kanuna yazılırdı. */
  private sonrakiniAnlatirMi(bas: number, son: number): boolean {
    if (soz(this.j, bas) !== "değişiklik" || !/^yapılmas/u.test(soz(this.j, bas + 1)) || !/^(?:dair|ilişkin|hakkında)/u.test(soz(this.j, bas + 2)) || this.j[son]?.tur !== "sayi" || son - bas > 16) return false;
    for (let k = bas + 3; k < son; k++) if (/^(?:kanun|kararname|yönetmeli|tebliğ|madde)|^[.;“"]$/u.test(this.j[k]!.s)) return false;
    return true;
  }

  private duzenle(o: DuzenAtfi, n: number): number {
    const sonraki = this.ogeler[n + 1];
    const bitisik = sonraki?.t === "madde" && sonraki.bas - o.son <= 4 && !this.alintiVar(o.son, sonraki.bas) ? sonraki : null;
    if (o.kaynak === "bu") {
      if (o.hal === "loc" || (o.hal === "gen" && bitisik !== null)) this.buVar = true;
      if (bitisik !== null) this.ust.sonMadde = null;
      return bitisik === null ? n : n + 1;
    }
    const maddeli = o.hal === "gen" ? bitisik : null;
    if (this.gecmisMi(maddeli ?? o, maddeli === null ? n : n + 1)) return maddeli === null ? n : n + 1;
    // `5510 sayılı Kanunda değişiklik yapılmasına dair 7318 sayılı Kanunun`: sonrakini anlatır
    if (o.hal === "loc" && sonraki?.t === "duzen" && this.sonrakiniAnlatirMi(o.son, sonraki.bas)) return n;
    const d = this.ust.coz(o, this.duzen);
    // `2007/13033 sayılı Bakanlar Kurulu Kararı ile yürürlüğe konulan … Kararın`, `Cumhurbaşkanı Kararı eki … Kararın`: sonrakini tanıtır
    const tanitir = o.tur === "karar" && sonraki?.t === "duzen" && sonraki.tur === "karar" && (/^ile yürürlüğe (?:konulan|konan|giren)$/u.test(sozler(this.j, o.son, o.son + 3)) || (soz(this.j, o.son) === "eki" && this.j[o.son + 1]?.buyuk === true));
    const baglac = o.hal === "ins" && !((sonraki?.t === "duzen" || /^(?:ekleri|tadilleri|değişiklikleri)$/u.test(soz(this.j, o.son))) && this.sonrakiIslem(n)?.fiil === "kaldir");
    if (baglac || tanitir || anmaMi(this.j, maddeli?.son ?? o.son)) {
      if (maddeli === null) this.anilanlariGeriAl(o.bas);
      else this.ust.sonMadde = null;
      this.anilan = d;
      this.maddedeAnilan = d;
      this.duzen ??= d;
      return maddeli === null ? n : n + 1;
    }
    // `3030 sayılı … Kanun ile aynı Kanunun ek ve değişiklikleri`
    if (/^(?:ek|değişiklik|tadil)/u.test(soz(this.j, o.son)) && !MADDE_NUMARASI.test(soz(this.j, o.son + 1)) && this.acik.some((h) => h.butun && ayniMi(h.duzenler, d))) return n;
    this.duzen = this.nesneDuzeni = this.cumleDuzeni = d;
    this.listeBasi = null;
    this.ust.hatirla(d);
    this.hedefOldu = true;
    const ilk = this.j[o.son]?.s === "(" ? (ayracSonu(this.j, o.son) ?? o.son) : o.son;
    const engel = sonraki?.t === "duzen" && sonraki.kaynak === "bu" ? this.ogeler[n + 2] : sonraki; // `Kanunun bu Kanuna aykırı hükümleri`
    const yakinda = Math.min(engel?.bas ?? this.j.length, o.son + 12);
    let ekli = false;
    let hukum = false;
    let cetvel: CetvelYeri | undefined;
    for (let k = o.son; k < yakinda; k++) {
      const s = this.j[k]!.s;
      if (CETVEL.test(s) && !(/[dt][ae](?:ki)?$/u.test(s) && /^(?:aşağıdaki|ekteki)$/u.test(soz(this.j, k - 1)))) cetvel = cetvelBirlestir(cetvel, cetvelYeri(this.j, k)); // `aşağıdaki tabloda gösterilen maddeleri`
      if (EK_SOZU.test(s) || (s === "ek" && (this.j[k + 1]?.tur === "sayi" || /^[-–—(]$/.test(soz(this.j, k + 1))))) ekli = true;
      if (HUKUM.test(s)) hukum = true;
    }
    // `ekli 3 sayılı Tıpta Uzmanlık Yan Dalları, Bağlı Ana Dalları ve Eğitim Sürelerine Dair Çizelgeye`: adı uzun
    for (let k = yakinda; ekli && cetvel === undefined && k < Math.min(engel?.bas ?? this.j.length, o.son + 40); k++) {
      if (CETVEL.test(this.j[k]!.s)) cetvel = cetvelYeri(this.j, k);
      else if (!this.j[k]!.buyuk && !/^(?:,|ve|ile|veya|için|dair|ilişkin|ait|hakkında|göre)$/u.test(this.j[k]!.s)) break;
    }
    const yalin = o.hal === "yalin" || o.hal === "ins";
    const ekleriyle = yalin && /^(?:ekleri|tadilleri|değişiklikleri)$/u.test(soz(this.j, ilk)); // `… Kanunuyla ekleri kaldırılmıştır`
    const adIslemi = o.hal === "gen" && this.dogrudanAdIslemi(o.son, n);
    const ekliMi = ekli && !ekleriyle && !(yalin && soz(this.j, ilk) === "ve");
    this.nesneEkle({
      duzenler: d,
      bas: o.bas,
      son: o.son,
      madde: null,
      cozuldu: false,
      ekli: ekliMi,
      cetvel: ekliMi ? cetvel : undefined,
      istisna: this.istisnaBekliyor || (this.ileri !== null && this.ileriKismi),
      butun: (yalin && !HUKUM.test(soz(this.j, ilk)) && !TAMLAYAN.test(soz(this.j, ilk)) && (ekleriyle || !EK_SOZU.test(soz(this.j, ilk)))) || TAMAMI.test(soz(this.j, o.son)) || adIslemi,
      hukum,
    });
    this.istisnaBekliyor = false;
    return n;
  }

  private maddele(o: MaddeAtfi, n: number): void {
    if (o.hal === "abl" && /^(?:sonra|önce|itibaren)/u.test(soz(this.j, o.son))) return;
    if (this.gecmisMi(o, n)) return;
    if (!o.ortuk && anmaMi(this.j, o.son)) {
      this.ust.sonMadde = null;
      return;
    }
    if (o.ortuk && this.acik.length === 0) return;
    // `Kanuna ekli Tip Sözleşmenin 3 üncü maddesi`: madde kanunun değil, ekinindir
    if (EK_METNININ.test(soz(this.j, o.bas - 1)) && this.duzen !== null && this.acik.some((h) => h.madde === null && h.ekli && ayniMi(h.duzenler, this.duzen))) {
      this.ust.sonMadde = null;
      return;
    }
    this.duzen ??= this.ust.sonuncu() ?? KIMLIKSIZ;
    const tam = o.ortuk ? null : (o.hal === "yalin" && !parcasiMi(this.j, o.son) && !this.parcaIstisna) || TAMAMI.test(soz(this.j, o.son)) || (o.hal === "gen" && this.dogrudanAdIslemi(o.son, n));
    for (const h of this.acik) {
      if (h.madde === null && ayniMi(h.duzenler, this.duzen)) h.cozuldu = true;
      if (tam !== null && h.madde?.tam === null) h.madde.tam = tam;
    }
    this.acik = this.acik.filter((h) => (h.madde === null ? !h.cozuldu : h.madde.tam === null));
    this.nesneEkle({ duzenler: this.duzen, bas: o.bas, son: o.son, madde: { liste: o.maddeler, tam }, cozuldu: false, ekli: false, istisna: false, butun: false, hukum: false });
    this.ust.sonMadde = o.maddeler === null ? null : { duzenler: this.duzen, liste: o.maddeler };
    if (this.listeBasi !== null) this.listeBasi.okundu = true;
    this.listeBasi = null;
  }

  /** Düzenlemenin eki. Hangi düzenlemenin: önündeki (`Kanuna ekli`), yazılmamışsa maddede değişen. */
  private cetvel(o: CetvelAtfi, n: number): void {
    const onceki = this.ogeler[n - 1];
    const sahibi = onceki?.t === "duzen" && onceki.son === o.bas ? onceki : null;
    const okunmayan = sahibi === null && DUZENLEME_SOZU.test(soz(this.j, o.bas - 1)); // `ilgili Kanun Hükmünde Kararnamenin eki listenin`
    const d = sahibi !== null || okunmayan ? null : o.bicim === "eki" ? this.nesneDuzeni : o.bicim === "numarali" ? this.cumleDuzeni : null;
    if (sahibi?.kaynak === "bu" || (sahibi === null && !okunmayan && d === null && o.bicim !== "eki")) {
      this.kendiEki = true;
      if (sahibi !== null) this.buVar = true;
      return;
    }
    if (anmaMi(this.j, o.son, false)) return;
    const duzenler = sahibi !== null ? this.duzen : (d ?? KIMLIKSIZ);
    if (duzenler === null) return;
    const acik = this.acik.findLast((h) => h.madde === null);
    if (acik !== undefined && acik.duzenler === duzenler) {
      acik.ekli = true;
      acik.cetvel = cetvelBirlestir(acik.cetvel, o.yer);
    } else if (sahibi === null) this.nesneEkle({ duzenler, bas: o.bas, son: o.son, madde: null, cozuldu: false, ekli: true, cetvel: o.yer, istisna: false, butun: false, hukum: false });
  }

  /** Numarasız madde sözü: `aynı maddenin`, `diğer maddeleri`, `bütün maddeleri`. */
  private sayisiz(i: number, n: number): void {
    const once = soz(this.j, i - 1);
    const c = cekim(this.j[i]!.s.slice(5));
    if (c === null) return;
    const son = this.ust.sonMadde;
    if (/^(?:aynı|anılan|mezkur)$/u.test(once) && son !== null && (this.duzen === null || ayniMi(son.duzenler, this.duzen))) {
      this.duzen = son.duzenler;
      this.maddele({ ...c, t: "madde", maddeler: c.cogul ? [...son.liste] : son.liste.slice(-1), ortuk: false, bas: i - 1, son: i + 1 }, n);
      return;
    }
    if (!c.cogul) return;
    const acik = /^(?:bütün|tüm)$/u.test(once) && c.hal === "yalin" ? this.acik.findLast((h) => h.madde === null) : undefined;
    if (acik !== undefined) acik.butun = true;
    if (/^(?:diğer|sonraki|müteakip|izleyen)$/u.test(once) && this.duzen !== null && !this.acik.some((h) => h.madde === null && ayniMi(h.duzenler, this.duzen))) this.nesneEkle({ duzenler: this.duzen, bas: i, son: i + 1, madde: null, cozuldu: false, ekli: false, istisna: false, butun: false, hukum: true });
  }

  /** `1050 sayılı … Kanunu, 6245 sayılı … Kanunu ve 832 sayılı … Kanununa tabi`: hâl eki yalnız sondadır, öncekiler de anılmıştır. */
  private anilanlariGeriAl(bas: number): void {
    let sinir = bas;
    for (let h = this.hedefler.at(-1); h !== undefined && h.madde === null && h.butun; h = this.hedefler.at(-1)) {
      for (let k = h.son; k < sinir; k++) if (!/^(?:,|ve|veya|ile|tarihli|tarih)$/u.test(soz(this.j, k)) && this.j[k]!.tur !== "tarih" && this.j[k]!.tur !== "sayi" && soz(this.j, k) !== "sayılı") return;
      this.hedefler.pop();
      this.acik = this.acik.filter((x) => x !== h);
      sinir = h.bas;
    }
  }

  private nesneEkle(h: Hedef): void {
    this.hedefler.push(h);
    if (h.madde !== null && h.madde.tam !== null) return;
    if (this.acik.length >= ACIK_AZAMI) this.acik = this.acik.slice(-ACIK_AZAMI / 2);
    this.acik.push(h);
  }

  private nesneleriBirak(): void {
    this.hedefler = [];
    this.acik = [];
  }

  /** `14 üncü maddesi hariç diğer maddeleri`: listelenen maddeler nesne değildir. `birinci fıkrası hariç`: madde yine değişir. */
  private haric(i: number): void {
    const once = soz(this.j, i - 1);
    if (/^(?:fıkra|ben[td]|cümle|paragraf|ibare)/u.test(once)) {
      this.parcaIstisna = true;
      return;
    }
    this.haricVar = true;
    const kanun = this.hedefler.findLast((h) => h.madde === null);
    if (kanun !== undefined && kanun === this.hedefler.at(-1) && kanun.son === i) {
      // `2918 sayılı Kanun hariç`, `5237 sayılı Kanunun dışındaki kanunlar`: kanunun kendisi dışarıda
      this.hedefler.pop();
      this.acik = this.acik.filter((h) => h !== kanun);
      this.anilanlariGeriAl(kanun.bas);
      return;
    }
    // `33 üncü maddesinin (C) bendi ile … ilişkin hükümleri hariç`: sayılan maddeler de dışarıda
    if (once.startsWith("madde") || (HUKUM.test(once) && kanun !== undefined && kanun !== this.hedefler.at(-1))) {
      const kuyruk = this.hedefler.splice(kanun === undefined ? 0 : this.hedefler.lastIndexOf(kanun));
      for (const h of kuyruk) if (h.madde === null || (kanun !== undefined && !ayniMi(h.duzenler, kanun.duzenler))) this.hedefler.push(h);
    }
    if (kanun === undefined) this.istisnaBekliyor = true;
    else {
      if (kanun.cozuldu) this.acik.push(kanun);
      kanun.cozuldu = false;
      kanun.istisna = true;
    }
  }

  // --- işlem

  private cumle(i: number): void {
    if (this.hedefler.length > 0) {
      if (this.supheli.length === 0) this.supheli = this.hedefler;
      this.ileri = null;
      this.nesneleriBirak();
    }
    this.cumleDuzeni = null;
    this.sozBitti(i + 1);
  }

  /** İşlem listesinde olmayan yüklem: ne yaptığı bilinmez ama kanun düşmez. `aşağıdaki şekilde` diyorsa maddesiyle, demiyorsa maddesi belirsiz yazılır. */
  private taninmayan(o: Yuklem, n: number): void {
    if ((this.cumleDuzeni ?? this.nesneDuzeni) === null) return;
    const nesneler = this.hedefler.filter((h) => (h.madde !== null || h.ekli) && !this.aracMi(h) && h.duzenler.some((d) => d.adres !== null || d.ad !== null));
    if (nesneler.length === 0) return;
    if (this.sozde(o.bas, /^(?:aşağıdaki|şeklinde|şekilde)$/u)) {
      this.islem({ t: "islem", fiil: "degistir", bicim: "kesin", bas: o.bas, son: o.son }, n);
      return;
    }
    const simdi = this.sozMetni(o);
    /** Düzenlemenin bütün nesneleri cetvel mi. */
    const cetvelMi = new Map<Duzen, boolean>();
    for (const h of nesneler) for (const d of h.duzenler) cetvelMi.set(d, h.cetvel !== undefined && cetvelMi.get(d) !== false);
    for (const d of cetvelMi.keys()) this.kayitYerleri.push({ yer: o.bas, d });
    for (const [d, cetvel] of cetvelMi) this.satirlar.push({ d, maddeler: null, islem: "degisti", butunuyle: false, simdi, cetvel, yeni: new Set(), okundu: false });
    this.islemiAn(o, n, "degistir", [...cetvelMi.keys()]);
    this.islemVar = true;
    this.nesneleriBirak();
    this.sozBitti(o.son);
  }

  /** Kararın dayandığı kanunlar, yüklemin sözünden: `belirlenmiştir`de maddesi ya da eki anılanlar, `karar verilmiştir`de kendisi ya da maddesi gerekçe olanlar. */
  private dayanaklariBul(yuklem: Yuklem, n: number): void {
    const { belirleme = false, kararVerme = false } = this.ust.secenek;
    if (!belirleme && !kararVerme) return;
    const s = sozler(this.j, yuklem.bas - 1, yuklem.son);
    const karar = kararVerme && KARAR_YUKLEMI.test(s);
    if (!karar && !(belirleme && BELIRLEME.test(s))) return;
    let bas = n;
    while (bas > 0 && this.ogeler[bas - 1]!.t !== "cumle" && this.ogeler[bas - 1]!.t !== "yuklem") bas--;
    const gerekceler = karar ? this.gerekceler(bas, n) : null;
    let onceki = this.duzen;
    let sahibi: readonly Duzen[] = [];
    for (let k = bas; k < n; k++) {
      const o = this.ogeler[k]!;
      let uyar = false;
      if (o.t === "duzen") {
        sahibi = o.kaynak === "bu" ? [] : this.ust.coz(o, onceki);
        if (o.kaynak !== "bu") onceki = sahibi;
        const madde = this.ogeler[k + 1];
        uyar = karar ? gerekceler!.has(k) : madde?.t === "madde" ? !this.gecmisMi(madde, k + 1) : EK_SOZU.test(soz(this.j, o.son));
      } else uyar = gerekceler?.has(k) === true;
      if (uyar) for (const d of sahibi) if (/^(?:kanun|khk|cbk)$/.test(d.tur) && (d.adres ?? d.ad) !== null) this.ust.dayanaklar.set((d.adres ?? d.ad)!, d);
    }
  }

  /**
   * Gerekçe olan madde öğeleri ve maddesi yazılmamış düzenlemeler: ardından `gereğince`, `uyarınca`, `istinaden`, `hükmüne göre` gelenler ve onlara virgül, `ve`, `ile` ile bağlananlar
   * (`3065 sayılı Kanunun 28 inci maddesi ile 4760 sayılı Kanunun 12 nci maddesi gereğince`, `6356 sayılı Kanun uyarınca`).
   */
  private gerekceler(bas: number, n: number): Set<number> {
    const sonuc = new Set<number>();
    for (let k = n - 1; k >= bas; k--) {
      const o = this.ogeler[k]!;
      if (o.t !== "madde" && (o.t !== "duzen" || o.kaynak === "bu" || (o.hal === "gen" && this.ogeler[k + 1]?.t === "madde"))) continue;
      let { yer } = parcayiAtla(this.j, o.son);
      if (sozler(this.j, yer, yer + 2) === "verdiği yetkiye") yer += 2;
      if ((GEREKCE.test(soz(this.j, yer)) && !(/^(?:istinaden|dayanılarak)$/u.test(soz(this.j, yer)) && SIFAT_FIIL.test(soz(this.j, yer + 1)))) || (soz(this.j, yer) === "göre" && HUKUM.test(soz(this.j, yer - 1)))) sonuc.add(k);
      else if (/^(?:,|ve|ile)$/u.test(soz(this.j, yer))) {
        const sonraki = this.ogeler[k + 1];
        const madde = sonraki?.t === "duzen" && !sonuc.has(k + 1) && (o.t === "madde" || sonraki.hal === "gen") ? k + 2 : k + 1;
        // arada yalnız sonrakinin tarihi olabilir: `, 6/6/2002 tarihli ve 4760 sayılı`
        if (sonraki !== undefined && sonuc.has(madde) && sonraki.bas - yer <= 5 && this.j.slice(yer + 1, sonraki.bas).every((t) => t.tur === "tarih" || t.s === "tarihli" || t.s === "ve")) sonuc.add(k);
      }
    }
    return sonuc;
  }

  private sozBitti(i: number): void {
    this.anilan = null;
    this.istisnaBekliyor = false;
    this.parcaIstisna = false;
    this.haricVar = false;
    this.buVar = false;
    this.kendiEki = false;
    this.sozBasi = i;
    while (this.j[this.sozBasi]?.tur === "alinti") this.sozBasi++;
  }

  private islem(o: IslemSozu, n: number): void {
    this.islemVar = true;
    const listeli = o.fiil === "kaldir" && this.sozde(o.bas, /^aşağıdaki$/u) && this.sozde(o.bas, /^(?:hükümler|kanunlar|maddeler|mevzuat|düzenleme|kararname)/u);
    this.ileri = null;
    if (soz(this.j, o.son) === ":" || this.sozde(o.bas, /^aşağıda$/u) || listeli) {
      this.ileri = o;
      this.ileriKismi = this.haricVar || this.sozde(o.bas, /^(?:kanunların|kanunlardaki|mevzuatın)$/u);
    }
    if (this.ileri === null || this.hedefler.length > 0) this.uygula(o, n);
    const son = this.satirlar.at(-1);
    this.listeBasi = this.ileri !== null && son !== undefined && son.maddeler === null && !son.butunuyle && !son.cetvel ? son : null;
    this.sozBitti(o.son);
  }

  private uygula(o: IslemSozu, n: number | null): void {
    const blok = this.yeniMetin(o, n);
    const { tirnakli } = blok;
    const yeni = o.fiil === "ekle" ? this.yeniMaddeSozu(o.bas, n ?? 0) : null;
    const yeniCetvel = o.fiil === "ekle" && this.yeniCetvelMi(o.bas);
    const simdi = tirnakli && blok.metin !== "" ? (blok.kisa ??= kirp(blok.metin)) : this.sozMetni(o);
    const zayif = zayifMi(this.j, o);
    const tekMadde = this.tekMaddeMi(o.bas);
    const satirlar: Satir[] = [];
    const yerleri = new Map<string, { satir: Satir; kume: Set<string> }>();
    const ekle: Ekle = (duzenler, liste, islem, { butunuyle = false, cetvel = false, yeni: basliktan = false } = {}) => {
      const tekil = basliktan && tekMadde;
      for (const d of duzenler) {
        if ((this.ust.butce -= 1 + (liste?.length ?? 0)) < 0) return;
        const anahtar = liste === null || d.adres === null ? null : `${islem} ${d.adres}`;
        let yer = anahtar === null ? undefined : yerleri.get(anahtar);
        if (yer === undefined) {
          yer = { satir: { d, maddeler: liste === null ? null : [], islem, butunuyle, simdi: islem === "kaldirildi" ? null : simdi, cetvel, yeni: new Set(), okundu: false, tekil }, kume: new Set() };
          satirlar.push(yer.satir);
          if (anahtar !== null) yerleri.set(anahtar, yer);
        }
        for (const m of liste ?? []) {
          if (yer.kume.has(m)) continue;
          yer.kume.add(m);
          yer.satir.maddeler!.push(m);
          if (basliktan) yer.satir.yeni.add(m);
        }
      }
    };
    const nesneler = this.hedefler.filter((h) => (!h.cozuldu || h.ekli) && (!zayif || this.zayifNesnesiMi(h, o)));
    /** Yeni metindeki maddelerden bu cümlede zaten değişen ya da taşınanlar düşülür. */
    let nolar: string[] | null = null;
    let bilinen: Map<string | null, Set<string>> | null = null;
    const yeniler = (d: readonly Duzen[]): string[] | null => {
      nolar ??= (blok.nolar ??= yeniNumaralar(blok))[o.fiil === "ekle" && !yeni?.onek ? "eklenen" : "hepsi"];
      if (nolar.length === 0 || nolar.length > this.ust.butce) return null;
      if (bilinen === null) {
        bilinen = new Map();
        for (const h of [...this.hedefler, ...this.tasinan]) {
          let kume = bilinen.get(h.duzenler[0]!.adres);
          if (kume === undefined) bilinen.set(h.duzenler[0]!.adres, (kume = new Set()));
          for (const m of h.madde?.liste ?? []) kume.add(m);
        }
      }
      const kalan = nolar.filter((m) => bilinen!.get(d[0]!.adres)?.has(m) !== true);
      const onek = yeni?.onek ?? "";
      // `aşağıdaki geçici madde` diye anılıp `MADDE 5-` diye yazılan; `GEÇİCİ MADDE` başlığı da varsa öbürü geçici değildir
      const onekli = onek === "" ? kalan : kalan.some((m) => m.startsWith(`${onek} `)) ? kalan.filter((m) => !/^\d/.test(m)) : kalan.map((m) => (/^\d/.test(m) ? `${onek} ${m}` : m));
      return onekli.length > 0 ? onekli : null;
    };
    const kanunuKaldirir = o.fiil === "kaldir" && this.kanunuKaldirirMi(o);
    for (const h of nesneler) {
      if (h.madde !== null) {
        const tam = h.madde.tam === true;
        ekle(h.duzenler, h.madde.liste, tam && o.fiil === "ekle" ? "eklendi" : tam && o.fiil === "kaldir" ? "kaldirildi" : "degisti");
      } else if (o.fiil === "kaldir" && h.butun && !h.istisna) {
        const butunuyle = kanunuKaldirir && !this.aracMi(h);
        ekle(h.duzenler, null, butunuyle ? "kaldirildi" : "degisti", { butunuyle, cetvel: !butunuyle && h.cetvel !== undefined });
      } else if (h.cetvel !== undefined || (yeniCetvel && !h.ekli)) {
        ekle(h.duzenler, null, h.cetvel === "ici" ? "degisti" : yeniCetvel ? "eklendi" : o.fiil === "kaldir" && h.cetvel === "kendisi" ? "kaldirildi" : "degisti", { cetvel: true });
        if (yeni !== null) ekle(h.duzenler, yeniler(h.duzenler), "eklendi", { yeni: true });
      } else if (h.ekli) ekle(h.duzenler, null, "degisti");
      else if (o.fiil === "kaldir") ekle(h.duzenler, null, h.istisna || h.hukum ? "kaldirildi" : "degisti");
      else if (yeni !== null) ekle(h.duzenler, yeniler(h.duzenler), "eklendi", { yeni: true });
      else ekle(h.duzenler, tirnakli ? yeniler(h.duzenler) : null, "degisti", { yeni: true });
    }
    if (yeni !== null && !nesneler.some((h) => h.madde === null) && !satirlar.some((x) => x.islem === "eklendi")) {
      const d = this.duzen ?? this.ust.sonuncu();
      if (d !== null) ekle(d, yeniler(d), "eklendi", { yeni: true });
    }
    if (satirlar.length === 0) this.nesnesiz(o, ekle);
    // `4 üncü madde … altı ay sonra yürürlükten kalkar`: kanunu yazılmayan kendi maddesidir
    const kendisi = o.bicim === "genis" && !this.sozde(o.bas, /^(?:kanunlar|mevzuat)/u);
    for (const x of satirlar) {
      if (kendisi && x.d.adres === null && x.d.ad === null) continue;
      this.satirlar.push(x);
      this.kayitYerleri.push({ yer: o.bas, d: x.d });
    }
    if (satirlar.length > 0) for (const h of nesneler) for (const d of h.duzenler) this.kayitYerleri.push({ yer: h.bas, d });
    this.islemiAn(o, n, o.fiil, satirlar.map((x) => x.d));
    if (nesneler.length > 0) {
      this.tasinan = nesneler;
      this.tasinanBittiMi = nesneler.every((h) => (h.madde === null ? h.butun : h.madde.tam === true)) && o.fiil !== "degistir";
    }
    this.nesneleriBirak();
  }

  /** Zayıf işlemin nesnesi kanunun kendisi olamaz: eki, maddesindeki bir şey (`7 nci maddesinde yer alan kadrolar`) ya da hemen önündeki maddedir. `Anayasanın 121 inci maddesi ile … Valiliği ihdas edilmiştir`te hiçbiri yok. */
  private zayifNesnesiMi(h: Hedef, o: IslemSozu): boolean {
    if (h.ekli) return true;
    if (h.madde === null || this.aracMi(h) || h.duzenler.every((d) => d.adres === null && d.ad === null)) return false;
    return h.madde.tam === false || o.bas - h.son <= 4 || this.alintiVar(h.son, o.bas);
  }

  /** Kanunun kendisi kaldırılıyor mu: `yürürlükten kaldırılmıştır`, `ilga edilmiştir`, `… Kanunu kaldırılmıştır`. `… Genel Müdürlüğü kaldırılmıştır` ve `… çıkarılmıştır` kanunu kaldırmaz. */
  private kanunuKaldirirMi(o: IslemSozu): boolean {
    if (/^(?:çıkar|silin)/u.test(soz(this.j, o.bas))) return false;
    for (const n of [1, 2]) if (/^(?:yürürlükten|meriyetten|ilga)$/u.test(soz(this.j, o.bas - n))) return true;
    let i = o.bas - (soz(this.j, o.bas - 1) === "," ? 2 : 1);
    if (soz(this.j, i) === "birlikte") i -= soz(this.j, i - 1) === "ile" ? 2 : 1; // `ek ve tadilleri ile birlikte`
    return DUZENLEME_SOZU.test(soz(this.j, i)) || HUKUM.test(soz(this.j, i)) || /^(?:madde|fıkra|ben[td]|cümle|ek|ekleri|değişiklik|tadil)/u.test(soz(this.j, i));
  }

  /** `1164 sayılı Kanun ile kurulan …`, `… ek 13 üncü maddesi ile kurulan Fon`: atıf, işlemin nesnesi olan şeyin dayanağıdır. `… Kanun ile buna dayanılarak konulan kararlar`da değildir. */
  private aracMi(h: Hedef): boolean {
    const i = soz(this.j, h.son) === "(" ? (ayracSonu(this.j, h.son) ?? h.son) : h.son;
    if (soz(this.j, i) !== "ile" || /^(?:bu|bun|aynı|ek$|ekleri|değişiklik|tadil)/u.test(soz(this.j, i + 1))) return false;
    for (let k = i + 1; k < Math.min(this.j.length, i + 12) && !["sayılı", ",", ";"].includes(soz(this.j, k)); k++) if (SIFAT_FIIL.test(soz(this.j, k))) return true;
    return false;
  }

  /** İşlemin kendi nesnesi yok: önceki nesne sürer; o da yoksa değişiklik sessizce düşmez. */
  private nesnesiz(o: IslemSozu, ekle: Ekle): void {
    // `ekli (1) sayılı listede yer alan kişiler … çıkarılmıştır`, `bu Kanuna bağlı cetvelde yazılı kadrolar konulmuştur`
    if (this.kendiEki && !this.alintiVar(this.sozBasi, o.bas) && (this.buVar || !this.sozde(o.bas, /^(?:madde|kanun|kararname|yönetmeli)/u))) return;
    if (this.tasinan.length > 0) {
      if (!this.tasinanBittiMi || this.sozde(o.bas, /^madde(?:ye|nin|sine|sinin|de|sinde)$/u)) for (const h of this.ust.butce < 0 ? [] : this.tasinan) ekle(h.duzenler, h.madde?.liste ?? null, "degisti", { cetvel: h.cetvel !== undefined });
      return;
    }
    if (this.buVar) return;
    const alintili = this.alintiVar(this.sozBasi, o.bas) && !this.adDegisimi(o.bas);
    if (zayifMi(this.j, o) && !(alintili && this.sozde(o.bas, /^(?:ibare|madde|fıkra|ben[td]|kanun|kararname)/u))) return;
    const iz = this.izVar(o.bas) || (ARTIRMA.test(soz(this.j, o.bas - (soz(this.j, o.bas - 1) === "," ? 2 : 1))) && this.sozde(o.bas, /^kanunlar/u));
    // `… uyarınca çıkarılan Yönetmelik yürürlükten kaldırılmıştır`: nesne anılan kanun değildir
    const baska = [1, 2, 3].some((k) => /^(?:yönetmelik|tebliğ|karar|genelge|tüzük|usul|esaslar)$/u.test(soz(this.j, o.bas - k)));
    if (this.anilan !== null && !baska) {
      if (iz) ekle(this.anilan, null, "degisti");
    } else if ((iz && (baska || alintili || this.sozde(o.bas, /^(?:madde|kanun|kararname|yönetmeli)/u))) || this.sozde(o.bas, PARCA)) ekle(KIMLIKSIZ, null, "degisti");
  }

  // --- çevre

  private sozde(son: number, kalip: RegExp): boolean {
    for (let k = Math.max(this.sozBasi, son - 400); k < son; k++) if (this.j[k]!.tur === "soz" && kalip.test(this.j[k]!.s)) return true;
    return false;
  }

  /** `… ilçesinin adı “X” olarak`, `… şeflerinin unvanı “Y” olarak değiştirilmiştir`: düzenleme değil, ad değişir. */
  private adDegisimi(son: number): boolean {
    for (let k = son - 1; k >= Math.max(this.sozBasi, son - 12); k--) if (this.j[k]!.tur === "alinti") return /^(?:adı|unvanı|ünvanı|isimi|ismi)$/u.test(soz(this.j, k - 1));
    return false;
  }

  private alintiVar(bas: number, son: number): boolean {
    for (let k = Math.max(bas, son - 400); k < son; k++) if (this.j[k]!.tur === "alinti") return true;
    return false;
  }

  /** İşlem sözü okunamadı ama değişiklik düzeni var: `aşağıdaki şekilde tadil olunmuştur: “…”`. Metni değiştirmeden farklı uygulatan da haberdir: `“a” ibaresi “b” şeklinde`, `bendi aşağıdaki şekilde uygulanır`. */
  private yeniMetinGeliyorMu(): boolean {
    let asagidaki = -Infinity;
    let yuklem = -Infinity;
    return this.j.some((t, k) => {
      if (t.s === "aşağıdaki") asagidaki = k;
      else if (t.tur === "soz" && /m[ıiuü]şt[ıiuü]r$/u.test(t.s)) yuklem = k;
      else if (t.s === "uygulanır" && k - asagidaki === 2) return soz(this.j, k - 1) === "şekilde" || (soz(this.j, k - 1) === "hükümler" && soz(this.j, k - 3) === "yerine");
      return t.tur === "alinti" && ((k - asagidaki <= 40 && yuklem > asagidaki) || (soz(this.j, k - 1).startsWith("ibare") && /^(?:şeklinde|olarak)$/u.test(soz(this.j, k + 1))));
    });
  }

  private izVar(son: number): boolean {
    return this.sozde(son, DEGISTIRME_IZI);
  }

  private sonrakiIslem(n: number): IslemSozu | null {
    for (let k = n + 1; k < Math.min(this.ogeler.length, n + 40); k++) {
      const o = this.ogeler[k]!;
      if (o.t === "islem") return o;
      if (o.t === "cumle") return null;
    }
    return null;
  }

  /** `Kararının yürürlükten kaldırılmasına`: iyelikli özne işlemin bütün nesnesidir. */
  private dogrudanAdIslemi(i: number, n: number): boolean {
    const o = this.ogeler[n + 1];
    return o?.t === "islem" && o.bicim === "ad" && o.bas - i <= 3 && !PARCA.test(soz(this.j, i));
  }

  /** `7599 sayılı Kanunla değişik`, `… Kanunun 3 üncü maddesi ile başlığıyla birlikte değiştirilen`, `… 3 üncü maddesiyle 5510 sayılı Kanuna eklenen`. `n`: atfın son öğesi. */
  private gecmisMi(o: DuzenAtfi | MaddeAtfi, n: number): boolean {
    const bitisikEk = o.hal === "ins";
    let arac = bitisikEk;
    let sonraki = n + 1;
    for (let k = o.son; k < Math.min(this.j.length, o.son + (bitisikEk ? 25 : 14)); k++) {
      const t = this.j[k]!;
      const oge = this.ogeler[sonraki];
      if (oge !== undefined && oge.bas === k) {
        if (oge.t === "duzen" && arac && (bitisikEk ? oge.hal !== "ins" : oge.hal === "dat" && GECMIS.has(soz(this.j, oge.son)))) {
          k = oge.son - 1;
          sonraki++;
          continue;
        }
        if ((oge.t === "madde" || oge.t === "cetvel") && bitisikEk) {
          k = oge.son - 1;
          sonraki++;
          continue;
        }
        if (oge.t !== "sayisiz") return false;
        sonraki++;
      }
      if (t.tur === "alinti" || t.s === ";" || t.s === ")") return false;
      if (GECMIS.has(t.s) || (GECMIS_OLAN.test(t.s) && soz(this.j, k + 1) === "olan")) return arac;
      if (t.s === "ile") arac = true;
      else if (t.tur === "soz" && (PARCA.test(t.s) || HUKUM.test(t.s))) {
        if (!t.s.startsWith("başlı") && /(?:yla|yle)$/u.test(t.s)) arac = true;
      } else if (!bitisikEk && !(GECMIS_ARASI.has(t.s) || siraSozuMu(t.s) || t.tur !== "soz" || t.s === "numaralı" || t.s === "sayılı" || t.s === "tarihli" || t.s === "ve")) return false;
    }
    return false;
  }

  /** `aşağıdaki geçici madde eklenmiştir`: işlemin nesnesi yeni bir madde (ya da maddeleriyle bölüm). Madde numaralıysa atıf olarak okunmuştur. */
  private yeniMaddeSozu(islemYeri: number, n: number): { onek: string } | null {
    for (let k = islemYeri - 1; k >= Math.max(this.sozBasi, islemYeri - 14); k--) {
      const t = this.j[k]!;
      if (t.tur !== "soz") continue;
      if (/^madde(?:ler)?$/u.test(t.s)) return this.ogeler.slice(Math.max(0, n - 14), n).some((o) => o.t === "madde" && o.bas <= k && k < o.son) ? null : { onek: MADDE_ONEKLERI.has(soz(this.j, k - 1)) ? soz(this.j, k - 1).replace("geçıcı", "geçici") : "" };
      if (/^(?:bölüm|kısım|ayrım)(?:ler|lar)?$/u.test(t.s)) return { onek: "" };
      if (CETVEL_YALIN.test(t.s)) {
        // `aşağıdaki geçici madde ve (VI) sayılı cetvel eklenmiştir`, `aşağıdaki ek madde ve bu maddeye bağlı ekli (2) sayılı liste eklenmiştir`
        while (k > this.sozBasi && (/^(?:sayılı|numaralı|aşağıdaki|ekteki|ekli|[ıivxl]+|bu|anılan|söz|konusu|maddeye|maddelere|bağlı|ilişkin|ait)$/u.test(soz(this.j, k - 1)) || (this.j[k - 1]!.tur !== "soz" && this.j[k - 1]!.tur !== "alinti" && this.j[k - 1]!.s !== ","))) k--;
        if (/^(?:ve|ile|,)$/u.test(soz(this.j, k - 1))) continue;
        return null;
      }
      if (PARCA.test(t.s) && !t.s.startsWith("başlı")) return null;
    }
    return null;
  }

  /** `aşağıdaki [geçici] madde`, `aşağıdaki hüküm`: yeni metin tek maddedir. `aşağıdaki madde ve geçici madde` değildir. */
  private tekMaddeMi(islemYeri: number): boolean {
    let k = islemYeri - 1;
    if (!/^(?:madde|hüküm)$/u.test(soz(this.j, k))) return false;
    if (MADDE_ONEKLERI.has(soz(this.j, k - 1))) k--;
    return soz(this.j, k - 1) === "aşağıdaki" && !(k - 3 >= this.sozBasi && /^(?:ve|ile)$/u.test(soz(this.j, k - 2)));
  }

  /** `aşağıdaki (V) sayılı liste eklenmiştir`, `(VI) sayılı cetvel ve aşağıdaki geçici madde eklenmiştir`: eklenen, cetvelin kendisi. */
  private yeniCetvelMi(islemYeri: number): boolean {
    for (let k = islemYeri - 1; k >= Math.max(this.sozBasi, islemYeri - 14); k--) {
      const t = this.j[k]!;
      if (t.tur === "alinti") return false;
      if (t.tur !== "soz" || MADDE_ONEKLERI.has(t.s) || /^(?:ve|ile|olarak|aşağıdaki|ekteki|sayılı|numaralı|madde(?:ler)?)$/u.test(t.s)) continue;
      return CETVEL_YALIN.test(t.s);
    }
    return false;
  }

  /** İşlemin getirdiği metin: hemen ardındaki tırnaklar; `aşağıdaki` deniyorsa cümlenin sonundakiler. Tırnak yoksa ya da kapanmamışsa bir sonraki işleme kadar her şey (yalnız madde numarası aramak için). */
  private yeniMetin(o: IslemSozu, n: number | null): YeniMetin {
    if (!this.sozde(o.bas, /^aşağıdaki$/u)) return METIN_YOK;
    const hemen = this.tirnaktakiler(o.son);
    if (hemen.metin !== "") return hemen;
    if (n === null) return METIN_YOK;
    const cumle = this.cumleSonu[n] ?? this.ogeler.length;
    const bas = this.ogeler[cumle]?.son ?? this.j.length;
    const sonda = this.tirnaktakiler(bas);
    if (sonda.metin !== "") return sonda;
    const ilk = this.j[bas]?.bas;
    if (ilk === undefined) return METIN_YOK;
    if (this.sonrakiMetin?.bas !== ilk) {
      const sonrakiIslem = this.ogeler.slice(cumle, cumle + 200).find((x) => x.t === "islem");
      this.sonrakiMetin = { bas: ilk, blok: { metin: this.metin.slice(ilk, sonrakiIslem === undefined ? this.j.at(-1)!.son : this.j[sonrakiIslem.bas]!.bas).trim(), tirnakli: false } };
    }
    return this.sonrakiMetin.blok;
  }

  /** `i`den başlayan ardışık tırnakların içi. */
  private tirnaktakiler(i: number): YeniMetin {
    let blok = this.tirnaklar.get(i);
    if (blok === undefined) {
      const parcalar: string[] = [];
      for (let k = i; k < this.j.length; k++) {
        const t = this.j[k]!;
        if (t.tur === "alinti") parcalar.push(this.metin.slice(t.bas + 1, t.son - 1).trim());
        else if (t.tur !== "im" || t.s === "(") break;
      }
      this.tirnaklar.set(i, (blok = { metin: parcalar.join("\n"), tirnakli: true, parcalar }));
    }
    return blok;
  }

  /** İşlemi anlatan söz, kırpılmış. */
  private sozMetni(o: { bas: number }): string | null {
    const ilk = this.j[this.sozBasi];
    const son = this.j[Math.min(o.bas, this.j.length - 1)];
    if (ilk === undefined || son === undefined || ilk.bas > son.bas) return null;
    return kirp(this.metin.slice(ilk.bas, son.son).replace(/^[\s,;.]*(?:ve\s+)?(?:\(\d{1,2}\)\s+)?/u, "").replace(/\s+/g, " ")) || null;
  }
}

/**
 * Değiştiren metnin etkilediği düzenlemeler, metindeki sırayla. Metin bir kalemin tam metnidir (kanun, KHK, kararname, yönetmelik, tebliğ, karar).
 * Değişmeyen dayanaklar (yalnız `secenek` isterse) sondadır.
 */
export function degisiklikleriBul(metin: string, secenek: OkumaSecenegi = {}): Etkilenen[] {
  const duz = duzlestir(metin);
  const o = new Okuyucu(duz, secenek);
  for (const m of kendiMaddeleri(duz)) o.madde(m.baslikSonu, m.son);
  if (o.butce < 0) o.yaz({ adres: null, ad: null, tur: "kanun" }, null, "degisti", false, null); // sayılamayanlar sessizce düşmez
  const adlar = new Map(o.bulunan.flatMap((e) => (e.adres !== null && e.ad !== null ? [[e.adres, e.ad] as const] : [])));
  const degisen = new Set(o.bulunan.map((e) => e.adres ?? e.ad));
  const dayanaklar = [...o.dayanaklar].flatMap(([k, d]): Etkilenen[] => (degisen.has(k) ? [] : [{ adres: d.adres, ad: d.ad, maddeler: null, islem: "eklendi", butunuyle: false, iliski: "dayanak", simdi: null }]));
  return [...o.bulunan.map((e) => (e.ad === null && e.adres !== null ? { ...e, ad: adlar.get(e.adres) ?? null } : e)), ...dayanaklar];
}
