// Ortak uyarlayıcı (`liste_belge`, Tur 13): bir liste sayfası, her satırında bir belge bağlantısı. Kurumun farkı manifesttedir (`genel_adaptor`; alanları `../../kurumlar.ts`
// `ListeBelgeAyari`), kalıpla anlatılamayan farkı `KurumEki`dedir.
//
// Satır = `baglanti` kalıbına uyan bağlantı ve önceki belge bağlantısından bu yana gelen metin (`htmlBaglantiSatirlari`). Numara ve tarih bu METİNDEN okunur, dosya adından okunmaz: Reklam Kurulu'nun eski dosyalarının
// rastgele adları sahte numara verir.
//
// - `ara({yil?, sayfa?} | {metin | baslik | sayi | tarih_bas, tarih_bit, sayfa?})` → `AramaSonucu`. Bir istek; yalnız yeni yılın sayfası ocakta henüz yoksa ikincisi önceki yılın sayfasınadır. Arama sitenin formu gibi gider:
//   `arama.yontem` `get` ise adreste, `post` ise form gövdesinde (sayfa numarası hep adrestedir). Süzülmemiş liste aranmış gibi dönmesin: sitenin yapamadığı arama ve yıla bölünmemiş listede `yil` istek atılmadan reddedilir (`aramasiz_kaynak`),
//   aramayı, sayfa numarasını ya da adresin başka parametresini düşüren yönlendirme hatadır (`cok_fazla_yonlendirme`, `arama_yonlendirildi`).
// - `getir({adres, sayi?})` → `Belge`. `adres` bir satırın bağlantısıdır; kalıba uymayan adrese istek atılmaz. Künye ve ham bayt dönmez: künyeyi çağıran listeden bilir, ham bayt kişi adı taşır.
//   Belge dosyaysa `belgeMetni` okur; manifestte `belge` varsa ve adres bir dosya adıyla bitmiyorsa sayfadır, yalnız iki işaretin arası metindir.
//
// Resmî veri kaynağı da (`veri` bloğu olan, `tip: resmi_veri`) bu yoldan okunur (`veriListesiAdaptoru`): ögesi `ResmiVeri`dir, `getir` gövdesi `{kimlik, adres}`tir.
//
// Gövdeleri `cagir.ts` şemayla doğrular. Hız, yönlendirme ve ana makine denetimi istemcidedir; günlük yazılmaz, hata yutulmaz.

import { govdeEksikMi, METIN_RESIMDE, NUMARA_RESIMDE } from "../../govde-resim";
import { adrestenKimlikli, belgeKimligi, DAMGA_GORULEMEZ, HIZMETE_OZEL, kurumKimligiCoz, listeAyari, listeKurumuMu, OBUR_ADI, type ListeBelgeAyari, type SatirSayaci } from "../../kurumlar";
import { dokumUyarisi, listeBilgisi } from "../../liste-bilgisi";
import { kirp, tekSatir } from "../../metin-kesimi";
import { veriAyari, veriKimligiMi, type VeriAyari } from "../../resmi-veri/kaynaklar";
import { KurumBelgesi, Kunye, ResmiVeri, type MetinDurumu, type Sonuc } from "../../tipler";
import { trKucuk } from "../../turkce";
import { belgeMetni } from "../belge-metni";
import { numaralariGizle } from "../gizlilik";
import { AdaptorHatasi } from "../hata";
import { htmlBaglantiSatirlari, htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur, ekle, type Belge } from "../ortak";
import { bugun, gunGecerliMi, gunMetni } from "../saat-tr";

/** `adres` çözülmüş ve yüzde kodlanmıştır; `metin` bağlantı metnidir. */
export type ListeSatiri = { sayi: string | null; esas: string | null; tarih: string | null; konu: string | null; adres: string; metin: string };

/** Resmî veri künyesinin, satırdan ortak yolla okunanın yerine geçen alanları. */
export type VeriFarki = Partial<Pick<ResmiVeri, "baslik" | "bilgi">>;

/** Kurumun manifestle anlatılamayan farkı. */
export type KurumEki = {
  /** Satır → künye. Varsa numarası okunamayan satır da buraya gelir (`sayi: null`). `null`: satır okunamadı (kimliği yok ya da bağlantısı başka belgenin), liste düşmez. */
  kunye?: (s: ListeSatiri, ayar: ListeBelgeAyari, kurum: string) => Sonuc | null;
  /** Resmî veri kaynağının `veri` bloğu. */
  veri?: VeriAyari;
  /** Satır → künyenin değişen alanları: burada çıkarılan söz önbelleğe de girmez. */
  veriFarki?: (s: ListeSatiri) => VeriFarki;
  /** `ara {}` sonucunda dolu olması beklenen künye alanları. */
  kanaryaAlanlari?: readonly string[];
  /** Sayfanın yazdığı toplam; okunamazsa `null`. Satır sayısından küçükse yok sayılır. */
  toplam?: (html: string) => number | null;
  /** Belgenin metninden verilecek kısım (bölme, maskeleme, süzme). Yoksa `getir` metin vermez: belge kişi adı taşıyabilir. `eksik`: bir sayfası resim olabilir, oradaki yazı metinde yoktur (`govde-resim.ts`). */
  isle?: (metin: string, b: { sayi: string | null; ayar: ListeBelgeAyari; eksik: boolean; mime: string }) => string | { metin: string; uyarilar: readonly string[] };
  /** HTML belgede (`ayar.belge`) gövdenin ve sayfada ondan sonra kalanın denetimi: gövde kesikse fırlatır, bir bölümü eksik olabilirse uyarı döner. İkisi de yorumsuz, betiklerin içi boşaltılmış sayfadandır. */
  govdeDenetimi?: (govde: string, ardi: string) => readonly string[];
  /** `eksik` için yazısı bol sayfalardaki büyük resme de bakılır: resimde kalan tek bir ad bile önemlidir. Yoksa yalnız az metinli sayfa sayılır (`pdf-resim.ts`). */
  resimHerSayfada?: boolean;
  /** Liste sayfası → kurumun bilinen yazım yanlışı düzeltilmiş hâli; satırlar ondan okunur. */
  sayfaDuzelt?: (html: string) => string;
  /** Arama gövdesi → sitenin arama alanları: tek alana sığmayan numara ve tarih için. Manifestin eşlemesine eklenir, aynı alanı yazarsa onun yerine geçer. Yalnız gövdeye bakar: bir alanı taşıyıp taşımadığı, alan çıkarılınca sonucun değişmesinden anlaşılır. */
  aramaAlanlari?: (govde: Record<string, unknown>) => Record<string, string>;
  /** Listesi sayfada değil, sayfanın betiğinin çağırdığı uçta (JSON) olan kurum: `ara` hep oraya gider, `ayar.adres` yalnız okura gösterilir. */
  uc?: ListeUcu;
  /** Her satırın tarihi (`alanlar.tarih`) bağlantısından önce yazar: satırlar tarihten sayılır, hiçbiri sessiz düşmez (`satirDokumu`). `bas`: satırın açılışı, tarihi okunamayan satır onunla bulunur; `son`: listenin ardındaki öğe;
   * `yilSecimi`: listenin önündeki yıl kutusu. Sayfa yalnız o yılı gösterir: ocak ve şubatta duyurusuz olması bozukluk değildir (`yilinIlkSayfasiMi`). */
  satirTarihli?: { bas: string; son: string; yilSecimi: string };
  /** Satır sayacı (`ayar.satir_sayaci`) kurumun bilerek almadığı belgenin satırını saymaz. Yoksa sayar: o satır okunamamış görünür. */
  suzulenSayilmaz?: boolean;
  /** Liste ve belge isteğinde yönlendirme izlenmez: istemci hedefin yalnız ana makinesini denetler, site kapıyı `robots.txt`nin yasakladığı yola götürebilirdi. */
  yonlendirmesiz?: boolean;
};
export type ListeUcu = {
  adres: string;
  /** Sitenin arama alanları (arama yoksa boş) ve sayfa numarası → POST formunun tamamı. */
  form: (arama: Readonly<Record<string, string>>, sayfa: number) => Record<string, string>;
  /**
   * Ucun yanıtı → satırları, sırayla, ve yazdığı toplam (yazmıyorsa ya da güvenilmezse `null`). Çözülemeyen yanıtta `ayristirma_kaymasi` fırlatır. Adresi belge kalıbına uymayan satır verilmez, uyarı düşer.
   * `arama`: forma yazılan arama alanları; ona uymayan satır `uyarilar`la söylenir (`liste-bilgisi.ts: farkUyarisi`).
   */
  satirlar: (yanit: string, arama: Readonly<Record<string, string>>) => { satirlar: ListeSatiri[]; toplam: number | null; uyarilar?: readonly string[] };
};

/** Tur 13'ün kurumları: yanıtları sabittir (`test/kurum-yanitlari-sabit.test.ts`). Sonradan sıkılaştırılan satır kuralları bunlara uygulanmaz. */
const ILK_DILIM: ReadonlySet<string> = new Set(["reklam", "rekabet", "spk"]);
/** `isle`nin, belgenin istenen belge olduğunu doğrulayamadığını söyleyen ayrıntıları. */
const NUMARA_HATALARI: ReadonlySet<string | null> = new Set(["kimlik_uyusmazligi", "kimlik_dogrulanamadi"]);
/** Gizlilik damgası yüzünden verilmeyen metnin nedeni resim değildir. */
const DAMGA_HATALARI: ReadonlySet<string | null> = new Set([HIZMETE_OZEL, DAMGA_GORULEMEZ]);
/** Arama gövdesinin siteye giden alanları; öbürleri (`yil`, `sayfa`) listenin yerini söyler. */
const ARAMA_ALANLARI = ["metin", "baslik", "sayi"] as const;
const TARIH_ALANLARI = ["tarih_bas", "tarih_bit"] as const;
const KABUL = { accept: "text/html,application/xhtml+xml;q=0.9" };
const UC_KABUL = { accept: "application/json,text/javascript;q=0.9,*/*;q=0.1", "x-requested-with": "XMLHttpRequest" };

