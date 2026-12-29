// `karsi_tez_tara` yürütücüsü (tasarım 2026-12-23 §5.1; plan Görev 8): kolları koşut çalıştırır, metinleri okur, süzer, gruplar ve tek zarfta birleştirir.
//
// - BAKILAMADI ≠ YOK. Düşen kol, okunamayan metin ve elenen karar yanıtta sayısıyla ya da nedeniyle yazılır; `kapsam` ve `soylenemeyen` hiçbir durumda boş kalmaz.
// - YALNIZ MADDE SORULDUYSA adaylar önce arşivdeki sayımın listesinden gelir (`aday.ts` `listeAdaylari`): her sonuç türünün en yenileri. Liste, dağılımın saydığı madde ve süzgeçle okunur. Sayım yoksa ya da liste
//   okunamazsa kararlar yalnız aramalardan gelir.
// - SAYILAN KARAR: metni okunmuş ve süzgeçten (`suzgec.ts`) geçmiş karardır; listeden gelen süzülmez, maddeyi andığını sayım daha geniş kuralla okumuştur (madde aralığı). Yalnız madde sorulduysa kanun ve madde
//   metinde birlikte aranır; konu sorulduysa hangi yoldan gelirse gelsin her kararda konunun bütün sözcükleri bir arada aranır, dışlananlar geçmemelidir (canlı kaynak sözcükleri metnin ayrı yerlerinde de kabul
//   eder). Elenen karar gelmemiş gibi yazılmaz: sayısı ve nedeni yanıttadır.
// - TEK KARAR: iki koldan gelen karar bir kez okunur ve sayılır (`adaylariKur`).
// - SÜRE: toplam 45 sn; çoğu, canlı aramaların bekçide jeton beklemesi içindir. Her adım kendi payıyla ve kalan süreyle sınırlıdır; süre dolunca eldekiyle yanıt verilir. Workers'ta saat yalnız G/Ç'de
//   ilerler: uzun metin işlenirken saat ayrıca tazelenir.
// - İSTEK: en çok 3 canlı istek (`IstekSayaci`): önce arşivin kapsadığı dönem, ardından yeni kararlar (`aramaDonemleri`), az karar okunduysa arşivde olmayan en yeni kararın metni. Jeton bütün kullanıcıların
//   ortağıdır: yalnız arşivin dönemi ya da yıl verilen sorunun tek araması jeton bekler, öbürleri jeton hemen yoksa gitmez; yanıtı beklenemeyecek istek de bekçiden çıkmaz (başlama sınırı).
// - Arşive karar yazılmaz. Günlüğe yalnız sayılar yazılır.

import type { KarsiTezBolumu, KarsiTezGirdisi } from "../araclar/karsi-tez";
import { zarfKur, type KaynakDurumuGirdisi } from "../araclar/ortak";
import { dislananlarsiz, TIRNAK } from "../arama-ifadesi";
import type { ArsivBaglami } from "../arsiv/baglam";
import { butceyle, KARAR_ARA_BUTCESI_MS } from "../arsiv/karar-kolu";
import { OkumaKotasiDolu } from "../arsiv/okuma-kotasi";
import { aymBirimi, DAGILIM_SATIR_AZAMI, dagilimiKisalt, sayimHatasi, suzgeciCoz, yineleyenSatirlariAt, type SayimSuzgeci } from "../arsiv/sayim/oku";
import { usulMu } from "../arsiv/sayim/usul-maddeleri";
import type { SogukKunye } from "../arsiv/tipler";
import { daireCoz } from "../daire-normal";
import { ACIKLAMALAR, dayanakEkleri } from "../dayanak/durum";
import { maddeleriOku } from "../dayanak/madde-oku";
import { doktrinAra, doktrinAramaSayfalari } from "../doktrin/ara";
import { arkaPlanda, arsivAl, BOYUT_AZAMI, saatAl, type FederasyonBaglami } from "../federasyon";
import { konuyuSadelestir } from "../karar-metni";
import { ALT_SINIR_TARIHI } from "../kaynak/adaptorler/bedesten";
import { kunyeKaydet } from "../kunye-onbellek";
import type { Saat } from "../saat";
import { istanbulZamani, sebepGecerliMi, SONUC_TURLERI, type Bolum, type DayanakDurumu, type DayanakMaddesi, type KarsiTezKarari, type KarsiTezSonucu, type Kunye, type Sebep } from "../tipler";
import { arsivleBirlestir, kunyeleriTekillestir, type Zarf } from "../zarf";
import { aramaIstegi, bosListe, dusenListe, LISTE_ADAY_AZAMI, LISTE_PAYI, listeAdaylari, MAHKEMELER, metinleriOku, sicakAdaylar, sogukEsle, sogukSonTarih, type AramaIstegi, type ArsivSonu, type ListeSonucu, type SicakSonucu } from "./aday";
import { aramaDonemleri, arananPencere, CANLI_ISTEK_AZAMI, canliAra, canliMetin, dusenArama, gunKaydir, IstekSayaci, SURE_NOTU, tarihliMi, type CanliMetin, type CanliSonucu } from "./canli";
import { dagilimBolumu, maddesizDagilim, type DagilimBolumu } from "./dagilim";
import { eleVeGrupla, etiketlenmemeNedeni, grupImleri, grupla, karariOku, type ElenenGruplar } from "./grupla";
import { ISTISNA_ACIK, istisnaCumleleri } from "./istisna";
import { konuYeriYukle } from "./konu-yeri";
import { canliDususleri, donemYaz, elemeNedeni, kapsamCumleleri, kararAraOnerisi, kararAraYapabilir, konuSuzgeciCumlesi, konuYolu, nedenYaz, OPENAIRE_ATFI, sonrakiAdim, soylenemeyenCumleleri, type Alinan, type Donem, type KapsamDurumu, type ListeDurumu, type MahkemeKunyeleri } from "./metinler";
import { kisaKonu, konuBicimi, konuSuzgeci, konuYanYana, maddeSuzgeci, maddeYazimi, type Madde } from "./suzgec";
import { ARAC_YANITI_AZAMI } from "../yanit-boyu";
import type { KararAdayi, OkunanKarar } from "./tipler";

/** Aracın toplam süresi. Kova boşken jeton 22 sn'de dolar: arşivin dönemine giden arama onu bekleyebilmelidir. */
export const KARSI_TEZ_SURE_MS = 45_000;
/** Yanıtın kurulmasına ayrılan son pay. */
const YANIT_PAYI_MS = 400;
/**
 * Adımların payları; canlı aramalarınki kalan süreden çıkar (`canliKol`). Sıcak arşivin 5 sn'lik alt sorguları 7 sn'den kısa bütçede bitmiş sonuçlarını da düşürür (`sicakAdaylar`). Son tarih canlı aramadan
 * önce okunur (arşivin dönemini o belirler): bellekte yoksa soğuk D1'e giden ilk sorgu odur, okunamazsa o dönem aranamaz. Dağılım, istisna ve doktrin karar aramasıyla koşut yürür, onun süresinden almaz.
 * Madde listesi dağılımı izler ve arşivin dönemine giden arama onu bekler: ikisinin payı birlikte son tarihinki kadardır, arama ondan geç başlamaz.
 */
const SURE = { sicak: KARAR_ARA_BUTCESI_MS, madde: 4_000, doktrin: 2_000, dagilim: 2_000, liste: 2_800, esleme: 1_000, sonTarih: 5_000, metin: 3_000, dayanak: 1_500 } as const;
/** Canlı aramalardan sonraki adımların (en az payıyla eşleme, metinler, dayanak) payı ve aralarındaki işlem. */
const ARAMADAN_SONRA_MS = SURE.esleme + SURE.metin + SURE.dayanak + 1_000;
/** Başlayan aramanın yanıtına ayrılan süre: kaynak 6–8 sn'de yanıtlayabiliyor (canlı deneme, 24 Aralık 2026). Arama bundan geç başlayacaksa bekçiden çıkmaz. */
const ARAMA_YANITI_MS = 10_000;
/** İkinci arama ve tek kararlık okuma jeton beklemez: jeton varken en geç bekçinin 3,5 sn'lik istek aralığı kadar sonra başlarlar, yoksa kaynağa gitmezler. */
const JETON_BEKLEMEZ_MS = 4_000;
/** Tek kararlık okumanın payından kaynağın yanıtına kalan. */
const GETIR_YANITI_MS = 6_000;
/** Eşlemeden sonrakilerin payı: metinler, tek kararın kaynaktan okunması, dayanak ve aralarındaki işlem. */
const ESLEMEDEN_SONRA_MS = SURE.metin + JETON_BEKLEMEZ_MS + GETIR_YANITI_MS + SURE.dayanak + 1_000;
/** Künyelerin önbelleğe yazılması arka plan yoksa yanıtı en çok bu kadar bekletir. */
const ONBELLEK_MS = 2_000;
/** Süresini kendisi tutan adıma eklenen pay: süresi dolunca döndürdüğü kısmi sonuç kaybolmasın. `YANIT_PAYI_MS`ten küçüktür. */
const KENDI_SURESI_PAYI_MS = 200;

/** Bir okumadaki en çok karar metni (tasarım §3). Konulu aramada gruplara az karar girdiyse bir okuma daha yapılır. */
const METIN_AZAMI = 40;
/** Konulu aramada ek okumalar: gruplara bu kadar karar girdiyse sıradaki okuma yapılmaz. İlki seçeneği çoğaltır, sonrakiler yalnız gruplar boşa yakınsa yapılır; en çok 160 metin okunur. */
const GRUPLANAN_YETER = [12, 3, 3] as const;
/** Canlı kaynakta yalnız ilk madde aranır: onun kendi listesinden en az bu kadar aday geldiyse arşivin dönemi orada ayrıca aranmaz, o arama arşivdeki kararları bulmak içindir. */
const LISTE_YETER = 5;
const CANLI_KUNYE_AZAMI = 5;
/** Saat bu kadar karakter işlendikçe tazelenir (≈ 70 ms işlemci). */
const SAAT_TAZELEME_KARAKTERI = 50_000;
/** Dayanak denetimine giren metinlerin toplamı. */
const DAYANAK_KARAKTER_AZAMI = 400_000;
/** Atıf çıkarma hızı, paylı (ölçülen ≈ 750 karakter/ms). Saat işlemcide ilerlemez: bu süre denetimin payından önceden düşülür. */
const ATIF_KARAKTER_MS = 500;

/** Yanıtın (zarfın JSON'u) boy sınırı: istemcilerin ≈ 25 bin token'lık tavanının altında kalır (`araclar/uyum.ts`). */
export const YANIT_AZAMI_BAYT = 60 * 1024;
/** Dağılımın en kısa hâlinde madde başına satır. Tür sayısı buna dayanıyorsa ayrı satır kalmaz: tür toplamlarını yineleyecek satırlar hiç yazılmaz (`dagilimiKademele`). */
const DAGILIM_SATIR_ASGARI = 10;
/**
 * Yanıt sığmazsa sırayla denenir: önce dağılımın satırları toplanır (kararlara dokunulmaz), sonra ikinci değişiklik notu, karar başına madde, tür başına karar, en son üst kararlar (sondan) kısalır. Sayılar
 * kısalmaz. `satir`: dağılımda madde başına satır. Üst kararlar 30'a kadar birer, sonra beşer azalır: okunanların hepsi üst karar olabilir ve kırkı tavanı az aşar; büyük adım sığacak kararları da düşürür, yer boş kalır.
 */
const KADEMELER = [
  { satir: DAGILIM_SATIR_AZAMI, madde: 3, not: 2, karar: 5, ust: METIN_AZAMI },
  { satir: 20, madde: 3, not: 2, karar: 5, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 3, not: 2, karar: 5, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 3, not: 1, karar: 5, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 2, not: 1, karar: 5, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 5, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 4, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 3, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 2, ust: METIN_AZAMI },
  { satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 1, ust: METIN_AZAMI },
  ...[...Array.from({ length: 30 }, (_, i) => 39 - i), 5].map((ust) => ({ satir: DAGILIM_SATIR_ASGARI, madde: 1, not: 1, karar: 1, ust })),
] as const;
type Kademe = (typeof KADEMELER)[number];

// --- düşme nedenleri ----------------------------------------------------------------------------------------------------

const ARSIV_KAPALI = "arşiv kapalı";

