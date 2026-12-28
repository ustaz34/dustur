// Doktrin deposunda konu araması (tasarım 2026-12-23 §6.6): başlıkta, kök eşleştirmesiyle, bellekte. D1, vektör ve ağ kullanılmaz.
//
// En yeni aylık depo (`DEPO_ONEKI`) ve varsa ek depolar (OpenAIRE, `EK_DEPO_ONEKI`) R2'den okunur, tek kök → kayıt dizinine çevrilir ve isolate belleğinde bir saat tutulur. Konu günlüğe yazılmaz.

import type { ArsivBaglami } from "../arsiv/baglam";
import { ftsSorgusu, KOKLEYICI_SURUMU, kokMetin, normalMetin, SORGU_DURAK_SOZCUKLERI } from "../arsiv/normal";
import { DoktrinKunyesi, istanbulZamani, Tarih } from "../tipler";
import { depoEksikleri, sonDepoAnahtari, type DepoDurumu } from "./depo-durumu";
import { DOKTRIN_ONEKI, type DepoKaydi, type DoktrinDeposu, type EkDepo } from "./depo-tipi";
import { ayniMakaleKumeleri, type MakaleKumesi } from "./tekil";
import { ekDepoAnahtari, ekDepoOku, ekSuzgeci, OPENAIRE_DILIMLERI, OPENAIRE_KAYIT_AZAMI } from "./openaire";

/** `basarisiz` doluysa `makaleler` boştur ve boşluk «makale yok» demek değildir. `tekSozle`: sondaki kaç makale konunun yalnız tek nadir sözcüğüyle geldi ve o sözcükler; yoksa yazılmaz. `eksik`: deponun eksiğini ya da eskiliğini söyleyen söz; tam ve taze depoda yazılmaz. */
export type DoktrinAramasi = { makaleler: DoktrinKunyesi[]; depo_tarihi: string | null; basarisiz: "depo_yok" | "hata" | null; tekSozle?: { adet: number; sozler: string[] }; eksik?: string };

type BaslikSozcugu = { sozcuk: string; kok: string };
/**
 * `kokler`: başlığın kökleri, sözcük sırasıyla. `koktekiler`: kök → başlığında o kök geçen künyelerin sırası.
 * `sozcukler`: başlığın sözcükleri, aday oldukça dolar (hepsini baştan çıkarmak ilk aramayı ≈ 0,45 sn uzatıyordu).
 * `kumeler`: dergi ve yıl → künye sırası → aynı makalenin birleşik künyesi; o dergi ve yıldan künye seçildikçe dolar.
 */
type Dizin = { kunyeler: DoktrinKunyesi[]; kokler: string[]; koktekiler: Map<string, number[]>; sozcukler: (BaslikSozcugu[] | undefined)[]; tarih: string | null; durum: DepoDurumu; kumeler: Map<string, Map<number, MakaleKumesi<DoktrinKunyesi>>> };

const AZAMI_MAKALE = 5;
/** Konunun en çok bu kadar başlıkta ve deponun en çok bu payında geçen sözcüğü nadirdir: tek başına yeter («ziynet alacağı» ile «Ziynet Eşyalarının İadesi»). Pay, küçük depoda her sözcük nadir sayılmasın diyedir. */
const NADIR_KAYIT = 5;
const NADIR_PAY = 1 / 1000;
const ONBELLEK_MS = 3_600_000;
/** Ek depolardan biri okunamadıysa eksik dizin bu kadar tutulur. */
const EKSIK_ONBELLEK_MS = 300_000;
const DURAK: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);

// Yalnız bitmiş dizin tutulur, süren okumanın sözü değil: Workers'ta bir isteğin başlattığı G/Ç'yi başka istek bekleyemez.
let onbellek: { dizin: Dizin; okundu: number; omur: number } | null = null;

/** Yalnız testler için: bir testin deposu öbürüne sızmasın. */
export function doktrinOnbelleginiBosalt(): void {
  onbellek = null;
}

// --- depo -------------------------------------------------------------------------------------------------------