// --- satırlar --------------------------------------------------------------------------------------------------------

const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
/** Ayın ilk üç harfi, noktasıyla (`ARA.`). */
const KISA_AYLAR = AYLAR.map((ay) => `${ay.slice(0, 3)}.`);
const TR_TARIH = /^([0-9]{1,2})(?:\.([0-9]{1,2})\.| (\p{L}+\.?) )([0-9]{4})(?![0-9])/u;
const ayNo = (ad: string): number => (ad.endsWith(".") ? KISA_AYLAR.indexOf(trKucuk(ad).replaceAll("ı", "i")) : AYLAR.indexOf(trKucuk(ad))) + 1;

/** Metnin başındaki tarih (`08 Ekim 2026`, `18 ARA. 2026`, `3.10.2026`, `22 Aralık 2026 Salı`) → `YYYY-AA-GG`; okunamayan, takvimde olmayan ya da yılı 1900–2100 dışında kalan (`3.10.0226`, yazım hatası) gün `null`. */
export function trTarihOku(metin: string): string | null {
  const e = TR_TARIH.exec(metin.trim());
  if (e === null) return null;
  const [gun, ay, yil] = [Number(e[1]), e[3] === undefined ? Number(e[2]) : ayNo(e[3]), Number(e[4])];
  return yil >= 1900 && yil <= 2100 && gunGecerliMi(yil, ay, gun) ? gunMetni(yil, ay, gun) : null;
}

const kalipKur = (kalip: string | null): RegExp | null => (kalip === null ? null : new RegExp(kalip, "giu"));

/** Kalıbın metindeki eşleşmeleri, sırayla: `-` ile birleşmiş grupları, eşleşen bölüm ve bittiği yer. Kalıp yoksa boş. */
function eslesmeler(kalip: RegExp | null, metin: string): { deger: string; blok: string; son: number }[] {
  if (kalip === null) return [];
  return Array.from(metin.matchAll(kalip), (e) => ({ deger: e.slice(1).filter((grup) => grup !== undefined).join("-"), blok: e[0], son: e.index + e[0].length })).filter((x) => x.deger !== "");
}

/** Sıfır genişlikli boşluklar ve yumuşak tire: sayfada görünmez, kalıbı bozar. */
const GORUNMEZ = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;
/** Tablo satırının ve liste öğesinin başı, sayfanın metninde (Unicode'un metinde kullanılmayan bir kodu). */
const SATIR_BASI = "\ufdd0";
const satirBaslariniYaz = (html: string): string => html.replace(/<(?:tr|li)[\s>]/gi, (etiket) => SATIR_BASI + etiket);
const temiz = (metin: string): string => metin.replace(GORUNMEZ, "").replace(/&nbsp;/gi, " ").replace(/ {2,}/g, " ").trim().normalize("NFC");

/** `uyar`: adres kurumun belge kalıbına uyar. Uymuyorsa bağlantı yalnız belgeye benziyordur. */
type BelgeBaglantisi = { adres: string; uyar: boolean };

const BELGE_UZANTISI = /\.(?:pdf|docx?|zip|rar|7z|xlsx?|rtf|odt)$/i;
const BAKILAN_PARAMETRE = 20;

/**
 * `href` → belge bağlantısı (adresi çözülmüş, yüzde kodlanmış); başka bağlantı `null`. Belge listenin ana makinesinde ya da `belge_ana_makineleri`nden birindedir, adresi kullanıcı adı taşımaz (istemci açmaz). Belgeye benzeyen: yolu belge uzantısıyla biten, ya da şeması, ana makinesi, fazla parametresi veya
 * `#` parçası düzeltilince kalıba uyan, ya da adresi hiç çözülemeyen bağlantı.
 */
function baglantiOkuyucu(ayar: ListeBelgeAyari): (href: string, sayfa?: string) => BelgeBaglantisi | null {
  const liste = new URL(ayar.adres);
  const kokenler = [liste.origin, ...(ayar.belge_ana_makineleri ?? []).map((ad) => `https://${ad}`)];
  const kalip = new RegExp(ayar.baglanti, "iu");
  return (href, sayfa) => {
    const taban = sayfa === undefined ? undefined : (ayar.taban ?? sayfa);
    if (!URL.canParse(href, taban)) return { adres: href, uyar: false }; // ne olduğu bilinmez
    const url = new URL(href, taban);
    if (ayar.http_duzelt === true && url.origin === `http://${liste.hostname}`) url.protocol = "https:";
    if (kokenler.includes(url.origin) && url.username === "" && url.password === "" && kalip.test(url.href)) return { adres: url.href, uyar: true };
    const duzeltilmis = kokenler.flatMap((koken) => {
      const yol = koken + url.pathname;
      return [yol, ...url.search.slice(1).split("&", BAKILAN_PARAMETRE).map((p) => `${yol}?${p}`)];
    });
    return BELGE_UZANTISI.test(url.pathname) || duzeltilmis.some((x) => kalip.test(x)) ? { adres: url.href, uyar: false } : null;
  };
}

const BULTEN = /b[uü]lten/iu;
/** "Bülten" sözünün arandığı, bağlantının hemen önündeki metin. Daha uzağı menüye ve sayfa başlığına uzanır. */
const BULTEN_PENCERESI = 60;

/** `alinan` ve `benzeri` kalıplarının baktığı, satırın sonundaki metin (`numara_uzakligi`nın üst sınırından uzun). Sınırsız metinde `.*` taşıyan `alinan` karesel sürer. */
const SATIR_PENCERESI = 4000;
/** Bağlantının metni belgenin adı değilken `benzeri`nin baktığı, bağlantının hemen önündeki metin. */
const BENZER_PENCERESI = 120;
/** Belgenin adı olmayan bağlantı metninin sözleri: «İndir», «İndirmek için tıklayınız.», «PDF». */
const BOS_SOZLER: ReadonlySet<string> = new Set("indir indirin indiriniz indirmek için tıkla tıklayın tıklayınız buraya buradan görüntüle görüntülemek aç açmak oku okumak incele dosya dosyayı belge belgeyi pdf doc docx xls xlsx".split(" "));
export const adDegilMi = (metin: string): boolean => (trKucuk(metin).match(/\p{L}+/gu) ?? []).every((soz) => BOS_SOZLER.has(soz));
/** Sayfanın sonuna eklenir. Çözülemeyen adres satır sınırıdır: son belgeden sonra kalan numara da görülür. */
const SAYFA_SONU_ADRESI = "http://[sayfa-sonu";
const SAYFA_SONU = `<a href="${SAYFA_SONU_ADRESI}">`;

/** Adresin son parçası, çözülmüş; sorgusu (`?v11`) da içindedir. */
export function dosyaAdi(adres: string): string {
  const ad = adres.slice(adres.lastIndexOf("/") + 1);
  try {
    return decodeURIComponent(ad);
  } catch {
    return ad; // bozuk yüzde kodlaması
  }
}

/** Satır adının karşılaştırma biçimi: boşluğun ve harf boyunun farkı başka ad değildir. */
const adAnahtari = (ad: string): string => trKucuk(ad).replace(/\s+/g, " ").trim();

/** `atlanan`: sayfada satır olduğu bilinen ama listeye girmeyen bağlantılar. `baskaAdli`: bunlardan, bağlantısı başka adla yazılmış bir satırınkiyle aynı olanlar. */
/** `atlanan`: verilmeyen satırlar, yinelenenler de; `okunamayan`: yalnız okunamayanlar; `suzulen`: kurumun bilerek almadığı belgelerin adresleri. */
type Sayfa = { satirlar: ListeSatiri[]; uyarilar: string[]; atlanan: number; okunamayan: number; baskaAdli: number; suzulen: ReadonlySet<string> };