/** Zarfın sebep listesinde olmayan düşme nedenlerinin karşılığı. Burada da olmayan (`daire_belirsiz`, `tarih_gelecekte` …) kaynağın düşmesi değildir. */
const KOD_SEBEPLERI: Readonly<Record<string, Sebep>> = {
  okuma_kotasi: "hiz_siniri",
  bekci_durumu_okunamadi: "tr_isci_cevrimdisi",
  jeton_yok: "hiz_siniri",
  kuyruk_dolu: "hiz_siniri",
  kapi_hatasi: "ayristirma",
  sure_kalmadi: "zaman_asimi",
  depo_yok: "kaynak_aktif_degil",
  hata: "baglanti_kesildi",
  [ARSIV_KAPALI]: "kaynak_aktif_degil",
};
const sebebi = (kod: string | null): Sebep | null => (kod === null ? null : sebepGecerliMi(kod) ? kod : (KOD_SEBEPLERI[kod] ?? null));

type Denenen<T> = { tamam: true; deger: T } | { tamam: false; neden: string };

/** Bu araç toplu çağrıda koşmaz: süresini `butceyle`ye kendisi verir, çağrının payı yoktur. */
const PAYSIZ = {};

/** `is`i süreyle ve hatasıyla birlikte değere çevirir. Günlüğe yalnız adımın adı ve hata sayımın kendi hatasıysa onun adı yazılır. */
async function dene<T>(adim: string, is: () => Promise<T>, ms: number): Promise<Denenen<T>> {
  if (ms <= 0) return { tamam: false, neden: "zaman_asimi" };
  const calis = async (): Promise<Denenen<T>> => {
    try {
      return { tamam: true, deger: await is() };
    } catch (e) {
      if (e instanceof OkumaKotasiDolu) return { tamam: false, neden: "okuma_kotasi" };
      console.error(JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim, neden: sayimHatasi(e) ?? undefined }));
      return { tamam: false, neden: "baglanti_kesildi" };
    }
  };
  return butceyle(PAYSIZ, calis, ms, () => ({ tamam: false, neden: "zaman_asimi" }));
}

/** Süresini ve bilinen hatalarını kendisi değere çeviren adım. Yine de fırlatırsa ya da takılırsa yalnız kendi yeri boş kalır: `dusunce` nedeniyle yerine geçen değeri verir. */
async function koru<T>(adim: string, ms: number, is: (ms: number) => Promise<T>, dusunce: (neden: string) => T): Promise<T> {
  const r = await dene(adim, () => is(ms), Math.max(0, ms) + KENDI_SURESI_PAYI_MS);
  return r.tamam ? r.deger : dusunce(r.neden);
}

// --- soru -----------------------------------------------------------------------------------------------------------------

type Soru = {
  ctx: FederasyonBaglami;
  /** Aranan soru: konusu ayıklanmış, konudaki mahkeme ya da daire `daire` alanına geçmiştir. Ajanın yazdığı yalnız zarfın `sorgu`sundadır. */
  g: KarsiTezGirdisi;
  /** Konudan kurulan mahkeme ya da daire süzgeci; kurulmadıysa `null`. */
  konudanSuzgec: string | null;
  istek: AramaIstegi;
  /** Dışlanan sözcüksüz konu; verilmediyse `null`. */
  konu: string | null;
  maddeler: Madde[];
  ab: ArsivBaglami | null;
  saat: Saat;
  sayac: IstekSayaci;
  /** Yanıtın kurulmasına dek kalan süre (ms). */
  kalan: () => number;
};

const arsivde = <T>({ ab, kalan }: Soru, adim: string, pay: number, is: (ab: ArsivBaglami) => Promise<T>): Promise<Denenen<T>> =>
  ab === null ? Promise.resolve({ tamam: false, neden: ARSIV_KAPALI }) : dene(adim, () => is(ab), Math.min(pay, kalan()));

/** Sınır günü bellekten ya da KV'den gelince arama soğuk D1 uyanmadan bitebilir: eşleme, sonrakilerin payı kaldıkça sınır gününün payı kadar bekler. Künyeler eşlenmezse arşivdeki kararlar okunamaz. */
const eslemePayi = ({ kalan }: Soru): number => Math.max(SURE.esleme, Math.min(SURE.sonTarih, kalan() - ESLEMEDEN_SONRA_MS));

const maddeAdi = ({ kanun_no, madde }: Madde): string => `${kanun_no} m.${madde}`;
const yeniOnce = (a: Kunye, b: Kunye): number => (b.karar_tarihi ?? "").localeCompare(a.karar_tarihi ?? "");
const nedenleriBirlestir = (...l: (string | null)[]): string | null => l.filter((n) => n !== null).join("; ") || null;

/** Düşen kolların nedeni bölüme eklenir. Eksik bakılan bölüm `tamam` da `bos` da demez; `veri`si olmayan boş bölümde yalnız neden yazar (sözleşme: `kismi` veri taşır). */
const eksikle = <T>(b: Bolum<T>, eksikler: readonly string[]): Bolum<T> =>
  eksikler.length === 0 ? b : { ...b, durum: b.durum === "tamam" || (b.durum === "bos" && b.veri !== null) ? "kismi" : b.durum, neden: nedenleriBirlestir(b.neden, ...eksikler) };
const yapilamadi = (neden: string): Bolum<never> => ({ durum: "yapilamadi", neden, veri: null });
const ISTENMEDI: Bolum<never> = { durum: "istenmedi", neden: "bu bölüm bolumler alanında istenmedi", veri: null };

// --- canlı kol ve soğuk eşleme ----------------------------------------------------------------------------------------------

type Mahkeme = NonNullable<AramaIstegi["mahkeme"]>;
/** Mahkemenin arşivinin sonu; `deger: null`: arşivde o mahkemenin kararı yok. */
type SonTarihler = Readonly<Record<Mahkeme, Promise<Denenen<ArsivSonu | null>>>>;
/** Aynısı, okunduktan sonra; okunamayan da `null`dır. */
type ArsivSonlari = Readonly<Record<Mahkeme, ArsivSonu | null>>;
type CanliKol = {
  /** Yeni kararların araması; tarih verildiyse istenen yılların arşivden sonrası, tek arama yetiyorsa bütünü. */
  yeni: CanliSonucu;
  yeniDonem: Donem;
  /** Yeni aramanın sürdüğü ms: kaynağın o anki hızı. */
  yeniSuresi: number;
  /** Arşivin kapsadığı dönemin araması. `gerekmedi`: yeni arama o döneme de baktı ya da orada aranacak bir şey yok. `listeden`: o dönemin kararları madde listesinden geldi; `sonGun` bilinmiyorsa `null`. `dustu`: sonuç vermedi ya da hiç gidemedi. */
  arsiv: { durum: "gerekmedi" } | { durum: "listeden"; sonGun: string | null } | { durum: "yapildi"; donem: Donem; sonuc: CanliSonucu } | { durum: "dustu"; neden: string };
  /** İki aramanın künyeleri, önce yeniler; aynı kimlik bir kez. */
  kunyeler: Kunye[];
  uyarilar: string[];
  notlar: string[];
  /** `eslesen` iki aramanın toplamıdır; birinin eşlemesi düşse de öbüründen gelenleri taşır. */
  soguk: { eslesen: Map<string, SogukKunye>; belirsiz: Set<string>; dustu: string | null };
};

const ikiMahkemeMi = ({ mahkeme, daire }: AramaIstegi): boolean => mahkeme === undefined && daire === undefined;

/** Arşivinin son tarihine bakılacak mahkeme; ikisi birlikte aranıyorsa Yargıtay (Karar 1), daire adı tanınmıyorsa `null`. */
function arsivMahkemesi({ mahkeme, daire }: AramaIstegi): Mahkeme | null {
  if (mahkeme !== undefined) return mahkeme;
  if (daire === undefined) return "yargitay";
  const cozulen = daireCoz(daire);
  return cozulen === null ? null : cozulen.alan === "idare" ? "danistay" : "yargitay";
}

/** `karar_ara`da mahkemeyi `alan` seçer (yüksek yargıda `idare` yalnız Danıştay'ın, `hukuk` ile `ceza` birlikte yalnız Yargıtay'ın türleridir); oradaki `daire` yalnız daire adını tanır, «Danıştay» sıfır sonuç verir. */
const KARAR_ARA_ALANLARI: Readonly<Record<Mahkeme, string>> = { yargitay: 'alan: ["hukuk", "ceza"]', danistay: 'alan: ["idare"]' };
const kararAraSuzgeci = ({ mahkeme, daire }: AramaIstegi): string | null =>
  mahkeme !== undefined ? KARAR_ARA_ALANLARI[mahkeme] : daire !== undefined && daireCoz(daire) !== null ? `daire: "${daire}"` : null;

/** `karar_ara`nın olduğu gibi gönderilebilen çağrısı: ajanın konusu (dışladığı sözle), sorduğu dönem ve mahkeme. */
function kararAraCagrisi({ ctx, g, istek }: Soru, mahkeme = istek.mahkeme): string {
  const { daire } = istek;
  const suzgec = mahkeme !== undefined ? { alan: mahkeme === "danistay" ? ["idare"] : ["hukuk", "ceza"] } : daire !== undefined && daireCoz(daire) !== null ? { daire } : {};
  return `karar_ara ${JSON.stringify({ metin: g.konu, boyut: 100, ...suzgec, ...(tarihliMi(istek) ? arananPencere(ctx, istek) : {}) })}`;
}

/** Aranacak dönemler. `kurulamadi`: arşivin dönemi gerekebilir ama kurulamadı; nedeni. */
async function donemleriSec({ ctx, ab, istek }: Soru, sonTarihler: SonTarihler): Promise<ReturnType<typeof aramaDonemleri> & { kurulamadi: string | null }> {
  const sec = (arsivSonu: string | null | undefined, kurulamadi: string | null = null) => ({ ...aramaDonemleri(ctx, istek, arsivSonu), kurulamadi });
  if (ab === null) return sec(null); // okunacak metin yok
  const mahkeme = arsivMahkemesi(istek);
  if (mahkeme === null) return sec(undefined, "mahkeme_belirsiz");
  const ilk = await sonTarihler[mahkeme];
  // Dönem en yeni kararda değil sınır gününde biter (`ArsivSonu`): daha yeni kararların çoğu arşivde yoktur.
  // Yargıtay arşivi daha eskide biter: dönemi o belirler, yoksa listeyi metni arşivde olmayan Yargıtay kararları doldururdu. Arşivde hiç Yargıtay kararı yoksa Danıştay'ınki geçerlidir.
  const son = ilk.tamam && ilk.deger === null && ikiMahkemeMi(istek) ? await sonTarihler.danistay : ilk;
  return son.tamam ? sec(son.deger?.sinir ?? null) : sec(undefined, "son_tarih_okunamadi");
}

/**
 * Arşivin dönemi, ardından yeni kararlar. Metni okunabilen kararlar arşivin dönemindedir: tek jetonu o alır ve kova boşsa bekler. İkinci arama beklemez (`JETON_BEKLEMEZ_MS`) ve arşivinki dönünce gider: bekçi aynı
 * anda tek istek gönderir, arkasında sırada dursaydı kısa sınırı jeton varken de dolardı. Süreler kalan süreden çıkar: yanıtı ve sonraki adımları sığmayacak arama hiç gitmez, gidenin yanıtı kalan süre boyunca
 * beklenir. İlk maddenin listesi yettiyse arşivin dönemi aranmaz; yıl verildiyse o zaman jetonu yeni kararların araması bekler.
 */
