// Uyum katmanı tipleri (spec §5.1–5.3): kural, tetik, proje profili ve katalog.
//
// Burası `contract/schemas/kural.schema.json` ve `contract/schemas/proje-profili.schema.json` dosyalarının zod karşılığıdır. İkisi AYNI belgeleri
// kabul eder ve AYNI belgeleri reddeder; `test/uyum/` altındaki eşdeğerlik testleri bunu sınar. Bir tarafı değiştiren öbürünü de değiştirir.
//
// Dize uzunlukları JSON Şemada da zod'da da kod noktası sayar (Ajv `unicode` varsayılanı; zod 4 `.max()`); eşdeğerlik testi 300 ve 301 emojiyle sınar.
// Desenler JSON Şemadakilerle aynı metindir; JS `RegExp` anlamıyla uygulanır (`$` yalnız girdi sonunda).
//
// Katalog yalnız derleme anında (`scripts/kurallar.mjs`) üretilir ve Worker'a gömülür; Worker çalışma zamanında kural dosyası okumaz.

import { z } from "zod";

// --- ortak -------------------------------------------------------------------------------------------------------

const BILINMIYOR = "bilinmiyor" as const;
const Bilinmiyor = z.literal(BILINMIYOR);

/** `YYYY-AA-GG` (zarf ve manifest şemalarındaki `Tarih` ile aynı desen; gerçek takvim günü denetimini `kurallar.mjs` yapar). */
const TARIH_DESENI = /^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/u;
const Tarih = z.string().regex(TARIH_DESENI);

/** Kural kimliği deseni (`kvkk.veri_ihlali.bildirim_en_kisa_surede`); araç girdisinin `kimlikler` alanı da bunu kullanır. */
export const KIMLIK_DESENI = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/u;
const Kimlik = z.string().regex(KIMLIK_DESENI);

export const TrUri = z.string().regex(/^tr:\/\/[^\s]+$/u);

/**
 * En az bir görünür karakter içeren metin: yalnız boşluktan (`\s`) ya da sıfır genişlikli karakterlerden (U+200B, U+2060, U+180E, U+FEFF) oluşan metin reddedilir.
 * JSON Şema `$defs/Metin` ile AYNI desen (eşdeğerlik testi karşılaştırır).
 */
const Metin = z.string().min(1).regex(/[^\s\u200B\u2060\u180E\uFEFF]/u);

// --- durumlar ----------------------------------------------------------------------------------------------------

export const KURAL_DURUMLARI = ["taslak", "kaynak_dogrulandi", "ajan_incelemeli", "hukukcu_onayli"] as const;
export const KuralDurumu = z.enum(KURAL_DURUMLARI);
export type KuralDurumu = z.infer<typeof KuralDurumu>;

/** Yükümlülük olarak DÖNEBİLEN durumlar (spec §5.1): `taslak` hariç hepsi; `taslak` asla dönmez. */
export const DONEN_DURUMLAR = ["kaynak_dogrulandi", "ajan_incelemeli", "hukukcu_onayli"] as const;
export type DonenDurum = (typeof DONEN_DURUMLAR)[number];

export const VERI_YERLERI = ["serbest", "kosullu", "yurt_ici_zorunlu", "belirlenemedi"] as const;
export const VeriYeri = z.enum(VERI_YERLERI);
export type VeriYeri = z.infer<typeof VeriYeri>;

export const KURAL_ALANLARI = ["kvkk", "e_ticaret", "ticari_ileti", "internet", "odeme", "bankacilik", "saglik", "kamu"] as const;
export const KuralAlani = z.enum(KURAL_ALANLARI);
export type KuralAlani = z.infer<typeof KuralAlani>;

export const CELISKI_TARAMALARI = ["yapilmadi", "kismi", "yapildi"] as const;
export const DOGRULAMA_KAYNAKLARI = ["arsiv_tohum", "mevzuat_gov", "bedesten", "kvkk"] as const;

// --- proje profili -----------------------------------------------------------------------------------------------

export const PROFIL_ALANLARI = [
  "sektor",
  "kisisel_veri",
  "veri_isleme_rolu",
  "ozel_nitelikli_veri",
  "cocuk_kullanici",
  "kullanici_ulkeleri",
  "sunucu_ulkeleri",
  "yurt_disi_aktarim",
  "aktarim_dayanagi",
  "odeme_alma",
  "elektronik_ticaret",
  "ticari_ileti",
  "calisan_sayisi",
  "yillik_bilanco_tl",
  "kamu_kurumu_musterisi",
  "log_tutma",
  "b2c_satis",
  "aracilik_hizmeti",
  "internet_hizmet_rolleri",
  "dijital_icerik",
  "aktarim_kurul_izni",
  // şema turu (yeni alanlar SONA eklenir: mevcut alanların sırası netleştiren_alanlar ve işaretçi önceliğini etkiler)
  "odeme_hizmeti_sunma",
  "elektronik_para_ihraci",
  "banka_hizmet_saglayicisi",
  "kritik_altyapi",
  "siber_guvenlik_urun_hizmeti_sunma",
  "abonelik_modeli",
  "isleme_sartlari",
  "yurt_ici_aktarim",
  // ikinci uyum turu
  "isletme_turu",
] as const;
export const ProfilAlani = z.enum(PROFIL_ALANLARI);
export type ProfilAlani = z.infer<typeof ProfilAlani>;

