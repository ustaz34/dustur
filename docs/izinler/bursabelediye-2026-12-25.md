---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: bursabelediye
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Bursa Büyükşehir Belediyesi yönetmelikleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Bursa Büyükşehir Belediyesi; yönetmelikler.
- Host: `www.bursa.bel.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır. `.bel.tr` soneki açılmadı, ad tek tek yazıldı (`EK_IZINLI_HOSTLAR`).
- Liste: `https://www.bursa.bel.tr/yonetmelikler` (tek sayfa, 50 belge; her satırda ad, belge kodu ve tarih). Belgeler aynı sitede `/yonetmelikler/dosya/<kod>` altındadır.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`bursabelediye` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından `robots.txt`, liste sayfası ve on belge istendi; hepsi 200 döndü, belgeler PDF'tir. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://www.bursa.bel.tr/robots.txt` 200 döndü, aynen:

```
User-agent: *
Disallow:

Sitemap: https://www.bursa.bel.tr/sitemap.xml
```

Yasak yol yok, istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Sayfanın altında şu satır var:

> © 2026 Bursa Büyükşehir Belediyesi Bilgi İşlem Dairesi Başkanlığı · Tüm hakkı saklıdır.

Sayfada bir kullanım koşulları sayfasına bağlantı görülmedi; «KVKK Aydınlatma Metni» bağlantısı açılmadı, sitenin öbür sayfalarında koşul aranmadı. Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde yönetmeliği adıyla sayıyor. Belediyenin yalnız kendi sitesinde duran bir yönetmeliğin «resmen yayımlanan veya ilan olunan» sayılıp sayılmadığı, sayfadaki hak satırının buna etkisi ve listedeki bir yönergenin durumu hukukçuya sorulmadı.

## 6. Kişi adları ve «Hizmete Özel»

- **Metin kapalıdır ve kapalı kalır (`metin: yok`):** belgeye istek gitmez, yalnız künye ve resmî bağlantı verilir.
- **Neden:** on belgelik denetimde (25 Aralık 2026, 162 sayfa) bir belgenin 15 sayfasının 15'inde «Hizmete Özel - Kişisel Veri içermez» damgası var. Ölçü önceden yazılıydı: bir tane bile varsa kapalı. Öbür dokuz belgede damga «Tasnif Dışı»dır; onunda da görevli adı dışında kişi adı ya da kişisel iletişim bilgisi bulunmadı.
- Belediye damgalı belgeyi kendi sitesinde yayımlıyor; bu, dağıtımına izin verildiğini göstermez. Hangi belgenin damgalı olduğu listeden anlaşılmaz.
- Metin yanlışlıkla açılsa bile «Hizmete Özel» ya da benzeri bir gizlilik sözü (tek başına satırda «GİZLİ», «KİŞİYE ÖZEL») yazan belgenin metni verilmez, nedeni söylenir (`gateway/src/kaynak/adaptorler/belediyeler.ts`). Bu ek bir korumadır, metni açmanın gerekçesi değildir.
- Okunan on belgeden biri taslaktır (meclis tarihi ve sayısı boş), biri yönergedir; listede ikisi de öbürleri gibi durur. Her yanıt listede taslak ve yönerge olabileceğini yazar.

## 7. Karar (kullanıcı, 25 Aralık 2026)

**Soru ve yanıt:** beş belediyenin sekiz adresinin (`www.bursa.bel.tr`, `kayseri.bel.tr`, `www.ankara.bel.tr`, `s.ankara.bel.tr`, `www.gaziantep.bel.tr`, `dosya.gaziantep.bel.tr`, `www.denizli.bel.tr`, `www2.denizli.bel.tr`) tam adlarıyla açılması soruldu. Kullanıcının kararı (25 Aralık 2026): açılsın.

**Koşul:** yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. Başka bir `.bel.tr` adresini açmaz.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/bursabelediye.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 45 belge beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 50 belge, uyarı yok.
- **Kimlik:** belgenin kodudur (`A002.Y.001`). Satırın kodu bağlantıdaki koddan başkaysa satır okunamamış sayılır. Beş kod `İ` ya da `Ö` ile başlar; `I00.Y.001` ile `İ00.Y.001` ayrı kodlardır.
- **Tarih ve yürürlük:** tarih, listede kodun yanında yazan gündür; ne olduğu sayfada yazmıyor. Her yanıt bunu ve değişikliğin, yürürlüğün belediyeden doğrulanacağını yazar.

**Ölçülmeyenler.** Kırk belge okunmadı. Listede olmayan ya da yürürlükten kalkmış yönetmelik sayfadan anlaşılmaz.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/bursabelediye.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
