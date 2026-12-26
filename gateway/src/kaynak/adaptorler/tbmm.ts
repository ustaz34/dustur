// TBMM Kütüphanesi'nin açık arşivi (`sources/tbmm.yaml`), `resmi_veri` aracının kaynağı: DSpace'in OpenSearch (Atom) ve OAI-PMH uçları.
//
// - `ara({metin, sayfa?})` → sitenin araması, sayfada 20 kayıt, bir istek. `getir({kimlik})` → kaydın künyesi, bir istek; metin verilmediğinden belge değil, tek ögeli liste döner.
//
// KİŞİ ADI. Yazar, katkı ve özet alanları okunmaz. Başlığın ` / ` sonrası (kütüphanecilikte sorumluluk bölümü) yalnız kurum adıysa ya da başlığın devamı olduğu belliyse verilir; verilmeyeni `bilgi.baslik_notu` söyler.
//
// YAYIN TARİHİ. Atom'da `published` alanıdır; `updated` ve akışın `dc:date`i değildir. Yalnız yılı bilinen kayıtta 1 Ocak yazar: gün değil yıl verilir. ÖLÇÜLDÜ (25 Aralık 2026, 100 OAI kaydı): tam gün yazan 6 kaydın 3'ünde
// o gün arşive yükleme günüdür. Yükleme gününü yalnız OAI yazar; bilinmiyorsa tam gün `tarih` olmaz.
//
// BOŞ SAYILMAYAN YANIT. Site, tanımadığı adrese 200 ile boş uygulama sayfasını döndürür: kökü `feed` olmayan, yarıda kesilen ya da toplam yazmayan yanıt hatadır.

import { manifestler } from "../../manifestler";
import { kirp, tekSatir } from "../../metin-kesimi";
import { KAYITTAKI_TARIH, veriAyari, veriKimligiMi, YAYIN_YILI } from "../../resmi-veri/kaynaklar";
import { ResmiVeri } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { gunGecerliMi } from "../saat-tr";

const KAYNAK = "tbmm";
const VERI = veriAyari(KAYNAK, manifestler)!;
const SITE = "https://acikerisim.tbmm.gov.tr";
/** Kaydın OAI kimliği: ardına `11543/…` gelir. */
const OAI_KIMLIGI = "oai:acikerisim.tbmm.gov.tr:";
const SAYFA_BOYU = 20;
const BASLIK_AZAMI = 600;

/** `ad` ögesinin bütün değerleri, düz metin olarak; boş olanlar atlanır. */
const alanlar = (xml: string, ad: string): string[] => Array.from(xml.matchAll(new RegExp(`<${ad}(?:\\s[^<>]*)?>([^<]*)</${ad}>`, "g")), (e) => tekSatir(htmlMetne(e[1]!))).filter((d) => d !== "");
const sayi = (xml: string, ad: string): number | null => {
  const [deger] = alanlar(xml, ad);
  return deger !== undefined && /^[0-9]{1,9}$/.test(deger) ? Number(deger) : null;
};

/** Kökü `kok` olan ve sonuna kadar gelmiş XML. */
function kokDenetle(xml: string, kok: string): void {
  if (!new RegExp(`^\\s*(?:<\\?[^>]*\\?>\\s*)*<${kok}[\\s>]`).test(xml)) throw new AdaptorHatasi("ayristirma_kaymasi", kok === "feed" ? "atom_degil" : "oai_degil");
  if (!new RegExp(`</${kok}>\\s*$`).test(xml)) throw new AdaptorHatasi("ayristirma_kaymasi", "yarim_yanit");
}

// --- başlık ----------------------------------------------------------------------------------------------------------

