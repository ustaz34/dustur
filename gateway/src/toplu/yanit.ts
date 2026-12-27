// Koşan işlerden `toplu_sorgu` yanıtı: önce satırlar sığdırılır, sonra özetler çıkarılır, en son döküm yazılır; döküm yanıtta kalanı anlatır. Saftır; ağ, D1 ve saat yoktur.
//
// Yer: `dokum`a her zaman 4.000 karakter ayrılır, `kalanlar` hiç kesilmez (en çok 8.000). Satırlar kalan yere `kisalt` ile sığar. Satırı düşen iş yapılamamış sayılır ve `kalanlar`a girer; `kalanlar` uzadığı için
// hesap yinelenir.

import { GIZLILIK_NOTU, METIN_KAPALI_NOTU, SPK_GIZLILIK_NOTU } from "../araclar/bulten-getir";
import { ZARF_AZAMI_KARAKTER, type TopluSorguGirdisi } from "../araclar/toplu-sorgu";
import { OKUMA_KOTASI_UYARISI } from "../arsiv/okuma-kotasi";
import { UYUSMAZLIK_AD_NOTU, UYUSMAZLIK_ESLESME_NOTU, UYUSMAZLIK_METIN_NOTU } from "../federasyon";
import { istanbulZamani, type Sebep } from "../tipler";
import { AGENT_ACTION_HINTLERI, ajanIpucu, kapsamNotu, Zarf, type AjanIpucu, type BelgeGorunumu } from "../zarf";
import { kalanlariKur, type AdayAramasi } from "./coz";
import { DOKUM_AZAMI, dokumYaz } from "./dokum";
import { isTuru, type Hukum, type IsOzeti, type IsSatiri, type IsTuru, type Kosu, type Neden, type TopluArac } from "./is";
import { kes, kisalt, NOT_KISA } from "./kisalt";

/** Bir işin sonu. `satir`: yalnız koşan işte; `belge_sirasi` alanları burada doldurulur, metinler `belge` ve `adayBelge`dedir. */
export type BitenIs = Pick<IsOzeti, "ad" | "neden" | "aciklama" | "ayni" | "adayNeden" | "esasDenetlenemedi" | "yalnizArsiv" | "toplamAltSinir" | "nedenHali" | "kapsam" | "metinsiz"> & {
  arac: TopluArac;
  kosu: Kosu;
  hukum: Hukum | null;
  satir: IsSatiri | null;
  belge: BelgeGorunumu | null;
  adayBelge: BelgeGorunumu | null;
  /** Atfın bitmeyen aday araması. */
  kalanAday: AdayAramasi | null;
};

/** Çağrının bütün koşusu. `zarflar`: tekli araçların yanıtları; uyarılar, kaynak durumları ve ipucu onlardan toplanır. `notlar`: tek bir işe ait olmayan notlar. `sonGun`: Yargıtay arşivinin son günü (`dokumYaz`). */
export type Kosulanlar = { isler: BitenIs[]; zarflar: Zarf[]; notlar: string[]; sonGun?: string | null };

/** Satırı olmayan iş: yapılamadı ya da geçersiz. */
export const kosmayan = (ad: string, arac: TopluArac, neden: Neden, aciklama: string | null = null): BitenIs => ({
  ad,
  arac,
  kosu: aciklama === null ? "yapilamadi" : "gecersiz",
  neden,
  aciklama,
  ayni: null,
  hukum: null,
  adayNeden: null,
  esasDenetlenemedi: false,
  yalnizArsiv: null,
  toplamAltSinir: false,
  satir: null,
  belge: null,
  adayBelge: null,
  kalanAday: null,
});

export const bosSatir = (ad: string, arac: TopluArac, kosu: "tam" | "yarim", neden: Neden | null): IsSatiri => ({
  tip: "toplu_is",
  ad,
  arac,
  kosu,
  neden,
  ayni: null,
  durum: null,
  uyari: [],
  notlar: [],
  dogrulama: null,
  kayitlar: [],
  gosterilen: 0,
  toplam: null,
  adaylar: null,
  belge_sirasi: null,
});

/** Aynı araç ve girdiyle koşan işin ikincisi: sonucu yinelemez, aslıyla aynı biçimde bitmiş sayılır. */
export function ayniIs(ad: string, asil: BitenIs): BitenIs {
  const { arac, kosu, neden, aciklama, nedenHali = null } = asil;
  return { ...kosmayan(ad, arac, neden ?? "ic_hata", aciklama), kosu, neden, nedenHali, ayni: asil.ad, satir: kosu === "tam" || kosu === "yarim" ? { ...bosSatir(ad, arac, kosu, neden), ayni: asil.ad } : null };
}

