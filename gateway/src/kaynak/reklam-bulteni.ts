// Reklam Kurulu bülteni → kararlara bölünmüş, gerçek kişi adı maskelenmiş metin (Tur 13, Görev 4). Saf modül: ağ, saat, günlük yok.
//
// BÖLME. Karar `Dosya No: 2026/1001` satırıyla başlar; PDF'te bir üst satırda sırası (`12)`) durur, DOCX'te sıra belge metninde yoktur. Büyük harfli sektör başlığı (`SAĞLIK`)
// kararların arasındadır, önceki kararın gövdesine girmez.
//
// TARAF KAPALI DÜŞER. Taraf yalnız bütünüyle tek bir şirket ya da kurum unvanıysa görünür (`kesinUnvanMi`); kişi adının nasıl yazıldığına bakılmaz. Kalan her taraf `[taraf]` olur:
// gerçek kişi, kişiyle birlikte yazılmış şirket, iş kolu sözcüğü ya da eki olmayan işletme. Şirket olup da maskelenen taraf vardır; resmî belgenin bağlantısı zaten verilir.
//
// ARANAN ADLAR. Üç kaynaktan toplanır, tek kümede durur; başlık, konu ve gövde aynı maskeden ve aynı son denetimden geçer:
//   * maskelenen tarafın bütünü ve iş kolu dışındaki bütün sözcükleri → `[taraf]`; yan yana iki ad sözcüğü başka bir kararda geçiyorsa orada → `[gerçek kişi]`
//   * `… isimli kişi/şahıs/hekim` diye, unvanla (`Dr. …`), konuşma fiiliyle (`konuşan …`) ya da hitapla (`Sayın …`, `… Hanım`) anılan kişi, her kararda → `[gerçek kişi]`
//   * `@…`, sosyal ağ profil adresi ve `"…" isimli Instagram hesabı`, her kararda → `[hesap]` (hesap üçüncü bir kişinin olabilir). Yalnız şirketin kendi alan adıyla birebir aynı hesap aranmaz:
//     site adresi ve marka gövdede kalır.
// Ad, harf büyüklüğüne, eke ve Türkçe harfin düz yazılmasına bakılmadan, adreslerin içinde de aranır. Son denetim boşluk ve noktalamaya da bakmaz: ad orada hâlâ geçiyorsa (`U Y D U R M A`) o
// kararın gövdesi verilmez. Bunların dışında, işaretsiz anılan üçüncü kişinin adı kalabilir.
//
// RESİM SAYFA. Bir sayfası ya da sayfasının bir bölümü okunmayan bültende (`eksik`) aranan adların hepsi bilinmez: bir taraf ya da taraf listesinin bir bölümü resimde kalmış olabilir, adı bütün kararların gövdesinde ve
// konusunda geçebilir. Kararın sınırı da belirsizdir, okunan taraf satırı başka bir kararın olabilir. Bu yüzden orada hiçbir kararın metni, konusu ve tarafı verilmez, yalnız dosya numarası yazar.
//
// SIRADAN SÖZCÜK. En çok üç harfli, `SIRADAN`da olan ya da bültenin başka iki kararında küçük harfle geçen ad parçası (`Can`, `Deniz`) yalnız büyük harfle başlıyorsa ya da adın öbür parçasıyla
// yan yanaysa maskelenir: `deniz manzaralı` kalır.
//
// SÜRE. Bütün kalıpların yinelemesi sınırlıdır ya da tek karakter sınıfıdır; geriye bakışlar sabit pencerededir: süre metnin boyuyla orantılıdır.

import { maskele } from "../arsiv/normal";
import { kirp, tekSatir } from "../metin-kesimi";
import { trBuyuk } from "../turkce";
import { BOLUM_BASLIK_AZAMI, bultenMetni, type BultenBolumu } from "./bulten";
import { AdaptorHatasi } from "./hata";

export const GERCEK_KISI = "[gerçek kişi]";
export const HESAP = "[hesap]";
/** Şirket olduğu kanıtlanamayan taraf. */
export const TARAF = "[taraf]";
/** Toplantı numarası metinden doğrulanamayan bültenin ilk bölümünün başlığı. */
export const NUMARA_DOGRULANMADI = "Bülten numarası doğrulanmadı";

const VERILMEDI = "metni verilmedi, bültene bakın";
const KONU_AZAMI = 120;
/** Daha uzun «taraf» bir unvan değildir, etiketin ardındaki cümledir. */
const TARAF_AZAMI = 500;
/** Bir kararda aranan ad sayısının sınırı (örnekte en çok bir düzine). Aşan kararın gövdesi verilmez: aranmayan ad açıkta kalır, sınırsız liste süreyi karesel yapar. */
const ARANAN_AZAMI = 100;

/** İşlem sırasında maskelerin yerini tutan özel alan karakterleri: maskenin kendi sözcükleri («kişi», «hesap») ad diye aranmasın. Girdidekiler baştan atılır. */
const K = "\uE000";
const H = "\uE001";
const T = "\uE002";
type Maske = typeof K | typeof H | typeof T;
const MASKELER = /[\uE000-\uE002]|\[(?:gerçek kişi|hesap|taraf|TCKN|IBAN|KART|TELEFON|EPOSTA)\]/g;
const maskeyiYaz = (m: string): string => m.replaceAll(K, GERCEK_KISI).replaceAll(H, HESAP).replaceAll(T, TARAF);

const sozcukler = (s: string): string[] => s.split(/\s+/).filter(Boolean);

/** Karşılaştırma biçimi: küçük harf, imsiz (`İ I ı i` → `i`, `ş` → `s`). */
function sade(s: string): string {
  if (!/[^\0-\x7f]/.test(s)) return s.toLowerCase();
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");
}
const bitistir = (s: string): string => sade(s).replace(/[^a-z0-9]/g, "");
const duzSozcukler = (s: string): string => (sade(s).match(/[a-z0-9]+/g) ?? []).join(" ");

// --- sözcük kümeleri (hepsi `sade` biçimde) ----------------------------------------------------------------------------

const PLATFORM = "instagram|tiktok|youtube|facebook|twitter|x|linkedin|threads|telegram|whatsapp|pinterest|snapchat|twitch|kick";

/** Unvanın şirket olduğunu gösteren iş kolu sözcükleri. Ad olarak aranmazlar. */
const IS_KOLU = new Set(
  sozcukler(`ltd sti san tic as paz ith ihr sanayi ticaret pazarlama ithalat ihracat limited anonim hizmet hizmetleri hizmetler urun urunleri urunler malzemeleri sistemleri magaza magazasi magazalar magazacilik market
    guzellik salonu salon merkezi merkez klinik klinigi poliklinik poliklinigi muayenehanesi hastane hastanesi saglik medikal estetik bakim spa center clinic studio kuafor berber eczane eczanesi optik
    gida tekstil giyim moda butik ayakkabi canta valiz taki pirlanta kuyumculuk aksesuar mobilya dekorasyon insaat yapi emlak gayrimenkul yatirim otomotiv oto petrol tamir servis servisi teknik elektrik elektronik
    bilisim yazilim teknoloji iletisim telekomunikasyon mobil internet dijital medya haber reklam reklamcilik ajans ajansi danismanlik organizasyon egitim kurs kursu akademi yayin yayincilik televizyon gazete gazetesi radyo
    ic dis agiz beauty turizm seyahat otel otelcilik pansiyon restoran restaurant kafe cafe lokanta firin pastane cicekcilik temizlik kozmetik kirtasiye oyuncak nakliyat tasimacilik lojistik perakende enerji tarim sigorta madencilik
    kooperatifi vakfi dernegi odasi birligi universitesi bakanligi belediyesi bankasi holding`),
);
/** Kişiyi de şirketi de göstermeyen sözcükler: bağlaçlar, sosyal ağ adlarıyla adreslerinin sabit parçaları, bültenin etiketleri. */
const GENEL = new Set([
  ...IS_KOLU,
  ...PLATFORM.split("|"),
  ...sozcukler(`ve veya ile isimli adli rumuzlu ait hesabi hesap kullanici sayfasi sahis sahsi firma firmasi isletme isletmesi sirket sirketi sahibi yetkilisi ayni farkli
    reel reels stories explore watch groups pages profile share sikayet tespitler degerlendirme yayinlandigi yayimlandigi dosya`),
]);