export const SEKTORLER = ["e_ticaret", "fintech_odeme", "bankacilik", "saglik", "kamu", "egitim", "oyun", "saas", "diger"] as const;
/**
 * `sektor` değerlerinin tanımı (şema turu Ş5; ENUM DEĞİŞMEDİ, yalnız açıklama): `bankacilik` projenin KENDİSİ bir bankadır; bankaya hizmet veren proje için `banka_hizmet_saglayicisi` kullanılır.
 * `sektor` "bankanın kendisi ya da bankaya hizmet veren" diye GENİŞLETİLMEZ: iki rol aynı değildir ve satıcıyı kendi sektörünün kurallarından çıkarırdı.
 * Metin `proje-profili.schema.json` `$defs/Sektor.description` ile BİREBİR aynıdır (eşdeğerlik testi karşılaştırır) ve araç şemasına (`uyum_kontrol`, `sema_tara`) bu sabitten geçer.
 */
export const SEKTOR_ACIKLAMASI =
  "Projenin sektörü. bankacilik = projenin KENDİSİ bir banka (5411 sayılı Bankacılık Kanunu m.2 kapsamındaki banka). Bir bankaya hizmet veren proje (destek hizmeti, dış hizmet, bulut, yazılım) " +
  "için sektor: bankacilik DEĞİL, banka_hizmet_saglayicisi: true kullanılır; sektör projenin kendi sektörü olarak kalır (ör. saas, e_ticaret).";
export const Sektor = z.enum(SEKTORLER).describe(SEKTOR_ACIKLAMASI);
export type Sektor = z.infer<typeof Sektor>;

/**
 * Şema turunda eklenen beş mantıksal alanın açıklamaları (Ş1, Ş2, Ş4, Ş6, Ş7). Hukuki çerçeveyi alanın kendisi taşır: ajan alanı doldururken hangi ölçüte baktığını görür.
 * Metinler `proje-profili.schema.json` `properties.<alan>.description` ile BİREBİR aynıdır (eşdeğerlik testi karşılaştırır) ve araç şemasına bu sabitlerden geçer.
 * Hiçbiri bir uygunluk hükmü değildir: alan beyandır; "bilinmiyor" varsayılandır ve yalnız açık `true` izin/lisans gerektiren kuralı yükümlülük yapar.
 */
