// Resmî Gazete başlığından okunan her şey (tasarım 2026-12-27 proje aboneliği §6.1). Saf kod: ağ, depo, saat yok.
//
// İki kullanan vardır: gece takibi (`arsiv/takip.ts`, buradakileri aynı adla yeniden dışa açar) ve bildirim Worker'ı. Worker bu dosyayı kendi paketine alır: `federasyon`, `env`, D1 ve arşiv modülleri buraya
// GİREMEZ (sınaması `test/gazete/baslik.test.ts`te).

import type { MevzuatHedefTuru } from "../mevzuat-turleri";
import { trKucuk } from "../turkce";
import type { GazeteKalemi } from "./tipler";

// --- kalemin türü ------------------------------------------------------------------------------------------------------

export type KalemTuru = "kanun" | "khk" | "cbk" | "cb_karari" | "yonetmelik" | "teblig" | "kurul_karari" | "aym" | "universite" | "atama" | "ilan" | "yargi" | "diger";

const OKUNMAYAN: ReadonlySet<KalemTuru> = new Set(["universite", "atama", "ilan", "yargi", "diger"]);
/** Kalemin metni okunur ve bildirilir mi. Okunmayan tür SESSİZCE düşer: `kalemTuru` bu türleri yalnız başlığı tanıdığında verir. */
export const metniOkunur = (tur: KalemTuru): boolean => !OKUNMAYAN.has(tur);

export const olayKimligi = (k: Pick<GazeteKalemi, "gun" | "mukerrer" | "sira">): string => `rg:${k.gun}/${k.mukerrer ?? 0}/${k.sira}`;

// Kalıplar `yalinlastir`ın çıktısında aranır: küçük harf, şapkasız, ayraç içi atılmış, sözcükler tek boşlukla ayrık (`E: 2026/1` → `e 2026 1`, `ÖRNEK’in` → `örnek in`).
const yalinlastir = (baslik: string): string => sozcukler(parantezsiz(sapkasiz(trKucuk(baslik)))).join(" ");

/** Belgenin türünü söyleyen son sözcük. */
const TUR_SOZCUGU = /(?:^| )(?:kanunu?|yönetmeli[kğ]i?|(?:iç)?tüzü[kğ]ü?|tebliği?|kararname(?:si)?|genelge(?:si)?|karar(?:ı|lar|ları)?|(?:esas|şart)lar[ıi]?)$/u;
/** Ayraçsız yazılmış sondaki numara: `… Tebliğ No: 2026/33`, `… Karar Karar Sayısı: 12129`. */
const SONDAKI_NO = /(?: (?:sıra|seri|karar|kanun|kararname|tebliğ))? (?:no|nolu|numarası|sayı|sayısı)(?: \d+){1,4}$/u;
const SONDAKI_YALIN_NO = / (?:no|nolu|numarası|sayı|sayısı)(?: \d+){1,4}$/u;
function numarasiz(ana: string): string {
  const kisa = ana.replace(SONDAKI_NO, "");
  return TUR_SOZCUGU.test(kisa) ? kisa : ana.replace(SONDAKI_YALIN_NO, ""); // `Kanun No: 7601`: tür sözü numaranın etiketindedir
}

