// Ortak sözleşme tipleri (Task 1) — zod.
//
// Bu dosya `contract/schemas/zarf.schema.json` ve `contract/schemas/isci.schema.json` ile
// `adapters-tr/hukuk_tr/zarf.py` dosyalarının TS karşılığıdır. Üçü de `contract/fixtures/`
// altındaki aynı fixture'ları doğrular.
//
// Kurallar (üç uygulamada da aynıdır):
// - Bilinmeyen alan reddedilir.
// - Null alabilen iç tip alanları atlanabilir ve atlanırsa `null` sayılır. Boş liste alanları
//   (`uyarilar`, `es_kimlikler`, `cocuklar`) da atlanabilir. Ayrıştırma çıktısında hepsi vardır.
// - `validity_signal`, `bayatlik` ve `consensus_signal` Aşama 2 için ayrılmıştır; Aşama 1'de
//   yalnız `null` olabilir.
// - `uyum` (`uyum_kontrol`, `sema_tara`), `karsi_tez` (`karsi_tez_tara`), `hesap` (`hesapla`), `ceza_tutari` ve `toplu_is` (`toplu_sorgu`) sonuç tipleri yalnız kapıda üretilir (TR adaptörleri üretmez); sözleşmede (JSON Şema) ve Python aynasında da bulunur.

import { z } from "zod";

import { TARIH_KALIBI, takvimdeVarMi } from "./gun";

export { istanbulZamani, TARIH_KALIBI } from "./gun";

import { HESAP_DURUMLARI, HESAP_NEDENLERI, SURE_SECENEKLERI, type HesapAdimi, type HesapCiktisi } from "./hesap/tipler";
import { CeliskiNotu, CELISKI_TARAMALARI, DONEN_DURUMLAR, Dayanak, Istisna, KURAL_ALANLARI, Parametre, PROFIL_ALANLARI, TrUri as UyumTrUri, VERI_YERLERI } from "./uyum/tipler";

// --- sabitler (şema ile senkron; testler denetler) -------------------------------------

/** `http_<kod>` dışındaki sebepler. */
export const SEBEPLER = [
  "insan_dogrulamasi",
  "zaman_asimi",
  "baglanti_kesildi",
  "ayristirma",
  "ayristirma_kaymasi",
  "tls",
  "hiz_siniri",
  "indeks_yok",
  "pdf_donusturulemedi",
  "tr_isci_cevrimdisi",
  "izin_bekliyor",
  "kaynak_aktif_degil",
] as const;

export const HTTP_SEBEBI_KALIBI = /^http_[0-9]{3}$/;

/** `kapsam_notu` null da olabilir. Öncelik: kamuya_acik_kaynak_yok > kaynak_kapali > secki. */
export const KAPSAM_NOTLARI = ["kamuya_acik_kaynak_yok", "secki", "kaynak_kapali"] as const;

/** `uyari` ve `uyarilar` serbest dizgi listesidir; bunlar bilinen değerlerdir. */
export const BILINEN_UYARILAR = [
  "filtre_yok_sayildi",
  "sonuc_tavani_kesildi",
  "boyut_kirpildi",
  "eslesme_belirsiz",
  "kunye_metin_tarih_uyusmaz",
  "bedesten_metin_servisi_yok",
  "fikra_duzeyi_desteklenmiyor",
  // mevzuat_getir, toplu_sorgu: fıkraları numaralı maddenin dönen metninde istenen fıkra ya da bent yok (son fıkranın numarası notta)
  "fikra_yok",
  "ust_karar_kunyesi_secim_yanliligi",
  "kaynaklar_celisiyor",
  "ayristirma_kaymasi_olasi",
  "eksik_esas_no",
  "esas_no_bicimi",
  "tr_uri_uretilemedi",
  "tertip_bilinmiyor",
  "mulga_mevzuat",
  "metin_eski_olabilir",
  // mevzuat_getir, kunye_dogrula: dönen metinde henüz işlenmemiş, ileride yürürlüğe girecek bir değişiklik var (günü notta; `araclar/bekleyen.ts`)
  "bekleyen_degisiklik",
  // Belgenin en az bir sayfasında yazının yerinde resim olabilir: dönen metin eksik olabilir (`govde-resim.ts`)
  "govde_resim_olabilir",
  "istemci_tarafi_suzme",
  "extract_sorgusuz",
  "extract_eslesme_yok",
  "extract_paragraf_kirpildi",
  "skeleton_kunye_tavani_asti",
  "devam_imleci_verilemedi",
  "kanarya_yok",
  "kanarya_eski",
  "ayiklanamayan_atif_olasi",
  "olumsuz_bulgu_var",
  // uyum katmanı (`uyum_kontrol`, `sema_tara`)
  "hukuki_gorus_degildir",
  "ayristirma_kismi",
  "katalog_kapsami_yok",
  "veri_yeri_cozulmedi",
  "sutun_bulunamadi",
  "paket_bulunamadi",
  "isaretci_aranamadi",
  "girdi_kirpildi",
  "yanit_kirpildi",
  "yanit_hedefi_asildi",
  "celiski_taramasi_kismi",
  "nobet_guncel_degil",
  // arşiv katmanı (Aşama 2 / arşiv temeli)
  "bayat_veri",
  "sicak_tavan",
  "takip_kaynak_kapali",
  "tavan_denetimi_yapilamadi",
  // karar_ara (şerit A)
  "sorgu_dar_olabilir",
  // karar_getir, karsi_tez_tara: kararın andığı madde karardan sonra değişmiş (`dayanak_durumu`)
  "underlying_norm_amended",
  // karsi_tez_tara: canlı kaynak madde numarasının harfini ayırmaz (`53/Ç` araması 53. maddenin her harfini getirir)
  "madde_harfi_ayrilamaz",
  // hesapla: iki okuma iki gün verdi; tarih verilmedi; maddeler arşivdeki metinle karşılaştırılamadı
  "iki_tarih",
  "hesaplanamadi",
  "metin_karsilastirilamadi",
  // toplu_sorgu: en az bir iş yapılamadı ya da yarım kaldı (hangisi: `dokum`)
  "toplu_eksik",
  // Reklam Kurulu gerekçesinde ve SPK bülteninde olağan bir sözcükle aynı yazılan kişinin, Uyuşmazlık Mahkemesi kararında kapatılmamış bir kişinin adı kalmış olabilir (bilgidir, ipucunu değiştirmez)
  "ucuncu_kisi_adi_kalabilir",
  // karar_getir, kurum_karari_getir, toplu_sorgu: açılan kurum belgesinin (genelge, tarife) kendi numarası okunamadı; istenen belge olduğu doğrulanamadı
  "kimlik_dogrulanamadi",
  // kurum_karari_ara, toplu_sorgu: Rekabet Kurulu aramasında tam ifade bulunamadı ya da sorulamadı: sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir
  "sorgu_genisletildi",
  // liste_belge: satır sayacı sayfadaki belgelerden azını saydı, sayfaya uymuyor; eksik satır olabilir
  "satir_sayaci_uyusmuyor",
  // karar_getir, kurum_karari_getir, toplu_sorgu, kunye_dogrula: verilen paragraf ya da alıntı kararın kapanışından sonradır (karşı oy, ek gerekçe): çoğunluğun sözü değildir
  "karsi_oy_paragrafi",
  // karar_getir, kurum_karari_getir, toplu_sorgu: sorguya uyan paragrafların bir bölümü özüte sığmadı (sayısı notta)
  "extract_kesildi",
  // mevzuat_ara, toplu_sorgu: konu kanun maddelerinde aranamadı (arşiv kurulu değil, boş ya da kanun metni yüklenmemiş)
  "konu_aranmadi",
  // kaynak_saglik: arşiv kurulu ama içinde belge yok; yükleme durdu ya da zamanında sürmedi
  "arsiv_bos",
  "arsiv_yukleme_durdu",
] as const;

/**
 * `<önek><değer>` biçiminde gelen bilinen uyarılar (ör. `bilinmeyen_tur:YENITUR`: Bedesten'de tanınmayan `itemType`;
 * `mukerrer_sayi_var:2`: Resmî Gazete gün fihristi 2. mükerrer sayının fihristine bağlanıyor, `fihrist(gun, mukerrer=2)` ile sorulur).
 * Uyum katmanı: `bayat_kural:<kural kimliği>` (dayanak doğrulaması 180 günden eski), `veri_yeri_filtre_disi:<kural kimliği>` (`alanlar` süzgeci dışındaki veri yeri
 * kuralı bekliyor ya da bayat), `yurt_disi_dogrulanmadi:<paket>` (paketin `yurt_disi: false` değeri doğrulanmadı), `profil_sema_celisiyor:<profil alanı>` (verilen profil
 * alanı şema/paket taramasının bulgusuyla çelişiyor; verilen değer kullanıldı), `profil_celiskisi:<a>+<b>` (profilde açıkça bildirilen iki alanın değeri birbiriyle bağdaşmıyor; yalnız uyarıdır, sonuç değişmez),
 * `kaynagi_degisti:<kural kimliği>` (kaynak nöbeti: kuralın dayandığı madde değişmiş ya da alıntısı orada bulunamamış; kural henüz düzeltilmedi). `nobet_guncel_degil` gibi caveat DEĞİL: uyum yanıtının ipucu motordan gelir.
 * Arşiv katmanı: `arsiv_kolu_hata/<alt>` (arşiv kolu bir alt sorgusunda düştü; canlı kol etkilenmez), `arsiv_kolu_atlandi/<alt>` (arşiv kolu ya da bir alt sorgusu bilerek atlandı),
 * `arsiv_kolu_kesildi/<alt>` (arşiv sonucu kesildi). Alt adlar `arsiv/ara.ts` `ARSIV_KOLU_UYARILARI` ve `arsiv/karar-kolu.ts` içindedir. Önekler `arsiv/ara.ts` `ARSIV_KOLU_UYARI_ONEKLERI` ile aynıdır
 * (test/arsiv/zarf-alanlari.test.ts denetler). `kota_yuzde_80:<kalem>` (Görev 13, `kaynak_saglik`): arşiv kota kalemi (`vektor_saklanan`, `d1_yazilan_satir`, `vektor_sorgu_gunluk`, `r2_bayt`, `d1_okunan_satir`, `gomme_parca_aylik`) tavanının %80'ine
 * (`d1_yazilan_satir`da gündelik payın %80'ine) ulaştı; operasyon bilgisidir (sonuçlar doğrudur): caveat DEĞİL. `okunamayan_satir/<sayı>` (kurum listesi): sayfada sayılan ama verilemeyen satır; hep `ayristirma_kaymasi_olasi` ile gelir.
 */
export const BILINEN_UYARI_ONEKLERI = [
  "bilinmeyen_tur:",
  "mukerrer_sayi_var:",
  "bayat_kural:",
  "veri_yeri_filtre_disi:",
  "yurt_disi_dogrulanmadi:",
  "profil_sema_celisiyor:",
  "profil_celiskisi:",
  "kaynagi_degisti:",
  "arsiv_kolu_hata/",
  "arsiv_kolu_atlandi/",
  "arsiv_kolu_kesildi/",
  "kota_yuzde_80:",
  "okunamayan_satir/",
  // kaynak_saglik (arşiv): `takip_geride:<son gün>` gece takibi 3 günden fazla geride; `arsiv_is_dustu:<iş>` zamanlanmış iş 36 saattir başarıyla bitmedi; `arsiv_olu_ileti:<sayı>` arşive alınamayan ileti; `kota_dolu:<kalem>` kalem %100
  "takip_geride:",
  "arsiv_is_dustu:",
  "arsiv_olu_ileti:",
  "kota_dolu:",
] as const;

/** `Kunye.ilk_derece_kaynagi` değerleri (null da olabilir). */
export const ILK_DERECE_KAYNAKLARI = ["dogrudan_metin", "ust_karar_kunyesi", "ust_karardan_cikarim"] as const;
export const RG_BICIMLERI = ["htm", "pdf"] as const;
export const YURURLUKTE_DEGERLERI = ["yururlukte", "mulga", "degisti", "bilinmiyor"] as const;
/** `DogrulamaSonucu.hata_kodu` değerleri (null da olabilir). */
export const HATA_KODLARI = [
  "bulunamadi",
  "kunye_uyusmaz",
  "alinti_yok",
  "metin_erisilemedi",
  "kaynak_erisilemedi",
  "butce_asildi",
] as const;
export const SAGLIK_DEGERLERI = ["saglikli", "bozuk", "devre_acik", "tr_isci_cevrimdisi", "aktif_degil"] as const;

