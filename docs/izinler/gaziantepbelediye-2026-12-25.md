---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: gaziantepbelediye
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Gaziantep Büyükşehir Belediyesi yönetmelikleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Gaziantep Büyükşehir Belediyesi; yönetmelikler.
- Host: `www.gaziantep.bel.tr` (liste) ve `dosya.gaziantep.bel.tr` (belgeler); manifestin `izinli_hostlar` listesinde yalnız ikisi vardır. `.bel.tr` soneki açılmadı, adlar tek tek yazıldı (`EK_IZINLI_HOSTLAR`).
- Liste: `https://www.gaziantep.bel.tr/tr/mevzuatlar` (tek sayfa, 10 belge). Yalnız adında «yönetmelik» geçen dördü alınır. Beşi 5216, 5393 ve 5018 sayılı kanunların 2020'de yüklenmiş kopyası, biri aydınlatma metnidir: alınmaz. Her yanıt kanunun güncel metni için `mevzuat_ara`ya gönderir.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`gaziantepbelediye` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından iki `robots.txt` ve liste sayfası istendi. Liste 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://www.gaziantep.bel.tr/robots.txt` 200 döndü, aynen:

```
User-agent: *
Disallow:

Sitemap: https://gaziantep.bel.tr/sitemap.xml
```

`https://dosya.gaziantep.bel.tr/robots.txt` 404 döndü: dosya yok, yasak da yok. İki ana makinede de yasak yol ve istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Sayfanın altında şu satır var:

> © 2026 Gaziantep Büyükşehir Belediyesi – Tüm Hakları Saklıdır.

Sayfada bir kullanım koşulları sayfasına bağlantı görülmedi; aydınlatma metninin PDF'i açılmadı, sitenin öbür sayfalarında koşul aranmadı. Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde yönetmeliği adıyla sayıyor. Belediyenin yalnız kendi sitesinde duran bir yönetmeliğin «resmen yayımlanan veya ilan olunan» sayılıp sayılmadığı ve sayfadaki hak satırının buna etkisi hukukçuya sorulmadı.

## 6. Kişi adları ve metin

- **Metin açıktır** (`metin: tam`). Dört belge 25 Aralık 2026'da denetlendi: görevli imzası dışında kişi adı, kişisel iletişim bilgisi ya da damga bulunmadı. Rapor bu ağaçta değildir (`belediye-metin-denetimi-2.md`).
- **Denetimin sınırı:** Rehberlik ve Teftiş Kurulu Yönetmeliği taranmıştır ve okunan kopyası 12 MB'ta kesikti: 27. sayfanın ortasından sonrası görülmedi. Metin katmanı olmadığından kapı bu belgenin metnini zaten veremez.
- **Taranmış belge:** yalnız künye ve resmî bağlantı gelir; yanıt nedenini yazar. 20 MB'tan büyük belge de okunmaz, künyesi, bağlantısı ve nedeni gelir.
- **PDF özellikleri:** iki belgede yazar alanı dolu. Kapı bu alanları hiçbir yerden okumaz, künyeye eklenmez.
- Denetlenmeyen ya da sonradan yüklenen belgede «Hizmete Özel» ya da benzeri bir gizlilik sözü (tek başına satırda «GİZLİ», «KİŞİYE ÖZEL») yazıyorsa metni verilmez; künyesi, resmî bağlantısı ve nedeni verilir (`gateway/src/kaynak/gizlilik.ts`). Damganın görülemeyeceği belgenin metni de verilmez: bir sayfası resim olan PDF, üst bilgisi okunamayan Word (26 Aralık 2026). Kayıtlı dört belgeden biri bu yüzden artık yalnız künyeyle gelir.

## 7. Karar (kullanıcı, 25 Aralık 2026)

**Soru ve yanıt:** beş belediyenin sekiz adresinin (`www.bursa.bel.tr`, `kayseri.bel.tr`, `www.ankara.bel.tr`, `s.ankara.bel.tr`, `www.gaziantep.bel.tr`, `dosya.gaziantep.bel.tr`, `www.denizli.bel.tr`, `www2.denizli.bel.tr`) tam adlarıyla açılması soruldu. Kullanıcının kararı (25 Aralık 2026): açılsın.

**Koşul:** yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. Başka bir `.bel.tr` adresini açmaz.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler ve açılan metin önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/gaziantepbelediye.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 3 yönetmelik beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 4 yönetmelik, uyarı yok.
- **Kimlik:** listede numara yazmaz; kimlik dosya adından üretilir, satırın yeri değişince değişmez. Belediye dosyayı yeni adla yüklerse kimlik de değişir.
- **Tarih ve yürürlük:** listede tarih yazmaz, alan boş kalır. Her yanıt değişikliğin ve yürürlüğün belediyeden doğrulanacağını yazar.

**Belgelerde görülenler (25 Aralık 2026).** İmar Yönetmeliği'nin kopyasında işlenen son değişiklik 12.08.2023 tarihlidir; yanıt bu günü metnin kendi değişiklik notlarından okuyup söyler, not yoksa güncelliğin bilinmediğini yazar. Mali Hizmetler belgesinde Meclis kararının tarihi ve sayısı boştur; kapı tarih uydurmaz.

**Ölçülmeyenler.** Listede olmayan ya da yürürlükten kalkmış yönetmelik sayfadan anlaşılmaz.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/gaziantepbelediye.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
