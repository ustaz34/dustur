// KVKK Kurul karar özetleri adaptörü (kvkk.gov.tr; `sources/kvkk.yaml`: kova `kvkk`, 1 istek / 5 sn, `egress: kap`).
//
// Uçlar (hepsi `GET`; istekler TLS köprüsünden geçer: `../kopru.ts`, `gateway/kaplar/tls-koprusu/`):
//
// - `ara({sorgu?, yil?, tarih_bas?, tarih_bit?, sayfa?})` → `AramaSonucu` (karar künyeleri). Çağrı başına tam olarak BİR istek.
//     `sorgu` yoksa: karar özetleri listesi `/Icerik/5406/kurul-karar-ozetleri[?page=N]` (sayfa başına 10; ölçüldü: 2026-12-20, 36 sayfa).
//     `sorgu` varsa: sitenin arama formu `/search-decision?parent=5406&q=<sorgu>[&page=N]` (sayfadaki bir GET formu). Canlıda ölçüldü (23 Aralık 2026): sonuç sayfası listeyle aynı
//     `members__item` yapısındadır. Site sözcükleri BİTİŞİK ve yazıldığı sırayla arar (`kamera kaydı` 6 karar, `kaydı kamera` 0; `kamera` en az 21, `işyeri` en az 31, `kamera işyeri` 0);
//     büyük/küçük harf fark etmez, sözcüğün başı yeter (`kamera kayd` 6). Boş dönen çok sözcüklü sorgunun kısa sözle yeniden aranması araçtadır (`araclar/kurum-karari.ts`).
//     Kayma kuralları (`listeAyristir`, `ara`): bölüm yoksa `ayristirma_kaymasi`/`liste_bolumu_yok`; sayfa sonuç gösteriyor (karar bağlantısı, "<yıl>/<no> sayılı"
//     başlık, ya da bu sayfaya ait sayfalama bağlantısı) ama öğe okunamıyorsa `liste_ogeleri_okunamadi`; sorgusuz ilk sayfa boşsa `liste_bos` (canlı liste hiç boş olmaz); sorgulu
//     boş bölümde "sonuç yok" ile kayma tek yanıttan ayırt edilemediğinden BOŞ sonuç + `ayristirma_kaymasi_olasi` uyarısı döner (asla sessiz boş değil). Kısmi kayma (okunamayan/tanınmayan
//     öğe) ve okunamayan sayfalama (kaç sayfa olduğu bilinmiyor) da aynı uyarıyla bildirilir: okunan döner, kayıp sessiz kalmaz. Göreli sayfalama bağlantıları sayfanın adresine göre çözülür.
// - `getir({yol} | {karar_no})` → `Belge` (karar özeti metni + künye). `yol`: karar sayfasının yolu ya da tam adresi (`/Icerik/<sayfa_no>/<yıl>-<karar_no>`).
//     `karar_no` (`YYYY/N` ya da `YYYY-N`) verilirse sayfa kimliği (`sayfa_no`) karar numarasından TÜRETİLEMEZ: önce sitenin aramasıyla bulunur (ikinci istek).
//     Karar özetleri bölümünün dışında duran kararın (`kurul-kvkk.ts` `bolumDisiKarar`) sayfası bilinir: arama yapılmaz, sayfa o kararın numarasını VE tarihini taşımalıdır.
//     `karar_bulunamadi` YALNIZ arama TEK sayfa, okunabilir ve hiçbir öğe atlanmadan dönüp hiçbiri eşleşmediğinde verilir; arama boşsa, sayfalama okunamıyorsa ya da sonuç birden çok sayfaysa (yalnız ilk sayfaya
//     bakılır) `indeks_yok`/`bolumde_cikmadi/<ilk sayfadaki karar sayısı>[+]` (yokluk kanıtlanamaz), bazı öğeler okunamadıysa `ayristirma_kaymasi`/`arama_sonucu_dogrulanamadi`, liste kaymışsa
//     `liste_ogeleri_okunamadi`. Birden çok eşleşme `ayristirma`/`karar_belirsiz`.
//
// Ölçülmüş kurallar (docs/izinler/kvkk-2026-12-20.md §2, gateway/test/fixtures/kvkk/):
// - Sayfalar `text/html; charset=UTF-8`'dir (`<meta charset="utf-8">`). Liste: `section.members` içinde `div.members__item` > `h2` (başlık) + `a.read-more` (karar bağlantısı).
//   Sayfalama: `li.page-item` (`.active` = bu sayfa) ve `title="Son Sayfa"` bağlantısı (`?page=<son>`).
// - Başlık biçimi TUTARSIZDIR: "… Kurulunun 26/12/2024 tarihli ve 2024/2196 sayılı Karar Özeti", "07/11/2024 tarih ve 2024/1899 sayılı", "07.11.2024 tarih ve …",
//   "10.06.2026 Tarihli ve 2026/1183 Sayılı …". Tarih ve karar numarası gevşek ayrıştırılır; çıkarılamayan alan `null` olur (UYDURMA YOK).
// - Liste SIRALI DEĞİLDİR (karar tarihi sırasında değil): sonuçlar yalnız o sayfa içinde karar tarihine göre azalan sıralanır.
// - Karar sayfası: `div.news__detail-article` içinde `h2.news__detail-article-title`, bir tablo (Karar Tarihi, Karar No, Konu Özeti) ve serbest HTML (metin). Yan sütundaki
//   duyuru/bağlantı parçacıkları karar metni DEĞİLDİR: makale kutusu iç içe `div` sayılarak çıkarılır. Kararlar HTML'dir (ölçüm); yanıt PDF ise (içerik türü ya da `%PDF-` imzası)
//   metin `../pdf.ts` `pdfMetne` ile çıkarılır (şifreli/metinsiz/bozuk: `pdf_donusturulemedi`; metin `PDF_METIN_AZAMI_KARAKTER`'i aşarsa `ayristirma`/`pdf_metni_cok_buyuk`).
// - Kimlik kanıtı ZORUNLUDUR: karar sayfası bir Kurul karar numarasını YALNIZ künye alanında taşır: başlığın altındaki künye tablosunun "Karar No" hücresi (değerin tamamı
//   `<yıl>/<sıra>`; ilk tablo bir paragraftan sonra gelirse künye tablosu sayılmaz) ya da başlıktaki "<tarih> tarihli ve <yıl>/<sıra> sayılı" karar cümlesi (PDF: satır başındaki
//   "Karar No : …" satırı). Gövde metninde geçen "Karar No : …" ya da başka kararlara atıf kimlik kanıtı DEĞİLDİR. Taşımayan sayfa karar sayılmaz: adreste (ya da `karar_no`'da)
//   numara varsa `ayristirma_kaymasi`/`kimlik_dogrulanamadi`, yoksa `ayristirma`/`karar_sayfasi_degil` (keyfi `/Icerik/<n>/<slug>` sayfaları karar etiketi almaz).
//   Tarih ve konu özeti de aynı alanlardan alınır; PDF'te tarih yalnız "Karar Tarihi :" satırından ya da karar cümlesinin hemen önündeki tarihten gelir (yoksa `null`) ve PDF
//   belgesi düşük güvenli künye için `ayristirma_kaymasi_olasi` taşır (PDF düzeni canlıda görülmedi).
//
// Künye (şema `Kunye` değişmedi; KVKK'ya uyarlama): `tur: "KVKK_KURUL_KARARI"`, `mahkeme: "Kişisel Verileri Koruma Kurulu"`, `esas_no: ""` (Kurul kararlarının esas numarası
// yoktur), `karar_no: "YYYY/N"`, `daire`: KONU ÖZETİ (künyede ayrı bir konu/başlık alanı olmadığından; en çok 200 karakter), `resmi_link`: karar sayfası,
// `tr_uri: tr://kurul/kvkk/<yıl>-<karar_no>`. Kimlik `kvkk:<yıl>-<karar_no>` (numara okunamazsa `kvkk:s<sayfa_no>`, `tr_uri: null` ve `tr_uri_uretilemedi` uyarısı).
//
// İş sınırları: bir liste sayfasından en çok `LISTE_OGE_TAVANI` (50) öğe işlenir (ölçülen: 10). `toplam`: son sayfada kesin, başka sayfada alt sınırdır
// (`(sonSayfa − 1) × 10 + 1`); daha fazla sayfa varsa `sonuc_tavani_kesildi`. `yil`/`tarih_*` süzgeçleri YALNIZ getirilen sayfada çalışır (`istemci_tarafi_suzme`).
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, User-Agent, host izin listesi, yönlendirme ve köprü hataları `KaynakIstemcisi`/`kopru.ts`'tedir.
// Günlük yazılmaz. Kaydı `adaptorler/index.ts` yapar (bu dosya `kaydet` ÇAĞIRMAZ).

