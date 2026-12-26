---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: izmir_acik_veri
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: izinli
ham_saklama: false
---
# İzmir açık veri kümeleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §6).** Hukukçu onayı yoktur.

## 1. Kaynak

- Kurum: İzmir Büyükşehir Belediyesi; açık veri portalı (CKAN).
- Host: `acikveri.bizizmir.com`; manifestin `izinli_hostlar` listesinde yalnız o vardır. Dosyaların bir bölümü başka adreste durabilir; oraya istek gitmez, yalnız bağlantısı verilir.
- Liste: `https://acikveri.bizizmir.com/sitemap.xml`. Küme: `https://acikveri.bizizmir.com/dataset/<kısa ad>`.
- Hız: 1 istek / 10 sn, eşzamanlı 1 (`izmir_acik_veri` kovası).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından dört istek gitti: iki gün `robots.txt`, 25 Aralık'ta site haritası ve bir küme sayfası. Hepsi 200 döndü; harita 0,3, küme sayfası 1,9 saniyede geldi. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Haritada 255 küme ve her birinin son değiştiği gün var. Küme sayfasında 17 dosyanın 17'si, başlık, açıklama, birim, lisans, etiketler ve iki gün okundu; «Yazan» ve «Bakımcı» satırlarındaki ad ve e-posta yanıta geçmedi.

## 3. robots.txt

`https://acikveri.bizizmir.com/robots.txt` 200 döndü, aynen:

```
User-agent: *
Disallow: /dataset/rate/
Disallow: /revision/
Disallow: /dataset/*/history
Disallow: /api/
Crawl-Delay: 10
```

Kapının istediği iki yol (`/sitemap.xml`, `/dataset/<kısa ad>`) yasak değildir; manifestte `robots: izinli` yazar. `/api/` yoluna hiçbir istek gitmez: adres kodda kurulmaz, yönlendirme izlenmez, `/api/` altındaki dosya bağlantısı yanıta da yazılmaz (yerine dosyanın portaldaki sayfası verilir). İstekler arasındaki 10 saniyeye uyulur.

## 4. Kullanım koşulları

Manifestte `kosullar: izinli` yazar. İki dayanağı var:

- **Birinci elden:** 25 Aralık 2026'da kaydedilen küme sayfasının altbilgisi, aynen: «Bu site altında yer alan tüm materyaller aksi belirtilmedikçe Creative Commons Atıf 4.0 Uluslararası Lisansı ile İzmir Büyükşehir Belediyesi tarafından lisanslanmıştır.»
- **İkinci elden:** portalın lisans sayfası (`https://acikveri.bizizmir.com/en/license`). Bu işte açılmadı; ne yazdığı 21 Aralık 2026 araştırmasının notundan aktarılıyor ve sayfanın ham kopyası tutulmadı, yani buradan doğrulanamaz. Nota göre: İzmir Büyükşehir Belediyesi Açık Veri Lisansı, CC BY 4.0; veriler «ticari amaçlar da dahil olmak üzere» kaynak gösterilerek kopyalanabilir, düzenlenebilir ve dağıtılabilir; atıf zorunludur; verinin süreceği güvence altında değildir.

«Aksi belirtilmedikçe» kaydı yüzünden tek tek kümelerin lisansı başka olabilir: 254 kümenin yalnız birininki okundu. Her yanıt «Kaynak: İzmir Büyükşehir Belediyesi Açık Veri Portalı, CC BY 4.0 (aksi belirtilmedikçe; kümenin lisansı künyesinde yazar)» atfını taşır. Kümenin sayfasında yazan lisans da künyede verilir; bakılan kümede «İzmir Büyükşehir Belediyesi Açık Veri Lisansı» yazıyor.

## 5. Kişi adları

- Küme sayfasından yalnız başlık, açıklama, birim, lisans, etiket, son değişiklik ve oluşturulma günü, dosyaların adı, biçimi ve bağlantısı okunur. «Yazan», «Bakımcı» ve e-posta alanlarına bakılmaz.
- Açıklama cümle cümle süzülür: atılan cümledir, paragrafın kalanı durur. Kişi görevi («veri sorumlusu», «yetkili», «hazırlayan», «iletişim» …) ile en az iki sözlük, büyük harfle başlayan ad aynı cümledeyse ayraca ve sıraya bakılmaz («Veri sorumlusu (Ad Soyad)», «Ad Soyad, veri sorumlusu»). İki nokta ya da tireyle ayrılmış etikette tek sözlük ad da, iki noktadan sonra yalnız iki üç söz varsa küçük harfli ad da atılır. Etiketin yanındaki söz kurum adı («Ulaşım Dairesi») ya da sayıysa cümle durur. Bir kişi etiketinden sonra adla başlayan satır da atılır.
- Ardı boş etiketin («İlgili kişi:») altındaki satırlar belirgin bir sınıra kadar atılır: yeni bir veri etiketi, olağan bir cümle ya da en az bir addan sonra gelen boş satır. Sınır yoksa açıklamanın kalanı verilmez.
- E-posta bağlantısı yazısıyla birlikte atılır; bağlantının nerede bittiği belli değilse açıklama orada kesilir. Kalan metinde e-posta ve telefon maskelenir. Verilmeyen kısım yanıtta söylenir.
- **Ayıklanamayanlar:** kişi görevi yazmayan cümlenin içinde geçen ad («Sorular için Ad Soyad ile görüşün»); tanınmayan etiketin ardındaki ad («Şef: …», «Uzman: …», «Daire Başkanı: …», «Veri sahibi: …», «Tel: Ad Soyad»); etiketin yanında ayraçsız yazılmış tek sözlük ad («Veri Sorumlusu Soyad»); küçük harfle yazılmış ve ardında başka söz ya da numara olan ad («veri sorumlusu: ad soyad, şube müdürü»); alan kodu yazılmamış telefon.
- `meclis-uyeleri` kümesi listeye girmez, kimliğiyle de açılmaz.
- Dosyaların içeriği indirilmez. Bağlantısı verilen bir dosyada (örneğin muhtarlıklar) kişi adı bulunabilir.

## 6. Karar (kullanıcı, 25 Aralık 2026)

Kullanıcıya bu ana makine 3. dilimin öbür adresleriyle birlikte soruldu; 25 Aralık 2026'da onayladı.

**Koşul:** yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir; hukukçu onayı yok. `robots.txt`nin yasakladığı yolu açmaz.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, dosyaların içeriğini indirmek, ham kopya saklama.

**Saklama:**

- Sorgusuz liste ve küme sayfası önbellekte en çok **12 saat** durur; arama yanıtı saklanmaz.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive ve künye deposuna yazmaz.

**Uygulama:**

- `sources/izmir_acik_veri.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: izinli`, `ham_saklama: false`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün site haritasına bir istek; geçici hatada 60 saniye sonra bir kez daha. Listenin ilk sayfasında 20 küme beklenir. 25 Aralık'ta kaydedilen gerçek haritada, ağsız: 254 küme, uyarı yok.

**Ölçülmeyenler.** Bir küme sayfası okundu, öbür 254'ü okunmadı: dosyası olmayan ve dosyası portalın kendisinde duran kümenin sayfası görülmedi. Başlığı ya da dosya bölümü okunamayan sayfa hata verir; dosyalarının bir bölümü okunamayan sayfa uyarıyla döner ve saklanmaz.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/izmir_acik_veri.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