/** Kişi adı, özgün yazımıyla: soyadı büyük harflidir ve ek almıştır (`Deneme ÖRNEK’in`). Yalnız kişiye yapılan işlemin (seçilme, atanma, vekâlet, `KISI_ISLEMI`) yanında anlam taşır. */
const KISI = /(\p{Lu}\p{Ll}+ (?:\p{Lu}\. ?|\p{Lu}\p{Ll}+ )?)(\p{Lu}[\p{Lu}-]+)['’‘`´][ny]?[ıiuüae]n?(?!\p{L})/gu;
/** Kısaltma soyadı gibi yazılır: `375 Sayılı KHK’nin` (ünlüsüz), `Toplu Konut İdaresi TOKİ’ye` (önünde kurum sözü). */
const KURUM_SONU = /(?:sayılı|kurumu|kurulu|kurulunun|bankası|başkanlığı|bakanlığı|müdürlüğü|idaresi|şirketi|birliği|vakfı|derneği|üniversitesi) $/u;
const KURUM_KISALTMASI =
  /^(?:AFAD|ASELSAN|BOTAŞ|EİAŞ|ETİ|EÜAŞ|HAVELSAN|İŞKUR|KOSGEB|MKE|OYAK|ÖİB|ÖSYM|ROKETSAN|RTÜK|TCDD|TEDAŞ|TEİAŞ|TETAŞ|TİKA|TKİ|TMO|TOKİ|TPAO|TÜBA|TÜBİTAK|TÜİK|TÜRASAŞ|TÜRKAK|TÜRKSAT|TUSAŞ|ÜAK|YÖK)$/u;
function kisiVarMi(baslik: string): boolean {
  for (const m of baslik.normalize("NFC").matchAll(KISI)) if (/[AEIİOÖUÜÂÎÛ]/u.test(m[2]!) && !KURUM_KISALTMASI.test(m[2]!) && !KURUM_SONU.test(trKucuk(m[1]!))) return true;
  return false;
}
/** `@__PURE__`: kapı bu bölümü kullanmaz, paketleyici atabilsin. */
const KARAR_SONU = "(?: (?:hakkında|hakkındaki|dair|ilişkin))?(?: cumhurbaşkanı)? karar(?:ı|lar|ları)?$";
/** Mahkemenin ve kurulun kendi kararı `… Hakkında Karar` diye bitmez; öyle biten, onu konu alan bir düzenlemedir. */
const KONULU_KARAR = /(?:^| )(?:hakkında|dair|ilişkin) karar(?:ı|lar|ları)?$/u;

const ATAMA = /* @__PURE__ */ new RegExp(`(?:^| )(?:atama karar(?:ı|lar|ları|name|namesi|nameleri)$|(?:yapılan|ait) (?:görevden alma(?:lar)?a? ve )?atama(?:lar)?a?(?: ve görevden alma(?:lar)?a?)?${KARAR_SONU})`, "u");
const ATANMA = /* @__PURE__ */ new RegExp(`(?:^| )(?:atan|görevden alın)ma(?:sı|sına|ları|larına)${KARAR_SONU}`, "u");
const SECILME = /* @__PURE__ */ new RegExp(`(?:^| )seçilme(?:si|sine|leri|lerine)${KARAR_SONU}`, "u");
const SECIM = /* @__PURE__ */ new RegExp(`(?:^| )üyeli(?:ğe|ğine|klere|klerine) (?:yapılan )?seçim(?:e|ine| yapılmasına)?${KARAR_SONU}`, "u");
/** Kişinin seçildiği görev, yönelme ekiyle: `Anayasa Mahkemesi Başkanlığına … Seçilmesine`. */
const SECILEN_GOREV = /(?:üyeli|başkanlı|başkanvekilli|denetçili|başsavcılı|başsavcıvekilli|sözcülü|katipli)(?:ğ(?:[ıi]n)?[ae]|kler(?:in)?e|klar(?:ın)?a)(?: |$)/u;
const VEKALET = /(?:^| )vekalet et(?:me|mesi|mesine|meleri|melerine)(?: (?:hakkında|dair|ilişkin))? (tezkere(?:si|ler|leri)?|işlem(?:i|leri)|karar(?:ı|lar|ları)?)$/u;

/**
 * Yalnız belirli kişiye ilişkin işlem: af, nişan ve madalya, vatandaşlık, görev ya da unvan. Başlıkta kişinin ADI da aranır (`kisiVarMi`): adsız başlık (`Yatırımcıların Türk Vatandaşlığına Alınması …`) kural koyuyor
 * olabilir, okunur. İşlem sözü `… Hakkında Karar`ın hemen önündedir; `… Verilmesine İlişkin Esaslar …` tutmaz.
 */
const KISI_ISLEMI = /* @__PURE__ */ new RegExp(
  `(?:^| )(?:(?<!para )ceza(?:sının|larının) (?:\\p{L}+ ){0,5}?(?:kaldırılma|hafifletilme|affedilme)|(?:nişan|madalya)\\p{L}* (?:verilme|tevcih edilme|geri alınma)|vatandaşlı(?:ğ[ae]|ğına|ktan|ğından) (?:alınma|kabul edilme|çıkarılma)|(?:[uü]nvan|görev)[ıi]?(?:n[ıi]n)? (?:verilme|geri alınma)|görevlendirilme)(?:s[ıi]|s[ıi]n[ae]|l[ae]r[ıi]|l[ae]r[ıi]n[ae])${KARAR_SONU}`,
  "u",
);

/** Fihristteki günün bütün PDF'i; kaynakta başlığı yoktur, adını adaptör yazar. `… sayfa 3` adı okunamamış bir kalemdir ve buraya girmez. */
const GUNUN_PDFI = /^resmi gazete \d{4} \d{2} \d{2}(?: mükerrer \d+)? pdf$/u;
const BELGE_LISTESI = /(?:işleme izin|satış ve teslim|yatırım teşvik|harç istisnası) belge(?:si|leri|sinin|lerinin) liste(?:si|leri)$/u;
const ISKOLU = /^işkolu tespit karar(?:ı|ları)$/u;
/** Gazetenin ilan bölümünün başlıkları ve tek alım ilanı. `Elektronik Ortamda Yapılacak Satış İlanları` bir düzenlemenin adı olabilir, okunur. */
const ILAN = /(?:^(?:[abcç] )?(?:(?:yargı|çeşitli|(?:artırma )?(?:eksiltme )?(?:ve )?ihale) )?ilanlar[ıi]?|(?:^| )alım ilanı|(?:^| )devlet iç borçlanma senetlerinin günlük değerleri)$/u;

/** Üniversitenin adında bulunmayan sözler: başlık birden çok üniversiteyi, bir bakanlığı ya da başka bir belgeyi anlatıyordur. */
const AD_DISI =
  /(?:^| )(?:ile|her|bir|kamu|sayılı|hakkında|ilişkin|dair|yükseköğretim|üniversite|(?:bakanlı|başkanlı|müdürlü)[kğ]\p{L}*|kurul(?:u|lar)\p{L}*|kurumlar\p{L}*|kanun\p{L}*|\p{L}+n[ıiuü]n|\p{L}+l[ae]r[ıi]n)(?= |$)/u;
/** Yönetmelik belli bir üniversitenin kendisinin mi: başlık onun adıyla başlar. `Üniversite Hastaneleri …`, `Yükseköğretim Kurumları …` ve iki kurumun ortak yönetmeliği bütün ülkeyi ya da başkasını da bağlar. */
function universiteninMi(ana: string): boolean {
  const m = /^((?:\p{L}+ |\d+ ){1,8}?)üniversitesi(?! (?:ile|ve) )(?= )/u.exec(ana);
  return m !== null && !AD_DISI.test(m[1]!.trimEnd());
}

/** Genel Kurulun ve Başkanlığın esas ya da başvuru numarası taşımayan kararı iç düzenlemedir: iptal kararı sayılsaydı, iptali bulunamayınca sessizce düşerdi. */
const AYM_KARARI = /^anayasa mahkemesi(?:nin|ne ait)? (?:(?!genel |başkan|bölümler)|(?=(?:\S+ ){1,12}?(?:e \d{4} \d|başvuru numaralı)))|(?:^| )anayasa mahkemesi karar(?:ı|ları)$/u;
/** Yüksek mahkemenin yalnız yargılama yapan daire ve kurulları: Başkanlık Kurulunun, Genel Kurulun iş bölümü kararı düzenlemedir ve okunur. */
const MAHKEME_KARARI =
  /^(?:(?:yargıtay|danıştay|sayıştay)(?:a ait)? karar|(?:yargıtay|danıştay|sayıştay) (?:\S+ ){0,8}?(?:dairesi|(?:hukuk|ceza) genel kurulu|(?:dava|vergi|ceza) daireleri kurulu|daireler kurulu|temyiz kurulu|içtiha[dt]\p{L}* birleştirme)|uyuşmazlık mahkemesi|(?:\S+ ){0,4}?(?:bölge (?:adliye|idare)|asliye (?:ceza|hukuk|ticaret)|ağır ceza|sulh (?:ceza|hukuk)|idare|vergi|iş|aile|tüketici) mahkemesi)/u;

/** Kurul adı veren sözcük, ekli ya da eksiz. `Kurulması`, `Kuruluş`, `Kurumsal` tutmaz. */
const KURUL_SOZCUGU =
  /(?:^| )(?:(?:kurul|kurum)(?:un?|u?nun|un?a|un?ca|un?dan)?|komisyon(?:un?|u?nun|un?a|un?ca|un?dan)?|(?:heyet|konsey|meclis)(?:in?|i?nin|in?e|in?ce|in?den)?|(?:banka|mahkeme)(?:s[ıi]n?|s[ıi]n[ıi]n|s[ıi]n[ae]|s[ıi]nc[ae])?)(?= |$)/u;
const KURULDAN = /(?:^| )(?:kurul|kurum|komisyon|heyet|konsey|meclis|banka)\p{L}*(?:nc[ae]|n[ae] ait karar(?:lar)?)(?= |$)/u;

/** `Karar` diyen başlık kurulun mu, Cumhurbaşkanının mı (Bakanlar Kurulunun eski kararları da onunkilerdendir). İkisinin de metni okunur. */
function kararSahibi(ham: string, ana: string): "kurul_karari" | "cb_karari" {
  const a = ana.replaceAll("bakanlar kurulu", "cumhurbaşkanı");
  if (/cumhurbaşkan(?:ı|lığı) karar(?:ı|ları)$/u.test(a)) return "cb_karari";
  const kurullu = KURUL_SOZCUGU.test(a);
  if (/ karar(?:ı|ları)$/u.test(a)) return kurullu || !a.includes("cumhurbaşkan") ? "kurul_karari" : "cb_karari";
  if (/karar(?: sayısı ?:?| ?:) ?\d/u.test(ham)) return "cb_karari"; // `(Karar Sayısı: 12087)`, `(Karar: 2026/433)`
  return kurullu && (KURULDAN.test(a) || !KONULU_KARAR.test(a)) ? "kurul_karari" : "cb_karari"; // `… Kurulunun Kadroları Hakkında Karar` kurulu konu alır
}

/** `… Karar`, `… Kararı`, `… Kararları` diye biten başlık. */
function kararTuru(baslik: string, ham: string, ana: string): KalemTuru {
  const kisili = (): boolean => kisiVarMi(baslik);
  if (ISKOLU.test(ana) || SECIM.test(ana)) return "diger";
  if (SECILME.test(ana) && (SECILEN_GOREV.test(ana) || kisili())) return "diger";
  if ((VEKALET.test(ana) || KISI_ISLEMI.test(ana)) && kisili()) return "diger";
  if (ATAMA.test(ana) || (ATANMA.test(ana) && kisili())) return "atama";
  if (!KONULU_KARAR.test(ana)) {
    if (AYM_KARARI.test(ana)) return "aym";
    if (MAHKEME_KARARI.test(ana) && !/iş ?bölümü/u.test(ana)) return "yargi";
  }
  return kararSahibi(ham, ana);
}

/** Kanunun numarası başlığın başında yazılıdır: `7599 … Dair Kanun`. Fihrist başlığı 500 karakterde kesilir; adı uzun kanunun son sözcüğü kesilen yerde kalır. */
const KESIK_KANUN = /^(?!(?:19|20)\d\d )\d{4} (?!sayılı |yılı |mali |adet )\p{L}{3}/u;
const KESIK_BOY = 450;

/**
 * Kalemin türü, başlığın SON sözcüğünden (parantez içi ve sondaki numara sayılmaz). SESSİZ DÜŞME YOK: metni okunmayan türler yalnız tanınan başlığa verilir. Tanınmayan başlık `Karar` diyorsa karar, demiyorsa tebliğ
 * sayılır ve okunur; fazladan okunan metnin bedeli bir istek, düşenin bedeli kaçan değişikliktir.
 */
export function kalemTuru(baslik: string): KalemTuru {
  const ham = sapkasiz(trKucuk(baslik)).replace(/\s+/gu, " ").trim();
  const ana = numarasiz(yalinlastir(baslik));
  const son = ana.slice(ana.lastIndexOf(" ") + 1);

  if (/(?:^| )cumhurbaşkan(?:lığı|ı) kararname(?:si)?$/u.test(ana)) return "cbk"; // `Cumhurbaşkanı Kararnamesi` yazımı da; `mevzuatGrubu` onu tanımaz
  const grup = mevzuatGrubu(ana);
  if (grup === "yonetmelik") return universiteninMi(ana) ? "universite" : "yonetmelik";
  if (grup === "kanun" || grup === "khk" || grup === "cbk" || grup === "teblig") return grup;
  if (/^(?:iç)?tüzü[kğ]ü?$/u.test(son)) return "yonetmelik";
  if (/^genelge(?:si|ler|leri)?$/u.test(son)) return /cumhurbaşkan|başbakan/u.test(ana) || /^(?:\d+ )*(?:sayılı )?genelge$/u.test(ana) ? "cb_karari" : "teblig";
  if (/^(?:esas|şart)lar[ıi]?$/u.test(son)) return "teblig"; // `Usul ve Esaslar (Karar Sayısı: 12092)`
  if (/^karar(?:ı|lar|ları)?$/u.test(son)) return kararTuru(baslik, ham, ana);
  if (/^kararname(?:si|ler|leri)?$/u.test(son)) return ATAMA.test(ana) ? "atama" : ana.includes("cumhurbaşkan") ? "cbk" : "cb_karari";
  if (VEKALET.test(ana) || GUNUN_PDFI.test(ana) || BELGE_LISTESI.test(ana)) return "diger";
  if (ILAN.test(ana)) return "ilan";
  if (ham.length > KESIK_BOY && KESIK_KANUN.test(ana)) return "kanun";
  return /(?:^| )karar(?:lar)?(?:ı(?:n(?:ın|a|da|dan)?)?|ın|a|da|dan)?(?= |$)/u.test(ana) || /\(karar(?: sayısı)? ?:/u.test(ham) ? kararSahibi(ham, ana) : "teblig";
}

/** Kararı veren kurul, başlıktaki yazımıyla ve eksiz: `Kişisel Verileri Koruma Kurulunun … Kararı` → `Kişisel Verileri Koruma Kurulu`. Genel Kurul ve daire, bağlı olduğu kurulun adıyla döner. Kurul kararı değilse ya da ad okunamıyorsa null. */
export function kurulAdi(baslik: string): string | null {
  if (kalemTuru(baslik) !== "kurul_karari") return null;
  const s = baslik.normalize("NFC").replace(/i\u0307/gu, "i").replace(/^[\s–—-]+/u, "").replace(/\s+/gu, " ").slice(0, KURUL_ADI_PENCERESI);
  const k = trKucuk(s);
  if (k.length !== s.length) return null; // dilimleme güvenilmez
  for (const m of k.matchAll(KURUL_ADI)) {
    const once = k.slice(0, m.index);
    const bas = Math.max(...[...once.matchAll(AD_ONCESI)].map((o) => o.index + o[0].length), 0);
    const ad = s.slice(bas, m.index + m[1]!.length).trim();
    if (!ad.includes(" ")) continue; // `Kurul Kararı`: hangi kurul olduğu belli değil
    const ust = GENEL_KURUL.exec(ad);
    return ust === null ? ad : ust[1]!;
  }
  return null;
}
const KURUL_ADI_PENCERESI = 600;
/** Kurulun adı burada biter: ardından iyelik eki, `-ca`, `-a ait`, `kararı` ya da kurulun dairesi gelir. */
const KURUL_ADI = /((?<!\p{L})(?:kurulu|kurumu|komisyonu|heyeti|konseyi|meclisi|bankası))(?:n[ıiuü]n(?!\p{L})|nc[ae](?!\p{L})|n[ae] ait(?!\p{L})|(?= karar(?:ı|ları)?(?!\p{L}))|(?= (?:\p{L}+ )?dairesi))/gu;
/** Adın önünde kalan: `5/1/2027 Tarihli ve 12 Sayılı …`, `… İlişkin …`. */
const AD_ONCESI = /(?<!\p{L})(?:sayılı|numaralı|tarihli|ilişkin|dair|hakkında|kapsamında|uyarınca|gereğince|göre) /gu;
const GENEL_KURUL = /^(.+(?:Kurulu|KURULU)) (?:Genel Kurulu|GENEL KURULU)$/u;

// --- mevzuat grubu ve değiştirilen belge ----------------------------------------------------------------------------------

function sozcukler(metin: string): string[] {
  return trKucuk(metin).split(/[^\p{L}\p{N}]+/u).filter((s) => s !== "");
}

/** Parantez içleri (kapanmayan parantez sonuna kadar) atılmış başlık. */
export const parantezsiz = (baslik: string): string => baslik.replace(/\([^)]*\)?/g, " ");

/**
 * Bir RG kalem başlığının mevzuat grubu; mevzuat değilse `null`. SON sözcük belirler (parantez içleri atılır): `…Kanun(u)`, `…Yönetmelik(ği)`, `…Tebliğ(i)`, `…Kararname(si)` (KHK: `kanun hükmünde`,
 * CBK: `cumhurbaşkanlığı` geçiyorsa; ikisi de geçiyorsa sondaki). "…Kanun Hükmünde Kararnamenin … Hakkında Kanun" kanun, "… Kanun Hükmünde Kararnamelerin … Cumhurbaşkanlığı Kararnamesi" CBK'dır. Cumhurbaşkanı kararı,
 * genelge, ilan vb. `null`.
 */
export function mevzuatGrubu(baslik: string): MevzuatHedefTuru | null {
  const temiz = parantezsiz(baslik);
  const kelimeler = sozcukler(temiz);
  const son = kelimeler.at(-1);
  if (son === undefined) return null;
  if (son.startsWith("kanun")) return "kanun";
  if (/^yönetmeli[kğ]/.test(son)) return "yonetmelik";
  if (son.startsWith("tebliğ")) return "teblig";
  if (son.startsWith("kararname")) {
    const hepsi = kelimeler.join(" ");
    if (kelimeler.at(-2) === "cumhurbaşkanlığı") return "cbk";
    if (hepsi.includes("kanun hükmünde")) return "khk";
    if (hepsi.includes("cumhurbaşkanlığı")) return "cbk";
  }
  return null;
}

/** Resmî Gazete ile kaynak aynı adı şapkalı ya da şapkasız yazabilir (`İskân Kanunu`, `İSKAN KANUNU`). `hükûmet`in yaygın şapkasız yazımı `hükümet`tir: üç yazımı da ona iner. */
export const sapkasiz = (kucuk: string): string => kucuk.replace(/hük[ûu]met/g, "hükümet").replace(/â/g, "a").replace(/î/g, "i").replace(/û/g, "u");

/**
 * Başlık karşılaştırma anahtarı: Türkçe küçük harf, şapkasız, baştaki "N sayılı" atılmış, noktalama tek boşluk. Parantez içleri atılır AMA içinde RAKAM olan (belgeyi tanımlayan: "(Sıra No: 2)", "(Seri No: 3)",
 * "(Kararname Numarası: 85)", "(No: 7)") parantezler anahtarda KALIR: aynı adlı serinin farklı üyeleri eşit sayılmaz (S-3). Yalnız "(Kanun No: N)" atılır: o, belgenin kendi numarasıdır ve künyenin adında
 * bulunmaz; numara olarak ayrıca (`hedef.no`) karşılaştırılır.
 */
export function baslikAnahtari(baslik: string): string {
  const ad = sapkasiz(trKucuk(baslik));
  const kimlikli = [...ad.matchAll(/\(([^)]*)\)?/gu)]
    .map((m) => m[1] ?? "")
    .filter((p) => /\d/u.test(p) && !/kanun\s+(?:no|numarası)/u.test(p))
    .map((p) => sozcukler(p).join(" "));
  const ana = sozcukler(parantezsiz(ad).replace(/^\s*\d+\s+sayılı\s+/, "")).join(" ");
  return kimlikli.length === 0 ? ana : `${ana} (${kimlikli.join(") (")})`;
}

