---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: bilirkisilik
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: yok_404
kosullar: bilinmiyor
ham_saklama: false
---
# Bilirkişilik Daire Başkanlığı genelgeleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Adalet Bakanlığı, Bilirkişilik Daire Başkanlığı; bilirkişilik genelgeleri (PDF).
- Host: `bilirkisilik.adalet.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://bilirkisilik.adalet.gov.tr/Home/SayfaDetay/genelgeler02072020034247` (tek sayfa, 24 Aralık'ta 3 genelge). Belgeler aynı sitede `/Resimler/SayfaDokuman/…` altındadır. Yalnız genelgeler listeye girer (kalıp manifesttedir: `alinan`).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`adalet_gm` kovası; Bakanlığın öbür üç biriminin kaynağı da onu kullanır, istekleri birbirini bekler).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde dört istek gitti: `robots.txt` (iki gün), liste sayfası (24 Aralık) ve 2025/1 sayılı genelge (25 Aralık). Liste ve belge 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Sonuçlar ölçüm raporundadır.

## 3. robots.txt

**Yayımlanmamış.** `https://bilirkisilik.adalet.gov.tr/robots.txt` iki günde de **404** döndü; gövde kısa bir hata sayfasıdır, kural satırı yok. Yasak ya da istek aralığı bildirilmemiş; manifestte `robots: yok_404` yazar. Dosyanın olmaması bir izin değildir.

## 4. Kullanım koşulları

Liste sayfasının altında bir hak saklama satırı var, aynen:

> T.C. Adalet Bakanlığı Bilirkişilik Daire Başkanlığı © Tüm Hakları Saklıdır.

Satır 24 Aralık'ta kaydedilen liste sayfasındandır. O sayfada kullanım koşulu, telif ya da yasal uyarı adlı bir bağlantı görülmedi; sitenin öbür sayfalarında aranmadı.

Satır genel bir hak saklama bildirimidir: robotları ya da yapay zekâyı ayrıca anmaz, izin de değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **genelgeyi adıyla sayıyor**, ama «resmen yayımlanan veya ilan olunan» koşuluyla. Birimin kendi sitesinde yayımlamanın bu koşulu karşılayıp karşılamadığı bu belgede yanıtlanmadı. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Genelge kural metnidir, kişiye ilişkin karar değildir (`kisisel_veri: dusuk`). Örnek belgenin ilk sayfasında kişi adı görülmedi; imzalayan görevlinin adı gizlenmez.
- **Bilirkişi sicili ve listeleri alınmaz:** yalnız yukarıdaki sayfa okunur.
- T.C. kimlik no, telefon ve e-posta maskelenir. Alışılmadık biçimde yazılmış numara kaçabilir.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Hak saklama satırı (§4)** için ayrıca soruldu. Kullanıcı 25 Aralık 2026'da satıra rağmen açılmasını onayladı; soru bu dilimin on kurumu için birlikteydi. Onayın koşulları: yalnız kullanıcının kendi kullanımı, canlı okuma, metnin en çok 12 saat tutulması, resmî bağlantının verilmesi; ürün olarak sunulmadan önce kurumdan izin istenmesi. Başlıktaki `karar_tarihi` bu son karardır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir: hak saklama satırı duruyor, hukukçu onayı yok.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar, Millî Eğitim Bakanlığı.

**Saklama:**

- Okunan genelgenin metni ve listeden okunan künyeler önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar, yani listede kalan bir künye daha uzun durabilir.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır (ölçüm raporu, «Yöntem»).

**Uygulama:**

- `sources/bilirkisilik.yaml`: `durum: aktif`, `robots: yok_404`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada (zaman aşımı, `http_5xx`) 60 saniye sonra bir kez daha, yani günde en çok iki. En az 2 genelge beklenir. 24 Aralık'ta kaydedilen gerçek sayfada, ağsız: 3 genelge, uyarı yok.
- **Kimlik denetimi:** açılan genelge kendi numarasını başka yazıyorsa metin verilmez. Numara satırı okunamayan genelge `kimlik_dogrulanamadi` uyarısıyla verilir: eski genelgelerin düzeni bilinmiyor.
- **Konu araması** sitede yoktur: kapı sözcükleri yalnız belge başlıklarında arar ve bunu söyler.
- **Tarih** listede yazmaz: künyede boş kalır, uydurulmaz.
- **Okunmayanlar:** metin katmanı olmayan (taranmış) belgenin yalnız künyesi ve bağlantısı verilir; OCR yok.

**Ölçülmeyenler.** Bakılan tek belge taramaydı, metni okunamadı. Öbür iki genelgenin metin katmanı bilinmiyor; üçü de tarama çıkarsa manifest `metin: yok` olur (planın kabul ölçütü).

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/bilirkisilik.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Beklenen durumu yazan testler de güncellenir (`gateway/test/manifest-uretimi.test.ts`, `adapters-tr/tests/test_manifest_politika.py`).
