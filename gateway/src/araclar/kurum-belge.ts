// `kurum_karari_ara` ve `kurum_karari_getir`in Reklam Kurulu, Rekabet Kurulu ve SPK kolu (Tur 13, Görev 8). Kapı, girdi şeması ve KVKK `kurum-karari.ts`tedir; bu modül onu içe aktarmaz.
// Öbür kurumlar ve bütün kurumların ortak parçaları (liste isteği, tarih, numara, zarf) `kurum-liste.ts`tedir (Tur 17).
//
// ARAMA. Reklam Kurulu ve SPK'nın sitesinde arama yoktur: konu, süzgece uyan en yeni üç bültenin metninde aranır (`konuAra`), sonraki üçü `sayfa` ile istenir. Hangi bültenlere bakıldığı her yanıtta yazar ve
// `sorgu_dar_olabilir` hep düşer: 225 bültenin üçüne bakmak «karar yok» demek değildir. Rekabet'te sorgu sitenin kendi aramasına gider (`rekabetAra`). Sorgu bir belge numarasıysa o belge listede aranır (`numaraAra`).
//
// EKSİK TARAMA. Belgenin kendisi okunamıyorsa (bozuk PDF, 400, 404) öbür bültenlere geçilir ve numarası yazılır. Kaynak düştüyse, bülten payı ya da süre bittiyse durulur; o hâlde eşleşme de yoksa sonuç
// `sonuc_yok` değil o nedendir. Yeniden sorulunca okunmuş metinler önbellekten gelir (12 saat), tarama kaldığı yerden sürer.
//
// RESİM SAYFA. Bir sayfası resim olabilen bültenin (`govde-resim.ts`) numarası kapsam notunda ayrıca yazar: orada bulunmayan konuya «yok» denmez. Not `toplu_sorgu` kısalırken de durur (`KonuKapsami.not`).
// Reklam Kurulu'nun böyle bülteninde kararların metni verilmez (`metniVerilmediMi`): aranmaz, okunmuş da sayılmaz.
//
// PAY. Bir çağrıda siteden en çok `BULTEN_TARAMA` bülten istenir; açılmayan adres de sayılır. `toplu_sorgu`da payı çağrı tutar (`FederasyonBaglami.eldeki`).
//
// SÜRE. Bir bülten 2–3 sn işlemci süresi alır ve kova 5 sn'de bir istek verir. Kalan süre `EK_ISTEK_PAYI_MS`nin altındaysa siteden yeni belge istenmez; önbellekteki okunur. Rekabet'in arama
// sayfaları saklanmaz, sınırları kısadır (`SAYFA_ISTEGI_PAYI_MS`).
//
// ÖNBELLEK. Liste ve metin önbellekten gelebilir, alınma anı nota yazılır. Önbellekteki liste yalnız içinde duran satıra kanıttır (`kaynak-onbellek.ts`): numara ya da süzgece uyan satır yoksa, ya da satırdaki
// adres ölmüşse (kurum dosyayı yeni adla yükler) canlıya bir kez sorulur.

