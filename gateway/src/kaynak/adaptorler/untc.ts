// BM Antlaşmalar Koleksiyonu'nda sözleşmelerin taraf durumu (`sources/untc.yaml`), `resmi_veri` aracının kaynağı: IV. bölümün (insan hakları) sözleşme sayfaları.
//
// - `ara({metin?})` → manifestteki sözleşmelerden konusu uyanlar (metin yoksa hepsi). İstek atılmaz.
// - `ara({kimlik})` ve `getir({kimlik})` → aynı künye, TEK devletin satırıyla: devlet kimliğin sonunda yazar (`untc:IV-4:Germany`), yazmıyorsa Türkiye'dir. Bir istek.
//
// BÜTÜN TABLO VERİLMEZ: BM'nin koşulu yeniden dağıtmayı ve derlemeyi yasaklıyor. Çekincenin metni de verilmez, resmî sayfaya gönderilir.
//
// YANLIŞ TARAF BİLGİSİ, bilgi vermemekten kötüdür: sayfa başka sözleşmeninse, tablo kapanmıyorsa ya da sütunu tanınmıyorsa satır verilmez. Sayfanın yazdığı taraf ve imzacı sayısı tabloyla tutmuyorsa bulunmayan devlete «yok» denmez.
//
// SAYFA BÜYÜKTÜR (ÖLÇÜLDÜ, 25 Aralık 2026: 3,4 MB, yarısı `__VIEWSTATE`; tablo 35 KB): tablo yeriyle bulunur, düzenli ifadeyle yalnız o parça okunur.

import { manifestler } from "../../manifestler";
import { tekSatir } from "../../metin-kesimi";
import { veriAyari, veriKimligiMi, type VeriSozlesmesi } from "../../resmi-veri/kaynaklar";
import { ResmiVeri } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { bugun, gunGecerliMi, gunMetni } from "../saat-tr";
import { sozlesmeBul, sozlesmelerde } from "../sozlesmeler";
import { tabloSatirlari } from "../tablo";

const KAYNAK = "untc";
const VERI = veriAyari(KAYNAK, manifestler)!;
const SOZLESMELER = VERI.sozlesmeler!;
const adres = (cid: VeriSozlesmesi["cid"]): string => `https://treaties.un.org/Pages/ViewDetails.aspx?src=TREATY&mtdsg_no=${cid}&chapter=4&clang=_en`;

/** Dipnot numarası: `<sup>` içinde ya da yalnız numaraya giden bağ. Sonraki `<sup`ta durur, öbür tekrarlar sınırlıdır: kapanmayan etiket yinelenince arama karesel olmasın. */
const SUP = /<sup\b(?:(?!<sup\b)[^]){0,20000}?<\/sup>|<a\b[^<>]{0,300}#[0-9][^<>]{0,300}>[^<]{0,20}<\/a>/gi;
const duz = (html: string): string => tekSatir(htmlMetne(html.replace(SUP, "")));
/** Karşılaştırma yazımı: işaretsiz, küçük harf, noktalamasız (`Côte d'Ivoire` → `cote d ivoire`). */
const yalin = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const kayma = (ayrinti: string): AdaptorHatasi => new AdaptorHatasi("ayristirma_kaymasi", ayrinti);

// --- tablo -----------------------------------------------------------------------------------------------------------

const AYLAR = "JanFebMarAprMayJunJulAugSepOctNovDec";
/** Onay sütununda günün ardındaki harf. */
const TURLER: Readonly<Record<string, string>> = { "": "onay", a: "katılım", d: "halefiyet", A: "kabul", AA: "uygun bulma", c: "resmî teyit" };

/** `24 Jan 1983 a` → gün ve harf; başka yazım (`[4 Oct 1975]`: çekilme) `null`. */
export function bmTarihi(s: string): { gun: string; tur: string } | null {
  const e = /^([0-9]{1,2}) ([A-Z][a-z]{2}) ([0-9]{4})(?: ([A-Za-z]{1,2}))?$/.exec(s);
  if (e === null) return null;
  const [gun, ay, yil] = [Number(e[1]), AYLAR.indexOf(e[2]!) / 3 + 1, Number(e[3])];
  return gunGecerliMi(yil, ay, gun) ? { gun: gunMetni(yil, ay, gun), tur: e[4] ?? "" } : null;
}

