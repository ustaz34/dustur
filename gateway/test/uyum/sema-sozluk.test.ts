// Sınıflandırma sözlüklerinin kalitesi (Task 3): `kurallar/siniflandirma/{sutunlar,paketler}.yaml` → `src/uretilen/kurallar.json` `siniflandirma`.
// Bu dosya sözlüğün İÇERİĞİNİ sınar (sayı, yanlış pozitif, kapsam, ReDoS, dürüst `yurt_disi`); tarayıcının mantığı `sema.test.ts`'tedir. Ağ yok.

import { join } from "node:path";
import { parse } from "yaml";
import { describe, expect, test } from "vitest";

import { katalogSiniflandirmasi, PAKET_AD_DESENI, PAKET_HIZMETLERI, paketAdiKatla, semaTara, SUTUN_SINIFLARI, Siniflandirma, sutunAdiKatla } from "../../src/uyum/sema";
import { semaOku, siniflandirmaDogrulayicisi } from "../../scripts/kurallar-ajv.mjs"; // derleyiciyle AYNI Ajv ayarı ve şema okuyucusu (testte ayrı Ajv kurulumu yok)
import { DEPO_KOKU, oku } from "./yardimci";
import { enIyiSure, SOZLUK, sutunTara } from "./sema-ortak";

type Json = any;

const YAML_DIZINI = join(DEPO_KOKU, "kurallar", "siniflandirma");
const sutunlarYaml = oku(join(YAML_DIZINI, "sutunlar.yaml"));
const paketlerYaml = oku(join(YAML_DIZINI, "paketler.yaml"));

describe("sözlük kapsamı", () => {
  test("en_az_40_desen_ve_40_paket", () => {
    expect(SOZLUK.sutunlar.length).toBeGreaterThanOrEqual(40);
    expect(SOZLUK.paketler.length).toBeGreaterThanOrEqual(40);
    // her sütun sınıfı ve her hizmet sınıfı en az bir kayıtla temsil edilir
    expect(new Set(SOZLUK.sutunlar.map((k) => k.sinif))).toEqual(new Set(SUTUN_SINIFLARI));
    expect(new Set(SOZLUK.paketler.map((k) => k.hizmet))).toEqual(new Set(PAKET_HIZMETLERI));
    // özel nitelikli sınıflar var
    for (const sinif of ["saglik", "biyometrik", "ceza"]) expect(SOZLUK.sutunlar.filter((k) => k.sinif === sinif).every((k) => k.ozel_nitelikli)).toBe(true);
  });

  test("gomulu_siniflandirma_yaml_ile_ayni", () => {
    // `npm run kurallar` çalıştırılmadan YAML değiştirilirse bu test (ve CI `--kontrol`) düşer
    const yamlSutunlar = parse(sutunlarYaml).sutunlar;
    const yamlPaketler = parse(paketlerYaml).paketler;
    expect(SOZLUK.sutunlar).toEqual(yamlSutunlar);
    expect(SOZLUK.paketler).toEqual(yamlPaketler);
  });

  test("desenler_katlanmis_ad_icin_yazilmis_ve_guvenli", () => {
    for (const k of SOZLUK.sutunlar) {
      const kacissiz = k.desen.replace(/\\./g, "");
      expect(kacissiz, k.desen).toMatch(/^[\x20-\x7e]*$/); // ASCII
      expect(kacissiz, k.desen).not.toMatch(/[A-Z]/); // büyük harf yok (i bayrağı yok)
      expect(kacissiz, k.desen).not.toMatch(/\)[+*]|\)\{[0-9]*,/); // gruba sınırsız tekrar yok
      expect(k.desen.length, k.desen).toBeLessThanOrEqual(256);
      const re = new RegExp(k.desen, "u");
      expect(re.test(""), k.desen).toBe(false);
      expect(re.flags).toBe("u");
    }
    expect(new Set(SOZLUK.sutunlar.map((k) => k.desen)).size).toBe(SOZLUK.sutunlar.length);
    expect(new Set(SOZLUK.paketler.map((k) => paketAdiKatla(k.ad))).size).toBe(SOZLUK.paketler.length);
    for (const p of SOZLUK.paketler) expect(p.ad, p.ad).toBe(p.ad.toLowerCase());
  });

  test("desenler_kotu_niyetli_adlarda_hizlidir", { timeout: 60_000 }, () => {
    // Sütun adı 128 koda kırpılır; her desen için en kötü girdiler. Doğrusal olmayan bir desen burada saniyeler alırdı.
    const girdiler = [
      "a".repeat(128),
      "a_".repeat(64),
      "_".repeat(128),
      "telefon_".repeat(16),
      "ip_".repeat(42),
      "e_posta_".repeat(16),
      "adres".repeat(25),
      "x".repeat(60) + "_adres_" + "y".repeat(60),
      "kredi_".repeat(21),
      "tc_".repeat(42),
      "1".repeat(128),
      "ab".repeat(64),
    ];
    const derlenmis = SOZLUK.sutunlar.map((k) => new RegExp(k.desen, "u"));
    const AZAMI_MS = 500;
    const sure = enIyiSure(() => {
      for (let tekrar = 0; tekrar < 50; tekrar++) for (const re of derlenmis) for (const g of girdiler) re.test(g);
    }, AZAMI_MS);
    expect(sure).toBeLessThan(AZAMI_MS); // 50 × desen × 12 girdi ≈ 50 000 çağrı
    // aynısı tarayıcı üzerinden: 5000 farklı ve uzun ad
    const adlar = Array.from({ length: 5000 }, (_, i) => `${"telefon_".repeat(15)}${i}`);
    expect(enIyiSure(() => semaTara({ sema: [{ tablo: "t", sutunlar: adlar.map((ad) => ({ ad })) }] }, SOZLUK), AZAMI_MS)).toBeLessThan(AZAMI_MS);
  });
});