const boy = (v: unknown): number => JSON.stringify(v).length;
const icerikli = (s: IsSatiri): boolean => s.dogrulama !== null || s.kayitlar.length > 0 || s.belge_sirasi !== null;
/** Yeniden gönderilecek iş. Kaynağın yanıt verip kayıt vermediği iş yarımdır ama `kalanlar`a girmez: aynı girdi aynı yanıtı alır, iş hiç bitmezdi. */
const kalir = (i: Pick<BitenIs, "kosu" | "neden">): boolean => i.kosu === "yapilamadi" || (i.kosu === "yarim" && i.neden !== "kayit_gelmedi");

const adlari = (liste: readonly { ad: string }[] | undefined): string[] => (liste ?? []).map((o) => o.ad);

/** İşlerin kaynak durumları, kaynak başına bir satır: bir işte erişilemeyen kaynak öbüründe yanıt verdiyse de erişilememiş yazılır. Sayılar farklı işlerindir, yazılmaz. */
function kaynakDurumlari(zarflar: readonly Zarf[]): Zarf["kaynaklar_durumu"] {
  const durumlar = new Map<string, Zarf["kaynaklar_durumu"][number]>();
  for (const { kaynak, durum, sebep } of zarflar.flatMap((z) => z.kaynaklar_durumu)) {
    if (durumlar.get(kaynak)?.durum !== "erisilemedi") durumlar.set(kaynak, { kaynak, durum, sebep: sebep ?? null, toplam: null });
  }
  return [...durumlar.values()];
}

/** Hiçbir işin yanıtı sebep taşımıyorsa zarfın sebebi işin nedeninden gelir. */
const NEDEN_SEBEBI: Readonly<Record<Neden, Sebep>> = {
  istek_payi: "hiz_siniri",
  sure: "zaman_asimi",
  hiz_siniri: "hiz_siniri",
  kaynak_hizi: "hiz_siniri",
  kaynak_engeli: "baglanti_kesildi",
  kapi_hatasi: "ayristirma",
  okuma_payi: "hiz_siniri",
  yer_yok: "hiz_siniri",
  girdi_hatasi: "ayristirma",
  ic_hata: "ayristirma",
  kayit_gelmedi: "indeks_yok",
};

/** `AGENT_ACTION_HINTLERI` ihtiyat sırasındadır: sonra gelen daha temkinlidir (`ipucu_sirasi` testi). */
const enTemkinli = (ipuclari: readonly AjanIpucu[]): AjanIpucu => ipuclari.reduce((a, b) => (AGENT_ACTION_HINTLERI.indexOf(b) > AGENT_ACTION_HINTLERI.indexOf(a) ? b : a));

/**
 * Kurumun kişisel veri notu (Reklam Kurulu, SPK, Uyuşmazlık Mahkemesi) çağrının notlarında bir kez yazar, satırlarda yazmaz (`diz`): satırda kalsaydı yanıt kısalınca öbür notlarla düşerdi. Koşul, işin yanıtında
 * notun bulunmasıdır: Reklam'ın her yanıtındadır (`gizlilikUyarisi`), Uyuşmazlık'ın karar taşıyan her yanıtındadır; ikisinde de metnin açık ya da kapalı oluşuna göre değişir.
 */
const GIZLILIK_NOTLARI: readonly string[] = [GIZLILIK_NOTU, METIN_KAPALI_NOTU, SPK_GIZLILIK_NOTU, UYUSMAZLIK_AD_NOTU, UYUSMAZLIK_METIN_NOTU, UYUSMAZLIK_ESLESME_NOTU];
const gizlilikNotlari = (zarflar: readonly Zarf[]): string[] => GIZLILIK_NOTLARI.filter((not) => zarflar.some((z) => z.sorgu_yorumu.notlar.includes(not)));

type Taslak = Omit<Zarf, "dokum">;