/** `trKucuk`ten iki farkı vardır: boyu değiştirmez (bulunan yer özgün sayfadadır) ve `ı`yı da `i` yapar; yoksa `YILI` ile `yılı` eşleşir ama `<LI` ile `<li` eşleşmezdi. */
const kucult = (s: string): string => s.replaceAll("İ", "i").toLowerCase().replaceAll("ı", "i");
/** Satırların sayılacağı aralıklar: `alan_bas`tan `alan_son`a, alansız sayaçta sayfanın tamamı. */
function sayacAlanlari({ alan_bas, alan_son }: SatirSayaci, html: string): [number, number][] {
  if (!alan_bas) return [[0, html.length]];
  const [sayfa, bas, son] = [html, alan_bas, alan_son ?? ""].map(kucult) as [string, string, string];
  const alanlar: [number, number][] = [];
  for (let yer = sayfa.indexOf(bas); yer >= 0; yer = sayfa.indexOf(bas, alanlar.at(-1)![1])) {
    const bitis = son === "" ? -1 : sayfa.indexOf(son, yer + bas.length);
    alanlar.push([yer + bas.length, bitis < 0 ? sayfa.length : bitis]);
  }
  return alanlar;
}
/** Sözlerin arasındaki boşluğun sayfadaki yazımı; `&nbsp;` iki kez kaçışlı da olabilir. */
const ARALIK = "(?:\\s|&(?:amp;)?nbsp;)+";
/** Sayacın sözü → kalıbı: içindeki boşluk `ARALIK`tır, gerisi düz metindir. */
const sozKalibi = (soz: string): RegExp => new RegExp(soz.split(" ").map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")).join(ARALIK), "gu");
const [HARF_ARALIGI, YAZI_ARALIGI] = [new RegExp(`(?<=\\p{L})${ARALIK}`, "gu"), new RegExp(`(?:<[^<>]*>|${ARALIK.slice(3, -2)})+`, "gu")];
/** `satir_sayaci` ile sayılan satırların sayfadaki yerleri. Her karaktere en çok birkaç kez bakılır: süre bozuk sayfada da boyla doğru orantılıdır. */
export function satirYerleri(sayac: SatirSayaci, html: string): number[] {
  const [butun, bas, iceren] = [html, sayac.bas, sayac.iceren ?? ""].map(kucult) as [string, string, string];
  const kalip = sozKalibi(bas);
  const [son, icermeyen] = [sayac.son, sayac.icermeyen].map((s) => s && kucult(s)) as [string | null, string | null];
  const yerler: number[] = [];
  for (const [alanBasi, alanSonu] of sayacAlanlari(sayac, html)) {
    const sayfa = butun.slice(alanBasi, alanSonu);
    kalip.lastIndex = 0;
    for (let e = kalip.exec(sayfa); e !== null; ) {
      const [yer, basinSonu] = [e.index, kalip.lastIndex];
      e = kalip.exec(sayfa);
      const uzun = sayfa.slice(basinSonu, e?.index);
      const bitis = son === null ? -1 : uzun.indexOf(son);
      const ham = bitis < 0 ? uzun : uzun.slice(0, bitis);
      const parca = ham.replace(sayac.alan_bas ? YAZI_ARALIGI : HARF_ARALIGI, " ");
      if (parca.includes(iceren) && (icermeyen === null || !parca.includes(icermeyen))) yerler.push(alanBasi + yer);
    }
  }
  return yerler;
}

/** ASCII dışı sayılı varlıklar harf olur (`&#304;lke` → `İlke`): satır sayacının sözü sayfada iki biçimde de yazabilir. İşaretleme değişmez. */
const varlikCoz = (html: string): string =>
  html.replace(/&#(?:x([0-9a-f]{2,5})|([0-9]{3,6}));/gi, (varlik, onalti: string | undefined, on: string) => {
    const kod = onalti === undefined ? Number(on) : parseInt(onalti, 16);
    return kod < 160 || (kod >= 0xd800 && kod <= 0xdfff) ? varlik : String.fromCodePoint(kod);
  });

const hrefOku = (deger: string): string => deger.trim().replaceAll("&amp;", "&");
/** Bağlantının adresi; eşleşme, ardından gelen etikete kadar sürer: bağlantının sözü de içindedir. */
const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))[^<]*/gi;
/** Yorum ve betik: içlerindeki etiketler sayfanın değildir. */
const ETIKETSIZ = /<!--[\s\S]*?(?:-->|$)|<(script|style|template)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;
/** Kapanışı zorunlu kapsayıcılar, bağlantılar ve sayfanın sonu. `li`, `tr`, `td`, `body`, `html` yoktur: küçültülmüş sayfa onların kapanışını yazmaz. */
const KAPSAYICI = new RegExp(`${ETIKETSIZ.source}|<(/?)(div|table|ul|ol|dl|section|article|main|form)(?=[\\s/>])[^<>]*>|<a(\\s[^<>]*)>|</html\\s*>`, "gi");
/**
 * Yanıt listenin ortasında mı bitmiş: son belgeyi içine alan bir kapsayıcı sayfanın sonunda hâlâ açık mı? `</html>` ile bitmemesi tek başına yetmez, HSK'nın tam sayfası da onu yazmaz. `</html>` ile biten sayfa ise
 * bütündür: kapanmayan kapsayıcısı kusurlu yazımdır. ÇSGB'nin satırlarına gömülü belgelerin `</html>`i son değildir, ardında sayfa sürer. 25 Aralık 2026'da 76 kayıtlı liste sayfasında ölçüldü: yanlış uyarı yok,
 * `</html>` yazmayan yedisi dâhil. Bilinen sınır: listesi hiçbir kapsayıcının içinde olmayan sayfada kesinti görülmez.
 */
export function yaridaKesik(html: string, belgeMi: (href: string) => boolean): boolean {
  const acik: { ad: string; yer: number }[] = [];
  const sayi = new Map<string, number>(); // karşılığı olmayan kapanış bütün yığını taratmaz
  let sonBelge = -1;
  let bitis: number | null = null; // son `</html>`in ardı
  for (const e of html.matchAll(KAPSAYICI)) {
    const ad = e[3]?.toLowerCase();
    if (/^<\/h/i.test(e[0])) bitis = e.index + e[0].length;
    if (ad === undefined) {
      const m = e[4] === undefined ? undefined : e[4].matchAll(HREF).next().value;
      if (m !== undefined && belgeMi(m[1] ?? m[2] ?? m[3]!)) sonBelge = e.index;
    } else if (e[2] === "") {
      acik.push({ ad, yer: e.index });
      sayi.set(ad, (sayi.get(ad) ?? 0) + 1);
    } else if ((sayi.get(ad) ?? 0) > 0) {
      for (let son: string | null = null; son !== ad; ) {
        son = acik.pop()!.ad; // kapanan bölüm, içinde açık kalanları da kapatır
        sayi.set(son, sayi.get(son)! - 1);
      }
    }
  }
  if (bitis !== null && html.slice(bitis).replace(ETIKETSIZ, "").trim() === "") return false;
  return acik.some(({ yer }) => yer < sonBelge);
}

/**
 * Bağlantılarının hepsi önceki satırlarda da AYNI SÖZLE yazan belgelere giden satırların sayısı: ikinci kez yazılan belge okunamamış değildir. Aynı dosyayı başka adla yazan satırda bağlantı yanlış yapıştırılmıştır, belgesi okunamamıştır
 * (sözü «İndir» olan bağlantıda satırın adına bakılır: `Sayfa.baskaAdli`). Listede olmayan her bağlantı (bozuk, başka sitede, paylaş) satırı yinelenen olmaktan
 * çıkarır: yanında listedeki bir belgeye atıf duran bozuk satır sessiz kalmasın. İlk satırdan önceki (menü) ve sayacın alanından sonraki bağlantılar (altlık) satır sayılmaz. Aynı dosyayı iki numarayla veren satırlar zaten iki ögedir, düşülür.
 */
function yinelenenSatirlar(ayar: ListeBelgeAyari, { html, sonUrl, yerler, listeSonu }: { html: string; sonUrl: string; yerler: readonly number[]; listeSonu: number }, ogeler: readonly Sonuc[]): number {
  const oku = baglantiOkuyucu(ayar);
  const belgeler = new Set(ogeler.map((o) => ("resmi_link" in o ? o.resmi_link : null)));
  const satirlar = new Map<number, Set<string>>();
  let sira = 0;
  for (const m of html.slice(0, listeSonu).matchAll(HREF)) {
    while (sira < yerler.length && yerler[sira]! <= m.index + m[0].length) sira += 1; // satırın işareti bağlantının sözü ya da içindeki ilk öğe de olabilir
    if (sira === 0) continue;
    const b = oku(hrefOku(m[1] ?? m[2] ?? m[3]!), sonUrl);
    const soz = m[0].slice(m[0].indexOf(m[1] ?? m[2] ?? m[3]!) + (m[1] ?? m[2] ?? m[3]!).length).replace(/(?:\s|&nbsp;)+/g, " ").trim(); // öznitelikler de: `title` belgenin adı olabilir
    satirlar.set(sira, (satirlar.get(sira) ?? new Set()).add(b !== null && belgeler.has(b.adres) ? `${b.adres} ${soz}` : `${m.index}`));
  }
  const gorulen = new Set<string>();
  let yinelenen = 0;
  for (const baglantilar of satirlar.values()) {
    if ([...baglantilar].every((b) => gorulen.has(b))) yinelenen += 1;
    for (const b of baglantilar) gorulen.add(b);
  }
  return Math.max(0, yinelenen - (ogeler.length - belgeler.size));
}

/** Sayılan satırlardan, bağlantısı alınmayan bir belgeye gidenler çıkarılır. Satır, işaretinden sonraki ilk bağlantınındır. */
function alinanYerler(ayar: ListeBelgeAyari, html: string, sonUrl: string, yerler: readonly number[], suzulen: ReadonlySet<string>): number[] {
  const oku = baglantiOkuyucu(ayar);
  const baglantilar = [...html.matchAll(HREF)];
  let i = 0;
  return yerler.filter((yer) => {
    while (i < baglantilar.length && baglantilar[i]!.index < yer) i += 1;
    const m = baglantilar[i];
    return m === undefined || !suzulen.has(oku(hrefOku(m[1] ?? m[2] ?? m[3]!), sonUrl)?.adres ?? "");
  });
}

/**
 * `yil`: sayfa bir yılınsa o yıl; numaralar da yılla başlar (SPK) ve başka yılın numarası sayfanın kayıp satırı değildir. `numarasizKalir`: numarası okunamayan satırın da kimliği vardır (`adrestenKimlikli` ya da kurumun
 * kendi künyesi). `ayricaSayilir`: bağlantısı belge olmayan satırı kurumun kendi sayımı söyler (`satirTarihli`, `satir_sayaci`), burada okunamamış sayılmaz: bağlantı menünün de olabilir.
 */
