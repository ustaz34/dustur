// `kurum_karari_ara` ve `kurum_karari_getir`in ikinci dilim kolu (Tur 17): RTÜK, TBB, HSK, bakanlık daireleri, YÖK. Reklam Kurulu, Rekabet Kurulu ve SPK `kurum-belge.ts`tedir. Listesi canlı okunan bütün kurumların
// ortak parçaları (durum, liste isteği, tarih, numara, zarf) da buradadır; `kurum-belge.ts` bu modülü içe aktarır, tersi yalnız türdür.
//
// ARAMA. Kurumun sitesinde arama varsa (`arama`) sorgu oraya gider: önce metin alanı, sonuç yoksa ve sitede varsa başlık alanı (en çok iki istek). Yoksa liste okunur ve bütün sözcükleri BAŞLIĞINDA geçen belgeler
// verilir; belgelerin metnine bakılmadığını her yanıt yazar. Belgenin türünü söyleyen söz («tebligat genelgesi») başlıkta geçmek zorunda değildir (`TUR_SOZU`). Hiçbir başlık uymuyorsa ve liste kısaysa
// (`KISA_LISTE`) listenin kendisi verilir, eşleşme sayılmadığı yazar. Sıra sitenindir. Formla arayan sitede (RTÜK) aramanın sayfası yoktur: yalnız ilk sayfa alınır; TİHEK'te sayfa da formdadır (`FORMU_SAYFALI`).
//
// NUMARA. TBB'nin araması karar ve esas numarasına birlikte bakar: `2026/115` bir kararın karar, başka birinin esas numarası olabilir. Karar numarası uyan verilir, öbürü `eslesme_belirsiz` ve notla söylenir
// (`esasKuskusu`; `getir` de). `E. 2026/115` yazıldıysa esas numarasıdır; tam künyede (`E. … K. …`) karar numarası aranır, esası karşılaştırılır. RTÜK'te karar numarasız yazılan `2026/45` toplantı numarasıdır.
// Genel emir numarasıyla, yılıyla ve ilin adıyla sorulur: numara ve tarih başlıkta yazmayabilir, başlıkla birlikte emrin numarasına da bakılır; yıl yazıldıysa yalnız o yılın emirleri verilir (`yilinEmirleri`).
// Genelgenin yalnız ana numarası yazıldıysa (`5`) ve listede yoksa bölümleri (`5/1`, `5/2`) verilir; onlar da yoksa sayı başlıklarda aranır (`6284 genelgesi`). İkisi de `eslesme_belirsiz`dir.
//
// YOKLUK. Sayfada okunamayan satır olabilirse (`ayristirma_kaymasi_olasi`) listede ya da başlıklarda çıkmayan belge «yok» değildir: sonuç `indeks_yok`tur. Sitenin aramasında 0 sonuç kaymadan ayırt edilemez;
// konu aramasında bunu uyarı ve not söyler, numara aramasında sonuç yine `indeks_yok`tur. Uyarlayıcı eksik satırı saydıysa (`okunamayan_satir`) sayısı, sonuç dolu olsa da, nota ve
// uyarıya yazılır (`okunamayan_satir/1`: `toplu_sorgu` yer daralınca notu düşürür, uyarıyı düşürmez); satır sayacı sayfaya uymuyorsa o söylenir (`eksikSatir`).
//
// SÜZGEÇ. Uygulanamayan süzgeç sonucu boşaltmaz: `filtre_yok_sayildi` ve nedeni yazılır. Tarih RTÜK'te sitenin aramasına gider, dönen satırlarda yine denetlenir; TİHEK'te yalnız yılıyla gider, dönenleri uyarlayıcı denetler (`suzgecNotlari`); TBB'de yalnız getirilen sayfada süzülür, öbür listelerde yazmaz. Site aramayı
// uygulamadan listesini vermiş olabilirse sonuç `filtre_yok_sayildi` ve notla döner (`aramaKuskusu`). `tur` kurumun taşıdığı
// sınıfla karşılaştırılır (`sinif`): kurumun bütün belgeleri tek sınıftır.
//
// ÖNBELLEK. Liste 12 saat önbellekten gelebilir, yalnız içinde DURAN satıra kanıttır (`kaynak-onbellek.ts` KURAL): süzülünce boş kalan liste canlıdan bir kez daha okunur. Sitenin arama yanıtları saklanmaz.

import { BOLUM_AZAMI } from "../bddk";
import { normalMetin } from "../arsiv/normal";
import { arkaPlanda, GirdiHatasi, onbellektekiYanit, parcalariCalistir, saatAl, yeniButce, type Butce, type FederasyonBaglami, type ParcaSonuclari } from "../federasyon";
import { alinmaYaz, canlidan, yanitOnbellegi, type YanitOnbellegi } from "../kaynak-onbellek";
import { kunyeKaydet } from "../kunye-onbellek";
import { esasiUyanlar, ILK_DILIM, istenenSatirlar, KAYMA_UYARISI, kurumSatiri, listeAdresi, sayistayNoNotu, yilSayfasiNotu, type Cagir } from "../kurum-getir";
import { trTarihOku } from "../kaynak/adaptorler/liste-belge";
import { atifTarihi, BELEDIYE_SOZLERI, bultenKurumuMu, EMIR_SOZLERI, ikiAdliMi, KLASORDEN_TUR, kurumKimligiCoz, listeAyari, LISTESI_KISMI, merkeziKopyaNotu, sayiAnahtari, sayistayIlamNosu, sinifAdi, tamKunye, type BelgeSinifi, type KurumKimligi, type ListeBelgeAyari, type ListeKurumu } from "../kurumlar";
import { listeBilgisi } from "../liste-bilgisi";
import { istanbulZamani, type KaynakSonucu, type KurumBelgesi, type Kunye, type Sebep, type Sonuc } from "../tipler";
import { zarflariBirlestir, type Sayfalama, type Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { gizlilikUyarisi } from "./bulten-getir";
import { kararGetirZarfi } from "./karar";
import { aranacakSozVar, bolumSuz, durakMi, ekFarkiylaUyanlar, EK_ISTEK_PAYI_MS, tekHarfNotu } from "./konu-terimleri";
import { bddkAra } from "./bddk";
import type { KonuKapsami } from "./kurum-belge";
import { tcmbAra } from "./tcmb";
import type { KurumKarariAraGirdisi, KurumKarariGetirGirdisi } from "./kurum-karari";
import { benzersiz, MAX_TOKEN_AZAMI } from "./ortak";

/** Sitenin aramasına giden sözün sınırı (`contract/schemas/isci.schema.json`). */
export const SITE_SORGU_AZAMI = 200;
/** Aramasında tarih alanları olan siteler. */
const TARIHLE_ARANAN: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["rtuk", "tihek", "sayistay"]);
/** Onlardan yalnız yılla süzenler: satırlarında gün yazmaz, yılı ve sözü uyarlayıcı denetler (`suzgecNotlari`). */
const YILLA_ARANAN: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["tihek"]);
/** Formla arayan ama sayfa numarasını da formda alan siteler. */
const FORMU_SAYFALI: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["tihek", "sayistay"]);
/** Aradığı alanların hepsi (konu, karar ve esas numarası) satırda da yazan siteler: aranan söz satırda görülebilir. */
const SATIRDAN_DENETLENEN: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["tbb"]);
/** Sitenin aramasının neyi taramadığı: arama kutusunun ve formunun kendi sınırı, manifestte alanı yoktur. */
const ARAMA_SINIRI: Readonly<Partial<Record<ListeKurumu, string>>> = {
  tbb: "tbb: sitenin aramasında (konu, karar ve esas numarası) arandı; karar metinlerine bakılmadı",
  rtuk: "rtuk: yalnız kararlar arandı, şerhler aranmadı",
  tihek: "tihek: sitenin aramasında arandı; karar metinlerine bakılıp bakılmadığı bilinmiyor",
  sayistay: "sayistay: sitenin metin aramasında arandı; metin bu araçta verilmez, sözün kararda nasıl geçtiğini resmî bağlantıdan görün",
};
/** Listesi içinde bulunulan yılla sınırlı kurumlar: ocak ve şubatta boş ya da çok kısa olabilir. */
const YILI_GOSTEREN: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["kgk"]);
/** Listeye alınmayan duyuruların türü (manifestteki `alinan`). */
const SUZULEN_TURU: Readonly<Partial<Record<ListeKurumu, string>>> = {
  kgk: "sınav, personel ya da yaptırım duyurusu ya da standardın kendisi",
};
const aramaSiniri = ({ kurum, sorgu }: Pick<Arama, "kurum" | "sorgu">): string[] => {
  const ilam = kurum === "sayistay" ? sayistayIlamNosu(sorgu) : null;
  // Sayıştay'ın notu metin aramasınındır: sorgusuz liste için yazılmaz.
  if (kurum === "sayistay" && ilam === null && sorgu === "") return [];
  const sinir = ilam === null ? ARAMA_SINIRI[kurum] : `sayistay: ${ilam} ilam numarası olarak arandı; ilam numarası daireden daireye yinelenir, künyedeki daire ve hesap yılını denetleyin`;
  return sinir === undefined ? [] : [sinir];
};
/** Uyarlayıcının «liste ya da arama bu sayfadan uzun» uyarısı. */
const TAVAN_UYARISI = "sonuc_tavani_kesildi";

// --- aramanın durumu ---------------------------------------------------------------------------------------------------------

export type Satir = KurumBelgesi | Kunye;
const satirMi = (s: Sonuc): s is Satir => s.tip === "kurum_belgesi" || s.tip === "karar";
export type Liste = { parca: KaynakSonucu; satirlar: Satir[]; onbellekten: boolean };

/** Listenin yanıtında gelen bilgi (`liste-bilgisi.ts`). */
type Bilgi = Omit<ReturnType<typeof listeBilgisi>, "kalan">;

export type Arama = {
  ctx: FederasyonBaglami;
  onbellek: YanitOnbellegi;
  butce: Butce;
  kurum: ListeKurumu;
  ayar: ListeBelgeAyari;
  g: KurumKarariAraGirdisi;
  sorgu: string;
  notlar: string[];
  uyarilar: string[];
  /** Boş sonuç kesin değil ve bunu hiçbir uyarı adı söylemiyor: ipucu `auto_proceed` olamaz. */
  ihtiyat: boolean;
  /** Son liste isteğinin sonucu: kovanın engeli, kanaryası, önbellekten geldiyse anı. */
  son: ParcaSonuclari | null;
  /** Son okunan listede eksik satır var ya da olabilir: uyarısı ve notu; yoksa `null`. */
  eksik: { uyari: string; not: string } | null;
  /** Son okunan listenin bilgisi. */
  bilgi: Bilgi;
  /** Son okunan listenin okura gösterilen adresi (`okunanAdres`). */
  adres: string;
  /** Bu çağrıda okunan bütün satırlar: aynı kimliği taşıyan başka belge var mı (`kunyeleriSakla`). */
  gorulen: Satir[];
  /** Siteden istenen bülten (`kurum-belge.ts`). */
  istenenBulten: number;
  /** Sitesi bitişik arayan kurumda dolu (`kurum-karari.ts`). */
  kisaSoz?: KisaSozYolu;
};