/** `ekler` en yeni dilimden eskiye sıralıdır. Ek kayıtlar burada da süzülür (`ekSuzgeci`): ana depo her ay yenilenir, ek dilim ondan eski olabilir. */
function dizinKur(depo: DoktrinDeposu, ekler: readonly (EkDepo & { dilim: string })[]): Dizin {
  if (depo.surum !== 1 || depo.kayitlar.length === 0) throw new Error("doktrin_deposu_gecersiz");
  // Köklemek pahalıdır: her sözcük bir kez köklenir.
  const koku = new Map<string, string>();
  const kokle = (sozcuk: string): string => {
    let k = koku.get(sozcuk);
    if (k === undefined) koku.set(sozcuk, (k = kokMetin(sozcuk)));
    return k;
  };
  /** Kökleyici değiştiyse depodaki kökler konununkilerle eşleşmez: o zaman ve kökü bozuk kayıtta başlıktan hesaplanır. Başlığı bozuk kayıt aranmaz, öbürleri aranır. */
  const kokSatiri = (surum: string, baslik: unknown, kok: unknown): string => {
    if (typeof baslik !== "string") return "";
    return surum === KOKLEYICI_SURUMU && typeof kok === "string" ? kok : normalMetin(baslik).split(" ").map(kokle).join(" ");
  };
  const koktekiler = new Map<string, number[]>();
  const kokler: string[] = [];
  const kunyeler: DoktrinKunyesi[] = [];
  const ekle = ({ kok: _kok, ...kunye }: DepoKaydi, satir: string): void => {
    const i = kunyeler.push(kunye) - 1;
    kokler.push(satir);
    for (const k of new Set(satir.split(" "))) {
      const sirasi = koktekiler.get(k);
      if (sirasi === undefined) koktekiler.set(k, [i]);
      else sirasi.push(i);
    }
  };
  for (const k of depo.kayitlar) ekle(k, kokSatiri(depo.kokleyici_surumu, k.baslik, k.kok));
  if (ekler.length > 0) {
    const suz = ekSuzgeci(kunyeler, kokler);
    const azami = kunyeler.length + OPENAIRE_KAYIT_AZAMI;
    let atilan = 0;
    for (const ek of ekler) {
      for (const k of ek.kayitlar) {
        const satir = kokSatiri(ek.kokleyici_surumu, k.baslik, k.kok);
        if (suz(k, satir) !== "yeni") continue;
        if (kunyeler.length < azami) ekle(k, satir);
        else atilan++;
      }
    }
    if (atilan > 0) console.log(JSON.stringify({ olay: "openaire_kayit_azami", alinan: OPENAIRE_KAYIT_AZAMI, atilan }));
  }
  const gunu = (d: Pick<DoktrinDeposu, "toplanma_tarihi">): string | null => Tarih.safeParse(String(d.toplanma_tarihi).slice(0, 10)).data ?? null;
  const tarih = gunu(depo);
  const dilimler = new Map(ekler.map((e) => [e.dilim, gunu(e) ?? ""]));
  return { kunyeler, kokler, koktekiler, sozcukler: [], kumeler: new Map(), tarih, durum: { tarih, eksikDergi: Array.isArray(depo.eksik_dergiler) ? depo.eksik_dergiler.length : null, dilimler } };
}

function baslikSozcukleri(d: Dizin, i: number): BaslikSozcugu[] {
  const hazir = d.sozcukler[i];
  if (hazir !== undefined) return hazir;
  const kokler = d.kokler[i]!.split(" ");
  return (d.sozcukler[i] = normalMetin(d.kunyeler[i]!.baslik).split(" ").map((sozcuk, j) => ({ sozcuk, kok: kokler[j] ?? "" })));
}

/** Varsa ek depolar, en yeni dilimden eskiye. Fırlatmaz: okunamayan dilimin yerinde `null` vardır, arama onsuz da yapılır. */
async function ekleriOku(kova: R2Bucket, varolan: readonly string[]): Promise<((EkDepo & { dilim: string }) | null)[]> {
  const okunacak = [...OPENAIRE_DILIMLERI].sort((a, b) => b.bit - a.bit).filter((d) => varolan.includes(ekDepoAnahtari(d)));
  return Promise.all(
    okunacak.map(async (d) => {
      try {
        const nesne = await kova.get(ekDepoAnahtari(d));
        if (nesne === null) throw new Error("openaire_deposu_yok"); // listelendikten sonra silinmiş
        return { ...(await ekDepoOku(nesne)), dilim: nesne.key };
      } catch (hata) {
        console.error(JSON.stringify({ olay: "openaire_deposu_okunamadi", dilim: d.ad, hata: hata instanceof Error ? hata.name : "bilinmeyen" }));
        return null;
      }
    }),
  );
}

