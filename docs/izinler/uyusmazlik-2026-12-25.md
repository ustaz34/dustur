---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: uyusmazlik
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: yok_404
kosullar: bilinmiyor
ham_saklama: false
---
# Uyuşmazlık Mahkemesi kararları: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Kararın metni 26 Aralık 2026'dan beri kapalı sözlükten verilir (§6). Arama ve künye açıktır. Hukukçu onayı yoktur.

## 1. Kaynak

- Kurum: Uyuşmazlık Mahkemesi. Adli ve idari yargı arasındaki görev ve hüküm uyuşmazlıklarını çözen yüksek mahkeme.
- Host: `kararlar.uyusmazlik.gov.tr`; manifestin `izinli_hostlar` listesinde yalnız o vardır.
- Liste ve arama tek sayfadadır: `https://kararlar.uyusmazlik.gov.tr/` (sayfa başına 20 karar). Kararın metni `/Uploads/<esas yılı>-<esas no>.pdf` adresindedir; kapı bu dosyayı istemez (§6), yalnız adresini verir.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`uyusmazlik` kovası). Bir arama iki istektir. Kimliğiyle (esas ve karar numarası) istenen kararın künyesi saklıysa siteye istek gitmez, değilse ya da yalnız esas numarası yazıldıysa kapı onu esas numarasıyla arar (iki istek).

## 2. Ölçüm (24 ve 25 Aralık 2026)

Cloudflare çıkışından iki günde dört istek gitti: `robots.txt` ve liste (24 Aralık), yine `robots.txt` ve bir karar (25 Aralık). Liste ve karar 200, `robots.txt` iki günde de 404 döndü. Kişi adı denetimi için 25 Aralık akşamı on istek daha gitti (listenin güncel hâli ve dokuz karar); hepsi 200 döndü. Aynı akşam 22.22 ile 22.40 arasında, kaynak açıkken, eski yıllardan on karar daha kapıdan okundu (§6). Engel sayfası, CAPTCHA ya da hız sınırı görülmedi.

## 3. robots.txt

**Yayımlanmamış.** `https://kararlar.uyusmazlik.gov.tr/robots.txt` 404 döndürüyor. Yasak ya da istek aralığı bildirilmemiş; manifestte `robots: yok_404` yazar. Dosyanın olmaması bir izin değildir.

## 4. Kullanım koşulları

Liste sayfasının altında tek satır var, aynen:

> Uyuşmazlık Mahkemesi Bilgi İşlem Bürosu © 2025

«Tüm hakları saklıdır» sözü, kullanım koşulu ya da yasal uyarı bağlantısı yok. Satır izin de yasak da bildirmez; manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Uyuşmazlık Mahkemesi kararı bir yargı kararıdır (kazai karar) ve mahkemenin kendi sitesinde yayımlanır; madde bu kararları sayar. Bu bizim okumamızdır, hukukçu görüşü değildir.

## 6. Kişi adları

`kisisel_veri: yuksek`.