/** Yeniden aranan sözün okunan listesi, aramanın o andaki durumuyla. */
export type SozListesi = { parcalar: KaynakSonucu[] } & Pick<Arama, "son" | "eksik" | "bilgi" | "adres">;
/** `secilen`: sonuç veren sözlerin birleşik listesi ve o sözler; yoksa `null`. `notlar`: ne arandığı. */
export type KisaSozSonucu = { secilen: { parca: Extract<KaynakSonucu, { tamam: true }>; sorgu: string; son: SozListesi } | null; notlar: string[]; sureYetmedi: boolean; bulunanNotlari?: (toplamVar: boolean) => string[] };
/** Boş dönen sorgunun yerine kısa sözleri arayan yol. Sonraki sayfada istek atmaz, yalnız ne yazılacağını söyler. */
export type KisaSozYolu = (a: { sorgu: string; sayfa: number; ara: (soz: string) => Promise<SozListesi>; sureVar: () => boolean }) => Promise<KisaSozSonucu | null>;

/** `sayfalama`: sayfa toplamın ötesindeyse zarf bunu söyler. */
export type Sonuclanan = { parca: KaynakSonucu; sayfalama?: Sayfalama; sureYetmedi?: boolean; kapsam?: KonuKapsami };

export const bos = (a: Arama, uyarilar: string[], toplam = 0): KaynakSonucu => ({ kaynak: a.kurum, tamam: true, ogeler: [], toplam, uyarilar });
export const hatali = (a: Arama, sebep: Sebep, ayrinti?: string): KaynakSonucu => ({ kaynak: a.kurum, tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });
export const sureVar = (a: Arama, pay = EK_ISTEK_PAYI_MS): boolean => a.butce.bitis - saatAl(a.ctx).simdi() >= pay;
/** Alınamayan liste. */
export const dusen = (parca: Extract<KaynakSonucu, { tamam: false }>): Sonuclanan => ({ parca, sureYetmedi: parca.ayrinti === "arac_butcesi" });

export async function listeOku(a: Arama, govde: Record<string, unknown>, canli = false): Promise<Liste> {
  const s = await parcalariCalistir({ ...a.ctx, yanitOnbellegi: canli ? canlidan(a.onbellek) : a.onbellek }, [{ kaynak: a.kurum, islem: "ara", parametreler: govde }], a.butce);
  a.son = s;
  let parca = s.parcalar[0]!;
  const { kalan, ...bilgi } = listeBilgisi(parca.tamam ? parca.uyarilar : []);
  a.bilgi = bilgi;
  if (parca.tamam) parca = { ...parca, uyarilar: kalan };
  const satirlar = parca.tamam ? parca.ogeler.filter(satirMi) : [];
  a.gorulen.push(...satirlar);
  a.adres = okunanAdres(a.kurum, a.ayar, govde, satirlar, saatAl(a.ctx).simdi());
  a.eksik = eksikSatir(a, parca);
  return { parca, satirlar, onbellekten: s.onbellekten?.[a.kurum] !== undefined };
}

/** Okunan sayfanın okura gösterilen adresi. Yıl dönen numaradan okunur (ocakta önceki yılın listesi gelebilir), numara yoksa istekten. Aramanın ve formun sayfası adreste yazmaz: listenin kendisi verilir. */
export function okunanAdres(kurum: string, ayar: ListeBelgeAyari, govde: Readonly<Record<string, unknown>>, satirlar: readonly Sonuc[], simdi: number): string {
  const { yil = istanbulZamani(simdi).slice(0, 4), sayfa, ...arama } = govde;
  const numara = satirlar.flatMap((s) => (s.tip === "kurum_belgesi" && s.sayi !== null ? [s.sayi] : []))[0];
  const sayfali = typeof sayfa === "number" && Object.keys(arama).length === 0 && !(FORMU_SAYFALI as ReadonlySet<string>).has(kurum);
  return listeAdresi({ sayi: numara ?? String(yil) }, ayar, sayfali ? sayfa : 1);
}

/** Uyarlayıcının «satır sayacı sayfadaki belgelerden azını saydı» uyarısı. */
const SAYAC_UYARISI = "satir_sayaci_uyusmuyor";
/** Listenin eksik satırını söyleyen uyarı ve not (`resmi_veri` de kullanır); eksik yoksa `null`. Eksik satırlı liste saklanmaz (`kaynak-onbellek.ts: saklanabilirMi`), hep canlıdır. */
export function eksikSatir({ kurum, ayar, adres, bilgi }: { kurum: string; ayar: Pick<ListeBelgeAyari, "sayfa_parametresi">; adres: string; bilgi?: Bilgi }, parca: KaynakSonucu): Arama["eksik"] {
  if (!parca.tamam) return null;
  if (parca.uyarilar.includes(SAYAC_UYARISI)) return { uyari: SAYAC_UYARISI, not: `${kurum}: satır sayacı sayfayla uyuşmuyor; eksik satır olabilir. Resmî sayfa: ${adres}` };
  const n = parca.okunamayan_satir;
  return n === undefined ? null : { uyari: `okunamayan_satir/${n}`, not: `${kurum}: ${ayar.sayfa_parametresi === null ? "listede" : "bu sayfada"} ${bilgi?.dokum?.satir ?? parca.ogeler.length + n} satır var, ${n}'${iyelikEki(n)} okunamadı; resmî sayfaya bakın: ${adres}` };
}

/** Sayının okunuşuna uyan iyelik eki: `1'i`, `6'sı`, `10'u`, `100'ü`. */
export function iyelikEki(n: number): string {
  const [sira, ekler] = n % 10 !== 0 ? [n % 10, " i si ü ü i sı si i u"] : n % 100 !== 0 ? [(n % 100) / 10, " u si u ı si ı i i ı"] : [n % 1000 !== 0 ? 1 : 2, " ü i"]; // birler, onlar, yüz ve bin
  return ekler.split(" ")[sira]!;
}

/** Notta belgenin adı. */
const belgeAdi = (a: Arama): string => (bultenKurumuMu(a.kurum) ? "bülten" : a.ayar.tip === "karar" ? "karar" : "belge");

// --- süzgeçler ---------------------------------------------------------------------------------------------------------------

const tarihi = (s: Satir): string | null => (s.tip === "karar" ? s.karar_tarihi : s.tarih);
export const tarihli = ({ g }: Arama): boolean => g.tarih_baslangic !== undefined || g.tarih_bitis !== undefined;

export function tariheUyanlar({ g }: Arama, satirlar: readonly Satir[]): Satir[] {
  return satirlar.filter((s) => {
    const t = tarihi(s);
    return t !== null && t >= (g.tarih_baslangic ?? "") && t <= (g.tarih_bitis ?? "9999");
  });
}

/** Süzgeçten geçen satırlar. Tarihi okunamayan satır girmez, sayısı söylenir; geriye bir şey kalmadıysa o satır aranan olabilirdi. */
export function tariheGore(a: Arama, satirlar: Satir[]): Satir[] {
  if (!tarihli(a)) return satirlar;
  const uyan = tariheUyanlar(a, satirlar);
  const tarihsiz = satirlar.filter((s) => tarihi(s) === null).length;
  if (tarihsiz > 0) {
    a.notlar.push(`${a.kurum}: tarihi okunamayan ${tarihsiz} ${belgeAdi(a)} tarih süzgecine girmedi`);
    a.ihtiyat ||= uyan.length === 0;
  }
  return uyan;
}

export const yokSayildi = (a: Arama, not: string): void => {
  a.uyarilar.push("filtre_yok_sayildi");
  a.notlar.push(not);
};

/** Sayfanın boyu sitenindir. */
export function sayfaBoyuNotu(a: Arama): void {
  if (a.g.sayfa_boyutu === undefined) return;
  yokSayildi(a, `sayfa_boyutu yok sayıldı: ${a.ayar.sayfa_satiri === null ? `${a.kurum} listesi tek sayfadır` : `${a.kurum} sayfa başına ${a.ayar.sayfa_satiri} ${belgeAdi(a)} verir`}`);
}

/** SPK listesi yıllara bölünmüştür. Tarih verilmediyse `null`: uyarlayıcı bugünün yılını, ocakta gerekirse önceki yılı açar. */
export function listeYili({ ayar, g, ctx }: Arama): number | null {
  const gun = g.tarih_bitis ?? g.tarih_baslangic;
  return !ayar.adres.includes("{yil}") || gun === undefined ? null : Math.min(Number(gun.slice(0, 4)), Number(istanbulZamani(saatAl(ctx).simdi()).slice(0, 4)));
}

/** Sayfalı listede tarih yalnız getirilen sayfada süzülür. Dönen uyarı parçaya yazılır: boşalan sayfa yokluk değildir (`zarf.ts: degerlendir`). */
export function sayfadaSuzme(a: Arama): string[] {
  if (!tarihli(a) || a.ayar.sayfa_satiri === null) return [];
  const yil = listeYili(a);
  const nerede = yil === null ? "" : `yalnız ${yil} listesine bakıldı, başka yıl için tarih_bitis o yılın son günü olmalı; `;
  a.notlar.push(`${a.kurum}: ${nerede}tarih süzgeci yalnız getirilen sayfaya uygulandı, toplam süzülmemiştir`);
  return ["istemci_tarafi_suzme"];
}

/** `tur` süzgecinin uygulanmadığını söyleyen not; süzgeç yoksa ya da kurumun taşıdığı sınıfsa `null`. */
export function turNotu(kurum: string, { sinif, tanim }: Pick<ListeBelgeAyari, "sinif" | "tanim">, tur: BelgeSinifi | undefined): string | null {
  if (tur === undefined || tur === sinif) return null;
  const rehber = tur === "rehber" ? "; rehber yalnız tcmb ve bddk'de vardır" : "";
  return `tur süzgeci uygulanmadı: ${kurum} ${sinif === null ? "bu türlerden hiçbirini taşımaz" : `yalnız ${sinifAdi(sinif)} taşır`} (${tanim})${rehber}`;
}

/** Belediyenin listesinde tür ayrı yazmaz: `tur: yonetmelik` yönergeyi de getirir. Gelenlerde yönerge varsa not, yoksa `null`. */
function yonergeNotu({ kurum, g }: Arama, gelen: readonly Satir[]): string | null {
  if (g.tur !== "yonetmelik" || !Object.hasOwn(BELEDIYE_SOZLERI, kurum)) return null;
  const yonerge = gelen.filter((s) => normalMetin(basligi(s)).includes("yönerge")).length;
  return yonerge === 0 ? null : `tur süzgeci yönergeyi ayırmadı: ${kurum} listesinde tür ayrı yazmaz, gelen ${gelen.length} belgenin ${yonerge} tanesi yönerge`;
}

/** Yılın açılmayan sayfası notta söylenir. Ocakta yeni yılın sayfası henüz açılmamış ya da boş olabilir: kaynak bozuk görünmesin (`federasyon.ts: kurumMetniGetir` kuralı). */
export function yeniYilSayfasi(a: Arama, yil: number, l: Liste): Liste {
  const { parca } = l;
  if (parca.tamam || (parca.sebep !== "http_404" && parca.ayrinti !== "liste_bos")) return l;
  const simdi = saatAl(a.ctx).simdi();
  if (!istanbulZamani(simdi).startsWith(`${yil}-01-`)) {
    if (parca.sebep === "http_404") a.notlar.push(yilSayfasiNotu(yil, simdi));
    return l;
  }
  a.notlar.push(`${yil} sayfası henüz açılmamış ya da boş olabilir; bülten bulunamadı`);
  return { ...l, parca: hatali(a, "http_404") };
}