/** Depo hiç yoksa `null`; okunamıyorsa ya da bozuksa fırlatır (hata önbelleğe alınmaz). */
async function dizinAl(ab: ArsivBaglami): Promise<Dizin | null> {
  const simdi = ab.saat().getTime();
  if (onbellek !== null && simdi - onbellek.okundu < onbellek.omur) return onbellek.dizin;
  // Süresi dolan dizin yenisi okunmadan bırakılır: ikisi birden bellekte durmaz. Bedeli: R2 o anda okunamazsa eldeki eski dizinle yanıt verilmez, arama «hata» der.
  onbellek = null;
  const kova = ab.env.ARSIV_PAKET;
  const varolan = (await kova.list({ prefix: DOKTRIN_ONEKI })).objects.map((o) => o.key);
  const anahtar = sonDepoAnahtari(varolan);
  if (anahtar === undefined) return null;
  const ekSozu = ekleriOku(kova, varolan); // ana depoyla yan yana okunur; fırlatmaz
  const nesne = await kova.get(anahtar);
  if (nesne === null) throw new Error("doktrin_deposu_okunamadi"); // listelendikten sonra silinmiş
  const depo = await new Response(nesne.body.pipeThrough(new DecompressionStream("gzip"))).json<DoktrinDeposu>();
  const ekler = await ekSozu;
  const okunan = ekler.filter((e) => e !== null);
  const dizin = dizinKur(depo, okunan);
  onbellek = { dizin, okundu: simdi, omur: okunan.length === ekler.length ? ONBELLEK_MS : EKSIK_ONBELLEK_MS };
  return dizin;
}

/**
 * `i`. künyenin ait olduğu makale (`tekil.ts`). Depo ayda bir yazıldığı için ölçü aramada da uygulanır; dizin kurulurken bütün depoya uygulamak ilk aramayı ≈ 0,2 sn uzatıyordu.
 * Sözleşmeye uymayan künye kümeye girmez: `undefined`.
 */
function makaleKumesi(d: Dizin, i: number): MakaleKumesi<DoktrinKunyesi> | undefined {
  const { dergi, yil } = d.kunyeler[i]!;
  const anahtar = JSON.stringify([dergi, yil]);
  let obek = d.kumeler.get(anahtar);
  if (obek === undefined) {
    const siralar: number[] = [];
    const uyanlar: DoktrinKunyesi[] = [];
    d.kunyeler.forEach((k, j) => {
      if (k.dergi !== dergi || k.yil !== yil) return;
      const kunye = DoktrinKunyesi.safeParse(k);
      if (!kunye.success) return;
      siralar.push(j);
      uyanlar.push(kunye.data);
    });
    d.kumeler.set(anahtar, (obek = new Map()));
    for (const { kunye, sira } of ayniMakaleKumeleri(uyanlar)) {
      const kume = { kunye, sira: sira.map((s) => siralar[s]!) };
      for (const j of kume.sira) obek.set(j, kume);
    }
  }
  return obek.get(i);
}

// --- konu -------------------------------------------------------------------------------------------------------

/** Konunun bir sözcüğü. Başlıkta köklerinden biri ya da biçimlerinden biri (aynen) geçiyorsa eşleşir. */
type Terim = { kokler: Set<string>; bicimler: Set<string> };

// Hukuk başlıklarının çoğunda geçen, konuyu anlatmayan sözcükler: puana girer, eşleşme sayısına girmez («Türk hukukunda drone uçuşu», «Türk Hukukunda …» başlıklarının hepsini getirirdi). Liste elle tutulur.
/** Çekimleriyle yaygın adlar. */
const YAYGIN_ADLAR = ["türk", "hukuk", "hukuki", "kanun", "yargıtay", "danıştay", "karar", "değerlendirme", "inceleme"];
/** Yalnız yazıldığı gibi yaygın kalıplar. Kökleri anlamlı sözcüklerle ortaktır: `dair` ile `daire`, `nedir` ile `neden`, `hakkında` ile `hakkın`. */
const YAYGIN_KALIPLAR: ReadonlySet<string> = new Set(["hakkında", "üzerine", "ilişkin", "dair", "göre", "açısından", "bakımından", "ışığında", "kapsamında", "nedir", "konusunda", "ilgili", "yönünden", "hakkındaki"]);
/** `govde`: adın son harfi düşmüş hâli; bununla başlamayan sözcük aynı köke inse de o ad değildir (`kan` ile `kanun`). İlk aramada kurulur. */
let yayginAdlar: (Terim & { govde: string })[] | undefined;

/**
 * Kökleyici bir sözcüğün çekimlerini tek köke indirmez (`sözleşmesi` → `sözleşmes`, `sözleşmelerinde` → `sözleşme`); yalnız kök karşılaştırılsa «kira sözleşmesi» konusu «Kira Sözleşmelerinde …» başlığını kaçırırdı.
 * Öbür kökler ve kökü başka sözcükle ortak olan biçimler karar aramasındaki kuraldan (`ftsSorgusu`) alınır. Aranacak harf ya da rakam yoksa `null`.
 */
