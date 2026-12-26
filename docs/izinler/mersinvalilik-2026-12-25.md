---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: mersinvalilik
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: kisitli
kosullar: bilinmiyor
ham_saklama: false
---
# Mersin Valiliği genel emirleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Mersin Valiliği; genel emirler.
- Host: `www.mersin.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://www.mersin.gov.tr/genelemirler` (tek sayfa, bir tablo; 2015–2026 yıllarının emirleri. Belgeler aynı sitede `/kurumlar/` altında PDF'tir).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`mersinvalilik` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından iki istek gitti: `robots.txt` ve liste sayfası. İkisi de 200 döndü, liste 0,6 saniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://www.mersin.gov.tr/robots.txt` 200 döndü. Bizi ilgilendiren bölümü, aynen:

```
User-agent: *
Disallow: /kullanicilar
Disallow: /ortak_icerik
Disallow: /kurumlar
Disallow: /Kurumlar
Disallow: /Kullanicilar
```

Dosyanın kalanı adıyla sayılan arşiv ve tarama robotlarını bütünüyle yasaklar; istek aralığı bildirilmemiş. Liste yasak yollarda değildir. **Emirlerin PDF'i `/kurumlar` altındadır, yani yasaktır:** o yola hiçbir istek gitmez, metin hiçbir zaman açılmaz. Yanıtta belgenin adresi yalnız bağlantı olarak durur. Manifestte `robots: kisitli` yazar.

## 4. Kullanım koşulları

Görünen metinde hak saklama satırı **yok**. Yalnız sayfanın başlığında bir telif etiketi var:

> `<meta name="copyright" content="Mersin Valiliği">`

Sayfanın altında «Kullanım ve Gizlilik» adlı bir bağlantı var, ama adresi boş (`href=""`): açılacak bir sayfa yok, adres uydurulmadı. Aynı sayfaya gömülü «Web Sitesi Gizlilik ve Çerez Politikası» okundu: kişisel verileri ve çerezleri anlatıyor; otomatik okumayı, kopyalamayı ya da ticari kullanımı yasaklayan söz görülmedi.

Sözün görülmemesi izin değildir. Sitenin öbür sayfalarında aranmadı. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **genel emri adıyla saymıyor**. Bugün metin verilmediği için soru yalnız künye ve bağlantı bakımından önemlidir.

## 6. Kişi adları

- Metin verilmez ve verilemez (`metin: "yok"`, §3); belgeden ad ya da metin önbelleğe ve günlüğe girmez.
- Listedeki 23 başlıktan ad taşıyabilecek ikisi ayrıca okundu: ikisi de kişi değil (bir kabahatin ve bir dinî bayramın adı).

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Bu sayfada o satır bile yoktur, yalnız telif etiketi vardır (§4); plan bu yanıtı ona da uygular. Başlıktaki `karar_tarihi` bu karardır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. `robots.txt`nin yasakladığı yolu açmaz; o yoldaki belge istenmez.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler önbellekte en çok **12 saat** durur. Belgenin metni alınmaz.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/mersinvalilik.yaml`: `durum: aktif`, `robots: kisitli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25. Bu kaynakta `metin` alanı `yok` dışında bir değer alamaz (`adapters-tr/hukuk_tr/manifest.py`, `BELGESI_YASAK`).
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 21 emir beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 23 emir, uyarı yok.
- **Kimlik:** Numara ve tarih tablonun ilk iki sütunundadır; üçüncü sütun sonraki kararın tarihidir, alınmaz. Yılı beş haneli yazılmış bir satırın **tarihi** boş kalır, tahmin edilmez. Numarası yazmayan bir emrin kimliği dosya adından okunur.
- **Yürürlük:** listede yazması emrin yürürlükte olduğunu göstermez; her yanıt bunu yazar.

**Ölçülmeyenler.** Hiçbir belge okunmadı, okunmayacak: emrin yürürlükte olup olmadığı künyeden anlaşılmaz, her yanıt bunu yazar.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/mersinvalilik.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