function sayfaOku(kurum: string, html: string, ayar: ListeBelgeAyari, sayfaAdresi: string, yil: number | null, numarasizKalir: boolean, ayricaSayilir = false): Sayfa {
  const baglantiOku = baglantiOkuyucu(ayar);
  const [sayiKalibi, esasKalibi, tarihKalibi, konuKalibi] = [ayar.alanlar.sayi, ayar.alanlar.esas, ayar.alanlar.tarih, ayar.alanlar.konu].map(kalipKur) as [RegExp | null, RegExp | null, RegExp | null, RegExp | null];
  const alinanKalibi = ayar.alinan === null ? null : new RegExp(ayar.alinan, "iu");
  const benzerKalibi = alinanKalibi === null || typeof ayar.benzeri !== "string" ? null : new RegExp(ayar.benzeri, "iu");

  const ilkDilim = ILK_DILIM.has(kurum);
  // Belgeye yalnız benzeyen bağlantı da satır sınırıdır: numarası sonraki belgeye geçmesin.
  const baglantilar = htmlBaglantiSatirlari((ilkDilim ? html : satirBaslariniYaz(html)) + SAYFA_SONU, (href) => baglantiOku(href, sayfaAdresi) !== null).map((b) => {
    const [onceki, baglantiMetni] = [b.onceki, b.metin].map((m) => temiz(m.replaceAll(SATIR_BASI, " "))) as [string, string];
    const metin = `${onceki} ${baglantiMetni}`;
    // Künyedeki biçimiyle: `2026/09` ile `2026/9` aynı numaradır.
    const numaralar = eslesmeler(sayiKalibi, metin).map(({ deger, blok, son }) => ({ sayi: (listeKurumuMu(kurum) ? kurumKimligiCoz(kurum, deger)?.sayi : null) ?? deger, blok, son }));
    // Satırın numarası bağlantıya en yakın olandır; öncesinde arama formu olabilir. Ama tablo satırında ya da liste öğesinde ilk olandır: ardındaki konu başka belgenin numarasını anabilir.
    const satirBasi = b.onceki.lastIndexOf(SATIR_BASI);
    const bas = satirBasi < 0 ? onceki.length : onceki.length - temiz(b.onceki.slice(satirBasi + 1)).length;
    const satirda = numaralar.filter((n) => n.son > bas);
    const iceride = numaralar.some((n) => n.son > onceki.length);
    const kendi = iceride || satirda.length === 0 ? numaralar.length - 1 : numaralar.indexOf(satirda[0]!);
    // Bağlantının metninde yazan numaranın yanında satır başka bir numara daha yazıyorsa hangisinin belgenin olduğu bilinmez.
    const belirsiz = !ilkDilim && iceride && new Set(satirda.map((n) => n.sayi)).size > 1;
    // `uzaklik`: numaranın bittiği yerden bağlantıya; bağlantının içindeyse eksi, numara yoksa -Infinity.
    const alinir = alinanKalibi === null || alinanKalibi.test(metin.slice(-SATIR_PENCERESI)); // alınmayan belge satır sınırıdır: numarası ne komşusuna geçer ne kayıp sayılır
    const benzer = !alinir && benzerKalibi !== null && benzerKalibi.test(adDegilMi(baglantiMetni) ? onceki.slice(-BENZER_PENCERESI) : baglantiMetni.slice(-SATIR_PENCERESI));
    // Her belgesi numaralı kurumda önündeki yazıda `alinan`a uyan bir ad var, numarası okunamıyor: bağlantısı tanınmayan önceki satırdır.
    const numarasizAd = !adrestenKimlikli(ayar) && alinanKalibi !== null && alinanKalibi.test(onceki.slice(-SATIR_PENCERESI)) && !numaralar.some((n) => n.son <= onceki.length);
    return { ...baglantiOku(b.href, sayfaAdresi)!, satirYeri: satirBasi < 0 ? 0 : bas, onceki, baglantiMetni, metin, numaralar, kendi, belirsiz, alinir, benzer, numarasizAd, uzaklik: onceki.length - (numaralar[kendi]?.son ?? Infinity) };
  });

  // Sayfanın düzeni, numaralı belgelerin en az yarısından okunur: tek satırın başka biçimde yazılması öbürlerini düşürmez.
  const numaralilar = baglantilar.filter((b) => b.uyar && b.alinir && !b.belirsiz && b.numaralar.length > 0);
  const cogunda = (kosul: (b: (typeof baglantilar)[number]) => boolean): boolean => numaralilar.filter(kosul).length * 2 >= numaralilar.length;
  const enUzak = cogunda((b) => b.uzaklik < 0) ? -1 : ayar.numara_uzakligi; // numara bağlantının içinde yazılıyorsa (SPK) önünde kalan numara başka satırındır
  const tarihSonra = tarihKalibi !== null && cogunda((b) => b.metin.search(tarihKalibi) >= b.numaralar[0]!.son);

  const satirlar: ListeSatiri[] = [];
  const uyarilar: string[] = [];
  const gorulen = new Set<string>(); // numaralar, numarasız belgelerin kimlikleri, adresler ve "numara adres" çiftleri
  const adlar = new Map<string, { satir: ListeSatiri; adlar: string[] }>(); // adres → satırı ve o adresi yazan satırların adları
  const suzulen = new Set<string>();
  let [atlanan, okunamayan, baskaAdli] = [0, 0, 0];
  const okunamadi = (): void => {
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    atlanan += 1;
    okunamayan += 1;
  };
  for (const { adres, uyar, alinir, satirYeri, onceki, baglantiMetni, metin, numaralar, kendi, belirsiz, uzaklik } of baglantilar) {
    if (!uyar || !alinir) continue;
    // Resmî veride tarih önce bağlantının kendi metninden, yoksa yalnız satırından okunur: önceki belgenin bağlantısından sonra yazan tarih bu belgenin önündedir. Kurumların yanıtı sabittir.
    const veriMi = ayar.tip === "resmi_veri";
    const adindaki = veriMi ? eslesmeler(tarihKalibi, baglantiMetni).at(-1)?.deger : undefined;
    const uzak = uzaklik > enUzak;
    const sayi = uzak || belirsiz ? null : (numaralar[kendi]?.sayi ?? null);
    // Numarasız satırda önceki belgenin nerede bittiğini numara göstermez: ad yalnız kendi tablo satırından ya da liste öğesinden okunur.
    const kendiAdi = adrestenKimlikli(ayar) && !veriMi ? (eslesmeler(konuKalibi, onceki.slice(satirYeri)).at(-1)?.deger ?? null) : null;
    if (sayi === null) {
      if (gorulen.has(adres)) {
        if (veriMi) {
          // Resmî veride ilk bağlantı görselse belgenin adı ve tarihi bundadır; kurumlarda bakılmaz, yanıtları sabittir.
          const ilk = !adDegilMi(baglantiMetni) ? satirlar.find((s) => s.adres === adres && adDegilMi(s.metin)) : undefined;
          if (ilk !== undefined) {
            ilk.metin = baglantiMetni;
            ilk.tarih = trTarihOku(adindaki ?? "") ?? ilk.tarih ?? trTarihOku(eslesmeler(tarihKalibi, metin).at(-1)?.deger ?? "");
          }
          continue;
        }
        // Satırı zaten okunan belgenin ikinci bağlantısı. Satırın adı başkaysa iki satırdan birinin bağlantısı yanlıştır, hangisinin olduğu bilinmez: belge iki adı da taşır, öbür belge okunamamıştır.
        const ilk = adlar.get(adres);
        if (kendiAdi === null || ilk === undefined || ilk.adlar.includes(adAnahtari(kendiAdi))) continue;
        ilk.adlar.push(adAnahtari(kendiAdi));
        ilk.satir.konu = `${ilk.satir.konu} ${OBUR_ADI}${kendiAdi})`;
        ekle(uyarilar, "eslesme_belirsiz");
        baskaAdli += 1;
        okunamadi();
        continue;
      }
      if (belirsiz) ekle(uyarilar, "ayristirma_kaymasi_olasi");
      if (!numarasizKalir) {
        // Kalıbı yalnız istenen belgeleri tutan kurumda numarası okunamayan satırdır. Öbürlerinde menüdendir (kanun, yönetmelik), "bülten" diyorsa yine satırdır.
        if ((ayar.tip === "karar" && !ILK_DILIM.has(kurum)) || alinanKalibi !== null || BULTEN.test(baglantiMetni) || BULTEN.test(onceki.slice(-BULTEN_PENCERESI)) || BULTEN.test(temiz(dosyaAdi(adres)))) okunamadi();
        continue;
      }
      const kimlik = belgeKimligi(kurum, ayar, { sayi, adres })?.kimlik;
      if (kimlik !== undefined) {
        if (gorulen.has(kimlik)) ekle(uyarilar, "eslesme_belirsiz");
        gorulen.add(kimlik);
      }
    } else {
      const belge = `${sayi} ${adres}`;
      if (gorulen.has(belge)) {
        atlanan += 1;
        continue;
      }
      if (gorulen.has(sayi)) ekle(uyarilar, "eslesme_belirsiz"); // iki ayrı belge: hangisinin doğru olduğu bilinmez, ikisi de kalır
      gorulen.add(sayi).add(belge);
    }
    gorulen.add(adres);
    // Tarih ve konu öbür satırdan alınmaz. Önünde başka numara varsa onun bittiği yerden, tarihi numaradan sonra yazan sayfada (Rekabet, SPK) kendi numarasından başlanır.
    const baska = numaralar.slice(0, kendi).findLastIndex((n) => n.sayi !== sayi);
    const bas = uzak ? onceki.length : baska < 0 ? 0 : numaralar[tarihSonra ? baska + 1 : baska]!.son;
    // Numaranın kalıbı satırın başlık alanını kapsıyorsa (TBB, RTÜK) tarih de esas da oradan okunur: ardındaki konu başka bir kararın numarasını ve tarihini anabilir.
    const blok = sayi === null ? "" : numaralar[kendi]!.blok;
    const tarih = adindaki ?? (eslesmeler(tarihKalibi, blok).at(-1) ?? eslesmeler(tarihKalibi, metin.slice(veriMi ? Math.max(bas, satirYeri) : bas)).at(-1))?.deger;
    const satir: ListeSatiri = {
      sayi,
      esas: eslesmeler(esasKalibi, blok).at(-1)?.deger ?? null,
      tarih: tarih === undefined ? null : trTarihOku(tarih),
      konu: adrestenKimlikli(ayar) && !veriMi ? kendiAdi : (eslesmeler(konuKalibi, onceki.slice(bas)).at(-1)?.deger ?? null),
      adres,
      metin: baglantiMetni,
    };
    satirlar.push(satir);
    if (kendiAdi !== null) adlar.set(adres, { satir, adlar: [adAnahtari(kendiAdi)] });
  }
  const kayip = new Set<string>(); // belgesi tanınmayan satırların numaraları
  for (const { adres, uyar, alinir, benzer, numaralar, kendi, numarasizAd, uzaklik } of baglantilar) {
    if (numarasizAd) okunamadi();
    if (!alinir) {
      if (uyar && !benzer) suzulen.add(adres);
      if (uyar && benzer && !gorulen.has(adres)) {
        gorulen.add(adres);
        okunamadi();
      }
      continue;
    }
    for (const n of numaralar) if (!gorulen.has(n.sayi)) kayip.add(n.sayi);
    // Belgeye benzeyen bağlantının kendi numarası, anıldığı yerden başka bir belgeye yazılmış olsa da kayıptır.
    const kayipNumara = uyar || adres === SAYFA_SONU_ADRESI || uzaklik > enUzak ? undefined : numaralar[kendi];
    if (kayipNumara !== undefined) kayip.add(kayipNumara.sayi);
    // Adı istenen belgelerinki, bağlantısı belgeye yalnız benziyor (başka tür, başka dizin): okunamayan satırdır.
    else if (!uyar && !ayricaSayilir && alinanKalibi !== null && adres !== SAYFA_SONU_ADRESI && !gorulen.has(adres)) {
      gorulen.add(adres);
      okunamadi();
    }
  }
  for (const n of kayip) if (yil === null || n.startsWith(`${yil}/`)) okunamadi();
  return { satirlar, uyarilar, atlanan, okunamayan, baskaAdli, suzulen };
}