// --- arşiv alanları (arşiv temeli, Görev 12a) ---------------------------------------------------------------------------------

/**
 * Bir sonucun hangi koldan geldiği. `canli`: kaynak sitenin kendisinden; `arsiv_sicak`: canlıdan okunup sıcak arşive alınmış; `arsiv_soguk`: CC0 korpus (künye D1'de, metin R2 paketinde);
 * `arsiv_tohum`: hazır açık veri tohumu (mevzuat). Arşiv modülünün SQL `belge.kaynak_kolu` CHECK'iyle aynı küme (`arsiv/tipler.ts` bunu buradan yeniden dışa açar). Alan YOKSA sonuç canlıdır (Aşama 1 davranışı).
 */
export const KAYNAK_KOLLARI = ["canli", "arsiv_sicak", "arsiv_soguk", "arsiv_tohum"] as const;
export type KaynakKolu = (typeof KAYNAK_KOLLARI)[number];
/** `kismi` belge (örn. tek madde okuması, kesilmiş metin, gövdesi resim olan belge) asla tam metin diye dönmez. SQL `belge.tamlik` CHECK'iyle aynı küme. */
export const TAMLIKLAR = ["tam", "kismi"] as const;
export type Tamlik = (typeof TAMLIKLAR)[number];
/** `resmi_link` ne tür bir bağlantı: `belge` kararın/belgenin kendi sayfası; `arama_sayfasi` kaynağın resmî arama sayfası (ajan künye ile orada arar; spec §5.7). */
export const RESMI_LINK_TURLERI = ["belge", "arama_sayfasi"] as const;
export type ResmiLinkTuru = (typeof RESMI_LINK_TURLERI)[number];
// --- karşı görüş, dayanak ve doktrin sabitleri (Aşama 3 / alt proje 2) ---------------------------------------------------------

/**
 * Kararın sonuç türü (tasarım §6.1). `usul`: geri çevirme ve incelenmeden iade, devir, düşme, karar verilmesine yer olmadığı, görev/yetki uyuşmazlığının çözümü, dava dilekçesinin reddi.
 * `gonderme`: dosyanın başka bir yere gönderilmesi, tevdi (görevsizlik ve ek tebliğname için Başsavcılığa gönderme dahil). `okunamadi`: hüküm okunamadı ya da emin olunamadı.
 */
export const SONUC_TURLERI = ["onama", "duzelterek_onama", "bozma", "karma", "istemin_reddi", "kaldirma", "esastan_ret", "ihlal", "ihlal_yok", "iptal", "ret", "kabul_edilemez", "gonderme", "usul", "okunamadi"] as const;
/** Kararın andığı maddenin durumu (tasarım §6.3). `not_bulunamadi` maddenin aynı kaldığını GÖSTERMEZ. */
export const DAYANAK_DURUMLARI = ["karardan_sonra_degisti", "yururluk_belirsiz", "not_bulunamadi", "denetlenemedi"] as const;
export const DEGISIKLIK_TURLERI = ["degisik", "ek", "mulga", "iptal", "yeniden_duzenleme"] as const;
export const DEGISIKLIK_KAPSAMLARI = ["butun", "parca", "belirsiz"] as const;
/** Değişiklik notunun okunduğu yer. */
export const DEGISIKLIK_KAYNAKLARI = ["metin", "dipnot"] as const;
/** Makale künyesinin alındığı yer. */
export const DOKTRIN_KAYNAKLARI = ["crossref", "doaj", "openaire"] as const;
/** `karsi_tez_tara` bölümünün durumu. `tamam` ve `kismi`de `veri`, öbürlerinde `neden` zorunludur. */
export const BOLUM_DURUMLARI = ["tamam", "kismi", "bos", "istenmedi", "yapilamadi"] as const;

/** Künyenin doğrulama kaynağı (`kunye_dogrula`): `canli` kaynak sitesi, `arsiv` arşiv (arşivde bulunmamak yokluk kanıtı DEĞİLDİR). */
export const KUNYE_DOGRULAMA_KAYNAKLARI = ["canli", "arsiv"] as const;

/** `hesapla`: adımın ait olduğu okuma ve maddelerin arşivdeki metinle karşılaştırılması. Öbür kapalı listeler `hesap/tipler.ts`tedir. */
export const HESAP_OKUMALARI = ["tek", "en_erken", "en_gec"] as const satisfies readonly HesapAdimi["okuma"][];
export const HESAP_KARSILASTIRMA_DURUMLARI = ["ayni", "degismis", "karsilastirilamadi", "yapilmadi"] as const satisfies readonly HesapCiktisi["metin_karsilastirma"]["durum"][];

/** Zarfın ve `toplu_is` satırının `durum` değerleri. */
export const DURUMLAR = ["sonuc_var", "sonuc_yok", "kaynak_erisilemedi"] as const;

// --- toplu iş sabitleri (`toplu_sorgu`, tasarım 2026-12-23 toplu sorgu §8–§10) ---

/**
 * Bir işin yapılamamasının ya da yarım kalmasının nedeni (kapalı liste). `hiz_siniri`: bekçinin kendi reddi, kova saniyeler içinde dolar; `kaynak_hizi`: kaynağın 429'u, devre dakikalarca açık kalır.
 * `kaynak_engeli`: kaynak yanıt vermedi. `kapi_hatasi`: kapının kendi hatası, kaynağın değil. `kayit_gelmedi`: yanıt verdi ama kayıt gelmedi, yanıtı okunamadı ya da kaynak bağlı değil; aynı girdi aynı yanıtı alacağı için iş `kalanlar`a girmez.
 */
export const TOPLU_NEDENLERI = ["istek_payi", "sure", "hiz_siniri", "kaynak_hizi", "kaynak_engeli", "kapi_hatasi", "okuma_payi", "yer_yok", "girdi_hatasi", "ic_hata", "kayit_gelmedi"] as const;
export const TOPLU_ARACLARI = ["kunye_dogrula", "karar_ara", "mevzuat_ara", "kurum_karari_ara", "karar_getir", "mevzuat_getir"] as const;
/** Yapılamayan ve geçersiz işin satırı yoktur: boş satır «kayıt yok» okunurdu. */
export const TOPLU_KOSULARI = ["tam", "yarim"] as const;
export const TOPLU_ADAY_ARAMALARI = ["tam", "yarim", "yapilamadi"] as const;

/** Saniyenin 1–6 haneli kesri olabilir (Python `isoformat()` mikrosaniye yazar); saat dilimi yalnız +03:00. */
export const ZAMAN_KALIBI =
  /^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,6})?\+03:00$/;
/** `resmi_link` en az bir boşluk olmayan karakter içerir. */
export const RESMI_LINK_KALIBI = /\S/;

export const HAM_B64_AZAMI_BAYT = 2 * 1024 * 1024;
/** 2 MiB'lık ham baytın base64 uzunluğu. Daha büyük belgede `ham_b64` null olur. */
export const HAM_B64_AZAMI_KARAKTER = 4 * Math.ceil(HAM_B64_AZAMI_BAYT / 3);

// --- ortak alan tipleri ----------------------------------------------------------------

export type HttpSebebi = `http_${number}`;
export type Sebep = (typeof SEBEPLER)[number] | HttpSebebi;

export function sebepGecerliMi(deger: unknown): deger is Sebep {
  return typeof deger === "string" && ((SEBEPLER as readonly string[]).includes(deger) || HTTP_SEBEBI_KALIBI.test(deger));
}
export const Sebep = z.custom<Sebep>(sebepGecerliMi, "bilinmeyen sebep");

/** `31.12.2026` Türkçe yazımda tek anlamlıdır (gün.ay.yıl): takvimde varsa doğru biçimi iletide verilir. Başka yazımdan gün tahmin edilmez. */
export function noktaliTarihOnerisi(yazilan: string): string {
  const [, g, a, y] = /^([0-9]{1,2})\.([0-9]{1,2})\.([0-9]{4})$/.exec(yazilan) ?? [];
  const gun = y === undefined ? null : `${y}-${a!.padStart(2, "0")}-${g!.padStart(2, "0")}`;
  return gun !== null && takvimdeVarMi(gun) ? `: ${gun} yazın` : "";
}
const tarihBicimiSozu = (yazilan: string): string => `tarih YYYY-AA-GG biçiminde olmalı${noktaliTarihOnerisi(yazilan)}`;

/** `YYYY-AA-GG`, takvimde var olan bir gün. */
export const Tarih = z
  .string()
  .regex(TARIH_KALIBI, { error: (s) => tarihBicimiSozu(String(s.input)), abort: true }) // `abort`: biçim tutmayana «takvimde yok» denmez
  .refine(takvimdeVarMi, "takvimde olmayan tarih");

/** ISO 8601, `Europe/Istanbul` (`+03:00`). */
export const IstanbulZamani = z
  .string()
  .regex(ZAMAN_KALIBI, "zaman YYYY-AA-GGTSS:DD:SS[.f]+03:00 biçiminde olmalı (kesir 1–6 hane)")
  .refine((s) => takvimdeVarMi(s.slice(0, 10)), "takvimde olmayan tarih");