- **Okunan örnek:** 25 Aralık'ta okunan tek kararda taraflar baş harfle yazılmış; heyetin, raportörün ve savcıların adları açık. Tek örnek bütün kararları göstermez.
- **Birinci denetim (25 Aralık 2026 akşamı): temiz.** Listenin ilk sayfasından on karar baştan sona okundu (73 sayfa, hepsi 7 Eylül 2026 tarihli). Karara konu bir kişinin açık adı **0**: taraflar, vekiller ve dava dışı bir kişi yalnız baş harfle yazılmış. Kaynak bundan sonra, metniyle birlikte açıldı (22.22). Eski yıllara bakılmamıştı.
- **İkinci denetim (aynı akşam, eski yıllar): metin KAPANDI.** 1986–2023 arasından on karar baştan sona okundu (1.490 satır). Dokuzunda karara konu bir kişinin açık adı yok; **birinde davacının adı ve soyadı gövdede iki kez açık kalmış**, başlıkta baş harfle yazılı. Ölçü önceden yazılıydı: bir tane bile çıkarsa kapanır. Bir başka kararda bir kişinin aracının tam plakası yazılı (ölçüde yoktu).
- **Bir yıl sınırı çıkmadı:** açık ad en eski kararlarda değildi. «Şu yıldan sonrası açık» kuralı metni güvenli yapmaz. İki denetimde yirmi kararın birinde ad çıktı; örnek rastgele seçilmediği için bu bir oran tahmini değildir.
- **Metin, kapatılmamış adları yakalayan bir kural bulunmadan açılmaz.** Kapının bugünkü maskelemesi ada bakmaz. Başlıktaki baş harfleri gövdedeki adla eşlemek yetmez: on kararın dördünde taraf satırı yoktu.
- **Yöntem (26 Aralık 2026; kullanıcı kapalı metinlerin açılmasını istedi).** Ad aranmaz. Kapı yalnız özeti, olayı, gerekçeyi ve sonucu alır, onlarda da yalnız kapalı bir sözlükteki sözcükleri gösterir (`gateway/src/kaynak/uyusmazlik-karari.ts`, `karar-suzgeci.ts`); öbür her söz `[…]` olur. Sayılardan yalnız tanınan türler görünür (tarih, kanun, madde, esas ve karar numarası, tutar, oran, süre, sıra); sicil, plaka, tutanak ve seri numarası gizlenir (`karar-sayilari.ts`). Taraf ve vekil satırları, heyet, raportör, imza ve karşı oy verilmez. Bölümleri tanınmayan kararın metni verilmez. **Açma koşulu:** kod donduktan sonra seçilen, daha önce hiç okunmamış on kararın verilen metnini birbirini görmeyen iki okuyucu baştan sona okur; açık kişi adı, telefon, kimlik numarası ve adres hiç çıkmaz, on kararın en az sekizinde konu ve sonuç anlaşılır. **İlk sınav (26 Aralık 2026) kaldı:** iki kurumun yirmi kararında açık ad çıkmadı, bir TBB kararında sicil numarası açıktı; sayı kuralı bunun üzerine yazıldı. **İkinci sınav (26 Aralık 2026) geçti:** iki kurumun yeni yirmi kararında açık kişi verisi çıkmadı, yirmisinde de hüküm ve gerekçe okundu. Ölçüm: `docs/olcum/2026-12-26-karar-ad-sinavi.md`.
- **Bugünkü hâl:** metin açık. `karar_getir`, `ictihat_getir` ve `toplu_sorgu` süzülmüş metni, künyeyi ve resmî bağlantıyı verir; yanıt `[…]`nin ne demek olduğunu ve kişi adının burada aranamayacağını yazar. Kopyalama uyarısı taşıyan karar bunun dışındadır (aşağıda): ikinci sınavdaki on Uyuşmazlık kararının üçü bu yüzden metinsiz kalıyor. Bu kural sınavdan sonra yazıldı; onunla birlikte yukarıdaki «en az sekizinde anlaşılır» koşulu Uyuşmazlık'ta tutmaz (10'da 7). Kişi verisi koşulu etkilenmediği ve üç kararı belgenin kendi uyarısı kapattığı için metin yine de açıldı.
- **Künyede ad yoktur:** esas no, karar no, tarih ve resmî bağlantı. Kaydedilmiş iki liste sayfasının 40 satırında başka alan yok (ağsız sayım); kapı da künyeyi yalnız numara ve tarih kalıbına uyan hücrelerden kurar, bağlantıların 80'i de esas numarasından kurulu.
- **Arama kararın tam metninde yapılır.** Bir kişinin adıyla arayan, adın kararda geçtiğini sonucun gelmesinden anlayabilir; sitenin kendi araması da bunu gösterir. Kapı adı yazmaz.
- **UYAP erişim kodu:** kararın her sayfasında, belgeyi UYAP'ta açan, belgeye özgü bir kod yazar; oradaki belgede adlar açık olabilir (denenmedi). Metin açılırsa kapı bu cümleyi atar: kayıtlı on kararda 73 satırın 73'ü atıldı, başka satır değişmedi (ağsız). Kodu ayıramazsa metni hiç vermez (`erisim_kodu_ayrilamadi`).
- **Uyarı taşıyan belgenin metni verilmez (26 Aralık 2026):** ikinci denetimdeki iki kararın metni, Adalet Bakanlığı Bilgi İşlem Dairesi Başkanlığı'nın «izinsiz kopyalanması ve dağıtılması hukuki sorumluluk gerektirir» uyarısını taşıyor. Kapı ham metinde bu uyarıyı arar (`gateway/src/kaynak/kopya-uyarisi.ts`); taşıyan kararın yalnız künyesini, resmî bağlantısını ve metnin neden verilmediğini yazar. Geliştirmede okunan yirmi kararın ikisi böyledir.
- Resmî bağlantı mahkemenin kendi PDF'ine gider: açık kalan ad ve UYAP kodu orada durur.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