// [ad, beklenen sınıf, özel nitelikli mi]
const KISISEL: Array<[string, string, boolean?]> = [
  // kimlik
  ["TCKN", "kimlik"],
  ["tc_kimlik_no", "kimlik"],
  ["TC_KIMLIK_NO", "kimlik"],
  ["TCKimlikNo", "kimlik"],
  ["tcNo", "kimlik"],
  ["kimlik_no", "kimlik"],
  ["pasaport_no", "kimlik"],
  ["passportNumber", "kimlik"],
  ["ehliyet_no", "kimlik"],
  ["national_id", "kimlik"],
  ["ad_soyad", "kimlik"],
  ["AdSoyad", "kimlik"],
  ["ADI_SOYADI", "kimlik"],
  ["first_name", "kimlik"],
  ["lastName", "kimlik"],
  ["musteri_adi", "kimlik"],
  ["hasta_adi", "kimlik"],
  ["customerName", "kimlik"],
  ["anne_adi", "kimlik"],
  ["baba_adi", "kimlik"],
  ["cinsiyet", "kimlik"],
  ["gender", "kimlik"],
  ["medeni_hal", "kimlik"],
  ["medeni_hali", "kimlik"], // R2 M-5: Türkçe "medeni hali" yakalanmıyordu
  ["ozgecmis", "kimlik"],
  ["curriculum_vitae", "kimlik"],
  ["uyruk", "kimlik"],
  ["plaka", "kimlik"],
  ["vergi_no", "kimlik"],
  // iletişim
  ["telefon", "iletisim"],
  ["Telefon No", "iletisim"],
  ["cep_telefonu", "iletisim"],
  ["gsm", "iletisim"],
  ["phone_number", "iletisim"],
  ["phoneNumber", "iletisim"],
  ["İletişim_Telefonu", "iletisim"],
  ["eposta", "iletisim"],
  ["e_posta", "iletisim"],
  ["E-Posta", "iletisim"],
  ["email", "iletisim"],
  ["EmailAddress", "iletisim"],
  ["adres", "iletisim"],
  ["ev_adresi", "iletisim"],
  ["billing_address", "iletisim"],
  ["posta_kodu", "iletisim"],
  // doğum tarihi
  ["doğum_tarihi", "dogum_tarihi"],
  ["DOĞUM_TARİHİ", "dogum_tarihi"],
  ["DogumTarihi", "dogum_tarihi"],
  ["birth_date", "dogum_tarihi"],
  ["dateOfBirth", "dogum_tarihi"],
  ["dob", "dogum_tarihi"],
  ["yas", "dogum_tarihi"],
  // finans
  ["iban", "finans"],
  ["IBAN_NO", "finans"],
  ["kart_no", "finans"],
  ["credit_card_number", "finans"],
  ["cvv", "finans"],
  ["hesap_no", "finans"],
  ["maas", "finans"],
  // konum
  ["konum", "konum"],
  ["latitude", "konum"],
  ["lat", "konum"],
  ["lng", "konum"],
  ["enlem", "konum"],
  ["boylam", "konum"],
  ["GPS", "konum"],
  // çevrimiçi kimlik
  ["ip_adresi", "cevrimici_kimlik"],
  ["IPAdresi", "cevrimici_kimlik"],
  ["ip", "cevrimici_kimlik"],
  ["client_ip", "cevrimici_kimlik"],
  ["mac_adresi", "cevrimici_kimlik"],
  ["cihaz_id", "cevrimici_kimlik"],
  ["device_id", "cevrimici_kimlik"],
  ["deviceId", "cevrimici_kimlik"],
  ["imei", "cevrimici_kimlik"],
  ["kullanici_adi", "cevrimici_kimlik"],
  ["username", "cevrimici_kimlik"],
  ["password_hash", "cevrimici_kimlik"],
  ["session_id", "cevrimici_kimlik"],
  ["cookie_id", "cevrimici_kimlik"],
  ["user_agent", "cevrimici_kimlik"],
  ["facebook_id", "cevrimici_kimlik"],
  // sağlık (özel nitelikli)
  ["saglik_raporu", "saglik", true],
  ["SağlıkDurumu", "saglik", true],
  ["teshis", "saglik", true],
  ["diagnosis", "saglik", true],
  ["kan_grubu", "saglik", true],
  ["blood_type", "saglik", true],
  ["engel_durumu", "saglik", true],
  ["alerji", "saglik", true],
  ["hasta_no", "saglik", true],
  ["ilac_kullanimi", "saglik", true],
  // sağlık eş anlamlıları (inceleme K-1)
  ["medical_condition", "saglik", true],
  ["medical_info", "saglik", true],
  ["mental_health", "saglik", true],
  ["mentalHealth", "saglik", true],
  ["symptoms", "saglik", true],
  ["semptom", "saglik", true],
  ["tahlil", "saglik", true],
  ["lab_results", "saglik", true],
  ["doctor_notes", "saglik", true],
  ["doktor_notu", "saglik", true],
  ["hiv", "saglik", true],
  ["hiv_status", "saglik", true],
  ["diabetes", "saglik", true],
  ["cancer", "saglik", true],
  ["kanser", "saglik", true],
  ["depression", "saglik", true],
  ["psychological", "saglik", true],
  ["psikolojik", "saglik", true],
  ["pregnant", "saglik", true],
  ["hamile", "saglik", true],
  ["covid_status", "saglik", true],
  ["vaccination_status", "saglik", true],
  ["asi_durumu", "saglik", true],
  ["disabled_person", "saglik", true],
  ["kan_degeri", "saglik", true],
  // diğer özel nitelikliler
  ["din", "kimlik", true],
  ["religion", "kimlik", true],
  ["irk", "kimlik", true],
  ["etnik_koken", "kimlik", true],
  ["siyasi_gorus", "kimlik", true],
  ["sendika_uyeligi", "kimlik", true],
  ["cinsel_yonelim", "kimlik", true],
  // cinsel hayat: genel `sex`/`cinsiyet` (kimlik, özel DEĞİL) desenlerinden ÖNCE ve özel olarak eşleşmeli
  ["sex_life", "kimlik", true],
  ["sex_orientation", "kimlik", true],
  ["sex_preference", "kimlik", true],
  ["cinsel_tercih", "kimlik", true],
  ["cinsel_hayat", "kimlik", true],
  // kılık-kıyafet ve felsefi inanç (m.6)
  ["kilik_kiyafet", "kimlik", true],
  ["KılıkKıyafet", "kimlik", true],
  ["basortusu", "kimlik", true],
  ["headscarf", "kimlik", true],
  ["hijab", "kimlik", true],
  ["felsefi_inanc", "kimlik", true],
  ["felsefi_gorus", "kimlik", true],
  ["philosophical_belief", "kimlik", true],
  ["belief", "kimlik", true],
  ["beliefs", "kimlik", true],
  // biyometrik ve genetik
  ["parmak_izi", "biyometrik", true],
  ["fingerprint", "biyometrik", true],
  ["yuz_tanima_verisi", "biyometrik", true],
  ["biyometrik_veri", "biyometrik", true],
  ["dna", "biyometrik", true],
  ["facial_recognition", "biyometrik", true],
  ["facial_data", "biyometrik", true],
  ["facial_template", "biyometrik", true],
  ["face_image", "biyometrik", true],
  ["voice_sample", "biyometrik", true],
  ["ses_kaydi", "biyometrik", true],
  ["retina", "biyometrik", true],
  ["iris_code", "biyometrik", true],
  // ceza mahkûmiyeti ve güvenlik tedbirleri
  ["sabika_kaydi", "ceza", true],
  ["adli_sicil", "ceza", true],
  ["criminal_record", "ceza", true],
  ["suc_kaydi", "ceza", true],
  ["adli_kayit", "ceza", true],
  ["police_record", "ceza", true],
  ["arrest", "ceza", true],
  ["tutuklama", "ceza", true],
  ["hapis", "ceza", true],
  ["prison", "ceza", true],
  ["denetimli_serbestlik", "ceza", true],
  ["convicted", "ceza", true],
  // rakam sonekli ve çoğul biçimler (inceleme I-4): CRM/WordPress tarzı gerçek şemalar
  ["phone1", "iletisim"],
  ["phone2", "iletisim"],
  ["email1", "iletisim"],
  ["email2", "iletisim"],
  ["address1", "iletisim"],
  ["address2", "iletisim"],
  ["adres1", "iletisim"],
  ["adres2", "iletisim"],
  ["telefon1", "iletisim"],
  ["telefon2", "iletisim"],
  ["tel1", "iletisim"],
  ["gsm2", "iletisim"],
  ["addr1", "iletisim"],
  ["eposta2", "iletisim"],
  ["mobile1", "iletisim"],
  ["card_no2", "finans"],
  ["tc_kimlik2", "kimlik"],
  ["tcno2", "kimlik"],
  ["dob2", "dogum_tarihi"],
  ["birth_date2", "dogum_tarihi"],
  ["maas2", "finans"],
  ["emails", "iletisim"],
  ["phones", "iletisim"],
  ["addresses", "iletisim"],
  ["adresler", "iletisim"],
  ["epostalar", "iletisim"],
  // telefon ve yaş biçimleri
  ["telephone", "iletisim"],
  ["telephone_number", "iletisim"],
  ["cellphone", "iletisim"],
  ["homephone", "iletisim"],
  ["yasi", "dogum_tarihi"],
  ["musteri_yasi", "dogum_tarihi"],
  ["kullanici_yasi", "dogum_tarihi"],
  ["user_age", "dogum_tarihi"],
  // liste eki hiçbir eşleşmeyi düşürmez: kişisel listeler işaretlenir, özel nitelikli listeler özel işaretlenir (inceleme N-1)
  ["email_list", "iletisim"],
  ["phone_list", "iletisim"],
  ["address_list", "iletisim"],
  ["adres_listesi", "iletisim"],
  ["telefon_listesi", "iletisim"],
  ["ip_list", "cevrimici_kimlik"],
  ["iban_listesi", "finans"],
  ["ilac_listesi", "saglik", true],
  ["medication_list", "saglik", true],
  ["diagnosis_list", "saglik", true],
  ["diagnosis_count", "saglik", true],
  ["allergy_list", "saglik", true],
  ["hastalik_listesi", "saglik", true],
  ["patient_list", "saglik", true],
  ["disability_group", "saglik", true],
  ["blood_group_list", "saglik", true],
  ["kan_grubu_listesi", "saglik", true],
  ["religion_list", "kimlik", true],
  ["religion_group", "kimlik", true],
  ["religious_group", "kimlik", true],
  ["ethnic_group", "kimlik", true],
  ["political_group", "kimlik", true],
  ["mezhep_listesi", "kimlik", true],
  ["sendika_listesi", "kimlik", true],
  ["criminal_record_list", "ceza", true],
  ["criminal_record_count", "ceza", true],
  ["sabika_sayisi", "ceza", true],
  ["biometric_list", "biyometrik", true],
  ["genetic_group", "biyometrik", true],
  // rakamın anlamlı olduğu adlar 1. (katlanmış) sürümle eşleşir; rakamsız sürüm bunları kaçırmaz, yeni yanlış pozitif de üretmez
  ["ipv4", "cevrimici_kimlik"],
  ["ipv6", "cevrimici_kimlik"],
  // uyumluluk biçimleri (M-8): tam genişlikli harfler
  ["ＴＣＫＮ", "kimlik"],
  ["ｅｍａｉｌ", "iletisim"],
  // çocuk
  ["children", "cocuk"],
  ["veli_adi", "cocuk"],
  ["veli_telefonu", "cocuk"],
  ["guardian_name", "cocuk"],
  ["ogrenci_no", "cocuk"],
];