const ResmiLink = z.string().regex(RESMI_LINK_KALIBI, "resmi_link boş olamaz");
const TrUri = z.string().regex(/^tr:\/\//);
/** Negatif olmayan tamsayı (`toplam`, `sira`, `token_tahmini` …). */
export const Sayac = z.number().int().nonnegative();
/** `true | false | "bilinmiyor"`. */
const Uclu = z.union([z.boolean(), z.literal("bilinmiyor")]);
export const KapsamNotu = z.enum(KAPSAM_NOTLARI);

/**
 * Arşiv alanları (hepsi isteğe bağlı ve null olabilir; yoksa çıktıya yazılmaz): `Kunye`, `MevzuatKunye` ve `RGKalemi`ye eklenir. Geriye uyumludur: eski içerik değişmeden geçerlidir.
 *   - `kaynak_kolu`: sonucun hangi koldan geldiği (`KAYNAK_KOLLARI`); yoksa canlı.
 *   - `alinma_zamani`: belgenin kaynaktan alındığı an (`+03:00`); canlı kopya kazandığında da arşivdeki alınma zamanı yazılır.
 *   - `arsiv_skoru`: arşiv aramasının sıra birleştirme (RRF) skoru ya da atıf anahtar eşleşmesi (1); canlı sıralamayla KARŞILAŞTIRILMAZ.
 *   - `tamlik`, `resmi_link_turu`, `dogrulama_kaynagi`: bkz. sabitlerin açıklamaları.
 */
export const ArsivAlanlari = {
  kaynak_kolu: z.enum(KAYNAK_KOLLARI).nullable().optional(),
  alinma_zamani: IstanbulZamani.nullable().optional(),
  arsiv_skoru: z.number().min(0).nullable().optional(),
  tamlik: z.enum(TAMLIKLAR).nullable().optional(),
  resmi_link_turu: z.enum(RESMI_LINK_TURLERI).nullable().optional(),
  dogrulama_kaynagi: z.enum(KUNYE_DOGRULAMA_KAYNAKLARI).nullable().optional(),
};

/** Aşama 2 için ayrılmış alanlar: Aşama 1'de yalnız null. Her Sonuc tipine ve Zarf'a eklenir. */
export const Ayrilmis = {
  validity_signal: z.null().default(null),
  bayatlik: z.null().default(null),
  consensus_signal: z.null().default(null),
};

// --- sonuç tipleri ---------------------------------------------------------------------

export const AltMahkeme = z.strictObject({
  ad: z.string(),
  tur: z.string(),
  esas_no: z.string().nullable().default(null),
  karar_no: z.string().nullable().default(null),
});
export type AltMahkeme = z.infer<typeof AltMahkeme>;

/** Karar künyesi (`tip: "karar"`). */
/** AİHM (HUDOC) kararının ek künyesi; yazmayan alan `null`. Öbür kaynakların künyesinde bu alan yoktur. */
export const AihmBilgisi = z.strictObject({
  dava_adi: z.string(),
  basvuru_nolari: z.array(z.string()),
  belge_turu: z.string().nullable(),
  karar_veren: z.string().nullable(),
  maddeler: z.array(z.string()).nullable(),
  sonuc: z.array(z.string()).nullable(),
  onem: z.number().int().min(1).nullable(),
  dil: z.string().nullable(),
  ceviren: z.string().nullable(),
  ecli: z.string().nullable(),
});

export const Kunye = z.strictObject({
  tip: z.literal("karar"),
  kaynak: z.string(),
  kimlik: z.string(), // "<kaynak>:<id>"
  tur: z.string(), // Bedesten itemType, "YARGITAY", "AYM_NORM" ya da "AYM_BIREYSEL"
  mahkeme: z.string(),
  daire: z.string().nullable().default(null),
  esas_no: z.string(),
  karar_no: z.string().nullable().default(null), // AYM bireysel başvuru sonuçlarında olmayabilir
  karar_tarihi: Tarih.nullable().default(null),
  resmi_link: ResmiLink,
  tr_uri: TrUri.nullable().default(null),
  ilk_derece_kaynagi: z.enum(ILK_DERECE_KAYNAKLARI).nullable().default(null),
  alt_mahkeme: AltMahkeme.nullable().default(null),
  es_kimlikler: z.array(z.string()).default([]),
  aihm: AihmBilgisi.optional(),
  ...ArsivAlanlari,
  ...Ayrilmis,
});
export type Kunye = z.infer<typeof Kunye>;

/**
 * `mevzuat_ara` içerik (madde düzeyi) aramasının bir isabeti (Görev 12b): `madde_no` arşivin parça numarası (`"49"`, `"5_a"`, `"53_ç"`, `"gecici_5"`, `"ek_2"`, `"mukerrer_298"`), `tr_uri` maddenin
 * adresi (`…/m<n>`, önekli maddede `…/gecici-m<n>`; harfi adreste başka maddenin harfine katlanan madde (`53/Ç` → `m53-c`) ve adresi kurulamayan belge için `null`), `alinti` en çok 400 karakterlik
 * (maskeli) parça alıntısı, `skor` arşivin sıra birleştirme (RRF) skoru ya da atıf anahtar eşleşmesi (1): canlı sıralamayla KARŞILAŞTIRILMAZ.
 */
export const EslesenMadde = z.strictObject({
  madde_no: z.string(),
  tr_uri: TrUri.nullable(),
  alinti: z.string(),
  skor: z.number().min(0),
});
export type EslesenMadde = z.infer<typeof EslesenMadde>;

/** Mevzuat künyesi (`tip: "mevzuat"`). `eslesen_maddeler` (isteğe bağlı): yalnız `mevzuat_ara` içerik aramasında, eşleşen madde parçaları. */
export const MevzuatKunye = z.strictObject({
  tip: z.literal("mevzuat"),
  kaynak: z.string(),
  kimlik: z.string(), // "bedesten_mevzuat:<mevzuatId>" ya da "mevzuat_gov:<tur>.<tertip>.<no>"
  mevzuat_no: z.string(),
  ad: z.string(),
  tur: z.string(),
  tertip: z.string().nullable().default(null),
  rg_tarihi: Tarih.nullable().default(null),
  rg_sayisi: z.string().nullable().default(null),
  gerekce_id: z.string().nullable().default(null),
  resmi_link: ResmiLink,
  tr_uri: TrUri.nullable().default(null),
  eslesen_maddeler: z.array(EslesenMadde).nullable().optional(),
  ...ArsivAlanlari,
  ...Ayrilmis,
});
export type MevzuatKunye = z.infer<typeof MevzuatKunye>;

const KanunNo = z.string().regex(/^[0-9]{1,5}$/, "kanun 1–5 haneli kanun numarasıdır");
/** En az bir boşluk olmayan karakter. Açıkça sayılanlar `\s`in dilden dile değişen üyeleridir (U+FEFF yalnız JS'te boşluktur): üç ayna aynı deseni taşır. */
const DoluMetin = z.string().regex(/[^\s\u001C-\u001F\u0085\uFEFF]/u, "boş olamaz");
/** Yakın maddenin yeri: ya `tr_uri` ya da (adresi olmayan 1960 öncesi kanunda) `kanun` ile `madde` birlikte. `madde`, `mevzuat_getir`in `madde` alanındaki yazımdır (`ek 2`, `179/B`). */
const YakinMaddeYeri = {
  tr_uri: TrUri.nullable().optional(),
  kanun: KanunNo.nullable().optional(),
  madde: z.string().min(1).max(20).nullable().optional(),
  baslik: z.string().min(1).max(60).nullable().optional(),
};
function yerKurali(y: { tr_uri?: string | null; kanun?: string | null; madde?: string | null }, ctx: z.RefinementCtx): void {
  const [adres, kanun, madde] = [y.tr_uri, y.kanun, y.madde].map((d) => (d ?? null) !== null);
  if (adres ? kanun || madde : !(kanun && madde)) {
    ctx.addIssue({ code: "custom", message: "ya tr_uri ya da kanun ile madde birlikte yazılır", path: ["tr_uri"] });
  }
}

/**
 * `mevzuat_ara` konu aramasında konuya yakın OLABİLECEK madde (tasarım 2026-12-24-konu-aramasi §3); eşleşmiş madde değildir (o `eslesen_maddeler`dedir). `neden`: `sozluk` (`soz` konu sözlüğünün
 * tutan sözüdür), `kanun_dili` (ajanın yazdığı kanundaki adla bulundu), `kanun_ici` (bulunan kanunun öbür maddeleri: `maddeler` = `madde numarası + başlık`, `; ` ile ayrılır).
 */
export const YakinMadde = z.discriminatedUnion("neden", [
  z.strictObject({ neden: z.literal("sozluk"), soz: DoluMetin, ...YakinMaddeYeri }).superRefine(yerKurali),
  z.strictObject({ neden: z.literal("kanun_dili"), ...YakinMaddeYeri }).superRefine(yerKurali),
  z.strictObject({ neden: z.literal("kanun_ici"), kanun: KanunNo, maddeler: DoluMetin }),
]);
export type YakinMadde = z.infer<typeof YakinMadde>;

/** Resmî Gazete kalemi (`tip: "rg"`). PDF kaleminde `sira === 0`. `sonraki_bolum`: yalnız uzun kalemin metni okunurken, sıradaki bölümün adresi (`tr://rg/…/b<k>`); son bölümde yoktur, arşive yazılmaz. */
export const RGKalemi = z.strictObject({
  tip: z.literal("rg"),
  kaynak: z.string(),
  kimlik: z.string(),
  tarih: Tarih,
  mukerrer: z.number().int().min(1).nullable().default(null),
  sira: Sayac,
  baslik: z.string(),
  url: z.string(),
  bicim: z.enum(RG_BICIMLERI),
  resmi_link: ResmiLink,
  tr_uri: TrUri.nullable().default(null),
  sonraki_bolum: TrUri.nullable().optional(),
  ...ArsivAlanlari,
  ...Ayrilmis,
});
export type RGKalemi = z.infer<typeof RGKalemi>;

/**
 * Kurum belgesinin metni verilebilir mi (listede de belgede de aynı anlam): `acilabilir` metni okunur; `izinli_bolumler` yalnız izinli bölümleri verilir; `verilmiyor` metni bilerek verilmez;
 * `okunamadi` biçimi okunamıyor (eski `.doc`, zip, görüntü PDF). Son ikisinde resmî bağlantı kalır.
 */
export const METIN_DURUMLARI = ["acilabilir", "izinli_bolumler", "verilmiyor", "okunamadi"] as const;
export type MetinDurumu = (typeof METIN_DURUMLARI)[number];

/**
 * Tek karar olmayan kurum belgesi (`tip: "kurum_belgesi"`): onlarca kararı taşıyan bülten gibi. `eslesen_bolumler` (isteğe bağlı): yalnız konu aramasında, eşleşen bölümlerin başlıkları.
 * O aramaya özgüdür, künyenin parçası değildir: 30 günlük künye deposuna (`kunyeKaydet`) YAZILMAZ, künye bu alan eklenmeden kaydedilir; yoksa başka sorgunun eşleşmesi bu belgenin künyesiymiş gibi dönerdi.
 */
export const KurumBelgesi = z.strictObject({
  tip: z.literal("kurum_belgesi"),
  kaynak: z.string(),
  kimlik: z.string(), // "reklam:374", "spk:2026-92"
  kurum: z.string(), // "Reklam Kurulu"
  tur: z.string(),
  sayi: z.string().nullable().default(null),
  tarih: Tarih.nullable().default(null), // kaynak yazmıyorsa null; tahmin edilmez
  baslik: z.string().min(1),
  metin_durumu: z.enum(METIN_DURUMLARI),
  resmi_link: ResmiLink,
  tr_uri: TrUri.nullable().default(null),
  eslesen_bolumler: z.array(z.string().min(1).max(300)).min(1).max(10).nullable().optional(),
  ...ArsivAlanlari,
  ...Ayrilmis,
});
export type KurumBelgesi = z.infer<typeof KurumBelgesi>;

/** `resmi_veri` ögesinin türü; yanıtın «hukuki dayanak değildir» notu buna göre yazılır (`resmi-veri/kaynaklar.ts`). */
export const VERI_TURLERI = ["istatistik", "acik_veri", "meclis_karari", "uluslararasi_belge", "sicil_kaydi", "yayin"] as const;
export const VeriTuru = z.enum(VERI_TURLERI);
export type VeriTuru = z.infer<typeof VeriTuru>;

/**
 * Kanun ve karar olmayan resmî veri (`tip: "resmi_veri"`): antlaşma metni, istatistik dosyası, sözleşmenin taraf tablosu. `tr://` adresi yoktur, künye deposuna ve arşive yazılmaz.
 * `bilgi`: kaynağa özgü alanlar (dil, belge numarası, lisans).
 */
export const ResmiVeri = z.strictObject({
  tip: z.literal("resmi_veri"),
  kaynak: z.string(),
  kimlik: z.string(), // "disisleri_arsiv:1771972403"
  kurum: z.string(),
  veri_turu: VeriTuru,
  tarih: Tarih.nullable().default(null), // kaynak yazmıyorsa null; dosya damgasından ve adresten çıkarılmaz
  baslik: z.string().min(1).max(600),
  metin_durumu: z.enum(METIN_DURUMLARI),
  resmi_link: ResmiLink,
  bilgi: z.record(z.string(), z.string().max(4000)).refine((b) => Object.keys(b).length <= 12, "bilgi en çok 12 alan taşır"),
});
export type ResmiVeri = z.infer<typeof ResmiVeri>;

/**
 * Madde ağacı düğümü (`tip: "madde_dugumu"`). Bölüm düğümlerinde `madde_no` null.
 *
 * Özyineleme TS'in tür çıkarımını kıracağından çıktı tipi elle yazılır; `cocuklar` alanının
 * gövdesi derlenirken şemanın bu arayüzle uyumu denetlenir.
 */
export interface MaddeDugumu {
  tip: "madde_dugumu";
  madde_id: string;
  madde_no: string | null;
  baslik: string;
  cocuklar: MaddeDugumu[];
  validity_signal: null;
  bayatlik: null;
  consensus_signal: null;
}
export const MaddeDugumu = z.strictObject({
  tip: z.literal("madde_dugumu"),
  madde_id: z.string(),
  madde_no: z.string().nullable().default(null),
  baslik: z.string(),
  get cocuklar(): z.ZodDefault<z.ZodArray<z.ZodType<MaddeDugumu>>> {
    return z.array(MaddeDugumu).default([]);
  },
  ...Ayrilmis,
});

/**
 * `kunye_dogrula` sonucu (`tip: "dogrulama"`, Task 16). `resmi_link` isteğe bağlıdır. `dogrulama_kaynagi` (isteğe bağlı, Görev 12b): `arsiv` = bulgu arşivdeki künyeden geldi
 * (canlı kaynak kanıt vermedi); `canli`/yok = canlı kaynak. Arşivde bulunmamak yokluk kanıtı DEĞİLDİR: `bulunamadi` yalnız canlı kaynağın kesin boş yanıtıyla verilir.
 * `alinti` (isteğe bağlı): kanun atfında bulunan maddenin ya da fıkranın sözü, fıkra kesin ayrılamadıysa maddenin başı; `atif.alinti` (sorulan söz) ve `alinti_eslesir` ile ilgisi yoktur.
 */
export const DogrulamaSonucu = z.strictObject({
  tip: z.literal("dogrulama"),
  atif: z.record(z.string(), z.unknown()),
  var: Uclu,
  kunye_eslesir: Uclu,
  alinti_eslesir: Uclu,
  yururlukte: z.enum(YURURLUKTE_DEGERLERI),
  hata_kodu: z.enum(HATA_KODLARI).nullable().default(null),
  resmi_link: z.string().nullable().default(null),
  dogrulama_kaynagi: z.enum(KUNYE_DOGRULAMA_KAYNAKLARI).nullable().optional(),
  alinti: z.string().min(1).max(300).nullable().optional(),
  /** Bulunan hükmün metni (Tur 31); `kapsam`: fıkranın mı maddenin mi. Yalnız kanun, yönetmelik ve tebliğ atfında. */
  hukum: z.strictObject({ metin: z.string().min(1).max(700), kapsam: z.enum(["fikra", "madde"]), kesildi: z.boolean() }).nullable().optional(),
  ...Ayrilmis,
});
export type DogrulamaSonucu = z.infer<typeof DogrulamaSonucu>;

/** Bir kota kaleminin o anki durumu: dönemdeki (akış) ya da saklanan (stok) miktar ve kodda duran tavan. */
export const ArsivKotaOlcusu = z.strictObject({ kullanilan: Sayac, tavan: Sayac });
/**
 * `is_durumu` satırından yalnız izin listesindeki, düz (metin/sayı/mantıksal/null) alanlar + `guncelleme`. İç içe nesne, uzun metin ve belge içeriği taşımaz
 * (`arsiv/saglik.ts` `ICE_AKTARMA_ALANLARI`, `TOHUM_ALANLARI`).
 */
export const ArsivIsDurumu = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));