/** Ad ya da soyadı olarak da kullanılan sözcükler. */
const SIRADAN = new Set(
  sozcukler(`deniz gunes yildiz yildirim simsek yagmur toprak cicek umut baris sevgi ozgur savas zafer bahar gonul ipek inci elmas altin gumus demir demirci celik kaya bulut ruzgar irmak pinar damla
    duygu hayat hayal dilek arzu emel ozlem hasret sevinc nese seher safak yaprak filiz fidan orman dogan sahin aslan arslan kartal kurt ceylan kilic polat tunc bakir guven temel onur gurur cesur yigit
    uysal sakin soylu zengin guzel kara akin usta uzun kucuk buyuk genc yeni cinar selvi lale gonca karanfil kiraz badem eser sanat devrim evren dunya ufuk tarih basak ferah huzur mutlu saglam yaman
    avci bilge bilgin candan engin derin keskin parlak akarsu dere tepe sari beyaz siyah kizil gercek kisi ornek asker sozen`),
);
const adDaOlan = (s: string): boolean => s.length < 4 || SIRADAN.has(s);
/** Kişi gösteren ad: ardından gelen ek serbesttir, yapım eki değil (`hastalık`, `kişisel`, `uzmanlık` uymaz). */
const EK = "(?:l[ae]r)?(?:[iu]m?)?(?:n?[iu]n|[yns]?[iu]|[yn]?[ae]|n?[dt][ae]n?|[yn]?l[ae]|nc[ae]|c[ae])?";
const HESAP_ARDI = new RegExp(`^\\s+(?:(?:sosyal|medya|paylasim|internet|web|resmi|kisisel|kurumsal|ticari|satici|kullanici|ve|bir|${PLATFORM})\\s+){0,5}(?:hesa[bp]|sayfa|profil|kanal|kullanici)`);
/** Kişi gösteren rol. Ardından gelen ürün adına bakılmaz (`isimli hasta bezi` ile `isimli hasta bezi açtı` ayrılamaz): ürün adı da maskelenir. */
const ROL =
  "(?:kisi|sahis|sahs|hekim|doktor|uzman|diyetisyen|psikolog|fizyoterapist|avukat|eczaci|estetisyen|influencer|fenomen|sanatci|sarkici|sunucu|sporcu|futbolcu|vatandas|ogretmen|antrenor|egitmen|gazeteci|yazar|youtuber|manken" +
  `|hoca|mudur|yetkili|sahi[bp]|danisan|tuketici|ogrenci|hasta(?!ne)|musteri|kuafor|oyuncu|unlu|kadin|erke[kg]|cocu[kg])${EK}(?![a-z0-9])`;
const KISI_ARDI = new RegExp(`^\\s+(?:(?:bir|gercek|dis|aile|estetik|uzman|unlu|genc|kucuk|sosyal|medya|isletme|firma|sirket)\\s+){0,3}${ROL}`);
const ROL_SOZCUGU = new RegExp(`^${ROL}$`);
/** Ad ya da soyadı olarak kullanılmayan görev sözcükleri. */
const GOREV = new RegExp(`^(?:mudur|baskan|yardimci|kurucu|orta[gk]|sahi[bp]|yetkili|ceo|temsilci|koordinator|direktor|sorumlu|uye|sozcu)${EK}$`);
/** Adın önüne ya da ardına büyük harfle de yazılan görev ve makam. */
const MAKAM_KOKU =
  "(?:mudur|(?:cumhur)?baskan|yardimci|kurucu|orta[gk]|sahi[bp]|yetkili|ceo|temsilci|koordinator|direktor|sorumlu|uye|sozcu|vali|bakan|kaymakam|rektor|dekan|hakim|savci|mustesar|elci|muhtar|milletvekil)";
const MAKAM = new RegExp(`^(?!(?:valide|hakime)$)${MAKAM_KOKU}(?:[iu]?m[iu]z)?${EK}$`);
const EKSIZ_MAKAM = new RegExp(`^${MAKAM_KOKU}$`);
/** İyelik eki almış makam ya da kurum (`müdürü`, `valisi`, `kuruluna`). Yalın hâli i/u ile biten makam (`vali`, `valinin`, `elçiyi`) iyelikli değildir. */
const IYELIKLI = new RegExp(`^(?!${MAKAM_KOKU}(?:n[iu]n)?$).*[^y][iu](?:n[a-z]{1,3})?$`);
/** Makamın önünde duran kurum ve yer sözcükleri: `Örnekil Büyükşehir Belediye Başkanı`. */
const KURUM = /^(?:genel|il|ilce|(?:buyuksehir|cumhuriyet|asliye|belediye|kurul|kurum|mahkeme|meclis|komisyon|heyet|(?:vali|baskan|mudur|bakan|kaymakam|rektor|dekan|savci)l[iu][kg])[a-z]*)$/;
const ISLETME_ARDI = /^\s+(?:isletme|satici|(?:guzellik\s+)?(?:salon|merkez)|klini[kg]|muayenehane|magaza|firma|kurulus|sirket|kuafor|butik|atolye)/;

// --- taraf ------------------------------------------------------------------------------------------------------------

/** Yabancı ve baş harfli ekler özgün yazımıyla, noktasıyla aranır: `İnç`, `Aş` soyadı, çıplak `A.Ş.` baş harf olabilir. */
const NOKTALI_EK = /(?:(?<=\s|\p{L}{2}\.)A\. ?[ŞS]\.?|\s(?:Inc\.|INC\.|Corp\.?|CORP\.?|B\. ?V\.?|S\. ?A\.?|S\. ?[pP]\. ?A\.?))$/u;
const KURUM_EKI = "kooperatifi|vakfi|dernegi|(?<!(?:guzellik|bakim|masaj|makyaj|terapi|oyun)\\s)odasi|birligi|universitesi|bakanligi|belediyesi|bankasi|holding";
const SOZCUK_EK = new RegExp(`[\\s.](?:anonim sirketi|limited sirketi|(?:ltd|koll|kom)\\.? ?sti\\.?|ltd\\.?|llc|gmbh|(${KURUM_EKI}))$`);

/** Unvanın tüzel kişi ekinden önceki kısmı (`sade`; kurum eki kendisi de kalır), ek yoksa ya da önünde sözcük yoksa `null`. */
function ektenOnce(unvan: string): string | null {
  const u = tekSatir(unvan);
  const noktali = NOKTALI_EK.exec(u);
  const s = noktali === null ? sade(u) : sade(u.slice(0, noktali.index));
  const ek = noktali === null ? SOZCUK_EK.exec(s) : null;
  if (noktali === null && ek === null) return null;
  const once = ek === null ? s : s.slice(0, ek.index);
  return /[a-z]{2}/.test(once) ? `${once} ${ek?.[1] ?? ""}` : null;
}

/** Unvan tüzel kişi ekiyle mi bitiyor? */
export const tuzelKisiMi = (unvan: string): boolean => ektenOnce(unvan) !== null;

/** İş kolu dışında kalan sözcüklerin sınırı: `Ad Soyad Unvan Gıda A.Ş.` en az üç taşır. */
const AYIRT_EDICI_AZAMI = 2;

/**
 * Taraf bütünüyle tek bir şirket ya da kurum unvanı mı? Ek yalnız sonda, en az bir iş kolu sözcüğü, en çok `AYIRT_EDICI_AZAMI` başka sözcük; bağlaç, virgül, eğik çizgi ve tire yalnız iki iş kolu sözcüğünün
 * arasında (`Gıda ve Tekstil`), tire ayrıca tek harften sonra (`E-Ticaret`). Başka her durumda `false`: yanına bir kişi yazılmış olabilir. `Ad Soyad Gıda Ltd. Şti.` bir unvandır ve görünür.
 */
function kesinUnvanMi(taraf: string): boolean {
  const once = ektenOnce(taraf);
  if (once === null || !/^[\p{L}\p{M}.,&/+–\s-]+$/u.test(taraf) || ALAN_ADI.test(taraf) || /(?:^|[\s.])(?:a\. ?s|ltd|sti|anonim|limited)(?![a-z])/.test(once)) return false;
  const parcalar = once.replace(/(?<![a-z])([a-z])-/g, "$1 ").replace(/[,&/+–-]/g, " ve ").split(/[\s.]+/).filter(Boolean);
  const isMi = (i: number): boolean => IS_KOLU.has(parcalar[i] ?? "");
  const bagMi = (p: string): boolean => p === "ve" || p === "ile";
  if (parcalar.some((p, i) => bagMi(p) && !(isMi(i - 1) && isMi(i + 1)))) return false;
  return parcalar.some((_, i) => isMi(i)) && parcalar.filter((p, i) => !isMi(i) && !bagMi(p)).length <= AYIRT_EDICI_AZAMI;
}

// --- bir kararda aranan adlar -------------------------------------------------------------------------------------------

/** `sade` biçimdeki sözcük olağan metinde de geçer mi? */
type SiradanMi = (s: string) => boolean;

class Aranan {
  /** Ad sözcüğü ya da bitişik hesap adı → maskesi. */
  readonly ad = new Map<string, Maske>();
  /** Yan yana iki ad sözcüğünün bitişik yazımı, iki sırayla (`orneksoy`) → maskesi. */
  readonly bitisik = new Map<string, Maske>();
  /** İş kolu sözcüğü taşıyan adlar (`zirtapoz berber`): o sözcük tek başına aranmaz, ad bütün olarak aranır. */
  readonly diziler = new Set<string>();
  /** `ARANAN_AZAMI` aşıldı mı? */
  tasti = false;