async function canliKol(s: Soru, sonTarihler: SonTarihler, liste: Promise<ListeKolu | null>): Promise<CanliKol> {
  const donemler = await donemleriSec(s, sonTarihler);
  const { yeni: yeniIstek, kurulamadi } = donemler;
  const listeden = (donemler.arsiv !== null || kurulamadi !== null) && (await liste)?.ilkYeter === true;
  const arsivIstegi = listeden ? null : donemler.arsiv;
  const yeniBekler = donemler.yeniBekler || (listeden && tarihliMi(yeniIstek));
  const soguk: CanliKol["soguk"] = { eslesen: new Map(), belirsiz: new Set(), dustu: null };
  const esle = async (kunyeler: Kunye[]): Promise<void> => {
    const r = await arsivde(s, "soguk_esleme", eslemePayi(s), (ab) => sogukEsle(ab, kunyeler));
    if (!r.tamam) soguk.dustu = r.neden;
    else {
      for (const [kimlik, kayit] of r.deger.eslesen) soguk.eslesen.set(kimlik, kayit);
      for (const kimlik of r.deger.belirsiz) soguk.belirsiz.add(kimlik);
    }
  };
  const eslemeler: Promise<void>[] = []; // sonraki aramayı bekletmez
  const ara = async (istek: AramaIstegi, bekler: boolean): Promise<CanliSonucu> => {
    const kalan = s.kalan() - ARAMADAN_SONRA_MS;
    if (kalan < ARAMA_YANITI_MS) return dusenArama(s.ctx, istek, "sure_kalmadi");
    const baslamaSiniri = Math.min(kalan - ARAMA_YANITI_MS, bekler ? Infinity : JETON_BEKLEMEZ_MS);
    const sonuc = await koru("canli_arama", kalan, (ms) => canliAra(s.ctx, s.sayac, istek, ms, baslamaSiniri), (neden) => dusenArama(s.ctx, istek, neden));
    if (sonuc.basarisiz === null) eslemeler.push(esle(sonuc.kunyeler));
    return sonuc;
  };
  const arsiv = arsivIstegi === null ? null : await ara(arsivIstegi, true);
  const yeniBasi = s.saat.simdi();
  const yeni = await ara(yeniIstek, yeniBekler);
  const yeniSuresi = s.saat.simdi() - yeniBasi;
  await Promise.all(eslemeler);

  // Gidip süresinde dönmeyen ya da arkasındakine süre bırakmayan arama: bekçinin reddi yoktur, ne zaman yineleneceğini söyleyen not kendiliğinden düşmez.
  const sureyeSigmadi = arsiv?.basarisiz === "zaman_asimi" || yeni.basarisiz === "zaman_asimi" || (yeni.basarisiz === "sure_kalmadi" && arsiv?.basarisiz === null);
  const notlar = [...yeni.notlar, ...(arsiv?.notlar ?? [])];
  // Tarih verildiyse tek arama arşivin dönemine de bakar: bildirilenlerin hepsi tek sayfaya sığdıysa orada aranacak bir şey kalmaz.
  const eksiksiz = tarihliMi(yeniIstek) && yeni.toplam !== null && yeni.toplam <= BOYUT_AZAMI;
  const bilinen = new Set(yeni.kunyeler.map((k) => k.kimlik));
  return {
    yeni,
    yeniDonem: { ...donemi(yeni), sonAltiAy: !tarihliMi(yeniIstek) },
    yeniSuresi,
    arsiv: listeden
      ? { durum: "listeden", sonGun: donemler.arsiv?.tarih_bit ?? null }
      : arsiv !== null
        ? arsiv.basarisiz === null
          ? { durum: "yapildi", donem: donemi(arsiv), sonuc: arsiv }
          : { durum: "dustu", neden: arsiv.basarisiz }
        : kurulamadi === null || eksiksiz
          ? { durum: "gerekmedi" }
          : { durum: "dustu", neden: kurulamadi },
    kunyeler: [...yeni.kunyeler, ...(arsiv?.kunyeler ?? []).filter((k) => !bilinen.has(k.kimlik))],
    uyarilar: [...new Set([...yeni.uyarilar, ...(arsiv?.uyarilar ?? [])])],
    notlar: sureyeSigmadi && notlar.length === 0 ? [SURE_NOTU] : notlar,
    soguk,
  };
}

const donemi = ({ tarih_bas, tarih_bit }: CanliSonucu): Donem => ({ bas: tarih_bas === ALT_SINIR_TARIHI ? null : tarih_bas, bit: tarih_bit });
const aramaDurumu = ({ yeni, arsiv }: CanliKol): Pick<KapsamDurumu, "canliDustu" | "arsivAramasi" | "arsivAramasiDustu"> => ({
  canliDustu: yeni.basarisiz,
  arsivAramasi: arsiv.durum === "yapildi" || arsiv.durum === "dustu",
  arsivAramasiDustu: arsiv.durum === "dustu" ? arsiv.neden : null,
});

/** Aramadan gelen künyeler. İstek hep tek sayfadır (`BOYUT_AZAMI`): toplam sayfaya sığıyorsa gelmeyenler daha eski değil, adaptörün künyesini kuramadıklarıdır. */
const alinan = ({ kunyeler, toplam }: CanliSonucu): Alinan => ({
  kunye: kunyeler.length,
  enEski: kunyeler.map((k) => k.karar_tarihi).filter((t) => t !== null).sort()[0] ?? null,
  kesik: (toplam ?? 0) > BOYUT_AZAMI,
  atlanan: Math.max(0, Math.min(toplam ?? 0, BOYUT_AZAMI) - kunyeler.length),
});

/** Arşivine bakılan mahkemeler; daire adı tanınmadıysa boş. */
function sorulanMahkemeler(istek: AramaIstegi): readonly Mahkeme[] {
  if (ikiMahkemeMi(istek)) return ["yargitay", "danistay"];
  const mahkeme = arsivMahkemesi(istek);
  return mahkeme === null ? [] : [mahkeme];
}

/**
 * Bildirilen kararların hepsinin künyesi gelmediyse yeni aramadan gelenler. Arama sorulan mahkemelerden birinin arşivine uzanıyorsa gelmeyen kararların metni arşivde olabilir. Dönem sınır gününde bölündüyse yeni
 * aramanın günlerinde arşivin yalnız tek tük kararı vardır: onları `kuyrukEksikMi` söyler, daha eskilerin yolunu arşivin araması yazar.
 */
function yeniEksik(istek: AramaIstegi, { yeni, arsiv }: CanliKol, sonlar: ArsivSonlari): KapsamDurumu["canliEksik"] {
  const gelen = alinan(yeni);
  if (!gelen.kesik && gelen.atlanan === 0) return null;
  const son = arsiv.durum === "gerekmedi" ? "enYeni" : "sinir";
  return { ...gelen, arsivde: sorulanMahkemeler(istek).some((m) => (sonlar[m]?.[son] ?? "") >= yeni.tarih_bas) };
}

/** Sorulan mahkemelerden birinin arşivinde sınır gününden yeni kararlar var ve onların günlerine eksiksiz bakılmadı: arşivin araması sınırda biter, gerisi yeni aramaya kalır. Madde listesi arşivin bütününden seçer. */
function kuyrukEksikMi(istek: AramaIstegi, canli: CanliKol, sonlar: ArsivSonlari): boolean {
  const { yeni, arsiv } = canli;
  if (arsiv.durum === "listeden") return false;
  const yeniTam = yeni.basarisiz === null && yeniEksik(istek, canli, sonlar) === null;
  return sorulanMahkemeler(istek).some((m) => {
    const son = sonlar[m];
    if (son === null) return false;
    const kalaninBasi = [gunKaydir(son.sinir, 1), istek.tarih_bas ?? "", arsiv.durum === "yapildi" ? gunKaydir(arsiv.donem.bit, 1) : ""].sort().at(-1)!;
    return kalaninBasi <= son.enYeni && !(yeniTam && yeni.tarih_bas <= kalaninBasi);
  });
}

/** Arşivin aranan son günüyle yeni aramanın ilk günü arasında kalan dönem; bitişiklerse `null`. */
function aradakiDonem(sonGun: string, yeniBasi: string): Donem | null {
  const ertesi = gunKaydir(sonGun, 1);
  return yeniBasi <= ertesi ? null : { bas: ertesi, bit: gunKaydir(yeniBasi, -1) };
}

/** Arşiv döneminin aramasının baktığı yer, getirdiği künyeler ve aramalardan sonra bakılmayan kalan. `danistaySiniri`: Danıştay arşivinin sınır günü; bilinmiyorsa `null`. */
function arananArsiv(istek: AramaIstegi, { yeni, arsiv }: CanliKol, danistaySiniri: string | null): Pick<KapsamDurumu, "arsivDonemi" | "aranmayan" | "danistayArsivi"> {
  if (arsiv.durum === "listeden" && arsiv.sonGun !== null) return { arsivDonemi: null, aranmayan: aradakiDonem(arsiv.sonGun, yeni.tarih_bas), danistayArsivi: null };
  if (arsiv.durum !== "yapildi") {
    const yalnizYeni = arsiv.durum !== "dustu" && !tarihliMi(istek); // okunacak arşiv yok ya da son günü bilinmiyor: tek arama son altı aydır
    return { arsivDonemi: null, aranmayan: yalnizYeni ? { bas: null, bit: gunKaydir(yeni.tarih_bas, -1) } : null, danistayArsivi: null };
  }
  const ikisi = ikiMahkemeMi(istek);
  const aranmayan = aradakiDonem(arsiv.donem.bit, yeni.tarih_bas);
  return {
    arsivDonemi: { ...arsiv.donem, ...alinan(arsiv.sonuc), toplam: arsiv.sonuc.toplam ?? 0, mahkemeler: ikisi ? `${MAHKEMELER.yargitay} ve ${MAHKEMELER.danistay}` : MAHKEMELER[arsivMahkemesi(istek) ?? "yargitay"] },
    aranmayan,
    danistayArsivi: ikisi && danistaySiniri !== null && danistaySiniri > arsiv.donem.bit && !(aranmayan === null && yeni.basarisiz === null) ? danistaySiniri : null,
  };
}

const KUNYE_NOTU = "konuyla ilgilerine ve sonuçlarına bakılmadı, karar_getir ile okuyun.";
const CANLI_NOTU = `toplam, kaynağın yalnız tarih_bas–tarih_bit dönemi için bildirdiği sayıdır, okunan karar sayısı değildir; son iki ayın kararları kaynakta eksik yayımlanmış olabilir. Künyeler, metni okunmayan en yeni kararlardır (kaynaktan istenip okunamayan karar başta): ${KUNYE_NOTU}`;
/** Yeni aramanın toplamı yanında arşiv döneminin künyeleri: hangilerinin toplamın döneminden olmadığı. */
function eskiKunyeNotu(kunyeler: readonly Kunye[], { tarih_bas }: CanliSonucu): string {
  const eski = kunyeler.filter((k) => k.karar_tarihi !== null && k.karar_tarihi < tarih_bas).length;
  return eski === 0 ? "" : ` Künyelerin ${eski === kunyeler.length ? "hepsi" : `${eski} tanesi`} tarih_bas gününden eskidir: arşivin kapsadığı dönemin aramasından gelir.`;
}
/** Yeni arama düştüyse: ne toplam sıfırdır ne künyeler en yenilerdir. */
const canliDustuNotu = (kunyeVar: boolean): string => `tarih_bas–tarih_bit dönemi aranamadığı için toplam boştur.${kunyeVar ? ` Künyeler arşivin kapsadığı dönemdendir, daha yeni kararlar olabilir: ${KUNYE_NOTU}` : ""}`;

/** Yeni kararların bölümü: toplam ve tarihler yeni aramanındır. O düştüyse arşiv döneminin araması başarılı olsa da bölüm eksiktir ve hangi dönemin arandığını yazar. */
function canliBolumu(kol: CanliKol, kunyeler: Kunye[], istek_sayisi: number, soru: Parameters<typeof kararAraOnerisi>[0]): KarsiTezSonucu["canli"] {
  const { yeni, yeniDonem, arsiv, uyarilar } = kol;
  const veri = { toplam: yeni.toplam, tarih_bas: yeni.tarih_bas, tarih_bit: yeni.tarih_bit, kunyeler, istek_sayisi, not: yeni.basarisiz === null ? `${CANLI_NOTU}${eskiKunyeNotu(kunyeler, yeni)}` : canliDustuNotu(kunyeler.length > 0) };
  const dusen = canliDususleri(aramaDurumu(kol)).join("; ");
  if (yeni.basarisiz !== null) {
    const YOKLUK_DEGIL = "bu, yeni karar olmadığını göstermez";
    const oneri = (kararlar: string): string => (kararAraYapabilir(yeni.basarisiz!) ? `; ${kararlar} için ${kararAraOnerisi(soru)}` : "");
    if (arsiv.durum !== "yapildi") return { durum: "yapilamadi", neden: `${dusen}; ${YOKLUK_DEGIL}${oneri("tarih_bas–tarih_bit dönemi")}`, veri };
    const aranan = `${donemYaz(yeniDonem)} şimdi aranamadı, yalnız arşivin kapsadığı dönem arandı${kunyeler.length === 0 ? "" : " ve künyeler oradandır"}`;
    return { durum: kunyeler.length === 0 ? "yapilamadi" : "kismi", neden: `${dusen}: ${aranan}; ${YOKLUK_DEGIL}${oneri("yeni kararlar")}`, veri };
  }
  const eksikler = [...(dusen === "" ? [] : [dusen]), ...(uyarilar.length === 0 ? [] : [`kaynağın yanıtı eksik ya da belirsiz olabilir (${uyarilar.join(", ")})`])];
  if (yeni.toplam === 0 && kunyeler.length === 0) return eksikle({ durum: "bos", neden: "kaynak bu dönem için karar bildirmedi; bu, karar olmadığını göstermez, konunun yazımı dar olabilir", veri }, eksikler);
  return eksikle({ durum: "tamam", neden: null, veri }, eksikler);
}

