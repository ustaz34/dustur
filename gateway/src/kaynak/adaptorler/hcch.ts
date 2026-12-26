// Lahey sözleşmelerinin taraf tabloları (`sources/hcch.yaml`), `resmi_veri` aracının kaynağı: HCCH'nin «Status table» sayfaları.
//
// - `ara({metin?})` → manifestteki sözleşmelerden konusu uyanlar (metin yoksa hepsi). İstek atılmaz: Türkiye'nin durumu tablo açılmadan bilinmez, her öge bunu yazar.
// - `ara({kimlik})` → sözleşmenin künyesi, Türkiye'nin durumuyla. `getir({kimlik})` → aynı künye ve bütün taraflar. İkisi de bir istek.
//
// YANLIŞ TARAF BİLGİSİ, bilgi vermemekten kötüdür: sayfanın yazdığı sözleşme numarası manifesttekinden farklıysa, tablo kısaysa ya da sütunu tanınmıyorsa tablo verilmez. İmza tarafı yapmaz; yürürlük tarihi yazmayan ya da
// gelecekte olan devlete «taraf» denmez.

import { manifestler } from "../../manifestler";
import { kirp, tekSatir } from "../../metin-kesimi";
import { veriAyari, veriKimligiMi, type VeriSozlesmesi } from "../../resmi-veri/kaynaklar";
import { ResmiVeri, type Belge } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur } from "../ortak";
import { bugun, gunGecerliMi, gunMetni } from "../saat-tr";
import { sozlesmeBul, sozlesmelerde } from "../sozlesmeler";
import { tabloOkuyucu, type tabloSatirlari } from "../tablo";

const KAYNAK = "hcch";
const VERI = veriAyari(KAYNAK, manifestler)!;
const SOZLESMELER = VERI.sozlesmeler!;
const ADRES = "https://www.hcch.net/en/instruments/conventions/status-table/?cid=";
/** Bağlı sözleşmelerin hepsinde bundan çok devlet vardır; kısa tablo yarım sayfadır. */
const ASGARI_SATIR = 20;
const HUCRE_AZAMI = 200;

// --- tablo -----------------------------------------------------------------------------------------------------------

/** Tablonun bir satırı. Tarihler `YYYY-AA-GG`dir; okunamayan tarih sayfadaki yazımıyla kalır, boş hücre `null`dır. */
export type TarafSatiri = { devlet: string; imza: string | null; onay: string | null; onay_turu: string | null; yururluk: string | null; cekince: string | null };

const AYLAR = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** `26-VIII-1955` → `1955-08-26`; takvimde olmayan gün ve başka yazım `null`. */
export function laheyTarihi(s: string): string | null {
  const e = /^([0-9]{1,2})-([IVX]+)-([0-9]{4})$/.exec(s.trim());
  if (e === null) return null;
  const [gun, ay, yil] = [Number(e[1]), AYLAR.indexOf(e[2]!) + 1, Number(e[3])];
  return gunGecerliMi(yil, ay, gun) ? gunMetni(yil, ay, gun) : null;
}
const GUN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** Sayfanın kendi lejantı (`Type`), boşluksuz yazımla. */
const TURLER: Readonly<Record<string, string>> = {
  R: "onay",
  A: "katılım",
  "A*": "kabul gerektiren katılım",
  "A**": "itiraz edilen katılım",
  AEU: "Avrupa Birliği'nin katılımı",
  "AEU*": "Avrupa Birliği'nin katılımıyla bağlanan devlet",
  C: "devam",
  Su: "halefiyet",
  Den: "çekilme",
};
/** Yalnız 2005'ten sonraki sözleşmelerin lejantında olan türler: geçmedikleri tablonun metninde açıklanmazlar. */
const UYGUN_BULMA: Readonly<Record<string, string>> = { ApEU: "Avrupa Birliği'nin uygun bulması", "ApEU*": "Avrupa Birliği'nin uygun bulmasıyla bağlanan devlet" };
const BUTUN_TURLER: Readonly<Record<string, string>> = { ...TURLER, ...UYGUN_BULMA };
const IKILI_YURURLUK =
  "Bir devletin tabloda olması, sözleşmenin Türkiye ile onun arasında yürürlükte olduğunu tek başına göstermez: A* (kabul gerektiren katılım) ve A** (itiraz) yazan devlette kabul ve itirazları resmî sayfadan doğrulayın.";