import { TIRNAK } from "../arama-ifadesi";
import { normalMetin } from "../arsiv/normal";
import { bekciReddi, bekciReddiNotu } from "../bekci-reddi";
import { eldekiYanit, GirdiHatasi, onbellektekiYanit, saatAl, tekCagri, type PlanOgesi, type TekSonuc } from "../federasyon";
import { GOVDE_RESIM_UYARISI, govdeEksikMi, NUMARA_RESIMDE, NUMARA_RESIMDE_SOZU, resimdenMi } from "../govde-resim";
import { metniSadelestir } from "../karar-metni";
import { alinmaYaz } from "../kaynak-onbellek";
import { bultenBolumleri } from "../kaynak/bulten";
import { NUMARA_DOGRULANMADI } from "../kaynak/reklam-bulteni";
import { LISTE_ISTEGI_AZAMI } from "../kurum-getir";
import { bultenKurumuMu, kurumKimligiCoz, sayistayAdsiz, listeAyari, listeKurumuMu, type ListeBelgeAyari, type ListeKurumu } from "../kurumlar";
import type { Manifestler } from "../manifestler";
import { istanbulZamani, type KaynakSonucu, type KurumBelgesi, type Sebep } from "../tipler";
import { katla } from "../tr-uri";
import { trKucuk } from "../turkce";
import { engelYakin, type Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { bultenGetirZarfi, metniVerilmediMi, numaraNotlari } from "./bulten-getir";
import { kararGetirZarfi } from "./karar";
import { bolumSuz, durakMi, tekHarfNotu } from "./konu-terimleri";
import type { KurumKarariAraGirdisi, KurumKarariGetirGirdisi } from "./kurum-karari";
import type { KisaSozYolu } from "./kurum-liste";
import {
  aramaZarfi,
  bos,
  girdiSorunlari,
  hatali,
  kurumAdsiz,
  listeKurumuAra,
  listeKurumuGetir,
  listeKurumuIstegi,
  listeOku,
  listeYili,
  metindeSonraBaslikta,
  numarasi,
  SAYFA_ISTEGI_PAYI_MS,
  SITE_SORGU_AZAMI,
  sayfaBoyuNotu,
  sayfadaSuzme,
  sureVar,
  sureYok,
  tariheGore,
  tariheUyanlar,
  tarihli,
  yeniYilSayfasi,
  yokSayildi,
  type Arama,
  type Liste,
  type Satir,
  type Sonuclanan,
} from "./kurum-liste";
import { derinlikSec } from "./ortak";

/** Bir çağrıda metni okunan bültenin en çoğu. */
export const BULTEN_TARAMA = 3;
/** Reklam listesinin sayfası; liste sitede tek sayfadır, bölmeyi biz yaparız. */
const LISTE_BOYUTU = 10;
/** `eslesen_bolumler`in sınırı (`tipler.ts`). */
const BASLIK_AZAMI = 10;
/** İşçi gövdesinin sınırları (`contract/schemas/isci.schema.json`). */
const SPK_SAYFA_AZAMI = 50;
const SPK_ILK_YIL = 2000;

/** Kurum bağlı mı: manifestte `aktif` ve liste ayarı var. */
export function listeKurumuAktifMi(kurum: string, manifestler: Manifestler): kurum is ListeKurumu {
  if (!listeKurumuMu(kurum)) return false;
  return (manifestler.kaynaklar as Record<string, { durum: string } | undefined>)[kurum]?.durum === "aktif" && listeAyari(kurum, manifestler) !== null;
}

/** Konu bülten metinlerinde aranır mı? SPK'nın metni bütünüyle açıldığında aranmaz (Tur 22): konu, numarası bilinen bültenin içinde aranır (`kurum_karari_getir` + `sorgu`). */
const konuAranirMi = (kurum: ListeKurumu, ayar: ListeBelgeAyari): boolean => ayar.metin !== "yok" && !(kurum === "spk" && ayar.metin === "tam");
const SPK_KONU_NOTU = "spk: konu bültenlerin metninde aranmadı, dönen liste konunun sonucu değildir; bir bültenin içinde aramak için kurum_karari_getir'e numarasını ve sorgu alanına konuyu yazın";

/** Aramanın kaynağa göndereceği isteğin en çoğu (`toplu_sorgu` payını buna göre ayırır); SPK'da numaranın sayfası aranır (`listedeBul`). */
export function kurumAraIstegi(kurum: ListeKurumu, ayar: ListeBelgeAyari, { sorgu = "", sayfa = 1, tarih_baslangic, tarih_bitis }: KurumKarariAraGirdisi): number {
  const konu = sorgu.trim() !== "" && numarasi(kurum, kurumAdsiz(kurum, ayar, sorgu.trim())) === null;
  if (kurum === "spk" && sorgu.trim() !== "" && !konu) return LISTE_ISTEGI_AZAMI;
  if (kurum === "rekabet") return !konu ? 1 : sayfa === 1 && rekabetSorgusu(sorgu.trim()).tam === null ? 2 : 3;
  if (!bultenKurumuMu(kurum)) return listeKurumuIstegi(ayar, konu, sorgu.trim() !== "" && !konu);
  const listeSayfasi = kurum === "spk" && sayfa > 1 && tarih_baslangic === undefined && tarih_bitis === undefined ? 2 : 1;
  return konu && konuAranirMi(kurum, ayar) ? listeSayfasi + BULTEN_TARAMA : listeSayfasi;
}

// --- aramanın durumu ---------------------------------------------------------------------------------------------------------

/**
 * Konu nerede arandı; `toplu_sorgu` dökümü bunu yazar. `bultenler`: metni okunan bültenler (boşsa hiçbiri okunamadı). `aranmadi`: kurumun bülten metni verilmiyor ya da metninde konu aranmıyor (SPK), dönen liste konunun sonucu değildir.
 * `kisa_liste`: hiçbir başlık uymadı, kısa listenin tamamı döndü (`kurum-liste.ts` `KISA_LISTE`); o da konunun sonucu değildir.
 * `bulten_gelmedi`: tarih süzgecine uyan bülten yok. `not`: zarfta bunu söyleyen not, olduğu gibi.
 */
export type KonuKapsami = { not: string } & ({ tur: "bultenler"; okunan: readonly string[] } | { tur: "aranmadi" } | { tur: "kisa_liste" } | { tur: "bulten_gelmedi" });

/**
 * Kaynaktan şimdi alınan yanıt önbelleğe yazılır mı (`federasyon.ts: tekCagri` kuralı)? Bilinen sınır: liste KV yazımı düşerse ya da `ayristirma_kaymasi_olasi` taşırsa da saklanmaz, burada görülmez; o zaman taşınan
 * bülteni olan iş, eski listenin ömrü (12 saat) dolana kadar `kalanlar`da dönebilir.
 */
const saklanir = (a: Arama): boolean => a.son?.bozukKanaryalar.has(a.kurum) !== true && !engelYakin(a.son?.engeller[a.kurum], saatAl(a.ctx).simdi());

/** `2026/92` → sıralanabilir sayı; yeni bültenin numarası büyüktür. */
const sirasi = (s: Satir): number => (s.tip === "karar" ? 0 : (s.sayi ?? "0").split("/").reduce((t, n) => t * 10_000 + Number(n), 0));
const yeniOnce = (satirlar: readonly Satir[]): Satir[] => [...satirlar].sort((x, y) => sirasi(y) - sirasi(x));

// --- bülten listesi --------------------------------------------------------------------------------------------------------------

/** Kurumun bülten listesinin `sayfa`. sayfası. SPK'da sonraki sayfa yılla istenir; yıl bilinmiyorsa ilk sayfanın numaralarından okunur. */
async function bultenSayfasi(a: Arama, sayfa: number, canli = false): Promise<Liste> {
  if (a.kurum === "reklam") return listeOku(a, {}, canli);
  const yil = listeYili(a);
  if (yil !== null) return yeniYilSayfasi(a, yil, await listeOku(a, { yil, ...(sayfa === 1 ? {} : { sayfa }) }, canli));
  const ilk = await listeOku(a, {}, canli);
  const [donen] = ilk.satirlar;
  return sayfa === 1 || donen === undefined ? ilk : listeOku(a, { yil: Math.floor(sirasi(donen) / 10_000), sayfa }, canli);
}

/** Sayfanın tarihe uyan satırları, yeni önce. Önbellekteki listede uyan yoksa canlıya bir kez sorulur. */
async function bultenler(a: Arama, sayfa: number): Promise<Liste> {
  let l = await bultenSayfasi(a, sayfa);
  if (l.onbellekten && tarihli(a) && tariheUyanlar(a, l.satirlar).length === 0) l = await bultenSayfasi(a, sayfa, true);
  if (!l.parca.tamam) return l;
  // Aynı numaralı belgeler listenin başka yerinde de olabilir: uyarı yalnız gösterilenlerde varsa düşer (`aramaZarfi`).
  return { ...l, parca: { ...l.parca, uyarilar: l.parca.uyarilar.filter((u) => u !== "eslesme_belirsiz") }, satirlar: yeniOnce(tariheGore(a, l.satirlar)) };
}

/** Adresi yıl taşıyan listede toplam ve son sayfa yalnız o yılındır; yıl dönen numaradan okunur. Tarih süzgeci varsa yılı `sayfadaSuzme` söyler. */
function yilNotu(a: Arama, satir: Satir | undefined): void {
  if (!a.ayar.adres.includes("{yil}")) return;
  a.ihtiyat = true;
  if (tarihli(a) || satir === undefined) return;
  const [yil, bu] = [Math.floor(sirasi(satir) / 10_000), Number(istanbulZamani(saatAl(a.ctx).simdi()).slice(0, 4))];
  const yeni = yil < bu ? `; ${bu} listesi henüz açılmamış ya da boş` : "";
  a.notlar.push(`${a.kurum}: yalnız ${yil} bültenleri listelendi, toplam o yılındır${yeni}; ${yil - 1} için tarih_bitis: ${yil - 1}-12-31`);
}

async function bultenListesi(a: Arama): Promise<Sonuclanan> {
  const { sayfa = 1, sayfa_boyutu = LISTE_BOYUTU } = a.g;
  const siteSayfali = a.ayar.sayfa_satiri !== null;
  if (siteSayfali) sayfaBoyuNotu(a);
  const suzme = sayfadaSuzme(a);
  const { parca, satirlar } = await bultenler(a, sayfa);
  yilNotu(a, satirlar[0] ?? a.gorulen[0]);
  if (!parca.tamam) return { parca };
  if (siteSayfali) {
    if (parca.uyarilar.includes("sonuc_tavani_kesildi")) a.notlar.push(`${a.kurum}: toplam alt sınırdır; daha eski bültenler için sayfa: ${sayfa + 1}`);
    return { parca: { ...parca, ogeler: satirlar, uyarilar: [...parca.uyarilar, ...suzme] } };
  }
  return { parca: { ...parca, ogeler: satirlar.slice((sayfa - 1) * sayfa_boyutu, sayfa * sayfa_boyutu), toplam: satirlar.length }, sayfalama: { sayfa, boyut: sayfa_boyutu } };
}

// --- bültenlerde konu ------------------------------------------------------------------------------------------------------------

/** Belgenin kendi sorunu: öbür bültenler okunabilir. Başka sebep kaynağın ya da çağrınındır, sıradaki istek de düşerdi. */
const BELGE_SORUNU: ReadonlySet<Sebep> = new Set<Sebep>(["pdf_donusturulemedi", "ayristirma", "ayristirma_kaymasi", "http_400", "http_404"]);
const SURE_DOLDU = { tamam: false, sebep: "zaman_asimi", ayrinti: "arac_butcesi" } as const satisfies TekSonuc;
const PAY_BITTI = { tamam: false, sebep: "hiz_siniri", ayrinti: "bulten_payi" } as const satisfies TekSonuc;
const metniVar = (s: Satir): boolean => s.tip === "kurum_belgesi" && s.metin_durumu !== "okunamadi" && s.metin_durumu !== "verilmiyor";
const sayisi = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.sayi : s.karar_no) ?? s.kimlik;