/** Uluslararası anlaşmayı uygun bulan kanun («… Onaylanmasının / Katılmamızın Uygun Bulunduğuna Dair Kanun»): başka kanunu değiştirmez, adındaki «değişiklik» anlaşmanındır. */
export const uygunBulmaMi = (baslik: string): boolean => /(?<!\p{L})uygun\s+bulun(?:duğuna|duğu|masına|ması)\s+(?:dair|ilişkin|hakkında)\s+kanun\s*$/u.test(trKucuk(parantezsiz(baslik)));

/** Başlık bir DEĞİŞİKLİK belgesi mi: «… Değişiklik Yapılmasına Dair / İlişkin …», «… Değişiklikler Yapılması Hakkında …», «… Değişiklik Yapılması ile … Dair …». */
export function degisiklikMi(baslik: string): boolean {
  return /değişiklik(?:ler)? yapılması/u.test(trKucuk(parantezsiz(baslik))) && !uygunBulmaMi(baslik);
}

/** Ek almış ad («X Yönetmeliğinde») ekli, almamış ad («… Hakkında Yönetmelikte») yalın biçimine döner. */
const TEMEL_EKLERI: Readonly<Record<string, string>> = {
  kanununda: "Kanunu",
  kanunda: "Kanun",
  yönetmeliğinde: "Yönetmeliği",
  yönetmelikte: "Yönetmelik",
  tebliğinde: "Tebliği",
  tebliğde: "Tebliğ",
};

