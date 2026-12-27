// OpenAIRE Graph künyeleri (tasarım 2026-12-24 §3 (c); künye CC BY, atıf ister): yanıtın ayrıştırılması, yıl dilimleri ve ek deponun okunması. Toplayan `openaire-topla.ts`, arayan `ara.ts`tir.
//
// Yanıt makale özetini (`descriptions`) ve anahtar sözcükleri HER ZAMAN taşır. Ayrıştırıcı izin listesiyle çalışır: yalnız aşağıda adı geçen alanlar okunur, özet hiçbir değişkene alınmaz.

import { nesneMi, tamSayiMi } from "../kaynak/ortak";
import type { DoktrinKunyesi } from "../tipler";
import { dizi, doiCoz, duzMetin, httpsAdresi, kapakKaydiMi, sozcukler, yilCoz, type Sayfa } from "./crossref";
import { EK_DEPO_ONEKI, type EkDepo } from "./depo-tipi";
import { dergiler } from "./dergiler";

// --- dilimler --------------------------------------------------------------------------------------------------

/** Yayın yılı aralığı, iki ucu dâhil. `ad` nesnenin adına girer. */
export type OpenaireDilimi = { ad: string; bas: number; bit: number };
const dilim = (bas: number, bit: number): OpenaireDilimi => ({ ad: `${bas}-${bit}`, bas, bit });

/**
 * Yeniden eskiye, boşluksuz; ilk dilim açık uçludur, başlamadan istenmez (`openaire-topla.ts`). Her yılbaşında bir dilim ayrılır (2028'e girerken `dilim(2028, 2099), dilim(2027, 2027)`). 25 Aralık 2026'da ölçüldü: 2024 yılı 1.758 kayıt (18 istek, sayfası ≈ 1 sn ve 0,7 MB), bütün sorgu 19.665. Öbür yıllar ölçülmedi: dilime en çok
 * 4.000 kayıt sığar, aşan dilim yazılmaz ve günlükte `buyuk_dilim` nedeniyle görünür. Sayıları 20'yi geçmemeli: aylık toplama ayın 8'ine kalabilir, geriye en az 20 gece kalır.
 * Sınırı değişen dilimin eski nesnesi okunmaz ama R2'de kalır.
 */
export const YIL_DILIMLERI: readonly OpenaireDilimi[] = [
  dilim(2027, 2099), dilim(2026, 2026), dilim(2025, 2025), dilim(2024, 2024), dilim(2023, 2023), dilim(2022, 2022), dilim(2021, 2021), dilim(2020, 2020),
  dilim(2019, 2019), dilim(2018, 2018), dilim(2017, 2017), dilim(2015, 2016), dilim(2012, 2014), dilim(2007, 2011), dilim(1900, 2006),
];

/** AÇIK. Kapatmak yalnız bu satırdır: `YIL_DILIMLERI` yerine `[]`. Boşken istek gitmez, ek depo okunmaz. */
export const OPENAIRE_DILIMLERI: readonly OpenaireDilimi[] = YIL_DILIMLERI;

/** Aramanın belleğe aldığı en çok ek künye; aşılırsa en eski yıllar düşer (30.000 künye ≈ 69 MB, Worker sınırı 128 MB). */
export const OPENAIRE_KAYIT_AZAMI = 12_000;

// --- ek depo ---------------------------------------------------------------------------------------------------

export const ekDepoAnahtari = (d: OpenaireDilimi): string => `${EK_DEPO_ONEKI}${d.ad}.json.gz`;

/** @throws nesne açılamıyorsa ya da biçimi başkaysa. */
export async function ekDepoOku(nesne: Pick<R2ObjectBody, "body">): Promise<EkDepo> {
  const depo = await new Response(nesne.body.pipeThrough(new DecompressionStream("gzip"))).json<EkDepo>();
  if (!nesneMi(depo) || depo.surum !== 1 || !Array.isArray(depo.kayitlar) || !depo.kayitlar.every(nesneMi)) throw new Error("openaire_deposu_gecersiz");
  return depo;
}

type SuzulenKunye = Pick<DoktrinKunyesi, "doi" | "link" | "yil" | "dergi">;
export type EkSuzgeci = (k: SuzulenKunye, kok: string) => "yeni" | "yinelenen" | "yili_depoda";

