// Kararın KENDİ sonucu (canlı bulgu B1): iskeletin "Hüküm özeti", "Karşı oy var", "İncelenen karar" ve "İçindekiler" satırları bundan kurulur (`derinlik.ts`).
// Saf ve eşzamanlıdır: ağ, depo ve saat yok.
//
// Neden ayrı bir modül: bir ajan özete bakıp "Yargıtay onadı/bozdu" der. Yanlış özet, özetsizlikten kötüdür; bu yüzden kural şudur: sonuç kapanış formülüne ("… oybirliğiyle
// karar verildi") bağlanamıyorsa özet YAZILMAZ (`yaz` null döner) ve çağıran bunu açıkça söyler. Kalıplar 20.896 gerçek kararda ölçüldü (`tools/ozet-olcum/`).
//
// Yol
//   1. Kapanış: kararın kendi "karar verildi"si; künyedeki karar tarihini taşıyan seçilir. Taşıyan yoksa tahmin edilmez: ardına yazılmış şerhten öncekilerin sonuçları aynı türdense
//      sonuncusu yazılır ve belgede birden çok karar olduğu söylenir, değilse susulur. Kapanış yoksa (kesik metin, dilekçe) özet de yoktur. Kapanışın ardı (imza, karşı oy, eklenmiş
//      ilam) dışarıdadır.
//   2. Künye bloğu: `ANAHTAR : değer` satırları (HÜKÜM, SUÇ, TEMYİZ EDEN …) özetin kaynağı olamaz; oradaki HÜKÜM alt mahkemenindir ve yalnız `incelenen` olarak verilir.
//   3. Hüküm bölümü: kapanıştan önceki son "güçlü" başlık (HÜKÜM, SONUÇ, KARAR SONUCU; KARAR ancak numaralıysa ya da "açıklanan nedenlerle" ile sürüyorsa). Yoksa gövde kipi:
//      yalnız büyük harfli asıl hükümler ve kapanış cümlesi.
//   4. Başkasının sözü: ardında "ibaresinin", "gerekçesiyle" gibi bir söz gelen tırnaklı metin, üyenin oyu, tebliğnamedeki istem, savcının ve tetkik hâkiminin düşüncesi, öznesi yazılmış
//      numaralı liste ("Bölge adliye mahkemesince;⏎1- …"). İçindeki fiil hüküm değildir, metni kaleme girmez.
//   5. Fiiller: adlaşmış fiil + yönelme hâli ("bozulmasına", "reddine", "olmadığına"). Sağdan sola tek geçişte her fiil kararın kendi hükmü mü (H), anlatının ya da başka bir
//      adın parçası mı (N: "… reddine KARAR VERİLMİŞ", "… olduğuna İLİŞKİN"), yoksa izleyen fiilin parçası mı ("-": "… verilmesine YER OLMADIĞINA") belirlenir. Bir ada bağlanan
//      dizide ("ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemin İPTALİNE") ilk fiil o adın içeriği olabilir (`esYapida`); içerik mi hüküm mü belli değilse susulur.
//      Gövde kipinde ilk kanun yolu hükmünden önceki esas hükmü ("davanın KABULÜNE … hükmün BOZULMASINA") alt mahkemenin aktarımıdır, yazılmaz.
//   6. Yazım: harç, tebliğ ve basmakalıp giriş kırpılır; sığmayan kalem SOLDAN kısalır (fiil sondadır, hep görünür); çok kalemde fiiller sayılarıyla yazılır. Kararın yazılmayan bir
//      hükmü kaldıysa (kalem sınırı, gövdede verilmiş kısmi hüküm, kısalan kalemin içinde kalan fiil) özetin sonuna "; …" gelir. Basmakalıp dosya işlemi ("dosyanın mahkemesine
//      gönderilmesine") düştüğünde söylenmez.
//
// Bilinen sınırlar
//   - Özet eksik kalabilir: ilk derece ve istinaf kararında gövdede verilen kısmi hüküm aranmaz (ölçülen 6 örneğin 6'sı aktarımdı); öyle bir hüküm olsa "; …" imi düşmez.
//   - Susulur: kapanışında "karar" sözü geçmeyen karar ("… REDDİNE oybirliğiyle verildi", AYM E. 1977/105) kapanışsız sayılır.
//   - Özet yanlış olabilir: "hükmün BOZULMASINA, sanığın tahliyesine yönelik talep yerinde görülmediğinden …" yazan bir talep aktarımında ilk fiil kararın hükmü sayılır (cümlenin doğal
//     okunuşu da budur); gerçek örneği görülmedi.
//
// Süre: karar metni dış kaynaktan gelir ve Worker CPU'su sınırlıdır; bütün geçişler doğrusaldır. Kural: uzun metinde koşan hiçbir kalıpta iç içe belirsiz nicelik ve başı
// çok yerde tutan sınırsız harf/`\S+` dizisi yoktur (sınır: `{0,12}`), geriye bakışlar sabit pencerededir, döngüler konumu ileri taşır. (Taslakta bir giriş kalıbı tek bir gerçek
// kararda 86 saniye, "dosyadosya…" dizisi 50.000 karakterde 12 saniye sürmüştü; `hukum-ozeti.test.ts` "süre" bölümü bu girdileri taşır.) Fiil taraması ayrıca kapanıştan
// önceki `PENCERE` karakterle sınırlıdır. Harf sınıfı `a-zA-ZÀ-ɏ` diye açık yazılır: `\p{L}` her kalıbın ilk kullanımdaki derlemesini pahalılaştırır (yeni açılan bir Worker'ın ilk
// özetinde ~30 ms). 1 MB'lık karar metninde 10–25 ms (`tools/ozet-olcum/`).

import { trBuyuk } from "./turkce";

export type KararOzeti = {
  /** En çok `azami` karakterlik hüküm özeti. `null`: sonuç metinden güvenle çıkarılamadı ya da `azami`ye fiili görünür kalacak biçimde sığmıyor. */
  yaz: (azami: number) => string | null;
  /** Kararın kendi sonucu bulundu mu? (`yaz` bulunmuş bir sonuç için de dar bütçede `null` dönebilir.) */
  bulundu: boolean;
  karsiOy: boolean;
  /** Belgede künye tarihinin ayıramadığı birden çok karar var. Sonuçları aynı türdense özet sonuncusunundur, değilse sonuç yazılmaz (`bulundu: false`). */
  birdenCok: boolean;
  /** İncelenen alt mahkeme hükmü, tek satır: künyeden (`HÜKÜM : …`), hukuk dairesi kararında künyede yoksa anlatının kalıp cümlesinden ("davanın kısmen kabulüne"); okunamıyorsa ya da karar bu hükmü değil yalnız bir yan kararı (ek karar, tashih, tavzih) inceliyorsa `null`. */
  incelenen: string | null;
  /** Ofsetlerin ait olduğu metin (girdinin arındırılmış hali: NFC, yumuşak tire ve sıfır genişlikli karakterler atılmış). */
  metin: string;
  /** Künye bloğundan sonraki ilk satırın başı. */
  kunyeSonu: number;
  /** Kararın kendi kapanışının (yoksa gövdenin) sonu: ardı imza, karşı oy ve eklerdir. */
  govdeSonu: number;
};

/** Kapanıştan geriye taranan en çok karakter. */
const PENCERE = 120_000;
const KUNYE_SATIR_AZAMI = 400;
const KUNYE_KARAKTER_AZAMI = 40_000;
/** Metindeki en çok "karar verildi" sayısı; ölçülen 20.896 kararda en çok 76. Aşılırsa özet yazılmaz. */
const KAPANIS_AZAMI = 400;
/** Pencerede bakılan en çok hüküm fiili; ölçülen kararlarda en çok 273. Aşılırsa özet yazılmaz. */
const FIIL_AZAMI = 1_000;

/** Türkçe küçük harf, AYNI uzunlukta: küçültülmüş metinde bulunan ofset özgün metinde de geçerlidir. */
const kucult = (s: string): string => s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
/**
 * Kaynakta boşluğu düşmüş sözcükler: "BOZULMASINApeşin", "ONANMASINADavalı", "OLDUĞUNAOYBİRLİĞİYLE", "KARARINBOZULMASINA", "ibaresininAnayasa’ya", "kararınBOZULMASINA"; eşleşmenin
 * sonuna boşluk konur. Harf sınıfları açık yazılır (`\p{Ll}` burada 15 kat yavaş) ve küçük harften sonra önce büyük harf aranır: metnin neredeyse tamamı ilk bakışta elenir.
 */
const YAPISIK =
  /[A-ZÇĞİÖŞÜÂÎÛ]{4}N[AE](?=[a-zçğıöşüâîû]|[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2}|OY\s?(?:BİR|ÇOK))|[A-ZÇĞİÖŞÜÂÎÛ]{3}(?=(?:BOZUL|ONAN)MASINA)|[a-zçğıöşüâîû](?=[A-ZÇĞİÖŞÜ])(?:(?<=[a-zçğıöşüâîû]{3})(?=[A-ZÇĞİÖŞÜ][a-zçğıöşüâîû]{2})|(?<=[a-zçğıöşüâîû]{2})(?=[A-ZÇĞİÖŞÜ]{4}))/g;
const harfMi = (c: number): boolean => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 0xc0 && c <= 0x24f && c !== 0xd7 && c !== 0xf7);
const boslukMu = (c: number): boolean => c === 32 || (c >= 9 && c <= 13) || c === 0xa0;

/**
 * Ardışık birleşik işaretlerin sekizden fazlasını atar. `normalize("NFC")` farklı sınıflardan uzun bir işaret dizisini karesel sürede sıralar (100.000 işaret ~5 saniye); hiçbir yazı bir
 * harfe bu kadar işaret koymaz. Dizisi olmayan metinde bedeli tek taramadır.
 */
export function isaretleriSinirla(s: string): string {
  return /[^\u0000-\u02ff]{9}/.test(s) ? s.replace(/(\p{M}{8})\p{M}+/gu, "$1") : s;
}

/** Ayrışık harf, yumuşak tire, sıfır genişlikli karakter: varsa metin önce arındırılır (yoksa bedeli tek taramadır). */
const ARINDIR = /[\u0300-\u036f\u00ad\u200b-\u200d\ufeff]/;
export function arindir(metin: string): string {
  if (!ARINDIR.test(metin)) return metin;
  return isaretleriSinirla(metin).normalize("NFC").replace(/[\u0307\u00ad\u200b-\u200d\ufeff]+/g, ""); // NFC'den sonra kalan birleşik nokta (`i` + U+0307) süstür
}

// --- kapanış ---------------------------------------------------------------------------------------------------------

const KARAR_VERILDI = /[Kk][Aa][Rr]?[Aa][Rr]?\s{0,3}[Vv]\s?[Ee][Rr]?([a-zA-ZÀ-ɏ]{2,9})/gu;
const VERILDI_EKLERI = new Set(["ildi", "ıldı", "ildı", "ıldi", "ild", "idi", "ilid", "idli", "ldi", "dildi"]);
const USULEN = /(?:usul[eü]n|usülen|usulden|açıkça|açıkca|alenen|yöntemince)[^.\n]{0,60}?(?:anlatıl(?:dı|mıştır)|okun(?:du|muştur)|açıklandı)(?![a-zA-ZÀ-ɏ])|tefhim (?:edildi|olundu|kılındı)(?![a-zA-ZÀ-ɏ])/gu;
const OY = /oy\s?-?\s?(?:birli|çoklu)/u;
const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
/** "12.11.2026", "12/11/2026", "12-11-2026", "12 Kasım 2026" (küçük harfli metinde). */
const TARIH = new RegExp(`(?<!\\d)(\\d{1,2})\\s?(?:[./-]\\s?(\\d{1,2})\\s?[./-]|(${AYLAR.join("|")}))\\s?(\\d{4})`, "gu");
const YOL = /yolu\s(?:açık|kapalı)|kesin ol(?:mak|arak)|dosya üzerinde|yokluğunda|yüzüne karşı|gereğince/u;
/** Türkçe büyük/küçük harf duyarsız kalıp: her küçük harf `[xX]` olur, kaçışlar olduğu gibi kalır. Uzun metni küçültmeden aramak için (1 MB'ı küçültmek ~5 ms). */
const harfDuyarsiz = (kalip: RegExp): string => kalip.source.replace(/\\\w|\p{Ll}/gu, (x) => (x.length > 1 ? x : `[${x}${trBuyuk(x)}]`));
/**
 * Karşı oy / ayrışık gerekçe bölümünün başlığı: satır başından en çok 72 karakter içeride (metin içi anma başlık sayılmaz). Her satırın yalnız başına bakılır; satır sonu olmayan metinde
 * ve aynı sözün binlerce kez geçtiği metinde de iş doğrusaldır.
 */
const SERH_BASLIGI = new RegExp(
  `\\n[^\\n]{0,71}?(${harfDuyarsiz(/k\s?a\s?r\s?ş\s?ı\s{0,3}o\s?y|muhalefet\s(?:şerh|gerekçe|neden|düşünce)|karşı\s(?:düşünce|görüş)|(?:değişik|farklı|ek|ayrışık)\sgerekçe|ayr(?:ı|i)(?:k|ş)(?:ık)?\soy/)})`,
  "u",
);
/**
 * Kararın ardına yazılan bölümün başlığı: karşı oy, ek gerekçe, tashih/tavzih şerhi. Söz satırın başındadır (önünde en çok "(X)" ya da "1-" gibi bir im): "…'in karşıoyu ve OYÇOKLUĞUYLA"
 * başlık değildir. Kapanışlar arasında seçimde yalnız bu kesin biçime güvenilir.
 */
const EK_BASLIGI = new RegExp(
  `\\n[^a-zA-ZÀ-ɏ\\n]{0,8}(?:[xX]{1,3}[^a-zA-ZÀ-ɏ\\n]{1,4})?(?:${harfDuyarsiz(/k\s?a\s?r\s?ş\s?ı\s{0,3}o\s?y|muhalefet\s(?:şerhi|gerekçesi)|(?:değişik|farklı|ek|ayrışık)\sgerekçe(?:si)?|ayrı(?:k|şık)\soy|(?:tashih|tavzih|düzeltme)\sşerhi|maddi\shatanın\sdüzeltilmesi/)})(?![a-zA-ZÀ-ɏ])`,
  "u",
);
type Serh = { i: number; soz: string };

/** Şerh başlığının satırının yeri (`bas`tan sonra); yoksa `null`. */
function serhBasi(metin: string, bas: number): Serh | null {
  const m = SERH_BASLIGI.exec(metin.slice(bas));
  return m === null ? null : { i: bas + m.index, soz: kucult(m[1]!) };
}
/** "Vekilinin yüzüne karşı oy birliğiyle" karşı oy değildir. */
const KARSI_OY = /(?:^|\n)[^a-zA-ZÀ-ɏ\n]{0,12}(?:[a-zA-ZÀ-ɏ]+\s){0,3}?(?:k\s?a\s?r\s?ş\s?ı\s{0,3}-?\s?o\s?y(?!\s?-?\s?(?:birli|çoklu))(?:u|lar|ları)?(?![a-zA-ZÀ-ɏ])|muhalefet\sşerh|karşı\s(?:düşünce|görüş)|azlık\soyu)/u;

/** `ilkSon`: yalnız kapanış künye tarihiyle seçildiyse, o tarihi taşıyan ilk kapanışın sonu (karşı oy çoğunluğun kapanışını aktarabilir: seçilen sonuncusudur). */
type Kapanis = { i: number; son: number; oyCoklugu: boolean; ilkSon?: number };
/** Kapanış adayı: `usulen` "karar verildi" demeyen biçimdir ("verilen karar açıkça okunup usulen anlatıldı"). */
type Aday = Kapanis & { tarih: string | null; usulen: boolean };