/**
 * Liste sayfasının numaralı satırları, sayfadaki sırayla. `sayfaAdresi`: göreli bağlantıların çözüleceği adres. Uyarılar:
 *
 * - `ayristirma_kaymasi_olasi`: bir satır okunamadı (`alinan`a uymayan, `benzeri`ne uyan belge; adı `alinan`a uyup bağlantısı belge kalıbına uymayan satır; numarasız bülten; numaranın bağlantısı belge kalıbına uymuyor, uzakta ya da yok; satırda iki ayrı numara var). Aynı sayfada bir belgeye yazılan numaranın başka yerde anılması uyarı vermez.
 *   Bilinen sınır: numarayı bağlantının önünde yazan sayfada, bağlantısı belgeye benzemeyen satırın ardından `numara_uzakligi` içinde numarasız bir belge gelirse numara uyarısız o belgeye yazılır.
 *   Böyle bir satırın numarası sayfada başka bir belgeye de yazıldıysa anmadan ayırt edilemez, uyarı düşmez. Yıl sayfasında (SPK) bağlantısı bozuk, başka yıldan satır da uyarısız düşer.
 * - `eslesme_belirsiz`: aynı numara ya da aynı kimlik iki ayrı belgede; iki satır da kalır. Aynı belgenin yinelenen bağlantısı tek satırdır, uyarı vermez.
 *
 * `alinan` kalıbına uymayan belge listeye girmez: sayfanın öbür belgelerindendir. `benzeri` kalıbına uyuyorsa kurum yazımını değiştirmiş olabilir, satır okunamamış sayılır. Bilinen sınır: ikisine de uymayan yeni bir yazım
 * uyarısız düşer. Onu ve hiçbir kuralın görmediği bozuk bağlantıyı yalnız `satir_sayaci` gösterir (`ara`).
 */
export function satirlariOku(kurum: string, html: string, ayar: ListeBelgeAyari, sayfaAdresi: string): { satirlar: ListeSatiri[]; uyarilar: string[] } {
  const { satirlar, uyarilar } = sayfaOku(kurum, html, ayar, sayfaAdresi, null, adrestenKimlikli(ayar));
  return { satirlar, uyarilar };
}

/** Listenin ucundan (`KurumEki.uc`) gelen satırlar. */
function ucOku(uc: ListeUcu, yanit: string, ayar: ListeBelgeAyari, arama: Readonly<Record<string, string>>): Sayfa & { toplam: number | null } {
  const { satirlar, toplam, uyarilar = [] } = uc.satirlar(yanit, arama);
  const baglantiOku = baglantiOkuyucu(ayar);
  const okunan = satirlar.filter((s) => baglantiOku(s.adres)?.uyar === true);
  const atlanan = satirlar.length - okunan.length;
  return { satirlar: okunan, uyarilar: [...(atlanan === 0 ? [] : ["ayristirma_kaymasi_olasi"]), ...uyarilar], atlanan, okunamayan: atlanan, baskaAdli: 0, suzulen: new Set(), toplam };
}

// --- künye -----------------------------------------------------------------------------------------------------------

const METIN_DURUMU: Record<ListeBelgeAyari["metin"], MetinDurumu> = { tam: "acilabilir", izinli_bolumler: "izinli_bolumler", yok: "verilmiyor" };

/** Bağlantı metninden kurulan başlığın ve konunun en çok uzunluğu. */
const METIN_AZAMI = 400;
const kisaMetin = (metin: string): string => {
  const tek = tekSatir(metin);
  return tek.length <= METIN_AZAMI ? tek : kirp(tek, METIN_AZAMI - 1); // `kirp` sona "…" ekler
};

/** `{sayi}`, `{konu}` (yoksa bağlantının metni) ve `{metin}` yerine satırın yazdığı; hiçbiri yazmıyorsa kurumun adı (`tanim` araç açıklamasının konu sözüdür, belgenin başlığı olmaz); resmî veri listesinde `tanim` belgelerin adıdır. */
function baslikKur(ayar: ListeBelgeAyari, s: ListeSatiri): string {
  const deger = { sayi: s.sayi ?? "", konu: s.konu ?? s.metin, metin: s.metin };
  return kisaMetin(ayar.baslik.replace(/\{(sayi|konu|metin)\}/g, (_, ad: keyof typeof deger) => deger[ad])) || (ayar.tip === "resmi_veri" ? ayar.tanim : ayar.kurum);
}

/** Kurum metni veriyor mu, bağlantının dosyası okunabiliyor mu? Denenmemiş metin «okunamadı» değildir. */
const metinDurumu = (ayar: ListeBelgeAyari, adres: string): MetinDurumu => (ayar.metin !== "yok" && /\.(?:doc|zip)$/i.test(adres) ? "okunamadi" : METIN_DURUMU[ayar.metin]);

/** Numara kurumun biçiminde değilse (`074`) ya da numarasız belgenin adresi kimlik vermiyorsa `null`. */
export function belgeKunyesi(kurum: string, ayar: ListeBelgeAyari, s: ListeSatiri): Sonuc | null {
  const kimlik = belgeKimligi(kurum, ayar, s);
  if (kimlik === null) return null;
  return KurumBelgesi.parse({
    tip: "kurum_belgesi",
    kaynak: kurum,
    kimlik: kimlik.kimlik,
    kurum: ayar.kurum,
    tur: ayar.belge_turu,
    sayi: s.sayi,
    tarih: s.tarih,
    baslik: baslikKur(ayar, s),
    metin_durumu: metinDurumu(ayar, s.adres),
    resmi_link: s.adres,
    tr_uri: kimlik.tr_uri,
  });
}

/** Resmî veri ögesinin künyesi; kimliği kaynağın kalıbına (`veri.kimlik`) uymayan satır `null`: araç o kimliği sonra kabul etmezdi. */
export function veriKunyesi(kaynak: string, ayar: ListeBelgeAyari, veri: VeriAyari, s: ListeSatiri, fark?: KurumEki["veriFarki"]): ResmiVeri | null {
  const kimlik = belgeKimligi(kaynak, ayar, s)?.kimlik;
  if (kimlik === undefined || !veriKimligiMi(veri, kimlik)) return null;
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak,
    kimlik,
    kurum: ayar.kurum,
    veri_turu: veri.tur,
    tarih: s.tarih,
    baslik: baslikKur(ayar, s),
    metin_durumu: metinDurumu(ayar, s.adres),
    resmi_link: s.adres,
    bilgi: s.sayi === null ? {} : { sayi: s.sayi },
    ...fark?.(s),
  });
}

/** `kararKunyesi`nin, satırın kimliği okunamadığında verdiği ayrıntı: `ara` o satırı atlar, liste düşmez. */
const KIMLIK_YOK = "satir_kimligi_yok";

/**
 * Tek karar olan belgenin künyesi (`tip: karar`). Künyede konu alanı yoktur; Rekabet'te ve KVKK'da olduğu gibi `daire`ye yazılır: satırın konusu, yoksa bağlantının metni.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`satir_kimligi_yok`: numara okunamadı ya da kurumun biçiminde değil.
 */
export function kararKunyesi(s: ListeSatiri, ayar: ListeBelgeAyari, kurum: string): Kunye {
  const kimlik = belgeKimligi(kurum, ayar, s);
  if (kimlik === null) throw new AdaptorHatasi("ayristirma_kaymasi", KIMLIK_YOK);
  return Kunye.parse({
    tip: "karar",
    kaynak: kurum,
    kimlik: kimlik.kimlik,
    tur: ayar.belge_turu,
    mahkeme: ayar.kurum,
    daire: kisaMetin(s.konu ?? "") || kisaMetin(s.metin) || null,
    esas_no: s.esas ?? "",
    karar_no: s.sayi,
    karar_tarihi: s.tarih,
    resmi_link: s.adres,
    tr_uri: kimlik.tr_uri,
  });
}