/**
 * Ek künyelerden alınacak olanları seçer; sırayla sorulur, gördüğünü hatırlar. `ana` ana deponun künyeleri, `kokler` onların başlık kökleridir (noktalama ve harf büyüklüğü ayırmaz).
 * - `yinelenen`: ana depoda ya da önceki eklerde var. Ölçü DOI (yoksa link ve başlık birlikte) ya da başlık + yıldır. Aynı yılın iki «Karar İncelemesi» bu yüzden tek kayda iner.
 * - `yili_depoda`: DOI'siz ve ana depoda aynı derginin aynı ya da komşu yılı var. O makale büyük olasılıkla ana depodadır ama tanınamaz: başlığın iki dilinden yalnız biri yazılmış ya da yıl bir
 *   kaymış olabilir. Bedeli: ana depoda gerçekten bulunmayan DOI'siz makale de düşer; ek kaynakta yinelenen künyeden iyidir. Dergiler adla karşılaştırılır, iki kaynak da listedeki adı (`dergiler`) yazar.
 */
export function ekSuzgeci(ana: readonly SuzulenKunye[], kokler: readonly string[]): EkSuzgeci {
  const gorulen = new Set<string>();
  const dergiler = new Set<string>();
  const anahtarlari = ({ doi, link, yil }: SuzulenKunye, kok: string): [string, string] => [typeof doi === "string" ? `d:${doi.toLowerCase()}` : `l:${link} ${kok}`, `b:${yil} ${kok}`];
  ana.forEach((k, i) => {
    for (const a of anahtarlari(k, kokler[i]!)) gorulen.add(a);
    dergiler.add(k.dergi).add(`${k.dergi} ${k.yil}`);
  });
  return (k, kok) => {
    const anahtarlar = anahtarlari(k, kok);
    if (anahtarlar.some((a) => gorulen.has(a))) {
      for (const a of anahtarlar) gorulen.add(a);
      return "yinelenen";
    }
    const { doi, dergi, yil } = k;
    if (typeof doi !== "string" && (yil === null ? dergiler.has(dergi) : [yil - 1, yil, yil + 1].some((y) => dergiler.has(`${dergi} ${y}`)))) return "yili_depoda"; // hatırlanmaz: DOI'li eşi gelirse alınsın
    for (const a of anahtarlar) gorulen.add(a);
    return "yeni";
  };
}

// --- dergi -----------------------------------------------------------------------------------------------------

/** Karşılaştırma biçimi: küçük harf, şapkasız ve noktasız (`Hukûkî` → `hukuki`, `YARGI` → `yargi`), sözcükler tek boşlukla. */
const dergiSade = (ad: string): string => sozcukler(ad.normalize("NFD").replace(/\p{M}+/gu, "")).join(" ");

/** Ana listedeki dergiler: ISSN ya da yalın ad → listedeki ad. */
let listedekiler: ReadonlyMap<string, string> | undefined;
const listedekiAdi = (anahtar: string): string | undefined => (listedekiler ??= new Map(dergiler().flatMap((d) => [...d.issn, dergiSade(d.ad)].map((a) => [a, d.ad] as const)))).get(anahtar);

/** Sözcük başları; kısa olanlar bütün sözcük ister (`barok`, `lawn`) ve `Cezayir` ceza değildir. `bar` İngilizce baro, `tbb` Türkiye Barolar Birliği'dir. */
const HUKUK_SOZU = /(?:^| )(?:hukuk|adalet|yargi|mahkeme|danistay|anayasa|ceza(?!yir)|kriminoloji|crimin|legal|jurid|juris|kisisel veri|(?:laws?|lawyers?|droits?|bar|tbb|baro(?:su|sunun|lar[a-z]*)?)(?= |$))/;
/** İslam hukuku dergileri fıkıh inceler, yürürlükteki hukuku değil: ana listeye de bu gerekçeyle alınmadılar (tasarım 2026-12-23 §6.6). */
const ILAHIYAT_SOZU = /(?:^| )(?:ilahiyat|islam|fikih)/;

/**
 * Adına göre hukuk dergisi mi. `search=hukuk` özeti ve anahtar sözcükleri de arar, sağlık ve ilahiyat dergilerini de getirir; süzülmeseler «iş kazası» gibi konularda hukuk makalelerinin yerini alırlardı.
 * Bedeli: hukuk dışı adlı dergide yayımlanmış hukuk makalesi de alınmaz.
 */
export function hukukDergisiMi(ad: string): boolean {
  const yalin = dergiSade(ad);
  return HUKUK_SOZU.test(yalin) && !ILAHIYAT_SOZU.test(yalin);
}

// --- yanıt -----------------------------------------------------------------------------------------------------

const DERGI_SOZU = /(?:^| )dergi(?!park)|mecmua|law review|journal/;
/** Örnekteki en uzun dergi adı 77 karakter. */
const DERGI_ADI_AZAMI = 120;