// --- adaylar ----------------------------------------------------------------------------------------------------------------------

/** Tek karar, arşivdeki kopyalarıyla. `canlidan`: künyesi canlı aramadan geldi (sıcak arama da bulmuş olabilir). `listeSirasi`: madde listesindeki yeri; listede yoksa boş. `belirsiz`: arşivde olup olmadığı söylenemedi. */
type Aday = { kunye: Kunye; canlidan: boolean; listeSirasi?: number; sicak?: Kunye; soguk?: SogukKunye; belirsiz: boolean };
const listeden = (a: Aday): boolean => a.listeSirasi !== undefined;

/**
 * Karar başına tek aday, `karar_ara` zarfının kuralıyla: künye canlıdan (belge linki kalır), öbür kopyaların kimlikleri `es_kimlikler`de. Önce canlıdakiler, sonra yalnız sıcak aramanın buldukları, en son yalnız listede
 * olanlar. Listedeki karar sıcaktan geldiyse künyesi sıcağınkidir ve oradan geldiği yazar.
 */
function adaylariKur({ kunyeler, soguk }: CanliKol, sicaklar: readonly Kunye[], liste: ListeSonucu["kunyeler"]): Aday[] {
  const tekil = kunyeleriTekillestir(kunyeler);
  const sicaktakiler = new Map(sicaklar.map((k) => [k.kimlik, k]));
  const listedekiler = new Map(liste.map((k, sira) => [k.kunye.kimlik, { sira, soguk: k.soguk }]));
  const aramalardan = arsivleBirlestir(tekil, sicaklar).sonuclar;
  return arsivleBirlestir(aramalardan, liste.map((k) => k.kunye)).sonuclar.flatMap((birlesik, i): Aday[] => {
    if (birlesik.tip !== "karar") return [];
    const canlidan = i < tekil.length;
    const kunye = !canlidan && i < aramalardan.length ? { ...birlesik, kaynak_kolu: (aramalardan[i] as Kunye).kaynak_kolu } : birlesik;
    const adlar = [kunye.kimlik, ...kunye.es_kimlikler];
    const kopya = <T>(kayitlar: ReadonlyMap<string, T>): T | undefined => adlar.map((ad) => kayitlar.get(ad)).find((k) => k !== undefined);
    const listedeki = kopya(listedekiler);
    const aday = { kunye, canlidan, listeSirasi: listedeki?.sira, sicak: kopya(sicaktakiler), soguk: kopya(soguk.eslesen) ?? listedeki?.soguk };
    return [{ ...aday, belirsiz: aday.sicak === undefined && aday.soguk === undefined && adlar.some((ad) => soguk.belirsiz.has(ad)) }];
  });
}

// --- metinlerin okunması ve süzülmesi ------------------------------------------------------------------------------------------

/** İki listeyi sırayla karıştırır: okuma sınırı tek kolun ya da tek mahkemenin kararlarıyla dolmasın. */
const karistir = <T>(a: readonly T[], b: readonly T[]): T[] => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [...a.slice(i, i + 1), ...b.slice(i, i + 1)]).flat();

type Okunan = { aday: Aday; karar: KararAdayi & { metin: string } };
/** `yersiz`: konunun yeri bir hata yüzünden okunamayan karar sayısı; kararın kendisi sayılır. */
type Islenen = { kararlar: OkunanKarar[]; metinler: Map<string, string>; elenen: Aday[]; islenmeyen: number; yersiz: number };

type Etiketleyici = Awaited<ReturnType<typeof konuYeriYukle>>;

/** Konu verilmediyse etiket yoktur. Etiketin ölçütü tutmadığı mahkemede yer `belirsiz`dir ve nedeni yazılır; az sayıda karar arasından alıntısıyla seçilir (`ele.ts`). Etiketleme hata verirse okunmuş karar düşmez, yalnız etiketi yazılmaz ve sayılır. */
function yerEtiketi({ kunye, metin }: Okunan["karar"], konu: { ad: string; uyar: (metin: string) => boolean; yanYana: (cumle: string) => boolean; yeri: Etiketleyici["konuYeri"] } | null, hata: () => void): Pick<OkunanKarar, "konu_yeri" | "konu_yeri_nedeni" | "konu_alintisi"> {
  if (konu === null) return {};
  const konu_yeri_nedeni = etiketlenmemeNedeni(kunye);
  const olculmeyen = konu_yeri_nedeni === null ? null : { konu_yeri: "belirsiz" as const, konu_yeri_nedeni };
  try {
    const { yer, alinti } = konu.yeri(metin, kunye.daire, konu.uyar, konu.yanYana, konu.ad);
    return { ...(olculmeyen ?? { konu_yeri: yer }), ...(alinti === null ? {} : { konu_alintisi: alinti }) };
  } catch {
    if (olculmeyen === null) hata();
    return olculmeyen ?? {};
  }
}

/** Etiketleyici yüklenemezse her etiket hata verir: kararlar düşmez, etiketsiz sayılır (`yersiz`). */
const yuklenemedi = (): never => {
  throw new Error("konu yeri modülü yüklenemedi");
};

/** Okunan metinleri süzer ve sonuçlarını okur. Süre biterse kalanlar `islenmeyen`dir; tek kararda çıkan hata öbürlerini düşürmez. */
async function kararlariIsle(s: Soru, etiketleyici: Etiketleyici | null, okunanlar: readonly Okunan[]): Promise<Islenen> {
  const maddeUyar = maddeSuzgeci(s.maddeler);
  const konu = s.g.konu === undefined ? null : { ad: s.g.konu, uyar: konuSuzgeci(s.g.konu), yanYana: konuYanYana(s.g.konu), yeri: etiketleyici?.konuYeri ?? yuklenemedi };
  const uyar = ({ aday, karar: { metin } }: Okunan): boolean => (konu === null ? listeden(aday) || maddeUyar(metin, aday.kunye.karar_tarihi) : konu.uyar(metin));
  const sonuc: Islenen = { kararlar: [], metinler: new Map(), elenen: [], islenmeyen: 0, yersiz: 0 };
  let karakter = 0;
  for (const o of okunanlar) {
    const { kunye, metin } = o.karar;
    if ((karakter += metin.length) >= SAAT_TAZELEME_KARAKTERI) {
      karakter = 0;
      await s.saat.bekle(0);
    }
    try {
      if (s.kalan() <= 0) sonuc.islenmeyen++;
      else if (uyar(o)) {
        sonuc.kararlar.push({ ...karariOku(o.karar), ...yerEtiketi(o.karar, konu, () => sonuc.yersiz++) });
        sonuc.metinler.set(kunye.kimlik, metin);
      } else sonuc.elenen.push(o.aday);
    } catch {
      sonuc.islenmeyen++;
    }
  }
  return sonuc;
}

// --- dayanak ----------------------------------------------------------------------------------------------------------------

type KararBolumleri = ElenenGruplar["bolumler"];
const gosterilenler = ({ sonuc_gruplari, ust_kararlar, olculmeyen_kararlar }: KararBolumleri): KarsiTezKarari[] => [...(ust_kararlar.veri?.kararlar ?? []), ...(sonuc_gruplari.veri?.gruplar ?? []).flatMap((g) => g.kararlar), ...(olculmeyen_kararlar?.veri?.kararlar ?? [])];

/** `dustu`: denetim hiç sonuç veremedi (beklenmedik hata); bilinen aksamalar `notlar`dadır. */
type Dayanaklar = { durumlar: Map<string, DayanakDurumu>; dustu: string | null; kapsam: string[]; notlar: string[] };

/** Gösterilen kararların andığı maddeler; önce üst kararlar. Bakılamayan karar sayısıyla yazılır. */
async function dayanaklaraBak(s: Soru, gosterilen: readonly KarsiTezKarari[], metinler: ReadonlyMap<string, string>): Promise<Dayanaklar> {
  let karakter = 0;
  const bakilacak = gosterilen.flatMap(({ kunye }) => {
    const metin = metinler.get(kunye.kimlik);
    return metin === undefined || (karakter += metin.length) > DAYANAK_KARAKTER_AZAMI ? [] : [{ kimlik: kunye.kimlik, metin, karar_tarihi: kunye.karar_tarihi }];
  });
  const ms = Math.min(SURE.dayanak, s.kalan() - Math.min(karakter, DAYANAK_KARAKTER_AZAMI) / ATIF_KARAKTER_MS);
  const { ab } = s;
  let dustu: string | null = null;
  const ekler = ab === null || ms <= 0 || bakilacak.length === 0 ? [] : await koru("dayanak", ms, (sure) => dayanakEkleri(ab, bakilacak, sure), (neden) => ((dustu = neden), []));
  const durumlar = new Map(ekler.flatMap(({ dayanak_durumu }, i) => (dayanak_durumu === null ? [] : [[bakilacak[i]!.kimlik, dayanak_durumu] as const])));

  const maddeler = [...durumlar.values()].flatMap((d) => d.maddeler);
  const gecen = new Set<string>([...maddeler.map((m) => m.durum), ...(maddeler.some((m) => m.degisiklikler.some((n) => n.tur === "iptal")) ? ["iptal"] : [])]);
  const cumleler = (["karardan_sonra_degisti", "yururluk_belirsiz", "not_bulunamadi", "iptal"] as const).filter((ad) => gecen.has(ad)).map((ad) => ACIKLAMALAR[ad]);
  const bakilamayan = gosterilen.filter((k) => !durumlar.has(k.kunye.kimlik)).length;
  return {
    durumlar,
    dustu,
    kapsam: [
      ...(cumleler.length === 0 ? [] : [`Gösterilen kararların andığı maddeler (dayanak_durumu): ${cumleler.join(" ")}`]),
      ...(bakilamayan === 0 ? [] : [`Gösterilen ${bakilamayan} kararın anılan maddelerine bakılamadı (dayanak_durumu boş); bu, değişiklik yok demek değildir.`]),
    ],
    notlar: ekler.flatMap((e) => e.notlar),
  };
}

function notlariKes(m: DayanakMaddesi, azami: number): DayanakMaddesi {
  if (m.degisiklikler.length <= azami) return m;
  const KALIP = /en yeni \d+ not yazıldı/;
  const yazilan = `en yeni ${azami} not yazıldı`;
  const neden = KALIP.test(m.neden ?? "") ? m.neden!.replace(KALIP, yazilan) : [`${m.degisiklikler.length} not var, ${yazilan}`, ...(m.neden === null ? [] : [m.neden])].join("; ");
  return { ...m, degisiklikler: m.degisiklikler.slice(0, azami), neden };
}

/** Yalnız değişmiş ya da belirsiz maddeler yazılır (Karar 7). Yazılmayanlar `aciklama`da sayılır: kısa liste «öbürleri aynı» diye okunmasın. */
function dayanagiKisalt(d: DayanakDurumu, { madde, not }: Kademe): DayanakDurumu {
  if (d.maddeler.length === 0) return d;
  const durumdakiler = (durum: DayanakMaddesi["durum"]): DayanakMaddesi[] => d.maddeler.filter((m) => m.durum === durum);
  const [degisen, belirsiz, notsuz, denetlenemeyen] = (["karardan_sonra_degisti", "yururluk_belirsiz", "not_bulunamadi", "denetlenemedi"] as const).map(durumdakiler) as [DayanakMaddesi[], DayanakMaddesi[], DayanakMaddesi[], DayanakMaddesi[]];
  const yazilacak = [...degisen, ...belirsiz];
  const maddeler = yazilacak.slice(0, madde).map((m) => notlariKes(m, not));
  const eksikDenetim = notsuz.filter((m) => m.neden !== null).length;
  const sayilar = [
    [degisen.length, "maddede karardan sonraki tarihi taşıyan değişiklik notu var"],
    [belirsiz.length, "maddede karar günündeki ya da önceki 12 aydaki değişikliğin kararda uygulanıp uygulanmadığı belirsiz"],
    [notsuz.length, `maddede karardan sonraki tarihi taşıyan not bulunamadı${eksikDenetim === 0 ? "" : ` (${eksikDenetim} tanesinde denetim eksik)`}`],
    [denetlenemeyen.length, "madde denetlenemedi"],
  ].flatMap(([sayi, soz]) => (sayi === 0 ? [] : [`${sayi} ${soz}`]));
  return {
    maddeler,
    toplam_madde: d.toplam_madde,
    kesildi: d.toplam_madde > maddeler.length,
    aciklama: [
      `Karar metninde ${d.toplam_madde} madde okundu${d.toplam_madde > d.maddeler.length ? `, ilk ${d.maddeler.length} tanesine bakıldı` : ""}: ${sayilar.join("; ")}.`,
      ...(maddeler.length < yazilacak.length ? [`Bunlardan ${maddeler.length} tanesi yazıldı.`] : []),
      ...[ACIKLAMALAR.atifKesildi, ACIKLAMALAR.baglanamayan].filter((c) => d.aciklama.includes(c)),
    ].join(" "),
  };
}