function kunyeKur(kurum: string, ayar: ListeBelgeAyari, ek: KurumEki, s: ListeSatiri): Sonuc | null {
  if (ek.kunye === undefined) return ek.veri === undefined ? belgeKunyesi(kurum, ayar, s) : veriKunyesi(kurum, ayar, ek.veri, s, ek.veriFarki);
  try {
    return ek.kunye(s, ayar, kurum);
  } catch (e) {
    if (e instanceof AdaptorHatasi && e.ayrinti === KIMLIK_YOK) return null;
    throw e;
  }
}

type TarihliSatir = { tarih: string; metin: string; href: string; adresler: string[] };
/** Bağlantısı belge olmayan (`#`, başka site, sorgu ekranı) satırın künyesi: metni açılmaz, kimliği başlığından ve tarihindendir. Bağlantısı kurumun kendi sitesinde başka bir sayfaysa verilir, değilse liste sayfasınınki. */
function baglantisizKunye(kurum: string, ayar: ListeBelgeAyari, { tarih, metin, href }: TarihliSatir, sayfaAdresi: string): Sonuc | null {
  const liste = new URL(ayar.adres);
  const url = URL.canParse(href, sayfaAdresi) ? new URL(href, sayfaAdresi) : null;
  const sitede = url !== null && url.origin === liste.origin && url.username === "" && url.password === "" && url.pathname !== liste.pathname;
  const ad = `${metin.slice(0, METIN_AZAMI)} ${tarih}`.replace(/[^\p{L}\p{N}]+/gu, "-");
  const kunye = belgeKunyesi(kurum, ayar, { sayi: null, esas: null, tarih: trTarihOku(tarih), konu: null, metin, adres: `${liste.origin}/${ad}` });
  return kunye?.tip === "kurum_belgesi" ? { ...kunye, metin_durumu: "okunamadi", resmi_link: sitede ? url.href : ayar.adres } : null;
}

/**
 * Satırları tarihle başlayan sayfanın (`KurumEki.satirTarihli`) dökümü. Satır, bağlantısının adresine bakılmadan önündeki tarihten sayılır: `ogeler`e (`sayfaOku`nun verdiği belgeler) girmeyen satırın başlığı
 * `alinan`a uyuyorsa başlığıyla verilir (`baglantisizKunye`), uymuyorsa yalnız sayılır. Sıra sayfanındır. Uyarılar: `liste_dokumu/…` hep; çoğunun bağlantısı tanınmıyorsa ya da başlığı okunamayan satır varsa
 * `ayristirma_kaymasi_olasi`; verilen belge hiçbir satırda değilse `satir_sayaci_uyusmuyor`. Tarihi kalıba uymayan satır da sayılır: başlığı, tarihi olsa `alinan`a uyacaksa okunamamıştır, uymayacaksa süzülmüştür.
 */
function satirDokumu(kurum: string, ayar: ListeBelgeAyari, { bas, son }: NonNullable<KurumEki["satirTarihli"]>, { html: sayfa, sonUrl }: { html: string; sonUrl: string }, okunan: readonly Sonuc[]): { ogeler: Sonuc[]; okunamayan: number; uyarilar: string[] } {
  const baglantiOku = baglantiOkuyucu(ayar);
  const tarihKalibi = kalipKur(ayar.alanlar.tarih);
  const alinanKalibi = ayar.alinan === null ? null : new RegExp(ayar.alinan, "iu");
  // Altlıktaki bağlantı son satırın sanılmasın (altlık yoksa yalnız sayfanın son karakteri gider). Her satırın önüne konan işaret, bağlantının önündeki metinde sayılır.
  const html = sayfa.slice(0, sayfa.lastIndexOf(son)).replaceAll(bas, SATIR_BASI + bas);
  const satirlar: TarihliSatir[] = [];
  const tarihler: string[] = [];
  for (const b of htmlBaglantiSatirlari(html + SAYFA_SONU, () => true)) {
    const yazan = eslesmeler(tarihKalibi, temiz(b.onceki)).map((e) => e.deger);
    while (yazan.length < b.onceki.split(SATIR_BASI).length - 1) yazan.push(""); // tarihi okunamayan satır
    tarihler.push(...yazan); // sonuncusu bu bağlantının satırınındır, öncekilerin bağlantısı yoktur
    if (b.href === SAYFA_SONU_ADRESI) break;
    if (yazan.length > 0) satirlar.push({ tarih: yazan.at(-1)!, metin: temiz(b.metin), href: b.href, adresler: [] });
    const belge = baglantiOku(b.href, sonUrl);
    if (belge?.uyar === true) satirlar.at(-1)?.adresler.push(belge.adres);
  }

  const adresi = (o: Sonuc): string => ("resmi_link" in o ? (o.resmi_link ?? "") : "");
  // Tarihi okunamayan satırın belgesi önceki satırın tarihini almıştır: verilmez.
  const belgeler = okunan.filter((o) => !satirlar.some((s) => !s.tarih && s.adresler.includes(adresi(o))));
  const adresler = new Set(belgeler.map(adresi));
  const verilen = new Set<Sonuc>();
  const kimlikler = new Set<string>();
  let [okunamayan, suzulen, baglantisiz] = [tarihler.length - satirlar.length, 0, 0];
  for (const satir of satirlar) {
    if (satir.adresler.some((a) => adresler.has(a))) {
      for (const o of belgeler) if (satir.adresler.includes(adresi(o))) verilen.add(o);
      continue;
    }
    if (satir.metin !== "" && alinanKalibi?.test(`${satir.tarih || tarihler.find(Boolean)} ${satir.metin.slice(0, SATIR_PENCERESI)}`) === false) {
      suzulen += 1;
      continue;
    }
    const kunye = !satir.metin || !satir.tarih ? null : baglantisizKunye(kurum, ayar, satir, sonUrl);
    if (kunye?.tip !== "kurum_belgesi") okunamayan += 1;
    else if (!kimlikler.has(kunye.kimlik)) {
      kimlikler.add(kunye.kimlik);
      verilen.add(kunye);
      baglantisiz += 1;
    }
  }
  const satirsizlar = belgeler.filter((o) => !verilen.has(o));
  const ogeler = [...verilen, ...satirsizlar];
  if (satirsizlar.length > 0) return { ogeler, okunamayan: 0, uyarilar: ["ayristirma_kaymasi_olasi", "satir_sayaci_uyusmuyor"] }; // tarih yer değiştirmiş: sayım güvenilmez
  const gunler = tarihler.flatMap((t) => trTarihOku(t) ?? []).sort();
  const dokum = dokumUyarisi({ satir: tarihler.length, suzulen, baglantisiz, enEski: gunler[0] ?? null, enYeni: gunler.at(-1) ?? null });
  return { ogeler, okunamayan, uyarilar: [...(okunamayan > 0 || baglantisiz * 2 > ogeler.length ? ["ayristirma_kaymasi_olasi"] : []), dokum] };
}

/** Yılın ilk iki ayında, tanınan ama verilecek duyurusu olmayan sayfa mı? Yıl kutusu ile altlık yerindedir; satırı yoksa aralarında belge bağlantısı da yoktur (satırın yapısı değişmiş olurdu). */
function yilinIlkSayfasiMi(ayar: ListeBelgeAyari, { son, yilSecimi }: NonNullable<KurumEki["satirTarihli"]>, { html, sonUrl }: { html: string; sonUrl: string }, satir: number): boolean {
  if (!["01", "02"].includes(bugun().slice(5, 7))) return false;
  const [bas, bitis] = [html.indexOf(yilSecimi), html.lastIndexOf(son)];
  const oku = baglantiOkuyucu(ayar);
  return bas >= 0 && bitis > bas && (satir > 0 || ![...html.slice(bas, bitis).matchAll(HREF)].some((m) => oku(hrefOku(m[1] ?? m[2] ?? m[3]!), sonUrl)?.uyar === true));
}

/** Belgenin kurumda verilecek metni, bölünmeden: yalnız T.C. kimlik no, telefon, e-posta gibi kişisel numaralar maskelenir. Kişi adı MASKELENMEZ. */
export const duzMetin = numaralariGizle;

// --- işlemler --------------------------------------------------------------------------------------------------------

/** Gövdedeki arama → sitenin arama alanları (`arama.sabit` dâhil); arama yazılmamışsa `null`. Sitede karşılığı olmayan arama reddedilir. */
function aramaKur(ayar: ListeBelgeAyari, ek: KurumEki, govde: Record<string, unknown>): Record<string, string> | null {
  const yazilan = [...ARAMA_ALANLARI, ...TARIH_ALANLARI].filter((alan) => typeof govde[alan] === "string");
  if (yazilan.length === 0) return null;
  const { arama } = ayar;
  const alanlar: Record<string, string> = { ...arama?.sabit };
  const eslenen = (g: Record<string, unknown>): Record<string, string> => ek.aramaAlanlari?.(g) ?? {};
  const tasinir = (alan: string): boolean => JSON.stringify(eslenen(govde)) !== JSON.stringify(eslenen(Object.fromEntries(Object.entries(govde).filter(([ad]) => ad !== alan))));
  for (const alan of yazilan) {
    const ad = arama === null || alan === "tarih_bas" || alan === "tarih_bit" ? null : arama[alan];
    if (ad !== null) alanlar[ad] = govde[alan] as string;
    else if (arama === null || !tasinir(alan)) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  }
  return { ...alanlar, ...eslenen(govde) };
}

