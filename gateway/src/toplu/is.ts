// `toplu_sorgu` işlerinin iki görünümü: dökümün okuduğu özet (`IsOzeti`) ve yanıtta duran satır (`IsSatiri`). Saf tiplerdir; ağ, D1 ve saat yoktur.

import type { KonuKapsami } from "../araclar/kurum-belge";
import type { DogrulamaSonucu, Kunye, KurumBelgesi, MevzuatKunye, TOPLU_ARACLARI, TOPLU_NEDENLERI } from "../tipler";
import type { Zarf } from "../zarf";

/** Bir işin yapılamamasının ya da yarım kalmasının nedeni; liste sözleşmededir (`tipler.ts`). */
export type Neden = (typeof TOPLU_NEDENLERI)[number];

/** `yapilamadi`: hiç bakılamadı, «yok» denemez. `gecersiz`: girdisi okunamadı, koşmadı ve `kalanlar`a girmez. */
export type Kosu = "tam" | "yarim" | "yapilamadi" | "gecersiz";

export type TopluArac = (typeof TOPLU_ARACLARI)[number];
export type IsTuru = "atif" | "arama" | "belge";

export function isTuru(arac: string): IsTuru {
  if (arac === "kunye_dogrula") return "atif";
  return arac === "karar_getir" || arac === "mevzuat_getir" ? "belge" : "arama";
}

/**
 * Tam koşan atfın hükmü. `tuttu`: bulundu, künyesi tutuyor, hükmü zayıflatan notu yok. `notlu`: bulundu ama notu okunmadan kullanılmaz. `tutmadi`: kaynak eksiksiz ve atıf yok ya da künyesi uyuşmuyor.
 * `kapsam_eksik`: künyesi uyuşmuyor ama kaynak eksik, atıftaki karar gerçek olabilir. `belirsiz`: var da yok da denemez. `mulga`: bulundu, hüküm yürürlükten kaldırılmış.
 */
export type Hukum = "tuttu" | "notlu" | "tutmadi" | "kapsam_eksik" | "belirsiz" | "mulga";

/**
 * Doğrulama sonucunun hükmü; kuşkuda «tuttu» demez. `isaret` sonucun alanlarından okunamaz, `KunyeDogrulaDetayi`nın aynı adlı kümelerinden gelir; bu yüzden zorunludur, bilinmiyorken `false` yazılmaz.
 * - `kapsamEksik`: kaynağın (kapsam yılı, yayım gecikmesi, Danıştay seçkisi) içermeyebileceği karar; «uyuşmuyor» gerçek bir karar için de çıkar.
 * - `ihtiyat`: `var: true` ve hata kodu yok, ama not okunmadan kullanılamaz. Maddenin yerinde iptal ya da değişiklik notu var, Anayasa Mahkemesi iptalini anan dipnotu var, madde yalnız ağaçta ya da yalnız
 *   değiştirilmiş hükümler arasında bulundu, kanunun metni okunamadı, numarayı başka bir kanun da taşıyor, atıfta yazan ad bakılan kanunun değil ya da alıntı kesik.
 */
export function atifHukmu(s: DogrulamaSonucu, isaret: { kapsamEksik: boolean; ihtiyat: boolean }): Hukum {
  if (s.var === "bilinmiyor") return "belirsiz";
  if (s.var === false) return "tutmadi";
  if (s.kunye_eslesir === false) return isaret.kapsamEksik ? "kapsam_eksik" : "tutmadi";
  if (s.alinti_eslesir === false) return "tutmadi";
  if (s.yururlukte === "mulga") return "mulga";
  const alintiAranamadi = s.atif["alinti"] !== undefined && s.alinti_eslesir !== true;
  const kesin = s.kunye_eslesir === true && s.hata_kodu === null && s.yururlukte !== "degisti" && s.dogrulama_kaynagi !== "arsiv" && !alintiAranamadi && !isaret.ihtiyat;
  return kesin ? "tuttu" : "notlu";
}

/**
 * Nedenin sözünü değiştiren hâl. `kayit_gelmedi`de: `kismen` (kaynakların yalnız bir bölümü kayıt vermedi, gösterilenler öbürlerindendir), `kurum_bagli_degil` ve `kaynak_bagli_degil` (istek hiç gitmedi),
 * `yalniz_arsiv` (iş `nereden: "arsiv"` ile istendi, canlı kaynağa sorulmadı), `arsiv_yok` (öyle istendi ama kurulumda arşiv yok: hiçbir yere bakılmadı).
 * `kaynak_engeli`nde: `arsiv` (canlı kaynak yanıt verdi, düşen arşivdir).
 */