// --- sitenin araması ---------------------------------------------------------------------------------------------------------

/**
 * Bir konunun ikinci ve üçüncü isteğinin süre sınırı: kovanın aralığı (5 sn) + olağan bir liste sayfası. `EK_ISTEK_PAYI_MS`den kısadır: aramanın yanıtı saklanmaz, burada durulan iş yinelenince baştan başlar ve
 * yavaş sitede hiç bitmezdi.
 */
export const SAYFA_ISTEGI_PAYI_MS = 10_000;

export function sureYok(a: Arama, not: string): Sonuclanan {
  a.notlar.unshift(not);
  return { parca: hatali(a, "zaman_asimi"), sureYetmedi: true };
}

/**
 * Sitenin iki arama alanı vardır, ikisi birden doldurulunca kesişimi verir: önce karar metninde, hiç sonuç yoksa başlıkta aranır. İkisi ayrı listelerdir. `ek`: ikisine de giden alanlar (tarih). Yalnız 1. sayfa içindir:
 * sayfa ötesi yokluk değildir. `kesin`: gelen karar sözü taşıyor, not «bulundu» der. Metni verilmeyen kurumda (RTÜK) bu denetlenemez; Rekabet'te birden çok sözcük için de öyledir.
 */
export async function metindeSonraBaslikta(a: Arama, ek: Record<string, unknown>, sonuclandir: (l: Liste, baslikta: boolean) => Sonuclanan, kesin = ILK_DILIM.has(a.kurum)): Promise<Sonuclanan> {
  const { kurum, sorgu } = a;
  const metinde = await listeOku(a, { metin: sorgu, ...ek });
  if (!metinde.parca.tamam) return sonuclandir(metinde, false);
  if (metinde.parca.toplam > 0) {
    if (metinde.satirlar.length > 0) a.notlar.unshift(kesin ? `${kurum}: «${sorgu}» karar metinlerinde bulundu` : `${kurum}: «${sorgu}» için kararlar sitenin metin aramasından geldi; konunun kararda geçtiği doğrulanmadı`);
    return sonuclandir(metinde, false);
  }
  if (!sureVar(a, SAYFA_ISTEGI_PAYI_MS)) return sureYok(a, `${kurum}: «${sorgu}» karar metinlerinde bulunmadı, başlıklarda aranmadı (süre yetmedi)`);
  const l = await listeOku(a, { baslik: sorgu, ...ek });
  const bulundu = l.satirlar.length > 0;
  a.notlar.unshift(`${kurum}: «${sorgu}» karar metinlerinde bulunmadı, ${bulundu ? (kesin ? "başlıklarda bulundu" : "kararlar sitenin başlık aramasından geldi") : l.parca.tamam ? `başlıklarda da bulunmadı; bu, böyle bir karar olmadığını göstermez${okunamamisSozu(a, l.parca)}` : "başlıklarda aranamadı"}`);
  if (!bulundu) a.uyarilar.push("sorgu_dar_olabilir");
  // Başlık araması sonuç verdiyse sayfa okunabiliyordur: ilk boş yanıtın `ayristirma_kaymasi_olasi` kuşkusu düşer.
  return sonuclandir(bulundu || !l.parca.tamam ? l : metinde, bulundu);
}

/** Boş arama sayfası, düzeni değişmiş ve okunamamış bir sayfa da olabilir: uyarlayıcı ayırt edemez, uyarısı düşer. */
const okunamamisSozu = ({ kurum }: Arama, parca: KaynakSonucu): string => (!ILK_DILIM.has(kurum) && parca.tamam && parca.uyarilar.includes(KAYMA_UYARISI) ? "; sayfa okunamamış da olabilir" : "");

/** Kısa söz için kalması gereken süre: Sayıştay'ın her araması (jeton + form) 5–8 sn sürer. */
const kisaSozPayi = (kurum: ListeKurumu): number => (kurum === "sayistay" ? 15_000 : SAYFA_ISTEGI_PAYI_MS);

/** Sorguda `2026/40` gibi bir numara yazıyor. */
const NUMARA_IZI = /[0-9]{4}\s?[/-]\s?(?:[0-9]|[İIY]K|DK)/i;

/** Sayfası olmayan aramanın (RTÜK) sonucunu azaltmanın, eldeki aramaya uyan yolu. */
function tekSayfaNotu(a: Arama): string {
  const oneri = a.sorgu === "" ? "tarih aralığını daraltın ya da sorgu ekleyin" : tarihli(a) ? "sorguyu ya da tarih aralığını daraltın" : "sorguyu daraltın ya da tarih süzgeci verin";
  return `yalnız ilk ${a.ayar.sayfa_satiri} sonuç verilir; ${oneri}`;
}

/** Yalnız yılla süzen sitede ne uygulandığı: yarım yıllık aralık bütün yılı getirir ve listede gün yazmadığından fazlası süzülemez. Site süzgeci yok saymış olabilir: dönen kararlar uymuyorsa uygulandığı söylenmez. */
function suzgecNotlari(a: Arama, gelen: number): void {
  const { kurum, g, sorgu } = a;
  const [bas, bit] = [g.tarih_baslangic?.slice(0, 4), g.tarih_bitis?.slice(0, 4)];
  const aralik = bas === undefined ? `${bit} ve öncesi` : bit === undefined ? `${bas} ve sonrası` : bas === bit ? bas : `${bas}–${bit}`;
  const { farklar } = a.bilgi;
  for (const f of farklar) {
    const oran = `${f.uymayan}/${f.gelen}`;
    a.uyarilar.push("filtre_yok_sayildi");
    a.notlar.unshift(f.alan === "yil" ? `${kurum}: site yıl süzgecini uygulamamış olabilir (istenen ${aralik}): başka yılın kararı ${oran}` : `${kurum}: özetinde «${sorgu}» geçmeyen karar ${oran}: site aramayı uygulamamış ya da sözü karar metninde bulmuş olabilir`);
  }
  if (!tarihli(a) || !YILLA_ARANAN.has(kurum) || farklar.some((f) => f.alan === "yil")) return;
  a.notlar.push(gelen === 0 ? `${kurum}: tarih süzgeci siteye yıl olarak gönderildi (${aralik})` : `${kurum}: tarih süzgeci yıl olarak uygulandı (${aralik}); listede gün yazmaz, aralığın dışında kalan karar da gelebilir`);
}

const satirdaYazan = (s: Satir): string => (s.tip === "karar" ? `${basligi(s)} ${s.karar_no ?? ""} ${s.esas_no ?? ""}` : basligi(s));
const aksansiz = (metin: string): string => normalMetin(metin).normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
/** Sözü taşıyan satır sayısı. Ekli biçimi, sözcüğün parçası (`ücretsiz`) ve aksansız yazımı (`ucret`) da sayılır: site öyle arıyor olabilir. */
function tasiyanSayisi(satirlar: readonly Satir[], soz: string): number {
  const kokten = new Set(basligaUyanlar(satirlar, soz, satirdaYazan));
  return satirlar.filter((s) => kokten.has(s) || aksansiz(satirdaYazan(s)).includes(aksansiz(soz))).length;
}

/** Numarasıyla tek belirtece inen söz (`8. maddesinin` → `madde_8`): başlıkta yazsa da bulunmaz; pek çok başlıkta yazdığından bulunması da sitenin aradığını göstermez. */
const NUMARA_SOZU = /^(?:madde|say[ıi]l)/;

/**
 * Site aramayı uygulamadan listesini vermiş olabilirse bunu söyleyen not, değilse `null` (`uyusmazlik.ts: aramaUygulanmadiMi` ile aynı kuşku). Aranan alan satırda yazıyorsa (`satirdan`) hiçbir satır hiçbir ayırt edici
 * sözü (`NUMARA_SOZU` değildir) taşımıyordur (`suzdu`: ilk sayfa dolmadıysa site süzmüştür, kuşku yerine kısa not düşer); hepsinin konusu künyede kesildiyse (`…`) söz kesilen yerde olabilir, bir şey denmez. Her sitede: dönen kararlar aramasız listenin aynısıdır; her satır bütün sözleri taşıyorsa sonuç yine doğrudur.
 */
function aramaKuskusu({ kurum, sorgu }: Arama, satirlar: readonly Satir[], aramasiz: readonly Satir[], satirdan: boolean, suzdu: boolean): { kusku: boolean; not: string } | null {
  const sozler = sorgu.split(/\s+/).map((yazim) => ({ yazim, normal: normalMetin(yazim) })).filter((s) => s.normal.length > 1 && !durakMi(s));
  if (satirlar.length === 0 || sozler.length === 0) return null;
  const tasiyanlar = sozler.map((s) => tasiyanSayisi(satirlar, s.yazim));
  const ayirtEden = tasiyanlar.filter((_, i) => !NUMARA_SOZU.test(sozler[i]!.normal));
  const yazmiyor = satirdan && Math.max(...ayirtEden) === 0 && // hepsi `NUMARA_SOZU` ise -Infinity
    satirlar.some((s) => !basligi(s).endsWith("…") && !basligi(s).includes("[…]")); // kesik ya da gizli konu sözü saklıyor olabilir
  const ayni = satirlar.length === aramasiz.length && satirlar.every((s, i) => s.kimlik === aramasiz[i]!.kimlik) && tasiyanlar.some((n) => n < satirlar.length);
  if (!yazmiyor && !ayni) return null;
  if (!ayni && suzdu) return { kusku: false, not: `${kurum}: sözün geçtiği yer bu özette görünmüyor, kararı açıp bakın` };
  const neden = yazmiyor ? "dönen kararların konusunda ve numaralarında sorgunun ayırt edici sözü yazmıyor" : "bunlar aramasız listenin kararları. Ya da sözünüz hemen her kararda geçiyor";
  return { kusku: true, not: `yok_sayilan_filtre: ${kurum}: sorgu (site aramayı uygulamamış olabilir; ${neden}). Kararın kendisine bakmadan dayanmayın; ayırt edici söz ekleyin ya da karar numarasıyla arayın` };
}

/** Sayıştay ilam numarasını satırın künyesinde yazar (`adaptorler/sayistay.ts`); dönen satır onunla karşılaştırılır: site süzgeci bırakırsa başka ilam «bulundu» denmesin. */
const ilamiTasiyan = (ilam: string): ((s: Satir) => boolean) => {
  const kalip = new RegExp(`(?:^|; )ilam no ${ilam}(?![0-9])`);
  return (s) => s.tip === "karar" && kalip.test(s.daire ?? "");
};