export const PROFIL_ACIKLAMALARI = {
  odeme_hizmeti_sunma:
    "Proje, 6493 sayılı Kanun m.12/1'deki ödeme hizmetlerinden en az birini (ödeme hesabı işletme, para yatırma/çekme, para transferi, ödeme aracı ihracı veya kabulü, para havalesi, aracı ödeme " +
    "hizmeti, fatura ödemesine aracılık, ödeme emri başlatma, hesap bilgisi hizmeti) başkalarına KENDİSİ sunuyor ve fonları kendi nam/hesabına alıp tutuyor ya da aktarıyor mu " +
    "(ör. pazaryerinin satıcılar adına tahsilatı)? Ödeme emri başlatma ve hesap bilgisi hizmetinde fon tutulması aranmaz (m.12/1-f, g). " +
    "Başka sağlayıcının kartını ya da hesabını tanımlatan dijital cüzdanda da aranmaz (Yönetmelik m.4/A; ayrıkları 1, 6 ve 7. fıkrada: tr://yonetmelik/39080/m4-a). " +
    "true = sunuyor. false = yalnız lisanslı bir sağlayıcıyı (banka, ödeme/elektronik para kuruluşu, PTT) kendi satışlarının tahsilatı ya da alt üye " +
    "işyeri/pazaryeri ürünü için entegre ediyor. Başlıca istisnalar (m.12/2): (b) ticari temsilci, (ğ) yalnız teknik destek veren, fonun hiçbir anda sahibi olmayan " +
    "sağlayıcı, (h) sınırlı ağ/sınırlı mal-hizmet çeşidi, (ı) bilişim/haberleşme işletmecisinin yalnız aracı olmadığı durum; (b) ve (h) işlemlerini eşik üstünde " +
    "Türkiye Cumhuriyet Merkez Bankası kapsama alabilir (m.12/5; 6493'teki \"Banka\" odur: m.3/1-b, 5411'deki banka değil). Emin değilseniz \"bilinmiyor\" yazın: izin kuralı koşullu döner.",
  elektronik_para_ihraci:
    "Proje, 6493 sayılı Kanun m.3/ç anlamında elektronik para ihraç ediyor mu? true = ihraç ediyor. false = ihraç etmiyor; kapalı devre ön ödemeli araç (m.18/5: yalnız ihraç edenin kendi mağaza/hizmet ağında kullanılabilen araç; Banka büyüklük ve etki alanı eşiğinde kapsama alabilir) kapsam dışıdır, false yazın; birden çok bağımsız işyerinde geçerli bakiye bu istisnaya girmeyebilir (emin değilseniz \"bilinmiyor\"). " +
    "Elektronik para ihracı ayrı bir izin rejimidir (m.18/1-2: banka, PTT ve izinli elektronik para kuruluşu dışındakilere yasaktır; izin \"Banka\" = Türkiye Cumhuriyet Merkez Bankasından alınır, " +
    "m.3/1-b); odeme_hizmeti_sunma'dan ayrı yanıtlanır. Emin değilseniz \"bilinmiyor\" yazın.",
  banka_hizmet_saglayicisi:
    "Proje bir bankanın müşteri verisine ya da bilgi sistemlerine erişiyor/işletiyor, ya da bankanın faaliyetlerini banka adına yürütüyor veya yardımcı hizmet veriyor mu (destek hizmeti, dış " +
    "hizmet, bulut, yazılım; 5411 sayılı Bankacılık Kanunu m.3'teki destek hizmeti kuruluşu çizgisi)? true = evet. Bankanın KENDİSİ bu alanla değil sektor: bankacilik ile bildirilir. Bankanın " +
    "müşteri verisine hiç erişmeyen bir tedarikçi için ilgili kuralın kendi metnindeki kapsam notuna (uygulanmaz cümlesi) bakın. Emin değilseniz \"bilinmiyor\" yazın.",
  kritik_altyapi:
    "Proje, 7545 sayılı Siber Güvenlik Kanunu m.3/d anlamında kritik altyapı niteliğindeki bilişim sistemlerini işletiyor ya da işletene hizmet veriyor mu? Hangi altyapıların kritik olduğunu " +
    "Siber Güvenlik Başkanlığı ve Siber Güvenlik Kurulu belirler (m.5/1-c, m.9/4-ç): değeri Başkanlık/Kurul belirlemesine ya da müşterinin bildirimine dayandırın; bilinmiyorsa \"bilinmiyor\" yazın " +
    "(tahmin etmeyin). Bankacılık, enerji gibi sektörler kendiliğinden kritik sayılmaz; bu yüzden alan çoğu zaman \"bilinmiyor\" kalır ve ona bağlı kural koşullu döner (doğru davranış budur).",
  siber_guvenlik_urun_hizmeti_sunma:
    "Proje, 7545 sayılı Siber Güvenlik Kanunu bakımından başkalarına siber güvenlik ürünü, sistemi ya da hizmeti sunuyor mu (kendi sistemini korumak bu alanı true yapmaz)? Sunma durumu " +
    "müşteri türüne bağlı değildir: yalnız özel müşterilere hizmet veren siber güvenlik şirketleri de dâhildir. Emin değilseniz \"bilinmiyor\" yazın.",
  abonelik_modeli:
    "Proje, tüketicilerle (B2C) abonelik sözleşmesi kuruyor mu (6502 sayılı Kanun m.52; ör. aylık/yıllık üyelik ya da otomatik yenilenen plan)? true = kuruyor. false = kurmuyor (tek seferlik satış " +
    "ya da yalnız işletmelere abonelik). Bir sözleşmenin abonelik sayılıp sayılmadığı hukuki değerlendirmedir (ölçüt m.52); emin değilseniz \"bilinmiyor\" yazın.",
  isleme_sartlari:
    "Proje kişisel veriyi hangi işleme şartlarına dayanarak işliyor (6698 sayılı Kanun m.5/1–2; özel nitelikli kişisel veride şartlar m.6 ile ayrıca sınırlıdır)? Dizi; her öğe bir şart: acik_riza (m.5/1), " +
    "kanun (m.5/2-a: kanunlarda açıkça öngörülme), hayati_menfaat ve fiili_imkansizlik (m.5/2-b: fiili imkânsızlık nedeniyle rıza açıklanamıyor ve hayat/beden bütünlüğünün korunması zorunlu), sozlesme (m.5/2-c), " +
    "hukuki_yukumluluk (m.5/2-ç), alenilestirme (m.5/2-d), hak_tesisi (m.5/2-e: hakkın tesisi, kullanılması ya da korunması), mesru_menfaat (m.5/2-f). Dayandığınız TÜM şartları yazın (birden çok olabilir): listede olmayan bir şarta bağlı kural dönmez; boş dizi hiçbir şarta " +
    "dayanılmadığı anlamına gelir (\"bilmiyorum\" değildir). Şartın gerçekten sağlanıp sağlanmadığı hukuki değerlendirmedir; emin değilseniz \"bilinmiyor\" yazın (bağlı kural koşullu döner).",
  yurt_ici_aktarim:
    "Proje, kişisel veriyi yurt içinde üçüncü kişilere aktarıyor mu (6698 sayılı Kanun m.8; yurt dışı için yurt_disi_aktarim)? true = aktarıyor. false = yurt içinde üçüncü kişiye aktarım yok. " +
    "Bir paylaşımın m.8 anlamında aktarım sayılıp sayılmadığı hukuki değerlendirmedir; emin değilseniz \"bilinmiyor\" yazın.",
  // Şema turundan ÖNCE var olan iki alan; iniş incelemesi açıklama istedi ({aracilik_hizmeti: true, b2c_satis: false} profilinde 6502 m.48 kurallarının neden dönmediği anlaşılsın).
  b2c_satis:
    "Proje, kendisi ya da üzerindeki satıcılar aracılığıyla, tüketiciye (ticari ya da mesleki olmayan amaçla hareket eden gerçek ya da tüzel kişi; 6502 m.3/1-k) mal ya da hizmet satıyor mu? " +
    'false yazılırsa, aracilik_hizmeti true olsa da, 6502 m.48 ve 52 kuralları dönmez. Emin değilseniz "bilinmiyor" yazın.',
  aracilik_hizmeti:
    "Proje, başkalarının e-ticaretine ortam sağlıyor mu (pazaryeri, ilan platformu; 6563 m.2/1-d)? " +
    '6502 m.48 kuralları ayrıca b2c_satis true ister: satıcılar tüketiciye satıyorsa onu da true yazın. Emin değilseniz "bilinmiyor" yazın.',
  // Kuralların bütünlük denetimi (2026-12-22): yanlış doldurulunca kuralları sessizce düşüren beş eski alanın Kanundaki tanımı. Araç şemasının tavanı dardır (`arac_sema_boyutu`):
  // metinler yalnız tanımı ve maddesini taşır, ayrıntı kuralın metnindedir.
  kisisel_veri: "Kimliği belirli ya da belirlenebilir gerçek kişiye ilişkin her bilgi (6698 m.3/1-d); saklamak ve aktarmak da işlemedir.",
  ozel_nitelikli_veri:
    "6698 m.6/1: ırk, etnik köken, siyasi düşünce, felsefi inanç, din, mezhep veya diğer inançlar, kılık ve kıyafet, dernek, vakıf ya da sendika üyeliği, sağlık, cinsel hayat, " +
    "ceza mahkûmiyeti ve güvenlik tedbirleri, biyometrik ve genetik veri.",
  veri_isleme_rolu:
    "sorumlu = amacı ve vasıtayı belirler; isleyen = yalnız başkası adına işler; her_ikisi = başkası adına işler, kendi üye ya da çalışan verisi de vardır (6698 m.3/1-ğ, ı).",
  elektronik_ticaret: "Çevrim içi iktisadi ve ticari her türlü faaliyet (6563 m.2/1-a); pazaryeri ve ilan platformu işletmek de girer.",
  internet_hizmet_rolleri: "Birden çok rol yazılabilir; kullanıcı içeriğini barındıran sosyal ağ yer_saglayici'yı da yazar (5651 ek m.4/17).",
  // Yönetmelik denetimi (2026-12-22): aktarımın tanımı Kanunda değil, 40863 sayılı Yönetmeliktedir (m.4/1-e): erişime açmak da aktarımdır.
  yurt_disi_aktarim: "Kişisel veriyi yurt dışındaki alıcıya iletmek ya da erişimine açmak.",
  // İkinci uyum turu. Dört değerin tanımı docs/uyum-kapsam.md §6'dadır; açıklama yalnız addan anlaşılmayanı söyler (araç şemasının tavanı).
  isletme_turu: "Projenin sahibi. sirket: ticari işletmeli dernek/vakıf dâhil; yok: küçük, kapanmış ya da kurulacak işletmesi de olmayan.",
} as const satisfies Record<string, string>;