- **24 Aralık 2026:** kullanıcı izin yolunu onayladı. Yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.
- **25 Aralık 2026:** kullanıcı, ikinci dilimdeki on kurumun hak satırına rağmen aşağıdaki koşullarla açılmasını ayrıca onayladı. Bu sitede «hakkı saklıdır» yazmıyor (§4); aynı koşullar yine de uygulanır.

**Koşullar:** yalnız kullanıcının kendi kullanımı; canlı okuma; metin en çok 12 saat; her yanıtta resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin. Onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama.

**Saklama:**

- Kararın metni **istenmez ve saklanmaz.** Açık olduğu sürede de saklanmadı: bu kaynağın yanıtı 12 saatlik yanıt önbelleğine hiç yazılmaz. Arama yanıtı da saklanmaz.
- Tek tek künye kaydı (esas no, karar no, tarih, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz. Ölçümün ham yanıtları ayrıdır (ölçüm raporu, «Yöntem»).

**Uygulama:**

- `sources/uyusmazlik.yaml`: `durum: aktif`, `robots: yok_404`, `kosullar: bilinmiyor`, `ham_saklama: false`; `metin` satırı yoktur (metin açık, §6).
- **Metin kapısı tek anahtardır:** bildirimde yeniden `metin: yok` yazılırsa `getir` çağrısı önbelleğe ve ağa bakılmadan geri çevrilir (`metin_verilmiyor`). Karar aramada bulunamıyorsa künye de kurulmaz.
- **Kimlik iki numarayı da taşır** (`uyusmazlik:<esas yılı>-<esas no>:<karar yılı>-<karar no>`): aynı esas numarasını iki karar taşıyabilir. Yalnız esas numarası yazılırsa bulunan kararların hepsi kimlikleriyle sayılır; karar numarası tutmayan künye verilmez. İki kararın iki numarası da aynıysa kimlik birini seçemez: ikisi de tarihi ve resmî bağlantısıyla verilir, künyeleri saklanmaz.
- **Resmî bağlantı yalnız dosyanın yoludur:** site adrese sorgu parçası (örneğin bir erişim kodu) eklerse atılır. Kayıtlı 40 satırda eklenmiş parça yok.
- **Yalnız istenince aranır:** `mahkeme_duzeyi: ["uyusmazlik"]`. Varsayılan arama Yargıtay ve Danıştay olarak kalır.
- **Metin açılsa da başka kararın metni verilmez:** belgenin başındaki esas numarası istenenle karşılaştırılır. Numara başkaysa metin dönmez. Başlık okunamıyorsa metin ancak istenen numarayı taşıyorsa döner; yanıt belirsizliği söyler.
- **İlk 20 sonuç:** sitenin ikinci sayfası istenmez; yanıt sonucun kesildiğini söyler. Numara araması sayfayı doldurursa numara bulunsa da sonraki sayfaya bakılmadığı yazılır, bulunamayan karara «çıkmadı» denmez. Tarih ve daire süzgeci sitede yoktur; yazılırsa uygulanmadığı söylenir.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada (zaman aşımı, `http_5xx`) 60 saniye sonra bir kez daha. En az 20 karar beklenir. 24 Aralık'ta kaydedilen gerçek sayfada, ağsız: 20 karar, hepsinde esas no, karar no ve tarih.

**Ölçülmeyenler.** Arama canlıda denenmedi: birden çok sözcüğün ve numaranın nasıl eşleştiği, «sonuç yok» sayfasının ne yazdığı bilinmiyor. Toplam karar sayısı da bilinmiyor. Kapı numarayı baştaki sıfırı atarak arar (`2021/77`); sitenin `2021/077` diye yazdığı bir numarayı öyle bulup bulmadığı denenmedi, boş dönen numara araması bunu yazar. İki numarası da aynı olan iki kararın sitede bulunup bulunmadığı da bilinmiyor; böyle bir çiftin yalnız biri aramada görünmüşse o künye saklanır ve kimliğiyle istendiğinde öbürü anılmaz.

**Metni yeniden açma.** §6'daki iki koşul (adları yakalayan kural, uyarı satırının değerlendirilmesi) yerine gelmeden açılmaz. Açılırsa: `sources/uyusmazlik.yaml` içinde `metin` satırı silinir, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme`, yeniden yayın; bu belge ve beklenen değeri yazan testler de güncellenir.

**Kapatma.** Mahkeme yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/uyusmazlik.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Beklenen durumu yazan testler de güncellenir (`gateway/test/manifest-uretimi.test.ts`, `adapters-tr/tests/test_manifest_politika.py`). Yönerge ile `karar_ara` ve `karar_getir` açıklamaları durumu manifestten okur: kaynak etkin değilken bu düzeyi anmazlar.