type Tarama = {
  okunan: string[];
  /** Bir sayfası resim olabilenler; Reklam'da ve metni bu yüzden hiç alınamayanda `okunan`da yoktur. */
  eksik: string[];
  eslesen: KurumBelgesi[];
  /** Taramayı bitiren hata; okunmayan bülten kalmadıysa `null`. */
  durduran: Extract<KaynakSonucu, { tamam: false }> | null;
  sureYetmedi: boolean;
  /** Hiçbiri okunamadıysa sebep. */
  belgeSorunu: Sebep | null;
};

/** Bültenin metni. Bu çağrıda okunmuş metin süre de pay da harcamaz. Süre azaldıysa ya da pay bittiyse siteye gidilmez, yalnız önbelleğe bakılır. */
async function bultenOku(a: Arama, { resmi_link: adres, sayi }: KurumBelgesi): Promise<TekSonuc> {
  const istek: PlanOgesi = { kaynak: a.kurum, islem: "getir", parametreler: { adres, ...(sayi === null ? {} : { sayi }) } };
  const ctx = { ...a.ctx, yanitOnbellegi: a.onbellek };
  const eldeki = await eldekiYanit(ctx, istek);
  if (eldeki !== null) return eldeki;
  const payVar = ctx.eldeki !== undefined || a.istenenBulten < BULTEN_TARAMA;
  if (!payVar || !sureVar(a)) return (await onbellektekiYanit(ctx, a.butce, a.onbellek, istek)) ?? (payVar ? SURE_DOLDU : PAY_BITTI);
  const r = await tekCagri(ctx, a.butce, istek.kaynak, istek.islem, istek.parametreler);
  if (!r.tamam || r.alinma === undefined) a.istenenBulten++;
  return r;
}

/** Liste canlıdan; alınamadıysa boş. Canlıdan alınmış liste (ya da hatası) yeniden istenmez, aynısı döner (`canlidan`). Hangi bültenlere bakılacağını önbellekteki liste söylemiştir: alınma anı notta kalır. */
async function listeyiYenile(a: Arama, siteSayfasi: number): Promise<Satir[]> {
  const [eskiSon, eskiler] = [a.son, a.gorulen.length];
  const { parca, satirlar } = await bultenSayfasi(a, siteSayfasi, true);
  if (a.son !== null && eskiSon?.onbellekten !== undefined) a.son = { ...a.son, onbellekten: eskiSon.onbellekten };
  if (parca.tamam) a.gorulen.splice(0, eskiler); // eski adres aynı numaralı ikinci belge sayılmasın
  return satirlar;
}

/** Taranan satırın canlı listedeki hâli. Adresi listeden kalkmışsa aynı numaranın yeni gelen adresi, yoksa kendisi. Aynı numarayı taşıyan belgeler liste sırasıyla eşlenir: ikisi bir adrese düşmez. */
function guncelSatir(k: KurumBelgesi, canli: readonly Satir[], dilim: readonly KurumBelgesi[]): KurumBelgesi {
  const adresiYok = (s: Satir, liste: readonly Satir[]): boolean => !liste.some((o) => o.resmi_link === s.resmi_link);
  const kalkan = dilim.filter((d) => d.kimlik === k.kimlik && adresiYok(d, canli));
  const gelen = canli.filter((s): s is KurumBelgesi => metniVar(s) && s.kimlik === k.kimlik && adresiYok(s, dilim));
  return gelen[kalkan.indexOf(k)] ?? k;
}