/** Resmî Gazete başlığının başındaki yalın numara, kanunun KENDİ numarasıdır («7599 … Dair Kanun»): «N sayılı …» başka bir kanunu anar, 19xx ve 20xx yıldır («2026 Yılı … Bütçe Kanunu»). Küçük harfli metinde aranır. */
export const YALIN_NO = /^\s*(?!(?:19|20)\d\d\s)(\d{3,5})\s+(?!sayılı(?![\p{L}\p{N}]))/u;

/** Değiştirilen tek belge: adı ve (başlık söylüyorsa, yalnız KANUN için) numarası. */
export type Temel = { ad: string; no: string | null };

export function temelCoz(baslik: string): Temel | null {
  const s = parantezsiz(baslik).normalize("NFC").replace(/\s+/g, " ").trim();
  const k = trKucuk(s);
  if (k.length !== s.length) return null; // büyük/küçük harf eşlemesi uzunluğu değiştirdi: dilimleme güvenilmez
  const m = /^(.+?)\s+(kanununda|kanunda|yönetmeliğinde|yönetmelikte|tebliğinde|tebliğde)\s+değişiklik(?:ler)? yapılması(?:na dair|na ilişkin| hakkında)\s+(?:kanun|yönetmelik|tebliğ)$/u.exec(k);
  if (m === null) return null;
  const kanunEki = m[2] === "kanununda" || m[2] === "kanunda";
  const kendi = (kanunEki ? YALIN_NO.exec(k)?.[0].length : undefined) ?? 0; // kalemin kendi numarası ne ada ne `no`ya girer
  const bas = /^\s*(\d+)\s+sayılı(?:\s+|$)/u.exec(k.slice(kendi, m[1]!.length));
  const onek = s.slice(kendi + (bas?.[0].length ?? 0), m[1]!.length).trim();
  if (onek === "" || sozcukler(onek).length === 0) return null;
  const ok = trKucuk(onek);
  if (/\d+\s+sayılı/u.test(ok)) return null; // birden çok belge: tek ad çıkarılamaz
  // " ile " / "Bazı …" koruması YALNIZ kanun eklerinde (m-N1): "Personel Alımı ile Atama Yönetmeliği" tek belgedir; ad eşitliği zaten tam eşitlik ister
  if (kanunEki && (ok.includes(" ile ") || ok.startsWith("bazı ") || /kanunu?(?:,| ve) /u.test(ok))) return null; // «A Kanunu ve B Kanununda»: iki kanun
  const ek = TEMEL_EKLERI[m[2]!];
  if (ek === undefined) return null;
  // "5237 sayılı X Kanununda …": baştaki numara DEĞİŞTİRİLEN kanunundur. Yönetmelikte baştaki numara dayanak kanunundur (belgenin numarası değil): kullanılmaz.
  const no = kanunEki && bas !== null && /^\d{3,5}$/u.test(bas[1]!) ? bas[1]! : null;
  return { ad: `${onek} ${ek}`, no };
}