  constructor(
    readonly siradan: SiradanMi,
    readonly tarafGizli: boolean,
    /** Görünen şirketin unvanındaki sözcükler. */
    private readonly unvan: ReadonlySet<string> = new Set(),
    /** Şirketin kendi alan adları (`ornekgida`). */
    private readonly alanAdlari: ReadonlySet<string> = new Set(),
  ) {}

  #ekle(s: string, maske: Maske): void {
    if (!/[a-z]/.test(s)) return; // yalnız rakam: `6502` bir ad değildir
    if (this.ad.size >= ARANAN_AZAMI) this.tasti = true;
    else if (!this.ad.has(s)) this.ad.set(s, maske);
  }

  kisi(ad: string, maske: Maske): void {
    const dizi = duzSozcukler(ad);
    if (maske === K && dizi.split(" ").some((w) => IS_KOLU.has(w))) this.diziler.add(dizi);
    if (this.diziler.size > ARANAN_AZAMI) this.tasti = true;
    let onceki: string | null = null;
    const hesapsiz = ad.replace(/@[\p{L}\p{N}_.-]+/gu, (h) => {
      if (bitistir(h).length > 2) this.#ekle(bitistir(h), H);
      return " ";
    });
    for (const m of hesapsiz.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      const s = sade(m[0]);
      if (this.tasti) return;
      if (s.length < 2 || UNVAN_SADE.has(s) || GENEL.has(s)) continue;
      this.#ekle(s, maske);
      if (onceki !== null) for (const b of [onceki + s, s + onceki]) if (!this.bitisik.has(b)) this.bitisik.set(b, maske);
      onceki = s;
    }
  }

  /** Görünen şirketin kendi adı mı? */
  sirketinAdiMi(ad: string): boolean {
    return duzSozcukler(ad).split(" ").every((w) => this.unvan.has(w));
  }

  /** Sözcükler bir kişinin adı olabilir mi? Hepsi bültenin olağan sözcüğüyse (`Doktor Kontrolünde Güvenle`) hayır. */
  kisiAdiMi(ad: string): boolean {
    const s = sozcukler(sade(ad)).map((w) => w.replace(/\.$/, ""));
    return s.length > 1 && (s.some((w) => !this.siradan(w)) || s.every(adDaOlan));
  }

  /** Anılan kişinin maskesi: adı tarafın adıyla ortaksa tarafın kendisidir. */
  maskesi(ad: string): Maske {
    return sozcukler(ad).some((w) => this.ad.get(bitistir(w)) === T) ? T : K;
  }

  /** Kişiyi `aranan`a ekler, yerine yazılacak maskeyi döner. */
  anilan(ad: string): Maske {
    const maske = this.maskesi(ad);
    this.kisi(ad, maske);
    return maske;
  }

  hesap(ad: string): void {
    const s = bitistir(ad);
    if (s.length > 3 && !GENEL.has(s) && !this.alanAdlari.has(s)) this.#ekle(s, H);
    const w = sozcukler(ad);
    // `“Ad Soyad” isimli Instagram hesabı`: sözcükleri de aranır; işletmenin ve görünen şirketin adı değilse.
    if (w.length < 5 && w.every((p) => /^\p{Lu}[\p{L}\p{M}-]+$/u.test(p) && !GENEL.has(sade(p)) && !this.unvan.has(sade(p))) && this.kisiAdiMi(ad)) this.anilan(ad);
  }

  /** Adres ya da hesap biçimli dizgi aranan bir adı taşıyor mu? En çok üç harfli ad yalnız iki noktalama arasında tek başınaysa sayılır (`gece.com` içindeki `Ece` değil). */
  adresteGecer(adres: string): boolean {
    const s = sade(adres);
    const b = s.replace(/[^a-z0-9]/g, "");
    for (const c of this.bitisik.keys()) if (c.length > 4 && b.includes(c)) return true;
    let parcalar: Set<string> | null = null;
    for (const a of this.ad.keys()) if (a.length > 3 ? b.includes(a) : (parcalar ??= new Set(s.split(/[^a-z0-9]+/))).has(a)) return true;
    return false;
  }

  /** Boşluk ve noktalama atılınca ad görünüyor mu? Kısa ad aranmaz: komşu sözcüklerin birleşiminde rastgele çıkar. */
  kaldiMi(metin: string): boolean {
    const b = sade(metin.replace(MASKELER, "|")).replace(/[^a-z0-9|]/g, "");
    for (const c of this.bitisik.keys()) if (c.length > 5 && b.includes(c)) return true;
    for (const a of this.ad.keys()) if (a.length > 5 && !this.siradan(a) && b.includes(a)) return true;
    return false;
  }
}

// --- hesap ve kişi olarak anılan adlar ---------------------------------------------------------------------------------

const TIRNAK = new Set('"“”„«»');
const PENCERE = 200;
const ANMA = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:isimli|adlı|rumuzlu|adresli|(?:adında|isminde)(?:ki)?)(?![\\p{L}\\p{N}])|["”“»](?=\\s{1,3}(?:kullanıcı\\s{1,3})?(?:(?:Instagram|TikTok|YouTube|Facebook|Twitter|X|sosyal\\s{1,3}medya)\\s{1,3})?(?:kullanıcı\\s{1,3})?hesa[bp])`,
  "gu",
);
const ALAN_ADI = /https?:\/\/|www\.|\.(?:com|net|org|tr|info|biz|shop|store|online|site|app|me|be|co|io|tv|ee|gl|gen|av|dr)(?![\p{L}\p{N}])/iu;
const SOSYAL_KOK = "(?:^|[^a-z0-9-])(?:instagram|tiktok|youtube|facebook|fb|twitter|x|linkedin|threads|pinterest|snapchat|twitch|kick|telegram|whatsapp|youtu|t|wa|linktr|nsosyal|bsky)\\.(?:com|net|be|me|ee|tv|app)/+";
const SOSYAL_PROFIL = new RegExp(`${SOSYAL_KOK}[a-z0-9@_.?%#-]`);
const SOSYAL_CIPLAK = new RegExp(`${SOSYAL_KOK}$`);

const BUYUK_BAS = /^\p{Lu}/u;

type Aralik = { bas: number; bit: number; tirnakli: boolean };

