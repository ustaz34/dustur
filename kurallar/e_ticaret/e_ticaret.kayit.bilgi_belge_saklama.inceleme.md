# İnceleme: e_ticaret.kayit.bilgi_belge_saklama

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: a26fb7e00ccf8443abbe3450cce46fb2feff2957ed3afb1f1dd75a5137d09016

## Kapsam ve tetik

Tetik `herhangi: [elektronik_ticaret: true, aracilik_hizmeti: true]`. m.11/3 son cümle "aracı hizmet sağlayıcı **ve** hizmet sağlayıcı"yı sayar (m.2/d ve m.2/ç genel tanımları); `elektronik_ticaret` hizmet sağlayıcıyı, `aracilik_hizmeti` aracı hizmet sağlayıcıyı karşılar. Tetik doğru ve kasıtlı olarak geniş. Not: m.1/3 (banka, sigorta, ödeme kuruluşu vb.) yalnız m.2/f–g'deki "elektronik ticaret (aracı) hizmet sağlayıcı" sıfatını dışlar; m.11/3 genel terimleri kullandığından bu kişilerin m.11/3'ten kurtulduğu söylenemez (tartışmalı; ajan olgulara göre değerlendirir).

## Özet ve parametreler

`yukumluluk` m.11/3'ün doğru özeti: bilgi, belge, defter ve elektronik kayıtların işlemin gerçekleştiği tarihten itibaren **on yıl** saklanması (7416 ile eklenen cümle) ve denetim personelinin inceleme/örnek alma yetkisi ile ilgililerin noksansız-gerçeğe uygun verme yükümlülüğü. Parametre `saklama_suresi: 10 yil`, `olcum_baslangici: is_veya_islemin_gerceklestigi_tarih` metinle aynı; `kural-dogrula` alıntıda doğruladı. "Bu Kanun kapsamındaki iş ve işlemler" ibaresi sipariş, sözleşme, fatura ve aracılık kayıtlarını kapsar; ham erişim/davranış günlüklerinin bu kapsama girdiği Kanundan açık değildir.

## Normlar hiyerarşisi

Kanun m.11/3 üst norm; TTK m.82 (on yıl) ve VUK m.253 (beş yıl) ile aynı yönde/uyumlu. KVKK ile kesişim: bu kayıtlardaki kişisel veri "kanunlarda açıkça öngörülmesi" (6698 m.5/2-a) ile saklanır ve silme-yok etme sürecinde yasal süre sonu beklenir (`ilgili`ye kvkk kuralı eklenebilir; zorunlu değil). Yönetmelikte (RG 29/12/2022-32058; ikincil) bir yıllık sözleşme sonrası erişim hükmü (m.18/3) vardır; bu, on yıllık Kanun süresini kısaltmaz (ikincil kaynakta yönetmelikte on yıllık hüküm görülmedi).

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.11 (7416/5 md. eki dâhil); `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/2022/12/29/elektronik-ticaret-araci-hizmet-saglayici-ve-elektronik-ticaret-hizmet-saglayicilari/ (Yönetmelik m.18; ikincil)

## Karar: onay

Gerekçe: Süre (10 yıl), başlangıç ve muhatap Kanun metniyle birebir; tetik her iki muhatabı kapsıyor. Öneri (zorunlu değil): `ilgili`ye KVKK saklama/imha kuralı eklenmesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 2'den sonra değişen yerler: başlık; yeniden yazılan ilk cümle; tamamlanan denetim cümlesi; eklenen ceza cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `58e91be0d914680de5f31a8095fde966aaaf5487fd544e5fce8c7893ee5d5781` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Başlık Kanunun kapsamı kadar.** m.11/3 "bu Kanun kapsamındaki iş ve işlemlerine ilişkin" der; Kanun ticari iletişimi de kapsar (m.1/2). Eski başlık kuralı yalnız elektronik ticaret işlemlerine bağlıyordu.
2. **Denetim yükümlülüğü tam.** m.11/3'ün ilk cümlesi ilgililere üç iş yükler: istenileni noksansız ve gerçeğe uygun vermek; yazılı ve sözlü bilgi taleplerini karşılamak; her türlü yardım ve kolaylığı göstermek. surum 2 yalnız ilkini yazıyordu. Bakanlığın adı m.2/1-e'dendir.
3. **Ceza iki yükümlülüğü de kapsar.** m.12/1-e "11 inci maddesinin üçüncü fıkrasına aykırı hareket edenlere" 50.000–250.000 TL öngörür. Muhatap bir sıfatla sınırlı değildir; metindeki "aykırı davranan" sözü buna uyar. Artış 5326 m.17/7'dedir.
4. **İstisna yazılmaması doğru.** m.1/3 saydığı kuruluşları iki sıfatın dışında tutar: "elektronik ticaret aracı hizmet sağlayıcı" ve "elektronik ticaret hizmet sağlayıcı". m.11/3 ise daha geniş olan "aracı hizmet sağlayıcı ve hizmet sağlayıcı" sıfatlarına bağlıdır; m.1/3 bu ikisine dokunmaz.
5. **Süre.** On yıl ve başlangıç (iş veya işlemin gerçekleştiği tarih) m.11/3 ile aynıdır.

Metinde anılan ama dayanaklarda olmayan maddeler: m.12 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 11, 12; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 3) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 3'ten sonra değişen yerler: ticari ileti onayı kaydının süresi eklendi, ceza cümlesi Kanun hükmüne bağlandı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `a26fb7e00ccf8443abbe3450cce46fb2feff2957ed3afb1f1dd75a5137d09016` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Onay kaydı.** Yönetmelik m.13/2 onay kaydını, onayın geçerliliğinin sona erdiği tarihten itibaren üç yıl saklatır. Onay sürerken kayıt silinirse bu ödev yerine getirilemez; metin bu yüzden "onay sürdükçe ve bitiminden sonra üç yıl" der.
2. **Kanunun on yılı kısalmıyor.** "On yıl dolsa da" sözü ek bir ödevdir. Öbür ileti kayıtlarında Yönetmelik üç yıl (m.13/2), Kanun on yıl (m.11/3) der; metin Kanunun süresini verir, üç yılı onlar için anmaz.
3. **Ceza.** m.12/1-e yalnız 11 inci maddenin üçüncü fıkrasına aykırılığı sayar. "Kanuna aykırı davranana (m.11/3)" sözü cezayı Yönetmeliğin süresine yaymaz; tutar aynıdır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.12; 5326 m.17; Yönetmelik m.13. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 11, 12; 5326 m.17; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22