/** Dökümsüz zarf. `eksik`: bitmemiş ya da geçersiz iş var. */
function taslakKur(g: TopluSorguGirdisi, { isler, zarflar, notlar }: Kosulanlar, o: { satirlar: IsSatiri[]; belgeler: BelgeGorunumu[]; eksik: boolean; kirpildi: boolean; simdi: number }): Taslak {
  const kaynaklarDurumu = kaynakDurumlari(zarflar);
  const icerikVar = o.satirlar.some(icerikli);
  const durum = icerikVar ? ("sonuc_var" as const) : isler.every((i) => i.kosu === "tam") ? ("sonuc_yok" as const) : ("kaynak_erisilemedi" as const);
  const ilkNeden = isler.find((i) => i.kosu !== "tam")?.neden ?? "ic_hata";
  const uyari = [...new Set([...(o.eksik ? ["toplu_eksik"] : []), ...(o.kirpildi ? ["yanit_kirpildi"] : []), ...zarflar.flatMap((z) => z.uyari)])];
  const kapsam = kapsamNotu(zarflar.map((z) => z.kapsam_notu));
  // Yanlış kanun adını tekli araç söylemez, hükümden öğrenilir (`ihtiyat`): dökümün «notu okunmadan kullanılmaz» dediği yanıtın ipucu da öyle demelidir.
  const kuskulu = isler.some((i) => i.hukum !== null && i.hukum !== "tuttu");
  return {
    durum,
    sebep: durum === "kaynak_erisilemedi" ? (zarflar.find((z) => z.sebep !== null)?.sebep ?? kaynaklarDurumu.find((k) => k.durum === "erisilemedi")?.sebep ?? NEDEN_SEBEBI[ilkNeden]) : null,
    uyari,
    kaynak: kaynaklarDurumu.map((k) => k.kaynak).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu: { atiflar: adlari(g.atiflar), aramalar: adlari(g.aramalar), belgeler: adlari(g.belgeler) },
    sorgu_yorumu: { terimler: null, maddeler: null, notlar: [...new Set([...notlar, ...gizlilikNotlari(zarflar)])] },
    toplam: null, // farklı işlerin sayıları toplanmaz
    kapsam_notu: kapsam,
    sonuclar: icerikVar ? o.satirlar : [], // içeriksiz zarfta satır bulunamaz (sözleşme); işleri döküm anlatır
    belgeler: o.belgeler,
    agent_action_hint: enTemkinli([kuskulu ? "proceed_with_caveat" : "auto_proceed", ajanIpucu({ durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: kapsam }), ...zarflar.map((z) => z.agent_action_hint)]),
    olcum_zamani: istanbulZamani(o.simdi),
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    kalanlar: kalanlariKur(g, {
      adlar: new Set(isler.filter(kalir).map((i) => i.ad)),
      adayAramalari: isler.flatMap((i) => i.kalanAday ?? []), // kendisi yeniden koşacak atıfta boştur (`kosmayan`): adayı onunla yeniden aranır
    }),
  };
}

/** `dokum` alanının yazımı ve ölçülmeyen küçük farklar (durum adı, ipucu). */
const OLCU_PAYI = 200;

/** İçeriksiz yanıtın notları önce buna, sonra `NOT_KISA`ya iner. */
const NOT_ORTA = 300;

/** Satırları ve metinleri dizer: metin, satırıyla birlikte durur ya da birlikte gider. İki atfın aynı adayı tek metindir. */
function diz(isler: readonly BitenIs[]): { satirlar: IsSatiri[]; belgeler: BelgeGorunumu[] } {
  const belgeler: BelgeGorunumu[] = [];
  const sirasi = (b: BelgeGorunumu | null): number | null => {
    if (b === null) return null;
    if (!belgeler.includes(b)) belgeler.push(b);
    return belgeler.indexOf(b);
  };
  const satirlar = isler.flatMap(({ satir, belge, adayBelge }) =>
    satir === null ? [] : [{ ...satir, notlar: satir.notlar.filter((n) => !GIZLILIK_NOTLARI.includes(n)), belge_sirasi: sirasi(belge), adaylar: satir.adaylar === null ? null : { ...satir.adaylar, belge_sirasi: sirasi(adayBelge) } }],
  );
  return { satirlar, belgeler };
}

/** Bültenlerde aranan konuların kapsam notları: kısalan yanıtta satırdan düşmez (`kisalt`). */
const kapsamNotlari = (isler: readonly BitenIs[]): ReadonlyMap<string, string> => new Map(isler.flatMap(({ ad, kapsam }) => (kapsam == null ? [] : [[ad, kapsam.not] as const])));

