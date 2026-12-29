// `resmi_veri` aracının kaynakları (Tur 18): manifestinde `veri` bloğu olan kayıtlar. Araç, önbellek ve uyarlayıcı kimliği ve notları AYNI yerden alsın diye tek yerdedir. Saf modül: ağ, KV ve manifest yok.

import { bozukHarfSayisi } from "../kaynak/bozuk-kodlama";
import type { ResmiVeri, Sonuc, VeriTuru } from "../tipler";

/** Taraf tablosu okunan bir sözleşme: `cid` sitenin adresindeki numara (`24`, `IV-11-b`), `no` sözleşmenin kendi numarası, `resmi_ad` sayfanın yazdığı ad (yalnız sayfanın adı da denetleniyorsa). */
export type VeriSozlesmesi = { cid: number | string; no: number; ad: string; tarih: string; sozler: string; resmi_ad?: string | null };

/** Manifestin `veri` bloğu. Aynı alanlar `kaynak-manifest.schema.json` (`VeriAyari`) ve `manifest.py`dedir; biçimi ve alanlar arası kuralları orada denetlenir. */
export type VeriAyari = {
  tur: VeriTuru;
  /** Araç açıklamasında kaynağın yanında yazan ne taşıdığı (en çok 160 karakter). */
  tanim: string;
  /** Öge kimliğinin kalıbı: `^<kaynak>:` ile başlar, `$` ile biter. */
  kimlik: string;
  /** Hata iletisindeki örnek kimlik. */
  ornek: string;
  /** `zorunlu`: kaynağın listesi yoktur, sorgusuz çağrıda istek atılmaz. */
  sorgu: "zorunlu" | "istege_bagli";
  /** Kaynağın istediği atıf; her yanıta yazılır. */
  atif: string | null;
  /** Yalnız taraf tablosu okunan sözleşme kaynağında. */
  sozlesmeler?: VeriSozlesmesi[] | null;
};

type Kayitlar = { kaynaklar: Record<string, unknown> };

/** Kaynağın `veri` bloğu; kayıt ya da blok yoksa `null`. Etkin olmayan kaynağınki de döner. */
export function veriAyari(kaynak: string, { kaynaklar }: Kayitlar): VeriAyari | null {
  return Object.hasOwn(kaynaklar, kaynak) ? ((kaynaklar[kaynak] as { veri?: VeriAyari | null }).veri ?? null) : null;
}

/** Aracın okuyabildiği kaynaklar: `veri` bloğu olan ve etkin. */
export function veriKaynaklari(m: Kayitlar): string[] {
  return Object.keys(m.kaynaklar).filter((kaynak) => veriAyari(kaynak, m) !== null && (m.kaynaklar[kaynak] as { durum?: string }).durum === "aktif");
}

/** Kimliğin öneki (`hcch:24`) etkin bir veri kaynağınınsa o kaynak, değilse `null`: başka aracın iletisi `resmi_veri`yi göstersin. */
export function kimligininVeriKaynagi(kimlik: string, m: Kayitlar): string | null {
  const g = kimlik.trim();
  return veriKaynaklari(m).find((kaynak) => g.startsWith(`${kaynak}:`)) ?? null;
}

/** Kimlik kaynağın kalıbına uyuyor mu? */
export const veriKimligiMi = (ayar: VeriAyari, kimlik: string): boolean => new RegExp(ayar.kimlik).test(kimlik);

/** Girdideki kimlik, önekiyle (`24` → `ornek:24`); kaynağın biçiminde değilse (başka kaynağın kimliği) `null`. */
export function veriKimligiCoz(kaynak: string, ayar: VeriAyari, girdi: string): string | null {
  const g = girdi.trim();
  const kimlik = g.startsWith(`${kaynak}:`) ? g : `${kaynak}:${g}`;
  return veriKimligiMi(ayar, kimlik) ? kimlik : null;
}