/**
 * Projenin kişisel veriyi işlemedeki rolü (6698 m.3/1 ı ve ğ bentleri): `sorumlu` veri sorumlusu, `isleyen` veri işleyen, `her_ikisi` farklı akışlarda ikisi birden.
 * Profilde ayrıca `"bilinmiyor"` yazılabilir; tetik dilinde yazılamaz. `proje-profili.schema.json` `$defs/VeriIslemeRolu` ile aynı değerler.
 */
export const VERI_ISLEME_ROLLERI = ["sorumlu", "isleyen", "her_ikisi"] as const;
export const VeriIslemeRolu = z.enum(VERI_ISLEME_ROLLERI);
export type VeriIslemeRolu = z.infer<typeof VeriIslemeRolu>;

/**
 * Somut aktarım dayanakları (6698 m.9, 7499 sayılı Kanunla değişik metin; bentlerin eşlemesi `proje-profili.schema.json` `$defs/AktarimDayanagi` açıklamasındadır).
 * Profilde ayrıca `"bilinmiyor"` yazılabilir; tetik dilinde yazılamaz.
 */
export const AKTARIM_DAYANAKLARI = [
  "yeterlilik_karari",
  "standart_sozlesme",
  "baglayici_sirket_kurallari",
  "taahhutname",
  "acik_riza",
  "arizi",
  "kamu_kurumlari_anlasmasi",
] as const;
export const AktarimDayanagi = z.enum(AKTARIM_DAYANAKLARI);
export type AktarimDayanagi = z.infer<typeof AktarimDayanagi>;

/**
 * Projenin sahibinin işletme türü: `sirket` şirket ve kooperatif (6102 m.16/1 ile tacir sayılan dernek, vakıf ve kamu kuruluşu dâhil), `tacir_sahis` ticari işletmesi olan, yani esnaf
 * sınırını aşan gelir hedefleyen gerçek kişi (m.11/1, 12), `esnaf_serbest_meslek` esnaf (m.15), serbest meslek sahibi ve çiftçi, `yok` işletmesi olmayan, geçmişte de olmamış ve kurmayacak
 * olan. Kapanan işletme önceki türünü yazar: saklama ticareti bırakanda da sürer (m.82/8). Örnekler, ayrıklar ve kamu kurumu: docs/uyum-kapsam.md §6.
 * `yok` bilinen bir değerdir (alana bağlı kural dönmez); `"bilinmiyor"` profilde ayrıca yazılabilir, tetik dilinde yazılamaz. `proje-profili.schema.json` `$defs/IsletmeTuru` ile aynı değerler.
 */
export const ISLETME_TURLERI = ["sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"] as const;
export const IsletmeTuru = z.enum(ISLETME_TURLERI);
export type IsletmeTuru = z.infer<typeof IsletmeTuru>;

/**
 * Kişisel verinin işlenme şartları (6698 m.5/1–2; özel nitelikli veride m.6 ayrıca sınırlar): `acik_riza` m.5/1; `kanun` m.5/2-a; `hayati_menfaat` ve `fiili_imkansizlik` m.5/2-b;
 * `sozlesme` m.5/2-c; `hukuki_yukumluluk` m.5/2-ç; `alenilestirme` m.5/2-d; `hak_tesisi` m.5/2-e; `mesru_menfaat` m.5/2-f. Dizi alan (`ticari_ileti` gibi): tetikte `icinde` ile.
 * Profilde ayrıca `"bilinmiyor"` yazılabilir; tetik dilinde yazılamaz. `proje-profili.schema.json` `$defs/IslemeSarti` ile aynı değerler.
 */
export const ISLEME_SARTLARI = [
  "acik_riza",
  "sozlesme",
  "kanun",
  "hukuki_yukumluluk",
  "alenilestirme",
  "hak_tesisi",
  "mesru_menfaat",
  "hayati_menfaat",
  "fiili_imkansizlik",
] as const;
export const IslemeSarti = z.enum(ISLEME_SARTLARI);
export type IslemeSarti = z.infer<typeof IslemeSarti>;

/** Ticari elektronik ileti kanalları (`proje-profili.schema.json` `$defs/TicariIletiKanali` ile aynı değerler; `push` ve `mesajlasma_uygulamasi` şema artışı 2'de eklendi). */
export const TICARI_ILETI_KANALLARI = ["sms", "eposta", "arama", "push", "mesajlasma_uygulamasi"] as const;
export const TicariIletiKanali = z.enum(TICARI_ILETI_KANALLARI);
export type TicariIletiKanali = z.infer<typeof TicariIletiKanali>;

