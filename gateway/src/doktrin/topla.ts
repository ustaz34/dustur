// Doktrin künyelerinin aylık toplanması (Crossref, DOAJ; tasarım 2026-12-23 §6.6). Kapının `DOKTRIN_CRONU` işi her gece çağırır (`zamanlanmis.ts`).
//
// AKIŞ (`doktrinDeposunuTazele`)
//   1) Bu ayın (İstanbul takvimi) nesnesi varsa tek R2 yoklamasıyla döner. R2 kotasında yer yoksa hiç istek atılmaz.
//   2) Crossref'in bütün ISSN'leri TEK imleçli sorguda okunur, kayıtlar dergilerine `ISSN` alanıyla bağlanır. DOAJ dergi dergi sorulur. Aynı anda tek istek, istekler arası en az 1 sn, yönlendirme
//      izlenmez. Geçici hata (429, 5xx, ağ, süre) DOAJ'da bir kez, Crossref'te sayfa başına iki kez yinelenir; kaynağın `Retry-After`'ı beklenir.
//      Dergi başına Crossref sorgusu 25 Aralık 2026'da canlıda süreye sığmadı (62 ISSN; aynı kodun yerel koşusunda yanıtın ortancası 13 sn). Tek sorgu aynı gün yerelde 10.390 kaydı 11 sayfada,
//      132 saniyede verdi (`docs/olcum/2026-12-23-doktrin-sayimi.md`).
//   3) Düşen derginin önceki aydaki kayıtları taşınır ve adı `eksik_dergiler`e yazılır. Yanıt gelse de önceki aydan belirgin az kayıt getiren dergi (DOAJ'da aynı kayıtları yineleyen de) düşmüş
//      sayılır. Azalma ertesi ay da sürüyorsa kabul edilir: kaynağın kalıcı küçülmesi eski kayıtları sonsuza dek taşıtmaz.
//   4) Şu dört durumda HİÇBİR ŞEY yazılmaz (`yetersiz`); eski depo geçerli kalır, ertesi gece baştan denenir, ara durum tutulmaz:
//        - Crossref sorgusu düştü: bir sayfası alınamadı ya da bozuk geldi, ya da liste bildirilen toplamın binde birinden çok eksikle bitti. Hangi derginin eksik kaldığı bilinemez;
//        - Crossref 10 dakikada bitmedi;
//        - Crossref (ana kaynak) girdilerinin onda birinden çoğunun hiç kaydı yok (azalma sayılmaz: eski kayıtlar taşındığı için kayıp yoktur);
//        - önceki depoda kaydı bulunmayan bir dergi ilk kez düştü ve ayın ilk haftasındayız. Haftadan sonra yazılır: kalıcı kapanan bir dergi depoyu hep engellememeli.
//      DOAJ (ek kaynak) tümüyle kapalı olsa ya da süre onun sırasında dolsa da Crossref'le depo yazılır.
//   5) Aynı DOI tek kayıttır (Crossref kalır, eksik lisansı DOAJ'dan tamamlanır).
//   6) Yazım `r2_bayt` kotasına bağlıdır; ÖNCE yeni nesne yazılır, SONRA eskiler silinir ve yerleri iade edilir.
//
// Makale özeti hiçbir adımda tutulmaz. Günlük satırları yalnız sabit ad, ISSN ve sayı taşır: başlık, yazar, adres ve hata iletisi yazılmaz.

import { kotaDurumu, kotaIade } from "../arsiv/kota";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../arsiv/normal";
import { ArsivPaketHatasi, PaketYazici, uyeCoz } from "../arsiv/paket";
import { r2KotasiylaYaz } from "../arsiv/r2-kotasi";
import type { Env } from "../env";
import { GOVDE_AZAMI_BAYT, hamRetryAfterSnOku, uaOlustur } from "../kaynak/istemci";
import { nesneMi } from "../kaynak/ortak";
import type { Saat } from "../saat";
import { DoktrinKunyesi, istanbulZamani } from "../tipler";
import { crossrefAyristir, dizi, sozcukler } from "./crossref";
import { DEPO_ONEKI, type DoktrinDeposu } from "./depo-tipi";
import { dergiler, type Dergi } from "./dergiler";
import { doajAyristir } from "./doaj";

export type DoktrinOrtami = { env: Pick<Env, "ARSIV_PAKET" | "ARSIV_SICAK" | "UA_ILETISIM">; getir: typeof fetch; saat: Saat; bekle: (ms: number) => Promise<void> };