import {
  bolumDisiKarar,
  KVKK_KURUL,
  kvkkKararNoCoz,
  kvkkKararNoMetni,
  kvkkKararSlug,
  kvkkKimligi,
  kvkkSlugKarari,
  kvkkTrUri,
  kvkkYolCoz,
  type BolumDisiKarar,
  type KvkkKarar,
} from "../../kurul-kvkk";
import type { Sonuc } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import { HTML_AZAMI_KARAKTER, htmlBaglantilari, htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { pdfMetne } from "../pdf";
import { AramaSonucu, Belge, Kunye, belgeKur, bosMu, ekle, metniDenetle, sayfalamaDenetle, tamSayiMi, tarihCoz, temizMetin } from "../ortak";
import { gunGecerliMi, gunMetni } from "../saat-tr";

export const KAYNAK = KVKK_KURUL;
export const HOST = "www.kvkk.gov.tr";
export const TABAN_URL = `https://${HOST}`;
export const LISTE_YOLU = "/Icerik/5406/kurul-karar-ozetleri";
export const ARAMA_YOLU = "/search-decision";
/** Karar özetleri bölümünün sayfa kimliği (liste adresindeki `5406`; arama formunun gizli `parent` alanı). */
export const BOLUM_KIMLIGI = "5406";
export const SAYFA_BOYUTU = 10;
export const SAYFA_EN_COK = 200;
export const SORGU_AZAMI_KARAKTER = 200;
export const LISTE_OGE_TAVANI = 50;
export const KONU_AZAMI_KARAKTER = 200;
/** PDF'ten çıkan metnin en uzun hali (gövde tavanı baytı sınırlar; sıkıştırılmış akış büyüyebilir): HTML tavanıyla aynı. */
export const PDF_METIN_AZAMI_KARAKTER = HTML_AZAMI_KARAKTER;
/** PDF metninde başlık/künye aranan baş bölüm (karakter). */
const PDF_BASLIK_PENCERESI = 600;
export const MAHKEME = "Kişisel Verileri Koruma Kurulu";
export const TUR = "KVKK_KURUL_KARARI";
/** Sayfalar HTML'dir (köprü yalnız `accept` ve `accept-language` iletir). */
const KABUL = { accept: "text/html,application/xhtml+xml;q=0.9" };

const adresi = (yol: string): string => `${TABAN_URL}${yol}`;

// --- ayrıştırma yardımcıları ----------------------------------------------------------------------------------------

const TARIH_KALIBI = /(?<![0-9])([0-9]{1,2})\s*[./]\s*([0-9]{1,2})\s*[./]\s*((?:19|20)[0-9]{2})(?![0-9])/;
const BASLIK_NO_KALIBI = /(?<![0-9])((?:19|20)[0-9]{2})\s*\/\s*([0-9]{1,6})\s+[Ss]ay[ıiİI]l[ıiİI]/;

/** Metindeki ilk geçerli gün-ay-yıl (`26/12/2024`, `07.11.2024`) → `YYYY-AA-GG`; yok ya da takvimde olmayan gün `null`. */
export function tarihCikar(metin: string): string | null {
  const e = TARIH_KALIBI.exec(metin);
  if (e === null) return null;
  const [gun, ay, yil] = [Number(e[1]), Number(e[2]), Number(e[3])];
  return gunGecerliMi(yil, ay, gun) ? gunMetni(yil, ay, gun) : null;
}

/** Başlıktaki "<yıl>/<sıra> sayılı" → karar numarası; yok `null`. */
export function baslikKararNo(metin: string): KvkkKarar | null {
  const e = BASLIK_NO_KALIBI.exec(metin);
  return e === null ? null : { yil: Number(e[1]), sira: Number(e[2]) };
}

const ACILIS_TIRNAKLARI = /^["“”„‟'‘]+/;
const KAPANIS_TIRNAKLARI = /["“”„‟'‘’]+$/;
const KONU_SONU = /["“”„‟]?\s*(?:hakkında|ile ilgili)\s*["“”„‟]?\s+Kişisel\s+Verileri\s+Koruma\s+Kurulunun\b/i;

/** Başlıktaki konu özeti: "\"<konu>\" hakkında Kişisel Verileri Koruma Kurulunun …" → `<konu>`; kalıp yoksa `null` (başlığın tamamı konu sayılmaz). */
export function baslikKonusu(baslik: string): string | null {
  const e = KONU_SONU.exec(baslik);
  if (e === null || e.index === 0) return null;
  const konu = temizMetin(baslik.slice(0, e.index).replace(ACILIS_TIRNAKLARI, "").replace(KAPANIS_TIRNAKLARI, ""), KONU_AZAMI_KARAKTER);
  return konu === "" ? null : konu;
}

type KunyeGirdisi = { sayfaNo: string; yol: string; karar: KvkkKarar | null; tarih: string | null; konu: string | null };

/** Künye kurar. Karar numarası yoksa kimlik sayfa numarasından kurulur ve `tr_uri` yazılmaz (`tr_uri_uretilemedi` uyarısı eklenir). */
function kunyeKur(a: KunyeGirdisi, uyarilar: string[]): Sonuc {
  const uri = a.karar === null ? null : kvkkTrUri(a.karar);
  if (uri === null) ekle(uyarilar, "tr_uri_uretilemedi");
  return Kunye.parse({
    tip: "karar",
    kaynak: KAYNAK,
    kimlik: a.karar === null ? `${KAYNAK}:s${a.sayfaNo}` : kvkkKimligi(a.karar),
    tur: TUR,
    mahkeme: MAHKEME,
    daire: a.konu,
    esas_no: "",
    karar_no: a.karar === null ? null : kvkkKararNoMetni(a.karar),
    karar_tarihi: a.tarih,
    resmi_link: adresi(a.yol),
    tr_uri: uri,
  });
}

// --- liste -----------------------------------------------------------------------------------------------------------

type ListeOgesi = { yol: string; sayfaNo: string; slug: string; baslik: string };
/** `sayfalamaBelirsiz`: sayfada sayfalama izi var ama sayfa numarası okunamadı (`toplam` kesin sayılamaz). */
type Liste = { ogeler: ListeOgesi[]; sonSayfa: number | null; atlanan: number; sayfalamaBelirsiz: boolean };

/** Sınıf listesinde TAM bir sınıf adı (`members-x` ya da `x-members` DEĞİL); öğe başı ve bölüm başı için ortak kalıp parçası. */
const sinifKalibi = (ad: string): string => `["'](?:[^"']*\\s)?${ad}(?:\\s[^"']*)?["']`;
const BOLUM_BASI = new RegExp(`<section\\b[^>]*\\bclass\\s*=\\s*${sinifKalibi("members")}[^>]*>`, "i");

/** `<section class="members">` içi: eşleşen `</section>`'a kadar (iç içe `<section>` derinlik sayılır); kapanış yoksa sayfa sonuna kadar. Bölüm yoksa `null`. */
function uyeBolumu(html: string): string | null {
  const bas = BOLUM_BASI.exec(html);
  if (bas === null) return null;
  const icBaslangic = bas.index + bas[0].length;
  const etiket = /<(\/?)section\b[^>]*>/gi;
  etiket.lastIndex = icBaslangic;
  let derinlik = 1;
  for (let e = etiket.exec(html); e !== null; e = etiket.exec(html)) {
    derinlik += e[1] === "/" ? -1 : 1;
    if (derinlik === 0) return html.slice(icBaslangic, e.index);
  }
  return html.slice(icBaslangic);
}

/** Sınıf listesinde TAM `members__item` (kardeş sınıf `members__item-meta` bir öğe başı DEĞİLDİR; `\b` tire sınırında eşleşirdi). */
const OGE_BASI = new RegExp(`<div\\b[^>]*\\bclass\\s*=\\s*${sinifKalibi("members__item")}[^>]*>`, "gi");
const BASLIK_ETIKETI = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i;
const SAYFA_PARAMETRESI = /^[0-9]{1,6}$/;
/** Sayfalamanın işaret ettiği yol: liste (`/Icerik/<n>/kurul-karar-ozetleri`) ya da arama (`/search-decision`). */
const SAYFALAMA_YOLU = /^\/(?:Icerik\/[0-9]+\/kurul-karar-ozetleri|search-decision)\/?$/;
const SAYFALAMA_SINIFI = new RegExp(`\\bclass\\s*=\\s*(?:${sinifKalibi("page-item")}|${sinifKalibi("pagination")})`, "i");
const KVKK_HOSTLARI: ReadonlySet<string> = new Set(["www.kvkk.gov.tr", "kvkk.gov.tr"]);

type Sayfalama = { son: number | null; belirsiz: boolean };

/**
 * Sayfalama bağlantıları: en büyük `?page=<n>` (liste ve arama adresleri). Bağlantılar `taban` (istenen sayfanın adresi) üzerinden çözülür: göreli adresler (`?page=2`,
 * `/Icerik/5406/kurul-karar-ozetleri?page=2`) de okunur; başka ana makineye giden bağlantılar sayılmaz. `belirsiz`: hiçbir sayfa numarası okunamadı AMA sayfada sayfalama
 * izi var (sayfalama sınıfı ya da liste dışı bir yola giden `page=` bağlantısı): `toplam` kesin sayılamaz, çağıran uyarı verir.
 */
function sayfalamaOku(html: string, taban: string): Sayfalama {
  let en = 0;
  let iz = SAYFALAMA_SINIFI.test(html);
  for (const [href] of htmlBaglantilari(html)) {
    let url: URL;
    try {
      url = new URL(href, taban);
    } catch {
      continue;
    }
    if (!KVKK_HOSTLARI.has(url.hostname)) continue;
    const sayfa = url.searchParams.get("page");
    if (sayfa === null) continue;
    if (SAYFALAMA_YOLU.test(url.pathname) && SAYFA_PARAMETRESI.test(sayfa)) en = Math.max(en, Number(sayfa));
    else iz = true;
  }
  return en >= 1 ? { son: en, belirsiz: false } : { son: null, belirsiz: iz };
}

const DEVAM_ETIKETI = /<a\b[^>]*>/gi;
const DEVAM_SINIFI = new RegExp(`\\bclass\\s*=\\s*${sinifKalibi("read-more")}`, "i");
const HREF_OZNITELIGI = /\bhref\s*=\s*["']([^"']*)["']/i;

/**
 * Bölümdeki "sonuç" bağlantıları (yol kümesi): numaralı karar adresleri (`/Icerik/<n>/<yıl>-<no>`) ve `read-more` ile işaretli `/Icerik/` adresleri. Kenar çubuğundaki
 * haber/duyuru bağlantıları (`/Icerik/<n>/<ad>`) dahil DEĞİLDİR.
 */
function sonucBaglantilari(bolum: string): Set<string> {
  const yollar = new Set<string>();
  for (const [href] of htmlBaglantilari(bolum)) {
    const y = kvkkYolCoz(href);
    if (y !== null && kvkkSlugKarari(y.slug) !== null) yollar.add(y.yol);
  }
  for (const m of bolum.matchAll(DEVAM_ETIKETI)) {
    if (!DEVAM_SINIFI.test(m[0])) continue;
    const href = HREF_OZNITELIGI.exec(m[0]);
    const y = href === null ? null : kvkkYolCoz(href[1]);
    if (y !== null) yollar.add(y.yol);
  }
  return yollar;
}

/** "Bu sayfa sonuç gösteriyor" kanıtı: sonuç bağlantısı ya da metinde "<yıl>/<no> sayılı" başlığı. */
const sonucKaniti = (bolum: string): boolean => sonucBaglantilari(bolum).size > 0 || BASLIK_NO_KALIBI.test(htmlMetne(bolum));

/**
 * Liste/arama sayfasını ayrıştırır (`sayfa`: istenen sayfa, kayma kanıtı için; `taban`: sayfanın adresi, göreli sayfalama bağlantılarını çözmek için). `section.members` yoksa
 * `ayristirma_kaymasi`/`liste_bolumu_yok`. Okunamayan blok (başlık ya da geçerli karar bağlantısı yok) atlanır ve `atlanan` sayılır; AYRICA öğe bloğu olarak tanınmayan ama
 * bölümde karar bağlantısı taşıyan öğeler (kısmi kayma: 10 öğeden 9'unun sınıfı değişmiş) de `atlanan`a eklenir: okunan döner, kayıp sessiz kalmaz (çağıran uyarı verir).
 * HİÇ öğe okunamadıysa ve ya öğe blokları vardır, ya sayfa sonuç gösteriyordur (`sonucKaniti`; ya da sayfalama bu sayfanın var olduğunu söylüyordur)
 * `ayristirma_kaymasi`/`liste_ogeleri_okunamadi`: sayfa sonuç gösterirken sessiz boş sonuç dönmez. Kanıt yoksa `ogeler` boştur: bunun "sonuç yok" mu kayma mı olduğuna çağıran
 * karar verir (sorgusuz liste hiç boş olmaz; sorgulu aramada boşluk uyarıyla bildirilir).
 */
export function listeAyristir(html: string, sayfa = 1, taban: string = `${TABAN_URL}${LISTE_YOLU}`): Liste {
  const bolum = uyeBolumu(html);
  if (bolum === null) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bolumu_yok");
  const baslar = [...bolum.matchAll(OGE_BASI)].map((m) => m.index);
  const ogeler: ListeOgesi[] = [];
  const gorulen = new Set<string>();
  const blokYollari = new Set<string>(); // geçerli bağlantısı olan her blok (başlığı olmasa da): aşağıda "tanınmayan öğe" sayılmaz
  let atlanan = 0;
  for (let i = 0; i < baslar.length && i < LISTE_OGE_TAVANI; i += 1) {
    const blok = bolum.slice(baslar[i], baslar[i + 1] ?? bolum.length);
    const h2 = BASLIK_ETIKETI.exec(blok);
    const baslik = h2 === null ? "" : temizMetin(htmlMetne(h2[1]!), 600);
    const bag = htmlBaglantilari(blok)
      .map(([href]) => kvkkYolCoz(href))
      .find((y) => y !== null);
    if (bag !== undefined && bag !== null) blokYollari.add(bag.yol);
    if (baslik === "" || bag === undefined || bag === null || gorulen.has(bag.yol)) {
      atlanan += 1;
      continue;
    }
    gorulen.add(bag.yol);
    ogeler.push({ yol: bag.yol, sayfaNo: bag.sayfaNo, slug: bag.slug, baslik });
  }
  // Öğe bloğu olarak tanınmayan sonuç bağlantıları (sınıfı değişmiş öğeler). Blok sayısı tavanı aştıysa fazlası zaten bilerek işlenmedi: sayılmaz.
  if (baslar.length <= LISTE_OGE_TAVANI) {
    for (const yol of sonucBaglantilari(bolum)) if (!gorulen.has(yol) && !blokYollari.has(yol)) atlanan += 1;
  }
  const { son: sonSayfa, belirsiz: sayfalamaBelirsiz } = sayfalamaOku(html, taban);
  if (ogeler.length === 0) {
    // Sayfalama bu sayfanın var olduğunu söylüyorsa (ilk sayfada: en az iki sayfa) boş bölüm sonuç DEĞİLDİR.
    const sayfalamaVar = sonSayfa !== null && sonSayfa >= Math.max(sayfa, 2);
    if (baslar.length > 0 || sayfalamaVar || sonucKaniti(bolum)) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_ogeleri_okunamadi");
  }
  return { ogeler, sonSayfa, atlanan, sayfalamaBelirsiz };
}

/** Liste öğesi → künye (tarih ve numara başlıktan gevşek çıkarılır; numara yoksa adres slug'ından). */
function ogeKunyesi(o: ListeOgesi, uyarilar: string[]): Sonuc {
  const karar = baslikKararNo(o.baslik) ?? kvkkSlugKarari(o.slug);
  return kunyeKur({ sayfaNo: o.sayfaNo, yol: o.yol, karar, tarih: tarihCikar(o.baslik), konu: baslikKonusu(o.baslik) }, uyarilar);
}

/** Karar tarihine göre azalan (tarihsizler sonda; eşit tarihte özgün sıra korunur). */
function tarihineGoreSirala(ogeler: Sonuc[]): Sonuc[] {
  const anahtar = (k: Sonuc): string => (k.tip === "karar" ? (k.karar_tarihi ?? "") : "");
  return ogeler
    .map((k, sira) => ({ k, sira }))
    .sort((a, b) => (anahtar(a.k) < anahtar(b.k) ? 1 : anahtar(a.k) > anahtar(b.k) ? -1 : a.sira - b.sira))
    .map((x) => x.k);
}

// --- girdi doğrulama -------------------------------------------------------------------------------------------------

function sorguDenetle(sorgu: unknown): string | null {
  if (sorgu === null || sorgu === undefined) return null;
  if (typeof sorgu !== "string") throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  if (bosMu(sorgu)) return null;
  const temiz = temizMetin(sorgu);
  if ([...temiz].length > SORGU_AZAMI_KARAKTER) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  return temiz;
}

function yilDenetle(yil: unknown): number | null {
  if (yil === null || yil === undefined) return null;
  if (!tamSayiMi(yil) || yil < 1900 || yil > 2100) throw new AdaptorHatasi("ayristirma", "gecersiz_yil");
  return yil;
}

// --- ara -----------------------------------------------------------------------------------------------------------

/** Liste ya da arama sayfasının adresi (ilk sayfada `page` parametresi yazılmaz: ölçülen istek buydu). */
function listeAdresi(sorgu: string | null, sayfa: number): string {
  const url = new URL(sorgu === null ? `${TABAN_URL}${LISTE_YOLU}` : `${TABAN_URL}${ARAMA_YOLU}`);
  if (sorgu !== null) {
    url.searchParams.set("parent", BOLUM_KIMLIGI);
    url.searchParams.set("q", sorgu);
  }
  if (sayfa > 1) url.searchParams.set("page", String(sayfa));
  return url.href;
}

/**
 * Karar özeti listesi ya da sitenin aramasıyla sonuçlar. Çağrı başına tam olarak BİR istek atar.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_sorgu|gecersiz_yil|gecersiz_tarih|gecersiz_sayfalama` (istek atılmadan); `ayristirma_kaymasi`; ilk sayfadan sonraki sayfada öğe yoksa
 *   `http_400`/`sayfa_toplamin_otesinde`; kaynak/köprü hataları olduğu gibi.
 */
export async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const sorgu = sorguDenetle(govde["sorgu"]);
  const yil = yilDenetle(govde["yil"]);
  const bas = tarihCoz(govde["tarih_bas"]);
  const bit = tarihCoz(govde["tarih_bit"]);
  if (bas !== null && bit !== null && bas > bit) throw new AdaptorHatasi("ayristirma", "gecersiz_tarih");
  const sayfa = govde["sayfa"] ?? 1;
  sayfalamaDenetle(sayfa, SAYFA_BOYUTU);
  const sayfaNo = sayfa as number;
  if (sayfaNo > SAYFA_EN_COK) throw new AdaptorHatasi("ayristirma", "gecersiz_sayfalama");

  const adres = listeAdresi(sorgu, sayfaNo);
  const y = await istemci.metinAl("GET", adres, { islem: "ara", basliklar: KABUL });
  const liste = listeAyristir(y.metin, sayfaNo, adres);
  const uyarilar: string[] = [];
  // Okunamayan ya da tanınmayan öğe (kısmi kayma) ve okunamayan sayfalama (kaç sayfa olduğu bilinmiyor: `toplam` kesin değil): okunan döner ama sessizce değil.
  // Sorgusuz liste çok sayfalıdır: sayfa bağlantısı hiç görünmüyorsa sayfalamanın yapısı değişmiştir, ilk sayfanın sayısı toplam sanılmasın.
  if (liste.atlanan > 0 || liste.sayfalamaBelirsiz || (sorgu === null && liste.sonSayfa === null)) ekle(uyarilar, "ayristirma_kaymasi_olasi");

  if (liste.ogeler.length === 0) {
    // Bölüm var, öğe yok, sayfa sonuç gösterdiğine dair kanıt yok (kanıt varsa `listeAyristir` zaten kayma fırlattı). Sonraki sayfada: sayfa toplamın ötesindedir.
    if (sayfaNo > 1) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
    // Sorgusuz liste (canlıda 36 sayfa) hiç boş olmaz: boş bölüm kaymadır. Sorgulu aramada "sonuç yok" ile kayma bu tek yanıttan ayırt edilemez: boş sonuç döner ama açık bir
    // kayma uyarısıyla; sessiz `{ogeler: [], toplam: 0}` asla dönmez. (Araç, kısa söz sonuç verince sayfanın okunabildiğini görür ve uyarıyı düşürür.)
    if (sorgu === null) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
    ekle(uyarilar, "ayristirma_kaymasi_olasi");
    return AramaSonucu.parse({ ogeler: [], toplam: 0, uyarilar });
  }

  let ogeler = liste.ogeler.map((o) => ogeKunyesi(o, uyarilar));
  const sonSayfa = Math.max(liste.sonSayfa ?? sayfaNo, sayfaNo);
  const dahaVar = sonSayfa > sayfaNo;
  // Son sayfada (ya da tek sayfada) kesin; ortadaki sayfalarda yalnız alt sınır.
  const toplam = dahaVar ? (sonSayfa - 1) * SAYFA_BOYUTU + 1 : (sonSayfa - 1) * SAYFA_BOYUTU + liste.ogeler.length;
  if (dahaVar) ekle(uyarilar, "sonuc_tavani_kesildi");

  if (yil !== null || bas !== null || bit !== null) {
    ogeler = ogeler.filter((k) => {
      if (k.tip !== "karar") return false;
      const tarih = k.karar_tarihi;
      const kararYili = tarih !== null ? Number(tarih.slice(0, 4)) : k.karar_no !== null ? Number(k.karar_no.slice(0, 4)) : null;
      if (yil !== null && kararYili !== yil) return false;
      if (bas !== null && (tarih === null || tarih < bas)) return false;
      if (bit !== null && (tarih === null || tarih > bit)) return false;
      return true;
    });
    ekle(uyarilar, "istemci_tarafi_suzme");
  }
  return AramaSonucu.parse({ ogeler: tarihineGoreSirala(ogeler), toplam, uyarilar });
}

// --- getir -----------------------------------------------------------------------------------------------------------

/** `div.news__detail-article` kutusunun iç HTML'i (iç içe `div` sayılarak). Kutu yoksa ya da kapanmıyorsa (kırpılmış sayfa) `null`. */
export function makaleKutusu(html: string): string | null {
  const bas = /<div\b[^>]*\bclass\s*=\s*["'](?:[^"']*\s)?news__detail-article(?:\s[^"']*)?["'][^>]*>/i.exec(html);
  if (bas === null) return null;
  const baslangic = bas.index + bas[0].length;
  const etiket = /<(\/?)div\b[^>]*>/gi;
  etiket.lastIndex = baslangic;
  let derinlik = 1;
  for (let e = etiket.exec(html); e !== null; e = etiket.exec(html)) {
    derinlik += e[1] === "/" ? -1 : 1;
    if (derinlik === 0) return html.slice(baslangic, e.index);
  }
  return null;
}

// Künye alanları YALNIZ yapısal yerlerinden okunur (serbest metinde geçen "Karar No : …" bir alıntıdır, künye değildir):
//   HTML: makale kutusunun başındaki künye tablosu (`<tr><td>Karar No</td><td>:</td><td>2024/2196</td></tr>`; ilk `<table>` bir paragraf/listeden SONRA geliyorsa künye tablosu DEĞİLDİR);
//   PDF:  satır başında `Etiket : değer` (satırın tamamı); satır sonu olmayan çıkarımda etiket bulunamaz (null).
const TAM_KARAR_NO = /^((?:19|20)[0-9]{2})\s*\/\s*([0-9]{1,6})$/;
const ETIKET_NO = /^Karar\s+No$/i;
const ETIKET_TARIHI = /^Karar\s+Tarihi$/i;
const ETIKET_KONUSU = /^Konu\s+Özeti$/i;
const KUNYE_TABLOSU = /<table\b[\s\S]*?<\/table>/i;
const TABLO_SATIRI = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const TABLO_HUCRESI = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
const TABLODAN_ONCE_GOVDE = /<(?:p|ul|ol|li|h[3-6])\b/i;

/** Makale kutusundaki künye tablosu → `[etiket, değer]` çiftleri (başlığın hemen altındaki ilk tablo; yoksa boş). */
function kunyeSatirlari(kutu: string): Array<[string, string]> {
  const tablo = KUNYE_TABLOSU.exec(kutu);
  if (tablo === null || TABLODAN_ONCE_GOVDE.test(kutu.slice(0, tablo.index))) return [];
  const cikti: Array<[string, string]> = [];
  for (const satir of tablo[0].matchAll(TABLO_SATIRI)) {
    const hucreler = [...satir[1]!.matchAll(TABLO_HUCRESI)].map((h) => temizMetin(htmlMetne(h[1]!), 2000)).filter((h) => h !== "" && h !== ":");
    if (hucreler.length >= 2) cikti.push([hucreler[0]!.replace(/\s*:\s*$/, ""), hucreler.slice(1).join(" ").replace(/^\s*:\s*/, "")]);
  }
  return cikti;
}

const tabloDegeri = (satirlar: Array<[string, string]>, etiket: RegExp): string | null => satirlar.find(([e]) => etiket.test(e))?.[1] ?? null;

/** PDF metninde `Etiket : değer` biçiminde BAŞTAN SONA tek satır; yoksa `null`. */
function satirDegeri(metin: string, etiketKalibi: string): string | null {
  const e = new RegExp(`^[ \\t]*${etiketKalibi}[ \\t]*:[ \\t]*(.+?)[ \\t]*$`, "im").exec(metin);
  return e === null ? null : e[1]!;
}

/** Başlıktaki Kurul karar cümlesi: "<tarih> tarih(li) ve <yıl>/<no> sayılı". Karar numarası ve (cümlenin hemen önündeki) karar tarihi. */
const KUNYE_BASLIK_KALIBI = /tarih(?:li)?\s+ve\s+((?:19|20)[0-9]{2})\s*\/\s*([0-9]{1,6})\s+[Ss]ay[ıiİI]l[ıiİI]/i;
const KUNYE_BASLIK_HEPSI = new RegExp(KUNYE_BASLIK_KALIBI.source, "gi");
const TARIH_KALIBI_HEPSI = new RegExp(TARIH_KALIBI.source, "g");
const BASLIK_TARIH_PENCERESI = 30;

function kunyeBasligi(baslik: string): { no: KvkkKarar; tarih: string | null } | null {
  const e = KUNYE_BASLIK_KALIBI.exec(baslik);
  if (e === null) return null;
  let tarih: string | null = null; // cümleden önceki pencerenin SON geçerli tarihi
  for (const t of baslik.slice(Math.max(0, e.index - BASLIK_TARIH_PENCERESI), e.index).matchAll(TARIH_KALIBI_HEPSI)) {
    const gun = tarihCikar(t[0]);
    if (gun !== null) tarih = gun;
  }
  return { no: { yil: Number(e[1]), sira: Number(e[2]) }, tarih };
}

/** Bölüm dışındaki kararın sayfası (duyuru olabilir) kararı metninde "<tarih> tarihli ve <yıl>/<no> sayılı" diye, kendi tarihiyle anıyor mu? */
function metinKanitlarMi(metin: string, { karar, tarih }: BolumDisiKarar): boolean {
  for (const e of metin.matchAll(KUNYE_BASLIK_HEPSI)) {
    const k = kunyeBasligi(metin.slice(Math.max(0, e.index - BASLIK_TARIH_PENCERESI), e.index + e[0].length));
    if (k?.no.yil === karar.yil && k.no.sira === karar.sira && k.tarih === tarih) return true;
  }
  return false;
}

function pdfMi(mime: string | null, bayt: Uint8Array): boolean {
  if (mime !== null && /application\/pdf/i.test(mime)) return true;
  return bayt.length >= 5 && bayt[0] === 0x25 && bayt[1] === 0x50 && bayt[2] === 0x44 && bayt[3] === 0x46 && bayt[4] === 0x2d;
}

/**
 * `karar_no` için sitenin aramasıyla sayfa yolunu bulur (tam bir eşleşme gerekir). `ara` ile AYNI ayrıştırmayı kullanır: liste kaymışsa `ayristirma_kaymasi` (ASLA
 * `karar_bulunamadi`). `karar_bulunamadi` yalnız arama okunabilir sonuç döndürüp (hiçbir öğe atlanmadan) hiçbiri eşleşmediğinde verilir; arama boşsa ya da çok sayfalıysa
 * (`bolumde_cikmadi`), bazı öğeler okunamadıysa (`arama_sonucu_dogrulanamadi`) "yok" kanıtlanamaz.
 */
async function yoluBul(istemci: KaynakIstemcisi, karar: KvkkKarar): Promise<string> {
  const adres = listeAdresi(kvkkKararNoMetni(karar), 1);
  const y = await istemci.metinAl("GET", adres, { islem: "getir", basliklar: KABUL });
  const liste = listeAyristir(y.metin, 1, adres);
  const eslesen = new Set<string>();
  for (const o of liste.ogeler) {
    const k = baslikKararNo(o.baslik) ?? kvkkSlugKarari(o.slug);
    if (k !== null && k.yil === karar.yil && k.sira === karar.sira) eslesen.add(o.yol);
  }
  if (eslesen.size === 0) {
    // "Yok" yalnız arama TEK sayfaysa ve eksiksiz okunduysa söylenir: arama boşsa, bazı öğeler okunamadıysa, ya da sonuç birden çok sayfaysa (yalnız ilk sayfaya bakıldı;
    // canlı ölçüm sözcüklerle yapıldı, karar numarasıyla arama ayrıca ölçülmedi) ya da sayfalama okunamıyorsa kanıtlanamaz.
    const tekSayfa = liste.sonSayfa === null && !liste.sayfalamaBelirsiz;
    if (liste.atlanan > 0) throw new AdaptorHatasi("ayristirma_kaymasi", "arama_sonucu_dogrulanamadi");
    if (liste.ogeler.length === 0 || !tekSayfa) throw new AdaptorHatasi("indeks_yok", `bolumde_cikmadi/${liste.ogeler.length}${tekSayfa ? "" : "+"}`);
    throw new AdaptorHatasi("http_404", "karar_bulunamadi");
  }
  if (eslesen.size > 1) throw new AdaptorHatasi("ayristirma", "karar_belirsiz");
  return [...eslesen][0]!;
}

/**
 * Karar özeti metni ve künyesi. `yol` doğrudan bir istektir; `karar_no` ile önce arama (ikinci istek).
 *
 * Yanıt HTML ise metin makale kutusundan, PDF ise (içerik türü ya da imza) `pdfMetne` ile çıkarılır (`mime: "application/pdf"`; gövdesi resimse `govde_resim_olabilir` uyarısıyla). İki durumda da sayfa bir Kurul karar
 * numarası TAŞIMALIDIR ("Karar No : <yıl>/<sıra>" ya da "<yıl>/<sıra> sayılı" başlığı): taşımıyorsa karar sayılmaz (`ayristirma_kaymasi`/`kimlik_dogrulanamadi` adreste ya da
 * `karar_no`'da numara varsa; yoksa `ayristirma`/`karar_sayfasi_degil`). Numara istenenden farklıysa `ayristirma`/`kimlik_uyusmazligi` (başka kararın metni dönmez).
 * Makale kutusu ya da metin yoksa `ayristirma_kaymasi`; PDF şifreli/metinsiz/bozuksa `pdf_donusturulemedi`; PDF metni `PDF_METIN_AZAMI_KARAKTER`'i aşarsa
 * `ayristirma`/`pdf_metni_cok_buyuk`.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`yol_ya_da_karar_no` (ikisi birden ya da hiçbiri), `gecersiz_yol`, `gecersiz_karar_no` (istek atılmadan).
 */
export async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const yolGirdisi = govde["yol"];
  const noGirdisi = govde["karar_no"];
  metniDenetle(yolGirdisi, "gecersiz_yol");
  metniDenetle(noGirdisi, "gecersiz_karar_no");
  const yolVar = !bosMu(yolGirdisi);
  const noVar = !bosMu(noGirdisi);
  if (yolVar === noVar) throw new AdaptorHatasi("ayristirma", "yol_ya_da_karar_no"); // tam olarak biri verilmeli
  const istenenNo = noVar ? kvkkKararNoCoz(noGirdisi) : null;
  if (noVar && istenenNo === null) throw new AdaptorHatasi("ayristirma", "gecersiz_karar_no");
  const verilenYol = yolVar ? kvkkYolCoz(yolGirdisi) : null;
  if (yolVar && verilenYol === null) throw new AdaptorHatasi("ayristirma", "gecersiz_yol");

  const bolumDisi = bolumDisiKarar(istenenNo, verilenYol?.sayfaNo);
  const yol = verilenYol !== null ? verilenYol : kvkkYolCoz(bolumDisi?.yol ?? (await yoluBul(istemci, istenenNo!)))!;
  const istenen: KvkkKarar | null = istenenNo ?? bolumDisi?.karar ?? kvkkSlugKarari(yol.slug);

  const y = await istemci.istek("GET", adresi(yol.yol), { beklenen: "html", islem: "getir", basliklar: KABUL });
  const uyarilar: string[] = [];
  let mime: string;
  let metin: string;
  let baslikMetni: string;
  let noDegeri: string | null;
  let tarihDegeri: string | null;
  let konuDegeri: string | null;
  const pdf = pdfMi(y.basliklar.get("content-type"), y.bayt);
  if (pdf) {
    mime = "application/pdf";
    metin = await pdfMetne(y.bayt, uyarilar);
    if (metin.length > PDF_METIN_AZAMI_KARAKTER) throw new AdaptorHatasi("ayristirma", "pdf_metni_cok_buyuk");
    baslikMetni = temizMetin(metin.slice(0, PDF_BASLIK_PENCERESI), PDF_BASLIK_PENCERESI); // PDF'te başlık etiketi yok: metnin başı
    noDegeri = satirDegeri(metin, "Karar[ \\t]+No");
    tarihDegeri = satirDegeri(metin, "Karar[ \\t]+Tarihi");
    konuDegeri = satirDegeri(metin, "Konu[ \\t]+Özeti");
  } else {
    mime = "text/html";
    const kutu = makaleKutusu(y.metin);
    if (kutu === null) throw new AdaptorHatasi("ayristirma_kaymasi", "makale_kutusu_yok");
    metin = htmlMetne(kutu);
    if (bosMu(metin)) throw new AdaptorHatasi("ayristirma_kaymasi", "karar_metni_bos");
    const baslik = /<h2\b[^>]*news__detail-article-title[^>]*>([\s\S]*?)<\/h2>/i.exec(kutu);
    baslikMetni = baslik === null ? "" : temizMetin(htmlMetne(baslik[1]!), 600);
    const satirlar = kunyeSatirlari(kutu);
    noDegeri = tabloDegeri(satirlar, ETIKET_NO);
    tarihDegeri = tabloDegeri(satirlar, ETIKET_TARIHI);
    konuDegeri = tabloDegeri(satirlar, ETIKET_KONUSU);
  }

  // Karar numarası YALNIZ künye alanında ("Karar No" hücresi/satırı değerin tamamıyla) ya da başlıktaki Kurul karar cümlesinde ("… tarihli ve <yıl>/<no> sayılı") aranır.
  const baslikKunyesi = kunyeBasligi(baslikMetni);
  const noEslesmesi = noDegeri === null ? null : TAM_KARAR_NO.exec(noDegeri);
  const alandakiNo: KvkkKarar | null = noEslesmesi !== null ? { yil: Number(noEslesmesi[1]), sira: Number(noEslesmesi[2]) } : (baslikKunyesi?.no ?? null);
  // Tek istisna, sayfası elle yazılmış karardır: duyuru sayfasının künye alanı yoktur, karar cümlesi numarası ve bilinen tarihiyle metinde aranır.
  const metindekiKarar = alandakiNo === null && bolumDisi !== undefined && metinKanitlarMi(metin, bolumDisi) ? bolumDisi : undefined;
  const sayfadakiNo = alandakiNo ?? metindekiKarar?.karar ?? null;
  // Kimlik kanıtı zorunlu: tanınabilir bir Kurul karar numarası taşımayan sayfa karar etiketi almaz (haber/duyuru ya da kaymış şablon).
  if (sayfadakiNo === null) {
    throw istenen !== null ? new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi") : new AdaptorHatasi("ayristirma", "karar_sayfasi_degil");
  }
  // Kimlik doğrulaması: sayfa başka bir kararı gösteriyorsa onun metni dönmez.
  if (istenen !== null && (sayfadakiNo.yil !== istenen.yil || sayfadakiNo.sira !== istenen.sira)) {
    throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  }
  // Tarih: etiketli alan, sonra başlıktaki karar cümlesinin hemen önündeki tarih. HTML başlığında (ölçülmüş şablon) son çare başlıktaki ilk tarih; PDF'te ASLA (düzeni
  // bilinmiyor: ilk rastlanan tarih yazdırma/yazı tarihi olabilir) → `null`.
  const tarih = metindekiKarar?.tarih ?? (tarihDegeri !== null ? tarihCikar(tarihDegeri) : null) ?? baslikKunyesi?.tarih ?? (pdf ? null : tarihCikar(baslikMetni));
  if (bolumDisi !== undefined && tarih !== bolumDisi.tarih) throw new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");
  const konu = (konuDegeri !== null ? temizMetin(konuDegeri, KONU_AZAMI_KARAKTER) : "") || baslikKonusu(baslikMetni);

  // PDF düzeni canlıda hiç görülmedi: künye (tarih/konu) metin katmanından çıkarılır ve düşük güvenlidir; yetkili gibi sunulmaz (kayıtlı uyarı).
  if (pdf) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  const kunye = kunyeKur({ sayfaNo: yol.sayfaNo, yol: yol.yol, karar: sayfadakiNo, tarih, konu: konu === "" || konu === null ? null : konu }, uyarilar);
  const ham = await belgeKur(y.bayt, mime, metin);
  return Belge.parse({ ...ham, kunye, uyarilar });
}

/**
 * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi). Kurul karar özetlerinde esas numarası yoktur (`esas_no` her zaman boş: bilerek);
 * `daire` başlıktaki konu özetidir, `karar_no`/`tr_uri` başlıktaki "<yıl>/<sıra> sayılı" kalıbından, `karar_tarihi` tarih satırından gelir. Kanarya sayfası çok satırlıdır: alan
 * öğelerin yarısından fazlasında boşsa kayıp sayılır (tek tuhaf satır alarm vermez).
 */
export function kanaryaAlanlari(_govde: Readonly<Record<string, unknown>>): readonly string[] {
  return ["mahkeme", "daire", "karar_no", "karar_tarihi", "tr_uri"];
}

export const kvkkAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: { ara, getir },
  tarihAlanlari: { ara: ["tarih_bas", "tarih_bit"] },
  kanaryaAlanlari,
};