/** Metindeki dergi adı olabilecek parçalar (`;` ile ayrılmış). Rakamlı parça cilt ve sayı bilgisi ya da yazar adı taşıyan kaynakça satırıdır, çok uzunu cümledir. */
const adParcalari = (ham: unknown): string[] => (duzMetin(ham)?.split(";") ?? []).map((p) => p.trim()).filter((p) => p !== "" && p.length <= DERGI_ADI_AZAMI && !/[0-9]/.test(p));
const dergiSozluler = (ham: unknown): string[] => adParcalari(ham).filter((p) => DERGI_SOZU.test(dergiSade(p)));

/**
 * `container`da yoksa `sources`taki, o da yoksa yayıncıdaki dergi adı. Arşivin adı (`hostedBy`, `collectedFrom`) dergi değildir, okunmaz.
 * ISSN'i ya da adı ana listede olan dergi listedeki adıyla yazılır: aynı derginin iki kaynaktaki künyeleri karşılaştırılabilsin.
 */
function dergiCoz(m: Record<string, unknown>): string | null {
  const kap = nesneMi(m.container) ? m.container : {};
  const kaynaklar = dizi(m.sources);
  const ad = [...adParcalari(kap.name), ...kaynaklar.flatMap(dergiSozluler), ...dergiSozluler(m.publisher)][0] ?? null;
  const issnler = [kap.issnPrinted, kap.issnOnline, kap.issnLinking, ...kaynaklar].flatMap((i) => (typeof i === "string" ? [i.trim().toUpperCase()] : []));
  return [...issnler, ...(ad === null ? [] : [dergiSade(ad)])].map(listedekiAdi).find((l) => l !== undefined) ?? ad;
}

/** Bu türden kimlikler; önce kaydın kendisininkiler, sonra örneklerininkiler (`alternateIdentifiers`: arşivin bildirdiği). */
const kimlikler = (m: Record<string, unknown>, ornekler: readonly Record<string, unknown>[], tur: string): string[] =>
  [m.pids, ...ornekler.map((o) => o.pids), ...ornekler.map((o) => o.alternateIdentifiers)].flatMap(dizi).flatMap((k) => (nesneMi(k) && k.scheme === tur && typeof k.value === "string" ? [k.value.trim()] : []));

