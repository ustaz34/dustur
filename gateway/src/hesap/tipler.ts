// Süre hesabının tipleri ve kapalı listeleri (tasarım §4.2, §4.3, §6.4, §6.5). Yalnız tip ve sabit; işlev yoktur.
//
// `src/tipler.ts` (zarf) bu dosyadaki sabitleri kullanır; oradan DEĞER içe aktarmak döngü olur. Buradan yalnız `import type` yazılır.
// Kural dosyaları `sureler/` altındadır, derleyicisi `scripts/sureler.mjs`tir; gün sayımı `oku.ts`tedir.

import type { UyumDayanagi } from "../tipler";
import type { Dayanak } from "../uyum/tipler";

/** Hesaplanan süreler (ilk on altısı §4.3 sırasıyla). */
export const HESAP_SURELERI = [
  "kvkk_basvuru_yaniti",
  "kvkk_kurula_sikayet",
  "kvkk_kurula_belge",
  "kvkk_kurul_karari_uygulama",
  "kvkk_standart_sozlesme_bildirimi",
  "cayma",
  "mal_teslimi",
  "kvkk_cezasina_dava",
  "tuketici_cezasina_dava",
  "kabahat_cezasina_basvuru",
  "ceza_indirimli_odeme",
  "hukuk_cevap_dilekcesi",
  "hukuk_istinaf_temyiz",
  "idari_dava",
  "idari_istinaf_temyiz",
  "odeme_emrine_itiraz",
  "ise_iade_arabuluculuk",
  "ise_iade_davasi",
  "hakem_heyeti_itiraz",
] as const;
export type HesapSuresi = (typeof HESAP_SURELERI)[number];

/** Girdide seçilebilenler: hesaplanan süreler, yolu `kanun_no`dan bulunan `idari_para_cezasi` ve hesap yapılmayan `listede_yok`. */
export const SURE_SECENEKLERI = [...HESAP_SURELERI, "idari_para_cezasi", "listede_yok"] as const;
export type SureSecenegi = (typeof SURE_SECENEKLERI)[number];

export const HESAP_DURUMLARI = ["tek_tarih", "iki_tarih", "hesaplanamadi"] as const;
export type HesapDurumu = (typeof HESAP_DURUMLARI)[number];

/** Hesap yapılamamasının nedenleri; sıra bakılma sırasıdır (§6.5), ilk tutan döner. */
export const HESAP_NEDENLERI = [
  "sure_listede_yok",
  "kanun_bilinmiyor",
  "baska_yol_var",
  "kosul_gerekli",
  "kural_yayinda_degil",
  "kural_bayat",
  "kural_o_tarihte_yoktu",
  "tatil_listesi_yok",
  "madde_degismis",
] as const;
export type HesapNedeni = (typeof HESAP_NEDENLERI)[number];

/** Takvim günü, `YYYY-AA-GG`. Saat ve saat dilimi taşımaz. */
export type Gun = string;
export type Uzunluk = { deger: number; birim: "gun" | "is_gunu" | "hafta" | "ay" };
/** Sayım rejimi (§5 tablosu): 6100, 2577, 2004 ya da sayımı yazmayan kanunlar. */
export type Rejim = "hmk" | "iyuk" | "iik" | "kanun_susuyor";
export type UcDeger = "evet" | "hayir" | "bilinmiyor";
export type Teblig = "elektronik" | "fiziki" | "bilinmiyor";
/** Adli tatil ya da çalışmaya ara verme uzamasının bu süreye uygulanması. `tartismali`: süreyi uzamayı yazandan başka bir kanun yazıyor (9 ve 19). `uygulanmaz`: iş adli tatilde de görülür (18). */
export type AraVerme = "uygulanir" | "tartismali" | "uygulanmaz";

export type Takvim = {
  /** Her yıl aynı güne gelen tatiller; `ay_gun`: `AA-GG`. */
  sabit: { ay_gun: string; tur: "tatil" | "yarim" }[];
  /** Dini bayramların ilk günü; anahtar yıldır (`"2027"`). Olmayan yılın hafta içi günleri `bilinmiyor`dur. */
  dini: Record<string, { ramazan: Gun; kurban: Gun }>;
  kaynak: string | null;
  alinma_tarihi: Gun | null;
};

export type HesapGirdisi = {
  sure: SureSecenegi;
  baslangic: Gun;
  teblig?: Teblig;
  tatilde_gorulur?: UcDeger;
  mahkeme?: "idare" | "vergi";
  kanun_no?: string;
  yanit_tarihi?: Gun | "yok";
};

// --- kural dosyaları (`sureler/`, §4.2) ---------------------------------------------------------------------------

/** Dosyanın inceleme durumu; yalnız `ajan_incelemeli` olan hesaplanır. */
export type SureDurumu = "taslak" | "kaynak_dogrulandi" | "ajan_incelemeli";
/** Sürenin kullandığı girdiler. */
export type HesapKosulu = "teblig" | "tatilde_gorulur" | "mahkeme" | "kanun_no" | "yanit_tarihi";
/** `tr_uri`: sayının geçtiği dayanak. */
export type KaynakliUzunluk = Uzunluk & { tr_uri: string };
/** Sayının okunduğu uyum kuralı ve parametresi; sayının kendisi yazılmaz. */
export type SayiKaynagi = { kural: string; parametre: string; tr_uri: string };