function tarihYaz(m: RegExpMatchArray | undefined): string | null {
  if (m === undefined) return null;
  const ay = m[2] ?? String(AYLAR.indexOf(m[3]!) + 1);
  return `${m[4]}-${ay.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}

/** Kapanışın önündeki tarih ona ancak böyle bağlanır: "12.11.2026 gününde / tarihinde / oybirliğiyle karar verildi". Bağlanmıyorsa hemen ardındaki tarih geçerlidir ("karar verildi. 12/11/2026"). */
const TARIH_BAGI = /^[\s,.)]*(?:gün|tarihi|tarin|oy)/u;

/** İki kapanış sözü arasında bir hüküm var mı? Yoksa ikincisi ayrı bir kapanış değil, ilkinin devamıdır ("karar verildi. Açıkça okunup usulen anlatıldı"). */
const HUKUM_IZI = /(?:m[ae]s[ıi]n[ae]|redd?ine|kabul(?:üne|ü\s?ile)|iptaline|tahsiline)(?![a-zA-ZÀ-ɏ])/u;
const HUKUM_BOLUMU = /\n[^a-zA-ZÀ-ɏ\n]{0,8}(?:hüküm|h ?ü ?k ?ü ?m|sonuç|s ?o ?n ?u ?ç|karar sonucu)\s?(?:[:;.\n-]|$)/u;

/**
 * Kararın kapanışı. Tek öğe: kapanış bellidir. Birden çok öğe (metindeki sırayla): belgede künye tarihinin ayıramadığı birden çok karar var. Boş: kapanış yok ya da metin sınırları aştığı
 * için seçilemiyor; o zaman özet yazılmaz.
 */
function kapanislariBul(metin: string, tarih: string | null): readonly Kapanis[] {
  const ham: { i: number; son: number; mis: boolean }[] = [];
  for (const m of metin.matchAll(KARAR_VERILDI)) {
    if (ham.length >= KAPANIS_AZAMI) return [];
    const ek = kucult(m[1]!);
    if (VERILDI_EKLERI.has(ek)) ham.push({ i: m.index, son: m.index + m[0].length, mis: false });
    else if (ek === "ilmiştir") ham.push({ i: m.index, son: m.index + m[0].length, mis: true });
  }
  const degerlendir = (x: { i: number; son: number }) => {
    const once = kucult(metin.slice(Math.max(0, x.i - 170), x.i)).replace(/\s+/g, " ");
    const sonra = kucult(metin.slice(x.son, x.son + 25)).replace(/\s+/g, " ");
    const onceki = [...once.matchAll(TARIH)].at(-1);
    const t = onceki !== undefined && TARIH_BAGI.test(once.slice(onceki.index + onceki[0].length)) ? onceki : ([...sonra.matchAll(TARIH)][0] ?? onceki);
    const oy = OY.test(once.slice(-130)) || OY.test(sonra);
    return { i: x.i, son: x.son, usulen: false, tarih: tarihYaz(t), kanit: oy || t !== undefined || YOL.test(once), guclu: oy || t !== undefined, oyCoklugu: /oy\s?-?\s?çoklu/u.test(once.slice(-130).split("karar verildi").at(-1)! + sonra) }; // önceki "karar verildi"nin oylaması onundur
  };
  const verildi = ham.filter((x) => !x.mis).map(degerlendir).filter((x) => x.kanit);
  const eslesenler = tarih === null ? [] : verildi.filter((x) => x.tarih === tarih);
  if (eslesenler.length > 0) return [{ ...eslesenler.at(-1)!, ilkSon: eslesenler[0]!.son }];

  const adaylar = ayriKapanislar(metin, [...verildi, ...usulenKapanislar(metin)].sort((a, b) => a.i - b.i));
  if (adaylar.length > 0) {
    const usulen = tarih === null ? undefined : adaylar.filter((x) => x.usulen && x.tarih === tarih).at(-1);
    if (usulen !== undefined) return [usulen];
    // Karşı oyun aktardığı ya da kararın ardına yazılan şerhin kendi "karar verildi"si bu kararın kapanışı değildir.
    const ek = EK_BASLIGI.exec(metin.slice(adaylar[0]!.son));
    const ekBasi = ek === null ? metin.length : adaylar[0]!.son + ek.index;
    const kalan = adaylar.filter((x) => x.i < ekBasi);
    // Son kapanıştan sonra yeni bir hüküm bölümü varsa o kapanış alıntıdır; kararın kendi kapanışı kesilmiş ya da tanınmıyor.
    const sonu = kalan.at(-1)!.son;
    const ardi = kucult(metin.slice(sonu, Math.min(ekBasi, sonu + PENCERE)));
    const bolum = HUKUM_BOLUMU.exec(ardi);
    if (bolum !== null && HUKUM_IZI.test(ardi.slice(bolum.index))) return [];
    // Künye tarihi hiçbir "karar verildi"yi göstermiyor: aktarılan karardan sonra kendi hüküm bölümü olan "açıkça okundu" kapanışı bu kararındır.
    const once = kalan.at(-2);
    const kendi = tarih !== null && kalan.at(-1)!.usulen && once !== undefined && HUKUM_BOLUMU.test(kucult(metin.slice(once.son, kalan.at(-1)!.i)));
    return kendi ? kalan.slice(-1) : kalan;
  }
  for (const x of ham.filter((y) => y.mis && y.i > metin.length * 0.6).reverse()) {
    const d = degerlendir(x);
    if (d.guclu) return [d];
  }
  const kesik = /oy\s?-?\s?(birliği|çokluğu)\s?(?:yle|ile)?\s?(?:karar)?[\s.]*$/u.exec(kucult(metin.slice(-60)));
  return kesik === null ? [] : [{ i: metin.length - Math.min(60, metin.length) + kesik.index, son: metin.length, oyCoklugu: kesik[1] === "çokluğu" }];
}

/** "Verilen karar açıkça okunup usulen anlatıldı. 12/11/2026" biçimindeki kapanışlar (son `PENCERE` karakterde). */
function usulenKapanislar(metin: string): Aday[] {
  const bas = Math.max(0, metin.length - PENCERE);
  const k = kucult(metin.slice(bas));
  return [...k.matchAll(USULEN)].slice(-KAPANIS_AZAMI).map((m) => {
    const son = m.index + m[0].length;
    const t = [...k.slice(son, son + 40).matchAll(TARIH)][0] ?? [...k.slice(Math.max(0, m.index - 170), m.index).matchAll(TARIH)].at(-1);
    return { i: bas + m.index, son: bas + son, usulen: true, tarih: tarihYaz(t), oyCoklugu: false };
  });
}

/** Aralarında hüküm bulunmayan ardışık kapanış sözleri tek kapanıştır: "karar verildi" biçimi, yoksa sonuncusu kalır. */
function ayriKapanislar(metin: string, sirali: readonly Aday[]): Aday[] {
  const c: Aday[] = [];
  let oncekiSon = -1;
  for (const x of sirali) {
    const onceki = c.at(-1);
    if (onceki === undefined || HUKUM_IZI.test(kucult(metin.slice(oncekiSon, x.i)))) c.push(x);
    else if (onceki.usulen) c[c.length - 1] = x;
    oncekiSon = x.son;
  }
  return c;
}

// --- karşı oy ve ek gerekçe ------------------------------------------------------------------------------------------
//
// Özüt ve alıntı denetimi için (`derinlik.ts`, `kunye-dogrula.ts`): metnin hangi yeri çoğunluğun sözü değil? Yanlış iki yönlüdür: etiketsiz karşı oy mahkemenin görüşü sanılır, karşı oy diye etiketlenen gerekçe de boşa gider.
//   1. Görüş, kararın kapanışından SONRA kendi başlığıyla başlar ("(X) KARŞI OY:", "FARKLI GEREKÇE") ve sonraki başlığa ya da mahkemenin yeniden konuştuğu yere dek sürer: tashih, tavzih, ek karar, birleşen dosyanın
//      kararı, tefhim satırı. Gerekçede geçen "karşı oy" sözü başlık değildir.
//   2. Kapanıştan sonraki başlıksız yazı ancak yazan birinci kişiyle konuşuyorsa ("katılmıyorum") ya da çoğunluğun görüşüne katılmadığını söylüyorsa görüştür. "Çoğunluk", "azlık", "yüzüne karşı oy birliğiyle" yetmez;
//      yeni bir GEREKÇE, HÜKÜM ya da SONUÇ bölümü mahkemenindir (kapanış sanılan söz bir ara karardır).
//   3. Mahkemenin gerekçesinde aktarılan görüş yalnız aktarıldığı yerdir: Ceza Genel Kurulunda "Çoğunluk görüşüne katılmayan … Üyesi; … düşüncesiyle karşı oy kullanmıştır", Hukuk Genel Kurulunda "… bu görüş Kurul
//      çoğunluğunca benimsenmemiştir", Anayasa Mahkemesinde "karşıoy gerekçesi şöyledir: “…”". Şirket ortağının karşı oyu görüş değildir.
//   4. İşaret var ama yeri okunamıyorsa `ad: null`: etiket yok, kuşku söylenir. Yanlış etiket eksik etiketten ağırdır.
//   5. Hiç yer bulunamadıysa iskeletin "Karşı oy var" sözü yine de nota geçer (`gorusleriOku`).
// ÖLÇÜLDÜ (27 Aralık 2026, 20.896 yerel karar): 511 kararda görüş bulundu. "Katılmıyorum" türünden 720 paragrafın 715'i bir görüşün içinde; öbür beşi aktarılan söz (biri başka mahkemenin karşı oyu), etiketsiz kalır ve
// özüte girerse kuşku söylenir. İskeletin "Karşı oy var" dediği, görüş bulunamayan 16 kararın hepsinde karşı oyun metni gerçekten belgede yok.
//
// Kalıplar `duzle`den geçmiş metindedir (küçük, ASCII harfli): `\b` Türkçe harfte de doğru çalışır. Paket dizgideki her Türkçe harfi altı bayta açar, bu yüzden de böyle yazılır.

/** Çoğunluğun sözü olmayan yer: `[bas, son)`. `ad`: görüşün adı; `null`: karşı oy var, sözün kimin olduğu ayrılamadı. Sıralı ve ayrıktır. */
export type AyriGorus = { bas: number; son: number; ad: string | null };

const KARSI_OY_ADI = "karşı oy";
/** Başlığı olmayan ya da ikisini birden sayan görüşün adı. */
const ADSIZ_GORUS = `${KARSI_OY_ADI} ya da ek gerekçe`;
/** Yanıtların notları: görüşün yeri belli; işaret var, yeri okunamadı (`ad: null`); karşı oy var, metni belgede yok; birinci kişili sözün yeri okunamadı. */
export const GORUSU_DEGIL = "mahkemenin görüşü değildir";
export const YERI_AYRILAMADI = `kararda ${KARSI_OY_ADI} var ama yeri ayrılamadı: sözün kimin olduğuna tam metinden bakın`;
export const METNI_YOK = `kararda ${KARSI_OY_ADI} var ama metni bu belgede bulunamadı; söz karşı oydan olabilir, tam metinden bakın`;
export const KENDI_SOZU_OLABILIR = `verilen metinde «katılmıyorum» gibi birinci kişili söz var, ${KARSI_OY_ADI} olabilir: sözün kimin olduğuna tam metinden bakın`;
/** Özütün "[karşı oy] …" etiketi alıntıyla birlikte, büyük harfle de kopyalanmış olabilir (bütün adlar bu dört sözden biriyle biter): kararın sözü değildir. */
export const GORUS_ETIKETLERI = new RegExp(`\\[[^\\]]{0,40}(?:${harfDuyarsiz(/oy|şerhi|gerekçe|görüş/)})\\]`, "gu");
/** Bakılan en çok başlık ve aktarılan görüş (ölçülen kararlarda en çok 15 yer). */
const GORUS_AZAMI = 100;

/** Küçük ve ASCII harfli metin, AYNI uzunlukta: ofsetler özgün metinde de geçerlidir. */
const duzle = (s: string): string => kucult(s).replace(/[çğıöşüâîû_]/g, (h) => (h === "ı" ? "i" : h === "_" ? " " : h.normalize("NFD")[0]!));
/** Küçük harfle başlayan söz sayısı: başlıkta ve imza satırında yoktur ("ve", "ile" sayılmaz). */
const kucukSozler = (satir: string): number => satir.match(/(?<![a-zA-ZÀ-ɏ'’.])(?!(?:ve|ile)\s)[a-zçğıöşü]{2,}/g)?.length ?? 0;

const TAKI = "(?:[iu]|si|l[ae]ri?)?\\b";
const TURU = `(?:serhi|gerekce|neden|dusunce|gorus|yazi|metni)${TAKI}`;
const KARSI = `(?:k ?a ?r ?s ?i ?-? ?o ?y|karsi (?:dusunce|gorus)|(?:azlik|azinlik|ayrisik|ayrik|aykiri) (?:oy|gorus|dusunce)|muhalefet ${TURU}|(?<![a-z] )muhalefet)`;
const EK = "(?:ek|farkli|degisik|ayrisik|ayri) (?:gerekce|gorus)";
const GORUS_ADI = `(?:${KARSI}|${EK})${TAKI}(?: ${TURU})?`;
/** Satır görüşün adıyla başlıyor: önünde en çok bir im ve üç niteleme sözü ("gerekçede", "usul yönünden"). */
const ADLA_BASLAR = new RegExp(`^\\W{0,8}(?:(?:x{1,3}|\\d\\d?)\\b\\W{0,6})?((?:[a-z]+ ){0,3}?)${GORUS_ADI}(.*)$`);
/** Satır görüşün adıyla bitiyor: "Üye A.B.'nin Karşı Oy Gerekçesi". */
const ADLA_BITER = new RegExp(`\\b${GORUS_ADI}\\W*(?:x{1,3}\\W*)?$`);

/** Mahkemenin kapanıştan sonraki kendi yazısı: önceki görüş orada biter. */
const MAHKEME_YAZISI = /^\W{0,8}(?:(?:tashih|tavzih|duzeltme|ek)(?: ve (?:tashih|tavzih|duzeltme))?(?: (?:talebi|istemi)(?:nin)?)?(?: (?:hakkinda|uzerine))?(?: ek)? (?:serhi|karari?)|maddi hata(?:nin)? duzelt(?:me|ilmesi)(?: karari)?)\b/;

/**
 * Satır ayrı bir görüşün başlığıysa adı, mahkemenin kendi yazısıysa "", değilse `null`. `kapandi`: kararın kapanışı geçildi; orada başlık metinle bitişik ya da üyenin adıyla da yazılmış olabilir, gövdede ise ancak
 * satırın tamamıysa başlıktır.
 */
function gorusBasligi(ham: string, kapandi: boolean): string | null {
  const satir = ham.slice(0, 400).trim().replace(/\s+/g, " ");
  const k = duzle(satir);
  const mahkeme = MAHKEME_YAZISI.exec(k);
  if (mahkeme !== null && (k.length <= 60 || !KUCUK_HARF.test(satir.slice(0, mahkeme[0].length)))) return "";
  // İmzanın altındaki "(Karşı Oy)" ve hüküm satırı ("karşıoyları ve OYÇOKLUĞUYLA,") başlık değildir.
  if (/^\([^()]*\)$/.test(k) || (k.length <= 160 && /oy ?-? ?(?:birli|coklu)/.test(k))) return null;
  let soz = "";
  const m = ADLA_BASLAR.exec(k);
  if (m !== null) {
    const kalan = m[2]!;
    const adin = k.length - kalan.length;
    const buyuk = !KUCUK_HARF.test(satir.slice(0, adin));
    const isaret = /^\W*(?:x{1,3}\W*)?([:–—-]|$)/.exec(kalan)?.[1]; // "": satır adla bitiyor; ":": "KARŞI OY: Dava, …"
    const yalniz = isaret === "";
    // Kapanıştan sonra metinle bitişik de olur: "KARŞI OY Dava, …", "Karşıoy yazısı 2026/11".
    if (buyuk || m[1] === "" ? yalniz || (kapandi ? buyuk || k.length <= 60 || isaret !== undefined : isaret !== undefined && kalan.length > 40) : kapandi && yalniz && kucukSozler(satir) <= 2) soz = k.length <= 120 ? k : k.slice(0, adin);
  }
  if (soz === "" && (kapandi ? kucukSozler(satir) === 0 : !KUCUK_HARF.test(satir)) && ADLA_BITER.test(k)) soz = k;
  const ek = new RegExp(`\\b${EK}`).exec(soz);
  const karsi = new RegExp(`\\b${KARSI}`).exec(soz)?.[0];
  if (karsi === undefined) return ek && kucult(satir.slice(ek.index, ek.index + ek[0].length));
  if (karsi === "muhalefet" && !kapandi) return null; // suçun adı
  return ek !== null ? ADSIZ_GORUS : karsi.startsWith("m") ? "muhalefet şerhi" : KARSI_OY_ADI;
}

/** Başlık olabilecek satırlar: iki satıra bölünmüş başlığın ilk yarısı ("KARŞI⏎OY YAZISI", 1. küme) ya da görüşün (mahkemenin ek yazısının) adından bir söz taşıyan. */
const BASLIK_IZI = /^(?:[^\n]{0,50}?\b(karsi|azlik|azinlik|ayrisik|farkli|degisik|ek|muhalefet)[^\n\S]*$|[^\n]{0,200}?(?:o ?y|serh|gerekc|gorus|dusunc|muha|duzel|tashih|tavzih|ek karar))/gm;
// Etiket ("[karşı oy]") iki ayrı kanıt ister; tek kanıtın sonucu `ad: null`dır. Kanıtlar: görüşün başlığı, kararın kapanışından sonraki yer, imza, yazanın "katılmıyorum" demesi, üyenin anılması, oy fiili, adıyla aktarılan
// sözün tırnağı. Yerel 20.896 kararda etiketlenen 772 yerin hepsi iki kanıtı taşıyor (27 Aralık 2026).

/** Yazan karara katılmadığını birinci kişiyle söylüyor: "katılmıyorum", "aykırı oyum", "muhalifim". */
const KATILMIYORUM = /katila?miyoru[mz]|katila?madi[mk]\b|katilmamaktayi[mz]|istirak e(?:tm|dem)iyoru[mz]|istirak etmemekteyi[mz]|(?:aykiri|karsi|ayrisik) (?:oy|gorus|dusunce)[iu]m|karsiyi[mz]\b|muhalif(?:im|iz)\b|muhalefet ediyoru[mz]/;
export const kendiSozuMu = (s: string): boolean => KATILMIYORUM.test(duzle(s));
/** Yazan birinci kişiyle konuşuyor. Mahkeme böyle yazmaz; gövdede tanığın ya da tarafın aktarılan sözü de olabilir ("düşünüyorum"), bu yüzden ancak kapanıştan sonra ve başlık altında görüşün izidir. */
const KENDI_SOZU = new RegExp(`${KATILMIYORUM.source}|dusunuyoru[mz]|\\b(?:gorus|dusunce|kanaat|kani|inanc|oy)[a-z]{0,6}[dt][ae]y[iu][mz]\\b`);
/** "Çoğunluğun bozma kararına katılmak mümkün olmamıştır". "Katılmayan üyenin adı" bir görüş bildirmez. */
const COGUNLUGA_KARSI =
  /cogunlu(?:k|gun)[a-z]*[^.]{0,100}?(?:gorus|karar|dusunce|kanaat|sonuc|gerekce)[a-z]*[^.]{0,60}?(?:(?:katil(?:ma|abilme)k|istirak etmek)[^.]{0,20}?(?:mumkun|olanak|imkan)|katil(?:in|a)?mamistir|katilmaktayi[mz]|istirak (?:edil(?:e)?memis|etmemis|edememis|et(?:me)?mekteyi[mz]))/;
/** Aktarılan sözün yeri boşlukla dolar (uzunluk değişmez): tırnak içindeki "katılmıyorum" yazanın değil, tanığın ya da tarafındır. */
const tirnaksiz = (k: string): string => k.replace(/«[^»\n]{0,600}»|“[^”\n]{0,600}”|"[^"\n]{0,600}"/g, (t) => " ".repeat(t.length));
const YAZANIN_KARSI_SOZU = new RegExp(`(?:${KATILMIYORUM.source})(?!\\W{0,3}(?:de(?:mis|di|yen|mek|nil)|diye|seklinde|biciminde|beyan))`, "g");
/** Yazan çoğunluktan ayrıldığını kendi ağzından söylüyor. */
const karsiCikiyorMu = (k: string): boolean => {
  const yazi = tirnaksiz(k);
  return yazi.search(YAZANIN_KARSI_SOZU) >= 0 || COGUNLUGA_KARSI.test(yazi);
};
/** İmza satırı: "Üye A.B.", "Başkan". Üyenin adı alt satırda da olur. Üç ve daha çok imza heyetindir, görüş yazanın kanıtı değildir. */
const IMZA_SATIRI = /^[^\p{L}]{0,4}(?:Üye|ÜYE|Başkan|BAŞKAN|Başkanvekili)(?!\p{L}).{0,60}$/u;
const imzaliMi = (s: string): boolean => {
  const n = s.trimEnd().split("\n").slice(-12).filter((x) => IMZA_SATIRI.test(x.trim())).length;
  return n > 0 && n < 3;
};
const OY_ORANI = /oy ?-? ?(?:birli|coklu)/;

/** Kararı kapatan söz. */
const KAPANIS_SOZU = /karar veril(?:di|mistir)\b|(?:usul[eu]n|acikca|alenen|yontemince)[^.\n]{0,60}?(?:anlatil(?:di|mistir)|okun(?:du|mustur)|aciklandi)\b|tefhim (?:edildi|olundu|kilindi)\b/g;
const BIRLESEN_DOSYA = /^\W{0,8}(?:birlesen|asil) (?:dava|dosya)[a-z]*(?: [a-z]+)?\W*$/m;
/** Mahkemenin kendi bölümü. */
const KARAR_BOLUMU = /^\W{0,8}(?:(?:gerekce|hukum|sonuc|karar)(?:lar)?(?: ve (?:gerekce|hukum|sonuc|karar))?\s?(?:[:;.-]|$)|(?:h u k u m|s o n u c|g e r e k c e|k a r a r)\b)/m;
/** Mahkeme kaleminin karara düştüğü not: düzeltme, kesinleşme. */
const KALEM_NOTU = /^\W*not\s?:|\bsehven\b|maddi hata[^.\n]{0,80}duzelt|\bkesinlesmistir/m;
/** Kararın altına düşülen kanun yolu bilgisi; satır bununla biter: "Kararın tebliğinden itibaren on beş gün içinde temyiz yolu açıktır." */
const KANUN_YOLU_NOTU = /\b(?:temyiz|istinaf|itiraz|karar duzeltme|kanun|yargi) yolu(?: aciktir| kapalidir|na (?:basvurula|gidile)bilir)[\W\d]*$/;

/** Mahkeme üyesinin nitelikli anılışı ("Ceza Genel Kurulu Üyesi", "Daire üyeleri") ve yalın anılışı ("Kurul Üyesi"); ikisi de yalın hâlde. */
const NITELIKLI_UYE = "(?:(?:ceza|hukuk) genel kurul[a-z]*|dava daireleri(?: genel)? kurul[a-z]*) (?:uye|baskan)[a-z]*|\\b(?:ozel )?daire[a-z]* uye[a-z]*";
const KURUL_UYESI = `(?:${NITELIKLI_UYE}|(?:genel )?kurul[a-z]* (?:uye|baskan)[a-z]*)`;
/** Yalın "Kurul Üyesi"nin önündeki söz. Yoksa kurul başkasınındır: "Teftiş Kurulu Başkanı", "Fakülte Kurulu Üyesi". */
const SAYI_SOZU = /(?:\b(?:bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|kisim|bazi|diger|katilmayan|etmeyen)|\d)\s+$/;
/** "Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi". */
const KATILMAYAN = new RegExp(`cogunlu(?:k|gun)[^.;]{0,60}?(?:katilma(?:yan|mis)|istirak etme(?:yen|mis))\\b[^.]{0,120}?${KURUL_UYESI}`, "g");
/** Çoğunluktan söz etmeyen cümle: "Bir kısım Kurul Üyesi, … gerekçesiyle karşı oy kullanmışlardır". */
const UYENIN_CUMLESI = new RegExp(`^[^\\n;,]{0,80}?${KURUL_UYESI}[^;,\\n]{0,60}[;,]`, "gm");
const OY_KULLANDI = "oy (?:kullan(?:il)?|ver(?:il)?)m[iu]s[a-z]*";
/** Azınlığın görüşünü bağlayan söz: "düşüncesiyle karşı oy kullanmıştır", "görüşündedirler", "belirtmişlerdir". */
const BAGLAYAN = `(?:(?:gorus|dusunce|kanaat|kani)[a-z]{0,3}[iu]n?dedir(?:ler)?|kanisindadir(?:lar)?|(?:belirt|savun|ileri sur|one sur|acikla|bildir|ifade et)m[iu]s(?:t[iu]r|l[ae]rdir)|${OY_KULLANDI})`;
/** Azınlığın görüşü en çok bu kadar uzundur (ölçülen en uzunu 25.471); daha uzaktaki "oy kullanmıştır" başka görüşündür. */
const AKTARMA_AZAMI = 40_000;
/** "Karşıoy gerekçesinin ilgili kısmı şöyledir: “…”": aktarılan başka bir kararın karşı oyu. */
const SERH_ALINTISI = /(?:(?:karsi|ayrisik|azlik|azinlik|aykiri)\s?oy|muhalefet serhi)[^.:“"«]{0,160}(?:soyledir|soylece ozetlenebilir|sekildedir|gibidir|yer verilmistir)\s*:\s*(["“«]?)/g;
/** Ortağın genel kurul tutanağına yazdırdığı şerh mahkeme üyesinin değildir. */
const TARAFIN_SERHI = /tutana|ortak|pay sahib|yonetim kurul|davaci|davali|sirket/;
/** Danıştayın usul oylaması: "Üye …'in, … gerektiği yönündeki oyuna karşılık, … oyçokluğu ile karar verilerek işin esasına geçildi". */
const USUL_OYU = /(?:yolunda|yonunde)ki[^.\n]{0,60}?oy(?:una|larina) karsi(?:lik)?\b/g;
/** Üyenin adıyla başlayan cümle: "Üye A.B.'nin", "Başkan A.B. ile Üye C.D.'nin". */
const ADIYLA_UYE = /(?<!\p{L})(?:Üye|Üyeler|Başkan)\s[^;"“\n]{1,120}?['’]\s?n?[ıiuü]n(?=[\s,;])/gu;
/** "Hukuk Genel Kurulunda yapılan görüşmeler sırasında … görüşü ileri sürülmüş ise de, bu görüş Kurul çoğunluğunca benimsenmemiştir". */
const BENIMSENMEDI = /cogunlu(?:k|gu)[^.\n]{0,60}?(?:benimsenme|kabul edilme|yerinde gorulme|itibar edilme|kabul gorme|istirak edilme)(?:mis|di)/g;
/** Azınlık görüşünü anan ama kimin nereye kadar konuştuğunu göstermeyen cümleler. */
const AZINLIK_CUMLESI = /cogunlu(?:k|gun)[a-z]* (?:gorus|karar)[a-z]* katilmamis(?:tir|lardir)|\buye[a-z]* (?:[a-z]+ )?karsi ?oy (?:gerekce|yazi|gorus)[a-z]*n?de\b|karsi ?oyda bulunmus(?:tur|lardir)|(?:karsi|aksi yonde) ?oy (?:kullan|ver)mis(?:tir|lerdir|lardir)|muhalif kalmis(?:tir|lardir)/g;
/**
 * Kurul görüşmesindeki azınlığı anlatan cümle: "Hukuk Genel Kurulundaki görüşmeler sırasında bir kısım üyeler, …". Başka mahkemenin kararını satır satır aktaran metinde yukarıdaki kalıplar satırı aşamaz. Kurulun adı
 * aranır: kooperatifin genel kurulundaki üyeler mahkemenin değildir.
 */
const GORUSMEDE_AZINLIK = /\b(?:(?:hukuk|ceza)\s+genel|(?:idari|idare|vergi)\s+dava\s+daireleri)\s+kurul[a-z]*\s+(?:yapilan\s+)?gorusme[a-z]*(?:\s+(?:sirasinda|esnasinda))?[\s,;]+(?:bir\s+kisim|bazi|kimi)\s+(?:kurul\s+)?uyeler\b/g;

/** Mahkemenin kendi metninde (`k`: `duzle`den geçmiş hâli) aktardığı görüşler. `coklu`: karar oyçokluğuyla. */
function aktarilanGorusler(metin: string, k: string, coklu: boolean): AyriGorus[] {
  const c: AyriGorus[] = [];
  const ekle = (bas: number, son: number, ad: string | null): void => {
    if (son > bas && !c.some((y) => bas < y.son && y.bas < son)) c.push({ bas, son, ad });
  };
  const bul = (kalip: RegExp): RegExpExecArray[] => [...k.matchAll(kalip)].slice(0, GORUS_AZAMI);
  /** `i`den sonraki ilk cümle sonu; kısaltmanın, baş harfin ve sayının noktası cümle bitirmez. */
  const cumleninSonu = (i: number): number => i + (/(?<![\s.][a-z]|\d)[.:](?=\s|$)/.exec(k.slice(i, i + 4000))?.index ?? -1) + 1;
  /** `i`nin içinde olduğu cümlenin başı; en çok `en` karakter geriye. */
  const cumleninBasi = (i: number, en: number): number => {
    const bas = Math.max(0, i - en);
    const m = [...metin.slice(bas, i + 2).matchAll(/[a-zçğıöşü]{3}\.["”’')]*\s+(?=["“(]?[A-ZÇĞİÖŞÜ])/g)].at(-1);
    return m === undefined ? Math.max(bas, k.lastIndexOf("\n", i) + 1) : bas + m.index + m[0].length;
  };
  /** Sözün ve hemen ardındaki noktanın sonu. */
  const sozunSonu = (i: number): number => i + (/^[.:]/.test(k.slice(i, i + 1)) ? 1 : 0);
  const satirSonu = (i: number): number => (k.indexOf("\n", i) < 0 ? k.length : k.indexOf("\n", i));
  /** Tırnaksız ve numarasız aktarma ("özeti aşağıdaki gibidir:") sonraki harfli ya da Romen rakamlı bölüme dek sürer; bölüm yoksa ilk dolu satırıdır. */
  const aktarmaninSonu = (i: number): number => {
    const ilkSatir = satirSonu(i + Math.max(k.slice(i).search(/\S/), 0));
    const bolum = k.slice(ilkSatir, i + AKTARMA_AZAMI).search(/\n\s*(?:[ivx]{1,4}|[a-z])\s?[-.)–]\s/);
    return bolum < 0 ? ilkSatir : ilkSatir + bolum;
  };

  // Mahkemenin üyesi büyük harfle yazılır; "çoğunluk görüşüne katılmayan bilirkişi heyeti üyesi", "genel kurul üyeleri" olayın kişileridir.
  const kurulKarari = /(?:hukuk|ceza) genel kurulu|dava daireleri kurulu/.test(k.slice(0, 300));
  const mahkemeUyesi = (m: RegExpExecArray): boolean => {
    const uye = [...m[0].matchAll(new RegExp(KURUL_UYESI, "g"))].at(-1)!;
    const i = m.index + uye.index;
    const buyuk = metin.slice(i, i + uye[0].length).split(/\s+/).map((s) => /^\p{Lu}/u.test(s));
    return new RegExp(`^(?:${NITELIKLI_UYE})$`).test(uye[0]) ? buyuk[0]! : kurulKarari && buyuk.every(Boolean) && SAYI_SOZU.test(k.slice(Math.max(0, i - 20), i));
  };
  /**
   * `i`: açan tırnağın ardı. Kapananın ardını döner, `sinir`e dek kapanmıyorsa `null`. İç içe tırnaklar sayılır: açan tırnak boşluktan sonra gelir ve söze bitişiktir, kapanan sözün ardındadır. `fazla`: `sinir`den önce
   * açılmadan kapanan son tırnağın ardı; varsa bulunan kapanış alıntının içindeki bir tırnak olabilir.
   */
  const tirnaginSonu = (i: number, sinir: number): { son: number; fazla: number | null } | null => {
    let derinlik = 1;
    let son: number | null = null;
    let fazla: number | null = null;
    for (const t of k.slice(i, sinir).matchAll(/["“”«»]/g)) {
      const yer = i + t.index;
      const boslukta = /[\s(]/.test(k[yer - 1]!);
      const bitisik = /[^\s.,;:)]/.test(k[yer + 1] ?? " ");
      if (t[0] === "«" || (boslukta && (t[0] === "“" || (t[0] === '"' && bitisik)))) derinlik++;
      else if (--derinlik === 0) son ??= yer + 1;
      else if (derinlik < 0) [fazla, derinlik] = [yer + 1, 0];
    }
    return son === null ? null : { son, fazla };
  };
  /**
   * Üyenin anıldığı yerden (`[i, son)`) görüşü oy fiilinde biter: "… düşüncesiyle karşı oy kullanmıştır". Tırnaklıysa fiil kapanan tırnağın ardındadır, tırnaksızsa aynı cümlededir. Fiil yoksa ya da üye yalın hâlde değilse
   * ("üyesinin düşüncesine karşı") cümle kuşkuludur. `oylu`: cümle çoğunluğu anmıyor; ancak "karşı
   * oy kullanmıştır" oy fiilidir, o da yoksa cümle bir görüş aktarmıyor. Orada yalın "Kurul Üyesi" idari bir kurulun üyesi de olabilir: yalnız not.
   */
  const uyeninGorusu = (i: number, son: number, oylu: boolean): void => {
    /** Çoğunluk konuşuyor mu? "Çoğunluk görüşüne katılmayan üç üye de" yine azınlıktır. */
    const cogunlukAniliyor = (s: string): boolean => /cogunlu|\b(?:diger|kalan|oteki) (?:[a-z]+ ){0,3}uye/.test(s.replace(/cogunlu(?:k|gun)[^.;]{0,60}?(?:katilma|istirak etme)(?:yan|yen|mis)/g, ""));
    const yalinAnilis = !new RegExp(NITELIKLI_UYE).test(k.slice(i, son));
    const baglayan = oylu ? `(?:karsi|aksi yonde) ?${OY_KULLANDI}` : BAGLAYAN;
    const yalin = !/(?:uye|baskan)(?:si|leri|ler|i)?n[a-z]+|['’]\s?n?[iu]n\b/.test(k.slice(i, son));
    const ileri = k.slice(son, son + AKTARMA_AZAMI);
    const cumle = cumleninSonu(son);
    const acan = /^[^;:,\n]{0,60}[;:,]?\s*["“]/.exec(ileri);
    const tirnakli = acan !== null;
    const oy = tirnakli
      ? new RegExp(`["”]\\W{0,4}(?:[a-z]+ ){0,6}?(?:dusunce|gorus|gerekce|kanaat|kani|yonunde|sekl|bicim)[^."“”]{0,160}?${baglayan}`).exec(ileri)
      : new RegExp(baglayan).exec(k.slice(son, Math.max(son, cumle)));
    if (oy !== null) {
      // Fiil üyenin değil çoğunluğun olabilir: tırnaklıda fiil o tırnağın hemen ardında olmalı, tırnak dışında çoğunluk yeniden anılmamalıdır.
      const kendi = acan === null ? !cogunlukAniliyor(k.slice(son, son + oy.index)) : !cogunlukAniliyor(acan[0] + oy[0]) && tirnaginSonu(son + acan[0].length, son + AKTARMA_AZAMI)?.son === son + oy.index + 1;
      return ekle(i, sozunSonu(son + oy.index + oy[0].length), yalin && kendi && !(oylu && yalinAnilis) ? KARSI_OY_ADI : null);
    }
    if (oylu) return;
    if (tirnakli) return ekle(i, satirSonu(son), null);
    ekle(i, cumle, null);
    // İleride bir "düşüncesiyle karşı oy kullanmıştır" varsa arası da kuşkuludur.
    const uzak = new RegExp(`(?:dusunce|gorus|gerekce|kanaat|yonunde)[^.]{0,120}?${OY_KULLANDI}`).exec(k.slice(cumle, son + AKTARMA_AZAMI));
    if (uzak === null) return;
    const sonraki = k.slice(cumle, cumle + uzak.index + uzak[0].length).search(KATILMAYAN);
    ekle(cumle, sonraki < 0 ? cumleninSonu(cumle + uzak.index + uzak[0].length) : cumle + sonraki, null);
  };
  for (const m of bul(KATILMAYAN)) if (mahkemeUyesi(m)) uyeninGorusu(m.index, m.index + m[0].length, false);
  for (const m of bul(UYENIN_CUMLESI)) if (mahkemeUyesi(m)) uyeninGorusu(m.index, m.index + m[0].length, true);

  for (const m of bul(SERH_ALINTISI)) {
    const son = m.index + m[0].length;
    if (TARAFIN_SERHI.test(k.slice(Math.max(k.lastIndexOf("\n", m.index), m.index - 120, 0), son))) continue;
    // Anayasa Mahkemesi paragraflarını numaralar: aktarma sonraki numarayı aşmaz.
    const no = /^\s*(\d+)\./.exec(k.slice(k.lastIndexOf("\n", m.index) + 1, m.index))?.[1];
    const sonraki = no === undefined ? -1 : k.slice(son, son + AKTARMA_AZAMI).search(new RegExp(`\\n\\s*${Number(no) + 1}\\.\\s`));
    const sinir = sonraki < 0 ? son + AKTARMA_AZAMI : son + sonraki;
    const kapanan = m[1] === "" ? null : tirnaginSonu(son, sinir);
    if (kapanan === null) ekle(son - m[1]!.length, sonraki < 0 ? (m[1] === "" ? aktarmaninSonu(son) : satirSonu(son)) : sinir, null);
    else {
      // "Karşı oydaki hususlara çoğunluğun yanıtı şöyledir" karşı oy değildir; alıntı çoğunluğu anıyorsa ona karşı çıkmalıdır.
      const alinti = k.slice(son, kapanan.son);
      const cogunlugun = !/^(?:karsi|ayrisik|azlik|azinlik|aykiri|muhalefet)\s?(?:oy|serhi)[a-z]*(?:\s+(?:(?:gerekce|yazi|gorus|dusunce|serh|metn|metin|ozet|bolum|kism|kisim)[a-z]*|ilgili|ise|de|da|su|asagidaki|aynen))*\W*(?:soyledir|soylece ozetlenebilir|sekildedir|gibidir|yer verilmistir)/.test(m[0]) || /cogunlu/.test(m[0]) || (/cogunlu/.test(alinti) && !KATILMIYORUM.test(alinti) && !COGUNLUGA_KARSI.test(alinti));
      ekle(son - 1, kapanan.son, cogunlugun ? null : KARSI_OY_ADI);
      if (sonraki >= 0 && kapanan.fazla !== null) ekle(kapanan.son, kapanan.fazla, null);
    }
  }
  for (const m of bul(USUL_OYU)) {
    const son = m.index + m[0].length;
    const oran = /^[^\n]{0,600}?oy ?-? ?coklug[a-z]*(?: ile)?( karar verilerek)?/.exec(k.slice(son, son + 700));
    if (oran === null) continue;
    const satirBasi = Math.max(k.lastIndexOf("\n", m.index) + 1, m.index - 6000);
    const uye = [...metin.slice(satirBasi, m.index).matchAll(ADIYLA_UYE)].at(-1);
    const bas = uye === undefined ? cumleninBasi(m.index, 2000) : satirBasi + uye.index;
    // Oylayan üye satırın ya da yan cümlenin başında anılır; "Disiplin Kurulunda Üye A.B.'nin", "Duruşma Başkan A.B.'nin yönetiminde" başka sözlerdir.
    const basta = /(?:^|[\n,:;.])\s*$/.test(metin.slice(Math.max(0, bas - 3), bas));
    ekle(bas, son, uye !== undefined && basta && oran[1] !== undefined ? KARSI_OY_ADI : null);
  }
  for (const m of bul(BENIMSENMEDI)) {
    // Cümle paragrafı aşmaz: önceki paragraf mahkemenindir.
    const bas = cumleninBasi(m.index, Math.min(4000, m.index - k.lastIndexOf("\n", m.index) - 1));
    const cumle = k.slice(bas, m.index);
    // Görüşme, "bu görüş" ve benimsenmemesi tek cümlede değilse ya da çoğunluk o cümlede ayrıca anılıyorsa cümlenin bir bölümü çoğunluğundur.
    const gorusme = /(?:hukuk|ceza|daireleri)(?: genel)? kurul\S{0,12}(?: \S{1,12})? gorusme/.test(cumle);
    const buGorus = /\bbu (?:gorus|dusunce)/.test(cumle + m[0]);
    const adli = gorusme && buGorus && !/cogunlu/.test(cumle) && !/(?:itibar|istirak) edil|kabul gor/.test(m[0]);
    if (adli || gorusme || buGorus || /uyelerce/.test(cumle)) ekle(bas, cumleninSonu(m.index + m[0].length), adli ? "çoğunluğun benimsemediği görüş" : null);
  }
  for (const m of bul(AZINLIK_CUMLESI)) {
    const bas = cumleninBasi(m.index, 2000);
    const uyeli = /(?<!\p{L})(?:Genel Kurulu?\s+|Daireleri Kurulu\s+|(?<!Kurulu\s+))(?:Üye|Başkan)/u.test(metin.slice(bas, m.index + m[0].length));
    if (/^(?:cogunlu|uye|karsi ?oyda)/.test(m[0]) || (uyeli && (coklu || kurulKarari))) ekle(bas, cumleninSonu(m.index + m[0].length), null);
  }
  for (const m of bul(GORUSMEDE_AZINLIK)) ekle(m.index, cumleninSonu(m.index + m[0].length), null);
  return c;
}

const IMZA_NOTU = /elektronik imza|e-imza|5070 s/;
/** Satır düz yazı mı (küçük harfli en az dört söz)? İmza, unvan ve elektronik imza satırları değildir. */
const duzYaziMi = (satir: string): boolean => kucukSozler(satir) >= 4 && !IMZA_NOTU.test(duzle(satir));

/**
 * Görüş `[bas, son)` içinde nerede bitiyor? Yazanın son sözünden ("katılmıyorum") ya da imzadan sonra kalemin notu ("maddi hata düzeltilmiştir", "temyiz yolu açıktır") geliyorsa ondan sonrası kuşkuludur; ardında düz
 * yazı süren kanun yolu cümlesi görüşün kendi savıdır. Bölümün sonunda (ardında ne düz yazı ne
 * birinci kişili söz var) bir kapanış sözü varsa orada mahkeme yeniden konuşmuştur: birleşen dosyanın başlığı ya da tefhim satırı görüşü bitirir; ikisi de yoksa nerede bittiği okunamaz. Çoğunluğun kapanışını aktarıp ona
 * karşı çıkan karşı oy böyle bitmez.
 */
function mahkemeyeDonus(metin: string, k: string, { bas, son, ad }: AyriGorus): AyriGorus[] {
  const belirsiz = [{ bas, son, ad: null }];
  // Yazanın son sözünün satırı; hiç yoksa yalnız "Not:" diye başlayan satır kalemindir.
  const satirlar = [...metin.slice(bas, son).matchAll(/[^\n]+/g)];
  const yazaninSozu = satirlar.findLastIndex((s) => karsiCikiyorMu(duzle(s[0])) || KENDI_SOZU.test(duzle(s[0])));
  const sozSatiri = Math.max(yazaninSozu, satirlar.findLastIndex((s) => IMZA_SATIRI.test(s[0])));
  // Kanun yolu notunun ardında yalnız imzalar olur (heyetinki de).
  let yol = satirlar.length;
  for (let j = satirlar.length - 1; j > yazaninSozu; j--) {
    if (KANUN_YOLU_NOTU.test(duzle(satirlar[j]![0]))) yol = j;
    else if (duzYaziMi(satirlar[j]![0])) break;
  }
  const yolNotu = yazaninSozu >= 0 || satirlar.slice(0, yol).some((s) => IMZA_SATIRI.test(s[0])) ? satirlar[yol] : undefined;
  const not = satirlar.slice(Math.max(sozSatiri, 0) + 1).find((s) => KALEM_NOTU.test(duzle(s[0])) && (sozSatiri >= 0 || /^\W*not\s?:/i.test(s[0]))) ?? yolNotu;
  const sonSatir = sozSatiri < 0 ? -1 : bas + satirlar[sozSatiri]!.index + satirlar[sozSatiri]![0].length;
  if (not !== undefined) {
    const notBasi = bas + not.index;
    return [...mahkemeyeDonus(metin, k, { bas, son: notBasi, ad }), { bas: notBasi, son, ad: null }];
  }
  const kapanis = [...k.slice(bas, son).matchAll(KAPANIS_SOZU)].at(-1);
  if (kapanis === undefined) {
    // Yazanın son sözünden sonra gelen hüküm fıkrası mahkemenin olabilir.
    const bolum = sonSatir < 0 ? -1 : k.slice(sonSatir, son).search(KARAR_BOLUMU);
    return bolum < 0 ? [{ bas, son, ad }] : [{ bas, son: sonSatir + bolum, ad }, { bas: sonSatir + bolum, son, ad: null }];
  }
  const i = bas + kapanis.index;
  const ardi = i + kapanis[0].length;
  const satirSonu = metin.indexOf("\n", ardi) < 0 ? son : Math.min(metin.indexOf("\n", ardi), son);
  // Kararın kendi kapanışı oy oranını ya da tarihi söyler; anlatılan karar ("mahkemece reddine karar verilmiştir. Bu sonuç …") çoğunlukla ikisini de söylemez.
  const kendi = !kapanis[0].startsWith("karar") || OY_ORANI.test(k.slice(Math.max(bas, i - 160), i)) || /\d{1,2}[./]\d{1,2}[./]\d{4}/.test(k.slice(Math.max(bas, i - 160), i));
  if (KENDI_SOZU.test(k.slice(i, son)) || metin.slice(satirSonu, son).split("\n").some(duzYaziMi) || (!kendi && kucukSozler(metin.slice(ardi, satirSonu)) >= 4)) return [{ bas, son, ad }];
  const birlesen = k.slice(bas, i).search(BIRLESEN_DOSYA);
  if (birlesen > 0) return kendi ? [{ bas, son: bas + birlesen, ad }] : belirsiz;
  const satirBasi = metin.lastIndexOf("\n", i) + 1;
  if (kapanis[0].startsWith("karar") || satirBasi <= bas) return belirsiz;
  // Tefhim satırından önce, son "katılmıyorum"dan sonra mahkemenin bölümü varsa görüş ondan önce bitmiştir.
  const bolum = k.slice(Math.max(sonSatir, bas), satirBasi).search(KARAR_BOLUMU);
  return bolum >= 0 && sonSatir >= 0 ? belirsiz : [{ bas, son: satirBasi, ad }];
}

/** Kapanıştan (`kapanis`) ilk başlığa (`ilk`) kadarki metinde başlığı satırında olmayan görüş. `kesin`: kapanış kararın kendisinindir. `coklu`: karar oyçokluğuyla. */
function basliksizGorus(metin: string, k: string, kapanis: number, ilk: number, kesin: boolean, coklu: boolean): AyriGorus[] {
  const n = metin.indexOf("\n", kapanis);
  const satirSonu = n < 0 || n > ilk ? ilk : n;
  // Kapanış satırının kalanı ("… karar verildi. 12.11.2026") ancak kendi başına bir yazıysa görüş olabilir; oyçokluğunda tefhimden başka her yazı.
  const kalan = metin.slice(kapanis, satirSonu);
  const kalanK = k.slice(kapanis, satirSonu);
  const yaziBasi = kapanis + Math.max(kalan.search(/[^\s.]/), 0);
  const yazili = kucukSozler(kalan) >= 8 && (karsiCikiyorMu(kalanK) || Boolean(gorusBasligi(metin.slice(yaziBasi, satirSonu), true)));
  let bas = yazili || (coklu && duzYaziMi(kalan) && kalanK.search(KAPANIS_SOZU) < 0) ? yaziBasi : satirSonu + 1;
  // Yeni karar bölümü mahkemenindir; ardında birinci kişili söz varsa kimin nerede konuştuğu okunamaz.
  const bolum = k.slice(bas, ilk).search(KARAR_BOLUMU);
  const son = bolum < 0 ? ilk : bas + bolum;
  if (bolum >= 0 && karsiCikiyorMu(k.slice(son, ilk))) return [{ bas, son: ilk, ad: null }];
  // İlk düz yazı satırından (önündeki kısa satır da onundur) başlar.
  let onceki = -1;
  for (const satir of metin.slice(bas, son).split("\n")) {
    if (duzYaziMi(satir)) {
      if (onceki >= 0) bas = onceki;
      const yazi = k.slice(bas, son);
      const baslik = gorusBasligi(metin.slice(bas, son), true);
      const oranli = OY_ORANI.test(k.slice(Math.max(0, kapanis - 400), kapanis));
      if (baslik || karsiCikiyorMu(yazi)) {
        // Ardında mahkemenin bölümü ya da içinde tefhim varsa "katılmıyoruz" diyen, dosyadaki taraf olabilir.
        const mahkemenin = bolum >= 0 || /(?:usul[eu]n|acikca|alenen|yontemince)[^.\n]{0,60}?(?:anlatil|okun|aciklan)|tefhim/.test(yazi);
        const kanitli = !mahkemenin && (Boolean(baslik) || oranli || imzaliMi(metin.slice(bas, son)));
        return mahkemeyeDonus(metin, k, { bas, son, ad: kanitli && (kesin || !/karar veril(?:di|mistir)/.test(yazi)) ? baslik || ADSIZ_GORUS : null }); // kesin değilse bulunan kapanış aktarılan bir kararın olabilir
      }
      return coklu || (oranli && KENDI_SOZU.test(tirnaksiz(yazi))) ? [{ bas, son, ad: null }] : [];
    }
    onceki = kucukSozler(satir) > 0 && !IMZA_NOTU.test(duzle(satir)) ? bas : -1;
    bas += satir.length + 1;
  }
  return [];
}

/** Kararın çoğunluğun sözü olmayan yerleri (bkz. bölüm başı). `metin`: `arindir`dan geçmiş; ofsetler onundur. `tarih`: künyedeki karar tarihi. */
export function ayriGorusler(metin: string, tarih: string | null): AyriGorus[] {
  const k = duzle(metin);
  const adaylar = [...k.matchAll(BASLIK_IZI)];
  /** `[bas, son)` içinde başlayan satırlardaki başlıklar. */
  const basliklariBul = (bas: number, son: number, kapandi: boolean): { i: number; ad: string }[] =>
    adaylar
      .flatMap(({ index: i, 1: yarim }) => {
        if (i < bas || i >= son) return [];
        const satir = metin.slice(i).split("\n", 1)[0]!;
        const b = i + satir.length;
        const butun = yarim === undefined || KUCUK_HARF.test(satir.trim().slice(-yarim.length)) ? null : gorusBasligi(metin.slice(i, b + 60).trim().split(/\s*\n\s*/, 2).join(" "), kapandi);
        const ad = butun ?? gorusBasligi(satir, kapandi);
        // Gövdede satıra bölünmüş cümle ("10. Karşıoy⏎gerekçesi ise şöyledir") başlık değildir.
        return ad === null || (!kapandi && /^\s*[a-zçğıöşü]/.test(metin.slice(b, b + 40))) ? [] : [{ i, ad }];
      })
      .slice(0, GORUS_AZAMI);

  const kapanis = kapanislariBul(metin, tarih).at(-1);
  const kesin = kapanis?.ilkSon !== undefined;
  const c: AyriGorus[] = [];
  let kapandi = kapanis !== undefined;
  let ard = kapanis?.son ?? 0; // bundan sonrası mahkemenin değildir
  // Künye tarihi iki kapanışta geçiyorsa aradaki metin karşı oy da olabilir, hüküm bölümü de: orada gövdenin ölçüsü geçerlidir.
  const ilkKapanis = kapanis?.ilkSon ?? ard;
  let basliklar = [...basliklariBul(ilkKapanis, ard, false), ...basliklariBul(ard, metin.length, kapandi)];
  const ilk = basliklar.find((x) => x.ad !== "")?.i ?? metin.length;
  let govdeSonu = Math.min(kapanis?.i ?? ilk, ilk);

  // Kapanışı kesin olmayan kararda ilk başlıktan sonra kendi hüküm bölümü ve kapanışı olan metin varsa o başlık aktarılan bir karşı oyundur.
  const bolum = kesin || ilk === metin.length ? -1 : kucult(metin.slice(ilk)).search(HUKUM_BOLUMU);
  const hukum = bolum < 0 ? undefined : [...k.slice(ilk + bolum).matchAll(/karar veril(?:di|mistir)/g)].at(-1);
  if (hukum !== undefined) {
    ard = ilk + bolum + hukum.index + hukum[0].length;
    kapandi = true;
    c.push({ bas: ilk, son: ard, ad: null });
    basliklar = basliklariBul(ard, metin.length, true);
  } else if (kapandi) {
    // Kapanıştan önceki başlık aktarılan bir karşı oyundur; nerede bittiği okunamaz. "Karşı görüş", "Ek Gerekçe" gövdede mahkemenin ara başlığıdır.
    const aktarilan = basliklariBul(0, Math.min(govdeSonu, ilkKapanis), false).find((x) => x.ad !== "" && /^\W*(?:[a-z0-9]+\W+){0,4}?(?:k ?a ?r ?s ?i ?-? ?o ?y|(?:azlik|azinlik|ayrisik|ayrik|aykiri) oy|muhalefet)/.test(k.slice(x.i, x.i + 120)))?.i;
    if (aktarilan !== undefined) {
      c.push({ bas: aktarilan, son: govdeSonu, ad: null });
      govdeSonu = aktarilan;
    }
  } else if (basliklar.length === 0) {
    // Kapanış bulunamadı, başlık da kesin biçimde değil: ardında birinci kişili söz varsa orası karşı oy olabilir.
    const olasi = basliklariBul(0, metin.length, true).find((x) => x.ad !== "")?.i;
    if (olasi !== undefined && KENDI_SOZU.test(tirnaksiz(k.slice(olasi)))) {
      c.push({ bas: olasi, son: metin.length, ad: null });
      govdeSonu = olasi;
    }
  }
  c.push(...aktarilanGorusler(metin, k.slice(0, govdeSonu), kapanis?.oyCoklugu === true));
  const sonraki = basliklar[0]?.i ?? metin.length;
  if (kapandi) c.push(...basliksizGorus(metin, k, Math.min(ard, sonraki), sonraki, kesin, kapanis?.oyCoklugu === true && basliklar.length === 0));
  // Başlığın yanındaki ikinci kanıt kapanıştır. Oy oranını söylemeyen kapanış bir ara kararın olabilir: orada "ek gerekçe" ancak yazan katılmadığını söylüyorsa ya da imza varsa ayrı bir görüştür.
  const kapanisYeri = kapandi ? ard : (basliklar[0]?.i ?? 0);
  const kapanisli = OY_ORANI.test(k.slice(Math.max(0, kapanisYeri - 400), kapanisYeri));
  basliklar.forEach(({ i, ad }, j) => {
    if (ad === "") return;
    const son = basliklar[j + 1]?.i ?? metin.length;
    const kanitli = kapanisli || (kapandi && /oy|muhalefet/.test(ad)) || karsiCikiyorMu(k.slice(i, son)) || imzaliMi(metin.slice(i, son));
    c.push(...mahkemeyeDonus(metin, k, { bas: i, son, ad: kanitli ? ad : null }));
  });
  return c.sort((x, y) => x.bas - y.bas);
}

/** `ayriGorusler` ve hiç yer bulunamadıysa yine de söylenecek not: iskelet karşı oydan söz ediyorken özüt ve alıntı denetimi susmaz. */
export function gorusleriOku(metin: string, tarih: string | null): { gorusler: AyriGorus[]; not: string | null } {
  const gorusler = ayriGorusler(metin, tarih);
  if (gorusler.length > 0) return { gorusler, not: null };
  const { karsiOy, govdeSonu } = hukumCoz(metin, { tarih });
  if (!karsiOy) return { gorusler, not: null };
  const k = duzle(metin);
  // Hüküm satırı ("A.B.'nin karşı oyu ve oyçokluğuyla") karşı oyun metni değildir.
  const govde = k.slice(0, k.lastIndexOf("\n", govdeSonu - 1) + 1);
  const izli = KATILMIYORUM.test(k) || /(?:karsi\s?oy|muhalefet serhi)(?![^.]{0,60}?oy ?-? ?(?:birli|coklu))|cogunlu(?:k|gun)[^.]{0,60}?katilma|(?:aksi|farkli) yonde oy|muhalif kal/.test(govde) || metin.slice(govdeSonu).split("\n").slice(1).some(duzYaziMi);
  return { gorusler, not: izli ? YERI_AYRILAMADI : METNI_YOK };
}

// --- künye bloğu -----------------------------------------------------------------------------------------------------

const ANAHTAR = /^(?:"?içtihat metni"?\s?)?([^:]{2,70}?)\s?:\s?(.*)$/u;
const ANLATI = /gereği\s?(?:düşünül|görüşül|konuşul)|incelen(?:di|erek)(?![a-zA-ZÀ-ɏ])|temyiz edil|dava dosyası|okun(?:du|up)(?![a-zA-ZÀ-ɏ])/u;
const KUNYE_ANAHTARI = /^(?:"?içtihat metni"?\s?)?(?:hüküm|karar|suç|tebliğname|mahkeme)/u;
const DUZ_KARAR = /^[^a-zA-ZÀ-ɏ\d]*(?:karar|k a r a r|hüküm|h ü k ü m)[^a-zA-ZÀ-ɏ\d:]*$/u;
const SONUC_BASI = /^[^a-zA-ZÀ-ɏ\d]*(?:sonuç|s o n u ç|netice)(?![a-zA-ZÀ-ɏ])/u;
const BOLUM_BASI = /^(?:[ıivx]{1,4}|\d{1,2}|[a-z])\s?[.)–-]\s?(?:olay|hukuk|dava|gerekçe|temyiz|başvuru|iptal|itiraz|yasa metin|kanun metin|ilk inceleme|esasın|inceleme)/u;
/** Uzun değeri künye sayılan anahtarlar (öbürlerinde — DAVA, TALEP, SAVUNMA… — uzun değer anlatının başıdır). */
const UZUN_ANAHTAR = /^(?:"?içtihat metni"?\s?)?(?:hüküm|karar|suç|tebliğname|mahkeme|temyiz|katılan|sanık|müdahil|itiraz|başvur|davacı|davalı|vekil)/u;
/** Künye bloğunda bulunmayan bölüm başlıkları (kendi satırında): anlatı başlamıştır. */
const BOLUM_ADI = /^(?:(?:[ıivx]{1,4}|\d{1,2}|[a-z])\s?[.)–-]+\s?)?(?:giriş|olay(?:lar)?|iddia(?:lar)?|savunma(?:lar)?|gerekçe|değerlendirme|deliller|özet)\s?:?$/u;
const KUNYE_DEVAMI = /^(?:karar\s)?tarihi\s?:|başvuru numarası|^(?:başkan|üye(?:ler)?|raportör|esas sayısı|karar sayısı|karar günü)\s?:/u;

const KANUN_YOLU_KUNYESI = /^(?:"?içtihat metni"?\s?)?[^:]{0,40}?(?:mahkemesi|sayısı|suç(?:lar)?|tebliğname[a-zA-ZÀ-ɏ]{0,12}|temyiz eden[a-zA-ZÀ-ɏ]{0,12}|inceleme konusu[a-zA-ZÀ-ɏ]{0,12}|dava türü|görüşü|düşünce)\s?(?::|$)/u;

/** Yargıtay hukuk dairesi kararının ilk satırı ("5. Hukuk Dairesi  2024/1 E. , 2024/2 K."): numaralı bölüm başlığı ("5. HUKUKİ DEĞERLENDİRME") değildir. */
const DAIRE_SATIRI = /^(?:\(kapatılan\)\s?)?\d{1,2}\s?\.\s?hukuk dairesi\s\d{4}\/\d/u;
const ICTIHAT_METNI = /^"?içtihat metni/u;
/** Künyeden boş satırla ayrılmış, anahtarsız satır: anlatı paragrafı (küçük harf taşır) ya da "I. DAVA" biçimli başlıktır. */
const PARAGRAF = /[a-zçğıöşü]{2}|^\s*[IVX]{1,4}\s?[.)–-]\s?[A-ZÇĞİÖŞÜ]{2}/u;
/** Taraf ve mahkeme künyesi: boş satırla bölünmüş bir künyede ("vekili Av. …⏎DAVALILAR : …") sürdüğünü gösterir. */
const TARAF_KUNYESI = /^(?:ilk derece mahkemesi|mahkemesi|sayısı|dava tarihi|davacı(?:lar)?|davalı(?:lar)?|vekil(?:i|leri)|karşı taraf|temyiz eden(?:ler)?)(?: \([a-zçğıöşü]{1,12}\))?\s?:/u;

/** `ayrik`: önünde boş satır var. */
type Satir = { bas: number; son: number; t: string; ayrik: boolean };

function ilkSatirlar(metin: string, sinir: number): Satir[] {
  const s: Satir[] = [];
  let ayrik = false;
  for (let bas = 0; bas < Math.min(sinir, KUNYE_KARAKTER_AZAMI) && s.length < KUNYE_SATIR_AZAMI; ) {
    let son = metin.indexOf("\n", bas);
    if (son < 0) son = metin.length;
    const t = kucult(metin.slice(bas, Math.min(son, bas + 400))).replace(/\s+/g, " ").trim();
    if (t !== "") s.push({ bas, son, t, ayrik });
    ayrik = t === "";
    bas = son + 1;
  }
  return s;
}

/** `esasin`: incelenen hüküm, temyiz edilen bir yan kararın (ek karar, tashih, tavzih) değil davanın esas hükmüdür; Yargıtay yalnız yan kararı incelediyse yazılmaz (bkz. `yalnizYanKarar`). */
type Kunye = { son: number; incelenen: string | null; esasin: boolean };

/** Künye bloğundan sonraki ilk satırın başı (ham ofset) ve alt mahkemenin künyede ya da anlatıda yazan hükmü. */
function kunyeOku(metin: string, sinir: number): Kunye {
  const satirlar = ilkSatirlar(metin, sinir);
  const daire = DAIRE_SATIRI.test(satirlar[0]?.t ?? "");
  let i = daire ? 1 : 0;
  // Daire satırının altında "İçtihat Metni" ya da anahtar yoksa (eski biçimdeki kavram satırları: "İCRA TAKİBİNE İTİRAZ") künye o satırdan ibarettir.
  let anlatiVar = daire && satirlar.length > 1 && !ICTIHAT_METNI.test(satirlar[1]!.t) && !ANAHTAR.test(satirlar[1]!.t);
  let kunyede = false;
  for (; !anlatiVar && i < satirlar.length; i++) {
    const { t, bas, son, ayrik } = satirlar[i]!;
    if (son >= sinir) break; // kapanış satırı künye değildir
    const sonraki = satirlar[i + 1]?.t ?? "";
    const deger = ANAHTAR.exec(t);
    const kendi = /^[^a-zA-ZÀ-ɏ\d]*(?:hüküm|h ü k ü m|karar|k a r a r)\s?[:;/-]*\s?/u.exec(t);
    anlatiVar =
      (kunyede && ayrik && deger === null && PARAGRAF.test(metin.slice(bas, Math.min(son, bas + 200))) && !satirlar.slice(i + 1, i + 5).some((x) => TARAF_KUNYESI.test(x.t))) ||
      SONUC_BASI.test(t) ||
      (kendi !== null && girisUzunlugu(t.slice(kendi[0].length) || sonraki) > 0) ||
      (DUZ_KARAR.test(t) && !sonraki.startsWith(":") && !satirlar.slice(i + 1, i + 15).some((x) => KUNYE_DEVAMI.test(x.t))) ||
      (ANLATI.test(t) && !KUNYE_ANAHTARI.test(t)) ||
      (son - bas > 160 && (deger === null || (son - bas > 300 && !UZUN_ANAHTAR.test(t)))) ||
      BOLUM_BASI.test(`${t} ${sonraki}`) ||
      (BOLUM_ADI.test(t) && !sonraki.startsWith(":") && !satirlar.slice(i + 1, i + 7).some((x) => KUNYE_DEVAMI.test(x.t) || KANUN_YOLU_KUNYESI.test(x.t)));
    if (anlatiVar) break;
    kunyede ||= deger !== null || ICTIHAT_METNI.test(t);
  }
  // Anlatının hemen üstünde kendi satırında duran başlık ("İLK İNCELEME KARARI") künyenin değildir.
  while (anlatiVar && i > 1 && satirlar[i - 1]!.ayrik && buyukBaslikMi(metin.slice(satirlar[i - 1]!.bas, satirlar[i - 1]!.son))) i--;
  if (!anlatiVar && i > 0) {
    const kanunYolu = satirlar.slice(0, i).some((x) => KANUN_YOLU_KUNYESI.test(x.t));
    // Anlatı satırı görülmeden kapanışa (ya da tarama sınırına) gelindi. Son HÜKÜM/KARAR satırı ancak künye değeri OLMADIĞI belliyse kararın kendi hükmüdür:
    // değeri boş, numaralı ya da "açıklanan nedenlerle" girişlidir, yahut üstünde kanun yolu künyesi (MAHKEMESİ, SUÇ, TEBLİĞNAME…) yoktur. Değilse künye, son anahtar satırında biter.
    const kendi = (x: Satir): boolean => {
      const m = /^[^a-zA-ZÀ-ɏ\d]*(?:hüküm|h ü k ü m|karar)(?![a-zA-ZÀ-ɏ])(?!\s?(?:no|tarih|sayı|günü))\s?[:;/-]*\s?/u.exec(x.t);
      if (m === null) return false;
      const deger = x.t.slice(m[0].length);
      return !kanunYolu || deger === "" || /^\(?\d{1,2}\s?[.)-]/u.test(deger) || girisUzunlugu(deger) > 0;
    };
    let j = Math.min(i, satirlar.length - 1);
    while (j > 0 && !kendi(satirlar[j]!)) j--;
    if (j > 0) i = j;
    else {
      j = Math.min(i, satirlar.length) - 1;
      while (j > 0 && !ANAHTAR.test(satirlar[j]!.t)) j--;
      i = Math.min(j + 1, satirlar.length - 1);
    }
  }
  const kunyeSonu = satirlar[i]?.bas ?? 0;
  const kunye = satirlar.slice(0, i);
  const incelenen = incelenenKarar(metin, kunye);
  if (incelenen === null) return { son: kunyeSonu, ...(daire ? anlatidakiKarar(metin, kunyeSonu, sinir) : { incelenen, esasin: false }) };
  // Künye yan kararı yazmış olabilir: "EK KARAR TARİHİ : …", "KARAR : Temyiz talebinin reddi" (temyizi ancak bir yan karar reddeder).
  return { son: kunyeSonu, incelenen, esasin: daire && !/temyiz|tashih|tavzih/u.test(kucult(incelenen)) && !kunye.some((x) => x.t.startsWith("ek karar")) };
}

/** Künyede alt mahkeme hükmünü taşıyan anahtarlar ve değerin gerçekten bir hüküm olduğunun ölçüsü ("KARAR : 2009/2" değildir). */
const INCELENEN_ANAHTARI = /^(?:"?içtihat metni"?\s?)?(?:(?:inceleme|itiraza|temyize) konu(?:su)? |ek )?(?:hüküm(?:ler)?|karar(?:lar)?)(?:\s?[/-]\s?karar(?:lar)?)?\s?:/u;
const HUKUM_ADI = /mahk[uûü]m|beraa?t|kabul|kabül|redd|(?<![a-zA-ZÀ-ɏ])re[dt](?![a-zA-ZÀ-ɏ])|direnme|durma|açıklanma|denetimli|düşme|düşür|iptal|onama|onan|bozma|bozul|görevsiz|yetkisiz|geri bırak|ceza|hapis|müsadere|erteleme|açılmamış|yer olmadığı|tazminat|tahsil|tescil|kaldır|hükümlülük|iade|esas hakkında/u;
/** Bitmiş değer: ardından gelen, hüküm sözü taşımayan satır ("Davanın kabulüne⏎A.B., …") onun devamı değildir; ayraçlı açıklama ve numaralı kalem devamıdır. */
const BITMIS_DEGER = /(?<![a-zçğıöşü])(?:kabul(?:üne|ü)?|redd(?:ine|i)|red|ret|yer olmadığına)$/u;
/**
 * Değerin altında, değere ait olmayan satırlar: satıra bölünmüş anahtar ("KANUN YARARINA BOZMA⏎YOLUNA BAŞVURAN : …"), "TÜRK MİLLETİ ADINA", "… suçundan kurulan hükmün incelenmesinde;",
 * taraf satırı ("2. Davalı Kurum vekili").
 */
const DEGERIN_SONU = /^(?:kanun yararına|bozma yoluna|yoluna|türk milleti|gerekçeli kararın|temyiz incelemesi)(?![a-zA-ZÀ-ɏ])|incelen?mesinde[\s;:,]*$|(?<![a-zA-ZÀ-ɏ])vekil(?:i|leri)$/u;
const KUCUK_HARF = /[a-zçğıöşü]/u;

function incelenenKarar(metin: string, kunye: readonly Satir[]): string | null {
  for (let j = 0; j < kunye.length; j++) {
    if (!INCELENEN_ANAHTARI.test(kunye[j]!.t)) continue;
    let deger = metin.slice(kunye[j]!.bas, kunye[j]!.son).replace(/^[^:]*:\s*/, "");
    for (let q = j + 1; q < kunye.length && deger.length < 200; q++) {
      const { bas, son, t, ayrik } = kunye[q]!;
      const satir = metin.slice(bas, son);
      if (ayrik || ANAHTAR.test(t) || DEGERIN_SONU.test(t)) break;
      if (KUCUK_HARF.test(deger) && !KUCUK_HARF.test(satir)) break; // "Esastan ret⏎SİGORTA TAHKİM KOMİSYONU …": künyenin yeni satırı
      if (BITMIS_DEGER.test(kucult(deger).trimEnd()) && !HUKUM_ADI.test(t) && !/^[(\d]/.test(t)) break;
      deger += ` ${satir}`;
    }
    deger = deger.replace(/\s+/g, " ").trim();
    if (HUKUM_ADI.test(kucult(deger))) return deger;
  }
  return null;
}

// --- anlatıdaki alt mahkeme hükmü ------------------------------------------------------------------------------------

// Hukuk dairesi kararlarının onda dokuzunda künye alt mahkemenin hükmünü taşımaz; onu anlatı iki kalıp cümleyle söyler: giriş ("… nedenlerden dolayı davanın reddine yönelik olarak
// verilen hükmün … temyiz edilmesi üzerine") ve süreç ("Mahkemece, … davanın kabulüne karar verilmiş; hüküm … temyiz edilmiştir"). Değer metinden olduğu gibi alınır ve ancak hükmün
// başı ile incelenen hüküm olduğu belliyse yazılır; önceki bir hüküm (bozulan, düzeltilmesi istenen) ya da eksik bir parça yazılmaz.

const ANLATI_PENCERESI = 20_000;
const GIRIS_PENCERESI = 1_800;
/** Aranan cümlenin, hükümden önceki kısmı en çok bu kadardır; istem adından önceki niteleme de `ISTEM_ADI_AZAMI`. */
const CUMLECIK_AZAMI = 700;
const ISTEM_ADI_AZAMI = 90;
/** Cümle sonu olmayan nokta ("6.maddesi", "...", "10.000 TL", "A.Ş. vekili", "A. B. yönünden"). "… temyiz edilmiştir. 1-Dosyadaki …" cümle sonudur. */
const ARA_NOKTA = /\.(?=\.)|(?<=\.)\.|(?<=Ltd|LTD|Şti|ŞTİ|Av|San|Tic|İnş|[^a-zA-ZÀ-ɏ][A-ZÇĞİÖŞÜ])\.|\.(?! (?:[A-ZÇĞİÖŞÜ"“]|\d{1,2} ?[-–)]))/gu;
const GIRIS_SOZU = /(?<![a-zA-ZÀ-ɏ])(?:yönelik|ilişkin|dair)(?: olarak){0,2} (?:verilen|kurulan|tesis edilen) (?:[^.]{0,70} )?(?:hüküm|hükmün|hükmü|hükümlerin|karar|kararın|kararı)(?![a-zA-ZÀ-ɏ])([^.:]{0,900})/u;
const SUREC_SOZU =
  / karar (?:(?:verilmiş|vermiş)(?:tir| olup| ve)?|verilmesi üzerine)[ ,;.]{1,3}(?:(?:[a-z0-9ç]{1,3}[).-]{1,2} ?)?temyiz ?: ?)?(?:(?:bu|işbu|anılan|mahkeme|verilen|bölge adliye mahkemesi|ilk derece mahkemesi) )?(?:hüküm|hükmü|hükmün|karar|kararı|kararın)(?![a-zA-ZÀ-ɏ])(?=([^.:]{0,900}))/gu;
/** "Hüküm temyiz edilmeksizin kesinleşmiştir" başka bir dosyanın hükmünü anlatır; "temyiz edilmesi", "temyiz edilmekle" olumludur. */
const TEMYIZ = /temyiz(?:en|i)? (?!(?:edil|et|olun)m[ae](?:ks[ıi]z|[dmyz]))(?:ed|et|olun|incele|üzerine)|incelenmesi/u;
/** Cümlenin devamı başka bir kararı anlatıyor: sözü edilen hüküm bozulmuş, onanmış ya da istinaf edilmiştir. */
const BASKA_KARAR = /boz(?:ul|ma|du)|onan|onama|düzelt|istinaf/u;
/** Metnin devamında alt mahkemenin yeni bir hükmü var. */
const YENI_HUKUM = /bozma[a-zçğıöşü]{0,8} (?:[a-zçğıöşü]{1,20} ){0,2}uy(?:ul(?:arak|muş|duktan)|arak|an )|yeniden yapılan yargılama|direnil|direnme karar|bozul(?:muş|masına karar verilmiş)/u;
const ALT_MAHKEME = /(?<![a-zA-ZÀ-ɏ])(?:mahkemece|mahkemesince|mahkemesi tarafından|mahkeme)(?![a-zA-ZÀ-ɏ])/gu;
/** "davanın kısmen kabulüne", "isteğinin reddine", "başvurusunun esastan reddine". */
const ISTEM_SONUCU =
  /(?:(?<![a-zA-ZÀ-ɏ])(?:asıl|karşı|birleşen|birleştirilen|esas) )?(?<![a-zA-ZÀ-ɏ])(?:dava|istem|iste[kğ]|tale[bp]|şik[aâ]yet|itiraz|başvuru)(?:l[ae]r)?(?:[ıiuü]?n[ıiuü]n|sının|sinin|sunun|[ıiuü]n),?(?: (?!dava|iste[mkğ]|tale[bp]|itiraz|başvuru|dolayı|sonu|gerekçe)[^\s,;]{1,24}){0,8}? (?:kabul(?:üne|ü)?|redd?ine|reddi|açılmamış sayılmasına)(?![a-zA-ZÀ-ɏ])/u;
const BASKA_SONUC =
  /(?:kabulü|reddi|iptali|tahsili|tescili|feshi|terkini|kaldırılması|verilmesi|bırakılması|sayılması|olmadığı|önlenmesi|ödenmesi|gönderilmesi|görevsizliği|yetkisizliği|düzeltilmesi)(?:n[ae](?![a-zA-ZÀ-ɏ])| ile(?![a-zA-ZÀ-ɏ])|,)/u;
/** Gerekçeyi hükümden ayıran söz: ardı hükmün başıdır. Tek başına virgül yetmez ("A, B ve C'nin davasının reddine"): hemen ardında istem adı bulunmalıdır. */
const GEREKCE_SONU =
  /(?:(?<![a-zA-ZÀ-ɏ])(?:mahkemece|mahkemesince|dolayı|ötürü|gerekçe(?:siyle|leriyle|lerle|yle)|(?:gerekçe|neden|sebe[bp])(?:si|leri|i) ile|neden(?:iyle|leriyle|lerle|le|lerden)|sebe(?:biyle|pleriyle|plerle|ple|plerden)|sonucu(?:nda)?|sonunda|sonra|yargılamada|doğrultusunda|bahisle|göre|gereğince|uyarınca|üzerine|uyarak|esas alınarak|(?:edil|görül|belirtil|değerlendiril|anlaşıl|gösteril|dayanıl|uyul|yapıl|benimsen)[ae]r[ae]k|şekilde)|[dt][ıiuü]ğ[ıiuü]nd[ae]n)(?![a-zA-ZÀ-ɏ])[ ,;:]{0,2}/gu;

/** Başı kopuk ("yönünden davanın reddine"), asıl davayı söylemeyen ("birleşen davanın reddine"), artık istemi söyleyen ya da kurulması gereken hükmü anlatan değer. */
const YARIM_DEGER = /^(?:['’]|(?:yönünden|hakkında(?:ki)?|aleyhine|aleyhindeki|tarafından|ve|ile|ise|de|da|fazla|fazlaya)(?![a-zA-ZÀ-ɏ]))|^(?!.*(?:asıl|esas) )(?:karşı|birleşen|birleştirilen) | karar ver| verilen (?:karar|hük)| gerek/u;

/** `d`/`k`: tek boşluklu anlatı ve küçük harflisi; `[a, b)` cümlecik. */
function istemSonucu(d: string, k: string, a: number | null, b: number): string | null {
  if (a === null) return null;
  const c = k.slice(a, b);
  const m = ISTEM_SONUCU.exec(c);
  if (m === null) return null;
  const once = c.slice(0, m.index);
  let bas = /^[ ,;:]*/u.exec(c)![0].length;
  for (const x of once.matchAll(GEREKCE_SONU)) bas = x.index + x[0].length;
  if (/[,;:] ?$/u.test(once)) bas = m.index;
  const nitelik = c.slice(bas, m.index);
  const deger = d.slice(a + bas, b).trim().replace(/(?: dair)?[\s,;]*$/u, "");
  if (nitelik.length > ISTEM_ADI_AZAMI || nitelik.includes(",") || BASKA_SONUC.test(c.slice(0, bas)) || YARIM_DEGER.test(kucult(deger))) return null;
  return deger.replace(/·/g, ".");
}

/** "İncelenen karar" satırında kesilmeden yazılabilen değer (derinlik.ts `INCELENEN_AZAMI`). */
const DEGER_AZAMI = 120;
const RET = /(?<![a-zA-ZÀ-ɏ])re(?:dd|[dt](?![a-zA-ZÀ-ɏ]))/u;
const COK_DAVA = /birleş|karşı dava/u;
/** Kısa değer uzunun söylediği hiçbir sonucu gizlemez: "davanın kabulüne", "… kabulü ile …, manevi tazminat talebinin reddine"nin yerini tutmaz; "kısmen kabulüne" reddi de söyler. */
const ortuyor = (kisa: string, uzun: string): boolean => (!RET.test(uzun) || RET.test(kisa) || kisa.includes("kısmen")) && (!COK_DAVA.test(uzun) || COK_DAVA.test(kisa));

function anlatidakiKarar(metin: string, bas: number, sinir: number): Omit<Kunye, "son"> {
  const d = metin.slice(bas, Math.min(sinir, bas + ANLATI_PENCERESI)).replace(/\s+/g, " ").replace(ARA_NOKTA, "·");
  const k = kucult(d);
  /** Cümlede, `son`dan önceki son "mahkemece"nin ardı; yoksa cümle başı. Cümle çok uzunsa `null`. */
  const hukumBasi = (son: number, zorunlu: boolean): number | null => {
    const cumle = k.lastIndexOf(".", son) + 1;
    const a = Math.max(cumle, son - CUMLECIK_AZAMI);
    const mahkeme = [...k.slice(a, son).matchAll(ALT_MAHKEME)].at(-1);
    return mahkeme !== undefined ? a + mahkeme.index + mahkeme[0].length : zorunlu || a > cumle ? null : cumle;
  };

  let giris: string | null = null;
  const g = GIRIS_SOZU.exec(k.slice(0, GIRIS_PENCERESI));
  if (g !== null && TEMYIZ.test(g[1]!) && !BASKA_KARAR.test(g[1]!)) giris = istemSonucu(d, k, hukumBasi(g.index, false), g.index);

  let surec: string | null = null;
  const s = [...k.matchAll(SUREC_SOZU)].filter((x) => TEMYIZ.test(x[1]!)).at(-1);
  if (s !== undefined && !BASKA_KARAR.test(s[1]!) && !YENI_HUKUM.test(k.slice(s.index + s[0].length))) surec = istemSonucu(d, k, hukumBasi(s.index, true), s.index);

  const tur = (x: string): string => `${/kısmen/u.test(kucult(x))} ${/kabul/u.test(kucult(x))}`;
  const celisir = giris !== null && surec !== null && tur(giris) !== tur(surec);
  const [kisa, uzun] = (surec?.length ?? 0) > (giris?.length ?? 0) ? [giris, surec] : [surec, giris];
  const incelenen = celisir ? null : kisa !== null && uzun!.length > DEGER_AZAMI && kisa.length <= DEGER_AZAMI && ortuyor(kucult(kisa), kucult(uzun!)) ? kisa : uzun;
  // "davanın açılmamış sayılmasına yönelik olarak verilen ek kararın … temyiz edilmesi üzerine": okunan, ek kararın kendi hükmüdür. Cümlenin devamında anılan ek karar böyle değildir.
  const ekKararin = g !== null && incelenen === giris && / ek \S+$/u.test(g[0].slice(0, g[0].length - g[1]!.length));
  return { incelenen, esasin: !ekKararin };
}

// --- hüküm başlığı -----------------------------------------------------------------------------------------------------

const NUMARA = "(?:(?:\\d{1,2}|[ıivxlc]{1,6}|[a-zçğıöşü])\\s?[.)\\-–/]+\\s?){0,3}";
const HUKUM_BASLIGI = new RegExp(
  `^[^a-zA-ZÀ-ɏ\\d]*(${NUMARA})(?:(gerekçe|sonuç|hüküm|karar|değerlendirme)\\s?(?:ve|,|/)\\s?)?(hüküm(?: fıkrası)?|h ?ü ?k ?ü ?m|sonuç|s ?o ?n ?u ?ç|karar sonucu|karar|k ?a ?r ?a ?r|netice)(?![a-zA-ZÀ-ɏ])(?=\\s*(?:[^a-zA-ZÀ-ɏ\\s]|$|\\s(?:yukarıda|açıklanan|gerekçe|ayrıntı)))`,
  "u",
);
/** Hüküm bölümünde bulunmayacak satırlar: künye anahtarları ve "gereği düşünüldü". Başlığın ardında varsa o başlık künyedendir. */
const BOLUMU_BOZAN = /(?:\n|^)(?:temyiz eden|tebliğname|suç(?:lar)?|inceleme konusu|mahkemesi|dava türü)[a-zA-ZÀ-ɏ]{0,6}[^:\n]{0,30}:|gereği\s?(?:görüşülüp\s?)?(?:düşünül|görüşül|konuşul)/gu;

/**
 * `guclu`: ardı kararın hüküm bölümüdür ("KARAR" ancak numaralıysa ya da "açıklanan nedenlerle" gibi bir girişle sürüyorsa). `anlatili`: "GEREKÇE VE KARAR" gibi, hükümden önce anlatı da
 * taşıyan başlık: gövde kipinde sonuç bundan sonra aranır.
 */
type Baslik = { bas: number; son: number; guclu: boolean; anlatili: boolean };

function hukumBasliklari(k: string): Baslik[] {
  const c: Baslik[] = [];
  for (let bas = 0; bas < k.length; ) {
    let son = k.indexOf("\n", bas);
    if (son < 0) son = k.length;
    const t = k.slice(bas, Math.min(son, bas + 80));
    const m = HUKUM_BASLIGI.exec(t);
    if (m !== null) {
      const ad = m[3]!.replace(/ /g, "").replace("kararsonucu", "karar sonucu");
      const kalan = t.slice(m[0].length);
      const anlatili = (m[2] === "gerekçe" || m[2] === "değerlendirme") && !/^\s?[:.]/u.test(kalan);
      if (!/^\s*(?:no|tarihi|numarası|düzeltme)/u.test(kalan)) {
        const isaretli = m[1] !== "" || girisUzunlugu(k.slice(bas + m[0].length, bas + m[0].length + 200).replace(/^[^a-zA-ZÀ-ɏ\d]+/u, "")) > 0;
        c.push({ bas, son: bas + m[0].length, guclu: !anlatili && (ad !== "karar" || isaretli), anlatili });
      }
    }
    bas = son + 1;
  }
  return c;
}

/** Alıntının içindeki başlıklar atılır (iki dizi de sıralı): düzeltilen kararın tırnak içindeki "SONUÇ : …"u bu kararın hüküm bölümü değildir. */
function alintiDisi(basliklar: readonly Baslik[], alinti: readonly [number, number][]): Baslik[] {
  let q = 0;
  return basliklar.filter((x) => {
    while (q < alinti.length && alinti[q]![1] <= x.bas) q++;
    return q === alinti.length || alinti[q]![0] >= x.bas;
  });
}

// --- fiiller ---------------------------------------------------------------------------------------------------------

/** 3 = asıl hüküm, 2 = eda/işlem, 1 = dosya işlemi, 0 = yan işlem (harç, tebliğ…). */
type Duzey = 0 | 1 | 2 | 3;
/** Sözcükler ölçülen kararlarda "…-ine karar verildi" ve hüküm kalemi olarak geçenlerden derlendi; sık yazım yanlışları da içindedir. */
const SOZLUK = new Map<string, Duzey>();
/** Listeler düzenli ifade yazılır: paket dizgideki Türkçe harfi altı bayta açar, düzenli ifadedekini olduğu gibi bırakır. */
const sozler = (...liste: RegExp[]): string[] => liste.flatMap((l) => l.source.split(" "));
const sozcukEkle = (duzey: Duzey, ...liste: RegExp[]): void => sozler(...liste).forEach((x) => SOZLUK.set(x, duzey));
sozcukEkle(
  3,
  /onanmasına onanmalarına onamasına onanmasna onaylanmasına bozulmasına bozulmalarına bozulmasna reddine redlerine reddedilmesine kabulüne kabülüne/,
  /kabulune kabülune kabullerine kaldırılmasına kaldırılmalarına düşmesine düşürülmesine düzeltilmesine düzeltilmelerine iptaline iptallerine/,
  /görevsizliğine yetkisizliğine edildiğine edildigine edilmediğine olduğuna olduklarına olmadığına olmadına olmadıklarına yerolmadığına bulunmadığına bulunduğuna/,
  /gerektiğine gerekmediğine belirlenmesine sayılmasına sayılmalarına sayılmamasına tespitine tesbitine tesciline tescillerine terkinine tashihine/,
  /tavzihine tasdikine iflasına iflâsına ihyasına feshine tahliyesine tahliyelerine salıverilmesine salıverilmelerine beraatine beraatlerine beraatına/,
  /cezalandırılmasına cezalandırılmalarına mahkumiyetine mahkûmiyetine mahkumiyetlerine mahkûmiyetlerine müsaderesine durmasına durdurulmasına/,
  /boşanmalarına hükümsüzlüğüne geçersizliğine menine men'ine men’ine ref'ine ref’ine önlenmesine giderilmesine tenfizine tanınmasına atanmasına azline/,
  /nakline direnilmesine sınırlandırılmasına sonlandırılmasına ertelenmesine tasfiyesine butlanına yenilenmesine değiştirilmesine sirayetine/,
  /edilemezliğine edilebilirliğine fekkine kal'ine kal’ine kâl'ine kâl’ine kaline gaipliğine infisahına sahteliğine haksızlığına hükümlülüğüne/,
  /hükümlülüklerine aidiyetine tenkisine tatiline talikine tehirine ihlaline ihlâline iptâline mennine redine beraatlarına terkinlerine/,
);
sozcukEkle(
  2,
  /tahsiline ödenmesine verilmesine alınmasına devamına uygulanmasına uygulanmamasına istirdadına teslimine ilanına kaydına birleştirilmesine/,
  /birleştirilmesnine birleştirilmelerine ayrılmasına infazına haczine taksimine satışına muhafazasına incelenmesine görüşülmesine imhasına imhalarına tesisine/,
  /tazminine istirdatına tefrikine tayinine tahsisine şerhine ifasına yıkımına tahsillerine/,
);
sozcukEkle(
  1,
  /gönderilmesine gönderilmelerine tevdiine tevdine iadesine iadelerine iaddesine çevrilmesine geriçevrilmesine devrine sunulmasına iletilmesine/,
  /aktarılmasına dönderilmesine/,
);
sozcukEkle(
  0,
  /yükletilmesine yükletilmelerine mahsubuna kaydedilmesine tebliğine tebliğlerine bildirilmesine karşılanmasına alınmamasına ihtarına ihtaratına/,
  /kaydettirilmesine takdirine getirtilmesine tamamlanmasına başvurulabileceğine bulunulabileceğine istenmesine tahmiline/,
);
const ADLASMA = /(?:m[ae]s[ıi]|m[ae]l[ae]r[ıi]|[ae]c[ae][ğk][ıi]|[dt][ıiuü][ğk][ıiuü]|[dt][ıiuü]kl[ae]r[ıi])n[ae]$/u;
const FIIL_DEGIL = /(?:mahkeme|sözleşme|n[aâ]me|malzeme|çeşme|birleşme|işletme|çizelge|savunma|inceleme)(?:s[ıi]|l[ae]r[ıi])n[ae]$|^(?:olması|sona|kendi|alaca[ğk])/u;
/** Küçük harfle bitişik yazılmış hüküm ("hükmünbozulmasına"); büyük harfli olanı `YAPISIK` ayırır. */
const BITISIK = /(?:reddine|iptaline|bozulmasına|onanmasına|kabulüne)$/u;

/** `dizide`: hüküm olabilecekken niteleme dizisinin ya da "… karar verilen" zincirinin parçası sayıldı (N). */
type Fiil = { i: number; son: number; soz: string; duzey: Duzey; buyuk: boolean; ile: boolean; durum: "H" | "N" | "-"; dizide?: boolean; anlati?: boolean; niteleyenAd?: boolean };

function buyukYazim(s: string): boolean {
  let b = 0;
  let h = 0;
  for (const c of s) {
    if (c.toLowerCase() === c.toUpperCase()) continue;
    h++;
    if (c === c.toUpperCase() && c !== c.toLowerCase()) b++;
  }
  return h > 0 && b >= h * 0.6;
}

const DATIF = /[ıiuüaeâîû]n[ae](?![a-zA-ZÀ-ɏ])/gu;
/** Sözcük başı, sözcük tuttuktan SONRA denetlenir: her konumda denetlemek uzun metinde üç kat pahalıdır. */
const sozcuk = (secenekler: string, ardi: string): RegExp => new RegExp(`(?:${secenekler})(?<![a-zA-ZÀ-ɏ](?:${secenekler}))(?=${ardi})`, "gu");
const ILE = sozcuk("kabul(?:ü|leri)|kabülü|redd?i|redleri|iptali|kaldırılması|feshi", "\\s?ile(?![a-zA-ZÀ-ɏ])");
/** Kalemin başındaki "davanın kısmen", "davacının istinaf başvurusunun": ardından gelen küçük harfli "kabulü ile" de kararın hükmüdür. */
const KALEM_BASI = /(?:^|[\n;:])[^,;:\n]{0,150}[ıiuü]n(?:\s(?:kısmen|tamamen|esastan|usulden|ayrı ayrı|kısmen kabul kısmen))*\s$/u;
const MASTAR = sozcuk("onanmak|bozulmak|düzeltilmek|reddedilmek", "\\s(?:suretiyle(?!\\skesinleş)|ve\\s)");
/**
 * Kararın hükmü olamayan, yalnız niteleme dizisini bağlayan biçimler: "davanın kısmen reddine, kısmen İPTALE yönelik … kararının", "reddine, … iptali YOLUNDAKİ … kararının". İdari işlemin
 * içeriğinde ad serbesttir: "… onanmasına, davacının İHRACINA ilişkin işlemin".
 * Ardındaki sözden (`NITELEME_IZI`) geriye bakılarak aranır: adın kendisinden başlayan kalıp her sözcükte geri izliyordu (120.000 karakterde 14 ms).
 */
const NITELEME_IZI = /\s(?:(?:ilişkin|yönelik|dair)|(yolundaki|yönündeki|şeklindeki|biçimindeki))(?![a-zA-ZÀ-ɏ])/gu;
const NITELEYEN_YONELME = /^(?:iptale|redde|kabule|tahsile|beraate|mahk[uû]miyete|onamaya|bozmaya|düşmeye)$/u;
const NITELEYEN_BELIRTME = /^(?:iptali|reddi|kabulü|tahsili|beraati|mahk[uû]miyeti|[a-zA-ZÀ-ɏ]{2,}m[ae]s[ıi]|[a-zA-ZÀ-ɏ]+[dt][ıiuü][ğk][ıiuü])$/u;
/** Kaynakta eki düşmüş büyük harfli hüküm: "… hükmün BOZULMASI, 23/10/2019 tarihinde … karar verildi", "hükmün BOZULMASIN 22.12.2015 tarihinde …". */
const YALIN = /(?<![a-zA-ZÀ-ɏ])(?:(?:onanması|bozulması)n?|reddi)(?=\)?\s?(?:,|;|$|\d{1,2}\s?[./]\s?\d))/gu;

/** `son`da biten sözcüğün başı (kesme işaretleri dahil; en çok 40 karakter geriye). */
function sozcukBasi(k: string, son: number, enAz: number): number {
  let a = son;
  while (a > enAz && son - a < 40 && (harfMi(k.charCodeAt(a - 1)) || k[a - 1] === "'" || k[a - 1] === "’")) a--;
  return a;
}

function fiilleriBul(d: string, k: string, bas: number, son: number, bolumde: boolean): Fiil[] {
  const v: Fiil[] = [];
  const bolge = k.slice(bas, son + 1);
  for (const m of bolge.matchAll(DATIF)) {
    const bitis = bas + m.index + m[0].length;
    if (bitis > son || v.length > FIIL_AZAMI) break;
    const ham = k.slice(sozcukBasi(k, bitis, bas), bitis).replace(/^['’]+/, "");
    const soz = BITISIK.exec(ham)?.[0] ?? ham;
    const duzey = SOZLUK.get(soz) ?? (ADLASMA.test(soz) && !FIIL_DEGIL.test(soz) ? 2 : undefined);
    if (duzey === undefined) continue;
    v.push({ i: bitis - soz.length, son: bitis, soz, duzey, buyuk: buyukYazim(d.slice(bitis - soz.length, bitis)), ile: false, durum: "N" });
  }
  for (const m of bolge.matchAll(ILE)) {
    const i = bas + m.index;
    const e = i + m[0].length;
    if (e > son) break;
    const ileSonu = e + /^\s?ile/u.exec(k.slice(e, e + 5))![0].length;
    const buyuk = buyukYazim(d.slice(i, e));
    const kalemde = bolumde && (/^\s?[,;:\n]/u.test(k.slice(ileSonu, ileSonu + 2)) || KALEM_BASI.test(k.slice(Math.max(bas, i - 160), i)));
    if (buyuk || kalemde) v.push({ i, son: ileSonu, soz: m[0], duzey: 3, buyuk, ile: true, durum: "N" });
  }
  const sonlar = new Set(v.map((x) => x.son));
  for (const m of bolge.matchAll(NITELEME_IZI)) {
    const e = bas + m.index;
    const i = sozcukBasi(k, e, bas);
    const soz = k.slice(i, e);
    const niteler = m[1] === undefined ? NITELEYEN_YONELME.test(soz) || (!sonlar.has(e) && IDARI_ISLEM.test(k.slice(e, e + 200))) : NITELEYEN_BELIRTME.test(soz);
    if (e <= son && niteler) v.push({ i, son: e, soz, duzey: 0, buyuk: buyukYazim(d.slice(i, e)), ile: false, durum: "N", niteleyenAd: true });
  }
  for (const m of bolge.matchAll(YALIN)) {
    const i = bas + m.index;
    if (i + m[0].length <= son && buyukYazim(d.slice(i, i + m[0].length))) v.push({ i, son: i + m[0].length, soz: m[0], duzey: 3, buyuk: true, ile: false, durum: "N" });
  }
  for (const m of bolge.matchAll(MASTAR)) {
    const i = bas + m.index;
    const ham = d.slice(i, i + m[0].length);
    const e = i + m[0].length;
    if (buyukYazim(ham)) v.push({ i, son: e + (/^\ssuretiyle/u.exec(k.slice(e, e + 12))?.[0].length ?? 0), soz: m[0], duzey: 3, buyuk: true, ile: true, durum: "N" });
  }
  return v.sort((x, y) => x.i - y.i);
}

// --- cümle ve tırnak --------------------------------------------------------------------------------------------------------

const KISALTMA = /\(\d{1,3}\)$|(?:^|[\s(./*:-])(?:[a-zA-ZÀ-ɏ]|\d+|av|dr|prof|doç|no|md|vd|sn|tl|bkz|örn|vb|vs|esb|tic|ltd|şti|san|inş|hak|cad|sok|mah|st|op|yrd|öğr|gör|uzm|hz|alb|yb|bnb|kd|mad|yük|bşk|sor|muh)$/u;

/** `[a, b)` aralığında ilk cümle sonu noktasının yeri; yoksa -1. Kısaltma, sıra sayısı ve `..` cümle sonu değildir. */
function cumleSonu(d: string, k: string, a: number, b: number): number {
  for (let i = k.indexOf(".", a); i >= 0 && i < b; i = k.indexOf(".", i + 1)) {
    if (i === 0 || k[i - 1] === "." || k[i + 1] === "." || boslukMu(k.charCodeAt(i - 1))) continue;
    if (i + 1 < k.length && !boslukMu(k.charCodeAt(i + 1)) && !(/\p{Lu}/u.test(d[i + 1]!) && /\p{Ll}/u.test(d[i - 1]!))) continue;
    if (!/^\s*["“(]?\p{Lu}/u.test(d.slice(i + 1, i + 6))) continue;
    if (/^\s*(?:TL|YTL|TRY|USD|EUR|HD|CD|HGK|CGK|(?:San|SAN|Tic|TİC|Ltd|LTD|Şti|ŞTİ|İnş|İNŞ|Paz|PAZ)(?=\.))(?![a-zA-ZÀ-ɏ])/u.test(d.slice(i + 1, i + 8))) continue;
    if (KISALTMA.test(k.slice(Math.max(0, i - 12), i))) continue;
    return i;
  }
  return -1;
}

/** Kapanış cümlesinin en uzun hali (ölçülen 20.886 kararda en çok 30.691 karakter). */
const CUMLE_AZAMI = 40_000;

/** `b`den önceki son cümle sonu; yoksa -1. Sağdan sola tek geçiş; `CUMLE_AZAMI`den geriye gidilmez (orası cümlenin başı sayılır). */
function sonCumleSonuBul(d: string, k: string, b: number): number {
  const sinir = Math.max(0, b - CUMLE_AZAMI);
  for (let i = k.lastIndexOf(".", b - 1); i > sinir; i = k.lastIndexOf(".", i - 1)) if (cumleSonu(d, k, i, Math.min(b, i + 1)) === i) return i;
  return sinir > 0 ? sinir : -1;
}

/** Hükümden çıkarılan ya da hükme yazılan metnin adı: ardında bunlardan biri gelen tırnak, biçimi ne olursa olsun kapanıştır ("… '' ibaresinin", "… “ sözlerinin"). */
const ALINTI_ADI = "\\s?(?:ibare|cümle|sözcü|sözler|kelime|ifade|rakam|şeklinde|biçiminde|denil)";
/**
 * Tırnaklar. Tek tırnak, ardında alıntı adı varsa kapanış, önünde boşluk ya da noktalama varsa (ve bir ekin kesmesi değilse: "... 'ın") açılıştır; öbürleri kesme işaretidir.
 */
const TIRNAK = new RegExp(
  `["“”«»()]|['‘’]{2}|['’](?=${ALINTI_ADI})|(?<=[\\s(:;,–-])['‘’](?!(?:[ny]?[ıiuü]n?|[ny]?[ae]|[dt][ae](?:n|ki)?|y?l[ae])(?![a-zA-ZÀ-ɏ]))`,
  "gu",
);
const ALINTI_ADI_BASTA = new RegExp(`^${ALINTI_ADI}`, "u");
const TIRNAK_IZLEYEN = /^\s?(?:cümle|ibare|söz|fıkra|bend|bent|paragraf|şeklinde|biçiminde|denil|yazıl|kelime|ifade|rakam|hüküm|hükmed|hükmol|gerekçe|eklen|olarak|deyi|bölüm|kısı?m|dair|ilişkin|karar)/u;
/** İki tırnaklı parça tek bir "ibaresinin" sözüne bağlı: “A” VE “B” şeklindeki ibarelerin; “A”, ÜÇÜNCÜ FIKRASINA “B” ibaresinin. */
const TIRNAK_ZINCIRI = /^\s?(?:,|ve\s|ile\s)[^.;\n]{0,60}$/u;