/**
 * Projenin 5651 sayılı Kanun m.2 anlamındaki internet hizmet rolleri (kanundaki tanımlar; rolün projeye uyup uymadığı hukuki değerlendirmedir). Bir proje birden fazla rol taşıyabilir (dizi alan).
 * Profilde ayrıca `"bilinmiyor"` yazılabilir; tetik dilinde yazılamaz. `proje-profili.schema.json` `$defs/InternetHizmetRolu` ile aynı değerler.
 */
export const INTERNET_HIZMET_ROLLERI = ["icerik_saglayici", "yer_saglayici", "erisim_saglayici", "toplu_kullanim_saglayici", "sosyal_ag_saglayici"] as const;
export const InternetHizmetRolu = z.enum(INTERNET_HIZMET_ROLLERI);
export type InternetHizmetRolu = z.infer<typeof InternetHizmetRolu>;

/**
 * ISO 3166-1 alpha-2: resmî atanmış 249 kod, büyük harf. `proje-profili.schema.json` `$defs/UlkeKodu` ile AYNI liste (eşdeğerlik testi karşılaştırır).
 * Kullanıcı atamalı kodlar (XK vb.) ve var olmayan kodlar (ZZ) kabul edilmez.
 */
export const ULKE_KODLARI = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW", "AX", "AZ",
  "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS",
  "BT", "BV", "BW", "BY", "BZ", "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN",
  "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ", "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE",
  "EG", "EH", "ER", "ES", "ET", "FI", "FJ", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF",
  "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY", "HK", "HM",
  "HN", "HR", "HT", "HU", "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT", "JE", "JM",
  "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ", "LA", "LB", "LC",
  "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK",
  "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA",
  "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ", "OM", "PA", "PE", "PF", "PG",
  "PH", "PK", "PL", "PM", "PN", "PR", "PS", "PT", "PW", "PY", "QA", "RE", "RO", "RS", "RU", "RW",
  "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS",
  "ST", "SV", "SX", "SY", "SZ", "TC", "TD", "TF", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO",
  "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "UM", "US", "UY", "UZ", "VA", "VC", "VE", "VG", "VI",
  "VN", "VU", "WF", "WS", "YE", "YT", "ZA", "ZM", "ZW",
] as const;
export const UlkeKodu = z.enum(ULKE_KODLARI);
export type UlkeKodu = z.infer<typeof UlkeKodu>;

/** Sonlu, negatif olmayan, en çok 2^53-1 (`proje-profili.schema.json` `NegatifOlmayanSayi`; 1e21 gibi gerçek dışı değerler reddedilir). */
const NegatifOlmayanSayi = z.number().min(0).max(Number.MAX_SAFE_INTEGER);
/** Negatif olmayan TAM sayı (`NegatifOlmayanTamsayi`; kişi sayısı kesirli olamaz). */
const NegatifOlmayanTamsayi = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** Profil dizi alanlarında aynı değer iki kez yazılamaz (`uniqueItems: true`; `alanlar`/`sorular` ile aynı kural). */
const tekrarsizMi = (liste: readonly unknown[]): boolean => new Set(liste).size === liste.length;
export const TEKRAR_IPUCU = "aynı değer birden çok kez yazılamaz";
const TekrarsizDizi = <T extends z.ZodType>(oge: T) => z.array(oge).refine(tekrarsizMi, TEKRAR_IPUCU);

/** Kapalı sözlük; bütün alanlar isteğe bağlıdır ve her biri ayrıca `"bilinmiyor"` olabilir. Bilinmeyen alan reddedilir. */
export const ProjeProfili = z.strictObject({
  sektor: z.union([Sektor, Bilinmiyor]).optional(),
  kisisel_veri: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.kisisel_veri),
  veri_isleme_rolu: z.union([VeriIslemeRolu, Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.veri_isleme_rolu),
  ozel_nitelikli_veri: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.ozel_nitelikli_veri),
  cocuk_kullanici: z.union([z.boolean(), Bilinmiyor]).optional(),
  kullanici_ulkeleri: z.union([TekrarsizDizi(UlkeKodu), Bilinmiyor]).optional(),
  sunucu_ulkeleri: z.union([TekrarsizDizi(UlkeKodu), Bilinmiyor]).optional(),
  yurt_disi_aktarim: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.yurt_disi_aktarim),
  aktarim_dayanagi: z.union([AktarimDayanagi, Bilinmiyor]).optional(),
  odeme_alma: z.union([z.boolean(), Bilinmiyor]).optional(),
  elektronik_ticaret: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.elektronik_ticaret),
  ticari_ileti: z.union([TekrarsizDizi(TicariIletiKanali), Bilinmiyor]).optional(),
  calisan_sayisi: z.union([NegatifOlmayanTamsayi, Bilinmiyor]).optional(),
  yillik_bilanco_tl: z.union([NegatifOlmayanSayi, Bilinmiyor]).optional(),
  kamu_kurumu_musterisi: z.union([z.boolean(), Bilinmiyor]).optional(),
  log_tutma: z.union([z.boolean(), Bilinmiyor]).optional(),
  b2c_satis: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.b2c_satis),
  aracilik_hizmeti: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.aracilik_hizmeti),
  internet_hizmet_rolleri: z.union([TekrarsizDizi(InternetHizmetRolu), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.internet_hizmet_rolleri),
  dijital_icerik: z.union([z.boolean(), Bilinmiyor]).optional(),
  aktarim_kurul_izni: z.union([z.boolean(), Bilinmiyor]).optional(),
  odeme_hizmeti_sunma: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.odeme_hizmeti_sunma),
  elektronik_para_ihraci: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.elektronik_para_ihraci),
  banka_hizmet_saglayicisi: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.banka_hizmet_saglayicisi),
  kritik_altyapi: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.kritik_altyapi),
  siber_guvenlik_urun_hizmeti_sunma: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.siber_guvenlik_urun_hizmeti_sunma),
  abonelik_modeli: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.abonelik_modeli),
  isleme_sartlari: z.union([TekrarsizDizi(IslemeSarti), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.isleme_sartlari),
  yurt_ici_aktarim: z.union([z.boolean(), Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.yurt_ici_aktarim),
  isletme_turu: z.union([IsletmeTuru, Bilinmiyor]).optional().describe(PROFIL_ACIKLAMALARI.isletme_turu),
});
export type ProjeProfili = z.infer<typeof ProjeProfili>;