type Tablo = { satirlar: TarafSatiri[]; ingilizceAd: string | null; guncelleme: string | null; yururluk: string | null; uyarilar: string[] };

/** Okunan sütunlar ve sayfalardaki yazımları. Birliğin de taraf olabildiği sözleşmelerde ilk sütun yıldızlı, onay sütunu `Ap`lidir; lejant onay sütununu `R/A/Su` diye yazar. */
const SUTUNLAR = {
  devlet: ["Contracting Party", "Contracting Party*"],
  imza: ["S"],
  onay: ["R/A/S", "R/A/Su", "R/A/Ap/Su"],
  tur: ["Type"],
  yururluk: ["EIF"],
  cekince: ["Res/D/N/DC"],
} as const;

/** Taraf tablosu; `sutunlar` `SUTUNLAR`ın sırasındadır. Bulunamazsa hata, sayfada karşılığı olmayan sütunların buradaki adını taşır (sayfanın yazısını değil). */
function tabloBul(html: string): NonNullable<ReturnType<typeof tabloSatirlari>> {
  const { imza, tur, yururluk, cekince } = SUTUNLAR;
  const oku = tabloOkuyucu(html);
  for (const devlet of SUTUNLAR.devlet)
    for (const onay of SUTUNLAR.onay) {
      const tablo = oku([devlet, ...imza, onay, ...tur, ...yururluk, ...cekince]);
      if (tablo !== null) return tablo;
    }
  const olmayan = Object.entries(SUTUNLAR).flatMap(([sutun, yazimlar]) => (yazimlar.some((y) => oku([y]) !== null) ? [] : [sutun]));
  // Hiçbir sütun okunamıyorsa tablo yoktur, yarımdır ya da satırı kaymıştır: sütun adı yanıltır.
  const belli = olmayan.length > 0 && olmayan.length < Object.keys(SUTUNLAR).length;
  throw new AdaptorHatasi("ayristirma_kaymasi", belli ? `sutun_yok: ${olmayan.join(", ")}` : "tablo_yok");
}