const duzYazim = (s: string): string => s.normalize("NFC").toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/\./g, "");
const sozluk = (sozler: string): ReadonlySet<string> => new Set(duzYazim(sozler).split(" "));
/** Kurum adının son sözü. Soyadı da olabilen yalın biçimler (Kurum, Birlik, Merkez) yoktur. */
const KURUM_SOZLERI = sozluk(
  "TBMM Meclisi Senatosu Hükümeti Parti Partisi Grubu Komisyonu Encümeni Kurulu Kurumu Başkanlığı Bakanlığı Müsteşarlığı Müdürlüğü Sekreterliği Teşkilatı Dairesi Belediyesi Mahkemesi Kütüphanesi Basımevi Matbaası Üniversitesi " +
    "Fakültesi Enstitüsü Merkezi Birliği Derneği Vakfı Odası Bankası Sendikası Konfederasyonu Federasyonu Party Assembly Parliament Council Committee Commission Ministry University Institute Library",
);
/** Bölü başlığın kendisindeyse (`1961 / 1982 anayasaları`) ardındaki bölümün son sözü. */
const ESER_SOZLERI = sozluk(
  "Raporu Raporları Tutanağı Tutanakları Programı Programları Tüzüğü Tüzükleri Anayasası Anayasaları Kanunu Kanunları Yasası Yasaları Kararı Kararları Tasarısı Tasarıları Teklifi Teklifleri Bütçesi Bütçeleri " +
    "Seçimi Seçimleri Antlaşması Antlaşmaları Sözleşmesi Sözleşmeleri İlişkileri Görüşmeleri Çalışmaları Konuşmaları Belgeleri Metni Metinleri Bildirisi Bildirileri Dergisi Bülteni Yıllığı Albümü Kataloğu Sözlüğü Rehberi Tarihi Dönemi",
);
const sonSoz = (s: string): string => duzYazim(s.replace(/\s*\([^()]*\)\s*$/, "")).split(" ").at(-1)!;

/**
 * İfade kurum mu? Virgülle ya da bağlaçla ayrılan her parça kurumla biter; `Plan, Bütçe ve Sanayi Komisyonu` gibi «ve»li adda öncekiler tek sözdür. Tek sözü soyadı olan kişi (`Kişioğlu ve … Kütüphanesi`) ve kuruma
 * ayraçsız bitişen ad ayırt edilemez.
 */
function kurumMu(ifade: string): boolean {
  const parcalar = ifade.split(/\s*,\s*|\s+(?:[-–=&]|ve|ile|and)\s+/i);
  const tekSozOlur = /\s(?:&|ve|and)\s/i.test(ifade);
  return parcalar.every((p, i) => KURUM_SOZLERI.has(sonSoz(p)) || (tekSozOlur && i < parcalar.length - 1 && !p.includes(" ")));
}
/** İfade başlığın devamı mı? Harfsizdir, yılla başlayan tek sözdür ya da eser sözüyle biter ve içinde ad soyad gibi art arda iki büyük harfli söz yoktur. */
const eserMi = (ifade: string): boolean => !/\p{L}/u.test(ifade) || /^[0-9]{4} \S+$/.test(ifade) || (ESER_SOZLERI.has(sonSoz(ifade)) && !/(?<!\p{L})\p{Lu}\S*\s[^\p{L}\s]*\p{Lu}/u.test(ifade));

/** `Ad / Sorumluluk` → kişi adı olabilecek ifadeler düşer. İki yanı da boşluksuz bölü (`10/86`) ayırmaz. */
function baslikOku(ham: string): { baslik: string; dusen: boolean } {
  const [ad, ...bolumler] = ham.split(/^\/\s*|\s+\/\s*|\/\s+/) as [string, ...string[]];
  const ifadeler = bolumler.map((b) => b.split(/\s*;\s*/).filter((s) => s !== ""));
  const kalan = ifadeler.map((b) => b.filter((s) => kurumMu(s) || eserMi(s)));
  const baslik = ad === "" ? "" : [ad, ...kalan.map((b) => b.join("; ")).filter((b) => b !== "")].join(" / ");
  return { baslik, dusen: kalan.flat().length < ifadeler.flat().length };
}

// --- yayın tarihi ----------------------------------------------------------------------------------------------------

type YayinTarihi = { tarih: string | null; bilgi: Record<string, string> };