/** Satırlar dışındaki her şeyden sonra satırlara kalan yer. */
function satirYeri(g: TopluSorguGirdisi, k: Kosulanlar, belgeler: BelgeGorunumu[], simdi: number): number {
  const taslak = taslakKur(g, k, { satirlar: [], belgeler, eksik: true, kirpildi: true, simdi });
  return ZARF_AZAMI_KARAKTER - DOKUM_AZAMI - OLCU_PAYI - boy(taslak);
}

/** Bekleyen belgelerin metnine kalan yer; bekleyenlerin `kalanlar`daki yeri ve satırların yanıtta tutacağı yer düşülür: kendi başına sığmayan satırlar zaten kısalacaktır. Satırı düşecek iş varsa yer yoktur. */
export function belgeYeri(g: TopluSorguGirdisi, k: Kosulanlar, bekleyenler: readonly string[], simdi: number): number {
  const isler = [...k.isler, ...bekleyenler.map((ad) => kosmayan(ad, "karar_getir", "yer_yok"))];
  const { satirlar, belgeler } = diz(isler);
  const yer = satirYeri(g, { ...k, isler }, belgeler, simdi);
  const { isler: sigan, dusen } = kisalt(satirlar, yer, kapsamNotlari(isler));
  return dusen.length > 0 ? 0 : yer - boy(sigan);
}

const adayEksik = (i: BitenIs): boolean => i.satir?.adaylar != null && i.satir.adaylar.arama !== "tam";

/**
 * İçeriksiz yanıtın iş notları: satır yazılamadığı için (sözleşme) başında işin adıyla zarfın notlarına geçer, tekli aracın «0 sonuç yokluğu göstermez» sözü kaybolmaz. Aynı notu taşıyan işler tek satırdadır.
 * Sığmazsa notlar kısalır, yetmezse işlerin sondaki notları düşer: her işin ilk notu en son gider. `kisalan`: notu eksik kalan işler.
 */
function isNotlari(satirlar: readonly IsSatiri[], azami: number): { notlar: string[]; kisalan: string[] } {
  const gruplar = new Map<string, { not: string; adlar: string[]; sira: number }>();
  for (const { ad, notlar } of satirlar) {
    for (const [sira, not] of [...new Set(notlar)].entries()) {
      const grup = gruplar.get(not);
      if (grup === undefined) gruplar.set(not, { not, adlar: [ad], sira });
      else grup.adlar.push(ad);
    }
  }
  const hepsi = [...gruplar.values()];
  let kalan = hepsi;
  let azamiNot = Infinity;
  const yaz = (): string[] => kalan.map(({ not, adlar }) => `${adlar.join(", ")}: ${kes(not, azamiNot)}`);
  for (const n of [NOT_ORTA, NOT_KISA]) if (boy(yaz()) > azami) azamiNot = n;
  while (kalan.length > 0 && boy(yaz()) > azami) {
    const son = kalan.reduce((a, b) => (b.sira >= a.sira ? b : a));
    kalan = kalan.filter((x) => x !== son);
  }
  return { notlar: yaz(), kisalan: hepsi.filter((x) => !kalan.includes(x) || x.not.length > azamiNot).flatMap((x) => x.adlar) };
}

function ozetle(i: BitenIs, satir: IsSatiri | undefined, kirpilan: readonly string[]): IsOzeti {
  const { ad, arac, kosu, neden, aciklama, ayni, hukum, adayNeden, esasDenetlenemedi, yalnizArsiv, toplamAltSinir, nedenHali = null, kapsam = null, metinsiz = null } = i;
  const uyari = satir?.uyari ?? [];
  return {
    ad,
    arac,
    kosu,
    neden,
    aciklama,
    ayni,
    bos: satir !== undefined && !icerikli(satir),
    gosterilen: satir?.gosterilen ?? 0,
    toplam: satir?.toplam ?? null,
    toplamAltSinir,
    uyari,
    hukum,
    adayVar: (satir?.adaylar?.kayitlar.length ?? 0) > 0,
    ...(satir?.adaylar == null ? {} : { adayArama: satir.adaylar.arama, adayNeden: adayNeden ?? null }),
    esasDenetlenemedi,
    yalnizArsiv,
    nedenHali,
    kapsam,
    metinsiz,
    arsivAtlandi: uyari.includes(OKUMA_KOTASI_UYARISI),
    kirpildi: kirpilan.includes(ad) || (i.belge?.devam_imleci ?? null) !== null,
    kayitKimlikleri: (satir?.kayitlar ?? []).map((k) => k.kimlik),
  };
}

