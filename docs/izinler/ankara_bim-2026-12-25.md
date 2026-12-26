---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: ankara_bim
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Ankara Bölge İdare Mahkemesi faaliyet raporları: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Ankara Bölge İdare Mahkemesi; yıllık faaliyet raporları. Kural ya da karar değildir, iş yükü verisidir: `resmi_veri` aracından verilir, her yanıt «hukuki dayanak değildir» der.
- Liste: `https://ankarabim.adalet.gov.tr/faaliyet-raporlari` (tek sayfa, 7 rapor, 2020–2025).
- Belge: PDF, Bakanlığın ortak dosya sunucusunda (`rayp.adalet.gov.tr`). **Rapora istek gitmez**, yalnız adresi verilir.
- Host: `ankarabim.adalet.gov.tr` ve `rayp.adalet.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız bu ikisi vardır.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`adalet_gm` kovası; Bakanlığın öbür birimlerinin kaynakları da onu kullanır, istekleri birbirini bekler).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından iki istek gitti: `robots.txt` ve liste sayfası. İkisi de 200 döndü, liste 529 milisaniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. 25 Aralık'ta hiçbir rapor açılmadı.

## 3. robots.txt

`https://ankarabim.adalet.gov.tr/robots.txt` 200 döndü, aynen:

```
User-agent: *
Disallow: /yonetim/
```

Liste yasak yolda değildir; istek aralığı bildirilmemiş. `rayp.adalet.gov.tr`de dosya yoktur (404, 24 Aralık 2026). Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Kayıtlı sayfada hak saklama satırı, telif etiketi ya da koşul bağlantısı **görülmedi**. Sözün görülmemesi izin değildir; sitenin öbür sayfalarında aranmadı. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **faaliyet raporunu saymıyor**. Metin verilmediği için soru bugün yalnız künye ve bağlantı bakımından önemlidir.

## 6. Kişi adları

Metin verilmez (`metin: "yok"`): belgeden ad ya da metin önbelleğe ve günlüğe girmez. Listedeki 7 adın hepsi okundu; mahkemenin adı ve yıldan başka bir şey taşımıyor. 26 Aralık 2026'da 2024 raporu ölçüm için okundu (92 sayfa): sunuş imzalı, görevli adı geçiyor; bazı sayfaları resim. Adlar güvenle ayıklanamadığı için metin kapalı kalır; nedenini `sabit_not` her yanıtta yazar.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir. Aynı gün, değeri az görülen listelerin de elenmeden eklenmesini istedi.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Bu sayfada o satır bile görülmedi (§4); aynı koşullar burada da geçerlidir. Başlıktaki `karar_tarihi` bu yanıtın günüdür.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir; hukukçu onayı yok.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:** listeden okunan künyeler önbellekte en çok **12 saat** durur; rapor alınmaz. Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/ankara_bim.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 6 rapor beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 7 rapor, uyarı yok.
- **Ad:** Ad bağlantının metnidir, başına mahkemenin adı yazılır. Raporlar menüde ve gövdede iki kez yazılıdır; aynı dosya bir kez verilir. 2020'nin iki ayrı dosyası vardır, ikisi de listededir. Bağlantısı bozulan rapor listeden düşerse yanıt «1'i okunamadı» der ve resmî sayfayı verir (kayıtlı sayfada 22 bozma denendi: 6'sında rapor düştü, altısında da uyarı var; 16'sında rapor öbür yerdeki bağlantısından okundu).
- **Tarih** listede yazmaz, boş kalır: raporun yılı adındadır, dosya adındaki gün yükleme günüdür, ikisi de tarih sayılmaz.
- **Kimlik** dosya adından ve adresin karmasından üretilir: mahkeme dosyayı yeni adla yüklerse değişir.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/ankara_bim.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