// --- kararlar bölümü ----------------------------------------------------------------------------------------------------------

/** Sayılan kararların mahkemeleri: önce yüksek mahkemeler, sonra çok karardan aza; adı çok olan ilk derece mahkemeleri tek satırdır. */
function mahkemeSayilari(kararlar: readonly OkunanKarar[]): (readonly [string, number])[] {
  const ADLAR = [MAHKEMELER.yargitay, MAHKEMELER.danistay, "Anayasa Mahkemesi"];
  const say = (ad: string): number => kararlar.filter((k) => k.kunye.mahkeme === ad).length;
  const bilinen = ADLAR.map((ad) => [ad, say(ad)] as const);
  const obur = kararlar.length - bilinen.reduce((n, [, sayi]) => n + sayi, 0);
  return [...bilinen, ["öbür mahkemeler", obur] as const].filter(([, sayi]) => sayi > 0);
}

type KararIsi = {
  /** Kısaltılmadan önceki bölümler; `dayanak_durumu` ayrı durur. */
  bolumler: KararBolumleri & Pick<KarsiTezSonucu, "canli">;
  dayanaklar: Dayanaklar;
  durum: Omit<KapsamDurumu, "kararlarIstendi" | "konuVar" | "yalnizMadde" | "istisnaBakildi" | "dagilimdaBaskaTur" | "dagilimIstendi">;
  kapsam: string[];
  uyarilar: string[];
  notlar: string[];
  kaynaklar: { arsiv: { dustu: (string | null)[]; toplam: number }; canli: { dustu: string | null; toplam: number | null } };
  sayilar: Record<string, number>;
};

const sayimSuzgeci = ({ daire, yil_bas, yil_bit }: KarsiTezGirdisi): SayimSuzgeci => ({ daire, yil_bas, yil_bit });

type DagilimSonucu = DagilimBolumu & { dustu: string | null };
/** `ilkYeter`: canlı kaynakta aranan ilk maddenin kendi listesinden en az `LISTE_YETER` aday geldi. `usul`: istenen usul maddeleri, listeleri tutulmaz. */
type ListeKolu = { sonuc: ListeSonucu; ilkYeter: boolean; usul: Madde[] };

/**
 * İstenen maddenin dağılımdaki adı; sayımı okunamadıysa boş. Dağılım, karıştırılan yazımı kanundakine çevirir (`muvakkat 4` → `geçici 4`, `8/I` → `8/İ`). `dusenVar`: maddelerden birinin sayımı okunamadı; o zaman
 * ayrıca istenmiş öbür yazımın sayısı bu maddenin sayılmaz.
 */
function sayilanAdi(m: Madde, istenenler: readonly Madde[], sayilanlar: readonly Madde[], dusenVar: boolean): Madde | undefined {
  const ortak = (x: Madde): string => maddeAdi(x).replace("m.muvakkat ", "m.geçici ").replaceAll("İ", "I");
  const istendi = (x: Madde): boolean => istenenler.some((y) => maddeAdi(y) === maddeAdi(x));
  return sayilanlar.find((x) => maddeAdi(x) === maddeAdi(m)) ?? sayilanlar.find((x) => ortak(x) === ortak(m) && !(dusenVar && istendi(x)));
}

/**
 * Maddeyi anan kararların sayımdaki listesi, dağılımın saydığı maddelerle ve süzgeçle: madde yazımı bir yerde çözülür, listedeki karar dağılımda sayılmıştır. Dağılımı okunamayan maddenin listesi de okunamamış
 * sayılır. `null`: konu verildi, sayım yok, daire tanınmadı ya da istenenlerin hepsi usul maddesi.
 */
async function listeKolu(s: Soru, dagilimSozu: Promise<DagilimSonucu> | null): Promise<ListeKolu | null> {
  const { ab } = s;
  if (s.konu !== null || ab === null || dagilimSozu === null) return null;
  const usulMaddesi = (m: Madde): boolean => usulMu(m.kanun_no, m.madde);
  const usul = s.maddeler.filter(usulMaddesi);
  const istenen = s.maddeler.filter((m) => !usulMaddesi(m));
  if (istenen.length === 0) return null;
  const { bolum, dustu } = await dagilimSozu;
  if (dustu !== null) return { sonuc: dusenListe(istenen, dustu), ilkYeter: false, usul };
  if (bolum.veri === null) return null;
  const maddeler = bolum.veri.map(({ kanun_no, madde }) => ({ kanun_no, madde })).filter((m) => !usulMaddesi(m));
  const adi = (m: Madde): Madde | undefined => sayilanAdi(m, istenen, maddeler, bolum.durum === "kismi");
  const l = maddeler.length === 0 ? bosListe() : await koru("madde_listesi", Math.min(SURE.liste, s.kalan()), (ms) => listeAdaylari(ab, maddeler, sayimSuzgeci(s.g), ms), (neden) => dusenListe(maddeler, neden));
  if (l.durum !== "var") return null;
  const sayilmayan = dusenListe(istenen.filter((m) => adi(m) === undefined), "baglanti_kesildi");
  const ilk = adi(s.maddeler[0]!);
  return {
    sonuc: sayilmayan.maddeler.length === 0 ? l : { ...l, maddeler: [...l.maddeler, ...sayilmayan.maddeler], basarisiz: l.basarisiz ?? sayilmayan.basarisiz },
    ilkYeter: ilk !== undefined && l.maddeler.some((m) => maddeAdi(m) === maddeAdi(ilk) && m.aday >= LISTE_YETER),
    usul,
  };
}

/** Listenin kapsam cümlelerindeki durumu. */
function listeDurumu(s: Soru, { sonuc, usul }: ListeKolu, adaylar: readonly Aday[], okunanlar: readonly Okunan[], aramaYerine: boolean): ListeDurumu {
  const { mahkeme, daire, yil_bas, yil_bit } = suzgeciCoz(sayimSuzgeci(s.g));
  const adlar = (uyar: (m: ListeSonucu["maddeler"][number]) => boolean): string[] => (s.maddeler.length > 1 ? sonuc.maddeler.filter(uyar).map(maddeAdi) : []);
  return {
    maddeler: adlar((m) => m.toplam > 0),
    anilmayan: adlar((m) => m.toplam === 0 && !m.okunamadi),
    okunamayan: adlar((m) => m.okunamadi),
    sonucsuz: adlar((m) => m.sonucsuz),
    usul: usul.map(maddeAdi),
    suzgecli: [mahkeme, daire, yil_bas, yil_bit].some((x) => x !== undefined),
    yalnizAym: mahkeme === "aym" || (daire !== undefined && aymBirimi(daire) !== null),
    toplam: sonuc.toplam,
    bakilan: sonuc.bakilan,
    aday: adaylar.filter(listeden).length,
    canlida: adaylar.filter((a) => a.canlidan && listeden(a)).length,
    okunan: okunanlar.filter((o) => listeden(o.aday)).length,
    sinir: { ...LISTE_PAYI, toplam: LISTE_ADAY_AZAMI },
    eksik: sonuc.eksik,
    disarida: sonuc.disarida,
    sayilmayan: sonuc.sayilmayan,
    dustu: sonuc.basarisiz,
    aramaYerine,
  };
}