/** Yönlendirilen adres istenenin bütün parametrelerini aynı değerle taşıyor mu? Taşımıyorsa başka bir listedir: süzülmemiş, başka sayfa ya da (`yil=0` düştüyse) yalnız bu yıl. */
function istenenListe(istenen: string, acilan: string): boolean {
  const { searchParams } = new URL(acilan);
  return [...new URL(istenen).searchParams].every(([ad, deger]) => searchParams.get(ad) === deger);
}

/** Sayfada aynı listenin (`acilan`ın öbür parametrelerini taşıyan) daha büyük numaralı bir sayfasına bağlantı var mı? */
export function sonrakiSayfaVarMi(html: string, acilan: string, parametre: string, sayfa: number): boolean {
  const liste = new URL(acilan);
  liste.searchParams.delete(parametre);
  for (const m of html.matchAll(HREF)) {
    const href = hrefOku(m[1] ?? m[2] ?? m[3]!);
    if (!href.includes(`${parametre}=`) || !URL.canParse(href, acilan)) continue;
    const url = new URL(href, acilan);
    const no = url.searchParams.get(parametre) ?? "";
    if (/^[0-9]{1,6}$/.test(no) && Number(no) > sayfa && url.origin === liste.origin && url.pathname === liste.pathname && istenenListe(liste.href, url.href)) return true;
  }
  return false;
}

const yonlendirme = (ek: KurumEki): { yonlendirmeAzami?: number } => (ek.yonlendirmesiz === true ? { yonlendirmeAzami: 0 } : {});

/** Liste ya da arama sayfasının isteği. */
function listeIstegi(ayar: ListeBelgeAyari, arama: Record<string, string> | null, yil: number, sayfa: number): { yontem: "GET" | "POST"; adres: string; form: string | null } {
  const url = new URL(ayar.adres.replaceAll("{yil}", String(yil)));
  const post = arama !== null && ayar.arama?.yontem === "post";
  if (!post) for (const [ad, deger] of Object.entries(arama ?? {})) url.searchParams.set(ad, deger);
  if (sayfa > 1 && ayar.sayfa_parametresi !== null) url.searchParams.set(ayar.sayfa_parametresi, String(sayfa));
  return { yontem: post ? "POST" : "GET", adres: url.href, form: post ? new URLSearchParams(arama).toString() : null };
}

async function ara(kurum: string, ayar: ListeBelgeAyari, ek: KurumEki, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const verilenYil = typeof govde["yil"] === "number" ? govde["yil"] : null;
  const gun = bugun();
  const yil = verilenYil ?? Number(gun.slice(0, 4));
  const yilli = ayar.adres.includes("{yil}");
  if (verilenYil !== null && !yilli) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak"); // liste yıla bölünmemiş: bütün yıllar o yılınmış gibi dönmesin
  if (typeof govde["kimlik"] === "string") throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak"); // resmî veri gövdesi: öge listeden kimliğiyle bulunur, bütün liste o ögeymiş gibi dönmesin
  const arama = aramaKur(ayar, ek, govde);
  if (sayfa > 1 && ayar.sayfa_parametresi === null) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde"); // liste tek sayfadır: ilk sayfa ikinci diye dönmesin
  const numarasizKalir = adrestenKimlikli(ayar) || ek.kunye !== undefined;
  const sayac = ayar.satir_sayaci ?? null;
  type Okunan = Sayfa & { html: string; sonUrl: string; yerler: number[]; listeSonu: number; toplam?: number | null };
  const satirsiz = (o: Okunan): boolean => o.satirlar.length === 0 && o.atlanan === 0 && o.yerler.length === 0;
  const oku = async (y: number): Promise<Okunan> => {
    const { uc } = ek;
    const { yontem, adres, form } = uc === undefined ? listeIstegi(ayar, arama, y, sayfa) : { yontem: "POST" as const, adres: uc.adres, form: new URLSearchParams(uc.form(arama ?? {}, sayfa)).toString() };
    const kabul = uc === undefined ? KABUL : UC_KABUL;
    const istek = istemci.metinAl(yontem, adres, { islem: "ara", ...(form === null ? { basliklar: kabul } : { govde: form, basliklar: { ...kabul, "content-type": "application/x-www-form-urlencoded" }, yonlendirmeAzami: 0 }), ...yonlendirme(ek) }); // izlenen yönlendirme formu düşürürdü
    const gelen = await istek.catch((e: unknown) => {
      // SPK olmayan yılın sayfasını 200 kodlu `/404.html`e yönlendirir (25 Aralık 2026'da 2031 için görüldü): kaynak bozuk değildir, o sayfa yoktur.
      throw yilli && e instanceof AdaptorHatasi && e.ayrinti === "sahte_basari" ? new AdaptorHatasi("http_404") : e;
    });
    const yanit = ek.sayfaDuzelt === undefined ? gelen : { ...gelen, metin: ek.sayfaDuzelt(gelen.metin) };
    if (!istenenListe(adres, yanit.sonUrl)) throw new AdaptorHatasi("ayristirma", "arama_yonlendirildi");
    const okunan = uc === undefined ? sayfaOku(kurum, yanit.metin, ayar, yanit.sonUrl, yilli ? y : null, numarasizKalir, ek.satirTarihli !== undefined || sayac !== null) : ucOku(uc, yanit.metin, ayar, arama ?? {});
    const html = sayac === null ? yanit.metin : varlikCoz(yanit.metin);
    const yerler = sayac === null ? [] : satirYerleri(sayac, html);
    const listeSonu = sayac === null ? 0 : (sayacAlanlari(sayac, html).at(-1)?.[1] ?? 0);
    return { ...okunan, html, sonUrl: yanit.sonUrl, listeSonu, yerler: ek.suzulenSayilmaz === true ? alinanYerler(ayar, html, yanit.sonUrl, yerler, okunan.suzulen) : yerler };
  };

  // Yeni yılın sayfası ocakta henüz açılmamış ya da boş olabilir: önceki yılınki okunur. Öbür aylarda eksik ya da boş sayfa kaymadır, gizlenmez.
  const yedekVar = verilenYil === null && yilli && gun.slice(5, 7) === "01";
  let s: Okunan | null;
  try {
    s = await oku(yil);
  } catch (e) {
    if (!(yedekVar && e instanceof AdaptorHatasi && e.sebep === "http_404")) throw e;
    s = null;
  }
  // 2. sayfanın boş olması yılın sayfasının boş olduğunu göstermez; okunamayan satır varsa sayfa boş değildir.
  if (s === null || (yedekVar && sayfa === 1 && satirsiz(s))) s = await oku(yil - 1);

  const uyarilar = [...s.uyarilar];
  const { sonUrl } = s;
  const baglantiOku = baglantiOkuyucu(ayar);
  if (ek.uc === undefined && yaridaKesik(s.html, (href) => baglantiOku(hrefOku(href), sonUrl)?.uyar === true)) ekle(uyarilar, "ayristirma_kaymasi_olasi"); // eksik kalan satırlar da okunamamıştır
  let ogeler: Sonuc[] = [];
  for (const satir of s.satirlar) {
    const kunye = kunyeKur(kurum, ayar, ek, satir);
    if (kunye === null) ekle(uyarilar, "ayristirma_kaymasi_olasi");
    else ogeler.push(kunye);
  }
  const fark = sayac === null ? 0 : s.yerler.length - ogeler.length;
  const bilinen = s.baskaAdli + (s.satirlar.length - ogeler.length); // bağlantısı listedeki bir belgeye gitse de okunamadığı bilinen satırlar: yinelenen sayılmaz
  // Sayacı olmayan sayfada yalnız ayrıştırıcının gördüğü satırlar sayılır.
  let okunamayan = sayac === null ? s.okunamayan + (s.satirlar.length - ogeler.length) : fark <= 0 ? 0 : Math.max(0, fark - Math.max(0, yinelenenSatirlar(ayar, s, ogeler) - bilinen));
  if (okunamayan > 0 || fark < 0) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  if (fark < 0) ekle(uyarilar, "satir_sayaci_uyusmuyor"); // sayfaya uymayan sayaç düşen satırı da göstermezdi; kaç satırın eksik olduğu bilinmez, sayı yazılmaz

  if (ek.satirTarihli !== undefined) {
    const dokum = satirDokumu(kurum, ayar, ek.satirTarihli, s, ogeler);
    ({ ogeler, okunamayan } = dokum);
    for (const u of dokum.uyarilar) ekle(uyarilar, u);
  }

  const okunanToplam = (ek.uc === undefined ? ek.toplam?.(s.html) : s.toplam) ?? null;
  const yazan = okunanToplam !== null && okunanToplam >= ogeler.length ? okunanToplam : null;
  if (ogeler.length === 0) {
    const { dokum, kalan } = listeBilgisi(uyarilar);
    if (dokum !== null && kalan.length === 0 && yilinIlkSayfasiMi(ayar, ek.satirTarihli!, s, dokum.satir)) return AramaSonucu.parse({ ogeler, toplam: 0, uyarilar });
    const satirVar = !satirsiz(s);
    if (!satirVar && sayfa > 1) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
    if (satirVar || arama === null || (yazan ?? 0) > 0) throw new AdaptorHatasi("ayristirma_kaymasi", satirVar ? "liste_ogeleri_okunamadi" : "liste_bos");
    // Aramada "sonuç yok" ile kayma bu yanıttan ayırt edilemez; ayıran tek şey sayfanın "0 sonuç" yazmasıdır.
    if (yazan === null) ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return AramaSonucu.parse({ ogeler, toplam: 0, uyarilar });
  }

  let toplam = yazan;
  if (toplam === null) {
    const boy = ayar.sayfa_satiri;
    toplam = (boy === null ? 0 : (sayfa - 1) * boy) + ogeler.length;
    const dolu = boy !== null && Math.max(s.satirlar.length + s.atlanan, s.yerler.length) >= boy;
    const formlu = ek.uc !== undefined || (arama !== null && ayar.arama?.yontem === "post"); // formla arayan sayfanın bağlantıları aramasız listenindir
    if (dolu || (ayar.sayfa_parametresi !== null && !formlu && sonrakiSayfaVarMi(s.html, sonUrl, ayar.sayfa_parametresi, sayfa))) ekle(uyarilar, "sonuc_tavani_kesildi"); // toplam alt sınırdır
  }
  return AramaSonucu.parse({ ogeler, toplam, uyarilar, ...(okunamayan === 0 ? {} : { okunamayan_satir: okunamayan }) });
}