/** Konu ya da tarih sitenin aramasında. Başlık alanı ayrı olmayan sitede (TBB: tek kutu, metinde aramaz) ikinci istek yoktur. */
async function sitedeAra(a: Arama): Promise<Sonuclanan> {
  const { kurum, sorgu, g, ayar } = a;
  const { sayfa = 1, tarih_baslangic, tarih_bitis } = g;
  const { yontem, baslik } = ayar.arama!;
  const tekSayfa = yontem === "post" && !FORMU_SAYFALI.has(kurum);
  if (tekSayfa && sayfa > 1) throw new GirdiHatasi([`sayfa: ${kurum} aramasında ${tekSayfaNotu(a)}`]);
  const siteTarihli = TARIHLE_ARANAN.has(kurum);
  const suzme = siteTarihli ? [] : sayfadaSuzme(a);
  const ek = {
    ...(siteTarihli && tarih_baslangic !== undefined ? { tarih_bas: tarih_baslangic } : {}),
    ...(siteTarihli && tarih_bitis !== undefined ? { tarih_bit: tarih_bitis } : {}),
    ...(sayfa === 1 ? {} : { sayfa }),
  };
  // Aramasız liste yalnız önbellekten: karşılaştırmak için istek atılmaz.
  const sakli = sorgu === "" ? null : await onbellektekiYanit(a.ctx, a.butce, a.onbellek, { kaynak: kurum, islem: "ara", parametreler: sayfa === 1 ? {} : { sayfa } });
  const aramasiz = sakli?.tamam === true && sakli.islem === "ara" ? sakli.veri.ogeler.filter(satirMi) : [];
  /** Site söze hiç sonuç vermedi (süzgecin boşalttığı sayfa böyle değildir). */
  let siteBos = false;
  const ilam = kurum === "sayistay" ? sayistayIlamNosu(sorgu) : null;
  const sonuclandir = ({ parca: gelen, satirlar: hepsi }: Liste, baslikta: boolean, kisaSozle = false): Sonuclanan => {
    if (!gelen.tamam) return dusen(gelen);
    siteBos = hepsi.length === 0 && gelen.toplam === 0;
    let [parca, satirlar] = [gelen, hepsi];
    if (ilam !== null) {
      satirlar = hepsi.filter(ilamiTasiyan(ilam));
      if (satirlar.length < hepsi.length) {
        const neden = `dönen ${hepsi.length} satırın ${satirlar.length === 0 ? "hiçbiri" : `${satirlar.length}'${iyelikEki(satirlar.length)}`} ${ilam} numaralı ilamdan, site süzgeci uygulamamış olabilir. Resmî arama: ${ayar.adres}`;
        if (satirlar.length === 0) {
          a.notlar.unshift(`${kurum}: bakılamadı: sitede ilam numarasıyla süzme doğrulanamadı; ${neden}. Bu, böyle bir ilam olmadığını göstermez`);
          return { parca: hatali(a, "indeks_yok") };
        }
        a.ihtiyat = true;
        a.notlar.unshift(`${kurum}: toplam alt sınırdır: ${neden}`);
        parca = { ...parca, toplam: satirlar.length, uyarilar: benzersiz([...parca.uyarilar, TAVAN_UYARISI]) };
      }
    }
    // Bu sitede (TBB) anlamsız söz 0 döndürür: tek sayfaya sığan küme süzülmüş kümedir.
    const suzdu = SATIRDAN_DENETLENEN.has(kurum) && sayfa === 1 && hepsi.length < (ayar.sayfa_satiri ?? 0) && gelen.toplam <= hepsi.length && !gelen.uyarilar.includes(TAVAN_UYARISI);
    const kusku = YILLA_ARANAN.has(kurum) ? null : aramaKuskusu(a, satirlar, aramasiz, baslikta || SATIRDAN_DENETLENEN.has(kurum), suzdu);
    if (kusku?.kusku === true) a.uyarilar.push(KAYMA_UYARISI, "filtre_yok_sayildi");
    if (kusku !== null) a.notlar.unshift(kusku.not);
    const uyan = YILLA_ARANAN.has(kurum) ? satirlar : tariheGore(a, satirlar); // satırında gün yazmaz
    // Siteye giden aralığın uygulandığı satırdan denetlenir. Çıkarılan satır varsa sitenin toplamı süzülmemiştir, aralığı daraltmak da işe yaramaz.
    const cikarildi = siteTarihli && uyan.length < satirlar.length;
    const disarida = siteTarihli ? satirlar.filter((s) => tarihi(s) !== null).length - uyan.length : 0;
    if (disarida > 0 && kurum === "sayistay") a.notlar.push(`sayistay: site yalnız yılla süzer; gün aralığının dışındaki ${disarida} karar çıkarıldı. Yalnız sitenin verdiği ${satirlar.length} karara bakıldı, aralıkta başka karar da olabilir. Resmî arama: ${ayar.adres}`);
    else if (disarida > 0) a.notlar.push(`${kurum}: site tarih aralığını uygulamadı: dışındaki ${disarida} karar çıkarıldı. Yalnız sitenin verdiği ${satirlar.length} karara bakıldı, aralıkta başka karar da olabilir. Resmî arama: ${ayar.adres}`);
    else if (!kisaSozle && satirlar.length === hepsi.length && parca.uyarilar.includes(TAVAN_UYARISI)) a.notlar.push(tekSayfa ? `${kurum}: aramada ${tekSayfaNotu(a)}` : tavanNotu(a, sayfa));
    a.notlar.push(...aramaSiniri(a));
    suzgecNotlari(a, satirlar.length);
    if (!kisaSozle) devamNotu(a, parca.toplam, sayfa); // toplam kısa sözlerindir: devamını onların notu söyler
    return { parca: { ...parca, ogeler: uyan, ...(cikarildi ? { toplam: uyan.length } : {}), uyarilar: [...tekil(parca.uyarilar), ...(cikarildi ? ["istemci_tarafi_suzme"] : satirlar.length > 0 ? suzme : [])] } };
  };
  const tekArama = async (): Promise<Sonuclanan> => {
    const l = await listeOku(a, { ...(sorgu === "" ? {} : { metin: sorgu }), ...ek });
    if (l.parca.tamam && l.parca.toplam === 0) {
      if (sorgu !== "") a.uyarilar.push("sorgu_dar_olabilir");
      const kuskulu = `bu, böyle bir karar olmadığını göstermez${okunamamisSozu(a, l.parca)}`;
      const numaraOnerisi = !NUMARA_IZI.test(sorgu) ? "" : kurum === "sayistay" ? ". Sitede karar numarasıyla aranmaz; ilam numarasını biliyorsanız «İlam No: 409» biçiminde yazın" : ". Karar numarası arıyorsanız yalnız numarayı yazın (örn. 2026/907)";
      a.notlar.unshift(sorgu === "" ? `${kurum}: bu tarih aralığında karar gelmedi; ${kuskulu}` : `${kurum}: «${sorgu}» sitenin aramasında bulunmadı; ${kuskulu}. Kararın konusunu bir iki sözcükle yazın ya da sorgusuz listeleyin${numaraOnerisi}`);
      a.ihtiyat = true;
    }
    return sonuclandir(l, false);
  };

  const once = { notlar: a.notlar.length, uyarilar: a.uyarilar.length, ihtiyat: a.ihtiyat };
  const sonuc = await (sorgu !== "" && baslik !== null && sayfa === 1 ? metindeSonraBaslikta(a, ek, sonuclandir) : tekArama());
  if (!siteBos || sorgu === "" || a.kisaSoz === undefined) return sonuc;
  const kisa = await a.kisaSoz({
    sorgu,
    sayfa,
    ara: async (soz) => {
      const { parca } = await listeOku(a, { metin: soz, ...ek });
      return { parcalar: [parca], son: a.son, eksik: a.eksik, bilgi: a.bilgi, adres: a.adres };
    },
    sureVar: () => sureVar(a, kisaSozPayi(kurum)),
  });
  if (kisa === null) return sonuc;
  const { secilen, notlar, sureYetmedi } = kisa;
  if (secilen === null) {
    a.notlar.push(...notlar);
    return { ...sonuc, sureYetmedi: sonuc.sureYetmedi === true || sureYetmedi };
  }
  // İlk aramanın «bulunmadı» notu ve uyarısı düşer: yerine kısa sözlerin listesi geçer.
  a.notlar.splice(once.notlar);
  a.uyarilar.splice(once.uyarilar);
  a.ihtiyat = once.ihtiyat;
  const { son, eksik, bilgi, adres } = secilen.son;
  Object.assign(a, { son, eksik, bilgi, adres, sorgu: secilen.sorgu });
  const yeni = sonuclandir({ parca: secilen.parca, satirlar: secilen.parca.ogeler.filter(satirMi), onbellekten: false }, false, true);
  a.sorgu = sorgu;
  a.uyarilar.push("sorgu_dar_olabilir");
  const toplamVar = yeni.parca.tamam && yeni.parca.ogeler.length > 0 && yeni.parca.toplam === secilen.parca.toplam;
  a.notlar.unshift(...notlar, ...(kisa.bulunanNotlari?.(toplamVar) ?? []));
  return { ...yeni, sureYetmedi };
}

// --- liste -------------------------------------------------------------------------------------------------------------------

/** Aynı numaralı ya da iki adlı belgeler listenin başka yerinde de olabilir: uyarı yalnız gösterilenlerde varsa düşer (`aramaZarfi`). */
const tekil = (uyarilar: readonly string[]): string[] => uyarilar.filter((u) => u !== "eslesme_belirsiz");
const tavanNotu = (a: Arama, sayfa: number): string => `${a.kurum}: toplam alt sınırdır; sonraki ${a.ayar.tip === "karar" ? "kararlar" : "belgeler"} için sayfa: ${sayfa + 1}`;
/** Toplamı ve sayfası olan formda (TİHEK) devamı; öbür kurumlarda bunu `TAVAN_UYARISI` söyler. */
function devamNotu({ kurum, ayar, notlar }: Arama, toplam: number, sayfa: number): void {
  if (FORMU_SAYFALI.has(kurum) && toplam > sayfa * (ayar.sayfa_satiri ?? Infinity)) notlar.push(`${kurum}: toplam ${toplam} karar; sonrası için sayfa: ${sayfa + 1}`);
}
const basligi = (s: Satir): string => (s.tip === "karar" ? (s.daire ?? "") : s.baslik);