// Kişisel veri OLMAYAN sütun adları (ürün, sipariş, sistem, yapılandırma, ağaç yapıları, bayraklar). Yanlış pozitif oranı %10'un altında olmalı; hedef 0.
const KISISEL_OLMAYAN = [
  "id", "created_at", "updated_at", "deleted_at", "created_by", "updated_by", "version", "revision",
  "urun_adi", "urun_kodu", "urun_aciklama", "fiyat", "birim_fiyat", "stok", "adet", "miktar", "toplam", "tutar", "kdv", "kdv_orani", "indirim", "kategori", "kategori_adi", "marka", "model", "renk", "beden", "agirlik", "boyut", "aciklama", "baslik", "slug", "durum", "sira",
  "siparis_no", "fatura_no", "sku", "barkod", "ean", "tedarikci_adi", "depo_adi", "sube_adi", "firma_adi", "sirket_adi", "proje_adi", "dosya_adi", "tablo_adi", "alan_adi", "rol_adi", "etiket_adi",
  "description", "title", "name", "product_name", "category_name", "file_name", "quantity", "price", "currency", "total", "tax", "discount", "unit", "weight", "color", "size", "status", "priority", "position", "sort_order",
  "category_id", "parent_id", "child_id", "tenant_id", "order_id", "product_id", "payment_id", "customer_id", "user_id", "owner_id", "organization_id", "location_id", "warehouse_id",
  "is_active", "aktif", "enabled", "disabled", "is_deleted", "deleted", "is_mobile", "mobile", "login_count", "last_login_at", "health_check", "healthcheck", "is_admin", "visible",
  "config", "settings", "metadata", "payload", "json_data", "token_count", "request_id", "trace_id", "correlation_id", "hash", "checksum", "size_bytes", "mime_type", "path", "url", "host", "port", "timeout", "retry_count",
  "max_age", "min_age", "cache_age", "ttl", "expires_at", "start_date", "end_date", "tarih", "saat", "sure", "etiket", "tag", "label", "icon", "lang", "locale", "timezone", "country_code", "currency_code",
  "zip_path", "zip_file", "image_url", "thumbnail", "late_fee", "gecikme_cezasi", "template", "page", "package", "message", "message_id", "template_id", "iplik_rengi", "ipucu", "ipek", "tipi",
  "sicil_ofisi", "cardinality", "card_title", "photo_count", "category_description", "login_url", "dinamik", "dinleyici", "ceza_puani", "engelleme_sayisi", "engellendi",
  // R2 M-5: bilinçli olarak EŞLEŞMEYEN çıplak adlar (yanlış pozitif maliyeti kazançtan büyük; sutunlar.yaml başlık yorumu): sözlük bunları işaretlemez
  "cv", "resume", "resume_token", "signature", "hmac_signature", "pan", "panel", "photo",
  // sayaç / liste / politika / oran son ekli adlar (inceleme M-6): ad kişisel bir alan GİBİ görünse de değer sayaç, liste veya ayardır
  // NOT: `*_list/_listesi` burada YOK (kişisel ve özel nitelikli listeler işaretlenir) ve `religion_list`, `ilac_listesi`, `diagnosis_count` da YOK (özel nitelikli veri; inceleme N-1).
  "email_count", "phone_count", "telefon_sayisi", "adres_sayisi", "child_count", "patient_count", "hasta_sayisi", "cocuk_sayisi", "age_group", "gender_neutral", "sex_ratio", "password_policy",
  "kart_adedi", "hasta_adedi", "user_group", "tckn_sayisi", "ilac_sayisi", "medication_count",
  // sondaki rakam dışlamayı aşmamalı (inceleme N-2)
  "email_count2", "email_count_2", "patient_count1", "age_group2", "sex_ratio2", "telefon_sayisi_3",
  // rakam sonekli ve çoğul AMA kişisel olmayan adlar: rakam/çoğul katlama yeni yanlış pozitif üretmemeli
  "sha256", "sha1", "md5", "utf8", "base64", "s3_key", "s3_bucket", "col1", "col2", "field2", "field_3", "ean13", "v2", "api_v2", "oauth2", "x1", "y2", "h264", "i18n",
  "status", "items", "orders", "products", "series", "analysis", "categories", "settings_json", "rows", "lines", "tags", "ids", "links", "alias", "bonus", "focus", "access", "process", "class",
];