/** Bu turda düşecek işler. `kisalt` metinlerin yerini bilmez: düşen satırın metni de gidince yer açılır. Aday metinli atıf düşüyorsa önce aramalar, sonra sondaki iş tek tek düşer ve yer yeniden hesaplanır. */
function simdiDusen(isler: readonly BitenIs[], dusen: readonly string[]): readonly string[] {
  const dusenler = isler.filter((i) => dusen.includes(i.ad));
  if (dusenler.every((i) => i.adayBelge === null)) return dusen;
  const turu = (tur: IsTuru): string[] => dusenler.filter((i) => isTuru(i.arac) === tur).map((i) => i.ad);
  const aramalar = turu("arama");
  return aramalar.length > 0 ? aramalar : [...turu("belge"), ...turu("atif")].slice(-1);
}

/** `isler`in metinleri ve sığan satırları. */
function sigdir(g: TopluSorguGirdisi, k: Kosulanlar, simdi: number) {
  const { satirlar, belgeler } = diz(k.isler);
  const yer = satirYeri(g, k, belgeler, simdi);
  if (satirlar.some(icerikli)) return { belgeler, notlar: [], ...kisalt(satirlar, yer, kapsamNotlari(k.isler)) };
  const { notlar, kisalan } = isNotlari(satirlar, yer);
  return { belgeler, notlar, isler: satirlar, kirpilan: kisalan, dusen: [] };
}

/** Bütün işleri bitmiş çağrının yanıtı. */
export function yanitiKur(g: TopluSorguGirdisi, k: Kosulanlar, simdi: number): Zarf {
  let { isler } = k;
  for (;;) {
    const { belgeler, notlar, isler: sigan, kirpilan, dusen } = sigdir(g, { ...k, isler }, simdi);
    if (dusen.length > 0) {
      // Belge en son koştu: satırlar onsuz sığıyorsa yalnız o düşer, bitmiş işler durur.
      const yerYok = (gider: (i: BitenIs) => boolean): BitenIs[] => isler.map((i) => (gider(i) ? kosmayan(i.ad, i.arac, "yer_yok") : i));
      const sonBelge = isler.findLast((i) => i.belge !== null);
      const belgesiz = yerYok((i) => i.belge !== null);
      const yineDusen = sonBelge === undefined ? dusen : sigdir(g, { ...k, isler: belgesiz }, simdi).dusen;
      const giden = yineDusen.length > 0 ? simdiDusen(belgesiz, yineDusen) : [sonBelge!.ad];
      isler = yerYok((i) => giden.includes(i.ad));
      continue;
    }
    const satiri = new Map(sigan.map((s) => [s.ad, s]));
    const ozetler = isler.map((i) => ozetle(i, satiri.get(i.ad), kirpilan));
    const eksik = isler.some((i) => i.kosu !== "tam" || adayEksik(i));
    const taslak = taslakKur(g, { ...k, isler, notlar: [...k.notlar, ...notlar] }, { satirlar: sigan, belgeler, eksik, kirpildi: ozetler.some((o) => o.kirpildi), simdi });
    return Zarf.parse({ dokum: dokumYaz(ozetler, undefined, k.sonGun), ...taslak });
  }
}

/** Hiçbir işin koşmadığı yanıt: oturumda başka toplu iş sürüyor ya da aylık arşiv okuma payı doldu. Bütün işler `kalanlar`dadır. */
export function kosmadiZarfi(g: TopluSorguGirdisi, neden: "mesgul" | "aylik_esik", simdi: number): Zarf {
  const kalem = "hiz_siniri"; // dökümde bunun değil `neden`in sözü yazar; zarfın sebebi iki hâlde de budur
  const isler = [
    ...(g.atiflar ?? []).map((o) => kosmayan(o.ad, "kunye_dogrula", kalem)),
    ...(g.aramalar ?? []).map((o) => kosmayan(o.ad, o.arac, kalem)),
    ...(g.belgeler ?? []).map((o) => kosmayan(o.ad, "karar_getir", kalem)),
  ];
  const taslak = taslakKur(g, { isler, zarflar: [], notlar: [] }, { satirlar: [], belgeler: [], eksik: true, kirpildi: false, simdi });
  return Zarf.parse({ dokum: dokumYaz(isler.map((i) => ozetle(i, undefined, [])), neden), ...taslak });
}