/**
 * `kaynak_saglik` sonucunun `kaynak: "arsiv"` ögesindeki arşiv bölümü (Görev 13; spec §6, §8.1). Yalnız sayılar, durum adları ve tarihler taşır: sorgu metni, belge metni, kimlik listesi yok.
 * `null` = kayıt yok ya da okunamadı (okunamadıysa `sorgu_yorumu.notlar`da `arsiv_okunamadi: <alan>` ya da `dlq_sayisi_okunamadi: <sebep>` vardır); uydurma 0 yazılmaz.
 *   - `sicak_parca`: sıcak D1 `parca` satır sayısı (son gece sayımı; taze satır yoksa o anki). `soguk_kunye`: soğuk D1 `kunye` sayısı (tablo yalnız eklenir: en büyük rowid). `vektor_bekleyen`: vektörü bekleyen belge sayısı.
 *   - `dlq`: ölü mektup kuyruğundaki bekleyen ileti sayısı (`Queue.metrics().backlogCount`).
 *   - `gece_vektor`: gece yeniden kuyruklamanın `rowid` imleci, belge başına deneme sayacı tutulan belge sayısı ve eşik aşıldığı için atlanan belge sayısı.
 *   - `ice_aktarma`, `tohum`: ilgili `is_durumu` satırının izin listesindeki alanları. `takip`: günlük takibin son günü, son çalıştırma özeti, bekleyen aday ve kalıcı hata sayıları, fihristi bulunamayan günler.
 *   - `kota`: altı kalemin (`vektor_saklanan`, `d1_yazilan_satir`, `vektor_sorgu_gunluk`, `r2_bayt`, `d1_okunan_satir`, `gomme_parca_aylik`) `{kullanilan, tavan}` değeri. Bir kalem `null` ise o kalemin sayacı bozuktur (negatif/kesirli/metin; nota
 *     `arsiv_okunamadi: kota:<kalem>` düşer); diğer kalemler etkilenmez.
 */
export const ArsivSagligi = z.strictObject({
  sicak_parca: Sayac.nullable(),
  soguk_kunye: Sayac.nullable(),
  vektor_bekleyen: Sayac.nullable(),
  dlq: Sayac.nullable(),
  gece_vektor: z.strictObject({ imlec: Sayac.nullable(), hata_sayaci: Sayac, atlanan: Sayac }).nullable(),
  ice_aktarma: ArsivIsDurumu.nullable(),
  tohum: ArsivIsDurumu.nullable(),
  takip: z
    .strictObject({
      son_gun: z.string().nullable(),
      son_ozet: z
        .strictObject({
          zaman: z.string().nullable(),
          gun_ilk: z.string().nullable(),
          gun_son: z.string().nullable(),
          istek: Sayac.nullable(),
          guncellenen: Sayac.nullable(),
          /** Aday olmadan, yedi gündür okunmadığı için yeniden okunan yönetmelik ve tebliğ. Özeti eski sürüm yazdıysa null. */
          tazelenen: Sayac.nullable().optional(),
          bekleyen: Sayac.nullable(),
          uyarilar: z.record(z.string(), Sayac),
        })
        .nullable(),
      bekleyen: Sayac.nullable(),
      hatalar: z.strictObject({ sayac: Sayac, atlanan: Sayac, bulunamayan: Sayac, kesilen: Sayac }).nullable(),
      gunler_yok: z.array(z.string()),
    })
    .nullable(),
  kota: z
    .strictObject({
      vektor_saklanan: ArsivKotaOlcusu.nullable(),
      d1_yazilan_satir: ArsivKotaOlcusu.nullable(),
      vektor_sorgu_gunluk: ArsivKotaOlcusu.nullable(),
      r2_bayt: ArsivKotaOlcusu.nullable(),
      d1_okunan_satir: ArsivKotaOlcusu.nullable(),
      gomme_parca_aylik: ArsivKotaOlcusu.nullable(),
    })
    .nullable(),
});
export type ArsivSagligi = z.infer<typeof ArsivSagligi>;

/**
 * `kaynak_saglik` sonucu (`tip: "saglik"`, Task 17). `arsiv` (isteğe bağlı, Görev 13) YALNIZ `kaynak: "arsiv"` ögesinde bulunur (kaynak ögelerinde yoktur): `saglik` o ögede `saglikli`
 * (bütün okumalar başarılı) ya da `bozuk` (en az bir D1 okuması düştü) olur.
 */
export const SaglikSonucu = z.strictObject({
  tip: z.literal("saglik"),
  kaynak: z.string(),
  saglik: z.enum(SAGLIK_DEGERLERI),
  son_kanarya: z.record(z.string(), z.unknown()).nullable().default(null),
  canli_toplam: Sayac.nullable().default(null),
  payda_notu: z.string().nullable().default(null),
  arsiv: ArsivSagligi.nullable().optional(),
  ...Ayrilmis,
});
export type SaglikSonucu = z.infer<typeof SaglikSonucu>;

// --- uyum sonucu (`uyum_kontrol`, `sema_tara`; uyum katmanı spec §5.4) -------------------------------------------------------

/**
 * Dayanak: katalogdaki dayanak + `resmi_link` (kaynak sitedeki sayfa). Katalogdaki `tertip` ve (isteğe bağlı) `resmi_link` alanları yanıtta YOKTUR: bağlantı onlardan kurulur
 * (`uyum/resmi-link.ts`); dayanak bir `resmi_link` ya da `tertip` taşımıyorsa null (o zaman `mevzuat_getir(tr_uri)` kullanılır). Kanun numarasından tertip çıkarılmaz.
 */
export const UyumDayanagi = Dayanak.omit({ tertip: true, resmi_link: true }).extend({
  resmi_link: z.string().nullable(),
  // takvimde var olan gün (zarf `Tarih`): `2026-02-30` zarf JSON Şemasında (`format: date`) ve Python'da reddedilirdi, katalog zod'u yalnız deseni sınar (R4 M-5)
  dogrulama_tarihi: Tarih.nullable(),
});
export type UyumDayanagi = z.infer<typeof UyumDayanagi>;

/** Kuralın yükümlülüğüne getirilen kanuni istisna: dayanağı `resmi_link` ile birlikte. İstisna kuralı yanıttan çıkarmaz: şartlarının bulunup bulunmadığını ajan değerlendirir. */
export const UyumIstisna = Istisna.extend({ dayanak: UyumDayanagi });
export type UyumIstisna = z.infer<typeof UyumIstisna>;

/** Yükümlülük kaydı: motorun `YukumlulukKaydi`si (durumu `taslak` olan kural buraya hiçbir zaman girmez) + dayanaklarda `resmi_link`. */
export const UyumYukumlulugu = z.strictObject({
  kimlik: z.string(),
  surum: z.number().int().min(1),
  baslik: z.string(),
  alan: z.enum(KURAL_ALANLARI),
  yukumluluk: z.string(),
  parametreler: z.array(Parametre),
  dayanaklar: z.array(UyumDayanagi).min(1),
  durum: z.enum(DONEN_DURUMLAR),
  lisans_gerektirir: z.boolean(),
  celiski_taramasi: z.enum(CELISKI_TARAMALARI),
  celiski_notu: CeliskiNotu.nullable(),
  /**
   * Kuralın inceleme durumunun düz cümlesi (`durum` ve `celiski_taramasi`nden türer), ör. "ajan incelemeli; hukukçu onaylı değil; çelişki taraması kısmi — canlı Kurul/içtihat
   * taraması yapılmadı". Tam taramaymış gibi görünmesin diye her tam kayıtta yazılıdır.
   */
  inceleme_notu: z.string().min(1),
  /** Dayanak doğrulaması 180 günden eski: yanıtta `bayat_kural:<kimlik>` uyarısı da vardır (istisna dayanakları dâhil). */
  bayat: z.boolean(),
  /** Kuralın kanuni istisnaları (kuralda yoksa boş). */
  istisnalar: z.array(UyumIstisna).default([]),
});
export type UyumYukumlulugu = z.infer<typeof UyumYukumlulugu>;

/** Tetiği "bilinmiyor" olan kural: `netlestiren_alanlar` bilinirse sonuç belli olur, `tetik` hangi değerin kuralı geçerli kıldığını gösterir (kuralın tetiği olduğu gibi). */
export const UyumKosullu = UyumYukumlulugu.extend({
  netlestiren_alanlar: z.array(z.enum(PROFIL_ALANLARI)),
  tetik: z.record(z.string(), z.unknown()),
});
export type UyumKosullu = z.infer<typeof UyumKosullu>;

/**
 * Kuralın özeti: yanıt boyut hedefi aşılınca tam kayıt yerine bu yazılır (`yukumlulukler_ozeti`, `kosullu_ozeti`, `veri_yeri.gerekce_ozeti`). Özet yükümlülük metnini, alıntıları ve
 * parametreleri TAŞIMAZ ama kuralın KAYNAĞINA giden adresleri taşır (`dayanak_tr_uri`: `mevzuat_getir(tr_uri)` ile resmî metne ulaşılır), kuralın durumunu (`durum`, `bayat`) ve
 * `lisans_gerektirir` bilgisini (insan incelemesi ipucunun hangi kuraldan geldiği görünsün diye) da söyler. Hiçbir kural özetten de düşmez.
 */
export const UyumKuralOzeti = z.strictObject({
  kimlik: z.string(),
  /** Kuralın dayandığı maddelerin kısa yazımı (`6698 m.5, m.6`): yalnız adresi görünen maddeyi ajan kullanıcıya yazmıyor. 27 Aralık 2026'dan önceki yanıtta yoktur. */
  madde: z.string().nullable().optional(),
  /** Kuralın sürümü: karar kaydındaki sürümle karşılaştırılır (`docs/karar-kaydi.md`). */
  surum: z.number().int().min(1),
  baslik: z.string(),
  alan: z.enum(KURAL_ALANLARI),
  durum: z.enum(DONEN_DURUMLAR),
  /** Dayanak doğrulaması 180 günden eski (özetteki kural için de `bayat_kural:<kimlik>` uyarısı vardır). */
  bayat: z.boolean(),
  lisans_gerektirir: z.boolean(),
  /** Çelişki taraması durumu (`kismi`: yalnız ikincil kaynaklardan; canlı Kurul/içtihat taraması yapılmadı). Özet "tam tarandı" izlenimi vermesin diye özette de yazılıdır. */
  celiski_taramasi: z.enum(CELISKI_TARAMALARI),
  /** Kuralın dayanaklarının `tr_uri` adresleri (tekrarsız, kuraldaki sırayla); alıntı, parmak izi ve bağlantı yoktur. */
  dayanak_tr_uri: z.array(UyumTrUri).min(1),
  /** Kural koşulluysa bilinmesi gereken profil alanları; tetiklenmiş kuralda boş. */
  netlestiren_alanlar: z.array(z.enum(PROFIL_ALANLARI)),
  /**
   * Tam kayıtta ne olduğu (son inceleme R2 I-1): kuralın `celiski_notu`'su var mı (yürürlük/iptal/Kurul notu gibi; özet notu taşımaz), kaç kanuni `istisna`sı ve kaç makinece kontrol edilebilir `parametre`si var.
   * Ajan hangi kuralların tam kaydını isteyeceğine (`kimlikler`) buna bakarak karar verir.
   */
  celiski_notu_var: z.boolean(),
  istisna_sayisi: Sayac,
  parametre_sayisi: Sayac,
});
export type UyumKuralOzeti = z.infer<typeof UyumKuralOzeti>;