/** Bir yanıtın bitişi ile sonraki isteğin başlangıcı arasındaki en az süre. */
const ARALIK_MS = 1_000;
/** Geçici hatada yinelemelerden önceki beklemeler; kaç süre varsa o kadar yinelenir. Crossref tek sorgudur, bir sayfası düşerse bütün ay düşer: hakkı bu yüzden çoktur. */
const YINELEME_MS = { crossref: [5_000, 15_000], doaj: [5_000] } as const;
/** Tek isteğin süresi (başlık + gövde). 1.000 satırlık Crossref sayfası yavaş gelebilir. */
const ISTEK_SURESI_MS = 45_000;
/** Bütün işin süresi. */
const SURE_SINIRI_MS = 600_000;
/**
 * Bozuk bir imleç ya da toplam sonsuz döngü yapamasın diye en çok sayfa. Crossref'te bütün sorgu için: bugün 11 sayfa (10.390 kayıt); sayfalar dolu geldikçe 30.000 kayda yeter ve en yavaş
 * ölçülen hızda (sayfası 15 sn) 8 dakikada dolar. DOAJ'da tek ISSN için.
 */
const SAYFA_AZAMI = { crossref: 30, doaj: 30 } as const;
/** Crossref listesi biterken bildirilen toplamın en çok bu kadarda biri eksik olabilir: toplama sürerken bir iki kaydın dizindeki yeri değişince bütün ay düşmesin. Eksik sayısı günlüğe yazılır. */
const CROSSREF_EKSIK_PAYI = 1_000;
/** Toplamadan önce R2 kotasında aranan boş yer; beklenen depodan (≈ 1 MB) büyük tutulur. Kesin ayırma yazarken yapılır. */
const DEPO_YERI_BAYT = 2 * 1024 * 1024;
/** Önceki depoda kaydı olmayan bir dergi düşünce yazımın ertelendiği günler (ayın 1'i–7'si). */
const ERTELEME_GUNU = 7;
/** Kaynağın kendisine ulaşılamadığını gösteren nedenler (derginin verisindeki bozukluktan ayrı). */
const ERISIM_NEDENI = /^(?:http_|ag_hatasi$|zaman_asimi$)/;
/** DOAJ makale aramasında 50'den çoğu istenince de 50 kayıt gelir (ölçüldü, 23 Aralık 2026). Sayfalamanın bitişi buna değil gelen kayda bakar. */
const DOAJ_SAYFA_BOYU = 50;

const crossrefDergileri = (): Dergi[] => dergiler().filter((d) => d.kaynak === "crossref");
/** Crossref'te aynı süzgecin yinelenmesi VEYA demektir: sonuç listedeki ISSN'lerden en az birini taşıyan makalelerdir. */
const crossrefSorgusu = (): string =>
  `https://api.crossref.org/works?filter=${["type:journal-article", ...crossrefDergileri().flatMap((d) => d.issn).map((i) => `issn:${i}`)].join(",")}` +
  "&select=DOI,ISSN,title,author,container-title,published,volume,issue,license&rows=1000&cursor=";
const crossrefAdresi = (imlec: string): string => crossrefSorgusu() + (imlec === "*" ? "*" : encodeURIComponent(imlec));
const doajAdresi = (issn: string, sayfa: number): string => `https://doaj.org/api/search/articles/issn:${issn}?pageSize=${DOAJ_SAYFA_BOYU}&page=${sayfa}`;

/** Bir derginin ya da Crossref sorgusunun toplanması düştü; `neden` sabit bir koddur (günlüğe yazılır). */
class DergiDustu extends Error {
  constructor(readonly neden: string) {
    super(neden);
  }
}
/** İş, süre sınırına sığmıyor. */
class SureDoldu extends Error {}

type JsonAl = (kaynak: Dergi["kaynak"], adres: string) => Promise<unknown>;

/** Beklenenin onda dokuzundan az; tek kayıtlık fark küçük dergide de sayılmaz. */
const belirginAz = (gelen: number, beklenen: number): boolean => gelen * 10 < beklenen * 9 && beklenen - gelen > 1;

/** Makalenin kimliği: DOI; yoksa link, başlık ve yazarlar birlikte (link tek başına yetmez: bir sayının bütün makaleleri sayının sayfasını gösterebilir). */
const kimlik = (k: DoktrinKunyesi): string => (k.doi === null ? JSON.stringify([k.link, normalMetin(k.baslik), k.yazarlar]) : `doi:${k.doi.toLowerCase()}`);
const tekilSayi = (kayitlar: readonly DoktrinKunyesi[]): number => new Set(kayitlar.map(kimlik)).size;