// --- tetik -------------------------------------------------------------------------------------------------------

/** Eşitlik ve `>=`/`<` için alan kümeleri (tetik dilinin alan-tür kuralları; ayrıntı `kural.schema.json` `$comment`). */
export const SAYISAL_ALANLAR = ["calisan_sayisi", "yillik_bilanco_tl"] as const;
export type SayisalAlan = (typeof SAYISAL_ALANLAR)[number];

/** `{ <skaler profil alanı>: <değer> }`: tek anahtar, değer alanın somut değer kümesinden ('bilinmiyor' yazılamaz). */
export type EsitlikTetigi =
  | { sektor: Sektor }
  | { kisisel_veri: boolean }
  | { veri_isleme_rolu: VeriIslemeRolu }
  | { ozel_nitelikli_veri: boolean }
  | { cocuk_kullanici: boolean }
  | { yurt_disi_aktarim: boolean }
  | { aktarim_dayanagi: AktarimDayanagi }
  | { odeme_alma: boolean }
  | { elektronik_ticaret: boolean }
  | { calisan_sayisi: number }
  | { yillik_bilanco_tl: number }
  | { kamu_kurumu_musterisi: boolean }
  | { log_tutma: boolean }
  | { b2c_satis: boolean }
  | { aracilik_hizmeti: boolean }
  | { dijital_icerik: boolean }
  | { aktarim_kurul_izni: boolean }
  | { odeme_hizmeti_sunma: boolean }
  | { elektronik_para_ihraci: boolean }
  | { banka_hizmet_saglayicisi: boolean }
  | { kritik_altyapi: boolean }
  | { siber_guvenlik_urun_hizmeti_sunma: boolean }
  | { abonelik_modeli: boolean }
  | { yurt_ici_aktarim: boolean }
  | { isletme_turu: IsletmeTuru };

/** `{ alan, icinde }`: skaler alanda değer listede mi, dizi alanında kesişim boş değil mi. */
export type IcindeTetigi =
  | { alan: "sektor"; icinde: Sektor[] }
  | { alan: "aktarim_dayanagi"; icinde: AktarimDayanagi[] }
  | { alan: "kullanici_ulkeleri" | "sunucu_ulkeleri"; icinde: string[] }
  | { alan: "ticari_ileti"; icinde: TicariIletiKanali[] }
  | { alan: "internet_hizmet_rolleri"; icinde: InternetHizmetRolu[] }
  | { alan: "isleme_sartlari"; icinde: IslemeSarti[] }
  | { alan: "isletme_turu"; icinde: IsletmeTuru[] };

/** `{ her_zaman: true }`: hiçbir profil alanına bakmaz; HER profilde doğrudur ve "bilinmiyor" sonucu vermez (şema turu Ş9). Yalnız sabit `true` yazılabilir. */
export type HerZamanTetigi = { her_zaman: true };

export type Tetik =
  | { tum: Tetik[] }
  | { herhangi: Tetik[] }
  | { degil: Tetik }
  | EsitlikTetigi
  | IcindeTetigi
  | { alan: SayisalAlan; ">=": number }
  | { alan: SayisalAlan; "<": number }
  | HerZamanTetigi;

const SayisalAlanSemasi = z.enum(SAYISAL_ALANLAR);

const EsitlikTetigiSemasi = z.union([
  z.strictObject({ sektor: Sektor }),
  z.strictObject({ kisisel_veri: z.boolean() }),
  z.strictObject({ veri_isleme_rolu: VeriIslemeRolu }),
  z.strictObject({ ozel_nitelikli_veri: z.boolean() }),
  z.strictObject({ cocuk_kullanici: z.boolean() }),
  z.strictObject({ yurt_disi_aktarim: z.boolean() }),
  z.strictObject({ aktarim_dayanagi: AktarimDayanagi }),
  z.strictObject({ odeme_alma: z.boolean() }),
  z.strictObject({ elektronik_ticaret: z.boolean() }),
  z.strictObject({ calisan_sayisi: z.number() }),
  z.strictObject({ yillik_bilanco_tl: z.number() }),
  z.strictObject({ kamu_kurumu_musterisi: z.boolean() }),
  z.strictObject({ log_tutma: z.boolean() }),
  z.strictObject({ b2c_satis: z.boolean() }),
  z.strictObject({ aracilik_hizmeti: z.boolean() }),
  z.strictObject({ dijital_icerik: z.boolean() }),
  z.strictObject({ aktarim_kurul_izni: z.boolean() }),
  z.strictObject({ odeme_hizmeti_sunma: z.boolean() }),
  z.strictObject({ elektronik_para_ihraci: z.boolean() }),
  z.strictObject({ banka_hizmet_saglayicisi: z.boolean() }),
  z.strictObject({ kritik_altyapi: z.boolean() }),
  z.strictObject({ siber_guvenlik_urun_hizmeti_sunma: z.boolean() }),
  z.strictObject({ abonelik_modeli: z.boolean() }),
  z.strictObject({ yurt_ici_aktarim: z.boolean() }),
  z.strictObject({ isletme_turu: IsletmeTuru }),
]);