type BelgeIsaretleri = NonNullable<ListeBelgeAyari["belge"]>;
/** `i`de açılan öğenin kendi kapanışının sonu, içinde aynı öğe açılsa da; kapanmıyorsa -1. */
function ogeninSonu(sayfa: string, i: number, oge: string): number {
  const etiketler = new RegExp(`<(/?)${oge}(?=[\\s/>])[^>]*(?:>|$)`, "gi");
  etiketler.lastIndex = i;
  let derinlik = 0;
  for (let e = etiketler.exec(sayfa); e !== null; e = etiketler.exec(sayfa)) {
    derinlik += e[1] === "" ? 1 : -1;
    if (derinlik === 0) return etiketler.lastIndex;
  }
  return -1;
}
/** `i`de başlayan gövdenin sonu, `son` dâhil; bulunamıyorsa -1. */
function govdeSonu(sayfa: string, i: number, { bas, son }: BelgeIsaretleri): number {
  const oge = /^<\/([a-z][a-z0-9-]*)>$/i.exec(son)?.[1];
  if (oge !== undefined) return ogeninSonu(sayfa, i, oge);
  const j = sayfa.indexOf(son, i + bas.length);
  return j < 0 ? -1 : j + son.length;
}
/** Belgenin içinde bulunmayan, sayfanın kendisine ait öğeler. */
const SAYFA_OGESI = /<(?:script|nav|footer|aside)[\s/>]/i;

/** Sayfadaki belgenin (`ayar.belge`) metni: menü ve alt bilgi iki işaretin dışındadır. Sınırı kesin olmayan gövde verilmez; menüdeki ve altlıktaki kişi adları belgeye karışırdı. */
async function sayfaMetni(istemci: KaynakIstemcisi, adres: string, isaretler: BelgeIsaretleri, ek: KurumEki, uyarilar: string[]): Promise<{ bayt: Uint8Array; metin: string; mime: string }> {
  const yanit = await istemci.metinAl("GET", adres, { islem: "getir", basliklar: KABUL, ...yonlendirme(ek) });
  // Yorumda ya da betikte yazan işaret ve etiket sayfanın değildir; betiğin yeri kalır.
  const sayfa = yanit.metin.replace(ETIKETSIZ, (_, oge: string | undefined) => (oge === undefined ? "" : `<${oge}></${oge}>`));
  const i = sayfa.indexOf(isaretler.bas);
  if (i >= 0 && sayfa.includes(isaretler.bas, i + 1)) throw new AdaptorHatasi("ayristirma_kaymasi", "belge_govdesi_belirsiz");
  const j = i < 0 ? -1 : govdeSonu(sayfa, i, isaretler);
  const govde = j < 0 ? "" : sayfa.slice(i, j);
  if (SAYFA_OGESI.test(govde)) throw new AdaptorHatasi("ayristirma_kaymasi", "belge_govdesi_tasti"); // eksik kapanış: öğe sayfanın kalanını da sarıyor
  if (govde !== "") for (const u of ek.govdeDenetimi?.(govde, sayfa.slice(j)) ?? []) ekle(uyarilar, u);
  const metin = htmlMetne(govde).trim();
  if (metin === "") throw govdeEksikMi({ uyarilar }) ? new AdaptorHatasi("pdf_donusturulemedi", METIN_RESIMDE) : new AdaptorHatasi("ayristirma_kaymasi", "belge_govdesi_yok");
  return { bayt: yanit.bayt, metin, mime: "text/html" };
}

async function getir(kurum: string, ayar: ListeBelgeAyari, ek: KurumEki, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const baglanti = typeof govde["adres"] === "string" ? baglantiOkuyucu(ayar)(govde["adres"]) : null;
  if (baglanti === null || !baglanti.uyar) throw new AdaptorHatasi("ayristirma", "gecersiz_adres");
  // Resmî veri: başka ögenin adresi bu kimlikle açılmaz. Numarası satırda yazan kaynağın kimliği adresinden bilinemez.
  if (ek.veri !== undefined && ayar.alanlar.sayi === null && belgeKimligi(kurum, ayar, { sayi: null, adres: baglanti.adres })?.kimlik !== govde["kimlik"]) throw new AdaptorHatasi("ayristirma", "gecersiz_adres");
  if (ayar.metin === "yok") throw new AdaptorHatasi("ayristirma", "metin_verilmiyor");
  if (ek.isle === undefined) throw new AdaptorHatasi("ayristirma", "bolum_suzgeci_yok");

  const uyarilar: string[] = [];
  const dosyaMetni = async (): Promise<{ bayt: Uint8Array; metin: string; mime: string }> => {
    const { bayt } = await istemci.istek("GET", baglanti.adres, { islem: "getir", ...yonlendirme(ek) });
    const okunan = await belgeMetni(bayt, uyarilar, ek.resimHerSayfada).catch((e: unknown) => {
      // Taranmış belge: metin katmanı yok, sayfası resim. Bozuk ya da şifreli belgede uyarı yoktur.
      throw e instanceof AdaptorHatasi && e.sebep === "pdf_donusturulemedi" && govdeEksikMi({ uyarilar }) ? new AdaptorHatasi("pdf_donusturulemedi", METIN_RESIMDE) : e;
    });
    return { bayt, ...okunan };
  };
  const { bayt, metin, mime } = await (ayar.belge === null || BELGE_UZANTISI.test(new URL(baglanti.adres).pathname) ? dosyaMetni() : sayfaMetni(istemci, baglanti.adres, ayar.belge, ek, uyarilar));
  const sayi = typeof govde["sayi"] === "string" ? govde["sayi"] : null;
  const eksik = govdeEksikMi({ uyarilar });
  let verilen: string;
  try {
    const islenen = ek.isle(metin, { sayi, ayar, eksik, mime });
    verilen = typeof islenen === "string" ? islenen : islenen.metin;
    if (typeof islenen !== "string") for (const u of islenen.uyarilar) ekle(uyarilar, u);
  } catch (e) {
    // Beklenen satırlar resimde kalmış olabilir: biçim değişti denmez, belge okunamamıştır. Okunan başka numara yalnız anılan bir belgenin de olabilir, açılan belgenin kendisinin de: hangisi olduğu bilinmez, ikisi de söylenir.
    if (eksik && e instanceof AdaptorHatasi && !DAMGA_HATALARI.has(e.ayrinti)) throw new AdaptorHatasi("pdf_donusturulemedi", NUMARA_HATALARI.has(e.ayrinti) ? NUMARA_RESIMDE : METIN_RESIMDE);
    throw e;
  }
  const belge = await belgeKur(bayt, mime, verilen);
  return { ...belge, ham_b64: null, uyarilar: [...belge.uyarilar, ...uyarilar] };
}

/** Kanaryada dolu beklenen künye alanları, ayardan: kurumun yazmadığı alan beklenmez (tarihi olmayan liste kanaryayı kızartmasın), numarası yalnız bazı satırlarda olan kurumda `sayi` da. */
function kanaryaAlanlari(ayar: ListeBelgeAyari): readonly string[] {
  const { tip, alanlar } = ayar;
  if (tip === "karar") return ["mahkeme", "daire", ...(alanlar.esas === null ? [] : ["esas_no"]), "karar_no", ...(alanlar.tarih === null ? [] : ["karar_tarihi"]), "tr_uri"];
  const tarih = alanlar.tarih === null ? [] : ["tarih"];
  if (tip === "resmi_veri") return [...tarih, "baslik"];
  return [...(alanlar.sayi === null || adrestenKimlikli(ayar) ? [] : ["sayi"]), ...tarih, "baslik", "tr_uri"];
}

export function listeBelgeAdaptoru(kurum: string, ayar: ListeBelgeAyari, ek: KurumEki = {}): Adaptor {
  return {
    kimlik: kurum,
    islemler: {
      ara: (istemci, govde) => ara(kurum, ayar, ek, istemci, govde),
      getir: (istemci, govde) => getir(kurum, ayar, ek, istemci, govde),
    },
    tarihAlanlari: { ara: TARIH_ALANLARI },
    kanaryaAlanlari: () => ek.kanaryaAlanlari ?? kanaryaAlanlari(ayar),
  };
}

/** Listesi olan resmî veri kaynağının uyarlayıcısı: ayarı ve `veri` bloğu manifesttedir, belgesinin metni bölünmeden verilir (`duzMetin`). */
export function veriListesiAdaptoru(kaynak: string, manifestler: { kaynaklar: Record<string, unknown> }, ek: KurumEki = {}): Adaptor {
  const [ayar, veri] = [listeAyari(kaynak, manifestler), veriAyari(kaynak, manifestler)];
  if (ayar === null || veri === null) throw new Error(`${kaynak}: manifestte genel_adaptor ve veri bloğu olmalı`);
  return listeBelgeAdaptoru(kaynak, ayar, { isle: duzMetin, ...ek, veri });
}