/** `siteSayfasi`: dilimin alındığı liste sayfası. Bir bültenin adresi ölmüşse o sayfanın canlı hâline bakılır. */
async function bultenleriTara(a: Arama, dilim: readonly KurumBelgesi[], siteSayfasi: number): Promise<Tarama> {
  const t: Tarama = { okunan: [], eksik: [], eslesen: [], durduran: null, sureYetmedi: false, belgeSorunu: null };
  const dogrulanmayan: string[] = [];
  const onbellekten: { sayi: string; alinma: number }[] = [];
  let canli: readonly Satir[] = [];
  for (const [i, eski] of dilim.entries()) {
    const sayi = sayisi(eski);
    let k = guncelSatir(eski, canli, dilim);
    let r = await bultenOku(a, k);
    // Saklanamayan liste yinelenen çağrıda yine eski gelir, ölü adres yine bir istek yer: üçüncü bültene hiç sıra gelmezdi. O hâlde yalnız bu bülten atlanır.
    if (!r.tamam && r.sebep === "http_404" && saklanir(a) && sureVar(a)) {
      canli = await listeyiYenile(a, siteSayfasi);
      const yeni = guncelSatir(eski, canli, dilim);
      if (yeni.resmi_link !== k.resmi_link) r = await bultenOku(a, (k = yeni));
    }
    if (!r.tamam) {
      if (BELGE_SORUNU.has(r.sebep)) {
        t.belgeSorunu ??= r.sebep;
        if (resimdenMi(r)) {
          t.eksik.push(sayi);
          if (r.ayrinti === NUMARA_RESIMDE) a.notlar.push(`${a.kurum}: ${sayi} taranmadı: ${NUMARA_RESIMDE_SOZU}`);
          continue;
        }
        a.notlar.push(`${a.kurum}: ${sayi} okunamadı (${r.sebep}); ${r.sebep === "http_404" ? "bağlantısı açılmıyor, kurumun listesinden bakın" : "resmî bağlantısından açın"}`);
        continue;
      }
      const payBitti = r.ayrinti === PAY_BITTI.ayrinti;
      t.sureYetmedi = r.ayrinti === SURE_DOLDU.ayrinti;
      t.durduran = { kaynak: a.kurum, tamam: false, sebep: r.sebep, ...(r.ayrinti === undefined || t.sureYetmedi || payBitti ? {} : { ayrinti: r.ayrinti }) };
      const neden = t.sureYetmedi ? "süre yetmedi" : payBitti ? `bir çağrıda en çok ${BULTEN_TARAMA} bülten istenir` : r.sebep;
      const neZaman = t.sureYetmedi || payBitti || bekciReddi(r) === "istek_payi" ? "" : "birkaç dakika sonra ";
      a.notlar.push(`${a.kurum}: ${dilim.slice(i).map(sayisi).join(", ")} okunmadı (${neden}); ${neZaman}aynı çağrıyı yineleyin, okunanlar yeniden indirilmez`);
      const ret = bekciReddiNotu(a.kurum, r);
      if (ret !== null) a.notlar.push(ret);
      break;
    }
    if (r.islem !== "getir") continue; // `tekCagri` `getir`e belge döndürür
    if (r.alinma !== undefined) onbellekten.push({ sayi, alinma: r.alinma });
    if (govdeEksikMi(r.veri)) t.eksik.push(sayi);
    if (metniVerilmediMi(a.kurum, r.veri)) {
      t.belgeSorunu ??= "pdf_donusturulemedi";
      continue;
    }
    t.okunan.push(sayi);
    const bolumler = bultenBolumleri(r.veri.metin);
    dogrulanmayan.push(...numaraNotlari(bolumler).map((n) => `${a.kurum}: ${sayi}: ${n}`));
    const eslesen = bolumSuz(bolumler.filter((b) => b.baslik !== NUMARA_DOGRULANMADI), a.sorgu);
    if (eslesen.length === 0) continue;
    if (eslesen.length > BASLIK_AZAMI) a.notlar.push(`${a.kurum}: ${sayi}: ${eslesen.length} karar eşleşti, en çok ${BASLIK_AZAMI} başlık verilir`);
    t.eslesen.push({ ...k, eslesen_bolumler: eslesen.slice(0, BASLIK_AZAMI).map((b) => b.baslik || "başlıksız bölüm") });
  }
  a.notlar.push(...dogrulanmayan);
  if (onbellekten.length > 0) a.notlar.push(`${a.kurum}: ${onbellekten.map((o) => o.sayi).join(", ")} önbellekten, ${alinmaYaz(Math.min(...onbellekten.map((o) => o.alinma)))}`);
  return t;
}