async function kararlariTopla(s: Soru, dagilimSozu: Promise<DagilimSonucu> | null): Promise<KararIsi> {
  const { ab } = s;
  const sonTarih = (kaynak: Mahkeme): Promise<Denenen<ArsivSonu | null>> => arsivde(s, "son_tarih", SURE.sonTarih, (a) => sogukSonTarih(a, kaynak));
  const sonTarihler: SonTarihler = { yargitay: sonTarih("yargitay"), danistay: sonTarih("danistay") };
  const dusenSicak = (basarisiz: string): SicakSonucu => ({ kunyeler: [], basarisiz, uyarilar: [], notlar: [], yalnizAnlam: [] });
  const sicakKol = async (): Promise<SicakSonucu> => (ab === null ? dusenSicak(ARSIV_KAPALI) : koru("sicak_arama", Math.min(SURE.sicak, s.kalan()), (ms) => sicakAdaylar(ab, s.istek, ms), dusenSicak));
  const listeSozu = listeKolu(s, dagilimSozu);
  const [sicak, canli, sonYargitay, sonDanistay, liste] = await Promise.all([sicakKol(), canliKol(s, sonTarihler, listeSozu), sonTarihler.yargitay, sonTarihler.danistay, listeSozu]);

  const adaylar = adaylariKur(canli, sicak.kunyeler, liste?.sonuc.kunyeler ?? []);
  const sicaktakiler = adaylar.filter((a) => a.sicak !== undefined);
  // Önce listedekiler, listenin sırasıyla: süre yetmezse de her türden karar okunmuş olur. Kalan yerler aramalardan gelenlerindir.
  const listedekiler = adaylar.filter(listeden).sort((a, b) => a.listeSirasi! - b.listeSirasi!);
  const aramadan = adaylar.filter((a) => !listeden(a));
  const yalnizSogukta = aramadan.filter((a) => a.sicak === undefined && a.soguk !== undefined);
  const danistayMi = (a: Aday): boolean => a.kunye.mahkeme === MAHKEMELER.danistay;
  const okunacak = [...listedekiler, ...karistir(aramadan.filter((a) => a.sicak !== undefined), karistir(yalnizSogukta.filter((a) => !danistayMi(a)), yalnizSogukta.filter(danistayMi)))];
  const okunan = (aday: Aday, karar: KararAdayi | null = null): Okunan[] => (karar === null || karar.metin === null ? [] : [{ aday, karar: { ...karar, metin: karar.metin } }]);
  const oku = async (l: readonly Aday[], sure: number): Promise<Okunan[]> => {
    const metinler = ab === null ? [] : await koru<(KararAdayi | null)[]>("metinler", Math.min(SURE.metin, sure), (ms) => metinleriOku(ab, l, METIN_AZAMI, ms), () => []);
    return l.flatMap((a, i) => okunan(a, metinler[i]));
  };
  const ilkOkunan = await oku(okunacak, s.kalan());
  const etiketleyici = s.konu === null ? null : await konuYeriYukle().catch(() => null);
  const ilkIslenen = await kararlariIsle(s, etiketleyici, ilkOkunan);
  // Konusu gerekçede geçen karar az çıktıysa sıradaki adaylardan yalnız gruplara girebilecekler (Yargıtay daireleri) okunur. Kaynağa istek gitmez, sonraki adımların payından alınmaz.
  const arsivdenOkunan = [...ilkOkunan];
  const islenenler = [ilkIslenen];
  let okunmakIstenen = Math.min(okunacak.length, METIN_AZAMI);
  const siradakiler = etiketleyici === null ? [] : okunacak.slice(METIN_AZAMI).filter((a) => etiketlenmemeNedeni(a.kunye) === null);
  const gruplanan = (): number => islenenler.flatMap((x) => x.kararlar).filter((k) => k.konu_alintisi != null && k.konu_yeri_nedeni == null).length;
  for (const yeter of GRUPLANAN_YETER) {
    const sure = s.kalan() - ESLEMEDEN_SONRA_MS + SURE.metin;
    if (siradakiler.length === 0 || sure <= 0 || gruplanan() >= yeter) break;
    const l = siradakiler.splice(0, METIN_AZAMI);
    okunmakIstenen += l.length;
    const okunanlar = await oku(l, sure);
    arsivdenOkunan.push(...okunanlar);
    islenenler.push(await kararlariIsle(s, etiketleyici, okunanlar));
  }

  // Arşivde olmadığı bilinen en yeni karar kaynaktan okunur; ama arşiv, gruplarda tür başına gösterilecek kadar Yargıtay ve Danıştay kararı verdiyse jeton sonraki sorulara bırakılır. Yeni kararlar
  // aranamadıysa eldeki künyelerin en yenisi «en yeni karar» değildir. Az önceki arama bu okumanın payından uzun sürdüyse yanıt yetişmez: istek hiç gitmez.
  const enYeni = adaylar.filter((a) => a.sicak === undefined && a.soguk === undefined && !a.belirsiz).sort((a, b) => yeniOnce(a.kunye, b.kunye))[0];
  // Konunun sözcükleri bir arada geçmediği için sayılmayan canlı karar da yeter sayılır: çok karar elenen konu ortak jetondan daha çok istek harcamasın.
  const yeterSayilan = [...ilkIslenen.kararlar, ...(s.konu === null ? [] : ilkIslenen.elenen.filter((a) => a.canlidan))];
  const yuksekYargi = yeterSayilan.filter((k) => Object.values<string>(MAHKEMELER).includes(k.kunye.mahkeme)).length;
  const getirMs = Math.min(JETON_BEKLEMEZ_MS + GETIR_YANITI_MS, s.kalan() - SURE.dayanak);
  const istenebilir = getirMs >= GETIR_YANITI_MS && canli.yeniSuresi < getirMs && s.sayac.harcanan < CANLI_ISTEK_AZAMI && okunacak.length < METIN_AZAMI;
  const getirilecek = enYeni !== undefined && canli.yeni.basarisiz === null && yuksekYargi < s.g.boyut && istenebilir ? enYeni : null;
  const kaynaktan =
    getirilecek === null
      ? null
      : await koru("kaynaktan_okuma", getirMs, (ms) => canliMetin(s.ctx, s.sayac, getirilecek.kunye, ms, ms - GETIR_YANITI_MS), (basarisiz): CanliMetin => ({ aday: null, basarisiz, notlar: [] }));
  const kaynaktanOkunan = getirilecek === null ? [] : okunan(getirilecek, kaynaktan?.aday);
  const sonIslenen = await kararlariIsle(s, etiketleyici, kaynaktanOkunan);

  const okunanlar = [...arsivdenOkunan, ...kaynaktanOkunan];
  islenenler.push(sonIslenen);
  const kararlar = islenenler.flatMap((x) => x.kararlar);
  const metinler = new Map(islenenler.flatMap((x) => [...x.metinler]));
  const elenen = islenenler.flatMap((x) => x.elenen);
  const okunamayan = okunmakIstenen - arsivdenOkunan.length + islenenler.reduce((n, x) => n + x.islenmeyen, 0);
  const yersiz = islenenler.reduce((n, x) => n + x.yersiz, 0);
  if (yersiz > 0) console.error(JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim: "konu_yeri", adet: yersiz }));
  // Etiketleyici yüklenemediyse eleme de yoktur: kararların hepsi gösterilir, etiketsiz olduklarını kapsam yazar.
  const { bolumler: gruplar, gosterilmeyen }: Omit<ElenenGruplar, "gosterilmeyen"> & { gosterilmeyen: ElenenGruplar["gosterilmeyen"] | null } = etiketleyici === null ? { bolumler: grupla(kararlar, s.g.boyut), gosterilmeyen: null } : eleVeGrupla(kararlar, s.g.boyut, etiketleyici.ele);
  /** Metni okunup yanıtta sayılmayanlar: süzgeçten geçmeyenler ve konusunun yeri yüzünden gösterilmeyenler. */
  const sayilmayan = [...elenen, ...(gosterilmeyen === null ? [] : okunanlar.map((o) => o.aday).filter((a) => gosterilmeyen.kimlikler.has(a.kunye.kimlik)))];
  const dayanaklar = await dayanaklaraBak(s, gosterilenler(gruplar), metinler);

  const okundu = new Set(okunanlar.map((o) => o.aday));
  // Kaynaktan istenip okunamayan karar başta: arşiv durumu belirsiz ya da metni okunamamış daha yeniler onu listeden düşürmesin.
  const listelenen = adaylar
    .filter((a) => a.canlidan && !okundu.has(a))
    .sort((a, b) => Number(b === getirilecek) - Number(a === getirilecek) || yeniOnce(a.kunye, b.kunye))
    .slice(0, CANLI_KUNYE_AZAMI)
    .map((a) => a.kunye);

  const aramalar = aramaDurumu(canli);
  /** Canlı kaynak hiçbir aramaya yanıt vermediyse nedeni. */
  const kaynakDustu = canli.arsiv.durum === "yapildi" ? null : aramalar.canliDustu;
  const sogukDustu = canli.soguk.dustu;
  const getirDustu = kaynaktan?.basarisiz ?? null;
  const eksikler = [
    ...(sicak.basarisiz === null ? [] : [`sıcak arşivdeki arama tamamlanamadı (${nedenYaz(sicak.basarisiz)})`]),
    ...canliDususleri(aramalar),
    ...((liste?.sonuc.basarisiz ?? null) === null ? [] : [`maddeyi anan kararların listesi okunamadı (${nedenYaz(liste!.sonuc.basarisiz!)})`]),
    ...(sogukDustu === null ? [] : [`soğuk arşivde künye eşlemesi tamamlanamadı (${nedenYaz(sogukDustu)})`]),
    ...(okunamayan === 0 ? [] : [`${okunamayan} aday kararın metni okunamadı`]),
    ...(getirDustu === null ? [] : [`arşivde olmayan en yeni kararın metni kaynaktan alınamadı (${nedenYaz(getirDustu)})`]),
    ...(dayanaklar.dustu === null ? [] : [`gösterilen kararların andığı maddelere bakılamadı (${nedenYaz(dayanaklar.dustu)})`]),
  ];
  const bakilamadi =
    kararlar.length + elenen.length > 0 ? null : adaylar.length > 0 ? `${adaylar.length} aday kararın hiçbirinin metni okunmadı; sonuçları bilinmiyor` : sicak.basarisiz !== null && kaynakDustu !== null ? "karar aranamadı" : null;
  const imler = { yalnizMadde: s.konu === null, dislamaVar: s.konu !== (s.g.konu?.trim() ?? null), ...(s.g.konu === undefined ? { tekSoz: false, konuTirnakli: false, konuKisa: false } : konuBicimi(s.g.konu)) };
  const kisa = s.g.konu === undefined ? null : kisaKonu(s.g.konu);
  const okunamayanAna = gruplar.sonuc_gruplari.veri?.okunamayan ?? 0;
  const gruplanmaz = kararlar.length > 0 && (s.istek.mahkeme ?? s.istek.daire) !== undefined && kararlar.every((k) => k.konu_yeri_nedeni != null);
  /** Mahkeme sorulmadı ve okunanların çoğu, konusu geçen Danıştay kararı: konu orada çözülüyor, ana liste ise yalnız Yargıtay dairelerini alır. Elenenler de okunmuştur: paydadadır. */
  const danistayKonusu = s.konu !== null && kararlar.filter((k) => k.kunye.mahkeme === MAHKEMELER.danistay).length * 2 > kararlar.length + elenen.length;
  /** Ana liste boş kalırsa sonraki adım: hangi araç, hangi söz. */
  const bosDurumu = okunamayanAna > 0 ? "sonucu_okunamadi" : gruplanmaz ? "gruplanmaz" : danistayKonusu ? "danistay" : null;
  const kararAra = kaynakDustu !== null && !kararAraYapabilir(kaynakDustu) ? null : s.konu === null ? kararAraOnerisi({ yalnizMadde: true, kararAraSuzgeci: kararAraSuzgeci(s.istek) }) : kararAraCagrisi(s, bosDurumu === "danistay" ? "danistay" : undefined);
  /** Hiç karar okunmadı ve bir kol yanıt vermedi: boşluk konunun yazımından gelmiyor olabilir, konuyu değiştirmek önerilmez. */
  const kolDustu = kararlar.length + elenen.length === 0 && [sicak.basarisiz, sogukDustu, aramalar.canliDustu, aramalar.arsivAramasiDustu].some((x) => x !== null);
  const adim = sonrakiAdim(kararAra, bosDurumu, kolDustu ? "aynı konuyu biraz sonra yeniden sorun" : konuYolu(s.konu?.split(TIRNAK).join("").trim() ?? null, imler.konuKisa, kisa));
  const anaBos = kararlar.length === 0 || gosterilmeyen === null || gruplar.sonuc_gruplari.durum !== "bos" ? null : { okunamayan: okunamayanAna, adim };
  const elenenSozu = (hepsi: boolean): string | null => (elenen.length === 0 ? null : `okunan ${elenen.length} karar${hepsi ? "ın hiçbiri" : ""} sayılmadı (${elemeNedeni(imler)})`);
  const sonuc_gruplari: typeof gruplar.sonuc_gruplari = {
    ...gruplar.sonuc_gruplari,
    neden:
      kararlar.length > 0
        ? nedenleriBirlestir(gruplar.sonuc_gruplari.neden, gosterilmeyen?.soz ?? null, elenenSozu(false), anaBos?.adim ?? null)
        : `${elenenSozu(true) ?? "sayılabilecek karar metni okunmadı"}; ${adim}; neye bakıldığını kapsam alanı yazar, bu boşluk farklı sonuçlu karar olmadığını göstermez`,
  };
  // Elenenler arasında üst karar olabilir: «okunan üst karar yok» denmez.
  const ust_kararlar: typeof gruplar.ust_kararlar =
    gruplar.ust_kararlar.durum !== "bos" || elenen.length === 0 || kararlar.some((k) => k.ust)
      ? gruplar.ust_kararlar
      : { ...gruplar.ust_kararlar, neden: nedenleriBirlestir("sayılan kararlar arasında genel kurul ya da içtihadı birleştirme kararı yok", elenenSozu(false)) };
  const belirsiz = adaylar.filter((a) => a.belirsiz).length;
  const canliKunye = adaylar.filter((a) => a.canlidan).length;
  const mahkemeninKunyeleri = (m: Mahkeme): MahkemeKunyeleri => {
    const gelen = adaylar.filter((a) => a.canlidan && a.kunye.mahkeme === MAHKEMELER[m]);
    return { kunye: gelen.length, arsivde: gelen.filter((a) => a.sicak !== undefined || a.soguk !== undefined).length, elenen: gelen.filter((a) => sayilmayan.includes(a)).length, listelenen: listelenen.filter((k) => k.mahkeme === MAHKEMELER[m]).length };
  };
  const sonlar: ArsivSonlari = { yargitay: sonYargitay.tamam ? sonYargitay.deger : null, danistay: sonDanistay.tamam ? sonDanistay.deger : null };
  const sogukEslesen = adaylar.filter((a) => a.canlidan && a.soguk !== undefined).length;

  return {
    bolumler: {
      sonuc_gruplari: eksikle(bakilamadi === null ? sonuc_gruplari : yapilamadi(bakilamadi), eksikler),
      ust_kararlar: eksikle(bakilamadi === null ? ust_kararlar : yapilamadi(bakilamadi), eksikler),
      ...(gruplar.olculmeyen_kararlar == null ? {} : { olculmeyen_kararlar: eksikle(bakilamadi === null ? gruplar.olculmeyen_kararlar : yapilamadi(bakilamadi), eksikler) }),
      canli: canliBolumu(canli, listelenen, s.sayac.harcanan, { yalnizMadde: s.konu === null, kararAraSuzgeci: kararAraSuzgeci(s.istek) }),
    },
    dayanaklar,
    durum: {
      ...grupImleri(gruplar),
      sicakAday: sicaktakiler.length,
      sicakElenen: sayilmayan.filter((a) => a.sicak !== undefined).length,
      sicakDustu: sicak.basarisiz,
      elenen: elenen.length,
      gosterilmeyen,
      anaBos,
      dislamaVar: imler.dislamaVar,
      tekSoz: imler.tekSoz,
      konuTirnakli: imler.konuTirnakli,
      konuKisa: imler.konuKisa,
      kisaKonu: kisa?.konu ?? null,
      sorulanMahkeme: s.istek.mahkeme === undefined || s.konudanSuzgec !== null ? null : MAHKEMELER[s.istek.mahkeme],
      kararAraSuzgeci: kararAraSuzgeci(s.istek),
      mahkemeler: mahkemeSayilari(gosterilmeyen === null ? kararlar : kararlar.filter((k) => !gosterilmeyen.kimlikler.has(k.kunye.kimlik))),
      canliToplam: canli.yeni.toplam,
      canliDonem: canli.yeniDonem,
      canliEksik: yeniEksik(s.istek, canli, sonlar),
      canliKunye,
      mahkemeKunyeleri: ikiMahkemeMi(s.istek) ? { Yargıtay: mahkemeninKunyeleri("yargitay"), Danıştay: mahkemeninKunyeleri("danistay") } : null,
      ...aramalar,
      ...arananArsiv(s.istek, canli, sonlar.danistay?.sinir ?? null),
      kuyrukEksik: kuyrukEksikMi(s.istek, canli, sonlar),
      sogukSonTarih: sonlar,
      sonTarihDustu: { yargitay: sonYargitay.tamam ? null : sonYargitay.neden, danistay: sonDanistay.tamam ? null : sonDanistay.neden },
      sogukEslesen,
      sogukElenen: sayilmayan.filter((a) => a.soguk !== undefined).length,
      sogukDustu,
      liste: liste === null ? null : listeDurumu(s, liste, adaylar, okunanlar, canli.arsiv.durum === "listeden"),
      metinSiniri: okunacak.length > okunmakIstenen,
    },
    kapsam: [
      ...(okunamayan === 0 ? [] : [`${okunamayan} aday kararın metni okunamadı; bu kararlar sayılara girmez.`]),
      ...(yersiz === 0 ? [] : [`Metni okunan ${yersiz} kararda konunun yeri bir hata yüzünden okunamadı; o ${yersiz === 1 ? "kararda" : "kararlarda"} konu_yeri yazılmadı.`]),
      ...(s.konu !== null && s.maddeler.length > 0 ? ["Konu ve madde birlikte verildi: kararlar yalnız konuyla arandı, maddeyi anıp anmadıklarına bakılmadı."] : []),
      ...(s.konu === null && s.maddeler.length > 1 ? [`Birden çok madde verildi: canlı kaynakta yalnız ilki (${maddeAdi(s.maddeler[0]!)}) arandı, sıcak arşivde hepsi arandı.`] : []),
      ...(belirsiz === 0 ? [] : [`Canlı künyelerin ${belirsiz} tanesinin arşivde olup olmadığı belirlenemedi: künyedeki daire, numara ya da tarih yetmedi.`]),
      ...(getirDustu === null ? [] : [`Arşivde olmayan en yeni kararın metni kaynaktan alınamadı (${nedenYaz(getirDustu)}); künyesi canli bölümünün başındadır.`]),
      ...dayanaklar.kapsam,
    ],
    // Sıcak arama dışlamayı bilmez ve bunu bildirir; dışlananı süzgeç uyguladı (`konuSuzgeci`).
    uyarilar: [...sicak.uyarilar.filter((u) => u !== "filtre_yok_sayildi" || !imler.dislamaVar), ...canli.uyarilar],
    notlar: [
      ...sicak.notlar,
      ...canli.notlar,
      ...(kaynaktan?.notlar ?? []),
      ...dayanaklar.notlar,
      ...(canli.uyarilar.includes("madde_harfi_ayrilamaz") ? ["madde_harfi_ayrilamaz: canlı kaynak madde numarasının harfini ayırmaz; canli bölümündeki toplam ve künyeler aynı numaranın başka harflerini de içerebilir"] : []),
    ],
    kaynaklar: { arsiv: { dustu: [sicak.basarisiz, sogukDustu, liste?.sonuc.basarisiz ?? null], toplam: okunacak.length }, canli: { dustu: kaynakDustu, toplam: canli.yeni.toplam } },
    sayilar: { sicak: sicaktakiler.length, canli: canliKunye, liste: listedekiler.length, eslesen: sogukEslesen, elenen: elenen.length, gosterilmeyen: gosterilmeyen?.toplam ?? 0, okunan: gruplar.sonuc_gruplari.veri?.okunan ?? 0, okunamayan },
  };
}