const IcindeTetigiSemasi = z.union([
  z.strictObject({ alan: z.literal("sektor"), icinde: z.array(Sektor).min(1) }),
  z.strictObject({ alan: z.literal("aktarim_dayanagi"), icinde: z.array(AktarimDayanagi).min(1) }),
  z.strictObject({ alan: z.enum(["kullanici_ulkeleri", "sunucu_ulkeleri"]), icinde: z.array(UlkeKodu).min(1) }),
  z.strictObject({ alan: z.literal("ticari_ileti"), icinde: z.array(TicariIletiKanali).min(1) }),
  z.strictObject({ alan: z.literal("internet_hizmet_rolleri"), icinde: z.array(InternetHizmetRolu).min(1) }),
  z.strictObject({ alan: z.literal("isleme_sartlari"), icinde: z.array(IslemeSarti).min(1) }),
  z.strictObject({ alan: z.literal("isletme_turu"), icinde: z.array(IsletmeTuru).min(1) }),
]);

export const Tetik: z.ZodType<Tetik> = z.lazy(() =>
  z.union([
    z.strictObject({ tum: z.array(Tetik).min(1) }),
    z.strictObject({ herhangi: z.array(Tetik).min(1) }),
    z.strictObject({ degil: Tetik }),
    EsitlikTetigiSemasi,
    IcindeTetigiSemasi,
    z.strictObject({ alan: SayisalAlanSemasi, ">=": z.number() }),
    z.strictObject({ alan: SayisalAlanSemasi, "<": z.number() }),
    z.strictObject({ her_zaman: z.literal(true) }),
  ]),
);

// --- kural -------------------------------------------------------------------------------------------------------

/** mevzuat.gov.tr `MevzuatTertip` değeri (Düstur tertibi, ör. `"5"`). `kural.schema.json` `$defs/Tertip` ile aynı desen. */
export const Tertip = z.string().regex(/^[1-9][0-9]?$/u);

/**
 * Dayanağın kaynak sitedeki sayfası: yalnız https ve yalnız mevzuat.gov.tr (ya da www.mevzuat.gov.tr) sunucusu. `kural.schema.json` `$defs/ResmiLink` ile AYNI desen ve uzunluk
 * (uzunluk kod noktası sayar). Alan adından hemen sonra `/` gelmelidir: kullanıcı bilgisi (`@`), bağlantı noktası (`:`) ve ters bölü içeren adresler eşleşmez; yol yalnız görünür ASCII karakterlerdir.
 */
export const ResmiLink = z
  .string()
  .max(500)
  .regex(/^https:\/\/(www\.)?mevzuat\.gov\.tr\/[!-~]*$/u);

export const Dayanak = z.strictObject({
  tr_uri: TrUri,
  /** Resmî metinden birebir alıntı; en fazla 300 karakter (kod noktası). */
  alinti: Metin.max(300),
  /** Alıntılanan madde metninin normalize edilmiş hâlinin parmak izi (64 küçük harfli onaltılık hane). Taslak olmayan kuralda dolu. */
  metin_sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/u)
    .nullable(),
  dogrulama_tarihi: Tarih.nullable(),
  dogrulama_kaynagi: z.enum(DOGRULAMA_KAYNAKLARI).nullable(),
  /**
   * İsteğe bağlı. Yalnız `tr://kanun/<no>` dayanağında anlamlıdır: yanıttaki `resmi_link` MevzuatNo, MevzuatTur=1 ve bu tertipten kurulur. Kanun numarasından tertip ÇIKARILMAZ
   * (aynı numara farklı tertiplerde farklı kanunlara aittir); `resmi_link` de yoksa yanıtta `resmi_link` null olur.
   */
  tertip: Tertip.optional(),
  /** İsteğe bağlı. Açık bağlantı (yalnız https + mevzuat.gov.tr); varsa `tertip`ten önceliklidir ve yanıta olduğu gibi yazılır. Kanun dışı türlerin tek yoludur. */
  resmi_link: ResmiLink.optional(),
});
export type Dayanak = z.infer<typeof Dayanak>;

/** Kuralın yükümlülüğüne getirilen kanuni istisna (ör. 6698 m.28): kendi dayanağı ve kısa özeti. İstisna kuralı yanıttan çıkarmaz: şartlarının bulunup bulunmadığını ajan değerlendirir. */
export const Istisna = z.strictObject({
  dayanak: Dayanak,
  ozet: Metin,
});
export type Istisna = z.infer<typeof Istisna>;

export const Parametre = z.strictObject({
  ad: z.string().regex(/^[a-z0-9_]+$/u),
  deger: z.union([z.number(), z.string(), z.boolean()]),
  birim: z.string().nullable(),
  olcum_baslangici: z.string().nullable(),
});
export type Parametre = z.infer<typeof Parametre>;

export const CeliskiNotu = z.strictObject({
  not: Metin,
  tr_uri: z.array(TrUri),
});
export type CeliskiNotu = z.infer<typeof CeliskiNotu>;

/** Ajanın o an yaptığı iş (kit spec §6.2): kapalı liste. `kural.schema.json` `$defs/Is` ile aynı değerler, aynı sıra. */
export const ISLER = [
  "veri_toplama",
  "riza_alma",
  "ileti_gonderme",
  "veri_paylasma",
  "barindirma",
  "guvenlik",
  "saklama",
  "silme",
  "talep_yanitlama",
  "odeme",
  "satis",
  "abonelik",
  "icerik_yayimlama",
  "olay_mudahalesi",
] as const;
export const Is = z.enum(ISLER);
export type Is = z.infer<typeof Is>;