/** Sayfalı listede (SPK) aracın `sayfa`sı üçer bültendir, sitenin sayfası otuzar: on araç sayfası bir site sayfasıdır. */
async function konuAra(a: Arama): Promise<Sonuclanan> {
  const { sayfa = 1 } = a.g;
  const satir = a.ayar.sayfa_satiri;
  const paket = satir === null ? Infinity : Math.ceil(satir / BULTEN_TARAMA);
  const siteSayfasi = satir === null ? 1 : Math.floor((sayfa - 1) / paket) + 1;
  const ic = satir === null ? sayfa - 1 : (sayfa - 1) % paket;
  const suzme = sayfadaSuzme(a);
  if (a.g.sayfa_boyutu !== undefined) yokSayildi(a, `sayfa_boyutu yok sayıldı: konu, sayfa başına en çok ${BULTEN_TARAMA} bültenin metninde aranır`);

  const { parca, satirlar } = await bultenler(a, siteSayfasi);
  const uyarilar = parca.tamam ? [...parca.uyarilar.filter((u) => u !== "sonuc_tavani_kesildi"), ...suzme] : [];
  if (parca.tamam && satirlar.length === 0 && tarihli(a)) {
    // Dar olan sorgu değil tarihtir: `sorgu_dar_olabilir` ajana sorguyu genişlettirirdi.
    const not = `${a.kurum}: bu tarih aralığında bülten gelmedi; konu hiçbir metinde aranmadı, sorguyu değil tarihi değiştirin`;
    a.notlar.unshift(not);
    a.ihtiyat = true;
    return { parca: bos(a, uyarilar), kapsam: { tur: "bulten_gelmedi", not } };
  }
  a.uyarilar.push("sorgu_dar_olabilir");
  if (!parca.tamam) return { parca };
  const harfNotu = tekHarfNotu(a.sorgu);
  if (harfNotu !== null) a.notlar.push(`${a.kurum}: ${harfNotu}`);
  const okunabilir = satirlar.filter((s): s is KurumBelgesi => metniVar(s));
  if (okunabilir.length === 0 && satirlar.length > 0) {
    a.notlar.push(`${a.kurum}: süzgece uyan ${satirlar.length} bültenin metni okunamıyor; bağlantıları için sorgu yazmadan listeleyin`);
    return { parca: hatali(a, "pdf_donusturulemedi") };
  }
  const bas = ic * BULTEN_TARAMA;
  const dilim = okunabilir.slice(bas, bas + BULTEN_TARAMA);
  if (dilim.length === 0) return { parca: bos(a, uyarilar, okunabilir.length), sayfalama: { sayfa: ic + 1, boyut: BULTEN_TARAMA } };

  const t = await bultenleriTara(a, dilim, siteSayfasi);
  const sonraki = okunabilir.length > bas + BULTEN_TARAMA ? sayfa + 1 : parca.uyarilar.includes("sonuc_tavani_kesildi") ? siteSayfasi * paket + 1 : null;
  const eskiler = sonraki === null ? "" : ` Daha eskileri için sayfa: ${sonraki}.`;
  if (t.eksik.length > 0) a.uyarilar.push(GOVDE_RESIM_UYARISI);
  const eksikSozu = a.kurum === "reklam" ? "kararlarının metni verilmedi; konu orada aranamadı, «yok» denemez" : "oradaki yazı aranmadı; bulunmayan konu için orada «yok» denemez";
  const eksikler = t.eksik.length === 0 ? "" : ` ${t.eksik.join(", ")}: en az bir sayfasında yazının yerinde resim olabilir, ${eksikSozu}.`;
  const not = t.okunan.length === 0 ? `${a.kurum}: hiçbir bültenin metni okunamadı, konu aranmadı.${eksikler}${eskiler}` : `${a.kurum}: konu yalnız şu bültenlerin metninde arandı: ${t.okunan.join(", ")}.${eksikler}${eskiler}`;
  a.notlar.unshift(not);
  const kapsam: KonuKapsami = { tur: "bultenler", okunan: t.okunan, not };
  const aradakiler = satirlar.slice(bas === 0 ? 0 : satirlar.indexOf(okunabilir[bas - 1]!) + 1, satirlar.indexOf(dilim.at(-1)!)).filter((s) => !metniVar(s));
  if (aradakiler.length > 0) a.notlar.push(`${a.kurum}: ${aradakiler.map(sayisi).join(", ")} taranmadı (metni okunamıyor)`);

  if (t.eslesen.length > 0) {
    a.notlar.push(`${a.kurum}: eşleşen kararların metni için kurum_karari_getir'e sonuçtaki kimliği ve aynı sorguyu verin`);
    return { parca: { kaynak: a.kurum, tamam: true, ogeler: t.eslesen, toplam: t.eslesen.length, uyarilar }, sureYetmedi: t.sureYetmedi, kapsam };
  }
  if (t.durduran !== null) return { parca: t.durduran, sureYetmedi: t.sureYetmedi, kapsam };
  return { parca: t.okunan.length === 0 && t.belgeSorunu !== null ? hatali(a, t.belgeSorunu) : bos(a, uyarilar), kapsam };
}

// --- Rekabet ---------------------------------------------------------------------------------------------------------------------

/** Uyarlayıcının, listenin son sayfasından sonrası istenince verdiği ayrıntı (`http_400`). */
const SAYFA_OTESI = "sayfa_toplamin_otesinde";

/**
 * `aranan`: sorgunun konusu. `tam`: onun tırnaklı yazımı; site o hâlde yalnız tam ifadeyi arar. `tamsiz`: tam ifade neden sorulmuyor; gelen kararda sözcüklerin hepsi geçmeyebilir. İkisi de `null` ise sorgu tek
 * sözcüktür, gelen karar onu taşır. `atilan`: sorguda yazan, aranmayan sözler.
 */
type RekabetSorgusu = { aranan: string; tam: string | null; tamsiz: string | null; atilan: readonly string[] };
/** Bütünü tek bir tırnak çiftinin içinde: ajan tam ifadeyi kendisi istiyor ya da konuyu kapının «…» yazan notundan kopyalamış. Tek tırnakta kesme eki (`Kanun'un`) çifti bozmaz. */
const TIRNAK_ICINDE = [/^«([^«»"“”„]+)»$/u, /^[“„]([^«»"“”„]+)[“”]$/u, /^"([^«»"“”„]+)"$/u, /^['‘]((?:[^'‘’«»"“”„]|(?<=\p{L})['’](?=\p{L}))+)['’]$/u];
/** Sözcüğün kenarındaki tek tırnak; içindeki kesmedir. */
const TEK_TIRNAK = /(?<![\p{L}\p{N}])['‘’]|['‘’](?![\p{L}\p{N}])/u;
/** Sözcüğün önündeki işaret: ajan sitenin arama dilini kendisi yazıyor (`e-ticaret` ve tek başına duran tire değil). */
const ISARETLI = /(?<![\p{L}\p{N}])[+\-‐‑−–—!][^\s]/u;
/** Sitenin bir mi iki mi sözcük saydığı bilinmeyen söz: `e-ticaret`, `fiyat/maliyet`. */
const BOLUNMUS = /[\p{L}\p{N}][/\-‐‑−–—][\p{L}\p{N}]/u;
const KURUL_ADI = new Set(["kurulu", "kurulunun"]);
const KARAR_SOZU = new Set(["karari", "kararlari", "kararlar"]);
/** `teşebbüs birliği kararları` 4054 sayılı Kanun'un yasakladığı davranışın adıdır: «kararları» konunun parçasıdır. */
const BIRLIK = /^birli(?:gi|kleri)(?:nin)?$/;
const SONDAKI_NOKTALAMA = /[\s,;:?!…]+$/u;
/** Karşılaştırma biçimi: ASCII küçük harf, kesmesiz ve noktalamasız. */
const yalin = (soz: string | undefined): string => katla(trKucuk(soz ?? "")).replace(/[^a-z0-9]/g, "");

/** Konunun sözcükleri: baştaki kurul adı, sondaki karar sözleri (`kararları`, `emsal karar`) ve onları bağlayanlar (`ile ilgili`) düşer. Baştaki «ilgili» konudur (`ilgili pazar`). */
function konuSozleri(sorgu: string): string[] {
  const { girdi, suzgec } = metniSadelestir({ metin: sorgu });
  const sozler = (suzgec === null ? girdi.metin! : sorgu).split(/\s+/); // mahkeme adı burada süzgeç olamaz: konuda kalır
  if (yalin(sozler[0]) === "rekabet" && KURUL_ADI.has(yalin(sozler[1]))) sozler.splice(0, 2);
  for (;;) {
    const son = sozler.at(-1);
    if (son === undefined) return sozler;
    const onceki = yalin(sozler.at(-2));
    const emsalli = onceki === "emsal";
    if (KARAR_SOZU.has(yalin(son)) && BIRLIK.test(onceki)) return sozler;
    if (KARAR_SOZU.has(yalin(son)) || (emsalli && yalin(son) === "karar")) sozler.splice(emsalli ? -2 : -1);
    else if (durakMi({ yazim: son, normal: normalMetin(son) })) sozler.pop();
    else return sozler;
  }
}