/** Sabit günlük satırı; günlük yazılamasa bile istisna fırlatmaz. */
function gunluk(olay: string, ek: Record<string, string | number> = {}): void {
  try {
    console.log(JSON.stringify({ olay, ...ek }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

// --- istek -----------------------------------------------------------------------------------------------------

/** Gövdeyi sınırla okur; süre dolunca okuma da kesilir. */
async function govdeOku(govde: ReadableStream<Uint8Array>, sinyal: AbortSignal): Promise<string> {
  const okuyucu = govde.getReader();
  const kes = (): void => void okuyucu.cancel().catch(() => undefined);
  sinyal.addEventListener("abort", kes, { once: true });
  try {
    const cozucu = new TextDecoder();
    let metin = "";
    let toplam = 0;
    for (;;) {
      const { done, value } = await okuyucu.read();
      if (sinyal.aborted) throw new Error("sure");
      if (done) return metin + cozucu.decode();
      toplam += value.byteLength;
      if (toplam > GOVDE_AZAMI_BAYT) {
        kes();
        throw new DergiDustu("govde_cok_buyuk");
      }
      metin += cozucu.decode(value, { stream: true });
    }
  } finally {
    sinyal.removeEventListener("abort", kes);
  }
}

/** Sıralı istek atan işlev: aralığı, süre sınırını ve yinelemeleri uygular. `SureDoldu` ya da `DergiDustu` fırlatır. */
function istekciKur(o: DoktrinOrtami, ua: string, baslangic: number): { jsonAl: JsonAl; sayi: () => number } {
  const { getir, saat } = o; // `getir` nesnesiz çağrılmalıdır: workerd `fetch`i başka bir `this` ile kabul etmez
  let sayi = 0;
  const kalanMs = (): number => SURE_SINIRI_MS - (saat.simdi() - baslangic);

  /** Gövde metni ya da geçici hata (`bildirilen`: kaynağın `Retry-After` süresi, ms). Kalıcı hata `DergiDustu` fırlatır. */
  const tekIstek = async (adres: string, once: number): Promise<{ metin: string } | { neden: string; bildirilen: number | null }> => {
    const kalan = kalanMs() - once;
    if (kalan <= 0) throw new SureDoldu();
    if (once > 0) await o.bekle(once);
    sayi++;
    const isSuresiyleSinirli = kalan <= ISTEK_SURESI_MS;
    const sinyal = AbortSignal.timeout(isSuresiyleSinirli ? kalan : ISTEK_SURESI_MS);
    try {
      const yanit = await getir(adres, { headers: { "user-agent": ua, accept: "application/json" }, redirect: "manual", signal: sinyal });
      if (yanit.status === 200 && yanit.body !== null) return { metin: await govdeOku(yanit.body, sinyal) };
      await yanit.body?.cancel();
      const neden = `http_${yanit.status}`;
      if (yanit.status !== 429 && yanit.status < 500) throw new DergiDustu(neden);
      const bildirilen = hamRetryAfterSnOku(yanit.headers, saat.simdi());
      return { neden, bildirilen: bildirilen === null ? null : bildirilen * 1000 };
    } catch (hata) {
      if (hata instanceof DergiDustu) throw hata;
      if (sinyal.aborted && isSuresiyleSinirli) throw new SureDoldu(); // istek yavaş olduğu için değil, iş süresi bittiği için kesildi
      return { neden: sinyal.aborted ? "zaman_asimi" : "ag_hatasi", bildirilen: null }; // istisnanın iletisi adres taşıyabilir: yazılmaz
    }
  };

  const jsonAl: JsonAl = async (kaynak, adres) => {
    let yanit = await tekIstek(adres, sayi === 0 ? 0 : ARALIK_MS);
    for (const sure of YINELEME_MS[kaynak]) {
      if ("metin" in yanit) break;
      // Bildirilen süre Crossref'te ancak bizimkinden uzunsa, DOAJ'da kısa olsa da geçerlidir.
      const bekleme = kaynak === "crossref" ? Math.max(sure, yanit.bildirilen ?? 0) : Math.max(ARALIK_MS, yanit.bildirilen ?? sure);
      if (bekleme >= kalanMs()) break; // süreye sığmayan bekleme DOAJ'da yalnız bu dergiyi düşürür; toplananlar atılmaz
      yanit = await tekIstek(adres, bekleme);
    }
    if (!("metin" in yanit)) throw new DergiDustu(yanit.neden);
    try {
      return JSON.parse(yanit.metin) as unknown;
    } catch {
      throw new DergiDustu("bozuk_yanit");
    }
  };
  return { jsonAl, sayi: () => sayi };
}

// --- kaynaklar -------------------------------------------------------------------------------------------------

/** Ayrıştırıcının hatası iş hatası değil, düşmedir. */
function ayristir<T>(is: () => T): T {
  try {
    return is();
  } catch {
    throw new DergiDustu("bozuk_yanit");
  }
}

/** Crossref'ten okunanlar: bütün dergilerin kayıtları, satırlarda görülen ISSN'ler, okunan sayfa sayısı; dergisi listede olmayan ve DOI'si olmayan (bu yüzden atılan) satır sayısı. */
type CrossrefToplami = { kayitlar: DoktrinKunyesi[]; issnler: Set<string>; sayfa: number; sahipsiz: number; doisiz: number };

/**
 * Crossref'in bütün dergileri tek imleçli sorguda okunur. İlerleme yalnız YENİ satırla ölçülür (`kimlikler`) ve yürürken bildirilen en büyük toplama dek okunur: yinelenen satır ya da düşen bir
 * toplam, okunmamış kaydı okunmuş göstermez. İmleç biter, boş sayfa ya da hiç yeni satırı olmayan sayfa gelirse liste bitmiştir: en çok binde bir eksik kabul edilir ve sayısı yazılır
 * (`doktrin_crossref_fark`). Fazlası sorgunun BÜTÜNÜNÜ düşürür (`eksik_sayfa`; imleç yerinde sayıyorsa `yinelenen_kayit`): kayıtlar dergilere karışık gelir, hangisinin eksik kaldığı bilinemez.
 */
async function crossrefTopla(jsonAl: JsonAl, cikti: CrossrefToplami): Promise<void> {
  const gorulen = new Set<string>();
  let toplam = 0;
  let imlec = "*";
  while (cikti.sayfa < SAYFA_AZAMI.crossref) {
    const yanit = await jsonAl("crossref", crossrefAdresi(imlec));
    const s = ayristir(() => crossrefAyristir(yanit, crossrefDergileri()));
    cikti.sayfa++;
    cikti.kayitlar.push(...s.kayitlar);
    for (const i of s.issnler) cikti.issnler.add(i);
    cikti.sahipsiz += s.sahipsiz;
    cikti.doisiz += s.doisiz;

    const onceki = gorulen.size;
    for (const k of s.kimlikler) gorulen.add(k);
    toplam = Math.max(toplam, s.toplam);
    const eksik = toplam - gorulen.size;
    if (eksik <= 0) return;
    const yeniYok = gorulen.size === onceki;
    if (yeniYok || s.sonraki === null) {
      if (eksik * CROSSREF_EKSIK_PAYI > toplam) throw new DergiDustu(yeniYok && s.gelen > 0 ? "yinelenen_kayit" : "eksik_sayfa");
      gunluk("doktrin_crossref_fark", { adet: eksik });
      return;
    }
    imlec = s.sonraki;
  }
  throw new DergiDustu("cok_sayfa");
}

/** Crossref'ten okunanlardan bir derginin payı. Dönüş ve `kayit_yok` {@link doajDergisiniTopla} gibidir; hiçbir kaydın taşımadığı ISSN'i kaynak tanımıyor sayılır. */
function crossreftenAyir(d: Dergi, crossref: CrossrefToplami, cikti: DoktrinKunyesi[]): boolean {
  cikti.push(...crossref.kayitlar.filter((k) => k.dergi === d.ad));
  const taninmayan = d.issn.filter((i) => !crossref.issnler.has(i));
  for (const issn of taninmayan) gunluk("doktrin_issn_yok", { kaynak: d.kaynak, issn });
  if (cikti.length === 0) throw new DergiDustu("kayit_yok");
  return taninmayan.length === 0;
}

/**
 * Bir ISSN'in DOAJ'daki bütün sayfaları `cikti`ya eklenir; yarıda düşerse okunanlar `cikti`da kalır. Bitiş ölçüsü kaynağın bildirdiği toplamdır: gelen ham kayıt toplamı doldurmadan boş sayfa
 * gelirse dergi düşer (`eksik_sayfa`), eksik liste tam gibi yazılmaz. Aynı kayıtlar yinelenerek toplam dolduysa da düşer (`yinelenen_kayit`).
 */
async function doajIssniniTopla(d: Dergi, issn: string, jsonAl: JsonAl, cikti: DoktrinKunyesi[]): Promise<void> {
  const bas = cikti.length;
  let biriken = 0;
  for (let sayfa = 1; sayfa <= SAYFA_AZAMI.doaj; sayfa++) {
    const yanit = await jsonAl("doaj", doajAdresi(issn, sayfa));
    const s = ayristir(() => doajAyristir(yanit, d));
    cikti.push(...s.kayitlar);
    biriken += s.gelen;
    if (biriken >= s.toplam) {
      const gelenler = cikti.slice(bas);
      if (belirginAz(tekilSayi(gelenler), gelenler.length)) throw new DergiDustu("yinelenen_kayit");
      return;
    }
    if (s.gelen === 0) throw new DergiDustu("eksik_sayfa");
  }
  throw new DergiDustu("cok_sayfa");
}

/**
 * Derginin DOAJ'daki bütün ISSN'leri. Hiç kayıt gelmemesi de düşmedir: listedeki her derginin makalesi olduğu biliniyor, boş yanıt eski kayıtları sessizce silmemeli.
 * Yanıt TAM ise `true`; kaynak ISSN'lerden birini tanımadıysa `false` (kalanla yetinilir ama liste eksik olabilir).
 */
async function doajDergisiniTopla(d: Dergi, jsonAl: JsonAl, cikti: DoktrinKunyesi[]): Promise<boolean> {
  let tam = true;
  for (const issn of d.issn) {
    try {
      await doajIssniniTopla(d, issn, jsonAl, cikti);
    } catch (hata) {
      if (!(hata instanceof DergiDustu) || hata.neden !== "http_404") throw hata;
      gunluk("doktrin_issn_yok", { kaynak: d.kaynak, issn }); // kaynak bu ISSN'i tanımıyor; derginin öbür ISSN'i yetebilir
      tam = false;
    }
  }
  if (cikti.length === 0) throw new DergiDustu("kayit_yok");
  return tam;
}

// --- depo ------------------------------------------------------------------------------------------------------

/** Bu aydan önceki depolar, eskiden yeniye. */
async function eskiDepolar(kova: R2Bucket, anahtar: string): Promise<{ key: string; size: number }[]> {
  const { objects } = await kova.list({ prefix: DEPO_ONEKI });
  return objects.filter((n) => n.key < anahtar).sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** En yeni eski depo: künyeleri ve o ay eksik kalan dergiler. Depo yoksa ya da bozuksa boştur; R2'ye erişilemezse hata yayılır: iş yazmadan düşer, ertesi gece denenir. */
async function oncekiDepo(kova: R2Bucket, anahtar: string): Promise<{ kayitlar: DoktrinKunyesi[]; eksik: ReadonlySet<unknown> }> {
  const bos = { kayitlar: [], eksik: new Set<unknown>() };
  const onceki = (await eskiDepolar(kova, anahtar)).at(-1);
  const nesne = onceki === undefined ? null : await kova.get(onceki.key);
  if (nesne === null) return bos;
  const bayt = new Uint8Array(await nesne.arrayBuffer());
  try {
    const depo = JSON.parse(await uyeCoz(bayt)) as unknown;
    if (!nesneMi(depo) || !Array.isArray(depo.kayitlar)) throw new SyntaxError("doktrin_deposu_bozuk");
    const kayitlar = (depo.kayitlar as unknown[]).flatMap((ham) => {
      const { kok: _kok, ...kunye } = nesneMi(ham) ? ham : {};
      const k = DoktrinKunyesi.safeParse(kunye);
      return k.success ? [k.data] : [];
    });
    return { kayitlar, eksik: new Set(dizi(depo.eksik_dergiler)) };
  } catch (hata) {
    if (!(hata instanceof ArsivPaketHatasi || hata instanceof SyntaxError)) throw hata;
    gunluk("doktrin_onceki_depo_okunamadi");
    return bos;
  }
}

/**
 * Yazar listeleri aynı makalenin olabilir mi: biri boşsa ya da bir addaki bütün sözcükler öbür listedeki bir adda geçiyorsa evet. Ad sırası, orta ad ve Türkçe harf farkı ayrım sayılmaz.
 * Kısaltılmış ad («A. Yazar») örtüşmez: yinelenen kayıt, kaybolan makaleden iyidir.
 */
function yazarlarOrtusur(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  const kumeler = (adlar: readonly string[]): Set<string>[] => adlar.map((ad) => new Set(sozcukler(ad.normalize("NFD").replace(/\p{M}+/gu, ""))));
  const kapsar = (buyuk: Set<string>, kucuk: Set<string>): boolean => [...kucuk].every((s) => buyuk.has(s));
  const bler = kumeler(b);
  return kumeler(a).some((x) => bler.some((y) => kapsar(x, y) || kapsar(y, x)));
}

/**
 * Aynı makale tek kayıt olur; Crossref kaydı kalır, eksik lisansı DOAJ'dan tamamlanır. Aynılık ölçüsü `kimlik`tir. DOI'siz kayıt ayrıca aynı derginin aynı cilt ve sayısındaki aynı başlıkla
 * eşlenir (DOAJ, DOI'si olan makaleyi bazen DOI'siz verir); yazarları örtüşmüyorsa ayrı makaledir («Karar İncelemesi» gibi yinelenen başlıklar).
 */
function tekillestir(kayitlar: readonly DoktrinKunyesi[]): DoktrinKunyesi[] {
  const cikti: DoktrinKunyesi[] = [];
  const gorulen = new Map<string, DoktrinKunyesi>();
  const yerdekiler = new Map<string, DoktrinKunyesi[]>();
  for (const k of [...kayitlar.filter((x) => x.kaynak === "crossref"), ...kayitlar.filter((x) => x.kaynak === "doaj")]) {
    const kendi = kimlik(k);
    const yer = k.cilt === null || k.sayi === null ? null : JSON.stringify([k.dergi, k.cilt, k.sayi, normalMetin(k.baslik)]);
    const yerdeki = yer === null ? [] : (yerdekiler.get(yer) ?? []);
    const ayni = gorulen.get(kendi) ?? (k.doi === null ? yerdeki.find((x) => yazarlarOrtusur(x.yazarlar, k.yazarlar)) : undefined);
    if (ayni !== undefined) {
      ayni.lisans ??= k.lisans;
      continue;
    }
    const yeni = { ...k };
    cikti.push(yeni);
    gorulen.set(kendi, yeni);
    if (yer !== null) yerdekiler.set(yer, [...yerdeki, yeni]);
  }
  return cikti;
}

/** Yeni depo yazıldıktan sonra eskileri siler. Yalnız gerçekten silinenin yeri iade edilir; silinemeyen nesne gelecek ay yeniden denenir. */
async function eskileriSil(o: DoktrinOrtami, anahtar: string): Promise<void> {
  try {
    for (const n of await eskiDepolar(o.env.ARSIV_PAKET, anahtar)) {
      await o.env.ARSIV_PAKET.delete(n.key);
      await kotaIade(o.env.ARSIV_SICAK, "r2_bayt", n.size);
    }
  } catch {
    gunluk("doktrin_eski_depo_silinemedi"); // yeni depo geçerlidir; sayaç gerçeğin altına inmez
  }
}

/**
 * Bu ayın künye deposunu toplar ve yazar (bkz. dosya başı).
 * - `guncel`: bu ayın deposu zaten var. `yazildi`: yeni depo yazıldı.
 * - `ayar:UA_ILETISIM`: iletişim adresi yok, geçersiz ya da e-posta taşıyor. `atlandi`: R2 kotasında yer yok. İkisinde de hiçbir şey yazılmadı.
 * - `yetersiz`: Crossref sorgusu düştü, süre ona yetmedi, orada çok derginin kaydı yok ya da ayın ilk haftasında önceki depoda kaydı olmayan bir dergi düştü. Hiçbir şey yazılmadı.
 * @throws R2 ve D1 hataları (çağıran yakalar; ertesi gece yeniden denenir).
 */
export async function doktrinDeposunuTazele(o: DoktrinOrtami): Promise<"yazildi" | "guncel" | "atlandi" | "yetersiz" | "ayar:UA_ILETISIM"> {
  const kova = o.env.ARSIV_PAKET;
  const baslangic = o.saat.simdi();
  const bugun = istanbulZamani(baslangic).slice(0, 10);
  const ay = bugun.slice(0, 7);
  const anahtar = `${DEPO_ONEKI}${ay}.json.gz`;
  if ((await kova.head(anahtar)) !== null) return "guncel";

  // Kişisel e-posta kaynağa gönderilmez: iletişim adresi e-posta taşıyorsa istek çıkmaz (kapalı başarısız).
  let ua: string | null = null;
  try {
    if (!/@|%40|mailto:/i.test(o.env.UA_ILETISIM ?? "")) ua = uaOlustur(o.env.UA_ILETISIM);
  } catch {
    // iletişim adresi yok ya da geçersiz
  }
  if (ua === null) {
    gunluk("doktrin_ua_iletisim_gecersiz");
    return "ayar:UA_ILETISIM";
  }

  const { r2_bayt: yer } = await kotaDurumu(o.env.ARSIV_SICAK, new Date(baslangic));
  if (yer.kullanilan + DEPO_YERI_BAYT > yer.tavan) {
    gunluk("doktrin_kota_dolu");
    return "atlandi";
  }

  const onceki = await oncekiDepo(kova, anahtar);
  const oncekiler = (d: Dergi, kaynak: Dergi["kaynak"] = d.kaynak): DoktrinKunyesi[] => onceki.kayitlar.filter((k) => k.dergi === d.ad && k.kaynak === kaynak);
  const { jsonAl, sayi } = istekciKur(o, ua, baslangic);
  const crossref: CrossrefToplami = { kayitlar: [], issnler: new Set(), sayfa: 0, sahipsiz: 0, doisiz: 0 };
  const toplanan: DoktrinKunyesi[] = [];
  const dusen: Dergi[] = [];
  /** Yazım satırlarının ortak sayıları: canlıda toplamanın hızı ve Crossref'te atılan satırlar yalnız buradan görülür. */
  const olculer = () => ({ dusen: dusen.length, istek: sayi(), crossref_sayfa: crossref.sayfa, sahipsiz: crossref.sahipsiz, doisiz: crossref.doisiz, sure_ms: o.saat.simdi() - baslangic });
  const yetersiz = (neden: string): "yetersiz" => {
    gunluk("doktrin_yetersiz", { neden, ...olculer() });
    return "yetersiz";
  };
  const ondaBirdenCok = (adet: number, kaynak: Dergi["kaynak"]): boolean => adet * 10 > dergiler().filter((d) => d.kaynak === kaynak).length;
  /** Derginin bu kaynaktan gelen tekil kaydı. DOAJ'da Crossref'te de bulunanlar sayılmaz: depoda onlar Crossref kaydıdır, sayılsalardı yalnız DOAJ'da olanların kaybı görünmezdi. */
  const tekilSay = (d: Dergi, kayitlar: readonly DoktrinKunyesi[]): number => {
    const crossreftekiler = d.kaynak === "doaj" ? [...toplanan.filter((k) => k.dergi === d.ad && k.kaynak === "crossref"), ...oncekiler(d, "crossref")] : [];
    return tekillestir([...crossreftekiler, ...kayitlar]).filter((k) => k.kaynak === d.kaynak).length;
  };
  try {
    await crossrefTopla(jsonAl, crossref);
    if (o.saat.simdi() - baslangic > SURE_SINIRI_MS) throw new SureDoldu(); // son yanıt sınırı aşarak geldi
  } catch (hata) {
    if (!(hata instanceof DergiDustu || hata instanceof SureDoldu)) throw hata;
    dusen.push(...crossrefDergileri());
    return yetersiz(hata instanceof DergiDustu ? hata.neden : "sure");
  }

  let crossrefDusen = 0;
  let doajaUlasilamadi = 0; // art arda
  let doajKapali = false;
  for (const d of dergiler()) {
    if (d.kaynak === "doaj" && doajKapali) {
      dusen.push(d); // kalan dergiler sorulmaz (asılan bir kaynak bütün süreyi tüketirdi)
      continue;
    }
    const kayitlar: DoktrinKunyesi[] = [];
    try {
      const tam = d.kaynak === "crossref" ? crossreftenAyir(d, crossref, kayitlar) : await doajDergisiniTopla(d, jsonAl, kayitlar);
      doajaUlasilamadi = 0;
      // Geçen ay da eksik olan derginin tam yanıtı kabul edilir; yoksa kalıcı küçülen dergi hep eksik kalır, eski kayıtları hiç bırakılmazdı. Bilinen bedeli: `eksik_dergiler` kaynak ayırmaz,
      // DOAJ'ın kapalı olduğu ayın ertesinde iki kaynakta da bulunan dergilerin azalma denetimi bir ay yapılmaz.
      const kabul = tam && onceki.eksik.has(d.ad);
      if (!kabul && belirginAz(tekilSay(d, kayitlar), tekilSay(d, oncekiler(d)))) throw new DergiDustu("kayit_azaldi");
    } catch (hata) {
      if (!(hata instanceof DergiDustu || hata instanceof SureDoldu)) throw hata;
      dusen.push(d);
      if (hata instanceof SureDoldu) {
        gunluk("doktrin_sure_doldu", { kaynak: "doaj" }); // Crossref tamam: toplananlar atılmaz, kalan DOAJ dergileri düşmüş sayılır
        doajKapali = true;
      } else {
        gunluk("doktrin_dergi_dustu", { kaynak: d.kaynak, issn: d.issn[0]!, neden: hata.neden });
        if (d.kaynak === "crossref") {
          // Azalma eşikte sayılmaz: eski kayıtlar taşınır, kayıp yoktur; aynı yayıncının birkaç dergisi birden küçülünce yazım durmamalı.
          if (hata.neden !== "kayit_azaldi" && ondaBirdenCok(++crossrefDusen, "crossref")) return yetersiz("cok_dergi_dustu"); // sonuç belli: DOAJ boşuna yorulmaz
        } else {
          doajaUlasilamadi = ERISIM_NEDENI.test(hata.neden) ? doajaUlasilamadi + 1 : 0;
          doajKapali = ondaBirdenCok(doajaUlasilamadi, "doaj");
          if (doajKapali) gunluk("doktrin_kaynak_kapali", { kaynak: "doaj" });
        }
      }
    }
    toplanan.push(...kayitlar);
  }
  // Crossref'teki kayıt DOAJ girdisini de karşılar: DOAJ'dan gelenler tekilleştirmede onunla birleşmiş olabilir. Tersi geçerli değildir (Crossref ana kaynaktır).
  // Geçen ay da eksik olan dergi için bir hafta zaten beklendi.
  const karsiliksiz = dusen.some((d) => !onceki.eksik.has(d.ad) && oncekiler(d).length === 0 && oncekiler(d, "crossref").length === 0);
  if (karsiliksiz && Number(bugun.slice(8)) <= ERTELEME_GUNU) return yetersiz("ilk_hafta");
  toplanan.push(...dusen.flatMap((d) => oncekiler(d))); // sona eklenir: aynı makalede yeni kayıt kalır

  const eksikDergiler = new Set(dusen.map((d) => d.ad));
  // DOAJ düştüğünde Crossref kaydının ondan gelen lisansı kaybolmasın.
  const eskiLisans = new Map(onceki.kayitlar.filter((k) => k.lisans !== null && eksikDergiler.has(k.dergi)).map((k) => [kimlik(k), k.lisans]));

  const depo: DoktrinDeposu = {
    surum: 1,
    ay,
    toplanma_tarihi: bugun,
    kokleyici_surumu: KOKLEYICI_SURUMU,
    eksik_dergiler: [...eksikDergiler],
    kayitlar: tekillestir(toplanan).map((k) => ({ ...k, lisans: k.lisans ?? eskiLisans.get(kimlik(k)) ?? null, kok: kokMetin(normalMetin(k.baslik)) })),
  };
  const yazici = new PaketYazici();
  await yazici.ekle(JSON.stringify(depo));
  const bayt = yazici.bitir();
  const sonuc = await r2KotasiylaYaz({
    db: o.env.ARSIV_SICAK,
    simdi: new Date(o.saat.simdi()),
    bayt: bayt.byteLength,
    // Eksik dergi sayısı üst veride de durur: `kaynak_saglik` depoyu açmadan okur (`depo-durumu.ts`).
    yaz: async () =>
      (await kova.put(anahtar, bayt, { httpMetadata: { contentType: "application/gzip" }, customMetadata: { eksik_dergi: String(depo.eksik_dergiler.length) }, onlyIf: { etagDoesNotMatch: "*" } })) !== null,
    nesneVar: async () => (await kova.head(anahtar)) !== null,
    iadeHatasi: () => gunluk("doktrin_r2_iade_hatasi", { bayt: bayt.byteLength }),
  });
  if (sonuc === "kota_dolu") {
    gunluk("doktrin_kota_dolu", { bayt: bayt.byteLength });
    return "atlandi";
  }
  if (sonuc === "var") return "guncel"; // eşzamanlı başka bir koşu yazdı; temizliği de o yapar
  await eskileriSil(o, anahtar);
  gunluk("doktrin_yazildi", { ay, dergi: dergiler().length, kayit: depo.kayitlar.length, bayt: bayt.byteLength, ...olculer() });
  return "yazildi";
}