/**
 * Kuralın iş kartındaki karşılığı (kit spec §6.2): hangi işlerde, ne yapılacağı. `kural.schema.json` `$defs/Kart` ile aynı; uzunluklar kod noktasıdır.
 * Şemanın ifade edemediği içerik denetimlerini derleyici yapar (`scripts/kurallar-kart.mjs`).
 */
export const KuralKarti = z.strictObject({
  isler: TekrarsizDizi(Is).min(1).max(4),
  /** Ne yapılacağı; kuraldan fazlasını söylemez. */
  adim: Metin.max(220),
  /** Kuralın kendi alıntılarından (`dayanaklar[].alinti`) birinin birebir parçası. */
  dayanak: Metin.max(300),
  /** Mühendislik önerisi; kanun hükmü değildir. */
  sinama: Metin.max(160).optional(),
  /** Kuralın çözmediği nokta. */
  acik: Metin.max(160).optional(),
  /** Sık düşülen yanlış, onu ele veren profil koşulu ve görüldüğü yer; kanıtsız yazılamaz. */
  yanilgi: z.strictObject({ yanlis: Metin.max(160), belirti: Tetik, kanit: Metin.max(200) }).optional(),
});
export type KuralKarti = z.infer<typeof KuralKarti>;

export const Kural = z.strictObject({
  kimlik: Kimlik,
  surum: z.number().int().min(1),
  baslik: Metin,
  alan: KuralAlani,
  tetik: Tetik,
  yukumluluk: Metin,
  parametreler: z.array(Parametre),
  dayanaklar: z.array(Dayanak).min(1),
  durum: KuralDurumu,
  ilgili: z.array(Kimlik),
  /** Yalnız veri yeri kuralları için; `belirlenemedi` kuralda yazılamaz (kural yokluğundan türer). */
  veri_yeri_etkisi: z.enum(["serbest", "kosullu", "yurt_ici_zorunlu"]).nullable(),
  lisans_gerektirir: z.boolean(),
  celiski_taramasi: z.enum(CELISKI_TARAMALARI),
  celiski_notu: CeliskiNotu.nullable(),
  /** İsteğe bağlı: atlanırsa boş sayılır (motor `[]` yazar). */
  istisnalar: z.array(Istisna).optional(),
  /**
   * İsteğe bağlı; yalnız `true`. Kuralın `taslak`tan yukarı çıkması bir İNSAN KARARIdır: `kural-dogrula` kilitli taslağı atlar, derleyici taslak olmayan kuralda bu alanı reddeder.
   * Kilidi kaldırmak = alanı silmek. `kural.schema.json` `terfi_kilidi` ile aynı.
   */
  terfi_kilidi: z.literal(true).optional(),
  /** İsteğe bağlı. `Kural-ozeti`ne girmez; inceleme notunda ayrı onayı vardır (`Kart-ozeti`, `scripts/kurallar.mjs`). */
  kart: KuralKarti.optional(),
}).refine((k) => k.celiski_taramasi !== "yapilmadi" || k.celiski_notu === null, {
  message: "celiski_taramasi 'yapilmadi' iken celiski_notu null olmalı (not yalnız tarama yapıldıysa, kısmi dâhil, anlamlıdır)",
  path: ["celiski_notu"],
});
export type Kural = z.infer<typeof Kural>;

// --- kart sözlüğü ------------------------------------------------------------------------------------------------

/** Katalogda kuralı olmadığı bilinen konu; `docs/uyum-kapsam.md` §2–§3'teki satırın kısa hâli. `kart-sozlugu.schema.json` `$defs/Bosluk` ile aynı. */
export const Bosluk = z.strictObject({
  /** Belgedeki satırın numarası; bir satırın birden çok boşluğu olabilir. */
  no: z.string().regex(/^B[1-9][0-9]*$/u),
  konu: Metin.max(80),
  /** Konunun görüneceği işler; boşsa hiçbir karta girmez. */
  isler: TekrarsizDizi(Is),
  /** Doğruysa kart «dur» der, bilinmiyorsa alanı sorar, yanlışsa konu görünmez. Yoksa konu, işin «söylemediği» listesindedir. */
  tetik: Tetik.optional(),
  /** Bu maddeye ya da altına dayanan ilk kural boşluğu kapatır (`scripts/kurallar-kart.mjs`). */
  adres: TrUri.optional(),
  /** Kuralı yazmak için gereken metin: `tohum` eldeki görüntüde, `canli` canlı kaynaktan okunmalı. */
  metin: z.enum(["tohum", "canli"]),
});
export type Bosluk = z.infer<typeof Bosluk>;

/** İş kartının sözlüğü (kit spec §6.3): `kurallar.json` `kart_sozlugu`. `sorular`: profil alanının gündelik dildeki sorusu. */
export const KartSozlugu = z.strictObject({
  sorular: z.partialRecord(ProfilAlani, Metin.max(140)),
  bosluklar: z.array(Bosluk),
});
export type KartSozlugu = z.infer<typeof KartSozlugu>;

// --- katalog -----------------------------------------------------------------------------------------------------

/**
 * `gateway/src/uretilen/kurallar.json` biçimi. `katalog_surumu` içeriğin sha256'sının ilk 12 onaltılık hanesidir.
 * Derleyici sonradan ek alanlar gömebilir (ör. sınıflandırma tabloları); bu şema onları bilmez ve atar (`z.object`), yani ek alan okumayı bozmaz.
 */
export const Katalog = z.object({
  katalog_surumu: z.string().regex(/^[0-9a-f]{12}$/u),
  kurallar: z.array(Kural),
});
export type Katalog = z.infer<typeof Katalog>;
