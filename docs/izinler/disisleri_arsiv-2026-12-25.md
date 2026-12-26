---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: disisleri_arsiv
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Türkiye'nin kurucu antlaşmaları: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Dışişleri Bakanlığı Diplomatik Arşiv Genel Müdürlüğü; kurucu antlaşmaların PDF'leri (Lozan, Montrö, Kars, Moskova, Gümrü, Ankara; Suriye ve İran sınır belgeleri).
- Host: `dagm.mfa.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste: `https://dagm.mfa.gov.tr/kurucu-antlasmalar` (tek sayfa, 25 Aralık'ta 17 belge). Belgeler aynı sitede `/storage/content/file-groups/…` altındadır.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`dagm` kovası).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde beş istek gitti: `robots.txt` (iki gün), ana sayfa (24 Aralık), antlaşma listesi ve Lozan dosyası (25 Aralık). Hepsi 200 döndü; sayfalar 1 saniyeyi geçmedi, Lozan dosyası 17 saniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

**Lozan dosyası taramadır:** okuma 12 MiB'ta kesildi, dosya daha büyük. Okunan bölümde 80 sayfa, 80 görüntü var, yazı tipi yok; metin katmanı yoktur.

## 3. robots.txt

`https://dagm.mfa.gov.tr/robots.txt` iki günde de 200 döndü. Bütünü, aynen:

```
User-agent: *
Disallow:
```

Boş `Disallow` hiçbir yolu yasaklamaz; istek aralığı bildirilmemiş. Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Görünen metinde hak saklama satırı yok. Sayfanın başlığında bir telif etiketi var, aynen:

> `<meta name="copyright" content="© 2027 T.C. Dışişleri Bakanlığı Diplomatik Arşiv Genel Müdürlüğü">`

Etiket 24 ve 25 Aralık'ta kaydedilen iki sayfada da aynıdır. O sayfalarda kullanım koşulu ya da yasal uyarı adlı bir bağlantı görülmedi; sitenin öbür sayfalarında aranmadı.

Etiket robotları ya da yapay zekâyı ayrıca anmaz, izin de değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **antlaşmayı adıyla saymıyor**. Buradaki dosyalar arşivin kendi görüntüleridir. Bu soru açıktır; ürünleşmede ya da kopya saklamak istenirse yeniden bakılır.

## 6. Kişi adları

- Belgeler devletler arası antlaşmadır (`kisisel_veri: dusuk`). Metin verilmediği için yanıtta kişi adı geçmez; listedeki 17 adda da yoktur.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Kullanıcının yanıtı (25 Aralık 2026):** sayfasında yalnız «hakkı saklıdır» satırı bulunan 3. dilim kaynakları ilk üç kurulla aynı koşulla, tek tek sorulmadan açılır: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olmadan önce kurumdan izin istenir. Bu sayfada yalnız telif etiketi vardır (§4); plan yanıtı ona da uygular. Başlıktaki `karar_tarihi` bu yanıtındır.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir: telif etiketi duruyor.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler önbellekte en çok **12 saat** durur. Belgenin metni alınmaz. Ayrı bir künye kaydı yazılmaz.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır ve depoda değildir.

**Uygulama:**

- `sources/disisleri_arsiv.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Araç:** yalnız `resmi_veri`. Her yanıt belgenin hukuki dayanak olmadığını, bağlayıcılığın Resmî Gazete'deki onaydan doğrulanacağını yazar.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 15 belge beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 17 belge, uyarı yok.
- **Tarih** belgenin adındaki ayraçtan okunur. Montrö'nün adında yalnız ay ve yıl yazar («Temmuz 1936»): tarih boş kalır ve bu söylenir. Dosya adındaki sayı yükleme anıdır, tarih sayılmaz.
- **Dil** belgenin adında yazar ve ayrı alana alınır. Belgelerin çoğu Fransızcadır; Türkçe metin ikisinde vardır.
- **Metin verilmez:** dosya hiç istenmez, künye ve resmî bağlantı verilir. OCR yok. Nedenini `sabit_not` her yanıtta yazar.

**Ölçülmeyenler.** 26 Aralık 2026'da ikinci bir dosyaya bakıldı: o da tarama, yazı tipi yok, okuma 12 MiB'ta kesildi. Öbür 15 dosyanın metin katmanı ve boyu bilinmiyor. Metin katmanı olan çıkarsa ayrı bir işle açılır.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/disisleri_arsiv.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