const TUR_NOTU: Readonly<Record<VeriTuru, string>> = {
  istatistik: "Hukuki dayanak değildir; istatistik verisidir.",
  acik_veri: "Hukuki dayanak değildir; açık veri kümesidir.",
  meclis_karari: "Hukuki dayanak değildir; meclis kararı verisidir. Yürürlükteki hâlini belediyeden doğrulayın.",
  uluslararasi_belge: "Hukuki dayanak değildir, bilgi için kopyadır; usulünce yürürlüğe konmuş antlaşmanın kendisi bağlayıcıdır (Anayasa m. 90). Onayını Resmî Gazete'den doğrulayın.",
  sicil_kaydi: "Hukuki dayanak değildir; sicil kaydı verisidir. Güncel kaydı kurumdan doğrulayın.",
  yayin: "Hukuki dayanak değildir; kütüphane yayınıdır.",
};
/** AB mevzuatının ve ABAD kararlarının kaynağı: kanun ve karar okuyan araçlarda yoktur, açıklama burada olduğunu yazar. */
export const AB_HUKUKU = "cellar";

/** Her satırı tek sayfada duran kaynaklar → resmî sayfaları: uyarlayıcı satırların hepsini verir (liste tek kayıt olarak saklanır), süzmek ve yirmişer vermek aracındır. */
export const BUTUN_LISTE: Readonly<Record<string, string>> = { tufe: "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari" };
/** `bilgi` alanı: on iki aylık ortalamanın neden hesaplanmadığı; yanıtın notlarında da yazar. */
export const ORTALAMA_NOTU = "on_iki_aylik_ortalama_notu";

/** Türünün notu yanlış ya da eksik kalan kaynağın kendi notu. AB işlemi ile yabancı mahkeme kararı Türkiye'nin onayladığı bir antlaşma değildir: Resmî Gazete'de onayı aranmaz. AB arşivinde antlaşmanın yanında Ortaklık Konseyi kararı ve ilerleme raporu da vardır. */
const KAYNAK_NOTU: Readonly<Record<string, string>> = {
  ab_baskanligi:
    `${TUR_NOTU.uluslararasi_belge} Ortaklık Konseyi kararının yürürlüğünü ayrıca araştırın; ilerleme raporu bağlayıcı değildir.`,
  [AB_HUKUKU]:
    "Hukuki dayanak değildir: Türkiye AB üyesi değildir, AB mevzuatı ve ABAD kararı Türkiye'de kendiliğinden bağlayıcı değildir. Türkiye'nin taraf olduğu antlaşmayı Resmî Gazete'den doğrulayın, ortaklık kararının yürürlüğünü ayrıca araştırın. Aslı EUR-Lex'tedir.",
  tufe:
    "Hukuki dayanak oran değil TBK m.344'tür (mevzuat_getir, tr://kanun/6098/m344): konut ve çatılı işyeri kirasında yenilenen dönemin anlaşması on iki aylık ortalamalara göre değişimi aşamaz, yıllık oran tavan değildir; beş yıldan uzun ya da beş yıldan sonra yenilenen sözleşme ile yabancı parayla kira aynı maddede ayrı kurala bağlıdır. Satırdaki ay verinin ayıdır, bilgi.kira_ayi basında anıldığı ayı yazar. Ortalama hesaplanmıştır: son hanesi 0,01 oynayabilir, bağlayıcı oran TÜİK bültenindedir.",
  clout:
    "Hukuki dayanak değildir: yabancı mahkeme ve hakem kararlarının listesidir, Türkiye'de bağlayıcı değildir. Türkiye'nin taraf olduğu Viyana Satım Sözleşmesi'nin (CISG) metni ayrıdır, onu Resmî Gazete'den doğrulayın.",
};
/** Türü bilinmeyen (tanınmayan, kapalı) kaynağın yanıtındaki not. */
export const GENEL_VERI_NOTU = "Hukuki dayanak değildir; bu araç yalnız resmî veri verir.";

/** `bilgi` alanları: gün bilinmediğinde `tarih` boş kalır, bilinen buradadır. */
export const YAYIN_YILI = "yayin_yili";
/** Kaydın yazdığı, ama yayın günü olduğu doğrulanmayan gün. */
export const KAYITTAKI_TARIH = "kayittaki_tarih";

/** `bilgi` alanı: verilen metnin ne olduğu ya da neden verilmediği; yanıtın notlarına da yazılır. */
export const METIN_NOTU = "metin_notu";