/**
 * Alan grubu: yanıt boyut hedefi çok kural yüzünden aşılınca tam kaydı ve kural başına özeti yazılamayan kuralların `alan` bazında sıkıştırılmış hâli. `sayi` o alandaki TÜM kuralları
 * sayar (hiçbiri düşmez); `kimlikler` kuralların ilk birkaçının kimliğini listeler, `saklama` bölümü olan yanıtta sığdıkça hepsininkini (`sayi`dan azsa liste kırpılmıştır: kalanlara
 * `alanlar` süzgeciyle ulaşılır); `netlestiren_alanlar`
 * (koşullu kurallarda) bu kuralların tetiğini çözecek profil alanlarının birleşimidir (çok kuralı çözen önce). Tetiklenmiş yükümlülük gruplarında boştur.
 */
export const UyumKuralGrubu = z.strictObject({
  alan: z.enum(KURAL_ALANLARI),
  sayi: z.number().int().min(1),
  netlestiren_alanlar: z.array(z.enum(PROFIL_ALANLARI)),
  kimlikler: z.array(z.string()),
});
export type UyumKuralGrubu = z.infer<typeof UyumKuralGrubu>;

export const UYUM_TETIK_DURUMLARI = ["tetiklendi", "bekliyor"] as const;

/**
 * `veri_yeri` hükmünü belirleyen kural ve KAYNAĞI. Yalnız `yukumlulukler[]`/`kosullu[]`da tam kaydı bulunmayan gerekçe kuralları için yazılır (`alanlar` süzgeci dışında
 * kaldıkları için; süzgeç içindeki gerekçe kuralları `yukumlulukler`/`kosullu` kayıtlarında ve özetlerindedir): hüküm hiçbir zaman kaynaksız kalmaz. Bütçeyi aşan süzgeç dışı gerekçe
 * kuralları `UyumVeriYeri.gerekce_ozeti` özetiyle (kaynak adresleriyle) döner.
 */
export const UyumVeriYeriKurali = z.strictObject({
  kimlik: z.string(),
  baslik: z.string(),
  alan: z.enum(KURAL_ALANLARI),
  durum: z.enum(DONEN_DURUMLAR),
  /** Dayanak doğrulaması 180 günden eski. */
  bayat: z.boolean(),
  celiski_taramasi: z.enum(CELISKI_TARAMALARI),
  /** Bkz. `UyumYukumlulugu.inceleme_notu`. */
  inceleme_notu: z.string().min(1),
  /** `tetiklendi`: tetiği sağlandı; `bekliyor`: tetiği bilinmeyen profil alanlarına bağlı (hüküm bu yüzden `belirlenemedi` olabilir). */
  tetik_durumu: z.enum(UYUM_TETIK_DURUMLARI),
  dayanaklar: z.array(UyumDayanagi).min(1),
});
export type UyumVeriYeriKurali = z.infer<typeof UyumVeriYeriKurali>;

export const UyumVeriYeri = z.strictObject({
  deger: z.enum(VERI_YERLERI),
  /** Değeri belirleyen kural kimlikleri (`belirlenemedi` ise tetiklenenler + bekleyenler). */
  gerekce: z.array(z.string()),
  /** `gerekce` kurallarından `alanlar` süzgecinin dışında kalanların (yani `yukumlulukler[]`/`kosullu[]`da ve onların özetlerinde olmayanların) dayanaklı kaydı. */
  gerekce_kurallari: z.array(UyumVeriYeriKurali).default([]),
  /** Süzgeç dışı gerekçe kurallarından yanıt boyut hedefi yüzünden tam kaydı yazılamayanların özeti (kaynak adresleriyle); yoksa boş. Süzgeç içindeki gerekçe kuralı özetleri `*_ozeti` listelerindedir. */
  gerekce_ozeti: z.array(UyumKuralOzeti).default([]),
  /** Değerin ne anlama geldiği ve gelmediği (`belirlenemedi`: "çözülmedi"; hiçbir değer "uygundur" demek değildir). */
  aciklama: z.string(),
});
export type UyumVeriYeri = z.infer<typeof UyumVeriYeri>;

/** `alanlar` süzgecinin DIŞINDA kalan ama `veri_yeri` gerekçesinde geçen kural bekliyor (tetiği bilinmiyor) ya da bayat. */
export const UyumVeriYeriFiltreDisi = z.strictObject({
  kimlik: z.string(),
  neden: z.enum(["tetik_bilinmiyor", "bayat"]),
  netlestiren_alanlar: z.array(z.enum(PROFIL_ALANLARI)),
});
export type UyumVeriYeriFiltreDisi = z.infer<typeof UyumVeriYeriFiltreDisi>;

/** Katalog dışı işaretçi: `kapsam_disi` konusu için `mevzuat_ara` sonucu. DOĞRULANMAMIŞTIR; yükümlülük değildir ve `yukumlulukler[]`e girmez. */
export const UyumIsaretcisi = MevzuatKunye.extend({ dogrulanmamis: z.literal(true), konu: z.string() });
export type UyumIsaretcisi = z.infer<typeof UyumIsaretcisi>;

/** `sema_tara` işareti (sütun ya da paket). Bir işaretin YOKLUĞU bulgu değildir. */
export const UyumSemaIsareti = z.strictObject({
  /** `"tablo.sutun"` ya da `"paket:ad"`. */
  yer: z.string(),
  sinif: z.string(),
  ozel_nitelikli: z.boolean(),
  guven: z.enum(["yuksek", "orta"]),
  /** Yalnız paketlerde dolu; sütunlarda null. */
  yurt_disi: z.boolean().nullable().default(null),
  /** Yalnız paketlerde: `yurt_disi` değeri doğrulanmadı (`false` "aktarım yok" DEMEK DEĞİLDİR); aksi hâlde null. */
  dogrulanmadi: z.literal(true).nullable().default(null),
});
export type UyumSemaIsareti = z.infer<typeof UyumSemaIsareti>;

/** Taramanın neyi okuyabildiği (işaret yokluğu ile "hiçbir şey okunmadı" ayrımı). */
export const UyumSemaTaranan = z.strictObject({ tablo: Sayac, sutun: Sayac, paket: Sayac });
export type UyumSemaTaranan = z.infer<typeof UyumSemaTaranan>;

/** Taramanın profile katkısı ve sonucu (kaynağıyla). Verilen alan önceliklidir; çelişki `celisiyor` ile açıkça söylenir. */
export const UyumProfilKatkisi = z.strictObject({
  alan: z.enum(PROFIL_ALANLARI),
  /** Taramanın önerdiği değer (`true`, ya da çocuk kullanıcı için `"bilinmiyor"`). */
  deger: z.union([z.boolean(), z.literal("bilinmiyor")]),
  /** Profilde bu alan için verilmiş değer; verilmediyse null. */
  verilen: z.union([z.boolean(), z.literal("bilinmiyor")]).nullable(),
  /** `true`: taramanın değeri kullanılan profile yazıldı (alan boştu ya da `"bilinmiyor"`ydu). `false`: verilen değer önceliklidir ve korundu. */
  uygulandi: z.boolean(),
  /** Verilen değer taramanın bulgusuyla çelişiyor (yalnız `uygulandi: false` iken `true` olabilir). */
  celisiyor: z.boolean(),
  /** Katkıyı doğuran işaretlerin sayısı ve ilk 10'u (yuksek güven önce); `yer` tablo.sutun ya da paket:ad. */
  kaynak_sayisi: Sayac,
  kaynaklar: z.array(z.strictObject({ yer: z.string(), guven: z.enum(["yuksek", "orta"]) })),
});
export type UyumProfilKatkisi = z.infer<typeof UyumProfilKatkisi>;

// --- saklama yanıtı ve kaynak nöbeti (uyum katmanı ikinci tur, tasarım 2026-12-23 §4 ve §6) ---

/** `tek_sure` ve `aralik` en az bir sayı taşır; öbür durumlarda tek sayı verilmez (`en_az` ve `en_cok` null olur): süreler `sureler`dedir. */
export const SAKLAMA_DURUMLARI = ["tek_sure", "aralik", "birden_cok_baslangic", "sure_celiskisi", "metinde", "sure_yok", "kosullu"] as const;
export type SaklamaDurumu = (typeof SAKLAMA_DURUMLARI)[number];
export const SAKLAMA_ROLLERI = ["en_az", "en_cok"] as const;
export const SAKLAMA_BIRIMLERI = ["yil", "ay", "gun"] as const;
export const NOBET_DURUMLARI = ["guncel", "guncel_degil"] as const;
export const NOBET_NEDENLERI = ["alinti_yok", "madde_yok", "metin_degisti"] as const;
export type NobetNedeni = (typeof NOBET_NEDENLERI)[number];

const SaklamaMiktari = z.number().positive();
const SaklamaBirimi = z.enum(SAKLAMA_BIRIMLERI);
const SaklamaTavani = z.strictObject({ deger: SaklamaMiktari, birim: SaklamaBirimi });

/** Bir kuralın bir kayıt türüne yazdığı süre. Sayı ve başlangıç yalnız kuralın parametresinden gelir; `baslangic: null` kuralda yazmıyor demektir. */
export const SaklamaSuresi = z.strictObject({
  kimlik: z.string(),
  parametre: z.string(),
  rol: z.enum(SAKLAMA_ROLLERI),
  deger: SaklamaMiktari,
  birim: SaklamaBirimi,
  baslangic: z.string().nullable(),
  dayanak_tr_uri: z.array(UyumTrUri).min(1),
  /** Kural koşullu: süre, `netlestiren_alanlar` bilinirse kesinleşir. */
  bekliyor: z.boolean(),
});
export type SaklamaSuresi = z.infer<typeof SaklamaSuresi>;

/** Bir kayıt türünün saklama bilgisi. `adresler` istisna dayanaklarını da taşır. */
export const SaklamaKaydi = z
  .strictObject({
    kayit: z.string(),
    ad: z.string(),
    durum: z.enum(SAKLAMA_DURUMLARI),
    en_az: SaklamaTavani.nullable(),
    en_cok: SaklamaTavani.nullable(),
    sureler: z.array(SaklamaSuresi),
    kurallar: z.array(z.string()),
    adresler: z.array(UyumTrUri),
    netlestiren_alanlar: z.array(z.enum(PROFIL_ALANLARI)),
    aciklama: z.string(),
  })
  .superRefine((k, ctx) => {
    if (k.durum === "tek_sure" || k.durum === "aralik") {
      if (k.en_az === null && k.en_cok === null) ctx.addIssue({ code: "custom", message: `durum=${k.durum} iken en_az ya da en_cok yazılmalı`, path: ["en_az"] });
      return;
    }
    for (const alan of ["en_az", "en_cok"] as const) {
      if (k[alan] !== null) ctx.addIssue({ code: "custom", message: `durum=${k.durum} iken ${alan} null olmalı (tek sayı verilmez)`, path: [alan] });
    }
  });
export type SaklamaKaydi = z.infer<typeof SaklamaKaydi>;

/**
 * `ne_kadar_saklanir` sorusunun yanıtı. `donmeyen`: kuralı bu profilde dönmeyen kayıt türleri; `kuralsiz`: katalogda süre kuralı olmayan kayıtlar. İkisi de
 * «saklama gerekmez» demek değildir. `uyari` her yanıttaki sabit cümledir.
 */
export const UyumSaklama = z.strictObject({
  kayitlar: z.array(SaklamaKaydi),
  donmeyen: z.array(z.strictObject({ kayit: z.string(), ad: z.string(), kurallar: z.array(z.string()) })),
  kuralsiz: z.array(z.strictObject({ ad: z.string(), adres: UyumTrUri.nullable() })),
  uyari: z.string(),
});
export type UyumSaklama = z.infer<typeof UyumSaklama>;

/**
 * Kaynak nöbeti: dönen kuralların dayandığı kanunlar en son ne zaman okundu, hangisinin kaynağı değişti. `son_denetim` dayanılan kanunların son okumalarının EN ESKİSİDİR;
 * `guncel_degil` iken kaynağın aynı kaldığı söylenemez; `guncel` tarihsiz yazılamaz. `maddeler`: "6563 m.11".
 */