describe("sütun sözlüğü: yanlış pozitif ve kapsam", () => {
  test("kisisel_veri_sutunlari_dogru_siniflanir", () => {
    const eksik: string[] = [];
    for (const [ad, sinif, ozel] of KISISEL) {
      const bulunan = sutunTara(ad).isaretler.find((i) => i.sinif === sinif);
      if (bulunan === undefined || bulunan.ozel_nitelikli !== (ozel ?? false)) eksik.push(`${ad} → ${sinif}${ozel ? " (özel)" : ""}: ${JSON.stringify(sutunTara(ad).isaretler)}`);
    }
    expect(eksik).toEqual([]);
    expect(KISISEL.length).toBeGreaterThanOrEqual(100);
  });

  test("kisisel_olmayan_sutunlarda_yanlis_pozitif_yok", () => {
    const yanlis = KISISEL_OLMAYAN.filter((ad) => sutunTara(ad).isaretler.length > 0).map((ad) => `${ad}: ${JSON.stringify(sutunTara(ad).isaretler)}`);
    expect(yanlis).toEqual([]);
    expect(KISISEL_OLMAYAN.length).toBeGreaterThanOrEqual(150);
    // spec U6: kişisel veri olmayan sütunlarda yanlış pozitif oranı %10'un altında (burada sıfır beklenir)
    expect(yanlis.length / KISISEL_OLMAYAN.length).toBeLessThan(0.1);
  });

  // KVKK m.6/1 başlıkları: her başlık için en az bir Türkçe ve bir İngilizce ad ÖZEL NİTELİKLİ çıkmalı. Eksik bir başlık burada düşer (inceleme K-1:
  // kılık-kıyafet hiçbir testte yoktu). Tam kapsam iddiası değildir; yalnız başlıkların boş kalmadığının kapısıdır.
  const M6: Array<[string, string[], string[]]> = [
    ["ırk", ["irk"], ["racial_origin"]],
    ["etnik köken", ["etnik_koken"], ["ethnicity"]],
    ["siyasi düşünce", ["siyasi_gorus"], ["political_opinion"]],
    ["felsefi inanç", ["felsefi_inanc"], ["philosophical_belief"]],
    ["din, mezhep ve diğer inançlar", ["mezhep", "din"], ["religion"]],
    ["kılık ve kıyafet", ["kilik_kiyafet"], ["headscarf", "dress_code"]],
    ["dernek, vakıf ve sendika üyeliği", ["sendika_uyeligi", "dernek_uyeligi"], ["union_membership"]],
    ["sağlık", ["saglik_durumu"], ["medical_condition"]],
    ["cinsel hayat", ["cinsel_tercih", "cinsel_hayat"], ["sex_life", "sexual_orientation"]],
    ["ceza mahkûmiyeti ve güvenlik tedbirleri", ["sabika_kaydi", "guvenlik_tedbiri"], ["criminal_record"]],
    ["biyometrik veri", ["parmak_izi"], ["facial_recognition"]],
    ["genetik veri", ["genetik_veri"], ["genetic_data"]],
  ];

  test.each(M6)("kvkk_m6_basliklari: %s", (_baslik, turkce, ingilizce) => {
    expect(turkce.length).toBeGreaterThanOrEqual(1);
    expect(ingilizce.length).toBeGreaterThanOrEqual(1);
    for (const ad of [...turkce, ...ingilizce]) {
      const isaretler = sutunTara(ad).isaretler;
      expect(isaretler.length, `${ad} hiç işaretlenmedi`).toBeGreaterThan(0);
      expect(
        isaretler.some((i) => i.ozel_nitelikli),
        `${ad} özel nitelikli çıkmadı: ${JSON.stringify(isaretler)}`,
      ).toBe(true);
    }
  });

  test("kvkk_m6_tablosu_12_baslik_icerir", () => {
    expect(M6.length).toBe(12);
  });

  test("cinsel_hayat_genel_cinsiyetten_once_eslesir", () => {
    // `sex`/`cinsiyet` genel (özel DEĞİL) kimlik desenidir; `sex_life` gibi adlar onunla değil, özel desenle eşleşmeli
    for (const ad of ["sex_life", "sex_orientation", "sex_preference", "cinsel_tercih", "cinsel_hayat", "sexLife", "SexOrientation"]) {
      const kimlik = sutunTara(ad).isaretler.filter((i) => i.sinif === "kimlik");
      expect(kimlik.length, ad).toBe(1);
      expect(kimlik[0].ozel_nitelikli, ad).toBe(true);
    }
    // genel cinsiyet özel nitelikli sayılmaz (ayrım korunur)
    for (const ad of ["sex", "gender", "cinsiyet"]) expect(sutunTara(ad).isaretler.every((i) => !i.ozel_nitelikli), ad).toBe(true);
  });

  test("sayac_ve_ilke_ekleri_yalniz_ozel_olmayan_ve_orta_guvenli_ozel_adi_dusurur", () => {
    // `patient_count` (özel, orta) tek başına `ozel_nitelikli_veri:true` üretirdi (inceleme M-6); özel OLMAYAN sayaç/ilke adları da profili kirletmemeli
    const sayac = semaTara({ sema: "CREATE TABLE t (patient_count int, email_count int, age_group text, password_policy text, sex_ratio real, gender_neutral bool);" }, SOZLUK);
    expect(sayac.isaretler).toEqual([]);
    expect(sayac.profil_katkisi).toEqual({});
    // liste eki hiçbir şeyi düşürmez: özel nitelikli liste özel, kişisel liste kişisel işaretlenir
    const liste = semaTara({ sema: "CREATE TABLE t (religion_list text, email_list text);" }, SOZLUK);
    expect(liste.isaretler.map((i) => [i.yer, i.sinif, i.ozel_nitelikli])).toEqual([["t.religion_list", "kimlik", true], ["t.email_list", "iletisim", false]]);
    expect(liste.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true });
    // ek yalnız SON sözcük olduğunda geçerlidir ve eşleşme ekin içinde bitiyorsa korunur
    for (const ad of ["blood_group", "kan_grubu", "bloodGroup"]) expect(sutunTara(ad).isaretler.some((i) => i.sinif === "saglik" && i.ozel_nitelikli), ad).toBe(true);
    // ekten ÖNCE bitmeyen kişisel eşleşme (ek ayrı bir sözcüktür) işaretlenir; ek son sözcükse özel olmayan eşleşme düşer
    expect(sutunTara("email_address_count").isaretler.some((i) => i.sinif === "iletisim")).toBe(false);
    expect(sutunTara("email_count_address").isaretler.some((i) => i.sinif === "iletisim")).toBe(true);
    expect(sutunTara("telefon_numarasi").isaretler.some((i) => i.sinif === "iletisim")).toBe(true);
    // özel nitelikli + sayaç eki: yalnız orta güven düşer (hasta/ilac orta; tanı/sabıka yüksek)
    for (const ad of ["patient_count", "hasta_sayisi", "ilac_sayisi", "medication_count", "hasta_adedi"]) expect(sutunTara(ad).isaretler, ad).toEqual([]);
    for (const ad of ["diagnosis_count", "diagnosis_sayisi", "sabika_sayisi", "criminal_record_count", "sabika_adedi", "teshis_adedi"]) {
      expect(sutunTara(ad).isaretler.some((i) => i.ozel_nitelikli), ad).toBe(true);
    }
  });

  // Sağlık, kimlik belgesi ve ikamet eş anlamlıları: [desen, sınıf, özel nitelikli mi, eşleşen adlar, eşleşmeyen adlar]. Olumsuz adlar deseni değil BÜTÜN sözlüğü sınar: o sınıfta hiç işaret çıkmamalıdır.
  const ES_ANLAMLILAR: Array<[string, string, boolean, string[], string[]]> = [
    ["(^|_)((on_?)?(tani|tanisi|tanilari?))(_|$)", "saglik", true, ["tani","on_tani","hastanin_tanisi","tani_tarihi"], ["tanim","tanitim_yazisi","urun_tanimi"]],
    ["(^|_)(icd(_?(9|kodu|code|kod))?)(_|$)", "saglik", true, ["icd_kodu","icdCode"], ["icdn","ice_code"]],
    ["(^|_)((tibbi|medikal|medical|clinical|klinik|hospital|hastane)_?(gecmisi|kaydi|raporu|belge|belgesi|dosya|dosyasi|file|bulgu|bulgusu|findings?|notu|issues?|problems?|needs?|certificate|exam|examination|summary|treatment|diagnosis))(_|$)", "saglik", true, ["tibbi_gecmisi","medical_certificate","hastane_raporu","medicalIssues"], ["medical_store_name","klinik_adi","hospital_city"]],
    ["(^|_)((rahatsizlik|rahatsizligi|enfeksiyon|infection|bulasici_?hastalik|komorbidite|comorbidity|comorbidities))(_|$)", "saglik", true, ["rahatsizligi","comorbidities"], ["rahatlik_puani","inflection_point"]],
    ["(^|_)((hipertansiyon|hypertension|hepatit|hepatitis|tuberkuloz|tuberculosis|migren|migraine|obezite|obesity|alzheimer|parkinson|tumor|tumour|insulin|hemoglobin))(_|$)", "saglik", true, ["insulin_dozu","hypertension"], ["tension","insulation"]],
    ["(^|_)(fertility|kolesterol|cholesterol|(oksijen|oxygen)_?(seviyesi|level))(_|$)", "saglik", true, ["soil_fertility","kolesterol","cholesterol_mg","oksijen_seviyesi","oxygenLevel"], ["fertilizer","oxygen_tank_price","su_seviyesi"]],
    ["(^|_)((anksiyete|anxiety|bipolar|sizofreni|schizophrenia|otizm|autism|adhd|dehb|psikolog|psychologist|psikoterapi|psychotherapy|terapist|therapist))(_|$)", "saglik", true, ["autism","terapist_notu","anksiyete_duzeyi"], ["therapeutic_goods_code","polar_koordinati_yok"]],
    ["(^|_)((alerjisi|alerjik|allergic|intolerans|intoleransi|intolerance))(_|$)", "saglik", true, ["gida_alerjisi","lactose_intolerance"], ["tolerance","enerjik"]],
    ["(^|_)((maluliyet|maluliyeti|is_?goremezlik|ozur_?(durumu|orani|grubu)|handicap|(visual|hearing|mobility)_?impairment|wheelchair|tekerlekli_?sandalye|(special|accessibility)_?needs?|ozel_?gereksinim[a-z]*))(_|$)", "saglik", true, ["maluliyet_orani","special_needs","hearing_impairment"], ["ozel_gun","accessibility_label","impairment_loss"]],
    ["(^|_)(((madde|sigara|alkol|ilac)_?(kullanimi|bagimliligi)|(substance|alcohol|drug|tobacco)_?(use|abuse|addiction|consumption)|smoker|smoking_?status|sigara_?iciyor_?mu))(_|$)", "saglik", true, ["sigara_kullanimi","smoking_status","alcohol_consumption"], ["paket_bagimliligi","disk_usage","madde_no"]],
    ["(^|_)((regl|adet_?dongusu|menstrual|menstruation|ovulation|yumurtlama|menopoz|menopause|dogum_?kontrol|contracepti(ve|on)|kurtaj|abortion|miscarriage|tup_?bebek|ivf|infertility|kisirlik|emzirme|breastfeeding))(_|$)", "saglik", true, ["adet_dongusu","menstrual_cycle_day","emzirme_durumu"], ["adet","adet_fiyati","abort_reason"]],
    ["(^|_)((rontgen|mri|tomografi|ultrason|ultrasound|ekg|ecg|biyopsi|biopsy|patoloji|pathology|radyoloji|radiology|goruntuleme_?sonucu))(_|$)", "saglik", true, ["biyopsi_sonucu","mri_report","ekg_kaydi"], ["x_ray_trace","goruntuleme_adedi"]],
    ["(^|_)((spo2|(oksijen|oxygen)_?(saturasyonu|saturation)|vital_?signs?|hayati_?bulgular|yasamsal_?bulgular|(vucut|body)_?(isisi|sicakligi|temperature|fat|yagi?_?orani)))(_|$)", "saglik", true, ["spo2","vital_signs","vucut_sicakligi"], ["body","oxygen_tank_price","signs"]],
    ["(^|_)((yatis_?(nedeni|tanisi)|taburcu(luk)?|discharge_?(summary|diagnosis)|hospitali[sz](ed|ation)|triyaj|protez|prosthe(sis|tic)|organ_?(bagisi|nakli|donor|donation)))(_|$)", "saglik", true, ["taburcu_tarihi","hospitalization_reason","protez_turu"], ["organization_name","yatis_kapasitesi","discharge_port"]],
    ["(^|_)((aile_?hekimi|family_?(doctor|physician)|primary_?care_?(doctor|physician|provider)|attending_?physician|tedavi_?eden_?(doktor|hekim)))(_|$)", "saglik", true, ["aile_hekimi","attending_physician"], ["doktor_unvani","family_plan"]],
    ["(^|_)((asi_?(adi|dozu|turu)|vaccinated|immuni[sz]ed|drug|drugs|medicine|medicines|dozaj|dosage|e_?recete|treatment_?(plan|notes?|history|start|end|date)))(_|$)", "saglik", true, ["asi_dozu","vaccinated","treatment_plan","medicine_name"], ["asi","treatment","drugstore_chain"]],
    ["(^|_)((dietary_?(restrictions?|requirements?|needs?)|(beslenme|diyet|gida)_?(kisiti|kisitlamasi|kisitlamalari)))(_|$)", "saglik", true, ["dietary_restrictions","beslenme_kisitlamasi"], ["diet_menu_price","gida_kategorisi"]],
    ["(^|_)(kimlik_?(kart[a-z]*|belge[a-z]*|seri[a-z]*|fotokopi[a-z]*|goruntu[a-z]*|on_?yuz[a-z]*|arka_?yuz[a-z]*))(_|$)", "kimlik", false, ["kimlik_karti_no","kimlikSeriNo","kimlik_on_yuz"], ["kimlik_dogrulama_yontemi","kurumsal_kimlik_rengi"]],
    ["(^|_)((nufus_?(cuzdan[a-z]*|kayit[a-z]*|kaydi|ornegi)|cuzdan_?seri[a-z]*|aile_?sira_?no|birey_?sira_?no|kutuk_?(sira_?)?no))(_|$)", "kimlik", false, ["nufus_kayit_ornegi","aile_sira_no"], ["nufus","sira_no","cuzdan_bakiyesi","cilt_no"]],
    ["(^|_)((identity|id|identification|national)_?(card|document|doc|paper|papers))(_|$)", "kimlik", false, ["identity_card","idDocumentNumber","national_card"], ["card","document_no","grid_card"]],
    ["(^|_)(((government|gov)_?(issued_?)?|state_?issued_?)id)(_|$)", "kimlik", false, ["government_id","state_issued_id"], ["government_unit","state_id"]],
    ["(^|_)(tc)(_|$)", "kimlik", false, ["tc","musteri_tc"], ["tcp","tc_id","etc"]],
    ["(^|_)((yabanci_?kimlik[a-z]*|ykn|alien_?(no|number|registration)|(foreigner|resident)_?(id_?)?(no|number)|resident_?card))(_|$)", "kimlik", false, ["yabanci_kimlik","ykn","resident_card"], ["foreign_id","resident_id","yabanci_dil"]],
    ["(^|_)((ikamet|oturma|calisma)_?(izni|tezkeresi)|(residence|residency|work)_?permit)(_|$)", "kimlik", false, ["ikamet_izni_no","calismaIzni","work_permit"], ["calisma_saati","permit_all","network_permit"]],
    ["(^|_)((visa_?(no|number|type|status|expiry)|vize_?(no|numarasi|turu|bitis)|travel_?document|seyahat_?belgesi|green_?card|immigration_?status|multeci|refugee|asylum))(_|$)", "kimlik", false, ["visa_number","vize_turu","immigration_status"], ["visa","vize","vize_notu"]],
    ["(^|_)((surucu_?belge[a-z]*|drivers?_?permit|driver_?lic|military_?(status|service)|askerlik|terhis_?(tarihi|belgesi)|dogum_?belgesi|birth_?certificate|evlilik_?cuzdani|marriage_?certificate))(_|$)", "kimlik", false, ["surucu_belgesi_no","military_status","birth_certificate"], ["surucu_surumu","certificate","driver_name_db"]],
    ["(^|_)(ikamet(gah)?(_?(adresi|yeri|ili|ilcesi|sehri|il|ilce|sehir|belgesi))?)(_|$)", "iletisim", false, ["ikametgah","ikamet_ilcesi","ikamet_il_id"], ["ikame_urun","ikame"]],
    ["(^|_)((residence|residency|domicile|yerlesim_?yeri|hometown|home_?(town|city|district)|city_?of_?residence|memleket|memleketi))(_|$)", "iletisim", false, ["country_of_residence","yerlesim_yeri","hometown"], ["president","yerlesim_plani","home","is_residential"]],
    ["(^|_)((beklenen|istenen|expected|desired)_?(maas|salary|income)_?(min|max|minimum|maximum)|maas_?ucreti)(_|$)", "finans", false, ["beklenen_maas_min","expectedSalaryMax","maas_ucreti"], ["salary_max","expected_price_min","kargo_ucreti"]],
    ["(^|_)((oturdugu|yasadigi|dogdugu)_?(il|ilce|yer|adres|sehir|semt|ulke))(_|$)", "iletisim", false, ["oturdugu_ilce","yasadigiSehir"], ["oturum","sehir"]],
    ["(^|_)((apartman|apartment|apt|flat|house|building)_?(no|num|number|numarasi))(_|$)", "iletisim", false, ["apartment_no","house_number"], ["kat_no","daire","flat_rate"]],
    ["(^|_)((avenue|boulevard|bulvar|semt|semti|uavt(_?(kodu|no))?|street_?(name|number)))(_|$)", "iletisim", false, ["uavt_kodu","semt","boulevard"], ["revenue","avenger"]],
  ];

  test.each(ES_ANLAMLILAR)("es_anlamlilar: %s", (desen, sinif, ozel, eslesen, eslesmeyen) => {
    const kural = SOZLUK.sutunlar.find((k) => k.desen === desen);
    expect(kural, "sözlükte yok").toMatchObject({ sinif, ozel_nitelikli: ozel });
    const tek = { sutunlar: [kural!], paketler: [] };
    for (const ad of eslesen) expect(semaTara({ sema: [{ tablo: "t", sutunlar: [{ ad }] }] }, tek).isaretler.length, `${ad} bu desenle eşleşmeli`).toBe(1);
    for (const ad of eslesmeyen) expect(sutunTara(ad).isaretler.filter((i) => i.sinif === sinif), ad).toEqual([]);
  });

  // Kişisel sözcük adın yalnız niteleyeniyse (adın sonu bir nesneyi, ayarı, görünümü, sayacı, türü ya da başka bir satırı anlatıyorsa) sütun kişisel veri değildir.
  test("kisisel_sozcuk_yalniz_niteleyense_isaretlenmez", () => {
    const nesne = {
      nesne: ["email_body", "mail_konusu", "eposta_sablonu", "email_template_name", "smsPhoneProvider", "telefon_markasi", "phone_model", "email_theme", "mail_server", "email_campaign_sent_at", "eposta_kuyrugu", "email_handlers"],
      ayar: ["sifre_politikasi", "password_rule", "email_notifications", "email_flags", "phone_required", "adres_zorunlu", "email_ayarlari", "location_mode", "passwordRequirements", "password_strength", "konum_ayari"],
      gorunum: ["emailPlaceholder", "telefon_etiketi", "adres_basligi", "address_format", "birth_date_format", "phone_icon", "email_column_width", "adres_sirasi", "telefon_goster"],
      sayac: ["yas_siniri", "password_length", "email_limit", "telefon_adedi", "ip_kotasi", "salary_max", "ip_range", "ip_araligi", "telefon_araligi", "yas_ortalamasi", "login_ip_count_today", "salary_range_min", "yas_araligi_sayisi"],
      tur: ["telefon_tipi", "adres_turu", "phoneType", "email_category", "yas_grubu", "credit_card_type", "address_type_2", "ip_version", "salary_currency"],
      disAnahtar: ["address_id", "teslimat_adresi_id", "phone_uuid", "konum_id", "email_template_id", "default_address_id", "iban_id", "email_ids", "email_uuid", "phone_id", "telefon_id", "adres_id", "maas_araligi_id"],
    };
    const isaretli = Object.values(nesne).flat().filter((ad) => sutunTara(ad).isaretler.length > 0);
    expect(isaretli).toEqual([]);
  });

  test("kisiye_ait_ad_niteleyen_ekiyle_dusmez", () => {
    const kisiye = [
      // değerin kendisi, parçası, durumu, saklanma biçimi
      "email_verified_at", "eposta_dogrulandi", "phone_number", "phone_area_code", "phone_extension", "telefon_dahili", "adres_satiri_1", "address_line2", "address_city", "adres_ilce", "adres_tarifi",
      "address_unit", "email_hash", "email_encrypted", "telefon_maskeli", "email_status", "home_phone_2", "address_history", "konum_gecmisi", "ip_log", "location_url", "email_consent", "maas_tutari", "income_level",
      // yaşın, doğumun ve gelirin aralığı kişinin beyanıdır; alan, değerin durduğu yerdir
      "yas_araligi", "age_range", "maas_araligi", "salary_range", "gelir_duzeyi_araligi", "income_range", "birth_year_range", "dogum_yili_araligi", "full_name_field", "ad_soyad_alani", "address_field_1", "email_field",
      // seçim listesinden gelen değer: dış anahtar ya da tür, değerin kendisidir
      "cinsiyet_id", "gender_type", "uyruk_id", "nationality_id", "medeni_durum_id", "marital_status_id", "meslek_id", "dogum_yeri_id", "pasaport_id", "adres_il_id", "address_city_id", "mahalle_id",
      // eşleşme son sözcüğü kendisi tüketiyor
      "device_id", "session_id", "national_id", "tax_id", "facebook_id", "credit_limit", "insurance_policy", "kart_limiti_iban",
      // niteleyenden sonra yeniden kişisel sözcük geliyor
      "email_template_recipient_email", "email_job_ip_address", "address_type_phone",
    ];
    expect(kisiye.filter((ad) => sutunTara(ad).isaretler.length === 0)).toEqual([]);
  });

  test("ozel_nitelikli_ad_nesne_ekiyle_dusmez", () => {
    // boş uyarı burada kaçırmadan ucuzdur; yalnız eski sayaç ekleri (count, sayisi, adedi, ratio) `orta` güvenliyi düşürür
    const ozel = ["hasta_id", "patient_type", "saglik_formu", "disability_category", "religion_id", "din_id", "biometric_template_type", "face_template", "parmak_izi_sablonu", "sendika_id", "ilac_turu", "mezhep_kodu", "criminal_record_type", "engelli_grubu", "ameliyat_sirasi", "hasta_mesaji", "patient_limit", "allergy_label"];
    expect(ozel.filter((ad) => !sutunTara(ad).isaretler.some((i) => i.ozel_nitelikli))).toEqual([]);
    // sayaç yalnız son sözcükse sayaçtır
    expect(sutunTara("hasta_sayisi").isaretler).toEqual([]);
    expect(sutunTara("hasta_sayisi_notu").isaretler.map((i) => i.sinif)).toEqual(["saglik"]);
    // aynı adda özel olmayan eşleşme düşer, özel olan kalır
    expect(sutunTara("hasta_adres_id").isaretler.map((i) => i.sinif)).toEqual(["saglik"]);
  });

  test("eposta_kimligi_orta_guvenle_isaretlenir", () => {
    // adresin kendisi de başka bir satırın anahtarı da olabilir
    const gorulen = (ad: string): string[] => sutunTara(ad).isaretler.map((i) => `${i.sinif}/${i.guven}`);
    for (const ad of ["email_id", "emailId", "eposta_id", "e_posta_id", "user_email_id", "email_id_2", "email_id_hash"]) expect([ad, gorulen(ad)]).toEqual([ad, ["iletisim/orta"]]);
    // özel nitelikli eşleşmenin ve sonradan yeniden geçen kişisel sözcüğün güveni düşmez
    expect(gorulen("kan_grubu_email_id").sort()).toEqual(["iletisim/orta", "saglik/yuksek"]);
    expect(gorulen("email_id_phone")).toEqual(["iletisim/yuksek"]);
    // araya giren nesne sözcüğü adı yine düşürür
    expect([gorulen("email_template_id"), gorulen("email_id_type")]).toEqual([[], []]);
  });

  test("aralik_ve_eposta_kimligi_tasiyan_tablo_sessiz_kalmaz", () => {
    const sonuc = semaTara({ sema: "CREATE TABLE musteri_profili (id int, yas_araligi text, maas_araligi text, email_id text);" }, SOZLUK);
    expect(sonuc.isaretler.map((i) => [i.yer, i.sinif, i.guven])).toEqual([
      ["musteri_profili.yas_araligi", "dogum_tarihi", "orta"],
      ["musteri_profili.maas_araligi", "finans", "orta"],
      ["musteri_profili.email_id", "iletisim", "orta"],
    ]);
    expect(sonuc.profil_katkisi).toMatchObject({ kisisel_veri: true });
  });

  // `cocuk` sınıfı değerin türünü değil kişinin çocuk olduğunu söyler: satırın anahtarı da bunu söyler. Tablo adı taranmadığından okul şemasında tek ipucu çoğu kez bu anahtarlardır.
  test("cocuk_isareti_dis_anahtarda_ve_turde_dusmez", () => {
    const adlar = ["ogrenci_id", "student_id", "veli_id", "cocuk_id", "studentId", "guardian_id", "children_ids", "ogrenci_tipi", "cocuk_grubu"];
    expect(adlar.filter((ad) => !sutunTara(ad).isaretler.some((i) => i.sinif === "cocuk"))).toEqual([]);
    // sayaç bir kişi değildir; ağaç yapısının anahtarı çocuk değildir
    for (const ad of ["cocuk_sayisi", "ogrenci_sayisi", "student_count", "child_id", "parent_id"]) expect(sutunTara(ad).isaretler, ad).toEqual([]);
    // aynı adda öbür sınıfın niteleyeni yine düşer
    expect(sutunTara("ogrenci_adres_id").isaretler.map((i) => i.sinif)).toEqual(["cocuk"]);
    const okul = semaTara({ sema: "CREATE TABLE ogrenci_veli (ogrenci_id int, veli_id int); CREATE TABLE notlar (id int, ogrenci_id int, puan int);" }, SOZLUK);
    expect(okul.isaretler.map((i) => [i.yer, i.sinif, i.guven])).toEqual([["ogrenci_veli.ogrenci_id", "cocuk", "orta"], ["ogrenci_veli.veli_id", "cocuk", "orta"], ["notlar.ogrenci_id", "cocuk", "orta"]]);
    expect(okul.profil_katkisi).toEqual({ kisisel_veri: true, cocuk_kullanici: "bilinmiyor" });
  });

  // Toprağın verimi, besinin kolesterolü, sensörün oksijeni sağlık verisi değildir: işaret kalır ama kesinmiş gibi yazmaz
  test("sagliktan_baska_anlami_olan_sozcuk_orta_guvenle_isaretlenir", () => {
    const sonuc = semaTara({ sema: "CREATE TABLE tarla (id int, ad text, soil_fertility real); CREATE TABLE besin (id int, ad text, cholesterol_mg int, sodium_mg int); CREATE TABLE olcum (id int, sensor_id int, oxygen_level real);" }, SOZLUK);
    expect(sonuc.isaretler.map((i) => [i.yer, i.sinif, i.ozel_nitelikli, i.guven])).toEqual([["tarla.soil_fertility", "saglik", true, "orta"], ["besin.cholesterol_mg", "saglik", true, "orta"], ["olcum.oxygen_level", "saglik", true, "orta"]]);
  });

  // GEÇİT (inceleme N-1): özel nitelikli bir eşleşme liste/ilke ekiyle SESSİZCE kaybolmamalı; yüksek güvenli özel eşleşme sayaç ekiyle de kaybolmamalı.
  // Hem KISISEL'ın hem KVKK m.6 tablosunun her özel satırı taranır; yeni bir özel desen ya da yeni bir ek bu kapıdan geçmek zorundadır.
  test("ozel_nitelikli_ek_ile_dusmez", () => {
    const ozelAdlar = [...new Set([...KISISEL.filter(([, , ozel]) => ozel === true).map(([ad]) => ad), ...M6.flatMap(([, tr, en]) => [...tr, ...en])])];
    expect(ozelAdlar.length).toBeGreaterThanOrEqual(100);
    const kacak: string[] = [];
    for (const ad of ozelAdlar) {
      for (const ek of ["list", "listesi", "group", "policy", "neutral"]) {
        const sonuc = sutunTara(`${ad}_${ek}`).isaretler;
        if (!sonuc.some((i) => i.ozel_nitelikli)) kacak.push(`${ad}_${ek}: ${JSON.stringify(sonuc)}`);
      }
      if (sutunTara(ad).isaretler.some((i) => i.ozel_nitelikli && i.guven === "yuksek")) {
        for (const ek of ["count", "sayisi", "adedi", "ratio"]) {
          const sonuc = sutunTara(`${ad}_${ek}`).isaretler;
          if (!sonuc.some((i) => i.ozel_nitelikli)) kacak.push(`${ad}_${ek} (yuksek): ${JSON.stringify(sonuc)}`);
        }
      }
    }
    expect(kacak).toEqual([]);
    // açık satırlar (incelemenin saydığı adlar)
    for (const ad of ["ethnic_group", "religious_group", "political_group", "blood_group_list", "kan_grubu_listesi", "criminal_record_list", "ilac_listesi", "patient_list", "mezhep_listesi", "sendika_listesi", "religion_list", "diagnosis_list", "disability_group", "biometric_list"]) {
      expect(sutunTara(ad).isaretler.some((i) => i.ozel_nitelikli), ad).toBe(true);
    }
  });

  test("belirsiz_ciplak_sozcukler_ozel_ama_orta_guvenli", () => {
    // Başka anlamı olabilen çıplak sözcükler özel nitelikli kalır (sessizce kaybolmaz) ama `yuksek` DEĞİL `orta` etiketlenir (inceleme N-3)
    const belirsiz = ["denomination", "retina", "aids", "faith", "therapy", "gait", "covid", "coronavirus", "symptom", "laboratuvar", "chromosome", "prison", "infaz", "voice_sample", "fertility", "kolesterol", "cholesterol", "oksijen_seviyesi", "oxygen_level"];
    for (const ad of belirsiz) {
      const ozel = sutunTara(ad).isaretler.filter((i) => i.ozel_nitelikli);
      expect(ozel.length, ad).toBeGreaterThan(0);
      expect(ozel.every((i) => i.guven === "orta"), `${ad}: ${JSON.stringify(ozel)}`).toBe(true);
    }
    // bağlam eklenince kesinleşen adlar `yuksek` kalır
    for (const ad of ["retina_scan", "iris_code", "diagnosis", "hiv", "criminal_record", "genetic_data", "parmak_izi", "suc_kaydi", "infertility", "oxygen_saturation", "spo2"]) {
      expect(sutunTara(ad).isaretler.some((i) => i.ozel_nitelikli && i.guven === "yuksek"), ad).toBe(true);
    }
    // bilinen yanlış pozitifler artık `orta` etiketli
    for (const ad of ["retina_display", "teaching_aids", "gait_speed", "covid_rules", "symptom_checker", "laboratuvar_id", "chromosome_id", "prison_capacity", "infaz_tarihi", "coin_denomination", "good_faith", "therapy_area"]) {
      expect(sutunTara(ad).isaretler.every((i) => i.guven === "orta"), ad).toBe(true);
    }
  });

  test("rakam_ve_cogul_katlama_kisisel_olmayan_adlari_yakalamaz", () => {
    for (const ad of ["sha256", "utf8", "base64", "s3_key", "ean13", "oauth2", "status", "items", "analysis"]) {
      expect(sutunTara(ad).isaretler, ad).toEqual([]);
    }
  });

  test("kisi_adi_yalniz_rolle_birlesince_isaretlenir", () => {
    for (const ad of ["ad", "adi", "isim", "name", "urun_adi", "kategori_adi", "product_name"]) expect(sutunTara(ad).isaretler, ad).toEqual([]);
    for (const ad of ["musteri_adi", "customer_name", "calisan_adi", "hasta_adi"]) expect(sutunTara(ad).isaretler.length, ad).toBeGreaterThan(0);
  });

  test("ozel_nitelikli_isaret_guveni_ile_gelir", () => {
    const sonuc = sutunTara("din");
    expect(sonuc.isaretler).toEqual([{ yer: "t.din", sinif: "kimlik", ozel_nitelikli: true, guven: "orta" }]);
    expect(sutunTara("religion").isaretler[0]).toMatchObject({ ozel_nitelikli: true, guven: "yuksek" });
  });
});