function terimKur(sozcuk: string): Terim | null {
  const { ifade } = ftsSorgusu(sozcuk);
  if (ifade === null) return null;
  const sutundakiler = (sutun: "kok" | "normal"): Set<string> => new Set([...ifade.matchAll(new RegExp(`${sutun}:"([^"]+)"`, "g"))].map((m) => m[1]!));
  const kokler = sutundakiler("kok");
  if (kokler.size === 0) throw new Error("doktrin_sorgu_bicimi"); // `ftsSorgusu`nun yazımı değişmiş: boş sonuç «makale yok» diye okunurdu
  return { kokler, bicimler: sutundakiler("normal") };
}

const terimdeVar = (t: Terim, sozcuk: string): boolean => t.kokler.has(kokMetin(sozcuk)) || t.bicimler.has(sozcuk);

function konuTerimleri(konu: string): (Terim & { yaygin: boolean })[] {
  yayginAdlar ??= YAYGIN_ADLAR.map((ad) => ({ ...terimKur(ad)!, govde: ad.slice(0, -1) }));
  const adlar = yayginAdlar;
  const terimler: (Terim & { yaygin: boolean })[] = [];
  const sozcukler = normalMetin(konu).split(" ");
  // `IHALE`, `Ihale`: konuda `İ` hiç yoksa büyük `I`, `i` de olabilir. İki okunuşun ayrıldığı harf `I` olarak verilir, kalan okunuşları (`KISMI` → `kısmi`) `ftsSorgusu` çıkarır.
  const noktali = konu.includes("İ") ? sozcukler : normalMetin(konu.replace(/I/g, "i")).split(" ");
  sozcukler.forEach((sozcuk, s) => {
    const obur = noktali.length === sozcukler.length && noktali[s]!.length === sozcuk.length ? noktali[s]! : sozcuk;
    const okunuslar = [sozcuk, obur];
    if (okunuslar.some((o) => DURAK.has(o) || terimler.some((t) => terimdeVar(t, o)))) return; // aynı sözcüğün başka çekimi ikinci terim sayılmaz
    const terim = terimKur(sozcuk.replace(/ı/g, (c, yer: number) => (obur[yer] === "i" ? "I" : c)));
    if (terim === null) return;
    terimler.push({ ...terim, yaygin: okunuslar.some((o) => YAYGIN_KALIPLAR.has(o) || adlar.some((ad) => o.startsWith(ad.govde) && terimdeVar(ad, o))) });
  });
  return terimler;
}

// --- eşleştirme -------------------------------------------------------------------------------------------------

/**
 * Puan, eşleşen terimlerin nadirliğinin toplamıdır; eşitlikte ana deponun künyesi ek künyeden, sonra yeni yıl eskiden öndedir (dergileri elle seçilmiştir; ek künyeler onları listeden düşürmesin). Konuda birden çok anlamlı terim varsa en az ikisi, başlığın ayrı sözcükleriyle karşılanmalıdır
 * (`hâkimin takdir hakkı` ile «Hak Arama Özgürlüğü»: `hak` ikisine de uyar ama tek sözcüktür). Yalnız yaygın sözcükten oluşan konuda onlar sayılır. Çok nadir sözcük (`NADIR_KAYIT`; yaygın söz ve sayı değil)
 * tek başına yeter, ama iki sözcüğü tutan başlıkların ardına yazılır.
 */