/** Açılışı bulunmayan kapanış en çok bu kadar geriye uzanır; oylama sözünü (ondan öncesi başka bir kalemdir) ve hüküm başlığını (`enAz`) aşmaz. */
const ALINTI_GERI = 250;
/** Tek tırnaklı alıntı en çok bu kadar uzundur (ölçülen en uzunu 1.961): daha uzaktaki açılış başka bir alıntınındır, kapanışı kesme işareti sanılmıştır. */
const TEK_TIRNAK_AZAMI = 2_000;
const OYLAMA_SOZU = /oy\s?-?\s?(?:birli[ğg]i|çokluğu)[a-zA-ZÀ-ɏ]*/gu;
function alintiBasi(k: string, i: number, enAz: number): number {
  const bas = Math.max(enAz, i - ALINTI_GERI);
  const dilim = k.slice(bas, i);
  if (!dilim.includes("oy")) return bas; // tırnak yığınında binlerce kez sorulur
  const oylama = [...dilim.matchAll(OYLAMA_SOZU)].at(-1);
  return oylama === undefined ? bas : bas + oylama.index + oylama[0].length;
}

/** Tırnak kapanış mı? Biçim (“ ”) yalnız ipucudur: kaynak aynı işareti iki uçta da kullanır; belirsizde açık bir tırnağın olup olmadığına bakılır. */
function tirnakKapanir(k: string, isaret: string, i: number, e: number, acik: boolean): boolean {
  const once = i === 0 ? 32 : k.charCodeAt(i - 1);
  const sonra = e >= k.length ? 32 : k.charCodeAt(e);
  const onuBos = boslukMu(once) || k[i - 1] === "(";
  const adli = ALINTI_ADI_BASTA.test(k.slice(e, e + 12));
  if (isaret === "”" || isaret === "»") return acik || adli || !onuBos || boslukMu(sonra);
  if (isaret === "“" || isaret === "«") return acik && (adli || (!onuBos && !harfMi(sonra) && !(sonra >= 48 && sonra <= 57)));
  if (onuBos) return boslukMu(sonra) ? acik || adli : acik && adli;
  return acik || !(harfMi(sonra) || (sonra >= 48 && sonra <= 57) || once === 58 || once === 59);
}