/** Kaydı arşive yükleyen istediği adresi yazabilir: DOI'siz ve tutamaçsız bağlantı ancak bu yerlerden alınır (örnekteki 105 kaydın ve 27 Aralık 2026 diliminin 114 kaydının hepsi bunlardaydı). `izlik.org`: DergiPark'ın kalıcı makale numarası. */
const LINK_YERI = /^(?:dergipark\.org\.tr|doaj\.org|doi\.org|hdl\.handle\.net|izlik\.org|(?:[a-z0-9-]+\.)+edu\.tr)$/;
/** DOI, yoksa tutamaç (hdl.handle.net), yoksa kaydın tanınan yerdeki ilk `https` adresi (ör. DergiPark'taki DOI'siz makale). */
function linkCoz(m: Record<string, unknown>, ornekler: readonly Record<string, unknown>[]): { doi: string | null; link: string } | null {
  const doi = kimlikler(m, ornekler, "doi").map(doiCoz).find((d) => d !== null);
  if (doi !== undefined) return doi;
  const tutamac = kimlikler(m, ornekler, "handle").find((t) => /^[0-9.]+\/[^\s?#%]+$/.test(t));
  const adresler = tutamac === undefined ? ornekler.flatMap((o) => dizi(o.urls)) : [`https://hdl.handle.net/${tutamac}`];
  const link = adresler.map(httpsAdresi).find((a): a is string => a !== null && LINK_YERI.test(new URL(a).hostname));
  return link === undefined ? null : { doi: null, link };
}

/** Creative Commons lisansının kısa adı (`CC BY-NC-ND`, adresten sürümüyle); erişim durumu («Open Access») lisans değildir. */
function lisansCoz(ham: unknown): string | null {
  if (typeof ham !== "string") return null;
  const m = /^(?:https?:\/\/creativecommons\.org\/licenses\/|CC[ -])(BY(?:[ -]NC)?(?:[ -](?:ND|SA))?)(?:\/([0-9.]+)\/?)?$/i.exec(ham.trim());
  return m === null ? null : `CC ${m[1]!.toUpperCase().replace(/ /g, "-")}${m[2] === undefined ? "" : ` ${m[2]}`}`;
}

/** Kişinin adı, yanına yazılmış e-posta adresi atılarak; harf kalmıyorsa `null`. */
function kisiAdi(ham: unknown): string | null {
  const ad = duzMetin(ham)?.replace(/[([<]?(?:e-?(?:posta|mail)\s*:?\s*)?[^\s()<>[\],;:]*@[^\s()<>[\],;]*[)\]>]?/gi, "").replace(/\s+/g, " ").replace(/[\s,;]+$/, "").trim();
  return ad !== undefined && /\p{L}/u.test(ad) ? ad : null;
}

/** «Ad Soyad» (öbür iki kaynaktaki yazım). `fullName` kimi kayıtta «Soyad, Ad»dır. */
function yazarCoz(ham: unknown): string[] {
  if (!nesneMi(ham)) return [];
  const [ad, soyad] = [kisiAdi(ham.name), kisiAdi(ham.surname)];
  const tam = ad !== null && soyad !== null ? `${ad} ${soyad}` : kisiAdi(ham.fullName)?.replace(/^([^,]+), ([^,]+)$/, "$2 $1");
  return tam === undefined ? [] : [tam];
}

/** Örnekteki en uzun başlık 225 karakter. Başlık yanıta olduğu gibi girer; uzunu başlık değil, ajana yazılmış metin olabilir. */
const BASLIK_AZAMI = 300;

/**
 * Alınmayan kayıtların sayısı, ilk engele göre: tez ve kitap gibi kayıt; dergisinin adı okunamayan makale; hukuk dışı dergi; başlığı olmayan, `BASLIK_AZAMI`yi aşan ya da kapak kaydı; `https` bağlantısı kurulamayan ya da bağlantısı tanınmayan yerde olan makale.
 * `kayitlar` ile toplamı `gelen`dir: hiçbir kayıt sayılmadan düşmez.
 */
export type Atilan = { makale_degil: number; dergisiz: number; hukuk_disi: number; basliksiz: number; linksiz: number };
export const atilanSifir = (): Atilan => ({ makale_degil: 0, dergisiz: 0, hukuk_disi: 0, basliksiz: 0, linksiz: 0 });

/** `sonraki` yanıttaki imleçtir. `kimlikler` sayfadaki bütün ham kayıtların kimliğidir (alınmayanlar dâhil): ilerleme onunla sayılır, saklanmaz ve yazılmaz. */
export type OpenaireSayfasi = Sayfa & { sonraki: string | null; kimlikler: string[]; atilan: Atilan };

/**
 * Bir sayfa OpenAIRE yanıtı.
 * @throws `Error("openaire_yaniti_bozuk")` yanıt beklenen biçimde değilse (ileti sabittir, içerik taşımaz).
 */
export function openaireAyristir(yanit: unknown): OpenaireSayfasi {
  const ust = nesneMi(yanit) ? yanit.header : null;
  if (!nesneMi(yanit) || !nesneMi(ust) || !Array.isArray(yanit.results) || !tamSayiMi(ust.numFound)) throw new Error("openaire_yaniti_bozuk");
  const s: OpenaireSayfasi = { kayitlar: [], gelen: yanit.results.length, toplam: ust.numFound, sonraki: typeof ust.nextCursor === "string" && ust.nextCursor !== "" ? ust.nextCursor : null, kimlikler: [], atilan: atilanSifir() };
  for (const ham of yanit.results as unknown[]) {
    const m = nesneMi(ham) ? ham : {};
    s.kimlikler.push(typeof m.id === "string" ? m.id : JSON.stringify([m.mainTitle, m.publicationDate, m.pids]));
    const ornekler = dizi(m.instances).filter(nesneMi);
    if (!ornekler.some((o) => o.type === "Article")) {
      s.atilan.makale_degil++;
      continue;
    }
    const dergi = dergiCoz(m);
    if (dergi === null || !hukukDergisiMi(dergi)) {
      s.atilan[dergi === null ? "dergisiz" : "hukuk_disi"]++;
      continue;
    }
    const baslik = duzMetin(m.mainTitle);
    if (baslik === null || baslik.length > BASLIK_AZAMI || kapakKaydiMi(baslik, dergi)) {
      s.atilan.basliksiz++;
      continue;
    }
    const link = linkCoz(m, ornekler);
    if (link === null) {
      s.atilan.linksiz++;
      continue;
    }
    const kap = nesneMi(m.container) ? m.container : {};
    s.kayitlar.push({
      baslik,
      yazarlar: dizi(m.authors).flatMap(yazarCoz),
      dergi,
      yil: yilCoz(typeof m.publicationDate === "string" ? m.publicationDate.slice(0, 4) : null),
      cilt: duzMetin(kap.vol),
      sayi: duzMetin(kap.iss),
      doi: link.doi,
      link: link.link,
      lisans: ornekler.map((o) => lisansCoz(o.license)).find((l) => l !== null) ?? null,
      kaynak: "openaire",
    });
  }
  return s;
}
