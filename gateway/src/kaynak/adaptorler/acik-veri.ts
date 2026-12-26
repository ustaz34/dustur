// Belediyelerin CKAN açık veri portalları (Tur 18), `resmi_veri` aracının kaynağı: kümenin künyesi, açıklaması ve dosyalarının bağlantısı. Dosyaların içeriği indirilmez.
// Portalın farkı manifesttedir (ana makine, kimlik kalıbı, atıf); yeni portal bir manifest ve bu dosyanın sonunda bir satırdır.
//
// YOL. robots.txt `/api/` yolunu yasaklar: liste `/sitemap.xml`den, küme `/dataset/<kısa ad>` sayfasından okunur. Yönlendirme izlenmez: başka yola istek gidemez.
//
// - `ara({metin?, sayfa?})` → `AramaSonucu`. Haritada kümenin yalnız ASCII kısa adı (`izban-elektrik-tuketimi`) ve kaydının son değiştiği gün yazar: `baslik` kısa addır, `tarih` o gündür. Sorgunun ayırt edici
//   sözlerinden en az biri geçen kümeler 20'şer verilir, en uygunu önde; hiçbiri bütün sözleri tutmuyorsa `eslesme_belirsiz`. Portalın kendi adındaki söz («İzmir», «belediyesi», «açık veri») süzmez: kümelerin çoğunun adında yazmaz.
//   Boş arama «yok» değildir (`indeks_yok`): başlık, açıklama ve etiket haritada yazmaz. ÖLÇÜLDÜ (25 Aralık 2026, gerçek harita): bütün sözler istenince «hava kirliliği», «su tarifesi» ve «metro istasyonları» boş dönüyordu, kümeleri vardı.
// - `getir({kimlik})` → `Belge`; künyesi başlığı, birimi, lisansı, etiketleri ve günleri taşır.
//
// SAYFA. Öğe yapısı 25 Aralık 2026'da kaydedilen İzmir sayfasındandır; CKAN'ın kendi şablonuyla aynı sınıfları taşır. Başlığı ya da dosya bölümü okunamayan sayfa hatadır, eksik künye verilmez.
//
// KİŞİ. Sayfadan yalnız aşağıda adı geçen alanlar okunur; yazar, sorumlu ve e-posta satırlarına bakılmaz. Açıklamanın kişi cümleleri ve e-posta bağlantıları atılır, atıldığı yazılır; kalanında e-posta ve telefon maskelenir (`resmi-veri/aciklama-kisileri.ts`). Kişi listesi olan küme verilmez.

import { durakMi, sozcukTerimleri } from "../../araclar/konu-terimleri";
import { maskeleCanli, normalMetin } from "../../arsiv/normal";
import { manifestler as paketliManifestler } from "../../manifestler";
import { kirp, tekSatir } from "../../metin-kesimi";
import { aciklamaOku } from "../../resmi-veri/aciklama-kisileri";
import { veriAyari, veriKimligiMi, type VeriAyari } from "../../resmi-veri/kaynaklar";
import { ResmiVeri } from "../../tipler";
import { trKucuk } from "../../turkce";
import { AdaptorHatasi } from "../hata";
import { htmlBaglantilari, htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur, type Belge } from "../ortak";
import { haritaOku } from "../site-haritasi";

type Portal = { kaynak: string; kurum: string; kok: string; veri: VeriAyari };

const SAYFA_BOYU = 20;
const KAYMA_UYARISI = "ayristirma_kaymasi_olasi";
/** Kısa adı kişi listesi olduğunu söyleyen küme (`meclis-uyeleri`). */
const KISI_LISTESI = /(?:^|[-_])(?:uyeler|muhtarlar|baskanlar|yoneticiler|personel-listesi)i?(?:[-_]|$)/;
const KISI_LISTESI_AYRINTISI = "kisi_listesi_verilmiyor";

const kunyeKur = (p: Portal, ad: string, alanlar: Pick<ResmiVeri, "tarih" | "baslik" | "bilgi">): ResmiVeri =>
  ResmiVeri.parse({ tip: "resmi_veri", kaynak: p.kaynak, kimlik: `${p.kaynak}:${ad}`, kurum: p.kurum, veri_turu: p.veri.tur, metin_durumu: "acilabilir", resmi_link: `${p.kok}/dataset/${ad}`, ...alanlar });

// --- liste -------------------------------------------------------------------------------------------------------------------