export type NedenHali = "kismen" | "kurum_bagli_degil" | "kaynak_bagli_degil" | "yalniz_arsiv" | "arsiv_yok" | "arsiv";

/** Belgenin metni neden yanıtta değil: kurum hiç vermiyor (RTÜK) ya da belgesi okunamadı (dosyanın biçimi okunmuyor ya da bu dosya açılamadı; tekli araç da ikisini ayırmaz). */
export type Metinsizlik = "verilmiyor" | "okunamadi";

/** Dökümün bir iş için bildiği her şey. Yanıt kısaltıldıktan SONRA kurulur: `gosterilen` yanıtta kalan kayıt sayısıdır. */
export type IsOzeti = {
  ad: string;
  arac: string;
  kosu: Kosu;
  neden: Neden | null;
  /** Yalnız `gecersiz` işte; en çok 60 karakter. Kapalı bir listeden seçilir: girdinin sözü (alan adı, atıf metni) yazılmaz. */
  aciklama: string | null;
  /** Aynı araç ve girdiyle daha önce koşan işin adı: sonuç oradadır. */
  ayni: string | null;
  /** İş tam koştu ve kayıt, hüküm ya da metin vermedi. */
  bos: boolean;
  gosterilen: number;
  toplam: number | null;
  /** Kaynak kesin sayı değil, alt sınır verdi. */
  toplamAltSinir: boolean;
  uyari: readonly string[];
  /** Yalnız atıfta (`atifHukmu`). Tam koşan atıfta `null` ise döküm `belirsiz` sayar. */
  hukum: Hukum | null;
  adayVar: boolean;
  /** Tutmayan atfın aday araması nasıl bitti; aranmadıysa ya da bilinmiyorsa yoktur. `tam` değilse «aday yok» denemez ve arama `kalanlar`dadır. */
  adayArama?: AdayListesi["arama"];
  /** Aday araması `tam` değilse nedeni: hemen yeniden göndermenin işe yarayıp yaramayacağını bu söyler. */
  adayNeden?: Neden | null;
  /** `KunyeDogrulaDetayi.esasDenetlenemedi`: karar numarası yakın bir esasın olabilir, buna bakılamadı. Yalnız tutmayan atıfta yazılır. */
  esasDenetlenemedi: boolean;
  /** Sonuç yalnız arşivden. `mevzuat`: canlı kaynağa hiç sorulmadı (`nereden: "arsiv"` ile istenen karar aramasında da). `karar`: canlı kol düştü. Canlısı düşen mevzuat araması bu alanı değil `kosu` ve `neden`i kullanır. */
  yalnizArsiv: "mevzuat" | "karar" | null;
  nedenHali?: NedenHali | null;
  /** Konusu kurum bültenlerinde aranan işte nereye bakıldığı; öbürlerinde yoktur. */
  kapsam?: KonuKapsami | null;
  /** Belge bulundu, metni yanıtta yok: künyesi ve resmî bağlantısı satırın kaydıdır. Öbür işlerde yoktur. */
  metinsiz?: Metinsizlik | null;
  /** Arşiv kolu okuma payı yüzünden atlandı. */
  arsivAtlandi: boolean;
  kirpildi: boolean;
  kayitKimlikleri: readonly string[];
};

/** Tutmayan atfa konusundan bulunan adaylar. `soz` sabittir: adayın sözü desteklediği doğrulanmamıştır. */
export type AdayListesi = {
  arama: "tam" | "yarim" | "yapilamadi";
  soz: string;
  kayitlar: (Kunye | MevzuatKunye)[];
  belge_sirasi: number | null;
};

/** Yanıttaki `toplu_is` satırı. Yapılamayan işin satırı yoktur: boş satır «yok» okunurdu. */
export type IsSatiri = {
  tip: "toplu_is";
  ad: string;
  arac: TopluArac;
  kosu: "tam" | "yarim";
  neden: Neden | null;
  ayni: string | null;
  durum: Zarf["durum"] | null;
  uyari: string[];
  /**
   * Atıfta ilk not hükmü açıklamalıdır: yer yetmeyince yalnız o kalır (`kisalt`). Sırayı satırı kuran verir; `kunyeDogrula` yazım düzeltmelerini (daire adı, madde yazımı) hükümden ve iptal notundan önce
   * yazar. Bültenlerde aranan konuda ilk not nereye bakıldığıdır (`KonuKapsami.not`), satır durdukça o da durur.
   */
  notlar: string[];
  dogrulama: DogrulamaSonucu | null;
  kayitlar: (Kunye | MevzuatKunye | KurumBelgesi)[];
  gosterilen: number;
  toplam: number | null;
  adaylar: AdayListesi | null;
  belge_sirasi: number | null;
};