export const KaynakNobeti = z
  .strictObject({
    durum: z.enum(NOBET_DURUMLARI),
    son_denetim: Tarih.nullable(),
    degisen: z.array(z.strictObject({ kimlik: z.string(), maddeler: z.array(z.string()), neden: z.enum(NOBET_NEDENLERI), ilk_gorulme: Tarih })),
  })
  .superRefine((n, ctx) => {
    if (n.durum === "guncel" && n.son_denetim === null) ctx.addIssue({ code: "custom", message: "durum=guncel iken son_denetim yazılmalı", path: ["son_denetim"] });
  });
export type KaynakNobeti = z.infer<typeof KaynakNobeti>;

/**
 * `uyum_kontrol` / `sema_tara` sonucu (`tip: "uyum"`). Sonuç, analizin kendisidir: yükümlülük listesi boş olabilir ve BOŞ LİSTE "yükümlülük yok" ya da
 * "uygundur" DEMEK DEĞİLDİR (`katalog_kapsami` neyin değerlendirildiğini söyler). Hiçbir alan hukuki görüş değildir.
 */
export const UyumSonucu = z.strictObject({
  tip: z.literal("uyum"),
  katalog_surumu: z.string(),
  /**
   * Katalog kapsamı: dönebilir (taslak olmayan) kural sayısı ve `alanlar` süzgecinden sonra YÜKÜMLÜLÜK LİSTESİ için tetiği değerlendirilen kural sayısı (0 ise liste boştur çünkü
   * bakılacak kural yoktur). `veri_yeri_degerlendirilen_kural`: `veri_yeri` hesaplandıysa, süzgeçten bağımsız bakılan kurallardan veri yerini ETKİLEYEBİLENLERİN (`veri_yeri_etkisi`
   * olan) sayısı (0 ise katalogda veri yeri kuralı yoktur ve hüküm `belirlenemedi`dir); hesaplanmadıysa null.
   */
  katalog_kapsami: z.strictObject({ donebilir_kural: Sayac, degerlendirilen_kural: Sayac, veri_yeri_degerlendirilen_kural: Sayac.nullable().default(null) }),
  /** Değerlendirmede kullanılan profil (`sema_tara`da verilen profil + taramanın katkısı). */
  profil: z.record(z.string(), z.unknown()),
  /** Tam kayıtlı yükümlülükler (yanıt boyut hedefine sığanlar, profile özgül olanlar önce; fazlası `yukumlulukler_ozeti`nde, yanıtta `yanit_kirpildi` uyarısı ve sayılar vardır). */
  yukumlulukler: z.array(UyumYukumlulugu),
  /** Tam kayıtlı koşullu kurallar (boyut hedefine sığanlar; fazlası `kosullu_ozeti`nde). */
  kosullu: z.array(UyumKosullu),
  /** Boyut hedefi yüzünden tam kaydı yazılamayan yükümlülüklerin özeti (kimlik, başlık, alan, durum, kaynak adresleri): yoksa boş. */
  yukumlulukler_ozeti: z.array(UyumKuralOzeti).default([]),
  /**
   * Boyut hedefi yüzünden tam kaydı yazılamayan koşullu kuralların KURAL BAŞINA özeti (+ netlestiren_alanlar). Yalnız `veri_yeri` hükmünün gerekçesi olan ya da `saklama` bölümünün
   * dayandığı kurallar için yazılır (hükmün ve sürenin kaynağı `dayanak_tr_uri` ile görünür kalsın); diğer koşullu kurallar `kosullu_gruplari`ndadır. Yoksa boş.
   */
  kosullu_ozeti: z.array(UyumKuralOzeti).default([]),
  /** Boyut hedefi yüzünden tam kaydı yazılamayan ve `kosullu_ozeti`nde olmayan koşullu kuralların alan grupları (sayı, netlestiren alanlar, kimlik listesi): yoksa boş. */
  kosullu_gruplari: z.array(UyumKuralGrubu).default([]),
  /** Yalnız özetleri de bütçeye sığmayan yanıtta: özetlenemeyen yükümlülüklerin alan grupları. Veri yeri gerekçesi hiç gruplanmaz, `saklama` bölümünün dayandığı kural sığdıkça özet kalır; normalde boş. */
  yukumlulukler_gruplari: z.array(UyumKuralGrubu).default([]),
  veri_yeri: UyumVeriYeri.nullable().default(null),
  veri_yeri_filtre_disi: z.array(UyumVeriYeriFiltreDisi).default([]),
  kapsam_disi: z.array(z.string()),
  isaretciler: z.array(UyumIsaretcisi),
  sema_isaretleri: z.array(UyumSemaIsareti).nullable().default(null),
  sema_taranan: UyumSemaTaranan.nullable().default(null),
  profil_katkisi: z.array(UyumProfilKatkisi).nullable().default(null),
  ...Ayrilmis,
  /** Yalnız `ne_kadar_saklanir` sorulduysa. */
  saklama: UyumSaklama.nullable().optional(),
  kaynak_nobeti: KaynakNobeti.nullable().optional(),
});
export type UyumSonucu = z.infer<typeof UyumSonucu>;

// --- karşı görüş sonucu (`karsi_tez_tara`), dayanak durumu ve doktrin (tasarım 2026-12-23) -----------------------------------------

export const SonucTuru = z.enum(SONUC_TURLERI);
export type SonucTuru = z.infer<typeof SonucTuru>;
export const DayanakDurumAdi = z.enum(DAYANAK_DURUMLARI);
export type DayanakDurumAdi = z.infer<typeof DayanakDurumAdi>;
export const DegisiklikTuru = z.enum(DEGISIKLIK_TURLERI);
export type DegisiklikTuru = z.infer<typeof DegisiklikTuru>;
export const DegisiklikKapsami = z.enum(DEGISIKLIK_KAPSAMLARI);
export type DegisiklikKapsami = z.infer<typeof DegisiklikKapsami>;
export const BolumDurumu = z.enum(BOLUM_DURUMLARI);
export type BolumDurumu = z.infer<typeof BolumDurumu>;

const HttpsLink = z.string().regex(/^https:\/\/[^\s]+$/, "link https adresi olmalı");
const bosMetin = (s: string | null): boolean => (s ?? "").trim() === "";

/** Madde metnindeki ya da dipnotundaki değişiklik notu. `tarih` değiştiren kanunun KABUL günüdür (`iptal`de Anayasa Mahkemesi kararının günü); yürürlük daha sonra olabilir. */
export const DegisiklikNotu = z.strictObject({
  tarih: Tarih,
  /** `iptal`: iptal edilen bazen bir kaldırmadır; o zaman hüküm geri gelir, `metin`i okuyun. */
  tur: DegisiklikTuru,
  kapsam: DegisiklikKapsami,
  metin: z.string().max(200),
  /** Değiştiren düzenleme. Kanunsa yalnız numara, KHK ise `KHK-703`; girdi olarak kullanılmaz. */
  kanun_no: z.string().nullable().default(null),
  kaynak: z.enum(DEGISIKLIK_KAYNAKLARI),
});
export type DegisiklikNotu = z.infer<typeof DegisiklikNotu>;

/** Kararın andığı bir madde ve karar tarihine göre durumu. `degisiklikler`: en çok 2 not, yeni önce; `karardan_sonra_degisti`de en az biri yazılır. `denetlenemedi`de `neden` zorunludur. */
export const DayanakMaddesi = z
  .strictObject({
    kanun_no: z.string(),
    madde: z.string(),
    tr_uri: TrUri.nullable().default(null),
    durum: DayanakDurumAdi,
    degisiklikler: z.array(DegisiklikNotu).max(2),
    neden: z.string().nullable().default(null),
  })
  .superRefine((m, ctx) => {
    if (m.durum === "karardan_sonra_degisti" && m.degisiklikler.length === 0) ctx.addIssue({ code: "custom", message: "durum=karardan_sonra_degisti için değişiklik notu zorunludur", path: ["degisiklikler"] });
    if (m.durum === "denetlenemedi" && bosMetin(m.neden)) ctx.addIssue({ code: "custom", message: "durum=denetlenemedi için neden zorunludur", path: ["neden"] });
  });
export type DayanakMaddesi = z.infer<typeof DayanakMaddesi>;

/** Kararın andığı maddelerin durumu. `toplam_madde` bulunan madde sayısıdır; `kesildi` ise `maddeler` hepsini taşımaz. */
export const DayanakDurumu = z.strictObject({
  maddeler: z.array(DayanakMaddesi).max(20),
  toplam_madde: Sayac,
  kesildi: z.boolean(),
  aciklama: z.string(),
});
export type DayanakDurumu = z.infer<typeof DayanakDurumu>;

/** Makale künyesi. Özet alanı YOKTUR ve eklenmez (telif). `kaynak` künyenin alındığı yerdir. */
export const DoktrinKunyesi = z.strictObject({
  baslik: z.string(),
  yazarlar: z.array(z.string()),
  dergi: z.string(),
  yil: z.number().int().nullable().default(null),
  cilt: z.string().nullable().default(null),
  sayi: z.string().nullable().default(null),
  doi: z.string().nullable().default(null),
  link: HttpsLink,
  lisans: z.string().nullable().default(null),
  kaynak: z.enum(DOKTRIN_KAYNAKLARI),
});
export type DoktrinKunyesi = z.infer<typeof DoktrinKunyesi>;

/**
 * Arşivde bir maddeyi ANAN kararların sonuç dağılımı. `payda` metni okunan bütün kararlardır, `okunamayan` (sonucu okunamayanlar) bunun İÇİNDEDİR; sayılar ikisiyle birlikte
 * okunur. İlk derece kararları dağılıma girmez.
 */
export const KararDagilimi = z.strictObject({
  kanun_no: z.string(),
  madde: z.string(),
  payda: Sayac,
  okunamayan: Sayac,
  tur_toplamlari: z.record(SonucTuru, Sayac), // on beş türün hepsi yazılır (0 da olsa)
  satirlar: z.array(z.strictObject({ yil: z.number().int().nullable().default(null), daire: z.string(), tur: SonucTuru, sayi: Sayac })),
  kapsam: z.string(),
  sayim_tarihi: Tarih,
  surum: z.string(),
});
export type KararDagilimi = z.infer<typeof KararDagilimi>;

/**
 * Konunun sözlerinin kararda geçtiği yer (`karsi-tez/bolum.ts`), gösterme sırasıyla. `degerlendirme`: mahkemenin kendi gerekçesinin ya da hükmünün bir cümlesinde, yan yana; `belirsiz`: mahkemenin sözünde ama
 * dağınık, kimin sözü olduğu okunamadı ya da etiket bu mahkemede yazılmıyor (`konu_yeri_nedeni`). Kararın konuyu çözdüğünü GÖSTERMEZ.
 */
export const KONU_YERLERI = ["degerlendirme", "belirsiz", "degerlendirme_disinda"] as const;
export type KonuYeri = (typeof KONU_YERLERI)[number];

/** `hukum_ozeti`, `incelenen_hukum`, `karsi_oy`: metinden okunamadıysa null (`karsi_oy: null` «yok» demek değildir). `konu_yeri` yalnız konu verildiyse yazılır; `konu_yeri_nedeni` yalnız mahkemesi ya da dairesi yüzünden etiketlenmeyen kararda. `konu_alintisi`: konunun gerekçede geçtiği cümle, metinden birebir ve cümlenin sonuyla; atlanan yer «…». */
export const KarsiTezKarari = z.strictObject({
  kunye: Kunye,
  tur: SonucTuru,
  hukum_ozeti: z.string().nullable().default(null),
  incelenen_hukum: z.string().nullable().default(null),
  karsi_oy: z.boolean().nullable().default(null),
  dayanak_durumu: DayanakDurumu.nullable().default(null),
  konu_yeri: z.enum(KONU_YERLERI).nullable().optional(),
  konu_yeri_nedeni: z.string().nullable().optional(),
  konu_alintisi: z.string().nullable().optional(),
});
export type KarsiTezKarari = z.infer<typeof KarsiTezKarari>;

