---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: ab_baskanligi
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Türkiye–AB ortaklık belgeleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Avrupa Birliği Başkanlığı; elektronik veri arşivi (PDF).
- Host: `www.ab.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://www.ab.gov.tr/files/ardb/elektronik_veri_arsivi.html` (tek sayfa). Belgeler aynı sitede `/files/ardb/evt/…` altındadır.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`ab_baskanligi` kovası).
- **Alınan dört bölüm, 896 belgenin 100'ü** (24 Aralık'ta kaydedilen sayfa):

  | Bölüm | Belge |
  |---|---|
  | Ortaklık ilişkileri: Ankara Anlaşması, Katma Protokol, Ortaklık Konseyi kararları (2000'e kadar), diğer | 64 |
  | Düzenli ilerleme raporları | 28 |
  | Katılım ortaklığı belgeleri | 4 |
  | 2000 sonrası Ortaklık Konseyi kararları | 4 |

- **Alınmayanlar:** AB'nin kendi antlaşma, zirve ve politika belgeleri; Türkiye bölümünün kalanı (ulusal program, ekonomik program, müzakere, mali işbirliği). Kalıp manifesttedir (`baglanti`); o belgelerin adresi açılmaz.

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde dört istek gitti: `robots.txt` (iki gün), liste sayfası (24 Aralık) ve 1/80 sayılı Ortaklık Konseyi Kararı (25 Aralık). Hepsi 200 döndü, hiçbiri 1 saniyeyi geçmedi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://www.ab.gov.tr/robots.txt` iki günde de 200 döndü. Bütünü, aynen:

```
User-agent: *
Allow: /
```

Yasak ya da istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Liste sayfasında hak saklama satırı, telif etiketi, kullanım koşulu ya da yasal uyarı bağlantısı **görülmedi**. Sitenin öbür sayfalarında aranmadı. Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **antlaşmayı, Ortaklık Konseyi kararını ve ilerleme raporunu adıyla saymıyor**. Belgelerin bir bölümü başka bir kurumun basılı derlemesinden alınmış çeviridir; çevirinin hakkı ayrıca bakılmadı. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Belgeler antlaşma, karar ve rapordur, kişiye ilişkin işlem değildir (`kisisel_veri: dusuk`). Raporlar kamuya mal olmuş olayları anlatırken kişi anabilir; ad gizlenmez. Raporların metni okunup bakılmadı.
- T.C. kimlik no, telefon ve e-posta maskelenir. Alışılmadık biçimde yazılmış numara kaçabilir.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir. Bu kaynak o onayın kapsamındadır.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Bu sayfada o satır bile yoktur; aynı koşullar ona da uygulanır. Başlıktaki `karar_tarihi` bu yanıtındır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Okunan belgenin metni ve listeden okunan künyeler önbellekte en çok **12 saat** durur. Ayrı bir künye kaydı yazılmaz.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır ve depoda değildir.

**Uygulama:**

- `sources/ab_baskanligi.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Araç:** yalnız `resmi_veri`. Her yanıt belgenin hukuki dayanak olmadığını, bağlayıcılığın Resmî Gazete'deki onaydan doğrulanacağını yazar.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 100 belge beklenir. 24 Aralık'ta kaydedilen gerçek sayfada, ağsız: 100 belge, uyarı yok.
- **Onarılan metin:** 1/80 sayılı Karar'ın dosyasında yazı tipi yanlış tanıtılmış: `ü` yerine `¸`, `ö` yerine `ˆ` çıkıyordu (20.756 karakterin 681'i). Kapı bunu harf harf geri çevirir; belgenin sözleri değişmez. Sağlam metne dokunulmaz. Onarılan metinde beklenmeyen bir karakter kalırsa (`m²` yerine `m≤` gibi) aslı tahmin edilmez; yanıt bazı harflerin okunamadığını söyler.
- **Numara denetimi:** başlık ile belgenin başı ayrı karar numarası yazıyorsa metin verilir, iki numara da söylenir. Dosya adının numarası da başlıkla karşılaştırılır: numaralı 58 kararın 57'sinde aynıdır, birinin başlığı «1/76», dosyasının adı `2_76`. Çelişki künyede ve liste yanıtında da yazar. Hangisinin doğru olduğu bilinmiyor: dosya açılmadı.
- **Tarih** listede yazmaz: künyede boş kalır, dosya adından çıkarılmaz.

**Ölçülmeyenler.** Metni okunan tek belge birdir. Öbür 99'unun metin katmanı, yazı tipinin bozulma biçimi ve boyu bilinmiyor; taranmış ya da çok büyük belgenin yalnız künyesi ve bağlantısı verilir.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/ab_baskanligi.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