/** `ham`: `YYYY`, `YYYY-AA` ya da `YYYY-AA-GG`. `yuklemeler`: kaydın arşive yüklendiği günler; bilinmiyorsa boş. */
function yayinTarihi(ham: string | undefined, yuklemeler: readonly string[]): YayinTarihi {
  const e = /^([0-9]{4})(?:-([0-9]{2})(?:-([0-9]{2}))?)?$/.exec(ham ?? "");
  if (e === null || !gunGecerliMi(Number(e[1]), Number(e[2] ?? 1), Number(e[3] ?? 1))) return { tarih: null, bilgi: {} };
  const [gun, yil, ay] = [e[0], e[1]!, e[2]];
  if (e[3] === undefined) return { tarih: null, bilgi: { [YAYIN_YILI]: yil, ...(ay === undefined ? {} : { yayin_ayi: gun }) } };
  if (yuklemeler.length === 0) return { tarih: null, bilgi: { [KAYITTAKI_TARIH]: `${gun} (yayın günü olmayabilir: bazı kayıtlarda arşive yükleme günüdür)` } };
  if (yuklemeler.includes(gun)) return { tarih: null, bilgi: { [KAYITTAKI_TARIH]: `${gun} (yayın günü sayılmadı: arşive yükleme günüyle aynı)` } };
  return { tarih: gun, bilgi: { [YAYIN_YILI]: yil } };
}