/** `kayit`: satırda çekince, beyan, itiraz ya da bildirim bağı var; `dipnot`: satırda dipnot var. */
type Satir = { devlet: string; imza: string; onay: string; kayit: boolean; dipnot: boolean };
/** Tablonun altındaki kayıt bölümleri (`_dgDec_…`), yanıttaki adlarıyla. */
const BOLUMLER = { Dec: "çekince ya da beyan", DecUnderArticle: "maddeye göre beyan", Obj: "itiraz", Notifications: "bildirim" } as const;
type Bolum = keyof typeof BOLUMLER;
/** `tam`: sayfanın yazdığı taraf ve imzacı sayısı satırlarla tutuyor; sayı yazmıyorsa ya da 0 ise tutmaz. `kayitlar`: devletin yalın adı → adının geçtiği bölümler. */
type Sayfa = { satirlar: Satir[]; tam: boolean; kayitlar: Map<string, Set<Bolum>>; gun: string | null };

/** Satırdaki `#EndDec` bağının ve dipnotun yerine geçen işaretler: tablo okunurken etiketler düşer. */
const [KAYIT, DIPNOT] = ["§", "¶"];
const isaretsiz = (hucre: string): string => tekSatir(hucre.replace(/[§¶]/g, ""));

function sayfaOku(html: string, sozlesme: VeriSozlesmesi): Sayfa {
  const baslik = /^([0-9]+)[ .]+(?:[a-z][ .]+)?(.+)$/.exec(duz(/_tcTreaty"[^<>]{0,300}>([^]{0,600}?)<\/div>/.exec(html)?.[1] ?? ""));
  if (baslik === null) throw kayma("sozlesme_adi_yok");
  if (Number(baslik[1]) !== sozlesme.no || yalin(baslik[2]!) !== yalin(sozlesme.resmi_ad ?? "")) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");

  const bas = html.indexOf('_tblgrid"');
  const son = html.indexOf("</table>", bas);
  const ham = bas < 0 || son < 0 ? "" : html.slice(html.indexOf("<tr", bas), son);
  const basSonu = ham.indexOf("</tr>");
  const basSatiri = ham.slice(0, basSonu).replace(SUP, "");
  const izgara = `<table>${basSatiri}${ham.slice(basSonu).replace(SUP, DIPNOT).replace(/<a\b[^<>]{0,300}#EndDec[^<>]{0,300}>/gi, KAYIT)}</table>`;
  // Sütun adı sözleşmeden sözleşmeye değişir: `Accession(a), Ratification`, `Formal confirmation(c), Accession(a), Ratification`.
  const [ilk = "", imzaAdi = "", onayAdi = ""] = basSatiri.split(/<td\b[^<>]{0,300}>/i).slice(1).map(duz);
  const tablo = /^signature/i.test(imzaAdi) && /ratification/i.test(onayAdi) && ilk === "Participant" ? tabloSatirlari(izgara, [ilk, imzaAdi, onayAdi]) : null;
  if (tablo === null) throw kayma("tablo_yok");
  const satirlar = tablo.satirlar.map((h): Satir => {
    const [devlet, imza, onay] = h.map(isaretsiz);
    return { devlet: devlet!, imza: imza!, onay: onay!, kayit: h[0]!.includes(KAYIT), dipnot: h.some((x) => x.includes(DIPNOT)) };
  });

  const kayitlar: Sayfa["kayitlar"] = new Map();
  for (const [, bolum, ad] of html.matchAll(/_dg(Dec|DecUnderArticle|Obj|Notifications)_ctl[0-9]{1,5}_divParticipant"[^<>]{0,300}>([^<]{0,200})</g)) {
    const devlet = yalin(htmlMetne(ad!));
    kayitlar.set(devlet, (kayitlar.get(devlet) ?? new Set()).add(bolum as Bolum));
  }
  const sayilar = /_rptStatus_ctl00_tcText">([^<]{0,300})/.exec(html)?.[1] ?? "";
  const sayi = (etiket: RegExp): number => Number(etiket.exec(sayilar)?.[1] ?? 0);
  const taraf = sayi(/Parties\s*:\s*([0-9]+)/);
  const e = /STATUS AS AT\s?:\s?([0-9]{2})-([0-9]{2})-([0-9]{4})/.exec(html);
  return {
    satirlar,
    tam: taraf > 0 && taraf === satirlar.filter((s) => bmTarihi(s.onay) !== null).length && sayi(/Signatories\s*:\s*([0-9]+)/) === satirlar.filter((s) => s.imza !== "").length,
    kayitlar,
    gun: e === null ? null : `${e[3]}-${e[2]}-${e[1]}`,
  };
}

// --- devletin satırı -------------------------------------------------------------------------------------------------

/** `Türkiye`, `Turkey`, `Republic of Türkiye`; `Turkmenistan` değil. Yalın yazımda aranır. */
const TURKIYE = /^(?:the )?(?:republic of )?turk(?:iye|ey)\b/;

/** Satır istenen devletinse `true`: ad birebir ya da ayracı atılınca (`Iran (Islamic Republic of)`) aynıdır. `Sudan` yazana `South Sudan` verilmez. */
const devletMi = (satir: string, aranan: string): boolean => (TURKIYE.test(aranan) ? TURKIYE.test(yalin(satir)) : [satir, satir.replace(/\(.*/, "")].some((ad) => yalin(ad) === aranan));

/** Satırı olmayan devletin durumu; yalnız sayısı tutan tabloda söylenir. */
function yokDurumu(satirlar: readonly Satir[], istenen: string): string {
  if (TURKIYE.test(yalin(istenen))) return "bu tabloda yok: ne taraf ne imzacı görünüyor";
  const benzer = satirlar.filter((s) => yalin(s.devlet).includes(yalin(istenen))).map((s) => s.devlet).slice(0, 10);
  return `«${istenen}» adıyla satır yok${benzer.length === 0 ? "" : ` (içinde geçenler: ${benzer.join("; ")})`}; adı İngilizce ve BM'nin yazdığı gibi yazdıysanız ne taraf ne imzacı görünüyor`;
}

/** Belge verildikten sonra yürürlük bu sözleşmelerde en çok üç ay sonra başlar. */
const YENI_MS = 100 * 86_400_000;

function cekinceNotu({ devlet, kayit }: Satir, kayitlar: Sayfa["kayitlar"], isaretVar: boolean): string {
  if (!isaretVar) return "çekince ve beyan kayıtları okunamadı, resmî sayfaya bakın";
  const olan = kayitlar.get(yalin(devlet)) ?? new Set();
  const obur = (Object.keys(BOLUMLER) as Bolum[]).filter((b) => b !== "Dec" && olan.has(b)).map((b) => BOLUMLER[b]).join(", ");
  if (olan.has("Dec")) return `${BOLUMLER.Dec} kaydı var (geri alınmış olabilir)${obur === "" ? "" : `, ayrıca ${obur}`}; metni resmî sayfada`;
  if (obur !== "") return `${BOLUMLER.Dec} bölümünde adı yok; ${obur} kaydı var, metni resmî sayfada`;
  return kayit ? "çekince, beyan, itiraz ya da bildirim kaydı var, hangisi olduğu resmî sayfada" : `${BOLUMLER.Dec} kaydı görünmüyor`;
}

function satirDurumu({ imza, onay }: Satir): string {
  const [i, o] = [bmTarihi(imza), bmTarihi(onay)];
  const tur = o === null || !Object.hasOwn(TURLER, o.tur) ? null : TURLER[o.tur]!;
  if (o !== null && tur !== null) return `taraf; ${tur} belgesi ${o.gun} tarihinde verildi${Date.parse(bugun()) - Date.parse(o.gun) < YENI_MS ? " (yeni: yürürlük daha başlamamış olabilir)" : ""}`;
  if (onay !== "") return `onay sütunu okunamadı (${onay}), çekilmiş olabilir: durumunu resmî sayfadan doğrulayın`;
  return imza !== "" ? `taraf değil: yalnız imzalandı (${i?.gun ?? imza})` : "satırı var ama tarih yazmıyor: durumunu resmî sayfadan doğrulayın";
}

// --- işlemler --------------------------------------------------------------------------------------------------------

function ogeKur({ cid, ad, tarih }: VeriSozlesmesi, metin_durumu: ResmiVeri["metin_durumu"], ek: string, bilgi: Record<string, string | null>): ResmiVeri {
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${cid}${ek}`,
    kurum: "Birleşmiş Milletler Antlaşmalar Koleksiyonu (UNTC)",
    veri_turu: VERI.tur,
    tarih,
    baslik: `${ad} (${tarih.slice(0, 4)})`,
    metin_durumu,
    resmi_link: adres(cid),
    bilgi: Object.fromEntries(Object.entries({ sozlesme_no: String(cid), ...bilgi }).filter(([, d]) => d !== null)),
  });
}

async function devletin(istemci: KaynakIstemcisi, kimlik: unknown, islem: string): Promise<AramaSonucu> {
  if (typeof kimlik !== "string" || !veriKimligiMi(VERI, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  const [, cid, yazilan] = kimlik.split(":");
  const istenen = yazilan ?? "Türkiye";
  const sozlesme = sozlesmeBul(SOZLESMELER, cid!);
  const { metin } = await istemci.metinAl("GET", adres(sozlesme.cid), { islem, basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" } });
  const { satirlar, tam, kayitlar, gun } = sayfaOku(metin, sozlesme);

  const satir = satirlar.find((s) => devletMi(s.devlet, yalin(istenen)));
  const [i, o] = [bmTarihi(satir?.imza ?? ""), bmTarihi(satir?.onay ?? "")];
  // Eksik okunan tabloda yalnız onay günü okunan satır kanıttır: boş hücreden «taraf değil», bulunmayan satırdan «yok» çıkmaz.
  if (!tam && o === null) throw kayma("sayi_tutmuyor");
  const isaretVar = kayitlar.size > 0 || satirlar.some((s) => s.kayit);
  const oge = ogeKur(sozlesme, "verilmiyor", yazilan === undefined ? "" : `:${yazilan}`, {
    devlet: satir?.devlet ?? istenen,
    durum: satir === undefined ? yokDurumu(satirlar, istenen) : `${satirDurumu(satir)}; ${cekinceNotu(satir, kayitlar, isaretVar)}`,
    imza: i?.gun ?? null,
    onay: o === null ? null : `${o.gun} (${TURLER[o.tur] ?? o.tur})`,
    yururluk: o === null ? null : "Onay sütunundaki gün belgenin BM'ye verildiği gündür, sözleşmenin o devlet için yürürlüğe girdiği gün değildir; o gün tabloda yazmaz.",
    dipnot: satir?.dipnot === true ? "satırında dipnot var (çekilme, ülke kapsamı gibi bir bilgi olabilir): resmî sayfadan okuyun" : null,
    tablo_gunu: gun,
    baska_devlet: `Kimliğin sonuna İngilizce adını ekleyin: ${KAYNAK}:${cid}:Germany`,
  });
  const uyarilar = [...(tam && isaretVar ? [] : ["ayristirma_kaymasi_olasi"]), ...(satir === undefined && !TURKIYE.test(yalin(istenen)) ? ["eslesme_belirsiz"] : [])];
  return AramaSonucu.parse({ ogeler: [oge], toplam: 1, uyarilar });
}

const ORTAK_SOZLER = "Birleşmiş Milletler BM UN insan hakları human rights sözleşmesi convention treaty Türkiye taraf ülke devlet hangi imza onay katılım yürürlük çekince beyan";

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (govde["kimlik"] !== undefined) return devletin(istemci, govde["kimlik"], "ara");
  const uyan = sozlesmelerde(SOZLESMELER, ORTAK_SOZLER, govde);
  return AramaSonucu.parse({ ogeler: uyan.map((s) => ogeKur(s, "acilabilir", "", { durum: "tablo okunmadı: kimlik ile açın" })), toplam: uyan.length, uyarilar: [] });
}

export const untcAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara, getir: (istemci, govde) => devletin(istemci, govde["kimlik"], "getir") }, kanaryaAlanlari: () => ["tarih", "baslik"] };