const GENELGE_SOZU = /^genelge\p{L}*$/u;
/** Kurumun bütün belgelerinin türünü söyleyen sözler (`normalMetin` biçiminde): ayırt etmezler, başlıkta da yazmayabilirler (valiliklerinki `EMIR_SOZLERI`dir). Başka kurumda aynı söz konudur (cigm: «adli kontrol kararları»). */
const TUR_SOZU: Readonly<Partial<Record<ListeKurumu, RegExp>>> = {
  hsk: /^(?:[ıi]lke(?:ler[ıi]?)?|karar(?:lar)?(?:[ıi]n?(?:[ıi]n)?)?)$/u,
  cigm: GENELGE_SOZU,
  higm: GENELGE_SOZU,
  arabuluculuk: /^tar[ıi]fe\p{L}*$/u,
  bilirkisilik: GENELGE_SOZU,
  yuksekogretim: /^(?:usul(?:ler)?[ıiuü]?|esas(?:lar)?[ıi]?)$/u,
  kgk: /^duyuru\p{L}*$/u,
  ...BELEDIYE_SOZLERI,
};
/** Numaranın yanındaki sözler. `169 sayılı` tek belirteçtir (kanun numarası) ve `169 Nolu Genelge` başlığına uymazdı. */
const NUMARA_ARDI = /(?<=[0-9])\s+(?:say[ıiİ]l[ıiİ]|numaral[ıiİ]|no['’. ]{0,2}lu|no)(?![\p{L}\p{N}])/giu;
const NUMARA_ONU = /(?<![\p{L}\p{N}])(?:no|numaras[ıiİ]|say[ıiİ](?:s[ıiİ])?)[.:]?\s{0,3}(?=[0-9])/giu;

/** Sorgunun başlıkta geçmesi gereken sözleri; yalnız belgenin türünü söylüyorsa `""`. */
function baslikSozleri(kurum: ListeKurumu, sorgu: string): string {
  const tur = EMIR_SOZLERI.get(kurum) ?? TUR_SOZU[kurum];
  const sozler = sorgu.replace(NUMARA_ARDI, " ").replace(NUMARA_ONU, " ").split(/\s+/).map((yazim) => ({ yazim, normal: normalMetin(yazim) })).filter((s) => s.normal !== "");
  const kalan = sozler.filter((s) => tur?.test(s.normal) !== true);
  return kalan.length < sozler.length && kalan.every(durakMi) ? "" : kalan.map((s) => s.yazim).join(" ");
}

/** Bütün sözcükleri başlığında geçen satırlar, sıraları korunarak. */
export function basligaUyanlar<T>(satirlar: readonly T[], sozler: string, oku: (s: T) => string): T[] {
  const basliklar = satirlar.map((s) => ({ baslik: oku(s), govde: "" }));
  const uyan = new Set(bolumSuz(basliklar, sozler));
  return satirlar.filter((_, i) => uyan.has(basliklar[i]!));
}

// Genel emir: yıl, numara ve il
const YIL_SOZU = /^(?:19|20)[0-9]{2}(?: (?:19|20)[0-9]{2})*$/;
/** Başlık sözlerinden yıllar (`2025`, `2024-2025`) ve kalan konu. Başka belgede yıl da konudur (`2026 yılı tarifesi`). */
function yillariAyir({ ayar }: Arama, sozler: string): { yillar: string[]; konu: string } {
  const parcalar = ayar.sinif === "genel_emir" ? sozler.split(" ").map((yazim) => ({ yazim, normal: normalMetin(yazim) })) : [];
  const yillar = parcalar.filter((p) => YIL_SOZU.test(p.normal)).flatMap((p) => p.normal.split(" "));
  if (yillar.length === 0) return { yillar, konu: sozler };
  const konu = parcalar.filter((p) => !YIL_SOZU.test(p.normal));
  return { yillar: benzersiz(yillar), konu: konu.every(durakMi) ? "" : konu.map((p) => p.yazim).join(" ") };
}
/** Emrin yılı: numarasından, numarası yoksa tarihinden; ikisi de yazmıyorsa `null`. */
const emirYili = (s: Satir): string | null => (s.tip === "karar" ? null : ((s.sayi ?? s.tarih)?.slice(0, 4) ?? null));
/** O yılların emirleri; yılı bilinmeyen emrin başlığında o yıl tek başına yazıyorsa (`Genel Emir-2024-…`) o da. `konulu`: konu da aranıyorsa başlığında o yılı anan her emir (`2025 yılı av sezonu`). Yıl yoksa satırların hepsi. */
function yilinEmirleri(satirlar: readonly Satir[], yillar: readonly string[], konulu: boolean): Satir[] {
  if (yillar.length === 0) return [...satirlar];
  const baslikta = new RegExp(`(?<![0-9./])(?:${yillar.join("|")})(?![0-9./])`);
  return satirlar.filter((s) => {
    const yil = emirYili(s);
    return (yil !== null && yillar.includes(yil)) || ((yil === null || konulu) && baslikta.test(basligi(s)));
  });
}
const numaraliBaslik = (s: Satir): string => (s.tip === "karar" ? basligi(s) : `${s.sayi ?? ""} ${s.baslik}`);
/** `normalMetin` biçiminde, `ı` yerine `i`. */
const ILLER: ReadonlySet<string> = new Set(
  (
    "adana adiyaman afyonkarahisar ağri aksaray amasya ankara antalya ardahan artvin aydin balikesir bartin batman bayburt bilecik bingöl bitlis bolu burdur bursa çanakkale çankiri çorum denizli diyarbakir düzce edirne " +
    "elaziğ erzincan erzurum eskişehir gaziantep giresun gümüşhane hakkari hatay iğdir isparta istanbul izmir kahramanmaraş karabük karaman kars kastamonu kayseri kilis kirikkale kirklareli kirşehir kocaeli konya kütahya " +
    "malatya manisa mardin mersin muğla muş nevşehir niğde ordu osmaniye rize sakarya samsun siirt sinop sivas şanliurfa şirnak tekirdağ tokat trabzon tunceli urfa uşak van yalova yozgat zonguldak"
  ).split(" "),
);
/** İl adından sonra gelince onu yer adı yapan sözler, iyelik ekiyle ya da kısaltmayla: `Ordu Caddesi`, `Gaziantep yolunda`. `Ankara sokağa çıkma yasağı`nda söz konunundur. */
const YER_SOZU = /^(?:cad|cd|mah|sok|sk|bulv|blv|(?:(?:cadde|mahalle|köprü)s[iü]|(?:sokağ|bulvar|meydan|kavşağ|park)ı|(?:oto)?yolu)(?:n\p{L}*)?)$/u;
/** Valiliğe sorulan, başlıklarda geçmeyen başka bir ilin adı (kendi ili `EMIR_SOZLERI`ndedir, buraya gelmez). */
function baskaIl({ ayar }: Arama, konu: string): string | undefined {
  const sozler = ayar.sinif === "genel_emir" ? normalMetin(konu).split(" ") : [];
  return sozler.find((s, i) => ILLER.has(s.replaceAll("ı", "i")) && !YER_SOZU.test(sozler[i + 1] ?? ""));
}

/** Numarası yazmayan, tarihiyle anılan genel emir (`4 Eylül 2025 tarihli genel emir`): tarih başlıkta yazmaz, listenin kendi sütunundadır. */
function tarihliAtifNotu({ kurum, ayar, sorgu }: Arama): string[] {
  const yazilan = ayar.sinif === "genel_emir" ? atifTarihi(sorgu) : null;
  if (yazilan === null) return [];
  if (ayar.alanlar.tarih === null) return [`${kurum} listesinde tarih yazmaz: emri numarasıyla ya da konusuyla sorun`];
  const gun = trTarihOku(yazilan.replace(/[/-]/g, "."));
  if (gun === null) return [`${kurum}: sorgudaki tarih takvimde yok ya da okunamadı; tarihi düzeltip tarih süzgeciyle sorun`];
  return [`${kurum}: sorgudaki tarih başlıklarda arandı, emrin kendi tarihi değildir; tarih süzgeciyle sorun: tarih_baslangic ve tarih_bitis ${gun}, sorguda tarih olmadan`];
}

/** En çok bu kadar belgelik listede, hiçbir başlık uymadıysa belgelerin hepsi verilir: seçmek okura kalır, ikinci çağrı gerekmez. */
const KISA_LISTE = 10;

const gunYaz = (gun: string): string => gun.split("-").reverse().join(".");
/**
 * Dökümü bilinen listede (KGK) ne verildiği ve hangi günlere bakıldığı. Sayfa yalnız en yeni duyuruları gösterir: sorulan dönem en eskisinden önce başlıyorsa o günlere bakılamamıştır. Boş sonuç kesin değildir,
 * aranan duyuru verilmeyen türden olabilir. Yılın ilk iki ayında önceki yılın duyuruları sayfadan yeni kalkmıştır. Dönüş: bakılamayan gün var mı?
 */
function dokumNotlari(a: Arama, bosMu: boolean): boolean {
  const { kurum, g, ayar } = a;
  const { dokum: d } = a.bilgi;
  if (d === null) return false;
  const [yil, ay] = istanbulZamani(saatAl(a.ctx).simdi()).split("-") as [string, string];
  a.ihtiyat ||= YILI_GOSTEREN.has(kurum) && ay <= "02";
  const ad = ayar.sinif ?? "belge";
  const gunler = d.enEski === null ? null : `${gunYaz(d.enEski)}–${gunYaz(d.enYeni!)}`;
  const sozler = [
    `sayfada ${d.satir} ${ad} var${gunler === null ? "" : ` (${gunler})`}`,
    ...(d.suzulen === 0 ? [] : [`${d.suzulen}'${iyelikEki(d.suzulen)} verilmedi: ${SUZULEN_TURU[kurum] ?? "başka türden"}`]),
    ...(d.baglantisiz === 0 ? [] : [`${d.baglantisiz} duyurunun bağlantısı belge değil: başlığı verildi, metni açılmaz`]),
  ];
  if (d.satir > 0) a.notlar.push(`${kurum}: ${sozler.join("; ")}`);
  if (d.satir === d.suzulen) {
    a.notlar.unshift(`${kurum}: sayfada ${yil} yılının verilebilecek duyurusu henüz yok; önceki yılın duyurularına bakılamadı, resmî sayfada yılı seçin: ${a.adres}`);
    return tarihli(a) && (g.tarih_baslangic ?? "") < `${yil}-01-01`;
  }
  const bakilamayan = d.enEski !== null && tarihli(a) && (g.tarih_baslangic ?? "") < d.enEski;
  if (bakilamayan) a.notlar.unshift(`${kurum}: liste yalnız ${gunler} tarihleri arasını gösterir; sorulan dönemin ${gunYaz(d.enEski!)} öncesine bakılamadı, bu, o günlerde ${ad} olmadığını göstermez. Resmî sayfa: ${a.adres}`);
  a.ihtiyat ||= bakilamayan || bosMu;
  return bakilamayan;
}

/** Yılın tarifesi önce Resmî Gazete'de çıkar, kurumun sayfasına sonra eklenir: `istenen` yılın (yoksa bu yılın) tarifesi listede yoksa eskisi yürürlükteki sanılmasın. */
function tarifeNotu(a: Arama, satirlar: readonly Satir[], istenen?: number): void {
  if (a.ayar.sinif !== "tarife" || satirlar.length === 0) return;
  const bu = Number(istanbulZamani(saatAl(a.ctx).simdi()).slice(0, 4));
  const [yil, enYeni] = [istenen ?? bu, Math.max(...satirlar.map((s) => (s.tip === "karar" ? 0 : Number(s.sayi))))];
  if (!(enYeni < yil && yil <= bu + 1)) return;
  a.ihtiyat = true;
  a.notlar.push(`${a.kurum}: listedeki en yeni tarife ${enYeni} yılınındır; ${yil} tarifesi çıkmış olabilir, Resmî Gazete'ye bakın`);
}

/** Listenin kendisi; sorgu varsa (sitesi aramasız kurum) yalnız başlığı uyanlar, genel emirde yıl yazıldıysa yalnız o yılınkiler. */
async function listede(a: Arama): Promise<Sonuclanan> {
  const { kurum, sorgu } = a;
  const { sayfa = 1 } = a.g;
  const tekSayfa = a.ayar.sayfa_satiri === null;
  const suzme = sayfadaSuzme(a);
  const govde = tekSayfa || sayfa === 1 ? {} : { sayfa };
  const { yillar, konu: sozler } = yillariAyir(a, baslikSozleri(kurum, sorgu));
  const yilSozu = `${yillar.join(", ")} yılının`;
  const basliktan = (satirlar: readonly Satir[]): Satir[] => {
    const yilinki = yilinEmirleri(satirlar, yillar, sozler !== "");
    return sozler === "" ? yilinki : basligaUyanlar(yilinki, sozler, a.ayar.sinif === "genel_emir" ? numaraliBaslik : basligi);
  };
  let l = await listeOku(a, govde);
  if (l.onbellekten && basliktan(tarihli(a) ? tariheUyanlar(a, l.satirlar) : l.satirlar).length === 0) l = await listeOku(a, govde, true);
  const { parca, satirlar } = l;
  if (!parca.tamam) return dusen(parca);

  tarifeNotu(a, satirlar);
  const tarihten = tariheGore(a, satirlar);
  const suzulen = yilinEmirleri(tarihten, yillar, false);
  let uyan = basliktan(tarihten);
  const bakilamayan = dokumNotlari(a, uyan.length === 0);
  if (satirlar.length === 0 && a.bilgi.dokum !== null) return { parca: bakilamayan ? hatali(a, "indeks_yok") : bos(a, suzme) }; // yılın ilk günleri: boş liste ancak o zaman gelir
  let kapsam: KonuKapsami | undefined;
  const yildakiler = yilinEmirleri(satirlar, yillar, false); // tarih süzgecinden önce: «listede yok» sözü listenin tamamı içindir
  const yilsiz = yillar.length === 0 ? 0 : satirlar.filter((s) => emirYili(s) === null && !yildakiler.includes(s)).length;
  if (yilsiz > 0) a.notlar.push(`${kurum}: ${yilsiz} emrin yılı listede kesin yazmıyor, yıl süzgecine girmedi`);
  if (yillar.length > 0) a.notlar.unshift(`${kurum}: yalnız ${yilSozu} emirlerine bakıldı; yıl emrin numarasından, numarası yoksa tarihinden okunur`);
  else if (sorgu !== "" && sozler === "") a.notlar.unshift(`${kurum}: sorguda yalnız belge türü yazıyor; ${parca.uyarilar.includes(KAYMA_UYARISI) ? "okunabilen belgeler" : "listenin tamamı"} verildi`);
  if (sozler !== "") {
    const harfNotu = tekHarfNotu(sozler);
    if (harfNotu !== null) a.notlar.unshift(`${kurum}: ${harfNotu}`);
    a.notlar.unshift(`${kurum}: site aramasız; yalnız başlıklarda arandı`);
    const il = uyan.length === 0 ? baskaIl(a, sozler) : undefined;
    if (il === undefined) a.notlar.push(...tarihliAtifNotu(a));
    const kisaListe = tekSayfa && sayfa === 1 && suzulen.length > 0 && suzulen.length <= KISA_LISTE;
    const elenen = uyan.length === 0 && tarihli(a) ? basliktan(satirlar).length : 0;
    if (elenen > 0) {
      a.ihtiyat = true;
      a.notlar.push(`${kurum}: listede başlığı uyan ${elenen} belge var, tarih süzgecine girmedi; tarih süzgeci olmadan sorun`);
    }
    if (uyan.length === 0 && il === undefined && elenen === 0 && !kisaListe) {
      const uyar = ekFarkiylaUyanlar(suzulen.map(basligi), sozler);
      uyan = suzulen.filter((_, i) => uyar[i]);
      if (uyan.length > 0) {
        a.uyarilar.push("eslesme_belirsiz");
        a.ihtiyat = true;
        a.notlar.push(`${kurum}: sorgu başlıklarda aynen geçmiyor; ekleri atılınca ${uyan.length} başlığa uydu, başlığın aranan konu olduğuna siz bakın`);
      }
    }
    if (uyan.length === 0) {
      if (elenen === 0) a.uyarilar.push("sorgu_dar_olabilir"); // başlığı uyan belgeyi eleyen tarihtir: uyarı ajana sorguyu genişlettirirdi
      if (parca.uyarilar.includes(KAYMA_UYARISI)) {
        a.uyarilar.push(KAYMA_UYARISI);
        if (elenen > 0) return { parca: hatali(a, "indeks_yok") };
        const eksigi = a.eksik === null ? [", ama listede okunamayan satır olabilir", ` Resmî liste: ${a.adres}`] : ["", ""]; // satır sayısı ve adres `eksik` notunda yazar
        a.notlar.push(`${kurum}: hiçbir başlıkta bulunmadı${eksigi[0]}: okunan ${satirlar.length} belgeye bakıldı, bu, böyle bir belge olmadığını göstermez.${eksigi[1]}`);
        return { parca: hatali(a, "indeks_yok") };
      }
      if (il !== undefined) {
        a.notlar.push(`${kurum} yalnız kendi ilinin emirlerini taşır; «${il}» hiçbir başlıkta geçmiyor`);
        return { parca: bos(a, []) };
      }
      if (kisaListe) {
        uyan = suzulen;
        const not = `${kurum}: sorgu ${elenen > 0 ? "bu tarih aralığındaki " : ""}hiçbir başlıkta bulunmadı; ${yillar.length > 0 ? `${yilSozu} emirlerinin` : "liste kısa olduğundan"} tamamı (${uyan.length} belge) verildi, eşleşme sayılmaz`;
        a.notlar.unshift(not);
        kapsam = { tur: "kisa_liste", not };
      } else if (elenen === 0) a.notlar.push(`${kurum}: hiçbir başlıkta bulunmadı; bu, olmadığını göstermez: başlıkta başka sözle geçebilir. ${a.bilgi.dokum === null ? `Sorgusuz çağrı listedeki ${satirlar.length} belgenin hepsini verir` : `Verilen ${satirlar.length} duyuruya bakıldı; sorgusuz çağrı hepsini verir`}`);
    }
  }
  if (bakilamayan && uyan.length === 0) return { parca: hatali(a, "indeks_yok") };
  const birimAdi = (s: Satir): boolean => basligi(s).includes(KLASORDEN_TUR);
  const birimler = sozler === "" || kapsam !== undefined ? [] : uyan.filter(birimAdi);
  if (birimler.length > 0) {
    a.ihtiyat = true;
    a.notlar.push(`${kurum}: eşleşen ${uyan.length} başlığın ${birimler.length} tanesi yalnız birim adıdır, türü klasöründen okundu: birimin görev düzenlemesidir, konunun kuralı sayılmaz`);
    uyan = [...uyan.filter((s) => !birimAdi(s)), ...birimler];
  }
  if (yillar.length > 0 && suzulen.length === 0 && uyan.length === 0) {
    const neden = [
      ...(LISTESI_KISMI.has(kurum) ? ["sayfa yalnız en yeni belgeleri gösterir"] : []),
      ...(parca.uyarilar.includes(KAYMA_UYARISI) ? ["listede okunamayan satır olabilir"] : []),
      ...(yilsiz > 0 ? ["yılı yazmayan emir o yılın olabilir"] : []),
    ].join("; ");
    a.ihtiyat = true;
    if (yildakiler.length > 0) a.notlar.push(`${kurum}: listede ${yilSozu} ${yildakiler.length} emri var, tarih süzgecine girmedi; tarih süzgeci olmadan sorun`);
    else if (neden !== "") {
      a.notlar.push(`${kurum}: okunan satırlarda ${yilSozu} emri yok, ama ${neden}; bu, böyle bir emir olmadığını göstermez. Resmî liste: ${a.adres}`);
      return { parca: hatali(a, "indeks_yok") };
    } else a.notlar.push(`${kurum}: listede ${yilSozu} emri yok; sorgusuz çağrı hepsini verir`);
  }
  const uyarilar = [...tekil(parca.uyarilar), ...suzme];
  if (tekSayfa) return { parca: { ...parca, ogeler: sayfa === 1 ? uyan : [], toplam: uyan.length, uyarilar }, sayfalama: { sayfa, boyut: Math.max(1, uyan.length) }, ...(kapsam === undefined ? {} : { kapsam }) };
  if (parca.uyarilar.includes(TAVAN_UYARISI)) a.notlar.push(tavanNotu(a, sayfa));
  devamNotu(a, parca.toplam, sayfa);
  return { parca: { ...parca, ogeler: uyan, uyarilar } };
}

// --- numara ------------------------------------------------------------------------------------------------------------------

/** Kurumun bağlı olduğu bakanlık: genelgesi onun adıyla da anılır. */
const BAKANLIGI: Readonly<Partial<Record<ListeKurumu, string>>> = { cigm: "Adalet Bakanlığı", higm: "Adalet Bakanlığı", arabuluculuk: "Adalet Bakanlığı", bilirkisilik: "Adalet Bakanlığı" };
/** Adın her büyüklükteki yazımı, iyelik ekiyle (`Müdürlüğünün`, `Müdürlüğü'nün`). */
const adKalibi = (ad: string): string => `${ad.replace(/[ıiIİ]/g, "[ıiIİ]").replace(/[aâ]/g, "[aâ]").replace(/ /g, "\\s+")}(?:['’]?n[ıiIİuü]n)?(?![\\p{L}\\p{N}'’])[,:]?`;
/**
 * Sorgunun kurumun kendi adı çıkarılmış hâli: bütün belgeler o kurumundur, ad başlıkta yazmaz ve numaranın okunmasını önlerdi (`Ceza İşleri Genel Müdürlüğünün 169 sayılı genelgesi`). Bakanlığın adı yalnız kurumun
 * adının ya da numaranın önündeyken çıkarılır, başka yerde konudur. Geriye aranacak söz kalmıyorsa, sitenin kendi araması varsa ve ilk dilimde sorgu olduğu gibi kalır.
 */
export function kurumAdsiz(kurum: ListeKurumu, ayar: ListeBelgeAyari, sorgu: string): string {
  if (ILK_DILIM.has(kurum) || ayar.arama !== null) return sorgu;
  const bakanlik = BAKANLIGI[kurum] === undefined ? "" : `(?:${adKalibi(BAKANLIGI[kurum])}\\s+)`;
  const adlar = [`${bakanlik === "" ? "" : `${bakanlik}?`}${adKalibi(ayar.kurum)}`, ...(bakanlik === "" ? [] : [`${bakanlik}(?=[0-9])`])];
  const kalip = new RegExp(`(?<![\\p{L}\\p{N}])(?:t\\.?\\s?c\\.?\\s+)?(?:${adlar.join("|")})`, "iu");
  if (!kalip.test(sorgu.replace(/["“”„«][^"“”„«»]*["“”»]/g, " "))) return sorgu; // tırnak içindeki ad kesin ifadenin parçasıdır
  const kalan = sorgu.replace(kalip, " ").replace(/\s+/g, " ").replace(/^[ ,]+|[ ,]+$/g, "");
  return aranacakSozVar(kalan) ? kalan : sorgu;
}

/** Sorgu bir belge numarası, künye kimliği ya da adres mi? */
export const numarasi = (kurum: ListeKurumu, sorgu: string): KurumKimligi | null => (sorgu === "" || kurum === "bddk" ? null : kurumKimligiCoz(kurum, sorgu)); // bddk numarayı kendi süzer (`bddk.ts`)

/** `E. 2026/115`, `2026/115 E.`, `Esas No: 2026/115`. */
const ESAS_YAZIMI = /^(?:e(?:sas)?[.:]?\s{0,3}(?:(?:no|numaras[ıiİ]|say[ıiİ]s[ıiİ])[.:]?\s{0,3})?([0-9][0-9 /-]{0,20})|([0-9][0-9 /-]{0,20}?)\s{0,3}e(?:sas)?\.?(?:\s{1,3}(?:say[ıiİ]l[ıiİ]|numaral[ıiİ]|no['’. ]{0,2}lu))?(?:\s{1,3}karar[ıiİ]?)?)$/i;
/** RTÜK'ün toplantı numarası (`2026/45`): karar numarası bunun ardından gelir (`2026/45-5`). */
const TOPLANTI_YAZIMI = /^(?:toplant[ıiİ]\s{0,3}(?:no|numaras[ıiİ]|say[ıiİ]s[ıiİ])?[.:]?\s{0,3})?((?:19|20)[0-9]{2})\s?[/-]\s?0{0,2}([1-9][0-9]{0,2})(?:\s{1,3}(?:say[ıiİ]l[ıiİ]|numaral[ıiİ]|no['’. ]{0,2}lu))?(?:\s{1,3}(?:toplant[ıiİ]|karar[ıiİ]?))?$/i;

/** Sitesi numarayla arayan ve kararın esas numarasını da yazan kurum (TBB): numara ikisinden biri olabilir. */
const esasliMi = ({ kurum, ayar }: { kurum: ListeKurumu; ayar: ListeBelgeAyari }): boolean => !ILK_DILIM.has(kurum) && ayar.alanlar.esas !== null && (ayar.arama?.sayi ?? null) !== null;

/** Numara, künye kimliği ya da `tr://` adresi olmadan mı yazılmış? O ikisi karar numarasından kurulur, esas numarasıyla karışmaz. */
const yalinMi = (kurum: ListeKurumu, girdi: string): boolean => !girdi.trim().startsWith("tr://") && !girdi.trim().startsWith(`${kurum}:`);
/** Başlık, belgenin kendi numarası olmadan: `2` arayana `5/2 Nolu Genelge` gelmesin. */
const sayisizBaslik = (s: Satir): string => (s.tip === "karar" || s.sayi === null ? basligi(s) : basligi(s).replace(s.sayi, " "));

type Kusku = { uyarilar: string[]; not: string };
/** Verilen kararın numarası başka bir kararın esas numarası mı, ya da olabilir mi? */
function esasKuskusu({ ogeler, uyarilar }: { ogeler: readonly Sonuc[]; uyarilar: readonly string[] }, hedef: KurumKimligi): Kusku[] {
  const oburleri = benzersiz(esasiUyanlar(ogeler, hedef).map((o) => o.kimlik));
  if (oburleri.length > 0) return [{ uyarilar: ["eslesme_belirsiz"], not: `${hedef.sayi} aynı zamanda ${oburleri.join(", ")} ${oburleri.length === 1 ? "kararının" : "kararlarının"} esas numarası` }];
  return uyarilar.includes(TAVAN_UYARISI) ? [{ uyarilar: [], not: `aramanın yalnız ilk sayfasına bakıldı; ${hedef.sayi} başka bir kararın esas numarası da olabilir` }] : [];
}

/** Tam künyede yazılan esas numarası verilen kararınkine uymuyor mu? */
function esasUyusmazligi(karar: Sonuc | null | undefined, { esas }: { esas: string }): Kusku[] {
  if (karar?.tip !== "karar" || !karar.esas_no || sayiAnahtari(karar.esas_no) === sayiAnahtari(esas)) return [];
  return [{ uyarilar: ["eslesme_belirsiz"], not: `${karar.kimlik} kararının esas numarası ${karar.esas_no}; yazılan ${esas}` }];
}

/** Numara sorgusunda işlemeyen süzgeçler. */
function numaradaYokSayilanlar(a: Arama): void {
  if (tarihli(a)) yokSayildi(a, "tarih süzgeci uygulanmadı: sorgu bir belge numarası");
  const sayfalama = [...((a.g.sayfa ?? 1) > 1 ? ["sayfa"] : []), ...(a.g.sayfa_boyutu === undefined ? [] : ["sayfa_boyutu"])];
  if (sayfalama.length > 0) yokSayildi(a, `${sayfalama.join(", ")} yok sayıldı: sorgu bir belge numarası`);
}

/** Karar numarası olmayan numaralar: TBB'de esas, RTÜK'te toplantı numarası. Sitenin numara alanına gider, dönen kararlar o numaraya göre süzülür. */
type OzelNumara = { sayi: string; ad: string; not: string; uyar: (s: Satir) => boolean };
function ozelNumara(a: Arama): OzelNumara | null {
  if (esasliMi(a)) {
    const e = ESAS_YAZIMI.exec(a.sorgu);
    const sayi = e === null ? undefined : kurumKimligiCoz(a.kurum, (e[1] ?? e[2])!)?.sayi;
    if (sayi == null) return null;
    return { sayi, ad: "esas", not: `${a.kurum}: ${sayi} esas numarası olarak arandı`, uyar: (s) => s.tip === "karar" && s.esas_no !== null && sayiAnahtari(s.esas_no) === sayiAnahtari(sayi) };
  }
  const t = a.kurum === "rtuk" ? TOPLANTI_YAZIMI.exec(a.sorgu) : null;
  if (t === null) return null;
  const sayi = `${t[1]}/${t[2]}`;
  const not = `rtuk: ${sayi} toplantı numarası olarak arandı; tek karar için karar numarasını da yazın (örn. ${sayi}-5)`;
  return { sayi, ad: "toplantı", not, uyar: (s) => s.tip === "karar" && s.karar_no !== null && sayiAnahtari(s.karar_no).startsWith(`${sayiAnahtari(sayi)}-`) };
}

async function ozelNumaraAra(a: Arama, { sayi, ad, not, uyar }: OzelNumara): Promise<Sonuclanan> {
  numaradaYokSayilanlar(a);
  a.notlar.unshift(not);
  const { parca, satirlar } = await listeOku(a, { sayi });
  if (!parca.tamam) return dusen(parca);
  a.notlar.push(...aramaSiniri(a));
  const uyan = satirlar.filter(uyar);
  if (uyan.length === 0) {
    a.uyarilar.push(...parca.uyarilar.filter((u) => u === KAYMA_UYARISI));
    a.notlar.push(`${a.kurum}: ${ad} numarası ${sayi} olan karar okunan satırlarda yok${okunamamisSozu(a, parca)}; bu, öyle bir karar olmadığını göstermez. Resmî liste: ${a.adres}`);
    return { parca: hatali(a, "indeks_yok") };
  }
  if (parca.uyarilar.includes(TAVAN_UYARISI)) a.notlar.push(`${a.kurum}: aramanın yalnız ilk sayfasına bakıldı; bu numarayla başka karar da olabilir`);
  return { parca: { ...parca, ogeler: uyan, toplam: uyan.length, uyarilar: tekil(parca.uyarilar) } };
}

async function numaraAra(a: Arama, hedef: KurumKimligi): Promise<Sonuclanan> {
  if (hedef.adres !== null) throw new GirdiHatasi(["sorgu: bu bir karar adresidir, aranmaz; kurum_karari_getir'e karar_id olarak verin"]);
  numaradaYokSayilanlar(a);
  if (a.kurum === "sayistay") {
    a.notlar.push(sayistayNoNotu(`${a.kurum}: ${hedef.sayi}`, a.ayar.adres));
    return { parca: hatali(a, "indeks_yok") };
  }
  const bulunan: Satir[] = [];
  const kunye = esasliMi(a) ? tamKunye(a.sorgu) : null;
  const kuskular: Kusku[] = [];
  const uyarilar = new Set<string>();
  let okunan: Satir[] = [];
  const cagirici = (canli: boolean): Cagir => async (_islem, govde) => {
    const { parca, satirlar } = await listeOku(a, govde, canli);
    if (!parca.tamam) return parca;
    okunan = satirlar;
    bulunan.push(...istenenSatirlar(satirlar, hedef));
    if (kunye !== null) kuskular.push(...esasUyusmazligi(bulunan[0], kunye));
    else if (esasliMi(a) && yalinMi(a.kurum, a.sorgu)) kuskular.push(...esasKuskusu(parca, hedef));
    for (const u of parca.uyarilar) if (u !== "sonuc_tavani_kesildi" && u !== "eslesme_belirsiz") uyarilar.add(u);
    const alinma = a.son?.onbellekten?.[a.kurum];
    return { tamam: true, islem: "ara", veri: { ogeler: parca.ogeler, toplam: parca.toplam, uyarilar: parca.uyarilar }, ...(alinma === undefined ? {} : { alinma }) };
  };
  const s = await kurumSatiri(hedef, a.ayar, { sor: cagirici(false), canliSor: cagirici(true) });
  if (s.tur !== "hata") a.notlar.push(...(s.tur === "satir" ? [] : [s.not]), ...aramaSiniri(a));
  if (s.tur === "satir") {
    for (const k of kuskular) {
      a.uyarilar.push(...k.uyarilar);
      a.notlar.unshift(k.not);
      a.ihtiyat = true;
    }
    return { parca: { kaynak: a.kurum, tamam: true, ogeler: bulunan, toplam: bulunan.length, uyarilar: [] } };
  }
  if (s.tur === "hata") {
    const { sebep, ayrinti } = s.sonuc;
    const parca = hatali(a, sebep, ayrinti);
    // Yalnız yıllara bölünmüş listede numaranın yılının sayfası istenir.
    return { parca: hedef.sayi === null || !a.ayar.adres.includes("{yil}") ? parca : yeniYilSayfasi(a, Number(hedef.sayi.split("/")[0]), { parca, satirlar: [], onbellekten: false }).parca };
  }
  const verilen = (satirlar: readonly Satir[]): Sonuclanan => {
    a.uyarilar.push("eslesme_belirsiz");
    return { parca: { kaynak: a.kurum, tamam: true, ogeler: [...satirlar], toplam: satirlar.length, uyarilar: [...uyarilar] } };
  };
  if (s.tur === "bakilmadi" && s.adaylar !== undefined) return verilen(s.adaylar);
  if (!ILK_DILIM.has(a.kurum) && a.ayar.arama === null && /^[0-9]+$/.test(hedef.sayi ?? "") && yalinMi(a.kurum, a.sorgu)) {
    const baslikta = basligaUyanlar(okunan, hedef.sayi!, sayisizBaslik);
    if (baslikta.length > 0) {
      a.notlar.unshift(`${a.kurum}: ${hedef.sayi} numaralı ${a.ayar.sinif ?? "belge"} bulunmadı; başlığında ${hedef.sayi} geçen ${baslikta.length} belge verildi`);
      return verilen(baslikta);
    }
  }
  if (s.tur === "yok") a.ihtiyat = true;
  tarifeNotu(a, okunan, Number(hedef.sayi));
  if (a.kurum === "reklam") a.notlar.push(`reklam: tek başına yazılan sayı bülten numarası sayılır${a.ayar.metin === "yok" ? "" : "; konu aramak için yanına sözcük yazın (örn. 6502 sayılı Kanun)"}`);
  else if (/^[0-9]+$/.test(a.sorgu)) a.notlar.push(`${a.kurum}: tek başına yazılan sayı belge numarası sayılır; konu aramak için yanına sözcük yazın`);
  if (s.tur === "yok") return { parca: bos(a, [...uyarilar]) };
  a.uyarilar.push(...uyarilar);
  return { parca: hatali(a, "indeks_yok") };
}

// --- zarf --------------------------------------------------------------------------------------------------------------------

/** Bütün kurumların ortak girdi sorunları. */
export function girdiSorunlari(kurum: ListeKurumu, ayar: ListeBelgeAyari, g: KurumKarariAraGirdisi): string[] {
  const sorgu = (g.sorgu ?? "").trim();
  const sorunlar: string[] = [];
  if (sorgu !== "" && !aranacakSozVar(sorgu)) sorunlar.push("sorgu: aranacak söz yok");
  if (ayar.arama !== null && [...sorgu].length > SITE_SORGU_AZAMI) sorunlar.push(`sorgu: ${kurum} için en çok ${SITE_SORGU_AZAMI} karakter olabilir`);
  if (g.tarih_baslangic !== undefined && g.tarih_bitis !== undefined && g.tarih_baslangic > g.tarih_bitis) sorunlar.push("tarih_baslangic: tarih_bitis'ten sonra olamaz");
  return sorunlar;
}

/** Gösterilen künyeler depoya girer. Aynı kimliği başka adresle taşıyan satır varsa girmez: biri yazılsaydı `getir` listeye bakmaz, öbürü 30 gün görünmezdi. */
async function kunyeleriSakla(a: Arama, gosterilen: readonly Satir[]): Promise<void> {
  const adresler = new Map<string, Set<string>>();
  for (const s of a.gorulen) adresler.set(s.kimlik, (adresler.get(s.kimlik) ?? new Set()).add(s.resmi_link));
  const tek = gosterilen.filter((s) => (adresler.get(s.kimlik)?.size ?? 1) === 1);
  if (tek.length > 0) await arkaPlanda(a.ctx, () => kunyeKaydet(a.ctx.env, tek), "onbellek_hatasi");
}

/** Sorgu numaraysa belgenin satırı, değilse `konu`nun sonucu. Kurumun sabit notu ile uygulanmayan `tur` süzgeci sondadır: içeriksiz toplu yanıtta en son nereye bakıldığını söyleyen ilk not düşer. */
export async function aramaZarfi(
  baglam: AracBaglami,
  g: KurumKarariAraGirdisi,
  kurum: ListeKurumu,
  ayar: ListeBelgeAyari,
  konu: (a: Arama) => Promise<Sonuclanan>,
  kisaSoz?: KisaSozYolu,
): Promise<{ zarf: Zarf; sureYetmedi: boolean; kapsam?: KonuKapsami }> {
  const yazilan = (g.sorgu ?? "").trim();
  const sorgu = kurumAdsiz(kurum, ayar, yazilan);
  const ctx: FederasyonBaglami = baglam;
  const butce = yeniButce(ctx);
  const a: Arama = { ctx, onbellek: yanitOnbellegi(), butce, kurum, ayar, g, sorgu, notlar: [], uyarilar: [], ihtiyat: false, son: null, eksik: null, bilgi: { farklar: [], dokum: null }, adres: ayar.adres, gorulen: [], istenenBulten: 0, ...(kisaSoz === undefined ? {} : { kisaSoz }) };
  try {
    const hedef = numarasi(kurum, sorgu);
    const ozel = hedef === null ? ozelNumara(a) : null;
    const s = hedef !== null ? await numaraAra(a, hedef) : ozel !== null ? await ozelNumaraAra(a, ozel) : await konu(a);
    const ogeler = s.parca.tamam ? s.parca.ogeler.filter(satirMi) : [];
    if (new Set(ogeler.map((o) => o.kimlik)).size < ogeler.length || ogeler.some(ikiAdliMi)) a.uyarilar.push("eslesme_belirsiz");
    let { parca } = s;
    if (a.eksik !== null) {
      a.uyarilar.push(KAYMA_UYARISI, a.eksik.uyari);
      a.notlar.push(a.eksik.not);
      if (parca.tamam && ogeler.length === 0 && parca.toplam === 0) parca = hatali(a, "indeks_yok"); // aranan, okunamayan satır olabilir
    }
    const alinma = a.son?.onbellekten?.[kurum];
    if (alinma !== undefined) a.notlar.push(`${kurum}: liste önbellekten, ${alinmaYaz(alinma)}`);
    if (sorgu !== yazilan) a.notlar.push(`${kurum}: kurumun adı sorgudan çıkarıldı, «${sorgu}» arandı`);
    const uygulanmayan = kurum === "tcmb" || kurum === "bddk" ? null : turNotu(kurum, ayar, g.tur); // ikisi belge belge süzer ve kendisi söyler
    if (uygulanmayan !== null) yokSayildi(a, uygulanmayan);
    const yonergeler = yonergeNotu(a, ogeler);
    if (yonergeler !== null) yokSayildi(a, yonergeler);
    a.notlar.push(...merkeziKopyaNotu(ayar, ogeler));
    if (ayar.sabit_not !== null) a.notlar.push(ayar.sabit_not);
    const zarf = zarflariBirlestir([parca], a.son?.engeller ?? {}, a.son?.bozukKanaryalar ?? new Set(), {
      simdi: saatAl(ctx).simdi(),
      sorgu: { ...g },
      notlar: a.notlar,
      uyarilar: benzersiz(a.uyarilar),
      kapsamNotu: null,
      ...(s.sayfalama === undefined ? {} : { sayfalama: [s.sayfalama] }),
    });
    await kunyeleriSakla(a, ogeler);
    const ipucu = a.ihtiyat && zarf.agent_action_hint === "auto_proceed" ? "proceed_with_caveat" : zarf.agent_action_hint;
    return { zarf: gizlilikUyarisi(kurum, { ...zarf, agent_action_hint: ipucu }, ctx.manifestler), sureYetmedi: s.sureYetmedi === true, ...(s.kapsam === undefined ? {} : { kapsam: s.kapsam }) };
  } finally {
    butce.birak();
  }
}

/** `kurum_karari_ara`nın ikinci dilim kolu. Geçersiz girdi `GirdiHatasi` fırlatır. */
export async function listeKurumuAra(baglam: AracBaglami, g: KurumKarariAraGirdisi, kurum: ListeKurumu, ayar: ListeBelgeAyari, kisaSoz?: KisaSozYolu): Promise<{ zarf: Zarf; sureYetmedi: boolean; kapsam?: KonuKapsami }> {
  const sorunlar = girdiSorunlari(kurum, ayar, g);
  if (sorunlar.length > 0) throw new GirdiHatasi(sorunlar);
  return aramaZarfi(baglam, g, kurum, ayar, async (a) => {
    if (kurum === "tcmb") return tcmbAra(a);
    if (kurum === "bddk") return bddkAra(a);
    sayfaBoyuNotu(a);
    if (tarihli(a) && ayar.alanlar.tarih === null && !TARIHLE_ARANAN.has(kurum)) {
      yokSayildi(a, `tarih süzgeci uygulanmadı: ${kurum} listesinde tarih yazmaz`);
      const { tarih_baslangic: _b, tarih_bitis: _s, ...tarihsiz } = g;
      a.g = tarihsiz;
    }
    return ayar.arama !== null && (a.sorgu !== "" || (tarihli(a) && TARIHLE_ARANAN.has(kurum))) ? sitedeAra(a) : listede(a);
  }, kisaSoz);
}

/** `toplu_sorgu`nun ayıracağı istek, en çoğudur: az harcayan iş kalanını geri verir. */
export const listeKurumuIstegi = (ayar: ListeBelgeAyari, konu: boolean, numara: boolean): number => (konu && ayar.belge_turu === "BDDK_MEVZUATI" ? BOLUM_AZAMI : konu && ayar.belge_turu === "TCMB_MEVZUATI" ? 3 : numara || (konu && ayar.arama !== null && ayar.arama.baslik !== null) ? 2 : 1);

/**
 * Açılan kararın numarası başka bir kararın esas numarası mı? Karar listeden bulunduysa o arama eldedir; künyesi depodan geldiyse site bir kez aranır. Açılan kararı bile göstermeyen arama (bakım sayfası, 0 sonuç)
 * denetim sayılmaz.
 */
async function esasDenetimi(baglam: AracBaglami, hedef: KurumKimligi, onbellek: YanitOnbellegi, butce: Butce): Promise<Kusku[]> {
  let [arama]: { ogeler: readonly Sonuc[]; uyarilar: readonly string[] }[] = [...onbellek.istek.canli.values()].flatMap((r) => (r.tamam && r.islem === "ara" ? [r.veri] : []));
  if (arama === undefined && butce.bitis - saatAl(baglam).simdi() >= SAYFA_ISTEGI_PAYI_MS) {
    const { parcalar } = await parcalariCalistir({ ...baglam, yanitOnbellegi: onbellek }, [{ kaynak: hedef.kurum, islem: "ara", parametreler: { sayi: hedef.sayi } }], butce);
    if (parcalar[0]!.tamam) arama = parcalar[0]!;
  }
  const kuskular = arama === undefined ? [] : esasKuskusu(arama, hedef);
  if (kuskular.length > 0 || (arama !== undefined && istenenSatirlar(arama.ogeler, hedef).length > 0)) return kuskular;
  return [{ uyarilar: [], not: `${hedef.sayi} başka bir kararın esas numarası da olabilir, denetlenemedi` }];
}

/**
 * `kurum_karari_getir`in ikinci dilim kolu: belge `karar_getir` gibi açılır. Belgeler kısadır: derinlik yazılmadıysa metin tam döner, `sorgu` varsa yalnız ilgili bölümler; sığmayanı imleçle sürer. Kurumun sabit
 * notunu `federasyon.ts: kurumMetniGetir` yazar, hata yanıtında da.
 */
export async function listeKurumuGetir(baglam: AracBaglami, g: KurumKarariGetirGirdisi, hedef: KurumKimligi): Promise<Zarf> {
  const ayar = listeAyari(hedef.kurum, baglam.manifestler)!;
  const { kurum: _k, karar_id: _i, ...derinlik } = g;
  const depth = g.depth ?? ((g.sorgu ?? "").trim() === "" ? "full" : "extract");
  const butce = yeniButce(baglam);
  const onbellek = yanitOnbellegi();
  try {
    const zarf = await kararGetirZarfi({ ...baglam, yanitOnbellegi: onbellek, sonAn: butce.bitis }, { ...(depth === "full" ? { max_tokens: MAX_TOKEN_AZAMI } : {}), ...derinlik, kimlik: hedef.kimlik, depth });
    const denetlenir = zarf.durum === "sonuc_var" && g.devam_imleci === undefined && hedef.sayi !== null && esasliMi({ kurum: hedef.kurum, ayar }) && yalinMi(hedef.kurum, g.karar_id!);
    const kunye = tamKunye(g.karar_id!);
    const kuskular = !denetlenir ? [] : kunye === null ? await esasDenetimi(baglam, hedef, onbellek, butce) : esasUyusmazligi(zarf.belgeler[0]?.kunye ?? zarf.sonuclar[0], kunye);
    const notlar = [...kuskular.map((k) => k.not), ...zarf.sorgu_yorumu.notlar];
    const ipucu = kuskular.length > 0 && zarf.agent_action_hint === "auto_proceed" ? "proceed_with_caveat" : zarf.agent_action_hint;
    return { ...zarf, sorgu: { ...g, depth }, uyari: benzersiz([...zarf.uyari, ...kuskular.flatMap((k) => k.uyarilar)]), sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: benzersiz(notlar) }, agent_action_hint: ipucu };
  } finally {
    butce.birak();
  }
}
