// Resmî Gazete adaptörü (Python `adapters-tr/hukuk_tr/adaptorler/resmi_gazete.py` portu): statik fihrist sayfaları ve kalem (HTM/PDF) metinleri.
//
// Uçlar (`sources/resmi_gazete.yaml`, kova `cumhurbaskanligi`: 1 istek / 3 sn; mevzuat.gov.tr ile ORTAK kova; hepsi `GET`):
//
// - `fihrist({gun, mukerrer?})`: `/eskiler/YYYY/MM/YYYYMMDD.htm` (`mukerrer=n` verilirse `/eskiler/YYYY/MM/YYYYMMDDM<n>.htm`, o mükerrer
//   sayının fihrist sayfası) → `AramaSonucu` (`RGKalemi` listesi). Çağrı başına tam OLARAK BİR istek atar.
// - `kalem_getir({url})`: `fihrist` sonucundaki bir kalemin adresi → `Belge` (HTM: `htmlMetne`, PDF: `pdfMetne`). Künyesizdir.
// - `kanarya`: ayrı bir işlev değildir (`kayit.ts`): kapı, manifestteki kanarya gövdesiyle `fihrist`'i çağırır.
//
// Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, User-Agent, host izin listesi ve yönlendirme `KaynakIstemcisi`'ndedir (devre kesici
// bekçi DO'sundadır). Günlük yazılmaz. Kaydı `adaptorler/index.ts` yapar (bu dosya `kaydet` ÇAĞIRMAZ).
//
// İstek disiplini: bu kaynak, geliştirici IP'sini bir kez engellemiş Cumhurbaşkanlığı WAF'ının arkasındadır (ölçüm raporu, 4. tur). Bu yüzden her girdi
// KAYNAĞA GİTMEDEN doğrulanır (gelecekteki gün, 1920 öncesi gün, kalem adresi biçimi), fihrist tek istektir ve fihristteki bağlantılar yalnız sayfanın
// kendi günü ve `/eskiler/` ağacı ile sınırlıdır. Ana sayfa reCAPTCHA'lıdır ve kullanılmaz.
//
// Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, Resmî Gazete bölümü):
//
// - Fihrist `text/html`'dir, başlıkta charset yoktur, baytlar windows-1254'tür (UTF-8 ile çözünce 216 bozuk karakter): çözme `KaynakIstemcisi`'nde
//   bayttan yapılır (`baytlariCoz`); `<meta>` ve başlık beyanı yalnız ipucudur.
// - Bağlantı deseni: kalemler `YYYYMMDD-N.htm` ya da `YYYYMMDD-N.pdf` (`sira = N`; kurul ve yargı kararları PDF yayımlanıyor: 23 Aralık 2026 gerçek yanıtı,
//   `test/kaynak/olculen/rg-fihrist-20261218.htm`), günün PDF'i `YYYYMMDD.pdf` (`sira = 0`, `bicim = pdf`), mükerrer kalemler `M<n>`
//   taşır (`20230508M1…`). Site büyük `M` yazar (27 Aralık 2026, canlı); `M` harfi ve uzantı yine de harf boyu ayırmadan tanınır.
//
// Fihrist eşlemesi (Python modül notuyla aynı): `<a href>` değerleri fihrist adresine göre çözülür ve yalnız şunlar kalır: adres
// `www.resmigazete.gov.tr/eskiler/YYYY/AA/` altında (yüzde kodlamasız, kullanıcı bilgisiz; sorgu ve parça atılır; `www`suz konak, varsayılan port ve dizinin harf boyu aynı adres sayılır), son yol parçası
// TAM OLARAK `YYYYMMDD[M<n>][-<N>].(htm|pdf)` ve `YYYYMMDD` istenen gün. `-N` taşıyan HTM ya da PDF → `sira = N`; `-N` taşımayan PDF → `sira = 0`; ilgisiz bağlantı
// (gün fihristinin kendisi `YYYYMMDD.htm`, başka günler, ana sayfa, dış bağlantılar, `javascript:`) yok sayılır.
// Günün dizininde, adı `YYYYMMDD` ile başlayan ama bu biçime girmeyen bağlantı (`.html`, `.docx`, `-2-1.htm`, `M0`, `-0`) ilgisiz sayılmaz: listeye giremeyen bir kalem olabilir.
// Farklı dosya sayısı `okunamayan_satir`a, ilk beşinin adı `okunamayan_adlar`a, `ayristirma_kaymasi_olasi` uyarılara yazılır (`okunamayanDosya`). Sıra numarası listedeki bir kalemin olan dosya
// (`-1-1.pdf`, `-1.zip`) o kalemin ekidir, eksik sayılmaz (`eksikKalemAdlari`). Kural ek dosyalı gerçek bir günle ölçülmedi.
// (mukerrer, sira, bicim) tekilleştirilir (aynı sıranın hem HTM'i hem PDF'i varsa HTM kalır: kimlik ve `tr://` adresi biçim taşımaz) ve (mukerrer ya da 0, sira) ile sıralanır. `kimlik = rg:<YYYYMMDD>[M<n>]-<sira>`; `resmi_link` kalemin kendi
// adresidir. Başlık bağlantı metnidir (baştaki `––` çizgisi atılır, boşluklar teke, en çok 500 karakter); boşsa deterministik bir yer tutucu yazılır. Hiç kalem çıkmazsa (200 yanıtta)
// `ayristirma_kaymasi` (okunamayan bağlantıların adı ayrıntıda). `http_404` olduğu gibi geçer.
//
// Mükerrer sayılar: gün sayfasındaki `YYYYMMDDM<n>.htm` (`-N`'siz HTM) bağlantısı kalem değil, o sayının KENDİ fihrist sayfasıdır; sayfa İSTENMEZ, sonuca
// `mukerrer_sayi_var:<n>` uyarısı yazılır (her `n` için bir kez, artan sırada, en çok 20). Kalem yok ama mükerrer fihristi bağlantısı varsa
// `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>`; okunamayan bağlantı da varsa gün «yalnız mükerrer» denemez: kalemsiz sonuç, mükerrer uyarıları ve `okunamayan_satir` ile döner. `mukerrer=n` verilirse yalnız o sayının fihristi (`YYYYMMDDM<n>.htm`) istenir ve yalnız `n`
// numaralı bağlantılar kalır (uyarı yok).
//
// İş sınırları: bir sayfadan en çok `FIHRIST_BAGLANTI_TAVANI` = 2000 EŞLEŞEN bağlantı işlenir (yinelenenler dahil; ilgisizler sayılmaz). Çıkarım süzgeçli
// ve tavanlıdır (`htmlBaglantilariSinirliAyrintili`). Tavan aşılırsa `sonuc_tavani_kesildi`; 20'den çok farklı mükerrer fihristi varsa en küçük 20'si uyarı
// olur ve yine `sonuc_tavani_kesildi` yazılır.
//
// Python'dan sapmalar (gerekçeleriyle):
// - Adres çözme (`urljoin`/`urlsplit`): WHATWG `URL` Python'dan farklı davranır (ters bölü `\` → `/`, `%2e%2e` nokta parçası, `:443` varsayılan portun atılması).
//   Eşleme kuralı Python'un `urllib.parse` (3.12) davranışıyla belgelendiği için ilgili alt küme AYNEN taşınmıştır (`pyUrlBol`/`pyUrlEkle` aşağıda).
// - `date` → `YYYY-AA-GG` dizgesi (`ortak.ts` kuralı); `datetime`/sayı/liste gibi gövde tipleri JSON'da `tarihCoz` ile `gecersiz_tarih` olur.
// - `mukerrer=1.0`: JSON'da `1.0` ≡ `1` (Task 5 notu 3); Python `float`'u reddederdi, burada kabul edilir (şema `integer` ister, `1.5` yine reddedilir).
// - `AdaptorHatasi("pdf_donusturulemedi", ayrinti)`: bozuk PDF'te `ayrinti` Python'da istisna sınıf adıdır, burada sabit `bozuk` (`pdf.ts`; Task 3 kararı).
// - Metin boşluk denetimi (`metin.strip()`) `bosMu` ile yapılır (Python `isspace` kümesi).
// - `rgUri` Python'da `ValueError` fırlatırdı, burada `null` döner; bu adaptörde ulaşılamaz (tarih `tarihCoz` ile geçerli, `mukerrer` ≥ 1, `sira` ≥ 0 doğrulanmıştır).