/** Kaydın ögesi; başlığı yoksa `null`. */
function ogeKur(no: string, hamBaslik: string | undefined, { tarih, bilgi }: YayinTarihi): ResmiVeri | null {
  const { baslik, dusen } = baslikOku(hamBaslik ?? "");
  if (baslik === "") return null;
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${no}`,
    kurum: "TBMM Kütüphanesi",
    veri_turu: VERI.tur,
    tarih,
    baslik: baslik.length > BASLIK_AZAMI ? kirp(baslik, BASLIK_AZAMI - 1) : baslik,
    metin_durumu: "verilmiyor",
    resmi_link: `${SITE}/handle/${no}`,
    bilgi: { ...bilgi, ...(dusen ? { baslik_notu: "başlığın « / » sonrasındaki bir bölüm verilmedi: kurum adı tanınmadı, kişi adı olabilir; tamamı kayıt sayfasında" } : {}) },
  });
}

// --- arama -----------------------------------------------------------------------------------------------------------

/** Aranan sözler: harf ve rakam, arada tire, nokta ya da kesme. Alan adı (`author:`), tırnak ve işleç siteye gitmez. */
function sorguKur(metin: string): string {
  const sozler = metin.normalize("NFC").replace(/’/g, "'").match(/[\p{L}\p{M}\p{N}]+(?:[-.'][\p{L}\p{M}\p{N}]+)*/gu);
  if (sozler === null) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  return sozler.map((s) => (/^(?:AND|OR|NOT)$/.test(s) ? s.toLowerCase() : s)).join(" ");
}

const HANDLE = /<link\s[^<>]*href="https:\/\/acikerisim\.tbmm\.gov\.tr\/handle\/(11543\/[1-9][0-9]{0,6})"/;
function girdiOku(girdi: string): ResmiVeri | null {
  const no = HANDLE.exec(girdi)?.[1];
  if (no === undefined) return null;
  const gun = alanlar(girdi, "published")[0]?.replace(/T.*$/, "");
  return ogeKur(no, alanlar(girdi, "title")[0], yayinTarihi(gun?.replace(/-01-01$/, ""), []));
}

function aramaOku(xml: string, sayfa: number): AramaSonucu {
  kokDenetle(xml, "feed");
  const [bas, ...girdiler] = xml.split(/<entry(?=[\s>])/) as [string, ...string[]];
  const [toplam, ilk, boy] = ["totalResults", "startIndex", "itemsPerPage"].map((ad) => sayi(bas, `opensearch:${ad}`)) as [number | null, number | null, number | null];
  if (toplam === null) throw new AdaptorHatasi("ayristirma_kaymasi", "toplam_yok");
  if (toplam === 0 && girdiler.length > 0) throw new AdaptorHatasi("ayristirma_kaymasi", "toplam_uyusmuyor");
  const atlanan = (sayfa - 1) * SAYFA_BOYU;
  if (sayfa > 1 && atlanan >= toplam) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  if (toplam === 0) return AramaSonucu.parse({ ogeler: [], toplam: 0, uyarilar: [] });
  // `startIndex` ilk sayfada 1 yazıyor; sonrakilerde 0'dan mı 1'den mi saydığı ölçülmedi.
  if (sayfa > 1 && ilk !== atlanan && ilk !== atlanan + 1) throw new AdaptorHatasi("ayristirma_kaymasi", "sayfa_uygulanmadi");
  if (boy !== SAYFA_BOYU && atlanan + girdiler.length < toplam) throw new AdaptorHatasi("ayristirma_kaymasi", "sayfa_boyu_uygulanmadi");
  const ogeler = girdiler.flatMap((g) => girdiOku(g) ?? []);
  if (ogeler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "kayit_okunamadi");
  return AramaSonucu.parse({ ogeler, toplam, uyarilar: ogeler.length < Math.min(SAYFA_BOYU, toplam - atlanan) ? ["ayristirma_kaymasi_olasi"] : [] });
}

// --- kayıt -----------------------------------------------------------------------------------------------------------

function kayitOku(xml: string, no: string): ResmiVeri {
  kokDenetle(xml, "OAI-PMH");
  const hata = /<error\s[^<>]*code="([A-Za-z]+)"/.exec(xml)?.[1];
  if (hata === "idDoesNotExist" || /<header\s[^<>]*status="deleted"/.test(xml)) throw new AdaptorHatasi("http_404", "kayit_yok");
  if (hata !== undefined) throw new AdaptorHatasi("ayristirma_kaymasi", "oai_hatasi");
  if (alanlar(xml, "identifier")[0] !== OAI_KIMLIGI + no) throw new AdaptorHatasi("ayristirma_kaymasi", "kayit_uyusmuyor");
  // Saat yazan `dc:date`ler arşive yükleme anıdır; saatsiz olan yayın tarihidir.
  const tarihler = [...new Set(alanlar(xml, "dc:date"))];
  const yayinlar = tarihler.filter((t) => !t.includes("T"));
  const oge = ogeKur(no, alanlar(xml, "dc:title")[0], yayinTarihi(yayinlar.length === 1 ? yayinlar[0] : undefined, tarihler.filter((t) => t.includes("T")).map((t) => t.slice(0, 10))));
  if (oge === null) throw new AdaptorHatasi("ayristirma_kaymasi", "kayit_okunamadi");
  return oge;
}

// --- işlemler --------------------------------------------------------------------------------------------------------

async function al(istemci: KaynakIstemcisi, yol: string, islem: string, accept: string): Promise<string> {
  return (await istemci.metinAl("GET", `${SITE}/server/${yol}`, { islem, basliklar: { accept } })).metin;
}

async function getir(istemci: KaynakIstemcisi, { kimlik }: Record<string, unknown>): Promise<AramaSonucu> {
  if (typeof kimlik !== "string" || !veriKimligiMi(VERI, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  const no = kimlik.slice(KAYNAK.length + 1);
  const xml = await al(istemci, `oai/request?verb=GetRecord&metadataPrefix=oai_dc&identifier=${encodeURIComponent(OAI_KIMLIGI + no)}`, "getir", "text/xml,application/xml;q=0.9");
  return AramaSonucu.parse({ ogeler: [kayitOku(xml, no)], toplam: 1, uyarilar: [] });
}

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (typeof govde["metin"] !== "string") throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const baslangic = sayfa > 1 ? `&start=${(sayfa - 1) * SAYFA_BOYU}` : "";
  const xml = await al(istemci, `opensearch/search?query=${encodeURIComponent(sorguKur(govde["metin"]))}&rpp=${SAYFA_BOYU}&format=atom${baslangic}`, "ara", "application/atom+xml");
  return aramaOku(xml, sayfa);
}

/** Yayın tarihi yazmayan kayıt vardır: yalnız başlık beklenir. */
export const tbmmAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara, getir }, kanaryaAlanlari: () => ["baslik"] };