/** `bilgi` alanı: okunan birleştirilmiş AB metninin CELEX'i; ilk yayımlanan metin okunduysa yoktur. */
export const BIRLESTIRILMIS_SURUM = "birlestirilmis_surum";
/** `bilgi` alanı: daha yeni olduğu hâlde metni okunamayan birleştirilmiş sürümün CELEX'i. */
export const DAHA_YENI_SURUM = "daha_yeni_surum";
/** `bilgi.yururluk`un yürürlükten kalkmış işlemdeki başı. */
export const YURURLUKTE_DEGIL = "künyeye göre yürürlükte değil";

/** AB işleminin uyarıları: yürürlükten kalkmış; `metinli`: verilen, ilk yayımlanan metin ya da en yeni olmayan birleştirilmiş sürüm. */
export const abUyarilari = ({ bilgi }: ResmiVeri, metinli: boolean): string[] => [
  ...(bilgi["yururluk"]?.startsWith(YURURLUKTE_DEGIL) === true ? ["mulga_mevzuat"] : []),
  ...(metinli && (bilgi[BIRLESTIRILMIS_SURUM] === undefined || bilgi[DAHA_YENI_SURUM] !== undefined) ? ["metin_eski_olabilir"] : []),
];

/** Kaynağın her yanıtına (liste, belge, boş sonuç, hata) yazılan notlar: kendi notu ya da türünün notu, istediği atıf, verilen ögelerden kaçının tarihi listede yazmıyor (belgenin içinde yazabilir), kaçının yalnız yılı yazıyor ve hangisinin numarası çelişkili. */
export function sabitNotlar(kaynak: string, ayar: VeriAyari, ogeler: readonly Sonuc[]): string[] {
  const gunsuz = ogeler.flatMap((o) => (o.tip === "resmi_veri" && o.tarih === null ? [o.bilgi] : []));
  const yilli = gunsuz.filter((b) => b[YAYIN_YILI] !== undefined).length;
  // Aylık veride ayın günü yoktur: «tarihi yazmıyor» notu yersizdir (`bilgi.ay`).
  const tarihsiz = gunsuz.filter((b) => b[YAYIN_YILI] === undefined && b[KAYITTAKI_TARIH] === undefined && b["ay"] === undefined).length;
  const hesapsiz = gunsuz.filter((b) => b[ORTALAMA_NOTU] !== undefined);
  const hesapNotu = hesapsiz.length === 0 ? [] : [`${hesapsiz.length} ayın on iki aylık ortalaması hesaplanmadı: ${hesapsiz[0]!["ay"]}: ${hesapsiz[0]![ORTALAMA_NOTU]}${hesapsiz.length === 1 ? "" : `; öbürlerininki bilgi.${ORTALAMA_NOTU} alanında`}`];
  const celiskili = numarasiCeliskili(ogeler).map((o) => `${o.kimlik}: başlık ${numaralar(o.baslik, SAYILI)[0]!.yazilan}, dosya adı ${o.bilgi[DOSYA_NUMARASI]} numarasını yazıyor; hangisi olduğunu belgeden doğrulayın`);
  return [KAYNAK_NOTU[kaynak] ?? TUR_NOTU[ayar.tur], ...(ayar.atif === null ? [] : [`Atıf: ${ayar.atif}`]), ...(tarihsiz === 0 ? [] : [`${tarihsiz} ögenin tarihi kaynağın listesinde yazmıyor; belgeye bakın`]), ...(yilli === 0 ? [] : [`${yilli} ögenin yayın günü bilinmiyor, yılı bilgi.${YAYIN_YILI} alanında`]), ...hesapNotu, ...celiskili];
}

