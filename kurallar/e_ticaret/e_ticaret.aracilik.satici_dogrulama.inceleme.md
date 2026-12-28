# İnceleme: e_ticaret.aracilik.satici_dogrulama

- İnceleyen: claude-opus-5-6 (2026-12-28); kuralı yazan: tur 28'in yazar ajanı (inceleyen, kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- İncelenen sürüm: surum 1, özet `dc37e5e7d81f92cbab3a56d5872edf6d41db4c139b811107fbce3d3ec3570305`. Karar `duzelt` olduğu için onay satırı yazılmadı.
- Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 9, 11, 12, ek m.1–4; 5326 m.17. 39927 sayılı Yönetmelik (`tr://yonetmelik/39927`), resmî sitenin birleştirilmiş metni, 2026-12-28'de alındı, işlenmiş son değişiklik RG 15/3/2025-32842; tamamı okundu. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

## Tetik ve istisnalar

Tetik `aracilik_hizmeti: true`. Alan pazaryerini de ilan platformunu da kapsar (6563 m.2/1-d); yükümlülük ise yalnız elektronik ticaret aracı hizmet sağlayıcınındır (m.2/1-f). Kural bu farkı ilk cümlesinde söyler. Motorla yürütülen projeler:

| Proje | Sonuç | Hükme göre |
|---|---|---|
| Tüketiciye satılan pazaryeri | döner | doğru (ek m.2/1-ç) |
| Yalnız işletmeler arası pazaryeri | döner | doğru: m.2/1-f alıcıyı tüketiciyle sınırlamaz |
| Yalnız ilan sitesi | döner, metin kapsamı daraltır | kabul edilir: alan bu ayrımı sormaz, ilk cümle söyler |
| Ödemesini lisanslı sağlayıcıyla alan mağaza | dönmez | doğru: kendi malını satar |
| Yazılım aboneliği satan firma | dönmez | doğru |
| Dijital cüzdan, banka (aracılık yok) | dönmez | doğru |
| Aracılığı bilinmeyen proje | koşullu [`aracilik_hizmeti`] | doğru |

`istisnalar`daki m.1/3 doğru aktarılmıştır: sayılan kanunlara göre yetkilendirilip yalnız o işi yapanlar bu Kanunun uygulanmasında elektronik ticaret aracı hizmet sağlayıcı sayılmaz.

## Özet ve parametreler

Cümle cümle, 8/3/2025 değişikliğinden sonraki metinle:

1. **Doğrulama yolu ve sırası** (Yönetmelik m.6/3): önce kurumların açık sistemleri, mümkün değilse satıcının belgeleri. Doğru. Kanun (ek m.2/1-ç) iki yolu sıra koymadan sayar; sırayı da, doğrulanmayan satıcıya hizmet yasağını da Yönetmelik koyar.
2. **Doğrulanacak bilgiler** (m.5/2–4): tacir, esnaf ve sanatkâr ile öbür satıcının listeleri bire bir. İl bilgisi m.5/3'ten, öbürleri m.5/4'ten gelir.
3. **Yıllık kontrol, ürün listelenmeyen yıl, en fazla üç iş günü, yalnız mevcut siparişler** (m.6/3): doğru.
4. **Satıcı alanında gösterilenler** (m.5/2–3, 6/2) ve **pazar yerinde bulunduğu yazılanlar** (m.6/4): doğru. «İstenen, bu bilgilerin kendisi değil» cümlesi yazılımcıyı T.C. kimlik numarasını yayımlamaktan alıkoyar; kalmalıdır.
5. **Satıcının bildirimi** (m.5/5): izleyen günün sonuna kadar. Doğru.
6. **Kendi markasını satan pazar yeri** (ek m.2/11, Yönetmelik m.33/4): ayrığın koşulu belirsiz yazılmıştır (aşağıda, Important).
7. **Ceza** (m.12/1-m: her aykırılık için 10.000 TL; m.12/1-d ayrı): doğru. Tutar nispi değildir, 5326 m.17/7 ile artar.

Ölçek eşiği yoktur: ek m.2/1 ve Yönetmelik m.6 işlem hacmine bakmaz. Doğru. Parametre yok; süreler Yönetmeliktendir ve metindedir.

## Normlar hiyerarşisi

Yükümlülük Kanundadır (ek m.2/1-ç), ayrıntısı m.11/1'in yetkisiyle Yönetmeliktedir; çelişki yok. Dayanağın m.2/1-f, 11/1 ve 12/1-m olması (ek madde sınanamadığı için) kabul edilir: üçü de alıntılandığı gibidir.

## İçtihat ve Kurul kararları

Bakılmadı. Tarama yalnız eldeki mevzuat metinleriyledir; onay verilirse `celiski_taramasi` en çok `kismi` olabilir.

## Doktrin

Bakılmadı.

## Önceki karar (surum 1): duzelt