/**
 * Ardında "cümlesinin/ibaresinin/şeklinde …" gelen tırnak içi parçalar (sıralı ve ayrık): alıntılanan, hükümden çıkarılan ya da hükme yazılan metin kararın hükmü değildir.
 * Ardında böyle bir söz bulunmayan tırnak alıntı SAYILMAZ: istinaf dairesi yeni hükmünü de tırnakla yazar ("… KALDIRILMASINA, "Davanın reddine, …"").
 */
function alintilar(k: string, basliklar: readonly Baslik[]): [number, number][] {
  const c: [number, number][] = [];
  /** Alıntı sayılmamış son tırnaklı parçalar: zincirin sonundaki parça alıntıysa onlar da alıntıdır. */
  let bekleyen: [number, number][] = [];
  let acilis = -1;
  let tekAcilis = -1;
  let siradakiBaslik = 0;
  const parantezler: number[] = [];
  for (const m of k.matchAll(TIRNAK)) {
    const i = m.index;
    const e = i + m[0].length;
    while (siradakiBaslik < basliklar.length && basliklar[siradakiBaslik]!.son <= i) siradakiBaslik++;
    if (m[0] === "(") { parantezler.push(i); continue; }
    if (m[0] === ")") {
      const parantez = parantezler.pop();
      if (parantez !== undefined && /^\s?(?:cümle|ibare|sözcü|kelime|ifade|rakam)/u.test(k.slice(e, e + 12))) c.push([parantez, e]);
      continue;
    }
    const tek = /^['‘’]$/.test(m[0]);
    if (tek ? !ALINTI_ADI_BASTA.test(k.slice(e, e + 12)) : !tirnakKapanir(k, m[0], i, e, acilis >= 0)) {
      if (tek) tekAcilis = i;
      else acilis = i;
      continue;
    }
    if (tek && tekAcilis >= 0 && i - tekAcilis <= TEK_TIRNAK_AZAMI) {
      c.push([tekAcilis, e]);
      tekAcilis = -1;
      continue;
    }
    const parca: [number, number] = [acilis >= 0 ? acilis : alintiBasi(k, i, basliklar[siradakiBaslik - 1]?.son ?? 0), e];
    if (bekleyen.length > 0 && !(parca[0] - bekleyen.at(-1)![1] <= 64 && TIRNAK_ZINCIRI.test(k.slice(bekleyen.at(-1)![1], parca[0])))) bekleyen = [];
    if (TIRNAK_IZLEYEN.test(k.slice(e, e + 14))) {
      c.push(...bekleyen, parca);
      bekleyen = [];
    } else if (acilis >= 0) bekleyen.push(parca);
    acilis = -1;
  }
  return ayrikla(c);
}

type Aralik = [number, number];
/** Aralıkları sıralar, kesişenleri birleştirir. */
function ayrikla(c: readonly (readonly [number, number])[]): Aralik[] {
  const ayrik: Aralik[] = [];
  for (const x of [...c].sort((a, b) => a[0] - b[0])) {
    const onceki = ayrik.at(-1);
    if (onceki !== undefined && x[0] <= onceki[1]) onceki[1] = Math.max(onceki[1], x[1]);
    else ayrik.push([x[0], x[1]]);
  }
  return ayrik;
}

/** Kapanan parantezlerin en dıştakileri: sıralı ve ayrık aralıklar. */
function parantezAraliklari(k: string, bas: number): [number, number][] {
  const c: [number, number][] = [];
  const acik: number[] = [];
  for (let i = bas; i < k.length; i++) {
    const h = k.charCodeAt(i);
    if (h === 40) acik.push(i);
    else if (h === 41 && acik.length > 0) {
      const p = acik.pop()!;
      while (c.length > 0 && c.at(-1)![0] > p) c.pop(); // içtekiler dıştakinin parçasıdır
      c.push([p, i + 1]);
    }
  }
  return c;
}

// --- başkasının sözü --------------------------------------------------------------------------------------------------------

/** Üyenin oyunun öznesi: cümleciğin başında, ardında ad ("…, Üye A.B.'nin", "(Başkan C.D. ile", "Üyeler ..."). "Üye olduğunun tespitine" özne değildir. */
const UYE_OZNESI = /(?:^|[,;.:(\n]|\s(?:ve|ile))\s?((?:sayın\s|muhalif\s)?(?:yargıtay\s)?(?:üye(?:ler(?:den|imizden)?)?|başkan(?:\s?vekili)?)\s)(?!olma|olan|olduğ)/gu;
const UYE_OYU = /(?:karşı|aykırı|azlık)\s?oy[a-zA-ZÀ-ɏ]*|muhalefet[a-zA-ZÀ-ɏ]*|oy\s(?:ver|kullan)[a-zA-ZÀ-ɏ]*|(?:görüşü|düşüncesi)(?:nde|yle|ne|\sile)[a-zA-ZÀ-ɏ]*|katılma(?:mış|yan|dı)[a-zA-ZÀ-ɏ]*/gu;
/** "(Karşı oy: Üye A.B., hükmün BOZULMASINA)", "(Üye A.B. … görüşündedir)": bütünüyle üyenin sözüdür. */
const UYE_PARANTEZI = /^\(\s?(?:karşı\s?(?:oy|görüş|düşünce)|muhalif|(?:sayın\s)?(?:üye(?:ler)?|başkan(?:\s?vekili)?)\s(?!olma|olan|olduğ))/u;
/** Üyenin adı özgün metinde böyle başlar; sıradan "üye seçiminin" küçük harfle. */
const AD_BASI = /[\p{Lu}.…(]/u;
/**
 * Oyun sahibinin hemen önündeki öbür üye: "Başkan C.D. ile " + "Üye E.F.'nin karşı oyları". Zincir üye üye geriye yürünür (`uyelerinBasi`): bütün zinciri okuyan tek kalıp aynı diziyi
 * onlarca biçimde bölüyordu (oy başına 11 ms).
 */
const UYE_UNVANLI = "(?:sayın\\s)?(?:yargıtay\\s)?(?:üye(?:ler(?:den)?)?|başkan(?:\\s?vekili)?)\\s(?!olma|olan|olduğ)";
const ONCEKI_UYE = new RegExp(`(${UYE_UNVANLI})(?:(?!\\s(?:ve|ile)\\s${UYE_UNVANLI})[^,;\\n]){1,40}?(?:,|\\sve|\\sile)\\s$`, "u");
const ONCEKI_UYE_AZAMI = 6;
/** Tamlayan hâlindeki üye de oy sahibidir: "Üye A.B.'nin … yapılmasına, Üye C.D.'nin … yönelen karşı oyları". "Üye A.B. tarafından hazırlanan rapor" değildir. */
const UYENIN = /^(?:[a-zA-ZÀ-ɏ]+\s){1,3}[^,;\n]{0,60}?n?[ıiuü]n\s(?!rapor|açıkla|katıl)/u;
/** Sözün baştaki tümü büyük harfli bölümü. */
const BUYUK_BOLUM = /^[^a-zçğıöşüâîû]*/u;
const OYLAMA_ARDI = /^(?:\s(?:ve|ile)){0,2}\s?oy\s?-?\s?(?:birli[ğg]i|çokluğu)[a-zA-ZÀ-ɏ]*(?:\sile)?[\s,;:.]*/u;
/** İçeriği yazılmış karşı oy ya da ayrı gerekçe: "… yolundaki karşıoyuyla", "… dair karşı oyları", "… yolundaki görüşü ile ve oybirliği ile". */
const ICERIKLI_KARSI_OY =
  /(?:ilişkin|dair|yönelik|yönelen|(?:yolunda|yönünde|şeklinde|biçiminde|görüşünde|düşüncesinde)(?:ki)?)[\s)"”'’]{1,3}(?:(?:((?:karşı|aykırı|azlık|azınlık)\s?oy|muhalefet(?=(?:iyle|i)?(?:[,;]|\s(?:ve|ile|şerh|oy))))|(?:değişik|farklı|ayrı|ek)\sgerekçe)[a-zA-ZÀ-ɏ]*|görüşü(?:yle|\sile)(?=\sve\soy))/gu;
/** Tamlayan hâlindeki özel ad: "Örnek'in", "A.B.'nin", "...'ın"; kesme işareti kaynakta düşmüş olabilir ("Örnek in"). */
const TAMLAYAN_AD = /(?<![a-zA-ZÀ-ɏ\d.…'’])[a-zA-ZÀ-ɏ.…]{1,40}['’\s]n?[ıiuü]n(?![a-zA-ZÀ-ɏ])/gu;
const KURUM_ADI = /(?:kanunu?|yasası?|anayasa|meclisi|bakanlığı|başkanlığı|mahkemesi|dairesi|kurulu|kurumu|müdürlüğü|savcılığı|idaresi|belediyesi|üniversitesi|partisi|şirketi|bankası|kooperatifi|ortaklığı|derneği|vakfı|sendikası|a\.ş\.|şti\.)['’\s]/u;
const AD_SOZCUGU = /^(?:\p{Lu}\p{L}*\.?|(?:\p{Lu}\.){1,3}\p{L}*|\.{2,}|…)$/u;
const UYE_UNVANI = /(?<![a-zA-ZÀ-ɏ])(?:sayın\s)?(?:yargıtay\s)?(?:üye(?:ler(?:den)?)?|başkan(?:\s?vekili)?)\s$/u;
const TARAF_SOZU = /^(?:sanık|davacı|davalı|katılan|müdahil|hükümlü|başvurucu|borçlu|alacaklı|müşteki|mağdur|ş[iı]k[aâ]yetçi|vekil|müdafi)/u;
/** Ad dizisinde geriye bakılan en çok sözcük (on beş üye, üçer sözcük ve bağlaçlar). */
const AD_DIZISI_AZAMI = 60;
/** Tebliğnamedeki istem: "tebliğnamesinde hükmün BOZULMASINA, … ilişkin düşüncesine katılınmamıştır", "Tebliğnamede … BOZULMASINA, … istenmiştir". */
const TEBLIGNAME_ISTEMI =
  /tebliğname(?:de|sinde)\s(?![^,;.\n]{0,120}(?:üzere|gibi|uygun|aykırı|farklı|doğrultu|neden|sebep))[^,;.\n]{0,120}?(?:onan|bozul|redd|kab[uü]l|düzeltil|beraa?t|düşme)[a-zA-ZÀ-ɏ]{0,12}n[ae](?=\s?[,;])/gu;
const GORUS_SONU = /(?:düşünce|görüş|mütalaa|istem|iste[ğk]|tale[bp]|öneri)[a-zA-ZÀ-ɏ]{0,12}\s(?:[a-zA-ZÀ-ɏ]{1,20}\s){0,2}(?:katıl|iştirak|uyul|itibar|benimsen|bildir|belirt)|isten(?:m|e|di)|talep\s(?:ed|olun)|düşünül|bildiril|belirtil|öneril/gu;
/** "Savcının düşüncesi: …", "DANIŞTAY SAVCISI …'NIN DÜŞÜNCESİ :⏎…"; "Tetkik Hâkiminin açıklamaları dinlendikten sonra gereği görüşüldü:" mahkemenin kendi sözünü açar. */
const GORUS_ETIKETI = /(?:düşünce|görüş(?!ül)|mütalaa)[a-zA-ZÀ-ɏ]{0,12}\s?:/gu;
const GORUS_SAHIBI = /savcı|h[aâ]kimi|raportör|tebliğname|^\s*$/u;
const GORUS_BITISI = /\n|türk\smilleti|(?:hüküm|karar)\sveren|gereği\s?(?:düşün|görüş|konuş)/u;
const GORUS_PENCERESI = 600;
const ETIKET_AZAMI = 140;
/**
 * Özneli numaralı liste: "Bölge adliye mahkemesince;⏎1- …", "Davacı vekili; 1- …". Anlatı kapanışına ("… karar verilmiştir", "… talep etmiştir") kadar bütünüyle o öznenindir; fiilinin
 * büyük harfle yazılmış olması bunu değiştirmez. Kararın kendisi "Dairemizce", "Mahkememizce" der ve "karar verildi" diye biter.
 */
const OZNELI_LISTE = /(?:mahkeme(?:sin)?ce|dairesince|kararı(?:yla|\sile)|vekil(?:i|leri)|müdafi+(?:leri)?)\s?[;:]\s?\(?[1a]\s?[-.)–/]/gu;
const LISTE_SONU = /(?:karar\s?ver|hükmed|hükmol|hüküm\skurul)[a-zçğıöşü]{0,4}m[iıuü]ş(?:t[iıuü]r)?|karar\sverilmesini/gu;
const LISTE_PENCERESI = 4_000;

/**
 * `SON` sözlerinden geriye, en yakın başa kadar olan parçalar; arada cümle sonu varsa ya da baş `pencere`den uzaksa parça yoktur. `baslar` sıralıdır; `surer`: önceki baş da bu parçanındır.
 */
function sozParcalari(d: string, k: string, baslar: readonly number[], SON: RegExp, pencere: number, surer: (bas: number) => boolean = () => false): Aralik[] {
  const c: Aralik[] = [];
  if (baslar.length === 0) return c; // çoğu kararda: bitiş kalıbı bütün pencerede boşuna aranmasın
  let sirada = 0;
  for (const m of k.matchAll(SON)) {
    while (sirada < baslar.length && baslar[sirada]! < m.index) sirada++;
    const enAz = c.at(-1)?.[1] ?? 0;
    let j = sirada - 1;
    if (j < 0 || baslar[j]! < enAz || m.index - baslar[j]! > pencere || cumleSonu(d, k, baslar[j]!, m.index) >= 0) continue;
    while (j > 0 && baslar[j - 1]! >= enAz && m.index - baslar[j - 1]! <= pencere && surer(baslar[j - 1]!)) j--;
    const son = m.index + m[0].length;
    c.push([baslar[j]!, son + (OYLAMA_ARDI.exec(k.slice(son, son + 40))?.[0].length ?? 0)]);
  }
  return c;
}

/**
 * Cümleciğin başında "Üye …" diye yazılmayan muhaliflerin ilk adının yeri (Anayasa Mahkemesinin eski yazımı): "Ayşe B. ile Can D.'nin (…) yolundaki karşıoylarıyla". Sahip, `son`daki karşı
 * oydan önceki en yakın kişi adıdır: önünde unvan ya da başka ad sözcüğü olan, baş harfleriyle yazılmış ya da silinmiş ad. Bulunamıyorsa ya da ad bir tarafınsa -1.
 */
function unvansizMuhalif(d: string, k: string, enAz: number, son: number): number {
  for (const m of [...k.slice(enAz, son).matchAll(TAMLAYAN_AD)].reverse()) {
    if (KURUM_ADI.test(m[0])) continue;
    let bas = enAz + m.index;
    let kisi = /^(?:\.\.|…|[a-zA-ZÀ-ɏ]\.)/u.test(m[0]);
    for (let n = 0, i = bas; n < AD_DIZISI_AZAMI; n++) {
      const unvan = UYE_UNVANI.exec(k.slice(Math.max(enAz, i - 40), i));
      if (unvan !== null) {
        i = bas = i - unvan[0].length;
        kisi = true;
        continue;
      }
      let e = i;
      while (e > enAz && boslukMu(k.charCodeAt(e - 1))) e--;
      if (k[e - 1] === ",") e--;
      let s = e;
      while (s > enAz && !boslukMu(k.charCodeAt(s - 1)) && !",;:()".includes(k[s - 1]!)) s--;
      const soz = k.slice(s, e);
      if (TARAF_SOZU.test(soz)) return -1;
      if (soz !== "ve" && soz !== "ile") {
        if (!AD_SOZCUGU.test(d.slice(s, e)) || SOZLUK.has(soz) || ADLASMA.test(soz)) break;
        bas = s;
        kisi = true;
      }
      i = s;
    }
    if (kisi) return bas;
  }
  return -1;
}

/** `a`da başlayan oy sahibinin, önündeki üyelerle birlikte başı. "Üye seçiminin iptaline, " üye değil kararın hükmüdür: üyenin adı büyük harfle başlar, içinde hüküm fiili geçmez. */
function uyelerinBasi(d: string, k: string, a: number): number {
  for (let n = 0; n < ONCEKI_UYE_AZAMI; n++) {
    const m = ONCEKI_UYE.exec(k.slice(Math.max(0, a - 80), a));
    if (m === null) break;
    const bas = a - m[0].length;
    if (!AD_BASI.test(d[bas + m[1]!.length]!) || fiilleriBul(d, k, bas, a, false).length > 0) break;
    a = bas;
  }
  return a;
}

/** Kalemi bitiren ayırıcı: `;`, satır sonu, cümle sonu. */
const KALEM_AYRACI = /[;\n]|\.\s(?=[a-zA-ZÀ-ɏ])/gu;

/**
 * Sahibi yazılmamış karşı oyun ("…, davanın kabulü yönündeki KARŞI OY ve oyçokluğuyla") başı: kendi cümleciği. `[enAz, i)` taranır, `son` kaydın sonudur. `null`: karşı oy önündeki hükmü de
 * istiyor olabilir ("davanın kabulüne, alacağın tahsiline dair karşı oyla, hükmün bozulmasına"); karşı oyun ardında başka hüküm yoksa önündeki tek hüküm kararındır.
 */
function sahipsizOyunBasi(d: string, k: string, enAz: number, i: number, son: number): number | null {
  const kalem = [...k.slice(enAz, i).matchAll(KALEM_AYRACI)].at(-1);
  const kalemBasi = kalem === undefined ? enAz : enAz + kalem.index + kalem[0].length;
  const bas = kalemBasi + k.slice(kalemBasi, i).lastIndexOf(",") + 1; // virgülsüz metinde `k.lastIndexOf` her kayıtta pencerenin başına kadar tarardı
  if (fiilleriBul(d, k, bas, i, false).length === 0) return bas; // "davanın kabulü yönündeki", "ret gerektiği yolundaki": önündeki "-ine" dizisinin parçası olamaz
  const onceki = fiilleriBul(d, k, kalemBasi, bas, false).length;
  const ardi = k.slice(son, son + 200).split(KALEM_AYRACI, 1)[0]!;
  return onceki > 1 || (onceki === 1 && ardi.search(DATIF) >= 0) ? null : bas;
}

/** Başkasının sözü bir karşı oy kaydıyla bitiyor. */
const OYLAMALI = /(?:karşı|aykırı|azlık|azınlık)\s?oy|muhalefet/u;

/**
 * Kararın metninde başkasının ağzından yazılan parçalar: üyenin oyu, tebliğnamedeki ve savcı düşüncesindeki istem. İçlerindeki fiil kararın hükmü değildir, metinleri kaleme girmez.
 * `null`: bir hükmün kararın mı, üyenin mi olduğu belli değil. Tümü büyük harfli yazımda "ÜYE SEÇİMİNİN İPTALİNE" (hüküm) ile "ÜYE AYŞE ÖRNEK … BOZULMASINA" (oy) ayrılmaz.
 */
function baskasininSozu(d: string, k: string, parantezler: readonly Aralik[]): Aralik[] | null {
  const adli = [...k.matchAll(UYE_OZNESI)].filter((m) => AD_BASI.test(d[m.index + m[0].length] ?? ""));
  const oylar = sozParcalari(d, k, adli.map((m) => m.index + m[0].length - m[1]!.length), UYE_OYU, OY_KAYDI_PENCERESI, (i) => UYENIN.test(k.slice(i, i + 100)));
  if (oylar.some(([a, b]) => fiilleriBul(d, k, a, a + BUYUK_BOLUM.exec(d.slice(a, b))![0].length, false).length > 0)) return null;
  const istemler = new Map([...k.matchAll(TEBLIGNAME_ISTEMI)].map((m) => [m.index + m[0].length, m.index]));
  const c: Aralik[] = [
    ...oylar.map(([a, b]): Aralik => [uyelerinBasi(d, k, a), b]),
    ...parantezler.filter((p) => UYE_PARANTEZI.test(k.slice(p[0], p[0] + 40))),
    ...sozParcalari(d, k, [...istemler.keys()], GORUS_SONU, GORUS_PENCERESI).map(([a, b]): Aralik => [istemler.get(a)!, b]),
    ...sozParcalari(d, k, [...k.matchAll(OZNELI_LISTE)].map((m) => m.index), LISTE_SONU, LISTE_PENCERESI),
  ];
  let onceki = 0; // pencereler ayrıktır: toplam tarama doğrusaldır
  let q = 0;
  for (const m of k.matchAll(ICERIKLI_KARSI_OY)) {
    const son = m.index + m[0].length;
    while (q < oylar.length && oylar[q]![1] <= m.index) q++;
    if ((oylar[q]?.[0] ?? son) > m.index) {
      const enAz = Math.max(onceki, m.index - OY_KAYDI_PENCERESI);
      const oySonu = son + (OYLAMA_ARDI.exec(k.slice(son, son + 40))?.[0].length ?? 0);
      const bas = unvansizMuhalif(d, k, enAz, m.index);
      if (bas >= 0 && cumleSonu(d, k, bas, m.index) < 0 && !MADDE_BASI.test(k.slice(bas, m.index))) c.push([bas, oySonu]);
      else if (m[1] !== undefined) {
        const sahipsiz = sahipsizOyunBasi(d, k, enAz, m.index, oySonu);
        if (sahipsiz === null) return null;
        c.push([sahipsiz, oySonu]);
      }
    }
    onceki = son;
  }
  for (const m of k.matchAll(GORUS_ETIKETI)) {
    const once = k.slice(Math.max(0, m.index - ETIKET_AZAMI), m.index);
    const bas = once.lastIndexOf("\n") + 1;
    if ((bas === 0 && m.index > ETIKET_AZAMI) || once.includes(":", bas) || !GORUS_SAHIBI.test(once.slice(bas))) continue;
    const son = m.index + m[0].length;
    const metni = son + /^\s*/u.exec(k.slice(son, son + 8))![0].length; // etiketin metni alt satırda olabilir
    const bitis = GORUS_BITISI.exec(k.slice(metni, metni + 4_000));
    if (bitis !== null) c.push([m.index - once.length + bas, metni + bitis.index]);
  }
  return ayrikla(c);
}

// --- kendi hükmü mü? --------------------------------------------------------------------------------------------------------

const YER_YOK = /^(?:(?:şimdilik|ayrıca|bu\saşamada|şu\saşamada)\s)?(?:yer|mahal|hacet|lüzum|gerek|ihtiyaç)\s?(?:ol|bulun|gör|kal)m[ae]/u;
/**
 * Kendisinden önceki bütün diziyi yöneten sözcükler: "X'in reddine, Y'nin tahsiline KARAR verilmiş / GÖRE / RAĞMEN". "karar kesinleştiğinde …", "karar tarihinden itibaren …",
 * "karar düzeltme harcının …" ise virgülü düşmüş yeni kalemin başıdır.
 */
const LISTE_YONETEN = /^(?:göre|rağmen|rağman|karşın|nazaran|binaen|istinaden|karar(?!\s(?:kesinleş|tarih|düzeltme))|hükmed|hükmol|hüküm|gerek(?!li)|şeklinde|yolunda|yönünde|bakılmaksızın|kanaat|sebebiyet|neden|sebep|imkan|imkân|olanak|karşı|itiraz)/u;
/**
 * Fiille arasına satır sonu düşse de onu yöneten sözler: "iptaline⏎KARAR VERİLMESİ talebiyle", "olduğuna⏎GÖRE" (arşiv metninde satır sonu cümlenin ortasına da düşer). Yeni bir kalemi
 * başlatabilen sözler ("kararın …", "itirazın …", "gerekçeli …") burada yoktur.
 */
const SATIR_ASAN = /^(?:karar\s?ver|hükmed|hükmol|gerek(?:ir|ti|me)|kanaat|(?:göre|rağm[ae]n|karşın|nazaran|binaen|istinaden|şeklinde|yolunda|yönünde)(?![a-zA-ZÀ-ɏ]))/u;
const TALEP_KARARI = /^karar\s?verilmesi\s(?:tal[ea][bp]|istem|iste[ğk])/u;
/** Yöneten söz kararın kendi hükmüyse dizi de onundur: "davanın açılmamış sayılmasına KARAR VERİLMESİNE", "… sayılacağına KARAR VERİLECEĞİNİN ihtarına". */
const KENDI_KARARI = /^karar\sverile?(?:mesine|ceğinin)(?![a-zA-ZÀ-ɏ])/u;
/** Yalnız kendisini niteleyen izleyenler: "8. maddesi uyarınca uygulanmasına DEVAM edilen". */
const TEK_YONETEN = /^(?:bağlı|konu|değer|engel|esas|yol\s|mahkum|mahkûm|veya|ya da|kadar|dayan|yetkili|müteakip|yeter|yönel|ilgili|dayalı|işaret|muvafakat|hak|rıza|izin|teşebbüs|yardım|zorunlu|yarar|ait|kabul|onay|başla|çalış|devam|mahal|hacet|lüzum|başvur|sonuc|ilave|özgü|has\s|maruz|uygun|aykırı|izafe|matuf|tabi|bakarak|iddia|ibaresi|cümlesi|sözcü|ifade|hususu|şartı|koşulu|talebi|istemi)/u;
/** Virgülü düşmüş yeni cümlecik: "… onanmasına temyiz giderlerinin … bırakılmasına". */
const YENI_CUMLECIK = /^(?:karar\s(?:kesinleş|tarih|düzeltme)|temyiz|yargılama|dosyanın|bu karar|kararın|peşin|aşağıda|harc|harç|davacı|davalı|sanık|hükmün|vekalet|vekâlet|\d)/u;
const ANLATI_KARARI = /^karar\s?ver(?:il(?:miş|en|mesi|di(?!ğ))|miş|en)/u;
const KANUN_YOLU_FIILI = /^(?:onan|onama|bozul|düzeltil)/u;
/** Kalem etiketi: satır, virgülsüz olarak "… yönünden" ile biter. */
const ETIKET_SONU = /^[^,;\n]{1,120}(?:yönünden|bakımından|incelenmesinde|incelemesinde|gelince|hakkında)\s?[:;]?(?:\n|$)/u;
const NITELEYEN = /^(?:ilişkin(?:dir)?|ilişin|dair|yönelik(?:tir)?|mütedair|mutazammın)(?![a-zA-ZÀ-ɏ])/u;
/** "… temyiz incelemesine tabi olmadığına, ilişkin düzenlemeler ile": araya düşmüş virgül. */
const VIRGULLU_NITELEYEN = /^,\s?(?:ilişkin|yönelik)\s(?:düzenleme|hüküm|hükm|kural|iddia|karar|tal[ea][bp]|itiraz|temyiz|istinaf|uyuşmazlı)/u;
/** "… ilişkin talep hakkında KARAR VERİLMESİNE YER OLMADIĞINA"daki "karar" dizinin nitelediği ad değil, izleyen fiilin parçasıdır. */
const YER_OLMAYAN = "(?:ver|kur|tesis)[a-zçğıöşü]{2,8}\\s(?:yer|mahal|gerek)";
const KARARI_NITELER = new RegExp(`^[a-zA-ZÀ-ɏ]+[\\s,;:]+(?:[^,;.\\n]{0,60}?\\s)?(?!(?:(?:karar|hüküm)\\s)?${YER_OLMAYAN})(?:karar|hüküm|hükm|il[aâ]m|verilen|kurulan|tesis)`, "u");
/** Eş yapı: "A'ya, B'ye İLİŞKİN …" ya da "A'ya ve B'ye YÖNELİK …": niteleyen yalnız son fiili değil bütün diziyi yönetir. */
const ES_AYRAC = /^[\s)"”'’]*(?:,|(?:ve|veya|ya da|ile|kısmen)\s)[^;\n]*$/u;
/** "… başvurusunun kabulü ile": bağlaç fiilin kendisindedir. */
const ES_ILE = /^[^;\n]*$/u;
const NITELENEN_KARAR = new RegExp(`(?:karar|hüküm)(?!\\s(?:$|${YER_OLMAYAN}))|hükm|il[aâ]m|(?<![a-zA-ZÀ-ɏ])kısı?m`, "u"); // "$": izleyen fiil "verilmesine"
/** Kanun yolu istemi üzerine verilen hüküm, yanındaki niteleme dizisine değil bu karara aittir: "temyiz isteminin kabulüne, davanın reddine ilişkin kararın BOZULMASINA". */
const KANUN_YOLU_ISTEMI = /(temyiz|düzeltme|istinaf|itiraz)[a-zA-ZÀ-ɏ]*\s(?:(?:istem|istek|isteğ|tal[ea][bp]|başvuru|itiraz|dilekçe)[a-zA-ZÀ-ɏ]*)[^,;\n]{0,80}$/u;
const KARARIN_ALTI = /temyiz|bölge\s(?:idare|adliye)/u;
const SAV = /[dt][ıiuü][ğk][ıiuü]n[ae]$/u;
/** Bir tarafın sözünün ya da dava konusu edilen işlemin adı. */
const SOZ_ADI = "(?:tal[ea][bp]|istem|iste[ğk]|iddia|itiraz|savunma|ş[iı]k[aâ]yet|başvuru|dilekçe|dava|işlem(?!iş))"; // "İŞLEMİŞ faiz" işlem değildir
/**
 * Niteleme dizisinin bağlandığı ad ve önündeki en çok iki söz: tamlayan hâlindeki her ad ("… tesciline ilişkin DAVASININ", "… işletilmesine ilişkin icra EMRİNİN"; 1. küme) ya da her hâliyle
 * bir söz veya işlem ("… kapatılmasına ilişkin İSTEM yönünden", "… İŞLEMDE hukuka uyarlık bulunmadığından"). İşlemin önündeki kurum adı uzun olabilir (2. küme). Şunlar ilk fiili diziye
 * katmaz: artan talep ("alacağın tahsiline, … ilişkin FAZLA istemin reddine"), gerekçe ("… dair delil BULUNMADIĞINDAN talebin reddine") ve mevzuat adı ("… Hizmetlerinin Yürütülmesine
 * Dair YÖNETMELİĞİN 207. maddesi": sayılsaydı 10 doğru özet susardı).
 */
const MEVZUAT_ADI = "yönetmeli|kanun|yasa|tebliğ|tüzü|genelge|yönerge";
const BAGLI_AD_DEGIL = `(?!fazla|sair|diğer|öteki|kalan|bakiye|${MEVZUAT_ADI}|[a-zA-ZÀ-ɏ]*(?:nd[ae]n|m[ae]kl[ae])\\s)`;
const BAGLI_AD = new RegExp(
  `^[\\s,]*(?:ilişkin|yönelik|dair)\\s(?:(?:${BAGLI_AD_DEGIL}[a-zA-ZÀ-ɏ]+\\s){0,2}(?:(${BAGLI_AD_DEGIL}[a-zA-ZÀ-ɏ]+[ıiuü]n)(?![a-zA-ZÀ-ɏ])|${SOZ_ADI}|görüş)|(?:(?!${MEVZUAT_ADI})[^\\s,;]+\\s){0,12}?(işlem[a-zA-ZÀ-ɏ]*[ıi]n)(?![a-zA-ZÀ-ɏ]))`,
  "u",
);
/**
 * Dizi idari bir işlemin içeriği mi: "davacının başvurusunun reddine, kaydının silinmesine ilişkin İŞLEMİN İPTALİNE"? O zaman fiil kimin, nesnesi söyler: yargısalsa ("Mahkeme KARARININ
 * kaldırılmasına, … ilişkin işlemin iptaline") kararın kendi hükmü, değilse ("İmar PLANININ onanmasına") işlemin içeriğidir.
 */
const IDARI_ISLEM =
  /^[\s,]*(?:ilişkin|yönelik|dair)\s(?:[^\s,;]+\s){0,12}?(?:işlem(?!iş)[a-zA-ZÀ-ɏ]|ödeme\semr|ihbarname|tarhiyat|(?<!(?:daireleri|genel)\s)(?:kurul|encümen|komisyon|meclis)[a-zA-ZÀ-ɏ]*\skarar)/u;
/**
 * Fiilin nesnesi, fiilden önceki son tamlayandır: "mahkeme kararıyla iade edilen RUHSATININ kaldırılmasına"; 1. küme: kendiliğinden yargısal ad. Şunlar nesne değildir (20.896 kararda nesneyle
 * fiilin arasına girenler sayıldı): yasa adı ve kesme işaretli ad ("HMK'nın 114. maddesi uyarınca"), ardından madde numarası gelen ad ("Sözleşmenin 7. maddesi"), bütünün parçası ("DAVANIN
 * tazminata ilişkin kısmının"), tamlayana benzeyen söz ("incelenmeksizin", "kesin", "uygun", "için").
 */
const YARGI_ADI = "dava(?!cı|lı)|temyiz|istinaf|hükm|hüküm(?!lü)|il[aâ]m";
const NESNELER = new RegExp(
  `(?<![a-zA-ZÀ-ɏ])(?:(${YARGI_ADI})[a-zA-ZÀ-ɏ]*[ıiuü]n|(?!${YARGI_ADI}|${MEVZUAT_ADI}|madde|fıkra|ben[dt]|kısm|bölüm|ilişkin|kesin|bütün|uygun)[a-zA-ZÀ-ɏ]{5,}(?<=[ıiuü]n)(?<!s[ıiuü]z[ıiuü]n)(?!\\s\\(?\\d+(?!\\d|\\ssayılı)))(?![a-zA-ZÀ-ɏ'’])`,
  "gu",
);
/** Mahkemeye yöneltilen istemin niteleyeni: "TEMYİZ isteminin", "YÜRÜTMENİN DURDURULMASINA ilişkin talebin". Yalın "düzeltme", "yardım" ya da "karara" yetmez: onlar idareye de yöneltilir. */
const YARGISAL_ISTEM =
  /(?:(?:temyiz|istinaf|duruşma|müdahale|karar[a-zA-ZÀ-ɏ]*\sdüzelt|yargılamanın\s(?:yenilen|iade)|yürütmenin\sdurdurul|adl[iî]\syardım)[a-zA-ZÀ-ɏ]*(?:\s(?:kanun|yolu|inceleme|başvuru|iste[mğ]|tal[ea][bp]|yapıl|açıl|ilişkin|yönelik)[a-zA-ZÀ-ɏ]*){0,3}|mahkeme[a-zA-ZÀ-ɏ]*\skararına(?:\s(?:karşı|yönelik|yapılan)){0,2}|dava)\s$/u;
/**
 * Kararı veren: mahkeme (1. küme) ya da idarenin bir organı. Karar adıyla arasına yalnız tarih, sayı ve benzeri girer. Yinelenen kümede her belirteç TEK yoldan eşleşir: rakamlı dal virgülü
 * kendisi yutar, isteğe bağlı virgül yalnız sözcük dalındadır (ortak `,?` süreyi her sayıda ikiye katlıyordu).
 */
const KARARI_VEREN =
  /(?:(mahkeme|daire(?:miz|si)|temyiz|istinaf)|kurul|komisyon|encümen|meclis|heyet|müdürlü|başkanlı|bakanlı|valili|idare)[a-zA-ZÀ-ɏ]*(?:\s(?:(?=[^\s;]*\d)[^\s;]+|(?:tarih[a-zA-ZÀ-ɏ]*|gün[a-zA-ZÀ-ɏ]*|ve|sayılı|esas|karar|konu|edilen|verilen),?))*\s$/u;
/** Tamlayan hâlindeki taraf: "davacının", "sanık müdafiinin", "idarenin"; "tebliğnamedeki" de sahip yerine geçer. */
const TALEP_SAHIBI =
  /(?<![a-zA-ZÀ-ɏ])(?:(?:davacı|davalı|başvurucu|katılan|sanı[kğ]|müdahil|alacaklı|borçlu|ş[iı]k[aâ]yetçi|mağdur|müşteki|hükümlü|idare|taraf|vekil|müdafi|(?:baş)?savcı)[a-zA-ZÀ-ɏ]{0,12}?[ıiuü]n|tebliğnamedeki)(?![a-zA-ZÀ-ɏ])/u;
const TALEP_SAHIPLERI = new RegExp(TALEP_SAHIBI, "gu");
/** Dizinin bağlandığı ad bir tarafın sözü ya da işlemidir (iyelik ekiyle): "… tesciline yönelik TALEBİ", "… iptaline ilişkin İŞLEMİNDE". "talebin reddine" iyeliksizdir. */
const SAHIPLI_AD = new RegExp(`^[\\s,]*(?:ilişkin|yönelik|dair)\\s(?:açtığı\\sdava|görüş|düşünce|${SOZ_ADI}(?:l[ea]r)?s?[ıiu](?!n\\s))`, "u");
/** Fiilin nesnesi: ardında "… maddesi uyarınca" gelen tamlayan ("Kanun'un 62. maddesi uyarınca") nesne değildir. */
const FIILIN_NESNESI = /[ıiuü]n\s(?!.*(?:uyarınca|gereğince))/u;
/**
 * Tarafla fiilin arasında bunlardan biri varsa fiil tarafın kendi istemine ("davacının TEMYİZ İSTEMİNİN reddine") ya da ondan sonraki cümleciğe ("itirazı YERİNDE görülmekle hükmün …")
 * aittir. İyeliksiz ad tarafa bağlanmaz: "davalının, DAVANIN reddine, … yönelik savunmasına itibar edilmeyerek".
 */
const SAHIBIN_ISTEMI =
  /(?:temyiz|istinaf|itiraz|istem|iste[ğk]|tal[ea][bp]|başvuru|dilekçe|dava(?!cı|lı))(?!(?:l[ae]r)?n?[ıiu]n\s)|düşünce|görüş|yerinde|görül|üzerin|neden|sebe[bp]|ilişkin|dair|yönelik|[dt][ıiuü]ğ[ıiuü]nd[ae]n/u;
/** Dizi, başında yazılı bir tarafın sözü olabilir mi: "DAVACININ tapu KAYDININ iptaline, taşınmazın tesciline yönelik TALEBİ yerinde görülmediğinden, …"? */
const sahibiBasta = (c: string): boolean =>
  [...c.matchAll(TALEP_SAHIPLERI)].some((m) => {
    const ara = c.slice(m.index + m[0].length);
    return FIILIN_NESNESI.test(ara) && !SAHIBIN_ISTEMI.test(ara);
  });
/**
 * Talebin sahibi iki fiilin arasında mı: "itirazın iptaline, DAVACININ fazlanın tahsiline ilişkin talebinin reddine"? O zaman baştaki fiil kararın hükmüdür. "…, sanığın beraatine yönelik
 * başvurunun"daki taraf ise ikinci fiilin öznesidir: ardında başka bir nesne ya da virgül yoktur.
 */
const sahibiArada = (ara: string): boolean => {
  const m = TALEP_SAHIBI.exec(ara);
  return m !== null && /^,|(?<!iç)[ıiuü]n\s/u.test(ara.slice(m.index + m[0].length));
};
const YARGILAMA_HUKMU = /^(?:onan|onama|bozul|redd|redl|kabu|kabü|görevsiz|yetkisiz|birleştir|düşme|gönderil|tevdi|çevril)/u;
/** `x`in nesnesi yargısal mı: "DAVANIN reddine", "TEMYİZ İSTEMİNİN kabulüne", "Mahkeme KARARININ kaldırılmasına", "dosyanın görevli MAHKEMEYE gönderilmesine"? `once`: fiilden önceki metin. */
const nesnesiYargisal = (x: Fiil, once: string): boolean => {
  if (/(?:mahkeme|daire(?:miz|si))[a-zA-ZÀ-ɏ]*e\s$/u.test(once)) return true;
  const nesne = [...once.matchAll(NESNELER)].at(-1);
  if (nesne === undefined) return false;
  const niteleyen = once.slice(0, nesne.index);
  if (nesne[1] !== undefined || (x.soz.startsWith("kabul") && /^ş[iı]k[aâ]yetin$/u.test(nesne[0]))) return true;
  if (/^(?:istem|iste[ğk]|tal[ea][bp]|başvuru|itiraz|dilekçe)/u.test(nesne[0])) return YARGISAL_ISTEM.test(niteleyen);
  if (nesne[0].startsWith("mahkeme")) return /^(?:görevsiz|yetkisiz)/u.test(x.soz);
  if (!nesne[0].startsWith("karar")) return false;
  const veren = KARARI_VEREN.exec(niteleyen);
  return veren === null ? KANUN_YOLU_FIILI.test(x.soz) : veren[1] !== undefined;
};

/**
 * `x`in, kendisinden sonraki niteleme dizisiyle ilişkisi. "N": dizinin eşidir ("davanın kısmen KABULÜNE, kısmen reddine ilişkin … kararının BOZULMASINA"); "H": dizinin yanında kararın
 * kendi hükmüdür ("temyiz isteminin KABULÜNE, davanın reddine ilişkin … kararının BOZULMASINA"); "?": hüküm mü talebin parçası mı belli değil; `null`: diziyle ilgisi yok.
 * `es`: dizinin sıradaki fiili; `nitelenen`: niteleyenden sonraki fiile kadar olan metin; `bagli`: o fiil; `onceki`: `x`ten önceki fiilin sonu.
 */
function esYapida(d: string, k: string, x: Fiil, es: Fiil, nitelenen: string, bagli: Fiil | null, onceki: number): "H" | "N" | "?" | null {
  const ara = k.slice(x.son, es.i);
  if (!(x.ile ? ES_ILE : ES_AYRAC).test(ara) || cumleSonu(d, k, x.son, es.i) >= 0) return null;
  const cumlecik = cumlecigi(k, x);
  const sahipli = SAHIPLI_AD.test(nitelenen) && sahibiBasta(cumlecik);
  const idari = IDARI_ISLEM.test(nitelenen);
  const yargilama = YARGILAMA_HUKMU.test(x.soz);
  if (idari && !sahipli && (yargilama || x.soz.startsWith("kaldırıl"))) {
    let a = Math.max(/^[\s,]*(?:ve\s)?kısmen\s$/u.test(k.slice(onceki, x.i)) ? 0 : onceki, x.i - 160); // "davanın kısmen kabulüne, kısmen reddine": nesne ortaktır
    for (let p = cumleSonu(d, k, a, x.i); p >= 0; p = cumleSonu(d, k, a, x.i)) a = p + 1;
    if (nesnesiYargisal(x, k.slice(a, x.i))) return bagli?.durum === "H" ? "H" : null;
  }
  const mahkemeFiili = yargilama && !idari;
  const belirsiz = sahipli || (idari && yargilama) ? "?" : null;
  if (x.buyuk && !es.buyuk) return belirsiz;
  // Mahkeme kendi fiilini büyük, aktardığını küçük harfle yazar: "ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemin İPTALİNE". Adı ne olursa olsun dizi onun içeriğidir.
  if (bagli?.buyuk === true && !es.buyuk && !mahkemeFiili && !sahibiArada(ara)) return "N";
  const once = k.slice(Math.max(0, x.i - 140), x.i);
  if (NITELENEN_KARAR.test(nitelenen)) {
    const istem = /^(?:kabul|kabü|red)/u.test(x.soz) ? KANUN_YOLU_ISTEMI.exec(once)?.[1] : undefined;
    if (istem === undefined || (istem === "istinaf" && KARARIN_ALTI.test(nitelenen))) return "N";
    return KANUN_YOLU_FIILI.test(es.soz) ? null : "H"; // "temyiz isteminin reddine, kararın onanmasına ilişkin Daire kararının …": istem de aktarılan kararındır
  }
  // "Davacının tapu kaydının iptaline, taşınmazın adına tesciline ilişkin davasının REDDİNE": dizi talebin içeriğidir. Talebin sahibi araya girmişse ("itirazın iptaline, davacının … ilişkin
  // talebinin reddine") baştaki fiil kararın kendi hükmüdür. Sahibi hiç yazılmamışsa ("kaydın iptaline, taşınmazın tesciline ilişkin talebin REDDİNE") ikisi de olabilir.
  const ad = BAGLI_AD.exec(nitelenen);
  if (ad !== null && !sahibiArada(ara) && (!mahkemeFiili || (/temyiz|istinaf/u.test(ad[0]) && esasHukmu(k, x))))
    return ad[2] !== undefined || (ad[1] !== undefined && (/^(?:dava(?!cı|lı)|işlem)/u.test(ad[1]) || TALEP_SAHIBI.test(cumlecik))) ? "N" : "?";
  return SAV.test(x.soz) && SAV.test(es.soz) && !/(?:yer|mahal|gerek|lüzum)\s?$/u.test(once) ? "N" : belirsiz; // "olmadığına, … edildiğine yönelik itirazların"
}

const KAPANIS_ONCESI = new RegExp(
  `^[\\s,]*(?:(?:dair|ilişkin|olmak üzere|kesin olarak|kesin olmak üzere|re'sen|tensiben|dosya üzerinden)[\\s,]+){0,5}(?:oy\\s?-?\\s?(?:birli|çoklu)|\\d{1,2}\\s?(?:[./-]\\s?\\d{1,2}\\s?[./-]\\s?\\d{2}|(?:${AYLAR.join("|")})\\s?\\d{4}))`,
  "u",
);
const MADDE_BASI = /\n[^a-zA-ZÀ-ɏ\d\n]{0,3}(?:\d{1,2}|[ıivxlc]{1,5}|[a-zçğıöşü])\s?[.)\-–/]/u;
/** Niteleyenin bağlandığı adın arandığı yerin sonu. Satır sonu cümlenin ortasına da düşer ("ilişkin⏎işlemin"): kalemi ancak noktalamadan sonra ya da numaradan önceyse bitirir. */
const KALEM_SONU = /;|(?<=[,.:])\n|\n(?=[^a-zA-ZÀ-ɏ\d\n]{0,3}\d)/u;
/** Aynı satırda sıralanan kalem: "… reddine, 2- Davalı …", "… iadesine, b-) Davacı …". Noktalı numara ("2. Asliye Hukuk Mahkemesinin") mahkeme adı da olabilir; sayılmaz. */
const SATIR_ICI_MADDE = /^[\s)"”'’]*[,;.]\s?\(?(?:\d{1,2}|[a-zçğıöşü])\s?[-–)]{1,2}\s?\p{Lu}/u;
/** Kapanışın kendisi: "… istinaf yolu açık olduğuna DAİR davacı vekilinin yüzüne karşı verilen KARAR açıkça okundu". */
const KAPANIS_KARARI = /^dair\s[^.;\n]{0,160}(?:yüz[a-zçğıöşü]{1,6}\skarşı|yokluğ|yoklukların|huzur)[^.;\n]{0,60}verilen\skarar$/u;
/** Numaralı ve yönelme hâliyle biten satır: "2-Tahliyesine, müsadereye,". */
const HUKUM_SATIRI = /^\n[^a-zA-ZÀ-ɏ\d\n]{0,3}(?:\d{1,2}|[a-zçğıöşü])\s?[.)\-–/][^\n]*[ıiuüaeâîû][ny][ae][^a-zA-ZÀ-ɏ\n]*$/u;

/**
 * Sağdan sola: her adlaşmış fiil kararın kendi hükmü mü (H), anlatının/başka bir adın parçası mı (N), yoksa izleyen fiilin parçası mı (-)?
 * "X'in reddine, Y'nin tahsiline karar verilmiş" gibi dizilerde N sola yayılır; sert ayırıcı (`;`, madde numarası, cümle sonu) yayılmayı keser.
 * `sonCumle`: kapanıştan önceki son cümle sonu; "bu fiilden kapanışa kadar cümle sonu yok mu?" sorusu metni yeniden taramadan yanıtlanır (tarama "reddine dair," dizisinde kareseldi).
 * `false`: küçük harfli fiil hüküm mü talep mi belli değil ("1- 5. maddesinin iptaline,⏎2- 6. maddesinin iptaline karar verilmesi talebiyle yapılan başvurunun REDDİNE"); o zaman özet yazılmaz.
 */
function durumlariVer(d: string, k: string, v: Fiil[], kapanis: number, sonCumle: number, bolumde: boolean, sozler: readonly Aralik[]): boolean {
  let belli = true;
  let talep = false; // sağda "… karar verilmesi talebi"nin yönettiği bir fiil var
  let zincir: "H" | "N" = "H";
  let sonraki: Fiil | null = null;
  let q = sozler.length - 1;
  let secenek: Fiil | null = null; // sağda kararın kendi "karar verilmesine"sine bağlı fiil
  let es: Fiil | null = null; // sağdaki fiil bir niteleme dizisinin parçasıysa o fiil
  let asilVar = false; // sağda kararın büyük harfli asıl hükmü var
  let nitelenen = "";
  let bagli: Fiil | null = null; // `nitelenen`den sonraki fiil
  /** İki fiilin arasında kalemleri ayıran bir işaret var mı: `;`, kalem numarası, cümle sonu; hüküm bölümünde satır sonu. */
  const ayrilir = (x: Fiil, y: Fiil): boolean => {
    const ara = k.slice(x.son, y.i);
    return /^[\s)"”'’]*;/u.test(ara) || MADDE_BASI.test(ara) || cumleSonu(d, k, x.son, y.i) >= 0 || (bolumde && (/^[\s)"”'’,]*\n/u.test(ara) || SATIR_ICI_MADDE.test(d.slice(x.son, x.son + 20))));
  };
  for (let j = v.length - 1; j >= 0; j--) {
    const x = v[j]!;
    const sagdaki = v[j + 1];
    if (sagdaki !== undefined && sagdaki.buyuk && sagdaki.duzey === 3 && sagdaki.durum === "H") asilVar = true;
    const kal = k.slice(x.son, x.son + 130);
    const iz = kal.replace(/^[\s)"”'’\]]+/u, "");
    const izBas = x.son + (kal.length - iz.length);
    while (q >= 0 && sozler[q]![0] > x.i) q--;
    if (q >= 0 && sozler[q]![1] > x.i) { x.durum = "N"; continue; } // alıntı ya da başkasının sözü: ne kendi hükmüdür ne de zinciri belirler
    if (YER_YOK.test(iz)) { x.durum = "-"; continue; }
    if (!x.buyuk && ETIKET_SONU.test(kal)) { x.durum = "N"; es = x; nitelenen = kal.split(/[;\n]/u, 1)[0]!; bagli = sagdaki ?? null; continue; }
    const esi = es !== null && es === v[j + 1] ? esYapida(d, k, x, es, nitelenen, bagli, v[j - 1]?.son ?? 0) : null;
    // Gövdenin küçük harfli anlatısında soru doğmaz: oradaki fiil ancak kapanış cümlesindeyse ve ardında büyük harfli asıl hüküm yoksa kalem olur.
    if (esi === "?" && (bolumde || x.buyuk || (x.son > sonCumle && !asilVar))) belli = false;
    if (esi === "N" || esi === "?") { x.durum = "N"; x.dizide = true; es = x; continue; }
    if (esi === "H") { x.durum = "H"; zincir = "H"; sonraki = x; continue; }
    if (x.ile || izBas >= kapanis) { x.durum = "H"; zincir = "H"; sonraki = x; continue; }
    if (VIRGULLU_NITELEYEN.test(iz)) { x.durum = "N"; continue; }
    if (x.niteleyenAd === true || NITELEYEN.test(iz)) {
      // Kapanıştan önceki son fiil: "… gönderilmesine dair; … oybirliğiyle karar verildi"
      const baglanmaz =
        /^[a-zA-ZÀ-ɏ]+(?:\s?[,;:]|\soy\s?(?:birli|çoklu))/u.test(iz) ||
        (iz.startsWith("dair") && (!KARARI_NITELER.test(k.slice(izBas, Math.min(kapanis, izBas + 90))) || KAPANIS_KARARI.test(k.slice(izBas, Math.min(kapanis, izBas + 260)))));
      if (sonraki === null && x.niteleyenAd !== true && baglanmaz && x.son > sonCumle) { x.durum = "H"; sonraki = x; continue; }
      x.durum = "N";
      const devami: string = k.slice(x.son, Math.min(v[j + 1]?.i ?? kapanis, x.son + 400));
      const ara: string = devami.split(KALEM_SONU, 1)[0]!;
      // İç içe niteleme ("[davacının … isteminin reddine ilişkin işlemin] iptaline ilişkin … kararının"): dıştaki kararı nitelemeyi sürdürür.
      if (!(es !== null && es === v[j + 1] && NITELENEN_KARAR.test(nitelenen) && !/[,;\n]/.test(k.slice(x.son, es.i)))) {
        nitelenen = ara;
        bagli = ara.length === devami.length ? (v[j + 1] ?? null) : null;
      }
      es = x;
      if (KARARI_NITELER.test(iz) && x.niteleyenAd !== true) { zincir = "N"; x.anlati = /^[a-zA-ZÀ-ɏ]+[\s,;:]+(?:[^,;.\n]{0,40}?\s)?(?:verilen|kurulan|tesis)/u.test(iz); sonraki = x; }
      continue;
    }
    const ayrik = (kal.startsWith("\n") && !SATIR_ASAN.test(iz)) || iz === "" || /^(?:[,;.:(–-]|ve(?:\s|$))/u.test(iz) || KAPANIS_ONCESI.test(iz);
    if (!ayrik) {
      if (bolumde && KENDI_KARARI.test(iz) && v[j + 1]?.durum === "H") { x.durum = "-"; secenek = x; continue; }
      if (LISTE_YONETEN.test(iz)) {
        x.durum = "N";
        // "takibin devamına, KABULÜNE KARAR VERİLEN asıl alacağa … faiz uygulanmasına": nesnesi olmayan ortaç yalnız kendisini niteler.
        if (bolumde && iz.startsWith("karar verilen ") && j > 0 && /^[\s,]*$/u.test(k.slice(v[j - 1]!.son, x.i))) continue;
        x.anlati = ANLATI_KARARI.test(iz);
        zincir = "N";
        sonraki = x;
        talep = TALEP_KARARI.test(iz);
        continue;
      }
      if (TEK_YONETEN.test(iz) || !(x.buyuk || bolumde || (x.duzey === 3 && YENI_CUMLECIK.test(iz)))) { x.durum = "N"; continue; }
    }
    // "dosyanın görevli mahkemeye gönderilmesine, aksi hâlde davanın açılmamış sayılmasına karar verilmesine": seçenekli tek hüküm bölünmez.
    if (x.duzey === 1 && secenek !== null && secenek === v[j + 1] && !ayrilir(x, secenek)) { x.durum = "-"; continue; }
    if (zincir === "N" && sonraki !== null) {
      const sert = ayrilir(x, sonraki);
      // Büyük harfli hüküm, ardındaki küçük harfli anlatıdan ayrılır; ama "davanın KABULÜNE ve … tesciline karar verilmiş" tek (alt mahkeme) hükmüdür.
      const harfAyrimi = x.buyuk && !sonraki.buyuk && (sonraki.anlati !== true || k.slice(x.son, sonraki.i).includes("\n") || KANUN_YOLU_FIILI.test(x.soz));
      x.durum = (sert && (x.buyuk || bolumde)) || harfAyrimi ? "H" : "N";
      x.dizide = x.durum === "N";
      if (x.dizide) x.anlati = sonraki.anlati;
      else if (sert && !x.buyuk && talep) belli = false;
    } else x.durum = "H";
    if (x.durum === "H") talep = false;
    zincir = x.durum;
    sonraki = x;
  }
  return belli;
}

/** Fiilin kendi cümleciği: önceki satır, cümle ya da kalemden sonrası (en çok 160 karakter). */
function cumlecigi(k: string, x: Fiil): string {
  let a = x.i;
  while (a > 0 && x.i - a < 160 && !".;\n".includes(k[a - 1]!)) a--; // `/[^.;\n]*$/` aynı pencerede kareseldi
  return k.slice(a, x.i);
}
/** Kanun yolu merciinin hükmü: "hükmün ONANMASINA", "temyiz isteminin REDDİNE". Kanun yolu bilgisi ("temyiz yolu açık olmak üzere …") hüküm değildir. */
const kanunYoluHukmu = (k: string, x: Fiil): boolean => KANUN_YOLU_FIILI.test(x.soz) || (/^(?:kabul|kabü|redd)/u.test(x.soz) && KANUN_YOLU_ISTEMI.test(cumlecigi(k, x)));
/** Davanın esasına ilişkin hüküm: "davacının davasının REDDİNE", "taleplerin KISMEN KABULÜNE", "taşınmazın … TESCİLİNE". */
const ESAS_NESNESI = /(?<![a-zA-ZÀ-ɏ])(?<!kamu\s)(?:dava(?:s[ıi]|lar[ıi]?)?n[ıi]n|tal[ae][bp][a-zA-ZÀ-ɏ]{0,6}n|fazlaya\s(?:ilişkin|dair)\s(?:istem|iste[ğk]|hak)[a-zA-ZÀ-ɏ]{0,6}n)(?:\s[a-zA-ZÀ-ɏ]{1,12}){0,3}\s*$/u;
const YARGILAMA_ISTEMI = /temyiz|istinaf|itiraz|düzeltme|inceleme|duruşma|yardım|başvuru|dilekçe|müdahale/u;
const esasHukmu = (k: string, x: Fiil): boolean => {
  if (/^(?:tescil|iptal|tahsil|terkin|boşan|beraa?t|cezalandır|mahk[uû]m)/u.test(x.soz)) return true;
  const c = cumlecigi(k, x);
  return /^(?:kabul|kabü|redd)/u.test(x.soz) && ESAS_NESNESI.test(c) && !YARGILAMA_ISTEMI.test(c);
};

/**
 * Hükmün ardından yeni bir kalem ya da ara başlık başlar: ",⏎2- …", ". b) …", ",⏎Katılan ... vekilinin beraat hükmüne yönelik temyiz taleplerinin incelenmesinde;⏎". Tutarın devamı
 * ("1.111.558,80 TL") ve ad kısaltması ("A.B.") kalem değildir. Başlığın ilk karakteri baştaki tırnak ve boşluklardan olamaz: olsaydı tırnak yığınında tarama karesel olurdu.
 */
const KALEM_ARDI =
  /^[\s)"”'’]*(?:[,.;]\s*)?(?:\(?\d{1,2}\s?[.)\-–](?!\d)|[a-zçğıöşü]\s?[.)\-–](?!\s?[a-zçğıöşü]\.)|[ıivx]{1,4}\s?[.)\-–]|[^\s)"”'’,;:\n][^,;:\n]{0,220}(?:yönünden|bakımından|incelenmesinde|incelemesinde|gelince)\s?[:;]?\n)/u;
/** `KALEM_ARDI` için fiilin ardından bakılan karakter. */
const KALEM_ARDI_PENCERESI = 240;
/**
 * "… temyiz isteminin reddine, peşin alınan temyiz harcının istek hâlinde iadesine,⏎2- …". Temyiz harcının iadesine ancak temyiz mercii karar verir: önündeki hüküm, küçük harfle ya da
 * "karar verilmiştir" diye yazılsa da onundur; konusu ayrıca aranmaz.
 */
const TEMYIZ_HARCI_IADESI = /^[\s)"”'’]*[,;]\s?[^.;\n]{0,60}temyiz\s(?:[a-zA-ZÀ-ɏ]+\s){0,2}harcının\s[^.;\n]{0,120}(?:iadesine|geri\sverilmesine)(?:\skarar\sverilmiştir)?/u;
/** Hükmün ardında başka bir söz: aktarılan hükmün belirtileri (tırnak, "karar verilmiştir", "gerekçesiyle", o kararın tarihi) değil. */
const AYRIK_ARDI = /^\)?\s?[,;.](?!\s*(?:["”'’.]|\(?karar|gerekçe|dair|şeklinde|ilişkin|oy\s?-?\s?(?:birli|çoklu)|\d{1,2}\s?[./]))/u;
/** Anayasa Mahkemesinin esastan önceki kararları: yetkisizlik, yürürlüğün durdurulması, yöntemine uygun olmayan başvurunun reddi. */
const ANAYASA_ARA_KARARI = /yürürlü[ğk]|yetkisizliği|anayasa\smahkemesi/u;
/** Esasa geçmeden verilen kararın ardı: "tavzih kararının ortadan KALDIRILMASINA karar verilip işin esasının incelenmesine geçildi". */
const ESASA_GECIS =
  /^(?:,[^.;]{0,150}?)?\skarar\s(?:verildi(?:kten\ssonra)?|verilip|verilerek)[\s,.;]+(?:[^\s.;]+\s){0,5}?(?:geçil(?:di|miş)|incelen(?:di|erek))(?![a-zA-ZÀ-ɏ])/u;

/**
 * Özete giren kalemlerin dışında kararın kendi hükmü kalmış mı? Kısmi hükümler sonuç bölümünden önce, gövdede verilir: "1- … temyiz dilekçesinin REDDİNE,⏎2- …", "dosyanın incelenmeksizin
 * mahalline İADESİNE,⏎II- …", "A- … yetkisizlik nedeniyle REDDİNE,⏎B- …". Gövdede başkasının hükmü de aktarıldığı için bunlar yazılmaz; ama özetin tam olmadığı söylenir.
 * `v`: gövde kipinde çözülmüş fiiller; `[bas, son)`: bakılan aralık; `temyiz`: kararın kendisi bir temyiz (ya da karar düzeltme) hükmü taşıyor. İlk derece ve istinaf kararında gövdedeki
 * hüküm aktarmadır (ölçülen 6 örneğin 6'sı); orada bakılmaz.
 */
function araHukumVar(d: string, k: string, v: readonly Fiil[], bas: number, son: number, temyiz: boolean): boolean {
  return v.some((x) => {
    if (x.ile || x.i < bas || x.i >= son) return false;
    const ardi = k.slice(x.son, x.son + KALEM_ARDI_PENCERESI);
    if (temyiz && x.duzey === 3) {
      const harc = TEMYIZ_HARCI_IADESI.exec(ardi)?.[0].length;
      if (harc !== undefined && KALEM_ARDI.test(k.slice(x.son + harc, x.son + harc + KALEM_ARDI_PENCERESI))) return true;
    }
    if (temyiz && x.soz.startsWith("kaldırıl") && ESASA_GECIS.test(ardi) && !/mahkemes?ince|mahkemece/u.test(cumlecigi(k, x))) return true;
    if (x.durum !== "H") return false;
    const once = k.slice(Math.max(0, x.i - 250), x.i);
    const duzey = (): Duzey => duzeyVer(x, d.slice(Math.max(0, x.i - 160), x.son), false);
    if (!temyiz) return x.buyuk && ANAYASA_ARA_KARARI.test(once) && (KALEM_ARDI.test(ardi) || KAPANIS_ONCESI.test(ardi)) && duzey() >= 2;
    if (x.buyuk && KANUN_YOLU_FIILI.test(x.soz) && AYRIK_ARDI.test(ardi)) return true;
    if (!KALEM_ARDI.test(ardi)) return false;
    if (x.duzey === 1) return x.buyuk && duzey() > 0;
    return /^(?:onan|bozul|redd|olmadığına)/u.test(x.soz) && /temyiz|düzeltme/u.test(x.buyuk ? once : cumlecigi(k, x)) && duzey() === 3;
  });
}

// --- cümlecikler -----------------------------------------------------------------------------------------------------------

type Cumlecik = {
  metin: string;
  soz: string;
  /** Fiil ve doğrudan niteleyenleri: "düzeltilerek ONANMASINA", "Anayasa'ya aykırı olmadığına". Kısaltmada bölünmez. */
  cekirdek: string;
  /** Çekirdekten önce geçen, kararın kendi düzeltme sözü ("… suretiyle DÜZELTİLEN, … hükümlerin"); yoksa boş. */
  duzeltme: string;
  duzey: Duzey;
  ile: boolean;
  /** Önceki cümleciğe "ve"/"ile" ile bağlı ("… aykırı olduğuna VE İPTALİNE", "… KABULÜ İLE …"). */
  bagli: boolean;
  /** İçinde ayrı kalem yapılmamış, hüküm olabilecek bir fiil var ("hükmün BOZULMASINA, davanın KABULÜNE dair kararın KALDIRILMASINA"): kısalırsa özet eksik sayılır. */
  gizli: boolean;
};

const NITELIK = /^(?:kısmen|tamamen|esastan|esasdan|usulden|usul|esas|yönünden|ayrı|düzeltilerek|düzelterek|düzeltilmek|düzeltilmiş|değiştirilerek|kanun|yararına|aynen|kabul|kabulü|kabulüne|kabulune|reddi|reddine|ile|edilebilir|edilemez|ihlal|ihlâl|açılmamış|yapılmamış|verilmemiş|verilmesine|karar|yer|mahal|gerek|geri|aykırı|bu|şekliyle|şekli|suretiyle|ayrıca|ve|konusuz|kaldığından|yürürlüğe|işlemden|dışı|olarak|hukuka|kanuna|anayasa'ya)$/u;

function cekirdekBul(d: string, k: string, bas: number, i: number, son: number): string {
  let a = i;
  for (let n = 0; n < 7; n++) {
    let e = a;
    while (e > bas && (boslukMu(k.charCodeAt(e - 1)) || k[e - 1] === "-" || k[e - 1] === "," || k[e - 1] === "–")) e--;
    let s = e;
    while (s > bas && !boslukMu(k.charCodeAt(s - 1)) && k[s - 1] !== "-" && k[s - 1] !== "(") s--;
    const soz = k.slice(s, e).replace(/[^a-zA-ZÀ-ɏ'’]/gu, "");
    if (soz === "" || !(NITELIK.test(soz) || (/^(?:olmadığına|bulunmadığına|kalmadığına)$/u.test(k.slice(i, son)) && n < 2))) break;
    a = s;
  }
  return d.slice(a, son).replace(/\s+/g, " ").replace(/^(?:(?:ve|ile|bu|yönünden|olarak|şekliyle|suretiyle|ayrıca|VE|İLE|BU|YÖNÜNDEN|OLARAK)\s)+/u, "");
}

/** Konusu harç, vekâlet ücreti, tebliğ gibi yan işlem olan cümlecik. */
const YAN_KONU = /harc|harç|(?<![a-zA-ZÀ-ɏ]|(?:tedavi|cenaze|defin|bakıcı|onarım|tamir|icra|ortak|genel)\s)gider(?!il|me|ek|di|ken|e\s|\svergi)|(?<!(?:ihtar(?:name)?|dosya)\s)masraf|avans(?!a?\s?(?:faiz|oran|işlem))|(?:vek[aâ]let|avukatlık)\s?(?:ücret|para)|ücreti\s?vek[aâ]let|tebli[ğg](?!nam|\s?tarih)|müzekkere|arabulucu|bilirkişi ücret|(?<!(?:satış|tasfiye)\sbedelinin\s[^,;]{0,60})(?:ira[dt]|gelir) kayd|yatıran|bir örneği|onaylı örneği|örneklerinin|teminat(?!\s(?:limit|kesinti|mektubu\s(?:bedel|tutar)))|para cezası|kesinleştiğinde|ihtar(?!name|ın\stebli[ğg]\starih)|ödeme tarihine kadar geçen süre|müteakip işlem|temyiz eden(?:ler)?den alınması|üzerin[ed]e? bırakılması|dizi listesi/u;
/** Yan konu sayılıp yazılmayan edada para varsa ve o para harç, gider, ceza gibi kesin bir yan alacak değilse ("50.000 TL bedelli teminat mektubunun … verilmesine") özet bunu söyler. */
const TUTAR = /\d[\s-]{0,2}(?:y?tl|₺|lira|usd|euro?)(?![a-zA-ZÀ-ɏ])/u;
const KESIN_YAN = /harc|harç|gider|masraf|vek[aâ]let|vekil(?:le|i\sile)\stemsil|avukatlık|para\scezası|avans|hazine|arabulucu|bilirkişi|posta|tebligat|üzerin[ed]e?\sbırak|alınmasına$/u;
/** Yalnız başına yazılırsa davanın reddi gibi okunan kalem: kabul edilen kısım okunamamıştır. */
const ARTIK_RED = /(?<![a-zA-ZÀ-ɏ])fazla(?:ya|sına)?\s(?:ilişkin|dair|yönelik|istem|iste[kğ]|tal[ea][bp]|hak)[^;]*\sredd/u;
/** Eda fiilinin nesnesi (tamlayan hâlinde) yan alacaksa araya uzun bir parantez girse de cümlecik yan işlemdir; "kendini vekille temsil ettirdiğinden" verilen vekâlet ücretidir. */
const YAN_NESNE = /(?:(?:vek[aâ]let|avukatlık)\s?ücret[a-zA-ZÀ-ɏ]{0,12}|harc[ıi]|yargılama\sgider[a-zA-ZÀ-ɏ]{0,12}|gider\savans[a-zA-ZÀ-ɏ]{0,12})(?:nın|nin|n)(?![a-zA-ZÀ-ɏ])|vekil(?:le|i\sile)\stemsil/u;
const YER_YOK_YAN = /(?:harc|harç|ücret|(?<![a-zA-ZÀ-ɏ])gider(?!il|me|ek|di|ken|e\s)|masraf|tebli[ğg](?!nam)|para ceza[a-zA-ZÀ-ɏ]{0,6}\s(?:tayin|takdir))[^,;]{0,90}(?:yer|mahal|gerek|lüzum) ?olmadığına$|muaf[a-zA-ZÀ-ɏ]* olduğun[ad]/u;
/** Duruşma yapılması istemi: "duruşmalı inceleme isteminin …gereğince REDDİNE". "Temyiz isteminin ve duruşmadaki savunmaların … ESASTAN REDDİNE" bu değildir. */
const DURUSMA_ISTEMI = /(?:duruşma|murafaa)[a-zA-ZÀ-ɏ]*\s(?:[a-zA-ZÀ-ɏ]+\s){0,3}?(?:istem|iste[ğk]|tal[ea][bp])[a-zA-ZÀ-ɏ]*[^;]{0,120}$/u;
/** Dosyanın, eşyanın bir yere gitmesi. Çoğu basmakalıptır ("dosyanın mahkemesine GÖNDERİLMESİNE") ve düştüğünde söylenmez; sonucun parçası olanlar aşağıdaki iki kalıptadır. */
const GONDERME = /^(?:gönderil|tevd|iad|çevril|devr|sunul|iletil|aktarıl|dönderil)/u;
/**
 * Ayrı bir hüküm olan gönderme: incelemenin kalanı başka daireye ya da kurula bırakılır ("öbür temyiz itirazlarının incelenmesi için dosyanın 3. Hukuk Dairesine GÖNDERİLMESİNE"),
 * temyiz istemi itiraz ya da istinaf sayılır, gönderme kendi bendindeki sebebe dayanır.
 */
const AYRI_GONDERME =
  /(?:temyiz|itiraz|esas|direnme)[^;]{0,120}incele(?:n?mek\s|nmesi|me(?:si)?\s?yapıl)|itiraz[^;]{0,40}karar\sverilmek|(?:itiraz|istinaf)\s(?:olarak|niteliğinde|mahiyetinde)[^;]{0,20}kabul|ben[dt]te[^;]{0,40}(?:sebe[bp]|neden)/u;
/** Dosyanın mahkemesine iadesi; amacı ya da dayanağı (HMK 353/1-a) yazılmış gönderme: "yargılamaya devam olunmak üzere dosyanın mahkemesine gönderilmesine". */
const MAHKEMESINE_DONUS =
  /(?<![a-zA-ZÀ-ɏ])dosyan[ıi]n[\s,](?:[^;]{0,60}\s)?mahkemesi?ne\siadesine$|(?:(?:üzere|için)[\s,]|353\/\(?1\)?-?a)[^;]{0,60}dosyan[ıi]n[\s,][^;]{0,60}mahkemesi?['’]?ne\sgönderilmesine$|(?<![a-zA-ZÀ-ɏ])dosyan[ıi]n[\s,][^;]{0,120}(?:üzere|için)\s[^;]{0,60}mahkemesi?['’]?ne\sgönderilmesine$/u;
/** Dosya yeniden görülmek üzere gidiyor: onama ya da bozma yoksa sonucun parçasıdır (ihlalin giderimi, kaldırılan kararın yerine ne olacağı). `k`: kalemin küçük harflisi. */
const yenidenGorulur = (k: string): boolean => /yeniden\s(?:yargıla|soruştur|görül|incele|değerlendir|(?:bir\s)?karar)/u.test(k) || MAHKEMESINE_DONUS.test(k.slice(-300));
const BELIRGIN = /^(?:onan|onama|onaylan|bozul|redd|redl|kabu|kabü|kaldırıl|düşme|düşürül|düzeltil|iptal|görevsiz|yetkisiz|belirlen|birleştir|tahliye|salıver|beraat|cezalandır|mahk|boşan)/u;

function duzeyVer(x: { soz: string; duzey: Duzey; buyuk: boolean }, metin: string, parantezde: boolean): Duzey {
  const son = kucult(metin).slice(-150);
  if (parantezde && !BELIRGIN.test(x.soz)) return 0; // "(davalı sigorta şirketinin 1.000,00 TL ile sorumlu olduğuna)"
  if (/hüküm\stesisine$/u.test(son)) return 0; // "yeniden esas hakkında HÜKÜM TESİSİNE, 2-a)Davanın …": hüküm izleyen kalemlerdedir
  if (/işlem[a-zçğıöşü]*\s(?:mahallinde\s)?ifasına$/u.test(son)) return 0; // "sair işlemlerin mahallinde ifasına"
  if (/(?:olduğuna|bulunduğuna|olmadığına|bulunmadığına)$/u.test(x.soz) && /(?:kanun|yasa|istinaf|temyiz|itiraz|düzeltme)\s?yol[a-zA-ZÀ-ɏ]*\s[^,;]{0,60}$/u.test(son)) return 0; // "istinaf yasa yoluna başvuru hakkı bulunduğuna"
  if (/^(?:redd|kabul)/u.test(x.soz) && DURUSMA_ISTEMI.test(son)) return 1;
  if (/^(?:redd|kabul|kabü)/u.test(x.soz) && /(?:adl[iî]\syardım|gizli\stutul|gizlen)[a-zA-ZÀ-ɏ]*\s(?:(?:ilişkin|dair)\s|tal[ea][bp][a-zA-ZÀ-ɏ]*\sbulunan\s[a-zA-ZÀ-ɏ]+\s)?(?:tal[ea][bp]|istem)[a-zA-ZÀ-ɏ]*\s[a-zA-ZÀ-ɏ]+(?:\sile)?$/u.test(son)) return 1; // yan TALEBİN kabulü/reddi; "adli yardımdan yararlanan davacının davasının REDDİNE" asıl hükümdür
  if (/(?:olmadığına|bulunmadığına|gerekmediğine|olduğuna|bulunduğuna)$/u.test(x.soz)) return YER_YOK_YAN.test(son) ? 0 : 3;
  if (/geri bırakılmasına$|yürürlüğe girmesine$/u.test(son)) return 3; // "İPTAL HÜKMÜNÜN … ALTI AY SONRA YÜRÜRLÜĞE GİRMESİNE"
  if (/^kaldırıl/u.test(x.soz) && /arşiv[a-zA-ZÀ-ɏ]*\s(?:[a-zA-ZÀ-ɏ]+\s)?[a-zA-ZÀ-ɏ]+$/u.test(son)) return 0; // "dosyanın arşive kaldırılmasına"
  if (x.duzey === 3) return x.soz.startsWith("gerek") && YAN_KONU.test(son) ? 0 : 3; // "yargılama giderlerinin yeniden verilecek kararda karşılanması gerektiğine"
  if (x.duzey === 1) {
    if (/işe\siade|incelenme(?:ksizin|den)\s[^,;]{0,80}$/u.test(son)) return 3;
    const butun = kucult(metin);
    if (/geri\s?çevrilmesine$/u.test(son) || AYRI_GONDERME.test(butun.slice(-300))) return 2;
    if (yenidenGorulur(butun) || /(?:dosya|evrak)[a-zA-ZÀ-ɏ]{0,12}n[ıiuü]n(?![a-zA-ZÀ-ɏ])/u.test(butun)) return 1;
    // Dosyadan başka bir şeyin iadesi edadır (araç, eşya); avans, teminat, harç, posta ücreti yandır; neyin iade edildiği okunmuyorsa ("… Ltd. Şti.'ne iadesine") yazılmaz.
    if (x.soz.startsWith("iad")) return YAN_KONU.test(butun) || /artan|bakiye|kalan|posta|yatırıl/u.test(butun) || !/[ıiuü]n[\s,]/u.test(butun) ? 0 : 2;
    return YAN_KONU.test(son) ? 0 : 1;
  }
  if (x.duzey === 2) return !x.soz.startsWith("devam") && (YAN_KONU.test(son) || YAN_NESNE.test(kucult(metin))) ? 0 : 2;
  return 0;
}

/**
 * Numarası adının parçası olan kurumlar ve hükmün konusu olan madde: "4. Hukuk Dairesinin …", "2. Asliye Ceza Mahkemesinin …", "5. maddesinin İPTALİNE". Baştaki sayı kalem numarası
 * değildir. Adlar gerçek kararlarda numarayı izleyen sözcüklerden çıkarıldı; "1. Bölge Adliye Mahkemesi kararının …"da sayı kalemindir (bölge adliye mahkemesinin numarası olmaz).
 */
const NUMARALI_AD =
  "\\d{1,2}\\s?\\.\\s?(?:(?:hukuk|ceza|idari\\sdava|vergi\\sdava)\\sdaire|(?:asliye|ağır|sulh|icra|genel|iflas|iş|aile|fikr[iî]|çocuk|tüketici|kadastro|idare|vergi|ticaret|infaz|ihtisas|üst)\\s[^,;\\n]{0,40}?(?:daire|mahkeme|müdürl|h[aâ]kimli|kurul)|daire(?!miz|ce)|noterli|(?:madde|fıkra|bend|bent|cümle)[a-zçğıöşü])";
/** Kalem numarası ("1-", "(b)", "II.", "2- 5. maddesinin"in yalnız "2-"si). Ardı rakamla başlayan kalemde numara ancak tutar, tarih ya da kanun numarasından önce tanınır. Küçük harfli metinde. */
const MADDE_NO = new RegExp(
  `^(?:(?!${NUMARALI_AD})\\(?(?:[a-zA-ZÀ-ɏ]|\\d{1,2}|[ıivx]{1,5})\\s?[.)\\-–/]+\\s?){1,3}(?=[a-zA-ZÀ-ɏ]|["“(…]|\\.\\.|${NUMARALI_AD})` +
    "|^\\d{1,2}\\s?(?:[.)\\-–]\\s+(?=\\d{3,}\\s)|[.)\\-–]{1,3}(?=\\d{3,4}\\s?sayılı)|[)\\-–]+\\s?(?=(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,6})(?:,\\d{1,2})?\\s?-?\\s?(?:tl|ytl|usd|eur|euro|türk)(?![a-zA-ZÀ-ɏ])|\\d{1,2}[./]\\d{1,2}[./]\\d{4}))",
  "u",
);
const GIRIS_SOZ = new Set(
  sozler(
    /yukarıda aşağıda kararda ayrıntı ayrıntısı ayrıntıları ayrıntılı yasal ve ile bu itibarla olarak birinci ikinci üçüncü dördüncü beşinci altıncı sayılı/,
    /numaralı nolu no'lu no’lu bölümünde bölümünün kısmında değerlendirme kısaca hukuki hukukî maddi tüm gerektirici nedenleri/,
  ),
);
/** "gerekçesi", "gerekçeleri", "bentte", "bendlerde", "1.bentte". */
const GIRIS_KOKU = /^(?:gerekçe|(?:\d{1,3}\.)?ben[dt])/u;
/** "(2) numaralı bent uyarınca", "ikinci bent gereğince": kararın kendi içine gönderme. */
const BENT_GEREGI = /^(?:yukarıda(?:ki)?\s)?(?:(?:açıklanan|yazılı|belirtilen|gösterilen)\s)?[^a-zA-ZÀ-ɏ]{0,10}(?:ve\s[^a-zA-ZÀ-ɏ]{0,10}){0,4}(?:(?:birinci|ikinci|üçüncü|dördüncü|beşinci|altıncı)\s)?(?:(?:sayılı|numaralı|nolu|no[’'`.]?\s?lu)\s)?ben[dt](?:ler)?\s(?:gere[ğg]ince|uyarınca|gereği|hükmünce)[\s,]+/u;
const ACIKLAMA_SOZ = /^(?:açıkla[nm]|yazıl|belirtil|gösteril|anlatıl|değinil|izah|arz|bulunan|olunan|edil|sayılan)/u;
const NEDEN_SOZ = /^(?:neden|sebep|sebeb|gerekçe|husus)|^(?:üzere|gibi|şekilde)$/u;

/** "Yukarıda (2) numaralı bentte açıklanan nedenlerden dolayı" gibi basmakalıp girişin uzunluğu; yoksa 0. Tek geçiş, geri izleme yok. */
function girisUzunlugu(k: string): number {
  let aciklama = false;
  let bitis = 0;
  let n = 0;
  for (const m of k.matchAll(/[^\s,;:]+[\s,;:]*/gu)) {
    if (n++ > 24) break;
    const soz = m[0].replace(/^[^a-zA-ZÀ-ɏ\d]+|[^a-zA-ZÀ-ɏ\d]+$/gu, "");
    const son = m.index + m[0].length;
    if (soz === "") continue;
    if (aciklama && NEDEN_SOZ.test(soz)) bitis = son;
    else if (bitis > 0) { if (/^(?:ötürü|dolayı|göre|karşısında|ile)$/u.test(soz)) bitis = son; else if (soz !== "ve" && !GIRIS_SOZ.has(soz)) break; }
    else if (ACIKLAMA_SOZ.test(soz)) aciklama = true;
    else if (!GIRIS_SOZ.has(soz) && !GIRIS_KOKU.test(soz) && !/^\d{1,3}$/.test(soz)) break;
  }
  return bitis;
}
/** Karşı oy kaydının sahibi: "Sayın Üye A.B.'nin", "Başkanvekili …'ın"; unvan yoksa kesme işaretli son ad ("…'in"). Kanun ve belge adları sayılmaz. */
const OY_SAHIBI = /(?:(?<![a-zA-ZÀ-ɏ])sayın\s)?(?<![a-zA-ZÀ-ɏ])(?:yargıtay\s)?(?:üye(?:ler(?:den|i)?|si|den)?|başkan(?:vekili|ı)?)(?![a-zA-ZÀ-ɏ]|\solma)/u;
const KESMELI_AD = /(?<![a-zA-ZÀ-ɏ\d.…])(?!(?:kanun|yasa|cmk|cmuk|tck|hmk|humk|iik|tmk|tbk|anayasa|tebliğname|yönetmelik)[a-zA-ZÀ-ɏ]{0,20}['’])[^\s,;'’]{1,40}['’]n?[ıiuü]n(?![a-zA-ZÀ-ɏ])/gu;
const KARSI_OY_KAYDI = /karşı\s?oy[a-zA-ZÀ-ɏ]{0,12}\s(?:(?:ve|ile)\s)?oy\s?-?\s?(?:çokluğu|birliği)[a-zA-ZÀ-ɏ]{0,12}(?:\sile)?[\s,;:.]*/u;
/** Karşı oy kaydının sahibi, kayıttan en çok bu kadar karakter önce aranır. */
const OY_KAYDI_PENCERESI = 1_000;
/** "A.B. ve C.D. ve …'ın": adın önünde bakılan en çok "… ve" çifti (muhalif üye birkaç kişidir). */
const MUHALIF_AZAMI = 6;
const OYLAMA = /(?<![a-zA-ZÀ-ɏ])(?:oy\s?-?\s?(?:birli[ğg]i|çokluğu)(?:\s?(?:ile|yl[ae]))?|OY\s?-?\s?(?:BİRLİĞİ|ÇOKLUĞU)(?:\s?(?:İLE|YL[AE]))?)(?![a-zA-ZÀ-ɏ])[\s,;:.]*/gu;

/** İki ayrı oylama hükmün parçalarını ayırır ("… kısmının oyçokluğuyla, diğer kısımlarının ise oybirliğiyle ONANMASINA"): atılırsa cümle bozulur, kalır. */
const oylamayiAt = (metin: string): string => ([...metin.matchAll(OYLAMA)].length > 1 ? metin : metin.replace(OYLAMA, ""));

/** Oylama kaydını atar: "Üye A.B.'nin … gerektiğine ilişkin karşı oyu ve oy çokluğuyla" bütünüyle, "oy birliğiyle" yalnız kendisi. Karşı oyun görüşü özete giremez. */
function oyKaydiniAt(metin: string): string {
  const k = kucult(metin);
  const m = KARSI_OY_KAYDI.exec(k);
  if (m === null) return oylamayiAt(metin);
  const pencere = Math.max(0, m.index - OY_KAYDI_PENCERESI);
  const once = k.slice(pencere, m.index);
  let bas = once.search(OY_SAHIBI);
  if (bas < 0) {
    bas = [...once.matchAll(KESMELI_AD)].at(-1)?.index ?? once.length;
    for (let n = 0; n < MUHALIF_AZAMI && once.endsWith(" ve ", bas); n++) bas = once.lastIndexOf(" ", bas - 5) + 1;
  }
  return oylamayiAt(metin.slice(0, pencere + bas) + metin.slice(m.index + m[0].length));
}

/** Kalemin başındaki noktalama. Silinmiş ad ("... vekilinin temyiz isteminin", "___ vekilinin") noktalama değildir. */
const BASTAKI_IM = /^(?:[\s,;:)\-–]|_(?=\s)|\.(?!\.)|\.\.(?=\s))+/u;

function girisKirp(m: string): string {
  let s = oyKaydiniAt(m);
  for (let i = 0; i < 4; i++) {
    const once = s;
    const n = MADDE_NO.exec(kucult(s.slice(0, 160)));
    if (n !== null) s = s.slice(n[0].length);
    const bent = BENT_GEREGI.exec(kucult(s.slice(0, 160)));
    if (bent !== null) s = s.slice(bent[0].length);
    const k = kucult(s.slice(0, 600));
    const baslik = /^[^:;.]{2,90}:\s*/u.exec(k)?.[0].length ?? 0;
    const g = girisUzunlugu(k) || (baslik > 0 && girisUzunlugu(k.slice(baslik)) > 0 ? baslik : 0);
    if (g > 0 && g < s.length - 8) s = s.slice(g);
    s = s.replace(/^(?:bu\s(?:nedenle(?:rle)?|itibarla|sebeple(?:rle)?|doğrultuda)|açıklanan\s(?:nedenle|sebeple))[\s,;:]+/iu, "");
    if (s === once) break;
  }
  return s.replace(BASTAKI_IM, "") || m;
}

/** Kırpmanın temiz sınırı; iki oylamayı ayıran virgül değil ("… kısmının esasta oybirliğiyle, gerekçede oyçokluğuyla BOZULMASINA"). */
const TEMIZ_SINIR = /(?<!oy\s?-?\s?(?:birli[ğg]i|çokluğu)(?:yl[ae]|\sile)?)[,;:]\s+|\sgöre\s|\solduğundan\s|\sdolayı\s|["”»]\s[a-zA-ZÀ-ɏ]+\s/gu;

/** Kırpılmış parçanın başı: kaynağın kendi "…, …" (kişisel veri) izleri "…" imiyle yığılmaz, kalem numarası ("1-Davanın …") düşer; vekil çifti ortasından başlamaz. */
const kirpikBas = (s: string): string => `…${s.replace(/^[\s…,.;:–-]+(?=.{12})|^[\udc00-\udfff]/u, "").replace(/^\d{1,2}\s?[-–]\s?(?=[a-zA-ZÀ-ɏ]{3})/u, "")}`;

/** Soldan kırpar: fiil (sonda) ve çekirdeği hep kalır; önce temiz sınır, yoksa sözcük sınırı. */
function solKirp(s: string, n: number, cekirdek: number): string {
  if (s.length <= n) return s;
  const pencere = s.slice(s.length - (n - 1));
  const enAz = Math.max(28, cekirdek);
  let yedek = -1;
  for (const m of pencere.matchAll(TEMIZ_SINIR)) {
    const p = m.index + m[0].length;
    if (pencere.length - p < enAz) break;
    if (yedek < 0) yedek = p;
    if ((pencere.slice(p).match(/["“”«»]/g)?.length ?? 0) % 2 === 0) return kirpikBas(pencere.slice(p));
  }
  if (yedek >= 0) return kirpikBas(pencere.slice(yedek));
  const b = pencere.search(/\s/);
  return kirpikBas(b >= 0 && pencere.length - b - 1 >= Math.max(14, cekirdek) ? pencere.slice(b + 1) : pencere);
}

/**
 * Kararın kendi düzeltmesi, virgülle ayrılmış olarak: "… suretiyle DÜZELTİLEN, …", "aykırılıkların DÜZELTİLEREK, Tebliğname'ye …", "bölümünün düzeltilmiş olarak, …". Kırpılan parçada
 * kalırsa düzeltilerek onama düz onama gibi okunur. Aktarılan söz virgülsüzdür: "düzeltilerek esastan reddine dair", "DÜZELTİLEREK ONANMASINA ilişkin", "düzeltilmesi mümkün".
 */
const DUZELTME_SOZU = /(?<![a-zA-ZÀ-ɏ])(?:DÜZELT[İI]L(?:EREK|EN|M[İI]Ş(?:\sOLARAK)?)|düzeltilmiş\solarak)(?=\s?,)/gu;
const duzeltmeSozu = (metin: string, cekirdek: string): string => [...metin.slice(0, metin.length - cekirdek.length).matchAll(DUZELTME_SOZU)].at(-1)?.[0] ?? "";

/** Kalemi payına kırpar; düzeltme sözü düşen parçada kalıyorsa başa alınır. */
function kalemiKirp({ metin, cekirdek, duzeltme }: Cumlecik, n: number): string {
  const s = solKirp(metin, n, cekirdek.length);
  return s.includes(duzeltme) ? s : `…${duzeltme}, ${solKirp(metin, n - duzeltme.length - 3, cekirdek.length)}`;
}
/** Kalemin kırpılabileceği en kısa boy. */
const enKisa = (x: Cumlecik): number => Math.min(x.metin.length, x.cekirdek.length + 1 + (x.duzeltme === "" ? 0 : x.duzeltme.length + 3));

const NESNE = /(?:^|\s)((?:(?:fazlaya ilişkin|iptal|itiraz|istinaf|temyiz|tahliye|tazminat|tedbir|karar düzeltme|manevi|maddi|asıl|karşı|birleşen|yürürlüğü durdurma|yürürlüğün durdurulması|ihlal|direnme|yargılanma|kanun yararına bozma)\s){0,3}[a-zA-ZÀ-ɏ]{3,}[ıiuü]n)$/u;
/** Çekirdek + doğrudan nesnesi: "iptal talebinin REDDİNE", "hükmün BOZULMASINA". Tek başına "REDDİNE", neyin reddedildiğini söylemez. */
function nesneliCekirdek(x: Cumlecik): string {
  const temiz = x.metin.replace(/\)$/, "");
  if (!temiz.endsWith(x.cekirdek) || /^(?:anayasa|aykırı)/u.test(kucult(x.cekirdek))) return x.cekirdek;
  const once = temiz.slice(0, temiz.length - x.cekirdek.length).trimEnd();
  const m = NESNE.exec(kucult(once.slice(-80)));
  return m === null ? x.cekirdek : `${once.slice(once.length - m[1]!.length)} ${x.cekirdek}`;
}

/** Çok kalemli hüküm: fiiller sayılarıyla ("Anayasa'ya aykırı olmadığına ve REDDİNE (57 kez); …"). Sığmazsa en çok yinelenenler kalır ve sona "…" konur. */
function dokumYaz(c: readonly Cumlecik[], azami: number, nesneli = true): string | null {
  const say = new Map<string, { ad: string; n: number }>();
  const cekirdek = (x: Cumlecik): string => (x.duzeltme === "" ? "" : `${x.duzeltme}, …`) + (nesneli ? nesneliCekirdek(x) : x.cekirdek);
  /** "… itirazın KABULÜ İLE … BOZULMASINA", "… aykırı olduğuna VE İPTALİNE": tek kalem sayılan çift. */
  const cift = (a: Cumlecik, b: Cumlecik | undefined): boolean =>
    b?.bagli === true && (a.ile ? /^(?:onan|bozul|düzeltil|kaldırıl)/u.test(b.soz) : /ol(?:duğu|madığı|dukları|madıkları)na$/u.test(a.soz) && /^(?:redd|iptal)/u.test(b.soz));
  for (let i = 0; i < c.length; ) {
    let ad = cekirdek(c[i]!);
    for (i++; cift(c[i - 1]!, c[i]); i++) ad += `${c[i - 1]!.ile ? " " : " ve "}${cekirdek(c[i]!)}`;
    const anahtar = kucult(ad).replace(/['’]/g, "");
    const y = say.get(anahtar);
    if (y === undefined) say.set(anahtar, { ad, n: 1 });
    else y.n++;
  }
  const yaz = (l: readonly { ad: string; n: number }[]): string => l.map((y) => `${y.ad}${y.n > 1 ? ` (${y.n} kez)` : ""}`).join("; ");
  const hepsi = [...say.values()];
  if (yaz(hepsi).length <= azami) return yaz(hepsi);
  if (nesneli) return dokumYaz(c, azami, false);
  const kalan: { ad: string; n: number }[] = [];
  let uzunluk = 3; // "; …"
  const kanunYolu = (y: { ad: string }): number => (/(?<![a-zA-ZÀ-ɏ])(?:onan|bozul|düzeltil)[a-zA-ZÀ-ɏ]*$/u.test(kucult(y.ad)) ? 1 : 0); // "REDDİNE; …" deyip BOZULMASINA gizlenmesin
  for (const y of [...hepsi].sort((a, b) => kanunYolu(b) - kanunYolu(a) || b.n - a.n)) {
    const ek = yaz([y]).length + 2;
    if (uzunluk + ek > azami) break;
    kalan.push(y);
    uzunluk += ek;
  }
  return kalan.length === 0 ? null : `${yaz(hepsi.filter((y) => kalan.includes(y)))}; …`;
}

const TEK_HUKUM_HEDEFI = 200;
const KALEM_AZAMI = 4;
/** Kararın kendi hükmünden (düzey 2–3) yazılmayan varsa özetin sonuna konur: okuyan, özetin tam olmadığını bilir. */
const EKSIK_IMI = "; …";

const GONDERME_AMACI = /yeniden\s(?:(?:[^\s,;]+\s){0,4}?(?:üzere|için|amacıyla)|[^\s,;]+\syapacak\solan\s[^;]{0,80}?\siletilmek\süzere)(?=[\s,])/u;
const GONDERME_KISA_AZAMI = 110;
const KISALMAYAN_GONDERME = 80;
/** Ortası atılırsa anlamı dönebilecek gönderme: "yeniden yargılama yapılması için gerekli koşullar OLUŞMADIĞINDAN … bilgi için", "… yapılmak üzere DEĞİL". */
const GONDERME_OLUMSUZ = /m[ae](?:d[ıi]|z|y[ae]n|ks[ıi]z[ıi]n)|değil|yok|redd|gerek|koşul|şart|yarar|rağmen/u;
/** Atılan parçada kalırsa koşullu gönderme koşulsuz görünür: "kararın kesinleşmesi HÂLİNDE dosyanın merci tayini için … gönderilmesine". "Heyet halinde" koşul değildir. */
const GONDERME_KOSULU = /(?:m[ae]s[ıi]|tale[pb]i?|iste[kğ]i?|istemi?) (?:h[aâ]linde|durumunda)|takdirde|kesinleş|(?:şartı|koşulu|kaydı)yla/u;
const GONDERME_AZAMI = 160;
/** Dosyayı yalnız ileten yere giden göndermede, yargılamayı yapacak yerin ardındaki söz: "Yargıtay 10. Hukuk Dairesine (…) İLETİLMEK ÜZERE 12. İş Mahkemesine (…) gönderilmesine". */
const ILETMEK_UZERE = /(?<![a-zA-ZÀ-ɏ])(?:iletil|gönderil|ulaştırıl|(?:tevzi|tevdi) edil)(?:mek üzere|mesi (?:için|amacıyla)|mesini sağlamak (?:üzere|için|amacıyla))(?![a-zA-ZÀ-ɏ])/gu;
/** Atılan ortada başka bir yargı yeri: yönelme hâlinde ("Mahkemesi’ne", "Dairesine", "Başkanlığına"), "… Mahkemesi (…) ile … Mahkemesine"nin ilki ya da "2. ve 3. İdare Mahkemelerine"nin bölündüğü yer. */
const BASKA_YARGI_YERI =
  /(?:mahkeme|daire|kurul|başkanlığ|savcılığ|h[aâ]kimliğ)(?:(?:s?[iıuü]|l[ae]r[iı])['’]?n[ae]|y?[ae]|l[ae]r[ae])(?![a-zA-ZÀ-ɏ])|(?:mahkemesi|dairesi|kurulu|başkanlığı|savcılığı|h[aâ]kimliği)(?: \(…\))? (?:ile|ve) | (?:ile|ve) .{0,4}$/u;
/**
 * Yeniden görülmek üzere gönderme, amacından başlayarak; uzunsa ortası atılır: "…yeniden yargılama yapılmak üzere … 7. Asliye Hukuk Mahkemesine GÖNDERİLMESİNE". Atılan ortada başka bir yargı
 * yeri varsa son mahkeme yazılmaz (dosyayı yalnız iletiyor ya da birkaç mahkemeden biridir): yargılamayı yapacak yer sığıyorsa o yazılır, sığmıyorsa hiçbiri. Amacı okunamıyor ya da
 * kısalmıyorsa `null`.
 */
function kisaGonderme(metin: string): string | null {
  if (metin.length <= KISALMAYAN_GONDERME) return metin;
  const k = kucult(metin);
  const amac = GONDERME_AMACI.exec(k);
  const bas = amac?.index ?? k.search(/(?<![a-zA-ZÀ-ɏ])dosyan[ıi]n[\s,]/u);
  if (bas < 0 || GONDERME_KOSULU.test(k.slice(0, bas))) return null;
  const im = bas === 0 ? "" : "…";
  if (metin.length - bas <= (bas === 0 ? GONDERME_AZAMI : GONDERME_KISA_AZAMI)) return im + metin.slice(bas);
  const parantezsiz = metin.slice(bas).replace(/\([^()]*\)/g, "(…)");
  if (parantezsiz.length <= GONDERME_KISA_AZAMI) return im + parantezsiz;
  if (amac === null || GONDERME_OLUMSUZ.test(k.slice(bas)) || GONDERME_KOSULU.test(k.slice(bas))) return null;
  const amaci = im + metin.slice(bas, bas + amac[0].length);
  const kalan = metin.slice(bas + amac[0].length).replace(/\([^()]*\)/g, "(…)");
  const sozcukler = kalan.slice(-GONDERME_KISA_AZAMI).split(" ").slice(-5);
  let sonu = sozcukler.join(" ");
  const kucuk = kucult(kalan);
  const iletme = [...kucuk.matchAll(ILETMEK_UZERE)];
  if (iletme.length > 0 || BASKA_YARGI_YERI.test(kucuk.slice(0, kalan.length - sonu.length + 4))) {
    sonu = sozcukler.at(-1)!;
    const yapacak = iletme.length === 1 ? `${amaci}${kalan.slice(0, iletme[0]!.index + iletme[0]![0].length)} … ${sonu}` : "";
    if (yapacak !== "" && yapacak.length <= GONDERME_AZAMI) return yapacak;
  }
  const kisa = `${amaci} … ${sonu}`;
  return kisa.length <= GONDERME_AZAMI ? kisa : null;
}
const IHLAL_VAR = /ihl[aâ]l\s?edildi[ğg]ine$/u;

/** En çok `enCok` karakter. `eksik`: kalemlerin dışında da kararın kendi hükmü var (`araHukumVar`). Göndermeye ayrılan yer bir hükmü düşürecekse ayrılmaz. */
const birlestir = (c: readonly Cumlecik[], enCok: number, eksik: boolean): string | null => ozetle(c, enCok, eksik, true) ?? ozetle(c, enCok, eksik, false);

/** Her kalem payına göre kırpılır, fiili payına sığmıyorsa döküme geçilir. `ayir`: yeniden görülmek üzere göndermeye yer ayrılır; öbür hükümlerin hepsi yazılamıyorsa `null`. */
function ozetle(c: readonly Cumlecik[], enCok: number, eksik: boolean, ayir: boolean): string | null {
  const enUst = c.reduce((en, x) => Math.max(en, x.duzey), 0);
  if (enUst === 0) return null; // yalnız harç, tebliğ, gider: kararın sonucu tanınamadı
  const kanunYolu = c.some((x) => /^(?:onan|onama|onaylan|bozul)/u.test(x.soz));
  const sirali = c.map((x, sira) => ({ x, sira, metin: x.metin }));
  let secilen = sirali.filter(({ x }) => (enUst < 3 ? x.duzey > 0 : x.duzey === 3 || (!kanunYolu && x.duzey === 2)));
  for (let i = secilen.length - 1; i > 0 && secilen.length > KALEM_AZAMI; i--) if (secilen[i]!.x.duzey < 3 && enUst === 3) secilen.splice(i, 1);
  type Kalem = (typeof sirali)[number];
  const yeniden = new Set(kanunYolu ? [] : sirali.filter(({ x }) => x.duzey === 1 && yenidenGorulur(kucult(x.metin))));
  const uzunluk = (l: readonly Kalem[]): number => l.reduce((t, y) => t + y.metin.length + 2, -2);
  const hedefi = (n: number): number => (secilen.length === 1 ? Math.min(TEK_HUKUM_HEDEFI, n) : n);
  if ((uzunluk(secilen) > hedefi(enCok) && secilen.some((y) => y.x.gizli)) || secilen.every((y) => ARTIK_RED.test(kucult(y.metin)))) eksik = true;
  /** Yazılmayan asıl hüküm ya da eda, veya devamı yazılmamış "… KABULÜ ile" var mı? */
  const eksikMi = (): boolean => {
    const yazilan = new Set(secilen.map((y) => y.sira));
    return eksik || sirali.some((y) => (yazilan.has(y.sira) ? y.x.ile && !yazilan.has(y.sira + 1) : y.x.duzey >= 2 || y.x.gizli || yeniden.has(y)));
  };
  const imle = (s: string | null): string | null => (s === null || s.endsWith("…") || !eksikMi() ? s : s + EKSIK_IMI);
  // Yeniden görülmek üzere gönderme (ihlalin giderimi) kendi boyuyla sığmıyorsa ona yer ayrılır, öbür kalemler kısalır. İhlal varken kabul edilebilirlik yazılmaz: ihlal onu içerir.
  const donus = ayir && enUst === 3 ? sirali.find((y) => yeniden.has(y)) : undefined;
  const sigar = (boy: number): boolean => uzunluk(secilen) + 2 + boy <= enCok - EKSIK_IMI.length;
  const kisa = donus === undefined || sigar(donus.metin.length) ? null : kisaGonderme(donus.metin);
  if (kisa !== null && !sigar(kisa.length) && secilen.some((y) => IHLAL_VAR.test(kucult(y.x.cekirdek)))) secilen = secilen.filter((y) => !/^kabul edilebilir/u.test(kucult(y.x.cekirdek)));
  const azami = enCok - (eksikMi() ? EKSIK_IMI.length : 0) - (kisa === null ? 0 : kisa.length + 2);
  const dokum = (): string | null => {
    const s = dokumYaz(secilen.map((y) => y.x), azami);
    if (kisa === null) return imle(s);
    if (s === null || s.endsWith(EKSIK_IMI)) return null;
    secilen.push(donus!);
    return imle(`${s}; ${kisa}`);
  };
  const ayrac = (a: Kalem, b: Kalem): string => (b.sira === a.sira + 1 && b.x.bagli ? " " : "; ");
  const yaz = (l: readonly Kalem[]): string =>
    l.map((y, i) => (i > 0 && ayrac(l[i - 1]!, y) === " " ? ` ${y.metin}` : (i === 0 ? "" : "; ") + y.metin.replace(/^ve\s/iu, ""))).join(""); // bağlandığı kalem yazılmamışsa "ve" düşer
  const hedef = hedefi(azami);
  if (uzunluk(secilen) > hedef) {
    if (secilen.length > KALEM_AZAMI && new Set(secilen.map((y) => kucult(y.x.cekirdek))).size <= secilen.length / 1.5) return dokum();
    let kalan = hedef - 2 * (secilen.length - 1);
    let n = secilen.length;
    for (const y of [...secilen].sort((a, b) => a.metin.length - b.metin.length)) {
      const pay = Math.floor(kalan / n--);
      if (pay < enKisa(y.x)) return dokum();
      y.metin = kalemiKirp(y.x, pay);
      kalan -= y.metin.length;
    }
  }
  const ekle = (y: Kalem, metin: string, yer: number): void => {
    if (metin.length > yer - uzunluk(secilen) - 2) return;
    y.metin = metin;
    secilen = [...secilen, y].sort((a, b) => a.sira - b.sira);
  };
  if (kisa !== null) ekle(donus!, kisa, enCok);
  // Yer kaldıysa dosyanın gönderildiği yer de yazılır; öbür kalemler bunun için kısalmaz.
  if (enUst === 3)
    for (const y of sirali) {
      if (!GONDERME.test(y.x.soz) || y.x.duzey === 0 || secilen.includes(y)) continue;
      ekle(y, y.metin, yeniden.has(y) ? enCok - EKSIK_IMI.length : Math.min(TEK_HUKUM_HEDEFI, azami));
    }
  return imle(yaz(secilen));
}

// --- giriş noktası ---------------------------------------------------------------------------------------------------------

/** Kalemin başı sayılan satır: "2- …", "B) …". */
const KALEM_SATIRI = new RegExp(`\\n(?!${NUMARALI_AD})(?=[^a-zA-ZÀ-ɏ\\d\\n]{0,3}(?:\\d{1,2}|[ıivxlc]{1,5}|[a-zçğıöşü])\\s?[.)\\-–/])`, "gu");

/** `d`nin [a, b) parçası, içindeki `atilan` aralıklar çıkarılmış olarak. Aralıklar ve art arda istenen parçalar sıralıdır: `q` ileri taşınır. */
function atarakAl(d: string, a: number, b: number, atilan: readonly Aralik[], q: { i: number }): string {
  while (q.i < atilan.length && atilan[q.i]![1] <= a) q.i++;
  let s = "";
  for (let j = q.i; j < atilan.length && atilan[j]![0] < b; j++) {
    s += d.slice(a, Math.max(a, atilan[j]![0]));
    a = Math.max(a, atilan[j]![1]);
  }
  return s + d.slice(a, b);
}

/** "Bunun …" ile başlayan kaleme önceki cümleciğin en çok son bu kadarı eklenir: art arda bağlanan kalemler uzadıkça uzamasın (özet zaten bundan uzun olamaz). */
const SAHIP_AZAMI = 300;

/**
 * Kararın hüküm fiillerini cümlecikleriyle birlikte kaleme çevirir. `d`/`k`: hazırlanmış metin ve küçük harflisi; `v`: bütün fiiller, sırayla (kalem yalnız kararın kendi fiillerinden, `h`,
 * kurulur); `atilan`: kalem metnine girmeyecek parçalar (başkasının sözü, aktarılan alt mahkeme hükmü).
 */
function kalemleriKur(d: string, k: string, h: readonly Fiil[], v: readonly Fiil[], bas: number, bolumde: boolean, basliklar: readonly Baslik[], parantezler: readonly Aralik[], atilan: readonly Aralik[]): Cumlecik[] {
  const siradakiAtilan = { i: 0 };
  let siradakiFiil = 0;
  const c: Cumlecik[] = [];
  let onceki = bas;
  let oncekiSon = -1;
  let siradakiBaslik = 0; // başlıklar, parantezler ve fiiller sıralıdır: üçü de tek geçişte ilerler
  let siradakiParantez = 0;
  for (const x of h) {
    // Cümleciğin başı: önceki fiilin sonu, kalem satırı, başlık ya da cümle sonu (hangisi daha yakınsa).
    let a = onceki;
    for (const m of k.slice(onceki, x.i).matchAll(KALEM_SATIRI)) {
      a = onceki + m.index + 1;
      if (bolumde) break; // hüküm bölümünde kalemin üst satırı ("A- 5. maddesinin;") da okunur kalsın
    }
    for (; siradakiBaslik < basliklar.length && basliklar[siradakiBaslik]!.son < x.i; siradakiBaslik++) a = Math.max(a, basliklar[siradakiBaslik]!.son);
    for (let p = cumleSonu(d, k, a, x.i); p >= 0; p = cumleSonu(d, k, p + 1, x.i)) a = p + 1;
    for (const m of k.slice(a, x.i).matchAll(/(?:düşünül|görüşül|konuşul)[dt]ü[^a-zA-ZÀ-ɏ\d]+/gu)) onceki = Math.max(onceki, a + m.index + m[0].length);
    a = Math.max(a, onceki);
    const govde = atarakAl(d, a, x.son, atilan, siradakiAtilan);
    const acikParantez = govde.lastIndexOf("(") > govde.lastIndexOf(")") && /^\s?\)/u.test(d.slice(x.son, x.son + 2));
    let metin = girisKirp((acikParantez ? `${govde})` : govde).replace(/\s+/g, " ").replace(BASTAKI_IM, ""));
    // "32.000 TL ücret takdirine, BUNUN davacıdan tahsiline": neyin tahsil edildiği, yazılmayacak önceki cümleciktedir; ikisi birlikte okunur.
    const sahibi = c.at(-1);
    if (sahibi?.duzey === 0 && oncekiSon === onceki && /^bunun\s/u.test(kucult(metin))) {
      metin = `${sahibi.metin.slice(-SAHIP_AZAMI)}, ${metin}`;
    }
    while (siradakiParantez < parantezler.length && parantezler[siradakiParantez]![1] < x.son) siradakiParantez++;
    const acilis = parantezler[siradakiParantez]?.[0] ?? k.length;
    const parantezde = acilis < x.i && !/^\(\s*(?:[a-zA-ZÀ-ɏ]{1,8}-\s?)?$/u.test(k.slice(acilis, Math.min(x.i, acilis + 200))); // "(BO- ZULMASINA)" hükmün kendisidir
    const bagli = c.length > 0 && oncekiSon === onceki && (c.at(-1)!.ile || /^[\s)"”'’]*ve\s/u.test(k.slice(oncekiSon, oncekiSon + 8)));
    let duzey = duzeyVer(x, metin, parantezde);
    // Başlıksız kararda bölümün hükmü dosyanın gönderilmesi olabilir: "A) … karar verilmesine yer olmadığına, dosyanın ilgili merciine GÖNDERİLMESİNE,⏎B) …".
    if (!bolumde && duzey === 1 && GONDERME.test(x.soz) && KALEM_ARDI.test(k.slice(x.son, x.son + KALEM_ARDI_PENCERESI))) duzey = 2;
    const cekirdek = cekirdekBul(d, k, a, x.i, x.son);
    let gizli = duzey === 0 && x.duzey === 2 && !parantezde && TUTAR.test(kucult(metin)) && !KESIN_YAN.test(kucult(metin));
    for (; siradakiFiil < v.length && v[siradakiFiil]!.i < x.i; siradakiFiil++) {
      const y = v[siradakiFiil]!;
      // Büyük harfli asıl hükmün içindeki küçük harfli fiil aktarımdır; yan kalemin ("hükmün bozulmasına, dosyanın GÖNDERİLMESİNE") içindeki asıl hüküm değildir.
      gizli ||= y.i >= a && y.duzey >= 2 && (y.dizide === true ? y.buyuk || !x.buyuk : y.durum === "H" && x.duzey < 3);
    }
    c.push({ metin, soz: x.soz, cekirdek, duzeltme: duzeltmeSozu(metin, cekirdek), duzey, ile: x.ile, bagli, gizli });
    onceki = x.son;
    oncekiSon = x.son;
  }
  return c;
}

/** Aktarılan alt mahkeme hükmünün metni: fiilin cümleciği, satırın kalanı ve izleyen numaralı hüküm satırları ("1-Davanın REDDİNE, …,⏎2-Masrafın davacıdan alınmasına,"). `enCok`: kararın kendi ilk hükmü. */
function aktarilanMetin(k: string, aktarilan: readonly Fiil[], enCok: number): Aralik[] {
  const c: Aralik[] = [];
  for (const x of aktarilan) {
    if (x.i < (c.at(-1)?.[1] ?? 0)) continue;
    let son = x.son;
    for (let s = k.indexOf("\n", son); s >= 0 && s <= enCok && (son === x.son || HUKUM_SATIRI.test(k.slice(son, s))); s = k.indexOf("\n", son + 1)) son = s;
    c.push([x.i - cumlecigi(k, x).length, son]);
  }
  return c;
}

/** Fiillerden biri aralıklardan birinin içinde mi? İkisi de sıralıdır, aralıklar ayrıktır: tek geçiş. */
function biriIcinde(v: readonly Fiil[], c: readonly Aralik[]): boolean {
  let q = 0;
  return v.some((x) => {
    while (q < c.length && c[q]![1] <= x.i) q++;
    return q < c.length && c[q]![0] <= x.i;
  });
}

/** Bir karar hakkında verilen hüküm; "disiplin para cezası ile CEZALANDIRILMASINA" ya da "… incelenmesine yer olmadığına" bir kararı incelemez. */
const KARAR_HUKMU = /^(?:onan|onama|bozul|kaldırıl|düzeltil|redd|kabu|kabü)/u;
/**
 * Kalemdeki karar adları; sonuncusu hükmün nesnesidir: "… tarihli ek kararın ONANMASINA", "ek karara yönelik temyiz isteminin REDDİNE". "370/1 hükmü uyarınca" kanun hükmüdür. Öbekteki söz kararın esas
 * hüküm değil yan karar olduğunu gösterir ("yasaya uygun bulunan red kararının" temyizi reddeden karardır); "esastan ret kararının KALDIRILMASINA" ise istinafın esas hükmüdür.
 */
const KARAR_ADI = /(?<![a-zA-ZÀ-ɏ])((?:ek|tashih|tavzih|(?<!(?:esastan|usulden|davanın|itirazın|şik[aâ]yetin) )(?:red|ret)) )?(?:karar(?:lar)?(?:ın|ının|a|ına)|hükm(?:ün|ünün|e|üne)|hükümler(?:in|inin|e|ine)|ilam(?:ın|ının|a|ına))(?![a-zA-ZÀ-ɏ])/gu;
/** Karar adının önünde yan kararın uzun yazımı: "temyiz isteminin süre yönünden reddine ilişkin … tarihli", "hükmün tavzihi talebinin reddine dair". */
const YAN_NITELIK =
  /(?<![a-zA-ZÀ-ɏ])(?:temyiz (?:istem|iste[kğ]|tale[pb]|dilekçe|başvuru)[a-zA-ZÀ-ɏ]{0,12}(?: (?!redd)[^ ,;]{1,30}){0,8} reddine|(?:tashih|tavzih)[a-zA-ZÀ-ɏ]{0,12}(?: [^ ,;]{1,30}){0,3}) (?:ilişkin|dair|yönelik)(?: (?!temyiz|itiraz|redd)[^ ,;]{1,30}){0,12} $/u;
/** Esas hüküm yan kararla birlikte inceleniyor: "kararının ve … tarihli ek kararın BOZULMASINA", "esasa ilişkin karar ile … ek kararın ayrı ayrı ONANMASINA". */
const YAN_KARARLA_BIRLIKTE =
  /(?:kararı?n(?:ın)?|hükmün(?:ün)?|asıl) ve (?:[^ ,;]{1,30} ){0,8}(?:ek|tashih|tavzih|red|ret) karar|(?:karar|hüküm) ile (?:[^,;]{0,80} )?(?:ek|tashih|tavzih|red|ret) karar[a-zçğıöşü]{0,8} ayrı ayrı/u;
/** Anlatıda temyizi reddeden kararın kendisi temyiz edilmiş ya da uygun bulunmuş; "… kararı ile birlikte hükmü temyiz etmiştir" böyle değildir. */
const TEMYIZ_REDDI_INCELENDI =
  /(?<![a-zA-ZÀ-ɏ])temyiz\s(?:istem|iste[kğ]|tale[pb]|dilekçe|başvuru)[a-zA-ZÀ-ɏ]{0,12}(?:\s(?!redd)[^\s,;]{1,30}){0,8}\sreddine\s(?:ilişkin|dair|yönelik)(?:\s[^\s,;]{1,30}){0,12}?\skarar(?:ı|ın)?(?:(?:\s(?!ile\s|ve\s|birlikte|hük)[^\s,;.]{1,30}){0,4}\stemyiz\sedil(?:mesi\süzerine|mekle|miştir)|\s(?:usule?\sve\s)?(?:yasaya|kanuna)\suygun(?!\s(?:değil|olmad|olmay|görülmed|bulunmad)))/gu;

/**
 * Kararın kendi hükmü yalnız bir yan karara (çoğu kez temyiz dilekçesini miktardan reddeden ek karara) mı ilişkin? Öyleyse Yargıtay esas hükmü incelememiştir; onu "İncelenen karar" diye yazmak yan
 * kararın onanmasını esas hükmün onanması gibi okutur. Yan karar kaldırılıp ayrıca bir istem de karara bağlandıysa ("temyiz dilekçesinin miktardan REDDİNE") esas hükme karşı yapılan temyize geçilmiştir.
 * Hüküm yalnız "hükmün ONANMASINA" diyorsa incelenenin temyizi reddeden karar olduğunu anlatı (`k`) söyler.
 */
function yalnizYanKarar(c: readonly Cumlecik[], k: string): boolean {
  let yan = false;
  let onanan = false;
  let kaldirildi = false;
  let istem = false;
  for (const { metin, soz, duzey } of c) {
    if (duzey !== 3 || !KARAR_HUKMU.test(soz)) continue;
    const t = kucult(metin);
    const ad = [...t.matchAll(KARAR_ADI)].at(-1);
    if (ad === undefined) istem = true;
    else if (YAN_KARARLA_BIRLIKTE.test(t)) return false;
    else if (ad[1] === undefined && !YAN_NITELIK.test(t.slice(0, ad.index))) {
      if (!soz.startsWith("onan")) return false;
      onanan = true;
    } else {
      yan = true;
      kaldirildi ||= soz.startsWith("kaldırıl");
    }
  }
  if (!onanan) return yan && !(kaldirildi && istem);
  const iz = yan ? undefined : [...k.matchAll(TEMYIZ_REDDI_INCELENDI)].at(-1);
  return iz !== undefined && !/kaldırıl|bozul|düzeltil/u.test(k.slice(iz.index + iz[0].length));
}

/** Tarihin ayıramadığı kapanışlardan en çok bu kadarının sonucu karşılaştırılır (her biri ayrı bir çözümlemedir); daha çoğunda susulur. */
const KARSILASTIRMA_AZAMI = 4;

/**
 * Kararı çözer (bkz. dosya başı). Yazım bütçesi sonradan verilir (`yaz`): iskelet, künye satırından kalan yere göre çağırır.
 * `tarih`: künyedeki karar tarihi (`YYYY-AA-GG`); yalnız birden çok kapanış arasından seçim için kullanılır.
 */
export function hukumCoz(hamMetin: string, { tarih = null }: { tarih?: string | null } = {}): KararOzeti {
  const metin = arindir(hamMetin);
  const kapanislar = kapanislariBul(metin, tarih);
  if (kapanislar.length === 0) return kapanissiz(metin);
  /** Birden çok karar varsa her birinin hükmü, öncekinin kapanışından sonra aranır. */
  const coz = (j: number): Cozum => kapanisiCoz(metin, kapanislar[j]!, kapanislar[j - 1]?.son ?? 0);
  const sonuncu = coz(kapanislar.length - 1);
  if (kapanislar.length < 2) return sonuncu;
  // Tahmin yok: sonuçlar aynı türdense hangisinin alındığı özeti değiştirmez, değilse susulur.
  let ayni = kapanislar.length <= KARSILASTIRMA_AZAMI && sonuncu.turler !== "";
  for (let j = kapanislar.length - 2; ayni && j >= 0; j--) ayni = coz(j).turler === sonuncu.turler;
  return ayni ? { ...sonuncu, birdenCok: true } : { ...sonuncu, yaz: () => null, bulundu: false, karsiOy: false, birdenCok: true };
}

/** `turler`: asıl hükümlerin türleri ("bozul", "onan redd"), sıralı ve tekrarsız. */
type Cozum = KararOzeti & { turler: string };

/** Kapanışı bulunmayan belgenin sonucu yazılmaz: "HÜKÜM: …" bölümü alt mahkemenin, "SONUÇ: …" bir dilekçenin olabilir. */
function kapanissiz(metin: string): KararOzeti {
  const { son: kunyeSonu, incelenen } = kunyeOku(metin, metin.length);
  const serh = serhBasi(metin, kunyeSonu);
  return { yaz: () => null, bulundu: false, karsiOy: serh !== null && KARSI_OY.test(serh.soz), birdenCok: false, incelenen, metin, kunyeSonu, govdeSonu: serh?.i ?? metin.length };
}

/** Belli bir kapanışın kararı; hüküm `enAz`dan önce aranmaz. */
function kapanisiCoz(metin: string, kapanis: Kapanis, enAz: number): Cozum {
  const { son: kunyeSonu, incelenen, esasin } = kunyeOku(metin, kapanis.i);
  let karsiOy = kapanis.oyCoklugu || KARSI_OY.test(kucult(metin.slice(kapanis.son, kapanis.son + 4000)).replace(/[^\S\n]+/g, " "));

  // Hazırlanmış pencere: tek boşluk, boş satırsız, yapışık sözcükler ayrılmış. `k` aynı uzunluktaki küçük harflisidir.
  const d = metin
    .slice(Math.max(kunyeSonu, enAz, kapanis.i - PENCERE), kapanis.i)
    .replace(/[^\S\n]{2,}|[^\S\n ]/g, " ") // zaten tek olan boşluğa dokunulmaz: iki kat hızlı
    .replace(/ ?\n\s*/g, "\n")
    .trimEnd()
    .replace(YAPISIK, "$& ")
    .replace(/,(?=[a-zA-ZÀ-ɏ])/gu, ", ")
    .replace(/([.:;]) ?(?=SONUÇ ?:)/g, "$1\n"); // "bozulması gerekmiştir.SONUÇ: …"
  const k = kucult(d);
  const hamBasliklar = hukumBasliklari(k);
  const alinti = alintilar(k, hamBasliklar);
  const sonCumle = sonCumleSonuBul(d, k, k.length);
  const parantezler = parantezAraliklari(k, 0);
  const sahipli = baskasininSozu(d, k, parantezler);
  const baskasi = sahipli ?? [];
  const sozler = ayrikla([...alinti, ...baskasi]);

  let belli = sahipli !== null;
  let cozulen: Fiil[] = [];
  let aktarilan: Fiil[] = []; // gövdede aktarılan alt mahkeme hükmü
  const kendiFiilleri = (bas: number, bolumde: boolean): Fiil[] => {
    const v = (cozulen = fiilleriBul(d, k, bas, k.length, bolumde));
    if (v.length > FIIL_AZAMI) return [];
    belli = durumlariVer(d, k, v, k.length, sonCumle, bolumde, sozler);
    if (!belli) return [];
    const h = v.filter((x) => x.durum === "H");
    if (bolumde) return h;
    // Başlıksız gövde anlatıyı da taşır: büyük harfli asıl hükümler her yerde, ötekiler yalnız kapanış cümlesinde sayılır. Küçük harfli fiil, son büyük harfli asıl
    // hükümden sonra gelmelidir (öncekiler temyiz sebebi olabilir: "sanığın kastı olmadığına, …").
    const kapanista = (x: Fiil): boolean => x.son > sonCumle;
    const buyukler = h.filter((x) => x.buyuk && x.duzey > 0);
    const asil = buyukler.filter((x) => x.duzey === 3).at(-1) ?? buyukler[0];
    const c = h.filter((x) => (x.buyuk ? x.duzey === 3 || kapanista(x) : (asil === undefined || x.i > asil.i) && kapanista(x)));
    if (!c.some(kapanista)) return [];
    // Kanun yolu kararında, ilk kanun yolu hükmünden önce büyük harfle geçen esas hükmü alt mahkemenin (ya da istemin) aktarımıdır; sonrakiler dairenin yeni hükmü olabilir.
    const ilk = c.findIndex((x) => kanunYoluHukmu(k, x));
    aktarilan = c.filter((x, i) => i < ilk && esasHukmu(k, x));
    return c.filter((x) => !aktarilan.includes(x));
  };

  const bozan = [...k.matchAll(BOLUMU_BOZAN)].at(-1)?.index ?? -1;
  const basliklar = alintiDisi(hamBasliklar, alinti);
  const gecerli = basliklar.filter((x) => x.bas > bozan);
  const guclu = gecerli.filter((x) => x.guclu).at(-1);

  let bas = guclu?.son ?? 0;
  let bolumde = guclu !== undefined;
  let h = bolumde && belli ? kendiFiilleri(bas, true) : [];
  if (h.length === 0 && belli) {
    bas = gecerli.filter((x) => x.anlatili).at(-1)?.son ?? 0; // öncesi süreçtir: aktarılan önceki bozma sonuç sanılmasın
    bolumde = false;
    h = kendiFiilleri(bas, false);
  }
  // Hüküm kalemlerinden biri oyçokluğuyla; alıntılanan karardaki oylama ("… tarihinde oy çokluğuyla karar verildi." ibarelerinin yazılmasına) bu kararın değildir.
  if (/oy\s?-?\s?çokluğu/u.test(atarakAl(k, bolumde ? bas : Math.max(sonCumle, 0), k.length, ayrikla(alinti), { i: 0 }))) karsiOy = true;

  let eksik = false;
  if (h.length > 0) {
    const temyiz = h.some((x) => KANUN_YOLU_FIILI.test(x.soz) || /temyiz|düzeltme/u.test(KANUN_YOLU_ISTEMI.exec(cumlecigi(k, x))?.[1] ?? ""));
    const surecSonu = gecerli.filter((x) => x.anlatili && x.son <= h[0]!.i).at(-1)?.son ?? 0;
    if (bolumde) {
      const once = fiilleriBul(d, k, surecSonu, bas, false);
      eksik = once.length <= FIIL_AZAMI && durumlariVer(d, k, once, bas, sonCumle, false, sozler) && araHukumVar(d, k, once, surecSonu, bas, temyiz);
    } else {
      const secilen = new Set([...h, ...aktarilan]);
      // Kanun yolu hükmüyle aynı cümlede ve satırda duran esas hükmü aktarım olmayabilir: "karşı davanın REDDİNE, asıl davaya ilişkin hükmün BOZULMASINA".
      const ayniYerde = Math.max(sonCumle, k.lastIndexOf("\n", h[0]!.i));
      eksik = aktarilan.some((x) => x.i > ayniYerde) || araHukumVar(d, k, cozulen.filter((x) => !secilen.has(x)), bas, h.at(-1)!.i, temyiz);
    }
    // Başkasının sözü diye atılan parçada bir hüküm varsa söylenir: ayrım yanılmış olabilir ("davanın REDDİNE, Üye A.B. yönünden davanın KABULÜNE, Üye C.D.'nin karşı oyuyla").
    eksik ||= biriIcinde(cozulen.filter((x) => x.duzey >= 2 && (bolumde || x.son > sonCumle)), baskasi);
    // Başlıksız kararda oylama, kapanıştan önceki cümlede de olabilir ("… İPTALİNE, Üye C.D.'nin karşı oyuyla.⏎Fazlaya ilişkin istemin REDDİNE"); anlatıdaki düşünce ve istemler oylama değildir.
    eksik ||= biriIcinde(cozulen.filter((x) => x.buyuk && x.duzey === 3), baskasi.filter(([a, b]) => OYLAMALI.test(k.slice(Math.max(a, b - 120), b))));
  }

  const atilan = aktarilan.length === 0 ? baskasi : ayrikla([...baskasi, ...aktarilanMetin(k, aktarilan, h[0]?.i ?? k.length)]);
  const kalemler = kalemleriKur(d, k, h, cozulen, bas, bolumde, basliklar, parantezler, atilan);
  const yaz = (azami: number): string | null => birlestir(kalemler, azami, eksik);
  const turler = [...new Set(kalemler.filter((x) => x.duzey === 3).map((x) => BELIRGIN.exec(x.soz)?.[0] ?? x.soz))].sort().join(" ");
  return { yaz, bulundu: kalemler.some((x) => x.duzey > 0), karsiOy, birdenCok: false, incelenen: esasin && yalnizYanKarar(kalemler, k) ? null : incelenen, metin, kunyeSonu, govdeSonu: kapanis.son, turler };
}

// --- içindekiler ---------------------------------------------------------------------------------------------------------------

const BASLIK_NO = /^(?:[0-9]{1,2}|[IVXLC]{1,6}|[A-ZÇĞİÖŞÜ])\s?[.)\-–/]+\s*/u;
/** Tek başına başlık sayılan sözcükler; öbür tek sözcüklü büyük harfli satırlar (soyadı, tablo hücresi, hüküm parçası) başlık değildir. */
const TEK_SOZCUK =
  /^(?:giriş|olay(?:lar)?|olgular|iddia(?:lar)?|savunma(?:lar)?|delil(?:ler)?|kanıt(?:lar)?|gerekçe|değerlendirme|inceleme|sonuç|hüküm|karar|netice|dava|cevap|yanıt|talep|istem|istinaf|temyiz|itiraz|özet|beyanlar|uyuşmazlık|giderim|mevzuat|bozma|direnme|feragat|ıslah|ekler)$/u;
/** Numarasız ve çok sözcüklü satır ancak bunlardan birini taşıyorsa başlıktır. */
const BASLIK_SOZU =
  /(?<![a-zA-ZÀ-ɏ])(?:olay|olgu|hukuk[iî]|mevzuat|değerlendir|gerekçe|incelen?me|iddia|savunma|sonuç|sonucu|hüküm|süre[cç]|karar|temyiz|istinaf|delil|kanıt|özet|yönünden|sebep|neden|itiraz|başvuru|dava|cevap|talep|talebi|istem|düşünce|yargılama|uyuşmazlı|bozma|direnme|metin|iptal|yürürlü|sorun|beyan|görüş|nitelendir|kapsam)/u;
/** Başlık olmayan büyük harfli satırlar: hüküm parçası ("REDDİNE", "OLDUĞUNA", "… KABULÜ İLE"), oylama, kalıp söz, bölünmüş satırın devamı. */
const BASLIK_DEGIL =
  /[ıiuüae]n[ae]$|[dt][ıiuü][ğk][ıiuü]n[ıiuü]$|oy\s?(?:birli|çoklu)|t ?ü ?r ?k m ?i ?l ?l|gereği\s?(?:görüş|düşün|konuş)|y ?a ?r ?g ?ı ?t ?a ?y (?:karar|ilam|k a|i l)|^incelenen|kararın(?:ın)?$|^gerekçeli karar|(?:kabulü|reddi|iptali)\sile$|yürürlüğe$|verilmesine yer$|^ve\s|["“”']madde|vek[aâ]let ücreti|yargılama gider|^harçlar|talebi kabul$/u;
/** Mahkeme ve taraf künyesi satırları. */
const KUNYE_SATIRI =
  /(?:heyeti|mahkemesi|mahkemeleri|dairesi|dairesi'?nin|başkanlığı|kurulu|komisyonu|müdürlüğü|savcılığı|numarası|\sno|tarihi|sayısı|vekil(?:i|leri)|taraf|hakimi|hâkimi|eden(?:ler)?|isteyen(?:ler)?|davada|dosyada|davacı(?:lar)?|davalı(?:lar)?|\((?:davacı|davalı)(?:lar)?\)|yoluna başvuran(?:lar)?)$|^(?:davacı|davalı|sanık|katılan)[a-zA-ZÀ-ɏ]{0,4}$/u;

/** İçindekiler için bakılan en çok satır ve en çok büyük harfli satır (ölçülen 20.896 kararda en çok 7.240 ve 710): süre üst sınırı. */
const SATIR_AZAMI = 20_000;
const BUYUK_SATIR_AZAMI = 2_000;

/** 3–80 karakterlik, bütünüyle büyük harfli, "ANAHTAR : değer" olmayan, en çok 4 rakamlı satır mı? */
function buyukBaslikMi(satir: string): boolean {
  const t = satir.trim();
  if (t.length < 3 || t.length > 80 || /:\s*\S/.test(t) || !/^[\p{Lu}0-9]/u.test(t) || t !== trBuyuk(t)) return false;
  return (t.match(/[a-zA-ZÀ-ɏ]/gu)?.length ?? 0) >= 3 && (t.match(/[0-9]/g)?.length ?? 0) <= 4;
}

/** "K A R A R" → "KARAR"; sözcük araları en az iki boşluksa korunur ("B Ö L G E  A D L İ Y E" → "BÖLGE ADLİYE"). */
function aralikliYaziyiBirlestir(t: string): string {
  if (!/^(?:[a-zA-ZÀ-ɏ]\s+){3,}[a-zA-ZÀ-ɏ][^a-zA-ZÀ-ɏ]*$/u.test(t)) return t;
  return t
    .split(/\s{2,}/)
    .map((x) => x.replace(/\s/g, ""))
    .join(" ");
}

/** Numara ve adına ayrılmış başlık satırı: "II-  İLK İNCELEME :" → { tam: "II- İLK İNCELEME", ad: "ilk inceleme", numarali: true }. */
type BaslikSatiri = { tam: string; ad: string; numarali: boolean };
function baslikSatiri(satir: string): BaslikSatiri {
  const tam = aralikliYaziyiBirlestir(satir).replace(/\s+/g, " ").replace(/[\s:;/.–-]+$/u, "");
  const no = BASLIK_NO.exec(tam)?.[0].length ?? 0;
  return { tam, ad: kucult(tam.slice(no)), numarali: no > 0 };
}
/** Başlık kaynakta ikinci satıra taşmış mı: "I. BAŞVURUNUN⏎KONUSU", "II- İLK⏎İNCELEME", "II.⏎OLAY VE OLGULAR", "1. HUKUKİ⏎NİTELENDİRME"? */
const sonrakiSatirdaSurer = (x: BaslikSatiri, y: BaslikSatiri): boolean =>
  !y.numarali && y.ad.length <= 40 && (/(?:\sve|\sile|[ıiuü]n|(?:^|\s)ilk)$/u.test(x.ad) || !/[a-zA-ZÀ-ɏ]{3}/u.test(x.ad) || (x.numarali && !/\s/.test(y.ad) && !TEK_SOZCUK.test(y.ad)));

/**
 * Karar metninin bölüm başlıkları: yalnız künye ile kararın kapanışı ARASINDAKİ büyük harfli satırlar (künye, imza ve karşı oy bölümü taranmaz), tekrarsız ve sırayla.
 * Büyük harfli hüküm parçası ("REDDİNE,"), soyadı ya da tablo hücresi başlık sayılmaz.
 */
export function kararBasliklari({ metin, kunyeSonu, govdeSonu }: Pick<KararOzeti, "metin" | "kunyeSonu" | "govdeSonu">, azami: number): string[] {
  const c: string[] = [];
  let bekleyen: BaslikSatiri | null = null; // devamı sonraki satırda olabilecek son başlık
  let bakilan = 0;
  let satirSayisi = 0;
  const yaz = (): void => {
    if (bekleyen !== null && (bekleyen.tam.match(/[a-zA-ZÀ-ɏ]/gu)?.length ?? 0) > 3 && !c.includes(bekleyen.tam)) c.push(bekleyen.tam);
    bekleyen = null;
  };
  for (let i = kunyeSonu, son: number; i < govdeSonu && c.length < azami && bakilan < BUYUK_SATIR_AZAMI && satirSayisi < SATIR_AZAMI; i = son + 1, satirSayisi++) {
    son = metin.indexOf("\n", i);
    if (son < 0 || son > govdeSonu) son = govdeSonu;
    const satir = son - i > 200 ? null : metin.slice(i, son).trim();
    if (satir === "") continue;
    if (satir === null || !buyukBaslikMi(satir)) {
      if (satir?.startsWith(":")) bekleyen = null; // "DAVA⏎: Alacak": künye anahtarıdır
      yaz();
      continue;
    }
    bakilan++;
    const x = baslikSatiri(satir);
    const degil = satir.endsWith(",") || BASLIK_DEGIL.test(x.ad);
    if (bekleyen !== null && !degil && sonrakiSatirdaSurer(bekleyen, x)) {
      bekleyen = { ...(bekleyen as BaslikSatiri), tam: `${(bekleyen as BaslikSatiri).tam} ${x.tam}` };
      yaz();
      continue;
    }
    yaz();
    if (degil) continue;
    const kunyeSatiri = KUNYE_SATIRI.test(x.ad);
    if (x.numarali ? !kunyeSatiri || /karar|incele/u.test(x.ad) : /\s/.test(x.ad) ? BASLIK_SOZU.test(x.ad) && !kunyeSatiri : TEK_SOZCUK.test(x.ad)) bekleyen = x;
  }
  yaz();
  return c.slice(0, azami);
}