/** Sorgunun başında ve sonunda aranmayan sözler, yazıldıkları gibi. */
function atilanlar(metin: string, sozler: readonly string[]): string[] {
  const hepsi = metin.split(/\s+/);
  const bas = hepsi.findIndex((_, i) => sozler.every((s, j) => yalin(hepsi[i + j]) === yalin(s)));
  return bas < 0 ? [] : [hepsi.slice(0, bas), hepsi.slice(bas + sozler.length)].map((p) => p.join(" ").replace(SONDAKI_NOKTALAMA, "")).filter((p) => p !== "");
}

/**
 * Site tırnak içindekini tam ifade olarak arar; tırnaksız sorguda sözcüklerin hepsi geçmeyen kararları da getirir (canlı, 25 Aralık 2026: «yeniden satış fiyatı» tırnaklı 161 karar; tırnaksız 3.379, ilki konuyu
 * taşımıyor; ters sırası 2.497, yani nasıl okuduğu belli değil). Bu yüzden birden çok sözcüklü konuya tırnağı kapı koyar. Karışık tırnaklı, işaretli, tek sözü bölünmüş ya da konusu olmayan sorgu yazıldığı gibi gider.
 */
function rekabetSorgusu(sorgu: string): RekabetSorgusu {
  const tamIfade = (aranan: string, atilan: readonly string[] = []): RekabetSorgusu => ([...aranan].length + 2 <= SITE_SORGU_AZAMI ? { aranan, tam: `"${aranan}"`, tamsiz: null, atilan } : { aranan, tam: null, tamsiz: "sorgu uzun", atilan });
  const yazildigiGibi = (tamsiz: string | null): RekabetSorgusu => ({ aranan: sorgu, tam: null, tamsiz, atilan: [] });
  const metin = sorgu.replace(SONDAKI_NOKTALAMA, "");
  const icinde = TIRNAK_ICINDE.map((k) => k.exec(metin)?.[1]?.trim()).find((ic) => ic !== undefined && ic !== "");
  if (icinde !== undefined) return tamIfade(icinde.split(/\s+/).join(" "));
  if (sorgu.search(TIRNAK) >= 0 || TEK_TIRNAK.test(sorgu)) return yazildigiGibi("tırnaklar sorgunun bütününü sarmıyor");
  if (ISARETLI.test(sorgu)) return yazildigiGibi("işaretli sözcük var");
  const sozler = konuSozleri(metin);
  if (sozler.length === 0) return yazildigiGibi(/\s/u.test(metin) ? "konu sözü yok" : null);
  const [aranan, atilan] = [sozler.join(" ").replace(SONDAKI_NOKTALAMA, ""), atilanlar(metin, sozler)];
  return sozler.length > 1 ? tamIfade(aranan, atilan) : { aranan, tam: null, tamsiz: BOLUNMUS.test(aranan) ? "tek söz «/» ya da «-» ile bölünmüş" : null, atilan };
}

const rekabetBulundu = ({ sorgu }: Arama, { tam }: RekabetSorgusu): string => `rekabet: «${sorgu}» karar metinlerinde bulundu${tam === null ? "" : " (tam ifade olarak arandı)"}`;
const tamIfadeYok = ({ sorgu }: Arama): string => `rekabet: «${sorgu}» tam ifade olarak bulunamadı`;
/** Verilen liste tam ifadenin aramasından değildir. */
function genisletildi(a: Arama, { tamsiz }: RekabetSorgusu): void {
  a.uyarilar.push("sorgu_genisletildi");
  a.notlar.unshift(`${tamsiz === null ? `${tamIfadeYok(a)}; tırnaksız arandı` : `rekabet: «${a.sorgu}» tam ifade olarak aranmadı (${tamsiz})`}: sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir`);
}

/**
 * Sorgu önce karar metninde, hiç sonuç yoksa başlıkta aranır; birden çok sözcük metinde önce tam ifade olarak (en çok üç istek). «Bulunmadı» yalnız 1. sayfada, sitenin toplamı 0 iken yazılır: sayfa ötesi yokluk
 * değildir (`rekabetSonrakiSayfa`).
 */
async function rekabetAra(a: Arama): Promise<Sonuclanan> {
  const { sayfa = 1 } = a.g;
  sayfaBoyuNotu(a);
  const suzme = sayfadaSuzme(a);
  a.notlar.push("rekabet: liste karar tarihi sırasında değildir; sonuçlar sitenin sırasıyladır");
  const sonuclandir = ({ parca, satirlar }: Liste): Sonuclanan =>
    parca.tamam
      ? { parca: { ...parca, ogeler: tariheGore(a, satirlar), uyarilar: [...parca.uyarilar, ...(satirlar.length > 0 ? suzme : [])] } }
      : { parca, sureYetmedi: parca.ayrinti === "arac_butcesi" };
  if (a.sorgu === "") return sonuclandir(await listeOku(a, sayfa === 1 ? {} : { sayfa }));
  const s = rekabetSorgusu(a.sorgu);
  a.sorgu = s.aranan;
  if (s.atilan.length > 0) a.notlar.push(`rekabet: sorgudaki ${s.atilan.map((soz) => `«${soz}»`).join(", ")} aranmadı; konunun parçasıysa sorguyu tırnağa alın`);
  if (sayfa > 1) return rekabetSonrakiSayfa(a, s, sayfa, sonuclandir);

  if (s.tam !== null) {
    const l = await listeOku(a, { metin: s.tam });
    if (l.satirlar.length > 0) a.notlar.unshift(rekabetBulundu(a, s));
    if (!l.parca.tamam || l.parca.toplam > 0) return sonuclandir(l);
    if (!sureVar(a, SAYFA_ISTEGI_PAYI_MS)) return sureYok(a, `${tamIfadeYok(a)}; tırnaksız aranmadı (süre yetmedi)`);
  }
  if (s.tam === null && s.tamsiz === null) return metindeSonraBaslikta(a, {}, sonuclandir);
  const r = await metindeSonraBaslikta(a, {}, sonuclandir, false);
  if (r.parca.tamam && r.parca.toplam > 0) genisletildi(a, s);
  return r;
}