**Important, düzeltilmeden onaylanmaz.** «yalnız pazar yerinin kendi markasını taşıyan ürünlerin bayilik ve acentelik gibi sözleşmelerle satıldığı pazar yerinde bu doğrulama aranmaz». Noktalı virgülden sonraki «yalnız» önce «ancak» diye okunur; o zaman kendi markasını bayilerine sattıran ama başka markaları da listeleyen pazar yeri kendini muaf sanır. Kanunun koşulu «münhasıran»dır (ek m.2/11; Yönetmelik m.33/4). Doğrusu:

> Yükümlülük her büyüklükteki pazar yerini bağlar. Münhasıran pazar yerinin kendi markasını taşıyan ürünlerin bayilik ve acentelik gibi sözleşmelerle satışa sunulduğu pazar yerinde bu doğrulama aranmaz; başka markanın ürünü de satılıyorsa doğrulama gerekir (ek m.2/11; Yönetmelik m.33/4).

**Minor, aynı düzeltmede yapılabilir:**

1. Tanım «Elektronik ticaret pazar yerinde» sözünü düşürüyor. Satıcının kendi sitesine altyapı satan yazılım şirketi de «sipariş verilmesine imkân sağlayan» sayılabilir. Öneri: «başkalarının mal ya da hizmeti için kendi pazar yerinde sözleşme yapılmasına veya sipariş verilmesine imkân sağlayan aracı (m.2/1-f)».
2. «bilgilerini doğrulamadığı satıcıya aracılık hizmeti sunamaz (ek m.2/1-ç; …)»: yasak Kanunda değil, Yönetmelik m.6/3'tedir. Kanun göndermesi cümlenin ilk yarısına alınmalıdır.
3. Dosyanın başındaki açıklama satırı «39927 m.11/6, 15/2, 19-31»i eşikli sayar; m.19 ve m.20/1–5 her ölçekteki pazar yerini bağlar (ek m.2/1-a, c). Yanıta girmez.

## Bağımsız yeniden inceleme (surum 2, ikinci tur)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); metni yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- İncelenen özet: `d73f3acf334b133a0e81639f22c0b7c9a83783ac16885c434400020d9207f0ac` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Surum 1'deki bulgular kapanmış: ayrık «münhasıran … başka markanın ürünü de satılıyorsa doğrulama gerekir» biçiminde; tanım «kendi elektronik ticaret ortamında» diyor; hizmet yasağı Yönetmelik m.6/3'e bağlı.

Cümle cümle:

1. Tanım: 6563 m.2/1-f ve h; yalnız ilan ortamının tanım dışı olduğu f bendinin «sözleşme yapılmasına ya da sipariş verilmesine imkân sağlayan» koşulundan çıkar.
2. Doğrulama yolu ve yasak: ek m.2/1-ç; Yönetmelik m.6/3 (önce erişime açık sistem, mümkün değilse belge).
3. Bilgi listesi: m.5/2–4 ile bire bir; esnaf ve sanatkârda vergi kimlik numarası.
4. Güncellik: yılda en az bir kontrol, ürün listelenmeyen yıl ayrığı, en fazla üç iş günü, yalnız mevcut siparişler: m.6/3.
5. Gösterme: m.5/2–3, 6/2, 6/4. Satıcının bildirim süresi: m.5/5.
6. Kendi marka ayrığı: ek m.2/11 ve Yönetmelik m.33/4 (m.33/4 m.6/3'ü sayar; gösterme ödevleri sürer, metin yalnız doğrulamayı kaldırıyor).
7. Ceza: m.12/1-m her aykırılık 10.000 TL; m.12/1-d ayrıca.

Tetik (`aracilik_hizmeti`, ifade elle yürütüldü): tüketiciye satan pazaryeri döner; işletmeler arası pazaryeri döner (alıcı tüketiciyle sınırlı değil); yalnız ilan sitesi döner, ilk cümle kapsam dışı olduğunu söyler; kendi malını satan ve ödemesini lisanslı sağlayıcıyla alan mağaza dönmez; yazılım aboneliği satan firma dönmez; aracılığı olmayan dijital cüzdan ve banka dönmez (m.1/3 istisnası ayrıca yazılı).

Açık kalan (engel değil): m.6/5'teki kamu kurumları irtibat noktası ne bu kuralda ne kardeşlerinde var.

Bakılan kaynaklar: 6563 sayılı Kanunun 2026-12-28'de alınan resmî birleştirilmiş metni (tamamı, dipnot 2 dâhil); Elektronik Ticaret Aracı Hizmet Sağlayıcı ve Elektronik Ticaret Hizmet Sağlayıcılar Hakkında Yönetmelik (`tr://yonetmelik/39927`), aynı gün alınan resmî metin, son değişiklik RG 15/3/2025-32842 (tamamı, geçici madde dâhil). Hiçbir siteye gidilmedi; `kural-dogrula` bu turda koşulmadı (dayanak alıntıları derleyici ve sınamalarla denetlenir). İçtihat ve Kurul kararı taranmadı; `celiski_taramasi: kismi` yalnız eldeki mevzuat metinleriyle yapılan karşılaştırmadır.

Kural-ozeti: d73f3acf334b133a0e81639f22c0b7c9a83783ac16885c434400020d9207f0ac

## Karar: onay

Gerekçe yukarıdaki bölümdedir.