function makaleleriBul(dizin: Dizin, konu: string, azami: number): Pick<DoktrinAramasi, "makaleler" | "tekSozle"> {
  const { kunyeler, koktekiler } = dizin;
  const terimler = konuTerimleri(konu);
  const anlamliVar = terimler.some((t) => !t.yaygin);
  const sayilanlar = terimler.filter((t) => !(anlamliVar && t.yaygin));
  const adaylar = new Map<number, { puan: number; terim: number; sozcukler: Set<string>; nadir: string | null }>();
  for (const t of terimler) {
    const kayitlar = new Map<number, string[]>();
    const adayKokler = new Set([...t.kokler, ...[...t.bicimler].map((b) => kokMetin(b))]);
    for (const i of new Set([...adayKokler].flatMap((k) => koktekiler.get(k) ?? []))) {
      const uyanlar = baslikSozcukleri(dizin, i).filter((s) => t.kokler.has(s.kok) || t.bicimler.has(s.sozcuk));
      if (uyanlar.length > 0) kayitlar.set(i, uyanlar.map((s) => s.sozcuk));
    }
    const nadirlik = Math.log(1 + kunyeler.length / kayitlar.size);
    const nadir = !t.yaygin && kayitlar.size <= Math.min(NADIR_KAYIT, kunyeler.length * NADIR_PAY) && ![...t.kokler].some((k) => /\p{N}/u.test(k));
    for (const [i, bulunan] of kayitlar) {
      let aday = adaylar.get(i);
      if (aday === undefined) adaylar.set(i, (aday = { puan: 0, terim: 0, sozcukler: new Set(), nadir: null }));
      aday.puan += nadirlik;
      if (nadir) aday.nadir ??= bulunan[0]!;
      if (!sayilanlar.includes(t)) continue;
      aday.terim++;
      for (const sozcuk of bulunan) aday.sozcukler.add(sozcuk);
    }
  }
  const esik = Math.min(2, sayilanlar.length);
  const tutar = (a: { terim: number; sozcukler: Set<string> }): boolean => Math.min(a.terim, a.sozcukler.size) >= esik;
  const yil = (i: number): number => kunyeler[i]!.yil ?? 0;
  const ek = (i: number): number => (kunyeler[i]!.kaynak === "openaire" ? 1 : 0);
  const sirali = [...adaylar].filter(([, a]) => a.nadir !== null || tutar(a)).sort(([i, a], [j, b]) => Number(tutar(b)) - Number(tutar(a)) || b.puan - a.puan || ek(i) - ek(j) || yil(j) - yil(i) || i - j);
  const sinir = Math.min(azami, AZAMI_MAKALE);
  const makaleler: DoktrinKunyesi[] = [];
  const tekler: string[] = [];
  const verilen = new Set<MakaleKumesi<DoktrinKunyesi>>(); // aynı makale listede bir kez: ilk (en yüksek puanlı) künyesinin yerinde
  let elenen = 0;
  for (const [i, aday] of sirali) {
    if (!(makaleler.length < sinir)) break;
    const kume = makaleKumesi(dizin, i); // sözleşmeye uymayan tek kayıt (ör. http linki) bütün yanıtı düşürmesin
    if (kume === undefined) elenen++;
    else if (!verilen.has(kume)) {
      verilen.add(kume);
      makaleler.push(kume.kunye);
      if (!tutar(aday)) tekler.push(aday.nadir!);
    }
  }
  if (elenen > 0 && makaleler.length === 0) throw new Error("doktrin_kayitlari_gecersiz"); // eşleşen makale var ama verilemiyor: boş liste «makale yok» derdi
  return { makaleler, ...(tekler.length > 0 && { tekSozle: { adet: tekler.length, sozler: [...new Set(tekler)] } }) };
}

/** Asla fırlatmaz. `azami` en çok 5'tir. */
export async function doktrinAra(ab: ArsivBaglami, konu: string, azami: number = AZAMI_MAKALE): Promise<DoktrinAramasi> {
  try {
    const dizin = await dizinAl(ab);
    if (dizin === null) return { makaleler: [], depo_tarihi: null, basarisiz: "depo_yok" };
    const eksikler = depoEksikleri(dizin.durum, istanbulZamani(ab.saat()).slice(0, 10));
    return { ...makaleleriBul(dizin, konu, azami), depo_tarihi: dizin.tarih, basarisiz: null, ...(eksikler.length > 0 && { eksik: `makale deposu eksik: ${eksikler.join(", ")}` }) };
  } catch (hata) {
    // Yalnız hatanın türü yazılır: iletisi depo metninden parça taşıyabilir (`JSON.parse`).
    console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "doktrin_arama_hatasi", hata: hata instanceof Error ? hata.name : "bilinmeyen" }));
    return { makaleler: [], depo_tarihi: null, basarisiz: "hata" };
  }
}

// --- arama sayfaları --------------------------------------------------------------------------------------------

/** Kullanıcının kendisinin açacağı arama sayfaları (DergiPark, YÖK Tez): bu sunucu onlara istek atmaz. */
export function doktrinAramaSayfalari(konu: string): { ad: string; link: string }[] {
  // Eşsiz vekil `encodeURIComponent`i fırlatır, atılır. Kesme işareti ve parantez kodlanmadan kalır ve markdown linkini bozar, ayrıca kodlanır.
  const sorgu = encodeURIComponent(konu.replace(/\p{Surrogate}/gu, "").trim()).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return [
    { ad: "DergiPark makale araması", link: `https://dergipark.org.tr/tr/search?q=${sorgu}` },
    { ad: "YÖK Ulusal Tez Merkezi (konuyu orada yazın)", link: "https://tez.yok.gov.tr/UlusalTezMerkezi/" }, // araması form gönderimidir, linke konu yazılamaz
  ];
}