/**
 * Sonraki sayfa 1. sayfanın listesini sürdürür. Metin aramasının o sayfası varsa tek istek yeter. Yoksa ya liste daha kısadır ya da metin araması hiç sonuç vermiyordur ve 1. sayfa başlık aramasındandır: bunu metin
 * aramasının 1. sayfası söyler, ikinci hâlde başlık aramasının sayfası istenir (en çok üç istek). Birden çok sözcükte metin araması tam ifadenindir ve ikinci hâlde tırnaksız aramanın sayfası istenir; o da yoksa durulur: başlık
 * aramasının mı sürdüğü dördüncü istekle anlaşılırdı.
 */
async function rekabetSonrakiSayfa(a: Arama, s: RekabetSorgusu, sayfa: number, sonuclandir: (l: Liste) => Sonuclanan): Promise<Sonuclanan> {
  const { sorgu } = a;
  const listesi = (alan: "metin" | "başlık"): string => `rekabet: «${sorgu}» için ${alan} aramasının ${sayfa}. sayfası`;
  const yok = ({ parca, satirlar }: Liste): boolean => (parca.tamam ? satirlar.length === 0 : parca.ayrinti === SAYFA_OTESI);
  const bitir = (not: string, l?: Liste): Sonuclanan => {
    a.notlar.unshift(not);
    return l === undefined ? { parca: hatali(a, "http_400", SAYFA_OTESI) } : sonuclandir(l);
  };

  /** Tam ifadenin olmayan sayfa. */
  const genisSayfa = (l: Liste): Sonuclanan => (genisletildi(a, s), sonuclandir(l));

  const metinde = await listeOku(a, { metin: s.tam ?? sorgu, sayfa });
  if (metinde.satirlar.length > 0 && s.tamsiz !== null) return genisSayfa(metinde);
  if (!yok(metinde)) return bitir(metinde.parca.tamam ? rekabetBulundu(a, s) : `${listesi("metin")} alınamadı`, metinde);
  if (!sureVar(a, SAYFA_ISTEGI_PAYI_MS)) return sureYok(a, `${listesi("metin")} yok; ilk sayfasına bakılmadı (süre yetmedi)`);
  const ilk = await listeOku(a, { metin: s.tam ?? sorgu });
  if (!ilk.parca.tamam) return bitir(`${listesi("metin")} yok; ilk sayfası alınamadı`, ilk);
  const { toplam, uyarilar } = ilk.parca;
  if (toplam > 0) {
    const boyu = uyarilar.includes("sonuc_tavani_kesildi") ? "" : ` (${toplam} karar, ${Math.ceil(toplam / (a.ayar.sayfa_satiri ?? LISTE_BOYUTU))} sayfa)`; // tavanlıysa toplam alt sınırdır
    return bitir(`${listesi("metin")} yok${boyu}; sonuçlar önceki sayfalardadır. Başlıklarda aranmadı`);
  }
  if (s.tam !== null) {
    if (!sureVar(a, SAYFA_ISTEGI_PAYI_MS)) return sureYok(a, `${tamIfadeYok(a)}; tırnaksız aranmadı (süre yetmedi)`);
    const l = await listeOku(a, { metin: sorgu, sayfa });
    if (l.satirlar.length > 0) return genisSayfa(l);
    if (!yok(l)) return bitir(`${listesi("metin")} alınamadı`, l);
    return bitir(`${tamIfadeYok(a)}, tırnaksız metin aramasının da ${sayfa}. sayfası yok; başlıklarda aranmadı (bir çağrıda en çok üç istek). İlk sayfası için aynı sorguyu sayfa: 1 ile isteyin`);
  }
  if (!sureVar(a, SAYFA_ISTEGI_PAYI_MS)) return sureYok(a, `${listesi("başlık")} istenmedi (süre yetmedi)`);
  const baslikta = await listeOku(a, { baslik: sorgu, sayfa });
  if (yok(baslikta)) return bitir(`${listesi("başlık")} yok; ilk sayfası için aynı sorguyu sayfa: 1 ile isteyin`);
  if (!baslikta.parca.tamam) return bitir(`${listesi("başlık")} alınamadı`, baslikta);
  return bitir(`rekabet: bu, «${sorgu}» için başlık aramasının ${sayfa}. sayfasıdır; metin aramasından ayrı bir listedir, ilk sayfası için aynı sorguyu sayfa: 1 ile isteyin`, baslikta);
}

// --- araçlar ---------------------------------------------------------------------------------------------------------------------

function spkSorunlari(g: KurumKarariAraGirdisi): string[] {
  const gun = g.tarih_bitis ?? g.tarih_baslangic;
  const sorunlar: string[] = [];
  if (gun !== undefined && Number(gun.slice(0, 4)) < SPK_ILK_YIL) sorunlar.push(`${g.tarih_bitis === undefined ? "tarih_baslangic" : "tarih_bitis"}: spk için ${SPK_ILK_YIL} yılından öncesi aranamaz`);
  if ((g.sayfa ?? 1) > SPK_SAYFA_AZAMI) sorunlar.push(`sayfa: spk için en çok ${SPK_SAYFA_AZAMI} olabilir`);
  return sorunlar;
}

/** `kurum_karari_ara`; kurumun bağlı olduğunu çağıran bilir (`listeKurumuAktifMi`). `sureYetmedi`: süre kalmadığı için bakılmayan yer var. `kapsam`: bültenlerde konu aramasında ve eşleşme olmadan verilen kısa listede. Geçersiz girdi `GirdiHatasi` fırlatır. */
export async function kurumBelgeAra(baglam: AracBaglami, g: KurumKarariAraGirdisi, kurum: ListeKurumu, kisaSoz?: KisaSozYolu): Promise<{ zarf: Zarf; sureYetmedi: boolean; kapsam?: KonuKapsami }> {
  const ayar = listeAyari(kurum, baglam.manifestler)!;
  if (kurum !== "rekabet" && !bultenKurumuMu(kurum)) return listeKurumuAra(baglam, g, kurum, ayar, kisaSoz);
  const sorunlar = [...girdiSorunlari(kurum, ayar, g), ...(kurum === "spk" ? spkSorunlari(g) : [])];
  if (sorunlar.length > 0) throw new GirdiHatasi(sorunlar);
  return aramaZarfi(baglam, g, kurum, ayar, async (a) => {
    if (kurum === "rekabet") return rekabetAra(a);
    if (a.sorgu !== "" && konuAranirMi(kurum, ayar)) return konuAra(a);
    if (a.sorgu === "") return bultenListesi(a);
    const not = ayar.metin === "yok" ? `${kurum}: bültenlerin metni verilmiyor; konu aranmadı` : SPK_KONU_NOTU;
    yokSayildi(a, not);
    return { ...(await bultenListesi(a)), kapsam: { tur: "aranmadi", not } };
  });
}