/** Belgenin kendi numarasının arandığı yer: ilerideki numara anılan başka bir belgenindir. */
const BELGE_BASI = 600;
const SAYI = "([0-9]{1,3})\\s{0,2}/\\s{0,2}((?:19|20)?[0-9]{2})(?![0-9/])";
/** `1/80 sayılı`. `1/95 sayılı Ortaklık Konseyi Kararını değiştiren` anılan başka karardır. */
const SAYILI = new RegExp(`(?<![0-9/])${SAYI}\\s{1,3}say[ıiİ]l[ıiİ](?!\\s{1,3}(?:\\p{L}{1,20}\\s{1,3}){0,3}karar[ıiIİ]n)`, "giu");
/** `Decision No 1/2001`: İngilizce belge numarayı böyle yazar. */
const NO = new RegExp(`(?<!\\p{L})no[.:]{0,2}\\s{0,2}${SAYI}`, "giu");
/** Yılı iki haneyle: `1/2000` ile `1/00` aynı numaradır. */
const anahtar = (sayi: string, yil: string): string => `${Number(sayi)}/${yil.slice(-2)}`;
const numaralar = (metin: string, kalip: RegExp): { yazilan: string; anahtar: string }[] => Array.from(metin.matchAll(kalip), (e) => ({ yazilan: `${e[1]}/${e[2]}`, anahtar: anahtar(e[1]!, e[2]!) }));

/** `bilgi` alanı: dosya adındaki numara, yalnız başlıktakinden ayrıysa. */
export const DOSYA_NUMARASI = "dosya_adindaki_numara";
/** Dosya adındaki numara; başlık numara yazmıyorsa ya da aynısını yazıyorsa `null`. */
export function ayriNumara(baslik: string, sayi: string, yil: string): string | null {
  const [yazilan] = numaralar(baslik, SAYILI);
  return yazilan === undefined || yazilan.anahtar === anahtar(sayi, yil) ? null : `${Number(sayi)}/${yil}`;
}

/** Meclis kararının `bilgi.ozet` değeri: özet kişi adı taşıyabildiği için uyarlayıcı onu hiç vermedi. */
export const OZET_GIZLI = "verilmiyor: kişi adı geçebilir";
/** Aynı alan, hiçbir kararın özeti verilmezken. */
export const OZET_KAPALI = "verilmiyor";

/** Hangi numaranın doğru olduğu bilinmeyen öge ya da belgenin uyarısı. */
export const NUMARA_UYARISI = "kimlik_dogrulanamadi";
/** Metninde okunamayan karakter kalan belgenin uyarısı. */
export const HARF_UYARISI = "ayristirma_kaymasi_olasi";
/** Başlığı ile dosya adı ayrı numara yazan ögeler. */
export const numarasiCeliskili = (ogeler: readonly Sonuc[]): ResmiVeri[] => ogeler.filter((o): o is ResmiVeri => o.tip === "resmi_veri" && o.bilgi[DOSYA_NUMARASI] !== undefined);

/** Belgenin metninden anlaşılan kuşkular: okunamayan harf (`okunamayan`: uyarlayıcı bildirdi) ve başlıktakinden başka numara. Metin yine verilir; uyarı yanıtı «dikkatle» yapar. */
export function belgeKuskulari(kunye: Sonuc | null, metin: string, okunamayan: boolean): { not: string; uyari: string }[] {
  const oge = kunye?.tip === "resmi_veri" ? kunye : null;
  const [beklenen] = numaralar(oge?.baslik ?? "", SAYILI);
  const bas = metin.slice(0, BELGE_BASI);
  const yazanlar = [...numaralar(bas, SAYILI), ...numaralar(bas, NO)];
  const baska = beklenen === undefined || yazanlar.some((n) => n.anahtar === beklenen.anahtar) ? undefined : yazanlar[0];
  const dosyadaki = numaralar(`${oge?.bilgi[DOSYA_NUMARASI] ?? ""} sayılı`, SAYILI)[0]?.anahtar;
  const numaraNotu = (yazan: string): string =>
    yazanlar.some((n) => n.anahtar === dosyadaki)
      ? `belgenin başı da ${oge!.bilgi[DOSYA_NUMARASI]} numarasını yazıyor: başlıktaki ${beklenen!.yazilan} yanlış olabilir`
      : `başlık ${beklenen!.yazilan}, belgenin başı ${yazan} numarasını yazıyor: metin başka bir belgenin olabilir, resmî bağlantıdan doğrulayın`;
  return [
    ...(!okunamayan && bozukHarfSayisi(metin) === 0 ? [] : [{ not: "belgenin bazı harfleri okunamadı; alıntıyı resmî belgeden doğrulayın", uyari: HARF_UYARISI }]),
    ...(baska === undefined ? [] : [{ not: numaraNotu(baska.yazilan), uyari: NUMARA_UYARISI }]),
  ];
}
