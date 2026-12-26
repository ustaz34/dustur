---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: arabuluculuk
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: yok_404
kosullar: bilinmiyor
ham_saklama: false
---
# Arabuluculuk Asgari Ücret Tarifesi: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Adalet Bakanlığı, Arabuluculuk Daire Başkanlığı; yıllık Arabuluculuk Asgari Ücret Tarifesi (PDF).
- Host: `adb.adalet.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://adb.adalet.gov.tr/Home/SayfaDetay/ucret-tarifeleri30092020013011` (tek sayfa, 24 Aralık'ta 2020–2026 yıllarının 7 tarifesi). Belgeler aynı sitede `/Resimler/SayfaDokuman/…` altındadır. Yalnız yıllık asgari ücret tarifeleri listeye girer (kalıp manifesttedir: `alinan`).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`adalet_gm` kovası; Bakanlığın öbür üç biriminin kaynağı da onu kullanır, istekleri birbirini bekler).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde dört istek gitti: `robots.txt` (iki gün), liste sayfası (24 Aralık) ve 2026 yılı tarifesi (25 Aralık). Liste ve belge 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Sonuçlar ölçüm raporundadır.

## 3. robots.txt

**Yayımlanmamış.** `https://adb.adalet.gov.tr/robots.txt` iki günde de **302** koduyla ana sayfaya (`/`) yönlendirdi; yönlendirme izlenmedi. Gövde yalnız taşındı bildirimidir, kural satırı yok. Yasak ya da istek aralığı bildirilmemiş; manifestte `robots: yok_404` yazar. Dosyanın olmaması bir izin değildir.

## 4. Kullanım koşulları

Liste sayfasının altında bir hak saklama satırı var, aynen:

> T.C. Adalet Bakanlığı Arabuluculuk Daire Başkanlığı © Tüm Hakları Saklıdır.

Satır 24 Aralık'ta kaydedilen liste sayfasındandır. O sayfada kullanım koşulu, telif ya da yasal uyarı adlı bir bağlantı görülmedi; sitenin öbür sayfalarında aranmadı.

Satır genel bir hak saklama bildirimidir: robotları ya da yapay zekâyı ayrıca anmaz, izin de değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **tarifeyi adıyla saymıyor**. Örnek tarife Resmî Gazete'de yayımlanmıştır; maddedeki «tebliğ» sayılıp sayılmayacağı bu belgede yanıtlanmadı. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Tarife kural metnidir (`kisisel_veri: dusuk`); örnek belgede kişi adı yoktu.
- **Arabulucu sicili ve listeleri alınmaz:** yalnız yukarıdaki sayfa okunur.
- T.C. kimlik no, telefon ve e-posta maskelenir. Alışılmadık biçimde yazılmış numara kaçabilir.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Hak saklama satırı (§4)** için ayrıca soruldu. Kullanıcı 25 Aralık 2026'da satıra rağmen açılmasını onayladı; soru bu dilimin on kurumu için birlikteydi. Onayın koşulları: yalnız kullanıcının kendi kullanımı, canlı okuma, metnin en çok 12 saat tutulması, resmî bağlantının verilmesi; ürün olarak sunulmadan önce kurumdan izin istenmesi. Başlıktaki `karar_tarihi` bu son karardır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir: hak saklama satırı duruyor, hukukçu onayı yok.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar, Millî Eğitim Bakanlığı.

**Saklama:**

- Okunan tarifenin metni ve listeden okunan künyeler önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (yıl, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar, yani listede kalan bir künye daha uzun durabilir.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır (ölçüm raporu, «Yöntem»).

**Uygulama:**

- `sources/arabuluculuk.yaml`: `durum: aktif`, `robots: yok_404`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada (zaman aşımı, `http_5xx`) 60 saniye sonra bir kez daha, yani günde en çok iki. En az 6 tarife beklenir. 24 Aralık'ta kaydedilen gerçek sayfada, ağsız: 7 tarife, uyarı yok.
- **Ücret cetveli resimdir:** örnek tarifenin altı sayfasından üçü resimdi; saatlik ücretler ve yüzdeler metinde yoktu. Kapı cetveli okumaz. Bunu söyleyen not (`sabit_not`) ve resmî bağlantı kurumun yanıtlarında yazar; metindeki tutarlar yalnız asgari ücrettir.
- **Yıl denetimi:** açılan belgenin başlığı başka yılı yazıyorsa metin verilmez. Başlığındaki yıl okunamayan belge `kimlik_dogrulanamadi` uyarısıyla verilir.
- **Tarih** listede yazmaz: künyede boş kalır, uydurulmaz.

**Ölçülmeyenler.** Metni okunan tek tarife 2026 yılınınkidir. 2020–2025 tarifelerinin metin katmanı ve cetvellerinin resim olup olmadığı bilinmiyor.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/arabuluculuk.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Beklenen durumu yazan testler de güncellenir (`gateway/test/manifest-uretimi.test.ts`, `adapters-tr/tests/test_manifest_politika.py`).