describe("paket sözlüğü: dürüst yurt_disi", () => {
  test("yurt_ici_ve_yerel_kayitlar_acikca_listelenir", () => {
    // `false` sessizce aktarım yükümlülüğünü düşürür; yeni bir `false` kaydı bu listeyi bilerek güncellemelidir.
    const yurtIci = SOZLUK.paketler.filter((p) => !p.yurt_disi).map((p) => p.ad).sort();
    expect(yurtIci).toEqual(["@craftgate/craftgate", "@netgsm/sms", "craftgate", "iletimerkezi", "iyzipay", "netgsm", "ollama", "paytr"]);
    // `yurt_disi:false` olan her kayıt, doğrulanmış tek istisna dışında `dogrulanmadi:true` taşır; işaret de veri olarak gömülüdür (inceleme I-3)
    const dogrulanmayan = SOZLUK.paketler.filter((p) => p.dogrulanmadi === true).map((p) => p.ad).sort();
    expect(dogrulanmayan).toEqual(["@craftgate/craftgate", "@netgsm/sms", "craftgate", "iletimerkezi", "iyzipay", "netgsm", "paytr"]);
    expect(yurtIci.filter((ad) => !dogrulanmayan.includes(ad))).toEqual(["ollama"]); // yerel çalışma zamanı; dış hizmet değil
    for (const p of SOZLUK.paketler) if (p.dogrulanmadi !== undefined) expect(p.yurt_disi, p.ad).toBe(false); // işaret yalnız `false` ile anlamlı
    // belirsizliği YAML'da yazılı olmalı
    expect(paketlerYaml).toContain("DOĞRULANMADI");
    expect(paketlerYaml).toMatch(/iyzipay[^\n]*iyzico \(TR\)/);
    expect(paketlerYaml).toMatch(/ollama[\s\S]*Uzak bir `host`|Uzak bir `host`[\s\S]*ollama/);
    // bilinen yurt dışı hizmetler
    for (const ad of ["stripe", "@sentry/*", "posthog-js", "mixpanel-browser", "@segment/*", "firebase", "@google/maps", "@googlemaps/*", "twilio", "@sendgrid/*", "openai", "@anthropic-ai/sdk", "aws-sdk", "@aws-sdk/*"]) {
      expect(SOZLUK.paketler.find((p) => p.ad === ad), ad).toMatchObject({ yurt_disi: true });
    }
  });

  test("kapsam_ve_hizmet_siniflari", () => {
    const hizmet = (ad: string) => semaTara({ paketler: [ad] }, SOZLUK).isaretler[0]?.sinif;
    expect(hizmet("@sentry/node")).toBe("hata_izleme");
    expect(hizmet("sentry-sdk")).toBe("hata_izleme");
    expect(hizmet("posthog-js")).toBe("analitik");
    expect(hizmet("mixpanel-browser")).toBe("analitik");
    expect(hizmet("@segment/analytics-next")).toBe("analitik");
    expect(hizmet("firebase")).toBe("analitik");
    expect(hizmet("@google/maps")).toBe("harita");
    expect(hizmet("@googlemaps/js-api-loader")).toBe("harita");
    expect(hizmet("@sendgrid/mail")).toBe("eposta");
    expect(hizmet("twilio")).toBe("sms");
    expect(hizmet("stripe")).toBe("odeme");
    expect(hizmet("iyzipay")).toBe("odeme");
    expect(hizmet("react-facebook-pixel")).toBe("reklam");
    expect(hizmet("@aws-sdk/client-s3")).toBe("depolama");
    expect(hizmet("@aws-sdk/client-dynamodb")).toBe("depolama"); // @aws-sdk/* kapsamı
    expect(hizmet("aws-sdk")).toBe("depolama");
    expect(hizmet("openai")).toBe("yapay_zeka");
    expect(hizmet("@anthropic-ai/sdk")).toBe("yapay_zeka");
    expect(hizmet("anthropic")).toBe("yapay_zeka");
    // yerel kütüphaneler ve SMTP istemcisi bilinçli olarak yok
    for (const ad of ["leaflet", "@turf/turf", "nodemailer", "react", "express", "lodash", "zod"]) expect(hizmet(ad), ad).toBeUndefined();
  });

  test("alt_cizgi_ve_nokta", () => {
    expect(paketAdiKatla("google_cloud_storage")).toBe("google-cloud-storage");
    expect(paketAdiKatla("mailgun.js")).toBe("mailgun.js"); // nokta korunur: mailgun.js ≠ mailgun-js
    const hizmet = (ad: string) => semaTara({ paketler: [ad] }, SOZLUK).isaretler[0]?.sinif;
    expect(hizmet("google_cloud_storage")).toBe("depolama");
    expect(hizmet("mailgun.js")).toBe("eposta");
    expect(hizmet("mailgun-js")).toBe("eposta");
  });
});