/** Yürürlükten kaldırılan tek yönetmelik ya da tebliğ. Kanun BURAYA GİRMEZ: `mevzuat_takip`, adı buradan çıkan kanunu metni okunmuş sayar (`geceTakibi`). Gece takibinin hedefleri de değişmez, onlar `temelCoz`dandır. */
const KALDIRMA = /^(.+?) (yönetmeliğinin|yönetmeliğin|tebliğinin|tebliğin) yürürlükten kaldırılması(?:na dair|na ilişkin| hakkında) (?:yönetmelik|tebliğ)$/u;
const KALDIRILAN_EKLERI: Readonly<Record<string, string>> = { yönetmeliğinin: "Yönetmeliği", yönetmeliğin: "Yönetmelik", tebliğinin: "Tebliği", tebliğin: "Tebliğ" };
function kaldirilan(baslik: string): string | null {
  const s = parantezsiz(baslik).normalize("NFC").replace(/\s+/g, " ").trim();
  const k = trKucuk(s);
  const m = k.length === s.length ? KALDIRMA.exec(k) : null;
  if (m === null) return null;
  const bas = /^\d+ sayılı /u.exec(m[1]!)?.[0].length ?? 0; // dayanak kanunun numarası, `temelCoz`daki gibi atılır
  const onek = m[1]!.slice(bas);
  if (/\d+ sayılı|(?:yönetmeli[kğ]|tebliğ)i?(?:,| ile| ve) /u.test(onek) || sozcukler(onek).length === 0) return null; // birden çok belge
  return `${s.slice(bas, m[1]!.length)} ${KALDIRILAN_EKLERI[m[2]!]!}`;
}