/** Yanıtın bir bölümü: biri düşerse öbürleri döner. `tamam` ve `kismi` veri taşır; öbür durumlarda `neden` zorunlu, `veri` isteğe bağlıdır. */
export type Bolum<T> = { durum: BolumDurumu; neden: string | null; veri: T | null };
function bolum<T extends z.ZodType>(veri: T) {
  return z.strictObject({ durum: BolumDurumu, neden: z.string().nullable().default(null), veri: veri.nullable().default(null) }).superRefine((b, ctx) => {
    const verili = b.durum === "tamam" || b.durum === "kismi";
    if (verili && b.veri === null) ctx.addIssue({ code: "custom", message: `durum=${b.durum} için veri zorunludur`, path: ["veri"] });
    if (!verili && bosMetin(b.neden)) ctx.addIssue({ code: "custom", message: `durum=${b.durum} için neden zorunludur`, path: ["neden"] });
  });
}

/**
 * `karsi_tez_tara` sonucu (`tip: "karsi_tez"`). Sonucu farklı kararları yan yana koyar; aynı hukuki soruyu çözdüklerini ya da bir iddianın doğruluğunu SÖYLEMEZ
 * (`soylenemeyen`). Boş bölüm yokluk kanıtı değildir: `kapsam` neye bakıldığını yazar.
 */
export const KarsiTezSonucu = z.strictObject({
  tip: z.literal("karsi_tez"),
  /**
   * `okunan`: gruplarda ve `ust_kararlar`da sayılan kararlar (sayıların paydası); metni okunan bütün kararlar değildir. `okunamayan`: sonucu okunamayanlar (grup olarak
   * yazılmaz); üst kararlar hariç, onlar `ust_kararlar`ın `neden`inde sayılır. `ilk_derece`: ilk derece kararları gruplara ve `okunan`a girmez, burada ayrı sayılır.
   * Konu verildiyse gösterilmeyenler `okunan`a girmez, onları `neden` sayar; `olculmeyen_kararlar` da girmez.
   */
  sonuc_gruplari: bolum(
    z.strictObject({
      gruplar: z.array(z.strictObject({ tur: SonucTuru.refine((t) => t !== "okunamadi", "okunamadi grup olmaz; okunamayan sayısına yazılır"), karar_sayisi: Sayac, kararlar: z.array(KarsiTezKarari).max(5) })),
      okunan: Sayac,
      okunamayan: Sayac,
      ilk_derece: Sayac.default(0),
    }),
  ),
  ust_kararlar: bolum(z.strictObject({ kararlar: z.array(KarsiTezKarari) })),
  dagilim: bolum(z.array(KararDagilimi)),
  istisnalar: bolum(z.array(z.strictObject({ kanun_no: z.string(), madde: z.string(), fikra: z.string().nullable().default(null), alinti: z.string() }))),
  /** `toplam` kaynağın bildirdiği sayıdır (süzgeçlerimizden önce); `istek_sayisi` bu soruda yapılan canlı istek. */
  canli: bolum(
    z.strictObject({
      toplam: Sayac.nullable().default(null),
      tarih_bas: Tarih,
      tarih_bit: Tarih,
      kunyeler: z.array(Kunye).max(5),
      istek_sayisi: Sayac,
      not: z.string(),
    }),
  ),
  doktrin: bolum(
    z.strictObject({
      makaleler: z.array(DoktrinKunyesi).max(5),
      arama_sayfalari: z.array(z.strictObject({ ad: z.string(), link: HttpsLink })),
      depo_tarihi: Tarih.nullable().default(null),
    }),
  ),
  /** Yalnız konulu aramada: ilgisi ölçülmeyen mahkemelerin (Danıştay, istinaf, Anayasa Mahkemesi, dairesi bilinmeyen) az sayıda kararı. `okunan`a girmez. */
  olculmeyen_kararlar: bolum(z.strictObject({ kararlar: z.array(KarsiTezKarari).max(3) })).nullable().optional(),
  kapsam: z.array(z.string()).min(1),
  soylenemeyen: z.array(z.string()).min(1),
  ...Ayrilmis,
});
export type KarsiTezSonucu = z.infer<typeof KarsiTezSonucu>;

// --- süre hesabı sonucu (`hesapla`, tasarım 2026-12-23 hesaplayıcılar §6.4) ----------------------------------------------------------

const HesapGunu = z.strictObject({ tarih: Tarih, gun_adi: z.string() });

/**
 * `hesapla` sonucu (`tip: "hesap"`): başlangıçtan kanundaki kurala göre sayılan en erken ve en geç gün (`tek_tarih`te ikisi aynı). Sonuç bugünle karşılaştırılmaz. Gövde `HesapCiktisi`dır;
 * alanların anlamı oradadır. Null olabilen alan da yazılır. `hesaplanamadi` tarih taşımaz, neden ve ne yapılacağını taşır; öbür iki durumda tersi.
 */
export const HesapSonucu = z
  .strictObject({
    tip: z.literal("hesap"),
    sure: z.enum(SURE_SECENEKLERI),
    ad: z.string(),
    durum: z.enum(HESAP_DURUMLARI),
    en_erken: HesapGunu.nullable(),
    en_gec: HesapGunu.nullable(),
    neden: z.enum(HESAP_NEDENLERI).nullable(),
    ne_yapmali: z.string().nullable(),
    baslangic: z.strictObject({ tarih: Tarih, olay: z.string().nullable() }),
    kullanim: z.string().nullable(),
    adimlar: z.array(z.strictObject({ okuma: z.enum(HESAP_OKUMALARI), aciklama: z.string(), gun: Tarih, dayanak: z.string().nullable() })),
    belirsizlikler: z.array(z.string()),
    varsayimlar: z.array(z.string()),
    kapsamaz: z.array(z.string()),
    nitelik: z.string().nullable(),
    dayanaklar: z.array(UyumDayanagi),
    surum: z.number().int().min(1).nullable(),
    dogrulama_tarihi: Tarih.nullable(),
    inceleme_notu: z.string(),
    metin_karsilastirma: z.strictObject({ durum: z.enum(HESAP_KARSILASTIRMA_DURUMLARI), arsiv_metin_tarihi: Tarih.nullable() }),
    tatil_listesi: z.strictObject({ yillar: z.array(z.number().int()), kaynak: z.string().nullable(), alinma_tarihi: Tarih.nullable() }),
    ...Ayrilmis,
  })
  .superRefine((s, ctx) => {
    const tarihsiz = s.durum === "hesaplanamadi";
    const sorun = (alan: string, istenen: boolean): void => ctx.addIssue({ code: "custom", message: `durum=${s.durum} iken ${alan} ${istenen ? "dolu" : "null"} olmalı`, path: [alan] });
    for (const alan of ["en_erken", "en_gec"] as const) if ((s[alan] === null) !== tarihsiz) sorun(alan, !tarihsiz);
    if ((s.neden !== null) !== tarihsiz) sorun("neden", tarihsiz);
    if (tarihsiz ? bosMetin(s.ne_yapmali) : s.ne_yapmali !== null) sorun("ne_yapmali", tarihsiz);
  });
export type HesapSonucu = z.infer<typeof HesapSonucu>;

// --- idari para cezası tutarı (`ceza_tutari`) ---------------------------------------------------------------------------------------

/** Ya `tek` ya da `alt` ve `ust` doludur; tam TL. */
const CezaMiktari = { alt: Sayac.nullable(), ust: Sayac.nullable(), tek: Sayac.nullable() };

/**
 * `ceza_tutari` sonucu (`tip: "ceza_tutari"`). `resmi_teblig` doluysa tutar oradan okunur, `tutarlar` yalnız karşılaştırmadır. `tutarlar[].tutar_yili`: başlanan tutarın ilk yılı.
 * Adımdaki tutar, `oran_yili`nın oranı uygulandıktan sonra ertesi yıl geçerli olandır. Boş `tutarlar` «ceza yok» demek değildir: nedeni `uyarilar`dadır.
 */
export const CezaTutariSonucu = z.strictObject({
  tip: z.literal("ceza_tutari"),
  kanun_no: z.string().nullable(),
  yil: z.number().int(),
  resmi_teblig: z.strictObject({ ad: z.string(), tr_uri: TrUri.nullable() }).nullable(),
  tutarlar: z.array(
    z.strictObject({
      ad: z.string(),
      ...CezaMiktari,
      tutar_yili: z.number().int(),
      adimlar: z.array(z.strictObject({ oran_yili: z.number().int(), oran: z.number().min(0), dayanak: TrUri, ...CezaMiktari })),
    }),
  ),
  kural: z.strictObject({ metin: z.string(), tr_uri: TrUri }),
  uyarilar: z.array(z.string()),
  ...Ayrilmis,
});
export type CezaTutariSonucu = z.infer<typeof CezaTutariSonucu>;

// --- yasa geçmişi ve takip (`mevzuat_tarihce`, `mevzuat_takip`) ----------------------------------------------------------------------

export const DEGISTIREN_TURLERI = ["kanun", "khk", "aym", "diger"] as const;
export const TARIHCE_GUN_TURLERI = ["kabul", "karar", "resmi_gazete"] as const;
export const CIZELGE_DURUMLARI = ["okundu", "yok", "okunamadi"] as const;
export const TAKIP_ISLEMLERI = ["ekle", "listele", "cikar", "degisenler"] as const;

/**
 * Bir düzenlemenin (kanun, KHK, iptal kararı) bu yasada yaptığı bütün değişiklikler. `tarih` kabul ya da karar günüdür (`tarih_turu`), yürürlük günü değildir; yalnız çizelgede duran kanun ve KHK'de null'dır. `tarih` dolu, `tarih_turu` null ise gün notta yazılıdır ama ne günü olduğu bilinmez.
 * `not_metni`, `eski_metin` ve `yeni_metin` yalnız tek madde sorulunca yazılır: null, metnin bu kaynakta olmadığını söyler. `madde` null: madde dışı (tarife, cetvel, künye, işlenemeyen hüküm).
 */
export const TarihceKaydi = z.strictObject({
  tarih: Tarih.nullable(),
  tarih_turu: z.enum(TARIHCE_GUN_TURLERI).nullable(),
  degistiren: z.strictObject({ tur: z.enum(DEGISTIREN_TURLERI), no: z.string().nullable(), ad: z.string().nullable(), tr_uri: TrUri.nullable() }),
  degisiklikler: z.array(
    z.strictObject({
      madde: z.string().nullable(),
      tur: DegisiklikTuru,
      yer: z.string().nullable(),
      /** Notun kaynaktaki yazımı. */
      not_metni: z.string().nullable().optional(),
      eski_metin: z.string().nullable().optional(),
      yeni_metin: z.string().nullable().optional(),
      /** Maddenin bu değişiklikten önceki bütünü; açık derlemeden, resmî değil. `eski_metin` ise yalnız dipnotun tırnakladığı sözdür. */
      onceki_madde_metni: z.string().optional(),
    }),
  ),
  /** `gun` null, `metin` dolu: gün yazılmamış, süreyi `metin` söyler; hesaplanmaz. */
  yururluk: z.array(z.strictObject({ gun: Tarih.nullable(), metin: z.string().nullable(), maddeler: z.string().nullable() })),
  /** İptal kararının yayımlandığı Resmî Gazete; notta yazmıyorsa alan yoktur. */
  resmi_gazete: z.strictObject({ gun: Tarih, sayi: z.string().nullable() }).optional(),
});
export type TarihceKaydi = z.infer<typeof TarihceKaydi>;

/** `mevzuat_tarihce` sonucu (`tip: "tarihce"`). `metin_gunu`nden sonraki değişiklik listede yoktur; `eksikler` okunamayanları sayar: sıfır değilse liste tam sayılmaz. */
export const TarihceSonucu = z.strictObject({
  tip: z.literal("tarihce"),
  mevzuat_no: z.string(),
  ad: z.string(),
  tr_uri: TrUri.nullable(),
  madde: z.string().nullable(),
  metin_gunu: Tarih.nullable(),
  sayim: z.strictObject({ toplam: Sayac, ilk: Tarih.nullable(), son: Tarih.nullable(), suzulen: Sayac }),
  kayitlar: z.array(TarihceKaydi),
  /** Yalnız tek maddede: maddenin arşivde duran eski ham sürümlerdeki metni. `okunma_gunu` kaynaktan okunduğu gündür, değişikliğin günü değildir. */
  onceki_surumler: z.array(z.strictObject({ okunma_gunu: Tarih, metin: z.string() })),
  eksikler: z.strictObject({ okunamayan_not: Sayac, tanimsiz_dipnot: Sayac, yalniz_cizelgede: Sayac, cizelge: z.enum(CIZELGE_DURUMLARI) }),
  devam_imleci: z.string().nullable(),
  ...Ayrilmis,
});
export type TarihceSonucu = z.infer<typeof TarihceSonucu>;