import { GOVDE_RESIM_UYARISI } from "../../govde-resim";
import { AdaptorHatasi } from "../hata";
import { htmlBaglantilariSinirliAyrintili, htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { baytlariCoz } from "../kodlama";
import { AYRINTI_AZAMI_KARAKTER, AramaSonucu, RGKalemi, belgeKur, bosMu, ekle, tamSayiMi, tarihCoz, temizMetin } from "../ortak";
import { pdfMetne } from "../pdf";
import { bugun, gunGecerliMi, gunMetni } from "../saat-tr";
import { rgUri } from "../truri";

export const KAYNAK = "resmi_gazete";

export const HOST = "www.resmigazete.gov.tr";
export const TABAN_URL = `https://${HOST}`;
/** Bağlantıda aynı site sayılan konaklar (`siteMi`); kalem adresi hep `HOST` ile kurulur. */
const KONAKLAR: ReadonlySet<string> = new Set([HOST, "resmigazete.gov.tr"]);
export const ESKILER_YOLU = "/eskiler";
/** Resmî Gazete'nin ilk günü 1920'dir; bundan önceki günler kaynağa gitmeden `gecersiz_tarih` olur. */
export const ILK_GUN = "1920-01-01";
export const BASLIK_AZAMI_KARAKTER = 500;
/** Fihrist her kalemin önüne `––` koyar: başlığın parçası değildir (gece takibi adı Bedesten'deki adla karşılaştırır). */
const BASLIK_CIZGISI = /^[\s–—-]+/u;
/** `mukerrer` üst sınırı: `DOSYA_KALIBI` `M<n>` için en çok 6 hane kabul eder; daha büyük sayının bağlantıları hiçbir zaman eşleşmezdi. */
export const MUKERRER_EN_COK = 999_999;
/** `mukerrer_sayi_var:<n>` uyarısının öneki (`tipler.ts` `BILINEN_UYARI_ONEKLERI`, zarf şeması ve Python `zarf.py` ile üç tarafta kayıtlıdır). */
export const MUKERRER_UYARI_ONEKI = "mukerrer_sayi_var:";
/** Bir fihrist sayfasından işlenen en çok EŞLEŞEN bağlantı (kalem ya da mükerrer fihristi bağlantısı; yinelenenler dahil). */
export const FIHRIST_BAGLANTI_TAVANI = 2000;
/** Bir fihrist çağrısında yazılan en çok `mukerrer_sayi_var:<n>` uyarısı (en küçük 20 sayı); ya da `yalniz_mukerrer_fihristi:` hata ayrıntısındaki en çok sayı. */
export const MUKERRER_UYARI_TAVANI = 20;

/** Bir kalemin dosya adı: `YYYYMMDD[M<n>][-<N>].(htm|pdf)` (ASCII rakam; `M` ve uzantı harf boyu ayırmaz; tam eşleşme). Gruplar: gün, mükerrer, sıra, biçim. */
export const DOSYA_KALIBI_METNI = "([0-9]{8})(?:[Mm]([0-9]{1,6}))?(?:-([0-9]{1,6}))?\\.([Hh][Tt][Mm]|[Pp][Dd][Ff])";
/**
 * `kalem_getir` girdisi: tam eşleşme; sorgu, parça, kullanıcı bilgisi, bağlantı noktası, `..` ve yüzde kodlaması kalıba uymaz. Gruplar: yıl, ay, gün
 * (`YYYYMMDD`). `RegExp.source` `/` karakterlerini `\/` diye kaçırır; işçi şemasındaki `pattern` ile karşılaştırma için kalıbın düz metni de verilir.
 */
export const URL_KALIBI_METNI =
  "https://www\\.resmigazete\\.gov\\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])";

/** Bir kalemin sıra numarasıyla başlayan ad: `YYYYMMDD[M<n>]-<N>` ve ardından `-`, `_` ya da `.`. Gruplar: mükerrer, sıra. */
const EK_KALIBI = /^[0-9]{8}(?:[Mm]([0-9]{1,6}))?-([0-9]{1,6})[-_.]/;
/** Sayfanın kendi görsellerinin klasörü: kalem değildir. */
const GORSEL_KALIBI = /^[0-9]{8}(?:[Mm][0-9]{1,6})?_(?:dosyalar|files)\/[^/]+\.(?:jpe?g|png|gif|bmp)$/i;
/** `okunamayan_adlar`: en çok bu kadar ad, her biri en çok bu kadar karakter. */
const OKUNAMAYAN_AD_AZAMI = 5;
const OKUNAMAYAN_AD_KARAKTER = 80;

/** Kalemin eki: `YYYYMMDD[M<n>]-<sıra>-<ek>`. */
const EK_DOSYASI = /-[0-9]+-[0-9]+\.(?:htm|pdf)$/i;
/** Tümüyle taranmış kalemin ya da ekin metni: hata verilseydi sayfa resimlerine ulaşılamazdı. */
export const METINSIZ_PDF_METNI = "[Metin katmanı yok: sayfalar resimdir]";

const DOSYA_TAM = new RegExp(`^(?:${DOSYA_KALIBI_METNI})$`);
export const URL_KALIBI = new RegExp(URL_KALIBI_METNI);
const URL_TAM = new RegExp(`^(?:${URL_KALIBI_METNI})$`);
const KONTROL_KARAKTERI = /[\x00-\x20\x7f]/;
const KONTROL_KARAKTERLERI = /[\x00-\x20\x7f]+/g;

// --- Python `urllib.parse` alt kümesi (3.12) ----------------------------------------------------------------------------------------------------------

/** Python `ValueError` (bozuk adres): bağlantı yok sayılır. */
class AdresHatasi extends Error {}

type UrlParcasi = { scheme: string; netloc: string; path: string; query: string; fragment: string };
type UrlAyrintisi = UrlParcasi & { params: string };

const SCHEME_KARAKTERLERI = /^[A-Za-z0-9+.-]*$/;
const ILK_HARF = /^[A-Za-z]/;
/** `urllib.parse.uses_relative` / `uses_netloc` / `uses_params` (Python 3.12 listelerinin tamamı). */
const GORELI_SEMALAR: ReadonlySet<string> = new Set([
  "", "ftp", "http", "gopher", "nntp", "imap", "wais", "file", "https", "shttp", "mms", "prospero", "rtsp", "rtsps", "rtspu", "sftp", "svn", "svn+ssh", "ws", "wss",
]);
const NETLOC_SEMALARI: ReadonlySet<string> = new Set([
  "", "ftp", "http", "gopher", "nntp", "telnet", "imap", "wais", "file", "mms", "https", "shttp", "snews", "prospero", "rtsp", "rtsps", "rtspu", "rsync", "svn",
  "svn+ssh", "sftp", "nfs", "git", "git+ssh", "ws", "wss", "itms-services",
]);
const PARAMS_SEMALARI: ReadonlySet<string> = new Set([
  "", "ftp", "hdl", "prospero", "http", "imap", "https", "shttp", "rtsp", "rtsps", "rtspu", "sip", "sips", "mms", "sftp", "tel",
]);

/**
 * Python `urlsplit(url, scheme)`. Çağıran `href`'te denetim karakteri ve boşluk olmadığını (`KONTROL_KARAKTERI`) güvence eder: Python'un baştaki
 * C0/boşluk kırpması ve `\t\r\n` silmesi bu girdide etkisizdir. `_checknetloc` (ASCII dışı netloc NFKC denetimi) ve köşeli parantezli konak denetimi
 * taşınmadı: parantezli ya da ASCII dışı bir netloc `HOST`'a eşit olamaz, bu yüzden hata da hatasız sonuç da bağlantıyı eler (sonuç aynıdır).
 */
function pyUrlBol(url: string, varsayilanSema: string): UrlParcasi {
  let sema = varsayilanSema;
  let kalan = url;
  const i = kalan.indexOf(":");
  if (i > 0 && ILK_HARF.test(kalan[0]) && SCHEME_KARAKTERLERI.test(kalan.slice(0, i))) {
    sema = kalan.slice(0, i).toLowerCase();
    kalan = kalan.slice(i + 1);
  }
  let netloc = "";
  if (kalan.startsWith("//")) {
    let son = kalan.length; // `_splitnetloc`: `/`, `?`, `#` içinden en erken ayırıcı
    for (const ayirici of ["/", "?", "#"]) {
      const k = kalan.indexOf(ayirici, 2);
      if (k >= 0) son = Math.min(son, k);
    }
    netloc = kalan.slice(2, son);
    kalan = kalan.slice(son);
    if ((netloc.includes("[") && !netloc.includes("]")) || (netloc.includes("]") && !netloc.includes("["))) throw new AdresHatasi("Invalid IPv6 URL");
  }
  let fragment = "";
  const kare = kalan.indexOf("#");
  if (kare >= 0) {
    fragment = kalan.slice(kare + 1);
    kalan = kalan.slice(0, kare);
  }
  let query = "";
  const soru = kalan.indexOf("?");
  if (soru >= 0) {
    query = kalan.slice(soru + 1);
    kalan = kalan.slice(0, soru);
  }
  return { scheme: sema, netloc, path: kalan, query, fragment };
}

/** Python `urlparse`: `urlsplit` + son yol parçasındaki `;params` ayrımı. */
function pyUrlAyristir(url: string, varsayilanSema: string): UrlAyrintisi {
  const p = pyUrlBol(url, varsayilanSema);
  if (!PARAMS_SEMALARI.has(p.scheme) || !p.path.includes(";")) return { ...p, params: "" };
  let i: number; // `_splitparams`
  if (p.path.includes("/")) {
    i = p.path.indexOf(";", p.path.lastIndexOf("/"));
    if (i < 0) return { ...p, params: "" };
  } else {
    i = p.path.indexOf(";");
  }
  return { ...p, path: p.path.slice(0, i), params: p.path.slice(i + 1) };
}

/** Python `urlunparse` (`urlunsplit` dahil). */
function pyUrlBirlestir(a: UrlAyrintisi): string {
  let yol = a.params !== "" ? `${a.path};${a.params}` : a.path;
  if (a.netloc !== "") {
    if (yol !== "" && !yol.startsWith("/")) yol = `/${yol}`;
    yol = `//${a.netloc}${yol}`;
  } else if (yol.startsWith("//")) {
    yol = `//${yol}`;
  } else if (a.scheme !== "" && NETLOC_SEMALARI.has(a.scheme) && (yol === "" || yol.startsWith("/"))) {
    yol = `//${yol}`;
  }
  if (a.scheme !== "") yol = `${a.scheme}:${yol}`;
  if (a.query !== "") yol = `${yol}?${a.query}`;
  if (a.fragment !== "") yol = `${yol}#${a.fragment}`;
  return yol;
}

/** Python `urljoin(base, url)` (RFC 3986 çözümü; Python'un kendi sapmalarıyla). `base` boş değildir; `url` boşsa `base` döner. */
function pyUrlEkle(base: string, url: string): string {
  if (base === "") return url;
  if (url === "") return base;
  const b = pyUrlAyristir(base, "");
  const u = pyUrlAyristir(url, b.scheme);
  if (u.scheme !== b.scheme || !GORELI_SEMALAR.has(u.scheme)) return url;
  let netloc = u.netloc;
  if (NETLOC_SEMALARI.has(u.scheme)) {
    if (netloc !== "") return pyUrlBirlestir(u);
    netloc = b.netloc;
  }
  if (u.path === "" && u.params === "") {
    return pyUrlBirlestir({ scheme: u.scheme, netloc, path: b.path, params: b.params, query: u.query !== "" ? u.query : b.query, fragment: u.fragment });
  }
  const tabanParcalari = b.path.split("/");
  if (tabanParcalari[tabanParcalari.length - 1] !== "") tabanParcalari.pop(); // son öğe dizin değil: çözümde sayılmaz
  let parcalar: string[];
  if (u.path.startsWith("/")) {
    parcalar = u.path.split("/");
  } else {
    parcalar = [...tabanParcalari, ...u.path.split("/")];
    // art arda eğik çizgi oluşturacak boş ara parçalar atılır (`segments[1:-1] = filter(None, segments[1:-1])`); en az iki parça vardır
    parcalar = [parcalar[0], ...parcalar.slice(1, -1).filter((s) => s !== ""), parcalar[parcalar.length - 1]];
  }
  const cozulen: string[] = [];
  for (const parca of parcalar) {
    if (parca === "..") cozulen.pop();
    else if (parca !== ".") cozulen.push(parca);
  }
  const son = parcalar[parcalar.length - 1];
  if (son === "." || son === "..") cozulen.push("");
  return pyUrlBirlestir({ scheme: u.scheme, netloc, path: cozulen.join("/") || "/", params: u.params, query: u.query, fragment: u.fragment });
}

// --- adresler -----------------------------------------------------------------------------------------------------------------------------------------

/** Bir günün fihrist sayfası: `https://www.resmigazete.gov.tr/eskiler/YYYY/AA/YYYYAAGG.htm`; `mukerrer=n` ise o mükerrer sayının fihrist sayfası `…/YYYYAAGGM<n>.htm`. */
export function fihristUrl(gun: string, mukerrer: number | null = null): string {
  const ek = mukerrer !== null ? `M${mukerrer}` : "";
  return `${TABAN_URL}${ESKILER_YOLU}/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${gun.replaceAll("-", "")}${ek}.htm`;
}

/** `ILK_GUN` ≤ gün ≤ bugün (İstanbul). Kaynakta olmayan günler için istek atılmaz (WAF'a gereksiz yük). `gun` geçerli bir `YYYY-AA-GG`dir (4 haneli yıl: sözlüksel karşılaştırma). */
function gunAralikta(gun: string): boolean {
  return ILK_GUN <= gun && gun <= bugun();
}

// --- fihrist ------------------------------------------------------------------------------------------------------------------------------------------

/** Bağlantı metni boşken yazılan deterministik başlık (kaynaktan gelen bir başlık değildir). */
function yerTutucuBaslik(tarih: string, mukerrer: number | null, sira: number): string {
  const mukerrerMetni = mukerrer !== null ? ` mükerrer ${mukerrer}` : "";
  const ek = sira === 0 ? " PDF" : ` sayfa ${sira}`;
  return `Resmî Gazete ${tarih}${mukerrerMetni}${ek}`;
}

/** Adres Resmî Gazete sitesinde mi: `www`lu ya da `www`suz konak, istenirse şemanın varsayılan portuyla. Başka port ve kullanıcı bilgisi elenir. */
function siteMi({ scheme, netloc }: UrlParcasi): boolean {
  const port = scheme === "https" ? ":443" : scheme === "http" ? ":80" : null;
  if (port === null) return false;
  const konak = netloc.toLowerCase();
  return KONAKLAR.has(konak.endsWith(port) ? konak.slice(0, -port.length) : konak);
}

/**
 * `href`'i fihrist adresine göre çözer; adres Resmî Gazete sitesinde (`siteMi`) ve istenen günün `/eskiler/YYYY/AA/` dizininde (harf boyu ayırmadan) ise yolun dizin sonrası kalanı
 * (dosya adı adayı), değilse `null` (bağlantı yok sayılır). Sorgu (`?...`) ve parça (`#...`) atılır: kalem adresi her zaman bunlardan arınmış kurulur
 * (`kalem_getir` sorgulu adres kabul etmez).
 *
 * Dışa aktarım yalnız testler içindir (Python testlerinin `_dosya_adi`/`_url_denetle` özel işlevlerine eriştiği gibi): `altin/rg-url.json` Python çıktılarıyla karşılaştırır.
 */
export function dosyaAdi(href: string, fihristAdresi: string, gun: string): string | null {
  if (KONTROL_KARAKTERI.test(href)) return null;
  let parca: UrlParcasi;
  try {
    parca = pyUrlBol(pyUrlEkle(fihristAdresi, href), "");
  } catch (hata) {
    if (!(hata instanceof AdresHatasi)) throw hata;
    return null; // bozuk adres (ör. kapanmayan IPv6 köşeli parantezi)
  }
  const dizin = `${ESKILER_YOLU}/${gun.slice(0, 4)}/${gun.slice(5, 7)}/`;
  if (!siteMi(parca) || parca.path.slice(0, dizin.length).toLowerCase() !== dizin) return null;
  return parca.path.slice(dizin.length); // yüzde kodlaması ve `/` içeren artık `DOSYA_KALIBI`'na uymaz
}

/** Fihristteki eşleşen bir bağlantı: `fihristMi` ise `YYYYMMDDM<n>.htm` (mükerrer sayının fihristi, kalem değil). */
type Baglanti = { fihristMi: boolean; dosya: string; mukerrer: number | null; sira: number; bicim: "htm" | "pdf" };

/**
 * Bir `href`'i sınıflar; ilgisizse `null`. `hedefMukerrer` verilmişse (mükerrer sayının fihristi) yalnız o sayının kalemleri eşleşir (mükerrer fihristi
 * bağlantıları, başka sayılar ve normal gün kalemleri ilgisizdir); verilmemişse bütün kalemler ve aynı günün mükerrer fihristi bağlantıları eşleşir.
 */
function baglantiCoz(href: string, fihristAdresi: string, gun: string, hedefMukerrer: number | null): Baglanti | null {
  const dosya = dosyaAdi(href, fihristAdresi, gun);
  const eslesme = dosya !== null ? DOSYA_TAM.exec(dosya) : null;
  if (dosya === null || eslesme === null || eslesme[1] !== gun.replaceAll("-", "")) return null;
  const [, , mukerrerMetni, siraMetni, bicimMetni] = eslesme;
  const bicim = bicimMetni!.toLowerCase() as "htm" | "pdf";
  const mukerrer = mukerrerMetni !== undefined ? Number(mukerrerMetni) : null;
  if (mukerrer === 0) return null;
  if (bicim === "htm" && siraMetni === undefined && mukerrer !== null) {
    // `YYYYMMDDM<n>.htm`: kalem değil, mükerrer fihristi
    return hedefMukerrer === null ? { fihristMi: true, dosya, mukerrer, sira: 0, bicim } : null;
  }
  if (hedefMukerrer !== null && mukerrer !== hedefMukerrer) return null;
  const sira = siraMetni !== undefined ? Number(siraMetni) : 0;
  if (sira < 1 && (bicim === "htm" || siraMetni !== undefined)) return null; // `-N` yok (gün fihristinin kendisi) ya da `-0` (`sira = 0` günün PDF'inindir): kalem değil
  return { fihristMi: false, dosya, mukerrer, sira, bicim };
}

/**
 * `baglantiCoz`un almadığı bir `href` günün dizininde, adı istenen günün sekiz hanesiyle başlayan ama tanınmayan bir dosyayı gösteriyorsa o dosya, değilse `null`. Günün ve mükerrer
 * sayıların fihristi, başka sayının kalemi ve sayfanın görselleri tanınır. Adresin içindeki boşluk ve satır sonu atılıp bakılır (tarayıcı satır sonunu atar): o bağlantı da listeye
 * girmemiştir; `ad` onları `%20` gibi gösterir.
 */
function okunamayanDosya(href: string, fihristAdresi: string, gun: string): { ad: string; dosya: string } | null {
  const gunMetni8 = gun.replaceAll("-", "");
  const temiz = href.replace(KONTROL_KARAKTERLERI, "");
  if (!temiz.includes(gunMetni8)) return null; // ucuz eleme: ilgisiz bağlantının adresi çözülmez
  const dosya = dosyaAdi(temiz, fihristAdresi, gun);
  if (dosya === null || !dosya.startsWith(gunMetni8) || GORSEL_KALIBI.test(dosya)) return null;
  if (temiz !== href) {
    const kodlu = href.replace(/[\x00-\x20\x7f]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
    return { ad: dosyaAdi(kodlu, fihristAdresi, gun) ?? dosya, dosya };
  }
  const eslesme = DOSYA_TAM.exec(dosya);
  return eslesme !== null && Number(eslesme[2] ?? 1) > 0 && Number(eslesme[3] ?? 1) > 0 ? null : { ad: dosya, dosya };
}

/** Sayfanın yazdığı ad, ajanın okuduğu nota girer: yalnız dosya adı karakterleri kalır; `//` ve `www.` da bozulur ki ad bağlantıya dönüşmesin. */
const notaGirenAd = (ad: string): string =>
  ad.replace(/[^A-Za-z0-9._%/-]/gu, "_").replace(/\/{2,}/g, "_").replace(/www\./gi, (www) => `${www.slice(0, 3)}_`).slice(0, OKUNAMAYAN_AD_KARAKTER);

/**
 * Okunamayan bağlantılardan (`ad` → dosya) listede eksik bir kalem olabileceklerin adı, sayfadaki sırayla. Sıra numarası listedeki bir kalemin olan dosya o kalemin ekidir (`-1-1.pdf`), mükerrer
 * fihristinde başka sayının dosyası da ilgisizdir: ikisi de eksik değildir. Üst kalemi listede olmayan ek sayılır (`-2.htm` yerine `-2-1.htm` yazılmış olabilir).
 */
function eksikKalemAdlari(okunamayan: ReadonlyMap<string, string>, kalemler: readonly RGKalemi[], hedefMukerrer: number | null): string[] {
  const listede = new Set(kalemler.filter((k) => k.sira > 0).map((k) => `${k.mukerrer ?? ""}|${k.sira}`));
  const eksikMi = (dosya: string): boolean => {
    const ust = EK_KALIBI.exec(dosya);
    if (ust === null) return true;
    const mukerrer = ust[1] === undefined ? null : Number(ust[1]);
    return (hedefMukerrer === null || mukerrer === hedefMukerrer) && !listede.has(`${mukerrer ?? ""}|${Number(ust[2])}`);
  };
  return [...okunamayan].filter(([, dosya]) => eksikMi(dosya)).map(([ad]) => notaGirenAd(ad));
}

/**
 * `[kalemler, mükerrerFihristleri]`. `hedefMukerrer` verilmişse (mükerrer sayının fihristi) yalnız o sayıya ait bağlantılar kalır; verilmemişse (normal gün
 * fihristi) bütün kalemler kalır ve gün sayfasının işaret ettiği mükerrer fihrist sayfalarının (`YYYYMMDDM<n>.htm`) sayıları artan sırada ve tekil döner
 * (sayfalar istenmez; uyarı/hata kararı çağıranındır, tavan dahil).
 */
function kalemleriAyikla(baglantilar: Array<[string, string]>, gun: string, hedefMukerrer: number | null): [RGKalemi[], number[]] {
  const fihristAdresi = fihristUrl(gun, hedefMukerrer);
  const gunMetni8 = gun.replaceAll("-", "");
  const mukerrerFihristleri = new Set<number>();
  // (mükerrer, sıra, biçim) → (dosya, başlık); Map ekleme sırasını korur (Python `dict`)
  const secilen = new Map<string, { mukerrer: number | null; sira: number; bicim: "htm" | "pdf"; dosya: string; baslik: string }>();
  for (const [href, metin] of baglantilar) {
    const baglanti = baglantiCoz(href, fihristAdresi, gun, hedefMukerrer);
    if (baglanti === null) continue;
    if (baglanti.fihristMi) {
      if (baglanti.mukerrer !== null) mukerrerFihristleri.add(baglanti.mukerrer);
      continue;
    }
    const anahtar = `${baglanti.mukerrer ?? ""}|${baglanti.sira}|${baglanti.bicim}`;
    const baslik = temizMetin(metin.replace(BASLIK_CIZGISI, ""), BASLIK_AZAMI_KARAKTER);
    const onceki = secilen.get(anahtar);
    // tekrar eden bağlantı: ilki kalır, boş başlık sonrakiyle dolar
    if (onceki === undefined || (onceki.baslik === "" && baslik !== "")) {
      secilen.set(anahtar, { mukerrer: baglanti.mukerrer, sira: baglanti.sira, bicim: baglanti.bicim, dosya: baglanti.dosya, baslik });
    }
  }

  const htmVar = (k: { mukerrer: number | null; sira: number }): boolean => secilen.has(`${k.mukerrer ?? ""}|${k.sira}|htm`);
  const sirali = [...secilen.values()].filter((k) => k.bicim === "htm" || !htmVar(k)).sort(
    (x, y) => (x.mukerrer ?? 0) - (y.mukerrer ?? 0) || x.sira - y.sira || (x.bicim < y.bicim ? -1 : x.bicim > y.bicim ? 1 : 0),
  );
  const kalemler = sirali.map(({ mukerrer, sira, bicim, dosya, baslik }) => {
    const url = `${TABAN_URL}${ESKILER_YOLU}/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${dosya}`;
    return RGKalemi.parse({
      tip: "rg",
      kaynak: KAYNAK,
      kimlik: `rg:${gunMetni8}${mukerrer !== null ? `M${mukerrer}` : ""}-${sira}`,
      tarih: gun,
      mukerrer,
      sira,
      baslik: baslik !== "" ? baslik : yerTutucuBaslik(gun, mukerrer, sira),
      url,
      bicim,
      resmi_link: url,
      tr_uri: rgUri(gun, mukerrer, sira),
    });
  });
  return [kalemler, [...mukerrerFihristleri].sort((x, y) => x - y)];
}

/** `null` ya da 1–`MUKERRER_EN_COK` tamsayı (bool, metin değil); aksi halde `ayristirma`/`gecersiz_mukerrer`. */
function mukerrerDenetle(mukerrer: unknown): number | null {
  if (mukerrer === null || mukerrer === undefined) return null;
  if (!(tamSayiMi(mukerrer) && mukerrer >= 1 && mukerrer <= MUKERRER_EN_COK)) throw new AdaptorHatasi("ayristirma", "gecersiz_mukerrer");
  return mukerrer;
}

/**
 * Bir günün Resmî Gazete kalemlerini listeler. Çağrı başına tam olarak BİR istek atılır.
 *
 * `mukerrer` verilmezse günün normal fihristi (`/eskiler/YYYY/AA/YYYYAAGG.htm`) istenir. Sayfa aynı güne ait `YYYYAAGGM<n>.htm` (mükerrer sayının kendi
 * fihrist sayfası) bağlantıları taşıyorsa o sayfalar İSTENMEZ; sonucun `uyarilar` listesine her `n` için bir kez `mukerrer_sayi_var:<n>` yazılır (`n` artan
 * sırayla, en çok `MUKERRER_UYARI_TAVANI` = 20; fazlası için `sonuc_tavani_kesildi`): çağıran gerekirse `fihrist({gun, mukerrer: n})` ile ayrıca sorar. Sayfada
 * kalem yoksa ama mükerrer fihristi bağlantısı varsa boş sonuç döndürülmez: `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>` hatası verilir. Tek ayrık: okunamayan bağlantı da varsa kalemsiz
 * sonuç döner (mükerrer uyarıları, `okunamayan_satir`): çağıran onu «kalem yok» saymaz.
 *
 * `mukerrer=n` (≥ 1 tamsayı; ≤ 999 999) verilirse `/eskiler/YYYY/AA/YYYYAAGGM<n>.htm` istenir ve yalnız mükerrer numarası `n` olan kalemler döner; bu çağrı mükerrer uyarısı üretmez.
 *
 * `gun` `YYYY-AA-GG` metnidir. İstanbul'da bugünden sonraki ve 1920-01-01'den önceki günler kaynağa gidilmeden reddedilir. Fihrist baytlardan çözülür (windows-1254).
 * Sonuç (mukerrer ya da 0, sira) ile sıralıdır; `toplam` döndürülen kalem sayısıdır (sayfalama yoktur). Bir sayfadan en çok `FIHRIST_BAGLANTI_TAVANI` = 2000 eşleşen
 * bağlantı işlenir; aşılırsa ilk 2000'i işlenir ve `sonuc_tavani_kesildi` yazılır. Günün dizininde okunamayan bağlantı varsa `okunamayan_satir`, `okunamayan_adlar` ve `ayristirma_kaymasi_olasi`:
 * listede bulunmayan kalem «yok» sayılmaz.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_tarih` (boş, biçimi bozuk, gelecekte ya da 1920 öncesi gün) ve `ayristirma`/`gecersiz_mukerrer` (0, negatif, bool, metin,
 *   kesirli, çok büyük sayı): ikisinde de istek atılmaz; `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>`; `ayristirma_kaymasi`/`fihrist_kalemi_yok` (200 yanıt, kalem de
 *   mükerrer fihristi bağlantısı da yok; ya da `mukerrer=n` çağrısında o sayıya ait kalem yok; okunamayan bağlantı varsa ardından `:<ad>,<ad>…`); `ayristirma`/`html_cok_buyuk`; `http_404` ve öteki `KaynakIstemcisi` hataları olduğu gibi geçer.
 */
export async function fihrist(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const tarih = tarihCoz(govde.gun);
  if (tarih === null || !gunAralikta(tarih)) throw new AdaptorHatasi("ayristirma", "gecersiz_tarih");
  const mukerrer = mukerrerDenetle(govde.mukerrer);
  const fihristAdresi = fihristUrl(tarih, mukerrer);
  const yanit = await istemci.istek("GET", fihristAdresi, { beklenen: "html", islem: "fihrist", yonlendirmeAzami: 0 });

  // Çıkarım süzgeçli ve tavanlıdır: ilgisiz bağlantıların metni çıkarılmaz, tavan aşılınca döngü biter (bütün bağlantı listesi kurulmaz).
  const okunamayan = new Map<string, string>();
  const { baglantilar, kesildi } = htmlBaglantilariSinirliAyrintili(
    yanit.metin,
    (href) => {
      if (baglantiCoz(href, fihristAdresi, tarih, mukerrer) !== null) return true;
      const dosya = okunamayanDosya(href, fihristAdresi, tarih);
      if (dosya !== null && okunamayan.size < FIHRIST_BAGLANTI_TAVANI) okunamayan.set(dosya.ad, dosya.dosya);
      return false;
    },
    FIHRIST_BAGLANTI_TAVANI,
  );
  const [kalemler, mukerrerFihristleri] = kalemleriAyikla(baglantilar, tarih, mukerrer);
  const sayilar = mukerrerFihristleri.slice(0, MUKERRER_UYARI_TAVANI); // en küçük `MUKERRER_UYARI_TAVANI` sayı, artan sırada
  const eksikler = eksikKalemAdlari(okunamayan, kalemler, mukerrer);
  const adlar = eksikler.slice(0, OKUNAMAYAN_AD_AZAMI);
  if (kalemler.length === 0) {
    if (sayilar.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", ["fihrist_kalemi_yok", ...(adlar.length === 0 ? [] : [adlar.join(",")])].join(":").slice(0, AYRINTI_AZAMI_KARAKTER));
    // gün sayfası yalnız mükerrer sayıların fihristlerine bağlanıyor: biçim kayması değil, kalemler başka sayfalarda
    if (adlar.length === 0) throw new AdaptorHatasi("ayristirma", `yalniz_mukerrer_fihristi:${sayilar.join(",")}`);
  }
  const uyarilar = sayilar.map((n) => `${MUKERRER_UYARI_ONEKI}${n}`);
  // bağlantı tavanı aşıldı ya da bazı mükerrer sayıları uyarıya sığmadı
  if (kesildi || mukerrerFihristleri.length > sayilar.length) ekle(uyarilar, "sonuc_tavani_kesildi");
  if (eksikler.length > 0) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  return AramaSonucu.parse({ ogeler: kalemler, toplam: kalemler.length, uyarilar, ...(eksikler.length === 0 ? {} : { okunamayan_satir: eksikler.length, okunamayan_adlar: adlar }) });
}

// --- kalem metni --------------------------------------------------------------------------------------------------------------------------------------

/**
 * `kalem_getir` adresini kaynağa gitmeden denetler; biçimi (`htm`/`pdf`) döner.
 *
 * Adres `URL_KALIBI`'na tam uymalı, dizin yılı/ayı dosya gününün yılı/ayı olmalı, gün takvimde var olmalı ve `ILK_GUN` ≤ gün ≤ bugün (İstanbul) olmalıdır.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_url`.
 */
export function urlDenetle(url: string): "htm" | "pdf" {
  const eslesme = URL_TAM.exec(url);
  if (eslesme === null) throw new AdaptorHatasi("ayristirma", "gecersiz_url");
  const [, yil, ay, gunMetni8] = eslesme;
  const gunNo = Number(gunMetni8.slice(6));
  if (!gunGecerliMi(Number(yil), Number(ay), gunNo)) throw new AdaptorHatasi("ayristirma", "gecersiz_url");
  if (gunMetni8.slice(0, 6) !== yil + ay || !gunAralikta(gunMetni(Number(yil), Number(ay), gunNo))) throw new AdaptorHatasi("ayristirma", "gecersiz_url");
  return url.toLowerCase().endsWith(".pdf") ? "pdf" : "htm";
}

/**
 * Ham kalem baytlarından metin: PDF ise `pdfMetne`, HTM ise baytlar `baytlariCoz` ile çözülüp (istemcinin yaptığı gibi, beyansız) `htmlMetne`'den geçer. `kalemGetir` ile aynı çıkarımdır; arşiv
 * kuyruğu tüketicisi (`arsiv/ham-metin.ts`) R2'deki ham baytlardan metni bununla yeniden üretir (parite testi: `test/arsiv/ham-metin-parite.*`). Boş metin denetimi (`bosMu`) `kalemGetir`dedir.
 * @param mime `kalemGetir`in yazdığı içerik türü: `application/pdf` ya da `text/html`.
 * @param uyarilar gövdesi resim olan PDF'in uyarısı buraya eklenir (`pdfMetne`).
 * @throws {AdaptorHatasi} `ayristirma`/`desteklenmeyen_mime`, `kodlama`, `html_cok_buyuk`; `pdf_donusturulemedi`.
 */
export async function kalemHamdanMetin(bayt: Uint8Array, mime: string, uyarilar: string[]): Promise<string> {
  if (mime === "application/pdf") return pdfMetne(bayt, uyarilar);
  if (mime === "text/html") return htmlMetne(baytlariCoz(bayt, null)[0]);
  throw new AdaptorHatasi("ayristirma", "desteklenmeyen_mime");
}

/**
 * Kalem sayfasının başında «Resmî Gazete» satırı vardır (23 Aralık 2026 gerçek yanıtı). Eski sayılarda bu satırın olup olmadığı ölçülmedi: yokluğu yalnız kısa metinde ret sebebidir
 * (200 kodlu engel ya da hata sayfası; arşive kalem diye yazılmasın).
 */
const GAZETE_SATIRI = /resm[iîİÎ]\s+gazete/iu;
const KISA_KALEM_KARAKTER = 1000;

/**
 * Bir kalemin metnini getirir. `url` bir `fihrist` sonucundaki `RGKalemi.url`'dir; yalnız `https://www.resmigazete.gov.tr/eskiler/YYYY/AA/…` altındaki adresler
 * kabul edilir (`URL_KALIBI`).
 *
 * HTM: baytlardan çözülen metne `htmlMetne` uygulanır (`mime = "text/html"`). PDF: ham bayt istenir ve `pdfMetne` uygulanır (`mime = "application/pdf"`); metin çıkmazsa
 * (taranmış/bozuk/şifreli PDF) `pdf_donusturulemedi`; metin katmanında yalnız üst bilgi ve imza varsa (24 Aralık 2026'nın üç kalemi) okunan satırlar `govde_resim_olabilir` uyarısıyla döner. `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` yanıtın ÖZGÜN baytlarındandır. `Belge.kunye` null'dır (künyeyi kapı doldurur).
 * Yanıt gövdesi 20 MiB'yi (`GOVDE_AZAMI_BAYT`) aşarsa (günün tam PDF'i ~30 MB'tır) `ayristirma`/`govde_cok_buyuk` olur (Python ile aynı).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_url` (istek atılmaz); `pdf_donusturulemedi`; `ayristirma`/`bos_metin` (HTM'den metin çıkmadı), `html_cok_buyuk`; `ayristirma_kaymasi`/`kalem_degil`;
 *   `KaynakIstemcisi` hataları (`http_404`, `govde_cok_buyuk` dahil).
 */
export async function kalemGetir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<unknown> {
  const url = typeof govde.url === "string" ? govde.url : ""; // metin değilse boş adres: kalıba uymaz → `gecersiz_url`
  const bicim = urlDenetle(url);
  if (bicim === "pdf") {
    const yanit = await istemci.istek("GET", url, { beklenen: "bayt", islem: "kalem_getir", yonlendirmeAzami: 0 });
    const uyarilar: string[] = [];
    const metin = await pdfMetne(yanit.bayt, uyarilar).catch((hata: unknown) => {
      if (uyarilar.includes(GOVDE_RESIM_UYARISI) && (hata as AdaptorHatasi).ayrinti === "metin_katmani_yok") return METINSIZ_PDF_METNI;
      throw hata;
    });
    if (bosMu(metin)) throw new AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok");
    return { ...(await belgeKur(yanit.bayt, "application/pdf", metin)), uyarilar };
  }
  const yanit = await istemci.istek("GET", url, { beklenen: "html", islem: "kalem_getir", yonlendirmeAzami: 0 });
  const metin = htmlMetne(yanit.metin);
  if (bosMu(metin)) throw new AdaptorHatasi("ayristirma", "bos_metin");
  // Ek sayfasında gazete satırı olmayabilir (cetvel, form).
  if (!EK_DOSYASI.test(url) && metin.length < KISA_KALEM_KARAKTER && !GAZETE_SATIRI.test(metin)) throw new AdaptorHatasi("ayristirma_kaymasi", "kalem_degil");
  return belgeKur(yanit.bayt, "text/html", metin);
}

/** Kapı `kaynak = "resmi_gazete"` çağrılarını buraya yönlendirir (kaydı `adaptorler/index.ts` yapar). `kanarya` ayrı işlev değildir: manifest gövdesiyle `fihrist` çağrılır. */
/**
 * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi): fihristteki her kalemin tarihi, başlığı, bağlantısı ve adresi. `mukerrer` (yalnız
 * mükerrer sayılarda) ve `sira` (günün PDF'inde 0) koşulludur. Küme 23 Aralık 2026'da kaydedilmiş gerçek fihristle doğrulandı (`gercek-yanit.test.ts`).
 */
export function kanaryaAlanlari(_govde: Readonly<Record<string, unknown>>): readonly string[] {
  return ["tarih", "baslik", "url", "tr_uri"];
}

export const resmiGazeteAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: { fihrist, kalem_getir: kalemGetir },
  tarihAlanlari: { fihrist: ["gun"] },
  kanaryaAlanlari,
};