/** Sayfanın tablosu. Sayfa başka sözleşmeninse ya da tablo eksik okunuyorsa hata: hiçbir satırı verilmez. */
function tabloOku(html: string, sozlesme: VeriSozlesmesi): Tablo {
  const baslik = /<title>[^<]*#\s*([0-9]+)/i.exec(html);
  const ustBaslik = /<h2\b[^>]*>\s*([0-9]+)\s*:([^<]*)</i.exec(html);
  const nolar = [baslik, ustBaslik].flatMap((e) => (e === null ? [] : [Number(e[1])]));
  if (nolar.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "sozlesme_no_yok");
  if (nolar.some((no) => no !== sozlesme.no)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");

  const tablo = tabloBul(html);
  if (tablo.satirlar.length < ASGARI_SATIR) throw new AdaptorHatasi("ayristirma_kaymasi", "kisa_tablo");

  let okunamayan = false;
  const satirlar = tablo.satirlar.map((s): TarafSatiri => {
    const hucre = (i: number): string | null => kirp(tekSatir(s[tablo.sutunlar[i]!]!), HUCRE_AZAMI) || null;
    const gun = (i: number): string | null => {
      const ham = hucre(i);
      const okunan = ham === null ? null : laheyTarihi(ham);
      okunamayan ||= ham !== null && okunan === null;
      return okunan ?? ham;
    };
    const devlet = hucre(0);
    if (devlet === null) throw new AdaptorHatasi("ayristirma_kaymasi", "devlet_yok");
    return { devlet, imza: gun(1), onay: gun(2), onay_turu: hucre(3)?.replace(/\s/g, "") ?? null, yururluk: gun(4), cekince: hucre(5) };
  });
  // Ortasından kesilip düzgün kapanan tabloda Türkiye'nin satırı kalan yarıda olabilir.
  if (!satirlar.some(turkiyeMi) && !satirlar.some(sonrakiMi)) throw new AdaptorHatasi("ayristirma_kaymasi", "tablo_kesik");
  const sayfaGunu = (etiket: RegExp): string | null => laheyTarihi(etiket.exec(html)?.[1] ?? "");
  return {
    satirlar,
    ingilizceAd: tekSatir(htmlMetne(ustBaslik?.[2] ?? "")) || null,
    guncelleme: sayfaGunu(/Last update:\s*([0-9IVX-]+)/),
    yururluk: sayfaGunu(/Entry into force:\s*([0-9IVX-]+)/),
    uyarilar: okunamayan ? ["ayristirma_kaymasi_olasi"] : [],
  };
}

// --- Türkiye ---------------------------------------------------------------------------------------------------------

const isaretsiz = (s: TarafSatiri): string => s.devlet.normalize("NFD").replace(/\p{M}/gu, "");
/** `Türkiye`, `Turkey`, `The Republic of Türkiye`; `Turkmenistan` değil. */
const turkiyeMi = (s: TarafSatiri): boolean => /^(?:the )?(?:republic of )?turk(?:iye|ey)\b/i.test(isaretsiz(s));
/** Alfabede Türkiye'den sonra gelen devlet (Ukraine, Uruguay …): bağlı sözleşmelerin tablolarında vardır. */
const sonrakiMi = (s: TarafSatiri): boolean => /^[u-z]/i.test(isaretsiz(s));

/** `Res/D/N/DC` hücresi, tür ve maddeyle (`D,Res 6,26`): yalnız bildirim (`N`, `DC`) yazıyorsa çekince denmez. */
function cekinceNotu(cekince: string | null): string {
  if (cekince === null) return "";
  const turler = cekince.match(/\p{L}+/gu) ?? [];
  return `; ${turler.length > 0 && turler.every((t) => t === "N" || t === "DC") ? "bildirim" : "çekince ya da beyan"} var; metni resmî sayfada`;
}

function satirDurumu({ imza, onay, onay_turu, yururluk }: TarafSatiri, gun: string): string {
  if (onay_turu !== null && /den/i.test(onay_turu)) return "çekilme (denunciation) yazıyor: durumunu resmî sayfadan doğrulayın";
  if (onay_turu !== null && !Object.hasOwn(BUTUN_TURLER, onay_turu)) return `türü tanınmadı (${onay_turu}): durumunu resmî sayfadan doğrulayın`;
  if (yururluk !== null && !GUN.test(yururluk)) return `tarihi okunamadı (${yururluk}): durumunu resmî sayfadan doğrulayın`;
  if (yururluk !== null) return yururluk <= gun ? `taraf; ${yururluk} tarihinden beri yürürlükte` : `henüz yürürlükte değil; ${yururluk} tarihinde yürürlüğe girecek`;
  if (onay !== null) return `onaylandı ya da katılındı (${onay}), yürürlük tarihi yazmıyor: yürürlükte sayılmaz`;
  if (imza !== null) return `${imza} tarihinde imzalandı, yürürlükte değil`;
  return "satırı var ama tarih yazmıyor: durumunu resmî sayfadan doğrulayın";
}

/** Tam tablonun Türkiye satırları (`turkiyeler`) ne diyor? `gun`: bugün, `YYYY-AA-GG`. */
export function turkiyeDurumu(turkiyeler: readonly TarafSatiri[], gun: string): string {
  if (turkiyeler.length === 0) return "Türkiye bu tabloda yok: taraf ya da imzacı görünmüyor";
  return turkiyeler.map((s) => satirDurumu(s, gun) + cekinceNotu(s.cekince)).join(" / ");
}

// --- künye ve metin --------------------------------------------------------------------------------------------------

const turYaz = (tur: string): string => (Object.hasOwn(BUTUN_TURLER, tur) ? `${tur}: ${BUTUN_TURLER[tur]!}` : tur);

function ogeKur({ cid, no, ad, tarih }: VeriSozlesmesi, bilgi: Record<string, string | null>): ResmiVeri {
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${cid}`,
    kurum: "Lahey Devletler Özel Hukuku Konferansı (HCCH)",
    veri_turu: VERI.tur,
    tarih,
    baslik: `${no} sayılı Lahey Sözleşmesi (${tarih.slice(0, 4)}): ${ad}`,
    metin_durumu: "acilabilir",
    resmi_link: ADRES + cid,
    bilgi: Object.fromEntries(Object.entries({ sozlesme_no: String(no), ...bilgi }).filter(([, d]) => d !== null)),
  });
}

function tabloOgesi(sozlesme: VeriSozlesmesi, t: Tablo): ResmiVeri {
  const turkiyeler = t.satirlar.filter(turkiyeMi);
  const alan = (oku: (s: TarafSatiri) => string | null): string | null => turkiyeler.flatMap((s) => oku(s) ?? []).join(" / ") || null;
  return ogeKur(sozlesme, {
    turkiye: turkiyeDurumu(turkiyeler, bugun()),
    turkiye_imza: alan((s) => s.imza),
    turkiye_onay: alan((s) => (s.onay === null ? null : s.onay + (s.onay_turu === null ? "" : ` (${turYaz(s.onay_turu)})`))),
    turkiye_yururluk: alan((s) => s.yururluk),
    ikili_yururluk: IKILI_YURURLUK,
    ingilizce_ad: t.ingilizceAd,
    sozlesme_yururluk: t.yururluk,
    tablo_guncelleme: t.guncelleme,
  });
}

function metinYaz(oge: ResmiVeri, { satirlar, guncelleme }: Tablo): string {
  const satir = (s: TarafSatiri): string => [s.devlet, s.imza, s.onay, s.onay_turu, s.yururluk, s.cekince].map((h) => h ?? "–").join(" | ");
  const turkiye = String(oge.bilgi["turkiye"]);
  const turler = Object.keys(BUTUN_TURLER).filter((t) => Object.hasOwn(TURLER, t) || satirlar.some((s) => s.onay_turu === t));
  return [
    oge.baslik,
    turkiye.startsWith("Türkiye ") ? turkiye : `Türkiye: ${turkiye}`,
    `Taraf tablosu (${satirlar.length} satır${guncelleme === null ? "" : `, son güncelleme ${guncelleme}`}); devlet adları İngilizcedir, imzacı devletler de yazar`,
    `Tür: ${turler.map(turYaz).join("; ")}`,
    ["Devlet | İmza | Onay ya da katılım | Tür | Yürürlük | Çekince, beyan, bildirim", ...satirlar.map(satir)].join("\n"),
  ].join("\n\n");
}

// --- işlemler --------------------------------------------------------------------------------------------------------

function kimliktekiSozlesme(kimlik: unknown): VeriSozlesmesi {
  if (typeof kimlik !== "string" || !veriKimligiMi(VERI, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  return sozlesmeBul(SOZLESMELER, kimlik.slice(KAYNAK.length + 1));
}

async function tabloGetir(istemci: KaynakIstemcisi, sozlesme: VeriSozlesmesi, islem: string): Promise<{ bayt: Uint8Array; tablo: Tablo }> {
  const { bayt, metin } = await istemci.metinAl("GET", ADRES + sozlesme.cid, { islem, basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" } });
  return { bayt, tablo: tabloOku(metin, sozlesme) };
}

const ORTAK_SOZLER = "Lahey Sözleşmesi Hague Convention HCCH Türkiye taraf ülke devlet hangi imza onay katılım yürürlük çekince";

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (govde["kimlik"] !== undefined) {
    const sozlesme = kimliktekiSozlesme(govde["kimlik"]);
    const { tablo } = await tabloGetir(istemci, sozlesme, "ara");
    return AramaSonucu.parse({ ogeler: [tabloOgesi(sozlesme, tablo)], toplam: 1, uyarilar: tablo.uyarilar });
  }
  const uyan = sozlesmelerde(SOZLESMELER, ORTAK_SOZLER, govde);
  return AramaSonucu.parse({ ogeler: uyan.map((s) => ogeKur(s, { turkiye: "tablo okunmadı: kimlik ile açın" })), toplam: uyan.length, uyarilar: [] });
}

async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const sozlesme = kimliktekiSozlesme(govde["kimlik"]);
  const { bayt, tablo } = await tabloGetir(istemci, sozlesme, "getir");
  const kunye = tabloOgesi(sozlesme, tablo);
  return { ...(await belgeKur(bayt, "text/html", metinYaz(kunye, tablo))), kunye, ham_b64: null, uyarilar: tablo.uyarilar };
}

export const hcchAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara, getir }, kanaryaAlanlari: () => ["tarih", "baslik"] };