/** Kısa adın yazımı: `Doğalgaz` → `dogalgaz`. */
const ascii = (s: string): string => normalMetin(s).normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
/** Bundan kısa kök, adın sözcüğünün başında aranmaz: `su` ile başlayan her sözcük `su` değildir. */
const EN_KISA_KOK = 4;
/** Ünlüyle başlayan ekten önce yumuşayan son ünsüz: `istatistik` adda `istatistigi` diye yazar. */
const YUMUSAYAN: Readonly<Record<string, string>> = { k: "g", p: "b", t: "d" };

type Soz = { tam: ReadonlySet<string>; kokler: readonly string[] };
/** Sorgunun durak olmayan sözleri; terimleri arşiv aramasınınkidir (`sozcukTerimleri`), kısa adın yazımına çevrilmiş. */
function sozleriAyir(sorgu: string): Soz[] {
  const yazimlar = sorgu.split(/[^\p{L}\p{M}\p{N}'’]+/u).filter((yazim) => ascii(yazim) !== "" && !durakMi({ normal: normalMetin(yazim), yazim }));
  return yazimlar.map((yazim) => {
    const terimler = sozcukTerimleri(yazim).flatMap((t) => {
      const e = /^(kok|normal):"([^"]*)"$/.exec(t);
      return e === null ? [] : [{ kok: e[1] === "kok", soz: ascii(e[2]!) }];
    });
    const kokler = terimler.filter((t) => t.kok && t.soz.length >= EN_KISA_KOK).map((t) => t.soz);
    return { tam: new Set([ascii(yazim), ...terimler.map((t) => t.soz)]), kokler: kokler.flatMap((k) => [k, k.replace(/[kpt]$/, (c) => YUMUSAYAN[c]!)]) };
  });
}
const gecer = ({ tam, kokler }: Soz, sozcukler: readonly string[]): boolean => sozcukler.some((s) => tam.has(s) || kokler.some((k) => s.startsWith(k)));
/** Verinin konusunu değil biçimini söyleyen sözler: bir kümeyi tek başına buldurmaz («boşanma istatistikleri» bütün istatistikleri getirmesin), yalnız sıralar. */
const BICIM_SOZLERI = ascii("bilgi istatistik sayı liste oran miktar dağılım değer adet yıl yıllık aylık günlük göre ait").split(" ");

type Kume = { ad: string; tarih: string | null };
/** Sorgunun ayırt edici sözlerinden en az biri kısa adında geçen kümeler, en uygunu önde: az kümede geçen söz ağır basar, eşitlikte biçim sözü, sonra haritanın sırası. `tam`: küme ayırt edici sözlerin hepsini tutuyor. */
function eslestir(kumeler: readonly Kume[], sozler: readonly Soz[]): (Kume & { tam: boolean })[] {
  if (sozler.length === 0) return kumeler.map((k) => ({ ...k, tam: true }));
  const konu = sozler.filter((s) => !gecer(s, BICIM_SOZLERI));
  const aranan = new Set(konu.length > 0 ? konu : sozler);
  const adaylar = kumeler.map((kume) => ({ kume, tutan: sozler.filter((s) => gecer(s, kume.ad.split(/[-_]+/))) }));
  const agirlik = new Map(sozler.map((s) => [s, Math.log(1 + kumeler.length / Math.max(1, adaylar.filter((a) => a.tutan.includes(s)).length))]));
  const puan = (tutan: readonly Soz[]): number => tutan.reduce((t, s) => t + agirlik.get(s)!, 0);
  return adaylar
    .map((a) => ({ ...a, konu: a.tutan.filter((s) => aranan.has(s)) }))
    .filter((a) => a.konu.length > 0)
    .sort((a, b) => puan(b.konu) - puan(a.konu) || puan(b.tutan) - puan(a.tutan))
    .map((a) => ({ ...a.kume, tam: a.konu.length === aranan.size }));
}