/** `mevzuat_takip` sonucu (`tip: "takip"`). `bakilan_son_gun`: gece takibinin tamamladığı son Resmî Gazete günü; sonrasına bakılmamıştır. `bekleyenler`: gazetede görülüp metni daha işlenmemiş değişiklikler. */
export const TakipSonucu = z.strictObject({
  tip: z.literal("takip"),
  islem: z.enum(TAKIP_ISLEMLERI),
  toplam: Sayac,
  takipler: z.array(z.strictObject({ mevzuat_no: z.string(), madde: z.string().nullable(), ad: z.string(), tr_uri: TrUri.nullable(), eklenme: Tarih, son_bakis: Tarih, metin_gunu: Tarih.nullable() })),
  degisenler: z.array(
    z.strictObject({
      mevzuat_no: z.string(),
      madde: z.string().nullable(),
      ad: z.string(),
      tr_uri: TrUri.nullable(),
      toplam: Sayac,
      kayitlar: z.array(TarihceKaydi),
      /** Metin değişti ama yeni bir değişiklik notu bulunamadı. */
      notsuz_degisim: z.boolean(),
    }),
  ),
  bekleyenler: z.array(z.strictObject({ mevzuat_no: z.string(), rg_gunu: Tarih, rg_kimlik: z.string() })),
  bakilamayan: z.array(z.string()),
  bakilan_son_gun: Tarih.nullable(),
  ...Ayrilmis,
});
export type TakipSonucu = z.infer<typeof TakipSonucu>;

export const PROJE_TAKIP_ISLEMLERI = ["oner", "esitle", "yeni", "durum", "adres_ekle", "adres_sil", "depo_ekle", "dene", "yeniden_yolla", "kaldir"] as const;
/**
 * `proje_takip` sonucu (`tip: "proje_takip"`). `tamam: false`: bildirim Worker'ı işlemi yapmadı, `neden` sabit kodudur ve ne yapılacağını not söyler. `veri` işlemin yanıtıdır: biçimi `kaplar/bildirim/src/yuz.ts`
 * `RpcIslemleri`nde, haberinki `contract/schemas/mevzuat-haberi.schema.json`dadır; `oner`inki `araclar/proje-takip-govde.ts`te.
 */
export const ProjeTakipSonucu = z.strictObject({
  tip: z.literal("proje_takip"),
  islem: z.enum(PROJE_TAKIP_ISLEMLERI),
  tamam: z.boolean(),
  neden: z.string().nullable(),
  hatalar: z.array(z.strictObject({ satir: z.string(), neden: z.string() })),
  veri: z.record(z.string(), z.unknown()).nullable(),
  ...Ayrilmis,
});
export type ProjeTakipSonucu = z.infer<typeof ProjeTakipSonucu>;

// --- toplu iş satırı (`toplu_sorgu`, tasarım 2026-12-23 toplu sorgu §7–§10) -------------------------------------------------------------

const AdayKaydi = z.discriminatedUnion("tip", [Kunye, MevzuatKunye]);
/** İşin kendi kaydı. Kurum belgesi (bülten) `kurum_karari_ara` işinden ya da metni yanıtta olmayan belgeden gelir; atıf adayı olmaz. */
const TopluKaydi = z.discriminatedUnion("tip", [Kunye, MevzuatKunye, KurumBelgesi]);

/** Tutmayan atfa konusundan bulunan adaylar. `arama` `tam` değilse «aday yok» denemez. Adayın sözü desteklediği doğrulanmamıştır (`soz`). */
export const TopluAday = z.strictObject({
  arama: z.enum(TOPLU_ADAY_ARAMALARI),
  soz: z.string(),
  kayitlar: z.array(AdayKaydi).max(3),
  /** İlk adayın konuyu anan bölümü: zarfın `belgeler` dizisindeki yeri (0'dan başlar). */
  belge_sirasi: Sayac.nullable(),
});
export type TopluAday = z.infer<typeof TopluAday>;

/**
 * `toplu_sorgu`nun koşan bir işi (`tip: "toplu_is"`). Yapılamayan ve geçersiz işin satırı yoktur, onları `dokum` söyler. Null olabilen alan da yazılır; ayrılmış üç alan yoktur, içindeki künyeler onları taşır.
 * Yarım iş `neden` taşır, tam iş taşımaz. Hükmü `bilinmiyor` olan atfa aday yazılmaz: atıf doğru olabilir. `durum`, `uyari`, `notlar` ve `toplam` tekli aracın verdiğidir. `ayni`: aynı araç ve girdiyle koşan işin adı, sonuç oradadır. `gosterilen`: `kayitlar`da kalan sayı; `toplam` kaynağın bildirdiği.
 */
export const TopluIs = z
  .strictObject({
    tip: z.literal("toplu_is"),
    ad: z.string(),
    arac: z.enum(TOPLU_ARACLARI),
    kosu: z.enum(TOPLU_KOSULARI),
    neden: z.enum(TOPLU_NEDENLERI).nullable(),
    ayni: z.string().nullable(),
    durum: z.enum(DURUMLAR).nullable(),
    uyari: z.array(z.string()),
    notlar: z.array(z.string()),
    dogrulama: DogrulamaSonucu.nullable(),
    kayitlar: z.array(TopluKaydi),
    gosterilen: Sayac,
    toplam: Sayac.nullable(),
    adaylar: TopluAday.nullable(),
    /** Metnin zarfın `belgeler` dizisindeki yeri (0'dan başlar). */
    belge_sirasi: Sayac.nullable(),
  })
  .superRefine((s, ctx) => {
    if ((s.kosu === "yarim") !== (s.neden !== null)) ctx.addIssue({ code: "custom", message: `kosu=${s.kosu} iken neden ${s.kosu === "yarim" ? "dolu" : "null"} olmalı`, path: ["neden"] });
    if (s.dogrulama?.var === "bilinmiyor" && s.adaylar !== null) ctx.addIssue({ code: "custom", message: "hükmü bilinmiyor olan atfa aday yazılmaz", path: ["adaylar"] });
  });
export type TopluIs = z.infer<typeof TopluIs>;

/** Toplu işin dökümü, yanıtın ilk alanı: hangi iş yapıldı, hangisi yapılamadı, neden. `istenen` = `tam` + `yarim` + `yapilamayan` + `gecersiz`. */
export const TopluDokum = z
  .strictObject({
    istenen: Sayac,
    tam: Sayac,
    yarim: Sayac,
    yapilamayan: Sayac,
    gecersiz: Sayac,
    satirlar: z.array(z.string()),
  })
  .refine((d) => d.istenen === d.tam + d.yarim + d.yapilamayan + d.gecersiz, { message: "istenen, tam + yarim + yapilamayan + gecersiz toplamına eşit olmalı", path: ["istenen"] });
export type TopluDokum = z.infer<typeof TopluDokum>;

/** `tip` alanına göre ayrılan birleşim. `resmi_link` karar, mevzuat, rg, kurum_belgesi ve resmi_veri tiplerinde zorunludur. */
export const Sonuc = z.discriminatedUnion("tip", [
  Kunye,
  MevzuatKunye,
  RGKalemi,
  KurumBelgesi,
  MaddeDugumu,
  DogrulamaSonucu,
  SaglikSonucu,
  UyumSonucu,
  KarsiTezSonucu,
  HesapSonucu,
  CezaTutariSonucu,
  ResmiVeri,
  TarihceSonucu,
  TakipSonucu,
  ProjeTakipSonucu,
  TopluIs,
]);
export type Sonuc = z.infer<typeof Sonuc>;

// --- adaptör ve işçi tipleri -----------------------------------------------------------

/** Her adaptörün arama ve listeleme işleminin dönüşü. */
export const AramaSonucu = z.strictObject({
  ogeler: z.array(Sonuc),
  toplam: Sayac,
  uyarilar: z.array(z.string()).default([]),
  /** Yalnız `madde_agaci`: ağacın baskı günü (kökün tarihi). Metnin güncelliğini göstermez: tam metin daha yeni olabilir (1512). Kaynak vermediyse yoktur. */
  guncelleme_tarihi: Tarih.nullable().optional(),
  /** `liste_belge`: sayfada sayılan (`satir_sayaci`) ama verilemeyen satır; Resmî Gazete fihristi: günün, adı tanınmayan bağlantısı. Eksik yoksa yazılmaz. */
  okunamayan_satir: Sayac.min(1).optional(),
  /** Resmî Gazete fihristi: `okunamayan_satir`ın ilk beş dosya adı (yalnız `A-Z a-z 0-9 . _ % / -`, `//` yok). Sayfanın yazdığı addır, güvenilir metin değildir. */
  okunamayan_adlar: z.array(z.string().min(1).max(80).regex(/^\/?(?:[A-Za-z0-9._%-]\/?)*$/)).min(1).max(5).optional(),
});
export type AramaSonucu = z.infer<typeof AramaSonucu>;

/** Adaptörün getir işleminin dönüşü. `ham_b64` yalnız ham bayt ≤ 2 MiB ise doludur. */
export const Belge = z.strictObject({
  kunye: Sonuc.nullable().default(null),
  mime: z.string(),
  metin: z.string(),
  ham_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  ham_b64: z.string().max(HAM_B64_AZAMI_KARAKTER).nullable().default(null),
  uyarilar: z.array(z.string()).default([]),
});
export type Belge = z.infer<typeof Belge>;

/** `IsciCevabi.hata` gövdesi (Python tarafında `AdaptorHatasi`'nın tel biçimi). */
export const HataGovdesi = z.strictObject({
  sebep: Sebep,
  ayrinti: z.string().nullable().default(null),
  retry_after_sn: Sayac.nullable().default(null),
});
export type HataGovdesi = z.infer<typeof HataGovdesi>;

/**
 * Kaynak çağrısının tel biçimi: `{sonuc}` ya da `{hata}` (tam biri). Eskiden Python TR işçisinin HTTP yanıtıydı (emekli: 2026-12-20); sözleşme
 * (`contract/schemas/isci.schema.json`) korunur ve süreç içi çağırıcı (`kaynak/cagir.ts`) adaptör sonucunu aynı biçime karşı doğrular.
 *
 * `sonuc` önce `AramaSonucu`, sonra `Belge` olarak denenir; ikisi de uymazsa serbest nesnedir
 * (ör. kanarya ve sağlık gövdeleri). Bu yüzden bozuk bir arama ya da belge gövdesi de serbest
 * nesne olarak geçer: işlemin dönüş tipini bilen çağıran `sonuc`u ayrıca `AramaSonucu` ya da
 * `Belge` ile doğrulamalıdır.
 */
export const IsciCevabi = z.union([
  z.strictObject({ sonuc: z.union([AramaSonucu, Belge, z.record(z.string(), z.unknown())]) }),
  z.strictObject({ hata: HataGovdesi }),
]);
export type IsciCevabi = z.infer<typeof IsciCevabi>;

// --- kapı içi tipler (tel biçimi değildir) ---------------------------------------------

/**
 * Kaynak çağırıcısının (`kaynak/cagir.ts`) `IsciCevabi`'nden ürettiği sonuç.
 * `retryAfterSn` (yalnız KANARYA sonucunda, kaynak `Retry-After` bildirdiyse; N-3): kaynağın bizden beklememizi istediği süre (saniye, `[0, 86400]`). Kanarya, bu süre kendi yeniden deneme
 * beklemesinden uzunsa ikinci isteği ATMAZ. Normal çağrı sonuçlarında bulunmaz.
 *
 * `kanaryaSirasi` (yalnız birden çok güne bakan kanaryanın sonucunda): düşen günün sırası, yeniden deneme ondan başlar; `null`: istek hakkı bitti, yeniden denenmez (`kaynak/kanarya-govdesi.ts`).
 */
export type CagriSonucu<T = unknown> =
  | { tamam: true; veri: T }
  | { tamam: false; sebep: Sebep; ayrinti?: string; retryAfterSn?: number; kanaryaSirasi?: number | null };

/** Bir kaynağın arama sonucu (federasyon girdisi). */
export type KaynakSonucu = { kaynak: string } & (
  | { tamam: true; ogeler: Sonuc[]; toplam: number; uyarilar: string[]; guncelleme_tarihi?: string; okunamayan_satir?: number; okunamayan_adlar?: string[] }
  | { tamam: false; sebep: Sebep; ayrinti?: string }
);