// --- dağılım, istisna ve doktrin bölümleri ------------------------------------------------------------------------------------------------

/** `soruldu`: bölüm kaynağına başvurdu. `dustu`: kaynağın düşme nedeni; bölüm başka nedenle yapılamadıysa `null`. */
type YanBolum<T> = { bolum: Bolum<T>; soruldu: boolean; dustu: string | null };

async function dagilimaBak(s: Soru): Promise<DagilimSonucu> {
  const r = await arsivde(s, "dagilim", SURE.dagilim, (ab) => dagilimBolumu(ab, s.maddeler, sayimSuzgeci(s.g)));
  if (r.tamam) return { ...r.deger, dustu: null };
  if (s.maddeler.length === 0) return { ...maddesizDagilim(), dustu: null };
  return { bolum: yapilamadi(`sayım okunamadı (${nedenYaz(r.neden)}); bu, karar olmadığını göstermez`), soruldu: true, dustu: r.neden, kapsam: [], soylenemeyen: [] };
}

async function istisnalaraBak(s: Soru): Promise<YanBolum<NonNullable<KarsiTezSonucu["istisnalar"]["veri"]>> & { bakildi: boolean }> {
  const olmadi = (neden: string, dustu: string | null = null) => ({ bolum: yapilamadi(neden), soruldu: true, dustu, bakildi: false });
  if (s.maddeler.length === 0) return { ...olmadi("madde verilmedi: istisna cümleleri için maddeler alanına kanun numarasını ve maddeyi yazın"), soruldu: false };
  if (!ISTISNA_ACIK) return { ...olmadi("istisna bölümü bu sürümde kapalı; maddenin metnini mevzuat_getir ile okuyun"), soruldu: false };
  const r = await arsivde(s, "istisna", SURE.madde, async (ab) => {
    const kayitlar = await maddeleriOku(ab, s.maddeler);
    return s.maddeler.map((m) => {
      const kayit = kayitlar.get(`${m.kanun_no}/${m.madde}`) ?? null;
      return { m, kayit, cumleler: kayit === null ? [] : istisnaCumleleri(kayit.metin) };
    });
  });
  if (!r.tamam) return olmadi(`maddenin metni arşivden okunamadı (${nedenYaz(r.neden)}); istisnalarına bakılmadı`, r.neden);

  const adlar = (l: typeof r.deger): string => l.map((x) => maddeAdi(x.m)).join(", ");
  const yok = r.deger.filter((x) => x.kayit === null);
  const yokSozu = `maddenin metni arşivde bulunamadı: ${adlar(yok)}; bu, maddenin ya da istisnasının olmadığını göstermez`;
  if (yok.length === r.deger.length) return olmadi(yokSozu);
  const kismi = r.deger.filter((x) => x.kayit?.kismi === true);
  const cokBaslikli = r.deger.filter((x) => x.kayit?.cokBaslikli === true);
  const gunler = r.deger.flatMap(({ m, kayit }) => (kayit === null || kayit.metinGunu === null ? [] : [`${maddeAdi(m)}: ${kayit.metinGunu}`]));
  const veri = r.deger.flatMap(({ m, cumleler }) => cumleler.map((c) => ({ ...m, ...c })));
  const gunSozu = gunler.length === 0 ? null : `madde metninin alındığı gün: ${gunler.join(", ")}`;
  const temel: Bolum<typeof veri> = veri.length > 0 ? { durum: "tamam", neden: gunSozu, veri } : { durum: "bos", neden: ["aranan sözlerle istisna cümlesi bulunamadı; bu, istisna olmadığını göstermez", ...(gunSozu === null ? [] : [gunSozu])].join("; "), veri };
  return {
    bolum: eksikle(temel, [
      ...(yok.length === 0 ? [] : [yokSozu]),
      ...(kismi.length === 0 ? [] : [`arşivdeki kanun metni kısmi, istisna eksik olabilir: ${adlar(kismi)}`]),
      ...(cokBaslikli.length === 0 ? [] : [`arşivde bu numarayla birden çok madde metni var, yalnız ilkine bakıldı: ${adlar(cokBaslikli)}`]),
    ]),
    soruldu: true,
    dustu: null,
    bakildi: true,
  };
}

async function doktrineBak(s: Soru): Promise<YanBolum<NonNullable<KarsiTezSonucu["doktrin"]["veri"]>>> {
  const { konu } = s;
  if (konu === null) return { bolum: yapilamadi("makaleler yalnız konuyla aranır: konu yazın"), soruldu: false, dustu: null };
  const arama_sayfalari = doktrinAramaSayfalari(konu); // depoya bağlı değildir
  const r = await arsivde(s, "doktrin", SURE.doktrin, (ab) => doktrinAra(ab, konu));
  const dustu = r.tamam ? r.deger.basarisiz : r.neden;
  if (!r.tamam || dustu !== null) {
    const neden = dustu === "depo_yok" ? "makale deposu henüz toplanmadı" : `makale deposu okunamadı (${nedenYaz(dustu!)})`;
    return { bolum: { durum: "yapilamadi", neden: `${neden}; bu, makale olmadığını göstermez, arama_sayfalari ile arayın`, veri: { makaleler: [], arama_sayfalari, depo_tarihi: null } }, soruldu: true, dustu };
  }
  const { makaleler, depo_tarihi, tekSozle, eksik } = r.deger;
  const veri = { makaleler, arama_sayfalari, depo_tarihi };
  const tekSoz =
    tekSozle === undefined ? null : `${tekSozle.adet === makaleler.length ? "makalelerin hepsi" : `son ${tekSozle.adet} makale`} konunun yalnız tek sözcüğüyle eşleşti (${tekSozle.sozler.join(", ")}): konusu başka olabilir, başlığına bakın`;
  const bolum: Bolum<typeof veri> = makaleler.length > 0 ? { durum: "tamam", neden: tekSoz, veri } : { durum: "bos", neden: "depodaki makale başlıklarında konu bulunamadı; bu, makale olmadığını göstermez, arama_sayfalari ile arayın", veri };
  return { bolum: eksikle(bolum, eksik === undefined ? [] : [eksik]), soruldu: true, dustu: null };
}

// --- yanıt --------------------------------------------------------------------------------------------------------------------------

type Dagilim = KarsiTezSonucu["dagilim"];
function dagilimiKademele(b: Dagilim, { satir }: Kademe): Dagilim {
  if (b.veri === null) return b;
  const kisa = b.veri.map((d) => dagilimiKisalt(d, satir));
  return { ...b, veri: satir === DAGILIM_SATIR_ASGARI ? kisa.map(yineleyenSatirlariAt) : kisa };
}
/** Kademenin dağılımda kısalttığı, kırpma notunun sözleriyle. */
function dagilimKirpmasi(tam: Dagilim, kademe: Kademe): string[] {
  const kisalan = (dagilimiKademele(tam, kademe).veri ?? []).filter((d, i) => d !== tam.veri![i]);
  return [
    ...(kisalan.some((d) => d.satirlar.length > 0) ? ["dağılımın satırları toplandı"] : []),
    ...(kisalan.some((d) => d.satirlar.length === 0) ? ["dağılımın yıl ve daire satırları yazılmadı"] : []),
  ];
}

/** Dağılımda, gösterilen kararlarda görülmeyen bir tür sayıldı mı? Sonucu okunamayanlar tür değildir. */
function baskaTurSayildi(b: Dagilim | null, kararlar: KararBolumleri): boolean {
  const gorulen = new Set(gosterilenler(kararlar).map((k) => k.tur));
  return (b?.veri ?? []).some((d) => SONUC_TURLERI.some((t) => t !== "okunamadi" && !gorulen.has(t) && (d.tur_toplamlari[t] ?? 0) > 0));
}

type UstKararlar = KarsiTezSonucu["ust_kararlar"];
/** Listenin başı (içtihadı birleştirme, sonra konunun değerlendirmede geçtikleri; `grupla`) kalır; yazılmayanlar türleriyle sayılır, çünkü üst kararın sayısı başka yerde yazmaz. */
function ustleriKisalt(b: UstKararlar, azami: number): UstKararlar {
  const kararlar = b.veri?.kararlar ?? [];
  if (kararlar.length <= azami) return b;
  const kalan = kararlar.slice(azami);
  const turler = SONUC_TURLERI.flatMap((tur) => {
    const sayi = kalan.filter((k) => k.tur === tur).length;
    return sayi === 0 ? [] : [`${tur} ${sayi}`];
  });
  return eksikle({ ...b, veri: { kararlar: kararlar.slice(0, azami) } }, [`${kararlar.length} üst kararın ilk ${azami} tanesi yazıldı (yanıt boyu sınırı); yazılmayanların türü: ${turler.join(", ")}`]);
}

/** Kararlara dayanaklarını yazar; tür başına kararı, üst kararları ve dayanak listesini kademeye göre kısaltır. */
function kademele({ bolumler, dayanaklar }: KararIsi, kademe: Kademe): KararIsi["bolumler"] {
  const yaz = (k: KarsiTezKarari): KarsiTezKarari => {
    const d = dayanaklar.durumlar.get(k.kunye.kimlik);
    return d === undefined ? k : { ...k, dayanak_durumu: dayanagiKisalt(d, kademe) };
  };
  const { sonuc_gruplari: g, olculmeyen_kararlar: o, canli } = bolumler;
  const u = ustleriKisalt(bolumler.ust_kararlar, kademe.ust);
  return {
    sonuc_gruplari: g.veri === null ? g : { ...g, veri: { ...g.veri, gruplar: g.veri.gruplar.map((x) => ({ ...x, kararlar: x.kararlar.slice(0, kademe.karar).map(yaz) })) } },
    ust_kararlar: u.veri === null ? u : { ...u, veri: { kararlar: u.veri.kararlar.map(yaz) } },
    ...(o == null ? {} : { olculmeyen_kararlar: o.veri === null ? o : { ...o, veri: { kararlar: o.veri.kararlar.map(yaz) } } }),
    canli,
  };
}