export type SureKaydi = {
  sure: HesapSuresi;
  surum: number;
  durum: SureDurumu;
  ad: string;
  /** `baslangic` alanına hangi günün yazılacağı. */
  baslangic_olayi: string;
  /** 8 ve sonrası. `sayi_kaynagi` ile birlikte bulunmaz. */
  uzunluk?: KaynakliUzunluk;
  /** Yalnız `idari_dava`: vergi mahkemesindeki süre. */
  uzunluk_vergi?: KaynakliUzunluk;
  /** 1–7. */
  sayi_kaynagi?: SayiKaynagi;
  /** Yalnız `kvkk_kurula_sikayet`: başvuru gününden sayılan üst sınır. */
  ikinci_sinir?: SayiKaynagi;
  rejim: Rejim;
  /** `iyuk` rejiminde zorunlu. `hmk`de yazılmazsa uzama uygulanır. */
  ara_verme?: AraVerme;
  kosullar: HesapKosulu[];
  /** Bu günden önceki başlangıç hesaplanmaz. */
  gecerli_baslangic: Gun;
  gecerli_baslangic_notu: string;
  /** `null`: sürenin niteliği maddede yazmıyor. */
  nitelik: { soz: string; tr_uri: string } | null;
  kullanim: string;
  varsayimlar: string[];
  kapsamaz: string[];
  /** 1–7'de uyum kuralınınkilere ek olanlar; boş olabilir. */
  dayanaklar: Dayanak[];
};

/** `ortak/sayim.yaml`: dört sayım rejimi ve elektronik tebliğin dayanakları. */
export type SayimKaydi = {
  surum: number;
  durum: SureDurumu;
  rejimler: { kod: Rejim; aciklama: string; dayanaklar: Dayanak[] }[];
  /** `genel`: 7201 m.7/a; `vergi`: 213 m.107/A (vergi mahkemesinde ve hakem heyeti kararında ikisi birden yazılır). */
  elektronik_teblig: { genel: Dayanak[]; vergi: Dayanak[] };
};

/** `ortak/ceza-yollari.yaml` satırı: idari para cezası yazan bir kanunun başvuru yolu ve ödeme süresi. Listede olmayan kanun hesaplanmaz. */
export type CezaYolu = {
  kanun_no: string;
  ad: string;
  yol: "genel" | "baska" | "belirsiz";
  odeme: "genel" | "kendi" | "belirsiz";
  madde: string | null;
  not: string | null;
};

/** Gömülü katalog (`src/uretilen/sureler.json`). */
export type SureKatalogu = {
  /** İçeriğin sha256'sının ilk 12 hanesi. */
  surum: string;
  sureler: SureKaydi[];
  sayim: SayimKaydi;
  /** `dayanaklar`: 2429 m.1 ve m.2, 657 m.99. */
  takvim: Takvim & { dayanaklar: Dayanak[] };
  ceza_yollari: CezaYolu[];
};

// --- yanıt (§6.4) -------------------------------------------------------------------------------------------------

export type HesapGunu = { tarih: Gun; gun_adi: string };

export type HesapAdimi = {
  /** İki okuma aynı günü veriyorsa `tek`. */
  okuma: "tek" | "en_erken" | "en_gec";
  aciklama: string;
  gun: Gun;
  /** Kısa atıf («2577 m.8/2»); adımın dayandığı madde yoksa (kanun susuyorsa) `null`. */
  dayanak: string | null;
};

/** `hesap` sonucunun gövdesi; `tip` ve ayrılmış üç alan zarfta eklenir. */
export type HesapCiktisi = {
  /** Hesaplanan süre; `idari_para_cezasi` yönlendirildiyse varılan süre. */
  sure: SureSecenegi;
  ad: string;
  durum: HesapDurumu;
  /** `hesaplanamadi`da ikisi de `null`; tek tarihte ikisi aynıdır. */
  en_erken: HesapGunu | null;
  en_gec: HesapGunu | null;
  /** Yalnız `hesaplanamadi`da dolu. */
  neden: HesapNedeni | null;
  ne_yapmali: string | null;
  /** `olay`: günün ne sayıldığı; süre belli değilse `null`. */
  baslangic: { tarih: Gun; olay: string | null };
  kullanim: string | null;
  adimlar: HesapAdimi[];
  belirsizlikler: string[];
  varsayimlar: string[];
  kapsamaz: string[];
  nitelik: string | null;
  dayanaklar: UyumDayanagi[];
  /** Süre dosyasının sürümü; süre belli değilse `null`. */
  surum: number | null;
  /** Dayanakların en eski doğrulama günü. */
  dogrulama_tarihi: Gun | null;
  inceleme_notu: string;
  metin_karsilastirma: { durum: "ayni" | "degismis" | "karsilastirilamadi" | "yapilmadi"; arsiv_metin_tarihi: string | null };
  /** Kullanılan bayram listesi. */
  tatil_listesi: { yillar: number[]; kaynak: string | null; alinma_tarihi: Gun | null };
};