const KIMLIK_BICIMLERI: Readonly<Record<ListeKurumu, string>> = {
  reklam: "374, reklam:374 ya da tr://kurul/reklam/374",
  tcmb: "listedeki kimlik: tcmb:b… ya da tr://kurul/tcmb/b…",
  bddk: "karar numarası (11601) ya da listedeki kimlik: bddk:d1351",
  rekabet: "26-32/939-397, rekabet:26-32-939-397, tr://kurul/rekabet/26-32-939-397 ya da https://www.rekabet.gov.tr/Karar?kararId=<kimlik>",
  spk: "2026/92, spk:2026-92 ya da tr://kurul/spk/2026-92",
  rtuk: "2026/45-5 (toplantı ve karar numarası), rtuk:2026-45-5 ya da tr://kurul/rtuk/2026-45-5",
  tbb: "karar numarası 2026/907, tbb:2026-907 ya da tr://kurul/tbb/2026-907",
  hsk: "listedeki kimlik: hsk:b… ya da tr://kurul/hsk/b…",
  csgb: "2026-2027, csgb:2026-2027 ya da tr://kurul/csgb/2026-2027",
  btk: "karar numarası 2026/DK-YED/289, btk:2026-dk-yed-289 ya da tr://kurul/btk/2026-dk-yed-289",
  sayistay: "sayistay:k39835 (künye kimliği) ya da resmî karar adresi (karar numarasıyla aranmaz; ilam numarasını «İlam No: 409» diye ya da konu sözünü kurum_karari_ara'ya yazın)",
  cigm: "166, 5/2, cigm:5-2 ya da tr://kurul/cigm/5-2",
  higm: "2025/1, higm:2025-1, tr://kurul/higm/2025-1; numarasız genelgede listedeki kimlik: higm:b…",
  arabuluculuk: "tarifenin yılı 2026, arabuluculuk:2026 ya da tr://kurul/arabuluculuk/2026",
  bilirkisilik: "2025/1, bilirkisilik:2025-1 ya da tr://kurul/bilirkisilik/2025-1",
  yuksekogretim: "listedeki kimlik: yuksekogretim:b… ya da tr://kurul/yuksekogretim/b…",
  tihek: "karar numarası 2026/95, tihek:2026-95 ya da tr://kurul/tihek/2026-95",
  kgk: "listedeki kimlik: kgk:b… ya da tr://kurul/kgk/b…",
  bedk: "listedeki kimlik: bedk:b… ya da tr://kurul/bedk/b…",
  bursabelediye: "belge kodu A002.Y.001, bursabelediye:A002.Y.001 ya da tr://kurul/bursabelediye/a002-y-001",
  kayseribelediye: "listedeki kimlik: kayseribelediye:b… ya da tr://kurul/kayseribelediye/b…",
  gaziantepbelediye: "listedeki kimlik: gaziantepbelediye:b… ya da tr://kurul/gaziantepbelediye/b…",
  denizlibelediye: "listedeki kimlik: denizlibelediye:b… ya da tr://kurul/denizlibelediye/b…",
  sanliurfavalilik: "2026/5, sanliurfavalilik:2026-5, tr://kurul/sanliurfavalilik/2026-5; numarasız emirde listedeki kimlik: sanliurfavalilik:b…",
  mersinvalilik: "2026/2, mersinvalilik:2026-2, tr://kurul/mersinvalilik/2026-2; numarasız emirde listedeki kimlik: mersinvalilik:b…",
  giresunvalilik: "2026/4, giresunvalilik:2026-4, tr://kurul/giresunvalilik/2026-4; numarasız emirde listedeki kimlik: giresunvalilik:b…",
};

/** `kurum_karari_getir`. Rekabet kararı tek karardır, `karar_getir` gibi açılır; bültenin görünümü `bulten-getir.ts`te, öbür kurumlarınki `kurum-liste.ts`tedir. */
export async function kurumBelgeGetirZarfi(baglam: AracBaglami, g: KurumKarariGetirGirdisi, kurum: ListeKurumu): Promise<Zarf> {
  if (g.karar_id === undefined) throw new GirdiHatasi([`karar_id: ${kurum} için zorunlu (${KIMLIK_BICIMLERI[kurum]})`]);
  const yazilan = kurum === "sayistay" ? sayistayAdsiz(g.karar_id) : g.karar_id;
  // `2. daire 409` ilam numarası da olabilir: karar olarak açılmaz. Künye kimliği ya da adres yazılmışsa o açılır.
  const daireli = yazilan !== g.karar_id && /daire/.test(trKucuk(g.karar_id.slice(0, g.karar_id.length - yazilan.length))) && !/^\s*(?:sayistay:|tr:|https?:|k[0-9])/i.test(yazilan);
  const sayilar = daireli ? (yazilan.match(/[0-9]+/g) ?? []) : [];
  if (sayilar.length > 0) {
    const yol = sayilar.length === 1 ? `kurum_karari_ara'da sorguya «İlam No: ${sayilar[0]}» yazın` : `künye kimliğini yazın (${KIMLIK_BICIMLERI[kurum]})`;
    throw new GirdiHatasi([`karar_id: daireyle yazılan numara ilam numarası olabilir; karar olarak açılmadı. ${yol}`]);
  }
  const hedef = kurumKimligiCoz(kurum, yazilan);
  if (hedef === null) throw new GirdiHatasi([`karar_id: biçim tanınmadı; ${KIMLIK_BICIMLERI[kurum]} olmalı`]);
  if (bultenKurumuMu(kurum)) return bultenGetirZarfi(baglam, hedef, g);
  if (kurum !== "rekabet") return listeKurumuGetir(baglam, g, hedef);
  const { kurum: _k, karar_id: _i, ...derinlik } = g;
  return { ...(await kararGetirZarfi(baglam, { kimlik: hedef.kimlik, ...derinlik })), sorgu: { ...g, depth: derinlikSec(g) } };
}