const degisenVar = (b: KararBolumleri): boolean => gosterilenler(b).some((k) => k.dayanak_durumu?.maddeler.some((m) => m.durum === "karardan_sonra_degisti") === true);

function kirpmaNotu({ madde, not, karar, ust }: Kademe, boyut: number, ustSayisi: number, dagilimdan: readonly string[]): string {
  const kararlardan = [
    ...(not < KADEMELER[0].not ? [`karar başına en çok ${madde} madde ve madde başına en çok ${not} değişiklik notu yazıldı`] : []),
    ...(karar < boyut ? [`sonuç türü başına en çok ${karar} karar gösterildi`] : []),
    ...(ust < ustSayisi ? [`üst kararların ilk ${ust} tanesi yazıldı`] : []),
  ];
  const oneriler = [
    ...(dagilimdan.length > 0 ? ["Dağılımın uzun hâli için bolumler alanına yalnız dagilim yazın"] : []),
    ...(kararlardan.length > 0 ? ["Bir kararın bütün maddeleri için karar_getir, daha kısa yanıt için bolumler ya da boyut kullanın"] : []),
  ];
  return `yanit_kirpildi: yanıt boyu sınırı yüzünden ${[...dagilimdan, ...kararlardan].join(", ")}; sayılar kısalmadı. ${oneriler.join(". ")}`;
}

const kaynakSatiri = (kaynak: string, dustu: readonly (string | null)[], toplam: number | null): KaynakDurumuGirdisi => {
  const sebep = dustu.map(sebebi).find((x) => x !== null) ?? null;
  return sebep === null ? { kaynak, durum: "tamam", toplam } : { kaynak, durum: "erisilemedi", sebep, toplam: null };
};

/**
 * Konunun yanına yazılan mahkeme, daire adı ve «emsal karar» gibi sözler hiçbir kolda aranmaz (`karar_ara` ile aynı ayıklama): canlı arama bütün sözcükleri zorunlu tutar, süzgeç hepsini bir arada ister.
 * @throws GirdiHatasi konuda aranacak sözcük yoksa: hiçbir kol başlamadan.
 */
export async function karsiTezTara(ctx: FederasyonBaglami, sorgu: KarsiTezGirdisi): Promise<Zarf> {
  const ayiklama = sorgu.konu === undefined ? null : konuyuSadelestir(sorgu.konu.trim(), sorgu.daire);
  const g: KarsiTezGirdisi = ayiklama === null ? sorgu : { ...sorgu, konu: ayiklama.konu, daire: ayiklama.daire };
  const istek = aramaIstegi(g);
  const saat = saatAl(ctx);
  const basla = saat.simdi();
  const s: Soru = {
    ctx,
    g,
    konudanSuzgec: ayiklama?.suzgec ?? null,
    istek,
    konu: g.konu === undefined ? null : dislananlarsiz(g.konu.trim()),
    maddeler: [...new Map((g.maddeler ?? []).map(maddeYazimi).map((m) => [maddeAdi(m), m])).values()],
    ab: arsivAl(ctx),
    saat,
    sayac: new IstekSayaci(),
    kalan: () => basla + KARSI_TEZ_SURE_MS - YANIT_PAYI_MS - saat.simdi(),
  };
  const istendi = (b: KarsiTezBolumu): boolean => g.bolumler === undefined || g.bolumler.includes(b);
  // Yalnız madde sorulduysa karar listesi de dağılımın saydığı maddeleri ister: bölüm istenmese de sayılır.
  const dagilimSozu = istendi("dagilim") || (istendi("kararlar") && s.konu === null) ? dagilimaBak(s) : null;
  const [kararlar, okunanDagilim, istisna, doktrin] = await Promise.all([
    istendi("kararlar") ? kararlariTopla(s, dagilimSozu) : null,
    dagilimSozu,
    istendi("istisna") ? istisnalaraBak(s) : null,
    istendi("doktrin") ? doktrineBak(s) : null,
  ]);
  const dagilim = istendi("dagilim") ? okunanDagilim : null;

  const durum: KapsamDurumu = {
    ...(kararlar?.durum ?? {
      ...grupImleri(grupla([], 1)),
      sicakAday: 0,
      sicakElenen: 0,
      sicakDustu: null,
      elenen: 0,
      gosterilmeyen: null,
      anaBos: null,
      dislamaVar: false,
      tekSoz: false,
      konuTirnakli: false,
      konuKisa: false,
      kisaKonu: null,
      sorulanMahkeme: null,
      kararAraSuzgeci: null,
      mahkemeler: [],
      canliToplam: null,
      canliDonem: null,
      canliEksik: null,
      canliKunye: 0,
      mahkemeKunyeleri: null,
      canliDustu: null,
      arsivAramasi: false,
      arsivAramasiDustu: null,
      arsivDonemi: null,
      aranmayan: null,
      danistayArsivi: null,
      kuyrukEksik: false,
      sogukSonTarih: { yargitay: null, danistay: null },
      sonTarihDustu: { yargitay: null, danistay: null },
      sogukEslesen: 0,
      sogukElenen: 0,
      sogukDustu: null,
      liste: null,
      metinSiniri: false,
    }),
    dagilimdaBaskaTur: kararlar !== null && baskaTurSayildi(okunanDagilim?.bolum ?? null, kararlar.bolumler), // yanıta yazılmayan dağılım da görülmüştür
    dagilimIstendi: istendi("dagilim"),
    kararlarIstendi: kararlar !== null,
    konuVar: s.konu !== null,
    yalnizMadde: s.konu === null,
    istisnaBakildi: istisna?.bakildi === true,
  };
  const makaleArandi = doktrin !== null && ["tamam", "kismi", "bos"].includes(doktrin.bolum.durum);
  const suzgecSozu = s.konudanSuzgec === null || (kararlar === null && dagilim === null) ? [] : [konuSuzgeciCumlesi(s.konudanSuzgec)];
  const kapsam = [...kapsamCumleleri(durum), ...suzgecSozu, ...(kararlar?.kapsam ?? []), ...(dagilim?.kapsam ?? []), ...(makaleArandi ? ["Makaleler aylık depodaki başlıklarda arandı; özet ve tam metin aranmadı, her dergi depoda bulunmaz."] : [])];
  const soylenemeyen = [...soylenemeyenCumleleri(durum), ...(dagilim?.soylenemeyen ?? []), ...(makaleArandi ? ["Makale listesi yalnız künyedir: yazarın hangi görüşü savunduğunu göstermez."] : [])];

  const atif = doktrin?.bolum.veri?.makaleler.some((m) => m.kaynak === "openaire") === true ? [OPENAIRE_ATFI] : [];

  const yan = {
    dagilim: dagilim?.bolum ?? ISTENMEDI,
    istisnalar: istisna?.bolum ?? ISTENMEDI,
    doktrin: doktrin?.bolum ?? ISTENMEDI,
  };
  const sonucKur = (kademe: Kademe): KarsiTezSonucu => {
    const { olculmeyen_kararlar: olculmeyen, ...karardan }: KararIsi["bolumler"] = kararlar === null ? { sonuc_gruplari: ISTENMEDI, ust_kararlar: ISTENMEDI, canli: ISTENMEDI } : kademele(kararlar, kademe);
    return {
      tip: "karsi_tez",
      ...karardan,
      ...yan,
      dagilim: dagilimiKademele(yan.dagilim, kademe),
      ...(olculmeyen == null ? {} : { olculmeyen_kararlar: olculmeyen }), // bölümlerin sonunda
      kapsam,
      soylenemeyen,
      validity_signal: null,
      bayatlik: null,
      consensus_signal: null,
    };
  };

  const arsivDustu = [...(kararlar?.kaynaklar.arsiv.dustu ?? []), dagilim?.dustu ?? null, istisna?.dustu ?? null];
  const canliSebebi = sebebi(kararlar?.kaynaklar.canli.dustu ?? null);
  const satirlar = [
    ...(kararlar === null && dagilim?.soruldu !== true && istisna?.soruldu !== true ? [] : [kaynakSatiri("arsiv", arsivDustu, kararlar?.kaynaklar.arsiv.toplam ?? null)]),
    // İstek hiç gitmediyse (istenen yıllar gelmedi) kaynak için bir şey söylenmez.
    ...(kararlar === null || (canliSebebi === null && s.sayac.harcanan === 0) ? [] : [kaynakSatiri("bedesten", [kararlar.kaynaklar.canli.dustu], kararlar.kaynaklar.canli.toplam)]),
    ...(doktrin?.soruldu !== true ? [] : [kaynakSatiri("doktrin", [doktrin.dustu], doktrin.bolum.veri?.makaleler.length ?? null)]),
  ];
  const kaynaklarDurumu = satirlar.length > 0 ? satirlar : [kaynakSatiri("karsi_tez", [], null)];
  const istenenler = Object.values(kararlar === null ? yan : { ...kararlar.bolumler, ...yan }).filter((b) => b.durum !== "istenmedi");
  const dusenKaynak = kaynaklarDurumu.find((k) => k.durum === "erisilemedi");
  const hepsiDustu = dusenKaynak !== undefined && istenenler.every((b) => b.durum === "yapilamadi");
  // Sonuç yazılamayan zarfta da neye bakılamadığı, nedenleri ve kullanıcının kendisinin açacağı sayfalar kalır.
  const sonucsuzNotlar = hepsiDustu ? [...istenenler.flatMap((b) => b.neden ?? []), ...(yan.doktrin.veri?.arama_sayfalari ?? []).map((a) => `${a.ad}: ${a.link}`), ...kapsam, ...soylenemeyen] : [];

  const zarfla = (kademe: Kademe, ek: { uyari: string[]; notlar: string[] }): Zarf => {
    const sonuc = sonucKur(kademe);
    return zarfKur({
      ...(hepsiDustu ? { durum: "kaynak_erisilemedi", sebep: dusenKaynak.sebep ?? null, toplam: null } : { durum: "sonuc_var", toplam: 1, sonuclar: [sonuc] }),
      uyari: [...(kararlar?.uyarilar ?? []), ...(degisenVar(sonuc) ? ["underlying_norm_amended"] : []), ...ek.uyari],
      kaynaklarDurumu,
      sorgu: { ...sorgu },
      notlar: [...(ayiklama?.notlar ?? []), ...(kararlar?.notlar ?? []), ...atif, ...sonucsuzNotlar, ...ek.notlar],
      ihtiyat: true,
      simdi: saat.simdi(),
    });
  };
  let zarf = zarfla(KADEMELER[0], { uyari: [], notlar: [] });
  const bayt = (): number => new TextEncoder().encode(JSON.stringify(zarf)).length;
  let boy = bayt();
  // İki sınır birlikte: bayt hedefi ve istemcinin karakter sınırı (Türkçe metinde 60 KiB, 48.000 karakteri aşar).
  const sigar = (): boolean => boy <= YANIT_AZAMI_BAYT && JSON.stringify(zarf).length <= ARAC_YANITI_AZAMI;
  const kirpma = (kademe: Kademe): string => kirpmaNotu(kademe, g.boyut, kararlar?.bolumler.ust_kararlar.veri?.kararlar.length ?? 0, dagilimKirpmasi(yan.dagilim, kademe));
  for (const kademe of KADEMELER.slice(1)) {
    if (sigar()) break;
    zarf = zarfla(kademe, { uyari: ["yanit_kirpildi"], notlar: [kirpma(kademe)] });
    boy = bayt();
  }
  if (!sigar()) zarf = zarfla(KADEMELER.at(-1)!, { uyari: ["yanit_kirpildi", "yanit_hedefi_asildi"], notlar: [kirpma(KADEMELER.at(-1)!), "yanit_hedefi_asildi: yanıt en kısa hâliyle de boy sınırının üstünde kaldı"] });

  const listelenen = kararlar?.bolumler.canli.veri?.kunyeler ?? [];
  if (listelenen.length > 0) await butceyle(PAYSIZ, () => arkaPlanda(ctx, () => kunyeKaydet(ctx.env, listelenen), "onbellek_hatasi"), Math.max(0, Math.min(ONBELLEK_MS, s.kalan())), () => undefined); // `karar_getir` künyeyi önbellekten bulsun
  console.log(JSON.stringify({ zaman: istanbulZamani(saat.simdi()), olay: "karsi_tez_tara", sure_ms: saat.simdi() - basla, istek: s.sayac.harcanan, bayt: boy, ...kararlar?.sayilar }));
  return zarf;
}