/** `ust`ten geriye, `alt`tan öteye geçmeden: anılan ad ya da adlar (`"a", "b" ve "c" isimli`). */
function anilanlar(m: string, alt: number, ust: number): Aralik[] {
  const cikan: Aralik[] = [];
  const bosluk = (i: number): number => {
    while (i > alt && /\s/.test(m[i - 1]!)) i--;
    return i;
  };
  let son = bosluk(ust);
  for (const ek of ["kullanıcı", "ait"]) if (m.slice(Math.max(alt, son - ek.length), son) === ek) son = bosluk(son - ek.length);
  while (son > alt && TIRNAK.has(m[son - 1]!)) {
    const bit = son - 1;
    let bas = bit;
    while (bas > alt && !TIRNAK.has(m[bas - 1]!)) bas--;
    const ic = m.slice(bas, bit);
    if (bas === alt || ic === "" || ic.length > 80 || /^\s|;/.test(ic)) {
      if (ic !== "") cikan.push({ bas: bit - /\S*$/.exec(ic)![0].length, bit, tirnakli: true }); // açan tırnak yok: yalnız son sözcük
      return cikan;
    }
    cikan.push({ bas, bit, tirnakli: true });
    son = bosluk(bas - 1);
    const ayrac = /(?:,|\s(?:ve|veya|ile))$/.exec(m.slice(Math.max(alt, son - 6), son));
    if (ayrac === null) return cikan;
    son = bosluk(son - ayrac[0].length);
  }
  if (cikan.length > 0 || son === alt) return cikan;
  // Tırnaksız: son sözcük; büyük harfle başlıyorsa önündeki büyük harfli en çok üç sözcükle.
  const sozcukBasi = (i: number): number => {
    while (i > alt && !/[\s"“”„«»:;,()]/.test(m[i - 1]!)) i--;
    return i;
  };
  let bas = sozcukBasi(son);
  if (bas === son) return [];
  for (let k = 0; k < 3 && BUYUK_BAS.test(m[bas]!); k++) {
    const bit = bosluk(bas);
    const once = sozcukBasi(bit);
    if (once === bit || bit === bas || !BUYUK_BAS.test(m[once]!) || /['’]|\p{L}{4}\.$/u.test(m.slice(once, bit))) break; // ek almış sözcük ve biten cümle ada katılmaz
    bas = once;
  }
  return [{ bas, bit: son, tirnakli: false }];
}

/** Hesap ya da kişi olarak anılan adları maskeler ve `aranan`a ekler. */
function anilanlariMaskele(m: string, aranan: Aranan): string {
  let cikti = "";
  let son = 0;
  for (const e of m.matchAll(ANMA)) {
    const tirnak = TIRNAK.has(e[0]);
    const ust = e.index + (tirnak ? 1 : 0);
    const metni = (a: Aralik): string => m.slice(a.bas, a.bit);
    const adlar = anilanlar(m, Math.max(son, ust - PENCERE), ust)
      .reverse()
      .filter((a) => !GENEL.has(sade(metni(a))) && !/^[\uE000-\uE002]$/.test(metni(a)));
    if (adlar.length === 0) continue;
    const ard = sade(m.slice(e.index + e[0].length, e.index + e[0].length + 100));
    const kullanici = /kullanıcı\s{1,3}$/.test(m.slice(Math.max(0, ust - 12), ust));
    const hesap = tirnak || kullanici || HESAP_ARDI.test(ard);
    const kisi = !hesap && e[0] !== "adresli" && (KISI_ARDI.test(ard) || (aranan.tarafGizli && ISLETME_ARDI.test(ard)));
    if (!hesap && !kisi) continue;
    for (const a of adlar) {
      const kucuk = !a.tirnakli && /^\p{Ll}+$/u.test(metni(a));
      if (kucuk && kisi) {
        const once = /(?:^|\s)(\p{Ll}{2,30})\s{1,3}$/u.exec(m.slice(Math.max(son, a.bas - 40), a.bas)); // `ad soyad isimli kişi`
        if (once !== null && !aranan.siradan(sade(once[1]!)) && !GENEL.has(sade(once[1]!))) a.bas -= once[0].trimStart().length;
      }
      const ad = metni(a);
      const s = sade(ad);
      if (kucuk && hesap && aranan.siradan(s)) continue;
      if (hesap && ALAN_ADI.test(ad) && !SOSYAL_PROFIL.test(s) && (e[0] === "adresli" || (!kullanici && /^\s+(?:internet\s+|web\s+)?sayfa/.test(ard)))) continue; // site adresi: adres kuralı bakar
      if (hesap) aranan.hesap(ad);
      cikti += m.slice(son, a.bas) + (hesap ? H : aranan.anilan(ad));
      son = a.bit;
    }
  }
  return cikti + m.slice(son);
}

const UNVANLAR = ["Prof", "Doç", "Dr", "Dt", "Op", "Opr", "Uzm", "Dyt", "Ecz", "Av", "Fzt", "Psk", "Kln", "Vet", "Hek", "Yrd", "Arş", "Öğr", "Gör"];
/** Yalnız başka bir unvanın ardında unvandır: `Örnek Med. Cihaz` bir işletmedir. */
const UNVAN_ARDI = "(?:Üyesi\\s{1,4}|(?:[Mm]ed|MED|[Dd]ent|DENT)\\.\\s{0,4}){0,2}";
const UNVAN_SADE = new Set([...UNVANLAR.map(sade), "med", "dent"]);
/** Büyük harfli sözcükler; önlerinde ve ilkinden sonra baş harf olabilir: `Z. Ad Ö. Soyad`. */
const AD_DIZISI = (() => {
  const ad = "\\p{Lu}[\\p{L}\\p{M}-]{1,30}";
  return `(?:\\p{Lu}\\.\\s{0,2}){0,3}${ad}(?:\\s{1,4}(?:\\p{Lu}\\.\\s{0,2})?${ad}){0,4}`;
})();
const UNVANLI = (() => {
  const yazim = UNVANLAR.flatMap((u) => [u, u.toUpperCase(), u.toLowerCase()]).join("|");
  const acik = ["Doktor", "Profesör", "Avukat", "Eczacı", "Diyetisyen", "Psikolog", "Fizyoterapist", "Estetisyen", "Hekim", "Hekimi"].flatMap((u) => [u, trBuyuk(u), u.toUpperCase()]).join("|");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])((?:(?:${yazim})\\.\\s{0,4}${UNVAN_ARDI}|(?:Dr|DR|Dt|DT|${acik}|(?:Klinik|KLİNİK)(?=\\s{1,4}P[sS]))\\s{1,4}){1,6}["“”„«]?)(${AD_DIZISI})`,
    "gu",
  );
})();

/** Büyük harfli sözcük dizisinin ad olan başı: ilk iş kolu sözcüğünde biter (dizinin ya da satırın sonunda, tek sözcüğün ardındaysa soyadıdır: `Ad Berber`); içinde bütünü büyük harfli sözcük (`SOYAD`) varsa ondan sonraki ilk küçük harflide ya da bültenin olağan sözcüğünde. Baş harf olmayan ilk iki sözcük
 * bundan ayrıktır: `AD Soyad`; yalnız açık yazılmış unvanın ardında olağan sözcük ikinci sırada da bitirir: `DOKTOR ONAYLI KREM`. */
function adinBasi(dizi: string, siradan: SiradanMi, acikUnvan = false): string {
  let bit = 0;
  let sayi = 0;
  let soyadi = false;
  for (const w of dizi.matchAll(/[^\s.]+\.?/gu)) {
    const s = sade(w[0]);
    const buyuk = /^\p{Lu}[\p{Lu}\p{M}-]*\.?$/u.test(w[0]);
    const isSoyadi = IS_KOLU.has(s) && bit > 0 && !/\s/.test(dizi.slice(0, bit)) && /^(?:\n|$)/.test(dizi.slice(w.index + w[0].length));
    const olagan = siradan(s) && !adDaOlan(s);
    if ((GENEL.has(s) && !isSoyadi) || (soyadi && (buyuk ? olagan && (sayi > 1 || acikUnvan) : sayi > 1))) break;
    bit = w.index + w[0].length;
    if (w[0].endsWith(".")) continue;
    sayi++;
    soyadi ||= buyuk;
  }
  return dizi.slice(0, bit);
}

/** `Op. Dr. Ad SOYAD …` → `Op. Dr. [gerçek kişi] …`. Açık yazılmış unvanın (`Doktor`) ardındaki sözcükler ancak bir kişi adı olabiliyorsa maskelenir. */
function unvanlilariMaskele(m: string, aranan: Aranan): string {
  return m.replace(UNVANLI, (_, unvan: string, dizi: string) => {
    const acik = /\p{L}{4}\s*["“”„«]?$/u.test(unvan);
    const ad = adinBasi(dizi, aranan.siradan, acik);
    if (ad === "" || (acik && !aranan.kisiAdiMi(ad))) return unvan + dizi;
    return unvan + aranan.anilan(ad) + dizi.slice(ad.length);
  });
}

const KISI_ONU =
  /(?<![\p{L}\p{N}])(?:(?:[Kk]onuşan|belirten|söyleyen|diyen|açıklayan|anlatan|vurgulayan|kaydeden|aktaran|ifade\s{1,3}eden|dile\s{1,3}getiren|(?:açıklama|konuşma)\s{1,3}yapan)\s{1,4}|([Ss]ayın|SAYIN|S[nN]\.)(?:\s{1,4}|(?<=\.)))/gu;
const AD_BASTA = new RegExp(`^((?:(?:Sayın|SAYIN)\\s{1,4})?["“”„«]?)(${AD_DIZISI})`, "u");

/** Metnin başındaki büyük harfli dizi bir şirket ya da kurum unvanıyla mı başlıyor? */
function unvanlaBaslar(m: string): boolean {
  const dizi = /^(?:(?:\p{Lu}\S*|ve)\s+){0,9}\p{Lu}\S*/u.exec(m)?.[0] ?? "";
  return [...dizi.matchAll(/\S+/gu)].some((w) => kesinUnvanMi(dizi.slice(0, w.index + w[0].length).replace(/(?:['’]\p{Ll}*)?[,;:]?$/u, "")));
}

/** Noktası cümle sonu olmayan kısaltmalar. Tek harf zaten sayılmaz. */
const KISALTMA = new Set([...UNVAN_SADE, ...sozcukler("as ltd sti san tic paz ith ihr koll kom univ muh ins")]);
/**
 * Metnin içinde bir cümle bitiyor mu? İyelikli kurumla biten sayılmaz: `Sayın Rekabet Kurumu. Kurul` yazımında öndeki sözcükler kurumun adıdır, `Sayın Ad Soyad Müdürü. Kurul` yazımında kişinin.
 * İyeliksiz kurum sözcüğü soyadı da olabilir (`Sayın Ad Kurum.`): metnin sonunda da sayılır.
 */
const cumleBiter = (m: string): boolean =>
  [...m.matchAll(/(\p{L}{2,})\.\s+(?=(\S?))/gu)].some((w) => {
    const s = sade(w[1]!);
    return KURUM.test(s) ? !IYELIKLI.test(s) : w[2] !== "" && !KISALTMA.has(s);
  });

/**
 * `konuşan Örnek Otel Genel Müdürü Ad Soyad`, `Sayın Ad Soyad Başkan`: ad görev sözcüklerinin ardında ya da önündedir. Şirket ve kurum adı kişi sayılmaz; tek sözcük yalnız `Sayın`ın ardında ve eksiz makamın önünde addır.
 *
 * Aynı metin iki kez okunur. `dar`: yalnız konuşma fiili, yalnız son `GOREV`in ardı; oradaki büyük harfli dizi bütünüyle addır (`Ad Hakim Soyad`, `Ad Soyad Kurula`). Geniş okuma (makam, kurum) sonra gelir ve yalnız ekler:
 * makam ya da kurum sözcüğü, dar okumanın gizlediği adı açamaz.
 */
function onuIsaretlileriMaskele(m: string, aranan: Aranan, dar: boolean): string {
  let cikti = "";
  let son = 0;
  const isaretler = [...m.matchAll(KISI_ONU)];
  for (const [i, e] of isaretler.entries()) {
    const sayin = e[1] !== undefined;
    if (dar && sayin && e.index >= son) continue; // önceki adın içinde kalan `Sayın`ın ardına dar okuma da bakar: `konuşan Ad Soyad\nSayın Ad Soyad`
    const ust = e.index + e[0].length;
    const ard = m.slice(ust, Math.min(ust + 160, isaretler[i + (dar ? 3 : 1)]?.index ?? m.length)); // `konuşan Sayın Ad Sayın`
    const gorevler: { s: string; bas: number; bit: number }[] = []; // bitişik olanlar tek
    for (const p of ard.matchAll(/(\S+)\s*/gu)) {
      const w = /^\p{L}*/u.exec(p[1]!)![0];
      const s = sade(w);
      const kucuk = !BUYUK_BAS.test(w);
      if (dar ? GOREV.test(s) || (kucuk && ROL_SOZCUGU.test(s) && !/^(?:kadin|erke[kg]|cocu[kg]|unlu$)/.test(s)) : MAKAM.test(s) || KURUM.test(s) || (kucuk && ROL_SOZCUGU.test(s)))
        gorevler.push({ s, bas: gorevler.at(-1)?.bit === p.index ? gorevler.pop()!.bas : p.index, bit: p.index + p[0].length });
      else if (kucuk && !GENEL.has(s) && !(dar ? /^(?:genel|unlu)$/ : /^genc$/).test(s)) break;
      if (/[,;:!?"”»]$/.test(p[1]!)) break;
    }
    const adlar: [bas: number, bit: number][] = [];
    for (let j = gorevler.length; j >= (dar ? gorevler.length : 0); j--) {
      const bas = gorevler[j - 1]?.bit ?? 0;
      const sag = gorevler[j];
      const bitisik = sag !== undefined && !/(?:^|\s)\p{Ll}/u.test(ard.slice(bas, sag.bit)) && !cumleBiter(ard.slice(bas, sag.bit)); // görev büyük harfli; arada küçük harfli sözcük ve biten cümle yok
      // `Örnek Deneme Müdürü [maske]`, `Sayın Örnek Deneme Kurulu`: iyelikli görevin önündeki sözcükler kurumun adıdır.
      if (bitisik && IYELIKLI.test(sag.s) && (/^[\uE000\uE002]/.test(ard.slice(sag.bit)) || (sayin && KURUM.test(sag.s)))) continue;
      const dizi = AD_BASTA.exec(ard.slice(bas, sag?.bas).trimEnd());
      if (dizi === null) continue;
      const ad = adinBasi(dizi[2]!, aranan.siradan);
      const yer = bas + dizi[1]!.length;
      const s = sade(ad);
      const genel = UNVAN_SADE.has(s) || /(?<!^te)m[iu]z$|^(?:ilgili|hanimefendi|beyefendi)$/.test(s) || ROL_SOZCUGU.test(s) || (aranan.siradan(s) && !adDaOlan(s)); // `Sayın Müşterimiz`
      const tek = (EKSIZ_MAKAM.test(sag?.s ?? "") || (sayin && !bitisik)) && !/\s/.test(ad) && !genel;
      if (ad !== "" && (tek || dizi[1]!.length > 1 || aranan.kisiAdiMi(ad)) && !aranan.sirketinAdiMi(ad) && !unvanlaBaslar(ard.slice(yer))) adlar.unshift([yer, yer + ad.length]); // `length > 1`: `konuşan Sayın Ad`
    }
    for (const [bas, bit] of adlar) {
      if (ust + bit <= son) continue; // bütünüyle maskelenmiş yerin içinde: `son` geri gitmez
      cikti += m.slice(son, ust + bas) + aranan.anilan(ard.slice(bas, bit));
      son = ust + bit;
    }
  }
  return cikti + m.slice(son);
}

const HITAPLI = new RegExp(`(?<![\\p{L}\\p{N}])${AD_DIZISI}(?=\\s{1,3}(?:Hanım|HANIM|Bey|BEY)(?:(?:efendi|EFENDİ)(?!\\p{L})|(?!\\p{L})( \\p{Lu}\\p{L}*[ıiuü](?!\\p{L}))?))`, "gu");

/**
 * `Ad Soyad Hanım`, `Ad Bey`. Ad hitaptan geriye okunur; hitabın önündeki iş kolu, görev ya da olağan sözcük, önünde ad varsa ada girer (`Ad Berber Hanım`), yoksa hitap geneldir (`Müdür Bey`).
 * `Ad Hanım Çantası` tek sözcüklüyse ürün ya da işletme adıdır.
 */
function hitaplilariMaskele(m: string, aranan: Aranan): string {
  return m.replace(HITAPLI, (dizi: string, tamlama: string | undefined) => {
    const sozler = [...dizi.matchAll(/[^\s.]+\.?/gu)];
    const adMi = (i: number): boolean => {
      const s = i < 0 ? "ve" : sade(sozler[i]![0]);
      return !GENEL.has(s) && !/^(?:bu|bir|her|sayin)$/.test(s) && !MAKAM.test(s) && !ROL_SOZCUGU.test(s) && (adDaOlan(s) || !aranan.siradan(s));
    };
    const son = sozler.length - 1;
    let ilk = adMi(son) ? son : son - 1;
    if (!adMi(ilk)) return dizi;
    while (adMi(ilk - 1)) ilk--;
    const bas = sozler[ilk]!.index;
    if ((tamlama !== undefined && ilk === son) || aranan.sirketinAdiMi(dizi.slice(bas))) return dizi;
    // Görev sözcüğü maskelenir, öğrenilmez: kararın kalanındaki `müdür` ad değildir.
    return dizi.slice(0, bas) + aranan.anilan(dizi.slice(bas, MAKAM.test(sade(sozler[son]![0])) ? sozler[son]!.index : undefined));
  });
}

// --- `@hesap`, sosyal ağ profili, ad taşıyan adres ----------------------------------------------------------------------

const ACAN = new Set("\"'“”„‘’«([<{");
const KAPAYAN = new Set("\"'“”„‘’»)]>}.,;:!?…");
/** Satır başında durup adresin devamı olmayan sözcükler. */
const DEVAM_DEGIL = /^(?:adres|isimli|adli|uzanti|internet|sosyal|uzerinde|sayfa|hesa[bp]i|hesaplar|link|url|web|ve$|ile$|veya$)/;

/** Boşluksuz parçanın noktalamasız çekirdeği: kesmeyle ayrılan ek ve çevreleyen tırnak/ayraç dışarıda kalır. */
function cekirdek(p: string): [bas: number, bit: number] {
  let bas = 0;
  let bit = p.length;
  while (bas < bit && ACAN.has(p[bas]!)) bas++;
  const kirpSon = (): void => {
    while (bit > bas && KAPAYAN.has(p[bit - 1]!)) bit--;
  };
  kirpSon();
  let ek = bit;
  while (ek > bas && bit - ek < 9 && /\p{L}/u.test(p[ek - 1]!)) ek--;
  if (ek > bas + 1 && ek < bit && (p[ek - 1] === "’" || p[ek - 1] === "'")) {
    bit = ek - 1;
    kirpSon();
  }
  return [bas, bit];
}

/** Hesabın ya da profil adresinin kalanı alt satırda mı? */
function devamMi(parca: string, sonraki: string): boolean {
  if (!/^[a-z0-9_.@]/.test(sonraki) || /^[0-9.,:/)-]+$/.test(sonraki) || DEVAM_DEGIL.test(sade(sonraki))) return false;
  return /[-_.=]$/.test(parca) || SOSYAL_CIPLAK.test(sade(parca));
}

function adresleriMaskele(m: string, aranan: Aranan): string {
  const parcalar = [...m.matchAll(/\S+/gu)];
  let cikti = "";
  let son = 0;
  for (let i = 0; i < parcalar.length; i++) {
    const { 0: p, index } = parcalar[i]!;
    if (!/[.@_#/]/.test(p)) continue;
    const [bas, bit] = cekirdek(p);
    const oz = p.slice(bas, bit);
    if (oz === "") continue;
    const altSatir = i + 1 < parcalar.length && m.slice(index + p.length, parcalar[i + 1]!.index).includes("\n") ? parcalar[i + 1]! : null;
    const adres = ALAN_ADI.test(oz);
    const hesapMi = adres ? SOSYAL_PROFIL.test(sade(oz)) || (SOSYAL_CIPLAK.test(sade(p)) && altSatir !== null && devamMi(p, altSatir[0])) : /(?<![\p{L}\p{N}])@[\p{L}\p{N}_]/u.test(oz);
    if (hesapMi) {
      cikti += m.slice(son, index + bas);
      // `x@hesap,devam` gibi parçada yalnız hesap; adreste bütün çekirdek
      cikti += adres ? H : oz.replace(/(?<![\p{L}\p{N}])@[\p{L}\p{N}_][\p{L}\p{N}_.-]*/gu, H);
      son = index + bit;
      if (altSatir !== null && devamMi(p, altSatir[0])) {
        son = altSatir.index + cekirdek(altSatir[0])[1];
        i++;
      }
      continue;
    }
    if (!(adres || /_|^#|\p{L}\.\p{L}/u.test(oz)) || !aranan.adresteGecer(oz)) continue;
    cikti += m.slice(son, index + bas) + H;
    son = index + bit;
  }
  return cikti + m.slice(son);
}

/** Metinde geçen, şirketin unvanından türemiş alan adları (`www.ornek-gida.com.tr` → `ornekgida`). Unvanla ilgisi görünmeyen alan adı şirketin sayılmaz. */
function sirketinAlanAdlari(unvan: string, m: string): Set<string> {
  const ayirtEdici = sozcukler(unvan).map(bitistir).filter((s) => s.length > 3 && !GENEL.has(s));
  const alanlar = [...m.matchAll(/(?<![\p{L}\p{N}-])([\p{L}\p{N}-]{4,63})\.(?:com|net|org|shop|store)(?![\p{L}\p{N}])/giu)].map((e) => bitistir(e[1]!));
  return new Set(alanlar.filter((a) => ayirtEdici.some((s) => a.includes(s))));
}

/** Metinde `@…` ya da profil adresiyle anılan hesaplar, adları işaretsiz yinelendiğinde de bulunsun diye önceden toplanır. */
function hesaplariTopla(m: string, aranan: Aranan): void {
  for (const e of m.matchAll(/(?<![\p{L}\p{N}])@([\p{L}\p{N}_][\p{L}\p{N}_.-]*)/gu)) aranan.hesap(e[1]!);
  for (const e of m.matchAll(/(?<![\p{L}\p{N}-])(?:instagram|facebook|twitter|x)\.com\/{1,2}([\p{L}\p{N}_.-]{3,})/giu)) aranan.hesap(e[1]!);
}

// --- adın sözcükleri ----------------------------------------------------------------------------------------------------

/** Özel adın aldığı ekler (`sade`). Sıradan sözcük olan ada kesmesiz yalnız durum eki yakıştırılır: `Canlı`, `Denizli` ad değildir. */
const DURUM_EKI = /^(?:n?[iu]n|[yn]?[iuae]|n?[dt][ae]n?|y?l[ae])$/;
const HER_EK = /^(?:l[ae]r|gil)?(?:n?[iu]n|[yns]?[iuae]|n?[dt][ae]n?|y?l[ae]|n?c[ae]|l[iu]|s[iu]z|[iu]m|d[iu]r|oglu)?$/;
const SERT: Record<string, string> = { g: "k", b: "p", d: "t" };
const UNVAN_ONEKI = /^(?:prof|doc|dr|dt|op|uzm|dyt|ecz|av|fzt|psk){1,3}/;

/** Sözcük aranan bir ad mı? `kesin` değilse sıradan sözcüğün küçük harfli yazımıdır: yalnız adın öbür parçasıyla yan yanaysa maskelenir. */
function adBul(sozcuk: string, a: Aranan, uzunlar: readonly string[]): { maske: Maske; kok: string; kesin: boolean } | null {
  const s = sade(sozcuk);
  const buyuk = /^\p{Lu}/u.test(sozcuk);
  const bulundu = (kok: string, kesin = true) => ({ maske: a.ad.get(kok) ?? a.bitisik.get(kok)!, kok, kesin });
  if (a.ad.has(s)) return bulundu(s, buyuk || !a.siradan(s));
  for (let n = Math.min(s.length - 1, 40); n > 3; n--) {
    const ek = s.slice(n);
    const sert = /^[aeiu]/.test(ek) ? SERT[s[n - 1]!] : undefined;
    const ad = [s.slice(0, n), ...(sert === undefined ? [] : [s.slice(0, n - 1) + sert])].find((k) => a.ad.has(k));
    if (ad !== undefined && (a.siradan(ad) ? buyuk && DURUM_EKI.test(ek) : HER_EK.test(ek))) return bulundu(ad);
  }
  const unvansiz = s.replace(UNVAN_ONEKI, "");
  if (unvansiz.length > 3 && a.ad.has(unvansiz) && !a.siradan(unvansiz)) return bulundu(unvansiz);
  const uzun = uzunlar.find((u) => s.includes(u));
  return uzun === undefined ? null : bulundu(uzun);
}

/** Yan yana duran ad sözcüklerini tek maskeye indirir. Kesmeyle ayrılan ek ayrı sözcüktür, kalır. */
function adlariMaskele(m: string, a: Aranan): string {
  if (a.ad.size === 0) return m;
  // Başka sözcüğe gömülü aranacak kadar ayırt edici olanlar: bitişik yazılmış ad ve uzun ad sözcüğü.
  const uzunlar = [...[...a.ad.keys()].filter((s) => s.length > 6 && !a.siradan(s)), ...[...a.bitisik.keys()].filter((s) => s.length > 5)];
  let cikti = "";
  let son = 0;
  let grup = { bas: 0, bit: -9, maske: null as Maske | null, siradan: new Map<string, Maske>() };
  const kapat = (): void => {
    const maske = grup.maske ?? (grup.siradan.size > 1 ? [...grup.siradan.values()][0]! : null);
    if (maske !== null) {
      cikti += m.slice(son, grup.bas) + maske;
      son = grup.bit;
    }
  };
  for (const e of m.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const sozcuk = e[0];
    const ad = adBul(sozcuk, a, uzunlar);
    if (ad === null) continue;
    if (e.index - grup.bit > 3 || !/^[\s-]+$/.test(m.slice(grup.bit, e.index))) {
      kapat();
      grup = { bas: e.index, bit: 0, maske: null, siradan: new Map() };
    }
    grup.bit = e.index + sozcuk.length;
    if (ad.kesin) grup.maske ??= ad.maske;
    else grup.siradan.set(ad.kok, ad.maske);
  }
  kapat();
  return cikti + m.slice(son);
}

/** Tarafın bütünü ve ayraçla, virgülle, bağlaçla ayrılmış, ad taşıyan parçaları (`Ad Berber (Örnek Salonu)`), başındaki unvanlar atılmış düz sözcükler olarak. Tek sözcük bütün olarak aranmaz: `Can` `canlı`yı yerdi. */
function tarafinParcalari(taraf: string, aranan: Aranan): string[] {
  const duz = (p: string): string => {
    const w = duzSozcukler(p).split(" ");
    return w.slice(w.findIndex((s) => !UNVAN_SADE.has(s))).join(" ");
  };
  const parcalar = taraf.split(/[,;:/()[\]"“”„«»]+|\s(?:ve|VE|ile|İLE|[-–&+])\s/u).filter((p) => !p.includes("@")).map(duz);
  const adli = parcalar.filter((p) => p.split(" ").some((w) => aranan.ad.has(w)));
  return [...new Set([...(taraf.includes("@") ? [] : [duz(taraf)]), ...adli])].filter((p) => p.includes(" "));
}

/** Sözcük dizileri metinde art arda geçiyorsa bütünüyle maskelenir; harf büyüklüğüne, noktaya ve tireye bakılmaz, son sözcük ek alabilir. İş kolu sözcüğü olan soyadı (`Berber`) yalnız böyle bulunur. */
function dizileriMaskele(m: string, diziler: readonly string[], maske: Maske): string {
  if (diziler.length === 0) return m;
  const parcalar = [...m.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const yerler = new Map<number, number>(); // düz metindeki yer → sözcüğün sırası
  const duz: string[] = [""];
  let boy = 0;
  parcalar.forEach((p, i) => {
    const w = sade(p[0]);
    yerler.set(boy, i);
    duz.push(w);
    boy += w.length + 1;
  });
  const metin = `${duz.join(" ")} `; // her sözcüğün önünde ve ardında boşluk
  const bulunan: [bas: number, bit: number][] = [];
  for (const d of diziler) {
    const uzunluk = d.split(" ").length;
    for (let i = metin.indexOf(` ${d}`); i !== -1; i = metin.indexOf(` ${d}`, i + 1)) {
      const bit = i + 1 + d.length;
      if (!HER_EK.test(metin.slice(bit, Math.min(metin.indexOf(" ", bit), bit + 20)))) continue;
      const ilk = yerler.get(i)!;
      const son = parcalar[ilk + uzunluk - 1]!;
      const aralik: [number, number] = [parcalar[ilk]!.index, son.index + son[0].length];
      if (/[,;:]/.test(m.slice(...aralik))) continue; // `Ad, Soyad` iki ayrı anmadır
      bulunan.push(aralik);
      i = bit - 1;
    }
  }
  let cikti = "";
  let son = 0;
  for (const [bas, bit] of bulunan.sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
    if (bas < son) continue;
    cikti += m.slice(son, bas) + maske;
    son = bit;
  }
  return cikti + m.slice(son);
}

/** Taraf satırı, konu ve gövde tek metin olarak buradan geçer. */
function metniMaskele(m: string, aranan: Aranan, taraf: readonly string[]): string {
  hesaplariTopla(m, aranan);
  // Önce dar okumalar: sonrakiler onların göreceği adı ortasından bölmesin.
  const adimlar = [unvanlilariMaskele, (x: string, a: Aranan) => onuIsaretlileriMaskele(x, a, true), anilanlariMaskele, hitaplilariMaskele, (x: string, a: Aranan) => onuIsaretlileriMaskele(x, a, false), adresleriMaskele];
  const anilan = adimlar.reduce((metin, maskele) => maskele(metin, aranan), dizileriMaskele(m, taraf, T));
  return adlariMaskele(dizileriMaskele(anilan, [...aranan.diziler], K), aranan);
}

/** Bültendeki gizli tarafların `@` hesapları, art arda ya da birer atlayarak iki ad sözcüğü (`ad soyad`, iki sırayla) ve iş kolu sözcüğüyle biten iki sözcüklü adı: bitişik yazımı → aranacak ad. */
function gizliAdlar(kararlar: readonly Karar[], siradan: SiradanMi): ReadonlyMap<string, string> {
  const adlar = new Map<string, string>();
  for (const { taraf } of kararlar) {
    if (taraf === null || kesinUnvanMi(taraf)) continue;
    const a = new Aranan(siradan, true);
    a.kisi(taraf, T);
    for (const p of tarafinParcalari(taraf, a)) if (/^\S+ \S+$/.test(p) && IS_KOLU.has(p.split(" ")[1]!)) adlar.set(p.replace(" ", ""), p);
    const sozler: string[] = [];
    for (const [ad, maske] of a.ad) {
      if (maske === H) adlar.set(ad, `@${ad}`);
      else {
        for (const o of sozler.slice(-2)) adlar.set(o + ad, `${o} ${ad}`).set(ad + o, `${ad} ${o}`);
        sozler.push(ad);
      }
    }
  }
  return adlar;
}

/** Başka bir kararda gizlenen tarafın adı bu metinde yan yana ya da bitişik geçiyorsa `aranan`a eklenir. Olağan sözcüklerden oluşan ad (`Deniz Kaya`) büyük harfle yazılmış olmalıdır. */
function gizliAdlariOgren(m: string, gizli: ReadonlyMap<string, string>, aranan: Aranan): void {
  if (gizli.size === 0) return;
  let onceki = { sozcuk: "", buyuk: false };
  const bak = (sozcuk: string, enAz: number, gecerli: (ad: string, kok: string) => boolean): void => {
    for (let n = sozcuk.length; n >= Math.max(enAz, sozcuk.length - 9); n--) {
      const kok = sozcuk.slice(0, n);
      const ad = gizli.get(kok);
      if (ad !== undefined && HER_EK.test(sozcuk.slice(n)) && gecerli(ad, kok)) return aranan.kisi(ad, K);
    }
  };
  for (const [w] of m.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const sozcuk = w.length > 40 ? "" : sade(w);
    const buyuk = BUYUK_BAS.test(w);
    const ikisiBuyuk = onceki.buyuk && buyuk;
    bak(sozcuk, 6, (_, kok) => !aranan.siradan(kok));
    bak(onceki.sozcuk + sozcuk, onceki.sozcuk.length + 2, (ad) => ikisiBuyuk || !ad.split(" ").every(aranan.siradan));
    onceki = { sozcuk, buyuk };
  }
}

// --- bölme ------------------------------------------------------------------------------------------------------------

const KARAR_BASI = /^(?:[0-9]{1,4} ?[).]\n{1,2})?(?:[0-9]{1,4} ?[).] ?)?Dosya No ?:/gm;
const DOSYA_NO = /Dosya No ?: ?([0-9]{4}) ?\/ ?([0-9]{1,6})(?![0-9])/;
const SIKAYET_EDILEN = "Ş[iİ]k[aâAÂ]yet Ed[iİ]len";
const TARAF_ETIKETI = new RegExp(`^${SIKAYET_EDILEN}(?:ler)? ?: ?`, "iu");
const KONU_ETIKETI = new RegExp(`^${SIKAYET_EDILEN} (?:Reklam|T[iİ]car[iİ] Uygulama)[^:]{0,30}: ?`, "iu");
const ETIKET = new RegExp(`^(?:${SIKAYET_EDILEN}|Reklam|T[iİ]car[iİ] Uygulama|Yay[ıI]nland[ıI]ğ[ıI]|Yay[ıI]mland[ıI]ğ[ıI]|Tesp[iİ]tler|Değerlend[iİ]rme)[^:]{0,40}:`, "iu");

/** Görünmeyen karakterler atılır, satır sonları ve boşluklar tekleşir: sonraki kalıplar yan yana iki boşluk görmez. */
function duzenle(metin: string): string {
  return metin
    .normalize("NFC")
    .replace(/[\u00AD\u061C\u200B-\u200F\u2060-\u2064\uFEFF\uE000-\uE002]/g, "")
    .replace(/\r\n?|[\f\v\u0085\u2028\u2029]/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/''|’’|‘‘/g, '"')
    .replace(/\n{3,}/g, "\n\n");
}

/** `taraf` `null`: okunamadı. `metin` taraf satırından sonrasıdır. */
type Karar = { no: string; taraf: string | null; metin: string };

/** Bir sonraki kararın sektör başlığı bu kararın sonuna düşer: cümle bitmişken gelen, noktasız, büyük harfli satır. */
function sektorsuz(satirlar: readonly string[]): readonly string[] {
  const son = satirlar.length - 1;
  const satir = satirlar[son]!;
  const onceki = satirlar.slice(0, son).findLast((s) => s !== "") ?? "";
  const baslik = satir.length <= 80 && /\p{Lu}{2}/u.test(satir) && !/\p{Ll}/u.test(satir) && !/[.!?:;,]$/.test(satir) && /[.!?…"”)]$/.test(onceki);
  return baslik ? satirlar.slice(0, son) : satirlar;
}

/** Yazımı tanınmayan karar başı (`sade`): `DOSYA NO: …`, `2- Dosya No …`, ikiye bölünmüş `Dosya⏎No` ya da yalnız sıra (`2)`). */
const SINIR_IZI = /^(?:(?:[0-9]{1,4} ?[).-] ?)?dosya ?(?:n|$)|[0-9]{1,4} ?\)$)/;

function kararOku(parca: string): Karar {
  const no = DOSYA_NO.exec(parca.slice(0, 80));
  const satirlar = sektorsuz(parca.trim().split("\n"));
  const karar: Karar = { no: no === null ? "dosya numarası okunamadı" : `${no[1]}/${no[2]}`, taraf: null, metin: "" };
  const etiketli = satirlar.flatMap((s, i) => (TARAF_ETIKETI.test(s) ? [i] : []));
  const basi = satirlar.findIndex((s) => s.includes("Dosya No"));
  // İki taraf etiketi ya da ikinci bir karar başı: sınırı tanınmamış bir karar bunun içinde kalmıştır.
  if (etiketli.length !== 1 || satirlar.slice(basi + 1).some((s) => SINIR_IZI.test(sade(s.slice(0, 40))))) return karar;
  const bas = etiketli[0]!;
  const etiket = TARAF_ETIKETI.exec(satirlar[bas]!)![0];
  const deger = [satirlar[bas]!.slice(etiket.length)];
  let son = bas + 1;
  while (son < satirlar.length && !ETIKET.test(satirlar[son]!)) deger.push(satirlar[son++]!);
  if (son === satirlar.length || deger.join(" ").length > TARAF_AZAMI) return karar;
  // Satır sonu iki iş kolu sözcüğünün arasındaysa unvan sarılmıştır (`Anonim⏎Şirketi`); değilse başka bir taraf başlıyor olabilir.
  const taraf = tekSatir(deger.reduce((once, s) => (GENEL.has(bitistir(/\S*$/.exec(once)![0])) && GENEL.has(bitistir(/^\S*/.exec(s)![0])) ? `${once} ${s}` : `${once}, ${s}`)));
  return !/[\p{L}\p{N}@]/u.test(taraf) ? karar : { ...karar, taraf, metin: satirlar.slice(son).join("\n") };
}

/** Maskeden SONRA çağrılır: kesilen ad ya da numara yarım kalmaz. Kesimin ortasından geçtiği maske atılır. */
const kisalt = (s: string, azami: number): string => (s.length <= azami ? s : kirp(s, azami - 1).replace(/ ?\[[^\]]{0,12}…$/, "…"));

/** Maskelenmiş metnin konu etiketi, tek satır. */
function konu(metin: string): string {
  const satirlar = metin.split("\n");
  const bas = satirlar.findIndex((s) => KONU_ETIKETI.test(s));
  if (bas === -1) return "";
  let son = bas + 1;
  while (son < satirlar.length && !ETIKET.test(satirlar[son]!)) son++;
  return tekSatir([satirlar[bas]!.replace(KONU_ETIKETI, ""), ...satirlar.slice(bas + 1, son)].join(" "));
}

/** Küçük harfle yazılmış sözcükler (adres ve hesap dışında) → kaç kararda geçtiği. Tarafın kendi adı kendi kararında sayılmaz. */
function siradanSozcukler(kararlar: readonly Karar[]): SiradanMi {
  const gecis = new Map<string, number>();
  for (const k of kararlar) {
    const gorulen = new Set<string>();
    for (const m of k.metin.matchAll(/(?<![\p{L}\p{M}\p{N}@#_./'’-])\p{Ll}[\p{Ll}\p{M}]+(?![\p{L}\p{N}@_/-]|\.\p{L})/gu)) gorulen.add(sade(m[0]));
    if (gorulen.size > 0) for (const m of (k.taraf ?? "").matchAll(/[\p{L}\p{M}\p{N}]+/gu)) gorulen.delete(sade(m[0]));
    for (const s of gorulen) gecis.set(s, (gecis.get(s) ?? 0) + 1);
  }
  return (s) => adDaOlan(s) || (gecis.get(s) ?? 0) > 1;
}

function bolum(k: Karar, siradan: SiradanMi, gizliler: ReadonlyMap<string, string>): BultenBolumu {
  if (k.taraf === null) return { baslik: `${k.no} · tarafı okunamadı`, govde: VERILMEDI };
  const gizli = !kesinUnvanMi(k.taraf);
  const aranan = gizli ? new Aranan(siradan, true) : new Aranan(siradan, false, new Set(duzSozcukler(k.taraf).split(" ")), sirketinAlanAdlari(k.taraf, k.metin));
  if (gizli) aranan.kisi(k.taraf, T);
  const aranamaz = gizli && aranan.ad.size === 0;
  const parcalar = gizli ? tarafinParcalari(k.taraf, aranan) : [];
  for (const p of parcalar) aranan.hesap(p); // `Can Beauty` → `canbeauty`
  const asil = `${gizli ? T : k.taraf}\n${k.metin}`;
  gizliAdlariOgren(asil, gizliler, aranan);
  const satirlar = metniMaskele(asil, aranan, parcalar).split("\n");
  const kuskulu = (m: string): boolean => aranan.tasti || aranan.kaldiMi(m);
  const taraf = satirlar[0]!;
  const metin = satirlar.slice(1).join("\n");
  const baslik = [k.no, kuskulu(taraf) ? TARAF : maskeyiYaz(taraf)];
  const konusu = maskele(maskeyiYaz(konu(metin))).metin;
  if (konusu !== "" && !kuskulu(konusu)) baslik.push(kisalt(konusu, KONU_AZAMI));
  return { baslik: kisalt(baslik.join(" · "), BOLUM_BASLIK_AZAMI), govde: aranamaz || kuskulu(metin) ? VERILMEDI : maskeyiYaz(metin) };
}

const AYLAR = "ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik";
/**
 * Toplantı numarası (`sade`): `Toplantı Sayısı : 373`, `Toplantı No - 373`; değer alt satırdaysa o satırda tek başınadır. `373 sayılı Reklam Kurulu`, `373. Toplantı`. Ya da satırda tek başına `Sayı : 373`
 * (`evrakSayisiMi`). En çok üç hanelidir: yıl ve `6502` değildir; tarihin günü, `2024/12` gibi numaranın parçası, karar adedi (`14 karar`) ve `24. Toplantı Yılı` da değildir.
 */
const BULTEN_NO = new RegExp(
  `toplanti(?:\\s(?:sayisi|nosu|numarasi)| sayi| no)(?:\\s{0,2}[.:–—-]){0,2}(?: ?|\\n{1,2}(?=[0-9]+$))([0-9]{3}|[0-9]{1,2}(?! ?[./-] ?[0-9]| (?:${AYLAR})))(?![0-9)]| karar(?! ?(?:sayi|no|numara)))` +
    `|(?<![0-9.,/-]|[0-9] ?/ )([0-9]{1,3})(?: ?sayili (?:reklam kurulu|toplanti)|\\. ?(?:reklam kurulu )?toplanti(?! (?:tarih|sayi|no|numara|yer|gundem|yil|donem)))` +
    "|^sayi(?:\\s{0,2}[.:–—-]){0,2}(?: ?|\\n{1,2})([0-9]{1,3})$",
  "gm",
);

/** Yalın `Sayı : 123` yazının evrak sayısı da olabilir: önündeki ya da ardındaki dolu satır toplantıdan ya da bültenden söz etmiyorsa bültenin numarası sayılmaz. Evrakın `Konu` ve `İlgi` satırı söz etse de sayılmaz. */
function evrakSayisiMi(m: string, bas: number, son: number): boolean {
  const komsular = [m.slice(0, bas).trimEnd().split("\n").at(-1)!, m.slice(son).trimStart().split("\n", 1)[0]!];
  return !komsular.some((s) => /toplanti|bulten/.test(s) && !/^(?:konu|ilgi)(?![a-z])/.test(s));
}

/**
 * Bülten metni → `bulten.ts` biçiminde kararlar; `KurumEki.isle` olarak bağlanır. Başlık `<dosya no> · <taraflar> · <konu>`. Belgenin toplantı numarası okunamadıysa ya da istenene uyduğu kesin değilse ilk bölüm bunu söyleyen uyarıdır.
 * `b.eksik`: bir sayfası resim olabilir (yukarıda RESİM SAYFA). Zorunludur: söylemeyi unutan çağıran ad sızdırırdı.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`karar_siniri_yok`: hiçbir karar başlangıcı bulunamadı; `ayristirma`/`kimlik_uyusmazligi`: belge başka bir toplantının bülteni.
 */
export function reklamBulteni(metin: string, b: { sayi: string | null; eksik: boolean }): string {
  const t = duzenle(metin);
  const baslar = [...t.matchAll(KARAR_BASI)].map((m) => m.index);
  const ust = sade(t.slice(0, Math.min(baslar[0] ?? Infinity, 3_000)));
  const adaylar = [...ust.matchAll(BULTEN_NO)].filter((e) => e[3] === undefined || !evrakSayisiMi(ust, e.index, e.index + e[0].length));
  const etiketli = adaylar.filter((e) => e[0].startsWith("toplanti")); // `Toplantı Sayısı : 373` varsa anılan başka toplantı (`336 sayılı …`) aday değildir
  const okunan = (etiketli.length > 0 ? etiketli : adaylar).map((e) => ({ no: Number(e[1] ?? e[2] ?? e[3]), yalin: e[3] !== undefined }));
  const uyan = okunan.filter((o) => o.no === Number(b.sayi));
  // Yalın `Sayı : 123` zayıf işarettir, bülten başlığının yanında da evrak sayısı olabilir: tek başına reddettirmez; belgede başka bir toplantı numarası varsa bülteni doğrulamaz da.
  const yalniz = okunan.every((o) => o.yalin);
  const dogrulandi = b.sayi === null || uyan.some((o) => !o.yalin || yalniz);
  if (!dogrulandi && uyan.length === 0 && !yalniz) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  if (baslar.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "karar_siniri_yok");
  const kararlar = baslar.map((bas, i) => kararOku(t.slice(bas, baslar[i + 1])));
  const siradan = siradanSozcukler(kararlar);
  const gizliler = gizliAdlar(kararlar, siradan);
  const bolumler = kararlar.map((k) => (b.eksik ? { baslik: k.no, govde: VERILMEDI } : bolum(k, siradan, gizliler)));
  if (!dogrulandi) {
    const baska = [...new Set(okunan.filter((o) => !uyan.includes(o)).map((o) => o.no))].join(", "); // yalnız rakam: metinden söz alınmaz
    const govde =
      baska === ""
        ? `Bu bültenin toplantı numarası metinde okunamadı; istenen numarayla (${b.sayi}) eşleştiği doğrulanmadı, resmî belgeden denetleyin.`
        : `Belgede okunan numara: ${baska}, istenen: ${b.sayi}. Belge başka bir bülten olabilir (okunan, evrak sayısı ya da anılan başka bir toplantı da olabilir); resmî belgeden denetleyin.`;
    bolumler.unshift({ baslik: NUMARA_DOGRULANMADI, govde });
  }
  return maskele(bultenMetni(bolumler)).metin;
}