/**
 * "X Kanununda/Yönetmeliğinde/Tebliğinde Değişiklik Yapılmasına Dair …" → DEĞİŞTİRİLEN belgenin adı ("X Kanunu/Yönetmeliği/Tebliği", baştaki "N sayılı" ve kanunda yalın "N" atılmış; "… Hakkında Yönetmelikte" →
 * "… Hakkında Yönetmelik"). Tek belge adı çıkarılamıyorsa ("… ile Bazı Kanunlarda …", çoğul kanun başlığı) `null`.
 */
export function degisiklikTemeli(baslik: string): string | null {
  return temelCoz(baslik)?.ad ?? kaldirilan(baslik);
}

// --- numaralı atıflar ----------------------------------------------------------------------------------------------------

/** Değiştirildiği anlaşılamayan atıflar, hedefleri en çok bu sayıya tamamlar. */
export const ATIF_AZAMI = 3;

/** Bir "N sayılı" atfının türü: numara, `kanun` (tr://kanun/N), `khk` ya da `cbk` (kendi künye kimliğiyle yazılır; `tr://kanun/N` DEĞİL) belgesine aittir. */
export type Atif = { no: string; grup: "kanun" | "khk" | "cbk" };

/** Başka bir "N sayılı" atfı: bir numaranın başlık penceresi en geç buraya kadardır (başka numaranın başlığına taşmaz). */
export const SONRAKI_ATIF = /(?<![\d./-])\d{1,5}\s+sayılı/u;
const AYIRICI = /[\s'’,;:.()[\]\n]+/u;
/** Kanunun adını bitiren noktalama. Virgül bitirmez: «Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri … Kanun». */
const NOKTALAMA = /[;:.()[\]\n]/u;
/** Adın, türünü söyleyen sözcüğe dek en çok sözcüğü (5651'in adında 15. sözcük). */
const AD_SOZCUK_AZAMI = 25;
const HUKMUNDE = /^h[üu]km[üu]nde/u;
/** Adın içindeki kısa ayraç: «Esenlendirme (Rehabilitasyon) Tesislerine … Kanun» (209). Adı bitirmez. */
const AD_AYRACI = /\([\p{L} -]{1,40}\)/gu;
/** «7452 sayılı … Cumhurbaşkanlığı Kararnamesinin Kabul Edilmesine Dair Kanun», «… Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesi Hakkında Kanun»: numara kararnamenin değil, onu kabul eden kanunundur. */
const KABUL_KANUNU = /^[^;:.\n]{0,500}?kararname(?:si)?nin\s+(?:değiştirilerek\s+|aynen\s+)?kabul(?:ü|üne|\s+edilmesi|\s+edilmesine)\s+(?:dair|hakkında|ilişkin)\s+kanun(?!\s+h[üu]km[üu]nde)/u;
/** Başlık penceresinin en çok uzunluğu (kod birimi): "Kanun Hükmünde Kararname" gibi tür belirleyen ifade başlığın sonunda olabilir. */
const ATIF_PENCERESI = 800;

const jetonlar = (metin: string): string[] => metin.split(AYIRICI).filter((k) => k !== "");
/** "Resmî Gazete'nin 6102 sayılı …", "Resmî Gazete 6102 sayılı …", "RG'nin 6102 sayılı …": numaranın hemen önünde Resmî Gazete (ek almış olabilir) varsa numara RG sayısıdır, atıf değildir. */
const RG_SAYISI_ONEKI = /(?:^|[^\p{L}])(?:gazete\p{L}*|rg)(?:['’]\p{L}*)?\s*$/u;

/**
 * "sayılı"dan sonra gelen ifadenin başlık sözcüğü numaranın türünü belirler (R-1, S-1). `null`: kanun/KHK/CBK değil. `?`: anlaşılamıyor, hedef olmaz (yanlış kanun kabul EDİLMEZ) ama değiştiriliyorsa söylenir. `kisa`:
 * numara üç haneden kısadır, yalnız KHK ya da CBK olabilir («1 sayılı cetvel» değildir).
 * Pencere bir sonraki "N sayılı"da biter. KHK: hemen ardından "Kanun Hükmünde(ki) Kararname" ya da başlığın BAŞINDA "KHK"; "Kanun Hükmünde Kararname" kanun sözcüğünden SONRA (aynı pencerede, uzakta)
 * geçiyorsa ya da pencerede KHK/CBK kısaltması varsa tür belirsizdir ("X Kanununda Değişiklik … Kanun Hükmünde Kararname" bir KHK'dir; "Bazı Kanun ve Kanun Hükmünde Kararnamelerde … Kanun" ise kanundur).
 * Resmî Gazete (RG, "Resmî Gazete'nin … nüshası") ve BKK kısaltmaları sayıyı RG sayısı yapar → `null`.
 */
function atifTuru(sonrasi: string, kisa: boolean): Atif["grup"] | "?" | null {
  const kes = sonrasi.search(SONRAKI_ATIF);
  const pencere = (kes >= 0 ? sonrasi.slice(0, kes) : sonrasi).replace(AD_AYRACI, " ");
  if (KABUL_KANUNU.test(pencere)) return "kanun";
  const hepsi = jetonlar(pencere);
  const oncesi = jetonlar(pencere.split(NOKTALAMA, 1)[0] ?? "").length; // ilk noktalamadan önceki sözcük sayısı
  const ifade = hepsi.slice(0, Math.min(oncesi, AD_SOZCUK_AZAMI));
  const khkIfadesi = (j: number): boolean => hepsi[j] === "kanun" && HUKMUNDE.test(hepsi[j + 1] ?? ""); // "Kanun Hükmünde(ki) …": sonrası kesilmiş/başka sözcük olsa da KHK ifadesi sayılır (belirsizlik yönünde)
  for (const [i, k] of ifade.entries()) {
    if (kisa && /^(?:cetvel|liste|çizelge|tarife|tablo)/u.test(k)) return null;
    if (k === "khk") return i === 0 ? "khk" : "?";
    if (k === "cbk" || k === "cbkn") return i === 0 ? "cbk" : "?";
    if (k === "rg" || k === "bkk") return null;
    if (k.startsWith("kanun")) {
      const ileri = hepsi.findIndex((_, j) => j >= i && khkIfadesi(j));
      // "… Kanununun … Cumhurbaşkanlığı Kararnamesi": numara CBK'nındır, kanunun değil (S-2): belirsiz
      if (hepsi.some((w, j) => j > i && w.startsWith("cumhurbaşkanlığı") && (hepsi[j + 1] ?? "").startsWith("kararname"))) return "?";
      if (ileri === i) return "khk";
      if (ileri > i || hepsi.slice(i + 1).some((w) => w === "khk" || w === "cbk" || w === "cbkn")) return "?"; // KHK/CBK de anılıyor: hangisinin numarası olduğu belirsiz
      return "kanun";
    }
    if (k.startsWith("kararname") && ifade[i - 1]?.startsWith("cumhurbaşkanlığı") === true) return "cbk";
    if (!/^(yönetmeli|tebliğ|gazete|karar|tüzük|genelge|sözleşme|ilke|mükerrer|nüsha)/u.test(k)) continue;
    // Başka bir belge türünün (ya da RG sayısının) numarası; ama kanunun adında da geçebilir: «Kamu İhale Sözleşmeleri Kanunu», «… İlkelere Dair Kanun».
    if (!ifade.slice(i + 1).some((w) => w.startsWith("kanun"))) return null;
    if (!k.startsWith("sözleşme")) return "?";
  }
  return "?";
}

/** Kalemin KENDİ numarası ("Kanun No: 7524", "Kanun Numarası 7524"): atıf sayılmaz. */
export function kendiNumaralari(...metinler: string[]): Set<string> {
  const sonuc = new Set<string>();
  for (const metin of metinler) for (const m of trKucuk(metin).matchAll(/kanun\s+(?:no|numarası)\s*[:.]?\s*(\d{1,5})/gu)) sonuc.add(m[1]!);
  return sonuc;
}

/** Bir değişiklik hükmünün en çok uzunluğu (kod birimi): yürürlükten kaldırma listelerinde fiil, kanun numarasından çok sonra gelir. */
const HUKUM_PENCERESI = 4_000;

/** Metindeki "N sayılı" KANUN / KHK / CBK atıfları ve türü anlaşılamayan (`?`) numaralar, geçtikleri sırayla (aynı numara yinelenir). `sonrasi`: atfın ardından gelen metin (küçük harf). */
export function* atifYerleri(metin: string, haric?: ReadonlySet<string>): Generator<{ no: string; grup: Atif["grup"] | "?"; sonrasi: string }> {
  const kucuk = trKucuk(metin);
  for (const m of kucuk.matchAll(/(?<![\d./-])(\d{1,5})\s+sayılı/gu)) {
    const no = m[1]!;
    if (no.startsWith("0") || haric?.has(no) === true) continue;
    // "Resmî Gazete'nin 6102 sayılı nüshası": numaranın hemen önündeki sözcük "gazete…" / "RG" ise numara Resmî Gazete sayısıdır
    if (RG_SAYISI_ONEKI.test(kucuk.slice(Math.max(0, m.index - 40), m.index))) continue;
    const sonrasi = kucuk.slice(m.index + m[0].length, m.index + m[0].length + HUKUM_PENCERESI);
    const kisa = no.length < 3;
    const grup = atifTuru(sonrasi.slice(0, ATIF_PENCERESI), kisa);
    if (grup !== null && !(kisa && (grup === "kanun" || grup === "?"))) yield { no, grup, sonrasi };
  }
}

/**
 * Metinde "N sayılı" biçiminde geçen KANUN (3-5 hane) / KHK / CBK atıfları (tekil, sırayla, en çok `enCok`). Numara, "sayılı"dan sonraki başlık sözcüğüne göre türlenir ("375 sayılı Kanun Hükmünde Kararname"
 * KHK'dir, KANUN değil); yönetmelik, tebliğ, Resmî Gazete sayısı ve karar numaraları atılır. `haric`: kalemin kendi numaraları.
 */
export function atiflariCikar(metin: string, o: { enCok?: number; haric?: ReadonlySet<string> } = {}): Atif[] {
  const enCok = o.enCok ?? ATIF_AZAMI;
  const sonuc: Atif[] = [];
  for (const { no, grup } of atifYerleri(metin, o.haric)) {
    if (grup === "?" || sonuc.some((a) => a.no === no && a.grup === grup)) continue;
    sonuc.push({ no, grup });
    if (sonuc.length >= enCok) break;
  }
  return sonuc;
}

/** `atiflariCikar`ın yalnız KANUN numaraları (`tr://kanun/N` adaylarını). */
export function sayilariCikar(metin: string, enCok: number = ATIF_AZAMI, haric?: ReadonlySet<string>): string[] {
  return atiflariCikar(metin, { enCok: Number.MAX_SAFE_INTEGER, ...(haric === undefined ? {} : { haric }) })
    .filter((a) => a.grup === "kanun")
    .map((a) => a.no)
    .slice(0, enCok);
}
