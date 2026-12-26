---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: sanliurfavalilik
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: kisitli
kosullar: bilinmiyor
ham_saklama: false
---
# Şanlıurfa Valiliği genel emirleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Şanlıurfa Valiliği; genel emirler.
- Host: `www.sanliurfa.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://www.sanliurfa.gov.tr/genel-emir` (tek sayfa; en yeni on emri gösterir, «daha fazla» düğmesinin ardı görülmedi. Her emir aynı sitede ayrı bir sayfadadır (`…-genel-emir-…`)).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`sanliurfavalilik` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından on iki istek gitti: `robots.txt`, liste sayfası ve akşam on emrin alt sayfası. Hepsi 200 döndü; liste 0,7 saniyede, alt sayfalar en geç 1,1 saniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

`https://www.sanliurfa.gov.tr/robots.txt` 200 döndü. Bizi ilgilendiren bölümü, aynen:

```
User-agent: *
Disallow: /kullanicilar
Disallow: /ortak_icerik
Disallow: /kurumlar
Disallow: /Kurumlar
Disallow: /Kullanicilar
```

Dosyanın kalanı adıyla sayılan arşiv ve tarama robotlarını bütünüyle yasaklar; istek aralığı bildirilmemiş. Liste ve emirlerin alt sayfası yasak yollarda değildir. Alt sayfanın ekinde dosya varsa o dosya `/kurumlar` altındadır, yasaktır ve istenmez. Manifestte `robots: kisitli` yazar.

## 4. Kullanım koşulları

Görünen metinde hak saklama satırı **yok**. Yalnız sayfanın başlığında bir telif etiketi var:

> `<meta name="copyright" content="Şanlıurfa Valiliği">`

Sözün görülmemesi izin değildir. Sitenin öbür sayfalarında aranmadı. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **genel emri adıyla saymıyor**. Genel emir herkese duyurulan bir idari karardır, ama maddedeki belgelerden biri sayılıp sayılmayacağı bu belgede yanıtlanmadı. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Listedeki on başlıkta kişi adı görülmedi.
- On emrin alt sayfası da baştan sona okundu (25 Aralık 2026'da kaydedilen sayfalar). Metin sayfada yazı olarak duruyor; ek, resim ve damga yok. Tek ad, imzadaki valinin adıdır: görevi gereği yazılmıştır, metinde kalır. İletişim bilgisi yok.
- **Metin yalnız emrin asıl yazısından alınır** (`belge`: sayfadaki tek `icerik` kutusu). Sayfanın menüsünde vali yardımcılarının adları, altlığında kurumun adresi ve telefonu yazar; bunlar metne, içindekilere ve önbelleğe girmez. Kayıtlı on sayfada, ağsız: kutunun dışındaki 1.404 satırdan metne geçen 0, asıl yazıdan eksik kalan 0. Kutu bulunamaz, iki kez yazar, sayfanın kalanına taşar ya da ardı on sayfadaki gibi (iki kapanış ve sayfanın betiği) değilse metin verilmez, yalnız resmî adres yazar.
- **Emrin bir parçası tam metin gibi verilmez:** kutuda resim, gömülü sayfa ya da belge bağlantısı varsa yanıt emrin bir bölümünün orada olabileceğini söyler. Yazı 1.000 karakterden kısaysa (on emrin en kısası 3.775) yalnız künye ve resmî adres verilir. Başlıktaki numara istenen emrinki değilse metin verilmez.
- T.C. kimlik no, telefon ve e-posta maskelenir. Alışılmadık biçimde yazılmış numara kaçabilir.
- Sonradan yayımlanan emirler okunmadı: bir kişiyi adıyla anan emir çıkarsa kaynağın metni kapatılır (`metin: "yok"`).

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Bu sayfada o satır bile yoktur, yalnız telif etiketi vardır (§4); plan bu yanıtı ona da uygular. Başlıktaki `karar_tarihi` bu karardır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. `robots.txt`nin yasakladığı yolu açmaz; o yoldaki belge istenmez.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Okunan emrin metni ve listeden okunan künyeler önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/sanliurfavalilik.yaml`: `durum: aktif`, `robots: kisitli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 9 emir beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 10 emir, uyarı yok.
- **Kimlik:** Numara emrin adındadır (`2026-5`); numarası yazmayan emrin kimliği adresinden okunur. **Tarih** boş kalır: listede gün ve ay yazar, yıl yazmaz.
- **Yürürlük:** listede yazması emrin yürürlükte olduğunu göstermez; her yanıt bunu yazar. Metinde emrin bitişi açıkça yazıyorsa (on emrin üçünde: 2026-4, 2025-3, 2025-2) not onu ve bugün geçmiş olabileceğini söyler; yazmıyorsa ya da cümle başka bir emri niteliyorsa süre çıkarılmaz, okur metne gönderilir.

**Ölçülmeyenler.** «Daha fazla» düğmesinin getirdiği eski emirler. Alt sayfada emrin tam tarihi asıl yazının dışındadır, künyeye alınmaz.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/sanliurfavalilik.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