async function ara(p: Portal, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (typeof govde["kimlik"] === "string") throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const { metin: xml } = await istemci.metinAl("GET", `${p.kok}/sitemap.xml`, { islem: "ara", basliklar: { accept: "application/xml,text/xml;q=0.9" }, yonlendirmeAzami: 0 });
  const haritada = haritaOku(xml, new RegExp(`${p.kok.replaceAll(".", "\\.")}/dataset/([^/?#]+)`));
  const kumeler = haritada.filter(({ ad }) => veriKimligiMi(p.veri, `${p.kaynak}:${ad}`));
  if (kumeler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
  const eksik = kumeler.length < haritada.length || !/<\/urlset>\s*$/i.test(xml); // adı kimlik olamayan küme ya da yarım harita

  const portal = ascii(`${p.kurum} açık veri portalı seti kümesi`).split(" ");
  const metin = typeof govde["metin"] === "string" ? govde["metin"] : "";
  const sozler = sozleriAyir(metin).filter((s) => !gecer(s, portal));
  const uyan = eslestir(kumeler, sozler);
  const verilen = uyan.filter(({ ad }) => !KISI_LISTESI.test(ad));
  if (verilen.length === 0) throw new AdaptorHatasi("indeks_yok", uyan.length > 0 ? KISI_LISTESI_AYRINTISI : eksik ? "harita_eksik" : "yalniz_kisa_adda_arandi");
  const bas = (sayfa - 1) * SAYFA_BOYU;
  if (sayfa > 1 && bas >= verilen.length) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  return AramaSonucu.parse({
    ogeler: verilen.slice(bas, bas + SAYFA_BOYU).map(({ ad, tarih }) => kunyeKur(p, ad, { tarih, baslik: ad, bilgi: {} })),
    toplam: verilen.length,
    uyarilar: [...(eksik ? [KAYMA_UYARISI] : []), ...(metin !== "" && sozler.length === 0 ? ["filtre_yok_sayildi"] : []), ...(verilen[0]!.tam ? [] : ["eslesme_belirsiz"])],
  });
}

// --- küme sayfası ------------------------------------------------------------------------------------------------------------

/** `sinif`ı taşıyan `<etiket …>`. */
const acilis = (etiket: string, sinif: string): RegExp => new RegExp(`<${etiket}\\b(?=[^<>]*\\sclass=["'][^"'<>]*(?<![\\w-])${sinif}(?![\\w-]))[^<>]*>`, "i");
/** `bas`ın bittiği yerden `son`a kadar; ikisinden biri yoksa `null`. */
function arasi(html: string, bas: RegExp, son: string): string | null {
  const e = bas.exec(html);
  const i = e === null ? 0 : e.index + e[0].length;
  const j = e === null ? -1 : html.indexOf(son, i);
  return j < 0 ? null : html.slice(i, j);
}
const parcala = (html: string | null, bas: RegExp): string[] => (html ?? "").split(bas).slice(1);
const tekMetin = (html: string | null): string => tekSatir(maskeleCanli(htmlMetne(html ?? "")));

/** Portalın robots ile yasak yolu mu? `http://`, sondaki nokta, dil öneki ve `%61pi` yazımı da aynı yoldur. */
function yasakYolMu(p: Portal, url: URL): boolean {
  if (url.hostname.replace(/\.$/, "") !== new URL(p.kok).hostname) return false;
  try {
    return /\/api(?:\/|$)/i.test(decodeURIComponent(url.pathname));
  } catch {
    return true; // çözülemeyen yol bilinmiyordur
  }
}
/** Yanıta yazılabilecek adres; robots'un yasakladığı yol, e-posta taşıyan ve http(s) olmayan adres `null`. */
function verilebilir(p: Portal, href: string | undefined): string | null {
  if (href === undefined || !URL.canParse(href, p.kok)) return null;
  const url = new URL(href, p.kok);
  return /^https?:$/.test(url.protocol) && url.username === "" && url.password === "" && !/@|%40/i.test(url.href) && !yasakYolMu(p, url) ? url.href : null;
}

const DOSYA_BASLIGI = acilis("a", "heading");
const INDIR = acilis("a", "resource-url-analytics");
/** Dosyanın adı, biçimi ve bağlantısı; indirme adresi verilemiyorsa dosyanın portaldaki sayfası. */
function dosyaSatiri(p: Portal, parca: string): string {
  const baslik = arasi(parca, DOSYA_BASLIGI, "</a>") ?? "";
  const ad = tekMetin(baslik.split(/<span\b/i, 1)[0]!) || "adsız dosya"; // ardında biçim ve «Popüler» etiketi var
  const bicim = (/\sdata-format=["']([\w .+-]{1,40})["']/i.exec(baslik)?.[1] ?? "").toUpperCase(); // görünen yazı «PDFNone» ya da boyu eklenmiş «PDF12505739»dur
  const adresi = (etiket: RegExp): string | null => {
    const e = etiket.exec(parca);
    return verilebilir(p, e === null ? undefined : htmlBaglantilari(`${e[0]}</a>`)[0]?.[0]);
  };
  return `- ${ad}${bicim === "" ? "" : ` (${bicim})`}: ${adresi(INDIR) ?? adresi(DOSYA_BASLIGI) ?? "bağlantısı yazmıyor"}`;
}

/** «Ek Bilgi» tablosunda adı `ad`a uyan ve gün taşıyan satırın günü. Öbür satırlara bakılmaz: yazan ve bakımcı da bu tablodadır. */
function sayfaGunu(satirlar: readonly string[], ad: RegExp): string | null {
  for (const s of satirlar) {
    const gun = /\sdata-datetime=["']([0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])/.exec(s)?.[1];
    if (gun !== undefined && ad.test(trKucuk(tekMetin(s.slice(0, Math.max(0, s.indexOf("</th>"))))))) return gun;
  }
  return null;
}

async function getir(p: Portal, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const kimlik = String(govde["kimlik"]);
  if (!veriKimligiMi(p.veri, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  const ad = kimlik.slice(p.kaynak.length + 1);
  if (KISI_LISTESI.test(ad)) throw new AdaptorHatasi("indeks_yok", KISI_LISTESI_AYRINTISI);
  const { metin: html, bayt } = await istemci.metinAl("GET", `${p.kok}/dataset/${ad}`, { islem: "getir", basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" }, yonlendirmeAzami: 0 });

  const anaBasi = html.search(acilis("article", "module")); // öncesi menü ve yan sütundur, orada da başlık vardır
  const [yan, ana] = anaBasi < 0 ? ["", ""] : [html.slice(0, anaBasi), html.slice(anaBasi)];
  const baslik = tekMetin(arasi(ana, /<h1\b[^<>]*>/i, "</h1>"));
  const dosyalar = arasi(ana, /<section\b(?=[^<>]*\sid=["']dataset-resources["'])[^<>]*>/i, "</section>");
  const liste = parcala(dosyalar, acilis("li", "resource-item")).map((d) => dosyaSatiri(p, d));
  if (baslik === "" || dosyalar === null || (liste.length === 0 && dosyalar.includes("/resource/"))) throw new AdaptorHatasi("ayristirma_kaymasi", "kume_sayfasi_okunamadi");
  const gorunen = new Set(dosyalar.match(/\/resource\/[\w-]+(?=["'])/g)).size; // sayfası bağlantı verilen dosyalar

  const satirlar = parcala(arasi(ana, acilis("section", "additional-info"), "</section>"), /<tr\b[^<>]*>/i);
  const bilgi = {
    birim: tekMetin(arasi(arasi(yan, acilis("i", "fa-building(?:-o)?"), "</section>") ?? "", acilis("h[1-6]", "heading"), "</h")), // sayfa yolundaki adı kısaltılmıştır
    lisans: tekMetin(arasi(yan, /<(?:a|span)\b(?=[^<>]*\s(?:rel|property)=["']dc:rights["'])[^<>]*>/i, "</")),
    etiketler: parcala(ana, acilis("a", "tag")).map((e) => tekMetin(e.slice(0, Math.max(0, e.indexOf("</a>"))))).filter((e) => e !== "").join(", "),
    olusturulma: sayfaGunu(satirlar, /oluştur|created/) ?? "",
  };
  const metin = [
    aciklamaOku(arasi(ana, acilis("div", "notes"), "</div>")),
    "",
    ...(liste.length === 0 ? ["Dosya: sayfada dosya yazmıyor."] : ["Dosyalar (içerikleri okunmadı, yalnız bağlantıları verilir):", ...liste]),
  ].join("\n");
  const kunye = kunyeKur(p, ad, {
    tarih: sayfaGunu(satirlar, /güncel|değiş|updated/),
    baslik: kirp(baslik, 599),
    bilgi: Object.fromEntries(Object.entries(bilgi).filter(([, deger]) => deger !== "").map(([alan, deger]) => [alan, kirp(deger, 999)])),
  });
  return { ...(await belgeKur(bayt, "text/html", metin)), kunye, ham_b64: null, uyarilar: liste.length < gorunen ? [KAYMA_UYARISI] : [] };
}

/** `kurum`: portalı işleten belediyenin adı. */
export function acikVeriAdaptoru(kaynak: string, kurum: string, manifestler: { kaynaklar: Record<string, unknown> } = paketliManifestler): Adaptor {
  const veri = veriAyari(kaynak, manifestler);
  if (veri === null) throw new Error(`${kaynak}: manifestte veri bloğu olmalı`);
  const p: Portal = { kaynak, kurum, veri, kok: `https://${(manifestler.kaynaklar[kaynak] as { izinli_hostlar: string[] }).izinli_hostlar[0]}` };
  return {
    kimlik: kaynak,
    islemler: { ara: (istemci, govde) => ara(p, istemci, govde), getir: (istemci, govde) => getir(p, istemci, govde) },
    kanaryaAlanlari: () => ["tarih", "baslik"],
  };
}

export const izmirAcikVeriAdaptoru = acikVeriAdaptoru("izmir_acik_veri", "İzmir Büyükşehir Belediyesi");
