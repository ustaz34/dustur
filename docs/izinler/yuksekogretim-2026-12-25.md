---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: yuksekogretim
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# YÖK usul ve esasları: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Yükseköğretim Kurulu; usul ve esasları, tüzük ve yönetmelikleri (PDF).
- Host: `www.yok.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://www.yok.gov.tr/tr/page/mevzuat-aYrMB` (tek sayfa, 24 Aralık'ta 9 belge). Belgeler aynı sitede `/documents/documents/…` altındadır. Yalnız usul ve esaslar, tüzükler ve yönetmelikler listeye girer (kalıp manifesttedir: `alinan`).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`yuksekogretim` kovası).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde dört istek gitti: `robots.txt` (iki gün), liste sayfası (24 Aralık) ve bir usul ve esas belgesi (25 Aralık). Liste ve belge 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Sonuçlar ölçüm raporundadır.

## 3. robots.txt

**Yasak yok.** `https://www.yok.gov.tr/robots.txt` iki günde de **200** döndü; dosyanın tamamı:

```
User-agent: *
Disallow:
```

Boş `Disallow` hiçbir yolu kapatmaz; istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Liste sayfasında hak saklama satırı **görülmedi**; kullanım koşulu, telif ya da yasal uyarı adlı bir bağlantı da yok. Sayfada kişisel verilere ilişkin aydınlatma metnine bağlantı var; koşul sayfası değildir, açılmadı. Sitenin öbür sayfalarında aranmadı.

Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **yönetmeliği adıyla sayıyor**, «usul ve esaslar»ı ve tüzüğü saymıyor. Kurulun kendi sitesinde yayımlamanın «resmen yayımlanan veya ilan olunan» koşulunu karşılayıp karşılamadığı da bu belgede yanıtlanmadı. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Belgeler kural metnidir (`kisisel_veri: dusuk`); örnek belgede kişi adı yoktu.
- T.C. kimlik no, telefon ve e-posta maskelenir. Alışılmadık biçimde yazılmış numara kaçabilir.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Hak saklama satırı** bu kaynağın listesinde görülmedi (§4). Kullanıcıya bu dilimin on kurumu birlikte soruldu; 25 Aralık 2026'da verdiği onayın koşulları bu kaynağa da uygulanır: yalnız kullanıcının kendi kullanımı, canlı okuma, metnin en çok 12 saat tutulması, resmî bağlantının verilmesi; ürün olarak sunulmadan önce kurumdan izin istenmesi. Başlıktaki `karar_tarihi` bu son karardır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir; hukukçu onayı yok.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar, Millî Eğitim Bakanlığı.

**Saklama:**

- Okunan belgenin metni ve listeden okunan künyeler önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar, yani listede kalan bir künye daha uzun durabilir.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır (ölçüm raporu, «Yöntem»).

**Uygulama:**

- `sources/yuksekogretim.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada (zaman aşımı, `http_5xx`) 60 saniye sonra bir kez daha, yani günde en çok iki. En az 7 belge beklenir. 24 Aralık'ta kaydedilen gerçek sayfada, ağsız: 9 belge, uyarı yok.
- **Numara** yazmaz; tarih yalnız değişiklik notlarındadır, belgenin tarihi sayılmaz: ikisi de künyede boş kalır. Kimlik adresteki 13 hanedir (`yuksekogretim:b…`); kurum dosyayı yeniden yüklerse o kimlik artık açılmaz, listeden yenisi alınır.
- **Konu araması** sitede yoktur: kapı sözcükleri yalnız belge başlıklarında arar ve bunu söyler.
- **Okunmayanlar:** metin katmanı olmayan (taranmış) belgenin yalnız künyesi ve bağlantısı verilir; OCR yok.

**Ölçülmeyenler.** Metni okunan tek belge birdir; öbür sekizinin metin katmanı bilinmiyor. Numara olmadığından kapı, açılan belgenin listede adı yazan belge olduğunu metinden denetleyemez.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/yuksekogretim.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Beklenen durumu yazan testler de güncellenir (`gateway/test/manifest-uretimi.test.ts`, `adapters-tr/tests/test_manifest_politika.py`).