describe("Siniflandirma: zod ↔ JSON Şema", () => {
  const sema: Json = semaOku("siniflandirma.schema.json");
  const ajvDogrula = siniflandirmaDogrulayicisi();

  const gecerli = (): Json => ({
    sutunlar: [{ desen: "(^|_)tckn(_|$)", sinif: "kimlik", ozel_nitelikli: false, guven: "yuksek" }],
    paketler: [
      { ad: "stripe", hizmet: "odeme", yurt_disi: true },
      { ad: "@sentry/*", hizmet: "hata_izleme", yurt_disi: true },
    ],
  });
  const degistir = (donustur: (d: Json) => void): Json => {
    const d = gecerli();
    donustur(d);
    return d;
  };

  const ORNEKLER: Array<[string, Json, boolean]> = [
    ["geçerli", gecerli(), true],
    ["boş listeler", { sutunlar: [], paketler: [] }, true],
    ["gerçek sözlük", SOZLUK, true],
    ["bilinmeyen sınıf", degistir((d) => (d.sutunlar[0].sinif = "din")), false],
    ["bilinmeyen güven", degistir((d) => (d.sutunlar[0].guven = "dusuk")), false],
    ["özel nitelikli sayı", degistir((d) => (d.sutunlar[0].ozel_nitelikli = "evet")), false],
    ["boş desen", degistir((d) => (d.sutunlar[0].desen = "")), false],
    ["çok uzun desen", degistir((d) => (d.sutunlar[0].desen = "a".repeat(257))), false],
    ["256 karakter desen", degistir((d) => (d.sutunlar[0].desen = "a".repeat(256))), true],
    ["sütun kuralında fazla alan", degistir((d) => (d.sutunlar[0].ornek = "x")), false],
    ["sütun kuralında eksik alan", degistir((d) => delete d.sutunlar[0].guven), false],
    ["bilinmeyen hizmet", degistir((d) => (d.paketler[0].hizmet = "mesajlasma")), false],
    ["yurt_disi metin", degistir((d) => (d.paketler[0].yurt_disi = "true")), false],
    ["paket kuralında fazla alan", degistir((d) => (d.paketler[0].surum = "1")), false],
    ["dogrulanmadi true", degistir((d) => ((d.paketler[0].yurt_disi = false), (d.paketler[0].dogrulanmadi = true))), true],
    ["dogrulanmadi false", degistir((d) => (d.paketler[0].dogrulanmadi = false)), false],
    ["dogrulanmadi metin", degistir((d) => (d.paketler[0].dogrulanmadi = "evet")), false],
    ["dogrulanmadi null", degistir((d) => (d.paketler[0].dogrulanmadi = null)), false],
    ["büyük harfli ad", degistir((d) => (d.paketler[0].ad = "Stripe")), false],
    ["boşluklu ad", degistir((d) => (d.paketler[0].ad = "str ipe")), false],
    ["boş ad", degistir((d) => (d.paketler[0].ad = "")), false],
    ["yalnız kapsam", degistir((d) => (d.paketler[0].ad = "@sentry")), false],
    ["boş kapsam jokeri", degistir((d) => (d.paketler[0].ad = "@/*")), false],
    ["kapsamsız joker", degistir((d) => (d.paketler[0].ad = "sentry/*")), false],
    ["ortada joker", degistir((d) => (d.paketler[0].ad = "@sentry/*/node")), false],
    ["sonda eğik çizgi", degistir((d) => (d.paketler[0].ad = "@sentry/")), false],
    ["kapsamlı tam ad", degistir((d) => (d.paketler[0].ad = "@sentry/node")), true],
    ["noktalı ve alt çizgili ad", degistir((d) => (d.paketler[0].ad = "mailgun.js_x")), true],
    ["214 karakter ad", degistir((d) => (d.paketler[0].ad = "a".repeat(214))), true],
    ["215 karakter ad", degistir((d) => (d.paketler[0].ad = "a".repeat(215))), false],
    ["sütunlar eksik", { paketler: [] }, false],
    ["paketler eksik", { sutunlar: [] }, false],
    ["sütunlar dizi değil", { sutunlar: {}, paketler: [] }, false],
    ["kök dizi", [], false],
  ];

  test.each(ORNEKLER)("ikisi_ayni_karari_verir: %s", (_ad, belge, beklenen) => {
    expect(ajvDogrula(belge), JSON.stringify(ajvDogrula.errors)).toBe(beklenen);
    expect(Siniflandirma.safeParse(belge).success).toBe(beklenen);
  });

  test("bilinen_fark_ust_duzey_ek_anahtar", () => {
    // Derleme kapısı (JSON Şema) sıkıdır; çalışma zamanı okuyucusu (zod) Katalog gibi ek üst düzey anahtarları atar
    const ekli = { ...gecerli(), baska_sozluk: [] };
    expect(ajvDogrula(ekli)).toBe(false);
    expect(Siniflandirma.safeParse(ekli).success).toBe(true);
    expect(Siniflandirma.parse(ekli)).toEqual(gecerli());
  });

  test("arama_ipuclari_sozlugu_semada_bildirilir_zod_siniflandirmasi_onu_atar", () => {
    // `arama_ipuclari` `uyum_kontrol` işaretçilerinin sözlüğüdür (`ipuclari.ts`); tarayıcının `Siniflandirma`sı onu okumaz ama şema onu bilir
    const ipuclari = { arama_ipuclari: [{ konu: "kisisel_veri", ifade: "Kişisel Verilerin Korunması Kanunu" }] };
    expect(ajvDogrula({ ...gecerli(), ...ipuclari })).toBe(true);
    expect(Siniflandirma.parse({ ...gecerli(), ...ipuclari })).toEqual(gecerli());
    expect(ajvDogrula({ ...gecerli(), arama_ipuclari: [{ konu: "yok", ifade: "xx" }] })).toBe(false);
  });

  test("paket_ad_deseni_iki_yerde_ayni", () => {
    expect(sema.$defs.PaketKurali.properties.ad.pattern).toBe(PAKET_AD_DESENI);
    expect(sema.$defs.SutunSinifi.enum).toEqual([...SUTUN_SINIFLARI]);
    expect(sema.$defs.PaketHizmeti.enum).toEqual([...PAKET_HIZMETLERI]);
  });

  test("katalogdan_okuma", () => {
    expect(katalogSiniflandirmasi({ katalog_surumu: "x", kurallar: [], siniflandirma: gecerli() })).toEqual(gecerli());
    expect(() => katalogSiniflandirmasi({ kurallar: [] })).toThrow();
    expect(() => katalogSiniflandirmasi({ siniflandirma: { sutunlar: [] } })).toThrow();
    expect(sutunAdiKatla("x")).toBe("x");
  });
});
