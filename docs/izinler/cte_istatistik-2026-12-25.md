---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: cte_istatistik
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: yok_404
kosullar: bilinmiyor
ham_saklama: false
---
# Ceza infaz ve denetimli serbestlik istatistikleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Adalet Bakanlığı, Ceza ve Tevkifevleri Genel Müdürlüğü; istatistik tabloları (PDF).
- Host: `cte.adalet.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://cte.adalet.gov.tr/Home/BilgiDetay/22` (tek sayfa, 25 Aralık'ta 6 dosya: mevcut, kurum statüsü, cinsiyet, öğrenim, yaş, denetimli serbestlik). Dosyalar aynı sitede `/Resimler/Dokuman/…` altındadır.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`adalet_gm` kovası; Bakanlığın öbür birimlerinin kaynakları da onu kullanır, istekleri birbirini bekler).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde beş istek gitti: `robots.txt` (iki gün), sitenin başka bir sayfası (24 Aralık), istatistik sayfası ve bir istatistik dosyası (25 Aralık). Sayfalar ve dosya 200 döndü; istatistik sayfası 0,3, dosya 0,7 saniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

**Açılan dosya** (cinsiyete ve infaz durumuna göre mevcut) tek sayfadır, metin katmanı ve verinin günü vardır. Satırın günü ile sayıları metinde aynı satırda kalıyor; sütun başlıkları ayrı satırlara dağılıyor, grafiğin sayıları tek başına araya giriyor.

## 3. robots.txt

**Yayımlanmamış.** `https://cte.adalet.gov.tr/robots.txt` iki günde de **404** döndü; gövde kısa bir hata sayfasıdır, kural satırı yok. Yasak ya da istek aralığı bildirilmemiş; manifestte `robots: yok_404` yazar. Dosyanın olmaması bir izin değildir.

## 4. Kullanım koşulları

Sayfanın altında bir hak saklama satırı var, aynen:

> T.C. Adalet Bakanlığı Ceza ve Tevkifevleri Genel Müdürlüğü © Tüm Hakları Saklıdır.

Satır 25 Aralık'ta kaydedilen istatistik sayfasındandır. O sayfada kullanım koşulu, telif ya da yasal uyarı adlı bir bağlantı görülmedi; sitenin öbür sayfalarında aranmadı.

Satır genel bir hak saklama bildirimidir: robotları ya da yapay zekâyı ayrıca anmaz, izin de değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **istatistiği saymıyor**. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Açılan tablo toplam sayılardır, kişiye ilişkin satır yoktur (`kisisel_veri: dusuk`). Öbür beş dosya açılmadı.
- **Belgenin kendi sözü:** açılan dosya, tablonun Resmî İstatistik Programı kapsamında olmadığını ve «hizmete özel olarak hazırlanmıştır» diye yazıyor. Dosya herkese açık sayfadadır; sözün gizlilik mi, yalnız kullanım amacı mı anlattığı belli değildir. Bu soru kullanıcıya sorulmadan metin açılmaz.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Başlıktaki `karar_tarihi` bu yanıtındır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir: hak saklama satırı duruyor.

**«Hizmete özel» sözüne rağmen künye ve bağlantı verilir** (projenin kararı, 25 Aralık 2026). Dosyayı kurumun kendisi herkese açık sitesinde yayımlıyor. Kapı dosyayı indirmez, içeriğini vermez; yalnız adını ve resmî bağlantısını gösterir. Dayanağı projenin yazılı kuralıdır: bu damganın çıktığı sitede metin kapalı kalır. Söz sonradan görüldüğü için kullanıcının yukarıdaki yanıtı onu kapsamaz; ayrıca soruldu. Kullanıcının kararı (25 Aralık 2026): dosyaların içeriği gerekmiyor, yalnız künye ve bağlantı kalır.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler önbellekte en çok **12 saat** durur. Dosyanın metni alınmaz. Ayrı bir künye kaydı yazılmaz.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır ve depoda değildir.

**Uygulama:**

- `sources/cte_istatistik.yaml`: `durum: aktif`, `robots: yok_404`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Araç:** yalnız `resmi_veri`. Her yanıt verinin hukuki dayanak olmadığını yazar.
- **Verinin günü** listede yazmaz. Dosya adındaki 17 hane yükleme anıdır, tarih sayılmaz: künyede tarih boş kalır, her yanıt günün belgenin içinden okunacağını ve açılan dosyanın Resmî İstatistik Programı kapsamında olmadığını yazdığını söyler.
- **Kimlik** yükleme anıdır: dosya yenilenince değişir, eski kimlik açılmaz, listeden yenisi alınır.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 5 dosya beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 6 dosya, uyarı yok.
- **Metin verilmez:** dosya hiç istenmez, künye ve resmî bağlantı verilir. İki neden: hangi sayının hangi sütunun olduğu metinden bilinmiyor (§2); belgenin kendi sözü (§6).

**Ölçülmeyenler.** Öbür beş dosyanın düzeni ve aynı sözü taşıyıp taşımadığı.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/cte_istatistik.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
