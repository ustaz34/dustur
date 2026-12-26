---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: kayseribelediye
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Kayseri Büyükşehir Belediyesi yönetmelikleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Kayseri Büyükşehir Belediyesi; yönetmelikler.
- Host: `kayseri.bel.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır. `.bel.tr` soneki açılmadı, ad tek tek yazıldı (`EK_IZINLI_HOSTLAR`).
- Liste: `https://kayseri.bel.tr/yonetmelikler` (tek sayfa, 87 satır). 85'inin belgesi aynı sitede PDF'tir; ikisi `mevzuat.gov.tr`ye gider, alınmaz.
- Listenin bir bölümü belediyenin değil merkezî yönetimin yönetmeliğidir (ihale, devlet memurları, atık …), belediyenin sitesine yüklenmiş kopyasıdır ve eski olabilir. Her yanıt bunu ve güncel metnin `mevzuat_ara`da olduğunu yazar.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`kayseribelediye` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından `robots.txt`, liste sayfası ve on belge istendi; hepsi 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://kayseri.bel.tr/robots.txt` 200 döndü, aynen:

```
User-agent: *
Disallow:
```

Yasak yol yok, istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Sayfanın altında şu satır var:

> 2026 Kayseri Büyükşehir Belediyesi Tüm Hakları Saklıdır.

Sayfadaki «Aydınlatma Metni» ve «Çerez Politikası» bağlantıları açılmadı; sitenin öbür sayfalarında koşul aranmadı. Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde yönetmeliği adıyla sayıyor. Belediyenin yalnız kendi sitesinde duran bir yönetmeliğin «resmen yayımlanan veya ilan olunan» sayılıp sayılmadığı, sayfadaki hak satırının buna etkisi ve listedeki plan notlarının durumu hukukçuya sorulmadı.

## 6. Kişi adları ve metin

- **Denetim (25 Aralık 2026):** listeden on belge baştan sona okundu (152 sayfa; altısı metinden, taranmış dördü görüntüden). Görevli imzası dışında kişi adı, kişisel iletişim bilgisi ve gizlilik damgası bulunmadı. Bu yüzden metin açıldı: `metin: tam`.
- **Örnek küçüktür:** 85 belgenin 10'u okundu. Onda sıfır bulgu, kalan belgelerin dörtte birine kadarında ad bulunmasıyla hâlâ bağdaşır (%95 tek yönlü üst sınır ≈ %26, rastgele seçim varsayımıyla). T.C. kimlik no, telefon ve e-posta maskelenir; kişi adı maskelenmez.
- **Sınır 1, taranmış belge:** okunan on belgenin dördü taranmıştır, metin katmanı yoktur. Onlarda yalnız künye ve resmî bağlantı gelir; her yanıt bunu yazar.
- **Sınır 2, merkezî yönetmelik kopyası:** okunan on belgenin dördü merkezî yönetmeliğin kopyasıdır; güncel olup olmadığı dosyadan anlaşılmaz. Her yanıt güncel metin için `mevzuat_ara`ya gönderir.
- **PDF özellikleri:** üç belgenin «Author» alanında kişi adına benzeyen bir değer var, belgenin metninde yok. Kapı bu alanları hiçbir yerde okumaz, künyeye yazmaz; bunu bir sınama tutar (`gateway/test/kaynak/liste/kayseribelediye.test.ts`).
- **«Hizmete Özel»:** böyle bir damga taşıyan belge çıkarsa metni verilmez; künyesi, resmî bağlantısı ve nedeni verilir (`gateway/src/kaynak/gizlilik.ts`). Damganın görülemeyeceği belgenin metni de verilmez: bir sayfası resim olan PDF, üst bilgisi okunamayan Word (26 Aralık 2026).

## 7. Karar (kullanıcı, 25 Aralık 2026)

**Soru ve yanıt:** beş belediyenin sekiz adresinin (`www.bursa.bel.tr`, `kayseri.bel.tr`, `www.ankara.bel.tr`, `s.ankara.bel.tr`, `www.gaziantep.bel.tr`, `dosya.gaziantep.bel.tr`, `www.denizli.bel.tr`, `www2.denizli.bel.tr`) tam adlarıyla açılması soruldu. Kullanıcının kararı (25 Aralık 2026): açılsın.

**Koşul:** yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. Başka bir `.bel.tr` adresini açmaz.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler ve belgenin metni önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/kayseribelediye.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 75 belge beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 85 belge, uyarı yok.
- **Kimlik:** listede numara yazmaz; kimlik dosya adından üretilir, satırın yeri değişince değişmez. Belediye dosyayı yeni adla yüklerse kimlik de değişir.
- **Tarih ve yürürlük:** listede tarih yazmaz, alan boş kalır. Her yanıt değişikliğin ve yürürlüğün belediyeden doğrulanacağını yazar.

**Ölçülmeyenler.** Yetmiş beş belge okunmadı. Listede olmayan ya da yürürlükten kalkmış yönetmelik sayfadan anlaşılmaz.

**Kapatma.** Okunmayan bir belgede açık kişi adı görülürse metin kapatılır: `metin: "yok"`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme`, yeniden yayın. Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/kayseribelediye.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
